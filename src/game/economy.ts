// Economía del club: afición, abonados, taquilla, merchandising, patrocinio y presupuestos de la directiva.
//
// La directiva fija dos límites: la masa salarial (sueldos de la plantilla) y el presupuesto de fichajes (traspasos y
// primas de fichaje). Se calculan en verano con la previsión de ingresos y se revisan en enero con lo que realmente
// ha entrado. Mejores resultados → más afición, más abonados y taquilla, mejores patrocinios → más presupuesto.
import type { ClubRecord, Fixture, World } from './model.js';
import { addFinance, addNews, fmtMoney, makeRng, payroll, roundMoney } from './world.js';

export type FinCat =
  | 'abonos' | 'taquilla' | 'patrocinio' | 'television' | 'merchandising' | 'competiciones' | 'entidad' | 'traspasos'
  | 'salarios' | 'personal' | 'instalaciones' | 'otros';

export const INCOME_CATS: FinCat[] = ['abonos', 'taquilla', 'patrocinio', 'television', 'merchandising', 'competiciones', 'entidad', 'traspasos'];

export const CAT_LABEL: Record<FinCat, string> = {
  abonos: 'Abonos', taquilla: 'Taquilla', patrocinio: 'Patrocinio', television: 'Televisión', merchandising: 'Merchandising',
  competiciones: 'Competiciones (premios, reparto y viajes)', entidad: 'Aportación de la entidad', traspasos: 'Traspasos y primas',
  salarios: 'Salarios de la plantilla', personal: 'Cuerpo técnico y ojeadores', instalaciones: 'Instalaciones', otros: 'Otros',
};

export function categoryOf(concept: string): FinCat {
  if (/^Abonos/.test(concept)) return 'abonos';
  if (/^Taquilla/.test(concept)) return 'taquilla';
  if (/Patrocin/.test(concept)) return 'patrocinio';
  if (/televisi/i.test(concept)) return 'television';
  if (/Merchandising/.test(concept)) return 'merchandising';
  if (/Aportación/.test(concept)) return 'entidad';
  if (/Traspaso|Prima de fichaje|Venta de/.test(concept)) return 'traspasos';
  if (/Premio|reparto|inscripción|participación|^Viaje/.test(concept)) return 'competiciones';
  if (/Salarios de la plantilla|Indemnización a /.test(concept)) return 'salarios';
  if (/ojeador|cuerpo técnico|Sueldo/.test(concept)) return 'personal';
  if (/Mantenimiento|Obra|instalaci/i.test(concept)) return 'instalaciones';
  return 'otros';
}

/** Apunta un movimiento en la contabilidad de la temporada del club */
export function ledgerAdd(w: World, club: ClubRecord, concept: string, amount: number): void {
  if (!club.ledger || club.ledger.season !== w.season) club.ledger = { season: w.season, items: {} };
  const c = categoryOf(concept);
  club.ledger.items[c] = (club.ledger.items[c] ?? 0) + amount;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ---------- Precios y afición ----------
/** Precio de referencia de una entrada para un club de ese prestigio */
export const refPrice = (c: ClubRecord) => Math.round(14 + c.prestige * 0.25);
/** Efecto del precio en la demanda (precio más bajo que la referencia → más gente) */
export const priceFactor = (price: number, ref: number) => clamp(Math.pow(ref / Math.max(1, price), 1.1), 0.3, 1.6);

const HOME_GAMES = 17;

/** Primera puesta a punto de la economía de un club (partidas nuevas y antiguas) */
/** Vuelve a fijar el apoyo de la entidad y los presupuestos tras cambiar la masa salarial (migraciones) */
export function rebaseBudgets(w: World, c: ClubRecord): void {
  c.ambition = roundMoney(payroll(w, c.id) * 1.08);
  c.ownerSupport = 0;
  c.ownerSupport = supportFor(w, c);
  boardBudgets(w, c, 'init');
}

export function initEconomy(w: World, c: ClubRecord): void {
  c.fanMood ??= 0.5;
  c.fanBase = Math.round(c.arenaCapacity * (0.55 + c.prestige / 220));
  c.ticketPrice = refPrice(c);
  c.seasonTicketPrice ??= roundMoney5(c.ticketPrice * HOME_GAMES * 0.6);
  c.seasonTickets ??= 0;
  c.sponsorIncome = roundMoney(300_000 + c.prestige * c.prestige * 500);
  c.tvIncome = 1_200_000;
  c.transferBudget ??= 0;
  // La entidad (club polideportivo, propietario, instituciones) cubre lo que no llegan a cubrir los ingresos
  c.ambition = roundMoney(payroll(w, c.id) * 1.08);
  c.ownerSupport = 0;
  c.ownerSupport = supportFor(w, c);
  boardBudgets(w, c, 'init');
}

const roundMoney5 = (v: number) => Math.round(v / 5) * 5;

/** Abonados que se venderían con los precios actuales */
export function estimateSeasonTickets(c: ClubRecord): number {
  const perGame = (c.seasonTicketPrice ?? c.ticketPrice * HOME_GAMES * 0.6) / HOME_GAMES;
  const pf = priceFactor(perGame, refPrice(c) * 0.62);
  return Math.round(Math.min(c.arenaCapacity * 0.8, c.fanBase * 0.5 * pf * (0.75 + (c.fanMood ?? 0.5) * 0.5)));
}

/** Entradas sueltas que se venderían para un partido de liga normal */
function estimateWalkups(c: ClubRecord, interest = 0.45): number {
  const free = Math.max(0, c.arenaCapacity - (c.seasonTickets ?? 0));
  const demand = Math.max(0, c.fanBase - (c.seasonTickets ?? 0)) * interest * priceFactor(c.ticketPrice, refPrice(c));
  return Math.round(Math.min(free, demand));
}

// ---------- Partido en casa ----------
/** Interés que despierta un partido en casa, antes del azar de cada día */
function matchInterest(w: World, f: Fixture): number {
  const c = w.clubs[f.homeId];
  const oppPrestige = w.clubs[f.awayId]?.prestige ?? w.foreign?.clubs[f.awayId]?.level ?? 50;
  let interest = 0.2 + (c.fanMood ?? 0.5) * 0.3 + oppPrestige / 600;
  if (f.phase === 'playoff' || f.phase === 'ko') interest += 0.2;
  if (f.comp === 'EL') interest += 0.06;
  return interest;
}

/** Público e ingresos previstos de un partido en casa (sin azar: `luck` = 1). Los abonados ya pagaron su sitio en liga */
export function expectedGate(w: World, f: Fixture, luck = 1): { attendance: number; walk: number; price: number } {
  const c = w.clubs[f.homeId];
  const comp = f.comp ?? 'liga';
  const interest = matchInterest(w, f) * luck;
  const pf = priceFactor(c.ticketPrice, refPrice(c));
  if (comp === 'liga' && f.phase === 'regular') {
    const st = c.seasonTickets ?? 0;
    const walk = Math.min(Math.max(0, c.arenaCapacity - st), Math.max(0, c.fanBase - st) * interest * pf);
    return { attendance: Math.min(c.arenaCapacity, Math.round(st * clamp(0.885 * (0.6 + 0.4 * luck), 0.8, 0.96) + walk)), walk: Math.round(walk), price: c.ticketPrice };
  }
  // Playoffs, Copa y Europa: entradas aparte para todos
  const att = Math.round(Math.min(c.arenaCapacity, c.fanBase * interest * pf * 1.1));
  return { attendance: att, walk: att, price: c.ticketPrice * (comp === 'EL' ? 1.1 : f.phase === 'playoff' ? 1.2 : 1) };
}

/** Público del partido: se decide una vez, antes de jugarlo, porque también empuja al equipo */
export function crowdFor(w: World, f: Fixture): { attendance: number; walk: number } | undefined {
  if (f.crowd) return f.crowd;
  if (f.neutral || !w.clubs[f.homeId]) return undefined;
  const g = expectedGate(w, f, makeRng(w).range(0.85, 1.12));
  return (f.crowd = { attendance: g.attendance, walk: g.walk });
}

/**
 * Factor cancha del partido (1 = lo normal en la liga): pabellón lleno, afición animada y partido grande lo suben;
 * un pabellón frío lo baja. En pista neutral no hay.
 */
export function crowdEdge(w: World, f: Fixture): number {
  if (f.neutral) return 0;
  const c = w.clubs[f.homeId];
  if (!c) return 1.05; // clubes extranjeros
  const crowd = crowdFor(w, f)!;
  const fill = crowd.attendance / Math.max(1, c.arenaCapacity);
  return clamp(0.42 + fill * 0.6 + ((c.fanMood ?? 0.5) - 0.5) * 0.5 + Math.min(0.18, crowd.attendance / 60000) + (f.phase === 'playoff' || f.phase === 'ko' ? 0.12 : 0), 0.45, 1.5);
}

/** Asistencia e ingresos de un partido en casa. Los abonados ya pagaron (solo en liga). */
export function homeGate(w: World, f: Fixture): { attendance: number; revenue: number } {
  const c = w.clubs[f.homeId];
  const crowd = crowdFor(w, f) ?? { attendance: 0, walk: 0 };
  if ((f.comp ?? 'liga') === 'liga' && f.phase === 'regular') {
    if (!c.gate || c.gate.season !== w.season) c.gate = { season: w.season, games: 0, total: 0 };
    c.gate.games++; c.gate.total += crowd.attendance;
  }
  return { attendance: crowd.attendance, revenue: Math.round(crowd.walk * expectedGate(w, f).price) };
}

/** Ánimo de la afición tras un partido (0–1) */
export function fanMoodAfterGame(w: World, clubId: string, won: boolean, margin: number): void {
  const c = w.clubs[clubId];
  if (!c) return;
  c.fanMood = clamp((c.fanMood ?? 0.5) * 0.92 + (won ? 0.06 : 0.02) + clamp(margin / 400, -0.03, 0.03), 0.05, 0.95);
}

// ---------- Campaña de abonos (una vez por temporada) ----------
export function seasonTicketCampaign(w: World): void {
  for (const c of Object.values(w.clubs)) {
    if (c.stSeason === w.season) continue;
    c.stSeason = w.season;
    c.seasonTickets = estimateSeasonTickets(c);
    const income = c.seasonTickets * (c.seasonTicketPrice ?? 0);
    addFinance(w, c.id, `Abonos de la temporada (${c.seasonTickets.toLocaleString('es-ES')} abonados)`, income);
    if (c.id === w.userClubId) {
      addNews(w, 'board', 'Campaña de abonos',
        `${c.seasonTickets.toLocaleString('es-ES')} abonados a ${c.seasonTicketPrice} € (${fmtMoney(income)}). El pabellón tiene ${c.arenaCapacity.toLocaleString('es-ES')} asientos.`, { important: false });
    }
  }
}

// ---------- Ingresos y gastos mensuales ----------
export function monthlyEconomy(w: World, months: number): void {
  if (months <= 0) return;
  for (const c of Object.values(w.clubs)) {
    for (let i = 0; i < months; i++) {
      const merch = c.fanBase * 6 * (0.6 + c.prestige / 150) * (1 + ((c.facilities?.commercial ?? 2) - 2) * 0.2);
      addFinance(w, c.id, 'Merchandising y tienda (mes)', Math.round(merch));
      addFinance(w, c.id, 'Mantenimiento del pabellón (mes)', -Math.round(c.arenaCapacity * 1.5));
      // La afición crece o se reduce despacio según el ánimo y el prestigio
      const growth = ((c.fanMood ?? 0.5) - 0.5) * 0.008 + (c.prestige - 60) / 40000;
      c.fanBase = Math.round(clamp(c.fanBase * (1 + growth), c.arenaCapacity * 0.35, c.arenaCapacity * 1.5));
    }
  }
}

// ---------- Previsión y presupuestos ----------
export interface Projection { income: number; fixed: number; items: Partial<Record<FinCat, number>> }

/** Previsión de ingresos y gastos fijos de una temporada completa */
export function projection(w: World, c: ClubRecord, fresh = false): Projection {
  const st = (fresh || c.stSeason !== w.season ? estimateSeasonTickets(c) : c.seasonTickets ?? 0) * (c.seasonTicketPrice ?? 0);
  const gate = HOME_GAMES * estimateWalkups(c) * c.ticketPrice;
  const merch = 12 * c.fanBase * 6 * (0.6 + c.prestige / 150) * (1 + ((c.facilities?.commercial ?? 2) - 2) * 0.2);
  const comp = (w.comps ?? []).find(x => x.id !== 'copa' && x.id !== 'super' && x.groups.concat(...x.pastGroups.map(p => p.groups)).some(g => g.clubIds.includes(c.id)));
  const homeGames = comp?.id === 'EL' ? 19 : comp?.id === 'EC' ? 7 : comp ? 3 : 0;
  const euroGate = homeGames * Math.min(c.arenaCapacity, c.fanBase * 0.6) * c.ticketPrice * (comp?.id === 'EL' ? 1.1 : 1);
  const items: Partial<Record<FinCat, number>> = {
    abonos: st, taquilla: gate + euroGate, patrocinio: c.sponsorIncome,
    television: c.tvIncome, merchandising: merch, competiciones: comp?.id === 'EL' ? 500_000 : 0, entidad: c.ownerSupport ?? 0,
  };
  const staff = c.id === w.userClubId ? (w.scouts ?? []).reduce((s, x) => s + x.salary, 0) + (w.staff ?? []).reduce((s, x) => s + x.salary, 0) : 350_000;
  const travel = comp?.id === 'EL' ? 1_200_000 : comp?.id === 'EC' ? 600_000 : comp ? 400_000 : 0;
  const lv = c.facilities ?? { training: 2, youth: 2, commercial: 2 };
  const fixed = staff + travel + 12 * c.arenaCapacity * 1.5 + 12 * (lv.training + lv.youth + lv.commercial) * 8000;
  return { income: Object.values(items).reduce((a, b) => a + (b ?? 0), 0), fixed, items };
}

/** Ingresos y gastos registrados en la temporada actual */
export function ledgerTotals(w: World, c: ClubRecord): { income: number; expense: number; items: Partial<Record<FinCat, number>> } {
  const items = c.ledger?.season === w.season ? c.ledger.items : {};
  let income = 0, expense = 0;
  for (const v of Object.values(items)) { if ((v ?? 0) > 0) income += v!; else expense += v!; }
  return { income, expense, items };
}

/**
 * Presupuestos de la directiva.
 *  - init/summer: masa salarial = lo que se puede gastar con los ingresos previstos (y algo de la caja si hay superávit);
 *    presupuesto de fichajes = parte de la caja más el margen que dejen los ingresos.
 *  - january: revisión con lo ingresado de verdad hasta la fecha (taquilla, abonos, premios…).
 */
export function boardBudgets(w: World, c: ClubRecord, mode: 'init' | 'summer' | 'january'): void {
  const p = projection(w, c, mode !== 'january');
  const net = p.income - p.fixed;
  const pay = payroll(w, c.id);
  const confidence = 0.95 + (c.boardConfidence ?? 60) / 1000;
  if (mode !== 'january') {
    let wage = (net * 0.92 + (c.balance > 0 ? c.balance * 0.1 : c.balance * 0.25)) * confidence;
    wage = Math.max(wage, 300_000);
    c.salaryBudget = roundMoney(wage);
    c.transferBudget = roundMoney(Math.max(0, (c.balance > 0 ? c.balance * 0.25 : 0) + Math.max(0, net - Math.max(pay, wage)) * 0.3 + net * 0.02));
    c.budgetPlan = { season: w.season, income: Math.round(p.income), fixed: Math.round(p.fixed) };
    return;
  }
  // Revisión de enero: lo ingresado hasta hoy frente a lo previsto para estas fechas
  const plan = c.budgetPlan;
  if (!plan || plan.season !== w.season) return;
  const played = w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga' && f.phase === 'regular' && f.result && (f.homeId === c.id || f.awayId === c.id)).length;
  const share = played / 34;
  const real = ledgerTotals(w, c);
  const income = INCOME_CATS.filter(k => k !== 'traspasos').reduce((s, k) => s + Math.max(0, real.items[k] ?? 0), 0);
  // Abonos y parte fija del patrocinio ya cobrados se comparan con su previsión completa
  const expected = (p.items.abonos ?? 0) + (plan.income - (p.items.abonos ?? 0)) * share;
  const diff = income - expected;
  if (Math.abs(diff) < plan.income * 0.03) return;
  const dWage = roundMoney(diff * 0.4);
  const dTransfer = roundMoney(diff * 0.3);
  c.salaryBudget = Math.max(roundMoney(pay * 0.9), c.salaryBudget + dWage);
  c.transferBudget = Math.max(0, c.transferBudget + dTransfer);
  if (c.id === w.userClubId) {
    addNews(w, 'board', diff > 0 ? 'La junta amplía el presupuesto' : 'La junta recorta el presupuesto',
      diff > 0
        ? `Los ingresos van ${fmtMoney(diff)} por encima de lo previsto. Masa salarial: ${fmtMoney(c.salaryBudget)} (+${fmtMoney(dWage)}). Fichajes: ${fmtMoney(c.transferBudget)}.`
        : `Los ingresos van ${fmtMoney(-diff)} por debajo de lo previsto. Masa salarial: ${fmtMoney(c.salaryBudget)}. Fichajes: ${fmtMoney(c.transferBudget)}.`);
  }
}

/**
 * Aportación de la entidad: completa lo que falte para el gasto que quiere el club (su ambición).
 * Si los ingresos propios crecen, la entidad pone menos; si la caja acumula mucho, recupera una parte.
 */
function supportFor(w: World, c: ClubRecord): number {
  const p = projection(w, c, true);
  const own = p.income - (c.ownerSupport ?? 0);
  let support = Math.max(0, (c.ambition ?? 0) / 0.92 + p.fixed - own);
  const cap = payroll(w, c.id) * 0.4;
  if (c.balance > cap) support -= (c.balance - cap) * 0.5;
  if (c.balance < 0) support += -c.balance * 0.5;
  return roundMoney(Math.max(0, support));
}

/** Patrocinio y aportación de la entidad para la temporada siguiente, según resultados */
export function summerCommercial(w: World, c: ClubRecord, resultBonus: number): void {
  const factor = clamp(0.92 + (c.prestige - 50) / 500 + resultBonus, 0.7, 1.25);
  // El valor de mercado se mueve con los resultados; si hay contrato, se cobra lo firmado
  c.sponsorValue = roundMoney((c.sponsorValue ?? c.sponsorIncome) * factor);
  c.sponsorIncome = c.sponsor ? c.sponsor.fixed : c.sponsorValue;
  // La ambición (gasto que quiere el club) sube con los éxitos y el prestigio
  c.ambition = roundMoney((c.ambition ?? payroll(w, c.id)) * clamp(1 + resultBonus * 0.6 + (c.prestige - 60) / 1500, 0.85, 1.12));
  c.ownerSupport = supportFor(w, c);
  if (resultBonus > 0.05) c.fanBase = Math.round(c.fanBase * (1 + resultBonus / 2));
}

/** Pagos de cada jornada de liga: sueldos, patrocinio, televisión y aportación de la entidad */
export function roundPayments(w: World, c: ClubRecord): void {
  addFinance(w, c.id, 'Salarios de la plantilla (jornada)', -payroll(w, c.id) / 34);
  addFinance(w, c.id, 'Patrocinadores (jornada)', c.sponsorIncome / 34);
  addFinance(w, c.id, 'Derechos de televisión (jornada)', c.tvIncome / 34);
  if (c.ownerSupport) addFinance(w, c.id, 'Aportación de la entidad (jornada)', c.ownerSupport / 34);
}

/** Cambio de precios por el usuario. El abono solo se puede cambiar antes de la campaña de abonos. */
export function setPrices(w: World, c: ClubRecord, ticket?: number, seasonTicket?: number): void {
  if (ticket != null) {
    if (!(ticket >= 5 && ticket <= 150)) throw new Error('El precio de la entrada debe estar entre 5 y 150 €.');
    c.ticketPrice = Math.round(ticket);
  }
  if (seasonTicket != null) {
    if (c.stSeason === w.season) throw new Error('La campaña de abonos de esta temporada ya está hecha: el nuevo precio se aplicará la próxima.');
    if (!(seasonTicket >= 50 && seasonTicket <= 2000)) throw new Error('El abono debe costar entre 50 y 2.000 €.');
    c.seasonTicketPrice = Math.round(seasonTicket);
  }
}
