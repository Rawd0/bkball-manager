// Gráficos de las cuentas del club: caja mes a mes con su previsión, ingresos y gastos por mes, y curva de precios.
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { money } from '../api';
import { useWidth } from './MatchCharts';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const LONG = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const monthLabel = (ym: string, long = false) => (long ? LONG : MONTHS)[Number(ym.slice(5, 7)) - 1] ?? ym;

const tick = (v: number, top: number) => (top >= 1e6 ? `${(v / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M€` : `${Math.round(v / 1000).toLocaleString('es-ES')} mil`);
function niceTicks(lo: number, hi: number, n = 4): number[] {
  const span = Math.max(1, hi - lo), raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= raw) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999; v += step) out.push(Math.round(v));
  return out;
}

export interface MonthPoint { ym: string; income: number; expense: number; end: number }

function useCursor(n: number) {
  const [at, setAt] = useState<number | null>(null);
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setAt(i => Math.max(0, Math.min(n - 1, (i ?? n - 1) + (e.key === 'ArrowLeft' ? -1 : 1))));
  };
  return { at, setAt, keys };
}

/** Dinero en caja al cierre de cada mes: línea continua lo ya pasado, discontinua lo previsto */
export function CashChart({ past, next }: { past: MonthPoint[]; next: MonthPoint[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const now = past.at(-1);
  const ahead = next.filter(p => !now || p.ym >= now.ym);
  // El mes en curso aparece dos veces: como está hoy y como acabará
  const pts = [...past.map(p => ({ ...p, kind: 'real' as const })), ...ahead.map(p => ({ ...p, kind: 'plan' as const }))];
  const { at, setAt, keys } = useCursor(pts.length);
  const H = 230, L = 58, R = 16, T = 14, B = 26;
  const lo = Math.min(0, ...pts.map(p => p.end)), hi = Math.max(...pts.map(p => p.end), 1);
  const ticks = niceTicks(lo, hi);
  const y0 = ticks[0], y1 = ticks.at(-1)!;
  const X = (i: number) => L + (pts.length < 2 ? 0 : (i / (pts.length - 1)) * Math.max(1, w - L - R));
  const Y = (v: number) => T + ((y1 - v) / Math.max(1, y1 - y0)) * (H - T - B);
  const cut = past.length - 1;
  const path = (from: number, to: number) => pts.slice(from, to + 1).map((p, i) => `${i ? 'L' : 'M'}${X(from + i).toFixed(1)} ${Y(p.end).toFixed(1)}`).join('');
  const cur = at != null ? pts[at] : null;
  const last = pts.at(-1);
  const every = Math.max(1, Math.ceil(pts.length / Math.max(1, Math.floor((w - L) / 46))));
  const say = (p: typeof pts[number]) => `${monthLabel(p.ym, true)}: ${money(p.end)}${p.kind === 'plan' ? ' (previsto)' : ''}`;
  return (
    <div className="fc" ref={ref}>
      <div className="fc-head">
        <span className="fc-key"><i className="solid" />En caja</span><span className="fc-key"><i className="dash" />Previsión</span>
        <span className="fc-read" aria-live="polite">{cur ? say(cur) : last ? say(last) : ''}</span>
      </div>
      {w > 0 && pts.length > 0 && (
        <svg width={w} height={H} role="img" tabIndex={0} aria-label={`Caja del club por meses. ${now ? `Ahora ${money(now.end)}. ` : ''}${last ? `Previsión para ${monthLabel(last.ym, true).toLowerCase()}: ${money(last.end)}.` : ''}`}
          onKeyDown={keys} onPointerLeave={() => setAt(null)}
          onPointerMove={(e: PointerEvent<SVGSVGElement>) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setAt(Math.max(0, Math.min(pts.length - 1, Math.round(((x - L) / Math.max(1, w - L - R)) * (pts.length - 1))))); }}>
          {ticks.map(v => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className={v === 0 && lo < 0 ? 'fc-zero' : 'fc-grid'} /><text x={L - 8} y={Y(v) + 4} textAnchor="end">{tick(v, y1)}</text></g>)}
          {pts.map((p, i) => (i % every === 0 || i === cut) && <text key={i} x={X(i)} y={H - 7} textAnchor="middle" className={i === cut ? 'now' : undefined}>{i === cut ? 'hoy' : monthLabel(p.ym)}</text>)}
          {past.length > 1 && <path d={`${path(0, cut)}V${Y(Math.max(y0, 0))}H${X(0)}Z`} className="fc-wash" />}
          {past.length > 1 && <path d={path(0, cut)} className="fc-line" />}
          {pts.length > past.length && <path d={path(Math.max(0, cut), pts.length - 1)} className="fc-line fc-dash" />}
          {cut >= 0 && <circle cx={X(cut)} cy={Y(pts[cut].end)} r={4.5} className="fc-dot" />}
          {cur && <g><line x1={X(at!)} x2={X(at!)} y1={T} y2={H - B} className="fc-cross" /><circle cx={X(at!)} cy={Y(cur.end)} r={5} className="fc-dot" /></g>}
        </svg>
      )}
    </div>
  );
}

/** Ingresos y gastos de cada mes, con lo previsto más claro */
export function MonthBars({ past, next }: { past: MonthPoint[]; next: MonthPoint[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const now = past.at(-1)?.ym;
  // El mes en curso junta lo que ya ha pasado y lo que falta
  const pts = [
    ...past.map(p => { const more = next.find(n => n.ym === p.ym); return { ym: p.ym, income: p.income, expense: -p.expense, pi: more ? more.income : 0, pe: more ? -more.expense : 0 }; }),
    ...next.filter(n => !now || n.ym > now).map(n => ({ ym: n.ym, income: 0, expense: 0, pi: n.income, pe: -n.expense })),
  ];
  const { at, setAt, keys } = useCursor(pts.length);
  const H = 230, L = 58, R = 6, T = 12, B = 26;
  const hi = Math.max(1, ...pts.map(p => Math.max(p.income + p.pi, p.expense + p.pe)));
  const ticks = niceTicks(0, hi), y1 = ticks.at(-1)!;
  const band = Math.max(1, (w - L - R) / Math.max(1, pts.length)), bw = Math.max(4, Math.min(22, band * 0.34));
  const Y = (v: number) => T + ((y1 - v) / y1) * (H - T - B);
  const cur = at != null ? pts[at] : null;
  const every = Math.max(1, Math.ceil(34 / band));
  const bar = (x: number, from: number, to: number, cls: string) => {
    const top = Y(to), h = Y(from) - top;
    if (h < 0.5) return null;
    const r = Math.min(4, h, bw / 2);
    return <path className={cls} d={`M${x} ${top + h}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + bw - r}Q${x + bw} ${top} ${x + bw} ${top + r}V${top + h}Z`} />;
  };
  const say = (p: typeof pts[number]) => { const i = p.income + p.pi, e = p.expense + p.pe; return `${monthLabel(p.ym, true)}: entran ${money(i)}, salen ${money(e)}, ${i - e >= 0 ? 'quedan' : 'faltan'} ${money(Math.abs(i - e))}${p.pi + p.pe > 0 ? ' (con lo previsto)' : ''}`; };
  return (
    <div className="fc" ref={ref}>
      <div className="fc-head">
        <span className="fc-key"><i className="sq in" />Ingresos</span><span className="fc-key"><i className="sq out" />Gastos</span><span className="fc-key"><i className="sq plan" />Previsto</span>
        <span className="fc-read" aria-live="polite">{cur ? say(cur) : ''}</span>
      </div>
      {w > 0 && (
        <svg width={w} height={H} role="img" tabIndex={0} aria-label="Ingresos y gastos del club por meses" onKeyDown={keys} onPointerLeave={() => setAt(null)}
          onPointerMove={(e: PointerEvent<SVGSVGElement>) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; const i = Math.floor((x - L) / band); setAt(i >= 0 && i < pts.length ? i : null); }}>
          {ticks.map(v => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className="fc-grid" /><text x={L - 8} y={Y(v) + 4} textAnchor="end">{tick(v, y1)}</text></g>)}
          {pts.map((p, i) => {
            const x = L + band * i + band / 2;
            return (
              <g key={p.ym}>
                {at === i && <rect x={L + band * i} y={T} width={band} height={H - T - B} className="fc-hover" />}
                {bar(x - bw - 1, 0, p.income + p.pi, 'fc-in plan')}{bar(x - bw - 1, 0, p.income, 'fc-in')}
                {bar(x + 1, 0, p.expense + p.pe, 'fc-out plan')}{bar(x + 1, 0, p.expense, 'fc-out')}
                {i % every === 0 && <text x={x} y={H - 7} textAnchor="middle">{monthLabel(p.ym)}</text>}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export interface PricePoint { price: number; people: number; revenue: number }
/** Valor de la curva en un precio cualquiera */
export function atPrice(points: PricePoint[], price: number): PricePoint {
  if (price <= points[0].price) return { ...points[0], price };
  const i = points.findIndex(p => p.price >= price);
  if (i < 0) return { ...points.at(-1)!, price };
  const a = points[i - 1] ?? points[i], b = points[i], k = b.price === a.price ? 0 : (price - a.price) / (b.price - a.price);
  return { price, people: Math.round(a.people + (b.people - a.people) * k), revenue: Math.round(a.revenue + (b.revenue - a.revenue) * k) };
}

/** Ingreso según el precio, con el precio elegido y el habitual */
export function PriceCurve({ points, price, reference, label }: { points: PricePoint[]; price: number; reference: number; label: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const H = 132, L = 8, R = 8, T = 22, B = 22;
  const x0 = points[0].price, x1 = points.at(-1)!.price, hi = Math.max(...points.map(p => p.revenue), 1);
  const X = (v: number) => L + ((Math.max(x0, Math.min(x1, v)) - x0) / Math.max(1, x1 - x0)) * Math.max(1, w - L - R);
  const Y = (v: number) => T + (1 - v / hi) * (H - T - B);
  const cur = atPrice(points, price), best = points.reduce((a, b) => (b.revenue > a.revenue ? b : a));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.price).toFixed(1)} ${Y(p.revenue).toFixed(1)}`).join('');
  const left = X(reference) < w * 0.5;
  return (
    <div className="fc" ref={ref}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={`${label}: a ${price} € entran ${money(cur.revenue)}; lo que más ingresa son ${best.price} €, ${money(best.revenue)}.`}>
          <line x1={L} x2={w - R} y1={H - B} y2={H - B} className="fc-grid" />
          <line x1={X(reference)} x2={X(reference)} y1={T - 4} y2={H - B} className="fc-ref" />
          <text x={X(reference) + (left ? 5 : -5)} y={T - 8} textAnchor={left ? 'start' : 'end'}>Habitual {reference} €</text>
          <path d={`${line}V${H - B}H${X(x0)}Z`} className="fc-wash" />
          <path d={line} className="fc-line" />
          <line x1={X(price)} x2={X(price)} y1={Y(cur.revenue)} y2={H - B} className="fc-cross" />
          <circle cx={X(price)} cy={Y(cur.revenue)} r={5.5} className="fc-dot" />
          <text x={L} y={H - 6}>{x0} €</text><text x={w - R} y={H - 6} textAnchor="end">{x1} €</text>
        </svg>
      )}
    </div>
  );
}
