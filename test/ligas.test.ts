// Las ligas de Italia, Alemania, Francia, Grecia y Turquía: bases reales, calendario, cupos, copas, Europa y una temporada entera.
import { describe, expect, it } from 'vitest';
import { countryDatabase, OTHER_COUNTRIES, type OtherCountry } from '../src/data/countryDatabase.js';
import { EUROPE_2026, FOREIGN_CLUBS } from '../src/data/europe.js';
import { nameKey, realDatabase } from '../src/data/realDatabase.js';
import { loadDatabase } from '../src/data/registry.js';
import { worldClub } from '../src/data/worldClubs.js';
import { overall } from '../src/engine/engine.js';
import { completeWorld } from '../src/game/abroad.js';
import { busyDays, finalFourDay, freeDay } from '../src/game/calendar.js';
import { compIds, compInfo } from '../src/game/competitions.js';
import { COUNTRIES, countryOfGame } from '../src/game/countries.js';
import { poolClubs } from '../src/game/divisions.js';
import { advance, chooseClub } from '../src/game/game.js';
import { leagueIds, LEAGUES, type PoolId, zoneOf } from '../src/game/leagues.js';
import { completeSquad, missingPlayers } from '../src/game/market.js';
import type { World } from '../src/game/model.js';
import { migrate } from '../src/game/migrate.js';
import { startNaturalization } from '../src/game/naturalization.js';
import { abroadRoster, rosterChanged } from '../src/game/rosters.js';
import { inWhere, searchPool, normalizeCriteria } from '../src/game/scouting.js';
import { playoffWinner, standings } from '../src/game/season.js';
import { census } from '../src/game/talent.js';
import { createWorld, freeAgents, licenseOf, matchTeam, roster, youthSquad } from '../src/game/world.js';
import { validateDatabase } from '../src/server/dbEditor.js';
import { search } from '../src/server/search.js';
import { clubPageView as clubPage, leagueView, stateView, transferListView } from '../src/server/views.js';

const game = (country: OtherCountry, club: string, seed = 3) => {
  const w = createWorld(seed, 'T', `lg-${country}`, countryDatabase(country));
  chooseClub(w, club);
  w.liveMode = 'off';
  return w;
};
const play = (w: World, stop: (w: World) => boolean) => {
  let g = 0;
  while (!stop(w) && g++ < 1500) {
    if (w.phase === 'chooseClub') { chooseClub(w, w.career!.jobOffers[0]); continue; }
    w.clubs[w.userClubId!].boardConfidence = Math.max(60, w.clubs[w.userClubId!].boardConfidence);
    if (missingPlayers(w)) completeSquad(w);
    advance(w);
  }
};
const compOf = (f: World['fixtures'][number]) => f.comp ?? 'liga';
/** Partidos de un club de la partida que caen el mismo día */
const clashes = (w: World) => {
  const days = new Map<string, number>();
  for (const f of w.fixtures) for (const id of [f.homeId, f.awayId]) if (w.clubs[id]) days.set(`${id} ${f.date}`, (days.get(`${id} ${f.date}`) ?? 0) + 1);
  return [...days].filter(([, n]) => n > 1).map(([k]) => k);
};
const USER: Record<OtherCountry, string> = { ita: 'x-ven', tur: 'x-gal', gre: 'x-aek', fra: 'x-sig', ger: 'x-bon' };
const SIZE: Record<OtherCountry, [clubs: number, rounds: number, start: string]> = {
  ita: [16, 30, '2026-09-26'], tur: [16, 30, '2026-09-26'], gre: [14, 26, '2026-10-03'], fra: [16, 30, '2026-09-26'], ger: [18, 34, '2026-09-19'],
};

describe('bases reales de los cinco países', () => {
  it('clubes y plantillas válidas, con nacionales de sobra para el cupo y sin jugadores repetidos', () => {
    const everyone = new Set<string>();
    for (const c of OTHER_COUNTRIES) {
      const db = countryDatabase(c), league = LEAGUES[c], top = db.clubs.filter(x => x.league === c);
      expect(validateDatabase(db), c).toEqual([]);
      expect(top, c).toHaveLength(SIZE[c][0]);
      expect(db.clubs.length - top.length, c).toBeGreaterThanOrEqual(6);
      for (const k of top) {
        const list = db.players.filter(p => p.clubId === k.id);
        expect(list.length, k.name).toBeGreaterThanOrEqual(10);
        expect(list.length, k.name).toBeLessThanOrEqual(15);
        expect(list.filter(p => p.homegrown).length, k.name).toBeGreaterThanOrEqual(2);
        for (const p of list) expect(p.homegrown, `${p.name}, ${p.country}`).toBe((p.formedIn ?? p.country) === COUNTRIES[c].name);
      }
      // Alguno trae menos nacionales de los que pide el cupo (entre semana juegan en Europa con otros), pero son los menos
      const short = top.filter(k => db.players.filter(p => p.clubId === k.id && p.homegrown).length < league.minHomegrown);
      expect(short.length, c).toBeLessThanOrEqual(top.length / 4);
      for (const p of db.players) { expect(everyone.has(nameKey(p.name)), p.name).toBe(false); everyone.add(nameKey(p.name)); }
    }
    // Tampoco están en la Liga Endesa ni en la Primera FEB
    for (const p of realDatabase().players) expect(everyone.has(nameKey(p.name)), p.name).toBe(false);
    for (const [name, club] of [['Kendrick Nunn', 'x-pao'], ['Justus Hollatz', 'x-bay'], ['Nadir Hifi', 'x-par'], ['Toto Forray', 'x-tre'], ['Shavon Shields', 'x-fen']]) {
      const db = OTHER_COUNTRIES.map(countryDatabase).find(d => d.clubs.some(c => c.id === club))!;
      expect(db.players.find(p => p.name === name)?.clubId, name).toBe(club);
    }
  });

  it('con los nombres cambiados no queda ningún jugador ni club real, y cada uno lleva un nombre de su país', () => {
    const real = countryDatabase('gre'), db = loadDatabase('gre-2026-27-anonima', '/tmp/no-existe');
    expect(db.real).toBe(false);
    const names = new Set(real.players.map(p => p.name)), clubs = new Set(real.clubs.map(c => c.name));
    expect(db.players.some(p => names.has(p.name))).toBe(false);
    expect(db.clubs.some(c => clubs.has(c.name))).toBe(false);
    expect(new Set(db.clubs.map(c => c.name)).size).toBe(db.clubs.length);
    expect(db.players.map(p => [p.age, p.position, p.homegrown])).toEqual(real.players.map(p => [p.age, p.position, p.homegrown]));
    const w = createWorld(4, 'T', 'anon', db);
    expect(w.database.real).toBe(false);
    // En Europa juegan los mismos clubes, pero solo están los que participan
    expect(Object.keys(w.foreign.clubs).length).toBeLessThan(100);
  });
});

describe('una partida en cada país', { timeout: 120_000 }, () => {
  for (const c of OTHER_COUNTRIES) {
    it(`${COUNTRIES[c].name}: su liga entera, los demás clubes de Europa como rivales y las copas de allí`, () => {
      const w = game(c, USER[c]), league = LEAGUES[c], [n, rounds, start] = SIZE[c], home = COUNTRIES[c].name;
      expect(countryOfGame(w).id).toBe(c);
      const ids = leagueIds(w, c);
      expect(ids).toHaveLength(n);
      expect(Object.keys(w.clubs)).toHaveLength(n);
      // La Liga Endesa entera está fuera, con sus jugadores de verdad, y los del país no están dos veces
      expect(abroadRoster(w, 'rma').length).toBeGreaterThanOrEqual(10);
      expect(abroadRoster(w, 'uni').length).toBeGreaterThanOrEqual(10);
      expect(Object.values(w.foreign.clubs).some(x => x.country === home && !x.bare)).toBe(false);
      for (const x of Object.values(w.foreign.clubs)) if (x.bare) expect(abroadRoster(w, x.id)).toHaveLength(0);
      const names = Object.values(w.players).map(p => p.name);
      expect(new Set(names).size).toBe(names.length);

      // Calendario
      const liga = w.fixtures.filter(f => compOf(f) === 'liga'), dates = liga.map(f => f.date).sort();
      expect(liga).toHaveLength((n * (n - 1)));
      expect(new Set(liga.map(f => f.round)).size).toBe(rounds);
      expect(dates[0]).toBe(start);
      expect(dates.at(-1)! < '2027-05-20').toBe(true);
      expect(clashes(w)).toEqual([]);

      // Cupos: en cada convocatoria, los nacionales que pide la liga (si el club los tiene)
      for (const id of ids) {
        const squad = matchTeam(w, id, true).players.map(p => w.players[p.id]), locals = roster(w, id).filter(p => p.homegrown).length;
        expect(squad.filter(p => p.homegrown).length, id).toBeGreaterThanOrEqual(Math.min(league.minHomegrown, locals));
        expect(squad.filter(p => licenseOf(p) === 'EXT').length, id).toBeLessThanOrEqual(league.maxNonEu);
        // La cantera es del país
        const kids = youthSquad(w, id);
        expect(kids.length, id).toBeGreaterThan(0);
        expect(kids.every(p => p.homegrown && p.country === home), id).toBe(true);
      }
      const free = freeAgents(w), locals = free.filter(p => p.homegrown).length / free.length;
      expect(locals).toBeGreaterThan(0.3);
      expect(locals).toBeLessThan(0.65);

      // Copas: la supercopa de verdad en 2026 y los clubes del país que juegan en Europa
      const superDef = COUNTRIES[c].superCup, sup = w.comps.find(x => x.id === 'super');
      expect(sup?.series.map(s => [s.a, s.b]) ?? []).toEqual(superDef.kind ? superDef.real : []);
      expect(compIds(w).includes('super')).toBe(!!superDef.kind);
      for (const id of ['EL', 'EC', 'BCL'] as const) {
        const groups = w.comps.find(x => x.id === id)!.groups.map(g => g.clubIds);
        expect(groups, id).toEqual(EUROPE_2026[id].map(g => g.clubs));
        for (const x of groups.flat()) expect(!!w.clubs[x] === ((x.startsWith('x-') ? worldClub(x)!.country : 'España') === home), x).toBe(true);
      }
      expect(compInfo(w, 'copa').name).toBe(COUNTRIES[c].cup.name);
      expect(w.comps.some(x => x.id === 'copa')).toBe(COUNTRIES[c].cup.kind === 'pokal');
      expect(w.comps.some(x => x.id === 'cfeb')).toBe(false);
    });
  }

  it('lo que solo existe en España no aparece: Primera FEB, nacionalizaciones ni palabras de la Liga Endesa', () => {
    const w = game('ita', 'x-tre');
    const s = stateView(w);
    expect(s.country).toMatchObject({ id: 'ita', license: 'Italiano', reserve: 'Liga U22', junior: 'Campeonato de Italia Júnior', pool: null });
    expect(s.leagues.map(l => l.id)).toEqual(['ita']);
    expect(s.abroadLeagues.map(l => l.id).sort()).toEqual(['acb', 'fra', 'ger', 'gre', 'tur']);
    expect(leagueView(w, 'ita').rules).toMatchObject({ playoffs: [1, 8], playIn: false, down: 2, below: 'Serie A2' });
    const ext = roster(w, 'x-tre').find(p => licenseOf(p) === 'EXT')!;
    expect(() => startNaturalization(w, ext.id, 'residencia')).toThrow(/no libera/);
    for (const n of w.news) expect(`${n.title} ${n.body}`).not.toMatch(/Endesa|Primera FEB|Segunda FEB|Copa del Rey|Liga U\b/);
    const all = JSON.stringify(search(w, 'cla'));
    expect(all).toContain('Clasificación de la Serie A');
    expect(all).not.toMatch(/Primera FEB/);
    // Un club de la Serie A2 es solo un nombre; uno de otra liga tiene ficha completa
    const low = poolClubs(w, 'ita2')[0];
    expect(clubPage(w, low.id)).toMatchObject({ bare: true, players: [], foreign: true });
    expect(clubPage(w, low.id)!.place).toContain('Serie A2');
    expect(clubPage(w, 'uni')).toMatchObject({ bare: false, name: 'Unicaja', place: 'Málaga, España' });
  });

  it('el mercado y los ojeadores miran cada liga europea por separado', () => {
    const w = game('fra', 'x-cho');
    const acb = Object.values(w.players).filter(p => inWhere(w, p, 'acb'));
    expect(acb.length).toBeGreaterThan(180);
    expect(acb.every(p => w.foreign.clubs[p.abroad!.clubId].top === 'acb')).toBe(true);
    expect(transferListView(w, undefined, 'fra').every(r => r.league === 'fra')).toBe(true);
    const pool = searchPool(w, normalizeCriteria({ where: 'tur', license: 'jfl', maxAge: 40 }));
    // Formados en Francia que juegan en la liga turca
    for (const p of pool) { expect(p.homegrown, p.name).toBe(true); expect(w.foreign.clubs[p.abroad!.clubId].country).toBe('Turquía'); }
  });
});

describe('partidas empezadas antes de estas ligas', { timeout: 120_000 }, () => {
  it('en verano entran los clubes que faltaban, con los años que hayan pasado y sin repetir a nadie', () => {
    const w = createWorld(8, 'T', 'vieja', realDatabase());
    chooseClub(w, 'uni');
    w.liveMode = 'off';
    // Como quedaba una partida de la versión anterior: sin los cuarenta clubes nuevos y sin saber la liga de los demás
    const known = new Set(FOREIGN_CLUBS.map(c => c.id)), fresh = Object.values(w.foreign.clubs).filter(c => c.top && !known.has(c.id)).map(c => c.id);
    expect(fresh).toHaveLength(40);
    for (const p of Object.values(w.players)) if (p.abroad && fresh.includes(p.abroad.clubId)) delete w.players[p.id];
    rosterChanged();
    for (const id of fresh) delete w.foreign.clubs[id];
    for (const c of Object.values(w.foreign.clubs)) { delete c.top; delete c.size; }
    w.schema = 18;
    w.talent = census(w);
    const target = w.talent.reduce((a, b) => a + b, 0);
    migrate(w);
    expect(w.foreign.clubs['x-mil'].top).toBe('ita');
    expect(stateView(w).abroadLeagues.map(l => l.id).sort()).toEqual(['fra', 'ger', 'gre', 'ita', 'tur']);
    play(w, x => x.season === 2027);
    for (const id of fresh) {
      expect(w.foreign.clubs[id], id).toBeTruthy();
      expect(abroadRoster(w, id).length, id).toBeGreaterThanOrEqual(12);
    }
    const names = Object.values(w.players).map(p => p.name);
    expect(new Set(names).size).toBe(names.length);
    const real = countryDatabase('ita').players.find(p => p.clubId === 'x-trv' && p.age < 30)!, now = Object.values(w.players).find(p => p.name === real.name);
    if (now) expect(now.age).toBe(real.age + 1);
    expect(w.talent!.reduce((a, b) => a + b, 0)).toBeGreaterThan(target + 300);
    expect(w.news.some(n => n.title === 'Más ligas en el mapa')).toBe(true);
    // Solo una vez
    completeWorld(w);
    expect(w.news.filter(n => n.title === 'Más ligas en el mapa')).toHaveLength(1);
  });
});

describe('calendario con Europa', () => {
  it('el partido de liga se busca un día en el que puedan los dos, y la Final Four está reservada', () => {
    const w = game('gre', 'x-aek');
    const [a, b] = ['x-oly', 'x-per'];
    w.fixtures = [];
    w.comps = w.comps.filter(c => c.id === 'EL');
    const el = w.comps[0];
    el.groups = [];
    el.stage = 'Cuartos de final';
    el.series = [{ id: 's1', round: 'Cuartos de final', a, b: 'rma', bestOf: 5, winsA: 0, winsB: 0 } as World['comps'][number]['series'][number]];
    el.koDates = ['2027-04-27', '2027-04-29', '2027-05-04', '2027-05-06', '2027-05-11'];
    w.date = '2027-04-24';
    const busy = busyDays(w, a), f4 = finalFourDay(2026, 'EL');
    expect(new Date(f4 + 'T12:00:00Z').getUTCDay()).toBe(5);
    expect(['2027-04-27', '2027-05-11', f4].every(d => busy.has(d))).toBe(true);
    expect(busyDays(w, b).size).toBe(0);
    // Martes y jueves de Euroliga: la liga, el sábado; quien no juega en Europa, cuando toque
    expect(freeDay(w, '2027-04-27', [a, b])).toBe('2027-05-01');
    expect(freeDay(w, '2027-04-27', [b, 'x-kol'])).toBe('2027-04-27');
    // Eliminado de Europa, vuelve a tener libre la semana
    el.eliminated[a] = 'Cuartos de final';
    expect(freeDay(w, '2027-04-27', [a, b])).toBe('2027-04-27');
  });
});

describe('una temporada entera fuera de España', { timeout: 240_000 }, () => {
  it('Alemania: copa por eliminatorias, play-in, playoffs, dos descensos y otra temporada', () => {
    const w = game('ger', 'x-fra', 21);
    let clash: string[] = [];
    play(w, x => { clash = [...clash, ...clashes(x)]; return x.phase === 'offseason'; });
    expect(clash).toEqual([]);
    // La copa: previa entre los cuatro peores, octavos, cuartos y Final Four
    const cup = w.comps.find(c => c.id === 'copa')!, cupGames = w.fixtures.filter(f => f.comp === 'copa');
    expect(cup.champion && w.clubs[cup.champion]).toBeTruthy();
    expect(cupGames).toHaveLength(2 + 8 + 4 + 2 + 1);
    expect(cupGames.filter(f => f.neutral)).toHaveLength(3);
    expect(w.titles.find(t => t.comp === 'copa')).toMatchObject({ clubId: cup.champion, country: 'ger' });
    // Play-in del 7.º al 10.º: tres partidos, y de ahí el séptimo y el octavo
    const order = standings(w, 'ger').map(r => r.clubId), pi = w.series.filter(s => s.stage === 'PI'), qf = w.series.filter(s => s.stage === 'QF');
    expect(pi).toHaveLength(3);
    expect(new Set(pi.flatMap(s => [s.highSeed, s.lowSeed]))).toEqual(new Set(order.slice(6, 10)));
    expect(qf.map(s => s.highSeed)).toEqual([order[0], order[3], order[1], order[2]]);
    expect(qf[2].lowSeed).toBe(pi[0].winner);
    expect(qf[0].lowSeed).toBe(pi[2].winner);
    expect(qf.every(s => s.bestOf === 5 && Math.max(s.winsHigh, s.winsLow) === 3)).toBe(true);
    const champ = playoffWinner(w, 'ger')!;
    expect(w.champions.at(-1)).toMatchObject({ clubId: champ, league: 'ger' });
    expect(zoneOf('ger', 6, 18)).toBe('playoff');
    expect(zoneOf('ger', 7, 18)).toBe('playin');
    expect(zoneOf('ger', 17, 18)).toBe('descenso');
    expect(zoneOf('fra', 15, 16)).toBe('playout');
    // Europa ha terminado antes de cerrar la temporada
    for (const id of ['EL', 'EC', 'BCL']) expect(w.comps.find(c => c.id === id)!.champion, id).toBeTruthy();

    // Verano: bajan los dos últimos y suben dos de la ProA, con plantilla y sin repetir club
    const down = order.slice(-2), before = new Set(leagueIds(w, 'ger'));
    play(w, x => x.season === 2027);
    const now = leagueIds(w, 'ger'), up = now.filter(id => !before.has(id));
    expect(now).toHaveLength(18);
    expect(up).toHaveLength(2);
    for (const id of down) { expect(w.clubs[id], id).toBeUndefined(); expect(w.foreign.clubs[id]).toMatchObject({ league: 'ger2' as PoolId, bare: true }); }
    for (const id of up) {
      expect(w.foreign.clubs[id], id).toBeUndefined();
      expect(roster(w, id).length, id).toBeGreaterThanOrEqual(10);
    }
    expect(w.promotions?.[0].down.map(x => x.clubId).sort()).toEqual([...down].sort());
    expect(w.news.some(n => n.title === 'Ascensos y descensos' && /ProA/.test(n.body))).toBe(true);
    // Los europeos salen de la clasificación: los mismos puestos, sin contar a los que han bajado
    for (const id of ['EL', 'EC', 'BCL'] as const) {
      const real = EUROPE_2026[id].flatMap(g => g.clubs).filter(x => worldClub(x)?.country === 'Alemania').length;
      const mine = w.comps.find(c => c.id === id)!.groups.flatMap(g => g.clubIds).filter(x => w.clubs[x]);
      expect(mine.length, id).toBeGreaterThanOrEqual(real);
      expect(mine.every(x => leagueIds(w, 'ger').includes(x))).toBe(true);
    }
    // Los clubes de la máquina tienen los alemanes que pide el cupo
    for (const id of now) if (id !== w.userClubId) expect(roster(w, id).filter(p => p.homegrown).length, id).toBeGreaterThanOrEqual(LEAGUES.ger.minHomegrown);
    expect(clashes(w)).toEqual([]);
  });

  it('Grecia: si la liga acaba antes, la temporada espera a la Final Four de la Euroliga', () => {
    const w = game('gre', 'x-per', 11);
    play(w, x => x.phase === 'offseason');
    expect(w.comps.find(c => c.id === 'EL')!.champion).toBeTruthy();
    expect(w.fixtures.some(f => !f.result)).toBe(false);
    // El último baja; los dos grandes quedan arriba
    const order = standings(w, 'gre').map(r => r.clubId);
    expect(order.slice(0, 4)).toEqual(expect.arrayContaining(['x-oly', 'x-pao']));
    const level = (id: string) => roster(w, id).map(p => overall(p)).sort((a, b) => b - a).slice(0, 10).reduce((s, x) => s + x, 0) / 10;
    expect(level('x-oly')).toBeGreaterThan(level('x-vik') + 8);
    play(w, x => x.season === 2027);
    expect(leagueIds(w, 'gre')).toHaveLength(14);
    expect(w.clubs[order.at(-1)!]).toBeUndefined();
  });
});
