// Calendario, jornadas, clasificación y playoffs.
import { debuts, filialDay, filialWeekly } from './filial.js';
import { withRosters } from './rosters.js';
import { juniorBetween } from './junior.js';
import { febRound } from './feb.js';
import { giveFinalsMvp, giveSeasonAwards } from './awards.js';
import { abroadTeam } from './abroad.js';
import { pir, simulateGame } from '../engine/engine.js';
import type { PlayerLine } from '../engine/types.js';
import type { GameResult, Team } from '../engine/types.js';
import { defaultTactic } from '../engine/generator.js';
import { activeLeagues, fixtureLeague, leagueClubs, leagueIdOf, leagueIds, LEAGUES, type LeagueId, matchStyle, seriesLeague, stageOf, userLeague } from './leagues.js';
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
  w.fixtures = [];
  w.series = [];
  w.stages = {};
  for (const id of activeLeagues(w)) { scheduleLeague(w, id); w.stages[id] = 'regular'; }
}

function scheduleLeague(w: World, league: LeagueId): void {
  const ids = leagueIds(w, league);
  const rng = makeRng(w);
  // barajar para que cada temporada cambie el calendario
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  if (ids.length % 2) ids.push('');
  const n = ids.length;
  const rounds: [string, string][][] = [];
  const arr = [...ids];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a && b) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!); // rotar dejando fijo el primero
  }
  const second = rounds.map(pairs => pairs.map(([h, a]) => [a, h] as [string, string]));
  const all = [...rounds, ...second];
  const dates = league === 'feb' ? febDates(w.season, all.length) : saturdays(w.season, all.length);
  all.forEach((pairs, idx) => {
    for (const [h, a] of pairs) {
      w.fixtures.push({ id: nextId(w, 'f'), comp: 'liga', league, round: idx + 1, date: dates[idx], homeId: h, awayId: a, phase: 'regular' });
    }
  });
  for (const id of ids) if (id) w.clubs[id].homeGames = all.reduce((s, pairs) => s + pairs.filter(p => p[0] === id).length, 0);
}

/** Fines de semana (sábado) en los que paran las ligas: ventanas FIBA de noviembre y febrero */
const fibaWeekends = (season: number) => [nextSaturday(`${season}-11-24`), addDays(copaThursday(season), 9)];

/** Liga Endesa: los sábados desde finales de septiembre, sin las ventanas FIBA ni la Copa del Rey */
function saturdays(season: number, n: number): string[] {
  const blocked = new Set([...fibaWeekends(season), addDays(copaThursday(season), 2)]);
  const out: string[] = [];
  for (let d = nextSaturday(`${season}-09-26`); out.length < n; d = addDays(d, 7)) if (!blocked.has(d)) out.push(d);
  return out;
}

const weekday = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();
const onOrAfter = (d: string, wd: number) => addDays(d, (wd - weekday(d) + 7) % 7);
/** Fin de semana de la Final Four de la Copa España FEB: el cuarto de enero (sábado) */
export const copaFebWeekend = (season: number) => onOrAfter(`${season + 1}-01-21`, 6);

/**
 * Primera FEB: viernes, con cuatro jornadas entre semana (los miércoles de mediados de enero, febrero, marzo y abril). Tras una de esas, y
 * en Navidad, se juega en domingo. Descansa en las ventanas FIBA y en la Final Four de su copa. En 2026-27 salen las fechas reales.
 */
export function febDates(season: number, n: number): string[] {
  const blocked = new Set([...fibaWeekends(season), copaFebWeekend(season)].map(sat => addDays(sat, -1)));
  const mid = ['01-11', '02-08', '03-08', '04-19'].map(d => onOrAfter(`${season + 1}-${d}`, 3));
  // Con más o menos equipos de lo normal, sobran o faltan jornadas entre semana
  const wanted = mid.slice(0, Math.max(0, Math.min(4, n - 30)));
  const out: string[] = [...wanted];
  for (let d = onOrAfter(`${season}-09-24`, 5); out.length < n; d = addDays(d, 7)) {
    if (blocked.has(d)) continue;
    const xmas = d.slice(5) >= '12-23' || d.slice(5) <= '01-01';
    out.push(xmas || wanted.includes(addDays(d, -2)) ? addDays(d, 2) : d);
  }
  return out.sort();
}

// ---------- Clasificación ----------
export interface StandingRow {
  clubId: string; name: string; short: string; color: string;
  gp: number; w: number; l: number; pf: number; pa: number; diff: number; streak: string; last5: string;
}

/** Clasificación de la liga regular (sin indicar cuál, la del club del usuario) */
export function standings(w: World, league: LeagueId = userLeague(w)): StandingRow[] {
  const rows = new Map<string, StandingRow & { results: string[] }>();
  for (const c of leagueClubs(w, league)) {
    rows.set(c.id, { clubId: c.id, name: c.name, short: c.short, color: c.color, gp: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0, streak: '', last5: '', results: [] });
  }
  const played = w.fixtures.filter(f => f.phase === 'regular' && (f.comp ?? 'liga') === 'liga' && f.result && fixtureLeague(f) === league).sort((a, b) => a.date.localeCompare(b.date));
  for (const f of played) {
    const h = rows.get(f.homeId), a = rows.get(f.awayId);
    if (!h || !a) continue;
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
  const quotas = comp === 'liga' || comp === 'copa' || comp === 'super' || comp === 'cfeb';
  const home = isForeign(w, f.homeId) ? foreignTeam(w, f.homeId) : matchTeamWithState(w, f.homeId, quotas);
  const away = isForeign(w, f.awayId) ? foreignTeam(w, f.awayId) : matchTeamWithState(w, f.awayId, quotas);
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
  for (let i = 1; i <= days; i++) { w.date = addDays(before, i); marketDaily(w); filialDay(w, w.date); filialWeekly(w); }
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

/**
 * Las fichas de los partidos de otra liga que no son del usuario solo se guardan tres semanas: así la partida no pesa el doble. El
 * resultado y las estadísticas de los jugadores se quedan.
 */
function pruneBoxes(w: World, today: string): void {
  const mine = userLeague(w), limit = addDays(today, -21);
  if (w.prunedOn === today) return;
  w.prunedOn = today;
  for (const f of w.fixtures) {
    if (!f.result?.gameId || f.date >= limit || compOf(f) !== 'liga' || fixtureLeague(f) === mine || f.homeId === w.userClubId || f.awayId === w.userClubId) continue;
    delete w.games[f.result.gameId];
    f.result.gameId = '';
  }
}

export function playFixture(w: World, f: Fixture): GameResult | null {
  const comp = compOf(f);
  const isUser = f.homeId === w.userClubId || f.awayId === w.userClubId;
  // Dos clubes extranjeros: resultado rápido, sin motor ni estadísticas
  if (isForeign(w, f.homeId) && isForeign(w, f.awayId)) {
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
    game = simulateGame(home, away, seed, { events: isUser, coach, homeEdge: crowdEdge(w, f), style: matchStyle(f) });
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
  pruneBoxes(w, f.date);
  if (isUser) {
    const withEvents = Object.values(w.games).filter(g => g.events && !g.filial).sort((a, b) => b.date.localeCompare(a.date));
    for (const g of withEvents.slice(20)) { delete g.events; delete g.drawn; }
  }
  if (comp === 'liga') {
    accumulateStats(w, game.home.players);
    accumulateStats(w, game.away.players);
  }
  afterGame(w, game, f.homeId, f.awayId);
  knowledgeFromGame(w, game, f.homeId, f.awayId);
  injuriesAfterGame(w, game, f.homeId, f.awayId);
  if (isUser) debuts(w, (f.homeId === w.userClubId ? game.home : game.away).players, gameId);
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

// ---------- Playoffs ----------
// Liga Endesa: del 1.º al 8.º, cuartos al mejor de 3 y semifinales y final al mejor de 5.
// Primera FEB: el 1.º sube directo; del 2.º al 9.º, cuartos al mejor de 5 y Final Four en sede única por la otra plaza.
const FORMAT: Record<LeagueId, { pairs: [number, number][]; best: Record<Series['stage'], number>; finalFour: boolean; gaps: number[] }> = {
  acb: { pairs: [[1, 8], [4, 5], [2, 7], [3, 6]], best: { QF: 3, SF: 5, F: 5 }, finalFour: false, gaps: [2, 2, 2, 2, 2] },
  feb: { pairs: [[2, 9], [5, 6], [3, 8], [4, 7]], best: { QF: 5, SF: 1, F: 1 }, finalFour: true, gaps: [0, 2, 5, 2, 3] },
};
const STAGE_NAME: Record<Series['stage'], string> = { QF: 'cuartos de final', SF: 'semifinales', F: 'la final' };

const seriesOf = (w: World, league: LeagueId, stage?: Series['stage']) => w.series.filter(s => seriesLeague(s) === league && (!stage || s.stage === stage));

/** Acaba la liga regular de una liga: cruces, premios y avisos */
export function startPlayoffs(w: World, league: LeagueId = userLeague(w)): void {
  const def = LEAGUES[league], fmt = FORMAT[league];
  const table = standings(w, league), ids = table.map(r => r.clubId);
  const at = (place: number) => ids[place - 1];
  w.stages = { ...w.stages, [league]: 'playoffs' };
  w.series.push(...fmt.pairs.filter(([a, b]) => at(a) && at(b)).map(([a, b]): Series => ({
    id: nextId(w, 's'), league, stage: 'QF', highSeed: at(a), lowSeed: at(b), bestOf: fmt.best.QF, winsHigh: 0, winsLow: 0,
  })));
  const lastDate = w.fixtures.filter(f => f.phase === 'regular' && compOf(f) === 'liga' && fixtureLeague(f) === league).map(f => f.date).sort().at(-1)!;
  // Cuatro días después (Liga Endesa) o el viernes de la semana siguiente (Primera FEB)
  scheduleNextGames(w, league, league === 'feb' ? onOrAfter(addDays(lastDate, 4), 5) : addDays(lastDate, 4));
  giveSeasonAwards(w, table.map(r => ({ clubId: r.clubId, won: r.w, lost: r.l })), league);
  const user = w.userClubId;
  if (!user || leagueIdOf(w, user) !== league) {
    if (def.up) addNews(w, 'info', `${table[0].name} gana ${def.the} y asciende`, `Del 2.º al 9.º se juegan la otra plaza: ${ids.slice(1, 9).map(id => w.clubs[id].name).join(', ')}.`, { links: [{ label: `Ver ${def.the}`, to: `clasificacion?liga=${league}` }] });
    return;
  }
  w.phase = 'playoffs';
  const place = ids.indexOf(user) + 1, inPo = place >= def.playoffs[0] && place <= def.playoffs[1];
  if (inPo || (def.up && place === 1)) payPlayoffBonuses(w);
  if (def.up) {
    const s = seriesOf(w, league, 'QF').find(x => x.highSeed === user || x.lowSeed === user);
    if (place === 1) addNews(w, 'season', `¡Campeones de ${def.the}! Subimos a ${LEAGUES[def.above!].the}`, `El primer puesto da el ascenso directo. Los demás se juegan la otra plaza en los playoffs; tú ya puedes pensar en la temporada que viene.`, { important: true, links: [{ label: 'Ver la clasificación', to: 'clasificacion' }] });
    else if (inPo) addNews(w, 'season', 'Clasificados para los playoffs de ascenso', `${place}.º en la liga regular. Cuartos de final al mejor de cinco contra ${w.clubs[s!.highSeed === user ? s!.lowSeed : s!.highSeed].name}, ${s!.highSeed === user ? 'con factor cancha a favor' : 'con factor cancha en contra'}. Los cuatro ganadores van a la Final Four, y solo sube uno.`, { important: true, links: [{ label: 'Ver los cruces', to: 'clasificacion' }] });
    else addNews(w, 'season', place > table.length - def.down ? 'El equipo desciende' : 'Temporada terminada sin playoffs', place > table.length - def.down ? `Acabamos ${place}.º: los tres últimos bajan a Segunda FEB.` : `Acabamos ${place}.º. Los playoffs de ascenso son del 2.º al 9.º puesto.`);
    return;
  }
  addNews(w, 'season', inPo ? 'Clasificados para los playoffs' : place > table.length - def.down ? 'El equipo desciende' : 'Temporada terminada sin playoffs',
    inPo ? `Tu equipo termina la liga regular en el puesto ${place}.` : place > table.length - def.down ? `Acabamos ${place}.º: los dos últimos bajan a ${def.below && def.below in LEAGUES ? LEAGUES[def.below as LeagueId].the : 'la división inferior'}.` : 'El equipo no ha entrado entre los ocho primeros.');
}

function seriesHome(s: Series, gameNumber: number): [string, string] {
  // 1-1-1 al mejor de tres, 2-2-1 al mejor de cinco; en la Final Four el campo es neutral
  const highHome = s.bestOf === 1 ? true : s.bestOf === 3 ? gameNumber !== 2 : [1, 2, 5].includes(gameNumber);
  return highHome ? [s.highSeed, s.lowSeed] : [s.lowSeed, s.highSeed];
}

/** Pone fecha al siguiente partido de cada eliminatoria abierta. `first`: día del primer partido de una ronda nueva */
function scheduleNextGames(w: World, league: LeagueId, first: string) {
  const fmt = FORMAT[league];
  for (const s of seriesOf(w, league)) {
    if (s.winner || w.fixtures.some(f => f.seriesId === s.id && !f.result)) continue;
    const n = s.winsHigh + s.winsLow + 1;
    const last = w.fixtures.filter(f => f.seriesId === s.id).map(f => f.date).sort().at(-1);
    const [h, a] = seriesHome(s, n);
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'liga', league, round: n, date: last ? addDays(last, fmt.gaps[n - 1] ?? 2) : first, homeId: h, awayId: a, phase: 'playoff', seriesId: s.id, ...(s.neutral ? { neutral: true } : {}) });
  }
}

function advanceSeries(w: World, league: LeagueId, day: string) {
  const def = LEAGUES[league], fmt = FORMAT[league];
  for (const s of seriesOf(w, league)) {
    if (s.winner) continue;
    const need = Math.ceil(s.bestOf / 2);
    if (s.winsHigh >= need) s.winner = s.highSeed;
    if (s.winsLow >= need) s.winner = s.lowSeed;
    if (s.winner && (s.highSeed === w.userClubId || s.lowSeed === w.userClubId)) {
      const won = s.winner === w.userClubId;
      if (s.stage === 'F' && def.up) {
        addNews(w, 'season', won ? `¡Ascenso a ${LEAGUES[def.above!].the}!` : 'El ascenso se escapa en la final', won ? 'El equipo gana la Final Four y jugará en la primera división la temporada que viene.' : `${w.clubs[s.winner].name} gana la Final Four y sube.`, { important: true });
      } else addNews(w, 'season', won ? `Superada la eliminatoria de ${STAGE_NAME[s.stage]}` : `Eliminados en ${STAGE_NAME[s.stage]}`,
        s.bestOf === 1 ? (won ? 'El domingo, la final por el ascenso.' : 'La temporada acaba aquí.') : `Serie ${Math.max(s.winsHigh, s.winsLow)}-${Math.min(s.winsHigh, s.winsLow)}.`);
    }
  }
  const qf = seriesOf(w, league, 'QF'), sf = seriesOf(w, league, 'SF'), fin = seriesOf(w, league, 'F');
  const order = standings(w, league).map(r => r.clubId);
  const mk = (stage: 'SF' | 'F', a: string, b: string): Series => {
    const [hi, lo] = order.indexOf(a) < order.indexOf(b) ? [a, b] : [b, a];
    return { id: nextId(w, 's'), league, stage, highSeed: hi, lowSeed: lo, bestOf: fmt.best[stage], winsHigh: 0, winsLow: 0, ...(fmt.finalFour ? { neutral: true } : {}) };
  };
  let first = addDays(day, 2);
  if (fin[0]?.winner) {
    giveFinalsMvp(w, fin[0].id, fin[0].winner, league);
    w.stages = { ...w.stages, [league]: 'done' };
    if (def.up && leagueIdOf(w, w.userClubId ?? '') !== league) {
      addNews(w, 'info', `${w.clubs[fin[0].winner].name} sube a ${LEAGUES[def.above!].the}`, `Gana la Final Four de ${def.the} y acompaña a ${w.clubs[order[0]].name}.`, { links: [{ label: `Ver ${def.the}`, to: `clasificacion?liga=${league}` }] });
    }
    return;
  }
  if (!sf.length && qf.every(s => s.winner)) {
    w.series.push(mk('SF', qf[0].winner!, qf[1].winner!), mk('SF', qf[2].winner!, qf[3].winner!));
    // La Final Four se juega el primer fin de semana de junio (o el siguiente al de los cuartos, si acaban más tarde)
    if (fmt.finalFour) { const june = onOrAfter(`${w.season + 1}-06-01`, 6); first = june > addDays(day, 3) ? june : onOrAfter(addDays(day, 4), 6); }
  } else if (sf.length === 2 && !fin.length && sf.every(s => s.winner)) {
    w.series.push(mk('F', sf[0].winner!, sf[1].winner!));
    if (fmt.finalFour) first = addDays(day, 1);
  }
  scheduleNextGames(w, league, first);
}

/** Campeón de una liga: el de la final (Liga Endesa) o el primero de la liga regular (Primera FEB), cuando ya ha terminado */
export function champion(w: World, league: LeagueId = userLeague(w)): string | null {
  const fin = seriesOf(w, league, 'F')[0]?.winner ?? null;
  return LEAGUES[league].up ? (fin ? standings(w, league)[0].clubId : null) : fin;
}
/** Ganador de los playoffs de una liga (en la Primera FEB, el segundo ascendido) */
export const playoffWinner = (w: World, league: LeagueId): string | null => seriesOf(w, league, 'F')[0]?.winner ?? null;
/** Todas las ligas que se juegan han terminado */
export const seasonOver = (w: World): boolean => activeLeagues(w).every(id => !!playoffWinner(w, id));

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
    if (game) played.push({ game, homeId: f.homeId, awayId: f.awayId, round: f.round, playoff: f.phase === 'playoff', league: fixtureLeague(f) });
    if (f.seriesId) {
      const s = w.series.find(x => x.id === f.seriesId)!;
      const winner = f.result!.home > f.result!.away ? f.homeId : f.awayId;
      if (winner === s.highSeed) s.winsHigh++; else s.winsLow++;
    }
  }
  pressAfterDay(w, played);
  // Partidas anteriores a la 0.30: la Primera FEB solo tiene resultados rápidos, una jornada por cada una de la Liga Endesa
  const ligaRound = w.feb ? today.find(f => compOf(f) === 'liga' && f.phase === 'regular')?.round : undefined;
  if (ligaRound) febRound(w, ligaRound);
  if (compPlayed.length) pressCompetition(w, compPlayed);
  competitionsAfterDay(w, today.filter(f => compOf(f) !== 'liga'));
  for (const id of activeLeagues(w)) {
    const stage = stageOf(w, id);
    if (stage === 'regular' && w.fixtures.every(f => f.phase !== 'regular' || compOf(f) !== 'liga' || fixtureLeague(f) !== id || f.result)) startPlayoffs(w, id);
    else if (stage === 'playoffs' && today.some(f => f.phase === 'playoff' && fixtureLeague(f) === id)) advanceSeries(w, id, day);
  }
  res.phase = w.phase;
  return res;
}

export function userRosterSize(w: World): number {
  return w.userClubId ? roster(w, w.userClubId).length : 0;
}

export { addFinance };
