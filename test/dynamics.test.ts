import { describe, expect, it } from 'vitest';
import { simulateGame } from '../src/engine/engine.js';
import { generateTeam } from '../src/engine/generator.js';
import { Rng } from '../src/engine/rng.js';
import { pairKey, type Team } from '../src/engine/types.js';
import { performanceDelta } from '../src/game/dynamics.js';
import { activeSystem, editSystem, famOf, initFamiliarity } from '../src/game/systems.js';
import { roster } from '../src/game/world.js';
import { defaultTactic } from '../src/engine/generator.js';
import { fictionalDatabase } from '../src/data/fictional.js';
import { createWorld } from '../src/game/world.js';

function withMods(t: Team, good: boolean): Team {
  const pairChem: Record<string, number> = {};
  const energy: Record<string, number> = {};
  for (const a of t.players) {
    energy[a.id] = good ? 1 : 0.6;
    for (const b of t.players) if (a.id < b.id) pairChem[pairKey(a.id, b.id)] = good ? 1 : 0;
  }
  return { ...t, mods: { familiarity: good ? 1 : 0.2, lockerRoom: good ? 0.85 : 0.3, pairChem, energy } };
}

describe('dinámicas', () => {
  it('un equipo fresco y cohesionado gana más que el mismo equipo cansado y sin química', () => {
    let wins = 0, margin = 0;
    const N = 300;
    for (let i = 0; i < N; i++) {
      const rng = new Rng(900 + i);
      const a = generateTeam(rng, 'A', 'AAA', 60);
      const b = generateTeam(rng, 'B', 'BBB', 60);
      const g = simulateGame(withMods(a, true), withMods(b, false), i, { events: false });
      margin += g.home.pts - g.away.pts;
      if (g.home.pts > g.away.pts) wins++;
    }
    expect(wins / N).toBeGreaterThan(0.6);
    expect(margin / N).toBeGreaterThan(3);
  });

  it('forma, moral y relación con el entrenador suman o restan rendimiento', () => {
    const w = createWorld(1, 't', 't', fictionalDatabase(1));
    const p = Object.values(w.players)[0];
    p.form = 8; p.morale = 90; p.rapport = 80;
    expect(performanceDelta(p)).toBeGreaterThan(4);
    p.form = -8; p.morale = 20; p.rapport = 20;
    expect(performanceDelta(p)).toBeLessThan(-4);
  });

  it('cambiar mucho la táctica hace perder dominio del sistema', () => {
    const w = createWorld(1, 't', 't', fictionalDatabase(1));
    const club = Object.values(w.clubs)[0];
    club.familiarity = 90;
    for (const p of roster(w, club.id)) delete p.tacticFam;
    initFamiliarity(w);
    const sys = activeSystem(club).id;
    const before = famOf(roster(w, club.id)[0], club.id, sys);
    const next = { ...defaultTactic(), pace: 1, shotBias: 1, plays: { pickAndRoll: 0, post: 0, isolation: 50, offScreen: 50, cutsMotion: 0, drive: 0 } };
    const loss = editSystem(w, club, sys, next);
    expect(loss).toBeGreaterThan(15);
    expect(famOf(roster(w, club.id)[0], club.id, sys)).toBeLessThan(before - 15);
    expect(club.familiarity).toBeLessThan(75);
  });
});
