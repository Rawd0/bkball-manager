// Negociación de contratos con el agente del jugador (fichajes de agentes libres, traspasos y renovaciones).
// Se negocia: sueldo, años, rol prometido, opción de un año más («2+1», de club o de jugador), prima de fichaje,
// bonus por playoffs y por título, y cláusula de rescisión. El agente compara el valor de la oferta con lo que pide;
// si no llega, contraoferta y pierde paciencia. Si se agota, rompe y no vuelve a negociar en 30 días.
import { levelIn } from './leagues.js';
import { setAbroad, setTeam } from './rosters.js';
import { signingsBlocked } from './finance.js';
import { overall } from '../engine/engine.js';
import { has } from './personality.js';
import { clubInfo } from './competitions.js';
import { addDays } from './dates.js';
import { askingSalary, defaultClause, executeTransfer, homePrestige, releaseClause, sellerAsk, settle, sign, transferValue } from './market.js';
import { abroadRoster } from './abroad.js';
import { canInscribe, logMove, MAX_INSCRIPTIONS, maxNonEu, nonEuNotice, refusesDivision, rosterMax, windowClosed } from './moves.js';
import { futureOf, futureOptions, futureProblem, nextSeason, ownerOf, seasonName, signFuture } from './futures.js';
import { agentOf, agentTerms, guaranteed, guaranteeFor, guaranteeText, remember, trustLabel, trustOf, type Guarantee } from './agents.js';
import { storyFailed } from './stories.js';
import { courtshipSigned, notForSale, priceFor, relationWith } from './pressure.js';
import { type ContractRole, type PlayerRecord, type World } from './model.js';
import { addFinance, addNews, autoStarters, fmtMoney, licenseOf, marketSalary, nextId, nonEuCount, payroll, roster, roundMoney } from './world.js';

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
  /** Contrato temporal de 1 a 3 meses (solo agentes libres con la liga en marcha). 0 = contrato normal */
  months?: number;
}

export interface Round { date: string; by: 'club' | 'agent'; terms: Terms; note: string }

export interface Negotiation {
  id: string;
  playerId: string;
  kind: 'free' | 'transfer' | 'renew';
  /** Traspaso ya pactado con su club (se paga al firmar), en cuántos plazos y qué jugador va a cambio */
  fee?: number;
  plazos?: number;
  swapId?: string;
  /** Para la próxima temporada: libre porque acaba contrato, o traspaso pactado ahora */
  next?: 'libre' | 'traspaso';
  /** Club en el que estaba al empezar a hablar (null: libre) */
  from?: string | null;
  /** Otro club en la puja, y cuánto ha encarecido la negociación */
  rival?: { clubId: string; name: string; salary: number; until: string };
  heat?: number;
  started: string;
  expires: string;
  /** Le fallaste a otro de sus clientes: exige una garantía por escrito (agents.ts) */
  guarantee?: Guarantee;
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
    return marketSalary(p, w) * moraleFactor * prestigeFactor * (1 - loyalty) * (has(p, 'leal') ? 0.9 : has(p, 'ambicioso') ? 1.08 : 1);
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
  const r = t.clause / defaultClause(p, Math.max(t.salary, marketSalary(p, w)), t.years, w);
  f *= r < 0.8 ? 0.96 : r > 2 ? 1.12 : r > 1.3 ? 1.05 : 1;
  if (r > 3 && overall(p) >= levelIn(w, clubId, 65)) return { factor: f, refuse: 'Su agente no acepta una cláusula tan alta: no quiere atarlo de por vida.' };
  return { factor: f };
}

/** Valor anual que el agente da a una oferta */
function offerValue(w: World, clubId: string, t: Terms): number {
  const o = bonusOdds(w, clubId);
  return t.salary + t.signingBonus / Math.max(1, t.years) + 0.6 * (t.bonusPlayoffs * o.playoffs + t.bonusTitle * o.title);
}

/** Lo que exige el agente para unas condiciones dadas (mismo valor anual) */
function demandValue(w: World, p: PlayerRecord, clubId: string, kind: Negotiation['kind'], t: Terms, heat = 1) {
  // Un temporal es para salir del paso: ni rol ni cláusula, pero cobra algo más por mes
  if (t.months) return { value: baseAsk(w, p, clubId, kind) * (1.18 - 0.04 * t.months) * heat, refuse: overall(p) >= levelIn(w, clubId, 78) && w.date < `${w.season}-12-15` ? `${p.name} no quiere un contrato de semanas: espera un equipo para toda la temporada.` : undefined };
  const df = demandFactor(w, p, clubId, t);
  return { value: baseAsk(w, p, clubId, kind) * df.factor * heat, refuse: df.refuse };
}

/** Propuesta inicial del agente */
function openingTerms(w: World, p: PlayerRecord, clubId: string, kind: Negotiation['kind'], heat = 1, guarantee?: Guarantee | null): Terms {
  const role = expectedRole(w, p, clubId);
  const years = preferredYears(p);
  const base: Terms = {
    salary: 0, years, role, option: 'none', signingBonus: 0, bonusPlayoffs: 0, bonusTitle: 0,
    clause: defaultClause(p, marketSalary(p, w), years, w),
  };
  if (guarantee && p.age <= 28) base.option = 'player';
  const v = demandValue(w, p, clubId, kind, base, heat).value;
  // Un agente libre pide su prima; el resto, sueldo
  const prima = Math.max(kind === 'free' ? roundMoney(v * 0.15) : 0, guarantee && base.option !== 'player' ? guarantee.bonus : 0);
  const salary = roundMoney(v - prima / years);
  return { ...base, salary, signingBonus: prima, clause: defaultClause(p, salary, years, w) };
}

// ---------- Validación y comprobaciones ----------
export function cleanTerms(w: World, p: PlayerRecord, input: Partial<Terms>, kind: Negotiation['kind'], temp = false): Terms {
  const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? Math.max(0, v) : d);
  const years = clamp(Math.round(num(input.years, 2)), 1, kind === 'renew' ? 5 : 4);
  const salary = roundMoney(num(input.salary));
  const months = temp && kind === 'free' ? clamp(Math.round(num(input.months, 0)), 0, 3) : 0;
  if (months) return { salary, years: 1, months, role: 'suplente', option: 'none', signingBonus: roundMoney(num(input.signingBonus)), bonusPlayoffs: 0, bonusTitle: 0, clause: defaultClause(p, salary, 1, w) };
  return {
    salary, years,
    role: ROLES.includes(input.role as Role) ? input.role as Role : 'rotacion',
    option: (['none', 'club', 'player'] as const).includes(input.option as OptionKind) ? input.option as OptionKind : 'none',
    signingBonus: roundMoney(num(input.signingBonus)),
    bonusPlayoffs: roundMoney(num(input.bonusPlayoffs)),
    bonusTitle: roundMoney(num(input.bonusTitle)),
    clause: Math.max(roundMoney(num(input.clause, defaultClause(p, salary, years, w))), roundMoney(Math.max(salary, marketSalary(p, w)) * 1.5)),
  };
}

/** Lo que el club no puede permitirse (presupuesto, cupos, plantilla). null si todo cabe */
function affordProblem(w: World, n: Negotiation, t: Terms): string | null {
  const clubId = w.userClubId!;
  const club = w.clubs[clubId];
  const p = w.players[n.playerId];
  if (n.next) return futureProblem(w, p, t.salary, n.fee ?? 0, t.signingBonus);
  const swap = n.swapId ? w.players[n.swapId] : undefined;
  const current = n.kind === 'renew' ? p.contract?.salary ?? 0 : swap?.contract?.salary ?? 0;
  if (payroll(w, clubId) - current + t.salary > club.salaryBudget) {
    return `El sueldo no cabe en la masa salarial que permite la junta (${fmtMoney(club.salaryBudget)}; ahora: ${fmtMoney(payroll(w, clubId))}).`;
  }
  const cash = roundMoney((n.fee ?? 0) / (n.plazos ?? 1)) + t.signingBonus;
  if (cash > club.transferBudget) {
    return `${n.fee ? 'El traspaso y la prima' : 'La prima de fichaje'} (${fmtMoney(cash)}) superan tu presupuesto de fichajes (${fmtMoney(club.transferBudget)}).`;
  }
  if (n.kind !== 'renew') {
    const blocked = signingsBlocked(w, clubId);
    if (blocked) return blocked;
    if (!canInscribe(w, clubId, p.id)) return `Has llegado al máximo de ${MAX_INSCRIPTIONS} jugadores inscritos esta temporada.`;
    const shut = windowClosed(w, clubId, p), max = rosterMax(w, clubId), ext = maxNonEu(w, clubId);
    if (shut) return shut;
    if (roster(w, clubId).length - (swap ? 1 : 0) >= max) return `La plantilla ya tiene ${max} jugadores. Da de baja a alguno antes.`;
    if (licenseOf(p) === 'EXT' && nonEuCount(w, clubId) - (swap && licenseOf(swap) === 'EXT' ? 1 : 0) >= ext) return `Ya tienes ${ext} extracomunitarios, el máximo de la liga.`;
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
    const gone = !p || (n.next ? !!futureOf(w, p.id) || (ownerOf(p) !== n.from && p.teamId !== n.from) || (n.next === 'libre' && (p.contract?.years ?? 1) > 1) : false) || (n.kind === 'free' && !n.next && (p.teamId || p.abroad)) || (n.kind === 'renew' && p.teamId !== w.userClubId)
      || (n.kind === 'transfer' && !n.next && (p.teamId === w.userClubId || (n.from !== undefined && (p.teamId ?? p.abroad?.clubId ?? null) !== n.from)));
    if (gone || w.date > n.expires) {
      n.status = 'expired';
      n.closed = w.date;
      if (p && w.userClubId) {
        storyFailed(w, n, p);
        if (!gone) remember(w, p, 'plantón', -3, `Dejaste pasar el plazo con ${p.name} sin llegar a un acuerdo.`);
      }
      if (p && !gone) addNews(w, 'transfer', `Se acaba el plazo con ${p.name}`, `No ha habido acuerdo con el agente de ${p.name} y la negociación se cierra.`, { important: false });
      else if (p && n.next) { if ((p.contract?.years ?? 0) > 1 && n.next === 'libre') addNews(w, 'transfer', `${p.name} renueva con su club`, 'Mientras negociabais, ha decidido quedarse donde está.', { links: [{ label: p.name, to: 'jugador/' + p.id }] }); }
      else if (p && p.teamId !== w.userClubId) addNews(w, 'transfer', `${p.name} firma por ${p.teamId || p.abroad ? clubInfo(w, p.teamId ?? p.abroad!.clubId).name : 'otro club'}`, `Mientras negociabais, ${p.name} ha llegado a un acuerdo con ellos.`);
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

/** Lo que vale para el club vendedor un jugador tuyo que entra en la operación */
export function swapWorth(w: World, target: PlayerRecord, swap: PlayerRecord): { value: number; refuse?: string } {
  const sellerId = target.teamId;
  const list = (sellerId ? roster(w, sellerId) : abroadRoster(w, target.abroad!.clubId)).filter(x => x !== target).map(x => overall(x)).sort((a, b) => b - a);
  if (swap.teamId !== w.userClubId || swap.youth || swap.loan || swap.contract?.until) return { value: 0, refuse: 'Ese jugador no se puede incluir.' };
  if (homePrestige(w, target) < (w.clubs[w.userClubId!]?.prestige ?? 50) - 28) return { value: 0, refuse: `${swap.name} no quiere irse a un club mucho más modesto.` };
  if (sellerId && licenseOf(swap) === 'EXT' && nonEuCount(w, sellerId) - (licenseOf(target) === 'EXT' ? 1 : 0) >= maxNonEu(w, sellerId)) return { value: 0, refuse: `En su plantilla no cabe otro extracomunitario.` };
  const useful = overall(swap) >= (list[7] ?? 0);
  return { value: roundMoney(transferValue(swap, w) * (useful ? 0.9 : 0.45)) };
}

/** Disposición del club a vender (texto para la interfaz) */
export function sellerAttitude(w: World, p: PlayerRecord): string {
  const list = (p.teamId ? roster(w, p.teamId) : abroadRoster(w, p.abroad!.clubId)).sort((a, b) => overall(b) - overall(a));
  const rank = list.findIndex(x => x.id === p.id);
  const closed = notForSale(w, p);
  if (closed) return closed;
  if (sellerAsk(w, p) == null) return 'No venden: se quedarían sin jugadores.';
  const open = (w.courtships ?? []).find(c => c.playerId === p.id && c.stage === 'vendible');
  if (open) return `Aceptan venderlo por ${fmtMoney(open.price!)} hasta el ${open.next.slice(8, 10)}/${open.next.slice(5, 7)}.`;
  return rank < 3 ? 'Es de los importantes: solo escucharán una oferta muy alta.' : rank < 7 ? 'Cuentan con él, pero una buena oferta les haría pensar.' : 'No es fijo en la rotación: están abiertos a venderlo.';
}

/** Empieza a negociar. Con traspaso, antes hay que pactar el precio con su club (en uno o varios plazos y, si quieres, con un jugador a cambio) */
export function startNegotiation(w: World, playerId: string, fee?: number, deal: { plazos?: number; swapId?: string; next?: boolean } = {}): { ok: boolean; message: string; negotiation?: Negotiation } {
  tidyNegotiations(w);
  const clubId = w.userClubId;
  const p = w.players[playerId];
  if (!clubId || !p) return { ok: false, message: 'Jugador no encontrado.' };
  if (deal.next && ownerOf(p) !== clubId) return startFuture(w, p, fee);
  if (w.phase === 'playoffs') return { ok: false, message: 'El mercado está cerrado durante los playoffs.' };
  const open = activeNegotiation(w, playerId);
  if (open) return { ok: true, message: 'Ya estás negociando con su agente.', negotiation: open };
  const shut = p.teamId === clubId ? null : windowClosed(w, clubId, p);
  if (shut) return { ok: false, message: shut };
  const proud = p.teamId === clubId ? null : refusesDivision(w, p, clubId);
  if (proud) return { ok: false, message: proud };
  const until = blockedUntil(w, playerId);
  if (until) return { ok: false, message: `El agente de ${p.name} rompió las negociaciones y no quiere hablar hasta el ${until.slice(8, 10)}/${until.slice(5, 7)}.` };
  let kind: Negotiation['kind'];
  let plazos = 1, swapId: string | undefined;
  if (p.teamId !== clubId && !canInscribe(w, clubId, p.id)) return { ok: false, message: `Has llegado al máximo de ${MAX_INSCRIPTIONS} jugadores inscritos esta temporada: no puedes fichar a nadie más hasta el verano.` };
  if (p.teamId === clubId) {
    if (p.loan) return { ok: false, message: `${p.name} está cedido: su contrato lo negocia su club.` };
    if (w.futures?.some(f => f.playerId === p.id)) return { ok: false, message: `${p.name} ya ha firmado con otro club para la próxima temporada.` };
    if (!p.contract || p.contract.years > 1) return { ok: false, message: `${p.name} aún tiene ${p.contract?.years ?? 0} temporadas de contrato; solo se renueva en el último año.` };
    if (p.youth) return { ok: false, message: 'Los canteranos renuevan solos mientras siguen en la cantera.' };
    kind = 'renew';
  } else if (!p.teamId && !p.abroad) {
    kind = 'free';
  } else {
    kind = 'transfer';
    if (p.loan) return { ok: false, message: `${p.name} está cedido y no se puede traspasar ahora.` };
    if (p.youth) return { ok: false, message: `${p.name} es de la cantera de su club y no está en venta.` };
    if (w.futures?.some(f => f.playerId === p.id)) return { ok: false, message: `${p.name} ya tiene firmado su club de la próxima temporada.` };
    const club = w.clubs[clubId];
    fee = roundMoney(Number(fee) || 0);
    plazos = clamp(Math.round(deal.plazos ?? 1), 1, 3);
    const now = roundMoney(fee / plazos);
    if (now > club.transferBudget) return { ok: false, message: `${plazos > 1 ? 'El primer plazo' : 'El traspaso'} (${fmtMoney(now)}) supera tu presupuesto de fichajes (${fmtMoney(club.transferBudget)}).` };
    const clause = releaseClause(p, w);
    // Con la liga empezada, los clubes de fuera venden más caro; a plazos, todos piden algo más
    const price = priceFor(w, p), closed = notForSale(w, p);
    let ask = price == null ? null : roundMoney(price * (p.abroad && w.phase === 'regular' ? 1.25 : 1) * (1 + 0.04 * (plazos - 1)));
    let worth = 0;
    if (deal.swapId && w.players[deal.swapId]) {
      const sw = swapWorth(w, p, w.players[deal.swapId]);
      if (sw.refuse) return { ok: false, message: sw.refuse };
      swapId = deal.swapId;
      worth = ask == null ? 0 : Math.min(sw.value, roundMoney(ask * 0.7));
      if (ask != null) ask = Math.max(0, ask - worth);
    }
    const sellerName = p.abroad ? clubInfo(w, p.abroad.clubId).name : w.clubs[p.teamId!].name;
    if (fee < clause || plazos > 1) {
      if (closed) return { ok: false, message: `${closed} Solo queda pagar la cláusula (${fmtMoney(clause)}) de una vez o hacer público tu interés.` };
      if (ask == null) return { ok: false, message: `${sellerName} no quiere vender: se quedaría sin jugadores. Solo queda pagar la cláusula (${fmtMoney(clause)}) de una vez.` };
      if (fee < ask) return { ok: false, message: `${sellerName} rechaza la oferta. Pide unos ${fmtMoney(ask)}${worth ? ` además de ${w.players[swapId!].name} (lo valoran en ${fmtMoney(worth)})` : ''}${plazos > 1 ? ` en ${plazos} plazos` : ''}. Cláusula: ${fmtMoney(clause)}.` };
    }
  }
  const mood = agentTerms(w, p), guarantee = guaranteeFor(w, p, marketSalary(p, w)), terms = openingTerms(w, p, clubId, kind, mood.ask, guarantee);
  const n: Negotiation = {
    id: nextId(w, 'ng'), playerId, kind, fee: kind === 'transfer' ? fee : undefined, from: p.teamId ?? p.abroad?.clubId ?? null,
    ...(plazos > 1 ? { plazos } : {}), ...(swapId ? { swapId } : {}),
    started: w.date, expires: addDays(w.date, NEG_DAYS), status: 'open',
    // Un leal en su club tiene más paciencia; un conflictivo, menos
    patience: 100 + (has(p, 'leal') && kind === 'renew' ? 20 : 0) - (has(p, 'conflictivo') ? 20 : 0) + mood.patience,
    ...(mood.ask !== 1 ? { heat: mood.ask } : {}), ...(guarantee ? { guarantee } : {}),
    rounds: [{ date: w.date, by: 'agent', terms, note: openingNote(w, p, clubId, kind, terms, guarantee) }],
  };
  (w.negotiations ??= []).push(n);
  const intro = kind === 'transfer'
    ? `${p.abroad ? clubInfo(w, p.abroad.clubId).name : w.clubs[p.teamId!].name} acepta ${fmtMoney(fee!)}. Ahora toca convencer al jugador.`
    : kind === 'renew' ? `Su agente se sienta a hablar de la renovación.` : `Su agente acepta negociar.`;
  return { ok: true, message: `${intro} Tienes hasta el ${n.expires.slice(8, 10)}/${n.expires.slice(5, 7)} para cerrar el acuerdo.`, negotiation: n };
}

/** Negocia para la próxima temporada: sin traspaso si acaba contrato, o pactándolo ahora con su club */
function startFuture(w: World, p: PlayerRecord, fee?: number): { ok: boolean; message: string; negotiation?: Negotiation } {
  const clubId = w.userClubId!, o = futureOptions(w, p);
  if (!o.kind) return { ok: false, message: o.why ?? 'No es posible.' };
  const proud = refusesDivision(w, p, clubId);
  if (proud) return { ok: false, message: proud };
  const until = blockedUntil(w, p.id);
  if (until) return { ok: false, message: `El agente de ${p.name} rompió las negociaciones y no quiere hablar hasta el ${until.slice(8, 10)}/${until.slice(5, 7)}.` };
  const from = ownerOf(p)!, name = clubInfo(w, from).name;
  if (o.kind === 'traspaso') {
    const closed = p.loan ? (relationWith(w, from) <= -60 ? `${name} no quiere negociar nada contigo: la relación está rota.` : null) : notForSale(w, p), clause = releaseClause(p, w), ask = futureAsk(w, p);
    fee = roundMoney(Number(fee) || 0);
    if (fee < clause) {
      if (closed) return { ok: false, message: `${closed} Tampoco para la próxima temporada. Quedan la cláusula (${fmtMoney(clause)}) o hacer público tu interés.` };
      if (fee < ask) return { ok: false, message: `${name} rechaza la oferta: por ${p.loan ? 'vendértelo' : 'dejarle salir'} en verano pide unos ${fmtMoney(ask)}.` };
    }
    const tight = futureProblem(w, p, 0, fee, 0);
    if (tight) return { ok: false, message: tight };
  } else {
    fee = undefined;
    const tight = futureProblem(w, p, 0, 0, 0);
    if (tight) return { ok: false, message: tight };
  }
  const mood = agentTerms(w, p), guarantee = guaranteeFor(w, p, marketSalary(p, w)), heat = mood.ask * (w.summerInterest?.[p.id] ? 0.97 : 1);
  const kind: Negotiation['kind'] = o.kind === 'libre' ? 'free' : 'transfer', terms = openingTerms(w, p, clubId, kind, mood.ask, guarantee);
  const n: Negotiation = {
    id: nextId(w, 'ng'), playerId: p.id, kind, next: o.kind, ...(fee ? { fee } : {}), from, started: w.date, expires: addDays(w.date, NEG_DAYS), status: 'open',
    // Si le habías dicho que contabas con él, llega con mejor disposición
    patience: 100 + (w.summerInterest?.[p.id] ? 15 : 0) - (has(p, 'conflictivo') ? 20 : 0) + mood.patience,
    ...(heat !== 1 ? { heat } : {}), ...(guarantee ? { guarantee } : {}),
    rounds: [{ date: w.date, by: 'agent', terms, note: openingNote(w, p, clubId, kind, terms, guarantee) }],
  };
  (w.negotiations ??= []).push(n);
  return { ok: true, message: `${fee ? `${name} acepta ${fmtMoney(fee)} por ${p.loan ? 'vendértelo' : 'dejarle salir'} en verano. Ahora toca convencer al jugador.` : `Su agente acepta hablar de la próxima temporada.`} Tienes hasta el ${n.expires.slice(8, 10)}/${n.expires.slice(5, 7)} para cerrar el acuerdo.`, negotiation: n };
}
/** Lo que pide su club por dejarle salir en verano: sin la prisa de la temporada en marcha */
export function futureAsk(w: World, p: PlayerRecord): number {
  if (p.loan) {
    // Un cedido no entraba en sus planes, así que no piden de más, salvo por los jóvenes con futuro. Con opción de compra, nunca más que lo pactado
    const young = p.age <= 23 && p.potential >= overall(p) + 5, buy = p.loan.deal?.buy;
    const ask = transferValue(p, w) * (young ? 1.45 : 1.1) * (1 - relationWith(w, p.loan.from) / 250);
    return roundMoney(Math.min(ask, releaseClause(p, w), buy ? buy.price : Infinity));
  }
  const price = priceFor(w, p) ?? transferValue(p, w) * 1.4;
  return roundMoney(Math.min(price, transferValue(p, w) * 1.6));
}

function openingNote(w: World, p: PlayerRecord, clubId: string, kind: Negotiation['kind'], t: Terms, g?: Guarantee | null): string {
  const role = ROLE_INFO[t.role].label.toLowerCase();
  return `Queremos ${fmtMoney(t.salary)} por temporada durante ${t.years} ${t.years === 1 ? 'temporada' : 'temporadas'}`
    + (t.signingBonus ? ` y una prima de ${fmtMoney(t.signingBonus)}` : '')
    + `. Viene para ser ${role}${kind === 'renew' ? ', como hasta ahora' : ''}: si le prometes más protagonismo, se puede hablar de dinero.`
    + (g ? ` Y no me olvido: ${g.why[0].toLowerCase()}${g.why.slice(1)} Esta vez quiero ${guaranteeText(g)}.` : '');
}

/** El club envía una oferta. El agente acepta, contraoferta o rompe */
export function sendOffer(w: World, negId: string, input: Partial<Terms>): { ok: boolean; message: string; agreed?: boolean } {
  tidyNegotiations(w);
  const n = (w.negotiations ?? []).find(x => x.id === negId);
  if (!n || n.status !== 'open') return { ok: false, message: 'Esa negociación ya está cerrada.' };
  const p = w.players[n.playerId];
  const clubId = w.userClubId!;
  const t = cleanTerms(w, p, input, n.kind, w.phase === 'regular' && !n.next);
  const problem = affordProblem(w, n, t);
  if (problem) return { ok: false, message: problem };
  n.rounds.push({ date: w.date, by: 'club', terms: t, note: '' });
  const want = demandValue(w, p, clubId, n.kind, t, n.heat);
  if (want.refuse) {
    n.patience -= 30;
    return respond(w, n, p, t, want.value, want.refuse);
  }
  if (n.guarantee && !guaranteed(n.guarantee, t)) {
    n.patience -= 12;
    return respond(w, n, p, t, want.value, `Sin garantía no firmamos. Quiero ${guaranteeText(n.guarantee)}.`);
  }
  const value = offerValue(w, clubId, t);
  if (value >= want.value * 0.98) return close(w, n, p, t);
  const ratio = value / want.value;
  n.patience -= ratio >= 0.92 ? 12 : ratio >= 0.82 ? 22 : 40;
  if (ratio < 0.7) remember(w, p, 'ofensa', -2, `Hiciste una oferta muy baja por ${p.name}.`);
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
    remember(w, p, 'ruptura', -7, `Las negociaciones por ${p.name} acabaron rotas.`);
    storyFailed(w, n, p);
    addNews(w, 'transfer', `Se rompen las negociaciones con ${p.name}`, `Su agente da por terminadas las conversaciones. No volverá a hablar contigo en un mes.`);
    return { ok: true, message: `${note} El agente de ${p.name} rompe las negociaciones: no volverá a hablar en un mes.` };
  }
  const clubId = w.userClubId!;
  // Si el rol era inaceptable, propone el que espera
  let counter = { ...t };
  if (t.months && demandValue(w, p, clubId, n.kind, t, n.heat).refuse) {
    // No quiere un temporal: propone un contrato normal
    counter = openingTerms(w, p, clubId, n.kind);
    demand = demandValue(w, p, clubId, n.kind, counter, n.heat).value;
  } else if (!t.months && demandFactor(w, p, clubId, t).refuse) {
    counter = { ...counter, role: expectedRole(w, p, clubId) };
    demand = demandValue(w, p, clubId, n.kind, counter, n.heat).value;
  }
  if (n.guarantee && !guaranteed(n.guarantee, counter)) {
    counter = { ...counter, ...(p.age <= 28 ? { option: 'player' as const } : { signingBonus: n.guarantee.bonus }) };
    demand = demandValue(w, p, clubId, n.kind, counter, n.heat).value;
  }
  const rest = offerValue(w, clubId, { ...counter, salary: 0 });
  counter.salary = roundMoney(Math.max(counter.salary, demand * 1.01 - rest));
  counter.clause = Math.max(counter.clause, roundMoney(Math.max(counter.salary, marketSalary(p, w)) * 1.5));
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
  const p = w.players[n.playerId];
  if (p && n.rounds.some(r => r.by === 'club')) remember(w, p, 'plantón', -2, `Te levantaste de la mesa cuando negociabais por ${p.name}.`);
  return { ok: true, message: 'Dejas la negociación. Puedes volver a intentarlo más adelante.' };
}

/** Firma con las condiciones pactadas */
function close(w: World, n: Negotiation, p: PlayerRecord, t: Terms): { ok: boolean; message: string; agreed: boolean } {
  const clubId = w.userClubId!;
  const club = w.clubs[clubId];
  n.status = 'agreed';
  n.closed = w.date;
  if (w.agents?.favor?.playerId === p.id) delete w.agents.favor;
  if (!t.months) remember(w, p, 'acuerdo', n.rounds.length <= 4 ? 4 : 3, `Cerraste el contrato de ${p.name}${n.rounds.length <= 4 ? ' sin alargarlo' : ''}.`);
  n.rounds.push({ date: w.date, by: 'agent', terms: t, note: '¡Trato hecho!' });
  const extra = { role: t.role, option: t.option, bonusPlayoffs: t.bonusPlayoffs || undefined, bonusTitle: t.bonusTitle || undefined, clause: t.clause };
  const payBonus = (concept: string) => {
    if (t.signingBonus <= 0) return;
    club.transferBudget = Math.max(0, club.transferBudget - t.signingBonus);
    addFinance(w, clubId, concept, -t.signingBonus);
  };
  const roleTxt = ROLE_INFO[t.role].label.toLowerCase();
  delete n.rival;
  if (n.next) {
    const from = clubInfo(w, n.from!).name, f = signFuture(w, p, n, t);
    return { ok: true, agreed: true, message: `¡Acuerdo! ${p.name} jugará contigo desde la temporada ${seasonName(f.season)}: ${t.years} ${t.years === 1 ? 'temporada' : 'temporadas'} a ${fmtMoney(t.salary)} al año como ${roleTxt}. Hasta junio sigue ${p.teamId === clubId ? 'cedido contigo' : `en ${from}`}.` };
  }
  if (n.kind === 'free') {
    sign(w, clubId, p, t.salary, t.years, t.signingBonus, t.months ? addDays(w.date, t.months * 30) : undefined);
    if (t.months) {
      p.contract!.signedOn = w.date;
      return { ok: true, agreed: true, message: `¡Acuerdo! ${p.name} firma un contrato temporal de ${t.months} ${t.months === 1 ? 'mes' : 'meses'}, a razón de ${fmtMoney(t.salary)} al año.` };
    }
  } else if (n.kind === 'transfer') {
    if (n.swapId && w.players[n.swapId]?.teamId === clubId) tradeAway(w, w.players[n.swapId], p.teamId ?? p.abroad!.clubId);
    executeTransfer(w, clubId, p, n.fee ?? 0, t.salary, t.years, n.plazos ?? 1);
    courtshipSigned(w, p);
    payBonus(`Prima de fichaje de ${p.name}`);
  } else {
    p.contract = { salary: t.salary, years: t.years + (p.contract?.years ?? 1), clause: t.clause };
    p.morale = Math.min(100, p.morale + 5);
    payBonus(`Prima de renovación de ${p.name}`);
    logMove(w, p, { kind: 'renovacion', from: clubId, to: clubId, salary: t.salary, years: t.years });
    addNews(w, 'transfer', `Renovación: ${p.name}`, `${p.name} renueva hasta ${w.season + p.contract.years} como ${roleTxt}.`);
  }
  p.contract = { ...p.contract!, ...extra };
  p.contract.signedOn = w.date;
  const yrs = n.kind === 'renew' ? `${t.years} temporadas más` : `${t.years} ${t.years === 1 ? 'temporada' : 'temporadas'}`;
  const opt = t.option === 'club' ? ' (+1 a elección del club)' : t.option === 'player' ? ' (+1 a elección del jugador)' : '';
  return { ok: true, agreed: true, message: `¡Acuerdo! ${p.name} firma ${yrs}${opt} por ${fmtMoney(t.salary)} al año como ${roleTxt}.` };
}

/** El jugador incluido en la operación se va al club vendedor con su contrato */
function tradeAway(w: World, p: PlayerRecord, to: string): void {
  const from = p.teamId!, c = w.clubs[from];
  logMove(w, p, { kind: 'traspaso', from, to, fee: 0, salary: p.contract?.salary, years: p.contract?.years });
  c.starters = c.starters.filter(id => id !== p.id);
  if (c.starters.length < 5) c.starters = autoStarters(w, from);
  if (w.clubs[to]) setTeam(p, to); else { setTeam(p, null); setAbroad(p, { clubId: to }); }
  p.morale = 65;
  settle(w, p);
  addNews(w, 'transfer', `Venta: ${p.name}`, `${p.name} se marcha a ${clubInfo(w, to).name} dentro de la operación.`, { important: false });
}

// ---------- Vista ----------
function agentCard(w: World, p: PlayerRecord, n: Negotiation | null) {
  const a = agentOf(p), trust = trustOf(w, a.id), m = agentTerms(w, p), pct = Math.round((m.ask - 1) * 100), g = n ? n.guarantee : guaranteeFor(w, p, marketSalary(p, w));
  return {
    id: a.id, name: a.name, agency: a.agency, trust, label: trustLabel(trust),
    effect: pct ? `Contigo pide un ${Math.abs(pct)} % ${pct > 0 ? 'más' : 'menos'}.` : null,
    guarantee: g ? `Pide ${guaranteeText(g)}. Motivo: ${g.why}` : null,
    memory: (w.agents?.book[a.id]?.log ?? []).slice(0, 3).map(e => ({ date: e.date, text: e.text, good: e.delta > 0 })),
  };
}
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
    minClause: roundMoney(marketSalary(p, w) * 1.5),
    agent: agentCard(w, p, n?.status === 'open' ? n : null),
    /** Se puede firmar por semanas (agente libre con la liga en marcha) */
    temporary: w.phase === 'regular' && !p.teamId && !p.abroad,
    /** No lo vende a ningún precio: solo queda la cláusula o la presión */
    closed: p.teamId !== clubId && (p.teamId || p.abroad) ? notForSale(w, p) : null,
    next: { season: seasonName(w.season + 1), ...(() => { const s = nextSeason(w, clubId); return { wages: s.wages, players: s.players }; })() },
    /** Cómo está el club vendedor y qué jugadores tuyos podrían entrar en la operación */
    seller: p.teamId !== clubId && (p.teamId || p.abroad) ? sellerAttitude(w, p) : null,
    swaps: p.teamId !== clubId && (p.teamId || p.abroad) ? roster(w, clubId).filter(x => !x.loan && !x.contract?.until).sort((a, b) => a.position - b.position || overall(b) - overall(a)).map(x => ({ id: x.id, name: x.name })) : [],
    swapName: n?.swapId ? w.players[n.swapId]?.name ?? null : null,
    /** Aviso si no se podría firmar ahora (plantilla llena o cupo de extracomunitarios) */
    blocker: p.teamId === clubId || (n?.status === 'open' && n.next) ? null
      : !canInscribe(w, clubId, p.id) ? `Has llegado al máximo de ${MAX_INSCRIPTIONS} jugadores inscritos esta temporada: no puedes fichar a nadie más hasta el verano.`
      : windowClosed(w, clubId, p) ? windowClosed(w, clubId, p)
      : roster(w, clubId).length >= rosterMax(w, clubId) ? `Tu plantilla está llena (${rosterMax(w, clubId)}). Para firmarle tendrás que dar de baja o vender a alguien.`
      : licenseOf(p) === 'EXT' && nonEuCount(w, clubId) >= maxNonEu(w, clubId) ? `Ya tienes ${maxNonEu(w, clubId)} extracomunitarios: para firmarle tendrás que liberar una plaza.` : null,
    /** Aviso que no impide firmar: los extracomunitarios de más no caben en la convocatoria de liga */
    notice: nonEuNotice(w, clubId, p),
  };
}
