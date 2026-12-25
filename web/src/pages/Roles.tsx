import { api, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Loading, Morale, PlayerAvatar, useLoad, useSort } from './shared';

interface Trait { key: string; label: string; text: string; good: boolean }
interface RoleRow extends PlayerRow {
  role: string; roleLabel: string; target: number; source: 'entrenador' | 'contrato' | 'calidad';
  promised: string | null; promisedLabel: string | null; expected: string;
  recent: number[]; recentAvg: number; seasonAvg: number; status: 'debajo' | 'cumple' | 'encima' | 'sin datos';
  traits: Trait[]; called: boolean;
}
interface RolesData { roles: { key: string; label: string; minutes: number; text: string }[]; players: RoleRow[]; squadMinutes: number }

const STATUS: Record<RoleRow['status'], string> = { debajo: 'Por debajo', cumple: 'Cumple', encima: 'Por encima', 'sin datos': 'Sin partidos' };

/** Rasgos de personalidad como etiquetas */
export function TraitChips({ traits }: { traits: Trait[] }) {
  if (!traits.length) return <span className="muted small">Sin rasgos destacados</span>;
  return <span className="traits">{traits.map(t => <span key={t.key} className={'trait ' + (t.good ? 'good' : 'bad')} title={t.text}>{t.label}</span>)}</span>;
}

/** Roles de la plantilla y minutos: el asistente reparte la rotación con estos minutos */
export function RolesPanel() {
  const { saveId, state, notify } = useGame();
  const { data, error, reload } = useLoad<RolesData>(`/api/saves/${saveId}/roles`, [state.date]);
  const s = useSort(data?.players ?? []);
  if (!data) return <Loading error={error} />;
  const setRole = async (p: RoleRow, role: string) => {
    try {
      const r = await api.post<{ message: string }>(`/api/saves/${saveId}/roles`, { playerId: p.id, role: role || null });
      notify(r.message); reload();
    } catch (e) { notify((e as Error).message); }
  };
  const total = data.squadMinutes;
  return (
    <section className="panel roles">
      <div className="row-between">
        <h2>Roles y minutos</h2>
        <span className={'small ' + (total > 220 ? 'neg' : 'muted')}>Los convocados suman {total} minutos de 200{total > 220 ? ': no caben todos, alguno jugará menos de lo que espera' : total < 185 ? ': sobran minutos, alguno jugará más' : ''}</span>
      </div>
      <p className="muted small">
        El asistente reparte la rotación con los minutos de cada rol (en los finales igualados manda el partido). Quien juega menos de lo que espera
        acaba quejándose, sobre todo si se le prometió en el contrato o es ambicioso; quien juega más, se motiva.
      </p>
      <div className="scroll">
        <table className="grid roles-table">
          <thead><tr>
            {s.th('Jugador', 'name', p => p.name, 'l')}{s.th('Rol', 'role', p => p.target, 'l', 'Ordena por minutos del rol')}{s.th('Objetivo', 'target', p => p.target)}{s.th('Últimos partidos', 'recent', p => p.recentAvg, 'l')}
            {s.th('Media', 'avg', p => p.recentAvg, 'r', 'Minutos de media en los últimos partidos')}{s.th('Estado', 'status', p => p.recentAvg - p.target, 'l', 'Ordena por diferencia entre minutos jugados y objetivo')}{s.th('Moral', 'morale', p => p.morale ?? 60, 'l')}<th className="l">Personalidad</th>
          </tr></thead>
          <tbody>
            {s.rows.map(p => (
              <tr key={p.id}>
                <td className="l"><span className="pos-tag">{p.pos}</span> <span className="player-label"><PlayerAvatar portrait={p.portrait} /><a href={'#/jugador/' + p.id}>{p.name}</a></span>{(p.youth || !p.called) && <small className="muted"> ({[p.youth && 'filial', !p.called && 'no convocado'].filter(Boolean).join(', ')})</small>}</td>
                <td className="l">
                  <select value={p.source === 'entrenador' ? p.role : ''} onChange={e => setRole(p, e.target.value)} aria-label={`Rol de ${p.name}`}>
                    <option value="">{p.promised ? `Prometido: ${p.promisedLabel}` : `Automático: ${data.roles.find(r => r.key === p.expected)?.label}`}</option>
                    {data.roles.map(r => <option key={r.key} value={r.key}>{r.label} ({r.minutes} min)</option>)}
                  </select>
                  {p.promised && <small className="promise">Prometido: {p.promisedLabel}</small>}
                </td>
                <td className="r"><b>{p.target}</b> min</td>
                <td className="l">
                  <span className="mins" aria-label={`Minutos recientes: ${p.recent.join(', ') || 'ninguno'}`}>
                    {p.recent.length ? p.recent.map((m, i) => <i key={i} style={{ height: Math.max(2, Math.min(40, m)) + 'px' }} className={m < p.target - 4 ? 'lo' : m > p.target + 4 ? 'hi' : ''} title={`${m} min`} />) : <span className="muted small">—</span>}
                    <em style={{ bottom: Math.min(40, p.target) + 'px' }} />
                  </span>
                </td>
                <td className="r">{p.recentAvg.toLocaleString('es-ES')}</td>
                <td className="l"><span className={'status ' + p.status.replace(' ', '-')}>{STATUS[p.status]}</span></td>
                <td className="l"><Morale v={p.morale ?? 60} /></td>
                <td className="l"><TraitChips traits={p.traits} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="role-legend">
        {data.roles.map(r => <div key={r.key}><dt>{r.label}</dt><dd>{r.text}</dd></div>)}
      </dl>
    </section>
  );
}
