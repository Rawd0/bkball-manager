import { type KeyboardEvent, useState } from 'react';
import { replaceHash, visibleById } from '../history';
import './Team.css';
import './PlayerPage.css';
import { api, dayText, licenseName, longDate, money, NAT, type PlayerDetail, metres } from '../api';
import { useGame } from '../App';
import { PortraitPicker } from './PortraitPicker';
import { Attr, Condition, Knowledge, Loading, PlayerAvatar, Shape, Trend, useChange, useLoad } from './shared';
import { NegotiationPanel, ShortlistButton } from './Negotiation';
import { ApproachPanel, LendPanel, LoanStatus } from './Approach';
import { addToCompare } from './Compare';
import { Radar } from './Radar';
import { Conversion } from './Conversion';
import { Projection } from './Projection';
import { RatingTrack } from './PlayerGames';
import { MoodBar, MoodFactors, TalkPanel } from './LockerRoom';
import { CareerTab, InjuriesTab } from './PlayerCareer';

const TABS = [['atributos', 'Atributos'], ['personal', 'Personal'], ['contrato', 'Contrato'], ['historial', 'Historial'], ['lesiones', 'Lesiones']] as const;
type Tab = (typeof TABS)[number][0];

export function PlayerPage({ id }: { id: string }) {
  // Desde el buzón se llega con el club que lo pide cedido (#/jugador/ID?ceder=CLUB)
  const [wanted] = useState(() => new URLSearchParams(location.hash.split('?')[1] ?? '').get('ceder') ?? undefined);
  const [lend, setLend] = useState(false), [faces, setFaces] = useState(false);
  // La pestaña va en la dirección: los avisos llevan a la que toca y, al recargar, sigue abierta
  const [tab, setTab] = useState<Tab>(() => { const v = new URLSearchParams(location.hash.split('?')[1] ?? '').get('ver'); return wanted ? 'contrato' : TABS.some(([k]) => k === v) ? v as Tab : 'atributos'; });
  const open = (t: Tab) => { setTab(t); replaceHash(`#/jugador/${id}${t === 'atributos' ? '' : '?ver=' + t}`); };
  useChange(() => { setLend(false); if (wanted) setTimeout(() => visibleById('ceder')?.scrollIntoView({ block: 'start' }), 400); }, [id, wanted]);
  const { saveId, state, refresh, notify } = useGame();
  const { data: p, error, reload } = useLoad<PlayerDetail>(`/api/saves/${saveId}/players/${id}`, [state.date]);
  // Al cambiar de pestaña, datos al día: lo que se haya hecho en Contrato (empezar a negociar, por ejemplo) se ve en las demás
  useChange(reload, [tab]);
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

  const plan = async () => {
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/planner`, { playerId: p.id, move: { do: 'fichar', from: free ? 0 : 1, years: 2 } }); notify(r.message || `${p.name} ya estaba en el plan.`, { label: 'Ver el planificador', to: 'planificador' }); }
    catch (e) { notify((e as Error).message, { label: 'Ver el planificador', to: 'planificador' }); }
  };
  const act = async (url: string, body: unknown) => {
    try {
      const r = await api.post<{ ok: boolean; message: string }>(url, body);
      notify(r.message);
      if (r.ok) { await refresh(); reload(); }
    } catch (e) { notify((e as Error).message); }
  };

  const renewable = mine && p.years === 1 && !p.youth && !p.loan && !p.temporary && !p.nextClub;
  const buyable = !mine && !free && !p.youth && !(p.own && p.loan) && !!p.transfer;
  const deal = p.negotiating && (free || renewable || buyable) ? 'Seguir negociando' : free ? 'Negociar con él' : renewable ? 'Renovar' : buyable ? 'Fichar' : null;
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = TABS.findIndex(([k]) => k === tab), next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
    e.preventDefault(); open(next); visibleById('ficha-' + next)?.focus();
  };

  return (
    <div className="player">
      <div className="page-head">
        {p.portrait ? <PlayerAvatar className="profile-avatar photo" portrait={p.portrait} /> : (
          <svg className="profile-avatar" viewBox="0 0 80 80" aria-hidden="true">
            <circle cx="40" cy="40" r="40" fill="#43586d" />
            <circle cx="40" cy="29" r="16" fill="#dbe4ed" />
            <path d="M10 65Q15 49 29 47Q40 61 51 47Q65 49 70 65Q40 94 10 65" fill="#dbe4ed" />
            <path d="M21 54L28 50Q40 65 52 50L59 54L55 76Q40 83 25 76Z" fill="var(--club)" />
          </svg>
        )}
        <div className="row-between"><h1>{p.name}</h1><span className="head-actions">{deal && tab !== 'contrato' && <button className="btn primary" onClick={() => open('contrato')}>{deal}</button>}<button className="btn" onClick={() => addToCompare(p.id)}>Comparar</button>{p.portraitChange && <button className="btn" aria-expanded={faces} aria-controls="retratos" onClick={() => setFaces(!faces)}>Cambiar retrato</button>}{!mine && !p.own && !p.youth && <button className="btn" onClick={plan}>Al planificador</button>}{!mine && <ShortlistButton playerId={p.id} on={p.shortlisted} onChange={reload} />}</span></div>
        <p className="muted">
          {p.dorsal != null ? `#${p.dorsal}. ` : ''}{p.positionLong}, {p.age} años, {metres(p.heightCm)} m. {p.country ?? NAT[p.nationality]}{state.country.id !== 'esp' ? ` (${licenseName(p.license, state.country).toLowerCase()})` : p.license === 'JFL' ? ', jugador de formación' : ` (${licenseName(p.license, state.country).toLowerCase()})`}.
          {' '}{p.abroad ? <>{p.abroad.name} ({p.abroad.country})</> : p.teamShort ? <a href={mine && p.youth ? '#/cantera' : '#/club/' + p.teamId}>{p.youth && p.filial?.team ? p.filial.team : p.teamShort}</a> : 'Agente libre'}.
          {p.youth && p.linked && ' Entrena con el primer equipo.'}{p.filial?.debut && ` Debutó con el primer equipo el ${longDate(p.filial.debut)}.`}
        </p>
      </div>
      {faces && p.portraitChange && <PortraitPicker id={p.id} name={p.name} onChange={reload} onClose={() => setFaces(false)} />}
      <dl className="pl-strip">
        <div><dt>Media</dt><dd><Attr v={p.rating} /></dd></div>
        <div><dt>Proyección</dt><dd>{p.potential}</dd></div>
        <div><dt>Frescura</dt><dd><Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} /></dd></div>
        <div><dt>Forma física</dt><dd><Shape p={p} /></dd></div>
        <div><dt>Racha</dt><dd><Trend v={p.form} label={p.formLabel} /></dd></div>
        {p.seasonChange != null && <div><dt>Esta temporada</dt><dd className={p.seasonChange > 0.05 ? 'pos-n' : p.seasonChange < -0.05 ? 'neg' : ''}>{p.seasonChange > 0 ? '+' : ''}{p.seasonChange.toLocaleString('es-ES')} de media</dd></div>}
        {p.recentPir.length > 0 && <div><dt>Últimas valoraciones</dt><dd className="recent">{p.recentPir.map((v, i) => <span key={i} className={v >= 15 ? 'hi' : v < 5 ? 'lo' : ''}>{v}</span>)}</dd></div>}
      </dl>
      <div className="tabs pl-tabs" role="tablist" aria-label={`Ficha de ${p.name}`} onKeyDown={keys}>
        {TABS.map(([k, l]) => (
          <button key={k} id={'ficha-' + k} role="tab" aria-selected={tab === k} aria-controls="ficha" tabIndex={tab === k ? 0 : -1} className={tab === k ? 'on' : ''} onClick={() => open(k)}>
            {l}{k === 'lesiones' && p.injury ? <span className="dot" role="img" aria-label="De baja ahora" /> : k === 'contrato' && (p.negotiating || p.wantsOut) ? <span className="dot" role="img" aria-label="Pendiente" /> : null}
          </button>
        ))}
      </div>
      <div id="ficha" role="tabpanel" aria-label={TABS.find(([k]) => k === tab)![1]} className={'pl-tab t-' + tab}>
      {tab === 'atributos' && (
        <>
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
                {p.convert && <Conversion id={p.id} name={p.name} youth={p.youth} rating={Math.round(p.ratingRaw / 5)} c={p.convert} onChange={reload} />}
              </>
            ) : <p className="muted small">Hace falta ojearle más para saber en qué otros puestos puede jugar. Su posición natural: {p.positionLong.toLowerCase()}.</p>}
          </section>
          {p.outlook && p.age < 29 && <Projection o={p.outlook} name={p.name} />}
          <RatingTrack track={p.track} />
          </div>
        </div>
        </>
      )}
      {tab === 'personal' && (
        <div className="player-two">
          <div className="player-stack">
          <section className="panel">
            <h2>Datos personales</h2>
            <dl className="facts">
              <div><dt>Edad</dt><dd>{p.age} años</dd></div>
              <div><dt>Nacionalidad</dt><dd>{p.country ?? NAT[p.nationality]}</dd></div>
              {p.naturalized && <div><dt>Selección</dt><dd>Puede jugar con {p.naturalized}</dd></div>}
              <div><dt>Licencia</dt><dd>{licenseName(p.license, state.country)}</dd></div>
              <div><dt>Formación</dt><dd>{p.homegrown ? 'Cuenta como jugador de formación' : p.formedIn ? `Se formó en ${p.formedIn}` : 'No cuenta como jugador de formación'}</dd></div>
              <div><dt>Altura</dt><dd>{metres(p.heightCm)} m</dd></div>
              <div><dt>Puesto</dt><dd>{p.positionLong}</dd></div>
              {p.dorsal != null && <div><dt>Dorsal</dt><dd>{p.dorsal}</dd></div>}
              <div><dt>Club</dt><dd>{p.abroad ? <a href={'#/club/' + p.abroad.clubId}>{p.abroad.name}</a> : p.teamId ? <a href={'#/club/' + p.teamId}>{p.teamName}</a> : 'Agente libre'}</dd></div>
              {p.loanFrom && <div><dt>Cedido por</dt><dd>{p.loanFrom}</dd></div>}
              {p.joined && <div><dt>Llegó al club</dt><dd>{dayText(p.joined)}</dd></div>}
              {p.academy && <div><dt>Cantera</dt><dd>{p.academy}</dd></div>}
              {p.filial?.debut && <div><dt>Debut con el primer equipo</dt><dd>{longDate(p.filial.debut)}</dd></div>}
            </dl>
          </section>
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
          </div>
          <div className="player-stack">
          {(p.traits || !p.own) && (
            <section className="panel">
              <h2>Carácter</h2>
              {!p.traits ? <p className="muted">Hace falta conocerle mejor (ojeo) para saber cómo es.</p> : p.traits.length ? (
                <ul className="trait-list">
                  {p.traits.map(t => <li key={t.key}><span className={'trait ' + (t.good ? 'good' : 'bad')}>{t.label}</span><small>{t.text}</small></li>)}
                </ul>
              ) : <p className="muted">Sin rasgos de personalidad destacados.</p>}
              {p.own && <p className="small">Relación contigo: <strong>{p.rapport >= 75 ? 'excelente' : p.rapport >= 55 ? 'buena' : p.rapport >= 35 ? 'fría' : 'mala'}</strong></p>}
            </section>
          )}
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
          </div>
        </div>
      )}
      {tab === 'contrato' && (
      <div className="pl-contract">
        <div className="player-stack">
          <section className="panel pl-summary">
            <h2>Contrato</h2>
            {p.salary && p.contractEnd ? (
            <dl className="facts">
              <div><dt>Salario</dt><dd>{money(p.salary)} por temporada</dd></div>
              <div><dt>Termina</dt><dd>{dayText(p.contractEnd)}</dd></div>
              {!p.temporary && <div><dt>Duración</dt><dd>{p.years === 1 ? 'Última temporada' : `${p.years} temporadas, contando esta`}</dd></div>}
              {p.signedOn && <div><dt>Firmado</dt><dd>{dayText(p.signedOn)}</dd></div>}
              <div><dt>Cláusula de rescisión</dt><dd>{p.clause != null ? <>{money(p.clause)}{mine && !p.clauseAgreed && <small className="muted"> (sin pactar: sale de su sueldo y sus años)</small>}</> : 'No tiene'}</dd></div>
              {p.deal && <div><dt>Año opcional</dt><dd>{p.deal.option === 'none' ? 'No tiene' : `Uno más, a elección del ${p.deal.option === 'club' ? 'club' : 'jugador'}${p.deal.optionExercised ? ' (ya ejercido)' : ''}`}</dd></div>}
              {p.deal && <div><dt>Bonus</dt><dd>{[p.deal.bonusPlayoffs ? `${money(p.deal.bonusPlayoffs)} por playoffs` : '', p.deal.bonusTitle ? `${money(p.deal.bonusTitle)} por título` : ''].filter(Boolean).join(', ') || 'No tiene'}</dd></div>}
              {p.deal?.role && <div><dt>Rol prometido</dt><dd>{p.deal.roleLabel} (unos {p.deal.roleMinutes} min; juega {p.gp ? (p.min ?? 0).toLocaleString('es-ES') : 0})</dd></div>}
              {p.loanFrom && <div><dt>Cedido por</dt><dd>{p.loanFrom}</dd></div>}
              {p.nextClub && <div><dt>Próxima temporada</dt><dd>Firmado con {p.nextClub}</dd></div>}
            </dl>
            ) : <p className="muted">No tiene contrato con ningún club.</p>}
          </section>
          <section className="panel">
            <h2>Valor</h2>
            <dl className="facts">
              <div><dt>Sueldo de mercado</dt><dd>{p.marketSalary != null ? `${money(p.marketSalary)} al año` : 'Sin informe'}</dd></div>
              {p.salary && p.marketSalary != null ? <div><dt>Cobra</dt><dd>{payText(p.salary, p.marketSalary)}</dd></div> : null}
              {p.transfer?.value != null && !mine && <div><dt>Valor de traspaso</dt><dd>{money(p.transfer.value)}</dd></div>}
              {mine && !p.youth && !p.loan && p.market && <div><dt>Darle de baja costaría</dt><dd>{money(p.market.releaseCost)}</dd></div>}
            </dl>
          </section>
          {p.squadRole && (
            <section className="panel">
              <h2>Rol en la plantilla</h2>
              <p><strong>{p.squadRole.label}</strong>, unos {p.squadRole.minutes} minutos. {p.squadRole.recent.length ? `Últimos partidos: ${p.squadRole.recent.join(', ')} min.` : 'Aún no ha jugado.'} <a href="#/tactica">Cambiar roles</a></p>
            </section>
          )}
        </div>
        <div className="player-stack">
          <div className="pl-nego">
          {p.wantsOut && <p className="tr-explain warn"><strong>Quiere marcharse</strong> desde el {new Date(p.wantsOut).toLocaleDateString('es-ES')}. Si recupera la moral, cambiará de idea.</p>}
          {mine && p.youth && <p className="tr-explain">Juega en el filial. En la <a href="#/cantera">cantera</a> decides sus minutos y si entrena con el primer equipo o sube ya.</p>}
          {p.temporary && <p className="tr-explain">Contrato temporal hasta el {new Date(p.temporary).toLocaleDateString('es-ES')}.</p>}
          {p.own && p.loan && <LoanStatus playerId={p.id} name={p.name} negotiating={!!p.negotiating} onDone={reload} />}
          {(free || renewable) && (
            <NegotiationPanel key={p.id + (mine ? 'r' : 'f')} playerId={p.id} name={p.name} mode={mine ? 'renew' : free ? 'free' : 'transfer'} transfer={p.transfer} onDone={reload} />
          )}
          {!mine && !free && p.youth && <section className="panel"><h2>Fichar</h2><p className="muted">Es del filial de su club y no está en venta. Si no le suben al primer equipo, quedará libre al cumplir la edad.</p></section>}
          {mine && p.nextClub && <section className="panel"><h2>Se va en verano</h2><p>Ha firmado con {p.nextClub} para la próxima temporada. Hasta junio sigue a tus órdenes.</p></section>}
          {buyable && p.transfer && (
            <ApproachPanel key={p.id + 'a'} playerId={p.id} name={p.name} transfer={p.transfer} negotiating={!!p.negotiating} next={false} onDone={reload} />
          )}
          </div>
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
        </div>
      </div>
      )}
      {tab === 'historial' && <CareerTab p={p} />}
      {tab === 'lesiones' && <InjuriesTab p={p} />}
      </div>
    </div>
  );
}

const INTEREST: Record<string, string> = { ninguno: 'ninguno', bajo: 'bajo', medio: 'medio', alto: 'alto' };
const payText = (salary: number, market: number) => {
  const d = Math.round((salary / market - 1) * 100);
  return Math.abs(d) < 5 ? 'Lo que vale' : d > 0 ? `Un ${d} % más de lo que vale` : `Un ${-d} % menos de lo que vale`;
};
