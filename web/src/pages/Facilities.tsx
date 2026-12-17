import { ClubSummaryBar } from './ClubSummary';
import { api, longDate, money } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

interface FacView {
  levels: { training: number; youth: number; commercial: number };
  arena: { capacity: number; name: string | null; max: number };
  projects: { id: string; kind: string; name: string; target: number; cost: number; paid: number; start: string; end: string }[];
  options: { kind: string; name: string; level: number; target: number; cost: number; months: number; available: boolean; reason: string | null }[];
  balance: number; confidence: number;
}

const EFFECT: Record<string, string> = {
  training: 'Los jugadores progresan más rápido y los veteranos se cuidan mejor.',
  youth: 'Llegan más juveniles cada verano y con más potencial.',
  commercial: 'Más ingresos de merchandising y tienda cada mes.',
  arena: 'Más asientos: más abonados y más taquilla si la afición responde.',
};

function Pips({ n }: { n: number }) {
  return <span className="pips" aria-label={`Nivel ${n} de 5`}>{[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= n ? 'on' : ''} />)}</span>;
}

export function Facilities() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<FacView>(`/api/saves/${saveId}/facilities`, [state.date]);
  if (!data) return <Loading error={error} />;
  const request = async (kind: string, name: string, cost: number) => {
    if (!confirm(`¿Pedir a la junta la obra «${name}» por ${money(cost)}? Se paga un 30 % al empezar y el resto mes a mes.`)) return;
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/facilities/request`, { kind }); notify(r.message); reload(); refresh(); }
    catch (e) { notify((e as Error).message); }
  };
  return (
    <div className="management">
      <div className="page-head">
        <h1>Instalaciones</h1>
        <p className="muted">Las obras las aprueba la junta según la caja ({money(data.balance)}) y su confianza en el proyecto ({data.confidence}/100). Se pagan de la caja, no del presupuesto de fichajes.</p>
      </div>
      <ClubSummaryBar items={[['Caja', money(data.balance)], ['Confianza', data.confidence + '/100'], ['Obras en curso', data.projects.length], ['Pendiente de pago', money(data.projects.reduce((sum, p) => sum + p.cost - p.paid, 0))]]} />
      {data.projects.length > 0 && (
        <section className="panel">
          <h2>Obras en marcha</h2>
          <ul className="sc-list">
            {data.projects.map(p => (
              <li key={p.id}>
                <div className="sc-who"><strong>{p.name}</strong><span className="muted">{p.kind === 'arena' ? `Hasta ${p.target.toLocaleString('es-ES')} asientos` : `Nivel ${p.target}`}. Lista el {longDate(p.end)}. Pagado {money(p.paid)} de {money(p.cost)}.</span></div>
                <div className="meter" style={{ width: 120 }}><div className="mid" style={{ width: Math.round((100 * p.paid) / p.cost) + '%' }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="fac-grid">
        {data.options.map(o => (
          <section key={o.kind} className="panel fac">
            <h2>{o.kind === 'arena' ? data.arena.name ?? 'Pabellón' : o.name}</h2>
            {o.kind === 'arena'
              ? <p className="big-num">{data.arena.capacity.toLocaleString('es-ES')} <small>asientos</small></p>
              : <p className="fac-level"><Pips n={o.level} /> Nivel {o.level} de 5</p>}
            <p className="muted">{EFFECT[o.kind]}</p>
            {o.kind === 'arena' && <p className="muted small">Se puede ampliar hasta {data.arena.max.toLocaleString('es-ES')} asientos, de mil en mil.</p>}
            {o.cost > 0 && <p><strong>{o.kind === 'arena' ? `Ampliar a ${o.target.toLocaleString('es-ES')} asientos` : `Subir al nivel ${o.target}`}</strong>: {money(o.cost)}, unos {o.months} meses.</p>}
            {o.available
              ? <button className="btn primary" onClick={() => request(o.kind, o.name, o.cost)}>Pedir la obra a la junta</button>
              : <p className="muted small">{o.reason}</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
