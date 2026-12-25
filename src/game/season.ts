// Calendario, jornadas, clasificación y playoffs.
import { withRosters } from './rosters.js';
import { juniorBetween } from './junior.js';
import { febRound } from './feb.js';
import { giveFinalsMvp, giveSeasonAwards } from './awards.js';
import { abroadTeam } from './abroad.js';
import { pir, simulateGame } from '../engine/engine.js';
import type { PlayerLine } from '../engine/types.js';
import type { GameResult, Team } from '../engine/types.js';
import { defaultTactic } from '../engine/generator.js';
import type { CompId, Fixture, Series, World } from './model.js';
import { afterGame, lockerRoom, matchTeamWithState, recover } from './dynamics.js';
import { moodDaily } from './mood.js';
import { pressAfterDay, pressCompetition } from './press.js';
import { COMP_INFO, clubInfo, compGameMoney, competitionsAfterDay, copaThursday, isForeign, quickResult } from './competitions.js';
import { addFinance, addNews, makeRng, nextId, roster } from './world.js';
import type { BoardPlay } from '../engine/board.js';
import { drawnPlays, rebuildLive } from './live.js';
import { developAll, monthsBetween } from './development.js';
import { boardBudgets, crowdEdge, fanMoodAfterGame, homeGate, monthlyEconomy, seasonTicketCampaign } from './economy.js';
import { marketDaily } from './marketlife.js';
import { monthlyFacilities } from './club.js';
import { monthlyClose } from './finance.js';
import { healDays, injuriesAfterGame, trainingInjuries } from './injuries.js';
import { inboxDaily } from './inbox.js';
import { fibaWindowsBetween } from './national.js';
import { knowledgeFromGame, scoutingDays } from './scouting.js';

// ---------- Fechas ----------
import { addDays } from './dates.js';
import { resetTrainLogs, trainingDay } from './training.js';
import { payPlayoffBonuses } from './contracts.js';
import { assignPortraits } from './portraits.js';
export { addDays };

/** Primer sábado en o después de la fecha */
const nextSaturday = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z');
  const add = (6 - d.getUTCDay() + 7) % 7;
  return addDays(iso, add);
};

// ---------- Calendario a doble vuelta (método del círculo) ----------
export function buildSchedule(w: World): void {
  const ids = Object.keys(w.clubs);
  const rng = makeRng(w);
  // barajar para que cada temporada cambie el calendario
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const n = ids.length;
  const rounds: [string, string][][] = [];
  const arr = [...ids];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!); // rotar dejando fijo el primero
  }
  const second = rounds.map(pairs => pairs.map(([h, a]) => [a, h] as [string, string]));
  const all = [...rounds, ...second];
  let date = nextSaturday(`${w.season}-09-26`);
  // Fines de semana sin liga: ventana FIBA de noviembre, Copa del Rey y ventana FIBA de febrero
  const copaSat = addDays(copaThursday(w.season), 2);
  const blocked = new Set([nextSaturday(`${w.season}-11-24`), copaSat, addDays(copaSat, 7)]);
  w.fixtures = [];
  all.forEach((pairs, idx) => {
    while (blocked.has(date)) date = addDays(date, 7);
    for (const [h, a] of pairs) {
      w.fixtures.push({ id: nextId(w, 'f'), comp: 'liga', round: idx + 1, date, homeId: h, awayId: a, phase: 'regular' });
    }
    date = addDays(date, 7);
  });
  w.series = [];
}

// ---------- Clasificación ----------
export interface StandingRow {
  clubId: string; name: string; short: string; color: string;
  gp: number; w: number; l: number; pf: number; pa: number; diff: number; streak: string; last5: string;
}

export function standings(w: World): StandingRow[] {
  const rows = new Map<string, StandingRow & { results: string[] }>();
  for (const c of Object.values(w.clubs)) {
    rows.set(c.id, { clubId: c.id, name: c.name, short: c.short, color: c.color, gp: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0, streak: '', last5: '', results: [] });
  }
  const played = w.fixtures.filter(f => f.phase === 'regular' && (f.comp ?? 'liga') === 'liga' && f.result).sort((a, b) => a.date.localeCompare(b.date));
  for (const f of played) {
    const h = rows.get(f.homeId)!, a = rows.get(f.awayId)!;
    const r = f.result!;
    h.gp++; a.gp++;
    h.pf += r.home; h.pa += r.away; a.pf += r.away; a.pa += r.home;
    if (r.home > r.away) { h.w++; a.l++; h.results.push('V'); a.results.push('D'); }
    else { a.w++; h.l++; a.results.push('V'); h.results.push('D'); }
  }
  const list = [...rows.values()];
  for (const r of list) {
    r.diff = r.pf - r.pa;
    r.last5 = r.results.slice(-5).join('');
    const last = r.results.at(-1);
    let k = 0;
    for (let i = r.results.length - 1; i >= 0 && r.results[i] === last; i--) k++;
    r.streak = last ? `${last}${k}` : '';
  }
  // Desempate simplificado: victorias, enfrentamientos directos no; diferencia de puntos
  list.sort((a, b) => b.w - a.w || b.diff - a.diff || b.pf - a.pf || a.name.localeCompare(b.name));
  return list.map(({ results: _r, ...rest }) => rest);
}

// ---------- Jugar partidos ----------
function accumulateStats(w: World, lines: PlayerLine[]) {
  for (const l of lines) {
    const p = w.players[l.playerId];
    if (!p || l.seconds === 0) continue;
    const s = p.stats;
    s.gp++; s.min += l.seconds / 60; s.pts += l.pts; s.reb += l.oreb + l.dreb; s.ast += l.ast;
    s.stl += l.stl; s.blk += l.blk; s.tov += l.tov;
    s.fg2m += l.fg2m; s.fg2a += l.fg2a; s.fg3m += l.fg3m; s.fg3a += l.fg3a; s.ftm += l.ftm; s.fta += l.fta;
    s.pir += pir(l);
  }
}

function gateIncome(w: World, f: Fixture) {
  const club = w.clubs[f.homeId];
  const { attendance, revenue } = homeGate(w, f);
  addFinance(w, club.id, `Taquilla vs ${w.clubs[f.awayId].short} (${attendance.toLocaleString('es-ES')} espectadores)`, revenue);
}

/** Equipo de un club extranjero para el motor */
export function foreignTeam(w: World, id: string): Team {
  const c = clubInfo(w, id);
  const team = abroadTeam(w, id, c.name, c.short, defaultTactic());
  if (team) return team;
  const players = w.foreign.rosters?.[id] ?? [];
  return { id, name: c.name, short: c.short, players, starters: players.slice(0, 5).map(p => p.id), tactic: defaultTactic() };
}

export const compOf = (f: Fixture): CompId => f.comp ?? 'liga';

/** Equipos listos para el motor (con cupos en liga y Copa) */
export function fixtureTeams(w: World, f: Fixture): { home: Team; away: Team } {
  const comp = compOf(f);
  const quotas = comp === 'liga' || comp === 'copa' || comp === 'super';
  const home = isForeign(f.homeId) ? foreignTeam(w, f.homeId) : matchTeamWithState(w, f.homeId, quotas);
  const away = isForeign(f.awayId) ? foreignTeam(w, f.awayId) : matchTeamWithState(w, f.awayId, quotas);
  return { home, away };
}

/** Siguiente día con partidos y lo que se juega ese día */
export function nextDay(w: World): { day: string; today: Fixture[] } | null {
  const pending = w.fixtures.filter(f => !f.result).sort((a, b) => a.date.localeCompare(b.date));
  if (!pending.length) return null;
  const day = pending[0].date;
  return { day, today: pending.filter(f => f.date === day) };
}

/** Recuperación, fecha y pagos de la jornada (una sola vez por día) */
export function prepareDay(w: World, day: string, weeklyHook: (w: World) => void): void {
  withRosters(w, () => prepare(w, day, weeklyHook));
}

function prepare(w: World, day: string, weeklyHook: (w: World) => void): void {
  if (w.preparedDay === day) return;
  const days = Math.round((Date.parse(day) - Date.parse(w.date)) / 864e5);
  const months = monthsBetween(w.date, day);
  const before = w.date;
  // Día a día: recuperación según la sesión de cada club, entrenamiento (progresión, dominio de los sistemas,
  // preparación del partido) y algún riesgo de lesión. Los días de partido no hay sesión.
  for (let i = 1; i <= days; i++) {
    const date = addDays(before, i);
    recover(w, 1, date);
    trainingDay(w, date);
    trainingInjuries(w, date);
  }
  healDays(w, days);
  assignPortraits(w);
  // El mercado se mueve día a día, también si se avanza de golpe
  for (let i = 1; i <= days; i++) { w.date = addDays(before, i); marketDaily(w); }
  w.date = day;
  // Cada día con su fecha: los demás clubes se ponen al día los lunes, también si se avanza de partido en partido
  if (w.phase === 'regular' || w.phase === 'playoffs') for (let i = 1; i <= days; i++) moodDaily(w, id => lockerRoom(w, id), addDays(before, i));
  inboxDaily(w);
  developAll(w, months);
  if (months > 0) resetTrainLogs(w);
  fibaWindowsBetween(w, before, day);
  juniorBetween(w, before, day);
  monthlyEconomy(w, months);
  monthlyFacilities(w, months);
  if (months > 0) monthlyClose(w);
  scoutingDays(w, days);
  // Campaña de abonos al empezar la temporada y revisión de presupuestos en enero
  if (w.phase !== 'offseason' && day >= `${w.season}-09-01`) seasonTicketCampaign(w);
  const jan = `${w.season + 1}-01-01`;
  if (before < jan && day >= jan) for (const c of Object.values(w.clubs)) boardBudgets(w, c, 'january');
  weeklyHook(w);
  w.preparedDay = day;
}

export function playFixture(w: World, f: Fixture): GameResult | null {
  const comp = compOf(f);
  const isUser = f.homeId === w.userClubId || f.awayId === w.userClubId;
  // Dos clubes extranjeros: resultado rápido, sin motor ni estadísticas
  if (isForeign(f.homeId) && isForeign(f.awayId)) {
    const r = quickResult(w, f);
    f.result = { home: r.home, away: r.away, gameId: '', ot: r.ot };
    return null;
  }
  let game: GameResult, drawn: Record<string, BoardPlay> = {};
  if (w.live && w.live.fixtureId === f.id) {
    // Partido jugado en directo: se reconstruye con sus decisiones y se termina si quedaba algo
    game = rebuildLive(w.live).runToEnd();
    drawn = drawnPlays([w.live.home, w.live.away], w.live.actions);
    delete w.live;
  } else {
    const { home, away } = fixtureTeams(w, f);
    const rng = makeRng(w);
    const seed = Math.floor(rng.next() * 2 ** 31);
    // En los partidos simulados del usuario, el asistente lleva los tiempos muertos y los finales; el resto los dirige la máquina
    const coach = [f.homeId, f.awayId].map(id => (id === w.userClubId ? 'asistente' : 'ia')) as ['ia' | 'asistente', 'ia' | 'asistente'];
    game = simulateGame(home, away, seed, { events: isUser, coach, homeEdge: crowdEdge(w, f) });
    if (isUser) drawn = drawnPlays([home, away]);
  }
  const gameId = nextId(w, 'g');
  f.result = { home: game.home.pts, away: game.away.pts, gameId, ot: game.periods > 4 };
  const { events, ...rest } = game;
  // Se guarda la ficha sin los minutos por pareja (solo sirven para la química) y el jugada a jugada
  // solo de los últimos partidos del jugador, para que la partida guardada no crezca demasiado
  const { pairSeconds: _h, ...homeLine } = rest.home;
  const { pairSeconds: _a, ...awayLine } = rest.away;
  const box = { ...rest, home: homeLine, away: awayLine };
  const shown = new Set(events.flatMap(e => e.d?.own ?? []));
  w.games[gameId] = {
    id: gameId, date: f.date, homeId: f.homeId, awayId: f.awayId, box, events: isUser ? events : undefined,
    ...(shown.size ? { drawn: Object.fromEntries(Object.entries(drawn).filter(([id]) => shown.has(id))) } : {}),
  };
  if (isUser) {
    const withEvents = Object.values(w.games).filter(g => g.events).sort((a, b) => b.date.localeCompare(a.date));
    for (const g of withEvents.slice(20)) { delete g.events; delete g.drawn; }
  }
  if (comp === 'liga') {
    accumulateStats(w, game.home.players);
    accumulateStats(w, game.away.players);
  }
  afterGame(w, game, f.homeId, f.awayId);
  knowledgeFromGame(w, game, f.homeId, f.awayId);
  injuriesAfterGame(w, game, f.homeId, f.awayId);
  const margin = game.home.pts - game.away.pts;
  fanMoodAfterGame(w, f.homeId, margin > 0, margin);
  fanMoodAfterGame(w, f.awayId, margin < 0, -margin);
  if (comp === 'liga') gateIncome(w, f); else compGameMoney(w, f);
  if (isUser) {
    const userHome = f.homeId === w.userClubId;
    const us = userHome ? game.home : game.away;
    const them = userHome ? game.away : game.home;
    const won = us.pts > them.pts;
    const opp = clubInfo(w, userHome ? f.awayId : f.homeId);
    const top = [...us.players].sort((a, b) => pir(b) - pir(a))[0];
    const where = f.neutral ? 'ante' : userHome ? 'ante' : 'en la pista de';
    const compText = comp === 'liga' ? '' : ` (${f.label ?? COMP_INFO[comp].name})`;
    addNews(w, 'match', `${won ? 'Victoria' : 'Derrota'} ${where} ${opp.name} (${us.pts}-${them.pts})${compText}`,
      `${top.name} fue el mejor de tu equipo con ${top.pts} puntos y ${pir(top)} de valoración.`,
      { links: [{ label: 'Ver el partido', to: `partido/${gameId}` }] });
  }
  return game;
}

// ---------- Playoffs (8 primeros): cuartos al mejor de 3, semis y final al mejor de 5 ----------
const BEST_OF = { QF: 3, SF: 5, F: 5 } as const;

export function startPlayoffs(w: World): void {
  const table = standings(w).slice(0, 8).map(r => r.clubId);
  const pairs: [number, number][] = [[0, 7], [3, 4], [1, 6], [2, 5]];
  w.series = pairs.map(([a, b]) => ({
    id: nextId(w, 's'), stage: 'QF', highSeed: table[a], lowSeed: table[b], bestOf: BEST_OF.QF, winsHigh: 0, winsLow: 0,
  }));
  w.phase = 'playoffs';
  const lastDate = w.fixtures.filter(f => f.phase === 'regular' && compOf(f) === 'liga').map(f => f.date).sort().at(-1)!;
  w.date = addDays(lastDate, 4);
  scheduleNextGames(w);
  const user = w.userClubId!;
  const inPo = table.includes(user);
  if (inPo) payPlayoffBonuses(w);
  giveSeasonAwards(w, standings(w).map(r => ({ clubId: r.clubId, won: r.w, lost: r.l })));
  addNews(w, 'season', inPo ? 'Clasificados para los playoffs' : 'Temporada terminada sin playoffs',
    inPo ? `Tu equipo termina la liga regular en el puesto ${table.indexOf(user) + 1}.` : 'El equipo no ha entrado entre los ocho primeros.');
}

function seriesHome(s: Series, gameNumber: number): [string, string] {
  // 2-1 en cuartos (1º y 3º en casa del mejor), 2-2-1 en semis y final
  const highHome = s.bestOf === 3 ? gameNumber !== 2 : [1, 2, 5].includes(gameNumber);
  return highHome ? [s.highSeed, s.lowSeed] : [s.lowSeed, s.highSeed];
}

function scheduleNextGames(w: World) {
  for (const s of w.series) {
    if (s.winner) continue;
    const pending = w.fixtures.some(f => f.seriesId === s.id && !f.result);
    if (pending) continue;
    const n = s.winsHigh + s.winsLow + 1;
    const [h, a] = seriesHome(s, n);
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'liga', round: n, date: w.date, homeId: h, awayId: a, phase: 'playoff', seriesId: s.id });
  }
}

function advanceSeries(w: World) {
  for (const s of w.series) {
    if (s.winner) continue;
    const need = Math.ceil(s.bestOf / 2);
    if (s.winsHigh >= need) s.winner = s.highSeed;
    if (s.winsLow >= need) s.winner = s.lowSeed;
    if (s.winner && (s.highSeed === w.userClubId || s.lowSeed === w.userClubId)) {
      const won = s.winner === w.userClubId;
      const stageName = s.stage === 'QF' ? 'cuartos de final' : s.stage === 'SF' ? 'semifinales' : 'la final';
      addNews(w, 'season', won ? `Superada la eliminatoria de ${stageName}` : `Eliminados en ${stageName}`,
        `Serie ${Math.max(s.winsHigh, s.winsLow)}-${Math.min(s.winsHigh, s.winsLow)}.`);
    }
  }
  const stage = (st: Series['stage']) => w.series.filter(s => s.stage === st);
  const qf = stage('QF'), sf = stage('SF'), fin = stage('F');
  if (fin[0]?.winner) giveFinalsMvp(w, fin[0].id, fin[0].winner);
  if (sf.length === 0 && qf.every(s => s.winner)) {
    const seedOrder = (id: string) => standings(w).findIndex(r => r.clubId === id);
    const mk = (a: string, b: string): Series => {
      const [hi, lo] = seedOrder(a) < seedOrder(b) ? [a, b] : [b, a];
      return { id: nextId(w, 's'), stage: 'SF', highSeed: hi, lowSeed: lo, bestOf: BEST_OF.SF, winsHigh: 0, winsLow: 0 };
    };
    w.series.push(mk(qf[0].winner!, qf[1].winner!), mk(qf[2].winner!, qf[3].winner!));
  } else if (sf.length === 2 && fin.length === 0 && sf.every(s => s.winner)) {
    const seedOrder = (id: string) => standings(w).findIndex(r => r.clubId === id);
    const [a, b] = [sf[0].winner!, sf[1].winner!];
    const [hi, lo] = seedOrder(a) < seedOrder(b) ? [a, b] : [b, a];
    w.series.push({ id: nextId(w, 's'), stage: 'F', highSeed: hi, lowSeed: lo, bestOf: BEST_OF.F, winsHigh: 0, winsLow: 0 });
  }
}

export function champion(w: World): string | null {
  return w.series.find(s => s.stage === 'F')?.winner ?? null;
}

// ---------- Avanzar el juego ----------
export interface AdvanceResult {
  played: string[];       // ids de fixture jugados
  userGameId?: string;
  phase: World['phase'];
  message?: string;
}

/** Juega la siguiente jornada (o el siguiente día de playoffs). */
export function playNextDay(w: World, weeklyHook: (w: World) => void): AdvanceResult {
  return withRosters(w, () => playDate(w, weeklyHook));
}

function playDate(w: World, weeklyHook: (w: World) => void): AdvanceResult {
  const next = nextDay(w);
  if (!next) return { played: [], phase: w.phase };
  const { day, today } = next;
  prepareDay(w, day, weeklyHook);
  const res: AdvanceResult = { played: [], phase: w.phase };
  const played: Parameters<typeof pressAfterDay>[1] = [];
  const compPlayed: { f: Fixture; game: GameResult | null }[] = [];
  for (const f of today) {
    const game = playFixture(w, f);
    res.played.push(f.id);
    if (f.homeId === w.userClubId || f.awayId === w.userClubId) res.userGameId = f.result!.gameId || undefined;
    if (compOf(f) !== 'liga') { compPlayed.push({ f, game }); continue; }
    if (game) played.push({ game, homeId: f.homeId, awayId: f.awayId, round: f.round, playoff: f.phase === 'playoff' });
    if (f.seriesId) {
      const s = w.series.find(x => x.id === f.seriesId)!;
      const winner = f.result!.home > f.result!.away ? f.homeId : f.awayId;
      if (winner === s.highSeed) s.winsHigh++; else s.winsLow++;
    }
  }
  pressAfterDay(w, played);
  const ligaRound = today.find(f => compOf(f) === 'liga' && f.phase === 'regular')?.round;
  if (ligaRound) febRound(w, ligaRound);
  if (compPlayed.length) pressCompetition(w, compPlayed);
  competitionsAfterDay(w, today.filter(f => compOf(f) !== 'liga'));
  if (w.phase === 'regular' && w.fixtures.every(f => f.phase !== 'regular' || compOf(f) !== 'liga' || f.result)) {
    startPlayoffs(w);
  } else if (w.phase === 'playoffs' && today.some(f => compOf(f) === 'liga')) {
    advanceSeries(w);
    if (!champion(w)) {
      w.date = addDays(day, 2);
      scheduleNextGames(w);
    }
  }
  res.phase = w.phase;
  return res;
}

export function userRosterSize(w: World): number {
  return w.userClubId ? roster(w, w.userClubId).length : 0;
}

export { addFinance };
