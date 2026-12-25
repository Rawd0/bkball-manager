// Banquillos: qué clubes buscan entrenador al acabar la temporada, en las ligas de la partida y en las de los demás países, quién te llama y
// qué contesta un club si te ofreces tú. Firmar por uno de otro país se lleva la partida allí (relocate.ts).
import { careerOf, reachOf } from './career.js';
import { COUNTRIES, countryIdOf, type CountryId, countryOfLeague } from './countries.js';
import { expectedPlace, leagueOf, LEAGUES, type LeagueId } from './leagues.js';
import type { World } from './model.js';
import { foreignLeague, foreignPrestige, otherCountries } from './otherLeagues.js';
import { abroadRoster } from './rosters.js';
import { targetPayroll } from './salaries.js';
import { addNews, fmtMoney, makeRng, payroll, roundMoney } from './world.js';

/** Club que busca entrenador este verano. `asked`: te has ofrecido y qué ha contestado */
export interface Opening { clubId: string; asked?: 'si' | 'no' }

/** Clubes a los que te puedes ofrecer cada verano */
export const MAX_ASKS = 3;

export interface Bench {
  id: string; name: string; short: string; color: string; city: string;
  league: LeagueId; country: string; countryId: CountryId; foreign: boolean;
  prestige: number;
  /** Puesto del curso pasado, el que se esperaba de él y cuántos equipos tiene su liga */
  place: number; expected: number; teams: number;
  /** Masa salarial permitida (en los de fuera, la que tendría) y lo que lleva gastado */
  salaryBudget: number; payroll: number;
}

/** Ficha de un banquillo, de la partida o de otro país. `null` si allí no se puede dirigir */
export function benchOf(w: World, id: string): Bench | null {
  const c = w.clubs[id];
  if (c) {
    const league = leagueOf(c), table = w.lastTables?.[league] ?? [];
    return { id, name: c.name, short: c.short, color: c.color, city: c.city, league, country: LEAGUES[league].country, countryId: countryOfLeague(league), foreign: false,
      prestige: c.prestige, place: table.indexOf(id) + 1, expected: expectedPlace(c), teams: table.length, salaryBudget: c.salaryBudget, payroll: payroll(w, id) };
  }
  const f = w.foreign?.clubs[id];
  if (!f?.top) return null;
  const prestige = foreignPrestige(f), table = w.foreignTables?.[f.top] ?? [];
  const rank = foreignLeague(w, f.top).filter(x => foreignPrestige(x) > prestige).length + 1, budget = roundMoney(targetPayroll(prestige, f.top) * 1.12);
  return { id, name: f.name, short: f.short, color: f.color, city: f.city ?? '', league: f.top, country: f.country, countryId: countryOfLeague(f.top), foreign: true,
    prestige, place: table.indexOf(id) + 1, expected: rank, teams: table.length, salaryBudget: budget, payroll: abroadRoster(w, id).reduce((s, p) => s + (p.contract?.salary ?? 0), 0) };
}

/** Países de los que escucha ofertas: de todos, si no ha dicho otra cosa. El de la partida, siempre */
export const listensTo = (w: World, id: CountryId): boolean => id === countryIdOf(w) || (careerOf(w).countries ?? Object.keys(COUNTRIES)).includes(id);
export function setListen(w: World, ids: unknown): void {
  if (!Array.isArray(ids) || ids.some(x => typeof x !== 'string' || !(x in COUNTRIES))) throw new Error('Países no válidos.');
  careerOf(w).countries = [...new Set(ids as CountryId[])];
}

const why = (b: Bench) => (b.place > 0 ? `Acabó ${b.place}.º de ${b.teams}${b.place - b.expected >= 3 ? ', por debajo de lo que esperaba' : b.expected - b.place >= 3 ? ', mejor de lo que esperaba' : ''}. ` : '');

/** Una oferta en el buzón. `answer`: es la respuesta a tu candidatura */
function offer(w: World, b: Bench, answer = false): void {
  const def = LEAGUES[b.league], home = LEAGUES[COUNTRIES[countryIdOf(w)].league];
  addNews(w, 'board', answer ? `${b.name} te quiere en su banquillo` : `${b.name} quiere ficharte`,
    `${answer ? 'Han valorado tu candidatura y te ofrecen el puesto' : 'Te ofrecen su banquillo'} para la temporada que viene. ${def.name}${b.foreign ? ` (${b.country})` : ''}, prestigio ${b.prestige}. ${why(b)}Masa salarial: ${fmtMoney(b.salaryBudget)}. ` +
    `Si aceptas, al pasar a la nueva temporada dejarás tu club actual${b.foreign ? ` y te mudarás a ${b.country} con tu cuerpo técnico. La partida sigue allí, con su liga, su copa y su cupo de nacionales; ${home.the} pasa a ser una liga de fuera, y puedes volver cuando te llamen` : ''}.`,
    { important: true, from: b.name, links: [{ label: `Ver ${b.name}`, to: `club/${b.id}` }, { label: 'Mi carrera', to: 'carrera' }],
      decision: { type: 'job', options: [{ key: 'accept', label: 'Aceptar' }, { key: 'reject', label: 'Rechazar' }], payload: { clubId: b.id } } });
}

/** Al acabar la temporada: qué clubes cambian de entrenador (sobre todo los que han decepcionado) y cuáles te llaman */
export function seasonJobOffers(w: World): void {
  const c = careerOf(w), rng = makeRng(w), user = w.userClubId!, mine = w.clubs[user].prestige, reach = reachOf(c.reputation);
  const all = [...Object.keys(w.clubs).filter(id => id !== user), ...otherCountries(w).flatMap(x => foreignLeague(w, x.league).map(f => f.id))]
    .map(id => benchOf(w, id)).filter((b): b is Bench => !!b && b.place > 0);
  const open = all.filter(b => rng.chance(Math.min(0.6, 0.12 + Math.max(0, b.place - b.expected) * 0.05)));
  c.openings = open.map(b => ({ clubId: b.id }));
  c.asks = 0;
  const fits = open.filter(b => b.prestige <= reach && b.prestige >= mine - 8 && listensTo(w, b.countryId));
  const here = fits.filter(b => !b.foreign).sort((a, b) => b.prestige - a.prestige).slice(0, 2);
  const away = fits.filter(b => b.foreign && rng.chance(0.45)).map(b => ({ b, s: b.prestige + rng.range(-12, 12) })).sort((x, y) => y.s - x.s).slice(0, 2).map(x => x.b);
  if (open.length) {
    const by = new Map<string, number>();
    for (const b of open) by.set(b.country, (by.get(b.country) ?? 0) + 1);
    addNews(w, 'info', 'Banquillos libres', `Buscan entrenador ${open.length} clubes: ${[...by].map(([k, n]) => `${n} en ${k}`).join(', ')}. Si alguno te interesa, puedes ofrecerte tú: hasta ${MAX_ASKS} clubes cada verano.`,
      { important: false, from: 'Tu agente', links: [{ label: 'Ver los banquillos libres', to: 'carrera' }] });
  }
  for (const b of [...away, ...here]) offer(w, b);
}

/** Clubes de otros países que llaman en verano a un entrenador sin equipo */
export function abroadForUnemployed(w: World): string[] {
  const c = careerOf(w), rng = makeRng(w), reach = reachOf(c.reputation);
  return (c.openings ?? []).map(o => benchOf(w, o.clubId)).filter((b): b is Bench => !!b?.foreign && b.prestige <= reach && listensTo(w, b.countryId))
    .map(b => ({ b, s: b.prestige + rng.range(-15, 15) })).sort((x, y) => y.s - x.s).slice(0, 2).map(x => x.b.id);
}

/** Opciones de que un club diga que sí si te ofreces */
export function askChance(w: World, b: Bench): number {
  const c = careerOf(w), gap = reachOf(c.reputation) - b.prestige, last = c.history.at(-1);
  const base = gap >= 15 ? 0.8 : gap >= 8 ? 0.62 : gap >= 0 ? 0.42 : gap >= -8 ? 0.14 : 0;
  if (!base) return 0;
  // Se nota si acabas de cumplir y, para salir del país, si ya has dirigido fuera
  const travelled = c.history.some(h => countryOfLeague(h.league ?? 'acb') !== countryIdOf(w));
  return Math.max(0.03, Math.min(0.9, base + (last?.season === w.season && last.met ? 0.08 : -0.05) + (b.foreign && !travelled ? -0.07 : 0)));
}
export const chanceLabel = (p: number): string => (p >= 0.65 ? 'Muchas opciones' : p >= 0.4 ? 'Tienes opciones' : p >= 0.2 ? 'Difícil' : p > 0 ? 'Muy difícil' : 'Fuera de tu alcance');

/** Ofrecerse a un club que busca entrenador: contesta en el momento */
export function applyForJob(w: World, clubId: string): { ok: boolean; message: string } {
  const c = careerOf(w), o = c.openings?.find(x => x.clubId === clubId), b = benchOf(w, clubId);
  if (w.phase !== 'offseason') throw new Error('Los banquillos se mueven al acabar la temporada.');
  if (c.moveTo) throw new Error(`Ya has firmado con ${benchOf(w, c.moveTo)?.name ?? 'otro club'}.`);
  if (!o || !b) throw new Error('Ese club no busca entrenador.');
  if (o.asked) throw new Error(`${b.name} ya te ha contestado este verano.`);
  if (w.news.some(n => n.decision?.type === 'job' && !n.decision.resolved && n.decision.payload?.clubId === clubId)) throw new Error(`${b.name} ya te ha hecho una oferta: respóndela.`);
  if ((c.asks ?? 0) >= MAX_ASKS) throw new Error(`Ya te has ofrecido a ${MAX_ASKS} clubes este verano: más llamadas te harían quedar mal.`);
  const p = askChance(w, b), yes = makeRng(w).chance(p);
  c.asks = (c.asks ?? 0) + 1;
  o.asked = yes ? 'si' : 'no';
  if (yes) { offer(w, b, true); return { ok: true, message: `${b.name} te ofrece el puesto. Tienes la oferta en el buzón.` }; }
  return { ok: false, message: p < 0.2 ? `${b.name} busca un entrenador con más nombre.` : `${b.name} te da las gracias, pero se queda con otro candidato.` };
}

/** Nombre de un club de la partida o de fuera, para los avisos */
export const clubNameOf = (w: World, id: string): string => w.clubs[id]?.name ?? w.foreign?.clubs[id]?.name ?? id;
