// Los clubes que existen en una partida: los de las seis grandes ligas (España, Italia, Alemania, Francia, Grecia y Turquía) y los demás que
// juegan en Europa. Los del país donde dirige el usuario van completos; el resto son clubes de fuera, con sus jugadores.
import { COUNTRIES, type CountryId } from '../game/countries.js';
import type { LeagueId } from '../game/leagues.js';
import { FOREIGN_CLUBS, type ForeignDef } from './europe.js';
import { leagueClubList } from './ligasReal.js';
import { acbStrength, realDatabase } from './realDatabase.js';

export interface WorldClub extends ForeignDef {
  /** Primera división en la que juega, si es una de las seis */
  top?: LeagueId;
  /** Tamaño del club (prestigio, afición y dinero), ciudad y pabellón */
  size?: number; city?: string; arenaCapacity?: number; arenaName?: string;
}

let cached: WorldClub[] | null = null;
export function worldClubs(): WorldClub[] {
  if (cached) return cached;
  const league = new Map(leagueClubList().map(c => [c.id, c]));
  const extra = (id: string): Partial<WorldClub> => {
    const c = league.get(id);
    return c ? { top: c.league as LeagueId, size: c.level, city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName } : {};
  };
  const known = new Set(FOREIGN_CLUBS.map(c => c.id)), strength = acbStrength();
  return (cached = [
    ...FOREIGN_CLUBS.map(c => ({ ...c, ...extra(c.id) })),
    ...leagueClubList().filter(c => !known.has(c.id)).map(c => ({ id: c.id, name: c.name, short: c.short, country: COUNTRIES[c.league as CountryId].name, color: c.color, level: Math.round(c.strength), ...extra(c.id) })),
    ...realDatabase().clubs.filter(c => !c.league).map(c => ({ id: c.id, name: c.name, short: c.short, country: 'España', color: c.color, level: Math.round(strength.get(c.id) ?? c.level),
      top: 'acb' as const, size: c.level, city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName })),
  ]);
}
export const worldClub = (id: string): WorldClub | undefined => worldClubs().find(c => c.id === id);
