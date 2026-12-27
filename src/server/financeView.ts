// Vista de las finanzas del club del usuario: cuentas por meses y temporadas, previsión, sueldos, precios, patrocinio,
// banco y junta, y comparación con el resto de la liga.
import { overall } from '../engine/engine.js';
import { CAT_LABEL, GATE_LABEL, estimateSeasonTickets, euroComp, ledgerTotals, priceFor, projection, refFor, refPrice, type FinCat, type GateKind } from '../game/economy.js';
import {
  ASK_DAYS, CAMPAIGNS, upcoming, GOAL_TEXT, LOAN_MONTHS, askAmount, askMood, bankTerms, campaignState, cashForecast, commitments, gateCurve, halfTickets, health, leagueFinance, loanPayment,
  seasonCurve, seasonLeft, seasonRef, signingsBlocked, type AskKind, type CampaignKey,
} from '../game/finance.js';
import type { World } from '../game/model.js';
import { KIND_TEXT, SLOTS, mainValue, slotValue, type PartnerSlot } from '../game/sponsors.js';
import { payScale } from '../game/market.js';
import { licenseOf, marketSalary, payroll, lentBy, roster, salaryShare, roundMoney } from '../game/world.js';
import { portraitUrl } from '../game/portraits.js';
import { clubSummary } from './views.js';

const POS = ['', 'B', 'E', 'A', 'AP', 'P'];
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function financesView(w: World, id: string) {
  const c = w.clubs[id];
  const real = ledgerTotals(w, c), proj = projection(w, c), pay = payroll(w, id);
  const cats = Object.keys(CAT_LABEL) as FinCat[];
  const cash = cashForecast(w, c), euro = euroComp(w, id), terms = bankTerms(w, c), mood = askMood(w, c);
  const staff = (w.scouts ?? []).reduce((s, x) => s + x.salary, 0) + (w.staff ?? []).reduce((s, x) => s + x.salary, 0);
  const kinds: GateKind[] = ['normal', 'grande', ...(euro ? ['europa' as const] : []), 'playoff'];
  const scale = payScale(w, id);
  const wait = c.boardAsk?.last ? Math.max(0, ASK_DAYS - days(c.boardAsk.last, w.date)) : 0;
  return {
    club: clubSummary(w, c),
    board: { salaryBudget: c.salaryBudget, payroll: pay, transferBudget: c.transferBudget, balance: Math.round(c.balance), confidence: c.boardConfidence },
    blocked: signingsBlocked(w, id), crisis: c.crisis ? { since: c.crisis.since, months: c.crisis.months } : null,
    health: health(w, c),
    // Caja: lo pasado, mes a mes, y lo previsto hasta junio
    months: (c.books ?? []).slice(-18).map(b => ({
      ym: b.ym, end: Math.round(b.end), items: Object.fromEntries(Object.entries(b.items).map(([k, v]) => [k, Math.round(v!)])),
      income: Math.round(Object.values(b.items).reduce((s, v) => s + Math.max(0, v!), 0)), expense: Math.round(Object.values(b.items).reduce((s, v) => s + Math.min(0, v!), 0)),
    })),
    forecast: cash,
    soon: upcoming(w, c),
    season: cats.map(k => ({ key: k, label: CAT_LABEL[k], real: Math.round(real.items[k] ?? 0), forecast: proj.items[k] != null ? Math.round(proj.items[k]!) : null }))
      .filter(r => r.real !== 0 || (r.forecast ?? 0) !== 0),
    labels: CAT_LABEL,
    totals: { income: Math.round(real.income), expense: Math.round(real.expense), forecastIncome: Math.round(proj.income) },
    closed: [...(c.closedSeasons ?? [])].reverse(),
    // Sueldos
    commitments: commitments(w, id), staffCost: staff,
    contracts: [...roster(w, id), ...lentBy(w, id).filter(p => salaryShare(p, id) > 0)].filter(p => p.contract).sort((a, b) => salaryShare(b, id) - salaryShare(a, id)).map(p => ({
      id: p.id, name: p.name, pos: POS[p.position], age: p.age, portrait: portraitUrl(w, p), license: licenseOf(p), rating: Math.round(overall(p) / 5),
      // De los cedidos, solo la parte de su sueldo que paga el club
      salary: Math.round(salaryShare(p, id)), share: Math.round((1000 * salaryShare(p, id)) / Math.max(1, pay)) / 10, years: p.contract!.years, option: p.contract!.option && p.contract!.option !== 'none' ? p.contract!.option : null,
      fair: roundMoney(marketSalary(p, w) * scale * salaryShare(p, id) / Math.max(1, p.contract!.salary)), loan: !!p.loan && p.teamId === id, away: p.teamId !== id, until: p.contract!.until ?? null,
    })),
    payables: (w.payables ?? []).filter(x => x.clubId === id).sort((a, b) => a.due.localeCompare(b.due)).map(x => ({ concept: x.concept, amount: x.amount, due: x.due })),
    // Afición y precios
    fans: {
      fanBase: c.fanBase, seasonTickets: c.seasonTickets ?? 0, capacity: c.arenaCapacity, arenaName: c.arenaName ?? null, mood: Math.round((c.fanMood ?? 0.5) * 100),
      avgAttendance: c.gate?.season === w.season && c.gate.games ? Math.round(c.gate.total / c.gate.games) : null,
    },
    prices: {
      reference: refPrice(c),
      kinds: kinds.map(k => {
        const curve = gateCurve(w, c, k);
        return { key: k, label: k === 'europa' ? (euro === 'EL' ? 'Partido de Euroliga' : 'Partido europeo') : GATE_LABEL[k], price: priceFor(c, k, euro ?? undefined), reference: refFor(c, k, euro ?? undefined), custom: k === 'normal' || c.prices?.[k] != null, curve };
      }),
      seasonTicket: { price: c.seasonTicketPrice ?? 0, reference: seasonRef(c), locked: c.stSeason === w.season, estimate: estimateSeasonTickets(c), curve: seasonCurve(c) },
    },
    campaigns: (Object.keys(CAMPAIGNS) as CampaignKey[]).map(k => ({ key: k, label: CAMPAIGNS[k].label, text: CAMPAIGNS[k].text + (k === 'medioabono' ? ` Ahora se venderían unos ${halfTickets(c).toLocaleString('es-ES')}.` : ''), ...campaignState(w, c, k) })),
    // Patrocinio
    sponsor: { deal: c.sponsor ?? null, offers: w.sponsorOffers ?? [], value: mainValue(c), kinds: KIND_TEXT },
    partners: (Object.keys(SLOTS) as PartnerSlot[]).map(k => ({
      slot: k, label: SLOTS[k].label, text: SLOTS[k].text, value: slotValue(w, c, k), deal: (c.partners ?? []).find(d => d.slot === k) ?? null, offer: (w.partnerOffers ?? []).find(o => o.slot === k) ?? null,
    })),
    // Banco y junta
    ownerSupport: c.ownerSupport ?? 0,
    bank: { ...terms, months: LOAN_MONTHS, sample: LOAN_MONTHS.map(m => ({ months: m, per100: loanPayment(100_000, terms.rate, m) })), loans: (c.bankLoans ?? []).map(l => ({ ...l, left: Math.round(l.left) })) },
    ask: { label: mood.label, chance: Math.round(mood.chance * 100), reasons: mood.reasons, wait, amounts: Object.fromEntries((['salarios', 'fichajes', 'caja'] as AskKind[]).map(k => [k, askAmount(w, c, k)])) as Record<AskKind, number>, canCash: c.balance <= pay * 0.1 },
    shift: { left: seasonLeft(w), toTransfers: Math.max(0, c.salaryBudget - pay), toWages: c.transferBudget },
    bonus: c.teamBonus?.season === w.season ? { amount: c.teamBonus.amount, text: GOAL_TEXT[c.teamBonus.goal] } : null,
    league: leagueFinance(w),
    entries: (w.finances[id] ?? []).slice().reverse().slice(0, 200),
  };
}
