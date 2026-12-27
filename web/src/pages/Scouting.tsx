import { ClubSummaryBar } from './ClubSummary';
import { useState } from 'react';
import { api, longDate, money, metres } from '../api';
import { useGame } from '../App';
import { visibleById } from '../history';
import { Crest, Loading, useChange, useLoad } from './shared';
import { useEffect } from 'react';
import type { PlayerRow } from '../api';
import { QuickActions } from './Quick';

type Kind = 'player' | 'club' | 'search' | 'league';
interface Criteria { pos: number; maxAge: number; maxSalary: number; where: string; license: 'todas' | 'sin-ext' | 'jfl' | 'com' | 'ext'; style: string; minHeight: number }
const STYLES: [string, string][] = [['cualquiera', 'Cualquiera'], ['tirador', 'Tirador'], ['anotador', 'Anotador'], ['director', 'Director de juego'],
  ['defensor', 'Defensor exterior'], ['protector', 'Protector del aro'], ['reboteador', 'Reboteador'], ['atleta', 'Atleta']];
/** Parámetros de la dirección (#/ojeo?pos=5&maxAge=27…): búsqueda que llega desde el mercado o informe que abrir */
const query = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
function initialCriteria(): Criteria {
  const q = query();
  const num = (k: string, d: number) => (q.get(k) != null && !Number.isNaN(Number(q.get(k))) ? Number(q.get(k)) : d);
  return {
    pos: num('pos', 0), maxAge: num('maxAge', 27), maxSalary: num('maxSalary', 0), minHeight: num('minHeight', 0),
    where: q.get('where') === 'liga' ? 'acb' : q.get('where') ?? 'todo', license: (q.get('license') as Criteria['license']) ?? 'todas', style: q.get('style') ?? 'cualquiera',
  };
}
type ResultRow = PlayerRow & { verdict: string; note: string | null };
const VERDICT_CLASS: Record<string, string> = { 'Mejora al titular': 'v-mejora', 'Proyecto de futuro': 'v-futuro' };
const shown = (v: PlayerRow['rating']) => (Array.isArray(v) ? `${v[0]}–${v[1]}` : v ?? '?');

interface Scout { id: string; name: string; age: number; judging: number; salary: number }
interface ScoutingView {
  max: number;
  scouts: (Scout & { assignment: { id: string; kind: Kind; targetId: string; targetName: string; days: number; done: number; repeat: boolean } | null })[];
  leagues: { id: string; name: string; the: string; country: string | null; clubs: number; players: number; knowledge: number; days: number; busy: boolean }[];
  queue: { id: string; kind: Kind; targetId: string; targetName: string }[];
  pool: Scout[];
  reports: { id: string; date: string; kind: Kind; targetId: string; targetName: string; scoutName: string; results: ResultRow[] | null }[];
  clubs: { id: string; name: string; short: string; color: string; league: string; knowledge: number }[];
  abroad: { id: string; name: string; short: string; color: string; country: string; knowledge: number }[];
}

const judgingText = (j: number) => (j >= 16 ? 'Excelente' : j >= 12 ? 'Bueno' : j >= 8 ? 'Correcto' : 'Flojo');

export function Scouting() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<ScoutingView>(`/api/saves/${saveId}/scouting`, [state.date]);
  const [club, setClub] = useState('');
  const [league, setLeague] = useState(() => query().get('liga') ?? '');
  const [stay, setStay] = useState(false);
  const [crit, setCrit] = useState<Criteria>(initialCriteria);
  const [focusReport] = useState(() => query().get('informe')), [fromMarket] = useState(() => query().has('pos') || query().has('license'));
  useChange(() => {
    if (!data) return;
    const el = visibleById(focusReport ? 'informe-' + focusReport : fromMarket ? 'buscar-perfil' : '');
    el?.scrollIntoView({ block: 'start' });
  }, [!!data, focusReport, fromMarket]);
  const [preview, setPreview] = useState<{ count: number; label: string } | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => {
      api.post<{ count: number; label: string }>(`/api/saves/${saveId}/scouting/preview`, crit).then(setPreview).catch(() => setPreview(null));
    }, 250);
    return () => window.clearTimeout(t);
  }, [crit, saveId, state.date]);
  if (!data) return <Loading error={error} />;
  const link = (kind: Kind, id: string, name: string) => kind === 'search' || kind === 'league' ? <span>{name}</span>
    : <a href={kind === 'player' ? '#/jugador/' + id : '#/club/' + id}>{name}</a>;
  const setC = <K extends keyof Criteria>(k: K, v: Criteria[K]) => setCrit(c => ({ ...c, [k]: v }));

  const call = async (path: string, body: unknown, ok?: string) => {
    try {
      const r = await api.post<{ message?: string }>(`/api/saves/${saveId}/scouting/${path}`, body);
      notify(r.message ?? ok ?? 'Hecho.');
      reload(); refresh();
    } catch (e) { notify((e as Error).message); }
  };
  const free = data.scouts.filter(s => !s.assignment).length, target = data.leagues.find(l => l.id === league);
  const list = (k: Kind) => k === 'search' || k === 'league';
  // La liga propia, abierta y la primera
  const mine = state.club!.league, divisions = [...new Set(data.clubs.map(c => c.league))].sort((x, y) => Number(y === mine.name) - Number(x === mine.name));
  const pays = mine.tier > 1 ? [0, 30000, 50000, 80000, 120000, 200000] : [0, 150000, 300000, 600000, 1000000, 2000000];

  return (
    <div className="management scouting">
      <div className="page-head">
        <h1>Ojeo</h1>
        <p className="muted">
          De los jugadores que no son tuyos solo ves lo que sabes: horquillas de valores o atributos desconocidos. Su rendimiento real no cambia;
          cambia lo que sabes de ellos. Se aprende jugando contra ellos y, sobre todo, con los informes de tus ojeadores.
        </p>
      </div>
      <ClubSummaryBar items={[['Ojeadores libres', data.scouts.filter(s => !s.assignment).length], ['Misiones activas', data.scouts.filter(s => s.assignment).length], ['En cola', data.queue.length], ['Informes', data.reports.length]]} />

      <div className="sc-grid">
        <section className="panel">
          <h2>Tus ojeadores <small className="muted">{data.scouts.length} de {data.max}</small></h2>
          <ul className="sc-list">
            {data.scouts.map(s => (
              <li key={s.id}>
                <div className="sc-who">
                  <strong>{s.name}</strong>
                  <span className="muted">{s.age} años. Criterio {s.judging}/20 ({judgingText(s.judging).toLowerCase()}). {money(s.salary)} al año.</span>
                </div>
                {s.assignment ? (
                  <div className="sc-task">
                    <span>{s.assignment.kind === 'player' ? 'Siguiendo a ' : s.assignment.kind === 'club' ? 'Viendo a ' : s.assignment.kind === 'league' ? 'Viendo la competición: ' : 'Buscando: '}
                      {link(s.assignment.kind, s.assignment.targetId, s.assignment.targetName)}</span>
                    <div className="meter"><div className="mid" style={{ width: Math.round((100 * s.assignment.done) / s.assignment.days) + '%' }} /></div>
                    <small className="muted">Faltan unos {s.assignment.days - s.assignment.done} días.{s.assignment.repeat && ' Después seguirá allí.'}</small>
                    <button className="link" onClick={() => call('cancel', { assignmentId: s.assignment!.id }, 'Encargo cancelado.')}>Cancelar encargo</button>
                  </div>
                ) : <span className="sc-idle">Sin encargo</span>}
                <button className="link danger" onClick={() => { if (confirm(`¿Despedir a ${s.name}? Se le paga medio año de sueldo.`)) call('release', { scoutId: s.id }, `${s.name} deja el club.`); }}>Despedir</button>
              </li>
            ))}
          </ul>
          {data.queue.length > 0 && (
            <>
              <h3>En cola</h3>
              <ol className="sc-queue">
                {data.queue.map(q => (
                  <li key={q.id}>
                    {link(q.kind, q.targetId, q.targetName)}
                    <small className="muted">{q.kind === 'player' ? 'jugador' : q.kind === 'club' ? 'plantilla' : q.kind === 'league' ? 'liga o competición' : 'búsqueda'}</small>
                    <button className="link" onClick={() => call('cancel', { assignmentId: q.id }, 'Encargo quitado de la cola.')}>Quitar</button>
                  </li>
                ))}
              </ol>
              <p className="muted small">Cuando un ojeador termina, coge el primer encargo de la cola.</p>
            </>
          )}
          <p className="muted small">Un informe de un jugador tarda entre 4 y 11 días; una búsqueda por perfil, de 10 a 23; el de una plantilla entera, de 8 a 28; el de una liga, de tres semanas a mes y medio. Los ojeadores con mejor criterio trabajan más rápido y afinan más.</p>
          <h3>Lo que sabemos de cada club</h3>
          {divisions.map(l => {
            const list = <ul className="sc-clubs">
              {data.clubs.filter(c => c.league === l).map(c => (
                <li key={c.id}>
                  <Crest club={c} size="xs" /><a href={'#/club/' + c.id}>{c.name}</a>
                  <span className="know-bar"><i style={{ width: c.knowledge + '%' }} /></span><small>{c.knowledge} %</small>
                </li>
              ))}
            </ul>;
            return divisions.length === 1 ? <div key={l}>{list}</div> : <details key={l} open={l === state.club!.league.name}><summary>{l}</summary>{list}</details>;
          })}
        </section>

        <section className="panel">
          <h2>Nuevo encargo</h2>
          <h3 id="buscar-perfil">Buscar un perfil</h3>
          <p className="muted">Dile al ojeador qué necesitas y te traerá a los que más le gustan, con su opinión de cada uno comparado con tu plantilla. Cuanto mejor criterio tenga, menos se equivoca.</p>
          <div className="sc-search">
            <label className="field"><span>Puesto</span>
              <select value={crit.pos} onChange={e => setC('pos', Number(e.target.value))}>
                {['Cualquiera', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'].map((l, i) => <option key={l} value={i}>{l}</option>)}
              </select>
            </label>
            <label className="field"><span>Tipo de jugador</span>
              <select value={crit.style} onChange={e => setC('style', e.target.value)}>
                {STYLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="field"><span>Altura mínima</span>
              <select value={crit.minHeight} onChange={e => setC('minHeight', Number(e.target.value))}>
                {[0, 185, 190, 195, 200, 205, 210].map(h => <option key={h} value={h}>{h === 0 ? 'Cualquiera' : `${metres(h)} m`}</option>)}
              </select>
            </label>
            <label className="field"><span>Edad máxima</span>
              <select value={crit.maxAge} onChange={e => setC('maxAge', Number(e.target.value))}>
                {[21, 23, 25, 27, 30, 33, 40].map(a => <option key={a} value={a}>{a === 40 ? 'Cualquiera' : `${a} años`}</option>)}
              </select>
            </label>
            <label className="field"><span>Sueldo máximo</span>
              <select value={crit.maxSalary} onChange={e => setC('maxSalary', Number(e.target.value))}>
                {[...new Set([...pays, crit.maxSalary])].sort((x, y) => x - y).map(v => <option key={v} value={v}>{v === 0 ? 'Sin límite' : money(v)}</option>)}
              </select>
            </label>
            <label className="field"><span>Dónde</span>
              <select value={crit.where} onChange={e => setC('where', e.target.value)}>
                <option value="todo">En cualquier sitio</option>
                {state.leagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                {state.country.pool && <option value={state.country.pool.id}>{state.country.pool.name}</option>}
                <option value="libres">Agentes libres</option><option value="europa">Todas las demás ligas europeas</option>
                {state.abroadLeagues.length > 0 && <optgroup label="Una liga de otro país">{state.abroadLeagues.map(l => <option key={l.id} value={l.id}>{l.name} ({l.country})</option>)}</optgroup>}
              </select>
            </label>
            <label className="field"><span>Licencia</span>
              <select value={crit.license} onChange={e => setC('license', e.target.value as Criteria['license'])}>
                <option value="todas">Todas</option><option value="jfl">{state.country.formed}</option><option value="com">{state.country.id === 'esp' ? 'Comunitarios (europeos)' : 'Extranjeros comunitarios'}</option>
                <option value="ext">Extracomunitarios</option><option value="sin-ext">Todos menos extracomunitarios</option>
              </select>
            </label>
          </div>
          {preview && <p className="muted small sc-search-count">{preview.count === 0 ? 'Nadie encaja en ese perfil: abre algo la búsqueda.' : `${preview.count} jugadores encajan en el perfil. El ojeador te traerá los seis que más le gusten.`}</p>}
          <button className="btn primary" disabled={data.scouts.length === 0 || preview?.count === 0} onClick={() => call('assign', { kind: 'search', criteria: crit })}>
            {free === 0 ? 'Poner la búsqueda en cola' : 'Encargar la búsqueda'}
          </button>
          <h3 id="ver-liga">Ver una liga o competición</h3>
          <p className="muted">El ojeador ve a todos los equipos. A mitad de camino te cuenta quién le ha llamado la atención y al terminar te propone hasta diez jugadores que os podrían interesar, con sus motivos. De paso, conoceréis algo mejor a todos los demás.</p>
          <label className="field">
            <span>Liga o competición</span>
            <select value={league} onChange={e => setLeague(e.target.value)}>
              <option value="">Elige una</option>
              {[['Vuestras ligas', data.leagues.filter(l => state.leagues.some(x => x.id === l.id))], ['Europa', data.leagues.filter(l => !l.country)], ['Otras ligas', data.leagues.filter(l => l.country && !state.leagues.some(x => x.id === l.id))]].map(([label, list]) => (
                <optgroup key={label as string} label={label as string}>
                  {(list as ScoutingView['leagues']).map(l => <option key={l.id} value={l.id} disabled={l.busy}>{l.name}{l.country && l.country !== state.country.name ? ` (${l.country})` : ''}: conocimiento {l.knowledge} %{l.busy ? ', ya encargada' : ''}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {target && <p className="muted small">{target.clubs} equipos y {target.players} jugadores. {free > 0 ? 'Tu mejor ojeador libre' : 'Un ojeador'} tardaría unos {target.days} días.</p>}
          <label className="check"><input type="checkbox" checked={stay} onChange={e => setStay(e.target.checked)} /> <span>Que se quede allí y mande un informe cada vez que termine. Lo que pongas en la cola irá antes.</span></label>
          <button className="btn primary" disabled={!target || target.busy || data.scouts.length === 0} onClick={() => { call('assign', { kind: 'league', targetId: league, repeat: stay }); setLeague(''); }}>
            {free === 0 ? 'Poner en cola' : 'Enviar ojeador'}
          </button>
          <h3>Ver una plantilla entera</h3>
          <p className="muted">Para ojear a un jugador concreto, pulsa el ojo junto a su nombre en Mercado o en Estadísticas, o «Enviar a un ojeador» en su ficha.</p>
          <label className="field">
            <span>Ver a toda la plantilla de</span>
            <select value={club} onChange={e => setClub(e.target.value)}>
              <option value="">Elige un club</option>
              {divisions.map(l => (
                <optgroup key={l} label={l}>
                  {data.clubs.filter(c => c.league === l).map(c => <option key={c.id} value={c.id}>{c.name} (conocimiento {c.knowledge} %)</option>)}
                </optgroup>
              ))}
              {[...new Set(data.abroad.map(c => c.country))].map(country => (
                <optgroup key={country} label={country}>
                  {data.abroad.filter(c => c.country === country).map(c => <option key={c.id} value={c.id}>{c.name} (conocimiento {c.knowledge} %)</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <button className="btn primary" disabled={!club || data.scouts.length === 0} onClick={() => { call('assign', { kind: 'club', targetId: club }); setClub(''); }}>
            {free === 0 ? 'Poner en cola' : 'Enviar ojeador'}
          </button>
          {free === 0 && data.scouts.length > 0 && <p className="muted small">Todos tus ojeadores están ocupados: el encargo esperará en la cola.</p>}
        </section>

        <section className="panel">
          <h2>Ojeadores libres</h2>
          {data.pool.length === 0 && <p className="muted">Ahora mismo no hay ojeadores libres.</p>}
          <ul className="sc-list">
            {data.pool.map(s => (
              <li key={s.id}>
                <div className="sc-who">
                  <strong>{s.name}</strong>
                  <span className="muted">{s.age} años. Criterio {s.judging}/20 ({judgingText(s.judging).toLowerCase()}). Pide {money(s.salary)} al año.</span>
                </div>
                <button className="btn" disabled={data.scouts.length >= data.max} onClick={() => call('hire', { scoutId: s.id }, `${s.name} se incorpora al club.`)}>Contratar</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>Últimos informes</h2>
          {data.reports.length === 0 && <p className="muted">Todavía no hay informes.</p>}
          {data.reports.filter((r, i, all) => r.id === focusReport || (list(r.kind) && all.filter(x => list(x.kind)).indexOf(r) < 6)).map(r => (
            <details key={r.id} id={'informe-' + r.id} open={r.id === (focusReport ?? data.reports.find(x => list(x.kind))?.id)} className={'sc-report' + (r.id === focusReport ? ' focus' : '')}>
              <summary><h3>{r.kind === 'league' ? `Informe de ${r.targetName}` : r.targetName}</h3></summary>
              <p className="muted small">{longDate(r.date)}, por {r.scoutName}.{r.kind === 'search' && !r.results?.length && ' No encontró a nadie con ese perfil.'}{r.kind === 'league' && !r.results?.length && ' No vio a nadie que os mejorara y quisiera venir.'}
                {!list(r.kind) && <> {link(r.kind, r.targetId, r.kind === 'player' ? 'Ver la ficha' : 'Ver la plantilla')}</>}</p>
              {r.results && r.results.length > 0 && (
                <ul className="sc-results">
                  {r.results.map(p => (
                    <li key={p.id}>
                      <span><a href={'#/jugador/' + p.id}>{p.name}</a> <span className={'verdict ' + (VERDICT_CLASS[p.verdict] ?? '')}>{p.verdict}</span></span>
                      <span className="mk-actions">
                        <QuickActions p={p} onChange={reload} />
                      </span>
                      <small>{p.pos}, {p.age} años, {p.abroad ? `${p.abroad.name} (${p.abroad.country})` : p.teamShort ?? 'agente libre'}. Media {shown(p.rating)}. {p.salary ? `Cobra ${money(p.salary)}.` : ''}</small>
                      {p.note && <small className="sc-note">{p.note}</small>}
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ))}
          <ul className="plain sc-reports">
            {data.reports.filter(r => !list(r.kind)).map(r => (
              <li key={r.id} id={r.id === focusReport ? undefined : 'informe-' + r.id}>
                <time className="muted">{longDate(r.date)}</time>{' '}
                {link(r.kind, r.targetId, r.targetName)}
                <span className="muted">, por {r.scoutName}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
