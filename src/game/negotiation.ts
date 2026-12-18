// Negociación de contratos con el agente del jugador (fichajes de agentes libres, traspasos y renovaciones).
// Se negocia: sueldo, años, rol prometido, opción de un año más («2+1», de club o de jugador), prima de fichaje,
// bonus por playoffs y por título, y cláusula de rescisión. El agente compara el valor de la oferta con lo que pide;
// si no llega, contraoferta y pierde paciencia. Si se agota, rompe y no vuelve a negociar en 30 días.
import { overall } from '../engine/engine.js';
import { has } from './personality.js';
import { clubInfo } from './competitions.js';
import { addDays } from './dates.js';
import { askingSalary, defaultClause, executeTransfer, releaseClause, sellerAsk, sign } from './market.js';
import { MAX_NON_EU, ROSTER_MAX, type ContractRole, type PlayerRecord, type World } from './model.js';
import { addFinance, addNews, fmtMoney, licenseOf, marketSalary, nextId, nonEuCount, payroll, roster, roundMoney } from './world.js';

export type Role = ContractRole;
export type OptionKind = 'none' | 'club' | 'player';

export const ROLES: Role[] = ['estrella', 'titular', 'rotacion', 'proyecto', 'suplente'];
export const ROLE_INFO: Record<Role, { label: string; level: number; minutes: number; text: string }> = {
  estrella: { label: 'Estrella', level: 4, minutes: 28, text: 'El equipo gira a su alrededor: titular y unos 28 minutos.' },
  titular: { label: 'Titular', level: 3, minutes: 24, text: 'Del quinteto inicial: unos 24 minutos.' },
  rotacion: { label: 'Rotación', level: 2, minutes: 16, text: 'Primeros cambios: unos 16 minutos.' },
  proyecto: { label: 'Proyecto de futuro', level: 1.5, minutes: 10, text: 'Joven en desarrollo: minutos para crecer, unos 10.' },
  suplente: { label: 'Suplente', level: 1, minutes: 8, text: 'Fondo de armario: minutos sueltos.' },
};

export interface Terms {
  salary: number;
  years: number;
  role: Role;
  option: OptionKind;
  signingBonus: number;
  bonusPlayoffs: number;
  bonusTitle: number;
  clause: number;
}

export interface Round { date: string; by: 'club' | 'agent'; terms: Terms; note: string }

export interface Negotiation {
  id: string;
  playerId: string;
  kind: 'free' | 'transfer' | 'renew';
  /** Traspaso ya pactado con su club (se paga al firmar) */
  fee?: number;
  started: string;
  expires: string;
  /** Paciencia del agente, 0–100 */
  patience: number;
  rounds: Round[];
  status: 'open' | 'agreed' | 'broken' | 'expired' | 'cancelled';
  closed?: string;
}

const NEG_DAYS = 14;
const COOLDOWN_DAYS = 30;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------- Lo que espera el jugador ----------
/** Rol que el jugador cree merecer en ese club, según cuántos de su plantilla son mejores que él */
export function expectedRole(w: World, p: PlayerRecord, clubId: string): Role {
  const me = overall(p);
  const better = roster(w, clubId).filter(x => x.id !== p.id && !x.youth && overall(x) > me).length;
  // Los del quinteto inicial de su club cuentan como titulares (el mejor, como estrella)
  if (p.teamId === clubId) {
    if (w.clubs[clubId]?.starters.includes(p.id)) return better === 0 ? 'estrella' : 'titular';
    if (better <= 8) return p.age <= 21 && better > 5 ? 'proyecto' : 'rotacion';
    return p.age <= 21 ? 'proyecto' : 'suplente';
  }
  if (better === 0) return 'estrella';
  if (better <= 4) return 'titular';
  if (better <= 8) return p.age <= 21 ? 'proyecto' : 'rotacion';
  return p.age <= 21 ? 'proyecto' : 'suplente';
}

/** Años que prefiere según su edad */
export const preferredYears = (p: PlayerRecord) => (p.age <= 23 ? 3 : p.age <= 29 ? 3 : p.age <= 31 ? 2 : 1);

/** Probabilidades que el agente atribuye a los bonus según el prestigio del club */
function bonusOdds(w: World, clubId: string) {
  const pr = w.clubs[clubId]?.prestige ?? 50;
  return { playoffs: clamp((pr - 25) / 55, 0.1, 0.95), title: clamp((pr - 55) / 130, 0.02, 0.3) };
}

/** Sueldo de partida que pide el agente (antes de rol, años y demás) */
function baseAsk(w: World, p: PlayerRecord, clubId: string, kind: Negotiation['kind']): number {
  const club = w.clubs[clubId];
  if (kind === 'renew') {
    const moraleFactor = 1.1 - p.morale / 500;
    const prestigeFactor = 1.1 - club.prestige / 300;
    const loyalty = Math.min(0.1, p.history.filter(h => h.teamShort === club.short).length * 0.02);
    return marketSalary(p) * moraleFactor * prestigeFactor * (1 - loyalty) * (has(p, 'leal') ? 0.9 : has(p, 'ambicioso') ? 1.08 : 1);
  }
  const ask = askingSalary(w, p, clubId) * (has(p, 'ambicioso') ? 1.08 : 1);
  if (kind === 'transfer') {
    const sellerPrestige = p.abroad ? Math.round((w.foreign?.clubs[p.abroad.clubId]?.level ?? 60) * 1.2) : w.clubs[p.teamId!]?.prestige ?? 50;
    return Math.max(ask, (p.contract?.salary ?? 0) * (club.prestige >= sellerPrestige ? 1 : 1.15));
  }
  return ask * 1.05; // un agente libre negocia con ventaja
}

/** Lo que vale para el agente cada término: devuelve el multiplicador sobre su sueldo base (o null si es inaceptable) */
function demandFactor(w: World, p: PlayerRecord, clubId: string, t: Terms): { factor: number; refuse?: string } {
  const exp = ROLE_INFO[expectedRole(w, p, clubId)].level;
  const d = ROLE_INFO[t.role].level - exp;
  let f = d >= 2 ? 0.88 : d >= 1 ? 0.93 : d >= 0 ? 1 : d >= -1 ? 1.12 : 1.25;
  if (d <= -2 && p.age < 32) return { factor: f, refuse: `${p.name} no va a aceptar ser ${ROLE_INFO[t.role].label.toLowerCase()}: cree que merece mucho más protagonismo.` };
  const pref = preferredYears(p);
  const dy = t.years - pref;
  if (p.age >= 31 && dy > 0) f *= 1 - 0.03 * dy;          // a los veteranos les da seguridad
  else f *= 1 + 0.04 * Math.abs(dy);
  if (t.option === 'club') f *= 1.06;
  if (t.option === 'player') f *= 0.95;
  const r = t.clause / defaultClause(p, Math.max(t.salary, marketSalary(p)), t.years);
  f *= r < 0.8 ? 0.96 : r > 2 ? 1.12 : r > 1.3 ? 1.05 : 1;
  if (r > 3 && overall(p) >= 65) return { factor: f, refuse: 'Su agente no acepta una cláusula tan alta: no quiere atarlo de por vida.' };
  return { factor: f };
}

/** Valor anual que el agente da a una oferta */
function offerValue(w: World, clubId: string, t: Terms): number {
  const o = bonusOdds(w, clubId);
  return t.salary + t.signingBonus / Math.max(1, t.years) + 0.6 * (t.bonusPlayoffs * o.playoffs + t.bonusTitle * o.title);
}

/** Lo que exige el agente para unas condiciones dadas (mismo valor anual) */
function demandValue(w: World, p: PlayerRecord, clubId: string, kind: Negotiation['kind'], t: Terms) {
  const df = demandFactor(w, p, clubId, t);
  return { value: baseAsk(w, p, clubId, kind) * df.factor, refuse: df.refuse };
}

/** Propuesta inicial del agente */
function openingTerms(w: World, p: PlayerRecord, clubId: string, kind: Negotiation['kind']): Terms {
  const role = expectedRole(w, p, clubId);
  const years = preferredYears(p);
  const base: Terms = {
    salary: 0, years, role, option: 'none', signingBonus: 0, bonusPlayoffs: 0, bonusTitle: 0,
    clause: defaultClause(p, marketSalary(p), years),
  };
  const v = demandValue(w, p, clubId, kind, base).value;
  // Un agente libre pide su prima; el resto, sueldo
  const prima = kind === 'free' ? roundMoney(v * 0.15) : 0;
  const salary = roundMoney(v - prima / years);
  return { ...base, salary, signingBonus: prima, clause: defaultClause(p, salary, years) };
}

// ---------- Validación y comprobaciones ----------
export function cleanTerms(p: PlayerRecord, input: Partial<Terms>, kind: Negotiation['kind']): Terms {
  const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? Math.max(0, v) : d);
  const years = clamp(Math.round(num(input.years, 2)), 1, kind === 'renew' ? 5 : 4);
  const salary = roundMoney(num(input.salary));
  return {
    salary, years,
    role: ROLES.includes(input.role as Role) ? input.role as Role : 'rotacion',
    option: (['none', 'club', 'player'] as const).includes(input.option as OptionKind) ? input.option as OptionKind : 'none',
    signingBonus: roundMoney(num(input.signingBonus)),
    bonusPlayoffs: roundMoney(num(input.bonusPlayoffs)),
    bonusTitle: roundMoney(num(input.bonusTitle)),
    clause: Math.max(roundMoney(num(input.clause, defaultClause(p, salary, years))), roundMoney(Math.max(salary, marketSalary(p)) * 1.5)),
  };
}

/** Lo que el club no puede permitirse (presupuesto, cupos, plantilla). null si todo cabe */
function affordProblem(w: World, n: Negotiation, t: Terms): string | null {
  const clubId = w.userClubId!;
  const club = w.clubs[clubId];
  const p = w.players[n.playerId];
  const current = n.kind === 'renew' ? p.contract?.salary ?? 0 : 0;
  if (payroll(w, clubId) - current + t.salary > club.salaryBudget) {
    return `El sueldo no cabe en la masa salarial que permite la junta (${fmtMoney(club.salaryBudget)}; ahora: ${fmtMoney(payroll(w, clubId))}).`;
  }
  const cash = (n.fee ?? 0) + t.signingBonus;
  if (cash > club.transferBudget) {
    return `${n.fee ? 'El traspaso y la prima' : 'La prima de fichaje'} (${fmtMoney(cash)}) superan tu presupuesto de fichajes (${fmtMoney(club.transferBudget)}).`;
  }
  if (n.kind !== 'renew') {
    if (roster(w, clubId).length >= ROSTER_MAX) return `La plantilla ya tiene ${ROSTER_MAX} jugadores. Da de baja a alguno antes.`;
    if (licenseOf(p) === 'EXT' && nonEuCount(w, clubId) >= MAX_NON_EU) return `Ya tienes ${MAX_NON_EU} extracomunitarios, el máximo de la liga.`;
  }
  return null;
}

// ---------- Ciclo de la negociación ----------
export const activeNegotiation = (w: World, playerId: string) =>
  (w.negotiations ?? []).find(n => n.playerId === playerId && n.status === 'open');

/** Cierra las negociaciones caducadas o que ya no tienen sentido (el jugador ha fichado por otro, etc.) */
export function tidyNegotiations(w: World): void {
  for (const n of w.negotiations ?? []) {
    if (n.status !== 'open') continue;
    const p = w.players[n.playerId];
    const gone = !p || (n.kind === 'free' && (p.teamId || p.abroad)) || (n.kind === 'renew' && p.teamId !== w.userClubId)
      || (n.kind === 'transfer' && p.teamId === w.userClubId);
    if (gone || w.date > n.expires) {
      n.status = 'expired';
      n.closed = w.date;
      if (p && !gone) addNews(w, 'transfer', `Se acaba el plazo con ${p.name}`, `No ha habido acuerdo con el agente de ${p.name} y la negociación se cierra.`, { important: false });
      else if (p && n.kind === 'free') addNews(w, 'transfer', `${p.name} firma por otro club`, `Mientras negociabais, ${p.name} ha llegado a un acuerdo con otro equipo.`);
    }
  }
  // Se guarda poco historial
  const closed = (w.negotiations ?? []).filter(n => n.status !== 'open');
  if (closed.length > 40) w.negotiations = (w.negotiations ?? []).filter(n => n.status === 'open' || closed.slice(-40).includes(n));
}

/** ¿Rompió hace poco? Devuelve la fecha hasta la que no quiere hablar */
export function blockedUntil(w: World, playerId: string): string | null {
  const last = (w.negotiations ?? []).filter(n => n.playerId === playerId && n.status === 'broken').at(-1);
  if (!last?.closed) return null;
  const until = addDays(last.closed, COOLDOWN_DAYS);
  return until > w.date ? until : null;
}

/** Empieza a negociar. Con traspaso, antes hay que pactar el precio con su club */
export function startNegotiation(w: World, playerId: string, fee?: number): { ok: boolean; message: string; negotiation?: Negotiation } {
  tidyNegotiations(w);
  const clubId = w.userClubId;
  const p = w.players[playerId];
  if (!clubId || !p) return { ok: false, message: 'Jugador no encontrado.' };
  if (w.phase === 'playoffs') return { ok: false, message: 'El mercado está cerrado durante los playoffs.' };
  const open = activeNegotiation(w, playerId);
  if (open) return { ok: true, message: 'Ya estás negociando con su agente.', negotiation: open };
  const until = blockedUntil(w, playerId);
  if (until) return { ok: false, message: `El agente de ${p.name} rompió las negociaciones y no quiere hablar hasta el ${until.slice(8, 10)}/${until.slice(5, 7)}.` };
  let kind: Negotiation['kind'];
  if (p.teamId === clubId) {
    if (!p.contract || p.contract.years > 1) return { ok: false, message: `${p.name} aún tiene ${p.contract?.years ?? 0} temporadas de contrato; solo se renueva en el último año.` };
    if (p.youth) return { ok: false, message: 'Los canteranos renuevan solos mientras siguen en la cantera.' };
    kind = 'renew';
  } else if (!p.teamId && !p.abroad) {
    kind = 'free';
  } else {
    kind = 'transfer';
    if (p.loan) return { ok: false, message: `${p.name} está cedido y no se puede traspasar ahora.` };
    if (p.youth) return { ok: false, message: `${p.name} es de la cantera de su club y no está en venta.` };
    const club = w.clubs[clubId];
    fee = roundMoney(Number(fee) || 0);
    if (fee > club.transferBudget) return { ok: false, message: `El traspaso supera tu presupuesto de fichajes (${fmtMoney(club.transferBudget)}).` };
    const clause = releaseClause(p);
    const ask = sellerAsk(w, p);
    const sellerName = p.abroad ? clubInfo(w, p.abroad.clubId).name : w.clubs[p.teamId!].name;
    if (fee < clause) {
      if (ask == null) return { ok: false, message: `${sellerName} no quiere vender: se quedaría sin jugadores. Solo queda pagar la cláusula (${fmtMoney(clause)}).` };
      if (fee < ask) return { ok: false, message: `${sellerName} rechaza la oferta. Pide unos ${fmtMoney(ask)} (cláusula: ${fmtMoney(clause)}).` };
    }
  }
  const terms = openingTerms(w, p, clubId, kind);
  const n: Negotiation = {
    id: nextId(w, 'ng'), playerId, kind, fee: kind === 'transfer' ? fee : undefined,
    started: w.date, expires: addDays(w.date, NEG_DAYS), status: 'open',
    // Un leal en su club tiene más paciencia; un conflictivo, menos
    patience: 100 + (has(p, 'leal') && kind === 'renew' ? 20 : 0) - (has(p, 'conflictivo') ? 20 : 0),
    rounds: [{ date: w.date, by: 'agent', terms, note: openingNote(w, p, clubId, kind, terms) }],
  };
  (w.negotiations ??= []).push(n);
  const intro = kind === 'transfer'
    ? `${p.abroad ? clubInfo(w, p.abroad.clubId).name : w.clubs[p.teamId!].name} acepta ${fmtMoney(fee!)}. Ahora toca convencer al jugador.`
    : kind === 'renew' ? `Su agente se sienta a hablar de la renovación.` : `Su agente acepta negociar.`;
  return { ok: true, message: `${intro} Tienes hasta el ${n.expires.slice(8, 10)}/${n.expires.slice(5, 7)} para cerrar el acuerdo.`, negotiation: n };
}

function openingNote(w: World, p: PlayerRecord, clubId: string, kind: Negotiation['kind'], t: Terms): string {
  const role = ROLE_INFO[t.role].label.toLowerCase();
  return `Queremos ${fmtMoney(t.salary)} por temporada durante ${t.years} ${t.years === 1 ? 'temporada' : 'temporadas'}`
    + (t.signingBonus ? ` y una prima de ${fmtMoney(t.signingBonus)}` : '')
    + `. Viene para ser ${role}${kind === 'renew' ? ', como hasta ahora' : ''}: si le prometes más protagonismo, se puede hablar de dinero.`;
}

/** El club envía una oferta. El agente acepta, contraoferta o rompe */
export function sendOffer(w: World, negId: string, input: Partial<Terms>): { ok: boolean; message: string; agreed?: boolean } {
  tidyNegotiations(w);
  const n = (w.negotiations ?? []).find(x => x.id === negId);
  if (!n || n.status !== 'open') return { ok: false, message: 'Esa negociación ya está cerrada.' };
  const p = w.players[n.playerId];
  const clubId = w.userClubId!;
  const t = cleanTerms(p, input, n.kind);
  const problem = affordProblem(w, n, t);
  if (problem) return { ok: false, message: problem };
  n.rounds.push({ date: w.date, by: 'club', terms: t, note: '' });
  const want = demandValue(w, p, clubId, n.kind, t);
  if (want.refuse) {
    n.patience -= 30;
    return respond(w, n, p, t, want.value, want.refuse);
  }
  const value = offerValue(w, clubId, t);
  if (value >= want.value * 0.98) return close(w, n, p, t);
  const ratio = value / want.value;
  n.patience -= ratio >= 0.92 ? 12 : ratio >= 0.82 ? 22 : 40;
  const note = ratio >= 0.92 ? 'Estamos cerca. Con un pequeño esfuerzo, firmamos.'
    : ratio >= 0.82 ? 'Así no. Mira nuestra propuesta.'
    : 'Esto es una falta de respeto para un jugador de su nivel.';
  return respond(w, n, p, t, want.value, note);
}

/** Contraoferta del agente con las condiciones del club, ajustando el sueldo para llegar a lo que pide */
function respond(w: World, n: Negotiation, p: PlayerRecord, t: Terms, demand: number, note: string) {
  if (n.patience <= 0) {
    n.status = 'broken';
    n.closed = w.date;
    addNews(w, 'transfer', `Se rompen las negociaciones con ${p.name}`, `Su agente da por terminadas las conversaciones. No volverá a hablar contigo en un mes.`);
    return { ok: true, message: `${note} El agente de ${p.name} rompe las negociaciones: no volverá a hablar en un mes.` };
  }
  const clubId = w.userClubId!;
  // Si el rol era inaceptable, propone el que espera
  let counter = { ...t };
  if (demandFactor(w, p, clubId, t).refuse) {
    counter = { ...counter, role: expectedRole(w, p, clubId) };
    demand = demandValue(w, p, clubId, n.kind, counter).value;
  }
  const rest = offerValue(w, clubId, { ...counter, salary: 0 });
  counter.salary = roundMoney(Math.max(counter.salary, demand * 1.01 - rest));
  counter.clause = Math.max(counter.clause, roundMoney(Math.max(counter.salary, marketSalary(p)) * 1.5));
  n.rounds.push({ date: w.date, by: 'agent', terms: counter, note });
  return { ok: true, message: `${note} Su agente pide ${fmtMoney(counter.salary)} por temporada con esas condiciones.` };
}

/** Acepta la última propuesta del agente */
export function acceptCounter(w: World, negId: string): { ok: boolean; message: string; agreed?: boolean } {
  tidyNegotiations(w);
  const n = (w.negotiations ?? []).find(x => x.id === negId);
  if (!n || n.status !== 'open') return { ok: false, message: 'Esa negociación ya está cerrada.' };
  const last = [...n.rounds].reverse().find(r => r.by === 'agent');
  if (!last) return { ok: false, message: 'El agente no ha hecho ninguna propuesta.' };
  const problem = affordProblem(w, n, last.terms);
  if (problem) return { ok: false, message: problem };
  return close(w, n, w.players[n.playerId], last.terms);
}

export function cancelNegotiation(w: World, negId: string): { ok: boolean; message: string } {
  const n = (w.negotiations ?? []).find(x => x.id === negId);
  if (!n || n.status !== 'open') return { ok: false, message: 'Esa negociación ya está cerrada.' };
  n.status = 'cancelled';
  n.closed = w.date;
  return { ok: true, message: 'Dejas la negociación. Puedes volver a intentarlo más adelante.' };
}

/** Firma con las condiciones pactadas */
function close(w: World, n: Negotiation, p: PlayerRecord, t: Terms): { ok: boolean; message: string; agreed: boolean } {
  const clubId = w.userClubId!;
  const club = w.clubs[clubId];
  n.status = 'agreed';
  n.closed = w.date;
  n.rounds.push({ date: w.date, by: 'agent', terms: t, note: '¡Trato hecho!' });
  const extra = { role: t.role, option: t.option, bonusPlayoffs: t.bonusPlayoffs || undefined, bonusTitle: t.bonusTitle || undefined, clause: t.clause };
  const payBonus = (concept: string) => {
    if (t.signingBonus <= 0) return;
    club.transferBudget = Math.max(0, club.transferBudget - t.signingBonus);
    addFinance(w, clubId, concept, -t.signingBonus);
  };
  const roleTxt = ROLE_INFO[t.role].label.toLowerCase();
  if (n.kind === 'free') {
    sign(w, clubId, p, t.salary, t.years, t.signingBonus);
  } else if (n.kind === 'transfer') {
    executeTransfer(w, clubId, p, n.fee ?? 0, t.salary, t.years);
    payBonus(`Prima de fichaje de ${p.name}`);
  } else {
    p.contract = { salary: t.salary, years: t.years + (p.contract?.years ?? 1), clause: t.clause };
    p.morale = Math.min(100, p.morale + 5);
    payBonus(`Prima de renovación de ${p.name}`);
    addNews(w, 'transfer', `Renovación: ${p.name}`, `${p.name} renueva hasta ${w.season + p.contract.years} como ${roleTxt}.`);
  }
  p.contract = { ...p.contract!, ...extra };
  p.contract.signedOn = w.date;
  const yrs = n.kind === 'renew' ? `${t.years} temporadas más` : `${t.years} ${t.years === 1 ? 'temporada' : 'temporadas'}`;
  const opt = t.option === 'club' ? ' (+1 a elección del club)' : t.option === 'player' ? ' (+1 a elección del jugador)' : '';
  return { ok: true, agreed: true, message: `¡Acuerdo! ${p.name} firma ${yrs}${opt} por ${fmtMoney(t.salary)} al año como ${roleTxt}.` };
}

// ---------- Vista ----------
export function negotiationView(w: World, playerId: string) {
  tidyNegotiations(w);
  const clubId = w.userClubId!;
  const p = w.players[playerId];
  if (!p) throw new Error('Jugador no encontrado.');
  const n = activeNegotiation(w, playerId) ?? (w.negotiations ?? []).filter(x => x.playerId === playerId).at(-1) ?? null;
  const exp = expectedRole(w, p, clubId);
  const odds = bonusOdds(w, clubId);
  return {
    negotiation: n,
    expectedRole: exp,
    preferredYears: preferredYears(p),
    blockedUntil: blockedUntil(w, playerId),
    roles: ROLES.map(r => ({ key: r, ...ROLE_INFO[r] })),
    odds: { playoffs: Math.round(odds.playoffs * 100), title: Math.round(odds.title * 100) },
    budgets: { salary: w.clubs[clubId].salaryBudget, payroll: payroll(w, clubId), transfer: w.clubs[clubId].transferBudget },
    minClause: roundMoney(marketSalary(p) * 1.5),
    /** Aviso si no se podría firmar ahora (plantilla llena o cupo de extracomunitarios) */
    blocker: p.teamId === clubId ? null
      : roster(w, clubId).length >= ROSTER_MAX ? `Tu plantilla está llena (${ROSTER_MAX}). Para firmarle tendrás que dar de baja o vender a alguien.`
      : licenseOf(p) === 'EXT' && nonEuCount(w, clubId) >= MAX_NON_EU ? `Ya tienes ${MAX_NON_EU} extracomunitarios: para firmarle tendrás que liberar una plaza.` : null,
  };
}
