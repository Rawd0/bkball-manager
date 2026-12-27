import type { BoardPlay } from '../../../src/engine/board';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Reactions, type Reaction } from './Prematch';
import { api, clubVars, type Tactic, type PlayerRow } from '../api';
import { go, useGame } from '../App';
import { LiveCourt, buildUp, colorsClash, type CourtEvent, type CourtHandle, type CourtTeam, type Lineups } from './LiveCourt';
import { Crest, Loading, PlayerAvatar, useLoad } from './shared';
import { BoxTable, TeamCompare, type BoxSide } from './BoxScore';
import { ExtraCompare, FlowChart, MomentumBar, ShotChart, type ChartSide, type Extra, type Flow, type Shot } from './MatchCharts';
import './Live.css';

interface Instructions { shots?: -1 | 0 | 1; zone?: 'auto' | 'dentro' | 'triple'; creator?: boolean; crash?: boolean; defense?: 'conservadora' | 'normal' | 'agresiva'; mark?: string | null }
interface LivePlayer {
  id: string; name: string; portrait?: string | null; pos: string; position: number; onCourt: boolean; energy: number; fouls: number; starter: boolean;
  dorsal: number | null; hurt: boolean;
  /** Puesto que ocupa en pista (1–5) y comodidad en él (0–100) */
  slot: number | null; fit: number | null;
  /** Comodidad 0–100 en cada puesto (1–5) */
  posFit: Record<number, number> | null;
  min: number; pts: number; reb: number; ast: number; pir: number; rating: number;
  line: {
    fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number; oreb: number; dreb: number;
    stl: number; blk: number; tov: number; pf: number; plusMinus: number; started: boolean; seconds: number;
  };
}
interface LiveSide {
  id: string; name: string; short: string; color: string; foreign: boolean; extra: Extra; scheme: CourtTeam['scheme']; fullCourt: boolean;
  pts: number; quarters: number[]; teamFouls: number; timeoutsLeft: number; players: LivePlayer[];
}
interface Option { key: string; label: string; text: string }
interface LiveView {
  fixtureId: string; comp: string; compName: string; label: string | null; neutral: boolean; date: string;
  userSide: 0 | 1; period: number; clock: number; done: boolean; between: boolean;
  home: LiveSide; away: LiveSide; tactic: Tactic; autoSubs: boolean;
  systems: { id: string; name: string }[]; currentSystem: string | null; courtFamiliarity: number;
  plan: { auto: boolean; rules: { when: string; margin: number; fromPeriod: number; system: string }[] };
  run: { side: 0 | 1; pts: number } | null; advice: string[]; events: CourtEvent[]; allEvents: number;
  halftime: { available: boolean; done: { tone: string; reactions: Reaction[] } | null; tones: Option[] };
  momentum: number; ball: 0 | 1; winProb: number;
  crowd: { edge: number; attendance: number | null; capacity: number | null; arena: string | null };
  orders: { active: { kind: string; left: number } | null; wait: number; list: Option[] };
  timeoutPlans: Option[]; instructions: Record<string, Instructions>; rivalBench: string[];
  moment: { attack: boolean; clock: number; diff: number } | null;
  flow: Flow; shots: Shot[];
  /** Jugadas de tu cuaderno y dibujo de las que se están jugando */
  ownPlays: { id: string; name: string; known: number; finisher: number }[]; drawn: Record<string, BoardPlay>;
}

/** Velocidades: con animación (escala de tiempo), solo las jugadas clave o a saltos */
const SPEEDS = [
  { key: 'immersive', label: 'Inmersivo', scale: 1, n: 1 },
  { key: 'slow', label: 'Lento', scale: 0.62, n: 1 },
  { key: 'normal', label: 'Normal', scale: 0.36, n: 1 },
  { key: 'key', label: 'Jugadas clave', scale: 0, n: 1 },
  { key: 'fast', label: 'Rápido', scale: 0, n: 3 },
] as const;
type Speed = (typeof SPEEDS)[number]['key'];

/** Lo que merece verse despacio en «Jugadas clave» */
function isKey(e: CourtEvent, userDiff: number): boolean {
  const d = e.d;
  if (!d) return false;
  const late = e.period >= 4 && e.clock <= 120 && Math.abs(userDiff) <= 7;
  if (d.k === 'shot') return late || !!d.dunk || !!d.and1 || !!d.blocked || (!!d.made && Math.abs(e.m ?? 0) >= 42);
  if (d.k === 'to') return late || (!!d.a && Math.abs(e.m ?? 0) >= 38);
  return d.k === 'injury' || (late && d.k === 'ft');
}

/** Opciones de partido que se cambian con un toque */
const QUICK: { key: 'clock' | 'fouls' | 'defFocus' | 'rotation'; label: string; def: string; opts: [string, string][] }[] = [
  { key: 'clock', label: 'Reloj', def: 'normal', opts: [['normal', 'Normal'], ['agotar', 'Agotar posesiones'], ['rapido', 'Jugar rápido']] },
  { key: 'fouls', label: 'Faltas', def: 'normal', opts: [['normal', 'Normal'], ['evitar', 'Evitar faltas'], ['tactica', 'Falta táctica al final']] },
  { key: 'defFocus', label: 'Qué cerrar', def: 'equilibrada', opts: [['equilibrada', 'Equilibrado'], ['cerrar_zona', 'Cerrar la zona'], ['negar_triple', 'Negar el triple']] },
  { key: 'rotation', label: 'Rotación', def: 'normal', opts: [['corta', 'Corta'], ['normal', 'Normal'], ['larga', 'Larga']] },
];

/** Lado del directo en el formato del cuadro de estadísticas */
const toBox = (s: LiveSide): BoxSide => ({
  name: s.name, short: s.short, color: s.color, foreign: s.foreign, pts: s.pts,
  lines: s.players.map(p => ({
    playerId: p.id, name: p.name, min: p.min, pts: p.pts, ast: p.ast, pir: p.pir, onCourt: p.onCourt,
    ...p.line, started: p.line.started || p.starter,
  })),
});
const toChart = (s: LiveSide): ChartSide & { extra: Extra } => ({ id: s.id, name: s.name, short: s.short, color: s.color, players: s.players, extra: s.extra });
const toCourt = (s: LiveSide): CourtTeam => ({ id: s.id, short: s.short, color: s.color, scheme: s.scheme, fullCourt: s.fullCourt, people: s.players.map(p => ({ id: p.id, name: p.name, dorsal: p.dorsal, energy: p.energy })) });
const lineupsOf = (v: LiveView): Lineups => [v.home, v.away].map(s => s.players.filter(p => p.onCourt).sort((a, b) => (a.slot ?? 9) - (b.slot ?? 9)).map(p => p.id)) as Lineups;

/** Quintetos tras un cambio o un intercambio de puestos */
function afterEvent(l: Lineups, e: CourtEvent): Lineups {
  const d = e.d;
  if (!d?.p || !d.o || (d.k !== 'sub' && d.k !== 'swap')) return l;
  return l.map(five => {
    if (d.k === 'sub') return five.map(id => (id === d.o ? d.p! : id));
    return five.includes(d.p!) ? five.map(id => (id === d.p ? d.o! : id === d.o ? d.p! : id)) : five;
  }) as Lineups;
}

/** Estadísticas del partido mientras se juega: comparativa, cuadros, evolución y carta de tiro */
function LiveStats({ v }: { v: LiveView }) {
  const [tab, setTab] = useState<'teams' | 'home' | 'away' | 'flow' | 'shots'>('teams');
  const home = toBox(v.home), away = toBox(v.away);
  const tabs = [['teams', 'Equipos'], ['home', v.home.short], ['away', v.away.short], ['flow', 'Evolución'], ['shots', 'Tiros']] as const;
  return (
    <section className="panel lv-stats">
      <div className="row-between">
        <h2>Estadísticas</h2>
        <div className="tabs" role="tablist">
          {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </div>
      {tab === 'teams' && <><TeamCompare home={home} away={away} /><ExtraCompare home={toChart(v.home)} away={toChart(v.away)} shots={v.shots} /></>}
      {tab === 'home' && <BoxTable side={home} live />}
      {tab === 'away' && <BoxTable side={away} live />}
      {tab === 'flow' && <FlowChart flow={v.flow} home={toChart(v.home)} away={toChart(v.away)} periods={v.period} />}
      {tab === 'shots' && <ShotChart shots={v.shots} home={toChart(v.home)} away={toChart(v.away)} start={v.userSide} />}
    </section>
  );
}

const SLOT_SHORT = ['', 'B', 'E', 'A', 'AP', 'P'];
const SLOT_NAME = ['', 'base', 'escolta', 'alero', 'ala-pívot', 'pívot'];
const comfort = (v: number) => (v >= 96 ? 'su puesto' : v >= 84 ? 'muy cómodo' : v >= 70 ? 'competente' : v >= 56 ? 'aceptable' : 'forzado');

const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const periodName = (p: number) => (p <= 4 ? `${p}.º cuarto` : `Prórroga ${p - 4}`);

const SLIDERS: { key: 'pace' | 'shotBias' | 'defPressure' | 'offRebFocus'; label: string; low: string; high: string; min: number }[] = [
  { key: 'pace', label: 'Ritmo', low: 'Pausado', high: 'Correr', min: 0 },
  { key: 'shotBias', label: 'Selección de tiro', low: 'Dentro', high: 'Triple', min: -1 },
  { key: 'defPressure', label: 'Presión defensiva', low: 'Conservadora', high: 'Agresiva', min: 0 },
  { key: 'offRebFocus', label: 'Rebote ofensivo', low: 'Volver', high: 'Cargar', min: 0 },
];

function Energy({ v }: { v: number }) {
  const cls = v >= 80 ? 'good' : v >= 65 ? 'mid' : 'bad';
  return <span className="lv-energy" role="meter" aria-label="Energía" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} title={`Energía ${v} %`}><i className={cls} style={{ width: v + '%' }} /></span>;
}
function Fouls({ n }: { n: number }) {
  return (
    <span className={'lv-fouls' + (n >= 4 ? ' danger' : '')} title={`${n} faltas`} aria-label={`${n} faltas`}>
      {[0, 1, 2, 3, 4].map(i => <i key={i} className={i < n ? 'on' : ''} />)}
    </span>
  );
}

/** Instrucciones de un jugador durante el partido */
function PlayerOrders({ p, ins, rivals, onChange }: { p: LivePlayer; ins: Instructions; rivals: LivePlayer[]; onChange: (next: Instructions) => void }) {
  const set = (patch: Instructions) => onChange({ ...ins, ...patch });
  const Seg = <T extends string | number>({ label, value, opts, pick }: { label: string; value: T; opts: [T, string][]; pick: (v: T) => void }) => (
    <div className="lv-seg"><span>{label}</span>
      <div className="tabs" role="radiogroup" aria-label={label}>{opts.map(([k, l]) => <button key={String(k)} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>)}</div>
    </div>
  );
  return (
    <div className="lv-ins" aria-label={`Instrucciones para ${p.name}`}>
      <Seg label="Tiro" value={ins.shots ?? 0} opts={[[-1, 'Menos'], [0, 'Normal'], [1, 'Más']]} pick={v => set({ shots: v as -1 | 0 | 1 })} />
      <Seg label="Zona" value={ins.zone ?? 'auto'} opts={[['auto', 'Libre'], ['dentro', 'Dentro'], ['triple', 'Triple']]} pick={v => set({ zone: v as Instructions['zone'] })} />
      <Seg label="Defensa" value={ins.defense ?? 'normal'} opts={[['conservadora', 'Sin faltas'], ['normal', 'Normal'], ['agresiva', 'Encima']]} pick={v => set({ defense: v as Instructions['defense'] })} />
      <div className="lv-seg"><span>Papel</span>
        <div className="lv-marks">
          <button aria-pressed={!!ins.creator} className={'chip' + (ins.creator ? ' on' : '')} onClick={() => set({ creator: !ins.creator })}>Que organice</button>
          <button aria-pressed={!!ins.crash} className={'chip' + (ins.crash ? ' on' : '')} onClick={() => set({ crash: !ins.crash })}>Al rebote ofensivo</button>
        </div>
      </div>
      <label className="field lv-select"><span>Defiende a</span>
        <select value={ins.mark ?? ''} onChange={e => set({ mark: e.target.value || null })}>
          <option value="">El de su puesto</option>
          {rivals.map(r => <option key={r.id} value={r.id}>{r.pos} {r.name} ({r.pts} pts)</option>)}
        </select>
      </label>
    </div>
  );
}

const views = ['Pista', 'Cambios', 'Datos', 'Táctica', 'Relato'] as const;

export function Live() {
  const { saveId, state, refresh, notify } = useGame();
  const [v, setV] = useState<LiveView | null>(null);
  const { data: squad } = useLoad<{ players: PlayerRow[] }>(`/api/saves/${saveId}/squad`, [state.date]);
  const portraits = new Map(squad?.players.map(p => [p.id, p.portrait]));
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  // Modo inmersivo: cuántas acciones se han mostrado ya (las nuevas se revelan una a una)
  const [shown, setShown] = useState<number | null>(null);
  const [speed, setSpeedState] = useState<Speed>(() => {
    try { const k = localStorage.getItem('bkball.speed') as Speed; return SPEEDS.some(s => s.key === k) ? k : 'immersive'; } catch { return 'immersive'; }
  });
  const setSpeed = (k: Speed) => { setSpeedState(k); try { localStorage.setItem('bkball.speed', k); } catch { /* sin almacenamiento */ } };
  const [pauseOnAdvice, setPauseOnAdvice] = useState(true);
  const [outSel, setOutSel] = useState<string | null>(null);
  const [tactic, setTactic] = useState<Tactic | null>(null);
  const [showTactic, setShowTactic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<typeof views[number]>('Pista');
  const dock = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<string>>(new Set());
  const playingRef = useRef(false);
  const shownRef = useRef<number | null>(null);
  const totalRef = useRef(0);
  /** Lo que se veía antes de la última tanda: hasta que la jugada se resuelve en la pista no cambian las cifras */
  const before = useRef<LiveView | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const court = useRef<CourtHandle>(null);
  const five = useRef<Lineups>([[], []]);
  const [timeoutOpen, setTimeoutOpen] = useState(false);
  const [drawFor, setDrawFor] = useState('');
  const [lastFor, setLastFor] = useState('');
  const [drawPlay, setDrawPlay] = useState('');
  const [lastPlay, setLastPlay] = useState('');
  const [narration, setNarration] = useState('');
  playingRef.current = playing;

  const load = useCallback(async () => {
    try {
      const d = await api.get<LiveView>(`/api/saves/${saveId}/live`);
      setV(d); totalRef.current = d.allEvents; five.current = lineupsOf(d); d.advice.forEach(a => seen.current.add(a));
      // La última jugada se enseña ya resuelta en cuanto la pista está lista
      requestAnimationFrame(() => court.current?.show(d.events.find(e => e.d?.k === 'shot') ?? null, five.current));
    }
    catch (e) { setError((e as Error).message); }
  }, [saveId]);
  useEffect(() => { load(); }, [load]);
  // Una posesión decisiva o la charla del descanso no pueden quedar fuera de la vista
  const callout = !playing && !!v && !v.done && (v.moment ? 'final' : v.between && v.halftime.available ? 'charla' : '');
  useEffect(() => { if (callout) top.current?.scrollIntoView({ block: 'start' }); }, [callout]);
  useEffect(() => {
    if (!timeoutOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setTimeoutOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [timeoutOpen]);

  const apply = (d: LiveView, deferStop = false) => {
    setV(old => { before.current = old; return d; });
    totalRef.current = d.allEvents;
    const fresh = d.advice.filter(a => !seen.current.has(a));
    d.advice.forEach(a => seen.current.add(a));
    if ((!deferStop && (d.done || d.between || d.moment)) || (!deferStop && pauseOnAdvice && fresh.length)) setPlaying(false);
    return fresh.length > 0;
  };

  const step = useCallback(async (mode: number | 'period' | 'end', deferStop = false) => {
    const d = await api.post<LiveView>(`/api/saves/${saveId}/live/step`, { mode });
    const advised = apply(d, deferStop);
    if (!deferStop) { five.current = lineupsOf(d); court.current?.show(d.events.find(e => e.d?.k === 'shot') ?? null, five.current); setShown(null); }
    return Object.assign(d, { advised });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveId, pauseOnAdvice]);

  // Reproducción: una petición tras otra, sin solaparse
  useEffect(() => {
    if (!playing) return;
    let stop = false;
    const sp = SPEEDS.find(s => s.key === speed)!;
    // Al reanudar, lo ya ocurrido se da por visto: solo se animan las acciones nuevas
    shownRef.current = totalRef.current;
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
    (async () => {
      while (!stop && playingRef.current) {
        try {
          const prevAll = shownRef.current ?? 0;
          const d = await step(sp.n, true);
          // Las jugadas nuevas se enseñan una a una, cada una con su animación
          const fresh = d.events.slice(0, Math.max(0, d.allEvents - prevAll)).reverse();
          for (let i = 0; i < fresh.length && !stop; i++) {
            const e = fresh[i];
            five.current = afterEvent(five.current, e);
            const diff = d.userSide === 0 ? e.score[0] - e.score[1] : e.score[1] - e.score[0];
            const highlight = sp.key === 'key' && isKey(e, diff);
            const reveal = () => { setNarration(''); setShown(prevAll + i + 1); shownRef.current = prevAll + i + 1; };
            if (sp.scale > 0 || highlight) {
              // El marcador y el texto esperan a que la jugada se resuelva en la pista
              const r = court.current?.play(e, five.current, highlight ? 0.85 : sp.scale) ?? { ms: 600, reveal: 0 };
              if (r.reveal > 250) { setShown(prevAll + i); setNarration(buildUp(e, toCourt(d.home), toCourt(d.away), d.drawn)); await wait(r.reveal); }
              reveal();
              await wait(Math.max(0, r.ms - r.reveal) + (highlight ? 350 : 0));
              continue;
            }
            reveal();
            if (i === fresh.length - 1) { court.current?.show(e, five.current); await wait(sp.key === 'key' ? 70 : 320); }
          }
          if (stop) break;
          five.current = lineupsOf(d);
          if (d.done || d.between || d.moment || (pauseOnAdvice && d.advised)) { setPlaying(false); break; }
        } catch (e) { notify((e as Error).message); setPlaying(false); break; }
      }
      setNarration('');
      setShown(null);
    })();
    return () => { stop = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, step, notify]);

  const act = async (body: unknown, okText?: string) => {
    try {
      const d = await api.post<LiveView>(`/api/saves/${saveId}/live/action`, body);
      const before = totalRef.current;
      setV(d); totalRef.current = d.allEvents;
      five.current = lineupsOf(d);
      const last = d.allEvents > before ? d.events[0] : null;
      if (last && ['sub', 'swap', 'timeout'].includes(last.d?.k ?? '')) court.current?.play(last, five.current, 0.6);
      if (okText) notify(okText);
      return true;
    } catch (e) { notify((e as Error).message); return false; }
  };

  const finish = async () => {
    setBusy(true);
    setPlaying(false);
    try {
      const r = await api.post<{ gameId: string | null; message: string }>(`/api/saves/${saveId}/live/finish`);
      // Primero se sale de la pista: al refrescar cambia el día y ya no hay directo que enseñar
      go(r.gameId ? 'partido/' + r.gameId : 'inicio');
      await refresh();
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };

  if (!v) {
    if (error && !state.live) {
      return (
        <div className="panel">
          <h1>Partido en directo</h1>
          <p className="muted">Ahora mismo no hay ningún partido en directo. Pulsa Continuar y, cuando juegue tu equipo, el partido se abrirá aquí.</p>
        </div>
      );
    }
    return <Loading error={error} />;
  }

  // Se ocultan las jugadas que aún no se han enseñado (también en el marcador y en las estadísticas)
  const hidden = playing && shown != null ? Math.max(0, v.allEvents - shown) : 0;
  const panel = hidden > 0 && before.current?.fixtureId === v.fixtureId ? before.current : v;
  const me = panel.userSide === 0 ? panel.home : panel.away;
  const rival = panel.userSide === 0 ? panel.away : panel.home;
  const onCourt = me.players.filter(p => p.onCourt).sort((a, b) => (a.slot ?? a.position) - (b.slot ?? b.position));
  const bench = me.players.filter(p => !p.onCourt).sort((a, b) => b.energy - a.energy || b.rating - a.rating);
  const visible = v.events.slice(hidden);
  const selected = onCourt.find(p => p.id === outSel);
  const chrono = visible.slice().reverse();
  const score: [number, number] = hidden && visible[0] ? visible[0].score : [v.home.pts, v.away.pts];
  const status = v.done ? 'Final' : v.between ? (v.period === 3 ? 'Descanso' : v.period > 4 ? 'Final del tiempo reglamentario' : `Final del ${v.period - 1}.º cuarto`) : periodName(v.period);
  const curTactic = tactic ?? v.tactic;
  const won = v.done && me.pts > rival.pts;
  const momentum = visible[0]?.m ?? v.momentum;
  const myProb = panel.userSide === 0 ? panel.winProb : 100 - panel.winProb;
  const moment = !playing && !v.done ? v.moment : null;
  const decide = async (body: unknown) => { if (await act(body)) setPlaying(true); };
  const callTimeout = async (plan: string, play = drawPlay, shooter = drawFor) => {
    setTimeoutOpen(false);
    setPlaying(false);
    const t = v.timeoutPlans.find(x => x.key === plan);
    const mine = plan === 'jugada' ? v.ownPlays.find(p => p.id === play) : undefined;
    const text = mine ? `Tiempo muerto. El próximo ataque, «${mine.name}».` : t ? `Tiempo muerto. ${t.text}` : undefined;
    await act({ type: 'timeout', plan, ...(plan !== 'jugada' ? {} : mine ? { playId: mine.id } : shooter && onCourt.some(p => p.id === shooter) ? { shooterId: shooter } : {}) }, text);
  };
  const skipPeriod = () => { setPlaying(false); setTimeoutOpen(false); step('period').catch(e => notify((e as Error).message)); };
  const skipAll = () => {
    if (!confirm('¿Simular lo que queda de partido? Tus cambios automáticos y la táctica actual se mantienen.')) return;
    setPlaying(false); setTimeoutOpen(false);
    step('end').catch(e => notify((e as Error).message));
  };
  const activeOrder = v.orders.active ? v.orders.list.find(o => o.key === v.orders.active!.kind) : null;

  return (
    <div className="live" ref={top} data-view={view} style={clubVars(state.club!.color)}>
      <div className="lv-dock" ref={dock}>
      <section className="lv-board" aria-live="polite">
        <p className="lv-comp">{v.label && v.comp !== 'liga' ? v.label : `${v.compName}${v.label ? ', ' + v.label.toLowerCase() : ''}`}{v.neutral ? '. Pista neutral' : ''}</p>
        {[v.home, v.away].map((s, i) => (
          <div key={s.id} className={'lv-team ' + (i ? 'lv-away' : 'lv-home')}>
            <Crest club={s} />
            <div>
              <strong>{s.name}</strong>
              <span>{s.teamFouls} {s.teamFouls === 1 ? 'falta' : 'faltas'}{s.teamFouls >= 5 ? ' (bonus)' : ''}<span className="lv-tm">, {s.timeoutsLeft} {s.timeoutsLeft === 1 ? 'tiempo muerto' : 'tiempos muertos'}</span></span>
            </div>
          </div>
        ))}
        <div className="lv-clock">
          <b className="lv-pts">{score[0]}</b>
          <div>
            <span>{status}</span>
            <b>{hidden && visible[0] ? clockText(visible[0].clock) : v.done || v.between ? '0:00' : clockText(v.clock)}</b>
          </div>
          <b className="lv-pts">{score[1]}</b>
        </div>
        <div className="lv-pulse">
          <MomentumBar value={momentum} home={v.home} away={v.away} />
          <p className="lv-facts">
            {v.run && v.run.pts >= 6 && !hidden ? <em className="lv-run">Parcial de {v.run.pts}-0 para {v.run.side === 0 ? v.home.short : v.away.short}</em> : null}
            <span>{v.done ? '' : `Opciones de ganar: ${myProb} %`}</span>
            <span className="lv-qs">{v.home.quarters.map((q, i) => `${q}-${v.away.quarters[i]}`).join('  ')}</span>
          </p>
        </div>
      </section>

      {v.done && !hidden ? (
        <section className={'lv-final ' + (won ? 'win' : 'loss')}>
          <h2>{won ? 'Victoria' : 'Derrota'} {me.pts}-{rival.pts}</h2>
          <p>Al seguir se juegan el resto de partidos del día y se guarda la ficha completa del partido.</p>
          <button className="btn primary" onClick={finish} disabled={busy}>{busy ? 'Guardando…' : 'Ver la ficha y seguir'}</button>
        </section>
      ) : (
        <section className="lv-controls">
          <div className="tabs lv-speed" role="radiogroup" aria-label="Velocidad">
            {SPEEDS.map(s => <button key={s.key} role="radio" aria-checked={speed === s.key} className={speed === s.key ? 'on' : ''} onClick={() => setSpeed(s.key)}>{s.label}</button>)}
          </div>
          <select className="lv-speed-select" aria-label="Velocidad y saltos" value={speed} onChange={e => {
            const k = e.target.value;
            if (k === 'period') skipPeriod(); else if (k === 'end') skipAll(); else setSpeed(k as Speed);
          }}>
            <optgroup label="Velocidad">{SPEEDS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</optgroup>
            <optgroup label="Saltar"><option value="period">Al fin del periodo</option><option value="end">Al final del partido</option></optgroup>
          </select>
          <button className={'lv-play' + (playing ? ' on' : '')} onClick={() => { setOutSel(null); setTimeoutOpen(false); setPlaying(p => !p); }}>
            {playing ? 'Pausa' : v.between ? 'Siguiente periodo' : chrono.length === 0 ? 'Empezar' : 'Reanudar'}
          </button>
          <div className="lv-to">
            <button className="btn lv-timeout" aria-expanded={timeoutOpen} disabled={me.timeoutsLeft === 0} onClick={() => { setPlaying(false); setTimeoutOpen(o => !o); }}>
              Tiempo muerto ({me.timeoutsLeft})
            </button>
          </div>
          <div className="lv-skip">
            <button className="btn" onClick={skipPeriod}>Fin del periodo</button>
            <button className="btn" onClick={skipAll}>Simular el resto</button>
          </div>
        </section>
      )}

      <nav className="lv-views" aria-label="Vistas del partido">
        {views.map(name => (
          <button key={name} aria-pressed={view === name} onClick={() => {
            setView(name);
            if (name !== 'Cambios') setOutSel(null);
            if (name === 'Cambios' || name === 'Táctica') setPlaying(false);
            if (name === 'Táctica') setShowTactic(true);
            dock.current?.parentElement?.scrollIntoView({ block: 'start' });
          }}>{name}</button>
        ))}
      </nav>
      </div>

      {timeoutOpen && !v.done && (
        <section className="panel lv-tomenu" aria-label="Tiempo muerto">
          <div className="lv-tohead">
            <h2>Tiempo muerto: ¿para qué?</h2>
            <PlayChoice v={v} five={onCourt} play={drawPlay} onPlay={setDrawPlay} none="La elige tu segundo" />
            {!drawPlay && (
              <label className="lv-inline"><span>La jugada, para</span>
                <select value={drawFor} onChange={e => setDrawFor(e.target.value)}>
                  <option value="">El mejor colocado</option>
                  {onCourt.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            <button className="btn" onClick={() => setTimeoutOpen(false)}>Cerrar</button>
          </div>
          <div className="talk-tones">
            {v.timeoutPlans.map(t => {
              const mine = t.key === 'jugada' ? v.ownPlays.find(p => p.id === drawPlay) : undefined;
              return <button key={t.key} className="talk-tone" onClick={() => callTimeout(t.key)}><strong>{mine ? `Jugar «${mine.name}»` : t.label}</strong><span>{mine ? 'El próximo ataque sale como lo has dibujado, recién explicado y casi sin pérdidas.' : t.text}</span></button>;
            })}
          </div>
        </section>
      )}

      {moment && (
        <section className="panel lv-moment" role="alertdialog" aria-label="Posesión decisiva">
          <div className="lv-tohead">
            <h2>{moment.attack ? 'Balón vuestro' : 'Balón del rival'} a {moment.clock} segundos: {moment.diff === 0 ? 'empate' : moment.diff > 0 ? `ganáis de ${moment.diff}` : `perdéis de ${-moment.diff}`}</h2>
            {moment.attack && <PlayChoice v={v} five={onCourt} play={lastPlay} onPlay={setLastPlay} none="Sin jugada dibujada" />}
            {moment.attack && !lastPlay && (
              <label className="lv-inline"><span>Balón para</span>
                <select value={lastFor} onChange={e => setLastFor(e.target.value)}>
                  <option value="">El mejor colocado</option>
                  {onCourt.map(p => <option key={p.id} value={p.id}>{p.name} ({p.pts} pts)</option>)}
                </select>
              </label>
            )}
          </div>
          {moment.attack ? (
            <>
              <div className="talk-tones">
                {([['ultimo', 'Agotar y tirar', 'Última posesión: tiro al final, sin dejar tiempo al rival.'], ['rapido', 'Atacar ya', 'Tiro rápido para tener otra posesión.'], ['triple', 'Buscar el triple', 'Se juega para un triple.'], ['dentro', 'Ir al aro', 'Penetrar y buscar la canasta o la falta.']] as const).map(([k, l, t]) => (
                  <button key={k} className="talk-tone" onClick={() => decide({ type: 'final', kind: k, ...(lastPlay ? { playId: lastPlay } : lastFor && onCourt.some(p => p.id === lastFor) ? { shooterId: lastFor } : {}) })}><strong>{l}</strong><span>{t}</span></button>
                ))}
              </div>
            </>
          ) : (
            <div className="talk-tones">
              {([['triple', 'Impedir el triple', 'Encima de los tiradores: más fácil anotar de dos.'], ['aro', 'Cerrar el aro', 'Todos a la zona: más triples librados.'], ['falta', 'Hacer falta', 'Se para el reloj y van a la línea.']] as const).map(([k, l, t]) => (
                <button key={k} className="talk-tone" onClick={() => decide({ type: 'stand', kind: k })}><strong>{l}</strong><span>{t}</span></button>
              ))}
            </div>
          )}
          <div className="row">
            <button className="btn primary" onClick={() => setPlaying(true)}>{moment.attack ? 'Que decidan ellos' : 'Defensa normal'}</button>
            {me.timeoutsLeft > 0 && <button className="btn" onClick={() => callTimeout(moment.attack ? 'jugada' : 'defensa', lastPlay, lastFor)}>Tiempo muerto: {!moment.attack ? 'ajustar la defensa' : lastPlay ? 'preparar esa jugada' : 'dibujar una jugada'}</button>}
          </div>
        </section>
      )}

          {v.between && !playing && (v.halftime.available || (v.period === 3 && v.halftime.done)) && (
            <section className="panel talk-panel lv-talk">
              <h2>Charla del descanso</h2>
              {v.halftime.done ? (
                <>
                  <p><strong>Les has dicho: «{v.halftime.done.tone}».</strong> Cuenta para la segunda parte.</p>
                  <Reactions list={v.halftime.done.reactions} />
                </>
              ) : (
                <>
                  <p className="muted small">Lo que digas ahora cambia cómo salen en la segunda parte. Depende del marcador y del carácter de cada uno.</p>
                  <div className="talk-tones">
                    {v.halftime.tones.map(t => (
                      <button key={t.key} className="talk-tone" onClick={() => act({ type: 'talk', tone: t.key })}>
                        <strong>{t.label}</strong><span>{t.text}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
          {v.advice.length > 0 && !selected && (
            <details className="lv-advice" role="status">
              <summary><b>Tu asistente</b> {v.advice[0]}{v.advice.length > 1 && <span> {v.advice.length === 2 ? 'Un aviso más' : `${v.advice.length - 1} avisos más`}</span>}</summary>
              {v.advice.length > 1 && <ul>{v.advice.slice(1).map(a => <li key={a}>{a}</li>)}</ul>}
            </details>
          )}
      <div className="lv-grid">
        <div className="lv-main">
          <section className="panel lv-court">
            <div className="lv-key">
              <span style={{ ['--c' as string]: v.home.color }}><i />{v.home.short}</span>
              <small>{v.crowd.attendance ? `${v.crowd.attendance.toLocaleString('es-ES')} espectadores${v.crowd.capacity ? ` (${Math.round((v.crowd.attendance / v.crowd.capacity) * 100)} %)` : ''}. ` : ''}{v.crowd.edge === 0 ? 'Pista neutral' : v.crowd.edge >= 1.15 ? 'Pabellón encendido' : v.crowd.edge < 0.8 ? 'Pabellón frío' : 'Buen ambiente'}</small>
              <span className={colorsClash(v.home.color, v.away.color) ? 'clash' : ''} style={{ ['--c' as string]: v.away.color }}>{v.away.short}<i /></span>
            </div>
            <LiveCourt ref={court} home={toCourt(v.home)} away={toCourt(v.away)} lineups={five.current} caption={chrono.at(-1)?.text} drawn={v.drawn} />
            <p className={'lv-last' + (narration ? ' building' : '')} aria-live="polite" style={clubVars(chrono.at(-1)?.teamId === v.away.id ? v.away.color : v.home.color)}>{narration || (chrono.at(-1)?.text ?? 'El balón está en el aire: cambia el quinteto o empieza el partido.')}</p>
            {!v.done && (
              <div className="lv-shouts" role="group" aria-label="Voces desde la banda">
                <span className="lv-shouts-t">{activeOrder ? <>En marcha: <b>{activeOrder.label}</b></> : v.orders.wait > 0 ? 'Espera un poco para dar otra orden' : 'Desde la banda'}</span>
                {v.orders.list.map(o => (
                  <button key={o.key} className={'chip' + (v.orders.active?.kind === o.key ? ' on' : '')} title={o.text} aria-pressed={v.orders.active?.kind === o.key}
                    disabled={v.orders.wait > 0 || v.between} onClick={() => act({ type: 'order', kind: o.key }, o.text)}>{o.label}</button>
                ))}
              </div>
            )}
          </section>
          <LiveStats v={panel} />
          <section className="panel lv-feed">
            <h2>Jugada a jugada</h2>
            <ol>
              {visible.map((e, i) => (
                <li key={v.allEvents - hidden - i} className={e.teamId === me.id ? 'mine' : ''} style={clubVars(e.teamId === v.home.id ? v.home.color : v.away.color)}>
                  <span className="t">{e.period <= 4 ? `${e.period}C` : `PR${e.period - 4}`} {clockText(e.clock)}</span>
                  <span className="s">{e.score[0]}-{e.score[1]}</span>
                  <span>{e.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="lv-side">
          <section className="panel lv-squad" data-pick={!!selected}>
            <div className="row-between">
              <h2>En pista</h2>
              {selected && <button className="btn lv-cancel" onClick={() => setOutSel(null)}>Cancelar cambio</button>}
            </div>
            <p className="lv-instruction" role="status">{selected
              ? `Elige un compañero para intercambiar puestos con ${selected.name} o un suplente para sustituirlo.`
              : 'Toca a un jugador para cambiarlo o moverlo de puesto.'}</p>
            <div className="lv-cols" aria-hidden="true"><span>Faltas</span><span>Energía</span></div>
            <ul className="lv-five" aria-label="Quinteto en pista">
              {onCourt.map(p => (
                <li key={p.id}>
                  <button className={'lv-p' + (outSel === p.id ? ' sel' : '')} aria-pressed={outSel === p.id} onClick={() => {
                    setPlaying(false);
                    if (selected && selected.id !== p.id) {
                      setOutSel(null);
                      act({ type: 'swap', aId: selected.id, bId: p.id });
                      return;
                    }
                    setOutSel(outSel === p.id ? null : p.id);
                  }} disabled={v.done}>
                    <span className="pos" title={p.slot && p.slot !== p.position ? `Juega de ${SLOT_NAME[p.slot]} (su puesto: ${p.pos})` : undefined}>{p.slot ? SLOT_SHORT[p.slot] : p.pos}</span>
                    <span className="lv-player-name"><PlayerAvatar portrait={p.portrait ?? portraits.get(p.id)} /><span className="nm">{p.name}<small>{p.slot && p.slot !== p.position ? <b className={'lv-oop' + ((p.fit ?? 100) < 70 ? ' bad' : '')}>Fuera de puesto. </b> : null}{p.hurt ? <b className="lv-oop bad">Lesionado. </b> : null}{p.pts} pts, {p.reb} reb, {p.ast} ast, {p.min} min</small></span></span>
                    <Fouls n={p.fouls} />
                    <Energy v={p.energy} />
                  </button>
                </li>
              ))}
            </ul>
            {selected && (
              <PlayerOrders key={selected.id} p={selected} ins={v.instructions[selected.id] ?? {}} rivals={rival.players.filter(p => p.onCourt)}
                onChange={ins => act({ type: 'instructions', playerId: selected.id, ins })} />
            )}
            <h3>{selected ? `Sustituir a ${selected.name}` : 'Banquillo'}</h3>
            <ul>
              {(selected?.slot ? [...bench].sort((a, b) => (b.posFit?.[selected.slot!] ?? 0) * b.rating * (0.5 + b.energy / 200) - (a.posFit?.[selected.slot!] ?? 0) * a.rating * (0.5 + a.energy / 200)) : bench).map(p => {
                const out = p.fouls >= 5 || p.hurt;
                return (
                  <li key={p.id}>
                    <button className={'lv-p bench' + (outSel ? ' pick' : '')} disabled={!selected || out || v.done}
                      onClick={() => { const o = outSel!; setOutSel(null); act({ type: 'sub', outId: o, inId: p.id }); }}>
                      <span className="pos">{p.pos}</span>
                      <span className="lv-player-name"><PlayerAvatar portrait={p.portrait ?? portraits.get(p.id)} /><span className="nm">{p.name}<small>{p.hurt ? 'Lesionado' : out ? 'Eliminado por faltas'
                        : selected?.slot && p.posFit ? `Media ${p.rating}. Como ${SLOT_NAME[selected.slot]}: ${comfort(p.posFit[selected.slot] ?? 0)}`
                        : `Media ${p.rating}, ${p.pts} pts, ${p.min} min`}</small></span></span>
                      <Fouls n={p.fouls} />
                      <Energy v={p.energy} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <label className="check">
              <input type="checkbox" checked={v.autoSubs} onChange={e => act({ type: 'auto', on: e.target.checked })} disabled={v.done} />
              <span><strong>Cambios automáticos del asistente</strong><small>Reparte los minutos según el rol de cada uno, y sienta a los cansados y a los cargados de faltas. Los jugadores que metes tú se respetan unos minutos.</small></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={pauseOnAdvice} onChange={e => setPauseOnAdvice(e.target.checked)} />
              <span><strong>Pausar con cada aviso</strong><small>El partido se detiene cuando el asistente detecta algo nuevo.</small></span>
            </label>
          </section>

          <section className="panel lv-strategy">
            <h2>Sistema</h2>
            <div className="lv-systems" role="radiogroup" aria-label="Sistema en juego">
              {v.systems.map(s => (
                <button key={s.id} role="radio" aria-checked={v.currentSystem === s.id} className={v.currentSystem === s.id ? 'on' : ''} disabled={v.done || busy}
                  onClick={() => act({ type: 'system', systemId: s.id }, `Pasáis a jugar «${s.name}».`)}>{s.name}</button>
              ))}
            </div>
            <p className={'lv-fam' + (v.courtFamiliarity < 45 ? ' low' : '')}>Dominio del sistema de los cinco en pista: <b>{v.courtFamiliarity}</b>/100</p>
            {v.plan.rules.length > 0 && (
              <label className="check">
                <input type="checkbox" checked={v.plan.auto} disabled={v.done} onChange={e => act({ type: 'plan', on: e.target.checked }, e.target.checked ? 'Plan de partido activado.' : 'Plan de partido apagado: el sistema lo eliges tú.')} />
                <span><strong>Plan de partido automático</strong>
                  <small>{v.plan.rules.map(r => `${r.when === 'final_igualado' ? `final igualado (±${r.margin})` : `${r.when} de ${r.margin}+ desde el ${r.fromPeriod}.º`}: ${r.system}`).join('. ')}.</small></span>
              </label>
            )}
            <div className="lv-quick">
              {QUICK.map(q => (
                <label key={q.key} className="field lv-select">
                  <span>{q.label}</span>
                  <select value={(v.tactic[q.key] as string | undefined) ?? q.def} disabled={v.done || busy}
                    onChange={e => act({ type: 'tactic', keepPlan: true, tactic: { ...v.tactic, [q.key]: e.target.value } }, `${q.label}: ${q.opts.find(o => o[0] === e.target.value)?.[1].toLowerCase()}.`)}>
                    {q.opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
              ))}
              <label className="field lv-select">
                <span>Balones a…</span>
                <select value={v.tactic.goTo ?? ''} disabled={v.done || busy}
                  onChange={e => act({ type: 'tactic', keepPlan: true, tactic: { ...v.tactic, goTo: e.target.value || null } }, e.target.value ? 'El equipo buscará a ese jugador.' : 'Sin un jugador al que buscar.')}>
                  <option value="">Nadie en especial</option>
                  {me.players.map(p => <option key={p.id} value={p.id}>{p.pos} {p.name}</option>)}
                </select>
              </label>
            </div>
            <button className="row-between lv-toggle" onClick={() => setShowTactic(s => !s)} aria-expanded={showTactic}>
              <h3>Ajustes finos del sistema</h3><span>{showTactic ? 'Cerrar' : 'Abrir'}</span>
            </button>
            {showTactic && (
              <>
                {SLIDERS.map(s => (
                  <label key={s.key} className="slider">
                    <span className="slider-label">{s.label}</span>
                    <input type="range" min={s.min} max={1} step={0.05} value={curTactic[s.key]}
                      onChange={e => setTactic({ ...curTactic, [s.key]: Number(e.target.value) })} />
                    <span className="slider-ends"><small>{s.low}</small><small>{s.high}</small></span>
                  </label>
                ))}
                <label className="field lv-select">
                  <span>Defensa</span>
                  <select value={curTactic.defense ?? 'individual'} onChange={e => setTactic({ ...curTactic, defense: e.target.value as Tactic['defense'] })}>
                    <option value="individual">Individual</option><option value="zona23">Zona 2-3</option><option value="zona32">Zona 3-2</option><option value="zona131">Zona 1-3-1</option>
                  </select>
                </label>
                <label className="field lv-select">
                  <span>Contra el bloqueo directo</span>
                  <select value={curTactic.pnrCoverage ?? 'drop'} onChange={e => setTactic({ ...curTactic, pnrCoverage: e.target.value as Tactic['pnrCoverage'] })}>
                    <option value="drop">Hundirse</option><option value="hedge">Flash</option><option value="switch">Cambiar</option><option value="blitz">Trampa</option>
                  </select>
                </label>
                <label className="slider">
                  <span className="slider-label">Presión a toda pista</span>
                  <input type="range" min={0} max={1} step={0.05} value={curTactic.fullCourt ?? 0} onChange={e => setTactic({ ...curTactic, fullCourt: Number(e.target.value) })} />
                  <span className="slider-ends"><small>Nunca</small><small>Siempre</small></span>
                </label>
                <button className="btn primary" disabled={!tactic || v.done} onClick={() => { act({ type: 'tactic', tactic }, 'Táctica cambiada para el resto del partido.'); setTactic(null); }}>Aplicar en el partido</button>
                <p className="muted small">Solo para este partido: el sistema guardado no cambia. Cambiar a mano apaga el plan de partido.</p>
              </>
            )}
          </section>

          <section className="panel lv-rival">
            <h2>{rival.name}</h2>
            {v.rivalBench.length > 0 && <p className="lv-bench">{v.rivalBench.join('. ')}.</p>}
            <ul>
              {rival.players.filter(p => p.onCourt).sort((a, b) => a.position - b.position).map(p => (
                <li key={p.id}><span className="pos">{p.pos}</span><span className="nm">{p.name}</span><span className="muted">{p.pts} pts</span><Fouls n={p.fouls} /></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

/** Jugada del cuaderno para el tiempo muerto o la última posesión. Dice quién la termina con los que hay en pista */
function PlayChoice({ v, five, play, none, onPlay }: { v: LiveView; five: LivePlayer[]; play: string; none: string; onPlay(id: string): void }) {
  if (!v.ownPlays.length) return null;
  const cur = v.ownPlays.find(p => p.id === play);
  return (
    <label className="lv-inline"><span>De la pizarra</span>
      <select value={cur ? play : ''} onChange={e => onPlay(e.target.value)}>
        <option value="">{none}</option>
        {v.ownPlays.map(p => <option key={p.id} value={p.id}>{p.name} (dominio {p.known})</option>)}
      </select>
      {cur && <small className="muted">Termina {five[cur.finisher]?.name ?? 'el que esté en su puesto'}</small>}
    </label>
  );
}
