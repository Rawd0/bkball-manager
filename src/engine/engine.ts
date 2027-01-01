// Motor de partido posesión a posesión de BKBALL MANAGER.
// Cada posesión: (transición) → pérdida o falta → jugada → ejecutor → tiro (falta, tapón, canasta) → rebote.
//
// Además del juego en sí, el partido tiene:
//  - Factor cancha: el público empuja al local (0 en pista neutral).
//  - Inercia: los parciales, los mates, los robos y los tapones animan a un equipo; un tiempo muerto la corta.
//  - Órdenes desde la banda y tiempos muertos con intención (dibujar una jugada, ajustar la defensa…).
//  - Banquillos que piensan: el entrenador de la máquina ajusta la defensa, el ritmo y las faltas sobre la marcha.
//  - Lesiones durante el partido y minutos de la basura.
// Cada jugada se guarda con su detalle (quién, qué tiro, desde dónde) para pintarla en la pista.
import { cleanChance, freeChance, isThree, playGain, readPlay, type OwnPlay, type PlayRead, type Spot } from './board.js';
import { PARAMS } from './params.js';
import { aptitude, DEF_FOCUS, NEUTRAL_THREE, ORDER_COOLDOWN, ORDER_INFO, ORDER_TICKS, PLAY_NAMES, PLAY_ROLE, PLAY_SHOTS, PNR_PLAYS, SCHEME, SLOT_NEUTRAL, tendenciesOf } from './playbook.js';
import { Rng } from './rng.js';
import {
  pairKey, type Attributes, type DefFocus, type DefenseScheme, type EventDetail, type FinalDefense, type FinalKind, type GameEvent, type GameResult, type OrderKind, type PlayerInstructions,
  type PlayType, type Player, type PlayerLine, type Position, type ShotType, type Tactic, type Team, type TeamExtra, type TeamLine, type Tendencies, type TimeoutPlan,
} from './types.js';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Comodidad 0–1 de un jugador en un puesto: la que trae calculada o una estimación por distancia */
const fitIn = (p: Player, slot: Position) => {
  const v = p.posFit?.[slot];
  if (v != null) return v / 100;
  const d = Math.abs(p.position - slot);
  return d === 0 ? 1 : d === 1 ? 0.85 : d === 2 ? 0.6 : 0.35;
};

/** Canastas con asistencia cuando la jugada de la pizarra acaba en pase */
const ASSIST_DRAWN: Record<ShotType, number> = { rim: 0.84, post: 0.62, mid: 0.72, three: 0.93 };

/** Parte de sus tiros junto al aro que acaban en mate: altura, salto y contraataque */
const dunkChance = (p: Player, transition: boolean) =>
  clamp((p.attrs.jumping - 38) / 85 + (p.heightCm - 199) / 55 + (transition ? 0.15 : 0), 0.01, 0.62) * 0.75;

// ---------- Estado del partido ----------

interface PState {
  p: Player;
  tend: Tendencies;
  energy: number;
  fouls: number;
  line: PlayerLine;
  /** Valoración global (se guarda para no calcularla en cada balón muerto) */
  rating: number;
  /** Minutos que se quieren para él en este partido */
  target: number;
  /** Se ha lesionado: no puede seguir */
  hurt: boolean;
}

interface TState {
  team: Team;
  /** Táctica en vigor: la del equipo más los ajustes del banquillo de la máquina */
  tac: Tactic;
  adj: Partial<Tactic>;
  players: Map<string, PState>;
  onCourt: string[];
  teamFouls: number;
  line: TeamLine;
  extra: TeamExtra;
  /** Posesiones de ataque con el plus de concentración de un tiempo muerto */
  focus: number;
  /** Jugada dibujada en el tiempo muerto para el próximo ataque, y defensas ajustadas que quedan */
  drawn: { shooterId?: string; play?: OwnPlay } | null;
  tightDef: number;
  /** Posesiones con menos pérdidas tras un tiempo muerto para calmar */
  calm: number;
  order: { kind: OrderKind; until: number; power: number } | null;
  lastOrderTick: number;
  orderCount: Partial<Record<OrderKind, number>>;
  finalPlay: { kind: FinalKind; shooterId?: string; play?: OwnPlay } | null;
  finalDef: FinalDefense | null;
  autoSubs: boolean;
  /** Jugadores que el entrenador ha metido a mano: no se cambian por cansancio hasta este tick */
  protect: Map<string, number>;
  /** Tick en el que entró cada jugador en pista (para no hacer cambios cada balón muerto) */
  entered: Map<string, number>;
  timeoutsUsed: { h1: number; h2: number; ot: Record<number, number> };
  lastTimeoutTick: number;
  /** Sistema de partida (al que se vuelve cuando ninguna regla del plan se cumple) */
  base: Tactic;
  /** Regla del plan de partido en vigor (-1 = sistema de partida) */
  planIdx: number;
  /** Plan de partido automático activo (se apaga si el entrenador cambia de sistema a mano) */
  planAuto: boolean;
  /** Lo que ve el banquillo: tiros recientes del equipo (con olvido) y último ajuste */
  seen: { threeA: number; threeM: number; inA: number; inM: number; pts: number; poss: number };
  lastThink: number;
  zoneTrial: { at: number; pts: number; poss: number } | null;
  /** Jugadas de la pizarra: la de este ataque y lo vistas que las tiene el rival (cada jugada y cada tirador, con olvido) */
  running: { id: string; name: string; clean: boolean } | null;
  heat: Map<string, number>;
}

const shotAttr = (p: Player, t: ShotType) =>
  t === 'three' ? p.attrs.three :
  t === 'mid' ? p.attrs.midRange :
  t === 'post' ? (p.attrs.post * 0.6 + p.attrs.strength * 0.4) :
  (p.attrs.finishing * 0.7 + p.attrs.jumping * 0.15 + p.attrs.strength * 0.15);

const defAttr = (d: Player, t: ShotType) =>
  t === 'three' || t === 'mid' ? d.attrs.perimeterDef :
  t === 'post' ? (d.attrs.interiorDef * 0.6 + d.attrs.strength * 0.4) :
  d.attrs.interiorDef;

/** Lo que pesa cada atributo en la valoración global de cada posición (y el ajuste para que todas usen la misma escala) */
export const OVERALL_WEIGHTS: Record<Position, { add: number; w: Partial<Record<keyof Attributes, number>> }> = {
  1: { add: 2, w: { passing: 1.3, ballHandling: 1.3, vision: 1.0, three: 1.1, midRange: 0.5, finishing: 0.6, freeThrow: 0.2, perimeterDef: 1.1, steal: 0.3, speed: 0.8, stamina: 0.2, iq: 0.8 } },
  2: { add: 9, w: { three: 1.5, midRange: 0.8, finishing: 0.9, freeThrow: 0.3, ballHandling: 0.8, passing: 0.6, perimeterDef: 1.2, steal: 0.3, speed: 0.7, defReb: 0.2, stamina: 0.2, iq: 0.5 } },
  3: { add: 13, w: { three: 1.2, midRange: 0.6, finishing: 1.0, freeThrow: 0.2, ballHandling: 0.4, passing: 0.3, perimeterDef: 1.2, interiorDef: 0.3, steal: 0.3, defReb: 0.7, jumping: 0.5, strength: 0.4, speed: 0.3, iq: 0.6 } },
  4: { add: 11, w: { finishing: 1.1, three: 0.6, midRange: 0.3, post: 0.7, interiorDef: 1.1, perimeterDef: 0.4, block: 0.3, defReb: 1.0, offReb: 0.6, strength: 0.7, jumping: 0.4, iq: 0.5, passing: 0.2 } },
  5: { add: 0, w: { finishing: 1.2, post: 0.8, interiorDef: 1.4, block: 0.8, defReb: 1.0, offReb: 0.8, strength: 0.8, jumping: 0.3, iq: 0.5, passing: 0.2, freeThrow: 0.2 } },
};
const OVERALL_SUM = Object.fromEntries(Object.entries(OVERALL_WEIGHTS).map(([k, v]) => [k, Object.values(v.w).reduce((a, b) => a + (b ?? 0), 0)])) as unknown as Record<Position, number>;

/** Valoración global (1–100): media de los atributos que importan en su posición, con más peso para los decisivos */
export function overall(p: Player): number {
  const { w, add } = OVERALL_WEIGHTS[p.position];
  let s = 0;
  for (const k in w) s += p.attrs[k as keyof Attributes] * w[k as keyof Attributes]!;
  // El factor abre la escala: un suplente ronda el 60 y las estrellas de la liga pasan de 80
  return Math.max(1, Math.min(99, 1.15 * (s / OVERALL_SUM[p.position] + add) - 5.9));
}

function newLine(p: Player, started: boolean): PlayerLine {
  return {
    playerId: p.id, name: p.name, seconds: 0, pts: 0, fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0,
    oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fd: 0, blkAgainst: 0, plusMinus: 0, started,
  };
}

/** Minutos de una rotación normal (de más a menos) cuando nadie dice otra cosa */
const ROTATION = [27, 25, 24, 23, 22, 19, 17, 15, 12, 9, 5, 2];

/** Reparto de minutos del partido: los que pide el entrenador o los de una rotación normal, sumando 200 */
function minuteTargets(team: Team): Map<string, number> {
  const given = team.mods?.minutes;
  const rot = team.tactic.rotation ?? 'normal';
  const ranked = [...team.players].sort((a, b) => Number(team.starters.includes(b.id)) * 6 - Number(team.starters.includes(a.id)) * 6 + overall(b) - overall(a));
  const base = new Map(ranked.map((p, i) => [p.id, given?.[p.id] ?? ROTATION[i] ?? 0]));
  const pow = rot === 'corta' ? 1.3 : rot === 'larga' ? 0.75 : 1;
  const raw = new Map([...base].map(([id, v]) => [id, Math.pow(Math.max(0, v), pow)]));
  const sum = [...raw.values()].reduce((a, b) => a + b, 0) || 1;
  const cap = rot === 'corta' ? 33 : rot === 'larga' ? 26 : 30;
  return new Map([...raw].map(([id, v]) => [id, Math.min(cap, (v * 200) / sum)]));
}

function initTeam(team: Team): TState {
  const players = new Map<string, PState>();
  const targets = minuteTargets(team);
  for (const p of team.players) {
    const energy = clamp(team.mods?.energy?.[p.id] ?? 1, 0.35, 1);
    players.set(p.id, { p, tend: tendenciesOf(p), rating: overall(p), energy, fouls: 0, line: newLine(p, team.starters.includes(p.id)), target: targets.get(p.id) ?? 0, hurt: false });
  }
  return {
    team, tac: team.tactic, adj: {}, players, onCourt: [...team.starters], teamFouls: 0, focus: 0, drawn: null, tightDef: 0, calm: 0,
    order: null, lastOrderTick: -100, orderCount: {}, finalPlay: null, finalDef: null, autoSubs: true, protect: new Map(), entered: new Map(),
    timeoutsUsed: { h1: 0, h2: 0, ot: {} }, lastTimeoutTick: -100, base: team.tactic, planIdx: -1, planAuto: true,
    seen: { threeA: 0, threeM: 0, inA: 0, inM: 0, pts: 0, poss: 0 }, lastThink: 0, zoneTrial: null, running: null, heat: new Map(),
    extra: { paint: 0, fast: 0, second: 0, offTo: 0, bench: 0, maxLead: 0, bestRun: 0 },
    line: { teamId: team.id, name: team.name, pts: 0, possessions: 0, quarters: [], players: [], pairSeconds: {}, fives: {} },
  };
}

/** Dominio de un jugador del sistema que se está jugando, 0–1 */
function playerFamiliarity(t: TState, id: string): number {
  const m = t.team.mods;
  const team = m?.familiarity ?? 0.5;
  const sys = t.team.tactic.id;
  return (sys ? m?.playerFam?.[sys]?.[id] : undefined) ?? team;
}

/** Dominio medio del sistema actual de los cinco que están en pista */
function courtFamiliarity(t: TState): number {
  return t.onCourt.reduce((s, id) => s + playerFamiliarity(t, id), 0) / Math.max(1, t.onCourt.length);
}

/**
 * Cohesión del quinteto en pista, 0–1 (0,5 = neutro): dominio del sistema, química entre los cinco y vestuario.
 * Afecta a pérdidas, calidad de tiro y asistencias.
 */
function cohesion(t: TState): number {
  const m = t.team.mods;
  if (!m || m.cohesion !== undefined) return (m?.cohesion ?? PARAMS.cohesionNeutral) + (t.focus > 0 ? 0.08 : 0);
  const fam = courtFamiliarity(t);
  const room = m.lockerRoom ?? 0.5;
  let chem = PARAMS.cohesionNeutral;
  if (m.pairChem) {
    let sum = 0, n = 0;
    for (let i = 0; i < t.onCourt.length; i++) for (let j = i + 1; j < t.onCourt.length; j++) {
      sum += m.pairChem[pairKey(t.onCourt[i], t.onCourt[j])] ?? 0; n++;
    }
    chem = n ? sum / n : 0.5;
  }
  const leaders = m.leaders?.length ? Math.min(2, t.onCourt.filter(id => m.leaders!.includes(id)).length) : 0;
  return 0.45 * fam + 0.35 * chem + 0.2 * room + (t.focus > 0 ? 0.08 : 0) + 0.06 * (m.prep ?? 0) + 0.015 * leaders;
}

/** Quién dirige a cada equipo: la máquina al completo, solo lo básico (tiempos muertos y finales) o nadie (lo hace el usuario) */
export type CoachMode = 'ia' | 'asistente' | 'usuario';

export interface SimOptions {
  /** Guardar el jugada a jugada (desactivar en calibración para ir más rápido) */
  events?: boolean;
  /** Quién dirige a cada equipo (local y visitante). Por defecto, la máquina a los dos */
  coach?: [CoachMode, CoachMode];
  /** Factor cancha: 0 = pista neutral, 1 = lo normal en la liga, 1,5 = pabellón lleno y encendido */
  homeEdge?: number;
  /** Cómo se juega en esa liga respecto a la Liga Endesa, con la que está calibrado el motor */
  style?: LeagueStyle;
}

/**
 * Diferencias de una liga con la Liga Endesa: acierto (en tanto por uno), duración de las posesiones, asistencias, tapones, pérdidas, robos,
 * faltas y rechaces que se van fuera
 */
export interface LeagueStyle { two: number; three: number; ft: number; pace: number; ast: number; blk: number; tov: number; stl: number; foul: number; out: number }
const PLAIN: LeagueStyle = { two: 0, three: 0, ft: 0, pace: 1, ast: 1, blk: 1, tov: 1, stl: 1, foul: 1, out: 1 };

export type Side = 0 | 1;

/** Estado visible de un jugador durante el partido */
export interface LivePlayer { id: string; energy: number; fouls: number; onCourt: boolean; hurt: boolean; line: PlayerLine; protectedTicks: number; slot: Position | null; fit: number | null }

/** Partido que avanza posesión a posesión y admite decisiones de los entrenadores */
export interface Match {
  /** Juega la siguiente posesión (o el cambio de periodo). Devuelve false si el partido ya ha terminado. */
  tick(): boolean;
  runToEnd(): GameResult;
  readonly done: boolean;
  readonly ticks: number;
  readonly period: number;
  readonly clock: number;
  readonly events: GameEvent[];
  /** Equipo que tiene la próxima posesión */
  readonly ball: Side;
  /** Inercia, de −1 (visitante lanzado) a 1 (local lanzado) */
  readonly momentum: number;
  score(): [number, number];
  quarters(side: Side): number[];
  extra(side: Side): TeamExtra;
  teamFouls(side: Side): number;
  timeoutsLeft(side: Side): number;
  /** Parcial en curso: equipo que lo hace y puntos seguidos */
  run(): { side: Side; pts: number } | null;
  players(side: Side): LivePlayer[];
  /** Táctica del entrenador y la que se juega de verdad (con los ajustes del banquillo de la máquina) */
  tactic(side: Side): Team['tactic'];
  liveTactic(side: Side): Team['tactic'];
  autoSubs(side: Side): boolean;
  /** Decisiones del entrenador (lanzan un error con el motivo si no se pueden aplicar) */
  substitute(side: Side, outId: string, inId: string): void;
  /** Intercambia los puestos de dos jugadores que están en pista */
  swapSlots(side: Side, aId: string, bId: string): void;
  timeout(side: Side, plan?: TimeoutPlan, shooterId?: string, play?: OwnPlay): void;
  /** Voz desde la banda */
  giveOrder(side: Side, kind: OrderKind): void;
  order(side: Side): { kind: OrderKind; left: number } | null;
  /** Posesiones que faltan para poder dar otra orden */
  orderWait(side: Side): number;
  /** Lo que se quiere hacer en la última jugada */
  setFinalPlay(side: Side, kind: FinalKind, shooterId?: string, play?: OwnPlay): void;
  finalPlay(side: Side): { kind: FinalKind; shooterId?: string } | null;
  /** Cómo se defiende la última posesión del rival */
  setFinalDefense(side: Side, kind: FinalDefense): void;
  /** Cambia el sistema a mano (apaga el plan de partido automático; el nuevo pasa a ser el de partida).
   *  Con `keepPlan`, solo retoca el sistema que se juega ahora y el plan sigue activo */
  setTactic(side: Side, tactic: Team['tactic'], keepPlan?: boolean): void;
  /** Cambia las instrucciones de un jugador durante el partido */
  setInstructions(side: Side, playerId: string, ins: PlayerInstructions): void;
  instructions(side: Side): Record<string, PlayerInstructions>;
  /** Activa o apaga los cambios de sistema automáticos del plan de partido */
  setPlanAuto(side: Side, on: boolean): void;
  planAuto(side: Side): boolean;
  /** Dominio medio del sistema actual de los cinco en pista, 0–1 */
  familiarity(side: Side): number;
  setAutoSubs(side: Side, on: boolean): void;
  /** Suma (o resta) puntos a todos los atributos de unos jugadores para el resto del partido */
  boost(side: Side, deltas: Record<string, number>): void;
  result(): GameResult;
}

export function simulateGame(home: Team, away: Team, seed: number, opts: SimOptions = {}): GameResult {
  return createMatch(home, away, seed, opts).runToEnd();
}

export function createMatch(home: Team, away: Team, seed: number, opts: SimOptions = {}): Match {
  const rng = new Rng(seed);
  // Lo que no decide el partido (sitio del tiro, mates, lesiones) usa sus propios dados
  const deco = new Rng((seed ^ 0x5bd1e995) >>> 0);
  const fate = new Rng((seed ^ 0x2545f491) >>> 0);
  const teams: [TState, TState] = [initTeam(home), initTeam(away)];
  const coach = opts.coach ?? ['ia', 'ia'];
  const edge = opts.homeEdge ?? 1;
  const style = opts.style ?? PLAIN;
  const events: GameEvent[] = [];
  const injuries: string[] = [];
  const logEvents = opts.events ?? true;
  let period = 1;
  let clock = 600;
  let momentum = 0;
  let leadChanges = 0, ties = 0, leader = 0;

  const score = (): [number, number] => [teams[0].line.pts, teams[1].line.pts];
  const log = (t: TState, text: string, d?: EventDetail) => {
    if (logEvents) events.push({ period, clock: Math.max(0, Math.round(clock)), teamId: t.team.id, text, score: score(), ...(d ? { d } : {}), m: Math.round(momentum * 100) });
  };
  const ps = (t: TState, id: string) => t.players.get(id)!;
  const court = (t: TState) => t.onCourt.map(id => ps(t, id));
  const other = (t: TState) => (t === teams[0] ? teams[1] : teams[0]);
  const sideOfTeam = (t: TState): Side => (t === teams[0] ? 0 : 1);
  /** +1 si el equipo juega en casa, −1 si no, por la fuerza del factor cancha */
  const homeFactor = (t: TState) => (t === teams[0] ? edge : -edge);
  const lead = (t: TState) => t.line.pts - other(t).line.pts;
  /** Segundos que quedan de partido (o de prórroga) */
  const secondsLeft = () => (period <= 4 ? (4 - period) * 600 + clock : clock);
  // Puesto que ocupa en pista (orden del quinteto) y lo que le cuesta jugar ahí
  const slotOf = (t: TState, st: PState) => (Math.max(0, t.onCourt.indexOf(st.p.id)) + 1) as Position;
  const pen = (t: TState, st: PState) => 1 - fitIn(st.p, slotOf(t, st));
  const ins = (t: TState, st: PState): PlayerInstructions => t.team.instructions?.[st.p.id] ?? {};
  const scheme = (t: TState) => SCHEME[t.tac.defense ?? 'individual'];
  const fullCourt = (t: TState) => t.tac.fullCourt ?? 0;
  const defStyle = (t: TState, st: PState) => ins(t, st).defense ?? 'normal';
  /** Evitar faltas: se pita menos, pero se defiende más blando */
  const avoid = (t: TState) => (t.tac.fouls === 'evitar' ? 0.72 : 1);
  const refresh = (t: TState) => { t.tac = Object.keys(t.adj).length ? { ...t.team.tactic, ...t.adj } : t.team.tactic; };
  /** Fuerza de una orden desde la banda en vigor (0 si no hay) */
  const ordered = (t: TState, k: OrderKind) => (t.order?.kind === k && t.order.until > ticks ? t.order.power : 0);

  // ----- Inercia -----
  const push = (t: TState, v: number) => {
    const s = t === teams[0] ? 1 : -1;
    // El público multiplica las buenas rachas del local
    momentum = clamp(momentum + s * v * (s > 0 ? 1 + 0.2 * edge : 1), -1, 1);
  };
  const inertia = (t: TState) => (t === teams[0] ? momentum : -momentum);

  // ----- Tiempo y cansancio -----
  /** Recupera energía hasta el tope que le dejan los minutos que lleva en las piernas: quien aguanta más, vuelve más arriba */
  const rest = (st: PState, gain: number) => {
    const top = Math.max(0.7, 1 - (st.line.seconds / 60) * PARAMS.wearPerMinute * (1.35 - st.p.attrs.stamina / 100) / 0.75);
    st.energy = Math.max(st.energy, Math.min(top, st.energy + gain));
  };
  /** Lo que lleva el quinteto que está ahora en pista */
  const five = (t: TState) => ((t.line.fives ??= {})[[...t.onCourt].sort().join('|')] ??= { s: 0, pf: 0, pa: 0, n: 0, d: 0 });
  const runClock = (seconds: number) => {
    const s = Math.min(seconds, clock);
    clock -= s;
    for (const t of teams) {
      const pace = t.tac.pace;
      const pairs = t.line.pairSeconds!;
      const on = t.onCourt;
      five(t).s += s;
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
        const k = pairKey(on[i], on[j]);
        pairs[k] = (pairs[k] ?? 0) + s;
      }
      const effort = (0.8 + 0.4 * pace) * (1 + 0.25 * fullCourt(t)) * (1 + 0.2 * ordered(t, 'defensa') + 0.1 * ordered(t, 'correr'));
      for (const st of t.players.values()) {
        if (on.includes(st.p.id)) {
          st.line.seconds += s;
          const slot = (on.indexOf(st.p.id) + 1) as Position;
          if (slot !== st.p.position) (st.line.off ??= {})[slot] = (st.line.off[slot] ?? 0) + s;
          st.energy = Math.max(0, st.energy - PARAMS.drainPerSecond * (1.35 - st.p.attrs.stamina / 100) * effort * s);
          const risk = t.team.mods?.injury?.[st.p.id];
          if (risk && !st.hurt && fate.chance((risk * s) / 2400)) {
            st.hurt = true;
            injuries.push(st.p.id);
            log(t, `${st.p.name} se lesiona y no puede seguir`, { k: 'injury', p: st.p.id });
          }
        } else {
          rest(st, PARAMS.recoverPerSecond * s);
        }
      }
    }
  };

  // ----- Puntos y +/- -----
  let runSide: Side | null = null, runPts = 0;
  /** Cómo ha nacido el ataque: para repartir los puntos por su origen */
  let origin: { fast: boolean; second: boolean; offTo: boolean } = { fast: false, second: false, offTo: false };
  const addPoints = (t: TState, shooter: PState, pts: number, paint = false) => {
    const side = sideOfTeam(t);
    if (runSide !== side) { runSide = side; runPts = 0; }
    runPts += pts;
    shooter.line.pts += pts;
    t.line.pts += pts;
    five(t).pf += pts; five(other(t)).pa += pts;
    const x = t.extra;
    if (paint) x.paint += pts;
    if (origin.fast) x.fast += pts;
    if (origin.second) x.second += pts;
    if (origin.offTo) x.offTo += pts;
    if (!shooter.line.started) x.bench += pts;
    x.bestRun = Math.max(x.bestRun, runPts);
    const d = lead(t);
    x.maxLead = Math.max(x.maxLead, d);
    const now = Math.sign(teams[0].line.pts - teams[1].line.pts);
    if (now === 0) ties++;
    else { if (leader !== 0 && now !== leader) leadChanges++; leader = now; }
    for (const st of court(t)) st.line.plusMinus += pts;
    for (const st of court(other(t))) st.line.plusMinus -= pts;
  };

  // ----- Rotaciones: en cada balón muerto -----
  const available = (st: PState) => st.fouls < PARAMS.foulOut && !st.hurt;
  const foulTrouble = (st: PState) => period < 4 && st.fouls >= period + 1;

  // Valoración que lleva en el partido por minuto: quien está en racha aguanta más en pista
  const hot = (st: PState) => {
    const min = st.line.seconds / 60;
    return min >= 3 && (pir(st.line) / min >= 0.8 || st.line.pts / min >= 0.8);
  };
  const stint = (t: TState, st: PState) => ticks - (t.entered.get(st.p.id) ?? 0);
  /** Últimos 3 minutos del último cuarto (o prórroga) con 6 puntos o menos de diferencia */
  const clutchTime = () => period >= 4 && clock <= 180 && Math.abs(teams[0].line.pts - teams[1].line.pts) <= 6;
  /** Partido decidido: los titulares descansan y juegan los que menos lo hacen */
  const garbage = () => period === 4 && Math.abs(teams[0].line.pts - teams[1].line.pts) >= 11 + clock / 40;
  /** Lo que aporta un jugador en un puesto ahora mismo (calidad, comodidad en el puesto y energía) */
  const value = (st: PState, slot: Position) => st.rating * Math.pow(fitIn(st.p, slot), 2) * (0.6 + 0.4 * st.energy);
  /** Minutos que le faltan (+) o le sobran (−) a estas alturas según el reparto que quiere el entrenador */
  const owed = (st: PState) => {
    const done = Math.min(1, ((Math.min(period, 4) - 1) * 600 + (period <= 4 ? 600 - clock : 600)) / 2400);
    return st.target * done - st.line.seconds / 60;
  };

  const substitutions = (t: TState, breakTime = false) => {
    const rot = t.tac.rotation ?? 'normal';
    const minStint = rot === 'corta' ? 26 : rot === 'larga' ? 15 : 21;
    const clutch = clutchTime(), junk = garbage();
    let changes = 0;
    for (let i = 0; i < t.onCourt.length; i++) {
      const slot = (i + 1) as Position;
      const cur = ps(t, t.onCourt[i]);
      const mustLeave = !available(cur);
      if (!mustLeave && (!t.autoSubs || changes >= 3)) continue;
      const guarded = (t.protect.get(cur.p.id) ?? -1) > ticks && cur.energy > 0.45;
      if (guarded && !mustLeave) continue;
      const settled = stint(t, cur) >= (breakTime ? 12 : minStint) || cur.energy < 0.55;
      const onFire = hot(cur);
      // Cargado de faltas: 2 en el primer cuarto, 3 en el segundo... (uno más si está en racha)
      const trouble = period < 4 && cur.fouls >= period + 1 + (onFire ? 1 : 0);
      // Ganas de cambiarlo: cansancio, faltas y minutos de más respecto a los previstos
      const due = owed(cur);
      let want = 0;
      if (trouble) want += 3;
      if (cur.energy < 0.73) want += 1 + (0.73 - cur.energy) * 9;
      if (!clutch && !junk) want += clamp(-due * 0.5, -1.5, 2.2);
      if (junk && cur.target >= 15) want += 3;
      if (onFire && !junk) want -= 1.1;
      if (clutch) want -= 1.2;
      if (!mustLeave && !settled) continue;
      const bench = [...t.players.values()].filter(s => !t.onCourt.includes(s.p.id) && available(s) && (mustLeave || s.energy > 0.7));
      if (!bench.length) continue;
      // El relevo: el que más aporta en ESE puesto, según los minutos que le tocan; en los finales igualados, solo la calidad
      const worth = (s: PState) => value(s, slot) - (foulTrouble(s) ? 16 : 0) + (junk ? -s.target * 1.6 : clutch ? 0 : clamp(owed(s) * 2.3, -14, 14)) - (s.energy < 0.8 ? (0.8 - s.energy) * 40 : 0);
      const ranked = bench.map(s => ({ s, v: worth(s), fit: fitIn(s.p, slot) })).sort((a, b) => b.v - a.v);
      const pick = ranked.find(r => r.fit >= 0.7) ?? ranked[0];
      if (mustLeave) { swap(t, i, pick.s, cur); changes++; continue; }
      if (pick.fit < 0.6) continue;
      const gain = pick.v - worth(cur);
      if ((want >= 1.5 && gain > -7) || gain > 15 || cur.energy < 0.5) { swap(t, i, pick.s, cur); changes++; }
    }
  };
  const swap = (t: TState, idx: number, inP: PState, outP: PState) => {
    t.onCourt[idx] = inP.p.id;
    t.entered.set(inP.p.id, ticks);
    log(t, `Cambio en ${t.team.short}: entra ${inP.p.name}, sale ${outP.p.name}`, { k: 'sub', p: inP.p.id, o: outP.p.id });
  };

  // ----- Faltas -----
  const commitFoul = (def: TState, fouler: PState, fouled: PState | null) => {
    fouler.fouls++;
    fouler.line.pf++;
    if (fouled) fouled.line.fd++;
    def.teamFouls++;
    if (fouler.fouls >= PARAMS.foulOut) {
      log(def, `${fouler.p.name} queda eliminado por faltas`, { k: 'foul', p: fouler.p.id });
      if (def.onCourt.includes(fouler.p.id)) substitutions(def);
    }
  };

  const freeThrows = (off: TState, shooter: PState, n: number): boolean => {
    let lastMade = false;
    let made = 0, seq = '';
    for (let i = 0; i < n; i++) {
      shooter.line.fta++;
      const p = PARAMS.ftBase + PARAMS.ftSlope * shooter.p.attrs.freeThrow / 100 - (1 - shooter.energy) * 0.04 - homeFactor(other(off)) * 0.004 + style.ft;
      lastMade = rng.chance(p);
      seq += lastMade ? '1' : '0';
      if (lastMade) { shooter.line.ftm++; addPoints(off, shooter, 1); made++; }
    }
    push(off, made * 0.015);
    log(off, `${shooter.p.name} anota ${made} de ${n} tiros libres`, { k: 'ft', p: shooter.p.id, n: [made, n], s: seq, pts: made });
    return lastMade;
  };

  // ----- Rebote -----
  // Se calcula al fallar, antes de posibles sustituciones. El último rebote
  // de la posesión manda, también cuando se encadenan varias segundas opciones.
  let exposure = 0;
  let lastRebounder: PState | null = null;
  /** Devuelve true si el rebote es ofensivo */
  const rebound = (off: TState, def: TState, afterFt: boolean, crowd = 1): boolean => {
    const reach = (st: PState) => (st.p.heightCm - 200) * 0.8;
    const five = court(off);
    const crash = five.filter(st => ins(off, st).crash).length / five.length;
    const offPow = five.reduce((s, st) => s + (st.p.attrs.offReb + reach(st)) * (ins(off, st).crash ? 1.12 : 1), 0) + 60;
    // Las órdenes individuales se suman con rendimiento decreciente al esfuerzo colectivo.
    // En un tiro libre la colocación ya está fijada y no hay salida en superioridad.
    exposure = afterFt ? 0 : clamp(2 * off.tac.offRebFocus - 1 + crash + (crowd - 1) * 2, -1, 1.5);
    const defPow = court(def).reduce((s, st) => s + st.p.attrs.defReb + reach(st), 0) + 60;
    const base = afterFt ? PARAMS.offRebAfterFt : PARAMS.offRebBase;
    const focus = 1 + 0.22 * (off.tac.offRebFocus - 0.5);
    const p = base * focus * crowd * scheme(def).offReb * Math.pow(Math.max(offPow, 1) / Math.max(defPow, 1), 0.9);
    const isOff = rng.chance(Math.min(0.55, p));
    const t = isOff ? off : def;
    // Parte de los rechaces se va fuera o acaba en saque: rebote de equipo, que nadie se apunta
    if (!afterFt && rng.chance(PARAMS.teamRebound * style.out)) {
      lastRebounder = null;
      if (isOff) origin = { ...origin, second: true };
      log(t, `El balón se va fuera: saca ${t.team.short}`, { k: 'reb', ...(isOff ? { off: true } : {}) });
      return isOff;
    }
    const who = rng.weighted(court(t), court(t).map(st =>
      Math.pow((isOff ? st.p.attrs.offReb : st.p.attrs.defReb) + 6, isOff ? PARAMS.offRebShape : PARAMS.defRebShape)
        * (1 + (st.p.heightCm - 195) / 70) * (isOff && ins(t, st).crash ? 1.5 : 1)));
    if (isOff) { who.line.oreb++; push(off, 0.03); log(off, `Rebote ofensivo de ${who.p.name}`, { k: 'reb', p: who.p.id, off: true }); origin = { ...origin, second: true }; }
    else { who.line.dreb++; log(def, `Rebote defensivo de ${who.p.name}`, { k: 'reb', p: who.p.id }); }
    lastRebounder = who;
    return isOff;
  };

  /** Sitio del tiro en la media pista (metros): solo para pintarlo */
  const spot = (type: ShotType): { x: number; y: number } => {
    const rim = 1.575;
    if (type === 'three') {
      const r = deco.next();
      const side = deco.chance(0.5) ? 1 : -1;
      if (r < 0.24) return { x: side * deco.range(6.7, 7.1), y: deco.range(0.4, 2.7) };
      const ang = (r < 0.72 ? deco.range(22, 58) : deco.range(60, 90)) * Math.PI / 180;
      const d = 6.9 + Math.abs(deco.normal(0, 0.4));
      return { x: side * Math.cos(ang) * d, y: rim + Math.sin(ang) * d };
    }
    if (type === 'mid') {
      const ang = deco.range(12, 168) * Math.PI / 180, d = deco.range(3.4, 6.0);
      return { x: Math.cos(ang) * d, y: rim + Math.sin(ang) * d };
    }
    if (type === 'post') return { x: (deco.chance(0.5) ? 1 : -1) * deco.range(1.3, 3.2), y: deco.range(1.1, 3.4) };
    const ang = deco.range(-10, 190) * Math.PI / 180, d = deco.range(0.3, 1.7);
    return { x: Math.cos(ang) * d, y: Math.max(0.6, rim + Math.sin(ang) * d) };
  };
  const round1 = (v: number) => Math.round(v * 10) / 10;

  // ----- Jugadas de la pizarra -----
  const reads = new Map<OwnPlay, PlayRead>();
  const readOf = (p: OwnPlay) => { let r = reads.get(p); if (!r) reads.set(p, r = readPlay(p)); return r; };
  /** El tiro sale de donde está dibujado, paso arriba o paso abajo */
  const drawnSpot = (s: Spot, three: boolean) => {
    for (let k = 0; k < 6; k++) {
      const q: Spot = [clamp(s[0] + deco.normal(0, 0.25), -7.2, 7.2), Math.max(0.5, s[1] + deco.normal(0, 0.25))];
      if (isThree(q) === three) return { x: q[0], y: q[1] };
    }
    return { x: s[0], y: s[1] };
  };
  /** ¿Se juega una de la pizarra en este ataque? La del tiempo muerto o la de la última posesión mandan; si no, según su peso */
  const pickOwn = (t: TState, forced: OwnPlay | undefined): { play: OwnPlay; read: PlayRead; known: number; forced: boolean } | null => {
    if (forced) return { play: forced, read: readOf(forced), known: Math.min(1, Math.max(0.5, forced.known) + 0.15), forced: true };
    const list = t.tac.own?.filter(p => p.weight > 0);
    if (!list?.length) return null;
    const mine = list.reduce((s, p) => s + p.weight, 0), rest = Object.values(t.tac.plays).reduce((s, v) => s + (v ?? 0), 0);
    if (!rng.chance(mine / (mine + rest))) return null;
    const play = rng.weighted(list, list.map(p => p.weight));
    return { play, read: readOf(play), known: play.known, forced: false };
  };
  /** La mejor jugada propia para un momento importante: ventaja, dominio y mano del que termina */
  const bestOwn = (t: TState): OwnPlay | undefined => {
    let best: OwnPlay | undefined, top = -1;
    for (const p of t.tac.own ?? []) {
      if (p.known < 0.45) continue;
      const r = readOf(p), st = ps(t, t.onCourt[r.finisher]);
      const pts = (PARAMS.baseMake[r.shot] + PARAMS.attrSlope[r.shot] * (shotAttr(st.p, r.shot) - 62) / 100 + playGain(r.quality, p.known)) * (r.shot === 'three' ? 3 : 2);
      if (pts > top) { top = pts; best = p; }
    }
    return top >= 0.98 ? best : undefined;
  };

  // ----- Una acción de ataque (puede repetirse tras rebote ofensivo) -----
  type Outcome = 'score' | 'defReb' | 'turnover' | 'steal' | 'endPeriod';

  const attack = (off: TState, def: TState, transition: boolean, putback: PState | null, again = false): Outcome => {
    const tac = off.tac, dt = def.tac;
    const cov = dt.pnrCoverage ?? 'drop';
    const offCourt = court(off);
    let defCourt = court(def);
    const situation = period >= 4 && secondsLeft() <= 32;
    const deficit = -lead(off);
    const drawn = !putback && !transition ? off.drawn : null;
    const final = !putback && situation ? off.finalPlay : null;
    const stand = situation ? def.finalDef : null;
    // Jugada de la pizarra: se decide lo primero, porque cambia lo que dura el ataque y lo que se arriesga
    const own = putback || transition || again ? null : pickOwn(off, final?.play ?? drawn?.play);
    if (own) off.running = { id: own.play.id, name: own.play.name, clean: false };

    // Falta táctica: perdiendo al final, se para el reloj mandando a la línea al peor tirador de libres
    if (!putback && (dt.fouls === 'tactica' || stand === 'falta') && period >= 4 && clock <= 75 && clock > 2) {
      const behind = off.line.pts - def.line.pts;
      if ((behind >= 1 && behind <= 9) || (stand === 'falta' && Math.abs(behind) <= 9)) {
        // Cuanto más listo es el equipo que ataca, más veces la tiene uno de los buenos
        const target = rng.weighted(offCourt, offCourt.map(st => Math.pow(st.p.attrs.ballHandling + 10, 1.6) * (1.6 - st.p.attrs.freeThrow / 100)));
        for (;;) {
          runClock(Math.min(clock, rng.range(1, 4)));
          const fouler = defCourt.reduce((a, b) => (b.fouls < a.fouls ? b : a));
          commitFoul(def, fouler, target);
          defCourt = court(def);
          if (def.teamFouls > PARAMS.teamFoulBonus) {
            log(def, `Falta táctica de ${fouler.p.name} sobre ${target.p.name}`, { k: 'foul', p: fouler.p.id, o: target.p.id });
            const last = freeThrows(off, target, 2);
            if (last) return 'score';
            return rebound(off, def, true) ? attack(off, def, false, lastRebounder, true) : 'defReb';
          }
          log(def, `Falta táctica de ${fouler.p.name} (sin bonus todavía)`, { k: 'foul', p: fouler.p.id, o: target.p.id });
          if (clock <= 0) return 'endPeriod';
        }
      }
    }

    // Duración
    let dur: number;
    const runOrder = ordered(off, 'correr'), calmOrder = ordered(off, 'calma');
    if (putback) dur = rng.range(1, 4);
    else if (transition) dur = Math.max(3, rng.normal(PARAMS.transitionSeconds, 2) * style.pace);
    else {
      const paceFactor = 1 + PARAMS.paceSpread * (0.5 - (tac.pace + dt.pace) / 2) * 2;
      const clockFactor = (tac.clock === 'agotar' ? 1.32 : tac.clock === 'rapido' ? 0.72 : 1) * (1 - 0.13 * runOrder + 0.12 * calmOrder) * (again ? 0.7 : 1) * style.pace;
      dur = own ? clamp(rng.normal((9.6 + own.read.seconds) * paceFactor * clockFactor, 3), 5, 24)
        : clamp(rng.normal(PARAMS.possessionSeconds * paceFactor * clockFactor, 4), 4, 24);
      if (final?.kind === 'rapido') dur = rng.range(4, 8);
      else if (final?.kind === 'ultimo' && clock <= 24) dur = clock - rng.range(0.5, 2.5);
      // Por delante y con el reloj a favor, nadie tiene prisa; por detrás, sí
      else if (situation && deficit > 0 && clock > 8) dur = Math.min(dur, rng.range(5, 11));
      else if (situation && deficit < 0) dur = Math.max(dur, Math.min(23, clock - 1));
    }
    if (dur >= clock) {
      // Último ataque del periodo: se lanza igualmente si da tiempo
      if (clock < 1.5) { runClock(clock); return 'endPeriod'; }
      dur = clock - 0.5;
    }
    runClock(Math.max(1, dur));

    // 1. Pérdida
    if (!putback) {
      // El balón pasa sobre todo por los que crean juego
      const touches = offCourt.map(st => Math.pow(st.p.attrs.ballHandling + 8, 1.7) * Math.pow(st.tend.use, 1.2) * (ins(off, st).creator ? 2 : 1));
      const handler = rng.weighted(offCourt, touches);
      const playsTotal = Object.values(tac.plays).reduce((a, b) => a + (b ?? 0), 0) || 1;
      const pnrShare = [...PNR_PLAYS].reduce((a, k) => a + (tac.plays[k] ?? 0), 0) / playsTotal;
      const trap = cov === 'blitz' ? 0.3 : cov === 'hedge' ? 0.12 : 0;
      const press = (0.85 + 0.3 * dt.defPressure) * scheme(def).to * (1 + 0.25 * fullCourt(def)) * (1 + pnrShare * trap) * (1 + 0.09 * ordered(def, 'defensa'));
      // Quien no domina el sistema se equivoca más (por debajo de 0,6 de dominio)
      const skill = (handler.p.attrs.ballHandling * 0.55 + handler.p.attrs.iq * 0.45) - pen(off, handler) * 12
        - Math.max(0, 0.6 - playerFamiliarity(off, handler.p.id)) * 20;
      const defSteal = defCourt.reduce((s, st) => s + st.p.attrs.steal, 0) / 5;
      const outOfPos = offCourt.reduce((a, st) => a + pen(off, st), 0) / 5;
      const pTO = PARAMS.turnoverBase * style.tov * press * (1 + (defSteal - skill) / 130) * (transition ? 1.05 : 1)
        * (1 + (PARAMS.cohesionNeutral - cohesion(off)) * PARAMS.cohesionTurnover) * (1 + outOfPos * 0.35)
        * (1 - 0.03 * homeFactor(off)) * (1 - 0.12 * inertia(off)) * (1 + 0.07 * runOrder - 0.2 * calmOrder)
        * (off.calm > 0 ? 0.8 : 1) * (drawn ? 0.5 : 1)
        // Una jugada sabida ordena el ataque; una verde, y más si es complicada, lo enreda
        * (own ? 0.84 + 0.2 * (1 - own.known) + 0.6 * own.read.risk * (1.3 - own.known) : 1);
      if (rng.chance(pTO)) {
        // Casi siempre la pierde quien la lleva; el resto, más cuanto más participa y peor la maneja
        const loser = rng.weighted(offCourt, offCourt.map(st => (st === handler ? PARAMS.handlerLoses : 0) + st.tend.use * (1.4 - st.p.attrs.ballHandling / 100) * (slotOf(off, st) === 5 ? PARAMS.screenLoses : 1)));
        loser.line.tov++;
        const r = rng.next(), steals = PARAMS.stealShareOfTurnovers * style.stl;
        if (r < steals) {
          const stealer = rng.weighted(defCourt, defCourt.map(st => Math.pow(st.p.attrs.steal + 2, 2.1) * (defStyle(def, st) === 'agresiva' ? 1.6 : defStyle(def, st) === 'conservadora' ? 0.6 : 1)));
          stealer.line.stl++;
          push(def, 0.06);
          log(off, `Pérdida de ${loser.p.name}, robo de ${stealer.p.name}`, { k: 'to', p: loser.p.id, a: stealer.p.id });
          return 'steal';
        }
        push(def, 0.03);
        if (r < steals + PARAMS.offensiveFoulShare) {
          commitFoul(off, loser, null);
          off.teamFouls--; // la falta en ataque no suma a las de equipo en este prototipo
          log(off, `Falta en ataque de ${loser.p.name}`, { k: 'foul', p: loser.p.id, off: true });
          return 'turnover';
        }
        log(off, `Pérdida de ${loser.p.name}`, { k: 'to', p: loser.p.id });
        return 'turnover';
      }

      // 2. Falta sin tiro
      const pFoul = style.foul * PARAMS.nonShootingFoulBase * (0.8 + 0.4 * dt.defPressure) * scheme(def).foul * (1 + 0.2 * fullCourt(def)) * avoid(def)
        * (1 - 0.03 * homeFactor(def)) * (1 + 0.18 * ordered(def, 'defensa')) * (1 + 0.12 * ordered(off, 'aro'));
      if (rng.chance(pFoul)) {
        const fouler = rng.weighted(defCourt, defCourt.map((st, i) => (defStyle(def, st) === 'agresiva' ? 1.5 : defStyle(def, st) === 'conservadora' ? 0.6 : 1) * (i >= 3 ? 1.15 : 1)));
        const fouled = rng.weighted(offCourt, offCourt.map((st, i) => Math.pow(touches[i], PARAMS.foulTouchShape) * st.tend.foul));
        commitFoul(def, fouler, fouled);
        if (def.teamFouls > PARAMS.teamFoulBonus) {
          log(def, `Falta de ${fouler.p.name} (bonus)`, { k: 'foul', p: fouler.p.id, o: fouled.p.id });
          const last = freeThrows(off, fouled, 2);
          if (last) return 'score';
          return rebound(off, def, true) ? attack(off, def, false, lastRebounder, true) : 'defReb';
        }
        log(def, `Falta de ${fouler.p.name}`, { k: 'foul', p: fouler.p.id, o: fouled.p.id });
        defCourt = court(def); // por si alguien fue eliminado
        // El ataque sigue con algo menos de reloj
        runClock(Math.min(clock, rng.range(2, 6)));
        if (clock <= 0) return 'endPeriod';
      }
    }

    // 3. Jugada y ejecutor
    let play: PlayType | 'transition' | 'putback';
    const dist: Record<ShotType, number> = { rim: 0, post: 0, mid: 0, three: 0 };
    if (putback) { play = 'putback'; dist.rim = 1; }
    else if (transition) { play = 'transition'; dist.rim = 0.62; dist.mid = 0.08; dist.three = 0.3; }
    else {
      const plays = own ? [] : (Object.keys(tac.plays) as PlayType[]).filter(k => PLAY_SHOTS[k] && (tac.plays[k] ?? 0) > 0);
      play = own ? own.read.base : plays.length ? rng.weighted(plays, plays.map(k => tac.plays[k] ?? 0)) : 'pickAndRoll';
      Object.assign(dist, PLAY_SHOTS[play]);
      const sd = scheme(def).dist;
      for (const k of Object.keys(dist) as ShotType[]) dist[k] *= sd[k];
      if (PNR_PLAYS.has(play) && cov === 'drop') { dist.mid *= 1.3; dist.rim *= 0.85; }
      const df = dt.defFocus ?? 'equilibrada';
      if (df === 'cerrar_zona') { dist.three *= 1.2; dist.rim *= 0.85; dist.post *= 0.88; }
      else if (df === 'negar_triple') { dist.three *= 0.78; dist.rim *= 1.12; dist.mid *= 1.1; }
      dist.three *= PARAMS.threeShare * (1 + 0.5 * tac.shotBias);
      dist.rim *= 1 - 0.25 * tac.shotBias;
      dist.post *= 1 - 0.25 * tac.shotBias;
    }
    // La de la pizarra: si sale como está dibujada, termina quien tiene que terminar (o el que queda solo si lo tapan)
    let run: { shooter: PState; shot: ShotType; at: Spot; passer: PState | null; first: boolean } | null = null;
    const seenPlay = own ? off.heat.get(own.play.id) ?? 0 : 0;
    if (own && rng.chance(Math.min(0.95, cleanChance(own.read, own.known) + (own.forced ? 0.08 : 0)))) {
      const r = own.read;
      const free = freeChance(r) * (own.forced ? 1.12 : 1) - 0.03 * Math.max(0, seenPlay - 1);
      if (rng.chance(clamp(free, 0.1, 0.95))) run = { shooter: offCourt[r.finisher], shot: r.shot, at: r.spot, passer: r.passer === null ? null : offCourt[r.passer], first: true };
      // Si lo tapan, el balón va al que se haya quedado solo. Y si no hay nadie bien colocado, la jugada se rompe
      else if (r.others.length && rng.chance(Math.min(0.95, r.others[0].open))) {
        const o = rng.weighted(r.others, r.others.map(x => Math.pow(x.open, 1.8) * Math.pow(Math.max(10, shotAttr(offCourt[x.slot].p, x.shot)) / 60, 2)));
        run = { shooter: offCourt[o.slot], shot: o.shot, at: o.spot, passer: offCourt[r.finisher], first: false };
      }
      if (run) off.running!.clean = true;
    }
    const starId = final?.shooterId ?? drawn?.shooterId ?? (drawn || final ? tac.goTo ?? undefined : undefined);
    const bestNow = drawn || final ? offCourt.reduce((a, b) => (b.rating * b.tend.use * b.energy > a.rating * a.tend.use * a.energy ? b : a)) : null;
    const shooter = run?.shooter ?? putback ?? rng.weighted(offCourt, offCourt.map(st => {
      const slot = slotOf(off, st);
      const pl = play as PlayType | 'transition';
      const role = (pl === 'transition' ? 1 : PLAY_ROLE[pl][slot]) / SLOT_NEUTRAL[slot];
      const i = ins(off, st);
      const vol = i.shots === 1 ? 1.6 : i.shots === -1 ? 0.55 : 1;
      const create = i.creator && (play === 'pickAndRoll' || play === 'isolation' || play === 'handoff' || play === 'horns') ? 1.3 : 1;
      const goTo = tac.goTo === st.p.id ? 1.8 : 1;
      const chosen = starId === st.p.id ? 9 : !starId && st === bestNow ? 4 : 1;
      const cl = clutchTime() ? (0.6 + 0.4 * st.tend.use) * (1 + 0.4 * (off.team.mods?.clutch?.[st.p.id] ?? 0)) : 1;
      const apt = Math.max(8, aptitude(st.p, pl, slot) - pen(off, st) * 18);
      return role * vol * create * goTo * chosen * cl * Math.pow(st.tend.use, PARAMS.usageShape) * Math.pow(apt / 55, PARAMS.aptitudeShape) * (0.6 + 0.4 * st.energy);
    }));

    // Tipo de tiro: lo que da la jugada y lo que le gusta hacer al que tira
    let shotType: ShotType;
    if (run) shotType = run.shot;
    else if (putback) shotType = 'rim';
    else {
      const total = dist.rim + dist.post + dist.mid + dist.three;
      const i = ins(off, shooter);
      let l3 = logit(clamp(shooter.tend.three, 0.008, 0.95)) + (logit(clamp(dist.three / total, 0.02, 0.95)) - logit(NEUTRAL_THREE)) * 0.9 + PARAMS.threeShift;
      if (i.zone === 'triple') l3 += 0.7; else if (i.zone === 'dentro') l3 -= 0.9;
      l3 += 0.5 * ordered(off, 'triple') - 0.5 * ordered(off, 'aro');
      // Al final, si un triple empata o hace falta, se busca el triple
      if (final?.kind === 'triple') l3 += 3; else if (final?.kind === 'dentro') l3 -= 3;
      else if (situation && deficit >= 3 && clock < 12) l3 += 2.2;
      if (stand === 'triple') l3 -= 1.1; else if (stand === 'aro') l3 += 0.5;
      if (rng.chance(sigmoid(l3))) shotType = 'three';
      else {
        const a = shooter.p.attrs, big = slotOf(off, shooter) >= 4;
        const w2: Record<'rim' | 'post' | 'mid', number> = {
          rim: dist.rim * Math.pow(Math.max(15, a.finishing) / 55, 1.2) * (big ? 1.15 : 1),
          post: (dist.post + 0.02) * Math.exp((a.post - 50) / 18) * (big ? 1.35 : 0.6),
          mid: dist.mid * Math.exp((a.midRange - 50) / 24) * (big ? 0.75 : 1) * (i.zone === 'dentro' ? 0.4 : 1),
        };
        shotType = rng.weighted<ShotType>(['rim', 'post', 'mid'], [w2.rim, w2.post, w2.mid]);
      }
    }

    // 4. Defensor
    const effShot = Math.max(1, shotAttr(shooter.p, shotType) - pen(off, shooter) * 18);
    // El que tiene el marcaje asignado; si se cambia en el bloqueo, cualquiera; si no, el de su puesto
    const marked = defCourt.find(st => ins(def, st).mark === shooter.p.id);
    const isPnr = PNR_PLAYS.has(play as PlayType);
    const defender = marked ?? (isPnr && cov === 'switch' && rng.chance(0.45) ? rng.pick(defCourt) : defCourt[slotOf(off, shooter) - 1] ?? defCourt[0]);
    const helpers = defCourt.filter(st => st !== defender);
    let defQuality = defAttr(defender.p, shotType) - pen(def, defender) * 20 + scheme(def).def[shotType]
      + (defStyle(def, defender) === 'agresiva' ? 3 : defStyle(def, defender) === 'conservadora' ? -2 : 0)
      + DEF_FOCUS[dt.defFocus ?? 'equilibrada'][shotType] - (dt.fouls === 'evitar' ? 2.5 : 0);
    if (isPnr) {
      if (cov === 'drop') defQuality += shotType === 'rim' || shotType === 'post' ? 4 : shotType === 'mid' ? -4 : 0;
      else if (cov === 'hedge') defQuality += shotType === 'rim' ? -2 : 1;
      else if (cov === 'blitz') defQuality += shotType === 'three' ? -6 : shotType === 'mid' ? -3 : 0;
    }
    // La defensa es cosa de cinco: cerca del aro ayuda el mejor protector; fuera, las rotaciones del resto
    if (shotType === 'rim') {
      const help = Math.max(...helpers.map(st => st.p.attrs.interiorDef + st.p.attrs.block * 0.5)) / 1.5;
      defQuality = defQuality * 0.45 + help * 0.55;
    } else {
      const k = shotType === 'post' ? 'interiorDef' : 'perimeterDef';
      const team = helpers.reduce((s, st) => s + st.p.attrs[k], 0) / Math.max(1, helpers.length);
      defQuality = defQuality * 0.65 + (team + PARAMS.helpOffset[shotType]) * 0.35;
    }
    defQuality *= 0.85 + 0.15 * defender.energy;

    // Probabilidad de acierto
    let pMake = PARAMS.baseMake[shotType]
      + PARAMS.attrSlope[shotType] * (effShot - defQuality) / 100
      - PARAMS.fatiguePenalty * (0.965 - shooter.energy);
    if (transition && shotType === 'rim') pMake += PARAMS.transitionRimBonus;
    // Quien llega por encima del aro acaba mejor: los pívots tiran de dos con más acierto que los bases
    if (shotType === 'rim') pMake += PARAMS.sizeFinish * (dunkChance(shooter.p, transition) - 0.16);
    if (!transition && !putback && tac.clock === 'agotar') pMake -= 0.012; // tiros forzados al final de posesión
    if (putback) pMake += 0.03;
    if (clutchTime()) pMake += 0.03 * (off.team.mods?.clutch?.[shooter.p.id] ?? 0) + (shooter.p.attrs.clutch - 55) / 1500;
    // Si se supera la presión a toda pista, el ataque llega con ventaja
    if (!putback && !transition) pMake += 0.035 * fullCourt(def);
    pMake += (cohesion(off) - PARAMS.cohesionNeutral) * PARAMS.cohesionShot - (cohesion(def) - PARAMS.cohesionNeutral) * PARAMS.cohesionShot * 0.5;
    pMake += PARAMS.homeShot * homeFactor(off) + PARAMS.momentumShot * inertia(off);
    // Quien gana de mucho afloja y quien pierde aprieta: en el baloncesto real las ventajas tienden a encogerse
    pMake -= clamp(lead(off) * PARAMS.leadShot, -0.035, 0.035);
    if (own) {
      // El rival se aprende las que se repiten y a quien siempre las termina
      const read = 0.0045 * Math.max(0, seenPlay - 2) + 0.004 * Math.max(0, (off.heat.get(shooter.p.id) ?? 0) - 3.5);
      pMake += run ? playGain(own.read.quality, own.known) * (run.first ? 1 : 0.4) + (def.tac.defense && def.tac.defense !== 'individual' ? 0.02 * own.read.zone : 0) : -0.012;
      if (!own.forced) pMake -= read;
    }
    if (drawn) pMake += own ? (run ? 0.055 : 0.02) : 0.07;
    if (def.tightDef > 0) pMake -= 0.03;
    pMake -= 0.018 * ordered(def, 'defensa');
    if (stand === 'triple') pMake += shotType === 'three' ? -0.05 : 0.04; else if (stand === 'aro') pMake += shotType === 'three' ? 0.02 : -0.04;
    if (final?.kind === 'ultimo') pMake -= 0.015; else if (final?.kind === 'rapido') pMake -= 0.025;
    pMake = clamp(pMake + (shotType === 'three' ? style.three : style.two), 0.05, 0.88);
    if (drawn) off.drawn = null;

    const is3 = shotType === 'three';
    const inside = shotType === 'rim' || shotType === 'post';
    const pts = is3 ? 3 : 2;
    const at = !logEvents ? { x: 0, y: 0 } : run ? drawnSpot(run.at, shotType === 'three') : spot(shotType);
    const a = shooter.p.attrs;
    const dunk = shotType === 'rim' && deco.chance(dunkChance(shooter.p, transition));
    const shotName = is3 ? (at.y < 2.8 && Math.abs(at.x) > 6.5 ? 'triple desde la esquina' : 'triple') : shotType === 'mid' ? 'tiro de media distancia'
      : shotType === 'post' ? 'tiro desde el poste' : 'bandeja';
    const playText = own ? (run ? ` («${own.play.name}»)` : ` tras romperse «${own.play.name}»`) : play === 'transition' ? ' en contraataque' : play === 'putback' ? ' tras rebote'
      : play === 'post' && shotType !== 'post' ? ' tras pase desde el poste' : ` (${PLAY_NAMES[play as PlayType]})`;
    let quality = pMake;
    const detail = (extra: Partial<EventDetail>): EventDetail => ({ k: 'shot', q: Math.round(quality * 100) / 100, p: shooter.p.id, o: defender.p.id, play, ...(run ? { own: own!.play.id } : {}), shot: shotType, x: round1(at.x), y: round1(at.y), ...extra });
    if (own) for (const k of [own.play.id, ...(run ? [shooter.p.id] : [])]) off.heat.set(k, (off.heat.get(k) ?? 0) + 1);
    /** Con más gente cerca del aro hay más rebote de ataque; con todos fuera, menos */
    const crowd = run ? 0.92 + 0.07 * own!.read.crash : 1;
    const seen = off.seen;
    seen.poss = seen.poss * 0.93 + 1; seen.pts *= 0.93;
    if (is3) { seen.threeA = seen.threeA * 0.9 + 1; seen.threeM *= 0.9; } else { seen.inA = seen.inA * 0.92 + (inside ? 1 : 0); seen.inM *= 0.92; }

    // 5. Falta en el tiro
    const pShootFoul = style.foul * PARAMS.shootingFoul[shotType] * (0.8 + 0.4 * dt.defPressure) * scheme(def).foul * avoid(def)
      * (defStyle(def, defender) === 'agresiva' ? 1.35 : defStyle(def, defender) === 'conservadora' ? 0.7 : 1)
      * (0.35 + 0.65 * shooter.tend.foul) * (1 + (a.strength - defender.p.attrs.strength) / 250)
      * (1 - 0.03 * homeFactor(def)) * (1 + 0.18 * ordered(def, 'defensa')) * (1 + 0.2 * ordered(off, 'aro')) * (final?.kind === 'dentro' ? 1.25 : 1);
    if (rng.chance(pShootFoul)) {
      commitFoul(def, defender, shooter);
      if (rng.chance(pMake * PARAMS.andOneFactor)) {
        if (is3) { shooter.line.fg3a++; shooter.line.fg3m++; } else { shooter.line.fg2a++; shooter.line.fg2m++; }
        addPoints(off, shooter, pts, inside);
        push(off, 0.13);
        seen.pts += pts; if (is3) seen.threeM++; else if (inside) seen.inM++;
        log(off, `${shooter.p.name} anota ${dunk ? 'un mate' : shotName}${playText} con falta de ${defender.p.name}`, detail({ made: true, pts, and1: true, ...(dunk ? { dunk } : {}) }));
        const last = freeThrows(off, shooter, 1);
        if (last) return 'score';
        return rebound(off, def, true) ? attack(off, def, false, lastRebounder, true) : 'defReb';
      }
      log(off, `Falta de ${defender.p.name} sobre ${shooter.p.name} en el tiro`, { k: 'foul', p: defender.p.id, o: shooter.p.id, shot: shotType, x: round1(at.x), y: round1(at.y) });
      const last = freeThrows(off, shooter, pts);
      if (last) return 'score';
      return rebound(off, def, true) ? attack(off, def, false, lastRebounder, true) : 'defReb';
    }

    // 6. Tapón
    if (is3) shooter.line.fg3a++; else shooter.line.fg2a++;
    const pBlock = style.blk * PARAMS.blockRate[shotType] * Math.pow(Math.max(...defCourt.map(st => st.p.attrs.block)) / 60, 1.3);
    quality = pMake * (1 - pBlock);
    if (rng.chance(pBlock)) {
      const blocker = rng.weighted(defCourt, defCourt.map(st => Math.pow(st.p.attrs.block + 2, 2)));
      blocker.line.blk++;
      shooter.line.blkAgainst++;
      push(def, 0.08);
      log(def, `Tapón de ${blocker.p.name} a ${shooter.p.name}`, detail({ made: false, blocked: true, a: blocker.p.id }));
      return rebound(off, def, false, crowd) ? attack(off, def, false, rng.chance(PARAMS.putbackShare) ? lastRebounder : null, true) : 'defReb';
    }

    // 7. Tiro
    if (rng.chance(pMake)) {
      if (is3) shooter.line.fg3m++; else shooter.line.fg2m++;
      addPoints(off, shooter, pts, inside);
      push(off, is3 ? 0.075 : dunk ? 0.1 : 0.045);
      seen.pts += pts; if (is3) seen.threeM++; else if (inside) seen.inM++;
      let text = `${shooter.p.name} anota ${dunk ? 'un mate' : shotName}${playText}`;
      let assist: string | undefined;
      // Los que se fabrican sus tiros reciben menos asistencias
      const alone = 1.18 - (a.ballHandling - 45) / 190;
      // Si el dibujo acaba en pase, la asistencia es casi segura; si el que tira se la bota, casi nunca
      const given = run ? (run.passer ? ASSIST_DRAWN[shotType] : 0.25) : PARAMS.assistRate[shotType] * alone * (play === 'isolation' ? 0.4 : 1) * (isPnr && cov === 'blitz' ? 1.15 : 1) * (1 + (cohesion(off) - PARAMS.cohesionNeutral) * 0.3);
      if (!putback && rng.chance(given * style.ast)) {
        const mates = offCourt.filter(st => st !== shooter);
        const passer = run?.passer ?? rng.weighted(mates, mates.map(st => Math.pow((st.p.attrs.passing + st.p.attrs.vision) / 2 + 4, PARAMS.assistShape) * (0.7 + 0.3 * st.tend.use) * (ins(off, st).creator ? 1.6 : 1)));
        passer.line.ast++;
        assist = passer.p.id;
        text += `, asistencia de ${passer.p.name}`;
      }
      log(off, text, detail({ made: true, pts, ...(assist ? { a: assist } : {}), ...(dunk ? { dunk } : {}) }));
      return 'score';
    }
    log(off, `${shooter.p.name} falla ${shotName}${playText}`, detail({ made: false }));
    if (rebound(off, def, false, crowd)) {
      return attack(off, def, false, rng.chance(PARAMS.putbackShare) ? lastRebounder : null, true);
    }
    return 'defReb';
  };

  // ----- El banquillo de la máquina -----
  const FOCUS_TEXT: Record<DefFocus, string> = { equilibrada: 'vuelve a una defensa equilibrada', cerrar_zona: 'cierra la zona', negar_triple: 'sale a negar el triple' };
  const SCHEME_TEXT: Record<DefenseScheme, string> = { individual: 'vuelve a la defensa individual', zona23: 'pasa a zona 2-3', zona32: 'pasa a zona 3-2', zona131: 'pasa a zona 1-3-1' };
  const setAdj = (t: TState, patch: Partial<Tactic>, text?: string) => {
    const adj = t.adj as Record<string, unknown>;
    let changed = false;
    for (const [k, v] of Object.entries(patch)) {
      if (adj[k] === v) continue;
      changed = true;
      if (v === undefined) delete adj[k]; else adj[k] = v;
    }
    if (!changed) return;
    refresh(t);
    if (text) log(t, `${t.team.short} ${text}`, { k: 'bench' });
  };
  const think = (side: Side) => {
    const mode = coach[side];
    if (mode === 'usuario') return;
    const t = teams[side], o = other(t);
    const d = lead(t), left = secondsLeft();
    // Finales: reloj, presión y falta táctica
    if (period >= 4) {
      // Con lo decidido ya en marcha hace falta que cambie bastante el partido para volverse atrás
      const slack = t.adj.clock === 'agotar' || t.adj.clock === 'rapido' ? 3 : 0;
      const clockPlan = d > 0 && left < 240 && d >= (left / 60) * 2.6 + 4 - slack ? 'agotar' as const : d < 0 && left < 330 && -d >= (left / 60) * 1.7 + 4 - slack ? 'rapido' as const : undefined;
      setAdj(t, { clock: clockPlan }, clockPlan === 'agotar' ? 'duerme el partido' : clockPlan === 'rapido' ? 'acelera el ritmo' : undefined);
      const tacticFoul = d < 0 && -d <= 9 && left <= 55 && -d > (left > 26 ? 3 : 0);
      setAdj(t, { fouls: tacticFoul ? 'tactica' : undefined });
      if (mode === 'ia') setAdj(t, { fullCourt: clockPlan === 'rapido' && left < 200 ? 0.7 : undefined }, clockPlan === 'rapido' && left < 200 && !t.adj.fullCourt ? 'presiona a toda pista' : undefined);
    }
    if (mode !== 'ia' || ticks - t.lastThink < 12) return;
    // ¿Qué le está haciendo daño?
    const s = o.seen;
    const hot3 = s.threeA >= 4 && s.threeM / s.threeA >= 0.5, cold3 = s.threeA >= 4 && s.threeM / s.threeA <= 0.24;
    const hurtInside = s.inA >= 4.5 && s.inM / s.inA >= 0.62;
    const focusNow = t.tac.defFocus ?? 'equilibrada';
    const next: DefFocus = hot3 && !hurtInside ? 'negar_triple' : hurtInside && !hot3 ? 'cerrar_zona' : hot3 && hurtInside ? 'equilibrada' : focusNow;
    if (next !== focusNow) { setAdj(t, { defFocus: next }, FOCUS_TEXT[next]); t.lastThink = ticks; return; }
    // Si la defensa no para a nadie, prueba una zona unos minutos (si el rival no está enchufado de tres)
    const eff = s.poss >= 6 ? s.pts / s.poss : 1;
    const zoned = (t.tac.defense ?? 'individual') !== 'individual';
    if (!zoned && eff > 1.28 && !hot3 && (cold3 || d < 0) && ticks > 24) {
      const kind: DefenseScheme = hurtInside || rng.chance(0.75) ? 'zona23' : 'zona32';
      t.zoneTrial = { at: ticks, pts: o.line.pts, poss: o.line.possessions };
      setAdj(t, { defense: kind }, SCHEME_TEXT[kind]);
      t.lastThink = ticks;
      return;
    }
    if (zoned && t.zoneTrial && ticks - t.zoneTrial.at >= 22) {
      const conceded = (o.line.pts - t.zoneTrial.pts) / Math.max(1, o.line.possessions - t.zoneTrial.poss);
      if (conceded > 1.12 || hot3) setAdj(t, { defense: undefined }, SCHEME_TEXT.individual); else t.zoneTrial = { at: ticks, pts: o.line.pts, poss: o.line.possessions };
      t.lastThink = ticks;
      return;
    }
    // Con el equipo cargado de faltas, se defiende con más cuidado
    if (period < 4) {
      const loaded = court(t).filter(foulTrouble).length >= 2 || (t.teamFouls >= 5 && clock > 240);
      if (loaded !== (t.adj.fouls === 'evitar')) { setAdj(t, { fouls: loaded ? 'evitar' : undefined }, loaded ? 'defiende con cuidado: está cargado de faltas' : undefined); t.lastThink = ticks; return; }
    }
    // En la segunda parte busca a su hombre en racha
    if (period >= 3) {
      const star = court(t).filter(x => x.line.seconds > 600).sort((a, b) => pir(b.line) / b.line.seconds - pir(a.line) / a.line.seconds)[0];
      if (star && star.line.pts >= 14 && hot(star) && t.tac.goTo !== star.p.id) { setAdj(t, { goTo: star.p.id }, `busca a ${star.p.name}`); t.lastThink = ticks; }
    }
  };
  /** Tiempos muertos de la máquina: ante un parcial, con la inercia en contra o para preparar una jugada al final */
  const thinkTimeout = (side: Side) => {
    if (coach[side] === 'usuario' || clock <= 0) return;
    const t = teams[side];
    if (timeoutsLeft(side) <= 0 || ticks - t.lastTimeoutTick <= 12) return;
    const against = runSide === 1 - side ? runPts : 0;
    if (against >= 7 || (against >= 5 && inertia(t) < -0.35)) return callTimeout(side, 'calma');
    if (period >= 4 && clock <= 40 && possessionTeam === side && lead(t) <= 0 && lead(t) >= -4) return callTimeout(side, 'jugada');
  };

  // ----- Bucle principal (máquina de estados: una posesión por tick) -----
  let ticks = 0;
  let possessionTeam: Side = rng.chance(0.5) ? 0 : 1;
  const firstPossession = possessionTeam;
  let transitionNext = false;
  let phase: 'start' | 'play' | 'done' = 'start';
  let startPts = [0, 0];
  let final: GameResult | null = null;
  let fromTurnover = false;

  const startPeriod = () => {
    if (period <= 4) {
      // Alternancia simplificada del saque inicial de cada cuarto
      possessionTeam = (period === 1 || period === 4) ? firstPossession : (1 - firstPossession) as Side;
      clock = 600;
    } else {
      possessionTeam = rng.chance(0.5) ? 0 : 1;
      clock = 300;
    }
    for (const t of teams) t.teamFouls = 0;
    startPts = [teams[0].line.pts, teams[1].line.pts];
    transitionNext = false;
    fromTurnover = false;
    phase = 'play';
  };

  const endPeriod = () => {
    teams[0].line.quarters.push(teams[0].line.pts - startPts[0]);
    teams[1].line.quarters.push(teams[1].line.pts - startPts[1]);
    momentum *= period === 2 ? 0.3 : 0.6;
    if (period <= 4) {
      for (const t of teams) { substitutions(t, true); }
      // Descanso entre cuartos
      for (const t of teams) for (const st of t.players.values()) rest(st, period === 2 ? 0.2 : 0.05);
    }
    if (period < 4) { period++; phase = 'start'; return; }
    period++;
    if (teams[0].line.pts === teams[1].line.pts) { phase = 'start'; return; }
    phase = 'done';
    for (const t of teams) { t.line.players = t.team.players.map(p => ps(t, p.id).line); t.line.extra = t.extra; }
    final = { seed, home: teams[0].line, away: teams[1].line, events, periods: period - 1, leadChanges, ties, ...(injuries.length ? { injuries } : {}) };
  };

  const timeoutsLeft = (side: Side) => {
    const u = teams[side].timeoutsUsed;
    if (period <= 2) return 2 - u.h1;
    if (period <= 4) return 3 - u.h2;
    return 1 - (u.ot[period] ?? 0);
  };

  const TIMEOUT_TEXT: Record<TimeoutPlan, string> = { jugada: ' para dibujar una jugada', defensa: ' para ajustar la defensa', calma: ' para cortar la inercia', descanso: ' para dar aire' };
  function callTimeout(side: Side, plan?: TimeoutPlan, shooterId?: string, play?: OwnPlay): void {
    if (phase === 'done') throw new Error('El partido ha terminado.');
    if (timeoutsLeft(side) <= 0) throw new Error('No quedan tiempos muertos en esta parte.');
    const t = teams[side];
    if (period <= 2) t.timeoutsUsed.h1++; else if (period <= 4) t.timeoutsUsed.h2++; else t.timeoutsUsed.ot[period] = (t.timeoutsUsed.ot[period] ?? 0) + 1;
    for (const st of t.players.values()) rest(st, plan === 'descanso' && t.onCourt.includes(st.p.id) ? 0.1 : 0.03);
    t.focus = 6;
    t.lastTimeoutTick = ticks;
    // Sin decir cuál ni para quién, sale la mejor de la pizarra si la dominan
    const pick = play ?? (shooterId ? undefined : bestOwn(t));
    if (plan === 'jugada') t.drawn = { ...(shooterId ? { shooterId } : {}), ...(pick ? { play: pick } : {}) };
    if (plan === 'defensa') t.tightDef = 4;
    if (plan === 'calma') t.calm = 7;
    // Corta el parcial del rival y buena parte de su inercia
    if (runSide !== side) runPts = 0;
    const mine = inertia(t);
    if (mine < 0) momentum *= plan === 'calma' ? 0.1 : 0.4; else momentum *= 0.85;
    log(t, `Tiempo muerto de ${t.team.short}${plan === 'jugada' && pick ? ` para preparar «${pick.name}»` : plan ? TIMEOUT_TEXT[plan] : ''}`, { k: 'timeout' });
  }

  /** Plan de partido: elige el sistema según el marcador y el momento (solo si no se ha cambiado a mano) */
  const applyPlans = (t: TState) => {
    const rules = t.team.plans;
    if (!t.planAuto || !rules?.length) return;
    const diff = lead(t);
    const idx = rules.findIndex(r =>
      r.when === 'perdiendo' ? period >= r.fromPeriod && -diff >= r.margin
      : r.when === 'ganando' ? period >= r.fromPeriod && diff >= r.margin
      : period >= 4 && clock <= 180 && Math.abs(diff) <= r.margin);
    if (idx === t.planIdx) return;
    t.planIdx = idx;
    const next = idx >= 0 ? rules[idx].tactic : t.base;
    t.team = { ...t.team, tactic: next };
    refresh(t);
    log(t, `${t.team.short} pasa a jugar ${next.name ? `«${next.name}»` : 'su sistema de partida'}`, { k: 'bench' });
  };

  const tick = (): boolean => {
    if (phase === 'done') return false;
    if (phase === 'start') startPeriod();
    if (clock > 0) { applyPlans(teams[0]); applyPlans(teams[1]); }
    if (clock > 0) {
      const off = teams[possessionTeam];
      const def = teams[1 - possessionTeam];
      off.line.possessions++;
      five(off).n++; five(def).d++;
      origin = { fast: transitionNext, second: false, offTo: fromTurnover };
      const before = off.line.pts;
      if (off.heat.size) for (const [k, v] of off.heat) off.heat.set(k, v * 0.93);
      off.running = null;
      const outcome = attack(off, def, transitionNext, null);
      const ran = off.running as TState['running'];
      if (ran) {
        const c = ((off.line.own ??= {})[ran.id] ??= { name: ran.name, n: 0, clean: 0, pts: 0 });
        c.n++; c.pts += off.line.pts - before; if (ran.clean) c.clean++;
      }
      if (off.focus > 0) off.focus--;
      if (off.calm > 0) off.calm--;
      if (def.tightDef > 0) def.tightDef--;
      off.finalPlay = null; def.finalDef = null;
      momentum *= PARAMS.momentumDecay;
      fromTurnover = outcome === 'steal' || outcome === 'turnover';
      if (outcome !== 'endPeriod') {
        // Cambio de posesión
        const speed = court(def).reduce((s, st) => s + st.p.attrs.speed, 0) / 500;
        const runs = 1 + 0.6 * ordered(def, 'correr') - 0.4 * ordered(def, 'calma');
        if (outcome === 'steal') transitionNext = rng.chance(PARAMS.transitionAfterSteal * (0.6 + 0.8 * speed) * runs);
        else if (outcome === 'defReb') {
          const cp = def.tac.clock === 'rapido' ? 1.4 : def.tac.clock === 'agotar' ? 0.5 : 1;
          const base = PARAMS.transitionBase + exposure * (exposure > 0 ? PARAMS.crashExposure : PARAMS.retreatDiscount);
          transitionNext = rng.chance(clamp(base * (0.5 + def.tac.pace) * (0.6 + 0.8 * speed) * cp * runs, 0, 0.85));
        }
        else transitionNext = false;
        const hurt = teams.some(t => court(t).some(st => !available(st)));
        if (!transitionNext || hurt) { substitutions(teams[0]); substitutions(teams[1]); }
        possessionTeam = (1 - possessionTeam) as Side;
      } else clock = 0;
    }
    ticks++;
    if (clock > 0) { think(0); think(1); thinkTimeout(0); thinkTimeout(1); }
    if (clock <= 0) endPeriod();
    return (phase as string) !== 'done';
  };

  const sideOf = (side: Side) => teams[side];
  return {
    tick,
    runToEnd() { while (tick()); return final!; },
    get done() { return phase === 'done'; },
    get ticks() { return ticks; },
    get period() { return Math.min(period, phase === 'done' ? period - 1 : period); },
    get clock() { return Math.max(0, Math.round(clock)); },
    get ball() { return possessionTeam; },
    get momentum() { return momentum; },
    events,
    score,
    quarters: side => sideOf(side).line.quarters,
    extra: side => sideOf(side).extra,
    teamFouls: side => sideOf(side).teamFouls,
    timeoutsLeft: side => (phase === 'done' ? 0 : timeoutsLeft(side)),
    run: () => (runSide === null || runPts === 0 ? null : { side: runSide, pts: runPts }),
    players: side => {
      const t = sideOf(side);
      return t.team.players.map(p => {
        const st = ps(t, p.id);
        const slot = t.onCourt.indexOf(p.id);
        return {
          id: p.id, energy: st.energy, fouls: st.fouls, onCourt: slot >= 0, hurt: st.hurt, line: st.line, protectedTicks: Math.max(0, (t.protect.get(p.id) ?? 0) - ticks),
          slot: slot >= 0 ? (slot + 1) as Position : null, fit: slot >= 0 ? Math.round(fitIn(p, (slot + 1) as Position) * 100) : null,
        };
      });
    },
    tactic: side => sideOf(side).team.tactic,
    liveTactic: side => sideOf(side).tac,
    autoSubs: side => sideOf(side).autoSubs,
    substitute(side, outId, inId) {
      if (phase === 'done') throw new Error('El partido ha terminado.');
      const t = sideOf(side);
      const idx = t.onCourt.indexOf(outId);
      if (idx < 0) throw new Error('Ese jugador no está en pista.');
      const inP = t.players.get(inId);
      if (!inP || t.onCourt.includes(inId)) throw new Error('Ese jugador no está en el banquillo.');
      if (inP.hurt) throw new Error(`${inP.p.name} está lesionado.`);
      if (!available(inP)) throw new Error(`${inP.p.name} está eliminado por faltas.`);
      const outP = ps(t, outId);
      t.protect.set(inId, ticks + 12);
      swap(t, idx, inP, outP);
    },
    swapSlots(side, aId, bId) {
      if (phase === 'done') throw new Error('El partido ha terminado.');
      const t = sideOf(side);
      const a = t.onCourt.indexOf(aId), b = t.onCourt.indexOf(bId);
      if (a < 0 || b < 0 || a === b) throw new Error('Los dos jugadores tienen que estar en pista.');
      [t.onCourt[a], t.onCourt[b]] = [t.onCourt[b], t.onCourt[a]];
      const names = ['', 'base', 'escolta', 'alero', 'ala-pívot', 'pívot'];
      log(t, `${t.team.short} reorganiza: ${ps(t, bId).p.name} pasa a ${names[a + 1]} y ${ps(t, aId).p.name} a ${names[b + 1]}`, { k: 'swap', p: aId, o: bId });
    },
    timeout: callTimeout,
    giveOrder(side, kind) {
      if (phase === 'done') throw new Error('El partido ha terminado.');
      if (!ORDER_INFO[kind]) throw new Error('Esa orden no existe.');
      const t = sideOf(side);
      const wait = ORDER_COOLDOWN - (ticks - t.lastOrderTick);
      if (wait > 0) throw new Error('Acabas de dar una orden: espera un poco para que la oigan.');
      // Repetir siempre lo mismo hace que dejen de escuchar
      const n = t.orderCount[kind] ?? 0;
      t.orderCount[kind] = n + 1;
      const power = Math.pow(0.82, n);
      t.order = { kind, until: ticks + ORDER_TICKS, power };
      t.lastOrderTick = ticks;
      const mine = inertia(t);
      if (kind === 'animo') push(t, (mine < 0 ? 0.3 : 0.12) * power);
      if (kind === 'calma' && mine < 0) momentum *= 1 - 0.45 * power;
      log(t, `El entrenador de ${t.team.short} grita: ${ORDER_INFO[kind].label}`, { k: 'bench' });
    },
    order: side => { const o = sideOf(side).order; return o && o.until > ticks ? { kind: o.kind, left: o.until - ticks } : null; },
    orderWait: side => Math.max(0, ORDER_COOLDOWN - (ticks - sideOf(side).lastOrderTick)),
    setFinalPlay(side, kind, shooterId, play) { sideOf(side).finalPlay = { kind, ...(shooterId ? { shooterId } : {}), ...(play ? { play } : {}) }; },
    finalPlay: side => sideOf(side).finalPlay,
    setFinalDefense(side, kind) { sideOf(side).finalDef = kind; },
    setTactic(side, tactic, keepPlan = false) {
      const t = sideOf(side);
      t.team = { ...t.team, tactic };
      refresh(t);
      if (keepPlan) { if (tactic.id === t.base.id) t.base = tactic; return; }
      t.base = tactic; t.planAuto = false; t.planIdx = -1;
    },
    setInstructions(side, playerId, next) {
      const t = sideOf(side);
      if (!t.players.has(playerId)) throw new Error('Ese jugador no está convocado.');
      t.team = { ...t.team, instructions: { ...(t.team.instructions ?? {}), [playerId]: next } };
    },
    instructions: side => sideOf(side).team.instructions ?? {},
    setPlanAuto(side, on) {
      const t = sideOf(side);
      t.planAuto = on;
      if (!on) { t.planIdx = -1; }
    },
    planAuto: side => sideOf(side).planAuto && !!sideOf(side).team.plans?.length,
    familiarity: side => courtFamiliarity(sideOf(side)),
    setAutoSubs(side, on) { sideOf(side).autoSubs = on; },
    boost(side, deltas) {
      // Ajuste de atributos para lo que queda de partido (charla del descanso). Copia: no toca los datos de entrada
      for (const [id, d] of Object.entries(deltas)) {
        const st = sideOf(side).players.get(id);
        if (!st || !d) continue;
        const attrs = { ...st.p.attrs };
        for (const k of Object.keys(attrs) as (keyof typeof attrs)[]) attrs[k] = clamp(Math.round(attrs[k] + d), 1, 99);
        st.p = { ...st.p, attrs };
        st.rating = overall(st.p);
      }
    },
    result() { if (!final) throw new Error('El partido no ha terminado.'); return final; },
  };
}

/** Valoración PIR (la de la Euroliga y la ACB) */
export function pir(l: PlayerLine): number {
  const missedFg = (l.fg2a - l.fg2m) + (l.fg3a - l.fg3m);
  const missedFt = l.fta - l.ftm;
  return l.pts + l.oreb + l.dreb + l.ast + l.stl + l.blk + l.fd
    - missedFg - missedFt - l.tov - l.blkAgainst - l.pf;
}
