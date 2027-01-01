// Aprender otro puesto: un programa con objetivos que se pueden comprobar.
//
//  - Solo a un puesto vecino. Hay tres atributos que trabajar, los que pide el puesto nuevo, y unos minutos que jugar en él.
//  - Cada meta es lo normal en jugadores de su nivel que ya juegan ahí, sin pedir más de lo que puede mejorar en unos diez meses.
//  - Mientras dura, el jugador progresa algo menos en lo demás y pierde un poco de lo que deja de trabajar.
//  - Cuanto más avanza, más cómodo está en ese puesto, también en los partidos. Lo aprendido no se olvida (`posSkill`).
//  - Cuando cumple todo, el usuario decide si pasa a ser su puesto natural. La media se recalcula con lo que pide el puesto nuevo.
//  No usa azar.
import { overall } from '../engine/engine.js';
import type { Attributes, PlayerLine, Position } from '../engine/types.js';
import { loadOf, staffQuality } from './club.js';
import { addDays } from './dates.js';
import type { PlayerRecord, World } from './model.js';
import { has } from './personality.js';
import { POS_NAME, heightGap, positionFit, skillIn } from './positions.js';
import { addNews } from './world.js';

type Key = keyof Attributes;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const MAX_PROGRAMS = 3;
/** Minutos en el puesto, en partidos oficiales, amistosos o del filial */
export const GOAL_MINUTES = 200;
const MAX_HEIGHT_GAP = 6;

/** Lo que se trabaja para pasar de un puesto al de al lado, y lo que se deja de trabajar */
const ROUTES: Record<string, { work: [Key, Key, Key]; leave: Key[] }> = {
  '1-2': { work: ['three', 'midRange', 'perimeterDef'], leave: ['passing', 'vision'] },
  '2-1': { work: ['ballHandling', 'passing', 'vision'], leave: ['midRange', 'finishing'] },
  '2-3': { work: ['defReb', 'strength', 'finishing'], leave: ['ballHandling', 'passing'] },
  '3-2': { work: ['ballHandling', 'three', 'passing'], leave: ['strength', 'defReb'] },
  '3-4': { work: ['interiorDef', 'strength', 'defReb'], leave: ['perimeterDef', 'ballHandling'] },
  '4-3': { work: ['perimeterDef', 'ballHandling', 'three'], leave: ['post', 'offReb'] },
  '4-5': { work: ['interiorDef', 'post', 'block'], leave: ['three', 'perimeterDef'] },
  '5-4': { work: ['three', 'perimeterDef', 'jumping'], leave: ['post', 'offReb'] },
};
export interface Goal { key: Key; from: number; /** Meta en la escala que se ve, 1–20 */ goal: number }
/** Si después del programa aún le faltaría más que esto para lo normal en el puesto, no se ofrece */
const TOO_FAR = 12;
export interface Conversion { to: Position; since: string; goals: Goal[]; seconds: number; /** Todo cumplido: falta decidir */ done?: boolean; /** Metas ya contadas en el buzón */ told?: string[] }

const names = (l: string[]) => (l.length < 2 ? l[0] ?? '' : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);
const shown = (v: number) => Math.round(v / 5);
export const goalMet = (p: PlayerRecord, g: Goal) => shown(p.attrs[g.key]) >= g.goal;
export const minutesMet = (c: Conversion) => c.seconds >= GOAL_MINUTES * 60;
const as = (p: PlayerRecord, to: Position): PlayerRecord => ({ ...p, position: to });
/** Media que tendría con ese puesto como natural */
export const overallAs = (p: PlayerRecord, to: Position) => overall(as(p, to));

/** Lo que mejora al mes cada atributo del programa (escala interna) */
export function monthlyStep(w: World, p: PlayerRecord): number {
  const base = p.age <= 19 ? 1.7 : p.age <= 21 ? 1.5 : p.age <= 24 ? 1.2 : p.age <= 28 ? 0.9 : p.age <= 31 ? 0.6 : 0.35;
  return base * (0.7 + staffQuality(w, p.teamId ?? w.userClubId!, p.youth ? 'youth' : 'assistant') / 30) * loadOf(p).dev * (has(p, 'profesional') ? 1.15 : 1);
}

/** Metas para pasar a un puesto: la media de los 25 jugadores de ese puesto con un nivel más parecido */
function goalsFor(w: World, p: PlayerRecord, to: Position): { goals: Goal[]; far: Key[] } {
  const level = overallAs(p, to), peers = Object.values(w.players).filter(q => q.position === to && q !== p && q.teamId)
    .sort((a, b) => Math.abs(overall(a) - level) - Math.abs(overall(b) - level)).slice(0, 25), cap = monthlyStep(w, { ...p, plan: undefined }) * 10;
  const far: Key[] = [], goals = ROUTES[`${p.position}-${to}`].work.map(key => {
    const normal = peers.reduce((s, q) => s + q.attrs[key], 0) / Math.max(1, peers.length), now = p.attrs[key];
    if (normal - now - cap > TOO_FAR) far.push(key);
    return { key, from: now, goal: now >= normal ? shown(normal) : Math.max(shown(now), shown(Math.min(normal, now + cap))) };
  });
  return { goals, far };
}
/** Meses que faltan para las metas de atributos al ritmo de ahora */
function monthsLeft(w: World, p: PlayerRecord, goals: Goal[]): number {
  const step = Math.max(0.05, monthlyStep(w, p));
  return Math.ceil(Math.max(0, ...goals.map(g => (goalMet(p, g) ? 0 : (g.goal * 5 - 2.5 - p.attrs[g.key]) / step))));
}

export interface ConversionOption { to: Position; name: string; fit: number; learned: boolean; blocked: string | null; rating: number; goals: Goal[]; months: number }
/** Puestos a los que puede pasar, con lo que costaría */
export function conversionOptions(w: World, p: PlayerRecord): ConversionOption[] {
  return ([p.position - 1, p.position + 1].filter(x => x >= 1 && x <= 5) as Position[]).map(to => {
    const learned = (p.posSkill?.[to] ?? 0) >= 1, gap = heightGap(p, to), { goals, far } = goalsFor(w, p, to);
    return { to, name: POS_NAME[to], fit: positionFit(p).find(x => x.position === to)?.value ?? 0, learned, rating: shown(overallAs(p, to)), goals, months: monthsLeft(w, p, goals),
      blocked: learned || (gap <= MAX_HEIGHT_GAP && !far.length) ? null : far.length && gap <= MAX_HEIGHT_GAP ? `Le falta demasiado en ${names(far.map(k => LABEL[k] ?? k))}.` : `Con ${(p.heightCm / 100).toFixed(2).replace('.', ',')} m no da la talla para ese puesto.` };
  });
}

function own(w: World, id: string): PlayerRecord {
  const p = w.players[id];
  if (!p || !w.userClubId || p.teamId !== w.userClubId) throw new Error('Ese jugador no está en tu club.');
  return p;
}
const running = (w: World) => Object.values(w.players).filter(p => p.convert && p.teamId === w.userClubId);
export const programsOf = (w: World): PlayerRecord[] => (w.userClubId ? running(w) : []);

export function startConversion(w: World, id: string, to: number): string {
  const p = own(w, id);
  if (p.loan) throw new Error(`${p.name} está cedido en tu club: ese trabajo le toca al suyo.`);
  if (p.convert) throw new Error(`${p.name} ya está aprendiendo otro puesto.`);
  const o = conversionOptions(w, p).find(x => x.to === to);
  if (!o) throw new Error('Solo puede aprender un puesto vecino al suyo.');
  if (o.learned) throw new Error('Ese puesto ya lo domina.');
  if (o.blocked) throw new Error(o.blocked);
  if (running(w).length >= MAX_PROGRAMS) throw new Error(`El cuerpo técnico puede llevar ${MAX_PROGRAMS} programas a la vez. Termina o deja alguno.`);
  p.convert = { to: o.to, since: w.date, goals: o.goals, seconds: 0, told: o.goals.filter(g => goalMet(p, g)).map(g => g.key) };
  return `${p.name} empieza a prepararse como ${o.name.toLowerCase()}.`;
}
export function stopConversion(w: World, id: string): string {
  const p = own(w, id);
  if (!p.convert) throw new Error('No tiene ningún programa en marcha.');
  keep(p);
  settle(w, id, 'mantener');
  return `${p.name} deja el programa. Conserva lo que ha aprendido.`;
}
/** Si se decide en la ficha, la pregunta del buzón queda contestada */
function settle(w: World, id: string, key: string): void {
  for (const n of w.news) if (n.decision?.type === 'puesto' && n.decision.payload?.playerId === id && !n.decision.resolved) n.decision.resolved = key;
}
/** Guarda lo aprendido y cierra el programa */
function keep(p: PlayerRecord): void {
  const to = p.convert!.to, v = p.convert!.done ? 1 : Math.round(skillIn(p, to) * 100) / 100;
  delete p.convert;
  (p.posSkill ??= {})[to] = v;
}

/** Pasa a ser su puesto natural. Necesita dominarlo */
export function switchPosition(w: World, id: string, to: number): string {
  const p = own(w, id), pos = to as Position, ready = (p.convert?.to === to && p.convert.done) || (p.posSkill?.[pos] ?? 0) >= 1;
  if (!ready || Math.abs(p.position - to) !== 1) throw new Error('Todavía no domina ese puesto.');
  const old = p.position, before = overall(p);
  delete p.convert;
  settle(w, id, 'cambiar');
  p.position = pos;
  // Su margen de mejora es el mismo: se mueve con la media
  const d = overall(p) - before;
  p.potential = Math.max(overall(p), p.potential + d);
  if (p.firstPotential !== undefined) p.firstPotential += d;
  if (p.ovrSeasonStart !== undefined) p.ovrSeasonStart += d;
  p.posSkill = { ...p.posSkill, [pos]: 1, [old]: 1 };
  return `${p.name} ya es ${POS_NAME[pos].toLowerCase()}. Como ${POS_NAME[old].toLowerCase()} sigue muy cómodo.`;
}

/** Tras cada partido: minutos en el puesto que aprende */
export function conversionMatch(w: World, p: PlayerRecord, l: PlayerLine): void {
  const c = p.convert;
  if (!c || c.done || p.teamId !== w.userClubId) return;
  const before = minutesMet(c);
  c.seconds += l.off?.[c.to] ?? 0;
  if (!before && minutesMet(c)) check(w, p, ['minutos']);
}

/** Una vez al mes: el trabajo del programa */
export function conversionMonth(w: World, months: number): void {
  if (months <= 0) return;
  for (const p of Object.values(w.players)) {
    const c = p.convert;
    if (!c) continue;
    if (p.teamId !== w.userClubId) {
      // Cedido, el programa espera a que vuelva; si se ha ido, se acaba
      if (!w.userClubId || p.loan?.from !== w.userClubId) keep(p);
      continue;
    }
    if (c.done || (p.injury && p.injury.daysLeft > 10)) continue;
    const step = monthlyStep(w, p) * months, full = overall(p) >= p.potential;
    for (const g of c.goals) if (!goalMet(p, g)) p.attrs[g.key] = Math.round(Math.min(Math.max(p.attrs[g.key], g.goal * 5), p.attrs[g.key] + step) * 10) / 10;
    for (const k of ROUTES[`${p.position}-${c.to}`].leave) p.attrs[k] = Math.round(clamp(p.attrs[k] - step * (full ? 0.8 : 0.3), 1, 99) * 10) / 10;
    check(w, p, []);
  }
}

const LABEL: Partial<Record<Key, string>> = { three: 'tiro de tres', midRange: 'media distancia', perimeterDef: 'defensa exterior', ballHandling: 'manejo de balón', passing: 'pase', vision: 'visión de juego', defReb: 'rebote defensivo', strength: 'fuerza', finishing: 'finalización', interiorDef: 'defensa interior', post: 'juego de poste', block: 'tapones', jumping: 'salto' };

/** Avisa de las metas nuevas y, si están todas, pide la decisión */
function check(w: World, p: PlayerRecord, extra: string[]): void {
  const c = p.convert!, met = c.goals.filter(g => goalMet(p, g)), fresh = [...met.filter(g => !c.told?.includes(g.key)).map(g => g.key as string), ...extra];
  const name = POS_NAME[c.to].toLowerCase(), from = POS_NAME[p.position].toLowerCase();
  c.told = [...new Set([...(c.told ?? []), ...fresh])];
  const links = [{ label: `Ver a ${p.name}`, to: `jugador/${p.id}` }];
  if (met.length === c.goals.length && minutesMet(c)) {
    c.done = true;
    const now = shown(overall(p)), then = shown(overallAs(p, c.to));
    addNews(w, 'staff', `${p.name} ya puede jugar de ${name}`, `Ha cumplido los cuatro objetivos. Ahora es ${from} con media ${now}; como ${name} tendría ${then}, porque cada puesto valora cosas distintas. Su margen de mejora no cambia, y en el puesto que no elijas seguirá muy cómodo.`,
      { from: p.youth ? 'Director de cantera' : 'Segundo entrenador', important: true, links, decision: { type: 'puesto', payload: { playerId: p.id, to: String(c.to) }, expires: addDays(w.date, 30), options: [
        { key: 'cambiar', label: `Que sea ${name}`, hint: `Pasa a ser su puesto natural. Media: ${then}.` },
        { key: 'mantener', label: `Que siga como ${from}`, hint: `Sigue con media ${now} y puede ayudar de ${name}.` },
      ] } });
    return;
  }
  if (!fresh.length) return;
  const what = fresh.map(k => (k === 'minutos' ? `los ${GOAL_MINUTES} minutos en el puesto` : LABEL[k as Key] ?? k)), left = [...c.goals.filter(g => !goalMet(p, g)).map(g => LABEL[g.key] ?? g.key), ...(minutesMet(c) ? [] : [`jugar ${GOAL_MINUTES - Math.floor(c.seconds / 60)} minutos más de ${name}`])];
  addNews(w, 'staff', `${p.name} avanza como ${name}`, `Objetivo cumplido: ${names(what)}. Le falta: ${names(left)}.`, { from: p.youth ? 'Director de cantera' : 'Segundo entrenador', important: false, links });
}

export function answerConversion(w: World, id: string, option: string, to: number): string {
  const p = own(w, id);
  if (option === 'cambiar') return switchPosition(w, id, to);
  if (p.convert) { keep(p); p.posSkill![to as Position] = 1; }
  return `${p.name} sigue como ${POS_NAME[p.position].toLowerCase()} y ya sabe jugar de ${POS_NAME[to].toLowerCase()}.`;
}
/** Para la ficha y Entrenamiento */
export function conversionStatus(w: World, p: PlayerRecord) {
  const c = p.convert;
  if (!c) return null;
  return { to: c.to, name: POS_NAME[c.to], since: c.since, done: !!c.done, minutes: Math.min(GOAL_MINUTES, Math.floor(c.seconds / 60)), goalMinutes: GOAL_MINUTES, months: monthsLeft(w, p, c.goals), rating: shown(overallAs(p, c.to)), fit: positionFit(p).find(x => x.position === c.to)?.value ?? 0,
    goals: c.goals.map(g => ({ key: g.key as string, from: shown(g.from), now: shown(p.attrs[g.key]), goal: g.goal, met: goalMet(p, g) })) };
}
