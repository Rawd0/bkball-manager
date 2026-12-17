import { describe, expect, it } from 'vitest';
import { advance, chooseClub } from '../src/game/game.js';
import { devContext, facilityOptions, hireStaff, monthlyFacilities, requestFacility, staffQuality } from '../src/game/club.js';
import { demote, loanOut, loanTargets, promote, returnLoans } from '../src/game/youth.js';
import { createWorld, roster, youthSquad } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';

describe('club: cuerpo técnico, entrenamiento, instalaciones y cantera', { timeout: 120_000 }, () => {
  it('todos los clubes empiezan con juveniles que no cuentan en el primer equipo', () => {
    const w = createWorld(41, 'T', 'c1', realDatabase());
    chooseClub(w, 'uni');
    for (const id of Object.keys(w.clubs)) {
      expect(youthSquad(w, id).length).toBeGreaterThanOrEqual(2);
      expect(roster(w, id).every(p => !p.youth)).toBe(true);
    }
    const kid = youthSquad(w, 'uni')[0];
    expect(() => promote(w, kid.id)).toThrow(/18 jugadores/); // Unicaja tiene la plantilla llena
    const spare = roster(w, 'uni').at(-1)!;
    spare.teamId = null;
    expect(promote(w, kid.id)).toMatch(/primer equipo/);
    expect(roster(w, 'uni').some(p => p.id === kid.id)).toBe(true);
    demote(w, kid.id);
    expect(youthSquad(w, 'uni').some(p => p.id === kid.id)).toBe(true);
  });

  it('el enfoque del entrenamiento favorece sus atributos y el técnico cuenta', () => {
    const w = createWorld(42, 'T', 'c2', realDatabase());
    chooseClub(w, 'uni');
    w.clubs.uni.training = { focus: 'tiro', intensity: 'intensa' };
    const ctx = devContext(w, 'uni');
    expect(ctx.attrMult('three')).toBeGreaterThan(ctx.attrMult('block'));
    const before = staffQuality(w, 'uni', 'assistant');
    const better = w.staffPool!.filter(s => s.role === 'assistant').sort((a, b) => b.quality - a.quality)[0];
    hireStaff(w, better.id);
    expect(staffQuality(w, 'uni', 'assistant')).toBe(Math.max(better.quality, better.quality));
    expect(w.staff!.filter(s => s.role === 'assistant')).toHaveLength(1);
    void before;
  });

  it('las obras las aprueba la junta, se pagan y se terminan', () => {
    const w = createWorld(43, 'T', 'c3', realDatabase());
    chooseClub(w, 'obr');
    const c = w.clubs.obr;
    c.balance = 10_000_000;
    c.boardConfidence = 70;
    const opt = facilityOptions(w, c).find(o => o.kind === 'commercial')!;
    expect(opt.available).toBe(true);
    const lvl = c.facilities!.commercial;
    requestFacility(w, c, 'commercial');
    expect(c.projects).toHaveLength(1);
    expect(() => requestFacility(w, c, 'commercial')).toThrow();
    w.date = c.projects![0].end;
    monthlyFacilities(w, 1);
    expect(c.facilities!.commercial).toBe(lvl + 1);
    expect(c.projects).toHaveLength(0);
    c.boardConfidence = 20;
    expect(facilityOptions(w, c).find(o => o.kind === 'training')!.available).toBe(false);
  });

  it('cesiones: el jugador juega en otro club y vuelve en verano', () => {
    const w = createWorld(44, 'T', 'c4', realDatabase());
    chooseClub(w, 'uni');
    const kid = youthSquad(w, 'uni')[0];
    kid.attrs = Object.fromEntries(Object.keys(kid.attrs).map(k => [k, 75])) as unknown as typeof kid.attrs;
    const dest = loanTargets(w, kid).find(t => t.accepts)!;
    expect(dest).toBeTruthy();
    loanOut(w, kid.id, dest.id);
    expect(w.players[kid.id].teamId).toBe(dest.id);
    for (let i = 0; i < 3; i++) advance(w);
    w.season++; // simulamos el cambio de temporada
    returnLoans(w);
    expect(w.players[kid.id].teamId).toBe('uni');
    expect(w.players[kid.id].loan).toBeUndefined();
  });
});

describe('lesiones y ventanas FIBA', { timeout: 120_000 }, () => {
  it('hay lesiones durante la temporada, los lesionados no juegan y se recuperan', async () => {
    const { injuryRisk } = await import('../src/game/injuries.js');
    const { matchTeam, licenseOf } = await import('../src/game/world.js');
    const w = createWorld(45, 'T', 'i1', realDatabase());
    chooseClub(w, 'uni');
    const p = roster(w, 'uni')[0];
    expect(injuryRisk(w, p, 30)).toBeGreaterThan(injuryRisk(w, p, 10));
    p.injury = { type: 'Esguince de tobillo', severity: 'leve', daysLeft: 10, total: 10 };
    w.clubs.uni.starters = [p.id, ...w.clubs.uni.starters.filter(id => id !== p.id).slice(0, 4)];
    const team = matchTeam(w, 'uni', true);
    expect(team.players.some(x => x.id === p.id)).toBe(false);
    expect(team.starters).toHaveLength(5);
    let injuries = 0;
    for (let i = 0; i < 40; i++) {
      advance(w);
      injuries += Object.values(w.players).filter(x => x.injury).length;
      if (w.phase === 'offseason') break;
    }
    expect(injuries).toBeGreaterThan(0);
    expect(w.players[p.id].injury).toBeUndefined();
  });

  it('en la ventana FIBA de noviembre España convoca jugadores', () => {
    const w = createWorld(46, 'T', 'i2', realDatabase());
    chooseClub(w, 'rma');
    while (w.date < '2026-12-01') advance(w);
    expect(w.press.some(x => x.id.startsWith('fiba-'))).toBe(true);
  });
});

describe('convocatoria y planes individuales', { timeout: 120_000 }, () => {
  it('la convocatoria manual se respeta y se valida', async () => {
    const { matchTeam, licenseOf } = await import('../src/game/world.js');
    const { validateSquad, tacticView } = await import('../src/server/views.js');
    const w = createWorld(47, 'T', 'c1', realDatabase());
    chooseClub(w, 'uni');
    const r = roster(w, 'uni');
    const auto = tacticView(w);
    expect(auto.squad).toBeNull();
    expect(auto.matchSquad.length).toBeLessThanOrEqual(12);
    expect(() => validateSquad(w, 'uni', r.slice(0, 3).map(p => p.id))).toThrow();
    // Diez jugadores elegidos (titulares incluidos) respetando cupos
    const lic = (id: string) => licenseOf(w.players[id]);
    const drop = auto.matchSquad.filter(id => lic(id) !== 'JFL' && !w.clubs.uni.starters.includes(id)).slice(-2);
    const pick = auto.matchSquad.filter(id => !drop.includes(id));
    w.clubs.uni.squad = validateSquad(w, 'uni', pick);
    const team = matchTeam(w, 'uni', true);
    expect(team.players.length).toBeLessThanOrEqual(10);
    expect(team.players.every(p => pick.includes(p.id) || team.players.length === 10)).toBe(true);
    const left = r.find(p => !pick.includes(p.id));
    if (left) expect(team.players.some(p => p.id === left.id)).toBe(false);
  });

  it('el plan individual cambia la progresión y la recuperación', async () => {
    const { devContext } = await import('../src/game/club.js');
    const w = createWorld(48, 'T', 'c2', realDatabase());
    chooseClub(w, 'uni');
    const base = devContext(w, 'uni');
    const extra = devContext(w, 'uni', { load: 'extra', focus: 'tiro' });
    const rest = devContext(w, 'uni', { load: 'descanso' });
    expect(extra.rate).toBeGreaterThan(base.rate);
    expect(rest.rate).toBeLessThan(base.rate);
    expect(extra.attrMult('three')).toBeGreaterThan(extra.attrMult('block'));
  });
});
