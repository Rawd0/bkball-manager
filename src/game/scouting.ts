// Ojeo: lo que el jugador de BKBALL sabe de cada jugador que no es suyo.
// El conocimiento (0–100) no cambia el rendimiento real: solo cómo se muestran los atributos en la interfaz.
//  - Jugadores propios: 100.
//  - Se gana viendo partidos contra ellos y, sobre todo, enviando ojeadores (a un jugador o a toda una plantilla).
//  - Baja un 25 % cada verano, porque los jugadores cambian.
import { overall } from '../engine/engine.js';
import type { Attributes } from '../engine/types.js';
import type { GameResult } from '../engine/types.js';
import type { PlayerRecord, World } from './model.js';
import { addFinance, addNews, makeRng, nextId, roster, roundMoney } from './world.js';

export interface Scout { id: string; name: string; age: number; judging: number; salary: number }
export interface ScoutAssignment { id: string; scoutId: string; kind: 'player' | 'club'; targetId: string; days: number; done: number }
export interface ScoutReport { id: string; date: string; kind: 'player' | 'club'; targetId: string; scoutName: string }

export const MAX_SCOUTS = 4;

/** Atributos que se intuyen viendo estadísticas: siempre se muestran, aunque sea en una horquilla amplia */
export const VISIBLE: (keyof Attributes)[] = ['three', 'freeThrow', 'finishing', 'offReb', 'defReb', 'passing', 'steal', 'block'];

// ---------- Conocimiento ----------
export function knowledgeOf(w: World, p: PlayerRecord): number {
  if (p.teamId && p.teamId === w.userClubId) return 100;
  return w.knowledge?.[p.id] ?? 0;
}

export function raiseKnowledge(w: World, playerId: string, to: number, add = 0): void {
  w.knowledge ??= {};
  const cur = w.knowledge[playerId] ?? 0;
  w.knowledge[playerId] = Math.round(Math.min(100, Math.max(cur + add, to > cur ? to : cur)));
}

/** Conocimiento inicial: los jugadores de la liga son conocidos de oídas; los agentes libres, menos */
export function initialKnowledge(w: World): void {
  w.knowledge = {};
  for (const p of Object.values(w.players)) w.knowledge[p.id] = p.teamId ? 20 : 8;
}

/** Tras un partido: el cuerpo técnico aprende algo de los rivales que han jugado */
export function knowledgeFromGame(w: World, game: GameResult, homeId: string, awayId: string): void {
  if (!w.userClubId || (homeId !== w.userClubId && awayId !== w.userClubId)) return;
  const rival = homeId === w.userClubId ? game.away : game.home;
  for (const l of rival.players) {
    if (!w.players[l.playerId] || l.seconds < 60) continue;
    const cur = w.knowledge?.[l.playerId] ?? 0;
    if (cur >= 65) continue;
    raiseKnowledge(w, l.playerId, 0, 4 + Math.min(8, l.seconds / 240));
    if ((w.knowledge![l.playerId] ?? 0) > 65) w.knowledge![l.playerId] = 65;
  }
}

// ---------- Horquillas ----------
/** Número pseudoaleatorio estable por jugador y atributo (para que la horquilla no esté centrada en el valor real) */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

export type Shown = number | [number, number] | null;

/** Valor mostrado (escala 1–20) según el conocimiento: exacto, horquilla o desconocido */
export function shownValue(real: number, k: number, key: string, visible: boolean): Shown {
  if (k >= 90) return real;
  if (!visible && k < 30) return null;
  const half = Math.max(1, Math.round(((100 - k) / 100) * (visible ? 5 : 6)));
  const width = half * 2;
  // Posición del valor real dentro de la horquilla, fija para cada jugador y atributo
  const a = Math.floor(hash(key) * (width + 1));
  let lo = real - a, hi = real + (width - a);
  if (lo < 1) { hi += 1 - lo; lo = 1; }
  if (hi > 20) { lo -= hi - 20; hi = 20; }
  return [Math.max(1, lo), Math.min(20, hi)];
}

// ---------- Ojeadores ----------
const FIRST = ['Paco', 'Luis', 'Marta', 'Jordi', 'Ana', 'Iñaki', 'Rubén', 'Nuria', 'Sergio', 'Elena', 'Toni', 'Carmen', 'Xavi', 'Lucía', 'Andrés', 'Pilar'];
const LAST = ['Ortega', 'Vidal', 'Lozano', 'Arrieta', 'Ferrer', 'Castaño', 'Uriarte', 'Molina', 'Rey', 'Salas', 'Prats', 'Iglesias', 'Bravo', 'Otero', 'Garrido', 'Soler'];

function newScout(w: World, judging: number): Scout {
  const rng = makeRng(w);
  return {
    id: nextId(w, 'sc'), name: `${rng.pick(FIRST)} ${rng.pick(LAST)}`, age: rng.int(29, 62), judging,
    salary: roundMoney(25_000 + judging * judging * 450),
  };
}

/** Ojeadores al empezar: dos en el club y una bolsa de libres */
export function initialScouts(w: World): void {
  const rng = makeRng(w);
  w.scouts = [newScout(w, rng.int(8, 12)), newScout(w, rng.int(6, 11))];
  w.scoutPool = Array.from({ length: 6 }, () => newScout(w, rng.int(6, 18)));
  w.assignments = [];
  w.scoutReports = [];
}

const durationDays = (kind: 'player' | 'club', judging: number) =>
  kind === 'player' ? Math.max(4, Math.round(12 - judging / 2.5)) : Math.max(8, Math.round(30 - judging));

export function assignScout(w: World, scoutId: string, kind: 'player' | 'club', targetId: string): ScoutAssignment {
  const scout = (w.scouts ?? []).find(s => s.id === scoutId);
  if (!scout) throw new Error('Ese ojeador no trabaja en el club.');
  if ((w.assignments ?? []).some(a => a.scoutId === scoutId)) throw new Error(`${scout.name} ya tiene un encargo. Cancélalo o espera a que termine.`);
  if (kind === 'player') {
    const p = w.players[targetId];
    if (!p) throw new Error('Jugador no encontrado.');
    if (p.teamId === w.userClubId) throw new Error('Es un jugador de tu plantilla: ya lo conoces.');
  } else {
    if (!w.clubs[targetId] && !w.foreign?.clubs[targetId]) throw new Error('Club no encontrado.');
    if (targetId === w.userClubId) throw new Error('Es tu propio club.');
  }
  const a: ScoutAssignment = { id: nextId(w, 'as'), scoutId, kind, targetId, days: durationDays(kind, scout.judging), done: 0 };
  (w.assignments ??= []).push(a);
  return a;
}

/** Elige el ojeador libre con mejor criterio */
export function freeScout(w: World): Scout | undefined {
  return (w.scouts ?? []).filter(s => !(w.assignments ?? []).some(a => a.scoutId === s.id)).sort((a, b) => b.judging - a.judging)[0];
}

export function cancelAssignment(w: World, id: string): void {
  w.assignments = (w.assignments ?? []).filter(a => a.id !== id);
}

export function hireScout(w: World, scoutId: string): Scout {
  if ((w.scouts ?? []).length >= MAX_SCOUTS) throw new Error(`Ya tienes ${MAX_SCOUTS} ojeadores, el máximo.`);
  const s = (w.scoutPool ?? []).find(x => x.id === scoutId);
  if (!s) throw new Error('Ese ojeador ya no está disponible.');
  w.scoutPool = w.scoutPool!.filter(x => x.id !== scoutId);
  w.scouts!.push(s);
  if (w.userClubId) addFinance(w, w.userClubId, `Fichaje del ojeador ${s.name}`, -Math.round(s.salary * 0.25));
  return s;
}

export function releaseScout(w: World, scoutId: string): void {
  const s = (w.scouts ?? []).find(x => x.id === scoutId);
  if (!s) throw new Error('Ese ojeador no trabaja en el club.');
  w.scouts = w.scouts!.filter(x => x.id !== scoutId);
  w.assignments = (w.assignments ?? []).filter(a => a.scoutId !== scoutId);
  w.scoutPool = [...(w.scoutPool ?? []), s].slice(-8);
  if (w.userClubId) addFinance(w, w.userClubId, `Indemnización al ojeador ${s.name}`, -Math.round(s.salary * 0.5));
}

/** Avanza los encargos los días indicados y entrega los informes terminados */
export function scoutingDays(w: World, days: number): void {
  if (days <= 0 || !w.assignments?.length) return;
  for (const a of [...w.assignments]) {
    a.done += days;
    if (a.done < a.days) continue;
    const scout = w.scouts!.find(s => s.id === a.scoutId);
    w.assignments = w.assignments!.filter(x => x !== a);
    if (!scout) continue;
    const quality = scout.judging;
    if (a.kind === 'player') {
      const p = w.players[a.targetId];
      if (!p) continue;
      raiseKnowledge(w, p.id, Math.min(100, 72 + quality * 1.4));
      addNews(w, 'info', `Informe de ojeo: ${p.name}`, `${scout.name} ha terminado su informe. Los atributos de ${p.name} ya se ven con más detalle en su ficha.`);
    } else {
      const club = w.clubs[a.targetId] ?? w.foreign?.clubs[a.targetId];
      if (!club) continue;
      const players = w.clubs[a.targetId] ? roster(w, club.id) : Object.values(w.players).filter(p => p.abroad?.clubId === club.id);
      for (const p of players) raiseKnowledge(w, p.id, Math.min(92, 50 + quality * 1.6));
      addNews(w, 'info', `Informe de ojeo: ${club.name}`, `${scout.name} ha visto a toda la plantilla de ${club.name}. Los datos de sus jugadores ya se ven con más detalle.`);
    }
    (w.scoutReports ??= []).unshift({ id: nextId(w, 'rp'), date: w.date, kind: a.kind, targetId: a.targetId, scoutName: scout.name });
    w.scoutReports.length = Math.min(w.scoutReports.length, 30);
  }
}

/** Sueldos de los ojeadores (se cobran por jornada de liga) */
export function payScouts(w: World): void {
  if (!w.userClubId || !w.scouts?.length) return;
  const total = w.scouts.reduce((s, x) => s + x.salary, 0);
  addFinance(w, w.userClubId, 'Sueldos de los ojeadores (jornada)', -total / 34);
}

/** Texto del potencial según lo que se sabe */
export function potentialKnown(k: number): boolean { return k >= 60; }

export const overallShown = (p: PlayerRecord, k: number): Shown =>
  shownValue(Math.max(1, Math.min(20, Math.round(overall(p) / 5))), k, p.id + ':ovr', true);
