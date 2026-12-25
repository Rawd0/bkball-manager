import './Competition.css';
import './Youth.css';
import { useEffect, useState } from 'react';
import { avg, api, shortDate } from '../api';
import { useGame } from '../App';
import { Attr, Loading, PlayerAvatar, useLoad, useSort } from './shared';
import type { PlayerRow } from '../api';
import { LigaU, type UGame } from './LigaU';

type Row = PlayerRow & { potential: string; clubName?: string };
interface JuniorEd { season: number; champion: string; runnerUp: string; mvp: { id: string; name: string; club: string } | null; user?: { result: string; games: { stage: string; opp: string; us: number; them: number }[] } }

function YTable({ rows, actions }: { rows: Row[]; actions: (p: Row) => React.ReactNode }) {
  const s = useSort(rows);
  return (
    <div className="scroll">
      <table className="grid players">
        <thead><tr>{s.th('Pos', 'pos', p => p.pos, 'c')}{s.th('Jugador', 'name', p => p.name, 'l')}{s.th('Edad', 'age', p => p.age)}{s.th('Media', 'rating', (r => (r.rating == null ? null : Array.isArray(r.rating) ? (r.rating[0] + r.rating[1]) / 2 : r.rating)))}{s.th('Proyección', 'pot', p => p.potential, 'l opt')}{s.th('PJ', 'gp', p => p.gp, 'r opt')}{s.th('Min', 'min', p => p.min, 'r opt')}{s.th('Val', 'pir', p => p.pir, 'r opt')}<th /></tr></thead>
        <tbody>
          {s.rows.map(p => (
            <tr key={p.id}>
              <td className="c"><span className="pos">{p.pos}</span></td>
              <td className="l"><span className="player-label"><PlayerAvatar portrait={p.portrait} /><span><a className="strong" href={'#/jugador/' + p.id}>{p.name}</a><small className="only-sm muted">{p.potential}</small></span></span>{p.clubName && <span className="muted"> en {p.clubName}</span>}</td>
              <td className="r">{p.age}</td>
              <td className="r"><Attr v={p.rating} /></td>
              <td className="l opt">{p.potential}</td>
              <td className="r opt">{p.gp}</td><td className="r opt">{p.min ? avg(p.min) : '—'}</td><td className="r opt">{p.pir ? avg(p.pir) : '—'}</td>
              <td className="r actions">{actions(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type FilialRole = 'protagonista' | 'rotacion' | 'poco';
interface ULine { gp: number; min: number; pts: number; reb: number; ast: number; pir: number }
type Kid = Row & { u: ULine | null; change: number | null; role: FilialRole };
type YRow = Kid & { linked: boolean; debut: string | null; lastYear: boolean };
type FRow = Kid & { eligible: boolean; withFilial: boolean };
interface TeamV {
  name: string; stage: number; stageLabel: string; group: string | null; place: number | null; teams: number; record: { w: number; l: number };
  last: UGame | null; next: UGame | null; champion: string | null;
}
interface YouthView {
  max: number; loanMaxAge: number; u22: number; size: number; linkedMax: number; linked: number; room: number;
  team: TeamV | null; youth: YRow[]; young: FRow[]; loans: Row[]; director: number; facility: number;
  junior: { date: string; played: boolean; team: { id: string; name: string; pos: string; age: number; youth: boolean }[]; editions: JuniorEd[] };
}

const n1 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
type Tab = 'filial' | 'liga' | 'jovenes';
const tabsFor = (reserve: string): [Tab, string][] => [['filial', 'Filial'], ['liga', reserve], ['jovenes', 'Júnior y cedidos']];
const wanted = (): Tab => { const t = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab'); return t === 'liga' || t === 'jovenes' ? t : 'filial'; };

/** Quién es: retrato, puesto, edad, proyección y media con lo que ha cambiado este curso */
function Who({ p, tag }: { p: Kid; tag?: string }) {
  return (
    <div className="yl-who">
      <PlayerAvatar portrait={p.portrait} />
      <span><a href={'#/jugador/' + p.id}>{p.name}</a>{tag && <i className="yl-tag" style={{ fontStyle: 'normal' }}>{tag}</i>}<small>{p.pos}, {p.age} años. {p.potential}.{p.injury ? ` Lesionado, ${p.injury.daysLeft} días.` : ''}</small></span>
      <span className="yl-rate"><Attr v={p.rating} />{p.change != null && Math.abs(p.change) >= 0.1 && <small className={p.change < 0 ? 'down' : ''} title="Lo que ha cambiado su media esta temporada">{p.change > 0 ? '+' : ''}{n1(p.change)}</small>}</span>
    </div>
  );
}
function UStats({ u, none }: { u: ULine | null; none: string }) {
  if (!u) return <p className="yl-none">{none}</p>;
  return <dl className="yl-stats" aria-label="Medias con el filial">{([['PJ', String(u.gp)], ['Min', n1(u.min)], ['Pts', n1(u.pts)], ['Reb', n1(u.reb)], ['Val', n1(u.pir)]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export function Youth() {
  const { saveId, state, notify, refresh } = useGame();
  const [tab, setTab] = useState<Tab>(wanted);
  useEffect(() => {
    const on = () => { if (location.hash.startsWith('#/cantera')) setTab(wanted()); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const { data, error, reload } = useLoad<YouthView>(`/api/saves/${saveId}/youth`, [state.date]);
  const [loanFor, setLoanFor] = useState<Row | null>(null);
  const [targets, setTargets] = useState<{ id: string; name: string; league: string; accepts: boolean; minutes: number }[]>([]);
  if (!data) return <Loading error={error} />;
  const act = async (action: string, p: Row, extra: { clubId?: string; role?: FilialRole } = {}, ask?: string) => {
    if (ask && !confirm(ask)) return;
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/youth/action`, { action, playerId: p.id, ...extra }); notify(r.message); setLoanFor(null); reload(); refresh(); }
    catch (e) { notify((e as Error).message); reload(); }
  };
  const openLoan = async (p: Row) => {
    setLoanFor(p);
    setTargets(await api.get(`/api/saves/${saveId}/youth/loan-targets/${p.id}`));
  };
  const loanBtn = (p: Row) => p.age <= data.loanMaxAge && <button className="link" onClick={() => openLoan(p)}>Ceder</button>;
  const minutes = (p: Kid) => (
    <label className="yl-min"><span>Minutos</span>
      <select value={p.role} aria-label={`Minutos de ${p.name} en el filial`} onChange={e => act('role', p, { role: e.target.value as FilialRole })}>
        <option value="protagonista">Protagonista</option><option value="rotacion">Se los gana</option><option value="poco">Pocos</option>
      </select>
    </label>
  );
  const t = data.team, us = (g: UGame) => { const home = g.home.id === state.club!.id; return { opp: home ? g.away : g.home, home, score: g.result && `${home ? g.result.home : g.result.away}-${home ? g.result.away : g.result.home}` }; };
  return (
    <div className="management youth">
      <div className="page-head row-between">
        <h1>Cantera y filial</h1>
        <div className="tabs" role="tablist" aria-label="Apartado">
          {tabsFor(state.country.reserve).filter(([k]) => k !== 'liga' || t).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); history.replaceState(null, '', '#/cantera' + (k === 'filial' ? '' : '?tab=' + k)); }}>{l}</button>)}
        </div>
      </div>
      {t && tab !== 'jovenes' && (
        <div className="fixture-banner">
          <h2>{t.name}</h2>
          <strong>{t.champion && t.stage === 8 ? `Campeón: ${t.champion}` : t.place ? `${t.place}.º del grupo ${t.group}` : t.group ? `Grupo ${t.group}` : t.stageLabel}{t.record.w + t.record.l > 0 ? `, ${t.record.w}-${t.record.l}` : ''}</strong>
          <span className="yb-games">
            {t.last && (() => { const g = us(t.last); return t.last.gameId ? <a href={'#/partido/' + t.last.gameId}>Último: <b>{g.score}</b> {g.home ? 'ante' : 'en'} {g.opp.name}</a> : <span className="yb-next">Último: {g.score} {g.home ? 'ante' : 'en'} {g.opp.name}</span>; })()}
            {t.next && (() => { const g = us(t.next); return <span className="yb-next">Próximo: {shortDate(t.next.date)}, {t.next.neutral ? 'contra' : g.home ? 'en casa ante' : 'en la pista de'} {g.opp.name}</span>; })()}
          </span>
        </div>
      )}
      {loanFor && (
        <section className="panel loan-box">
          <div className="row-between"><h2>Ceder a {loanFor.name}</h2><button className="link" onClick={() => setLoanFor(null)}>Cerrar</button></div>
          <p className="muted">Se va hasta final de temporada y su sueldo lo paga el otro club. Solo aceptan los clubes que le ven sitio en su rotación; cuantos más minutos juegue, más crecerá.</p>
          {targets.some(x => x.accepts) ? (
            <div className="loan-list">
              {targets.filter(x => x.accepts).map(x => <button key={x.id} className="btn" onClick={() => act('loan', loanFor, { clubId: x.id })}><strong>{x.name}</strong><small>{x.league}, unos {x.minutes} minutos</small></button>)}
            </div>
          ) : targets.length > 0 && <p>Ahora mismo ningún club le ve sitio.</p>}
          {targets.some(x => x.accepts) && targets.some(x => !x.accepts) && <p className="muted small">No le ven sitio: {targets.filter(x => !x.accepts).map(x => x.name).join(', ')}.</p>}
        </section>
      )}
      {tab === 'liga' && t && <LigaU />}
      {tab === 'filial' && <>
        <section className="panel">
          <div className="row-between"><h2>Plantilla del filial ({data.youth.length})</h2><span className="muted small">Entrenan con el primer equipo: {data.linked} de {data.linkedMax}</span></div>
          <p className="muted">Los minutos los hacen crecer: da protagonismo a los que quieras que progresen. Los que entrenan con el primer equipo se pueden <a href="#/tactica/convocatoria">convocar</a> sin ocupar ficha y siguen jugando aquí. Cada verano llegan juveniles según la cantera (nivel {data.facility} de 5) y el director (calidad {data.director} de 20).</p>
          {data.youth.length === 0 ? <p className="muted">No hay juveniles ahora mismo. Llegan cada verano.</p> : (
            <ul className="yl">
              {data.youth.map(p => (
                <li key={p.id} className="yl-row">
                  <Who p={p} tag={p.lastYear ? 'Último año' : undefined} />
                  <UStats u={p.u} none={t ? 'Aún no ha jugado con el filial.' : `El filial no juega la ${state.country.reserve} esta temporada.`} />
                  <div className="yl-set">
                    {t && minutes(p)}
                    <label><input type="checkbox" checked={p.linked} disabled={!p.linked && data.linked >= data.linkedMax} onChange={e => act(e.target.checked ? 'link' : 'unlink', p)} /><span>Entrena con el primer equipo</span></label>
                  </div>
                  <div className="yl-act">
                    <button className="link" onClick={() => act('promote', p)} disabled={data.room <= 0} title={data.room <= 0 ? 'El primer equipo está completo' : undefined}>Subir</button>
                    {loanBtn(p)}
                    <button className="link danger" onClick={() => act('release', p, {}, `¿Dar de baja a ${p.name}? Quedará libre.`)}>Baja</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2>Jóvenes del primer equipo</h2>
          <p className="muted">Hasta los {data.u22} años pueden bajar a coger ritmo con el filial los días que no juega el primer equipo.</p>
          {data.young.length === 0 ? <p className="muted">No hay jugadores de {data.loanMaxAge} años o menos en el primer equipo.</p> : (
            <ul className="yl">
              {data.young.map(p => (
                <li key={p.id} className="yl-row">
                  <Who p={p} />
                  <UStats u={p.u} none={p.gp ? `Con el primer equipo: ${p.gp} partidos y ${n1(p.min)} minutos.` : 'Aún no ha jugado esta temporada.'} />
                  <div className="yl-set">
                    {p.eligible && <label><input type="checkbox" checked={p.withFilial} onChange={e => act(e.target.checked ? 'with' : 'without', p)} /><span>Juega también con el filial</span></label>}
                    {p.eligible && p.withFilial && minutes(p)}
                  </div>
                  <div className="yl-act">
                    {p.age <= data.u22 && <button className="link" onClick={() => act('demote', p)} title="Deja de ocupar ficha en el primer equipo">Pasarlo al filial</button>}
                    {loanBtn(p)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </>}
      {tab === 'jovenes' && <>
      <section className="panel">
        <h2>Cedidos</h2>
        {data.loans.length === 0 ? <p className="muted">No tienes jugadores cedidos.</p> : <YTable rows={data.loans} actions={() => null} />}
      </section>
      <section className="panel">
        <h2>{state.country.junior}</h2>
        <p className="muted">En mayo ({new Date(data.junior.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}) juegan los {state.leagues.length > 1 ? '32 mejores equipos júnior de las dos primeras divisiones' : 'equipos júnior de los clubes de la liga'}: jugadores de 18 años o menos, de la cantera y del primer equipo. Fase de grupos y eliminatorias a un partido. Los que juegan vuelven con algo más de nivel y de moral.</p>
        {data.junior.team.length ? (
          <p className="small">{data.junior.played ? 'Jugaron' : 'Tu equipo júnior'} ({data.junior.team.length}): {data.junior.team.map(p => `${p.name} (${p.pos}, ${p.age})`).join(', ')}.{data.junior.team.length < 8 && ' Con menos de 8, el equipo completa la lista con juveniles de nivel bajo y compite peor.'}</p>
        ) : <p className="small">No tienes jugadores de 18 años o menos: tu club no participaría.</p>}
        {data.junior.editions.length > 0 && (
          <div className="scroll"><table className="grid">
            <thead><tr><th className="l">Temporada</th><th className="l">Campeón</th><th className="l">Subcampeón</th><th className="l">MVP</th><th className="l">Tu club</th></tr></thead>
            <tbody>
              {data.junior.editions.map(e => (
                <tr key={e.season}>
                  <td className="l">{e.season}-{String((e.season + 1) % 100).padStart(2, '0')}</td><td className="l strong">{e.champion}</td><td className="l">{e.runnerUp}</td>
                  <td className="l">{e.mvp ? <a href={'#/jugador/' + e.mvp.id}>{e.mvp.name}</a> : '—'}</td>
                  <td className="l" title={e.user?.games.map(g => `${g.stage}: ${g.opp} ${g.us}-${g.them}`).join('\n')}>{e.user?.result ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
      </>}
    </div>
  );
}
