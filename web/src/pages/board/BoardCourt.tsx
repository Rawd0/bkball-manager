import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { areaName, clubSafe, dist, LIMIT, type BoardPlay, type Spot } from './model';
import { strokesOf, VIEW, type Stroke } from './shapes';

export interface Chip { id: string; name: string; dorsal: number }

interface Props {
  /** Dónde se dibuja a cada uno ahora mismo */
  at: Spot[];
  /** Balón: dónde está, quién lo tiene (null = en el aire) y altura 0–1 */
  ball: { at: Spot; holder: number | null; lift: number };
  five: (Chip | undefined)[];
  color: string;
  /** Trazos del paso que se ve */
  strokes: Stroke[];
  /** De dónde viene cada uno en este paso (sombra) */
  ghosts?: (Spot | null)[];
  /** Defensores: con `defenders`, fichas cuadradas con su dorsal; si no, cruces */
  defense?: Spot[] | null;
  defenders?: { chips: (Chip | undefined)[]; color: string };
  /** Fichas blancas con el borde de su color, cuando los dos equipos visten casi igual */
  light?: boolean;
  selected?: number | null;
  /** Aro iluminado al terminar la jugada */
  scored?: boolean;
  label: string;
  /** Sin esto, la pizarra solo se mira */
  edit?: {
    onSelect(slot: number): void;
    onDrag(slot: number, to: Spot): void;
    onDrop(slot: number, to: Spot): void;
    onNudge(slot: number, to: Spot): void;
    onPass(slot: number): void;
  };
}

/** Media pista con las fichas del quinteto. Se arrastra con el dedo o el ratón y se maneja entera con el teclado */
export function BoardCourt({ at, ball, five, color, strokes, ghosts, defense, defenders, light, selected, scored, label, edit }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  // Metros que ocupa un píxel: fichas y letras se ven del mismo tamaño en cualquier pantalla
  const [u, setU] = useState(0.028);
  useEffect(() => {
    const el = svg.current!;
    const fit = () => { const w = el.getBoundingClientRect().width; if (w) setU(VIEW.w / w); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Con el dedo encima de una ficha se arrastra la ficha, no la página: `touch-action` no vale para los elementos de un SVG
  const editing = !!edit;
  useEffect(() => {
    if (!editing) return;
    const el = svg.current!, hold = (e: TouchEvent) => { if ((e.target as Element).closest('.bd-chip, .bd-ball')) e.preventDefault(); };
    el.addEventListener('touchstart', hold, { passive: false });
    return () => el.removeEventListener('touchstart', hold);
  }, [editing]);
  const drag = useRef<{ slot: number; ball: boolean; dx: number; dy: number; x0: number; y0: number; moved: boolean } | null>(null);
  const [loose, setLoose] = useState<Spot | null>(null);
  const R = Math.max(0.5, 15 * u), fs = 12.5 * u;
  const { fill, ink, edge } = light ? { fill: '#ffffff', ink: '#1c2633', edge: color } : clubSafe(color), foe = defenders && clubSafe(defenders.color);

  const point = (e: PointerEvent): Spot => {
    const b = svg.current!.getBoundingClientRect();
    return [VIEW.x + ((e.clientX - b.left) / b.width) * VIEW.w, VIEW.y + ((e.clientY - b.top) / b.height) * VIEW.h];
  };
  const keep = ([x, y]: Spot): Spot => [Math.max(-LIMIT.x, Math.min(LIMIT.x, x)), Math.max(LIMIT.y0, Math.min(LIMIT.y1, y))];
  const down = (slot: number, isBall: boolean) => (e: PointerEvent) => {
    if (!edit || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const p = point(e), s = isBall ? ball.at : at[slot];
    drag.current = { slot, ball: isBall, dx: s[0] - p[0], dy: s[1] - p[1], x0: e.clientX, y0: e.clientY, moved: false };
    // La captura va en la pista: la ficha elegida cambia de sitio en el documento y la perdería
    svg.current!.setPointerCapture(e.pointerId);
    e.stopPropagation();
    if (!isBall) edit.onSelect(slot);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !edit) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
    d.moved = true;
    const p = point(e), to = keep([p[0] + d.dx, p[1] + d.dy]);
    if (d.ball) setLoose(to); else edit.onDrag(d.slot, to);
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !edit) return;
    const p = point(e), to = keep([p[0] + d.dx, p[1] + d.dy]);
    if (d.ball) {
      setLoose(null);
      const near = at.map((s, i) => ({ i, d: dist(s, to) })).sort((a, b) => a.d - b.d)[0];
      if (d.moved && near.d < 1.7) edit.onPass(near.i);
    } else if (d.moved) edit.onDrop(d.slot, to);
  };
  const cancel = () => { const d = drag.current; drag.current = null; setLoose(null); if (d?.moved && !d.ball && edit) edit.onDrop(d.slot, at[d.slot]); };
  const key = (slot: number) => (e: KeyboardEvent) => {
    if (!edit) return;
    const m = e.shiftKey ? 1 : 0.25, v: Record<string, Spot> = { ArrowLeft: [-m, 0], ArrowRight: [m, 0], ArrowUp: [0, -m], ArrowDown: [0, m] };
    if (v[e.key]) { e.preventDefault(); edit.onSelect(slot); edit.onNudge(slot, keep([at[slot][0] + v[e.key][0], at[slot][1] + v[e.key][1]])); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (selected === slot && ball.holder !== slot) edit.onPass(slot); else edit.onSelect(slot); }
  };

  const bs = loose ?? (ball.holder !== null ? [ball.at[0] + R * 0.86, ball.at[1] + R * 0.72] as Spot : ball.at);
  const br = Math.max(0.24, 7.5 * u) * (1 + ball.lift * 0.35);
  const labels = placeLabels(at, five, strokes, R, fs, u, defense);
  const order = at.map((_, i) => i).sort((a, b) => Number(a === selected) - Number(b === selected));
  return (
    <svg ref={svg} className={'bd-court' + (edit ? ' editable' : '')} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} role="group" aria-label={label}
      onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
      <CourtLines />
      {scored && <circle className="bd-score" cx="0" cy="1.575" r="0.7" />}
      {ghosts?.map((g, i) => g && <circle key={'g' + i} className="bd-ghost" cx={g[0]} cy={g[1]} r={R * 0.42} />)}
      {strokes.map(s => <Mark key={s.key} s={s} />)}
      {foe && defense?.map((s, i) => (
        <g key={'d' + i} className="bd-foe" transform={`translate(${s[0]} ${s[1]})`} aria-hidden="true">
          <rect x={-R * 0.8} y={-R * 0.8} width={R * 1.6} height={R * 1.6} rx={R * 0.32} fill={foe.fill} stroke={foe.edge} strokeWidth={2 * u} />
          <text fontSize={R} fill={foe.ink} dy="0.35em">{defenders!.chips[i]?.dorsal ?? '–'}</text>
        </g>
      ))}
      {!foe && defense?.map((s, i) => <path key={'d' + i} className="bd-x" d={`M${s[0] - R * 0.46} ${s[1] - R * 0.46}l${R * 0.92} ${R * 0.92}m0 ${-R * 0.92}l${-R * 0.92} ${R * 0.92}`} />)}
      {order.map(i => {
        const p = five[i], s = at[i], l = labels[i];
        return (
          <g key={i} className={'bd-chip' + (selected === i ? ' on' : '')} transform={`translate(${s[0]} ${s[1]})`}
            {...(edit ? { tabIndex: 0, role: 'button', 'aria-pressed': selected === i, onPointerDown: down(i, false), onKeyDown: key(i),
              'aria-label': `${p?.name ?? 'Vacante'}${ball.holder === i ? ', con el balón' : ''}, en ${areaName(s)}. Flechas para moverlo; Intro para darle el balón.` } : { 'aria-hidden': true })}>
            <circle className="bd-hit" r={Math.max(R, 23 * u)} />
            <circle className="bd-body" r={R} fill={fill} stroke={edge} strokeWidth={(light ? 3 : 2.2) * u} />
            <text className="bd-num" fontSize={R * 1.15} fill={ink} dy="0.35em">{p?.dorsal ?? '–'}</text>
            <text className="bd-lab" fontSize={fs} strokeWidth={3.4 * u} x={l.x} y={l.y} style={{ textAnchor: l.anchor }}>{p?.name ?? 'Vacante'}</text>
          </g>
        );
      })}
      <g className="bd-ball" transform={`translate(${bs[0]} ${bs[1]})`} onPointerDown={ball.holder !== null ? down(ball.holder, true) : undefined} aria-hidden="true">
        {edit && <circle className="bd-hit" r={Math.max(br, 13 * u)} />}
        <circle r={br} strokeWidth={1.3 * u} />
        <path d={`M${-br} 0H${br}M0 ${-br}V${br}`} strokeWidth={1 * u} />
      </g>
    </svg>
  );
}

type Label = { x: number; y: number; anchor: 'start' | 'middle' | 'end' };
/** Nombre de cada ficha en el lado más despejado: debajo si se puede; si no, arriba o a un lado */
function placeLabels(at: Spot[], five: (Chip | undefined)[], strokes: Stroke[], R: number, fs: number, u: number, defense?: Spot[] | null): Label[] {
  type Box = [number, number, number, number];
  const discs = at.map((s): Box => [s[0] - R, s[1] - R, s[0] + R, s[1] + R]);
  const marks = strokes.map(s => s.box), foes = (defense ?? []).map((s): Box => [s[0] - R * 0.5, s[1] - R * 0.5, s[0] + R * 0.5, s[1] + R * 0.5]);
  const done: Box[] = [];
  const over = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return at.map((s, i) => {
    const w = (five[i]?.name ?? 'Vacante').length * fs * 0.55, gap = 3 * u;
    const options: { l: Label; box: Box; cost: number }[] = [
      { l: { x: 0, y: R + fs, anchor: 'middle' }, box: [s[0] - w / 2, s[1] + R, s[0] + w / 2, s[1] + R + fs * 1.2], cost: 0 },
      { l: { x: 0, y: -R - 4.5 * u, anchor: 'middle' }, box: [s[0] - w / 2, s[1] - R - fs * 1.2, s[0] + w / 2, s[1] - R], cost: 0.02 },
      { l: { x: R + gap, y: fs * 0.35, anchor: 'start' }, box: [s[0] + R + gap, s[1] - fs * 0.6, s[0] + R + gap + w, s[1] + fs * 0.6], cost: 0.05 },
      { l: { x: -R - gap, y: fs * 0.35, anchor: 'end' }, box: [s[0] - R - gap - w, s[1] - fs * 0.6, s[0] - R - gap, s[1] + fs * 0.6], cost: 0.05 },
    ];
    for (const o of options) {
      for (const [j, d] of discs.entries()) if (j !== i) o.cost += over(o.box, d) * 3;
      for (const d of done) o.cost += over(o.box, d) * 4;
      for (const m of marks) o.cost += over(o.box, m);
      for (const f of foes) o.cost += over(o.box, f) * 1.5;
      o.cost += (Math.max(0, VIEW.x - o.box[0]) + Math.max(0, o.box[2] - VIEW.x - VIEW.w)) * 5;
    }
    const best = options.sort((a, b) => a.cost - b.cost)[0];
    done.push(best.box);
    return best.l;
  });
}

function Mark({ s }: { s: Stroke }) {
  return <g className={'bd-mark ' + s.kind}><path className="l" d={s.path} /><path className="h" d={s.tip} /></g>;
}

/** Líneas FIBA de media pista, con el aro arriba */
function CourtLines() {
  return (
    <g className="bd-lines" aria-hidden="true">
      <rect className="bd-key" x="-2.45" y="0" width="4.9" height="5.8" />
      <path d="M-7.5 11.7V0H7.5V11.7M-2.45 0V5.8H2.45V0M-1.8 5.8a1.8 1.8 0 0 0 3.6 0M-6.6 0V2.99A6.75 6.75 0 0 0 6.6 2.99V0M-1.25 1.2v.375a1.25 1.25 0 0 0 2.5 0V1.2" />
      <path className="dash" d="M-1.8 5.8a1.8 1.8 0 0 1 3.6 0" />
      <path className="rim" d="M-.9 1.2H.9M0 1.35a.225.225 0 1 1 0 .45a.225.225 0 0 1 0-.45" />
    </g>
  );
}

/** Jugada en miniatura: todos los pasos a la vez y un punto donde se tira */
export function PlayThumb({ play, spot }: { play: Pick<BoardPlay, 'start' | 'ball' | 'steps'>; spot: Spot }) {
  return (
    <svg className="bd-thumb" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} 11.6`} aria-hidden="true">
      <CourtLines />
      {play.steps.flatMap((_, i) => strokesOf(play, i + 1, 0.3).map(s => <Mark key={i + s.key} s={s} />))}
      {play.start.map((s, i) => <circle key={i} className={'bd-dot' + (i === play.ball ? ' ball' : '')} cx={s[0]} cy={s[1]} r="0.42" />)}
      <circle className="bd-end-dot" cx={spot[0]} cy={spot[1]} r="0.5" />
    </svg>
  );
}
