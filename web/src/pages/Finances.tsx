import { money, shortDate, type ClubSummary } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

interface Fin { club: ClubSummary; entries: { date: string; concept: string; amount: number }[]; summary: { concept: string; amount: number }[] }

export function Finances() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<Fin>(`/api/saves/${saveId}/finances`, [state.date]);
  if (!data) return <Loading error={error} />;
  const c = data.club;
  const income = data.summary.filter(s => s.amount > 0).sort((a, b) => b.amount - a.amount);
  const spend = data.summary.filter(s => s.amount < 0).sort((a, b) => a.amount - b.amount);
  const max = Math.max(1, ...data.summary.map(s => Math.abs(s.amount)));
  const total = data.summary.reduce((s, x) => s + x.amount, 0);
  return (
    <div>
      <div className="page-head">
        <h1>Finanzas</h1>
        <p className="muted">Caja actual <strong className={c.balance < 0 ? 'neg' : ''}>{money(c.balance)}</strong>. Pabellón de {c.arenaCapacity.toLocaleString('es-ES')} asientos, entrada media {c.ticketPrice} €.</p>
      </div>
      <div className="fin-grid">
        <section className="panel">
          <h2>Presupuesto salarial</h2>
          <div className="meter big"><div className={c.payroll > c.salaryBudget ? 'bad' : 'good'} style={{ width: Math.min(100, (100 * c.payroll) / c.salaryBudget) + '%' }} /></div>
          <p>{money(c.payroll)} comprometidos de {money(c.salaryBudget)}.</p>
          <h2 className="sp">Balance acumulado</h2>
          {data.summary.length === 0 && <p className="muted">Todavía no hay movimientos. Los cobros y pagos empiezan con la liga.</p>}
          <ul className="bars">
            {[...income, ...spend].map(s => (
              <li key={s.concept}>
                <span>{s.concept}</span>
                <div><i className={s.amount >= 0 ? 'in' : 'out'} style={{ width: (100 * Math.abs(s.amount)) / max + '%' }} /></div>
                <b className={s.amount < 0 ? 'neg' : ''}>{money(s.amount)}</b>
              </li>
            ))}
          </ul>
          {data.summary.length > 0 && <p className="strong">Resultado: <span className={total < 0 ? 'neg' : ''}>{money(total)}</span></p>}
        </section>
        <section className="panel">
          <h2>Movimientos</h2>
          <div className="scroll tall">
            <table className="grid">
              <tbody>
                {data.entries.map((e, i) => (
                  <tr key={i}><td className="l muted">{shortDate(e.date)}</td><td className="l">{e.concept}</td><td className={'r ' + (e.amount < 0 ? 'neg' : '')}>{money(e.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
