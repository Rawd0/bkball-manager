// Fin de temporada: balance de la junta, desarrollo, retiradas, contratos, ascensos y cantera.
import { rosterChanged, setTeam, setYouth } from './rosters.js';
import { makeSponsorOffers, partnersSummer, sponsorOnNewClub, sponsorSummer } from './sponsors.js';
import { closeSeason, leaveClub, seasonTicketTalk } from './finance.js';
import { febSummer, type FebClub } from './feb.js';
import { applyMove, careerEndSeason, careerOf, firedInSummer, summerTournament } from './career.js';
import { clubOptionDecisions, payTitleBonuses, resolveOption, shortlistMoved, tidyShortlist } from './contracts.js';
import { abroadOffseason } from './abroad.js';
import { overall } from '../engine/engine.js';
import { LEVEL_TO_OVERALL } from '../engine/generator.js';
import type { Position } from '../engine/types.js';
import type { ClubRecord, Objective, World } from './model.js';
import { ROSTER_MAX, type PlayerRecord } from './model.js';
import { newSeasonReset } from './dynamics.js';
import { aiMarket, aiTransfers, payScale, refillFreeAgents, settle } from './market.js';
import { logMove } from './moves.js';
import { buildSchedule, champion, standings } from './season.js';
import { setupCompetitions } from './competitions.js';
import { developAll } from './development.js';
import { boardBudgets, summerCommercial } from './economy.js';
import { aiYouth, returnLoans, youthIntake } from './youth.js';
import { refreshStaffPool } from './club.js';
import {
  addFinance, addNews, autoStarters, createClub, createPlayerRecord, emptyStats, fmtMoney, makeRng, marketSalary, payroll, rankClubs, roster, roundMoney, leagueMedian, squadLevel,
} from './world.js';

const OBJECTIVE_TEXT: Record<Objective, string> = {
  title: 'luchar por el título',
  playoffs: 'entrar en los playoffs',
  midtable: 'quedar en la zona media',
  avoidRelegation: 'evitar el descenso',
};
export const objectiveText = (o: Objective) => OBJECTIVE_TEXT[o];


/** Puesto final: campeón 1, finalista 2, semifinalistas 3–4, resto por liga regular */
function finalPositions(w: World): Map<string, number> {
  const table = standings(w).map(r => r.clubId);
  const pos = new Map<string, number>();
  table.forEach((id, i) => pos.set(id, i + 1));
  const fin = w.series.find(s => s.stage === 'F');
  if (fin?.winner) {
    pos.set(fin.winner, 0.5);
    pos.set(fin.winner === fin.highSeed ? fin.lowSeed : fin.highSeed, 1.5);
  }
  return pos;
}

function objectiveMet(o: Objective, place: number, champ: boolean, relegated: boolean): number {
  // Devuelve cambio de confianza de la junta
  switch (o) {
    case 'title': return champ ? 25 : place <= 2 ? 5 : place <= 4 ? -10 : -30;
    case 'playoffs': return champ ? 30 : place <= 4 ? 20 : place <= 8 ? 8 : place <= 10 ? -12 : -30;
    case 'midtable': return place <= 8 ? 20 : place <= 14 ? 6 : relegated ? -40 : -18;
    case 'avoidRelegation': return relegated ? -40 : place <= 12 ? 20 : 8;
  }
}

/** Se llama cuando termina la final */
export function endSeason(w: World): void {
  w.phase = 'offseason';
  const champId = champion(w)!;
  w.champions.push({ season: w.season, clubId: champId, name: w.clubs[champId].name });
  const positions = finalPositions(w);
  // Efecto de la temporada en patrocinio y afición
  for (const c of Object.values(w.clubs)) {
    const pos = positions.get(c.id) ?? 18;
    c.resultBonus = (c.resultBonus ?? 0) + (pos < 1 ? 0.12 : pos < 2 ? 0.06 : pos <= 4 ? 0.03 : pos <= 8 ? 0.01 : pos >= 15 ? -0.05 : 0);
  }
  const table = standings(w);
  w.lastTable = table.map(r => r.clubId);
  const relegated = table.slice(-2).map(r => r.clubId);
  const user = w.userClubId!;
  const uClub = w.clubs[user];
  const place = table.findIndex(r => r.clubId === user) + 1;
  const isChamp = champId === user;
  const delta = objectiveMet(uClub.objective, place, isChamp, relegated.includes(user));
  uClub.boardConfidence = Math.max(0, Math.min(100, uClub.boardConfidence + delta));
  careerEndSeason(w, { place, champ: isChamp, relegated: relegated.includes(user), confDelta: delta });
  addNews(w, 'season', `${w.clubs[champId].name}, campeón de liga ${w.season}-${(w.season + 1) % 100}`,
    isChamp ? '¡Tu equipo es campeón! La afición está entusiasmada.' : `Tu equipo terminó la liga regular en el puesto ${place}.`);
  addNews(w, 'board', 'Valoración de la junta',
    `El objetivo era ${objectiveText(uClub.objective)}. Confianza de la junta: ${uClub.boardConfidence}/100.` +
    (relegated.includes(user) ? ' El equipo ha descendido.' : ''));
  payTitleBonuses(w, champId, 'Liga Endesa');
  clubOptionDecisions(w);
  const expiring = roster(w, user).filter(p => p.contract && p.contract.years <= 1 && !(p.contract.option && p.contract.option !== 'none'));
  if (expiring.length) {
    addNews(w, 'transfer', 'Contratos que terminan',
      `Terminan contrato: ${expiring.map(p => p.name).join(', ')}. Renueva desde la ficha de cada jugador antes de pulsar Continuar o se irán libres.`);
  }
  // Prestigio
  for (const c of Object.values(w.clubs)) {
    const p = positions.get(c.id) ?? 18;
    const score = Math.max(5, 98 - (p - 0.5) * 5);
    c.prestige = Math.round(c.prestige * 0.75 + score * 0.25);
  }
}

/** Verano: dos meses de evolución (entrenamiento de pretemporada) y un año más para todos */
function develop(w: World) {
  developAll(w, 2);
  for (const p of Object.values(w.players)) {
    p.age++;
    p.ovrSeasonStart = overall(p);
    p.attrsSeasonStart = { ...p.attrs };
  }
  if (w.knowledge) for (const id of Object.keys(w.knowledge)) w.knowledge[id] = Math.round(w.knowledge[id] * 0.75);
}

function archiveStats(w: World) {
  for (const p of Object.values(w.players)) {
    if (p.stats.gp > 0) {
      const s = p.stats;
      const r1 = (v: number) => Math.round((v / s.gp) * 10) / 10;
      const pct = (m: number, a: number) => (a ? Math.round((1000 * m) / a) / 10 : null);
      p.history.push({ season: w.season, teamShort: p.teamId ? w.clubs[p.teamId]?.short ?? '-' : '-', gp: s.gp, min: r1(s.min), pts: r1(s.pts), reb: r1(s.reb), ast: r1(s.ast), pir: r1(s.pir),
        fg2: pct(s.fg2m, s.fg2a), fg3: pct(s.fg3m, s.fg3a), ft: pct(s.ftm, s.fta) });
    }
    p.stats = emptyStats();
  }
}

/**
 * Probabilidad de retirarse este verano. Sube con la edad desde los 34; quien aún juega mucho aguanta más y quien no tiene
 * equipo lo deja antes. Con esto la liga conserva cerca de un 10 % de jugadores de 34 años o más, como la real.
 */
export function retireChance(w: World, p: PlayerRecord, median = leagueMedian(w)): number {
  if (p.age < 34) return p.teamId === null && !p.abroad && p.age >= 31 && overall(p) < median - 18 ? 0.4 : 0;
  const base = p.age >= 41 ? 0.85 : [0.1, 0.18, 0.28, 0.42, 0.55, 0.68, 0.8][p.age - 34];
  const last = p.history.at(-1), minutes = last?.season === w.season ? last.min ?? 0 : 0;
  return Math.min(0.95, base * (minutes >= 18 ? 0.6 : 1) + (p.teamId === null && !p.abroad ? 0.25 : 0));
}

function retirements(w: World) {
  const rng = makeRng(w), median = leagueMedian(w);
  for (const p of Object.values(w.players)) {
    if (rng.chance(retireChance(w, p, median))) {
      if (p.teamId === w.userClubId) addNews(w, 'info', `${p.name} se retira`, `A los ${p.age} años, ${p.name} pone fin a su carrera.`);
      delete w.players[p.id]; rosterChanged();
    }
  }
}

function contracts(w: World) {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    if (!p.contract || !p.teamId) continue;
    p.contract.years--;
    if (p.contract.years > 0) continue;
    // Contratos de formación: se renuevan solos mientras siguen en la cantera
    if (p.youth && p.age <= 20) { p.contract = { salary: 15_000, years: 2 }; continue; }
    // Contratos «+1»: opción de club o de jugador
    if (resolveOption(w, p)) continue;
    const club = w.clubs[p.teamId];
    if (club && club.id !== w.userClubId) {
      // La IA renueva a los jugadores por encima de la media de su plantilla
      const mates = roster(w, club.id).map(x => overall(x)).sort((a, b) => b - a);
      const rank = mates.filter(v => v > overall(p)).length;
      // Los titulares casi siempre renuevan; la rotación, según. A los que cobran por encima de su nivel se les deja ir
      const fair = marketSalary(p) * payScale(w, club.id);
      const want = Math.max(fair, p.contract.salary * (rank < 5 ? 0.95 : 0.8));
      const fits = payroll(w, club.id) - p.contract.salary + want <= club.salaryBudget * 1.02;
      if (fits && p.age <= (rank < 5 ? 40 : rank < 8 ? 38 : 36) && rng.chance(rank < 3 ? 0.88 : rank < 8 ? 0.72 : rank < 11 ? 0.45 : 0.2)) {
        const years = p.age >= 34 ? 1 : p.age >= 31 ? rng.int(1, 2) : rng.int(1, 3);
        p.contract = { salary: roundMoney(want), years };
        logMove(w, p, { kind: 'renovacion', from: club.id, to: club.id, salary: p.contract.salary, years });
        continue;
      }
    }
    if (club?.id === w.userClubId) {
      addNews(w, 'transfer', `${p.name} termina contrato`, `${p.name} deja el club como agente libre.`);
      (w.knowledge ??= {})[p.id] = 100;
    }
    shortlistMoved(w, p, null);
    logMove(w, p, { kind: 'baja', from: p.teamId, to: null });
    setTeam(p, null);
    p.contract = null;
    settle(w, p);
  }
}

function promotionRelegation(w: World, floor: number): string[] {
  const table = standings(w);
  const down = table.slice(-2).map(r => r.clubId);
  const rng = makeRng(w);
  const toFeb: FebClub[] = [];
  for (const id of down) {
    const c = w.clubs[id];
    // Los jugadores con contrato se van con el club a segunda (salen del juego), salvo algunos que quedan libres
    for (const p of Object.values(w.players).filter(x => x.teamId === id)) {
      if (p.loan) continue; // los cedidos ya han vuelto a su club
      setYouth(p, false);
      if (rng.chance(0.5)) { setTeam(p, null); p.contract = null; } else delete w.players[p.id]; rosterChanged();
    }
    toFeb.push({ name: c.name, short: c.short, city: c.city, color: c.color, level: Math.min(57, Math.round(c.level - 2)) });
    delete w.clubs[id];
  }
  // Suben los dos de la Primera FEB (campeón y ganador de la Final Four). Su plantilla se monta para competir con los últimos
  // de la liga (`floor`, su media antes de que terminen los contratos), como la de los ascendidos reales
  for (const def of febSummer(w, toFeb)) {
    const club = createClub(w, rng, { ...def, level: Math.max(52, Math.min(56, def.level + 1)) }, floor + rng.range(-2.5, 2.5));
    w.clubs[club.id] = club;
  }
  return down;
}

/** Verano: patrocinio y aportación según resultados, y presupuestos de la junta para la nueva temporada */
function budgets(w: World, spent: Map<string, number>) {
  // Ningún club baja de la mitad de lo que gasta el club mediano: es la distancia que hay en la liga real entre los más modestos
  // y la mitad de la tabla
  const all = [...spent.values()].sort((a, b) => a - b), floor = (all[Math.floor(all.length / 2)] ?? 0) * 0.5;
  for (const c of Object.values(w.clubs)) {
    // En los demás clubes, lo que sobra en caja vuelve a la entidad: no se acumula sin gastarse. Va antes de calcular su
    // aportación, para no descontarlo dos veces
    const pay = spent.get(c.id) ?? payroll(w, c.id);
    const spare = c.balance - Math.max(1_500_000, pay * 0.4);
    if (c.id !== w.userClubId && spare > 0) addFinance(w, c.id, 'Aportación: devolución a la entidad', -Math.round(spare * 0.8));
    summerCommercial(w, c, c.resultBonus ?? 0, pay, floor);
    c.resultBonus = 0;
    c.fanMood = 0.5 + ((c.fanMood ?? 0.5) - 0.5) * 0.5;
    boardBudgets(w, c, 'summer');
  }
}

function setObjectives(w: World) {
  rankClubs(w).forEach((c: ClubRecord, i) => {
    c.objective = i < 2 ? 'title' : i < 8 ? 'playoffs' : i < 14 ? 'midtable' : 'avoidRelegation';
  });
}

export interface NewSeasonOutcome {
  fired: boolean;
  relegatedUser: boolean;
}

/** Pasa de la pretemporada siguiente: aplica todo el cierre y prepara el calendario */
export function startNewSeason(w: World): NewSeasonOutcome {
  const user = w.userClubId!;
  const userConfidence = w.clubs[user]?.boardConfidence ?? 0;
  closeSeason(w);
  summerTournament(w);
  archiveStats(w);
  newSeasonReset(w);
  develop(w);
  retirements(w);
  tidyShortlist(w);
  returnLoans(w);
  // Nivel de los cinco últimos, antes de que las plantillas se vacíen por los contratos que acaban
  const bottom = Object.keys(w.clubs).map(id => squadLevel(w, id)).sort((a, b) => a - b).slice(0, 5);
  const spent = new Map(Object.keys(w.clubs).map(id => [id, payroll(w, id)]));
  contracts(w);
  abroadOffseason(w);
  const down = promotionRelegation(w, bottom.reduce((s, x) => s + x, 0) / bottom.length);
  const relegatedUser = down.includes(user);
  w.season++;
  w.date = `${w.season}-08-20`;
  youthIntake(w);
  aiYouth(w);
  refreshStaffPool(w);
  refillFreeAgents(w, (pos, ovr) => createPlayerRecord(w, makeRng(w), pos, ovr - LEVEL_TO_OVERALL, null));
  sponsorSummer(w);
  partnersSummer(w);
  if (w.clubs[user]?.crisis?.until) delete w.clubs[user].crisis;
  budgets(w, spent);
  aiTransfers(w);
  aiMarket(w, 'full');
  setObjectives(w);
  for (const c of Object.values(w.clubs)) {
    c.starters = autoStarters(w, c.id);
    if (c.id !== user) c.boardConfidence = 70;
  }
  const moved = applyMove(w);
  buildSchedule(w);
  setupCompetitions(w);
  w.pursuits = [];
  w.raids = [];
  // Partidos guardados de la temporada anterior: se borran para no crecer sin límite
  w.games = {};
  const fired = !moved && (relegatedUser || userConfidence < 25);
  if (fired) {
    leaveClub(w, user);
    firedInSummer(w, user);
    w.userClubId = null;
    w.phase = 'chooseClub';
    addNews(w, 'board', 'Has sido destituido',
      (relegatedUser ? 'El descenso ha terminado con tu etapa en el club.' : 'La junta ha perdido la confianza en ti.') +
      ` Te llaman ${careerOf(w).jobOffers.map(id => w.clubs[id].name).join(', ')}: elige tu nuevo banquillo.`, { important: true });
  } else {
    w.phase = 'preseason';
    const c = w.clubs[w.userClubId!];
    seasonTicketTalk(w);
    if (moved) sponsorOnNewClub(w); else if (!c.sponsor) makeSponsorOffers(w); else w.sponsorOffers = [];
    addNews(w, 'board', `Temporada ${w.season}-${(w.season + 1) % 100}: objetivos de la junta`,
      `Objetivo: ${objectiveText(c.objective)}. Masa salarial permitida: ${fmtMoney(c.salaryBudget)} (ahora ${fmtMoney(payroll(w, w.userClubId!))}). Presupuesto de fichajes: ${fmtMoney(c.transferBudget)}.`);
  }
  if (down.length) {
    addNews(w, 'season', 'Ascensos y descensos', `Descienden a la Primera FEB: ${down.map(id => id.toUpperCase()).join(', ')}. Suben: ${(w.feb?.past[0]?.promoted ?? []).join(' y ') || 'dos clubes de la Primera FEB'}.`);
  }
  return { fired, relegatedUser };
}
