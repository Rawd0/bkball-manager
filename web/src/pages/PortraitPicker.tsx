import { useState } from 'react';
import { useGame } from '../App';
import { api } from '../api';
import { Loading, useLoad } from './shared';
import './PortraitPicker.css';

interface Option { file: string; url: string; look: string | null; years: [number, number] | null; fits: boolean; mate: string | null }
interface Options { current: string | null; picked: boolean; items: Option[] }
const LOOKS: Record<string, string> = {
  'clara-rubio': 'Piel clara, pelo rubio', 'clara-pelirrojo': 'Piel clara, pelirrojo', 'clara-castaño': 'Piel clara, pelo castaño', 'clara-negro': 'Piel clara, pelo negro',
  'media-negro': 'Piel morena, pelo negro', 'media-afro': 'Piel morena, pelo rizado o afro', 'oscura-afro': 'Piel oscura, pelo afro',
};

/** Elegir otro retrato generado para un jugador. Se aplica al pulsarlo y se queda hasta que se cambie */
export function PortraitPicker({ id, name, onChange, onClose }: { id: string; name: string; onChange: () => void; onClose: () => void }) {
  const { saveId, notify } = useGame();
  const { data, error, reload } = useLoad<Options>(`/api/saves/${saveId}/players/${id}/portraits`);
  const [look, setLook] = useState(''), [allAges, setAllAges] = useState(false), [busy, setBusy] = useState(false);
  const pick = async (file: string | null) => {
    setBusy(true);
    try { const r = await api.post<{ message: string }>(`/api/saves/${saveId}/players/${id}/portrait`, { file }); notify(r.message); reload(); onChange(); }
    catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };
  const looks = data ? Object.keys(LOOKS).filter(l => data.items.some(i => i.look === l)) : [];
  const list = data?.items.filter(i => (!look || i.look === look) && (allAges || i.fits || i.file === data.current)) ?? [];
  return (
    <section className="panel portrait-picker" id="retratos" aria-label={`Elegir retrato de ${name}`}>
      <div className="row-between">
        <h2>Elegir retrato</h2>
        <span className="head-actions">
          {data?.picked && <button className="btn" disabled={busy} onClick={() => pick(null)}>Volver al automático</button>}
          <button className="btn" onClick={onClose}>Cerrar</button>
        </span>
      </div>
      {!data ? <Loading error={error} /> : (
        <>
          <p className="muted">Son caras inventadas. Pulsa una para ponérsela; se quedará con ella aunque cumpla años o cambie de club.</p>
          <div className="pp-filters">
            <label>Aspecto
              <select value={look} onChange={e => setLook(e.target.value)}>
                <option value="">Todos</option>
                {looks.map(l => <option key={l} value={l}>{LOOKS[l]}</option>)}
              </select>
            </label>
            <label className="pp-check"><input type="checkbox" checked={allAges} onChange={e => setAllAges(e.target.checked)} /> Enseñar también las de otras edades</label>
            <span className="muted small" role="status">{list.length === 1 ? '1 retrato' : `${list.length} retratos`}</span>
          </div>
          {list.length === 0 && <p className="muted">No hay ninguna cara así de su edad. Prueba con las de otras edades.</p>}
          <ul className="pp-grid">
            {list.map((i, n) => {
              const on = i.file === data.current, text = [i.look && LOOKS[i.look], i.years && `aparenta de ${i.years[0]} a ${i.years[1]} años`, i.mate && `lo lleva ${i.mate}`].filter(Boolean).join(', ');
              return (
                <li key={i.file}>
                  <button className={on ? 'on' : ''} aria-pressed={on} disabled={busy} title={text} aria-label={`Retrato ${n + 1}: ${text}`} onClick={() => !on && pick(i.file)}>
                    <img src={i.url} alt="" loading="lazy" decoding="async" width="84" height="84" />
                  </button>
                  {(on || i.mate) && <small className={on ? 'strong' : 'muted'}>{on ? 'El suyo' : `Lo lleva ${i.mate}`}</small>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
