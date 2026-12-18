// Mercado: agentes libres, ofertas, despidos e IA de fichajes.
import { abroadRoster } from './abroad.js';
import { shortlistMoved } from './contracts.js';
import { clubInfo } from './competitions.js';
import { overall } from '../engine/engine.js';
import type { Position } from '../engine/types.js';
import { MAX_NON_EU, ROSTER_MAX, ROSTER_MIN, type PlayerRecord, type World } from './model.js';
import { addFinance, addNews, autoStarters, fmtMoney, freeAgents, licenseOf, makeRng, marketSalary, nextId, nonEuCount, payroll, roster, roundMoney } from './world.js';

export interface OfferResult {
  ok: boolean;
  message: string;
}

/** Lo que pide un agente libre a un club concreto: más si el club tiene poco prestigio */
export function askingSalary(w: World, p: PlayerRecord, clubId: string): number {
  const club = w.clubs[clubId];
  const base = marketSalary(p);
  const prestigeFactor = 1.15 - club.prestige / 250;   // prestigio 90 → 0,79; prestigio 20 → 1,07
  const affinity = p.history.some(h => h.teamShort === club.short) ? 0.95 : 1; // afinidad: poco peso
  return roundMoney(base * prestigeFactor * affinity);
}

export function makeOffer(w: World, clubId: string, playerId: string, salary: number, years: number): OfferResult {
  const p = w.players[playerId];
  if (!p) return { ok: false, message: 'Jugador no encontrado.' };
  if (p.teamId) return { ok: false, message: `${p.name} tiene contrato con otro club. En esta versión solo se puede fichar a agentes libres.` };
  if (w.phase === 'playoffs') return { ok: false, message: 'El mercado está cerrado durante los playoffs.' };
  const size = roster(w, clubId).length;
  if (size >= ROSTER_MAX) return { ok: false, message: `La plantilla ya tiene ${ROSTER_MAX} jugadores. Da de baja a alguno antes.` };
  if (licenseOf(p) === 'EXT' && nonEuCount(w, clubId) >= MAX_NON_EU) {
    return { ok: false, message: `Ya tienes ${MAX_NON_EU} extracomunitarios, el máximo que permite la liga. Da de baja a uno antes de fichar a ${p.name}.` };
  }
  years = Math.max(1, Math.min(4, Math.round(years)));
  salary = roundMoney(salary);
  const club = w.clubs[clubId];
  if (payroll(w, clubId) + salary > club.salaryBudget) {
    return { ok: false, message: `No cabe en el presupuesto salarial (${fmtMoney(club.salaryBudget)}). Masa salarial actual: ${fmtMoney(payroll(w, clubId))}.` };
  }
  const ask = askingSalary(w, p, clubId);
  // Veteranos prefieren contratos cortos; jóvenes aceptan largos
  const yearsOk = p.age >= 32 ? years <= 2 : true;
  if (salary < ask * 0.95) {
    return { ok: false, message: `${p.name} rechaza la oferta. Su agente pide unos ${fmtMoney(ask)} por temporada.` };
  }
  if (!yearsOk) return { ok: false, message: `${p.name} no quiere comprometerse más de 2 temporadas a su edad.` };
  const bonus = signingBonus(salary);
  if (bonus > club.transferBudget) {
    return { ok: false, message: `La prima de fichaje (${fmtMoney(bonus)}) supera el presupuesto de fichajes que te deja la junta (${fmtMoney(club.transferBudget)}).` };
  }
  sign(w, clubId, p, salary, years);
  return { ok: true, message: `${p.name} firma por ${years} temporada${years > 1 ? 's' : ''} y ${fmtMoney(salary)} por temporada. Prima de fichaje: ${fmtMoney(bonus)}.` };
}

/** Prima de fichaje de un agente libre: sale del presupuesto de fichajes */
export const signingBonus = (salary: number) => roundMoney(salary * 0.15);

export function sign(w: World, clubId: string, p: PlayerRecord, salary: number, years: number, bonus = signingBonus(salary)) {
  const c = w.clubs[clubId];
  if (bonus > 0) addFinance(w, clubId, `Prima de fichaje de ${p.name}`, -bonus);
  c.transferBudget = Math.max(0, c.transferBudget - bonus);
  shortlistMoved(w, p, c.name);
  p.teamId = clubId;
  p.contract = { salary, years, clause: defaultClause(p, salary, years) };
  p.morale = 75;
  const club = w.clubs[clubId];
  if (clubId === w.userClubId) addNews(w, 'transfer', `Fichaje: ${p.name}`, `${p.name} se incorpora a ${club.name}.`);
  if (club.starters.length < 5) club.starters = autoStarters(w, clubId);
}

/** Despedir: se paga la mitad de lo que queda de contrato */
export function releasePlayer(w: World, clubId: string, playerId: string): OfferResult {
  const p = w.players[playerId];
  if (!p || p.teamId !== clubId) return { ok: false, message: 'El jugador no pertenece a tu plantilla.' };
  if (roster(w, clubId).length <= ROSTER_MIN) return { ok: false, message: `La plantilla no puede bajar de ${ROSTER_MIN} jugadores.` };
  const cost = roundMoney((p.contract?.salary ?? 0) * (p.contract?.years ?? 0) * 0.5);
  addFinance(w, clubId, `Indemnización a ${p.name}`, -cost);
  p.teamId = null;
  p.contract = null;
  if (clubId === w.userClubId) (w.knowledge ??= {})[p.id] = 100;
  const club = w.clubs[clubId];
  club.starters = club.starters.filter(id => id !== playerId);
  if (club.starters.length < 5) club.starters = autoStarters(w, clubId);
  if (clubId === w.userClubId) addNews(w, 'transfer', `Baja: ${p.name}`, `Se ha pagado una indemnización de ${fmtMoney(cost)}.`);
  return { ok: true, message: `${p.name} deja el club. Indemnización: ${fmtMoney(cost)}.` };
}

/** IA: completa plantillas y cubre posiciones vacías con agentes libres asequibles */
export function aiMarket(w: World, intensity: 'light' | 'full'): void {
  const rng = makeRng(w);
  for (const club of Object.values(w.clubs)) {
    if (club.id === w.userClubId) continue;
    const target = intensity === 'full' ? 13 : 11;
    let size = roster(w, club.id).length;
    let guard = 0;
    while (size < target && guard++ < 10) {
      const players = roster(w, club.id);
      const count = (pos: Position) => players.filter(p => p.position === pos).length;
      const needPos = ([1, 2, 3, 4, 5] as Position[]).sort((a, b) => count(a) - count(b))[0];
      const room = club.salaryBudget - payroll(w, club.id);
      const extFull = nonEuCount(w, club.id) >= MAX_NON_EU;
      const options = freeAgents(w)
        .filter(p => !(extFull && licenseOf(p) === 'EXT'))
        .filter(p => Math.abs(p.position - needPos) <= (rng.chance(0.7) ? 0 : 1))
        .map(p => ({ p, ask: askingSalary(w, p, club.id) }))
        .filter(o => o.ask <= room)
        .sort((a, b) => overall(b.p) - overall(a.p));
      let pick = options[0];
      if (!pick && size < ROSTER_MIN) {
        // Por debajo del mínimo: el más barato disponible aunque se pase del presupuesto
        const cheap = freeAgents(w).filter(p => !(extFull && licenseOf(p) === 'EXT'))
          .map(p => ({ p, ask: askingSalary(w, p, club.id) })).sort((a, b) => a.ask - b.ask);
        pick = cheap.find(o => o.p.position === needPos) ?? cheap[0];
      }
      if (!pick) break;
      sign(w, club.id, pick.p, pick.ask, rng.int(1, 3));
      size++;
    }
    if (intensity === 'full') squadUpkeep(w, club.id);
    club.starters = autoStarters(w, club.id);
  }
}

/**
 * Verano (IA): usa la masa salarial para mejorar la rotación con agentes libres buenos y da de baja a los que sobran.
 * Sin esto, las plantillas se llenan de canteranos baratos y el dinero se queda en la caja.
 */
function squadUpkeep(w: World, clubId: string): void {
  const club = w.clubs[clubId];
  for (let k = 0; k < 3; k++) {
    const mine = roster(w, clubId).sort((a, b) => overall(b) - overall(a));
    const eighth = mine[Math.min(7, mine.length - 1)];
    const room = club.salaryBudget - payroll(w, clubId);
    const extFull = nonEuCount(w, clubId) >= MAX_NON_EU;
    const pick = freeAgents(w)
      .filter(p => overall(p) > overall(eighth) + 2 && !(extFull && licenseOf(p) === 'EXT'))
      .map(p => ({ p, ask: askingSalary(w, p, clubId) }))
      .filter(o => o.ask <= room)
      .sort((a, b) => overall(b.p) - overall(a.p))[0];
    if (!pick) break;
    sign(w, clubId, pick.p, pick.ask, 2);
  }
  // Como mucho 14: salen los peores que no sean promesas
  const list = roster(w, clubId).sort((a, b) => (overall(a) + (a.age <= 20 ? 6 : 0)) - (overall(b) + (b.age <= 20 ? 6 : 0)));
  while (list.length > 14) {
    const out = list.shift()!;
    out.teamId = null;
    out.contract = null;
    club.starters = club.starters.filter(id => id !== out.id);
  }
}

/** Repone la bolsa de agentes libres si queda corta */
export function refillFreeAgents(w: World, createFn: (pos: Position, level: number) => PlayerRecord): void {
  const rng = makeRng(w);
  const fa = freeAgents(w);
  // Si sobran, se retiran los peores (y más mayores) para que la bolsa no crezca sin límite
  if (fa.length > 110) {
    fa.sort((a, b) => (overall(a) - a.age * 0.5) - (overall(b) - b.age * 0.5))
      .slice(0, fa.length - 110)
      .forEach(p => { delete w.players[p.id]; });
  }
  for (let i = fa.length; i < 60; i++) {
    const p = createFn((1 + (i % 5)) as Position, rng.range(44, 58));
    w.players[p.id] = p;
  }
}


// ---------- Traspasos ----------
/** Valor de traspaso estimado: depende del sueldo de mercado, la edad y los años de contrato */
export function transferValue(p: PlayerRecord): number {
  const ageF = p.age <= 23 ? 2.2 : p.age <= 27 ? 1.8 : p.age <= 30 ? 1.3 : p.age <= 33 ? 0.8 : 0.4;
  const yearsF = 0.6 + 0.2 * Math.min(4, p.contract?.years ?? 1);
  return roundMoney(marketSalary(p) * ageF * yearsF);
}

export function defaultClause(p: PlayerRecord, salary: number, years: number): number {
  return roundMoney(Math.max(salary * (years + 1) * 1.5, marketSalary(p) * 3));
}

export const releaseClause = (p: PlayerRecord) => p.contract?.clause ?? defaultClause(p, p.contract?.salary ?? marketSalary(p), p.contract?.years ?? 1);

/** Lo que pide el club vendedor: más cuanto más importante es el jugador en su plantilla */
export function sellerAsk(w: World, p: PlayerRecord): number | null {
  if (p.abroad) {
    // Club extranjero: vende si le pagan bien; por sus mejores pide más
    const mates = abroadRoster(w, p.abroad.clubId).sort((a, b) => overall(b) - overall(a));
    const rank = mates.findIndex(x => x.id === p.id);
    return roundMoney(transferValue(p) * (rank < 3 ? 1.6 : rank < 7 ? 1.25 : 1));
  }
  if (!p.teamId) return null;
  const players = roster(w, p.teamId).sort((a, b) => overall(b) - overall(a));
  if (players.length <= ROSTER_MIN + 1) return null; // no vende si se queda corto
  const rank = players.findIndex(x => x.id === p.id);
  const imp = rank < 3 ? 1.8 : rank < 6 ? 1.4 : 1.1;
  return roundMoney(transferValue(p) * imp);
}

export function executeTransfer(w: World, buyerId: string, p: PlayerRecord, fee: number, salary: number, years: number): void {
  const buyer = w.clubs[buyerId];
  const fromAbroad = p.abroad ? clubInfo(w, p.abroad.clubId) : null;
  const sellerId = fromAbroad ? null : p.teamId!;
  const seller = sellerId ? w.clubs[sellerId] : null;
  const fromName = fromAbroad?.name ?? seller!.name;
  addFinance(w, buyerId, `Traspaso de ${p.name} desde ${fromAbroad ? fromAbroad.name : seller!.short}`, -fee);
  buyer.transferBudget = Math.max(0, buyer.transferBudget - fee);
  if (seller && sellerId) {
    addFinance(w, sellerId, `Venta de ${p.name} a ${buyer.short}`, fee);
    seller.transferBudget += roundMoney(fee * 0.5);
    seller.starters = seller.starters.filter(id => id !== p.id);
  }
  shortlistMoved(w, p, buyer.name);
  delete p.abroad;
  p.teamId = buyerId;
  p.contract = { salary, years, clause: defaultClause(p, salary, years) };
  p.morale = 75;
  if (seller && sellerId && seller.starters.length < 5) seller.starters = autoStarters(w, sellerId);
  if (buyer.starters.length < 5) buyer.starters = autoStarters(w, buyerId);
  if (buyerId === w.userClubId) addNews(w, 'transfer', `Fichaje: ${p.name}`, `${p.name} llega desde ${fromName}${fromAbroad ? ` (${fromAbroad.country ?? 'extranjero'})` : ''} por ${fmtMoney(fee)}.`);
  else if (fromAbroad && w.userClubId) addNews(w, 'transfer', `${buyer.name} ficha a ${p.name}`, `Llega desde ${fromAbroad.name} (${fromAbroad.country ?? 'extranjero'}).`, { important: false });
  if (sellerId === w.userClubId) addNews(w, 'transfer', `Venta: ${p.name}`, `${p.name} se marcha a ${buyer.name} por ${fmtMoney(fee)}. La junta deja la mitad para fichajes.`);
}

/** Oferta del usuario por un jugador con contrato en otro club */
export function makeTransferOffer(w: World, buyerId: string, playerId: string, fee: number, salary: number, years: number): OfferResult {
  const p = w.players[playerId];
  if (!p || (!p.teamId && !p.abroad)) return { ok: false, message: 'Ese jugador no tiene club: haz una oferta de agente libre.' };
  if (p.teamId === buyerId) return { ok: false, message: 'Ya es de tu plantilla.' };
  if (p.loan) return { ok: false, message: `${p.name} está cedido y no se puede traspasar ahora.` };
  if (p.youth) return { ok: false, message: `${p.name} es de la cantera de su club y no está en venta.` };
  if (w.phase === 'playoffs') return { ok: false, message: 'El mercado está cerrado durante los playoffs.' };
  const buyer = w.clubs[buyerId];
  if (roster(w, buyerId).length >= ROSTER_MAX) return { ok: false, message: `La plantilla ya tiene ${ROSTER_MAX} jugadores.` };
  if (licenseOf(p) === 'EXT' && nonEuCount(w, buyerId) >= MAX_NON_EU) return { ok: false, message: `Ya tienes ${MAX_NON_EU} extracomunitarios.` };
  fee = roundMoney(fee); salary = roundMoney(salary); years = Math.max(1, Math.min(4, Math.round(years)));
  if (fee > buyer.transferBudget) return { ok: false, message: `El traspaso supera tu presupuesto de fichajes (${fmtMoney(buyer.transferBudget)}).` };
  if (payroll(w, buyerId) + salary > buyer.salaryBudget) return { ok: false, message: `El sueldo no cabe en la masa salarial que permite la junta (${fmtMoney(buyer.salaryBudget)}).` };
  const clause = releaseClause(p);
  const ask = sellerAsk(w, p);
  const seller = p.abroad ? { name: clubInfo(w, p.abroad.clubId).name, prestige: Math.round((w.foreign?.clubs[p.abroad.clubId]?.level ?? 60) * 1.2) } : w.clubs[p.teamId!];
  if (fee < clause) {
    if (ask == null) return { ok: false, message: `${seller.name} no quiere vender: se quedaría sin jugadores. Solo queda pagar la cláusula (${fmtMoney(clause)}).` };
    if (fee < ask) return { ok: false, message: `${seller.name} rechaza la oferta. Pide unos ${fmtMoney(ask)} (cláusula: ${fmtMoney(clause)}).` };
  }
  const want = Math.max(askingSalary(w, p, buyerId), roundMoney((p.contract?.salary ?? 0) * (buyer.prestige >= seller.prestige ? 1 : 1.15)));
  if (salary < want * 0.95) return { ok: false, message: `${seller.name} acepta, pero ${p.name} pide unos ${fmtMoney(want)} por temporada para venir.` };
  if (p.age >= 32 && years > 2) return { ok: false, message: `${p.name} no quiere comprometerse más de 2 temporadas a su edad.` };
  executeTransfer(w, buyerId, p, fee, salary, years);
  return { ok: true, message: `${p.name} ficha por ${fmtMoney(fee)} de traspaso y ${fmtMoney(salary)} por temporada.` };
}

/** Ofertas de clubes de la IA por jugadores del usuario (alguna al mes) */
export function aiBids(w: World, months: number): void {
  const user = w.userClubId;
  if (!user || months <= 0 || w.phase === 'playoffs') return;
  w.offers = (w.offers ?? []).filter(o => o.expires >= w.date && w.players[o.playerId]?.teamId === user);
  const rng = makeRng(w);
  for (let m = 0; m < months; m++) {
    if (!rng.chance(0.3) || (w.offers ?? []).length >= 2) continue;
    const mine = roster(w, user).sort((a, b) => overall(b) - overall(a)).slice(1, 9);
    if (!mine.length) return;
    const p = rng.pick(mine);
    const value = transferValue(p);
    const buyers = Object.values(w.clubs).filter(c => c.id !== user && c.transferBudget >= value && roster(w, c.id).length < ROSTER_MAX
      && c.salaryBudget - payroll(w, c.id) >= (p.contract?.salary ?? 0));
    if (!buyers.length) continue;
    const buyer = rng.pick(buyers);
    const fee = roundMoney(Math.min(buyer.transferBudget, value * rng.range(1, 1.6)));
    const expires = new Date(Date.parse(w.date + 'T12:00:00Z') + 10 * 864e5).toISOString().slice(0, 10);
    const offerId = nextId(w, 'of');
    (w.offers ??= []).push({ id: offerId, playerId: p.id, clubId: buyer.id, fee, date: w.date, expires });
    addNews(w, 'transfer', `Oferta de ${buyer.name} por ${p.name}`,
      `${buyer.name} ofrece ${fmtMoney(fee)} por ${p.name} (valor estimado ${fmtMoney(value)}). Tienes hasta el ${expires.slice(8, 10)}/${expires.slice(5, 7)} para responder.`,
      { decision: {
        type: 'bid', payload: { offerId, playerId: p.id }, expires,
        options: [
          { key: 'accept', label: 'Aceptar la oferta', hint: `${p.name} se marcha y cobras ${fmtMoney(fee)}.` },
          { key: 'reject', label: 'Rechazarla', hint: 'Se queda; puede molestarle un poco.' },
          { key: 'player', label: 'Ver su ficha', link: 'jugador/' + p.id },
        ],
      } });
  }
}

export function answerBid(w: World, offerId: string, accept: boolean): OfferResult {
  const o = (w.offers ?? []).find(x => x.id === offerId);
  if (!o) return { ok: false, message: 'Esa oferta ya no existe.' };
  w.offers = w.offers!.filter(x => x !== o);
  const p = w.players[o.playerId];
  const buyer = w.clubs[o.clubId];
  if (!accept) {
    if (p) p.morale = Math.max(0, p.morale - 3);
    return { ok: true, message: `Rechazas la oferta de ${buyer?.name ?? 'ese club'}.` };
  }
  if (!p || p.teamId !== w.userClubId || !buyer) return { ok: false, message: 'La operación ya no es posible.' };
  if (roster(w, w.userClubId!).length <= ROSTER_MIN) return { ok: false, message: `Te quedarías con menos de ${ROSTER_MIN} jugadores.` };
  executeTransfer(w, buyer.id, p, o.fee, Math.max(p.contract?.salary ?? 0, marketSalary(p)), Math.max(2, p.contract?.years ?? 2));
  return { ok: true, message: `${p.name} se marcha a ${buyer.name} por ${fmtMoney(o.fee)}.` };
}

/** Verano: los clubes de la IA con dinero refuerzan su quinteto comprando a otros clubes de la IA */
export function aiTransfers(w: World): void {
  const clubs = Object.values(w.clubs).filter(c => c.id !== w.userClubId).sort((a, b) => b.transferBudget - a.transferBudget);
  for (const c of clubs) {
    for (let k = 0; k < 2; k++) {
      const mine = roster(w, c.id).sort((a, b) => overall(b) - overall(a));
      if (mine.length >= ROSTER_MAX) break;
      const bar = overall(mine[4] ?? mine[mine.length - 1]) + 2;
      const room = c.salaryBudget - payroll(w, c.id);
      const best = Object.values(w.players)
        .filter(p => (p.teamId || p.abroad) && p.teamId !== c.id && p.teamId !== w.userClubId && !p.loan && !p.youth && overall(p) > bar && p.age <= 31)
        .map(p => ({ p, ask: sellerAsk(w, p), salary: Math.max(marketSalary(p), p.contract?.salary ?? 0) }))
        .filter(o => o.ask != null && o.ask <= c.transferBudget * 0.9 && o.salary <= room)
        .filter(o => !(licenseOf(o.p) === 'EXT' && nonEuCount(w, c.id) >= MAX_NON_EU))
        .sort((a, b) => overall(b.p) - overall(a.p))[0];
      if (!best) break;
      executeTransfer(w, c.id, best.p, best.ask!, best.salary, 2 + (best.p.age <= 26 ? 1 : 0));
    }
  }
}
