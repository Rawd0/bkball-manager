// La carta de tiro cuadra con las estadísticas del partido, y en ella se ven todos los tiros
import { expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { MARK_GAP, paintPoints, spreadShots, zoneOf } from '../src/engine/shotChart.js';
import { advance, chooseClub } from '../src/game/game.js';
import { shotList } from '../src/game/live.js';
import { createWorld } from '../src/game/world.js';

it('los tiros de la carta son los de las estadísticas, por equipo y por jugador, sin tapar ninguno', { timeout: 120_000 }, () => {
  const w = createWorld(4, 'T', 'carta', realDatabase());
  chooseClub(w, 'uni');
  w.liveMode = 'off';
  const played = () => Object.values(w.games).filter(g => g.events && !g.filial);
  for (let i = 0; i < 200 && played().length < 8; i++) advance(w);
  expect(played().length).toBeGreaterThanOrEqual(8);
  for (const g of played()) {
    const list = shotList(g.events as Parameters<typeof shotList>[0], g.homeId), box = g.box as { home: { players: any[] }; away: { players: any[] } };
    [box.home, box.away].forEach((t, side) => {
      const mine = list.filter(s => s.s === side), n = (l: typeof mine, v: number) => [l.filter(s => s.v === v && s.m).length, l.filter(s => s.v === v).length];
      for (const p of t.players) {
        const own = mine.filter(s => s.p === p.playerId);
        expect([...n(own, 2), ...n(own, 3)]).toEqual([p.fg2m, p.fg2a, p.fg3m, p.fg3a]);
      }
      const drawn = spreadShots(mine);
      drawn.forEach((s, i) => {
        expect(zoneOf({ ...s, x: s.px, y: s.py })).toBe(zoneOf(s));
        expect(Math.hypot(s.px - s.x, s.py - s.y)).toBeLessThan(1.6);
        for (const o of drawn.slice(i + 1)) expect(Math.hypot(s.px - o.px, s.py - o.py)).toBeGreaterThanOrEqual(MARK_GAP - 1e-9);
      });
      expect(paintPoints(mine)).toBe(2 * drawn.filter(s => s.m && s.v === 2 && Math.abs(s.px) <= 2.45 && s.py <= 5.8).length);
      // Al llegar más tiros, los de antes no se mueven
      expect(drawn.slice(0, 20)).toEqual(spreadShots(mine.slice(0, 20)));
    });
  }
});
