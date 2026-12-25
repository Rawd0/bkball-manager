// Ligas del juego: formato, normas de plantilla, dinero y objetivos de cada una.
//
// En `w.clubs` están los clubes completos del país donde dirige el usuario, repartidos en divisiones (`club.league`). En España,
// la Liga Endesa y la Primera FEB: todos sus partidos se juegan con el motor. Por debajo hay una «bolsa» de clubes sin liga
// propia (Segunda FEB): son clubes de fuera (`w.foreign`) que juegan la Copa España FEB y de los que salen los ascendidos.
import type { LeagueStyle } from '../engine/engine.js';
import type { ClubRecord, Fixture, Objective, Series, World } from './model.js';

export type LeagueId = 'acb' | 'feb';
/** Divisiones que no se juegan: solo aportan clubes */
export type PoolId = 'feb2';
export type LeagueStage = 'regular' | 'playoffs' | 'done';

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
  /** Cuántos suben (el primero, directo) y cuántos bajan */
  up: number;
  down: number;
  above?: LeagueId;
  below?: LeagueId | PoolId;
  /** Fichas, jugadores de formación en la convocatoria y extracomunitarios en la plantilla */
  rosterMax: number;
  minHomegrown: number;
  maxNonEu: number;
  /** Lo que se cierra el 28 de febrero: los fichajes entre clubes de la liga o todas las inscripciones */
  deadline: 'liga' | 'todo';
  /** Televisión por temporada y sueldo mínimo */
  tv: number;
  minSalary: number;
  /** Aficionados que mueve un club respecto a uno de primera del mismo tamaño */
  crowd: number;
  /** Lo que cuestan técnicos, ojeadores, instalaciones y obras respecto a la primera división */
  costs: number;
  /** Lo que baja el nivel del jugador típico respecto a la primera división (media interna) */
  below1: number;
  /** Prestigio del club medio: por encima, la ambición crece; por debajo, mengua */
  typical: number;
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
    playoffs: [1, 8], up: 0, down: 2, below: 'feb',
    rosterMax: 18, minHomegrown: 4, maxNonEu: 2, deadline: 'liga',
    tv: 1_200_000, minSalary: 40_000, crowd: 1, costs: 1, below1: 0, typical: 56,
    goals: [2, 8, 14], expected: { title: 2, playoffs: 6, midtable: 11, avoidRelegation: 15 },
    goalText: { title: 'luchar por el título', playoffs: 'entrar en los playoffs', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
  },
  feb: {
    id: 'feb', country: 'España', tier: 2, name: 'Primera FEB', the: 'la Primera FEB', short: 'FEB',
    playoffs: [2, 9], up: 2, down: 3, above: 'acb', below: 'feb2',
    rosterMax: 15, minHomegrown: 4, maxNonEu: 2, deadline: 'todo',
    tv: 0, minSalary: 20_000, crowd: 0.8, costs: 0.5, below1: 16, typical: 27,
    goals: [4, 9, 14], expected: { title: 2, playoffs: 7, midtable: 12, avoidRelegation: 15 },
    goalText: { title: 'subir a la Liga Endesa', playoffs: 'jugar los playoffs de ascenso', midtable: 'quedar en la zona media', avoidRelegation: 'evitar el descenso' },
    style: { two: -0.068, three: -0.056, ft: -0.015, pace: 1.035, ast: 0.83, blk: 0.82, tov: 0.95, stl: 0.92, foul: 1.07, out: 1.3 },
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
export const activeLeagues = (w: World): LeagueId[] =>
  (Object.keys(LEAGUES) as LeagueId[]).filter(id => hasLeague(w, id)).sort((a, b) => LEAGUES[a].tier - LEAGUES[b].tier);
/** Primera división del país */
export const mainLeague = (w: World): LeagueId => activeLeagues(w)[0] ?? 'acb';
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
export type Zone = 'ascenso' | 'playoff' | 'descenso' | null;
export function zoneOf(id: LeagueId, place: number, total: number): Zone {
  const d = LEAGUES[id];
  if (d.up && place === 1) return 'ascenso';
  if (place >= d.playoffs[0] && place <= d.playoffs[1]) return 'playoff';
  if (place > total - d.down) return 'descenso';
  return null;
}
