// Economía del club: afición, abonados, taquilla, merchandising, patrocinio y presupuestos de la directiva.
//
// La directiva fija dos límites: la masa salarial (sueldos de la plantilla) y el presupuesto de fichajes (traspasos y
// primas de fichaje). Se calculan en verano con la previsión de ingresos y se revisan en enero con lo que realmente
// ha entrado. Mejores resultados → más afición, más abonados y taquilla, mejores patrocinios → más presupuesto.
//
// Cifras de referencia (temporada 2025-26): 107.460 abonados entre los 18 clubes (5.970 de media) y 6.936 espectadores por
// partido. Reparto de los ingresos propios según el informe del CSD: taquilla y abonos una cuarta parte, publicidad y
// patrocinio alrededor del 40 %. Los tres grandes pierden dinero y lo cubre su entidad.
import { bigEuroleague } from '../data/europe.js';
import { euroOfPlan } from './euroleague.js';
import { normalizeClubPayroll } from './salaries.js';
import { defOf, homeGames } from './leagues.js';
import type { ClubRecord, Fixture, World } from './model.js';
import { addFinance, addNews, fmtMoney, makeRng, payroll, roundMoney } from './world.js';

export type FinCat =
  | 'abonos' | 'taquilla' | 'patrocinio' | 'television' | 'merchandising' | 'competiciones' | 'entidad' | 'traspasos'
  | 'salarios' | 'personal' | 'instalaciones' | 'marketing' | 'banco' | 'otros';

export const INCOME_CATS: FinCat[] = ['abonos', 'taquilla', 'patrocinio', 'television', 'merchandising', 'competiciones', 'entidad', 'traspasos'];

export const CAT_LABEL: Record<FinCat, string> = {
  abonos: 'Abonos', taquilla: 'Taquilla', patrocinio: 'Patrocinio', television: 'Televisión', merchandising: 'Merchandising',
  competiciones: 'Competiciones (premios, reparto y viajes)', entidad: 'Aportación de la entidad', traspasos: 'Traspasos y primas',
  salarios: 'Salarios de la plantilla', personal: 'Cuerpo técnico y ojeadores', instalaciones: 'Pabellón e instalaciones',
  marketing: 'Marketing', banco: 'Banco (préstamos e intereses)', otros: 'Otros',
};

export function categoryOf(concept: string): FinCat {
  if (/^Banco/.test(concept)) return 'banco';
  if (/^Marketing/.test(concept)) return 'marketing';
  if (/^Abonos|^Medios abonos/.test(concept)) return 'abonos';
  if (/^Taquilla/.test(concept)) return 'taquilla';
  if (/Patrocin/.test(concept)) return 'patrocinio';
  if (/televisi/i.test(concept)) return 'television';
  if (/Merchandising/.test(concept)) return 'merchandising';
  if (/Aportación/.test(concept)) return 'entidad';
  if (/Traspaso|Prima de fichaje|Venta de/.test(concept)) return 'traspasos';
  if (/Premio|reparto|inscripción|participación|^Viaje/.test(concept)) return 'competiciones';
  if (/Salarios de la plantilla|Indemnización a |^Primas de la plantilla|^Bonus por/.test(concept)) return 'salarios';
  if (/ojeador|cuerpo técnico|Sueldo/.test(concept)) return 'personal';
  if (/Mantenimiento|Obra|instalaci|Organización del partido/i.test(concept)) return 'instalaciones';
  return 'otros';
}

/** Cuentas de un mes del club del usuario */
export interface MonthBook { ym: string; items: Partial<Record<FinCat, number>>; end: number }

/** Apunta un movimiento en la contabilidad de la temporada del club y, si es el del usuario, en la del mes */
export function ledgerAdd(w: World, club: ClubRecord, concept: string, amount: number): void {
  if (!club.ledger || club.ledger.season !== w.season) club.ledger = { season: w.season, items: {} };
  const c = categoryOf(concept);
  club.ledger.items[c] = (club.ledger.items[c] ?? 0) + amount;
  if (club.id !== w.userClubId) return;
  const ym = w.date.slice(0, 7);
  const books = (club.books ??= []);
  let m = books.find(b => b.ym === ym);
  if (!m) { books.push(m = { ym, items: {}, end: club.balance }); books.sort((a, b) => a.ym.localeCompare(b.ym)); if (books.length > 36) books.splice(0, books.length - 36); }
  m.items[c] = (m.items[c] ?? 0) + amount;
  m.end = club.balance;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ---------- Precios y afición ----------
/** Precio de referencia de una entrada suelta para un partido normal en un club de ese prestigio */
export const refPrice = (c: ClubRecord) => Math.round(9 + c.prestige * 0.17);
/** Lo que vale cada partido dentro del abono, respecto a la entrada suelta */
export const ST_SHARE = 0.55;
/**
 * Demanda según el precio: 1 con el precio de referencia. Bajar mucho llena más, pero no compensa; subir mucho vacía el
 * pabellón. Lo que más ingresa está algo por encima de la referencia, salvo que falten asientos: entonces se puede subir más.
 */
const DEMAND_K = 0.406;
export const priceFactor = (price: number, ref: number) => (1 + DEMAND_K) / (1 + DEMAND_K * Math.pow(Math.max(1, price) / Math.max(1, ref), 3));

/** Vuelve a fijar el apoyo de la entidad y los presupuestos tras cambiar la masa salarial (migraciones) o de liga */
export function rebaseBudgets(w: World, c: ClubRecord, ambition = roundMoney(payroll(w, c.id) * 1.08)): void {
  c.ambition = ambition;
  c.ownerSupport = 0;
  c.ownerSupport = supportFor(w, c);
  boardBudgets(w, c, 'init');
}

/** Patrocinio total de un club de ese prestigio: el principal y los secundarios */
export const sponsorWorth = (prestige: number) => roundMoney(300_000 + prestige * prestige * 650);

/** Primera puesta a punto de la economía de un club (partidas nuevas y antiguas) */
export function initEconomy(w: World, c: ClubRecord): void {
  c.fanMood ??= 0.5;
  c.fanBase = fansFor(c);
  c.ticketPrice = refPrice(c);
  c.seasonTicketPrice ??= roundMoney5(c.ticketPrice * homeGames(c) * ST_SHARE);
  c.seasonTickets ??= 0;
  c.sponsorIncome = sponsorWorth(c.prestige);
  c.tvIncome = defOf(c).tv;
  c.transferBudget ??= 0;
  // La entidad (club polideportivo, propietario, instituciones) cubre lo que no llegan a cubrir los ingresos
  c.ambition = roundMoney(payroll(w, c.id) * 1.08);
  c.ownerSupport = 0;
  c.ownerSupport = supportFor(w, c);
  boardBudgets(w, c, 'init');
  // En la segunda división, quien ingresa más de lo que marca su tamaño (un pabellón grande, mucha afición) también paga más
  if (defOf(c).tier > 1 && c.salaryBudget > payroll(w, c.id) * 1.16) {
    normalizeClubPayroll(w, c.id, roundMoney(c.salaryBudget / 1.13));
    rebaseBudgets(w, c);
  }
}

/** Aficionados de un club: en la segunda división no llenan un pabellón enorme por tenerlo */
const fansFor = (c: ClubRecord) => {
  const d = defOf(c), n = c.arenaCapacity * (0.55 + c.prestige / 220) * d.crowd;
  return Math.round(d.tier > 1 ? Math.min(n, 1000 + c.prestige * 110) : n);
};

const roundMoney5 = (v: number) => Math.round(v / 5) * 5;

/** Abonados que se venderían con ese precio (el actual, si no se indica). Parte de los de la temporada anterior repite siempre */
export function estimateSeasonTickets(c: ClubRecord, price = c.seasonTicketPrice ?? c.ticketPrice * homeGames(c) * ST_SHARE): number {
  const d = priceFactor(price / homeGames(c), refPrice(c) * ST_SHARE);
  const model = c.fanBase * 0.79 * d * (0.75 + (c.fanMood ?? 0.5) * 0.5);
  const prev = c.seasonTickets ?? 0;
  return Math.round(Math.min(c.arenaCapacity * 0.88, prev > 0 ? model * 0.65 + prev * Math.min(1.08, d) * 0.35 : model));
}

// ---------- Partido en casa ----------
/** Tipos de partido, cada uno con su precio */
export type GateKind = 'normal' | 'grande' | 'europa' | 'playoff';
export const GATE_LABEL: Record<GateKind, string> = { normal: 'Partido normal', grande: 'Partido grande', europa: 'Partido europeo', playoff: 'Playoff' };

/** Rivalidades de siempre: vecinos de la misma zona */
const REGION: [RegExp, string][] = [
  [/bilbao|vitoria|san sebasti|donostia|guipuz/i, 'vasco'], [/barcelona|badalona|manresa|girona|lleida|tarragona|sant cugat/i, 'catalan'],
  [/lugo|coru|santiago|ourense|vigo/i, 'gallego'], [/m[áa]laga|granada|sevilla|c[óo]rdoba|algeciras|cartaya|huelva|m[ée]lilla/i, 'andaluz'],
  [/tenerife|laguna|palmas|canaria/i, 'canario'], [/madrid|estudiantes|fuenlabrada/i, 'madrileño'], [/murcia|cartagena|alicante|valencia|castell/i, 'levantino'],
  [/burgos|palencia|valladolid|zamora|le[óo]n|ponferrada/i, 'castellano'], [/zaragoza|huesca|pamplona|navarra|logro/i, 'del Ebro'],
  [/oviedo|gij[óo]n|cantabria|torrelavega|santander/i, 'cantábrico'], [/palma|menorca|mah[óo]n|ibiza|sant antoni/i, 'balear'],
];
const regionOf = (c?: ClubRecord) => (c ? REGION.find(([r]) => r.test(c.city) || r.test(c.name))?.[1] : undefined);
export const isDerby = (w: World, a: string, b: string) => { const x = regionOf(w.clubs[a]); return !!x && x === regionOf(w.clubs[b]); };

export function gateKind(w: World, f: Fixture): GateKind {
  const comp = f.comp ?? 'liga';
  if (comp === 'EL' || comp === 'EC' || comp === 'BCL') return 'europa';
  if (comp === 'cfeb') return 'normal';
  if (f.phase !== 'regular') return 'playoff';
  return (w.clubs[f.awayId]?.prestige ?? 0) >= 84 || isDerby(w, f.homeId, f.awayId) ? 'grande' : 'normal';
}

/** Precio que el público ve normal para cada tipo de partido */
export function refFor(c: ClubRecord, kind: GateKind, comp?: string): number {
  return Math.round(refPrice(c) * (kind === 'grande' ? 1.4 : kind === 'playoff' ? 1.5 : kind === 'europa' ? (comp === 'EL' ? 1.2 : 0.8) : 1));
}
/** Precio que cobra el club: el fijado por el usuario o el de referencia, en proporción al de un partido normal */
export function priceFor(c: ClubRecord, kind: GateKind, comp?: string): number {
  if (kind === 'normal') return c.ticketPrice;
  return c.prices?.[kind] ?? Math.max(5, Math.round(refFor(c, kind, comp) * (c.ticketPrice / Math.max(1, refPrice(c)))));
}
/** Lo que paga de media cada espectador: en Europa y playoffs los abonados tienen descuento */
const PER_HEAD: Record<GateKind, number> = { normal: 1, grande: 1, europa: 0.62, playoff: 0.8 };

/** Interés que despierta un partido en casa, antes del azar de cada día */
function matchInterest(w: World, f: Fixture): number {
  const c = w.clubs[f.homeId];
  const opp = w.clubs[f.awayId]?.prestige ?? w.foreign?.clubs[f.awayId]?.level ?? 50;
  let interest = 0.16 + (c.fanMood ?? 0.5) * 0.3 + (opp / 100) ** 2 * 0.3;
  if (isDerby(w, f.homeId, f.awayId)) interest += 0.12;
  if (f.phase === 'playoff' || (f.phase === 'ko' && f.comp !== 'cfeb')) interest += 0.2;
  if (f.comp === 'EL') interest += 0.05;
  const boost = c.id === w.userClubId ? (c.campaigns ?? []).find(x => x.key === 'redes' && x.until >= f.date) : undefined;
  return interest + (boost ? 0.06 : 0);
}

/** Aficionados sin abono que se plantean ir a un partido */
const WALK = 0.55;

/**
 * Público e ingresos previstos de un partido en casa (sin azar: `luck` = 1). En liga, los abonados ya pagaron su sitio.
 * `price` sirve para probar otros precios sin cambiarlos.
 */
export function expectedGate(w: World, f: Fixture, luck = 1, price?: number): { attendance: number; walk: number; price: number; perHead: number; kind: GateKind } {
  const c = w.clubs[f.homeId];
  const comp = f.comp ?? 'liga';
  const kind = gateKind(w, f);
  const family = kind === 'normal' || kind === 'grande' ? (c.id === w.userClubId ? (c.campaigns ?? []).find(x => x.key === 'familias' && x.until >= f.date && !x.used) : undefined) : undefined;
  const cost = price ?? priceFor(c, kind, comp);
  const pf = priceFactor(cost * (family ? 0.7 : 1), refFor(c, kind, comp));
  const interest = matchInterest(w, f) * luck * (family ? 1.25 : 1);
  const perHead = cost * PER_HEAD[kind] * (family ? 0.7 : 1);
  if (comp === 'liga' && f.phase === 'regular') {
    const st = c.seasonTickets ?? 0;
    const walk = Math.min(Math.max(0, c.arenaCapacity - st), c.fanBase * WALK * interest * pf);
    return { attendance: Math.min(c.arenaCapacity, Math.round(st * clamp(0.86 * (0.6 + 0.4 * luck) + (interest - 0.45) * 0.15, 0.74, 0.97) + walk)), walk: Math.round(walk), price: cost, perHead, kind };
  }
  // Playoffs, Copa y Europa: entradas aparte para todos
  const att = Math.round(Math.min(c.arenaCapacity, c.fanBase * 1.24 * interest * pf));
  return { attendance: att, walk: att, price: cost, perHead, kind };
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
  if (f.comp === 'amistoso') return 0.6;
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
  const g = expectedGate(w, f);
  const family = (c.campaigns ?? []).find(x => x.key === 'familias' && x.until >= f.date && !x.used);
  if (family && c.id === w.userClubId && (g.kind === 'normal' || g.kind === 'grande')) family.used = true;
  // Precios muy por encima de lo normal cansan a la afición; los bajos se agradecen
  const x = g.price / Math.max(1, refFor(c, g.kind, f.comp));
  if (Math.abs(x - 1) > 0.12) c.fanMood = clamp((c.fanMood ?? 0.5) + clamp((1 - x) * 0.012, -0.014, 0.006), 0.05, 0.95);
  addFinance(w, c.id, 'Organización del partido', -Math.round(3000 + crowd.attendance * 1.6));
  return { attendance: crowd.attendance, revenue: Math.round(crowd.walk * g.perHead) };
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
    const before = c.seasonTickets ?? 0;
    const sold = estimateSeasonTickets(c);
    c.seasonTickets = sold;
    const income = sold * (c.seasonTicketPrice ?? 0);
    addFinance(w, c.id, `Abonos de la temporada (${sold.toLocaleString('es-ES')} abonados)`, income);
    if (c.id === w.userClubId) {
      const d = sold - before;
      addNews(w, 'board', 'Campaña de abonos',
        `${sold.toLocaleString('es-ES')} abonados a ${c.seasonTicketPrice} € (${fmtMoney(income)})${before > 0 ? `, ${Math.abs(d).toLocaleString('es-ES')} ${d >= 0 ? 'más' : 'menos'} que la temporada pasada` : ''}. El pabellón tiene ${c.arenaCapacity.toLocaleString('es-ES')} asientos.`,
        { important: false, links: [{ label: 'Entradas y abonos', to: 'finanzas?ver=entradas' }] });
    }
  }
}

// ---------- Ingresos y gastos mensuales ----------
/** Tienda y merchandising de un mes */
export function merchMonth(c: ClubRecord): number {
  return c.fanBase * 6 * (0.6 + c.prestige / 150) * (1 + ((c.facilities?.commercial ?? 2) - 2) * 0.2) * (0.85 + (c.fanMood ?? 0.5) * 0.3);
}
export const arenaMonth = (c: ClubRecord) => c.arenaCapacity * 1.5;
/** Lo que se paga cada mes por los préstamos en vigor */
export const loanMonth = (c: ClubRecord) => (c.bankLoans ?? []).reduce((s, l) => s + l.monthly, 0);

export function monthlyEconomy(w: World, months: number): void {
  if (months <= 0) return;
  for (const c of Object.values(w.clubs)) {
    for (let i = 0; i < months; i++) {
      const net = c.id === w.userClubId && (c.campaigns ?? []).some(x => x.key === 'redes' && x.until >= w.date) ? 1.15 : 1;
      addFinance(w, c.id, 'Merchandising y tienda (mes)', Math.round(merchMonth(c) * net));
      addFinance(w, c.id, 'Mantenimiento del pabellón (mes)', -Math.round(arenaMonth(c)));
      for (const l of [...(c.bankLoans ?? [])]) {
        const interest = l.left * l.rate / 12;
        const pay = Math.min(l.monthly, l.left + interest);
        l.left = Math.max(0, l.left + interest - pay);
        addFinance(w, c.id, 'Banco: cuota del préstamo', -Math.round(pay));
        if (l.left < 1) c.bankLoans = c.bankLoans!.filter(x => x !== l);
      }
      // Números rojos: el banco cobra el descubierto
      if (c.balance < 0) addFinance(w, c.id, 'Banco: intereses del descubierto', Math.round(c.balance * 0.08 / 12));
      // La afición crece o se reduce despacio según el ánimo y el prestigio
      const growth = ((c.fanMood ?? 0.5) - 0.5) * 0.008 + (c.prestige - defOf(c).typical - 4) / 40000;
      c.fanBase = Math.round(clamp(c.fanBase * (1 + growth), c.arenaCapacity * 0.35, c.arenaCapacity * 1.5));
    }
  }
}

// ---------- Previsión y presupuestos ----------
export interface Projection { income: number; fixed: number; items: Partial<Record<FinCat, number>> }

/** Competición europea del club esta temporada, si juega alguna. En verano, con las plazas ya repartidas, la que va a jugar */
export function euroComp(w: World, clubId: string): 'EL' | 'EC' | 'BCL' | null {
  const plan = w.europe?.season === w.season ? w.europe : null;
  if (plan) return euroOfPlan(plan, clubId);
  const comp = (w.comps ?? []).find(x => x.id !== 'copa' && x.id !== 'super' && x.groups.concat(...x.pastGroups.map(p => p.groups)).some(g => g.clubIds.includes(clubId)));
  return (comp?.id as 'EL' | 'EC' | 'BCL' | undefined) ?? null;
}
/** Partidos en casa, interés y viajes de cada competición. La Euroliga de 24 equipos tiene dos partidos menos en casa y dos menos fuera */
const euroOf = (comp: 'EL' | 'EC' | 'BCL', season: number) => (comp === 'EL' && bigEuroleague(season) ? { games: 17, interest: 0.55, travel: 1_020_000 } : EURO[comp]);
const EURO = { EL: { games: 19, interest: 0.55, travel: 1_140_000 }, EC: { games: 7, interest: 0.44, travel: 420_000 }, BCL: { games: 4, interest: 0.42, travel: 240_000 } };

/** Previsión de ingresos y gastos fijos de una temporada completa */
export function projection(w: World, c: ClubRecord, fresh = false): Projection {
  const tickets = fresh || c.stSeason !== w.season ? estimateSeasonTickets(c) : c.seasonTickets ?? 0;
  const mood = ((c.fanMood ?? 0.5) - 0.5) * 0.3;
  const walk = Math.min(Math.max(0, c.arenaCapacity - tickets), c.fanBase * WALK * (0.46 + mood) * priceFactor(c.ticketPrice, refPrice(c)));
  const comp = euroComp(w, c.id);
  const e = comp ? euroOf(comp, w.season) : null;
  const euroPrice = comp ? priceFor(c, 'europa', comp) : 0;
  const euroAtt = e ? Math.min(c.arenaCapacity, c.fanBase * 1.24 * (e.interest + mood) * priceFactor(euroPrice, refFor(c, 'europa', comp!))) : 0;
  const items: Partial<Record<FinCat, number>> = {
    abonos: tickets * (c.seasonTicketPrice ?? 0), taquilla: homeGames(c) * walk * c.ticketPrice * 1.06 + (e ? e.games * euroAtt * euroPrice * PER_HEAD.europa : 0),
    patrocinio: c.sponsorIncome + partnerIncome(c), television: c.tvIncome, merchandising: 12 * merchMonth(c),
    competiciones: comp === 'EL' ? -1_500_000 + 1_000_000 + 2_000_000 * (c.prestige / 100) : 0, entidad: c.ownerSupport ?? 0,
  };
  const staff = c.id === w.userClubId ? (w.scouts ?? []).reduce((s, x) => s + x.salary, 0) + (w.staff ?? []).reduce((s, x) => s + x.salary, 0) : 350_000 * defOf(c).costs;
  const lv = c.facilities ?? { training: 2, youth: 2, commercial: 2 };
  const games = homeGames(c) * (3000 + (tickets * 0.86 + walk) * 1.6) + (e ? e.games * (3000 + euroAtt * 1.6) : 0);
  const fixed = staff + (e?.travel ?? 0) + games + 12 * arenaMonth(c) + 12 * (lv.training + lv.youth + lv.commercial) * 8000 * defOf(c).costs + 12 * loanMonth(c);
  return { income: Object.values(items).reduce((a, b) => a + (b ?? 0), 0), fixed, items };
}

/** Patrocinadores secundarios con contrato (solo en el club del usuario; en los demás van dentro del patrocinio total) */
export const partnerIncome = (c: ClubRecord) => (c.partners ?? []).reduce((s, d) => s + d.amount, 0);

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
    // Los plazos de fichajes anteriores que vencen esta temporada salen del presupuesto de fichajes
    const owed = (w.payables ?? []).filter(x => x.clubId === c.id && x.due <= `${w.season + 1}-08-31`).reduce((s, x) => s + x.amount, 0);
    c.transferBudget = roundMoney(Math.max(0, (c.balance > 0 ? c.balance * 0.25 : 0) + Math.max(0, net - Math.max(pay, wage)) * 0.3 + net * 0.02 - owed));
    c.budgetPlan = { season: w.season, income: Math.round(p.income), fixed: Math.round(p.fixed) };
    return;
  }
  // Revisión de enero: lo ingresado hasta hoy frente a lo previsto para estas fechas
  const plan = c.budgetPlan;
  if (!plan || plan.season !== w.season) return;
  const played = w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga' && f.phase === 'regular' && f.result && (f.homeId === c.id || f.awayId === c.id)).length;
  const share = played / (homeGames(c) * 2);
  const real = ledgerTotals(w, c);
  // La aportación de la entidad no cuenta: aquí se mira lo que el club genera por sí mismo
  const income = INCOME_CATS.filter(k => k !== 'traspasos' && k !== 'entidad').reduce((s, k) => s + Math.max(0, real.items[k] ?? 0), 0);
  // Abonos y parte fija del patrocinio ya cobrados se comparan con su previsión completa
  const own = plan.income - (c.ownerSupport ?? 0);
  const expected = (p.items.abonos ?? 0) + (own - (p.items.abonos ?? 0)) * share;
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
 * Si los ingresos propios crecen, la entidad pone menos; si la caja acumula mucho, recupera una parte (al usuario, menos: ahorrar
 * no puede salirle caro). `spent`: lo que se ha gastado en la plantilla (en verano hay contratos que ya han terminado).
 */
function supportFor(w: World, c: ClubRecord, spent = payroll(w, c.id)): number {
  const p = projection(w, c, true);
  const own = p.income - (c.ownerSupport ?? 0);
  let support = Math.max(0, (c.ambition ?? 0) / 0.92 + p.fixed - own);
  const mine = c.id === w.userClubId, cap = Math.max(spent, payroll(w, c.id)) * (mine ? 0.8 : 0.4);
  if (c.balance > cap) support -= (c.balance - cap) * (mine ? 0.3 : 0.5);
  if (c.balance < 0) support += -c.balance * 0.5;
  return roundMoney(Math.max(0, support));
}

/** Parte del patrocinio que paga el patrocinador principal; el resto son los secundarios */
export const MAIN_SHARE = 0.8;
/**
 * Lo que cobra el club por patrocinio cada temporada: en los demás clubes, todo junto; en el del usuario, solo el principal
 * (los secundarios se negocian uno a uno).
 */
export function syncSponsor(w: World, c: ClubRecord): void {
  const value = c.sponsorValue ?? c.sponsorIncome;
  const main = c.sponsor ? c.sponsor.fixed : roundMoney(value * MAIN_SHARE);
  c.sponsorIncome = c.id === w.userClubId ? main : c.sponsor ? roundMoney(main + value * (1 - MAIN_SHARE)) : value;
}

/**
 * Patrocinio y aportación de la entidad para la temporada siguiente, según resultados. `spent` es la masa salarial de la que
 * acaba y `floor`, lo mínimo para competir en la liga: si el club no llega, lo cubre la entidad.
 */
export function summerCommercial(w: World, c: ClubRecord, resultBonus: number, spent = payroll(w, c.id), floor = 0): void {
  // El valor de mercado se acerca al que toca por prestigio y nota la última temporada; si hay contrato, se cobra lo firmado
  c.sponsorValue = roundMoney(((c.sponsorValue ?? c.sponsorIncome) * 0.7 + sponsorWorth(c.prestige) * 0.3) * clamp(1 + resultBonus, 0.88, 1.2));
  syncSponsor(w, c);
  // La ambición (gasto que quiere el club) sube con los éxitos y el prestigio
  c.ambition = roundMoney((c.ambition ?? spent) * clamp(1 + resultBonus * 0.6 + (c.prestige - defOf(c).typical) / 1500, 0.85, 1.12));
  // Lo que el club gana por sí mismo de más (o de menos) respecto al año anterior se reparte: la mitad va a la plantilla
  const own = projection(w, c, true).income - (c.ownerSupport ?? 0);
  if (c.ownIncome != null) c.ambition = roundMoney(c.ambition + clamp((own - c.ownIncome) * 0.5, -c.ambition * 0.06, c.ambition * 0.1));
  c.ownIncome = Math.round(own);
  // La entidad no pone dinero que el equipo no llega a gastar. Quien estrena la Euroliga da un salto
  const push = c.investment ?? 1;
  delete c.investment;
  c.ambition = Math.max(roundMoney(floor), roundMoney(Math.min(c.ambition, spent * (c.id === w.userClubId ? 1.35 : 1.22)) * push));
  c.ownerSupport = supportFor(w, c, spent);
  if (resultBonus > 0.05) c.fanBase = Math.round(c.fanBase * (1 + resultBonus / 2));
}

/** Pagos de cada jornada de liga: sueldos, patrocinio, televisión y aportación de la entidad */
export function roundPayments(w: World, c: ClubRecord): void {
  const n = homeGames(c) * 2;
  addFinance(w, c.id, 'Salarios de la plantilla (jornada)', -payroll(w, c.id) / n);
  addFinance(w, c.id, 'Patrocinadores (jornada)', c.sponsorIncome / n);
  if (c.partners?.length) addFinance(w, c.id, 'Patrocinadores secundarios (jornada)', partnerIncome(c) / n);
  if (c.tvIncome) addFinance(w, c.id, 'Derechos de televisión (jornada)', c.tvIncome / n);
  if (c.ownerSupport) addFinance(w, c.id, 'Aportación de la entidad (jornada)', c.ownerSupport / n);
}

/** Cambio de precios por el usuario. El abono solo se puede cambiar antes de la campaña de abonos. */
export function setPrices(w: World, c: ClubRecord, ticket?: number, seasonTicket?: number, others: Partial<Record<'grande' | 'europa' | 'playoff', number | null>> = {}): void {
  const check = (v: number) => { if (!(v >= 5 && v <= 150)) throw new Error('El precio de la entrada debe estar entre 5 y 150 €.'); return Math.round(v); };
  if (ticket != null) c.ticketPrice = check(ticket);
  for (const k of ['grande', 'europa', 'playoff'] as const) {
    const v = others[k];
    if (v === undefined) continue;
    c.prices = { ...c.prices };
    if (v === null) delete c.prices[k]; else c.prices[k] = check(v);
  }
  if (seasonTicket != null) {
    if (c.stSeason === w.season) throw new Error('La campaña de abonos de esta temporada ya está hecha: el nuevo precio se aplicará la próxima.');
    if (!(seasonTicket >= 50 && seasonTicket <= 2000)) throw new Error('El abono debe costar entre 50 y 2.000 €.');
    c.seasonTicketPrice = Math.round(seasonTicket);
  }
}
