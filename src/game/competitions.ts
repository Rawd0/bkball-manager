// Copa del Rey y competiciones europeas (Euroliga, Eurocup y Basketball Champions League).
//
// - Los clubes extranjeros tienen nombre real y una plantilla generada cada temporada.
// - Los partidos con algún club español se simulan con el motor completo; los partidos entre dos clubes
//   extranjeros se resuelven con un modelo rápido según el nivel de cada club.
// - Formatos (2026-27):
//   Euroliga: 20 equipos a doble vuelta (38 jornadas), play-in 7.º–10.º, cuartos al mejor de 5 y Final Four.
//   Eurocup: 4 grupos de 8 a doble vuelta, los 4 primeros a octavos; todas las eliminatorias al mejor de 3.
//   BCL: 8 grupos de 4; primeros a octavos, 2.º y 3.º a un play-in al mejor de 3; octavos en 4 grupos de 4;
//        cuartos al mejor de 3 y Final Four.
//   Copa del Rey: los 8 primeros al final de la primera vuelta, partido único en sede neutral (jueves a domingo).
//   Copa España FEB: los 18 de la Primera FEB y 14 de Segunda, a partido único en casa del de menor categoría, y Final Four.
import { payTitleBonuses } from './contracts.js';
import { ensureAbroad } from './abroad.js';
import { generatePlayer } from '../engine/generator.js';
import { Rng } from '../engine/rng.js';
import type { Player, Position } from '../engine/types.js';
import { EUROPE_2026, FOREIGN_CLUBS, SPANISH_SLOTS } from '../data/europe.js';
import { fixtureLeague, hasLeague, leagueIdOf, leagueIds, mainLeague, stageOf } from './leagues.js';
import { poolClubs } from './divisions.js';
import type { CompGroup, CompId, CompSeries, Competition, Fixture, World } from './model.js';
import { addDays, copaFebWeekend, standings } from './season.js';
import { addFinance, addNews, makeRng, nextId, squadStrength } from './world.js';
import { homeGate } from './economy.js';

type EuroId = 'EL' | 'EC' | 'BCL';

export const COMP_INFO: Record<Exclude<CompId, 'liga'>, { name: string; short: string; prestige: number }> = {
  super: { name: 'Supercopa Endesa', short: 'Supercopa', prestige: 40 },
  copa: { name: 'Copa del Rey', short: 'Copa', prestige: 60 },
  cfeb: { name: 'Copa España FEB', short: 'Copa España', prestige: 25 },
  EL: { name: 'Euroliga', short: 'Euroliga', prestige: 100 },
  EC: { name: 'Eurocup', short: 'Eurocup', prestige: 65 },
  BCL: { name: 'Basketball Champions League', short: 'BCL', prestige: 70 },
};

/** Dinero por competición (euros). Fuente y criterios en el documento de diseño. */
export const MONEY = {
  EL: { entry: -1_500_000, commercialMin: 1_000_000, commercialMax: 3_000_000, travel: 60_000, prizes: { QF: 600_000, SF: 700_000, F: 1_000_000, W: 1_750_000 } },
  EC: { entry: -100_000, commercial: 60_000, travel: 45_000, prizes: { R16: 50_000, QF: 90_000, SF: 150_000, F: 275_000, W: 450_000 } },
  BCL: { entry: -50_000, commercial: 50_000, travel: 40_000, prizes: { R16: 70_000, QF: 100_000, SF: 50_000, F: 300_000, W: 900_000 } },
  copa: { entry: 150_000, prizes: { SF: 100_000, F: 200_000, W: 400_000 } },
  super: { entry: 80_000, prizes: { F: 100_000, W: 200_000 } },
  cfeb: { entry: 0, prizes: { QF: 5_000, SF: 10_000, F: 20_000, W: 40_000 } },
} as const;


// ---------- Utilidades de clubes ----------
/** Club que no juega una liga de esta partida (extranjeros y españoles por debajo de la Primera FEB) */
export const isForeign = (w: World, id: string) => !w.clubs[id];
/** Id de un club extranjero en los datos (los grupos reales de Europa) */
const foreignKey = (id: string) => id.startsWith('x-');

export function clubInfo(w: World, id: string): { id: string; name: string; short: string; color: string; foreign: boolean; country?: string } {
  const c = w.clubs[id];
  if (c) return { id, name: c.name, short: c.short, color: c.color, foreign: false };
  const f = w.foreign?.clubs[id];
  if (f) return { id, name: f.name, short: f.short, color: f.color, foreign: true, country: f.league === 'feb2' ? 'Segunda FEB' : f.country };
  // Cambió de división desde entonces: mismo club, otro identificador
  const other = id.startsWith('x-es-') ? w.clubs[id.slice(5)] : w.foreign?.clubs['x-es-' + id];
  if (other) return { id: other.id, name: other.name, short: other.short, color: other.color, foreign: !w.clubs[other.id], ...(w.clubs[other.id] ? {} : { country: 'Segunda FEB' }) };
  return { id, name: id.toUpperCase(), short: id.toUpperCase(), color: '#5a6675', foreign: true };
}

const name = (w: World, id: string) => clubInfo(w, id).name;

/** Nivel deportivo comparable entre clubes españoles (fuerza de plantilla) y extranjeros (nivel fijo) */
export function clubLevel(w: World, id: string): number {
  if (w.clubs[id]) return squadStrength(w, id);
  return w.foreign.clubs[id]?.level ?? 55;
}

// ---------- Fechas ----------
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const weekday = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay(); // 0 domingo … 6 sábado

/** Primer día de la semana indicada en o después de la fecha */
export const onOrAfter = (d: string, wd: number) => addDays(d, (wd - weekday(d) + 7) % 7);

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
function candidateDates(season: number, from: string, to: string, weekdays: number[]): string[] {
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
function spread(dates: string[], n: number): string[] {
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
  for (const id of ids) {
    if (!foreignKey(id)) continue;
    const def = FOREIGN_CLUBS.find(c => c.id === id);
    if (!def) continue;
    // Pequeña variación de nivel de una temporada a otra
    const prev = w.foreign.clubs[id]?.level ?? def.level;
    const level = Math.round((prev * 0.7 + def.level * 0.3 + rng.normal(0, 1.2)) * 10) / 10;
    w.foreign.clubs[id] = { ...def, level, seeded: w.foreign.clubs[id]?.seeded };
  }
  // Las plantillas son jugadores del mundo (ver abroad.ts); se completan si a algún club le faltan
  ensureAbroad(w);
}

// ---------- Participantes ----------
function spanishParticipants(w: World): Record<EuroId, string[]> {
  const top = mainLeague(w), inLeague = (id: string) => !!w.clubs[id] && leagueIdOf(w, id) === top;
  // Base real, temporada 2026-27: los clubes que juegan de verdad cada competición
  if (w.season === 2026 && w.database?.real) {
    const real = Object.fromEntries((['EL', 'EC', 'BCL'] as const).map(id => [id, EUROPE_2026[id].flatMap(g => g.clubs).filter(c => !foreignKey(c))])) as Record<EuroId, string[]>;
    if (Object.values(real).flat().every(inLeague)) {
      w.euroleagueLicenses = [...real.EL];
      return real;
    }
  }
  const order = (w.lastTable ?? []).filter(inLeague);
  // Sin clasificación previa (primera temporada de una liga ficticia): por fuerza de plantilla
  const ranked = order.length >= 12 ? order : leagueIds(w, top).sort((a, b) => squadStrength(w, b) - squadStrength(w, a));
  if (!w.euroleagueLicenses?.length) w.euroleagueLicenses = ranked.slice(0, SPANISH_SLOTS.EL);
  const el = w.euroleagueLicenses.filter(inLeague);
  // Invitación del campeón de la Eurocup (si es español y cumple los requisitos)
  const ecChamp = w.titles?.filter(t => t.comp === 'EC' && t.season === w.season - 1).at(-1)?.clubId;
  if (ecChamp && inLeague(ecChamp) && !el.includes(ecChamp)) {
    const club = w.clubs[ecChamp];
    const rng = makeRng(w);
    const ok = club.arenaCapacity >= 10_000 || rng.chance(club.prestige / 100);
    if (ok) el.push(ecChamp);
    if (ecChamp === w.userClubId) {
      addNews(w, 'board', ok ? 'Plaza en la Euroliga' : 'Sin plaza en la Euroliga',
        ok ? 'El título de la Eurocup da acceso a la Euroliga y la junta ha aceptado la invitación.'
          : `El pabellón (${club.arenaCapacity.toLocaleString('es-ES')} asientos) no cumple el mínimo de la Euroliga y no se ha concedido la exención.`);
    }
  }
  const rest = ranked.filter(id => !el.includes(id));
  return { EL: el, EC: rest.slice(0, SPANISH_SLOTS.EC), BCL: rest.slice(SPANISH_SLOTS.EC, SPANISH_SLOTS.EC + SPANISH_SLOTS.BCL) };
}

/** Grupos de una competición: los reales en 2026-27 con la base real; si no, sorteo con los extranjeros reales */
function drawGroups(w: World, comp: EuroId, spanish: string[]): CompGroup[] {
  const real = EUROPE_2026[comp];
  const realSpanish = real.flatMap(g => g.clubs).filter(id => !foreignKey(id));
  const same = realSpanish.length === spanish.length && realSpanish.every(id => spanish.includes(id));
  if (w.season === 2026 && same) return real.map(g => ({ name: g.name, clubIds: [...g.clubs] }));
  const foreign = real.flatMap(g => g.clubs).filter(foreignKey);
  const groups = real.map(g => ({ name: g.name, clubIds: [] as string[] }));
  const size = real[0].clubs.length;
  const total = groups.length * size;
  const levelOf = (id: string) => w.foreign?.clubs[id]?.level ?? FOREIGN_CLUBS.find(c => c.id === id)?.level ?? 55;
  const pool = [...foreign].sort((a, b) => levelOf(b) - levelOf(a)).slice(0, total - spanish.length);
  // Españoles en grupos distintos; el resto por bombos (niveles) en serpentina
  spanish.forEach((id, i) => groups[i % groups.length].clubIds.push(id));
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
function roundRobin(ids: string[]): [string, string][][] {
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

function scheduleGroups(w: World, comp: Competition, dates: string[], label: string): void {
  comp.groups.forEach(g => {
    roundRobin(g.clubIds).forEach((pairs, r) => {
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
export interface GroupRow { clubId: string; name: string; short: string; color: string; gp: number; w: number; l: number; pf: number; pa: number; diff: number }

export function groupTable(w: World, comp: Competition, group: string, stage = comp.stageIndex): GroupRow[] {
  const g = (stage === comp.stageIndex ? comp.groups : comp.pastGroups.find(p => p.stage === String(stage))?.groups ?? comp.groups)
    .find(x => x.name === group);
  const ids = g?.clubIds ?? [];
  const rows = new Map(ids.map(id => {
    const c = clubInfo(w, id);
    return [id, { clubId: id, name: c.name, short: c.short, color: c.color, gp: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0 }];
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

/** Orden de "cabeza de serie" para decidir el factor cancha: victorias y diferencia en la competición */
function seedScore(w: World, comp: Competition, id: string): number {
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
  }
}

function startKnockout(w: World, comp: Competition, stage: string, series: CompSeries[], dates: string[]): void {
  comp.stage = stage;
  comp.stageIndex++;
  if (comp.groups.length) comp.pastGroups.push({ stage: String(comp.stageIndex - 1), groups: comp.groups });
  comp.groups = [];
  comp.series = series.map(s => (s.neutral ? s : orient(w, comp, s)));
  comp.koDates = dates;
  scheduleSeriesGames(w, comp);
}

function startGroupStage(w: World, comp: Competition, stage: string, groups: CompGroup[], dates: string[]): void {
  if (comp.groups.length) comp.pastGroups.push({ stage: String(comp.stageIndex), groups: comp.groups });
  comp.stage = stage;
  comp.stageIndex++;
  comp.groups = groups;
  comp.series = [];
  scheduleGroups(w, comp, dates, stage);
}

const winnerOf = (s: CompSeries) => s.winner!;
const loserOf = (s: CompSeries) => (s.winner === s.a ? s.b : s.a);

// ---------- Dinero, prestigio y noticias ----------
function pay(w: World, clubId: string, concept: string, amount: number): void {
  if (w.clubs[clubId] && amount) addFinance(w, clubId, concept, amount);
}

function prizes(w: World, comp: Competition, ids: string[], key: string): void {
  const table = (MONEY as Record<string, { prizes: Record<string, number> }>)[comp.id]?.prizes;
  const amount = table?.[key];
  if (!amount) return;
  const label: Record<string, string> = { R16: 'octavos de final', QF: 'cuartos de final', SF: 'semifinales', F: 'subcampeón', W: 'campeón' };
  for (const id of ids) pay(w, id, `Premio ${comp.short}: ${label[key]}`, amount);
}

function eliminate(w: World, comp: Competition, ids: string[], round: string): void {
  for (const id of ids) {
    comp.eliminated[id] = round;
    if (id === w.userClubId) addNews(w, 'season', `Eliminados de la ${comp.name}`, `El equipo cae en ${round.toLowerCase()}.`);
  }
}

function crown(w: World, comp: Competition, champion: string, runnerUp: string): void {
  comp.champion = champion;
  comp.runnerUp = runnerUp;
  comp.stage = 'Terminada';
  w.titles ??= [];
  w.titles.push({ season: w.season, comp: comp.id, clubId: champion, name: name(w, champion) });
  const bonus = comp.id === 'EL' ? 8 : comp.id === 'copa' ? 4 : comp.id === 'super' || comp.id === 'cfeb' ? 2 : 5;
  if (w.clubs[champion]) {
    w.clubs[champion].prestige = Math.min(98, w.clubs[champion].prestige + bonus);
    w.clubs[champion].resultBonus = (w.clubs[champion].resultBonus ?? 0) + bonus / 80;
  }
  if (w.clubs[runnerUp]) w.clubs[runnerUp].prestige = Math.min(98, w.clubs[runnerUp].prestige + Math.round(bonus / 3));
  payTitleBonuses(w, champion, comp.name);
  if (champion === w.userClubId) {
    addNews(w, 'season', `¡Campeones de la ${comp.name}!`, `El equipo gana la final ante ${name(w, runnerUp)}.`);
    w.clubs[champion].boardConfidence = Math.min(100, w.clubs[champion].boardConfidence + (comp.id === 'EL' ? 25 : 12));
  } else if (runnerUp === w.userClubId) {
    addNews(w, 'season', `Subcampeones de la ${comp.name}`, `${name(w, champion)} gana la final.`);
  } else if (w.clubs[champion]) {
    addNews(w, 'info', `${name(w, champion)} gana la ${comp.name}`, `Vence en la final a ${name(w, runnerUp)}.`);
  }
}

// ---------- Creación de las competiciones de la temporada ----------
function newComp(id: Exclude<CompId, 'liga'>): Competition {
  const i = COMP_INFO[id];
  return { id, name: i.name, short: i.short, prestige: i.prestige, stage: '', stageIndex: 0, groups: [], pastGroups: [], series: [], koDates: [], koCursor: 0, eliminated: {} };
}

/** Prepara las competiciones europeas de la temporada (la Copa se crea al terminar la primera vuelta) */
export function setupCompetitions(w: World): void {
  w.comps = [];
  w.titles ??= [];
  const spanish = spanishParticipants(w);
  const y = w.season;
  setupSupercopa(w);
  const all = (['EL', 'EC', 'BCL'] as const).map(id => ({ id, groups: drawGroups(w, id, spanish[id]) }));
  prepareForeign(w, all.flatMap(c => c.groups.flatMap(g => g.clubIds)));
  for (const { id, groups } of all) {
    const comp = newComp(id);
    comp.stageIndex = -1;
    if (id === 'EL') {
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
        const rivals = g.clubIds.filter(c => c !== clubId).map(c => name(w, c));
        addNews(w, 'season', `Esta temporada jugamos la ${comp.name}`,
          groups.length > 1 ? `Grupo ${g.name}: ${rivals.join(', ')}.` : `Liga de ${g.clubIds.length} equipos a doble vuelta (${(g.clubIds.length - 1) * 2} jornadas).`);
      }
    }
  }
  setupCopaFeb(w);
}

/**
 * Supercopa: el fin de semana antes de la liga, en sede neutral. Juegan el campeón de liga, el de Copa, el anfitrión y el
 * mejor clasificado que falte. En 2026-27 con la base real, los participantes y cruces reales (Badalona).
 */
export function setupSupercopa(w: World): void {
  const sat = addDays(onOrAfter(iso(w.season, 9, 26), 6), -7);
  let pairs: [string, string][];
  if (w.season === 2026 && w.database?.real && ['val', 'bar', 'jov', 'bkn'].every(id => w.clubs[id])) {
    pairs = [['jov', 'bkn'], ['val', 'bar']];
  } else {
    const top = mainLeague(w), inLeague = (id?: string) => !!id && !!w.clubs[id] && leagueIdOf(w, id) === top;
    const order = (w.lastTable ?? []).filter(inLeague);
    const ranked = order.length >= 8 ? order : leagueIds(w, top).sort((a, b) => squadStrength(w, b) - squadStrength(w, a));
    const picks: string[] = [];
    const add = (id?: string) => { if (inLeague(id) && !picks.includes(id!) && picks.length < 4) picks.push(id!); };
    add(w.champions.filter(c => c.season === w.season - 1 && (c.league ?? 'acb') === top).at(-1)?.clubId);
    add(w.titles?.filter(t => t.comp === 'copa' && t.season === w.season - 1).at(-1)?.clubId);
    const rng = makeRng(w);
    const host = rng.pick(ranked.slice(4, 14).filter(id => !picks.includes(id)));
    for (const id of ranked) { if (picks.length >= 3) break; add(id); }
    add(host);
    for (const id of ranked) add(id);
    pairs = [[picks[0], picks[3]], [picks[1], picks[2]]];
  }
  const comp = newComp('super');
  comp.stage = 'Semifinales';
  comp.series = pairs.map(([a, b]) => mkSeries(w, 'Semifinal', a, b, 1, true));
  comp.koDates = [sat];
  for (const s of comp.series) {
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'super', phase: 'ko', round: 1, date: sat, homeId: s.a, awayId: s.b,
      seriesId: s.id, neutral: true, stage: 0, label: 'Supercopa, semifinal' });
  }
  w.comps.push(comp);
  for (const id of pairs.flat()) pay(w, id, 'Supercopa: participación', MONEY.super.entry);
  if (w.userClubId && pairs.flat().includes(w.userClubId)) {
    const s = comp.series.find(x => x.a === w.userClubId || x.b === w.userClubId)!;
    addNews(w, 'season', 'Jugamos la Supercopa', `Semifinal ante ${name(w, s.a === w.userClubId ? s.b : s.a)} el ${sat.slice(8, 10)}/${sat.slice(5, 7)}.`);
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

/** Copa del Rey: los 8 primeros al terminar la primera vuelta. Cuartos con sorteo (1–4 cabezas de serie). */
function setupCopa(w: World): void {
  const table = standings(w, mainLeague(w)).slice(0, 8).map(r => r.clubId);
  const comp = newComp('copa');
  const rng = makeRng(w);
  const unseeded = table.slice(4);
  for (let i = unseeded.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [unseeded[i], unseeded[j]] = [unseeded[j], unseeded[i]]; }
  const th = copaThursday(w.season);
  comp.stage = 'Cuartos de final';
  comp.series = table.slice(0, 4).map((id, i) => mkSeries(w, 'Cuartos de final', id, unseeded[i], 1, true));
  comp.koDates = [th];
  // Dos cuartos el jueves y dos el viernes
  comp.series.forEach((s, i) => {
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'copa', phase: 'ko', round: 1, date: i < 2 ? th : addDays(th, 1), homeId: s.a, awayId: s.b,
      seriesId: s.id, neutral: true, stage: 0, label: 'Copa del Rey, cuartos de final' });
  });
  w.comps.push(comp);
  for (const id of table) pay(w, id, 'Copa del Rey: participación', MONEY.copa.entry);
  if (w.userClubId && table.includes(w.userClubId)) {
    const s = comp.series.find(x => x.a === w.userClubId || x.b === w.userClubId)!;
    addNews(w, 'season', 'Clasificados para la Copa del Rey', `Cuartos de final ante ${name(w, s.a === w.userClubId ? s.b : s.a)} el ${th.slice(8, 10)}/${th.slice(5, 7)}.`);
  } else if (w.userClubId && leagueIdOf(w, w.userClubId) === mainLeague(w)) {
    addNews(w, 'info', 'Sin Copa del Rey', 'El equipo no ha terminado la primera vuelta entre los ocho primeros.');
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
  const mix = (l: string[]) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const teams = [...mix(first.slice(0, size)), ...mix(second.slice(0, Math.max(0, size - first.length)))];
  if (teams.length < size) return;
  const comp = newComp('cfeb');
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
    if (at < 2) { comp.stage = CFEB_ROUND[at + 1]; drawCfeb(w, comp, next, at + 1); return; }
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
  const y = w.season;
  if (comp.stage === 'Fase regular' && groupDone(w, comp)) {
    const t = groupTable(w, comp, comp.groups[0].name).map(r => r.clubId);
    eliminate(w, comp, t.slice(10), 'Fase regular');
    (comp as Competition & { seeds?: string[] }).seeds = t.slice(0, 6);
    startKnockout(w, comp, 'Play-in', [
      mkSeries(w, 'Play-in (7.º contra 8.º)', t[6], t[7], 1),
      mkSeries(w, 'Play-in (9.º contra 10.º)', t[8], t[9], 1),
    ], [onOrAfter(iso(y + 1, 4, 20), 2)]);
  } else if (comp.stage === 'Play-in' && seriesDone(comp)) {
    const [s78, s910] = comp.series;
    if (comp.series.length === 2) {
      eliminate(w, comp, [loserOf(s910)], 'Play-in');
      const decider = mkSeries(w, 'Play-in (plaza 8)', loserOf(s78), winnerOf(s910), 1);
      comp.series.push(orient(w, comp, decider));
      comp.koDates = [onOrAfter(iso(y + 1, 4, 22), 4)];
      scheduleSeriesGames(w, comp);
      return;
    }
    const seeds = [...((comp as Competition & { seeds?: string[] }).seeds ?? []), winnerOf(s78), winnerOf(comp.series[2])];
    eliminate(w, comp, [loserOf(comp.series[2])], 'Play-in');
    const qf = [[0, 7], [3, 4], [1, 6], [2, 5]].map(([a, b]) => mkSeries(w, 'Cuartos de final', seeds[a], seeds[b], 5));
    const d = onOrAfter(iso(y + 1, 4, 27), 2);
    startKnockout(w, comp, 'Cuartos de final', qf, [d, addDays(d, 2), addDays(d, 7), addDays(d, 9), addDays(d, 14)]);
  } else if (comp.stage === 'Cuartos de final' && seriesDone(comp)) {
    eliminate(w, comp, comp.series.map(loserOf), 'Cuartos de final');
    prizes(w, comp, comp.series.map(loserOf), 'QF');
    const wn = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final Four: semifinales', [mkSeries(w, 'Final Four, semifinal', wn[0], wn[1], 1, true), mkSeries(w, 'Final Four, semifinal', wn[2], wn[3], 1, true)],
      [onOrAfter(iso(y + 1, 5, 26), 5)]);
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
    for (const g of comp.groups) eliminate(w, comp, t[g.name].slice(4), 'Fase regular');
    const [A, B, C, D] = comp.groups.map(g => t[g.name]);
    const pairs: [string, string][] = [[A[0], B[3]], [B[1], A[2]], [B[0], A[3]], [A[1], B[2]], [C[0], D[3]], [D[1], C[2]], [D[0], C[3]], [C[1], D[2]]];
    startKnockout(w, comp, 'Octavos de final', pairs.map(([a, b]) => mkSeries(w, 'Octavos de final', a, b, 3)), bo3(onOrAfter(iso(y + 1, 2, 2), 3)));
    return;
  }
  const next: Record<string, [string, string, string, string]> = {
    'Octavos de final': ['Cuartos de final', 'R16', 'Octavos de final', iso(y + 1, 3, 9)],
    'Cuartos de final': ['Semifinales', 'QF', 'Cuartos de final', iso(y + 1, 3, 30)],
    'Semifinales': ['Final', 'SF', 'Semifinales', iso(y + 1, 4, 20)],
  };
  if (comp.stage in next && seriesDone(comp)) {
    const [stage, prizeKey, round, start] = next[comp.stage];
    eliminate(w, comp, comp.series.map(loserOf), round);
    prizes(w, comp, comp.series.map(loserOf), prizeKey);
    const wn = comp.series.map(winnerOf);
    const series: CompSeries[] = [];
    for (let i = 0; i < wn.length; i += 2) series.push(mkSeries(w, stage, wn[i], wn[i + 1], 3));
    startKnockout(w, comp, stage, series, bo3(onOrAfter(start, 3)));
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
    for (const g of comp.groups) eliminate(w, comp, [t[g.name][3]], 'Fase regular');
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
  } else if (comp.stage === 'Octavos de final' && groupDone(w, comp)) {
    const t = Object.fromEntries(comp.groups.map(g => [g.name, groupTable(w, comp, g.name).map(r => r.clubId)]));
    const out = comp.groups.flatMap(g => t[g.name].slice(2));
    eliminate(w, comp, out, 'Octavos de final');
    prizes(w, comp, out, 'R16');
    const pairs: [string, string][] = [[t.I[0], t.J[1]], [t.J[0], t.I[1]], [t.K[0], t.L[1]], [t.L[0], t.K[1]]];
    const d = onOrAfter(iso(y + 1, 3, 23), 2);
    startKnockout(w, comp, 'Cuartos de final', pairs.map(([a, b]) => mkSeries(w, 'Cuartos de final', a, b, 3)), [d, addDays(d, 7), addDays(d, 14)]);
  } else if (comp.stage === 'Cuartos de final' && seriesDone(comp)) {
    eliminate(w, comp, comp.series.map(loserOf), 'Cuartos de final');
    prizes(w, comp, comp.series.map(loserOf), 'QF');
    const wn = comp.series.map(winnerOf);
    startKnockout(w, comp, 'Final Four: semifinales', [mkSeries(w, 'Final Four, semifinal', wn[0], wn[1], 1, true), mkSeries(w, 'Final Four, semifinal', wn[2], wn[3], 1, true)],
      [onOrAfter(iso(y + 1, 5, 13), 5)]);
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
    else advanceCopa(w, comp);
    if (comp.stage + comp.series.length === before) scheduleSeriesGames(w, comp);
  }
  // Copa: al terminar la primera vuelta de la liga
  const top = mainLeague(w);
  if (!w.comps.some(c => c.id === 'copa') && stageOf(w, top) === 'regular') {
    const half = leagueIds(w, top).length - 1;
    const firstHalf = w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga' && fixtureLeague(f) === top && f.phase === 'regular' && f.round <= half);
    if (firstHalf.length && firstHalf.every(f => f.result)) setupCopa(w);
  }
}

// ---------- Ingresos y gastos de un partido de competición ----------
export function compGameMoney(w: World, f: Fixture): void {
  if (!f.comp || f.comp === 'liga') return;
  const comp = f.comp;
  if (!f.neutral && w.clubs[f.homeId]) {
    const club = w.clubs[f.homeId];
    const { attendance, revenue } = homeGate(w, f);
    addFinance(w, club.id, `Taquilla ${COMP_INFO[comp].short} vs ${clubInfo(w, f.awayId).short} (${attendance.toLocaleString('es-ES')} espectadores)`, revenue);
  }
  if (comp !== 'copa' && comp !== 'super' && comp !== 'cfeb' && !f.neutral && w.clubs[f.awayId]) {
    addFinance(w, f.awayId, `Viaje ${COMP_INFO[comp].short} a ${clubInfo(w, f.homeId).short}`, -MONEY[comp].travel);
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
