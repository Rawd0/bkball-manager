import './Team.css';
import { useCallback, useEffect, useState } from 'react';
import { api, LICENSE, type PlayerInstructions, type PlayerRow, type Tactic, type TacticData } from '../api';
import { useGame } from '../App';
import { Attr, Condition, Loading, useLoad } from './shared';

const SLIDERS: { key: 'pace' | 'shotBias' | 'offRebFocus'; label: string; low: string; high: string; min: number }[] = [
  { key: 'pace', label: 'Ritmo', low: 'Posesiones largas', high: 'Correr siempre', min: 0 },
  { key: 'shotBias', label: 'Selección de tiro', low: 'Buscar dentro', high: 'Buscar el triple', min: -1 },
  { key: 'offRebFocus', label: 'Rebote ofensivo', low: 'Volver a defender', high: 'Cargar el rebote', min: 0 },
];
const DEF_SLIDERS: { key: 'defPressure' | 'fullCourt'; label: string; low: string; high: string }[] = [
  { key: 'defPressure', label: 'Agresividad', low: 'Conservadora', high: 'Agresiva (más robos y faltas)' },
  { key: 'fullCourt', label: 'Presión a toda pista', low: 'Nunca', high: 'Siempre (cansa y arriesga)' },
];

export const SLOT = ['Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];

/** Borrador de la táctica: se edita en local y se guarda de una vez */
export function useTacticDraft() {
  const { saveId, state, notify } = useGame();
  const { data, reload } = useLoad<TacticData>(`/api/saves/${saveId}/tactic`, [state.date]);
  const { data: squad } = useLoad<{ players: PlayerRow[] }>(`/api/saves/${saveId}/squad`, [state.date]);
  const [t, setT] = useState<Tactic | null>(null);
  const [starters, setStarters] = useState<string[]>([]);
  const [squadSel, setSquadSel] = useState<string[] | null>(null);
  const [instr, setInstr] = useState<Record<string, PlayerInstructions>>({});
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (data) { setT(data.tactic); setStarters(data.starters); setSquadSel(data.squad); setInstr(data.instructions); setDirty(false); }
  }, [data]);
  const touch = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setDirty(true); };
  const save = useCallback(async (quiet = false) => {
    try {
      const r = await api.put<{ familiarity: number; familiarityLoss: number }>(`/api/saves/${saveId}/tactic`, { tactic: t, starters, squad: squadSel, instructions: instr });
      setDirty(false);
      if (!quiet || r.familiarityLoss > 0) {
        notify(r.familiarityLoss > 0 ? `Táctica guardada. El equipo pierde ${r.familiarityLoss} puntos de dominio del sistema (ahora ${r.familiarity}).` : 'Táctica guardada.');
      }
      reload();
      return true;
    } catch (e) { notify((e as Error).message); return false; }
  }, [saveId, t, starters, squadSel, instr, notify, reload]);
  return {
    data, players: squad?.players ?? null, t, starters, squadSel, instr, dirty, save, reload,
    setT: touch(setT), setStarters: touch(setStarters), setSquadSel: touch(setSquadSel), setInstr: touch(setInstr),
  };
}
export type TacticDraft = ReturnType<typeof useTacticDraft>;

/** Quinteto inicial por puestos, con aviso si alguien juega fuera de su sitio */
export function LineupEditor({ d }: { d: TacticDraft }) {
  const { saveId, notify } = useGame();
  const players = d.players!;
  const byId = (id: string) => players.find(p => p.id === id);
  const toggleRest = async (v: boolean) => {
    try {
      await api.put(`/api/saves/${saveId}/tactic`, { autoRest: v });
      notify(v ? 'Rotación automática activada: los titulares muy cansados descansarán.' : 'Rotación automática desactivada: siempre salen tus titulares.');
      d.reload();
    } catch (e) { notify((e as Error).message); }
  };
  return (
    <section className="panel">
      <h2>Quinteto inicial</h2>
      <div className="half-court" role="group" aria-label="Distribución del quinteto">
            <svg viewBox="0 0 300 170" preserveAspectRatio="none" aria-hidden="true">
              <path d="M101 0v116h98V0M101 116a49 49 0 0 0 98 0M18 0v59a135 135 0 0 0 264 0V0M132 24h36" />
              <circle cx="150" cy="31" r="6" />
            </svg>
            {SLOT.map((label, i) => {
              const player = byId(d.starters[i]);
              return (
                <button key={label} aria-label={'Elegir ' + label + ': ' + (player?.name ?? 'Vacante')}
                  onClick={() => document.getElementById('slot-' + i)?.focus()}>
                  <b>{label}</b><span>{player?.name ?? 'Vacante'}</span>
                </button>
              );
            })}
          </div>
          <ul className="lineup">
        {SLOT.map((label, i) => {
          const p = byId(d.starters[i]);
          return (
            <li key={label}>
              <span className="slot">{label}</span>
              <select id={'slot-' + i} aria-label={`Titular de ${label.toLowerCase()}`} value={d.starters[i] ?? ''} onChange={e => {
                const next = [...d.starters];
                const swapIdx = next.indexOf(e.target.value);
                if (swapIdx >= 0) next[swapIdx] = next[i];
                next[i] = e.target.value;
                d.setStarters(next);
              }}>
                {players.map(pl => <option key={pl.id} value={pl.id}>{pl.pos} {pl.name} ({typeof pl.rating === 'number' ? pl.rating : '?'}){pl.injury ? ', lesionado' : ''}</option>)}
              </select>
              {p && <Attr v={p.rating} />}
              {p && <Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} />}
              {p && p.position !== i + 1 && (
                <span className={'oop' + ((p.posFit?.[i + 1]?.value ?? 0) < 70 ? ' bad' : '')}>
                  Fuera de su puesto: {p.posFit?.[i + 1] ? p.posFit[i + 1].label.toLowerCase() : 'no es su sitio'}. Rinde menos en tiro, defensa y manejo.
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted small">Cada titular juega en el puesto en el que lo pones. Los que entran desde el banquillo ocupan el puesto del que sale.</p>
      {d.data && (
        <label className="check">
          <input type="checkbox" checked={d.data.autoRest} onChange={e => toggleRest(e.target.checked)} />
          <span><strong>Rotación automática</strong><small>Si un titular llega muy cansado (estado físico por debajo del 62 %), sale de inicio un suplente de su posición.</small></span>
        </label>
      )}
    </section>
  );
}

/** Convocatoria del próximo partido: automática o elegida a mano, con los cupos a la vista */
export function SquadPanel({ d }: { d: TacticDraft }) {
  const data = d.data!, players = d.players!, starters = d.starters, sel = d.squadSel;
  const manual = sel !== null;
  const chosen = new Set(manual ? [...sel, ...starters] : data.matchSquad);
  const list = players.filter(p => chosen.has(p.id));
  const ext = list.filter(p => p.license === 'EXT').length;
  const jfl = list.filter(p => p.license === 'JFL').length;
  const { size, min, maxNonEu, minHomegrown } = data.rules;
  const order = [...players].sort((a, b) => Number(starters.includes(b.id)) - Number(starters.includes(a.id)) || a.position - b.position || b.ratingRaw - a.ratingRaw);
  const toggle = (id: string) => {
    if (!manual || starters.includes(id)) return;
    const cur = sel.filter(x => !starters.includes(x));
    if (!chosen.has(id) && chosen.size >= size) return;
    const next = chosen.has(id) ? cur.filter(x => x !== id) : [...cur, id];
    d.setSquadSel([...starters, ...next]);
  };
  return (
    <section className="panel squad-pick">
      <div className="row-between">
        <h2>Convocatoria</h2>
        <div className="tabs" role="radiogroup" aria-label="Modo de convocatoria">
          <button role="radio" aria-checked={!manual} className={!manual ? 'on' : ''} onClick={() => d.setSquadSel(null)}>Automática</button>
          <button role="radio" aria-checked={manual} className={manual ? 'on' : ''} onClick={() => d.setSquadSel([...new Set([...starters, ...data.matchSquad])].slice(0, size))}>Elegir yo</button>
        </div>
      </div>
      <p className="muted small">
        {manual ? 'Marca a los que van al partido. Si alguno se lesiona antes, entra el mejor disponible en su lugar.' : 'El cuerpo técnico elige a los mejores en forma. Así iría ahora mismo:'}
      </p>
      <div className="quota">
        <span className={list.length > size || list.length < min ? 'bad' : ''}><b>{list.length}</b>/{size} convocados</span>
        <span className={jfl < minHomegrown ? 'bad' : ''} title="Jugadores de formación: hacen falta al menos 4 si los tienes">Formación <b>{jfl}</b> (mín. {minHomegrown})</span>
        <span className={ext > maxNonEu ? 'bad' : ''} title="Extracomunitarios sin pasaporte comunitario">Extracomunitarios <b>{ext}</b> (máx. {maxNonEu})</span>
      </div>
      <ul className="squad-list">
        {order.map(p => {
          const isStarter = starters.includes(p.id);
          const on = chosen.has(p.id);
          return (
            <li key={p.id} className={(on ? 'on' : '') + (p.injury ? ' out' : '')}>
              <label>
                <input type="checkbox" checked={on} disabled={!manual || isStarter} onChange={() => toggle(p.id)} />
                <span className="pos">{p.pos}</span>
                <span className="nm">{p.name}{isStarter && <small>Titular</small>}</span>
                <span className={'lic lic-' + p.license} title={LICENSE[p.license]}>{p.license}</span>
                <Attr v={p.rating} />
                <Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} />
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Ataque: ritmo, tiro, rebote y peso de cada sistema */
export function AttackEditor({ d }: { d: TacticDraft }) {
  const t = d.t!;
  const opts = d.data!.options.plays;
  const total = opts.reduce((a, o) => a + (t.plays[o.key] ?? 0), 0) || 1;
  return (
    <section className="panel">
      <h2>Ataque</h2>
      {SLIDERS.map(s => (
        <label key={s.key} className="slider">
          <span className="slider-label">{s.label}</span>
          <input type="range" min={s.min} max={1} step={0.05} value={t[s.key]} onChange={e => d.setT({ ...t, [s.key]: Number(e.target.value) })} />
          <span className="slider-ends"><small>{s.low}</small><small>{s.high}</small></span>
        </label>
      ))}
      <h3 className="sub">Sistemas</h3>
      <p className="muted small">Cuánto busca el equipo cada sistema. Los ejecutores salen del puesto que ocupa cada uno en pista.</p>
      <div className="plays">
        {opts.map(o => (
          <label key={o.key} className="play">
            <span><strong>{o.label}</strong><small>{o.text}</small></span>
            <input type="range" min={0} max={50} step={1} value={t.plays[o.key] ?? 0} onChange={e => d.setT({ ...t, plays: { ...t.plays, [o.key]: Number(e.target.value) } })} />
            <b>{Math.round((100 * (t.plays[o.key] ?? 0)) / total)}%</b>
          </label>
        ))}
      </div>
    </section>
  );
}

/** Defensa: esquema base, bloqueo directo, agresividad y presión */
export function DefenseEditor({ d }: { d: TacticDraft }) {
  const t = d.t!;
  const o = d.data!.options;
  const Choice = ({ field, list }: { field: 'defense' | 'pnrCoverage'; list: { key: string; label: string; text: string }[] }) => (
    <div className="choice-list compact" role="radiogroup">
      {list.map(x => (
        <label key={x.key} className={'choice' + (t[field] === x.key ? ' on' : '')}>
          <input type="radio" name={field} checked={t[field] === x.key} onChange={() => d.setT({ ...t, [field]: x.key })} />
          <span><strong>{x.label}</strong><small>{x.text}</small></span>
        </label>
      ))}
    </div>
  );
  return (
    <section className="panel">
      <h2>Defensa</h2>
      <h3 className="sub">Defensa base</h3>
      <Choice field="defense" list={o.defense} />
      <h3 className="sub">Contra el bloqueo directo</h3>
      <Choice field="pnrCoverage" list={o.pnrCoverage} />
      {DEF_SLIDERS.map(s => (
        <label key={s.key} className="slider">
          <span className="slider-label">{s.label}</span>
          <input type="range" min={0} max={1} step={0.05} value={t[s.key] ?? 0} onChange={e => d.setT({ ...t, [s.key]: Number(e.target.value) })} />
          <span className="slider-ends"><small>{s.low}</small><small>{s.high}</small></span>
        </label>
      ))}
      <p className="muted small">Cambiar de defensa base o de cómo se defiende el bloqueo también resta dominio del sistema.</p>
    </section>
  );
}

/** Instrucciones individuales de ataque y defensa. Con `opponents`, se puede asignar un marcaje */
export function InstructionsEditor({ d, only, opponents }: {
  d: TacticDraft; only?: string[]; opponents?: { id: string; name: string; pos: string }[];
}) {
  const players = d.players!.filter(p => !only || only.includes(p.id)).sort((a, b) => a.position - b.position || b.ratingRaw - a.ratingRaw);
  const set = (id: string, patch: Partial<PlayerInstructions>) => {
    const cur = { ...(d.instr[id] ?? {}), ...patch };
    const next = { ...d.instr, [id]: cur };
    d.setInstr(next);
  };
  return (
    <section className="panel">
      <h2>Instrucciones individuales</h2>
      <p className="muted small">
        Lo que pides a cada jugador. Tirar más o en su zona favorita le da más balones; organizador lleva el balón y reparte;
        agresivo en defensa roba más pero hace más faltas.{opponents ? ' El marcaje le asigna un rival al que seguir todo el partido.' : ''}
      </p>
      <div className="scroll">
        <table className="grid instr">
          <thead>
            <tr>
              <th className="l">Jugador</th><th className="l">Tiros</th><th className="l">Zona</th>
              <th title="Lleva el balón y busca el pase">Organiza</th><th title="Va al rebote ofensivo">Rebote of.</th>
              <th className="l">Defensa</th>{opponents && <th className="l">Marcaje</th>}
            </tr>
          </thead>
          <tbody>
            {players.map(p => {
              const i = d.instr[p.id] ?? {};
              const custom = Object.keys(i).some(k => (i as Record<string, unknown>)[k] != null && (i as Record<string, unknown>)[k] !== false && (i as Record<string, unknown>)[k] !== 0);
              return (
                <tr key={p.id} className={custom ? 'custom' : ''}>
                  <td className="l"><span className="tr-pos">{p.pos}</span>{p.name}</td>
                  <td className="l">
                    <select aria-label={`Tiros de ${p.name}`} value={i.shots ?? 0} onChange={e => set(p.id, { shots: Number(e.target.value) as -1 | 0 | 1 })}>
                      <option value={-1}>Menos</option><option value={0}>Normal</option><option value={1}>Más</option>
                    </select>
                  </td>
                  <td className="l">
                    <select aria-label={`Zona de tiro de ${p.name}`} value={i.zone ?? 'auto'} onChange={e => set(p.id, { zone: e.target.value as PlayerInstructions['zone'] })}>
                      <option value="auto">Lo que salga</option><option value="dentro">Cerca del aro</option><option value="triple">Triple</option>
                    </select>
                  </td>
                  <td><input type="checkbox" aria-label={`${p.name} organiza`} checked={!!i.creator} onChange={e => set(p.id, { creator: e.target.checked })} /></td>
                  <td><input type="checkbox" aria-label={`${p.name} va al rebote ofensivo`} checked={!!i.crash} onChange={e => set(p.id, { crash: e.target.checked })} /></td>
                  <td className="l">
                    <select aria-label={`Defensa de ${p.name}`} value={i.defense ?? 'normal'} onChange={e => set(p.id, { defense: e.target.value as PlayerInstructions['defense'] })}>
                      <option value="conservadora">Conservadora</option><option value="normal">Normal</option><option value="agresiva">Agresiva</option>
                    </select>
                  </td>
                  {opponents && (
                    <td className="l">
                      <select aria-label={`Marcaje de ${p.name}`} value={i.mark ?? ''} onChange={e => set(p.id, { mark: e.target.value || null })}>
                        <option value="">El de su puesto</option>
                        {opponents.map(o => <option key={o.id} value={o.id}>{o.pos} {o.name}</option>)}
                      </select>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const TABS = [['equipo', 'Quinteto y convocatoria'], ['ataque', 'Ataque'], ['defensa', 'Defensa'], ['individual', 'Instrucciones individuales']] as const;

export function TacticPage() {
  const d = useTacticDraft();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('equipo');
  if (!d.t || !d.players || !d.data) return <Loading />;
  return (
    <div className="playbook">
      <div className="page-head row-between">
        <div>
          <h1>Táctica</h1>
          <p className="muted">Los cambios se aplican desde el próximo partido. Dominio del sistema: <strong>{d.data.familiarity}/100</strong>; los cambios grandes lo reducen y el equipo tarda unos partidos en recuperarlo.</p>
        </div>
        <button className="btn primary" onClick={() => d.save()} disabled={!d.dirty}>{d.dirty ? 'Guardar táctica' : 'Guardada'}</button>
      </div>
      <div className="tabs page-tabs" role="tablist">
        {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === 'equipo' && <div className="tactic-grid"><LineupEditor d={d} /><SquadPanel d={d} /></div>}
      {tab === 'ataque' && <AttackEditor d={d} />}
      {tab === 'defensa' && <DefenseEditor d={d} />}
      {tab === 'individual' && <InstructionsEditor d={d} />}
    </div>
  );
}
