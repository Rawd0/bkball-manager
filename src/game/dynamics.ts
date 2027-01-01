// Dinámicas del equipo: estado físico, forma, moral, relación con el entrenador, química y dominio del sistema.
// Todo se actualiza tras cada partido y modifica el rendimiento del siguiente.
//
// Efecto en el partido:
//  - Cansancio acumulado → con dos partidos por semana sube y limita el estado físico máximo (hay que rotar).
//  - Estado físico → energía con la que el jugador empieza el partido (se cansa antes y rinde menos).
//  - Forma, moral y relación con el entrenador → bonus o penalización en todos sus atributos (máx. ±7 en escala interna).
//  - Dominio del sistema, química entre los cinco en pista y ambiente del vestuario → cohesión del equipo en el motor:
//    menos pérdidas, mejor selección de tiro y más asistencias.
import { conversionMatch } from './conversion.js';
import { talkBoost } from './talks.js';
import { captainOf, influence } from './mood.js';
import { fitnessDay, fitnessEffect, fitnessMatch, fitnessRecovery, safeMinutes, summerShape } from './fitness.js';
import { has, irregularDelta } from './personality.js';
import { roleMinutes, roleOf } from './roles.js';
import { overall, pir } from '../engine/engine.js';
import type { GameResult, Player, PlayerLine, Team } from '../engine/types.js';
import { pairKey } from '../engine/types.js';
import type { ClubRecord, PlayerRecord, World } from './model.js';
import { leagueClubs, mainLeague } from './leagues.js';
import { matchTeam, roster } from './world.js';
import { loadOf, recoveryContext } from './club.js';
import { clubLevel } from './competitions.js';
import { playsAfterGame, summerPlays, withPlays } from './board.js';
import { activeSystem, enginePlans, engineTactic, famAfterGame, famMaps, seasonFamDecay } from './systems.js';
import { dayEffects } from './training.js';
import { injuryRisk } from './injuries.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Minutos que espera jugar según su lugar en la jerarquía del equipo */
export function expectedMinutes(w: World, p: PlayerRecord): number {
  if (!p.teamId) return 0;
  return roleMinutes(roleOf(w, p));
}

/**
 * Ajuste de atributos por forma, moral y relación con el entrenador (escala interna). Estar mal resta más de lo que suma
 * estar muy bien: si no, los que ganan ganarían cada vez más y la clasificación se abriría más que la de la liga real.
 */
export function performanceDelta(p: PlayerRecord): number {
  const m = p.morale - 60;
  return clamp(p.form * 0.4 + m * (m > 0 ? 0.045 : 0.07) + (p.rapport - 60) * 0.03, -7, 7);
}

/** Química de una pareja: 0 sin haber jugado juntos, 1 a partir de unos 700 minutos compartidos */
export const pairChemistry = (club: ClubRecord, a: string, b: string) => Math.min(1, (club.pairMinutes[pairKey(a, b)] ?? 0) / 700);

/** Ambiente del vestuario 0–100: moral media, con más peso de los jugadores con más minutos */
export function lockerRoom(w: World, clubId: string): number {
  const players = roster(w, clubId);
  if (!players.length) return 50;
  const weights = players.map(p => 1 + Math.min(1, p.stats.min / Math.max(1, p.stats.gp * 20)));
  const unhappy = players.filter(p => p.morale < 30).length;
  const avg = players.reduce((s, p, i) => s + p.morale * weights[i], 0) / weights.reduce((a, b) => a + b, 0);
  // Personalidades: los líderes y los buenos compañeros suman; un conflictivo descontento resta mucho
  const leaders = Math.min(2, players.filter(p => has(p, 'lider')).length) * 3;
  const glue = Math.min(2, players.filter(p => has(p, 'integrador')).length) * 1.5;
  const trouble = players.filter(p => has(p, 'conflictivo') && p.morale < 50).length * 5;
  // El capitán marca el tono: si es un líder y está bien, suma; si está mal, se nota
  const cap = captainOf(w, clubId);
  const tone = !cap ? 0 : cap.morale < 40 ? -6 : (has(cap, 'lider') ? 3 : 0) + (influence(w, cap) >= 55 ? 2 : influence(w, cap) < 30 ? -3 : 0);
  return clamp(avg - unhappy * 4 + leaders + glue - trouble + tone, 0, 100);
}

/** Química media del quinteto inicial, 0–100 */
export function starterChemistry(w: World, clubId: string): number {
  const club = w.clubs[clubId];
  const s = club.starters;
  let sum = 0, n = 0;
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) { sum += pairChemistry(club, s[i], s[j]); n++; }
  return n ? Math.round((sum / n) * 100) : 0;
}

/** Equipo para el motor con el estado actual: atributos ajustados, energía inicial y cohesión */
export function matchTeamWithState(w: World, clubId: string, quotas = false): Team {
  const base = matchTeam(w, clubId, quotas);
  const club = w.clubs[clubId];
  const players: Player[] = base.players.map(p => {
    const rec = w.players[p.id];
    // Forma y moral; los irregulares, además, tienen días; los competitivos crecen en playoffs
    const d = performanceDelta(rec) + irregularDelta(rec, w.date) + fitnessEffect(rec).delta + (w.phase === 'playoffs' && has(rec, 'competitivo') ? 3 : 0) + talkBoost(w, rec.id);
    const legs = fitnessEffect(rec).stamina;
    if (Math.abs(d) < 0.5 && Math.abs(legs) < 0.5) return p;
    const attrs = { ...p.attrs };
    for (const k of Object.keys(attrs) as (keyof typeof attrs)[]) attrs[k] = clamp(Math.round(attrs[k] + d + (k === 'stamina' ? legs : 0)), 1, 99);
    return { ...p, attrs };
  });
  const pairChem: Record<string, number> = {};
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
    pairChem[pairKey(players[i].id, players[j].id)] = pairChemistry(club, players[i].id, players[j].id);
  }
  const energy: Record<string, number> = {};
  for (const p of players) energy[p.id] = (0.55 + 0.45 * (w.players[p.id].condition / 100)) * fitnessEffect(w.players[p.id]).energy;
  const prep = club.prep?.date === w.date ? club.prep.level : 0;
  return {
    ...base,
    players,
    tactic: withPlays(w, clubId, engineTactic(activeSystem(club))),
    plans: enginePlans(club)?.map(r => ({ ...r, tactic: withPlays(w, clubId, r.tactic) })),
    mods: {
      familiarity: club.familiarity / 100, lockerRoom: lockerRoom(w, clubId) / 100, pairChem, energy,
      playerFam: famMaps(w, clubId, players.map(p => p.id)), prep,
      injury: Object.fromEntries(players.map(p => [p.id, injuryRisk(w, w.players[p.id], 40)])),
      minutes: Object.fromEntries(players.map(p => [p.id, Math.min(expectedMinutes(w, w.players[p.id]), safeMinutes(w.players[p.id]) ?? 40)])),
      clutch: Object.fromEntries(players.flatMap(p => { const r = w.players[p.id]; const c = has(r, 'clutch') ? 1 : has(r, 'frio') ? -1 : 0; return c ? [[p.id, c]] : []; })),
      leaders: players.filter(p => has(w.players[p.id], 'lider')).map(p => p.id),
    },
  };
}

const usual = new WeakMap<World, { date: string; cohesion: number }>();
/**
 * Cohesión con la que juegan los clubes de fuera: la media de los de la máquina ese día. De los de fuera no se llevan los entrenamientos ni
 * los minutos juntos, y sin esto empezarían el curso mejor conjuntados que nadie y lo acabarían peor que todos.
 */
export function usualCohesion(w: World): number {
  const hit = usual.get(w);
  if (hit?.date === w.date) return hit.cohesion;
  let sum = 0, n = 0;
  for (const c of leagueClubs(w, mainLeague(w))) {
    if (c.id === w.userClubId) continue;
    // Las parejas que más coinciden en pista pesan más
    const top = roster(w, c.id).map(p => ({ id: p.id, m: expectedMinutes(w, p) })).sort((a, b) => b.m - a.m).slice(0, 10);
    let chem = 0, weight = 0;
    for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) { const k = top[i].m * top[j].m; chem += k * pairChemistry(c, top[i].id, top[j].id); weight += k; }
    const prep = c.prep?.date === w.date ? c.prep.level : 0;
    sum += 0.45 * (c.familiarity / 100) + 0.35 * (weight ? chem / weight : 0) + 0.2 * (lockerRoom(w, c.id) / 100) + 0.06 * prep + 0.01;
    n++;
  }
  const cohesion = n ? sum / n : 0.6;
  usual.set(w, { date: w.date, cohesion });
  return cohesion;
}

/** Valoración en 30 minutos de un jugador de nivel 73 en cada puesto (medida con el simulador, que calca la de la liga real) */
const PIR30: Record<number, number> = { 1: 15.5, 2: 13, 3: 12.1, 4: 13.2, 5: 18 };
/**
 * Valoración esperada en 30 minutos: la de su nivel y su puesto y, según va jugando, la suya de esta temporada.
 * La forma mide si está por encima o por debajo de su propio nivel, no si es bueno.
 */
export function expectedPir30(p: PlayerRecord): number {
  const base = Math.max(3, PIR30[p.position] + (overall(p) - 73) * 0.26);
  const { min, pir: total } = p.stats, known = min / (min + 200);
  return min > 0 ? base * (1 - known) + (total / min) * 30 * known : base;
}

/** Actualiza todo tras un partido */
export function afterGame(w: World, game: GameResult, homeId: string, awayId: string, friendly = false): void {
  const homeWon = game.home.pts > game.away.pts;
  // Ventaja del local antes de jugar, en puntos de nivel: la alegría o el disgusto dependen de lo que se esperaba
  const edge = clubLevel(w, homeId) - clubLevel(w, awayId) + 3;
  for (const [line, clubId, won] of [[game.home, homeId, homeWon], [game.away, awayId, !homeWon]] as const) {
    const club = w.clubs[clubId];
    if (!club) continue;
    // Química: minutos compartidos por cada pareja
    for (const [k, secs] of Object.entries(line.pairSeconds ?? {})) {
      // Con un buen compañero en la pareja, la química se hace antes
      const glue = k.split('|').some(id => w.players[id] && has(w.players[id], 'integrador')) ? 1.5 : 1;
      club.pairMinutes[k] = (club.pairMinutes[k] ?? 0) + (secs / 60) * glue;
    }
    if (!friendly) benchMinutes(w, clubId, new Set(line.players.map(l => l.playerId)));
    // Dominio del sistema: cada jugador aprende según los minutos que juega con él
    famAfterGame(w, clubId, line.players);
    if (clubId === w.userClubId) playsAfterGame(w, line);
    const margin = (homeWon === (clubId === homeId) ? 1 : -1) * Math.abs(game.home.pts - game.away.pts);
    const favour = clubId === homeId ? edge : -edge, chance = 1 / (1 + Math.exp(-0.15 * favour));
    const surprise = 0.5 + (won ? 1 - chance : chance);
    for (const l of line.players as PlayerLine[]) {
      const p = w.players[l.playerId];
      if (!p) continue;
      const minutes = l.seconds / 60;
      // Estado físico: el desgaste depende de los minutos y de la resistencia
      p.condition = clamp(p.condition - minutes * 0.75 * (1.35 - p.attrs.stamina / 100), 20, 100);
      // Cansancio acumulado: se recupera despacio, así que jugar mucho y seguido pasa factura
      p.fatigue = clamp((p.fatigue ?? 0) + minutes * 0.7 * (1.4 - p.attrs.stamina / 100), 0, 100);
      fitnessMatch(p, minutes);
      if (p.convert) conversionMatch(w, p, l);
      // Los amistosos cansan, dan ritmo y unen, pero no cuentan para la racha, la moral ni los minutos prometidos
      if (friendly) continue;
      // Forma: valoración por minuto frente a lo esperado
      if (minutes >= 6) {
        const perf = (pir(l) / minutes) * 30;
        const delta = clamp((perf - expectedPir30(p)) / 2, -10, 10);
        p.form = clamp(p.form * 0.7 + delta * 0.3, -10, 10);
        p.recentPir = [...p.recentPir, pir(l)].slice(-5);
      } else {
        p.form *= 0.9;
      }
      p.recentMin = [...(p.recentMin ?? []), Math.round(minutes)].slice(-5);
      // Moral: el resultado se nota enseguida; lo demás (minutos, papel, sueldo…) la mueve día a día (mood.ts)
      const exp = expectedMinutes(w, p);
      const result = won ? (has(p, 'competitivo') ? 1.2 : 0.8) : (has(p, 'competitivo') ? -1.4 : has(p, 'leal') ? -0.6 : -0.9);
      let dm = result * surprise + clamp((margin - favour * 0.6) / 30, -0.6, 0.6);
      if (dm < 0 && has(p, 'profesional')) dm *= 0.7;
      p.morale = clamp(p.morale + dm, 0, 100);
      // Relación con el entrenador: depende de si se cumple su rol
      let dr = clamp((minutes - exp) * 0.06, -1.2, 0.8) + (p.morale > 75 ? 0.3 : p.morale < 30 ? -0.4 : 0) + (60 - p.rapport) * 0.01;
      if (dr < 0 && has(p, 'conflictivo')) dr *= 1.5;
      p.rapport = clamp(p.rapport + dr, 0, 100);
    }
  }
}

/** Los que no han entrado en la convocatoria estando sanos también cuentan: cero minutos */
export function benchMinutes(w: World, clubId: string, played: Set<string>): void {
  for (const p of roster(w, clubId)) if (!played.has(p.id) && !p.injury && !p.callUp) p.recentMin = [...(p.recentMin ?? []), 0].slice(-5);
}

/** Recuperación física por días transcurridos (también para los que no juegan). Con fecha, un solo día con su sesión */
export function recover(w: World, days: number, date?: string): void {
  if (days <= 0) return;
  const ctxs = new Map<string, ReturnType<typeof recoveryContext> & { session: number }>();
  for (const p of Object.values(w.players)) {
    if (!p.teamId) {
      p.condition = 100; p.fatigue = 0;
      // Sin equipo se entrena por su cuenta: mantiene algo, pero llega corto a su nuevo club
      if (!p.abroad) for (let d = 0; d < days; d++) fitnessDay(w, p, 0.25); else delete p.fit;
      continue;
    }
    if (!ctxs.has(p.teamId)) {
      const session = date ? dayEffects(w, w.clubs[p.teamId], date).recovery : 1;
      ctxs.set(p.teamId, { ...recoveryContext(w, p.teamId), session });
    }
    const ctx = ctxs.get(p.teamId)!;
    const rate = (6 + p.attrs.stamina / 25 + ctx.conditionBonus) * (0.6 + 0.4 * ctx.session) * fitnessRecovery(p); // 8–10 puntos por día
    let f = p.fatigue ?? 0;
    const lm = loadOf(p).recovery;
    for (let d = 0; d < days; d++) f = Math.max(0, f - (2 + f * 0.06) * ctx.fatigueMult * lm * ctx.session);
    p.fatigue = f;
    p.condition = clamp(p.condition + days * rate, 0, maxCondition(p));
  }
}

/** Estado físico máximo que permite el cansancio acumulado */
export const maxCondition = (p: PlayerRecord) => 100 - (p.fatigue ?? 0) * 0.6;

export function fatigueLabel(f: number): string {
  return f >= 45 ? 'Agotado' : f >= 25 ? 'Cargado' : f >= 10 ? 'Algo cargado' : 'Descansado';
}

/** Al cambiar de temporada: la química se mantiene parcialmente y el estado físico se recupera */
export function newSeasonReset(w: World): void {
  for (const c of Object.values(w.clubs)) {
    for (const k of Object.keys(c.pairMinutes)) c.pairMinutes[k] *= 0.5;
  }
  seasonFamDecay(w);
  summerPlays(w);
  for (const p of Object.values(w.players)) {
    // Quien ha jugado mucho vuelve con algo de cansancio: necesita más vacaciones o una carga suave
    p.fatigue = p.teamId ? clamp((p.fatigue ?? 0), 0, 22) : 0;
    p.condition = maxCondition(p);
    if (p.teamId) p.fit = summerShape(w, p); else delete p.fit;
    p.form = 0;
    p.recentPir = [];
    // Año nuevo, vida nueva: las vacaciones calman los disgustos y las euforias
    p.morale = Math.round(p.morale + (66 - p.morale) * 0.7);
    p.rapport = Math.round(p.rapport + (60 - p.rapport) * 0.3);
  }
}

/** Texto corto de tendencia para la interfaz */
export function formLabel(form: number): string {
  return form >= 5 ? 'En racha' : form >= 2 ? 'Al alza' : form <= -5 ? 'Mal momento' : form <= -2 ? 'A la baja' : 'Estable';
}
