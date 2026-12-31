// Cesiones: las condiciones se pactan entre los dos clubes y el jugador.
//
//  - Se negocia qué parte del sueldo paga cada uno, un pago por la cesión, el papel que tendrá, una compra al acabar (opción u
//    obligación) y si su dueño lo puede recuperar durante el curso.
//  - El dueño busca que juegue (si es joven), ahorrarse sueldo o sacar algo de dinero. El jugador, más minutos de los que tiene.
//  - Cada mes se mira si se cumplen los minutos. Si no, hay quejas y, según lo pactado, el jugador vuelve o se paga una compensación.
//  - Los demás clubes también piden cedidos a los tuyos que apenas juegan.
import { setAbroad, setLoan, setTeam, setYouth } from './rosters.js';
import { signingsBlocked } from './finance.js';
import { overall } from '../engine/engine.js';
import { abroadRoster } from './abroad.js';
import { clubInfo } from './competitions.js';
import { addDays } from './dates.js';
import { defOf } from './leagues.js';
import { settle, transferValue } from './market.js';
import { ROSTER_MIN, type ContractRole, type LoanDeal, type PlayerRecord, type World } from './model.js';
import { moodEvent } from './mood.js';
import { canInscribe, canSign, inscriptions, logMove, MAX_INSCRIPTIONS, maxNonEu, refusesDivision, rosterMax, windowClosed } from './moves.js';
import { ROLE_INFO, ROLES } from './negotiation.js';
import { favorFor, remember } from './agents.js';
import { has } from './personality.js';
import { hurtRelation, relationWith, roleIn } from './pressure.js';
import { recentMpg } from './roles.js';
import { addFinance, addNews, autoStarters, fmtMoney, lentBy, licenseOf, makeRng, nonEuCount, payroll, roster, roundMoney, youthSquad } from './world.js';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const byLevel = (l: PlayerRecord[]) => [...l].sort((a, b) => overall(b) - overall(a));
const level = (r: ContractRole) => ROLE_INFO[r].level;
const MAX_TRIES = 4;

export interface LoanTerms { share: number; fee: number; role: ContractRole; buy: 'no' | 'opcion' | 'obligacion'; price: number; recall: boolean }
export interface LoanAnswer { ok: boolean; message: string; agreed?: boolean; counter?: LoanTerms }

/** Condiciones limpias a partir de lo que llega de la interfaz */
export function cleanLoan(t: Partial<LoanTerms> | undefined, base: LoanTerms): LoanTerms {
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
  return {
    share: clamp(Math.round(num(t?.share, base.share) / 5) * 5, 0, 100),
    fee: roundMoney(Math.max(0, num(t?.fee, base.fee))),
    role: ROLES.includes(t?.role as ContractRole) ? t!.role! : base.role,
    buy: t?.buy === 'opcion' || t?.buy === 'obligacion' || t?.buy === 'no' ? t.buy : base.buy,
    price: roundMoney(Math.max(0, num(t?.price, base.price))),
    recall: typeof t?.recall === 'boolean' ? t.recall : base.recall,
  };
}
/** Parte de la temporada que queda (0–1), para repartir el sueldo */
export function seasonLeft(w: World): number {
  if (w.phase === 'preseason') return 1;
  return clamp((Date.parse(`${w.season + 1}-06-15`) - Date.parse(w.date)) / (Date.parse(`${w.season + 1}-06-15`) - Date.parse(`${w.season}-09-20`)), 0.1, 1);
}
const dealOf = (w: World, t: LoanTerms): LoanDeal => ({ since: w.date, share: t.share, role: t.role, fee: t.fee, recall: t.recall, ...(t.buy !== 'no' ? { buy: { kind: t.buy, price: t.price } } : {}) });
/** Resumen en palabras de lo pactado */
export function loanText(deal: LoanDeal | undefined, side: 'dueño' | 'destino'): string {
  if (!deal) return 'Su sueldo lo paga el club en el que juega.';
  const parts = [
    deal.share === 100 ? (side === 'destino' ? 'pagas todo su sueldo' : 'pagan todo su sueldo') : deal.share === 0 ? (side === 'destino' ? 'su sueldo lo paga su club' : 'su sueldo lo sigues pagando tú') : side === 'destino' ? `pagas el ${deal.share} % de su sueldo` : `pagan el ${deal.share} % de su sueldo`,
    `${side === 'destino' ? 'le has prometido' : 'han prometido'} unos ${ROLE_INFO[deal.role].minutes} minutos`,
    ...(deal.buy ? [`${deal.buy.kind === 'opcion' ? 'opción' : 'obligación'} de compra por ${fmtMoney(deal.buy.price)}`] : []),
    deal.recall ? (side === 'destino' ? 'su club lo puede recuperar' : 'lo puedes recuperar') : 'sin posibilidad de volver antes',
  ];
  const s = parts.join(', ');
  return s[0].toUpperCase() + s.slice(1) + '.';
}

// ---------- Pedir a un jugador cedido ----------
/** Lo que impide siquiera hablar (null: se puede negociar) */
function askIssue(w: World, p: PlayerRecord): string | null {
  const user = w.userClubId!;
  if ((!p.teamId && !p.abroad) || p.teamId === user || p.youth || p.loan || p.contract?.until) return 'No se puede pedir cedido.';
  if (w.phase === 'playoffs' || w.phase === 'offseason') return 'Las cesiones se piden con la temporada en marcha o en pretemporada.';
  if ((w.futures ?? []).some(f => f.playerId === p.id)) return 'Ya tiene firmado su club de la próxima temporada: el suyo no lo cede.';
  const shut = windowClosed(w, user, p);
  if (shut) return shut;
  // Los jóvenes sí bajan de categoría para jugar
  const proud = p.age > 23 ? refusesDivision(w, p, user) : null;
  if (proud) return proud;
  const home = p.teamId ?? p.abroad!.clubId, club = clubInfo(w, home).name;
  if (relationWith(w, home) <= -50) return `${club} no quiere saber nada de tu club ahora mismo.`;
  const talks = w.loanTalks?.[p.id];
  if (talks?.until && talks.until > w.date) return `${club} se cansó de tus propuestas: no quiere volver a hablar hasta el ${dm(talks.until)}.`;
  const mates = byLevel(p.teamId ? roster(w, p.teamId) : abroadRoster(w, p.abroad!.clubId)), rank = mates.findIndex(x => x.id === p.id);
  if (rank < (p.age <= 23 ? 6 : 8)) return `${club} cuenta con él: es de los ${rank < 5 ? 'cinco' : 'ocho'} primeros de su rotación.`;
  if (mates.length <= 11) return `${club} se quedaría corto de jugadores.`;
  if (roster(w, user).filter(x => overall(x) > overall(p)).length >= 10) return 'No vendría: contigo jugaría menos que ahora.';
  if (p.injury && p.injury.daysLeft > 21) return 'Está lesionado.';
  return null;
}
const minutesNow = (w: World, p: PlayerRecord) => (p.teamId && p.stats.gp >= 4 ? recentMpg(p) : ROLE_INFO[roleIn(w, p, p.teamId ?? p.abroad!.clubId)].minutes);

/** Lo que vale para su dueño una propuesta, y lo que pide como mínimo (en euros) */
function lenderSums(w: World, p: PlayerRecord, t: LoanTerms) {
  const young = p.age <= 23, cost = (p.contract?.salary ?? 0) * seasonLeft(w), value = transferValue(p, w), rel = relationWith(w, p.teamId ?? p.abroad!.clubId);
  // Por un joven se conforma con que juegue; por un veterano quiere que le quiten el sueldo de encima
  const want = cost * (young ? 0.75 : 0.95) + value * (young ? 0.05 : 0.03) - rel * 400;
  const minutes = (ROLE_INFO[t.role].minutes - minutesNow(w, p)) * value * (young ? 0.006 : 0.0015);
  const buy = t.buy === 'no' ? 0 : t.buy === 'obligacion' ? clamp((t.price - value * 0.9) * 0.35, -value * 0.4, value * 0.12) : clamp((t.price - value * 1.1) * 0.12, -value * 0.25, value * 0.03);
  return { want: Math.max(10_000, want * (favorFor(w, p) ? 0.85 : 1)), offer: cost * (t.share / 100) + t.fee + clamp(minutes, -value * 0.05, value * 0.09) + buy + (t.recall ? value * 0.015 : 0), cost, value };
}
/** Papel mínimo con el que el jugador aceptaría venir */
function wantsRole(w: World, p: PlayerRecord): ContractRole {
  const now = minutesNow(w, p), pick = (['suplente', 'proyecto', 'rotacion', 'titular'] as ContractRole[]).find(r => ROLE_INFO[r].minutes >= now + (p.age <= 23 ? 3 : 1));
  return pick ?? 'titular';
}

/** Con lo que abre la conversación su club */
export function loanDemand(w: World, p: PlayerRecord): LoanTerms {
  const role = wantsRole(w, p), value = transferValue(p, w);
  const t: LoanTerms = { share: 100, fee: 0, role, buy: 'no', price: roundMoney(value * 1.2), recall: p.age <= 23 };
  const s = lenderSums(w, p, t);
  t.fee = roundMoney(Math.max(0, (s.want - s.offer) * 1.15));
  return t;
}
/** ¿Se puede pedir cedido? Condiciones de partida, o el motivo por el que no */
export function loanQuote(w: World, p: PlayerRecord): { ok: boolean; why?: string; fee: number; salary: number; terms: LoanTerms; value: number | null } {
  const why = askIssue(w, p), has = !!(p.teamId || p.abroad), terms = has ? loanDemand(w, p) : { share: 100, fee: 0, role: 'rotacion' as const, buy: 'no' as const, price: 0, recall: false };
  return { ok: !why, ...(why ? { why } : {}), fee: terms.fee, salary: p.contract?.salary ?? 0, terms, value: has ? transferValue(p, w) : null };
}

/** Propones unas condiciones: contestan su club y el jugador */
export function askLoan(w: World, playerId: string, input?: Partial<LoanTerms>): LoanAnswer {
  const p = w.players[playerId], user = w.userClubId;
  if (!p || !user) return { ok: false, message: 'Jugador no encontrado.' };
  const why = askIssue(w, p), c = w.clubs[user];
  if (why) return { ok: false, message: why };
  const t = cleanLoan(input, loanDemand(w, p));
  const blocked = signingsBlocked(w, user), max = rosterMax(w, user), ext = maxNonEu(w, user), salary = p.contract?.salary ?? 0;
  if (blocked) return { ok: false, message: blocked };
  if (roster(w, user).length >= max) return { ok: false, message: `La plantilla ya tiene ${max} jugadores.` };
  if (!canInscribe(w, user, p.id)) return { ok: false, message: `Has llegado al máximo de ${MAX_INSCRIPTIONS} jugadores inscritos esta temporada.` };
  if (licenseOf(p) === 'EXT' && nonEuCount(w, user) >= ext) return { ok: false, message: `Ya tienes ${ext} extracomunitarios.` };
  if (payroll(w, user) + salary * t.share / 100 > c.salaryBudget) return { ok: false, message: `Tu parte de su sueldo (${fmtMoney(salary * t.share / 100)} al año) no cabe en la masa salarial que permite la junta.` };
  if (t.fee > c.transferBudget) return { ok: false, message: `El pago por la cesión (${fmtMoney(t.fee)}) supera tu presupuesto de fichajes (${fmtMoney(c.transferBudget)}).` };
  const home = p.teamId ?? p.abroad!.clubId, club = clubInfo(w, home).name;
  const talks = ((w.loanTalks ??= {})[p.id] ??= { tries: 0 });
  if (talks.until && talks.until <= w.date) { delete talks.until; talks.tries = 0; }
  // El jugador: quiere más de lo que tiene
  const need = wantsRole(w, p), counter: LoanTerms = { ...t };
  const reasons: string[] = [];
  if (ROLE_INFO[t.role].minutes < ROLE_INFO[need].minutes) { reasons.push(`${p.name} solo saldría para jugar más: pide ser ${ROLE_INFO[need].label.toLowerCase()} (unos ${ROLE_INFO[need].minutes} minutos)`); counter.role = need; }
  const s = lenderSums(w, p, counter);
  if (s.offer < s.want * 0.98) {
    const bad = counter.buy === 'opcion' && counter.price < s.value * 1.05 ? 'opcion' : counter.buy === 'obligacion' && counter.price < s.value * 0.85 ? 'obligacion' : null;
    if (bad) { counter.price = roundMoney(s.value * (bad === 'opcion' ? 1.2 : 1)); }
    const again = lenderSums(w, p, counter);
    let left = Math.max(0, again.want - again.offer);
    if (left > 0 && counter.share < 100 && again.cost > 0) { const up = Math.min(100 - counter.share, Math.ceil(left / again.cost * 20) * 5); counter.share += up; left -= again.cost * up / 100; }
    if (left > 0) counter.fee = roundMoney(counter.fee + left * 1.02);
    reasons.push(`${club} ${bad ? `ve bajo el precio de compra y ` : ''}pide ${[counter.share !== t.share ? `que pagues el ${counter.share} % de su sueldo` : '', counter.fee !== t.fee ? `${fmtMoney(counter.fee)} por la cesión` : '', bad ? `${fmtMoney(counter.price)} por la compra` : ''].filter(Boolean).join(' y ') || 'algo más'}`);
  }
  if (reasons.length) {
    talks.tries++;
    if (talks.tries >= MAX_TRIES) {
      talks.until = addDays(w.date, 30);
      return { ok: false, message: `${reasons.join('. ')}. ${club} se cansa y deja de hablar durante un mes.` };
    }
    return { ok: true, message: `${reasons.join('. ')}.`, counter };
  }
  delete w.loanTalks![p.id];
  bringIn(w, p, t);
  return { ok: true, agreed: true, message: `Trato hecho: ${p.name} llega cedido hasta final de temporada. ${loanText(p.loan!.deal, 'destino')}` };
}

function bringIn(w: World, p: PlayerRecord, t: LoanTerms): void {
  const user = w.userClubId!, c = w.clubs[user], from = p.teamId ?? p.abroad!.clubId, seller = w.clubs[from];
  inscriptions(w, user);
  if (t.fee) { addFinance(w, user, `Traspaso: cesión de ${p.name}`, -t.fee); c.transferBudget = Math.max(0, c.transferBudget - t.fee); }
  if (seller) {
    inscriptions(w, from);
    if (t.fee) addFinance(w, from, `Venta de la cesión de ${p.name}`, t.fee);
    seller.starters = seller.starters.filter(id => id !== p.id);
    if (seller.starters.length < 5) seller.starters = autoStarters(w, from);
  }
  logMove(w, p, { kind: 'cesion', from, to: user, fee: t.fee, salary: p.contract?.salary });
  setLoan(p, { from, until: w.season, deal: dealOf(w, t) });
  setAbroad(p, undefined);
  setTeam(p, user);
  p.morale = 75;
  settle(w, p);
  p.squadRole = t.role; p.recentMin = [];
  inscriptions(w, user);
  addNews(w, 'transfer', `Cesión: ${p.name}`, `Llega cedido por ${clubInfo(w, from).name} hasta final de temporada. ${loanText(p.loan!.deal, 'destino')}`, { links: [{ label: p.name, to: 'jugador/' + p.id }] });
}
/** Cesión con las condiciones que pide su club */
export function loanIn(w: World, playerId: string): LoanAnswer {
  const p = w.players[playerId];
  return p && (p.teamId || p.abroad) ? askLoan(w, playerId, loanDemand(w, p)) : { ok: false, message: 'Jugador no encontrado.' };
}

// ---------- Ceder a uno tuyo ----------
export interface LoanTarget {
  id: string; name: string; league: string; accepts: boolean; minutes: number;
  role: ContractRole; roleLabel: string; maxShare: number; maxFee: number; canBuy: boolean; why?: string;
}
const ownFirst = (w: World, p: PlayerRecord) => !p.youth && p.teamId === w.userClubId;

/** Lo que impide ceder a un jugador tuyo (null: se puede) */
export function lendIssue(w: World, p: PlayerRecord): string | null {
  if (p.teamId !== w.userClubId) return 'No juega en tu club.';
  if (p.loan) return 'Está cedido por otro club.';
  if (p.contract?.until) return 'Tiene un contrato temporal.';
  if (w.phase === 'playoffs' || w.phase === 'offseason') return 'No se puede ceder hasta la próxima temporada.';
  if ((w.futures ?? []).some(f => f.playerId === p.id)) return 'Ya ha firmado por otro club para la próxima temporada.';
  if (ownFirst(w, p) && roster(w, p.teamId!).length <= ROSTER_MIN) return `Te quedarías con menos de ${ROSTER_MIN} jugadores.`;
  if (p.injury && p.injury.daysLeft > 30) return 'Está lesionado.';
  if (ownFirst(w, p) && p.age > 21 && minutesNow(w, p) >= 20 && !p.wantsOut) return 'No quiere irse cedido: contigo ya juega bastante.';
  return null;
}

/** Clubes a los que les serviría, con el papel que le darían y hasta dónde llegan con su sueldo */
export function loanTargets(w: World, p: PlayerRecord): LoanTarget[] {
  const salary = p.contract?.salary ?? 0, value = transferValue(p, w);
  return Object.values(w.clubs).filter(c => c.id !== w.userClubId).map(c => {
    const list = byLevel(roster(w, c.id)), twelfth = list[Math.min(11, list.length - 1)], eighth = list[Math.min(7, list.length - 1)];
    const role = roleIn(w, p, c.id), gain = overall(p) - (eighth ? overall(eighth) : 0);
    const room = c.salaryBudget * 1.03 - payroll(w, c.id);
    const affordable = salary <= 60_000 ? 100 : clamp(Math.floor((room / salary) * 10) * 10, 0, 100);
    const maxShare = Math.min(affordable, gain >= 2 || salary <= 60_000 ? 100 : gain >= -1 ? 70 : 40);
    const proud = p.age > 23 ? refusesDivision(w, p, c.id) : null;
    const why = list.length >= Math.min(16, rosterMax(w, c.id)) ? 'No tienen sitio en la plantilla.' : !canSign(w, c.id, p) ? 'Ya no pueden inscribir a nadie.'
      : licenseOf(p) === 'EXT' && nonEuCount(w, c.id) >= maxNonEu(w, c.id) ? 'Tienen llenas las plazas de extracomunitario.'
      : twelfth && overall(p) < overall(twelfth) - 4 ? 'No le ven sitio en su rotación.' : proud ?? undefined;
    return {
      id: c.id, name: c.name, league: defOf(c).name, accepts: !why, minutes: ROLE_INFO[role].minutes, role, roleLabel: ROLE_INFO[role].label, maxShare,
      maxFee: gain >= 3 ? roundMoney(Math.min(value * 0.05, c.transferBudget * 0.25)) : 0, canBuy: gain >= 1 && c.transferBudget > 0, ...(why ? { why } : {}),
    };
  }).sort((a, b) => Number(b.accepts) - Number(a.accepts) || b.minutes - a.minutes || b.maxShare - a.maxShare || a.name.localeCompare(b.name));
}
/** Con lo que abre la conversación el club que lo quiere */
export const lendOpening = (w: World, p: PlayerRecord, t: LoanTarget): LoanTerms => ({ share: t.maxShare, fee: 0, role: t.role, buy: 'no', price: roundMoney(transferValue(p, w) * 1.1), recall: false });

/** Propones ceder a uno tuyo con unas condiciones: contestan el club y el jugador */
export function offerLoan(w: World, playerId: string, clubId: string, input?: Partial<LoanTerms>): LoanAnswer {
  const p = w.players[playerId], user = w.userClubId, dest = w.clubs[clubId];
  if (!p || !user) return { ok: false, message: 'Jugador no encontrado.' };
  const issue = lendIssue(w, p);
  if (issue) return { ok: false, message: issue };
  if (!dest || clubId === user) return { ok: false, message: 'Club no encontrado.' };
  const seat = loanTargets(w, p).find(x => x.id === clubId)!;
  if (!seat.accepts) return { ok: false, message: `${dest.name}: ${seat.why ?? 'no le ven sitio.'}` };
  const t = cleanLoan(input, lendOpening(w, p, seat)), counter = { ...t }, reasons: string[] = [], value = transferValue(p, w);
  // El jugador de primer equipo quiere ir a jugar más de lo que juega contigo
  if (ownFirst(w, p) && p.age > 21 && minutesNow(w, p) >= ROLE_INFO[seat.role].minutes + 3 && !p.wantsOut) return { ok: false, message: `${p.name} no quiere ir: contigo juega más de lo que jugaría en ${dest.name}.` };
  if (level(t.role) > level(seat.role)) { reasons.push(`no pueden asegurarle más de ${ROLE_INFO[seat.role].minutes} minutos`); counter.role = seat.role; }
  // Poder recuperarlo a mitad de curso les hace asumir menos sueldo
  const share = t.recall && (p.contract?.salary ?? 0) > 60_000 ? Math.max(0, seat.maxShare - 20) : seat.maxShare;
  if (t.share > share) { reasons.push(`pagarían como mucho el ${share} % de su sueldo${t.recall && share < seat.maxShare ? ' si lo puedes recuperar' : ''}`); counter.share = share; }
  if (t.fee > seat.maxFee) { reasons.push(seat.maxFee ? `por la cesión llegan a ${fmtMoney(seat.maxFee)}` : 'no pagan nada por la cesión'); counter.fee = seat.maxFee; }
  if (t.buy === 'obligacion' && (!seat.canBuy || t.price > value * 1.05 || t.price > dest.transferBudget)) {
    reasons.push(seat.canBuy && value <= dest.transferBudget ? `solo se obligan a comprarlo por ${fmtMoney(value)}` : 'no se quieren obligar a comprarlo');
    if (seat.canBuy && value <= dest.transferBudget) counter.price = roundMoney(value); else counter.buy = 'opcion';
  }
  if (reasons.length) return { ok: true, message: `${dest.name} contesta: ${reasons.join('; ')}.`, counter };
  sendOut(w, p, clubId, t);
  return { ok: true, agreed: true, message: `Trato hecho: ${p.name} se va cedido a ${dest.name} hasta final de temporada. ${loanText(p.loan!.deal, 'dueño')}` };
}
function sendOut(w: World, p: PlayerRecord, clubId: string, t: LoanTerms): void {
  const from = w.userClubId!, c = w.clubs[from], dest = w.clubs[clubId];
  c.starters = c.starters.filter(id => id !== p.id);
  if (c.starters.length < 5) c.starters = autoStarters(w, from);
  if (t.fee) { addFinance(w, from, `Venta de la cesión de ${p.name}`, t.fee); addFinance(w, clubId, `Traspaso: cesión de ${p.name}`, -t.fee); c.transferBudget += roundMoney(t.fee * 0.5); dest.transferBudget = Math.max(0, dest.transferBudget - t.fee); }
  logMove(w, p, { kind: 'cesion', from, to: clubId, fee: t.fee || undefined });
  delete p.linked; delete p.withFilial; delete p.filialRole;
  if (c.squad) c.squad = c.squad.filter(id => id !== p.id);
  setLoan(p, { from, until: w.season, deal: dealOf(w, t) });
  setYouth(p, false);
  setTeam(p, clubId);
  settle(w, p);
  p.squadRole = t.role; p.recentMin = [];
  (w.knowledge ??= {})[p.id] = 100;
}
/** Cesión con lo que ofrece el club de destino */
export function loanOut(w: World, playerId: string, clubId: string): string {
  const r = offerLoan(w, playerId, clubId);
  if (!r.agreed) throw new Error(r.message);
  return r.message;
}

// ---------- Vuelta antes de tiempo ----------
/** Lo que impide recuperarlo ya (null: puedes) */
export function recallIssue(w: World, p: PlayerRecord): string | null {
  const d = p.loan?.deal, user = w.userClubId!;
  if (p.loan?.from !== user) return 'No es tuyo.';
  if (w.phase === 'playoffs' || w.phase === 'offseason') return 'La temporada está acabando: volverá en verano.';
  if (!d?.recall && (d?.broken ?? 0) < 2) return d ? 'No pactaste poder recuperarlo. Solo podrías si incumplen los minutos dos meses.' : 'Vuelve en verano.';
  if (!canSign(w, user, p)) return 'Se ha cerrado el plazo para inscribirlo.';
  if (p.age > 21 && roster(w, user).length >= rosterMax(w, user)) return 'Tu plantilla está llena.';
  if (!canInscribe(w, user, p.id)) return `Has llegado al máximo de ${MAX_INSCRIPTIONS} jugadores inscritos esta temporada.`;
  return null;
}
function goHome(w: World, p: PlayerRecord): void {
  const at = p.teamId!, home = p.loan!.from, c = w.clubs[at];
  if (c) { c.starters = c.starters.filter(id => id !== p.id); if (c.squad) c.squad = c.squad.filter(id => id !== p.id); }
  logMove(w, p, { kind: 'cesion', from: at, to: home });
  setLoan(p, undefined);
  if (w.clubs[home]) { setTeam(p, home); setYouth(p, home === w.userClubId && p.age <= 21); }
  else { setTeam(p, null); setAbroad(p, { clubId: home }); }
  settle(w, p);
  if (c && c.starters.length < 5) c.starters = autoStarters(w, at);
}
export function recallLoan(w: World, playerId: string): { ok: boolean; message: string } {
  const p = w.players[playerId];
  if (!p) return { ok: false, message: 'Jugador no encontrado.' };
  const why = recallIssue(w, p);
  if (why) return { ok: false, message: why };
  const at = clubInfo(w, p.teamId!).name;
  goHome(w, p);
  addNews(w, 'transfer', `Vuelve ${p.name}`, `Recuperas a ${p.name} antes de tiempo: deja ${at} y se incorpora ${p.youth ? 'al filial' : 'al primer equipo'}.`, { important: false, links: [{ label: p.name, to: 'jugador/' + p.id }] });
  return { ok: true, message: `${p.name} vuelve de ${at} y ya entrena contigo.` };
}

// ---------- Seguimiento ----------
const played = (p: PlayerRecord) => (p.recentMin?.length ?? 0) >= 3 && !(p.injury && p.injury.daysLeft > 7);
const monthsIn = (w: World, d: LoanDeal) => (Date.parse(w.date) - Date.parse(d.since)) / (30 * 864e5);
const n1 = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');

export function loansDaily(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  if (w.phase === 'regular' && w.date.endsWith('-01')) { monthlyOut(w); monthlyIn(w); }
  if (new Date(w.date + 'T12:00:00Z').getUTCDay() === 4) loanRequests(w);
}

/** El día 1, cómo les va a tus cedidos y si les dan los minutos pactados */
function monthlyOut(w: World): void {
  const user = w.userClubId!, rng = makeRng(w), list = lentBy(w, user).filter(p => p.teamId && w.clubs[p.teamId]), lines: string[] = [];
  for (const p of list) {
    const d = p.loan!.deal, at = clubInfo(w, p.teamId!), m = recentMpg(p);
    lines.push(p.stats.gp && p.recentMin?.length ? `${p.name} (${at.short}): ${n1(m)} minutos en los últimos partidos, ${n1(p.stats.pts / p.stats.gp)} puntos y ${n1(p.stats.pir / p.stats.gp)} de valoración` : `${p.name} (${at.short}): aún no ha jugado`);
    if (!d) continue;
    // Algún club se olvida de lo prometido cuando le van llegando otros jugadores
    if (p.squadRole === d.role && level(d.role) > 1 && rng.chance(0.09)) p.squadRole = d.role === 'proyecto' ? 'suplente' : d.role === 'rotacion' ? 'suplente' : 'rotacion';
    const promised = ROLE_INFO[d.role].minutes;
    if (!played(p) || monthsIn(w, d) < 0.9 || m >= promised - 4) continue;
    d.broken = (d.broken ?? 0) + 1;
    p.morale = Math.max(0, p.morale - 6);
    addNews(w, 'transfer', `${p.name} no juega lo que te prometieron`, `${at.name} se comprometió a darle unos ${promised} minutos y está en ${n1(m)}. ${d.recall ? 'Lo puedes recuperar cuando quieras.' : d.broken >= 2 ? 'Es el segundo mes que incumplen: ya tienes derecho a recuperarlo.' : 'No pactaste poder recuperarlo, pero si pasa otro mes podrás exigirlo.'}`,
      { important: true, from: 'Dirección deportiva', links: [{ label: p.name, to: 'jugador/' + p.id }], decision: { type: 'loan', payload: { playerId: p.id }, expires: addDays(w.date, 12), options: [
        { key: 'claim', label: `Exigir a ${at.name} que cumpla`, hint: 'Suelen rectificar, aunque no siempre.' },
        ...(!recallIssue(w, p) ? [{ key: 'recall', label: 'Recuperarlo ya', hint: 'Deja ese club y vuelve contigo.' }] : []),
        { key: 'wait', label: 'Esperar', hint: 'Sigue como está.' },
      ] } });
  }
  if (lines.length) addNews(w, 'transfer', lines.length === 1 ? `Así va ${list[0].name} en su cesión` : 'Así van tus cedidos', lines.join('. ') + '.', { important: false, from: 'Dirección deportiva', links: [...list.slice(0, 3).map(p => ({ label: p.name, to: 'jugador/' + p.id })), { label: 'Ver tus cesiones', to: 'mercado?tab=deals' }] });
}
export function answerLoan(w: World, p: PlayerRecord, option: string): { ok: boolean; message: string } {
  if (option === 'recall') return recallLoan(w, p.id);
  if (option === 'wait' || !p.loan?.deal) return { ok: true, message: 'Esperas a ver cómo evoluciona.' };
  const at = clubInfo(w, p.teamId!).name;
  if (makeRng(w).chance(0.68)) { p.squadRole = p.loan.deal.role; p.morale = Math.min(100, p.morale + 6); return { ok: true, message: `${at} se disculpa: ${p.name} volverá a tener los minutos pactados.` }; }
  return { ok: true, message: `${at} dice que el entrenador decide y que se lo tiene que ganar. Si sigue así otro mes, podrás recuperarlo.` };
}

/** Y si tú cumples con los que te han cedido */
function monthlyIn(w: World): void {
  const user = w.userClubId!;
  for (const p of roster(w, user)) {
    const d = p.loan?.deal;
    if (!d || !played(p) || monthsIn(w, d) < 0.9) continue;
    const promised = ROLE_INFO[d.role].minutes, m = recentMpg(p), owner = clubInfo(w, p.loan!.from);
    if (m >= promised - 4) { if (d.broken) d.broken = Math.max(0, d.broken - 1); continue; }
    d.broken = (d.broken ?? 0) + 1;
    p.morale = Math.max(0, p.morale - 8); p.rapport = Math.max(0, p.rapport - 5);
    hurtRelation(w, p.loan!.from, 8);
    remember(w, p, 'rol', -4, `${p.name} vino cedido para jugar y no tiene los minutos pactados.`);
    const links = [{ label: p.name, to: 'jugador/' + p.id }, { label: 'Ir a la táctica', to: 'tactica' }], base = `Lo cedió para que jugara unos ${promised} minutos y contigo está en ${n1(m)}.`;
    if (d.broken < 2) addNews(w, 'transfer', `${owner.name} se queja por ${p.name}`, `${base} ${d.recall ? 'Si el mes que viene sigue igual, se lo lleva.' : 'Si el mes que viene sigue igual, tendrás que compensarle.'}`, { important: true, from: owner.name, links });
    else if (d.recall) {
      goHome(w, p);
      addNews(w, 'transfer', `${owner.name} se lleva a ${p.name}`, `${base} Es el segundo mes y han usado su derecho a recuperarlo.`, { important: true, from: owner.name, links: [{ label: 'Buscar recambio', to: `mercado?pos=${p.position}` }] });
    } else {
      const fine = roundMoney(Math.max(5_000, (p.contract?.salary ?? 0) * 0.06));
      addFinance(w, user, `Compensación a ${owner.name} por ${p.name}`, -fine);
      moodEvent(w, p, 'promesa-rota', 'No juegas lo que te prometieron', -8, addDays(w.date, 30));
      addNews(w, 'transfer', `Pagas a ${owner.name} por los minutos de ${p.name}`, `${base} Según lo pactado, este mes le compensas con ${fmtMoney(fine)}.`, { important: true, from: owner.name, links });
    }
  }
}

/** Un club pide cedido a uno de los tuyos que apenas juega */
function loanRequests(w: World): void {
  const user = w.userClubId!, rng = makeRng(w);
  if (w.phase !== 'preseason' && w.phase !== 'regular') return;
  if (w.news.some(n => n.decision?.type === 'loanask' && !n.decision.resolved)) return;
  if (!rng.chance(w.phase === 'preseason' || w.date.slice(5, 7) === '01' ? 0.3 : 0.12)) return;
  const list = [...roster(w, user), ...youthSquad(w, user).filter(p => p.age >= 18)].filter(p => p.age <= 25 && !lendIssue(w, p) && !p.linked && !(p.injury && p.injury.daysLeft > 10)
    && (p.youth || (w.phase === 'preseason' ? roleIn(w, p, user) === 'suplente' || roleIn(w, p, user) === 'proyecto' : p.stats.gp >= 3 && recentMpg(p) < 9)));
  const p = byLevel(list).slice(0, 5)[rng.int(0, 4)];
  if (!p) return;
  const t = loanTargets(w, p).filter(x => x.accepts && level(x.role) >= 1.5 && x.maxShare >= 40)[rng.int(0, 2)];
  if (!t) return;
  const share = Math.max(30, t.maxShare - (t.maxShare > 60 ? 10 * rng.int(0, 2) : 0));
  addNews(w, 'transfer', `${t.name} pide cedido a ${p.name}`, `Le ofrecen ser ${t.roleLabel.toLowerCase()} (unos ${t.minutes} minutos) hasta final de temporada y pagar el ${share} % de su sueldo. ${p.age <= 21 ? 'Jugar le haría crecer.' : 'Contigo apenas tiene sitio.'}`,
    { important: true, from: t.name, links: [{ label: p.name, to: 'jugador/' + p.id }], decision: { type: 'loanask', payload: { playerId: p.id, clubId: t.id, share: String(share), role: t.role }, expires: addDays(w.date, 8), options: [
      { key: 'accept', label: 'Cederlo así', hint: 'Sin opción de compra y sin poder recuperarlo antes.' },
      { key: 'negotiate', label: 'Negociar las condiciones', hint: 'Sueldo, minutos, compra o poder recuperarlo.', link: `jugador/${p.id}?ceder=${t.id}` },
      { key: 'reject', label: 'Se queda contigo' },
    ] } });
}
export function answerLoanAsk(w: World, payload: Record<string, string>, option: string): { ok: boolean; message: string } {
  const p = w.players[payload.playerId];
  if (option !== 'accept') return { ok: true, message: `${p?.name ?? 'El jugador'} se queda contigo.` };
  if (!p) return { ok: false, message: 'Ese jugador ya no está en el club.' };
  const r = offerLoan(w, p.id, payload.clubId, { share: Number(payload.share), role: payload.role as ContractRole, fee: 0, buy: 'no', recall: false });
  return { ok: !!r.agreed, message: r.message };
}

// ---------- Final de temporada: compras ----------
/** Al acabar la temporada: tú decides tus opciones de compra; las obligaciones y las de los demás se resuelven solas */
export function loanPurchases(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  // Una cesión que salió bien es lo que más anima a un agente a ofrecerte otro joven
  for (const p of [...roster(w, user).filter(q => q.loan?.deal), ...lentBy(w, user).filter(q => q.loan!.deal)]) {
    const here = p.teamId === user, d = p.loan!.deal!, m = p.stats.gp ? p.stats.min / p.stats.gp : 0;
    if (p.stats.gp >= 8 && !d.broken && m >= ROLE_INFO[d.role].minutes - 4) remember(w, p, 'cesion', 6, here ? `${p.name} jugó lo pactado mientras estuvo cedido contigo.` : `Le buscaste a ${p.name} una cesión en la que jugó.`);
  }
  for (const p of roster(w, user).filter(q => q.loan?.deal?.buy && !(w.futures ?? []).some(f => f.playerId === q.id))) {
    const b = p.loan!.deal!.buy!, owner = clubInfo(w, p.loan!.from).name;
    if (b.kind === 'obligacion') { buyLoaned(w, p, user); addNews(w, 'transfer', `${p.name} ya es tuyo`, `Se cumple la obligación de compra: pagas ${fmtMoney(b.price)} a ${owner}.`, { important: true, links: [{ label: p.name, to: 'jugador/' + p.id }] }); continue; }
    addNews(w, 'transfer', `Opción de compra: ${p.name}`, `Termina su cesión. Puedes quedártelo por ${fmtMoney(b.price)}: cobraría ${fmtMoney(p.contract?.salary ?? 0)} al año durante dos temporadas. Si no contestas antes de empezar la próxima, vuelve a ${owner}.`,
      { important: true, links: [{ label: p.name, to: 'jugador/' + p.id }], decision: { type: 'loanbuy', payload: { playerId: p.id }, expires: `${w.season + 1}-08-19`, options: [
        { key: 'buy', label: `Comprarlo por ${fmtMoney(b.price)}`, hint: 'Sale de tu presupuesto de fichajes.' },
        { key: 'back', label: 'Que vuelva a su club' },
      ] } });
  }
  for (const p of lentBy(w, user).filter(q => q.loan!.deal?.buy && q.teamId && w.clubs[q.teamId])) {
    const b = p.loan!.deal!.buy!, c = w.clubs[p.teamId!], mates = byLevel(roster(w, c.id)), rank = mates.indexOf(p);
    const wants = b.kind === 'obligacion' || (rank < 8 && b.price <= transferValue(p, w) * 1.3 && b.price <= Math.max(c.transferBudget, c.balance * 0.4));
    if (!wants) { addNews(w, 'transfer', `${c.name} no compra a ${p.name}`, `No ejerce su opción de ${fmtMoney(b.price)}. Vuelve contigo la próxima temporada.`, { important: false, links: [{ label: p.name, to: 'jugador/' + p.id }] }); continue; }
    buyLoaned(w, p, c.id);
    addNews(w, 'transfer', `${c.name} compra a ${p.name}`, `${b.kind === 'obligacion' ? 'Se cumple la obligación de compra' : 'Ejerce su opción de compra'}: cobras ${fmtMoney(b.price)} y la junta deja la mitad para fichajes.`, { important: true, links: [{ label: p.name, to: 'jugador/' + p.id }] });
  }
}
function buyLoaned(w: World, p: PlayerRecord, buyerId: string): void {
  const l = p.loan!, price = l.deal!.buy!.price, buyer = w.clubs[buyerId], seller = w.clubs[l.from];
  addFinance(w, buyerId, `Traspaso de ${p.name} (compra tras la cesión)`, -price);
  buyer.transferBudget = Math.max(0, buyer.transferBudget - price);
  if (seller) { addFinance(w, l.from, `Venta de ${p.name} a ${buyer.short}`, price); seller.transferBudget += roundMoney(price * 0.5); }
  logMove(w, p, { kind: 'traspaso', from: l.from, to: buyerId, fee: price, salary: p.contract?.salary, years: 2 });
  setLoan(p, undefined);
  // En verano se descuenta la temporada que acaba
  p.contract = { ...p.contract!, years: Math.max(3, p.contract?.years ?? 1), signedOn: w.date };
  delete p.contract.option; delete p.contract.optionExercised;
}
export function answerLoanBuy(w: World, p: PlayerRecord, option: string): { ok: boolean; message: string } {
  const b = p.loan?.deal?.buy, c = w.clubs[w.userClubId!];
  if (!b) return { ok: false, message: 'Esa cesión ya ha terminado.' };
  if (option !== 'buy') return { ok: true, message: `${p.name} volverá a su club. ${has(p, 'leal') ? 'Le habría gustado quedarse.' : ''}`.trim() };
  const blocked = signingsBlocked(w, c.id);
  if (blocked) return { ok: false, message: blocked };
  if (b.price > c.transferBudget) return { ok: false, message: `No te llega el presupuesto de fichajes (${fmtMoney(c.transferBudget)}).` };
  buyLoaned(w, p, c.id);
  return { ok: true, message: `${p.name} se queda en el club: firma por dos temporadas.` };
}
