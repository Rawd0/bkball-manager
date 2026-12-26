import './LockerRoom.css';
import { useState } from 'react';
import { api, money, shortDate } from '../api';
import { useGame } from '../App';
import { Loading, PlayerAvatar, useLoad } from './shared';

export interface MoodFactor { key: string; label: string; value: number; text: string }
export interface Mood { value: number; target: number; trend: 'sube' | 'baja' | 'igual'; factors: MoodFactor[] }
export interface Talk { wait: number; topics: { key: string; label: string; text: string; tip: string; good: boolean }[] }
interface Trait { key: string; label: string; text: string; good: boolean }
interface LPlayer {
  id: string; name: string; pos: string; age: number; portrait: string | null; mood: Mood; rapport: number; influence: number; influenceLabel: string; role: string; minutes: number; recent: number | null;
  traits: Trait[]; talk: Talk; captain: boolean; wantsOut: boolean; benched: string | null; promise: boolean; loan: boolean;
}
interface Option { key: string; label: string; text: string; cost?: number }
interface Locker {
  locker: number; label: string; average: number; last: { won: number; played: number };
  captain: { id: string; name: string; named: boolean; portrait: string | null } | null; players: LPlayer[];
  meeting: { wait: number; options: Option[] }; activities: { wait: number; options: Option[] };
  mentors: { id: string; name: string; traits: string[]; busy: number }[];
  young: { id: string; name: string; pos: string; age: number; youth: boolean; portrait: string | null; mentor: string | null }[];
  incidents: { id: string; date: string; playerId: string | null; name: string; text: string; severity: number; action: string | null; newsId: string | null }[];
}

const moodWord = (v: number) => (v >= 80 ? 'Encantado' : v >= 65 ? 'Contento' : v >= 50 ? 'Bien' : v >= 36 ? 'Molesto' : 'Muy descontento');
const tone = (v: number) => (v >= 65 ? 'hi' : v >= 50 ? 'ok' : v >= 36 ? 'warn' : 'bad');
const sign = (v: number) => `${v > 0 ? '+' : '−'}${String(Math.abs(Math.round(v)))}`;

/** Barra de ánimo con la marca de hacia dónde va */
export function MoodBar({ mood }: { mood: Mood }) {
  return (
    <span className={'mood ' + tone(mood.value)} title={`Moral ${mood.value} de 100${mood.trend === 'igual' ? '' : `, ${mood.trend === 'sube' ? 'subiendo' : 'bajando'} hacia ${mood.target}`}`}>
      <span className="mood-bar" aria-hidden="true"><i style={{ width: mood.value + '%' }} /><u style={{ left: mood.target + '%' }} /></span>
      <span className="mood-t">{moodWord(mood.value)}{mood.trend !== 'igual' && <em className={mood.trend}>{mood.trend === 'sube' ? ' sube' : ' baja'}</em>}</span>
    </span>
  );
}

export function MoodFactors({ list }: { list: MoodFactor[] }) {
  if (!list.length) return <p className="muted small">Nada le preocupa ni le entusiasma especialmente.</p>;
  return (
    <ul className="mood-factors">
      {list.map(f => <li key={f.key + f.label} className={f.value > 0 ? 'up' : 'down'}><b>{sign(f.value)}</b><span>{f.label}<small>{f.text}</small></span></li>)}
    </ul>
  );
}

/** Charla a solas: los temas que vienen a cuento, con lo que opina tu ayudante */
export function TalkPanel({ playerId, name, talk, onDone }: { playerId: string; name: string; talk: Talk; onDone: () => void }) {
  const { saveId, notify, refresh } = useGame();
  const [busy, setBusy] = useState(false);
  if (talk.wait > 0) return <p className="muted small">Hablaste con {name} hace poco. Podrás volver a hacerlo dentro de {talk.wait} {talk.wait === 1 ? 'día' : 'días'}.</p>;
  return (
    <div className="talk-topics">
      {talk.topics.map(t => (
        <button key={t.key} className="talk-tone" disabled={busy} onClick={async () => {
          setBusy(true);
          try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/locker`, { action: 'talk', playerId, topic: t.key }); notify(r.message); onDone(); refresh(); }
          catch (e) { notify((e as Error).message); } finally { setBusy(false); }
        }}><strong>{t.label}</strong><span>{t.text}</span><em className={t.good ? 'good' : t.tip === 'Arriesgado' ? 'bad' : ''}>{t.tip}</em></button>
      ))}
    </div>
  );
}

export function LockerRoom() {
  const { saveId, state, notify, refresh } = useGame();
  const { data: d, error, reload } = useLoad<Locker>(`/api/saves/${saveId}/locker`, [state.date]);
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<'puesto' | 'moral' | 'peso'>('puesto');
  if (!d) return <Loading error={error} />;
  const act = async (body: unknown) => {
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/locker`, body); notify(r.message); reload(); refresh(); }
    catch (e) { notify((e as Error).message); }
  };
  const list = sort === 'puesto' ? d.players : [...d.players].sort((a, b) => (sort === 'moral' ? a.mood.value - b.mood.value : b.influence - a.influence));
  const worried = d.players.filter(p => p.mood.value < 45 || p.wantsOut);
  const leaders = [...d.players].sort((a, b) => b.influence - a.influence).slice(0, 5);
  return (
    <div className="locker">
      <div className="page-head">
        <h1>Vestuario</h1>
        <p className="muted">{worried.length === 0 ? 'Nadie está especialmente descontento.' : `${worried.length === 1 ? 'Hay un jugador descontento' : `Hay ${worried.length} jugadores descontentos`}: ${worried.slice(0, 4).map(p => p.name).join(', ')}${worried.length > 4 ? '…' : ''}.`}</p>
      </div>
      <div className="lk-top">
        <section className={'lk-mood ' + tone(d.locker)}>
          <span>Ambiente</span><b>{d.locker}</b><strong>{d.label}</strong>
          <small>Moral media {d.average}. {d.last.played > 0 ? `${d.last.won} de los últimos ${d.last.played} ganados.` : 'Aún sin partidos.'} Con buen ambiente se pierden menos balones y se tira mejor.</small>
        </section>
        <section className="panel lk-cap">
          <h2>Capitán</h2>
          {d.captain && <p className="lk-capname"><PlayerAvatar portrait={d.captain.portrait} /><a href={'#/jugador/' + d.captain.id}><strong>{d.captain.name}</strong></a><small>{d.captain.named ? 'Elegido por ti' : 'El de más peso: no has nombrado a nadie'}</small></p>}
          <label className="field"><span>Nombrar capitán</span>
            <select value="" onChange={e => { const p = d.players.find(x => x.id === e.target.value); if (p && confirm(`¿Nombrar capitán a ${p.name}?${d.captain && d.captain.id !== p.id ? ` A ${d.captain.name} no le gustará perder el brazalete.` : ''}`)) act({ action: 'captain', playerId: p.id }); }}>
              <option value="">Elige…</option>
              {[...d.players].filter(p => !p.loan).sort((a, b) => b.influence - a.influence).map(p => <option key={p.id} value={p.id}>{p.name} ({p.influenceLabel.toLowerCase()})</option>)}
            </select>
          </label>
        </section>
        <section className="panel lk-lead">
          <h2>Los que más pesan</h2>
          <ol>{leaders.map(p => <li key={p.id}><a href={'#/jugador/' + p.id}>{p.name}</a><span className="know-bar" title={`Peso en el vestuario: ${p.influence} de 100`}><i style={{ width: p.influence + '%' }} /></span><small>{p.influenceLabel}</small></li>)}</ol>
        </section>
      </div>

      <section className="panel">
        <div className="row-between"><h2>Cómo está cada uno</h2>
          <div className="tabs" role="group" aria-label="Orden">{([['puesto', 'Por puesto'], ['moral', 'Los más tocados'], ['peso', 'Por peso']] as const).map(([k, l]) => <button key={k} aria-pressed={sort === k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}</div>
        </div>
        <ul className="lk-list">
          {list.map(p => {
            const best = p.mood.factors.find(f => f.value > 0), worst = p.mood.factors.find(f => f.value < 0);
            const on = open === p.id;
            return (
              <li key={p.id} className={on ? 'open' : ''}>
                <div className="lk-row">
                  <span className="pos">{p.pos}</span>
                  <span className="lk-name"><PlayerAvatar portrait={p.portrait} /><span><a href={'#/jugador/' + p.id}>{p.name}</a>{p.captain && <b className="lk-c" title="Capitán">C</b>}<small>{p.role}{p.recent != null ? `: juega ${p.recent} min y espera ${p.minutes}` : ''}</small></span></span>
                  <MoodBar mood={p.mood} />
                  <span className="lk-why">
                    {p.wantsOut && <span className="chip-f down">Quiere irse</span>}
                    {p.benched && <span className="chip-f down">Apartado hasta el {p.benched.slice(8, 10)}/{p.benched.slice(5, 7)}</span>}
                    {worst && <span className="chip-f down" title={worst.text}>{sign(worst.value)} {worst.label}</span>}
                    {best && <span className="chip-f up" title={best.text}>{sign(best.value)} {best.label}</span>}
                  </span>
                  <button className="btn" aria-expanded={on} onClick={() => setOpen(on ? null : p.id)}>{on ? 'Cerrar' : 'Hablar'}</button>
                </div>
                {on && (
                  <div className="lk-detail">
                    <div><h3>Qué piensa</h3><MoodFactors list={p.mood.factors} />{p.traits.length > 0 && <p className="lk-traits">{p.traits.map(t => <span key={t.key} className={'trait ' + (t.good ? 'good' : 'bad')} title={t.text}>{t.label}</span>)}</p>}</div>
                    <div><h3>Charla a solas</h3><TalkPanel playerId={p.id} name={p.name} talk={p.talk} onDone={reload} /></div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="lk-two">
        <section className="panel">
          <h2>Reunión de equipo</h2>
          <p className="muted small">{d.meeting.wait > 0 ? `Ya les has reunido. Otra, dentro de ${d.meeting.wait} días: si se abusa, pierde fuerza.` : 'El mensaje llega a todos y dura un par de semanas. El efecto depende de cómo vayáis.'}</p>
          <div className="talk-topics">{d.meeting.options.map(o => <button key={o.key} className="talk-tone" disabled={d.meeting.wait > 0} onClick={() => act({ action: 'meeting', tone: o.key })}><strong>{o.label}</strong><span>{o.text}</span></button>)}</div>
        </section>
        <section className="panel">
          <h2>Actividades</h2>
          <p className="muted small">{d.activities.wait > 0 ? `La próxima, dentro de ${d.activities.wait} días.` : 'Unen al grupo y se pagan de la caja del club.'}</p>
          <div className="talk-topics">{d.activities.options.map(o => <button key={o.key} className="talk-tone" disabled={d.activities.wait > 0} onClick={() => act({ action: 'activity', key: o.key })}><strong>{o.label}</strong><span>{o.text}</span><em>{money(o.cost ?? 0)}</em></button>)}</div>
        </section>
        <section className="panel">
          <h2>Mentores</h2>
          <p className="muted small">Un veterano con peso ayuda a un joven a progresar más rápido y, con el tiempo, puede pegarle su carácter. Cada uno, dos jóvenes como mucho.</p>
          {d.young.length === 0 ? <p className="muted">No tienes jugadores de 23 años o menos.</p> : d.mentors.length === 0 ? <p className="muted">Nadie puede ser mentor ahora: hacen falta 27 años, peso en el vestuario y buen carácter.</p> : (
            <ul className="lk-mentor">
              {d.young.map(y => (
                <li key={y.id}><span><a href={'#/jugador/' + y.id}>{y.name}</a><small>{y.pos}, {y.age} años{y.youth ? ', cantera' : ''}</small></span>
                  <select aria-label={`Mentor de ${y.name}`} value={y.mentor ?? ''} onChange={e => act({ action: 'mentor', playerId: y.id, mentorId: e.target.value || null })}>
                    <option value="">Sin mentor</option>
                    {d.mentors.map(m => <option key={m.id} value={m.id} disabled={m.busy >= 2 && y.mentor !== m.id}>{m.name}{m.traits.length ? ` (${m.traits.join(', ').toLowerCase()})` : ''}</option>)}
                  </select></li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2>Disciplina</h2>
          {d.incidents.length === 0 ? <p className="muted">Sin incidentes. Si pasa algo, te llegará al buzón y decidirás qué hacer. Los demás se fijan en si eres justo.</p> : (
            <ul className="lk-inc">{d.incidents.map(i => (
              <li key={i.id}><span className="mv-d">{shortDate(i.date)}</span><span>{i.playerId ? <a href={'#/jugador/' + i.playerId}>{i.name}</a> : i.name}<small>{i.text}</small></span>
                {i.newsId ? <a className="btn" href={'#/buzon?msg=' + i.newsId}>Decidir</a> : <small>{i.action ?? 'No hiciste nada'}</small>}</li>
            ))}</ul>
          )}
        </section>
      </div>
    </div>
  );
}
