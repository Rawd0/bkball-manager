import { useState } from 'react';
import './MatchReport.css';

interface Who { id: string; name: string }
interface Stretch { from: number; to: number; us: number; them: number; score: [[number, number], [number, number]]; why: string[]; five: Who[] }
interface TypeShots { type: string; n: number; made: number; exp: number }
export interface Report {
  side: 0 | 1; headline: string; factors: { key: string; label: string; pts: number; text: string }[];
  good: Stretch | null; bad: Stretch | null; turn: { period: number; clock: number; score: [number, number] } | null;
  fives: { s: number; pf: number; pa: number; n: number; d: number; players: Who[] }[];
  shots: { us: TypeShots[]; them: TypeShots[] }; plays: { key: string; label: string; n: number; exp: number; pts: number }[];
  tip: { title: string; text: string; link: { label: string; to: string } };
}
const TYPE: Record<string, string> = { rim: 'Cerca del aro', post: 'Al poste', mid: 'Media distancia', three: 'Triples' };
const sign = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');
const n1 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const min = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const surname = (n: string) => n.split(' ').slice(1).join(' ') || n;

/** Informe de tu ayudante: dónde se decidió el partido */
export function MatchReport({ r, us, them }: { r: Report; us: { short: string; pts: number }; them: { short: string; pts: number } }) {
  const [more, setMore] = useState(false);
  const top = Math.max(1, ...r.factors.map(f => Math.abs(f.pts)));
  return (
    <section className="panel mr">
      <h2>Dónde se decidió</h2>
      <p className="mr-lead">{r.headline}{r.turn && ` ${us.pts > them.pts ? 'Os pusisteis' : `${them.short} se puso`} por delante para siempre a falta de ${min(r.turn.clock)} del ${r.turn.period <= 4 ? `${r.turn.period}.º cuarto` : 'final de la prórroga'} (${r.turn.score[r.side]}-${r.turn.score[1 - r.side]}).`}</p>

      <h3 className="sub">{Math.abs(us.pts - them.pts) === 1 ? 'De dónde sale el punto de diferencia' : `De dónde salen los ${Math.abs(us.pts - them.pts)} puntos de diferencia`}</h3>
      <ul className="mr-factors">
        {r.factors.map(f => (
          <li key={f.key}>
            <strong>{f.label}</strong>
            <span className="mr-bar" aria-hidden="true"><i className={f.pts < 0 ? 'neg' : 'pos'} style={{ width: `${Math.abs(f.pts) / top * 50}%` }} /></span>
            <b className={f.pts < 0 ? 'neg' : f.pts > 0 ? 'pos-n' : ''}>{sign(f.pts)}</b>
            <small>{f.text}</small>
          </li>
        ))}
      </ul>

      <div className="mr-runs">
        {([['Vuestro mejor momento', r.good, 'good'], ['El peor', r.bad, 'bad']] as const).map(([title, s, cls]) => s && (
          <div key={title} className={cls}>
            <h3>{title}</h3>
            <p><b>{s.us}-{s.them}</b> del minuto {Math.floor(s.from)} al {Math.ceil(s.to)}, del {s.score[0].join('-')} al {s.score[1].join('-')}.</p>
            {s.why.length > 0 && <ul>{s.why.map(x => <li key={x}>{x}</li>)}</ul>}
            <small>En pista: {s.five.map(p => surname(p.name)).join(', ')}.</small>
          </div>
        ))}
      </div>

      <div className="mr-tip">
        <h3>Para probar: {r.tip.title.charAt(0).toLowerCase() + r.tip.title.slice(1)}</h3>
        <p>{r.tip.text} <a href={'#/' + r.tip.link.to}>{r.tip.link.label}</a></p>
      </div>

      <button className="btn" aria-expanded={more} aria-controls="mr-more" onClick={() => setMore(!more)}>{more ? 'Ocultar quintetos, tiros y jugadas' : 'Ver quintetos, tiros y jugadas'}</button>
      <div id="mr-more">
        {more && (
          <div className="mr-more">
            <div>
              <h3 className="sub">Vuestros quintetos</h3>
              <div className="scroll"><table className="grid">
                <thead><tr><th className="l">Jugadores</th><th>Minutos</th><th>Parcial</th><th title="Puntos a favor y en contra por cada 100 posesiones">Por 100 posesiones</th></tr></thead>
                <tbody>{r.fives.map(f => (
                  <tr key={f.players.map(p => p.id).join()}>
                    <td className="l">{f.players.map(p => surname(p.name)).join(', ')}</td><td>{min(f.s)}</td>
                    <td className={f.pf > f.pa ? 'pos-n' : f.pf < f.pa ? 'neg' : ''}><strong>{f.pf}-{f.pa}</strong></td>
                    <td>{f.n >= 10 && f.d >= 10 ? `${Math.round(f.pf / f.n * 100)} y ${Math.round(f.pa / f.d * 100)}` : <span className="muted">Pocas</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              <p className="muted small">Los que jugaron juntos más de dos minutos. En un solo partido es una pista, no una prueba.</p>
            </div>
            <div>
              <h3 className="sub">Tiros: lo que entró y lo que debía entrar</h3>
              <div className="scroll"><table className="grid">
                <thead><tr><th className="l">Tiro</th><th colSpan={2}>{us.short}</th><th colSpan={2}>{them.short}</th></tr>
                  <tr><th /><th>Dentro</th><th>Esperado</th><th>Dentro</th><th>Esperado</th></tr></thead>
                <tbody>{Object.keys(TYPE).map(t => {
                  const a = r.shots.us.find(x => x.type === t), b = r.shots.them.find(x => x.type === t);
                  return (a || b) && <tr key={t}><td className="l">{TYPE[t]}</td>{[a, b].flatMap((x, i) => [<td key={i + 'm'}>{x ? `${x.made} de ${x.n}` : '—'}</td>, <td key={i + 'e'}>{x ? n1(x.exp) : '—'}</td>])}</tr>;
                })}</tbody>
              </table></div>
              <h3 className="sub">Vuestras jugadas</h3>
              <div className="scroll"><table className="grid">
                <thead><tr><th className="l">Jugada</th><th>Tiros</th><th>Puntos</th><th title="Puntos esperados por tiro: mide si la jugada da buenos tiros, entren o no">Esperados por tiro</th></tr></thead>
                <tbody>{r.plays.map(p => <tr key={p.key}><td className="l">{p.label}</td><td>{p.n}</td><td>{p.pts}</td><td>{n2(p.exp / p.n)}</td></tr>)}</tbody>
              </table></div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
