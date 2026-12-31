// Mercado: agentes libres, ofertas, despidos e IA de fichajes.
import { fit, posNeeds, sellFactor } from './project.js';
import { rosterChanged, setAbroad, setTeam, setYouth } from './rosters.js';
import { signingsBlocked } from './finance.js';
import { abroadRoster } from './abroad.js';
import { shortlistMoved } from './contracts.js';
import { sellAbroad } from './transfers.js';
import { addDays } from './dates.js';
import { newYouth, promote } from './youth.js';
import { canInscribe, divisionBar, inscriptions, localsTight, logMove, MAX_INSCRIPTIONS, maxNonEu, refusesDivision, rosterMax, shortOfLocals, windowClosed } from './moves.js';
import { activeLeagues, defOf, stageOfClub } from './leagues.js';
import { clubInfo } from './competitions.js';
import { remember } from './agents.js';
import { overall } from '../engine/engine.js';
import type { Rng } from '../engine/rng.js';
import type { Position } from '../engine/types.js';
import { movedBeforeJoining } from './futures.js';
import { bidRejected, notForSale, priceFor } from './pressure.js';
import { ROSTER_MIN, type PlayerRecord, type World } from './model.js';
import { addFinance, addNews, autoStarters, fmtMoney, freeAgents, licenseOf, makeRng, marketSalary, nextId, nonEuCount, payroll, roster, roundMoney, leagueMedian, youthSquad } from './world.js';

export interface OfferResult {
  ok: boolean;
  message: string;
}

/**
 * Un agente libre que sigue sin equipo baja lo que pide: un 20 % en la pretemporada, según se acerca el primer partido, y luego
 * mes a mes hasta la mitad
 */
export function waitingDiscount(w: World, p: PlayerRecord): number {
  if (p.teamId || p.abroad || (w.phase !== 'regular' && w.phase !== 'preseason')) return 1;
  const days = (Date.parse(w.date) - Date.parse(`${w.season}-08-25`)) / 864e5;
  return Math.max(0.5, 1 - 0.2 * Math.max(0, Math.min(1, days / 30)) - 0.05 * Math.max(0, (days - 30) / 30));
}

/** Lo que pide un agente libre a un club concreto: más si el club tiene poco prestigio */
export function askingSalary(w: World, p: PlayerRecord, clubId: string): number {
  const club = w.clubs[clubId];
  const base = marketSalary(p, w);
  const prestigeFactor = 1.15 - club.prestige / 250;   // prestigio 90 → 0,79; prestigio 20 → 1,07
  const affinity = p.history.some(h => h.teamShort === club.short) ? 0.95 : 1; // afinidad: poco peso
  return roundMoney(Math.max(defOf(club).minSalary, base * prestigeFactor * affinity * waitingDiscount(w, p)));
}

export function makeOffer(w: World, clubId: string, playerId: string, salary: number, years: number): OfferResult {
  const p = w.players[playerId];
  if (!p) return { ok: false, message: 'Jugador no encontrado.' };
  if (p.teamId) return { ok: false, message: `${p.name} tiene contrato con otro club. En esta versión solo se puede fichar a agentes libres.` };
  const shut = windowClosed(w, clubId, p);
  if (shut) return { ok: false, message: shut };
  const blocked = signingsBlocked(w, clubId) ?? refusesDivision(w, p, clubId);
  if (blocked) return { ok: false, message: blocked };
  const size = roster(w, clubId).length, max = rosterMax(w, clubId), ext = maxNonEu(w, clubId);
  if (size >= max) return { ok: false, message: `La plantilla ya tiene ${max} jugadores. Da de baja a alguno antes.` };
  if (!canInscribe(w, clubId, playerId)) return { ok: false, message: fullList() };
  if (licenseOf(p) === 'EXT' && nonEuCount(w, clubId) >= ext) {
    return { ok: false, message: `Ya tienes ${ext} extracomunitarios, el máximo que permite la liga. Da de baja a uno antes de fichar a ${p.name}.` };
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

export function sign(w: World, clubId: string, p: PlayerRecord, salary: number, years: number, bonus = signingBonus(salary), until?: string) {
  const c = w.clubs[clubId];
  inscriptions(w, clubId);
  if (bonus > 0) addFinance(w, clubId, `Prima de fichaje de ${p.name}`, -bonus);
  c.transferBudget = Math.max(0, c.transferBudget - bonus);
  shortlistMoved(w, p, c.name);
  setTeam(p, clubId);
  p.contract = { salary, years, clause: defaultClause(p, salary, years, w), signedOn: w.date };
  p.morale = 75;
  settle(w, p);
  inscriptions(w, clubId);
  logMove(w, p, { kind: until ? 'temporal' : 'fichaje', from: null, to: clubId, salary, years, ...(until ? { until } : {}) });
  if (until) p.contract.until = until;
  const club = w.clubs[clubId];
  if (clubId === w.userClubId) addNews(w, 'transfer', `Fichaje: ${p.name}`, `${p.name} se incorpora a ${club.name}${until ? ` con un contrato temporal hasta el ${until.slice(8, 10)}/${until.slice(5, 7)}` : ''}.`);
  if (club.starters.length < 5) club.starters = autoStarters(w, clubId);
}

/** Al cambiar de club se olvidan la lista de transferibles, las quejas y el rol del anterior */
export function settle(w: World, p: PlayerRecord): void {
  delete p.listed; delete p.wantsOut; delete p.lowSince; delete p.squadRole; delete p.lastNotice; delete p.lastPraise;
  delete p.moodEvents; delete p.lastTalk; delete p.mentor; delete p.benched;
  p.joined = w.date;
  p.rapport = 60;
  // Si había firmado para la próxima temporada con otro, ese acuerdo deja de valer
  if (w.futures?.length) movedBeforeJoining(w, p);
}

const fullList = () => `Has llegado al máximo de ${MAX_INSCRIPTIONS} jugadores inscritos esta temporada: no puedes fichar a nadie más hasta el verano.`;

/** Lo que cuesta rescindir: la mitad de lo que queda de contrato (de un temporal, lo que falte) */
export function releaseCost(w: World, p: PlayerRecord): number {
  const c = p.contract;
  if (!c) return 0;
  if (c.until) return roundMoney(c.salary * Math.max(0, Date.parse(c.until) - Date.parse(w.date)) / (270 * 864e5));
  return roundMoney(c.salary * c.years * 0.5);
}

/** Despedir: se paga la mitad de lo que queda de contrato */
export function releasePlayer(w: World, clubId: string, playerId: string): OfferResult {
  const p = w.players[playerId];
  if (!p || p.teamId !== clubId) return { ok: false, message: 'El jugador no pertenece a tu plantilla.' };
  if (p.loan) return { ok: false, message: `${p.name} está cedido: vuelve a su club al acabar la temporada.` };
  if (p.youth) return { ok: false, message: `${p.name} es del filial: se le da de baja desde la cantera.` };
  if (roster(w, clubId).length <= ROSTER_MIN) return { ok: false, message: `La plantilla no puede bajar de ${ROSTER_MIN} jugadores.` };
  inscriptions(w, clubId);
  const cost = releaseCost(w, p);
  if (clubId === w.userClubId && !p.wantsOut && !p.contract?.until) remember(w, p, 'baja', -4, `Diste de baja a ${p.name} con contrato en vigor.`);
  addFinance(w, clubId, `Indemnización a ${p.name}`, -cost);
  logMove(w, p, { kind: 'baja', from: clubId, to: null });
  setTeam(p, null);
  p.contract = null;
  settle(w, p);
  if (clubId === w.userClubId) (w.knowledge ??= {})[p.id] = 100;
  const club = w.clubs[clubId];
  club.starters = club.starters.filter(id => id !== playerId);
  if (club.starters.length < 5) club.starters = autoStarters(w, clubId);
  if (clubId === w.userClubId) addNews(w, 'transfer', `Baja: ${p.name}`, `Se ha pagado una indemnización de ${fmtMoney(cost)}.`);
  return { ok: true, message: `${p.name} deja el club. Indemnización: ${fmtMoney(cost)}.` };
}

/** Lo que valora un club al fichar: el nivel, con algo menos de interés por los veteranos y algo más por los jóvenes */
const appeal = (w: World, clubId: string, p: PlayerRecord) => overall(p) - Math.max(0, p.age - 31) * 1.1 + (p.age <= 23 ? 1.5 : 0) + fit(w, w.clubs[clubId], p) * 0.6;

/**
 * Ficha agentes libres asequibles para los puestos más flojos hasta llegar a `target` jugadores. Devuelve los fichados.
 * Nadie gasta en uno solo lo que necesita para varios huecos. Con `spread` (el club del usuario) reparte aún más. Si no llegan al cupo de
 * formación (o de nacionales, fuera de España), se buscan antes.
 */
function fillSquad(w: World, clubId: string, target: number, rng: Rng, years: () => number, spread = false): PlayerRecord[] {
  const club = w.clubs[clubId], signed: PlayerRecord[] = [], bar = divisionBar(w, clubId);
  let guard = 0;
  while (roster(w, clubId).length < target && guard++ < 14) {
    const players = roster(w, clubId);
    const count = (pos: Position) => players.filter(p => p.position === pos).length;
    const needPos = ([1, 2, 3, 4, 5] as Position[]).sort((a, b) => count(a) - count(b))[0];
    const room = club.salaryBudget - payroll(w, clubId);
    const extFull = nonEuCount(w, clubId) >= maxNonEu(w, clubId);
    const options = freeAgents(w)
      .filter(p => overall(p) <= bar && !(extFull && licenseOf(p) === 'EXT') && canInscribe(w, clubId, p.id))
      .filter(p => Math.abs(p.position - needPos) <= (rng.chance(0.7) ? 0 : 1))
      .map(p => ({ p, ask: askingSalary(w, p, clubId) }))
      .filter(o => o.ask <= room * Math.min(1, (spread ? 1.6 : 2) / (target - players.length)))
      .sort((a, b) => appeal(w, clubId, b.p) - appeal(w, clubId, a.p));
    const formed = shortOfLocals(w, clubId) ? options.find(o => o.p.homegrown) : undefined;
    let pick = formed ?? options[0];
    // Sin dinero para nadie más y con la plantilla corta, los demás clubes completan con un canterano
    const kid = !pick && !spread && players.length < 12 ? youthSquad(w, clubId).filter(p => p.age >= 17).sort((a, b) => overall(b) - overall(a))[0] : undefined;
    if (kid) {
      setYouth(kid, false);
      kid.contract = { salary: Math.max(kid.contract?.salary ?? 0, Math.min(30_000, defOf(club).minSalary)), years: Math.max(1, kid.contract?.years ?? 1) };
      continue;
    }
    if (!pick && players.length < ROSTER_MIN) {
      // Por debajo del mínimo: el más barato disponible aunque se pase del presupuesto
      const cheap = freeAgents(w).filter(p => !(extFull && licenseOf(p) === 'EXT') && canInscribe(w, clubId, p.id))
        .map(p => ({ p, ask: askingSalary(w, p, clubId) })).sort((a, b) => a.ask - b.ask);
      pick = cheap.find(o => o.p.position === needPos) ?? cheap[0];
    }
    if (!pick) break;
    sign(w, clubId, pick.p, pick.ask, years());
    signed.push(pick.p);
  }
  return signed;
}

/** Jugadores que le faltan al club del usuario para poder seguir */
export const missingPlayers = (w: World): number => (w.userClubId ? Math.max(0, ROSTER_MIN - roster(w, w.userClubId).length) : 0);

/**
 * La dirección deportiva completa la plantilla del usuario con agentes libres por una temporada (hasta 12, o hasta 10 si la
 * caja está en negativo). Si ya no se puede inscribir a nadie más, sube a los mejores de la cantera. Así nunca se queda sin salida.
 */
export function completeSquad(w: World): { message: string; signed: { id: string; name: string }[] } {
  const id = w.userClubId;
  if (!id) throw new Error('Ahora mismo no diriges ningún club.');
  const before = roster(w, id).length;
  if (before >= 12) throw new Error('Tu plantilla ya tiene 12 jugadores o más.');
  const target = w.clubs[id].balance < 0 ? ROSTER_MIN : 12;
  const signed = before < target ? fillSquad(w, id, target, makeRng(w), () => 1, true) : [];
  const youth = Object.values(w.players).filter(p => p.teamId === id && p.youth).sort((a, b) => overall(b) - overall(a));
  while (roster(w, id).length < ROSTER_MIN && youth.length) { const p = youth.shift()!; promote(w, p.id); signed.push(p); }
  if (!signed.length) throw new Error('No hay agentes libres que se puedan inscribir ahora mismo.');
  const names = signed.map(p => p.name);
  return {
    message: `La dirección deportiva incorpora a ${names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0]}. Ya sois ${roster(w, id).length}.`,
    signed: signed.map(p => ({ id: p.id, name: p.name })),
  };
}

/** IA: completa plantillas y cubre posiciones vacías con agentes libres asequibles */
export function aiMarket(w: World, intensity: 'light' | 'full'): void {
  const rng = makeRng(w);
  for (const club of Object.values(w.clubs)) {
    if (club.id === w.userClubId || windowClosed(w, club.id)) continue;
    fillSquad(w, club.id, intensity === 'full' ? 13 : 12, rng, () => rng.int(1, 3));
    if (intensity === 'full') { squadUpkeep(w, club.id); meetQuota(w, club.id); }
    club.starters = autoStarters(w, club.id);
  }
}

/**
 * El cupo se cumple siempre: si faltan jugadores de formación (o nacionales, fuera de España), el último de la rotación que no cuenta deja su
 * sitio a un agente libre del país o a un canterano. La primera temporada se respetan las plantillas reales
 */
function meetQuota(w: World, clubId: string): void {
  const c = w.clubs[clubId];
  for (let k = 0; w.champions.length && k < 8 && shortOfLocals(w, clubId); k++) {
    const mine = roster(w, clubId).sort((a, b) => overall(a) - overall(b)), out = mine.length >= 13 ? mine.find(p => !p.homegrown && !p.loan && overall(p) <= overall(mine[4])) : undefined;
    const room = c.salaryBudget - payroll(w, clubId) + (out?.contract?.salary ?? 0);
    const pick = freeAgents(w).filter(p => p.homegrown).map(p => ({ p, ask: askingSalary(w, p, clubId) })).filter(o => o.ask <= room).sort((a, b) => overall(b.p) - overall(a.p))[0];
    const kid = youthSquad(w, clubId).filter(p => p.age >= 18).sort((a, b) => overall(b) - overall(a))[0] ?? (pick ? undefined : newYouth(w, clubId, true, makeRng(w), [18, 20]));
    if (out) letGo(w, clubId, out);
    if (pick && (!kid || overall(pick.p) >= overall(kid))) sign(w, clubId, pick.p, pick.ask, 2, 0);
    else if (kid) { setYouth(kid, false); kid.contract = { salary: Math.max(defOf(c).minSalary, 20_000), years: 2 }; }
  }
}

/**
 * Verano (IA): usa la masa salarial para mejorar la rotación con agentes libres buenos y da de baja a los que sobran.
 * Sin esto, las plantillas se llenan de canteranos baratos y el dinero se queda en la caja.
 */
function squadUpkeep(w: World, clubId: string): void {
  const club = w.clubs[clubId], top = divisionBar(w, clubId);
  for (let k = 0; k < 3; k++) {
    const mine = roster(w, clubId).sort((a, b) => overall(b) - overall(a));
    if (mine.length >= (w.champions.length ? rosterMax(w, clubId) : 15)) break;
    const eighth = mine[Math.min(7, mine.length - 1)];
    const room = club.salaryBudget - payroll(w, clubId);
    const extFull = nonEuCount(w, clubId) >= maxNonEu(w, clubId);
    const pick = freeAgents(w)
      .filter(p => overall(p) <= top && overall(p) > overall(eighth) + 2 && !(extFull && licenseOf(p) === 'EXT'))
      .map(p => ({ p, ask: askingSalary(w, p, clubId) }))
      .filter(o => o.ask <= room)
      .sort((a, b) => appeal(w, clubId, b.p) - appeal(w, clubId, a.p))[0];
    if (!pick) break;
    sign(w, clubId, pick.p, pick.ask, 2);
  }
  // La primera temporada se respetan las plantillas reales
  if (!w.champions.length) return;
  // Como mucho 14: salen los peores que no sean promesas
  const list = roster(w, clubId).sort((a, b) => (overall(a) + (a.age <= 20 ? 6 : 0)) - (overall(b) + (b.age <= 20 ? 6 : 0)));
  while (list.length > 14) {
    const keep = localsTight(w, clubId), i = Math.max(0, list.findIndex(p => !(keep && p.homegrown)));
    letGo(w, clubId, list.splice(i, 1)[0]);
  }
}

/**
 * Pone al día la bolsa de agentes libres: si sobran, lo dejan los mayores, y siempre quedan jugadores de equipo con un sueldo al
 * alcance de los clubes modestos (sin ellos, sus plantillas acaban llenas de canteranos).
 */
export function refillFreeAgents(w: World, createFn: (pos: Position, ovr: number) => PlayerRecord): void {
  const rng = makeRng(w);
  const fa = freeAgents(w), leagues = activeLeagues(w), most = 80 + leagues.length * 40;
  if (fa.length > most) {
    fa.sort((a, b) => (overall(a) - a.age * 1.5) - (overall(b) - b.age * 1.5))
      .splice(0, fa.length - most)
      .forEach(p => { delete w.players[p.id]; rosterChanged(); });
  }
  // En cada división, jugadores algo por debajo del típico de su liga (los de la primera también le sirven a la segunda)
  for (const id of leagues) {
    const bar = leagueMedian(w, id), want = leagues[0] === id ? 55 : 35;
    const modest = freeAgents(w).filter(p => overall(p) <= bar - 3 && overall(p) >= bar - 17).length;
    for (let i = modest; i < want; i++) {
      const p = createFn((1 + (i % 5)) as Position, bar + rng.range(-16, -3));
      w.players[p.id] = p; rosterChanged();
    }
  }
}


// ---------- Traspasos ----------
/** Valor de traspaso estimado: depende del sueldo de mercado, la edad y los años de contrato */
export function transferValue(p: PlayerRecord, w?: World): number {
  const ageF = p.age <= 23 ? 2.2 : p.age <= 27 ? 1.8 : p.age <= 30 ? 1.3 : p.age <= 33 ? 0.8 : 0.4;
  const yearsF = 0.6 + 0.2 * Math.min(4, p.contract?.years ?? 1);
  return roundMoney(marketSalary(p, w) * ageF * yearsF);
}

export function defaultClause(p: PlayerRecord, salary: number, years: number, w?: World): number {
  return roundMoney(Math.max(salary * (years + 1) * 1.5, marketSalary(p, w) * 3));
}

export const releaseClause = (p: PlayerRecord, w?: World) => p.contract?.clause ?? defaultClause(p, p.contract?.salary ?? marketSalary(p, w), p.contract?.years ?? 1, w);

/** Lo que pide el club vendedor: más cuanto más importante es el jugador en su plantilla */
export function sellerAsk(w: World, p: PlayerRecord): number | null {
  if (p.abroad) {
    // Club extranjero: vende si le pagan bien; por sus mejores pide más
    const mates = abroadRoster(w, p.abroad.clubId).sort((a, b) => overall(b) - overall(a));
    const rank = mates.findIndex(x => x.id === p.id);
    return roundMoney(transferValue(p, w) * (rank < 3 ? 1.6 : rank < 7 ? 1.25 : 1));
  }
  if (!p.teamId) return null;
  const players = roster(w, p.teamId).sort((a, b) => overall(b) - overall(a));
  if (players.length <= ROSTER_MIN + 1) return null; // no vende si se queda corto
  const rank = players.findIndex(x => x.id === p.id);
  const imp = (rank < 3 ? 1.8 : rank < 6 ? 1.4 : 1.1) * sellFactor(w, w.clubs[p.teamId], p, rank);
  // Con la liga en marcha, por un titular piden casi la cláusula
  if (w.phase !== 'preseason' && w.phase !== 'offseason' && stageOfClub(w, p.teamId) === 'regular' && rank < 5) return roundMoney(Math.max(transferValue(p, w) * imp * 1.4, releaseClause(p, w) * 0.8));
  return roundMoney(transferValue(p, w) * imp);
}

/** Si se va uno de los ocho primeros de un club de la máquina, ese club sale a buscarle sustituto */
export function leftBehind(w: World, sellerId: string, p: PlayerRecord, to: string | null): void {
  const c = w.clubs[sellerId];
  if (!c || sellerId === w.userClubId) return;
  const rank = roster(w, sellerId).filter(x => overall(x) > overall(p)).length;
  if (rank < 8 && (!c.vacancy || overall(p) > c.vacancy.level)) c.vacancy = { pos: p.position, level: Math.round(overall(p)), name: p.name, to, since: w.date };
}

/** Traspaso. `plazos`: en cuántos pagos (cada seis meses); el vendedor de la máquina lo cobra todo ya */
export function executeTransfer(w: World, buyerId: string, p: PlayerRecord, fee: number, salary: number, years: number, plazos = 1, kind: 'traspaso' | 'clausula' = 'traspaso'): void {
  const buyer = w.clubs[buyerId];
  const fromAbroad = p.abroad ? clubInfo(w, p.abroad.clubId) : null;
  const sellerId = fromAbroad ? null : p.teamId!;
  const seller = sellerId ? w.clubs[sellerId] : null;
  const fromName = fromAbroad?.name ?? seller!.name;
  inscriptions(w, buyerId);
  if (sellerId) inscriptions(w, sellerId);
  const first = plazos > 1 ? roundMoney(fee / plazos) : fee;
  addFinance(w, buyerId, `Traspaso de ${p.name} desde ${fromAbroad ? fromAbroad.name : seller!.short}${plazos > 1 ? ` (1.er plazo de ${plazos})` : ''}`, -first);
  buyer.transferBudget = Math.max(0, buyer.transferBudget - first);
  for (let i = 1; i < plazos; i++) {
    (w.payables ??= []).push({ id: nextId(w, 'pg'), clubId: buyerId, concept: `Traspaso de ${p.name} (${i + 1}.º plazo de ${plazos})`,
      amount: i === plazos - 1 ? fee - first * (plazos - 1) : first, due: addDays(w.date, 182 * i) });
  }
  if (seller && sellerId) {
    leftBehind(w, sellerId, p, buyer.name);
    addFinance(w, sellerId, `Venta de ${p.name} a ${buyer.short}`, fee);
    seller.transferBudget += roundMoney(fee * 0.5);
    seller.starters = seller.starters.filter(id => id !== p.id);
  }
  shortlistMoved(w, p, buyer.name);
  logMove(w, p, { kind, from: fromAbroad?.id ?? sellerId, to: buyerId, fee, salary, years });
  setAbroad(p, undefined);
  setTeam(p, buyerId);
  p.contract = { salary, years, clause: defaultClause(p, salary, years, w), signedOn: w.date };
  p.morale = 75;
  settle(w, p);
  inscriptions(w, buyerId);
  if (seller && sellerId && seller.starters.length < 5) seller.starters = autoStarters(w, sellerId);
  if (buyer.starters.length < 5) buyer.starters = autoStarters(w, buyerId);
  if (buyerId === w.userClubId) addNews(w, 'transfer', `Fichaje: ${p.name}`, `${p.name} llega desde ${fromName}${fromAbroad ? ` (${fromAbroad.country ?? 'extranjero'})` : ''} por ${fmtMoney(fee)}.`);
  if (sellerId === w.userClubId) addNews(w, 'transfer', `Venta: ${p.name}`, `${p.name} se marcha a ${buyer.name} por ${fmtMoney(fee)}. La junta deja la mitad para fichajes.`);
}

/** Oferta del usuario por un jugador con contrato en otro club */
export function makeTransferOffer(w: World, buyerId: string, playerId: string, fee: number, salary: number, years: number): OfferResult {
  const p = w.players[playerId];
  if (!p || (!p.teamId && !p.abroad)) return { ok: false, message: 'Ese jugador no tiene club: haz una oferta de agente libre.' };
  if (p.teamId === buyerId) return { ok: false, message: 'Ya es de tu plantilla.' };
  if (p.loan) return { ok: false, message: `${p.name} está cedido y no se puede traspasar ahora.` };
  if (p.youth) return { ok: false, message: `${p.name} es de la cantera de su club y no está en venta.` };
  if (w.futures?.some(f => f.playerId === p.id)) return { ok: false, message: `${p.name} ya tiene firmado su club de la próxima temporada.` };
  const shut = windowClosed(w, buyerId, p);
  if (shut) return { ok: false, message: shut };
  if (!canInscribe(w, buyerId, playerId)) return { ok: false, message: fullList() };
  const buyer = w.clubs[buyerId];
  const max = rosterMax(w, buyerId), ext = maxNonEu(w, buyerId);
  if (roster(w, buyerId).length >= max) return { ok: false, message: `La plantilla ya tiene ${max} jugadores.` };
  if (licenseOf(p) === 'EXT' && nonEuCount(w, buyerId) >= ext) return { ok: false, message: `Ya tienes ${ext} extracomunitarios.` };
  fee = roundMoney(fee); salary = roundMoney(salary); years = Math.max(1, Math.min(4, Math.round(years)));
  const blocked = signingsBlocked(w, buyerId);
  if (blocked) return { ok: false, message: blocked };
  if (fee > buyer.transferBudget) return { ok: false, message: `El traspaso supera tu presupuesto de fichajes (${fmtMoney(buyer.transferBudget)}).` };
  if (payroll(w, buyerId) + salary > buyer.salaryBudget) return { ok: false, message: `El sueldo no cabe en la masa salarial que permite la junta (${fmtMoney(buyer.salaryBudget)}).` };
  const clause = releaseClause(p, w);
  const ask = buyerId === w.userClubId ? priceFor(w, p) : sellerAsk(w, p), closed = buyerId === w.userClubId ? notForSale(w, p) : null;
  const seller = p.abroad ? { name: clubInfo(w, p.abroad.clubId).name, prestige: Math.round((w.foreign?.clubs[p.abroad.clubId]?.level ?? 60) * 1.2) } : w.clubs[p.teamId!];
  if (fee < clause) {
    if (closed) return { ok: false, message: `${closed} Solo queda pagar la cláusula (${fmtMoney(clause)}) o hacer público tu interés.` };
    if (ask == null) return { ok: false, message: `${seller.name} no quiere vender: se quedaría sin jugadores. Solo queda pagar la cláusula (${fmtMoney(clause)}).` };
    if (fee < ask) return { ok: false, message: `${seller.name} rechaza la oferta. Pide unos ${fmtMoney(ask)} (cláusula: ${fmtMoney(clause)}).` };
  }
  const want = Math.max(askingSalary(w, p, buyerId), roundMoney((p.contract?.salary ?? 0) * (buyer.prestige >= seller.prestige ? 1 : 1.15)));
  if (salary < want * 0.95) return { ok: false, message: `${seller.name} acepta, pero ${p.name} pide unos ${fmtMoney(want)} por temporada para venir.` };
  if (p.age >= 32 && years > 2) return { ok: false, message: `${p.name} no quiere comprometerse más de 2 temporadas a su edad.` };
  executeTransfer(w, buyerId, p, fee, salary, years);
  return { ok: true, message: `${p.name} ficha por ${fmtMoney(fee)} de traspaso y ${fmtMoney(salary)} por temporada.` };
}


export function answerBid(w: World, offerId: string, accept: boolean): OfferResult {
  const o = (w.offers ?? []).find(x => x.id === offerId);
  if (!o) return { ok: false, message: 'Esa oferta ya no existe.' };
  w.offers = w.offers!.filter(x => x !== o);
  const p = w.players[o.playerId];
  const buyer = w.clubs[o.clubId];
  const foreign = !buyer && !!w.foreign?.clubs[o.clubId];
  const name = buyer?.name ?? (foreign ? clubInfo(w, o.clubId).name : 'ese club');
  if (!accept) {
    if (p && !p.listed) bidRejected(w, p, o.clubId, o.fee);
    // Si estaba en venta, rechazar no le molesta
    if (p && !p.listed) p.morale = Math.max(0, p.morale - 3);
    return { ok: true, message: `Rechazas la oferta de ${name}.` };
  }
  if (!p || p.teamId !== w.userClubId || (!buyer && !foreign)) return { ok: false, message: 'La operación ya no es posible.' };
  if (roster(w, w.userClubId!).length <= ROSTER_MIN) return { ok: false, message: `Te quedarías con menos de ${ROSTER_MIN} jugadores.` };
  if (foreign) {
    sellAbroad(w, p, o.clubId, o.fee);
    return { ok: true, message: `${p.name} se marcha a ${name} por ${fmtMoney(o.fee)}.` };
  }
  p.listed = undefined;
  const shut = windowClosed(w, buyer.id, p);
  if (shut) return { ok: false, message: shut };
  executeTransfer(w, buyer.id, p, o.fee, Math.max(p.contract?.salary ?? 0, marketSalary(p, w)), Math.max(2, p.contract?.years ?? 2));
  return { ok: true, message: `${p.name} se marcha a ${buyer.name} por ${fmtMoney(o.fee)}.` };
}

/**
 * Verano: los clubes de la máquina gastan su presupuesto en reforzar la rotación, por rondas: en cada una, cada club hace
 * como mucho un fichaje (libre, de otro club o de Europa), así compiten por los mismos jugadores. El que tiene más margen
 * salarial y de fichajes llega a mejores jugadores.
 */
export function aiTransfers(w: World): void {
  const rng = makeRng(w);
  const clubs = Object.values(w.clubs).filter(c => c.id !== w.userClubId);
  const pool = () => Object.values(w.players).filter(p => p.teamId !== w.userClubId && !p.loan && !p.youth && !w.futures?.some(f => f.playerId === p.id) && p.age <= 34 && !(p.injury && p.injury.daysLeft > 60));
  const moved = new Set<string>();
  const tops = new Map(clubs.map(c => [c.id, divisionBar(w, c.id)]));
  // Lo que pide cada club por cada jugador se pregunta miles de veces: se guarda hasta que cambia alguna de las dos plantillas
  const asks = new Map<string, number | null>();
  const askOf = (p: PlayerRecord) => { let v = asks.get(p.id); if (v === undefined) asks.set(p.id, v = sellerAsk(w, p)); return v; };
  const forget = (id: string | null | undefined) => { if (id) for (const x of w.clubs[id] ? roster(w, id) : abroadRoster(w, id)) asks.delete(x.id); };
  for (let round = 0; round < 6; round++) {
    const order = [...clubs].sort((a, b) => b.prestige + rng.range(0, 25) - (a.prestige + rng.range(0, 25)));
    const all = pool();
    for (const c of order) {
      const mine = roster(w, c.id).sort((a, b) => overall(b) - overall(a));
      const room = c.salaryBudget - payroll(w, c.id);
      // Quien ya gasta casi todo lo que puede no se mueve
      if (room < c.salaryBudget * 0.06 || mine.length < 5) continue;
      const scale = payScale(w, c.id);
      const urge = new Map(posNeeds(w, c.id).map(n => [n.pos, n]));
      const bar = overall(mine[Math.min(6, mine.length - 1)]) + 1;
      const extFull = nonEuCount(w, c.id) >= maxNonEu(w, c.id);
      const tight = localsTight(w, c.id), locals = shortOfLocals(w, c.id);
      const best = all
        .filter(p => !locals || p.homegrown)
        .filter(p => p.teamId !== c.id && !moved.has(p.id) && overall(p) > bar && overall(p) <= tops.get(c.id)!)
        .filter(p => !(extFull && licenseOf(p) === 'EXT'))
        // Un jugador no baja de categoría porque sí
        .filter(p => (!p.teamId && !p.abroad) || c.prestige >= homePrestige(w, p) - 6)
        .map(p => {
          const free = !p.teamId && !p.abroad;
          const ask = free ? 0 : askOf(p);
          const salary = Math.max(free ? askingSalary(w, p, c.id) : (p.contract?.salary ?? 0) * 1.05, marketSalary(p, w) * (free ? 0.9 : 1) * scale);
          return { p, free, ask, salary, score: overall(p) + Math.min(8, urge.get(p.position)!.score) * 0.8 - Math.max(0, urge.get(p.position)!.count - 2) * 1.5 + fit(w, c, p) + (free ? 1.5 : 0) };
        })
        .filter(o => o.ask != null && o.ask <= c.transferBudget * 0.9 && o.salary <= room && o.salary <= c.salaryBudget * 0.22)
        // Entre grandes no se venden a los titulares
        .filter(o => o.free || !o.p.teamId || c.prestige < 75 || (w.clubs[o.p.teamId]?.prestige ?? 0) < 75 || overall(o.p) < bestAt(roster(w, o.p.teamId), o.p.position))
        .sort((a, b) => b.score - a.score).slice(0, 3);
      if (!best.length || !rng.chance(0.8)) continue;
      const pick = best[Math.min(best.length - 1, rng.int(0, 2))];
      const from = pick.p.teamId ?? pick.p.abroad?.clubId;
      forget(from); forget(c.id);
      if (mine.length >= rosterMax(w, c.id) - 2) letGo(w, c.id, mine.filter(p => !p.loan && !(tight && p.homegrown)).at(-1) ?? mine.at(-1)!);
      moved.add(pick.p.id);
      const years = 1 + (pick.p.age <= 28 ? 2 : pick.p.age <= 31 ? 1 : 0);
      if (pick.free) sign(w, c.id, pick.p, roundMoney(pick.salary), years, signingBonus(pick.salary) <= c.transferBudget ? undefined : 0);
      else executeTransfer(w, c.id, pick.p, pick.ask!, roundMoney(pick.salary), years);
      asks.delete(pick.p.id);
    }
  }
}

/** Los clubes con mucho margen pagan por encima de mercado (los más ricos, hasta un 75 % más); los justos, algo menos */
export function payScale(w: World, clubId: string): number {
  const worth = roster(w, clubId).map(p => marketSalary(p, w)).sort((a, b) => b - a).slice(0, 13).reduce((a, b) => a + b, 0);
  const r = w.clubs[clubId].salaryBudget / Math.max(1, worth);
  return Math.max(0.85, Math.min(1.75, Math.pow(r, 0.8)));
}

const bestAt = (list: PlayerRecord[], pos: number) => list.filter(p => p.position === pos).map(p => overall(p)).sort((a, b) => b - a)[0] ?? 0;
/** Prestigio del club de un jugador, en la escala de la liga (los extranjeros, según su nivel) */
export const homePrestige = (w: World, p: PlayerRecord): number =>
  p.teamId ? w.clubs[p.teamId]?.prestige ?? 50 : p.abroad ? Math.min(98, Math.round(((w.foreign?.clubs[p.abroad.clubId]?.level ?? 60) - 45) * 3)) : 0;

/** Un club de la máquina prescinde de un jugador: queda libre */
export function letGo(w: World, clubId: string, p: PlayerRecord): void {
  inscriptions(w, clubId);
  logMove(w, p, { kind: 'baja', from: clubId, to: null });
  setTeam(p, null);
  p.contract = null;
  settle(w, p);
  const c = w.clubs[clubId];
  c.starters = c.starters.filter(id => id !== p.id);
  if (c.starters.length < 5) c.starters = autoStarters(w, clubId);
}
