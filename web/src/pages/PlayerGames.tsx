// Temporada de un jugador: valoración partido a partido, tabla con todos sus partidos y evolución de su media.
import './PlayerGames.css';
import { useState, type KeyboardEvent } from 'react';
import { shortDate } from '../api';
import { monthLabel } from './FinanceCharts';
import { useWidth } from './MatchCharts';
import { Crest } from './shared';

export interface GameLine {
  gameId: string; date: string; comp: string; home: boolean; opp: { id: string; name: string; short: string; color: string }; won: boolean; score: string; starter: boolean;
  min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fg2: string; fg3: string; ft: string; pir: number;
}
const COMP: Record<string, string> = { liga: 'Liga', copa: 'Copa', super: 'Supercopa', cfeb: 'Copa', EL: 'Euroliga', EC: 'Eurocup', BCL: 'BCL', U: 'Liga U' };

export function PlayerGames({ log: every }: { log: GameLine[] }) {
  // Quien juega con el primer equipo y con el filial tiene los partidos por separado: sus medias no se comparan
  const down = every.filter(g => g.comp === 'U'), up = every.filter(g => g.comp !== 'U'), both = down.length > 0 && up.length > 0;
  const [filial, setFilial] = useState(down.length > up.length);
  const log = both ? (filial ? down : up) : every;
  const [ref, w] = useWidth<HTMLDivElement>();
  const [metric, setMetric] = useState<'pir' | 'pts' | 'min'>('pir');
  const [at, setAt] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  if (!log.length) return null;
  const vals = log.map(g => g[metric]);
  const hi = Math.max(10, ...vals), lo = Math.min(0, ...vals), H = 150, T = 10, B = 20, L = 26, R = 4;
  const Y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const band = Math.max(1, (w - L - R) / log.length), bw = Math.max(3, Math.min(22, band - 2));
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const cur = at != null ? log[at] : null;
  const say = (g: GameLine) => `${shortDate(g.date)}, ${g.home ? 'ante' : 'en'} ${g.opp.name} (${g.won ? 'ganado' : 'perdido'} ${g.score}): ${g.min} min, ${g.pts} pts, ${g.reb} reb, ${g.ast} ast, ${g.pir} de valoración`;
  const keys = (e: KeyboardEvent) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); setAt(i => Math.max(0, Math.min(log.length - 1, (i ?? log.length) + (e.key === 'ArrowLeft' ? -1 : 1)))); };
  const rows = [...log].reverse().slice(0, all ? undefined : 6);
  return (
    <section className="panel pl-games">
      <div className="row-between"><h2>Partido a partido</h2>
        {both && <div className="tabs" role="group" aria-label="Equipo">{([[false, 'Primer equipo'], [true, 'Filial']] as const).map(([k, l]) => <button key={l} aria-pressed={filial === k} className={filial === k ? 'on' : ''} onClick={() => { setFilial(k); setAt(null); }}>{l}</button>)}</div>}
        <div className="tabs" role="group" aria-label="Dato">{([['pir', 'Valoración'], ['pts', 'Puntos'], ['min', 'Minutos']] as const).map(([k, l]) => <button key={k} aria-pressed={metric === k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>{l}</button>)}</div>
      </div>
      <p className="pg-read" aria-live="polite">{cur ? say(cur) : `${log.length} ${log.length === 1 ? 'partido' : 'partidos'}. Media: ${mean.toLocaleString('es-ES', { maximumFractionDigits: 1 })}. Mejor: ${Math.max(...vals)}.`}</p>
      <div ref={ref}>
        {w > 0 && (
          <svg width={w} height={H} role="img" tabIndex={0} aria-label={`${metric === 'pir' ? 'Valoración' : metric === 'pts' ? 'Puntos' : 'Minutos'} de cada partido. Media ${mean.toFixed(1).replace('.', ',')}.`} onKeyDown={keys} onPointerLeave={() => setAt(null)}
            onPointerMove={e => { const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - L) / band); setAt(i >= 0 && i < log.length ? i : null); }}>
            {[hi, Math.round(hi / 2), 0].map(v => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className={v === 0 ? 'fc-zero' : 'fc-grid'} /><text x={L - 6} y={Y(v) + 4} textAnchor="end">{v}</text></g>)}
            {log.map((g, i) => {
              const v = g[metric], x = L + band * i + (band - bw) / 2, y = Y(Math.max(0, v)), h = Math.max(1.5, Math.abs(Y(v) - Y(0)));
              return <g key={g.gameId}>{at === i && <rect x={L + band * i} y={T} width={band} height={H - T - B} className="fc-hover" />}<rect x={x} y={y} width={bw} height={h} rx={Math.min(3, bw / 3)} className={g.won ? 'pg-bar' : 'pg-bar lost'} /></g>;
            })}
            <line x1={L} x2={w - R} y1={Y(mean)} y2={Y(mean)} className="fc-ref" />
          </svg>
        )}
      </div>
      <p className="pg-key"><span><i />Ganado</span><span><i className="lost" />Perdido</span><span><i className="ref" />Su media</span></p>
      <div className="scroll">
        <table className="grid pg-table">
          <thead><tr><th className="l">Fecha</th><th className="l">Rival</th><th className="c">Resultado</th><th className="r">Min</th><th className="r">Pts</th><th className="r">Reb</th><th className="r">Ast</th><th className="r">Rob</th><th className="r">Tap</th><th className="r">Pér</th><th className="r">T2</th><th className="r">T3</th><th className="r">TL</th><th className="r">Val</th></tr></thead>
          <tbody>{rows.map(g => (
            <tr key={g.gameId}><td className="l muted">{shortDate(g.date)}</td><td className="l"><Crest club={g.opp} size="xs" />{g.home ? '' : 'en '}{g.opp.short} <small className="muted">{COMP[g.comp]}</small></td>
              <td className="c"><a href={'#/partido/' + g.gameId} className={'res ' + (g.won ? 'win' : 'loss')}>{g.score}</a></td><td className="r">{g.min}</td><td className="r strong">{g.pts}</td><td className="r">{g.reb}</td><td className="r">{g.ast}</td><td className="r">{g.stl}</td><td className="r">{g.blk}</td><td className="r">{g.tov}</td>
              <td className="r">{g.fg2}</td><td className="r">{g.fg3}</td><td className="r">{g.ft}</td><td className="r strong">{g.pir}</td></tr>
          ))}</tbody>
        </table>
      </div>
      {log.length > 6 && <button className="link" onClick={() => setAll(a => !a)}>{all ? 'Ver solo los últimos' : `Ver los ${log.length} partidos`}</button>}
    </section>
  );
}

/** Media del jugador al cierre de cada mes */
export function RatingTrack({ track }: { track: { ym: string; v: number }[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  if (track.length < 2) return null;
  const vs = track.map(t => t.v), lo = Math.floor(Math.min(...vs) - 0.4), hi = Math.ceil(Math.max(...vs) + 0.4);
  const H = 130, L = 26, R = 12, T = 10, B = 22;
  const X = (i: number) => L + (i / (track.length - 1)) * Math.max(1, w - L - R), Y = (v: number) => T + ((hi - v) / Math.max(0.1, hi - lo)) * (H - T - B);
  const i = at ?? track.length - 1, d = vs.at(-1)! - vs[0], every = Math.max(1, Math.ceil(track.length / Math.max(1, Math.floor(w / 46))));
  const num = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 1 });
  return (
    <section className="panel pl-track">
      <h2>Evolución</h2>
      <p className="pg-read">{monthLabel(track[i].ym, true)} {track[i].ym.slice(0, 4)}: {num(vs[i])}{at == null && ` (${d >= 0 ? '+' : '−'}${num(Math.abs(Math.round(d * 10) / 10))} desde ${monthLabel(track[0].ym, true).toLowerCase()})`}</p>
      <div ref={ref}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label={`Media del jugador por meses: de ${num(vs[0])} a ${num(vs.at(-1)!)}.`} onPointerLeave={() => setAt(null)}
            onPointerMove={e => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setAt(Math.max(0, Math.min(track.length - 1, Math.round(((x - L) / Math.max(1, w - L - R)) * (track.length - 1))))); }}>
            {Array.from({ length: hi - lo + 1 }, (_, k) => lo + k).filter((_, k, a) => a.length <= 5 || k % 2 === 0).map(v => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className="fc-grid" /><text x={L - 6} y={Y(v) + 4} textAnchor="end">{v}</text></g>)}
            {track.map((t, k) => (k % every === 0 || k === track.length - 1) && <text key={t.ym} x={X(k)} y={H - 5} textAnchor="middle">{monthLabel(t.ym)}</text>)}
            <path d={vs.map((v, k) => `${k ? 'L' : 'M'}${X(k).toFixed(1)} ${Y(v).toFixed(1)}`).join('')} className="pg-line" />
            <circle cx={X(i)} cy={Y(vs[i])} r={4.5} className="pg-dot" />
          </svg>
        )}
      </div>
    </section>
  );
}
