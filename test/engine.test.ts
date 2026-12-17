import { describe, expect, it } from 'vitest';
import { generateLeague, generateTeam, Rng, simulateGame } from '../src/engine/index.js';

const teams = () => {
  const rng = new Rng(7);
  return [generateTeam(rng, 'Local', 'LOC', 62), generateTeam(rng, 'Visitante', 'VIS', 60)] as const;
};

describe('motor de partido', () => {
  it('es determinista: misma semilla, mismo partido', () => {
    const [a, b] = teams();
    const g1 = simulateGame(a, b, 123);
    const g2 = simulateGame(a, b, 123);
    expect(g1.home.pts).toBe(g2.home.pts);
    expect(g1.away.pts).toBe(g2.away.pts);
    expect(g1.events.length).toBe(g2.events.length);
  });

  it('cuadra puntos, minutos y faltas en muchos partidos', () => {
    const league = generateLeague(99);
    for (let i = 0; i < 300; i++) {
      const g = simulateGame(league[i % 18], league[(i + 5) % 18], i, { events: false });
      expect(g.home.pts).not.toBe(g.away.pts); // no hay empates
      const totalSeconds = (2400 + (g.periods - 4) * 300) * 5;
      for (const t of [g.home, g.away]) {
        const fromShots = t.players.reduce((s, l) => s + 2 * l.fg2m + 3 * l.fg3m + l.ftm, 0);
        expect(fromShots).toBe(t.pts);
        expect(t.players.reduce((s, l) => s + l.pts, 0)).toBe(t.pts);
        expect(t.quarters.reduce((s, q) => s + q, 0)).toBe(t.pts);
        const secs = t.players.reduce((s, l) => s + l.seconds, 0);
        expect(Math.abs(secs - totalSeconds)).toBeLessThan(1);
        for (const l of t.players) {
          expect(l.pf).toBeLessThanOrEqual(5);
          expect(l.fg2m).toBeLessThanOrEqual(l.fg2a);
          expect(l.fg3m).toBeLessThanOrEqual(l.fg3a);
          expect(l.ftm).toBeLessThanOrEqual(l.fta);
        }
      }
    }
  });

  it('el mejor equipo gana más a menudo', () => {
    let wins = 0;
    for (let i = 0; i < 300; i++) {
      const rng = new Rng(5000 + i);
      const strong = generateTeam(rng, 'Fuerte', 'FUE', 66);
      const weak = generateTeam(rng, 'Débil', 'DEB', 56);
      const g = simulateGame(strong, weak, i, { events: false });
      if (g.home.pts > g.away.pts) wins++;
    }
    expect(wins / 300).toBeGreaterThan(0.75);
  });
});
