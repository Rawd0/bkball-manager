import { describe, expect, it } from 'vitest';
import { overall } from '../src/engine/engine.js';
import { Rng } from '../src/engine/rng.js';
import { developMonth } from '../src/game/development.js';
import { advance, chooseClub } from '../src/game/game.js';
import { assignScout, cancelAssignment, freeScout, knowledgeOf, queuedAssignments, releaseScout, scoutingDays, shownValue } from '../src/game/scouting.js';
import { createWorld, roster } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';
import type { PlayerRecord } from '../src/game/model.js';

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

describe('evolución de los jugadores', () => {
  it('los jóvenes crecen hacia su potencial sin pasarlo y los veteranos pierden, sobre todo en lo físico', () => {
    const w = createWorld(2, 'T', 'd1', realDatabase());
    const base = Object.values(w.players).find(p => p.teamId)!;
    const young: PlayerRecord = { ...clone(base), age: 19, potential: overall(base) + 12 };
    const old: PlayerRecord = { ...clone(base), age: 34, potential: overall(base) };
    const rng = new Rng(4);
    const y0 = overall(young), o0 = overall(old), speed0 = old.attrs.speed, iq0 = old.attrs.iq;
    for (let m = 0; m < 36; m++) { developMonth(young, rng, 1); developMonth(old, rng, 1); }
    expect(overall(young)).toBeGreaterThan(y0 + 5);
    expect(overall(young)).toBeLessThanOrEqual(young.potential + 0.5);
    expect(overall(old)).toBeLessThan(o0 - 3);
    expect(speed0 - old.attrs.speed).toBeGreaterThan(iq0 - old.attrs.iq);
  });
});

describe('ojeo', { timeout: 120_000 }, () => {
  it('las horquillas contienen el valor real y se estrechan con el conocimiento', () => {
    for (let real = 1; real <= 20; real++) {
      for (const k of [0, 20, 45, 70, 89]) {
        const v = shownValue(real, k, 'p1:three', true);
        expect(Array.isArray(v)).toBe(true);
        const [lo, hi] = v as [number, number];
        expect(lo).toBeLessThanOrEqual(real);
        expect(hi).toBeGreaterThanOrEqual(real);
      }
    }
    const width = (k: number) => { const [lo, hi] = shownValue(10, k, 'x', true) as [number, number]; return hi - lo; };
    expect(width(20)).toBeGreaterThan(width(70));
    expect(shownValue(10, 20, 'x', false)).toBeNull();
    expect(shownValue(10, 95, 'x', false)).toBe(10);
  });

  it('el conocimiento no cambia los partidos', () => {
    const run = (full: boolean) => {
      const w = createWorld(6, 'T', 'k', realDatabase());
      if (full) for (const id of Object.keys(w.knowledge!)) w.knowledge![id] = 100;
      chooseClub(w, 'uni');
      for (let i = 0; i < 6; i++) advance(w);
      return w.fixtures.filter(f => f.result).map(f => `${f.result!.home}-${f.result!.away}`).join(',');
    };
    expect(run(false)).toBe(run(true));
  });

  it('un ojeador termina su informe y sube el conocimiento; cada ojeador lleva un encargo', () => {
    const w = createWorld(7, 'T', 'k3', realDatabase());
    chooseClub(w, 'uni');
    const target = roster(w, 'rma')[0];
    const before = knowledgeOf(w, target);
    const s = freeScout(w)!;
    const a = assignScout(w, s.id, 'player', target.id);
    expect(() => assignScout(w, s.id, 'club', 'bar')).toThrow();
    scoutingDays(w, a.days - 1);
    expect(knowledgeOf(w, target)).toBe(before);
    scoutingDays(w, 1);
    expect(knowledgeOf(w, target)).toBeGreaterThanOrEqual(80);
    expect(knowledgeOf(w, roster(w, 'uni')[0])).toBe(100);
  });

  it('si todos los ojeadores están ocupados, los encargos esperan en cola sin quitar los que están en curso', () => {
    const w = createWorld(8, 'T', 'k4', realDatabase());
    chooseClub(w, 'uni');
    const targets = roster(w, 'rma').slice(0, 5);
    w.scouts!.forEach((s, i) => { s.judging = 14 - i * 4; }); // el primero acaba antes que el segundo
    const all = targets.map(t => assignScout(w, undefined, 'player', t.id));
    const scouts = w.scouts!.length;
    expect(all.filter(a => a.scoutId).length).toBe(scouts);
    expect(queuedAssignments(w).map(a => a.targetId)).toEqual(targets.slice(scouts).map(t => t.id));
    expect(() => assignScout(w, undefined, 'player', targets[0].id)).toThrow();   // repetido
    // Termina el primero: su ojeador coge el primero de la cola
    const first = all[0];
    scoutingDays(w, first.days);
    expect(w.assignments!.some(a => a.id === all[1].id)).toBe(true);
    expect(queuedAssignments(w).length).toBe(targets.length - scouts - 1);
    expect(w.assignments!.find(a => a.id === all[scouts].id)!.scoutId).toBe(first.scoutId);
    // Al despedir a un ojeador, su encargo vuelve a la cola
    const busy = w.assignments!.find(a => a.scoutId)!;
    releaseScout(w, busy.scoutId);
    expect(queuedAssignments(w)[0].targetId).toBe(busy.targetId);
    cancelAssignment(w, queuedAssignments(w)[0].id);
    expect(w.assignments!.some(a => a.targetId === busy.targetId)).toBe(false);
  });
});
