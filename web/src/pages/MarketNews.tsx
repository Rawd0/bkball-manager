import './MarketNews.css';
import { type ReactNode, useState } from 'react';
import { api, money, shortDate } from '../api';
import { useGame } from '../App';
import { Crest, Loading, PlayerAvatar, useLoad } from './shared';
import type { Court } from './Approach';

interface Side { id: string; name: string; short: string; color: string; foreign: boolean }
export interface Move {
  id: string; date: string; kind: 'fichaje' | 'traspaso' | 'clausula' | 'cesion' | 'temporal' | 'baja' | 'renovacion'; playerId: string | null; name: string; pos: string; age: number;
  from: Side | null; to: Side | null; fee: number | null; salary: number | null; years: number | null; until: string | null; leagues: string[];
}
interface Mini { id: string; name: string; pos: string; age: number; portrait?: string | null }
export interface MarketLive {
  /** Plazos: `why` dice por qué está cerrado y `allCloses`, si el 28 de febrero se cierra todo (Primera FEB) */
  window: { domestic: boolean; why: string | null; allCloses: boolean; until: string | null; daysLeft: number | null; closed: boolean };
  inscriptions: { used: number; max: number };
  rumours: { id: string; date: string; headline: string; body: string; outlet: string; trust: number; state: { key: 'abierto' | 'si' | 'no' | 'frio'; text: string }; club: Side | null; player: Mini & { team: string | null; own: boolean } }[];
  moves: Move[];
  negotiations: { id: string; kind: 'free' | 'transfer' | 'renew'; next: 'libre' | 'traspaso' | null; expires: string; patience: number; fee: number | null; salary: number | null; years: number | null; rival: { name: string; salary: number; until: string } | null; player: Mini }[];
  offers: { id: string; fee: number; value: number; expires: string; countered?: boolean; club: Side; player: { id: string; name: string; pos: string; age: number; salary: number | null; portrait?: string | null } }[];
  payables: { concept: string; amount: number; due: string }[];
  desk: Desk;
}
interface LoanRow { player: Mini & { team: string | null }; club: string; text: string; minutes: number | null; promised: number | null; broken: number; recall: string | null; sign: 'libre' | 'traspaso' | null }
interface Desk {
  courtships: (Court & { player: Mini & { team: string | null }; club: string; pull: string })[];
  futures: { here: boolean; id: string; player: Mini & { team: string | null }; salary: number; years: number; fee: number; pending: number; breakCost: number }[];
  leaving: { player: Mini; club: string }[];
  poaches: { player: Mini; club: string; salary: number; until: string }[];
  interest: { player: Mini & { team: string | null }; ready: boolean; why: string | null; pull: string }[];
  loansOut: LoanRow[]; loansIn: LoanRow[];
  relations: { club: string; label: string; value: number }[];
  next: { season: string; players: number; wages: number; ext: number };
}
/** Cosas en marcha que esperan algo de ti */
export const deskCount = (d: Desk) => d.courtships.filter(c => c.stage === 'vendible' || c.stage === 'halagado').length + d.poaches.length + d.interest.filter(i => i.ready).length;
const TRUST = ['', 'Poco fiable', 'A medias', 'Fiable'];
export const KIND: Record<Move['kind'], string> = { fichaje: 'Fichaje', traspaso: 'Traspaso', clausula: 'Cláusula', cesion: 'Cesión', temporal: 'Temporal', baja: 'Baja', renovacion: 'Renovación' };
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Lista de movimientos: de dónde sale, a dónde va y cómo */
export function MoveList({ moves, clubId }: { moves: Move[]; clubId?: string }) {
  if (!moves.length) return <p className="muted">Sin movimientos todavía.</p>;
  const side = (s: Side | null) => (s ? <a className="mv-club" href={'#/club/' + s.id}><Crest club={s} size="sm" /><span>{s.name}</span></a> : <span className="mv-club free">Libre</span>);
  return (
    <ul className="mv-list">
      {moves.map(m => {
        const out = clubId && m.from?.id === clubId && m.to?.id !== clubId;
        return (
          <li key={m.id} className={'k-' + m.kind + (clubId ? (out ? ' out' : ' in') : '')}>
            <span className="mv-d">{shortDate(m.date)}</span>
            <span className="mv-p">{m.playerId ? <a href={'#/jugador/' + m.playerId}>{m.name}</a> : m.name}<small>{m.pos}, {m.age} años</small></span>
            {m.kind === 'renovacion' ? <span className="mv-way">{side(m.to)}</span> : <span className="mv-way">{side(m.from)}<i aria-hidden="true" />{side(m.to)}</span>}
            <span className="mv-k"><b>{KIND[m.kind]}</b>{m.fee ? <small>{money(m.fee)}</small> : m.until ? <small>hasta {dm(m.until)}</small> : m.kind === 'renovacion' && m.years ? <small>{m.years} {m.years === 1 ? 'año más' : 'años más'}</small> : null}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function MarketNews() {
  const { saveId, state } = useGame();
  const { data: d, error } = useLoad<MarketLive>(`/api/saves/${saveId}/market/live`, [state.date]);
  // Una liga de la partida, «europa», «mio» o «todos»
  const [who, setWho] = useState<string>(state.club!.league.id);
  if (!d) return <Loading error={error} />;
  const me = state.club!.id;
  const moves = d.moves.filter(m => (who === 'todos' ? true : who === 'europa' ? !m.leagues.length : who === 'mio' ? m.from?.id === me || m.to?.id === me : m.leagues.includes(who)));
  return (
    <div className="mk-news">
      <section className="panel">
        <h2>Rumores</h2>
        {d.rumours.length === 0 ? <p className="muted">La prensa anda tranquila. En cuanto un club se mueva, saldrá aquí.</p> : (
          <ul className="ru-list">
            {d.rumours.map(r => (
              <li key={r.id}>
                <PlayerAvatar portrait={r.player.portrait} />
                <div>
                  <a href={'#/jugador/' + r.player.id}><strong>{r.headline}</strong></a>
                  <p>{r.body}{r.player.own ? ' Es de tu plantilla.' : ''}</p>
                  <p className={'ru-state s-' + r.state.key}>{r.state.text}</p>
                  <small><span className={'ru-trust t' + r.trust} title={TRUST[r.trust]} aria-label={`Fiabilidad: ${TRUST[r.trust].toLowerCase()}`}>{[1, 2, 3].map(i => <i key={i} className={i <= r.trust ? 'on' : ''} />)}</span>{r.outlet}, {shortDate(r.date)}</small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <div className="row-between"><h2>Movimientos</h2>
          <div className="tabs" role="group" aria-label="Qué movimientos">
            {[...state.leagues.map(l => [l.id, l.name]), ['europa', 'Europa'], ['mio', 'Mi club'], ['todos', 'Todos']].map(([k, l]) => <button key={k} aria-pressed={who === k} className={who === k ? 'on' : ''} onClick={() => setWho(k)}>{l}</button>)}
          </div>
        </div>
        <MoveList moves={moves} />
      </section>
    </div>
  );
}

/** Lo que tienes entre manos: negociaciones abiertas, ofertas por los tuyos y pagos aplazados */
export function MarketDeals() {
  const { saveId, state, notify, refresh } = useGame();
  const { data: d, error, reload } = useLoad<MarketLive>(`/api/saves/${saveId}/market/live`, [state.date]);
  if (!d) return <Loading error={error} />;
  const act = async (url: string, body: unknown = {}) => {
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/${url}`, body); notify(r.message); reload(); refresh(); }
    catch (e) { notify((e as Error).message); }
  };
  return (
    <div className="mk-deals mk-desk">
      <section className="panel">
        <h2>Tus negociaciones</h2>
        {d.negotiations.length === 0 ? <p className="muted">No estás negociando con nadie. Abre la ficha de un jugador para hablar con su agente.</p> : (
          <ul className="deal-list">
            {d.negotiations.map(n => (
              <li key={n.id} className={n.rival ? 'hot' : ''}>
                <PlayerAvatar portrait={n.player.portrait} />
                <div>
                  <a href={'#/jugador/' + n.player.id}><strong>{n.player.name}</strong></a>
                  <small>{n.player.pos}, {n.player.age} años. {n.next ? `Para la próxima temporada${n.fee ? `, con traspaso de ${money(n.fee)}` : ', sin traspaso'}` : n.kind === 'renew' ? 'Renovación' : n.kind === 'free' ? 'Agente libre' : `Traspaso de ${money(n.fee)}`}{n.salary ? `. Pide ${money(n.salary)} al año, ${n.years} ${n.years === 1 ? 'temporada' : 'temporadas'}` : ''}.</small>
                  {n.rival && <p className="deal-rival">{n.rival.name} ofrece unos {money(n.rival.salary)} al año. Responde antes del {dm(n.rival.until)}.</p>}
                </div>
                <span className="deal-side"><span className={'know-bar' + (n.patience < 35 ? ' low' : '')} title="Paciencia del agente"><i style={{ width: Math.max(0, Math.min(100, n.patience)) + '%' }} /></span><small>Hasta el {dm(n.expires)}</small></span>
                <a className="btn" href={`#/jugador/${n.player.id}?ver=contrato`}>Seguir</a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2>Ofertas por tus jugadores</h2>
        {d.offers.length === 0 ? <p className="muted">No hay ofertas por tus jugadores. Los clubes con dinero preguntan de vez en cuando por los que rinden.</p> : (
          <ul className="deal-list">
            {d.offers.map(o => (
              <li key={o.id}>
                <Crest club={o.club} />
                <div>
                  <strong>{o.club.name}</strong> ofrece <strong>{money(o.fee)}</strong> por <a href={'#/jugador/' + o.player.id}>{o.player.name}</a>
                  <small>{o.player.pos}, {o.player.age} años, {money(o.player.salary)} al año. Valor estimado: {money(o.value)}. Válida hasta el {dm(o.expires)}.</small>
                </div>
                <span className="deal-actions">
                  {!o.countered && <button className="btn" onClick={() => act(`offers/${o.id}/counter`)}>Pedir {money(Math.round(o.fee * 1.2 / 5000) * 5000)}</button>}
                  <button className="btn" onClick={() => act('offers/answer', { offerId: o.id, accept: false })}>Rechazar</button>
                  <button className="btn primary" onClick={() => { if (confirm(`¿Vender a ${o.player.name} a ${o.club.name} por ${money(o.fee)}?`)) act('offers/answer', { offerId: o.id, accept: true }); }}>Aceptar</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <DeskPanels d={d.desk} act={act} />
      {d.payables.length > 0 && (
        <section className="panel">
          <h2>Pagos aplazados</h2>
          <ul className="plain">{d.payables.map((p, i) => <li key={i}>{p.concept}: <strong>{money(p.amount)}</strong> el {shortDate(p.due)} de {p.due.slice(0, 4)}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

const Row = ({ p, children, side }: { p: Mini; children: ReactNode; side?: ReactNode }) => (
  <li><PlayerAvatar portrait={p.portrait} /><div><a href={'#/jugador/' + p.id}><strong>{p.name}</strong></a>{children}</div>{side && <span className="deal-actions">{side}</span>}</li>
);
const num = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/** Presión, próxima temporada y cesiones */
function DeskPanels({ d, act }: { d: Desk; act: (url: string, body?: unknown) => void }) {
  const loan = (l: LoanRow, out: boolean) => (
    <Row key={l.player.id} p={l.player} side={out && !l.recall ? <button className="btn" onClick={() => { if (confirm(`¿Recuperar ya a ${l.player.name}?`)) act('market/loan/recall', { playerId: l.player.id }); }}>Recuperarlo</button> : l.sign ? <a className={'btn' + (l.sign === 'libre' ? ' primary' : '')} href={'#/jugador/' + l.player.id}>{l.sign === 'libre' ? 'Ficharlo' : 'Negociar su compra'}</a> : undefined}>
      <small>{out ? 'En' : 'De'} {l.club}. {l.text}</small>
      {l.sign === 'libre' && <small>Acaba contrato en junio: puedes ficharlo para la próxima temporada sin traspaso.</small>}
      <small className={l.promised != null && l.minutes != null && l.minutes < l.promised - 4 ? 'neg' : ''}>{l.minutes != null ? `Juega ${num(l.minutes)} minutos${l.promised != null ? ` de los ${l.promised} pactados` : ''}.` : `Aún no ha jugado ${out ? 'con ellos' : 'contigo'}.`}</small>
    </Row>
  );
  return (
    <>
      {d.courtships.length > 0 && (
        <section className="panel">
          <h2>Jugadores que has pedido en público</h2>
          <ul className="deal-list simple">{d.courtships.map(c => (
            <Row key={c.player.id} p={c.player} side={<a className={'btn' + (c.stage === 'vendible' ? ' primary' : '')} href={`#/jugador/${c.player.id}?ver=contrato`}>{c.stage === 'vendible' ? 'Hacer la oferta' : 'Ver'}</a>}>
              <small>{c.club}. {c.label}{c.stage === 'vendible' ? ` por ${money(c.price)}, hasta el ${dm(c.next)}` : `. Novedades hacia el ${dm(c.next)}`}.</small>
            </Row>
          ))}</ul>
        </section>
      )}
      <section className="panel">
        <h2>Temporada {d.next.season}</h2>
        <p className="muted small">Tienes {d.next.players} {d.next.players === 1 ? 'jugador comprometido' : 'jugadores comprometidos'} y {money(d.next.wages)} en sueldos. Desde el 1 de enero puedes firmar, sin traspaso, a quien acaba contrato en junio; y los demás clubes, a los tuyos.</p>
        {d.futures.length + d.leaving.length + d.poaches.length + d.interest.length === 0 && <p className="muted">Todavía no has cerrado ni preguntado por nadie. Busca <a href="#/mercado?tab=contract&fin=1">jugadores que acaban contrato</a>.</p>}
        <ul className="deal-list simple">
          {d.futures.map(f => (
            <Row key={f.id} p={f.player} side={<button className="btn" onClick={() => { if (confirm(`¿Romper el acuerdo con ${f.player.name}? Le pagarás ${money(f.breakCost)}.`)) act(`market/future/${f.id}/break`); }}>Romper el acuerdo</button>}>
              <small>Fichado{f.here ? ' para que siga contigo cuando acabe la cesión' : `. Llega en verano desde ${f.player.team ?? 'su club'}`}: {f.years} {f.years === 1 ? 'temporada' : 'temporadas'} a {money(f.salary)} al año{f.pending ? `. Quedan por pagar ${money(f.pending)} en agosto` : ''}.</small>
            </Row>
          ))}
          {d.poaches.map(x => <Row key={x.player.id + 'p'} p={x.player} side={<a className="btn primary" href={`#/jugador/${x.player.id}?ver=contrato`}>Renovarle</a>}><small className="neg">{x.club} negocia con él para el verano: le ofrece unos {money(x.salary)} al año. Puede firmar hacia el {dm(x.until)}.</small></Row>)}
          {d.interest.map(i => <Row key={i.player.id + 'i'} p={i.player} side={<a className={'btn' + (i.ready ? ' primary' : '')} href={`#/jugador/${i.player.id}?ver=contrato`}>{i.ready ? 'Negociar' : 'Ver'}</a>}><small>{i.player.team ?? 'Libre'}. Sabe que te interesa. {i.pull}. {i.why ?? 'Ya puedes negociar con él.'}</small></Row>)}
          {d.leaving.map(l => <Row key={l.player.id + 'l'} p={l.player}><small>Se va libre en verano a {l.club}.</small></Row>)}
        </ul>
      </section>
      {d.loansOut.length > 0 && <section className="panel"><h2>Tus cedidos</h2><ul className="deal-list simple">{d.loansOut.map(l => loan(l, true))}</ul></section>}
      {d.loansIn.length > 0 && <section className="panel"><h2>Cedidos en tu equipo</h2><ul className="deal-list simple">{d.loansIn.map(l => loan(l, false))}</ul></section>}
      {d.relations.length > 0 && (
        <section className="panel">
          <h2>Clubes molestos contigo</h2>
          <p className="muted small">Piden más por sus jugadores y, si la relación se rompe, no negocian. Se les va pasando.</p>
          <ul className="plain">{d.relations.map(r => <li key={r.club}><strong>{r.club}</strong>: relación {r.label.toLowerCase()}</li>)}</ul>
        </section>
      )}
    </>
  );
}
