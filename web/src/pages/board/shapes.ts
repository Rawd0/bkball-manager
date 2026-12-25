// Trazos de la pizarra, con la notación de siempre: línea ondulada = bote, flecha = corte, línea acabada en T = bloqueo,
// línea de puntos = pase. Todo en metros sobre la media pista.
import { actionsOf, dist, framesOf, type BoardAction, type BoardPlay, type Frame, type Spot } from '../../../../src/engine/board';

/** Trozo de pista que se dibuja */
export const VIEW = { x: -7.95, y: -0.75, w: 15.9, h: 12.45 };

const f = (v: number) => v.toFixed(2);
const along = (a: Spot, b: Spot, m: number): Spot => { const l = dist(a, b) || 1; return [a[0] + ((b[0] - a[0]) / l) * m, a[1] + ((b[1] - a[1]) / l) * m]; };
/** El tramo sin lo que tapan las fichas de los extremos */
export const trim = (a: Spot, b: Spot, from: number, to: number): [Spot, Spot] => { const l = dist(a, b); return l <= from + to + 0.1 ? [a, b] : [along(a, b, from), along(b, a, to)]; };

/** Bote: onda suave que acaba recta para que se vea la flecha */
export function wave(a: Spot, b: Spot): string {
  const l = dist(a, b), n = Math.max(2, Math.round(l / 0.34)), ux = (b[0] - a[0]) / (l || 1), uy = (b[1] - a[1]) / (l || 1);
  const end = Math.max(0.1, l - 0.3);
  let d = `M${f(a[0])} ${f(a[1])}`;
  for (let i = 1; i <= n; i++) {
    const m = (end * (i - 0.5)) / n, e = (end * i) / n, s = (i % 2 ? 1 : -1) * 0.24;
    d += `Q${f(a[0] + ux * m - uy * s)} ${f(a[1] + uy * m + ux * s)} ${f(a[0] + ux * e)} ${f(a[1] + uy * e)}`;
  }
  return d + `L${f(b[0])} ${f(b[1])}`;
}
export const line = (a: Spot, b: Spot) => `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`;
export function head(a: Spot, b: Spot, size = 0.42): string {
  const l = dist(a, b) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, w = size * 0.52;
  return `M${f(b[0])} ${f(b[1])}L${f(b[0] - ux * size - uy * w)} ${f(b[1] - uy * size + ux * w)}L${f(b[0] - ux * size + uy * w)} ${f(b[1] - uy * size - ux * w)}Z`;
}
/** Barra del bloqueo, perpendicular a la carrera */
export function bar(a: Spot, b: Spot, half = 0.52): string {
  const l = dist(a, b) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
  return `M${f(b[0] - uy * half)} ${f(b[1] + ux * half)}L${f(b[0] + uy * half)} ${f(b[1] - ux * half)}`;
}

export interface Stroke { key: string; kind: 'bote' | 'corte' | 'bloqueo' | 'pase'; path: string; tip: string; /** Lo que ocupa la punta, para no poner un nombre encima */ box: [number, number, number, number] }
const around = (s: Spot, r: number): Stroke['box'] => [s[0] - r, s[1] - r, s[0] + r, s[1] + r];
/** Trazos de un paso (1, 2…). `gap` es el radio de la ficha, para no dibujar por debajo */
export function strokesOf(p: Pick<BoardPlay, 'start' | 'ball' | 'steps'>, k: number, gap = 0.62): Stroke[] {
  const fr = framesOf(p), a = fr[k - 1], b = fr[k];
  if (!a || !b) return [];
  const out: Stroke[] = [];
  for (const x of actionsOf(p)[k - 1]) {
    if (x.k === 'salida') continue;
    if (x.k === 'pase' || x.k === 'mano') {
      const [s, e] = trim(b.at[x.who], b.at[x.to], gap, gap + 0.06);
      out.push({ key: 'pase', kind: 'pase', path: line(s, e), tip: head(s, e), box: around(e, 0.3) });
      continue;
    }
    const [s, e] = trim(x.from, x.to, 0.12, gap + 0.04);
    out.push({ key: `m${x.who}`, kind: x.k, path: x.k === 'bote' ? wave(s, e) : line(s, e), tip: x.k === 'bloqueo' ? bar(s, e) : head(s, e), box: around(e, x.k === 'bloqueo' ? 0.5 : 0.35) });
  }
  return out;
}

/** Posiciones a mitad de un paso (0–1) y sitio del balón: el pase sale cuando el movimiento está casi hecho */
export function between(a: Frame, b: Frame, u: number): { at: Spot[]; ball: Spot; holder: number | null; lift: number } {
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const at = a.at.map((s, i): Spot => [s[0] + (b.at[i][0] - s[0]) * e, s[1] + (b.at[i][1] - s[1]) * e]);
  if (a.ball === b.ball) return { at, ball: at[a.ball], holder: a.ball, lift: 0 };
  const PASS = 0.62;
  if (u <= PASS) return { at, ball: at[a.ball], holder: a.ball, lift: 0 };
  const v = (u - PASS) / (1 - PASS), from = at[a.ball], to = at[b.ball];
  return { at, ball: [from[0] + (to[0] - from[0]) * v, from[1] + (to[1] - from[1]) * v], holder: v >= 0.98 ? b.ball : null, lift: Math.sin(Math.PI * v) };
}

export type Scheme = 'individual' | 'zona23' | 'zona32' | 'zona131';
const ZONES: Record<Exclude<Scheme, 'individual'>, Spot[]> = {
  zona23: [[-2.4, 6.4], [2.4, 6.4], [-4.9, 3], [4.9, 3], [0, 2.3]],
  zona32: [[0, 7.3], [-4.3, 6], [4.3, 6], [-2.7, 2.7], [2.7, 2.7]],
  zona131: [[0, 7.7], [-4.8, 4.9], [4.8, 4.9], [0, 4.7], [0, 1.9]],
};
/** Dónde quiere estar cada defensor: entre su par y el aro (más cerca si lleva el balón) o en su sitio de la zona */
export function guards(at: Spot[], ball: number | null, ballAt: Spot, scheme: Scheme = 'individual', pairs: number[] = [0, 1, 2, 3, 4]): Spot[] {
  const rim: Spot = [0, 1.575];
  if (scheme !== 'individual') return ZONES[scheme].map(z => along(z, ballAt, Math.min(2.1, dist(z, ballAt) * 0.3)));
  return pairs.map(m => {
    const s = at[m], gap = dist(s, rim), on = ball === m;
    const g = along(s, rim, Math.min(gap, on ? 1.3 : Math.min(3, 1.1 + gap * 0.22)));
    return on ? g : along(g, ballAt, Math.min(0.7, dist(g, ballAt)));
  });
}

export type Coverage = 'drop' | 'hedge' | 'switch' | 'blitz';
/** Cómo se defiende: base, bloqueo directo y a quién sigue cada defensor */
export interface Guarding { scheme: Scheme; coverage: Coverage; pairs?: number[] }

/** Dónde tiene que ir cada defensor en el momento `t` de la jugada y a quién ha dejado clavado un bloqueo */
export function defend(fr: Frame[], acts: BoardAction[][], t: number, g: Guarding): { goals: Spot[]; caught: Set<number> } {
  const last = fr.length - 1, k = Math.min(last, Math.floor(t)), u = k < last ? t - k : 1;
  const q = k < last ? between(fr[k], fr[k + 1], u) : { at: fr[last].at, ball: fr[last].at[fr[last].ball], holder: fr[last].ball as number | null };
  let pairs = [...(g.pairs ?? [0, 1, 2, 3, 4])];
  const caught = new Set<number>();
  if (g.scheme !== 'individual') return { goals: guards(q.at, q.holder, q.ball, g.scheme), caught };
  const pick = (i: number) => acts[i]?.find((a): a is Extract<BoardAction, { k: 'salida' }> => a.k === 'salida' && a.ball);
  const swap = (a: number, b: number) => { pairs = pairs.map(m => (m === a ? b : m === b ? a : m)); };
  // Cambiando en los bloqueos, los pares nuevos ya se quedan
  if (g.coverage === 'switch') for (let i = 0; i <= k && i < last; i++) { const s = pick(i); if (s && (i < k || u > 0.25)) swap(s.who, s.by); }
  const goals = guards(q.at, q.holder, q.ball, 'individual', pairs);
  if (k < last) for (const a of acts[k]) if (a.k === 'salida' && !(a.ball && g.coverage === 'switch')) caught.add(pairs.indexOf(a.who));
  const s = k < last ? pick(k) : undefined, before = k > 0 ? pick(k - 1) : undefined, rim: Spot = [0, 1.575];
  const big = (x: { by: number }) => pairs.indexOf(x.by);
  if (s && g.coverage === 'drop') goals[big(s)] = along(rim, q.ball, Math.min(3.6, dist(rim, q.ball) * 0.45));
  if (s && g.coverage === 'hedge' && u < 0.55) goals[big(s)] = along(q.ball, fr[k + 1].at[s.who], 1.25);
  if (g.coverage === 'blitz') { const x = s ?? (before && q.holder === before.who ? before : undefined); if (x) goals[big(x)] = along(q.ball, s ? fr[k + 1].at[x.who] : rim, 1.15); }
  return { goals, caught };
}

export interface CourtScene { at: Spot[]; ball: { at: Spot; holder: number | null; lift: number }; stroke: number; scored: boolean }
/** Lo que se ve en la pista: el paso elegido o, en marcha, el momento `t` (después del último paso, el tiro) */
export function sceneAt(frames: Frame[], t: number | null, step: number): CourtScene {
  const n = frames.length - 1;
  if (t === null) return { at: frames[step].at, ball: { at: frames[step].at[frames[step].ball], holder: frames[step].ball, lift: 0 }, stroke: step, scored: false };
  const k = Math.floor(t);
  if (k < n) { const q = between(frames[k], frames[k + 1], t - k); return { at: q.at, ball: { at: q.ball, holder: q.holder, lift: q.lift }, stroke: k + 1, scored: false }; }
  const f = Math.min(1, (t - n) / 0.55), from = frames[n].at[frames[n].ball];
  return { at: frames[n].at, ball: f <= 0 ? { at: from, holder: frames[n].ball, lift: 0 } : { at: [from[0] * (1 - f), from[1] + (1.575 - from[1]) * f], holder: null, lift: Math.sin(Math.PI * f) * 1.3 }, stroke: 0, scored: f >= 1 };
}
