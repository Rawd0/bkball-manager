// Motor de partido posesión a posesión de BKBALL MANAGER.
// Cada posesión: (transición) → jugada → ejecutor → pérdida / falta / tiro → rebote.
import { PARAMS, type ShotType } from './params.js';
import { Rng } from './rng.js';
import {
  pairKey, type DefenseScheme, type GameEvent, type GameResult, type PlayerInstructions, type PlayType, type Player, type PlayerLine, type Position, type Tactic, type Team, type TeamLine,
} from './types.js';

// ---------- Definición de las jugadas ----------

/** Reparto de tipos de tiro que genera cada sistema */
/** Ajuste de la calidad defensiva según lo que se decide cerrar */
const DEF_FOCUS: Record<'equilibrada' | 'cerrar_zona' | 'negar_triple', Record<ShotType, number>> = {
  equilibrada: { rim: 0, post: 0, mid: 0, three: 0 },
  cerrar_zona: { rim: 3, post: 3, mid: 0, three: -2.5 },
  negar_triple: { rim: -2.5, post: -1.5, mid: 0, three: 3 },
};

const PLAY_SHOTS: Record<PlayType, Record<ShotType, number>> = {
  pickAndRoll: { rim: 0.36, post: 0.00, mid: 0.20, three: 0.44 },
  post:        { rim: 0.10, post: 0.62, mid: 0.08, three: 0.20 },
  isolation:   { rim: 0.34, post: 0.04, mid: 0.32, three: 0.30 },
  offScreen:   { rim: 0.05, post: 0.00, mid: 0.33, three: 0.62 },
  cutsMotion:  { rim: 0.45, post: 0.02, mid: 0.08, three: 0.45 },
  drive:       { rim: 0.66, post: 0.00, mid: 0.12, three: 0.22 },
  horns:       { rim: 0.32, post: 0.10, mid: 0.22, three: 0.36 },
  handoff:     { rim: 0.28, post: 0.00, mid: 0.24, three: 0.48 },
  flex:        { rim: 0.52, post: 0.08, mid: 0.16, three: 0.24 },
};

/** Peso de cada posición como ejecutor en cada sistema */
const PLAY_ROLE: Record<PlayType, Record<Position, number>> = {
  pickAndRoll: { 1: 1.6, 2: 1.2, 3: 0.8, 4: 0.9, 5: 1.1 },
  post:        { 1: 0.3, 2: 0.5, 3: 0.9, 4: 1.4, 5: 1.7 },
  isolation:   { 1: 1.3, 2: 1.4, 3: 1.2, 4: 0.7, 5: 0.5 },
  offScreen:   { 1: 0.9, 2: 1.5, 3: 1.3, 4: 0.7, 5: 0.3 },
  cutsMotion:  { 1: 1.0, 2: 1.0, 3: 1.1, 4: 1.0, 5: 0.9 },
  drive:       { 1: 1.4, 2: 1.3, 3: 1.2, 4: 0.7, 5: 0.4 },
  horns:       { 1: 1.4, 2: 0.9, 3: 0.8, 4: 1.2, 5: 1.2 },
  handoff:     { 1: 1.1, 2: 1.5, 3: 1.2, 4: 0.8, 5: 0.9 },
  flex:        { 1: 0.8, 2: 1.0, 3: 1.2, 4: 1.3, 5: 1.0 },
};
const PNR_PLAYS = new Set<PlayType>(['pickAndRoll', 'horns', 'handoff']);

const PLAY_NAMES: Record<PlayType, string> = {
  pickAndRoll: 'pick and roll', post: 'juego de poste', isolation: 'aislamiento',
  offScreen: 'salida de bloqueo', cutsMotion: 'cortes', drive: 'penetración',
  horns: 'cuernos', handoff: 'mano a mano', flex: 'flex',
};

/** Efecto de cada defensa base sobre la calidad defensiva por tipo de tiro y el reparto de tiros del rival */
const SCHEME: Record<DefenseScheme, { def: Record<ShotType, number>; dist: Record<ShotType, number>; to: number; foul: number; offReb: number }> = {
  individual: { def: { rim: 0, post: 0, mid: 0, three: 0 }, dist: { rim: 1, post: 1, mid: 1, three: 1 }, to: 1, foul: 1, offReb: 1 },
  zona23:     { def: { rim: 6, post: 6, mid: -2, three: -6 }, dist: { rim: 0.88, post: 0.85, mid: 1.05, three: 1.18 }, to: 0.96, foul: 0.88, offReb: 1.1 },
  zona32:     { def: { rim: -4, post: -5, mid: 1, three: 3 }, dist: { rim: 1.1, post: 1.15, mid: 1, three: 0.9 }, to: 1.04, foul: 0.92, offReb: 1.12 },
  zona131:    { def: { rim: 1, post: -3, mid: -1, three: -3 }, dist: { rim: 1, post: 1.05, mid: 1, three: 1.08 }, to: 1.12, foul: 0.95, offReb: 1.15 },
};

/** Comodidad 0–1 de un jugador en un puesto: la que trae calculada o una estimación por distancia */
const fitIn = (p: Player, slot: Position) => {
  const v = p.posFit?.[slot];
  if (v != null) return v / 100;
  const d = Math.abs(p.position - slot);
  return d === 0 ? 1 : d === 1 ? 0.85 : d === 2 ? 0.6 : 0.35;
};

// ---------- Estado del partido ----------

interface PState {
  p: Player;
  energy: number;
  fouls: number;
  line: PlayerLine;
}

interface TState {
  team: Team;
  players: Map<string, PState>;
  onCourt: string[];
  teamFouls: number;
  line: TeamLine;
  /** Posesiones de ataque con el plus de concentración de un tiempo muerto */
  focus: number;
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

/** Valoración global sencilla por posición, para decidir rotaciones */
export function overall(p: Player): number {
  const a = p.attrs;
  switch (p.position) {
    case 1: return (a.passing + a.ballHandling + a.vision + a.three + a.perimeterDef + a.iq + a.speed) / 7;
    case 2: return (a.three + a.midRange + a.finishing + a.ballHandling + a.perimeterDef + a.speed) / 6;
    case 3: return (a.three + a.finishing + a.perimeterDef + a.defReb + a.iq + a.jumping) / 6;
    case 4: return (a.finishing + a.post + a.interiorDef + a.defReb + a.offReb + a.strength) / 6;
    case 5: return (a.finishing + a.post + a.interiorDef + a.block + a.defReb + a.offReb + a.strength) / 7;
  }
}

function newLine(p: Player, started: boolean): PlayerLine {
  return {
    playerId: p.id, name: p.name, seconds: 0, pts: 0, fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0,
    oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fd: 0, blkAgainst: 0, plusMinus: 0, started,
  };
}

function initTeam(team: Team): TState {
  const players = new Map<string, PState>();
  for (const p of team.players) {
    const energy = Math.max(0.35, Math.min(1, team.mods?.energy?.[p.id] ?? 1));
    players.set(p.id, { p, energy, fouls: 0, line: newLine(p, team.starters.includes(p.id)) });
  }
  return {
    team, players, onCourt: [...team.starters], teamFouls: 0, focus: 0, autoSubs: true, protect: new Map(), entered: new Map(),
    timeoutsUsed: { h1: 0, h2: 0, ot: {} }, lastTimeoutTick: -100, base: team.tactic, planIdx: -1, planAuto: true,
    line: { teamId: team.id, name: team.name, pts: 0, possessions: 0, quarters: [], players: [], pairSeconds: {} },
  };
}

/**
 * Cohesión del quinteto en pista, 0–1 (0,5 = neutro): dominio del sistema, química entre los cinco y vestuario.
 * Afecta a pérdidas, calidad de tiro y asistencias.
 */
function cohesion(t: TState): number {
  const m = t.team.mods;
  if (!m) return PARAMS.cohesionNeutral + (t.focus > 0 ? 0.08 : 0);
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

export interface SimOptions {
  /** Guardar el play-by-play (desactivar en calibración para ir más rápido) */
  events?: boolean;
  /** Equipos (0 local, 1 visitante) que piden tiempos muertos solos cuando el rival hace un parcial (partido en directo) */
  aiTimeouts?: (0 | 1)[];
}

export type Side = 0 | 1;

/** Estado visible de un jugador durante el partido */
export interface LivePlayer { id: string; energy: number; fouls: number; onCourt: boolean; line: PlayerLine; protectedTicks: number; slot: Position | null; fit: number | null }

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
  score(): [number, number];
  quarters(side: Side): number[];
  teamFouls(side: Side): number;
  timeoutsLeft(side: Side): number;
  /** Parcial en curso: equipo que lo hace y puntos seguidos */
  run(): { side: Side; pts: number } | null;
  players(side: Side): LivePlayer[];
  tactic(side: Side): Team['tactic'];
  autoSubs(side: Side): boolean;
  /** Decisiones del entrenador (lanzan un error con el motivo si no se pueden aplicar) */
  substitute(side: Side, outId: string, inId: string): void;
  /** Intercambia los puestos de dos jugadores que están en pista */
  swapSlots(side: Side, aId: string, bId: string): void;
  timeout(side: Side): void;
  /** Cambia el sistema a mano (apaga el plan de partido automático; el nuevo pasa a ser el de partida).
   *  Con `keepPlan`, solo retoca el sistema que se juega ahora y el plan sigue activo */
  setTactic(side: Side, tactic: Team['tactic'], keepPlan?: boolean): void;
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
  const teams: [TState, TState] = [initTeam(home), initTeam(away)];
  const events: GameEvent[] = [];
  const logEvents = opts.events ?? true;
  let period = 1;
  let clock = 600;

  const score = (): [number, number] => [teams[0].line.pts, teams[1].line.pts];
  const log = (t: TState, text: string) => {
    if (logEvents) events.push({ period, clock: Math.max(0, Math.round(clock)), teamId: t.team.id, text, score: score() });
  };
  const ps = (t: TState, id: string) => t.players.get(id)!;
  const court = (t: TState) => t.onCourt.map(id => ps(t, id));
  const other = (t: TState) => (t === teams[0] ? teams[1] : teams[0]);
  // Puesto que ocupa en pista (orden del quinteto) y lo que le cuesta jugar ahí
  const slotOf = (t: TState, st: PState) => (Math.max(0, t.onCourt.indexOf(st.p.id)) + 1) as Position;
  const pen = (t: TState, st: PState) => 1 - fitIn(st.p, slotOf(t, st));
  const ins = (t: TState, st: PState): PlayerInstructions => t.team.instructions?.[st.p.id] ?? {};
  const scheme = (t: TState) => SCHEME[t.team.tactic.defense ?? 'individual'];
  const fullCourt = (t: TState) => t.team.tactic.fullCourt ?? 0;
  const defStyle = (t: TState, st: PState) => ins(t, st).defense ?? 'normal';
  /** Evitar faltas: se pita menos, pero se defiende más blando */
  const avoid = (t: TState) => (t.team.tactic.fouls === 'evitar' ? 0.72 : 1);

  // ----- Tiempo y cansancio -----
  const runClock = (seconds: number) => {
    const s = Math.min(seconds, clock);
    clock -= s;
    for (const t of teams) {
      const pace = t.team.tactic.pace;
      const pairs = t.line.pairSeconds!;
      for (let i = 0; i < t.onCourt.length; i++) for (let j = i + 1; j < t.onCourt.length; j++) {
        const k = pairKey(t.onCourt[i], t.onCourt[j]);
        pairs[k] = (pairs[k] ?? 0) + s;
      }
      for (const st of t.players.values()) {
        if (t.onCourt.includes(st.p.id)) {
          st.line.seconds += s;
          const drain = PARAMS.drainPerSecond * (1.35 - st.p.attrs.stamina / 100) * (0.8 + 0.4 * pace) * (1 + 0.25 * fullCourt(t));
          st.energy = Math.max(0, st.energy - drain * s);
        } else {
          st.energy = Math.min(1, st.energy + PARAMS.recoverPerSecond * s);
        }
      }
    }
  };

  // ----- Puntos y +/- -----
  let runSide: Side | null = null, runPts = 0;
  const addPoints = (t: TState, shooter: PState, pts: number) => {
    const side: Side = t === teams[0] ? 0 : 1;
    if (runSide !== side) { runSide = side; runPts = 0; }
    runPts += pts;
    shooter.line.pts += pts;
    t.line.pts += pts;
    for (const st of court(t)) st.line.plusMinus += pts;
    for (const st of court(other(t))) st.line.plusMinus -= pts;
  };

  // ----- Rotaciones: en cada balón muerto -----
  const available = (t: TState, st: PState) => st.fouls < PARAMS.foulOut;
  const foulTrouble = (st: PState) => period < 4 && st.fouls >= period + 1;

  // Valoración que lleva en el partido por minuto: quien está en racha aguanta más en pista
  const hot = (st: PState) => {
    const min = st.line.seconds / 60;
    return min >= 3 && (pir(st.line) / min >= 0.7 || st.line.pts / min >= 0.75);
  };
  const stint = (t: TState, st: PState) => ticks - (t.entered.get(st.p.id) ?? -100);
  /** Lo que aporta un jugador en un puesto ahora mismo (calidad, comodidad en el puesto y energía) */
  /** Últimos 3 minutos del último cuarto (o prórroga) con 6 puntos o menos de diferencia */
  const clutchTime = () => period >= 4 && clock <= 180 && Math.abs(teams[0].line.pts - teams[1].line.pts) <= 6;
  const value = (st: PState, slot: Position) => overall(st.p) * Math.pow(fitIn(st.p, slot), 2) * (0.55 + 0.45 * st.energy);
  /** Minutos que le faltan (+) o le sobran (−) a estas alturas según el reparto que quiere el entrenador */
  const owed = (t: TState, st: PState) => {
    const target = t.team.mods?.minutes?.[st.p.id];
    if (target == null) return 0;
    const done = Math.min(1, ((Math.min(period, 4) - 1) * 600 + (period <= 4 ? 600 - clock : 600)) / 2400);
    return target * done - st.line.seconds / 60;
  };

  const substitutions = (t: TState) => {
    const rot = t.team.tactic.rotation ?? 'normal';
    const tiredShift = rot === 'corta' ? -0.1 : rot === 'larga' ? 0.06 : 0;
    const minStint = rot === 'corta' ? 18 : rot === 'larga' ? 10 : 14;
    const backAt = rot === 'corta' ? 0.86 : rot === 'larga' ? 0.97 : 0.93;
    for (let i = 0; i < t.onCourt.length; i++) {
      const slot = (i + 1) as Position;
      const cur = ps(t, t.onCourt[i]);
      const mustLeave = !available(t, cur);
      if (!t.autoSubs && !mustLeave) continue;
      const guarded = (t.protect.get(cur.p.id) ?? -1) > ticks && cur.energy > 0.45;
      const onFire = hot(cur);
      // Cargado de faltas: 2 en el primer cuarto, 3 en el segundo... (uno más si está en racha)
      const trouble = period < 4 && cur.fouls >= period + 1 + (onFire ? 1 : 0);
      const tiredAt = (onFire ? PARAMS.subOutEnergy - 0.14 : PARAMS.subOutEnergy) + tiredShift;
      // Nadie sale antes de un par de minutos en pista, salvo que esté fundido
      const settled = stint(t, cur) >= minStint || cur.energy < 0.55;
      // Si ya lleva muchos más minutos de los previstos para su rol, descansa antes (salvo en los finales igualados)
      const overUsed = !clutchTime() && owed(t, cur) < -4;
      const shouldLeave = mustLeave || (!guarded && settled && (cur.energy < tiredAt + (overUsed ? 0.12 : 0) || trouble));
      const bench = [...t.players.values()].filter(s => !t.onCourt.includes(s.p.id) && available(t, s));
      // Los titulares descansados vuelven, si el que está no va en racha y el titular encaja en el puesto
      if (!shouldLeave && !cur.line.started && !guarded && !onFire && settled) {
        const back = bench
          .filter(s => s.line.started && !foulTrouble(s) && s.energy > backAt && fitIn(s.p, slot) >= 0.8)
          .sort((a, b) => value(b, slot) - value(a, slot))[0];
        if (back && value(back, slot) > value(cur, slot) * 1.05) { swap(t, i, back, cur); continue; }
      }
      if (!shouldLeave) continue;
      const fresh = bench.filter(s => s.energy > PARAMS.subInEnergy || mustLeave);
      if (!fresh.length) continue;
      // El sustituto: el que más aporta en ESE puesto; evita sacar a alguien fuera de su sitio si hay otra opción
      const ranked = fresh
        .map(s => ({ s, score: value(s, slot) - (foulTrouble(s) ? 20 : 0) + (clutchTime() ? 0 : Math.max(-15, Math.min(15, owed(t, s) * 2.2))), fit: fitIn(s.p, slot) }))
        .sort((a, b) => b.score - a.score);
      const pick = ranked.find(r => r.fit >= 0.7) ?? ranked[0];
      if (!mustLeave && pick.fit < 0.6 && cur.energy > 0.5) continue;
      if (mustLeave || trouble || pick.score > value(cur, slot) * 0.92 || cur.energy < 0.5) swap(t, i, pick.s, cur);
    }
  };
  const swap = (t: TState, idx: number, inP: PState, outP: PState) => {
    t.onCourt[idx] = inP.p.id;
    t.entered.set(inP.p.id, ticks);
    log(t, `Cambio en ${t.team.short}: entra ${inP.p.name}, sale ${outP.p.name}`);
  };

  // ----- Faltas -----
  const commitFoul = (def: TState, fouler: PState, fouled: PState | null) => {
    fouler.fouls++;
    fouler.line.pf++;
    if (fouled) fouled.line.fd++;
    def.teamFouls++;
    if (fouler.fouls >= PARAMS.foulOut) {
      log(def, `${fouler.p.name} queda eliminado por faltas`);
      if (def.onCourt.includes(fouler.p.id)) substitutions(def);
    }
  };

  const freeThrows = (off: TState, shooter: PState, n: number): boolean => {
    let lastMade = false;
    let made = 0;
    for (let i = 0; i < n; i++) {
      shooter.line.fta++;
      const p = PARAMS.ftBase + PARAMS.ftSlope * shooter.p.attrs.freeThrow / 100 - (1 - shooter.energy) * 0.05;
      lastMade = rng.chance(p);
      if (lastMade) { shooter.line.ftm++; addPoints(off, shooter, 1); made++; }
    }
    log(off, `${shooter.p.name} anota ${made} de ${n} tiros libres`);
    return lastMade;
  };

  // ----- Rebote -----
  /** Devuelve true si el rebote es ofensivo */
  const rebound = (off: TState, def: TState, afterFt: boolean): boolean => {
    const offPow = court(off).reduce((s, st) => s + (st.p.attrs.offReb + (st.p.heightCm - 200) * 0.8) * (ins(off, st).crash ? 1.3 : 1), 0);
    const defPow = court(def).reduce((s, st) => s + st.p.attrs.defReb + (st.p.heightCm - 200) * 0.8, 0);
    const base = afterFt ? PARAMS.offRebAfterFt : PARAMS.offRebBase;
    const focus = 0.75 + 0.5 * off.team.tactic.offRebFocus;
    const p = base * focus * scheme(def).offReb * Math.pow(Math.max(offPow, 1) / Math.max(defPow, 1), 1.2);
    const isOff = rng.chance(Math.min(0.6, p));
    const t = isOff ? off : def;
    const who = rng.weighted(court(t), court(t).map(st =>
      Math.pow(isOff ? st.p.attrs.offReb : st.p.attrs.defReb, 2) * (1 + (st.p.heightCm - 195) / 40) * (isOff && ins(t, st).crash ? 1.5 : 1)));
    if (isOff) { who.line.oreb++; log(off, `Rebote ofensivo de ${who.p.name}`); }
    else { who.line.dreb++; log(def, `Rebote defensivo de ${who.p.name}`); }
    lastRebounder = who;
    return isOff;
  };
  let lastRebounder: PState | null = null;

  // ----- Una acción de ataque (puede repetirse tras rebote ofensivo) -----
  type Outcome = 'score' | 'defReb' | 'turnover' | 'steal' | 'endPeriod';

  const attack = (off: TState, def: TState, transition: boolean, putback: PState | null): Outcome => {
    const tac = off.team.tactic;
    const offCourt = court(off);
    let defCourt = court(def);

    // Falta táctica: perdiendo al final, se para el reloj mandando a la línea al peor tirador de libres
    if (!putback && def.team.tactic.fouls === 'tactica' && period >= 4 && clock <= 75 && clock > 2) {
      const behind = off.line.pts - def.line.pts;
      if (behind >= 1 && behind <= 9) {
        const target = offCourt.reduce((a, b) => (b.p.attrs.freeThrow < a.p.attrs.freeThrow ? b : a));
        for (;;) {
          runClock(Math.min(clock, rng.range(1, 3)));
          const fouler = defCourt.reduce((a, b) => (b.fouls < a.fouls ? b : a));
          commitFoul(def, fouler, target);
          defCourt = court(def);
          if (def.teamFouls > PARAMS.teamFoulBonus) {
            log(def, `Falta táctica de ${fouler.p.name} sobre ${target.p.name}`);
            const last = freeThrows(off, target, 2);
            if (last) return 'score';
            return rebound(off, def, true) ? attack(off, def, false, lastRebounder) : 'defReb';
          }
          log(def, `Falta táctica de ${fouler.p.name} (sin bonus todavía)`);
          if (clock <= 0) return 'endPeriod';
        }
      }
    }

    // Duración
    let dur: number;
    if (putback) dur = rng.range(2, 5);
    else if (transition) dur = Math.max(3, rng.normal(PARAMS.transitionSeconds, 2));
    else {
      const paceFactor = 1 + PARAMS.paceSpread * (0.5 - (tac.pace + def.team.tactic.pace) / 2) * 2;
      const clockFactor = tac.clock === 'agotar' ? 1.32 : tac.clock === 'rapido' ? 0.72 : 1;
      dur = Math.max(4, Math.min(24, rng.normal(PARAMS.possessionSeconds * paceFactor * clockFactor, 4)));
    }
    if (dur >= clock) {
      // Último ataque del periodo: se lanza igualmente si da tiempo
      if (clock < 1.5) { runClock(clock); return 'endPeriod'; }
      dur = clock - 0.5;
    }
    runClock(dur);

    // 1. Pérdida
    if (!putback) {
      const handler = rng.weighted(offCourt, offCourt.map(st => Math.pow(st.p.attrs.ballHandling, 2) * (ins(off, st).creator ? 2.2 : 1)));
      const dt = def.team.tactic;
      const playsTotal = Object.values(tac.plays).reduce((a, b) => a + (b ?? 0), 0) || 1;
      const pnrShare = [...PNR_PLAYS].reduce((a, k) => a + (tac.plays[k] ?? 0), 0) / playsTotal;
      const trap = dt.pnrCoverage === 'blitz' ? 0.3 : dt.pnrCoverage === 'hedge' ? 0.12 : 0;
      const press = (0.85 + 0.3 * dt.defPressure) * scheme(def).to * (1 + 0.25 * fullCourt(def)) * (1 + pnrShare * trap);
      // Quien no domina el sistema se equivoca más (por debajo de 0,6 de dominio)
      const skill = (handler.p.attrs.ballHandling + handler.p.attrs.iq) / 2 - pen(off, handler) * 12
        - Math.max(0, 0.6 - playerFamiliarity(off, handler.p.id)) * 20;
      const defSteal = defCourt.reduce((s, st) => s + st.p.attrs.steal, 0) / 5;
      const outOfPos = offCourt.reduce((a, st) => a + pen(off, st), 0) / 5;
      const pTO = PARAMS.turnoverBase * press * (1 + (defSteal - skill) / 120) * (transition ? 1.1 : 1)
        * (1 + (PARAMS.cohesionNeutral - cohesion(off)) * PARAMS.cohesionTurnover) * (1 + outOfPos * 0.35);
      if (rng.chance(pTO)) {
        const loser = rng.weighted(offCourt, offCourt.map(st => st === handler ? 3 : 1 + st.p.attrs.ballHandling / 100));
        loser.line.tov++;
        const r = rng.next();
        if (r < PARAMS.stealShareOfTurnovers) {
          const stealer = rng.weighted(defCourt, defCourt.map(st => Math.pow(st.p.attrs.steal, 2) * (defStyle(def, st) === 'agresiva' ? 1.6 : defStyle(def, st) === 'conservadora' ? 0.6 : 1)));
          stealer.line.stl++;
          log(off, `Pérdida de ${loser.p.name}, robo de ${stealer.p.name}`);
          return 'steal';
        }
        if (r < PARAMS.stealShareOfTurnovers + PARAMS.offensiveFoulShare) {
          commitFoul(off, loser, null);
          off.teamFouls--; // la falta en ataque no suma a las de equipo en este prototipo
          log(off, `Falta en ataque de ${loser.p.name}`);
          return 'turnover';
        }
        log(off, `Pérdida de ${loser.p.name}`);
        return 'turnover';
      }

      // 2. Falta sin tiro
      const pFoul = PARAMS.nonShootingFoulBase * (0.8 + 0.4 * def.team.tactic.defPressure) * scheme(def).foul * (1 + 0.2 * fullCourt(def)) * avoid(def);
      if (rng.chance(pFoul)) {
        const fouler = rng.weighted(defCourt, defCourt.map(st => (defStyle(def, st) === 'agresiva' ? 1.5 : defStyle(def, st) === 'conservadora' ? 0.6 : 1)));
        const fouled = rng.weighted(offCourt, offCourt.map(st => st.p.attrs.ballHandling));
        commitFoul(def, fouler, fouled);
        if (def.teamFouls > PARAMS.teamFoulBonus) {
          log(def, `Falta de ${fouler.p.name} (bonus)`);
          const last = freeThrows(off, fouled, 2);
          if (last) return 'score';
          return rebound(off, def, true) ? attack(off, def, false, lastRebounder) : 'defReb';
        }
        log(def, `Falta de ${fouler.p.name}`);
        defCourt = court(def); // por si alguien fue eliminado
        // El ataque sigue con algo menos de reloj
        runClock(Math.min(clock, rng.range(2, 6)));
        if (clock <= 0) return 'endPeriod';
      }
    }

    // 3. Jugada y tipo de tiro
    let shotType: ShotType;
    let play: PlayType | 'transition' | 'putback';
    if (putback) { play = 'putback'; shotType = 'rim'; }
    else if (transition) {
      play = 'transition';
      shotType = rng.weighted<ShotType>(['rim', 'mid', 'three'], [0.6, 0.1, 0.3]);
    } else {
      const plays = (Object.keys(tac.plays) as PlayType[]).filter(k => PLAY_SHOTS[k] && (tac.plays[k] ?? 0) > 0);
      play = plays.length ? rng.weighted(plays, plays.map(k => tac.plays[k] ?? 0)) : 'pickAndRoll';
      const dist = { ...PLAY_SHOTS[play] };
      const sd = scheme(def).dist;
      for (const k of Object.keys(dist) as ShotType[]) dist[k] *= sd[k];
      if (PNR_PLAYS.has(play) && def.team.tactic.pnrCoverage === 'drop') { dist.mid *= 1.3; dist.rim *= 0.85; }
      const df = def.team.tactic.defFocus ?? 'equilibrada';
      if (df === 'cerrar_zona') { dist.three *= 1.2; dist.rim *= 0.85; dist.post *= 0.88; }
      else if (df === 'negar_triple') { dist.three *= 0.78; dist.rim *= 1.12; dist.mid *= 1.1; }
      dist.three *= PARAMS.threeShare * (1 + 0.5 * tac.shotBias);
      dist.rim *= 1 - 0.25 * tac.shotBias;
      dist.post *= 1 - 0.25 * tac.shotBias;
      const types: ShotType[] = ['rim', 'post', 'mid', 'three'];
      shotType = rng.weighted(types, types.map(k => dist[k]));
    }

    // 4. Ejecutor y defensor
    const effShot = (st: PState) => Math.max(1, shotAttr(st.p, shotType) - pen(off, st) * 18);
    const shooter = putback ?? rng.weighted(offCourt, offCourt.map(st => {
      const role = play === 'transition' ? 1 + st.p.attrs.speed / 100 : PLAY_ROLE[play as PlayType][slotOf(off, st)];
      const i = ins(off, st);
      const vol = i.shots === 1 ? 1.6 : i.shots === -1 ? 0.55 : 1;
      const zone = !i.zone || i.zone === 'auto' ? 1
        : (i.zone === 'triple') === (shotType === 'three') ? 1.5 : i.zone === 'dentro' && (shotType === 'rim' || shotType === 'post') ? 1.5 : 0.75;
      const create = i.creator && (play === 'pickAndRoll' || play === 'isolation' || play === 'handoff' || play === 'horns') ? 1.3 : 1;
      const goTo = tac.goTo === st.p.id ? 1.9 : 1;
      const cl = clutchTime() ? 1 + 0.4 * (off.team.mods?.clutch?.[st.p.id] ?? 0) : 1;
      return role * vol * zone * create * goTo * cl * Math.pow(effShot(st), 2.2) * (0.6 + 0.4 * st.energy);
    }));
    // Defensor: el que tiene el marcaje asignado; si se cambia en el bloqueo, cualquiera; si no, el de su puesto
    const marked = defCourt.find(st => ins(def, st).mark === shooter.p.id);
    const isPnr = PNR_PLAYS.has(play as PlayType);
    const cov = def.team.tactic.pnrCoverage ?? 'drop';
    const defender = marked ?? (isPnr && cov === 'switch' && rng.chance(0.45) ? rng.pick(defCourt) : defCourt[slotOf(off, shooter) - 1] ?? defCourt[0]);
    const helpers = defCourt.filter(st => st !== defender);
    let defQuality = defAttr(defender.p, shotType) - pen(def, defender) * 20 + scheme(def).def[shotType]
      + (defStyle(def, defender) === 'agresiva' ? 3 : defStyle(def, defender) === 'conservadora' ? -2 : 0)
      + DEF_FOCUS[def.team.tactic.defFocus ?? 'equilibrada'][shotType] - (def.team.tactic.fouls === 'evitar' ? 2.5 : 0);
    if (isPnr) {
      if (cov === 'drop') defQuality += shotType === 'rim' || shotType === 'post' ? 4 : shotType === 'mid' ? -4 : 0;
      else if (cov === 'hedge') defQuality += shotType === 'rim' ? -2 : 1;
      else if (cov === 'blitz') defQuality += shotType === 'three' ? -6 : shotType === 'mid' ? -3 : 0;
    }
    if (shotType === 'rim') {
      const help = Math.max(...helpers.map(st => st.p.attrs.interiorDef + st.p.attrs.block * 0.5)) / 1.5;
      defQuality = defQuality * 0.6 + help * 0.4;
    }
    defQuality *= 0.85 + 0.15 * defender.energy;

    // Probabilidad de acierto
    let pMake = PARAMS.baseMake[shotType]
      + PARAMS.attrSlope[shotType] * (effShot(shooter) - defQuality) / 100
      - PARAMS.fatiguePenalty * (1 - shooter.energy);
    if (transition && shotType === 'rim') pMake += PARAMS.transitionRimBonus;
    if (!transition && !putback && tac.clock === 'agotar') pMake -= 0.012; // tiros forzados al final de posesión
    if (putback) pMake += 0.03;
    if (clutchTime()) pMake += 0.03 * (off.team.mods?.clutch?.[shooter.p.id] ?? 0);
    // Si se supera la presión a toda pista, el ataque llega con ventaja
    if (!putback && !transition) pMake += 0.035 * fullCourt(def);
    pMake += (cohesion(off) - PARAMS.cohesionNeutral) * PARAMS.cohesionShot - (cohesion(def) - PARAMS.cohesionNeutral) * PARAMS.cohesionShot * 0.5;
    pMake = Math.max(0.05, Math.min(0.85, pMake));
    const is3 = shotType === 'three';
    const pts = is3 ? 3 : 2;
    const shotName = shotType === 'three' ? 'triple' : shotType === 'mid' ? 'tiro de media distancia'
      : shotType === 'post' ? 'tiro desde el poste' : 'bandeja';
    const playText = play === 'transition' ? ' en contraataque' : play === 'putback' ? ' tras rebote'
      : play === 'post' && shotType !== 'post' ? ' tras pase desde el poste' : ` (${PLAY_NAMES[play as PlayType]})`;

    // 5. Falta en el tiro
    const pShootFoul = PARAMS.shootingFoul[shotType] * (0.8 + 0.4 * def.team.tactic.defPressure) * scheme(def).foul * avoid(def)
      * (defStyle(def, defender) === 'agresiva' ? 1.35 : defStyle(def, defender) === 'conservadora' ? 0.7 : 1)
      * (1 + (shooter.p.attrs.strength - defender.p.attrs.strength) / 200);
    if (rng.chance(pShootFoul)) {
      commitFoul(def, defender, shooter);
      if (rng.chance(pMake * PARAMS.andOneFactor)) {
        if (is3) { shooter.line.fg3a++; shooter.line.fg3m++; } else { shooter.line.fg2a++; shooter.line.fg2m++; }
        addPoints(off, shooter, pts);
        log(off, `${shooter.p.name} anota ${shotName}${playText} con falta de ${defender.p.name}`);
        const last = freeThrows(off, shooter, 1);
        if (last) return 'score';
        return rebound(off, def, true) ? attack(off, def, false, lastRebounder) : 'defReb';
      }
      log(off, `Falta de ${defender.p.name} sobre ${shooter.p.name} en el tiro`);
      const last = freeThrows(off, shooter, pts);
      if (last) return 'score';
      return rebound(off, def, true) ? attack(off, def, false, lastRebounder) : 'defReb';
    }

    // 6. Tapón
    if (is3) shooter.line.fg3a++; else shooter.line.fg2a++;
    const pBlock = PARAMS.blockRate[shotType] * Math.pow(Math.max(...defCourt.map(st => st.p.attrs.block)) / 60, 1.5);
    if (rng.chance(pBlock)) {
      const blocker = rng.weighted(defCourt, defCourt.map(st => Math.pow(st.p.attrs.block, 2)));
      blocker.line.blk++;
      shooter.line.blkAgainst++;
      log(def, `Tapón de ${blocker.p.name} a ${shooter.p.name}`);
      return rebound(off, def, false) ? attack(off, def, false, rng.chance(PARAMS.putbackShare) ? lastRebounder : null) : 'defReb';
    }

    // 7. Tiro
    if (rng.chance(pMake)) {
      if (is3) shooter.line.fg3m++; else shooter.line.fg2m++;
      addPoints(off, shooter, pts);
      let text = `${shooter.p.name} anota ${shotName}${playText}`;
      if (!putback && rng.chance(PARAMS.assistRate[shotType] * (play === 'isolation' ? 0.4 : 1) * (isPnr && cov === 'blitz' ? 1.15 : 1) * (1 + (cohesion(off) - PARAMS.cohesionNeutral) * 0.3))) {
        const mates = offCourt.filter(st => st !== shooter);
        const passer = rng.weighted(mates, mates.map(st => Math.pow((st.p.attrs.passing + st.p.attrs.vision) / 2, 2.5) * (ins(off, st).creator ? 1.6 : 1)));
        passer.line.ast++;
        text += `, asistencia de ${passer.p.name}`;
      }
      log(off, text);
      return 'score';
    }
    log(off, `${shooter.p.name} falla ${shotName}${playText}`);
    if (rebound(off, def, false)) {
      return attack(off, def, false, rng.chance(PARAMS.putbackShare) ? lastRebounder : null);
    }
    return 'defReb';
  };

  // ----- Bucle principal (máquina de estados: una posesión por tick) -----
  let possessionTeam = rng.chance(0.5) ? 0 : 1;
  const firstPossession = possessionTeam;
  let transitionNext = false;
  let phase: 'start' | 'play' | 'done' = 'start';
  let ticks = 0;
  let startPts = [0, 0];
  let final: GameResult | null = null;

  const startPeriod = () => {
    if (period <= 4) {
      // Alternancia simplificada del saque inicial de cada cuarto
      possessionTeam = (period === 1 || period === 4) ? firstPossession : 1 - firstPossession;
      clock = 600;
    } else {
      possessionTeam = rng.chance(0.5) ? 0 : 1;
      clock = 300;
    }
    for (const t of teams) t.teamFouls = 0;
    startPts = [teams[0].line.pts, teams[1].line.pts];
    transitionNext = false;
    phase = 'play';
  };

  const endPeriod = () => {
    teams[0].line.quarters.push(teams[0].line.pts - startPts[0]);
    teams[1].line.quarters.push(teams[1].line.pts - startPts[1]);
    if (period <= 4) {
      for (const t of teams) { substitutions(t); }
      // Descanso entre cuartos
      for (const t of teams) for (const st of t.players.values()) st.energy = Math.min(1, st.energy + (period === 2 ? 0.25 : 0.06));
    }
    if (period < 4) { period++; phase = 'start'; return; }
    period++;
    if (teams[0].line.pts === teams[1].line.pts) { phase = 'start'; return; }
    phase = 'done';
    for (const t of teams) t.line.players = t.team.players.map(p => ps(t, p.id).line);
    final = { seed, home: teams[0].line, away: teams[1].line, events, periods: period - 1 };
  };

  const timeoutsLeft = (side: Side) => {
    const u = teams[side].timeoutsUsed;
    if (period <= 2) return 2 - u.h1;
    if (period <= 4) return 3 - u.h2;
    return 1 - (u.ot[period] ?? 0);
  };

  const callTimeout = (side: Side) => {
    if (phase === 'done') throw new Error('El partido ha terminado.');
    if (timeoutsLeft(side) <= 0) throw new Error('No quedan tiempos muertos en esta parte.');
    const t = teams[side];
    if (period <= 2) t.timeoutsUsed.h1++; else if (period <= 4) t.timeoutsUsed.h2++; else t.timeoutsUsed.ot[period] = (t.timeoutsUsed.ot[period] ?? 0) + 1;
    for (const st of t.players.values()) st.energy = Math.min(1, st.energy + 0.05);
    t.focus = 6;
    t.lastTimeoutTick = ticks;
    if (runSide !== side) runPts = 0; // corta el parcial del rival
    log(t, `Tiempo muerto de ${t.team.short}`);
  };

  /** Plan de partido: elige el sistema según el marcador y el momento (solo si no se ha cambiado a mano) */
  const applyPlans = (t: TState) => {
    const rules = t.team.plans;
    if (!t.planAuto || !rules?.length) return;
    const diff = t.line.pts - other(t).line.pts;
    const idx = rules.findIndex(r =>
      r.when === 'perdiendo' ? period >= r.fromPeriod && -diff >= r.margin
      : r.when === 'ganando' ? period >= r.fromPeriod && diff >= r.margin
      : period >= 4 && clock <= 180 && Math.abs(diff) <= r.margin);
    if (idx === t.planIdx) return;
    t.planIdx = idx;
    const next = idx >= 0 ? rules[idx].tactic : t.base;
    t.team = { ...t.team, tactic: next };
    log(t, `${t.team.short} pasa a jugar ${next.name ? `«${next.name}»` : 'su sistema de partida'}`);
  };

  const tick = (): boolean => {
    if (phase === 'done') return false;
    if (phase === 'start') startPeriod();
    if (clock > 0) { applyPlans(teams[0]); applyPlans(teams[1]); }
    if (clock > 0) {
      const off = teams[possessionTeam];
      const def = teams[1 - possessionTeam];
      off.line.possessions++;
      const outcome = attack(off, def, transitionNext, null);
      if (off.focus > 0) off.focus--;
      if (outcome !== 'endPeriod') {
        // Cambio de posesión
        const speed = court(def).reduce((s, st) => s + st.p.attrs.speed, 0) / 500;
        if (outcome === 'steal') transitionNext = rng.chance(PARAMS.transitionAfterSteal * (0.6 + 0.8 * speed));
        else if (outcome === 'defReb') {
          const cp = def.team.tactic.clock === 'rapido' ? 1.4 : def.team.tactic.clock === 'agotar' ? 0.5 : 1;
          transitionNext = rng.chance(PARAMS.transitionBase * (0.5 + def.team.tactic.pace) * (0.6 + 0.8 * speed) * cp);
        }
        else transitionNext = false;
        if (!transitionNext) { substitutions(teams[0]); substitutions(teams[1]); }
        possessionTeam = 1 - possessionTeam;
      } else clock = 0;
    }
    ticks++;
    // Tiempos muertos de la IA ante un parcial del rival (solo en directo)
    if (opts.aiTimeouts && runSide !== null && runPts >= 8 && clock > 0) {
      const victim = (1 - runSide) as Side;
      if (opts.aiTimeouts.includes(victim) && timeoutsLeft(victim) > 0 && ticks - teams[victim].lastTimeoutTick > 10) callTimeout(victim);
    }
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
    events,
    score,
    quarters: side => sideOf(side).line.quarters,
    teamFouls: side => sideOf(side).teamFouls,
    timeoutsLeft: side => (phase === 'done' ? 0 : timeoutsLeft(side)),
    run: () => (runSide === null || runPts === 0 ? null : { side: runSide, pts: runPts }),
    players: side => {
      const t = sideOf(side);
      return t.team.players.map(p => {
        const st = ps(t, p.id);
        const slot = t.onCourt.indexOf(p.id);
        return {
          id: p.id, energy: st.energy, fouls: st.fouls, onCourt: slot >= 0, line: st.line, protectedTicks: Math.max(0, (t.protect.get(p.id) ?? 0) - ticks),
          slot: slot >= 0 ? (slot + 1) as Position : null, fit: slot >= 0 ? Math.round(fitIn(p, (slot + 1) as Position) * 100) : null,
        };
      });
    },
    tactic: side => sideOf(side).team.tactic,
    autoSubs: side => sideOf(side).autoSubs,
    substitute(side, outId, inId) {
      if (phase === 'done') throw new Error('El partido ha terminado.');
      const t = sideOf(side);
      const idx = t.onCourt.indexOf(outId);
      if (idx < 0) throw new Error('Ese jugador no está en pista.');
      const inP = t.players.get(inId);
      if (!inP || t.onCourt.includes(inId)) throw new Error('Ese jugador no está en el banquillo.');
      if (!available(t, inP)) throw new Error(`${inP.p.name} está eliminado por faltas.`);
      const outP = ps(t, outId);
      t.onCourt[idx] = inId;
      t.protect.set(inId, ticks + 12);
      t.entered.set(inId, ticks);
      log(t, `Cambio en ${t.team.short}: entra ${inP.p.name}, sale ${outP.p.name}`);
    },
    swapSlots(side, aId, bId) {
      if (phase === 'done') throw new Error('El partido ha terminado.');
      const t = sideOf(side);
      const a = t.onCourt.indexOf(aId), b = t.onCourt.indexOf(bId);
      if (a < 0 || b < 0 || a === b) throw new Error('Los dos jugadores tienen que estar en pista.');
      [t.onCourt[a], t.onCourt[b]] = [t.onCourt[b], t.onCourt[a]];
      const names = ['', 'base', 'escolta', 'alero', 'ala-pívot', 'pívot'];
      log(t, `${t.team.short} reorganiza: ${ps(t, bId).p.name} pasa a ${names[a + 1]} y ${ps(t, aId).p.name} a ${names[b + 1]}`);
    },
    timeout: callTimeout,
    setTactic(side, tactic, keepPlan = false) {
      const t = sideOf(side);
      t.team = { ...t.team, tactic };
      if (keepPlan) { if (tactic.id === t.base.id) t.base = tactic; return; }
      t.base = tactic; t.planAuto = false; t.planIdx = -1;
    },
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
        for (const k of Object.keys(attrs) as (keyof typeof attrs)[]) attrs[k] = Math.max(1, Math.min(99, Math.round(attrs[k] + d)));
        st.p = { ...st.p, attrs };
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
