import './Finances.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, money, shortDate, type ClubSummary, seasonText } from '../api';
import { useGame } from '../App';
import { ClubSummaryBar } from './ClubSummary';
import { CashChart, MonthBars, PriceCurve, atPrice, monthLabel, type MonthPoint, type PricePoint } from './FinanceCharts';
import { Gauge, Loading, useLoad, useSort } from './shared';

interface Deal { name: string; kind: 'fijo' | 'primas' | 'largo'; fixed: number; years: number; yearsLeft: number; bonus: { playoffs: number; final: number; title: number; cup: number } }
interface Curve { points: PricePoint[]; games: number; left: number; sample: string[] }
type KindKey = 'normal' | 'grande' | 'europa' | 'playoff';
interface Kind { key: KindKey; label: string; price: number; reference: number; custom: boolean; curve: Curve | null }
interface Partner {
  slot: string; label: string; text: string; value: number;
  deal: { name: string; amount: number; years: number; yearsLeft: number } | null;
  offer: { id: string; name: string; amount: number; years: number; expires: string; pushed?: boolean; renewal?: boolean } | null;
}
interface Contract { id: string; name: string; pos: string; age: number; license: string; rating: number; salary: number; share: number; years: number; option: string | null; fair: number; loan: boolean; away?: boolean; until: string | null }
interface Soon { date: string; text: string; amount: number; home?: { opp: string; kind: string; price: number; people: number; capacity: number } }
interface LeagueRow { id: string; name: string; short: string; color: string; own: number; support: number; payroll: number; ratio: number; seasonTickets: number; attendance: number | null; capacity: number; ticket: number; balance: number }
interface Fin {
  club: ClubSummary;
  board: { salaryBudget: number; payroll: number; transferBudget: number; balance: number; confidence: number };
  blocked: string | null; crisis: { since: string; months: number } | null;
  health: { grade: string; label: string; score: number; ratio: number; debt: number; notes: { good: boolean; text: string }[] };
  months: (MonthPoint & { items: Record<string, number> })[];
  forecast: { points: MonthPoint[]; end: number; low: MonthPoint | null }; soon: Soon[];
  season: { key: string; label: string; real: number; forecast: number | null }[];
  labels: Record<string, string>;
  totals: { income: number; expense: number; forecastIncome: number };
  closed: { season: number; clubName: string; income: number; expense: number; balance: number; payroll: number; place: number | null; attendance: number | null }[];
  commitments: { season: number; amount: number; players: number; signed: number; optional: number; options: number }[]; staffCost: number; contracts: Contract[];
  payables: { concept: string; amount: number; due: string }[];
  fans: { fanBase: number; seasonTickets: number; capacity: number; arenaName: string | null; mood: number; avgAttendance: number | null };
  prices: { reference: number; kinds: Kind[]; seasonTicket: { price: number; reference: number; locked: boolean; estimate: number; curve: PricePoint[] } };
  campaigns: { key: string; label: string; text: string; cost: number; why: string | null; active: string | null }[];
  sponsor: { deal: Deal | null; offers: Deal[]; value: number; kinds: Record<string, string> }; partners: Partner[];
  ownerSupport: number;
  bank: { limit: number; rate: number; debt: number; why: string | null; months: number[]; sample: { months: number; per100: number }[]; loans: { id: string; amount: number; rate: number; months: number; monthly: number; left: number; start: string }[] };
  ask: { label: string; chance: number; reasons: { good: boolean; text: string }[]; wait: number; amounts: Record<'salarios' | 'fichajes' | 'caja', number>; canCash: boolean };
  shift: { left: number; toTransfers: number; toWages: number };
  bonus: { amount: number; text: string } | null;
  league: LeagueRow[];
  entries: { date: string; concept: string; amount: number }[];
}
interface Acts { d: Fin; post: (url: string, body?: unknown) => Promise<void>; put: (body: unknown) => Promise<void> }

const TABS = [['resumen', 'Resumen'], ['cuentas', 'Cuentas'], ['sueldos', 'Sueldos'], ['entradas', 'Entradas y afición'], ['patrocinio', 'Patrocinio'], ['banco', 'Banco y junta'], ['liga', 'La liga']] as const;
type Tab = (typeof TABS)[number][0];
const fromHash = (): Tab | null => {
  const t = new URLSearchParams(location.hash.split('?')[1] ?? '').get('ver');
  return TABS.some(([k]) => k === (t === 'precios' ? 'entradas' : t)) ? ((t === 'precios' ? 'entradas' : t) as Tab) : null;
};
const n = (v: number) => v.toLocaleString('es-ES');
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${money(Math.abs(v))}`;

export function Finances() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error } = useLoad<Fin>(`/api/saves/${saveId}/finances`, [state.date]);
  // Las acciones devuelven la vista al día: se usa esa hasta la siguiente carga
  const [fresh, setFresh] = useState<Fin | null>(null);
  useEffect(() => setFresh(null), [data]);
  const [tab, setTab] = useState<Tab>(() => fromHash() ?? 'resumen');
  useEffect(() => {
    const on = () => { const t = fromHash(); if (t) setTab(t); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const d = fresh ?? data;
  if (!d) return <Loading error={error} />;
  const acts: Acts = {
    d,
    post: async (url, body) => {
      try { const r = await api.post<{ message?: string; view?: Fin }>(`/api/saves/${saveId}/${url}`, body ?? {}); if (r.message) notify(r.message); if (r.view) setFresh(r.view); refresh(); }
      catch (e) { notify((e as Error).message); }
    },
    put: async body => {
      try { setFresh(await api.put<Fin>(`/api/saves/${saveId}/prices`, body)); refresh(); }
      catch (e) { notify((e as Error).message); }
    },
  };
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', `#/finanzas?ver=${t}`); };
  const pending = d.sponsor.offers.length > 0 || d.partners.some(p => p.offer);
  return (
    <div className="management finance">
      <div className="page-head"><h1>Finanzas</h1></div>
      <ClubSummaryBar items={[['Caja', money(d.board.balance)], ['Previsión 30 de junio', money(d.forecast.end)], ['Margen salarial', money(d.board.salaryBudget - d.board.payroll)], ['Para fichajes', money(d.board.transferBudget)]]} />
      {d.blocked && <p className="fin-alert" role="status">{d.blocked}</p>}
      <div className="tabs fin-tabs" role="group" aria-label="Apartado">
        {TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>{l}{k === 'patrocinio' && pending && <b className="fin-badge" aria-label="Hay ofertas">!</b>}</button>)}
      </div>
      {tab === 'resumen' && <Overview {...acts} go={go} />}
      {tab === 'cuentas' && <Accounts {...acts} />}
      {tab === 'sueldos' && <Wages {...acts} />}
      {tab === 'entradas' && <Tickets {...acts} />}
      {tab === 'patrocinio' && <Sponsors {...acts} />}
      {tab === 'banco' && <Bank {...acts} />}
      {tab === 'liga' && <League {...acts} />}
    </div>
  );
}

// ---------- Resumen ----------
function WageMeter({ d }: { d: Fin }) {
  const b = d.board, room = b.salaryBudget - b.payroll, pct = Math.min(100, (100 * b.payroll) / Math.max(1, b.salaryBudget));
  return (
    <>
      <div className="meter big" role="meter" aria-label="Masa salarial usada" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><div className={b.payroll > b.salaryBudget ? 'bad' : pct > 97 ? 'mid' : 'good'} style={{ width: pct + '%' }} /></div>
      <p><strong>{money(b.payroll)}</strong> de {money(b.salaryBudget)} que permite la junta. {room >= 0 ? <>Quedan <strong>{money(room)}</strong>.</> : <span className="neg">Te pasas en {money(-room)}: no podrás fichar ni renovar al alza.</span>}</p>
    </>
  );
}

function Overview({ d, go }: Acts & { go: (t: Tab) => void }) {
  const result = d.totals.income + d.totals.expense;
  const todo: { text: ReactNode; tab: Tab; label: string }[] = [];
  if (d.crisis) todo.push({ text: <>La caja lleva {d.crisis.months} {d.crisis.months === 1 ? 'mes' : 'meses'} en números rojos.</>, tab: 'banco', label: 'Buscar dinero' });
  if (d.sponsor.offers.length) todo.push({ text: <>Hay {d.sponsor.offers.length} ofertas de patrocinio principal.</>, tab: 'patrocinio', label: 'Elegir' });
  for (const p of d.partners) if (p.offer) todo.push({ text: <>{p.offer.name} ofrece {money(p.offer.amount)} al año ({p.label.toLowerCase()}).</>, tab: 'patrocinio', label: 'Responder' });
  if (!d.prices.seasonTicket.locked) todo.push({ text: <>La campaña de abonos se cierra el 1 de septiembre. Precio: {d.prices.seasonTicket.price} €.</>, tab: 'entradas', label: 'Revisar' });
  for (const p of d.payables.slice(0, 2)) todo.push({ text: <>El {shortDate(p.due)} se pagan {money(p.amount)}: {p.concept.toLowerCase()}.</>, tab: 'banco', label: 'Ver' });
  return (
    <>
      <div className="fin-top">
        <section className="panel">
          <h2>La caja, mes a mes</h2>
          <CashChart past={d.months} next={d.forecast.points} />
          <p className="muted small">La previsión cuenta los sueldos, los patrocinios, la taquilla de los partidos que faltan, las obras y los plazos pendientes. No incluye playoffs ni premios{d.forecast.low && d.forecast.low.end < d.board.balance * 0.6 ? `. El punto más bajo llega en ${monthLabel(d.forecast.low.ym, true).toLowerCase()}: ${money(d.forecast.low.end)}` : ''}.</p>
        </section>
        <section className={'panel fin-health g-' + d.health.grade}>
          <h2>Salud económica</h2>
          <p className="fin-grade"><b>{d.health.grade}</b><span>{d.health.label}</span></p>
          <ul>{d.health.notes.map(x => <li key={x.text} className={x.good ? 'up' : 'down'}>{x.text}</li>)}</ul>
        </section>
      </div>
      <div className="fin-board">
        <section className="panel"><h2>Masa salarial</h2><WageMeter d={d} /><button className="link" onClick={() => go('sueldos')}>Ver los contratos</button></section>
        <section className="panel">
          <h2>Presupuesto de fichajes</h2>
          <p className="big-num">{money(d.board.transferBudget)}</p>
          <p className="muted small">Para traspasos y primas de fichaje. De cada venta, la junta deja la mitad para fichar.</p>
          <button className="link" onClick={() => go('banco')}>Pedir más o moverlo a sueldos</button>
        </section>
        <section className="panel">
          <h2>Resultado de la temporada</h2>
          <p className={'big-num' + (result < 0 ? ' neg' : '')}>{signed(result)}</p>
          <p className="muted small">Han entrado {money(d.totals.income)} y han salido {money(Math.abs(d.totals.expense))}.</p>
          <button className="link" onClick={() => go('cuentas')}>Ver las cuentas</button>
        </section>
      </div>
      <div className="fin-grid">
        <section className="panel">
          <h2>Pendiente</h2>
          {todo.length === 0 ? <p className="muted">Nada que decidir ahora mismo.</p> : <ul className="fin-todo">{todo.map((t, i) => <li key={i}><span>{t.text}</span><button className="btn" onClick={() => go(t.tab)}>{t.label}</button></li>)}</ul>}
          {d.soon.length > 0 && <><h3 className="sp">Lo próximo</h3><Entries list={d.soon.slice(0, 7).map(s => ({ date: s.date, concept: s.text, amount: s.amount }))} /></>}
        </section>
        <section className="panel">
          <h2>Últimos movimientos</h2>
          <Entries list={d.entries.slice(0, 9)} />
        </section>
      </div>
    </>
  );
}

function Entries({ list }: { list: Fin['entries'] }) {
  if (!list.length) return <p className="muted">Aún no hay movimientos.</p>;
  return (
    <table className="grid fin-entries"><tbody>
      {list.map((e, i) => <tr key={i}><td className="l muted">{shortDate(e.date)}</td><td className="l">{e.concept}</td><td className={'r ' + (e.amount < 0 ? 'neg' : '')}>{money(e.amount)}</td></tr>)}
    </tbody></table>
  );
}

// ---------- Cuentas ----------
function Accounts({ d }: Acts) {
  const [q, setQ] = useState('');
  const [side, setSide] = useState<'todo' | 'in' | 'out'>('todo');
  const income = d.season.filter(r => r.real > 0 || (r.forecast ?? 0) > 0), spend = d.season.filter(r => r.real < 0 && !((r.forecast ?? 0) > 0));
  const max = Math.max(1, ...d.season.map(r => Math.max(Math.abs(r.real), Math.abs(r.forecast ?? 0))));
  const cats = Object.keys(d.labels).filter(k => d.months.some(m => m.items[k]));
  const words = q.trim().toLowerCase();
  const list = d.entries.filter(e => (side === 'todo' || (side === 'in' ? e.amount > 0 : e.amount < 0)) && (!words || e.concept.toLowerCase().includes(words)));
  const result = d.totals.income + d.totals.expense;
  return (
    <>
      <section className="panel">
        <h2>Ingresos y gastos por mes</h2>
        <MonthBars past={d.months} next={d.forecast.points} />
        <details className="fin-table">
          <summary>Ver en tabla</summary>
          <div className="scroll">
            <table className="grid">
              <thead><tr><th className="l">Concepto</th>{d.months.map(m => <th key={m.ym} className="r">{monthLabel(m.ym)}</th>)}</tr></thead>
              <tbody>
                {cats.map(k => <tr key={k}><td className="l">{d.labels[k]}</td>{d.months.map(m => <td key={m.ym} className={'r ' + ((m.items[k] ?? 0) < 0 ? 'neg' : '')}>{m.items[k] ? money(m.items[k]) : '—'}</td>)}</tr>)}
                <tr className="starter"><td className="l">Resultado</td>{d.months.map(m => <td key={m.ym} className={'r ' + (m.income + m.expense < 0 ? 'neg' : '')}>{money(m.income + m.expense)}</td>)}</tr>
                <tr><td className="l">En caja al cierre</td>{d.months.map(m => <td key={m.ym} className="r">{money(m.end)}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <div className="fin-grid">
        <section className="panel">
          <h2>De dónde viene y a dónde va</h2>
          <p className="muted small">Lo de esta temporada. El marco discontinuo es lo que la junta espera ingresar en todo el año.</p>
          <ul className="bars fin">
            {income.map(r => (
              <li key={r.key}><span>{r.label}</span>
                <div>{r.forecast != null && r.forecast > 0 && <s style={{ width: (100 * r.forecast) / max + '%' }} title={`Previsión: ${money(r.forecast)}`} />}<i className={r.real >= 0 ? 'in' : 'out'} style={{ width: (100 * Math.abs(r.real)) / max + '%' }} /></div>
                <b className={r.real < 0 ? 'neg' : ''}>{money(r.real)}{r.forecast != null && r.forecast > 0 && <small> de {money(r.forecast)}</small>}</b></li>
            ))}
            {spend.map(r => <li key={r.key}><span>{r.label}</span><div><i className="out" style={{ width: (100 * Math.abs(r.real)) / max + '%' }} /></div><b className="neg">{money(r.real)}</b></li>)}
          </ul>
          <p className="strong">Resultado hasta hoy: <span className={result < 0 ? 'neg' : ''}>{signed(result)}</span></p>
          {d.ownerSupport > 0 && <p className="muted small">La entidad pone {money(d.ownerSupport)} al año para llegar al gasto que quiere el club. Si generas más por tu cuenta, la mitad de la mejora se queda en la plantilla.</p>}
        </section>
        <section className="panel">
          <div className="row-between"><h2>Movimientos</h2>
            <div className="tabs" role="group" aria-label="Tipo">{([['todo', 'Todos'], ['in', 'Ingresos'], ['out', 'Gastos']] as const).map(([k, l]) => <button key={k} aria-pressed={side === k} className={side === k ? 'on' : ''} onClick={() => setSide(k)}>{l}</button>)}</div>
          </div>
          <input className="fin-search" type="search" placeholder="Filtrar por concepto" aria-label="Filtrar movimientos" value={q} onChange={e => setQ(e.target.value)} />
          <div className="scroll tall"><Entries list={list} /></div>
        </section>
      </div>
      <section className="panel">
        <h2>Temporadas anteriores</h2>
        {d.closed.length === 0 ? <p className="muted">Al terminar la temporada se guardará aquí su cierre.</p> : (
          <div className="scroll"><table className="grid">
            <thead><tr><th className="l">Temporada</th><th className="r">Puesto</th><th className="r">Ingresos</th><th className="r">Gastos</th><th className="r">Resultado</th><th className="r">Masa salarial</th><th className="r">Asistencia</th><th className="r">Caja al cierre</th></tr></thead>
            <tbody>{d.closed.map(s => (
              <tr key={s.season}><td className="l">{seasonText(s.season)}</td><td className="r">{s.place ? `${s.place}.º` : '—'}</td><td className="r">{money(s.income)}</td><td className="r">{money(Math.abs(s.expense))}</td>
                <td className={'r ' + (s.income + s.expense < 0 ? 'neg' : 'pos-n')}>{signed(s.income + s.expense)}</td><td className="r">{money(s.payroll)}</td><td className="r">{s.attendance ? n(s.attendance) : '—'}</td><td className="r">{money(s.balance)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

// ---------- Sueldos ----------
function Wages({ d }: Acts) {
  const s = useSort(d.contracts);
  const max = Math.max(d.board.salaryBudget, ...d.commitments.map(c => c.amount + c.optional));
  const top = Math.max(1, ...d.contracts.map(c => c.salary));
  return (
    <>
      <div className="fin-grid">
        <section className="panel">
          <h2>Masa salarial</h2>
          <WageMeter d={d} />
          <dl className="facts">
            <div><dt>Sobre los ingresos previstos</dt><dd>{Math.round(d.health.ratio * 100)} %</dd></div>
            <div><dt>Cuerpo técnico y ojeadores</dt><dd>{money(d.staffCost)} al año</dd></div>
            <div><dt>Coste de cada mes</dt><dd>{money((d.board.payroll + d.staffCost) / 12)}</dd></div>
          </dl>
        </section>
        <section className="panel">
          <h2>Sueldos ya comprometidos</h2>
          <ul className="fin-commit">
            {d.commitments.map(c => (
              <li key={c.season}><span>{seasonText(c.season)}</span>
                <div title={`${c.players} jugadores con contrato`}><i style={{ width: (100 * c.amount) / max + '%' }} />{c.optional > 0 && <u style={{ width: (100 * c.optional) / max + '%' }} />}</div>
                <b>{money(c.amount)}<small>{c.players} {c.players === 1 ? 'jugador' : 'jugadores'}{c.signed > 0 ? ` (${c.signed} ya ${c.signed === 1 ? 'fichado' : 'fichados'})` : ''}{c.options > 0 ? `, y ${money(c.optional)} en opciones` : ''}</small></b></li>
            ))}
          </ul>
          <p className="muted small">Con el límite de este año ({money(d.board.salaryBudget)}), para la temporada que viene quedarían libres {money(Math.max(0, d.board.salaryBudget - (d.commitments[1]?.amount ?? 0)))}.</p>
        </section>
      </div>
      <section className="panel">
        <h2>Contratos</h2>
        <p className="muted small">Lo normal es lo que un club de vuestro tamaño pagaría hoy por un jugador así. Quien cobra mucho más es difícil de traspasar; quien cobra mucho menos querrá mejorar su contrato.</p>
        <div className="scroll"><table className="grid">
          <thead><tr>{s.th('Jugador', 'name', r => r.name, 'l')}{s.th('Pos.', 'pos', r => r.pos, 'c')}{s.th('Edad', 'age', r => r.age)}{s.th('Media', 'rating', r => r.rating)}{s.th('Sueldo', 'salary', r => r.salary)}<th className="l fin-barcol">Parte del total</th>{s.th('Lo normal', 'fair', r => r.fair)}{s.th('Diferencia', 'diff', r => r.salary - r.fair)}{s.th('Termina', 'years', r => r.years)}</tr></thead>
          <tbody>{s.rows.map(c => {
            const diff = c.salary - c.fair, off = Math.abs(diff) > c.fair * 0.25 && Math.abs(diff) >= 50_000;
            return (
              <tr key={c.id}><td className="l"><a href={'#/jugador/' + c.id}>{c.name}</a>{c.loan ? <small className="muted"> cedido, tu parte</small> : c.away && <small className="muted"> en otro club, tu parte</small>}</td><td className="c">{c.pos}</td><td className="r">{c.age}</td><td className="r">{c.rating}</td><td className="r"><strong>{money(c.salary)}</strong></td>
                <td className="l fin-barcol"><span className="fin-share"><i style={{ width: (100 * c.salary) / top + '%' }} /></span>{c.share.toLocaleString('es-ES')} %</td>
                <td className="r">{money(c.fair)}</td><td className={'r ' + (off ? (diff > 0 ? 'neg' : 'pos-n') : 'muted')}>{signed(diff)}</td>
                <td className="r">{c.until ? shortDate(c.until) : `jun ${d.commitments[0].season + c.years}`}{c.option && <small className="muted"> +1</small>}</td></tr>
            );
          })}</tbody>
        </table></div>
      </section>
    </>
  );
}

// ---------- Entradas y afición ----------
function PriceCard({ title, note, points, price, reference, min, max, step, locked, text, onSave, onReset, unit }: {
  title: string; note: string; points: PricePoint[]; price: number; reference: number; min: number; max: number; step: number; locked?: string; text: (p: PricePoint) => ReactNode; onSave: (v: number) => void; onReset?: () => void; unit: string;
}) {
  const [v, setV] = useState(price);
  const timer = useRef(0);
  useEffect(() => { setV(price); }, [price]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Se guarda solo, medio segundo después del último cambio
  const change = (x: number) => { setV(x); window.clearTimeout(timer.current); if (x >= min && x <= max) timer.current = window.setTimeout(() => onSave(x), 500); };
  const est = atPrice(points, v), ref = atPrice(points, reference), dr = est.revenue - ref.revenue, dp = est.people - ref.people;
  const x = v / Math.max(1, reference);
  return (
    <section className="panel fin-price">
      <div className="row-between"><h3>{title}</h3><label className="fin-num"><input type="number" min={min} max={max} step={step} value={v} disabled={!!locked} aria-label={`Precio: ${title}`} onChange={e => change(Number(e.target.value))} /> €</label></div>
      <p className="muted small">{note}</p>
      <PriceCurve points={points} price={v} reference={reference} label={title} />
      <input type="range" min={points[0].price} max={points.at(-1)!.price} step={step} value={v} disabled={!!locked} aria-label={`Precio: ${title}`} onChange={e => change(Number(e.target.value))} />
      <p>{text(est)}</p>
      <p className="muted small">{v === reference ? 'Es el precio habitual en un club como el vuestro.' : `${dr >= 0 ? '+' : '−'}${money(Math.abs(dr))} ${unit} y ${dp >= 0 ? '+' : '−'}${n(Math.abs(dp))} personas respecto al habitual.`}
        {x >= 1.25 ? ' Tan caro, la afición protestará.' : x <= 0.8 ? ' La afición lo agradecerá.' : ''}</p>
      {locked ? <p className="small"><strong>{locked}</strong></p> : onReset && v !== reference && <button className="link" onClick={onReset}>Volver al habitual ({reference} €)</button>}
    </section>
  );
}

function Tickets({ d, put, post }: Acts) {
  const f = d.fans, st = d.prices.seasonTicket;
  return (
    <>
      <div className="fin-grid">
        <section className="panel">
          <h2>La afición</h2>
          <Gauge label="Ánimo" v={f.mood} hint="Sube con las victorias y con precios razonables. Con más ánimo va más gente y crece la masa social" />
          <dl className="facts">
            <div><dt>Abonados</dt><dd>{n(f.seasonTickets)}</dd></div>
            <div><dt>Asistencia media en liga</dt><dd>{f.avgAttendance != null ? `${n(f.avgAttendance)} de ${n(f.capacity)} (${Math.round((100 * f.avgAttendance) / f.capacity)} %)` : 'Aún sin partidos en casa'}</dd></div>
            <div><dt>Masa social</dt><dd>{n(f.fanBase)} aficionados</dd></div>
          </dl>
          <p className="muted small">Un pabellón lleno empuja: el factor cancha crece con el público y con su ánimo.</p>
          {d.soon.some(s => s.home) && (
            <><h3 className="sp">Próximos partidos en casa</h3>
              <table className="grid fin-soon"><tbody>{d.soon.filter(s => s.home).slice(0, 5).map(s => (
                <tr key={s.date + s.text}><td className="l muted">{shortDate(s.date)}</td><td className="l">{s.home!.opp}</td><td className="r">{s.home!.price} €</td><td className="r">{n(s.home!.people)} <small className="muted">{Math.round((100 * s.home!.people) / s.home!.capacity)} %</small></td><td className="r">{money(s.amount)}</td></tr>
              ))}</tbody></table></>
          )}
        </section>
        <section className="panel">
          <h2>Campañas</h2>
          <ul className="fin-camp">
            {d.campaigns.map(c => (
              <li key={c.key} className={c.active ? 'on' : ''}><div><strong>{c.label}</strong>{c.cost > 0 && <em>{money(c.cost)}</em>}<small>{c.text}</small></div>
                {c.active ? <span className="fin-on">Hasta el {shortDate(c.active)}</span> : <button className="btn" disabled={!!c.why} title={c.why ?? undefined} onClick={() => post('finances/campaign', { key: c.key })}>Lanzar</button>}
                {!c.active && c.why && <small className="fin-why">{c.why}</small>}</li>
            ))}
          </ul>
        </section>
      </div>
      <h2 className="fin-h">Precios</h2>
      <p className="muted">Los cambios se guardan solos. La curva enseña lo que ingresaría cada precio: muy barato llena pero deja poco, muy caro vacía el pabellón.</p>
      <div className="fin-prices">
        <PriceCard title="Abono de temporada" note="Los 17 partidos de liga en casa." points={st.curve} price={st.price} reference={st.reference} min={50} max={Math.round(st.reference * 2 / 5) * 5} step={5} unit="de ingresos"
          locked={st.locked ? 'La campaña de este año ya está cerrada. Podrás cambiarlo el verano que viene.' : undefined}
          text={p => <>A {p.price} €, unos <strong>{n(p.people)} abonados</strong> y <strong>{money(p.revenue)}</strong>.</>} onSave={v => put({ seasonTicketPrice: v })} onReset={() => put({ seasonTicketPrice: st.reference })} />
        {d.prices.kinds.filter(k => k.curve).map(k => (
          <PriceCard key={k.key} title={k.label} points={k.curve!.points} price={k.price} reference={k.reference} min={5} max={Math.round(k.reference * 2.4)} step={1} unit="por partido"
            note={k.key === 'playoff' ? 'Si llegáis. Los abonados tienen descuento.' : `${k.curve!.games} esta temporada${k.curve!.left ? `, quedan ${k.curve!.left}` : ''}: ${k.curve!.sample.join(', ')}${k.curve!.games > k.curve!.sample.length ? '…' : '.'}${k.key === 'europa' ? ' Los abonados tienen descuento.' : ''}`}
            text={p => <>A {p.price} €, unas <strong>{n(p.people)} personas</strong> y <strong>{money(p.revenue)}</strong> de taquilla.</>}
            onSave={v => put(k.key === 'normal' ? { ticketPrice: v } : { [k.key]: v })} onReset={() => put(k.key === 'normal' ? { ticketPrice: k.reference } : { [k.key]: null })} />
        ))}
      </div>
    </>
  );
}

// ---------- Patrocinio ----------
function DealText({ d }: { d: Deal }) {
  const b = d.bonus, bonus = b.playoffs + b.final + b.title + b.cup > 0;
  return (
    <>
      <p className="big-num">{money(d.fixed)} <small className="muted">al año</small></p>
      <p className="small">{d.years} {d.years === 1 ? 'temporada' : 'temporadas'}{bonus && <>. Primas: playoffs {money(b.playoffs)}, final {money(b.final)}, título de liga {money(b.title)}, cada otro título {money(b.cup)}</>}.</p>
    </>
  );
}

function Sponsors({ d, post }: Acts) {
  const total = (d.sponsor.deal?.fixed ?? d.sponsor.value) + d.partners.reduce((s, p) => s + (p.deal?.amount ?? 0), 0);
  return (
    <>
      <section className="panel">
        <div className="row-between"><h2>Patrocinador principal</h2><span className="muted">Todo el patrocinio: <strong>{money(total)}</strong> al año</span></div>
        {d.sponsor.offers.length > 0 ? (
          <>
            <p className="muted">Elige una oferta antes de que empiece la liga; si no, el club firma la de más dinero fijo. El frontal de vuestra camiseta vale unos {money(d.sponsor.value)} al año.</p>
            <div className="sponsor-offers">
              {d.sponsor.offers.map((o, i) => (
                <div key={o.name} className="sponsor-offer"><h3>{o.name}</h3><p className="muted small">{d.sponsor.kinds[o.kind]}</p><DealText d={o} />
                  <button className="btn primary" onClick={() => post('sponsor', { index: i })}>Firmar con {o.name}</button></div>
              ))}
            </div>
          </>
        ) : d.sponsor.deal ? (
          <div className="sponsor-current"><h3>{d.sponsor.deal.name}</h3><DealText d={d.sponsor.deal} />
            <p className="muted small">Le {d.sponsor.deal.yearsLeft === 1 ? 'queda esta temporada' : `quedan ${d.sponsor.deal.yearsLeft} temporadas`}. Al acabar llegarán ofertas nuevas, según el prestigio y los resultados del club.</p></div>
        ) : <p className="muted">Sin contrato de patrocinio principal: el club cobra {money(d.sponsor.value)} al año de anunciantes varios. En verano llegarán ofertas.</p>}
      </section>
      <h2 className="fin-h">Patrocinadores secundarios</h2>
      <p className="muted">Las ofertas llegan al buzón durante todo el año, sobre todo en verano. Valen más con la afición ilusionada, en Europa y con una buena área comercial (<a href="#/instalaciones">Instalaciones</a>).</p>
      <div className="fin-slots">
        {d.partners.map(p => (
          <section key={p.slot} className={'panel fin-slot' + (p.offer ? ' offer' : p.deal ? ' taken' : '')}>
            <h3>{p.label}</h3>
            {p.deal ? <><p className="fin-brand">{p.deal.name}</p><p><strong>{money(p.deal.amount)}</strong> al año. {p.deal.yearsLeft === 1 ? 'Termina este verano.' : `Le quedan ${p.deal.yearsLeft} temporadas.`}</p></>
              : p.offer ? (
                <>
                  <p className="fin-brand">{p.offer.name}{p.offer.renewal && <small> quiere seguir</small>}</p>
                  <p><strong>{money(p.offer.amount)}</strong> al año, {p.offer.years} {p.offer.years === 1 ? 'temporada' : 'temporadas'}. Contesta antes del {shortDate(p.offer.expires)}.</p>
                  <div className="fin-acts"><button className="btn primary" onClick={() => post(`partners/${p.offer!.id}`, { action: 'firmar' })}>Firmar</button>
                    <button className="btn" disabled={p.offer.pushed} onClick={() => post(`partners/${p.offer!.id}`, { action: 'subir' })}>Pedir un 12 % más</button>
                    <button className="btn" onClick={() => post(`partners/${p.offer!.id}`, { action: 'rechazar' })}>Rechazar</button></div>
                </>
              ) : <p className="fin-brand free">Libre</p>}
            <p className="muted small">{p.text} Vale unos {money(p.value)} al año.</p>
          </section>
        ))}
      </div>
    </>
  );
}

// ---------- Banco y junta ----------
function Bank({ d, post }: Acts) {
  const [amount, setAmount] = useState(() => Math.min(d.bank.limit, 500_000));
  const [months, setMonths] = useState(24);
  const [to, setTo] = useState<'fichajes' | 'salarios'>('fichajes');
  const cap = to === 'fichajes' ? d.shift.toTransfers : d.shift.toWages;
  const [move, setMove] = useState(0);
  const per = d.bank.sample.find(s => s.months === months)?.per100 ?? 0;
  const ask = (k: 'salarios' | 'fichajes' | 'caja', label: string, text: string, off = false) => (
    <li><div><strong>{label}</strong><small>{text}</small></div><button className="btn" disabled={d.ask.wait > 0 || off} onClick={() => post('finances/ask', { kind: k })}>Pedir {money(d.ask.amounts[k])}</button></li>
  );
  return (
    <div className="fin-grid">
      <section className="panel">
        <h2>Pedir a la junta</h2>
        <p><strong>{d.ask.label}</strong>{d.ask.wait > 0 ? `. Ya les has pedido dinero: podrás volver en ${d.ask.wait} días.` : `: un ${d.ask.chance} % de opciones.`}</p>
        <ul className="fin-reasons">{d.ask.reasons.map(r => <li key={r.text} className={r.good ? 'up' : 'down'}>{r.text}</li>)}</ul>
        <ul className="fin-camp">
          {ask('salarios', 'Más masa salarial', 'Sube el límite de sueldos de esta temporada.')}
          {ask('fichajes', 'Más para fichar', 'Sube el presupuesto de traspasos y primas.')}
          {ask('caja', 'Dinero en la caja', d.ask.canCash ? 'La entidad pone dinero para llegar a fin de mes.' : 'Solo lo ponen si la caja está casi vacía.', !d.ask.canCash)}
        </ul>
        <p className="muted small">Si aceptan, esperarán resultados a cambio.</p>
      </section>
      <section className="panel">
        <h2>Mover presupuesto</h2>
        <div className="tabs" role="group" aria-label="Sentido"><button aria-pressed={to === 'fichajes'} className={to === 'fichajes' ? 'on' : ''} onClick={() => { setTo('fichajes'); setMove(0); }}>De sueldos a fichajes</button><button aria-pressed={to === 'salarios'} className={to === 'salarios' ? 'on' : ''} onClick={() => { setTo('salarios'); setMove(0); }}>De fichajes a sueldos</button></div>
        {cap < 5000 ? <p className="muted">{to === 'fichajes' ? 'No queda margen en la masa salarial.' : 'No hay presupuesto de fichajes.'}</p> : (
          <>
            <label className="field"><span>Cantidad: <strong>{money(move)}</strong> de {money(cap)}</span><input type="range" min={0} max={cap} step={5000} value={Math.min(move, cap)} onChange={e => setMove(Number(e.target.value))} /></label>
            <p className="muted small">{to === 'fichajes' ? (d.shift.left < 0.99 ? `Solo queda por pagar el ${Math.round(d.shift.left * 100)} % de la temporada: para fichajes irían ${money(move * d.shift.left)}.` : 'Pasa entero al presupuesto de fichajes.') : 'Sube el límite anual de sueldos en esa cantidad.'}</p>
            <button className="btn primary" disabled={move < 5000} onClick={() => { post('finances/shift', { to, amount: move }); setMove(0); }}>Mover {money(move)}</button>
          </>
        )}
      </section>
      <section className="panel">
        <h2>Préstamos</h2>
        {d.bank.loans.length > 0 && (
          <ul className="fin-camp">
            {d.bank.loans.map(l => <li key={l.id}><div><strong>Quedan {money(l.left)} de {money(l.amount)}</strong><small>{money(l.monthly)} al mes, al {(l.rate * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %. Firmado el {shortDate(l.start)} a {l.months} meses.</small></div>
              <button className="btn" onClick={() => { if (confirm(`¿Cancelar el préstamo? Se pagan ${money(l.left * 1.01)} de una vez.`)) post(`finances/loan/${l.id}/repay`); }}>Cancelar</button></li>)}
          </ul>
        )}
        {d.bank.why ? <p className="muted">{d.bank.why}</p> : (
          <>
            <p className="muted small">El banco presta hasta {money(d.bank.limit)} al {(d.bank.rate * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %. El dinero va a la caja: sirve para obras o para tapar un bache, no sube los presupuestos.</p>
            <label className="field"><span>Cantidad: <strong>{money(amount)}</strong></span><input type="range" min={100_000} max={d.bank.limit} step={50_000} value={Math.min(amount, d.bank.limit)} onChange={e => setAmount(Number(e.target.value))} /></label>
            <div className="tabs" role="group" aria-label="Plazo">{d.bank.months.map(m => <button key={m} aria-pressed={months === m} className={months === m ? 'on' : ''} onClick={() => setMonths(m)}>{m} meses</button>)}</div>
            <p className="fin-quote">Cuota: <strong>{money((amount / 100_000) * per)}</strong> al mes. En total se devuelven {money((amount / 100_000) * per * months)}.</p>
            <button className="btn primary" onClick={() => { if (confirm(`¿Pedir ${money(amount)} a ${months} meses?`)) post('finances/loan', { amount, months }); }}>Pedir el préstamo</button>
          </>
        )}
      </section>
      <section className="panel">
        <h2>Pagos y compromisos</h2>
        {d.payables.length === 0 ? <p className="muted">No hay plazos de fichajes ni nóminas pendientes.</p> : <table className="grid"><tbody>{d.payables.map((p, i) => <tr key={i}><td className="l muted">{shortDate(p.due)}</td><td className="l">{p.concept}</td><td className="r">{money(p.amount)}</td></tr>)}</tbody></table>}
        <h3 className="sp">Primas de equipo</h3>
        <p className="small">{d.bonus ? (d.bonus.amount ? `${money(d.bonus.amount)} ${d.bonus.text}.` : 'Este año no hay primas de equipo.') : 'Los capitanes preguntarán por ellas en septiembre.'}</p>
        <h3 className="sp">Aportación de la entidad</h3>
        <p className="small">{d.ownerSupport > 0 ? `${money(d.ownerSupport)} al año, que cubren lo que los ingresos propios no alcanzan a pagar.` : 'Ninguna: el club vive de lo que genera.'}</p>
      </section>
    </div>
  );
}

// ---------- La liga ----------
function League({ d }: Acts) {
  const s = useSort(d.league);
  const top = useMemo(() => Math.max(1, ...d.league.map(r => r.own + r.support)), [d.league]);
  const me = d.league.findIndex(r => r.id === d.club.id) + 1;
  return (
    <section className="panel">
      <h2>El dinero en la liga</h2>
      <p className="muted small">Por presupuesto sois el {me}.º de {d.league.length}. Presupuestos previstos para esta temporada; la parte clara es lo que pone la entidad o el propietario.</p>
      <div className="scroll"><table className="grid">
        <thead><tr>{s.th('Club', 'name', r => r.name, 'l')}{s.th('Presupuesto', 'total', r => r.own + r.support)}<th className="l fin-barcol wide">Propio y de la entidad</th>{s.th('Masa salarial', 'payroll', r => r.payroll)}{s.th('Sobre ingresos', 'ratio', r => r.ratio)}{s.th('Abonados', 'st', r => r.seasonTickets)}{s.th('Asistencia', 'att', r => r.attendance)}{s.th('Entrada', 'ticket', r => r.ticket)}</tr></thead>
        <tbody>{s.rows.map(r => (
          <tr key={r.id} className={r.id === d.club.id ? 'starter' : ''}><td className="l"><a href={'#/club/' + r.id}>{r.name}</a></td><td className="r"><strong>{money(r.own + r.support)}</strong></td>
            <td className="l fin-barcol wide"><span className="fin-share"><i style={{ width: (100 * r.own) / top + '%' }} /><u style={{ width: (100 * r.support) / top + '%' }} /></span></td>
            <td className="r">{money(r.payroll)}</td><td className="r">{r.ratio} %</td><td className="r">{n(r.seasonTickets)}</td><td className="r">{r.attendance ? <>{n(r.attendance)} <small className="muted">{Math.round((100 * r.attendance) / r.capacity)} %</small></> : '—'}</td><td className="r">{r.ticket} €</td></tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}
