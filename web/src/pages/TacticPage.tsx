import './Team.css';
import { useEffect, useState } from 'react';
import { api, LICENSE, type PlayerRow, type Tactic } from '../api';
import { useGame } from '../App';
import { Attr, Condition, Loading, useLoad } from './shared';

const PLAYS: [string, string, string][] = [
  ['pickAndRoll', 'Pick and roll', 'El base y el pívot; tiros de todo tipo'],
  ['post', 'Juego de poste', 'Balón dentro para los interiores'],
  ['isolation', 'Aislamiento', 'Uno contra uno de tu mejor creador'],
  ['offScreen', 'Salida de bloqueos', 'Tiros liberados para los tiradores'],
  ['cutsMotion', 'Cortes y movimiento', 'Circulación de balón, muchas asistencias'],
  ['drive', 'Penetración', 'Ataques directos al aro'],
];

const SLIDERS: { key: keyof Tactic; label: string; low: string; high: string; min: number }[] = [
  { key: 'pace', label: 'Ritmo', low: 'Posesiones largas', high: 'Correr siempre', min: 0 },
  { key: 'shotBias', label: 'Selección de tiro', low: 'Buscar dentro', high: 'Buscar el triple', min: -1 },
  { key: 'offRebFocus', label: 'Rebote ofensivo', low: 'Volver a defender', high: 'Cargar el rebote', min: 0 },
  { key: 'defPressure', label: 'Presión defensiva', low: 'Conservadora', high: 'Agresiva (más faltas)', min: 0 },
];

const SLOT = ['Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];

interface TacticData {
  tactic: Tactic; starters: string[]; familiarity: number; autoRest: boolean;
  squad: string[] | null; matchSquad: string[]; matchStarters: string[];
  rules: { size: number; min: number; maxNonEu: number; minHomegrown: number };
}

/** Convocatoria del próximo partido: automática o elegida a mano, con los cupos a la vista */
function SquadPanel({ data, players, starters, sel, onChange }: {
  data: TacticData; players: PlayerRow[]; starters: string[]; sel: string[] | null; onChange: (v: string[] | null) => void;
}) {
  const manual = sel !== null;
  const chosen = new Set(manual ? [...sel, ...starters] : data.matchSquad);
  const list = players.filter(p => chosen.has(p.id));
  const ext = list.filter(p => p.license === 'EXT').length;
  const jfl = list.filter(p => p.license === 'JFL').length;
  const { size, min, maxNonEu, minHomegrown } = data.rules;
  const unavailable = (p: PlayerRow) => !!p.injury;
  const order = [...players].sort((a, b) => Number(starters.includes(b.id)) - Number(starters.includes(a.id)) || a.position - b.position || b.ratingRaw - a.ratingRaw);
  const toggle = (id: string) => {
    if (!manual || starters.includes(id)) return;
    const cur = sel.filter(x => !starters.includes(x));
    if (!chosen.has(id) && chosen.size >= data.rules.size) return;
    const next = chosen.has(id) ? cur.filter(x => x !== id) : [...cur, id];
    onChange([...starters, ...next]);
  };
  return (
    <section className="panel squad-pick">
      <div className="row-between">
        <h2>Convocatoria</h2>
        <div className="tabs" role="radiogroup" aria-label="Modo de convocatoria">
          <button role="radio" aria-checked={!manual} className={!manual ? 'on' : ''} onClick={() => onChange(null)}>Automática</button>
          <button role="radio" aria-checked={manual} className={manual ? 'on' : ''} onClick={() => onChange([...new Set([...starters, ...data.matchSquad])].slice(0, size))}>Elegir yo</button>
        </div>
      </div>
      <p className="muted small">
        {manual
          ? 'Marca a los que van al partido. Si alguno se lesiona antes, entra el mejor disponible en su lugar.'
          : 'El cuerpo técnico elige a los mejores en forma. Así iría ahora mismo:'}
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
            <li key={p.id} className={(on ? 'on' : '') + (unavailable(p) ? ' out' : '')}>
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

export function TacticPage() {
  const { saveId, state, notify } = useGame();
  const { data, reload } = useLoad<TacticData>(`/api/saves/${saveId}/tactic`, [state.date]);
  const { data: squad } = useLoad<{ players: PlayerRow[] }>(`/api/saves/${saveId}/squad`, [state.date]);
  const [t, setT] = useState<Tactic | null>(null);
  const [starters, setStarters] = useState<string[]>([]);
  const [squadSel, setSquadSel] = useState<string[] | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (data) { setT(data.tactic); setStarters(data.starters); setSquadSel(data.squad); } }, [data]);
  if (!t || !squad) return <Loading />;

  const total = Object.values(t.plays).reduce((a, b) => a + b, 0) || 1;
  const set = (patch: Partial<Tactic>) => { setT({ ...t, ...patch }); setDirty(true); };
  const save = async () => {
    try {
      const r = await api.put<{ familiarity: number; familiarityLoss: number }>(`/api/saves/${saveId}/tactic`, { tactic: t, starters, squad: squadSel });
      setDirty(false);
      notify(r.familiarityLoss > 0 ? `Táctica guardada. El equipo pierde ${r.familiarityLoss} puntos de dominio del sistema (ahora ${r.familiarity}).` : 'Táctica guardada.');
      reload();
    } catch (e) { notify((e as Error).message); }
  };
  const byId = (id: string) => squad.players.find(p => p.id === id);
  const toggleRest = async (v: boolean) => {
    try {
      await api.put(`/api/saves/${saveId}/tactic`, { autoRest: v });
      notify(v ? 'Rotación automática activada: los titulares muy cansados descansarán.' : 'Rotación automática desactivada: siempre salen tus titulares.');
      reload();
    } catch (e) { notify((e as Error).message); }
  };

  return (
    <div>
      <div className="page-head row-between">
        <div>
          <h1>Táctica</h1>
          <p className="muted">Los cambios se aplican desde el próximo partido. Dominio del sistema actual: <strong>{data?.familiarity ?? '—'}/100</strong>; cambios grandes de estilo o de sistemas lo reducen y el equipo tarda unos partidos en recuperarlo.</p>
        </div>
        <button className="btn primary" onClick={save} disabled={!dirty}>{dirty ? 'Guardar táctica' : 'Guardada'}</button>
      </div>
      <div className="tactic-grid">
        <section className="panel">
          <h2>Quinteto inicial</h2>
          <div className="half-court" role="group" aria-label="Distribución del quinteto">
            <svg viewBox="0 0 300 170" preserveAspectRatio="none" aria-hidden="true">
              <path d="M101 0v116h98V0M101 116a49 49 0 0 0 98 0M18 0v59a135 135 0 0 0 264 0V0M132 24h36" />
              <circle cx="150" cy="31" r="6" />
            </svg>
            {SLOT.map((label, i) => {
              const player = byId(starters[i]);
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
              const p = byId(starters[i]);
              return (
                <li key={label}>
                  <span className="slot">{label}</span>
                  <select id={'slot-' + i} aria-label={label} value={starters[i] ?? ''} onChange={e => {
                    const next = [...starters];
                    const swapIdx = next.indexOf(e.target.value);
                    if (swapIdx >= 0) next[swapIdx] = next[i];
                    next[i] = e.target.value;
                    setStarters(next); setDirty(true);
                  }}>
                    {squad.players.map(pl => <option key={pl.id} value={pl.id}>{pl.pos} {pl.name} ({typeof pl.rating === 'number' ? pl.rating : '?'})</option>)}
                  </select>
                  {p && <Attr v={p.rating} />}
                  {p && <Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} />}
                  {p && p.position !== i + 1 && (
                    <span className={'oop' + ((p.posFit?.[i + 1]?.value ?? 0) < 70 ? ' bad' : '')}>
                      Fuera de su puesto: {p.posFit?.[i + 1] ? p.posFit[i + 1].label.toLowerCase() : 'no es su sitio'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="muted">Los titulares van siempre convocados. El resto de los doce los eliges en la convocatoria.</p>
          <label className="check">
            <input type="checkbox" checked={!!data?.autoRest} onChange={e => toggleRest(e.target.checked)} />
            <span><strong>Rotación automática</strong><small>Si un titular llega muy cansado (estado físico por debajo del 62 %), sale de inicio un suplente de su posición. Útil con dos partidos por semana.</small></span>
          </label>
        </section>
        {data && <SquadPanel data={data} players={squad.players} starters={starters} sel={squadSel}
          onChange={v => { setSquadSel(v); setDirty(true); }} />}
        <section className="panel">
          <h2>Estilo de juego</h2>
          {SLIDERS.map(s => (
            <label key={s.key} className="slider">
              <span className="slider-label">{s.label}</span>
              <input type="range" min={s.min} max={1} step={0.05} value={t[s.key] as number}
                onChange={e => set({ [s.key]: Number(e.target.value) } as Partial<Tactic>)} />
              <span className="slider-ends"><small>{s.low}</small><small>{s.high}</small></span>
            </label>
          ))}
        </section>
        <section className="panel plays">
          <h2>Sistemas de ataque</h2>
          <p className="muted">Frecuencia con la que el equipo busca cada sistema.</p>
          {PLAYS.map(([k, label, desc]) => (
            <label key={k} className="play">
              <span><strong>{label}</strong><small>{desc}</small></span>
              <input type="range" min={0} max={50} step={1} value={t.plays[k]} onChange={e => set({ plays: { ...t.plays, [k]: Number(e.target.value) } })} />
              <b>{Math.round((100 * t.plays[k]) / total)}%</b>
            </label>
          ))}
        </section>
      </div>
    </div>
  );
}
