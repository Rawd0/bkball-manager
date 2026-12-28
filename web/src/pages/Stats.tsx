// Estadísticas de todos los jugadores de una liga o competición: tres tablas para ordenar por cualquier columna, con filtros.
import './Stats.css';
import { type ReactNode, useMemo, useState } from 'react';
import { useGame } from '../App';
import { shortDate } from '../api';
import { Flag } from './Flag';
import { QuickActions } from './Quick';
import { Crest, Loading, PlayerAvatar, useChange, useLoad } from './shared';

interface Row {
  id: string; name: string; pos: string; position: number; age: number; portrait: string | null; license: 'JFL' | 'COM' | 'EXT';
  team: { id: string; name: string; short: string; color: string }; left: boolean; own: boolean; knowledge: number; shortlisted: boolean; scoutJob: { id: string; queued: boolean } | null;
  gp: number; gs: number | null; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; pir: number;
  fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number; dg: number; oreb: number; dreb: number; pf: number; fd: number; pm: number;
}
interface View { comps: { id: string; name: string; short: string; kind: string; country?: string }[]; comp: string; name: string; kind: 'liga' | 'copa' | 'filial' | 'fuera'; phase: string; rows: Row[]; playoffs: boolean; missing: number; from: string | null; partial: boolean }
type Mode = 'partido' | 'total' | '36';
type Sheet = 'general' | 'tiro' | 'detalle';
interface Col { key: string; label: string; title: string; get: (r: Row) => number | null; text?: (r: Row) => string; pct?: boolean; signed?: boolean; whole?: boolean; few?: (r: Row) => boolean }

const SHEETS: [Sheet, string][] = [['general', 'General'], ['tiro', 'Tiro'], ['detalle', 'Rebotes, faltas y eficiencia']];
const pct = (m: number, a: number) => (a ? (100 * m) / a : null);
const num = (v: number, d: number) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

function columns(sheet: Sheet, mode: Mode): Col[] {
  // Por partido, en total o por cada 36 minutos. Del detalle, solo entre los partidos en los que se guardó
  const per = (r: Row, v: number, games = r.gp) => (mode === 'total' ? v : mode === 'partido' ? v / Math.max(1, games) : r.min ? (v * 36 * (r.gp / Math.max(1, games))) / r.min : 0);
  const sum = (key: keyof Row, label: string, title: string): Col => ({ key, label, title, get: r => per(r, r[key] as number), whole: mode === 'total' });
  const det = (key: 'oreb' | 'dreb' | 'pf' | 'fd' | 'pm', label: string, title: string, signed = false): Col => ({ key, label, title, signed, get: r => (r.dg ? per(r, r[key], r.dg) : null), whole: mode === 'total' });
  const shot = (k: 'fg2' | 'fg3' | 'ft', label: string, name: string, least: number): Col[] => {
    const m = `${k}m` as 'fg2m', a = `${k}a` as 'fg2a', few = (r: Row) => r[a] < Math.max(5, least * r.gp);
    return [
      { key: k, label, title: `${name}: metidos y tirados`, get: r => per(r, r[m]), text: r => `${num(per(r, r[m]), mode === 'total' ? 0 : 1)}/${num(per(r, r[a]), mode === 'total' ? 0 : 1)}` },
      // Con muy pocos tiros, el porcentaje se ve pero no cuenta para el orden
      { key: k + 'p', label: `${label} %`, title: `Acierto en ${name.toLowerCase()}`, pct: true, get: r => (few(r) ? null : pct(r[m], r[a])), text: r => { const v = pct(r[m], r[a]); return v == null ? '—' : num(v, 1); }, few },
    ];
  };
  const head: Col[] = [
    { key: 'gp', label: 'PJ', title: 'Partidos jugados', get: r => r.gp, whole: true },
    ...(sheet === 'general' ? [{ key: 'gs', label: 'Tit', title: 'Partidos de titular', get: (r: Row) => r.gs, whole: true }] : []),
    { key: 'min', label: 'Min', title: mode === 'total' ? 'Minutos en total' : 'Minutos por partido', get: r => (mode === 'total' ? r.min : r.min / r.gp), whole: mode === 'total' },
  ];
  const fga = (r: Row) => r.fg2a + r.fg3a;
  if (sheet === 'general') return [...head, sum('pts', 'Pts', 'Puntos'), sum('reb', 'Reb', 'Rebotes'), sum('ast', 'Ast', 'Asistencias'), sum('stl', 'Rob', 'Balones robados'), sum('blk', 'Tap', 'Tapones'), sum('tov', 'Pér', 'Balones perdidos'),
    det('pm', '+/−', 'Diferencia de puntos con él en pista', true), sum('pir', 'Val', 'Valoración')];
  if (sheet === 'tiro') return [...head, sum('pts', 'Pts', 'Puntos'), ...shot('fg2', 'T2', 'Tiros de dos', 1.5), ...shot('fg3', 'T3', 'Triples', 1), ...shot('ft', 'TL', 'Tiros libres', 0.8),
    { key: 'efg', label: 'eFG %', title: 'Acierto efectivo: el de campo, contando que un triple vale más', pct: true, get: r => (fga(r) < Math.max(8, 2 * r.gp) ? null : pct(r.fg2m + 1.5 * r.fg3m, fga(r))) },
    { key: 'ts', label: 'TS %', title: 'Acierto real: puntos por tiro, contando también los libres', pct: true, get: r => (fga(r) < Math.max(8, 2 * r.gp) ? null : pct(r.pts, 2 * (fga(r) + 0.44 * r.fta))) }];
  return [...head, det('oreb', 'RO', 'Rebotes ofensivos'), det('dreb', 'RD', 'Rebotes defensivos'), sum('reb', 'Reb', 'Rebotes'), det('pf', 'FC', 'Faltas cometidas'), det('fd', 'FR', 'Faltas recibidas'),
    { key: 'atr', label: 'Ast/Pér', title: 'Asistencias por cada balón perdido', get: r => (r.ast < r.gp ? null : r.ast / Math.max(1, r.tov)) },
    { key: 'pir36', label: 'Val/36', title: 'Valoración por cada 36 minutos', get: r => (r.min < 8 * r.gp ? null : (r.pir * 36) / r.min) },
    { key: 'pts36', label: 'Pts/36', title: 'Puntos por cada 36 minutos', get: r => (r.min < 8 * r.gp ? null : (r.pts * 36) / r.min) }];
}

/** Tabla de estadísticas de una competición. Sin `comp`, la liga del usuario */
export function StatsTable({ comp, head }: { comp?: string; head?: (v: View) => ReactNode }) {
  const { saveId, state } = useGame();
  const [phase, setPhase] = useState('todo');
  const { data, error, reload } = useLoad<View>(`/api/saves/${saveId}/stats?phase=${phase}${comp ? '&comp=' + comp : ''}`, [state.date, comp ?? '', phase]);
  const [sheet, setSheet] = useState<Sheet>('general');
  const [mode, setMode] = useState<Mode>('partido');
  const [pos, setPos] = useState(0);
  const [team, setTeam] = useState('');
  const [age, setAge] = useState(0);
  const [license, setLicense] = useState('');
  const [least, setLeast] = useState(0.25);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'pir', dir: -1 });
  const [show, setShow] = useState(50);
  useChange(() => { setTeam(''); setPhase('todo'); }, [comp]);
  useChange(() => { setShow(50); }, [comp, phase, sheet, mode, pos, team, age, license, least, q, sort]);
  const cols = useMemo(() => columns(sheet, mode), [sheet, mode]);
  // Al cambiar de tabla, si la columna ya no está, se ordena por la primera que dice algo
  const pick = (s: Sheet) => { setSheet(s); const next = columns(s, mode); if (sort.key !== 'name' && !next.some(c => c.key === sort.key)) setSort({ key: s === 'tiro' ? 'pts' : s === 'detalle' ? 'pir36' : 'pir', dir: -1 }); };
  const max = data ? Math.max(0, ...data.rows.map(r => r.gp)) : 0, need = Math.ceil(max * least);
  const rows = useMemo(() => {
    if (!data) return [];
    const text = q.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '');
    const list = data.rows.filter(r => r.gp >= need && (!pos || r.position === pos) && (!team || r.team.id === team) && (!age || r.age <= age) && (!license || (license === 'sin-ext' ? r.license !== 'EXT' : r.license === license))
      && (!text || r.name.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '').includes(text)));
    const col = cols.find(c => c.key === sort.key);
    if (sort.key === 'name') return list.sort((a, b) => a.name.localeCompare(b.name, 'es') * sort.dir);
    if (sort.key === 'team') return list.sort((a, b) => a.team.name.localeCompare(b.team.name, 'es') * sort.dir);
    if (sort.key === 'age') return list.sort((a, b) => (a.age - b.age) * sort.dir);
    if (!col) return list;
    // Los que no tienen dato, siempre al final
    return list.sort((a, b) => { const x = col.get(a), y = col.get(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x - y) * sort.dir || b.min - a.min; });
  }, [data, cols, need, pos, team, age, license, q, sort]);
  if (!data) return <Loading error={error} />;
  const teams = [...new Map(data.rows.map(r => [r.team.id, r.team])).values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const th = (key: string, label: string, title: string, cls = 'r', first: 1 | -1 = -1) => (
    <th key={key} className={cls + ' sortable' + (sort.key === key ? ' on-sort' : '')} title={title} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : first }))}>{label}</button>
    </th>
  );
  const cell = (c: Col, r: Row) => {
    if (c.text) return c.text(r);
    const v = c.get(r);
    return v == null ? '—' : (c.signed && v > 0 ? '+' : '') + num(v, c.whole ? 0 : c.key === 'atr' ? 2 : 1);
  };
  return (
    <section className="stats">
      {head?.(data)}
      {data.rows.length === 0 && phase === 'todo' ? <p className="panel muted">Todavía no se ha jugado ningún partido de {data.name}. En cuanto empiece, aquí estarán las estadísticas de todos los jugadores.</p> : <>
        <div className="stats-head">
          <div className="tabs" role="tablist" aria-label="Tabla">{SHEETS.map(([k, l]) => <button key={k} role="tab" aria-selected={sheet === k} className={sheet === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>)}</div>
          <div className="tabs" role="group" aria-label="Cómo se cuentan">{([['partido', 'Por partido'], ['total', 'Totales'], ['36', 'Por 36 minutos']] as const).map(([k, l]) => <button key={k} aria-pressed={mode === k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>
          {data.playoffs && <div className="tabs" role="group" aria-label="Fase">{([['todo', 'Todo'], ['regular', 'Liga regular'], ['playoffs', 'Playoffs']] as const).map(([k, l]) => <button key={k} aria-pressed={phase === k} className={phase === k ? 'on' : ''} onClick={() => setPhase(k)}>{l}</button>)}</div>}
        </div>
        <div className="stats-filters">
          <label className="field"><span>Jugador</span><input type="search" value={q} placeholder="Buscar por nombre" onChange={e => setQ(e.target.value)} /></label>
          <label className="field"><span>Puesto</span><select value={pos} onChange={e => setPos(Number(e.target.value))}>{['Todos', 'Bases', 'Escoltas', 'Aleros', 'Ala-pívots', 'Pívots'].map((l, i) => <option key={l} value={i}>{l}</option>)}</select></label>
          <label className="field"><span>Equipo</span><select value={team} onChange={e => setTeam(e.target.value)}><option value="">Todos</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label className="field"><span>Edad</span><select value={age} onChange={e => setAge(Number(e.target.value))}><option value={0}>Cualquiera</option>{[20, 22, 25, 28].map(a => <option key={a} value={a}>Hasta {a} años</option>)}</select></label>
          <label className="field"><span>Licencia</span><select value={license} onChange={e => setLicense(e.target.value)}><option value="">Todas</option><option value="JFL">{state.country.formed}</option><option value="COM">{state.country.id === 'esp' ? 'Comunitarios (europeos)' : 'Extranjeros comunitarios'}</option><option value="EXT">Extracomunitarios</option><option value="sin-ext">Todos menos extracomunitarios</option></select></label>
          <label className="field"><span>Partidos jugados</span><select value={least} onChange={e => setLeast(Number(e.target.value))}>{[[0, 'Todos'], [0.25, 'Una cuarta parte'], [0.5, 'La mitad'], [0.75, 'Tres cuartas partes']].map(([v, l]) => <option key={v} value={v}>{l}{Number(v) > 0 && max > 0 ? ` (${Math.ceil(max * Number(v))} o más)` : ''}</option>)}</select></label>
        </div>
        <p className="muted small mk-count">{rows.length} de {data.rows.length} jugadores. Pulsa en una columna para ordenar.</p>
        {rows.length === 0 ? <p className="muted">Ningún jugador cumple los filtros.</p> : (
          <div className="scroll">
            <table className="grid players stats-table">
              <thead><tr>
                <th className="r">#</th><th className="c lead"><span className="sr-only">Acciones</span></th>{th('name', 'Jugador', 'Jugador', 'l st-name', 1)}{th('team', 'Equipo', 'Equipo', 'l', 1)}<th className="c">Pos</th>{th('age', 'Edad', 'Edad', 'r', 1)}
                {cols.map(c => th(c.key, c.label, c.title))}
              </tr></thead>
              <tbody>
                {rows.slice(0, show).map((r, i) => (
                  <tr key={r.id} className={r.own ? 'starter' : ''}>
                    <td className="r muted">{i + 1}</td>
                    <td className="c lead"><QuickActions p={r} onChange={reload} /></td>
                    <td className="l st-name"><span className="player-label"><PlayerAvatar portrait={r.portrait} /><a className="strong" href={'#/jugador/' + r.id}>{r.name}</a></span></td>
                    <td className="l st-team" title={r.team.name + (r.left ? ' (ya no está)' : '')}><Crest club={r.team} size="xs" /><a href={'#/club/' + r.team.id}>{r.team.short}</a>{r.left && <span className="muted"> *</span>}</td>
                    <td className="c"><span className="pos">{r.pos}</span></td><td className="r">{r.age}</td>
                    {cols.map(c => <td key={c.key} className={'r' + (sort.key === c.key ? ' on-sort' : '') + (c.few?.(r) ? ' few' : '')}>{cell(c, r)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > show && <div className="stats-more"><button className="btn" onClick={() => setShow(s => s + 100)}>Ver más ({rows.length - show})</button></div>}
        <p className="muted small">
          {sheet === 'tiro' && 'Los porcentajes en gris son de quien tira muy poco: se ven, pero no cuentan para el orden. '}
          {sheet === 'tiro' && 'eFG cuenta que un triple vale más que un tiro de dos; TS suma también los tiros libres. '}
          {rows.some(r => r.left) && '* Ya no está en ese club. '}
          {data.partial && 'De los partidos anteriores a esta versión no se guardó todo el detalle: donde falta, sale una raya o la media de los partidos que sí lo tienen. '}
          {data.missing > 0 && data.from && `Hasta el ${shortDate(data.from)} faltan ${data.missing} partidos entre clubes de otros países, que entonces no guardaban estadísticas.`}
        </p>
      </>}
    </section>
  );
}

/** En el móvil la fila se desplaza: la elegida queda a la vista */
const toView = (el: HTMLElement | null) => { const row = el?.parentElement; if (el && row && row.scrollWidth > row.clientWidth) row.scrollLeft = el.offsetLeft - row.offsetLeft - 12; };

/** Un grupo de competiciones para elegir */
function CompPicker({ comps, current, label }: { comps: View['comps']; current: string; label: string }) {
  if (!comps.length) return null;
  return (
    <nav className="stats-pick" aria-label={label}>
      <span className="muted small">{label}</span>
      <div className="bench-filter">
        {comps.map(c => <a key={c.id} ref={c.id === current ? toView : undefined} aria-current={c.id === current ? 'page' : undefined} className={c.id === current ? 'on' : ''} href={'#/estadisticas/' + c.id} title={c.country ? c.name : undefined}>{c.country && <Flag id={c.country} />}{c.name}</a>)}
      </div>
    </nav>
  );
}

/** Página de estadísticas, con todas las competiciones de la temporada */
export function StatsPage({ id }: { id?: string }) {
  return (
    <div className="management">
      <StatsTable comp={id} head={v => (
        <div className="page-head stats-comps">
          <h1>Estadísticas</h1>
          <CompPicker comps={v.comps.filter(c => c.kind !== 'fuera')} current={v.comp} label="Aquí y en Europa" />
          <CompPicker comps={v.comps.filter(c => c.kind === 'fuera')} current={v.comp} label="Ligas de otros países" />
        </div>
      )} />
    </div>
  );
}
