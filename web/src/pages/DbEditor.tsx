import './DbEditor.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type DatabaseInfo } from '../api';

// ---------- Formato (igual que src/data/schema.ts) ----------
type Nat = 'ESP' | 'UE' | 'EXT';
interface DbClub { id: string; name: string; short: string; city: string; color: string; level: number; arenaCapacity: number; arenaName?: string }
interface DbPlayer {
  id: string; clubId: string | null; name: string; position: 1 | 2 | 3 | 4 | 5; heightCm: number; age: number;
  nationality: Nat; country?: string; homegrown: boolean; passport?: boolean; dorsal?: number;
  attrs: Record<string, number>; potential: number;
}
interface Db {
  format: 'bkball-db'; version: 1; id: string; name: string; description: string; season: number; real: boolean;
  clubs: DbClub[]; players: DbPlayer[]; secondDivision: { name: string; short: string; city: string; color: string; level?: number }[];
  editable?: boolean; errors?: string[];
}

const POS = ['', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];
const ATTRS: [string, string][] = [
  ['three', 'Tiro de tres'], ['midRange', 'Media distancia'], ['finishing', 'Finalización'], ['freeThrow', 'Tiros libres'], ['post', 'Juego de poste'],
  ['passing', 'Pase'], ['ballHandling', 'Manejo de balón'], ['vision', 'Visión de juego'],
  ['perimeterDef', 'Defensa exterior'], ['interiorDef', 'Defensa interior'], ['steal', 'Robos'], ['block', 'Tapones'], ['offReb', 'Rebote ofensivo'], ['defReb', 'Rebote defensivo'],
  ['speed', 'Velocidad'], ['jumping', 'Salto'], ['strength', 'Fuerza'], ['stamina', 'Resistencia'], ['iq', 'IQ baloncestístico'], ['clutch', 'Concentración'],
];
// En el juego los atributos se ven de 1 a 20; se guardan de 1 a 100
const to20 = (v: number) => Math.max(1, Math.min(20, Math.round(v / 5)));
const from20 = (v: number) => Math.max(1, Math.min(100, Math.round(v * 5)));
let seq = 0;
const newId = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Lista de bases: incluidas (solo copia) y personalizadas (editar, exportar, borrar); importar archivo */
export function DbEditor({ onBack }: { onBack: () => void }) {
  const [list, setList] = useState<DatabaseInfo[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const load = () => api.get<DatabaseInfo[]>('/api/databases').then(setList).catch(e => setMsg((e as Error).message));
  useEffect(() => { void load(); }, []);

  const copy = async (d: DatabaseInfo) => {
    const name = prompt('Nombre de la copia', `${d.name} (copia)`);
    if (name === null) return;
    try { const r = await api.post<{ id: string }>('/api/databases', { from: d.id, name }); await load(); setEditing(r.id); }
    catch (e) { setMsg((e as Error).message); }
  };
  const remove = async (d: DatabaseInfo) => {
    if (!confirm(`¿Borrar la base «${d.name}»? Las partidas ya creadas con ella no se ven afectadas.`)) return;
    try { await api.del(`/api/databases/${d.id}`); await load(); } catch (e) { setMsg((e as Error).message); }
  };
  const importFile = async (f: File) => {
    try {
      const json = JSON.parse(await f.text());
      const r = await api.post<{ id: string; errors: string[] }>('/api/databases/import', json);
      await load();
      setMsg(r.errors.length ? `Importada con ${r.errors.length} problemas por resolver antes de jugarla.` : 'Base importada.');
      setEditing(r.id);
    } catch (e) { setMsg(e instanceof SyntaxError ? 'El archivo no es un JSON válido.' : (e as Error).message); }
  };

  if (editing) return <Editor id={editing} onBack={() => { setEditing(null); void load(); }} />;
  return (
    <div className="dbe">
      <header className="dbe-head">
        <button className="dbe-back" onClick={onBack}>Volver al inicio</button>
        <h1>Bases de datos</h1>
        <p>Una base es la liga de partida: clubes, jugadores y la segunda división. Las incluidas no se modifican: haz una copia y edítala. Cada partida copia la base al crearse, así que editarla no cambia las partidas que ya tienes.</p>
      </header>
      {msg && <p className="dbe-msg" role="status">{msg}</p>}
      <ul className="dbe-list">
        {list.map(d => (
          <li key={d.id}>
            <div>
              <strong>{d.name}</strong> <span className={'dbe-src ' + d.source}>{d.source === 'incluida' ? 'Incluida' : 'Tuya'}</span>
              <small>{d.clubs} clubes, {d.players} jugadores{d.real ? ', nombres reales' : ''}. {d.description}</small>
            </div>
            <span className="dbe-actions">
              {d.source === 'personalizada' && <button className="btn primary" onClick={() => setEditing(d.id)}>Editar</button>}
              <button className="btn" onClick={() => copy(d)}>Hacer una copia</button>
              <a className="btn" href={`/api/databases/${d.id}/export`} download={`${d.id}.bkball-db.json`}>Exportar</a>
              {d.source === 'personalizada' && <button className="btn danger" onClick={() => remove(d)}>Borrar</button>}
            </span>
          </li>
        ))}
      </ul>
      <div className="dbe-import">
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
        <button className="btn" onClick={() => fileRef.current?.click()}>Importar una base (.json)</button>
        <small>Sirve para bases exportadas desde aquí o compartidas por otros jugadores.</small>
      </div>
    </div>
  );
}

type Tab = 'general' | 'clubes' | 'jugadores' | 'segunda' | 'prensa';

function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const [db, setDb] = useState<Db | null>(null);
  const [err, setErr] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState<'guardado' | 'pendiente' | 'guardando' | 'error'>('guardado');
  const [tab, setTab] = useState<Tab>('jugadores');
  const ver = useRef(0);

  useEffect(() => {
    api.get<Db>(`/api/databases/${id}`).then(d => { setDb(d); setErrors(d.errors ?? []); }).catch(e => setErr((e as Error).message));
  }, [id]);

  // Guardado automático un momento después del último cambio
  useEffect(() => {
    if (!db || status !== 'pendiente') return;
    const v = ver.current;
    const t = window.setTimeout(async () => {
      setStatus('guardando');
      try {
        const { editable: _e, errors: _x, ...file } = db;
        const r = await api.put<{ ok: boolean; errors: string[] }>(`/api/databases/${id}`, file);
        setErrors(r.errors);
        setStatus(ver.current === v ? 'guardado' : 'pendiente');
      } catch (e) { setErr((e as Error).message); setStatus('error'); }
    }, 800);
    return () => window.clearTimeout(t);
  }, [db, status, id]);

  const change = (fn: (d: Db) => Db) => { setDb(d => (d ? fn(d) : d)); ver.current++; setStatus('pendiente'); };

  if (err && !db) return <div className="dbe"><p className="dbe-msg">{err}</p><button className="btn" onClick={onBack}>Volver</button></div>;
  if (!db) return <div className="dbe"><p className="dbe-msg">Cargando base…</p></div>;

  return (
    <div className="dbe">
      <header className="dbe-head">
        <button className="dbe-back" onClick={onBack}>Todas las bases</button>
        <h1>{db.name}</h1>
        <p className="dbe-status" role="status">
          {status === 'guardando' || status === 'pendiente' ? 'Guardando…' : status === 'error' ? `No se ha podido guardar: ${err}` : 'Cambios guardados'}
          {' · '}{db.clubs.length} clubes, {db.players.length} jugadores
        </p>
      </header>
      {errors.length > 0 ? (
        <details className="dbe-errors" open={errors.length <= 5}>
          <summary>{errors.length === 1 ? 'Falta resolver 1 problema' : `Faltan por resolver ${errors.length} problemas`} para poder jugar con esta base</summary>
          <ul>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </details>
      ) : <p className="dbe-ok">Lista para jugar: aparece al crear una partida nueva.</p>}
      <div className="dbe-tabbar"><div className="tabs" role="tablist">
        {([['general', 'General'], ['clubes', 'Clubes'], ['jugadores', 'Jugadores'], ['segunda', 'Segunda división'], ['prensa', 'Revisión de prensa']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div></div>
      {tab === 'general' && <General db={db} change={change} />}
      {tab === 'clubes' && <Clubs db={db} change={change} />}
      {tab === 'jugadores' && <Players db={db} change={change} />}
      {tab === 'segunda' && <Second db={db} change={change} />}
      {tab === 'prensa' && <Press id={id} db={db} saved={status === 'guardado'}
        onApplied={() => api.get<Db>(`/api/databases/${id}`).then(d => { setDb(d); setErrors(d.errors ?? []); })} />}
    </div>
  );
}

type Change = (fn: (d: Db) => Db) => void;

interface PressItem {
  key: string; playerId: string; name: string; realName: string; clubId: string | null; attr: string; delta: number;
  before: number; after: number; summary: string; sources: { outlet: string; title: string; url: string; date?: string }[];
  status: 'aceptada' | 'rechazada' | 'pendiente';
}
const STATUS_LABEL = { aceptada: 'Aceptado', rechazada: 'Rechazado', pendiente: 'Sin revisar' };

/** Ajustes de atributos propuestos a partir de la prensa: se aceptan o rechazan uno a uno */
function Press({ id, db, saved, onApplied }: { id: string; db: Db; saved: boolean; onApplied: () => void }) {
  const [items, setItems] = useState<PressItem[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.get<PressItem[]>(`/api/databases/${id}/press`).then(setItems).catch(e => setErr((e as Error).message)); }, [id]);
  const decide = async (key: string, decision: PressItem['status']) => {
    try { setItems(await api.post<PressItem[]>(`/api/databases/${id}/press`, { key, decision })); onApplied(); }
    catch (e) { setErr((e as Error).message); }
  };
  const label = (k: string) => ATTRS.find(([a]) => a === k)?.[1] ?? k;
  const club = (cid: string | null) => db.clubs.find(c => c.id === cid)?.short ?? 'Libre';
  return (
    <section className="dbe-panel">
      <p className="dbe-hint">
        Propuestas para afinar atributos que las estadísticas no miden bien (defensa, IQ, visión, concentración en los finales).
        Cada una se apoya en al menos tres medios distintos y mueve como mucho 2 puntos. Al aceptarla se aplica a esta base; puedes deshacerla cuando quieras.
      </p>
      {err && <p className="dbe-msg">{err}</p>}
      {!saved && <p className="dbe-hint">Guardando los últimos cambios…</p>}
      {items && items.length === 0 && <p className="dbe-hint">No hay ajustes de prensa para los jugadores de esta base.</p>}
      <ul className="press-list">
        {items?.map(it => (
          <li key={it.key} className={'press-' + it.status}>
            <div className="press-head">
              <strong>{it.name}</strong>
              {it.name !== it.realName && <small>({it.realName})</small>}
              <span className="press-club">{club(it.clubId)}</span>
              <span className="press-change">{label(it.attr)}: <b>{it.before}</b> → <b>{it.after}</b> <em>{it.delta > 0 ? '+' : ''}{it.delta}</em></span>
              <span className="press-status">{STATUS_LABEL[it.status]}</span>
            </div>
            <p>{it.summary}</p>
            <details>
              <summary>{it.sources.length} fuentes</summary>
              <ul>{it.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <small>{s.outlet}{s.date ? `, ${s.date.split('-').reverse().join('/')}` : ''}</small></li>)}</ul>
            </details>
            <div className="press-actions">
              {it.status !== 'aceptada' && <button className="btn primary" disabled={!saved} onClick={() => decide(it.key, 'aceptada')}>Aceptar</button>}
              {it.status !== 'rechazada' && <button className="btn" disabled={!saved} onClick={() => decide(it.key, 'rechazada')}>Rechazar</button>}
              {it.status !== 'pendiente' && <button className="btn" disabled={!saved} onClick={() => decide(it.key, 'pendiente')}>{it.status === 'aceptada' ? 'Deshacer' : 'Volver a revisar'}</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function General({ db, change }: { db: Db; change: Change }) {
  return (
    <section className="dbe-panel dbe-form">
      <label><span>Nombre</span><input value={db.name} maxLength={80} onChange={e => change(d => ({ ...d, name: e.target.value }))} /></label>
      <label><span>Descripción</span><textarea rows={3} value={db.description} onChange={e => change(d => ({ ...d, description: e.target.value }))} /></label>
      <label className="short"><span>Temporada (año de inicio)</span><input type="number" value={db.season} onChange={e => change(d => ({ ...d, season: Number(e.target.value) }))} /></label>
      <label className="check"><input type="checkbox" checked={db.real} onChange={e => change(d => ({ ...d, real: e.target.checked }))} /> <span>Usa nombres reales (activa las plantillas europeas reales y las fotos)</span></label>
    </section>
  );
}

function Clubs({ db, change }: { db: Db; change: Change }) {
  const set = (id: string, patch: Partial<DbClub>) => change(d => ({ ...d, clubs: d.clubs.map(c => (c.id === id ? { ...c, ...patch } : c)) }));
  const add = () => change(d => {
    let cid = 'nue', i = 2;
    while (d.clubs.some(c => c.id === cid)) cid = `nue${i++}`;
    return { ...d, clubs: [...d.clubs, { id: cid, name: 'Club nuevo', short: 'NU' + String.fromCharCode(64 + Math.min(26, i)), city: '', color: '#2a8c4a', level: 55, arenaCapacity: 6000 }] };
  });
  const del = (c: DbClub) => {
    const n = db.players.filter(p => p.clubId === c.id).length;
    if (!confirm(`¿Quitar ${c.name}? Sus ${n} jugadores pasan a ser agentes libres.`)) return;
    change(d => ({ ...d, clubs: d.clubs.filter(x => x.id !== c.id), players: d.players.map(p => (p.clubId === c.id ? { ...p, clubId: null } : p)) }));
  };
  return (
    <section className="dbe-panel">
      <p className="dbe-hint">La liga necesita un número par de clubes, entre 10 y 24, con al menos 10 jugadores cada uno. El nivel (40–75) marca la fuerza, el presupuesto y el prestigio de partida.</p>
      <div className="scroll"><table className="grid dbe-table">
        <thead><tr><th className="l">Nombre</th><th className="l">Abrev.</th><th className="l">Ciudad</th><th>Color</th><th className="r">Nivel</th><th className="r">Aforo</th><th className="r">Jugadores</th><th /></tr></thead>
        <tbody>
          {db.clubs.map(c => (
            <tr key={c.id}>
              <td className="l"><input value={c.name} onChange={e => set(c.id, { name: e.target.value })} aria-label="Nombre del club" /></td>
              <td className="l"><input className="w4" value={c.short} maxLength={4} onChange={e => set(c.id, { short: e.target.value.toUpperCase() })} aria-label={`Abreviatura de ${c.name}`} /></td>
              <td className="l"><input value={c.city} onChange={e => set(c.id, { city: e.target.value })} aria-label={`Ciudad de ${c.name}`} /></td>
              <td><input type="color" value={c.color} onChange={e => set(c.id, { color: e.target.value })} aria-label={`Color de ${c.name}`} /></td>
              <td className="r"><input className="w5" type="number" min={40} max={75} value={c.level} onChange={e => set(c.id, { level: Number(e.target.value) })} aria-label={`Nivel de ${c.name}`} /></td>
              <td className="r"><input className="w7" type="number" min={1000} max={25000} step={100} value={c.arenaCapacity} onChange={e => set(c.id, { arenaCapacity: Number(e.target.value) })} aria-label={`Aforo de ${c.name}`} /></td>
              <td className="r">{db.players.filter(p => p.clubId === c.id).length}</td>
              <td className="r"><button className="btn danger" onClick={() => del(c)}>Quitar</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <button className="btn" onClick={add}>Añadir club</button>
    </section>
  );
}

function Players({ db, change }: { db: Db; change: Change }) {
  const [club, setClub] = useState<string>(db.clubs[0]?.id ?? '');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const rows = useMemo(() => db.players
    .filter(p => (club === '*' ? true : club === '' ? p.clubId === null : p.clubId === club))
    .filter(p => !q || norm(p.name).includes(norm(q)))
    .sort((a, b) => a.position - b.position) /* estable: no salta mientras se escribe */, [db.players, club, q]);
  const set = (pid: string, patch: Partial<DbPlayer>) => change(d => ({ ...d, players: d.players.map(p => (p.id === pid ? { ...p, ...patch } : p)) }));
  const add = () => {
    const pid = newId('u');
    const attrs = Object.fromEntries(ATTRS.map(([k]) => [k, 50]));
    change(d => ({ ...d, players: [...d.players, { id: pid, clubId: club && club !== '*' ? club : null, name: 'Jugador nuevo', position: 3, heightCm: 200, age: 24, nationality: 'ESP', country: 'España', homegrown: false, attrs, potential: 60 }] }));
    setOpen(pid);
  };
  const del = (p: DbPlayer) => { if (confirm(`¿Quitar a ${p.name} de la base?`)) change(d => ({ ...d, players: d.players.filter(x => x.id !== p.id) })); };
  return (
    <section className="dbe-panel">
      <div className="dbe-filters">
        <label><span>Club</span>
          <select value={club} onChange={e => setClub(e.target.value)}>
            <option value="*">Todos</option>
            {db.clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="">Agentes libres</option>
          </select>
        </label>
        <label><span>Buscar</span><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre" /></label>
        <button className="btn" onClick={add}>Añadir jugador{club && club !== '*' ? ' a este club' : ''}</button>
      </div>
      <div className="scroll"><table className="grid dbe-table">
        <thead><tr><th className="l">Nombre</th><th className="l">Club</th><th className="l">Puesto</th><th className="r">Edad</th><th className="r">Altura</th><th className="l">Origen</th><th className="l">País</th><th title="Jugador de formación">JFL</th><th /></tr></thead>
        <tbody>
          {rows.map(p => (
            <PlayerRow key={p.id} p={p} db={db} open={open === p.id} toggle={() => setOpen(o => (o === p.id ? null : p.id))} set={patch => set(p.id, patch)} del={() => del(p)} />
          ))}
        </tbody>
      </table></div>
      {rows.length === 0 && <p className="dbe-hint">No hay jugadores con este filtro.</p>}
    </section>
  );
}

function PlayerRow({ p, db, open, toggle, set, del }: { p: DbPlayer; db: Db; open: boolean; toggle: () => void; set: (patch: Partial<DbPlayer>) => void; del: () => void }) {
  return (
    <>
      <tr className={open ? 'dbe-open' : ''}>
        <td className="l"><input value={p.name} onChange={e => set({ name: e.target.value })} aria-label="Nombre del jugador" /></td>
        <td className="l">
          <select value={p.clubId ?? ''} onChange={e => set({ clubId: e.target.value || null })} aria-label={`Club de ${p.name}`}>
            {db.clubs.map(c => <option key={c.id} value={c.id}>{c.short}</option>)}
            <option value="">Libre</option>
          </select>
        </td>
        <td className="l">
          <select value={p.position} onChange={e => set({ position: Number(e.target.value) as DbPlayer['position'] })} aria-label={`Puesto de ${p.name}`}>
            {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{POS[n]}</option>)}
          </select>
        </td>
        <td className="r"><input className="w4" type="number" min={15} max={45} value={p.age} onChange={e => set({ age: Number(e.target.value) })} aria-label={`Edad de ${p.name}`} /></td>
        <td className="r"><input className="w5" type="number" min={160} max={235} value={p.heightCm} onChange={e => set({ heightCm: Number(e.target.value) })} aria-label={`Altura de ${p.name} en centímetros`} /></td>
        <td className="l">
          <select value={p.nationality} onChange={e => set({ nationality: e.target.value as Nat })} aria-label={`Origen de ${p.name}`}>
            <option value="ESP">Español</option><option value="UE">Comunitario</option><option value="EXT">Extracomunitario</option>
          </select>
        </td>
        <td className="l"><input className="w9" value={p.country ?? ''} onChange={e => set({ country: e.target.value })} aria-label={`País de ${p.name}`} /></td>
        <td className="c"><input type="checkbox" checked={p.homegrown} onChange={e => set({ homegrown: e.target.checked })} aria-label={`${p.name} es jugador de formación`} /></td>
        <td className="r nowrap">
          <button className="btn" onClick={toggle} aria-expanded={open}>{open ? 'Cerrar' : 'Atributos'}</button>
          <button className="btn danger" onClick={del}>Quitar</button>
        </td>
      </tr>
      {open && (
        <tr className="dbe-attrs">
          <td colSpan={9}>
            <div className="dbe-attr-grid">
              {ATTRS.map(([k, label]) => (
                <label key={k}>
                  <span>{label}</span>
                  <input type="number" min={1} max={20} value={to20(p.attrs[k] ?? 50)} onChange={e => set({ attrs: { ...p.attrs, [k]: from20(Number(e.target.value)) } })} />
                </label>
              ))}
              <label className="pot">
                <span>Potencial (techo)</span>
                <input type="number" min={1} max={20} value={to20(p.potential)} onChange={e => set({ potential: from20(Number(e.target.value)) })} />
              </label>
            </div>
            <p className="dbe-hint">Escala de 1 a 20, como en el juego. El potencial es la media máxima que puede alcanzar.</p>
          </td>
        </tr>
      )}
    </>
  );
}

function Second({ db, change }: { db: Db; change: Change }) {
  const set = (i: number, patch: Partial<Db['secondDivision'][number]>) => change(d => ({ ...d, secondDivision: d.secondDivision.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  return (
    <section className="dbe-panel">
      <p className="dbe-hint">Los clubes de la segunda división (Primera FEB) juegan su liga simulada y suben a la primera. Si no pones nivel, se le da uno medio.</p>
      <div className="scroll"><table className="grid dbe-table">
        <thead><tr><th className="l">Nombre</th><th className="l">Abrev.</th><th className="l">Ciudad</th><th>Color</th><th className="r">Nivel</th><th /></tr></thead>
        <tbody>
          {db.secondDivision.map((c, i) => (
            <tr key={i}>
              <td className="l"><input value={c.name} onChange={e => set(i, { name: e.target.value })} aria-label="Nombre" /></td>
              <td className="l"><input className="w4" value={c.short} maxLength={4} onChange={e => set(i, { short: e.target.value.toUpperCase() })} aria-label="Abreviatura" /></td>
              <td className="l"><input value={c.city} onChange={e => set(i, { city: e.target.value })} aria-label="Ciudad" /></td>
              <td><input type="color" value={c.color} onChange={e => set(i, { color: e.target.value })} aria-label="Color" /></td>
              <td className="r"><input className="w5" type="number" min={40} max={60} value={c.level ?? ''} onChange={e => set(i, { level: e.target.value ? Number(e.target.value) : undefined })} aria-label="Nivel" /></td>
              <td className="r"><button className="btn danger" onClick={() => change(d => ({ ...d, secondDivision: d.secondDivision.filter((_, j) => j !== i) }))}>Quitar</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <button className="btn" onClick={() => change(d => ({ ...d, secondDivision: [...d.secondDivision, { name: 'Club nuevo', short: 'NUE', city: '', color: '#555555', level: 50 }] }))}>Añadir club</button>
    </section>
  );
}
