import './Team.css';
import { money, type ClubSummary, type PlayerRow, type TeamStatus } from '../api';
import { useGame } from '../App';
import { Loading, PlayerTable, TeamStatusPanel, useLoad } from './shared';

interface SquadData { club: ClubSummary; status: TeamStatus; starters: string[]; players: PlayerRow[] }

export function Squad() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<SquadData>(`/api/saves/${saveId}/squad`, [state.date]);
  if (!data) return <Loading error={error} />;
  const c = data.club;
  const counts = { ESP: 0, UE: 0, EXT: 0 } as Record<string, number>;
  data.players.forEach(p => counts[p.nationality]++);
  return (
    <div>
      <div className="page-head roster-head">
        <h1>Plantilla</h1>
        <p className="muted">
          {data.players.length} jugadores. Masa salarial {money(c.payroll)} de {money(c.salaryBudget)}.
          {' '}Nacionales {counts.ESP}, comunitarios {counts.UE}, extracomunitarios {counts.EXT}.
          {' '}Los titulares aparecen resaltados; cámbialos en Táctica.
        </p>
      </div>
      <div className="roster-links">
        <a href="#/tactica">Elegir quinteto</a>
        <a href="#/entrenamiento">Ajustar entrenamiento</a>
        <strong>{data.players.filter(p => p.injury).length} de baja</strong>
      </div>
      <TeamStatusPanel status={data.status} />
      <PlayerTable players={data.players} starters={data.starters} />
    </div>
  );
}
