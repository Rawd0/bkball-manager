import { api, money } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

interface Member { id: string; name: string; age: number; role: string; quality: number; salary: number; roleName?: string }
interface StaffView {
  staff: { role: string; roleName: string; member: Member | null }[];
  pool: (Member & { roleName: string })[];
  training: { focus: string; intensity: string };
  focusOptions: { key: string; label: string }[];
  intensityOptions: { key: string; label: string }[];
}

const ROLE_EFFECT: Record<string, string> = {
  assistant: 'Más dominio del sistema en cada partido y más efecto de los entrenamientos.',
  fitness: 'Los jugadores recuperan antes el estado físico y el cansancio acumulado.',
  doctor: 'Menos lesiones y recuperaciones más cortas.',
  youth: 'Juveniles con más potencial cada verano.',
};
const FOCUS_EFFECT: Record<string, string> = {
  equilibrado: 'Todos los atributos mejoran por igual.',
  tiro: 'Tiro de tres, media distancia, finalización, tiros libres y poste mejoran más.',
  defensa: 'Defensa exterior e interior, robos, tapones y rebote defensivo mejoran más.',
  fisico: 'Velocidad, salto, fuerza y resistencia mejoran más, y los veteranos pierden menos físico.',
  creacion: 'Pase, manejo de balón, visión e IQ mejoran más.',
  tactica: 'IQ, visión y concentración mejoran más, y el equipo gana dominio del sistema más rápido.',
};
const INTENSITY_EFFECT: Record<string, string> = {
  suave: 'Progresión más lenta, pero el equipo llega más fresco a los partidos.',
  normal: 'El punto medio.',
  intensa: 'Más progresión, pero se recupera peor el cansancio: cuidado con el doble calendario.',
};

const qText = (q: number) => (q >= 16 ? 'excelente' : q >= 12 ? 'bueno' : q >= 8 ? 'correcto' : 'flojo');

export function Staff() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<StaffView>(`/api/saves/${saveId}/staff`, [state.date]);
  if (!data) return <Loading error={error} />;
  const call = async (method: 'post' | 'put', path: string, body: unknown, ok: string) => {
    try { await (method === 'post' ? api.post(`/api/saves/${saveId}/${path}`, body) : api.put(`/api/saves/${saveId}/${path}`, body)); notify(ok); reload(); refresh(); }
    catch (e) { notify((e as Error).message); }
  };
  return (
    <div>
      <div className="page-head">
        <h1>Cuerpo técnico y entrenamiento</h1>
        <p className="muted">El cuerpo técnico y el entrenamiento deciden cómo evoluciona cada jugador mes a mes y cómo llega el equipo a los partidos.</p>
      </div>
      <div className="club-grid">
        <section className="panel">
          <h2>Entrenamiento</h2>
          <h3 className="sub">Enfoque</h3>
          <div className="choice-list">
            {data.focusOptions.map(o => (
              <label key={o.key} className={'choice' + (data.training.focus === o.key ? ' on' : '')}>
                <input type="radio" name="focus" checked={data.training.focus === o.key} onChange={() => call('put', 'training', { focus: o.key }, `Enfoque del entrenamiento: ${o.label.toLowerCase()}.`)} />
                <span><strong>{o.label}</strong><small>{FOCUS_EFFECT[o.key]}</small></span>
              </label>
            ))}
          </div>
          <h3 className="sub">Intensidad</h3>
          <div className="choice-list">
            {data.intensityOptions.map(o => (
              <label key={o.key} className={'choice' + (data.training.intensity === o.key ? ' on' : '')}>
                <input type="radio" name="intensity" checked={data.training.intensity === o.key} onChange={() => call('put', 'training', { intensity: o.key }, `Intensidad: ${o.label.toLowerCase()}.`)} />
                <span><strong>{o.label}</strong><small>{INTENSITY_EFFECT[o.key]}</small></span>
              </label>
            ))}
          </div>
        </section>
        <div className="stack">
          <section className="panel">
            <h2>Tu cuerpo técnico</h2>
            <ul className="sc-list">
              {data.staff.map(s => (
                <li key={s.role}>
                  <div className="sc-who">
                    <strong>{s.roleName}: {s.member ? s.member.name : <span className="neg">vacante</span>}</strong>
                    <span className="muted">{s.member ? `Calidad ${s.member.quality}/20 (${qText(s.member.quality)}). ${money(s.member.salary)} al año. ` : 'Sin nadie en el puesto, su efecto es mínimo. '}{ROLE_EFFECT[s.role]}</span>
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
                  <div className="sc-who"><strong>{m.name}</strong><span className="muted">{m.roleName}. Calidad {m.quality}/20 ({qText(m.quality)}). Pide {money(m.salary)} al año.</span></div>
                  <button className="btn" onClick={() => call('post', 'staff/hire', { staffId: m.id }, `${m.name} se incorpora como ${m.roleName.toLowerCase()}.`)}>Contratar</button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
