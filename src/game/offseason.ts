// Fin de temporada: balance de la junta, desarrollo, retiradas, contratos, ascensos y cantera.
import { rosterChanged, setTeam, setYouth } from './rosters.js';
import { makeSponsorOffers, partnersSummer, sponsorOnNewClub, sponsorSummer } from './sponsors.js';
import { closeSeason, leaveClub, seasonTicketTalk } from './finance.js';
import { inSpain } from './countries.js';
import { activeLeagues, defOf, goalText, hasLeague, leagueClubs, leagueIdOf, leagueIds, leagueOf, LEAGUES, type LeagueId, mainLeague, prestigeAt, theDivision } from './leagues.js';
import { installDivisions, promotionRelegation } from './divisions.js';
import { closeQuickFeb } from './feb.js';
import { applyMove, careerEndSeason, careerOf, firedInSummer, summerTournament } from './career.js';
import { futureOf, joinFutures, relegationBreak } from './futures.js';
import { loanPurchases } from './loans.js';
import { clubOptionDecisions, payTitleBonuses, resolveOption, shortlistMoved, tidyShortlist } from './contracts.js';
import { abroadOffseason, completeWorld } from './abroad.js';
import { overall } from '../engine/engine.js';
import { LEVEL_TO_OVERALL } from '../engine/generator.js';
import type { Objective, World } from './model.js';
import type { PlayerRecord } from './model.js';
import { newSeasonReset } from './dynamics.js';
import { aiMarket, aiTransfers, payScale, refillFreeAgents, settle } from './market.js';
import { localsTight, logMove } from './moves.js';
import { buildSchedule, champion, playoffWinner, standings } from './season.js';
import { clubInfo, setupCompetitions } from './competitions.js';
import { reviewProjections } from './projection.js';
import { developAll } from './development.js';
import { boardBudgets, summerCommercial } from './economy.js';
import { aiYouth, returnLoans, youthIntake } from './youth.js';
import { refreshStaffPool } from './club.js';
import { agingOut, archiveFilial, setupLigaU, U22_MAX } from './filial.js';
import { closeEurope } from './euroleague.js';
import { clubNameOf } from './jobs.js';
import { abroadLeagueIds } from './abroadLeagues.js';
import { coachesSummer } from './coaches.js';
import { plannerSummer } from './planner.js';
import { renewBias } from './project.js';
import { initPreseason } from './preseason.js';
import { countMissed, healDays } from './injuries.js';
import { lineIn } from './lines.js';
import { closeForeignLeagues } from './otherLeagues.js';
import { arrivalGuide, destinationOf, relocate } from './relocate.js';
import { knowOwn } from './scouting.js';
import { newcomers } from './talent.js';
import { summerLineups } from './lineups.js';
import {
  addFinance, addNews, autoStarters, createPlayerRecord, emptyStats, fmtMoney, makeRng, marketSalary, payroll, roster, roundMoney, leagueMedian, setObjectives, squadLevel,
} from './world.js';

/** Puesto final: campeón 1, finalista 2, semifinalistas 3–4, resto por liga regular */
function finalPositions(w: World, league: LeagueId): Map<string, number> {
  const table = standings(w, league).map(r => r.clubId);
  const pos = new Map<string, number>();
  table.forEach((id, i) => pos.set(id, i + 1));
  if (LEAGUES[league].up) return pos;
  const fin = w.series.find(s => s.stage === 'F' && (s.league ?? 'acb') === league);
  if (fin?.winner) {
    pos.set(fin.winner, 0.5);
    pos.set(fin.winner === fin.highSeed ? fin.lowSeed : fin.highSeed, 1.5);
  }
  return pos;
}

interface Verdict { place: number; champ: boolean; relegated: boolean; promoted: boolean; league: LeagueId }
/** Cambio de confianza de la junta según el objetivo y lo conseguido */
function objectiveMet(o: Objective, v: Verdict): number {
  const { place, champ, relegated, promoted } = v, mid = LEAGUES[v.league].goals[2];
  if (LEAGUES[v.league].up) {
    // Primera FEB: lo que se mira es el ascenso
    if (promoted) return o === 'title' ? 28 : 34;
    switch (o) {
      case 'title': return place <= 4 ? -8 : place <= 9 ? -16 : -30;
      case 'playoffs': return place <= 5 ? 16 : place <= 9 ? 8 : place <= 11 ? -10 : -28;
      case 'midtable': return place <= 9 ? 18 : place <= 14 ? 6 : relegated ? -40 : -16;
      case 'avoidRelegation': return relegated ? -40 : place <= 11 ? 20 : 8;
    }
  }
  switch (o) {
    case 'title': return champ ? 25 : place <= 2 ? 5 : place <= 4 ? -10 : -30;
    case 'playoffs': return champ ? 30 : place <= 4 ? 20 : place <= 8 ? 8 : place <= 10 ? -12 : -30;
    case 'midtable': return place <= 8 ? 20 : place <= mid ? 6 : relegated ? -34 : -18;
    case 'avoidRelegation': return relegated ? -26 : place <= mid - 2 ? 20 : 8;
  }
}

/** Los que bajan según la clasificación. Donde el penúltimo se juega la plaza, solo es seguro el último */
const goingDown = (league: LeagueId, table: string[]): string[] => {
  const def = LEAGUES[league];
  return def.down ? table.slice(-def.down).filter(id => !def.playout || id === table.at(-1)) : [];
};

/** Se llama cuando terminan todas las ligas */
export function endSeason(w: World): void {
  w.phase = 'offseason';
  const user = w.userClubId!, mine = leagueIdOf(w, user);
  const outcome = new Map<LeagueId, { champ: string; up: string[]; down: string[]; table: string[] }>();
  w.lastTables = {};
  for (const league of activeLeagues(w)) {
    const def = LEAGUES[league], table = standings(w, league).map(r => r.clubId), champ = champion(w, league) ?? table[0];
    w.champions.push({ season: w.season, clubId: champ, name: w.clubs[champ].name, ...(league === 'acb' ? {} : { league }) });
    const second = playoffWinner(w, league);
    outcome.set(league, { champ, table, up: def.up ? [table[0], second && second !== table[0] ? second : table[1]] : [], down: goingDown(league, table) });
    w.lastTables[league] = table;
    if (def.tier === 1) w.lastTable = table;
    // Efecto de la temporada en patrocinio, afición y prestigio
    const positions = finalPositions(w, league);
    for (const c of leagueClubs(w, league)) {
      const pos = positions.get(c.id) ?? table.length;
      const bonus = def.tier === 1 ? (pos < 1 ? 0.12 : pos < 2 ? 0.06 : pos <= 4 ? 0.03 : pos <= 8 ? 0.01 : pos > table.length - 4 ? -0.05 : 0)
        : pos <= 2 ? 0.07 : pos <= 5 ? 0.04 : pos <= 9 ? 0.015 : pos >= 15 ? -0.04 : 0;
      c.resultBonus = (c.resultBonus ?? 0) + bonus;
      c.prestige = Math.round(c.prestige * 0.75 + prestigeAt(league, pos, table.length) * 0.25);
    }
  }
  const o = outcome.get(mine)!, uClub = w.clubs[user], def = LEAGUES[mine];
  const place = o.table.indexOf(user) + 1;
  const verdict: Verdict = { place, champ: o.champ === user, relegated: o.down.includes(user), promoted: o.up.includes(user), league: mine };
  const delta = objectiveMet(uClub.objective, verdict);
  uClub.boardConfidence = Math.max(0, Math.min(100, uClub.boardConfidence + delta));
  closeForeignLeagues(w);
  closeEurope(w, new Set(goingDown(mainLeague(w), w.lastTable ?? [])));
  careerEndSeason(w, { ...verdict, confDelta: delta });
  const years = `${w.season}-${(w.season + 1) % 100}`;
  for (const [league, r] of outcome) {
    const d = LEAGUES[league];
    if (league === mine) addNews(w, 'season', `${w.clubs[r.champ].name}, campeón de ${d.the} ${years}`,
      verdict.champ ? '¡Tu equipo es campeón! La afición está entusiasmada.' : verdict.promoted ? 'Tu equipo asciende como ganador de los playoffs.' : `Tu equipo terminó la liga regular en el puesto ${place}.`);
    else if (d.tier === 1) addNews(w, 'info', `${w.clubs[r.champ].name}, campeón de ${d.the} ${years}`, `Bajan ${r.down.map(id => w.clubs[id].name).join(' y ')}.`, { links: [{ label: `Ver ${d.the}`, to: `clasificacion?liga=${league}` }] });
  }
  addNews(w, 'board', 'Valoración de la junta',
    `El objetivo era ${goalText(uClub)}. Confianza de la junta: ${uClub.boardConfidence}/100.` +
    (verdict.relegated ? ' El equipo ha descendido.' : verdict.promoted ? ' El equipo ha ascendido.' : ''));
  agingOut(w);
  payTitleBonuses(w, o.champ, def.name);
  if (verdict.promoted && !verdict.champ) payTitleBonuses(w, user, 'promoción a la primera división');
  clubOptionDecisions(w);
  loanPurchases(w);
  const expiring = roster(w, user).filter(p => p.contract && p.contract.years <= 1 && !p.loan && !futureOf(w, p.id) && !(p.contract.option && p.contract.option !== 'none'));
  if (expiring.length) {
    addNews(w, 'transfer', 'Contratos que terminan',
      `Terminan contrato: ${expiring.map(p => p.name).join(', ')}. Renueva desde la ficha de cada jugador antes de pulsar Continuar o se irán libres.`);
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
  knowOwn(w);
}

/** El historial de cada uno: una fila por liga en la que ha jugado (las de otros países, primero) */
function archiveStats(w: World) {
  const r1 = (v: number) => Math.round(v * 10) / 10, pct = (m: number, a: number) => (a ? Math.round((1000 * m) / a) / 10 : null);
  const abroad = abroadLeagueIds(w);
  for (const p of Object.values(w.players)) {
    const push = (s: PlayerRecord['stats'], team: string, league: LeagueId, at?: string) => p.history.push({ season: w.season, teamShort: team, ...(at ? { at } : {}), ...(league === 'acb' ? {} : { league }),
      gp: s.gp, min: r1(s.min / s.gp), pts: r1(s.pts / s.gp), reb: r1(s.reb / s.gp), ast: r1(s.ast / s.gp), pir: r1(s.pir / s.gp), fg2: pct(s.fg2m, s.fg2a), fg3: pct(s.fg3m, s.fg3a), ft: pct(s.ftm, s.fta) });
    for (const id of abroad) { const l = lineIn(p, id); if (l) push(l, clubInfo(w, l.team).short, id, l.team); }
    if (p.stats.gp > 0) {
      // Quien se fue a mitad de temporada ya no tiene club aquí: el último con el que jugó
      const at = p.teamId && w.clubs[p.teamId] ? p.teamId : activeLeagues(w).map(id => lineIn(p, id)?.team).find(x => x && w.clubs[x]);
      push(p.stats, at ? w.clubs[at].short : '-', at ? leagueIdOf(w, at) : 'acb', at);
    }
    // Una lesión que sigue en verano: los partidos que se ha perdido se cuentan antes de que cambie el calendario
    if (p.injury) countMissed(w, p);
    // Minutos de todo el curso: cuántos se arrastran al verano siguiente (dynamics.ts)
    p.fatigue = Math.min(22, Object.values(p.lines ?? {}).reduce((s, l) => s + l.min, 0) / 110);
    p.stats = emptyStats();
    delete p.lines;
  }
  delete w.linesFrom;
}

/**
 * Probabilidad de retirarse este verano. Sube con la edad desde los 34; quien aún juega mucho aguanta más y quien no tiene
 * equipo lo deja antes. Con esto la liga conserva cerca de un 10 % de jugadores de 34 años o más, como la real.
 */
export function retireChance(w: World, p: PlayerRecord, median = leagueMedian(w, activeLeagues(w).at(-1) ?? 'acb')): number {
  if (p.age < 34) return p.teamId === null && !p.abroad && p.age >= 31 && overall(p) < median - (activeLeagues(w).length > 1 ? 10 : 18) ? 0.4 : 0;
  const base = p.age >= 41 ? 0.85 : [0.1, 0.18, 0.28, 0.42, 0.55, 0.68, 0.8][p.age - 34];
  const last = p.history.at(-1), minutes = !p.abroad && last?.season === w.season ? last.min ?? 0 : 0;
  return Math.min(0.95, base * (minutes >= 18 ? 0.6 : 1) + (p.teamId === null && !p.abroad ? 0.25 : 0));
}

function retirements(w: World) {
  const rng = makeRng(w), median = leagueMedian(w, activeLeagues(w).at(-1) ?? 'acb');
  for (const p of Object.values(w.players)) {
    if (rng.chance(retireChance(w, p, median))) {
      if (p.teamId === w.userClubId) addNews(w, 'info', `${p.name} se retira`, `A los ${p.age} años, ${p.name} pone fin a su carrera.`);
      delete w.players[p.id]; rosterChanged();
    }
  }
}

/** `leaving`: el usuario se va de su club, que renueva como los demás */
function contracts(w: World, leaving: boolean) {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    if (!p.contract || !p.teamId || futureOf(w, p.id)) continue;
    p.contract.years--;
    // Contratos de formación: se renuevan solos mientras tienen edad de filial; al pasarla, se acaban (los de los demás clubes, en aiYouth)
    if (p.youth && (p.age <= U22_MAX || p.teamId !== w.userClubId)) { if (p.contract.years < 1) p.contract = { salary: 15_000, years: 2 }; continue; }
    if (p.contract.years > 0 && !p.youth) continue;
    // Contratos «+1»: opción de club o de jugador
    if (resolveOption(w, p)) continue;
    const club = w.clubs[p.teamId];
    if (club && !p.youth && (leaving || club.id !== w.userClubId)) {
      // La IA renueva a los jugadores por encima de la media de su plantilla
      const mates = roster(w, club.id).map(x => overall(x)).sort((a, b) => b - a);
      const rank = mates.filter(v => v > overall(p)).length;
      // Los titulares casi siempre renuevan; la rotación, según. A los que cobran por encima de su nivel se les deja ir
      const fair = marketSalary(p, w) * payScale(w, club.id);
      const want = Math.max(fair, p.contract.salary * (rank < 5 ? 0.95 : 0.8));
      const fits = payroll(w, club.id) - p.contract.salary + want <= club.salaryBudget * 1.02;
      // Los de formación (o nacionales) son el cupo: con los justos, se les renueva casi siempre
      const local = p.homegrown && localsTight(w, club.id) ? 0.85 : 0;
      if (fits && p.age <= (rank < 5 ? 40 : rank < 8 ? 38 : 36) && rng.chance(Math.max(local, (rank < 3 ? 0.88 : rank < 8 ? 0.72 : rank < 11 ? 0.45 : 0.2) + renewBias(w, club, p)))) {
        const years = p.age >= 34 ? 1 : p.age >= 31 ? rng.int(1, 2) : rng.int(1, 3);
        p.contract = { salary: roundMoney(want), years };
        logMove(w, p, { kind: 'renovacion', from: club.id, to: club.id, salary: p.contract.salary, years });
        continue;
      }
    }
    if (club?.id === w.userClubId) {
      if (!leaving) addNews(w, 'transfer', p.youth ? `${p.name} deja el filial` : `${p.name} termina contrato`, `${p.name} ${p.youth ? 'cumple la edad y' : ''} deja el club como agente libre.`.replace('  ', ' '));
      (w.knowledge ??= {})[p.id] = 100;
    }
    shortlistMoved(w, p, null);
    logMove(w, p, { kind: 'baja', from: p.teamId, to: null });
    if (p.youth) setYouth(p, false);
    setTeam(p, null);
    p.contract = null;
    settle(w, p);
  }
}

/** Verano: patrocinio y aportación según resultados, y presupuestos de la junta para la nueva temporada */
function budgets(w: World, spent: Map<string, number>, moved: Set<string>) {
  // Ningún club baja de la mitad de lo que gasta el club mediano de su liga: es la distancia que hay en la realidad entre los más
  // modestos y la mitad de la tabla
  const floors = Object.fromEntries(activeLeagues(w).map(id => {
    const all = leagueIds(w, id).filter(x => !moved.has(x)).map(x => spent.get(x) ?? payroll(w, x)).sort((a, b) => a - b);
    return [id, (all[Math.floor(all.length / 2)] ?? 0) * 0.5];
  })) as Record<LeagueId, number>;
  for (const c of Object.values(w.clubs)) {
    // Los que acaban de cambiar de división ya tienen sus cuentas nuevas (divisions.ts)
    if (moved.has(c.id)) { c.resultBonus = 0; continue; }
    const floor = floors[leagueOf(c)];
    // En los demás clubes, lo que sobra en caja vuelve a la entidad: no se acumula sin gastarse. Va antes de calcular su
    // aportación, para no descontarlo dos veces
    const pay = spent.get(c.id) ?? payroll(w, c.id);
    const spare = c.balance - Math.max(defOf(c).tier === 1 ? 1_500_000 : 400_000, pay * 0.4);
    if (c.id !== w.userClubId && spare > 0) addFinance(w, c.id, 'Aportación: devolución a la entidad', -Math.round(spare * 0.8));
    summerCommercial(w, c, c.resultBonus ?? 0, pay, floor);
    c.resultBonus = 0;
    c.fanMood = 0.5 + ((c.fanMood ?? 0.5) - 0.5) * 0.5;
    boardBudgets(w, c, 'summer');
  }
}

export interface NewSeasonOutcome {
  fired: boolean;
  relegatedUser: boolean;
}

/** Pasa de la pretemporada siguiente: aplica todo el cierre y prepara el calendario */
export function startNewSeason(w: World): NewSeasonOutcome {
  const user = w.userClubId!, to = careerOf(w).moveTo, abroad = to ? destinationOf(w, to) : null;
  const userConfidence = w.clubs[user]?.boardConfidence ?? 0, leaving = !!to || userConfidence < 25;
  // Partidas que ya estaban en verano cuando llegó la Euroliga de 24 equipos: el reparto de plazas se hace ahora
  closeEurope(w, new Set(goingDown(mainLeague(w), w.lastTable ?? [])));
  closeSeason(w);
  summerTournament(w);
  reviewProjections(w, 'verano');
  archiveStats(w);
  archiveFilial(w);
  newSeasonReset(w);
  develop(w);
  retirements(w);
  tidyShortlist(w);
  returnLoans(w);
  // Nivel de los cinco últimos de la primera división, antes de que las plantillas se vacíen por los contratos que acaban
  const bottom = leagueIds(w, activeLeagues(w)[0]).map(id => squadLevel(w, id)).sort((a, b) => a - b).slice(0, 5);
  const spent = new Map(Object.keys(w.clubs).map(id => [id, payroll(w, id)]));
  contracts(w, leaving);
  const joining = new Set((w.futures ?? []).filter(f => f.clubId === user).map(f => f.playerId));
  joinFutures(w);
  completeWorld(w);
  abroadOffseason(w);
  const floor = bottom.reduce((s, x) => s + x, 0) / bottom.length;
  // Partidas de antes de la 0.30: suben los de la Primera FEB rápida y, desde ahora, la división se juega entera
  if (!hasLeague(w, 'feb') && w.feb) legacySummer(w);
  const { down, up } = promotionRelegation(w, floor);
  // Sin club solo se queda quien baja a una división que no se juega
  const relegatedUser = !w.clubs[user], below = [...activeLeagues(w)].reverse().map(id => LEAGUES[id].below).find(x => x);
  // El verano también cuenta para recuperarse
  healDays(w, Math.max(0, Math.round((Date.parse(`${w.season + 1}-08-20`) - Date.parse(w.date)) / 864e5)));
  w.season++;
  w.date = `${w.season}-08-20`;
  if (!relegatedUser) relegationBreak(w, joining);
  // El club que dejas pasa el verano en manos de otro: canteranos, patrocinios, sueldos y fichajes, como los demás
  if (leaving) w.userClubId = null;
  youthIntake(w);
  aiYouth(w);
  refreshStaffPool(w);
  refillFreeAgents(w, (pos, ovr) => createPlayerRecord(w, makeRng(w), pos, ovr - LEVEL_TO_OVERALL, null));
  newcomers(w);
  sponsorSummer(w);
  partnersSummer(w);
  if (w.clubs[user]?.crisis?.until) delete w.clubs[user].crisis;
  budgets(w, spent, new Set([...down, ...up]));
  aiTransfers(w);
  aiMarket(w, 'full');
  setObjectives(w);
  for (const c of Object.values(w.clubs)) {
    c.starters = autoStarters(w, c.id);
    if (c.id !== user) c.boardConfidence = 70;
  }
  if (w.clubs[user]) summerLineups(w, w.clubs[user]);
  w.userClubId = user;
  // Si has firmado por un club de otro país, la partida se muda antes de hacer el calendario
  if (abroad) relocate(w, abroad);
  const moved = applyMove(w), fired = !moved && (relegatedUser || userConfidence < 25);
  if (fired) w.userClubId = null;
  buildSchedule(w);
  setupCompetitions(w);
  setupLigaU(w);
  plannerSummer(w);
  w.pursuits = [];
  w.raids = [];
  w.courtships = []; w.suitors = []; w.loanTalks = {};
  // Partidos guardados de la temporada anterior: se borran para no crecer sin límite
  w.games = {};
  if (fired) {
    leaveClub(w, user);
    firedInSummer(w, user);
    w.phase = 'chooseClub';
    addNews(w, 'board', 'Has sido destituido',
      (relegatedUser ? `El descenso a ${below ? theDivision(below) : 'la división inferior'} ha terminado con tu etapa en el club.` : down.includes(user) ? 'El descenso te ha costado el puesto.' : 'La junta ha perdido la confianza en ti.') +
      ` Te llaman ${careerOf(w).jobOffers.map(id => clubNameOf(w, id)).join(', ')}: elige tu nuevo banquillo.`, { important: true });
  } else {
    w.phase = 'preseason';
    initPreseason(w);
    const c = w.clubs[w.userClubId!];
    seasonTicketTalk(w);
    if (moved) sponsorOnNewClub(w); else if (!c.sponsor) makeSponsorOffers(w); else w.sponsorOffers = [];
    addNews(w, 'board', `Temporada ${w.season}-${(w.season + 1) % 100}: objetivos de la junta`,
      `Objetivo: ${goalText(c)}. Masa salarial permitida: ${fmtMoney(c.salaryBudget)} (ahora ${fmtMoney(payroll(w, w.userClubId!))}). Presupuesto de fichajes: ${fmtMoney(c.transferBudget)}.`);
  }
  if (abroad) arrivalGuide(w);
  coachesSummer(w);
  careerOf(w).openings = [];
  const log = abroad ? undefined : w.promotions?.find(x => x.season === w.season - 1);
  const l = (x: { name: string }[]) => x.map(y => y.name).join(' y ').replace(/ y (?=.* y )/g, ', ');
  if (log && !inSpain(w)) {
    const def = LEAGUES[mainLeague(w)], many = (n: number, one: string, more: string) => (n === 1 ? one : more);
    if (log.up.length) addNews(w, 'season', 'Ascensos y descensos', `${many(log.up.length, 'Sube', 'Suben')} a ${def.the} ${l(log.up)}; ${many(log.down.length, 'baja', 'bajan')} a ${theDivision(def.below!)} ${l(log.down)}.`, { links: [{ label: 'Ver la liga', to: 'clasificacion' }] });
  } else if (log) {
    addNews(w, 'season', 'Ascensos y descensos',
      `Suben a la Liga Endesa ${l(log.up.filter(x => x.to === 'acb'))}; bajan a la Primera FEB ${l(log.down.filter(x => x.from === 'acb'))}. Desde Segunda FEB llegan ${l(log.up.filter(x => x.from === 'feb2'))}, y se van ${l(log.down.filter(x => x.from === 'feb'))}.`,
      { links: [{ label: 'Ver las ligas', to: 'clasificacion' }] });
  }
  return { fired, relegatedUser };
}

/** Último verano de la Primera FEB de resultados rápidos: suben sus dos clubes y entra la división completa */
function legacySummer(w: World): void {
  const acb = standings(w, 'acb').map(r => r.clubId), order = closeQuickFeb(w);
  installDivisions(w);
  const byShort = new Map(leagueClubs(w, 'feb').map(c => [c.short, c.id]));
  const known = order.map(s => byShort.get(s)).filter((x): x is string => !!x);
  w.lastTables = { acb, feb: [...known, ...leagueIds(w, 'feb').filter(id => !known.includes(id))] };
}
