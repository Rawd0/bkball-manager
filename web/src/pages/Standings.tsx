import './Competition.css';
import { useGame } from '../App';
import { useEffect, useState } from 'react';
import { Loading, useLoad, useSort } from './shared';

interface Row { clubId: string; name: string; short: string; color: string; gp: number; w: number; l: number; pf: number; pa: number; diff: number; streak: string; last5: string }
interface SeriesV {
  id: string; stage: 'QF' | 'SF' | 'F'; bestOf: number; winsHigh: number; winsLow: number; winner?: string;
  high: { id: string; name: string; short: string }; low: { id: string; name: string; short: string };
}
interface Leader { id: string; name: string; team: string; value: number }

const STAGE = { QF: 'Cuartos de final', SF: 'Semifinales', F: 'Final' };

interface AwardV { key: string; label: string; playerId: string | null; name: string; detail: string; club: { id: string; short: string; color: string }; mine: boolean }
interface AwardsV { seasons: { season: number; label: string; awards: AwardV[] }[] }

/** Premios de la liga: la temporada más reciente arriba y las anteriores plegadas */
function Awards({ data }: { data: AwardsV }) {
  if (!data.seasons.length) return null;
  const block = (awards: AwardV[]) => {
    const five = awards.filter(a => a.key === 'quinteto');
    const solo = awards.filter(a => a.key !== 'quinteto');
    const who = (a: AwardV) => (
      <span className={a.mine ? 'aw-mine' : ''}>
        {a.playerId ? <a href={'#/jugador/' + a.playerId}>{a.name}</a> : a.name} <small className="muted">{a.club.short}</small>
      </span>
    );
    return (
      <dl className="awards">
        {solo.map(a => <div key={a.key}><dt>{a.label}</dt><dd>{who(a)}<small>{a.detail}</small></dd></div>)}
        {five.length > 0 && <div><dt>Quinteto ideal</dt><dd className="aw-five">{five.map(a => <span key={a.playerId ?? a.name}>{who(a)}</span>)}</dd></div>}
      </dl>
    );
  };
  const [last, ...older] = data.seasons;
  return (
    <section className="panel">
      <h2>Premios {last.label}</h2>
      {block(last.awards)}
      {older.map(s => (
        <details key={s.season}>
          <summary>Premios {s.label}</summary>
          {block(s.awards)}
        </details>
      ))}
    </section>
  );
}

interface FebV {
  season: number; rounds: number;
  table: { short: string; name: string; color: string; gp: number; w: number; l: number; pf: number; pa: number; diff: number }[];
  champion: string | null; promoted: string[];
  finalFour: { semis: { a: string; b: string; x: number; y: number }[]; final: { a: string; b: string; x: number; y: number } } | null;
  past: { season: number; champion: string; promoted: string[] }[];
}

/** Primera FEB (simulada): clasificación, Final Four y ascensos */
function Feb() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<FebV>(`/api/saves/${saveId}/feb`, [state.date]);
  const s = useSort((data?.table ?? []).map((r, i) => ({ ...r, rank: i + 1 })));
  if (!data) return <Loading error={error} />;
  const g = (m: { a: string; b: string; x: number; y: number }) => <li key={m.a + m.b}><span className={m.x > m.y ? 'strong' : ''}>{m.a}</span> {m.x}-{m.y} <span className={m.y > m.x ? 'strong' : ''}>{m.b}</span></li>;
  return (
    <div className="standings-grid">
      <section className="panel">
        <div className="scroll">
          <table className="grid table-league">
            <thead><tr>{s.th('#', 'rank', r => -r.rank)}{s.th('Equipo', 'name', r => r.name, 'l')}{s.th('PJ', 'gp', r => r.gp)}{s.th('V', 'w', r => r.w)}{s.th('D', 'l', r => r.l)}{s.th('PF', 'pf', r => r.pf)}{s.th('PC', 'pa', r => r.pa)}{s.th('Dif', 'diff', r => r.diff)}</tr></thead>
            <tbody>
              {s.rows.map(r => (
                <tr key={r.short} className={s.sorted ? '' : [r.rank === 1 ? 'cut' : '', r.rank === 5 ? 'cut' : '', r.rank === data.table.length - 2 ? 'cut-down' : ''].join(' ')}>
                  <td className="r">{r.rank}</td>
                  <td className="l"><span className="swatch" style={{ background: r.color }} />{r.name}</td>
                  <td className="r">{r.gp}</td><td className="r strong">{r.w}</td><td className="r">{r.l}</td>
                  <td className="r">{r.pf}</td><td className="r">{r.pa}</td>
                  <td className={'r ' + (r.diff >= 0 ? 'pos-n' : 'neg')}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted legend">El primero sube directo a la Liga Endesa; del 2.º al 5.º juegan la Final Four por la otra plaza. Los resultados se simulan al ritmo de la Liga Endesa (jornada {data.rounds} de 34).</p>
      </section>
      <aside>
        <section className="panel">
          <h2>Ascenso</h2>
          {data.finalFour ? (
            <>
              <p>Campeón de liga: <strong>{data.champion}</strong>.</p>
              <h3 className="sub">Final Four</h3>
              <ul className="plain">{data.finalFour.semis.map(g)}</ul>
              <h3 className="sub">Final</h3>
              <ul className="plain">{g(data.finalFour.final)}</ul>
              <p>Suben: <strong>{data.promoted.join(' y ')}</strong>.</p>
            </>
          ) : <p className="muted">Se decide al acabar la liga regular.</p>}
          {data.past.length > 0 && (
            <>
              <h3 className="sub">Ascensos anteriores</h3>
              <ul className="plain">{data.past.map(p => <li key={p.season}>{p.season}-{String((p.season + 1) % 100).padStart(2, '0')}: {p.promoted.join(' y ')}</li>)}</ul>
            </>
          )}
        </section>
      </aside>
    </div>
  );
}

export function Standings() {
  const wanted = () => (new URLSearchParams(location.hash.split('?')[1] ?? '').get('liga') === 'feb' ? 'feb' : 'acb');
  const [league, setLeague] = useState<'acb' | 'feb'>(wanted);
  useEffect(() => {
    const on = () => { if (location.hash.startsWith('#/clasificacion')) setLeague(wanted()); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <div>
      <div className="page-head row-between">
        <h1>Clasificación</h1>
        <div className="tabs" role="tablist" aria-label="Liga">
          <button role="tab" aria-selected={league === 'acb'} className={league === 'acb' ? 'on' : ''} onClick={() => setLeague('acb')}>Liga Endesa</button>
          <button role="tab" aria-selected={league === 'feb'} className={league === 'feb' ? 'on' : ''} onClick={() => setLeague('feb')}>Primera FEB</button>
        </div>
      </div>
      {league === 'acb' ? <Acb /> : <Feb />}
    </div>
  );
}

function Acb() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<{ table: Row[]; series: SeriesV[]; userClubId: string }>(`/api/saves/${saveId}/standings`, [state.date]);
  const { data: awards } = useLoad<AwardsV>(`/api/saves/${saveId}/awards`, [state.date]);
  const { data: leaders } = useLoad<Record<'pts' | 'reb' | 'ast' | 'pir', Leader[]>>(`/api/saves/${saveId}/leaders`, [state.date]);
  const s = useSort((data?.table ?? []).map((r, i) => ({ ...r, rank: i + 1 })));
  if (!data) return <Loading error={error} />;
  const n = data.table.length;
  const place = data.table.findIndex(r => r.clubId === data.userClubId);
  const us = data.table[place];
  return (
    <div>
      {us && (
        <div className="fixture-banner">
          <h2>{place + 1}.º {us.name}</h2>
          <strong>{us.w} victorias y {us.l} derrotas</strong>
          <span>Últimos cinco en liga: {us.last5 || 'Sin partidos'}</span>
        </div>
      )}
      <div className="standings-grid">
        <section className="panel">
          <div className="scroll">
            <table className="grid table-league">
              <thead>
                <tr>{s.th('#', 'rank', r => -r.rank)}{s.th('Equipo', 'name', r => r.name, 'l')}{s.th('PJ', 'gp', r => r.gp)}{s.th('V', 'w', r => r.w)}{s.th('D', 'l', r => r.l)}{s.th('PF', 'pf', r => r.pf)}{s.th('PC', 'pa', r => r.pa)}{s.th('Dif', 'diff', r => r.diff)}{s.th('Últimos', 'last5', r => r.last5.split('').filter(c => c === 'V').length, 'l', 'Ordena por victorias en los últimos cinco')}</tr>
              </thead>
              <tbody>
                {s.rows.map(r => (
                  <tr key={r.clubId} className={[r.clubId === data.userClubId ? 'starter' : '', !s.sorted && r.rank === 8 ? 'cut' : '', !s.sorted && r.rank === n - 2 ? 'cut-down' : ''].join(' ')}>
                    <td className="r">{r.rank}</td>
                    <td className="l"><span className="swatch" style={{ background: r.color }} /><a href={'#/club/' + r.clubId}>{r.name}</a></td>
                    <td className="r">{r.gp}</td>
                    <td className="r strong">{r.w}</td>
                    <td className="r">{r.l}</td>
                    <td className="r">{r.pf}</td>
                    <td className="r">{r.pa}</td>
                    <td className={'r ' + (r.diff >= 0 ? 'pos-n' : 'neg')}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
                    <td className="l form">{r.last5.split('').map((c, k) => <i key={k} className={c === 'V' ? 'w' : 'l'}>{c}</i>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted legend">Los 8 primeros juegan los playoffs; los 2 últimos descienden.</p>
        </section>
        <aside>
          {data.series.length > 0 && (
            <section className="panel bracket">
              <h2>Playoffs</h2>
              {(['QF', 'SF', 'F'] as const).map(st => {
                const list = data.series.filter(s => s.stage === st);
                if (!list.length) return null;
                return (
                  <div key={st} className="bracket-stage">
                    <h3>{STAGE[st]} <small className="muted">al mejor de {list[0].bestOf}</small></h3>
                    {list.map(s => (
                      <div key={s.id} className="series">
                        <span className={s.winner === s.high.id ? 'strong' : s.winner ? 'muted' : ''}>{s.high.name}</span><b>{s.winsHigh}</b>
                        <span className={s.winner === s.low.id ? 'strong' : s.winner ? 'muted' : ''}>{s.low.name}</span><b>{s.winsLow}</b>
                      </div>
                    ))}
                  </div>
                );
              })}
            </section>
          )}
          {leaders && (
            <section className="panel leaders">
              <h2>Líderes por partido</h2>
              {([['pir', 'Valoración'], ['pts', 'Puntos'], ['reb', 'Rebotes'], ['ast', 'Asistencias']] as const).map(([k, label]) => (
                <div key={k}>
                  <h3>{label}</h3>
                  <ol>
                    {leaders[k].slice(0, 5).map(l => <li key={l.id}><a href={'#/jugador/' + l.id}>{l.name}</a> <small className="muted">{l.team}</small><b>{l.value}</b></li>)}
                  </ol>
                </div>
              ))}
              {leaders.pts.length === 0 && <p className="muted">Aún no se ha jugado ninguna jornada.</p>}
            </section>
          )}
          {awards && <Awards data={awards} />}
        </aside>
      </div>
    </div>
  );
}
