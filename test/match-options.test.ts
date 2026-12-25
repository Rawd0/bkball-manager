import { singleLeagueDb } from './helpers.js';
import { describe, expect, it } from 'vitest';
import { createMatch, overall, simulateGame } from '../src/engine/engine.js';
import { generateLeague, generatePlayer } from '../src/engine/generator.js';
import { Rng } from '../src/engine/rng.js';
import { archetypeOf } from '../src/engine/shape.js';
import { legacyAcbAttributes, realDatabase } from '../src/data/realDatabase.js';
import { chooseClub, confirmPrematch, advance } from '../src/game/game.js';
import { liveAction, liveStep, liveView, rebuildLive, timeLeft, winProbability } from '../src/game/live.js';
import { convertLegacy, legacyOverall } from '../src/data/legacyAttributes.js';
import { reviseDatabase } from '../src/data/upgrade.js';
import { migrate } from '../src/game/migrate.js';
import { createWorld } from '../src/game/world.js';

describe('opciones de partido', { timeout: 180_000 }, () => {
  const [a, b] = generateLeague(3);
  const mean = (n: number, f: (i: number) => number) => { let s = 0; for (let i = 0; i < n; i++) s += f(i); return s / n; };

  it('el factor cancha ayuda al local y desaparece en pista neutral', () => {
    const [x] = generateLeague(9);
    const twin = { ...x, id: 'gemelo', players: x.players.map(p => ({ ...p, id: 'g' + p.id })), starters: x.starters.map(id => 'g' + id) };
    const margin = (homeEdge: number) => mean(500, i => { const g = simulateGame(x, twin, 40 + i, { events: false, homeEdge }); return g.home.pts - g.away.pts; });
    const home = margin(1.4), neutral = margin(0);
    expect(Math.abs(neutral)).toBeLessThan(1.8);
    expect(home).toBeGreaterThan(neutral + 1.8);
    expect(home).toBeLessThan(8);
  });

  it('cada jugada se guarda con su detalle para pintarla', () => {
    const g = simulateGame(a, b, 12);
    const shots = g.events.filter(e => e.d?.k === 'shot');
    const att = (l: typeof g.home) => l.players.reduce((s, p) => s + p.fg2a + p.fg3a, 0);
    expect(shots.length).toBe(att(g.home) + att(g.away));
    for (const e of shots) {
      expect(Math.abs(e.d!.x!)).toBeLessThanOrEqual(7.6);
      const dist = Math.hypot(e.d!.x!, e.d!.y! - 1.575);
      if (e.d!.shot === 'three') expect(dist).toBeGreaterThan(6.4); else expect(dist).toBeLessThan(6.4);
    }
    // Los puntos en la zona y los del banquillo no pasan del total
    for (const l of [g.home, g.away]) { expect(l.extra!.paint).toBeLessThan(l.pts); expect(l.extra!.bench).toBe(l.players.filter(p => !p.started).reduce((s, p) => s + p.pts, 0)); }
    expect(g.events.every(e => Math.abs(e.m ?? 0) <= 100)).toBe(true);
  });

  it('las voces desde la banda tienen espera, duran un rato y pierden fuerza', () => {
    const m = createMatch(a, b, 21, { coach: ['usuario', 'ia'] });
    for (let i = 0; i < 6; i++) m.tick();
    m.giveOrder(0, 'defensa');
    expect(m.order(0)?.kind).toBe('defensa');
    expect(() => m.giveOrder(0, 'animo')).toThrow(/espera/);
    for (let i = 0; i < 20; i++) m.tick();
    expect(m.order(0)).toBeNull();
    expect(m.orderWait(0)).toBe(0);
    m.giveOrder(0, 'calma');
    // «¡A correr!» acorta las posesiones
    const poss = (kind: 'correr' | 'calma') => mean(60, i => {
      const x = createMatch(a, b, 700 + i, { events: false, coach: ['usuario', 'ia'] });
      do { if (x.orderWait(0) === 0 && !x.done) x.giveOrder(0, kind); } while (x.tick());
      return x.result().home.possessions;
    });
    expect(poss('correr')).toBeGreaterThan(poss('calma') + 1);
  });

  it('dibujar una jugada en el tiempo muerto mejora el siguiente ataque', () => {
    const pts = (plan: 'jugada' | undefined) => mean(1500, i => {
      const m = createMatch(a, b, 3000 + i, { events: false, coach: ['usuario', 'usuario'] });
      while (m.ticks < 30 || m.ball !== 0 || m.clock === 0) m.tick();
      if (plan) m.timeout(0, plan);
      const before = m.score()[0];
      m.tick();
      return m.score()[0] - before;
    });
    expect(pts('jugada')).toBeGreaterThan(pts(undefined) + 0.08);
  });

  it('en la última posesión se puede buscar el triple o ir dentro', () => {
    const threes = (kind: 'triple' | 'dentro') => {
      let n = 0, all = 0;
      for (let i = 0; i < 400 && all < 60; i++) {
        const m = createMatch(a, b, 9000 + i, { coach: ['usuario', 'usuario'] });
        while (!m.done && !(m.period >= 4 && m.clock > 0 && m.clock <= 30 && m.ball === 0)) if (!m.tick()) break;
        if (m.done) continue;
        m.setFinalPlay(0, kind);
        const from = m.events.length;
        m.tick();
        const shot = m.events.slice(from).find(e => e.d?.k === 'shot' && e.teamId === a.id);
        if (!shot) continue;
        all++; if (shot.d!.shot === 'three') n++;
      }
      return n / all;
    };
    expect(threes('triple')).toBeGreaterThan(0.75);
    expect(threes('dentro')).toBeLessThan(0.15);
  });

  it('el banquillo de la máquina reacciona y un lesionado no vuelve a la pista', () => {
    let bench = 0;
    for (let i = 0; i < 25; i++) bench += simulateGame(a, b, i, {}).events.filter(e => e.d?.k === 'bench').length;
    expect(bench).toBeGreaterThan(40);
    const fragile = { ...a, mods: { injury: Object.fromEntries(a.players.map(p => [p.id, 0.4])) } };
    let seen = 0;
    for (let i = 0; i < 20; i++) {
      const m = createMatch(fragile, b, i, {});
      while (m.tick()) for (const p of m.players(0)) if (p.hurt && p.onCourt && m.events.at(-1)?.d?.k !== 'injury') { /* sale en el siguiente balón muerto */ }
      const g = m.result();
      seen += g.injuries?.length ?? 0;
      for (const id of g.injuries ?? []) {
        const at = g.events.findIndex(e => e.d?.k === 'injury' && e.d.p === id);
        expect(g.events.slice(at + 1).some(e => e.d?.k === 'sub' && e.d.p === id)).toBe(false);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('probabilidad de victoria coherente', () => {
    expect(winProbability(0, 2400, 0)).toBeCloseTo(0.5, 2);
    expect(winProbability(10, 600, 0)).toBeGreaterThan(0.9);
    expect(winProbability(3, 10, 0)).toBeGreaterThan(winProbability(3, 600, 0));
    expect(winProbability(-1, 0, 5)).toBe(0);
  });

  it('en los descansos cuenta el cuarto que está por empezar', () => {
    const m = createMatch(a, b, 5, {}), breaks: number[] = [];
    expect(timeLeft(m)).toBe(2400);
    while (m.tick()) if (m.clock === 0 && !m.done) breaks.push(timeLeft(m));
    expect(breaks.slice(0, 3)).toEqual([1800, 1200, 600]);
    expect(timeLeft(m)).toBe(0);
  });

  it('en el directo se dan órdenes, instrucciones y se para en la última posesión decisiva', () => {
    const w = createWorld(8, 'Test', 'opc', realDatabase());
    chooseClub(w, 'uni');
    let r = advance(w, { live: true });
    for (let k = 0; !r.live && k < 10; k++) { if (r.stop === 'preview') confirmPrematch(w); r = advance(w, { live: true }); }
    liveStep(w, 8);
    liveAction(w, { type: 'order', kind: 'defensa' });
    const v = liveView(w);
    expect(v.orders.active?.kind).toBe('defensa');
    expect(v.crowd.edge).toBeGreaterThan(0.4);
    const mine = v.userSide === 0 ? v.home : v.away;
    liveAction(w, { type: 'ins', playerId: mine.players[0].id, ins: { shots: 1 } });
    liveAction(w, { type: 'timeout', plan: 'descanso' });
    expect(liveView(w).instructions[mine.players[0].id]).toEqual({ shots: 1 });
    // Con semillas distintas, alguna acaba en final apretado: el directo se para antes de la posesión
    let stopped = false;
    for (let s = 0; s < 60 && !stopped; s++) {
      w.live = { ...w.live!, seed: 1000 + s, ticks: 0, actions: [], askedAt: undefined };
      for (let k = 0; k < 400; k++) {
        const m = liveStep(w, 5);
        const x = liveView(w, m);
        if (x.moment) {
          stopped = true;
          expect(x.moment.clock).toBeLessThanOrEqual(35);
          liveAction(w, x.moment.attack ? { type: 'final', kind: 'ultimo' } : { type: 'stand', kind: 'triple' });
          expect(liveStep(w, 1).ticks).toBe(m.ticks + 1);
          break;
        }
        if (m.done) break;
      }
    }
    expect(stopped).toBe(true);
    expect(rebuildLive(w.live!).ticks).toBe(w.live!.ticks);
  });
});

describe('atributos realistas', () => {
  const db = realDatabase();
  const by = (n: string) => db.players.find(p => p.name === n)!;

  it('los jugadores reales tienen el perfil que se ve en sus estadísticas', () => {
    const tavares = by('Edy Tavares'), punter = by('Kevin Punter'), campazzo = by('Facu Campazzo');
    expect(tavares.attrs.three).toBeLessThan(15);
    expect(tavares.attrs.block).toBeGreaterThan(80);
    expect(tavares.attrs.interiorDef).toBeGreaterThan(75);
    expect(punter.attrs.three).toBeGreaterThan(80);
    expect(punter.attrs.block).toBeLessThan(25);
    expect(campazzo.attrs.passing).toBeGreaterThan(85);
    expect(campazzo.attrs.offReb).toBeLessThan(35);
    // Tendencias: un pívot no tira triples
    expect(tavares.tend!.three).toBeLessThan(0.05);
    // Todo dentro de la escala
    for (const p of db.players) for (const v of Object.values(p.attrs)) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(99); }
  });

  it('las posiciones están equilibradas y hay especialistas de verdad', () => {
    const top = [...db.players].sort((a, b) => overall(b) - overall(a)).slice(0, 40);
    for (const pos of [1, 2, 3, 4, 5]) expect(top.filter(p => p.position === pos).length).toBeGreaterThanOrEqual(4);
    // El tiro de tres separa a los que tiran de los que no
    const threes = db.players.map(p => p.attrs.three);
    expect(threes.filter(v => v < 20).length).toBeGreaterThan(25);
    expect(threes.filter(v => v > 70).length).toBeGreaterThan(15);
  });

  it('los jugadores inventados también tienen estilo y nivel coherentes', () => {
    const rng = new Rng(4);
    const list = Array.from({ length: 200 }, () => generatePlayer(rng, 5, 60));
    expect(list.reduce((s, p) => s + overall(p), 0) / 200).toBeGreaterThan(66);
    expect(list.reduce((s, p) => s + overall(p), 0) / 200).toBeLessThan(70);
    expect(new Set(list.map(p => archetypeOf(5, p.attrs))).size).toBe(4);
    expect(list.filter(p => p.attrs.ballHandling > 35).length).toBeLessThan(5);
  });

  it('una partida antigua pasa a los atributos nuevos sin perder su progreso', () => {
    const w = createWorld(5, 'T', 'rev', singleLeagueDb());
    chooseClub(w, 'uni');
    // Como estaba en las versiones anteriores: atributos de entonces, y Tavares con 6 puntos ganados en defensa interior
    const old = legacyAcbAttributes();
    for (const p of Object.values(w.players)) if (old.has(p.id)) { p.attrs = { ...old.get(p.id)! }; delete p.tend; }
    const tavares = Object.values(w.players).find(x => x.name === 'Edy Tavares')!;
    tavares.attrs.three += 6;
    w.schema = 14;
    w.live = { fixtureId: 'x' } as never;
    migrate(w);
    expect(w.schema).toBeGreaterThanOrEqual(15);
    expect(w.live).toBeUndefined();
    expect(tavares.attrs.block).toBe(by('Edy Tavares').attrs.block);
    expect(tavares.attrs.three).toBe(by('Edy Tavares').attrs.three + 6);
    expect(tavares.tend!.three).toBeLessThan(0.05);
    expect(w.news.some(n => /Atributos nuevos/.test(n.title) && n.important)).toBe(true);
    // Los inventados conservan su nivel, pero con el perfil de su puesto
    const rng = new Rng(3);
    const p = generatePlayer(rng, 5, 60);
    const noisy = { ...p.attrs, ballHandling: 45, three: 45, passing: 50 };
    const next = convertLegacy(5, noisy);
    expect(Math.abs(overall({ ...p, attrs: next }) - legacyOverall(5, noisy))).toBeLessThan(1.5);
    expect(next.ballHandling).toBeLessThan(noisy.ballHandling);
  });

  it('una base de datos antigua se pone al día una sola vez y conserva los retoques', () => {
    const old = legacyAcbAttributes();
    const base = { ...db, attrsVersion: undefined, players: db.players.map(p => ({ ...p, tend: undefined, attrs: { ...old.get(p.id)! } })) };
    base.players[0].attrs.clutch = Math.min(99, base.players[0].attrs.clutch + 10);
    const next = reviseDatabase(base);
    expect(next.attrsVersion).toBe(2);
    expect(next.players[0].attrs.clutch).toBe(Math.min(99, db.players[0].attrs.clutch + 10));
    expect(next.players[5].attrs).toEqual(db.players[5].attrs);
    expect(reviseDatabase(next)).toBe(next);
  });
});
