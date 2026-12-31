import { singleLeagueDb } from './helpers.js';
import { expect, it } from 'vitest';
import { createWorld } from '../src/game/world.js';
import { chooseClub } from '../src/game/game.js';
import { fixtureTeams } from '../src/game/season.js';
import { clubStyle, scoutFocus } from '../src/game/rival.js';
import { defaultTactic, generateLeague } from '../src/engine/index.js';
import type { World } from '../src/game/model.js';

it('el plan depende del talento propio y no muta el sistema del club', () => {
  const players = generateLeague(7)[0].players, base = defaultTactic();
  for (const p of players) p.attrs.post = 100;
  expect(clubStyle(players, base).shotBias).toBeLessThan(0);
  for (const p of players) { p.attrs.post = 10; p.attrs.three = 100; }
  expect(clubStyle(players, base).shotBias).toBeGreaterThan(0);
  expect(base).toEqual(defaultTactic());
});

it('solo prepara la defensa con actas anteriores, alternando local y visitante', () => {
  const w = { games: {}, fixtures: [] } as unknown as World;
  for (let i = 1; i <= 8; i++) {
    const id = String(i), date = '2026-10-0' + id;
    const homeId = i % 2 ? 'a' : 'b', awayId = i % 2 ? 'b' : 'a';
    const high = { players: [{ fg2a: 20, fg3a: 40 }] }, low = { players: [{ fg2a: 50, fg3a: 10 }] };
    const box = (i <= 3) === (homeId === 'a') ? { home: high, away: low } : { home: low, away: high };
    w.games[id] = { id, date, homeId, awayId, box };
    w.fixtures.unshift({ id, date, homeId, awayId, phase: 'regular', round: i, result: { gameId: id, home: 75, away: 72, ot: false } });
  }
  expect(scoutFocus(w, 'a', '2026-10-03')).toBeUndefined();
  expect(scoutFocus(w, 'a', '2026-10-04')).toBe('negar_triple');
  expect(scoutFocus(w, 'a', '2026-10-09')).toBe('cerrar_zona');
  delete w.games['2'];
  expect(scoutFocus(w, 'a', '2026-10-04')).toBeUndefined();
});

it('en la misma cita la IA repite su plan y respeta al usuario', () => {
  const w = createWorld(9, 'T', 'rival', singleLeagueDb());
  const [a, b] = Object.keys(w.clubs);
  chooseClub(w, a);
  const f = { id: 'x', homeId: a, awayId: b, phase: 'regular' as const, date: w.date, round: 1 };
  const first = fixtureTeams(w, f);
  expect(first.home.tactic.plays).toEqual(w.clubs[a].tactic.plays);
  expect(first.home.plans?.length ?? 0).toBe(0);
  expect(first.away.plans?.map(r => r.when)).toEqual(['perdiendo', 'ganando']);
  expect(fixtureTeams(w, f).away.tactic).toEqual(first.away.tactic);
});
