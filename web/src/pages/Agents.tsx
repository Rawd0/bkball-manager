import { shortDate } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';
import './Stories.css';

export interface AgentRow {
  id: string; name: string; agency: string; style: { label: string; text: string }; trust: number; label: string; effect: string | null; guarantee: boolean;
  clients: { id: string; name: string; years: number }[]; log: { date: string; text: string; delta: number }[];
}
/** Agentes de tus jugadores y los que ya te conocen: qué opinan de ti y por qué */
export function Agents() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<AgentRow[]>(`/api/saves/${saveId}/agents`, [state.date]);
  if (!data) return <Loading error={error} />;
  return (
    <section className="panel">
      <h2>Agentes</h2>
      <p className="muted">Cada agente lleva a varios jugadores y recuerda cómo tratas a todos. Si se fía de ti, pide algo menos, tiene más paciencia y te ofrece a sus clientes. Si le fallas, pedirá más y una garantía por escrito.</p>
      <ul className="ag-list">
        {data.map(a => (
          <li key={a.id}>
            <div>
              <h3>{a.name}</h3>
              <small>{a.agency}</small>
              <p><small><b>{a.style.label}.</b> {a.style.text}</small></p>
            </div>
            <div className="ag-trust">
              <p><b>{a.label}</b></p>
              <span className={'know-bar' + (a.trust <= 40 ? ' low' : '')} role="meter" aria-label={`Confianza de ${a.name}`} aria-valuenow={a.trust} aria-valuemin={0} aria-valuemax={100}><i style={{ width: a.trust + '%' }} /></span>
              {a.effect && <small>{a.effect}</small>}
              {a.guarantee && <small>Pide una garantía hasta que cumplas con uno de los suyos.</small>}
              {a.clients.length > 0 && <small>Lleva a {a.clients.map((c, i) => <span key={c.id}>{i > 0 && ', '}<a href={'#/jugador/' + c.id}>{c.name}</a>{c.years === 1 && ' (acaba contrato)'}</span>)}.</small>}
            </div>
            {a.log.length ? <ul className="ag-log">{a.log.slice(0, 4).map((e, i) => <li key={i} className={e.delta > 0 ? 'up' : ''}>{e.text} <small>{shortDate(e.date)}, {e.delta > 0 ? 'suma' : 'resta'} {Math.abs(e.delta)}</small></li>)}</ul> : <p className="muted small">Aún no habéis tratado.</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
