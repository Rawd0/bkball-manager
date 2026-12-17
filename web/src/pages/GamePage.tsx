import './Competition.css';
import { Replay } from './Replay';
import { clubVars, longDate } from '../api';
import { useGame } from '../App';
import { ClubLink, Loading, useLoad } from './shared';
import { BoxTable, TeamCompare, type BoxSide } from './BoxScore';

interface Line {
  playerId: string; name: string; min: number; pts: number; fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number; pf: number; plusMinus: number; pir: number; started: boolean;
}
interface Side { pts: number; quarters: number[]; possessions: number; players: Line[]; club: { id: string; name: string; short: string; color: string; foreign: boolean } }
export interface Game { id: string; date: string; compName: string; label: string | null; neutral: boolean; home: Side; away: Side; periods: number; events: { period: number; clock: number; teamId: string; text: string; score: [number, number] }[] }


function toBox(side: Side): BoxSide {
  return { name: side.club.name, short: side.club.short, color: side.club.color, foreign: side.club.foreign, pts: side.pts, lines: side.players };
}

function Box({ side }: { side: Side }) {
  return (
    <section className="panel" style={clubVars(side.club.color)}>
      <h2 className="box-title"><span className="swatch" style={{ background: side.club.color }} />{side.club.name} <b>{side.pts}</b></h2>
      <BoxTable side={toBox(side)} />
    </section>
  );
}

export function GamePage({ id }: { id: string }) {
  const { saveId } = useGame();
  const { data: g, error } = useLoad<Game>(`/api/saves/${saveId}/games/${id}`);
  if (!g) return <Loading error={error} />;
  const periods = g.home.quarters.map((_, i) => (i < 4 ? `${i + 1}º` : `PR${i - 3}`));
  return (
    <div className="game">
      <div className="scoreboard">
        <div className="sb-team" style={clubVars(g.home.club.color)}><span className="crest-badge">{g.home.club.short}</span><ClubLink club={g.home.club} /></div>
        <div className="sb-score"><b>{g.home.pts}</b><i>–</i><b>{g.away.pts}</b></div>
        <div className="sb-team right" style={clubVars(g.away.club.color)}><ClubLink club={g.away.club} /><span className="crest-badge">{g.away.club.short}</span></div>
        <div className="periods"><table className="sb-q">
          <thead><tr><th />{periods.map(p => <th key={p}>{p}</th>)}</tr></thead>
          <tbody>
            <tr><td>{g.home.club.short}</td>{g.home.quarters.map((q, i) => <td key={i} className={q > g.away.quarters[i] ? 'period-won' : ''}>{q}</td>)}</tr>
            <tr><td>{g.away.club.short}</td>{g.away.quarters.map((q, i) => <td key={i} className={q > g.home.quarters[i] ? 'period-won' : ''}>{q}</td>)}</tr>
          </tbody>
        </table></div>
        <p className="sb-date">{g.label ?? g.compName}. {longDate(g.date)}{g.neutral ? ', pista neutral' : ''}. {g.home.possessions} posesiones por equipo.</p>
      </div>
      {g.events.length > 0 && <Replay key={saveId + ':' + id} game={g} />}
      <section className="panel"><h2>Comparativa</h2><TeamCompare home={toBox(g.home)} away={toBox(g.away)} /></section>
      <Box side={g.home} />
      <Box side={g.away} />
    </div>
  );
}
