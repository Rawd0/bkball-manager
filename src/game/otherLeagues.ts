// Las ligas de los demás países: qué clubes tienen y su cierre. Se juegan en abroadLeagues.ts; de ahí salen sus campeones, quién juega en
// Europa al año siguiente y qué banquillos se mueven.
import { overall } from '../engine/engine.js';
import { abroadLeague, abroadLeagueIds, abroadTable, playAbroadLeagues } from './abroadLeagues.js';
import { COUNTRIES, countryIdOf, type CountryDef } from './countries.js';
import { type LeagueId, LEAGUES } from './leagues.js';
import type { ForeignClub, World } from './model.js';
import { abroadRoster } from './rosters.js';
import { addNews } from './world.js';

/** Países con liga propia en el juego que no son el de la partida */
export const otherCountries = (w: World): CountryDef[] => Object.values(COUNTRIES).filter(c => c.id !== countryIdOf(w));
/** Clubes de la primera división de otro país */
export const foreignLeague = (w: World, league: LeagueId): ForeignClub[] => Object.values(w.foreign?.clubs ?? {}).filter(c => c.top === league);

/** Nivel de un club de fuera por sus diez mejores jugadores (si aún no tiene plantilla, el que se le supone) */
export function foreignLevel(w: World, c: ForeignClub): number {
  const l = abroadRoster(w, c.id).map(p => overall(p)).sort((a, b) => b - a).slice(0, 10);
  return l.length >= 8 ? l.reduce((s, x) => s + x, 0) / l.length : c.level + 10;
}

/** Prestigio de un club de fuera, en la escala de los de la partida: el que tendría si se dirigiera en su país */
export const foreignPrestige = (c: ForeignClub): number => Math.round(Math.max(10, Math.min(95, ((c.size ?? c.level) - 45) * 3.8)));

/** Al acabar la temporada: se juega lo que falte y quedan la clasificación y el campeón de cada liga de fuera */
export function closeForeignLeagues(w: World): void {
  playAbroadLeagues(w);
  const done: { league: LeagueId; id: string; name: string }[] = [];
  for (const id of abroadLeagueIds(w)) {
    const l = abroadLeague(w, id)!;
    (w.foreignTables ??= {})[id] = abroadTable(l).map(r => r.clubId);
    done.push({ league: id, id: l.champion!, name: w.foreign.clubs[l.champion!].name });
  }
  if (!done.length) return;
  w.abroadChampions = [...done.map(d => ({ season: w.season, league: d.league, clubId: d.id, name: d.name })), ...(w.abroadChampions ?? [])].slice(0, 150);
  if (w.userClubId) addNews(w, 'info', 'Los campeones del resto de Europa',
    `Así acaban las demás ligas. ${done.map(d => `${LEAGUES[d.league].name}: ${d.name}`).join('. ')}.`,
    { important: false, links: [{ label: 'Ver las demás ligas', to: 'clasificacion?liga=europa' }, ...done.map(d => ({ label: d.name, to: `club/${d.id}` }))] });
}
