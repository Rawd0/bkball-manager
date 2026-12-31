// Entrenadores de los demás clubes: cada uno tiene su manera de jugar y se la lleva cuando cambia de equipo. La plantilla que hereda y el
// tiempo que lleva marcan cuánto la impone (rival.ts). Si el equipo va mucho peor de lo esperado, lo pueden destituir.
// El azar de aquí es propio (semilla de la partida y el nombre), para no mover el del resto del mundo.
import { COACHES_2026 } from '../data/coaches.js';
import { NAMES } from '../engine/names.js';
import { SURNAMES } from '../engine/generator.js';
import { Rng } from '../engine/rng.js';
import type { PnrCoverage } from '../engine/types.js';
import { careerOf } from './career.js';
import { countryOfGame } from './countries.js';
import { activeLeagues, expectedPlace, leagueIdOf, userLeague } from './leagues.js';
import type { World } from './model.js';
import { addPress } from './press.js';
import { standings } from './season.js';
import { famOf, setFam, systemsOf, refreshClubFamiliarity } from './systems.js';
import { addNews, nextId, roster } from './world.js';

export interface CoachStyle {
  /** Ritmo, presión y rebote ofensivo que le gustan, 0–1; triple, de −1 (dentro) a 1 (fuera) */
  pace: number; pressure: number; reb: number; three: number;
  pnr: PnrCoverage;
  /** Rotación: −1 corta, 1 larga. Confianza en los jóvenes, riesgo y flexibilidad, 0–1 */
  depth: number; youth: number; risk: number; flex: number;
}
export interface Coach {
  id: string; name: string; clubId: string | null;
  /** Desde cuándo está en su club (o sin equipo) */
  since: string;
  /** Prestigio de los clubes que lo quieren, 1–100 */
  rep: number;
  style: CoachStyle;
  log: { club: string; from: number; to?: number }[];
  /** Ya estaba en su club al empezar la partida: no se sabe desde cuándo */
  early?: boolean;
  /** Victorias y derrotas contra ti */
  vs?: [number, number];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r2 = (v: number) => Math.round(v * 100) / 100;
function hash(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

function makeStyle(rng: Rng): CoachStyle {
  return {
    pace: r2(clamp(rng.normal(0.5, 0.15), 0.18, 0.82)), pressure: r2(clamp(rng.normal(0.5, 0.13), 0.2, 0.8)), reb: r2(clamp(rng.normal(0.5, 0.12), 0.2, 0.8)),
    three: r2(clamp(rng.normal(0, 0.2), -0.45, 0.45)), pnr: rng.weighted(['drop', 'hedge', 'switch', 'blitz'] as PnrCoverage[], [36, 30, 24, 10]),
    depth: r2(rng.range(-1, 1)), youth: r2(rng.next()), risk: r2(rng.next()), flex: r2(rng.range(0.1, 0.95)),
  };
}

const list = (w: World): Coach[] => (w.coaches ??= []);
export const coachOf = (w: World, clubId: string): Coach | null => (clubId === w.userClubId ? null : w.coaches?.find(c => c.clubId === clubId) ?? null);
const clubName = (w: World, id: string) => w.clubs[id]?.name ?? w.foreign?.clubs[id]?.name ?? id;

function create(w: World, clubId: string, real?: string): Coach {
  const id = nextId(w, 'en'), rng = new Rng(hash(w.seed, real ?? id)), country = countryOfGame(w).name, names = NAMES[country];
  let name = real ?? '';
  const taken = new Set([...list(w).map(c => c.name), w.managerName]);
  for (let i = 0; !name || (!real && taken.has(name) && i < 40); i++) name = `${rng.pick(names?.first ?? ['Javier', 'Luis', 'Carlos', 'Miguel', 'Andrés', 'Rafael', 'Joan', 'Iñaki', 'Fernando', 'Alberto', 'Jesús', 'Ramón'])} ${rng.pick(names?.last ?? SURNAMES)}`;
  const c: Coach = { id, name, clubId: null, since: w.date, rep: w.clubs[clubId]?.prestige ?? 50, style: makeStyle(rng), log: [] };
  list(w).push(c);
  return c;
}

function sign(w: World, c: Coach, clubId: string, from = w.date): void {
  c.clubId = clubId; c.since = from;
  delete c.early;
  c.rep = Math.round((c.rep + (w.clubs[clubId]?.prestige ?? c.rep)) / 2);
  c.log = [...c.log, { club: clubName(w, clubId), from: w.season }].slice(-8);
}
function release(w: World, c: Coach): void {
  const last = c.log.at(-1);
  if (last && last.to === undefined) last.to = w.season;
  c.clubId = null; c.since = w.date;
}

/** El que mejor le encaja al club de los que están libres; si nadie, uno nuevo */
function candidate(w: World, clubId: string, not?: Coach): Coach {
  const prestige = w.clubs[clubId]?.prestige ?? 50;
  const free = list(w).filter(c => !c.clubId && c !== not && c.log.at(-1)?.club !== clubName(w, clubId) && Math.abs(c.rep - prestige) <= 22).sort((a, b) => Math.abs(a.rep - prestige) - Math.abs(b.rep - prestige) || a.id.localeCompare(b.id));
  return free[0] ?? create(w, clubId);
}

/** Todos los clubes con entrenador menos el tuyo. Al empezar, los de verdad donde se conocen */
export function syncCoaches(w: World): void {
  const first = !w.coaches?.length, real = w.database?.real && w.season <= 2027;
  const user = w.userClubId;
  for (const c of list(w)) {
    if (!c.clubId) continue;
    if (c.clubId === user) release(w, c);
    else if (!w.clubs[c.clubId] && !w.foreign?.clubs[c.clubId]) {
      // Cambió de división: es el mismo club con otro identificador
      const other = c.clubId.startsWith('x-es-') ? c.clubId.slice(5) : `x-es-${c.clubId}`;
      if ((w.clubs[other] || w.foreign?.clubs[other]) && !list(w).some(x => x.clubId === other)) c.clubId = other; else release(w, c);
    }
  }
  const busy = new Set(list(w).map(c => c.clubId));
  for (const id of Object.keys(w.clubs)) {
    if (busy.has(id)) continue;
    const name = real ? COACHES_2026[id] : undefined, known = name && !list(w).some(c => c.name === name);
    if (id === user) {
      // El que estaba en tu banquillo se queda libre: puede volver con otro club
      if (first && known) { const c = create(w, id, name); c.log = [{ club: clubName(w, id), from: w.season - 1, to: w.season }]; }
      continue;
    }
    const c = known ? create(w, id, name) : first ? create(w, id) : candidate(w, id);
    // Al empezar la partida ya llevan tiempo; después, llegan nuevos
    sign(w, c, id, first ? `${w.season - 1}-08-20` : w.date);
    if (first) c.early = true;
  }
  w.coaches = list(w).filter(c => c.clubId || Number(c.since.slice(0, 4)) >= w.season - 1);
}

/** Cambio de entrenador: el nuevo empieza casi de cero con el sistema, pero anima a la plantilla */
function change(w: World, clubId: string): { out: Coach | null; in: Coach } {
  const out = coachOf(w, clubId);
  const next = candidate(w, clubId, out ?? undefined);
  if (out) { release(w, out); out.rep = Math.max(20, out.rep - 6); }
  sign(w, next, clubId);
  const c = w.clubs[clubId];
  for (const p of roster(w, clubId)) {
    for (const s of systemsOf(c)) setFam(p, clubId, s.id, famOf(p, clubId, s.id) * 0.85);
    p.morale = Math.min(100, p.morale + 5);
  }
  refreshClubFamiliarity(w, clubId);
  return { out, in: next };
}

/** Una vez al mes en liga regular: los que van muy por debajo de lo esperado cambian de entrenador */
export function coachesMonthly(w: World): void {
  if (w.phase !== 'regular') return;
  const rng = new Rng(hash(w.seed, w.date, 'banquillos'));
  for (const league of activeLeagues(w)) {
    const table = standings(w, league);
    let moved = 0;
    table.forEach((r, i) => {
      const c = w.clubs[r.clubId], coach = coachOf(w, r.clubId);
      if (!coach || r.gp < 7 || r.gp > 28 || moved >= 2 || days(coach.since, w.date) < 70) return;
      const gap = i + 1 - expectedPlace(c), bad = [...r.last5].filter(x => x === 'D').length;
      if (gap < 4 || bad < 3) return;
      if (!rng.chance(Math.min(0.65, 0.2 + (gap - 4) * 0.07 + (bad - 3) * 0.1))) return;
      const { out, in: next } = change(w, r.clubId);
      moved++;
      if (!out) return;
      addPress(w, { tag: 'equipo', clubId: r.clubId, headline: `${c.name} destituye a ${out.name}`, body: `El equipo es ${i + 1}.º con ${r.w} victorias y ${r.l} derrotas. Llega ${next.name}: ${lower(styleTags(next)).join(', ')}.` });
      if (league === userLeague(w)) addNews(w, 'info', `Cambio de entrenador en ${c.name}`, `${next.name} sustituye a ${out.name}. Su equipo jugará distinto: ${lower(styleTags(next)).join(', ')}.`, { important: false, links: [{ label: `Ver ${c.name}`, to: `club/${c.id}` }] });
    });
  }
}
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const lower = (l: string[]) => l.map(x => x.charAt(0).toLowerCase() + x.slice(1));

/** En verano: los clubes que buscaban entrenador lo encuentran, y el resto sigue */
export function coachesSummer(w: World): void {
  const open = (careerOf(w).openings ?? []).map(o => o.clubId).filter(id => w.clubs[id] && id !== w.userClubId);
  // Primero quedan todos libres: así también se los reparten entre ellos
  const before = new Map(open.map(id => [id, coachOf(w, id)]));
  for (const c of before.values()) if (c) release(w, c);
  const lines: string[] = [];
  for (const id of [...open].sort((a, b) => w.clubs[b].prestige - w.clubs[a].prestige)) {
    const next = candidate(w, id, before.get(id) ?? undefined);
    sign(w, next, id);
    if (leagueIdOf(w, id) === userLeague(w)) lines.push(`${next.name} (${w.clubs[id].name})`);
  }
  syncCoaches(w);
  if (lines.length) addNews(w, 'info', 'Nuevos entrenadores en la liga', `Estrenan banquillo: ${lines.join(', ')}. Cada uno trae su manera de jugar: la verás en la ficha de su club y en la previa.`, { important: false, links: [{ label: 'Ver la clasificación', to: 'clasificacion' }] });
}

/** Su manera de jugar en pocas palabras, lo más marcado primero */
export function styleTags(c: Coach): string[] {
  const s = c.style, out: [number, string][] = [];
  const add = (v: number, text: string) => { if (v > 0) out.push([v, text]); };
  add(Math.abs(s.pace - 0.5) - 0.08, s.pace > 0.5 ? 'Ritmo alto' : 'Posesiones largas');
  add((Math.abs(s.three) - 0.1) * 0.8, s.three > 0 ? 'Mucho triple' : 'Juego interior');
  add(Math.abs(s.pressure - 0.5) - 0.08, s.pressure > 0.5 ? 'Defensa agresiva' : 'Defensa conservadora');
  add((Math.abs(s.depth) - 0.45) * 0.3, s.depth > 0 ? 'Rotación larga' : 'Rotación corta');
  add((s.youth - 0.7) * 0.5, 'Da minutos a los jóvenes');
  add((s.risk - 0.7) * 0.5, 'Arriesga cuando va perdiendo');
  add((s.flex - 0.68) * 0.6, 'Cambia el plan según el rival');
  add((0.32 - s.flex) * 0.6, 'No renuncia a su idea');
  const pnr = { drop: 'Protege el aro en los bloqueos', hedge: 'Sale al bote en los bloqueos', switch: 'Cambia en los bloqueos', blitz: 'Trampas al bote' }[s.pnr];
  return [...out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]), pnr];
}

/** Se apunta el resultado contra ti (solo partidos oficiales) */
export function coachFaced(w: World, rivalId: string, heWon: boolean): void {
  const c = coachOf(w, rivalId);
  if (c) { const [a, b] = c.vs ?? [0, 0]; c.vs = heWon ? [a + 1, b] : [a, b + 1]; }
}
