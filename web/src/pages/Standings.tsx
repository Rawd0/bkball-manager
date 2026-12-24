import './Competition.css';
import { useGame } from '../App';
import { useEffect, useState } from 'react';
import { useWidth } from './MatchCharts';
import { Crest, Loading, useLoad, useSort } from './shared';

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
                  <td className="l"><Crest club={r} size="xs" />{r.name}</td>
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

interface Evolution { rounds: number[]; clubs: { id: string; name: string; short: string; color: string; places: number[] }[] }

/** Lo que ha subido o bajado desde la jornada anterior */
function Move({ places }: { places?: number[] }) {
  if (!places || places.length < 2) return null;
  const d = places.at(-2)! - places.at(-1)!;
  if (!d) return <span className="mv0" title="Igual que la jornada anterior">=</span>;
  return <span className={d > 0 ? 'mvup' : 'mvdn'} title={`${d > 0 ? 'Sube' : 'Baja'} ${Math.abs(d)} ${Math.abs(d) === 1 ? 'puesto' : 'puestos'}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>;
}

/** Puesto de cada club tras cada jornada: el tuyo y otro a elegir, sobre el resto en gris */
function EvolutionChart({ data, mine }: { data: Evolution; mine: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [other, setOther] = useState(() => data.clubs.filter(c => c.id !== mine).sort((a, b) => (a.places.at(-1) ?? 18) - (b.places.at(-1) ?? 18))[0]?.id ?? '');
  const [at, setAt] = useState<number | null>(null);
  const n = data.clubs.length, last = data.rounds.length - 1;
  const H = 300, L = 30, R = 46, T = 12, B = 24;
  const X = (i: number) => L + (i / Math.max(1, last)) * Math.max(1, w - L - R), Y = (p: number) => T + ((p - 1) / Math.max(1, n - 1)) * (H - T - B);
  const me = data.clubs.find(c => c.id === mine), rival = data.clubs.find(c => c.id === other);
  const path = (ps: number[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p).toFixed(1)}`).join('');
  const i = at ?? last, every = Math.max(1, Math.ceil(data.rounds.length / Math.max(1, Math.floor((w - L - R) / 34))));
  if (data.rounds.length < 2) return null;
  return (
    <section className="panel evo">
      <div className="row-between"><h2>Jornada a jornada</h2>
        <label className="evo-pick"><span>Comparar con</span><select value={other} onChange={e => setOther(e.target.value)}>{data.clubs.filter(c => c.id !== mine).sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
      <p className="evo-read" aria-live="polite">Jornada {data.rounds[i]}: {me && <><i style={{ background: 'var(--club)' }} />{me.name}, {me.places[i]}.º</>}{rival && <><i className="alt" />{rival.name}, {rival.places[i]}.º</>}</p>
      <div ref={ref}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label={`Puesto en la liga tras cada jornada. ${me ? `${me.name} empezó ${me.places[0]}.º y va ${me.places[last]}.º` : ''}${rival ? `; ${rival.name}, ${rival.places[last]}.º` : ''}.`} tabIndex={0}
            onPointerLeave={() => setAt(null)} onPointerMove={e => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setAt(Math.max(0, Math.min(last, Math.round(((x - L) / Math.max(1, w - L - R)) * last)))); }}
            onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAt(v => Math.max(0, Math.min(last, (v ?? last) + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
            {[1, 4, 8, 12, 16, n].filter((v, k, a) => a.indexOf(v) === k).map(p => <g key={p}><line x1={L} x2={w - R} y1={Y(p)} y2={Y(p)} className="fc-grid" /><text x={L - 8} y={Y(p) + 4} textAnchor="end">{p}</text></g>)}
            <line x1={L} x2={w - R} y1={Y(8.5)} y2={Y(8.5)} className="evo-cut" /><line x1={L} x2={w - R} y1={Y(n - 1.5)} y2={Y(n - 1.5)} className="evo-cut down" />
            {data.rounds.map((r, k) => (k % every === 0 || k === last) && <text key={r} x={X(k)} y={H - 6} textAnchor="middle">{r}</text>)}
            {data.clubs.filter(c => c.id !== mine && c.id !== other).map(c => <path key={c.id} d={path(c.places)} className="evo-bg" />)}
            {rival && <g><path d={path(rival.places)} className="evo-line alt" /><circle cx={X(last)} cy={Y(rival.places[last])} r={4.5} className="evo-dot alt" /><text x={X(last) + 9} y={Y(rival.places[last]) + 4} className="evo-name">{rival.short}</text></g>}
            {me && <g><path d={path(me.places)} className="evo-line" /><circle cx={X(last)} cy={Y(me.places[last])} r={4.5} className="evo-dot" /><text x={X(last) + 9} y={Y(me.places[last]) + 4} className="evo-name">{me.short}</text></g>}
            {at != null && <line x1={X(at)} x2={X(at)} y1={T} y2={H - B} className="fc-cross" />}
          </svg>
        )}
      </div>
      <p className="muted small">Por encima de la primera línea se juegan los playoffs; por debajo de la segunda se desciende.</p>
    </section>
  );
}

function Acb() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<{ table: Row[]; evolution: Evolution; series: SeriesV[]; userClubId: string }>(`/api/saves/${saveId}/standings`, [state.date]);
  const { data: awards } = useLoad<AwardsV>(`/api/saves/${saveId}/awards`, [state.date]);
  const { data: leaders } = useLoad<Record<'pts' | 'reb' | 'ast' | 'pir', Leader[]>>(`/api/saves/${saveId}/leaders`, [state.date]);
  const s = useSort((data?.table ?? []).map((r, i) => ({ ...r, rank: i + 1 })));
  if (!data) return <Loading error={error} />;
  const n = data.table.length;
  const moves = new Map(data.evolution.clubs.map(c => [c.id, c.places]));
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
                <tr>{s.th('#', 'rank', r => -r.rank)}{s.th('Equipo', 'name', r => r.name, 'l')}{s.th('PJ', 'gp', r => r.gp, 'r st-pj')}{s.th('V', 'w', r => r.w)}{s.th('D', 'l', r => r.l)}{s.th('PF', 'pf', r => r.pf, 'r st-pts')}{s.th('PC', 'pa', r => r.pa, 'r st-pts')}{s.th('Dif', 'diff', r => r.diff)}{s.th('Últimos', 'last5', r => r.last5.split('').filter(c => c === 'V').length, 'l', 'Ordena por victorias en los últimos cinco')}</tr>
              </thead>
              <tbody>
                {s.rows.map(r => (
                  <tr key={r.clubId} className={[r.clubId === data.userClubId ? 'starter' : '', !s.sorted && r.rank === 8 ? 'cut' : '', !s.sorted && r.rank === n - 2 ? 'cut-down' : ''].join(' ')}>
                    <td className="r">{r.rank}</td>
                    <td className="l st-team"><Crest club={r} size="xs" /><a href={'#/club/' + r.clubId}>{r.name}</a><Move places={moves.get(r.clubId)} /></td>
                    <td className="r st-pj">{r.gp}</td>
                    <td className="r strong">{r.w}</td>
                    <td className="r">{r.l}</td>
                    <td className="r st-pts">{r.pf}</td>
                    <td className="r st-pts">{r.pa}</td>
                    <td className={'r ' + (r.diff >= 0 ? 'pos-n' : 'neg')}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
                    <td className="l form">{r.last5.split('').map((c, k) => <i key={k} className={c === 'V' ? 'w' : 'l'}>{c}</i>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted legend">Los 8 primeros juegan los playoffs; los 2 últimos descienden.</p>
        </section>
        <div className="st-evo"><EvolutionChart data={data.evolution} mine={data.userClubId} /></div>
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
                    {leaders[k].slice(0, 5).map(l => <li key={l.id}><a href={'#/jugador/' + l.id}>{l.name}</a> <small className="muted">{l.team}</small><b>{l.value.toLocaleString('es-ES', { minimumFractionDigits: 1 })}</b></li>)}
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
