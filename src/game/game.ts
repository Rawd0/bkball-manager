// Orquestación de una partida: elegir club, avanzar el tiempo, renovar contratos.
import { ROSTER_MIN, type World } from './model.js';
import { aiMarket } from './market.js';
import { endSeason, objectiveText, startNewSeason } from './offseason.js';
import { buildSchedule, champion, compOf, playNextDay } from './season.js';
import { setupCompetitions } from './competitions.js';
import { liveStep, startLiveIfNeeded } from './live.js';
import { payScouts } from './scouting.js';
import { addFinance, addNews, autoStarters, fmtMoney, marketSalary, payroll, roster, roundMoney } from './world.js';

export function chooseClub(w: World, clubId: string): void {
  if (w.phase !== 'chooseClub') throw new Error('Ya tienes club.');
  const club = w.clubs[clubId];
  if (!club) throw new Error('Club no encontrado.');
  w.userClubId = clubId;
  club.boardConfidence = 60;
  if (w.fixtures.length === 0) {
    buildSchedule(w);
    setupCompetitions(w);
  }
  w.phase = w.fixtures.some(f => f.result) ? 'regular' : 'preseason';
  addNews(w, 'board', `Bienvenido a ${club.name}`,
    `La junta espera ${objectiveText(club.objective)}. Presupuesto salarial: ${fmtMoney(club.salaryBudget)} (masa salarial actual ${fmtMoney(payroll(w, clubId))}). ` +
    'El mercado de agentes libres está abierto: revisa la plantilla y la táctica antes de empezar.');
  club.starters = autoStarters(w, clubId);
}

/** Pagos y cobros de cada jornada de liga regular para todos los clubes */
function weekly(w: World): void {
  if (w.phase !== 'regular') return;
  // Solo en las jornadas de liga (entre semana se juegan Copa y Europa)
  if (!w.fixtures.some(f => f.date === w.date && compOf(f) === 'liga' && f.phase === 'regular')) return;
  for (const c of Object.values(w.clubs)) {
    const pay = payroll(w, c.id);
    addFinance(w, c.id, 'Salarios de la plantilla (jornada)', -pay / 34);
    addFinance(w, c.id, 'Patrocinadores (jornada)', c.sponsorIncome / 34);
    addFinance(w, c.id, 'Derechos de televisión (jornada)', c.tvIncome / 34);
  }
  payScouts(w);
  const round = w.fixtures.find(f => f.date === w.date && compOf(f) === 'liga')?.round ?? 0;
  if (round % 4 === 0) aiMarket(w, 'light');
}

export interface ContinueResult {
  phase: World['phase'];
  message: string;
  userGameId?: string;
  /** Hay un partido en directo esperando al jugador */
  live?: boolean;
}

function playDay(w: World): ContinueResult {
  const r = playNextDay(w, weekly);
  if (w.phase === 'playoffs' && champion(w)) {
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
  if ((w.phase === 'preseason' || w.phase === 'regular') && w.userClubId && roster(w, w.userClubId).length < ROSTER_MIN) {
    throw new Error(`Necesitas al menos ${ROSTER_MIN} jugadores en la plantilla para continuar. Ficha agentes libres.`);
  }
  const liveNow = () => (opts.live && startLiveIfNeeded(w, weekly)
    ? { phase: w.phase, message: 'Partido en directo.', live: true } : null);
  switch (w.phase) {
    case 'chooseClub':
      throw new Error('Elige primero un club.');
    case 'preseason': {
      aiMarket(w, 'full');
      w.phase = 'regular';
      const lv = liveNow();
      if (lv) return { ...lv, message: 'Arranca la liga regular.' };
      const r = playNextDay(w, weekly);
      return { phase: w.phase, message: 'Arranca la liga regular.', userGameId: r.userGameId };
    }
    case 'regular':
    case 'playoffs': {
      if (w.live) return { phase: w.phase, message: 'Tienes un partido en directo a medias.', live: true };
      const lv = liveNow();
      if (lv) return lv;
      return playDay(w);
    }
    case 'offseason': {
      const out = startNewSeason(w);
      return { phase: w.phase, message: out.fired ? 'Has sido destituido.' : 'Nueva temporada.' };
    }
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
  const ask = roundMoney(marketSalary(p) * moraleFactor * prestigeFactor * (1 - loyalty));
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
