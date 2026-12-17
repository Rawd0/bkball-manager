// Dinámicas del equipo: estado físico, forma, moral, relación con el entrenador, química y dominio del sistema.
// Todo se actualiza tras cada partido y modifica el rendimiento del siguiente.
//
// Efecto en el partido:
//  - Cansancio acumulado → con dos partidos por semana sube y limita el estado físico máximo (hay que rotar).
//  - Estado físico → energía con la que el jugador empieza el partido (se cansa antes y rinde menos).
//  - Forma, moral y relación con el entrenador → bonus o penalización en todos sus atributos (máx. ±7 en escala interna).
//  - Dominio del sistema, química entre los cinco en pista y ambiente del vestuario → cohesión del equipo en el motor:
//    menos pérdidas, mejor selección de tiro y más asistencias.
import { overall, pir } from '../engine/engine.js';
import type { GameResult, Player, PlayerLine, Tactic, Team } from '../engine/types.js';
import { pairKey } from '../engine/types.js';
import type { ClubRecord, PlayerRecord, World } from './model.js';
import { matchTeam, roster } from './world.js';
import { familiarityGain, loadOf, recoveryContext } from './club.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Minutos que espera jugar según su lugar en la jerarquía del equipo */
export function expectedMinutes(w: World, p: PlayerRecord): number {
  if (!p.teamId) return 0;
  const club = w.clubs[p.teamId];
  const rank = roster(w, p.teamId).sort((a, b) => overall(b) - overall(a)).findIndex(x => x.id === p.id);
  if (club?.starters.includes(p.id) || rank < 5) return 24;
  if (rank < 8) return 15;
  if (rank < 10) return 8;
  return 2;
}

/** Ajuste de atributos por forma, moral y relación con el entrenador (escala interna) */
export function performanceDelta(p: PlayerRecord): number {
  return clamp(p.form * 0.4 + (p.morale - 60) * 0.08 + (p.rapport - 60) * 0.03, -7, 7);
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
  return clamp(avg - unhappy * 4, 0, 100);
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
    const d = performanceDelta(rec);
    if (Math.abs(d) < 0.5) return p;
    const attrs = { ...p.attrs };
    for (const k of Object.keys(attrs) as (keyof typeof attrs)[]) attrs[k] = clamp(Math.round(attrs[k] + d), 1, 99);
    return { ...p, attrs };
  });
  const pairChem: Record<string, number> = {};
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
    pairChem[pairKey(players[i].id, players[j].id)] = pairChemistry(club, players[i].id, players[j].id);
  }
  const energy: Record<string, number> = {};
  for (const p of players) energy[p.id] = 0.55 + 0.45 * (w.players[p.id].condition / 100);
  return {
    ...base,
    players,
    mods: { familiarity: club.familiarity / 100, lockerRoom: lockerRoom(w, clubId) / 100, pairChem, energy },
  };
}

/** Valoración esperada en 30 minutos según su calidad: sirve para saber si rinde por encima o por debajo */
const expectedPir30 = (p: PlayerRecord) => clamp((overall(p) - 55) * 0.55 + 7, 2, 25);

/** Actualiza todo tras un partido */
export function afterGame(w: World, game: GameResult, homeId: string, awayId: string): void {
  const homeWon = game.home.pts > game.away.pts;
  for (const [line, clubId, won] of [[game.home, homeId, homeWon], [game.away, awayId, !homeWon]] as const) {
    const club = w.clubs[clubId];
    if (!club) continue;
    // Química: minutos compartidos por cada pareja
    for (const [k, secs] of Object.entries(line.pairSeconds ?? {})) {
      club.pairMinutes[k] = (club.pairMinutes[k] ?? 0) + secs / 60;
    }
    // Dominio del sistema: cada partido con la misma táctica suma
    club.familiarity = clamp(club.familiarity + familiarityGain(w, clubId), 0, 100);
    const margin = (homeWon === (clubId === homeId) ? 1 : -1) * Math.abs(game.home.pts - game.away.pts);
    for (const l of line.players as PlayerLine[]) {
      const p = w.players[l.playerId];
      if (!p) continue;
      const minutes = l.seconds / 60;
      // Estado físico: el desgaste depende de los minutos y de la resistencia
      p.condition = clamp(p.condition - minutes * 0.75 * (1.35 - p.attrs.stamina / 100), 20, 100);
      // Cansancio acumulado: se recupera despacio, así que jugar mucho y seguido pasa factura
      p.fatigue = clamp((p.fatigue ?? 0) + minutes * 0.7 * (1.4 - p.attrs.stamina / 100), 0, 100);
      // Forma: valoración por minuto frente a lo esperado
      if (minutes >= 6) {
        const perf = (pir(l) / minutes) * 30;
        const delta = clamp((perf - expectedPir30(p)) / 2.5, -10, 10);
        p.form = clamp(p.form * 0.7 + delta * 0.3, -10, 10);
        p.recentPir = [...p.recentPir, pir(l)].slice(-5);
      } else {
        p.form *= 0.9;
      }
      // Moral: minutos frente a lo que espera, resultado y diferencia
      const exp = expectedMinutes(w, p);
      let dm = clamp((minutes - exp) * 0.12, -2.5, 2) + (won ? 0.8 : -0.9) + clamp(margin / 30, -0.6, 0.6);
      dm += (68 - p.morale) * 0.09; // vuelve poco a poco a su nivel normal
      p.morale = clamp(p.morale + dm, 0, 100);
      // Relación con el entrenador: depende de si se cumple su rol
      const dr = clamp((minutes - exp) * 0.06, -1.2, 0.8) + (p.morale > 75 ? 0.3 : p.morale < 30 ? -0.4 : 0) + (60 - p.rapport) * 0.01;
      p.rapport = clamp(p.rapport + dr, 0, 100);
    }
  }
}

/** Recuperación física por días transcurridos (también para los que no juegan) */
export function recover(w: World, days: number): void {
  if (days <= 0) return;
  const ctxs = new Map<string, ReturnType<typeof recoveryContext>>();
  for (const p of Object.values(w.players)) {
    if (!p.teamId) { p.condition = 100; p.fatigue = 0; continue; }
    if (!ctxs.has(p.teamId)) ctxs.set(p.teamId, recoveryContext(w, p.teamId));
    const ctx = ctxs.get(p.teamId)!;
    const rate = 6 + p.attrs.stamina / 25 + ctx.conditionBonus; // 8–10 puntos por día
    let f = p.fatigue ?? 0;
    const lm = loadOf(p).recovery;
    for (let d = 0; d < days; d++) f = Math.max(0, f - (2 + f * 0.06) * ctx.fatigueMult * lm);
    p.fatigue = f;
    p.condition = clamp(p.condition + days * rate, 0, maxCondition(p));
  }
}

/** Estado físico máximo que permite el cansancio acumulado */
export const maxCondition = (p: PlayerRecord) => 100 - (p.fatigue ?? 0) * 0.6;

export function fatigueLabel(f: number): string {
  return f >= 45 ? 'Agotado' : f >= 25 ? 'Cargado' : f >= 10 ? 'Algo cargado' : 'Descansado';
}

/** Distancia entre dos tácticas: cambiar mucho el sistema hace perder dominio */
export function tacticDistance(a: Tactic, b: Tactic): number {
  const sliders = Math.abs(a.pace - b.pace) + Math.abs(a.shotBias - b.shotBias) / 2 + Math.abs(a.offRebFocus - b.offRebFocus) + Math.abs(a.defPressure - b.defPressure);
  const share = (t: Tactic) => {
    const tot = Object.values(t.plays).reduce((s, v) => s + (v ?? 0), 0) || 1;
    return Object.fromEntries(Object.entries(t.plays).map(([k, v]) => [k, (v ?? 0) / tot])) as Record<string, number>;
  };
  const sa = share(a), sb = share(b);
  const keys = new Set([...Object.keys(sa), ...Object.keys(sb)]);
  const plays = [...keys].reduce((s, k) => s + Math.abs((sa[k] ?? 0) - (sb[k] ?? 0)), 0);
  // Cambiar la defensa base o la del bloqueo también hay que entrenarlo
  const defense = ((a.defense ?? 'individual') !== (b.defense ?? 'individual') ? 0.25 : 0)
    + ((a.pnrCoverage ?? 'drop') !== (b.pnrCoverage ?? 'drop') ? 0.1 : 0) + Math.abs((a.fullCourt ?? 0) - (b.fullCourt ?? 0)) * 0.1;
  return sliders / 4 + plays / 2 + defense; // 0–1 aprox.
}

export function applyTacticChange(club: ClubRecord, next: Tactic): number {
  const dist = tacticDistance(club.tactic, next);
  const loss = Math.round(Math.min(45, dist * 80));
  club.familiarity = clamp(club.familiarity - loss, 0, 100);
  return loss;
}

/** Al cambiar de temporada: la química se mantiene parcialmente y el estado físico se recupera */
export function newSeasonReset(w: World): void {
  for (const c of Object.values(w.clubs)) {
    for (const k of Object.keys(c.pairMinutes)) c.pairMinutes[k] *= 0.5;
    c.familiarity = Math.max(40, c.familiarity * 0.7);
  }
  for (const p of Object.values(w.players)) {
    p.condition = 100;
    p.fatigue = 0;
    p.form = 0;
    p.recentPir = [];
  }
}

/** Texto corto de tendencia para la interfaz */
export function formLabel(form: number): string {
  return form >= 6 ? 'En racha' : form >= 2 ? 'Al alza' : form <= -6 ? 'Mal momento' : form <= -2 ? 'A la baja' : 'Estable';
}
