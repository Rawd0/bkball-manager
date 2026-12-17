// Conversión del estado interno a lo que ve la interfaz (escala 1–20, sin datos ocultos).
import { overall, pir } from '../engine/engine.js';
import type { Attributes, GameResult, PlayerLine } from '../engine/types.js';
import { askingSalary } from '../game/market.js';
import { MATCHDAY_SQUAD, MAX_NON_EU, MIN_HOMEGROWN, type ClubRecord, type Competition, type Fixture, type PlayerRecord, type World } from '../game/model.js';
import { objectiveText } from '../game/offseason.js';
import { compOf, standings } from '../game/season.js';
import { fatigueLabel, formLabel, lockerRoom, starterChemistry } from '../game/dynamics.js';
import { COMP_INFO, clubComps, clubInfo, groupTable } from '../game/competitions.js';
import { freeAgents, licenseOf, matchTeam, marketSalary, payroll, roster, youthSquad } from '../game/world.js';
import { ROLES, LOAD_LABEL, focusAttrs, staffQuality as sq, ARENA_MAX_EXTRA, FACILITY_NAME, FOCUS_LABEL, INTENSITY_LABEL, ROLE_NAME, facilityOptions, staffQuality, trainingOf } from '../game/club.js';
import { positionFit } from '../game/positions.js';
import { LOAN_MAX_AGE, YOUTH_MAX, loanedOut } from '../game/youth.js';
import { CAT_LABEL, estimateSeasonTickets, ledgerTotals, projection, refPrice, type FinCat } from '../game/economy.js';
import { releaseClause, transferValue } from '../game/market.js';
import { MAX_SCOUTS, VISIBLE, knowledgeOf, overallShown, potentialKnown, shownValue, type Shown } from '../game/scouting.js';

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

/** Atributos y media tal como los conoce el jugador de BKBALL (exactos, en horquilla o desconocidos) */
function knownAttrs(w: World, p: PlayerRecord) {
  const k = knowledgeOf(w, p);
  const exact = k >= 90;
  const attrs = Object.fromEntries(Object.entries(p.attrs).map(([key, v]) => [key,
    exact ? to20(v) : shownValue(to20(v), k, `${p.id}:${key}`, VISIBLE.includes(key as keyof Attributes))])) as Record<keyof Attributes, Shown>;
  const rating = exact ? to20(overall(p)) : overallShown(p, k);
  const mid = (v: Shown) => (v == null ? 0 : typeof v === 'number' ? v : (v[0] + v[1]) / 2);
  return { k, attrs, rating, sortRating: exact ? Math.round(overall(p) * 10) / 10 : mid(rating) * 5 };
}

export function playerRow(w: World, p: PlayerRecord) {
  const s = p.stats;
  const per = (v: number) => (s.gp ? Math.round((v / s.gp) * 10) / 10 : 0);
  const known = knownAttrs(w, p);
  return {
    id: p.id, name: p.name, pos: POS[p.position], position: p.position, age: p.age, heightCm: p.heightCm,
    nationality: p.nationality, homegrown: p.homegrown,
    // Comodidad por puesto (solo de los tuyos), para avisar en el quinteto
    posFit: p.teamId === w.userClubId ? Object.fromEntries(positionFit(p).map(x => [x.position, { value: x.value, label: x.label }])) : null,
    rating: known.rating, ratingRaw: known.sortRating, knowledge: known.k, own: (!!p.teamId && p.teamId === w.userClubId) || p.loan?.from === w.userClubId,
    youth: !!p.youth, loan: p.loan ? { from: p.loan.from, fromShort: w.clubs[p.loan.from]?.short ?? null } : null,
    morale: Math.round(p.morale),
    condition: Math.round(p.condition),
    fatigue: Math.round(p.fatigue ?? 0),
    injury: p.injury && p.injury.daysLeft > 0 ? { type: p.injury.type, severity: p.injury.severity, daysLeft: p.injury.daysLeft } : null,
    fatigueLabel: fatigueLabel(p.fatigue ?? 0),
    license: licenseOf(p),
    form: Math.round(p.form * 10) / 10,
    formLabel: formLabel(p.form),
    rapport: Math.round(p.rapport),
    teamId: p.teamId, teamShort: p.teamId ? w.clubs[p.teamId]?.short ?? null : null,
    salary: p.contract?.salary ?? null, years: p.contract?.years ?? null,
    gp: s.gp, min: per(s.min), pts: per(s.pts), reb: per(s.reb), ast: per(s.ast), pir: per(s.pir),
    attrs: known.attrs,
  };
}

export function playerDetail(w: World, p: PlayerRecord) {
  const s = p.stats;
  const pct = (m: number, a: number) => (a ? Math.round((1000 * m) / a) / 10 : null);
  const row = playerRow(w, p);
  const k = row.knowledge;
  const assignment = (w.assignments ?? []).find(a => (a.kind === 'player' && a.targetId === p.id) || (a.kind === 'club' && a.targetId === p.teamId));
  const devKnown = p.teamId === w.userClubId || k >= 60;
  return {
    ...row,
    // Polivalencia: exacta en los tuyos; en los demás, cuando ya se le conoce bien
    positions: p.teamId === w.userClubId || k >= 45 ? positionFit(p) : null,
    positionLong: POS_LONG[p.position],
    potential: potentialKnown(k) ? potentialText(p) : 'Sin informe de ojeo',
    marketSalary: devKnown ? marketSalary(p) : null,
    seasonChange: devKnown && p.ovrSeasonStart != null ? Math.round((overall(p) - p.ovrSeasonStart) / 5 * 10) / 10 : null,
    scouting: assignment ? { kind: assignment.kind, daysLeft: Math.max(0, assignment.days - assignment.done) } : null,
    transfer: transferInfo(w, p),
    clause: p.contract?.clause ?? null,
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
    salaryBudget: c.salaryBudget, payroll: payroll(w, c.id), balance: Math.round(c.balance), transferBudget: c.transferBudget,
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

// ---------- Ojeo ----------
export function scoutingView(w: World) {
  const targetName = (kind: 'player' | 'club', id: string) =>
    kind === 'player' ? (w.players[id]?.name ?? 'Jugador retirado') : (w.clubs[id]?.name ?? 'Club desaparecido');
  return {
    max: MAX_SCOUTS,
    scouts: (w.scouts ?? []).map(s => {
      const a = (w.assignments ?? []).find(x => x.scoutId === s.id);
      return { ...s, assignment: a ? { id: a.id, kind: a.kind, targetId: a.targetId, targetName: targetName(a.kind, a.targetId), days: a.days, done: Math.min(a.days, a.done) } : null };
    }),
    pool: w.scoutPool ?? [],
    reports: (w.scoutReports ?? []).map(r => ({ ...r, targetName: targetName(r.kind, r.targetId) })),
    clubs: Object.values(w.clubs).filter(c => c.id !== w.userClubId).map(c => {
      const players = roster(w, c.id);
      const avg = players.length ? Math.round(players.reduce((s, p) => s + knowledgeOf(w, p), 0) / players.length) : 0;
      return { id: c.id, name: c.name, short: c.short, color: c.color, knowledge: avg };
    }).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

// ---------- Finanzas ----------
export function financesView(w: World, id: string) {
  const c = w.clubs[id];
  const real = ledgerTotals(w, c);
  const proj = projection(w, c);
  const cats = Object.keys(CAT_LABEL) as FinCat[];
  const entries = (w.finances[id] ?? []).slice().reverse();
  return {
    club: clubSummary(w, c),
    board: {
      salaryBudget: c.salaryBudget, payroll: payroll(w, id), transferBudget: c.transferBudget,
      balance: Math.round(c.balance), confidence: c.boardConfidence,
    },
    season: cats.map(k => ({ key: k, label: CAT_LABEL[k], real: Math.round(real.items[k] ?? 0), forecast: proj.items[k] != null ? Math.round(proj.items[k]!) : null }))
      .filter(r => r.real !== 0 || (r.forecast ?? 0) !== 0),
    totals: { income: Math.round(real.income), expense: Math.round(real.expense), forecastIncome: Math.round(proj.income) },
    fans: {
      fanBase: c.fanBase, seasonTickets: c.seasonTickets ?? 0, capacity: c.arenaCapacity, arenaName: c.arenaName ?? null,
      mood: Math.round((c.fanMood ?? 0.5) * 100),
      avgAttendance: c.gate?.season === w.season && c.gate.games ? Math.round(c.gate.total / c.gate.games) : null,
    },
    prices: {
      ticket: c.ticketPrice, seasonTicket: c.seasonTicketPrice ?? 0, reference: refPrice(c),
      seasonTicketLocked: c.stSeason === w.season, estimatedSeasonTickets: estimateSeasonTickets(c),
    },
    ownerSupport: c.ownerSupport ?? 0,
    entries: entries.slice(0, 150),
  };
}

// ---------- Traspasos ----------
export function transferInfo(w: World, p: PlayerRecord) {
  if (!p.teamId || p.teamId === w.userClubId) return null;
  const k = knowledgeOf(w, p);
  return { clause: releaseClause(p), value: k >= 60 ? transferValue(p) : null, onLoan: !!p.loan };
}

export function transferListView(w: World, pos?: number) {
  return Object.values(w.players)
    .filter(p => p.teamId && p.teamId !== w.userClubId && !p.youth && (!pos || p.position === pos))
    .map(p => ({ ...playerRow(w, p), transfer: transferInfo(w, p) }))
    .sort((a, b) => b.ratingRaw - a.ratingRaw)
    .slice(0, 150);
}

export function offersView(w: World) {
  return (w.offers ?? []).filter(o => w.players[o.playerId]?.teamId === w.userClubId).map(o => ({
    ...o, player: playerRow(w, w.players[o.playerId]), club: w.clubs[o.clubId] ? { id: o.clubId, name: w.clubs[o.clubId].name, short: w.clubs[o.clubId].short, color: w.clubs[o.clubId].color } : null,
  }));
}

// ---------- Club: cuerpo técnico, entrenamiento, instalaciones y cantera ----------
export function staffView(w: World) {
  const c = w.clubs[w.userClubId!];
  const t = trainingOf(c);
  return {
    staff: ROLES.map(role => ({ role, roleName: ROLE_NAME[role], member: (w.staff ?? []).find(s => s.role === role) ?? null })),
    pool: (w.staffPool ?? []).map(s => ({ ...s, roleName: ROLE_NAME[s.role] })),
    training: { focus: t.focus, intensity: t.intensity },
    focusOptions: Object.entries(FOCUS_LABEL).map(([key, label]) => ({ key, label })),
    intensityOptions: Object.entries(INTENSITY_LABEL).map(([key, label]) => ({ key, label })),
  };
}

export function facilitiesView(w: World) {
  const c = w.clubs[w.userClubId!];
  return {
    levels: c.facilities ?? { training: 2, youth: 2, commercial: 2 },
    arena: { capacity: c.arenaCapacity, name: c.arenaName ?? null, max: (c.arenaBase ?? c.arenaCapacity) + ARENA_MAX_EXTRA },
    projects: (c.projects ?? []).map(p => ({ ...p, name: FACILITY_NAME[p.kind] })),
    options: facilityOptions(w, c),
    balance: Math.round(c.balance), confidence: c.boardConfidence,
  };
}

export function youthView(w: World) {
  const id = w.userClubId!;
  const detail = (p: PlayerRecord) => ({ ...playerRow(w, p), potential: potentialText(p) });
  return {
    max: YOUTH_MAX, loanMaxAge: LOAN_MAX_AGE,
    youth: youthSquad(w, id).map(detail).sort((a, b) => b.ratingRaw - a.ratingRaw),
    young: roster(w, id).filter(p => p.age <= LOAN_MAX_AGE).map(detail).sort((a, b) => a.age - b.age),
    loans: loanedOut(w).map(p => ({ ...detail(p), clubName: w.clubs[p.teamId ?? '']?.name ?? '—' })),
    director: staffQuality(w, id, 'youth'), facility: w.clubs[id].facilities?.youth ?? 2,
  };
}

// ---------- Táctica y convocatoria ----------
/** Comprueba una convocatoria manual: de 8 a 12 jugadores propios y los cupos de la liga */
export function validateSquad(w: World, clubId: string, ids: string[]): string[] {
  const own = roster(w, clubId);
  const set = [...new Set(ids)].filter(id => own.some(p => p.id === id));
  if (set.length < 8 || set.length > MATCHDAY_SQUAD) throw new Error(`La convocatoria debe tener entre 8 y ${MATCHDAY_SQUAD} jugadores (ahora ${set.length}).`);
  const chosen = own.filter(p => set.includes(p.id));
  const ext = chosen.filter(p => licenseOf(p) === 'EXT').length;
  if (ext > MAX_NON_EU) throw new Error(`En liga y Copa solo puedes convocar ${MAX_NON_EU} extracomunitarios (llevas ${ext}).`);
  const needJfl = Math.min(MIN_HOMEGROWN, own.filter(p => licenseOf(p) === 'JFL').length);
  const jfl = chosen.filter(p => licenseOf(p) === 'JFL').length;
  if (jfl < needJfl) throw new Error(`Necesitas al menos ${needJfl} jugadores de formación en la convocatoria (llevas ${jfl}).`);
  return set;
}

export function tacticView(w: World) {
  const club = w.clubs[w.userClubId!];
  const own = roster(w, club.id);
  const team = matchTeam(w, club.id, true);
  const squad = club.squad?.filter(id => own.some(p => p.id === id)) ?? null;
  return {
    tactic: club.tactic, starters: club.starters, familiarity: Math.round(club.familiarity), autoRest: !!club.autoRest,
    /** Convocatoria manual (null = automática) */
    squad,
    /** Los que irían convocados al próximo partido tal y como está todo ahora */
    matchSquad: team.players.map(p => p.id),
    matchStarters: team.starters,
    rules: {
      size: MATCHDAY_SQUAD, min: 8, maxNonEu: MAX_NON_EU,
      minHomegrown: Math.min(MIN_HOMEGROWN, own.filter(p => licenseOf(p) === 'JFL').length),
    },
  };
}

// ---------- Entrenamiento ----------
const FOCUS_TEXT: Record<string, string> = {
  equilibrado: 'Todos los atributos mejoran por igual.',
  tiro: 'Tiro de tres, media distancia, finalización, tiros libres y poste.',
  defensa: 'Defensa exterior e interior, robos, tapones y rebote defensivo.',
  fisico: 'Velocidad, salto, fuerza y resistencia; los veteranos pierden menos físico.',
  creacion: 'Pase, manejo de balón, visión e IQ.',
  tactica: 'IQ, visión y concentración; el equipo domina antes el sistema.',
};
const LOAD_TEXT: Record<string, string> = {
  descanso: 'Recupera mucho antes el cansancio y se lesiona menos, pero progresa la mitad.',
  normal: 'El plan del equipo.',
  extra: 'Progresa un 20 % más, pero recupera peor y se arriesga más a lesionarse.',
};

export function trainingView(w: World) {
  const c = w.clubs[w.userClubId!];
  const t = trainingOf(c);
  const label = new Map(ATTR_GROUPS.flatMap(g => g.attrs.map(a => [a.key as string, a.label] as const)));
  const players = roster(w, c.id).sort((a, b) => a.position - b.position || overall(b) - overall(a)).map(p => {
    const start = p.attrsSeasonStart;
    const deltas = start ? (Object.keys(p.attrs) as (keyof Attributes)[])
      .map(k => ({ key: k, label: label.get(k) ?? k, d: Math.round((p.attrs[k] - start[k]) / 5 * 10) / 10 }))
      .filter(x => Math.abs(x.d) >= 0.2).sort((a, b) => b.d - a.d) : [];
    return {
      ...playerRow(w, p),
      potential: potentialText(p),
      seasonChange: p.ovrSeasonStart != null ? Math.round((overall(p) - p.ovrSeasonStart) / 5 * 10) / 10 : null,
      plan: { focus: p.plan?.focus ?? null, load: p.plan?.load ?? 'normal' },
      gains: deltas.filter(x => x.d > 0).slice(0, 3),
      losses: deltas.filter(x => x.d < 0).slice(-3).reverse(),
    };
  });
  return {
    team: { focus: t.focus, intensity: t.intensity },
    focusOptions: Object.entries(FOCUS_LABEL).map(([key, l]) => ({ key, label: l, text: FOCUS_TEXT[key], attrs: focusAttrs(key as never).map(k => label.get(k) ?? k) })),
    intensityOptions: Object.entries(INTENSITY_LABEL).map(([key, l]) => ({ key, label: l })),
    loadOptions: Object.entries(LOAD_LABEL).map(([key, l]) => ({ key, label: l, text: LOAD_TEXT[key] })),
    factors: {
      facilities: c.facilities?.training ?? 2,
      assistant: sq(w, c.id, 'assistant'),
      fitness: sq(w, c.id, 'fitness'),
      doctor: sq(w, c.id, 'doctor'),
    },
    players,
  };
}
