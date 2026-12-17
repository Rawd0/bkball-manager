// Creación de una partida nueva y utilidades comunes.
import { overall } from '../engine/engine.js';
import { defaultTactic, generatePlayer, resetNames } from '../engine/generator.js';
import { Rng } from '../engine/rng.js';
import type { Position, Team } from '../engine/types.js';
import {
  MATCHDAY_SQUAD, type ClubRecord, type Nationality, type Objective, type PlayerRecord, type SeasonStats, type World,
} from './model.js';

export const SCHEMA = 1;

// 18 clubes ficticios de la liga española (nombres inventados, ciudades reales)
const CLUBS: { name: string; short: string; city: string; color: string; level: number }[] = [
  { name: 'Real Capital Basket', short: 'RCB', city: 'Madrid', color: '#5c3c92', level: 69 },
  { name: 'Ciutat Comtal BC', short: 'CCB', city: 'Barcelona', color: '#a3194b', level: 68 },
  { name: 'Turia Basket', short: 'TUR', city: 'Valencia', color: '#f28c28', level: 66 },
  { name: 'Araba Gasteiz', short: 'ARA', city: 'Vitoria', color: '#1f4ea3', level: 64 },
  { name: 'Costa del Sol Basket', short: 'CSB', city: 'Málaga', color: '#2a8c4a', level: 64 },
  { name: 'Teide Basket', short: 'TEI', city: 'Tenerife', color: '#ffd23f', level: 62 },
  { name: 'Atlántico Gran Canaria', short: 'AGC', city: 'Las Palmas', color: '#f5c400', level: 62 },
  { name: 'Mudéjar Zaragoza', short: 'MZA', city: 'Zaragoza', color: '#d7263d', level: 59 },
  { name: 'Badalona Verd-i-Negre', short: 'BVN', city: 'Badalona', color: '#0f7a3a', level: 59 },
  { name: 'Huerta Murcia', short: 'HMU', city: 'Murcia', color: '#c0392b', level: 59 },
  { name: 'Ría de Bilbao', short: 'RBI', city: 'Bilbao', color: '#111111', level: 57 },
  { name: 'Alhambra Granada', short: 'ALH', city: 'Granada', color: '#8e1b3b', level: 56 },
  { name: 'Bages Manresa', short: 'BAG', city: 'Manresa', color: '#2b6cb0', level: 56 },
  { name: 'Ter Girona', short: 'TER', city: 'Girona', color: '#d62828', level: 55 },
  { name: 'Castilla Burgos', short: 'CAB', city: 'Burgos', color: '#6a1b9a', level: 55 },
  { name: 'Muralla Lugo', short: 'MLU', city: 'Lugo', color: '#1565c0', level: 54 },
  { name: 'Pisuerga Valladolid', short: 'PVA', city: 'Valladolid', color: '#7b1fa2', level: 53 },
  { name: 'Guadalquivir Sevilla', short: 'GSE', city: 'Sevilla', color: '#e65100', level: 53 },
];

const SECOND_DIVISION = [
  { name: 'Ebro Logroño', short: 'ELO', city: 'Logroño', color: '#b71c1c' },
  { name: 'Duero Zamora', short: 'DZA', city: 'Zamora', color: '#4a148c' },
  { name: 'Cantábrico Santander', short: 'CSA', city: 'Santander', color: '#0d47a1' },
  { name: 'Mar Menor Cartagena', short: 'MMC', city: 'Cartagena', color: '#006064' },
  { name: 'Miño Ourense', short: 'MOU', city: 'Ourense', color: '#1b5e20' },
  { name: 'Tormes Salamanca', short: 'TSA', city: 'Salamanca', color: '#bf360c' },
  { name: 'Ponent Lleida', short: 'PLL', city: 'Lleida', color: '#263238' },
  { name: 'Huelva Atlántica', short: 'HAT', city: 'Huelva', color: '#01579b' },
  { name: 'Alicante Costa Blanca', short: 'ACB2', city: 'Alicante', color: '#0277bd' },
  { name: 'Oviedo Naranco', short: 'ONA', city: 'Oviedo', color: '#1a237e' },
];

export function emptyStats(): SeasonStats {
  return { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, pir: 0 };
}

/** Salario neto anual de mercado según la valoración global (escala interna) y la edad */
export function marketSalary(p: PlayerRecord): number {
  const ovr = overall(p);
  let s = 150_000 * Math.exp((ovr - 60) * 0.14);
  s = Math.max(s, 30_000);
  if (p.age <= 21) s *= 0.7;
  if (p.age >= 33) s *= 0.8;
  return roundMoney(s);
}

export const roundMoney = (v: number) => Math.round(v / 5000) * 5000;

export function makeRng(w: World): Rng {
  w.counter++;
  return new Rng((w.seed * 7919 + w.counter * 104729) >>> 0);
}

export function nextId(w: World, prefix: string): string {
  w.counter++;
  return `${prefix}${w.counter.toString(36)}`;
}

function nationalityFor(rng: Rng): Nationality {
  const r = rng.next();
  return r < 0.45 ? 'ESP' : r < 0.72 ? 'UE' : 'EXT';
}

function potentialFor(rng: Rng, ovr: number, age: number): number {
  const extra = age <= 20 ? rng.range(6, 22) : age <= 23 ? rng.range(3, 14) : age <= 26 ? rng.range(0, 6) : rng.range(0, 2);
  return Math.min(92, Math.round(ovr + extra));
}

export function createPlayerRecord(w: World, rng: Rng, position: Position, level: number, teamId: string | null, ageRange?: [number, number]): PlayerRecord {
  const base = generatePlayer(rng, position, level);
  if (ageRange) base.age = rng.int(ageRange[0], ageRange[1]);
  const id = nextId(w, 'p');
  const nationality = nationalityFor(rng);
  const rec: PlayerRecord = {
    ...base,
    id,
    potential: 0,
    nationality,
    homegrown: nationality === 'ESP' && rng.chance(0.85),
    teamId,
    contract: null,
    morale: 70,
    stats: emptyStats(),
    history: [],
  };
  rec.potential = potentialFor(rng, overall(rec), rec.age);
  if (teamId) rec.contract = { salary: marketSalary(rec), years: rng.int(1, 3) };
  return rec;
}

function objectiveFor(rank: number): Objective {
  return rank <= 2 ? 'title' : rank <= 8 ? 'playoffs' : rank <= 14 ? 'midtable' : 'avoidRelegation';
}

export function createClub(w: World, rng: Rng, def: { name: string; short: string; city: string; color: string; level: number }): ClubRecord {
  const id = def.short.toLowerCase();
  const positions: Position[] = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 3, 4, 1];
  const roster: PlayerRecord[] = positions.map((pos, i) => {
    const tier = i < 5 ? 5 : i < 10 ? -1 : -8;
    const p = createPlayerRecord(w, rng, pos, def.level + tier + rng.normal(0, 3), id, i >= 11 ? [18, 21] : undefined);
    w.players[p.id] = p;
    return p;
  });
  const payroll = roster.reduce((s, p) => s + (p.contract?.salary ?? 0), 0);
  const prestige = Math.round(Math.max(10, Math.min(95, (def.level - 45) * 3.8)));
  const club: ClubRecord = {
    id,
    name: def.name,
    short: def.short,
    city: def.city,
    color: def.color,
    level: def.level,
    prestige,
    salaryBudget: roundMoney(payroll * 1.12),
    balance: roundMoney(payroll * 0.25),
    sponsorIncome: roundMoney(payroll * 0.55),
    tvIncome: 1_200_000,
    arenaCapacity: Math.round((5000 + (def.level - 50) * 450) / 100) * 100,
    ticketPrice: Math.round(14 + (def.level - 50) * 0.9),
    fanBase: Math.round(3000 + (def.level - 50) * 420),
    tactic: defaultTactic(),
    starters: [],
    boardConfidence: 70,
    objective: 'midtable',
  };
  club.starters = autoStarters(w, club.id);
  return club;
}

export function createWorld(seed: number, managerName: string, id: string): World {
  const w: World = {
    schema: SCHEMA,
    id,
    createdAt: new Date().toISOString(),
    managerName,
    userClubId: null,
    seed,
    counter: 0,
    season: 2026,
    date: '2026-08-20',
    phase: 'chooseClub',
    clubs: {},
    players: {},
    fixtures: [],
    series: [],
    news: [],
    finances: {},
    games: {},
    champions: [],
    secondDivision: SECOND_DIVISION.map(d => ({ ...d })),
  };
  resetNames();
  const rng = makeRng(w);
  for (const def of CLUBS) {
    const c = createClub(w, rng, { ...def, level: def.level + rng.normal(0, 0.8) });
    w.clubs[c.id] = c;
  }
  // Objetivos según la calidad de plantilla
  rankClubs(w).forEach((c, i) => { c.objective = objectiveFor(i + 1); });
  // Agentes libres
  for (let i = 0; i < 70; i++) {
    const pos = (1 + (i % 5)) as Position;
    const p = createPlayerRecord(w, rng, pos, rng.range(44, 60), null);
    w.players[p.id] = p;
  }
  return w;
}

export function roster(w: World, clubId: string): PlayerRecord[] {
  return Object.values(w.players).filter(p => p.teamId === clubId);
}

export function freeAgents(w: World): PlayerRecord[] {
  return Object.values(w.players).filter(p => p.teamId === null);
}

export function payroll(w: World, clubId: string): number {
  return roster(w, clubId).reduce((s, p) => s + (p.contract?.salary ?? 0), 0);
}

export function squadStrength(w: World, clubId: string): number {
  const ovrs = roster(w, clubId).map(p => overall(p)).sort((a, b) => b - a).slice(0, 9);
  if (!ovrs.length) return 0;
  // Los titulares pesan más que el banquillo
  const weights = [1.4, 1.4, 1.3, 1.3, 1.2, 0.9, 0.8, 0.7, 0.6];
  let s = 0, t = 0;
  ovrs.forEach((v, i) => { s += v * weights[i]; t += weights[i]; });
  return s / t;
}

export function rankClubs(w: World): ClubRecord[] {
  return Object.values(w.clubs).sort((a, b) => squadStrength(w, b.id) - squadStrength(w, a.id));
}

/** Quinteto automático: el mejor jugador disponible por posición, sin repetir */
export function autoStarters(w: World, clubId: string): string[] {
  const players = roster(w, clubId).sort((a, b) => overall(b) - overall(a));
  const chosen: string[] = [];
  for (const pos of [1, 2, 3, 4, 5] as Position[]) {
    const pick = players.find(p => !chosen.includes(p.id) && p.position === pos)
      ?? players.find(p => !chosen.includes(p.id) && Math.abs(p.position - pos) === 1)
      ?? players.find(p => !chosen.includes(p.id));
    if (pick) chosen.push(pick.id);
  }
  return chosen;
}

/** Equipo listo para el motor: titulares + los mejores hasta completar 12 */
export function matchTeam(w: World, clubId: string): Team {
  const club = w.clubs[clubId];
  const players = roster(w, clubId);
  let starters = club.starters.filter(id => players.some(p => p.id === id));
  if (starters.length < 5) starters = autoStarters(w, clubId);
  const bench = players.filter(p => !starters.includes(p.id)).sort((a, b) => overall(b) - overall(a));
  const squad = [...starters.map(id => players.find(p => p.id === id)!), ...bench].slice(0, MATCHDAY_SQUAD);
  return { id: club.id, name: club.name, short: club.short, players: squad, starters, tactic: club.tactic };
}

export function addNews(w: World, kind: World['news'][number]['kind'], title: string, body: string): void {
  w.news.unshift({ id: nextId(w, 'n'), date: w.date, title, body, kind, read: false });
  if (w.news.length > 200) w.news.length = 200;
}

export function addFinance(w: World, clubId: string, concept: string, amount: number): void {
  w.clubs[clubId].balance += amount;
  if (clubId !== w.userClubId) return;
  const list = (w.finances[clubId] ??= []);
  list.push({ date: w.date, concept, amount: Math.round(amount) });
  if (list.length > 400) list.splice(0, list.length - 400);
}

export const fmtMoney = (v: number) =>
  `${(v / 1_000_000).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M€`;
