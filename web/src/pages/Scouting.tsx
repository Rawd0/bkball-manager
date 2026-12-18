import { ClubSummaryBar } from './ClubSummary';
import { useState } from 'react';
import { api, longDate, money } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

interface Scout { id: string; name: string; age: number; judging: number; salary: number }
interface ScoutingView {
  max: number;
  scouts: (Scout & { assignment: { id: string; kind: 'player' | 'club'; targetId: string; targetName: string; days: number; done: number } | null })[];
  queue: { id: string; kind: 'player' | 'club'; targetId: string; targetName: string }[];
  pool: Scout[];
  reports: { id: string; date: string; kind: 'player' | 'club'; targetId: string; targetName: string; scoutName: string }[];
  clubs: { id: string; name: string; short: string; color: string; knowledge: number }[];
  abroad: { id: string; name: string; short: string; color: string; country: string; knowledge: number }[];
}

const judgingText = (j: number) => (j >= 16 ? 'Excelente' : j >= 12 ? 'Bueno' : j >= 8 ? 'Correcto' : 'Flojo');

export function Scouting() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload } = useLoad<ScoutingView>(`/api/saves/${saveId}/scouting`, [state.date]);
  const [club, setClub] = useState('');
  if (!data) return <Loading error={error} />;

  const call = async (path: string, body: unknown, ok?: string) => {
    try {
      const r = await api.post<{ message?: string }>(`/api/saves/${saveId}/scouting/${path}`, body);
      notify(r.message ?? ok ?? 'Hecho.');
      reload(); refresh();
    } catch (e) { notify((e as Error).message); }
  };
  const free = data.scouts.filter(s => !s.assignment).length;

  return (
    <div className="management scouting">
      <div className="page-head">
        <h1>Ojeo</h1>
        <p className="muted">
          De los jugadores que no son tuyos solo ves lo que sabes: horquillas de valores o atributos desconocidos. Su rendimiento real no cambia;
          cambia lo que sabes de ellos. Se aprende jugando contra ellos y, sobre todo, con los informes de tus ojeadores.
        </p>
      </div>
      <ClubSummaryBar items={[['Ojeadores libres', data.scouts.filter(s => !s.assignment).length], ['Misiones activas', data.scouts.filter(s => s.assignment).length], ['En cola', data.queue.length], ['Informes', data.reports.length]]} />

      <div className="sc-grid">
        <section className="panel">
          <h2>Tus ojeadores <small className="muted">{data.scouts.length} de {data.max}</small></h2>
          <ul className="sc-list">
            {data.scouts.map(s => (
              <li key={s.id}>
                <div className="sc-who">
                  <strong>{s.name}</strong>
                  <span className="muted">{s.age} años. Criterio {s.judging}/20 ({judgingText(s.judging).toLowerCase()}). {money(s.salary)} al año.</span>
                </div>
                {s.assignment ? (
                  <div className="sc-task">
                    <span>{s.assignment.kind === 'player' ? 'Siguiendo a ' : 'Viendo a '}
                      <a href={s.assignment.kind === 'player' ? '#/jugador/' + s.assignment.targetId : '#/club/' + s.assignment.targetId}>{s.assignment.targetName}</a></span>
                    <div className="meter"><div className="mid" style={{ width: Math.round((100 * s.assignment.done) / s.assignment.days) + '%' }} /></div>
                    <small className="muted">Faltan unos {s.assignment.days - s.assignment.done} días.</small>
                    <button className="link" onClick={() => call('cancel', { assignmentId: s.assignment!.id }, 'Encargo cancelado.')}>Cancelar encargo</button>
                  </div>
                ) : <span className="sc-idle">Sin encargo</span>}
                <button className="link danger" onClick={() => { if (confirm(`¿Despedir a ${s.name}? Se le paga medio año de sueldo.`)) call('release', { scoutId: s.id }, `${s.name} deja el club.`); }}>Despedir</button>
              </li>
            ))}
          </ul>
          {data.queue.length > 0 && (
            <>
              <h3>En cola</h3>
              <ol className="sc-queue">
                {data.queue.map(q => (
                  <li key={q.id}>
                    <a href={q.kind === 'player' ? '#/jugador/' + q.targetId : '#/club/' + q.targetId}>{q.targetName}</a>
                    <small className="muted">{q.kind === 'player' ? 'jugador' : 'plantilla'}</small>
                    <button className="link" onClick={() => call('cancel', { assignmentId: q.id }, 'Encargo quitado de la cola.')}>Quitar</button>
                  </li>
                ))}
              </ol>
              <p className="muted small">Cuando un ojeador termina, coge el primer encargo de la cola.</p>
            </>
          )}
          <p className="muted small">Un informe de un jugador tarda entre 4 y 11 días; el de una plantilla entera, de 8 a 28. Los ojeadores con mejor criterio trabajan más rápido y afinan más.</p>
        </section>

        <section className="panel">
          <h2>Nuevo encargo</h2>
          <p className="muted">Para ojear a un jugador concreto, ábrelo (desde Mercado, Clasificación o el calendario) y pulsa Enviar a un ojeador.</p>
          <label className="field">
            <span>Ver a toda la plantilla de</span>
            <select value={club} onChange={e => setClub(e.target.value)}>
              <option value="">Elige un club</option>
              <optgroup label="Liga Endesa">
                {data.clubs.map(c => <option key={c.id} value={c.id}>{c.name} (conocimiento {c.knowledge} %)</option>)}
              </optgroup>
              {[...new Set(data.abroad.map(c => c.country))].map(country => (
                <optgroup key={country} label={country}>
                  {data.abroad.filter(c => c.country === country).map(c => <option key={c.id} value={c.id}>{c.name} (conocimiento {c.knowledge} %)</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <button className="btn primary" disabled={!club || data.scouts.length === 0} onClick={() => { call('assign', { kind: 'club', targetId: club }); setClub(''); }}>
            {free === 0 ? 'Poner en cola' : 'Enviar ojeador'}
          </button>
          {free === 0 && data.scouts.length > 0 && <p className="muted small">Todos tus ojeadores están ocupados: el encargo esperará en la cola.</p>}
          <h3>Lo que sabemos de cada club</h3>
          <ul className="sc-clubs">
            {data.clubs.map(c => (
              <li key={c.id}>
                <span className="swatch" style={{ background: c.color }} /><a href={'#/club/' + c.id}>{c.name}</a>
                <span className="know-bar"><i style={{ width: c.knowledge + '%' }} /></span><small>{c.knowledge} %</small>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>Ojeadores libres</h2>
          {data.pool.length === 0 && <p className="muted">Ahora mismo no hay ojeadores libres.</p>}
          <ul className="sc-list">
            {data.pool.map(s => (
              <li key={s.id}>
                <div className="sc-who">
                  <strong>{s.name}</strong>
                  <span className="muted">{s.age} años. Criterio {s.judging}/20 ({judgingText(s.judging).toLowerCase()}). Pide {money(s.salary)} al año.</span>
                </div>
                <button className="btn" disabled={data.scouts.length >= data.max} onClick={() => call('hire', { scoutId: s.id }, `${s.name} se incorpora al club.`)}>Contratar</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>Últimos informes</h2>
          {data.reports.length === 0 && <p className="muted">Todavía no hay informes.</p>}
          <ul className="plain sc-reports">
            {data.reports.map(r => (
              <li key={r.id}>
                <time className="muted">{longDate(r.date)}</time>{' '}
                <a href={r.kind === 'player' ? '#/jugador/' + r.targetId : '#/club/' + r.targetId}>{r.targetName}</a>
                <span className="muted">, por {r.scoutName}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
