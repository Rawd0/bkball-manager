import { useState } from 'react';
import { api, longDate, type LineupUse } from '../api';
import { useGame } from '../App';
import type { TacticDraft } from './TacticPage';
import './LineupLists.css';

const joinNames = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);

/** Listas de quinteto y convocatoria: elegir una en el desplegable, crear, renombrar, borrar y decir en qué partidos se usa cada una */
export function LineupLists({ d }: { d: TacticDraft }) {
  const { saveId } = useGame();
  const L = d.data!.lineups;
  const base = `/api/saves/${saveId}/tactic`;
  const [form, setForm] = useState<'nueva' | 'nombre' | null>(null);
  const [uses, setUses] = useState(false);
  const [name, setName] = useState('');
  const [from, setFrom] = useState('copia');
  const [use, setUse] = useState<LineupUse | ''>('');
  const cur = L.lists.find(l => l.id === L.active)!;
  const nameOf = (id: string) => L.lists.find(l => l.id === id)?.name ?? '';
  const label = (u: LineupUse) => L.uses.find(x => x.key === u)?.label ?? '';
  const act = (fn: () => Promise<unknown>, ok: string) => d.system(async () => { await fn(); }, ok);
  const n = L.next;

  const open = (k: 'nueva' | 'nombre') => { setForm(f => (f === k ? null : k)); setName(k === 'nombre' ? cur.name : ''); setFrom('copia'); setUse(''); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = name.trim();
    if (!title) return;
    if (form === 'nombre') void act(() => api.put(`${base}/lineups/${cur.id}`, { name: title }), '');
    else void act(() => api.post(`${base}/lineups`, { name: title, from: from === 'copia' ? cur.id : from, use: use || undefined }), `Lista «${title}» creada: ya la estás viendo.`);
    setForm(null);
  };

  return (
    <section className="panel ll">
      <div className="ll-top">
        <label className="ll-pick"><span>Lista</span>
          <select value={L.active} onChange={e => { const id = e.target.value; void act(() => api.put(`${base}/lineups/${id}`, { active: true }), ''); }}>
            {L.lists.map(l => <option key={l.id} value={l.id}>{l.name}{l.uses.length > 0 && ` (${joinNames(l.uses.map(label))})`}</option>)}
          </select>
        </label>
        <div className="ll-acts">
          {L.lists.length < L.max && <button className="btn" aria-expanded={form === 'nueva'} onClick={() => open('nueva')}>Nueva lista</button>}
          <button className="btn" aria-expanded={form === 'nombre'} onClick={() => open('nombre')}>Cambiar nombre</button>
          {L.lists.length > 1 && <button className="link danger" onClick={() => { if (confirm(`¿Borrar la lista «${cur.name}»?`)) void act(() => api.del(`${base}/lineups/${cur.id}`), `Lista «${cur.name}» borrada.`); }}>Borrar</button>}
        </div>
      </div>

      {form && (
        <form className="ll-form" onSubmit={submit}>
          <label><span>Nombre</span><input autoFocus required maxLength={32} value={name} onChange={e => setName(e.target.value)} placeholder={form === 'nueva' ? 'Por ejemplo, Europa' : ''} /></label>
          {form === 'nueva' && (
            <>
              <label><span>Empieza como</span>
                <select value={from} onChange={e => setFrom(e.target.value)}>
                  <option value="copia">Copia de «{cur.name}»</option>
                  <option value="mejores">Los mejores de cada puesto</option>
                  <option value="rotacion">Suplentes: descansan los titulares de «{cur.name}»</option>
                </select>
              </label>
              <label><span>Se usa en</span>
                <select value={use} onChange={e => setUse(e.target.value as LineupUse | '')}>
                  <option value="">Solo cuando yo la elija</option>
                  {L.uses.map(u => <option key={u.key} value={u.key}>{u.label}</option>)}
                </select>
              </label>
            </>
          )}
          <div className="ll-form-acts">
            <button className="btn primary" type="submit">{form === 'nueva' ? 'Crear lista' : 'Cambiar nombre'}</button>
            <button className="link" type="button" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </form>
      )}

      {L.gone.length > 0 && (
        <p className="ll-warn">{L.gone.map(g => `${g.name} ya no está en el equipo${g.by ? `: en su puesto entra ${g.by}` : ''}.`).join(' ')} Puedes elegir a otro abajo.</p>
      )}
      {n && (
        <div className="ll-next">
          <p>
            {n.now ? 'Este partido' : `El próximo partido (${n.comp}, contra ${n.rival}, ${longDate(n.date)})`} lo juega <strong>«{nameOf(n.list)}»</strong>
            {L.lists.length < 2 ? '.' : n.why === 'elegida' ? ', porque la has elegido tú.' : n.why === 'asignada' ? `, tu lista para ${n.use === 'modestos' ? 'rivales modestos' : n.use === 'europa' ? 'Europa' : n.use === 'copa' ? 'las copas' : 'la liga'}.` : ', porque ese tipo de partido no tiene una lista asignada.'}
          </p>
          {n.list !== L.active && <button className="btn" onClick={() => act(() => api.put(`${base}/lineups/${L.active}`, { next: true }), '')}>Usar «{cur.name}» en ese partido</button>}
        </div>
      )}

      {L.lists.length > 1 && (
        <p className="ll-sum">{L.uses.filter(u => u.list).map(u => `${u.label}: «${nameOf(u.list!)}»`).join('. ') || 'Ninguna lista tiene partidos asignados'}. <button className="link" aria-expanded={uses} onClick={() => setUses(!uses)}>{uses ? 'Ocultar en qué partidos se usa cada una' : 'Elegir en qué partidos se usa cada una'}</button></p>
      )}
      {L.lists.length > 1 ? uses && (
        <fieldset className="ll-uses">
          <legend>En qué partidos se usa cada una</legend>
          <div className="ll-grid">
            {L.uses.map(u => (
              <label key={u.key}><span>{u.label}</span>
                <select value={u.list ?? ''} onChange={e => { const list = e.target.value || null; void act(() => api.put(`${base}/lineup-use`, { use: u.key, list }), ''); }}>
                  <option value="">{u.key === 'modestos' ? `Sin asignar: la misma que en liga` : `Sin asignar: juega «${nameOf(L.spare)}»`}</option>
                  {L.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
            ))}
          </div>
          <p className="muted small">La lista entra sola al llegar a la previa, y allí puedes cambiarla para ese partido. {L.modest.length
            ? `Rivales modestos son los de la mitad baja de tu liga con una plantilla claramente inferior a la tuya. Ahora: ${joinNames(L.modest)}.`
            : 'Rivales modestos son los de la mitad baja de tu liga con una plantilla claramente inferior a la tuya: ahora mismo, ninguno.'}</p>
        </fieldset>
      ) : (
        <p className="muted small">Crea más listas, por ejemplo una para Europa y otra para rivales modestos, y di en qué partidos se usa cada una.</p>
      )}
    </section>
  );
}
