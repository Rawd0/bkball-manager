import { useState } from 'react';
import { clubVars, longDate } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

interface Line {
  playerId: string; name: string; min: number; pts: number; fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number; pf: number; plusMinus: number; pir: number; started: boolean;
}
interface Side { pts: number; quarters: number[]; possessions: number; players: Line[]; club: { id: string; name: string; short: string; color: string } }
interface Game { id: string; date: string; home: Side; away: Side; periods: number; events: { period: number; clock: number; teamId: string; text: string; score: [number, number] }[] }

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function Box({ side }: { side: Side }) {
  const players = [...side.players].filter(l => l.min > 0).sort((a, b) => Number(b.started) - Number(a.started) || b.min - a.min);
  const dnp = side.players.filter(l => l.min === 0);
  const sum = (k: keyof Line) => side.players.reduce((s, l) => s + (l[k] as number), 0);
  return (
    <section className="panel" style={clubVars(side.club.color)}>
      <h2 className="box-title"><span className="swatch" style={{ background: side.club.color }} />{side.club.name} <b>{side.pts}</b></h2>
      <div className="scroll">
        <table className="grid box">
          <thead><tr><th className="l">Jugador</th><th className="r">Min</th><th className="r">Pts</th><th className="r">T2</th><th className="r">T3</th><th className="r">TL</th><th className="r">RO</th><th className="r">RD</th><th className="r">Ast</th><th className="r">Rob</th><th className="r">Pér</th><th className="r">Tap</th><th className="r">FC</th><th className="r">+/−</th><th className="r">Val</th></tr></thead>
          <tbody>
            {players.map(l => (
              <tr key={l.playerId} className={l.started ? 'starter' : ''}>
                <td className="l"><a href={'#/jugador/' + l.playerId}>{l.name}</a></td>
                <td className="r">{l.min}</td><td className="r strong">{l.pts}</td>
                <td className="r">{l.fg2m}/{l.fg2a}</td><td className="r">{l.fg3m}/{l.fg3a}</td><td className="r">{l.ftm}/{l.fta}</td>
                <td className="r">{l.oreb}</td><td className="r">{l.dreb}</td><td className="r">{l.ast}</td><td className="r">{l.stl}</td>
                <td className="r">{l.tov}</td><td className="r">{l.blk}</td><td className="r">{l.pf}</td>
                <td className={'r ' + (l.plusMinus >= 0 ? '' : 'neg')}>{l.plusMinus > 0 ? '+' : ''}{l.plusMinus}</td>
                <td className="r strong">{l.pir}</td>
              </tr>
            ))}
            <tr className="totals">
              <td className="l">Totales</td><td /><td className="r">{side.pts}</td>
              <td className="r">{sum('fg2m')}/{sum('fg2a')}</td><td className="r">{sum('fg3m')}/{sum('fg3a')}</td><td className="r">{sum('ftm')}/{sum('fta')}</td>
              <td className="r">{sum('oreb')}</td><td className="r">{sum('dreb')}</td><td className="r">{sum('ast')}</td><td className="r">{sum('stl')}</td>
              <td className="r">{sum('tov')}</td><td className="r">{sum('blk')}</td><td className="r">{sum('pf')}</td><td /><td className="r">{sum('pir')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {dnp.length > 0 && <p className="muted legend">No jugaron: {dnp.map(l => l.name).join(', ')}.</p>}
    </section>
  );
}

export function GamePage({ id }: { id: string }) {
  const { saveId } = useGame();
  const { data: g, error } = useLoad<Game>(`/api/saves/${saveId}/games/${id}`);
  const [filter, setFilter] = useState<'all' | 'score'>('all');
  if (!g) return <Loading error={error} />;
  const periods = g.home.quarters.map((_, i) => (i < 4 ? `${i + 1}º` : `PR${i - 3}`));
  const events = filter === 'all' ? g.events : g.events.filter(e => /anota|tiros libres/.test(e.text));
  return (
    <div className="game">
      <div className="scoreboard">
        <div className="sb-team" style={clubVars(g.home.club.color)}><span className="crest-badge">{g.home.club.short}</span><a href={'#/club/' + g.home.club.id}>{g.home.club.name}</a></div>
        <div className="sb-score"><b>{g.home.pts}</b><i>–</i><b>{g.away.pts}</b></div>
        <div className="sb-team right" style={clubVars(g.away.club.color)}><a href={'#/club/' + g.away.club.id}>{g.away.club.name}</a><span className="crest-badge">{g.away.club.short}</span></div>
        <table className="sb-q">
          <thead><tr><th />{periods.map(p => <th key={p}>{p}</th>)}</tr></thead>
          <tbody>
            <tr><td>{g.home.club.short}</td>{g.home.quarters.map((q, i) => <td key={i}>{q}</td>)}</tr>
            <tr><td>{g.away.club.short}</td>{g.away.quarters.map((q, i) => <td key={i}>{q}</td>)}</tr>
          </tbody>
        </table>
        <p className="sb-date">{longDate(g.date)}. {g.home.possessions} posesiones por equipo.</p>
      </div>
      <Box side={g.home} />
      <Box side={g.away} />
      {g.events.length > 0 && (
        <section className="panel pbp">
          <div className="row-between">
            <h2>Jugada a jugada</h2>
            <div className="tabs">
              <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>Todo</button>
              <button className={filter === 'score' ? 'on' : ''} onClick={() => setFilter('score')}>Solo canastas</button>
            </div>
          </div>
          <ol>
            {events.map((e, i) => (
              <li key={i} className={e.teamId === g.home.club.id ? 'h' : 'a'}>
                <span className="pbp-t">{e.period <= 4 ? `${e.period}C` : `PR${e.period - 4}`} {clock(e.clock)}</span>
                <span className="pbp-s">{e.score[0]}-{e.score[1]}</span>
                <span>{e.text}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
