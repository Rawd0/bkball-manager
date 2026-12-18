import './pages/Navigation.css';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, clubVars, longDate, money, PHASE, type ClubSummary, type DatabaseInfo, type State } from './api';
import { Calendar } from './pages/Calendar';
import { Competitions } from './pages/Competitions';
import { Live } from './pages/Live';
import { Scouting } from './pages/Scouting';
import { Staff } from './pages/Staff';
import { Training } from './pages/Training';
import { Facilities } from './pages/Facilities';
import { Youth } from './pages/Youth';
import { ClubView } from './pages/ClubView';
import { Finances } from './pages/Finances';
import { Career } from './pages/Career';
import { GamePage } from './pages/GamePage';
import { Home } from './pages/Home';
import { Market } from './pages/Market';
import { Prematch } from './pages/Prematch';
import { PortraitSettings } from './pages/PortraitSettings';
import { AdvancePanel, type AdvanceState, type WeekData } from './pages/Advance';
import { PlayerPage } from './pages/PlayerPage';
import { Squad } from './pages/Squad';
import { Standings } from './pages/Standings';
import { TacticPage } from './pages/TacticPage';

// ---------- Contexto de la partida ----------
interface Ctx {
  saveId: string;
  state: State;
  refresh: () => Promise<void>;
  notify: (text: string, link?: { label: string; to: string }) => void;
  version: string;
  /** Sustituye el estado con el que devuelve la API (para no pedirlo otra vez) */
  setGameState: (s: State) => void;
}
export interface ContinueResponse {
  message: string; userGameId?: string; phase: string; state: State; live?: boolean;
  stop?: 'preview' | 'live' | 'game' | 'news' | 'phase'; alerts?: { id: string; title: string; from?: string }[];
}
const GameCtx = createContext<Ctx | null>(null);
export const useGame = () => useContext(GameCtx)!;

// ---------- Rutas por hash: #/plantilla, #/jugador/ID ----------
function useRoute(): [string[], (to: string) => void] {
  const parse = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'buzon').split('/');
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => { setRoute(parse()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [route, (to: string) => { location.hash = '/' + to; }];
}
export const go = (to: string) => { location.hash = '/' + to; };

const store = {
  get: () => { try { return localStorage.getItem('bkball.save'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) localStorage.setItem('bkball.save', v); else localStorage.removeItem('bkball.save'); } catch { /* sin almacenamiento */ } },
};

export function App() {
  const [saveId, setSaveId] = useState<string | null>(store.get);
  const [state, setState] = useState<State | null>(null);
  const [version, setVersion] = useState('');
  const [toast, setToast] = useState<{ text: string; link?: { label: string; to: string } } | null>(null);

  useEffect(() => { api.get<{ version: string }>('/api/version').then(v => setVersion(v.version)).catch(() => {}); }, []);

  const refresh = useCallback(async () => {
    if (!saveId) return;
    try { setState(await api.get<State>(`/api/saves/${saveId}/state`)); }
    catch { store.set(null); setSaveId(null); setState(null); }
  }, [saveId]);
  useEffect(() => { refresh(); }, [refresh]);

  const open = (id: string | null) => { store.set(id); setSaveId(id); setState(null); go('buzon'); };
  const notify = (text: string, link?: { label: string; to: string }) => {
    setToast({ text, link });
    window.clearTimeout((notify as unknown as { t?: number }).t);
    (notify as unknown as { t?: number }).t = window.setTimeout(() => setToast(null), 7000);
  };

  if (!saveId) return <Saves onOpen={open} version={version} />;
  if (!state) return <div className="loading">Cargando partida…</div>;
  if (state.phase === 'chooseClub' || !state.club) {
    return <ChooseClub saveId={saveId} state={state} onDone={refresh} onExit={() => open(null)} />;
  }
  return (
    <GameCtx.Provider value={{ saveId, state, refresh, notify, version, setGameState: setState }}>
      <Shell onExit={() => open(null)} />
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.link && <a href={'#/' + toast.link.to} onClick={() => setToast(null)}>{toast.link.label}</a>}
          <button className="toast-x" onClick={() => setToast(null)} aria-label="Cerrar aviso">×</button>
        </div>
      )}
    </GameCtx.Provider>
  );
}

// ---------- Estructura con marcador superior y menú lateral ----------
const NAV: { title: string; links: [string, string][] }[] = [
  { title: 'Actualidad', links: [['buzon', 'Buzón']] },
  { title: 'Equipo', links: [
    ['plantilla', 'Plantilla'], ['tactica', 'Táctica'], ['entrenamiento', 'Entrenamiento'],
    ['cantera', 'Cantera'], ['cuerpo-tecnico', 'Cuerpo técnico'],
  ] },
  { title: 'Competición', links: [
    ['calendario', 'Calendario'], ['clasificacion', 'Clasificación'], ['competiciones', 'Copa y Europa'],
  ] },
  { title: 'Club', links: [
    ['mercado', 'Mercado'], ['ojeo', 'Ojeo'], ['instalaciones', 'Instalaciones'], ['finanzas', 'Finanzas'],
  ] },
  { title: 'Entrenador', links: [['carrera', 'Mi carrera']] },
];

function Shell({ onExit }: { onExit: () => void }) {
  const { state, saveId, refresh, notify, version, setGameState } = useGame();
  const [route] = useRoute();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const club = state.club!;

  // ----- Avance día a día: el calendario se mueve hasta que pasa algo o el jugador lo detiene -----
  const [adv, setAdv] = useState<AdvanceState | null>(null);
  const stopRef = useRef(false);
  // Solo puede haber un avance a la vez: un segundo bucle seguiría avanzando aunque se pulse Detener
  const runningRef = useRef(false);
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resultText = (r: ContinueResponse) => {
    const last = r.state.lastFixture;
    if (!r.userGameId || !last?.result) return null;
    const us = last.home.id === club.id;
    const [a, b] = us ? [last.result.home, last.result.away] : [last.result.away, last.result.home];
    const comp = last.comp === 'liga' ? '' : ` (${last.compName})`;
    return `${a > b ? 'Victoria' : 'Derrota'} ${a}-${b} ${us ? 'ante' : 'en'} ${us ? last.away.name : last.home.name}${comp}.`;
  };
  const runAdvance = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    stopRef.current = false;
    setBusy(true);
    const week = await api.get<WeekData>(`/api/saves/${saveId}/week`).catch(() => null);
    setAdv({ running: true, week, message: 'Avanzando…', alerts: [] });
    try {
      for (;;) {
        if (stopRef.current) { setAdv(null); notify('Avance detenido.'); return; }
        const t0 = Date.now();
        const r = await api.post<ContinueResponse>(`/api/saves/${saveId}/continue`, { mode: 'day' });
        setGameState(r.state);
        const wk = await api.get<WeekData>(`/api/saves/${saveId}/week`).catch(() => null);
        setAdv(a => a && { ...a, week: wk ?? a.week, message: r.message });
        if (r.stop === 'preview') { setAdv(null); go('previa'); return; }
        if (r.stop === 'live') { setAdv(null); go('directo'); return; }
        if (r.stop === 'game') {
          setAdv(null);
          notify(resultText(r) ?? r.message, r.userGameId ? { label: 'Ver partido', to: `partido/${r.userGameId}` } : undefined);
          if (r.alerts?.length) notify(`${resultText(r) ?? ''} Tienes mensajes nuevos en el buzón.`, { label: 'Abrir el buzón', to: 'buzon' });
          return;
        }
        if (r.stop === 'news') {
          // El calendario se oculta al pararse: el aviso queda en la notificación y en el buzón
          setAdv(null);
          const first = r.alerts?.[0];
          const more = (r.alerts?.length ?? 0) > 1 ? ` y ${r.alerts!.length - 1} más` : '';
          notify(first ? `${first.from ?? 'Club'}: ${first.title}${more}.` : 'Te esperan mensajes importantes.', { label: 'Abrir el buzón', to: 'buzon' });
          return;
        }
        if (r.stop === 'phase') { setAdv(null); notify(r.message); go('buzon'); return; }
        if (stopRef.current) { setAdv(null); notify(`Avance detenido: ${r.message}`); return; }
        await new Promise(res => setTimeout(res, Math.max(0, (reduced ? 120 : 650) - (Date.now() - t0))));
        if (stopRef.current) { setAdv(null); notify(`Avance detenido: ${r.message}`); return; }
      }
    } catch (e) {
      setAdv(null);
      notify((e as Error).message);
    } finally { runningRef.current = false; setBusy(false); refresh(); }
  };
  const stopAdvance = () => {
    stopRef.current = true;
    // Se ve al instante; el día que ya se estaba jugando termina y no se empieza otro
    setAdv(a => a && { ...a, stopping: true, message: 'Deteniendo al terminar este día…' });
  };
  const cont = () => {
    if (state.live) { go('directo'); return; }
    if (state.prematch) { go('previa'); return; }
    runAdvance();
  };

  const page = route[0];
  useEffect(() => { setMenu(false); }, [page]);
  useEffect(() => {
    if (!menu) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(false);
        document.getElementById('menu-trigger')?.focus();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [menu]);
  let content: ReactNode;
  switch (page) {
    case 'plantilla': content = <Squad />; break;
    case 'jugador': content = <PlayerPage id={route[1]} />; break;
    case 'tactica': content = <TacticPage />; break;
    case 'calendario': content = <Calendar />; break;
    case 'clasificacion': content = <Standings />; break;
    case 'competiciones': content = <Competitions id={route[1]} />; break;
    case 'ojeo': content = <Scouting />; break;
    case 'cantera': content = <Youth />; break;
    case 'cuerpo-tecnico': content = <Staff />; break;
    case 'entrenamiento': content = <Training />; break;
    case 'instalaciones': content = <Facilities />; break;
    case 'directo': content = <Live key={state.date} />; break;
    case 'previa': content = <Prematch />; break;
    case 'partido': content = <GamePage id={route[1]} />; break;
    case 'mercado': content = <Market />; break;
    case 'prensa': go('buzon?filtro=prensa'); content = null; break;
    case 'finanzas': content = <Finances />; break;
    case 'carrera': content = <Career />; break;
    case 'club': content = <ClubView id={route[1]} />; break;
    default: content = <Home />;
  }
  const next = state.nextFixture;
  const nextText = next
    ? `${next.home.id === club.id ? 'vs' : 'en'} ${next.home.id === club.id ? next.away.short : next.home.short}`
    : state.phase === 'offseason' ? 'Temporada cerrada' : '—';

  return (
    <div className="shell" style={clubVars(club.color)}>
      <header className="board">
        <button className="board-menu" id="menu-trigger" aria-controls="sections" aria-expanded={menu} onClick={() => setMenu(m => !m)} aria-label="Menú">☰</button>
        <div className="board-cell board-date">
          <span className="board-k">{PHASE[state.phase]}</span>
          <span className="board-v">{longDate(state.date)}</span>
        </div>
        <div className="board-cell">
          <span className="board-k">Próximo</span>
          <span className="board-v">{nextText}{next && <small> {longDate(next.date).replace(/ de \d{4}/, '')}</small>}</span>
        </div>
        <div className="board-cell board-rank">
          <span className="board-k">Puesto</span>
          <span className="board-v">{club.position}º</span>
        </div>
        <button className="continue" onClick={cont} disabled={busy}>{busy ? 'Avanzando…' : state.live ? 'Al partido' : state.prematch ? 'Previa del partido' : 'Continuar'}</button>
      </header>
      <nav id="sections" aria-label="Secciones" className={'side' + (menu ? ' open' : '')} onClick={() => setMenu(false)}>
        <div className="crest">
          <span className="crest-badge">{club.short}</span>
          <div>
            <strong>{club.name}</strong>
            <span>{state.managerName}, temporada {state.season}-{String((state.season + 1) % 100).padStart(2, '0')}</span>
          </div>
        </div>
        {state.live && <a href="#/directo" className={'live-link' + (page === 'directo' ? ' on' : '')}>Partido en directo<em>●</em></a>}
        {!state.live && state.prematch && <a href="#/previa" className={'live-link' + (page === 'previa' ? ' on' : '')}>Previa del partido<em>●</em></a>}
        {NAV.map(group => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.links.map(([k, label]) => {
              const active = page === k || (page === 'inicio' && k === 'buzon');
              return (
                <a key={k} href={'#/' + k} aria-current={active ? 'page' : undefined} className={active ? 'on' : ''}>
                  {label}{k === 'buzon' && state.pending + state.unread > 0 && <em>{state.pending || state.unread}</em>}
                </a>
              );
            })}
          </section>
        ))}
        <div className="side-foot">
          <span>Caja {money(club.balance)}</span>
          <button className="link" onClick={onExit}>Cambiar de partida</button>
          <span className="ver">BKBALL MANAGER v{version}</span>
        </div>
      </nav>
      <main className="main">
        {adv && <AdvancePanel adv={adv} onStop={stopAdvance} onResume={runAdvance} onClose={() => setAdv(null)} />}
        {content}
      </main>
    </div>
  );
}

// ---------- Pantalla de partidas ----------
interface SaveSummary { id: string; name: string; managerName: string; clubName: string | null; season: number; date: string; updatedAt: string }

function Saves({ onOpen, version }: { onOpen: (id: string) => void; version: string }) {
  const [saves, setSaves] = useState<SaveSummary[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [dbs, setDbs] = useState<DatabaseInfo[]>([]);
  const [db, setDb] = useState('acb-2026-27');
  const load = () => api.get<SaveSummary[]>('/api/saves').then(setSaves).catch(() => {});
  useEffect(() => { load(); api.get<DatabaseInfo[]>('/api/databases').then(setDbs).catch(() => {}); }, []);
  const create = async () => {
    setBusy(true);
    const { id } = await api.post<{ id: string }>('/api/saves', { managerName: name || 'Mánager', database: db });
    setBusy(false);
    onOpen(id);
  };
  const remove = async (s: SaveSummary) => {
    if (!confirm(`¿Borrar la partida "${s.name}"? No se puede deshacer.`)) return;
    await api.del(`/api/saves/${s.id}`);
    load();
  };
  return (
    <div className="intro">
      <div className="intro-head">
        <h1>BKBALL MANAGER</h1>
        <p>Dirige un club de la Liga Endesa: plantilla, táctica, fichajes y cuentas, jornada a jornada.</p>
      </div>
      <section className="panel">
        <h2>Nueva partida</h2>
        <form className="row" onSubmit={e => { e.preventDefault(); create(); }}>
          <label className="field">
            <span>Tu nombre como mánager</span>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Antonio" maxLength={40} />
          </label>
          {dbs.length > 0 && (
            <label className="field">
              <span>Base de datos</span>
              <select value={db} onChange={e => setDb(e.target.value)}>
                {dbs.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          )}
          <button className="btn primary" disabled={busy}>{busy ? 'Creando la liga…' : 'Crear partida'}</button>
        </form>
        {dbs.find(d => d.id === db) && <p className="muted db-desc">{dbs.find(d => d.id === db)!.description}</p>}
      </section>
      {saves.length > 0 && (
        <section className="panel">
          <h2>Partidas guardadas</h2>
          <table className="grid save-list">
            <thead><tr><th>Partida</th><th>Club</th><th>Fecha de juego</th><th /></tr></thead>
            <tbody>
              {saves.map(s => (
                <tr key={s.id}>
                  <td><button className="link strong" onClick={() => onOpen(s.id)}>{s.name}</button>
                    <small>Temporada {s.season}–{String((s.season + 1) % 100).padStart(2, '0')}</small>
                  </td>
                  <td>{s.clubName ?? 'Sin club'}</td>
                  <td>{longDate(s.date)}</td>
                  <td className="r"><button className="link danger" aria-label={'Borrar partida ' + s.name} onClick={() => remove(s)}>Borrar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <PortraitSettings />
      <p className="ver">v{version}</p>
    </div>
  );
}

// ---------- Elegir club ----------
function ChooseClub({ saveId, state, onDone, onExit }: { saveId: string; state: State; onDone: () => void; onExit: () => void }) {
  const [clubs, setClubs] = useState<ClubSummary[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { api.get<ClubSummary[]>(`/api/saves/${saveId}/clubs`).then(setClubs); }, [saveId]);
  const pick = async (id: string) => {
    try { await api.post(`/api/saves/${saveId}/club`, { clubId: id }); onDone(); }
    catch (e) { setErr((e as Error).message); }
  };
  const fired = !!state.rehire;
  return (
    <div className="intro wide">
      <div className="intro-head">
        <h1>{fired ? 'Busca un nuevo banquillo' : 'Elige tu club'}</h1>
        <p>{fired ? 'Tu etapa anterior ha terminado. Estos clubes te ofrecen su banquillo: elige dónde sigues tu carrera.'
          : `Temporada ${state.season}-${(state.season + 1) % 100}. Los grandes tienen más presupuesto y más presión; los modestos, más margen.`}</p>
      </div>
      {err && <p className="error">{err}</p>}
      <div className="club-grid">
        {clubs.map(c => (
          <button key={c.id} className="club-card" style={clubVars(c.color)} onClick={() => pick(c.id)}>
            <span className="crest-badge">{c.short}</span>
            <strong>{c.name}</strong>
            <span>{c.city}</span>
            <dl>
              <div><dt>Plantilla</dt><dd>{c.strength}/20</dd></div>
              <div><dt>Presupuesto</dt><dd>{money(c.salaryBudget)}</dd></div>
              <div><dt>Objetivo</dt><dd>{c.objective}</dd></div>
            </dl>
          </button>
        ))}
      </div>
      <button className="link" onClick={onExit}>Volver a las partidas</button>
    </div>
  );
}
