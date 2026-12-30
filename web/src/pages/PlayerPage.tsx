import { useState } from 'react';
import { visibleById } from '../history';
import './Team.css';
import { api, LEAGUE_NAME, licenseName, longDate, money, NAT, type PlayerDetail, metres, seasonText } from '../api';
import { useGame } from '../App';
import { PortraitPicker } from './PortraitPicker';
import { Attr, Condition, Knowledge, Loading, Trend, useChange, useLoad, useSort } from './shared';
import { NegotiationPanel, ShortlistButton } from './Negotiation';
import { ApproachPanel, LendPanel, LoanStatus } from './Approach';
import { addToCompare } from './Compare';
import { Radar } from './Radar';
import { PlayerGames, RatingTrack } from './PlayerGames';
import { MoodBar, MoodFactors, TalkPanel } from './LockerRoom';

export function PlayerPage({ id }: { id: string }) {
  // Desde el buzón se llega con el club que lo pide cedido (#/jugador/ID?ceder=CLUB)
  const [wanted] = useState(() => new URLSearchParams(location.hash.split('?')[1] ?? '').get('ceder') ?? undefined);
  const [lend, setLend] = useState(false), [faces, setFaces] = useState(false);
  useChange(() => { setLend(false); if (wanted) setTimeout(() => visibleById('ceder')?.scrollIntoView({ block: 'start' }), 400); }, [id, wanted]);
  const { saveId, state, refresh, notify } = useGame();
  const { data: p, error, reload } = useLoad<PlayerDetail>(`/api/saves/${saveId}/players/${id}`, [state.date]);
  const naturalize = async (route: 'residencia' | 'carta') => {
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/players/${id}/naturalize`, { route }); notify(r.message); reload(); refresh(); }
    catch (e) { notify((e as Error).message); }
  };
  if (!p) return <Loading error={error} />;
  const mine = p.teamId === state.club!.id;
  const free = p.teamId === null && !p.abroad;
  const scout = async () => {
    try {
      const r = await api.post<{ message: string }>(`/api/saves/${saveId}/scouting/assign`, { kind: 'player', targetId: p.id });
      notify(r.message, { label: 'Ver ojeadores', to: 'ojeo' });
      reload();
    } catch (e) { notify((e as Error).message, { label: 'Ver ojeadores', to: 'ojeo' }); }
  };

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
        {p.portrait ? <img className="profile-avatar photo" src={p.portrait} alt="" /> : (
          <svg className="profile-avatar" viewBox="0 0 80 80" aria-hidden="true">
            <circle cx="40" cy="40" r="40" fill="#43586d" />
            <circle cx="40" cy="29" r="16" fill="#dbe4ed" />
            <path d="M10 65Q15 49 29 47Q40 61 51 47Q65 49 70 65Q40 94 10 65" fill="#dbe4ed" />
            <path d="M21 54L28 50Q40 65 52 50L59 54L55 76Q40 83 25 76Z" fill="var(--club)" />
          </svg>
        )}
        <div className="row-between"><h1>{p.name}</h1><span className="head-actions"><button className="btn" onClick={() => addToCompare(p.id)}>Comparar</button>{p.portraitChange && <button className="btn" aria-expanded={faces} aria-controls="retratos" onClick={() => setFaces(!faces)}>Cambiar retrato</button>}{!mine && <ShortlistButton playerId={p.id} on={p.shortlisted} onChange={reload} />}</span></div>
        <p className="muted">
          {p.dorsal != null ? `#${p.dorsal}. ` : ''}{p.positionLong}, {p.age} años, {metres(p.heightCm)} m. {p.country ?? NAT[p.nationality]}{state.country.id !== 'esp' ? ` (${licenseName(p.license, state.country).toLowerCase()})` : p.nationality !== 'ESP' ? ` (${NAT[p.nationality].toLowerCase()})` : ''}{p.homegrown ? ', jugador de formación' : ''}.
          {' '}{p.abroad ? <>{p.abroad.name} ({p.abroad.country})</> : p.teamShort ? <a href={mine && p.youth ? '#/cantera' : '#/club/' + p.teamId}>{p.youth && p.filial?.team ? p.filial.team : p.teamShort}</a> : 'Agente libre'}.
          {p.youth && p.linked && ' Entrena con el primer equipo.'}{p.filial?.debut && ` Debutó con el primer equipo el ${longDate(p.filial.debut)}.`}
        </p>
      </div>
      {faces && p.portraitChange && <PortraitPicker id={p.id} name={p.name} onChange={reload} onClose={() => setFaces(false)} />}
      <div className="player-grid">
        <div className="player-main">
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
        <div className="player-two">
          {p.profile && (
            <section className="panel">
              <div className="row-between"><h2>Cómo juega</h2><strong>{p.profile.style}</strong></div>
              <Radar axes={p.profile.axes} name={p.name} />
              <ul className="tend">{p.profile.tendencies.map(t => <li key={t.label}><span>{t.label}</span><b>{t.text}</b></li>)}</ul>
            </section>
          )}
          <div className="player-stack">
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
          {p.mood && p.talk && (
            <section className="panel pl-mood">
              <h2>Estado de ánimo</h2>
              <MoodBar mood={p.mood} />
              <MoodFactors list={p.mood.factors} />
              <details>
                <summary>Hablar con él</summary>
                <TalkPanel playerId={p.id} name={p.name} talk={p.talk} onDone={reload} />
              </details>
              <p className="small"><a href="#/vestuario">Ir al vestuario</a></p>
            </section>
          )}
          {(p.traits || p.squadRole) && (
            <section className="panel">
              <h2>Personalidad y rol</h2>
              {p.traits ? (
                p.traits.length ? (
                  <ul className="trait-list">
                    {p.traits.map(t => <li key={t.key}><span className={'trait ' + (t.good ? 'good' : 'bad')}>{t.label}</span><small>{t.text}</small></li>)}
                  </ul>
                ) : <p className="muted small">Sin rasgos de personalidad destacados.</p>
              ) : null}
              {p.squadRole && (
                <p className="small">Rol en la plantilla: <strong>{p.squadRole.label}</strong> (unos {p.squadRole.minutes} minutos).
                  {' '}{p.squadRole.recent.length ? `Últimos partidos: ${p.squadRole.recent.join(', ')} min.` : 'Aún no ha jugado.'} <a href="#/tactica">Cambiar roles</a></p>
              )}
            </section>
          )}
          {!p.traits && !p.own && <section className="panel"><h2>Personalidad</h2><p className="muted small">Hace falta conocerle mejor (ojeo) para saber cómo es.</p></section>}
          </div>
        </div>
        <PlayerGames log={p.log} />
        <section className="panel pl-stats">
          <h2>Estadísticas por temporada</h2>
          <div className="scroll">
            <SeasonTable rows={[
              { season: state.season, current: true, team: p.teamShort ?? '—', gp: p.gp, min: p.min, pts: p.pts, reb: p.reb, ast: p.ast, pir: p.pir, fg2: p.shooting.fg2, fg3: p.shooting.fg3, ft: p.shooting.ft },
              ...(p.filial?.season ? [{ ...p.filial.season, season: state.season, current: true, team: p.filial.team ?? 'Filial' }] : []),
              ...p.history.slice().reverse().map(h => ({ season: h.season, current: false, team: h.teamShort === 'ACB' ? 'Liga Endesa' : h.teamShort + (h.league && h.league !== state.leagues[0].id ? ` (${LEAGUE_NAME[h.league] ?? h.league})` : ''), gp: h.gp, min: h.min ?? null, pts: h.pts, reb: h.reb, ast: h.ast, pir: h.pir, fg2: h.fg2 ?? null, fg3: h.fg3 ?? null, ft: h.ft ?? null })),
              ...(p.filial?.history ?? []).map(h => ({ ...h, current: false, team: h.team || 'Filial', fg2: null, fg3: null, ft: null })),
            ].filter(r => r.gp > 0 || !p.filial || r.team !== (p.teamShort ?? '—')).sort((a, b) => b.season - a.season)} />
          </div>
        </section>
        {p.awards && p.awards.length > 0 && (
          <section className="panel">
            <h2>Premios</h2>
            <ul className="plain">
              {p.awards.map((a, i) => <li key={i}><strong>{a.label}</strong> {seasonText(a.season)}<br /><small className="muted">{a.detail}</small></li>)}
            </ul>
          </section>
        )}
        </div>
        <aside>
          <div className="pl-nego">
          {p.wantsOut && <p className="tr-explain warn"><strong>Quiere marcharse</strong> desde el {new Date(p.wantsOut).toLocaleDateString('es-ES')}. Si recupera la moral, cambiará de idea.</p>}
          {mine && p.youth && <p className="tr-explain">Juega en el filial. En la <a href="#/cantera">cantera</a> decides sus minutos y si entrena con el primer equipo o sube ya.</p>}
          {p.temporary && <p className="tr-explain">Contrato temporal hasta el {new Date(p.temporary).toLocaleDateString('es-ES')}.</p>}
          {p.own && p.loan && <LoanStatus playerId={p.id} name={p.name} negotiating={!!p.negotiating} onDone={reload} />}
          {(free || (mine && p.years === 1 && !p.youth && !p.loan && !p.temporary && !p.nextClub)) && (
            <NegotiationPanel key={p.id + (mine ? 'r' : 'f')} playerId={p.id} name={p.name} mode={mine ? 'renew' : free ? 'free' : 'transfer'} transfer={p.transfer} onDone={reload} />
          )}
          {!mine && !free && p.youth && <section className="panel"><h2>Fichar</h2><p className="muted">Es del filial de su club y no está en venta. Si no le suben al primer equipo, quedará libre al cumplir la edad.</p></section>}
          {mine && p.nextClub && <section className="panel"><h2>Se va en verano</h2><p>Ha firmado con {p.nextClub} para la próxima temporada. Hasta junio sigue a tus órdenes.</p></section>}
          {!mine && !free && !p.youth && !(p.own && p.loan) && p.transfer && (
            <ApproachPanel key={p.id + 'a'} playerId={p.id} name={p.name} transfer={p.transfer} negotiating={!!p.negotiating} next={false} onDone={reload} />
          )}
          </div>
          <section className="panel pl-summary">
            <h2>Resumen</h2>
            <dl className="facts">
              <div><dt>Media</dt><dd><Attr v={p.rating} /></dd></div>
              <div><dt>Proyección</dt><dd>{p.potential}</dd></div>
              {p.seasonChange != null && <div><dt>Evolución esta temporada</dt><dd className={p.seasonChange > 0.05 ? 'pos-n' : p.seasonChange < -0.05 ? 'neg' : ''}>{p.seasonChange > 0 ? '+' : ''}{p.seasonChange.toLocaleString('es-ES')} de media</dd></div>}
              <div><dt>Estado físico</dt><dd><Condition v={p.condition} injury={p.injury} /></dd></div>
              <div><dt>Forma</dt><dd><Trend v={p.form} label={p.formLabel} /></dd></div>
              {p.own && <div><dt>Relación con el entrenador</dt><dd>{p.rapport >= 75 ? 'Excelente' : p.rapport >= 55 ? 'Buena' : p.rapport >= 35 ? 'Fría' : 'Mala'}</dd></div>}
              {p.recentPir.length > 0 && <div><dt>Últimas valoraciones</dt><dd className="recent">{p.recentPir.map((v, i) => <span key={i} className={v >= 15 ? 'hi' : v < 5 ? 'lo' : ''}>{v}</span>)}</dd></div>}
              <div><dt>Contrato</dt><dd>{p.salary ? `${money(p.salary)} por temporada, ${p.years} ${p.years === 1 ? 'temporada' : 'temporadas'}` : 'Sin contrato'}{p.deal?.option && p.deal.option !== 'none' ? ` (+1 a elección del ${p.deal.option === 'club' ? 'club' : 'jugador'}${p.deal.optionExercised ? ', ejercida' : ''})` : ''}</dd></div>
              {p.deal?.role && <div><dt>Rol prometido</dt><dd>{p.deal.roleLabel} (unos {p.deal.roleMinutes} min; juega {p.gp ? (p.min ?? 0) : 0})</dd></div>}
              {p.deal && (p.deal.bonusPlayoffs > 0 || p.deal.bonusTitle > 0) && <div><dt>Bonus</dt><dd>{[p.deal.bonusPlayoffs ? `${money(p.deal.bonusPlayoffs)} por playoffs` : '', p.deal.bonusTitle ? `${money(p.deal.bonusTitle)} por título` : ''].filter(Boolean).join(', ')}</dd></div>}
              {p.clause != null && <div><dt>Cláusula</dt><dd>{money(p.clause)}</dd></div>}
              <div><dt>Valor de mercado</dt><dd>{p.marketSalary != null ? `${money(p.marketSalary)} al año` : 'Sin informe'}</dd></div>
            </dl>
          </section>
          <RatingTrack track={p.track} />
          {p.naturalization && (
            <section className="panel">
              <h2>Nacionalidad</h2>
              <p className="small">Extracomunitario: ocupa una de las {2} plazas de la convocatoria. Lleva {p.naturalization.years} {p.naturalization.years === 1 ? 'temporada' : 'temporadas'} en España.</p>
              {p.naturalization.process ? (
                <p>Trámite en curso ({p.naturalization.process.route === 'carta' ? 'carta de naturaleza' : 'por residencia'}): se resuelve hacia el {new Date(p.naturalization.process.until).toLocaleDateString('es-ES')}.</p>
              ) : p.naturalization.failed ? (
                <p className="muted">Este año ya se le denegó: se podrá intentar la temporada que viene.</p>
              ) : (
                <ul className="nat-routes">
                  {(['residencia', 'carta'] as const).map(k => {
                    const r = p.naturalization!.routes[k];
                    return (
                      <li key={k}>
                        <div><strong>{r.label}</strong><small className="muted">{Math.round(r.days / 30)} meses, {Math.round(r.cost / 1000)} mil €, {r.chance >= 0.9 ? 'casi segura' : `suele salir ${Math.round(r.chance * 10)} de cada 10 veces`}</small>{!r.ok && <small>{r.why}</small>}</div>
                        <button className="btn" disabled={!r.ok} onClick={() => naturalize(k)}>Iniciar trámite</button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="muted small">Al conseguirla deja de ser extracomunitario y puede jugar con España como nacionalizado (solo uno por convocatoria).</p>
            </section>
          )}
          {mine && p.market && !p.loan && (
            <section className="panel">
              <h2>Mercado</h2>
              <p>Interés de otros clubes: <strong className={'interest i-' + p.market.level}>{INTEREST[p.market.level]}</strong>
                {p.market.clubs.length > 0 && <span className="muted"> ({p.market.clubs.join(', ')})</span>}</p>
              <p className="muted small">
                {p.market.listed
                  ? `En la lista de transferibles desde el ${new Date(p.market.since!).toLocaleDateString('es-ES')}. Las ofertas llegan al buzón; si nadie se interesa, solo queda rescindir.`
                  : p.market.level === 'ninguno'
                    ? 'Ahora mismo ningún club lo querría: por nivel, edad o sueldo. Ponerlo como transferible probablemente no traiga ofertas.'
                    : 'Ponerlo como transferible atrae ofertas más a menudo, aunque más bajas. Si es un talento, pueden llegar ofertas aunque no esté en venta.'}
              </p>
              <button className="btn" onClick={() => act(`/api/saves/${saveId}/players/${p.id}/listed`, { on: !p.market!.listed })}>
                {p.market.listed ? 'Quitar de transferibles' : 'Poner como transferible'}
              </button>
            </section>
          )}
          {mine && !p.loan && !p.temporary && (
            <section className="panel" id="ceder">
              <h2>Cederlo</h2>
              {lend || wanted ? <LendPanel playerId={p.id} name={p.name} initial={wanted} onDone={reload} />
                : <><p className="muted small">Para que juegue en otro club hasta final de temporada. Se negocian los minutos, quién paga su sueldo, una compra al acabar y si lo puedes recuperar.</p><button className="btn" onClick={() => setLend(true)}>Buscar club</button></>}
            </section>
          )}
          {mine && !p.loan && !p.youth && (
            <section className="panel">
              <h2>Dar de baja</h2>
              <p className="muted">{p.temporary ? 'Se paga lo que le falta de contrato' : 'Se paga la mitad de lo que queda de contrato'}: {money(p.market?.releaseCost ?? 0)}.</p>
              <button className="btn danger" onClick={() => {
                if (confirm(`¿Dar de baja a ${p.name}? Se pagará la indemnización y quedará libre.`)) act(`/api/saves/${saveId}/release`, { playerId: p.id });
              }}>Dar de baja</button>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

const INTEREST: Record<string, string> = { ninguno: 'ninguno', bajo: 'bajo', medio: 'medio', alto: 'alto' };

const dec = (v: number | string | null) => (v == null ? '—' : String(v).replace('.', ','));

interface SeasonRow { season: number; current: boolean; team: string; gp: number; min: number | null; pts: number; reb: number; ast: number; pir: number; fg2: number | string | null; fg3: number | string | null; ft: number | string | null }

/** Estadísticas por temporada, ordenables por columna */
function SeasonTable({ rows }: { rows: SeasonRow[] }) {
  const s = useSort(rows);
  const num = (v: number | string | null) => (v == null ? null : typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')));
  return (
    <table className="grid">
      <thead><tr>
        {s.th('Temporada', 'season', r => r.season, 'l')}{s.th('Equipo', 'team', r => r.team, 'l')}{s.th('PJ', 'gp', r => r.gp)}{s.th('Min', 'min', r => r.min)}{s.th('Pts', 'pts', r => r.pts)}
        {s.th('Reb', 'reb', r => r.reb)}{s.th('Ast', 'ast', r => r.ast)}{s.th('Val', 'pir', r => r.pir)}{s.th('T2 %', 'fg2', r => num(r.fg2))}{s.th('T3 %', 'fg3', r => num(r.fg3))}{s.th('TL %', 'ft', r => num(r.ft))}
      </tr></thead>
      <tbody>
        {s.rows.map(r => (
          <tr key={r.season + r.team + r.current} className={r.current ? 'starter' : ''}>
            <td className="l">{r.season}-{(r.season + 1) % 100}{r.current && ' (actual)'}</td><td className="l">{r.team}</td>
            <td className="r">{r.gp}</td><td className="r">{dec(r.min)}</td><td className="r">{dec(r.pts)}</td><td className="r">{dec(r.reb)}</td><td className="r">{dec(r.ast)}</td><td className="r">{dec(r.pir)}</td>
            <td className="r">{dec(r.fg2)}</td><td className="r">{dec(r.fg3)}</td><td className="r">{dec(r.ft)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
