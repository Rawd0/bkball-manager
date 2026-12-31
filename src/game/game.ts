// Orquestación de una partida: elegir club, avanzar el tiempo, renovar contratos.
import { withRosters } from './rosters.js';
import { joinLigaU } from './filial.js';
import { sponsorAutoSign, sponsorOnNewClub } from './sponsors.js';
import { ROSTER_MIN, type World } from './model.js';
import { canChoose, expireJobOffers, openStint } from './career.js';
import { aiMarket } from './market.js';
import { syncCoaches } from './coaches.js';
import { initPreseason, isFriendly } from './preseason.js';
import { endSeason, startNewSeason } from './offseason.js';
import { activeLeagues, defOf, goalText, leagueClubs, leagueOf, stageOf, userLeague } from './leagues.js';
import { assignPortraits } from './portraits.js';
import { addDays, buildSchedule, compOf, fullRound, nextDay, playNextDay, prepareDay, seasonOver } from './season.js';
import { setupCompetitions } from './competitions.js';
import { arrivalGuide, destinationOf, relocate } from './relocate.js';
import { liveStep, startLiveIfNeeded } from './live.js';
import { pressArrival } from './press.js';
import { initialScouts, knowOwn, payScouts } from './scouting.js';
import { census } from './talent.js';
import { dropLineups, lineupForMatch } from './lineups.js';
import { roundPayments } from './economy.js';
import { seasonTicketTalk } from './finance.js';
import { initialStaff, payStaff, repriceStaff } from './club.js';
import { addFinance, addNews, autoStarters, fmtMoney, marketSalary, payroll, roster, roundMoney } from './world.js';

export function chooseClub(w: World, clubId: string): void {
  if (w.phase !== 'chooseClub') throw new Error('Ya tienes club.');
  // Sin equipo en verano también llaman de otros países: la partida se muda antes de firmar
  const abroad = w.career?.jobOffers.includes(clubId) && !w.clubs[clubId] ? destinationOf(w, clubId) : null;
  if (abroad) withRosters(w, () => relocate(w, abroad));
  const club = w.clubs[clubId];
  if (!club) throw new Error('Club no encontrado.');
  if (!canChoose(w, clubId)) throw new Error('Ese club no te ha ofrecido su banquillo.');
  const first = !w.career?.stints.length;
  w.userClubId = clubId;
  // En el primer club, la gente que ya había; al cambiar, la tuya se va contigo y cobra como en la nueva categoría
  if (first && defOf(club).tier > 1) { initialStaff(w); initialScouts(w); } else repriceStaff(w);
  openStint(w, clubId);
  expireJobOffers(w);
  sponsorOnNewClub(w);
  seasonTicketTalk(w);
  w.prematch = undefined;
  club.boardConfidence = 60;
  if (w.fixtures.length === 0) {
    buildSchedule(w);
    setupCompetitions(w);
    if (!w.champions.length) w.talent ??= census(w);
  }
  joinLigaU(w);
  w.phase = !w.fixtures.some(f => f.result && !isFriendly(f)) ? 'preseason' : stageOf(w, leagueOf(club)) === 'regular' ? 'regular' : 'playoffs';
  syncCoaches(w);
  if (w.phase === 'preseason') initPreseason(w);
  addNews(w, 'board', `Bienvenido a ${club.name}`,
    `Juega en ${defOf(club).the}. La junta espera ${goalText(club)}. Masa salarial permitida: ${fmtMoney(club.salaryBudget)} (ahora ${fmtMoney(payroll(w, clubId))}). Presupuesto de fichajes: ${fmtMoney(club.transferBudget)}. ` +
    'El mercado de agentes libres está abierto: revisa la plantilla y la táctica antes de empezar.');
  dropLineups(club);
  club.starters = autoStarters(w, clubId);
  knowOwn(w);
  pressArrival(w);
  if (abroad) arrivalGuide(w);
  // Con el calendario llegan los jugadores de los clubes de fuera
  assignPortraits(w);
}

/** Pagos y cobros de cada jornada de liga regular para los clubes de esa liga */
function weekly(w: World): void {
  if (w.phase === 'preseason' || w.phase === 'offseason') return;
  // Solo en las jornadas de liga (entre semana se juegan copas y Europa, y algún partido aplazado)
  const today = w.fixtures.filter(f => f.date === w.date && compOf(f) === 'liga' && f.phase === 'regular');
  if (!today.length) return;
  for (const id of activeLeagues(w)) {
    const f = fullRound(w, today, id);
    if (!f) continue;
    for (const c of leagueClubs(w, id)) roundPayments(w, c);
    if (id === userLeague(w)) { payScouts(w); payStaff(w); }
    if (id === activeLeagues(w)[0] && f.round % 4 === 0) aiMarket(w, 'light');
  }
}

export interface ContinueResult {
  phase: World['phase'];
  message: string;
  userGameId?: string;
  /** Hay un partido en directo esperando al jugador */
  live?: boolean;
  /** Avance día a día: por qué se detiene (si se detiene) */
  stop?: 'preview' | 'live' | 'game' | 'news' | 'phase';
  /** Mensajes importantes nuevos que han detenido el avance */
  alerts?: { id: string; title: string; from?: string }[];
}

/** Partido del usuario en una fecha, si lo hay */
export function userFixtureOn(w: World, day: string) {
  return w.fixtures.find(f => f.date === day && !f.result && (f.homeId === w.userClubId || f.awayId === w.userClubId));
}

/**
 * Avanza un solo día. Los días sin partido son de entrenamiento; el día que juega el usuario se detiene primero
 * en la previa (hay que confirmarla) y después juega en directo o simulado. Se detiene también con mensajes importantes.
 */
export function advanceDay(w: World, opts: { live?: boolean } = {}): ContinueResult {
  return withRosters(w, () => stepDay(w, opts));
}

function stepDay(w: World, opts: { live?: boolean }): ContinueResult {
  const before = new Set(w.news.map(n => n.id));
  const withAlerts = (r: ContinueResult): ContinueResult => {
    const fresh = w.news.filter(n => !before.has(n.id) && n.important);
    if (!fresh.length) return r;
    return { ...r, stop: r.stop ?? 'news', alerts: fresh.map(n => ({ id: n.id, title: n.title, from: n.from })) };
  };
  if (w.phase !== 'preseason' && w.phase !== 'regular' && w.phase !== 'playoffs') {
    return withAlerts({ ...advance(w, opts), stop: 'phase' });
  }
  if (w.live) return { phase: w.phase, message: 'Tienes un partido en directo a medias.', live: true, stop: 'live' };
  if (w.userClubId && roster(w, w.userClubId).length < ROSTER_MIN) {
    throw new Error(`Necesitas al menos ${ROSTER_MIN} jugadores en la plantilla para continuar. Ficha agentes libres.`);
  }
  const next = nextDay(w);
  if (!next) return withAlerts({ ...advance(w, opts), stop: 'phase' });
  const tomorrow = addDays(w.date, 1);
  // Día sin partidos: entrenamiento
  if (next.day > tomorrow && w.preparedDay !== next.day) {
    prepareDay(w, tomorrow, weekly);
    return withAlerts({ phase: w.phase, message: 'Día de entrenamiento.' });
  }
  // Día de partidos
  if (w.phase === 'preseason' && !next.today.every(isFriendly)) { aiMarket(w, 'full'); sponsorAutoSign(w); w.phase = 'regular'; addNews(w, 'season', 'Arranca la liga regular', 'Empieza la temporada.', { important: false }); }
  const mine = userFixtureOn(w, next.day);
  if (mine && !(w.prematch?.fixtureId === mine.id && w.prematch.confirmed)) {
    lineupForMatch(w, mine);
    prepareDay(w, next.day, weekly);
    if (!w.userClubId) return withAlerts({ phase: w.phase, message: 'Has sido destituido.', stop: 'phase' });
    lineupForMatch(w, mine);
    w.prematch = { fixtureId: mine.id, confirmed: false };
    return withAlerts({ phase: w.phase, message: 'Previa del partido.', stop: 'preview' });
  }
  const r = advance(w, opts);
  if (r.live) return { ...r, stop: 'live' };
  if (w.phase !== 'regular' && w.phase !== 'playoffs' && !next.today.every(isFriendly)) return withAlerts({ ...r, stop: 'phase' });
  return withAlerts(r.userGameId ? { ...r, stop: 'game' } : r);
}

/** Confirma la previa del próximo partido del usuario */
export function confirmPrematch(w: World): void {
  const next = nextDay(w);
  const mine = next && userFixtureOn(w, next.day);
  if (!mine) throw new Error('No hay ningún partido tuyo pendiente.');
  w.prematch = { fixtureId: mine.id, confirmed: true };
}

function playDay(w: World): ContinueResult {
  const r = playNextDay(w, weekly);
  if (w.phase === 'playoffs' && seasonOver(w)) {
    endSeason(w);
    return { phase: w.phase, message: 'Fin de temporada.', userGameId: r.userGameId };
  }
  return { phase: w.phase, message: r.played.length ? `${r.played.length} partidos jugados.` : 'Sin partidos.', userGameId: r.userGameId };
}

/**
 * Avanza hasta el siguiente día con partidos. Con `live`, si juega el equipo del jugador, se detiene antes
 * y deja el partido preparado para jugarlo en directo.
 */
export function advance(w: World, opts: { live?: boolean } = {}): ContinueResult {
  return withRosters(w, () => step(w, opts));
}

function step(w: World, opts: { live?: boolean }): ContinueResult {
  if ((w.phase === 'preseason' || w.phase === 'regular') && w.userClubId && roster(w, w.userClubId).length < ROSTER_MIN) {
    throw new Error(`Necesitas al menos ${ROSTER_MIN} jugadores en la plantilla para continuar. Ficha agentes libres.`);
  }
  const liveNow = () => (opts.live && startLiveIfNeeded(w, weekly)
    ? { phase: w.phase, message: 'Partido en directo.', live: true } : null);
  switch (w.phase) {
    case 'chooseClub':
      throw new Error('Elige primero un club.');
    case 'preseason':
      if (nextDay(w)?.today.every(isFriendly)) return matchday();
      aiMarket(w, 'full');
      sponsorAutoSign(w);
      w.phase = 'regular';
      { const r = matchday(); return r.stop ? r : { ...r, message: 'Arranca la liga regular.' }; }
    case 'regular':
    case 'playoffs':
      return matchday();
    case 'offseason': {
      const out = startNewSeason(w);
      return { phase: w.phase, message: out.fired ? 'Has sido destituido.' : 'Nueva temporada.' };
    }
  }

  function matchday(): ContinueResult {
    if (w.live) return { phase: w.phase, message: 'Tienes un partido en directo a medias.', live: true };
    // Un partido tuyo nunca se juega sin pasar antes por la previa (también si se avanza por eventos)
    const nx = nextDay(w);
    const mine = nx && userFixtureOn(w, nx.day);
    if (opts.live && mine && !(w.prematch?.fixtureId === mine.id && w.prematch.confirmed)) {
      lineupForMatch(w, mine);
      prepareDay(w, nx.day, weekly);
      if (!w.userClubId) return { phase: w.phase, message: 'Has sido destituido.' };
      lineupForMatch(w, mine);
      w.prematch = { fixtureId: mine.id, confirmed: false };
      return { phase: w.phase, message: 'Previa del partido.', stop: 'preview' };
    }
    if (mine) lineupForMatch(w, mine);
    const lv = liveNow();
    if (lv) return lv;
    return playDay(w);
  }
}

/** Termina el partido en directo (simulando lo que falte) y juega el resto de partidos de ese día */
export function finishLive(w: World): ContinueResult {
  if (!w.live) throw new Error('No hay ningún partido en directo.');
  liveStep(w, 'end');
  return playDay(w);
}

/** Renovar a un jugador propio: acepta si la oferta llega a lo que pide (algo menos si está contento) */
export function renewContract(w: World, playerId: string, salary: number, years: number): { ok: boolean; message: string } {
  const p = w.players[playerId];
  const clubId = w.userClubId;
  if (!p || !clubId || p.teamId !== clubId || !p.contract) return { ok: false, message: 'Jugador no válido.' };
  if (p.contract.years > 1) return { ok: false, message: `${p.name} aún tiene ${p.contract.years} temporadas de contrato; solo se renueva en el último año.` };
  const club = w.clubs[clubId];
  const moraleFactor = 1.1 - p.morale / 500; // moral 100 → 0,9
  const prestigeFactor = 1.1 - club.prestige / 300;
  const loyalty = Math.min(0.1, p.history.filter(h => h.teamShort === club.short).length * 0.02); // afinidad: poco peso
  const ask = roundMoney(marketSalary(p, w) * moraleFactor * prestigeFactor * (1 - loyalty));
  if (payroll(w, clubId) - p.contract.salary + salary > club.salaryBudget) {
    return { ok: false, message: 'La renovación no cabe en el presupuesto salarial.' };
  }
  if (salary < ask * 0.95) return { ok: false, message: `${p.name} pide unos ${fmtMoney(ask)} por temporada para renovar.` };
  p.contract = { salary: roundMoney(salary), years: Math.max(2, Math.min(5, Math.round(years)) + 1) };
  p.morale = Math.min(100, p.morale + 5);
  addNews(w, 'transfer', `Renovación: ${p.name}`, `${p.name} renueva hasta ${w.season + p.contract.years}.`);
  return { ok: true, message: `${p.name} renueva por ${p.contract.years - 1} temporadas más.` };
}

export { addFinance };
