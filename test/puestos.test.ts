import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall, simulateGame } from '../src/engine/engine.js';
import { conversionMatch, conversionMonth, conversionOptions, conversionStatus, GOAL_MINUTES, goalMet, startConversion, stopConversion, switchPosition } from '../src/game/conversion.js';
import { chooseClub } from '../src/game/game.js';
import { decide } from '../src/game/inbox.js';
import { filialTeam } from '../src/game/filial.js';
import type { PlayerRecord, World } from '../src/game/model.js';
import { positionFitAll } from '../src/game/positions.js';
import { createWorld, matchTeam, roster, youthSquad } from '../src/game/world.js';

const start = (seed = 41): World => { const w = createWorld(seed, 'T', 'pu', realDatabase()); chooseClub(w, 'uni'); return w; };
const able = (w: World, p: PlayerRecord) => conversionOptions(w, p).find(o => !o.blocked && o.goals.some(g => !goalMet(p, g)) && positionFitAll(p)[o.to] < 90);
const pick = (w: World) => { const p = [...youthSquad(w, 'uni'), ...roster(w, 'uni')].filter(x => x.age <= 24).find(x => able(w, x))!; return { p, o: able(w, p)! }; };
const min = (p: PlayerRecord, to: number, m: number) => ({ playerId: p.id, seconds: m * 60, off: { [to]: m * 60 } }) as never;

describe('aprender otro puesto', () => {
  it('pide metas alcanzables y comprobables, y no deja jugar sin talla', () => {
    const w = start();
    for (const p of roster(w, 'uni')) for (const o of conversionOptions(w, p)) {
      expect(Math.abs(o.to - p.position)).toBe(1);
      expect(o.goals).toHaveLength(3);
      for (const g of o.goals) expect(g.goal).toBeLessThanOrEqual(20);
      expect(o.months).toBeLessThanOrEqual(13);
    }
    const small = { ...roster(w, 'uni')[0], position: 4 as const, heightCm: 190 };
    expect(conversionOptions(w, small).find(o => o.to === 5)!.blocked).toContain('1,90');
  });
  it('con trabajo y minutos cumple todo, y mientras tanto está cada vez más cómodo', () => {
    const w = start(), { p, o } = pick(w), fit0 = positionFitAll(p)[o.to];
    startConversion(w, p.id, o.to);
    expect(positionFitAll(p)[o.to]).toBe(fit0);
    for (let i = 0; i < 5; i++) conversionMonth(w, 1);
    const mid = positionFitAll(p)[o.to];
    expect(mid).toBeGreaterThan(fit0);
    for (let i = 0; i < 12; i++) conversionMonth(w, 1);
    expect(p.convert!.goals.every(g => goalMet(p, g))).toBe(true);
    expect(p.convert!.done).toBeFalsy();
    conversionMatch(w, p, min(p, o.to, GOAL_MINUTES - 5));
    expect(p.convert!.done).toBeFalsy();
    conversionMatch(w, p, min(p, o.to, 6));
    expect(p.convert!.done).toBe(true);
    expect(positionFitAll(p)[o.to]).toBeGreaterThanOrEqual(95);
    const n = w.news.find(x => x.decision?.type === 'puesto')!, old = p.position, room = p.potential - overall(p);
    expect(decide(w, n.id, 'cambiar').ok).toBe(true);
    expect(p.position).toBe(o.to);
    expect(p.convert).toBeUndefined();
    expect(p.potential - overall(p)).toBeCloseTo(Math.max(0, room), 5);
    expect(positionFitAll(p)[old]).toBeGreaterThanOrEqual(95);
    switchPosition(w, p.id, old);
    expect(p.position).toBe(old);
  });
  it('si se decide en la ficha, el aviso del buzón queda contestado', () => {
    const w = start(), { p, o } = pick(w), old = p.position;
    startConversion(w, p.id, o.to);
    for (const g of p.convert!.goals) p.attrs[g.key] = Math.max(p.attrs[g.key], g.goal * 5);
    conversionMatch(w, p, min(p, o.to, GOAL_MINUTES));
    const n = w.news.find(x => x.decision?.type === 'puesto')!;
    stopConversion(w, p.id);
    expect(n.decision!.resolved).toBe('mantener');
    expect(p.position).toBe(old);
    expect(p.posSkill![o.to]).toBe(1);
    expect(conversionOptions(w, p).find(x => x.to === o.to)!.learned).toBe(true);
  });
  it('sin dominarlo no se puede cambiar, hay un máximo de programas y dejarlo guarda lo aprendido', () => {
    const w = start(), { p, o } = pick(w);
    expect(() => switchPosition(w, p.id, o.to)).toThrow();
    startConversion(w, p.id, o.to);
    expect(() => startConversion(w, p.id, o.to)).toThrow();
    for (const q of [...roster(w, 'uni'), ...youthSquad(w, 'uni')]) { const x = !q.convert && !q.loan && able(w, q); if (x) { try { startConversion(w, q.id, x.to); } catch (e) { expect((e as Error).message).toContain('a la vez'); break; } } }
    conversionMatch(w, p, min(p, o.to, 100));
    const fit = positionFitAll(p)[o.to];
    stopConversion(w, p.id);
    expect(Math.abs(positionFitAll(p)[o.to] - fit)).toBeLessThanOrEqual(1);
    expect(() => startConversion(w, roster(w, 'bar')[0].id, 2)).toThrow();
  });
  it('los minutos salen del puesto real en la pista, y en el filial juega donde aprende', () => {
    const w = start(), a = matchTeam(w, 'uni'), b = matchTeam(w, 'bar');
    const [x, y] = [a.starters[2], a.starters[3]];
    a.starters[2] = y; a.starters[3] = x;
    const lines = simulateGame(a, b, 7).home.players, l = lines.find(q => q.playerId === y)!;
    expect(l.off?.[3] ?? 0).toBeGreaterThan(300);
    for (const q of lines) expect(Object.values(q.off ?? {}).reduce((s, v) => s + v!, 0)).toBeLessThanOrEqual(q.seconds + 0.01);
    const kid = youthSquad(w, 'uni').find(q => able(w, q))!, o = able(w, kid)!;
    kid.filialRole = 'protagonista';
    startConversion(w, kid.id, o.to);
    const team = filialTeam(w, 'uni', w.date);
    expect(team.starters[o.to - 1]).toBe(kid.id);
    expect(new Set(team.starters).size).toBe(5);
    expect(conversionStatus(w, kid)!.minutes).toBe(0);
  });
});
