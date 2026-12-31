import { RolesPanel } from './Roles';
import { BoardTab } from './board/Board';
import { playShare, type BoardData } from './board/data';
import './Team.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, licenseName, licenseTag, quotaName, type PlanRule, type PlayerInstructions, type PlayerRow, type Tactic, type TacticData } from '../api';
import { go, useGame } from '../App';
import { LineupLists } from './LineupLists';
import { visibleById } from '../history';
import { Attr, Condition, Loading, PlayerAvatar, ShapeTag, useChange, useLoad } from './shared';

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

/** Táctica en edición: cada cambio se guarda solo, un instante después de hacerlo. Se edita un sistema cada vez */
export function useTacticDraft() {
  const { saveId, state, notify } = useGame();
  const { data, reload } = useLoad<TacticData>(`/api/saves/${saveId}/tactic`, [state.date]);
  const { data: squad } = useLoad<{ players: PlayerRow[] }>(`/api/saves/${saveId}/squad`, [state.date]);
  const [t, setT] = useState<Tactic | null>(null);
  const [sel, setSel] = useState('');
  const selRef = useRef('');
  const [plan, setPlan] = useState<PlanRule[]>([]);
  const [starters, setStarters] = useState<string[]>([]);
  // Lista a la que pertenecen el quinteto y la convocatoria que hay en pantalla
  const [listId, setListId] = useState('');
  const [squadSel, setSquadSel] = useState<string[] | null>(null);
  const [instr, setInstr] = useState<Record<string, PlayerInstructions>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  // Cada cambio sube la versión: al terminar un guardado solo se da por guardado si no ha habido cambios después
  const ver = useRef(0);
  // Versión cuyo guardado falló (p. ej. convocatoria que no cumple los cupos): no se reintenta hasta el siguiente cambio
  const failed = useRef(-1);
  useChange(() => {
    if (!data) return;
    const id = data.systems.some(x => x.id === selRef.current) ? selRef.current : data.activeSystem;
    selRef.current = id;
    setSel(id);
    setT(data.systems.find(x => x.id === id)!.tactic);
    setPlan(data.gamePlan); setListId(data.lineups.active); setStarters(data.starters); setSquadSel(data.squad); setInstr(data.instructions); setDirty(false);
  }, [data]);
  const touch = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); ver.current++; setDirty(true); };
  /** `insist`: vuelve a decir por qué no se guarda aunque ya se haya dicho (al pulsar algo que lo necesita) */
  const save = useCallback(async (quiet = true, insist = false) => {
    const v = ver.current;
    setSaving(true);
    try {
      const r = await api.put<{ familiarity: number; familiarityLoss: number }>(`/api/saves/${saveId}/tactic`,
        { tactic: t, systemId: selRef.current, lineup: listId, starters, squad: squadSel, instructions: instr, gamePlan: plan });
      if (!quiet || r.familiarityLoss > 0) {
        notify(r.familiarityLoss > 0 ? `Cambio aplicado: os costará unos ${r.familiarityLoss} puntos de dominio de este sistema. Si lo dejas como estaba antes de entrenar, no pierdes nada.` : 'Táctica guardada.');
      }
      // Si mientras tanto se ha cambiado algo más, se guarda en la siguiente pasada y no se pisa lo que hay en pantalla
      if (ver.current === v) { setDirty(false); reload(); }
      return true;
    } catch (e) {
      if (insist || failed.current !== v) notify((e as Error).message);
      failed.current = v;
      return false;
    }
    finally { setSaving(false); }
  }, [saveId, t, listId, starters, squadSel, instr, plan, notify, reload]);
  // Guardado automático: medio segundo después del último cambio
  useEffect(() => {
    if (!dirty || failed.current === ver.current) return;
    const id = window.setTimeout(() => { void save(true); }, 500);
    return () => window.clearTimeout(id);
  }, [dirty, save]);
  // Al salir de la página con algo pendiente, se guarda igualmente
  const pending = useRef<{ dirty: boolean; save: typeof save }>({ dirty, save });
  pending.current = { dirty, save };
  useEffect(() => () => { if (pending.current.dirty) void pending.current.save(true); }, []);
  /** Cambia el sistema que se edita (guarda antes lo pendiente) */
  const select = async (id: string) => {
    if (id === selRef.current) return;
    if (dirty && !(await save(true, true))) return;
    selRef.current = id;
    setSel(id);
    const sys = data?.systems.find(x => x.id === id);
    if (sys && !dirty) setT(sys.tactic);
  };
  /** Acciones sobre los sistemas (se aplican al momento) */
  const system = async (fn: () => Promise<{ created?: string } | unknown>, ok: string) => {
    if (dirty && !(await save(true, true))) return;
    try {
      const r = await fn() as { created?: string };
      if (r?.created) selRef.current = r.created;
      if (ok) notify(ok);
      reload();
    } catch (e) { notify((e as Error).message); }
  };
  return {
    data, players: squad?.players ?? null, t, sel, plan, starters, squadSel, instr, dirty, saving, save, reload, select, system,
    setT: touch(setT), setPlan: touch(setPlan), setStarters: touch(setStarters), setSquadSel: touch(setSquadSel), setInstr: touch(setInstr),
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
                  onClick={() => visibleById('slot-' + i)?.focus()}>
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
              <div className="lineup-player">{p ? <a href={'#/jugador/' + p.id} title={`Ficha de ${p.name}`} aria-label={`Ficha de ${p.name}`}><PlayerAvatar portrait={p.portrait} /></a> : <PlayerAvatar />}<select id={'slot-' + i} aria-label={`Titular de ${label.toLowerCase()}`} value={d.starters[i] ?? ''} onChange={e => {
                const next = [...d.starters];
                const swapIdx = next.indexOf(e.target.value);
                if (swapIdx >= 0) next[swapIdx] = next[i];
                next[i] = e.target.value;
                d.setStarters(next);
              }}>
                {players.map(pl => <option key={pl.id} value={pl.id}>{pl.pos} {pl.name} ({typeof pl.rating === 'number' ? pl.rating : '?'}){pl.injury ? ', lesionado' : ''}</option>)}
              </select></div>
              {p && <Attr v={p.rating} />}
              {p && <Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} />}
              {p && !p.injury && p.safeMinutes !== null && <ShapeTag p={p} />}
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
          <span><strong>Rotación automática</strong><small>Si un titular llega muy cansado (frescura por debajo del 62 %), sale de inicio un suplente de su posición.</small></span>
        </label>
      )}
    </section>
  );
}

/** Convocatoria del próximo partido: automática o elegida a mano, con los cupos a la vista */
export function SquadPanel({ d }: { d: TacticDraft }) {
  const data = d.data!, players = d.players!, starters = d.starters, sel = d.squadSel;
  const manual = sel !== null, { country } = useGame().state;
  const chosen = new Set(manual ? [...sel, ...starters] : data.matchSquad);
  const list = players.filter(p => chosen.has(p.id));
  const ext = list.filter(p => p.license === 'EXT').length;
  const jfl = list.filter(p => p.license === 'JFL').length;
  const { size, min, maxNonEu, minHomegrown } = data.rules;
  // Primero los convocados y después el resto; dentro de cada grupo, por puesto (base, escolta, alero…)
  const order = [...players].sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)) || a.position - b.position || b.ratingRaw - a.ratingRaw);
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
        <span className={jfl < minHomegrown ? 'bad' : ''} title={minHomegrown > 0 ? `En la convocatoria hacen falta al menos ${minHomegrown} ${country.quota}` : 'Esta lista es para Europa: allí no hay mínimo'}>{quotaName(country)} <b>{jfl}</b>{minHomegrown > 0 && ` (mín. ${minHomegrown})`}</span>
        {maxNonEu < 99 && <span className={ext > maxNonEu ? 'bad' : ''} title="Extracomunitarios sin pasaporte comunitario">Extracomunitarios <b>{ext}</b> (máx. {maxNonEu})</span>}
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
                <span className="nm"><a href={'#/jugador/' + p.id}>{p.name}</a>{(isStarter || p.youth) && <small>{[isStarter && 'Titular', p.youth && 'Filial'].filter(Boolean).join(', ')}</small>}</span>
                <span className={'lic lic-' + p.license} title={licenseName(p.license, country)}>{licenseTag(p.license, country)}</span>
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
  const { saveId } = useGame();
  const { data: board } = useLoad<BoardData>(`/api/saves/${saveId}/board`, []);
  const own = (board?.plays ?? []).filter(p => p.steps.length), drawn = own.map(p => p.id);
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
      <h3 className="sub">Jugadas</h3>
      <p className="muted small">Cuánto busca el equipo cada jugada en este sistema. Los ejecutores salen del puesto que ocupa cada uno en pista.</p>
      <div className="plays">
        {opts.map(o => (
          <label key={o.key} className="play">
            <span><strong>{o.label}</strong><small>{o.text}</small></span>
            <input type="range" min={0} max={50} step={1} value={t.plays[o.key] ?? 0} onChange={e => d.setT({ ...t, plays: { ...t.plays, [o.key]: Number(e.target.value) } })} />
            <b>{playShare(d, t.plays[o.key] ?? 0, drawn)}%</b>
          </label>
        ))}
      </div>
      <h3 className="sub">Tus jugadas</h3>
      {own.length > 0 ? (
        <div className="plays">
          {own.map(p => (
            <label key={p.id} className="play">
              <span><strong>{p.name}</strong><small>Dominio {p.known} de 100</small></span>
              <input type="range" min={0} max={50} step={1} value={t.ownWeights?.[p.id] ?? 0} onChange={e => d.setT({ ...t, ownWeights: { ...t.ownWeights, [p.id]: Number(e.target.value) } })} />
              <b>{playShare(d, t.ownWeights?.[p.id] ?? 0, drawn)}%</b>
            </label>
          ))}
        </div>
      ) : null}
      <p className="muted small">{own.length ? 'Se dibujan y se cambian en la ' : 'Puedes dibujar las tuyas en la '}<a href="#/tactica/pizarra">pizarra</a>.</p>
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
      <p className="muted small">Cambiar de defensa base o de cómo se defiende el bloqueo también resta dominio de este sistema.</p>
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
                  <td className="l"><span className="tr-pos">{p.pos}</span><a href={'#/jugador/' + p.id}>{p.name}</a></td>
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

/** Barra de sistemas: cuál se edita, cuál se usa de inicio y cuánto lo domina el equipo */
export function SystemBar({ d }: { d: TacticDraft }) {
  const { saveId } = useGame();
  const data = d.data!;
  const cur = data.systems.find(x => x.id === d.sel);
  const base = `/api/saves/${saveId}/tactic`;
  return (
    <section className="panel systems">
      <div className="sys-list" role="tablist" aria-label="Sistemas de juego">
        {data.systems.map(s => (
          <button key={s.id} role="tab" aria-selected={s.id === d.sel} className={'sys' + (s.id === d.sel ? ' on' : '')} onClick={() => d.select(s.id)}>
            <span className="sys-name">{s.name}</span>
            <span className="sys-meta">
              {s.id === data.activeSystem && <span className="sys-badge">De inicio</span>}
              <span className="know-bar" title={`Dominio medio: ${s.familiarity}/100`}><i style={{ width: s.familiarity + '%' }} /></span>
              <small>{s.familiarity}</small>
            </span>
          </button>
        ))}
        {data.systems.length < data.maxSystems && (
          <button className="sys sys-new" onClick={() => {
            const name = prompt('Nombre del nuevo sistema (empieza como copia del que estás viendo):', '');
            if (name !== null) d.system(() => api.post(`${base}/systems`, { name, from: d.sel }), 'Sistema creado. Los jugadores lo dominan como el original hasta que lo cambies.');
          }}>+ Nuevo sistema</button>
        )}
      </div>
      {cur && (
        <div className="sys-actions">
          {cur.id !== data.activeSystem
            ? <button className="btn" onClick={() => d.system(() => api.put(base, { activeSystem: cur.id }), `«${cur.name}» será el sistema de inicio.`)}>Usar de inicio</button>
            : <span className="muted small">Es el sistema con el que se empieza el partido.</span>}
          <button className="link" onClick={() => {
            const name = prompt('Nuevo nombre del sistema:', cur.name);
            if (name) d.system(() => api.put(`${base}/systems/${cur.id}`, { name }), 'Sistema renombrado.');
          }}>Renombrar</button>
          {data.systems.length > 1 && (
            <button className="link danger" onClick={() => {
              if (confirm(`¿Borrar «${cur.name}»? Se pierde lo que los jugadores habían aprendido de él.`)) d.system(() => api.del(`${base}/systems/${cur.id}`), 'Sistema borrado.');
            }}>Borrar</button>
          )}
        </div>
      )}
    </section>
  );
}

/** Opciones de momento de partido de un sistema: reloj, faltas, qué cerrar, rotación y a quién buscar */
export function GameOptionsEditor({ d }: { d: TacticDraft }) {
  const t = d.t!;
  const o = d.data!.options;
  const players = d.players!;
  const Choice = <K extends 'clock' | 'fouls' | 'defFocus' | 'rotation'>({ field, list, def }: { field: K; list: { key: string; label: string; text: string }[]; def: string }) => (
    <div className="choice-list compact" role="radiogroup">
      {list.map(x => (
        <label key={x.key} className={'choice' + ((t[field] ?? def) === x.key ? ' on' : '')}>
          <input type="radio" name={field} checked={(t[field] ?? def) === x.key} onChange={() => d.setT({ ...t, [field]: x.key })} />
          <span><strong>{x.label}</strong><small>{x.text}</small></span>
        </label>
      ))}
    </div>
  );
  return (
    <section className="panel">
      <h2>Momento de partido</h2>
      <p className="muted small">Ajustes para cuándo usar este sistema. Cambiarlos casi no cuesta dominio; puedes tocarlos también en el directo.</p>
      <div className="opt-grid">
        <div><h3 className="sub">Reloj</h3><Choice field="clock" list={o.clock} def="normal" /></div>
        <div><h3 className="sub">Faltas</h3><Choice field="fouls" list={o.fouls} def="normal" /></div>
        <div><h3 className="sub">Qué cerrar en defensa</h3><Choice field="defFocus" list={o.defFocus} def="equilibrada" /></div>
        <div><h3 className="sub">Rotación</h3><Choice field="rotation" list={o.rotation} def="normal" /></div>
      </div>
      <label className="field goto">
        <span>Balones a…</span>
        <select value={t.goTo ?? ''} onChange={e => d.setT({ ...t, goTo: e.target.value || null })}>
          <option value="">Nadie en especial</option>
          {[...players].sort((a, b) => b.ratingRaw - a.ratingRaw).map(p => <option key={p.id} value={p.id}>{p.pos} {p.name}</option>)}
        </select>
        <small className="muted">El equipo busca a este jugador en ataque (si está en pista): más tiros para él.</small>
      </label>
    </section>
  );
}

/** Plan de partido: cambios de sistema automáticos según el marcador */
export function GamePlanEditor({ d }: { d: TacticDraft }) {
  const data = d.data!;
  const rules = d.plan;
  const set = (i: number, patch: Partial<PlanRule>) => d.setPlan(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const name = (id: string) => data.systems.find(s => s.id === id)?.name ?? '';
  return (
    <section className="panel">
      <h2>Plan de partido</h2>
      <p className="muted small">
        El asistente cambia de sistema solo cuando se cumple una condición (manda la primera que se cumpla) y vuelve al de inicio
        cuando ya no se cumple ninguna. Si en el directo eliges un sistema a mano, el plan se apaga hasta que lo vuelvas a activar.
      </p>
      {data.systems.length < 2 && <p className="tr-explain">Crea al menos un segundo sistema (por ejemplo, uno para remontar) para poder usarlo en el plan.</p>}
      <ol className="plan-rules">
        {rules.map((r, i) => (
          <li key={i}>
            <select aria-label="Condición" value={r.when} onChange={e => set(i, { when: e.target.value as PlanRule['when'], margin: e.target.value === 'final_igualado' ? 4 : 10 })}>
              {data.options.planWhen.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
            <label className="num">
              <span>{r.when === 'final_igualado' ? 'diferencia máx.' : 'por'}</span>
              <input type="number" min={r.when === 'final_igualado' ? 0 : 1} max={30} value={r.margin} onChange={e => set(i, { margin: Number(e.target.value) })} /> <span>pts</span>
            </label>
            {r.when !== 'final_igualado' && (
              <label className="num"><span>desde el</span>
                <select value={r.fromPeriod} onChange={e => set(i, { fromPeriod: Number(e.target.value) })}>
                  {[1, 2, 3, 4].map(q => <option key={q} value={q}>{q}.º cuarto</option>)}
                </select>
              </label>
            )}
            <span className="arrow">jugar</span>
            <select aria-label="Sistema" value={r.systemId} onChange={e => set(i, { systemId: e.target.value })}>
              {data.systems.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button className="link danger" onClick={() => d.setPlan(rules.filter((_, j) => j !== i))}>Quitar</button>
          </li>
        ))}
      </ol>
      {rules.length < data.maxPlanRules && data.systems.length > 1 && (
        <button className="btn" onClick={() => d.setPlan([...rules, { when: 'perdiendo', margin: 10, fromPeriod: 3, systemId: data.systems.find(s => s.id !== data.activeSystem)?.id ?? data.activeSystem }])}>
          Añadir condición
        </button>
      )}
      {rules.length > 0 && (
        <p className="muted small">Resumen: {rules.map(r => `${r.when === 'final_igualado' ? `final igualado (±${r.margin})` : `${r.when} de ${r.margin}+ desde el ${r.fromPeriod}.º`} → ${name(r.systemId)}`).join('; ')}.</p>
      )}
    </section>
  );
}

/** Dominio del sistema que se edita, jugador a jugador */
export function FamiliarityPanel({ d }: { d: TacticDraft }) {
  const data = d.data!;
  const list = d.players!.filter(p => data.playerFam[p.id]).map(p => ({ p, f: data.playerFam[p.id] }))
    .sort((a, b) => (a.f.sys[d.sel] ?? 0) - (b.f.sys[d.sel] ?? 0));
  return (
    <section className="panel fam-panel">
      <h2>Dominio del sistema</h2>
      <p className="muted small">Quién conoce este sistema. Los que no lo dominan pierden más balones y el equipo juega con menos cohesión. Se aprende con las sesiones de táctica y de preparación de partido, y jugando.</p>
      <ul className="fam-list">
        {list.map(({ p, f }) => {
          const v = f.sys[d.sel] ?? 0;
          return (
            <li key={p.id} className={v < 40 ? 'low' : ''}>
              <span className="pos">{p.pos}</span><span className="nm"><a href={'#/jugador/' + p.id}>{p.name}</a>{f.newcomer && <small>Recién llegado</small>}</span>
              <span className="know-bar"><i style={{ width: v + '%' }} /></span><b>{v}</b>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const TABS = [['equipo', 'Quinteto y convocatoria'], ['pizarra', 'Pizarra'], ['roles', 'Roles y minutos'], ['ataque', 'Ataque'], ['defensa', 'Defensa'], ['partido', 'Momento de partido'], ['plan', 'Plan de partido'], ['individual', 'Instrucciones individuales']] as const;

/** `open`: la pestaña va en la dirección (#/tactica/pizarra), así «atrás» vuelve a la misma */
export function TacticPage({ open }: { open?: string }) {
  const d = useTacticDraft();
  const tab = TABS.find(([k]) => k === open)?.[0] ?? 'equipo';
  if (!d.t || !d.players || !d.data) return <Loading />;
  return (
    <div className="playbook">
      <div className="page-head row-between">
        <div>
          <h1>Táctica</h1>
          <p className="muted">Dominio del sistema de inicio: <strong>{d.data.familiarity} de 100</strong>. Los cambios grandes lo reducen.</p>
        </div>
        <span className="muted small autosave" role="status" aria-live="polite">{d.dirty || d.saving ? 'Guardando…' : 'Cambios guardados'}</span>
      </div>
      <div className="tabs page-tabs" role="tablist">
        {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k === 'equipo' ? 'tactica' : `tactica/${k}`)}>{label}</button>)}
      </div>
      {(tab === 'ataque' || tab === 'defensa' || tab === 'partido') && <SystemBar d={d} />}
      {tab === 'pizarra' && <BoardTab d={d} />}
      {tab === 'equipo' && <LineupLists d={d} />}
      {tab === 'equipo' && <div className="tactic-grid"><LineupEditor d={d} /><SquadPanel d={d} /></div>}
      {tab === 'roles' && <RolesPanel />}
      {tab === 'ataque' && <div className="tactic-grid wide-left"><AttackEditor d={d} /><FamiliarityPanel d={d} /></div>}
      {tab === 'defensa' && <DefenseEditor d={d} />}
      {tab === 'partido' && <GameOptionsEditor d={d} />}
      {tab === 'plan' && <GamePlanEditor d={d} />}
      {tab === 'individual' && <InstructionsEditor d={d} />}
    </div>
  );
}
