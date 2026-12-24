// Perfiles de juego: cómo se reparten los atributos de un jugador según su puesto y su estilo.
// El perfil medio de cada puesto sale de las estadísticas reales de la Liga Endesa (ver data/attributes.ts).
import { overall } from './engine.js';
import type { Rng } from './rng.js';
import type { Attributes, Position } from './types.js';

type AttrKey = keyof Attributes;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Jugador medio de la liga en cada puesto */
export const BASE_SHAPE: Record<Position, Attributes> = {
  1: { three: 60, midRange: 58, finishing: 55, freeThrow: 64, post: 14, passing: 78, ballHandling: 71, vision: 73, perimeterDef: 52, interiorDef: 12,
    steal: 63, block: 19, offReb: 29, defReb: 39, speed: 73, jumping: 50, strength: 33, stamina: 52, iq: 59, clutch: 56 },
  2: { three: 64, midRange: 61, finishing: 55, freeThrow: 66, post: 20, passing: 53, ballHandling: 56, vision: 55, perimeterDef: 54, interiorDef: 18,
    steal: 55, block: 22, offReb: 34, defReb: 42, speed: 67, jumping: 54, strength: 41, stamina: 52, iq: 58, clutch: 57 },
  3: { three: 58, midRange: 47, finishing: 58, freeThrow: 59, post: 34, passing: 44, ballHandling: 42, vision: 48, perimeterDef: 54, interiorDef: 35,
    steal: 55, block: 28, offReb: 43, defReb: 58, speed: 60, jumping: 58, strength: 53, stamina: 52, iq: 58, clutch: 50 },
  4: { three: 54, midRange: 38, finishing: 61, freeThrow: 53, post: 50, passing: 37, ballHandling: 25, vision: 43, perimeterDef: 42, interiorDef: 54,
    steal: 51, block: 41, offReb: 54, defReb: 63, speed: 48, jumping: 58, strength: 69, stamina: 52, iq: 57, clutch: 48 },
  5: { three: 12, midRange: 21, finishing: 66, freeThrow: 43, post: 62, passing: 36, ballHandling: 13, vision: 43, perimeterDef: 24, interiorDef: 65,
    steal: 41, block: 64, offReb: 72, defReb: 73, speed: 35, jumping: 56, strength: 81, stamina: 52, iq: 57, clutch: 47 },
};

export interface Archetype { name: string; weight: number; delta: Partial<Record<AttrKey, number>> }
/** Estilos de cada puesto: suman y restan sobre el perfil medio */
export const ARCHETYPES: Record<Position, Archetype[]> = {
  1: [
    { name: 'Organizador', weight: 0.4, delta: { passing: 10, vision: 12, ballHandling: 5, iq: 5, three: -5, finishing: -4 } },
    { name: 'Base anotador', weight: 0.35, delta: { three: 7, midRange: 7, finishing: 5, clutch: 5, passing: -8, vision: -9, perimeterDef: -4 } },
    { name: 'Base defensor', weight: 0.25, delta: { perimeterDef: 12, steal: 10, speed: 5, strength: 4, three: -8, midRange: -7 } },
  ],
  2: [
    { name: 'Tirador', weight: 0.35, delta: { three: 14, freeThrow: 7, midRange: 6, finishing: -7, ballHandling: -6, perimeterDef: -3 } },
    { name: 'Penetrador', weight: 0.35, delta: { finishing: 10, ballHandling: 7, speed: 6, jumping: 6, passing: 3, three: -11 } },
    { name: 'Especialista en defensa', weight: 0.3, delta: { perimeterDef: 10, steal: 5, three: 4, iq: 3, ballHandling: -6, midRange: -6 } },
  ],
  3: [
    { name: 'Triple y defensa', weight: 0.4, delta: { three: 7, perimeterDef: 8, finishing: -3, ballHandling: -4, midRange: -3 } },
    { name: 'Alero anotador', weight: 0.3, delta: { midRange: 9, finishing: 6, three: 3, ballHandling: 6, perimeterDef: -7, interiorDef: -4 } },
    { name: 'Todoterreno', weight: 0.3, delta: { defReb: 8, interiorDef: 7, strength: 5, passing: 5, three: -10 } },
  ],
  4: [
    { name: 'Ala-pívot abierto', weight: 0.4, delta: { three: 14, midRange: 7, freeThrow: 6, post: -9, offReb: -9, strength: -5, interiorDef: -4 } },
    { name: 'Ala-pívot interior', weight: 0.3, delta: { post: 10, strength: 6, offReb: 7, finishing: 4, three: -28, midRange: -7 } },
    { name: 'Atleta', weight: 0.3, delta: { jumping: 13, block: 10, finishing: 6, offReb: 5, three: -13, post: -4 } },
  ],
  5: [
    { name: 'Protector del aro', weight: 0.35, delta: { block: 14, interiorDef: 10, jumping: 6, post: -9, midRange: -5, freeThrow: -6 } },
    { name: 'Poste', weight: 0.3, delta: { post: 13, strength: 6, passing: 5, finishing: 3, block: -11, speed: -4, jumping: -5 } },
    { name: 'Pívot abierto', weight: 0.15, delta: { three: 34, midRange: 14, freeThrow: 12, offReb: -12, interiorDef: -6, strength: -5 } },
    { name: 'Finalizador', weight: 0.2, delta: { finishing: 9, jumping: 10, offReb: 8, post: -6, freeThrow: -8 } },
  ],
};

/** Cuánto se mueve cada atributo al ajustar a un nivel global (los que se miden directamente, poco) */
const SHIFT: Record<AttrKey, number> = {
  three: 0.5, midRange: 0.7, finishing: 0.55, freeThrow: 0, post: 0.7, passing: 0.7, ballHandling: 0.8, vision: 0.8,
  perimeterDef: 1.3, interiorDef: 1.3, steal: 0.4, block: 0.2, offReb: 0.4, defReb: 0.5, speed: 0.5, jumping: 0.4,
  strength: 0.5, stamina: 0.5, iq: 1.2, clutch: 1,
};

/** Sube o baja los atributos, sin cambiar la forma del perfil, hasta que la valoración global sea la pedida */
export function fitToOverall(attrs: Attributes, position: Position, target: number): Attributes {
  const a = { ...attrs };
  const keys = Object.keys(a) as AttrKey[];
  const probe = { id: '', name: '', position, heightCm: 200, age: 25, attrs: a };
  for (let it = 0; it < 8; it++) {
    const d = target - overall(probe);
    if (Math.abs(d) < 0.25) break;
    const step = clamp(d * 1.2, -12, 12);
    // Lo que no sabe hacer casi no cambia: un pívot sin tiro no lo gana por ser mejor jugador
    for (const k of keys) a[k] = clamp(a[k] + step * SHIFT[k] * (a[k] < 22 ? 0.35 : 1), 3, 97);
  }
  for (const k of keys) a[k] = Math.round(a[k]);
  return a;
}

/** Atributos de un jugador inventado: perfil de su puesto + estilo + matices, llevado a su nivel global */
export function shapedAttributes(rng: Rng, position: Position, target: number, age: number, heightCm?: number): Attributes {
  const styles = ARCHETYPES[position];
  const style = rng.weighted(styles, styles.map(s => s.weight));
  const base = BASE_SHAPE[position];
  const a = {} as Attributes;
  const old = Math.max(0, age - 30), young = Math.max(0, 23 - age);
  const dh = heightCm ? heightCm - [188, 194, 200, 205, 210][position - 1] : 0;
  const extra: Partial<Record<AttrKey, number>> = {
    speed: -old * 1.8 - dh * 0.5 + (young ? 2 : 0), jumping: -old * 1.8 + (young ? 2 : 0), stamina: -old * 1.2,
    iq: Math.min(8, (age - 25) * 1.1), clutch: Math.min(6, (age - 25) * 0.8), strength: dh * 0.4 - young * 1.5,
    block: dh * 0.6, defReb: dh * 0.35, offReb: dh * 0.3, interiorDef: dh * 0.4,
  };
  for (const k of Object.keys(base) as AttrKey[]) a[k] = clamp(base[k] + (style.delta[k] ?? 0) + (extra[k] ?? 0) + rng.normal(0, 4.5), 3, 97);
  return fitToOverall(a, position, target);
}

/** Estilo que mejor describe a un jugador (para su ficha y los informes de ojeo) */
export function archetypeOf(position: Position, attrs: Attributes): string {
  const base = BASE_SHAPE[position];
  const keys = Object.keys(base) as AttrKey[];
  // Diferencia con el perfil medio, sin el nivel general del jugador
  const diff = Object.fromEntries(keys.map(k => [k, attrs[k] - base[k]])) as Record<AttrKey, number>;
  const mean = keys.reduce((s, k) => s + diff[k], 0) / keys.length;
  let best = ARCHETYPES[position][0], score = -Infinity;
  for (const s of ARCHETYPES[position]) {
    let v = 0, n = 0;
    for (const [k, d] of Object.entries(s.delta) as [AttrKey, number][]) { v += (diff[k] - mean) * d; n += d * d; }
    v /= Math.sqrt(n);
    if (v > score) { score = v; best = s; }
  }
  return best.name;
}
