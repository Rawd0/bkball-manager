// Quién juega en Europa: los clubes de la Euroliga de 24 equipos según cómo entran, y las plazas de la temporada que viene cuando ya se saben.
import { clubInfo } from '../game/competitions.js';
import { COUNTRIES, countryOfGame } from '../game/countries.js';
import { EL_PLAY_IN, euroOfPlan } from '../game/euroleague.js';
import type { ElWay, World } from '../game/model.js';

const WAYS: ElWay[] = ['franquicia', 'licencia', 'eurocup', 'invitacion'];
const clubRef = (w: World, id: string) => {
  const c = clubInfo(w, id);
  return { id, name: c.name, short: c.short, color: c.color, country: w.clubs[id] ? countryOfGame(w).name : c.country ?? '' };
};

/** Los clubes de una Euroliga, agrupados por cómo entran. `until`: última temporada de las licencias */
export const entryView = (w: World, ids: string[], ways: Record<string, ElWay>, until: number) => ({
  until, playIn: EL_PLAY_IN,
  groups: WAYS.map(way => ({ way, clubs: ids.filter(id => ways[id] === way).map(id => clubRef(w, id)).sort((a, b) => a.name.localeCompare(b.name)) })).filter(g => g.clubs.length),
});

/** Eurocup y Champions, por países: primero el de la partida, después los de las demás ligas del juego y al final los otros */
function byCountry(w: World, ids: string[]) {
  const here = countryOfGame(w).name, REST = 'Otros países', known = new Set(Object.values(COUNTRIES).map(c => c.name));
  const clubs = ids.map(id => clubRef(w, id)).map(c => ({ ...c, group: known.has(c.country) ? c.country : REST })), rank = (g: string) => (g === here ? 0 : g === REST ? 2 : 1);
  return [...new Set(clubs.map(c => c.group))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map(country => ({ country, clubs: clubs.filter(c => c.group === country).map(({ group: _, ...c }) => c) }));
}

/** De junio a agosto, con la temporada acabada: quién juega cada competición en la siguiente */
export function nextEurope(w: World) {
  const p = w.europe;
  if (!p || p.season <= w.season) return null;
  return { season: p.season, mine: w.userClubId ? euroOfPlan(p, w.userClubId) : null, EL: entryView(w, p.EL, p.ways, p.licences.until), EC: byCountry(w, p.EC), BCL: byCountry(w, p.BCL) };
}
