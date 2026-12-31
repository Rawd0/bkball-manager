import { useState } from 'react';
import { api, money } from '../api';
import { useGame } from '../App';
import { useChange, useLoad } from './shared';
import './Stories.css';

type Role = 'estrella' | 'titular' | 'rotacion' | 'proyecto' | 'suplente';
interface Terms {
  salary: number; years: number; role: Role; option: 'none' | 'club' | 'player';
  signingBonus: number; bonusPlayoffs: number; bonusTitle: number; clause: number; months?: number;
}
interface Round { date: string; by: 'club' | 'agent'; terms: Terms; note: string }
interface Neg {
  id: string; kind: 'free' | 'transfer' | 'renew'; fee?: number; started: string; expires: string; patience: number;
  rounds: Round[]; status: 'open' | 'agreed' | 'broken' | 'expired' | 'cancelled'; plazos?: number;
  rival?: { name: string; salary: number; until: string };
  /** Para la próxima temporada */
  next?: 'libre' | 'traspaso';
}
interface NegView {
  negotiation: Neg | null; expectedRole: Role; preferredYears: number; blockedUntil: string | null;
  roles: { key: Role; label: string; minutes: number; text: string }[];
  odds: { playoffs: number; title: number };
  budgets: { salary: number; payroll: number; transfer: number };
  minClause: number;
  blocker: string | null; notice: string | null;
  closed: string | null; next: { season: string; wages: number; players: number };
  agent: { id: string; name: string; agency: string; label: string; trust: number; effect: string | null; guarantee: string | null; memory: { date: string; text: string; good: boolean }[] };
  temporary: boolean; seller: string | null; swaps: { id: string; name: string }[]; swapName: string | null;
}
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const OPTION: Record<Terms['option'], string> = { none: 'Sin opción', club: '+1 a elección del club', player: '+1 a elección del jugador' };

/** Panel de negociación con el agente: se abre desde la ficha del jugador */
export function NegotiationPanel({ playerId, name, mode, transfer, onDone }: {
  playerId: string; name: string; mode: 'free' | 'transfer' | 'renew';
  transfer?: { clause: number; value: number | null; suggest?: number | null } | null; onDone: () => void;
}) {
  const { saveId, state, notify, refresh } = useGame();
  const { data: v, reload } = useLoad<NegView>(`/api/saves/${saveId}/negotiation/${playerId}`, [state.date, playerId]);
  const [t, setT] = useState<Terms | null>(null);
  const suggested = transfer?.suggest ?? transfer?.value ?? Math.round((transfer?.clause ?? 0) / 2);
  const [fee, setFee] = useState<number | ''>('');
  const [plazos, setPlazos] = useState(1);
  const [swapId, setSwapId] = useState('');
  const [busy, setBusy] = useState(false);
  const n = v?.negotiation && v.negotiation.status === 'open' ? v.negotiation : null;
  const lastAgent = n ? [...n.rounds].reverse().find(r => r.by === 'agent') : undefined;
  // El formulario parte de la última propuesta del agente
  useChange(() => { if (lastAgent) setT({ ...lastAgent.terms }); }, [n?.rounds.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const call = async (url: string, body?: unknown) => {
    setBusy(true);
    try {
      const r = await api.post<{ ok: boolean; message: string; agreed?: boolean }>(url, body ?? {});
      notify(r.message);
      reload();
      if (r.agreed) { await refresh(); onDone(); }
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  if (!v) return <section className="panel"><p className="muted">Cargando…</p></section>;
  const title = mode === 'renew' ? 'Renovar contrato' : mode === 'transfer' ? 'Fichar' : 'Negociar su fichaje';

  if (!n) {
    const last = v.negotiation;
    return (
      <section className="panel nego">
        <h2>{title}</h2>
        <AgentNote a={v.agent} />
        {v.blocker && !v.blockedUntil && <p className="tr-explain">{v.blocker}</p>}
        {v.notice && <p className="tr-explain">{v.notice}</p>}
        {v.blockedUntil ? (
          <p className="tr-explain">Su agente rompió las negociaciones y no quiere hablar hasta el {dm(v.blockedUntil)}.</p>
        ) : (
          <>
            {last && last.status !== 'agreed' && <p className="muted small">La última negociación terminó {last.status === 'expired' ? 'sin acuerdo en el plazo' : last.status === 'cancelled' ? 'porque la dejaste' : 'rota'}.</p>}
            {mode === 'transfer' && transfer && (
              <>
                <p className="muted">Primero hay que pactar el traspaso con su club. Cláusula: <strong>{money(transfer.clause)}</strong>.
                  {transfer.value != null ? <> Valor estimado: <strong>{money(transfer.value)}</strong>.</> : ' Sin informe de ojeo no sabes cuánto vale de verdad.'}
                  {' '}Tienes {money(v.budgets.transfer)} para fichajes.</p>
                <label className="field">
                  <span>Traspaso que ofreces (€)</span>
                  <input type="number" step={10000} min={0} value={fee} placeholder={String(suggested)}
                    onChange={e => setFee(e.target.value === '' ? '' : Number(e.target.value))} />
                  {v.seller && <small className="muted">{v.seller}</small>}
                </label>
                <div className="nego-pair">
                  <label className="field"><span>Forma de pago</span>
                    <select value={plazos} onChange={e => setPlazos(Number(e.target.value))}>
                      <option value={1}>Todo al firmar</option><option value={2}>2 plazos (cada 6 meses)</option><option value={3}>3 plazos (cada 6 meses)</option>
                    </select>
                  </label>
                  <label className="field"><span>Jugador a cambio</span>
                    <select value={swapId} onChange={e => setSwapId(e.target.value)}>
                      <option value="">Ninguno</option>
                      {v.swaps.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>
                </div>
                <p className="muted small">A plazos piden algo más, pero hoy solo cuenta el primer pago. Un jugador a cambio rebaja el precio si les sirve.</p>
              </>
            )}
            {mode !== 'transfer' && <p className="muted">Su agente te dirá lo que pide. Se negocia sueldo, años, rol, prima, bonus y cláusula; tienes dos semanas y su paciencia tiene un límite.</p>}
            <button className="btn primary" disabled={busy} onClick={() => call(`/api/saves/${saveId}/negotiation`, {
              playerId, fee: mode === 'transfer' ? (fee === '' ? suggested : fee) : undefined,
              ...(mode === 'transfer' ? { plazos, swapId: swapId || undefined } : {}),
            })}>{mode === 'transfer' ? 'Ofrecer el traspaso a su club' : 'Hablar con su agente'}</button>
          </>
        )}
      </section>
    );
  }

  const set = (patch: Partial<Terms>) => setT(x => (x ? { ...x, ...patch } : x));
  const roleInfo = v.roles.find(r => r.key === t?.role);
  const exp = v.roles.find(r => r.key === v.expectedRole)!;
  // Lo que se firma para la próxima temporada cuenta en los sueldos de la próxima
  const room = v.budgets.salary - (n.next ? v.next.wages : v.budgets.payroll);
  const money0 = (x: number) => (x ? money(x) : '—');
  return (
    <section className="panel nego">
      <div className="row-between">
        <h2>{n.next ? `Para la temporada ${v.next.season}` : title}</h2>
        <span className="muted small">Hasta el {dm(n.expires)}</span>
      </div>
      <AgentNote a={v.agent} />
      {v.blocker && <p className="tr-explain">{v.blocker}</p>}
      {v.notice && <p className="tr-explain">{v.notice}</p>}
      {n.rival && <p className="nego-rival" role="status"><strong>{n.rival.name}</strong> también le quiere: ofrece unos {money(n.rival.salary)} al año. Responde antes del {dm(n.rival.until)} o puede irse con ellos.</p>}
      {n.fee != null && <p className="muted small">Pactado con su club: <strong>{money(n.fee)}</strong>{n.next ? ', una cuarta parte al firmar y el resto en agosto' : n.plazos && n.plazos > 1 ? ` en ${n.plazos} plazos` : ' al firmar'}{v.swapName ? ` y ${v.swapName}` : ''}.</p>}
      <div className="patience" title="Si se agota, el agente rompe las negociaciones">
        <span>Paciencia del agente</span>
        <span className={'know-bar' + (n.patience < 35 ? ' low' : '')}><i style={{ width: Math.max(0, n.patience) + '%' }} /></span>
      </div>
      <ol className="nego-log" aria-label="Conversación con el agente">
        {n.rounds.slice(-4).map((r, i) => (
          <li key={i} className={r.by}>
            <b>{r.by === 'agent' ? 'Agente' : 'Tú'}</b>
            <span>{r.note || `${money(r.terms.salary)} al año, ${r.terms.years} ${r.terms.years === 1 ? 'temporada' : 'temporadas'}, ${v.roles.find(x => x.key === r.terms.role)?.label.toLowerCase()}${r.terms.signingBonus ? `, prima ${money(r.terms.signingBonus)}` : ''}.`}</span>
            {r.by === 'agent' && r.note && <small>{money(r.terms.salary)} al año · {r.terms.years} {r.terms.years === 1 ? 'temp.' : 'temps.'} · {v.roles.find(x => x.key === r.terms.role)?.label}{r.terms.signingBonus ? ` · prima ${money(r.terms.signingBonus)}` : ''}{r.terms.option !== 'none' ? ` · ${OPTION[r.terms.option].toLowerCase()}` : ''}</small>}
          </li>
        ))}
      </ol>
      {t && (
        <form className="nego-form" onSubmit={e => { e.preventDefault(); call(`/api/saves/${saveId}/negotiation/${n.id}/offer`, { terms: t }); }}>
          {v.temporary && n.kind === 'free' && !n.next && (
            <div className="tabs" role="group" aria-label="Duración del contrato">
              {[0, 1, 2, 3].map(m => <button key={m} type="button" aria-pressed={(t.months ?? 0) === m} className={(t.months ?? 0) === m ? 'on' : ''} onClick={() => set({ months: m, ...(m ? { signingBonus: 0 } : {}) })}>{m === 0 ? 'Por temporadas' : `${m} ${m === 1 ? 'mes' : 'meses'}`}</button>)}
            </div>
          )}
          {!!t.months && <p className="muted small">Contrato temporal: cobra solo los meses que está y no hay rol ni cláusula. Cinco días antes de que acabe podrás ampliarlo.</p>}
          <label className="field">
            <span>{t.months ? 'Sueldo (cifra anual)' : 'Sueldo por temporada'}</span>
            <input type="number" step={5000} min={0} value={t.salary} onChange={e => set({ salary: Number(e.target.value) })} />
            <small className={t.salary > room ? 'neg' : 'muted'}>Margen en la masa salarial{n.next ? ` de la ${v.next.season}` : ''}: {money(room)}</small>
          </label>
          {!t.months && <>
          <label className="field">
            <span>{mode === 'renew' ? 'Temporadas más' : 'Temporadas'}</span>
            <select value={t.years} onChange={e => set({ years: Number(e.target.value) })}>
              {[1, 2, 3, 4, ...(mode === 'renew' ? [5] : [])].map(y => <option key={y} value={y}>{y}{y === v.preferredYears ? ' (la que prefiere)' : ''}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Rol que le prometes</span>
            <select value={t.role} onChange={e => set({ role: e.target.value as Role })}>
              {v.roles.map(r => <option key={r.key} value={r.key}>{r.label}{r.key === v.expectedRole ? ' (el que espera)' : ''}</option>)}
            </select>
            <small className="muted">{roleInfo?.text} Espera ser {exp.label.toLowerCase()}. Prometer más abarata; si luego no se cumple, se quejará.</small>
          </label>
          <label className="field">
            <span>Opción de un año más</span>
            <select value={t.option} onChange={e => set({ option: e.target.value as Terms['option'] })}>
              {(Object.keys(OPTION) as Terms['option'][]).map(k => <option key={k} value={k}>{OPTION[k]}</option>)}
            </select>
            <small className="muted">La opción de club la pagas algo más cara; la de jugador, algo más barata.</small>
          </label>
          <label className="field">
            <span>Prima de {mode === 'renew' ? 'renovación' : 'fichaje'} (una vez)</span>
            <input type="number" step={5000} min={0} value={t.signingBonus} onChange={e => set({ signingBonus: Number(e.target.value) })} />
            <small className="muted">Sale del presupuesto de fichajes ({money(v.budgets.transfer - (n.fee ?? 0))} libres). Cuenta como sueldo repartido entre los años.</small>
          </label>
          <div className="nego-pair">
            <label className="field">
              <span>Bonus por playoffs</span>
              <input type="number" step={5000} min={0} value={t.bonusPlayoffs} onChange={e => set({ bonusPlayoffs: Number(e.target.value) })} />
            </label>
            <label className="field">
              <span>Bonus por título</span>
              <input type="number" step={5000} min={0} value={t.bonusTitle} onChange={e => set({ bonusTitle: Number(e.target.value) })} />
            </label>
          </div>
          <small className="muted">El agente valora los bonus según lo probable que los vea: playoffs {v.odds.playoffs} %, título {v.odds.title} %.</small>
          <label className="field">
            <span>Cláusula de rescisión</span>
            <input type="number" step={50000} min={v.minClause} value={t.clause} onChange={e => set({ clause: Number(e.target.value) })} />
            <small className="muted">Más alta protege al club, pero el agente la cobra en sueldo. Mínimo {money(v.minClause)}.</small>
          </label>
          </>}
          <div className="nego-actions">
            <button className="btn primary" disabled={busy}>Enviar oferta</button>
            {lastAgent && <button type="button" className="btn" disabled={busy} onClick={() => {
              const a = lastAgent.terms;
              if (confirm(`¿Aceptar lo que pide? ${money(a.salary)} al año, ${a.years} temporadas, ${v.roles.find(x => x.key === a.role)?.label.toLowerCase()}${a.signingBonus ? `, prima ${money0(a.signingBonus)}` : ''}.`)) call(`/api/saves/${saveId}/negotiation/${n.id}/accept`);
            }}>Aceptar su propuesta</button>}
            <button type="button" className="link danger" disabled={busy} onClick={() => call(`/api/saves/${saveId}/negotiation/${n.id}/cancel`)}>Dejarlo</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Quién lleva al jugador y qué recuerda de ti */
function AgentNote({ a }: { a: NegView['agent'] }) {
  return (
    <div className={'nego-agent' + (a.guarantee || a.trust <= 40 ? ' warn' : '')}>
      <p>Lo lleva <b>{a.name}</b> ({a.agency}). Relación contigo: <a href="#/mercado?tab=agentes">{a.label.toLowerCase()}</a>.{a.effect && ` ${a.effect}`}</p>
      {a.guarantee && <p>{a.guarantee}</p>}
      {!a.guarantee && a.memory.length > 0 && <ul className="ag-log">{a.memory.slice(0, 2).map((m, i) => <li key={i} className={m.good ? 'up' : ''}>{m.text}</li>)}</ul>}
    </div>
  );
}

/** Botón de la lista de seguimiento */
export function ShortlistButton({ playerId, on, onChange }: { playerId: string; on: boolean; onChange: () => void }) {
  const { saveId, notify } = useGame();
  return (
    <button className={'btn shortlist' + (on ? ' on' : '')} aria-pressed={on} onClick={async () => {
      try {
        const r = await api.post<{ message: string }>(`/api/saves/${saveId}/shortlist`, { playerId, on: !on });
        notify(r.message, { label: 'Ver la lista', to: 'mercado' });
        onChange();
      } catch (e) { notify((e as Error).message); }
    }}>{on ? '★ En seguimiento' : '☆ Seguir'}</button>
  );
}
