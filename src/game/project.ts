// Proyecto de cada club de la máquina: a qué aspira y, por eso, a quién ficha, a quién renueva y a quién vende. Junto con lo que le falta en
// la plantilla y la manera de jugar de su entrenador, decide el orden de sus candidatos en el mercado. El dinero manda siempre: esto solo
// ordena entre los que puede pagar.
import { overall } from '../engine/engine.js';
import type { Attributes, Position } from '../engine/types.js';
import { coachOf } from './coaches.js';
import { fixed01 } from './fitness.js';
import type { ClubRecord, PlayerRecord, World } from './model.js';
import { roster } from './rosters.js';

export type ProjectKey = 'titulo' | 'crecer' | 'cantera' | 'permanencia';
export const PROJECT: Record<ProjectKey, { label: string; text: string }> = {
  titulo: { label: 'Ganar ya', text: 'Busca jugadores hechos que rindan desde el primer día y no le gusta vender a los importantes.' },
  crecer: { label: 'Crecer paso a paso', text: 'Prefiere jugadores en su mejor edad, que le duren varios años.' },
  cantera: { label: 'Formar y vender', text: 'Apuesta por jóvenes con futuro, les da minutos y escucha ofertas por los demás.' },
  permanencia: { label: 'Salvar la categoría', text: 'Mira mucho el precio: agentes libres y veteranos que ayuden ahora.' },
};

/** Los modestos y los grandes, según su objetivo; los de en medio se reparten entre crecer y formar, y eso no cambia de un año a otro */
export function projectOf(w: World, c: ClubRecord): ProjectKey {
  if (c.objective === 'title') return 'titulo';
  if (c.objective === 'avoidRelegation') return 'permanencia';
  return (c.facilities?.youth ?? 2) >= 4 || fixed01(c.id, 7) < 0.4 ? 'cantera' : 'crecer';
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Cuánto encaja en la manera de jugar del entrenador, de −3 a 3, y por qué */
export function styleFit(w: World, c: ClubRecord, p: PlayerRecord): { value: number; why: string | null } {
  const coach = coachOf(w, c.id);
  if (!coach) return { value: 0, why: null };
  const s = coach.style, q = overall(p), big = p.position >= 4, list: [number, string][] = [];
  const add = (weight: number, keys: (keyof Attributes)[], why: string) => { if (weight > 0) list.push([weight * clamp((keys.reduce((t, k) => t + p.attrs[k], 0) / keys.length - q) * 0.09, -2, 2), why]); };
  add((s.pace - 0.55) * 4, ['speed', 'stamina'], 'corre bien y quieren jugar rápido');
  add((0.42 - s.pace) * 4, ['iq', 'passing'], 'lee bien el juego y les gustan las posesiones largas');
  add((s.three - 0.1) * 4, ['three'], 'abre la pista con su tiro de tres');
  add(big ? (-0.1 - s.three) * 4 : 0, ['post', 'finishing'], 'juega bien cerca del aro');
  add((s.pressure - 0.58) * 5, ['perimeterDef', 'steal'], 'aprieta en defensa');
  if (big) { add(s.pnr === 'switch' ? 0.8 : 0, ['perimeterDef'], 'puede defender lejos del aro'); add(s.pnr === 'drop' ? 0.6 : 0, ['interiorDef', 'block'], 'protege el aro'); }
  const value = clamp(list.reduce((t, [v]) => t + v, 0), -3, 3), top = list.sort((a, b) => b[0] - a[0])[0];
  return { value, why: top && top[0] >= 0.35 ? top[1] : null };
}

/** Lo que suma o resta un jugador por el proyecto del club, en puntos de nivel (a los jóvenes se les calcula el techo a ojo) */
export function projectFit(w: World, c: ClubRecord, p: PlayerRecord): { value: number; why: string | null } {
  const room = Math.max(0, p.potential - overall(p) + (fixed01(p.id + c.id, 3) - 0.5) * 8);
  switch (projectOf(w, c)) {
    case 'titulo': return p.age <= 21 ? { value: -1.5, why: null } : p.age >= 26 && p.age <= 32 ? { value: 1, why: 'tiene experiencia para competir ya' } : { value: 0, why: null };
    case 'cantera': return p.age <= 23 ? { value: clamp(room * 0.35, 0, 4), why: room >= 5 ? 'es joven y tiene mucho margen' : null } : { value: p.age >= 30 ? -2.5 : 0, why: null };
    case 'permanencia': return !p.teamId && !p.abroad ? { value: 1.5, why: p.age >= 30 ? 'conoce el oficio y ayuda ahora' : null } : { value: p.age >= 30 ? 0.5 : 0, why: p.age >= 30 ? 'conoce el oficio y ayuda ahora' : null };
    default: return p.age >= 23 && p.age <= 28 ? { value: 1.5, why: 'está en su mejor edad' } : { value: p.age >= 32 ? -1.5 : 0, why: null };
  }
}

/** Todo junto, para ordenar candidatos: entre −5 y 6 puntos de nivel */
export const fit = (w: World, c: ClubRecord, p: PlayerRecord): number => (c.id === w.userClubId ? 0 : styleFit(w, c, p).value * 0.8 + projectFit(w, c, p).value);
/** Por qué lo quieren, para la prensa y las ofertas */
export function fitReason(w: World, c: ClubRecord, p: PlayerRecord): string | null {
  const s = styleFit(w, c, p), j = projectFit(w, c, p);
  return (s.value > j.value ? s.why ?? j.why : j.why ?? s.why);
}

export interface PosNeed { pos: Position; score: number; best: number; count: number }
/** Qué puestos le urgen más: compara el mejor y el segundo de cada uno con el nivel de su propia rotación. Más de 4, es un hueco claro */
export function posNeeds(w: World, clubId: string): PosNeed[] {
  const all = roster(w, clubId).filter(p => !(p.injury && p.injury.daysLeft >= 21)), top = all.map(p => overall(p)).sort((a, b) => b - a).slice(0, 8);
  const level = top.reduce((s, v) => s + v, 0) / Math.max(1, top.length);
  return ([1, 2, 3, 4, 5] as Position[]).map(pos => {
    const at = all.filter(p => p.position === pos).sort((a, b) => overall(b) - overall(a)), [a, b] = at;
    // Un titular mayor o que acaba contrato también es un hueco a la vista
    const soon = a && (a.age >= 34 || (a.contract?.years ?? 1) <= 1) ? 1 : 0;
    return { pos, best: a ? overall(a) : 0, count: at.length, score: (a ? Math.max(0, level + 1 - overall(a)) : 14) + (b ? Math.max(0, level - 6 - overall(b)) * 0.4 : 4) + soon };
  }).sort((x, y) => y.score - x.score);
}

/** Lo que cambia el precio que pide por los suyos según el proyecto */
export function sellFactor(w: World, c: ClubRecord, p: PlayerRecord, rank: number): number {
  if (c.id === w.userClubId) return 1;
  const k = projectOf(w, c);
  return k === 'cantera' ? (p.age <= 22 ? 1.25 : 0.88) : k === 'titulo' ? (rank < 7 ? 1.15 : 0.95) : k === 'permanencia' ? 0.93 : 1;
}

/** Más o menos ganas de renovar a un jugador que acaba contrato */
export function renewBias(w: World, c: ClubRecord, p: PlayerRecord): number {
  const k = projectOf(w, c), s = styleFit(w, c, p).value * 0.03;
  return s + (k === 'cantera' ? (p.age <= 23 ? 0.12 : p.age >= 31 ? -0.15 : 0) : k === 'titulo' ? (p.age <= 21 ? -0.08 : p.age <= 33 ? 0.05 : 0) : k === 'permanencia' && p.age >= 30 ? 0.05 : 0);
}

/** Jóvenes que quiere tener en el primer equipo */
export const youngTarget = (w: World, c: ClubRecord): number => ({ cantera: 3, titulo: 1, crecer: 2, permanencia: 2 })[projectOf(w, c)];
