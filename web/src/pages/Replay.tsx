import { useEffect, useMemo, useRef, useState } from 'react';
import { clubVars } from '../api';
import { LiveCourt, type CourtHandle, type CourtTeam, type Lineups } from './LiveCourt';
import type { Game } from './GamePage';
import './Replay.css';

type Play = Game['events'][number];

function time(e: Play) {
  const period = e.period <= 4 ? e.period + 'C' : 'PR' + (e.period - 4);
  return period + ' ' + Math.floor(e.clock / 60) + ':' + String(e.clock % 60).padStart(2, '0');
}

export function Court({ game, index }: { game: Game; index: number }) {
  const event = game.events[index];
  const home = event.teamId === game.home.club.id;
  const attack = home ? game.home : game.away;
  const defense = home ? game.away : game.home;
  const previous = game.events[index - 1]?.score ?? [0, 0];
  const points = event.score[0] + event.score[1] - previous[0] - previous[1];
  const free = /libre/i.test(event.text);
  const deep = !free && (points === 3 || /triple|tres puntos/i.test(event.text));
  const wing = index % 2 ? 1 : -1;
  // Coordenadas ilustrativas en decímetros. El local ataca hacia la derecha.
  const x = free ? 222 : deep ? 197 : /rebote|mate|bandeja/i.test(event.text) ? 254 : 232;
  const y = 75 + wing * (free ? 0 : deep ? 32 : 16);
  const positions = [[x, y], [180, 75], [235, 13], [235, 137], [248, 75 - wing * 23]];
  const ballX = points > 0 ? 264 : x - 8;
  const ballY = points > 0 ? 75 : y - wing * 5;
  return (
    <svg className="court" viewBox="-6 -6 292 162" role="img"
      aria-label={'Posiciones aproximadas. Jugada de ' + attack.club.name + ' hacia la ' + (home ? 'derecha' : 'izquierda')}>
      <defs>
        <pattern id="parquet" width="54" height="12" patternUnits="userSpaceOnUse">
          <rect width="54" height="12" fill="#eac18a" />
          <path fill="#f3cf9e" d="M0 0h35v6H0zM12 6h32v6H12z" />
          <path stroke="#b48149" strokeWidth=".25" fill="none" d="M0 0h54M0 6h54M35 0v6M12 6v6" />
        </pattern>
      </defs>
      <g stroke="white" fill="none" strokeWidth="1">
        <rect width="280" height="150" fill="url(#parquet)" />
        <path d="M140 0v150" />
        <circle cx="140" cy="75" r="18" />
        {[0, 1].map(i => (
          <g key={i} transform={i ? 'translate(280 0) scale(-1 1)' : undefined}>
            <path d="M0 9h30a67.5 67.5 0 0 1 0 132H0" />
            <rect y="50.5" width="58" height="49" fill="#33485c" />
            <path d="M58 57a18 18 0 0 1 0 36M16 62a13 13 0 0 1 0 26M12 66v18" />
            <circle cx="16" cy="75" r="3" stroke="#ff924a" />
          </g>
        ))}
      </g>
      <g transform={home ? undefined : 'translate(280 0) scale(-1 1)'}>
        {points > 0 && <path d={`M${x} ${y} L264 75`} stroke="#17202b" strokeDasharray="3 2" />}
        {positions.map(([px, py], i) => (
          <g key={i} stroke="#17202b" strokeWidth="1">
            {i === 0 && <circle cx={px} cy={py} r="9" stroke="white" strokeWidth="2" fill="none" />}
            {[attack, defense].map((side, j) => {
              const dx = i === 0 && x > 245 ? 13 : 14;
              const cx = j ? px + dx : px;
              const cy = j && i === 0 && free ? 94 : py;
              return side === game.home
                ? <circle key={j} cx={cx} cy={cy} r="5.6" fill={side.club.color} />
                : <rect key={j} x={cx - 5} y={cy - 5} width="10" height="10" rx="1" fill={side.club.color} />;
            })}
          </g>
        ))}
        <g transform={`translate(${ballX} ${ballY})`} stroke="#47200d" strokeWidth=".65">
          <circle r="4" fill="#ff892b" />
          <path d="M-4 0h8M0 -4v8M-3 -3q3 3 0 6M3 -3q-3 3 0 6" fill="none" />
        </g>
      </g>
    </svg>
  );
}

export function Replay({ game }: { game: Game }) {
  const { events, home, away } = game;
  const [scoresOnly, setScoresOnly] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const scores = events.flatMap((e, i) => {
    const prev = events[i - 1]?.score ?? [0, 0];
    return e.score.some((v, k) => v > prev[k]) ? [i] : [];
  });
  const filtered = scoresOnly && scores.length > 0;
  const steps = filtered ? scores : events.map((_, i) => i);
  const cursor = Math.max(0, steps.indexOf(index));
  const current = steps[cursor];
  const play = events[current];
  const last = steps.length - 1;
  const next = steps[cursor + 1];
  // Los partidos con detalle de cada jugada se repiten en la pista nueva; los antiguos, con las posiciones ilustrativas
  const detailed = useMemo(() => events.some(e => e.d?.k === 'shot'), [events]);
  const court = useRef<CourtHandle>(null);
  const cast = useMemo(() => [home, away].map((s): CourtTeam => ({
    id: s.club.id, short: s.club.short, color: s.club.color, people: s.players.filter(p => p.min > 0 || p.started).map(p => ({ id: p.playerId, name: p.name, dorsal: s.dorsals?.[p.playerId] })),
  })), [home, away]);
  const lineups = useMemo(() => {
    let cur: Lineups = [[...(home.starters ?? [])], [...(away.starters ?? [])]];
    return events.map(e => {
      const d = e.d;
      if (d?.k === 'sub' && d.p && d.o) cur = cur.map(l => l.map(id => (id === d.o ? d.p! : id))) as Lineups;
      else if (d?.k === 'swap' && d.p && d.o) cur = cur.map(l => (l.includes(d.p!) ? l.map(id => (id === d.p ? d.o! : id === d.o ? d.p! : id)) : l)) as Lineups;
      return cur;
    });
  }, [events, home, away]);

  function seek(i: number) {
    setPlaying(false);
    setIndex(i);
  }

  useEffect(() => {
    if (!playing) return;
    if (next === undefined) {
      setPlaying(false);
      return;
    }
    const ms = detailed ? (court.current?.play(play, lineups[current], 0.8).ms ?? 1500) + 120 : 2200;
    const timer = window.setTimeout(() => setIndex(next), ms);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, next]);
  useEffect(() => {
    if (!playing && detailed) court.current?.show(play, lineups[current]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, playing, detailed]);

  useEffect(() => {
    const box = list.current;
    const row = box?.children[cursor];
    if (!box || !row) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0 || top + row.clientHeight > box.clientHeight) {
      box.scrollTop += top - box.clientHeight / 3;
    }
  }, [cursor, filtered]);

  return (
    <section className="panel replay">
      <div>
        <div className="row-between">
          <h2>Partido en 2D</h2>
          <span className="muted">Posiciones aproximadas</span>
        </div>
        <div className="replay-board">
          {[home, away].map((side, i) => (
            <span key={side.club.id} style={clubVars(side.club.color)}>
              <i />{side.club.short} <b>{play.score[i]}</b>
            </span>
          ))}
          <time>{time(play)}</time>
        </div>
        {detailed ? <LiveCourt ref={court} home={cast[0]} away={cast[1]} lineups={lineups[current]} caption={play.text} drawn={game.drawn} /> : <Court game={game} index={current} />}
        <p className="replay-caption" aria-live="polite">{play.text}</p>
        <div className="replay-track">
          <input type="range" min={0} max={last} value={cursor} aria-label="Jugada"
            aria-valuetext={time(play)} disabled={!last} onChange={e => seek(steps[Number(e.target.value)])} />
          {cursor + 1} de {steps.length}
        </div>
        <div className="replay-buttons">
          <button disabled={!cursor} onClick={() => seek(steps[cursor - 1])}>Anterior</button>
          <button disabled={!last} onClick={() => {
            if (cursor === last) setIndex(steps[0]);
            setPlaying(!playing);
          }}>{playing ? 'Pausar' : cursor === last ? 'Repetir' : 'Reproducir'}</button>
          <button disabled={cursor === last} onClick={() => seek(next)}>Siguiente</button>
        </div>
      </div>
      <div className="pbp">
        <div className="row-between">
          <h2>Jugada a jugada</h2>
          <div className="tabs">
            <button aria-pressed={!filtered} className={!filtered ? 'on' : ''} onClick={() => {
              seek(current);
              setScoresOnly(false);
            }}>Todo</button>
            <button aria-pressed={filtered} className={filtered ? 'on' : ''} disabled={!scores.length} onClick={() => {
              seek(scores.find(i => i >= current) ?? scores[scores.length - 1]);
              setScoresOnly(true);
            }}>Solo canastas</button>
          </div>
        </div>
        <ol ref={list}>
          {steps.map(i => {
            const e = events[i];
            return (
              <li key={i} style={clubVars(e.teamId === home.club.id ? home.club.color : away.club.color)}>
                <button aria-current={current === i} onClick={() => seek(i)}>
                  <span className="pbp-t">{time(e)}</span>
                  <span className="pbp-s">{e.score.join('–')}</span>
                  <span>{e.text}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
