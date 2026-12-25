// Sistemas de juego y dominio (familiaridad) de cada jugador con cada uno.
//  - Cada club tiene uno o varios sistemas (táctica completa con nombre); el activo es con el que se empieza el partido.
//  - Plan de partido: reglas que cambian de sistema solas según el marcador y el momento.
//  - Cada jugador domina cada sistema de su club (0–100). Se aprende entrenando (sobre todo preparación de partido y
//    táctica) y jugando con él. Un fichaje llega sin conocerlo; cambiar mucho un sistema hace perder dominio.
import type { GamePlanRule, Tactic } from '../engine/types.js';
import { has } from './personality.js';
import { staffQuality } from './club.js';
import type { ClubRecord, PlayerRecord, World } from './model.js';
import { available, makeRng, roster } from './world.js';

export interface TacticSystem {
  id: string; name: string; tactic: Tactic;
  /** Cómo estaba y cuánto la dominaba cada uno la última vez que se entrenó o se jugó: los cambios se comparan con esto */
  before?: { tactic: Tactic; fam: Record<string, number> };
}
export type PlanWhen = GamePlanRule['when'];
export interface PlanRule { when: PlanWhen; margin: number; fromPeriod: number; systemId: string }

export const MAX_SYSTEMS = 5;
export const MAX_PLAN_RULES = 3;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------- Sistemas ----------
/** Sistemas del club; si no tiene, crea el principal a partir de su táctica */
export function systemsOf(c: ClubRecord): TacticSystem[] {
  if (!c.systems?.length) {
    c.systems = [{ id: 's1', name: 'Sistema principal', tactic: stripTactic(c.tactic) }];
    c.activeSystem = 's1';
  }
  return c.systems;
}

const stripTactic = (t: Tactic): Tactic => { const { id: _i, name: _n, ...rest } = t; return rest; };

export function activeSystem(c: ClubRecord): TacticSystem {
  const list = systemsOf(c);
  return list.find(s => s.id === c.activeSystem) ?? list[0];
}

/** Táctica lista para el motor (con el id y el nombre del sistema) */
export const engineTactic = (s: TacticSystem): Tactic => ({ ...s.tactic, id: s.id, name: s.name });

/** Hace activo un sistema: es con el que se empieza el próximo partido */
export function setActiveSystem(w: World, c: ClubRecord, id: string): void {
  const s = systemsOf(c).find(x => x.id === id);
  if (!s) throw new Error('Ese sistema no existe.');
  c.activeSystem = s.id;
  c.tactic = engineTactic(s);
  refreshClubFamiliarity(w, c.id);
}

/** Nuevo sistema copiando otro (los jugadores lo dominan igual que el original hasta que se cambie) */
export function createSystem(w: World, c: ClubRecord, name: string, fromId?: string): TacticSystem {
  const list = systemsOf(c);
  if (list.length >= MAX_SYSTEMS) throw new Error(`Puedes tener ${MAX_SYSTEMS} sistemas como máximo.`);
  const from = list.find(s => s.id === fromId) ?? activeSystem(c);
  let n = list.length + 1;
  while (list.some(s => s.id === `s${n}`)) n++;
  const s: TacticSystem = { id: `s${n}`, name: cleanName(name) || `Sistema ${n}`, tactic: structuredClone(from.tactic) };
  list.push(s);
  for (const p of roster(w, c.id)) setFam(p, c.id, s.id, famOf(p, c.id, from.id));
  return s;
}

export function renameSystem(c: ClubRecord, id: string, name: string): void {
  const s = systemsOf(c).find(x => x.id === id);
  if (!s) throw new Error('Ese sistema no existe.');
  s.name = cleanName(name) || s.name;
  if (c.activeSystem === s.id) c.tactic = engineTactic(s);
}

export function deleteSystem(w: World, c: ClubRecord, id: string): void {
  const list = systemsOf(c);
  if (list.length <= 1) throw new Error('Tiene que quedar al menos un sistema.');
  if (!list.some(s => s.id === id)) throw new Error('Ese sistema no existe.');
  c.systems = list.filter(s => s.id !== id);
  c.gamePlan = (c.gamePlan ?? []).filter(r => r.systemId !== id);
  if (c.activeSystem === id) setActiveSystem(w, c, c.systems[0].id);
  for (const p of roster(w, c.id)) if (p.tacticFam?.clubId === c.id) delete p.tacticFam.sys[id];
}

const cleanName = (s: string) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 32);

/**
 * Cambia la táctica de un sistema. Cuanto más cambia respecto a lo último que se entrenó, más dominio pierden los jugadores de
 * ESE sistema: mover un control y dejarlo como estaba, o probar una defensa en la pizarra y quitarla, no cuesta nada.
 * Devuelve los puntos que se pierden con este cambio (negativo si se recuperan).
 */
export function editSystem(w: World, c: ClubRecord, id: string, next: Tactic): number {
  const s = systemsOf(c).find(x => x.id === id);
  if (!s) throw new Error('Ese sistema no existe.');
  const ref = (s.before ??= { tactic: structuredClone(s.tactic), fam: Object.fromEntries(roster(w, c.id).map(p => [p.id, famOf(p, c.id, id)])) });
  const cost = (t: Tactic) => Math.round(Math.min(45, tacticDistance(ref.tactic, t) * 80));
  const total = cost(next), loss = total - cost(s.tactic);
  s.tactic = stripTactic(next);
  if (loss) for (const p of roster(w, c.id)) setFam(p, c.id, id, Math.max(0, (ref.fam[p.id] ?? famOf(p, c.id, id)) - total));
  if (c.activeSystem === id) c.tactic = engineTactic(s);
  refreshClubFamiliarity(w, c.id);
  return loss;
}

/** Distancia entre dos tácticas (0–1 aprox.): cambiar mucho el sistema hace perder dominio */
export function tacticDistance(a: Tactic, b: Tactic): number {
  const sliders = Math.abs(a.pace - b.pace) + Math.abs(a.shotBias - b.shotBias) / 2 + Math.abs(a.offRebFocus - b.offRebFocus) + Math.abs(a.defPressure - b.defPressure);
  const share = (t: Tactic) => {
    const tot = Object.values(t.plays).reduce((s, v) => s + (v ?? 0), 0) || 1;
    return Object.fromEntries(Object.entries(t.plays).map(([k, v]) => [k, (v ?? 0) / tot])) as Record<string, number>;
  };
  const sa = share(a), sb = share(b);
  const keys = new Set([...Object.keys(sa), ...Object.keys(sb)]);
  const plays = [...keys].reduce((s, k) => s + Math.abs((sa[k] ?? 0) - (sb[k] ?? 0)), 0);
  // La defensa también hay que entrenarla; las opciones de partido (reloj, faltas, rotación) casi no cuestan
  const defense = ((a.defense ?? 'individual') !== (b.defense ?? 'individual') ? 0.25 : 0)
    + ((a.pnrCoverage ?? 'drop') !== (b.pnrCoverage ?? 'drop') ? 0.1 : 0) + Math.abs((a.fullCourt ?? 0) - (b.fullCourt ?? 0)) * 0.1
    + ((a.defFocus ?? 'equilibrada') !== (b.defFocus ?? 'equilibrada') ? 0.06 : 0);
  return sliders / 4 + plays / 2 + defense;
}

// ---------- Plan de partido ----------
export function setGamePlan(c: ClubRecord, rules: PlanRule[]): void {
  const ids = new Set(systemsOf(c).map(s => s.id));
  const whens: PlanWhen[] = ['perdiendo', 'ganando', 'final_igualado'];
  c.gamePlan = rules.filter(r => ids.has(r.systemId) && whens.includes(r.when)).slice(0, MAX_PLAN_RULES).map(r => ({
    when: r.when, systemId: r.systemId,
    margin: clamp(Math.round(Number(r.margin) || 0), r.when === 'final_igualado' ? 0 : 1, 30),
    fromPeriod: clamp(Math.round(Number(r.fromPeriod) || 1), 1, 4),
  }));
}

/** Reglas para el motor */
export function enginePlans(c: ClubRecord): GamePlanRule[] | undefined {
  const list = systemsOf(c);
  const rules = (c.gamePlan ?? []).flatMap(r => {
    const s = list.find(x => x.id === r.systemId);
    return s ? [{ when: r.when, margin: r.margin, fromPeriod: r.fromPeriod, tactic: engineTactic(s) }] : [];
  });
  return rules.length ? rules : undefined;
}

// ---------- Dominio de los sistemas ----------
/** Lo que domina un recién llegado cualquier sistema del club (los listos aprenden antes, no saben más) */
export const NEW_FAM = 25;

export function famOf(p: PlayerRecord, clubId: string, sysId: string): number {
  if (p.tacticFam?.clubId !== clubId) return NEW_FAM;
  return p.tacticFam.sys[sysId] ?? NEW_FAM;
}

export function setFam(p: PlayerRecord, clubId: string, sysId: string, v: number): void {
  if (p.tacticFam?.clubId !== clubId) p.tacticFam = { clubId, sys: {} };
  p.tacticFam.sys[sysId] = Math.round(clamp(v, 0, 100) * 10) / 10;
}

/** ¿Acaba de llegar? (todavía no ha empezado a aprender los sistemas de su club) */
export const isNewcomer = (p: PlayerRecord) => !!p.teamId && p.tacticFam?.clubId !== p.teamId;

/** Dominio medio del equipo (sin la cantera) de un sistema; por defecto, del activo */
export function teamFamiliarity(w: World, clubId: string, sysId?: string): number {
  const c = w.clubs[clubId];
  if (!c) return 50;
  const id = sysId ?? activeSystem(c).id;
  const players = roster(w, clubId).filter(p => !p.youth);
  if (!players.length) return c.familiarity ?? 50;
  return players.reduce((s, p) => s + famOf(p, clubId, id), 0) / players.length;
}

export function refreshClubFamiliarity(w: World, clubId: string): void {
  const c = w.clubs[clubId];
  if (c) c.familiarity = Math.round(teamFamiliarity(w, clubId) * 10) / 10;
}

/** Ritmo de aprendizaje de un jugador: segundo entrenador, inteligencia y lo que ya sabe */
function learnRate(w: World, p: PlayerRecord, clubId: string, cur: number): number {
  const asst = 0.7 + staffQuality(w, clubId, 'assistant') / 35;  // 0,7–1,3
  return 0.7 * asst * (0.75 + p.attrs.iq / 200) * (1 - cur / 115) * (has(p, 'profesional') ? 1.15 : 1);
}

/** Un día de entrenamiento: `active` puntos al sistema activo y `others` a los demás (antes del ritmo de cada uno) */
export function famTraining(w: World, clubId: string, active: number, others: number): void {
  if (active <= 0 && others <= 0) return;
  const c = w.clubs[clubId];
  const list = systemsOf(c);
  const act = activeSystem(c).id;
  for (const s of list) delete s.before;
  for (const p of available(w, clubId)) {
    if (p.injury && p.injury.daysLeft > 0) continue;
    for (const s of list) {
      const gain = s.id === act ? active : others;
      if (gain <= 0) continue;
      const cur = famOf(p, clubId, s.id);
      setFam(p, clubId, s.id, cur + gain * learnRate(w, p, clubId, cur));
    }
  }
}

/** Tras un partido: cada jugador aprende el sistema según los minutos que ha jugado */
export function famAfterGame(w: World, clubId: string, lines: { playerId: string; seconds: number }[]): void {
  const c = w.clubs[clubId];
  if (!c) return;
  const act = activeSystem(c).id;
  for (const s of systemsOf(c)) delete s.before;
  for (const l of lines) {
    const p = w.players[l.playerId];
    if (!p || p.teamId !== clubId || l.seconds < 60) continue;
    const cur = famOf(p, clubId, act);
    setFam(p, clubId, act, cur + 2.2 * Math.min(1.3, l.seconds / 1800) * learnRate(w, p, clubId, cur));
  }
  refreshClubFamiliarity(w, clubId);
}

/** Dominio de cada sistema por jugador, para el motor (0–1) */
export function famMaps(w: World, clubId: string, playerIds: string[]): Record<string, Record<string, number>> {
  const c = w.clubs[clubId];
  const out: Record<string, Record<string, number>> = {};
  for (const s of systemsOf(c)) {
    out[s.id] = Object.fromEntries(playerIds.map(id => [id, famOf(w.players[id], clubId, s.id) / 100]));
  }
  return out;
}

/** Al empezar la partida o al migrar: sistemas y dominio inicial de cada jugador con su club */
export function initFamiliarity(w: World): void {
  const rng = makeRng(w);
  for (const c of Object.values(w.clubs)) {
    const base = c.familiarity ?? 55;
    const sys = systemsOf(c);
    c.tactic = engineTactic(activeSystem(c));
    for (const p of roster(w, c.id)) {
      if (p.tacticFam?.clubId === c.id) continue;
      for (const s of sys) setFam(p, c.id, s.id, base + rng.range(-8, 8));
    }
    refreshClubFamiliarity(w, c.id);
  }
}

/** En verano se olvida algo (y la plantilla cambia) */
export function seasonFamDecay(w: World): void {
  for (const p of Object.values(w.players)) {
    if (!p.tacticFam) continue;
    for (const k of Object.keys(p.tacticFam.sys)) p.tacticFam.sys[k] = Math.round(Math.max(30, p.tacticFam.sys[k] * 0.85) * 10) / 10;
  }
  for (const c of Object.values(w.clubs)) refreshClubFamiliarity(w, c.id);
}

export const famLabel = (v: number) => (v >= 80 ? 'Lo domina' : v >= 60 ? 'Lo conoce bien' : v >= 40 ? 'Aprendiendo' : 'No lo conoce');

// ---------- Validación de lo que llega de la interfaz ----------
const PLAYS = ['pickAndRoll', 'post', 'isolation', 'offScreen', 'cutsMotion', 'drive', 'horns', 'handoff', 'flex'] as const;

/** Táctica válida a partir de lo recibido; lo que falte o no valga se queda como en `cur` */
export function sanitizeTactic(input: Partial<Tactic> | undefined, cur: Tactic, playerIds?: Set<string>): Tactic {
  const t = input ?? {};
  const c01 = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? clamp(v, 0, 1) : d);
  const pick = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts as readonly unknown[]).includes(v) ? v as T : d;
  const goTo = t.goTo === null ? null
    : typeof t.goTo === 'string' && (!playerIds || playerIds.has(t.goTo)) ? t.goTo : cur.goTo ?? null;
  const sent = t.ownWeights && typeof t.ownWeights === 'object' ? t.ownWeights : undefined;
  const weights = sent || cur.ownWeights ? Object.fromEntries(Object.entries({ ...cur.ownWeights, ...sent })
    .filter(([k, v]) => /^j\d+$/.test(k) && typeof v === 'number' && isFinite(v)).map(([k, v]) => [k, clamp(v, 0, 50)])) : undefined;
  return {
    ...(cur.id ? { id: cur.id } : {}), ...(cur.name ? { name: cur.name } : {}),
    pace: c01(t.pace, cur.pace),
    shotBias: typeof t.shotBias === 'number' && isFinite(t.shotBias) ? clamp(t.shotBias, -1, 1) : cur.shotBias,
    offRebFocus: c01(t.offRebFocus, cur.offRebFocus),
    defPressure: c01(t.defPressure, cur.defPressure),
    plays: Object.fromEntries(PLAYS.map(k => {
      const nv = (t.plays as Record<string, unknown> | undefined)?.[k];
      return [k, typeof nv === 'number' && isFinite(nv) ? clamp(nv, 0, 100) : cur.plays[k] ?? 0];
    })) as Tactic['plays'],
    defense: pick(t.defense, ['individual', 'zona23', 'zona32', 'zona131'] as const, cur.defense ?? 'individual'),
    pnrCoverage: pick(t.pnrCoverage, ['drop', 'hedge', 'switch', 'blitz'] as const, cur.pnrCoverage ?? 'drop'),
    fullCourt: c01(t.fullCourt, cur.fullCourt ?? 0),
    clock: pick(t.clock, ['normal', 'agotar', 'rapido'] as const, cur.clock ?? 'normal'),
    fouls: pick(t.fouls, ['normal', 'evitar', 'tactica'] as const, cur.fouls ?? 'normal'),
    defFocus: pick(t.defFocus, ['equilibrada', 'cerrar_zona', 'negar_triple'] as const, cur.defFocus ?? 'equilibrada'),
    rotation: pick(t.rotation, ['corta', 'normal', 'larga'] as const, cur.rotation ?? 'normal'),
    goTo,
    // Jugadas de la pizarra: de fuera solo llega el peso de cada una; el dibujo lo pone el cuaderno
    ...(weights ? { ownWeights: weights } : {}),
    ...(cur.own ? { own: cur.own.map(p => ({ ...p, weight: weights?.[p.id] ?? p.weight })) } : {}),
  };
}
