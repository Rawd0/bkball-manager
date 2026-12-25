// Partido en directo del equipo del jugador.
// No se guarda el estado interno del motor: se guardan la semilla, los equipos y las decisiones (con el momento en
// que se tomaron) y el partido se reconstruye jugando de nuevo desde el principio, que es determinista y muy rápido.
import { fixtureLeague, LEAGUES, matchStyle } from './leagues.js';
import { HALF_TONES, halftimeTalk, type HalfTone } from './talks.js';
import { createMatch, overall, pir, type Match, type Side } from '../engine/engine.js';
import { readPlay, type BoardPlay, type OwnPlay } from '../engine/board.js';
import { ENGINE_VERSION } from '../engine/params.js';
import { ORDER_INFO, TIMEOUT_INFO } from '../engine/playbook.js';
import type { FinalDefense, FinalKind, GameEvent, OrderKind, PlayerInstructions, Tactic, Team, TimeoutPlan } from '../engine/types.js';
import { clubInfo, compInfo } from './competitions.js';
import type { LiveAction, LiveState, World } from './model.js';
import { compOf, fixtureTeams, nextDay, prepareDay } from './season.js';
import { crowdEdge } from './economy.js';
import { makeRng } from './world.js';
import { notebookOf, playKnown } from './board.js';
import { clubDorsals } from './dorsals.js';
import { systemsOf } from './systems.js';

export function rebuildLive(live: LiveState): Match {
  const m = createMatch(live.home, live.away, live.seed, {
    events: true, coach: live.userSide === 0 ? ['usuario', 'ia'] : ['ia', 'usuario'], homeEdge: live.edge ?? 1, ...(live.style ? { style: live.style } : {}),
  });
  let i = 0;
  const actions = [...live.actions].sort((a, b) => a.at - b.at);
  while (m.ticks < live.ticks || i < actions.length) {
    while (i < actions.length && actions[i].at <= m.ticks) {
      try { applyAction(m, actions[i]); } catch { /* una decisión que ya no es válida se ignora */ }
      i++;
    }
    if (m.ticks >= live.ticks) break;
    if (!m.tick()) break;
  }
  return m;
}

/** Dibujo de las jugadas de la pizarra que han podido salir en el partido (para enseñarlas en la pista) */
export function drawnPlays(teams: Team[], actions: LiveAction[] = []): Record<string, BoardPlay> {
  const out: Record<string, BoardPlay> = {};
  const add = (list?: OwnPlay[]) => { for (const p of list ?? []) out[p.id] = { id: p.id, name: p.name, start: p.start, ball: p.ball, steps: p.steps }; };
  for (const t of teams) { add(t.tactic.own); for (const r of t.plans ?? []) add(r.tactic.own); }
  for (const a of actions) if (a.type === 'tactic') add(a.tactic.own); else if ((a.type === 'timeout' || a.type === 'final') && a.play) add([a.play]);
  return out;
}

type Loose<T> = T extends unknown ? Omit<T, 'at' | 'side'> & { side: Side } : never;
function applyAction(m: Match, a: Loose<LiveAction>): void {
  switch (a.type) {
    case 'sub': return m.substitute(a.side, a.outId, a.inId);
    case 'swap': return m.swapSlots(a.side, a.aId, a.bId);
    case 'timeout': return m.timeout(a.side, a.plan, a.shooterId, a.play);
    case 'order': return m.giveOrder(a.side, a.kind);
    case 'final': return m.setFinalPlay(a.side, a.kind, a.shooterId, a.play);
    case 'stand': return m.setFinalDefense(a.side, a.kind);
    case 'ins': return m.setInstructions(a.side, a.playerId, a.ins);
    case 'tactic': return m.setTactic(a.side, a.tactic, a.keepPlan);
    case 'plan': return m.setPlanAuto(a.side, a.on);
    case 'boost': return m.boost(a.side, a.deltas);
    case 'auto': return m.setAutoSubs(a.side, a.on);
  }
}

/** Si el siguiente día hay partido del jugador, lo prepara en directo. Devuelve true si hay directo. */
export function startLiveIfNeeded(w: World, weeklyHook: (w: World) => void): boolean {
  if (w.live) return true;
  if (!w.userClubId || w.liveMode === 'off') return false;
  const next = nextDay(w);
  const f = next?.today.find(x => x.homeId === w.userClubId || x.awayId === w.userClubId);
  if (!next || !f) return false;
  prepareDay(w, next.day, weeklyHook);
  const { home, away } = fixtureTeams(w, f);
  const userSide: Side = f.homeId === w.userClubId ? 0 : 1;
  const seed = Math.floor(makeRng(w).next() * 2 ** 31);
  const edge = Math.round(crowdEdge(w, f) * 100) / 100;
  const style = matchStyle(f);
  w.live = { fixtureId: f.id, engine: ENGINE_VERSION, seed, home, away, userSide, ticks: 0, actions: [], edge, ...(style ? { style } : {}), ...(f.crowd ? { attendance: f.crowd.attendance } : {}) };
  // Cambios automáticos del asistente activados por defecto
  return true;
}

function requireLive(w: World): LiveState {
  if (!w.live) throw new Error('No hay ningún partido en directo.');
  return w.live;
}

/** Última posesión decisiva: menos de 35 segundos y como mucho 4 puntos de diferencia */
function decisive(m: Match): boolean {
  if (m.done || m.period < 4 || m.clock <= 1 || m.clock > 35) return false;
  const [h, a] = m.score();
  return Math.abs(h - a) <= 4;
}

/** Avanza el directo: un número de posesiones, hasta el final del periodo o hasta el final */
export function liveStep(w: World, mode: number | 'period' | 'end'): Match {
  const live = requireLive(w);
  const m = rebuildLive(live);
  if (mode === 'end') m.runToEnd();
  else {
    const p = m.period, n = mode === 'period' ? 1000 : Math.max(1, Math.min(40, mode));
    for (let i = 0; i < n; i++) {
      // Antes de una posesión decisiva se para una vez para que el entrenador decida
      if (decisive(m) && live.askedAt !== m.ticks) { live.askedAt = m.ticks; break; }
      if (!m.tick()) break;
      // Se para siempre al acabar un cuarto, aunque falten pasos: así el descanso (y su charla) nunca se salta
      if (m.clock === 0 || (mode === 'period' && m.period !== p)) break;
    }
  }
  live.ticks = m.ticks;
  return m;
}

export type UserLiveAction =
  | { type: 'sub'; outId: string; inId: string } | { type: 'swap'; aId: string; bId: string }
  | { type: 'timeout'; plan?: TimeoutPlan; shooterId?: string; play?: OwnPlay } | { type: 'order'; kind: OrderKind }
  | { type: 'final'; kind: FinalKind; shooterId?: string; play?: OwnPlay } | { type: 'stand'; kind: FinalDefense }
  | { type: 'ins'; playerId: string; ins: PlayerInstructions }
  | { type: 'tactic'; tactic: Tactic; keepPlan?: boolean } | { type: 'auto'; on: boolean } | { type: 'plan'; on: boolean };

/** Decisión del entrenador del jugador */
export function liveAction(w: World, a: UserLiveAction): Match {
  const live = requireLive(w);
  const m = rebuildLive(live);
  const act = { ...a, side: live.userSide } as Loose<LiveAction>;
  applyAction(m, act);
  live.actions.push({ ...act, at: m.ticks } as LiveAction);
  return m;
}

/** Charla del descanso: solo con el partido parado al final del segundo cuarto y una vez */
export function liveTalk(w: World, tone: HalfTone): Match {
  const live = requireLive(w);
  const m = rebuildLive(live);
  if (m.done || m.period !== 3 || m.clock !== 0) throw new Error('La charla del descanso solo se puede dar al llegar al descanso.');
  if (live.halftimeTalk) throw new Error('Ya has hablado con el equipo en este descanso.');
  const { deltas } = halftimeTalk(w, m, live.userSide, tone);
  if (Object.keys(deltas).length) {
    m.boost(live.userSide, deltas);
    live.actions.push({ at: m.ticks, type: 'boost', side: live.userSide, deltas });
  }
  return m;
}

const POS = ['', 'B', 'E', 'A', 'AP', 'P'];

/** Avisos del asistente para el equipo del jugador */
function advice(m: Match, side: Side, team?: Team): string[] {
  const out: string[] = [];
  const mine = m.players(side);
  const info = new Map((team?.players ?? []).map(p => [p.id, p]));
  // Mejor relevo para un puesto: el del banquillo que más aporta ahí ahora
  const relief = (slot: number) => mine.filter(x => !x.onCourt && !x.hurt && x.fouls < 5 && x.energy > 0.8)
    .map(x => ({ x, v: (info.get(x.id)?.posFit?.[slot as 1] ?? 50) / 100 * (info.get(x.id) ? overall(info.get(x.id)!) : 50) * x.energy }))
    .sort((a, b) => b.v - a.v)[0]?.x;
  for (const p of mine.filter(x => x.onCourt)) {
    const r = p.slot ? relief(p.slot) : undefined;
    const tip = r ? ` Relevo natural: ${r.line.name}.` : '';
    if (p.energy < 0.62) out.push(`${p.line.name} está muy cansado (${Math.round(p.energy * 100)} %).${tip}`);
    if (p.fouls >= 4) out.push(`${p.line.name} tiene ${p.fouls} faltas: una más y queda eliminado.${tip}`);
    else if (m.period <= 3 && p.fouls >= m.period + 1) out.push(`${p.line.name} está cargado de faltas (${p.fouls}).`);
    if (p.fit != null && p.fit < 70) out.push(`${p.line.name} juega muy fuera de su puesto: rinde menos.${tip}`);
  }
  const mom = side === 0 ? m.momentum : -m.momentum;
  const run = m.run();
  if (run && run.side !== side && run.pts >= 7 && m.timeoutsLeft(side) > 0) out.push(`El rival lleva un parcial de ${run.pts}-0. Un tiempo muerto puede cortarlo.`);
  else if (mom < -0.4 && m.orderWait(side) === 0) out.push('La inercia es del rival: una voz desde la banda («¡Vamos, equipo!» o «¡Con calma!») puede cambiarla.');
  // Lo que está haciendo daño, con los tiros de los últimos minutos
  const rival = m.events.slice(-90).filter(e => e.d?.k === 'shot' && e.teamId !== team?.id);
  const threes = rival.filter(e => e.d!.shot === 'three'), hits = threes.filter(e => e.d!.made).length;
  if (threes.length >= 6 && hits / threes.length >= 0.5 && (m.tactic(side).defFocus ?? 'equilibrada') !== 'negar_triple') out.push(`El rival lleva ${hits} de ${threes.length} triples en los últimos minutos. Prueba a negar el triple.`);
  const inner = rival.filter(e => e.d!.shot === 'rim' || e.d!.shot === 'post'), in2 = inner.filter(e => e.d!.made).length;
  if (inner.length >= 8 && in2 / inner.length >= 0.65 && (m.tactic(side).defFocus ?? 'equilibrada') !== 'cerrar_zona') out.push(`Os están haciendo daño por dentro (${in2} de ${inner.length}). Cerrar la zona o una 2-3 puede ayudar.`);
  if (m.teamFouls(side) >= 4 && m.clock > 120) out.push(`Llevas ${m.teamFouls(side)} faltas de equipo en el periodo: cada falta más son tiros libres.`);
  return out;
}

// ---------- Probabilidad de victoria, evolución del marcador y tiros ----------
const erf = (x: number) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
};
/**
 * Probabilidad de que gane el local con esa diferencia y ese tiempo. `edge`: margen esperado al empezar;
 * `ball`: 1 si el balón es del local, −1 si es del visitante. Ajustada con 3.000 partidos del simulador.
 */
export function winProbability(diff: number, secondsLeft: number, edge: number, ball: -1 | 0 | 1 = 0): number {
  if (secondsLeft <= 0) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  const share = secondsLeft / 2400;
  const z = (diff + edge * share + ball * 0.63 * Math.min(1, (secondsLeft + 1) / 4.8)) / (12.6 * Math.sqrt(share) + 0.75);
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/** Margen que se espera entre dos equipos por la calidad de los que juegan y el factor cancha */
export function expectedMargin(home: Team, away: Team, edge: number): number {
  const q = (t: Team) => {
    const l = t.players.map(p => overall(p)).sort((a, b) => b - a).slice(0, 10);
    const wts = [1.3, 1.25, 1.2, 1.15, 1.1, 0.95, 0.85, 0.75, 0.6, 0.45];
    return l.reduce((s, v, i) => s + v * wts[i], 0) / wts.slice(0, l.length).reduce((a, b) => a + b, 0);
  };
  return (q(home) - q(away)) * 1.25 + edge * 3.1;
}

const left = (e: { period: number; clock: number }) => (e.period <= 4 ? (4 - e.period) * 600 + e.clock : e.clock);
/** Segundos por jugar. En los descansos el simulador ya está en el periodo siguiente, con el reloj aún a cero */
export const timeLeft = (m: { period: number; clock: number; done: boolean }) =>
  (m.done ? 0 : left(m.clock === 0 ? { period: m.period, clock: m.period <= 4 ? 600 : 300 } : m));
/** Segundos jugados al producirse un evento */
const elapsed = (e: { period: number; clock: number }) => (e.period <= 4 ? e.period * 600 - e.clock : 2400 + (e.period - 4) * 300 - e.clock);

/** Evolución del partido: [segundo, diferencia local, % de victoria local, inercia] en cada canasta */
export function gameFlow(events: GameEvent[], margin: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [[0, 0, Math.round(winProbability(0, 2400, margin) * 100), 0]];
  let last = 0;
  for (const e of events) {
    const d = e.score[0] - e.score[1];
    if (d === last && e.d?.k !== 'timeout') continue;
    last = d;
    out.push([Math.round(elapsed(e)), d, Math.round(winProbability(d, left(e), margin) * 100), e.m ?? 0]);
  }
  return out;
}

/** Todos los tiros de campo, para la carta de tiro */
export function shotList(events: GameEvent[], homeId: string) {
  return events.filter(e => e.d?.k === 'shot' && e.d.x !== undefined).map(e => {
    // En un tapón, el evento es del que tapona: el tiro es del otro equipo
    const own = e.d!.blocked ? e.teamId !== homeId : e.teamId === homeId;
    return { s: own ? 0 as const : 1 as const, p: e.d!.p!, x: e.d!.x!, y: e.d!.y!, m: e.d!.made ? 1 as const : 0 as const, v: e.d!.shot === 'three' ? 3 as const : 2 as const, q: e.period };
  });
}

const BENCH_NOTE: Record<string, string> = { cerrar_zona: 'Cierran la zona', negar_triple: 'Niegan el triple', zona23: 'Zona 2-3', zona32: 'Zona 3-2', zona131: 'Zona 1-3-1' };

/** Lo que ve la interfaz del directo */
export function liveView(w: World, m?: Match) {
  const live = requireLive(w);
  m ??= rebuildLive(live);
  const f = w.fixtures.find(x => x.id === live.fixtureId)!;
  const side = (s: Side) => {
    const team = s === 0 ? live.home : live.away;
    const info = clubInfo(w, team.id);
    const byId = new Map(team.players.map(p => [p.id, p]));
    const dorsal = clubDorsals(w, team.id);
    return {
      id: team.id, name: info.name, short: info.short, color: info.color, foreign: info.foreign,
      pts: m!.score()[s], quarters: m!.quarters(s), teamFouls: m!.teamFouls(s), timeoutsLeft: m!.timeoutsLeft(s),
      extra: { ...m!.extra(s) }, scheme: m!.liveTactic(s).defense ?? 'individual', fullCourt: (m!.liveTactic(s).fullCourt ?? 0) >= 0.5,
      players: m!.players(s).map(p => {
        const pl = byId.get(p.id)!;
        return {
          dorsal: dorsal.get(p.id) ?? pl.dorsal ?? null, hurt: p.hurt, target: Math.round(p.target),
          id: p.id, name: pl.name, pos: POS[pl.position], position: pl.position, onCourt: p.onCourt, slot: p.slot, fit: p.fit,
          posFit: pl.posFit ?? null,
          energy: Math.round(p.energy * 100), fouls: p.fouls, starter: team.starters.includes(p.id),
          min: Math.round(p.line.seconds / 60), pts: p.line.pts, reb: p.line.oreb + p.line.dreb, ast: p.line.ast, pir: pir(p.line),
          rating: Math.max(1, Math.min(20, Math.round(overall(pl) / 5))),
          // Línea completa para el cuadro de estadísticas
          line: {
            fg2m: p.line.fg2m, fg2a: p.line.fg2a, fg3m: p.line.fg3m, fg3a: p.line.fg3a, ftm: p.line.ftm, fta: p.line.fta,
            oreb: p.line.oreb, dreb: p.line.dreb, stl: p.line.stl, blk: p.line.blk, tov: p.line.tov, pf: p.line.pf,
            plusMinus: p.line.plusMinus, started: p.line.started, seconds: p.line.seconds,
          },
        };
      }),
    };
  };
  const comp = compOf(f);
  const edge = live.edge ?? 1;
  const margin = expectedMargin(live.home, live.away, edge);
  const [ph, pa] = m.score();
  const rivalSide: Side = live.userSide === 0 ? 1 : 0;
  const rt = m.liveTactic(rivalSide);
  const order = m.order(live.userSide);
  const mine = live.userSide === 0 ? ph - pa : pa - ph;
  return {
    fixtureId: f.id,
    comp, compName: comp === 'liga' ? LEAGUES[fixtureLeague(f)].name : compInfo(w, comp).name, label: f.label ?? (comp === 'liga' ? `Jornada ${f.round}` : null),
    neutral: !!f.neutral, date: f.date,
    userSide: live.userSide,
    period: m.period, clock: m.clock, done: m.done, between: !m.done && m.clock === 0,
    home: side(0), away: side(1),
    tactic: m.tactic(live.userSide), autoSubs: m.autoSubs(live.userSide),
    /** Sistemas del club para cambiar rápido, el que se juega ahora y el plan de partido */
    systems: w.userClubId ? systemsOf(w.clubs[w.userClubId]).map(s => ({ id: s.id, name: s.name })) : [],
    currentSystem: m.tactic(live.userSide).id ?? null,
    plan: {
      auto: m.planAuto(live.userSide),
      rules: ((live.userSide === 0 ? live.home : live.away).plans ?? []).map(r => ({ when: r.when, margin: r.margin, fromPeriod: r.fromPeriod, system: r.tactic.name ?? '' })),
    },
    /** Dominio del sistema actual de los cinco en pista (0–100) */
    courtFamiliarity: Math.round(m.familiarity(live.userSide) * 100),
    /** Charla del descanso */
    halftime: {
      available: !m.done && m.period === 3 && m.clock === 0 && !live.halftimeTalk,
      done: live.halftimeTalk ?? null,
      tones: Object.entries(HALF_TONES).map(([key, v]) => ({ key, ...v })),
    },
    run: m.run(),
    /** Inercia, de −100 (visitante) a 100 (local); balón de la próxima posesión y probabilidad de victoria del local */
    momentum: Math.round(m.momentum * 100), ball: m.ball,
    winProb: Math.round(winProbability(ph - pa, timeLeft(m), margin, m.ball === 0 ? 1 : -1) * 100),
    crowd: { edge, attendance: live.attendance ?? null, capacity: w.clubs[f.homeId]?.arenaCapacity ?? null, arena: w.clubs[f.homeId]?.arenaName ?? null },
    /** Voces desde la banda y tiempos muertos con intención */
    orders: {
      active: order, wait: m.orderWait(live.userSide),
      list: Object.entries(ORDER_INFO).map(([key, v]) => ({ key, ...v })),
    },
    timeoutPlans: Object.entries(TIMEOUT_INFO).map(([key, v]) => ({ key, ...v })),
    /** Jugadas de la pizarra: las del cuaderno, para pedirlas, y el dibujo de las que se están jugando */
    ownPlays: w.userClubId && w.notebook ? notebookOf(w).plays.filter(p => p.steps.length).map(p => ({ id: p.id, name: p.name, known: Math.round(playKnown(p)), finisher: readPlay(p).finisher })) : [],
    drawn: drawnPlays([live.home, live.away], live.actions),
    instructions: m.instructions(live.userSide),
    /** Lo que está haciendo el banquillo rival */
    rivalBench: [BENCH_NOTE[rt.defense ?? ''] ?? null, BENCH_NOTE[rt.defFocus ?? ''] ?? null, rt.fullCourt ? 'Presionan a toda pista' : null,
      rt.clock === 'agotar' ? 'Duermen el partido' : rt.clock === 'rapido' ? 'Aceleran el ritmo' : null].filter((x): x is string => !!x),
    /** Posesión decisiva: el partido se para y el entrenador elige */
    moment: decisive(m) && live.askedAt === m.ticks ? { attack: m.ball === live.userSide, clock: m.clock, diff: mine } : null,
    flow: gameFlow(m.events, margin),
    shots: shotList(m.events, live.home.id),
    advice: m.done ? [] : advice(m, live.userSide, live.userSide === 0 ? live.home : live.away),
    events: m.events.slice(-70).reverse(),
    allEvents: m.events.length,
  };
}
