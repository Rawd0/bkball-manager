import { Crest } from './Crest';
import { DbEditor } from './DbEditor';
import { Flag } from './Flag';
import './Lobby.css';
import { useEffect, useState } from 'react';
import { api, clubVars, longDate, PHASE, type DatabaseInfo } from '../api';
import { PortraitSettings } from './PortraitSettings';

interface SaveMeta { clubShort: string | null; clubColor: string | null; phase: string; database: string | null; reputation: number | null; seasons: number }
interface SaveSummary { id: string; name: string; managerName: string; clubName: string | null; season: number; date: string; updatedAt: string; meta: SaveMeta | null }

/** «hace 5 minutos», «hace 3 días»… */
function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'hace un momento';
  const m = Math.round(s / 60); if (m < 60) return `hace ${m} ${m === 1 ? 'minuto' : 'minutos'}`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.round(h / 24); if (d < 30) return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}
const seasonLabel = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;

/** Países con liga, por el nivel de su primera división */
const COUNTRIES: [string, string][] = [['esp', 'España'], ['ita', 'Italia'], ['tur', 'Turquía'], ['gre', 'Grecia'], ['fra', 'Francia'], ['ger', 'Alemania']];
/** Qué clubes y jugadores trae cada base, dentro de un país */
const variant = (d: DatabaseInfo) => (d.source !== 'incluida' ? `${d.name} (tuya)` : d.real ? 'Reales, temporada 2026-27' : d.id === 'ficticia' ? 'Ligas inventadas' : 'Con los nombres cambiados');

/** Líneas de media pista: el fondo del lobby */
function Court() {
  return (
    <svg className="lobby-court" viewBox="0 0 600 560" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="3">
        <rect x="20" y="20" width="560" height="520" />
        <path d="M20 540h560" />
        <rect x="220" y="20" width="160" height="230" />
        <circle cx="300" cy="250" r="80" />
        <path d="M70 20v120a230 230 0 0 0 460 0V20" />
        <circle cx="300" cy="62" r="11" />
        <path d="M270 46h60" />
        <path d="M220 540a80 80 0 0 1 160 0" />
      </g>
    </svg>
  );
}

export function Lobby({ onOpen, version, last }: { onOpen: (id: string) => void; version: string; last: string | null }) {
  const [saves, setSaves] = useState<SaveSummary[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [dbs, setDbs] = useState<DatabaseInfo[]>([]);
  const [db, setDb] = useState('acb-2026-27');
  const [creating, setCreating] = useState(false);
  const [editor, setEditor] = useState(false);
  const [error, setError] = useState('');
  const load = () => api.get<SaveSummary[]>('/api/saves').then(setSaves).catch(() => setSaves([]));
  const loadDbs = () => api.get<DatabaseInfo[]>('/api/databases').then(setDbs).catch(() => {});
  useEffect(() => { load(); void loadDbs(); }, []);
  const create = async () => {
    setBusy(true);
    try {
      const { id } = await api.post<{ id: string }>('/api/saves', { managerName: name || 'Mánager', database: db });
      onOpen(id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (s: SaveSummary) => {
    if (!confirm(`¿Borrar la partida «${s.name}»? No se puede deshacer.`)) return;
    await api.del(`/api/saves/${s.id}`);
    load();
  };
  if (editor) return <DbEditor onBack={() => { setEditor(false); void loadDbs(); }} />;
  // La que se jugó la última vez en este navegador; si no, la más reciente
  const main = saves?.find(s => s.id === last) ?? saves?.[0] ?? null;
  const others = (saves ?? []).filter(s => s !== main);
  const showNew = creating || (saves !== null && saves.length === 0);
  const chosen = dbs.find(d => d.id === db), country = chosen?.country ?? 'esp', variants = dbs.filter(d => d.country === country);

  return (
    <div className="lobby">
      <header className="lobby-hero">
        <Court />
        <div className="lobby-brand">
          <img src="/icon.svg" alt="" width="76" height="76" />
          <div>
            <h1>BKBALL<br />MANAGER</h1>
            <p>Las seis grandes ligas de Europa, la Primera FEB y la Euroliga. Tu banquillo, tu despacho, tus cuentas.</p>
          </div>
        </div>
        <span className="lobby-ver">Versión {version || '…'}</span>
      </header>

      <main className="lobby-body">
        {saves === null && <p className="lobby-muted">Cargando partidas…</p>}
        {main && (
          <section className="lobby-main" style={clubVars(main.meta?.clubColor ?? '#ffb547')} aria-labelledby="lobby-continue">
            <Crest size="xl" club={{ short: main.meta?.clubShort ?? (main.clubName ?? '?').slice(0, 3).toUpperCase(), color: main.meta?.clubColor ?? '#5a6675' }} />
            <div className="lobby-main-text">
              <h2 id="lobby-continue">{main.clubName ?? 'Sin club'}</h2>
              <p>{main.managerName}, temporada {seasonLabel(main.season)}</p>
              <dl>
                <div><dt>Fecha de juego</dt><dd>{longDate(main.date)}</dd></div>
                {main.meta && <div><dt>Momento</dt><dd>{PHASE[main.meta.phase as keyof typeof PHASE] ?? main.meta.phase}</dd></div>}
                {main.meta?.reputation != null && <div><dt>Reputación</dt><dd>{main.meta.reputation}/100</dd></div>}
                <div><dt>Última vez</dt><dd>{ago(main.updatedAt)}</dd></div>
              </dl>
            </div>
            <button className="lobby-play" onClick={() => onOpen(main.id)}>Continuar</button>
          </section>
        )}

        {others.length > 0 && (
          <section className="lobby-saves" aria-labelledby="lobby-others">
            <h2 id="lobby-others">Otras partidas</h2>
            <ul>
              {others.map(s => (
                <li key={s.id} style={clubVars(s.meta?.clubColor ?? '#9aa7b6')}>
                  <button className="lobby-save" onClick={() => onOpen(s.id)}>
                    <Crest club={{ short: s.meta?.clubShort ?? (s.clubName ?? '?').slice(0, 3).toUpperCase(), color: s.meta?.clubColor ?? '#5a6675' }} />
                    <span className="lobby-save-text">
                      <strong>{s.clubName ?? 'Sin club'}</strong>
                      <small>{s.managerName}, {seasonLabel(s.season)}, {longDate(s.date)}</small>
                    </span>
                    <span className="lobby-ago">{ago(s.updatedAt)}</span>
                  </button>
                  <button className="lobby-del" onClick={() => remove(s)} aria-label={`Borrar la partida de ${s.clubName ?? s.name}`}>Borrar</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="lobby-new" aria-labelledby="lobby-new">
          {showNew ? (
            <>
              <h2 id="lobby-new">Nueva partida</h2>
              <form onSubmit={e => { e.preventDefault(); void create(); }}>
                <label className="lobby-name">
                  <span>Tu nombre como mánager</span>
                  <input value={name} onChange={e => setName(e.target.value)} placeholder="Antonio" maxLength={40} autoFocus={saves?.length === 0} />
                </label>
                {dbs.length > 0 && (
                  <fieldset className="lobby-countries">
                    <legend>Dónde quieres entrenar</legend>
                    {COUNTRIES.map(([id, label]) => {
                      const first = dbs.find(d => d.country === id);
                      return first && (
                        <label key={id} className={country === id ? 'on' : ''}>
                          <input type="radio" name="pais" value={id} checked={country === id} onChange={() => setDb(first.id)} />
                          <Flag id={id} />
                          <span><strong>{label}</strong><small>{first.leagues.map(l => l.name).join(' y ')}</small></span>
                        </label>
                      );
                    })}
                  </fieldset>
                )}
                {dbs.length > 0 && (
                  <label>
                    <span>Clubes y jugadores</span>
                    <select value={db} onChange={e => setDb(e.target.value)}>
                      {variants.map(d => <option key={d.id} value={d.id}>{variant(d)}</option>)}
                    </select>
                  </label>
                )}
                <button className="lobby-play" disabled={busy}>{busy ? 'Creando la liga…' : 'Crear partida'}</button>
              </form>
              {chosen && <p className="lobby-muted">{chosen.description}</p>}
              {error && <p className="lobby-error" role="alert">{error}</p>}
            </>
          ) : (
            <button className="lobby-newbtn" id="lobby-new" onClick={() => setCreating(true)}>Empezar una partida nueva</button>
          )}
        </section>

        <section className="lobby-settings lobby-dbs">
          <div>
            <strong>Bases de datos</strong>
            <span className="lobby-muted">Crea tu propia liga: copia una base, cambia clubes y jugadores, o importa una de otro jugador.</span>
          </div>
          <button className="lobby-dbbtn" onClick={() => setEditor(true)}>Abrir el editor</button>
        </section>

        <details className="lobby-settings">
          <summary>Retratos de jugadores</summary>
          <PortraitSettings />
        </details>
        {main && main.meta?.database && <p className="lobby-muted lobby-db">Base de datos de la última partida: {main.meta.database}.</p>}
      </main>
    </div>
  );
}
