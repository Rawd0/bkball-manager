import { useState } from 'react';
import { api, longDate, type FixtureView, type State } from '../api';
import { useGame } from '../App';
import { Crest, Loading, PlayerAvatar, useLoad } from './shared';
import './Preseason.css';

interface Club { id: string; name: string; short: string; color: string; foreign?: boolean }
interface Rival { id: string; name: string; short: string; color: string; country: string; diff: number; level: string; home: number | null; away: number }
interface Active {
  active: true; over: boolean; begun: boolean; ready: boolean; today: string; first: string; opening: string; state: string | null;
  plan: { start: string; end: string; weeks: number; focus: string; intensity: string };
  starts: string[]; weeksMax: number; focuses: { key: string; label: string; text: string }[];
  from: { shape: number; fam: number }; now: { shape: number; fam: number }; league: number; money: number; moneyText: string;
  games: (FixtureView & { tournament: boolean; removable: boolean })[]; max: number; days: string[]; rivals: Rival[];
  tournament: { name: string; date: string; removable: boolean; winner: string | null } | null;
  offers: { id: string; name: string; date: string; own: boolean; feeText: string; prizeText: string | null; problem: string | null; teams: Club[] }[];
  report: { date: string; shape: number; fam: number; won: number; lost: number; injured: number; short: string[] } | null;
  players: { id: string; name: string; pos: string; portrait: string | null; shape: number; label: string; load: string; fatigue: number; injury: number | null }[];
}
type View = Active | { active: false; first: string | null };

const add = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const wd = (iso: string) => (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7;
const MONTH = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dm = (d: string) => `${Number(d.slice(8, 10))} ${MONTH[Number(d.slice(5, 7)) - 1]}`;
const long = (d: string) => longDate(d).replace(/,? (de )?\d{4}$/, '');
const cash = (v: number) => `${v < 0 ? 'Cuesta' : 'Deja'} ${Math.round(Math.abs(v) / 1000).toLocaleString('es-ES')} mil €`;
const INTENSITY = [['suave', 'Suave'], ['normal', 'Normal'], ['intensa', 'Intensa']] as const;
const INTENSITY_TEXT: Record<string, string> = {
  suave: 'Pocas lesiones y piernas frescas, pero la forma sube despacio.', normal: 'El punto medio.', intensa: 'La forma sube antes, con más cansancio y más riesgo de lesión.',
};

export function Preseason() {
  const { saveId, state, notify, setGameState } = useGame();
  const url = `/api/saves/${saveId}/preseason`;
  const { data, error, reload } = useLoad<View>(url, [state.date]);
  const [busy, setBusy] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  if (!data) return <Loading error={error} />;
  if (!data.active) return <section className="panel"><h1>Pretemporada</h1><p className="muted">La próxima se prepara en agosto, al empezar el curso.</p></section>;
  const run = async (fn: () => Promise<{ message: string; state: State }>, quiet = false) => {
    setBusy(true);
    try { const r = await fn(); setGameState(r.state); if (!quiet) notify(r.message); reload(); return true; }
    catch (e) { notify((e as Error).message); return false; }
    finally { setBusy(false); }
  };
  const p = data, plan = (body: object) => void run(() => api.put(url, body), true);
  return (
    <div className="pre">
      <div className="page-head row-between">
        <div>
          <h1>Pretemporada</h1>
          <p className="muted">{p.over ? `Terminó el ${long(add(p.first, -1))}.` : `El primer partido oficial es el ${long(p.first)}. Hasta entonces se decide con qué forma empieza el equipo.`}</p>
        </div>
        {!p.over && !p.games.length && !p.tournament && <button className="btn primary" disabled={busy} onClick={() => run(() => api.post(url + '/auto'))}>Que la prepare mi ayudante</button>}
      </div>

      <section className="panel pre-sum" aria-label="Cómo va el equipo">
        <Progress label="Forma física media" from={p.from.shape} now={p.now.shape} text={`Los demás equipos de tu liga: ${p.league} %. Para empezar bien, unos 75 %.`} />
        <Progress label="Dominio del sistema" from={p.from.fam} now={p.now.fam} text="Sube con los días de táctica y los amistosos." />
        <dl>
          <div><dt>Partidos</dt><dd>{p.games.filter(g => g.result).length} jugados de {p.games.length}</dd></div>
          <div><dt>Dinero</dt><dd className={p.money < 0 ? 'neg' : ''}>{p.moneyText}</dd></div>
        </dl>
      </section>

      <div className="pre-two">
        <section className="panel">
          <h2>Calendario</h2>
          <Days p={p} day={day} onDay={d => setDay(day === d ? null : d)} />
          {!p.over && <p className="muted small">{p.days.length && p.games.length < p.max ? 'Pulsa un día con borde para poner un amistoso.' : p.games.length >= p.max ? `Ya están los ${p.max} partidos que caben.` : 'No quedan días libres para más amistosos.'} Hacen falta cinco días de trabajo antes del primero y uno libre entre partidos.</p>}
          {day && !p.over && p.days.includes(day) && <NewFriendly key={day} p={p} day={day} busy={busy} onClose={() => setDay(null)} onAdd={async (rivalId, home) => { if (await run(() => api.post(url + '/friendly', { rivalId, date: day, home }))) setDay(null); }} />}
          {p.games.length > 0 && (
            <ul className="pre-games">
              {p.games.map(g => {
                const home = g.home.id === state.club!.id, rival = home ? g.away : g.home, r = g.result, us = r && (home ? r.home : r.away), them = r && (home ? r.away : r.home);
                return (
                  <li key={g.id}>
                    <time>{dm(g.date)}</time>
                    <span className="pre-vs"><Crest club={rival} size="xs" /><span><a href={'#/club/' + rival.id}>{rival.name}</a><small>{g.tournament ? g.label : home ? 'Amistoso en casa' : 'Amistoso fuera'}</small></span></span>
                    {r ? <a className={us! > them! ? 'pre-res won' : 'pre-res lost'} href={'#/partido/' + r.gameId}>{us}-{them}</a>
                      : g.removable ? <button className="link danger" disabled={busy} onClick={() => run(() => api.del(`${url}/friendly/${g.id}`))}>Anular</button> : <span className="muted small">Por jugar</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel pre-plan">
          <h2>Plan de trabajo</h2>
          <div className="pre-dates">
            <label><span>Vuelta de vacaciones</span>
              {p.begun ? <b>{long(p.plan.start)}</b> : (
                <select value={p.plan.start} disabled={busy} onChange={e => plan({ start: e.target.value })}>{p.starts.map(d => <option key={d} value={d}>{long(d)}</option>)}</select>
              )}
            </label>
            <div>
              <span id="pre-weeks">Semanas de trabajo</span>
              <div className="tabs" role="radiogroup" aria-labelledby="pre-weeks">
                {Array.from({ length: p.weeksMax }, (_, i) => i + 1).map(n => <button key={n} role="radio" aria-checked={p.plan.weeks === n} className={p.plan.weeks === n ? 'on' : ''} disabled={busy || p.over} onClick={() => plan({ weeks: n })}>{n}</button>)}
              </div>
            </div>
          </div>
          <p className="muted small">Del {long(p.plan.start)} al {long(p.plan.end)}. Volver antes da más forma y más rodaje; unos días más de vacaciones quitan el cansancio de quien jugó mucho el año pasado y suben algo la moral.</p>
          <div className="choice-list" role="radiogroup" aria-label="En qué centrarse">
            {p.focuses.map(f => (
              <label key={f.key} className={'choice' + (p.plan.focus === f.key ? ' on' : '')}>
                <input type="radio" name="pre-focus" checked={p.plan.focus === f.key} disabled={busy || p.over} onChange={() => plan({ focus: f.key })} />
                <span><strong>{f.label}</strong><small>{f.text}</small></span>
              </label>
            ))}
          </div>
          <div className="pre-int">
            <span id="pre-int">Carga</span>
            <div className="tabs" role="radiogroup" aria-labelledby="pre-int">
              {INTENSITY.map(([k, l]) => <button key={k} role="radio" aria-checked={p.plan.intensity === k} className={p.plan.intensity === k ? 'on' : ''} disabled={busy || p.over} onClick={() => plan({ intensity: k })}>{l}</button>)}
            </div>
            <small className="muted">{INTENSITY_TEXT[p.plan.intensity]}</small>
          </div>
          <p className="muted small">Los días que tengas fijados en tu plan semanal de <a href="#/entrenamiento">Entrenamiento</a> mandan sobre este plan.</p>
        </section>
      </div>

      {(p.tournament || p.offers.length > 0) && (
        <section className="panel">
          <h2>Torneo</h2>
          {p.tournament ? (
            <p>{p.tournament.winner ? `${p.tournament.name}: ganó ${p.tournament.winner}.` : `Jugamos el ${p.tournament.name} el ${long(p.tournament.date)} y el día siguiente.`} {p.tournament.removable && !p.over && <button className="link danger" disabled={busy} onClick={() => run(() => api.del(url + '/tournament'))}>No ir</button>}</p>
          ) : (
            <>
              <p className="muted small">Cuatro equipos, semifinal el sábado y final o tercer puesto el domingo. Puedes jugar uno.</p>
              <ul className="pre-offers">
                {p.offers.map(t => (
                  <li key={t.id}>
                    <h3>{t.name}</h3>
                    <p>{long(t.date)} y {long(add(t.date, 1))}{t.own ? ', en nuestra pista' : ''}</p>
                    <ul>{t.teams.map(c => <li key={c.id}><Crest club={c} size="xs" />{c.name}</li>)}</ul>
                    <p className="small">{t.own ? `Taquilla prevista: ${t.feeText}` : `Por ir: ${t.feeText}${t.prizeText ? `. Al campeón: ${t.prizeText} más` : ''}`}</p>
                    {t.problem ? <small className="muted">{t.problem}.</small> : <button className="btn" disabled={busy} onClick={() => run(() => api.post(url + '/tournament', { tournamentId: t.id }))}>{t.own ? 'Organizarlo' : 'Aceptar la invitación'}</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="panel">
        <h2>Cómo está cada uno</h2>
        <p className="muted small">De menos a más forma. Una subida brusca de carga aumenta el riesgo de lesión. La carga de cada jugador se cambia en <a href="#/entrenamiento">Entrenamiento</a>.</p>
        <ul className="pre-players">
          {p.players.map(x => (
            <li key={x.id}>
              <PlayerAvatar portrait={x.portrait} />
              <span className="pre-name"><a href={'#/jugador/' + x.id}>{x.name}</a><small>{x.injury ? `De baja, ${x.injury} ${x.injury === 1 ? 'día' : 'días'}` : `${x.label}. Carga: ${x.load.toLowerCase()}${x.fatigue >= 10 ? `. Cansancio ${x.fatigue}` : ''}`}</small></span>
              <span className="pre-bar" aria-hidden="true"><i className={x.shape >= 74 ? 'good' : x.shape >= 62 ? 'mid' : 'bad'} style={{ width: x.shape + '%' }} /></span>
              <b><span className="sr-only">Forma física </span>{x.shape} %</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Progress({ label, from, now, text }: { label: string; from: number; now: number; text: string }) {
  return (
    <div className="pre-prog">
      <span>{label}</span><b>{now} %{now !== from && <small> (empezó en {from} %)</small>}</b>
      <div className="meter" role="meter" aria-label={label} aria-valuenow={now} aria-valuemin={0} aria-valuemax={100}><div className={now >= 74 ? 'good' : now >= 60 ? 'mid' : 'bad'} style={{ width: now + '%' }} /><i style={{ left: from + '%' }} /></div>
      <small>{text}</small>
    </div>
  );
}

/** De la vuelta al trabajo al primer partido, por semanas */
function Days({ p, day, onDay }: { p: Active; day: string | null; onDay: (d: string) => void }) {
  const from = add(p.opening, -wd(p.opening)), out: string[] = [];
  for (let d = from; d <= add(p.first, 6 - wd(p.first)); d = add(d, 1)) out.push(d);
  return (
    <div className="pre-cal">
      {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => <span key={x} className="pre-dow" aria-hidden="true">{x}</span>)}
      {out.map(d => {
        const g = p.games.find(x => x.date === d), t = p.tournament && !p.tournament.winner && d === add(p.tournament.date, 1) && !g;
        const kind = d < p.opening || d > p.first ? 'none' : d === p.first ? 'first' : g || t ? 'game' : d < p.plan.start ? 'rest' : d <= p.plan.end ? 'work' : 'soft';
        const text = d === p.first ? 'Oficial' : g ? (g.tournament ? 'Torneo' : 'Partido') : t ? 'Torneo' : kind === 'rest' ? 'Libre' : kind === 'work' ? 'Trabajo' : kind === 'soft' ? 'Normal' : '';
        const free = !p.over && p.games.length < p.max && p.days.includes(d), cls = `pre-day k-${kind}${d === p.today ? ' today' : ''}${d < p.today ? ' past' : ''}`;
        const inner = <><b>{Number(d.slice(8, 10))}</b><small>{text}</small></>;
        return free ? <button key={d} className={cls + ' free'} aria-pressed={day === d} aria-label={`${long(d)}: poner un amistoso`} onClick={() => onDay(d)}>{inner}</button> : <div key={d} className={cls}>{inner}</div>;
      })}
    </div>
  );
}

function NewFriendly({ p, day, busy, onAdd, onClose }: { p: Active; day: string; busy: boolean; onAdd: (id: string, home: boolean) => void; onClose: () => void }) {
  const [text, setText] = useState(''), [level, setLevel] = useState(''), [home, setHome] = useState(true);
  const q = text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const list = p.rivals.filter(r => (!q || `${r.name} ${r.country}`.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').includes(q)) && (!level || r.level.includes(level)) && (!home || r.home !== null));
  return (
    <div className="pre-new" role="group" aria-label={`Nuevo amistoso el ${long(day)}`}>
      <div className="row-between"><h3>Amistoso el {long(day)}</h3><button className="link" onClick={onClose}>Cerrar</button></div>
      <div className="pre-filter">
        <div className="tabs" role="radiogroup" aria-label="Dónde">
          <button role="radio" aria-checked={home} className={home ? 'on' : ''} onClick={() => setHome(true)}>En casa</button>
          <button role="radio" aria-checked={!home} className={!home ? 'on' : ''} onClick={() => setHome(false)}>Fuera</button>
        </div>
        <input type="search" aria-label="Buscar club o país" placeholder="Club o país" value={text} onChange={e => setText(e.target.value)} />
        <select aria-label="Nivel del rival" value={level} onChange={e => setLevel(e.target.value)}>
          <option value="">Cualquier nivel</option><option value="flojo">Más flojos</option><option value="parejo">Parejos</option><option value="fuerte">Más fuertes</option>
        </select>
      </div>
      <ul>
        {list.slice(0, 40).map(r => (
          <li key={r.id}>
            <Crest club={r} size="xs" />
            <span><strong>{r.name}</strong><small>{r.country}, {r.level}. {cash(home ? r.home! : r.away)}</small></span>
            <button className="btn" disabled={busy} onClick={() => onAdd(r.id, home)}>Jugar<span className="sr-only"> contra {r.name}</span></button>
          </li>
        ))}
        {!list.length && <li className="muted">Ningún club con esos filtros.</li>}
      </ul>
      {list.length > 40 && <small className="muted">Hay {list.length - 40} más: busca por nombre o país.</small>}
    </div>
  );
}
