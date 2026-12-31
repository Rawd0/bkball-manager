import './Shared.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGame } from '../App';
import { api, attrClass, avg, cached, licenseName, licenseTag, money, quotaName, type PlayerRow, type Shown, type TeamStatus, type Injury, metres } from '../api';

/**
 * Efecto que solo se ejecuta cuando algo cambia de verdad. Al volver a una pantalla del historial React repite sus efectos: con este, los
 * que ponen valores por defecto (filtros, formularios) no borran lo que había.
 */
export function useChange(effect: () => void, deps: unknown[]) {
  const last = useRef<unknown[] | null>(null);
  useEffect(() => {
    const old = last.current;
    if (old && old.length === deps.length && old.every((x, i) => Object.is(x, deps[i]))) return;
    last.current = deps;
    effect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Carga datos de la API y los recarga cuando cambia la clave */
export function useLoad<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(() => cached<T>(url));
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!url) return;
    api.get<T>(url).then(d => { setData(d); setError(''); }).catch(e => setError(e.message));
  }, [url]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload, ...deps]);
  return { data, error, reload, set: setData };
}

/** Atributo 1–20: exacto, horquilla (jugadores poco ojeados) o desconocido */
export function Attr({ v }: { v: Shown | undefined }) {
  if (v == null) return <span className="attr a-unknown" title="Desconocido: hace falta un informe de ojeo">?</span>;
  if (typeof v === 'number') return <span className={'attr ' + attrClass(v)}>{v}</span>;
  return <span className={'attr range ' + attrClass((v[0] + v[1]) / 2)} title={`Entre ${v[0]} y ${v[1]} según lo que sabemos`}>{v[0]}–{v[1]}</span>;
}

/** Cuánto sabemos de un jugador */
export function Knowledge({ v }: { v: number }) {
  const label = v >= 90 ? 'Muy bien conocido' : v >= 60 ? 'Bien ojeado' : v >= 30 ? 'Poco conocido' : 'Casi desconocido';
  return (
    <span className="know" title={`Conocimiento ${v} %`}>
      <span className="know-bar" role="meter" aria-label="Conocimiento" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}><i style={{ width: v + '%' }} /></span>{label}
    </span>
  );
}

export function Morale({ v }: { v: number }) {
  const label = v >= 80 ? 'Muy alta' : v >= 60 ? 'Buena' : v >= 40 ? 'Normal' : v >= 25 ? 'Baja' : 'Muy baja';
  return <span className={'morale m' + Math.min(4, Math.floor(v / 20))} title={`Moral ${Math.round(v)}/100`}>{label}</span>;
}

/** Forma física: solo se dice cuando está corto o en plenitud; el número, siempre al pasar por encima */
export function ShapeTag({ p }: { p: Pick<PlayerRow, 'shape' | 'shapeLabel' | 'safeMinutes'> }) {
  const cls = p.safeMinutes !== null ? ' low' : p.shape >= 86 ? ' top' : '';
  return <span className={'shape-tag' + cls} title={`Forma física ${p.shape} %. ${p.shapeLabel}${p.safeMinutes !== null ? `: no le convienen más de ${p.safeMinutes} minutos` : ''}`}>{p.safeMinutes !== null ? `Forma ${p.shape} %, hasta ${p.safeMinutes} min` : `Forma ${p.shape} %`}</span>;
}
/** Forma física en número y palabra, para tablas y ficha */
export function Shape({ p }: { p: Pick<PlayerRow, 'shape' | 'shapeLabel' | 'loadLabel' | 'safeMinutes'> }) {
  return <span className={'shape' + (p.shape < 65 ? ' bad' : p.shape < 74 ? ' mid' : '')} title={`${p.shapeLabel}. Carga de la semana: ${p.loadLabel.toLowerCase()}${p.safeMinutes !== null ? `. No le convienen más de ${p.safeMinutes} minutos` : ''}`}><b>{p.shape} %</b> {p.shapeLabel}</span>;
}

/** Frescura (lo descansado que está) como barra corta; la parte rayada es lo que bloquea el cansancio acumulado */
export function Condition({ v, fatigue = 0, label, injury }: { v: number; fatigue?: number; label?: string; injury?: Injury | null }) {
  if (injury) return <InjuryBadge injury={injury} />;
  const cls = v >= 85 ? 'good' : v >= 65 ? 'mid' : 'bad';
  const cap = Math.round(fatigue * 0.6);
  const title = `Frescura ${v}%` + (fatigue >= 10 ? `. Cansancio acumulado: ${label ?? fatigue} (no pasa del ${100 - cap}% hasta que descanse)` : '');
  return (
    <span className="cond" role="img" aria-label={title} title={title}>
      <span className="cond-bar">
        <i className={cls} style={{ width: v + '%' }} />
        {cap >= 6 && <s style={{ width: cap + '%' }} />}
      </span>
      <span className="cond-v">{v}%</span>
    </span>
  );
}

export { Crest } from './Crest';

/** Enlace a la ficha de un club, de la liga o extranjero */
export function ClubLink({ club }: { club: { id: string; name: string; foreign?: boolean } }) {
  return <a href={'#/club/' + club.id}>{club.name}</a>;
}

/** Tendencia de forma: flecha y texto */
export function Trend({ v, label }: { v: number; label: string }) {
  const dir = v >= 2 ? 'up' : v <= -2 ? 'down' : 'flat';
  const icon = v >= 6 ? '⇈' : v >= 2 ? '↑' : v <= -6 ? '⇊' : v <= -2 ? '↓' : '→';
  return <span className={'trend ' + dir} title={label}><b aria-hidden="true">{icon}</b>{label}</span>;
}

/** Indicador 0–100 con etiqueta, para el estado colectivo del equipo */
export function Gauge({ label, v, hint }: { label: string; v: number; hint: string }) {
  const cls = v >= 70 ? 'good' : v >= 45 ? 'mid' : 'bad';
  return (
    <div className="gauge" title={hint}>
      <span className="gauge-l">{label}</span>
      <span className="gauge-v">{v}</span>
      <div className="meter" role="meter" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}><div className={cls} style={{ width: v + '%' }} /></div>
      <small>{hint}</small>
    </div>
  );
}

export function TeamStatusPanel({ status }: { status: TeamStatus }) {
  const q = status.quotas, { country } = useGame().state;
  return (
    <>
      <div className="status-row">
        <Gauge label="Dominio del sistema" v={status.familiarity} hint="Sube con cada partido; baja si cambias mucho la táctica" />
        <Gauge label="Química del quinteto" v={status.starterChemistry} hint="Minutos que los titulares han jugado juntos" />
        <Gauge label="Vestuario" v={status.lockerRoom} hint="Moral del grupo; los descontentos restan" />
        <Gauge label="Forma física" v={status.shape} hint={status.shape >= 74 ? 'El equipo está rodado' : 'Le falta ritmo: sube entrenando y con partidos'} />
        <Gauge label="Frescura" v={status.condition} hint={(status.fatigue ?? 0) >= 15
          ? `Cansancio acumulado medio ${status.fatigue}: con dos partidos por semana hay que rotar`
          : 'Media de la plantilla; se recupera con los días de descanso'} />
      </div>
      {q && (
        <p className="quotas">
          <span className={q.homegrown < q.minHomegrown ? 'neg' : ''}>{quotaName(country)}: {q.homegrown} (mínimo {q.minHomegrown} por convocatoria)</span>
          {q.maxNonEu < 99 && (q.nonEuByMatch ? <span>Extracomunitarios: {q.nonEu} (máximo {q.maxNonEu} por convocatoria de liga y copa)</span>
            : <span className={q.nonEu > q.maxNonEu ? 'neg' : ''}>Extracomunitarios: {q.nonEu} de {q.maxNonEu}</span>)}
        </p>
      )}
    </>
  );
}

export function Loading({ error }: { error?: string }) {
  return error ? <p role="alert" className="error">{error}</p> : <p role="status" className="muted">Cargando…</p>;
}

/** Retrato local, con silueta durante la carga o cuando no está disponible. */
/** Retrato redondo. La dirección puede traer `#z=2`: cuánto acercar la foto para que se vea la cara */
export function PlayerAvatar({ portrait, className = '' }: { portrait?: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null), [ready, setReady] = useState<string | null>(null);
  const local = portrait?.startsWith('/portraits/') ? portrait : null;
  const zoom = Number(local?.match(/#z=([\d.]+)$/)?.[1] ?? 1);
  return (
    <span className={`player-avatar ${className}`.trim()} aria-hidden="true">
      {/* Muchas fotos tienen el fondo transparente: la silueta se quita al cargar */}
      {ready !== local || !local ? <svg viewBox="0 0 80 80" focusable="false">
        <circle cx="40" cy="40" r="40" fill="#43586d" />
        <circle cx="40" cy="29" r="16" fill="#dbe4ed" />
        <path d="M10 65Q15 49 29 47Q40 61 51 47Q65 49 70 65Q40 94 10 65" fill="#dbe4ed" />
      </svg> : null}
      {local && failed !== local && <img src={local} alt="" loading="lazy" decoding="async" onLoad={() => setReady(local)} onError={() => { setFailed(local); setReady(null); }} width="28" height="28" style={zoom > 1 ? { transform: `scale(${zoom})` } : undefined} />}
    </span>
  );
}

/** Orden por columnas para cualquier tabla: el primer clic ordena de mayor a menor, el segundo al revés */
export function useSort<T>(rows: T[]) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1; get: (r: T) => unknown } | null>(null);
  const cmp = (a: unknown, b: unknown) => {
    if (a == null || a === '') return 1;
    if (b == null || b === '') return -1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b), 'es', { numeric: true });
  };
  const sorted = sort
    ? [...rows].sort((a, b) => {
      const va = sort.get(a), vb = sort.get(b);
      // Los vacíos siempre al final, se ordene como se ordene
      if (va == null || va === '') return vb == null || vb === '' ? 0 : 1;
      if (vb == null || vb === '') return -1;
      return cmp(va, vb) * sort.dir;
    })
    : rows;
  const th = (label: React.ReactNode, key: string, get: (r: T) => unknown, cls = 'r', title?: string) => (
    <th key={key} className={cls + ' sortable'} title={title}
      aria-sort={sort?.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setSort(s => {
        // Primer clic: el texto de la A a la Z y los números de mayor a menor; el segundo, al revés
        const first: 1 | -1 = rows.some(r => typeof get(r) === 'string') ? 1 : -1;
        return { key, get, dir: s?.key === key ? (s.dir === 1 ? -1 : 1) : first };
      })}>{label}</button>
    </th>
  );
  return { rows: sorted, th, sorted: !!sort, reset: () => setSort(null) };
}

type SortKey = keyof PlayerRow;

/** Tabla de jugadores con orden por columna */
export function PlayerTable({ players, starters, extra, showTeam, lead }: {
  players: PlayerRow[];
  starters?: string[];
  /** Columna estrecha antes del nombre (acciones rápidas) */
  lead?: (p: PlayerRow) => React.ReactNode;
  extra?: { header: string; cell: (p: PlayerRow) => React.ReactNode }[];
  showTeam?: boolean;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const { country, status } = useGame().state, maxExt = status?.quotas?.maxNonEu ?? 2;
  const rows = sort
    ? [...players].sort((a, b) => {
      const va = a[sort.key] ?? 0, vb = b[sort.key] ?? 0;
      return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir;
    })
    : players;
  const th = (label: string, key: SortKey, cls = 'r') => (
    <th className={cls + ' sortable'}
      aria-sort={sort?.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => setSort(s => ({ key, dir: s?.key === key && s.dir === -1 ? 1 : -1 }))}>{label}</button>
    </th>
  );
  return (
    <div className="scroll">
      <table className="grid players">
        <thead>
          <tr>
            {th('Pos', 'position', 'c')}
            {lead && <th className="c lead"><span className="sr-only">Acciones</span></th>}
            {th('Jugador', 'name', 'l')}
            {showTeam && th('Equipo', 'teamShort', 'l')}
            {th('Edad', 'age')}
            {th('Alt.', 'heightCm')}
            <th className="l">{country.id === 'esp' ? 'Licencia' : 'Origen'}</th>
            {th('Media', 'ratingRaw')}
            {th('Frescura', 'condition', 'l')}
            {th('Forma física', 'shape', 'l')}
            {th('Racha', 'form', 'l')}
            {th('Moral', 'morale', 'l')}
            {th('PJ', 'gp')}
            {th('Min', 'min')}
            {th('Pts', 'pts')}
            {th('Reb', 'reb')}
            {th('Ast', 'ast')}
            {th('Val', 'pir')}
            {th('Salario', 'salary')}
            {th('Años', 'years')}
            {extra?.map(e => <th key={e.header} className="r">{e.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(p => (
            <tr key={p.id} className={starters?.includes(p.id) ? 'starter' : ''}>
              <td className="c"><span className="pos">{p.pos}</span></td>
              {lead && <td className="c lead">{lead(p)}</td>}
              <td className="l"><span className="player-label"><PlayerAvatar portrait={p.portrait} /><a className="strong" href={'#/jugador/' + p.id}>{p.name}</a></span>
                {p.license === 'JFL' && <span className="tag" title={`${country.license}: cuenta para el cupo de ${country.quota} de la convocatoria`}>{country.id === 'esp' ? 'F' : licenseTag('JFL', country)}</span>}
                {p.license === 'EXT' && maxExt < 99 && <span className="tag ext" title={`Extracomunitario: máximo ${maxExt} en cada convocatoria de liga y copa`}>EXT</span>}
                {p.youth && <span className="tag" title="Es del filial">Filial</span>}
                {p.listed && <span className="tag listed" title="En la lista de transferibles">En venta</span>}</td>
              {showTeam && <td className="l">{p.teamShort ?? 'Libre'}</td>}
              <td className="r">{p.age}</td>
              <td className="r">{metres(p.heightCm)}</td>
              <td className="l" title={licenseName(p.license, country)}>{p.origin}</td>
              <td className="r"><Attr v={p.rating} /></td>
              <td className="l"><Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} /></td>
              <td className="l"><Shape p={p} /></td>
              <td className="l"><Trend v={p.form} label={p.formLabel} /></td>
              <td className="l">{p.own ? <Morale v={p.morale} /> : <span className="muted" title="Solo se conoce la moral de tus jugadores">—</span>}</td>
              <td className="r">{p.gp}</td>
              <td className="r">{p.min ? avg(p.min) : '—'}</td>
              <td className="r">{p.pts ? avg(p.pts) : '—'}</td>
              <td className="r">{p.reb ? avg(p.reb) : '—'}</td>
              <td className="r">{p.ast ? avg(p.ast) : '—'}</td>
              <td className="r">{p.pir ? avg(p.pir) : '—'}</td>
              <td className="r">{money(p.salary)}</td>
              <td className="r">{p.years ?? '—'}</td>
              {extra?.map(e => <td key={e.header} className="r">{e.cell(p)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Jugador lesionado: no juega hasta que el médico le dé el alta */
export function InjuryBadge({ injury }: { injury: Injury }) {
  const weeks = injury.daysLeft >= 14 ? `${Math.round(injury.daysLeft / 7)} sem.` : `${injury.daysLeft} d`;
  return <span className={'injury inj-' + injury.severity} title={`${injury.type} (${injury.severity}). Baja estimada: ${injury.daysLeft} días`}>Baja de {weeks}</span>;
}
