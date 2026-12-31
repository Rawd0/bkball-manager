import { useState } from 'react';
import { api, licenseTag, quotaName, type PlayerRow } from '../api';
import { useGame } from '../App';
import { LineupLists } from './LineupLists';
import { Attr, Condition, PlayerAvatar, ShapeTag } from './shared';
import { LineupEditor, SquadPanel, type TacticDraft } from './TacticPage';
import './MatchLineup.css';

const SLOT = ['Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];

/** Previa: quién juega, resumido. Los editores y la gestión de listas se abren con un botón */
export function MatchLineup({ d }: { d: TacticDraft }) {
  const { saveId, state: { country } } = useGame();
  const [edit, setEdit] = useState(false), [lists, setLists] = useState(false);
  const data = d.data!, L = data.lineups, players = d.players!;
  const byId = new Map(players.map(p => [p.id, p]));
  const chosen = new Set(d.squadSel !== null ? [...d.squadSel, ...d.starters] : data.matchSquad);
  const called = players.filter(p => chosen.has(p.id)), bench = called.filter(p => !d.starters.includes(p.id)).sort((a, b) => a.position - b.position || b.ratingRaw - a.ratingRaw);
  const { size, min, maxNonEu, minHomegrown } = data.rules;
  const jfl = called.filter(p => p.license === 'JFL').length, ext = called.filter(p => p.license === 'EXT').length;
  const pick = (id: string) => d.system(async () => { await api.put(`/api/saves/${saveId}/tactic/lineups/${id}`, { active: true }); }, '');
  const names = (l: PlayerRow[]) => l.map(p => p.name).join(', ');
  const hurt = called.filter(p => p.injury), short = called.filter(p => !p.injury && p.safeMinutes !== null), tired = called.filter(p => !p.injury && p.condition < 65);
  const oop = d.starters.map((id, i) => ({ p: byId.get(id), i })).filter(x => x.p && (x.p.posFit?.[x.i + 1]?.value ?? (x.p.position === x.i + 1 ? 100 : 0)) < 70);
  const warn = [
    called.length < min || called.length > size ? `Hay ${called.length} convocados: tienen que ser entre ${min} y ${size}.` : '',
    jfl < minHomegrown ? `Faltan jugadores para el cupo de ${quotaName(country).toLowerCase()}: hay ${jfl} de ${minHomegrown}.` : '',
    maxNonEu < 99 && ext > maxNonEu ? `Sobran extracomunitarios: hay ${ext} y caben ${maxNonEu}.` : '',
    hurt.length ? `De baja: ${names(hurt)}. En su lugar entrará el mejor disponible.` : '',
    ...L.gone.map(g => `${g.name} ya no está en el equipo${g.by ? `: en su puesto entra ${g.by}` : ''}.`),
    oop.length ? `Fuera de su puesto: ${oop.map(x => `${x.p!.name} de ${SLOT[x.i].toLowerCase()}`).join(', ')}.` : '',
  ].filter(Boolean);
  const notes = [
    tired.length ? `Llegan cansados: ${tired.map(p => `${p.name} (${p.condition} %)`).join(', ')}.` : '',
    short.length > 5 ? `${short.length} convocados están cortos de forma: conviene repartir los minutos. El asistente ya lo tiene en cuenta en los cambios.` : short.length ? `Cortos de forma: ${short.map(p => `${p.name} (no más de ${p.safeMinutes} minutos)`).join(', ')}.` : '',
  ].filter(Boolean);

  return (
    <>
      <section className="panel ml">
        <div className="ml-head">
          <h2>Quién juega</h2>
          {L.lists.length > 1 && (
            <label className="ml-pick"><span>Lista</span>
              <select value={L.active} onChange={e => pick(e.target.value)}>
                {L.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
          )}
          <div className="ml-acts">
            <button className="btn" aria-expanded={edit} aria-controls="ml-edit" onClick={() => setEdit(!edit)}>{edit ? 'Ocultar quinteto y convocatoria' : 'Cambiar quinteto y convocatoria'}</button>
            <button className="btn" aria-expanded={lists} aria-controls="ml-lists" onClick={() => setLists(!lists)}>{lists ? 'Ocultar listas guardadas' : 'Listas guardadas'}</button>
          </div>
        </div>
        <ol className="ml-five">
          {SLOT.map((s, i) => {
            const p = byId.get(d.starters[i]);
            return (
              <li key={s}>
                <PlayerAvatar portrait={p?.portrait} />
                <span className="ml-who"><small>{s}</small>{p ? <a href={'#/jugador/' + p.id}>{p.name}</a> : 'Vacante'}</span>
                {p && <Attr v={p.rating} />}
                {p && <span className="ml-state"><Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} />{!p.injury && <ShapeTag p={p} />}</span>}
              </li>
            );
          })}
        </ol>
        <p className="ml-bench"><strong>Banquillo ({bench.length}):</strong> {bench.length ? names(bench) : 'nadie'}.</p>
        <p className="muted small">{called.length} convocados{minHomegrown > 0 && `, ${jfl} ${licenseTag('JFL', country)} (mínimo ${minHomegrown})`}{maxNonEu < 99 && `, ${ext} EXT (máximo ${maxNonEu})`}.</p>
        {warn.length > 0 && <ul className="ml-warn">{warn.map(x => <li key={x}>{x}</li>)}</ul>}
        {notes.length > 0 && <ul className="ml-notes">{notes.map(x => <li key={x}>{x}</li>)}</ul>}
      </section>
      <div id="ml-lists">{lists && <LineupLists d={d} />}</div>
      <div id="ml-edit">{edit && <div className="tactic-grid"><LineupEditor d={d} /><SquadPanel d={d} /></div>}</div>
    </>
  );
}
