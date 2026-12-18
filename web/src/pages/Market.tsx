import { ClubSummaryBar } from './ClubSummary';
import { useState } from 'react';
import { api, money, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Loading, PlayerTable, useLoad } from './shared';

const POS = ['Todos', 'B', 'E', 'A', 'AP', 'P'];
type Row = PlayerRow & { transfer?: { clause: number; value: number | null; onLoan: boolean; abroad?: boolean } | null; free?: boolean; years?: number | null; negotiating?: boolean };
interface Offer { id: string; fee: number; expires: string; player: PlayerRow; club: { id: string; name: string; short: string; color: string } | null }

export function Market() {
  const { saveId, state, notify, refresh } = useGame();
  const [tab, setTab] = useState<'free' | 'contract' | 'europe' | 'watch' | 'offers'>('free');
  const [country, setCountry] = useState('');
  const { data: countries } = useLoad<{ country: string; clubs: number; players: number }[]>(`/api/saves/${saveId}/abroad-countries`, [state.date]);
  const [pos, setPos] = useState('Todos');
  const [maxAge, setMaxAge] = useState(40);
  const [affordable, setAffordable] = useState(false);
  const posIdx = POS.indexOf(pos);
  const url = tab === 'free' ? `/api/saves/${saveId}/free-agents`
    : tab === 'contract' ? `/api/saves/${saveId}/transfer-list`
    : tab === 'europe' ? `/api/saves/${saveId}/transfer-list?where=europa${posIdx > 0 ? `&pos=${posIdx}` : ''}${country ? `&country=${encodeURIComponent(country)}` : ''}`
    : tab === 'watch' ? `/api/saves/${saveId}/transfer-list?where=seguimiento`
    : `/api/saves/${saveId}/offers`;
  const { data, error, reload } = useLoad<Row[] | Offer[]>(url, [state.date, tab, country, tab === 'europe' ? pos : '']);
  const club = state.club!;
  const room = club.salaryBudget - club.payroll;

  const answer = async (o: Offer, accept: boolean) => {
    if (accept && !confirm(`¿Vender a ${o.player.name} a ${o.club?.name} por ${money(o.fee)}?`)) return;
    try {
      const r = await api.post<{ ok: boolean; message: string }>(`/api/saves/${saveId}/offers/answer`, { offerId: o.id, accept });
      notify(r.message); reload(); refresh();
    } catch (e) { notify((e as Error).message); }
  };

  const players = tab !== 'offers' && data ? (data as Row[]).filter(p => (pos === 'Todos' || p.pos === pos) && p.age <= maxAge
    && (!affordable || (tab === 'free' ? (p.asking ?? 0) <= room : (p.salary ?? 0) <= room))) : [];

  return (
    <div className="management">
      <div className="page-head row-between">
        <div>
          <h1>Mercado</h1>
          <p className="muted">
            Masa salarial de {money(club.payroll)} sobre {money(club.salaryBudget)}.
            {state.phase === 'playoffs' && ' El mercado está cerrado durante los playoffs.'}
          </p>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'free'} className={tab === 'free' ? 'on' : ''} onClick={() => setTab('free')}>Agentes libres</button>
          <button role="tab" aria-selected={tab === 'contract'} className={tab === 'contract' ? 'on' : ''} onClick={() => setTab('contract')}>Liga Endesa</button>
          <button role="tab" aria-selected={tab === 'europe'} className={tab === 'europe' ? 'on' : ''} onClick={() => setTab('europe')}>Ligas europeas</button>
          <button role="tab" aria-selected={tab === 'watch'} className={tab === 'watch' ? 'on' : ''} onClick={() => setTab('watch')}>Seguimiento</button>
          <button role="tab" aria-selected={tab === 'offers'} className={tab === 'offers' ? 'on' : ''} onClick={() => setTab('offers')}>Ofertas recibidas</button>
        </div>
      </div>
      <ClubSummaryBar items={[['Margen salarial', money(room)], ['Para fichajes', money(club.transferBudget)], ['Plazas ocupadas', club.rosterSize + ' de 18']]} />
      {!data ? <Loading error={error} /> : tab === 'offers' ? (
        (data as Offer[]).length === 0 ? <p className="panel muted">No hay ofertas por tus jugadores. Los clubes con dinero preguntan de vez en cuando por los que rinden.</p> : (
          <ul className="offers">
            {(data as Offer[]).map(o => (
              <li key={o.id} className="panel">
                <div>
                  <strong>{o.club?.name}</strong> ofrece <strong>{money(o.fee)}</strong> por <a href={'#/jugador/' + o.player.id}>{o.player.name}</a>
                  <span className="muted"> ({o.player.pos}, {o.player.age} años, {money(o.player.salary)} al año). Válida hasta el {o.expires.slice(8, 10)}/{o.expires.slice(5, 7)}.</span>
                </div>
                <div className="row-gap">
                  <button className="btn" onClick={() => answer(o, false)}>Rechazar</button>
                  <button className="btn primary" onClick={() => answer(o, true)}>Aceptar</button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <p className="muted">{tab === 'watch'
            ? 'Tu lista de seguimiento: márcalos con «Seguir» en su ficha. Te avisamos si quedan libres o cambian de club.'
            : tab === 'free'
            ? 'Sin traspaso: se negocia con su agente el sueldo, los años, el rol y una prima de fichaje que sale del presupuesto de fichajes. Abre su ficha para hablar con él.'
            : tab === 'europe'
              ? `Jugadores de ${countries?.reduce((a, c) => a + c.clubs, 0) ?? 'los'} clubes de otras ligas europeas. Su club pide traspaso (o su cláusula) y el jugador, sueldo. Fíjate en la licencia: los extracomunitarios ocupan una de tus dos plazas. Para conocerlos bien, manda un ojeador a ver a su club.`
              : 'Hay que pagar traspaso a su club (o su cláusula) y convencer al jugador. Abre su ficha para hacer la oferta. Sin informe de ojeo no sabrás cuánto vale de verdad.'}</p>
          <div className="filters">
            <div className="tabs">{POS.map(p => <button key={p} className={pos === p ? 'on' : ''} onClick={() => setPos(p)}>{p}</button>)}</div>
            <label className="field inline"><span>Edad máxima</span>
              <select value={maxAge} onChange={e => setMaxAge(Number(e.target.value))}>{[21, 24, 27, 30, 33, 40].map(a => <option key={a} value={a}>{a === 40 ? 'Cualquiera' : a}</option>)}</select>
            </label>
            {tab === 'europe' && (
              <label className="field inline"><span>País</span>
                <select value={country} onChange={e => setCountry(e.target.value)}>
                  <option value="">Todos ({countries?.reduce((a, c) => a + c.players, 0) ?? 0} jugadores)</option>
                  {countries?.map(c => <option key={c.country} value={c.country}>{c.country} ({c.clubs} clubes)</option>)}
                </select>
              </label>
            )}
            <label className="check"><input type="checkbox" checked={affordable} onChange={e => setAffordable(e.target.checked)} /> Solo sueldos que caben en la masa salarial</label>
          </div>
          {players.length === 0 ? <p className="muted">{tab === 'watch' && (data as Row[]).length === 0 ? 'Aún no sigues a nadie. Abre la ficha de un jugador y pulsa «Seguir».' : 'Ningún jugador cumple los filtros.'}</p> : tab === 'watch' ? (
            <PlayerTable players={players} showTeam extra={[
              { header: 'Situación', cell: p => { const r = p as Row; return r.negotiating ? <strong>Negociando</strong> : r.free ? <strong className="pos-n">Libre</strong> : r.years === 1 ? 'Último año' : r.years ? `${r.years} años` : '—'; } },
              { header: 'Valor', cell: p => (p as Row).transfer?.value != null ? money((p as Row).transfer!.value) : <span className="muted" title="Necesitas un informe de ojeo">?</span> },
              { header: 'Cláusula', cell: p => (p as Row).transfer ? money((p as Row).transfer!.clause) : '—' },
            ]} />
          ) : tab === 'free' ? (
            <PlayerTable players={players} extra={[{ header: 'Pide', cell: p => <span className={(p.asking ?? 0) > room ? 'neg' : ''}>{money(p.asking)}</span> }]} />
          ) : (
            <PlayerTable players={players} showTeam extra={[
              { header: 'Valor', cell: p => (p as Row).transfer?.value != null ? money((p as Row).transfer!.value) : <span className="muted" title="Necesitas un informe de ojeo">?</span> },
              { header: 'Cláusula', cell: p => money((p as Row).transfer?.clause) },
            ]} />
          )}
        </>
      )}
    </div>
  );
}
