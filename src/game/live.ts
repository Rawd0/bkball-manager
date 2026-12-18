// Partido en directo del equipo del jugador.
// No se guarda el estado interno del motor: se guardan la semilla, los equipos y las decisiones (con el momento en
// que se tomaron) y el partido se reconstruye jugando de nuevo desde el principio, que es determinista y muy rápido.
import { HALF_TONES, halftimeTalk, type HalfTone } from './talks.js';
import { createMatch, overall, pir, type Match, type Side } from '../engine/engine.js';
import type { Tactic, Team } from '../engine/types.js';
import { COMP_INFO, clubInfo } from './competitions.js';
import type { LiveAction, LiveState, World } from './model.js';
import { compOf, fixtureTeams, nextDay, prepareDay } from './season.js';
import { makeRng } from './world.js';
import { systemsOf } from './systems.js';

export function rebuildLive(live: LiveState): Match {
  const ai: Side[] = [live.userSide === 0 ? 1 : 0];
  const m = createMatch(live.home, live.away, live.seed, { events: true, aiTimeouts: ai });
  const apply = (a: LiveAction) => {
    try {
      if (a.type === 'sub') m.substitute(a.side, a.outId, a.inId);
      else if (a.type === 'swap') m.swapSlots(a.side, a.aId, a.bId);
      else if (a.type === 'timeout') m.timeout(a.side);
      else if (a.type === 'tactic') m.setTactic(a.side, a.tactic, a.keepPlan);
      else if (a.type === 'plan') m.setPlanAuto(a.side, a.on);
      else if (a.type === 'boost') m.boost(a.side, a.deltas);
      else m.setAutoSubs(a.side, a.on);
    } catch { /* una decisión que ya no es válida se ignora */ }
  };
  let i = 0;
  const actions = [...live.actions].sort((a, b) => a.at - b.at);
  while (m.ticks < live.ticks || i < actions.length) {
    while (i < actions.length && actions[i].at <= m.ticks) apply(actions[i++]);
    if (m.ticks >= live.ticks) break;
    if (!m.tick()) break;
  }
  return m;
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
  w.live = { fixtureId: f.id, seed, home, away, userSide, ticks: 0, actions: [] };
  // Cambios automáticos del asistente activados por defecto
  return true;
}

function requireLive(w: World): LiveState {
  if (!w.live) throw new Error('No hay ningún partido en directo.');
  return w.live;
}

/** Avanza el directo: un número de posesiones, hasta el final del periodo o hasta el final */
export function liveStep(w: World, mode: number | 'period' | 'end'): Match {
  const live = requireLive(w);
  const m = rebuildLive(live);
  if (mode === 'end') m.runToEnd();
  else if (mode === 'period') {
    const p = m.period;
    while (m.tick() && m.period === p && m.clock > 0);
  } else {
    // Se para siempre al acabar un cuarto, aunque falten pasos: así el descanso (y su charla) nunca se salta
    for (let i = 0; i < Math.max(1, Math.min(40, mode)); i++) {
      if (!m.tick()) break;
      if (m.clock === 0) break;
    }
  }
  live.ticks = m.ticks;
  return m;
}

/** Decisión del entrenador del jugador */
export function liveAction(w: World, a: { type: 'sub'; outId: string; inId: string } | { type: 'swap'; aId: string; bId: string } | { type: 'timeout' } | { type: 'tactic'; tactic: Tactic; keepPlan?: boolean } | { type: 'auto'; on: boolean } | { type: 'plan'; on: boolean }): Match {
  const live = requireLive(w);
  const m = rebuildLive(live);
  const side = live.userSide;
  if (a.type === 'sub') m.substitute(side, a.outId, a.inId);
  else if (a.type === 'swap') m.swapSlots(side, a.aId, a.bId);
  else if (a.type === 'timeout') m.timeout(side);
  else if (a.type === 'tactic') m.setTactic(side, a.tactic, a.keepPlan);
  else if (a.type === 'plan') m.setPlanAuto(side, a.on);
  else m.setAutoSubs(side, a.on);
  live.actions.push({ ...a, at: m.ticks, side } as LiveAction);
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
  const relief = (slot: number) => mine.filter(x => !x.onCourt && x.fouls < 5 && x.energy > 0.8)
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
  const run = m.run();
  if (run && run.side !== side && run.pts >= 7 && m.timeoutsLeft(side) > 0) out.push(`El rival lleva un parcial de ${run.pts}-0. Un tiempo muerto puede cortarlo.`);
  if (m.teamFouls(side) >= 4 && m.clock > 120) out.push(`Llevas ${m.teamFouls(side)} faltas de equipo en el periodo: cada falta más son tiros libres.`);
  return out;
}

/** Lo que ve la interfaz del directo */
export function liveView(w: World, m?: Match) {
  const live = requireLive(w);
  m ??= rebuildLive(live);
  const f = w.fixtures.find(x => x.id === live.fixtureId)!;
  const side = (s: Side) => {
    const team = s === 0 ? live.home : live.away;
    const info = clubInfo(w, team.id);
    const byId = new Map(team.players.map(p => [p.id, p]));
    return {
      id: team.id, name: info.name, short: info.short, color: info.color, foreign: info.foreign,
      pts: m!.score()[s], quarters: m!.quarters(s), teamFouls: m!.teamFouls(s), timeoutsLeft: m!.timeoutsLeft(s),
      players: m!.players(s).map(p => {
        const pl = byId.get(p.id)!;
        return {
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
  return {
    fixtureId: f.id,
    comp, compName: comp === 'liga' ? 'Liga Endesa' : COMP_INFO[comp].name, label: f.label ?? (comp === 'liga' ? `Jornada ${f.round}` : null),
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
    advice: m.done ? [] : advice(m, live.userSide, live.userSide === 0 ? live.home : live.away),
    events: m.events.slice(-60).reverse(),
    allEvents: m.events.length,
  };
}
