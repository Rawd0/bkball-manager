// La Euroliga de 24 equipos (desde 2027-28): quién la juega, conferencias, jornadas, play-in de seis y avisos.
import { describe, expect, it } from 'vitest';
import { anonymizeDatabase, fictionalDatabase } from '../src/data/fictional.js';
import { bigEuroleague, EL_2027 } from '../src/data/europe.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { finalFourDay } from '../src/game/calendar.js';
import { clubInfo, clubLevel, copaThursday, groupTable } from '../src/game/competitions.js';
import { addDays, weekday } from '../src/game/dates.js';
import { euroComp, projection } from '../src/game/economy.js';
import { closeEurope, conferencesOf, elDates, elRounds, euroOfPlan, planEurope, settleEurope } from '../src/game/euroleague.js';
import { advance, chooseClub } from '../src/game/game.js';
import { leagueIds } from '../src/game/leagues.js';
import { completeSquad, missingPlayers } from '../src/game/market.js';
import type { Competition, EuropePlan, World } from '../src/game/model.js';
import { foreignLevel } from '../src/game/otherLeagues.js';
import { createWorld, squadLevel } from '../src/game/world.js';
import { careerView } from '../src/server/careerView.js';
import { otherLeaguesView } from '../src/server/otherLeaguesView.js';
import { clubPageView, competitionsView, competitionView } from '../src/server/views.js';

const start = (club: string, seed: number, db = realDatabase()) => {
  const w = createWorld(seed, 'T', `el-${club}-${seed}`, db);
  chooseClub(w, club);
  w.liveMode = 'off';
  return w;
};
const go = (w: World, stop: (w: World) => boolean) => {
  for (let g = 0; !stop(w) && g < 1500; g++) {
    if (w.phase === 'chooseClub') { chooseClub(w, w.career!.jobOffers[0]); continue; }
    const c = w.clubs[w.userClubId!];
    c.boardConfidence = Math.max(60, c.boardConfidence);
    if (missingPlayers(w)) completeSquad(w);
    advance(w);
  }
  expect(stop(w)).toBe(true);
};
const comp = (w: World, id: string): Competition => w.comps.find(c => c.id === id)!;
const all = (p: EuropePlan) => [...p.EL, ...p.EC, ...p.BCL];
const news = (w: World, title: string) => w.news.find(n => n.title === title);

/** Europa de 2026-27 resuelta a mano, sin jugarla: `table`, la fase regular de la Euroliga; `ec`, los cuatro mejores de la Eurocup */
const played = (w: World, table: string[], ec: string[], bcl: string) => {
  comp(w, 'EL').table = table;
  Object.assign(comp(w, 'EC'), { champion: ec[0], runnerUp: ec[1], eliminated: { [ec[2]]: 'Semifinales', [ec[3]]: 'Semifinales' } });
  Object.assign(comp(w, 'BCL'), { champion: bcl, runnerUp: 'x-gal' });
  // El pabellón no decide: todos llegan al mínimo
  for (const id of [...ec, bcl]) (w.clubs[id] ?? w.foreign.clubs[id]).arenaCapacity = 12_000;
};
/** Los veinte de 2026-27, con Besiktas (el único sin plaza fija) en el puesto que se diga */
const withBesiktas = (w: World, place: number) => { const l = comp(w, 'EL').groups[0].clubIds.filter(id => id !== 'x-bjk'); l.splice(place - 1, 0, 'x-bjk'); return l; };

describe('Euroliga de 24 equipos: plazas', () => {
  it('dieciocho franquicias, tres licencias, los finalistas de la Eurocup y un invitado', () => {
    const w = start('uni', 1);
    played(w, withBesiktas(w, 8), ['bur', 'x-lms', 'x-tor', 'x-ros'], 'x-aek');
    const p = planEurope(w, 2027), ways = (k: string) => p.EL.filter(id => p.ways[id] === k);
    expect([p.EL.length, p.EC.length, p.BCL.length]).toEqual([24, 32, 32]);
    expect(new Set(all(p)).size).toBe(88);
    expect(ways('franquicia').sort()).toEqual([...EL_2027.franchises].sort());
    expect(ways('licencia').sort()).toEqual(['x-czv', 'x-ptz', 'x-vir']);
    expect(ways('eurocup')).toEqual(['bur', 'x-lms']);
    // Besiktas acabó entre los doce primeros: repite
    expect(ways('invitacion')).toEqual(['x-bjk']);
    expect(p.licences).toEqual({ clubs: ['x-ptz', 'x-czv', 'x-vir'], until: 2029 });
    // Cada país conserva sus plazas en las otras dos: tres y cuatro españoles, sin los que están en la Euroliga
    const esp = (l: string[]) => l.filter(id => w.clubs[id]);
    expect([esp(p.EC).length, esp(p.BCL).length]).toEqual([3, 4]);
    expect(esp(p.EC)).not.toContain('bur');
  });

  it('un invitado que acaba del 13.º para abajo deja su sitio a un semifinalista de la Eurocup, y quien no tiene pabellón ni exención no entra', () => {
    const w = start('uni', 1);
    played(w, withBesiktas(w, 13), ['bur', 'x-lms', 'x-tor', 'x-ros'], 'x-aek');
    Object.assign(w.clubs.bur, { arenaCapacity: 9_000, prestige: 0 });
    const p = planEurope(w, 2027);
    expect(p.ways['x-lms']).toBe('eurocup');
    expect(p.EL).not.toContain('bur');
    expect(p.EL.filter(id => p.ways[id] === 'invitacion')).toEqual(['x-tor', 'x-ros']);
    expect(p.EL).not.toContain('x-bjk');
    // Los que se quedan fuera juegan otra competición si su puesto en la liga lo permite
    expect(p.EL).toHaveLength(24);
  });

  it('un club con franquicia que baja de división pierde el sitio, y en agosto lo ocupa otro', () => {
    const w = start('uni', 1);
    played(w, withBesiktas(w, 8), ['bur', 'x-lms', 'x-tor', 'x-ros'], 'x-aek');
    const p = planEurope(w, 2027, new Set(['bkn']));
    expect(all(p)).not.toContain('bkn');
    expect(p.EL).toHaveLength(24);
    expect(p.franchises).toContain('bkn');
    // Repartidas las plazas, baja uno que no se esperaba: el mejor de la Eurocup sube a la Euroliga, y a la Eurocup llega uno de los que faltaban
    w.season = 2027;
    w.europe = planEurope(w, 2027);
    w.clubs.val.league = 'feb';
    const next = settleEurope(w);
    expect(all(next)).not.toContain('val');
    expect([next.EL.length, next.EC.length, next.BCL.length]).toEqual([24, 32, 32]);
    expect(new Set(all(next)).size).toBe(88);
    expect(w.euroleagueLicenses.sort()).toEqual(['bar', 'bkn', 'rma']);
  });

  it('las licencias se reparten cada tres años entre los mejores sin franquicia', () => {
    const w = start('uni', 1), old = withBesiktas(w, 8);
    played(w, old, ['bur', 'x-lms', 'x-tor', 'x-ros'], 'x-aek');
    w.europe = planEurope(w, 2029);
    expect(w.europe.licences.until).toBe(2029);
    const free = ['x-ptz', 'x-czv', 'x-vir', 'bur', 'x-lms', 'x-bjk'], table = [...old.filter(id => !free.includes(id)).slice(0, 4), 'bur', 'x-ptz', 'x-lms', 'x-bjk', 'x-vir', 'x-czv'];
    comp(w, 'EL').table = table;
    const p = planEurope(w, 2030);
    expect(p.licences).toEqual({ clubs: ['bur', 'x-ptz', 'x-lms'], until: 2032 });
    expect(['bur', 'x-ptz', 'x-lms'].map(id => p.ways[id])).toEqual(['licencia', 'licencia', 'licencia']);
    expect(p.ways['x-bjk']).toBe('invitacion');
  });

  it('en las bases inventadas las franquicias del país son para los que ya jugaban la Euroliga', () => {
    for (const db of [fictionalDatabase(3), anonymizeDatabase(realDatabase())]) {
      const w = createWorld(2, 'T', 'f', db), club = Object.keys(w.clubs)[0];
      chooseClub(w, club);
      const p = planEurope(w, 2027), mine = p.EL.filter(id => w.clubs[id]);
      expect([p.EL.length, p.EC.length, p.BCL.length], db.id).toEqual([24, 32, 32]);
      expect(new Set(all(p)).size, db.id).toBe(88);
      expect(mine.filter(id => p.ways[id] === 'franquicia').sort(), db.id).toEqual([...w.euroleagueLicenses].sort());
    }
  });

  it('el buzón dice al club qué le toca y por qué, y quien estrena la Euroliga invierte', () => {
    const summer = (arena: number, prestige: number, place: number) => {
      const w = start('bur', 1);
      played(w, withBesiktas(w, 8), ['bur', 'x-lms', 'x-tor', 'x-ros'], 'x-aek');
      Object.assign(w.clubs.bur, { arenaCapacity: arena, prestige });
      const l = leagueIds(w, 'acb').filter(id => id !== 'bur');
      l.splice(place - 1, 0, 'bur');
      w.lastTable = l;
      w.news = [];
      closeEurope(w, new Set(l.slice(-2)));
      return w;
    };
    const yes = summer(12_000, 50, 6);
    expect(news(yes, 'Jugaremos la Euroliga')!.body).toContain('Llegar a la final de la Eurocup nos da una plaza en la Euroliga 2027-28');
    expect(yes.clubs.bur.investment).toBe(1.2);
    expect(yes.foreign.clubs['x-pao2'].size!).toBeGreaterThan(start('bur', 1).foreign.clubs['x-pao2'].size!);
    const no = summer(9_000, 0, 6);
    expect(no.clubs.bur.investment).toBeUndefined();
    expect(news(no, 'Jugaremos la Eurocup')!.body).toMatch(/El puesto 6 en la liga nos da plaza en la Eurocup 2027-28\. .*el pabellón \(9000 asientos\) no llega a los 10\.000/);
    expect(news(summer(9_000, 0, 14), 'Sin Europa el curso que viene')!.body).toContain('El puesto 14 en la liga no da plaza');
    expect(news(summer(12_000, 50, 18), 'Sin Europa el curso que viene')!.body).toContain('Con el descenso');
  });

  it('una base que empieza en 2027 o después arranca ya con 24', () => {
    const w = start('uni', 1, { ...realDatabase(), season: 2028 }), el = comp(w, 'EL');
    expect([el.groups[0].clubIds.length, el.conferences!.map(c => c.clubIds.length)]).toEqual([24, [12, 12]]);
    expect(w.fixtures.filter(f => f.comp === 'EL')).toHaveLength(408);
  });

  it('el nivel de un club propio y el de uno de fuera se miden igual', () => {
    const w = start('val', 1), gap = (l: number[]) => l.reduce((s, x) => s + x, 0) / l.length;
    const own = gap(leagueIds(w, 'acb').map(id => squadLevel(w, id) - clubLevel(w, id))), away = gap(Object.values(w.foreign.clubs).filter(c => c.top).map(c => foreignLevel(w, c) - clubLevel(w, c.id)));
    expect(Math.abs(own - away)).toBeLessThan(2.5);
  });
});

describe('Euroliga de 24 equipos: conferencias y calendario', () => {
  it('Oeste y Este por geografía, sin separar a los vecinos', () => {
    const w = start('uni', 1);
    played(w, withBesiktas(w, 8), ['bur', 'x-lms', 'x-tor', 'x-ros'], 'x-aek');
    const [west, east] = conferencesOf(w, planEurope(w, 2027).EL);
    expect([west.name, west.clubIds.length, east.name, east.clubIds.length]).toEqual(['Oeste', 12, 'Este', 12]);
    for (const id of ['rma', 'bar', 'bkn', 'val', 'bur', 'x-asv', 'x-par', 'x-lms', 'x-bay', 'x-mil']) expect(west.clubIds, id).toContain(id);
    for (const id of ['x-efs', 'x-fen', 'x-bjk', 'x-mta', 'x-hta', 'x-dub', 'x-zal', 'x-oly', 'x-pao']) expect(east.clubIds, id).toContain(id);
    // Con once clubes al oeste de Belgrado y once al este, el corte caería entre los dos de la ciudad
    const cut = conferencesOf(w, ['rma', 'bar', 'bkn', 'val', ...['asv', 'par', 'lms', 'bay', 'mil', 'vir', 'mrm', 'ptz', 'czv', 'oly', 'pao', 'pao2', 'zal', 'efs', 'fen', 'bjk', 'mta', 'hta', 'hmj', 'dub'].map(x => `x-${x}`)]);
    expect(cut.map(g => [g.clubIds.length, g.clubIds.filter(id => id === 'x-ptz' || id === 'x-czv').length])).toEqual([[12, 0], [12, 2]]);
  });

  it('34 jornadas: doble vuelta en la conferencia y un partido con cada uno de la otra, la mitad en casa', () => {
    const w = start('uni', 1);
    played(w, withBesiktas(w, 8), ['bur', 'x-lms', 'x-tor', 'x-ros'], 'x-aek');
    const conf = conferencesOf(w, planEurope(w, 2027).EL), rounds = elRounds(w, conf), side = (id: string) => conf.findIndex(g => g.clubIds.includes(id));
    expect(rounds).toHaveLength(34);
    for (const r of rounds) expect(new Set(r.flat()).size).toBe(24);
    const games = rounds.flat();
    for (const id of conf.flatMap(g => g.clubIds)) {
      const own = games.filter(g => g.includes(id));
      expect([own.length, own.filter(g => g[0] === id).length], id).toEqual([34, 17]);
      const cross = own.filter(([h, a]) => side(h) !== side(a));
      expect([cross.length, cross.filter(g => g[0] === id).length, new Set(cross.flat()).size], id).toEqual([12, 6, 13]);
      const inside = own.filter(([h, a]) => side(h) === side(a) && h === id).map(g => g[1]);
      expect(new Set(inside).size, id).toBe(11);
    }
    // Las de la otra conferencia van repartidas, con partidos en los dos lados
    const at = rounds.map((r, i) => (side(r[0][0]) !== side(r[0][1]) ? i : -1)).filter(i => i >= 0);
    expect(at).toHaveLength(12);
    expect(at.every((x, i) => !i || x - at[i - 1] >= 2)).toBe(true);
    for (const i of at) expect(rounds[i].filter(([h]) => side(h) === 0)).toHaveLength(6);
  });

  it('las fechas de cada año: jueves y algún martes, de finales de septiembre a principios de abril', () => {
    for (let y = 2027; y < 2040; y++) {
      const d = elDates(y), mon = (x: string) => addDays(x, -((weekday(x) + 6) % 7));
      expect(new Set(d).size, String(y)).toBe(34);
      expect([...d].sort()).toEqual(d);
      expect(d.every(x => [2, 4].includes(weekday(x)))).toBe(true);
      expect(d[0] >= `${y}-09-22` && d[0] <= `${y}-09-28` && d.at(-1)! >= `${y + 1}-04-01` && d.at(-1)! <= `${y + 1}-04-07`, d.join(' ')).toBe(true);
      expect(d.filter(x => weekday(x) === 2).length).toBeLessThanOrEqual(9);
      expect(d.some(x => mon(x) === mon(copaThursday(y)))).toBe(false);
      // Las dos Final Four, en fines de semana distintos
      expect(finalFourDay(y, 'EL') > addDays(finalFourDay(y, 'BCL'), 5)).toBe(true);
    }
    expect(bigEuroleague(2026)).toBe(false);
    // Las fechas oficiales del primer año: empieza el 23 de septiembre y la Final Four es el 19 y el 21 de mayo
    expect([elDates(2027)[0], finalFourDay(2027, 'EL'), finalFourDay(2026, 'EL')]).toEqual(['2027-09-23', '2028-05-19', '2027-05-28']);
  });
});

describe('Euroliga de 24 equipos: jugada', { timeout: 300_000 }, () => {
  const w = start('bar', 5);

  it('en junio se sabe quién juega en Europa y el buzón lo cuenta', () => {
    go(w, x => x.phase === 'offseason');
    const p = w.europe!, v = competitionsView(w).next!;
    expect(p.season).toBe(2027);
    expect([p.EL.length, new Set(all(p)).size]).toEqual([24, 88]);
    const [ch, ru] = [comp(w, 'EC').champion!, comp(w, 'EC').runnerUp!];
    for (const id of [ch, ru]) if (p.EL.includes(id) && p.ways[id] !== 'franquicia' && p.ways[id] !== 'licencia') expect(p.ways[id]).toBe('eurocup');
    const n = news(w, 'La Euroliga pasa a 24 equipos')!;
    expect(n.body).toContain('34 jornadas');
    expect(n.body).toContain('PAOK Thessaloniki, Maxima Roma');
    expect(n.links!.map(l => l.to)).toContain('competiciones');
    expect(v).toMatchObject({ season: 2027, mine: 'EL' });
    expect(v.EL.groups.map(g => [g.way, g.clubs.length]).slice(0, 2)).toEqual([['franquicia', 18], ['licencia', 3]]);
    expect(v.EL.until).toBe(2029);
    expect(v.EC[0].country).toBe('España');
    expect([v.EC, v.BCL].map(l => l.flatMap(g => g.clubs).length)).toEqual([32, 32]);
    // También en la ficha de cada club, en los banquillos libres y en las demás ligas
    expect(clubPageView(w, 'x-oly')!.nextEurope).toEqual({ season: 2027, comp: 'EL' });
    expect(careerView(w).openings.every(o => o.europeKnown && o.europe === euroOfPlan(p, o.id))).toBe(true);
    const gre = otherLeaguesView(w);
    expect(gre.europeSeason).toBe(2027);
    expect(gre.leagues.find(l => l.id === 'gre')!.clubs.find(c => c.id === 'x-pao2')!.comp).toBe('EL');
    // Cada noticia una sola vez, aunque se vuelva a pedir
    const count = w.news.length;
    closeEurope(w);
    expect(w.news).toHaveLength(count);
  });

  it('en agosto, dos conferencias y 34 jornadas; una partida que ya estaba en verano también llega', () => {
    // Como una partida de la 0.33 que se quedó en junio: sin reparto
    const plan = w.europe!;
    delete w.europe;
    w.news = w.news.filter(n => n.title !== 'La Euroliga pasa a 24 equipos');
    advance(w);
    expect([w.season, w.phase]).toEqual([2027, 'preseason']);
    expect(news(w, 'La Euroliga pasa a 24 equipos')).toBeTruthy();
    expect(w.europe!.EL.filter(id => plan.EL.includes(id)).length).toBeGreaterThanOrEqual(22);
    const el = comp(w, 'EL'), f = w.fixtures.filter(x => x.comp === 'EL');
    expect([el.groups[0].clubIds.length, el.conferences!.length, f.length, new Set(f.map(x => x.round)).size]).toEqual([24, 2, 408, 34]);
    expect(comp(w, 'EC').groups.map(g => g.clubIds.length)).toEqual([8, 8, 8, 8]);
    expect(comp(w, 'BCL').groups.map(g => g.clubIds.length)).toEqual(Array(8).fill(4));
    const days = new Map<string, Set<string>>();
    for (const x of w.fixtures) for (const id of [x.homeId, x.awayId]) {
      expect(clubInfo(w, id).name).not.toBe(id.toUpperCase());
      const s = days.get(id) ?? days.set(id, new Set()).get(id)!;
      expect(s.has(x.date), `${id} dos veces el ${x.date}`).toBe(false);
      s.add(x.date);
    }
    expect(competitionsView(w).next).toBeNull();
    const v = competitionView(w, 'EL')!;
    expect(v.conferences!.map(c => c.name)).toEqual(['Oeste', 'Este']);
    expect(v.entry!.groups.reduce((s, g) => s + g.clubs.length, 0)).toBe(24);
    expect(news(w, 'Esta temporada jugamos la Euroliga')!.body).toContain('conferencia Oeste');
    // Las cuentas del año: 17 partidos en casa y otros tantos viajes
    expect(euroComp(w, 'bar')).toBe('EL');
    const withEl = projection(w, w.clubs.bar).fixed;
    w.season = 2026; const p = w.europe!; w.europe = { ...p, season: 2026 };
    const before = projection(w, w.clubs.bar).fixed;
    w.season = 2027; w.europe = p;
    expect(before - withEl).toBeGreaterThan(120_000);
  });

  it('play-in del 7.º al 12.º, factor cancha por clasificación y fechas hasta mayo', () => {
    go(w, x => comp(x, 'EL').stage === 'Play-in' && x.season === 2027);
    const el = comp(w, 'EL'), t = el.table!;
    expect(t).toEqual(groupTable(w, el, 'Fase regular', 0).map(r => r.clubId));
    expect(el.series.map(s => [t.indexOf(s.a) + 1, t.indexOf(s.b) + 1])).toEqual([[7, 8], [9, 12], [10, 11]]);
    expect(Object.keys(el.eliminated)).toHaveLength(12);
    go(w, x => x.phase === 'offseason');
    const games = w.fixtures.filter(x => x.comp === 'EL' && x.phase === 'ko').sort((a, b) => a.date.localeCompare(b.date)), of = (r: string) => games.filter(x => x.label!.startsWith(r));
    const pi = of('Play-in'), place = (id: string) => t.indexOf(id) + 1;
    expect(pi).toHaveLength(5);
    // El de mejor puesto juega en casa todas las rondas
    expect(pi.every(g => place(g.homeId) < place(g.awayId))).toBe(true);
    const loser = (g: typeof pi[number]) => (g.result!.home > g.result!.away ? g.awayId : g.homeId), winner = (g: typeof pi[number]) => (loser(g) === g.homeId ? g.awayId : g.homeId);
    expect([pi[3].homeId, pi[3].awayId].sort()).toEqual([winner(pi[1]), winner(pi[2])].sort());
    expect([pi[4].homeId, pi[4].awayId].sort()).toEqual([loser(pi[0]), winner(pi[3])].sort());
    expect(pi.map(g => g.date)).toEqual(['2028-04-11', '2028-04-11', '2028-04-11', '2028-04-13', '2028-04-18']);
    // Cuartos: séptimo contra segundo y octavo contra primero
    const first = of('Cuartos de final, partido 1');
    expect(first.map(g => [place(g.homeId), g.awayId])).toEqual(expect.arrayContaining([[1, winner(pi[4])], [2, winner(pi[0])], [3, t[5]], [4, t[4]]]));
    expect(first.every(g => g.date === '2028-04-25')).toBe(true);
    expect(of('Final').map(g => g.date)).toEqual(['2028-05-19', '2028-05-19', '2028-05-21']);
    expect(w.fixtures.filter(x => x.comp === 'EC').map(x => x.date).sort().at(-1)! <= '2028-04-28').toBe(true);
    // En pantalla, el play-in va junto, con lo que se juega en cada partido
    const round = competitionView(w, 'EL')!.rounds.find(r => r.name === 'Play-in')!;
    expect(round.series.map(s => s.note)).toEqual(['7.º contra 8.º', '9.º contra 12.º', '10.º contra 11.º', 'Segunda ronda', 'Por la octava plaza']);
    expect(round.series[0].seeds).toEqual([7, 8]);
  });

  it('al club se le avisa de lo que se juega, y el verano siguiente se reparten otra vez las plazas', () => {
    const el = comp(w, 'EL'), place = el.table!.indexOf('bar') + 1, title = (t: string) => w.news.some(n => n.date.startsWith('2028') && n.title.startsWith(t));
    if (place > 12) expect(title('Eliminados de la Euroliga')).toBe(true);
    else expect(title(place <= 6 ? 'En cuartos de la Euroliga' : 'Play-in de la Euroliga')).toBe(true);
    expect(w.news.some(n => n.kind === 'match' && /\(Euroliga, jornada \d+\)$/.test(n.title))).toBe(true);
    const p = w.europe!, before = el.pastGroups[0].groups[0].clubIds;
    expect(p.season).toBe(2028);
    expect(new Set(all(p)).size).toBe(88);
    expect(p.franchises).toEqual(EL_2027.franchises);
    for (const id of comp(w, 'EC').champion ? [comp(w, 'EC').champion!] : []) if (p.EL.includes(id)) expect(before.includes(id) || p.ways[id] === 'eurocup').toBe(true);
    // Repite como invitado el mejor de los que no tienen plaza fija, solo si acabó entre los doce primeros
    const free = el.table!.filter(id => !['franquicia', 'licencia'].includes(p.ways[id] ?? '')), again = free.filter(id => p.ways[id] === 'invitacion');
    const inside = free.filter(id => el.table!.indexOf(id) < 12 && p.ways[id] !== 'eurocup');
    if (inside.length) expect(again).toContain(inside[0]);
    if (p.EL.some(id => !before.includes(id))) expect(news(w, 'Así será la Euroliga 2028-29')).toBeTruthy();
  });
});
