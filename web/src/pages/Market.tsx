import { ClubSummaryBar } from './ClubSummary';
import { useEffect, useState } from 'react';
import { api, money, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Loading, PlayerTable, useLoad } from './shared';
import { addToCompare } from './Compare';
import { deskCount, MarketDeals, MarketNews, type MarketLive } from './MarketNews';

interface Need { position: number; pos: string; count: number; first: number | null; second: number | null; leagueStarter: number; expiring: number; need: 'urgente' | 'mejorable' | 'profundidad' | 'cubierto'; note: string; firstName: string | null }
const NEED_LABEL = { urgente: 'Hace falta', mejorable: 'Mejorable', profundidad: 'Falta fondo', cubierto: 'Cubierto' };
/** Media que se ve (punto medio si es una horquilla), en 1–20 */
const seen = (r: PlayerRow) => (Array.isArray(r.rating) ? (r.rating[0] + r.rating[1]) / 2 : typeof r.rating === 'number' ? r.rating : 0);

const POS = ['Todos', 'B', 'E', 'A', 'AP', 'P'];
type Row = PlayerRow & { transfer?: { clause: number; value: number | null; onLoan: boolean; abroad?: boolean } | null; free?: boolean; years?: number | null; negotiating?: boolean };

export function Market() {
  const { saveId, state, notify } = useGame();
  const ext = state.status?.quotas?.maxNonEu ?? 2;
  type Tab = 'news' | 'free' | 'contract' | 'watch' | 'deals';
  const tabFromHash = (): Tab | null => {
    const t = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab');
    if (t === 'offers') return 'deals';
    if (t === 'europe') return 'contract';
    return t && ['news', 'free', 'contract', 'watch', 'deals'].includes(t) ? (t as Tab) : null;
  };
  // Dónde juegan los que tienen contrato: una liga de la partida, la Segunda FEB, el resto de Europa o un país
  const whereFromHash = () => { const q = new URLSearchParams(location.hash.split('?')[1] ?? ''); return q.get('tab') === 'europe' ? 'europa' : q.get('where'); };
  const [where, setWhere] = useState<string>(() => whereFromHash() ?? state.club!.league.id);
  const country = where.startsWith('pais:') ? where.slice(5) : '', abroad = where === 'europa' || !!country;
  const posFromHash = () => { const n = Number(new URLSearchParams(location.hash.split('?')[1] ?? '').get('pos')); return n >= 1 && n <= 5 ? POS[n] : null; };
  const [tab, setTab] = useState<Tab>(() => tabFromHash() ?? (posFromHash() ? 'free' : 'news'));
  // #/mercado?tab=contract&fin=1: solo los que acaban contrato
  const endingFromHash = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('fin') === '1';
  // Un enlace del buzón (#/mercado?tab=offers) cambia la pestaña aunque ya estés en el mercado
  useEffect(() => {
    const on = () => { const t = tabFromHash(), n = posFromHash(), x = whereFromHash(); if (t) setTab(t); if (n) setPos(n); if (x) setWhere(x); if (endingFromHash()) setContract('ultimo'); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const { data: countries } = useLoad<{ country: string; clubs: number; players: number }[]>(`/api/saves/${saveId}/abroad-countries`, [state.date]);
  const [pos, setPos] = useState(() => posFromHash() ?? 'Todos');
  const [maxAge, setMaxAge] = useState(40);
  const [affordable, setAffordable] = useState(false);
  const [license, setLicense] = useState<'todas' | 'JFL' | 'COM' | 'EXT' | 'sin-ext'>('todas');
  const posIdx = POS.indexOf(pos);
  const europeQuery = `${posIdx > 0 ? `&pos=${posIdx}` : ''}${country ? `&country=${encodeURIComponent(country)}` : ''}${maxAge < 40 ? `&maxAge=${maxAge}` : ''}${license !== 'todas' ? `&license=${license}` : ''}`;
  const url = tab === 'free' ? `/api/saves/${saveId}/free-agents`
    : tab === 'contract' ? `/api/saves/${saveId}/transfer-list?where=${abroad ? `europa${europeQuery}` : where}`
    : tab === 'watch' ? `/api/saves/${saveId}/transfer-list?where=seguimiento` : null;
  const { data, error, reload } = useLoad<Row[]>(url, [state.date, tab, tab === 'contract' ? where + (abroad ? europeQuery : '') : '']);
  const { data: needs } = useLoad<Need[]>(`/api/saves/${saveId}/market/needs`, [state.date]);
  const [contract, setContract] = useState<'todos' | 'ultimo'>(() => endingFromHash() ? 'ultimo' : 'todos');
  const [minRating, setMinRating] = useState(0);
  const [scouted, setScouted] = useState(false);
  const club = state.club!;
  const room = club.salaryBudget - club.payroll;
  const { data: live } = useLoad<MarketLive>(`/api/saves/${saveId}/market/live`, [state.date, tab]);
  const pending = live ? live.offers.length + live.negotiations.length + deskCount(live.desk) : 0;

  const players = data ? (data as Row[]).filter(p => (pos === 'Todos' || p.pos === pos) && p.age <= maxAge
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
            {live?.window.why && ` ${live.window.why}`}
          </p>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'news'} className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}>Actualidad</button>
          <button role="tab" aria-selected={tab === 'deals'} className={tab === 'deals' ? 'on' : ''} onClick={() => setTab('deals')}>Operaciones{pending > 0 && <span className="badge">{pending}</span>}</button>
          <button role="tab" aria-selected={tab === 'free'} className={tab === 'free' ? 'on' : ''} onClick={() => setTab('free')}>Agentes libres</button>
          <button role="tab" aria-selected={tab === 'contract'} className={tab === 'contract' ? 'on' : ''} onClick={() => setTab('contract')}>Con contrato</button>
          <button role="tab" aria-selected={tab === 'watch'} className={tab === 'watch' ? 'on' : ''} onClick={() => setTab('watch')}>Seguimiento</button>
        </div>
      </div>
      <ClubSummaryBar items={[['Margen salarial', money(room)], ['Para fichajes', money(club.transferBudget)], ['Plazas ocupadas', `${club.rosterSize} de ${club.rosterMax}`], ['Inscripciones', live ? (live.inscriptions.used ? `${live.inscriptions.used} de ${live.inscriptions.max}` : `Hasta ${live.inscriptions.max}`) : '…'],
        [live?.window.allCloses ? 'Plazo para inscribir' : 'Fichajes entre clubes de la liga', !live ? '…' : live.window.closed ? 'Cerrados' : !live.window.domestic ? 'Cerrados desde el 28/02' : live.window.daysLeft != null ? `Quedan ${live.window.daysLeft} días` : 'Abiertos']]} />
      {needs && tab !== 'deals' && tab !== 'news' && (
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
      {tab === 'news' ? <MarketNews /> : tab === 'deals' ? <MarketDeals /> : !data ? <Loading error={error} /> : (
        <>
          <p className="muted">{tab === 'watch'
            ? 'Tu lista de seguimiento: márcalos con «Seguir» en su ficha. Te avisamos si quedan libres o cambian de club.'
            : tab === 'free'
            ? 'Sin traspaso: se negocia con su agente el sueldo, los años, el rol y una prima de fichaje que sale del presupuesto de fichajes. Abre su ficha para hablar con él.'
            : abroad
              ? `Jugadores de ${countries?.filter(c => !country || c.country === country).reduce((a, c) => a + c.clubs, 0) ?? 'los'} clubes de ${country || 'otras ligas europeas'}. Su club pide traspaso (o su cláusula) y el jugador, sueldo. ${ext < 99 ? `Fíjate en la licencia: los extracomunitarios ocupan una de tus ${ext === 2 ? 'dos' : ext} plazas` : `Fíjate en la licencia: necesitas al menos ${state.status?.quotas?.minHomegrown ?? 6} ${state.country.quota} en cada convocatoria`}. Para conocerlos bien, manda un ojeador a ver a su club.`
              : 'Hay que pagar traspaso a su club (o su cláusula) y convencer al jugador. Abre su ficha para hacer la oferta. Sin informe de ojeo no sabrás cuánto vale de verdad.'
                + (where === 'feb2' ? ' La mayoría de la Segunda FEB aún no da el nivel: busca a los jóvenes y a los que destacan.' : club.league.tier === 2 && where === 'acb' ? ' Quien tiene sitio en la primera división no baja de categoría: tus opciones son los que apenas juegan y los veteranos.' : '')}</p>
          <div className="filters">
            {tab === 'contract' && (
              <label className="field inline"><span>Dónde juega</span>
                <select value={where} onChange={e => setWhere(e.target.value)}>
                  {state.leagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  {state.country.pool && <option value={state.country.pool.id}>{state.country.pool.name}</option>}
                  <option value="europa">Otras ligas europeas ({countries?.reduce((a, c) => a + c.players, 0) ?? 0} jugadores)</option>
                  {!!countries?.length && <optgroup label="Por país">{countries.map(c => <option key={c.country} value={'pais:' + c.country}>{c.country} ({c.clubs} {c.clubs === 1 ? 'club' : 'clubes'})</option>)}</optgroup>}
                </select>
              </label>
            )}
            <div className="tabs">{POS.map(p => <button key={p} className={pos === p ? 'on' : ''} onClick={() => setPos(p)}>{p}</button>)}</div>
            <label className="field inline"><span>Edad máxima</span>
              <select value={maxAge} onChange={e => setMaxAge(Number(e.target.value))}>{[21, 24, 27, 30, 33, 40].map(a => <option key={a} value={a}>{a === 40 ? 'Cualquiera' : a}</option>)}</select>
            </label>
            <label className="field inline"><span>Licencia</span>
              <select value={license} onChange={e => setLicense(e.target.value as typeof license)}>
                <option value="todas">Todas</option>
                <option value="JFL">{state.country.formed}</option>
                <option value="COM">{state.country.id === 'esp' ? 'Comunitarios (europeos)' : 'Extranjeros comunitarios'}</option>
                <option value="EXT">Extracomunitarios</option>
                <option value="sin-ext">Todos menos extracomunitarios</option>
              </select>
            </label>
            <label className="field inline"><span>Media mínima</span>
              <select value={minRating} onChange={e => setMinRating(Number(e.target.value))}>
                {(club.league.tier > 1 ? [0, 8, 9, 10, 11, 12, 13, 14] : [0, 10, 11, 12, 13, 14, 15, 16]).map(v => <option key={v} value={v}>{v === 0 ? 'Cualquiera' : v}</option>)}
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
              where: tab === 'free' ? 'libres' : tab === 'contract' ? (abroad ? 'europa' : where) : 'todo',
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
              { header: 'Contrato', cell: p => { const y = (p as Row).years; return y === 1 ? <strong>Acaba en junio</strong> : y ? `${y} años` : '—'; } },
            ]} />
          )}
        </>
      )}
    </div>
  );
}
