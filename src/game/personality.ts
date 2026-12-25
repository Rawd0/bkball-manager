// Personalidad de los jugadores: 0–2 rasgos por jugador, fijos (salen de su identidad, no cambian).
// Afectan a la moral, al vestuario, a la química, a la progresión, a lo que pide en una negociación y a cómo
// rinde en los finales apretados.
import type { PlayerRecord } from './model.js';

export type Trait = 'profesional' | 'lider' | 'integrador' | 'clutch' | 'frio' | 'ambicioso' | 'conflictivo' | 'leal' | 'irregular' | 'competitivo';

export const TRAITS: Record<Trait, { label: string; text: string; good: boolean }> = {
  profesional: { label: 'Profesional', good: true, text: 'Muy implicado: progresa más rápido, aprende antes los sistemas y su moral aguanta mejor los malos momentos.' },
  lider: { label: 'Líder', good: true, text: 'Tira del grupo: mejora el ambiente del vestuario y, en pista, la cohesión del equipo.' },
  integrador: { label: 'Buen compañero', good: true, text: 'Se integra con facilidad: hace química más rápido con quien juega y ayuda a los recién llegados.' },
  clutch: { label: 'Clutch', good: true, text: 'Aparece en los finales apretados: tira más y mejor en los últimos minutos igualados.' },
  frio: { label: 'Se encoge en los finales', good: false, text: 'Le pesa la presión: en los últimos minutos igualados rinde menos y se esconde.' },
  ambicioso: { label: 'Ambicioso', good: false, text: 'Quiere protagonismo: pide más dinero y minutos, se queja antes si no los tiene y se motiva mucho si los tiene.' },
  conflictivo: { label: 'Conflictivo', good: false, text: 'Carácter difícil: empeora el ambiente si no está contento y su relación con el entrenador se resiente antes.' },
  leal: { label: 'Leal', good: true, text: 'Apegado al club: renueva más barato y lleva mejor las malas rachas y el banquillo.' },
  irregular: { label: 'Irregular', good: false, text: 'Capaz de lo mejor y de lo peor: su rendimiento cambia mucho de un partido a otro.' },
  competitivo: { label: 'Competitivo', good: true, text: 'Crece en los partidos grandes: rinde más en playoffs y finales, y odia perder.' },
};

/** Número pseudoaleatorio estable a partir de un texto (0–1) */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// Frecuencia de cada rasgo (de 100 jugadores, cuántos lo tienen aprox.)
const FREQ: [Trait, number][] = [
  ['profesional', 14], ['lider', 7], ['integrador', 12], ['clutch', 8], ['frio', 6],
  ['ambicioso', 12], ['conflictivo', 6], ['leal', 9], ['irregular', 10], ['competitivo', 9],
];
const INCOMPATIBLE: [Trait, Trait][] = [['clutch', 'frio'], ['integrador', 'conflictivo'], ['leal', 'ambicioso'], ['profesional', 'irregular']];

/** Los calculados de cada jugador: se preguntan miles de veces al día y solo cambian al cumplir los 30 */
const known = new WeakMap<PlayerRecord, { veteran: boolean; traits: Trait[] }>();

/** Rasgos del jugador (los guardados o, si no tiene, los que le corresponden por su identidad) */
export function traitsOf(p: PlayerRecord): Trait[] {
  if (p.traits) return p.traits as Trait[];
  const veteran = p.age >= 30, hit = known.get(p);
  if (hit?.veteran === veteran) return hit.traits;
  const out: Trait[] = [];
  for (const [t, f] of FREQ) {
    if (out.length >= 2) break;
    if (hash01(`${p.id}|${p.heightCm}|${t}`) * 100 >= f) continue;
    if (INCOMPATIBLE.some(([a, b]) => (a === t && out.includes(b)) || (b === t && out.includes(a)))) continue;
    out.push(t);
  }
  // Los veteranos líderes: algo más probable ser líder con la edad
  if (!out.includes('lider') && out.length < 2 && veteran && hash01(`${p.id}|veterano`) < 0.08) out.push('lider');
  known.set(p, { veteran, traits: out });
  return out;
}

export const has = (p: PlayerRecord, t: Trait) => traitsOf(p).includes(t);

/** Ruido de rendimiento de un partido para los irregulares (estable para ese jugador y ese día) */
export function irregularDelta(p: PlayerRecord, date: string): number {
  if (!has(p, 'irregular')) return 0;
  return (hash01(`${p.id}|${date}`) - 0.5) * 10; // ±5 puntos de atributo
}

export const traitView = (p: PlayerRecord) => traitsOf(p).map(t => ({ key: t, ...TRAITS[t] }));
