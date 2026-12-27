// Gráficos de un partido, iguales en el directo y en la ficha: evolución del marcador, probabilidad de victoria,
// carta de tiro y datos de equipo. Todo en SVG, sin dependencias.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { paintPoints, spreadShots, zoneOf } from '../../../src/engine/shotChart';
import './MatchCharts.css';

export interface ChartSide { id: string; name: string; short: string; color: string; players: { id: string; name: string }[] }
/** [segundo, diferencia del local, % de victoria del local, inercia] */
export type Flow = [number, number, number, number][];
export interface Shot { s: 0 | 1; p: string; x: number; y: number; m: 0 | 1; v: 2 | 3; q: number }
export interface Extra { paint: number; fast: number; second: number; offTo: number; bench: number; maxLead: number; bestRun: number }

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.getBoundingClientRect().width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const periodOf = (sec: number) => (sec < 2400 ? Math.floor(sec / 600) + 1 : 5 + Math.floor((sec - 2400) / 300));
const clockAt = (sec: number) => {
  const p = periodOf(sec), end = p <= 4 ? p * 600 : 2400 + (p - 4) * 300, left = Math.max(0, end - sec);
  return `${p <= 4 ? `${p}.º cuarto` : `Prórroga ${p - 4}`}, ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
};

/** Evolución de la diferencia (o de la probabilidad de victoria) durante el partido */
export function FlowChart({ flow, home, away, periods, done = false }: { flow: Flow; home: ChartSide; away: ChartSide; periods: number; done?: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [mode, setMode] = useState<'diff' | 'prob'>('diff');
  const [at, setAt] = useState<number | null>(null);
  const uid = useId();
  const H = 210, L = 34, R = 10, T = 22, B = 24;
  const total = Math.max(4, periods) <= 4 ? 2400 : 2400 + (periods - 4) * 300;
  const value = (f: Flow[number]) => (mode === 'diff' ? f[1] : f[2] - 50);
  const top = mode === 'diff' ? Math.max(8, Math.ceil(Math.max(...flow.map(f => Math.abs(f[1]))) / 5) * 5) : 50;
  const X = (s: number) => L + (s / total) * Math.max(1, w - L - R);
  const Y = (v: number) => T + ((top - v) / (2 * top)) * (H - T - B);
  // Escalones: el marcador no cambia hasta la siguiente canasta
  const line = useMemo(() => {
    if (!w) return '';
    let d = `M${X(flow[0][0])} ${Y(value(flow[0]))}`;
    for (let i = 1; i < flow.length; i++) d += mode === 'diff' ? `H${X(flow[i][0]).toFixed(1)}V${Y(value(flow[i])).toFixed(1)}` : `L${X(flow[i][0]).toFixed(1)} ${Y(value(flow[i])).toFixed(1)}`;
    return d;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, w, mode, top]);
  const last = flow[flow.length - 1];
  const area = `${line}V${Y(0)}H${X(flow[0][0])}Z`;
  const cur = at != null ? flow[at] : null;
  const pick = (x: number) => {
    const s = ((x - L) / Math.max(1, w - L - R)) * total;
    let i = 0;
    while (i < flow.length - 1 && flow[i + 1][0] <= s) i++;
    setAt(i);
  };
  const say = (f: Flow[number]) => (mode === 'diff'
    ? f[1] === 0 ? 'Empate' : `${f[1] > 0 ? home.short : away.short} por ${Math.abs(f[1])}`
    : `${home.short} ${f[2]} %, ${away.short} ${100 - f[2]} %`);
  const step = mode === 'diff' ? (top > 20 ? 10 : 5) : 25;
  const ticks: number[] = [];
  for (let v = -top; v <= top; v += step) ticks.push(v);
  return (
    <div className="mc-flow" ref={ref}>
      <div className="mc-head">
        <div className="tabs" role="group" aria-label="Qué se muestra">
          <button aria-pressed={mode === 'diff'} className={mode === 'diff' ? 'on' : ''} onClick={() => setMode('diff')}>Diferencia</button>
          <button aria-pressed={mode === 'prob'} className={mode === 'prob' ? 'on' : ''} onClick={() => setMode('prob')}>Probabilidad de ganar</button>
        </div>
        <span className="mc-read" aria-live="polite">{cur ? `${clockAt(cur[0])}: ${say(cur)}` : `${done ? 'Final' : 'Ahora'}: ${say(last)}`}</span>
      </div>
      {w > 0 && (
        <svg width={w} height={H} role="img" tabIndex={0} aria-label={`${mode === 'diff' ? 'Diferencia en el marcador' : 'Probabilidad de victoria'} durante el partido. ${done ? 'Al final' : 'Ahora'}: ${say(last)}.`}
          onPointerMove={(e: PointerEvent<SVGSVGElement>) => pick(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setAt(null)}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            setAt(i => Math.max(0, Math.min(flow.length - 1, (i ?? flow.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1))));
          }}>
          <defs>
            <clipPath id={uid + 'u'}><rect x={0} y={0} width={w} height={Y(0)} /></clipPath>
            <clipPath id={uid + 'd'}><rect x={0} y={Y(0)} width={w} height={H} /></clipPath>
          </defs>
          {ticks.map(v => (
            <g key={v}>
              <line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className={v === 0 ? 'mc-zero' : 'mc-gridline'} />
              <text x={L - 6} y={Y(v) + 4} textAnchor="end">{mode === 'diff' ? Math.abs(v) : `${Math.abs(v) + (v === 0 ? 50 : 50)}`}</text>
            </g>
          ))}
          {Array.from({ length: Math.max(4, periods) }, (_, i) => {
            const a = i < 4 ? i * 600 : 2400 + (i - 4) * 300, b = i < 4 ? a + 600 : a + 300;
            return (
              <g key={i}>
                {i > 0 && <line x1={X(a)} x2={X(a)} y1={T} y2={H - B} className="mc-gridline" />}
                <text x={(X(a) + X(b)) / 2} y={H - 7} textAnchor="middle">{i < 4 ? `${i + 1}.º` : `PR${i - 3}`}</text>
              </g>
            );
          })}
          <path d={area} fill={home.color} opacity={0.32} clipPath={`url(#${uid}u)`} />
          <path d={area} fill={away.color} opacity={0.32} clipPath={`url(#${uid}d)`} />
          <path d={line} fill="none" stroke={home.color} strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${uid}u)`} />
          <path d={line} fill="none" stroke={away.color} strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${uid}d)`} />
          <g className="mc-tag"><circle cx={L + 9} cy={T - 9} r={5} fill={home.color} /><text x={L + 19} y={T - 5}>{home.name} por delante</text></g>
          <g className="mc-tag"><circle cx={L + 9} cy={H - B - 9} r={5} fill={away.color} /><text x={L + 19} y={H - B - 5}>{away.name} por delante</text></g>
          {cur && (
            <g>
              <line x1={X(cur[0])} x2={X(cur[0])} y1={T} y2={H - B} className="mc-cross" />
              <circle cx={X(cur[0])} cy={Y(value(cur))} r={5} fill={value(cur) >= 0 ? home.color : away.color} stroke="#fff" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

const ZONES = [
  { key: 'rim', v: 2, label: 'En la zona' }, { key: 'mid', v: 2, label: 'Media distancia' }, { key: 'corner', v: 3, label: 'Triple de esquina' },
  { key: 'wing', v: 3, label: 'Triple lateral' }, { key: 'top', v: 3, label: 'Triple frontal' },
] as const;
const pct = (m: number, a: number) => (a ? `${Math.round((m / a) * 100)} %` : '—');

/** Media pista con cada tiro en su sitio, y el acierto por zonas */
export function ShotChart({ shots, home, away, start = 0 }: { shots: Shot[]; home: ChartSide; away: ChartSide; start?: 0 | 1 }) {
  const [side, setSide] = useState<0 | 1>(start);
  const [player, setPlayer] = useState('');
  const [quarter, setQuarter] = useState(0);
  const [tip, setTip] = useState<Shot | null>(null);
  const team = side === 0 ? home : away;
  const mine = useMemo(() => spreadShots(shots.filter(s => s.s === side)), [shots, side]);
  const names = new Map(team.players.map(p => [p.id, p.name]));
  const shooters = [...new Set(mine.map(s => s.p))].map(id => ({ id, name: names.get(id) ?? '—', n: mine.filter(s => s.p === id).length })).sort((a, b) => b.n - a.n);
  const list = mine.filter(s => (!player || s.p === player) && (!quarter || (quarter === 5 ? s.q > 4 : s.q === quarter)));
  const X = (x: number) => 7.5 + x, Y = (y: number) => y;
  const quarters = [...new Set(shots.map(s => Math.min(5, s.q)))].sort();
  const label = (s: Shot) => `${names.get(s.p) ?? ''}: ${s.v === 3 ? 'triple' : 'tiro de dos'} ${s.m ? 'anotado' : 'fallado'}, ${s.q <= 4 ? `${s.q}.º cuarto` : `prórroga ${s.q - 4}`}`;
  const row = (name: string, a: Shot[], kind: 'zone' | 'sum') => {
    const m = a.filter(s => s.m).length, pts = a.reduce((t, s) => t + s.m * s.v, 0);
    return (
      <tr key={name} className={kind}>
        <th scope="row">{name}{kind === 'zone' && <span className="mc-bar" aria-hidden="true"><i style={{ width: `${a.length ? (m / a.length) * 100 : 0}%` }} /></span>}</th>
        <td>{m}/{a.length}</td><td>{pct(m, a.length)}</td><td>{a.length ? (pts / a.length).toFixed(2).replace('.', ',') : '—'}</td>
      </tr>
    );
  };
  return (
    <div className="mc-shots" style={{ ['--team' as string]: team.color }}>
      <div className="mc-filters">
        <div className="tabs" role="group" aria-label="Equipo">
          {([home, away] as const).map((t, i) => <button key={t.id} aria-pressed={side === i} className={side === i ? 'on' : ''} onClick={() => { setSide(i as 0 | 1); setPlayer(''); setTip(null); }}>{t.short}</button>)}
        </div>
        <select aria-label="Jugador" value={player} onChange={e => { setPlayer(e.target.value); setTip(null); }}>
          <option value="">Todo el equipo</option>
          {shooters.map(p => <option key={p.id} value={p.id}>{p.name} ({p.n})</option>)}
        </select>
        <select aria-label="Periodo" value={quarter} onChange={e => { setQuarter(Number(e.target.value)); setTip(null); }}>
          <option value={0}>Todo el partido</option>
          {quarters.map(q => <option key={q} value={q}>{q <= 4 ? `${q}.º cuarto` : 'Prórroga'}</option>)}
        </select>
      </div>
      <div className="mc-shotgrid">
        <div>
          <svg viewBox="-0.3 -0.3 15.6 11.6" role="img" aria-label={`Carta de tiro de ${team.name}: ${list.filter(s => s.m).length} de ${list.length} tiros.`} onPointerLeave={() => setTip(null)}>
            <rect x="0" y="0" width="15" height="11" className="mc-floor" />
            <g className="mc-lines">
              <rect x="0" y="0" width="15" height="11" /><rect x="5.05" y="0" width="4.9" height="5.8" /><path d="M5.7 5.8a1.8 1.8 0 0 0 3.6 0" />
              <path d="M0.9 0V2.99A6.75 6.75 0 0 0 14.1 2.99V0" /><path d="M6.25 1.575a1.25 1.25 0 0 0 2.5 0" /><path d="M6.6 1.2h1.8" />
              <circle cx="7.5" cy="1.575" r="0.23" className="mc-rim" />
            </g>
            {[...list].sort((a, b) => a.m - b.m).map((s, i) => (
              <g key={i} onPointerEnter={() => setTip(s)} className={s.m ? 'mc-made' : 'mc-miss'}>
                <circle cx={X(s.px)} cy={Y(s.py)} r="0.3" fill="transparent" stroke="none" />
                {s.m ? <circle cx={X(s.px)} cy={Y(s.py)} r="0.21" /> : <path d={`M${X(s.px) - 0.15} ${Y(s.py) - 0.15}l.3 .3m0 -.3l-.3 .3`} />}
              </g>
            ))}
          </svg>
          <p className="mc-note" aria-live="polite">{tip ? label(tip) : <><i className="dot" /> Anotado <i className="cross">×</i> Fallado</>}</p>
        </div>
        <table className="mc-zones">
          <caption>Acierto por zonas</caption>
          <thead><tr><th scope="col">Zona</th><th scope="col">Tiros</th><th scope="col">Acierto</th><th scope="col">Pts/tiro</th></tr></thead>
          {([[2, 'Tiros de dos'], [3, 'Triples']] as const).map(([v, name]) => (
            <tbody key={v}>
              {ZONES.filter(z => z.v === v).map(z => row(z.label, list.filter(s => zoneOf(s) === z.key), 'zone'))}
              {row(name, list.filter(s => s.v === v), 'sum')}
            </tbody>
          ))}
          <tbody>{row('Tiros de campo', list, 'sum')}</tbody>
        </table>
      </div>
    </div>
  );
}

/** De dónde salen los puntos de cada equipo. Con la carta de tiro delante, los de la zona se cuentan en ella */
export function ExtraCompare({ home, away, shots }: { home: ChartSide & { extra?: Extra }; away: ChartSide & { extra?: Extra }; shots?: Shot[] | null }) {
  if (!home.extra || !away.extra) return null;
  const rows: [string, keyof Extra][] = [['Puntos en la zona', 'paint'], ['Puntos al contraataque', 'fast'], ['Tras rebote ofensivo', 'second'], ['Tras pérdida del rival', 'offTo'], ['Mayor ventaja', 'maxLead'], ['Mejor parcial', 'bestRun']];
  return (
    <div className="tc" style={{ ['--home' as string]: home.color, ['--away' as string]: away.color }}>
      {rows.map(([label, k]) => {
        const value = (e: Extra, side: 0 | 1) => (k === 'paint' && shots?.length ? paintPoints(shots.filter(s => s.s === side)) : Math.max(0, e[k]));
        const h = value(home.extra!, 0), a = value(away.extra!, 1), t = h + a;
        const show = (v: number) => (k === 'bestRun' ? `${v}-0` : String(v));
        return (
          <div className="tc-row" key={k}>
            <span className={'tc-v' + (h > a ? ' lead' : '')}>{show(h)}</span>
            <span className="tc-mid"><small>{label}</small><span className="tc-bar"><i className="h" style={{ width: (t ? h / t : 0) * 100 + '%' }} /><i className="a" style={{ width: (t ? a / t : 0) * 100 + '%' }} /></span></span>
            <span className={'tc-v r' + (a > h ? ' lead' : '')}>{show(a)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Inercia: hacia qué equipo sopla el partido ahora mismo */
export function MomentumBar({ value, home, away }: { value: number; home: { short: string; color: string }; away: { short: string; color: string } }) {
  const v = Math.max(-100, Math.min(100, value)), side = v >= 0 ? home : away, n = Math.abs(v);
  const word = n < 12 ? 'Partido equilibrado' : n < 35 ? `Algo mejor ${side.short}` : n < 60 ? `Domina ${side.short}` : `${side.short} está lanzado`;
  return (
    <div className="mc-mom" role="meter" aria-label="Inercia" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={v} aria-valuetext={word}>
      <span className="mc-mom-bar"><i style={v >= 0 ? { right: '50%', width: n / 2 + '%', background: home.color } : { left: '50%', width: n / 2 + '%', background: away.color }} /></span>
      <span className="mc-mom-t">{word}</span>
    </div>
  );
}
