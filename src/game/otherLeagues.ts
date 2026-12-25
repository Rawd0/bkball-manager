// Las ligas de los demás países. No se juegan partido a partido: al acabar la temporada se decide cómo ha quedado cada una según las plantillas
// de sus clubes, con algo de azar. De ahí salen sus campeones, quién juega en Europa al año siguiente y qué banquillos se mueven.
import { overall } from '../engine/engine.js';
import { COUNTRIES, countryIdOf, type CountryDef } from './countries.js';
import { type LeagueId, LEAGUES } from './leagues.js';
import type { ForeignClub, World } from './model.js';
import { abroadRoster } from './rosters.js';
import { addNews, makeRng } from './world.js';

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

/** Al acabar la temporada: clasificación y campeón de cada liga de fuera */
export function closeForeignLeagues(w: World): void {
  const rng = makeRng(w), done: { league: LeagueId; id: string; name: string }[] = [];
  for (const c of otherCountries(w)) {
    const clubs = foreignLeague(w, c.league);
    if (clubs.length < 8) continue;
    const score = new Map(clubs.map(x => [x.id, foreignLevel(w, x) + rng.normal(0, 1.7)]));
    const table = clubs.map(x => x.id).sort((a, b) => score.get(b)! - score.get(a)!);
    (w.foreignTables ??= {})[c.league] = table;
    // En los playoffs el primero parte con ventaja, pero no siempre gana
    const best = table.slice(0, 8), weight = best.map(id => Math.exp((score.get(id)! - score.get(table[0])!) / 1.6));
    let r = rng.next() * weight.reduce((a, b) => a + b, 0), i = 0;
    while (i < best.length - 1 && (r -= weight[i]) > 0) i++;
    done.push({ league: c.league, id: best[i], name: w.foreign.clubs[best[i]].name });
  }
  if (!done.length) return;
  w.abroadChampions = [...done.map(d => ({ season: w.season, league: d.league, clubId: d.id, name: d.name })), ...(w.abroadChampions ?? [])].slice(0, 150);
  if (w.userClubId) addNews(w, 'info', 'Los campeones del resto de Europa',
    `Así acaban las demás ligas. ${done.map(d => `${LEAGUES[d.league].name}: ${d.name}`).join('. ')}.`,
    { important: false, links: [{ label: 'Ver las demás ligas', to: 'clasificacion?liga=europa' }, ...done.map(d => ({ label: d.name, to: `club/${d.id}` }))] });
}
