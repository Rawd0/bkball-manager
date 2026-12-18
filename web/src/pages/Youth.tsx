import { ClubSummaryBar } from './ClubSummary';
import { useState } from 'react';
import { api } from '../api';
import { useGame } from '../App';
import { Attr, Loading, PlayerAvatar, useLoad } from './shared';
import type { PlayerRow } from '../api';

type Row = PlayerRow & { potential: string; clubName?: string };
interface YouthView { max: number; loanMaxAge: number; youth: Row[]; young: Row[]; loans: Row[]; director: number; facility: number }

function YTable({ rows, actions }: { rows: Row[]; actions: (p: Row) => React.ReactNode }) {
  return (
    <div className="scroll">
      <table className="grid players">
        <thead><tr><th className="c">Pos</th><th className="l">Jugador</th><th className="r">Edad</th><th className="r">Media</th><th className="l">Proyección</th><th className="r">PJ</th><th className="r">Min</th><th className="r">Val</th><th /></tr></thead>
        <tbody>
          {rows.map(p => (
            <tr key={p.id}>
              <td className="c"><span className="pos">{p.pos}</span></td>
              <td className="l"><span className="player-label"><PlayerAvatar portrait={p.portrait} /><a className="strong" href={'#/jugador/' + p.id}>{p.name}</a></span>{p.clubName && <span className="muted"> en {p.clubName}</span>}</td>
              <td className="r">{p.age}</td>
              <td className="r"><Attr v={p.rating} /></td>
              <td className="l">{p.potential}</td>
              <td className="r">{p.gp}</td><td className="r">{p.min || '—'}</td><td className="r">{p.pir || '—'}</td>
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
  const [targets, setTargets] = useState<{ id: string; name: string; accepts: boolean }[]>([]);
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
          <p className="muted">Se va hasta final de temporada y su sueldo lo paga el otro club. Solo aceptan los clubes que le ven sitio en su rotación.</p>
          <div className="loan-list">
            {targets.map(t => <button key={t.id} className="btn" disabled={!t.accepts} title={t.accepts ? '' : 'No le ve sitio'} onClick={() => act('loan', loanFor, t.id)}>{t.name}</button>)}
          </div>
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
        <h2>Cedidos</h2>
        {data.loans.length === 0 ? <p className="muted">No tienes jugadores cedidos.</p> : <YTable rows={data.loans} actions={() => null} />}
      </section>
    </div>
  );
}
