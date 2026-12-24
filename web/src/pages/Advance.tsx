import './Home.css';
import { useGame } from '../App';
import { useLoad } from './shared';

export interface WeekDay {
  date: string; today: boolean; past: boolean;
  events: { kind: string; label: string; comp?: string; fixtureId?: string; home?: boolean }[];
}
export interface WeekData { date: string; days: WeekDay[] }

const DOW = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const COMP: Record<string, string> = { liga: 'Liga', copa: 'Copa', super: 'Supercopa', EL: 'Euroliga', EC: 'Eurocup', BCL: 'BCL' };

/** Una semana (lunes a domingo) con los eventos de cada día; el día actual resaltado */
export function Week({ days, compact = false }: { days: WeekDay[]; compact?: boolean }) {
  const todayIdx = days.findIndex(d => d.today);
  const week = days.slice(todayIdx >= 7 ? 7 : 0, todayIdx >= 7 ? 14 : 7);
  return (
    <ol className={'week' + (compact ? ' compact' : '')}>
      {week.map((d, i) => {
        const day = Number(d.date.slice(8, 10));
        const match = d.events.find(e => e.kind === 'match');
        return (
          <li key={d.date} className={(d.today ? 'today ' : '') + (d.past ? 'past ' : '') + (match ? 'has-match' : '')} aria-current={d.today ? 'date' : undefined}>
            <span className="wk-day"><small>{DOW[i]}</small><b>{day}</b></span>
            <ul>
              {d.events.filter(e => !compact || e.kind !== 'month').map((e, j) => (
                <li key={j} className={'wk-ev k-' + e.kind + (e.comp ? ' c-' + e.comp : '')}>
                  {e.kind === 'match' && e.comp && <span className={'chip c-' + e.comp}>{COMP[e.comp] ?? e.comp}</span>}
                  {e.kind === 'match' ? <span className="wk-m">{e.label.split(' ').map((t, k) => <i key={k}>{k > 0 && ' '}{t}</i>)}</span> : <span>{e.label}</span>}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

/** Semana actual en el buzón */
export function WeekStrip() {
  const { saveId, state } = useGame();
  const { data } = useLoad<WeekData>(`/api/saves/${saveId}/week`, [state.date]);
  if (!data) return null;
  return (
    <section className="panel week-panel">
      <div className="week-heading"><h2>Esta semana</h2><a href="#/calendario">Calendario</a></div>
      <Week days={data.days} />
    </section>
  );
}

export interface AdvanceState {
  running: boolean;
  stopping?: boolean;
  week: WeekData | null;
  message: string;
  alerts: { id: string; title: string; from?: string }[];
}

/** Panel del avance de días: calendario que se mueve, qué pasa hoy y el botón de parar */
export function AdvancePanel({ adv, onStop, onResume, onClose }: {
  adv: AdvanceState; onStop: () => void; onResume: () => void; onClose: () => void;
}) {
  const today = adv.week?.days.find(d => d.today);
  return (
    <section className="advance" role="status" aria-live="polite">
      <h2>{adv.running ? 'Avance de la semana' : adv.alerts.length ? 'El club necesita tu atención' : 'En pausa'}</h2>
      {adv.week && <Week days={adv.week.days} compact />}
      <div className="adv-foot">
        <p className="adv-now">
          {today && <b>{new Date(today.date + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</b>}
          <span>{adv.message}</span>
        </p>
        {adv.running ? (
          <button className="btn adv-stop" onClick={onStop} disabled={adv.stopping}>{adv.stopping ? 'Deteniendo…' : 'Detener'}</button>
        ) : (
          <div className="adv-actions">
            <button className="btn" onClick={onClose}>Cerrar</button>
            <button className="btn primary" onClick={onResume}>Seguir avanzando</button>
          </div>
        )}
      </div>
      {!adv.running && adv.alerts.length > 0 && (
        <ul className="adv-alerts">
          {adv.alerts.map(a => (
            <li key={a.id}><span>{a.from ?? 'Club'}</span><strong>{a.title}</strong><a href="#/buzon" onClick={() => { onClose(); window.scrollTo(0, 0); }}>Abrir en el buzón</a></li>
          ))}
        </ul>
      )}
    </section>
  );
}
