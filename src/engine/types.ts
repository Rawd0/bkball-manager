// Tipos básicos del motor de BKBALL MANAGER.
// Los atributos se guardan en escala interna 1–100 (la interfaz los mostrará en 1–20).

export type Position = 1 | 2 | 3 | 4 | 5; // base, escolta, alero, ala-pívot, pívot

export interface Attributes {
  three: number;          // tiro de tres
  midRange: number;       // media distancia
  finishing: number;      // finalización cerca del aro
  freeThrow: number;      // tiros libres
  post: number;           // juego de poste
  passing: number;        // pase
  ballHandling: number;   // manejo de balón
  vision: number;         // visión de juego
  perimeterDef: number;   // defensa exterior
  interiorDef: number;    // defensa interior
  steal: number;          // robos
  block: number;          // tapones
  offReb: number;         // rebote ofensivo
  defReb: number;         // rebote defensivo
  speed: number;          // velocidad
  jumping: number;        // salto
  strength: number;       // fuerza
  stamina: number;        // resistencia
  iq: number;             // IQ baloncestístico
  clutch: number;         // concentración en finales apretados
}

export interface Player {
  id: string;
  name: string;
  position: Position;
  heightCm: number;
  age: number;
  attrs: Attributes;
}

export type PlayType =
  | 'pickAndRoll'
  | 'post'
  | 'isolation'
  | 'offScreen'     // salida de bloqueos para tiradores
  | 'cutsMotion'    // cortes y movimiento de balón
  | 'drive';        // ataque a la zona

export interface Tactic {
  /** 0 = juego muy estático, 1 = transición constante */
  pace: number;
  /** -1 = buscar dentro, 0 = equilibrado, 1 = buscar el triple */
  shotBias: number;
  /** Frecuencia relativa de cada sistema de ataque */
  plays: Record<PlayType, number>;
  /** 0 = todo a balance defensivo, 1 = todos al rebote ofensivo */
  offRebFocus: number;
  /** 0 = defensa conservadora, 1 = presión agresiva (más robos, más faltas) */
  defPressure: number;
}

export interface Team {
  id: string;
  name: string;
  short: string;
  players: Player[];          // plantilla convocada (hasta 12)
  starters: string[];         // ids de los 5 titulares
  tactic: Tactic;
}

export interface PlayerLine {
  playerId: string;
  name: string;
  seconds: number;
  pts: number;
  fg2m: number; fg2a: number;
  fg3m: number; fg3a: number;
  ftm: number; fta: number;
  oreb: number; dreb: number;
  ast: number; stl: number; blk: number;
  tov: number; pf: number; fd: number; // faltas cometidas y recibidas
  blkAgainst: number;
  plusMinus: number;
  started: boolean;
}

export interface TeamLine {
  teamId: string;
  name: string;
  pts: number;
  possessions: number;
  quarters: number[];
  players: PlayerLine[];
}

export interface GameEvent {
  period: number;
  clock: number;      // segundos restantes del periodo
  teamId: string;
  text: string;
  score: [number, number];
}

export interface GameResult {
  seed: number;
  home: TeamLine;
  away: TeamLine;
  events: GameEvent[];
  periods: number;
}
