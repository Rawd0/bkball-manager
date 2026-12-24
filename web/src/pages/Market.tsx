import { ClubSummaryBar } from './ClubSummary';
import { useEffect, useState } from 'react';
import { api, money, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Loading, PlayerTable, useLoad } from './shared';
import { addToCompare } from './Compare';

interface Need { position: number; pos: string; count: number; first: number | null; second: number | null; leagueStarter: number; expiring: number; need: 'urgente' | 'mejorable' | 'profundidad' | 'cubierto'; note: string; firstName: string | null }
const NEED_LABEL = { urgente: 'Hace falta', mejorable: 'Mejorable', profundidad: 'Falta fondo', cubierto: 'Cubierto' };
/** Media que se ve (punto medio si es una horquilla), en 1–20 */
const seen = (r: PlayerRow) => (Array.isArray(r.rating) ? (r.rating[0] + r.rating[1]) / 2 : typeof r.rating === 'number' ? r.rating : 0);

const POS = ['Todos', 'B', 'E', 'A', 'AP', 'P'];
type Row = PlayerRow & { transfer?: { clause: number; value: number | null; onLoan: boolean; abroad?: boolean } | null; free?: boolean; years?: number | null; negotiating?: boolean };
interface Offer { id: string; fee: number; expires: string; player: PlayerRow; club: { id: string; name: string; short: string; color: string } | null }

export function Market() {
  const { saveId, state, notify, refresh } = useGame();
  type Tab = 'free' | 'contract' | 'europe' | 'watch' | 'offers';
  const tabFromHash = (): Tab | null => {
    const t = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab');
    return t && ['free', 'contract', 'europe', 'watch', 'offers'].includes(t) ? (t as Tab) : null;
  };
  const [tab, setTab] = useState<Tab>(() => tabFromHash() ?? 'free');
  // Un enlace del buzón (#/mercado?tab=offers) cambia la pestaña aunque ya estés en el mercado
  useEffect(() => {
    const on = () => { const t = tabFromHash(), n = posFromHash(); if (t) setTab(t); if (n) setPos(n); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [country, setCountry] = useState('');
  const { data: countries } = useLoad<{ country: string; clubs: number; players: number }[]>(`/api/saves/${saveId}/abroad-countries`, [state.date]);
  const posFromHash = () => { const n = Number(new URLSearchParams(location.hash.split('?')[1] ?? '').get('pos')); return n >= 1 && n <= 5 ? POS[n] : null; };
  const [pos, setPos] = useState(() => posFromHash() ?? 'Todos');
  const [maxAge, setMaxAge] = useState(40);
  const [affordable, setAffordable] = useState(false);
  const [license, setLicense] = useState<'todas' | 'JFL' | 'COM' | 'EXT' | 'sin-ext'>('todas');
  const posIdx = POS.indexOf(pos);
  const europeQuery = `${posIdx > 0 ? `&pos=${posIdx}` : ''}${country ? `&country=${encodeURIComponent(country)}` : ''}${maxAge < 40 ? `&maxAge=${maxAge}` : ''}${license !== 'todas' ? `&license=${license}` : ''}`;
  const url = tab === 'free' ? `/api/saves/${saveId}/free-agents`
    : tab === 'contract' ? `/api/saves/${saveId}/transfer-list`
    : tab === 'europe' ? `/api/saves/${saveId}/transfer-list?where=europa${europeQuery}`
    : tab === 'watch' ? `/api/saves/${saveId}/transfer-list?where=seguimiento`
    : `/api/saves/${saveId}/offers`;
  const { data, error, reload } = useLoad<Row[] | Offer[]>(url, [state.date, tab, tab === 'europe' ? europeQuery : '']);
  const { data: needs } = useLoad<Need[]>(`/api/saves/${saveId}/market/needs`, [state.date]);
  const [contract, setContract] = useState<'todos' | 'ultimo'>('todos');
  const [minRating, setMinRating] = useState(0);
  const [scouted, setScouted] = useState(false);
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
    && (!affordable || (tab === 'free' ? (p.asking ?? 0) <= room : (p.salary ?? 0) <= room))
    && (license === 'todas' || (license === 'sin-ext' ? p.license !== 'EXT' : p.license === license))
    && (contract === 'todos' || (p.years ?? 9) <= 1)
    && (!minRating || seen(p) >= minRating)
    && (!scouted || p.knowledge >= 60)) : [];
  // Acciones rápidas en cada fila: seguir y comparar
  const follow = async (p: PlayerRow) => {
    try {
      const r = await api.post<{ message: string }>(`/api/saves/${saveId}/shortlist`, { playerId: p.id, on: !p.shortlisted });
      notify(r.message); reload();
    } catch (e) { notify((e as Error).message); }
  };
  const lead = (p: PlayerRow) => (
    <span className="mk-quick">
      <button className={'mk-star' + (p.shortlisted ? ' on' : '')} aria-pressed={!!p.shortlisted} onClick={() => follow(p)}
        title={p.shortlisted ? 'Dejar de seguir' : 'Seguir'} aria-label={(p.shortlisted ? 'Dejar de seguir a ' : 'Seguir a ') + p.name}>{p.shortlisted ? '★' : '☆'}</button>
      <button className="mk-cmp" onClick={() => addToCompare(p.id)} title="Comparar" aria-label={'Comparar a ' + p.name}>⇄</button>
    </span>
  );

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
      {needs && tab !== 'offers' && (
        <section className="mk-needs" aria-label="Necesidades de tu plantilla">
          {needs.map(n => (
            <button key={n.position} className={'mk-need ' + n.need + (pos === n.pos ? ' on' : '')} title={n.note}
              onClick={() => setPos(pos === n.pos ? 'Todos' : n.pos)} aria-pressed={pos === n.pos}>
              <span className="mk-need-pos">{n.pos}</span>
              <span className="mk-need-state">{NEED_LABEL[n.need]}</span>
              <small>{n.count} {n.count === 1 ? 'jugador' : 'jugadores'}{n.first != null ? `, titular ${n.first} (liga ${n.leagueStarter})` : ''}{n.expiring ? `, ${n.expiring} acaba${n.expiring > 1 ? 'n' : ''} contrato` : ''}</small>
            </button>
          ))}
        </section>
      )}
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
            <label className="field inline"><span>Licencia</span>
              <select value={license} onChange={e => setLicense(e.target.value as typeof license)}>
                <option value="todas">Todas</option>
                <option value="JFL">De formación</option>
                <option value="COM">Comunitarios (europeos)</option>
                <option value="EXT">Extracomunitarios</option>
                <option value="sin-ext">Todos menos extracomunitarios</option>
              </select>
            </label>
            <label className="field inline"><span>Media mínima</span>
              <select value={minRating} onChange={e => setMinRating(Number(e.target.value))}>
                {[0, 10, 11, 12, 13, 14, 15, 16].map(v => <option key={v} value={v}>{v === 0 ? 'Cualquiera' : v}</option>)}
              </select>
            </label>
            {tab !== 'free' && (
              <label className="field inline"><span>Contrato</span>
                <select value={contract} onChange={e => setContract(e.target.value as typeof contract)}>
                  <option value="todos">Cualquiera</option>
                  <option value="ultimo">En su último año</option>
                </select>
              </label>
            )}
            <label className="check"><input type="checkbox" checked={affordable} onChange={e => setAffordable(e.target.checked)} /> Solo sueldos que caben en la masa salarial</label>
            <label className="check"><input type="checkbox" checked={scouted} onChange={e => setScouted(e.target.checked)} /> Solo bien ojeados</label>
          </div>
          <p className="muted small mk-count">{players.length} {players.length === 1 ? 'jugador' : 'jugadores'}. ¿No encuentras lo que buscas?{' '}
            <a href={'#/ojeo?' + new URLSearchParams({
              pos: String(Math.max(0, posIdx)), maxAge: String(maxAge), license: { todas: 'todas', JFL: 'jfl', COM: 'com', EXT: 'ext', 'sin-ext': 'sin-ext' }[license],
              where: tab === 'free' ? 'libres' : tab === 'europe' ? 'europa' : tab === 'contract' ? 'liga' : 'todo',
              ...(affordable ? { maxSalary: String(Math.max(0, Math.round(room))) } : {}),
            })}>Encarga a un ojeador que te busque este perfil</a>.</p>
          {players.length === 0 ? <p className="muted">{tab === 'watch' && (data as Row[]).length === 0 ? 'Aún no sigues a nadie. Abre la ficha de un jugador y pulsa «Seguir».' : 'Ningún jugador cumple los filtros.'}</p> : tab === 'watch' ? (
            <PlayerTable players={players} showTeam lead={lead} extra={[
              { header: 'Situación', cell: p => { const r = p as Row; return r.negotiating ? <strong>Negociando</strong> : r.free ? <strong className="pos-n">Libre</strong> : r.years === 1 ? 'Último año' : r.years ? `${r.years} años` : '—'; } },
              { header: 'Valor', cell: p => (p as Row).transfer?.value != null ? money((p as Row).transfer!.value) : <span className="muted" title="Necesitas un informe de ojeo">?</span> },
              { header: 'Cláusula', cell: p => (p as Row).transfer ? money((p as Row).transfer!.clause) : '—' },
            ]} />
          ) : tab === 'free' ? (
            <PlayerTable players={players} extra={[{ header: 'Pide', cell: p => <span className={(p.asking ?? 0) > room ? 'neg' : ''}>{money(p.asking)}</span> }]} lead={lead} />
          ) : (
            <PlayerTable players={players} showTeam lead={lead} extra={[
              { header: 'Valor', cell: p => (p as Row).transfer?.value != null ? money((p as Row).transfer!.value) : <span className="muted" title="Necesitas un informe de ojeo">?</span> },
              { header: 'Cláusula', cell: p => money((p as Row).transfer?.clause) },
            ]} />
          )}
        </>
      )}
    </div>
  );
}
