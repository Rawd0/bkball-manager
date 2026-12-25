import { ClubSummaryBar } from './ClubSummary';
import { useState } from 'react';
import { avg, api } from '../api';
import { useGame } from '../App';
import { Attr, Loading, PlayerAvatar, useLoad, useSort } from './shared';
import type { PlayerRow } from '../api';

type Row = PlayerRow & { potential: string; clubName?: string };
interface JuniorEd { season: number; champion: string; runnerUp: string; mvp: { id: string; name: string; club: string } | null; user?: { result: string; games: { stage: string; opp: string; us: number; them: number }[] } }
interface YouthView {
  max: number; loanMaxAge: number; youth: Row[]; young: Row[]; loans: Row[]; director: number; facility: number;
  junior: { date: string; played: boolean; team: { id: string; name: string; pos: string; age: number; youth: boolean }[]; editions: JuniorEd[] };
}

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

export function Youth() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<YouthView>(`/api/saves/${saveId}/youth`, [state.date]);
  const [loanFor, setLoanFor] = useState<Row | null>(null);
  const [targets, setTargets] = useState<{ id: string; name: string; league: string; accepts: boolean; minutes: number }[]>([]);
  if (!data) return <Loading error={error} />;
  const act = async (action: string, p: Row, clubId?: string, ask?: string) => {
    if (ask && !confirm(ask)) return;
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/youth/action`, { action, playerId: p.id, clubId }); notify(r.message); setLoanFor(null); reload(); refresh(); }
    catch (e) { notify((e as Error).message); }
  };
  const openLoan = async (p: Row) => {
    setLoanFor(p);
    setTargets(await api.get(`/api/saves/${saveId}/youth/loan-targets/${p.id}`));
  };
  const loanBtn = (p: Row) => p.age <= data.loanMaxAge && <button className="link" onClick={() => openLoan(p)}>Ceder</button>;
  return (
    <div className="management">
      <div className="page-head">
        <h1>Cantera y filial</h1>
        <p className="muted">
          Los jugadores de la cantera juegan en el filial: progresan con minutos y no ocupan plaza en el primer equipo (máximo {data.max}).
          Cada verano llegan juveniles nuevos; cuántos y lo buenos que son depende de las instalaciones de cantera (nivel {data.facility} de 5) y del director de cantera (calidad {data.director}/20).
        </p>
      </div>
      <ClubSummaryBar items={[['En el filial', data.youth.length], ['Cedidos', data.loans.length], ['Nivel de cantera', data.facility + ' de 5']]} />
      {loanFor && (
        <section className="panel loan-box">
          <div className="row-between"><h2>Ceder a {loanFor.name}</h2><button className="link" onClick={() => setLoanFor(null)}>Cerrar</button></div>
          <p className="muted">Se va hasta final de temporada y su sueldo lo paga el otro club. Solo aceptan los clubes que le ven sitio en su rotación; cuantos más minutos juegue, más crecerá.</p>
          {targets.some(t => t.accepts) ? (
            <div className="loan-list">
              {targets.filter(t => t.accepts).map(t => <button key={t.id} className="btn" onClick={() => act('loan', loanFor, t.id)}><strong>{t.name}</strong><small>{t.league}, unos {t.minutes} minutos</small></button>)}
            </div>
          ) : targets.length > 0 && <p>Ahora mismo ningún club le ve sitio.</p>}
          {targets.some(t => t.accepts) && targets.some(t => !t.accepts) && <p className="muted small">No le ven sitio: {targets.filter(t => !t.accepts).map(t => t.name).join(', ')}.</p>}
        </section>
      )}
      <section className="panel">
        <h2>Cantera ({data.youth.length} de {data.max})</h2>
        {data.youth.length === 0 ? <p className="muted">No hay juveniles ahora mismo. Llegan cada verano.</p> : (
          <YTable rows={data.youth} actions={p => <>
            <button className="link" onClick={() => act('promote', p)}>Subir</button>
            {loanBtn(p)}
            <button className="link danger" onClick={() => act('release', p, undefined, `¿Dar de baja a ${p.name}? Quedará libre.`)}>Baja</button>
          </>} />
        )}
      </section>
      <section className="panel">
        <h2>Jóvenes del primer equipo</h2>
        {data.young.length === 0 ? <p className="muted">No hay jugadores de {data.loanMaxAge} años o menos en el primer equipo.</p> : (
          <YTable rows={data.young} actions={p => <>
            {p.age <= 21 && <button className="link" onClick={() => act('demote', p)}>Al filial</button>}
            {loanBtn(p)}
          </>} />
        )}
      </section>
      <section className="panel">
        <h2>Campeonato de España Júnior</h2>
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
      <section className="panel">
        <h2>Cedidos</h2>
        {data.loans.length === 0 ? <p className="muted">No tienes jugadores cedidos.</p> : <YTable rows={data.loans} actions={() => null} />}
      </section>
    </div>
  );
}
