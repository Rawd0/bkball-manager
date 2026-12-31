import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { chooseClub } from '../src/game/game.js';
import type { PlayerRecord, World } from '../src/game/model.js';
import { outlookOf, outlookText, reviewProjections } from '../src/game/projection.js';
import { createWorld, roster, youthSquad } from '../src/game/world.js';
import { playerDetail } from '../src/server/views.js';

const start = (seed = 41): World => { const w = createWorld(seed, 'T', 'pj', realDatabase()); chooseClub(w, 'uni'); w.date = `${w.season + 1}-01-01`; return w; };
const line = (p: PlayerRecord, pir: number, min = 25) => { Object.assign(p.stats, { gp: 15, min: min * 15, pir: pir * 15 }); p.lines = {}; };
/** Una liga en marcha: todos rinden según su nivel, con sus altibajos */
const play = (w: World) => { let i = 0; for (const p of Object.values(w.players)) if (p.teamId && !p.youth) line(p, overall(p) / 5 + ((i++ * 7) % 9) - 4, 12 + (i % 15)); };

describe('revisión de la proyección', () => {
  it('quien rinde por encima de su nivel apunta más alto que quien rinde por debajo', () => {
    const run = (pir: number) => { const w = start(); play(w); const p = Object.values(w.players).find(x => x.teamId === 'val' && x.age <= 23 && !x.youth && x.potential - overall(x) > 5) ?? Object.values(w.players).find(x => x.teamId && !x.youth && x.age <= 22 && x.potential - overall(x) > 6)!; line(p, pir); const old = p.potential; reviewProjections(w, 'enero'); return p.potential - old; };
    expect(run(26)).toBeGreaterThan(run(-2) + 1);
  });
  it('no crea talento: lo que suben unos lo bajan otros, y nadie queda por debajo de lo que ya es', () => {
    const w = start(); play(w);
    const all = Object.values(w.players), before = new Map(all.map(p => [p.id, p.potential])), sum = () => all.reduce((s, p) => s + p.potential, 0), total = sum();
    reviewProjections(w, 'enero');
    expect(Math.abs(sum() - total)).toBeLessThan(all.length * 0.02);
    for (const p of all) {
      expect(p.potential).toBeGreaterThanOrEqual(Math.min(before.get(p.id)!, overall(p)) - 0.11);
      if (p.age > 25) expect(p.potential).toBe(before.get(p.id));
    }
    expect(all.some(p => p.potential > before.get(p.id)! + 2)).toBe(true);
    expect(all.some(p => p.potential < before.get(p.id)! - 2)).toBe(true);
  });
  it('por muchas revisiones que pasen, nadie se aleja demasiado de donde empezó', () => {
    const w = start(); play(w);
    for (let i = 0; i < 12; i++) { w.season++; reviewProjections(w, i % 2 ? 'verano' : 'enero'); }
    for (const p of Object.values(w.players)) if (p.firstPotential !== undefined) { expect(Math.abs(p.potential - p.firstPotential)).toBeLessThan(21); expect(p.potential).toBeLessThanOrEqual(96); }
  });
  it('una lesión larga frena', () => {
    const run = (hurt: boolean) => { const w = start(); play(w); const p = youthSquad(w, 'uni').sort((a, b) => b.potential - overall(b) - a.potential + overall(a))[0]; if (hurt) p.injuries = [{ type: 'Rodilla', severity: 'grave', from: `${w.season}-08-25`, days: 200 }]; const old = p.potential; reviewProjections(w, 'enero'); return p.potential - old; };
    expect(run(true)).toBeLessThan(run(false));
  });
  it('se ve una horquilla que contiene el techo, más estrecha con mejores técnicos y con la edad', () => {
    const w = start(), kids = youthSquad(w, 'uni'), staff = (q: number) => { w.staff = [{ id: 's', name: 'S', role: 'youth', quality: q, salary: 1 } as never]; };
    const width = () => kids.reduce((s, p) => { const o = outlookOf(w, p); return s + o.hi - o.lo; }, 0);
    staff(20); const fine = width(); staff(2); expect(width()).toBeGreaterThan(fine);
    for (const p of kids) { const o = outlookOf(w, p), pot = Math.round(p.potential / 5); expect(o.lo).toBeLessThanOrEqual(Math.max(pot, Math.round(overall(p) / 5))); expect(o.hi).toBeGreaterThanOrEqual(Math.min(pot, 19)); }
    const young = { ...kids[0], age: 17 }, older = { ...kids[0], age: 25 }, a = outlookOf(w, young), b = outlookOf(w, older);
    expect(b.hi - b.lo).toBeLessThan(a.hi - a.lo);
    expect(outlookText(w, { ...kids[0], age: 31 })).toBe('Ha tocado techo');
  });
  it('avisa en el buzón, lo apunta en la ficha y repetirla da lo mismo', () => {
    const w = start(); play(w);
    const again = structuredClone(w);
    reviewProjections(w, 'enero'); reviewProjections(again, 'enero');
    expect(w.news[0].title).toContain('Revisión de proyecciones');
    expect(w.news[0].links!.length).toBeGreaterThan(0);
    const young = [...roster(w, 'uni'), ...youthSquad(w, 'uni')].filter(p => p.age <= 25);
    for (const p of young) expect(again.players[p.id].potential).toBe(p.potential);
    const v = playerDetail(w, young[0]) as unknown as { outlook: { changes: unknown[] }; potential: string };
    expect(v.outlook.changes).toHaveLength(1);
    expect(JSON.stringify(v)).not.toContain('firstPotential');
  });
});
