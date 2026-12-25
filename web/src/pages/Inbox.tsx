import './Home.css';
import { useEffect, useState } from 'react';
import { api, longDate, type PlayerRow } from '../api';
import { go, useGame } from '../App';
import { Icon } from './icons';
import { Crest, PlayerAvatar, useLoad } from './shared';

interface Option { key: string; label: string; hint?: string; link?: string }
interface Decision { type: string; options: Option[]; resolved?: string; expires?: string }
export interface InboxItem {
  id: string; date: string; source: 'club' | 'prensa'; kind: string; from: string | null; title: string; body: string;
  portrait?: string | null; playerId?: string | null; important: boolean; read: boolean; decision: Decision | null; clubShort: string | null; clubColor: string | null; mine: boolean; minor?: boolean;
  links?: { label: string; to: string }[];
}
interface InboxData { items: InboxItem[]; unread: number; pending: number }

const FILTERS = [
  ['todo', 'Todo'], ['pendiente', 'Por decidir'], ['club', 'Club'], ['equipo', 'Equipo'], ['mercado', 'Mercado'], ['prensa', 'Prensa'],
] as const;
type Filter = (typeof FILTERS)[number][0];

/** Cuántos mensajes se enseñan de entrada, y cuántos más cada vez que se piden */
const PAGE = 40;

const match = (f: Filter, n: InboxItem) =>
  f === 'todo' ? !n.minor
  : f === 'pendiente' ? !!n.decision && !n.decision.resolved
  : f === 'club' ? n.source === 'club' && ['board', 'transfer', 'season', 'info'].includes(n.kind)
  : f === 'equipo' ? n.source === 'club' && ['medical', 'staff', 'player', 'match'].includes(n.kind)
  : f === 'mercado' ? n.kind === 'transfer' || n.kind === 'mercado'
  : n.source === 'prensa';

/** Buzón: lo que pasa en el club y en la liga, con las decisiones que hay que tomar */
export function Inbox() {
  const { saveId, state, refresh, notify } = useGame();
  const initial = (location.hash.split('?')[1] ?? '').replace('filtro=', '') as Filter;
  const [filter, setFilter] = useState<Filter>(FILTERS.some(f => f[0] === initial) ? initial : 'todo');
  const [pressMine, setPressMine] = useState(false);
  const { data, reload } = useLoad<InboxData>(`/api/saves/${saveId}/inbox`, [state.date, state.phase]);
  const { data: squad } = useLoad<{ players: PlayerRow[] }>(`/api/saves/${saveId}/squad`, [state.date]);
  // Enlace directo a un mensaje (#/buzon?msg=ID), por ejemplo desde el buscador
  const wantedMsg = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('msg');
  const [expandedById, setExpanded] = useState<Record<string, boolean>>(() => { const m = wantedMsg(); return m ? { [m]: true } : {}; });
  useEffect(() => {
    const show = () => {
      const m = wantedMsg();
      if (!m) return;
      setFilter('todo');
      setExpanded(old => ({ ...old, [m]: true }));
      window.setTimeout(() => document.getElementById('msg-' + m)?.scrollIntoView({ block: 'center' }), 60);
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, [data]);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [filter, pressMine]);

  // Un mensaje queda como no leído (resaltado) hasta que se abre
  const [readNow, setReadNow] = useState<Record<string, boolean>>({});
  const open = (n: InboxItem, expanded: boolean) => {
    setExpanded(old => ({ ...old, [n.id]: !expanded }));
    if (!expanded && !n.read && !readNow[n.id]) {
      setReadNow(old => ({ ...old, [n.id]: true }));
      api.post(`/api/saves/${saveId}/news/${n.id}/read`).then(refresh).catch(() => undefined);
    }
  };
  const readAll = async () => {
    await api.post(`/api/saves/${saveId}/news/read`);
    reload(); refresh();
  };

  const choose = async (n: InboxItem, o: Option) => {
    if (o.link) { go(o.link); return; }
    setBusy(true);
    try {
      const r = await api.post<{ message: string; link?: string }>(`/api/saves/${saveId}/inbox/${n.id}/decide`, { option: o.key });
      if (r.message) notify(r.message);
      if (r.link) go(r.link);
      reload(); refresh();
    } catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };

  // Todo por fecha, lo más reciente arriba (el servidor ya lo da así)
  const items = (data?.items ?? []).filter(n => match(filter, n) && (!pressMine || n.source !== 'prensa' || n.mine))
    .map(n => (readNow[n.id] ? { ...n, read: true } : n));
  // Se enseñan los más recientes por días enteros, siempre hasta el mensaje al que apunta un enlace; los demás, al pedirlos
  const wanted = wantedMsg(), least = Math.max(limit, wanted ? items.findIndex(n => n.id === wanted) + 1 : 0);
  const days: [string, InboxItem[]][] = [];
  let shown = 0;
  for (const n of items) {
    const last = days.at(-1);
    if (last && last[0] === n.date) last[1].push(n);
    else if (shown >= least) break;
    else days.push([n.date, [n]]);
    shown++;
  }
  const unread = items.filter(n => !n.read).length;
  const pending = data?.pending ?? 0;

  return (
    <section className="panel inbox">
      <div className="row-between inbox-head">
        <h2>Buzón</h2>
        {data && <span className="inbox-count" role="status">
          {pending === 0 ? 'Sin decisiones pendientes' : pending === 1 ? '1 decisión pendiente' : pending + ' decisiones pendientes'}
          {unread > 0 && <>{', '}{unread === 1 ? '1 sin leer' : unread + ' sin leer'} <button className="btn link-btn" onClick={readAll}>Marcar todo como leído</button></>}
        </span>}
        <div className="tabs" role="tablist" aria-label="Filtrar mensajes">
          {FILTERS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {label}{k === 'pendiente' && pending > 0 && <em className="count">{pending}</em>}
            </button>
          ))}
        </div>
      </div>
      {filter === 'prensa' && (
        <label className="check inline"><input type="checkbox" checked={pressMine} onChange={e => setPressMine(e.target.checked)} /> <span>Solo noticias de mi equipo</span></label>
      )}
      {!data && <p className="muted">Cargando…</p>}
      {data && items.length === 0 && <p className="muted">{filter === 'pendiente' ? 'No hay nada pendiente de decidir.' : 'Sin mensajes.'}</p>}
      {days.map(([day, list]) => (
      <section key={day} className="ib-day">
      <h3>{dayName(day, state.date)}</h3>
      <ul className="inbox-list">
        {list.map(n => {
          const isPlayer = n.source === 'club' && n.kind === 'player';
          const candidates = squad?.players.filter(p => n.playerId ? p.id === n.playerId : p.name === n.from) ?? [];
          const portrait = n.portrait ?? (candidates.length === 1 ? candidates[0].portrait : null);
          const pendingHere = !!n.decision && !n.decision.resolved;
          // Las decisiones pendientes se ven abiertas; el resto, cerradas hasta que se abren (y entonces cuentan como leídas)
          const expanded = expandedById[n.id] ?? pendingHere;
          return (
            <li key={n.id} id={'msg-' + n.id} className={['ib', 'k-' + n.kind, n.source, n.read ? '' : 'unread', n.important ? 'important' : '', pendingHere ? 'pending' : ''].join(' ')}
              style={n.clubColor ? { ['--club' as string]: n.clubColor } : undefined}>
              <button className="ib-head" onClick={() => open(n, expanded)} aria-expanded={expanded}>
                <span className={'ib-ic i-' + (n.source === 'prensa' ? 'press' : n.kind)}>
                  {isPlayer || portrait ? <PlayerAvatar portrait={portrait} /> : n.source === 'prensa' && n.clubShort && n.clubColor ? <Crest club={{ short: n.clubShort, color: n.clubColor }} size="sm" /> : <Icon name={n.source === 'prensa' ? 'press' : KIND[n.kind] ?? 'info'} />}
                </span>
                <span className="ib-from">{n.from ?? (n.source === 'prensa' ? 'Prensa' : 'Club')}{n.clubShort && n.source === 'prensa' ? `, ${n.clubShort}` : ''}</span>
                <strong>{!n.read && <span className="ib-unread" title="Sin leer"><span className="sr-only">Sin leer: </span></span>}{n.title}</strong>
                {pendingHere && <em className="ib-flag">Por decidir</em>}
                {!expanded && <span className="ib-peek">{n.body}</span>}
              </button>
              {expanded && (
                <div className="ib-body">
                  {pendingHere && n.decision?.expires && <p className="ib-expiry">Responder antes del {longDate(n.decision.expires)}</p>}
                  <p>{n.body}</p>
                  {n.links && n.links.length > 0 && (
                    <nav className="ib-links" aria-label="Enlaces del mensaje">
                      {n.links.map(l => <a key={l.to} href={'#/' + l.to} className={l.to.startsWith('jugador/') ? 'ib-link player' : 'ib-link'}>{l.label}</a>)}
                    </nav>
                  )}
                  {n.decision && (
                    n.decision.resolved && n.decision.type !== 'contracts' ? (
                      <p className="ib-resolved">{n.decision.resolved === 'expired' ? 'Caducó sin respuesta.' : `Decidiste: ${n.decision.options.find(o => o.key === n.decision!.resolved)?.label ?? n.decision.resolved}.`}</p>
                    ) : (
                      <div className="ib-options">
                        {n.decision.options.map(o => (
                          <button key={o.key} className={'btn' + (o.link ? ' link-btn' : '')} disabled={busy} onClick={() => choose(n, o)}>
                            <strong>{o.label}</strong>{o.hint && <small>{o.hint}</small>}
                          </button>
                        ))}
                      </div>
                    )
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      </section>
      ))}
      {shown < items.length && <button className="btn link-btn ib-more" onClick={() => setLimit(shown + PAGE)}>Ver mensajes anteriores</button>}
    </section>
  );
}

const KIND: Record<string, string> = { medical: 'medical', board: 'board', transfer: 'mercado', match: 'directo', staff: 'cuerpo-tecnico', season: 'competiciones', player: 'carrera', info: 'info' };
/** Hoy, Ayer o la fecha */
function dayName(day: string, today: string): string {
  const d = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
  return d === 0 ? 'Hoy' : d === 1 ? 'Ayer' : longDate(day);
}
