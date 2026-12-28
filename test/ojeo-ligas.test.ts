// Ojeo de ligas y competiciones, y estadísticas por competición (0.36)
import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { chooseClub, advance } from '../src/game/game.js';
import { rebuildLines } from '../src/game/lines.js';
import { completeSquad, missingPlayers } from '../src/game/market.js';
import { migrate } from '../src/game/migrate.js';
import { compOf } from '../src/game/season.js';
import { assignScout, knowledgeOf, queuedAssignments, scoutingDays, scoutTargets, targetPlayers } from '../src/game/scouting.js';
import { createWorld } from '../src/game/world.js';
import { statsView } from '../src/server/statsView.js';
import { leadersView, scoutingView } from '../src/server/views.js';

const start = (seed: number) => { const w = createWorld(seed, 'T', 'ol' + seed, realDatabase()); chooseClub(w, 'uni'); w.liveMode = 'off'; return w; };

describe('ojeo de ligas y competiciones', { timeout: 120_000 }, () => {
  it('se puede mandar a cualquier liga o competición y no dos veces a la misma', () => {
    const w = start(701), ids = scoutTargets(w).map(t => t.id);
    for (const id of ['acb', 'feb', 'ita', 'ger', 'fra', 'gre', 'tur', 'feb2', 'EL', 'EC', 'BCL']) expect(ids).toContain(id);
    expect(scoutTargets(w).find(t => t.id === 'ita')!.country).toBe('Italia');
    assignScout(w, undefined, 'league', 'EL');
    expect(() => assignScout(w, undefined, 'league', 'EL')).toThrow('Ya hay un ojeador');
    expect(() => assignScout(w, undefined, 'league', 'nba')).toThrow();
  });

  it('a mitad manda primeras impresiones y al final un informe con motivos; se aprende algo de todos', () => {
    const w = start(702), a = assignScout(w, undefined, 'league', 'EL', undefined, true), all = targetPlayers(w, 'EL');
    const avg = () => all.reduce((s, p) => s + knowledgeOf(w, p), 0) / all.length, k0 = avg();
    expect(all.every(p => p.teamId !== 'uni')).toBe(true);
    scoutingDays(w, Math.ceil(a.days / 2));
    expect(w.news[0].title).toContain('Primeras impresiones');
    const k1 = avg();
    expect(k1).toBeGreaterThan(k0);
    scoutingDays(w, a.days);
    const r = w.scoutReports![0];
    expect([r.kind, r.targetId]).toEqual(['league', 'EL']);
    expect(r.results!.length).toBeGreaterThan(2);
    expect(r.results!.length).toBeLessThanOrEqual(10);
    for (const x of r.results!) {
      expect(all.some(p => p.id === x.playerId)).toBe(true);
      expect(x.note!.length).toBeGreaterThan(5);
      expect(knowledgeOf(w, w.players[x.playerId])).toBeGreaterThanOrEqual(50);
    }
    expect(avg()).toBeGreaterThan(k1);
    // Se queda allí: el siguiente informe trae sobre todo nombres nuevos
    const again = w.assignments!.find(x => x.kind === 'league')!;
    expect([again.targetId, again.repeat]).toEqual(['EL', true]);
    const first = new Set(r.results!.map(x => x.playerId));
    scoutingDays(w, again.days);
    expect(w.scoutReports![0].results!.filter(x => !first.has(x.playerId)).length).toBeGreaterThan(w.scoutReports![0].results!.length / 2);
    const v = scoutingView(w);
    expect(v.reports[0].targetName).toBe('Euroliga');
    expect(v.leagues.find(l => l.id === 'EL')!.busy).toBe(true);
  });

  it('lo que espera en la cola va antes que seguir en la misma liga', () => {
    const w = start(703);
    w.scouts = w.scouts!.slice(0, 1);
    const a = assignScout(w, undefined, 'league', 'acb', undefined, true);
    assignScout(w, undefined, 'club', 'rma');
    scoutingDays(w, a.days);
    expect(w.assignments!.find(x => x.scoutId)!.kind).toBe('club');
    expect(queuedAssignments(w).map(x => x.kind)).toEqual(['league']);
  });
});

describe('estadísticas por competición', { timeout: 240_000 }, () => {
  const w = start(704);
  for (let i = 0; i < 400 && w.date < '2026-12-20'; i++) { w.clubs.uni.boardConfidence = 80; if (missingPlayers(w)) completeSquad(w); advance(w); }

  it('los puntos de los jugadores suman los de los marcadores en todas, también entre clubes de fuera', () => {
    for (const id of ['acb', 'feb', 'EL', 'EC', 'BCL']) {
      const v = statsView(w, id), played = w.fixtures.filter(f => f.result && (compOf(f) === 'liga' ? (f.league ?? 'acb') : compOf(f)) === id);
      expect(v.comp).toBe(id);
      expect(played.length).toBeGreaterThan(20);
      expect(v.rows.reduce((s, r) => s + r.pts, 0)).toBe(played.reduce((s, f) => s + f.result!.home + f.result!.away, 0));
      for (const r of v.rows) { expect(r.reb).toBe(r.oreb + r.dreb); expect(r.gs!).toBeLessThanOrEqual(r.gp); }
    }
    // Y las de liga, con el total de siempre de cada jugador
    for (const p of Object.values(w.players)) expect(Object.entries(p.lines ?? {}).filter(([k]) => k.startsWith('acb') || k.startsWith('feb')).reduce((s, [, l]) => s + l.pts, 0)).toBe(p.stats.pts);
    const v = statsView(w, 'acb'), best = [...v.rows].filter(r => r.gp >= 3).sort((a, b) => b.pts / b.gp - a.pts / a.gp)[0];
    expect(leadersView(w, 'acb').pts[0].value).toBe(Math.round((best.pts / best.gp) * 10) / 10);
  });

  it('una partida anterior las recupera de las fichas guardadas', () => {
    const old = structuredClone(w), before = statsView(w, 'acb').rows.map(r => [r.id, r.gp, r.pts, r.pm]);
    for (const p of Object.values(old.players)) delete p.lines;
    old.schema = 20;
    const m = migrate(old);
    expect(statsView(m, 'acb').rows.map(r => [r.id, r.gp, r.pts, r.pm])).toEqual(before);
    const feb = statsView(m, 'feb'), el = statsView(m, 'EL');
    // De otra liga solo queda el total de quien sigue en ella
    expect(feb.partial).toBe(true);
    expect(feb.rows.reduce((s, r) => s + r.pts, 0)).toBeGreaterThan(statsView(w, 'feb').rows.reduce((s, r) => s + r.pts, 0) * 0.94);
    // Los partidos de Europa entre clubes de otros países se completan desde la 0.38 (ligas-fuera.test.ts)
    expect(el.missing).toBe(0);
    expect(el.rows.reduce((s, r) => s + r.pts, 0)).toBe(statsView(w, 'EL').rows.reduce((s, r) => s + r.pts, 0));
    rebuildLines(m);
    expect(statsView(m, 'acb').rows).toHaveLength(before.length);
  });
});
