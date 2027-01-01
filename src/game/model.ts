// Modelo de una partida de BKBALL MANAGER. Todo es JSON serializable.
import type { Attributes, FinalDefense, FinalKind, OrderKind, Player, PlayerInstructions, Tactic, Team, TimeoutPlan } from '../engine/types.js';
import type { OwnPlay } from '../engine/board.js';
import type { PastSeason } from '../data/schema.js';
import type { CountryId } from './countries.js';
import type { LeagueId, LeagueStage, PoolId } from './leagues.js';

export type Nationality = 'ESP' | 'UE' | 'EXT'; // español, comunitario, extracomunitario

/** Rol prometido al firmar */
export type ContractRole = 'estrella' | 'titular' | 'rotacion' | 'proyecto' | 'suplente';

export interface Contract {
  salary: number;   // euros netos por temporada
  years: number;    // temporadas restantes, incluida la actual
  clause?: number;  // cláusula de rescisión
  /** Rol prometido en la negociación (solo los contratos negociados por el usuario) */
  role?: ContractRole;
  /** Año más al terminar: a elección del club o del jugador («2+1») */
  option?: 'none' | 'club' | 'player';
  /** El club ya decidió ejercer su opción */
  optionExercised?: boolean;
  /** Bonus por clasificarse para los playoffs y por cada título */
  bonusPlayoffs?: number;
  bonusTitle?: number;
  signedOn?: string;
  /** Contrato temporal: se acaba ese día (años = 1) y, si cubre una lesión, a quién */
  until?: string;
  forId?: string;
}

/** Movimiento del mercado: fichajes, traspasos, cesiones, bajas y renovaciones de todos los clubes */
export interface MarketMove {
  id: string; date: string; season: number;
  kind: 'fichaje' | 'traspaso' | 'clausula' | 'cesion' | 'temporal' | 'baja' | 'renovacion';
  playerId: string; name: string; pos: number; age: number; ovr: number;
  /** Clubes de origen y destino (null: agente libre) */
  from: string | null; to: string | null; fromName?: string | null; toName?: string | null;
  fee?: number; salary?: number; years?: number; until?: string;
}

/** Un club de la máquina va detrás de un jugador: sale en la prensa como rumor y puede acabar en fichaje */
export interface Pursuit {
  id: string; clubId: string; playerId: string;
  /** Club del jugador al empezar (null: libre). Si cambia, el interés se acaba */
  from: string | null;
  kind: 'libre' | 'temporal' | 'traspaso' | 'clausula';
  why: 'lesion' | 'relevo' | 'mejora' | 'oportunidad' | 'sustituto';
  since: string; due: string;
  forId?: string; until?: string;
  fee?: number; salary: number;
  /** Ya ha salido en la prensa */
  rumour?: boolean;
}

/** Pago aplazado de un traspaso */
export interface Payable { id: string; clubId: string; concept: string; amount: number; due: string }

/** Otro club paga la cláusula de un jugador del usuario: hay unos días para convencerle */
export interface ClauseRaid { newsId: string; playerId: string; clubId: string; fee: number; salary: number; until: string }

export interface SeasonStats {
  gp: number; min: number; pts: number; reb: number; ast: number;
  stl: number; blk: number; tov: number;
  fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  pir: number;
}

/** Lo que se pacta en una cesión */
export interface LoanDeal {
  since: string;
  /** Parte del sueldo (0–100) que paga el club que lo recibe; el resto, su dueño */
  share: number;
  /** Papel (y minutos) que le promete el club que lo recibe */
  role: ContractRole;
  fee: number;
  /** Compra al acabar: opción del que lo recibe u obligación, y por cuánto */
  buy?: { kind: 'opcion' | 'obligacion'; price: number };
  /** Su dueño lo puede recuperar durante la temporada */
  recall: boolean;
  /** Meses en los que no se han cumplido los minutos y si ya se ha avisado este mes */
  broken?: number;
}

/** Interés público por un jugador de otro club y cómo va la presión para que le dejen salir (pressure.ts) */
export interface Courtship {
  id: string; playerId: string; clubId: string; since: string;
  stage: 'anunciado' | 'halagado' | 'presiona' | 'rebelde' | 'vendible';
  /** Día en el que pasa algo */
  next: string;
  /** Presión sobre su club, 0–100, y negativas que ya ha dado */
  heat: number; refusals: number;
  /** Reuniones tuyas con su agente */
  pushes: number; pushed?: string;
  /** Se ha llegado a plantar */
  rebel?: boolean;
  /** Precio en el que se planta el club cuando abre la puerta */
  price?: number;
  log: { date: string; text: string }[];
}
/** Otro club que ha dicho en público que quiere a uno de tus jugadores */
export interface Suitor { playerId: string; clubId: string; on: string; pull: number; fee: number }

/** Fichaje cerrado ahora para la temporada siguiente (futures.ts) */
export interface FutureDeal {
  id: string; playerId: string; clubId: string; from: string | null; signed: string; season: number;
  kind: 'libre' | 'traspaso';
  salary: number; years: number; role?: ContractRole; option?: 'none' | 'club' | 'player';
  bonusPlayoffs?: number; bonusTitle?: number; clause?: number;
  fee?: number; signingBonus?: number;
  /** Pago pendiente para cuando llegue */
  payId?: string;
}
/** Un club que negocia para el verano con un jugador tuyo que acaba contrato */
export interface Poach { playerId: string; clubId: string; until: string; salary: number }

export interface PlayerRecord extends Player {
  potential: number;          // techo (oculto en la interfaz)
  nationality: Nationality;
  homegrown: boolean;         // jugador de formación (en España) o nacional (en las demás ligas): cuenta para el cupo
  /** País donde se formó, si no es el suyo */
  formedIn?: string;
  teamId: string | null;      // null = agente libre
  contract: Contract | null;
  morale: number;             // 0–100
  condition: number;          // estado físico entre partidos, 0–100 (100 = fresco)
  fatigue: number;            // cansancio acumulado por jugar mucho y seguido, 0–100: limita el estado físico máximo
  passport?: boolean;
  /** Trámite de nacionalidad en curso, temporada del último intento fallido y país por el que es seleccionable como nacionalizado */
  natProcess?: import('./naturalization.js').NatProcess;
  natFailed?: number;
  /** En la lista de transferibles (desde cuándo, y si ya se avisó de que nadie lo quiere) */
  listed?: { since: string; warned: boolean };
  naturalized?: string;
  ovrSeasonStart?: number;
  /** Atributos al empezar la temporada, para ver la evolución en Entrenamiento */
  attrsSeasonStart?: Attributes;
  /** Programa para aprender otro puesto (conversion.ts) */
  convert?: import('./conversion.js').Conversion;
  /** Lo que ha aprendido de otros puestos, 0–1 */
  posSkill?: Partial<Record<import('../engine/types.js').Position, number>>;
  /** Techo con el que empezó, antes de las revisiones */
  firstPotential?: number;
  /** Revisiones de su proyección, de la última a la primera (projection.ts): solo de los tuyos y los que sigues */
  outlook?: import('./projection.js').OutlookChange[];
  /** Media (1–100) al cierre de cada mes, para ver la evolución: [AAAA-MM, media] */
  track?: [string, number][];
  /** Plan individual: enfoque propio (sin él, el del equipo) y carga de trabajo */
  plan?: { focus?: TrainingFocus; load?: TrainingLoad; restUntil?: string };
  /** Último aviso del cuerpo técnico sobre este jugador (para no repetirlo) */
  lastNotice?: string;
  /** Cedido por otro club (también extranjero) hasta el final de esa temporada, y lo que se pactó */
  loan?: { from: string; until: number; deal?: LoanDeal };
  /** Llegó al club ese día (para la adaptación) */
  joined?: string;
  /** Lo que le ha pasado últimamente y aún pesa en su ánimo (mood.ts) */
  moodEvents?: import('./mood.js').MoodEvent[];
  /** Última charla a solas, su mentor, y hasta cuándo está apartado por disciplina */
  lastTalk?: string;
  mentor?: string;
  benched?: string;
  /** Club de cuya cantera salió: no gasta inscripción en él */
  academy?: string;
  /** Quiere marcharse (desde cuándo) y desde cuándo está muy descontento */
  wantsOut?: string;
  lowSince?: string;
  youth?: boolean;            // en la cantera o el filial (no cuenta en la plantilla del primer equipo)
  injury?: import('./injuries.js').Injury;
  /** Todas sus lesiones, de la más antigua a la última (la actual también está) */
  injuries?: import('./injuries.js').PastInjury[];
  /** Forma física y carga de las últimas semanas (fitness.ts). Ausente: en forma normal */
  fit?: import('./fitness.js').Fit;
  /** Último aviso por estar corto de forma */
  fitNotice?: string;
  /** Último cambio de papel en la plantilla */
  roleChanged?: string;
  /** Convocado con su selección en la ventana FIBA en curso */
  callUp?: { country: string; until: string };    // valoración global al empezar la temporada (para ver su evolución)         // extracomunitario con pasaporte comunitario o Cotonou (no ocupa plaza de extracomunitario)
  form: number;               // racha de rendimiento, −10 (muy mala) a +10 (excelente)
  rapport: number;            // relación con el entrenador, 0–100
  recentPir: number[];        // valoración de los últimos partidos (máx. 5)
  country?: string;           // país tal como figura en la base de datos
  /** Juega en un club extranjero (id x-...): no tiene club en la liga, pero tampoco es agente libre */
  abroad?: { clubId: string };
  dorsal?: number;
  /** Rasgos de personalidad fijados a mano (si no, salen de su identidad: personality.ts) */
  traits?: string[];
  /** Rol que le da el entrenador en la plantilla (si no, el prometido en el contrato o el que le corresponde) */
  squadRole?: ContractRole;
  /** Minutos de los últimos partidos */
  recentMin?: number[];
  /** Retrato del banco generado que le tocó (archivo relativo a assets/portraits/generated) */
  portrait?: string;
  /** Lo has elegido tú: el reparto automático no lo toca */
  portraitPicked?: boolean;
  /** Último aviso de que está encantado con sus minutos */
  lastPraise?: string;
  /** Dominio de los sistemas de su club (0–100 por id de sistema). Si cambia de club, empieza de cero */
  tacticFam?: { clubId: string; sys: Record<string, number> };
  // ---- Filial (0.31) ----
  /** Liga U: estadísticas de la temporada, valoración de los últimos partidos, minutos y partidos del mes y temporadas anteriores */
  uStats?: SeasonStats;
  uRecent?: number[];
  uMonth?: [number, number];
  uHistory?: { season: number; team: string; gp: number; min: number; pts: number; reb: number; ast: number; pir: number }[];
  /** Del filial, pero entrena con el primer equipo y se le puede convocar */
  linked?: boolean;
  /** Del primer equipo: si baja a jugar con el filial (sin valor, lo decide el cuerpo técnico) */
  withFilial?: boolean;
  /** Minutos que se le quieren dar en el filial (sin valor, los que se gane) */
  filialRole?: FilialRole;
  /** Día en que jugó por primera vez con el primer equipo (los de la cantera) */
  debut?: string;
  stats: SeasonStats;         // temporada actual
  /** La misma temporada, por competición y con más detalle (lines.ts) */
  lines?: Record<string, import('./lines.js').CompLine>;
  /** Temporadas anteriores: las reales de antes de empezar y las jugadas en la partida */
  history: PastSeason[];
}

export type FilialRole = 'protagonista' | 'rotacion' | 'poco';

/** Fases de la Liga U: 1 primera, 2 cruces de diciembre, 3 segunda, 4 cruces por la final a seis, 5 cuartos, 6 semifinales, 7 final y 8 terminada */
export type LigaUStage = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export interface UFixture {
  id: string; stage: LigaUStage; group?: 'A' | 'B'; round: number; date: string;
  homeId: string; awayId: string; neutral?: boolean;
  result?: { home: number; away: number; ot?: boolean };
  /** Acta guardada (solo los partidos del filial del usuario) */
  gameId?: string;
}
/** Liga U (sub-22) de la temporada: los equipos se identifican por su club */
export interface LigaU {
  season: number; stage: LigaUStage;
  names: Record<string, string>;
  /** Grupos de la fase en curso y clasificación final de cada fase */
  groups: { A: string[]; B: string[] };
  first?: { A: string[]; B: string[] };
  second?: { A: string[]; B: string[] };
  fixtures: UFixture[];
  champion?: string; runnerUp?: string;
}
export interface LigaUEdition {
  season: number; champion: { id: string; name: string }; runnerUp: { id: string; name: string };
  user?: { clubId: string; name: string; place: number; won: number; lost: number };
  /** De qué país es, si no es España */
  country?: CountryId;
}

export interface ClubRecord {
  /** Capitán nombrado por el entrenador (sin él, el de más peso) */
  captain?: string;
  /** Instrucciones individuales de los jugadores del usuario */
  instructions?: Record<string, PlayerInstructions>;
  /** Convocatoria elegida a mano por el usuario (ids, hasta 12); sin ella, automática */
  squad?: string[];
  id: string;
  /** Liga en la que juega (sin valor: Liga Endesa) y partidos de liga en casa esta temporada */
  league?: LeagueId;
  homeGames?: number;
  name: string;
  short: string;
  city: string;
  color: string;
  level: number;              // nivel deportivo de referencia (para la IA)
  prestige: number;           // 1–100
  salaryBudget: number;       // presupuesto salarial anual fijado por la junta
  balance: number;            // caja
  sponsorIncome: number;      // por temporada
  /** Patrocinador principal con contrato (solo el club del usuario) y valor de mercado del patrocinio */
  sponsor?: import('./sponsors.js').SponsorDeal;
  sponsorValue?: number;
  tvIncome: number;           // por temporada
  arenaCapacity: number;
  arenaName?: string;
  /** Se le ha ido un jugador importante y busca a otro para su puesto (solo los clubes de la máquina) */
  vacancy?: { pos: import('../engine/types.js').Position; level: number; name: string; to: string | null; since: string };
  /** Con qué plan jugó su último partido contra ti */
  lastPlan?: { date: string } & import('./rival.js').PlanKey;
  /** Pretemporada: cuándo vuelve de vacaciones, hasta cuándo trabaja y su primer partido oficial */
  pre?: { season: number; start: string; end: string; first: string };
  ticketPrice: number;        // precio medio de entrada
  fanBase: number;            // abonados/afición potencial
  tactic: Tactic;
  starters: string[];
  boardConfidence: number;    // 0–100
  objective: Objective;
  familiarity: number;        // dominio del sistema de juego actual, 0–100
  autoRest?: boolean;         // dar descanso automático a los titulares muy cansados
  // ---- Economía (0.6) ----
  transferBudget: number;     // presupuesto de fichajes (traspasos y primas) que permite la junta
  seasonTickets?: number;     // abonados de la temporada
  seasonTicketPrice?: number; // precio del abono de temporada (17 partidos de liga)
  stSeason?: number;          // temporada en la que se hizo la campaña de abonos
  fanMood?: number;           // ánimo de la afición, 0–1
  ownerSupport?: number;      // aportación anual de la entidad o del propietario
  ambition?: number;          // gasto en plantilla al que aspira el club (la entidad lo cubre si faltan ingresos)
  /** Cuánto se multiplica ese gasto el próximo verano: los que estrenan la Euroliga invierten para competir */
  investment?: number;
  /** Jugadores inscritos en la temporada (máximo 20) */
  inscribed?: { season: number; ids: string[] };
  ledger?: { season: number; items: Partial<Record<import('./economy.js').FinCat, number>> };
  budgetPlan?: { season: number; income: number; fixed: number };
  // ---- Finanzas en profundidad (0.27) ----
  /** Cuentas mes a mes (solo el club del usuario) y cierre de las temporadas anteriores (todos) */
  books?: import('./economy.js').MonthBook[];
  closedSeasons?: import('./finance.js').SeasonBook[];
  /** Precios distintos para partidos grandes, europeos y de playoff; sin valor, el de referencia */
  prices?: { grande?: number; europa?: number; playoff?: number };
  /** Patrocinadores secundarios (solo el club del usuario) */
  partners?: import('./sponsors.js').PartnerDeal[];
  /** Ingresos propios previstos el verano anterior, para repartir la mejora */
  ownIncome?: number;
  bankLoans?: import('./finance.js').BankLoan[];
  /** Crisis de caja: desde cuándo y si la junta ha bloqueado los fichajes */
  crisis?: { since: string; months: number; blocked: boolean; until?: string };
  campaigns?: { key: import('./finance.js').CampaignKey; start: string; until: string; used?: boolean }[];
  teamBonus?: { season: number; goal: import('./finance.js').BonusGoal; amount: number };
  boardAsk?: { last: string };
  /** Temporada en la que ya se preguntó por el precio de los abonos */
  stAsked?: number;
  /** Temporada en la que los capitanes ya preguntaron por las primas */
  bonusAsked?: number;
  resultBonus?: number;
  gate?: { season: number; games: number; total: number }; // asistencia acumulada en liga regular       // efecto de la última temporada en patrocinio y afición
  facilities?: { training: number; youth: number; commercial: number };
  // ---- Club (0.7) ----
  /** Enfoque e intensidad generales (los usan los días «automáticos» del plan semanal) */
  training?: { focus: TrainingFocus; intensity: TrainingIntensity };
  // ---- Entrenamiento y sistemas (0.12) ----
  /** Plan semanal, de lunes a domingo */
  week?: import('./training.js').DayPlan[];
  weekTemplates?: import('./training.js').WeekTemplate[];
  /** Lo entrenado desde la última evolución mensual */
  trainLog?: { days: number; dev: number; focus: Partial<Record<TrainingFocus, number>> };
  /** Preparación del próximo partido (fecha del partido y nivel 0–1) */
  prep?: { date: string; level: number };
  /** Sistemas de juego; `tactic` es siempre la copia del activo */
  systems?: import('./systems.js').TacticSystem[];
  activeSystem?: string;
  gamePlan?: import('./systems.js').PlanRule[];
  /** Listas de quinteto y convocatoria del usuario; `starters` y `squad` son la copia de la elegida */
  lineups?: import('./lineups.js').LineupList[];
  activeLineup?: string;
  /** Lista asignada a cada tipo de partido, y la elegida a mano para un partido concreto */
  lineupUse?: Partial<Record<import('./lineups.js').LineupUse, string>>;
  lineupPick?: { fixture: string; list: string };
  /** Última lista sin partidos asignados que eligió el usuario: juega lo que no tiene lista propia */
  lineupBase?: string;
  projects?: FacilityProject[];
  arenaBase?: number;         // aforo original (las ampliaciones tienen un límite)
  pairMinutes: Record<string, number>; // minutos jugados juntos por cada pareja de jugadores ("idA|idB")
}

export type TrainingLoad = 'descanso' | 'normal' | 'extra';
export type TrainingFocus = 'equilibrado' | 'tiro' | 'defensa' | 'fisico' | 'creacion' | 'tactica';
export type TrainingIntensity = 'suave' | 'normal' | 'intensa';
export type FacilityKind = 'training' | 'youth' | 'commercial' | 'arena';
export interface FacilityProject { id: string; kind: FacilityKind; target: number; cost: number; paid: number; start: string; end: string }
export type StaffRole = 'assistant' | 'fitness' | 'youth' | 'doctor';
export interface StaffMember { id: string; name: string; age: number; role: StaffRole; quality: number; salary: number }

export type Objective = 'title' | 'playoffs' | 'midtable' | 'avoidRelegation';

export interface GameScore {
  home: number;
  away: number;
  gameId: string;
  ot: boolean;
}

/** Competición de un partido: liga, supercopa, copa (del Rey o España FEB) o competición europea */
export type CompId = 'amistoso' | 'liga' | 'super' | 'copa' | 'cfeb' | 'EL' | 'EC' | 'BCL';

export interface Fixture {
  id: string;
  comp?: CompId;              // sin valor = liga (partidas antiguas)
  /** Liga a la que pertenece un partido de `comp: 'liga'` (sin valor: Liga Endesa) */
  league?: LeagueId;
  round: number;              // jornada (1–34) o número de partido de serie
  date: string;               // ISO yyyy-mm-dd
  homeId: string;
  awayId: string;
  phase: 'regular' | 'playoff' | 'group' | 'ko';
  seriesId?: string;
  neutral?: boolean;          // sede neutral (Copa, Final Four)
  group?: string;             // grupo en competiciones con fase de grupos
  stage?: number;             // fase de la competición a la que pertenece
  label?: string;             // "Grupo B, jornada 3", "Cuartos de final, partido 2"
  /** Asistencia y entradas sueltas vendidas (se fijan al jugarse) */
  crowd?: { attendance: number; walk: number };
  result?: GameScore;
}

export interface Series {
  id: string;
  league?: LeagueId;
  /** PI: play-in (del 7.º al 10.º, por las dos últimas plazas de los playoffs) */
  stage: 'PI' | 'QF' | 'SF' | 'F';
  highSeed: string;
  lowSeed: string;
  bestOf: number;
  winsHigh: number;
  winsLow: number;
  winner?: string;
  /** Partido único en sede neutral (Final Four) */
  neutral?: boolean;
}

/** Club extranjero de una competición europea (la plantilla se genera cada temporada) */
export interface ForeignClub {
  /** Inversiones al dejar de simular la economía completa. Ausente en partidas antiguas. */
  investments?: {
    date: string;
    facilities?: ClubRecord['facilities'];
    arenaBase?: number;
    projects?: FacilityProject[];
    /** Caja y deuda con el banco al dejar de llevar sus cuentas */
    balance?: number;
    bankLoans?: ClubRecord['bankLoans'];
    /** Cantera guardada tal cual hasta que se vuelva al país */
    academy?: PlayerRecord[];
  };
  id: string;
  name: string;
  short: string;
  country: string;
  color: string;
  level: number;              // nivel deportivo (misma escala que los clubes de la liga)
  /** Ya recibió su plantilla real (solo una vez: luego evoluciona como el resto del mundo) */
  seeded?: boolean;
  /** Clubes por debajo de la primera división de su país: en cuál juegan. Con sus datos para cuando asciendan */
  league?: PoolId | LeagueId;
  /** Solo el nombre: no tiene jugadores (los de las segundas divisiones que no son la Segunda FEB) */
  bare?: boolean;
  /** Primera división en la que juega, si es una de las que se pueden jugar */
  top?: LeagueId;
  /** Nivel al que tiende con los años, si no es el de 2026: el de los clubes que han estado en el país donde se dirigía */
  norm?: number;
  size?: number;
  city?: string;
  arenaCapacity?: number;
  arenaName?: string;
}

export interface CompGroup {
  name: string;               // "A", "B"… o "Fase regular"
  clubIds: string[];
}

export interface CompSeries {
  id: string;
  round: string;              // "Cuartos de final"
  a: string;                  // mejor clasificado (factor cancha)
  b: string;
  bestOf: number;
  winsA: number;
  winsB: number;
  winner?: string;
  neutral?: boolean;
}

/** Cómo entra un club en la Euroliga desde 2027-28: con franquicia, con licencia de varios años, como finalista de la Eurocup o invitado */
export type ElWay = 'franquicia' | 'licencia' | 'eurocup' | 'invitacion';
/** Quién juega cada competición europea en una temporada. Se decide al acabar la anterior (euroleague.ts) */
export interface EuropePlan {
  season: number; EL: string[]; EC: string[]; BCL: string[];
  ways: Record<string, ElWay>;
  /** Los que se han quedado a las puertas, por orden: cubren las vacantes del verano */
  spare: string[];
  /** Clubes con franquicia en la Euroliga y con licencia hasta la temporada `until`: pasan de un reparto al siguiente */
  franchises: string[]; licences: { clubs: string[]; until: number };
}

export interface Competition {
  id: Exclude<CompId, 'liga'>;
  name: string;
  short: string;
  prestige: number;
  stage: string;              // fase actual, texto para la interfaz
  stageIndex: number;         // índice interno de la fase
  groups: CompGroup[];        // fase de grupos actual (vacía en eliminatorias)
  pastGroups: { stage: string; groups: CompGroup[] }[];
  series: CompSeries[];
  koDates: string[];          // fechas reservadas para las eliminatorias
  koCursor: number;
  champion?: string;
  runnerUp?: string;
  eliminated: Record<string, string>; // club → ronda en la que cayó
  /** Euroliga: clasificación final de la fase regular (decide el factor cancha) y, desde 2027-28, las conferencias y cómo entró cada club */
  table?: string[];
  conferences?: CompGroup[];
  ways?: Record<string, ElWay>;
  /** Ya se ha contado en el buzón el formato que llega la temporada siguiente */
  announced?: boolean;
}

/** Decisión tomada durante un partido en directo, en el momento (tick) en que se tomó */
export type LiveAction =
  | { at: number; type: 'sub'; side: 0 | 1; outId: string; inId: string }
  | { at: number; type: 'swap'; side: 0 | 1; aId: string; bId: string }
  | { at: number; type: 'timeout'; side: 0 | 1; plan?: TimeoutPlan; shooterId?: string; play?: OwnPlay }
  | { at: number; type: 'order'; side: 0 | 1; kind: OrderKind }
  | { at: number; type: 'final'; side: 0 | 1; kind: FinalKind; shooterId?: string; play?: OwnPlay }
  | { at: number; type: 'stand'; side: 0 | 1; kind: FinalDefense }
  | { at: number; type: 'ins'; side: 0 | 1; playerId: string; ins: PlayerInstructions }
  | { at: number; type: 'tactic'; side: 0 | 1; tactic: Tactic; keepPlan?: boolean }
  | { at: number; type: 'auto'; side: 0 | 1; on: boolean }
  | { at: number; type: 'plan'; side: 0 | 1; on: boolean }
  | { at: number; type: 'boost'; side: 0 | 1; deltas: Record<string, number> };

/** Partido en directo: se guarda la semilla, los equipos y las decisiones, y se reconstruye cuando hace falta */
export interface LiveState {
  fixtureId: string;
  /** Versión del motor con la que empezó: con otra no se puede reconstruir */
  engine?: number;
  seed: number;
  home: Team;
  away: Team;
  userSide: 0 | 1;
  ticks: number;
  actions: LiveAction[];
  /** Factor cancha y asistencia (se fijan al empezar) */
  edge?: number;
  attendance?: number;
  /** Estilo de la liga (los partidos de otras ligas que no son la Liga Endesa) */
  style?: import('../engine/engine.js').LeagueStyle;
  /** Última posesión decisiva en la que ya se paró el partido para preguntar */
  askedAt?: number;
  /** Ya se dio la charla del descanso */
  halftimeTalk?: { tone: string; reactions: { playerId: string; name: string; value: number; label: string }[] };
}

export interface NewsItem {
  id: string;
  date: string;
  title: string;
  body: string;
  kind: 'match' | 'board' | 'transfer' | 'season' | 'info' | 'medical' | 'staff' | 'player';
  read: boolean;
  /** Quién lo envía (junta, cuerpo médico, segundo entrenador...) */
  from?: string;
  /** Detiene el avance de días y se destaca en el buzón */
  important?: boolean;
  /** Decisión que tomar desde el buzón */
  decision?: Decision;
  /** Enlaces a lo relevante: ficha, informe, partido... (`to` es una ruta de la interfaz, p. ej. «jugador/r12») */
  links?: NewsLink[];
}
export interface NewsLink { label: string; to: string }

export interface Decision {
  type: 'bid' | 'rest' | 'minutes' | 'contracts' | 'prematch' | 'option' | 'job' | 'national' | 'listing' | 'clause' | 'leave' | 'temp' | 'discipline' | 'press' | 'restall' | 'partner' | 'crisis' | 'primas' | 'abonos' | 'filial' | 'strike' | 'loan' | 'loanbuy' | 'loanask' | 'pretemporada' | 'forma' | 'agente' | 'historia' | 'puesto';
  options: { key: string; label: string; hint?: string; link?: string }[];
  payload?: Record<string, string>;
  /** Opción elegida (o 'expired' si caducó) */
  resolved?: string;
  expires?: string;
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
  /** Informe de tu ayudante (partidos desde la 0.47) */
  report?: import('./matchReport.js').MatchReport;
  /** Partido de la Liga U */
  filial?: boolean;
  /** Dibujo de las jugadas de la pizarra que salen en `events`, tal y como eran ese día */
  drawn?: Record<string, import('../engine/board.js').BoardPlay>;
}

export interface PressItem {
  id: string;
  date: string;
  headline: string;
  body: string;
  tag: 'jugador' | 'equipo' | 'liga' | 'vestuario' | 'mercado';
  clubId?: string;
  playerId?: string;
  /** Rumor del mercado: medio que lo publica y fiabilidad (1–3) */
  outlet?: string;
  trust?: number;
}

export type Phase = 'chooseClub' | 'preseason' | 'regular' | 'playoffs' | 'offseason';

/** Eliminatoria de una liga de otro país. Los partidos, siempre con los puntos de `high` delante */
export interface AbroadSeries { stage: Series['stage']; high: string; low: string; bestOf: number; games: [number, number][]; winner?: string }
/** Liga de otro país: el orden de los clubes da el calendario, y `scores` los marcadores de cada jornada en ese orden */
export interface AbroadLeague { ids: string[]; scores: number[][]; /** Siguiente día de playoffs */ next?: string; po?: AbroadSeries[]; champion?: string }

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
  /** País donde se juega la partida: sus clubes van en `clubs` (sin valor: España) */
  country?: CountryId;
  finances: Record<string, FinanceEntry[]>; // solo se guarda el detalle del club del jugador
  games: Record<string, StoredGame>;
  /** Cuaderno de jugadas del entrenador (pizarra) */
  notebook?: import('./board.js').Notebook;
  /** Campeones de liga (sin `league`: Liga Endesa) */
  champions: { season: number; clubId: string; name: string; league?: LeagueId }[];
  /** En qué punto está cada liga de la temporada */
  stages?: Partial<Record<LeagueId, LeagueStage>>;
  /** Ascensos y descensos de cada verano */
  promotions?: { season: number; up: { from: string; to: string; clubId: string; name: string; how: string }[]; down: { from: string; to: string; clubId: string; name: string }[] }[];
  /** Conocimiento del jugador de BKBALL sobre cada jugador ajeno, 0–100 */
  knowledge?: Record<string, number>;
  scouts?: import('./scouting.js').Scout[];
  scoutPool?: import('./scouting.js').Scout[];
  /** Cuántos jugadores de cada nivel había el primer día (talent.ts mantiene el reparto con los años) */
  talent?: number[];
  assignments?: import('./scouting.js').ScoutAssignment[];
  scoutReports?: import('./scouting.js').ScoutReport[];
  /** Partidas de antes de la 0.36: desde cuándo se guardan las estadísticas de todos los partidos de Europa */
  linesFrom?: { season: number; date: string; /** Y los de antes ya se han completado */ filled?: boolean };
  /** Cuerpo técnico del club del usuario y técnicos libres */
  staff?: StaffMember[];
  staffPool?: StaffMember[];
  /** Ofertas de otros clubes por jugadores del usuario */
  offers?: { id: string; playerId: string; clubId: string; fee: number; date: string; expires: string; countered?: boolean }[];
  /** Mercado vivo: intereses en marcha de los demás clubes, movimientos, cláusulas y pagos aplazados */
  pursuits?: Pursuit[];
  moves?: MarketMove[];
  raids?: ClauseRaid[];
  payables?: Payable[];
  /** Intereses hechos públicos, relación con los demás clubes (−100 a 0) y clubes que han dicho en público que quieren a uno tuyo */
  courtships?: Courtship[];
  courtshipCooldown?: Record<string, string>;
  clubRelations?: Record<string, number>;
  suitors?: Suitor[];
  /** Fichajes cerrados para la temporada siguiente, clubes que negocian para el verano con los tuyos y jugadores a los que has dicho que te interesan */
  futures?: FutureDeal[];
  poaches?: Poach[];
  summerInterest?: Record<string, string>;
  /** Negativas a tus peticiones de cesión: cuántas y hasta cuándo no quieren volver a hablar */
  loanTalks?: Record<string, { tries: number; until?: string }>;
  /** Partido del jugador que se está jugando en directo */
  live?: LiveState;
  /** Último día para el que ya se aplicaron recuperación y pagos, y en el que se limpiaron las fichas de partidos antiguos */
  preparedDay?: string;
  prunedOn?: string;
  /** Charla previa al próximo partido (se aplica el día del partido) */
  talk?: { fixtureId: string; date: string; tone: string; boosts: Record<string, number>; reactions: { playerId: string; name: string; value: number; label: string }[] };
  /** Premios individuales por temporada */
  awards?: import('./awards.js').Award[];
  /** Previa del próximo partido del usuario: se confirma antes de jugarlo */
  prematch?: { fixtureId: string; confirmed: boolean };
  /** Negociaciones de contrato con agentes (abiertas y las últimas cerradas) */
  negotiations?: import('./negotiation.js').Negotiation[];
  /** Lista de seguimiento de jugadores */
  shortlist?: string[];
  /** Promesas de minutos hechas a jugadores (se revisan a los 30 días) */
  /** Planificador de plantilla a tres temporadas: uno o dos planes para comparar (planner.ts) */
  planner?: import('./planner.js').Planner;
  /** Lo que recuerdan de ti los agentes de los jugadores (agents.ts) */
  agents?: import('./agents.js').AgentBook;
  /** Historias abiertas y cerradas (stories.ts) */
  stories?: import('./stories.js').Stories;
  /** Entrenadores de los demás clubes y los que están sin equipo (coaches.ts) */
  coaches?: import('./coaches.js').Coach[];
  /** Pretemporada del usuario (preseason.ts) */
  preseason?: import('./preseason.js').Preseason;
  promises?: { playerId: string; date: string; minutes: number; kind?: 'minutos' | 'renovar' }[];
  /** Gestión del grupo: últimas reuniones y actividades, incidentes de disciplina y ruedas de prensa */
  people?: import('./people.js').PeopleState;
  /** Liga U de la temporada y ediciones anteriores */
  ligaU?: LigaU;
  ligaUPast?: LigaUEdition[];
  /** Campeonato de España Júnior: últimas ediciones */
  junior?: import('./junior.js').JuniorEdition[];
  /** Ofertas de patrocinadores secundarios sin contestar */
  partnerOffers?: import('./sponsors.js').PartnerOffer[];
  /** Ofertas de patrocinio principal pendientes */
  sponsorOffers?: import('./sponsors.js').SponsorDeal[];
  /** Carrera del entrenador */
  career?: import('./career.js').Career;
  /** Jugar en directo los partidos del jugador ('all') o simularlos ('off') */
  liveMode?: 'all' | 'off';
  /** Clasificación final de la liga regular de la temporada anterior (ids), para repartir plazas europeas, y la de las demás ligas */
  lastTable?: string[];
  lastTables?: Partial<Record<LeagueId, string[]>>;
  /** Cómo quedaron la temporada pasada las ligas de los demás países, y sus campeones (otherLeagues.ts) */
  foreignTables?: Partial<Record<LeagueId, string[]>>;
  /** Día desde el que se apuntan todas las lesiones (partidas de antes de la 0.41) */
  injuriesSince?: string;
  /** Con qué reglas se repartieron los retratos (portraits.ts) */
  portraitRule?: number;
  /** Las ligas de los demás países de esta temporada, jornada a jornada (abroadLeagues.ts) */
  abroadLeagues?: { season: number; leagues: Partial<Record<LeagueId, AbroadLeague>> };
  abroadChampions?: { season: number; league: LeagueId; clubId: string; name: string }[];
  /** Quién juega en Europa la temporada que viene (o la actual, una vez empezada): desde 2027-28 */
  europe?: EuropePlan;
  /** Clubes con licencia de Euroliga de los países en los que ya se ha dirigido */
  licenses?: Partial<Record<CountryId, string[]>>;
  /** Copa del Rey y competiciones europeas de la temporada en curso */
  comps: Competition[];
  /** Clubes extranjeros y sus plantillas de esta temporada */
  foreign: { clubs: Record<string, ForeignClub>; rosters: Record<string, Player[]> };
  /** Clubes españoles con licencia de Euroliga (se mantienen de una temporada a otra) */
  euroleagueLicenses: string[];
  /** Palmarés de copa y Europa (`country`: en qué país, las copas que no son españolas) */
  titles: { season: number; comp: CompId; clubId: string; name: string; country?: CountryId }[];
  /** Equipos de segunda división que pueden ascender (nombres para generar) */
  secondDivision: { city: string; name: string; short: string; color: string; level?: number }[];
  /** Primera FEB de las partidas anteriores a la 0.30 (solo resultados), hasta que acaba su temporada */
  feb?: import('./feb.js').FebState;
}

export const ROSTER_MAX = 18;
export const ROSTER_MIN = 10;
export const MATCHDAY_SQUAD = 12;
/** Cupos en liga y copa: mínimo de jugadores de formación en la convocatoria y máximo de extracomunitarios */
export const MIN_HOMEGROWN = 4;
export const MAX_NON_EU = 2;
