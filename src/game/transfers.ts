// Mercado de tus jugadores: transferibles e interés real de otros clubes.
// - Un club se interesa si el jugador mejora su rotación, le cabe el sueldo y la edad y el contrato tienen sentido.
//   Un veterano caro o un jugador que no mejora a nadie puede no despertar interés: entonces solo queda rescindir.
// - Poner a un jugador como transferible abarata las ofertas y las hace más frecuentes.
// - Un talento que no está en venta también recibe ofertas (más altas) de clubes de aquí o de la Euroliga.
import { fit, fitReason, posNeeds } from './project.js';
import { leftBehind } from './market.js';
import { levelIn } from './leagues.js';
import { setAbroad, setTeam } from './rosters.js';
import { overall } from '../engine/engine.js';
import { abroadRoster } from './abroad.js';
import { clubInfo } from './competitions.js';
import { has } from './personality.js';
import { homePrestige, payScale, settle, transferValue } from './market.js';
import { canSign, logMove, maxNonEu, refusesDivision, rosterMax } from './moves.js';
import type { PlayerRecord, World } from './model.js';
import { addFinance, addNews, autoStarters, fmtMoney, licenseOf, makeRng, marketSalary, nextId, payroll, roster, roundMoney } from './world.js';

export interface Interest { clubId: string; name: string; foreign: boolean; score: number }

const fifthBest = (ovrs: number[]) => [...ovrs].sort((a, b) => b - a)[4] ?? 0;

/** Clubes a los que les interesaría el jugador ahora mismo o, con `summer`, para la próxima temporada (de más a menos interés) */
export function interestIn(w: World, p: PlayerRecord, summer = false): Interest[] {
  if (!p.contract || (p.injury && p.injury.daysLeft > 30) || p.youth || p.loan || (w.futures ?? []).some(f => f.playerId === p.id)) return [];
  const q = overall(p);
  const market = marketSalary(p, w);
  // Caro o barato según lo que paga cada club: un grande paga más que uno modesto por el mismo jugador. Libre en verano, negocia de cero
  const payF = (scale: number) => { const over = summer ? 1 : p.contract!.salary / Math.max(1, market * scale); return over > 1.6 ? 0.2 : over > 1.3 ? 0.55 : 1; };
  const ageF = p.age <= 23 ? 1.2 : p.age <= 29 ? 1 : p.age <= 31 ? 0.8 : p.age <= 33 ? 0.45 : 0.15;
  const potF = p.age <= 23 && p.potential >= q + 6 ? 1.25 : 1;
  const out: Interest[] = [];
  const score = (gain: number, scale: number) => Math.max(0, Math.min(1, (gain + 4) / 10)) * ageF * payF(scale) * potF;
  for (const c of Object.values(w.clubs)) {
    // Libre en verano, nadie se va a un club mucho más modesto que el suyo
    if (c.id === p.teamId || (summer ? c.prestige < homePrestige(w, p) - 18 || !!refusesDivision(w, p, c.id) : !canSign(w, c.id, p))) continue;
    const r = summer ? roster(w, c.id).filter(x => x.contract && x.contract.years > 1 && !x.loan) : roster(w, c.id);
    if (r.length >= rosterMax(w, c.id)) continue;
    const scale = Math.max(1, payScale(w, c.id));
    if (c.salaryBudget - (summer ? r.reduce((t, x) => t + x.contract!.salary, 0) : payroll(w, c.id)) < Math.min(p.contract.salary, market * scale) * 0.8) continue;
    if (licenseOf(p) === 'EXT' && r.filter(x => licenseOf(x) === 'EXT').length >= maxNonEu(w, c.id)) continue;
    // Más si le falta gente en su puesto y encaja con lo que busca; menos si lo tiene cubierto
    const need = posNeeds(w, c.id).find(n => n.pos === p.position)!, like = Math.max(0.7, Math.min(1.3, 0.88 + Math.min(8, need.score) * 0.03 + fit(w, c, p) * 0.04 + (c.vacancy?.pos === p.position ? 0.12 : 0)));
    const s = Math.min(1.25, score(q - fifthBest(roster(w, c.id).map(x => overall(x))), scale) * like);
    if (s >= 0.25) out.push({ clubId: c.id, name: c.name, foreign: false, score: s });
  }
  // Clubes europeos: solo se fijan en jugadores de nivel
  if (q >= 74) {
    for (const [id, fc] of Object.entries(w.foreign?.clubs ?? {})) {
      if ((fc.level ?? 55) < 60) continue;
      const r = abroadRoster(w, id);
      const s = score(q - fifthBest(r.map(x => overall(x))), 1.25) * 0.9;
      if (s >= 0.3) out.push({ clubId: id, name: clubInfo(w, id).name, foreign: true, score: s });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6);
}

export function interestLevel(list: Interest[]): 'ninguno' | 'bajo' | 'medio' | 'alto' {
  const top = list[0]?.score ?? 0;
  return !list.length ? 'ninguno' : top >= 0.75 && list.length >= 3 ? 'alto' : top >= 0.5 ? 'medio' : 'bajo';
}

/** Talento que despierta interés aunque no esté en venta */
const isTalent = (w: World, p: PlayerRecord) => overall(p) >= levelIn(w, p.teamId, 78) || (p.age <= 23 && p.potential >= levelIn(w, p.teamId, 80));

export function setTransferListed(w: World, playerId: string, on: boolean): string {
  const p = w.players[playerId];
  if (!p || p.teamId !== w.userClubId) throw new Error('Ese jugador no es de tu plantilla.');
  if (!!p.listed === on) return on ? `${p.name} ya está en la lista de transferibles.` : `${p.name} no estaba en la lista de transferibles.`;
  if (on) {
    p.listed = { since: w.date, warned: false };
    const hurt = has(p, 'conflictivo') || has(p, 'ambicioso') || has(p, 'leal') ? 9 : 4;
    p.morale = Math.max(0, p.morale - hurt);
    const lvl = interestLevel(interestIn(w, p));
    return `${p.name} está en la lista de transferibles. Interés ahora mismo: ${lvl}.` + (hurt > 4 ? ' No le ha sentado bien.' : '');
  }
  p.listed = undefined;
  p.morale = Math.min(100, p.morale + 2);
  return `${p.name} sale de la lista de transferibles.`;
}

export function marketInterestMonthly(w: World, months: number): void {
  for (let m = 0; m < months; m++) marketInterest(w, 1);
}

/** Ofertas por los transferibles (si alguien los quiere) y por los talentos aunque no estén en venta. `share`: parte de un mes */
export function marketInterest(w: World, share: number): void {
  const user = w.userClubId;
  if (!user || w.phase === 'playoffs') return;
  w.offers = (w.offers ?? []).filter(o => o.expires >= w.date && w.players[o.playerId]?.teamId === user);
  const rng = makeRng(w);
  {
    for (const p of roster(w, user)) {
      if (p.contract?.until || (w.raids ?? []).some(r => r.playerId === p.id)) continue;
      if ((w.offers ?? []).length >= 3) return;
      if ((w.offers ?? []).some(o => o.playerId === p.id)) continue;
      const list = interestIn(w, p);
      if (p.listed) {
        if (!list.length) {
          // Nadie lo quiere: al cabo de dos meses, el director deportivo lo dice claro
          const months = (Date.parse(w.date) - Date.parse(p.listed.since)) / (30 * 864e5);
          if (months >= 2 && !p.listed.warned) {
            p.listed.warned = true;
            addNews(w, 'transfer', `Nadie pregunta por ${p.name}`,
              `Lleva dos meses en la lista de transferibles sin una sola llamada. ${p.age >= 32 ? 'Por edad' : p.contract!.salary > marketSalary(p, w) * 1.3 ? 'Con su sueldo' : 'Con su nivel'} no encaja en ningún club. Si quieres liberar la ficha, solo queda rescindir el contrato (indemnización: ${fmtMoney(roundMoney(p.contract!.salary * p.contract!.years * 0.5))}).`,
              { important: true, from: 'Dirección deportiva', decision: { type: 'listing', payload: { playerId: p.id }, options: [
                { key: 'release', label: 'Rescindir el contrato', hint: 'Paga la indemnización y queda libre.' },
                { key: 'keep', label: 'Seguir intentándolo', hint: 'Sigue en la lista.' },
                { key: 'unlist', label: 'Quitarlo de la lista', hint: 'Se queda en el equipo.' },
              ] } });
          }
          continue;
        }
        if (!rng.chance(Math.min(0.8, 0.3 + list[0].score * 0.5) * share)) continue;
        bid(w, p, pickBuyer(rng, list), transferValue(p, w) * rng.range(0.55, 0.95) * (0.8 + list[0].score * 0.3), true);
      } else if (list.length && list[0].score >= 0.55) {
        // Los talentos, más; al resto de los que rinden, de vez en cuando
        if (!rng.chance((isTalent(w, p) ? 0.13 : 0.05) * list[0].score * (p.wantsOut ? 2 : 1) * share)) continue;
        bid(w, p, pickBuyer(rng, list), transferValue(p, w) * rng.range(1.1, 1.6), false);
      }
    }
  }
}

function pickBuyer(rng: ReturnType<typeof makeRng>, list: Interest[]): Interest {
  const total = list.reduce((s, x) => s + x.score, 0);
  let r = rng.next() * total;
  for (const x of list) { r -= x.score; if (r <= 0) return x; }
  return list[0];
}

function bid(w: World, p: PlayerRecord, buyer: Interest, fee: number, listed: boolean): void {
  const c = buyer.foreign ? null : w.clubs[buyer.clubId];
  // Un club de aquí no ofrece más de lo que tiene para fichajes
  fee = roundMoney(Math.max(25_000, c ? Math.min(c.transferBudget > 0 ? c.transferBudget : fee * 0.6, fee) : fee));
  const expires = new Date(Date.parse(w.date + 'T12:00:00Z') + 10 * 864e5).toISOString().slice(0, 10);
  const offerId = nextId(w, 'of'), reason = c ? fitReason(w, c, p) : null;
  (w.offers ??= []).push({ id: offerId, playerId: p.id, clubId: buyer.clubId, fee, date: w.date, expires });
  addNews(w, 'transfer', `Oferta de ${buyer.name} por ${p.name}`,
    `${buyer.name}${buyer.foreign ? ` (${clubInfo(w, buyer.clubId).country ?? 'extranjero'})` : ''} ofrece ${fmtMoney(fee)} por ${p.name} (valor estimado ${fmtMoney(transferValue(p, w))}).` +
    (listed ? ' Saben que está en venta y ajustan el precio.' : ' No estaba en venta: vienen a por él.') + (reason ? ` Lo quieren porque ${reason}.` : '') +
    ` Tienes hasta el ${expires.slice(8, 10)}/${expires.slice(5, 7)} para responder.`,
    { important: !listed, decision: {
      type: 'bid', payload: { offerId, playerId: p.id }, expires,
      options: [
        { key: 'accept', label: 'Aceptar la oferta', hint: `${p.name} se marcha y cobras ${fmtMoney(fee)}.` },
        { key: 'counter', label: `Pedir ${fmtMoney(roundMoney(fee * 1.2))}`, hint: 'Pueden subir, plantarse o retirarse.' },
        { key: 'reject', label: 'Rechazarla', hint: listed ? 'Sigue en la lista de transferibles.' : 'Se queda; puede molestarle un poco.' },
        { key: 'player', label: 'Ver su contrato', link: `jugador/${p.id}?ver=contrato` },
      ],
    } });
}

/** Pides un 20 % más: el club sube, se planta o se retira. Solo una vez por oferta */
export function counterBid(w: World, offerId: string): { message: string; closed: boolean } {
  const o = (w.offers ?? []).find(x => x.id === offerId);
  const p = o && w.players[o.playerId];
  if (!o || !p) return { message: 'Esa oferta ya no existe.', closed: true };
  const n = w.news.find(x => x.decision?.payload?.offerId === offerId);
  const name = clubInfo(w, o.clubId).name;
  const rng = makeRng(w), ask = roundMoney(o.fee * 1.2), value = transferValue(p, w);
  const buyer = w.clubs[o.clubId];
  const can = !buyer || buyer.transferBudget >= ask;
  o.countered = true;
  if (n?.decision) n.decision.options = n.decision.options.filter(x => x.key !== 'counter');
  const setFee = (v: number) => {
    o.fee = v;
    const acc = n?.decision?.options.find(x => x.key === 'accept');
    if (acc) acc.hint = `${p.name} se marcha y cobras ${fmtMoney(v)}.`;
    if (n) n.body += ` Han subido a ${fmtMoney(v)}.`;
  };
  const r = rng.next(), yes = Math.max(0.1, Math.min(0.8, 1.05 - ask / Math.max(1, value * (p.listed ? 1.1 : 1.7))));
  if (can && r < yes) { setFee(ask); return { message: `${name} acepta subir a ${fmtMoney(ask)}. Decide.`, closed: false }; }
  if (can && r < yes + 0.25) { const mid = roundMoney(o.fee * 1.08); setFee(mid); return { message: `${name} sube solo a ${fmtMoney(mid)}. Es su última palabra.`, closed: false }; }
  if (r > 0.9) {
    w.offers = w.offers!.filter(x => x !== o);
    return { message: `${name} se molesta y retira la oferta.`, closed: true };
  }
  return { message: `${name} no sube: o ${fmtMoney(o.fee)} o nada.`, closed: false };
}

/** Venta a un club extranjero: el jugador pasa a su plantilla */
export function sellAbroad(w: World, p: PlayerRecord, clubId: string, fee: number): void {
  const seller = w.clubs[p.teamId!];
  leftBehind(w, seller.id, p, clubInfo(w, clubId).name);
  addFinance(w, seller.id, `Venta de ${p.name} a ${clubInfo(w, clubId).name}`, fee);
  logMove(w, p, { kind: 'traspaso', from: seller.id, to: clubId, fee });
  seller.transferBudget += roundMoney(fee * 0.5);
  seller.starters = seller.starters.filter(id => id !== p.id);
  if (seller.starters.length < 5) seller.starters = autoStarters(w, seller.id);
  setTeam(p, null);
  p.listed = undefined;
  setAbroad(p, { clubId });
  p.contract = { salary: roundMoney(Math.max(p.contract?.salary ?? 0, marketSalary(p, w))), years: Math.max(2, p.contract?.years ?? 2) };
  p.morale = 75;
  settle(w, p);
  addNews(w, 'transfer', `Venta: ${p.name}`, `${p.name} se marcha a ${clubInfo(w, clubId).name} por ${fmtMoney(fee)}. La junta deja la mitad para fichajes.`);
}
