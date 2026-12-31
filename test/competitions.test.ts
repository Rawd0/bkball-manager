import { leagueIdOf } from '../src/game/leagues.js';
import { describe, expect, it } from 'vitest';
import { advance, chooseClub } from '../src/game/game.js';
import { makeOffer } from '../src/game/market.js';
import { MAX_NON_EU, MIN_HOMEGROWN, ROSTER_MIN, type World } from '../src/game/model.js';
import { compOf, standings } from '../src/game/season.js';
import { createWorld, licenseOf, matchTeam, nonEuCount, roster } from '../src/game/world.js';
import { fictionalDatabase } from '../src/data/fictional.js';
import { realDatabase } from '../src/data/realDatabase.js';

const playSeason = (w: World) => {
  let guard = 0;
  while (w.phase !== 'offseason') {
    // Si la junta te destituye a mitad de temporada, se acepta la primera oferta
    if (w.phase === 'chooseClub') chooseClub(w, w.career!.jobOffers[0]);
    advance(w); if (++guard > 400) throw new Error('bucle');
  }
};

/** Mantiene la plantilla del jugador por encima del mínimo para poder seguir avanzando */
const keepRoster = (w: World) => {
  const id = w.userClubId!;
  for (const p of roster(w, id)) if (p.contract && p.contract.years <= 1) p.contract.years = 2;
  w.clubs[id].salaryBudget += 3_000_000;
  while (roster(w, id).length < ROSTER_MIN + 2) {
    const fa = Object.values(w.players).find(p => !p.teamId && licenseOf(p) !== 'EXT')!;
    fa.teamId = id; fa.contract = { salary: 100_000, years: 2 };
  }
};

describe('competiciones', { timeout: 120_000 }, () => {
  it('2026-27 con la base real: participantes españoles reales', () => {
    const w = createWorld(3, 'Test', 'c1', realDatabase());
    chooseClub(w, 'uni');
    const ids = (c: string) => w.comps.find(x => x.id === c)!.groups.flatMap(g => g.clubIds).filter(id => !id.startsWith('x-')).sort();
    expect(ids('EL')).toEqual(['bar', 'bkn', 'rma', 'val']);
    expect(ids('EC')).toEqual(['bur', 'man', 'tfe']);
    expect(ids('BCL')).toEqual(['bil', 'jov', 'ucm', 'uni']);
    expect(w.comps.find(c => c.id === 'EL')!.groups[0].clubIds).toHaveLength(20);
  });

  it('temporada completa: todas las competiciones terminan, sin dos partidos el mismo día y con la Copa en febrero', () => {
    const w = createWorld(5, 'Test', 'c2', realDatabase());
    chooseClub(w, 'rma');
    playSeason(w);
    for (const id of ['copa', 'EL', 'EC', 'BCL']) {
      const c = w.comps.find(x => x.id === id);
      expect(c?.champion, id).toBeTruthy();
    }
    // Premios de la liga: MVP, quinteto (uno por puesto), joven, defensor, entrenador y MVP de la final
    const aw = (w.awards ?? []).filter(a => !a.league || a.league === 'acb');
    expect(aw.filter(a => a.key === 'mvp')).toHaveLength(1);
    // Y los suyos en la Primera FEB
    expect((w.awards ?? []).filter(a => a.key === 'mvp' && a.league === 'feb')).toHaveLength(1);
    expect(new Set(aw.filter(a => a.key === 'quinteto').map(a => w.players[a.playerId!].position)).size).toBe(5);
    for (const k of ['joven', 'defensor', 'entrenador', 'final']) expect(aw.some(a => a.key === k), k).toBe(true);
    const fin = aw.find(a => a.key === 'final')!;
    expect(w.clubs[fin.clubId]).toBeTruthy();
    const byClub = new Map<string, string[]>();
    for (const f of w.fixtures) for (const c of [f.homeId, f.awayId]) byClub.set(c, [...(byClub.get(c) ?? []), f.date]);
    for (const [c, ds] of byClub) expect(new Set(ds).size, c).toBe(ds.length);
    expect(w.fixtures.every(f => f.result)).toBe(true);
    const sup = w.fixtures.filter(f => f.comp === 'super');
    expect(sup).toHaveLength(3);
    expect(sup.every(f => f.date.startsWith('2026-09-19') || f.date.startsWith('2026-09-20'))).toBe(true);
    const copa = w.fixtures.filter(f => f.comp === 'copa');
    expect(copa).toHaveLength(7);
    expect(copa.every(f => f.date.startsWith('2027-02'))).toBe(true);
    const lastEuro = w.fixtures.filter(f => compOf(f) !== 'liga').map(f => f.date).sort().at(-1)!;
    const firstPo = w.fixtures.filter(f => compOf(f) === 'liga' && f.phase === 'playoff' && f.league !== 'feb').map(f => f.date).sort()[0];
    expect(firstPo > lastEuro).toBe(true);
    // El cansancio acumulado se nota en los equipos con doble calendario
    expect(w.titles.filter(t => t.season === 2026)).toHaveLength(6); // Supercopa, Copa, Copa España y tres europeas
  });

  it('tres temporadas seguidas sin errores (liga ficticia), con Europa cada temporada', () => {
    const w = createWorld(9, 'Test', 'c3', fictionalDatabase(4));
    chooseClub(w, Object.keys(w.clubs)[3]);
    for (let s = 0; s < 3; s++) {
      playSeason(w);
      expect(standings(w).every(r => r.gp === 34)).toBe(true);
      expect(w.comps.filter(c => c.champion)).toHaveLength(6); // Supercopa, Copa, Copa España y tres europeas
      keepRoster(w);
      advance(w);
      if ((w.phase as string) === 'chooseClub') { chooseClub(w, w.career!.jobOffers[0]); }
      // En verano se van jugadores (retiradas, fin de contrato): se rellena otra vez para seguir
      keepRoster(w);
      expect(w.comps.map(c => c.id).sort()).toEqual(['BCL', 'EC', 'EL', 'cfeb', 'super']);
      const spanish = w.comps.filter(c => c.id !== 'super' && c.id !== 'cfeb').flatMap(c => c.groups.flatMap(g => g.clubIds)).filter(id => !id.startsWith('x-'));
      expect(new Set(spanish).size).toBe(spanish.length); // un club, una competición europea
      expect(spanish.every(id => w.clubs[id])).toBe(true);
      // Suben los dos de la Primera FEB
      const up = w.promotions![0].up.filter(x => x.to === 'acb');
      expect(up).toHaveLength(2);
      for (const x of up) expect(leagueIdOf(w, x.clubId), x.name).toBe('acb');
    }
    expect(w.titles.length).toBe(18);
    // Historial del entrenador: una línea por temporada completa en un club
    expect(w.career!.history.length).toBeGreaterThanOrEqual(2);
    expect(w.career!.stints.length).toBeGreaterThanOrEqual(1);
  });

  it('cupos: convocatoria con jugadores de formación y extracomunitarios limitados', () => {
    const w = createWorld(13, 'Test', 'c4', realDatabase());
    chooseClub(w, 'bar');
    for (const id of Object.keys(w.clubs)) {
      // En la plantilla puede haber alguno más (Baskonia y Real Madrid los tienen); a cada partido van dos como mucho
      if (!['bkn', 'rma'].includes(id)) expect(nonEuCount(w, id)).toBeLessThanOrEqual(MAX_NON_EU);
      const team = matchTeam(w, id, true);
      const recs = team.players.map(p => w.players[p.id]);
      const jflAvailable = roster(w, id).filter(p => licenseOf(p) === 'JFL').length;
      expect(recs.filter(p => licenseOf(p) === 'JFL').length).toBeGreaterThanOrEqual(Math.min(MIN_HOMEGROWN, jflAvailable));
      expect(recs.filter(p => licenseOf(p) === 'EXT').length).toBeLessThanOrEqual(MAX_NON_EU);
      expect(team.players.length).toBeLessThanOrEqual(12);
    }
    // Un tercer extracomunitario: tú sí puedes ficharle (la prueba de los fichajes, en licencias.test.ts); en Primera FEB no se puede
    const club = w.clubs.est;
    club.salaryBudget += 20_000_000;
    while (nonEuCount(w, 'est') < MAX_NON_EU) {
      const p = Object.values(w.players).find(x => !x.teamId && licenseOf(x) === 'EXT')!;
      p.teamId = 'est';
    }
    const ext = Object.values(w.players).find(x => !x.teamId && licenseOf(x) === 'EXT')!;
    const r = makeOffer(w, 'est', ext.id, 5_000_000, 2);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/extracomunitarios/);
  });
});
