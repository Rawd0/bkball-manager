// Mercado: agentes libres, ofertas, despidos e IA de fichajes.
import { overall } from '../engine/engine.js';
import type { Position } from '../engine/types.js';
import { MAX_NON_EU, ROSTER_MAX, ROSTER_MIN, type PlayerRecord, type World } from './model.js';
import { addFinance, addNews, autoStarters, fmtMoney, freeAgents, licenseOf, makeRng, marketSalary, nonEuCount, payroll, roster, roundMoney } from './world.js';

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
  sign(w, clubId, p, salary, years);
  return { ok: true, message: `${p.name} firma por ${years} temporada${years > 1 ? 's' : ''} y ${fmtMoney(salary)} por temporada.` };
}

function sign(w: World, clubId: string, p: PlayerRecord, salary: number, years: number) {
  p.teamId = clubId;
  p.contract = { salary, years };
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
    club.starters = autoStarters(w, club.id);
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
