import { useState } from 'react';
import { api } from '../api';
import { useGame } from '../App';
import './Conversion.css';

interface Goal { key: string; label: string; from: number; now: number; goal: number; met: boolean }
export interface Program { to: number; name: string; since: string; done: boolean; minutes: number; goalMinutes: number; months: number; rating: number; fit: number; goals: Goal[] }
export interface Convert {
  program: Program | null; goalMinutes: number; slots: [number, number];
  options: { to: number; name: string; fit: number; learned: boolean; blocked: string | null; rating: number; goals: Goal[]; months: number }[];
}
const months = (n: number) => (n <= 0 ? 'Los atributos ya están' : n === 1 ? 'Alrededor de un mes' : n > 24 ? 'Más de dos años' : `Unos ${n} meses`);

/** Objetivos del programa, cada uno con lo que lleva y lo que se le pide */
export function Goals({ goals, minutes, goalMinutes, name }: { goals: Goal[]; minutes: number; goalMinutes: number; name: string }) {
  const row = (key: string, label: string, now: number, goal: number, from: number, met: boolean) => (
    <li key={key} className={met ? 'met' : ''}>
      <span>{label}</span>
      <span className="cv-bar" aria-hidden="true"><i style={{ width: (met ? 100 : Math.max(0, Math.min(95, (100 * (now - from)) / Math.max(1, goal - from)))) + '%' }} /></span>
      <b>{now} de {goal}{met && <small> Cumplido</small>}</b>
    </li>
  );
  return <ul className="cv-goals">{goals.map(g => row(g.key, g.label, g.now, g.goal, g.from, g.met))}{row('min', `Minutos de ${name.toLowerCase()}`, minutes, goalMinutes, 0, minutes >= goalMinutes)}</ul>;
}

/** En la ficha de los tuyos: aprender un puesto vecino */
export function Conversion({ id, name, youth, rating, c, onChange }: { id: string; name: string; youth: boolean; rating: number; c: Convert; onChange: () => void }) {
  const { saveId, notify, refresh } = useGame();
  const [look, setLook] = useState(0), [busy, setBusy] = useState(false);
  const send = async (body: object) => {
    setBusy(true);
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/conversion`, { playerId: id, ...body }); notify(r.message); setLook(0); await refresh(); onChange(); }
    catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };
  const g = c.program, o = c.options.find(x => x.to === look), full = c.slots[0] >= c.slots[1];
  const play = youth ? 'En el filial lo pondrán ahí siempre que juegue.' : 'Para sumar minutos tiene que jugar en ese puesto: colócalo ahí en Táctica. También valen los amistosos.';
  return (
    <div className="cv">
      <h3>Aprender otro puesto</h3>
      {g ? (
        <>
          <p><b>{g.done ? `Ya domina el puesto de ${g.name.toLowerCase()}.` : `Se prepara como ${g.name.toLowerCase()}.`}</b> {g.done ? `Con ese puesto como natural, su media sería ${g.rating} (ahora, ${rating}).` : g.months > 0 ? `${months(g.months)} para los atributos.` : 'Solo le faltan minutos.'}</p>
          <Goals goals={g.goals} minutes={g.minutes} goalMinutes={g.goalMinutes} name={g.name} />
          {!g.done && <p className="muted small">{play}</p>}
          <div className="cv-act">
            {g.done && <button className="btn primary" disabled={busy} onClick={() => send({ do: 'cambiar', to: g.to })}>Que sea {g.name.toLowerCase()}</button>}
            <button className="link" disabled={busy} onClick={() => send({ do: 'dejar' })}>{g.done ? 'Dejarlo en su puesto' : 'Dejar el programa'}</button>
          </div>
        </>
      ) : (
        <>
          <div className="cv-opts">
            {c.options.map(x => x.learned ? (
              <button key={x.to} className="btn" disabled={busy} onClick={() => send({ do: 'cambiar', to: x.to })}>Que su puesto sea {x.name.toLowerCase()} (media {x.rating})</button>
            ) : (
              <button key={x.to} className="btn" disabled={busy || !!x.blocked} title={x.blocked ?? undefined} aria-expanded={look === x.to} onClick={() => setLook(look === x.to ? 0 : x.to)}>{x.name}</button>
            ))}
          </div>
          {c.options.filter(x => x.blocked).map(x => <p key={x.to} className="muted small">{x.name}: {x.blocked![0].toLowerCase() + x.blocked!.slice(1)}</p>)}
          {o && (
            <div className="cv-look">
              <p>Para ser {o.name.toLowerCase()}, {name} tendría que llegar a esto:</p>
              <Goals goals={o.goals} minutes={0} goalMinutes={c.goalMinutes} name={o.name} />
              <p>{months(o.months)}{o.months > 0 ? ' de trabajo' : ': solo le faltan minutos'}. Con sus atributos de ahora, su media como {o.name.toLowerCase()} sería {o.rating} (hoy, {rating}).</p>
              <p className="muted small">Mientras dure, progresará algo menos en lo demás. {play}</p>
              {full ? <p className="muted">Ya hay {c.slots[1]} programas en marcha, que son los que puede llevar tu cuerpo técnico.</p> : <button className="btn primary" disabled={busy} onClick={() => send({ do: 'empezar', to: o.to })}>Empezar a prepararlo</button>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** En Entrenamiento: los programas en marcha */
export function Programs({ list, max }: { list: { id: string; name: string; pos: string; youth: boolean; program: Program }[]; max: number }) {
  return (
    <section className="panel">
      <div className="row-between"><h2>Aprender otro puesto</h2><span className="muted small">{list.length} de {max} programas</span></div>
      {list.length ? (
        <ul className="cv-list">{list.map(x => (
          <li key={x.id}>
            <div><a href={'#/jugador/' + x.id}>{x.name}</a><small>{x.pos}{x.youth && ', filial'}. {x.program.done ? `Ya domina el puesto de ${x.program.name.toLowerCase()}: decide en su ficha.` : `Se prepara como ${x.program.name.toLowerCase()}.${x.program.months > 0 ? ` ${months(x.program.months)} para los atributos.` : ' Solo le faltan minutos.'}`}</small></div>
            <Goals goals={x.program.goals} minutes={x.program.minutes} goalMinutes={x.program.goalMinutes} name={x.program.name} />
          </li>
        ))}</ul>
      ) : <p className="muted">Nadie está aprendiendo otro puesto. Se empieza en la ficha de cada jugador, en el apartado Posiciones.</p>}
    </section>
  );
}
