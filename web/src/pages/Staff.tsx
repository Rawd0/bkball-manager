import { ClubSummaryBar } from './ClubSummary';
import { api, money } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

interface Member { id: string; name: string; age: number; role: string; quality: number; salary: number; roleName?: string }
interface StaffView {
  staff: { role: string; roleName: string; member: Member | null }[];
  pool: (Member & { roleName: string })[];
}

const ROLE_EFFECT: Record<string, string> = {
  assistant: 'Más dominio del sistema en cada partido y más efecto de los entrenamientos.',
  fitness: 'Los jugadores recuperan antes el estado físico y el cansancio acumulado.',
  doctor: 'Menos lesiones y recuperaciones más cortas.',
  youth: 'Juveniles con más potencial cada verano.',
};

const qText = (q: number) => (q >= 16 ? 'excelente' : q >= 12 ? 'bueno' : q >= 8 ? 'correcto' : 'flojo');

/** Calidad de un técnico, comparada con la del que tienes en ese puesto */
function Quality({ v, now }: { v: number; now?: number }) {
  const d = now == null ? 0 : v - now;
  return (
    <span className="staff-q" title={`Calidad ${v} de 20`}>
      <span className="know-bar"><i style={{ width: v * 5 + '%' }} /></span><b>{v}</b> {qText(v)}{now != null && d !== 0 && <em className={d > 0 ? 'pos-n' : 'neg'}>{d > 0 ? '+' : '−'}{Math.abs(d)} que el tuyo</em>}
    </span>
  );
}

export function Staff() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<StaffView>(`/api/saves/${saveId}/staff`, [state.date]);
  if (!data) return <Loading error={error} />;
  const call = async (method: 'post' | 'put', path: string, body: unknown, ok: string) => {
    try { await (method === 'post' ? api.post(`/api/saves/${saveId}/${path}`, body) : api.put(`/api/saves/${saveId}/${path}`, body)); notify(ok); reload(); refresh(); }
    catch (e) { notify((e as Error).message); }
  };
  return (
    <div className="management">
      <div className="page-head">
        <h1>Cuerpo técnico</h1>
        <p className="muted">Tus técnicos deciden cuánto rinde el entrenamiento, cómo se recuperan los jugadores y cuántas lesiones hay. El plan de trabajo está en <a href="#/entrenamiento">Entrenamiento</a>.</p>
      </div>
      <ClubSummaryBar items={[['Puestos cubiertos', data.staff.filter(s => s.member).length], ['Vacantes', data.staff.filter(s => !s.member).length], ['Candidatos', data.pool.length]]} />
      <div className="staff-grid">
          <section className="panel">
            <h2>Tu cuerpo técnico</h2>
            <ul className="sc-list">
              {data.staff.map(s => (
                <li key={s.role}>
                  <div className="sc-who">
                    <strong>{s.roleName}: {s.member ? s.member.name : <span className="neg">vacante</span>}</strong>
                    {s.member && <Quality v={s.member.quality} />}
                    <span className="muted">{s.member ? `${s.member.age} años, ${money(s.member.salary)} al año. ` : 'Sin nadie en el puesto, su efecto es mínimo. '}{ROLE_EFFECT[s.role]}</span>
                  </div>
                  {s.member && <button className="link danger" onClick={() => { if (confirm(`¿Despedir a ${s.member!.name}? Se le paga medio año.`)) call('post', 'staff/release', { staffId: s.member!.id }, `${s.member!.name} deja el club.`); }}>Despedir</button>}
                </li>
              ))}
            </ul>
          </section>
          <section className="panel">
            <h2>Técnicos libres</h2>
            <p className="muted small">Al contratar a alguien para un puesto ocupado, el anterior se va con media temporada de sueldo.</p>
            <ul className="sc-list">
              {data.pool.map(m => (
                <li key={m.id}>
                  <div className="sc-who"><strong>{m.name}</strong><span className="muted">{m.roleName}, {m.age} años. Pide {money(m.salary)} al año.</span><Quality v={m.quality} now={data.staff.find(s => s.role === m.role)?.member?.quality} /></div>
                  <button className="btn" onClick={() => call('post', 'staff/hire', { staffId: m.id }, `${m.name} se incorpora como ${m.roleName.toLowerCase()}.`)}>Contratar</button>
                </li>
              ))}
            </ul>
          </section>
      </div>
    </div>
  );
}
