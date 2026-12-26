// Días libres de un club. La liga, las copas y Europa se reparten la semana, pero en primavera se juntan los playoffs de cada país con las
// eliminatorias europeas: aquí se busca un día en el que puedan jugar los dos equipos y se aplaza el partido de liga que coincide.
import { bigEuroleague } from '../data/europe.js';
import { addDays, onOrAfter } from './dates.js';
import type { Fixture, World } from './model.js';

/** Fin de semana de la Final Four de la Euroliga y de la Champions (viernes). Desde 2027-28 las dos se adelantan una semana */
export const finalFourDay = (season: number, comp: 'EL' | 'BCL'): string =>
  onOrAfter(`${season + 1}-${bigEuroleague(season) ? (comp === 'EL' ? '05-18' : '05-10') : comp === 'EL' ? '05-26' : '05-13'}`, 5);

const alive = (w: World, comp: 'EL' | 'BCL' | 'EC' | 'copa' | 'super' | 'cfeb', id: string) => {
  const c = w.comps?.find(x => x.id === comp);
  return c && !c.champion && !(id in c.eliminated) && (c.series.some(s => (s.a === id || s.b === id) && (!s.winner || s.winner === id)) || c.groups.some(g => g.clubIds.includes(id))) ? c : null;
};

/** Días ocupados de un club: sus partidos sin jugar y los que le pueden tocar en las eliminatorias en las que sigue vivo */
export function busyDays(w: World, id: string, except?: Fixture): Set<string> {
  const out = new Set(w.fixtures.filter(f => f !== except && !f.result && (f.homeId === id || f.awayId === id)).map(f => f.date));
  for (const comp of ['EL', 'EC', 'BCL'] as const) {
    const c = alive(w, comp, id);
    if (!c) continue;
    if (c.series.some(s => (s.a === id || s.b === id) && !s.winner)) for (const d of c.koDates) if (d >= w.date) out.add(d);
    // Con los cuartos en marcha, la Final Four está reservada (de jueves a domingo)
    if (comp !== 'EC' && !c.groups.length) { const fri = finalFourDay(w.season, comp); for (const k of [-1, 0, 1, 2]) out.add(addDays(fri, k)); }
  }
  return out;
}

/** Primer día, desde `from`, en el que pueden jugar los dos equipos: mejor con descanso antes y después; si no lo hay en diez días, sin él */
export function freeDay(w: World, from: string, ids: string[], except?: Fixture): string {
  const busy = new Set(ids.filter(id => w.clubs[id]).flatMap(id => [...busyDays(w, id, except)]));
  if (!busy.size) return from;
  const days = Array.from({ length: 21 }, (_, k) => addDays(from, k));
  const rested = days.slice(0, 11).find(d => !busy.has(d) && !busy.has(addDays(d, -1)) && !busy.has(addDays(d, 1)));
  return rested ?? days.find(d => !busy.has(d) && !(busy.has(addDays(d, -1)) && busy.has(addDays(d, 1)))) ?? days.find(d => !busy.has(d)) ?? from;
}

/** Los partidos de liga de unos clubes que caen en días en los que tienen otra competición se aplazan */
export function postponeLeague(w: World, ids: string[], days: string[]): void {
  for (const f of w.fixtures) {
    if (f.result || (f.comp ?? 'liga') !== 'liga' || !days.includes(f.date) || !(ids.includes(f.homeId) || ids.includes(f.awayId))) continue;
    f.date = freeDay(w, addDays(days.at(-1)!, 2), [f.homeId, f.awayId], f);
  }
}
