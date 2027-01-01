// Polivalencia: lo cómodo que está un jugador en las posiciones cercanas a la suya.
// Sale de sus atributos y su altura comparados con lo que pide cada puesto, y de lo que haya aprendido (conversion.ts). El motor la usa.
import type { Attributes } from '../engine/types.js';
import type { PlayerRecord } from './model.js';

type Key = keyof Attributes;
const PROFILE: Record<number, { attrs: Partial<Record<Key, number>>; h: [number, number] }> = {
  1: { attrs: { ballHandling: 3, passing: 3, vision: 2, speed: 2, perimeterDef: 1, iq: 1 }, h: [180, 193] },
  2: { attrs: { three: 3, midRange: 2, ballHandling: 2, speed: 1, perimeterDef: 2, steal: 1 }, h: [189, 199] },
  3: { attrs: { three: 2, midRange: 1, finishing: 2, perimeterDef: 2, jumping: 1, speed: 1, defReb: 1 }, h: [196, 205] },
  4: { attrs: { finishing: 2, interiorDef: 2, defReb: 2, strength: 2, three: 1, jumping: 1 }, h: [201, 209] },
  5: { attrs: { post: 2, interiorDef: 3, block: 2, defReb: 2, offReb: 2, strength: 2 }, h: [205, 220] },
};
export const POS_NAME = ['', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];

/** Centímetros que le faltan o le sobran para un puesto */
export function heightGap(p: PlayerRecord, pos: number): number {
  const [lo, hi] = PROFILE[pos].h;
  return Math.max(0, lo - p.heightCm, p.heightCm - hi);
}
/** Lo que ha aprendido de un puesto, 0–1: la mitad son los atributos y la otra mitad, los minutos jugados en él */
export function skillIn(p: PlayerRecord, pos: number): number {
  const c = p.convert, kept = p.posSkill?.[pos as 1] ?? 0;
  if (!c || c.to !== pos) return kept;
  const work = c.goals.map(g => (Math.round(p.attrs[g.key] / 5) >= g.goal ? 1 : Math.max(0, Math.min(0.95, (p.attrs[g.key] - g.from) / Math.max(1, g.goal * 5 - 2.5 - g.from)))));
  return Math.max(kept, 0.5 * (work.reduce((s, v) => s + v, 0) / Math.max(1, work.length)) + 0.5 * Math.min(1, c.seconds / 12000));
}
const learn = (p: PlayerRecord, pos: number, v: number) => Math.round(v + Math.max(0, 95 - v) * skillIn(p, pos));

function fitScore(p: PlayerRecord, pos: number): number {
  const prof = PROFILE[pos];
  let sum = 0, wsum = 0;
  for (const [k, wt] of Object.entries(prof.attrs) as [Key, number][]) { sum += p.attrs[k] * wt; wsum += wt; }
  const h = p.heightCm;
  const off = h < prof.h[0] ? prof.h[0] - h : h > prof.h[1] ? h - prof.h[1] : 0;
  return sum / wsum - off * 2.2;
}

export type Comfort = 'Natural' | 'Muy cómodo' | 'Competente' | 'Aceptable' | 'Forzado';
const comfortOf = (v: number): Comfort => (v >= 96 ? 'Natural' : v >= 84 ? 'Muy cómodo' : v >= 70 ? 'Competente' : v >= 56 ? 'Aceptable' : 'Forzado');

/** Posiciones lógicas (hasta dos puestos de distancia) con un índice 0–100 de comodidad */
export function positionFit(p: PlayerRecord): { position: number; name: string; value: number; label: Comfort; natural: boolean }[] {
  const nat = p.position;
  const base = fitScore(p, nat);
  const out = [];
  for (let pos = Math.max(1, nat - 2); pos <= Math.min(5, nat + 2); pos++) {
    const dist = Math.abs(pos - nat);
    const value = pos === nat ? 100
      : learn(p, pos, Math.max(0, Math.min(97, 100 - dist * (dist === 1 ? 9 : 26) - Math.max(0, base - fitScore(p, pos)) * 1.6 + Math.max(0, fitScore(p, pos) - base) * 0.5)));
    out.push({ position: pos, name: POS_NAME[pos], value, label: comfortOf(value), natural: pos === nat });
  }
  // Solo se muestran las posiciones en las que puede jugar con cierta soltura, además de la suya
  return out.filter(x => x.natural || x.value >= 45);
}

/** Comodidad 0–100 en los cinco puestos, para el motor */
export function positionFitAll(p: PlayerRecord): Record<number, number> {
  const nat = p.position;
  const base = fitScore(p, nat);
  const out: Record<number, number> = {};
  for (let pos = 1; pos <= 5; pos++) {
    const dist = Math.abs(pos - nat);
    out[pos] = pos === nat ? 100 : dist >= 3 ? 25
      : learn(p, pos, Math.max(0, Math.min(97, 100 - dist * (dist === 1 ? 9 : 26) - Math.max(0, base - fitScore(p, pos)) * 1.6 + Math.max(0, fitScore(p, pos) - base) * 0.5)));
  }
  return out;
}
