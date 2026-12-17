import { describe, expect, it } from 'vitest';
import { createMatch, simulateGame } from '../src/engine/engine.js';
import { chooseClub } from '../src/game/game.js';
import { createWorld, freeAgents, matchTeam } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { makeTransferOffer } from '../src/game/market.js';
import { abroadByClub } from '../src/game/abroad.js';
import { transferListView } from '../src/server/views.js';

describe('cambios del asistente y mercado europeo', { timeout: 120_000 }, () => {
  it('los cambios automáticos meten a jugadores de su puesto y no son continuos', () => {
    const w = createWorld(61, 'T', 's1', realDatabase());
    const a = matchTeam(w, 'uni'), b = matchTeam(w, 'val');
    const fit = new Map(a.players.map(p => [p.id, p.posFit!]));
    let subs = 0, bad = 0;
    for (let i = 0; i < 40; i++) {
      const m = createMatch(a, b, 300 + i);
      let prev = m.players(0).filter(p => p.onCourt).map(p => [p.id, p.slot] as const);
      while (m.tick()) {
        const now = m.players(0).filter(p => p.onCourt);
        for (const p of now) {
          if (prev.some(([id]) => id === p.id)) continue;
          subs++;
          if ((fit.get(p.id)?.[p.slot!] ?? 100) < 60) bad++;
        }
        prev = now.map(p => [p.id, p.slot] as const);
      }
    }
    expect(subs / 40).toBeLessThan(32);
    expect(bad / subs).toBeLessThan(0.08);
  });

  it('se pueden intercambiar los puestos de dos jugadores en pista', () => {
    const w = createWorld(62, 'T', 's2', realDatabase());
    const a = matchTeam(w, 'uni'), b = matchTeam(w, 'val');
    const m = createMatch(a, b, 9);
    const [p1, p2] = m.players(0).filter(p => p.onCourt);
    m.swapSlots(0, p1.id, p2.id);
    const after = m.players(0);
    expect(after.find(p => p.id === p1.id)!.slot).toBe(p2.slot);
    expect(after.find(p => p.id === p2.id)!.slot).toBe(p1.slot);
    expect(() => simulateGame(a, b, 1)).not.toThrow();
  });

  it('hay cientos de jugadores de otras ligas europeas y se pueden fichar', () => {
    const w = createWorld(63, 'T', 's3', realDatabase());
    chooseClub(w, 'uni');
    const clubs = abroadByClub(w);
    expect(clubs.size).toBeGreaterThan(50);
    const list = transferListView(w, undefined, 'europa');
    expect(list.length).toBeGreaterThan(100);
    expect(freeAgents(w).some(p => p.abroad)).toBe(false);
    // Fichar a uno barato pagando su cláusula
    const c = w.clubs.uni;
    c.transferBudget = 50_000_000; c.salaryBudget = 999_000_000;
    // Hace sitio en la plantilla
    const spare = Object.values(w.players).filter(x => x.teamId === 'uni' && !x.youth).slice(-3);
    for (const x of spare) { x.teamId = null; x.contract = null; }
    // Uno de los de rotación (no de las estrellas, por las que piden una fortuna)
    const p = Object.values(w.players).filter(x => x.abroad && x.nationality !== 'EXT').sort((a, b) => a.attrs.three - b.attrs.three)[0];
    const r = makeTransferOffer(w, 'uni', p.id, 40_000_000, (p.contract?.salary ?? 0) * 3, 2);
    expect(r.ok).toBe(true);
    expect(p.teamId).toBe('uni');
    expect(p.abroad).toBeUndefined();
  });
});
