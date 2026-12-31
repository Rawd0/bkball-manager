import type { BoardPlay } from '../../../src/engine/board';
import './Competition.css';
import type { CSSProperties } from 'react';
import { MatchReport, type Report } from './MatchReport';
import { Replay } from './Replay';
import { clubVars, longDate } from '../api';
import { useGame } from '../App';
import { ClubLink, Crest, Loading, PlayerAvatar, useLoad } from './shared';
import { BoxTable, TeamCompare, type BoxSide } from './BoxScore';
import { ExtraCompare, FlowChart, ShotChart, type Extra, type Flow, type Shot } from './MatchCharts';
import type { CourtEvent } from './LiveCourt';

interface Line {
  playerId: string; name: string; min: number; pts: number; fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number; pf: number; plusMinus: number; pir: number; started: boolean; portrait?: string | null;
}
interface Side { pts: number; quarters: number[]; possessions: number; players: Line[]; extra?: Extra; starters: string[]; dorsals: Record<string, number>; club: { id: string; name: string; short: string; color: string; foreign: boolean } }
export interface Game {
  id: string; date: string; compName: string; label: string | null; neutral: boolean; home: Side; away: Side; periods: number; events: CourtEvent[];
  attendance: number | null; capacity: number | null; leadChanges: number | null; ties: number | null; injuries: { id: string; name: string }[];
  flow: Flow | null; shots: Shot[] | null; report: Report | null;
  drawn?: Record<string, BoardPlay>; ownPlays?: { id: string; name: string; n: number; clean: number; pts: number }[];
}

const pick = (g: Game, side: 0 | 1) => { const s = side ? g.away : g.home; return { short: s.club.short, pts: s.pts }; };
const chartSide = (s: Side) => ({ id: s.club.id, name: s.club.name, short: s.club.short, color: s.club.color, players: s.players.map(p => ({ id: p.playerId, name: p.name })), extra: s.extra });


function toBox(side: Side): BoxSide {
  return { name: side.club.name, short: side.club.short, color: side.club.color, foreign: side.club.foreign, pts: side.pts, lines: side.players };
}

function Box({ side }: { side: Side }) {
  return (
    <section className="panel" style={clubVars(side.club.color)}>
      <h2 className="box-title"><Crest club={side.club} size="sm" />{side.club.name} <b>{side.pts}</b></h2>
      <BoxTable side={toBox(side)} />
    </section>
  );
}

/** MVP (el más valorado del ganador), el mejor del otro equipo y los que más rebotes y asistencias dieron */
function Figures({ g }: { g: Game }) {
  const win = g.home.pts > g.away.pts ? g.home : g.away, lose = win === g.home ? g.away : g.home;
  const all = [g.home, g.away].flatMap(side => side.players.filter(l => l.min > 0).map(l => ({ l, side })));
  if (!all.length) return null;
  const top = (get: (l: Line) => number, of = all) => [...of].sort((a, b) => get(b.l) - get(a.l) || b.l.pir - a.l.pir)[0];
  const reb = (l: Line) => l.oreb + l.dreb;
  const line = (l: Line) => `${l.pts} pts, ${reb(l)} reb, ${l.ast} ast`;
  const items = [
    { label: 'MVP del partido', ...top(l => l.pir, all.filter(x => x.side === win)), value: (l: Line) => l.pir, unit: 'val' },
    { label: 'El mejor de ' + lose.club.name, ...top(l => l.pir, all.filter(x => x.side === lose)), value: (l: Line) => l.pir, unit: 'val' },
    { label: 'Más rebotes', ...top(reb), value: reb, unit: 'reb' },
    { label: 'Más asistencias', ...top(l => l.ast), value: (l: Line) => l.ast, unit: 'ast' },
  ];
  return (
    <ul className="figures">
      {items.map(({ label, l, side, value, unit }) => (
        <li key={label} style={clubVars(side.club.color)}>
          <PlayerAvatar portrait={l.portrait} />
          <span className="fg-t"><small>{label}</small>{side.club.foreign ? <b>{l.name}</b> : <a href={'#/jugador/' + l.playerId}>{l.name}</a>}<small>{side.club.short}. {line(l)}</small></span>
          <strong>{value(l)}<small>{unit}</small></strong>
        </li>
      ))}
    </ul>
  );
}

export function GamePage({ id }: { id: string }) {
  const { saveId } = useGame();
  const { data: g, error } = useLoad<Game>(`/api/saves/${saveId}/games/${id}`);
  if (!g) return <Loading error={error} />;
  const periods = g.home.quarters.map((_, i) => (i < 4 ? `${i + 1}º` : `PR${i - 3}`));
  return (
    <div className="game">
      <div className="scoreboard" style={{ '--a': g.home.club.color, '--b': g.away.club.color } as CSSProperties}>
        <div className="sb-team"><Crest club={g.home.club} size="lg" /><ClubLink club={g.home.club} /></div>
        <div className="sb-score"><b className={g.home.pts < g.away.pts ? 'lost' : ''}>{g.home.pts}</b><i>–</i><b className={g.away.pts < g.home.pts ? 'lost' : ''}>{g.away.pts}</b></div>
        <div className="sb-team right"><ClubLink club={g.away.club} /><Crest club={g.away.club} size="lg" /></div>
        <div className="periods"><table className="sb-q">
          <thead><tr><th />{periods.map(p => <th key={p}>{p}</th>)}</tr></thead>
          <tbody>
            <tr><td>{g.home.club.short}</td>{g.home.quarters.map((q, i) => <td key={i} className={q > g.away.quarters[i] ? 'period-won' : ''}>{q}</td>)}</tr>
            <tr><td>{g.away.club.short}</td>{g.away.quarters.map((q, i) => <td key={i} className={q > g.home.quarters[i] ? 'period-won' : ''}>{q}</td>)}</tr>
          </tbody>
        </table></div>
        <p className="sb-date">{g.label ?? g.compName}. {longDate(g.date)}{g.neutral ? ', pista neutral' : ''}. {g.home.possessions} posesiones por equipo.{g.attendance ? ` ${g.attendance.toLocaleString('es-ES')} espectadores${g.capacity ? ` (${Math.round((g.attendance / g.capacity) * 100)} % del aforo)` : ''}.` : ''}</p>
      </div>
      <Figures g={g} />
      {g.report && <MatchReport key={g.id} r={g.report} us={pick(g, g.report.side)} them={pick(g, g.report.side ? 0 : 1)} />}
      {g.events.length > 0 && <Replay key={saveId + ':' + id} game={g} />}
      {g.injuries.length > 0 && <p className="panel">Lesionados durante el partido: {g.injuries.map((p, i) => <span key={p.id}>{i > 0 && ', '}<a href={'#/jugador/' + p.id}>{p.name}</a></span>)}.</p>}
      {g.flow && g.flow.length > 2 && (
        <section className="panel">
          <h2>Cómo fue el partido</h2>
          <FlowChart flow={g.flow} home={chartSide(g.home)} away={chartSide(g.away)} periods={g.periods} done />
          {g.leadChanges != null && <p className="muted small">{g.leadChanges === 0 ? 'Sin cambios de líder' : g.leadChanges === 1 ? 'Un cambio de líder' : `${g.leadChanges} cambios de líder`} y {g.ties === 1 ? 'un empate' : `${g.ties} empates`} en el marcador.</p>}
        </section>
      )}
      {g.shots && g.shots.length > 0 && <section className="panel"><h2>Carta de tiro</h2><ShotChart shots={g.shots} home={chartSide(g.home)} away={chartSide(g.away)} /></section>}
      <section className="panel"><h2>Comparativa</h2><TeamCompare home={toBox(g.home)} away={toBox(g.away)} /><ExtraCompare home={chartSide(g.home)} away={chartSide(g.away)} shots={g.shots} /></section>
      {!!g.ownPlays?.length && (
        <section className="panel">
          <h2>Vuestras jugadas de la pizarra</h2>
          <div className="scroll">
            <table className="grid own-plays">
              <thead><tr><th className="l">Jugada</th><th>Veces</th><th>Puntos</th><th title="Puntos por ataque">Por ataque</th><th className="opt" title="Veces que salió como está dibujada">Limpia</th></tr></thead>
              <tbody>{g.ownPlays.map(p => <tr key={p.id}><td className="l"><a href={'#/tactica/pizarra?jugada=' + p.id}>{p.name}</a></td><td>{p.n}</td><td>{p.pts}</td><td><strong>{(p.pts / p.n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td><td className="opt">{p.clean}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="muted small">El uso de toda la temporada está en la <a href="#/tactica/pizarra">pizarra</a>.</p>
        </section>
      )}
      <Box side={g.home} />
      <Box side={g.away} />
    </div>
  );
}
