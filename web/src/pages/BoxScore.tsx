import './Shared.css';
import { clubVars } from '../api';
import { useSort } from './shared';

/** Línea de estadísticas de un jugador, igual en directo y en el acta final */
export interface BoxLine {
  playerId: string; name: string; min: number; pts: number;
  fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number; pf: number;
  plusMinus: number; pir: number; started: boolean;
  /** Solo en directo: está en pista ahora */
  onCourt?: boolean;
}
export interface BoxSide { name: string; short: string; color: string; foreign: boolean; pts: number; lines: BoxLine[] }

const sum = (lines: BoxLine[], k: keyof BoxLine) => lines.reduce((s, l) => s + (l[k] as number), 0);
const pct = (m: number, a: number) => (a ? Math.round((m / a) * 100) + '\u00a0%' : '—');

/** Cuadro individual de un equipo */
export function BoxTable({ side, live = false }: { side: BoxSide; live?: boolean }) {
  const played = [...side.lines]
    .filter(l => live || l.min > 0 || l.pts > 0)
    .sort((a, b) => Number(b.started) - Number(a.started) || b.min - a.min);
  const dnp = live ? [] : side.lines.filter(l => !played.includes(l));
  const s = useSort(played);
  const pc = (m: number, a: number) => (a ? m / a : null);
  const L = side.lines;
  return (
    <div style={clubVars(side.color)}>
      <div className="scroll">
        <table className="grid box">
          <thead>
            <tr>
              {s.th('Jugador', 'name', l => l.name, 'l')}{s.th('Min', 'min', l => l.min)}{s.th('Pts', 'pts', l => l.pts)}
              {s.th('T2', 't2', l => pc(l.fg2m, l.fg2a), 'r', 'Tiros de 2 (ordena por porcentaje)')}{s.th('T3', 't3', l => pc(l.fg3m, l.fg3a), 'r', 'Triples (ordena por porcentaje)')}{s.th('TL', 'tl', l => pc(l.ftm, l.fta), 'r', 'Tiros libres (ordena por porcentaje)')}
              {s.th('RO', 'oreb', l => l.oreb, 'r', 'Rebotes ofensivos')}{s.th('RD', 'dreb', l => l.dreb, 'r', 'Rebotes defensivos')}{s.th('Ast', 'ast', l => l.ast)}{s.th('Rob', 'stl', l => l.stl, 'r', 'Robos')}
              {s.th('Pér', 'tov', l => l.tov, 'r', 'Pérdidas')}{s.th('Tap', 'blk', l => l.blk, 'r', 'Tapones')}{s.th('FC', 'pf', l => l.pf, 'r', 'Faltas cometidas')}{s.th('+/−', 'pm', l => l.plusMinus)}{s.th('Val', 'pir', l => l.pir, 'r', 'Valoración')}
            </tr>
          </thead>
          <tbody>
            {s.rows.map(l => (
              <tr key={l.playerId} className={(l.started ? 'starter' : '') + (l.onCourt ? ' oncourt' : '')}>
                <td className="l">
                  {live && <span className={'box-dot' + (l.onCourt ? ' on' : '')} title={l.onCourt ? 'En pista' : 'En el banquillo'} />}
                  {side.foreign ? l.name : <a href={'#/jugador/' + l.playerId}>{l.name}</a>}
                </td>
                <td className="r">{l.min}</td><td className="r strong">{l.pts}</td>
                <td className="r">{l.fg2m}/{l.fg2a}</td><td className="r">{l.fg3m}/{l.fg3a}</td><td className="r">{l.ftm}/{l.fta}</td>
                <td className="r">{l.oreb}</td><td className="r">{l.dreb}</td><td className="r">{l.ast}</td><td className="r">{l.stl}</td>
                <td className="r">{l.tov}</td><td className="r">{l.blk}</td><td className={'r' + (l.pf >= 4 ? ' neg strong' : '')}>{l.pf}</td>
                <td className={'r ' + (l.plusMinus >= 0 ? '' : 'neg')}>{l.plusMinus > 0 ? '+' : ''}{l.plusMinus}</td>
                <td className="r strong">{l.pir}</td>
              </tr>
            ))}
            <tr className="totals">
              <td className="l">Totales</td><td /><td className="r">{side.pts}</td>
              <td className="r">{sum(L, 'fg2m')}/{sum(L, 'fg2a')}</td><td className="r">{sum(L, 'fg3m')}/{sum(L, 'fg3a')}</td><td className="r">{sum(L, 'ftm')}/{sum(L, 'fta')}</td>
              <td className="r">{sum(L, 'oreb')}</td><td className="r">{sum(L, 'dreb')}</td><td className="r">{sum(L, 'ast')}</td><td className="r">{sum(L, 'stl')}</td>
              <td className="r">{sum(L, 'tov')}</td><td className="r">{sum(L, 'blk')}</td><td className="r">{sum(L, 'pf')}</td><td /><td className="r">{sum(L, 'pir')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {dnp.length > 0 && <p className="muted legend">No jugaron: {dnp.map(l => l.name).join(', ')}.</p>}
    </div>
  );
}

/** Comparativa de los dos equipos, fila a fila, con barra proporcional */
export function TeamCompare({ home, away }: { home: BoxSide; away: BoxSide }) {
  const t = (s: BoxSide) => {
    const L = s.lines;
    const fgm = sum(L, 'fg2m') + sum(L, 'fg3m'), fga = sum(L, 'fg2a') + sum(L, 'fg3a');
    return {
      fg: [fgm, fga], fg2: [sum(L, 'fg2m'), sum(L, 'fg2a')], fg3: [sum(L, 'fg3m'), sum(L, 'fg3a')], ft: [sum(L, 'ftm'), sum(L, 'fta')],
      reb: sum(L, 'oreb') + sum(L, 'dreb'), oreb: sum(L, 'oreb'), dreb: sum(L, 'dreb'),
      ast: sum(L, 'ast'), stl: sum(L, 'stl'), blk: sum(L, 'blk'), tov: sum(L, 'tov'), pf: sum(L, 'pf'), pir: sum(L, 'pir'),
      bench: L.filter(l => !l.started).reduce((x, l) => x + l.pts, 0),
    };
  };
  const a = t(home), b = t(away);
  type Row = { label: string; h: number; v: number; hText?: string; vText?: string; lowerIsBetter?: boolean };
  const shot = (label: string, x: number[], y: number[]): Row => ({
    label, h: x[1] ? x[0] / x[1] : 0, v: y[1] ? y[0] / y[1] : 0,
    hText: `${x[0]}/${x[1]} (${pct(x[0], x[1])})`, vText: `${y[0]}/${y[1]} (${pct(y[0], y[1])})`,
  });
  const rows: Row[] = [
    shot('Tiros de campo', a.fg, b.fg),
    shot('Tiros de dos', a.fg2, b.fg2),
    shot('Triples', a.fg3, b.fg3),
    shot('Tiros libres', a.ft, b.ft),
    { label: 'Rebotes', h: a.reb, v: b.reb, hText: `${a.reb} (${a.oreb} of.)`, vText: `${b.reb} (${b.oreb} of.)` },
    { label: 'Asistencias', h: a.ast, v: b.ast },
    { label: 'Robos', h: a.stl, v: b.stl },
    { label: 'Tapones', h: a.blk, v: b.blk },
    { label: 'Pérdidas', h: a.tov, v: b.tov, lowerIsBetter: true },
    { label: 'Faltas', h: a.pf, v: b.pf, lowerIsBetter: true },
    { label: 'Puntos del banquillo', h: a.bench, v: b.bench },
    { label: 'Valoración', h: a.pir, v: b.pir },
  ];
  return (
    <div className="tc" style={{ ['--home' as string]: home.color, ['--away' as string]: away.color }}>
      <div className="tc-head"><b>{home.short}</b><span>Comparativa</span><b>{away.short}</b></div>
      {rows.map(r => {
        const offset = Math.min(0, r.h, r.v);
        const total = r.h + r.v - 2 * offset;
        const better = r.h === r.v ? 0 : (r.h > r.v) !== !!r.lowerIsBetter ? -1 : 1;
        return (
          <div className="tc-row" key={r.label}>
            <span className={'tc-v' + (better === -1 ? ' lead' : '')}>{r.hText ?? r.h}</span>
            <span className="tc-mid">
              <small>{r.label}</small>
              <span className="tc-bar"><i className="h" style={{ width: (total ? (r.h - offset) / total : 0) * 100 + '%' }} /><i className="a" style={{ width: (total ? (r.v - offset) / total : 0) * 100 + '%' }} /></span>
            </span>
            <span className={'tc-v r' + (better === 1 ? ' lead' : '')}>{r.vText ?? r.v}</span>
          </div>
        );
      })}
    </div>
  );
}
