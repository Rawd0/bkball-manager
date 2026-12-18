import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { advance, advanceDay, chooseClub, confirmPrematch } from '../src/game/game.js';
import { createWorld, matchTeam } from '../src/game/world.js';
import { matchTeamWithState } from '../src/game/dynamics.js';
import { preMatchTalk, talkBoost } from '../src/game/talks.js';
import { prematchView } from '../src/server/views.js';
import { liveStep, liveTalk, liveView, rebuildLive } from '../src/game/live.js';

describe('charlas', { timeout: 60_000 }, () => {
  it('la charla previa afecta a los jugadores solo el día del partido y no se repite', () => {
    const w = createWorld(301, 'T', 't1', realDatabase());
    chooseClub(w, 'uni');
    let g = 0;
    while (!prematchView(w) && g++ < 60) advanceDay(w);
    const v = prematchView(w)!;
    expect(v.talk.tones.length).toBeGreaterThan(3);
    expect(['favoritos', 'igualado', 'inferiores']).toContain(v.talk.context);
    expect(v.scouting.depthLabel).toBeTruthy();
    const ids = matchTeam(w, 'uni', true).players.map(p => p.id);
    const t = preMatchTalk(w, v.fixture.id, v.fixture.date, 'motivar', ids, v.talk.gap);
    expect(t.reactions).toHaveLength(ids.length);
    for (const r of t.reactions) { expect(r.value).toBeGreaterThanOrEqual(-3); expect(r.value).toBeLessThanOrEqual(4); }
    // «Salid a por ellos» motiva a la mayoría
    expect(t.reactions.filter(r => r.value > 0).length).toBeGreaterThan(ids.length / 2);
    expect(() => preMatchTalk(w, v.fixture.id, v.fixture.date, 'exigir', ids, 0)).toThrow();
    const pid = t.reactions.find(r => r.value >= 1)!.playerId;
    expect(talkBoost(w, pid)).toBe(0);                // aún no es el día
    const before = matchTeamWithState(w, 'uni').players.find(p => p.id === pid)!.attrs.three;
    w.date = v.fixture.date;
    expect(talkBoost(w, pid)).toBeGreaterThan(0);
    const after = matchTeamWithState(w, 'uni').players.find(p => p.id === pid)!.attrs.three;
    expect(after).toBeGreaterThan(before);
  });

  it('la charla del descanso solo vale en el descanso, una vez, y se reproduce al reconstruir', () => {
    const w = createWorld(302, 'T', 't2', realDatabase());
    chooseClub(w, 'uni');
    let r = advance(w, { live: true });
    let guard = 0;
    while (!r.live && guard++ < 10) {
      // Antes del partido siempre está la previa: se confirma y se sigue
      if (r.stop === 'preview') confirmPrematch(w);
      r = advance(w, { live: true });
    }
    expect(guard).toBeLessThan(10);
    expect(w.live).toBeTruthy();
    expect(() => liveTalk(w, 'exigir')).toThrow();
    // Avanzando a saltos de 40 posesiones (como a velocidad rápida) también se para en el descanso
    let k = 0;
    while (!(liveView(w).period === 3 && liveView(w).clock === 0) && k++ < 40) liveStep(w, 40);
    expect(k).toBeLessThan(40);
    expect(liveView(w).halftime.available).toBe(true);
    expect(liveView(w).home.quarters).toHaveLength(2);
    const m = liveTalk(w, 'calmar');
    const score = m.score();
    expect(liveView(w).halftime.done?.reactions.length).toBeGreaterThan(5);
    expect(() => liveTalk(w, 'calmar')).toThrow();
    expect(rebuildLive(w.live!).score()).toEqual(score);
  });
});
