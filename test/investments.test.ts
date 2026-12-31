import { it, expect } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { facilityOptions, investments, restoreInvestments } from '../src/game/club.js';
import { relocate } from '../src/game/relocate.js';
import { createWorld } from '../src/game/world.js';
import { withRosters } from '../src/game/rosters.js';

it('conserva instalaciones y límite de ampliación al cambiar de país y volver', () => {
  const w = createWorld(9, 'T', 'inst', realDatabase());
  const c = w.clubs.uni;
  c.facilities = { training: 5, youth: 4, commercial: 1 };
  c.arenaBase = c.arenaCapacity - 4000;
  const capacity = c.arenaCapacity + 1000;
  const project = { cost: 1000000, paid: 300000, start: w.date, end: '2027-06-20' };
  c.projects = [{ ...project, id: 'a', kind: 'arena', target: capacity },
    { ...project, id: 'b', kind: 'youth', target: 5, end: '2027-02-20' }];
  withRosters(w, () => relocate(w, 'ita'));
  const saved = JSON.parse(JSON.stringify(w)) as typeof w;
  saved.date = '2027-08-20';
  withRosters(saved, () => relocate(saved, 'esp'));
  const back = saved.clubs.uni;
  expect(back.facilities).toEqual({ training: 5, youth: 5, commercial: 1 });
  expect(back.arenaCapacity).toBe(capacity);
  expect(back.arenaBase).toBe(c.arenaBase);
  expect(back.projects ?? []).toEqual([]);
  expect(facilityOptions(saved, back).find(x => x.kind === 'arena')?.available).toBe(false);
});

it('solo arrastra los plazos pendientes y admite clubes sin archivo', () => {
  const w = createWorld(7, 'T', 'obras', realDatabase()), c = w.clubs.uni;
  const project = { id: 'a', kind: 'arena' as const, target: 14000, cost: 1000000, paid: 300000, start: w.date, end: '2027-06-20' };
  const f = { ...Object.values(w.foreign.clubs)[0], investments: investments(w, { ...c, projects: [project] }) };
  w.date = '2026-10-20';
  restoreInvestments(w, c, { ...f, investments: undefined });
  expect(c.projects ?? []).toEqual([]);
  restoreInvestments(w, c, f);
  expect(c.projects).toEqual([{ ...project, paid: 440000 }]);
  expect(project.paid).toBe(300000);
});
