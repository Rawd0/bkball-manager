import { describe, expect, it } from 'vitest';
import { advance, chooseClub } from '../src/game/game.js';
import { answerBid, makeTransferOffer, releaseClause, sellerAsk, sign } from '../src/game/market.js';
import { boardBudgets, homeGate, crowdEdge, expectedGate, ledgerTotals, setPrices } from '../src/game/economy.js';
import { createWorld, freeAgents, licenseOf, payroll, roster } from '../src/game/world.js';
import { overall } from '../src/engine/engine.js';
import { realDatabase } from '../src/data/realDatabase.js';

describe('economía y directiva', { timeout: 180_000 }, () => {
  it('presupuestos con sentido al empezar y caja controlada tras tres temporadas', () => {
    const w = createWorld(31, 'T', 'e1', realDatabase());
    chooseClub(w, 'uni');
    for (const c of Object.values(w.clubs)) {
      expect(c.salaryBudget).toBeGreaterThanOrEqual(payroll(w, c.id) * 0.95);
      expect(c.transferBudget).toBeGreaterThan(0);
    }
    for (let s = 0; s < 3; s++) {
      let g = 0;
      while (w.phase !== 'offseason' && g++ < 500) {
        // Si la junta te destituye a mitad de temporada, se sigue con el primer club que llama
        if ((w.phase as string) === 'chooseClub') { chooseClub(w, w.career!.jobOffers[0]); continue; }
        const mine = w.userClubId!;
        for (const p of freeAgents(w).slice(0, Math.max(0, 12 - roster(w, mine).length))) sign(w, mine, p, 60_000, 2, 0);
        advance(w);
      }
      for (const p of roster(w, w.userClubId!)) if (p.contract) p.contract.years = Math.max(2, p.contract.years);
      const t = ledgerTotals(w, w.clubs[w.userClubId!]);
      expect(t.items.abonos ?? 0).toBeGreaterThan(0);
      expect(t.items.taquilla ?? 0).toBeGreaterThan(0);
      advance(w);
      if ((w.phase as string) === 'chooseClub') chooseClub(w, w.career!.jobOffers[0]);
    }
    for (const c of Object.values(w.clubs)) {
      // Ni ruina ni tesoros: la caja se mueve en un rango razonable respecto a la masa salarial
      expect(c.balance).toBeGreaterThan(-payroll(w, c.id) * 0.5);
      expect(c.salaryBudget).toBeGreaterThan(c.league === 'feb' ? 250_000 : 1_000_000);
    }
  });

  it('el precio de la entrada cambia la asistencia', () => {
    const w = createWorld(32, 'T', 'e2', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni;
    const f = { id: 'x', comp: 'liga' as const, phase: 'regular' as const, round: 1, date: '2026-10-01', homeId: 'uni', awayId: 'obr' };
    setPrices(w, c, 8);
    const cheap = expectedGate(w, f), edge = crowdEdge(w, { ...f });
    setPrices(w, c, 90);
    const dear = expectedGate(w, f);
    expect(cheap.attendance).toBeGreaterThan(dear.attendance);
    // Un pabellón más lleno empuja más; en pista neutral no hay factor cancha
    expect(edge).toBeGreaterThan(crowdEdge(w, { ...f }));
    expect(crowdEdge(w, { ...f, neutral: true })).toBe(0);
    // El público de un partido se decide una sola vez
    const g = { ...f };
    expect(homeGate(w, g).attendance).toBe(homeGate(w, g).attendance);
  });

  it('traspasos: el club pide más por sus mejores jugadores, la cláusula obliga y se paga del presupuesto', () => {
    const w = createWorld(33, 'T', 'e3', realDatabase());
    chooseClub(w, 'uni');
    const me = w.clubs.uni;
    me.salaryBudget += 30_000_000;
    // Sitio en la plantilla y un objetivo que no sea extracomunitario
    for (const p of roster(w, 'uni').slice(0, 4)) { p.teamId = null; p.contract = null; }
    const target = roster(w, 'obr').filter(p => licenseOf(p) !== 'EXT').sort((a, b) => overall(b) - overall(a))[0];
    const ask = sellerAsk(w, target)!;
    me.transferBudget = ask - 10_000;
    expect(makeTransferOffer(w, 'uni', target.id, ask, 5_000_000, 2).ok).toBe(false);
    me.transferBudget = releaseClause(target) + 1;
    expect(makeTransferOffer(w, 'uni', target.id, Math.round(ask * 0.5), 5_000_000, 2).ok).toBe(false);
    const before = w.clubs.obr.balance;
    const r = makeTransferOffer(w, 'uni', target.id, releaseClause(target), 5_000_000, 2);
    expect(r.ok).toBe(true);
    expect(w.players[target.id].teamId).toBe('uni');
    expect(w.clubs.obr.balance).toBeGreaterThan(before);
    expect(me.transferBudget).toBeLessThan(10);
  });

  it('ofertas recibidas: aceptar vende al jugador', () => {
    const w = createWorld(34, 'T', 'e4', realDatabase());
    chooseClub(w, 'uni');
    const p = roster(w, 'uni')[3];
    w.offers = [{ id: 'o1', playerId: p.id, clubId: 'rma', fee: 1_000_000, date: w.date, expires: '2099-01-01' }];
    const before = w.clubs.uni.balance;
    expect(answerBid(w, 'o1', true).ok).toBe(true);
    expect(w.players[p.id].teamId).toBe('rma');
    expect(w.clubs.uni.balance).toBe(before + 1_000_000);
    boardBudgets(w, w.clubs.uni, 'summer');
  });
});
