// Motor de partido posesión a posesión de BKBALL MANAGER.
// Cada posesión: (transición) → jugada → ejecutor → pérdida / falta / tiro → rebote.
import { PARAMS, type ShotType } from './params.js';
import { Rng } from './rng.js';
import {
  pairKey, type GameEvent, type GameResult, type PlayType, type Player, type PlayerLine, type Position, type Team, type TeamLine,
} from './types.js';

// ---------- Definición de las jugadas ----------

/** Reparto de tipos de tiro que genera cada sistema */
const PLAY_SHOTS: Record<PlayType, Record<ShotType, number>> = {
  pickAndRoll: { rim: 0.36, post: 0.00, mid: 0.20, three: 0.44 },
  post:        { rim: 0.10, post: 0.62, mid: 0.08, three: 0.20 },
  isolation:   { rim: 0.34, post: 0.04, mid: 0.32, three: 0.30 },
  offScreen:   { rim: 0.05, post: 0.00, mid: 0.33, three: 0.62 },
  cutsMotion:  { rim: 0.45, post: 0.02, mid: 0.08, three: 0.45 },
  drive:       { rim: 0.66, post: 0.00, mid: 0.12, three: 0.22 },
};

/** Peso de cada posición como ejecutor en cada sistema */
const PLAY_ROLE: Record<PlayType, Record<Position, number>> = {
  pickAndRoll: { 1: 1.6, 2: 1.2, 3: 0.8, 4: 0.9, 5: 1.1 },
  post:        { 1: 0.3, 2: 0.5, 3: 0.9, 4: 1.4, 5: 1.7 },
  isolation:   { 1: 1.3, 2: 1.4, 3: 1.2, 4: 0.7, 5: 0.5 },
  offScreen:   { 1: 0.9, 2: 1.5, 3: 1.3, 4: 0.7, 5: 0.3 },
  cutsMotion:  { 1: 1.0, 2: 1.0, 3: 1.1, 4: 1.0, 5: 0.9 },
  drive:       { 1: 1.4, 2: 1.3, 3: 1.2, 4: 0.7, 5: 0.4 },
};

const PLAY_NAMES: Record<PlayType, string> = {
  pickAndRoll: 'pick and roll', post: 'juego de poste', isolation: 'aislamiento',
  offScreen: 'salida de bloqueo', cutsMotion: 'cortes', drive: 'penetración',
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
  timeoutsUsed: { h1: number; h2: number; ot: Record<number, number> };
  lastTimeoutTick: number;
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
    team, players, onCourt: [...team.starters], teamFouls: 0, focus: 0, autoSubs: true, protect: new Map(),
    timeoutsUsed: { h1: 0, h2: 0, ot: {} }, lastTimeoutTick: -100,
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
  const fam = m.familiarity ?? 0.5;
  const room = m.lockerRoom ?? 0.5;
  let chem = PARAMS.cohesionNeutral;
  if (m.pairChem) {
    let sum = 0, n = 0;
    for (let i = 0; i < t.onCourt.length; i++) for (let j = i + 1; j < t.onCourt.length; j++) {
      sum += m.pairChem[pairKey(t.onCourt[i], t.onCourt[j])] ?? 0; n++;
    }
    chem = n ? sum / n : 0.5;
  }
  return 0.45 * fam + 0.35 * chem + 0.2 * room + (t.focus > 0 ? 0.08 : 0);
}

export interface SimOptions {
  /** Guardar el play-by-play (desactivar en calibración para ir más rápido) */
  events?: boolean;
  /** Equipos (0 local, 1 visitante) que piden tiempos muertos solos cuando el rival hace un parcial (partido en directo) */
  aiTimeouts?: (0 | 1)[];
}

export type Side = 0 | 1;

/** Estado visible de un jugador durante el partido */
export interface LivePlayer { id: string; energy: number; fouls: number; onCourt: boolean; line: PlayerLine; protectedTicks: number }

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
  timeout(side: Side): void;
  setTactic(side: Side, tactic: Team['tactic']): void;
  setAutoSubs(side: Side, on: boolean): void;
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
          const drain = PARAMS.drainPerSecond * (1.35 - st.p.attrs.stamina / 100) * (0.8 + 0.4 * pace);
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

  const substitutions = (t: TState) => {
    for (let i = 0; i < t.onCourt.length; i++) {
      const cur = ps(t, t.onCourt[i]);
      const mustLeave = !available(t, cur);
      if (!t.autoSubs && !mustLeave) continue;
      const guarded = (t.protect.get(cur.p.id) ?? -1) > ticks && cur.energy > 0.45;
      const shouldLeave = mustLeave || (!guarded && (cur.energy < PARAMS.subOutEnergy || foulTrouble(cur)));
      // Los titulares descansados vuelven a por los suplentes
      const benchStarters = [...t.players.values()].filter(s =>
        !t.onCourt.includes(s.p.id) && s.line.started && available(t, s) && !foulTrouble(s) && s.energy > 0.93);
      if (!shouldLeave && !cur.line.started && !guarded) {
        const back = benchStarters.find(s => Math.abs(s.p.position - cur.p.position) <= 1);
        if (back) { swap(t, i, back, cur); continue; }
      }
      if (!shouldLeave) continue;
      const bench = [...t.players.values()].filter(s =>
        !t.onCourt.includes(s.p.id) && available(t, s) && (s.energy > PARAMS.subInEnergy || mustLeave));
      if (!bench.length) continue;
      const pick = bench.reduce((best, s) => {
        const score = overall(s.p) * s.energy - Math.abs(s.p.position - cur.p.position) * 12 - (foulTrouble(s) ? 20 : 0);
        return !best || score > best.score ? { s, score } : best;
      }, null as null | { s: PState; score: number })!;
      if (mustLeave || pick.s.energy > cur.energy + 0.1 || foulTrouble(cur)) swap(t, i, pick.s, cur);
    }
  };
  const swap = (t: TState, idx: number, inP: PState, outP: PState) => {
    t.onCourt[idx] = inP.p.id;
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
    const offPow = court(off).reduce((s, st) => s + st.p.attrs.offReb + (st.p.heightCm - 200) * 0.8, 0);
    const defPow = court(def).reduce((s, st) => s + st.p.attrs.defReb + (st.p.heightCm - 200) * 0.8, 0);
    const base = afterFt ? PARAMS.offRebAfterFt : PARAMS.offRebBase;
    const focus = 0.75 + 0.5 * off.team.tactic.offRebFocus;
    const p = base * focus * Math.pow(Math.max(offPow, 1) / Math.max(defPow, 1), 1.2);
    const isOff = rng.chance(Math.min(0.6, p));
    const t = isOff ? off : def;
    const who = rng.weighted(court(t), court(t).map(st =>
      Math.pow(isOff ? st.p.attrs.offReb : st.p.attrs.defReb, 2) * (1 + (st.p.heightCm - 195) / 40)));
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

    // Duración
    let dur: number;
    if (putback) dur = rng.range(2, 5);
    else if (transition) dur = Math.max(3, rng.normal(PARAMS.transitionSeconds, 2));
    else {
      const paceFactor = 1 + PARAMS.paceSpread * (0.5 - (tac.pace + def.team.tactic.pace) / 2) * 2;
      dur = Math.max(5, Math.min(24, rng.normal(PARAMS.possessionSeconds * paceFactor, 4)));
    }
    if (dur >= clock) {
      // Último ataque del periodo: se lanza igualmente si da tiempo
      if (clock < 1.5) { runClock(clock); return 'endPeriod'; }
      dur = clock - 0.5;
    }
    runClock(dur);

    // 1. Pérdida
    if (!putback) {
      const handler = rng.weighted(offCourt, offCourt.map(st => Math.pow(st.p.attrs.ballHandling, 2)));
      const press = 0.85 + 0.3 * def.team.tactic.defPressure;
      const skill = (handler.p.attrs.ballHandling + handler.p.attrs.iq) / 2;
      const defSteal = defCourt.reduce((s, st) => s + st.p.attrs.steal, 0) / 5;
      const pTO = PARAMS.turnoverBase * press * (1 + (defSteal - skill) / 120) * (transition ? 1.1 : 1)
        * (1 + (PARAMS.cohesionNeutral - cohesion(off)) * PARAMS.cohesionTurnover);
      if (rng.chance(pTO)) {
        const loser = rng.weighted(offCourt, offCourt.map(st => st === handler ? 3 : 1 + st.p.attrs.ballHandling / 100));
        loser.line.tov++;
        const r = rng.next();
        if (r < PARAMS.stealShareOfTurnovers) {
          const stealer = rng.weighted(defCourt, defCourt.map(st => Math.pow(st.p.attrs.steal, 2)));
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
      const pFoul = PARAMS.nonShootingFoulBase * (0.8 + 0.4 * def.team.tactic.defPressure);
      if (rng.chance(pFoul)) {
        const fouler = rng.pick(defCourt);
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
      const plays = Object.keys(tac.plays) as PlayType[];
      play = rng.weighted(plays, plays.map(k => tac.plays[k]));
      const dist = { ...PLAY_SHOTS[play] };
      dist.three *= PARAMS.threeShare * (1 + 0.5 * tac.shotBias);
      dist.rim *= 1 - 0.25 * tac.shotBias;
      dist.post *= 1 - 0.25 * tac.shotBias;
      const types: ShotType[] = ['rim', 'post', 'mid', 'three'];
      shotType = rng.weighted(types, types.map(k => dist[k]));
    }

    // 4. Ejecutor y defensor
    const shooter = putback ?? rng.weighted(offCourt, offCourt.map(st => {
      const role = play === 'transition' ? 1 + st.p.attrs.speed / 100 : PLAY_ROLE[play as PlayType][st.p.position];
      return role * Math.pow(shotAttr(st.p, shotType), 2.2) * (0.6 + 0.4 * st.energy);
    }));
    const defender = defCourt.reduce((best, st) =>
      Math.abs(st.p.position - shooter.p.position) < Math.abs(best.p.position - shooter.p.position) ? st : best);
    const helpers = defCourt.filter(st => st !== defender);
    let defQuality = defAttr(defender.p, shotType);
    if (shotType === 'rim') {
      const help = Math.max(...helpers.map(st => st.p.attrs.interiorDef + st.p.attrs.block * 0.5)) / 1.5;
      defQuality = defQuality * 0.6 + help * 0.4;
    }
    defQuality *= 0.85 + 0.15 * defender.energy;

    // Probabilidad de acierto
    let pMake = PARAMS.baseMake[shotType]
      + PARAMS.attrSlope[shotType] * (shotAttr(shooter.p, shotType) - defQuality) / 100
      - PARAMS.fatiguePenalty * (1 - shooter.energy);
    if (transition && shotType === 'rim') pMake += PARAMS.transitionRimBonus;
    if (putback) pMake += 0.03;
    pMake += (cohesion(off) - PARAMS.cohesionNeutral) * PARAMS.cohesionShot - (cohesion(def) - PARAMS.cohesionNeutral) * PARAMS.cohesionShot * 0.5;
    pMake = Math.max(0.05, Math.min(0.85, pMake));
    const is3 = shotType === 'three';
    const pts = is3 ? 3 : 2;
    const shotName = shotType === 'three' ? 'triple' : shotType === 'mid' ? 'tiro de media distancia'
      : shotType === 'post' ? 'tiro desde el poste' : 'bandeja';
    const playText = play === 'transition' ? ' en contraataque' : play === 'putback' ? ' tras rebote'
      : play === 'post' && shotType !== 'post' ? ' tras pase desde el poste' : ` (${PLAY_NAMES[play as PlayType]})`;

    // 5. Falta en el tiro
    const pShootFoul = PARAMS.shootingFoul[shotType] * (0.8 + 0.4 * def.team.tactic.defPressure)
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
      if (!putback && rng.chance(PARAMS.assistRate[shotType] * (play === 'isolation' ? 0.4 : 1) * (1 + (cohesion(off) - PARAMS.cohesionNeutral) * 0.3))) {
        const mates = offCourt.filter(st => st !== shooter);
        const passer = rng.weighted(mates, mates.map(st => Math.pow((st.p.attrs.passing + st.p.attrs.vision) / 2, 2.5)));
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

  const tick = (): boolean => {
    if (phase === 'done') return false;
    if (phase === 'start') startPeriod();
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
        else if (outcome === 'defReb') transitionNext = rng.chance(PARAMS.transitionBase * (0.5 + def.team.tactic.pace) * (0.6 + 0.8 * speed));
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
        return { id: p.id, energy: st.energy, fouls: st.fouls, onCourt: t.onCourt.includes(p.id), line: st.line, protectedTicks: Math.max(0, (t.protect.get(p.id) ?? 0) - ticks) };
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
      log(t, `Cambio en ${t.team.short}: entra ${inP.p.name}, sale ${outP.p.name}`);
    },
    timeout: callTimeout,
    setTactic(side, tactic) { const t = sideOf(side); t.team = { ...t.team, tactic }; },
    setAutoSubs(side, on) { sideOf(side).autoSubs = on; },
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
