// Modelo de una partida de BKBALL MANAGER. Todo es JSON serializable.
import type { Player, Tactic } from '../engine/types.js';

export type Nationality = 'ESP' | 'UE' | 'EXT'; // español, comunitario, extracomunitario

export interface Contract {
  salary: number;   // euros netos por temporada
  years: number;    // temporadas restantes, incluida la actual
}

export interface SeasonStats {
  gp: number; min: number; pts: number; reb: number; ast: number;
  stl: number; blk: number; tov: number;
  fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  pir: number;
}

export interface PlayerRecord extends Player {
  potential: number;          // techo (oculto en la interfaz)
  nationality: Nationality;
  homegrown: boolean;         // jugador de formación
  teamId: string | null;      // null = agente libre
  contract: Contract | null;
  morale: number;             // 0–100
  condition: number;          // estado físico entre partidos, 0–100 (100 = fresco)
  form: number;               // racha de rendimiento, −10 (muy mala) a +10 (excelente)
  rapport: number;            // relación con el entrenador, 0–100
  recentPir: number[];        // valoración de los últimos partidos (máx. 5)
  country?: string;           // país tal como figura en la base de datos
  dorsal?: number;
  stats: SeasonStats;         // temporada actual
  history: { season: number; teamShort: string; gp: number; pts: number; reb: number; ast: number; pir: number }[];
}

export interface ClubRecord {
  id: string;
  name: string;
  short: string;
  city: string;
  color: string;
  level: number;              // nivel deportivo de referencia (para la IA)
  prestige: number;           // 1–100
  salaryBudget: number;       // presupuesto salarial anual fijado por la junta
  balance: number;            // caja
  sponsorIncome: number;      // por temporada
  tvIncome: number;           // por temporada
  arenaCapacity: number;
  arenaName?: string;
  ticketPrice: number;        // precio medio de entrada
  fanBase: number;            // abonados/afición potencial
  tactic: Tactic;
  starters: string[];
  boardConfidence: number;    // 0–100
  objective: Objective;
  familiarity: number;        // dominio del sistema de juego actual, 0–100
  pairMinutes: Record<string, number>; // minutos jugados juntos por cada pareja de jugadores ("idA|idB")
}

export type Objective = 'title' | 'playoffs' | 'midtable' | 'avoidRelegation';

export interface GameScore {
  home: number;
  away: number;
  gameId: string;
  ot: boolean;
}

export interface Fixture {
  id: string;
  round: number;              // jornada (1–34) o número de partido de serie
  date: string;               // ISO yyyy-mm-dd
  homeId: string;
  awayId: string;
  phase: 'regular' | 'playoff';
  seriesId?: string;
  result?: GameScore;
}

export interface Series {
  id: string;
  stage: 'QF' | 'SF' | 'F';
  highSeed: string;
  lowSeed: string;
  bestOf: number;
  winsHigh: number;
  winsLow: number;
  winner?: string;
}

export interface NewsItem {
  id: string;
  date: string;
  title: string;
  body: string;
  kind: 'match' | 'board' | 'transfer' | 'season' | 'info';
  read: boolean;
}

export interface FinanceEntry {
  date: string;
  concept: string;
  amount: number;             // + ingreso, − gasto
}

export interface StoredGame {
  id: string;
  date: string;
  homeId: string;
  awayId: string;
  box: unknown;               // GameResult sin eventos
  events?: unknown;           // solo los partidos del jugador
}

export interface PressItem {
  id: string;
  date: string;
  headline: string;
  body: string;
  tag: 'jugador' | 'equipo' | 'liga' | 'vestuario';
  clubId?: string;
  playerId?: string;
}

export type Phase = 'chooseClub' | 'preseason' | 'regular' | 'playoffs' | 'offseason';

export interface World {
  schema: number;
  id: string;
  createdAt: string;
  managerName: string;
  userClubId: string | null;
  seed: number;
  counter: number;            // para semillas e ids
  season: number;             // año de inicio (2026 = temporada 2026-27)
  date: string;
  phase: Phase;
  clubs: Record<string, ClubRecord>;
  players: Record<string, PlayerRecord>;
  fixtures: Fixture[];
  series: Series[];
  news: NewsItem[];
  press: PressItem[];
  database: { id: string; name: string; real: boolean };
  finances: Record<string, FinanceEntry[]>; // solo se guarda el detalle del club del jugador
  games: Record<string, StoredGame>;
  champions: { season: number; clubId: string; name: string }[];
  /** Equipos de segunda división que pueden ascender (nombres para generar) */
  secondDivision: { city: string; name: string; short: string; color: string }[];
}

export const ROSTER_MAX = 18;
export const ROSTER_MIN = 10;
export const MATCHDAY_SQUAD = 12;
