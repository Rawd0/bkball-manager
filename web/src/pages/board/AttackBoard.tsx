import { useRef, useState, type ReactNode } from 'react';
import { useGame } from '../../App';
import { lastName } from '../court/scene';
import type { TacticDraft } from '../TacticPage';
import { BoardCourt, type Chip } from './BoardCourt';
import { playShare, SLOTS, type BoardData, type BoardPerson, type Notebook, type SavedPlay } from './data';
import {
  actionsOf, addStep, areaName, boardNotes, describePlay, dist, framesOf, giveBall, gradeWord, MAX_NAME, MAX_STEPS, moveTo, readPlay, removeStep, settleSpot, SHOT_LABEL, SPOTS, stay,
  type BoardPlay, type PlayTemplate,
} from './model';
import { defend, sceneAt, strokesOf, type Guarding, type Scheme } from './shapes';
import { usePlayback } from './usePlayback';

const dec = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ZONE: Record<Scheme, string> = { individual: 'en individual', zona23: 'en zona 2-3', zona32: 'en zona 3-2', zona131: 'en zona 1-3-1' };

/** Una jugada de ataque: si es del cuaderno, se dibuja; si es del libro, se mira y se copia */
export function AttackBoard({ d, data, nb, saved, book, five, unit, onUnit, first, drawn, onCopy, onRemoved }: {
  d: TacticDraft; data: BoardData; nb: Notebook; saved?: SavedPlay; book?: PlayTemplate; five: string[]; unit: 'titulares' | 'suplentes'; onUnit(u: 'titulares' | 'suplentes'): void;
  first: number; drawn: string[]; onCopy?(): void; onRemoved(): void;
}) {
  const { state } = useGame();
  const [step, setStep] = useState(first);
  const [slot, setSlot] = useState<number | null>(null);
  const [draft, setDraft] = useState<BoardPlay | null>(null);
  const [guard, setGuard] = useState(false);
  const [playing, setPlaying] = useState(false);
  const history = useRef<BoardPlay[]>([]);
  const [undoable, setUndoable] = useState(0);
  const base: BoardPlay = (saved ?? book)!, play = draft ?? base;
  const n = play.steps.length, at = Math.min(step, n);
  const how: Guarding = { scheme: data.rival?.defense ?? 'individual', coverage: 'drop' };
  const view = usePlayback(play, playing, guard ? how : null, () => { setPlaying(false); setStep(n); });

  const crew = five.map(id => data.people.find(p => p.id === id));
  const chips = crew.map((p): Chip | undefined => p && { id: p.id, name: lastName(p.name), dorsal: p.dorsal });
  const names = chips.map((c, i) => c?.name ?? SLOTS[i]);
  const frames = framesOf(play), read = readPlay(play), now = frames[at], lines = describePlay(play, names);
  const court = sceneAt(frames, view ? view.t : null, at);
  /** Paso que se cuenta debajo: el elegido o, en marcha, el que se está jugando */
  const shown = view ? Math.min(n, Math.floor(view.t) + 1) : at;
  const defs = view ? view.defs : guard ? defend(frames, actionsOf(play), at, how).goals : null;
  const end = `Termina ${names[read.finisher]} con ${SHOT_LABEL[read.shot]}${read.shot === 'rim' ? '' : ` desde ${areaName(read.spot)}`}.`;
  const editable = !!saved && !playing;

  const commit = (next: BoardPlay) => {
    setDraft(null);
    if (!saved) return;
    history.current = [...history.current.slice(-39), { id: saved.id, name: saved.name, start: saved.start, ball: saved.ball, steps: saved.steps }];
    setUndoable(history.current.length);
    nb.edit(next);
  };
  const undo = () => {
    const prev = history.current.pop();
    setUndoable(history.current.length);
    if (prev && saved) { nb.edit({ ...prev, name: saved.name }); setStep(s => Math.min(s, prev.steps.length)); }
  };
  const weight = (saved ? d.t!.ownWeights?.[saved.id] : d.t!.plays[base.id]) ?? 0, share = playShare(d, weight, drawn);
  const setWeight = (v: number) => d.setT(saved ? { ...d.t!, ownWeights: { ...d.t!.ownWeights, [saved.id]: v } } : { ...d.t!, plays: { ...d.t!.plays, [base.id]: v } });
  const option = d.data!.options.plays.find(o => o.key === base.id);

  return (
    <>
      <section className="panel bd-stage">
        <div className="bd-bar">
          <button className={'btn primary bd-play' + (playing ? ' on' : '')} disabled={!n} onClick={() => { setSlot(null); setPlaying(p => !p); }}>{playing ? 'Parar' : 'Ver la jugada'}</button>
          <label className="bd-check"><input type="checkbox" checked={guard} onChange={e => setGuard(e.target.checked)} /><span>Con defensa{guard && data.rival?.defense ? `: ${data.rival.name} ${ZONE[data.rival.defense]}` : ''}</span></label>
          <div className="tabs bd-unit" role="radiogroup" aria-label="Quinteto que se ve">
            {(['titulares', 'suplentes'] as const).map(k => <button key={k} role="radio" aria-checked={unit === k} className={unit === k ? 'on' : ''} onClick={() => onUnit(k)}>{k === 'titulares' ? 'Titulares' : 'Suplentes'}</button>)}
          </div>
        </div>
        <BoardCourt at={court.at} ball={court.ball} five={chips} color={state.club!.color} defense={defs} scored={court.scored}
          strokes={court.stroke ? strokesOf(play, court.stroke) : []}
          ghosts={!view && at > 0 ? frames[at - 1].at.map((s, i) => (dist(s, now.at[i]) > 0.5 ? s : null)) : undefined}
          selected={editable ? slot : null}
          label={`${play.name}, ${view ? 'en marcha' : at === 0 ? 'colocación de salida' : `paso ${at} de ${n}`}. ${end}`}
          edit={editable ? {
            onSelect: setSlot,
            onDrag: (i, to) => setDraft(moveTo(base, at, i, to)),
            onDrop: (i, to) => commit(moveTo(base, at, i, settleSpot(base, at, i, to))),
            onNudge: (i, to) => commit(moveTo(base, at, i, to)),
            onPass: i => commit(giveBall(base, at, i)),
          } : undefined} />
        <div className="bd-steps" role="group" aria-label="Pasos de la jugada">
          {frames.map((_, k) => <button key={k} aria-pressed={shown === k} className={shown === k ? 'on' : ''} onClick={() => { setPlaying(false); setStep(k); }}>{k === 0 ? 'Salida' : k}</button>)}
          {saved && n < MAX_STEPS && <button className="bd-add" disabled={playing} onClick={() => { commit(addStep(base)); setStep(n + 1); }}>{n ? '+ Paso' : '+ Primer paso'}</button>}
        </div>
        <div className="bd-step">
          {shown > 0 && (lines[shown - 1]?.length ? <ul>{lines[shown - 1].map(x => <li key={x}>{x}</li>)}</ul> : <p className="muted">Nadie se mueve todavía: arrastra las fichas a donde tengan que ir.</p>)}
          {shown === 0 && <p className="muted">{saved ? 'Coloca a los cinco y elige quién sube el balón. Después añade pasos y mueve a cada uno.' : 'Colocación de salida.'}</p>}
          {shown === n && n > 0 && <p className="bd-end">{end}</p>}
          {saved && (
            <>
              <div className="bd-has">
                <span>{shown === 0 ? 'Sale con el balón' : 'Acaba el paso con el balón'}</span>
                <div role="radiogroup" aria-label={shown === 0 ? 'Quién sale con el balón' : 'Quién acaba el paso con el balón'}>
                  {names.map((x, i) => <button key={i} role="radio" aria-checked={frames[shown].ball === i} disabled={playing} className={frames[shown].ball === i ? 'on' : ''} onClick={() => commit(giveBall(base, at, i))}>{x}</button>)}
                </div>
              </div>
              <div className="bd-tools">
                {slot !== null && !playing && (
                  <div className="bd-move"><span>{names[slot]} está en {areaName(now.at[slot])}</span>
                    <select aria-label={`Mover a ${names[slot]}`} value="" onChange={e => { const s = SPOTS.find(x => x.key === e.target.value); if (s) commit(moveTo(base, at, slot, settleSpot(base, at, slot, s.at))); }}>
                      <option value="">Mover a…</option>
                      {SPOTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                    </select>
                    {at > 0 && dist(frames[at - 1].at[slot], now.at[slot]) > 0.3 && <button className="link" onClick={() => commit(stay(base, at, slot))}>Que no se mueva</button>}
                  </div>
                )}
                <button className="link" disabled={!undoable || playing} onClick={undo}>Deshacer</button>
                {at > 0 && <button className="link danger" disabled={playing} onClick={() => { commit(removeStep(base, at)); setStep(Math.max(0, at - 1)); }}>Quitar el paso {at}</button>}
                <span className="muted small bd-saved" role="status">{nb.busy ? 'Guardando…' : 'Guardada'}</span>
              </div>
            </>
          )}
        </div>
        <Legend />
      </section>

      {saved ? (
        <OwnPanel play={play} saved={saved} crew={crew} names={names} end={end} rest={data.rest} onName={name => nb.edit({ ...saved, name })}
          weight={<Weight system={<SystemPick d={d} />} value={weight} text={weight === 0 ? 'Solo en tiempos muertos y finales' : `${share} % de los ataques`} onChange={setWeight} />}
          onCopy={onCopy} onDelete={() => { if (confirm(`¿Borrar «${saved.name}» del cuaderno?`)) { onRemoved(); void nb.remove(saved.id); } }} />
      ) : (
        <BookPanel id={base.id} name={option?.label ?? base.name} text={option?.text ?? book!.text} data={data} names={names} onCopy={onCopy}
          weight={<Weight system={<SystemPick d={d} />} value={weight} text={`${share} % de los ataques`} onChange={setWeight} />} />
      )}
    </>
  );
}

export function Legend() {
  return (
    <ul className="bd-legend" aria-hidden="true">
      {([['bote', 'Bote', 'M1 5q2.5-5 5 0t5 0t5 0t5 0h3'], ['corte', 'Corte', 'M1 5h23'], ['bloqueo', 'Bloqueo', 'M1 5h26M27 0v10'], ['pase', 'Pase', 'M1 5h23']] as const).map(([k, l, p]) => (
        <li key={k}><svg viewBox="0 0 30 10" className={'bd-key-' + k}><path d={p} />{k !== 'bloqueo' && <path className="tip" d="M30 5l-6-3.2v6.4z" />}</svg>{l}</li>
      ))}
    </ul>
  );
}

/** Sistema en el que cuenta lo que se cambia: cada uno puede usar las jugadas de una manera */
export function SystemPick({ d }: { d: TacticDraft }) {
  const list = d.data!.systems;
  if (list.length < 2) return null;
  return <select aria-label="Sistema de juego" value={d.sel} onChange={e => void d.select(e.target.value)}>{list.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>;
}

function Weight({ system, value, text, onChange }: { system: ReactNode; value: number; text: string; onChange(v: number): void }) {
  return (
    <div className="bd-weight">
      <div className="bd-weight-top"><h3 id="bd-w">Cuánto la buscáis</h3>{system}</div>
      <input type="range" aria-labelledby="bd-w" aria-valuetext={text} min={0} max={50} step={1} value={value} onChange={e => onChange(Number(e.target.value))} />
      <strong>{text}</strong>
    </div>
  );
}

function Meter({ label, v, word, bad }: { label: string; v: number; word: string; bad?: boolean }) {
  return <div className={'bd-meter' + (bad ? ' bad' : '')}><dt>{label}</dt><dd><span role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}><i style={{ width: Math.max(4, v * 100) + '%' }} /></span>{word}</dd></div>;
}

const grade = (q: number) => (q >= 0.28 ? ['Muy buena jugada', 'top'] : q >= 0.08 ? ['Buena jugada', 'good'] : q >= -0.25 ? ['Jugada corriente', ''] : ['Jugada floja', 'bad']);

function OwnPanel({ play, saved, crew, names, end, rest, weight, onName, onCopy, onDelete }: {
  play: BoardPlay; saved: SavedPlay; crew: (BoardPerson | undefined)[]; names: string[]; end: string; rest: BoardData['rest']; weight: ReactNode;
  onName(v: string): void; onCopy?(): void; onDelete(): void;
}) {
  const r = readPlay(play), [word, tone] = grade(r.quality), u = saved.use;
  const five = crew.map((p, i) => ({ name: names[i], three: p?.three ?? 1, mid: p?.mid ?? 1, finishing: p?.finishing ?? 1, post: p?.post ?? 1, passing: p?.passing ?? 1, handling: p?.handling ?? 1, strength: p?.strength ?? 1 }));
  return (
    <section className="panel bd-side">
      <label className="bd-name"><span>Nombre de la jugada</span><input value={saved.name} maxLength={MAX_NAME} onChange={e => onName(e.target.value)} /></label>
      {play.steps.length > 0 && (
        <>
          <p className="bd-verdict"><strong className={'bd-grade ' + tone}>{word}</strong>{end}</p>
          <dl className="bd-meters">
            <Meter label="Ventaja" v={r.edge} word={gradeWord(r.edge, 'edge')} />
            <Meter label="Espacio" v={r.space} word={gradeWord(r.space, 'space')} />
            <Meter label="Riesgo" v={r.risk} word={gradeWord(r.risk, 'risk')} bad />
          </dl>
        </>
      )}
      <h3>Lo que ve tu segundo</h3>
      <ul className="bd-notes">{boardNotes(play, five).map(x => <li key={x.text} className={x.good ? 'good' : 'bad'}>{x.text}</li>)}</ul>
      {weight}
      <div className="bd-known">
        <span>Dominio del equipo</span><span className="know-bar"><i style={{ width: saved.known + '%' }} /></span><b>{saved.known}</b>
      </div>
      <p className="muted small">{saved.fresh ? 'Aún no la habéis entrenado: puedes cambiarla sin perder nada.' : 'Sube con las sesiones de táctica y jugándola. Si cambias mucho el dibujo, baja.'}</p>
      {u && (
        <p className="bd-use">Esta temporada la habéis jugado {u.n} {u.n === 1 ? 'vez' : 'veces'}: <b>{dec(u.pts / u.n)} puntos por ataque</b>{rest ? `, frente a ${dec(rest.pts / rest.n)} en el resto` : ''}. Salió como está dibujada el {Math.round((100 * u.clean) / u.n)} % de las veces.</p>
      )}
      <div className="row bd-actions">
        {onCopy && <button className="btn" onClick={onCopy}>Hacer una copia</button>}
        <button className="btn danger" onClick={onDelete}>Borrar</button>
      </div>
    </section>
  );
}

const SHOTS: ['rim' | 'post' | 'mid' | 'three', string][] = [['rim', 'Cerca del aro'], ['post', 'Al poste'], ['mid', 'Media distancia'], ['three', 'Triple']];

function BookPanel({ id, name, text, data, names, weight, onCopy }: { id: string; name: string; text: string; data: BoardData; names: string[]; weight: ReactNode; onCopy?(): void }) {
  const b = data.book[id];
  return (
    <section className="panel bd-side">
      <h2>{name}</h2>
      <p className="muted">{text} El dibujo es un ejemplo: en los partidos la termina quien mejor lo tenga.</p>
      {b && (
        <>
          <h3>Quién la termina</h3>
          <ul className="bd-split">{b.finish.map((v, i) => <li key={i}><span>{names[i]}</span><span className="bar"><i style={{ width: v + '%' }} /></span><b>{v} %</b></li>)}</ul>
          <h3>Qué tiro sale</h3>
          <ul className="bd-split">{SHOTS.map(([k, l]) => <li key={k}><span>{l}</span><span className="bar alt"><i style={{ width: b.shots[k] + '%' }} /></span><b>{b.shots[k]} %</b></li>)}</ul>
        </>
      )}
      {weight}
      {onCopy && <div className="row bd-actions"><button className="btn" onClick={onCopy}>Copiarla a tus jugadas para cambiarla</button></div>}
    </section>
  );
}
