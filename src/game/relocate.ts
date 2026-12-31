// Cambio de país en la misma partida. En `w.clubs` solo están los clubes del país donde se dirige; los demás son clubes de fuera, con sus
// jugadores. Al irse a otro país se dan la vuelta: los de aquí pasan a ser clubes de fuera, con las plantillas y el tamaño que tengan, y los
// de allí se vuelven clubes completos (economía, cantera, contratos). El mundo es el mismo: los jugadores siguen donde estaban.
//
// Siempre se hace en agosto, con el curso nuevo sin empezar: al firmar por un club de otro país o al elegirlo si te has quedado sin equipo.
import { clearPressure } from './pressure.js';
import { overall } from '../engine/engine.js';
import { pairKey } from '../engine/types.js';
import { EUROPE_2026 } from '../data/europe.js';
import { lowerClubList } from '../data/ligasReal.js';
import { worldClub, worldClubs } from '../data/worldClubs.js';
import { ensureAbroad } from './abroad.js';
import { investments, restoreInvestments, refreshStaffPool } from './club.js';
import { COUNTRIES, countryByName, countryIdOf, countryOfGame, type CountryId, inSpain, isLocal, reserveLeague } from './countries.js';
import { installDivisions } from './divisions.js';
import { stockFilials } from './filial.js';
import { initEconomy } from './economy.js';
import { leagueIds, leagueOf, LEAGUES, type LeagueId, type PoolId, POOLS, theDivision } from './leagues.js';
import { aiMarket, refillFreeAgents } from './market.js';
import { monthsBetween, passYears } from './development.js';
import type { ClubRecord, ForeignClub, PlayerRecord, World } from './model.js';
import { foreignLeague } from './otherLeagues.js';
import { abroadRoster, rosterChanged, setAbroad, setTeam, setYouth } from './rosters.js';
import { activeSystem, setFam } from './systems.js';
import { census, widen } from './talent.js';
import { addNews, autoStarters, capNonEu, clubRecord, createPlayerRecord, emptyStats, makeRng, roster, setObjectives, squadStrength, youthSquad } from './world.js';
import { LEVEL_TO_OVERALL } from '../engine/generator.js';
import { youthIntake } from './youth.js';

/** País de un club de fuera en el que se puede dirigir, si es de una de las ligas que se juegan */
export function destinationOf(w: World, clubId: string): CountryId | null {
  const c = w.foreign?.clubs[clubId];
  return c?.top && !c.bare ? countryByName(c.country)?.id ?? null : null;
}

/** De club completo a club de fuera. Los del filial con edad o talento para ello se quedan; el resto no se sigue */
function leave(w: World, c: ClubRecord): void {
  const league = leagueOf(c), first = roster(w, c.id), kids = youthSquad(w, c.id).sort((a, b) => overall(b) - overall(a));
  const academy: PlayerRecord[] = [];
  const bar = [...first].sort((a, b) => overall(b) - overall(a))[9], floor = bar ? overall(bar) : 50;
  for (const p of kids) {
    if ((p.age >= 18 && first.length < 14) || (p.age >= 17 && p.potential >= floor + 8)) { setYouth(p, false); first.push(p); }
    else { academy.push(p); delete w.players[p.id]; rosterChanged(); }
  }
  for (const p of first) {
    // Los cedidos vuelven con su dueño
    const owner = p.loan?.from;
    setTeam(p, null);
    setAbroad(p, { clubId: owner && (w.clubs[owner] || w.foreign.clubs[owner]) ? owner : c.id });
    p.contract = { salary: p.contract?.salary ?? 30_000, years: Math.max(1, Math.min(4, p.contract?.years ?? 1)) };
    for (const k of ['loan', 'listed', 'wantsOut', 'lowSince', 'squadRole', 'lastNotice', 'lastPraise', 'moodEvents', 'lastTalk', 'mentor', 'benched', 'tacticFam', 'linked', 'withFilial', 'filialRole', 'natProcess', 'uStats', 'uMonth', 'uRecent']) delete (p as unknown as Record<string, unknown>)[k];
    p.rapport = 60;
  }
  const l = first.map(p => overall(p)).sort((a, b) => b - a).slice(0, 10), level = Math.round((l.reduce((s, x) => s + x, 0) / Math.max(1, l.length) - LEVEL_TO_OVERALL - 2) * 10) / 10;
  w.foreign.clubs[c.id] = {
    id: c.id, name: c.name, short: c.short, country: countryOfGame(w).name, color: c.color, level, norm: Math.round((level + (worldClub(c.id)?.level ?? level)) / 2), seeded: true,
    ...(LEAGUES[league].tier === 1 ? { top: league } : { league }),
    size: Math.round((45 + c.prestige / 3.8) * 10) / 10, city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName,
    investments: { ...investments(w, c)!, academy },
  };
  delete w.clubs[c.id];
}

/** Temporada de una fecha (las mudanzas son en agosto, con el curso nuevo) */
const seasonOf = (date: string) => Number(date.slice(0, 4)) - (date.slice(5) < '08-01' ? 1 : 0);

/** Los canteranos que se quedaron vuelven con los años que hayan pasado; los que ya no tienen edad de filial han hecho su vida */
function returnAcademy(w: World, c: ClubRecord, kids: PlayerRecord[], years: number): void {
  for (const p of kids) {
    if (p.age + years > 21 || w.players[p.id]) continue;
    p.age += years;
    passYears(p, years);
    delete p.injury;
    p.stats = emptyStats(); delete p.lines;
    p.ovrSeasonStart = overall(p); p.attrsSeasonStart = { ...p.attrs };
    w.players[p.id] = p;
    setTeam(p, c.id); setYouth(p, true);
  }
}

/** De club de fuera a club completo, con los jugadores que tenga */
function arrive(w: World, f: ForeignClub, league: LeagueId): void {
  const list = abroadRoster(w, f.id);
  for (const p of list) { setAbroad(p, undefined); setTeam(p, f.id); p.joined = w.date; p.rapport = 60; p.morale = 70; }
  delete w.foreign.clubs[f.id];
  const club = clubRecord(w, { id: f.id, league, name: f.name, short: f.short, city: f.city ?? '', color: f.color, level: f.size ?? f.level, arenaCapacity: f.arenaCapacity ?? 5000, arenaName: f.arenaName }, list);
  restoreInvestments(w, club, f);
  w.clubs[f.id] = club;
  capNonEu(w, f.id);
  initEconomy(w, club);
  const saved = f.investments;
  if (saved) {
    // La caja, como se dejó (unos números rojos los ha tapado la entidad entretanto) y lo que quede de los préstamos
    if (saved.balance !== undefined) club.balance = Math.max(Math.round(club.balance * 0.25), saved.balance);
    const months = monthsBetween(saved.date, w.date);
    const loans = (saved.bankLoans ?? []).filter(l => l.months - monthsBetween(l.start, w.date) > 0).map(l => ({ ...l, left: Math.max(0, l.left - l.monthly * months) })).filter(l => l.left > 0);
    if (loans.length) club.bankLoans = loans;
    returnAcademy(w, club, saved.academy ?? [], w.season - seasonOf(saved.date));
  }
  // Es un equipo hecho, no uno recién formado
  const sys = activeSystem(club).id;
  for (const p of list) setFam(p, f.id, sys, 66);
  club.familiarity = 66;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) club.pairMinutes[pairKey(list[i].id, list[j].id)] = 200;
}

/** Los clubes de la segunda división de un país que falten: solo el nombre, para los ascensos */
function seedLower(w: World, league: LeagueId): void {
  const below = LEAGUES[league].below as PoolId | undefined;
  if (!below || !(below in POOLS) || Object.values(w.foreign.clubs).some(c => c.league === below)) return;
  for (const c of lowerClubList().filter(x => x.league === below)) {
    if (w.clubs[c.id] || w.foreign.clubs[c.id]) continue;
    w.foreign.clubs[c.id] = { id: c.id, name: c.name, short: c.short, country: countryOfGame(w).name, color: c.color, level: c.level - 5, seeded: true, bare: true,
      league: below, size: c.level, city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName };
  }
}

/** Se cambia de país: `w.clubs` pasa a tener los de `to`. Deja las plantillas completas y los objetivos puestos; el calendario se hace después */
export function relocate(w: World, to: CountryId): void {
  const from = countryIdOf(w), here = COUNTRIES[from], there = COUNTRIES[to];
  if (from === to) return;
  const before = census(w), user = w.userClubId;
  // Lo que hay que saber de esta liga cuando se mire desde fuera: cómo quedó y quién tiene licencia de Euroliga
  (w.foreignTables ??= {})[here.league] = [...(w.lastTable ?? []), ...leagueIds(w, here.league)].filter((id, i, l) => w.clubs[id] && leagueOf(w.clubs[id]) === here.league && l.indexOf(id) === i);
  (w.licenses ??= {})[from] = [...w.euroleagueLicenses];
  w.abroadChampions = [...w.champions.filter(c => (c.league ?? 'acb') === here.league).map(c => ({ season: c.season, league: here.league, clubId: c.clubId, name: c.name })).reverse(),
    ...(w.abroadChampions ?? [])].filter((c, i, l) => l.findIndex(x => x.season === c.season && x.league === c.league) === i);
  // En España el cupo es dónde se formó cada uno; fuera hay que saberlo por su ficha
  if (from === 'esp') {
    for (const p of Object.values(w.players)) {
      if (!p.country && p.nationality === 'ESP') p.country = 'España';
      if (p.homegrown && p.country !== 'España') p.formedIn = 'España';
    }
  }
  w.userClubId = null;
  for (const c of Object.values(w.clubs)) leave(w, c);
  if (to === 'esp') delete w.country; else w.country = to;
  // Si la partida no tenía la liga entera (las bases sin nombres reales), los clubes que faltan llegan con jugadores inventados
  if (!w.licenses[to]) for (const c of worldClubs()) if (c.top === there.league && !w.foreign.clubs[c.id]) w.foreign.clubs[c.id] = { ...c };
  ensureAbroad(w);
  for (const p of Object.values(w.players)) p.homegrown = isLocal(w, p);
  for (const f of foreignLeague(w, there.league)) arrive(w, f, there.league);
  if (to === 'esp') {
    // La Primera FEB sigue como se dejó; si nunca se ha dirigido en España, llega de la base de datos con los años que hayan pasado
    const feb = Object.values(w.foreign.clubs).filter(c => c.league === 'feb');
    if (feb.length) for (const f of feb) arrive(w, f, 'feb');
    else { installDivisions(w, Math.max(0, w.season - 2026)); widen(w, before); }
  } else seedLower(w, there.league);
  // Cómo quedó allí el año pasado: de ahí salen la Supercopa y las plazas de la Eurocup y la Champions
  const table = (w.foreignTables?.[there.league] ?? []).filter(id => w.clubs[id]);
  const order = [...table, ...leagueIds(w, there.league).filter(id => !table.includes(id)).sort((a, b) => squadStrength(w, b) - squadStrength(w, a))];
  w.lastTable = order;
  w.lastTables = { [there.league]: order };
  w.euroleagueLicenses = (w.licenses?.[to] ?? EUROPE_2026.EL.flatMap(g => g.clubs)).filter(id => w.clubs[id]);
  for (const c of (w.abroadChampions ?? []).filter(x => x.league === there.league).reverse()) {
    if (!w.champions.some(x => x.season === c.season && (x.league ?? 'acb') === c.league)) w.champions.push({ season: c.season, clubId: c.clubId, name: c.name, ...(c.league === 'acb' ? {} : { league: c.league }) });
  }
  // Verano de los clubes nuevos: cantera, mercado y objetivos
  delete w.ligaU;
  youthIntake(w, true);
  stockFilials(w);
  refillFreeAgents(w, (pos, ovr) => createPlayerRecord(w, makeRng(w), pos, ovr - LEVEL_TO_OVERALL, null));
  // Fuera, el cupo de nacionales no se miraba: aquí se pone al día
  aiMarket(w, 'full');
  setObjectives(w);
  for (const c of Object.values(w.clubs)) c.starters = autoStarters(w, c.id);
  refreshStaffPool(w);
  // Lo que quedaba a medias en el país anterior
  w.fixtures = []; w.series = []; w.comps = []; w.stages = {};
  w.pursuits = []; w.raids = []; w.negotiations = []; w.offers = []; w.promises = []; w.futures = [];
  clearPressure(w);
  w.payables = (w.payables ?? []).filter(x => w.clubs[x.clubId]);
  w.userClubId = user && w.clubs[user] ? user : null;
}

/** Lo que cambia al llegar a otro país, para el buzón */
export function arrivalGuide(w: World): void {
  const c = countryOfGame(w), d = LEAGUES[c.league], n = leagueIds(w, c.league).length, best = d.format.best;
  const down = d.playout ? `El último baja a ${theDivision(d.below!)} y el penúltimo se juega la plaza.` : `${d.down === 1 ? 'Baja el último' : `Bajan los ${d.down} últimos`} a ${theDivision(d.below!)}.`;
  const title = `${d.playoffs[1]} primeros a los playoffs${d.format.playIn ? ', y play-in del 7.º al 10.º por las dos últimas plazas' : ''}: cuartos al mejor de ${best.QF}, semifinales al mejor de ${best.SF} y final al mejor de ${best.F}`;
  const quota = `en la convocatoria de liga y copa hacen falta al menos ${d.minHomegrown} ${c.quota}${d.maxNonEu < 20 ? ` y caben como mucho ${d.maxNonEu} extracomunitarios` : ''}`;
  addNews(w, 'staff', `Así se juega en ${c.name}`,
    `${d.name}: ${n} equipos. Van los ${title}. ${down} Cupo: ${quota}. ` +
    `Copa: ${c.cup.name}, ${c.cup.kind === 'pokal' ? 'por eliminatorias desde septiembre, con Final Four en febrero' : 'con los ocho primeros de la primera vuelta, en febrero'}. ` +
    `${c.superCup.kind ? `Antes de la liga se juega ${c.superCup.the}. ` : ''}El filial compite en la ${reserveLeague(w)}. ` +
    `${inSpain(w) ? 'Los extracomunitarios se pueden nacionalizar. ' : ''}Tu cuerpo técnico viene contigo; a los jugadores de aquí los conoces poco: aprovecha a los ojeadores.`,
    { from: 'Tu ayudante', important: true, links: [{ label: 'Plantilla', to: 'plantilla' }, { label: d.name, to: 'clasificacion' }, { label: 'Ojeo', to: 'ojeo' }] });
}
