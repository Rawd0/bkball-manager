// Cambios sobre una jugada mientras se dibuja. Todo devuelve una copia: así se puede deshacer.
import { dist, framesOf, isThree, LIMIT, MAX_STEPS, RIM, rimDist, type BoardPlay, type BoardStep, type Spot } from '../../../../src/engine/board';
import { clubVars } from '../../api';

export * from '../../../../src/engine/board';

const round = (s: Spot): Spot => [Math.round(s[0] * 100) / 100, Math.round(s[1] * 100) / 100];
const same = (p: BoardPlay, patch: Partial<BoardPlay>): BoardPlay => tidy({ ...p, ...patch });

/** Quita los pases a quien ya tiene el balón (quedan al cambiar un paso anterior) */
function tidy(p: BoardPlay): BoardPlay {
  let has = p.ball;
  return { ...p, steps: p.steps.map(s => {
    if (s.pass == null || s.pass === has) return { to: s.to };
    has = s.pass;
    return s;
  }) };
}

/** Mueve a uno en la salida (0) o en un paso. Si vuelve a donde estaba, deja de moverse */
export function moveTo(p: BoardPlay, step: number, slot: number, to: Spot): BoardPlay {
  if (step === 0) return same(p, { start: p.start.map((s, i) => (i === slot ? round(to) : s)) });
  const from = framesOf(p)[step - 1].at[slot];
  return same(p, { steps: p.steps.map((s, i): BoardStep => (i === step - 1 ? { ...s, to: s.to.map((t, j) => (j === slot ? (dist(from, to) < 0.4 ? null : round(to)) : t)) } : s)) });
}
export const stay = (p: BoardPlay, step: number, slot: number): BoardPlay => moveTo(p, step, slot, framesOf(p)[Math.max(0, step - 1)].at[slot]);

/** Quién tiene el balón al terminar el paso (en la salida, quién empieza con él) */
export function giveBall(p: BoardPlay, step: number, slot: number): BoardPlay {
  if (step === 0) return same(p, { ball: slot });
  return same(p, { steps: p.steps.map((s, i) => (i === step - 1 ? { ...s, pass: slot } : s)) });
}
export const addStep = (p: BoardPlay): BoardPlay => (p.steps.length >= MAX_STEPS ? p : { ...p, steps: [...p.steps, { to: [null, null, null, null, null] }] });
export const removeStep = (p: BoardPlay, step: number): BoardPlay => same(p, { steps: p.steps.filter((_, i) => i !== step - 1) });

/**
 * Al soltar una ficha: detrás de la línea de tres si se queda pisándola (es el peor sitio para tirar) y al lado de un
 * compañero, no encima, si se le va a bloquear.
 */
export function settleSpot(p: BoardPlay, step: number, slot: number, to: Spot): Spot {
  let s: Spot = [...to];
  if (s[1] <= 2.99) { if (Math.abs(s[0]) > 6.05 && Math.abs(s[0]) < 6.95) s[0] = Math.sign(s[0]) * 6.95; }
  else { const d = rimDist(s); if (d > 6.2 && d < 7.05) s = [RIM[0] + ((s[0] - RIM[0]) / d) * 7.05, RIM[1] + ((s[1] - RIM[1]) / d) * 7.05]; }
  const at = framesOf(moveTo(p, step, slot, s))[step].at;
  for (let i = 0; i < 5; i++) {
    if (i === slot) continue;
    const d = dist(at[i], s);
    if (d < 1.12) { const dx = s[0] - at[i][0] || 0.4, dy = s[1] - at[i][1] || 0.6, l = Math.hypot(dx, dy); s = [at[i][0] + (dx / l) * 1.15, at[i][1] + (dy / l) * 1.15]; }
  }
  return [Math.max(-LIMIT.x, Math.min(LIMIT.x, s[0])), Math.max(LIMIT.y0, Math.min(LIMIT.y1, s[1]))];
}
export const beyond = isThree;

/** Color de la ficha: el del club, con un borde que la separe del fondo claro si el color también lo es */
export function clubSafe(color: string): { fill: string; ink: string; edge: string } {
  const ink = clubVars(color)['--club-ink'];
  return { fill: color, ink, edge: ink === '#ffffff' ? '#ffffff' : '#17202b' };
}
