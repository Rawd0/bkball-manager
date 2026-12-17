import { clubVars, money, type ClubSummary, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Loading, PlayerTable, useLoad } from './shared';

export function ClubView({ id }: { id: string }) {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<{ club: ClubSummary; starters: string[]; players: PlayerRow[] }>(`/api/saves/${saveId}/squad?club=${id}`, [state.date]);
  if (!data) return <Loading error={error} />;
  const c = data.club;
  return (
    <div style={clubVars(c.color)}>
      <div className="page-head with-crest">
        <span className="crest-badge">{c.short}</span>
        <div>
          <h1>{c.name}</h1>
          <p className="muted">{c.city}. Puesto {c.position}º. Pabellón de {c.arenaCapacity.toLocaleString('es-ES')} asientos. Masa salarial {money(c.payroll)}.</p>
        </div>
      </div>
      <PlayerTable players={data.players} starters={data.starters} />
    </div>
  );
}
