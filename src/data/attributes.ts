// Atributos de los jugadores reales a partir de sus estadísticas.
//
// Idea: cada atributo sale de lo que el jugador HACE en la pista, no de un sorteo.
//  1. Se juntan sus temporadas (la actual pesa más) y se pasan a cifras por 40 minutos. Con pocos minutos, la cifra
//     se acerca a lo normal en su posición: una buena racha de tres partidos no convierte a nadie en estrella.
//  2. Cada cifra se traduce a un atributo con una tabla fija (robos por 40 → Robos, tapones por 40 → Tapones…).
//     Los porcentajes de tiro usan la escala del motor, así que en el juego tiran más o menos como en la realidad.
//  3. Lo que no se ve en las estadísticas (defensa, físico, IQ) sale de la posición, la altura, la edad y la confianza
//     del entrenador: quien juega más minutos de los que explica su valoración suele estar ahí por su defensa.
//  4. El conjunto se ajusta al nivel global del jugador (producción, minutos y nivel de su club) sin tocar la forma.
import { autoTendencies } from '../engine/playbook.js';
import { Rng } from '../engine/rng.js';
import { fitToOverall, shapedAttributes } from '../engine/shape.js';
import type { Attributes, Position, Tendencies } from '../engine/types.js';
import type { PastSeason } from './schema.js';

/** Totales de una temporada. `ago`: temporadas que han pasado (0 = la actual) */
export interface Totals {
  ago: number; gp: number; min: number; pts: number; t3m: number; t3a: number; t2m: number; t2a: number; ftm: number; fta: number;
  oreb: number; dreb: number; ast: number; stl: number; tov: number; blk: number; val: number;
  /** Mates, faltas cometidas y recibidas (no todas las fuentes las dan) */
  dunks?: number; pf?: number; fd?: number;
  /** Club de esa temporada (id del juego o nombre) */
  club?: string;
}

/** Medias por partido de las temporadas anteriores a la de la base de datos, de la más antigua a la más reciente */
export function pastSeasons(list: Totals[], current: number): PastSeason[] {
  const pct = (m: number, a: number) => (a ? Math.round((1000 * m) / a) / 10 : null);
  return list.filter(t => t.ago >= 1 && t.gp > 0).sort((a, b) => b.ago - a.ago).map(t => {
    const r1 = (v: number) => Math.round((v / t.gp) * 10) / 10;
    return { season: current - t.ago, teamShort: 'ACB', ...(t.club ? { at: t.club } : {}), gp: t.gp, min: r1(t.min), pts: r1(t.pts), reb: r1(t.oreb + t.dreb), ast: r1(t.ast), pir: r1(t.val),
      fg2: pct(t.t2m, t.t2a), fg3: pct(t.t3m, t.t3a), ft: pct(t.ftm, t.fta) };
  });
}

export interface DerivedPlayer { attrs: Attributes; tend: Tendencies; level: number }

type Rate = 't3a' | 't2a' | 'fta' | 'oreb' | 'dreb' | 'ast' | 'stl' | 'tov' | 'blk' | 'dunks' | 'fd' | 'val';
// Medias reales por posición y 40 minutos (Liga Endesa, temporadas 2022-23 a 2026-27)
const NORM: Record<Rate, [number, number, number, number, number]> = {
  t3a:   [6.7, 7.4, 6.2, 5.4, 0.8],
  t2a:   [7.0, 6.9, 5.7, 6.3, 10.6],
  fta:   [4.4, 4.2, 3.5, 3.5, 5.7],
  oreb:  [1.05, 1.25, 1.75, 2.45, 3.8],
  dreb:  [3.2, 3.4, 4.9, 5.4, 6.4],
  ast:   [6.3, 3.4, 2.5, 2.0, 2.0],
  stl:   [1.7, 1.45, 1.45, 1.3, 1.0],
  tov:   [3.1, 2.4, 1.9, 1.85, 2.4],
  blk:   [0.18, 0.23, 0.33, 0.6, 1.45],
  dunks: [0.08, 0.16, 0.35, 0.6, 1.6],
  fd:    [4.8, 4.1, 3.5, 3.5, 5.3],
  val:   [18.6, 16.4, 16.4, 17.0, 23.6],
};
/** Minutos «de contrapeso» hacia la media de la posición: cuanto antes se estabiliza una estadística, menos hacen falta */
const PULL: Record<Rate, number> = { t3a: 90, t2a: 90, fta: 150, oreb: 110, dreb: 110, ast: 110, stl: 240, tov: 200, blk: 160, dunks: 140, fd: 180, val: 220 };
const PCT = {
  three: { base: [0.352, 0.358, 0.35, 0.348, 0.30], pull: 110 },
  two: { base: [0.505, 0.505, 0.545, 0.57, 0.61], pull: 130 },
  ft: { base: [0.79, 0.80, 0.76, 0.73, 0.68], pull: 45 },
};
const SEASON_WEIGHT = [1, 0.65, 0.4, 0.25, 0.15];
const HEIGHT_MEAN = [188, 194, 200, 205, 210];

type Point = [number, number];
/** Interpolación lineal en una tabla */
function table(x: number, pts: Point[]): number {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    if (x <= x1) { const [x0, y0] = pts[i - 1]; return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); }
  }
  return pts[pts.length - 1][1];
}
const STEAL: Point[] = [[0.4, 16], [0.8, 34], [1.2, 48], [1.6, 60], [2.0, 71], [2.6, 84], [3.2, 93]];
const BLOCK: Point[] = [[0, 5], [0.1, 13], [0.3, 27], [0.6, 41], [1.0, 54], [1.6, 67], [2.4, 80], [3.4, 90], [4.6, 96]];
const OREB: Point[] = [[0.3, 9], [0.7, 20], [1.2, 33], [2.0, 48], [3.0, 62], [4.0, 74], [5.0, 85], [6.0, 93]];
const DREB: Point[] = [[1.6, 16], [2.5, 30], [3.5, 43], [4.5, 54], [5.5, 64], [6.5, 74], [7.6, 84], [9, 94]];
const ASSIST: Point[] = [[0.5, 14], [1.2, 27], [2.0, 39], [3.0, 50], [4.5, 62], [6.0, 73], [7.5, 82], [9.5, 91], [11.5, 97]];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Número estable a partir de un texto (para los pequeños matices que no dependen de ninguna estadística) */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}

/**
 * Atributos, tendencias y nivel global de un jugador real.
 * `clubLevel`: nivel del club donde juega (la Liga Endesa va de unos 53 a unos 74). `status`: papel que se le supone
 * en el equipo, en puntos de nivel, si no hay estadísticas.
 */
export function deriveFromStats(key: string, pos: Position, heightCm: number, age: number, clubLevel: number, seasons: Totals[], status?: number): DerivedPlayer {
  const i = pos - 1;
  const noise = (k: string, amp: number) => (hash(key + k) - 0.5) * 2 * amp;
  // ---------- 1. Muestra ----------
  const used = seasons.filter(s => s.min > 0 && s.ago < SEASON_WEIGHT.length);
  const weight = (s: Totals) => SEASON_WEIGHT[s.ago] * (age <= 22 && s.ago > 0 ? 0.6 : 1);
  const sum = (k: Exclude<keyof Totals, 'club'>) => used.reduce((a, s) => a + weight(s) * (s[k] ?? 0), 0);
  const min = sum('min');
  /** Cifra por 40 minutos, acercada a la media de la posición si hay pocos minutos */
  const rate = (k: Rate) => {
    const known = used.filter(s => s[k] !== undefined);
    const m = known.reduce((a, s) => a + weight(s) * s.min, 0);
    const v = known.reduce((a, s) => a + weight(s) * (s[k] ?? 0), 0);
    return (v + (NORM[k][i] * PULL[k]) / 40) / (m + PULL[k]) * 40;
  };
  const pct = (made: 't3m' | 't2m' | 'ftm', att: 't3a' | 't2a' | 'fta', p: { base: number[]; pull: number }) =>
    (sum(made) + p.base[i] * p.pull) / (sum(att) + p.pull);
  const r3 = pct('t3m', 't3a', PCT.three), r2 = pct('t2m', 't2a', PCT.two), rf = pct('ftm', 'fta', PCT.ft);
  const t3a = rate('t3a'), t2a = rate('t2a'), oreb = rate('oreb'), dreb = rate('dreb'), ast = rate('ast'), stl = rate('stl');
  const tov = rate('tov'), blk = rate('blk'), dunks = rate('dunks'), fd = rate('fd'), val = rate('val'), fta = rate('fta');
  // Minutos por partido: los de esta temporada cuentan más
  const games = sum('gp');
  const mpg = games > 0 ? (min + 12 * 3) / (games + 3) : age <= 20 ? 4 : 9;

  // ---------- 2. Nivel global ----------
  const valAdj = val - NORM.val[i];
  const club = (clubLevel - 62) * 0.85;
  const trust = clamp((mpg - 18.5) - valAdj * 0.35, -9, 9); // minutos que no explica su valoración
  let level = 68 + club;
  if (min >= 40) level += 0.45 * valAdj + 0.62 * (mpg - 18.5);
  else level += status ?? (age <= 18 ? -16 : age <= 20 ? -13 : age <= 22 ? -9 : -6.5);
  if (age <= 20 && min >= 40) level -= 1.5;
  if (age >= 35) level -= (age - 34) * 0.7;
  // A la escala de la valoración global del juego
  level = clamp(70 + 1.15 * (level - 66), 32, 94);

  // Sin estadísticas no hay forma que medir: perfil de su puesto con un estilo de juego
  if (min < 40) {
    const attrs = shapedAttributes(new Rng(Math.floor(hash(key) * 2 ** 31)), pos, level, age, heightCm);
    return { attrs, tend: autoTendencies({ id: key, name: key, position: pos, heightCm, age, attrs }), level };
  }

  // ---------- 3. Forma ----------
  const dh = heightCm - HEIGHT_MEAN[i];
  const old = Math.max(0, age - 29), exp = clamp(age - 23, -4, 11);
  const ratio = clamp(ast / Math.max(0.6, tov), 0.4, 3);
  const use = (t2a + t3a + 0.44 * fta + tov) / 40;
  const creation = ast - NORM.ast[i];
  const a: Attributes = {
    // Volumen y acierto: quien no los tira, no es tirador aunque tenga un porcentaje bonito
    three: table(t3a, [[0, 4], [0.4, 9], [1.2, 22], [2.5, 38], [4, 50], [6, 58], [8, 63], [11, 67]]) + (r3 - 0.352) * 380 * clamp(t3a / 4, 0.15, 1),
    midRange: 46 + (rf - 0.75) * 90 + (r3 - 0.35) * 110 + [6, 8, 2, -4, -13][i] + (use - 0.42) * 45 + noise('mid', 5),
    finishing: 55 + (r2 - PCT.two.base[i]) * 260 + [0, 0, 3, 6, 11][i] + (t2a - NORM.t2a[i]) * 1.6 + (fd - NORM.fd[i]) * 1.6 + (dunks - NORM.dunks[i]) * 2.2,
    freeThrow: (rf - 0.455) / 0.52 * 100,
    post: [14, 20, 34, 50, 62][i] + (t2a - NORM.t2a[i]) * [0.6, 1, 2, 3.4, 3.2][i] + (r2 - PCT.two.base[i]) * [40, 50, 90, 130, 130][i]
      + dh * 0.5 - (t3a - NORM.t3a[i]) * [0.3, 0.5, 0.9, 1.6, 1.5][i] + noise('post', 5),
    passing: table(ast, ASSIST) + (ratio - 1.4) * 5,
    vision: table(ast, ASSIST) * 0.82 + 9 + exp * 0.5 + noise('vis', 3),
    ballHandling: [66, 54, 43, 28, 15][i] + creation * 3.2 + (use - 0.42) * 38 + (ratio - 1.4) * 4 - dh * 0.35 + noise('bh', 3),
    perimeterDef: [52, 54, 54, 42, 24][i] + (stl - NORM.stl[i]) * 11 + trust * 1.25 + dh * 0.25 - Math.max(0, age - 32) * 1.6 + noise('pd', 4),
    interiorDef: [13, 19, 36, 55, 66][i] + table(blk, BLOCK) * 0.22 - table(NORM.blk[i], BLOCK) * 0.22 + (dreb - NORM.dreb[i]) * 2.2
      + trust * [0.4, 0.5, 0.8, 1.1, 1.2][i] + dh * 0.7 + noise('id', 4),
    steal: table(stl, STEAL),
    block: table(blk, BLOCK) + dh * 0.25,
    offReb: table(oreb, OREB),
    defReb: table(dreb, DREB),
    speed: [73, 67, 60, 48, 35][i] - dh * 0.7 + (stl - NORM.stl[i]) * 6 - old * 1.9 + (age <= 24 ? 3 : 0) + noise('sp', 4),
    jumping: [50, 54, 58, 58, 56][i] + clamp((dunks - NORM.dunks[i]) * [16, 14, 11, 9, 8][i], -9, 24) + (blk - NORM.blk[i]) * 4 - old * 2 + (age <= 24 ? 3 : 0) + noise('ju', 4),
    strength: [30, 38, 50, 66, 78][i] + dh * 0.45 + (fd - NORM.fd[i]) * 1.8 + (oreb - NORM.oreb[i]) * 3 + clamp(exp, -4, 6) * 0.9 - Math.max(0, age - 34) + noise('st', 4),
    stamina: 52 + (mpg - 18) * 1.9 - old * 1.2 + noise('sm', 4),
    iq: 52 + exp * 1.5 + (ratio - [1.9, 1.4, 1.3, 1.1, 0.85][i]) * 8 + trust * 0.5 + noise('iq', 4),
    clutch: 48 + exp * 0.9 + (use - 0.42) * 55 + (rf - 0.75) * 50 + noise('cl', 6),
  };
  const keys = Object.keys(a) as (keyof Attributes)[];
  for (const k of keys) a[k] = clamp(a[k], 3, 97);
  // ---------- 4. Ajuste al nivel global ----------
  const attrs = fitToOverall(a, pos, level);
  // ---------- Tendencias: cuánto termina las jugadas, cuántos de sus tiros son triples y cuántas faltas saca ----------
  const s3 = (sum('t3a') + NORM.t3a[i] / (NORM.t3a[i] + NORM.t2a[i]) * 40) / (sum('t3a') + sum('t2a') + 40);
  const tend: Tendencies = {
    use: Math.round(clamp(use / 0.425, 0.45, 1.75) * 100) / 100,
    three: Math.round(clamp(s3, 0.01, 0.92) * 100) / 100,
    foul: Math.round(clamp(fd / 4.3, 0.5, 1.8) * 100) / 100,
  };
  return { attrs, tend, level };
}
