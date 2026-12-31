import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { generateLeague, simulateGame } from '../src/engine/index.js';
import { careerOf } from '../src/game/career.js';
import { coachesSummer, coachOf, styleTags, syncCoaches } from '../src/game/coaches.js';
import { chooseClub } from '../src/game/game.js';
import { matchReport } from '../src/game/matchReport.js';
import { migrate } from '../src/game/migrate.js';
import { authority, rivalTactic } from '../src/game/rival.js';
import { addDays } from '../src/game/dates.js';
import { createWorld } from '../src/game/world.js';
import type { GameResult } from '../src/engine/types.js';
import type { World } from '../src/game/model.js';

const start = (seed = 31): World => { const w = createWorld(seed, 'T', 'e', realDatabase()); chooseClub(w, 'uni'); return w; };

describe('informe del partido', () => {
  const clubs = generateLeague(12);
  const games = Array.from({ length: 24 }, (_, i) => simulateGame(clubs[i % 18], clubs[(i + 5) % 18], 100 + i, { events: true }));
  it('las cuatro partidas suman la diferencia, desde los dos lados', () => {
    for (const g of games) for (const side of [0, 1] as const) {
      const r = matchReport(g, side)!, margin = (g.home.pts - g.away.pts) * (side ? -1 : 1);
      expect(r.factors.reduce((s, f) => s + f.pts, 0)).toBe(margin);
      expect(r.headline.startsWith(margin > 0 ? 'Se ganó' : 'Se perdió')).toBe(true);
      if (r.good) { expect(r.good.us).toBeGreaterThan(r.good.them); expect(r.good.to - r.good.from).toBeLessThanOrEqual(6.01); expect(r.good.five).toHaveLength(5); }
      if (r.bad) expect(r.bad.them).toBeGreaterThan(r.bad.us);
      expect(r.tip.text).toBeTruthy();
    }
  });
  it('los quintetos cuadran con el partido', () => {
    for (const g of games) for (const t of [g.home, g.away]) {
      const l = Object.values(t.fives!), sum = (k: 's' | 'pf' | 'n') => l.reduce((s, f) => s + f[k], 0);
      expect(sum('pf')).toBe(t.pts);
      expect(sum('n')).toBe(t.possessions);
      expect(Math.round(sum('s'))).toBe(2400 + Math.max(0, g.periods - 4) * 300);
      expect(Object.keys(t.fives!).every(k => k.split('|').length === 5)).toBe(true);
    }
  });
  it('sin jugada a jugada no se inventa nada', () => {
    expect(matchReport({ ...games[0], events: [] } as GameResult, 0)).toBeNull();
  });
});

describe('entrenadores rivales', () => {
  it('todos los clubes menos el tuyo tienen uno, y los de verdad están en su sitio', () => {
    const w = start();
    for (const id of Object.keys(w.clubs)) expect(!!coachOf(w, id)).toBe(id !== 'uni');
    expect(coachOf(w, 'rma')!.name).toBe('Pedro Martínez');
    expect(w.coaches!.find(c => c.name === 'Txus Vidorreta')!.clubId).toBeNull();
    expect(new Set(w.coaches!.map(c => c.name)).size).toBe(w.coaches!.length);
    for (const c of w.coaches!) expect(styleTags(c).length).toBeGreaterThan(0);
  });
  it('su manera de jugar se nota y se va con él', () => {
    const w = start(), c = coachOf(w, 'rma')!, base = w.clubs.rma.tactic;
    Object.assign(c.style, { pace: 0.8, pnr: 'blitz', flex: 0.1 });
    const fast = rivalTactic(w, 'rma', 'uni', w.date, base);
    c.style.pace = 0.2;
    const slow = rivalTactic(w, 'rma', 'uni', w.date, base);
    expect(fast.pace).toBeGreaterThan(slow.pace + 0.3);
    expect(fast.pnrCoverage).toBe('blitz');
    c.clubId = 'bar'; coachOf(w, 'bar')!.clubId = null; c.clubId = 'bar';
    expect(rivalTactic(w, 'bar', 'uni', w.date, w.clubs.bar.tactic).pnrCoverage).toBe('blitz');
  });
  it('recién llegado manda menos que con meses en el club', () => {
    const w = start(), c = coachOf(w, 'val')!;
    c.since = w.date;
    expect(authority(w, c, w.date)).toBeLessThan(authority(w, c, addDays(w.date, 80)));
  });
  it('si pierde con un rival, cambia algo para el siguiente partido', () => {
    const w = start(), c = coachOf(w, 'bkn')!, [a, b] = [addDays(w.date, 40), addDays(w.date, 43)];
    Object.assign(c.style, { flex: 0.8, pnr: 'drop' });
    const p = { fg2a: 10, fg3a: 6, fg3m: 3 };
    const box = { home: { pts: 95, players: Array(5).fill(p), extra: { paint: 20 } }, away: { pts: 80, players: [p] } };
    w.games.zz = { id: 'zz', date: a, homeId: 'uni', awayId: 'bkn', box };
    w.fixtures.push({ id: 'zz', comp: 'liga', phase: 'playoff', round: 1, date: a, homeId: 'uni', awayId: 'bkn', result: { home: 95, away: 80, gameId: 'zz', ot: false } });
    const t = rivalTactic(w, 'bkn', 'uni', b, w.clubs.bkn.tactic);
    expect(t.defFocus).toBe('negar_triple');
    expect(t.pnrCoverage).toBe('hedge');
    c.style.flex = 0.1;
    expect(rivalTactic(w, 'bkn', 'uni', b, w.clubs.bkn.tactic).defFocus).not.toBe('negar_triple');
  });
  it('en verano los banquillos libres se ocupan, y una partida antigua recibe los suyos', () => {
    const w = start(), before = coachOf(w, 'gir')!.id;
    careerOf(w).openings = [{ clubId: 'gir' }, { clubId: 'man' }];
    coachesSummer(w);
    expect(coachOf(w, 'gir')!.id).not.toBe(before);
    expect(coachOf(w, 'man')).toBeTruthy();
    delete w.coaches; w.schema = 25;
    const m = migrate(w);
    expect(Object.keys(m.clubs).filter(id => id !== 'uni').every(id => coachOf(m, id))).toBe(true);
    syncCoaches(m);
    expect(m.coaches!.filter(c => c.clubId).length).toBe(Object.keys(m.clubs).length - 1);
  });
});
