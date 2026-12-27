import './Stats.css';
import { api } from '../api';
import { useGame } from '../App';
import { addToCompare } from './Compare';
import { Icon } from './icons';

export interface QuickPlayer { id: string; name: string; own?: boolean; knowledge: number; shortlisted?: boolean; scoutJob?: { id: string; queued: boolean } | null }

/** Acciones rápidas junto al nombre: seguir, mandar a ojear y comparar */
export function QuickActions({ p, onChange }: { p: QuickPlayer; onChange: () => void }) {
  const { saveId, notify } = useGame();
  const post = async (url: string, body: unknown, link?: { label: string; to: string }, text?: string) => {
    try { const r = await api.post<{ message?: string }>(`/api/saves/${saveId}/${url}`, body); notify(text ?? r.message ?? 'Hecho.', link); onChange(); }
    catch (e) { notify((e as Error).message, link); }
  };
  const job = p.scoutJob, known = p.knowledge >= 95, desk = { label: 'Ver ojeadores', to: 'ojeo' };
  const label = known ? `A ${p.name} ya le conocemos bien` : job ? `${job.queued ? 'En la cola para ojearlo' : 'Un ojeador lo está viendo'}: pulsa para cancelar` : `Mandar un ojeador a ver a ${p.name}`;
  return (
    <span className="mk-quick">
      {!p.own && <button className={'mk-star' + (p.shortlisted ? ' on' : '')} aria-pressed={!!p.shortlisted} onClick={() => post('shortlist', { playerId: p.id, on: !p.shortlisted })}
        title={p.shortlisted ? 'Dejar de seguir' : 'Seguir'} aria-label={(p.shortlisted ? 'Dejar de seguir a ' : 'Seguir a ') + p.name}>{p.shortlisted ? '★' : '☆'}</button>}
      {!p.own && <button className={'mk-eye' + (job ? (job.queued ? ' wait' : ' on') : '')} aria-pressed={!!job} disabled={known} title={label} aria-label={label}
        onClick={() => (job ? post('scouting/cancel', { assignmentId: job.id }, desk, `Ya no se ojea a ${p.name}.`) : post('scouting/assign', { kind: 'player', targetId: p.id }, desk))}><Icon name="ojeo" /></button>}
      <button className="mk-cmp" onClick={() => addToCompare(p.id)} title="Comparar" aria-label={'Comparar a ' + p.name}>⇄</button>
    </span>
  );
}
