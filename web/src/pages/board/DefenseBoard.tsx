import { useState } from 'react';
import { shortDate, type Tactic } from '../../api';
import { useGame } from '../../App';
import { colorsClash, lastName } from '../court/scene';
import type { TacticDraft } from '../TacticPage';
import { Legend, SystemPick } from './AttackBoard';
import { BoardCourt } from './BoardCourt';
import { SLOTS, type BoardData, type Rival } from './data';
import { actionsOf, describePlay, dist, framesOf, SYSTEM_PLAYS } from './model';
import { defend, sceneAt, strokesOf, type Coverage, type Guarding, type Scheme } from './shapes';
import { usePlayback } from './usePlayback';

type BookKey = keyof typeof SYSTEM_PLAYS;

/** Quién defiende a cada rival: primero los marcajes que has puesto y el resto, el de su puesto (la misma cuenta que hace el motor) */
export function pairing(starters: string[], rivals: string[], mark: (id: string) => string | null | undefined): number[] {
  const by = rivals.map(r => starters.findIndex(s => mark(s) === r));
  const free = starters.map((_, i) => i).filter(i => !by.includes(i));
  rivals.forEach((_, j) => { if (by[j] < 0 && free.includes(j)) { by[j] = j; free.splice(free.indexOf(j), 1); } });
  rivals.forEach((_, j) => { if (by[j] < 0) by[j] = free.shift() ?? j; });
  return by;
}

/** Defensa contra el próximo rival: base, bloqueo directo y emparejamientos, vistos sobre sus jugadas */
export function DefenseBoard({ d, data, rival }: { d: TacticDraft; data: BoardData; rival: Rival }) {
  const { state } = useGame();
  const [key, setKey] = useState<BookKey>((rival.favourite as BookKey) ?? 'pickAndRoll');
  const [step, setStep] = useState(1);
  const [playing, setPlaying] = useState(false);
  const t = d.t!, o = d.data!.options, scheme = (t.defense ?? 'individual') as Scheme, coverage = (t.pnrCoverage ?? 'drop') as Coverage;
  const mine = d.starters.map(id => data.people.find(p => p.id === id));
  const by = pairing(d.starters, rival.five.map(r => r.id), id => d.instr[id]?.mark);
  /** A quién sigue cada uno de los míos */
  const pairs = d.starters.map((_, i) => Math.max(0, by.indexOf(i)));
  const how: Guarding = { scheme, coverage, pairs };
  const play = SYSTEM_PLAYS[key], frames = framesOf(play), n = play.steps.length, at = Math.min(step, n), acts = actionsOf(play);
  const view = usePlayback(play, playing, how, () => { setPlaying(false); setStep(n); });
  const court = sceneAt(frames, view ? view.t : null, at), shown = view ? Math.min(n, Math.floor(view.t) + 1) : at;
  const defs = view?.defs ?? defend(frames, acts, at, how).goals;
  const five = rival.five.map(r => ({ id: r.id, name: lastName(r.name), dorsal: r.dorsal })), names = five.map(x => x.name);
  const short = (i: number) => (mine[i] ? lastName(mine[i]!.name) : SLOTS[i]);
  const color = state.club!.color, direct = acts.some(l => l.some(a => a.k === 'salida' && a.ball));
  const screen = shown > 0 ? acts[shown - 1].find(a => a.k === 'salida' && a.ball) : undefined;
  const cov = o.pnrCoverage.find(x => x.key === coverage);

  /** Cambia el defensor de un rival: los dos se intercambian el par, para que nadie se quede solo */
  const swap = (j: number, i: number) => {
    const next = [...by], k = by.indexOf(i);
    if (k >= 0) next[k] = by[j];
    next[j] = i;
    const instr = { ...d.instr };
    d.starters.forEach((id, s) => {
      const target = next.indexOf(s);
      instr[id] = { ...(instr[id] ?? {}), mark: target < 0 || target === s ? null : rival.five[target].id };
    });
    d.setInstr(instr);
  };
  const changed = by.some((i, j) => i !== j);
  const reset = () => { const instr = { ...d.instr }; for (const id of d.starters) if (instr[id]?.mark) instr[id] = { ...instr[id], mark: null }; d.setInstr(instr); };
  const Options = ({ field, list, value }: { field: 'defense' | 'pnrCoverage'; list: { key: string; label: string; text: string }[]; value: string }) => (
    <>
      <div className="bd-options" role="radiogroup" aria-label={field === 'defense' ? 'Defensa base' : 'Contra el bloqueo directo'}>
        {list.map(x => <button key={x.key} role="radio" aria-checked={value === x.key} className={value === x.key ? 'on' : ''} onClick={() => d.setT({ ...t, [field]: x.key } as Tactic)}>{x.label}</button>)}
      </div>
      <p className="muted small">{list.find(x => x.key === value)?.text}</p>
    </>
  );
  return (
    <>
      <section className="panel bd-stage">
        <div className="bd-bar">
          <button className={'btn primary bd-play' + (playing ? ' on' : '')} onClick={() => setPlaying(p => !p)}>{playing ? 'Parar' : 'Ver cómo defendéis'}</button>
          <label className="bd-pick"><span>Su ataque</span>
            <select value={key} onChange={e => { setKey(e.target.value as BookKey); setPlaying(false); setStep(1); }}>{o.plays.map(x => <option key={x.key} value={x.key}>{x.label}{x.key === rival.favourite ? ' (su favorita)' : ''}</option>)}</select>
          </label>
        </div>
        <BoardCourt at={court.at} ball={court.ball} five={five} color={rival.color} light={colorsClash(rival.color, color)} defense={defs} defenders={{ chips: mine.map(p => p && { id: p.id, name: p.name, dorsal: p.dorsal }), color }}
          strokes={court.stroke ? strokesOf(play, court.stroke) : []} scored={court.scored}
          ghosts={!view && at > 0 ? frames[at - 1].at.map((s, i) => (dist(s, frames[at].at[i]) > 0.5 ? s : null)) : undefined}
          label={`Defensa ${o.defense.find(x => x.key === scheme)?.label.toLowerCase()} contra ${play.name.toLowerCase()} de ${rival.name}`} />
        <div className="bd-steps" role="group" aria-label="Pasos de la jugada">
          {frames.map((_, k) => <button key={k} aria-pressed={shown === k} className={shown === k ? 'on' : ''} onClick={() => { setPlaying(false); setStep(k); }}>{k === 0 ? 'Salida' : k}</button>)}
        </div>
        <div className="bd-step">
          {shown === 0 ? <p className="muted">Colocación de salida. Los cuadrados son los tuyos.</p> : <ul>{describePlay(play, names)[shown - 1].map(x => <li key={x}>{x}</li>)}</ul>}
          {screen && scheme === 'individual' && screen.k === 'salida' && <p className="bd-end">{short(by[screen.by])} defiende el bloqueo: {cov?.label.toLowerCase()}. {cov?.text}</p>}
        </div>
        <Legend />
      </section>
      <section className="panel bd-side">
        <h2>Contra {rival.name}</h2>
        <p className="muted">{shortDate(rival.date)}. {rival.favourite ? `Lo que más buscan es ${o.plays.find(x => x.key === rival.favourite)?.label.toLowerCase()}.` : <>Sabéis poco de cómo juegan: <a href="#/ojeo">manda un ojeador</a>.</>}</p>
        <div className="bd-weight-top"><h3>Defensa base</h3><SystemPick d={d} /></div>
        <Options field="defense" list={o.defense} value={scheme} />
        <h3>Contra el bloqueo directo</h3>
        <Options field="pnrCoverage" list={o.pnrCoverage} value={coverage} />
        {!direct && <p className="muted small">En esta jugada no hay bloqueo directo: elige pick and roll o cuernos para verlo.</p>}
        <h3>Emparejamientos</h3>
        {scheme === 'individual' ? (
          <>
            <ul className="bd-pairs">
              {rival.five.map((r, j) => (
                <li key={r.id}>
                  <span><b>{r.dorsal}</b> <a href={'#/jugador/' + r.id}>{lastName(r.name)}</a><small>{SLOTS[j]}</small></span>
                  <select aria-label={`Quién defiende a ${r.name}`} className={by[j] !== j ? 'changed' : ''} value={by[j]} onChange={e => swap(j, Number(e.target.value))}>{d.starters.map((id, i) => <option key={id} value={i}>{short(i)}</option>)}</select>
                </li>
              ))}
            </ul>
            <p className="muted small">{changed ? <>Los marcajes valen para este rival, mientras estén los dos en pista. <button className="link" onClick={reset}>Volver a cada uno con el suyo</button></> : 'Cada uno con el de su puesto. Al cambiar uno, los dos se intercambian el par.'}</p>
          </>
        ) : <p className="muted">En zona cada uno defiende un sitio, no a un jugador.</p>}
      </section>
    </>
  );
}
