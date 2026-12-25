import { describe, expect, it } from 'vitest';
import { gunzipSync, gzipSync } from 'node:zlib';
import { realDatabase } from '../src/data/realDatabase.js';
import { addDays } from '../src/game/dates.js';
import { categoryOf, estimateSeasonTickets, expectedGate, gateKind, ledgerTotals, priceFactor, refPrice, seasonTicketCampaign } from '../src/game/economy.js';
import {
  answerBonus, answerCrisis, askBoard, bankTerms, cashForecast, commitments, gateCurve, health, leagueFinance, monthlyClose, payTeamBonus, repayLoan, runCampaign, shiftBudget, signingsBlocked, takeLoan,
} from '../src/game/finance.js';
import { advance, advanceDay, chooseClub, confirmPrematch } from '../src/game/game.js';
import { decide } from '../src/game/inbox.js';
import { makeOffer } from '../src/game/market.js';
import { migrate } from '../src/game/migrate.js';
import type { World } from '../src/game/model.js';
import { answerPartner, offerPartner, partnersSummer, slotValue } from '../src/game/sponsors.js';
import { fixtureLeague, leagueClubs } from '../src/game/leagues.js';
import { addFinance, SCHEMA, createWorld, freeAgents, payroll, roster } from '../src/game/world.js';
import { financesView } from '../src/server/financeView.js';

const game = (seed = 41, club = 'uni') => { const w = createWorld(seed, 'T', 'fi' + seed, realDatabase()); chooseClub(w, club); w.liveMode = 'off'; return w; };
const until = (w: World, date: string) => { let g = 0; while (w.date < date && w.userClubId && g++ < 300) advance(w); };

describe('finanzas en profundidad', { timeout: 120_000 }, () => {
  it('abonados y asistencia de la liga se parecen a los reales', () => {
    const w = game();
    const clubs = leagueClubs(w, 'acb');
    const holders = clubs.reduce((s, c) => s + estimateSeasonTickets(c), 0);
    // Temporada 2025-26: 107.460 abonados
    expect(holders).toBeGreaterThan(95_000);
    expect(holders).toBeLessThan(120_000);
    seasonTicketCampaign(w);
    const liga = w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga' && fixtureLeague(f) === 'acb' && f.phase === 'regular');
    expect(liga).toHaveLength(306);
    const mean = liga.reduce((s, f) => s + expectedGate(w, f).attendance, 0) / liga.length;
    // Media real: 6.936 espectadores
    expect(mean).toBeGreaterThan(6_200);
    expect(mean).toBeLessThan(7_600);
  });

  it('la demanda baja con el precio y no se puede ganar más poniendo precios absurdos', () => {
    expect(priceFactor(20, 20)).toBeCloseTo(1, 5);
    const revenue = (p: number) => p * priceFactor(p, 20);
    expect(revenue(22)).toBeGreaterThanOrEqual(revenue(20) * 0.99);
    expect(revenue(60)).toBeLessThan(revenue(20) * 0.5);
    expect(revenue(8)).toBeLessThan(revenue(20) * 0.7);
    const w = game();
    const c = w.clubs.uni;
    const big = w.fixtures.find(f => f.homeId === 'uni' && f.awayId === 'rma' && (f.comp ?? 'liga') === 'liga')!;
    expect(gateKind(w, big)).toBe('grande');
    const curve = gateCurve(w, c, 'normal')!;
    expect(curve.games).toBeGreaterThan(10);
    expect(curve.points[0].people).toBeGreaterThan(curve.points.at(-1)!.people);
  });

  it('las cuentas del mes cuadran con la caja y la previsión acierta', () => {
    const w = game(42);
    const c = w.clubs.uni;
    const start = c.balance;
    until(w, '2026-10-02');
    const plan = cashForecast(w, c);
    const guess = plan.points.find(p => p.ym === '2026-12')!.end;
    until(w, '2027-01-02');
    if (w.userClubId !== 'uni') return;
    const sum = c.books!.reduce((s, b) => s + Object.values(b.items).reduce((a, v) => a + v!, 0), 0);
    expect(c.balance).toBeCloseTo(start + sum, 0);
    const total = ledgerTotals(w, c);
    expect(total.income + total.expense).toBeCloseTo(c.balance - start, 0);
    const real = c.books!.find(b => b.ym === '2026-12')!.end;
    expect(Math.abs(real - guess)).toBeLessThan(payroll(w, 'uni') * 0.05);
    expect(w.news.some(n => /^Cuentas de noviembre/.test(n.title))).toBe(true);
    expect(health(w, c).grade).toMatch(/[A-E]/);
    expect(commitments(w, 'uni')[0].amount).toBe(payroll(w, 'uni'));
  });

  it('préstamos: límite, cuota mensual y cancelación', () => {
    const w = game(43);
    const c = w.clubs.uni, before = c.balance;
    const t = bankTerms(w, c);
    expect(t.limit).toBeGreaterThan(500_000);
    expect(() => takeLoan(w, t.limit * 2, 24)).toThrow(/presta/);
    takeLoan(w, 600_000, 12);
    expect(c.balance).toBe(before + 600_000);
    expect(bankTerms(w, c).limit).toBeLessThan(t.limit);
    until(w, '2026-11-02');
    if (!c.bankLoans) return;
    expect(c.bankLoans[0].left).toBeLessThan(600_000);
    expect(ledgerTotals(w, c).items.banco).toBeLessThan(600_000);
    repayLoan(w, c.bankLoans[0].id);
    expect(c.bankLoans).toHaveLength(0);
  });

  it('números rojos: aviso, bloqueo de fichajes y salidas', () => {
    const w = game(44);
    const c = w.clubs.uni;
    w.phase = 'regular'; w.date = '2026-11-01';
    addFinance(w, 'uni', 'Prueba', -c.balance - payroll(w, 'uni') * 0.1);
    monthlyClose(w);
    expect(c.crisis?.blocked).toBe(true);
    expect(signingsBlocked(w, 'uni')).toMatch(/bloqueado/);
    const free = freeAgents(w).find(p => p.nationality === 'ESP')!;
    expect(makeOffer(w, 'uni', free.id, 5_000_000, 1).message).toMatch(/bloqueado/);
    const n = w.news.find(x => x.decision?.type === 'crisis')!;
    expect(n.important).toBe(true);
    const conf = c.boardConfidence;
    expect(decide(w, n.id, 'entidad').ok).toBe(true);
    expect(c.balance).toBeGreaterThanOrEqual(0);
    expect(c.boardConfidence).toBeLessThan(conf);
    expect(signingsBlocked(w, 'uni')).toMatch(/verano/);
    // Aplazar nóminas da aire hoy y se paga dentro de dos meses
    delete c.crisis;
    const cash = c.balance;
    answerCrisis(w, 'aplazar', 0);
    expect(c.balance).toBeGreaterThan(cash);
    expect(w.payables!.some(x => /nómina aplazada/.test(x.concept))).toBe(true);
    expect(roster(w, 'uni')[0].moodEvents!.some(e => e.key === 'impagos')).toBe(true);
  });

  it('la junta: peticiones con espera y dinero entre sueldos y fichajes', () => {
    const w = game(45);
    const c = w.clubs.uni;
    askBoard(w, 'fichajes');
    expect(() => askBoard(w, 'salarios')).toThrow(/hace poco/);
    const [s, t] = [c.salaryBudget, c.transferBudget];
    shiftBudget(w, 'salarios', 100_000);
    expect(c.salaryBudget).toBe(s + 100_000);
    expect(c.transferBudget).toBe(t - 100_000);
    expect(() => shiftBudget(w, 'fichajes', 90_000_000)).toThrow(/Solo quedan/);
  });

  it('campañas de marketing: cuestan dinero, tienen efecto y no se repiten sin esperar', () => {
    const w = game(46);
    const c = w.clubs.uni;
    seasonTicketCampaign(w);
    const f = w.fixtures.find(x => x.homeId === 'uni' && (x.comp ?? 'liga') === 'liga' && gateKind(w, x) === 'normal')!;
    w.date = addDays(f.date, -10); w.phase = 'regular';
    for (const x of w.fixtures) if (x.date < w.date) x.result = { home: 80, away: 70, gameId: '', ot: false };
    const before = expectedGate(w, f).attendance, cash = c.balance;
    runCampaign(w, 'familias');
    expect(expectedGate(w, f).attendance).toBeGreaterThan(before);
    expect(c.balance).toBeLessThan(cash);
    expect(() => runCampaign(w, 'familias')).toThrow();
    w.date = '2026-12-20';
    const holders = c.seasonTickets!;
    runCampaign(w, 'medioabono');
    expect(c.seasonTickets!).toBeGreaterThan(holders);
  });

  it('patrocinadores secundarios: oferta, regateo, firma y final del contrato', () => {
    const w = game(47);
    const c = w.clubs.uni;
    c.partners = [];
    const o = offerPartner(w, 'pabellon');
    expect(o.amount).toBeGreaterThan(slotValue(w, c, 'pabellon') * 0.8);
    const r = answerPartner(w, o.id, 'subir');
    if (!r.closed) {
      expect(answerPartner(w, o.id, 'subir').ok).toBe(false);
      const old = c.arenaName;
      expect(answerPartner(w, o.id, 'firmar').ok).toBe(true);
      expect(c.arenaName).toBe(`${o.name} Arena`);
      expect(w.news.find(n => n.decision?.payload?.offerId === o.id)!.decision!.resolved).toBe('firmar');
      c.partners![0].yearsLeft = 1;
      partnersSummer(w);
      expect(c.partners).toHaveLength(0);
      expect(c.arenaName).toBe(old);
    }
    expect(categoryOf('Patrocinadores secundarios (jornada)')).toBe('patrocinio');
  });

  it('primas de equipo: se pagan solo si se cumple el objetivo', () => {
    const w = game(48);
    const c = w.clubs.uni;
    answerBonus(w, 'alta', { goal: 'playoffs', hi: '300000', lo: '100000' });
    const cash = c.balance;
    payTeamBonus(w, { place: 12, playoffs: false, final: false, champ: false, relegated: false });
    expect(c.balance).toBe(cash);
    payTeamBonus(w, { place: 5, playoffs: true, final: false, champ: false, relegated: false });
    expect(c.balance).toBe(cash - 300_000);
  });

  it('una partida anterior se adapta: precios, abonados y cuentas por meses sin tocar la caja', () => {
    const w = game(49);
    until(w, '2026-12-01');
    if (!w.userClubId) return;
    const old = JSON.parse(gunzipSync(gzipSync(JSON.stringify(w))).toString()) as World;
    const c = old.clubs[old.userClubId!], cash = c.balance;
    // Como lo guardaba la versión anterior
    old.schema = 15;
    c.ticketPrice = Math.round(14 + c.prestige * 0.25); c.seasonTicketPrice = 335; c.seasonTickets = 5200;
    delete c.books; delete c.partners;
    migrate(old);
    expect(old.schema).toBe(SCHEMA);
    expect(c.balance).toBe(cash);
    expect(c.ticketPrice).toBe(refPrice(c));
    expect(c.seasonTickets).toBeGreaterThan(7_500);
    expect(c.books!.length).toBeGreaterThan(1);
    expect(c.books!.at(-1)!.end).toBeCloseTo(cash, 0);
    expect(financesView(old, c.id).months.length).toBeGreaterThan(1);
  });

  it('un año entero día a día: los mensajes del área económica no inundan el buzón y el cierre queda guardado', () => {
    const w = game(50, 'bkn');
    const seen = new Map<string, number>(), ids = new Set<string>();
    for (let i = 0; i < 420 && w.userClubId === 'bkn' && w.season === 2026; i++) {
      // Día a día hasta Navidad y a saltos el resto
      const r = w.date < '2026-12-24' ? advanceDay(w) : advance(w);
      if (r.stop === 'preview') confirmPrematch(w);
      for (const n of w.news.slice(0, 30)) if (!ids.has(n.id) && /comercial|financiera|capitanes/i.test(n.from ?? '')) { ids.add(n.id); const k = n.decision?.type ?? 'aviso'; seen.set(k, (seen.get(k) ?? 0) + 1); }
    }
    // Una en agosto y otra al empezar la temporada siguiente
    expect(seen.get('abonos')).toBe(w.season === 2027 ? 2 : 1);
    expect(seen.get('primas')).toBe(1);
    expect(seen.get('partner') ?? 0).toBeLessThan(18);
    expect(seen.get('aviso') ?? 0).toBeLessThan(26);
    if (w.season === 2027) {
      expect(w.clubs.rma.closedSeasons!.at(-1)!.season).toBe(2026);
      expect(leagueFinance(w)).toHaveLength(18);
    }
  });
});
