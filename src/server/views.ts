// Conversión del estado interno a lo que ve la interfaz (escala 1–20, sin datos ocultos).
import { overall, pir } from '../engine/engine.js';
import type { Attributes, GameResult, PlayerLine } from '../engine/types.js';
import { askingSalary } from '../game/market.js';
import { MAX_NON_EU, MIN_HOMEGROWN, type ClubRecord, type Competition, type Fixture, type PlayerRecord, type World } from '../game/model.js';
import { objectiveText } from '../game/offseason.js';
import { compOf, standings } from '../game/season.js';
import { fatigueLabel, formLabel, lockerRoom, starterChemistry } from '../game/dynamics.js';
import { COMP_INFO, clubComps, clubInfo, groupTable } from '../game/competitions.js';
import { freeAgents, licenseOf, marketSalary, payroll, roster } from '../game/world.js';

const COMP_NAME = (f: Fixture) => (compOf(f) === 'liga' ? 'Liga Endesa' : COMP_INFO[compOf(f) as Exclude<ReturnType<typeof compOf>, 'liga'>].name);

/** Partido para la interfaz (sirve para liga, Copa y Europa) */
export function fixtureView(w: World, f: Fixture) {
  const side = (id: string) => { const c = clubInfo(w, id); return { id, name: c.name, short: c.short, color: c.color, foreign: c.foreign }; };
  return {
    id: f.id, date: f.date, round: f.round, phase: f.phase, seriesId: f.seriesId ?? null,
    comp: compOf(f), compName: COMP_NAME(f), label: f.label ?? null, neutral: !!f.neutral,
    home: side(f.homeId), away: side(f.awayId),
    result: f.result ?? null,
  };
}

export const POS = ['', 'B', 'E', 'A', 'AP', 'P'];
export const POS_LONG = ['', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];
const to20 = (v: number) => Math.max(1, Math.min(20, Math.round(v / 5)));

export const ATTR_GROUPS: { group: string; attrs: { key: keyof Attributes; label: string }[] }[] = [
  { group: 'Tiro', attrs: [
    { key: 'three', label: 'Tiro de tres' }, { key: 'midRange', label: 'Media distancia' }, { key: 'finishing', label: 'Finalización' },
    { key: 'freeThrow', label: 'Tiros libres' }, { key: 'post', label: 'Juego de poste' }] },
  { group: 'Creación', attrs: [
    { key: 'passing', label: 'Pase' }, { key: 'ballHandling', label: 'Manejo de balón' }, { key: 'vision', label: 'Visión de juego' }] },
  { group: 'Defensa', attrs: [
    { key: 'perimeterDef', label: 'Defensa exterior' }, { key: 'interiorDef', label: 'Defensa interior' }, { key: 'steal', label: 'Robos' },
    { key: 'block', label: 'Tapones' }, { key: 'offReb', label: 'Rebote ofensivo' }, { key: 'defReb', label: 'Rebote defensivo' }] },
  { group: 'Físico', attrs: [
    { key: 'speed', label: 'Velocidad' }, { key: 'jumping', label: 'Salto' }, { key: 'strength', label: 'Fuerza' }, { key: 'stamina', label: 'Resistencia' }] },
  { group: 'Mental', attrs: [{ key: 'iq', label: 'IQ baloncestístico' }, { key: 'clutch', label: 'Concentración' }] },
];

function potentialText(p: PlayerRecord): string {
  const gap = p.potential - overall(p);
  if (p.age >= 29 || gap < 2) return 'Ha tocado techo';
  if (gap < 6) return 'Puede mejorar algo';
  if (gap < 12) return 'Buen margen de mejora';
  return 'Gran proyección';
}

export function playerRow(w: World, p: PlayerRecord) {
  const s = p.stats;
  const per = (v: number) => (s.gp ? Math.round((v / s.gp) * 10) / 10 : 0);
  return {
    id: p.id, name: p.name, pos: POS[p.position], position: p.position, age: p.age, heightCm: p.heightCm,
    nationality: p.nationality, homegrown: p.homegrown,
    rating: to20(overall(p)), ratingRaw: Math.round(overall(p) * 10) / 10,
    morale: Math.round(p.morale),
    condition: Math.round(p.condition),
    fatigue: Math.round(p.fatigue ?? 0),
    fatigueLabel: fatigueLabel(p.fatigue ?? 0),
    license: licenseOf(p),
    form: Math.round(p.form * 10) / 10,
    formLabel: formLabel(p.form),
    rapport: Math.round(p.rapport),
    teamId: p.teamId, teamShort: p.teamId ? w.clubs[p.teamId]?.short ?? null : null,
    salary: p.contract?.salary ?? null, years: p.contract?.years ?? null,
    gp: s.gp, min: per(s.min), pts: per(s.pts), reb: per(s.reb), ast: per(s.ast), pir: per(s.pir),
    attrs: Object.fromEntries(Object.entries(p.attrs).map(([k, v]) => [k, to20(v)])) as Record<keyof Attributes, number>,
  };
}

export function playerDetail(w: World, p: PlayerRecord) {
  const s = p.stats;
  const pct = (m: number, a: number) => (a ? Math.round((1000 * m) / a) / 10 : null);
  return {
    ...playerRow(w, p),
    positionLong: POS_LONG[p.position],
    potential: potentialText(p),
    marketSalary: marketSalary(p),
    askingSalary: w.userClubId ? askingSalary(w, p, w.userClubId) : null,
    history: p.history,
    country: p.country ?? null,
    dorsal: p.dorsal ?? null,
    recentPir: p.recentPir,
    shooting: { fg2: pct(s.fg2m, s.fg2a), fg3: pct(s.fg3m, s.fg3a), ft: pct(s.ftm, s.fta) },
    totals: s,
    groups: ATTR_GROUPS,
  };
}

export function clubSummary(w: World, c: ClubRecord) {
  const table = standings(w);
  return {
    id: c.id, name: c.name, short: c.short, city: c.city, color: c.color, prestige: c.prestige,
    salaryBudget: c.salaryBudget, payroll: payroll(w, c.id), balance: Math.round(c.balance),
    arenaCapacity: c.arenaCapacity, ticketPrice: c.ticketPrice, fanBase: c.fanBase,
    boardConfidence: c.boardConfidence, objective: objectiveText(c.objective),
    position: table.findIndex(r => r.clubId === c.id) + 1,
    rosterSize: roster(w, c.id).length,
    arenaName: c.arenaName ?? null,
  };
}

/** Estado colectivo del equipo (0–100) */
export function teamStatus(w: World, clubId: string) {
  const players = roster(w, clubId);
  const avgCond = players.length ? players.reduce((s, p) => s + p.condition, 0) / players.length : 100;
  const avgFatigue = players.length ? players.reduce((s, p) => s + (p.fatigue ?? 0), 0) / players.length : 0;
  return {
    familiarity: Math.round(w.clubs[clubId].familiarity),
    starterChemistry: starterChemistry(w, clubId),
    lockerRoom: Math.round(lockerRoom(w, clubId)),
    condition: Math.round(avgCond),
    fatigue: Math.round(avgFatigue),
    quotas: {
      homegrown: players.filter(p => licenseOf(p) === 'JFL').length, minHomegrown: MIN_HOMEGROWN,
      nonEu: players.filter(p => licenseOf(p) === 'EXT').length, maxNonEu: MAX_NON_EU,
    },
  };
}

export function stateView(w: World) {
  const user = w.userClubId ? w.clubs[w.userClubId] : null;
  const next = w.fixtures
    .filter(f => !f.result && user && (f.homeId === user.id || f.awayId === user.id))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const lastUserGame = w.fixtures
    .filter(f => f.result && user && (f.homeId === user.id || f.awayId === user.id))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const fx = (f: typeof next) => f && fixtureView(w, f);
  return {
    id: w.id, managerName: w.managerName, season: w.season, date: w.date, phase: w.phase,
    club: user ? clubSummary(w, user) : null,
    status: user ? teamStatus(w, user.id) : null,
    database: w.database,
    nextFixture: fx(next) ?? null,
    lastFixture: fx(lastUserGame) ?? null,
    unread: w.news.filter(n => !n.read).length,
    champions: w.champions,
    comps: user ? clubComps(w, user.id).map(c => compSummary(w, c, user.id)) : [],
    live: !!w.live,
    liveMode: w.liveMode ?? 'all',
  };
}

export function clubsForChoice(w: World) {
  return Object.values(w.clubs)
    .map(c => ({ ...clubSummary(w, c), strength: Math.round(overall0(w, c.id)) }))
    .sort((a, b) => b.prestige - a.prestige);
}
const overall0 = (w: World, clubId: string) => {
  const o = roster(w, clubId).map(p => overall(p)).sort((a, b) => b - a).slice(0, 8);
  return o.length ? to20(o.reduce((a, b) => a + b, 0) / o.length) : 0;
};

export function fixturesView(w: World, clubId?: string, comp?: string) {
  return w.fixtures
    .filter(f => !clubId || f.homeId === clubId || f.awayId === clubId)
    .filter(f => !comp || compOf(f) === comp)
    .sort((a, b) => a.date.localeCompare(b.date) || a.homeId.localeCompare(b.homeId))
    .map(f => fixtureView(w, f));
}

// ---------- Competiciones ----------
function compSummary(w: World, c: Competition, clubId?: string) {
  return {
    id: c.id, name: c.name, short: c.short, prestige: c.prestige, stage: c.stage,
    champion: c.champion ? clubInfo(w, c.champion) : null,
    eliminatedIn: clubId ? c.eliminated[clubId] ?? null : null,
  };
}

export function competitionsView(w: World) {
  return {
    season: w.season,
    comps: (w.comps ?? []).map(c => ({ ...compSummary(w, c, w.userClubId ?? undefined), mine: !!w.userClubId && clubComps(w, w.userClubId).includes(c) })),
    titles: (w.titles ?? []).slice().reverse().map(t => ({ ...t, compName: COMP_INFO[t.comp as Exclude<typeof t.comp, 'liga'>]?.name ?? t.comp })),
  };
}

export function competitionView(w: World, id: string) {
  const c = (w.comps ?? []).find(x => x.id === id);
  if (!c) return null;
  const groupsOf = (groups: Competition['groups'], stage: number) => groups.map(g => ({ name: g.name, table: groupTable(w, c, g.name, stage) }));
  const series = (w.fixtures.filter(f => f.comp === id && f.seriesId));
  const seriesIds = new Set(series.map(f => f.seriesId));
  // Eliminatorias jugadas (de todas las rondas): se reconstruyen a partir de los partidos
  const rounds = new Map<string, { round: string; a: ReturnType<typeof clubInfo>; b: ReturnType<typeof clubInfo>; winsA: number; winsB: number; bestOf: number; winner: string | null }[]>();
  const known = new Map(c.series.map(s => [s.id, s]));
  for (const sid of seriesIds) {
    const games = series.filter(f => f.seriesId === sid).sort((a, b) => a.date.localeCompare(b.date));
    const first = games[0];
    const cur = known.get(sid!);
    const a = cur?.a ?? first.homeId, b = cur?.b ?? first.awayId;
    const winsA = games.filter(f => f.result && (f.result.home > f.result.away ? f.homeId : f.awayId) === a).length;
    const winsB = games.filter(f => f.result).length - winsA;
    const roundName = (first.label ?? '').replace(/, partido \d+$/, '').replace(/^Copa del Rey, /, '');
    const bestOf = cur?.bestOf ?? (games.length > 1 ? (id === 'EL' ? 5 : 3) : 1);
    const need = Math.ceil(bestOf / 2);
    const winner = cur?.winner ?? (winsA >= need ? a : winsB >= need ? b : null);
    const list = rounds.get(roundName) ?? [];
    list.push({ round: roundName, a: clubInfo(w, a), b: clubInfo(w, b), winsA, winsB, bestOf, winner });
    rounds.set(roundName, list);
  }
  return {
    ...compSummary(w, c, w.userClubId ?? undefined),
    groups: groupsOf(c.groups, c.stageIndex),
    pastGroups: c.pastGroups.map(p => ({ stage: Number(p.stage) === 0 ? 'Fase regular' : 'Octavos de final', groups: groupsOf(p.groups, Number(p.stage)) })),
    rounds: [...rounds.entries()].map(([name, list]) => ({ name, series: list })),
    fixtures: fixturesView(w, undefined, id).filter(f => f.home.foreign === false || f.away.foreign === false || f.phase === 'ko'),
    userClubId: w.userClubId,
  };
}

export function seriesView(w: World) {
  return w.series.map(s => ({
    ...s,
    high: { id: s.highSeed, name: w.clubs[s.highSeed]?.name, short: w.clubs[s.highSeed]?.short },
    low: { id: s.lowSeed, name: w.clubs[s.lowSeed]?.name, short: w.clubs[s.lowSeed]?.short },
  }));
}

export function gameView(w: World, gameId: string) {
  const g = w.games[gameId];
  if (!g) return null;
  const box = g.box as Omit<GameResult, 'events'>;
  const lines = (pl: PlayerLine[]) => pl.map(l => ({ ...l, pir: pir(l), min: Math.round(l.seconds / 60) }));
  const f = w.fixtures.find(x => x.result?.gameId === gameId);
  const club = (id: string) => { const c = clubInfo(w, id); return { id, name: c.name, short: c.short, color: c.color, foreign: c.foreign }; };
  return {
    id: g.id, date: g.date,
    comp: f ? compOf(f) : 'liga', compName: f ? COMP_NAME(f) : 'Liga Endesa', label: f?.label ?? null, neutral: !!f?.neutral,
    home: { ...box.home, players: lines(box.home.players), club: club(g.homeId) },
    away: { ...box.away, players: lines(box.away.players), club: club(g.awayId) },
    periods: box.periods,
    events: (g.events as GameResult['events'] | undefined) ?? [],
  };
}

export function freeAgentsView(w: World) {
  return freeAgents(w)
    .map(p => ({ ...playerRow(w, p), asking: w.userClubId ? askingSalary(w, p, w.userClubId) : marketSalary(p) }))
    .sort((a, b) => b.ratingRaw - a.ratingRaw);
}

export function leadersView(w: World) {
  const all = Object.values(w.players).filter(p => p.teamId && p.stats.gp >= 3);
  const top = (key: 'pts' | 'reb' | 'ast' | 'pir') =>
    all.map(p => ({ id: p.id, name: p.name, team: w.clubs[p.teamId!]?.short, value: Math.round((p.stats[key] / p.stats.gp) * 10) / 10 }))
      .sort((a, b) => b.value - a.value).slice(0, 10);
  return { pts: top('pts'), reb: top('reb'), ast: top('ast'), pir: top('pir') };
}
