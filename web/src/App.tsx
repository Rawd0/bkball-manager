import './pages/Navigation.css';
import { Crest } from './pages/Crest';
import { Icon } from './pages/icons';
import { Activity, createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { routeOf, useSteps, type Step } from './history';
import { api, clubVars, longDate, money, PHASE, type ClubSummary, type State, seasonText } from './api';
import { Calendar } from './pages/Calendar';
import { Competitions } from './pages/Competitions';
import { Live } from './pages/Live';
import { StatsPage } from './pages/Stats';
import { Scouting } from './pages/Scouting';
import { Staff } from './pages/Staff';
import { Stories } from './pages/Stories';
import { Planner } from './pages/Planner';
import { Preseason } from './pages/Preseason';
import { Training } from './pages/Training';
import { Facilities } from './pages/Facilities';
import { Youth } from './pages/Youth';
import { ClubView } from './pages/ClubView';
import { Finances } from './pages/Finances';
import { Career } from './pages/Career';
import { LockerRoom } from './pages/LockerRoom';
import { Compare } from './pages/Compare';
import { GamePage } from './pages/GamePage';
import { Home } from './pages/Home';
import { Market } from './pages/Market';
import { Prematch } from './pages/Prematch';
import { Lobby } from './pages/Lobby';
import { PlayerPage } from './pages/PlayerPage';
import { Search } from './pages/Search';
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
export const go = (to: string) => { location.hash = '/' + to; };

const store = {
  get: () => { try { return localStorage.getItem('bkball.save'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) localStorage.setItem('bkball.save', v); else localStorage.removeItem('bkball.save'); } catch { /* sin almacenamiento */ } },
};

// Al abrir la pestaña de cero se entra al lobby; dentro de la misma pestaña, recargar sigue en la partida
const session = {
  get: () => { try { return sessionStorage.getItem('bkball.session') === '1'; } catch { return false; } },
  set: (on: boolean) => { try { if (on) sessionStorage.setItem('bkball.session', '1'); else sessionStorage.removeItem('bkball.session'); } catch { /* sin almacenamiento */ } },
};

export function App() {
  const [lobby, setLobby] = useState(() => !session.get());
  const [saveId, setSaveId] = useState<string | null>(() => (session.get() ? store.get() : null));
  const [state, setState] = useState<State | null>(null);
  const [version, setVersion] = useState('');
  const [toast, setToast] = useState<{ text: string; link?: { label: string; to: string } } | null>(null);

  useEffect(() => { api.get<{ version: string }>('/api/version').then(v => setVersion(v.version)).catch(() => {}); }, []);

  const refresh = useCallback(async () => {
    if (!saveId) return;
    try { setState(await api.get<State>(`/api/saves/${saveId}/state`)); }
    catch { store.set(null); session.set(false); setLobby(true); setSaveId(null); setState(null); }
  }, [saveId]);
  useEffect(() => { refresh(); }, [refresh]);

  const open = (id: string) => { store.set(id); session.set(true); setLobby(false); setSaveId(id); setState(null); go('buzon'); };
  const toLobby = () => { session.set(false); setLobby(true); setSaveId(null); setState(null); };
  // Aviso estable: la misma función en todos los renders y, si el texto no cambia, el aviso no se vuelve a montar
  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((text: string, link?: { label: string; to: string }) => {
    setToast(cur => (cur && cur.text === text && cur.link?.to === link?.to ? cur : { text, link }));
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 7000);
  }, []);

  if (lobby || !saveId) return <Lobby onOpen={open} version={version} last={store.get()} />;
  if (!state) return <div className="loading">Cargando partida…</div>;
  if (state.phase === 'chooseClub' || !state.club) {
    return <ChooseClub saveId={saveId} state={state} onDone={refresh} onExit={toLobby} />;
  }
  return (
    <GameCtx.Provider value={{ saveId, state, refresh, notify, version, setGameState: setState }}>
      <Shell key={saveId + state.club.id} onExit={toLobby} />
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
  { title: 'Actualidad', links: [['buzon', 'Buzón'], ['historias', 'Historias']] },
  { title: 'Equipo', links: [
    ['plantilla', 'Plantilla'], ['vestuario', 'Vestuario'], ['comparar', 'Comparar'], ['tactica', 'Táctica'], ['entrenamiento', 'Entrenamiento'], ['pretemporada', 'Pretemporada'],
    ['cantera', 'Cantera'], ['cuerpo-tecnico', 'Cuerpo técnico'],
  ] },
  { title: 'Competición', links: [
    ['calendario', 'Calendario'], ['clasificacion', 'Clasificación'], ['competiciones', 'Copa y Europa'], ['estadisticas', 'Estadísticas'],
  ] },
  { title: 'Club', links: [
    ['planificador', 'Planificador'], ['mercado', 'Mercado'], ['ojeo', 'Ojeo'], ['instalaciones', 'Instalaciones'], ['finanzas', 'Finanzas'],
  ] },
  { title: 'Entrenador', links: [['carrera', 'Mi carrera']] },
];

const PAGE_NAMES: Record<string, string> = { inicio: 'Buzón', jugador: 'la ficha del jugador', club: 'la ficha del club', partido: 'el partido', previa: 'la previa', directo: 'el directo' };
/** Las fichas llevan su propio título (el jugador, el club); las secciones, el nombre del menú */
const stepName = (step: Step) => { const route = routeOf(step.hash); return (['jugador', 'club', 'partido'].includes(route[0]) && step.title) || pageName(route); };
const pageName = ([page]: string[]) => PAGE_NAMES[page] ?? NAV.flatMap(g => g.links).find(([k]) => k === page)?.[1] ?? 'la pantalla anterior';

/** Una pantalla del historial. Solo se vuelve a pintar si cambia su dirección o la partida */
const Page = memo(function Page({ hash }: { hash: string }) {
  const { state } = useGame(), route = routeOf(hash);
  switch (route[0]) {
    case 'plantilla': return <Squad />;
    case 'jugador': return <PlayerPage id={route[1]} />;
    case 'tactica': return <TacticPage open={route[1]} />;
    case 'calendario': return <Calendar />;
    case 'clasificacion': return <Standings />;
    case 'competiciones': return <Competitions id={route[1]} stats={route[2] === 'estadisticas'} />;
    case 'estadisticas': return <StatsPage id={route[1]} />;
    case 'ojeo': return <Scouting />;
    case 'cantera': return <Youth />;
    case 'cuerpo-tecnico': return <Staff />;
    case 'entrenamiento': return <Training />;
    case 'pretemporada': return <Preseason />;
    case 'historias': return <Stories />;
    case 'planificador': return <Planner />;
    case 'instalaciones': return <Facilities />;
    case 'directo': return <Live key={state.date} />;
    case 'previa': return <Prematch />;
    case 'partido': return <GamePage id={route[1]} />;
    case 'mercado': return <Market />;
    case 'finanzas': return <Finances />;
    case 'carrera': return <Career />;
    case 'comparar': return <Compare />;
    case 'vestuario': return <LockerRoom />;
    case 'club': return <ClubView id={route[1]} />;
    default: return <Home />;
  }
});

function Shell({ onExit }: { onExit: () => void }) {
  const { state, saveId, refresh, notify, version, setGameState } = useGame();
  const steps = useSteps(`${saveId} ${state.club!.id}`, 14, p => p !== 'directo' && p !== 'previa', p => p === 'tactica', pageName);
  const route = routeOf(steps.now.hash);
  // Cada pantalla vuelve a donde estaba; una nueva empieza por arriba
  const shown = useRef('');
  useLayoutEffect(() => {
    if (shown.current === steps.now.id) return;
    shown.current = steps.now.id;
    window.scrollTo(0, steps.now.y);
    for (const [el, left, top] of steps.now.inner) { el.scrollLeft = left; el.scrollTop = top; }
  }, [steps.now]);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const club = state.club!;

  // ----- Avance día a día: los días pasan hasta que ocurre algo o el jugador lo detiene -----
  // Sin ventanas emergentes: al parar, siempre al buzón (salvo la previa o el directo de un partido).
  const [advancing, setAdvancing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const stopRef = useRef(false);
  // Solo puede haber un avance a la vez: un segundo bucle seguiría avanzando aunque se pulse Detener
  const runningRef = useRef(false);
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const runAdvance = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    stopRef.current = false;
    setAdvancing(true); setStopping(false);
    let to = 'buzon';
    try {
      for (;;) {
        if (stopRef.current) break;
        const t0 = Date.now();
        const r = await api.post<ContinueResponse>(`/api/saves/${saveId}/continue`, { mode: 'day' });
        setGameState(r.state);
        if (r.stop === 'preview') { to = 'previa'; break; }
        if (r.stop === 'live') { to = 'directo'; break; }
        if (r.stop) break;      // partido simulado, aviso importante o cambio de fase: todo queda en el buzón
        if (stopRef.current) break;
        await new Promise(res => setTimeout(res, Math.max(0, (reduced ? 120 : 650) - (Date.now() - t0))));
      }
      go(to);
      window.scrollTo(0, 0);
    } catch (e) {
      notify((e as Error).message);
    } finally { runningRef.current = false; setAdvancing(false); setStopping(false); setBusy(false); refresh(); }
  };
  const completeSquad = async () => {
    setBusy(true);
    try { const r = await api.post<{ message: string; state: State }>(`/api/saves/${saveId}/squad/complete`); setGameState(r.state); notify(r.message); }
    catch (e) { notify((e as Error).message); }
    finally { setBusy(false); refresh(); }
  };
  const stopAdvance = () => { stopRef.current = true; setStopping(true); };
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
  // Una por pantalla abierta, siempre en el mismo orden para que no se muevan de sitio
  const screens = [...new Map(steps.alive.map(x => [x.group, x])).values()].sort((a, b) => a.n - b.n);
  const next = state.nextFixture;
  const nextText = next
    ? `${next.home.id === club.id ? 'vs' : 'en'} ${next.home.id === club.id ? next.away.short : next.home.short}`
    : state.phase === 'offseason' ? 'Temporada cerrada' : '—';

  return (
    <div className="shell" style={clubVars(club.color)}>
      <header className={'board' + (advancing ? ' advancing' : '')} aria-busy={advancing}>
        <button className="board-menu" id="menu-trigger" aria-controls="sections" aria-expanded={menu} onClick={() => setMenu(m => !m)} aria-label="Menú">☰</button>
        <div className="board-cell board-date">
          <span className="board-k">{state.leagueStage === 'done' && state.phase !== 'offseason' ? 'Tu liga ha terminado' : PHASE[state.phase]}</span>
          <span className="board-v">{longDate(state.date)}</span>
        </div>
        <div className="board-cell">
          <span className="board-k">Próximo</span>
          <span className="board-v">{nextText}{next && <small> {longDate(next.date).replace(/ de \d{4}/, '')}</small>}</span>
        </div>
        <div className="board-cell board-rank">
          <span className="board-k">Puesto</span>
          <span className="board-v">{state.places.length ? `${club.position}.º` : '—'}</span>
        </div>
        <div className="board-nav" role="group" aria-label="Moverse por lo que has visto">
          <button onClick={() => history.back()} disabled={!steps.back || advancing} aria-label={steps.back ? `Volver a ${stepName(steps.back)}` : 'Atrás'} title={steps.back ? `Volver a ${stepName(steps.back)}` : 'No hay nada antes'}><Icon name="atras" /></button>
          <button onClick={() => history.forward()} disabled={!steps.forward || advancing} aria-label={steps.forward ? `Ir a ${stepName(steps.forward)}` : 'Adelante'} title={steps.forward ? `Ir a ${stepName(steps.forward)}` : 'No hay nada después'}><Icon name="adelante" /></button>
        </div>
        <Search />
        {advancing
          ? <button className="continue stop" onClick={stopAdvance} disabled={stopping}>{stopping ? 'Deteniendo…' : 'Detener'}</button>
          : <button className="continue" onClick={cont} disabled={busy}>{state.live ? 'Al partido' : state.prematch ? 'Previa del partido' : 'Continuar'}</button>}
      </header>
      <nav id="sections" aria-label="Secciones" className={'side' + (menu ? ' open' : '')} onClick={() => setMenu(false)}>
        <div className="crest">
          <Crest club={club} />
          <div>
            <strong>{club.name}</strong>
            <span>{state.managerName}, temporada {seasonText(state.season)}</span>
          </div>
        </div>
        {state.live && <a href="#/directo" className={'live-link' + (page === 'directo' ? ' on' : '')}><Icon name="directo" /><span>Partido en directo</span><em>●</em></a>}
        {!state.live && state.prematch && <a href="#/previa" className={'live-link' + (page === 'previa' ? ' on' : '')}><Icon name="previa" /><span>Previa del partido</span><em>●</em></a>}
        {NAV.map(group => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.links.filter(([k]) => k !== 'pretemporada' || state.preseason || page === k).map(([k, label]) => {
              const active = page === k || (page === 'inicio' && k === 'buzon');
              return (
                <a key={k} href={'#/' + k} aria-current={active ? 'page' : undefined} className={active ? 'on' : ''}>
                  <Icon name={k} /><span>{label}</span>{k === 'buzon' && state.pending + state.unread > 0 && <em>{state.pending || state.unread}</em>}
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
        {!!state.missing && !state.live && (
          <section className="short-squad" role="status">
            <div>
              <h2>{state.missing === 1 ? 'Te falta un jugador para poder seguir' : `Te faltan ${state.missing} jugadores para poder seguir`}</h2>
              <p>La plantilla necesita 10 como mínimo. Fíchalos tú o deja que la dirección deportiva la complete con agentes libres por una temporada, repartiendo el margen salarial que os queda.</p>
            </div>
            <div className="ss-actions"><a className="btn" href="#/mercado?tab=free">Ver agentes libres</a><button className="btn primary" onClick={completeSquad} disabled={busy}>Que la complete la dirección deportiva</button></div>
          </section>
        )}
        {screens.map(s => <Activity key={s.group} mode={s.group === steps.now.group ? 'visible' : 'hidden'}><Page hash={s.hash} /></Activity>)}
      </main>
      {page !== 'directo' && page !== 'previa' && (
        <nav className="tabbar" aria-label="Accesos rápidos">
          {([['buzon', 'Buzón'], ['plantilla', 'Plantilla'], ['tactica', 'Táctica'], ['calendario', 'Calendario']] as const).map(([k, l]) => {
            const active = !menu && (page === k || (page === 'inicio' && k === 'buzon'));
            return <a key={k} href={'#/' + k} className={active ? 'on' : ''} aria-current={active ? 'page' : undefined}><Icon name={k} /><span>{l}</span>{k === 'buzon' && state.pending > 0 && <em>{state.pending}</em>}</a>;
          })}
          <button type="button" className={menu ? 'on' : ''} aria-expanded={menu} aria-controls="sections" onClick={() => setMenu(m => !m)}><Icon name="mas" /><span>{menu ? 'Cerrar' : 'Más'}</span></button>
        </nav>
      )}
    </div>
  );
}

// ---------- Elegir club ----------
function ChooseClub({ saveId, state, onDone, onExit }: { saveId: string; state: State; onDone: () => void; onExit: () => void }) {
  const [clubs, setClubs] = useState<(ClubSummary & { foreign?: boolean })[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { api.get<(ClubSummary & { foreign?: boolean })[]>(`/api/saves/${saveId}/clubs`).then(setClubs); }, [saveId]);
  const pick = async (id: string) => {
    try { await api.post(`/api/saves/${saveId}/club`, { clubId: id }); onDone(); }
    catch (e) { setErr((e as Error).message); }
  };
  const fired = !!state.rehire;
  // Al empezar se elige primero la división; quien busca banquillo ve todas sus ofertas juntas
  const leagues = [...new Map(clubs.map(c => [c.league.id, c.league])).values()].sort((a, b) => a.tier - b.tier);
  const [league, setLeague] = useState('');
  const split = !fired && leagues.length > 1, current = split ? leagues.find(l => l.id === league) ?? leagues[0] : null;
  const shown = current ? clubs.filter(c => c.league.id === current.id) : clubs;
  return (
    <div className="intro wide">
      <div className="intro-head">
        <h1>{fired ? 'Busca un nuevo banquillo' : 'Elige tu club'}</h1>
        <p>{fired ? `Tu etapa anterior ha terminado. Estos clubes te ofrecen su banquillo: elige dónde sigues tu carrera.${clubs.some(c => c.foreign) ? ' Si te vas a otro país, la partida se muda contigo.' : ''}`
          : `Temporada ${state.season}-${(state.season + 1) % 100}. Los grandes tienen más presupuesto y más presión; los modestos, más margen.`}</p>
      </div>
      {err && <p className="error">{err}</p>}
      {current && (
        <div className="club-leagues" role="group" aria-label="División">
          {leagues.map(l => (
            <button key={l.id} aria-pressed={l.id === current.id} className={l.id === current.id ? 'on' : ''} onClick={() => setLeague(l.id)}>
              <strong>{l.name}</strong>
              <span>{l.tier === 1 ? 'La primera división: playoffs por el título, Copa y Europa.' : 'La segunda división: plantillas cortas, poco dinero y dos plazas de ascenso.'}</span>
            </button>
          ))}
        </div>
      )}
      <div className="club-grid">
        {shown.map(c => (
          <button key={c.id} className="club-card" style={clubVars(c.color)} onClick={() => pick(c.id)}>
            <Crest club={c} size="lg" />
            <strong>{c.name}</strong>
            <span>{c.city}{fired && leagues.length > 1 ? `, ${c.league.name}` : ''}{c.foreign ? ` (${c.league.country})` : ''}</span>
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
