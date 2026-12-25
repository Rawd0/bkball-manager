import './Competition.css';
import { useState } from 'react';
import { compShort, fixtureLabel, longDate, shortDate, type FixtureView } from '../api';
import { useGame } from '../App';
import { ClubLink, Crest, Loading, useLoad } from './shared';

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «Cuartos de final» en vez de «Copa del Rey, cuartos de final»: la competición ya va en la etiqueta */
const noComp = (f: FixtureView) => { const t = fixtureLabel(f); return t.startsWith(f.compName + ', ') ? t.slice(f.compName.length + 2) : t; };

type View = 'mes' | 'lista' | 'liga';
const remembered = (): View => { try { const v = localStorage.getItem('bkball.calendario'); return v === 'lista' || v === 'liga' ? v : 'mes'; } catch { return 'mes'; } };

export function Calendar() {
  const { saveId, state } = useGame();
  const [view, setView] = useState<View>(remembered);
  const show = (v: View) => { setView(v); try { localStorage.setItem('bkball.calendario', v); } catch { /* sin almacenamiento */ } };
  const all = view === 'liga';
  const [league, setLeague] = useState(state.club!.league.id);
  const { data, error } = useLoad<FixtureView[]>(`/api/saves/${saveId}/fixtures${all ? '?all=1&comp=liga&league=' + league : ''}`, [state.date, all, league]);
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
        {!all && <td className="l"><span className={'chip c-' + f.comp} title={fixtureLabel(f)}>{compShort(f.comp, state.country)}</span></td>}
        {!all && <td className="l muted">{shortDate(f.date)}</td>}
        <td className="r"><span className="fx-team"><ClubLink club={f.home} /><Crest club={f.home} size="xs" /></span></td>
        <td className="c score">
          {r ? <a href={'#/partido/' + r.gameId} className={'res ' + outcome}>{r.home} – {r.away}{r.ot ? ' (pr.)' : ''}</a> : <span className="muted">vs</span>}
        </td>
        <td className="l"><span className="fx-team away"><Crest club={f.away} size="xs" /><ClubLink club={f.away} /></span></td>
        {!all && <td className="l muted small hide-sm">{cap(noComp(f))}{f.neutral ? ' (pista neutral)' : ''}</td>}
      </tr>
    );
  };
  return (
    <div className="schedule">
      <div className="page-head row-between">
        <h1>Calendario</h1>
        <div className="tabs" role="tablist" aria-label="Vista">
          {([['mes', 'Mes'], ['lista', 'Lista'], ['liga', 'Toda la liga']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => show(k)}>{l}</button>)}
        </div>
      </div>
      {view === 'mes' && <Month list={data} today={state.date} clubId={club.id} nextId={state.nextFixture?.id} />}
      {view === 'lista' && (
        <section className="fx-flat">
          <table className="grid fx mine"><tbody>{data.map(row)}</tbody></table>
        </section>
      )}
      {all && state.leagues.length > 1 && (
        <div className="tabs cal-league" role="group" aria-label="Liga">
          {state.leagues.map(l => <button key={l.id} aria-pressed={league === l.id} className={league === l.id ? 'on' : ''} onClick={() => setLeague(l.id)}>{l.name}</button>)}
        </div>
      )}
      {all && (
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

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Un mes entero: rival, competición y resultado de cada día */
function Month({ list, today, clubId, nextId }: { list: FixtureView[]; today: string; clubId: string; nextId?: string }) {
  const { country } = useGame().state;
  const [ym, setYm] = useState(today.slice(0, 7));
  const seasonMonths = [...new Set([today.slice(0, 7), ...list.map(f => f.date.slice(0, 7))])].sort();
  const at = Math.max(0, seasonMonths.indexOf(ym));
  const first = new Date(ym + '-01T12:00:00Z'), start = new Date(first);
  start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); return iso(d); }).filter((d, i, a) => i < 35 || a[35].slice(0, 7) === ym);
  const byDay = new Map(list.map(f => [f.date, f]));
  const month = list.filter(f => f.date.startsWith(ym));
  const won = month.filter(f => f.result && (f.home.id === clubId ? f.result.home > f.result.away : f.result.away > f.result.home)).length, played = month.filter(f => f.result).length;
  return (
    <section className="panel month">
      <div className="month-head">
        <button className="btn" onClick={() => setYm(seasonMonths[at - 1])} disabled={at === 0} aria-label="Mes anterior">‹</button>
        <h2>{MONTHS[Number(ym.slice(5, 7)) - 1]} {ym.slice(0, 4)}</h2>
        <button className="btn" onClick={() => setYm(seasonMonths[at + 1])} disabled={at === seasonMonths.length - 1} aria-label="Mes siguiente">›</button>
        <span className="muted">{month.length === 0 ? 'Sin partidos' : `${month.length} ${month.length === 1 ? 'partido' : 'partidos'}${played ? `: ${won} ${won === 1 ? 'ganado' : 'ganados'} y ${played - won} ${played - won === 1 ? 'perdido' : 'perdidos'}` : ''}`}</span>
        {ym !== today.slice(0, 7) && <button className="link" onClick={() => setYm(today.slice(0, 7))}>Ir a hoy</button>}
      </div>
      <ol className="month-grid">
        {DAYS.map(d => <li key={d} className="month-dow" aria-hidden="true">{d}</li>)}
        {cells.map(d => {
          const f = byDay.get(d), home = f?.home.id === clubId, opp = f && (home ? f.away : f.home), r = f?.result;
          const win = r && (home ? r.home > r.away : r.away > r.home);
          const body = f && opp && (
            <>
              <Crest club={opp} size="sm" />
              <span className="md-opp">{f.neutral ? 'vs' : home ? 'vs' : 'en'} <b>{opp.name}</b><i>{opp.short}</i></span>
              {r ? <strong className={win ? 'w' : 'l'}>{home ? r.home : r.away}-{home ? r.away : r.home}</strong> : <em className={'chip c-' + f.comp}>{compShort(f.comp, country)}</em>}
            </>
          );
          return (
            <li key={d} className={[d.slice(0, 7) === ym ? '' : 'out', d === today ? 'now' : '', d < today ? 'past' : '', f ? 'game' : '', f?.id === nextId ? 'next' : ''].join(' ')} aria-current={d === today ? 'date' : undefined}>
              <time dateTime={d} aria-label={longDate(d)}>{Number(d.slice(8))}</time>
              {f && (r ? <a className="md" href={'#/partido/' + r.gameId} title={`${cap(fixtureLabel(f))}: ${f.home.name} ${r.home}-${r.away} ${f.away.name}`}>{body}</a>
                : <a className="md" href={'#/club/' + opp!.id} title={`${cap(fixtureLabel(f))}: ${f.home.name} contra ${f.away.name}`}>{body}</a>)}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
