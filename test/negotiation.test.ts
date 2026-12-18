import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { chooseClub } from '../src/game/game.js';
import { createWorld, freeAgents, roster } from '../src/game/world.js';
import { overall } from '../src/engine/engine.js';
import { acceptCounter, expectedRole, negotiationView, sendOffer, startNegotiation } from '../src/game/negotiation.js';
import { releaseClause } from '../src/game/market.js';
import { clubOptionDecisions, resolveOption, setShortlist, payPlayoffBonuses } from '../src/game/contracts.js';
import { decide } from '../src/game/inbox.js';

const setup = (seed: number) => {
  const w = createWorld(seed, 'T', 'n' + seed, realDatabase());
  chooseClub(w, 'uni');
  const c = w.clubs.uni;
  c.salaryBudget += 5_000_000;
  c.transferBudget += 5_000_000;
  while (roster(w, 'uni').length > 12) roster(w, 'uni').at(-1)!.teamId = null;
  return w;
};

describe('negociación con el agente', { timeout: 120_000 }, () => {
  it('su propuesta inicial se puede aceptar tal cual y firma con lo pactado', () => {
    const w = setup(91);
    const p = freeAgents(w).sort((a, b) => overall(b) - overall(a))[0];
    const r = startNegotiation(w, p.id);
    expect(r.ok).toBe(true);
    const open = r.negotiation!.rounds[0].terms;
    expect(open.role).toBe(expectedRole(w, p, 'uni'));
    const a = acceptCounter(w, r.negotiation!.id);
    expect(a.agreed).toBe(true);
    expect(p.teamId).toBe('uni');
    expect(p.contract).toMatchObject({ salary: open.salary, years: open.years, role: open.role });
  });

  it('una oferta baja recibe contraoferta y gasta paciencia; demasiadas rompen la negociación', () => {
    const w = setup(92);
    const p = freeAgents(w).sort((a, b) => overall(b) - overall(a))[1];
    const n = startNegotiation(w, p.id).negotiation!;
    const open = n.rounds[0].terms;
    const r1 = sendOffer(w, n.id, { ...open, salary: Math.round(open.salary * 0.9), signingBonus: 0 });
    expect(r1.agreed).toBeFalsy();
    expect(n.rounds.at(-1)!.by).toBe('agent');
    expect(n.patience).toBeLessThan(100);
    for (let i = 0; i < 4 && n.status === 'open'; i++) sendOffer(w, n.id, { ...open, salary: Math.round(open.salary * 0.5) });
    expect(n.status).toBe('broken');
    expect(startNegotiation(w, p.id).ok).toBe(false);
    expect(negotiationView(w, p.id).blockedUntil).toBeTruthy();
  });

  it('prometer más protagonismo abarata; prometer mucho menos se rechaza', () => {
    const w = setup(93);
    const p = freeAgents(w).sort((a, b) => overall(b) - overall(a)).find(x => x.age < 30 && expectedRole(w, x, 'uni') === 'rotacion')
      ?? freeAgents(w).find(x => x.age < 30)!;
    const exp = expectedRole(w, p, 'uni');
    const n = startNegotiation(w, p.id).negotiation!;
    const open = n.rounds[0].terms;
    if (exp === 'rotacion') {
      const r = sendOffer(w, n.id, { ...open, role: 'titular', salary: Math.round(open.salary * 0.95) });
      expect(r.agreed).toBe(true);
    }
    const q = freeAgents(w).sort((a, b) => overall(b) - overall(a)).find(x => x.age < 30 && expectedRole(w, x, 'uni') !== 'suplente' && x.id !== p.id)!;
    const m = startNegotiation(w, q.id).negotiation!;
    if (['estrella', 'titular'].includes(expectedRole(w, q, 'uni'))) {
      const r = sendOffer(w, m.id, { ...m.rounds[0].terms, role: 'suplente', salary: m.rounds[0].terms.salary * 3 });
      expect(r.agreed).toBeFalsy();
      expect(m.rounds.at(-1)!.terms.role).toBe(expectedRole(w, q, 'uni'));
    }
  });

  it('traspaso: primero el precio con su club, luego el jugador', () => {
    const w = setup(94);
    const target = roster(w, 'bkn').sort((a, b) => overall(a) - overall(b))[3];
    expect(startNegotiation(w, target.id, 1000).ok).toBe(false);
    const r = startNegotiation(w, target.id, releaseClause(target) + 10000);
    expect(r.ok).toBe(true);
    expect(r.negotiation!.kind).toBe('transfer');
    expect(acceptCounter(w, r.negotiation!.id).agreed).toBe(true);
    expect(target.teamId).toBe('uni');
  });

  it('renovación en el último año, opción de club y bonus', () => {
    const w = setup(95);
    const p = roster(w, 'uni').find(x => !x.youth)!;
    p.contract!.years = 2;
    expect(startNegotiation(w, p.id).ok).toBe(false);
    p.contract!.years = 1;
    const n = startNegotiation(w, p.id).negotiation!;
    const t = n.rounds[0].terms;
    const r = sendOffer(w, n.id, { ...t, salary: t.salary * 1.3, years: 2, option: 'club', bonusPlayoffs: 50000 });
    expect(r.agreed).toBe(true);
    expect(p.contract).toMatchObject({ years: 3, option: 'club', bonusPlayoffs: 50000 });
    // Al final del contrato: el club decide
    p.contract!.years = 1;
    clubOptionDecisions(w);
    const msg = w.news.find(x => x.decision?.type === 'option' && x.decision.payload?.playerId === p.id)!;
    expect(decide(w, msg.id, 'exercise').ok).toBe(true);
    p.contract!.years = 0;
    expect(resolveOption(w, p)).toBe(true);
    expect(p.contract!.years).toBe(1);
    const before = w.clubs.uni.balance;
    payPlayoffBonuses(w);
    expect(w.clubs.uni.balance).toBe(before - 50000);
  });

  it('lista de seguimiento', () => {
    const w = setup(96);
    const p = freeAgents(w)[0];
    setShortlist(w, p.id, true);
    setShortlist(w, p.id, true);
    expect(w.shortlist).toEqual([p.id]);
    setShortlist(w, p.id, false);
    expect(w.shortlist).toEqual([]);
  });
});
