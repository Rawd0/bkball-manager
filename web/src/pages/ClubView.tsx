import { ClubSummaryBar } from './ClubSummary';
import { clubVars, money, type ClubSummary, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Loading, PlayerTable, useLoad } from './shared';

export function ClubView({ id }: { id: string }) {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<{ club: ClubSummary; starters: string[]; players: PlayerRow[] }>(`/api/saves/${saveId}/squad?club=${id}`, [state.date]);
  if (!data) return <Loading error={error} />;
  const c = data.club;
  return (
    <div className="management" style={clubVars(c.color)}>
      <div className="page-head with-crest">
        <span className="crest-badge">{c.short}</span>
        <div>
          <h1>{c.name}</h1>
          <p className="muted">{c.city}</p>
        </div>
      </div>
      <ClubSummaryBar items={[['Puesto', c.position + 'º'], ['Aforo', c.arenaCapacity.toLocaleString('es-ES')], ['Masa salarial', money(c.payroll)]]} />
      <PlayerTable players={data.players} starters={data.starters} />
    </div>
  );
}
