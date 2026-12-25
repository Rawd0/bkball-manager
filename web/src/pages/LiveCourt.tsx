import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { BoardPlay } from '../../../src/engine/board';
import { CourtScene, type CourtEvent, type CourtTeam, type Lineups } from './court/scene';

export type { CourtEvent, CourtTeam, Lineups } from './court/scene';
export { buildUp, colorsClash } from './court/scene';

export interface CourtHandle {
  /** Anima una jugada: devuelve lo que dura y cuándo se sabe el resultado (ms) */
  play(e: CourtEvent, lineups: Lineups, scale: number): { ms: number; reveal: number };
  /** Coloca una jugada ya resuelta, sin animación */
  show(e: CourtEvent | null, lineups: Lineups): void;
}

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Texto para lectores de pantalla y pie de la pista */
export const eventCaption = (e: CourtEvent | null | undefined) => e?.text ?? 'Los equipos están listos para el salto inicial.';

/** Pista en 2D: los diez jugadores con su dorsal, el balón y la jugada */
export const LiveCourt = forwardRef<CourtHandle, { home: CourtTeam; away: CourtTeam; lineups: Lineups; caption?: string; drawn?: Record<string, BoardPlay> }>(function LiveCourt({ home, away, lineups, caption, drawn }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<CourtScene | null>(null);
  const raf = useRef(0);
  const size = useRef({ w: 0, h: 0, dpr: 1, zoom: 1 });
  if (!scene.current) {
    scene.current = new CourtScene(home, away);
    scene.current.setLineups(lineups, 0, false);
    scene.current.tipoff(0);
  }
  scene.current.setTeams(home, away);
  scene.current.setDrawn(drawn ?? {});

  const loop = useRef(() => {});
  loop.current = () => {
    cancelAnimationFrame(raf.current);
    const frame = (t: number) => {
      const c = canvas.current, s = scene.current;
      if (!c || !s) return;
      const { w, h, dpr, zoom } = size.current;
      if (w > 0) s.draw(c.getContext('2d')!, w, h, dpr, t, zoom);
      if (s.busy(t)) raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  };

  useEffect(() => {
    const c = canvas.current!;
    scene.current!.setFont(getComputedStyle(document.documentElement).getPropertyValue('--cond').trim() || 'sans-serif');
    const fit = () => {
      const box = c.parentElement!.getBoundingClientRect();
      const w = Math.round(box.width);
      if (!w) return;
      // En pantallas estrechas la cámara se acerca y sigue el balón
      const zoom = w < 600 ? 1.62 : 1;
      const h = Math.round(zoom > 1 ? w * 0.86 : w * (18.4 / 30.4));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (size.current.w === w && size.current.dpr === dpr) return;
      size.current = { w, h, dpr, zoom };
      c.width = w * dpr; c.height = h * dpr;
      c.style.height = h + 'px';
      loop.current();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c.parentElement!);
    // La fuente puede llegar después del primer dibujo
    document.fonts?.ready.then(() => loop.current());
    return () => { ro.disconnect(); cancelAnimationFrame(raf.current); };
  }, []);

  useImperativeHandle(ref, () => ({
    play(e, next, scale) {
      const s = scene.current!, now = performance.now();
      if (reduced()) { s.setLineups(next, now, false); s.snap(e, now); loop.current(); return { ms: Math.max(500, 1500 * scale), reveal: 0 }; }
      s.setLineups(next, now, true);
      const ms = s.play(e, now, scale);
      loop.current();
      return { ms, reveal: s.reveal };
    },
    show(e, next) {
      const s = scene.current!, now = performance.now();
      s.setLineups(next, now, false);
      if (e) s.snap(e, now); else s.tipoff(now);
      loop.current();
    },
  }), []);

  return (
    <div className="court2d">
      <canvas ref={canvas} role="img" aria-label={`Pista del partido ${home.short}–${away.short}. ${caption ?? ''}`} />
    </div>
  );
});
