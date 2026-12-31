import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { chooseClub } from '../src/game/game.js';
import { executeTransfer, sellerAsk } from '../src/game/market.js';
import { cells, copyPlan, dropPlan, futureLevel, planPlayers, planSums, plannerOf, plannerSummer, setMove } from '../src/game/planner.js';
import { fit, posNeeds, PROJECT, projectFit, projectOf, styleFit } from '../src/game/project.js';
import { coachOf } from '../src/game/coaches.js';
import { interestIn } from '../src/game/transfers.js';
import { createWorld, freeAgents, payroll, roster, youthSquad } from '../src/game/world.js';
import type { World } from '../src/game/model.js';
import { plannerView } from '../src/server/plannerView.js';

const start = (seed = 41): World => { const w = createWorld(seed, 'T', 'pl', realDatabase()); chooseClub(w, 'uni'); return w; };

describe('planificador', () => {
  it('sin decisiones, este año coincide con la masa salarial de verdad y los contratos se van acabando', () => {
    const w = start(), s = planSums(w, plannerOf(w).plans[0]);
    expect(s).toHaveLength(3);
    expect(s[0].wages).toBe(Math.round(payroll(w, 'uni')));
    expect(s[0].players).toBe(roster(w, 'uni').length);
    expect(s[1].players).toBeLessThan(s[0].players);
    expect(s[2].players).toBeLessThanOrEqual(s[1].players);
  });
  it('renovar, vender, subir y fichar cambian las temporadas que tocan y nada de la partida', () => {
    const w = start(), pay = payroll(w, 'uni'), plan = plannerOf(w).plans[0], base = planSums(w, plan);
    const ends = roster(w, 'uni').find(p => p.contract!.years === 1 && !p.contract!.option)!;
    ends.contract!.option = 'none';
    setMove(w, ends.id, { do: 'renovar', years: 1, salary: 500_000 });
    expect(cells(w, ends, plan).map(c => c.status)).toEqual(['contrato', 'renovado', 'acaba']);
    const long = roster(w, 'uni').find(p => p.contract!.years >= 2 && p !== ends)!;
    setMove(w, long.id, { do: 'salir', from: 1 });
    expect(cells(w, long, plan).map(c => c.status)).toEqual(['contrato', 'fuera', 'fuera']);
    const kid = youthSquad(w, 'uni')[0], free = freeAgents(w)[0];
    setMove(w, kid.id, { do: 'subir', from: 1 });
    setMove(w, free.id, { do: 'fichar', from: 0, years: 2 });
    expect(cells(w, kid, plan).map(c => c.status)).toEqual(['filial', 'sube', 'sube']);
    expect(cells(w, free, plan).map(c => c.status)).toEqual(['fichado', 'fichado', 'fuera']);
    expect(planPlayers(w, plan)).toContain(free);
    const now = planSums(w, plan);
    expect(now[0].players).toBe(base[0].players + 1);
    expect(now[1].players).toBe(base[1].players + 2);
    expect(payroll(w, 'uni')).toBe(pay);
    expect(ends.contract!.years).toBe(1);
    expect(() => setMove(w, free.id, { do: 'renovar', years: 1 })).toThrow();
    expect(() => setMove(w, long.id, { do: 'fichar' })).toThrow();
    setMove(w, long.id, null);
    expect(cells(w, long, plan)[1].status).not.toBe('fuera');
  });
  it('dos planes se comparan sin mezclarse', () => {
    const w = start(), p = roster(w, 'uni')[0];
    copyPlan(w);
    setMove(w, p.id, { do: 'salir', from: 0 });
    const v = plannerView(w);
    expect(v.plans.map(x => x.moves)).toEqual([0, 1]);
    expect(v.plans[1].seasons[0].players).toBe(v.plans[0].seasons[0].players - 1);
    expect(() => copyPlan(w)).toThrow();
    dropPlan(w);
    expect(plannerOf(w).plans).toHaveLength(1);
  });
  it('en verano el plan avanza un año y olvida lo ya hecho', () => {
    const w = start(), plan = plannerOf(w).plans[0], [a, b] = roster(w, 'uni').filter(p => p.contract!.years >= 1), free = freeAgents(w)[0], kid = youthSquad(w, 'uni')[0];
    a.contract!.years = 1; b.contract!.years = 2;
    setMove(w, a.id, { do: 'renovar', years: 2 }); setMove(w, b.id, { do: 'renovar', years: 1 });
    setMove(w, free.id, { do: 'fichar', from: 1, years: 2 }); setMove(w, kid.id, { do: 'subir', from: 2 });
    a.contract!.years = 2;   // se renovó de verdad
    b.contract!.years = 1;
    plannerSummer(w);
    expect(plan.moves[a.id]).toBeUndefined();
    expect(plan.moves[b.id]).toMatchObject({ do: 'renovar', left: 1 });
    expect(plan.moves[free.id]).toMatchObject({ from: 0, years: 2 });
    expect(plan.moves[kid.id]).toMatchObject({ from: 1 });
  });
  it('los jóvenes suben sin pasar de su margen y los veteranos bajan', () => {
    const w = start(), young = Object.values(w.players).find(p => p.age <= 20 && p.potential - overall(p) > 13)!, old = Object.values(w.players).find(p => p.age >= 35 && p.teamId)!;
    expect(futureLevel(young, 2)).toBeGreaterThan(overall(young) + 3);
    expect(futureLevel(young, 2)).toBeLessThanOrEqual(overall(young) + 14);
    expect(futureLevel(old, 2)).toBeLessThan(overall(old) - 2);
  });
});

describe('proyecto de los clubes', () => {
  it('cada uno tiene el suyo y no cambia solo', () => {
    const w = start(), all = Object.values(w.clubs).filter(c => c.id !== 'uni').map(c => projectOf(w, c));
    expect(new Set(all).size).toBe(Object.keys(PROJECT).length);
    expect(Object.values(w.clubs).filter(c => c.id !== 'uni').map(c => projectOf(w, c))).toEqual(all);
  });
  it('quien forma valora a los jóvenes con margen, y quien quiere ganar ya, a los hechos', () => {
    const w = start(), kid = Object.values(w.players).find(p => p.age <= 21 && p.potential - overall(p) > 14)!, vet = Object.values(w.players).find(p => p.age === 29)!;
    const a = Object.values(w.clubs).find(c => c.id !== 'uni' && projectOf(w, c) === 'cantera')!, b = Object.values(w.clubs).find(c => projectOf(w, c) === 'titulo')!;
    expect(projectFit(w, a, kid).value).toBeGreaterThan(projectFit(w, b, kid).value + 2);
    expect(projectFit(w, b, vet).value).toBeGreaterThan(projectFit(w, a, vet).value);
  });
  it('el estilo del entrenador cuenta', () => {
    const w = start(), c = w.clubs.val, p = { ...roster(w, 'bar').find(x => x.position <= 3)! };
    Object.assign(coachOf(w, 'val')!.style, { three: 0.45, pace: 0.5, pressure: 0.5 });
    const q = overall(p);
    expect(styleFit(w, c, { ...p, attrs: { ...p.attrs, three: q + 20 } }).value).toBeGreaterThan(styleFit(w, c, { ...p, attrs: { ...p.attrs, three: q - 20 } }).value);
    expect(Math.abs(fit(w, c, p))).toBeLessThanOrEqual(7);
  });
  it('si le quitas a un importante, busca sustituto con el dinero', () => {
    const w = start(), star = roster(w, 'jov').sort((a, b) => overall(b) - overall(a))[0], money = w.clubs.jov.transferBudget;
    executeTransfer(w, 'uni', star, 400_000, star.contract!.salary, 2);
    expect(w.clubs.jov.vacancy).toMatchObject({ pos: star.position, name: star.name });
    expect(w.clubs.jov.transferBudget).toBe(money + 200_000);
    expect(posNeeds(w, 'jov')).toHaveLength(5);
  });
  it('los precios y el interés siguen dentro de lo razonable', () => {
    const w = start();
    for (const p of roster(w, 'bar')) { const a = sellerAsk(w, p); if (a !== null) expect(a).toBeGreaterThan(0); }
    for (const p of roster(w, 'uni')) for (const i of interestIn(w, p)) expect(i.score).toBeLessThanOrEqual(1.25);
  });
});
