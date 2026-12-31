// La carrera por Europa: ofertas de otros países, ofrecerse a un club, mudarse con la partida y volver.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { countryDatabase } from '../src/data/countryDatabase.js';
import { anonymizeDatabase } from '../src/data/fictional.js';
import { nameKey, realDatabase } from '../src/data/realDatabase.js';
import { applyMove, careerOf } from '../src/game/career.js';
import { compInfo } from '../src/game/competitions.js';
import { COUNTRIES, countryIdOf } from '../src/game/countries.js';
import { advance, chooseClub } from '../src/game/game.js';
import { decide } from '../src/game/inbox.js';
import { applyForJob, askChance, benchOf, listensTo, MAX_ASKS, setListen } from '../src/game/jobs.js';
import { defOf, leagueIds, LEAGUES } from '../src/game/leagues.js';
import { completeSquad, missingPlayers } from '../src/game/market.js';
import { migrate } from '../src/game/migrate.js';
import type { World } from '../src/game/model.js';
import { closeForeignLeagues, foreignLeague, foreignPrestige } from '../src/game/otherLeagues.js';
import { arrivalGuide, destinationOf, relocate } from '../src/game/relocate.js';
import { abroadRoster } from '../src/game/rosters.js';
import { targetPayroll } from '../src/game/salaries.js';
import { knowledgeOf } from '../src/game/scouting.js';
import { standings } from '../src/game/season.js';
import { createWorld, matchTeam, payroll, roster, youthSquad } from '../src/game/world.js';
import { careerView, clubsForChoice } from '../src/server/careerView.js';
import { buildServer } from '../src/server/main.js';
import { otherLeaguesView } from '../src/server/otherLeaguesView.js';
import { Storage } from '../src/server/storage.js';
import { clubPageView, leagueView, stateView } from '../src/server/views.js';

const start = (club: string, seed: number, db = realDatabase()) => {
  const w = createWorld(seed, 'T', `ec-${club}-${seed}`, db);
  chooseClub(w, club);
  w.liveMode = 'off';
  return w;
};
const toSummer = (w: World) => {
  for (let g = 0; w.phase !== 'offseason' && g < 1500; g++) {
    if (w.phase === 'chooseClub') { chooseClub(w, w.career!.jobOffers[0]); continue; }
    const c = w.clubs[w.userClubId!];
    c.boardConfidence = Math.max(60, c.boardConfidence);
    if (missingPlayers(w)) completeSquad(w);
    advance(w);
  }
  expect(w.phase).toBe('offseason');
};
/** Todo cuadra: nadie en dos sitios ni en un club que no existe, ningún club dentro y fuera, y nadie juega dos partidos el mismo día */
const sound = (w: World, tag: string) => {
  const names = new Set<string>();
  for (const p of Object.values(w.players)) {
    expect(!!p.teamId && !!p.abroad, `${tag}: ${p.name} en dos sitios`).toBe(false);
    if (p.teamId) expect(w.clubs[p.teamId], `${tag}: ${p.name} en ${p.teamId}`).toBeTruthy();
    if (p.abroad) expect(w.foreign.clubs[p.abroad.clubId], `${tag}: ${p.name} en ${p.abroad.clubId}`).toBeTruthy();
    if (w.database?.real) { expect(names.has(nameKey(p.name)), `${tag}: ${p.name} repetido`).toBe(false); names.add(nameKey(p.name)); }
  }
  for (const id of Object.keys(w.clubs)) expect(w.foreign.clubs[id], `${tag}: ${id}`).toBeUndefined();
  const days = new Set<string>();
  for (const f of w.fixtures) for (const id of [f.homeId, f.awayId]) {
    expect(w.clubs[id] ?? w.foreign.clubs[id], `${tag}: partido de ${id}`).toBeTruthy();
    if (!w.clubs[id]) continue;
    expect(days.has(`${id} ${f.date}`), `${tag}: ${id} juega dos veces el ${f.date}`).toBe(false);
    days.add(`${id} ${f.date}`);
  }
};
/** Los clubes a los que se llega están listos para jugar: plantilla, cupo, sueldos, quinteto y objetivo */
const ready = (w: World) => {
  for (const c of Object.values(w.clubs)) {
    const list = roster(w, c.id), d = defOf(c);
    expect(list.length, c.name).toBeGreaterThanOrEqual(12);
    expect(list.length, c.name).toBeLessThanOrEqual(d.rosterMax);
    expect(list.filter(p => p.homegrown).length, `nacionales de ${c.name}`).toBeGreaterThanOrEqual(d.minHomegrown);
    expect(payroll(w, c.id), `sueldos de ${c.name}`).toBeLessThanOrEqual(c.salaryBudget * 1.1);
    expect(new Set(c.starters).size, c.name).toBe(5);
    expect(c.balance, c.name).toBeGreaterThan(0);
    expect(matchTeam(w, c.id).players.length, c.name).toBeGreaterThanOrEqual(10);
  }
};

describe('de Málaga a Atenas y vuelta', { timeout: 240_000 }, () => {
  const w = start('uni', 5);

  it('al acabar el curso hay campeones en todas partes, banquillos libres y ofertas de fuera', () => {
    careerOf(w).reputation = 80;
    toSummer(w);
    for (const c of Object.values(COUNTRIES).filter(x => x.id !== 'esp')) {
      expect(w.foreignTables?.[c.league], c.name).toHaveLength(foreignLeague(w, c.league).length);
      expect(w.abroadChampions?.some(x => x.season === 2026 && x.league === c.league), c.name).toBe(true);
    }
    const c = careerOf(w), v = careerView(w);
    expect(c.openings!.length).toBeGreaterThan(5);
    expect(c.openings!.some(o => o.clubId === 'uni')).toBe(false);
    expect(new Set(v.openings.map(o => o.league.country)).size).toBeGreaterThan(2);
    expect(v.openings.every(o => o.strength > 5 && o.salaryBudget > 0 && o.place)).toBe(true);
    expect(v.countries.map(x => x.id)).toEqual(['esp', 'ita', 'ger', 'fra', 'gre', 'tur']);
    expect(v.countries.every(x => x.on)).toBe(true);
    expect(w.news.some(n => n.title === 'Banquillos libres')).toBe(true);
    expect(w.news.some(n => n.title === 'Los campeones del resto de Europa')).toBe(true);
    // La ficha de un club que busca entrenador lo dice
    expect(clubPageView(w, v.openings.find(o => o.foreign)!.id)!.opening).toBe(true);
  });

  it('firmar por el AEK muda la partida a Grecia, con todo en su sitio', () => {
    const c = careerOf(w), mates = roster(w, 'uni').map(p => p.id), table = standings(w, 'acb').map(r => r.clubId), coach = w.managerName;
    const licences = [...w.euroleagueLicenses], assistants = (w.staff ?? []).map(s => s.name);
    c.moveTo = 'x-aek';
    advance(w);
    expect(w.phase).toBe('preseason');
    expect([countryIdOf(w), w.userClubId, w.season, w.date, w.managerName]).toEqual(['gre', 'x-aek', 2027, '2027-08-20', coach]);
    expect(leagueIds(w, 'gre')).toHaveLength(14);
    expect(Object.keys(w.clubs)).toHaveLength(14);
    sound(w, 'Grecia');
    ready(w);
    // España sigue existiendo, vista desde fuera
    expect(foreignLeague(w, 'acb')).toHaveLength(18);
    expect(Object.values(w.foreign.clubs).filter(x => x.league === 'feb').length).toBeGreaterThanOrEqual(16);
    const old = w.foreign.clubs.uni;
    expect([old.top, old.country, old.city]).toEqual(['acb', 'España', 'Málaga']);
    const stay = abroadRoster(w, 'uni').map(p => p.id).filter(id => mates.includes(id));
    expect(stay.length).toBeGreaterThan(4);
    expect(stay.every(id => knowledgeOf(w, w.players[id]) === 100)).toBe(true);
    expect(w.foreignTables!.acb!.slice(0, 5)).toEqual(table.slice(0, 5));
    expect(w.licenses!.esp).toEqual(licences);
    // El Unicaja sigue adelante con una plantilla completa, y sus asuntos ya no te llegan
    expect(abroadRoster(w, 'uni').length).toBeGreaterThanOrEqual(12);
    expect(w.news.filter(n => n.decision && !n.decision.resolved && n.decision.type !== 'national').map(n => n.decision!.type)).toEqual(['abonos', 'pretemporada']);
    expect(w.news.filter(n => n.date === w.date).some(n => n.title === 'Nuevos juveniles en la cantera')).toBe(false);
    expect(w.press[0]).toMatchObject({ clubId: 'x-aek', tag: 'equipo' });
    expect(w.press[0].body).toContain('deja España para dirigir por primera vez en Grecia');
    // La gente de confianza viene contigo
    expect(assistants.every(n => w.staff!.some(s => s.name === n))).toBe(true);
    // Competiciones de aquí: liga griega, su supercopa y Europa con los españoles que tocan
    expect(w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga')).toHaveLength(14 * 26 / 2);
    expect(w.fixtures.every(f => f.date > w.date)).toBe(true);
    const el = w.comps.find(k => k.id === 'EL')!.groups[0].clubIds, ec = w.comps.find(k => k.id === 'EC')!.groups.flatMap(g => g.clubIds), bcl = w.comps.find(k => k.id === 'BCL')!.groups.flatMap(g => g.clubIds);
    expect(el).toHaveLength(24);
    for (const id of licences) expect(el, id).toContain(id);
    expect(new Set([...el, ...ec, ...bcl]).size).toBe(el.length + ec.length + bcl.length);
    const spain = [...ec, ...bcl].filter(id => w.foreign.clubs[id]?.top === 'acb');
    expect(spain.length).toBeGreaterThanOrEqual(6);
    // Los mejores de la liga pasada sin licencia, delante
    const due = table.filter(id => !el.includes(id)).slice(0, 3);
    expect(due.every(id => spain.includes(id))).toBe(true);
    expect(compInfo(w, 'copa')!.name).toBe('Copa de Grecia');
  });

  it('el buzón, la carrera y las fichas lo cuentan', () => {
    const guide = w.news.find(n => n.title === 'Así se juega en Grecia')!;
    expect(guide.body).toContain('14 equipos');
    expect(guide.body).toContain('6 jugadores griegos');
    expect(guide.links!.map(l => l.to)).toContain('ojeo');
    const v = careerView(w);
    expect(v.stints.map(s => [s.clubId, s.country])).toEqual([['uni', 'España'], ['x-aek', 'Grecia']]);
    expect(v.stints[0].reason).toBe('fichado por otro club');
    expect(v.history[0]).toMatchObject({ clubId: 'uni', league: 'acb', country: 'España' });
    expect(v.countries[0]).toMatchObject({ id: 'gre', here: true, on: true });
    const page = clubPageView(w, 'uni')!;
    expect(page).toMatchObject({ foreign: true, league: { name: 'Liga Endesa' }, bare: false, opening: false });
    expect(page.lastSeason!.teams).toBe(18);
    expect(page.players.length).toBeGreaterThanOrEqual(12);
    expect(stateView(w).country.name).toBe('Grecia');
    expect(leagueView(w, 'gre').champions.map(p => p.season)).toContain(2026);
    // Se conocen poco los jugadores de los rivales nuevos, y del todo los propios
    expect(roster(w, 'x-aek').every(p => knowledgeOf(w, p) === 100)).toBe(true);
    const rivals = leagueIds(w, 'gre').filter(id => id !== 'x-aek').flatMap(id => roster(w, id));
    expect(rivals.reduce((s, p) => s + knowledgeOf(w, p), 0) / rivals.length).toBeLessThan(40);
  });

  it('una temporada en Grecia y de vuelta a España, con la Primera FEB y la Copa España', () => {
    toSummer(w);
    sound(w, 'fin de curso en Grecia');
    const feb = Object.values(w.foreign.clubs).filter(x => x.league === 'feb').map(x => x.id).sort();
    expect(careerOf(w).history.at(-1)).toMatchObject({ clubId: 'x-aek', league: 'gre' });
    expect(w.abroadChampions!.some(x => x.season === 2027 && x.league === 'acb')).toBe(true);
    careerOf(w).moveTo = 'bil';
    advance(w);
    expect([countryIdOf(w), w.country, w.userClubId, w.season]).toEqual(['esp', undefined, 'bil', 2028]);
    expect(leagueIds(w, 'acb')).toHaveLength(18);
    expect(leagueIds(w, 'feb')).toHaveLength(18);
    expect(leagueIds(w, 'feb').filter(id => feb.includes(id)).length).toBeGreaterThanOrEqual(16);
    sound(w, 'España');
    ready(w);
    expect(w.comps.map(k => k.id).sort()).toEqual(['BCL', 'EC', 'EL', 'cfeb', 'super'].sort());
    expect(foreignLeague(w, 'gre')).toHaveLength(14);
    // Campeones de España: el del primer año, jugado aquí, y el del segundo, visto desde Grecia
    expect(leagueView(w, 'acb').champions.map(p => p.season).sort()).toEqual([2026, 2027]);
    // Las ediciones del filial y del júnior de Grecia no se mezclan con las de España
    expect(w.ligaUPast!.map(e => e.country ?? 'esp').sort()).toEqual(['esp', 'gre']);
    expect(careerView(w).stints).toHaveLength(3);
    expect(w.press[0].body).toContain('vuelve a dirigir en España');
    // Y la temporada arranca
    for (let i = 0; i < 60 && w.phase === 'preseason'; i++) { if (missingPlayers(w)) completeSquad(w); advance(w); }
    expect(w.phase).toBe('regular');
  });
});

describe('empezar fuera y llegar a España', { timeout: 120_000 }, () => {
  it('desde Italia: la Primera FEB llega entera de la base de datos y nadie se repite', () => {
    const w = start('x-tre', 7, countryDatabase('ita'));
    toSummer(w);
    expect(destinationOf(w, 'uni')).toBe('esp');
    careerOf(w).moveTo = 'uni';
    advance(w);
    expect([countryIdOf(w), w.userClubId]).toEqual(['esp', 'uni']);
    expect([leagueIds(w, 'acb').length, leagueIds(w, 'feb').length]).toEqual([18, 18]);
    expect(foreignLeague(w, 'ita')).toHaveLength(16);
    sound(w, 'España');
    ready(w);
    expect(w.fixtures.some(f => f.comp === 'cfeb')).toBe(true);
  });

  it('en una base con nombres regenerados, los clubes que faltan llegan con jugadores inventados', () => {
    const w = start('uni', 3, anonymizeDatabase(realDatabase()));
    expect(foreignLeague(w, 'gre').length).toBeLessThan(14);
    toSummer(w);
    careerOf(w).moveTo = 'x-oly';
    advance(w);
    expect(leagueIds(w, 'gre')).toHaveLength(14);
    sound(w, 'Grecia');
    ready(w);
  });
});

describe('ofertas y candidaturas', { timeout: 120_000 }, () => {
  const w = start('uni', 15);

  it('se escuchan los países que digas, y el de la partida siempre', () => {
    expect(listensTo(w, 'tur')).toBe(true);
    setListen(w, ['ita', 'ita']);
    expect(careerOf(w).countries).toEqual(['ita']);
    expect((['esp', 'ita', 'ger', 'tur'] as const).map(id => listensTo(w, id))).toEqual([true, true, false, false]);
    expect(() => setListen(w, ['por'])).toThrow('Países no válidos.');
    expect(() => setListen(w, 'ita')).toThrow();
    careerOf(w).reputation = 90;
    toSummer(w);
    const from = w.news.filter(n => n.decision?.type === 'job').map(n => benchOf(w, n.decision!.payload!.clubId)!.countryId);
    expect(from.length).toBeGreaterThan(0);
    expect(from.every(id => id === 'esp' || id === 'ita')).toBe(true);
  });

  it('ofrecerse: contestan en el momento, tres por verano, y no a cualquiera', () => {
    const c = careerOf(w), offered = new Set(w.news.filter(n => n.decision?.type === 'job').map(n => n.decision!.payload!.clubId));
    c.reputation = 60;
    const free = c.openings!.filter(o => !offered.has(o.clubId)).map(o => benchOf(w, o.clubId)!);
    // Los grandes están fuera de alcance, los modestos no
    expect(askChance(w, { ...free[0], prestige: 95 })).toBe(0);
    const chances = [50, 65, 75, 82].map(prestige => askChance(w, { ...free[0], prestige }));
    expect(chances).toEqual([...chances].sort((a, b) => b - a));
    expect(chances[0]).toBeGreaterThan(0.6);
    const closed = Object.keys(w.clubs).find(id => id !== 'uni' && !c.openings!.some(o => o.clubId === id))!;
    expect(() => applyForJob(w, closed)).toThrow('no busca entrenador');
    if (offered.size) expect(() => applyForJob(w, [...offered][0])).toThrow('ya te ha hecho una oferta');
    const asked = free.slice(0, MAX_ASKS + 1);
    for (const b of asked.slice(0, MAX_ASKS)) {
      const r = applyForJob(w, b.id), row = careerView(w).openings.find(o => o.id === b.id)!;
      expect(r.message).toContain(b.name);
      expect([row.asked, row.offered]).toEqual(r.ok ? ['si', true] : ['no', false]);
      expect(() => applyForJob(w, b.id)).toThrow();
    }
    expect(careerView(w).asksLeft).toBe(0);
    expect(() => applyForJob(w, asked[MAX_ASKS].id)).toThrow('este verano');
  });

  it('aceptar en el buzón la oferta de un club de fuera cierra lo demás y espera a la temporada nueva', () => {
    const c = careerOf(w), b = c.openings!.map(o => benchOf(w, o.clubId)!).find(x => x.foreign)!;
    // Una candidatura que sale bien, sin depender del azar
    c.asks = 0; c.reputation = 99;
    delete c.openings!.find(o => o.clubId === b.id)!.asked;
    for (const n of w.news) if (n.decision?.type === 'job' && n.decision.payload!.clubId === b.id) n.decision.resolved = 'reject';
    let ok = false;
    for (let i = 0; i < 30 && !ok; i++) { c.asks = 0; delete c.openings!.find(o => o.clubId === b.id)!.asked; ok = applyForJob(w, b.id).ok; }
    expect(ok).toBe(true);
    const n = w.news.find(x => x.decision?.type === 'job' && !x.decision.resolved && x.decision.payload!.clubId === b.id)!;
    expect(n.body).toContain(`te mudarás a ${b.country}`);
    const r = decide(w, n.id, 'accept');
    expect(r).toMatchObject({ ok: true });
    expect(r.message).toContain(b.name);
    expect(c.moveTo).toBe(b.id);
    const v = careerView(w);
    expect(v.moveTo).toMatchObject({ id: b.id, foreign: true, country: b.country });
    expect(v.openings).toEqual([]);
    expect(v.offers.filter(o => o.type === 'job')).toEqual([]);
    const other = c.openings!.find(o => o.clubId !== b.id)!;
    expect(() => applyForJob(w, other.clubId)).toThrow('Ya has firmado');
    // Sigues en tu club hasta agosto
    expect([w.userClubId, countryIdOf(w)]).toEqual(['uni', 'esp']);
    advance(w);
    expect([w.userClubId, countryIdOf(w), w.phase]).toEqual([b.id, b.countryId, 'preseason']);
    expect(c.openings).toEqual([]);
    expect(() => applyForJob(w, other.clubId)).toThrow('Los banquillos se mueven');
  });
});

describe('sin equipo en verano', { timeout: 120_000 }, () => {
  it('también llaman de fuera, y elegir uno de allí muda la partida', () => {
    const w = start('and', 9);
    toSummer(w);
    careerOf(w).reputation = 70;
    w.clubs.and.boardConfidence = 3;
    advance(w);
    expect(w.phase).toBe('chooseClub');
    // El club que te ha echado se queda con una plantilla completa, y sus sorteos ya no son cosa tuya
    expect(roster(w, 'and').length).toBeGreaterThanOrEqual(12);
    expect(w.news.filter(n => n.date === w.date).some(n => /jugamos|Nuevos juveniles|quiere seguir/.test(n.title + n.body))).toBe(false);
    const away = careerOf(w).jobOffers.filter(id => !w.clubs[id]);
    expect(away.length).toBeGreaterThan(0);
    const list = clubsForChoice(w), pick = list.find(x => x.id === away[0])!;
    expect(list).toHaveLength(careerOf(w).jobOffers.length);
    expect(pick).toMatchObject({ foreign: true });
    expect(pick.league.country).not.toBe('España');
    // No vale cualquier club de fuera
    expect(() => chooseClub(w, foreignLeague(w, 'tur').find(x => !away.includes(x.id))!.id)).toThrow();
    expect(countryIdOf(w)).toBe('esp');
    chooseClub(w, away[0]);
    expect([w.userClubId, w.phase, COUNTRIES[countryIdOf(w)].name]).toEqual([away[0], 'preseason', pick.league.country]);
    expect(careerOf(w).stints.map(s => s.reason)).toEqual(['destituido', undefined]);
    expect(w.news.some(n => n.title.startsWith('Así se juega en'))).toBe(true);
    expect(abroadRoster(w, 'and').length).toBeGreaterThanOrEqual(12);
    sound(w, 'tras elegir');
    ready(w);
    advance(w);
    expect(w.date > '2027-08-20').toBe(true);
  });

  it('un acuerdo con un club que ya no está no deja a nadie sin equipo', () => {
    const w = start('uni', 4);
    careerOf(w).moveTo = 'x-nada';
    expect(applyMove(w)).toBe(false);
    expect(w.userClubId).toBe('uni');
    expect(w.news[0].title).toBe('Tu nuevo club ya no te espera');
  });
});

describe('las demás ligas, desde fuera', () => {
  it('se paga lo mismo que se pagaría allí, y la ficha del banquillo lo dice', () => {
    const w = start('uni', 2);
    for (const c of Object.values(w.foreign.clubs).filter(x => x.top)) {
      const paid = abroadRoster(w, c.id).reduce((s, p) => s + p.contract!.salary, 0), want = targetPayroll(foreignPrestige(c), c.top!);
      expect(Math.abs(paid / want - 1), c.name).toBeLessThan(0.12);
      const b = benchOf(w, c.id)!;
      expect(b.payroll, c.name).toBe(paid);
      expect(b.payroll, c.name).toBeLessThanOrEqual(b.salaryBudget);
    }
    const max = (id: string) => Math.max(...abroadRoster(w, id).map(p => p.contract!.salary));
    expect(max('x-oly')).toBeGreaterThan(2_500_000);
    expect(Math.max(...foreignLeague(w, 'gre').filter(c => foreignPrestige(c) < 30).map(c => max(c.id)))).toBeLessThan(250_000);
  });

  it('la clasificación enseña cada liga: por prestigio hasta que se cierra la primera, y después como acabó', () => {
    const w = start('uni', 2), before = otherLeaguesView(w);
    expect(before.leagues.map(l => l.country)).toEqual(['ita', 'ger', 'fra', 'gre', 'tur']);
    for (const l of before.leagues) {
      expect([l.season, l.champions]).toEqual([null, []]);
      expect(l.clubs.map(c => c.prestige)).toEqual([...l.clubs.map(c => c.prestige)].sort((a, b) => b - a));
    }
    expect(before.leagues[3].clubs.filter(c => c.comp === 'EL').map(c => c.id).sort()).toEqual(['x-oly', 'x-pao']);
    closeForeignLeagues(w);
    w.phase = 'offseason';
    const after = otherLeaguesView(w);
    for (const l of after.leagues) {
      expect(l.season).toBe(2026);
      expect(l.clubs.map(c => c.place)).toEqual(l.clubs.map((_, i) => i + 1));
      expect(l.champions[0].season).toBe(2026);
      expect(l.clubs.some(c => c.id === l.champions[0].clubId)).toBe(true);
    }
    // El mejor y el peor de cada liga no se cruzan: manda la plantilla, con algo de azar
    const top = after.leagues.map(l => l.clubs[0].strength - l.clubs.at(-1)!.strength);
    expect(top.reduce((a, b) => a + b, 0) / top.length).toBeGreaterThan(1.5);
  });

  it('a quien has entrenado lo sigues conociendo, también al cambiar de club en la misma liga', () => {
    const w = start('uni', 2), mine = roster(w, 'uni').map(p => p.id);
    expect(mine.every(id => w.knowledge![id] === 100)).toBe(true);
    w.phase = 'offseason';
    careerOf(w).moveTo = 'bil';
    expect(applyMove(w)).toBe(true);
    expect(mine.every(id => knowledgeOf(w, w.players[id]) === 100)).toBe(true);
    expect(roster(w, 'bil').every(p => w.knowledge![p.id] === 100)).toBe(true);
    expect(w.press[0].headline).toMatch(/Surne Bilbao/);
  });
});

describe('piezas sueltas', () => {
  it('mudarse al mismo país no hace nada, y la guía de llegada cuenta cada liga', () => {
    const w = start('uni', 2), before = Object.keys(w.clubs).length;
    relocate(w, 'esp');
    expect([Object.keys(w.clubs).length, w.userClubId]).toEqual([before, 'uni']);
    arrivalGuide(w);
    expect(w.news[0].title).toBe('Así se juega en España');
    expect(w.news[0].body).toContain('nacionalizar');
    expect(destinationOf(w, 'x-oly')).toBe('gre');
    expect(destinationOf(w, 'x-zal')).toBeNull();
    expect(destinationOf(w, 'uni')).toBeNull();
    expect(benchOf(w, 'x-zal')).toBeNull();
    const greeks = foreignLeague(w, 'gre').map(foreignPrestige);
    expect(foreignPrestige(w.foreign.clubs['x-oly'])).toBe(Math.max(...greeks));
    expect(Math.min(...greeks)).toBeLessThan(35);
  });

  it('las partidas anteriores a la 0.33 dicen de qué país son sus ediciones del filial y conocen a los suyos', () => {
    const w = start('x-aek', 2, countryDatabase('gre'));
    w.ligaUPast = [{ season: 2026, champion: { id: 'x-oly', name: 'Olympiacos U22' }, runnerUp: { id: 'x-pao', name: 'Panathinaikos U22' } }];
    w.junior = [{ season: 2026, champion: 'Aris', runnerUp: 'PAOK', mvp: null }];
    for (const p of [...roster(w, 'x-aek'), ...youthSquad(w, 'x-aek')]) w.knowledge![p.id] = 20;
    w.schema = 19;
    migrate(w);
    expect([w.ligaUPast[0].country, w.junior[0].country]).toEqual(['gre', 'gre']);
    expect(roster(w, 'x-aek').every(p => w.knowledge![p.id] === 100)).toBe(true);
    const esp = start('uni', 2);
    esp.ligaUPast = [{ season: 2026, champion: { id: 'rma', name: 'Real Madrid U' }, runnerUp: { id: 'uni', name: 'Unicaja U' } }];
    esp.schema = 19;
    migrate(esp);
    expect(esp.ligaUPast[0].country).toBeUndefined();
  });

  it('rutas: ofrecerse y elegir países', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bk-carrera-'));
    const w = start('uni', 6);
    w.phase = 'offseason';
    const target = foreignLeague(w, 'gre').find(c => foreignPrestige(c) < 40)!;
    w.foreignTables = { gre: foreignLeague(w, 'gre').map(c => c.id) };
    careerOf(w).openings = [{ clubId: target.id }];
    new Storage(dir).save(w);
    const app = buildServer(dir), url = `/api/saves/${w.id}/career`;
    const put = await app.inject({ method: 'PUT', url: `${url}/countries`, payload: { countries: ['gre', 'fra'] } });
    expect(put.statusCode).toBe(200);
    expect(put.json().countries.filter((c: { on: boolean }) => c.on).map((c: { id: string }) => c.id)).toEqual(['esp', 'fra', 'gre']);
    expect((await app.inject({ method: 'PUT', url: `${url}/countries`, payload: { countries: ['xx'] } })).statusCode).toBe(400);
    const asked = await app.inject({ method: 'POST', url: `${url}/apply`, payload: { clubId: target.id } });
    expect(asked.statusCode).toBe(200);
    expect(asked.json().message).toContain(target.name);
    expect(asked.json().career.asksLeft).toBe(MAX_ASKS - 1);
    expect((await app.inject({ method: 'POST', url: `${url}/apply`, payload: { clubId: target.id } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `${url}/apply`, payload: { clubId: 'nadie' } })).json().error).toContain('no busca entrenador');
    // Quedan guardados
    const again = (await app.inject({ url })).json();
    expect(again.asksLeft).toBe(MAX_ASKS - 1);
    expect(again.openings[0].league).toMatchObject({ id: 'gre', name: LEAGUES.gre.name });
    await app.close();
  });
});
