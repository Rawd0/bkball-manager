// Calendario, jornadas, clasificación y playoffs.
import { conversionMonth } from './conversion.js';
import { friendliesAfterDay, isFriendly, preseasonReport, rivalFriendlies } from './preseason.js';
import { coachesMonthly, coachFaced } from './coaches.js';
import { matchReport } from './matchReport.js';
import { planKey, prepareRival } from './rival.js';
import { debuts, filialDay, filialWeekly } from './filial.js';
import { withRosters } from './rosters.js';
import { juniorBetween } from './junior.js';
import { febRound } from './feb.js';
import { giveFinalsMvp, giveSeasonAwards } from './awards.js';
import { abroadTeam } from './abroad.js';
import { playAbroadLeagues } from './abroadLeagues.js';
import { pir, simulateGame } from '../engine/engine.js';
import type { PlayerLine } from '../engine/types.js';
import type { GameResult, Tactic, Team } from '../engine/types.js';
import { defaultTactic } from '../engine/generator.js';
import { COUNTRIES, countryOfLeague } from './countries.js';
import { activeLeagues, fixtureLeague, leagueClubs, leagueIdOf, leagueIds, LEAGUES, type LeagueId, matchStyle, seriesLeague, stageOf, theDivision, userLeague } from './leagues.js';
import type { CompId, Fixture, Series, World } from './model.js';
import { afterGame, lockerRoom, matchTeamWithState, recover, usualCohesion } from './dynamics.js';
import { moodDaily } from './mood.js';
import { storiesAfterMatch } from './stories.js';
import { pressAfterDay, pressCompetition } from './press.js';
import { clubInfo, compGameMoney, compInfo, competitionsAfterDay, copaThursday, isForeign, pokalWeekends, quickResult } from './competitions.js';
import { addLines } from './lines.js';
import { addFinance, addNews, makeRng, nextId, roster } from './world.js';
import type { BoardPlay } from '../engine/board.js';
import { drawnPlays, rebuildLive } from './live.js';
import { reviewProjections } from './projection.js';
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
import { addDays, onOrAfter } from './dates.js';
import { freeDay } from './calendar.js';
import { resetTrainLogs, trainingDay } from './training.js';
import { payPlayoffBonuses } from './contracts.js';
import { assignPortraits } from './portraits.js';
import { hasQuotas } from './lineups.js';
export { addDays };

/** Primer sábado en o después de la fecha */
const nextSaturday = (iso: string) => onOrAfter(iso, 6);
/** Primer sábado de liga */
export const firstSaturday = (season: number, league: LeagueId) => nextSaturday(`${season}-${LEAGUES[league].start}`);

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
  const dates = league === 'feb' ? febDates(w.season, all.length) : saturdays(w.season, all.length, league);
  all.forEach((pairs, idx) => {
    for (const [h, a] of pairs) {
      w.fixtures.push({ id: nextId(w, 'f'), comp: 'liga', league, round: idx + 1, date: dates[idx], homeId: h, awayId: a, phase: 'regular' });
    }
  });
  for (const id of ids) if (id) w.clubs[id].homeGames = all.reduce((s, pairs) => s + pairs.filter(p => p[0] === id).length, 0);
}

/** Fines de semana (sábado) en los que paran las ligas: ventanas FIBA de noviembre y febrero */
const fibaWeekends = (season: number) => [nextSaturday(`${season}-11-24`), addDays(copaThursday(season), 9)];

/**
 * Primeras divisiones: los sábados desde finales de septiembre, sin las ventanas FIBA ni el fin de semana de la copa. En Alemania la copa se
 * lleva otros dos y hay treinta y cuatro jornadas: cuatro se juegan en lunes, dos en otoño y dos en primavera.
 */
export function saturdays(season: number, n: number, league: LeagueId = 'acb'): string[] {
  const pokal = COUNTRIES[countryOfLeague(league)].cup.kind === 'pokal';
  const blocked = new Set([...fibaWeekends(season), addDays(copaThursday(season), 2), ...(pokal ? pokalWeekends(season).slice(1) : [])]);
  const mondays = pokal ? [`${season}-11-07`, `${season}-12-26`, `${season + 1}-03-13`, `${season + 1}-04-10`].slice(0, Math.max(0, n - 30)).map(d => addDays(nextSaturday(d), 2)) : [];
  const out = [...mondays];
  for (let d = firstSaturday(season, league); out.length < n; d = addDays(d, 7)) if (!blocked.has(d)) out.push(d);
  return out.sort();
}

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
export function foreignTeam(w: World, id: string, out?: Set<string>): Team {
  const c = clubInfo(w, id);
  const mods = { cohesion: usualCohesion(w) };
  const team = abroadTeam(w, id, c.name, c.short, defaultTactic(), out);
  if (team) return { ...team, mods };
  const players = w.foreign.rosters?.[id] ?? [];
  return { id, name: c.name, short: c.short, players, starters: players.slice(0, 5).map(p => p.id), tactic: defaultTactic(), mods };
}

export const compOf = (f: Fixture): CompId => f.comp ?? 'liga';

/** Equipos listos para el motor (con cupos en liga y Copa) */
export function fixtureTeams(w: World, f: Fixture): { home: Team; away: Team } {
  const comp = compOf(f);
  const quotas = hasQuotas(comp);
  const home = isForeign(w, f.homeId) ? foreignTeam(w, f.homeId) : matchTeamWithState(w, f.homeId, quotas);
  const away = isForeign(w, f.awayId) ? foreignTeam(w, f.awayId) : matchTeamWithState(w, f.awayId, quotas);
  return { home: prepareRival(w, home, away.id, f.date), away: prepareRival(w, away, home.id, f.date) };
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
    w.date = date;
    recover(w, 1, date);
    // Primero las altas del día: quien se lesiona hoy empieza a contar mañana
    healDays(w, 1, addDays(date, -1));
    trainingDay(w, date);
    trainingInjuries(w, date);
    rivalFriendlies(w, date);
  }
  w.date = day;
  assignPortraits(w);
  // El mercado se mueve día a día, también si se avanza de golpe
  for (let i = 1; i <= days; i++) { w.date = addDays(before, i); marketDaily(w); filialDay(w, w.date); filialWeekly(w); }
  w.date = day;
  // Cada día con su fecha: los demás clubes se ponen al día los lunes, también si se avanza de partido en partido
  if (w.phase === 'regular' || w.phase === 'playoffs') for (let i = 1; i <= days; i++) moodDaily(w, id => lockerRoom(w, id), addDays(before, i));
  inboxDaily(w);
  // Con la primera mitad del curso jugada, se revisa hasta dónde puede llegar cada joven
  if (before.slice(0, 7) < `${w.season + 1}-01` && day >= `${w.season + 1}-01-01`) reviewProjections(w, 'enero');
  developAll(w, months);
  conversionMonth(w, months);
  if (months > 0) resetTrainLogs(w);
  fibaWindowsBetween(w, before, day);
  juniorBetween(w, before, day);
  monthlyEconomy(w, months);
  monthlyFacilities(w, months);
  if (months > 0) { monthlyClose(w); coachesMonthly(w); }
  scoutingDays(w, days);
  // Campaña de abonos al empezar la temporada y revisión de presupuestos en enero
  if (w.phase !== 'offseason' && day >= `${w.season}-09-01`) seasonTicketCampaign(w);
  const jan = `${w.season + 1}-01-01`;
  if (before < jan && day >= jan) for (const c of Object.values(w.clubs)) boardBudgets(w, c, 'january');
  weeklyHook(w);
  if (w.phase === 'regular' || w.phase === 'playoffs') playAbroadLeagues(w, day);
  preseasonReport(w);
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

/** Competición y ronda de un partido, para los titulares: «Euroliga, jornada 22», «Copa del Rey, semifinal» */
function roundText(w: World, comp: Exclude<CompId, 'liga'>, label = ''): string {
  const { name, short } = compInfo(w, comp), t = label.replace(/^Fase regular, /, '').replace(/ \((.+)\)$/, ', $1');
  if (!t || t.startsWith(name) || t.startsWith(short)) return t || short;
  return `${short}, ${t.startsWith('Final Four') ? t : t.charAt(0).toLowerCase() + t.slice(1)}`;
}

/**
 * Partido entre dos clubes extranjeros. Quién gana lo decide el nivel de cada uno (quickResult), como siempre; el motor pone el
 * marcador y lo que hace cada jugador: se juega hasta cuatro veces buscando ese ganador y, si no sale, vale el último.
 */
function abroadGame(w: World, f: Fixture, r: { home: number; away: number }): GameResult | null {
  const home = foreignTeam(w, f.homeId), away = foreignTeam(w, f.awayId);
  if (home.players.length < 8 || away.players.length < 8) return null;
  const rng = makeRng(w), opts = { events: false, homeEdge: f.neutral ? 0 : 1.05, style: matchStyle(f) };
  for (let i = 0; ; i++) {
    const g = simulateGame(home, away, Math.floor(rng.next() * 2 ** 31), opts);
    if (i === 3 || g.home.pts > g.away.pts === r.home > r.away) return g;
  }
}

export function playFixture(w: World, f: Fixture): GameResult | null {
  const comp = compOf(f);
  const isUser = f.homeId === w.userClubId || f.awayId === w.userClubId;
  // Dos clubes extranjeros: el resultado y las estadísticas de los jugadores, sin guardar la ficha
  if (isForeign(w, f.homeId) && isForeign(w, f.awayId)) {
    const r = quickResult(w, f), g = abroadGame(w, f, r);
    if (g) { r.home = g.home.pts; r.away = g.away.pts; r.ot = g.periods > 4; addLines(w, f, g); }
    f.result = { home: r.home, away: r.away, gameId: '', ot: r.ot };
    return null;
  }
  let game: GameResult, drawn: Record<string, BoardPlay> = {}, plan: Tactic | undefined;
  const rivalId = f.homeId === w.userClubId ? f.awayId : f.homeId;
  if (w.live && w.live.fixtureId === f.id) {
    // Partido jugado en directo: se reconstruye con sus decisiones y se termina si quedaba algo
    game = rebuildLive(w.live).runToEnd();
    drawn = drawnPlays([w.live.home, w.live.away], w.live.actions);
    plan = (w.live.home.id === rivalId ? w.live.home : w.live.away).tactic;
    delete w.live;
  } else {
    const { home, away } = fixtureTeams(w, f);
    const rng = makeRng(w);
    const seed = Math.floor(rng.next() * 2 ** 31);
    // En los partidos simulados del usuario, el asistente lleva los tiempos muertos y los finales; el resto los dirige la máquina
    const coach = [f.homeId, f.awayId].map(id => (id === w.userClubId ? 'asistente' : 'ia')) as ['ia' | 'asistente', 'ia' | 'asistente'];
    game = simulateGame(home, away, seed, { events: isUser, coach, homeEdge: crowdEdge(w, f), style: matchStyle(f) });
    if (isUser) { drawn = drawnPlays([home, away]); plan = (home.id === rivalId ? home : away).tactic; }
  }
  const gameId = nextId(w, 'g');
  f.result = { home: game.home.pts, away: game.away.pts, gameId, ot: game.periods > 4 };
  const { events, ...rest } = game;
  // Se guarda la ficha sin los minutos por pareja (solo sirven para la química) y el jugada a jugada
  // solo de los últimos partidos del jugador, para que la partida guardada no crezca demasiado
  const { pairSeconds: _h, fives: _hf, ...homeLine } = rest.home;
  const { pairSeconds: _a, fives: _af, ...awayLine } = rest.away;
  const report = isUser ? matchReport(game, f.homeId === w.userClubId ? 0 : 1) : null;
  if (isUser && plan && w.clubs[rivalId]) w.clubs[rivalId].lastPlan = { date: f.date, ...planKey(plan) };
  if (isUser && comp !== 'amistoso') coachFaced(w, rivalId, (game.home.pts > game.away.pts) === (f.homeId === rivalId));
  // Los amistosos entre otros clubes no guardan ficha
  if (comp === 'amistoso' && !isUser) f.result.gameId = '';
  const box = { ...rest, home: homeLine, away: awayLine };
  const shown = new Set(events.flatMap(e => e.d?.own ?? []));
  if (f.result.gameId) w.games[gameId] = {
    id: gameId, date: f.date, homeId: f.homeId, awayId: f.awayId, box, ...(report ? { report } : {}), events: isUser ? events : undefined,
    ...(shown.size ? { drawn: Object.fromEntries(Object.entries(drawn).filter(([id]) => shown.has(id))) } : {}),
  };
  pruneBoxes(w, f.date);
  if (isUser) {
    const withEvents = Object.values(w.games).filter(g => g.events && !g.filial).sort((a, b) => b.date.localeCompare(a.date));
    for (const g of withEvents.slice(20)) { delete g.events; delete g.drawn; }
  }
  addLines(w, f, game);
  if (comp === 'liga') {
    accumulateStats(w, game.home.players);
    accumulateStats(w, game.away.players);
  }
  afterGame(w, game, f.homeId, f.awayId, comp === 'amistoso');
  knowledgeFromGame(w, game, f.homeId, f.awayId);
  injuriesAfterGame(w, game, f.homeId, f.awayId);
  if (isUser && comp !== 'amistoso') debuts(w, (f.homeId === w.userClubId ? game.home : game.away).players, gameId);
  const margin = game.home.pts - game.away.pts;
  if (comp !== 'amistoso') { fanMoodAfterGame(w, f.homeId, margin > 0, margin); fanMoodAfterGame(w, f.awayId, margin < 0, -margin); }
  if (comp === 'liga') gateIncome(w, f); else compGameMoney(w, f);
  if (isUser) {
    const userHome = f.homeId === w.userClubId;
    const us = userHome ? game.home : game.away;
    const them = userHome ? game.away : game.home;
    const won = us.pts > them.pts;
    const opp = clubInfo(w, userHome ? f.awayId : f.homeId);
    const top = [...us.players].sort((a, b) => pir(b) - pir(a))[0];
    const where = f.neutral ? 'ante' : userHome ? 'ante' : 'en la pista de';
    const compText = comp === 'liga' ? '' : comp === 'amistoso' ? ' (amistoso)' : ` (${roundText(w, comp, f.label)})`;
    addNews(w, 'match', `${won ? 'Victoria' : 'Derrota'} ${where} ${opp.name} (${us.pts}-${them.pts})${compText}`,
      `${top.name} fue el mejor de tu equipo con ${top.pts} puntos y ${pir(top)} de valoración.${report ? ` ${report.headline} Para probar: ${report.tip.title.charAt(0).toLowerCase() + report.tip.title.slice(1)}.` : ''}`,
      { links: [{ label: 'Ver el partido', to: `partido/${gameId}` }] });
  }
  return game;
}

// ---------- Playoffs ----------
// El formato de cada liga está en leagues.ts. En la Liga Endesa, del 1.º al 8.º, cuartos al mejor de 3 y semifinales y final al mejor de 5. En la
// Primera FEB, el 1.º sube directo; del 2.º al 9.º, cuartos al mejor de 5 y Final Four en sede única por la otra plaza. En Alemania y Francia,
// los seis primeros y otros dos que salen del play-in: el que gana el 7.º-8.º es séptimo, y el que pierde se juega la última plaza con el
// ganador del 9.º-10.º.
const STAGE_NAME: Record<Series['stage'], string> = { PI: 'el play-in', QF: 'cuartos de final', SF: 'semifinales', F: 'la final' };
/** «baja el último», «bajan los dos últimos» */
const COUNT = ['', '', 'dos', 'tres', 'cuatro'];
const whoGoesDown = (n: number, to: string) => (n === 1 ? `el último baja a ${to}` : `los ${COUNT[n] ?? n} últimos bajan a ${to}`);

const seriesOf = (w: World, league: LeagueId, stage?: Series['stage']) => w.series.filter(s => seriesLeague(s) === league && (!stage || s.stage === stage));

/** Acaba la liga regular de una liga: cruces, premios y avisos */
export function startPlayoffs(w: World, league: LeagueId = userLeague(w)): void {
  const def = LEAGUES[league], fmt = def.format;
  const table = standings(w, league), ids = table.map(r => r.clubId);
  const at = (place: number) => ids[place - 1];
  w.stages = { ...w.stages, [league]: 'playoffs' };
  if (fmt.playIn) w.series.push(...([[7, 8], [9, 10]] as const).filter(([a, b]) => at(a) && at(b)).map(([a, b]) => newSeries(w, league, 'PI', at(a), at(b), 1)));
  else w.series.push(...fmt.pairs.filter(([a, b]) => at(a) && at(b)).map(([a, b]) => newSeries(w, league, 'QF', at(a), at(b), fmt.best.QF)));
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
  const place = ids.indexOf(user) + 1, inPo = place >= def.playoffs[0] && place <= def.playoffs[1], inPi = !!fmt.playIn && place >= 7 && place <= 10;
  if (inPo || (def.up && place === 1)) payPlayoffBonuses(w);
  if (def.up) {
    const s = seriesOf(w, league, 'QF').find(x => x.highSeed === user || x.lowSeed === user);
    if (place === 1) addNews(w, 'season', `¡Campeones de ${def.the}! Subimos a ${LEAGUES[def.above!].the}`, `El primer puesto da el ascenso directo. Los demás se juegan la otra plaza en los playoffs; tú ya puedes pensar en la temporada que viene.`, { important: true, links: [{ label: 'Ver la clasificación', to: 'clasificacion' }] });
    else if (inPo) addNews(w, 'season', 'Clasificados para los playoffs de ascenso', `${place}.º en la liga regular. Cuartos de final al mejor de cinco contra ${w.clubs[s!.highSeed === user ? s!.lowSeed : s!.highSeed].name}, ${s!.highSeed === user ? 'con factor cancha a favor' : 'con factor cancha en contra'}. Los cuatro ganadores van a la Final Four, y solo sube uno.`, { important: true, links: [{ label: 'Ver los cruces', to: 'clasificacion' }] });
    else addNews(w, 'season', place > table.length - def.down ? 'El equipo desciende' : 'Temporada terminada sin playoffs', place > table.length - def.down ? `Acabamos ${place}.º: ${whoGoesDown(def.down, theDivision(def.below!))}.` : `Acabamos ${place}.º. Los playoffs de ascenso son del 2.º al 9.º puesto.`);
    return;
  }
  const again = def.playout && place === table.length - 1, down = place > table.length - def.down && !again;
  if (inPi) {
    const s = seriesOf(w, league, 'PI').find(x => x.highSeed === user || x.lowSeed === user)!;
    const rival = w.clubs[s.highSeed === user ? s.lowSeed : s.highSeed].name, game = w.fixtures.find(f => f.seriesId === s.id)!;
    addNews(w, 'season', 'Jugamos el play-in', `${place}.º en la liga regular. ${s.highSeed === user ? 'En casa' : 'Fuera'} contra ${rival}, a partido único, el ${game.date.slice(8, 10)}/${game.date.slice(5, 7)}. ` +
      (place <= 8 ? 'Si ganas, entras en los playoffs como séptimo; si pierdes, te queda otro partido por la última plaza.' : 'Si pierdes, se acaba la temporada; si ganas, te juegas la última plaza de los playoffs.'),
    { important: true, links: [{ label: 'Ver los cruces', to: 'clasificacion' }] });
    return;
  }
  addNews(w, 'season', inPo ? 'Clasificados para los playoffs' : down ? 'El equipo desciende' : again ? 'La permanencia, en el aire' : 'Temporada terminada sin playoffs',
    inPo ? `Tu equipo termina la liga regular en el puesto ${place}.` : down ? `Acabamos ${place}.º: ${whoGoesDown(def.playout ? 1 : def.down, theDivision(def.below!))}.`
      : again ? `Acabamos ${place}.º: la plaza se decide en los playoffs de ascenso de ${theDivision(def.below!)}, este verano.` : `El equipo no ha entrado entre los ${fmt.playIn ? 'diez' : 'ocho'} primeros.`);
}

const newSeries = (w: World, league: LeagueId, stage: Series['stage'], high: string, low: string, bestOf: number, neutral = false): Series =>
  ({ id: nextId(w, 's'), league, stage, highSeed: high, lowSeed: low, bestOf, winsHigh: 0, winsLow: 0, ...(neutral ? { neutral: true } : {}) });

function seriesHome(s: Series, gameNumber: number): [string, string] {
  // 1-1-1 al mejor de tres, 2-2-1 al mejor de cinco; en la Final Four el campo es neutral
  const highHome = s.bestOf === 1 ? true : s.bestOf === 3 ? gameNumber !== 2 : [1, 2, 5].includes(gameNumber);
  return highHome ? [s.highSeed, s.lowSeed] : [s.lowSeed, s.highSeed];
}

/** Pone fecha al siguiente partido de cada eliminatoria abierta. `first`: día del primer partido de una ronda nueva */
function scheduleNextGames(w: World, league: LeagueId, first: string) {
  const fmt = LEAGUES[league].format;
  for (const s of seriesOf(w, league)) {
    if (s.winner || w.fixtures.some(f => f.seriesId === s.id && !f.result)) continue;
    const n = s.winsHigh + s.winsLow + 1;
    const last = w.fixtures.filter(f => f.seriesId === s.id).map(f => f.date).sort().at(-1);
    const [h, a] = seriesHome(s, n);
    const date = freeDay(w, last ? addDays(last, fmt.gaps[n - 1] ?? 2) : first, [h, a]);
    w.fixtures.push({ id: nextId(w, 'f'), comp: 'liga', league, round: n, date, homeId: h, awayId: a, phase: 'playoff', seriesId: s.id, ...(s.neutral ? { neutral: true } : {}) });
  }
}

function advanceSeries(w: World, league: LeagueId, day: string) {
  const def = LEAGUES[league], fmt = def.format;
  for (const s of seriesOf(w, league)) {
    if (s.winner) continue;
    const need = Math.ceil(s.bestOf / 2);
    if (s.winsHigh >= need) s.winner = s.highSeed;
    if (s.winsLow >= need) s.winner = s.lowSeed;
    if (s.winner && (s.highSeed === w.userClubId || s.lowSeed === w.userClubId)) {
      const won = s.winner === w.userClubId;
      if (s.stage === 'F' && def.up) {
        addNews(w, 'season', won ? `¡Ascenso a ${LEAGUES[def.above!].the}!` : 'El ascenso se escapa en la final', won ? 'El equipo gana la Final Four y jugará en la primera división la temporada que viene.' : `${w.clubs[s.winner].name} gana la Final Four y sube.`, { important: true });
      } else if (s.stage === 'PI') {
        const last = seriesOf(w, league, 'PI').length === 3, high = seriesOf(w, league, 'PI')[0] === s;
        addNews(w, 'season', won && (last || high) ? 'Estamos en los playoffs' : won || (high && !last) ? 'Un partido más por los playoffs' : 'Fuera en el play-in',
          won && (last || high) ? `Ganamos el play-in y jugaremos los cuartos de final como ${high ? 'séptimos' : 'octavos'}.` : won || (high && !last) ? 'La última plaza se decide en otro partido único.' : 'La temporada acaba aquí.', { important: true });
      } else addNews(w, 'season', won ? `Superada la eliminatoria de ${STAGE_NAME[s.stage]}` : `Eliminados en ${STAGE_NAME[s.stage]}`,
        s.bestOf === 1 ? (won ? 'El domingo, la final por el ascenso.' : 'La temporada acaba aquí.') : `Serie ${Math.max(s.winsHigh, s.winsLow)}-${Math.min(s.winsHigh, s.winsLow)}.`);
    }
  }
  const pi = seriesOf(w, league, 'PI'), qf = seriesOf(w, league, 'QF'), sf = seriesOf(w, league, 'SF'), fin = seriesOf(w, league, 'F');
  const order = standings(w, league).map(r => r.clubId);
  const mk = (stage: Series['stage'], a: string, b: string): Series => {
    const [hi, lo] = order.indexOf(a) < order.indexOf(b) ? [a, b] : [b, a];
    return newSeries(w, league, stage, hi, lo, stage === 'PI' ? 1 : fmt.best[stage], !!fmt.finalFour);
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
  if (pi.length && !qf.length) {
    const lost = (s: Series) => (s.winner === s.highSeed ? s.lowSeed : s.highSeed);
    if (pi.length === 2 && pi.every(s => s.winner)) w.series.push(mk('PI', lost(pi[0]), pi[1].winner!));
    else if (pi.length === 3 && pi[2].winner) {
      const seeds = [...order.slice(0, 6), pi[0].winner!, pi[2].winner];
      w.series.push(...fmt.pairs.map(([a, b]) => newSeries(w, league, 'QF', seeds[a - 1], seeds[b - 1], fmt.best.QF)));
      if (seeds.slice(6).includes(w.userClubId ?? '')) payPlayoffBonuses(w);
    }
  } else if (!sf.length && qf.every(s => s.winner)) {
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
/** Todas las ligas que se juegan han terminado, y también Europa (la liga griega puede acabar antes que la Final Four) */
export const seasonOver = (w: World): boolean => activeLeagues(w).every(id => !!playoffWinner(w, id)) && !w.fixtures.some(f => !f.result && compOf(f) !== 'liga');

/** Partido de la jornada de liga que se juega hoy (los aplazados sueltos no son una jornada) */
export function fullRound(w: World, today: Fixture[], league: LeagueId): Fixture | undefined {
  const regular = today.filter(f => compOf(f) === 'liga' && f.phase === 'regular' && fixtureLeague(f) === league);
  return regular.find(f => regular.filter(x => x.round === f.round).length * 4 >= leagueIds(w, league).length);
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
  let ownGame: GameResult | null = null;
  for (const f of today) {
    const game = playFixture(w, f);
    res.played.push(f.id);
    if (f.homeId === w.userClubId || f.awayId === w.userClubId) ownGame = game;
    if (f.homeId === w.userClubId || f.awayId === w.userClubId) res.userGameId = f.result!.gameId || undefined;
    if (isFriendly(f)) continue;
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
  const ligaRound = w.feb ? fullRound(w, today, 'acb')?.round : undefined;
  if (ligaRound) febRound(w, ligaRound);
  if (compPlayed.length) pressCompetition(w, compPlayed);
  competitionsAfterDay(w, today.filter(f => compOf(f) !== 'liga' && !isFriendly(f)));
  friendliesAfterDay(w, today.filter(isFriendly));
  for (const id of activeLeagues(w)) {
    const stage = stageOf(w, id);
    if (stage === 'regular' && w.fixtures.every(f => f.phase !== 'regular' || compOf(f) !== 'liga' || fixtureLeague(f) !== id || f.result)) startPlayoffs(w, id);
    else if (stage === 'playoffs' && today.some(f => f.phase === 'playoff' && fixtureLeague(f) === id)) advanceSeries(w, id, day);
  }
  const mine = today.find(f => f.homeId === w.userClubId || f.awayId === w.userClubId);
  if (mine) storiesAfterMatch(w, mine, ownGame);
  res.phase = w.phase;
  return res;
}

export function userRosterSize(w: World): number {
  return w.userClubId ? roster(w, w.userClubId).length : 0;
}

export { addFinance };
