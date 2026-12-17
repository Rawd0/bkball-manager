import { useEffect, useState } from 'react';
import { api, type PlayerRow, type Tactic } from '../api';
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

export function TacticPage() {
  const { saveId, state, notify } = useGame();
  const { data, reload } = useLoad<{ tactic: Tactic; starters: string[]; familiarity: number; autoRest: boolean }>(`/api/saves/${saveId}/tactic`);
  const { data: squad } = useLoad<{ players: PlayerRow[] }>(`/api/saves/${saveId}/squad`, [state.date]);
  const [t, setT] = useState<Tactic | null>(null);
  const [starters, setStarters] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (data) { setT(data.tactic); setStarters(data.starters); } }, [data]);
  if (!t || !squad) return <Loading />;

  const total = Object.values(t.plays).reduce((a, b) => a + b, 0) || 1;
  const set = (patch: Partial<Tactic>) => { setT({ ...t, ...patch }); setDirty(true); };
  const save = async () => {
    try {
      const r = await api.put<{ familiarity: number; familiarityLoss: number }>(`/api/saves/${saveId}/tactic`, { tactic: t, starters });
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
          <ul className="lineup">
            {SLOT.map((label, i) => {
              const p = byId(starters[i]);
              return (
                <li key={label}>
                  <span className="slot">{label}</span>
                  <select value={starters[i] ?? ''} onChange={e => {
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
                </li>
              );
            })}
          </ul>
          <p className="muted">El resto de la convocatoria (hasta 12) entra por orden de calidad y estado físico. En liga y Copa se respetan los cupos: al menos 4 jugadores de formación (si los tienes) y como mucho 2 extracomunitarios.</p>
          <label className="check">
            <input type="checkbox" checked={!!data?.autoRest} onChange={e => toggleRest(e.target.checked)} />
            <span><strong>Rotación automática</strong><small>Si un titular llega muy cansado (estado físico por debajo del 62 %), sale de inicio un suplente de su posición. Útil con dos partidos por semana.</small></span>
          </label>
        </section>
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
