import { expect, it } from 'vitest';
import { generateLeague, simulateGame } from '../src/engine/index.js';

it('guardar la cobertura por defecto conserva la secuencia completa', () => {
  const [a, b] = generateLeague(9);
  for (const seed of [1, 7, 45, 98]) {
    const saved = { ...a, tactic: { ...a.tactic, pnrCoverage: 'drop' as const } };
    expect(simulateGame(a, b, seed)).toEqual(simulateGame(saved, b, seed));
  }
});

it('cargar el rebote da segundas opciones pero expone al contraataque', () => {
  const clubs = generateLeague(42);
  function sample(focus: number, crash: boolean) {
    let second = 0, fast = 0;
    for (let i = 0; i < 90; i++) {
      const a = clubs[i % 18], b = clubs[(i + 7) % 18];
      const instructions = Object.fromEntries(a.players.map(p => [p.id, { crash }]));
      const g = simulateGame({ ...a, instructions, tactic: { ...a.tactic, offRebFocus: focus } }, b, i, { events: false });
      second += g.home.extra!.second;
      fast += g.away.extra!.fast;
    }
    return { second, fast };
  }
  const back = sample(0, false), normal = sample(0.5, false), all = sample(0.5, true);
  expect(back.fast).toBeLessThan(normal.fast);
  expect(all.fast).toBeGreaterThan(normal.fast);
  expect(all.second).toBeGreaterThan(back.second);
});
