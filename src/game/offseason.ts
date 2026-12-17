// Fin de temporada: balance de la junta, desarrollo, retiradas, contratos, ascensos y cantera.
import { overall } from '../engine/engine.js';
import type { Attributes, Position } from '../engine/types.js';
import type { ClubRecord, Objective, World } from './model.js';
import { ROSTER_MAX } from './model.js';
import { newSeasonReset } from './dynamics.js';
import { aiMarket, refillFreeAgents } from './market.js';
import { buildSchedule, champion, standings } from './season.js';
import { setupCompetitions } from './competitions.js';
import {
  addNews, autoStarters, createClub, createPlayerRecord, emptyStats, fmtMoney, makeRng, marketSalary, payroll, rankClubs, roster, roundMoney,
} from './world.js';

const OBJECTIVE_TEXT: Record<Objective, string> = {
  title: 'luchar por el título',
  playoffs: 'entrar en los playoffs',
  midtable: 'quedar en la zona media',
  avoidRelegation: 'evitar el descenso',
};
export const objectiveText = (o: Objective) => OBJECTIVE_TEXT[o];

const PHYSICAL: (keyof Attributes)[] = ['speed', 'jumping', 'stamina'];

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
  const table = standings(w);
  w.lastTable = table.map(r => r.clubId);
  const relegated = table.slice(-2).map(r => r.clubId);
  const user = w.userClubId!;
  const uClub = w.clubs[user];
  const place = table.findIndex(r => r.clubId === user) + 1;
  const isChamp = champId === user;
  const delta = objectiveMet(uClub.objective, place, isChamp, relegated.includes(user));
  uClub.boardConfidence = Math.max(0, Math.min(100, uClub.boardConfidence + delta));
  addNews(w, 'season', `${w.clubs[champId].name}, campeón de liga ${w.season}-${(w.season + 1) % 100}`,
    isChamp ? '¡Tu equipo es campeón! La afición está entusiasmada.' : `Tu equipo terminó la liga regular en el puesto ${place}.`);
  addNews(w, 'board', 'Valoración de la junta',
    `El objetivo era ${objectiveText(uClub.objective)}. Confianza de la junta: ${uClub.boardConfidence}/100.` +
    (relegated.includes(user) ? ' El equipo ha descendido.' : ''));
  const expiring = roster(w, user).filter(p => p.contract && p.contract.years <= 1);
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

function develop(w: World) {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    const ovr = overall(p);
    const minutesShare = Math.min(1, p.stats.min / 600); // ~20 min × 30 partidos = plena progresión
    let d: number;
    if (p.age <= 21) d = rng.range(2.5, 7) * (0.6 + 0.4 * minutesShare);
    else if (p.age <= 24) d = rng.range(0.5, 4) * (0.7 + 0.3 * minutesShare);
    else if (p.age <= 28) d = rng.range(-0.5, 1.5);
    else if (p.age <= 31) d = rng.range(-1.8, 0.4);
    else d = rng.range(-4, -1);
    if (d > 0) d = Math.min(d, Math.max(0, p.potential - ovr));
    for (const k of Object.keys(p.attrs) as (keyof Attributes)[]) {
      let v = p.attrs[k] + d * rng.range(0.5, 1.5);
      if (PHYSICAL.includes(k) && p.age >= 30) v -= rng.range(0.3, 2);
      p.attrs[k] = Math.max(1, Math.min(99, Math.round(v)));
    }
    p.age++;
  }
}

function archiveStats(w: World) {
  for (const p of Object.values(w.players)) {
    if (p.stats.gp > 0) {
      const s = p.stats;
      const r1 = (v: number) => Math.round((v / s.gp) * 10) / 10;
      p.history.push({ season: w.season, teamShort: p.teamId ? w.clubs[p.teamId]?.short ?? '-' : '-', gp: s.gp, pts: r1(s.pts), reb: r1(s.reb), ast: r1(s.ast), pir: r1(s.pir) });
    }
    p.stats = emptyStats();
  }
}

function retirements(w: World) {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    const ovr = overall(p);
    const chance = p.age >= 37 ? 0.9 : p.age >= 34 ? 0.25 + (p.age - 34) * 0.2 : p.teamId === null && p.age >= 31 && ovr < 50 ? 0.4 : 0;
    if (rng.chance(chance)) {
      if (p.teamId === w.userClubId) addNews(w, 'info', `${p.name} se retira`, `A los ${p.age} años, ${p.name} pone fin a su carrera.`);
      delete w.players[p.id];
    }
  }
}

function contracts(w: World) {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    if (!p.contract || !p.teamId) continue;
    p.contract.years--;
    if (p.contract.years > 0) continue;
    const club = w.clubs[p.teamId];
    if (club && club.id !== w.userClubId) {
      // La IA renueva a los jugadores por encima de la media de su plantilla
      const median = roster(w, club.id).map(x => overall(x)).sort((a, b) => a - b)[Math.floor(roster(w, club.id).length / 2)] ?? 0;
      if (overall(p) >= median && p.age <= 32 && rng.chance(0.7)) {
        p.contract = { salary: marketSalary(p), years: rng.int(1, 3) };
        continue;
      }
    }
    if (club?.id === w.userClubId) addNews(w, 'transfer', `${p.name} termina contrato`, `${p.name} deja el club como agente libre.`);
    p.teamId = null;
    p.contract = null;
  }
}

function promotionRelegation(w: World): string[] {
  const table = standings(w);
  const down = table.slice(-2).map(r => r.clubId);
  const rng = makeRng(w);
  for (const id of down) {
    const c = w.clubs[id];
    // Los jugadores con contrato se van con el club a segunda (salen del juego), salvo algunos que quedan libres
    for (const p of roster(w, id)) {
      if (rng.chance(0.5)) { p.teamId = null; p.contract = null; } else delete w.players[p.id];
    }
    w.secondDivision.push({ name: c.name, short: c.short, city: c.city, color: c.color });
    delete w.clubs[id];
  }
  for (let i = 0; i < 2; i++) {
    const idx = rng.int(0, w.secondDivision.length - 1);
    const def = w.secondDivision.splice(idx, 1)[0];
    const club = createClub(w, rng, { ...def, level: rng.range(51, 54) });
    w.clubs[club.id] = club;
  }
  return down;
}

function youthIntake(w: World) {
  const rng = makeRng(w);
  for (const c of Object.values(w.clubs)) {
    for (let i = 0; i < 2; i++) {
      const pos = rng.int(1, 5) as Position;
      const p = createPlayerRecord(w, rng, pos, rng.range(36, 46), c.id, [17, 18]);
      p.nationality = 'ESP';
      p.homegrown = true;
      p.potential = Math.min(90, overall(p) + Math.round(rng.range(10, 30) * (0.6 + c.prestige / 200)));
      p.contract = { salary: 30_000, years: 3 };
      if (roster(w, c.id).length >= ROSTER_MAX) { p.teamId = null; p.contract = null; }
      w.players[p.id] = p;
      if (c.id === w.userClubId && p.teamId) {
        addNews(w, 'info', `Sube de la cantera: ${p.name}`, `${p.name} (${p.age} años) se incorpora al primer equipo con contrato de formación.`);
      }
    }
  }
}

function budgets(w: World) {
  for (const c of Object.values(w.clubs)) {
    const pay = payroll(w, c.id);
    const factor = 0.85 + c.prestige / 250; // prestigio alto → más presupuesto
    let budget = Math.max(pay * 0.95, (c.sponsorIncome + c.tvIncome + c.fanBase * c.ticketPrice * 17 * 0.8) * factor * 0.75);
    if (c.balance < 0) budget *= 0.9;
    c.salaryBudget = roundMoney(budget);
    c.sponsorIncome = roundMoney(c.sponsorIncome * (0.9 + c.prestige / 500));
    c.fanBase = Math.round(c.fanBase * (0.95 + c.prestige / 1000));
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
  archiveStats(w);
  newSeasonReset(w);
  develop(w);
  retirements(w);
  contracts(w);
  const down = promotionRelegation(w);
  const relegatedUser = down.includes(user);
  w.season++;
  w.date = `${w.season}-08-20`;
  youthIntake(w);
  refillFreeAgents(w, (pos, level) => createPlayerRecord(w, makeRng(w), pos, level, null));
  budgets(w);
  aiMarket(w, 'full');
  setObjectives(w);
  for (const c of Object.values(w.clubs)) {
    c.starters = autoStarters(w, c.id);
    if (c.id !== user) c.boardConfidence = 70;
  }
  buildSchedule(w);
  setupCompetitions(w);
  // Partidos guardados de la temporada anterior: se borran para no crecer sin límite
  w.games = {};
  const fired = relegatedUser || userConfidence < 25;
  if (fired) {
    w.userClubId = null;
    w.phase = 'chooseClub';
    addNews(w, 'board', 'Has sido destituido',
      relegatedUser ? 'El descenso ha terminado con tu etapa en el club. Elige un nuevo equipo para seguir tu carrera.'
        : 'La junta ha perdido la confianza en ti. Elige un nuevo equipo para seguir tu carrera.');
  } else {
    w.phase = 'preseason';
    const c = w.clubs[user];
    addNews(w, 'board', `Temporada ${w.season}-${(w.season + 1) % 100}: objetivos de la junta`,
      `Objetivo: ${objectiveText(c.objective)}. Presupuesto salarial: ${fmtMoney(c.salaryBudget)}. Masa salarial actual: ${fmtMoney(payroll(w, user))}.`);
  }
  if (down.length) {
    addNews(w, 'season', 'Ascensos y descensos', `Descienden: ${down.map(id => id.toUpperCase()).join(', ')}. Suben dos clubes de segunda división.`);
  }
  return { fired, relegatedUser };
}
