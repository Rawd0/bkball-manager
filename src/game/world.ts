// Creación de una partida nueva y utilidades comunes.
import { TRAITS, traitsOf } from './personality.js';
import { FLOOR_SALARY, initialYears, normalizeClubPayroll, salaryForLevel, targetPayroll, wageScale } from './salaries.js';
import { activeLeagues, defOf, goalFor, leagueClubs, leagueOf, LEAGUES, type LeagueId, mainLeague, POOLS } from './leagues.js';
import { seedWorldClubs } from './abroad.js';
import { inSpain } from './countries.js';
import { seedPool } from './divisions.js';
import { marketOrigin } from './origin.js';
import { positionFitAll } from './positions.js';
import { overall } from '../engine/engine.js';
import { defaultTactic, generatePlayer, LEVEL_TO_OVERALL, resetNames } from '../engine/generator.js';
import { realNames } from '../data/europeReal.js';
import { nameKey } from '../data/realDatabase.js';
import type { DatabaseFile, DbClub, DbPlayer } from '../data/schema.js';
import { Rng } from '../engine/rng.js';
import { initialKnowledge, initialScouts } from './scouting.js';
import { initEconomy, ledgerAdd } from './economy.js';
import { lentBy, roster, rosterChanged, youthSquad } from './rosters.js';
import { initialStaff } from './club.js';
import { initFamiliarity } from './systems.js';
import { assignPortraits } from './portraits.js';
import { youthIntake } from './youth.js';
import type { Position, Team } from '../engine/types.js';
import {
  MATCHDAY_SQUAD, type ClubRecord, type Decision, type NewsLink, type Nationality, type NewsItem, type PlayerRecord, type SeasonStats, type World,
} from './model.js';

export const SCHEMA = 26;

export function emptyStats(): SeasonStats {
  return { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, pir: 0 };
}

/**
 * Salario anual de mercado según la valoración global (escala interna) y la edad. Con la partida, a los precios de su liga; a quien juega
 * en un club de fuera hay que pagarle a precio de Europa
 */
export function marketSalary(p: PlayerRecord, w?: World): number {
  // Curva calibrada con salarios publicados (ver salaries.ts)
  const q = overall(p);
  let s = salaryForLevel(q) * (w && !p.abroad ? wageScale(mainLeague(w), q) : 1);
  if (p.age <= 21) s *= 0.7;
  if (p.age >= 33) s *= 0.85;
  return roundMoney(Math.max(FLOOR_SALARY, s));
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
  // La mayoría de los jóvenes mejora algo; solo unos pocos dan el gran salto
  const jump = rng.chance(0.14);
  const extra = age <= 20 ? (jump ? rng.range(12, 22) : rng.range(3, 12)) : age <= 23 ? (jump ? rng.range(7, 14) : rng.range(1, 7)) : age <= 26 ? rng.range(0, 4) : rng.range(0, 2);
  return Math.min(92, Math.round(ovr + extra));
}

/** ¿Lo lleva ya alguien en la partida? Los inventados no repiten el nombre de un jugador real */
export function nameTaken(w: World, name: string): boolean {
  const k = nameKey(name);
  return Object.values(w.players).some(p => nameKey(p.name) === k) || (!!w.database?.real && realNames().has(k));
}

export function createPlayerRecord(w: World, rng: Rng, position: Position, level: number, teamId: string | null, ageRange?: [number, number]): PlayerRecord {
  const base = generatePlayer(rng, position, level, name => nameTaken(w, name));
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
    condition: 100,
    fatigue: 0,
    form: 0,
    rapport: 60,
    recentPir: [],
    stats: emptyStats(),
    history: [],
  };
  rec.potential = potentialFor(rng, overall(rec), rec.age);
  if (teamId) rec.contract = { salary: marketSalary(rec, w), years: initialYears(rng, rec) };
  marketOrigin(w, rng, rec);
  return rec;
}

/** Media de los diez mejores de la plantilla */
export function squadLevel(w: World, clubId: string): number {
  const l = roster(w, clubId).map(p => overall(p)).sort((a, b) => b - a).slice(0, 10);
  return l.length ? l.reduce((s, x) => s + x, 0) / l.length : 50;
}

/** Media del jugador típico de los primeros equipos de una liga (cada base de datos tiene su escala) */
export function leagueMedian(w: World, league: LeagueId): number {
  const l = leagueClubs(w, league).flatMap(c => roster(w, c.id)).map(p => overall(p)).sort((a, b) => a - b);
  return l[Math.floor(l.length / 2)] ?? 58;
}

/** Club nuevo con plantilla generada. `squad` fija la media de sus diez mejores si no debe salir del nivel del club, y `size`, cuántos tiene */
export function createClub(w: World, rng: Rng, def: { id?: string; name: string; short: string; city: string; color: string; level: number; league?: LeagueId; arenaCapacity?: number; arenaName?: string }, squad = def.level + 2 + LEVEL_TO_OVERALL, size = 13): ClubRecord {
  let id = def.id ?? def.short.toLowerCase();
  while (w.clubs[id]) id += 'x';
  const positions: Position[] = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 3, 4, 1];
  const roster: PlayerRecord[] = positions.slice(0, size).map((pos, i) => {
    const tier = i < 5 ? 5 : i < 10 ? -1 : -8;
    const p = createPlayerRecord(w, rng, pos, squad - 2 - LEVEL_TO_OVERALL + tier + rng.normal(0, 3), id, i >= 11 ? [18, 21] : [22, 35]);
    w.players[p.id] = p; rosterChanged();
    return p;
  });
  const club = clubRecord(w, { ...def, id, arenaCapacity: def.arenaCapacity ?? Math.round((5000 + (def.level - 50) * 450) / 100) * 100 }, roster);
  w.clubs[id] = club;
  capNonEu(w, id);
  initEconomy(w, club);
  return club;
}

/** Nivel inicial de instalaciones (1–5) según el nivel del club */
export const facilityLevel = (level: number) => Math.max(1, Math.min(5, Math.round((level - 50) / 4)));

/**
 * Las plantillas de partida pueden tener más extracomunitarios de los permitidos porque la base de datos
 * solo indica el país: a partir del tercero se supone que tienen pasaporte comunitario o Cotonou. No se toca a aquellos cuya licencia
 * real se conoce (`passport: false`): en la plantilla puede haber más, y a cada partido van como mucho los que permite la liga.
 * Se quedan como extracomunitarios los dos mejores (los que más cuesta naturalizar).
 */
export function capNonEu(w: World, clubId: string): void {
  const ext = roster(w, clubId).filter(p => licenseOf(p) === 'EXT').sort((a, b) => overall(b) - overall(a));
  for (const p of ext.slice(defOf(w.clubs[clubId]).maxNonEu)) if (p.passport !== false) p.passport = true;
}

/** Registro de club a partir de su definición y su plantilla (fija presupuesto, prestigio y finanzas) */
export function clubRecord(w: World, def: { id: string; league?: LeagueId; name: string; short: string; city: string; color: string; level: number; arenaCapacity: number; arenaName?: string }, roster: PlayerRecord[]): ClubRecord {
  const id = def.id, league = leagueOf(def);
  const prestige = Math.round(Math.max(10, Math.min(95, (def.level - 45) * 3.8)));
  // La masa salarial depende del tamaño del club y de su liga; se reparte según el nivel de cada jugador
  normalizeClubPayroll(w, id, targetPayroll(prestige, league), LEAGUES[league].minSalary);
  const payroll = roster.reduce((s, p) => s + (p.contract?.salary ?? 0), 0);
  const club: ClubRecord = {
    id,
    ...(league !== 'acb' ? { league } : {}),
    name: def.name,
    short: def.short,
    city: def.city,
    color: def.color,
    level: def.level,
    prestige,
    salaryBudget: roundMoney(payroll * 1.12),
    balance: roundMoney(payroll * 0.25),
    sponsorIncome: roundMoney(payroll * 0.55),
    tvIncome: LEAGUES[league].tv,
    arenaCapacity: def.arenaCapacity,
    arenaName: def.arenaName,
    ticketPrice: Math.round(Math.max(8, 14 + (def.level - 50) * 0.9)),
    fanBase: Math.round(Math.max(800, 3000 + (def.level - 50) * 420)),
    tactic: defaultTactic(),
    starters: [],
    boardConfidence: 70,
    objective: 'midtable',
    familiarity: 55,
    pairMinutes: {},
    transferBudget: 0,
    facilities: { training: facilityLevel(def.level), youth: facilityLevel(def.level), commercial: facilityLevel(def.level) },
  };
  club.starters = autoStarters(w, club.id);
  return club;
}

export function playerFromDb(rng: Rng, d: DbPlayer): PlayerRecord {
  const rec: PlayerRecord = {
    id: d.id, name: d.name, position: d.position, heightCm: d.heightCm, age: d.age, attrs: { ...d.attrs }, ...(d.tend ? { tend: { ...d.tend } } : {}),
    potential: d.potential, nationality: d.nationality, homegrown: d.homegrown, ...(d.formedIn ? { formedIn: d.formedIn } : {}), country: d.country, dorsal: d.dorsal,
    teamId: d.clubId, contract: null, morale: 70, condition: 100, fatigue: 0, passport: d.passport, form: 0, rapport: 60, recentPir: [],
    stats: emptyStats(), history: (d.past ?? []).map(h => ({ ...h })), ...(d.traits ? { traits: [...d.traits] } : {}),
  };
  // A un menor de edad no se le cuelga un mal carácter
  if (d.age < 18 && !d.traits) rec.traits = traitsOf(rec).filter(t => TRAITS[t].good);
  if (d.clubId && d.youth) { rec.youth = true; rec.contract = { salary: 15_000, years: 3 }; }
  else if (d.clubId) rec.contract = { salary: marketSalary(rec), years: initialYears(rng, rec) };
  return rec;
}

/** Crea una partida nueva a partir de una base de datos (real, ficticia o personalizada) */
export function createWorld(seed: number, managerName: string, id: string, db: DatabaseFile): World {
  const w: World = {
    schema: SCHEMA,
    id,
    createdAt: new Date().toISOString(),
    managerName,
    userClubId: null,
    seed,
    counter: 0,
    season: db.season,
    date: `${db.season}-08-20`,
    phase: 'chooseClub',
    clubs: {},
    players: {},
    fixtures: [],
    series: [],
    news: [],
    press: [],
    database: { id: db.id, name: db.name, real: db.real },
    ...(db.country && db.country !== 'esp' ? { country: db.country } : {}),
    finances: {},
    games: {},
    champions: [],
    comps: [],
    foreign: { clubs: {}, rosters: {} },
    euroleagueLicenses: [],
    titles: [],
    secondDivision: db.secondDivision.map(d => ({ ...d })),
  };
  resetNames();
  const rng = makeRng(w);
  // Los clubes de las divisiones que no se juegan van con los de fuera (los de Segunda FEB, con sus jugadores)
  const inPool = (c: DbClub) => !!c.league && c.league in POOLS;
  const pool = new Set(db.clubs.filter(inPool).map(c => c.id));
  // De la primera división a la última, para que los números al azar de la primera no dependan de lo que haya debajo
  const tier = (c: DbClub) => (inPool(c) ? 3 : LEAGUES[leagueOf(c as { league?: LeagueId })].tier);
  const clubs = [...db.clubs].sort((a, b) => tier(a) - tier(b));
  const tierOf = new Map(clubs.map(c => [c.id, tier(c)]));
  for (const d of [...db.players].sort((a, b) => (tierOf.get(a.clubId ?? '') ?? 0) - (tierOf.get(b.clubId ?? '') ?? 0))) if (!d.clubId || !pool.has(d.clubId)) w.players[d.id] = playerFromDb(rng, d);
  for (const c of clubs.filter(x => !pool.has(x.id))) {
    const players = Object.values(w.players).filter(p => p.teamId === c.id && !p.youth);
    w.clubs[c.id] = clubRecord(w, c as DbClub & { league?: LeagueId }, players);
    capNonEu(w, c.id);
  }
  // Agentes libres generados (sin nombres reales)
  const free = db.players.filter(p => !p.clubId).length;
  for (let i = free; i < 70; i++) {
    const pos = (1 + (i % 5)) as Position;
    const p = createPlayerRecord(w, rng, pos, rng.range(44, 60), null);
    w.players[p.id] = p; rosterChanged();
  }
  seedPool(w, db);
  seedWorldClubs(w);
  // Objetivos según la calidad de plantilla, en cada liga
  setObjectives(w);
  for (const p of Object.values(w.players)) { p.ovrSeasonStart = overall(p); p.attrsSeasonStart = { ...p.attrs }; }
  initialKnowledge(w);
  initialScouts(w);
  initialStaff(w);
  for (const c of Object.values(w.clubs)) initEconomy(w, c);
  // Juveniles para los clubes cuya cantera no viene en la base de datos
  youthIntake(w, true);
  initFamiliarity(w);
  assignPortraits(w);
  return w;
}

/** Objetivo de cada club según el puesto de su plantilla en su liga */
export function setObjectives(w: World): void {
  for (const id of activeLeagues(w)) rankClubs(w, id).forEach((c, i) => { c.objective = goalFor(i + 1, id); });
}

/** Primer equipo (sin la cantera ni el filial) */
export { freeAgents, lentBy, roster, youthSquad } from './rosters.js';

/** Con quién se puede contar para un partido: la plantilla y, en el club del usuario, los del filial que entrenan con ella */
export function available(w: World, clubId: string): PlayerRecord[] {
  const first = roster(w, clubId);
  return clubId === w.userClubId ? [...first, ...youthSquad(w, clubId).filter(p => p.linked)] : first;
}

/** Parte del sueldo de un jugador que paga un club: de un cedido, lo pactado entre los dos */
export function salaryShare(p: PlayerRecord, clubId: string): number {
  const all = p.contract?.salary ?? 0;
  if (!p.loan) return p.teamId === clubId ? all : 0;
  const mine = (p.loan.deal?.share ?? 100) / 100;
  return p.teamId === clubId ? all * mine : p.loan.from === clubId ? all * (1 - mine) : 0;
}

/** Masa salarial: los sueldos de la plantilla, la parte pactada de los que tiene cedidos y lo que sigue pagando de los suyos en otros clubes */
export function payroll(w: World, clubId: string): number {
  return Math.round(roster(w, clubId).reduce((s, p) => s + salaryShare(p, clubId), 0) + lentBy(w, clubId).reduce((s, p) => s + salaryShare(p, clubId), 0));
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

/**
 * Clubes de una liga, del que más puede aspirar al que menos: por su plantilla y, fuera de España, también por su tamaño. Allí los modestos
 * están muy igualados y un buen arranque de un club pequeño no convierte en obligación ganar la liga.
 */
export function rankClubs(w: World, league: LeagueId): ClubRecord[] {
  const size = inSpain(w) ? 0 : 0.08, score = new Map(leagueClubs(w, league).map(c => [c.id, squadStrength(w, c.id) + c.prestige * size]));
  return leagueClubs(w, league).sort((a, b) => score.get(b.id)! - score.get(a.id)!);
}

/** Quinteto automático: el mejor jugador disponible por posición, sin repetir */
export function autoStarters(w: World, clubId: string): string[] {
  const players = roster(w, clubId).sort((a, b) => overall(b) - overall(a));
  const chosen: string[] = [];
  // No más extracomunitarios de los que caben en un partido de liga
  let ext = defOf(w.clubs[clubId]).maxNonEu;
  for (const pos of [1, 2, 3, 4, 5] as Position[]) {
    const free = players.filter(p => !chosen.includes(p.id)), legal = free.filter(p => ext > 0 || licenseOf(p) !== 'EXT'), list = legal.length ? legal : free;
    const pick = list.find(p => p.position === pos) ?? list.find(p => Math.abs(p.position - pos) === 1) ?? list[0];
    if (pick) { chosen.push(pick.id); if (licenseOf(pick) === 'EXT') ext--; }
  }
  return chosen;
}

/** Licencia a efectos de cupos: jugador de formación, comunitario (o asimilado) o extracomunitario */
export type License = 'JFL' | 'COM' | 'EXT';
export const licenseOf = (p: PlayerRecord): License =>
  p.homegrown ? 'JFL' : p.nationality === 'EXT' && !p.passport ? 'EXT' : 'COM';

export const nonEuCount = (w: World, clubId: string) => roster(w, clubId).filter(p => licenseOf(p) === 'EXT').length;

/** Valoración para elegir convocatoria: penaliza a los que llegan muy cansados */
const fitRating = (p: PlayerRecord) => overall(p) - Math.max(0, 75 - p.condition) * 0.3;

/**
 * Equipo listo para el motor: titulares + los mejores hasta completar 12.
 * Con `quotas` (liga y copas) la convocatoria cumple los cupos de su liga: jugadores de formación (si los hay)
 * y extracomunitarios.
 */
export function matchTeam(w: World, clubId: string, quotas = false): Team {
  const club = w.clubs[clubId];
  // Lesionados y convocados con su selección no juegan
  const all = available(w, clubId);
  const fit = all.filter(p => !(p.injury && p.injury.daysLeft > 0) && !p.callUp && !(p.benched && p.benched >= w.date));
  const players = fit.length >= 5 ? fit : all;
  const isUser = clubId === w.userClubId;
  // Convocatoria manual del usuario: solo sus elegidos; si alguno no puede jugar, entra el mejor disponible
  const manual = isUser && club.squad && club.squad.length >= 5 ? club.squad : null;
  let pool = players;
  if (manual) {
    const picked = players.filter(p => manual.includes(p.id));
    const extra = players.filter(p => !manual.includes(p.id)).sort((a, b) => fitRating(b) - fitRating(a));
    pool = [...picked, ...extra.slice(0, Math.max(0, Math.min(manual.length, MATCHDAY_SQUAD) - picked.length))];
    if (pool.length < 5) pool = players;
  }
  let starters = club.starters.filter(id => pool.some(p => p.id === id));
  if (starters.length < 5) {
    // Completar el quinteto con los mejores disponibles por posición
    for (const pos of [1, 2, 3, 4, 5] as Position[]) {
      if (starters.length >= 5) break;
      if (starters.some(id => pool.find(p => p.id === id)!.position === pos)) continue;
      const pick = pool.filter(p => !starters.includes(p.id)).sort((a, b) => Math.abs(a.position - pos) - Math.abs(b.position - pos) || overall(b) - overall(a))[0];
      if (pick) starters.push(pick.id);
    }
    for (const p of [...pool].sort((a, b) => overall(b) - overall(a))) { if (starters.length >= 5) break; if (!starters.includes(p.id)) starters.push(p.id); }
  }
  // Rotación: la IA (y el jugador si lo activa) sienta a los titulares agotados
  if (!isUser || club.autoRest) {
    starters = starters.map(id => {
      const p = pool.find(x => x.id === id)!;
      if (p.condition >= 62) return id;
      const sub = pool
        .filter(x => !starters.includes(x.id) && Math.abs(x.position - p.position) <= 1 && x.condition >= 75)
        .sort((a, b) => fitRating(b) - fitRating(a))[0];
      return sub && overall(sub) >= overall(p) - 9 ? sub.id : id;
    });
    starters = [...new Set(starters)];
    for (const p of [...pool].sort((a, b) => overall(b) - overall(a))) { if (starters.length >= 5) break; if (!starters.includes(p.id)) starters.push(p.id); }
  }
  const bench = pool.filter(p => !starters.includes(p.id)).sort((a, b) => fitRating(b) - fitRating(a));
  let squad = [...starters.map(id => pool.find(p => p.id === id)!), ...bench].slice(0, MATCHDAY_SQUAD);
  if (quotas) {
    const rules = defOf(club);
    const out = () => players.filter(p => !squad.includes(p)).sort((a, b) => fitRating(b) - fitRating(a));
    // Demasiados extracomunitarios de titulares: deja su sitio el de menos nivel al mejor de su puesto que no lo sea
    for (let over = starters.filter(id => licenseOf(w.players[id]) === 'EXT').length - rules.maxNonEu; over > 0; over--) {
      const worst = starters.map(id => w.players[id]).filter(p => licenseOf(p) === 'EXT').sort((a, b) => fitRating(a) - fitRating(b))[0];
      const near = (p: PlayerRecord) => Math.min(2, Math.abs(p.position - worst.position));
      const sub = players.filter(p => licenseOf(p) !== 'EXT' && !starters.includes(p.id)).sort((a, b) => near(a) - near(b) || fitRating(b) - fitRating(a))[0];
      if (!sub) break;
      starters = starters.map(id => (id === worst.id ? sub.id : id));
      if (!squad.includes(sub)) squad = [...squad.filter(p => p !== worst), sub];
    }
    // Máximo de extracomunitarios: fuera los suplentes extracomunitarios que sobren
    while (squad.filter(p => licenseOf(p) === 'EXT').length > rules.maxNonEu) {
      const drop = [...squad].reverse().find(p => licenseOf(p) === 'EXT' && !starters.includes(p.id));
      if (!drop) break;
      squad = squad.filter(p => p !== drop);
      const add = out().find(p => licenseOf(p) !== 'EXT' && p !== drop);
      if (add) squad.push(add);
    }
    // Mínimo de jugadores de formación
    const need = Math.min(rules.minHomegrown, players.filter(p => licenseOf(p) === 'JFL').length);
    while (squad.filter(p => licenseOf(p) === 'JFL').length < need) {
      const add = out().find(p => licenseOf(p) === 'JFL');
      if (!add) break;
      const drop = [...squad].reverse().find(p => licenseOf(p) !== 'JFL' && !starters.includes(p.id));
      if (drop) squad = squad.filter(p => p !== drop);
      if (squad.length >= MATCHDAY_SQUAD) break;
      squad.push(add);
    }
  }
  // Orden del quinteto = puesto en pista. El usuario decide los puestos; la IA pone a cada uno en el suyo
  const fits = new Map(squad.map(p => [p.id, positionFitAll(p)]));
  let ordered: string[];
  if (isUser) {
    ordered = Array(5).fill('');
    club.starters.forEach((id, i) => { if (i < 5 && starters.includes(id)) ordered[i] = id; });
    for (const id of starters.filter(x => !ordered.includes(x))) {
      // El que entra de nuevo ocupa el hueco libre en el que está más cómodo
      const free = ordered.map((x, i) => (x ? -1 : i)).filter(i => i >= 0);
      const best = free.sort((a, b) => (fits.get(id)?.[b + 1] ?? 0) - (fits.get(id)?.[a + 1] ?? 0))[0];
      ordered[best] = id;
    }
  } else {
    ordered = [...starters].sort((a, b) => squad.find(p => p.id === a)!.position - squad.find(p => p.id === b)!.position);
  }
  const instructions = isUser && club.instructions
    ? Object.fromEntries(Object.entries(club.instructions).filter(([id]) => squad.some(p => p.id === id))) : undefined;
  return {
    id: club.id, name: club.name, short: club.short,
    players: squad.map(p => ({ ...p, posFit: fits.get(p.id) })),
    starters: ordered, tactic: club.tactic, instructions,
  };
}

const DEFAULT_FROM: Partial<Record<NewsItem['kind'], string>> = {
  board: 'Junta directiva', medical: 'Servicios médicos', staff: 'Cuerpo técnico', transfer: 'Dirección deportiva', match: 'Crónica', player: 'Vestuario',
};
export function addNews(w: World, kind: NewsItem['kind'], title: string, body: string,
  extra: { from?: string; important?: boolean; decision?: Decision; links?: NewsLink[] } = {}): NewsItem {
  const item: NewsItem = {
    id: nextId(w, 'n'), date: w.date, title, body, kind, read: false,
    from: extra.from ?? DEFAULT_FROM[kind],
    important: extra.important ?? (!!extra.decision || kind === 'board' || kind === 'medical'),
    ...(extra.decision ? { decision: extra.decision } : {}),
    ...(extra.links?.length ? { links: extra.links } : {}),
  };
  w.news.unshift(item);
  if (w.news.length > 250) w.news.length = 250;
  return item;
}

export function addFinance(w: World, clubId: string, concept: string, amount: number): void {
  if (!w.clubs[clubId]) return;
  w.clubs[clubId].balance += amount;
  ledgerAdd(w, w.clubs[clubId], concept, amount);
  if (clubId !== w.userClubId) return;
  const list = (w.finances[clubId] ??= []);
  list.push({ date: w.date, concept, amount: Math.round(amount) });
  if (list.length > 400) list.splice(0, list.length - 400);
}

/** Número con coma decimal para los textos: 13,7 */
export const dec = (v: number, digits = 1) => v.toLocaleString('es-ES', { maximumFractionDigits: digits });
export const fmtMoney = (v: number) => (Math.abs(v) >= 1_000_000
  ? `${(v / 1_000_000).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M€`
  : `${Math.round(v / 1000).toLocaleString('es-ES')} mil €`);
