import { useEffect, useRef, useState } from 'react';
import { actionsOf, framesOf, stepSeconds, type BoardPlay, type Spot } from './model';
import { defend, type Guarding } from './shapes';

export const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export interface Moment { t: number; defs: Spot[] | null }

/**
 * Pone en marcha una jugada: `t` va de 0 al número de pasos, y un punto más para el tiro. Con movimiento reducido pasa de un
 * paso a otro sin animación. Los defensores a los que bloquean llegan tarde: así se ve de dónde sale la ventaja.
 */
export function usePlayback(play: BoardPlay | undefined, playing: boolean, guard: Guarding | null, onEnd: () => void): Moment | null {
  const [now, setNow] = useState<Moment | null>(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  const how = useRef(guard);
  how.current = guard;
  const on = !!guard;
  useEffect(() => {
    if (!playing || !play) { setNow(null); return; }
    const fr = framesOf(play), acts = actionsOf(play), last = fr.length - 1;
    if (reduced()) {
      let k = 0;
      const show = () => setNow({ t: k, defs: how.current ? defend(fr, acts, Math.min(k, last), how.current).goals : null });
      show();
      const id = window.setInterval(() => { k++; if (k > last + 1) end.current(); else show(); }, 1300);
      return () => window.clearInterval(id);
    }
    const secs = fr.slice(1).map((f, i) => stepSeconds(fr[i], f) * 0.82);
    let raf = 0, prev = performance.now(), t = 0;
    let defs = how.current ? defend(fr, acts, 0, how.current).goals : null;
    const frame = (time: number) => {
      const dt = Math.min(0.05, (time - prev) / 1000), k = Math.min(last, Math.floor(t));
      prev = time;
      t += dt / (k < last ? secs[k] : 1.25);
      if (t >= last + 1) { end.current(); return; }
      if (how.current) {
        const d = defend(fr, acts, t, how.current);
        defs = (defs ?? d.goals).map((s, i) => { const f = 1 - Math.exp(-dt * (d.caught.has(i) ? 1.9 : 6.5)); return [s[0] + (d.goals[i][0] - s[0]) * f, s[1] + (d.goals[i][1] - s[1]) * f]; });
      }
      setNow({ t, defs: how.current ? defs : null });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  // Mientras se ve no se edita: la jugada no cambia
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, play?.id, on]);
  return now;
}
