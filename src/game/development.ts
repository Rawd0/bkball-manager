// Evolución de los jugadores mes a mes: crecen hacia su potencial mientras son jóvenes, se estabilizan entre los
// 26 y los 29 años y después declinan, primero en lo físico. Lo mental (IQ, visión, concentración) madura más tarde.
// Los atributos internos pueden tener decimales; la interfaz los redondea.
import { filialShare } from './filial.js';
import { has } from './personality.js';
import { overall } from '../engine/engine.js';
import type { Attributes } from '../engine/types.js';
import type { PlayerRecord, World } from './model.js';
import { addNews, makeRng } from './world.js';
import { devContext } from './club.js';
import { mentorMonth, mentorRate } from './people.js';

type AttrKey = keyof Attributes;
const PHYSICAL: AttrKey[] = ['speed', 'jumping', 'stamina', 'strength'];
const MENTAL: AttrKey[] = ['iq', 'clutch', 'vision'];

/**
 * Deja a un jugador de la base de datos, que ya trae la edad de ahora, como estaría pasados unos años: los jóvenes se acercan a su techo y
 * los veteranos pierden algo
 */
export function passYears(p: PlayerRecord, years: number): void {
  if (years <= 0) return;
  const now = overall(p), to = p.age <= 27 ? now + (p.potential - now) * Math.min(0.9, years * 0.25) : now - Math.max(0, p.age - 31) * 0.8;
  const k = Math.max(-12, Math.min(14, to - now));
  for (const key of Object.keys(p.attrs) as AttrKey[]) p.attrs[key] = Math.max(1, Math.min(99, p.attrs[key] + k));
}

/** Ritmo de evolución según la edad: positivo = crece hacia su potencial, negativo = declive */
export function ageCurve(age: number): number {
  if (age <= 19) return 1;
  if (age <= 21) return 0.85;
  if (age <= 23) return 0.6;
  if (age <= 25) return 0.35;
  if (age <= 27) return 0.15;
  if (age <= 29) return 0;
  // Declive suave: en las cinco últimas temporadas reales, quien sigue en la liga mantiene su valoración por minuto hasta
  // pasados los 35 y lo que pierde son minutos
  if (age <= 31) return -0.14;
  if (age <= 33) return -0.32;
  if (age <= 35) return -0.52;
  if (age <= 37) return -0.78;
  return -1.05;
}

/** Peso de cada tipo de atributo en el crecimiento y en el declive */
function weights(k: AttrKey, age: number): { grow: number; decline: number } {
  if (PHYSICAL.includes(k)) return { grow: age <= 23 ? 1 : age <= 26 ? 0.4 : 0, decline: 1.9 };
  if (MENTAL.includes(k)) return { grow: 1.3, decline: age <= 32 ? -0.4 : 0.3 };
  return { grow: 1, decline: 0.6 };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Un mes de evolución para un jugador. Devuelve el cambio de su valoración global (escala interna). */
export interface DevContext { rate: number; attrMult: (k: AttrKey) => number; declineMult: (k: AttrKey) => number }
const NEUTRAL: DevContext = { rate: 1, attrMult: () => 1, declineMult: () => 1 };

export function developMonth(p: PlayerRecord, rng: { range(a: number, b: number): number; normal(m?: number, s?: number): number }, minutesShare: number, ctx: DevContext = NEUTRAL): number {
  const before = overall(p);
  const curve = ageCurve(p.age);
  const keys = Object.keys(p.attrs) as AttrKey[];
  if (curve > 0) {
    const gap = Math.max(0, p.potential - before);
    // Los minutos ayudan a crecer; sin minutos también se progresa, pero menos. Y llegar a la élite cuesta más: los últimos pasos
    // son los más lentos
    const steep = clamp(1 - (before - 78) / 14, 0.35, 1);
    const rate = gap * 0.05 * curve * steep * (0.55 + 0.45 * minutesShare) * ctx.rate * clamp(rng.normal(1, 0.35), 0.2, 2);
    const total = keys.reduce((s, k) => s + weights(k, p.age).grow * ctx.attrMult(k), 0);
    for (const k of keys) {
      const w = weights(k, p.age).grow * ctx.attrMult(k);
      if (!w) continue;
      p.attrs[k] = clamp(p.attrs[k] + rate * w * (keys.length / total) * rng.range(0.4, 1.6), 1, 99);
    }
  } else if (curve < 0) {
    const rate = -curve * 0.32 * clamp(rng.normal(1, 0.3), 0.3, 2);
    for (const k of keys) {
      const w = weights(k, p.age).decline * ctx.declineMult(k);
      p.attrs[k] = clamp(p.attrs[k] - rate * w * rng.range(0.5, 1.5), 1, 99);
    }
  } else {
    // Meseta: pequeñas oscilaciones; lo mental aún sube un poco
    for (const k of keys) {
      const drift = MENTAL.includes(k) ? 0.05 : 0;
      p.attrs[k] = clamp(p.attrs[k] + drift + rng.normal(0, 0.12), 1, 99);
    }
  }
  // Nunca por encima del potencial (salvo lo que ya tuviera)
  const after = overall(p);
  if (after > Math.max(before, p.potential)) {
    const excess = after - Math.max(before, p.potential);
    for (const k of keys) p.attrs[k] = clamp(p.attrs[k] - excess, 1, 99);
  }
  for (const k of keys) p.attrs[k] = Math.round(p.attrs[k] * 10) / 10;
  return overall(p) - before;
}

/** Evolución de todos los jugadores durante `months` meses, con un informe para el equipo del jugador */
/** Apunta la media del mes (como mucho, las de los últimos tres años) */
function trackRating(w: World, p: PlayerRecord, d: number): void {
  const ym = w.date.slice(0, 7), v = Math.round(overall(p) * 10) / 10;
  const list = (p.track ??= [[`${w.season}-08`, Math.round((p.ovrSeasonStart ?? overall(p) - d) * 10) / 10]]);
  if (list.at(-1)![0] === ym) list.at(-1)![1] = v; else list.push([ym, v]);
  if (list.length > 36) list.splice(0, list.length - 36);
}

/**
 * Cuánto participa un jugador (0–1) para su progresión: minutos por partido en todas las competiciones oficiales. Quien no juega tiene
 * el mínimo de los entrenamientos, así que debutar con pocos minutos nunca le perjudica.
 */
export const TRAINING_ONLY = 0.3;
export function participation(p: PlayerRecord): number {
  const lines = p.teamId ? Object.values(p.lines ?? {}) : [];
  const gp = lines.reduce((s, l) => s + l.gp, 0) || p.stats.gp, min = lines.length ? lines.reduce((s, l) => s + l.min, 0) : p.stats.min;
  return gp ? clamp(min / gp / 22, TRAINING_ONLY, 1) : TRAINING_ONLY;
}

export function developAll(w: World, months: number): void {
  if (months <= 0) return;
  const rng = makeRng(w);
  const changes: { p: PlayerRecord; d: number }[] = [];
  const youthUps: { p: PlayerRecord; d: number }[] = [];
  const ctxs = new Map<string, DevContext>();
  const ctxOf = (p: PlayerRecord) => {
    const key = `${p.teamId}|${p.plan?.focus ?? ''}|${p.plan?.load ?? ''}`;
    if (!ctxs.has(key)) ctxs.set(key, devContext(w, p.teamId, p.plan));
    return ctxs.get(key)!;
  };
  for (const p of Object.values(w.players)) {
    // Minutos por partido de la temporada (más de 20 = rol importante). En el filial cuentan los del último mes, algo menos que los
    // del primer equipo; sin Liga U (en verano o en los clubes que no la juegan), lo normal en una cantera
    const first = participation(p), u = filialShare(p);
    const share = p.youth ? clamp((u ?? 0.55) + (p.stats.gp ? first * 0.4 : 0), 0, 1) : u === null ? first : clamp(Math.max(first, u) + Math.min(first, u) * 0.3, 0, 1);
    delete p.uMonth;
    let d = 0;
    p.attrsSeasonStart ??= { ...p.attrs };
    // Los profesionales sacan más de cada entrenamiento
    const extra = (p.convert && !p.convert.done && p.teamId === w.userClubId ? 0.8 : 1) * (has(p, 'profesional') ? 1.12 : 1) * mentorRate(w, p);
    const ctx = extra !== 1 ? { ...ctxOf(p), rate: ctxOf(p).rate * extra } : ctxOf(p);
    for (let i = 0; i < months; i++) d += developMonth(p, rng, share, ctx);
    p.ovrSeasonStart ??= overall(p) - d;
    if (p.teamId) trackRating(w, p, d);
    if (p.teamId === w.userClubId && !p.youth) changes.push({ p, d });
    if (p.teamId === w.userClubId && p.youth && d >= 0.8) youthUps.push({ p, d });
  }
  if (w.userClubId) mentorMonth(w);
  // Canteranos que dan un salto: aviso del director de cantera con enlace a cada uno
  if (w.userClubId && youthUps.length) {
    const top = youthUps.sort((a, b) => b.d - a.d).slice(0, 3);
    addNews(w, 'staff', top.length === 1 ? `${top[0].p.name} progresa en la cantera` : 'Canteranos que progresan',
      `${top.map(c => `${c.p.name} (${c.p.age} años)`).join(', ')} ${top.length === 1 ? 'ha dado' : 'han dado'} un paso adelante este mes en el filial.${top.some(c => c.p.age >= 18) ? ' Alguno podría estar pronto para entrenar con el primer equipo.' : ''}`,
      { from: 'Director de cantera', important: false, links: [...top.map(c => ({ label: `Ver la ficha de ${c.p.name}`, to: `jugador/${c.p.id}` })), { label: 'Ir a la cantera', to: 'cantera' }] });
  }
  if (!w.userClubId || !changes.length) return;
  const up = changes.filter(c => c.d >= 0.6).sort((a, b) => b.d - a.d).slice(0, 3);
  const down = changes.filter(c => c.d <= -0.6).sort((a, b) => a.d - b.d).slice(0, 3);
  if (!up.length && !down.length) return;
  const fmt = (c: { p: PlayerRecord; d: number }) => `${c.p.name} (${c.p.age} años)`;
  const parts = [
    up.length ? `Progresan: ${up.map(fmt).join(', ')}.` : '',
    down.length ? `Pierden nivel: ${down.map(fmt).join(', ')}.` : '',
  ].filter(Boolean);
  addNews(w, 'staff', 'Informe del cuerpo técnico', parts.join(' ') + ' La evolución de cada jugador está en Entrenamiento.', {
    from: 'Segundo entrenador', important: false,
    links: [...[...up, ...down].map(c => ({ label: c.p.name, to: `jugador/${c.p.id}` })), { label: 'Ir a entrenamiento', to: 'entrenamiento' }],
  });
}

/** Número de meses que se cruzan al pasar de una fecha a otra (cambios de mes) */
export function monthsBetween(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2] = to.split('-').map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1));
}
