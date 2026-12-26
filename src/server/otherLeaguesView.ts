// Las ligas de los demás países, para la clasificación: cómo acabó cada una, quién las ha ganado y qué clubes tiene ahora.
import { COUNTRIES, countryIdOf } from '../game/countries.js';
import { euroOfPlan } from '../game/euroleague.js';
import { foreignLeague, foreignPrestige, otherCountries } from '../game/otherLeagues.js';
import { LEAGUES } from '../game/leagues.js';
import type { World } from '../game/model.js';
import { strengthOf } from './careerView.js';

export function otherLeaguesView(w: World) {
  const now = new Map((w.comps ?? []).filter(c => c.id === 'EL' || c.id === 'EC' || c.id === 'BCL')
    .flatMap(c => [...c.groups, ...(c.pastGroups ?? []).flatMap(p => p.groups)].flatMap(g => g.clubIds).map(id => [id, c.id] as [string, string])));
  // En verano, la competición que va a jugar cada uno
  const next = w.europe && w.europe.season > w.season ? w.europe : null, euro = (id: string) => (next ? euroOfPlan(next, id) : now.get(id) ?? null);
  const closed = w.phase === 'offseason' ? w.season : w.season - 1;
  return {
    here: COUNTRIES[countryIdOf(w)].name, europeSeason: next?.season ?? null,
    leagues: otherCountries(w).map(c => {
      const table = w.foreignTables?.[c.league] ?? [], clubs = foreignLeague(w, c.league), place = (id: string) => table.indexOf(id) + 1;
      return {
        id: c.league, country: c.id, countryName: c.name, name: LEAGUES[c.league].name, the: LEAGUES[c.league].the, playoffs: LEAGUES[c.league].playoffs[1],
        /** Temporada de la última clasificación (null: aún no se ha cerrado ninguna) */
        season: table.length ? closed : null,
        clubs: clubs.map(x => ({ id: x.id, name: x.name, short: x.short, color: x.color, city: x.city ?? '', place: place(x.id) || null, prestige: foreignPrestige(x), strength: strengthOf(w, x.id), comp: euro(x.id) }))
          .sort((a, b) => (a.place ?? 99) - (b.place ?? 99) || b.prestige - a.prestige || a.name.localeCompare(b.name)),
        champions: [...w.champions.filter(x => (x.league ?? 'acb') === c.league), ...(w.abroadChampions ?? []).filter(x => x.league === c.league)]
          .filter((x, i, l) => l.findIndex(y => y.season === x.season) === i).sort((a, b) => b.season - a.season).slice(0, 12).map(x => ({ season: x.season, clubId: x.clubId, name: x.name })),
      };
    }).filter(l => l.clubs.length >= 6),
  };
}
