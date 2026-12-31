import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { afterGame } from '../src/game/dynamics.js';
import { addDays } from '../src/game/dates.js';
import { fitnessDay, fitnessEffect, fitnessMatch, fitnessRisk, REF, safeMinutes, shapeOf } from '../src/game/fitness.js';
import { advanceDay, chooseClub, confirmPrematch } from '../src/game/game.js';
import { hurt } from '../src/game/injuries.js';
import { addFriendly, autoPreseason, freeFriendlyDays, friendlyRivals, isFriendly, joinTournament, leaveTournament, preState, setPrePlan, teamShape } from '../src/game/preseason.js';
import { sessionOn } from '../src/game/training.js';
import { createWorld, roster } from '../src/game/world.js';
import type { World } from '../src/game/model.js';
import { preseasonView } from '../src/server/preseasonView.js';

const start = (seed = 11): World => { const w = createWorld(seed, 'T', 'p', realDatabase()); chooseClub(w, 'uni'); w.liveMode = 'off'; return w; };
/** Avanza hasta un día (sin pasarse), jugando lo que toque */
function until(w: World, date: string): void {
  for (let i = 0; i < 120 && w.date < date; i++) { w.clubs.uni.boardConfidence = 90; if (advanceDay(w).stop === 'preview') confirmPrematch(w); }
}

describe('forma física', () => {
  const w = start(), p = roster(w, 'uni').find(x => x.age < 30)!;
  const run = (s: number, days: number, load: number, minutes = 0) => {
    p.fit = { s, a: 0.6, c: 0.6 };
    for (let i = 0; i < days; i++) { fitnessDay(w, p, i % 7 === 6 ? 0 : load); if (i % 7 === 6) fitnessMatch(p, minutes); p.fatigue = 0; }
    return shapeOf(p);
  };
  it('sube entrenando, más aún jugando, y baja parado', () => {
    expect(run(55, 35, 0.9)).toBeGreaterThan(66);
    expect(run(55, 35, 0.9, 25)).toBeGreaterThan(run(55, 35, 0.9) + 3);
    expect(run(80, 30, 0)).toBeLessThan(65);
    // Quien juega se mantiene por encima de quien solo entrena
    expect(run(76, 90, 0.6, 28)).toBeGreaterThan(run(76, 90, 0.6, 0) + 5);
  });
  it('estar corto quita energía y minutos, y sube el riesgo; un salto de carga también', () => {
    p.fit = { s: 50, a: 0.6, c: 0.6 };
    expect(fitnessEffect(p).energy).toBeLessThan(0.95);
    expect(safeMinutes(p)).toBeLessThan(20);
    const low = fitnessRisk(p);
    p.fit = { s: REF, a: 0.6, c: 0.6 };
    expect(fitnessEffect(p)).toEqual({ energy: 1, stamina: 0, delta: 0 });
    expect(safeMinutes(p)).toBeNull();
    expect(low).toBeGreaterThan(fitnessRisk(p) * 1.3);
    p.fit = { s: REF, a: 1.2, c: 0.6 };
    expect(fitnessRisk(p)).toBeGreaterThan(1.3);
  });
  it('una lesión larga la hunde y el alta dice con cuántos minutos volver', () => {
    const v = start(12), q = roster(v, 'uni')[0];
    q.fit = { s: 78, a: 0.6, c: 0.6 };
    hurt(v, q, 'Esguince de rodilla', 'moderada', 32, 'partido');
    until(v, addDays(v.date, 34));
    expect(q.injury).toBeUndefined();
    expect(shapeOf(q)).toBeLessThan(70);
    expect(v.news.find(n => n.title === `Alta médica: ${q.name}`)!.body).toContain('no le conviene pasar de');
    // Nadie recibe el alta antes de lesionarse
    for (const x of Object.values(v.players)) for (const i of x.injuries ?? []) if (i.to) expect(i.to > i.from).toBe(true);
  }, 60_000);
});

describe('pretemporada', () => {
  it('la fecha de inicio y la duración cambian lo que se entrena', () => {
    const w = start(13), c = w.clubs.uni, first = c.pre!.first;
    expect(w.phase).toBe('preseason');
    expect(teamShape(w, 'uni')).toBeLessThan(62);
    setPrePlan(w, { start: addDays(w.date, 8), weeks: 2, focus: 'fisica', intensity: 'intensa' });
    expect(preState(c, w.season, addDays(w.date, 5))).toBe('vacaciones');
    expect(sessionOn(w, c, addDays(w.date, 5))).toMatchObject({ session: 'descanso', pre: 'vacaciones' });
    expect(sessionOn(w, c, addDays(w.date, 9))).toMatchObject({ intensity: 'intensa', pre: 'pretemporada' });
    expect(preState(c, w.season, addDays(w.date, 24))).toBeNull();
    expect(() => setPrePlan(w, { start: addDays(first, -5) })).toThrow();
    expect(w.preseason!.ready).toBe(true);
  });

  it('trabajar cinco semanas y jugar deja mejor forma que empezar tarde', () => {
    const early = start(14), late = start(14), first = early.clubs.uni.pre!.first;
    autoPreseason(early);
    setPrePlan(late, { start: addDays(first, -14), weeks: 2 });
    until(early, addDays(first, -1)); until(late, addDays(first, -1));
    expect(teamShape(early, 'uni')).toBeGreaterThan(teamShape(late, 'uni') + 5);
    expect(early.clubs.uni.familiarity).toBeGreaterThan(late.clubs.uni.familiarity);
    expect(early.preseason!.report!.shape).toBeGreaterThan(70);
    expect(early.preseason!.report!.won + early.preseason!.report!.lost).toBeGreaterThanOrEqual(5);
    expect(early.news.some(n => n.title === 'Balance de la pretemporada')).toBe(true);
    // Los amistosos no cuentan: ni estadísticas, ni racha, ni partidos en el acta de la liga
    expect(roster(early, 'uni').every(p => p.stats.gp === 0 && !Object.keys(p.lines ?? {}).includes('amistoso'))).toBe(true);
    // Los demás clubes también llegan en forma
    expect(teamShape(early, 'rma')).toBeGreaterThan(68);
  }, 90_000);

  it('amistosos y torneo: reglas, partidos y final', () => {
    const w = start(15), rivals = friendlyRivals(w), r = rivals.find(x => x.home !== null)!;
    setPrePlan(w, { start: addDays(w.date, 1) });
    expect(() => addFriendly(w, r.id, addDays(w.date, 3), true)).toThrow();
    const day = freeFriendlyDays(w)[0];
    addFriendly(w, r.id, day, true);
    expect(freeFriendlyDays(w)).not.toContain(addDays(day, 1));
    const strong = rivals.find(x => x.home === null);
    if (strong) expect(() => addFriendly(w, strong.id, freeFriendlyDays(w)[2], true)).toThrow(/su pista/);
    const offer = preseasonView(w) as Extract<ReturnType<typeof preseasonView>, { active: true }>, t = offer.offers.find(x => !x.problem)!;
    joinTournament(w, t.id);
    expect(w.fixtures.filter(f => f.group === 'torneo')).toHaveLength(2);
    leaveTournament(w);
    expect(w.fixtures.filter(f => f.group === 'torneo')).toHaveLength(0);
    joinTournament(w, t.id);
    const cash = w.preseason!.money;
    until(w, addDays(t.date, 2));
    const cup = w.fixtures.filter(f => f.group === 'torneo');
    expect(cup).toHaveLength(4);
    expect(cup.every(f => f.result)).toBe(true);
    expect(cup.filter(f => f.homeId === 'uni' || f.awayId === 'uni')).toHaveLength(2);
    expect(w.preseason!.tournament!.winner).toBeTruthy();
    expect(w.preseason!.money).not.toBe(cash);
  }, 60_000);

  it('un amistoso cansa y da ritmo, pero no toca la racha ni los minutos', () => {
    const w = start(16), p = roster(w, 'uni')[0], before = { form: p.form, morale: p.morale, recent: p.recentMin, s: shapeOf(p) };
    const line = { playerId: p.id, seconds: 1500, pts: 30, fg2m: 10, fg2a: 10, fg3m: 0, fg3a: 0, ftm: 10, fta: 10, oreb: 0, dreb: 5, ast: 5, stl: 1, blk: 0, tov: 0, pf: 0, fd: 5, blkAgainst: 0, plusMinus: 10 };
    const game = { home: { pts: 80, players: [line], pairSeconds: {} }, away: { pts: 70, players: [], pairSeconds: {} } } as unknown as Parameters<typeof afterGame>[1];
    afterGame(w, game, 'uni', 'rma', true);
    expect([p.form, p.morale, p.recentMin]).toEqual([before.form, before.morale, before.recent]);
    expect(shapeOf(p)).toBeGreaterThan(before.s);
    expect(p.fatigue).toBeGreaterThan(0);
  });

  it('en fase de pretemporada los amistosos no arrancan la liga', () => {
    const w = start(17);
    setPrePlan(w, { start: addDays(w.date, 1) });
    const day = freeFriendlyDays(w)[0];
    addFriendly(w, friendlyRivals(w).find(x => x.home !== null)!.id, day, true);
    until(w, day);
    if (!w.fixtures.find(isFriendly)!.result) { confirmPrematch(w); advanceDay(w); }
    expect(w.fixtures.find(isFriendly)!.result).toBeTruthy();
    expect(w.phase).toBe('preseason');
  }, 30_000);
});
