// Copa del Rey y competiciones europeas (Euroliga, Eurocup y Basketball Champions League).
//
// - Los clubes extranjeros tienen nombre real y una plantilla generada cada temporada.
// - Los partidos con algún club español se simulan con el motor completo; los partidos entre dos clubes
//   extranjeros se resuelven con un modelo rápido según el nivel de cada club.
// - Formatos (2026-27):
//   Euroliga: 20 equipos a doble vuelta (38 jornadas), play-in 7.º–10.º, cuartos al mejor de 5 y Final Four. Desde 2027-28, 24 equipos en
//        dos conferencias (34 jornadas) y play-in 7.º–12.º: quién la juega y sus jornadas están en euroleague.ts.
//   Eurocup: 4 grupos de 8 a doble vuelta, los 4 primeros a octavos; todas las eliminatorias al mejor de 3.
//   BCL: 8 grupos de 4; primeros a octavos, 2.º y 3.º a un play-in al mejor de 3; octavos en 4 grupos de 4;
//        cuartos al mejor de 3 y Final Four.
//   Copa del Rey: los 8 primeros al final de la primera vuelta, partido único en sede neutral (jueves a domingo). Igual en Italia, Francia,
//        Grecia y Turquía. En Alemania, eliminatorias a un partido desde septiembre y Final Four en febrero.
//   Copa España FEB: los 18 de la Primera FEB y 14 de Segunda, a partido único en casa del de menor categoría, y Final Four.
import { payTitleBonuses } from './contracts.js';
import { ensureAbroad } from './abroad.js';
import { Rng } from '../engine/rng.js';
import { bigEuroleague, EUROPE_2026 } from '../data/europe.js';
import { worldClub } from '../data/worldClubs.js';
import { countryOfGame } from './countries.js';
import { divisionName, fixtureLeague, hasLeague, leagueIdOf, leagueIds, mainLeague, stageOf } from './leagues.js';
import { announceEurope, conferencesOf, elDates, elRounds, settleEurope } from './euroleague.js';
import { poolClubs } from './divisions.js';
import type { CompGroup, CompId, CompSeries, Competition, Fixture, World } from './model.js';
import { finalFourDay, postponeLeague } from './calendar.js';
import { addDays, onOrAfter, weekday } from './dates.js';
import { copaFebWeekend, firstSaturday, standings } from './season.js';
import { addFinance, addNews, makeRng, nextId, squadStrength } from './world.js';
import { homeGate } from './economy.js';

export type EuroId = 'EL' | 'EC' | 'BCL';

export interface CompDef { name: string; the: string; short: string; prestige: number }
const EURO_INFO: Record<EuroId | 'cfeb', CompDef> = {
  cfeb: { name: 'Copa España FEB', the: 'la Copa España', short: 'Copa España', prestige: 25 },
  EL: { name: 'Euroliga', the: 'la Euroliga', short: 'Euroliga', prestige: 100 },
  EC: { name: 'Eurocup', the: 'la Eurocup', short: 'Eurocup', prestige: 65 },
  BCL: { name: 'Basketball Champions League', the: 'la BCL', short: 'BCL', prestige: 70 },
};
/** Nombre e importancia de una competición: la copa y la supercopa son las del país donde se juega la partida (o del que se indique) */
export function compInfo(w: Pick<World, 'country'>, id: Exclude<CompId, 'liga'>, country: World['country'] = w.country): CompDef {
  const c = countryOfGame({ country });
  if (id === 'amistoso') return { name: 'Amistoso', short: 'Amistoso', prestige: 0 } as CompDef;
  if (id === 'copa') return { ...c.cup, prestige: 60 };
  if (id === 'super') return { ...c.superCup, prestige: 40 };
  return EURO_INFO[id];
}
/** Competiciones que se juegan en el país de la partida, además de la liga */
export const compIds = (w: World): Exclude<CompId, 'liga'>[] => [...(countryOfGame(w).superCup.kind ? ['super' as const] : []), 'copa', ...(hasLeague(w, 'feb') ? ['cfeb' as const] : []), 'EL', 'EC', 'BCL'];

/** Dinero por competición (euros). Fuente y criterios en el documento de diseño. */
export const MONEY = {
  EL: { entry: -1_500_000, commercialMin: 1_000_000, commercialMax: 3_000_000, travel: 60_000, prizes: { QF: 600_000, SF: 700_000, F: 1_000_000, W: 1_750_000 } },
  EC: { entry: -100_000, commercial: 60_000, travel: 45_000, prizes: { R16: 50_000, QF: 90_000, SF: 150_000, F: 275_000, W: 450_000 } },
  BCL: { entry: -50_000, commercial: 50_000, travel: 40_000, prizes: { R16: 70_000, QF: 100_000, SF: 50_000, F: 300_000, W: 900_000 } },
  copa: { entry: 150_000, prizes: { SF: 100_000, F: 200_000, W: 400_000 } },
  super: { entry: 80_000, prizes: { F: 100_000, W: 200_000 } },
  cfeb: { entry: 0, prizes: { QF: 5_000, SF: 10_000, F: 20_000, W: 40_000 } },
} as const;


/** Baraja una lista (la misma, cambiada de orden) */
function shuffle(rng: Rng, l: string[]): string[] {
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}
/** Las copas de los demás países reparten menos dinero que las españolas */
const purse = (w: World, amount: number) => (w.country ? Math.round((amount * 0.6) / 5000) * 5000 : amount);

// ---------- Utilidades de clubes ----------
/** Club que no juega una liga de esta partida (los de otros países y los del país por debajo de las divisiones que se juegan) */
export const isForeign = (w: World, id: string) => !w.clubs[id];
/** País de un club de los grupos reales de Europa: los ids sin «x-» son los de la Liga Endesa */
export const nationOf = (id: string) => (id.startsWith('x-') ? worldClub(id)?.country : 'España');
/** ¿Es del país de la partida? */
const native = (w: World, id: string) => nationOf(id) === countryOfGame(w).name;

export function clubInfo(w: World, id: string): { id: string; name: string; short: string; color: string; foreign: boolean; country?: string } {
  const c = w.clubs[id];
  if (c) return { id, name: c.name, short: c.short, color: c.color, foreign: false };
  const f = w.foreign?.clubs[id];
  if (f) return { id, name: f.name, short: f.short, color: f.color, foreign: true, country: f.league ? divisionName(f.league) : f.country };
  // Cambió de división desde entonces: mismo club, otro identificador
  const other = id.startsWith('x-es-') ? w.clubs[id.slice(5)] : w.foreign?.clubs['x-es-' + id];
  if (other) return { id: other.id, name: other.name, short: other.short, color: other.color, foreign: !w.clubs[other.id], ...(w.clubs[other.id] ? {} : { country: 'Segunda FEB' }) };
  const d = worldClub(id);
  if (d) return { id, name: d.name, short: d.short, color: d.color, foreign: true, country: d.country };
  return { id, name: id.toUpperCase(), short: id.toUpperCase(), color: '#5a6675', foreign: true };
}

const name = (w: World, id: string) => clubInfo(w, id).name;

/** Nivel deportivo, en la escala de los clubes de fuera. El de los de la partida sale de su plantilla: la media de los mejores va 12,5 puntos por encima */
export function clubLevel(w: World, id: string): number {
  if (w.clubs[id]) return squadStrength(w, id) - 12.5;
  return w.foreign.clubs[id]?.level ?? 55;
}

// ---------- Fechas ----------
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Jueves de la Copa: tercer jueves de febrero */
export function copaThursday(season: number): string {
  return addDays(onOrAfter(iso(season + 1, 2, 1), 4), 14);
}

/** Semanas sin competición europea (Copa y ventanas FIBA): lunes de cada semana bloqueada */
function blockedWeeks(season: number): Set<string> {
  const monday = (d: string) => addDays(d, -((weekday(d) + 6) % 7));
  const copa = copaThursday(season);
  return new Set([monday(iso(season, 11, 24)), monday(copa), monday(addDays(copa, 7))]);
}

/** Fechas candidatas entre dos días para los días de la semana dados, sin las semanas bloqueadas */
export function candidateDates(season: number, from: string, to: string, weekdays: number[]): string[] {
  const blocked = blockedWeeks(season);
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!weekdays.includes(weekday(d))) continue;
    const mon = addDays(d, -((weekday(d) + 6) % 7));
    if (!blocked.has(mon)) out.push(d);
  }
  return out;
}

/** Elige n fechas repartidas de forma uniforme */
export function spread(dates: string[], n: number): string[] {
  if (dates.length < n) {
    // No caben: se añaden semanas al final
    const out = [...dates];
    while (out.length < n) out.push(addDays(out.at(-1)!, 7));
    return out;
  }
  return Array.from({ length: n }, (_, i) => dates[Math.round((i * (dates.length - 1)) / Math.max(1, n - 1))]);
}

// ---------- Plantillas de los clubes extranjeros ----------
function prepareForeign(w: World, ids: string[]): void {
  w.foreign ??= { clubs: {}, rosters: {} };
  w.foreign.rosters = {};
  const rng = makeRng(w);
  // También los de las otras grandes ligas que este año no juegan en Europa
  for (const id of new Set([...ids, ...Object.values(w.foreign.clubs).filter(c => c.top).map(c => c.id)])) {
    if (native(w, id) || w.clubs[id]) continue;
    // Los que ascendieron mientras se dirigía en su país no están en la base de 2026
    const now = w.foreign.clubs[id], def = worldClub(id) ?? now;
    if (!def) continue;
    // Pequeña variación de nivel de una temporada a otra
    const level = Math.round(((now?.level ?? def.level) * 0.7 + (now?.norm ?? def.level) * 0.3 + rng.normal(0, 1.2)) * 10) / 10;
    w.foreign.clubs[id] = { ...def, ...now, level };
  }
  // Las plantillas son jugadores del mundo (ver abroad.ts); se completan si a algún club le faltan
  ensureAbroad(w);
}

// ---------- Participantes ----------
/** Plazas del país en cada competición: las que tiene en 2026-27 */
const slots = (w: World, comp: EuroId) => EUROPE_2026[comp].flatMap(g => g.clubs).filter(id => native(w, id)).length;

/** Clubes del país de la partida que juegan cada competición europea. Desde 2027-28 lo decide euroleague.ts */
function homeParticipants(w: World): Record<EuroId, string[]> {
  const top = mainLeague(w), inLeague = (id: string) => !!w.clubs[id] && leagueIdOf(w, id) === top;
  // Base real, temporada 2026-27: los clubes que juegan de verdad cada competición
  if (w.season === 2026 && w.database?.real) {
    const real = Object.fromEntries((['EL', 'EC', 'BCL'] as const).map(id => [id, EUROPE_2026[id].flatMap(g => g.clubs).filter(c => native(w, c))])) as Record<EuroId, string[]>;
    if (Object.values(real).flat().every(inLeague)) {
      w.euroleagueLicenses = [...real.EL];
      return real;
    }
  }
  const order = (w.lastTable ?? []).filter(inLeague);
  // Sin clasificación previa (primera temporada de una liga ficticia): por fuerza de plantilla
  const ranked = order.length >= 12 ? order : leagueIds(w, top).sort((a, b) => squadStrength(w, b) - squadStrength(w, a));
  if (!w.euroleagueLicenses?.length) w.euroleagueLicenses = ranked.slice(0, slots(w, 'EL'));
  const el = w.euroleagueLicenses.filter(inLeague), rest = ranked.filter(id => !el.includes(id)), ec = slots(w, 'EC');
  return { EL: el, EC: rest.slice(0, ec), BCL: rest.slice(ec, ec + slots(w, 'BCL')) };
}

/** Participantes de los demás países en 2026-27 */
const foreignParticipants = (w: World): Record<EuroId, string[]> =>
  Object.fromEntries((['EL', 'EC', 'BCL'] as const).map(k => [k, EUROPE_2026[k].flatMap(g => g.clubs).filter(id => !native(w, id))])) as Record<EuroId, string[]>;

/** Grupos de una competición: los reales en 2026-27 con la base real; si no, sorteo con los de fuera */
function drawGroups(w: World, comp: EuroId, mine: string[], foreign: string[]): CompGroup[] {
  const real = EUROPE_2026[comp];
  const realMine = real.flatMap(g => g.clubs).filter(id => native(w, id));
  const same = realMine.length === mine.length && realMine.every(id => mine.includes(id));
  if (w.season === 2026 && same) return real.map(g => ({ name: g.name, clubIds: [...g.clubs] }));
  const groups = real.map(g => ({ name: g.name, clubIds: [] as string[] }));
  const size = real[0].clubs.length;
  const total = groups.length * size;
  const levelOf = (id: string) => w.foreign?.clubs[id]?.level ?? worldClub(id)?.level ?? 55;
  const pool = [...foreign].sort((a, b) => levelOf(b) - levelOf(a)).slice(0, total - mine.length);
  // Los del país en grupos distintos; el resto por bombos (niveles) en serpentina
  mine.forEach((id, i) => groups[i % groups.length].clubIds.push(id));
  const rng = makeRng(w);
  let gi = 0, dir = 1;
  for (const id of pool) {
    let tries = 0;
    while (groups[gi].clubIds.length >= size && tries++ < groups.length * 2) {
      gi += dir;
      if (gi >= groups.length || gi < 0) { dir = -dir; gi += dir; }
    }
    groups[gi].clubIds.push(id);
    gi += dir;
    if (gi >= groups.length || gi < 0) { dir = -dir; gi += dir; }
  }
  for (const g of groups) {
    for (let i = g.clubIds.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [g.clubIds[i], g.clubIds[j]] = [g.clubIds[j], g.clubIds[i]]; }
  }
  return groups;
}

// ---------- Calendario de grupos ----------
export function roundRobin(ids: string[]): [string, string][][] {
  const list = [...ids];
  if (list.length % 2) list.push('');
  const n = list.length;
  const rounds: [string, string][][] = [];
  const arr = [...list];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a && b) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!);
  }
  return [...rounds, ...rounds.map(p => p.map(([h, a]) => [a, h] as [string, string]))];
}

/** `rounds`: las jornadas ya hechas, cuando no son una doble vuelta */
function scheduleGroups(w: World, comp: Competition, dates: string[], label: string, rounds?: [string, string][][]): void {
  comp.groups.forEach(g => {
    (rounds ?? roundRobin(g.clubIds)).forEach((pairs, r) => {
      for (const [h, a] of pairs) {
        w.fixtures.push({
          id: nextId(w, 'f'), comp: comp.id, phase: 'group', round: r + 1, date: dates[Math.min(r, dates.length - 1)],
          homeId: h, awayId: a, group: g.name, stage: comp.stageIndex,
          label: comp.groups.length > 1 ? `${label}, grupo ${g.name}, jornada ${r + 1}` : `${label}, jornada ${r + 1}`,
        });
      }
    });
  });
}

// ---------- Clasificación de un grupo ----------
export interface GroupRow { clubId: string; name: string; short: string; color: string; foreign: boolean; gp: number; w: number; l: number; pf: number; pa: number; diff: number }

export function groupTable(w: World, comp: Competition, group: string, stage = comp.stageIndex): GroupRow[] {
  const g = (stage === comp.stageIndex ? comp.groups : comp.pastGroups.find(p => p.stage === String(stage))?.groups ?? comp.groups)
    .find(x => x.name === group);
  const ids = g?.clubIds ?? [];
  const rows = new Map(ids.map(id => {
    const c = clubInfo(w, id);
    return [id, { clubId: id, name: c.name, short: c.short, color: c.color, foreign: c.foreign, gp: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0 }];
  }));
  const games = w.fixtures.filter(f => f.comp === comp.id && f.phase === 'group' && f.group === group && f.stage === stage && f.result);
  for (const f of games) {
    const h = rows.get(f.homeId), a = rows.get(f.awayId);
    if (!h || !a) continue;
    const r = f.result!;
    h.gp++; a.gp++; h.pf += r.home; h.pa += r.away; a.pf += r.away; a.pa += r.home;
    if (r.home > r.away) { h.w++; a.l++; } else { a.w++; h.l++; }
  }
  const list = [...rows.values()];
  for (const r of list) r.diff = r.pf - r.pa;
  // Desempate: victorias, enfrentamientos directos (diferencia entre ellos) y diferencia general
  const h2h = (a: string, b: string) => games
    .filter(f => (f.homeId === a && f.awayId === b) || (f.homeId === b && f.awayId === a))
    .reduce((s, f) => s + (f.homeId === a ? f.result!.home - f.result!.away : f.result!.away - f.result!.home), 0);
  list.sort((a, b) => b.w - a.w || h2h(b.clubId, a.clubId) || b.diff - a.diff || b.pf - a.pf);
  return list;
}

// ---------- Eliminatorias ----------
function mkSeries(w: World, round: string, a: string, b: string, bestOf: number, neutral = false): CompSeries {
  return { id: nextId(w, 'cs'), round, a, b, bestOf, winsA: 0, winsB: 0, neutral };
}

/** Orden de "cabeza de serie" para decidir el factor cancha: la clasificación de la fase regular o, sin ella, victorias y diferencia en la competición */
function seedScore(w: World, comp: Competition, id: string): number {
  if (comp.table) return -comp.table.indexOf(id);
  const games = w.fixtures.filter(f => f.comp === comp.id && f.result && (f.homeId === id || f.awayId === id));
  let wins = 0, diff = 0;
  for (const f of games) {
    const mine = f.homeId === id ? f.result!.home : f.result!.away;
    const theirs = f.homeId === id ? f.result!.away : f.result!.home;
    if (mine > theirs) wins++;
    diff += mine - theirs;
  }
  return wins * 1000 + diff;
}

function orient(w: World, comp: Competition, s: CompSeries): CompSeries {
  if (seedScore(w, comp, s.b) > seedScore(w, comp, s.a)) [s.a, s.b] = [s.b, s.a];
  return s;
}

function seriesHomeAway(s: CompSeries, gameNo: number): [string, string] {
  if (s.bestOf === 1) return [s.a, s.b];
  const aHome = s.bestOf === 3 ? gameNo !== 2 : [1, 2, 5].includes(gameNo);
  return aHome ? [s.a, s.b] : [s.b, s.a];
}

function scheduleSeriesGames(w: World, comp: Competition): void {
  for (const s of comp.series) {
    if (s.winner) continue;
    if (w.fixtures.some(f => f.seriesId === s.id && !f.result)) continue;
    const n = s.winsA + s.winsB + 1;
    const date = comp.koDates[Math.min(n - 1, comp.koDates.length - 1)];
    const [h, a] = seriesHomeAway(s, n);
    w.fixtures.push({
      id: nextId(w, 'f'), comp: comp.id, phase: 'ko', round: n, date: date < w.date ? addDays(w.date, 1) : date,
      homeId: h, awayId: a, seriesId: s.id, neutral: s.neutral, stage: comp.stageIndex,
      label: s.bestOf > 1 ? `${s.round}, partido ${n}` : s.round,
    });
    // La liga se aparta: ese día y, si es una Final Four, el siguiente (la final es a los dos días)
    postponeLeague(w, [h, a], s.neutral && comp.stage.startsWith('Final Four') ? [date, addDays(date, 1)] : [date]);
  }
}

const dayMonth = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const seeComp = (w: World, comp: Competition) => [{ label: `Ver ${compInfo(w, comp.id).the}`, to: `competiciones/${comp.id}` }];
/** En qué puesto ha acabado el club del usuario la fase de grupos que termina */
function groupPlace(w: World, comp: Competition): string {
  const g = comp.groups.find(x => x.clubIds.includes(w.userClubId ?? ''));
  if (!g) return '';
  const place = groupTable(w, comp, g.name).findIndex(r => r.clubId === w.userClubId) + 1;
  return `Acabamos ${place}.º ${comp.groups.length > 1 ? `del grupo ${g.name}` : 'en la fase regular'}`;
}

/** La siguiente eliminatoria del club del usuario, en el buzón: rival, campo y día */
function tellDraw(w: World, comp: Competition, lead = ''): void {
  const user = w.userClubId, s = comp.series.find(x => !x.winner && (x.a === user || x.b === user)), f = s && w.fixtures.find(x => x.seriesId === s.id && !x.result);
  if (!s || !f) return;
  const home = s.a === user, round = s.round.replace(/^Final Four, /, '').replace(/ \(.*\)$/, ''), four = s.round.startsWith('Final Four'), day = dayMonth(f.date);
  const how = s.bestOf === 1 ? `${four ? 'En la Final Four, a' : 'A'} partido único, ${s.neutral ? 'en sede neutral' : home ? 'en casa' : 'fuera'}, el ${day}.`
    : `Al mejor de ${s.bestOf === 5 ? 'cinco' : 'tres'}, con el factor cancha ${home ? 'a favor' : 'en contra'}. El primer partido es ${home ? 'en casa' : 'fuera'}, el ${day}.`;
  const note = comp.id !== 'EL' || comp.stage !== 'Play-in' ? '' : s.round.includes('7.º') ? ' Quien gana es séptimo; quien pierde juega otro partido por la octava plaza.' : ' Quien pierde queda eliminado.';
  addNews(w, 'season', `${round.charAt(0).toUpperCase() + round.slice(1)} de ${compInfo(w, comp.id).the}: ${name(w, home ? s.b : s.a)}`, `${lead}${how}${note}`, { links: seeComp(w, comp) });
}

function startKnockout(w: World, comp: Competition, stage: string, series: CompSeries[], dates: string[]): void {
  const place = groupPlace(w, comp);
  comp.stage = stage;
  comp.stageIndex++;
  if (comp.groups.length) comp.pastGroups.push({ stage: String(comp.stageIndex - 1), groups: comp.groups });
  comp.groups = [];
  comp.series = series.map(s => (s.neutral ? s : orient(w, comp, s)));
  comp.koDates = dates;
  scheduleSeriesGames(w, comp);
  tellDraw(w, comp, place && `${place}. `);
}

function startGroupStage(w: World, comp: Competition, stage: string, groups: CompGroup[], dates: string[], rounds?: [string, string][][]): void {
  if (comp.groups.length) comp.pastGroups.push({ stage: String(comp.stageIndex), groups: comp.groups });
  comp.stage = stage;
  comp.stageIndex++;
  comp.groups = groups;
  comp.series = [];
  scheduleGroups(w, comp, dates, stage, rounds);
}

const winnerOf = (s: CompSeries) => s.winner!;
const loserOf = (s: CompSeries) => (s.winner === s.a ? s.b : s.a);

// ---------- Dinero, prestigio y noticias ----------
function pay(w: World, clubId: string, concept: string, amount: number): void {
  if (w.clubs[clubId] && amount) addFinance(w, clubId, concept, amount);
}

function prizes(w: World, comp: Competition, ids: string[], key: string): void {
  const table = (MONEY as Record<string, { prizes: Record<string, number> }>)[comp.id]?.prizes;
  const amount = table?.[key] && (comp.id === 'copa' || comp.id === 'super') ? purse(w, table[key]) : table?.[key];
  if (!amount) return;
  const label: Record<string, string> = { R16: 'octavos de final', QF: 'cuartos de final', SF: 'semifinales', F: 'subcampeón', W: 'campeón' };
  for (const id of ids) pay(w, id, `Premio ${comp.short}: ${label[key]}`, amount);
}

const IN_ROUND: Record<string, string> = { 'Play-in': 'el play-in', 'Primera ronda': 'la primera ronda', 'Final Four': 'la Final Four' };
/** Fuera de la competición. `cut`: en una fase de grupos, cuántos siguen */
function eliminate(w: World, comp: Competition, ids: string[], round: string, cut?: number): void {
  for (const id of ids) {
    comp.eliminated[id] = round;
    if (id !== w.userClubId) continue;
    const s = cut ? undefined : comp.series.filter(x => x.winner && (x.a === id || x.b === id)).at(-1);
    addNews(w, 'season', `Eliminados de ${compInfo(w, comp.id).the}`, cut ? `${groupPlace(w, comp)}, y solo siguen los ${cut} primeros.`
      : s ? `${name(w, s.winner!)} nos elimina en ${IN_ROUND[round] ?? round.toLowerCase()}${s.bestOf > 1 ? `, ${Math.max(s.winsA, s.winsB)}-${Math.min(s.winsA, s.winsB)}` : ''}.` : `El equipo cae en ${IN_ROUND[round] ?? round.toLowerCase()}.`,
    { links: seeComp(w, comp) });
  }
}

function crown(w: World, comp: Competition, champion: string, runnerUp: string): void {
  comp.champion = champion;
  comp.runnerUp = runnerUp;
  comp.stage = 'Terminada';
  w.titles ??= [];
  w.titles.push({ season: w.season, comp: comp.id, clubId: champion, name: name(w, champion), ...(w.country && (comp.id === 'copa' || comp.id === 'super') ? { country: w.country } : {}) });
  const bonus = comp.id === 'EL' ? 8 : comp.id === 'copa' ? 4 : comp.id === 'super' || comp.id === 'cfeb' ? 2 : 5;
  if (w.clubs[champion]) {
    w.clubs[champion].prestige = Math.min(98, w.clubs[champion].prestige + bonus);
    w.clubs[champion].resultBonus = (w.clubs[champion].resultBonus ?? 0) + bonus / 80;
  }
  if (w.clubs[runnerUp]) w.clubs[runnerUp].prestige = Math.min(98, w.clubs[runnerUp].prestige + Math.round(bonus / 3));
  payTitleBonuses(w, champion, comp.name);
  const finalist = comp.id === 'EC' && bigEuroleague(w.season + 1) ? ' Los dos finalistas tienen plaza en la próxima Euroliga, si el pabellón cumple o conceden la exención.' : '';
  if (champion === w.userClubId) {
    addNews(w, 'season', `¡Campeones de ${compInfo(w, comp.id).the}!`, `El equipo gana la final ante ${name(w, runnerUp)}.${finalist}`);
    w.clubs[champion].boardConfidence = Math.min(100, w.clubs[champion].boardConfidence + (comp.id === 'EL' ? 25 : 12));
  } else if (runnerUp === w.userClubId) {
    addNews(w, 'season', `Subcampeones de ${compInfo(w, comp.id).the}`, `${name(w, champion)} gana la final.${finalist}`);
  } else if (w.clubs[champion]) {
    addNews(w, 'info', `${name(w, champion)} gana la ${comp.name}`, `Vence en la final a ${name(w, runnerUp)}.`);
  }
}

// ---------- Creación de las competiciones de la temporada ----------
function newComp(w: World, id: Exclude<CompId, 'liga'>): Competition {
  const i = compInfo(w, id);
  return { id, name: i.name, short: i.short, prestige: i.prestige, stage: '', stageIndex: 0, groups: [], pastGroups: [], series: [], koDates: [], koCursor: 0, eliminated: {} };
}

/** Prepara las competiciones europeas de la temporada (la Copa se crea al terminar la primera vuelta) */
export function setupCompetitions(w: World): void {
  // Desde 2027-28, las plazas repartidas al acabar la temporada anterior
  const plan = bigEuroleague(w.season) ? settleEurope(w) : null, mine = plan ? null : homeParticipants(w), away = plan ? null : foreignParticipants(w);
  w.comps = [];
  w.titles ??= [];
  const y = w.season;
  setupSupercopa(w);
  const all = (['EL', 'EC', 'BCL'] as const).map(id => ({ id, groups: plan
    ? id === 'EL' ? [{ name: EUROPE_2026.EL[0].name, clubIds: plan.EL }] : drawGroups(w, id, plan[id].filter(c => w.clubs[c]), plan[id].filter(c => !w.clubs[c]))
    : drawGroups(w, id, mine![id], away![id]) }));
  prepareForeign(w, all.flatMap(c => c.groups.flatMap(g => g.clubIds)));
  for (const { id, groups } of all) {
    const comp = newComp(w, id);
    comp.stageIndex = -1;
    if (id === 'EL' && plan) {
      comp.conferences = conferencesOf(w, plan.EL);
      comp.ways = plan.ways;
      startGroupStage(w, comp, 'Fase regular', groups, elDates(y), elRounds(w, comp.conferences));
    } else if (id === 'EL') {
      startGroupStage(w, comp, 'Fase regular', groups, spread(candidateDates(y, iso(y, 9, 22), iso(y + 1, 4, 16), [2, 4]), 38));
    } else if (id === 'EC') {
      startGroupStage(w, comp, 'Fase regular', groups, spread(candidateDates(y, iso(y, 9, 29), iso(y + 1, 1, 13), [3]), 14));
    } else {
      startGroupStage(w, comp, 'Fase regular', groups, spread(candidateDates(y, iso(y, 10, 6), iso(y, 12, 23), [2]), 6));
    }
    comp.pastGroups = [];
    w.comps.push(comp);
    // Inscripción, reparto comercial y aviso
    for (const clubId of groups.flatMap(g => g.clubIds).filter(cid => w.clubs[cid])) {
      const m = MONEY[id];
      pay(w, clubId, `${comp.short}: inscripción o licencia`, m.entry);
      const commercial = 'commercial' in m ? m.commercial
        : Math.round((MONEY.EL.commercialMin + (MONEY.EL.commercialMax - MONEY.EL.commercialMin) * (w.clubs[clubId].prestige / 100)) / 10000) * 10000;
      pay(w, clubId, `${comp.short}: reparto comercial`, commercial);
      if (clubId === w.userClubId) {
        const g = groups.find(x => x.clubIds.includes(clubId))!;
        const conf = comp.conferences?.find(x => x.clubIds.includes(clubId)), rivals = (conf ?? g).clubIds.filter(c => c !== clubId).map(c => name(w, c));
        addNews(w, 'season', `Esta temporada jugamos la ${comp.name}`,
          conf ? `Estamos en la conferencia ${conf.name}, con ${rivals.slice(0, -1).join(', ')} y ${rivals.at(-1)}. Son 34 jornadas: ida y vuelta con ellos y un partido con cada uno de los doce de la otra conferencia. La clasificación es única: los seis primeros van a cuartos y del 7.º al 12.º juegan el play-in.`
            : groups.length > 1 ? `Grupo ${g.name}: ${rivals.join(', ')}.${id === 'EC' && bigEuroleague(y + 1) ? ' Los dos finalistas tendrán plaza en la próxima Euroliga.' : ''}` : `Liga de ${g.clubIds.length} equipos a doble vuelta (${(g.clubIds.length - 1) * 2} jornadas).`,
          { links: [{ label: `Ver la ${comp.short}`, to: `competiciones/${id}` }] });
      }
    }
  }
  setupCopaFeb(w);
  if (countryOfGame(w).cup.kind === 'pokal') setupPokal(w);
}

/**
 * Supercopa: el fin de semana antes de la liga, en sede neutral. Casi en todas partes juegan cuatro: el campeón de liga, el de copa, el
 * anfitrión y el mejor clasificado que falte. En Turquía, solo el campeón y el de copa, a un partido. En Alemania no hay. En 2026-27 con la
 * base real, los participantes y cruces de verdad.
 */
export function setupSupercopa(w: World): void {
  const def = countryOfGame(w).superCup, top = mainLeague(w);
  if (!def.kind) return;
  const sat = addDays(firstSaturday(w.season, top), -7);
  let pairs: [string, string][];
  if (w.season === 2026 && w.database?.real && def.real.flat().every(id => w.clubs[id])) {
    pairs = def.real.map(([a, b]) => [a, b]);
  } else {
    const inLeague = (id?: string) => !!id && !!w.clubs[id] && leagueIdOf(w, id) === top, size = def.kind === 'final' ? 2 : 4;
    const order = (w.lastTable ?? []).filter(inLeague);
    const ranked = order.length >= 8 ? order : leagueIds(w, top).sort((a, b) => squadStrength(w, b) - squadStrength(w, a));
    const picks: string[] = [];
    const add = (id?: string) => { if (inLeague(id) && !picks.includes(id!) && picks.length < size) picks.push(id!); };
    add(w.champions.filter(c => c.season === w.season - 1 && (c.league ?? 'acb') === top).at(-1)?.clubId);
    add(w.titles?.filter(t => t.comp === 'copa' && t.season === w.season - 1).at(-1)?.clubId);
    const rng = makeRng(w);
    const host = rng.pick(ranked.slice(4, 14).filter(id => !picks.includes(id)));
    for (const id of ranked) { if (picks.length >= size - 1) break; add(id); }
    if (size === 4) add(host);
    for (const id of ranked) add(id);
    pairs = size === 2 ? [[picks[0], picks[1]]] : [[picks[0], picks[3]], [picks[1], picks[2]]];
  }
  const comp = newComp(w, 'super'), round = pairs.length === 1 ? 'Final' : 'Semifinal';
  comp.stage = pairs.length === 1 ? 'Final' : 'Semifinales';
  comp.series = pairs.map(([a, b]) => mkSeries(w, round, a, b, 1, true));
  comp.koDates = [sat];
  for (const s of comp.series) {
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'super', phase: 'ko', round: 1, date: sat, homeId: s.a, awayId: s.b,
      seriesId: s.id, neutral: true, stage: 0, label: `${def.short}, ${round.toLowerCase()}` });
  }
  w.comps.push(comp);
  for (const id of pairs.flat()) pay(w, id, `${def.short}: participación`, purse(w, MONEY.super.entry));
  if (w.userClubId && pairs.flat().includes(w.userClubId)) {
    const s = comp.series.find(x => x.a === w.userClubId || x.b === w.userClubId)!;
    addNews(w, 'season', `Jugamos ${def.the}`, `${round} ante ${name(w, s.a === w.userClubId ? s.b : s.a)} el ${sat.slice(8, 10)}/${sat.slice(5, 7)}.`);
  }
}

function advanceSuper(w: World, comp: Competition): void {
  if (!seriesDone(comp)) return;
  if (comp.stage === 'Semifinales') {
    eliminate(w, comp, comp.series.map(loserOf), 'Semifinales');
    const [a, b] = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final', [mkSeries(w, 'Final', a, b, 1, true)], [addDays(comp.koDates[0], 1)]);
  } else if (comp.stage === 'Final') {
    const s = comp.series[0];
    prizes(w, comp, [winnerOf(s)], 'W');
    prizes(w, comp, [loserOf(s)], 'F');
    crown(w, comp, winnerOf(s), loserOf(s));
  }
}

/** Copa de los ocho primeros al terminar la primera vuelta (la del Rey y las de Italia, Francia, Grecia y Turquía). Cuartos con sorteo (1–4 cabezas de serie) */
function setupCopa(w: World): void {
  const table = standings(w, mainLeague(w)).slice(0, 8).map(r => r.clubId), cup = countryOfGame(w).cup;
  const comp = newComp(w, 'copa');
  const rng = makeRng(w);
  const unseeded = shuffle(rng, table.slice(4));
  const th = copaThursday(w.season);
  comp.stage = 'Cuartos de final';
  comp.series = table.slice(0, 4).map((id, i) => mkSeries(w, 'Cuartos de final', id, unseeded[i], 1, true));
  comp.koDates = [th];
  // Dos cuartos el jueves y dos el viernes
  comp.series.forEach((s, i) => {
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'copa', phase: 'ko', round: 1, date: i < 2 ? th : addDays(th, 1), homeId: s.a, awayId: s.b,
      seriesId: s.id, neutral: true, stage: 0, label: `${cup.name}, cuartos de final` });
  });
  w.comps.push(comp);
  for (const id of table) pay(w, id, `${cup.name}: participación`, purse(w, MONEY.copa.entry));
  if (w.userClubId && table.includes(w.userClubId)) {
    const s = comp.series.find(x => x.a === w.userClubId || x.b === w.userClubId)!, f = w.fixtures.find(x => x.seriesId === s.id)!;
    addNews(w, 'season', `Clasificados para ${cup.the}`, `Cuartos de final ante ${name(w, s.a === w.userClubId ? s.b : s.a)} el ${dayMonth(f.date)}.`, { links: seeComp(w, comp) });
  } else if (w.userClubId && leagueIdOf(w, w.userClubId) === mainLeague(w)) {
    addNews(w, 'info', `Sin ${cup.name}`, 'El equipo no ha terminado la primera vuelta entre los ocho primeros.');
  }
}

// ---------- Copa de Alemania ----------
/** Sábados de la previa, los octavos y los cuartos (la Final Four es el fin de semana de la copa, en febrero) */
export const pokalWeekends = (season: number): string[] => [addDays(firstSaturday(season, 'ger'), -7), onOrAfter(iso(season, 10, 16), 6), onOrAfter(iso(season, 12, 11), 6)];
const POKAL_ROUND = ['Primera ronda', 'Octavos de final', 'Cuartos de final'];

/** Eliminatorias a un partido, a sorteo y en casa del que sale primero. Los peores de la temporada anterior juegan una previa hasta quedar dieciséis */
function setupPokal(w: World): void {
  const top = mainLeague(w), ids = leagueIds(w, top), last = (w.lastTable ?? []).filter(id => ids.includes(id));
  // Los recién ascendidos no salen en la última clasificación: van con los peores
  const ranked = last.length >= 8 ? [...last, ...ids.filter(id => !last.includes(id))] : ids.sort((a, b) => squadStrength(w, b) - squadStrength(w, a));
  const comp = newComp(w, 'copa'), extra = Math.max(0, ranked.length - 16) * 2;
  comp.stageIndex = -1;
  w.comps.push(comp);
  const first = extra ? shuffle(makeRng(w), ranked.slice(-extra)) : ranked.slice(0, 16);
  (comp as Competition & { byes?: string[] }).byes = extra ? ranked.slice(0, -extra) : [];
  drawPokal(w, comp, first, extra ? 0 : 1);
  for (const id of ranked) pay(w, id, `${comp.name}: participación`, purse(w, MONEY.copa.entry) / 3);
  if (w.userClubId && ids.includes(w.userClubId)) {
    const s = comp.series.find(x => x.a === w.userClubId || x.b === w.userClubId), sat = pokalWeekends(w.season)[extra ? 0 : 1];
    addNews(w, 'season', `Sorteo de ${comp.name.replace('Copa', 'la Copa')}`, s ? `Empezamos ${s.a === w.userClubId ? 'en casa' : 'fuera'} contra ${name(w, s.a === w.userClubId ? s.b : s.a)}, a partido único, el ${sat.slice(8, 10)}/${sat.slice(5, 7)}. La Final Four es en febrero.`
      : 'Entramos en octavos de final, a mediados de octubre. Todas las eliminatorias son a un partido y la Final Four es en febrero.', { important: false, links: [{ label: 'Ver el cuadro', to: 'competiciones/copa' }] });
  }
}

function drawPokal(w: World, comp: Competition, teams: string[], round: number): void {
  const list = round ? shuffle(makeRng(w), [...teams]) : teams, label = POKAL_ROUND[round], sat = pokalWeekends(w.season)[round];
  comp.stage = label;
  comp.stageIndex++;
  comp.koDates = [sat];
  comp.series = Array.from({ length: Math.floor(list.length / 2) }, (_, i) => mkSeries(w, label, list[2 * i], list[2 * i + 1], 1));
  comp.series.forEach((s, i) => {
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'copa', phase: 'ko', round: 1, date: i % 2 ? addDays(sat, 1) : sat, homeId: s.a, awayId: s.b, seriesId: s.id, stage: comp.stageIndex, label: `${comp.name}, ${label.toLowerCase()}` });
  });
}

function advancePokal(w: World, comp: Competition): void {
  if (!seriesDone(comp)) return;
  const at = POKAL_ROUND.indexOf(comp.stage);
  if (at >= 0) {
    const wn = comp.series.map(winnerOf), extra = comp as Competition & { byes?: string[] };
    eliminate(w, comp, comp.series.map(loserOf), comp.stage);
    if (at === 2) prizes(w, comp, wn, 'SF');
    const next = at === 0 ? [...(extra.byes ?? []), ...wn] : wn;
    delete extra.byes;
    if (at < 2) { drawPokal(w, comp, next, at + 1); tellDraw(w, comp); return; }
    const l = shuffle(makeRng(w), next);
    startKnockout(w, comp, 'Final Four: semifinales', [[l[0], l[1]], [l[2], l[3]]].map(([a, b]) => mkSeries(w, 'Final Four, semifinal', a, b, 1, true)), [addDays(copaThursday(w.season), 2)]);
  } else if (comp.stage === 'Final Four: semifinales') {
    eliminate(w, comp, comp.series.map(loserOf), 'Final Four');
    const [a, b] = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final', [mkSeries(w, 'Final', a, b, 1, true)], [addDays(copaThursday(w.season), 3)]);
  } else if (comp.stage === 'Final') {
    const s = comp.series[0];
    prizes(w, comp, [winnerOf(s)], 'W');
    prizes(w, comp, [loserOf(s)], 'F');
    crown(w, comp, winnerOf(s), loserOf(s));
  }
}

// ---------- Copa España FEB ----------
/** Días de cada ronda: martes y miércoles de octubre, noviembre y diciembre, y la Final Four el cuarto fin de semana de enero */
const cfebDate = (season: number, round: number) => [onOrAfter(iso(season, 10, 19), 2), onOrAfter(iso(season, 11, 16), 2), onOrAfter(iso(season, 12, 14), 2)][round];
const CFEB_ROUND = ['Dieciseisavos de final', 'Octavos de final', 'Cuartos de final'];

/** Treinta y dos equipos: los de la Primera FEB y, hasta completar, los mejores de Segunda. Los de Segunda no se cruzan entre ellos si se puede */
function setupCopaFeb(w: World): void {
  if (!hasLeague(w, 'feb')) return;
  const rng = makeRng(w), first = leagueIds(w, 'feb');
  const second = poolClubs(w).filter(c => !/ B$/.test(c.name)).sort((a, b) => b.level - a.level).map(c => c.id);
  const size = first.length + second.length >= 32 ? 32 : 16;
  const mix = (l: string[]) => shuffle(rng, l);
  const teams = [...mix(first.slice(0, size)), ...mix(second.slice(0, Math.max(0, size - first.length)))];
  if (teams.length < size) return;
  const comp = newComp(w, 'cfeb');
  comp.stage = CFEB_ROUND[size === 32 ? 0 : 1];
  const half = size / 2, pairs: [string, string][] = [];
  // Los últimos del bombo (los de Segunda) contra los primeros; a sorteo quién recibe entre iguales
  for (let i = 0; i < half; i++) pairs.push([teams[size - 1 - i], teams[i]]);
  drawCfeb(w, comp, mix(pairs.map(p => p.join('|'))).map(p => p.split('|') as [string, string]), size === 32 ? 0 : 1);
  w.comps.push(comp);
  if (w.userClubId && first.includes(w.userClubId)) {
    const s = comp.series.find(x => x.a === w.userClubId || x.b === w.userClubId);
    const f = s && w.fixtures.find(x => x.seriesId === s.id);
    if (s && f) addNews(w, 'season', 'Sorteo de la Copa España FEB', `En la primera ronda jugamos ${s.a === w.userClubId ? 'en casa' : 'fuera'} contra ${name(w, s.a === w.userClubId ? s.b : s.a)}, a partido único, el ${f.date.slice(8, 10)}/${f.date.slice(5, 7)}. La Final Four es en enero.`, { important: false, links: [{ label: 'Ver el cuadro', to: 'competiciones/cfeb' }] });
  }
}

/** Crea los cruces de una ronda: recibe el de menor categoría y, entre iguales, el que sale primero en el sorteo */
function drawCfeb(w: World, comp: Competition, pairs: [string, string][], round: number): void {
  const tue = cfebDate(w.season, round), label = CFEB_ROUND[round];
  comp.series = pairs.map(([x, y]) => (w.clubs[x] && !w.clubs[y] ? mkSeries(w, label, y, x, 1) : mkSeries(w, label, x, y, 1)));
  comp.koDates = [tue];
  comp.series.forEach((s, i) => {
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'cfeb', phase: 'ko', round: 1, date: i % 2 ? addDays(tue, 1) : tue, homeId: s.a, awayId: s.b, seriesId: s.id, stage: comp.stageIndex, label: `Copa España FEB, ${label.toLowerCase()}` });
  });
}

function advanceCopaFeb(w: World, comp: Competition): void {
  if (!seriesDone(comp)) return;
  const at = CFEB_ROUND.indexOf(comp.stage);
  if (at >= 0) {
    eliminate(w, comp, comp.series.map(loserOf), comp.stage);
    if (at === 2) prizes(w, comp, comp.series.map(loserOf), 'QF');
    const wn = comp.series.map(winnerOf), next: [string, string][] = [];
    for (let i = 0; i < wn.length; i += 2) next.push([wn[i], wn[i + 1]]);
    comp.stageIndex++;
    if (at < 2) { comp.stage = CFEB_ROUND[at + 1]; drawCfeb(w, comp, next, at + 1); tellDraw(w, comp); return; }
    startKnockout(w, comp, 'Final Four: semifinales', next.map(([a, b]) => mkSeries(w, 'Final Four, semifinal', a, b, 1, true)), [copaFebWeekend(w.season)]);
  } else if (comp.stage === 'Final Four: semifinales') {
    eliminate(w, comp, comp.series.map(loserOf), 'Final Four');
    prizes(w, comp, comp.series.map(loserOf), 'SF');
    const [a, b] = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final', [mkSeries(w, 'Final', a, b, 1, true)], [addDays(comp.koDates[0], 1)]);
  } else if (comp.stage === 'Final') {
    const s = comp.series[0];
    prizes(w, comp, [winnerOf(s)], 'W');
    prizes(w, comp, [loserOf(s)], 'F');
    crown(w, comp, winnerOf(s), loserOf(s));
  }
}

// ---------- Avance de fases ----------
const groupDone = (w: World, comp: Competition) =>
  !w.fixtures.some(f => f.comp === comp.id && f.phase === 'group' && f.stage === comp.stageIndex && !f.result);
const seriesDone = (comp: Competition) => comp.series.length > 0 && comp.series.every(s => s.winner);

function advanceEL(w: World, comp: Competition): void {
  // Con 24 equipos el play-in es de seis (del 7.º al 12.º) y tiene una ronda más
  const y = w.season, big = !!comp.conferences, quarters = onOrAfter(iso(y + 1, 4, big ? 25 : 27), 2);
  if (comp.stage === 'Fase regular' && groupDone(w, comp)) {
    const t = (comp.table = groupTable(w, comp, comp.groups[0].name).map(r => r.clubId));
    eliminate(w, comp, t.slice(big ? 12 : 10), 'Fase regular', big ? 12 : 10);
    const place = t.indexOf(w.userClubId ?? '') + 1, rival = place > 2 && place <= 6 ? t[8 - place] : null;
    if (place && place <= 6) addNews(w, 'season', `En cuartos de ${compInfo(w, 'EL').the}`, `Acabamos ${place}.º en la fase regular y nos ahorramos el play-in. ${rival ? `Nos toca ${name(w, rival)}, que ha quedado ${9 - place}.º` : 'El rival sale del play-in'}, y la eliminatoria empieza el ${dayMonth(quarters)}.`, { links: seeComp(w, comp) });
    startKnockout(w, comp, 'Play-in', (big ? [[6, 7], [8, 11], [9, 10]] : [[6, 7], [8, 9]]).map(([a, b]) => mkSeries(w, `Play-in (${a + 1}.º contra ${b + 1}.º)`, t[a], t[b], 1)),
      [onOrAfter(iso(y + 1, 4, big ? 11 : 20), 2)]);
  } else if (comp.stage === 'Play-in' && seriesDone(comp)) {
    // El que gana el primer partido es séptimo. El que lo pierde recibe, por la otra plaza, al que sale de los demás
    const l = comp.series, last = l.at(-1)!;
    const next = (round: string, a: string, b: string, day: number) => {
      l.push(orient(w, comp, mkSeries(w, round, a, b, 1)));
      comp.koDates = [onOrAfter(addDays(comp.koDates[0], 1), day)];
      scheduleSeriesGames(w, comp);
      tellDraw(w, comp);
    };
    eliminate(w, comp, big && l.length === 3 ? [loserOf(l[1]), loserOf(l[2])] : [loserOf(last)], 'Play-in');
    if (big && l.length === 3) return next('Play-in (segunda ronda)', winnerOf(l[1]), winnerOf(l[2]), 4);
    if (l.length === (big ? 4 : 2)) return next('Play-in (plaza 8)', loserOf(l[0]), winnerOf(last), big ? 2 : 4);
    const seeds = [...(comp.table ?? (comp as Competition & { seeds?: string[] }).seeds ?? []).slice(0, 6), winnerOf(l[0]), winnerOf(last)];
    const qf = [[0, 7], [3, 4], [1, 6], [2, 5]].map(([a, b]) => mkSeries(w, 'Cuartos de final', seeds[a], seeds[b], 5));
    startKnockout(w, comp, 'Cuartos de final', qf, [0, 2, 7, 9, 14].map(k => addDays(quarters, k)));
  } else if (comp.stage === 'Cuartos de final' && seriesDone(comp)) {
    eliminate(w, comp, comp.series.map(loserOf), 'Cuartos de final');
    prizes(w, comp, comp.series.map(loserOf), 'QF');
    const wn = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final Four: semifinales', [mkSeries(w, 'Final Four, semifinal', wn[0], wn[1], 1, true), mkSeries(w, 'Final Four, semifinal', wn[2], wn[3], 1, true)],
      [finalFourDay(y, 'EL')]);
  } else if (comp.stage === 'Final Four: semifinales' && seriesDone(comp)) {
    eliminate(w, comp, comp.series.map(loserOf), 'Final Four');
    prizes(w, comp, comp.series.map(loserOf), 'SF');
    const [a, b] = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final', [mkSeries(w, 'Final', a, b, 1, true)], [addDays(comp.koDates[0], 2)]);
  } else if (comp.stage === 'Final' && seriesDone(comp)) {
    const s = comp.series[0];
    prizes(w, comp, [winnerOf(s)], 'W');
    prizes(w, comp, [loserOf(s)], 'F');
    crown(w, comp, winnerOf(s), loserOf(s));
  }
}

function advanceEC(w: World, comp: Competition): void {
  const y = w.season;
  const bo3 = (start: string) => [start, addDays(start, 7), addDays(start, 14)];
  if (comp.stage === 'Fase regular' && groupDone(w, comp)) {
    const t = Object.fromEntries(comp.groups.map(g => [g.name, groupTable(w, comp, g.name).map(r => r.clubId)]));
    for (const g of comp.groups) eliminate(w, comp, t[g.name].slice(4), 'Fase regular', 4);
    const [A, B, C, D] = comp.groups.map(g => t[g.name]);
    const pairs: [string, string][] = [[A[0], B[3]], [B[1], A[2]], [B[0], A[3]], [A[1], B[2]], [C[0], D[3]], [D[1], C[2]], [D[0], C[3]], [C[1], D[2]]];
    startKnockout(w, comp, 'Octavos de final', pairs.map(([a, b]) => mkSeries(w, 'Octavos de final', a, b, 3)), bo3(onOrAfter(iso(y + 1, 2, 2), 3)));
    return;
  }
  // Una ronda cada tres semanas. Desde 2027-28 empiezan antes, para acabar en abril
  const next: Record<string, [string, string, string]> = {
    'Octavos de final': ['Cuartos de final', 'R16', 'Octavos de final'],
    'Cuartos de final': ['Semifinales', 'QF', 'Cuartos de final'],
    'Semifinales': ['Final', 'SF', 'Semifinales'],
  };
  if (comp.stage in next && seriesDone(comp)) {
    const [stage, prizeKey, round] = next[comp.stage], first = onOrAfter(bigEuroleague(y) ? iso(y + 1, 2, 28) : iso(y + 1, 3, 9), 3);
    const start = [addDays(first, 21 * Object.keys(next).indexOf(comp.stage)), onOrAfter(addDays(w.date, 1), 3)].sort().at(-1)!;
    eliminate(w, comp, comp.series.map(loserOf), round);
    prizes(w, comp, comp.series.map(loserOf), prizeKey);
    const wn = comp.series.map(winnerOf);
    const series: CompSeries[] = [];
    for (let i = 0; i < wn.length; i += 2) series.push(mkSeries(w, stage, wn[i], wn[i + 1], 3));
    startKnockout(w, comp, stage, series, bo3(start));
  } else if (comp.stage === 'Final' && seriesDone(comp)) {
    const s = comp.series[0];
    prizes(w, comp, [winnerOf(s)], 'W');
    prizes(w, comp, [loserOf(s)], 'F');
    crown(w, comp, winnerOf(s), loserOf(s));
  }
}

function advanceBCL(w: World, comp: Competition): void {
  const y = w.season;
  if (comp.stage === 'Fase regular' && groupDone(w, comp)) {
    const t = Object.fromEntries(comp.groups.map(g => [g.name, groupTable(w, comp, g.name).map(r => r.clubId)]));
    for (const g of comp.groups) eliminate(w, comp, [t[g.name][3]], 'Fase regular', 3);
    if (comp.groups.some(g => t[g.name][0] === w.userClubId)) addNews(w, 'season', `Directos a octavos de ${compInfo(w, 'BCL').the}`, `${groupPlace(w, comp)} y nos ahorramos el play-in. Los octavos, en grupos de cuatro, empiezan a finales de enero.`, { links: seeComp(w, comp) });
    (comp as Competition & { leaders?: Record<string, string> }).leaders = Object.fromEntries(comp.groups.map(g => [g.name, t[g.name][0]]));
    const pairs: [string, string][] = [];
    for (const [g1, g2] of [['A', 'B'], ['C', 'D'], ['E', 'F'], ['G', 'H']]) {
      pairs.push([t[g1][1], t[g2][2]], [t[g2][1], t[g1][2]]);
    }
    const d = onOrAfter(iso(y + 1, 1, 5), 2);
    startKnockout(w, comp, 'Play-in', pairs.map(([a, b]) => mkSeries(w, 'Play-in', a, b, 3)), [d, addDays(d, 7), addDays(d, 14)]);
  } else if (comp.stage === 'Play-in' && seriesDone(comp)) {
    eliminate(w, comp, comp.series.map(loserOf), 'Play-in');
    const L = (comp as Competition & { leaders?: Record<string, string> }).leaders ?? {};
    const pi = comp.series.map(winnerOf); // AB1, AB2, CD1, CD2, EF1, EF2, GH1, GH2
    const groups: CompGroup[] = [
      { name: 'I', clubIds: [L.A, L.C, pi[4], pi[7]] },
      { name: 'J', clubIds: [L.B, L.D, pi[5], pi[6]] },
      { name: 'K', clubIds: [L.E, L.G, pi[0], pi[3]] },
      { name: 'L', clubIds: [L.F, L.H, pi[1], pi[2]] },
    ];
    startGroupStage(w, comp, 'Octavos de final', groups, spread(candidateDates(y, iso(y + 1, 1, 26), iso(y + 1, 3, 10), [2]), 6));
    const mine = groups.find(g => g.clubIds.includes(w.userClubId ?? ''));
    if (mine) addNews(w, 'season', `Octavos de final de ${compInfo(w, 'BCL').the}`, `Grupo ${mine.name}, con ${mine.clubIds.filter(id => id !== w.userClubId).map(id => name(w, id)).join(', ')}. Son seis jornadas y pasan a cuartos los dos primeros.`, { links: seeComp(w, comp) });
  } else if (comp.stage === 'Octavos de final' && groupDone(w, comp)) {
    const t = Object.fromEntries(comp.groups.map(g => [g.name, groupTable(w, comp, g.name).map(r => r.clubId)]));
    const out = comp.groups.flatMap(g => t[g.name].slice(2));
    eliminate(w, comp, out, 'Octavos de final', 2);
    prizes(w, comp, out, 'R16');
    const pairs: [string, string][] = [[t.I[0], t.J[1]], [t.J[0], t.I[1]], [t.K[0], t.L[1]], [t.L[0], t.K[1]]];
    const d = onOrAfter(iso(y + 1, 3, 23), 2);
    startKnockout(w, comp, 'Cuartos de final', pairs.map(([a, b]) => mkSeries(w, 'Cuartos de final', a, b, 3)), [d, addDays(d, 7), addDays(d, 14)]);
  } else if (comp.stage === 'Cuartos de final' && seriesDone(comp)) {
    eliminate(w, comp, comp.series.map(loserOf), 'Cuartos de final');
    prizes(w, comp, comp.series.map(loserOf), 'QF');
    const wn = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final Four: semifinales', [mkSeries(w, 'Final Four, semifinal', wn[0], wn[1], 1, true), mkSeries(w, 'Final Four, semifinal', wn[2], wn[3], 1, true)],
      [finalFourDay(y, 'BCL')]);
  } else if (comp.stage === 'Final Four: semifinales' && seriesDone(comp)) {
    eliminate(w, comp, comp.series.map(loserOf), 'Final Four');
    prizes(w, comp, comp.series.map(loserOf), 'SF');
    const [a, b] = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final', [mkSeries(w, 'Final', a, b, 1, true)], [addDays(comp.koDates[0], 2)]);
  } else if (comp.stage === 'Final' && seriesDone(comp)) {
    const s = comp.series[0];
    prizes(w, comp, [winnerOf(s)], 'W');
    prizes(w, comp, [loserOf(s)], 'F');
    crown(w, comp, winnerOf(s), loserOf(s));
  }
}

function advanceCopa(w: World, comp: Competition): void {
  if (!seriesDone(comp)) return;
  const th = copaThursday(w.season);
  if (comp.stage === 'Cuartos de final') {
    eliminate(w, comp, comp.series.map(loserOf), 'Cuartos de final');
    prizes(w, comp, comp.series.map(winnerOf), 'SF');
    const wn = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Semifinales', [mkSeries(w, 'Semifinal', wn[0], wn[1], 1, true), mkSeries(w, 'Semifinal', wn[2], wn[3], 1, true)], [addDays(th, 2)]);
  } else if (comp.stage === 'Semifinales') {
    eliminate(w, comp, comp.series.map(loserOf), 'Semifinales');
    const [a, b] = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final', [mkSeries(w, 'Final', a, b, 1, true)], [addDays(th, 3)]);
  } else if (comp.stage === 'Final') {
    const s = comp.series[0];
    prizes(w, comp, [winnerOf(s)], 'W');
    prizes(w, comp, [loserOf(s)], 'F');
    crown(w, comp, winnerOf(s), loserOf(s));
  }
}

/** Se llama tras cada día jugado: resultados de series, cambios de fase y Copa */
export function competitionsAfterDay(w: World, played: Fixture[]): void {
  w.comps ??= [];
  for (const f of played) {
    if (!f.seriesId || !f.comp || f.comp === 'liga') continue;
    const comp = w.comps.find(c => c.id === f.comp);
    const s = comp?.series.find(x => x.id === f.seriesId);
    if (!s || s.winner) continue;
    const winner = f.result!.home > f.result!.away ? f.homeId : f.awayId;
    if (winner === s.a) s.winsA++; else s.winsB++;
    const need = Math.ceil(s.bestOf / 2);
    if (s.winsA >= need) s.winner = s.a;
    if (s.winsB >= need) s.winner = s.b;
  }
  for (const comp of w.comps) {
    if (comp.champion) continue;
    const before = comp.stage + comp.series.length;
    if (comp.id === 'EL') advanceEL(w, comp);
    else if (comp.id === 'EC') advanceEC(w, comp);
    else if (comp.id === 'BCL') advanceBCL(w, comp);
    else if (comp.id === 'super') advanceSuper(w, comp);
    else if (comp.id === 'cfeb') advanceCopaFeb(w, comp);
    else if (countryOfGame(w).cup.kind === 'pokal') advancePokal(w, comp);
    else advanceCopa(w, comp);
    if (comp.stage + comp.series.length === before) scheduleSeriesGames(w, comp);
  }
  // Copa: al terminar la primera vuelta de la liga
  const top = mainLeague(w);
  if (countryOfGame(w).cup.kind === 'mitad' && !w.comps.some(c => c.id === 'copa') && stageOf(w, top) === 'regular') {
    const half = leagueIds(w, top).length - 1;
    const firstHalf = w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga' && fixtureLeague(f) === top && f.phase === 'regular' && f.round <= half);
    if (firstHalf.length && firstHalf.every(f => f.result)) setupCopa(w);
  }
  announceEurope(w);
}

// ---------- Ingresos y gastos de un partido de competición ----------
export function compGameMoney(w: World, f: Fixture): void {
  if (!f.comp || f.comp === 'liga' || f.comp === 'amistoso') return;
  const comp = f.comp;
  if (!f.neutral && w.clubs[f.homeId]) {
    const club = w.clubs[f.homeId];
    const { attendance, revenue } = homeGate(w, f);
    addFinance(w, club.id, `Taquilla ${compInfo(w, comp).short} vs ${clubInfo(w, f.awayId).short} (${attendance.toLocaleString('es-ES')} espectadores)`, revenue);
  }
  if (comp !== 'copa' && comp !== 'super' && comp !== 'cfeb' && !f.neutral && w.clubs[f.awayId]) {
    addFinance(w, f.awayId, `Viaje ${compInfo(w, comp).short} a ${clubInfo(w, f.homeId).short}`, -MONEY[comp].travel);
  }
}

/** Resultado rápido entre dos clubes extranjeros (sin motor): diferencia según nivel y factor cancha */
export function quickResult(w: World, f: Fixture): { home: number; away: number; ot: boolean } {
  const rng = makeRng(w);
  const lh = clubLevel(w, f.homeId), la = clubLevel(w, f.awayId);
  const margin = (lh - la) * 1.6 + (f.neutral ? 0 : 3) + rng.normal(0, 11.5);
  const total = rng.normal(162, 13);
  let home = Math.round((total + margin) / 2), away = Math.round((total - margin) / 2);
  let ot = false;
  if (home === away) { ot = true; if (rng.chance(0.5 + margin / 40)) home += rng.int(2, 9); else away += rng.int(2, 9); }
  return { home, away, ot };
}

/** Competiciones en las que juega un club esta temporada */
export function clubComps(w: World, clubId: string): Competition[] {
  return (w.comps ?? []).filter(c => c.groups.some(g => g.clubIds.includes(clubId)) || c.pastGroups.some(p => p.groups.some(g => g.clubIds.includes(clubId)))
    || c.series.some(s => s.a === clubId || s.b === clubId) || clubId in c.eliminated);
}
