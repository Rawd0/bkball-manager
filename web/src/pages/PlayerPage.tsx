import './Team.css';
import { useState } from 'react';
import { api, money, NAT, type PlayerDetail } from '../api';
import { useGame } from '../App';
import { Attr, Condition, Knowledge, Loading, Morale, Trend, useLoad } from './shared';

export function PlayerPage({ id }: { id: string }) {
  const { saveId, state, refresh, notify } = useGame();
  const { data: p, error, reload } = useLoad<PlayerDetail>(`/api/saves/${saveId}/players/${id}`, [state.date]);
  const [salary, setSalary] = useState<number | ''>('');
  const [years, setYears] = useState(2);
  const [fee, setFee] = useState<number | ''>('');
  if (!p) return <Loading error={error} />;
  const mine = p.teamId === state.club!.id;
  const free = p.teamId === null && !p.abroad;
  const ask = p.askingSalary ?? p.marketSalary ?? 0;
  const scout = async () => {
    try {
      const r = await api.post<{ message: string }>(`/api/saves/${saveId}/scouting/assign`, { kind: 'player', targetId: p.id });
      notify(r.message, { label: 'Ver ojeadores', to: 'ojeo' });
      reload();
    } catch (e) { notify((e as Error).message, { label: 'Ver ojeadores', to: 'ojeo' }); }
  };
  const offerValue = salary === '' ? Math.round(ask / 5000) * 5000 : salary;

  const act = async (url: string, body: unknown) => {
    try {
      const r = await api.post<{ ok: boolean; message: string }>(url, body);
      notify(r.message);
      if (r.ok) { await refresh(); reload(); }
    } catch (e) { notify((e as Error).message); }
  };

  return (
    <div className="player">
      <div className="page-head">
        <svg className="profile-avatar" viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r="40" fill="#43586d" />
          <circle cx="40" cy="29" r="16" fill="#dbe4ed" />
          <path d="M10 65Q15 49 29 47Q40 61 51 47Q65 49 70 65Q40 94 10 65" fill="#dbe4ed" />
          <path d="M21 54L28 50Q40 65 52 50L59 54L55 76Q40 83 25 76Z" fill="var(--club)" />
        </svg>
        <h1>{p.name}</h1>
        <p className="muted">
          {p.dorsal != null ? `#${p.dorsal}. ` : ''}{p.positionLong}, {p.age} años, {(p.heightCm / 100).toFixed(2)} m. {p.country ?? NAT[p.nationality]}{p.nationality !== 'ESP' ? ` (${NAT[p.nationality].toLowerCase()})` : ''}{p.homegrown ? ', jugador de formación' : ''}.
          {' '}{p.abroad ? <>{p.abroad.name} ({p.abroad.country})</> : p.teamShort ? <a href={'#/club/' + p.teamId}>{p.teamShort}</a> : 'Agente libre'}.
        </p>
      </div>
      <div className="player-grid">
        <section className="panel attrs">
          <div className="row-between">
            <h2>Atributos</h2>
            {!p.own && <Knowledge v={p.knowledge} />}
          </div>
          {!p.own && p.knowledge < 90 && (
            <div className="scout-note">
              <p>{p.knowledge < 30
                ? 'Apenas sabemos nada de este jugador: lo que se intuye por sus estadísticas aparece en horquillas amplias y el resto es desconocido.'
                : 'Los valores en horquilla son una estimación: cuanto más lo conozcamos, más estrecha será.'}</p>
              {p.scouting
                ? <span className="muted">{p.scouting.queued
                  ? (p.scouting.kind === 'player' ? 'Informe en cola: empezará cuando quede libre un ojeador.' : 'Su equipo está en la cola de ojeo.')
                  : <>{p.scouting.kind === 'player' ? 'Un ojeador está siguiéndolo' : 'Un ojeador está viendo a su equipo'}: faltan unos {p.scouting.daysLeft} días.</>}</span>
                : <button className="btn" onClick={scout}>Enviar a un ojeador</button>}
            </div>
          )}
          <div className="attr-cols">
            {p.groups.map(g => (
              <div key={g.group}>
                <h3>{g.group}</h3>
                <ul>
                  {g.attrs.map(a => <li key={a.key}><span>{a.label}</span><Attr v={p.attrs[a.key]} /></li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
        <aside>
          <section className="panel">
            <h2>Resumen</h2>
            <dl className="facts">
              <div><dt>Media</dt><dd><Attr v={p.rating} /></dd></div>
              <div><dt>Proyección</dt><dd>{p.potential}</dd></div>
              {p.seasonChange != null && <div><dt>Evolución esta temporada</dt><dd className={p.seasonChange > 0.05 ? 'pos-n' : p.seasonChange < -0.05 ? 'neg' : ''}>{p.seasonChange > 0 ? '+' : ''}{p.seasonChange.toLocaleString('es-ES')} de media</dd></div>}
              <div><dt>Estado físico</dt><dd><Condition v={p.condition} injury={p.injury} /></dd></div>
              <div><dt>Forma</dt><dd><Trend v={p.form} label={p.formLabel} /></dd></div>
              {p.own && <div><dt>Moral</dt><dd><Morale v={p.morale} /></dd></div>}
              {p.own && <div><dt>Relación con el entrenador</dt><dd>{p.rapport >= 75 ? 'Excelente' : p.rapport >= 55 ? 'Buena' : p.rapport >= 35 ? 'Fría' : 'Mala'}</dd></div>}
              {p.recentPir.length > 0 && <div><dt>Últimas valoraciones</dt><dd className="recent">{p.recentPir.map((v, i) => <span key={i} className={v >= 15 ? 'hi' : v < 5 ? 'lo' : ''}>{v}</span>)}</dd></div>}
              <div><dt>Contrato</dt><dd>{p.salary ? `${money(p.salary)} por temporada, ${p.years} ${p.years === 1 ? 'temporada' : 'temporadas'}` : 'Sin contrato'}</dd></div>
              {p.clause != null && <div><dt>Cláusula</dt><dd>{money(p.clause)}</dd></div>}
              <div><dt>Valor de mercado</dt><dd>{p.marketSalary != null ? `${money(p.marketSalary)} al año` : 'Sin informe'}</dd></div>
            </dl>
          </section>
          <section className="panel">
            <h2>Posiciones</h2>
            {p.positions ? (
              <>
                <ul className="pos-fit">
                  {p.positions.map(x => (
                    <li key={x.position} className={x.natural ? 'nat' : ''}>
                      <span className="pf-name">{x.name}</span>
                      <span className="pf-bar" aria-hidden="true"><i className={'pf-' + (x.value >= 84 ? 'hi' : x.value >= 70 ? 'mid' : 'lo')} style={{ width: x.value + '%' }} /></span>
                      <span className="pf-label">{x.label}</span>
                    </li>
                  ))}
                </ul>
                <p className="muted small">Lo cómodo que se siente en cada puesto según su físico y sus virtudes. Solo aparecen los puestos en los que puede rendir.</p>
              </>
            ) : <p className="muted small">Hace falta ojearle más para saber en qué otros puestos puede jugar. Su posición natural: {p.positionLong.toLowerCase()}.</p>}
          </section>
          {(free || (mine && p.years === 1)) && (
            <section className="panel">
              <h2>{free ? 'Hacer una oferta' : 'Renovar contrato'}</h2>
              <p className="muted">{free ? `Su agente pide unos ${money(ask)} por temporada, más una prima de fichaje del 15 % que sale del presupuesto de fichajes (${money(state.club!.transferBudget)}).` : `Último año de contrato. Pide alrededor de ${money(ask)} por temporada.`}</p>
              <form className="offer" onSubmit={e => {
                e.preventDefault();
                act(`/api/saves/${saveId}/${free ? 'offer' : 'renew'}`, { playerId: p.id, salary: offerValue, years });
              }}>
                <label className="field">
                  <span>Salario neto por temporada (€)</span>
                  <input type="number" step={5000} min={0} value={offerValue} onChange={e => setSalary(e.target.value === '' ? '' : Number(e.target.value))} />
                </label>
                <label className="field">
                  <span>{free ? 'Temporadas' : 'Temporadas más'}</span>
                  <select value={years} onChange={e => setYears(Number(e.target.value))}>
                    {[1, 2, 3, 4].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </label>
                <button className="btn primary">{free ? 'Enviar oferta' : 'Proponer renovación'}</button>
              </form>
            </section>
          )}
          {!mine && !free && p.transfer && (
            <section className="panel">
              <h2>Oferta de traspaso</h2>
              <p className="muted">
                Cláusula de rescisión: <strong>{money(p.transfer.clause)}</strong>. {p.transfer.value != null ? <>Valor estimado: <strong>{money(p.transfer.value)}</strong>; su club pedirá más si es de los importantes.</> : 'Sin informe de ojeo no sabemos cuánto vale de verdad.'}
                {' '}Tienes {money(state.club!.transferBudget)} para fichajes.
              </p>
              {p.transfer.onLoan ? <p className="muted">Está cedido: no se puede traspasar ahora.</p> : (
                <form className="offer" onSubmit={e => {
                  e.preventDefault();
                  act(`/api/saves/${saveId}/transfer`, { playerId: p.id, fee: fee === '' ? (p.transfer?.value ?? p.transfer!.clause / 2) : fee, salary: offerValue, years });
                }}>
                  <label className="field">
                    <span>Traspaso (€)</span>
                    <input type="number" step={10000} min={0} value={fee} placeholder={String(p.transfer.value ?? Math.round(p.transfer.clause / 2))} onChange={e => setFee(e.target.value === '' ? '' : Number(e.target.value))} />
                  </label>
                  <label className="field">
                    <span>Salario neto por temporada (€)</span>
                    <input type="number" step={5000} min={0} value={offerValue} onChange={e => setSalary(e.target.value === '' ? '' : Number(e.target.value))} />
                  </label>
                  <label className="field">
                    <span>Temporadas</span>
                    <select value={years} onChange={e => setYears(Number(e.target.value))}>{[1, 2, 3, 4].map(y => <option key={y} value={y}>{y}</option>)}</select>
                  </label>
                  <button className="btn primary">Enviar oferta</button>
                </form>
              )}
            </section>
          )}
          {mine && (
            <section className="panel">
              <h2>Dar de baja</h2>
              <p className="muted">Se paga la mitad de lo que queda de contrato: {money((p.salary ?? 0) * (p.years ?? 0) * 0.5)}.</p>
              <button className="btn danger" onClick={() => {
                if (confirm(`¿Dar de baja a ${p.name}? Se pagará la indemnización y quedará libre.`)) act(`/api/saves/${saveId}/release`, { playerId: p.id });
              }}>Dar de baja</button>
            </section>
          )}
        </aside>
      </div>
      <section className="panel">
        <h2>Estadísticas</h2>
        <div className="scroll">
          <table className="grid">
            <thead><tr><th className="l">Temporada</th><th className="l">Equipo</th><th className="r">PJ</th><th className="r">Pts</th><th className="r">Reb</th><th className="r">Ast</th><th className="r">Val</th><th className="r">T2 %</th><th className="r">T3 %</th><th className="r">TL %</th></tr></thead>
            <tbody>
              <tr className="starter">
                <td className="l">{state.season}-{(state.season + 1) % 100} (actual)</td><td className="l">{p.teamShort ?? '—'}</td>
                <td className="r">{p.gp}</td><td className="r">{p.pts}</td><td className="r">{p.reb}</td><td className="r">{p.ast}</td><td className="r">{p.pir}</td>
                <td className="r">{p.shooting.fg2 ?? '—'}</td><td className="r">{p.shooting.fg3 ?? '—'}</td><td className="r">{p.shooting.ft ?? '—'}</td>
              </tr>
              {p.history.slice().reverse().map(h => (
                <tr key={h.season + h.teamShort}>
                  <td className="l">{h.season}-{(h.season + 1) % 100}</td><td className="l">{h.teamShort}</td>
                  <td className="r">{h.gp}</td><td className="r">{h.pts}</td><td className="r">{h.reb}</td><td className="r">{h.ast}</td><td className="r">{h.pir}</td>
                  <td /><td /><td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
