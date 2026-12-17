// Conversión del estado interno a lo que ve la interfaz (escala 1–20, sin datos ocultos).
import { overall, pir } from '../engine/engine.js';
import type { Attributes, GameResult, PlayerLine } from '../engine/types.js';
import { askingSalary } from '../game/market.js';
import type { ClubRecord, PlayerRecord, World } from '../game/model.js';
import { objectiveText } from '../game/offseason.js';
import { standings } from '../game/season.js';
import { formLabel, lockerRoom, starterChemistry } from '../game/dynamics.js';
import { freeAgents, marketSalary, payroll, roster } from '../game/world.js';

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
  return {
    familiarity: Math.round(w.clubs[clubId].familiarity),
    starterChemistry: starterChemistry(w, clubId),
    lockerRoom: Math.round(lockerRoom(w, clubId)),
    condition: Math.round(avgCond),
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
  const fx = (f: typeof next) => f && ({
    id: f.id, date: f.date, round: f.round, phase: f.phase,
    home: { id: f.homeId, name: w.clubs[f.homeId]?.name, short: w.clubs[f.homeId]?.short },
    away: { id: f.awayId, name: w.clubs[f.awayId]?.name, short: w.clubs[f.awayId]?.short },
    result: f.result ?? null,
  });
  return {
    id: w.id, managerName: w.managerName, season: w.season, date: w.date, phase: w.phase,
    club: user ? clubSummary(w, user) : null,
    status: user ? teamStatus(w, user.id) : null,
    database: w.database,
    nextFixture: fx(next) ?? null,
    lastFixture: fx(lastUserGame) ?? null,
    unread: w.news.filter(n => !n.read).length,
    champions: w.champions,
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

export function fixturesView(w: World, clubId?: string) {
  return w.fixtures
    .filter(f => !clubId || f.homeId === clubId || f.awayId === clubId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.homeId.localeCompare(b.homeId))
    .map(f => ({
      id: f.id, date: f.date, round: f.round, phase: f.phase, seriesId: f.seriesId ?? null,
      home: { id: f.homeId, name: w.clubs[f.homeId]?.name ?? f.homeId.toUpperCase(), short: w.clubs[f.homeId]?.short ?? f.homeId.toUpperCase() },
      away: { id: f.awayId, name: w.clubs[f.awayId]?.name ?? f.awayId.toUpperCase(), short: w.clubs[f.awayId]?.short ?? f.awayId.toUpperCase() },
      result: f.result ?? null,
    }));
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
  return {
    id: g.id, date: g.date,
    home: { ...box.home, players: lines(box.home.players), club: { id: g.homeId, name: w.clubs[g.homeId]?.name, short: w.clubs[g.homeId]?.short, color: w.clubs[g.homeId]?.color } },
    away: { ...box.away, players: lines(box.away.players), club: { id: g.awayId, name: w.clubs[g.awayId]?.name, short: w.clubs[g.awayId]?.short, color: w.clubs[g.awayId]?.color } },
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
