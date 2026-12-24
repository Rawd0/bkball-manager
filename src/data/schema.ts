// Formato de una base de datos de juego (clubes + jugadores). Es el formato que usará el editor:
// cualquier archivo JSON con esta forma en DATA_DIR/databases/ aparece como base de datos seleccionable.
import type { Attributes, Position, Tendencies } from '../engine/types.js';
import type { Nationality } from '../game/model.js';

export interface DbClub {
  id: string;           // identificador corto y estable (3 letras en minúscula)
  name: string;
  short: string;        // abreviatura de 3 letras
  city: string;
  color: string;        // color principal en hexadecimal
  level: number;        // nivel deportivo de referencia, escala interna 40–75
  arenaCapacity: number;
  arenaName?: string;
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
  /** Extracomunitario con pasaporte comunitario o Cotonou (opcional) */
  passport?: boolean;
  dorsal?: number;
  attrs: Attributes;       // escala interna 1–100
  /** Tendencias de ataque (opcional: sin ellas se calculan con los atributos) */
  tend?: Tendencies;
  potential: number;       // valoración global máxima alcanzable (escala interna)
}

export interface DatabaseFile {
  format: 'bkball-db';
  version: 1;
  id: string;
  name: string;
  description: string;
  season: number;          // año de inicio de la temporada (2026 = 2026-27)
  real: boolean;           // true si usa nombres reales
  clubs: DbClub[];
  players: DbPlayer[];
  /** Clubes de segunda división que pueden ascender */
  secondDivision: { name: string; short: string; city: string; color: string; level?: number }[];
  /** Revisión de los ajustes de prensa: clave `jugador:atributo` → decisión (solo bases personalizadas) */
  pressReview?: Record<string, 'aceptada' | 'rechazada'>;
}

export interface DatabaseInfo {
  id: string;
  name: string;
  description: string;
  real: boolean;
  clubs: number;
  players: number;
  source: 'incluida' | 'personalizada';
}
