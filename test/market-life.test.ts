import { leagueIdOf } from '../src/game/leagues.js';
import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { advance, chooseClub } from '../src/game/game.js';
import { addDays } from '../src/game/dates.js';
import { decide } from '../src/game/inbox.js';
import { notForSale } from '../src/game/pressure.js';
import { loanIn, loanQuote } from '../src/game/loans.js';
import { completeSquad, missingPlayers, sellerAsk, sign, waitingDiscount } from '../src/game/market.js';
import { marketDaily } from '../src/game/marketlife.js';
import { canInscribe, canSign, inscriptions, MAX_INSCRIPTIONS, maxNonEu } from '../src/game/moves.js';
import { acceptCounter, activeNegotiation, startNegotiation, tidyNegotiations } from '../src/game/negotiation.js';
import { counterBid } from '../src/game/transfers.js';
import { setTeam } from '../src/game/rosters.js';
import { returnLoans } from '../src/game/youth.js';
import { createWorld, freeAgents, licenseOf, nonEuCount, payroll, roster } from '../src/game/world.js';
import { marketLiveView } from '../src/server/views.js';

const game = (seed = 12, club = 'uni') => { const w = createWorld(seed, 'T', 'mk' + seed, realDatabase()); chooseClub(w, club); return w; };
/** La plantilla real de Unicaja está llena: se hacen huecos para fichar */
const makeRoom = (w: ReturnType<typeof game>, n = 3) => { for (const p of roster(w, 'uni').sort((a, b) => overall(a) - overall(b)).slice(0, n)) { p.teamId = null; p.contract = null; } };
const inSeason = (w: ReturnType<typeof game>, date: string) => { w.phase = 'regular'; w.date = date; };

describe('mercado vivo', () => {
  it('los demás clubes fichan durante la temporada sin saltarse las reglas', () => {
    const w = game(9);
    let g = 0;
    // Dos extracomunitarios, o tres si juegan en Europa; Baskonia empieza con cuatro, como en la realidad, y no puede sumar ninguno más
    const ext = new Map(Object.keys(w.clubs).map(id => [id, Math.max(maxNonEu(w, id), nonEuCount(w, id))]));
    while (w.phase !== 'offseason' && (w.phase as string) !== 'chooseClub' && g++ < 260) {
      advance(w);
      if (w.phase !== 'regular') continue;
      for (const c of Object.values(w.clubs)) {
        const n = roster(w, c.id).length;
        if (c.id !== w.userClubId) { expect(n).toBeGreaterThanOrEqual(10); expect(nonEuCount(w, c.id)).toBeLessThanOrEqual(ext.get(c.id)!); }
        expect(n).toBeLessThanOrEqual(18);
      }
    }
    const moves = (w.moves ?? []).filter(m => m.season === 2026 && m.date > '2026-09-25');
    const incoming = moves.filter(m => m.to && w.clubs[m.to] && m.kind !== 'renovacion');
    expect(incoming.length).toBeGreaterThan(12);
    expect(incoming.length).toBeLessThan(110);
    // Tras el 28 de febrero no hay cambios entre clubes de la misma liga, y nadie pasa de 20 inscritos
    expect(incoming.filter(m => m.date > '2027-02-28' && m.from && w.clubs[m.from] && leagueIdOf(w, m.from) === leagueIdOf(w, m.to!))).toHaveLength(0);
    for (const c of Object.values(w.clubs)) expect(inscriptions(w, c.id).length).toBeLessThanOrEqual(MAX_INSCRIPTIONS);
    expect(w.press.some(p => p.tag === 'mercado')).toBe(true);
  }, 60_000);

  it('un rival se mete en tu negociación, encarece el precio y puede llevarse al jugador', () => {
    const w = game(3);
    inSeason(w, '2026-11-02');
    makeRoom(w);
    const p = freeAgents(w).filter(x => licenseOf(x) !== 'EXT').sort((a, b) => overall(b) - overall(a))[0];
    w.clubs.uni.salaryBudget = 60_000_000;
    const n = startNegotiation(w, p.id).negotiation!;
    n.expires = '2027-03-01';
    const first = n.rounds[0].terms.salary;
    let guard = 0;
    while (!n.rival && n.status === 'open' && guard++ < 90) { w.date = addDays(w.date, 1); marketDaily(w); tidyNegotiations(w); }
    expect(n.rival).toBeTruthy();
    expect(n.heat!).toBeGreaterThan(1);
    expect(n.rounds.at(-1)!.terms.salary).toBeGreaterThan(first);
    expect(w.news.some(x => x.important && x.title.includes(p.name))).toBe(true);
    // Si aceptas a tiempo, firma contigo
    expect(acceptCounter(w, n.id).agreed).toBe(true);
    expect(w.players[p.id].teamId).toBe('uni');
  });

  it('los agentes libres piden menos según pasan los meses', () => {
    const w = game(4);
    const p = freeAgents(w)[0];
    expect(waitingDiscount(w, p)).toBe(1);
    inSeason(w, '2027-01-15');
    expect(waitingDiscount(w, p)).toBeLessThan(0.85);
  });

  it('contrato temporal: avisa, se puede ampliar y si no, se acaba', () => {
    const w = game(5);
    inSeason(w, '2026-11-10');
    const [a, b] = freeAgents(w);
    for (const p of [a, b]) sign(w, 'uni', p, 80_000, 1, 0, '2026-12-10');
    while (w.date < '2026-12-06') { w.date = addDays(w.date, 1); marketDaily(w); }
    const note = w.news.find(n => n.decision?.type === 'temp' && n.decision.payload!.playerId === a.id)!;
    expect(decide(w, note.id, 'extend').ok).toBe(true);
    while (w.date < '2026-12-12') { w.date = addDays(w.date, 1); marketDaily(w); }
    expect(w.players[a.id].teamId).toBe('uni');
    expect(w.players[a.id].contract!.until).toBeUndefined();
    expect(w.players[b.id].teamId).toBeNull();
  });

  it('traspaso a plazos y con un jugador a cambio', () => {
    const w = game(6);
    const c = w.clubs.uni;
    c.transferBudget = 8_000_000; c.salaryBudget = 90_000_000;
    const target = Object.values(w.players).find(p => p.teamId && p.teamId !== 'uni' && !p.youth && (sellerAsk(w, p) ?? 0) > 400_000 && p.nationality !== 'EXT' && overall(p) > 70 && !notForSale(w, p))!;
    const ask = sellerAsk(w, target)!;
    const swap = roster(w, 'uni').filter(p => p.nationality !== 'EXT').sort((a, b) => overall(a) - overall(b))[4];
    expect(startNegotiation(w, target.id, Math.round(ask * 0.3)).ok).toBe(false);
    const r = startNegotiation(w, target.id, Math.round(ask * 1.1), { plazos: 2, swapId: swap.id });
    expect(r.ok).toBe(true);
    const seller = target.teamId!, before = c.balance;
    expect(acceptCounter(w, r.negotiation!.id).agreed).toBe(true);
    expect(target.teamId).toBe('uni');
    expect(w.players[swap.id].teamId).toBe(seller);
    expect(w.payables).toHaveLength(1);
    expect(before - c.balance).toBeLessThan(ask * 0.75);
    const due = w.payables![0].due, cash = c.balance;
    w.phase = 'regular'; w.date = due; marketDaily(w);
    expect(w.payables).toHaveLength(0);
    expect(c.balance).toBeLessThan(cash);
  });

  it('cesiones: llega hasta final de temporada y vuelve a su club', () => {
    const w = game(7);
    makeRoom(w);
    w.clubs.uni.salaryBudget = 90_000_000; w.clubs.uni.transferBudget = 2_000_000;
    const at = (abroad: boolean) => Object.values(w.players).find(p => (abroad ? !!p.abroad : !!p.teamId && p.teamId !== 'uni') && !p.youth && p.nationality !== 'EXT' && overall(p) > 68 && loanQuote(w, p).ok)!;
    for (const p of [at(true), at(false)]) {
      const from = p.teamId ?? p.abroad!.clubId;
      expect(loanIn(w, p.id).ok).toBe(true);
      expect(p.teamId).toBe('uni');
      returnLoans(w);
      expect(p.teamId ?? p.abroad?.clubId).toBe(from);
      expect(p.loan).toBeUndefined();
    }
  });

  it('cláusula, contraoferta y petición de salida se deciden en el buzón', () => {
    const w = game(8);
    inSeason(w, '2026-12-01');
    const p = roster(w, 'uni').sort((a, b) => overall(b) - overall(a))[0];
    w.clubs.uni.salaryBudget = 90_000_000;
    p.rapport = 95; p.morale = 95;
    const news = { id: 'nx', date: w.date, title: 'x', body: '', kind: 'transfer' as const, read: false, decision: { type: 'clause' as const, payload: { playerId: p.id }, options: [{ key: 'raise', label: '' }, { key: 'let', label: '' }] } };
    w.news.unshift(news);
    w.raids = [{ newsId: 'nx', playerId: p.id, clubId: 'rma', fee: 3_000_000, salary: 1_500_000, until: '2026-12-04' }];
    const cash = w.clubs.uni.balance;
    expect(decide(w, 'nx', 'let').ok).toBe(true);
    expect(p.teamId).toBe('rma');
    expect(w.clubs.uni.balance - cash).toBe(3_000_000);
    // Contraoferta: solo una vez
    const q = roster(w, 'uni')[1];
    w.offers = [{ id: 'o1', playerId: q.id, clubId: 'rma', fee: 300_000, date: w.date, expires: '2026-12-20' }];
    counterBid(w, 'o1');
    if (w.offers.length) expect(w.offers[0].countered).toBe(true);
    // Un mes muy descontento: pide salir
    q.morale = 10;
    for (let i = 0; i < 45 && !w.news.some(n => n.decision?.type === 'leave'); i++) { w.date = addDays(w.date, 1); q.morale = 10; marketDaily(w); }
    const leave = w.news.find(n => n.decision?.type === 'leave')!;
    expect(decide(w, leave.id, 'list').ok).toBe(true);
    expect(w.players[leave.decision!.payload!.playerId].listed).toBeTruthy();
  });

  it('plazos e inscripciones', () => {
    const w = game(10);
    const other = roster(w, 'bkn')[0];
    expect(canSign(w, 'uni', other)).toBe(true);
    inSeason(w, '2027-03-05');
    expect(canSign(w, 'uni', other)).toBe(false);
    expect(startNegotiation(w, other.id, 50_000_000).message).toMatch(/28 de febrero/);
    inscriptions(w, 'uni').push(...Array.from({ length: 20 }, (_, i) => 'x' + i));
    const fa = freeAgents(w)[0];
    expect(canInscribe(w, 'uni', fa.id)).toBe(false);
    expect(startNegotiation(w, fa.id).message).toMatch(/20 jugadores inscritos/);
    const v = marketLiveView(w);
    expect(v.window.domestic).toBe(false);
    expect(v.inscriptions.max).toBe(20);
    expect(payroll(w, 'uni')).toBeGreaterThan(0);
    expect(activeNegotiation(w, fa.id)).toBeUndefined();
  });

  it('con menos de 10 jugadores no se puede seguir, y la dirección deportiva puede completar la plantilla', () => {
    const w = game(11);
    const out = roster(w, 'uni').slice(5);
    for (const p of out) { setTeam(p, null); p.contract = null; }
    expect(missingPlayers(w)).toBe(5);
    expect(() => advance(w)).toThrow(/al menos 10 jugadores/);
    const r = completeSquad(w);
    expect(r.signed).toHaveLength(7);
    expect(roster(w, 'uni')).toHaveLength(12);
    expect(missingPlayers(w)).toBe(0);
    // Dentro del margen salarial, de todos los puestos y con jugadores de formación
    expect(payroll(w, 'uni')).toBeLessThanOrEqual(w.clubs.uni.salaryBudget);
    expect(new Set(roster(w, 'uni').map(p => p.position)).size).toBe(5);
    expect(roster(w, 'uni').filter(p => p.homegrown).length).toBeGreaterThanOrEqual(4);
    expect(() => completeSquad(w)).toThrow(/12 jugadores/);
    advance(w);
    // Sin margen ni inscripciones libres, suben los de la cantera
    const w2 = game(12);
    inSeason(w2, '2027-01-10');
    for (const p of roster(w2, 'uni').slice(9)) { setTeam(p, null); p.contract = null; }
    w2.clubs.uni.inscribed = { season: w2.season, ids: Array.from({ length: 20 }, (_, i) => 'x' + i) };
    const kids = Object.values(w2.players).filter(p => p.teamId === 'uni' && p.youth).map(p => p.id);
    const up = completeSquad(w2);
    expect(kids).toContain(up.signed[0].id);
    expect(w2.players[up.signed[0].id].youth).toBeFalsy();
    expect(missingPlayers(w2)).toBe(0);
  });
});
