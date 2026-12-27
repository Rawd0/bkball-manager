import './Approach.css';
import { useState } from 'react';
import { api, money } from '../api';
import { useGame } from '../App';
import { useChange, useLoad } from './shared';
import { NegotiationPanel } from './Negotiation';

type Role = 'estrella' | 'titular' | 'rotacion' | 'proyecto' | 'suplente';
export interface LoanTerms { share: number; fee: number; role: Role; buy: 'no' | 'opcion' | 'obligacion'; price: number; recall: boolean }
interface Factor { key: string; label: string; value: number; text: string }
export interface Court { stage: 'anunciado' | 'halagado' | 'presiona' | 'rebelde' | 'vendible'; label: string; next: string; heat: number; refusals: number; price: number | null; rebel: boolean; push: string | null; log: { date: string; text: string }[] }
interface Target { id: string; name: string; league: string; role: Role; roleLabel: string; minutes: number; maxShare: number; maxFee: number; canBuy: boolean; opening: LoanTerms }
interface Common {
  roles: { key: Role; label: string; minutes: number }[]; nextSeason: string; nextWages: number; nextPlayers: number; salaryBudget: number; transferBudget: number; salary: number;
  signed: { id: string; mine: boolean; club: string; season: string; salary: number; years: number; fee: number; breakCost: number } | null;
  loan: { out: boolean; text: string; recall: string | null; club: string } | null;
}
interface OwnView extends Common { own: true; future: { kind: 'libre' | 'traspaso' | null; why: string | null; ask: number | null; clause: number; option: number | null } | null; lend: { issue: string | null; targets: Target[]; refused: number } | null }
interface OtherView extends Common {
  own: false; club: string; relation: { value: number; label: string };
  pull: { value: number; label: string; refuse: boolean; factors: Factor[]; known: boolean };
  closed: string | null; clause: number; courtship: Court | null; courtIssue: string | null;
  future: { kind: 'libre' | 'traspaso' | null; why: string | null; from: string | null; interest: boolean; ask: number | null };
  ask: { ok: boolean; why: string | null; terms: LoanTerms; value: number | null };
}
type View = OwnView | OtherView;
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Fichar, pactar para la próxima temporada, pedir cedido o presionar: todo lo que se puede hacer con un jugador de otro club */
export function ApproachPanel({ playerId, name, transfer, negotiating, next, onDone }: {
  playerId: string; name: string; transfer?: { clause: number; value: number | null; onLoan?: boolean } | null; negotiating: boolean; next: boolean; onDone: () => void;
}) {
  const { saveId, state, notify, refresh } = useGame();
  const { data, reload, error } = useLoad<View>(`/api/saves/${saveId}/market/player/${playerId}`, [state.date, playerId, negotiating]);
  const v = data && !data.own ? data : null;
  const [way, setWay] = useState<'ahora' | 'verano' | 'cesion'>(next ? 'verano' : 'ahora');
  // Al abrir la ficha, la vía más útil: si está cedido o acaba contrato, no se le puede traspasar ahora
  useChange(() => { if (v && !negotiating && (transfer?.onLoan || v.future.kind === 'libre')) setWay('verano'); }, [playerId, !!v]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <section className="panel"><h2>Fichar</h2><p className="muted">{error ?? 'Cargando…'}</p></section>;
  const post = async (url: string, body: unknown) => {
    try { const r = await api.post<{ ok: boolean; message: string }>(`/api/saves/${saveId}/${url}`, body); notify(r.message); reload(); if (r.ok) { await refresh(); onDone(); } }
    catch (e) { notify((e as Error).message); }
  };
  // Con la puerta abierta, la oferta que espera su club es la que se propone
  const deal = transfer && v.courtship?.stage === 'vendible' ? { ...transfer, suggest: v.courtship.price } : transfer;
  if (v.signed) return (
    <section className="panel ap-signed">
      <h2>{v.signed.mine ? 'Fichado para la próxima temporada' : 'Ya tiene club para la próxima temporada'}</h2>
      {v.signed.mine ? <>
        <p>Jugará contigo desde la {v.signed.season}: {v.signed.years} {v.signed.years === 1 ? 'temporada' : 'temporadas'} a {money(v.signed.salary)} al año. Hasta junio sigue en {v.club}.</p>
        <button className="link danger" onClick={() => { if (confirm(`¿Romper el acuerdo con ${name}? Le pagarás ${money(v.signed!.breakCost)}${v.signed!.fee ? ' y lo adelantado a su club no vuelve' : ''}.`)) post(`market/future/${v.signed!.id}/break`, {}); }}>Romper el acuerdo ({money(v.signed.breakCost)})</button>
      </> : <p>Ha firmado con {v.signed.club} para la {v.signed.season}.</p>}
    </section>
  );
  return (
    <>
      {!negotiating && (
        <div className="tabs ap-ways" role="tablist" aria-label="Cómo quieres ficharlo">
          {([['ahora', 'Ahora'], ['verano', 'Próxima temporada'], ['cesion', 'Cedido']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={way === k} className={way === k ? 'on' : ''} onClick={() => setWay(k)}>{l}</button>)}
        </div>
      )}
      {negotiating ? <NegotiationPanel key={playerId + 'n'} playerId={playerId} name={name} mode="transfer" transfer={deal} onDone={onDone} />
        : way === 'ahora' ? (transfer?.onLoan
          ? <section className="panel"><h2>Fichar</h2><p className="muted">Está cedido: no se puede traspasar ahora.</p></section>
          : <NegotiationPanel key={playerId + 't'} playerId={playerId} name={name} mode="transfer" transfer={deal} onDone={onDone} />)
        : way === 'verano' ? <SummerPanel v={v} playerId={playerId} name={name} post={post} onStarted={onDone} />
        : <LoanAsk v={v} playerId={playerId} name={name} onDone={async () => { await refresh(); onDone(); reload(); }} />}
      <PressurePanel v={v} playerId={playerId} name={name} post={post} busy={negotiating} />
    </>
  );
}

// ---------- Próxima temporada ----------
function SummerPanel({ v, playerId, name, post, onStarted }: { v: OtherView; playerId: string; name: string; post: (url: string, body: unknown) => Promise<void>; onStarted: () => void }) {
  const { saveId, notify } = useGame();
  const [fee, setFee] = useState<number | ''>('');
  const f = v.future, offer = fee === '' ? f.ask ?? Math.round(v.clause / 2 / 5000) * 5000 : fee;
  const start = async () => {
    try { const r = await api.post<{ ok: boolean; message: string }>(`/api/saves/${saveId}/negotiation`, { playerId, next: true, ...(f.kind === 'traspaso' ? { fee: offer } : {}) }); notify(r.message); if (r.ok) onStarted(); }
    catch (e) { notify((e as Error).message); }
  };
  return (
    <section className="panel nego">
      <h2>Para la temporada {v.nextSeason}</h2>
      {f.kind === 'libre' && <p>Acaba contrato en junio: puedes firmarle ya sin pagar traspaso. Termina la temporada en {v.club} y llega en verano.</p>}
      {f.kind === 'traspaso' && <>
        <p>Pactas ahora el traspaso y llega en verano. Pagas una cuarta parte al firmar y el resto cuando llegue, en agosto.</p>
        {v.closed && <p className="tr-explain">{v.closed}</p>}
        <label className="field"><span>Traspaso que ofreces (€)</span>
          <input type="number" min={0} step={10000} value={fee} placeholder={String(offer)} onChange={e => setFee(e.target.value === '' ? '' : Number(e.target.value))} />
          <small className="muted">{f.ask != null ? `Creemos que pedirán unos ${money(f.ask)}. ` : 'Sin informe de ojeo no sabemos lo que pedirán. '}Cláusula: {money(v.clause)}.</small>
        </label>
      </>}
      {!f.kind && <p className="muted">{f.why}</p>}
      <p className="muted small">Para esa temporada ya tienes {v.nextPlayers} {v.nextPlayers === 1 ? 'jugador comprometido' : 'jugadores comprometidos'} y {money(v.nextWages)} en sueldos, de {money(v.salaryBudget)} que permite hoy la junta.</p>
      <div className="nego-actions">
        {f.kind && <button className="btn primary" onClick={start}>{f.kind === 'libre' ? 'Hablar con su agente' : 'Ofrecer el traspaso para el verano'}</button>}
        {(f.kind || f.from) && (
          <button className="btn" aria-pressed={f.interest} onClick={() => post('market/interest', { playerId, on: !f.interest })}>{f.interest ? 'Ya no me interesa' : 'Decirle que me interesa'}</button>
        )}
      </div>
      {(f.kind || f.from) && <p className="muted small">{f.interest ? `El agente de ${name} sabe que cuentas con él: esperará algo más antes de renovar.` : 'Si se lo dices, tardará más en renovar con su club y empezará a negociar con mejor disposición. Te avisamos en el buzón cuando haya novedades.'}</p>}
    </section>
  );
}

// ---------- Presión ----------
function PressurePanel({ v, playerId, name, post, busy }: { v: OtherView; busy: boolean; playerId: string; name: string; post: (url: string, body: unknown) => Promise<void> }) {
  const c = v.courtship;
  const act = (action: 'public' | 'push' | 'drop', ask?: string) => { if (!ask || confirm(ask)) post('market/court', { playerId, action }); };
  return (
    <section className="panel ap-press">
      <h2>{c ? 'Presión para ficharlo' : '¿Querría venir?'}</h2>
      <div className="ap-pull">
        <strong>{v.pull.label}</strong>
        {!v.pull.refuse && <span className="ap-meter" role="img" aria-label={`Interés en venir: ${v.pull.value} de 100`}><i style={{ width: v.pull.value + '%' }} /></span>}
      </div>
      {v.pull.factors.length > 0 && (
        <ul className="ap-factors">
          {v.pull.factors.map(f => <li key={f.key}><b className={f.value > 0 ? 'pos-n' : 'neg'}>{f.value > 0 ? '+' : '−'}{Math.abs(f.value)}</b><span><strong>{f.label}:</strong> {f.text}</span></li>)}
        </ul>
      )}
      {!v.pull.known && <p className="muted small">Con un informe de ojeo sabríamos también cómo es su carácter, que cuenta mucho.</p>}
      {v.relation.value <= -12 && <p className="tr-explain">Tu relación con {v.club}: <strong>{v.relation.label.toLowerCase()}</strong>. Piden más por sus jugadores{v.relation.value <= -60 ? ' y no quieren negociar' : ''}. Se va pasando con el tiempo.</p>}
      {c ? <>
        <p className={'ap-stage s-' + c.stage}><strong>{c.label}</strong>{c.stage === 'vendible' ? <> por <strong>{money(c.price)}</strong>, hasta el {dm(c.next)}.</> : c.stage === 'presiona' || c.stage === 'rebelde' ? `. Su club ha dicho que no ${c.refusals === 1 ? 'una vez' : `${c.refusals} veces`}; próxima respuesta hacia el ${dm(c.next)}.` : `. Habrá novedades hacia el ${dm(c.next)}.`}</p>
        {(c.stage === 'presiona' || c.stage === 'rebelde') && <div className="ap-heat"><span>Presión sobre {v.club}</span><span className="ap-meter hot" role="img" aria-label={`${c.heat} de 100`}><i style={{ width: c.heat + '%' }} /></span></div>}
        <div className="nego-actions">
          {c.stage !== 'vendible' && c.stage !== 'rebelde' && <button className="btn primary" disabled={!!c.push} title={c.push ?? undefined} onClick={() => act('push')}>{c.stage === 'presiona' ? 'Pedir a su agente que apriete' : 'Reunirte con su agente'}</button>}
          <button className="btn" onClick={() => act('drop', c.stage === 'presiona' || c.stage === 'rebelde' || c.stage === 'vendible' ? `¿Retirar tu interés por ${name}? Ha dado la cara por ti y se sentirá utilizado.` : undefined)}>Retirar el interés</button>
        </div>
        {c.push && c.stage !== 'vendible' && c.stage !== 'rebelde' && <p className="muted small">{c.push}</p>}
        <ol className="ap-log">{c.log.map((l, i) => <li key={i}><time>{dm(l.date)}</time> {l.text}</li>)}</ol>
      </> : busy ? null : v.courtIssue ? <p className="muted small">{v.courtIssue}</p> : <>
        <p className="muted small">Si su club no vende, puedes decir en público que lo quieres. Según lo que piense, puede cerrar la puerta, dejarse querer, pedir la salida o, en casos extremos, plantarse. A cambio, {v.club} se enfadará y pedirá más, y los tuyos que juegan en su puesto tomarán nota.</p>
        <button className="btn" onClick={() => act('public', `¿Hacer público que quieres a ${name}? Tu relación con ${v.club} empeorará.`)}>Hacer público el interés</button>
      </>}
    </section>
  );
}

// ---------- Condiciones de una cesión ----------
function LoanForm({ t, set, v, side, value, max }: { t: LoanTerms; set: (p: Partial<LoanTerms>) => void; v: Common; side: 'pedir' | 'ceder'; value: number | null; max?: Target }) {
  const mine = side === 'pedir';
  const yearly = (v.salary * (mine ? t.share : 100 - t.share)) / 100;
  return (
    <>
      <label className="field"><span>{mine ? 'Parte del sueldo que pagas' : 'Parte del sueldo que pagan ellos'}: <strong>{t.share} %</strong></span>
        <input type="range" min={0} max={100} step={5} value={t.share} onChange={e => set({ share: Number(e.target.value) })} />
        <small className="muted">{yearly ? `Tú pagas ${money(yearly)} al año de los ${money(v.salary)} que cobra${max ? `. Llegan hasta el ${max.maxShare} %` : ''}.` : 'Tú no pagas nada de su sueldo.'}</small>
      </label>
      <label className="field"><span>{mine ? 'Papel que le prometes' : 'Papel que le piden dar'}</span>
        <select value={t.role} onChange={e => set({ role: e.target.value as Role })}>{v.roles.map(r => <option key={r.key} value={r.key}>{r.label} (unos {r.minutes} minutos)</option>)}</select>
        <small className="muted">{mine ? 'Cada mes su club mira si lo cumples. Si no, se queja y puede llevárselo o cobrarte.' : 'Cada mes te avisamos de si lo cumplen.'}</small>
      </label>
      <label className="field"><span>Pago por la cesión (€)</span><input type="number" min={0} step={5000} value={t.fee} onChange={e => set({ fee: Number(e.target.value) })} /></label>
      <label className="field"><span>Compra al acabar</span>
        <select value={t.buy} onChange={e => set({ buy: e.target.value as LoanTerms['buy'] })}>
          <option value="no">Sin compra</option><option value="opcion">{mine ? 'Opción: decides tú' : 'Opción: deciden ellos'}</option><option value="obligacion">Obligación: se compra seguro</option>
        </select>
      </label>
      {t.buy !== 'no' && <label className="field"><span>Precio de compra (€)</span><input type="number" min={0} step={10000} value={t.price} onChange={e => set({ price: Number(e.target.value) })} />{value != null && <small className="muted">Valor estimado: {money(value)}.</small>}</label>}
      <label className="check"><input type="checkbox" checked={t.recall} onChange={e => set({ recall: e.target.checked })} /> <span>{mine ? 'Su club lo puede recuperar si no juega' : 'Lo puedes recuperar durante la temporada'}</span></label>
    </>
  );
}
interface Answer { ok: boolean; message: string; agreed?: boolean; counter?: LoanTerms }

function LoanAsk({ v, playerId, name, onDone }: { v: OtherView; playerId: string; name: string; onDone: () => void }) {
  const { saveId, notify } = useGame();
  const [t, setT] = useState<LoanTerms>(v.ask.terms);
  const [said, setSaid] = useState<Answer | null>(null);
  useChange(() => { setT(v.ask.terms); setSaid(null); }, [playerId]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (terms: LoanTerms) => {
    try { const r = await api.post<Answer>(`/api/saves/${saveId}/market/loan`, { playerId, terms }); if (r.agreed) { notify(r.message); onDone(); } else setSaid(r); }
    catch (e) { notify((e as Error).message); }
  };
  return (
    <section className="panel nego">
      <h2>Pedirlo cedido</h2>
      {!v.ask.ok ? <p className="muted">{v.ask.why}</p> : (
        <form className="nego-form" onSubmit={e => { e.preventDefault(); send(t); }}>
          <p className="muted">Hasta final de temporada. Estas son las condiciones con las que {v.club} suele empezar a hablar: cámbialas y mira qué contestan. Se cansan si insistes mucho.</p>
          <LoanForm t={t} set={p => setT(x => ({ ...x, ...p }))} v={v} side="pedir" value={v.ask.value} />
          {said && <Said a={said} onUse={c => { setT(c); setSaid(null); }} onAccept={send} />}
          <div className="nego-actions"><button className="btn primary">Proponer la cesión de {name}</button></div>
        </form>
      )}
    </section>
  );
}
function Said({ a, onUse, onAccept }: { a: Answer; onUse: (t: LoanTerms) => void; onAccept: (t: LoanTerms) => void }) {
  return (
    <div className="ap-said" role="status">
      <p>{a.message}</p>
      {a.counter && <span className="nego-actions"><button type="button" className="btn" onClick={() => onAccept(a.counter!)}>Aceptar sus condiciones</button><button type="button" className="link" onClick={() => onUse(a.counter!)}>Pasarlo al formulario</button></span>}
    </div>
  );
}

// ---------- Ceder a uno tuyo ----------
/** Clubes interesados y condiciones. Se usa en la ficha y en la cantera */
export function LendPanel({ playerId, name, initial, onDone }: { playerId: string; name: string; initial?: string; onDone: () => void }) {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<View>(`/api/saves/${saveId}/market/player/${playerId}`, [state.date, playerId]);
  const [to, setTo] = useState<string | null>(initial ?? null);
  const [t, setT] = useState<LoanTerms | null>(null);
  const [said, setSaid] = useState<Answer | null>(null);
  const [all, setAll] = useState(false);
  const v = data && data.own ? data : null, target = v?.lend?.targets.find(x => x.id === to);
  useChange(() => { setT(target ? { ...target.opening } : null); setSaid(null); }, [to, !!v]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <p className="muted">{error ?? 'Cargando…'}</p>;
  if (!v.lend) return null;
  if (v.lend.issue) return <p className="muted">{v.lend.issue}</p>;
  const send = async (terms: LoanTerms) => {
    try { const r = await api.post<Answer>(`/api/saves/${saveId}/market/loan`, { playerId, clubId: to, terms }); if (r.agreed) { notify(r.message); await refresh(); onDone(); } else { setSaid(r); if (!r.ok) reload(); } }
    catch (e) { notify((e as Error).message); }
  };
  if (!v.lend.targets.length) return <p>Ahora mismo ningún club le ve sitio en su rotación.</p>;
  if (!target || !t) return (
    <>
      <p className="muted">Se va hasta final de temporada. Elige un club y negocia las condiciones: cuanto más juegue, más crecerá.</p>
      <ul className="ap-targets">
        {(all ? v.lend.targets : v.lend.targets.slice(0, 6)).map(x => (
          <li key={x.id}><button className="btn" onClick={() => setTo(x.id)}><strong>{x.name}</strong><small>{x.league}. Sería {x.roleLabel.toLowerCase()}, unos {x.minutes} minutos. {x.maxShare === 0 ? 'No pagarían' : 'Pagarían'} {x.maxShare === 100 ? 'todo su sueldo' : x.maxShare === 0 ? 'nada de su sueldo' : `hasta el ${x.maxShare} % de su sueldo`}.</small></button></li>
        ))}
      </ul>
      {!all && v.lend.targets.length > 6 && <button className="link" onClick={() => setAll(true)}>Ver los {v.lend.targets.length} clubes</button>}
      {v.lend.refused > 0 && <p className="muted small">Otros {v.lend.refused} clubes no le ven sitio.</p>}
    </>
  );
  return (
    <form className="nego nego-form" onSubmit={e => { e.preventDefault(); send(t); }}>
      <p><strong>{target.name}</strong> lo quiere como {target.roleLabel.toLowerCase()}. <button type="button" className="link" onClick={() => setTo(null)}>Elegir otro club</button></p>
      <LoanForm t={t} set={p => setT(x => (x ? { ...x, ...p } : x))} v={v} side="ceder" value={null} max={target} />
      {said && <Said a={said} onUse={c => { setT(c); setSaid(null); }} onAccept={send} />}
      <div className="nego-actions"><button className="btn primary">Ceder a {name}</button></div>
    </form>
  );
}

/** Jugador cedido, fuera o en tu equipo: lo pactado y si se puede recuperar */
export function LoanStatus({ playerId, name, negotiating, onDone }: { playerId: string; name: string; negotiating: boolean; onDone: () => void }) {
  const { saveId, state, notify, refresh } = useGame();
  const { data: v } = useLoad<View>(`/api/saves/${saveId}/market/player/${playerId}`, [state.date, playerId, negotiating]);
  const [fee, setFee] = useState<number | ''>('');
  if (!v?.loan) return null;
  const l = v.loan;
  const recall = async () => {
    if (!confirm(`¿Recuperarlo ya? Deja ${l.club} y vuelve contigo.`)) return;
    try { const r = await api.post<{ ok: boolean; message: string }>(`/api/saves/${saveId}/market/loan/recall`, { playerId }); notify(r.message); if (r.ok) { await refresh(); onDone(); } } catch (e) { notify((e as Error).message); }
  };
  // Cedido contigo y sin contrato para el año que viene: se le puede fichar gratis
  const f = v.own && !l.out ? v.future : null;
  const offer = fee === '' ? f?.ask ?? 0 : fee;
  const talk = async () => {
    try { const r = await api.post<{ ok: boolean; message: string }>(`/api/saves/${saveId}/negotiation`, { playerId, next: true, ...(f?.kind === 'traspaso' ? { fee: offer } : {}) }); notify(r.message); if (r.ok) onDone(); } catch (e) { notify((e as Error).message); }
  };
  return (
    <>
      <section className="panel">
        <h2>{l.out ? `Cedido en ${l.club}` : `Cedido por ${l.club}`}</h2>
        <p>Hasta final de temporada. {l.text}</p>
        {l.out && (l.recall ? <p className="muted small">{l.recall}</p> : <button className="btn" onClick={recall}>Recuperarlo ya</button>)}
      </section>
      {negotiating ? <NegotiationPanel key={playerId + 'c'} playerId={playerId} name={name} mode="free" onDone={onDone} />
        : v.signed ? <section className="panel"><h2>Próxima temporada</h2><p>{v.signed.mine ? `Ya ha firmado contigo para la ${v.signed.season}: ${v.signed.years} ${v.signed.years === 1 ? 'temporada' : 'temporadas'} a ${money(v.signed.salary)} al año.` : `Ha firmado con ${v.signed.club} para la ${v.signed.season}.`}</p></section>
        : f?.kind ? (
          <section className="panel nego">
            <h2>Ficharlo para la {v.nextSeason}</h2>
            {f.kind === 'libre' ? <p>Acaba contrato con {l.club} en junio: puedes firmarle ya para que siga contigo, sin pagar traspaso.</p> : <>
              <p>Tiene contrato con {l.club}. Puedes pactar ahora su compra: termina la cesión y en verano ya es tuyo. Pagas una cuarta parte al firmar y el resto en agosto.</p>
              <label className="field"><span>Traspaso que ofreces (€)</span>
                <input type="number" min={0} step={10000} value={fee} placeholder={String(offer)} onChange={e => setFee(e.target.value === '' ? '' : Number(e.target.value))} />
                <small className="muted">{l.club} pide unos {money(f.ask)}. Cláusula: {money(f.clause)}.{f.option != null && ` Ya tienes una opción de compra por ${money(f.option)}: si esperas a junio, puedes usarla sin negociar.`}</small>
              </label>
            </>}
            <p className="muted small">Para esa temporada ya tienes {v.nextPlayers} {v.nextPlayers === 1 ? 'jugador comprometido' : 'jugadores comprometidos'} y {money(v.nextWages)} en sueldos, de {money(v.salaryBudget)} que permite hoy la junta.</p>
            <button className="btn primary" onClick={talk}>{f.kind === 'libre' ? 'Hablar con su agente' : 'Ofrecer el traspaso'}</button>
          </section>
        ) : f?.why && <section className="panel"><h2>Próxima temporada</h2><p className="muted">{f.why}</p></section>}
    </>
  );
}
