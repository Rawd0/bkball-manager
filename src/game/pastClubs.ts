// Partidas de antes de la 0.41: las temporadas reales solo decían «Liga Endesa». Se les pone el club, que ya está en los datos.
import { acbHistory, nameKey } from '../data/realDatabase.js';
import type { World } from './model.js';

export function nameHistoryClubs(w: World): void {
  const { byRef, byName } = acbHistory();
  for (const p of Object.values(w.players)) {
    if (!p.history.some(h => h.teamShort === 'ACB' && !h.at)) continue;
    const own = byRef.get(p.id), seasons = [...(own ?? []), ...(byName.get(nameKey(p.name)) ?? [])];
    for (const h of p.history) if (h.teamShort === 'ACB' && !h.at) h.at = seasons.find(t => 2026 - t.ago === h.season && t.gp === h.gp && t.club)?.club;
  }
}
