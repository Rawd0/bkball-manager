import { describe, expect, it } from 'vitest';
import { advanceDay, chooseClub, confirmPrematch } from '../src/game/game.js';
import { createWorld, matchTeam } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { createMatch, simulateGame } from '../src/engine/engine.js';
import { decide } from '../src/game/inbox.js';
import { addNews } from '../src/game/world.js';
import { prematchView, inboxView, weekView } from '../src/server/views.js';

describe('avance día a día, previa, buzón y táctica', { timeout: 120_000 }, () => {
  it('avanza un día cada vez y se detiene en la previa antes de cada partido propio', () => {
    const w = createWorld(51, 'T', 'd1', realDatabase());
    chooseClub(w, 'uni');
    const start = w.date;
    const r = advanceDay(w);
    expect(r.stop).toBeUndefined();
    expect(Date.parse(w.date) - Date.parse(start)).toBe(864e5);
    let previews = 0, games = 0;
    for (let i = 0; i < 80 && games < 2; i++) {
      const x = advanceDay(w, { live: false });
      if (x.stop === 'preview') {
        previews++;
        const p = prematchView(w)!;
        expect(p.fixture.date).toBe(w.date);
        expect(p.rivals.length).toBeGreaterThan(5);
        // Sin confirmar, vuelve a pedir la previa
        expect(advanceDay(w, { live: false }).stop).toBe('preview');
        confirmPrematch(w);
      }
      if (x.stop === 'game') games++;
    }
    expect(previews).toBeGreaterThanOrEqual(2);
    expect(games).toBe(2);
    const wk = weekView(w);
    expect(wk.days).toHaveLength(14);
    expect(wk.days.filter(d => d.today)).toHaveLength(1);
  });

  it('las decisiones del buzón se aplican', () => {
    const w = createWorld(52, 'T', 'd2', realDatabase());
    chooseClub(w, 'uni');
    const p = Object.values(w.players).find(x => x.teamId === 'uni' && !x.youth)!;
    const before = inboxView(w).pending;
    const n = addNews(w, 'staff', 'Prueba', 'Descanso', { decision: { type: 'rest', payload: { playerId: p.id }, options: [{ key: 'rest', label: 'Sí' }, { key: 'keep', label: 'No' }] } });
    expect(inboxView(w).pending).toBe(before + 1);
    expect(decide(w, n.id, 'rest').ok).toBe(true);
    expect(p.plan?.load).toBe('descanso');
    expect(decide(w, n.id, 'rest').ok).toBe(false);
    expect(inboxView(w).pending).toBe(before);
    // La prensa también aparece en el buzón
    expect(inboxView(w).items.some(i => i.source === 'prensa') || w.press.length === 0).toBe(true);
  });

  it('jugar fuera de posición penaliza y las instrucciones cambian el reparto de tiros', () => {
    const w = createWorld(53, 'T', 'd3', realDatabase());
    const a = matchTeam(w, 'val'), b = matchTeam(w, 'uni');
    const diff = (t: typeof a) => {
      let m = 0;
      // Sin cambios automáticos: si no, el asistente recoloca enseguida al equipo
      for (let i = 0; i < 150; i++) { const x = createMatch(t, b, 500 + i, { events: false }); x.setAutoSubs(0, false); const g = x.runToEnd(); m += g.home.pts - g.away.pts; }
      return m / 150;
    };
    expect(diff({ ...a, starters: [...a.starters].reverse() })).toBeLessThan(diff(a) - 4);
    const shooter = a.starters[4];
    const shots = (t: typeof a) => {
      let n = 0;
      for (let i = 0; i < 60; i++) { const g = simulateGame(t, b, 900 + i, { events: false }); const l = g.home.players.find(x => x.playerId === shooter)!; n += l.fg2a + l.fg3a; }
      return n;
    };
    expect(shots({ ...a, instructions: { [shooter]: { shots: 1 } } })).toBeGreaterThan(shots({ ...a, instructions: { [shooter]: { shots: -1 } } }));
  });
});
