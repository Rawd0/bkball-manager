import './Competition.css';
import { useState } from 'react';
import { fixtureLabel, shortDate, type FixtureView } from '../api';
import { useGame } from '../App';
import { ClubLink, Loading, useLoad } from './shared';

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const CHIP: Record<string, string> = { liga: 'Liga', copa: 'Copa', super: 'Supercopa', EL: 'Euroliga', EC: 'Eurocup', BCL: 'BCL' };

export function Calendar() {
  const { saveId, state } = useGame();
  const [all, setAll] = useState(false);
  const { data, error } = useLoad<FixtureView[]>(`/api/saves/${saveId}/fixtures${all ? '?all=1&comp=liga' : ''}`, [state.date, all]);
  const club = state.club!;
  if (!data) return <Loading error={error} />;
  const rounds = new Map<string, FixtureView[]>();
  for (const f of data) {
    const key = f.phase === 'playoff' ? `Playoffs, ${shortDate(f.date)}` : `Jornada ${f.round}`;
    rounds.set(key, [...(rounds.get(key) ?? []), f]);
  }
  const next = data.find(f => f.id === state.nextFixture?.id);
  const row = (f: FixtureView) => {
    const mine = f.home.id === club.id || f.away.id === club.id;
    const r = f.result;
    let outcome = '';
    if (r && mine) {
      const us = f.home.id === club.id ? r.home : r.away;
      const them = f.home.id === club.id ? r.away : r.home;
      outcome = us > them ? 'win' : 'loss';
    }
    return (
      <tr key={f.id} className={next === f ? 'fx-next' : mine && all ? 'starter' : ''}>
        {!all && <td className="l"><span className={'chip c-' + f.comp} title={fixtureLabel(f)}>{CHIP[f.comp]}</span></td>}
        {!all && <td className="l muted">{shortDate(f.date)}</td>}
        <td className="r"><ClubLink club={f.home} /></td>
        <td className="c score">
          {r ? <a href={'#/partido/' + r.gameId} className={'res ' + outcome}>{r.home} – {r.away}{r.ot ? ' (pr.)' : ''}</a> : <span className="muted">vs</span>}
        </td>
        <td className="l"><ClubLink club={f.away} /></td>
        {!all && <td className="l muted small hide-sm">{cap(fixtureLabel(f).replace(/^(Euroliga|Eurocup|Basketball Champions League|Copa del Rey), /, ''))}{f.neutral ? ' (pista neutral)' : ''}</td>}
      </tr>
    );
  };
  return (
    <div className="schedule">
      <div className="page-head row-between">
        <h1>Calendario</h1>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={!all} className={!all ? 'on' : ''} onClick={() => setAll(false)}>Mi equipo</button>
          <button role="tab" aria-selected={all} className={all ? 'on' : ''} onClick={() => setAll(true)}>Toda la liga</button>
        </div>
      </div>
      {next && (
        <section className="fixture-banner">
          <div>
            <span>{state.live ? 'En directo' : 'Próximo partido'} — {shortDate(next.date)}</span>
            <h2>{next.home.name} contra {next.away.name}</h2>
            <span>{fixtureLabel(next)}{next.neutral ? ', pista neutral' : ''}</span>
          </div>
          <a href={state.live ? '#/directo' : '#/tactica'}>{state.live ? 'Al partido' : 'Preparar quinteto'}</a>
        </section>
      )}
      {!all ? (
        <section className="fx-flat">
          <table className="grid fx mine"><tbody>{data.map(row)}</tbody></table>
        </section>
      ) : (
        <div className="fixtures">
          {[...rounds].map(([label, list]) => (
            <section key={label} className="panel">
              <h2>{label} <small className="muted">{shortDate(list[0].date)}</small></h2>
              <table className="grid fx"><tbody>{list.map(row)}</tbody></table>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
