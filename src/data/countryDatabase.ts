// Bases de datos reales de las ligas de Italia, Alemania, Francia, Grecia y Turquía: los clubes de la primera división con sus jugadores, y
// los de la segunda, solo con el nombre, para los ascensos. El resto de Europa (la Liga Endesa incluida) lo pone abroad.ts.
import { COUNTRIES, type CountryId } from '../game/countries.js';
import { LEAGUES, type LeagueId } from '../game/leagues.js';
import { realAbroadRosters } from './europeReal.js';
import { leagueClubList, lowerClubList } from './ligasReal.js';
import type { DatabaseFile, DbClub, DbPlayer } from './schema.js';

export type OtherCountry = Exclude<CountryId, 'esp'>;
export const OTHER_COUNTRIES: OtherCountry[] = ['ita', 'tur', 'gre', 'fra', 'ger'];
export const countryDbId = (c: OtherCountry) => `${c}-2026-27`;

const cached = new Map<OtherCountry, DatabaseFile>();
export function countryDatabase(id: OtherCountry): DatabaseFile {
  const hit = cached.get(id);
  if (hit) return structuredClone(hit);
  const c = COUNTRIES[id], league = LEAGUES[c.league as LeagueId], rosters = realAbroadRosters();
  const clubs: DbClub[] = [...leagueClubList(), ...lowerClubList()].filter(x => x.league === c.league || x.league === league.below)
    .map(x => ({ id: x.id, league: x.league, name: x.name, short: x.short, city: x.city, color: x.color, level: x.level, arenaCapacity: x.arenaCapacity, arenaName: x.arenaName }));
  let n = 0;
  const players: DbPlayer[] = clubs.flatMap(k => (rosters.get(k.id) ?? []).map((p): DbPlayer => ({
    id: `${id}${++n}`, clubId: k.id, name: p.name, position: p.position, heightCm: p.heightCm, age: p.age, nationality: p.nationality, country: p.country,
    homegrown: (p.formedIn ?? p.country) === c.name, ...(p.formedIn ? { formedIn: p.formedIn } : {}), ...(p.dorsal ? { dorsal: p.dorsal } : {}), attrs: { ...p.attrs }, tend: { ...p.tend }, potential: p.potential,
    ...(p.past.length ? { past: p.past.map(h => ({ ...h })) } : {}),
  })));
  const db: DatabaseFile = {
    format: 'bkball-db', version: 1, id: countryDbId(id), name: `${c.name} 2026-27 (real)`, country: id,
    description: `${league.the[0].toUpperCase()}${league.the.slice(1)} con sus ${leagueClubList().filter(x => x.league === c.league).length} clubes y sus plantillas reales de la temporada 2026-27, y los clubes de ${league.name === 'Serie A' ? 'la Serie A2' : 'la segunda división'} para los ascensos. Solo para uso privado.`,
    season: 2026, real: true, attrsVersion: 2, clubs, players, secondDivision: [],
  };
  cached.set(id, db);
  return structuredClone(db);
}
