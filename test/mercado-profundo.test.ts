// Interés público y presión, fichajes para la temporada siguiente y cesiones negociadas (0.35)
import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { createMatch, overall } from '../src/engine/engine.js';
import { generateLeague } from '../src/engine/index.js';
import { addDays } from '../src/game/dates.js';
import { commitments } from '../src/game/finance.js';
import { breakFuture, futureOf, futureOptions, futuresDaily, joinFutures, markInterest, nextSeason } from '../src/game/futures.js';
import { advance, chooseClub } from '../src/game/game.js';
import { decide } from '../src/game/inbox.js';
import { answerLoanBuy, askLoan, loanPurchases, loanQuote, loansDaily, loanTargets, offerLoan, recallIssue, recallLoan } from '../src/game/loans.js';
import { executeTransfer } from '../src/game/market.js';
import type { PlayerRecord, World } from '../src/game/model.js';
import { acceptCounter, futureAsk, startNegotiation, tidyNegotiations } from '../src/game/negotiation.js';
import { bidRejected, goPublic, notForSale, pressureDaily, pullOf, pushAgent, pushIssue, relationWith } from '../src/game/pressure.js';
import { setLoan, setTeam } from '../src/game/rosters.js';
import { createWorld, licenseOf, payroll, roster } from '../src/game/world.js';
import { returnLoans } from '../src/game/youth.js';
import { approachView, deskView } from '../src/server/marketView.js';

function game(seed: number, date = '2026-11-10'): World {
  const w = createWorld(seed, 'T', 'mp' + seed, realDatabase());
  chooseClub(w, 'uni');
  w.phase = 'regular'; w.date = date;
  w.clubs.uni.salaryBudget = 60_000_000; w.clubs.uni.transferBudget = 40_000_000; w.clubs.uni.balance = 60_000_000;
  for (const p of roster(w, 'uni').sort((a, b) => overall(b) - overall(a)).slice(11)) { setTeam(p, null); p.contract = null; }
  return w;
}
const others = (w: World) => Object.values(w.players).filter(p => p.teamId && p.teamId !== 'uni' && !p.youth && !p.loan);
const wanting = (w: World, min: number, f: (p: PlayerRecord) => boolean = () => true) => others(w).filter(p => licenseOf(p) !== 'EXT' && pullOf(w, p, 'uni').value >= min && f(p)).sort((a, b) => overall(b) - overall(a));

describe('energía en el banquillo', () => {
  it('se recupera despacio y, con muchos minutos en las piernas, ya no vuelve al máximo', () => {
    const [a, b] = generateLeague(5), m = createMatch(a, b, 77, { events: false });
    const before = new Map<string, number>(); let best = 0, rested = 0, late = 1;
    while (m.tick()) {
      for (const p of m.players(0)) {
        if (!p.onCourt) { const e = before.get(p.id); if (e != null && e < 0.85) { best = Math.max(best, p.energy - e); rested++; } }
        before.set(p.id, p.energy);
        if (m.period === 4 && !p.onCourt && p.line.seconds > 20 * 60) late = Math.min(late, p.energy);
      }
    }
    expect(rested).toBeGreaterThan(20);
    // En una posesión (unos 15 segundos) no se recupera casi nada; el salto mayor es el descanso
    expect(best).toBeLessThanOrEqual(0.26);
    expect(late).toBeLessThan(0.97);
  });
});

describe('interés público', { timeout: 120_000 }, () => {
  it('lo que atrae al jugador sale de prestigio, minutos, Europa y su situación', () => {
    const w = game(1), star = wanting(w, 0).find(p => p.teamId === 'rma')!;
    const low = pullOf(w, star, 'uni'), high = pullOf(w, wanting(w, 60)[0], 'uni');
    expect(low.factors.find(f => f.key === 'prestigio')!.value).toBeLessThan(0);
    expect(high.value).toBeGreaterThan(low.value);
    expect(high.factors.length).toBeGreaterThan(1);
  });

  it('hacerlo público enfría la relación, llega al buzón lo que dice él y puede acabar en un precio', () => {
    let sold = 0, closed = 0;
    for (let s = 2; s < 8; s++) {
      const w = game(s), p = wanting(w, 62)[0], from = p.teamId!;
      expect(goPublic(w, p.id).ok).toBe(true);
      expect(goPublic(w, p.id).ok).toBe(false);
      expect(relationWith(w, from)).toBeLessThan(0);
      for (let d = 0; d < 120 && w.courtships!.length; d++) {
        w.date = addDays(w.date, 1);
        const c = w.courtships![0];
        if (c.stage === 'vendible') {
          sold++;
          expect(notForSale(w, p)).toBeNull();
          // Con la puerta abierta, el precio que han puesto se acepta
          const r = startNegotiation(w, p.id, c.price!);
          expect(r.ok).toBe(true);
          expect(acceptCounter(w, r.negotiation!.id).agreed).toBe(true);
          expect(p.teamId).toBe('uni');
          expect(w.courtships).toHaveLength(0);
          break;
        }
        if (c.stage !== 'anunciado' && !pushIssue(w, c)) pushAgent(w, p.id);
        pressureDaily(w);
      }
      expect(w.news.some(n => n.links?.some(l => l.to === 'jugador/' + p.id))).toBe(true);
      if (p.teamId === from) closed++;
    }
    expect(sold).toBeGreaterThan(0);
    expect(sold + closed).toBe(6);
  });

  it('hay jugadores que su club no vende, salvo por la cláusula', () => {
    const w = game(9), p = others(w).find(x => notForSale(w, x))!;
    expect(p).toBeTruthy();
    const no = startNegotiation(w, p.id, 100_000);
    expect(no.ok).toBe(false);
    expect(no.message).toContain('público');
    expect(startNegotiation(w, p.id, 39_000_000).ok).toBe(true);
  });

  it('si rechazas una oferta de un club mejor, puede ir a por tu jugador en público', () => {
    let hits = 0;
    for (let s = 10; s < 30; s++) {
      const w = game(s), p = roster(w, 'uni').sort((a, b) => overall(b) - overall(a))[2];
      p.traits = ['ambicioso', 'conflictivo']; p.rapport = 20; w.clubs.uni.prestige = 40;
      const best = Object.values(w.clubs).filter(c => c.id !== 'uni').map(c => ({ id: c.id, v: pullOf(w, p, c.id).value })).sort((x, y) => y.v - x.v)[0];
      bidRejected(w, p, best.id, 1_000_000);
      if (!w.suitors?.length) continue;
      w.date = addDays(w.date, 10); pressureDaily(w);
      const n = w.news.find(x => x.decision?.type === 'leave');
      if (!n) continue;
      hits++;
      expect(decide(w, n.id, 'refuse').ok).toBe(true);
      const strike = w.news.find(x => x.decision?.type === 'strike');
      if (strike) { expect(p.benched! > w.date).toBe(true); expect(decide(w, strike.id, 'sell').ok).toBe(true); expect(p.listed).toBeTruthy(); expect(p.benched).toBeUndefined(); return; }
    }
    expect(hits).toBeGreaterThan(0);
  });
});

describe('fichajes para la temporada siguiente', { timeout: 240_000 }, () => {
  it('desde enero se firma gratis a quien acaba contrato y llega en verano', () => {
    const w = game(31, '2026-12-20'), p = wanting(w, 45, x => licenseOf(x) !== 'EXT')[0];
    p.contract = { salary: p.contract!.salary, years: 1 };
    const from = p.teamId!;
    expect(futureOptions(w, p).kind).toBeNull();
    expect(startNegotiation(w, p.id, undefined, { next: true }).ok).toBe(false);
    expect(markInterest(w, p.id, true).ok).toBe(true);
    w.date = '2027-01-01'; futuresDaily(w);
    expect(w.news.some(n => n.title.includes('Ya puedes negociar'))).toBe(true);
    const cash = w.clubs.uni.balance, before = payroll(w, 'uni'), size = roster(w, 'uni').length, n = startNegotiation(w, p.id, undefined, { next: true });
    expect(n.ok).toBe(true);
    expect(acceptCounter(w, n.negotiation!.id).agreed).toBe(true);
    const f = futureOf(w, p.id)!;
    // Ahora no cuesta nada ni ocupa sitio; cuenta para la próxima temporada
    expect(p.teamId).toBe(from);
    expect(w.clubs.uni.balance).toBe(cash);
    expect(payroll(w, 'uni')).toBe(before);
    expect(roster(w, 'uni')).toHaveLength(size);
    expect(nextSeason(w, 'uni').come).toHaveLength(1);
    expect(commitments(w, 'uni')[1].signed).toBe(1);
    joinFutures(w);
    expect(p.teamId).toBe('uni');
    expect(p.contract).toMatchObject({ salary: f.salary, years: f.years, role: f.role });
  });

  it('a un cedido que acaba contrato con su club también se le ficha para que siga', () => {
    const w = game(36, '2026-12-31'), p = wanting(w, 45)[0], from = p.teamId!;
    p.contract = { salary: p.contract!.salary, years: 1 };
    setLoan(p, { from, until: w.season, deal: { since: w.date, share: 100, role: 'rotacion', fee: 0, recall: false } });
    setTeam(p, 'uni');
    expect(futureOptions(w, p).kind).toBeNull();
    expect(approachView(w, p).future!.why).toContain('01/01');
    w.date = '2027-01-01'; futuresDaily(w);
    expect(w.news.some(n => n.title.startsWith(p.name) && n.title.includes('cedido contigo'))).toBe(true);
    expect(approachView(w, p).future!.kind).toBe('libre');
    expect(deskView(w).loansIn[0].sign).toBe('libre');
    const n = startNegotiation(w, p.id, undefined, { next: true });
    expect(n.ok).toBe(true);
    tidyNegotiations(w);
    expect(acceptCounter(w, n.negotiation!.id).agreed).toBe(true);
    expect(futureOf(w, p.id)!.from).toBe(from);
    expect(nextSeason(w, 'uni').come).toHaveLength(1);
    returnLoans(w); joinFutures(w);
    expect(p.teamId).toBe('uni');
    expect(p.loan).toBeUndefined();
    expect(p.contract!.years).toBeGreaterThan(0);
  });

  it('a un cedido con más contrato se le compra pactando con su dueño, que es quien cobra', () => {
    const w = game(37), p = wanting(w, 45)[0], from = p.teamId!;
    p.contract = { salary: p.contract!.salary, years: 3 };
    setLoan(p, { from, until: w.season, deal: { since: w.date, share: 100, role: 'rotacion', fee: 0, recall: false, buy: { kind: 'opcion', price: 90_000 } } });
    setTeam(p, 'uni');
    // Con opción de compra no piden más de lo pactado
    expect(futureAsk(w, p)).toBeLessThanOrEqual(90_000);
    delete p.loan!.deal!.buy;
    const ask = futureAsk(w, p), mine = w.clubs.uni.balance, his = w.clubs[from].balance;
    expect(approachView(w, p).future).toMatchObject({ kind: 'traspaso', ask, option: null });
    expect(startNegotiation(w, p.id, ask * 0.5, { next: true }).ok).toBe(false);
    const n = startNegotiation(w, p.id, ask, { next: true });
    expect(n.ok).toBe(true);
    const yes = acceptCounter(w, n.negotiation!.id);
    expect(yes.message).toContain('Acuerdo');
    expect(w.clubs[from].balance - his).toBe(ask);
    expect(mine - w.clubs.uni.balance).toBeLessThan(ask * 0.3);
    expect(p.loan).toBeTruthy();
    returnLoans(w); joinFutures(w);
    expect(p.teamId).toBe('uni');
    // Con obligación de compra ya no hay nada que negociar
    const w2 = game(38), q = wanting(w2, 45)[0];
    q.contract = { salary: q.contract!.salary, years: 3 };
    setLoan(q, { from: q.teamId!, until: w2.season, deal: { since: w2.date, share: 100, role: 'rotacion', fee: 0, recall: false, buy: { kind: 'obligacion', price: 500_000 } } });
    setTeam(q, 'uni');
    expect(startNegotiation(w2, q.id, 5_000_000, { next: true }).ok).toBe(false);
  });

  it('un traspaso para el verano se paga en dos veces y se puede romper', () => {
    // Uno al que su club deje salir: con la estrella no se sienta a negociar
    const w = game(32), p = wanting(w, 45, x => licenseOf(x) !== 'EXT' && !notForSale(w, x)).find(x => { const t = structuredClone(w); t.players[x.id].contract!.years = 3; return startNegotiation(t, x.id, futureAsk(t, t.players[x.id]), { next: true }).ok; })!;
    p.contract = { salary: p.contract!.salary, years: 3 };
    const ask = futureAsk(w, p), cash = w.clubs.uni.balance;
    expect(startNegotiation(w, p.id, Math.round(ask * 0.5), { next: true }).ok).toBe(false);
    const n = startNegotiation(w, p.id, ask, { next: true });
    expect(n.ok).toBe(true);
    expect(acceptCounter(w, n.negotiation!.id).agreed).toBe(true);
    const f = futureOf(w, p.id)!, paid = cash - w.clubs.uni.balance;
    expect(paid).toBeGreaterThan(ask * 0.2);
    expect(paid).toBeLessThan(ask * 0.3);
    expect(w.payables!.find(x => x.id === f.payId)!.amount + paid).toBe(ask + (f.signingBonus ?? 0));
    expect(breakFuture(w, f.id).ok).toBe(true);
    expect(w.payables!.some(x => x.id === f.payId)).toBe(false);
    expect(futureOf(w, p.id)).toBeUndefined();
  });

  it('si cambia de club antes de llegar, el acuerdo cae; y a los tuyos que acaban contrato también los firman', () => {
    const w = game(33, '2027-01-10'), p = wanting(w, 45, x => licenseOf(x) !== 'EXT')[0];
    p.contract = { salary: p.contract!.salary, years: 1 };
    const n = startNegotiation(w, p.id, undefined, { next: true });
    acceptCounter(w, n.negotiation!.id);
    expect(futureOf(w, p.id)).toBeTruthy();
    executeTransfer(w, Object.keys(w.clubs).find(id => id !== 'uni' && id !== p.teamId)!, p, 100_000, 100_000, 2);
    expect(futureOf(w, p.id)).toBeUndefined();
    const mine = roster(w, 'uni');
    for (const q of mine) { q.contract = { salary: q.contract!.salary, years: 1 }; q.morale = 30; q.rapport = 20; }
    for (let d = 0; d < 140; d++) { w.date = addDays(w.date, 1); futuresDaily(w); }
    expect(w.news.some(x => x.title.includes('para el verano'))).toBe(true);
    const gone = w.futures!.filter(f => f.from === 'uni');
    expect(gone.length).toBeGreaterThan(0);
    const q = w.players[gone[0].playerId];
    expect(startNegotiation(w, q.id).ok).toBe(false);
  });

  it('una temporada entera con un fichaje pactado: aparece en la plantilla del año siguiente', () => {
    const w = createWorld(35, 'T', 'mp35', realDatabase());
    chooseClub(w, 'uni');
    const go = () => { w.clubs.uni.boardConfidence = 80; advance(w); };
    for (let i = 0; i < 400 && w.date < '2027-01-05'; i++) go();
    const p = wanting(w, 45, x => licenseOf(x) !== 'EXT' && x.contract?.years === 1 && !x.contract.until && x.age < 30)[0];
    w.clubs.uni.salaryBudget += 10_000_000; w.clubs.uni.transferBudget += 3_000_000;
    const n = startNegotiation(w, p.id, undefined, { next: true });
    expect(n.ok).toBe(true);
    expect(acceptCounter(w, n.negotiation!.id).agreed).toBe(true);
    for (let i = 0; i < 400 && w.season === 2026; i++) go();
    expect(w.players[p.id]?.teamId).toBe('uni');
    expect(w.futures).toHaveLength(0);
  });
});

describe('cesiones negociadas', { timeout: 120_000 }, () => {
  const target = (w: World) => others(w).filter(p => licenseOf(p) !== 'EXT' && loanQuote(w, p).ok && (p.contract?.salary ?? 0) > 80_000).sort((a, b) => overall(b) - overall(a))[0];

  it('su club y el jugador contestan: si no les llega, piden otra cosa; lo que piden se acepta', () => {
    const w = game(41), p = target(w);
    const bad = askLoan(w, p.id, { share: 0, fee: 0, role: 'suplente', buy: 'no', recall: false });
    expect(bad.agreed).toBeFalsy();
    expect(bad.counter).toBeTruthy();
    const before = payroll(w, 'uni'), from = p.teamId!, lender = payroll(w, from), salary = p.contract!.salary;
    const ok = askLoan(w, p.id, bad.counter);
    expect(ok.agreed).toBe(true);
    const share = p.loan!.deal!.share / 100;
    expect(payroll(w, 'uni')).toBe(Math.round(before + salary * share));
    expect(payroll(w, from)).toBe(Math.round(lender - salary * share));
    returnLoans(w);
    expect(p.teamId).toBe(from);
    expect(payroll(w, from)).toBe(lender);
  });

  it('si no juega lo prometido, su club se queja y al segundo mes se lo lleva', () => {
    const w = game(42), p = target(w), from = p.teamId!, q = loanQuote(w, p).terms;
    expect(askLoan(w, p.id, { ...q, fee: q.fee + 300_000, recall: true }).agreed).toBe(true);
    p.stats.gp = 5; p.recentMin = [2, 1, 0, 3, 2];
    w.date = '2027-01-01'; loansDaily(w);
    expect(w.news[0].title).toContain('se queja');
    w.date = '2027-02-01'; loansDaily(w);
    expect(p.teamId).toBe(from);
    expect(p.loan).toBeUndefined();
  });

  it('ceder a uno tuyo: el club contesta, se puede recuperar si se pactó y avisan de los minutos', () => {
    const w = game(43), p = roster(w, 'uni').sort((a, b) => overall(a) - overall(b))[0];
    p.stats.gp = 6; p.recentMin = [1, 0, 2, 1, 0]; p.age = 22;
    const t = loanTargets(w, p).filter(x => x.accepts)[0];
    const r = offerLoan(w, p.id, t.id, { share: 100, fee: 5_000_000, role: 'estrella', buy: 'no', recall: true });
    expect(r.agreed).toBeFalsy();
    expect(offerLoan(w, p.id, t.id, r.counter).agreed).toBe(true);
    expect(p.teamId).toBe(t.id);
    p.recentMin = [0, 0, 1, 0, 0]; p.stats.gp = 6;
    w.date = '2027-01-01'; loansDaily(w);
    const n = w.news.find(x => x.decision?.type === 'loan')!;
    expect(n).toBeTruthy();
    expect(recallIssue(w, p)).toBeNull();
    expect(recallLoan(w, p.id).ok).toBe(true);
    expect(p.teamId).toBe('uni');
  });

  it('al acabar, la opción de compra la decides tú y la obligación se cumple sola', () => {
    const w = game(44), p = target(w), from = p.teamId!;
    setLoan(p, { from, until: w.season, deal: { since: w.date, share: 100, role: 'rotacion', fee: 0, recall: false, buy: { kind: 'opcion', price: 400_000 } } });
    setTeam(p, 'uni');
    loanPurchases(w);
    const n = w.news.find(x => x.decision?.type === 'loanbuy')!, cash = w.clubs.uni.balance;
    expect(decide(w, n.id, 'buy').ok).toBe(true);
    expect(w.clubs.uni.balance).toBe(cash - 400_000);
    expect(p.loan).toBeUndefined();
    expect(answerLoanBuy(w, p, 'buy').ok).toBe(false);
    // Uno tuyo con obligación en otro club
    const q = roster(w, 'uni').find(x => x !== p)!;
    setLoan(q, { from: 'uni', until: w.season, deal: { since: w.date, share: 100, role: 'rotacion', fee: 0, recall: false, buy: { kind: 'obligacion', price: 300_000 } } });
    setTeam(q, 'gir');
    loanPurchases(w);
    expect(q.teamId).toBe('gir');
    expect(q.loan).toBeUndefined();
  });
});
