// Ligas del juego: formato, normas de plantilla, dinero y objetivos de cada una.
//
// En `w.clubs` están los clubes completos del país donde dirige el usuario (`w.country`, ver countries.ts), repartidos en divisiones
// (`club.league`). En España, la Liga Endesa y la Primera FEB; en Italia, Alemania, Francia, Grecia y Turquía, la primera división.
// Todos sus partidos se juegan con el motor. Por debajo hay una «bolsa» de clubes sin liga propia, de los que salen los ascendidos: son
// clubes de fuera (`w.foreign`). Los de Segunda FEB tienen jugadores y juegan la Copa España FEB; los de las demás, solo el nombre.
import type { LeagueStyle } from '../engine/engine.js';
import type { ClubRecord, Fixture, Objective, Series, World } from './model.js';

export type LeagueId = 'acb' | 'feb' | 'ita' | 'ger' | 'fra' | 'gre' | 'tur';
/** Divisiones que no se juegan: solo aportan clubes */
export type PoolId = 'feb2' | 'ita2' | 'ger2' | 'fra2' | 'gre2' | 'tur2';
export type LeagueStage = 'regular' | 'playoffs' | 'done';

export const POOLS: Record<PoolId, { name: string; the: string }> = {
  feb2: { name: 'Segunda FEB', the: 'Segunda FEB' }, ita2: { name: 'Serie A2', the: 'la Serie A2' }, ger2: { name: 'ProA', the: 'la ProA' },
  fra2: { name: 'Élite 2', the: 'la Élite 2' }, gre2: { name: 'Elite League', the: 'la Elite League' }, tur2: { name: 'TBL', the: 'la TBL' },
};

/** Cruces de los playoffs, a cuántos partidos es cada ronda y días hasta el siguiente partido. `playIn`: 7.º a 10.º por las dos últimas plazas */
export interface PlayoffFormat {
  pairs: [number, number][];
  best: { QF: number; SF: number; F: number };
  finalFour?: boolean;
  playIn?: boolean;
  gaps: number[];
}
const TOP8: [number, number][] = [[1, 8], [4, 5], [2, 7], [3, 6]];
const GAPS = [2, 2, 2, 2, 2, 2, 2];

export interface LeagueDef {
  id: LeagueId;
  country: string;
  tier: 1 | 2;
  name: string;
  /** Con artículo, para los textos: «la Liga Endesa» */
  the: string;
  short: string;
  /** Primer y último puesto que juegan los playoffs */
  playoffs: [number, number];
  format: PlayoffFormat;
  /** Primer día de liga: el primer sábado desde esta fecha (la Primera FEB tiene su propio calendario) */
  start: string;
  /** Cuántos suben (el primero, directo) y cuántos bajan */
  up: number;
  down: number;
  above?: LeagueId;
  below?: LeagueId | PoolId;
  /** El penúltimo no baja directo: se juega la plaza con los de la división inferior (Francia) */
  playout?: boolean;
  /** Fichas, jugadores de formación (o del país) en la convocatoria y extracomunitarios en la plantilla (99: sin límite) */
  rosterMax: number;
  minHomegrown: number;
  maxNonEu: number;
  /** El límite de extracomunitarios es solo por convocatoria: en la plantilla puede haber los que el club quiera (Liga Endesa) */
  nonEuByMatch?: boolean;
  /** Lo que se cierra el 28 de febrero: los fichajes entre clubes de la liga o todas las inscripciones */
  deadline: 'liga' | 'todo';
  /** Televisión por temporada, sueldo mínimo y masa salarial de los más modestos */
  tv: number;
  minSalary: number;
  payBase: number;
  /** Lo que se paga por un jugador modesto respecto a la Liga Endesa: con estos precios, los clubes pueden mantener plantillas como las reales */
  wages: number;
  /** Aficionados que mueve un club respecto a uno de primera del mismo tamaño */
  crowd: number;
  /** Lo que cuestan técnicos, ojeadores, instalaciones y obras respecto a la primera división */
  costs: number;
  /** Lo que baja el nivel del jugador típico respecto a la primera división (media interna) */
  below1: number;
  /** Prestigio del club medio: por encima, la ambición crece; por debajo, mengua */
  typical: number;
  /** Prestigio de referencia del primero y del último, y curva entre los dos (1, recta; más, los grandes están más lejos del resto) */
  prestige: [number, number, number];
  /** Último puesto (por plantilla) al que se le pide cada objetivo; al resto, la permanencia */
  goals: [number, number, number];
  /** Puesto que la junta da por bueno con cada objetivo */
  expected: Record<Objective, number>;
  goalText: Record<Objective, string>;
  /** Cómo se juega respecto a la Liga Endesa (calibrado con las medias reales: `npm run calibrate -- 3 --liga=feb`) */
  style?: LeagueStyle;
}

export const LEAGUES: Record<LeagueId, LeagueDef> = {
  acb: {
    id: 'acb', country: 'España', tier: 1, name: 'Liga Endesa', the: 'la Liga Endesa', short: 'ACB',
    playoffs: [1, 8], format: { pairs: TOP8, best: { QF: 3, SF: 5, F: 5 }, gaps: GAPS }, start: '09-26', up: 0, down: 2, below: 'feb',
    rosterMax: 18, minHomegrown: 4, maxNonEu: 2, nonEuByMatch: true, deadline: 'liga',
    tv: 1_200_000, minSalary: 40_000, payBase: 2_500_000, wages: 1, crowd: 1, costs: 1, below1: 0, typical: 56, prestige: [95.5, 10.5, 1],
    goals: [2, 8, 14], expected: { title: 2, playoffs: 6, midtable: 11, avoidRelegation: 15 },
    goalText: { title: 'luchar por el título', playoffs: 'entrar en los playoffs', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
  },
  feb: {
    id: 'feb', country: 'España', tier: 2, name: 'Primera FEB', the: 'la Primera FEB', short: 'FEB',
    // El 1.º sube directo; del 2.º al 9.º, cuartos al mejor de 5 y Final Four en sede única por la otra plaza
    playoffs: [2, 9], format: { pairs: [[2, 9], [5, 6], [3, 8], [4, 7]], best: { QF: 5, SF: 1, F: 1 }, finalFour: true, gaps: [0, 2, 5, 2, 3] }, start: '09-24', up: 2, down: 3, above: 'acb', below: 'feb2',
    rosterMax: 15, minHomegrown: 4, maxNonEu: 2, deadline: 'todo',
    tv: 0, minSalary: 20_000, payBase: 380_000, wages: 1, crowd: 0.8, costs: 0.5, below1: 16, typical: 27, prestige: [47.6, 8, 1],
    goals: [4, 9, 14], expected: { title: 2, playoffs: 7, midtable: 12, avoidRelegation: 15 },
    goalText: { title: 'subir a la Liga Endesa', playoffs: 'jugar los playoffs de ascenso', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
    style: { two: -0.068, three: -0.056, ft: -0.015, pace: 1.035, ast: 0.83, blk: 0.82, tov: 0.95, stl: 0.92, foul: 1.07, out: 1.3 },
  },
  ita: {
    id: 'ita', country: 'Italia', tier: 1, name: 'Serie A', the: 'la Serie A', short: 'LBA',
    playoffs: [1, 8], format: { pairs: TOP8, best: { QF: 5, SF: 5, F: 5 }, gaps: GAPS }, start: '09-26', up: 0, down: 2, below: 'ita2',
    rosterMax: 18, minHomegrown: 6, maxNonEu: 99, deadline: 'liga',
    tv: 450_000, minSalary: 30_000, payBase: 2_000_000, wages: 0.58, crowd: 0.9, costs: 0.95, below1: 2, typical: 53, prestige: [90, 22, 1.25],
    goals: [2, 8, 13], expected: { title: 2, playoffs: 6, midtable: 11, avoidRelegation: 14 },
    goalText: { title: 'luchar por el título', playoffs: 'entrar en los playoffs', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
    style: { two: -0.004, three: -0.003, ft: -0.018, pace: 0.991, ast: 0.965, blk: 0.94, tov: 1.05, stl: 0.87, foul: 1.045, out: 1.28 },
  },
  ger: {
    id: 'ger', country: 'Alemania', tier: 1, name: 'Basketball Bundesliga', the: 'la Bundesliga', short: 'BBL',
    playoffs: [1, 6], format: { pairs: TOP8, best: { QF: 5, SF: 5, F: 5 }, playIn: true, gaps: GAPS }, start: '09-18', up: 0, down: 2, below: 'ger2',
    rosterMax: 18, minHomegrown: 6, maxNonEu: 99, deadline: 'liga',
    tv: 600_000, minSalary: 30_000, payBase: 2_000_000, wages: 0.8, crowd: 1, costs: 0.95, below1: 4, typical: 48, prestige: [84, 20, 1.4],
    goals: [2, 7, 14], expected: { title: 2, playoffs: 6, midtable: 11, avoidRelegation: 15 },
    goalText: { title: 'luchar por el título', playoffs: 'entrar en los playoffs', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
    style: { two: -0.011, three: -0.022, ft: -0.016, pace: 1.005, ast: 0.975, blk: 1.02, tov: 1.055, stl: 0.94, foul: 1.04, out: 1.12 },
  },
  fra: {
    id: 'fra', country: 'Francia', tier: 1, name: 'Betclic Élite', the: 'la Betclic Élite', short: 'LNB',
    playoffs: [1, 6], format: { pairs: TOP8, best: { QF: 3, SF: 5, F: 5 }, playIn: true, gaps: GAPS }, start: '09-25', up: 0, down: 2, playout: true, below: 'fra2',
    rosterMax: 18, minHomegrown: 5, maxNonEu: 5, deadline: 'liga',
    tv: 450_000, minSalary: 30_000, payBase: 1_800_000, wages: 0.62, crowd: 0.9, costs: 0.95, below1: 3, typical: 48, prestige: [80, 24, 1.4],
    goals: [2, 7, 13], expected: { title: 2, playoffs: 6, midtable: 11, avoidRelegation: 14 },
    goalText: { title: 'luchar por el título', playoffs: 'entrar en los playoffs', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
    style: { two: 0.013, three: 0.002, ft: 0, pace: 1.03, ast: 1.14, blk: 1, tov: 1.145, stl: 0.9, foul: 1.1, out: 1.12 },
  },
  gre: {
    id: 'gre', country: 'Grecia', tier: 1, name: 'Greek Basketball League', the: 'la liga griega', short: 'GBL',
    playoffs: [1, 8], format: { pairs: TOP8, best: { QF: 3, SF: 3, F: 5 }, gaps: GAPS }, start: '10-02', up: 0, down: 1, below: 'gre2',
    rosterMax: 18, minHomegrown: 6, maxNonEu: 99, deadline: 'liga',
    tv: 300_000, minSalary: 20_000, payBase: 700_000, wages: 0.36, crowd: 0.65, costs: 0.75, below1: 5, typical: 42, prestige: [96, 12, 1.9],
    goals: [2, 8, 11], expected: { title: 2, playoffs: 6, midtable: 10, avoidRelegation: 13 },
    goalText: { title: 'luchar por el título', playoffs: 'entrar en los playoffs', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
    style: { two: -0.04, three: -0.015, ft: -0.023, pace: 1.05, ast: 0.96, blk: 1.1, tov: 1.02, stl: 1, foul: 1.11, out: 1.26 },
  },
  tur: {
    id: 'tur', country: 'Turquía', tier: 1, name: 'Basketbol Süper Ligi', the: 'la liga turca', short: 'BSL',
    playoffs: [1, 8], format: { pairs: TOP8, best: { QF: 3, SF: 5, F: 5 }, gaps: GAPS }, start: '09-26', up: 0, down: 2, below: 'tur2',
    rosterMax: 18, minHomegrown: 5, maxNonEu: 99, deadline: 'liga',
    tv: 600_000, minSalary: 25_000, payBase: 1_600_000, wages: 0.47, crowd: 0.7, costs: 0.85, below1: 2, typical: 53, prestige: [95, 24, 1.5],
    goals: [3, 8, 13], expected: { title: 2, playoffs: 6, midtable: 11, avoidRelegation: 14 },
    goalText: { title: 'luchar por el título', playoffs: 'entrar en los playoffs', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
    style: { two: -0.02, three: 0.008, ft: 0.007, pace: 1.046, ast: 1.045, blk: 0.97, tov: 1.025, stl: 0.96, foul: 0.995, out: 1.3 },
  },
};

export const leagueOf = (c: { league?: LeagueId } | undefined): LeagueId => c?.league ?? 'acb';
export const defOf = (c: { league?: LeagueId } | undefined): LeagueDef => LEAGUES[leagueOf(c)];
export const leagueIdOf = (w: World, clubId: string): LeagueId => leagueOf(w.clubs[clubId]);
export const fixtureLeague = (f: Pick<Fixture, 'league'>): LeagueId => f.league ?? 'acb';
export const seriesLeague = (s: Pick<Series, 'league'>): LeagueId => s.league ?? 'acb';

export const leagueClubs = (w: World, id: LeagueId): ClubRecord[] => Object.values(w.clubs).filter(c => leagueOf(c) === id);
export const leagueIds = (w: World, id: LeagueId): string[] => leagueClubs(w, id).map(c => c.id);
export const hasLeague = (w: World, id: LeagueId): boolean => Object.values(w.clubs).some(c => leagueOf(c) === id);

/** Ligas que se juegan en esta partida, de la primera división a la última */
export function activeLeagues(w: World): LeagueId[] {
  const on = new Set(Object.values(w.clubs).map(c => leagueOf(c)));
  return (Object.keys(LEAGUES) as LeagueId[]).filter(id => on.has(id)).sort((a, b) => LEAGUES[a].tier - LEAGUES[b].tier);
}
/** Primera división del país (se pregunta por cada jugador al calcular sueldos: no se cuentan los clubes) */
export const mainLeague = (w: World): LeagueId => (w.country && w.country !== 'esp' ? (w.country as LeagueId) : 'acb');
/** Liga del club del usuario (sin club, la primera división) */
export const userLeague = (w: World): LeagueId => (w.userClubId && w.clubs[w.userClubId] ? leagueIdOf(w, w.userClubId) : mainLeague(w));

/** En qué punto está cada liga (las partidas de antes solo tenían una: la fase de la partida) */
export const stageOf = (w: World, id: LeagueId): LeagueStage => w.stages?.[id] ?? (w.phase === 'playoffs' ? 'playoffs' : w.phase === 'offseason' ? 'done' : 'regular');
export const stageOfClub = (w: World, clubId: string): LeagueStage => stageOf(w, leagueIdOf(w, clubId));

/** Jornadas de una liga de n clubes a doble vuelta */
export const roundsFor = (n: number) => 2 * (n % 2 ? n : n - 1);
/** Cómo se juega un partido: el estilo de su liga (en la Copa España, el de la Primera FEB) */
export const matchStyle = (f: Pick<Fixture, 'league' | 'comp'>): LeagueStyle | undefined => ((f.comp ?? 'liga') === 'liga' ? LEAGUES[fixtureLeague(f)].style : f.comp === 'cfeb' ? LEAGUES.feb.style : undefined);

/** Un nivel de la escala de la Liga Endesa, en la de la liga de un club: el 78 de una figura es un 62 en la Primera FEB */
export const levelIn = (w: World, clubId: string | null | undefined, level: number): number => level - (clubId && w.clubs[clubId] ? defOf(w.clubs[clubId]).below1 : 0);

/** Prestigio que corresponde a un puesto final en una liga de `total` clubes (el campeón va medio puesto por delante del primero) */
export function prestigeAt(id: LeagueId, place: number, total: number): number {
  const [top, bottom, curve] = LEAGUES[id].prestige;
  const x = Math.max(0, Math.min(1.03, 1 - (place - 1) / Math.max(1, total - 1)));
  return bottom + (top - bottom) * Math.pow(x, curve);
}
/** Nombre de una división, se juegue o no */
export const divisionName = (id: LeagueId | PoolId): string => (id in LEAGUES ? LEAGUES[id as LeagueId].name : POOLS[id as PoolId].name);
export const theDivision = (id: LeagueId | PoolId): string => (id in LEAGUES ? LEAGUES[id as LeagueId].the : POOLS[id as PoolId].the);

/** Partidos de liga en casa por temporada */
export const homeGames = (c: Pick<ClubRecord, 'homeGames'>) => c.homeGames ?? 17;

/** Objetivo de la junta según el puesto que ocupa la plantilla en su liga */
export function goalFor(rank: number, id: LeagueId): Objective {
  const [title, playoffs, mid] = LEAGUES[id].goals;
  return rank <= title ? 'title' : rank <= playoffs ? 'playoffs' : rank <= mid ? 'midtable' : 'avoidRelegation';
}
export const goalText = (c: ClubRecord): string => defOf(c).goalText[c.objective];
export const expectedPlace = (c: ClubRecord): number => defOf(c).expected[c.objective];

/** Zonas de la clasificación (para la tabla y los avisos) */
export type Zone = 'ascenso' | 'playoff' | 'playin' | 'playout' | 'descenso' | null;
export function zoneOf(id: LeagueId, place: number, total: number): Zone {
  const d = LEAGUES[id];
  if (d.up && place === 1) return 'ascenso';
  if (place >= d.playoffs[0] && place <= d.playoffs[1]) return 'playoff';
  if (d.format.playIn && place >= 7 && place <= 10) return 'playin';
  if (d.playout && place === total - 1) return 'playout';
  if (place > total - d.down) return 'descenso';
  return null;
}
