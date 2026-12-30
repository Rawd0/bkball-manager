import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { chooseClub, advanceDay } from '../src/game/game.js';
import { activeLineup, createLineup, deleteLineup, lineupFor, lineupForMatch, lineupsOf, modestRivals, renameLineup, saveLineup, setActiveLineup, setLineupUse, spareLineup, summerLineups, useOf } from '../src/game/lineups.js';
import type { Fixture, World } from '../src/game/model.js';
import { setTeam } from '../src/game/rosters.js';
import { createWorld, licenseOf, matchTeam, roster } from '../src/game/world.js';
import { lineupsView } from '../src/server/lineupView.js';
import { tacticView } from '../src/server/views.js';

const make = (club = 'uni') => { const w = createWorld(61, 'T', 'l1', realDatabase()); chooseClub(w, club); return w; };
const mine = (w: World) => w.clubs[w.userClubId!];
const match = (w: World, ok: (f: Fixture) => boolean) => w.fixtures.find(f => !f.result && (f.homeId === w.userClubId || f.awayId === w.userClubId) && ok(f))!;

describe('listas de quinteto y convocatoria', { timeout: 120_000 }, () => {
  it('se crean, se cambian por separado, se renombran y se borran', () => {
    const w = make(), c = mine(w), first = [...c.starters];
    expect(lineupsOf(c).map(l => l.name)).toEqual(['Habitual']);
    const rot = createLineup(w, c, 'Rotación', 'rotacion');
    expect(activeLineup(c).id).toBe(rot.id);
    expect(c.starters).toHaveLength(5);
    expect(c.starters.some(id => first.includes(id))).toBe(false);
    // Lo que se cambia va a la elegida y no toca la otra
    const five = [...c.starters].reverse();
    saveLineup(w, c, five, null);
    setActiveLineup(w, c, 'l1');
    expect(c.starters).toEqual(first);
    setActiveLineup(w, c, rot.id);
    expect(c.starters).toEqual(five);
    expect(() => createLineup(w, c, 'rotación')).toThrow(/Ya tienes/);
    expect(() => createLineup(w, c, '  ')).toThrow(/nombre/);
    renameLineup(c, rot.id, 'Segunda unidad');
    expect(activeLineup(c).name).toBe('Segunda unidad');
    deleteLineup(w, c, rot.id);
    expect(c.starters).toEqual(first);
    expect(() => deleteLineup(w, c, 'l1')).toThrow(/al menos una/);
  });

  it('cada partido usa su lista: liga, rivales modestos y Europa; la elegida a mano manda', () => {
    const w = make(), c = mine(w);
    const weak = modestRivals(w, c).map(x => x.id);
    expect(weak.length).toBeGreaterThan(0);
    expect(weak).not.toContain('rma');
    const other = (f: Fixture) => (f.homeId === c.id ? f.awayId : f.homeId);
    const hard = match(w, f => (f.comp ?? 'liga') === 'liga' && !weak.includes(other(f)));
    const easy = match(w, f => (f.comp ?? 'liga') === 'liga' && weak.includes(other(f)));
    const euro = match(w, f => ['EL', 'EC', 'BCL'].includes(f.comp ?? 'liga'));
    expect([hard, easy, euro].map(f => useOf(w, c, f))).toEqual(['liga', 'modestos', 'europa']);
    const eur = createLineup(w, c, 'Europa', undefined, 'europa');
    expect(lineupFor(w, c, euro)).toMatchObject({ list: { id: eur.id }, why: 'asignada' });
    // Lo que no tiene lista propia lo juega la que no está asignada, aunque la que se ve sea la de Europa
    expect(spareLineup(c).id).toBe('l1');
    expect(lineupFor(w, c, hard)).toMatchObject({ list: { id: 'l1' }, why: 'resto' });
    const lig = createLineup(w, c, 'Liga', 'l1', 'liga');
    expect(lineupFor(w, c, easy).list.id).toBe(lig.id);          // sin lista de modestos, la de liga
    const rot = createLineup(w, c, 'Modestos', 'rotacion', 'modestos');
    expect(lineupFor(w, c, easy).list.id).toBe(rot.id);
    expect(lineupFor(w, c, hard).list.id).toBe(lig.id);
    c.lineupPick = { fixture: hard.id, list: eur.id };
    expect(lineupFor(w, c, hard)).toMatchObject({ list: { id: eur.id }, why: 'elegida' });
    lineupForMatch(w, easy);
    expect(c.starters).toEqual(rot.starters);
    expect(matchTeam(w, c.id, true).starters.filter(id => rot.starters.includes(id)).length).toBeGreaterThanOrEqual(4);
    // Al borrar una lista se quedan sin asignar sus partidos
    deleteLineup(w, c, rot.id);
    expect(c.lineupUse?.modestos).toBeUndefined();
    setLineupUse(c, 'liga', null);
    expect(lineupFor(w, c, easy).why).toBe('resto');
  });

  it('en la previa entra la lista asignada y se puede cambiar para ese partido', () => {
    const w = make(), c = mine(w);
    const lig = createLineup(w, c, 'De liga', 'rotacion', 'liga');
    setLineupUse(c, 'modestos', lig.id); setLineupUse(c, 'copa', lig.id); setLineupUse(c, 'europa', lig.id);
    setActiveLineup(w, c, 'l1');
    let stop = '';
    for (let i = 0; i < 80 && stop !== 'preview'; i++) stop = advanceDay(w, { live: true }).stop ?? '';
    expect(stop).toBe('preview');
    expect(activeLineup(c).id).toBe(lig.id);
    const v = lineupsView(w);
    expect(v.next).toMatchObject({ list: lig.id, why: 'asignada', now: true });
    c.lineupPick = { fixture: w.prematch!.fixtureId, list: 'l1' };
    setActiveLineup(w, c, 'l1');
    advanceDay(w, { live: true });
    expect(activeLineup(c).id).toBe('l1');
  });

  it('si un titular se marcha, ocupa su puesto el mejor y se avisa; en verano las listas del usuario se quedan', () => {
    const w = make(), c = mine(w);
    createLineup(w, c, 'Mía');
    const [a, ...rest] = c.starters;
    const swap = roster(w, c.id).find(p => !c.starters.includes(p.id))!;
    saveLineup(w, c, [a, ...rest.slice(0, 3), swap.id], [...new Set([a, ...rest, swap.id, ...matchTeam(w, c.id, true).players.map(p => p.id)])].slice(0, 12));
    const left = w.players[a];
    setTeam(left, null);
    summerLineups(w, c);
    expect(c.starters).toHaveLength(5);
    expect(c.starters.slice(1)).toEqual([...rest.slice(0, 3), swap.id]);
    expect(c.starters).not.toContain(a);
    expect(overall(w.players[c.starters[0]])).toBeGreaterThan(40);
    const view = lineupsView(w);
    expect(view.gone[0]).toMatchObject({ name: left.name, by: w.players[c.starters[0]].name });
    // El hueco del convocado que se va lo ocupa otro en el partido
    expect(matchTeam(w, c.id, true).players.length).toBeGreaterThanOrEqual(11);
  });

  it('una lista solo para Europa no tiene que cumplir los cupos de la liga', () => {
    const w = make('rma'), c = mine(w);
    expect(tacticView(w).rules.maxNonEu).toBeLessThan(99);
    createLineup(w, c, 'Europa', undefined, 'europa');
    const v = tacticView(w);
    expect(v.rules).toMatchObject({ maxNonEu: 99, minHomegrown: 0 });
    const ext = (q: boolean) => matchTeam(w, c.id, q).players.filter(p => licenseOf(w.players[p.id]) === 'EXT').length;
    expect(v.matchSquad.filter(id => licenseOf(w.players[id]) === 'EXT').length).toBe(ext(false));
    setLineupUse(c, 'liga', activeLineup(c).id);
    expect(tacticView(w).rules.maxNonEu).toBeLessThan(99);
  });
});
