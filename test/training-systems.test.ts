import { describe, expect, it } from 'vitest';
import { createMatch, simulateGame } from '../src/engine/engine.js';
import { defaultTactic, generateTeam } from '../src/engine/generator.js';
import { Rng } from '../src/engine/rng.js';
import type { Team } from '../src/engine/types.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { chooseClub } from '../src/game/game.js';
import { createWorld, roster } from '../src/game/world.js';
import { NEW_FAM, activeSystem, createSystem, deleteSystem, editSystem, engineTactic, famOf, famTraining, isNewcomer, setActiveSystem, setGamePlan, systemsOf } from '../src/game/systems.js';
import { PRESETS, cleanWeek, dayIndex, saveTemplate, sessionOn, templateById, trainingDay } from '../src/game/training.js';
import { matchTeamWithState } from '../src/game/dynamics.js';
import { addDays } from '../src/game/dates.js';

describe('plan semanal de entrenamiento', { timeout: 120_000 }, () => {
  it('el modo automático recupera tras el partido y prepara la víspera; los días de partido no hay sesión', () => {
    const w = createWorld(81, 'T', 't1', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni;
    const f = w.fixtures.filter(x => x.homeId === 'uni' || x.awayId === 'uni').sort((a, b) => a.date.localeCompare(b.date))[3];
    expect(sessionOn(w, c, f.date)).toBeNull();
    const after = addDays(f.date, 1);
    if (!w.fixtures.some(x => x.date === after && (x.homeId === 'uni' || x.awayId === 'uni'))) expect(sessionOn(w, c, after)!.session).toBe('recuperacion');
    const before = addDays(f.date, -1);
    if (!w.fixtures.some(x => [before, addDays(before, -1)].includes(x.date) && (x.homeId === 'uni' || x.awayId === 'uni'))) expect(sessionOn(w, c, before)!.session).toBe('partido');
  });

  it('cada día tiene la sesión que elijas, y se guardan y aplican plantillas', () => {
    const w = createWorld(82, 'T', 't2', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni;
    c.week = cleanWeek(Array.from({ length: 7 }, (_, i) => ({ session: i === 2 ? 'tiro' : 'descanso', intensity: i === 2 ? 'intensa' : 'normal' })));
    // Un miércoles sin partido
    let d = w.date;
    while (dayIndex(d) !== 2 || w.fixtures.some(x => x.date === d && (x.homeId === 'uni' || x.awayId === 'uni'))) d = addDays(d, 1);
    expect(sessionOn(w, c, d)).toMatchObject({ session: 'tiro', intensity: 'intensa' });
    const t = saveTemplate(c, 'Mi semana', c.week);
    c.week = cleanWeek(PRESETS[0].days);
    c.week = cleanWeek(templateById(c, t.id)!.days);
    expect(c.week[2].session).toBe('tiro');
    expect(() => cleanWeek([1, 2])).toThrow();
  });

  it('preparar el partido da un plus de cohesión ese día', () => {
    const w = createWorld(83, 'T', 't3', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni;
    const f = w.fixtures.filter(x => x.homeId === 'uni' || x.awayId === 'uni').sort((a, b) => a.date.localeCompare(b.date))[0];
    c.week = cleanWeek(Array.from({ length: 7 }, () => ({ session: 'partido', intensity: 'normal' })));
    trainingDay(w, addDays(f.date, -2));
    trainingDay(w, addDays(f.date, -1));
    expect(c.prep?.date).toBe(f.date);
    w.date = f.date;
    expect(matchTeamWithState(w, 'uni').mods?.prep).toBeGreaterThan(0.5);
  });
});

describe('sistemas y dominio', { timeout: 120_000 }, () => {
  it('un fichaje llega sin conocer los sistemas y los aprende entrenando', () => {
    const w = createWorld(84, 'T', 't4', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni;
    const sys = activeSystem(c).id;
    const vet = roster(w, 'uni')[0];
    expect(famOf(vet, 'uni', sys)).toBeGreaterThan(40);
    const p = roster(w, 'rma')[0];
    p.teamId = 'uni';
    expect(isNewcomer(p)).toBe(true);
    expect(famOf(p, 'uni', sys)).toBe(NEW_FAM);
    for (let i = 0; i < 10; i++) famTraining(w, 'uni', 1.5, 0.6);
    expect(famOf(p, 'uni', sys)).toBeGreaterThan(NEW_FAM + 5);
    expect(isNewcomer(p)).toBe(false);
  });

  it('se crean, activan y borran sistemas; el plan de partido solo acepta sistemas existentes', () => {
    const w = createWorld(85, 'T', 't5', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni;
    const s2 = createSystem(w, c, 'Remontada');
    expect(systemsOf(c).length).toBe(2);
    const p = roster(w, 'uni')[0];
    expect(famOf(p, 'uni', s2.id)).toBe(famOf(p, 'uni', 's1'));
    const loss = editSystem(w, c, s2.id, { ...s2.tactic, pace: 1, shotBias: 1, plays: { isolation: 100 } });
    expect(loss).toBeGreaterThan(10);
    expect(famOf(p, 'uni', s2.id)).toBeLessThan(famOf(p, 'uni', 's1'));
    setActiveSystem(w, c, s2.id);
    expect(c.tactic.id).toBe(s2.id);
    setGamePlan(c, [{ when: 'perdiendo', margin: 10, fromPeriod: 3, systemId: 's1' }, { when: 'ganando', margin: 5, fromPeriod: 1, systemId: 'nope' }]);
    expect(c.gamePlan!.length).toBe(1);
    deleteSystem(w, c, 's1');
    expect(c.gamePlan!.length).toBe(0);
    expect(() => deleteSystem(w, c, s2.id)).toThrow();
  });

  it('probar un cambio y deshacerlo antes de entrenar no cuesta dominio', () => {
    const w = createWorld(86, 'T', 't6', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni, s = systemsOf(c)[0], p = roster(w, 'uni')[0], orig = structuredClone(s.tactic), start = famOf(p, 'uni', s.id);
    const lost = editSystem(w, c, s.id, { ...orig, defense: 'zona23' });
    expect(lost).toBeGreaterThan(10);
    // Pasar de una zona a otra cuesta lo mismo, no se suma
    expect(editSystem(w, c, s.id, { ...orig, defense: 'zona32' })).toBe(0);
    expect(famOf(p, 'uni', s.id)).toBe(start - lost);
    expect(editSystem(w, c, s.id, orig)).toBe(-lost);
    expect(famOf(p, 'uni', s.id)).toBe(start);
    // Cuando ya se ha entrenado así, volver atrás sí cuesta
    editSystem(w, c, s.id, { ...orig, defense: 'zona23' });
    famTraining(w, 'uni', 1, 0.2);
    const trained = famOf(p, 'uni', s.id);
    expect(trained).toBeGreaterThan(start - lost);
    expect(editSystem(w, c, s.id, orig)).toBeGreaterThan(10);
    expect(famOf(p, 'uni', s.id)).toBeLessThan(trained);
  });
});

describe('opciones de partido', { timeout: 120_000 }, () => {
  const teams = (seed: number): [Team, Team] => {
    const rng = new Rng(seed);
    return [generateTeam(rng, 'A', 'AAA', 62), generateTeam(rng, 'B', 'BBB', 62)];
  };

  it('el plan de partido cambia de sistema solo cuando se pierde', () => {
    let switched = 0;
    for (let i = 0; i < 20; i++) {
      const [a, b] = teams(500 + i);
      const alt = { ...defaultTactic(), id: 's2', name: 'Remontada', pace: 1, clock: 'rapido' as const };
      const g = simulateGame({ ...a, tactic: { ...a.tactic, id: 's1', name: 'Base' }, plans: [{ when: 'perdiendo', margin: 8, fromPeriod: 2, tactic: alt }] }, b, i);
      if (g.events.some(e => e.text.includes('«Remontada»'))) switched++;
    }
    expect(switched).toBeGreaterThan(3);
  });

  it('agotar posesiones juega menos posesiones que jugar rápido', () => {
    let slow = 0, fast = 0;
    for (let i = 0; i < 30; i++) {
      const [a, b] = teams(700 + i);
      slow += simulateGame({ ...a, tactic: { ...a.tactic, clock: 'agotar' } }, b, i, { events: false }).home.possessions;
      fast += simulateGame({ ...a, tactic: { ...a.tactic, clock: 'rapido' } }, b, i, { events: false }).home.possessions;
    }
    expect(fast).toBeGreaterThan(slow * 1.1);
  });

  it('la falta táctica para el reloj al final cuando se pierde', () => {
    let fouls = 0;
    for (let i = 0; i < 40; i++) {
      const [a, b] = teams(900 + i);
      const g = simulateGame(a, { ...b, tactic: { ...b.tactic, fouls: 'tactica' } }, i);
      fouls += g.events.filter(e => e.text.startsWith('Falta táctica')).length;
    }
    expect(fouls).toBeGreaterThan(5);
  });

  it('el dominio del sistema de los que están en pista cambia la cohesión', () => {
    const [a, b] = teams(42);
    const fam = (v: number) => ({ s1: Object.fromEntries(a.players.map(p => [p.id, v])) });
    const m1 = createMatch({ ...a, tactic: { ...a.tactic, id: 's1' }, mods: { playerFam: fam(0.9) } }, b, 1);
    const m2 = createMatch({ ...a, tactic: { ...a.tactic, id: 's1' }, mods: { playerFam: fam(0.2) } }, b, 1);
    expect(m1.familiarity(0)).toBeCloseTo(0.9);
    expect(m2.familiarity(0)).toBeCloseTo(0.2);
    // Y con un sistema nuevo a mitad de partido, el dominio es el de ese sistema
    m1.setTactic(0, { ...engineTactic({ id: 's9', name: 'X', tactic: a.tactic }) });
    expect(m1.familiarity(0)).toBeCloseTo(0.5);
  });
});
