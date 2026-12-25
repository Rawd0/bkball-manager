// Ayudas para las pruebas.
import { realDatabase } from '../src/data/realDatabase.js';
import type { DatabaseFile } from '../src/data/schema.js';

/** Base real como la de antes de la 0.30: solo la Liga Endesa y los nombres de los clubes de la Primera FEB */
export function singleLeagueDb(): DatabaseFile {
  const db = realDatabase();
  const top = new Set(db.clubs.filter(c => (c.league ?? 'acb') === 'acb').map(c => c.id));
  return {
    ...db, clubs: db.clubs.filter(c => top.has(c.id)), players: db.players.filter(p => !p.clubId || top.has(p.clubId)),
    secondDivision: db.clubs.filter(c => c.league === 'feb').map(c => ({ name: c.name, short: c.short, city: c.city, color: c.color, level: c.level })),
  };
}
