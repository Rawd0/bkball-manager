// Tipos básicos del motor de BKBALL MANAGER.
// Los atributos se guardan en escala interna 1–100 (la interfaz los mostrará en 1–20).
import type { OwnPlay } from './board.js';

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

/** Todas las claves de atributos (para validar y editar bases de datos) */
export const ATTR_KEYS: (keyof Attributes)[] = ['three', 'midRange', 'finishing', 'freeThrow', 'post', 'passing', 'ballHandling', 'vision',
  'perimeterDef', 'interiorDef', 'steal', 'block', 'offReb', 'defReb', 'speed', 'jumping', 'strength', 'stamina', 'iq', 'clutch'];

/** Manera de jugar en ataque (no es calidad: es lo que tiende a hacer) */
export interface Tendencies {
  /** Cuánto termina las jugadas: 1 = lo normal, 1,6 = estrella con mucho balón, 0,5 = apenas tira */
  use: number;
  /** Parte de sus tiros de campo que son triples, 0–1 */
  three: number;
  /** Facilidad para sacar faltas: 1 = lo normal */
  foul: number;
}

export interface Player {
  id: string;
  name: string;
  position: Position;
  heightCm: number;
  age: number;
  attrs: Attributes;
  /** Tendencias de ataque. Sin datos, el motor las calcula a partir de los atributos */
  tend?: Tendencies;
  /** Comodidad 0–100 en cada puesto (índices 1–5). Sin datos, el motor la estima por la distancia a su posición */
  posFit?: Partial<Record<Position, number>>;
  dorsal?: number;
}

export type PlayType =
  | 'pickAndRoll'
  | 'post'
  | 'isolation'
  | 'offScreen'     // salida de bloqueos para tiradores
  | 'cutsMotion'    // cortes y movimiento de balón
  | 'drive'         // ataque a la zona
  | 'horns'         // cuernos: dos bloqueadores en los codos
  | 'handoff'       // mano a mano (entrega y bloqueo)
  | 'flex';         // flex: bloqueos ciegos y cortes de lado a lado

export type DefenseScheme = 'individual' | 'zona23' | 'zona32' | 'zona131';
export type PnrCoverage = 'drop' | 'hedge' | 'switch' | 'blitz';

/** Instrucciones de un jugador. Todo opcional: sin instrucciones juega lo que le pide su papel */
export interface PlayerInstructions {
  /** Volumen de tiro: -1 tirar menos, 0 normal, 1 tirar más */
  shots?: -1 | 0 | 1;
  /** Zona de tiro preferida */
  zone?: 'auto' | 'dentro' | 'triple';
  /** Organizador: lleva más el balón y reparte más */
  creator?: boolean;
  /** Ir al rebote ofensivo */
  crash?: boolean;
  /** Intensidad defensiva */
  defense?: 'conservadora' | 'normal' | 'agresiva';
  /** Rival al que defiende siempre (id) */
  mark?: string | null;
}

/** Gestión del reloj: posesiones normales, agotarlas (proteger una ventaja) o acelerar (remontar) */
export type ClockPolicy = 'normal' | 'agotar' | 'rapido';
/** Faltas: normales, evitarlas (jugadores cargados, bonus) o falta táctica al final si se pierde */
export type FoulPolicy = 'normal' | 'evitar' | 'tactica';
/** Qué cerrar en defensa: equilibrado, la zona (concede triples) o el triple (concede dentro) */
export type DefFocus = 'equilibrada' | 'cerrar_zona' | 'negar_triple';
/** Rotación: corta (los mejores juegan más), normal o larga (más reparto, menos desgaste) */
export type Rotation = 'corta' | 'normal' | 'larga';

export interface Tactic {
  /** Sistema al que pertenece (para saber cuánto lo domina cada jugador) y su nombre */
  id?: string;
  name?: string;
  /** 0 = juego muy estático, 1 = transición constante */
  pace: number;
  /** -1 = buscar dentro, 0 = equilibrado, 1 = buscar el triple */
  shotBias: number;
  /** Frecuencia relativa de cada sistema de ataque */
  plays: Partial<Record<PlayType, number>>;
  /** 0 = todo a balance defensivo, 1 = todos al rebote ofensivo */
  offRebFocus: number;
  /** 0 = defensa conservadora, 1 = presión agresiva (más robos, más faltas) */
  defPressure: number;
  /** Defensa base (individual por defecto) */
  defense?: DefenseScheme;
  /** Cómo se defiende el bloqueo directo */
  pnrCoverage?: PnrCoverage;
  /** Presión a toda pista, 0–1 */
  fullCourt?: number;
  clock?: ClockPolicy;
  fouls?: FoulPolicy;
  defFocus?: DefFocus;
  rotation?: Rotation;
  /** Jugador al que buscar en ataque («balones a…») */
  goTo?: string | null;
  /** Peso de cada jugada de la pizarra en este sistema (id → 0–50, en la misma escala que `plays`) */
  ownWeights?: Record<string, number>;
  /** Las mismas jugadas con su dibujo y su dominio: es lo que recibe el motor (ver board.ts) */
  own?: OwnPlay[];
}

/** Cambio automático de sistema según el momento del partido (el primero que se cumpla manda) */
export interface GamePlanRule {
  when: 'perdiendo' | 'ganando' | 'final_igualado';
  /** Diferencia de puntos: perdiendo/ganando por al menos tanto; en el final igualado, como mucho tanto */
  margin: number;
  /** Desde qué cuarto se aplica (el final igualado es siempre en los 3 últimos minutos del 4.º o la prórroga) */
  fromPeriod: number;
  tactic: Tactic;
}

/** Estado del equipo antes del partido. Todo es opcional: sin datos, el motor usa valores neutros. */
export interface TeamMods {
  /** Riesgo de lesión de cada jugador por cada 40 minutos en pista (0–1). Sin datos no hay lesiones en el partido */
  injury?: Record<string, number>;
  /** Dominio del sistema de juego, 0–1 (0,5 = neutro) */
  familiarity?: number;
  /** Ambiente del vestuario, 0–1 (0,5 = neutro) */
  lockerRoom?: number;
  /** Química de cada pareja de jugadores, 0–1, con clave "idA|idB" ordenada */
  pairChem?: Record<string, number>;
  /** Energía inicial de cada jugador, 0–1 (por defecto 1) */
  energy?: Record<string, number>;
  /** Dominio de cada sistema por jugador, 0–1: sistema → jugador → dominio. Manda sobre `familiarity` */
  playerFam?: Record<string, Record<string, number>>;
  /** Preparación específica del partido en los entrenamientos, 0–1 */
  prep?: number;
  /** Minutos que se quieren para cada jugador (según su rol): el asistente reparte la rotación con ellos */
  minutes?: Record<string, number>;
  /** Carácter en los finales apretados: +1 clutch, −1 se encoge */
  clutch?: Record<string, number>;
  /** Líderes: con ellos en pista el equipo está más cohesionado */
  leaders?: string[];
  /** Cohesión ya calculada, 0–1, para los equipos de los que no se llevan los entrenamientos ni los minutos juntos. Manda sobre lo anterior */
  cohesion?: number;
}

export interface Team {
  id: string;
  name: string;
  short: string;
  players: Player[];          // plantilla convocada (hasta 12)
  starters: string[];         // ids de los 5 titulares
  tactic: Tactic;
  mods?: TeamMods;
  /** Instrucciones individuales por id de jugador */
  instructions?: Record<string, PlayerInstructions>;
  /** Plan de partido: cambios de sistema automáticos según el marcador y el momento */
  plans?: GamePlanRule[];
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface PlayerLine {
  playerId: string;
  name: string;
  seconds: number;
  /** Segundos en puestos que no son el suyo */
  off?: Partial<Record<Position, number>>;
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

/** De dónde salen los puntos y otros datos de equipo */
export interface TeamExtra {
  /** Puntos en la zona, al contraataque, tras rebote ofensivo, tras pérdida del rival y del banquillo */
  paint: number; fast: number; second: number; offTo: number; bench: number;
  /** Mayor ventaja y mejor parcial (puntos seguidos) */
  maxLead: number; bestRun: number;
}

export interface TeamLine {
  teamId: string;
  name: string;
  pts: number;
  possessions: number;
  quarters: number[];
  players: PlayerLine[];
  extra?: TeamExtra;
  /** Jugadas de la pizarra: veces que se ha buscado cada una, las que han salido como estaban dibujadas y los puntos */
  own?: Record<string, { name: string; n: number; clean: number; pts: number }>;
  /** Segundos jugados juntos por cada pareja ("idA|idB") */
  pairSeconds?: Record<string, number>;
  /** Cada quinteto que ha estado en pista ("idA|idB|…", ordenados): segundos, puntos a favor y en contra y posesiones de ataque y de defensa */
  fives?: Record<string, FiveLine>;
}
export interface FiveLine { s: number; pf: number; pa: number; n: number; d: number }

export type ShotType = 'rim' | 'post' | 'mid' | 'three';

/** Lo que ha pasado en una jugada, para pintarla en la pista y para la carta de tiro */
export interface EventDetail {
  /** Tiro, libres, rebote, pérdida, falta, cambio, tiempo muerto, lesión, intercambio de puestos o decisión del banquillo */
  k: 'shot' | 'ft' | 'reb' | 'to' | 'foul' | 'sub' | 'timeout' | 'injury' | 'swap' | 'bench';
  /** Protagonista: el que tira, rebotea, pierde el balón, hace la falta o entra en pista */
  p?: string;
  /** Asistente, ladrón o taponador */
  a?: string;
  /** Rival: defensor del tiro, el que recibe la falta; en un cambio, el que sale */
  o?: string;
  play?: PlayType | 'transition' | 'putback';
  /** Jugada de la pizarra que se ha jugado (id), si ha salido como estaba dibujada */
  own?: string;
  shot?: ShotType;
  /** Metros desde el centro (x, −7,5 a 7,5) y desde la línea de fondo (y, 0 a 14) del aro que se ataca */
  x?: number; y?: number;
  made?: boolean;
  /** Probabilidad de que entrara ese tiro (para distinguir un buen tiro fallado de uno forzado) */
  q?: number;
  pts?: number;
  dunk?: boolean;
  blocked?: boolean;
  /** Canasta con falta */
  and1?: boolean;
  /** Tiros libres anotados y lanzados, y uno a uno («101» = falla el segundo) */
  n?: [number, number];
  s?: string;
  /** Rebote ofensivo o falta en ataque */
  off?: boolean;
}

export interface GameEvent {
  period: number;
  clock: number;      // segundos restantes del periodo
  teamId: string;
  text: string;
  score: [number, number];
  d?: EventDetail;
  /** Inercia tras la jugada, de −100 (visitante lanzado) a 100 (local lanzado) */
  m?: number;
}

export interface GameResult {
  seed: number;
  home: TeamLine;
  away: TeamLine;
  events: GameEvent[];
  periods: number;
  /** Jugadores que se han lesionado durante el partido */
  injuries?: string[];
  /** Cambios de líder y empates en el marcador */
  leadChanges?: number;
  ties?: number;
}

/** Para qué se pide el tiempo muerto */
export type TimeoutPlan = 'jugada' | 'defensa' | 'calma' | 'descanso';
/** Voces desde la banda: duran un par de minutos y no se pueden encadenar */
export type OrderKind = 'defensa' | 'correr' | 'calma' | 'aro' | 'triple' | 'animo';
/** Última jugada: agotar el reloj, tirar pronto, buscar el triple o ir dentro */
export type FinalKind = 'ultimo' | 'rapido' | 'triple' | 'dentro';
/** Última defensa: falta para parar el reloj, impedir el triple o cerrar el aro */
export type FinalDefense = 'falta' | 'triple' | 'aro';
