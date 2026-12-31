// Formato de una base de datos de juego (clubes + jugadores). Es el formato que usará el editor:
// cualquier archivo JSON con esta forma en DATA_DIR/databases/ aparece como base de datos seleccionable.
import type { Attributes, Position, Tendencies } from '../engine/types.js';
import type { Nationality } from '../game/model.js';
import type { CountryId } from '../game/countries.js';
import type { LeagueId, PoolId } from '../game/leagues.js';

export interface DbClub {
  id: string;           // identificador corto y estable (3 letras en minúscula)
  /**
   * Liga del club: sin valor, la Liga Endesa. Los de una división que no se juega (`feb2`, `ita2`…) solo sirven para los ascensos (los de
   * Segunda FEB juegan además la Copa España)
   */
  league?: LeagueId | PoolId;
  name: string;
  short: string;        // abreviatura de 3 letras
  city: string;
  color: string;        // color principal en hexadecimal
  level: number;        // nivel deportivo de referencia, escala interna 40–75
  arenaCapacity: number;
  arenaName?: string;
}

/** Temporada anterior de un jugador (medias por partido y porcentajes) */
export interface PastSeason {
  /** Club con el que jugó: su id o, si no está en el juego, su nombre. Sin él, vale `teamShort` («ACB»: Liga Endesa, sin saber el club) */
  at?: string;
  season: number;
  /** Abreviatura del club; «ACB» si solo se sabe que jugó en la Liga Endesa */
  teamShort: string;
  /** Liga en la que jugó (sin valor: Liga Endesa) */
  league?: LeagueId;
  gp: number; min?: number; pts: number; reb: number; ast: number; pir: number;
  fg2?: number | null; fg3?: number | null; ft?: number | null;
}

export interface DbPlayer {
  id: string;
  clubId: string | null;   // null = agente libre
  name: string;
  position: Position;
  heightCm: number;
  age: number;
  nationality: Nationality;
  country?: string;        // país tal como figura en la fuente
  homegrown: boolean;
  /** País donde se formó, si no es el suyo (en la liga de ese país cuenta como nacional) */
  formedIn?: string;
  /** De un país de fuera de la UE: con licencia comunitaria, FIBA Europa o Cotonou (true) o extracomunitario seguro (false). Sin valor, no se sabe */
  passport?: boolean;
  dorsal?: number;
  attrs: Attributes;       // escala interna 1–100
  /** Tendencias de ataque (opcional: sin ellas se calculan con los atributos) */
  tend?: Tendencies;
  potential: number;       // valoración global máxima alcanzable (escala interna)
  /** Temporadas anteriores reales (opcional): aparecen en su ficha */
  past?: PastSeason[];
  /** Juega en el filial (Liga U): no cuenta en la plantilla del primer equipo */
  youth?: boolean;
  /** Rasgos de personalidad (opcional: sin ellos se le asignan) */
  traits?: string[];
}

export interface DatabaseFile {
  format: 'bkball-db';
  version: 1;
  id: string;
  name: string;
  description: string;
  /** País cuyas ligas trae (sin valor, España) */
  country?: CountryId;
  season: number;          // año de inicio de la temporada (2026 = 2026-27)
  real: boolean;           // true si usa nombres reales
  /** Trae la licencia real de cada jugador (de formación, comunitario, extracomunitario) */
  licenses?: boolean;
  clubs: DbClub[];
  players: DbPlayer[];
  /** Clubes con los que se monta la segunda división si la base no trae los suyos (`league: 'feb'`) */
  secondDivision: { name: string; short: string; city: string; color: string; level?: number }[];
  /** Escala de los atributos: 2 desde la versión 0.24 (sin él, los de antes: se ponen al día al abrirla) */
  attrsVersion?: number;
  /** Revisión de los ajustes de prensa: clave `jugador:atributo` → decisión (solo bases personalizadas) */
  pressReview?: Record<string, 'aceptada' | 'rechazada'>;
}

export interface DatabaseInfo {
  id: string;
  name: string;
  description: string;
  real: boolean;
  country: CountryId;
  /** Divisiones que se juegan y cuántos clubes tienen */
  leagues: { id: string; name: string; clubs: number }[];
  clubs: number;
  players: number;
  source: 'incluida' | 'personalizada';
}
