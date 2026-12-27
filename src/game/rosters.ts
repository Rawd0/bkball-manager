// Plantillas por club. Buscar a los jugadores de un club recorre el mundo entero (unos 1.700 jugadores) y al avanzar un día
// se hace miles de veces, así que mientras se simula hay un índice por club. Para que nunca se quede viejo, todo cambio de
// equipo, de cantera a primer equipo, de club extranjero o de la lista de jugadores pasa por los ayudantes de aquí.
import type { PlayerRecord, World } from './model.js';

interface Index { first: Map<string, PlayerRecord[]>; youth: Map<string, PlayerRecord[]>; abroad: Map<string, PlayerRecord[]>; free: PlayerRecord[]; lent: Map<string, PlayerRecord[]> }
let active: World | null = null;
let index: Index | null = null;

/** Avisa de que alguna plantilla ha cambiado */
export function rosterChanged(): void { index = null; }

export function setTeam(p: PlayerRecord, teamId: string | null): void { p.teamId = teamId; index = null; }
export function setYouth(p: PlayerRecord, youth: boolean): void { p.youth = youth; index = null; }
export function setAbroad(p: PlayerRecord, abroad: PlayerRecord['abroad'] | undefined): void {
  if (abroad) p.abroad = abroad; else delete p.abroad;
  index = null;
}

export function setLoan(p: PlayerRecord, loan: PlayerRecord['loan'] | undefined): void {
  if (loan) p.loan = loan; else delete p.loan;
  index = null;
}

/** Mientras dura `fn`, las plantillas se leen del índice. Fuera de aquí siempre se buscan en el mundo */
export function withRosters<T>(w: World, fn: () => T): T {
  if (active === w) return fn();
  const outer = active;
  active = w; index = null;
  try { return fn(); } finally { active = outer; index = null; }
}

function current(w: World): Index | null {
  if (active !== w) return null;
  if (index) return index;
  const first = new Map<string, PlayerRecord[]>(), youth = new Map<string, PlayerRecord[]>(), abroad = new Map<string, PlayerRecord[]>(), free: PlayerRecord[] = [], lent = new Map<string, PlayerRecord[]>();
  for (const p of Object.values(w.players)) {
    if (p.loan) { const l = lent.get(p.loan.from); if (l) l.push(p); else lent.set(p.loan.from, [p]); }
    if (p.abroad) { const l = abroad.get(p.abroad.clubId); if (l) l.push(p); else abroad.set(p.abroad.clubId, [p]); }
    if (p.teamId) { const m = p.youth ? youth : first, l = m.get(p.teamId); if (l) l.push(p); else m.set(p.teamId, [p]); }
    else if (p.teamId === null && !p.abroad) free.push(p);
  }
  return (index = { first, youth, abroad, free, lent });
}

/** Con BKBALL_CHECK=1 se comprueba en cada lectura que el índice coincide con el mundo (para las auditorías) */
const CHECK = process.env.BKBALL_CHECK === '1';
function same(fast: PlayerRecord[], slow: PlayerRecord[], what: string): PlayerRecord[] {
  if (fast.length !== slow.length || fast.some((p, i) => p !== slow[i])) throw new Error(`Índice de plantillas desfasado (${what}): ${fast.map(p => p.id)} / ${slow.map(p => p.id)}`);
  return fast;
}

const slowFirst = (w: World, id: string) => Object.values(w.players).filter(p => p.teamId === id && !p.youth);
const slowYouth = (w: World, id: string) => Object.values(w.players).filter(p => p.teamId === id && p.youth);
const slowAbroad = (w: World, id: string) => Object.values(w.players).filter(p => p.abroad?.clubId === id);
const slowFree = (w: World) => Object.values(w.players).filter(p => p.teamId === null && !p.abroad);

/** Primer equipo de un club (sin la cantera). Siempre es una lista nueva: se puede ordenar sin miedo */
export function roster(w: World, clubId: string): PlayerRecord[] {
  const i = current(w);
  if (!i) return slowFirst(w, clubId);
  const list = i.first.get(clubId)?.slice() ?? [];
  return CHECK ? same(list, slowFirst(w, clubId), clubId) : list;
}
/** Cantera y filial de un club */
export function youthSquad(w: World, clubId: string): PlayerRecord[] {
  const i = current(w);
  if (!i) return slowYouth(w, clubId);
  const list = i.youth.get(clubId)?.slice() ?? [];
  return CHECK ? same(list, slowYouth(w, clubId), clubId + ' cantera') : list;
}
/** Plantilla de un club que no juega en las ligas de la partida (extranjero o de Segunda FEB) */
export function abroadRoster(w: World, clubId: string): PlayerRecord[] {
  const i = current(w);
  if (!i) return slowAbroad(w, clubId);
  const list = i.abroad.get(clubId)?.slice() ?? [];
  return CHECK ? same(list, slowAbroad(w, clubId), clubId + ' fuera') : list;
}
const slowLent = (w: World, id: string) => Object.values(w.players).filter(p => p.loan?.from === id);
/** Jugadores de un club que están cedidos en otro */
export function lentBy(w: World, clubId: string): PlayerRecord[] {
  const i = current(w);
  if (!i) return slowLent(w, clubId);
  const list = i.lent.get(clubId)?.slice() ?? [];
  return CHECK ? same(list, slowLent(w, clubId), clubId + ' cedidos') : list;
}
export function freeAgents(w: World): PlayerRecord[] {
  const i = current(w);
  if (!i) return slowFree(w);
  return CHECK ? same(i.free.slice(), slowFree(w), 'libres') : i.free.slice();
}
