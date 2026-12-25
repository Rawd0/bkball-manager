import { beforeAll, describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { careerOf } from '../src/game/career.js';
import { isPool, poolClubs } from '../src/game/divisions.js';
import { advance, chooseClub } from '../src/game/game.js';
import { LEAGUES, leagueClubs, leagueIdOf, leagueIds, zoneOf } from '../src/game/leagues.js';
import { completeSquad, makeOffer, missingPlayers } from '../src/game/market.js';
import { migrate } from '../src/game/migrate.js';
import type { World } from '../src/game/model.js';
import { canSign, refusesDivision, windowClosed } from '../src/game/moves.js';
import { abroadRoster } from '../src/game/rosters.js';
import { playoffWinner, standings } from '../src/game/season.js';
import { census, newcomers } from '../src/game/talent.js';
import { createWorld, freeAgents, licenseOf, matchTeam, payroll, roster } from '../src/game/world.js';
import { leagueView, transferListView } from '../src/server/views.js';
import { singleLeagueDb } from './helpers.js';

const game = (seed: number, club: string) => { const w = createWorld(seed, 'T', 'dv' + seed, realDatabase()); chooseClub(w, club); w.liveMode = 'off'; return w; };
const play = (w: World, stop: (w: World) => boolean) => {
  let g = 0;
  while (!stop(w) && g++ < 2000) {
    if (w.phase === 'chooseClub') { chooseClub(w, w.career!.jobOffers[0]); continue; }
    w.clubs[w.userClubId!].boardConfidence = Math.max(60, w.clubs[w.userClubId!].boardConfidence);
    if (missingPlayers(w)) completeSquad(w);
    advance(w);
  }
};
/** Cada jugador, en un solo sitio; cada club, con jugadores para competir */
const sound = (w: World) => {
  for (const p of Object.values(w.players)) {
    expect(!!p.teamId && !!p.abroad, p.name).toBe(false);
    if (p.teamId) expect(w.clubs[p.teamId], `${p.name} en ${p.teamId}`).toBeTruthy();
    if (p.abroad) expect(w.foreign.clubs[p.abroad.clubId], `${p.name} en ${p.abroad.clubId}`).toBeTruthy();
  }
  expect(leagueIds(w, 'acb')).toHaveLength(18);
  expect(leagueIds(w, 'feb')).toHaveLength(18);
  expect(poolClubs(w)).toHaveLength(28);
};

describe('las dos divisiones', { timeout: 180_000 }, () => {
  it('dieciocho clubes en cada una y la Segunda FEB por debajo, con jugadores reales, sus cupos y su dinero', () => {
    const w = game(1, 'est');
    sound(w);
    const names = new Set(Object.values(w.players).map(p => p.name));
    for (const n of ['MaCio Teague', 'Fran Guerra', 'Javonte Brown']) expect(names.has(n), n).toBe(true);
    // Objetivos y normas de cada liga
    expect(leagueClubs(w, 'feb').filter(c => c.objective === 'title')).toHaveLength(4);
    for (const c of leagueClubs(w, 'feb')) {
      const list = roster(w, c.id);
      expect(list.length, c.id).toBeLessThanOrEqual(LEAGUES.feb.rosterMax);
      expect(list.length, c.id).toBeGreaterThanOrEqual(10);
      expect(list.filter(p => licenseOf(p) === 'EXT').length, c.id).toBeLessThanOrEqual(2);
      expect(c.tvIncome, c.id).toBe(0);
      expect(c.salaryBudget, c.id).toBeGreaterThan(payroll(w, c.id));
      expect(matchTeam(w, c.id, true).players.length, c.id).toBeGreaterThanOrEqual(8);
    }
    // El mejor equipo de la segunda ronda el nivel de los últimos de la primera
    const level = (id: string) => roster(w, id).map(p => overall(p)).sort((a, b) => b - a).slice(0, 10).reduce((s, x) => s + x, 0) / 10;
    const feb = leagueIds(w, 'feb').map(level), acb = leagueIds(w, 'acb').map(level);
    expect(Math.max(...feb)).toBeLessThan(acb.sort((a, b) => a - b)[8]);
    expect(feb.reduce((a, b) => a + b, 0) / 18).toBeLessThan(acb.reduce((a, b) => a + b, 0) / 18 - 10);
    // El mercado se puede mirar liga a liga
    expect(transferListView(w, undefined, 'feb').every(r => r.league === 'feb')).toBe(true);
    expect(transferListView(w, undefined, 'feb2').every(r => isPool(r.abroad!.clubId))).toBe(true);
    expect(transferListView(w, undefined, 'europa').some(r => isPool(r.abroad!.clubId))).toBe(false);
  });

  it('calendario propio de la Primera FEB: 34 jornadas desde el 25 de septiembre y nadie juega dos veces el mismo día', () => {
    const w = game(2, 'gca');
    const liga = w.fixtures.filter(f => f.league === 'feb');
    expect(liga).toHaveLength(306);
    expect(liga.map(f => f.date).sort()[0]).toBe('2026-09-25');
    expect(new Set(liga.map(f => f.round)).size).toBe(34);
    const days = new Map<string, string[]>();
    for (const f of w.fixtures) for (const id of [f.homeId, f.awayId]) days.set(id, [...(days.get(id) ?? []), f.date]);
    for (const [id, l] of days) expect(new Set(l).size, id).toBe(l.length);
    // La Copa España: 32 equipos a partido único, con la mitad de la Segunda FEB
    const cup = w.fixtures.filter(f => f.comp === 'cfeb');
    expect(cup).toHaveLength(16);
    expect(new Set(cup.flatMap(f => [f.homeId, f.awayId])).size).toBe(32);
    for (const f of cup) expect(isPool(f.awayId) && !isPool(f.homeId)).toBe(false); // recibe el de menor categoría
  });

  it('desde el 28 de febrero, en la Primera FEB no se inscribe a nadie; en la Liga Endesa siguen los agentes libres', () => {
    const w = game(3, 'est');
    w.phase = 'regular'; w.date = '2027-03-05';
    const free = freeAgents(w)[0];
    expect(windowClosed(w, 'est', free)).toMatch(/28 de febrero/);
    expect(canSign(w, 'uni', free)).toBe(true);
    expect(canSign(w, 'uni', roster(w, 'bkn')[0])).toBe(false);
    expect(canSign(w, 'uni', roster(w, 'est')[0])).toBe(true); // de otra liga, sí
  });

  it('quien tiene nivel de primera división no baja a la segunda, salvo veteranos', () => {
    const w = game(4, 'est');
    w.clubs.est.salaryBudget = 50_000_000; w.clubs.est.transferBudget = 50_000_000;
    const star = roster(w, 'rma').sort((a, b) => overall(b) - overall(a))[0];
    expect(refusesDivision(w, star, 'est')).toMatch(/nivel de primera división/);
    expect(refusesDivision(w, star, 'uni')).toBeNull();
    star.teamId = null; star.contract = null;
    expect(makeOffer(w, 'est', star.id, 20_000_000, 1).message).toMatch(/nivel de primera división/);
  });

  it('si faltan jugadores de un nivel, en verano llegan otros de fuera que lo tapan', () => {
    const w = game(5, 'uni');
    const before = census(w), step = before.length - 4; // 70–75
    let gone = 0;
    for (const p of Object.values(w.players)) if (!p.youth && overall(p) >= 70 && overall(p) < 75 && gone < 60) { delete w.players[p.id]; gone++; }
    const made = newcomers(w);
    expect(made.length).toBeGreaterThan(20);
    expect(made.every(p => !p.teamId && p.age <= 26)).toBe(true);
    expect(census(w)[step]).toBeGreaterThan(before[step] - 45);
    expect(newcomers(game(6, 'uni')).length).toBe(0); // si no falta nadie, no llega nadie
  });
});

describe('una temporada en la Primera FEB', { timeout: 240_000 }, () => {
  let base: World;
  beforeAll(() => {
    base = game(7, 'est');
    play(base, w => w.phase === 'offseason');
  }, 200_000);
  const copy = (user: string) => { const w = structuredClone(base); w.userClubId = user; w.clubs[user].boardConfidence = 90; careerOf(w).moveTo = undefined; return w; };

  it('playoffs del 2.º al 9.º, Final Four en pista neutral, campeones de las dos ligas y de la Copa España', () => {
    const w = base, table = standings(w, 'feb').map(r => r.clubId), feb = w.series.filter(s => s.league === 'feb');
    expect(standings(w, 'feb').every(r => r.gp === 34)).toBe(true);
    const qf = feb.filter(s => s.stage === 'QF');
    expect(qf.map(s => [table.indexOf(s.highSeed) + 1, table.indexOf(s.lowSeed) + 1].join('-')).sort()).toEqual(['2-9', '3-8', '4-7', '5-6']);
    expect(qf.every(s => s.bestOf === 5 && s.winner)).toBe(true);
    const four = feb.filter(s => s.stage !== 'QF');
    expect(four).toHaveLength(3);
    expect(four.every(s => s.bestOf === 1 && s.neutral)).toBe(true);
    expect(w.fixtures.filter(f => four.some(s => s.id === f.seriesId)).every(f => f.neutral)).toBe(true);
    expect(w.champions.map(c => c.league ?? 'acb').sort()).toEqual(['acb', 'feb']);
    expect(w.champions.find(c => c.league === 'feb')!.clubId).toBe(table[0]);
    expect(w.comps.find(c => c.id === 'cfeb')!.champion).toBeTruthy();
    // La clasificación enseña lo que se juega cada uno
    const v = leagueView(w, 'feb');
    expect(v.table[0].zone).toBe('ascenso');
    expect(v.table[8].zone).toBe('playoff');
    expect(v.table[9].zone).toBeNull();
    expect(v.table[15].zone).toBe('descenso');
    expect(zoneOf('acb', 9, 18)).toBeNull();
    expect(v.playoffWinner).toBe(playoffWinner(w, 'feb'));
  });

  it('verano: suben dos y bajan dos a cada lado, llegan tres de Segunda y nadie se pierde por el camino', () => {
    const w = copy(base.userClubId!), feb = standings(w, 'feb').map(r => r.clubId), acb = standings(w, 'acb').map(r => r.clubId);
    const up = [feb[0], playoffWinner(w, 'feb')!], down = feb.filter(id => !up.includes(id)).slice(-3);
    advance(w);
    sound(w);
    for (const id of up) expect(leagueIdOf(w, id)).toBe('acb');
    for (const id of acb.slice(-2)) expect(leagueIdOf(w, id)).toBe('feb');
    for (const id of down) { expect(w.clubs[id]).toBeUndefined(); expect(abroadRoster(w, 'x-es-' + id).length, id).toBeGreaterThanOrEqual(8); }
    const log = w.promotions![0];
    expect(log.up.filter(x => x.to === 'acb').map(x => x.clubId)).toEqual(up);
    for (const x of log.up.filter(x => x.from === 'feb2')) { expect(leagueIdOf(w, x.clubId)).toBe('feb'); expect(roster(w, x.clubId).length).toBeGreaterThanOrEqual(10); }
    // Los calendarios nuevos: 306 partidos cada liga
    for (const id of ['acb', 'feb'] as const) expect(w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga' && f.league === id)).toHaveLength(306);
    // Quien sube cobra televisión y tiene más dinero para la plantilla; quien baja, menos
    expect(w.clubs[up[0]].tvIncome).toBeGreaterThan(1_000_000);
    expect(w.clubs[acb.at(-1)!].tvIncome).toBe(0);
    expect(w.clubs[acb.at(-1)!].salaryBudget).toBeLessThan(base.clubs[acb.at(-1)!].salaryBudget * 0.8);
  });

  it('si bajas con la junta contigo, sigues en el banquillo: se van los mejores y el resto cobra menos', () => {
    const last = standings(base, 'acb').at(-1)!.clubId, w = copy(last), before = payroll(w, last);
    advance(w);
    expect(w.phase).toBe('preseason');
    expect(w.userClubId).toBe(last);
    expect(leagueIdOf(w, last)).toBe('feb');
    expect(payroll(w, last)).toBeLessThan(before * 0.8);
    expect(w.news.some(n => n.important && n.title.includes('jugará la Primera FEB'))).toBe(true);
  });

  it('si subes, la masa salarial crece; si caes a Segunda FEB, te quedas sin club y te llaman otros', () => {
    const top = standings(base, 'feb')[0].clubId, w = copy(top), before = w.clubs[top].salaryBudget;
    advance(w);
    expect(w.userClubId).toBe(top);
    expect(leagueIdOf(w, top)).toBe('acb');
    expect(w.clubs[top].salaryBudget).toBeGreaterThan(before * 1.3);
    const bottom = standings(base, 'feb').at(-1)!.clubId, x = copy(bottom);
    advance(x);
    expect(x.phase).toBe('chooseClub');
    expect(x.career!.jobOffers.length).toBeGreaterThanOrEqual(2);
    chooseClub(x, x.career!.jobOffers[0]);
    expect(x.phase).toBe('preseason');
  });
});

describe('partidas de antes de la 0.30', { timeout: 240_000 }, () => {
  it('acaban la temporada como estaba y en verano entra la Primera FEB entera', () => {
    const w = createWorld(8, 'T', 'old', singleLeagueDb());
    chooseClub(w, 'uni'); w.liveMode = 'off';
    delete w.stages; delete w.talent;
    for (const c of Object.values(w.clubs)) delete c.homeGames;
    for (const f of w.fixtures) delete f.league;
    w.schema = 16;
    migrate(w);
    expect(w.feb?.clubs).toHaveLength(18);
    play(w, x => x.phase === 'offseason');
    const quick = w.feb!.promoted!;
    expect(leagueIds(w, 'feb')).toHaveLength(0);
    advance(w);
    sound(w);
    expect(w.feb).toBeUndefined();
    // Los dos que habían subido juegan en la primera división, con sus jugadores
    for (const s of quick) { const c = Object.values(w.clubs).find(x => x.short === s)!; expect(leagueIdOf(w, c.id), s).toBe('acb'); expect(roster(w, c.id).length).toBeGreaterThanOrEqual(10); }
  });
});
