import { useState } from 'react';
import { shortDate, type FixtureView } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

export function Calendar() {
  const { saveId, state } = useGame();
  const [all, setAll] = useState(false);
  const { data, error } = useLoad<FixtureView[]>(`/api/saves/${saveId}/fixtures${all ? '?all=1' : ''}`, [state.date]);
  const club = state.club!;
  if (!data) return <Loading error={error} />;
  const rounds = new Map<string, FixtureView[]>();
  for (const f of data) {
    const key = f.phase === 'playoff' ? `Playoffs, ${shortDate(f.date)}` : `Jornada ${f.round}`;
    rounds.set(key, [...(rounds.get(key) ?? []), f]);
  }
  return (
    <div>
      <div className="page-head row-between">
        <h1>Calendario</h1>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={!all} className={!all ? 'on' : ''} onClick={() => setAll(false)}>Mi equipo</button>
          <button role="tab" aria-selected={all} className={all ? 'on' : ''} onClick={() => setAll(true)}>Toda la liga</button>
        </div>
      </div>
      <div className="fixtures">
        {[...rounds].map(([label, list]) => (
          <section key={label} className={all ? 'panel' : 'fx-flat'}>
            {all && <h2>{label} <small className="muted">{shortDate(list[0].date)}</small></h2>}
            <table className="grid fx">
              <tbody>
                {list.map(f => {
                  const mine = f.home.id === club.id || f.away.id === club.id;
                  const r = f.result;
                  let outcome = '';
                  if (r && mine) {
                    const us = f.home.id === club.id ? r.home : r.away;
                    const them = f.home.id === club.id ? r.away : r.home;
                    outcome = us > them ? 'win' : 'loss';
                  }
                  return (
                    <tr key={f.id} className={mine && all ? 'starter' : ''}>
                      {!all && <td className="l muted">{f.phase === 'playoff' ? 'PO' : `J${f.round}`}</td>}
                      {!all && <td className="l muted">{shortDate(f.date)}</td>}
                      <td className="r"><a href={'#/club/' + f.home.id}>{f.home.name}</a></td>
                      <td className="c score">
                        {r ? <a href={'#/partido/' + r.gameId} className={'res ' + outcome}>{r.home} – {r.away}{r.ot ? ' (pr.)' : ''}</a> : <span className="muted">vs</span>}
                      </td>
                      <td className="l"><a href={'#/club/' + f.away.id}>{f.away.name}</a></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
