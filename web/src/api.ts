// Cliente de la API y formatos comunes.

export class ApiError extends Error {}

/** Últimas respuestas mientras nada haya cambiado: al abrir otra vez una pantalla se ve al momento, y se vuelve a pedir igualmente */
const recent = new Map<string, unknown>();
let epoch = 0;
export const cached = <T>(url: string | null): T | null => (url ? (recent.get(url) as T | undefined) ?? null : null);

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  // Cualquier cambio, al empezar y al terminar, deja viejas las respuestas guardadas y las que estén en camino
  const change = method !== 'GET';
  if (change) { recent.clear(); epoch++; }
  const asked = epoch;
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (change) { recent.clear(); epoch++; }
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Error ${res.status}`);
  if (!change && asked === epoch && url.startsWith('/api/saves/')) { recent.delete(url); recent.set(url, data); if (recent.size > 60) recent.delete(recent.keys().next().value!); }
  return data as T;
}

export const api = {
  get: <T>(url: string) => call<T>('GET', url),
  post: <T>(url: string, body: unknown = {}) => call<T>('POST', url, body),
  put: <T>(url: string, body: unknown) => call<T>('PUT', url, body),
  del: <T>(url: string) => call<T>('DELETE', url),
};

export const money = (v: number | null | undefined) => {
  if (v == null) return '—';
  const abs = Math.abs(v);
  const s = abs >= 1_000_000
    ? `${(v / 1_000_000).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M€`
    : `${Math.round(v / 1000).toLocaleString('es-ES')} mil €`;
  return s;
};

/** 30 jun 2027 */
export const dayText = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const longDate = (iso: string) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const shortDate = (iso: string) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Clase de color para un atributo 1–20 */
export const attrClass = (v: number) => (v >= 16 ? 'a-hi' : v >= 13 ? 'a-good' : v >= 9 ? 'a-mid' : 'a-low');

export const NAT: Record<string, string> = { ESP: 'España', UE: 'Comunitario', EXT: 'Extracomunitario' };
/** Nombre de cada liga que se puede jugar (para el historial de los jugadores, que solo guarda el identificador) */
export const LEAGUE_NAME: Record<string, string> = {
  acb: 'Liga Endesa', feb: 'Primera FEB', ita: 'Serie A', ger: 'Bundesliga', fra: 'Betclic Élite', gre: 'Liga griega', tur: 'Liga turca',
};

export const PHASE: Record<string, string> = {
  chooseClub: 'Elige club', preseason: 'Pretemporada', regular: 'Liga regular', playoffs: 'Playoffs', offseason: 'Fin de temporada',
};

// ---------- Tipos de la API ----------
/** Liga de la partida: «acb» es la Liga Endesa y «feb», la Primera FEB */
export interface LeagueRef { id: string; name: string; the: string; short: string; tier: number; country?: string; /** Último puesto con opciones de playoffs */ cut?: number }
/** Lo que cambia de un país a otro: el cupo de la convocatoria, las copas, las categorías inferiores y la división de la que salen los ascendidos (si se puede fichar en ella) */
export interface CountryRef {
  id: string; name: string; license: string; formed: string; quota: string;
  cup: { name: string; the: string; short: string; kind: 'mitad' | 'pokal' }; superCup: { name: string; the: string; short: string; played: boolean };
  junior: string; reserve: string; pool: { id: string; name: string } | null;
}
export interface ClubSummary {
  id: string; name: string; short: string; city: string; color: string; prestige: number; league: LeagueRef; rosterMax: number;
  salaryBudget: number; payroll: number; balance: number; arenaCapacity: number; ticketPrice: number; fanBase: number;
  boardConfidence: number; objective: string; position: number; rosterSize: number; transferBudget: number; strength?: number; arenaName?: string | null;
}
export interface TeamStatus {
  familiarity: number; starterChemistry: number; lockerRoom: number; condition: number; shape: number; fatigue?: number;
  quotas?: { homegrown: number; minHomegrown: number; nonEu: number; maxNonEu: number; /** El tope es por convocatoria, no por plantilla */ nonEuByMatch: boolean };
}
export type CompId = 'amistoso' | 'liga' | 'super' | 'copa' | 'cfeb' | 'EL' | 'EC' | 'BCL';
export interface FixtureSide { id: string; name: string; short: string; color: string; foreign: boolean; country?: string | null }
export interface FixtureView {
  id: string; date: string; round: number; phase: 'regular' | 'playoff' | 'group' | 'ko'; seriesId?: string | null;
  comp: CompId; compName: string; league?: string; label: string | null; neutral: boolean;
  home: FixtureSide; away: FixtureSide;
  result: { home: number; away: number; gameId: string; ot: boolean } | null;
}
export interface CompSummary {
  id: Exclude<CompId, 'liga'>; name: string; short: string; prestige: number; stage: string;
  champion: { id: string; name: string; short: string; color: string } | null; eliminatedIn: string | null; mine?: boolean;
}
export interface GroupRow { clubId: string; name: string; short: string; color: string; foreign: boolean; gp: number; w: number; l: number; pf: number; pa: number; diff: number }
/** Un club en la lista de los que juegan en Europa, y los de la Euroliga según cómo entran (`until`: última temporada de las licencias) */
export interface EuroClub { id: string; name: string; short: string; color: string; country: string }
export interface EuroEntry { until: number; playIn: number; groups: { way: 'franquicia' | 'licencia' | 'eurocup' | 'invitacion'; clubs: EuroClub[] }[] }
/** «2027-28» */
export const seasonText = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
/** Nombre corto de las competiciones europeas */
export const EUROPE: Record<string, string> = { EL: 'Euroliga', EC: 'Eurocup', BCL: 'BCL' };
export interface CompDetail extends CompSummary {
  groups: { name: string; table: GroupRow[] }[];
  pastGroups: { stage: string; groups: { name: string; table: GroupRow[] }[] }[];
  /** `note`: qué se juega en un partido del play-in; `seeds`: puesto de cada uno en la fase regular */
  rounds: { name: string; series: { round: string; note: string | null; seeds: [number, number] | null; a: FixtureSide; b: FixtureSide; winsA: number; winsB: number; bestOf: number; winner: string | null; score?: [number, number] | null }[] }[];
  conferences: { name: string; clubIds: string[] }[] | null;
  entry: EuroEntry | null;
  fixtures: FixtureView[];
  userClubId: string | null;
}

/** Una fase dentro de una frase: «en cuartos de final», «en la Final Four» */
export const inStage = (t: string) => (t.startsWith('Final Four') ? 'la ' + t.replace(/,.*$/, '') : t.toLowerCase());

/** Fecha y competición de un partido en texto corto: "Euroliga, jornada 12" */
export const fixtureLabel = (f: FixtureView) =>
  f.comp === 'liga' ? (f.phase === 'playoff' ? `Playoffs, partido ${f.round}` : `Jornada ${f.round}`) : (f.label ?? f.compName);

/** Nombre de una licencia: la de los que cuentan para el cupo depende del país (formación en España; italiano, alemán… en los demás) */
export const licenseName = (l: 'JFL' | 'COM' | 'EXT', c: CountryRef): string => (l === 'JFL' ? c.license : l === 'COM' ? (c.id === 'esp' ? 'Comunitario' : 'Extranjero comunitario') : 'Extracomunitario');
/** Etiqueta corta de cada licencia, y el nombre del cupo */
export const licenseTag = (l: 'JFL' | 'COM' | 'EXT', c: CountryRef): string => (l === 'JFL' && c.id !== 'esp' ? 'NAC' : l);
export const quotaName = (c: CountryRef): string => (c.id === 'esp' ? 'Formación' : c.formed);
/** Nombre corto de una competición, para las etiquetas del calendario */
export const compShort = (comp: string, c: CountryRef): string =>
  ({ ...EUROPE, amistoso: 'Amistoso', liga: 'Liga', copa: c.cup.short, super: c.superCup.short, cfeb: 'Copa', U: c.reserve } as Record<string, string>)[comp] ?? comp;
export interface State {
  /** Hay pretemporada que preparar o en marcha */
  preseason: boolean;
  id: string; managerName: string; season: number; date: string; phase: string;
  club: ClubSummary | null; status: TeamStatus | null; database: { id: string; name: string; real: boolean };
  nextFixture: FixtureView | null; lastFixture: FixtureView | null; unread: number;
  champions: { season: number; clubId: string; name: string; league?: string }[];
  /** Ligas que se juegan en la partida (de la primera división a la última) y en qué punto está la tuya */
  leagues: { id: string; name: string; the: string; short: string; tier: number; clubs: number }[];
  /** Primeras divisiones de otros países en las que se puede fichar, y país de la partida */
  abroadLeagues: { id: string; name: string; the: string; country: string }[]; country: CountryRef; leagueStage: 'regular' | 'playoffs' | 'done' | null;
  comps: CompSummary[];
  live: boolean;
  liveMode: 'all' | 'off';
  prematch: boolean; pending: number; rehire?: boolean;
  /** Jugadores que faltan para llegar al mínimo con el que se puede seguir */
  missing?: number;
  /** Los dos equipos del próximo partido y tu puesto tras cada jornada */
  matchup: { home: Standing | null; away: Standing | null; arena: string | null } | null; places: number[];
}
export interface Standing { place: number; w: number; l: number; last5: string }
export interface Injury { type: string; severity: 'leve' | 'moderada' | 'grave'; daysLeft: number }
/** Valor de un atributo tal como se conoce: exacto, horquilla [mín, máx] o desconocido (null) */
export type Shown = number | [number, number] | null;

export interface PlayerRow {
  /** Cedido por otro club (o tuyo en otro) */
  loan?: { from: string; fromShort: string | null } | null;
  listed?: boolean;
  shortlisted?: boolean;
  /** Informe de ojeo pedido sobre él */
  scoutJob?: { id: string; queued: boolean } | null;
  /** Del filial (y si entrena con el primer equipo) */
  youth?: boolean; linked?: boolean;
  id: string; name: string; pos: string; position: number; age: number; heightCm: number; nationality: string; /** Lo que se ve en las tablas: el país si es el de la liga (ITA), y si no, UE o EXT */ origin: string; homegrown: boolean;
  portrait: string | null;
  rating: Shown; ratingRaw: number; knowledge: number; own: boolean; morale: number; condition: number; form: number; formLabel: string; rapport: number;
  /** Forma física, y minutos que le convienen si está corto */
  shape: number; shapeLabel: string; loadLabel: string; safeMinutes: number | null;
  fatigue: number; fatigueLabel: string; license: 'JFL' | 'COM' | 'EXT'; injury?: Injury | null;
  posFit?: Record<number, { value: number; label: string }> | null;
  /** Club extranjero en el que juega */
  abroad?: { clubId: string; name: string; country: string | null } | null;
  teamId: string | null; teamShort: string | null; league?: string | null;
  salary: number | null; years: number | null; gp: number; min: number; pts: number; reb: number; ast: number; pir: number;
  attrs: Record<string, Shown>; asking?: number;
}
export interface PlayerDetail extends PlayerRow {
  /** Lleva un retrato generado que se puede cambiar */
  portraitChange: boolean;
  positionLong: string; potential: string;
  /** Aprender otro puesto (solo los de tu club) */
  convert: import('./pages/Conversion').Convert | null;
  /** Horquilla del techo (1–20) según el cuerpo técnico y cómo ha ido cambiando */
  outlook: { lo: number; hi: number; label: string; now: number; closed: boolean; mine: boolean; changes: { date: string; from: string; to: string; dir: -1 | 0 | 1; why: string }[] } | null;
  marketSalary: number | null; askingSalary: number | null;
  seasonChange: number | null; clause: number | null; clauseAgreed: boolean;
  positions: { position: number; name: string; value: number; label: string; natural: boolean }[] | null;
  transfer: { clause: number; value: number | null; onLoan: boolean } | null; scouting: { kind: 'player' | 'club'; queued?: boolean; daysLeft: number } | null;
  country: string | null; dorsal: number | null; recentPir: number[];
  history: { season: number; teamShort: string; league?: string; gp: number; min?: number; pts: number; reb: number; ast: number; pir: number; fg2?: number | null; fg3?: number | null; ft?: number | null;
    /** Club de esa temporada (nulo: jugó en esa liga, pero no consta dónde) */ club: { id: string | null; name: string } | null }[];
  /** Esta temporada, por competición */
  comps: { id: string; name: string; team: string; gp: number; min: number; pts: number; reb: number; ast: number; pir: number; fg2: number | null; fg3: number | null; ft: number | null }[];
  moves: import('./pages/MarketNews').Move[];
  injuries: { type: string; severity: 'leve' | 'moderada' | 'grave'; from: string; to: string | null; back: string | null; cause: 'partido' | 'entrenamiento' | 'seleccion' | null; expected: number; days: number; missed: number | null }[];
  /** Día desde el que se apuntan todas las lesiones, si la partida es anterior */
  injuriesSince: string | null; seasonStart: string;
  contractEnd: string | null; signedOn: string | null; joined: string | null; academy: string | null; formedIn: string | null; loanFrom: string | null; teamName: string | null;
  shooting: { fg2: number | null; fg3: number | null; ft: number | null };
  groups: { group: string; attrs: { key: string; label: string }[] }[];
  deal: { role: string | null; roleLabel: string | null; roleMinutes: number | null; option: 'none' | 'club' | 'player'; optionExercised: boolean; bonusPlayoffs: number; bonusTitle: number } | null;
  shortlisted: boolean; negotiating: boolean; youth: boolean;
  /** Con el filial, en la Liga U: esta temporada y las anteriores */
  filial: {
    team: string | null; season: { gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; pir: number; fg2: number | null; fg3: number | null; ft: number | null } | null;
    history: { season: number; team: string; gp: number; min: number; pts: number; reb: number; ast: number; pir: number }[]; linked: boolean; debut: string | null;
  } | null;
  /** Pedirlo cedido, fin de su contrato temporal y si ha pedido salir (los tuyos) */
  /** Club con el que ya ha firmado para la próxima temporada (de los tuyos) */
  nextClub: string | null; temporary: string | null; wantsOut: string | null;
  log: import('./pages/PlayerGames').GameLine[]; track: { ym: string; v: number }[];
  mood: import('./pages/LockerRoom').Mood | null; talk: import('./pages/LockerRoom').Talk | null;
  /** Estilo, tendencias y perfil en seis ejes (si se le conoce algo) */
  profile: { style: string; axes: { key: string; label: string; value: number; avg: number }[]; tendencies: { label: string; value: number; text: string }[] } | null;
  traits: { key: string; label: string; text: string; good: boolean }[] | null;
  awards?: { season: number; label: string; detail: string }[];
  naturalized?: string | null;
  market?: { listed: boolean; since: string | null; level: 'ninguno' | 'bajo' | 'medio' | 'alto'; clubs: string[]; releaseCost: number } | null;
  naturalization?: {
    years: number; failed: boolean;
    process: { route: 'residencia' | 'carta'; started: string; until: string; chance: number } | null;
    routes: Record<'residencia' | 'carta', { label: string; days: number; cost: number; chance: number; ok: boolean; why: string }>;
  } | null;
  squadRole: { role: string; label: string; minutes: number; status: string; recent: number[] } | null;
}
export interface Tactic {
  id?: string; name?: string;
  pace: number; shotBias: number; offRebFocus: number; defPressure: number; plays: Record<string, number>;
  defense?: 'individual' | 'zona23' | 'zona32' | 'zona131'; pnrCoverage?: 'drop' | 'hedge' | 'switch' | 'blitz'; fullCourt?: number;
  clock?: 'normal' | 'agotar' | 'rapido'; fouls?: 'normal' | 'evitar' | 'tactica';
  defFocus?: 'equilibrada' | 'cerrar_zona' | 'negar_triple'; rotation?: 'corta' | 'normal' | 'larga'; goTo?: string | null;
  /** Peso de cada jugada de la pizarra (id → 0–50), en la misma escala que `plays` */
  ownWeights?: Record<string, number>;
}
export type PlanWhen = 'perdiendo' | 'ganando' | 'final_igualado';
export interface PlanRule { when: PlanWhen; margin: number; fromPeriod: number; systemId: string }
export interface TacticSystem { id: string; name: string; tactic: Tactic; familiarity: number }
/** Instrucciones individuales de un jugador */
export interface PlayerInstructions {
  shots?: -1 | 0 | 1; zone?: 'auto' | 'dentro' | 'triple'; creator?: boolean; crash?: boolean;
  defense?: 'conservadora' | 'normal' | 'agresiva'; mark?: string | null;
}
type Opt = { key: string; label: string; text: string };
export interface TacticOptions {
  plays: Opt[]; defense: Opt[]; pnrCoverage: Opt[];
  clock: Opt[]; fouls: Opt[]; defFocus: Opt[]; rotation: Opt[]; planWhen: Opt[];
}
export interface TacticData {
  tactic: Tactic; starters: string[]; familiarity: number; autoRest: boolean;
  systems: TacticSystem[]; activeSystem: string; gamePlan: PlanRule[]; maxSystems: number; maxPlanRules: number;
  playerFam: Record<string, { newcomer: boolean; sys: Record<string, number> }>;
  instructions: Record<string, PlayerInstructions>; options: TacticOptions;
  squad: string[] | null; matchSquad: string[]; matchStarters: string[];
  rules: { size: number; min: number; maxNonEu: number; minHomegrown: number };
  lineups: LineupsData;
}
export type LineupUse = 'liga' | 'modestos' | 'copa' | 'europa';
/** Listas de quinteto y convocatoria: la elegida, cuándo entra cada una y la del próximo partido */
export interface LineupsData {
  max: number; active: string; quotas: boolean; spare: string; modest: string[];
  lists: { id: string; name: string; uses: LineupUse[]; auto: boolean }[];
  gone: { name: string; by: string | null }[];
  uses: { key: LineupUse; label: string; list: string | null }[];
  next: { list: string; why: 'elegida' | 'asignada' | 'resto'; use: LineupUse; rival: string; date: string; comp: string; now: boolean } | null;
}
export interface PressItem { id: string; date: string; headline: string; body: string; tag: string; clubShort: string | null; clubColor: string | null; playerId?: string }
export interface DatabaseInfo { id: string; name: string; description: string; real: boolean; country: string; leagues: { id: string; name: string; clubs: number }[]; clubs: number; players: number; source: string }
export interface NewsItem { id: string; date: string; title: string; body: string; kind: string; read: boolean }

/** Variables CSS del color de un club, con texto legible encima */
export function clubVars(color: string): Record<string, string> {
  const hex = color.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return { '--club': color, '--club-ink': lum > 0.4 ? '#17202b' : '#ffffff' };
}

/** Promedio con un decimal y coma: 14,3 */
/** Altura en metros, con coma: 1,98 */
export const metres = (cm: number) => (cm / 100).toFixed(2).replace('.', ',');
export const avg = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
