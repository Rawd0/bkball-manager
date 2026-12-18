import { ClubSummaryBar } from './ClubSummary';
import { useState } from 'react';
import { api, money, shortDate, type ClubSummary } from '../api';
import { useGame } from '../App';
import { Gauge, Loading, useLoad } from './shared';

interface Fin {
  club: ClubSummary;
  board: { salaryBudget: number; payroll: number; transferBudget: number; balance: number; confidence: number };
  season: { key: string; label: string; real: number; forecast: number | null }[];
  totals: { income: number; expense: number; forecastIncome: number };
  fans: { fanBase: number; seasonTickets: number; capacity: number; arenaName: string | null; mood: number; avgAttendance: number | null };
  prices: { ticket: number; seasonTicket: number; reference: number; seasonTicketLocked: boolean; estimatedSeasonTickets: number };
  ownerSupport: number;
  sponsor: { deal: Deal | null; offers: Deal[]; value: number; kinds: Record<string, string> };
  entries: { date: string; concept: string; amount: number }[];
}

interface Deal { name: string; kind: 'fijo' | 'primas' | 'largo'; fixed: number; years: number; yearsLeft: number; bonus: { playoffs: number; final: number; title: number; cup: number } }

function DealText({ d }: { d: Deal }) {
  const b = d.bonus;
  const bonus = b.playoffs + b.final + b.title + b.cup > 0;
  return (
    <>
      <p className="big-num">{money(d.fixed)} <small className="muted">al año</small></p>
      <p className="small">{d.years} {d.years === 1 ? 'temporada' : 'temporadas'}{bonus && <>. Primas: playoffs {money(b.playoffs)}, final {money(b.final)}, título de liga {money(b.title)}, cada otro título {money(b.cup)}</>}.</p>
    </>
  );
}

export function Finances() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<Fin>(`/api/saves/${saveId}/finances`, [state.date]);
  const [ticket, setTicket] = useState<number | ''>('');
  const [st, setSt] = useState<number | ''>('');
  if (!data) return <Loading error={error} />;
  const b = data.board;
  const room = b.salaryBudget - b.payroll;
  const pct = Math.min(100, (100 * b.payroll) / Math.max(1, b.salaryBudget));
  const income = data.season.filter(r => r.real > 0 || (r.forecast ?? 0) > 0);
  const spend = data.season.filter(r => r.real < 0);
  const max = Math.max(1, ...data.season.map(r => Math.max(Math.abs(r.real), Math.abs(r.forecast ?? 0))));
  const f = data.fans;
  const sign = async (index: number) => {
    try {
      await api.post(`/api/saves/${saveId}/sponsor`, { index });
      notify('Patrocinio firmado.'); reload(); refresh();
    } catch (e) { notify((e as Error).message); }
  };
  const savePrices = async () => {
    try {
      await api.put(`/api/saves/${saveId}/prices`, { ticketPrice: ticket === '' ? undefined : ticket, seasonTicketPrice: st === '' ? undefined : st });
      notify('Precios actualizados.');
      setTicket(''); setSt(''); reload(); refresh();
    } catch (e) { notify((e as Error).message); }
  };

  return (
    <div className="management">
      <div className="page-head">
        <h1>Finanzas</h1>
        <p className="muted">Caja actual <strong className={b.balance < 0 ? 'neg' : ''}>{money(b.balance)}</strong>. La junta revisa los presupuestos en verano y en enero según lo que entra: taquilla, abonos, patrocinio y premios.</p>
      </div>
      <ClubSummaryBar items={[['Caja', money(b.balance)], ['Margen salarial', money(room)], ['Para fichajes', money(b.transferBudget)]]} />

      <div className="fin-board">
        <section className="panel">
          <h2>Masa salarial</h2>
          <div className="meter big"><div className={b.payroll > b.salaryBudget ? 'bad' : pct > 92 ? 'mid' : 'good'} style={{ width: pct + '%' }} /></div>
          <p><strong>{money(b.payroll)}</strong> de {money(b.salaryBudget)} que permite la junta. {room >= 0 ? <>Margen: <strong>{money(room)}</strong>.</> : <span className="neg">Te pasas en {money(-room)}: no podrás fichar ni renovar al alza.</span>}</p>
        </section>
        <section className="panel">
          <h2>Presupuesto de fichajes</h2>
          <p className="big-num">{money(b.transferBudget)}</p>
          <p className="muted">Para traspasos y primas de fichaje (15 % del primer sueldo de un agente libre). Con cada venta, la junta deja la mitad para fichar.</p>
        </section>
        <section className="panel">
          <h2>Afición</h2>
          <dl className="facts">
            <div><dt>Abonados</dt><dd>{f.seasonTickets.toLocaleString('es-ES')}</dd></div>
            <div><dt>Asistencia media en liga</dt><dd>{f.avgAttendance != null ? `${f.avgAttendance.toLocaleString('es-ES')} de ${f.capacity.toLocaleString('es-ES')}` : 'Aún sin partidos en casa'}</dd></div>
            <div><dt>Masa social</dt><dd>{f.fanBase.toLocaleString('es-ES')} aficionados</dd></div>
          </dl>
          <Gauge label="Ánimo de la afición" v={f.mood} hint="Sube con las victorias; con más ánimo va más gente y crece la masa social" />
        </section>
      </div>

      <section className="panel">
        <h2>Patrocinador principal</h2>
        {data.sponsor.offers.length > 0 ? (
          <>
            <p className="muted">Elige una oferta antes de que empiece la liga; si no, el club firma la de más dinero fijo. Un patrocinio genérico de vuestro club pagaría unos {money(data.sponsor.value)} al año.</p>
            <div className="sponsor-offers">
              {data.sponsor.offers.map((o, i) => (
                <div key={o.name} className="sponsor-offer">
                  <h3>{o.name}</h3>
                  <p className="muted small">{data.sponsor.kinds[o.kind]}</p>
                  <DealText d={o} />
                  <button className="btn primary" onClick={() => sign(i)}>Firmar con {o.name}</button>
                </div>
              ))}
            </div>
          </>
        ) : data.sponsor.deal ? (
          <div className="sponsor-current">
            <h3>{data.sponsor.deal.name}</h3>
            <DealText d={data.sponsor.deal} />
            <p className="muted small">Le {data.sponsor.deal.yearsLeft === 1 ? 'queda esta temporada' : `quedan ${data.sponsor.deal.yearsLeft} temporadas`}. Al acabar llegarán ofertas nuevas, según el prestigio y los resultados del club.</p>
          </div>
        ) : <p className="muted">Sin contrato de patrocinio principal: el club cobra un patrocinio genérico de {money(data.sponsor.value)} al año. En verano llegarán ofertas.</p>}
      </section>

      <div className="fin-grid">
        <section className="panel">
          <h2>Temporada {state.season}-{String((state.season + 1) % 100).padStart(2, '0')}</h2>
          <p className="muted">Lo ingresado hasta hoy frente a la previsión de la junta para toda la temporada.</p>
          <ul className="bars fin">
            {income.map(r => (
              <li key={r.key}>
                <span>{r.label}</span>
                <div>
                  {r.forecast != null && r.forecast > 0 && <s style={{ width: (100 * r.forecast) / max + '%' }} title={`Previsión: ${money(r.forecast)}`} />}
                  <i className={r.real >= 0 ? 'in' : 'out'} style={{ width: (100 * Math.abs(r.real)) / max + '%' }} />
                </div>
                <b className={r.real < 0 ? 'neg' : ''}>{money(r.real)}{r.forecast != null && r.forecast > 0 && <small> de {money(r.forecast)}</small>}</b>
              </li>
            ))}
            {spend.map(r => (
              <li key={r.key}>
                <span>{r.label}</span>
                <div><i className="out" style={{ width: (100 * Math.abs(r.real)) / max + '%' }} /></div>
                <b className="neg">{money(r.real)}</b>
              </li>
            ))}
          </ul>
          <p className="strong">Resultado de la temporada: <span className={data.totals.income + data.totals.expense < 0 ? 'neg' : ''}>{money(data.totals.income + data.totals.expense)}</span></p>
          {data.ownerSupport > 0 && <p className="muted small">La aportación de la entidad ({money(data.ownerSupport)} al año) cubre lo que no llegan a pagar los ingresos propios. Si el club gana más por su cuenta, la entidad pone menos.</p>}
        </section>

        <section className="panel">
          <h2>Precios</h2>
          <p className="muted">Precio de referencia para un club de vuestro prestigio: {data.prices.reference} € la entrada. Más caro, menos gente; más barato, más gente pero menos ingreso por persona.</p>
          <label className="field">
            <span>Entrada suelta (€), ahora {data.prices.ticket} €</span>
            <input type="number" min={5} max={150} value={ticket} placeholder={String(data.prices.ticket)} onChange={e => setTicket(e.target.value === '' ? '' : Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Abono de temporada (€), ahora {data.prices.seasonTicket} €</span>
            <input type="number" min={50} max={2000} value={st} placeholder={String(data.prices.seasonTicket)} disabled={data.prices.seasonTicketLocked}
              onChange={e => setSt(e.target.value === '' ? '' : Number(e.target.value))} />
            <small className="muted">{data.prices.seasonTicketLocked ? 'La campaña de abonos de esta temporada ya está hecha: el abono se podrá cambiar al terminar la temporada.' : `Con este precio se venderían unos ${data.prices.estimatedSeasonTickets.toLocaleString('es-ES')} abonos.`}</small>
          </label>
          <button className="btn primary" disabled={ticket === '' && st === ''} onClick={savePrices}>Guardar precios</button>

          <h2 className="sp">Movimientos</h2>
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
