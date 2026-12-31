// Listas de quinteto y convocatoria del usuario: varias, con nombre, y cuándo se usa cada una.
//  - Las listas mandan: `club.starters` y `club.squad` son siempre la copia, puesta al día, de la que está elegida.
//  - Una lista puede tener partidos asignados (liga, liga contra rivales modestos, copas, Europa): al llegar a la previa entra sola.
//  - Lo que el usuario elige a mano para un partido va por delante de lo asignado.
//  - Si alguien se marcha del club, su sitio lo ocupa el mejor disponible hasta que el usuario elija a otro.
import { overall } from '../engine/engine.js';
import { clubComps } from './competitions.js';
import { leagueClubs, leagueIdOf } from './leagues.js';
import { MATCHDAY_SQUAD, type ClubRecord, type CompId, type Fixture, type World } from './model.js';
import { available, squadStrength } from './world.js';

export type LineupUse = 'liga' | 'modestos' | 'copa' | 'europa';
export interface LineupList {
  id: string; name: string;
  /** Titulares por puesto (1–5) */
  starters: string[];
  /** Convocados elegidos a mano; sin ella, convocatoria automática */
  squad?: string[];
  /** La ha cambiado el usuario: en verano no se rehace */
  edited?: boolean;
}

export const MAX_LINEUPS = 8;
/** Un rival es modesto si su plantilla es claramente peor que la tuya y es de la mitad baja de su liga */
const MODEST_GAP = 5;

const isEurope = (comp: CompId) => comp === 'EL' || comp === 'EC' || comp === 'BCL';
/** Competiciones con cupos de jugadores de formación y extracomunitarios */
export const hasQuotas = (comp: CompId) => !isEurope(comp) && comp !== 'amistoso';
const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 32);

/** Listas del club; si no tiene, la primera sale del quinteto y la convocatoria que haya */
export function lineupsOf(c: ClubRecord): LineupList[] {
  if (!c.lineups?.length) {
    c.lineups = [{ id: 'l1', name: 'Habitual', starters: [...c.starters], ...(c.squad ? { squad: [...c.squad] } : {}) }];
    c.activeLineup = 'l1';
  }
  return c.lineups;
}

export function activeLineup(c: ClubRecord): LineupList {
  const list = lineupsOf(c);
  return list.find(l => l.id === c.activeLineup) ?? list[0];
}

export const lineup = (c: ClubRecord, id: string): LineupList => {
  const l = lineupsOf(c).find(x => x.id === id);
  if (!l) throw new Error('Esa lista no existe.');
  return l;
};

/** La lista con la plantilla de hoy: los titulares que ya no están, sustituidos por el mejor de su puesto (`gone`) */
export function resolveLineup(w: World, c: ClubRecord, l: LineupList): { starters: string[]; squad?: string[]; gone: { id: string; by: string | null }[] } {
  const own = available(w, c.id), here = new Set(own.map(p => p.id));
  const starters = [0, 1, 2, 3, 4].map(i => (here.has(l.starters[i]) ? l.starters[i] : ''));
  const gone: { id: string; by: string | null }[] = [];
  starters.forEach((id, i) => {
    if (id) return;
    const free = own.filter(p => !starters.includes(p.id));
    const inList = free.filter(p => l.squad?.includes(p.id));
    const from = inList.some(p => Math.abs(p.position - i - 1) <= 1) ? inList : free;
    const pick = [...from].sort((a, b) => Math.min(2, Math.abs(a.position - i - 1)) - Math.min(2, Math.abs(b.position - i - 1)) || overall(b) - overall(a))[0];
    if (pick) starters[i] = pick.id;
    if (l.starters[i]) gone.push({ id: l.starters[i], by: pick?.id ?? null });
  });
  const five = starters.filter(Boolean);
  if (!l.squad) return { starters: five, gone };
  // Los convocados que se han ido dejan su hueco: en el partido lo ocupa el mejor disponible
  let squad = [...new Set([...five, ...l.squad])];
  if (squad.length > MATCHDAY_SQUAD) squad = [...squad.filter(id => here.has(id)), ...squad.filter(id => !here.has(id))].slice(0, MATCHDAY_SQUAD);
  return { starters: five, squad, gone };
}

/** Pone en el club la lista elegida, con la plantilla de hoy */
export function applyLineup(w: World, c: ClubRecord): void {
  const r = resolveLineup(w, c, activeLineup(c));
  if (r.starters.length === 5) c.starters = r.starters;
  if (r.squad) c.squad = r.squad; else delete c.squad;
}

const usesOf = (c: ClubRecord, id: string) => (Object.entries(c.lineupUse ?? {}) as [LineupUse, string][]).filter(([, l]) => l === id).map(([u]) => u);

/** Elige una lista. Si no tiene partidos asignados, pasa a ser la de los partidos sin lista propia */
export function setActiveLineup(w: World, c: ClubRecord, id: string): void {
  c.activeLineup = lineup(c, id).id;
  if (!usesOf(c, id).length) c.lineupBase = id;
  applyLineup(w, c);
}

/** Guarda en una lista (por defecto, la elegida) lo que ha cambiado el usuario */
export function saveLineup(w: World, c: ClubRecord, starters: string[], squad: string[] | null, l = activeLineup(c)): void {
  const now = resolveLineup(w, c, l);
  const same = (a?: string[] | null, b?: string[] | null) => [...(a ?? [])].join() === [...(b ?? [])].join() && !a === !b;
  if (!same(starters, now.starters)) { l.starters = [...starters]; l.edited = true; }
  const own = new Set(available(w, c.id).map(p => p.id));
  if (!same(squad && [...squad].sort(), now.squad?.filter(id => own.has(id)).sort())) {
    if (squad) l.squad = [...squad]; else delete l.squad;
    l.edited = true;
  }
  applyLineup(w, c);
}

/** El mejor quinteto por puestos sin contar con algunos jugadores */
function bestFive(w: World, c: ClubRecord, without: string[]): string[] {
  const own = available(w, c.id).filter(p => !p.injury), pool = own.filter(p => !without.includes(p.id));
  const l: LineupList = { id: '', name: '', starters: [] };
  const names = pool.length >= 5 ? pool : own;
  for (let i = 0; i < 5; i++) {
    const pick = names.filter(p => !l.starters.includes(p.id)).sort((a, b) => Math.min(2, Math.abs(a.position - i - 1)) - Math.min(2, Math.abs(b.position - i - 1)) || overall(b) - overall(a))[0];
    if (pick) l.starters.push(pick.id);
  }
  return l.starters.length === 5 ? l.starters : c.starters;
}

const freeName = (c: ClubRecord, name: string, except?: string) => {
  if (lineupsOf(c).some(l => l.id !== except && l.name.toLowerCase() === name.toLowerCase())) throw new Error(`Ya tienes una lista que se llama «${name}».`);
  return name;
};

/** Lista nueva: copia de otra (`from`), los mejores (`mejores`) o un quinteto sin los titulares de la elegida (`rotacion`). Queda elegida */
export function createLineup(w: World, c: ClubRecord, name: string, from?: string, use?: LineupUse): LineupList {
  const list = lineupsOf(c);
  if (list.length >= MAX_LINEUPS) throw new Error(`Puedes tener ${MAX_LINEUPS} listas como máximo.`);
  let n = list.length + 1;
  while (list.some(l => l.id === `l${n}`)) n++;
  const title = cleanName(name);
  if (!title) throw new Error('Ponle un nombre a la lista.');
  freeName(c, title);
  const base = list.find(l => l.id === from) ?? activeLineup(c);
  const now = resolveLineup(w, c, base);
  const l: LineupList = from === 'mejores' ? { id: `l${n}`, name: title, starters: bestFive(w, c, []) }
    : from === 'rotacion' ? { id: `l${n}`, name: title, starters: bestFive(w, c, now.starters) }
      : { id: `l${n}`, name: title, starters: now.starters, ...(now.squad ? { squad: now.squad } : {}) };
  l.edited = true;
  list.push(l);
  if (use) setLineupUse(c, use, l.id);
  setActiveLineup(w, c, l.id);
  return l;
}

export function renameLineup(c: ClubRecord, id: string, name: string): void {
  const l = lineup(c, id), title = cleanName(name);
  if (!title) throw new Error('Ponle un nombre a la lista.');
  l.name = freeName(c, title, id);
}

export function deleteLineup(w: World, c: ClubRecord, id: string): void {
  const l = lineup(c, id);
  if (lineupsOf(c).length < 2) throw new Error('Tiene que quedar al menos una lista.');
  c.lineups = lineupsOf(c).filter(x => x !== l);
  if (c.lineupUse) for (const k of Object.keys(c.lineupUse) as LineupUse[]) if (c.lineupUse[k] === id) delete c.lineupUse[k];
  if (c.lineupPick?.list === id) delete c.lineupPick;
  if (c.lineupBase === id) delete c.lineupBase;
  if (c.activeLineup === id) setActiveLineup(w, c, spareLineup(c).id);
}

/** Partidos en los que una lista entra sola (null: ninguna, se juega con la que esté elegida) */
export function setLineupUse(c: ClubRecord, use: LineupUse, id: string | null): void {
  if (!['liga', 'modestos', 'copa', 'europa'].includes(use)) throw new Error('Ese tipo de partido no existe.');
  c.lineupUse = { ...c.lineupUse };
  if (id) c.lineupUse[use] = lineup(c, id).id; else delete c.lineupUse[use];
}

/** La que juega los partidos sin lista asignada: la última que elegiste de las que no tienen partidos propios */
export function spareLineup(c: ClubRecord): LineupList {
  const free = lineupsOf(c).filter(l => !usesOf(c, l.id).length);
  return free.find(l => l.id === c.lineupBase) ?? free[0] ?? lineupsOf(c).find(l => l.id === c.lineupUse?.liga) ?? activeLineup(c);
}

/** Rivales de tu liga claramente inferiores a ti ahora mismo */
export function modestRivals(w: World, c: ClubRecord): ClubRecord[] {
  const all = leagueClubs(w, leagueIdOf(w, c.id)).map(x => ({ c: x, s: squadStrength(w, x.id) })).sort((a, b) => a.s - b.s);
  const mine = squadStrength(w, c.id);
  return all.slice(0, Math.floor(all.length / 2)).filter(x => x.c.id !== c.id && mine - x.s >= MODEST_GAP).map(x => x.c);
}

export function useOf(w: World, c: ClubRecord, f: Fixture): LineupUse {
  const comp = f.comp ?? 'liga';
  if (isEurope(comp)) return 'europa';
  if (comp === 'amistoso') return 'liga';
  if (comp !== 'liga') return 'copa';
  const rival = f.homeId === c.id ? f.awayId : f.homeId;
  return modestRivals(w, c).some(x => x.id === rival) ? 'modestos' : 'liga';
}

/** Lista con la que se juega un partido y por qué: la elegiste para ese día, está asignada o es la de los partidos sin lista propia */
export function lineupFor(w: World, c: ClubRecord, f: Fixture): { list: LineupList; use: LineupUse; why: 'elegida' | 'asignada' | 'resto' } {
  const all = lineupsOf(c), use = useOf(w, c, f);
  const pick = c.lineupPick?.fixture === f.id ? all.find(l => l.id === c.lineupPick!.list) : undefined;
  if (pick) return { list: pick, use, why: 'elegida' };
  const id = c.lineupUse?.[use] ?? (use === 'modestos' ? c.lineupUse?.liga : undefined);
  const set = all.find(l => l.id === id);
  return set ? { list: set, use, why: 'asignada' } : { list: spareLineup(c), use, why: 'resto' };
}

/** Al llegar un partido del usuario: entra su lista, con la plantilla de ese día */
export function lineupForMatch(w: World, f: Fixture): void {
  const c = w.userClubId ? w.clubs[w.userClubId] : null;
  if (!c || !c.lineups?.length) return;
  c.activeLineup = lineupFor(w, c, f).list.id;
  applyLineup(w, c);
}

/** ¿La lista solo se usa en Europa? Entonces no tiene que cumplir los cupos de la liga */
export function onlyEurope(c: ClubRecord, id: string): boolean {
  const uses = usesOf(c, id);
  return uses.length === 1 && uses[0] === 'europa';
}

export const playsEurope = (w: World, c: ClubRecord) => clubComps(w, c.id).some(x => isEurope(x.id as CompId));

/** Verano: las listas que ha hecho el usuario se quedan; las que no ha tocado se rehacen con la plantilla nueva */
export function summerLineups(w: World, c: ClubRecord): void {
  delete c.lineupPick;
  if (!c.lineups?.length) return;
  for (const l of c.lineups) if (!l.edited) l.starters = [...c.starters];
  applyLineup(w, c);
}

/** Al dejar un club, sus listas no se quedan con el entrenador nuevo */
export function dropLineups(c: ClubRecord): void {
  delete c.lineups; delete c.activeLineup; delete c.lineupUse; delete c.lineupPick; delete c.lineupBase; delete c.squad;
}
