// Europa desde 2027-28: la Euroliga de 24 equipos y el reparto de plazas de las tres competiciones. Se decide al acabar la temporada, para que el
// verano se planifique sabiendo qué se juega.
//
//  - Fase regular de 34 jornadas: ida y vuelta con los once rivales de la conferencia y un partido con cada uno de la otra. La clasificación es única.
//  - Los seis primeros van a cuartos; del 7.º al 12.º juegan el play-in por las otras dos plazas. Cuartos al mejor de cinco y Final Four.
//  - La juegan 18 franquicias, tres clubes con licencia de tres años, los dos finalistas de la Eurocup y un invitado.
import { bigEuroleague, EL_2027, EUROPE_2026, placeOf } from '../data/europe.js';
import { worldClub, worldClubs } from '../data/worldClubs.js';
import { candidateDates, clubInfo, clubLevel, type EuroId, groupTable, nationOf, roundRobin, spread } from './competitions.js';
import { COUNTRIES, type CountryDef, countryIdOf, countryOfGame } from './countries.js';
import { onOrAfter } from './dates.js';
import { leagueIdOf, leagueIds, mainLeague } from './leagues.js';
import type { CompGroup, Competition, ElWay, EuropePlan, World } from './model.js';
import { foreignLeague, foreignPrestige } from './otherLeagues.js';
import { addNews, makeRng } from './world.js';

/** Puestos de la fase regular que valen para el play-in, y con los que un invitado repite */
export const EL_PLAY_IN = 12;
const FULL = { EL: EL_2027.size, EC: 32, BCL: 32 };
/** Asientos que pide la Euroliga */
const SEATS = 10_000;
/** Competición de un club en un reparto de plazas */
export const euroOfPlan = (plan: EuropePlan, id: string): EuroId | null => (['EL', 'EC', 'BCL'] as const).find(k => plan[k].includes(id)) ?? null;

const real = (k: EuroId) => EUROPE_2026[k].flatMap(g => g.clubs);
const levelOf = (w: World, id: string) => (w.clubs[id] || w.foreign?.clubs[id] ? clubLevel(w, id) : worldClub(id)?.level ?? 55);
/** Es de un país cuya liga no está en el juego (Lituania, Serbia, Israel…) */
const outside = (id: string) => { const c = worldClub(id); return !!c && !Object.values(COUNTRIES).some(x => x.name === c.country); };

// ---------- Plazas ----------
/** Cómo ha quedado la primera división de un país, sea la de la partida o una de fuera */
function tableOf(w: World, c: CountryDef): string[] {
  const here = c.id === countryIdOf(w), clubs = here ? leagueIds(w, c.league) : foreignLeague(w, c.league).map(x => x.id);
  const last = ((here ? w.lastTable : w.foreignTables?.[c.league]) ?? []).filter(id => clubs.includes(id));
  // Sin clasificación (las bases inventadas), por nivel
  const table = last.length >= 8 ? last : [...clubs].sort((a, b) => levelOf(w, b) - levelOf(w, a));
  // Esas bases solo traen los clubes que juegan en Europa: si hacen falta más, salen de la lista general
  if (!here && clubs.length < 12) table.push(...worldClubs().filter(x => x.top === c.league && !clubs.includes(x.id) && !w.clubs[x.id]).sort((a, b) => b.level - a.level).map(x => x.id));
  return table;
}

/** Cómo ha acabado Europa: la fase regular de la Euroliga y, en las otras dos, campeón, finalista y semifinalistas */
function lastEurope(w: World): Record<EuroId, string[]> {
  const comp = (id: EuroId) => (w.comps ?? []).find(c => c.id === id), el = comp('EL');
  const cup = (c?: Competition) => (c?.champion ? [c.champion, c.runnerUp!, ...Object.keys(c.eliminated).filter(id => c.eliminated[id] === 'Semifinales' || c.eliminated[id] === 'Final Four')] : []);
  return { EL: el?.table ?? (el?.pastGroups.length ? groupTable(w, el, el.pastGroups[0].groups[0].name, 0).map(r => r.clubId) : []), EC: cup(comp('EC')), BCL: cup(comp('BCL')) };
}

/**
 * Clubes con franquicia. En las bases reales, los de verdad; en las inventadas, tantos como tiene cada país, entre los que ya jugaban la Euroliga
 * y los más fuertes
 */
function franchisesOf(w: World, tables: Map<string, string[]>): string[] {
  if (w.europe) return w.europe.franchises;
  if (w.database?.real) return EL_2027.franchises;
  return [...EL_2027.franchises.filter(outside), ...Object.values(COUNTRIES).flatMap(c => {
    const real = EL_2027.franchises.filter(id => nationOf(id) === c.name), t = tables.get(c.name)!;
    const had = c.id === countryIdOf(w) ? w.euroleagueLicenses : w.licenses?.[c.id] ?? [];
    return [...new Set([...had, ...real, ...[...t].sort((a, b) => levelOf(w, b) - levelOf(w, a))])].filter(id => t.includes(id)).slice(0, real.length);
  })];
}

/** Las licencias duran tres temporadas. Al acabar se reparten otras: para los mejores de la última Euroliga que no tienen franquicia */
function licencesOf(w: World, season: number, franchises: string[], table: string[]): EuropePlan['licences'] {
  const first = EL_2027.licences, now = w.europe?.licences, best = table.filter(id => !franchises.includes(id));
  const three = (...l: string[]) => [...new Set(l)].filter(id => !franchises.includes(id)).slice(0, first.clubs.length);
  if (season <= (now?.until ?? first.until)) return now ?? { clubs: three(...first.clubs, ...best), until: first.until };
  return { clubs: three(...best, ...(now?.clubs ?? first.clubs)), until: season + first.years - 1 };
}

/** Requisito de la Euroliga: diez mil asientos o que concedan la exención, más fácil cuanto más grande es el club */
function hosts(w: World, id: string): boolean {
  const c = w.clubs[id], f = w.foreign?.clubs[id] ?? worldClub(id);
  return ((c ?? f)?.arenaCapacity ?? 0) >= SEATS || makeRng(w).chance((c ? c.prestige : f ? foreignPrestige(f) : 50) / 100);
}

/** Reparte las plazas de una temporada. `gone`: los que bajan de división este verano */
export function planEurope(w: World, season: number, gone: Set<string> = new Set()): EuropePlan {
  const last = lastEurope(w), ways: Record<string, ElWay> = {}, EL: string[] = [], EC: string[] = [], BCL: string[] = [], spare: string[] = [];
  const countries = Object.values(COUNTRIES), tables = new Map(countries.map(c => [c.name, tableOf(w, c).filter(id => !gone.has(id))])), known = new Set([...tables.values()].flat());
  const enter = (id: string, way: ElWay) => { if (EL.length < FULL.EL && !(id in ways) && (known.has(id) || outside(id))) { ways[id] = way; EL.push(id); } };

  const franchises = franchisesOf(w, tables), licences = licencesOf(w, season, franchises, last.EL);
  for (const id of franchises) enter(id, 'franquicia');
  for (const id of licences.clubs) enter(id, 'licencia');
  const refused = new Set<string>();
  for (const id of last.EC.slice(0, 2)) if (!(id in ways)) { if (hosts(w, id)) enter(id, 'eurocup'); else refused.add(id); }
  // Invitaciones: repite el mejor de los que no tienen plaza fija si acabó entre los doce primeros; si no, un semifinalista de la Eurocup, el
  // campeón de la Champions o el de más nivel
  for (const id of last.EL.slice(0, EL_PLAY_IN)) enter(id, 'invitacion');
  const byLevel = [...new Set([...real('EC'), ...real('BCL'), ...known])].sort((a, b) => levelOf(w, b) - levelOf(w, a));
  for (const id of [...last.EC.slice(2), ...last.BCL.slice(0, 1), ...byLevel]) {
    if (EL.length >= FULL.EL) break;
    if (!(id in ways) && !refused.has(id) && (known.has(id) || outside(id)) && hosts(w, id)) enter(id, 'invitacion');
  }

  // Eurocup y Champions: cada país conserva las plazas que tiene en 2026-27, por orden de su liga. Los de los demás países son los de siempre
  const slots = (name: string, k: EuroId) => real(k).filter(id => nationOf(id) === name).length;
  for (const c of countries) {
    const t = tables.get(c.name)!.filter(id => !(id in ways)), n = slots(c.name, 'EC'), m = slots(c.name, 'BCL');
    EC.push(...t.slice(0, n)); BCL.push(...t.slice(n, n + m)); spare.push(...t.slice(n + m, n + m + 4));
  }
  const others = (k: EuroId) => real(k).filter(id => outside(id) && !(id in ways));
  EC.push(...others('EL'), ...others('EC'));
  BCL.push(...others('BCL'));
  // Si sobra alguien, baja un escalón el más flojo de esos países; si falta, entra el mejor de los que se quedaron a las puertas
  const drop = (l: string[]) => { const id = l.filter(outside).sort((a, b) => levelOf(w, a) - levelOf(w, b))[0] ?? l.at(-1)!; l.splice(l.indexOf(id), 1); return id; };
  while (EC.length > FULL.EC) BCL.push(drop(EC));
  while (BCL.length > FULL.BCL) spare.push(drop(BCL));
  spare.sort((a, b) => levelOf(w, b) - levelOf(w, a));
  while (EC.length < FULL.EC && spare.length) EC.push(spare.shift()!);
  while (BCL.length < FULL.BCL && spare.length) BCL.push(spare.shift()!);
  return { season, EL, EC, BCL, ways, spare, franchises, licences };
}

/** En agosto: quien ya no puede jugar (bajó de división) deja su sitio al siguiente */
export function settleEurope(w: World): EuropePlan {
  const plan = w.europe?.season === w.season ? w.europe : planEurope(w, w.season), top = mainLeague(w);
  const ok = (id: string) => { const f = w.foreign?.clubs[id] ?? worldClub(id); return w.clubs[id] ? leagueIdOf(w, id) === top : !!f && !('bare' in f && f.bare) && !('league' in f && f.league); };
  const ways = { ...plan.ways }, EL = plan.EL.filter(ok), EC = plan.EC.filter(ok), BCL = plan.BCL.filter(ok), spare = plan.spare.filter(ok);
  while (EL.length < FULL.EL && EC.length) {
    const id = [...EC].sort((a, b) => levelOf(w, b) - levelOf(w, a))[0];
    EC.splice(EC.indexOf(id), 1); EL.push(id); ways[id] = 'invitacion';
  }
  while (EC.length < FULL.EC && spare.length) EC.push(spare.shift()!);
  while (BCL.length < FULL.BCL && spare.length) BCL.push(spare.shift()!);
  w.euroleagueLicenses = EL.filter(id => w.clubs[id] && (ways[id] === 'franquicia' || ways[id] === 'licencia'));
  return (w.europe = { ...plan, EL, EC, BCL, ways: Object.fromEntries(EL.map(id => [id, ways[id]])), spare });
}

/** Al acabar la temporada: quién juega en Europa la siguiente, y los avisos en el buzón. `gone`: los que bajan de división */
export function closeEurope(w: World, gone: Set<string> = new Set()): void {
  const season = w.season + 1;
  if (!bigEuroleague(season) || w.europe?.season === season) return;
  const el = (w.comps ?? []).find(c => c.id === 'EL'), old = w.europe, first = !el?.conferences;
  const before = el ? [...new Set([...el.groups, ...el.pastGroups.flatMap(p => p.groups)].flatMap(g => g.clubIds))] : [];
  const last = lastEurope(w), plan = (w.europe = planEurope(w, season, gone));
  // Estrenar la Euroliga trae dinero: las franquicias nuevas crecen para quedarse, y los demás se refuerzan para ese año
  for (const id of plan.EL.filter(x => !before.includes(x))) {
    const fresh = first && EL_2027.newcomers.includes(id), f = w.foreign?.clubs[id], c = w.clubs[id];
    if (f && fresh) { f.size = (f.size ?? f.level) + 4; f.norm = (f.norm ?? worldClub(id)?.level ?? f.level) + 5; }
    if (f) f.level += fresh ? 5 : 2;
    if (c && fresh) c.prestige = Math.min(90, c.prestige + 15);
    if (c) c.investment = fresh ? 1.6 : 1.2;
  }
  if (w.userClubId) { tellEurope(w, plan, before, last, first, old); tellClub(w, plan, last, gone, old); }
}

const yearOf = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
const listOf = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] ?? '');
const seeEurope = (plan: EuropePlan) => ({ label: `Europa ${yearOf(plan.season)}`, to: 'competiciones' });

/** Quién entra y quién sale de la Euroliga y, el primer año, el formato nuevo */
function tellEurope(w: World, plan: EuropePlan, before: string[], last: Record<EuroId, string[]>, first: boolean, old?: EuropePlan): void {
  const name = (id: string) => clubInfo(w, id).name, year = yearOf(plan.season), user = w.userClubId!;
  const added = plan.EL.filter(id => !before.includes(id)), out = before.filter(id => !plan.EL.includes(id));
  const how = (id: string) => `${name(id)}${plan.ways[id] === 'eurocup' ? ` (${id === last.EC[0] ? 'campeón' : 'finalista'} de la Eurocup)` : plan.ways[id] === 'invitacion' ? ' (invitado)' : ''}`;
  const moves = [added.length ? `Entra${added.length > 1 ? 'n' : ''} ${listOf(added.map(how))}.` : '', out.length ? `Sale${out.length > 1 ? 'n' : ''} ${listOf(out.map(name))}.` : ''];
  if (old && old.licences.until !== plan.licences.until) moves.unshift(`Las licencias hasta ${yearOf(plan.licences.until)} son para ${listOf(plan.licences.clubs.map(name))}, los mejores clasificados sin franquicia.`);
  const body = moves.filter(Boolean).join(' '), links = [seeEurope(plan), ...added.slice(0, 5).map(id => ({ label: name(id), to: `club/${id}` }))];
  if (first) {
    addNews(w, 'info', 'La Euroliga pasa a 24 equipos',
      `Desde ${year} se juega en dos conferencias, Oeste y Este: ida y vuelta con los once rivales de la tuya y un partido con cada uno de la otra, 34 jornadas en total. La clasificación es única: `
      + `los seis primeros van a cuartos y del 7.º al 12.º juegan el play-in. ${body} Desde ahora, los dos finalistas de la Eurocup tienen plaza en la siguiente Euroliga.`,
      { from: 'Euroliga', important: before.includes(user) || plan.EL.includes(user) || plan.EC.includes(user), links });
  } else if (body) addNews(w, 'info', `Así será la Euroliga ${year}`, body, { from: 'Euroliga', important: false, links });
}

/** Qué competición le toca al club del usuario, y por qué */
function tellClub(w: World, plan: EuropePlan, last: Record<EuroId, string[]>, gone: Set<string>, old?: EuropePlan): void {
  const MONEY = 'La entidad pondrá más dinero para reforzar la plantilla.';
  const user = w.userClubId!, year = yearOf(plan.season), club = w.clubs[user], NAME = { EC: 'Eurocup', BCL: 'Basketball Champions League' };
  const say = (title: string, body: string, important = true) => addNews(w, 'season', title, body, { from: 'Junta directiva', important, links: [seeEurope(plan)] });
  const now = euroOfPlan(plan, user), was = (w.comps ?? []).find((c): c is Competition & { id: EuroId } => (c.id === 'EL' || c.id === 'EC' || c.id === 'BCL') && [...c.groups, ...c.pastGroups.flatMap(p => p.groups)].some(g => g.clubIds.includes(user)))?.id;
  const elPlace = last.EL.indexOf(user) + 1, place = (w.lastTable ?? []).indexOf(user) + 1, until = yearOf(plan.licences.until), renewed = old?.licences.until !== plan.licences.until;
  if (now === 'EL') {
    const repeat = plan.season === plan.licences.until ? 'Al acabar esa temporada se reparten las licencias de los tres años siguientes: serán para los tres mejores clasificados sin franquicia.'
      : `Para repetir hay que acabar entre los ${EL_PLAY_IN} primeros y ser el mejor de los que no tienen plaza fija.`;
    switch (plan.ways[user]) {
      case 'franquicia': if (was !== 'EL') say('Jugaremos la Euroliga', `El club tiene una franquicia de la Euroliga desde ${year}: la plaza ya no depende de los resultados. ${MONEY}`); return;
      case 'licencia': if (renewed) say('Licencia para la Euroliga', old && elPlace ? `Acabamos en el puesto ${elPlace}, entre los tres mejores sin franquicia, y eso nos da una licencia hasta ${until}.` : `El club tiene licencia para jugar la Euroliga hasta ${until}.`); return;
      case 'eurocup': say('Jugaremos la Euroliga', `Llegar a la final de la Eurocup nos da una plaza en la Euroliga ${year}${club.arenaCapacity >= SEATS ? '' : ', y nos conceden la exención del pabellón'}. ${MONEY} ${repeat}`); return;
      default: say('Invitados a la Euroliga', elPlace && elPlace <= EL_PLAY_IN ? `Acabamos en el puesto ${elPlace} y la Euroliga nos renueva la invitación para ${year}.` : `Queda una plaza libre en la Euroliga ${year} y es para nosotros. ${MONEY} ${repeat}`); return;
    }
  }
  if (gone.has(user)) { if (was) say('Sin Europa el curso que viene', `Con el descenso nos quedamos sin plaza en Europa ${year}.`); return; }
  const lost = was === 'EL' ? (old?.ways[user] === 'licencia' && renewed ? ` La licencia de la Euroliga acaba, y las nuevas son para los tres mejores clasificados sin franquicia. Quedamos en el puesto ${elPlace}.`
    : ` La Euroliga no nos renueva la invitación: acabamos en el puesto ${elPlace} y ${elPlace <= EL_PLAY_IN ? 'la plaza libre es para otro mejor clasificado' : `había que quedar entre los ${EL_PLAY_IN} primeros`}.`)
    : last.EC.slice(0, 2).includes(user) ? ` La final de la Eurocup daba plaza en la Euroliga, pero el pabellón (${club.arenaCapacity.toLocaleString('es-ES')} asientos) no llega a los ${SEATS.toLocaleString('es-ES')} que pide y no nos conceden la exención.` : '';
  if (now) say(`Jugaremos la ${now === 'EC' ? 'Eurocup' : 'BCL'}`, `${place ? `El puesto ${place} en la liga nos da` : 'Tenemos'} plaza en la ${NAME[now]} ${year}.${lost}`, !!lost);
  else if (was) say('Sin Europa el curso que viene', `${place ? `El puesto ${place} en la liga no da` : 'No tenemos'} plaza en ninguna competición europea ${year}.${lost}`);
}

/** El formato nuevo se cuenta el día que se aprobó de verdad, con tiempo para saber qué hay en juego esa temporada */
export function announceEurope(w: World): void {
  const user = w.userClubId, el = w.comps.find(c => c.id === 'EL');
  if (!user || !el || el.announced || bigEuroleague(w.season) || !bigEuroleague(w.season + 1) || w.date < `${w.season}-12-14`) return;
  el.announced = true;
  const plays = (id: EuroId) => w.comps.some(c => c.id === id && !(user in c.eliminated) && [...c.groups, ...c.pastGroups.flatMap(p => p.groups)].some(g => g.clubIds.includes(user))), known = !!w.database?.real;
  const us = known && EL_2027.franchises.includes(user) ? ' Nuestro club tendrá franquicia.' : known && EL_2027.licences.clubs.includes(user) ? ` Nuestro club tendrá licencia hasta ${yearOf(EL_2027.licences.until)}.`
    : plays('EC') ? ' Nosotros seguimos en la Eurocup: llegar a la final vale una plaza.' : known && plays('EL') ? ` Nosotros no tendremos plaza fija: para seguir hay que acabar entre los ${EL_PLAY_IN} primeros.` : '';
  addNews(w, 'info', `La Euroliga tendrá 24 equipos desde ${yearOf(w.season + 1)}`,
    `Habrá dos conferencias, Oeste y Este, y 34 jornadas: ida y vuelta con los once rivales de la tuya y un partido con cada uno de la otra. La jugarán 18 clubes con franquicia, tres con licencia de tres años, un invitado `
    + `y los dos finalistas de la Eurocup de esta temporada.${us}`, { from: 'Euroliga', important: !!us, links: [{ label: 'Copa y Europa', to: 'competiciones' }] });
}

// ---------- Fase regular ----------
/** Las dos conferencias, de oeste a este. Dos clubes de la misma ciudad no se separan: cambia de lado el más cercano que no tiene vecino */
export function conferencesOf(w: World, ids: string[]): CompGroup[] {
  const at = ids.map(id => {
    const c = w.clubs[id], f = w.foreign?.clubs[id] ?? worldClub(id);
    return { id, ...placeOf(id, c ? countryOfGame(w).name : f?.country, c?.city ?? f?.city) };
  }).sort((a, b) => a.lon - b.lon || a.id.localeCompare(b.id));
  const half = at.length / 2, west = at[half - 1], east = at[half], alone = (x: typeof west) => !at.some(y => y !== x && y.city && y.city === x.city);
  if (west.city && west.city === east.city) {
    const right = at.slice(half + 1).find(alone), left = at.slice(0, half - 1).reverse().find(alone);
    const [out, near] = right && (!left || right.lon - east.lon <= west.lon - left.lon) ? [right, west] : [left, east];
    if (out) { const i = at.indexOf(out), j = at.indexOf(near); [at[i], at[j]] = [at[j], at[i]]; }
  }
  return [{ name: 'Oeste', clubIds: at.slice(0, half).map(x => x.id) }, { name: 'Este', clubIds: at.slice(half).map(x => x.id) }];
}

/**
 * Las 34 jornadas: la doble vuelta de cada conferencia y, repartidas entre medias, las doce contra la otra. De esas, cada equipo juega seis en
 * casa y seis fuera, y al año siguiente, si siguen los mismos, cambia el campo
 */
export function elRounds(w: World, conferences: CompGroup[]): [string, string][][] {
  const rng = makeRng(w), mix = (l: string[]) => { const x = [...l]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  const [a, b] = conferences.map(g => roundRobin(mix(g.clubIds))), [west, east] = conferences.map(g => [...g.clubIds].sort()), n = west.length;
  const own = a.map((pairs, r) => [...pairs, ...b[r]]);
  const cross = Array.from({ length: n }, (_, k) => west.map((x, i) => { const j = (i + k) % n; return (((i >> 1) + j + w.season) % 2 ? [x, east[j]] : [east[j], x]) as [string, string]; }));
  const total = own.length + n, out: [string, string][][] = [];
  for (let r = 0, c = 0; r < total; r++) out.push(Math.floor(((r + 1) * n) / total) > Math.floor((r * n) / total) ? cross[c++] : own[r - c]);
  return out;
}

/** Una jornada cada jueves, desde el cuarto de septiembre hasta principios de abril, y las que faltan en martes: una semana doble al mes, más o menos */
export function elDates(season: number): string[] {
  const thursdays = candidateDates(season, onOrAfter(`${season}-09-22`, 4), `${season + 1}-04-07`, [4]);
  return [...thursdays, ...spread(candidateDates(season, `${season}-10-12`, `${season + 1}-03-31`, [2]), EL_2027.size + 10 - thursdays.length)].sort();
}
