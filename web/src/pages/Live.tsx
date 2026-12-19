import { useCallback, useEffect, useRef, useState } from 'react';
import { Reactions, type Reaction } from './Prematch';
import { api, clubVars, type Tactic, type PlayerRow } from '../api';
import { go, useGame } from '../App';
import { LiveCourt, eventDuration } from './LiveCourt';
import { Crest, Loading, PlayerAvatar, useLoad } from './shared';
import { BoxTable, TeamCompare, type BoxSide } from './BoxScore';
import './Live.css';

interface LivePlayer {
  id: string; name: string; portrait?: string | null; pos: string; position: number; onCourt: boolean; energy: number; fouls: number; starter: boolean;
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
  id: string; name: string; short: string; color: string; foreign: boolean;
  pts: number; quarters: number[]; teamFouls: number; timeoutsLeft: number; players: LivePlayer[];
}
interface LiveEvent { period: number; clock: number; teamId: string; text: string; score: [number, number] }
interface LiveView {
  fixtureId: string; comp: string; compName: string; label: string | null; neutral: boolean; date: string;
  userSide: 0 | 1; period: number; clock: number; done: boolean; between: boolean;
  home: LiveSide; away: LiveSide; tactic: Tactic; autoSubs: boolean;
  systems: { id: string; name: string }[]; currentSystem: string | null; courtFamiliarity: number;
  plan: { auto: boolean; rules: { when: string; margin: number; fromPeriod: number; system: string }[] };
  run: { side: 0 | 1; pts: number } | null; advice: string[]; events: LiveEvent[]; allEvents: number;
  halftime: { available: boolean; done: { tone: string; reactions: Reaction[] } | null; tones: { key: string; label: string; text: string }[] };
}

const SPEEDS = [
  { key: 'immersive', label: 'Inmersivo', every: 0, n: 1 },
  { key: 'slow', label: 'Lento', every: 1700, n: 1 },
  { key: 'normal', label: 'Normal', every: 900, n: 1 },
  { key: 'fast', label: 'Rápido', every: 600, n: 3 },
] as const;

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

/** Estadísticas del partido mientras se juega: comparativa de equipos y cuadro de cada uno */
function LiveStats({ v }: { v: LiveView }) {
  const [tab, setTab] = useState<'teams' | 'home' | 'away'>('teams');
  const home = toBox(v.home), away = toBox(v.away);
  return (
    <section className="panel lv-stats">
      <div className="row-between">
        <h2>Estadísticas</h2>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'teams'} className={tab === 'teams' ? 'on' : ''} onClick={() => setTab('teams')}>Equipos</button>
          <button role="tab" aria-selected={tab === 'home'} className={tab === 'home' ? 'on' : ''} onClick={() => setTab('home')}>{v.home.short}</button>
          <button role="tab" aria-selected={tab === 'away'} className={tab === 'away' ? 'on' : ''} onClick={() => setTab('away')}>{v.away.short}</button>
        </div>
      </div>
      {tab === 'teams' && <TeamCompare home={home} away={away} />}
      {tab === 'home' && <BoxTable side={home} live />}
      {tab === 'away' && <BoxTable side={away} live />}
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
  const [speed, setSpeedState] = useState<(typeof SPEEDS)[number]['key']>(() => {
    try { return (localStorage.getItem('bkball.speed') as (typeof SPEEDS)[number]['key']) || 'immersive'; } catch { return 'immersive'; }
  });
  const setSpeed = (k: (typeof SPEEDS)[number]['key']) => { setSpeedState(k); try { localStorage.setItem('bkball.speed', k); } catch { /* sin almacenamiento */ } };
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
  playingRef.current = playing;

  const load = useCallback(async () => {
    try { const d = await api.get<LiveView>(`/api/saves/${saveId}/live`); setV(d); totalRef.current = d.allEvents; d.advice.forEach(a => seen.current.add(a)); }
    catch (e) { setError((e as Error).message); }
  }, [saveId]);
  useEffect(() => { load(); }, [load]);

  const apply = (d: LiveView, deferStop = false) => {
    setV(d);
    totalRef.current = d.allEvents;
    const fresh = d.advice.filter(a => !seen.current.has(a));
    d.advice.forEach(a => seen.current.add(a));
    if ((!deferStop && (d.done || d.between)) || (pauseOnAdvice && fresh.length)) setPlaying(false);
  };

  const step = useCallback(async (mode: number | 'period' | 'end', deferStop = false) => {
    const d = await api.post<LiveView>(`/api/saves/${saveId}/live/step`, { mode });
    apply(d, deferStop);
    return d;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveId, pauseOnAdvice]);

  // Reproducción: una petición tras otra, sin solaparse
  useEffect(() => {
    if (!playing) return;
    let stop = false;
    const sp = SPEEDS.find(s => s.key === speed)!;
    // Al reanudar, lo ya ocurrido se da por visto: solo se animan las acciones nuevas
    shownRef.current = totalRef.current;
    (async () => {
      while (!stop && playingRef.current) {
        const t0 = Date.now();
        try {
          const prevAll = shownRef.current ?? 0;
          const d = await step(sp.n, sp.key === 'immersive');
          if (sp.key === 'immersive') {
            // Se revelan las acciones nuevas una a una, cada una con su animación
            const fresh = d.events.slice(0, Math.max(0, d.allEvents - prevAll)).reverse();
            for (let i = 0; i < fresh.length && !stop; i++) {
              setShown(prevAll + i + 1);
              shownRef.current = prevAll + i + 1;
              await new Promise(r => setTimeout(r, eventDuration(fresh[i])));
            }
          } else { setShown(null); shownRef.current = d.allEvents; }
          if (d.done || d.between) { setPlaying(false); break; }
        } catch (e) { notify((e as Error).message); setPlaying(false); break; }
        await new Promise(r => setTimeout(r, Math.max(0, sp.every - (Date.now() - t0))));
      }
    })();
    return () => { stop = true; };
  }, [playing, speed, step, notify]);

  const act = async (body: unknown, okText?: string) => {
    try {
      const d = await api.post<LiveView>(`/api/saves/${saveId}/live/action`, body);
      apply(d);
      if (okText) notify(okText);
    } catch (e) { notify((e as Error).message); }
  };

  const finish = async () => {
    setBusy(true);
    setPlaying(false);
    try {
      const r = await api.post<{ gameId: string | null; message: string }>(`/api/saves/${saveId}/live/finish`);
      await refresh();
      if (r.gameId) go('partido/' + r.gameId); else go('inicio');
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

  const me = v.userSide === 0 ? v.home : v.away;
  const rival = v.userSide === 0 ? v.away : v.home;
  const onCourt = me.players.filter(p => p.onCourt).sort((a, b) => (a.slot ?? a.position) - (b.slot ?? b.position));
  const bench = me.players.filter(p => !p.onCourt).sort((a, b) => b.energy - a.energy || b.rating - a.rating);
  // En el modo inmersivo se ocultan las acciones que aún no se han animado (también en el marcador)
  const hidden = playing && shown != null && speed === 'immersive' ? Math.max(0, v.allEvents - shown) : 0;
  const visible = v.events.slice(hidden);
  const selected = onCourt.find(p => p.id === outSel);
  const chrono = visible.slice().reverse();
  const score: [number, number] = hidden && visible[0] ? visible[0].score : [v.home.pts, v.away.pts];
  const status = v.done ? 'Final' : v.between ? (v.period === 3 ? 'Descanso' : v.period > 4 ? 'Final del tiempo reglamentario' : `Final del ${v.period - 1}.º cuarto`) : periodName(v.period);
  const curTactic = tactic ?? v.tactic;
  const won = v.done && me.pts > rival.pts;

  return (
    <div className="live" data-view={view} style={clubVars(state.club!.color)}>
      <div className="lv-dock" ref={dock}>
      <section className="lv-board" aria-live="polite">
        <p className="lv-comp">{v.label && v.comp !== 'liga' ? v.label : `${v.compName}${v.label ? ', ' + v.label.toLowerCase() : ''}`}{v.neutral ? '. Pista neutral' : ''}</p>
        {[v.home, v.away].map((s, i) => (
          <div key={s.id} className={'lv-team ' + (i ? 'lv-away' : 'lv-home')}>
            <Crest club={s} />
            <div>
              <strong>{s.name}</strong>
              <span>{s.teamFouls} faltas{s.teamFouls >= 5 ? ' (bonus)' : ''}, {s.timeoutsLeft} tiempos muertos</span>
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
        {v.run && v.run.pts >= 6 && <em className="lv-run">Parcial de {v.run.pts}-0 para {v.run.side === 0 ? v.home.short : v.away.short}</em>}
      </section>

      {v.done && !hidden ? (
        <section className={'lv-final ' + (won ? 'win' : 'loss')}>
          <h2>{won ? 'Victoria' : 'Derrota'} {me.pts}-{rival.pts}</h2>
          <p>Al seguir se juegan el resto de partidos del día y se guarda la ficha completa del partido.</p>
          <button className="btn primary" onClick={finish} disabled={busy}>{busy ? 'Guardando…' : 'Ver la ficha y seguir'}</button>
        </section>
      ) : (
        <section className="lv-controls">
          <button className={'lv-play' + (playing ? ' on' : '')} onClick={() => { setOutSel(null); setPlaying(p => !p); }}>
            {playing ? 'Pausa' : v.between ? 'Siguiente periodo' : chrono.length === 0 ? 'Empezar el partido' : 'Reanudar'}
          </button>
          <button className="btn lv-timeout" disabled={me.timeoutsLeft === 0} onClick={() => { setPlaying(false); act({ type: 'timeout' }, 'Tiempo muerto: el equipo recupera aire y sale más concentrado.'); }}>
            Tiempo muerto ({me.timeoutsLeft})
          </button>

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
      {(!v.done || hidden > 0) && (
        <div className="lv-options">
          <div className="tabs" role="radiogroup" aria-label="Velocidad">
            {SPEEDS.map(s => <button key={s.key} role="radio" aria-checked={speed === s.key} className={speed === s.key ? 'on' : ''} onClick={() => setSpeed(s.key)}>{s.label}</button>)}
          </div>
          <button className="btn" onClick={() => { setPlaying(false); step('period'); }}>Hasta el final del periodo</button>
          <button className="btn link-btn" onClick={() => { if (confirm('¿Simular lo que queda de partido? Tus cambios automáticos y la táctica actual se mantienen.')) { setPlaying(false); step('end'); } }}>Simular el resto</button>
        </div>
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
            <section className="lv-advice" role="status">
              <h2>Tu asistente</h2>
              <ul>{v.advice.map(a => <li key={a}>{a}</li>)}</ul>
            </section>
          )}
      <div className="lv-grid">
        <div className="lv-main">
          {chrono.length > 0 ? (
            <section className={'panel lv-court' + (speed === 'immersive' ? ' immersive' : '')}>
              <div className="lv-key"><span>● {v.home.short}</span><small>Posiciones aproximadas</small><span>■ {v.away.short}</span></div>
              <LiveCourt event={chrono[chrono.length - 1]} prev={chrono[chrono.length - 2]} home={v.home} away={v.away} immersive={speed === 'immersive' && playing} />
            </section>
          ) : (
            <section className="panel lv-court empty"><p className="muted">El balón está en el aire. Pulsa Empezar el partido o cambia el quinteto antes del salto inicial.</p></section>
          )}
          <LiveStats v={v} />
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
                    <span className="lv-player-name"><PlayerAvatar portrait={p.portrait ?? portraits.get(p.id)} /><span className="nm">{p.name}<small>{p.slot && p.slot !== p.position ? <b className={'lv-oop' + ((p.fit ?? 100) < 70 ? ' bad' : '')}>Fuera de puesto. </b> : null}{p.pts} pts, {p.reb} reb, {p.ast} ast, {p.min} min</small></span></span>
                    <Fouls n={p.fouls} />
                    <Energy v={p.energy} />
                  </button>
                </li>
              ))}
            </ul>
            <h3>{selected ? `Sustituir a ${selected.name}` : 'Banquillo'}</h3>
            <ul>
              {(selected?.slot ? [...bench].sort((a, b) => (b.posFit?.[selected.slot!] ?? 0) * b.rating * (0.5 + b.energy / 200) - (a.posFit?.[selected.slot!] ?? 0) * a.rating * (0.5 + a.energy / 200)) : bench).map(p => {
                const out = p.fouls >= 5;
                return (
                  <li key={p.id}>
                    <button className={'lv-p bench' + (outSel ? ' pick' : '')} disabled={!selected || out || v.done}
                      onClick={() => { const o = outSel!; setOutSel(null); act({ type: 'sub', outId: o, inId: p.id }); }}>
                      <span className="pos">{p.pos}</span>
                      <span className="lv-player-name"><PlayerAvatar portrait={p.portrait ?? portraits.get(p.id)} /><span className="nm">{p.name}<small>{out ? 'Eliminado por faltas'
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
              <span><strong>Cambios automáticos del asistente</strong><small>Sienta a los cansados y a los cargados de faltas. Los jugadores que metes tú se respetan unos minutos.</small></span>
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
