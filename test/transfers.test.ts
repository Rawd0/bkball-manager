import { leagueIdOf, leagueIds } from '../src/game/leagues.js';
import { describe, expect, it } from 'vitest';
import { chooseClub } from '../src/game/game.js';
import { createWorld, roster, marketSalary } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { interestIn, marketInterestMonthly, setTransferListed } from '../src/game/transfers.js';
import { answerBid } from '../src/game/market.js';
import { decide } from '../src/game/inbox.js';
import { addDays } from '../src/game/dates.js';
import { ensureAbroad } from '../src/game/abroad.js';
import { targetPayroll } from '../src/game/salaries.js';

describe('salarios', () => {
  it('masas salariales acordes al tamaño del club y sin sueldos disparatados', () => {
    const w = createWorld(601, 'T', 's1', realDatabase());
    const pay = (id: string) => roster(w, id).reduce((s, p) => s + (p.contract?.salary ?? 0), 0);
    expect(pay('rma')).toBeGreaterThan(30e6);
    expect(pay('rma')).toBeLessThan(45e6);
    expect(pay('obr')).toBeLessThan(4e6);
    const top = Math.max(...Object.values(w.players).map(p => p.contract?.salary ?? 0));
    expect(top).toBeLessThanOrEqual(5_500_000);
    expect(Object.values(w.players).find(p => p.name === 'Jaime Pradilla')?.contract?.years).toBe(5);
    expect(targetPayroll(95)).toBeGreaterThan(targetPayroll(60) * 4);
    for (const p of Object.values(w.players)) if (p.teamId && !p.youth) expect(p.contract!.salary, p.name).toBeGreaterThanOrEqual(leagueIdOf(w, p.teamId) === 'feb' ? 20_000 : 40_000);
    // En la Primera FEB, de menos de medio millón a dos millones
    for (const id of leagueIds(w, 'feb')) { expect(pay(id), id).toBeGreaterThan(300_000); expect(pay(id), id).toBeLessThan(2_200_000); }
  });
});

describe('transferibles e interés', () => {
  it('un veterano caro y flojo no interesa: tras dos meses en venta solo queda rescindir', () => {
    const w = createWorld(602, 'T', 't1', realDatabase());
    chooseClub(w, 'rma');
    const p = roster(w, 'rma').sort((a, b) => overall(a) - overall(b))[0];
    p.age = 35; p.contract = { salary: marketSalary(p) * 3, years: 2 };
    expect(interestIn(w, p)).toHaveLength(0);
    setTransferListed(w, p.id, true);
    w.date = addDays(w.date, 70);
    marketInterestMonthly(w, 1);
    const n = w.news.find(x => x.decision?.type === 'listing' && x.decision.payload?.playerId === p.id)!;
    expect(n).toBeTruthy();
    const before = roster(w, 'rma').length;
    expect(decide(w, n.id, 'release').ok).toBe(true);
    expect(roster(w, 'rma').length).toBe(before - 1);
    expect(p.teamId).toBeNull();
  });

  it('un buen jugador en venta recibe ofertas; un talento recibe ofertas aunque no esté en venta', () => {
    const w = createWorld(603, 'T', 't2', realDatabase());
    chooseClub(w, 'uni');
    ensureAbroad(w);
    const sorted = roster(w, 'uni').sort((a, b) => overall(b) - overall(a));
    const good = sorted[3];
    good.age = 26; good.contract = { salary: marketSalary(good), years: 2 };
    expect(interestIn(w, good).length).toBeGreaterThan(0);
    setTransferListed(w, good.id, true);
    for (let m = 0; m < 6 && !(w.offers ?? []).some(o => o.playerId === good.id); m++) { w.date = addDays(w.date, 30); marketInterestMonthly(w, 1); }
    const o = (w.offers ?? []).find(x => x.playerId === good.id);
    expect(o).toBeTruthy();
    const r = answerBid(w, o!.id, true);
    expect(r.ok).toBe(true);
    expect(good.teamId === 'uni').toBe(false);
    expect(good.listed).toBeUndefined();
  });
});
