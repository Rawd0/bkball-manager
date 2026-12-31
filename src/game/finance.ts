// Finanzas del club del usuario en profundidad: cierre de mes, previsión de caja, compromisos salariales, préstamos,
// crisis de caja, peticiones a la junta, campañas de marketing y primas de la plantilla. Lo que es común a todos los
// clubes (ingresos, demanda, presupuestos) está en economy.ts.
import { addDays } from './dates.js';
import { MONEY, clubInfo } from './competitions.js';
import {
  ST_SHARE, arenaMonth, estimateSeasonTickets, euroComp, expectedGate, gateKind, ledgerTotals, loanMonth, merchMonth, partnerIncome, projection, refFor, refPrice,
  type FinCat, type GateKind,
} from './economy.js';
import type { ClubRecord, Fixture, Objective, PlayerRecord, World } from './model.js';
import { moodEvent } from './mood.js';
import { activeLeagues, defOf, expectedPlace, fixtureLeague, homeGames, leagueClubs, type LeagueId, leagueIdOf, userLeague } from './leagues.js';
import { compOf, fullRound, standings } from './season.js';
import { dropLineups } from './lineups.js';
import { friendlyMoney } from './preseason.js';
import { leaveSponsors } from './sponsors.js';
import { addFinance, addNews, fmtMoney, lentBy, makeRng, nextId, payroll, roster, roundMoney } from './world.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const MONTH = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const monthName = (ym: string) => MONTH[Number(ym.slice(5, 7)) - 1];
const nextMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${fmtMoney(Math.abs(v))}`;
const userClub = (w: World) => (w.userClubId ? w.clubs[w.userClubId] : null);

// ---------- Cierre de temporada ----------
export interface SeasonBook {
  season: number; clubName: string; income: number; expense: number; balance: number; payroll: number; place: number | null; attendance: number | null;
  items: Partial<Record<FinCat, number>>;
}

/** Al acabar la temporada se guardan las cuentas de todos los clubes (antes de cambiar de año) */
export function closeSeason(w: World): void {
  const place = new Map(activeLeagues(w).flatMap(id => standings(w, id).map((r, i) => [r.clubId, i + 1] as [string, number])));
  for (const c of Object.values(w.clubs)) {
    const t = ledgerTotals(w, c);
    const items: Partial<Record<FinCat, number>> = {};
    for (const [k, v] of Object.entries(t.items)) items[k as FinCat] = Math.round(v!);
    const book: SeasonBook = {
      season: w.season, clubName: c.name, income: Math.round(t.income), expense: Math.round(t.expense), balance: Math.round(c.balance), payroll: payroll(w, c.id),
      place: place.get(c.id) ?? null, attendance: c.gate?.season === w.season && c.gate.games ? Math.round(c.gate.total / c.gate.games) : null, items,
    };
    c.closedSeasons = [...(c.closedSeasons ?? []).filter(b => b.season !== w.season), book].slice(-12);
  }
}

// ---------- Previsión de caja ----------
export interface CashPoint { ym: string; income: number; expense: number; end: number }

/** Días que faltan en los que se paga una jornada: los que tienen una jornada casi entera. Un partido aplazado suelto no es otra jornada */
export function payDays(w: World, league: LeagueId, until = '9999'): string[] {
  const byDay = new Map<string, Fixture[]>();
  for (const f of w.fixtures) if (!f.result && f.date >= w.date && f.date <= until && f.phase === 'regular' && compOf(f) === 'liga') byDay.set(f.date, [...(byDay.get(f.date) ?? []), f]);
  return [...byDay].filter(([, l]) => fullRound(w, l, league)).map(([d]) => d);
}

/** Lo que está previsto que entre y salga cada mes hasta el 30 de junio, con lo que ya se sabe hoy (sin playoffs) */
export function cashForecast(w: World, c: ClubRecord): { points: CashPoint[]; end: number; low: CashPoint | null } {
  const last = `${w.season + 1}-06`;
  const from = w.date.slice(0, 7);
  const acc = new Map<string, CashPoint>();
  for (let ym = from; ym <= last; ym = nextMonth(ym)) acc.set(ym, { ym, income: 0, expense: 0, end: 0 });
  if (!acc.size) return { points: [], end: Math.round(c.balance), low: null };
  const add = (date: string, v: number) => { const p = acc.get(date.slice(0, 7)); if (p) { if (v >= 0) p.income += v; else p.expense += v; } };
  const mine = (id: string) => id === c.id;
  // Jornadas de liga que faltan: sueldos, patrocinadores, televisión y entidad se pagan por jornada
  const league = leagueIdOf(w, c.id), n = homeGames(c) * 2;
  const rounds = payDays(w, league).filter(d => !(d === w.date && w.preparedDay === w.date));
  const staff = (w.scouts ?? []).reduce((s, x) => s + x.salary, 0) + (w.staff ?? []).reduce((s, x) => s + x.salary, 0);
  for (const d of rounds) {
    add(d, (c.sponsorIncome + partnerIncome(c) + c.tvIncome + (c.ownerSupport ?? 0)) / n);
    add(d, -(payroll(w, c.id) + staff) / n);
  }
  // Partidos en casa y viajes europeos
  for (const f of w.fixtures) {
    if (f.result || f.date < w.date) continue;
    const comp = compOf(f);
    if (comp === 'amistoso') { if (f.group !== 'torneo' && (mine(f.homeId) || mine(f.awayId))) add(f.date, friendlyMoney(w, c, mine(f.homeId) ? f.awayId : f.homeId, mine(f.homeId))); continue; }
    if (mine(f.homeId) && !f.neutral) { const g = expectedGate(w, f); add(f.date, g.walk * g.perHead); add(f.date, -(3000 + g.attendance * 1.6)); }
    if (mine(f.awayId) && (comp === 'EL' || comp === 'EC' || comp === 'BCL')) add(f.date, -MONEY[comp].travel);
  }
  // Lo de cada mes
  const lv = c.facilities ?? { training: 2, youth: 2, commercial: 2 };
  let loans = (c.bankLoans ?? []).map(l => ({ left: l.left, monthly: l.monthly, rate: l.rate }));
  for (const ym of acc.keys()) {
    if (ym === from) continue;
    const d = ym + '-01';
    add(d, merchMonth(c));
    add(d, -arenaMonth(c) - (lv.training + lv.youth + lv.commercial) * 8000);
    for (const l of loans) { const i = l.left * l.rate / 12, pay = Math.min(l.monthly, l.left + i); l.left = l.left + i - pay; add(d, -pay); }
    loans = loans.filter(l => l.left > 1);
  }
  if (c.stSeason !== w.season && w.date < `${w.season}-09-02`) add(`${w.season}-09-01`, estimateSeasonTickets(c) * (c.seasonTicketPrice ?? 0));
  // Obras en marcha y plazos pendientes
  for (const p of c.projects ?? []) {
    const list = [...acc.keys()].filter(ym => ym > from && ym <= p.end.slice(0, 7));
    for (const ym of list) add(ym + '-01', -(p.cost - p.paid) / list.length);
  }
  for (const x of w.payables ?? []) if (x.clubId === c.id) add(x.due, -x.amount);
  let cash = c.balance;
  const points = [...acc.values()].map(p => { cash += p.income + p.expense; return { ym: p.ym, income: Math.round(p.income), expense: Math.round(p.expense), end: Math.round(cash) }; });
  const low = points.reduce((a, b) => (b.end < a.end ? b : a));
  return { points, end: points.at(-1)!.end, low };
}

/** Sueldos ya comprometidos para esta temporada y las tres siguientes */
export function commitments(w: World, clubId: string) {
  const list = roster(w, clubId).filter(p => p.contract), out = lentBy(w, clubId).filter(p => p.contract), futures = w.futures ?? [];
  // Los cedidos fuera vuelven en verano; los que han firmado con otro club, no siguen
  const leaves = (p: PlayerRecord) => futures.some(f => f.playerId === p.id && f.clubId !== clubId);
  return [0, 1, 2, 3].map(i => {
    const on = [...list.filter(p => (!p.loan && p.contract!.years > i && !(i > 0 && leaves(p))) || (i === 0 && p.loan)), ...(i ? out.filter(p => p.contract!.years > i && !leaves(p)) : [])];
    const come = i ? futures.filter(f => f.clubId === clubId && f.years >= i) : [];
    const opt = list.filter(p => !p.loan && p.contract!.years === i && p.contract!.option && p.contract!.option !== 'none');
    return {
      season: w.season + i, amount: Math.round(i ? on.reduce((s, p) => s + p.contract!.salary, 0) + come.reduce((s, f) => s + f.salary, 0) : payroll(w, clubId)), players: on.length + come.length, signed: come.length,
      optional: opt.reduce((s, p) => s + p.contract!.salary, 0), options: opt.length,
    };
  });
}

/** Salud económica: nota de la A a la E con sus motivos */
export function health(w: World, c: ClubRecord) {
  const p = projection(w, c), pay = payroll(w, c.id);
  const ratio = pay / Math.max(1, p.income), monthly = (pay + p.fixed) / 12;
  const debt = (c.bankLoans ?? []).reduce((s, l) => s + l.left, 0) + (w.payables ?? []).filter(x => x.clubId === c.id).reduce((s, x) => s + x.amount, 0);
  const f = cashForecast(w, c), own = p.income - (c.ownerSupport ?? 0);
  const cushion = c.balance / Math.max(1, monthly);
  let score = 70;
  const notes: { good: boolean; text: string }[] = [];
  const note = (good: boolean, d: number, text: string) => { score += d; notes.push({ good, text }); };
  if (ratio <= 0.72) note(true, 10, `La plantilla se lleva el ${Math.round(ratio * 100)} % de los ingresos: hay margen.`);
  else if (ratio > 0.86) note(false, -14, `La plantilla se lleva el ${Math.round(ratio * 100)} % de los ingresos: es mucho.`);
  else notes.push({ good: true, text: `La plantilla se lleva el ${Math.round(ratio * 100)} % de los ingresos: lo normal en la liga.` });
  if (c.balance < 0) note(false, -35, 'La caja está en números rojos.');
  else if (cushion < 1) note(false, -12, 'La caja no cubre un mes de gastos.');
  else if (cushion > 3) note(true, 12, `La caja cubre ${cushion.toLocaleString('es-ES', { maximumFractionDigits: 1 })} meses de gastos.`);
  if (f.end < 0) note(false, -18, `A este ritmo la temporada acaba con ${fmtMoney(f.end)} en caja.`);
  else if (f.low && f.low.end < 0) note(false, -10, `La caja bajará de cero en ${monthName(f.low.ym)}.`);
  if (debt > own * 0.2) note(false, -10, `Se deben ${fmtMoney(debt)} entre préstamos y plazos.`);
  const dep = (c.ownerSupport ?? 0) / Math.max(1, p.income);
  if (dep > 0.45) note(false, -4, `El ${Math.round(dep * 100)} % del dinero lo pone la entidad: dependéis de ella.`);
  else if (dep < 0.1) note(true, 5, 'El club vive casi solo de lo que genera.');
  score = clamp(score, 0, 100);
  return { score, grade: score >= 82 ? 'A' : score >= 66 ? 'B' : score >= 48 ? 'C' : score >= 30 ? 'D' : 'E', label: score >= 82 ? 'Muy sana' : score >= 66 ? 'Sana' : score >= 48 ? 'Justa' : score >= 30 ? 'Delicada' : 'Crítica', ratio, debt, notes };
}

// ---------- Banco ----------
export interface BankLoan { id: string; amount: number; rate: number; months: number; monthly: number; left: number; start: string }
export const LOAN_MONTHS = [12, 24, 36];

export function bankTerms(w: World, c: ClubRecord) {
  const own = projection(w, c).income - (c.ownerSupport ?? 0);
  const debt = (c.bankLoans ?? []).reduce((s, l) => s + l.left, 0);
  const limit = Math.max(0, Math.floor((own * 0.3 - debt) / 50_000) * 50_000);
  const rate = Math.round((0.052 + clamp(debt / Math.max(1, own), 0, 0.3) * 0.12 + (c.balance < 0 ? 0.018 : 0) + ((c.boardConfidence ?? 60) < 45 ? 0.008 : 0)) * 1000) / 1000;
  const why = (c.boardConfidence ?? 60) < 30 ? 'La junta no avala préstamos mientras no confíe en el proyecto.' : limit < 100_000 ? 'El banco no presta más: el club ya debe demasiado para lo que ingresa.' : null;
  return { limit: why ? 0 : limit, rate, debt: Math.round(debt), why };
}
export const loanPayment = (amount: number, rate: number, months: number) => Math.round((amount * rate / 12) / (1 - Math.pow(1 + rate / 12, -months)));

export function takeLoan(w: World, amount: number, months: number): string {
  const c = userClub(w)!, t = bankTerms(w, c);
  if (t.why) throw new Error(t.why);
  amount = Math.round(amount / 10_000) * 10_000;
  if (!(amount >= 100_000 && amount <= t.limit)) throw new Error(`El banco presta entre 100 mil € y ${fmtMoney(t.limit)}.`);
  if (!LOAN_MONTHS.includes(months)) throw new Error('Elige un plazo de 12, 24 o 36 meses.');
  const loan: BankLoan = { id: nextId(w, 'pr'), amount, rate: t.rate, months, monthly: loanPayment(amount, t.rate, months), left: amount, start: w.date };
  addFinance(w, c.id, 'Banco: préstamo recibido', amount);
  (c.bankLoans ??= []).push(loan);
  if (c.crisis && c.balance >= 0) endCrisis(w, c);
  return `Préstamo de ${fmtMoney(amount)} a ${months} meses al ${(t.rate * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %: ${fmtMoney(loan.monthly)} al mes.`;
}

export function repayLoan(w: World, id: string): string {
  const c = userClub(w)!, l = (c.bankLoans ?? []).find(x => x.id === id);
  if (!l) throw new Error('Ese préstamo ya no existe.');
  const cost = Math.round(l.left * 1.01);
  if (c.balance < cost) throw new Error(`Cancelarlo cuesta ${fmtMoney(cost)} y en caja hay ${fmtMoney(c.balance)}.`);
  addFinance(w, c.id, 'Banco: cancelación anticipada del préstamo', -cost);
  c.bankLoans = c.bankLoans!.filter(x => x !== l);
  return `Préstamo cancelado: ${fmtMoney(cost)} (con un 1 % de comisión).`;
}

// ---------- Crisis de caja ----------
/** null si se puede fichar; si no, el motivo */
export function signingsBlocked(w: World, clubId: string): string | null {
  const c = w.clubs[clubId];
  if (clubId !== w.userClubId || !c?.crisis?.blocked || roster(w, clubId).length < 12) return null;
  return c.balance < 0 ? `La junta ha bloqueado los fichajes hasta que la caja vuelva a estar en positivo (ahora: ${fmtMoney(c.balance)}).` : 'La junta puso dinero para tapar el agujero y no quiere más fichajes hasta el verano.';
}

function endCrisis(w: World, c: ClubRecord): void {
  const blocked = c.crisis!.blocked;
  delete c.crisis;
  addNews(w, 'board', 'La caja vuelve a estar en positivo', `Hay ${fmtMoney(c.balance)}.${blocked ? ' La junta levanta el bloqueo: ya puedes fichar.' : ''}`, { from: 'Dirección financiera', important: false, links: [{ label: 'Ver las cuentas', to: 'finanzas' }] });
}

function crisisMonth(w: World, c: ClubRecord): void {
  if (c.balance >= 0) { if (c.crisis && !c.crisis.until) endCrisis(w, c); return; }
  const pay = payroll(w, c.id);
  const first = !c.crisis;
  const k = (c.crisis ??= { since: w.date, months: 0, blocked: false });
  k.months++;
  const deep = k.months >= 3 || c.balance < -pay * 0.08;
  c.boardConfidence = clamp((c.boardConfidence ?? 60) - (deep ? 5 : 3), 0, 100);
  if (deep && !k.blocked) k.blocked = true;
  if (k.months >= 2 && c.balance < -pay * 0.05) for (const p of roster(w, c.id)) moodEvent(w, p, 'impagos', 'Cobran con retraso', -9, addDays(w.date, 35));
  const t = bankTerms(w, c), need = Math.ceil((-c.balance + pay * 0.04) / 50_000) * 50_000;
  addNews(w, 'board', first ? 'La caja está en números rojos' : k.blocked ? 'La junta interviene: no hay más fichajes' : 'La caja sigue en números rojos',
    `Faltan ${fmtMoney(-c.balance)}. ${k.blocked ? 'Hasta que la caja vuelva a estar en positivo no se puede fichar a nadie. ' : ''}${k.months >= 2 && c.balance < -pay * 0.05 ? 'Los jugadores están cobrando con retraso y lo notan. ' : ''}El descubierto cuesta un 8 % al año. ¿Cómo lo arreglamos?`,
    { from: 'Dirección financiera', important: true, links: [{ label: 'Ver las cuentas', to: 'finanzas' }], decision: {
      type: 'crisis', payload: { need: String(need) }, expires: addDays(w.date, 20), options: [
        ...(t.limit >= need ? [{ key: 'prestamo', label: `Pedir un préstamo de ${fmtMoney(need)}`, hint: `A 24 meses, al ${(t.rate * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %: ${fmtMoney(loanPayment(need, t.rate, 24))} al mes.` }] : []),
        { key: 'entidad', label: 'Que lo ponga la entidad', hint: 'Tapa el agujero, pero pierdes confianza y no habrá más fichajes hasta el verano.' },
        { key: 'aplazar', label: 'Aplazar parte de las nóminas', hint: `${fmtMoney(pay / 12 * 0.7)} que se pagarán dentro de dos meses. Al vestuario no le va a gustar.` },
        { key: 'esperar', label: 'Esperar a que entren ingresos', hint: 'El descubierto cuesta dinero y la junta se impacienta.' },
      ] } });
}

export function answerCrisis(w: World, option: string, need: number): string {
  const c = userClub(w)!;
  if (option === 'prestamo') return takeLoan(w, Math.max(100_000, need), 24);
  if (option === 'entidad') {
    const v = roundMoney(-Math.min(0, c.balance) + payroll(w, c.id) * 0.04);
    addFinance(w, c.id, 'Aportación extraordinaria de la entidad', v);
    c.boardConfidence = clamp((c.boardConfidence ?? 60) - 9, 0, 100);
    c.crisis = { since: w.date, months: c.crisis?.months ?? 1, blocked: true, until: `${w.season + 1}-06-30` };
    return `La entidad pone ${fmtMoney(v)}. A cambio, no habrá más fichajes hasta el verano.`;
  }
  if (option === 'aplazar') {
    const v = roundMoney(payroll(w, c.id) / 12 * 0.7);
    addFinance(w, c.id, 'Salarios de la plantilla: nómina aplazada', v);
    (w.payables ??= []).push({ id: nextId(w, 'pg'), clubId: c.id, concept: 'Salarios de la plantilla (nómina aplazada)', amount: v, due: addDays(w.date, 60) });
    for (const p of roster(w, c.id)) { moodEvent(w, p, 'impagos', 'Le habéis aplazado la nómina', -8, addDays(w.date, 60)); p.morale = clamp(p.morale - 4, 0, 100); }
    if (c.crisis && c.balance >= 0) endCrisis(w, c);
    return `Se aplazan ${fmtMoney(v)} hasta el ${addDays(w.date, 60).slice(8, 10)}/${addDays(w.date, 60).slice(5, 7)}. El vestuario lo acepta de mala gana.`;
  }
  return 'Esperaremos. El descubierto sigue costando dinero.';
}

// ---------- Cierre de mes ----------
/** El día que cambia el mes: resumen en el buzón y vigilancia de la caja */
export function monthlyClose(w: World): void {
  const c = userClub(w);
  if (!c || w.phase === 'chooseClub') return;
  const ym = w.date.slice(0, 7);
  const b = [...(c.books ?? [])].reverse().find(x => x.ym < ym);
  const list = Object.entries(b?.items ?? {}).filter(([, v]) => Math.abs(v ?? 0) >= 1000) as [FinCat, number][];
  if (b && list.length && w.phase !== 'offseason') {
    const income = list.filter(([, v]) => v > 0).reduce((s, [, v]) => s + v, 0), expense = list.filter(([, v]) => v < 0).reduce((s, [, v]) => s + v, 0);
    const f = cashForecast(w, c);
    addNews(w, 'board', `Cuentas de ${monthName(b.ym)}: ${signed(income + expense)}`,
      `Entraron ${fmtMoney(income)} y salieron ${fmtMoney(-expense)}. En caja quedan ${fmtMoney(c.balance)}. Previsión para el 30 de junio: ${fmtMoney(f.end)}${f.low && f.low.end < 0 ? `, con un bache en ${monthName(f.low.ym)} (${fmtMoney(f.low.end)})` : ''}.`,
      { from: 'Dirección financiera', important: false, links: [{ label: 'Ver las cuentas', to: 'finanzas?ver=cuentas' }] });
  }
  crisisMonth(w, c);
}

// ---------- La junta ----------
export type AskKind = 'salarios' | 'fichajes' | 'caja';
export const ASK_DAYS = 75;

/** Cómo ve la junta una petición ahora mismo, con sus motivos */
export function askMood(w: World, c: ClubRecord) {
  const f = cashForecast(w, c), pay = payroll(w, c.id);
  const reasons: { good: boolean; text: string }[] = [];
  let v = 0.3 + ((c.boardConfidence ?? 60) - 55) / 90;
  if ((c.boardConfidence ?? 60) >= 65) reasons.push({ good: true, text: 'Confían en tu trabajo.' });
  else if ((c.boardConfidence ?? 60) < 45) reasons.push({ good: false, text: 'No están convencidos con tu trabajo.' });
  if (f.end > pay * 0.12) { v += 0.2; reasons.push({ good: true, text: `La temporada acabará con dinero en caja (${fmtMoney(f.end)}).` }); }
  else if (f.end < pay * 0.02) { v -= 0.3; reasons.push({ good: false, text: `La previsión de caja es mala (${fmtMoney(f.end)} en junio).` }); }
  const table = standings(w, leagueIdOf(w, c.id)), row = table.findIndex(r => r.clubId === c.id), gp = table[row]?.gp ?? 0;
  if (gp >= 6) {
    const gap = expectedPlace(c) - (row + 1);
    v += clamp(gap * 0.035, -0.2, 0.2);
    if (gap >= 2) reasons.push({ good: true, text: 'El equipo va mejor de lo esperado.' });
    else if (gap <= -2) reasons.push({ good: false, text: 'El equipo va peor de lo esperado.' });
  }
  if ((c.fanMood ?? 0.5) >= 0.62) { v += 0.06; reasons.push({ good: true, text: 'La afición está ilusionada.' }); }
  if (c.crisis) { v -= 0.35; reasons.push({ good: false, text: 'Hay problemas de caja.' }); }
  v = clamp(v, 0.03, 0.92);
  return { chance: v, label: v >= 0.65 ? 'Buen momento para pedir' : v >= 0.4 ? 'Puede salir bien o mal' : 'Lo tienes difícil', reasons };
}

export const askAmount = (w: World, c: ClubRecord, kind: AskKind) => roundMoney(kind === 'salarios' ? c.salaryBudget * 0.05 : kind === 'fichajes' ? Math.max(100_000, c.salaryBudget * 0.045) : payroll(w, c.id) * 0.06);

export function askBoard(w: World, kind: AskKind): string {
  const c = userClub(w)!;
  if (c.boardAsk?.last && days(c.boardAsk.last, w.date) < ASK_DAYS) throw new Error(`Ya les has pedido dinero hace poco. Podrás volver a hacerlo dentro de ${ASK_DAYS - days(c.boardAsk.last, w.date)} días.`);
  if (kind === 'caja' && c.balance > payroll(w, c.id) * 0.1) throw new Error('Hay dinero en caja: la entidad no va a poner más.');
  const m = askMood(w, c), v = askAmount(w, c, kind);
  c.boardAsk = { ...c.boardAsk, last: w.date };
  const why = m.reasons.find(r => !r.good)?.text ?? 'Prefieren esperar.';
  if (!makeRng(w).chance(m.chance)) {
    c.boardConfidence = clamp((c.boardConfidence ?? 60) - 1, 0, 100);
    return `La junta dice que no. ${why}`;
  }
  c.boardConfidence = clamp((c.boardConfidence ?? 60) - 2, 0, 100);
  if (kind === 'salarios') c.salaryBudget += v;
  else if (kind === 'fichajes') c.transferBudget += v;
  else addFinance(w, c.id, 'Aportación extraordinaria de la entidad', v);
  return kind === 'salarios' ? `La junta acepta: la masa salarial sube ${fmtMoney(v)}, hasta ${fmtMoney(c.salaryBudget)}. A cambio, esperan resultados.`
    : kind === 'fichajes' ? `La junta acepta: ${fmtMoney(v)} más para fichajes. A cambio, esperan resultados.`
      : `La entidad ingresa ${fmtMoney(v)} en la caja del club.`;
}

/** Parte de la temporada que queda por pagar (1 antes de empezar la liga) */
export function seasonLeft(w: World): number {
  if (w.phase === 'offseason' || w.phase === 'playoffs') return 0;
  const league = userLeague(w), l = w.fixtures.filter(f => compOf(f) === 'liga' && fixtureLeague(f) === league && f.phase === 'regular');
  return l.length ? new Set(l.filter(f => !f.result).map(f => f.date)).size / Math.max(1, new Set(l.map(f => f.date)).size) : 1;
}

/** Mueve dinero entre la masa salarial y el presupuesto de fichajes */
export function shiftBudget(w: World, to: 'fichajes' | 'salarios', amount: number): string {
  const c = userClub(w)!, left = seasonLeft(w);
  amount = Math.round(amount / 5_000) * 5_000;
  if (!(amount >= 5_000)) throw new Error('Indica una cantidad.');
  if (to === 'fichajes') {
    const room = c.salaryBudget - payroll(w, c.id);
    if (amount > room) throw new Error(`Solo quedan ${fmtMoney(Math.max(0, room))} libres en la masa salarial.`);
    const gets = roundMoney(amount * left);
    c.salaryBudget -= amount; c.transferBudget += gets;
    return `${fmtMoney(amount)} menos de masa salarial y ${fmtMoney(gets)} más para fichajes${left < 0.99 ? ' (lo que queda por pagar de la temporada)' : ''}.`;
  }
  if (amount > c.transferBudget) throw new Error(`En el presupuesto de fichajes hay ${fmtMoney(c.transferBudget)}.`);
  c.transferBudget -= amount; c.salaryBudget += amount;
  return `${fmtMoney(amount)} pasan del presupuesto de fichajes a la masa salarial.`;
}

// ---------- Marketing ----------
export type CampaignKey = 'familias' | 'redes' | 'colegios' | 'medioabono';
export const CAMPAIGNS: Record<CampaignKey, { label: string; text: string; cooldown: number; cost: (c: ClubRecord) => number }> = {
  familias: { label: 'Jornada de las familias', cooldown: 35, cost: c => roundMoney(c.arenaCapacity * 0.9), text: 'En el próximo partido de liga en casa las entradas cuestan un 30 % menos y va más gente. Gana aficionados para el futuro.' },
  redes: { label: 'Campaña en redes y medios', cooldown: 80, cost: c => roundMoney(c.fanBase * 2.2), text: 'Durante 45 días sube el interés por los partidos y se vende más en la tienda.' },
  colegios: { label: 'Programa con colegios', cooldown: 300, cost: c => roundMoney(c.fanBase * 3), text: 'Visitas, entrenamientos abiertos y entradas para escolares: la masa social crece de forma estable.' },
  medioabono: { label: 'Medio abono', cooldown: 300, cost: () => 0, text: 'Abonos para la segunda vuelta a mitad de precio. Solo del 10 de diciembre al 31 de enero.' },
};

/** Medios abonos que se venderían hoy */
export function halfTickets(c: ClubRecord): number {
  return Math.round(Math.min(Math.max(0, c.arenaCapacity * 0.9 - (c.seasonTickets ?? 0)), c.fanBase * 0.07 * (0.5 + (c.fanMood ?? 0.5))));
}

export function campaignState(w: World, c: ClubRecord, key: CampaignKey): { cost: number; why: string | null; active: string | null } {
  const last = [...(c.campaigns ?? [])].reverse().find(x => x.key === key);
  const active = last && last.until >= w.date && !last.used ? last.until : null;
  const cost = CAMPAIGNS[key].cost(c);
  let why: string | null = null;
  if (last && days(last.start, w.date) < CAMPAIGNS[key].cooldown) why = active ? 'En marcha.' : `Se podrá repetir dentro de ${CAMPAIGNS[key].cooldown - days(last.start, w.date)} días.`;
  else if (key === 'medioabono' && !(w.date >= `${w.season}-12-10` && w.date <= `${w.season + 1}-01-31`)) why = 'Solo del 10 de diciembre al 31 de enero.';
  else if (key === 'familias' && !w.fixtures.some(f => !f.result && f.homeId === c.id && compOf(f) === 'liga' && f.phase === 'regular' && f.date <= addDays(w.date, 30))) why = 'No hay partidos de liga en casa este mes.';
  else if (cost > 0 && c.balance < cost) why = 'No hay dinero en caja.';
  return { cost, why, active };
}

export function runCampaign(w: World, key: CampaignKey): string {
  const c = userClub(w)!, k = CAMPAIGNS[key];
  if (!k) throw new Error('Campaña desconocida.');
  const s = campaignState(w, c, key);
  if (s.why) throw new Error(s.why);
  if (s.cost) addFinance(w, c.id, `Marketing: ${k.label.toLowerCase()}`, -s.cost);
  const until = key === 'familias' ? addDays(w.date, 30) : key === 'redes' ? addDays(w.date, 45) : w.date;
  (c.campaigns ??= []).push({ key, start: w.date, until });
  if (c.campaigns.length > 20) c.campaigns.splice(0, c.campaigns.length - 20);
  if (key === 'familias') { c.fanBase = Math.round(c.fanBase * 1.004); return 'Jornada de las familias en el próximo partido de liga en casa.'; }
  if (key === 'colegios') { c.fanBase = Math.round(Math.min(c.arenaCapacity * 1.5, c.fanBase * 1.025)); c.campaigns.at(-1)!.used = true; return `En marcha. La masa social llega a ${c.fanBase.toLocaleString('es-ES')} aficionados.`; }
  if (key === 'medioabono') {
    const n = halfTickets(c), money = n * Math.round((c.seasonTicketPrice ?? 0) * 0.5);
    c.seasonTickets = (c.seasonTickets ?? 0) + n; c.campaigns.at(-1)!.used = true;
    addFinance(w, c.id, `Medios abonos (${n.toLocaleString('es-ES')})`, money);
    return `Se venden ${n.toLocaleString('es-ES')} medios abonos: ${fmtMoney(money)}.`;
  }
  return 'Campaña en marcha durante 45 días.';
}

// ---------- Primas de la plantilla ----------
export type BonusGoal = 'salvacion' | 'zona' | 'playoffs' | 'final' | 'titulo' | 'ascenso';
export const GOAL_TEXT: Record<BonusGoal, string> = {
  salvacion: 'si el equipo se salva', zona: 'si acaba entre los once primeros', playoffs: 'si entra en los playoffs', final: 'si juega la final', titulo: 'si gana la liga', ascenso: 'si el equipo asciende',
};
const GOALS: Record<Objective, BonusGoal> = { avoidRelegation: 'salvacion', midtable: 'zona', playoffs: 'playoffs', title: 'final' };

/** A finales de septiembre el capitán pregunta por las primas */
export function bonusTalk(w: World): void {
  const c = userClub(w);
  if (!c || !(w.date >= `${w.season}-09-20` && w.date <= `${w.season}-10-20`) || c.bonusAsked === w.season) return;
  c.bonusAsked = w.season;
  const goal = c.objective === 'title' && defOf(c).up ? 'ascenso' : GOALS[c.objective], pay = payroll(w, c.id), hi = roundMoney(pay * 0.03), lo = roundMoney(pay * 0.012);
  addNews(w, 'player', 'El vestuario pregunta por las primas', `Los capitanes quieren saber si este año habrá primas de equipo. Lo habitual es pagarlas ${GOAL_TEXT[goal]}. Solo se pagan si se cumple.`,
    { from: 'Los capitanes', important: false, links: [{ label: 'Ver las cuentas', to: 'finanzas?ver=banco' }], decision: { type: 'primas', payload: { goal, hi: String(hi), lo: String(lo) }, expires: addDays(w.date, 21), options: [
      { key: 'alta', label: `Prima fuerte: ${fmtMoney(hi)}`, hint: `Se paga ${GOAL_TEXT[goal]}. Motiva a todos durante la temporada.` },
      { key: 'normal', label: `Prima moderada: ${fmtMoney(lo)}`, hint: `Se paga ${GOAL_TEXT[goal]}.` },
      { key: 'no', label: 'Este año no hay primas', hint: 'Ahorras el dinero, pero no les gustará.' },
    ] } });
}

export function answerBonus(w: World, option: string, payload: Record<string, string>): string {
  const c = userClub(w)!, goal = payload.goal as BonusGoal, end = `${w.season + 1}-06-30`;
  const amount = option === 'alta' ? Number(payload.hi) : option === 'normal' ? Number(payload.lo) : 0;
  c.teamBonus = { season: w.season, goal, amount };
  for (const p of roster(w, c.id)) moodEvent(w, p, 'primas', amount ? 'Hay primas de equipo' : 'No hay primas de equipo', option === 'alta' ? 4 : option === 'normal' ? 2 : -3, option === 'no' ? addDays(w.date, 60) : end);
  return amount ? `Prima de equipo de ${fmtMoney(amount)} ${GOAL_TEXT[goal]}.` : 'Este año no habrá primas. A nadie le ha hecho gracia.';
}

/** Final de temporada: se pagan si se cumplió */
export function payTeamBonus(w: World, r: { place: number; playoffs: boolean; final: boolean; champ: boolean; relegated: boolean; promoted?: boolean }): void {
  const c = userClub(w), b = c?.teamBonus;
  if (!c || !b || b.season !== w.season || !b.amount) return;
  const ok = b.goal === 'ascenso' ? !!r.promoted : b.goal === 'salvacion' ? !r.relegated : b.goal === 'zona' ? r.place <= 11 : b.goal === 'playoffs' ? r.playoffs : b.goal === 'final' ? r.final : r.champ;
  if (!ok) return;
  addFinance(w, c.id, 'Primas de la plantilla por el objetivo cumplido', -b.amount);
  for (const p of roster(w, c.id)) p.morale = clamp(p.morale + 3, 0, 100);
  addNews(w, 'board', 'Se pagan las primas de equipo', `Objetivo cumplido: ${fmtMoney(b.amount)} para la plantilla.`, { from: 'Dirección financiera', important: false });
}

// ---------- Abonos ----------
/** En agosto, la decisión del precio de los abonos llega al buzón */
export function seasonTicketTalk(w: World): void {
  const c = userClub(w);
  if (!c || c.stSeason === w.season || !(w.date >= `${w.season}-08-20` && w.date <= `${w.season}-08-28`) || c.stAsked === w.season) return;
  c.stAsked = w.season;
  const now = c.seasonTicketPrice ?? 0, at = (k: number) => Math.round(now * k / 5) * 5;
  const line = (price: number) => `${estimateSeasonTickets(c, price).toLocaleString('es-ES')} abonados, ${fmtMoney(estimateSeasonTickets(c, price) * price)}`;
  addNews(w, 'board', 'Campaña de abonos: ¿a qué precio?', `La campaña se cierra el 1 de septiembre.${(c.seasonTickets ?? 0) > 0 ? ` La temporada pasada hubo ${c.seasonTickets!.toLocaleString('es-ES')} abonados a ${now} €.` : ` El precio actual es de ${now} €.`} También puedes poner otra cifra en Finanzas.`,
    { from: 'Departamento comercial', important: false, links: [{ label: 'Entradas y abonos', to: 'finanzas?ver=entradas' }], decision: { type: 'abonos', payload: { baja: String(at(0.9)), igual: String(now), sube: String(at(1.12)) }, expires: `${w.season}-08-31`, options: [
      { key: 'baja', label: `Bajarlo a ${at(0.9)} €`, hint: `Previsión: ${line(at(0.9))}. Más ambiente en casa.` },
      { key: 'igual', label: `Dejarlo en ${now} €`, hint: `Previsión: ${line(now)}.` },
      { key: 'sube', label: `Subirlo a ${at(1.12)} €`, hint: `Previsión: ${line(at(1.12))}.` },
    ] } });
}

/** Cada día: avisos del área económica */
export function financeDaily(w: World): void {
  seasonTicketTalk(w);
  bonusTalk(w);
}

// ---------- Cambio de club ----------
/** El entrenador se va del club: lo que solo lleva el usuario desaparece y el club sigue como los demás */
export function leaveClub(w: World, clubId: string): void {
  const c = w.clubs[clubId];
  if (!c) return;
  leaveSponsors(w, c);
  dropLineups(c);
  delete c.books; delete c.prices; delete c.campaigns; delete c.crisis; delete c.teamBonus; delete c.boardAsk; delete c.stAsked; delete c.bonusAsked;
  c.ticketPrice = refPrice(c);
}

/** Resumen público de las cuentas de cada club de una liga */
export function leagueFinance(w: World, league: LeagueId = userLeague(w)) {
  return leagueClubs(w, league).map(c => {
    const p = projection(w, c), pay = payroll(w, c.id), own = p.income - (c.ownerSupport ?? 0);
    return {
      id: c.id, name: c.name, short: c.short, color: c.color, own: Math.round(own), support: Math.round(c.ownerSupport ?? 0), payroll: pay, ratio: Math.round((pay / Math.max(1, p.income)) * 100),
      seasonTickets: c.seasonTickets || estimateSeasonTickets(c), attendance: c.gate?.season === w.season && c.gate.games ? Math.round(c.gate.total / c.gate.games) : null,
      capacity: c.arenaCapacity, ticket: c.ticketPrice, balance: Math.round(c.balance), euro: euroComp(w, c.id), debtMonth: Math.round(loanMonth(c)),
    };
  }).sort((a, b) => b.own + b.support - a.own - a.support);
}

// ---------- Precios: qué pasaría con otros ----------
export interface PricePoint { price: number; people: number; revenue: number }

/** Partidos en casa de cada tipo, y lo que dejaría de media cada precio */
export function gateCurve(w: World, c: ClubRecord, kind: GateKind): { points: PricePoint[]; games: number; left: number; sample: string[] } | null {
  const all = w.fixtures.filter(f => f.homeId === c.id && !f.neutral && f.comp !== 'amistoso' && gateKind(w, f) === kind);
  let list = all.filter(f => !f.result);
  if (!list.length) list = all;
  if (!list.length && kind === 'playoff') {
    // Todavía no hay playoffs: se calcula con un rival de vuestro nivel
    const rival = leagueClubs(w, leagueIdOf(w, c.id)).filter(x => x.id !== c.id).sort((a, b) => Math.abs(a.prestige - c.prestige) - Math.abs(b.prestige - c.prestige))[0];
    list = [{ id: 'x', comp: 'liga', phase: 'playoff', round: 1, date: w.date, homeId: c.id, awayId: rival.id }];
  }
  if (!list.length) return null;
  const ref = refFor(c, kind, list[0].comp), some = list.slice(0, 12);
  const points: PricePoint[] = [];
  const step = Math.max(1, Math.round(ref / 14));
  for (let price = Math.max(5, Math.round(ref * 0.4)); price <= ref * 2.4; price += step) {
    let people = 0, revenue = 0;
    for (const f of some) { const g = expectedGate(w, f, 1, price); people += g.attendance; revenue += g.walk * g.perHead; }
    points.push({ price, people: Math.round(people / some.length), revenue: Math.round(revenue / some.length) });
  }
  return { points, games: all.length, left: all.filter(f => !f.result).length, sample: [...new Set(all.map(f => clubInfo(w, f.awayId).short))].slice(0, 6) };
}

/** Abonados e ingresos según el precio del abono */
export function seasonCurve(c: ClubRecord): PricePoint[] {
  const ref = seasonRef(c), out: PricePoint[] = [];
  for (let k = 0.5; k <= 2.001; k += 0.1) {
    const price = Math.round(ref * k / 5) * 5, people = estimateSeasonTickets(c, price);
    out.push({ price, people, revenue: people * price });
  }
  return out;
}
export const seasonRef = (c: ClubRecord) => Math.round(refPrice(c) * homeGames(c) * ST_SHARE / 5) * 5;

export interface Upcoming { date: string; text: string; amount: number; home?: { opp: string; kind: GateKind; price: number; people: number; capacity: number } }
/** Lo que entra y sale en las próximas semanas: partidos en casa, viajes, plazos y cuotas */
export function upcoming(w: World, c: ClubRecord): Upcoming[] {
  const until = addDays(w.date, 42), out: Upcoming[] = [];
  for (const f of w.fixtures) {
    if (f.result || f.date < w.date || f.date > until) continue;
    const comp = compOf(f);
    if (comp === 'amistoso') {
      const rival = f.homeId === c.id ? f.awayId : f.homeId;
      if (f.group !== 'torneo' && (f.homeId === c.id || f.awayId === c.id)) out.push({ date: f.date, text: `Amistoso contra ${clubInfo(w, rival).name}`, amount: friendlyMoney(w, c, rival, f.homeId === c.id) });
      continue;
    }
    if (f.homeId === c.id && !f.neutral) {
      const g = expectedGate(w, f), opp = clubInfo(w, f.awayId).name;
      out.push({ date: f.date, text: `Taquilla contra ${opp}`, amount: Math.round(g.walk * g.perHead - 3000 - g.attendance * 1.6), home: { opp, kind: g.kind, price: g.price, people: g.attendance, capacity: c.arenaCapacity } });
    }
    if (f.awayId === c.id && (comp === 'EL' || comp === 'EC' || comp === 'BCL')) out.push({ date: f.date, text: `Viaje a ${clubInfo(w, f.homeId).name}`, amount: -MONEY[comp].travel });
  }
  const league = leagueIdOf(w, c.id);
  const rounds = payDays(w, league, until);
  if (rounds.length) {
    const staff = (w.scouts ?? []).reduce((s, x) => s + x.salary, 0) + (w.staff ?? []).reduce((s, x) => s + x.salary, 0);
    out.push({ date: rounds.sort()[0], text: rounds.length === 1 ? 'Nóminas de la jornada' : `Nóminas de cada jornada (${rounds.length} hasta el ${until.slice(8, 10)}/${until.slice(5, 7)})`, amount: -Math.round((payroll(w, c.id) + staff) / (homeGames(c) * 2)) });
  }
  for (const x of w.payables ?? []) if (x.clubId === c.id && x.due <= until) out.push({ date: x.due, text: x.concept, amount: -x.amount });
  const first = nextMonth(w.date.slice(0, 7)) + '-01';
  if (first <= until) {
    for (const l of c.bankLoans ?? []) out.push({ date: first, text: 'Cuota del préstamo', amount: -l.monthly });
    for (const p of c.projects ?? []) out.push({ date: first, text: 'Plazo de la obra', amount: -Math.round((p.cost - p.paid) / Math.max(1, Math.ceil((Date.parse(p.end) - Date.parse(w.date)) / (30.4 * 864e5)))) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
