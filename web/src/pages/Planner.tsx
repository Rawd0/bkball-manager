import { useEffect, useRef, useState } from 'react';
import { api, money, seasonText, type Shown } from '../api';
import { useGame } from '../App';
import { Attr, Loading, PlayerAvatar, useLoad } from './shared';
import './Planner.css';

interface Move { do: 'renovar' | 'salir' | 'subir' | 'fichar'; from?: number; years?: number; salary?: number }
interface Cell { status: 'contrato' | 'opcion' | 'renovado' | 'fichado' | 'sube' | 'fuera' | 'acaba' | 'filial'; salary: number; level: number | null }
interface Row {
  id: string; name: string; portrait: string | null; position: number; pos: string; age: number; license: string; source: 'plantilla' | 'cedido' | 'prestado' | 'filial' | 'acordado' | 'objetivo';
  where: string | null; rating: Shown; potential: string | null; action: Move | null; years: number; option: 'club' | 'player' | null; ask: number; fee: number; cells: Cell[]; risks: string[];
}
interface Season { season: number; wages: number; players: number; locals: number; ext: number; level: number; age: number; at: number[]; best: number[]; warnings: string[] }
interface View {
  active: 0 | 1; plans: { name: string; moves: number; targets: number; seasons: Season[] }[]; limit: number; years: number; rows: Row[]; maxTargets: number; minLocals: number;
  shortlist: { id: string; name: string; pos: string; age: number; ask: number }[];
}
const PLACES = ['Bases', 'Escoltas', 'Aleros', 'Ala-pívots', 'Pívots'], SHORT = ['B', 'E', 'A', 'AP', 'P'];
const TEXT: Record<Cell['status'], string> = { contrato: 'Contrato', opcion: 'Opción', renovado: 'Renovado', fichado: 'Fichado', sube: 'Sube', fuera: 'Fuera', acaba: 'Acaba contrato', filial: 'En el filial' };
const n1 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const paid = (s: Cell['status']) => !['fuera', 'acaba', 'filial'].includes(s);

export function Planner() {
  const { saveId, state, notify } = useGame();
  const url = `/api/saves/${saveId}/planner`;
  const { data, error, reload } = useLoad<View>(url, [state.date]);
  const [busy, setBusy] = useState(false), [pick, setPick] = useState('');
  if (!data) return <Loading error={error} />;
  const send = async (body: object) => {
    setBusy(true);
    try { const r = await api.post<{ message: string }>(url, body); if (r.message) notify(r.message); reload(); }
    catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };
  const plan = data.plans[data.active], names = plan.seasons.map(s => seasonText(s.season));
  return (
    <div className="plan">
      <div className="page-head row-between">
        <div><h1>Planificador</h1><p className="muted">Plantilla y sueldos de las tres próximas temporadas. Es un borrador: aquí no se ficha, renueva ni vende a nadie.</p></div>
        <div className="plan-tabs">
          {data.plans.length > 1 && <div className="tabs" role="radiogroup" aria-label="Plan">{data.plans.map((p, i) => <button key={p.name} role="radio" aria-checked={data.active === i} className={data.active === i ? 'on' : ''} disabled={busy} onClick={() => send({ plan: i })}>{p.name}</button>)}</div>}
          {data.plans.length < 2 && <button className="btn" disabled={busy} onClick={() => send({ copy: true })}>Crear otro plan para comparar</button>}
          {(data.plans.length > 1 || plan.moves > 0) && <button className="link danger" disabled={busy} onClick={() => { if (confirm(data.plans.length > 1 ? `¿Borrar el ${plan.name}?` : '¿Vaciar el plan?')) void send({ drop: true }); }}>{data.plans.length > 1 ? `Borrar ${plan.name}` : 'Vaciar'}</button>}
        </div>
      </div>

      <div className="plan-years">
        {plan.seasons.map((s, i) => (
          <section key={s.season} className="panel">
            <h2>{names[i]}{i === 0 && <small> (ahora)</small>}</h2>
            <p className="plan-pay"><b className={s.wages > data.limit ? 'neg' : ''}>{money(s.wages)}</b> <span className="muted">de {money(data.limit)}</span></p>
            <div className="meter" role="meter" aria-label={`Masa salarial ${names[i]}`} aria-valuenow={Math.round(100 * s.wages / data.limit)} aria-valuemin={0} aria-valuemax={100}><div className={s.wages > data.limit ? 'bad' : s.wages > data.limit * 0.95 ? 'mid' : 'good'} style={{ width: Math.min(100, 100 * s.wages / data.limit) + '%' }} /></div>
            <p className="small">{s.players} jugadores, nivel {n1(s.level)}, {n1(s.age)} años de media.</p>
            <ul className="plan-pos" aria-label="Jugadores por puesto">{s.at.map((n, k) => <li key={k} className={n === 0 ? 'none' : n === 1 ? 'few' : ''} title={`${PLACES[k]}: ${n}`}><b>{SHORT[k]}</b> {n}</li>)}</ul>
            {s.warnings.length > 0 && <ul className="plan-warn">{s.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
          </section>
        ))}
      </div>
      <p className="muted small">El límite es el de este año: la junta lo revisa cada verano. El nivel (de 1 a 20) es el de los diez mejores, con lo que tu cuerpo técnico calcula que subirán los jóvenes y bajarán los veteranos.</p>

      {data.plans.length > 1 && <Compare plans={data.plans} names={names} />}

      <section className="panel plan-add">
        <h2>Fichajes del plan</h2>
        {data.shortlist.length > 0 && plan.targets < data.maxTargets ? (
          <form onSubmit={e => { e.preventDefault(); if (pick) { void send({ playerId: pick, move: { do: 'fichar', from: 1, years: 2 } }); setPick(''); } }}>
            <label><span>De tu lista de seguimiento</span><select value={pick} onChange={e => setPick(e.target.value)}><option value="">Elige un jugador</option>{data.shortlist.map(p => <option key={p.id} value={p.id}>{p.pos} {p.name}, {p.age} años, unos {money(p.ask)}</option>)}</select></label>
            <button className="btn" disabled={!pick || busy}>Añadir al plan</button>
          </form>
        ) : plan.targets >= data.maxTargets ? <p className="muted">Ya están los {data.maxTargets} que caben.</p> : null}
        <p className="muted small">También puedes añadir a cualquiera desde su ficha, con «Al planificador».</p>
      </section>

      <div className="plan-list" role="table" aria-label="Jugadores del plan">
        <div className="plan-row plan-top" role="row"><span role="columnheader">Jugador</span>{names.map(n => <span key={n} role="columnheader">{n}</span>)}<span role="columnheader">Qué haría</span></div>
        {PLACES.map((place, k) => {
          const rows = data.rows.filter(r => r.position === k + 1);
          return (
            <div key={place} role="rowgroup">
              <h2 className="plan-place">{place}</h2>
              {rows.map(r => <PlayerLine key={r.id} r={r} names={names} busy={busy} onMove={move => send({ playerId: r.id, move })} />)}
              {!rows.length && <p className="muted">Nadie.</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlayerLine({ r, names, busy, onMove }: { r: Row; names: string[]; busy: boolean; onMove: (m: Move | null) => void }) {
  const note = r.source === 'cedido' ? `Cedido en ${r.where}` : r.source === 'prestado' ? 'Cedido aquí hasta junio' : r.source === 'filial' ? `Filial. ${r.potential}` : r.source === 'acordado' ? 'Llega en verano' : r.source === 'objetivo' ? `${r.where ?? 'Agente libre'}${r.fee ? `. Traspaso: unos ${money(r.fee)}` : ''}` : r.potential;
  return (
    <div className={'plan-row' + (r.source === 'objetivo' ? ' target' : '')} role="row">
      <div className="plan-who" role="cell">
        <PlayerAvatar portrait={r.portrait} />
        <span><a href={'#/jugador/' + r.id}>{r.name}</a><small>{r.age} años. {note}</small>{r.risks.map(x => <small key={x} className="plan-risk">{x}</small>)}</span>
        <Attr v={r.rating} />
      </div>
      {r.cells.map((c, i) => (
        <div key={i} role="cell" className={'plan-cell s-' + c.status}>
          <small className="plan-when">{names[i]}</small>
          {paid(c.status) ? <><b>{money(c.salary)}</b><small>{TEXT[c.status]}{c.level != null && `, nivel ${c.level}`}</small></> : <small>{c.salary > 0 ? `${money(c.salary)} de su sueldo` : TEXT[c.status]}</small>}
        </div>
      ))}
      <div role="cell" className="plan-do"><Decide r={r} names={names} busy={busy} onMove={onMove} /></div>
    </div>
  );
}

function Decide({ r, names, busy, onMove }: { r: Row; names: string[]; busy: boolean; onMove: (m: Move | null) => void }) {
  const a = r.action, name = r.name;
  const when = (from: number) => (from === 0 ? 'ahora' : `en verano, para ${names[from]}`);
  if (r.source === 'prestado' || r.source === 'acordado') return <span className="muted small">Sin cambios</span>;
  if (r.source === 'objetivo') return (
    <>
      <select aria-label={`Cuándo llega ${name}`} disabled={busy} value={a?.from ?? 1} onChange={e => onMove({ ...a!, from: Number(e.target.value) })}>{names.map((n, i) => <option key={n} value={i}>Llega {when(i)}</option>)}</select>
      <select aria-label={`Años de contrato de ${name}`} disabled={busy} value={a?.years ?? 2} onChange={e => onMove({ ...a!, years: Number(e.target.value) })}>{[1, 2, 3].map(n => <option key={n} value={n}>{n} {n === 1 ? 'año' : 'años'}</option>)}</select>
      <Salary r={r} busy={busy} onMove={onMove} />
      <button className="link danger" disabled={busy} onClick={() => onMove(null)}>Quitar<span className="sr-only"> a {name}</span></button>
    </>
  );
  const value = !a ? '' : a.do === 'renovar' ? `renovar:${a.years}` : `${a.do}:${a.from}`;
  const set = (v: string) => {
    const [what, n] = v.split(':');
    onMove(!what ? null : what === 'renovar' ? { do: 'renovar', years: Number(n) } : { do: what as 'salir' | 'subir', from: Number(n) });
  };
  return (
    <>
      <select aria-label={`Qué harías con ${name}`} disabled={busy} value={value} onChange={e => set(e.target.value)}>
        {r.source === 'filial' ? (
          <><option value="">Sigue en el filial</option>{names.map((n, i) => <option key={n} value={`subir:${i}`}>Sube {when(i)}</option>)}</>
        ) : (
          <>
            <option value="">Lo que diga su contrato</option>
            {r.years > 0 && r.years < 3 && [1, 2, 3].map(n => <option key={n} value={`renovar:${n}`}>Renovar {n} {n === 1 ? 'año' : 'años'} más</option>)}
            {names.map((n, i) => (r.source === 'cedido' && i === 0 ? null : <option key={n} value={`salir:${i}`}>Sale {when(i)}</option>))}
          </>
        )}
      </select>
      {a?.do === 'renovar' && <Salary r={r} busy={busy} onMove={onMove} />}
    </>
  );
}

/** Sueldo del plan en miles de euros; se guarda solo */
function Salary({ r, busy, onMove }: { r: Row; busy: boolean; onMove: (m: Move | null) => void }) {
  const now = Math.round((r.action?.salary ?? r.ask) / 1000), [v, setV] = useState(String(now)), timer = useRef(0);
  useEffect(() => { setV(String(now)); }, [now]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const change = (x: string) => {
    setV(x); window.clearTimeout(timer.current);
    const n = Number(x);
    if (n >= 15 && n <= 8000 && n !== now) timer.current = window.setTimeout(() => onMove({ ...r.action!, salary: n * 1000 }), 700);
  };
  return <label className="plan-salary" title={`Lo que calculamos que pediría: ${money(r.ask)}`}><input type="number" min={15} max={8000} step={5} value={v} readOnly={busy} onChange={e => change(e.target.value)} aria-label={`Sueldo de ${r.name}, en miles de euros al año`} /><span>mil €</span></label>;
}

function Compare({ plans, names }: { plans: View['plans']; names: string[] }) {
  const [a, b] = plans;
  const lines: { label: string; get: (s: Season) => number; show: (v: number) => string; better: 1 | -1 | 0 }[] = [
    { label: 'Masa salarial', get: s => s.wages, show: v => money(v), better: -1 },
    { label: 'Nivel de los diez mejores', get: s => s.level, show: n1, better: 1 },
    { label: 'Edad media', get: s => s.age, show: n1, better: 0 },
    { label: 'Jugadores', get: s => s.players, show: String, better: 0 },
    { label: 'Avisos', get: s => s.warnings.length, show: String, better: -1 },
  ];
  return (
    <section className="panel">
      <h2>{a.name} y {b.name}, cara a cara</h2>
      <div className="scroll"><table className="grid plan-cmp">
        <thead><tr><th className="l" rowSpan={2}>Dato</th>{names.map(n => <th key={n} colSpan={2}>{n}</th>)}</tr><tr>{names.flatMap(n => [<th key={n + 'a'}>{a.name}</th>, <th key={n + 'b'}>{b.name}</th>])}</tr></thead>
        <tbody>{lines.map(l => (
          <tr key={l.label}><td className="l">{l.label}</td>{names.flatMap((n, i) => {
            const x = l.get(a.seasons[i]), y = l.get(b.seasons[i]), win = (p: number, q: number) => (l.better && (p - q) * l.better > 0.001 ? 'pos-n' : '');
            return [<td key={n + 'a'} className={win(x, y)}>{l.show(x)}</td>, <td key={n + 'b'} className={win(y, x)}>{l.show(y)}</td>];
          })}</tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}
