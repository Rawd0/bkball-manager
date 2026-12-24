// Atributos como los calculaban las versiones anteriores a la 0.24 (perfil por posición con mucho azar y un pequeño ajuste
// por estadísticas). Solo sirven para poner al día las partidas y las bases de datos de entonces: a cada jugador real se le
// suma la diferencia entre su perfil nuevo y el antiguo, así conserva lo que ha mejorado (o lo que se editó a mano), y los
// inventados pasan al perfil nuevo de su puesto con el mismo nivel y los mismos puntos fuertes.
import type { Rng } from '../engine/rng.js';
import { BASE_SHAPE, fitToOverall } from '../engine/shape.js';
import type { Attributes, Position } from '../engine/types.js';
import type { StatLine } from './realDatabase.js';

type AttrKey = keyof Attributes;
// Desviación de cada atributo respecto al nivel medio del jugador, por posición.
const PROFILE: Record<Position, Partial<Record<AttrKey, number>>> = {
  1: { three: 4, midRange: 4, finishing: -2, post: -25, passing: 15, ballHandling: 16, vision: 14,
       perimeterDef: 4, interiorDef: -20, steal: 8, block: -25, offReb: -25, defReb: -18,
       speed: 12, jumping: -2, strength: -14, iq: 4 },
  2: { three: 10, midRange: 8, finishing: 0, post: -18, passing: 2, ballHandling: 6, vision: 2,
       perimeterDef: 4, interiorDef: -15, steal: 5, block: -20, offReb: -18, defReb: -14,
       speed: 8, jumping: 2, strength: -10 },
  3: { three: 5, midRange: 5, finishing: 3, post: -6, passing: -2, ballHandling: 0, vision: -2,
       perimeterDef: 5, interiorDef: -5, steal: 3, block: -8, offReb: -8, defReb: -4,
       speed: 4, jumping: 4, strength: -2 },
  4: { three: -4, midRange: 0, finishing: 6, post: 6, passing: -8, ballHandling: -12, vision: -8,
       perimeterDef: -4, interiorDef: 8, steal: -6, block: 6, offReb: 8, defReb: 10,
       speed: -4, jumping: 4, strength: 10 },
  5: { three: -18, midRange: -10, finishing: 10, post: 12, passing: -12, ballHandling: -22, vision: -12,
       perimeterDef: -14, interiorDef: 14, steal: -10, block: 14, offReb: 14, defReb: 16,
       speed: -10, jumping: 2, strength: 16, freeThrow: -10 },
};

const KEYS: AttrKey[] = ['three', 'midRange', 'finishing', 'freeThrow', 'post', 'passing', 'ballHandling', 'vision', 'perimeterDef', 'interiorDef',
  'steal', 'block', 'offReb', 'defReb', 'speed', 'jumping', 'strength', 'stamina', 'iq', 'clutch'];

/** Consume del generador lo mismo que consumía el de entonces, para que salgan los mismos números */
function legacyShape(rng: Rng, position: Position, level: number): Attributes {
  const profile = PROFILE[position];
  const attrs = {} as Attributes;
  for (const k of KEYS) attrs[k] = Math.max(1, Math.min(99, Math.round(level + (profile[k] ?? 0) + rng.normal(0, 7))));
  for (let i = 0; i < 4; i++) rng.next(); // nombre, altura y edad
  return attrs;
}

// Valores típicos por 36 minutos según la posición: el ajuste mide la diferencia con lo esperado
const NORM: Record<string, Record<Position, number>> = {
  ast: { 1: 5.5, 2: 3.0, 3: 2.3, 4: 1.8, 5: 1.5 },
  oreb: { 1: 0.8, 2: 1.0, 3: 1.4, 4: 2.2, 5: 3.0 },
  dreb: { 1: 2.6, 2: 3.0, 3: 3.8, 4: 4.8, 5: 5.5 },
  blk: { 1: 0.1, 2: 0.15, 3: 0.3, 4: 0.5, 5: 1.0 },
  stl: { 1: 1.3, 2: 1.2, 3: 1.1, 4: 0.9, 5: 0.8 },
  t3a: { 1: 5.5, 2: 6.5, 3: 5.5, 4: 4, 5: 1 },
  t2a: { 1: 6, 2: 5.5, 3: 6, 4: 7, 5: 8 },
  tov: { 1: 2.6, 2: 2.0, 3: 1.8, 4: 1.7, 5: 1.9 },
};
const HEIGHT_MEAN: Record<Position, number> = { 1: 188, 2: 194, 3: 200, 4: 205, 5: 210 };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Atributos a partir de posición, altura, edad, nivel del club y estadísticas */
export function legacyDerive(rng: Rng, pos: Position, heightCm: number, age: number, clubLevel: number, st?: StatLine): Attributes {
  // Rol dentro del equipo según minutos: un titular de 28 min está por encima de la media del club
  let level = clubLevel;
  if (st && st.gp > 0) level += clamp((st.min - 17) * 0.35, -6, 6);
  else if (age <= 20) level -= 7;
  else level -= 2;
  if (age <= 21) level -= 2;
  const a = legacyShape(rng, pos, level);
  // Altura respecto a lo normal en su posición
  const dh = heightCm - HEIGHT_MEAN[pos];
  a.block += dh * 0.6; a.defReb += dh * 0.4; a.offReb += dh * 0.3; a.post += dh * 0.3; a.speed -= dh * 0.4;
  // Edad: experiencia arriba, físico abajo
  if (age > 24) { a.iq += Math.min(8, (age - 24) * 0.8); a.clutch += Math.min(6, (age - 24) * 0.6); }
  if (age >= 32) { const k = age - 31; a.speed -= k * 1.6; a.jumping -= k * 1.6; a.stamina -= k; }

  if (st && st.gp > 0 && st.min >= 3) {
    // Peso del ajuste: 0 sin minutos, hasta 0,7 con 250 minutos o más (las muestras de inicio de temporada son cortas)
    const w = Math.min(0.7, (st.gp * st.min) / 250 * 0.7);
    const p36 = (v: number) => (v / st.min) * 36;
    const total3a = st.t3a * st.gp, total2a = st.t2a * st.gp, totalFta = st.fta * st.gp;
    const pct3 = (st.t3m * st.gp + 0.34 * 15) / (total3a + 15);
    const pct2 = (st.t2m * st.gp + 0.53 * 20) / (total2a + 20);
    const pctFt = (st.ftm * st.gp + 0.75 * 15) / (totalFta + 15);
    const d: Partial<Record<keyof Attributes, number>> = {
      three: total3a >= 3 ? (pct3 - 0.34) * 180 + clamp((p36(st.t3a) - NORM.t3a[pos]) * 1.5, -6, 8) : 0,
      finishing: (pct2 - 0.53) * 120 + clamp((p36(st.t2a) - NORM.t2a[pos]) * 1.0, -5, 8),
      freeThrow: totalFta >= 2 ? (pctFt - 0.75) * 140 : 0,
      passing: (p36(st.ast) - NORM.ast[pos]) * 4.5,
      vision: (p36(st.ast) - NORM.ast[pos]) * 4.5,
      ballHandling: (p36(st.ast) - NORM.ast[pos]) * 3 - (p36(st.tov) - NORM.tov[pos]) * 3 + (p36(st.pts) - 14) * 0.3,
      steal: (p36(st.stl) - NORM.stl[pos]) * 12,
      block: (p36(st.blk) - NORM.blk[pos]) * 18,
      offReb: (p36(st.oreb) - NORM.oreb[pos]) * 7,
      defReb: (p36(st.dreb) - NORM.dreb[pos]) * 5,
      post: pos >= 4 ? (p36(st.t2a) - NORM.t2a[pos]) * 1.2 + (pct2 - 0.53) * 60 : 0,
    };
    d.midRange = ((d.three ?? 0) + (d.freeThrow ?? 0)) * 0.4;
    const eff = clamp((p36(st.val) - 12) * 0.9, -8, 10);
    for (const k of Object.keys(a) as (keyof Attributes)[]) {
      a[k] += w * (clamp(d[k] ?? 0, -15, 15) + eff * (k === 'iq' ? 1 : 0.45));
    }
  }
  for (const k of Object.keys(a) as (keyof Attributes)[]) a[k] = clamp(Math.round(a[k]), 1, 99);
  return a;
}


/** Valoración global con la fórmula de entonces: media simple de seis o siete atributos */
export function legacyOverall(position: Position, a: Attributes): number {
  switch (position) {
    case 1: return (a.passing + a.ballHandling + a.vision + a.three + a.perimeterDef + a.iq + a.speed) / 7;
    case 2: return (a.three + a.midRange + a.finishing + a.ballHandling + a.perimeterDef + a.speed) / 6;
    case 3: return (a.three + a.finishing + a.perimeterDef + a.defReb + a.iq + a.jumping) / 6;
    case 4: return (a.finishing + a.post + a.interiorDef + a.defReb + a.offReb + a.strength) / 6;
    case 5: return (a.finishing + a.post + a.interiorDef + a.block + a.defReb + a.offReb + a.strength) / 7;
  }
}

/** Pasa a un jugador inventado al perfil nuevo de su puesto: mismo nivel global y mismas virtudes y defectos */
export function convertLegacy(position: Position, a: Attributes): Attributes {
  const profile = PROFILE[position];
  const ovr = legacyOverall(position, a);
  const zero = Object.fromEntries(KEYS.map(k => [k, profile[k] ?? 0])) as unknown as Attributes;
  const level = ovr - legacyOverall(position, zero);
  const next = {} as Attributes;
  for (const k of KEYS) next[k] = Math.max(3, Math.min(97, BASE_SHAPE[position][k] + (a[k] - level - zero[k]) * 0.8));
  return fitToOverall(next, position, ovr);
}
