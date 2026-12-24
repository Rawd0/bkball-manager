import { describe, expect, it } from 'vitest';
import { createMatch, simulateGame } from '../src/engine/engine.js';
import { generateLeague } from '../src/engine/generator.js';
import { advance, chooseClub, finishLive, confirmPrematch } from '../src/game/game.js';
import { liveAction, liveStep, liveView, rebuildLive } from '../src/game/live.js';
import { migrate } from '../src/game/migrate.js';
import { createWorld } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';

describe('partido en directo', { timeout: 120_000 }, () => {
  it('jugar por pasos sin tocar nada da el mismo partido que simularlo de golpe', () => {
    const [a, b] = generateLeague(3);
    const whole = simulateGame(a, b, 77);
    const m = createMatch(a, b, 77, { events: true });
    let n = 0;
    while (m.tick()) n++;
    expect(m.result().home.pts).toBe(whole.home.pts);
    expect(m.result().away.pts).toBe(whole.away.pts);
    expect(n).toBeGreaterThan(100);
  });

  it('cambios y tiempos muertos: se aplican, se respetan los límites y se reconstruyen igual', () => {
    const [a, b] = generateLeague(4);
    const m = createMatch(a, b, 5, { events: true });
    for (let i = 0; i < 10; i++) m.tick();
    const out = m.players(0).find(p => p.onCourt)!.id;
    const inn = m.players(0).find(p => !p.onCourt)!.id;
    m.substitute(0, out, inn);
    expect(m.players(0).find(p => p.id === inn)!.onCourt).toBe(true);
    expect(() => m.substitute(0, inn, inn)).toThrow();
    m.timeout(0);
    m.timeout(0);
    expect(m.timeoutsLeft(0)).toBe(0);
    expect(() => m.timeout(0)).toThrow(/tiempos muertos/);
  });

  it('Continuar abre el directo del partido del jugador y al terminar se guarda y sigue la temporada', () => {
    const w = createWorld(8, 'Test', 'l1', realDatabase());
    chooseClub(w, 'uni');
    let r = advance(w, { live: true });
    let guard = 0;
    while (!r.live && guard++ < 10) {
      // Antes del partido siempre está la previa: se confirma y se sigue
      if (r.stop === 'preview') confirmPrematch(w);
      r = advance(w, { live: true });
    }
    expect(guard).toBeLessThan(10);
    expect(r.live).toBe(true);
    const fx = w.fixtures.find(f => f.id === w.live!.fixtureId)!;
    expect([fx.homeId, fx.awayId]).toContain('uni');
    // Mientras hay directo, Continuar no juega nada
    expect(advance(w, { live: true }).live).toBe(true);
    liveStep(w, 15);
    const v = liveView(w);
    const me = v.userSide === 0 ? v.home : v.away;
    const out = me.players.find(p => p.onCourt)!.id;
    const inn = me.players.find(p => !p.onCourt)!.id;
    liveAction(w, { type: 'sub', outId: out, inId: inn });
    liveAction(w, { type: 'timeout' });
    liveStep(w, 'period');
    // La reconstrucción da el mismo marcador que el directo guardado
    const before = rebuildLive(w.live!).score();
    expect(liveView(w).home.pts).toBe(before[0]);
    const final = rebuildLive(w.live!).runToEnd();
    const res = finishLive(w);
    expect(w.live).toBeUndefined();
    expect(fx.result).toBeTruthy();
    expect(fx.result!.home).toBe(final.home.pts);
    expect(res.userGameId).toBe(fx.result!.gameId);
    const game = w.games[fx.result!.gameId];
    expect((game.events as { text: string }[]).some(e => e.text.startsWith('Tiempo muerto de UNI'))).toBe(true);
    // Todos los partidos de ese día están jugados
    expect(w.fixtures.filter(f => f.date === fx.date).every(f => f.result)).toBe(true);
  });

  it('un partido a medias empezado con otro motor vuelve a la previa; con el mismo, sigue igual', () => {
    const w = createWorld(8, 'Test', 'l2', realDatabase());
    chooseClub(w, 'uni');
    let r = advance(w, { live: true });
    for (let k = 0; !r.live && k < 10; k++) { if (r.stop === 'preview') confirmPrematch(w); r = advance(w, { live: true }); }
    liveStep(w, 20);
    const same = migrate(structuredClone(w)), score = liveView(w).home.pts;
    expect(liveView(same).home.pts).toBe(score);
    const old = structuredClone(w);
    delete old.live!.engine;
    migrate(old);
    expect(old.live).toBeUndefined();
    expect(old.prematch?.confirmed ?? false).toBe(false);
    expect(old.news.some(n => n.title === 'El partido se repite desde el principio')).toBe(true);
    // Y se puede volver a jugar
    if (old.prematch) confirmPrematch(old);
    expect(advance(old, { live: true }).live).toBe(true);
  });
});
