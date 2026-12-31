// Mercado vivo: lo que hacen los demás clubes durante todo el año.
//
//  - Cada día algún club detecta un hueco (lesión larga, puesto cojo, mala racha o una ganga) y se fija en un jugador. Ese
//    interés dura unos días, sale en la prensa como rumor y puede acabar en fichaje, enfriarse o cruzarse con el tuyo.
//  - Si negocias con un jugador que también quieren otros, aparece un rival con su oferta y un plazo.
//  - Los agentes libres bajan lo que piden mes a mes y los mejores acaban firmando fuera; de Europa llegan jugadores libres.
//  - Otros clubes preguntan por los tuyos, pueden pagar una cláusula, y un jugador descontento puede pedir la salida.
import { setAbroad, setTeam } from './rosters.js';
import { overall } from '../engine/engine.js';
import type { Position } from '../engine/types.js';
import { abroadRoster } from './abroad.js';
import { clubInfo } from './competitions.js';
import { shortlistMoved } from './contracts.js';
import { addDays } from './dates.js';
import { askingSalary, executeTransfer, homePrestige, letGo, payScale, releaseClause, sellerAsk, settle, sign, transferValue } from './market.js';
import { type ClauseRaid, type ClubRecord, type PlayerRecord, type Pursuit, type World } from './model.js';
import { countryOfGame } from './countries.js';
import { canInscribe, canSign, divisionBar, inscriptions, localsTight, logMove, maxNonEu, rosterMax, shortOfLocals, signingDeadline } from './moves.js';
import { defOf, expectedPlace, leagueIdOf, leagueOf, levelIn, stageOfClub, userLeague } from './leagues.js';
import { activeNegotiation, type Negotiation } from './negotiation.js';
import { has } from './personality.js';
import { futureOf, futuresDaily, rivalSignsFuture } from './futures.js';
import { remember } from './agents.js';
import { loansDaily } from './loans.js';
import { addPress } from './press.js';
import { maybeStrike, pressureDaily } from './pressure.js';
import { standings } from './season.js';
import { coachOf } from './coaches.js';
import { fit, fitReason, posNeeds } from './project.js';
import { interestIn, marketInterest } from './transfers.js';
import { addFinance, addNews, freeAgents, fmtMoney, licenseOf, makeRng, marketSalary, nextId, nonEuCount, payroll, roster, roundMoney } from './world.js';

type Rng = ReturnType<typeof makeRng>;
const POS_NAME = ['', 'un base', 'un escolta', 'un alero', 'un ala-pívot', 'un pívot'];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const byLevel = (l: PlayerRecord[]) => [...l].sort((a, b) => overall(b) - overall(a));
const whereIs = (p: PlayerRecord) => p.teamId ?? p.abroad?.clubId ?? null;
const longOut = (p: PlayerRecord) => !!p.injury && p.injury.daysLeft >= 21;

/** Se llama una vez por cada día de juego */
export function marketDaily(w: World): void {
  if (w.phase === 'chooseClub' || w.phase === 'offseason') return;
  const rng = makeRng(w);
  temporaries(w);
  payables(w);
  raidsDue(w);
  resolvePursuits(w, rng);
  startPursuits(w, rng);
  freeAgentFlow(w, rng);
  // Con la liga del usuario en playoffs, lo que le afecta a él se para
  if (w.phase === 'playoffs') return;
  rivals(w, rng);
  rumours(w, rng);
  if (new Date(w.date + 'T12:00:00Z').getUTCDay() === 1) {
    aiRenewals(w, rng);
    marketInterest(w, 1 / 4.3);
    clauseRaids(w, rng);
    wantOut(w);
  }
  calendarNews(w);
  recommendations(w, rng);
  pressureDaily(w);
  futuresDaily(w);
  loansDaily(w);
}

/** La liga del club está en marcha (ni pretemporada ni playoffs) */
const live = (w: World, clubId: string) => w.phase !== 'preseason' && w.phase !== 'offseason' && stageOfClub(w, clubId) === 'regular';

// ---------- Intereses de los demás clubes ----------
interface Need { pos: Position; why: Pursuit['why']; bar: number; top: number; chance: number; forId?: string; until?: string }

/** Lo que más le urge a un club ahora mismo */
function clubNeed(w: World, c: ClubRecord): Need | null {
  const list = byLevel(roster(w, c.id));
  if (list.length < 5) return null;
  const fit = list.filter(p => !longOut(p));
  const at = (pos: number) => fit.filter(p => p.position === pos);
  const eighth = overall(list[Math.min(7, list.length - 1)]), tenth = overall(list[Math.min(9, list.length - 1)]);
  const hurt = list.slice(0, 9).find(p => longOut(p) && !list.some(q => q.contract?.forId === p.id));
  if (hurt && at(hurt.position).length < 3 && list.length < rosterMax(w, c.id) - 1) {
    return { pos: hurt.position, why: 'lesion', bar: tenth - 9, top: overall(hurt) + 3, chance: 0.22, forId: hurt.id,
      until: addDays(w.date, clamp(hurt.injury!.daysLeft + 10, 30, 120)) };
  }
  const hole = ([1, 2, 3, 4, 5] as Position[]).find(pos => at(pos).length === 0) ?? ([1, 2, 3, 4, 5] as Position[]).find(pos => at(pos).length < 2 && list.length < 12);
  if (hole) return { pos: hole, why: 'relevo', bar: tenth - 6, top: eighth + 10, chance: 0.1 };
  // Se le fue alguien importante: mes y medio buscando a otro para ese puesto, con el dinero de la venta
  if (c.vacancy) {
    const v = c.vacancy, better = at(v.pos).filter(p => overall(p) >= v.level - 2).length;
    if (better || Date.parse(w.date) - Date.parse(v.since) > 45 * 864e5) delete c.vacancy;
    else return { pos: v.pos, why: 'sustituto', bar: tenth, top: v.level + 5, chance: 0.2 };
  }
  const weakest = posNeeds(w, c.id)[0].pos;
  if (live(w, c.id)) {
    const table = standings(w, leagueIdOf(w, c.id));
    const i = table.findIndex(r => r.clubId === c.id);
    if (i >= 0 && table[i].gp >= 7) {
      const gap = i + 1 - expectedPlace(c);
      if (gap >= 3) return { pos: weakest, why: 'mejora', bar: eighth - 1, top: eighth + 18, chance: 0.07 + gap * 0.008 };
    }
  }
  const room = c.salaryBudget - payroll(w, c.id) + spare(w, c, list);
  if (room > c.salaryBudget * 0.06) return { pos: weakest, why: 'oportunidad', bar: tenth + 1, top: eighth + 14, chance: w.phase === 'preseason' ? 0.07 : 0.055 };
  return null;
}
/** El que saldría para hacer sitio a un fichaje, y el sueldo que libera */
const outgoing = (w: World, c: ClubRecord, list: PlayerRecord[]) => {
  const keep = localsTight(w, c.id);
  return [...list].reverse().find(q => !q.loan && q.age > 21 && !longOut(q) && q.contract && !q.contract.until && !(keep && q.homegrown));
};
const spare = (w: World, c: ClubRecord, list: PlayerRecord[]) => (live(w, c.id) && list.length >= 12 ? (outgoing(w, c, list)?.contract?.salary ?? 0) * 0.9 : 0);

interface Target { p: PlayerRecord; kind: Pursuit['kind']; fee: number; salary: number; score: number }

/** Jugadores que encajan en lo que busca el club y se puede permitir */
function targets(w: World, c: ClubRecord, need: Need): Target[] {
  const mine = roster(w, c.id);
  const extFull = nonEuCount(w, c.id) >= maxNonEu(w, c.id);
  const worstExt = extFull ? byLevel(mine.filter(p => licenseOf(p) === 'EXT')).at(-1) : undefined;
  // Para cubrir una lesión la junta deja pasarse un poco; para mejorar, sale el último de la rotación
  const room = c.salaryBudget - payroll(w, c.id) + (need.why === 'lesion' ? c.salaryBudget * 0.05 : c.salaryBudget * 0.02 + spare(w, c, byLevel(mine)));
  const busy = new Set((w.pursuits ?? []).map(x => x.playerId)), signed = new Set((w.futures ?? []).map(f => f.playerId));
  const inSeason = live(w, c.id), top = divisionBar(w, c.id), locals = shortOfLocals(w, c.id);
  const ranks = new Map<string, string[]>();
  const rankOf = (p: PlayerRecord) => {
    const at = whereIs(p)!;
    if (!ranks.has(at)) ranks.set(at, byLevel(p.teamId ? roster(w, at) : abroadRoster(w, at)).map(x => x.id));
    return ranks.get(at)!.indexOf(p.id);
  };
  const out: Target[] = [];
  for (const p of Object.values(w.players)) {
    if (p.youth || p.loan || signed.has(p.id) || p.teamId === c.id || (p.teamId && p.teamId === w.userClubId) || busy.has(p.id) || (p.injury && p.injury.daysLeft > 14)) continue;
    if (locals && !p.homegrown) continue;
    const off = Math.abs(p.position - need.pos);
    if (off > (need.why === 'oportunidad' ? 1 : need.why === 'lesion' ? 1 : 0)) continue;
    const q = overall(p);
    if (q < need.bar || q > need.top || q > top) continue;
    if (licenseOf(p) === 'EXT' && extFull && (need.why === 'lesion' || !worstExt || q < overall(worstExt) + 3)) continue;
    const base = (q - need.bar) - off * 3 + fit(w, c, p);
    if (!p.teamId && !p.abroad) {
      const ask = askingSalary(w, p, c.id);
      if (ask > room) continue;
      out.push({ p, kind: need.why === 'lesion' ? 'temporal' : 'libre', fee: 0, salary: ask, score: base + 3 - (ask / Math.max(1, c.salaryBudget)) * 25 });
      continue;
    }
    if (need.why === 'lesion' || !canSign(w, c.id, p)) continue;
    // No se baja de categoría porque sí, ni se cambia dos veces de equipo en unos meses
    if (c.prestige < homePrestige(w, p) - 5) continue;
    if (p.contract?.signedOn && Date.parse(w.date) - Date.parse(p.contract.signedOn) < 170 * 864e5) continue;
    // Con la liga en marcha nadie vende a los importantes, y menos a un rival directo
    const rank = inSeason || c.prestige > 75 ? rankOf(p) : 9;
    if (inSeason && rank < (p.teamId ? 7 : 4)) continue;
    if (p.teamId && c.prestige > 75 && (w.clubs[p.teamId]?.prestige ?? 0) > 75 && rank < 9) continue;
    const salary = roundMoney(Math.max(marketSalary(p, w), (p.contract?.salary ?? 0) * 1.05));
    if (salary > room) continue;
    const ask = sellerAsk(w, p), clause = releaseClause(p, w);
    // Con la temporada empezada, los clubes de fuera venden más caro
    const price = ask == null ? Infinity : roundMoney(ask * (p.abroad && inSeason ? 1.25 : 1));
    const fee = Math.min(price, clause);
    if (fee > c.transferBudget * 0.9) continue;
    out.push({ p, kind: fee === clause && clause < price ? 'clausula' : 'traspaso', fee, salary, score: base - (fee / Math.max(1, c.transferBudget)) * 5 - (salary / Math.max(1, c.salaryBudget)) * 25 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

function startPursuits(w: World, rng: Rng): void {
  const list = (w.pursuits ??= []);
  for (const c of Object.values(w.clubs)) {
    // Primero el azar (barato) y luego la necesidad (caro)
    if (c.id === w.userClubId || !rng.chance(0.22) || list.some(x => x.clubId === c.id) || !canSign(w, c.id)) continue;
    const need = clubNeed(w, c);
    if (!need || !rng.chance(need.chance / 0.22)) continue;
    const found = targets(w, c, need);
    if (!found.length || inscriptions(w, c.id).length >= 20) continue;
    const t = found[Math.min(found.length - 1, Math.floor(rng.next() * rng.next() * found.length))];
    list.push({
      id: nextId(w, 'pu'), clubId: c.id, playerId: t.p.id, from: whereIs(t.p), kind: t.kind, why: need.why, since: w.date,
      due: addDays(w.date, need.why === 'lesion' ? rng.int(3, 8) : rng.int(5, 16)), salary: t.salary, fee: t.fee || undefined,
      ...(need.forId ? { forId: need.forId } : {}), ...(t.kind === 'temporal' ? { until: need.until } : {}),
    });
  }
}

/** Llega el día: el fichaje se cierra, se enfría o se cruza con tu negociación */
function resolvePursuits(w: World, rng: Rng): void {
  const due = (w.pursuits ?? []).filter(x => x.due <= w.date);
  if (!due.length) return;
  w.pursuits = w.pursuits!.filter(x => x.due > w.date);
  for (const x of due) {
    const p = w.players[x.playerId], c = w.clubs[x.clubId];
    if (!p || !c || c.id === w.userClubId || whereIs(p) !== x.from || futureOf(w, p.id)) continue;
    const mine = activeNegotiation(w, p.id);
    if (mine && mine.kind !== 'renew') { if (!mine.rival) enterBidding(w, mine, p, c.id, x.salary, rng); continue; }
    const ok = x.kind === 'temporal' ? 0.92 : x.kind === 'libre' ? 0.82 : x.kind === 'clausula' ? 0.7 : 0.62;
    if (!rng.chance(ok)) {
      if (x.rumour && rng.chance(0.5)) {
        addPress(w, { tag: 'mercado', clubId: c.id, playerId: p.id, headline: `Se enfría el fichaje de ${p.name} por ${c.name}`,
          body: rng.pick(['Las partes no se han puesto de acuerdo en las condiciones.', 'Su club no cede en el precio y la operación queda parada.', 'El jugador prefiere esperar otras propuestas.']) });
      }
      continue;
    }
    complete(w, c, p, x, rng);
  }
}

function complete(w: World, c: ClubRecord, p: PlayerRecord, x: Pursuit, rng: Rng): void {
  if (!canInscribe(w, c.id, p.id) || !canSign(w, c.id, p)) return;
  if (p.teamId && roster(w, p.teamId).length <= 11) return;
  let list = byLevel(roster(w, c.id));
  // Si llega un extracomunitario y no queda plaza, sale el peor de los suyos
  if (licenseOf(p) === 'EXT' && nonEuCount(w, c.id) >= maxNonEu(w, c.id)) {
    const out = list.filter(q => licenseOf(q) === 'EXT' && !q.loan).at(-1);
    if (!out) return;
    letGo(w, c.id, out);
    list = byLevel(roster(w, c.id));
  }
  if (list.length >= Math.min(15, rosterMax(w, c.id)) || (x.kind !== 'temporal' && list.length >= 12 && payroll(w, c.id) + x.salary > c.salaryBudget * 1.02)) {
    const out = outgoing(w, c, list);
    if (out) letGo(w, c.id, out);
  }
  const from = x.from ? clubInfo(w, x.from).name : null;
  if (x.kind === 'traspaso' || x.kind === 'clausula') executeTransfer(w, c.id, p, x.fee ?? 0, x.salary, p.age <= 28 ? 2 : 1, 1, x.kind);
  else {
    sign(w, c.id, p, x.salary, x.kind === 'temporal' || p.age >= 31 || live(w, c.id) ? 1 : 2, 0, x.kind === 'temporal' ? x.until : undefined);
    if (x.forId && p.contract) p.contract.forId = x.forId;
  }
  const lost = c.vacancy?.pos === p.position ? c.vacancy : null, reason = x.why === 'lesion' ? null : fitReason(w, c, p);
  if (lost) delete c.vacancy;
  const hurt = x.forId ? w.players[x.forId]?.name : null;
  const money = x.fee ? ` por ${fmtMoney(x.fee)}` : '';
  addPress(w, {
    tag: 'mercado', clubId: c.id, playerId: p.id,
    headline: x.why === 'lesion' ? rng.pick([`${c.name} cubre la baja de ${hurt ?? 'su lesionado'} con ${p.name}`, `${p.name}, refuerzo temporal de ${c.name}`])
      : x.kind === 'clausula' ? `${c.name} paga la cláusula de ${p.name}`
        : rng.pick([`${c.name} ficha a ${p.name}`, `${p.name}, nuevo jugador de ${c.name}`, `Oficial: ${p.name} firma por ${c.name}`]),
    body: x.why === 'lesion' ? `Firma hasta el ${dm(x.until ?? w.date)} mientras se recupera ${hurt ?? 'el lesionado'}.`
      : `${from ? `Llega desde ${from}${money}.` : 'Estaba sin equipo.'} ${x.why === 'sustituto' && lost ? `Ocupará el sitio de ${lost.name}${lost.to ? `, que se fue a ${lost.to}` : ''}.` : x.why === 'mejora' ? 'El club busca una reacción en la segunda parte de la temporada.' : x.why === 'relevo' ? `Les faltaba ${POS_NAME[p.position]}.` : 'Un refuerzo para la rotación.'}${reason ? ` ${coachOf(w, c.id)?.name ?? 'El club'} lo quería porque ${reason}.` : ''}`,
  });
}

// ---------- Agentes libres ----------
function freeAgentFlow(w: World, rng: Rng): void {
  const talking = (p: PlayerRecord) => !!activeNegotiation(w, p.id) || !!futureOf(w, p.id) || !!w.summerInterest?.[p.id] || (w.pursuits ?? []).some(x => x.playerId === p.id);
  // Los mejores que siguen sin equipo acaban firmando en otra liga
  if (w.phase === 'regular' && rng.chance(0.15)) {
    const p = byLevel(freeAgents(w)).slice(0, 22).filter(x => !talking(x))[rng.int(0, 13)];
    if (p) signAbroad(w, p, rng);
  }
  // Y de las ligas europeas quedan libres jugadores de rotación
  if (rng.chance(0.08)) {
    const clubs = Object.keys(w.foreign?.clubs ?? {});
    const id = clubs.length ? rng.pick(clubs) : null;
    const list = id ? byLevel(abroadRoster(w, id)) : [];
    if (id && list.length >= 12) {
      const p = list[rng.int(6, list.length - 1)];
      if (p && !p.loan && !talking(p)) {
        logMove(w, p, { kind: 'baja', from: id, to: null });
        setAbroad(p, undefined);
        setTeam(p, null); p.contract = null;
        settle(w, p);
        shortlistMoved(w, p, null);
      }
    }
  }
}

function signAbroad(w: World, p: PlayerRecord, rng: Rng, clubId?: string): boolean {
  const q = overall(p);
  const id = clubId ?? Object.entries(w.foreign?.clubs ?? {}).filter(([, c]) => Math.abs((c.level ?? 55) - (q - 8)) <= 6).map(([k]) => k)
    .sort(() => rng.next() - 0.5).find(k => abroadRoster(w, k).length < 16);
  if (!id) return false;
  const salary = roundMoney(marketSalary(p, w) * 0.9);
  logMove(w, p, { kind: 'fichaje', from: null, to: id, salary, years: 1 });
  shortlistMoved(w, p, clubInfo(w, id).name);
  setAbroad(p, { clubId: id });
  setTeam(p, null);
  p.contract = { salary, years: 1 };
  p.morale = 75;
  settle(w, p);
  return true;
}

// ---------- Rivales en tus negociaciones ----------
/** Clubes que también se llevarían a este jugador ahora mismo */
function suitors(w: World, p: PlayerRecord): { clubId: string; foreign: boolean }[] {
  const q = overall(p), out: { clubId: string; foreign: boolean }[] = [];
  for (const c of Object.values(w.clubs)) {
    if (c.id === w.userClubId || c.id === p.teamId || c.id === p.loan?.from || !canSign(w, c.id, p)) continue;
    const r = byLevel(roster(w, c.id));
    if (r.length >= rosterMax(w, c.id) || q < overall(r[Math.min(7, r.length - 1)]) + 1) continue;
    if (licenseOf(p) === 'EXT' && r.filter(x => licenseOf(x) === 'EXT').length >= maxNonEu(w, c.id)) continue;
    if (c.salaryBudget - payroll(w, c.id) < askingSalary(w, p, c.id)) continue;
    out.push({ clubId: c.id, foreign: false });
  }
  for (const [id, c] of Object.entries(w.foreign?.clubs ?? {})) {
    if (id === p.abroad?.clubId || id === p.loan?.from || (c.level ?? 55) + 8 < q - 4 || (c.level ?? 55) + 8 > q + 8) continue;
    out.push({ clubId: id, foreign: true });
  }
  return out;
}

function enterBidding(w: World, n: Negotiation, p: PlayerRecord, clubId: string, salary: number, rng: Rng): void {
  const last = [...n.rounds].reverse().find(r => r.by === 'agent')!.terms;
  const until = addDays(w.date, rng.int(3, 5));
  n.heat = Math.min(1.35, (n.heat ?? 1) * rng.range(1.03, 1.1));
  const club = clubInfo(w, clubId);
  const offer = roundMoney(Math.max(salary, last.salary * rng.range(0.92, 1.05)));
  n.rival = { clubId, name: club.name, salary: offer, until };
  if (n.expires < addDays(until, 1)) n.expires = addDays(until, 1);
  const terms = { ...last, salary: roundMoney(Math.max(last.salary * 1.04, offer)) };
  n.rounds.push({ date: w.date, by: 'agent', terms, note: `${club.name} también le quiere y ofrece unos ${fmtMoney(offer)} al año. Necesitamos una respuesta antes del ${dm(until)}.` });
  addNews(w, 'transfer', `${club.name} se mete en la puja por ${p.name}`,
    `Ofrece unos ${fmtMoney(offer)} al año. Su agente te da de plazo hasta el ${dm(until)}: si no mejoras tu propuesta, lo normal es que firme con ellos.`,
    { important: true, links: [{ label: `Negociar con ${p.name}`, to: 'jugador/' + p.id }] });
}

function rivals(w: World, rng: Rng): void {
  for (const n of (w.negotiations ?? []).filter(x => x.status === 'open' && x.kind !== 'renew')) {
    const p = w.players[n.playerId];
    if (!p) continue;
    if (n.rival) {
      if (w.date < n.rival.until) continue;
      const r = n.rival;
      delete n.rival;
      const club = w.clubs[r.clubId];
      if (rng.chance(0.62) && (club ? canInscribe(w, club.id, p.id) && canSign(w, club.id, p) : !!w.foreign?.clubs[r.clubId])) {
        const free = !p.teamId && !p.abroad;
        if (n.next) { rivalSignsFuture(w, p, r.clubId, r.salary); continue; }
        if (club && free) sign(w, club.id, p, r.salary, 1 + rng.int(0, 1), 0);
        else if (club) executeTransfer(w, club.id, p, n.fee ?? transferValue(p, w), r.salary, 2);
        else if (free) signAbroad(w, p, rng, r.clubId);
        else { n.heat = Math.max(1, (n.heat ?? 1) * 0.97); continue; }
        addPress(w, { tag: 'mercado', clubId: club?.id, playerId: p.id, headline: `${r.name} se lleva a ${p.name}`, body: 'Había más de un club en la puja y han sido los más rápidos.' });
      } else {
        n.heat = Math.max(1, (n.heat ?? 1) * 0.95);
        const last = [...n.rounds].reverse().find(x => x.by === 'agent')!.terms;
        n.rounds.push({ date: w.date, by: 'agent', terms: last, note: `${r.name} se ha retirado. Seguimos hablando.` });
        addNews(w, 'transfer', `${r.name} se retira de la puja por ${p.name}`, 'Vuelves a negociar sin competencia, al menos por ahora.', { important: false, links: [{ label: `Negociar con ${p.name}`, to: 'jugador/' + p.id }] });
      }
      continue;
    }
    if (!rng.chance(clamp(0.05 + (overall(p) - 62) * 0.005, 0.02, 0.15))) continue;
    const list = suitors(w, p);
    if (!list.length) continue;
    const local = list.filter(s => !s.foreign);
    const s = local.length && rng.chance(0.65) ? rng.pick(local) : rng.pick(list);
    enterBidding(w, n, p, s.clubId, 0, rng);
  }
}

// ---------- Rumores ----------
function rumours(w: World, rng: Rng): void {
  const outlets = countryOfGame(w).outlets;
  const publish = (clubId: string | undefined, p: PlayerRecord, headline: string, body: string, real: boolean) => {
    const [outlet, trust] = real ? outlets[rng.int(0, 3)] : outlets[rng.int(1, 4)];
    addPress(w, { tag: 'mercado', clubId, playerId: p.id, headline, body, outlet, trust });
  };
  for (const x of w.pursuits ?? []) {
    const p = w.players[x.playerId], c = w.clubs[x.clubId];
    if (x.rumour || !p || !c || x.since === w.date || !rng.chance(0.03 + c.prestige / 900 + (overall(p) - 62) / 300)) continue;
    x.rumour = true;
    const why = x.why === 'lesion' ? null : fitReason(w, c, p);
    const from = x.from ? clubInfo(w, x.from).name : null;
    publish(c.id, p, rng.pick([`${c.name} va a por ${p.name}`, `${p.name}, en la agenda de ${c.name}`, `${c.name} negocia con ${p.name}`]),
      `${x.why === 'lesion' ? 'Busca un recambio para su lesionado.' : x.why === 'relevo' ? `Le falta ${POS_NAME[p.position]}.` : x.why === 'sustituto' ? `Busca a alguien para el sitio de ${c.vacancy?.name ?? 'un jugador que se ha ido'}.` : x.why === 'mejora' ? 'Los resultados no acompañan y quiere reforzarse.' : 'Tiene margen salarial para un refuerzo.'} ${from ? `Ahora juega en ${from}.` : 'Está sin equipo.'}${why ? ` Les gusta porque ${why}.` : ''}`, true);
  }
  // Y los que no son verdad
  if (rng.chance(0.045)) {
    const c = rng.pick(Object.values(w.clubs).filter(x => x.id !== w.userClubId));
    const list = byLevel(Object.values(w.players).filter(p => !p.youth && p.teamId !== c.id && Math.abs(overall(p) - (overall(byLevel(roster(w, c.id))[0] ?? p))) < 10)).slice(0, 40);
    if (list.length) {
      const p = rng.pick(list);
      publish(c.id, p, rng.pick([`¿${p.name} a ${c.name}?`, `Suena ${p.name} para ${c.name}`]), 'Fuentes cercanas al jugador lo dan como posible, aunque el club no lo confirma.', false);
    }
  }
}

// ---------- Renovaciones de los demás ----------
function aiRenewals(w: World, rng: Rng): void {
  if (w.phase !== 'regular' || w.date < `${w.season}-12-01`) return;
  for (const c of Object.values(w.clubs)) {
    if (c.id === w.userClubId || !rng.chance(0.3)) continue;
    const list = byLevel(roster(w, c.id)).slice(0, 8).filter(p => p.contract?.years === 1 && !p.contract.until && !p.loan && p.age <= 34 && !futureOf(w, p.id));
    const p = list.length ? rng.pick(list) : null;
    // Si le has dicho que cuentas con él, espera algo más antes de renovar
    if (!p || !rng.chance(p.morale / 100 * (w.summerInterest?.[p.id] ? 0.45 : 1))) continue;
    const salary = roundMoney(Math.max(p.contract!.salary * 0.95, marketSalary(p, w) * payScale(w, c.id)));
    if (payroll(w, c.id) - p.contract!.salary + salary > c.salaryBudget * 1.03) continue;
    const more = p.age >= 32 ? 1 : rng.int(1, 3);
    p.contract = { ...p.contract!, salary, years: 1 + more };
    logMove(w, p, { kind: 'renovacion', from: c.id, to: c.id, salary, years: more });
    if (overall(p) >= 78 || (leagueOf(c) === userLeague(w) && overall(p) >= levelIn(w, c.id, 78))) addPress(w, { tag: 'mercado', clubId: c.id, playerId: p.id, headline: `${p.name} renueva con ${c.name} hasta ${w.season + 1 + more}`, body: 'El club asegura a una de sus piezas antes del verano.' });
  }
}

// ---------- Cláusulas y salidas de tus jugadores ----------
/** Lo que un club extranjero puede pagar por un jugador, según su nivel */
const foreignPurse = (level: number) => Math.max(0, (level - 55) * 260_000);

function clauseRaids(w: World, rng: Rng): void {
  const user = w.userClubId;
  if (!user || (w.raids ?? []).length || inUserTitleRun(w)) return;
  for (const p of byLevel(roster(w, user)).slice(0, 10)) {
    if (!p.contract || p.contract.until || p.loan || futureOf(w, p.id) || overall(p) < levelIn(w, user, 68)) continue;
    const clause = releaseClause(p, w), value = transferValue(p, w);
    const cheap = clause / Math.max(1, value);
    if (cheap > 2.6 || !rng.chance((cheap < 1.2 ? 0.07 : cheap < 1.8 ? 0.035 : 0.018) * (p.wantsOut ? 2 : 1))) continue;
    const buyers = interestIn(w, p).filter(x => x.score >= 0.45 && (x.foreign ? foreignPurse(w.foreign.clubs[x.clubId]?.level ?? 55) >= clause : canSign(w, x.clubId, p) && w.clubs[x.clubId].transferBudget >= clause));
    if (!buyers.length) continue;
    const b = buyers[0], salary = roundMoney(Math.max(marketSalary(p, w), p.contract.salary) * rng.range(1.1, 1.35));
    const until = addDays(w.date, 3);
    const n = addNews(w, 'transfer', `${b.name} paga la cláusula de ${p.name}`,
      `Deposita los ${fmtMoney(clause)} y le ofrece ${fmtMoney(salary)} al año. Contra una cláusula no puedes negarte, pero la última palabra es del jugador: tienes hasta el ${dm(until)} para convencerle.`,
      { important: true, links: [{ label: p.name, to: `jugador/${p.id}?ver=contrato` }], decision: { type: 'clause', payload: { playerId: p.id }, expires: until, options: [
        { key: 'raise', label: `Igualarle el sueldo (${fmtMoney(salary)})`, hint: `Ahora cobra ${fmtMoney(p.contract.salary)}. Suele bastar si está a gusto. Firma un año más.` },
        { key: 'talk', label: 'Hablar con él', hint: 'Sin poner dinero: depende de su moral y de vuestra relación.' },
        { key: 'let', label: 'Dejarle ir', hint: `Entran ${fmtMoney(clause)}; la mitad queda para fichajes.` },
      ] } });
    (w.raids ??= []).push({ newsId: n.id, playerId: p.id, clubId: b.clubId, fee: clause, salary, until });
    return;
  }
}
const inUserTitleRun = (w: World) => w.phase === 'playoffs';

/** Respuesta a una cláusula. Sin respuesta a tiempo, el jugador decide solo */
export function resolveRaid(w: World, raid: ClauseRaid, option: 'raise' | 'talk' | 'let' | 'none'): { ok: boolean; message: string } {
  const p = w.players[raid.playerId], user = w.userClubId!;
  if (!p || p.teamId !== user) { w.raids = (w.raids ?? []).filter(x => x !== raid); return { ok: false, message: 'Ese jugador ya no está en el club.' }; }
  const c = w.clubs[user];
  if (option === 'raise' && payroll(w, user) - p.contract!.salary + raid.salary > c.salaryBudget) {
    return { ok: false, message: `Ese sueldo no cabe en la masa salarial que permite la junta (${fmtMoney(c.salaryBudget)}).` };
  }
  w.raids = (w.raids ?? []).filter(x => x !== raid);
  const rng = makeRng(w);
  const buyer = clubInfo(w, raid.clubId);
  const rivalPrestige = buyer.foreign ? ((w.foreign.clubs[raid.clubId]?.level ?? 60) - 45) * 3 : w.clubs[raid.clubId]?.prestige ?? 50;
  const stay = clamp(0.25 + (p.rapport - 55) / 130 + (p.morale - 60) / 130 + (has(p, 'leal') ? 0.25 : 0) - (has(p, 'ambicioso') ? 0.15 : 0) - (rivalPrestige - c.prestige) / 180
    + (option === 'raise' ? 0.45 : option === 'talk' ? 0.12 : 0) - (p.wantsOut ? 0.4 : 0), 0.03, 0.97);
  if (option !== 'let' && rng.chance(stay)) {
    if (option === 'raise') p.contract = { ...p.contract!, salary: raid.salary, years: Math.min(5, p.contract!.years + 1), clause: roundMoney(Math.max(raid.fee * 1.3, raid.salary * 4)) };
    p.morale = Math.min(100, p.morale + 5);
    const message = option === 'raise' ? `${p.name} se queda: cobrará ${fmtMoney(raid.salary)} y firma un año más.` : `${p.name} rechaza a ${buyer.name} y se queda contigo.`;
    addNews(w, 'transfer', `${p.name} se queda`, message, { important: false });
    return { ok: true, message };
  }
  leaveByClause(w, p, raid);
  return { ok: true, message: `${p.name} se marcha a ${buyer.name}. Cobráis los ${fmtMoney(raid.fee)} de la cláusula.` };
}

function leaveByClause(w: World, p: PlayerRecord, raid: ClauseRaid): void {
  if (w.clubs[raid.clubId]) { executeTransfer(w, raid.clubId, p, raid.fee, raid.salary, 3, 1, 'clausula'); return; }
  sellAbroadFor(w, p, raid);
}
function sellAbroadFor(w: World, p: PlayerRecord, raid: ClauseRaid): void {
  const seller = w.clubs[p.teamId!];
  addFinance(w, seller.id, `Venta de ${p.name} (cláusula)`, raid.fee);
  seller.transferBudget += roundMoney(raid.fee * 0.5);
  logMove(w, p, { kind: 'clausula', from: seller.id, to: raid.clubId, fee: raid.fee, salary: raid.salary, years: 3 });
  seller.starters = seller.starters.filter(id => id !== p.id);
  setTeam(p, null);
  setAbroad(p, { clubId: raid.clubId });
  p.contract = { salary: raid.salary, years: 3 };
  settle(w, p);
  addNews(w, 'transfer', `Venta: ${p.name}`, `${p.name} se marcha a ${clubInfo(w, raid.clubId).name}, que ha pagado su cláusula (${fmtMoney(raid.fee)}). La junta deja la mitad para fichajes.`);
}

function raidsDue(w: World): void {
  for (const r of [...(w.raids ?? [])]) if (w.date > r.until) {
    const n = w.news.find(x => x.id === r.newsId);
    if (n?.decision && !n.decision.resolved) n.decision.resolved = 'expired';
    resolveRaid(w, r, 'none');
  }
}

/** Un jugador muy descontento durante un mes (o un ambicioso que se ha quedado grande) pide salir */
function wantOut(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  for (const p of roster(w, user)) {
    if (p.loan || p.contract?.until || futureOf(w, p.id)) continue;
    if (p.wantsOut) {
      if (p.morale >= 62) {
        delete p.wantsOut;
        addNews(w, 'player', `${p.name} ya no quiere irse`, 'Está otra vez a gusto y retira su petición de salir.', { from: p.name, important: false });
      } else p.morale = Math.max(0, p.morale - 1.5);
      continue;
    }
    if (p.morale >= (has(p, 'ambicioso') || has(p, 'conflictivo') ? 38 : has(p, 'leal') ? 24 : 32)) { delete p.lowSince; continue; }
    p.lowSince ??= w.date;
    if (Date.parse(w.date) - Date.parse(p.lowSince) < 27 * 864e5) continue;
    delete p.lowSince;
    addNews(w, 'player', `${p.name} quiere marcharse`,
      `Lleva más de un mes a disgusto y su agente ha pedido por escrito que le busquéis una salida.`,
      { from: p.name, important: true, links: [{ label: p.name, to: 'jugador/' + p.id }], decision: { type: 'leave', payload: { playerId: p.id }, expires: addDays(w.date, 7), options: [
        { key: 'list', label: 'Ponerlo en el mercado', hint: 'Lo agradece. Las ofertas llegarán al buzón, algo más bajas.' },
        { key: 'talk', label: 'Convencerle de que se quede', hint: 'Depende de vuestra relación. Si sale mal, empeora.' },
        { key: 'refuse', label: 'Negarte: tiene contrato', hint: 'Se queda a la fuerza y el vestuario lo nota.' },
      ] } });
    return;
  }
}

export function answerWantOut(w: World, p: PlayerRecord, option: string, payload: Record<string, string> = {}): string {
  if (option === 'list') {
    p.listed = { since: w.date, warned: false };
    p.wantsOut = w.date;
    p.morale = Math.min(100, p.morale + 8);
    remember(w, p, 'gesto', 3, `${p.name} pidió salir y no le pusiste trabas.`);
    return `${p.name} está en la lista de transferibles. Agradece que no le pongas trabas.`;
  }
  if (option === 'talk') {
    const ok = makeRng(w).chance(clamp(0.35 + (p.rapport - 45) / 90 + (has(p, 'leal') ? 0.25 : 0) - (has(p, 'conflictivo') ? 0.2 : 0), 0.08, 0.9));
    if (ok) { p.morale = Math.min(100, Math.max(48, p.morale + 16)); p.rapport = Math.min(100, p.rapport + 5); return `${p.name} acepta quedarse y darlo todo. Cuida sus minutos.`; }
    p.wantsOut = w.date; p.morale = Math.max(0, p.morale - 4); p.rapport = Math.max(0, p.rapport - 4);
    return `${p.name} no cambia de idea: quiere irse.`;
  }
  remember(w, p, 'gesto', -4, `${p.name} pidió salir y te negaste.`);
  p.wantsOut = w.date;
  p.morale = Math.max(0, p.morale - 8);
  p.rapport = Math.max(0, p.rapport - 12);
  for (const q of roster(w, p.teamId!)) if (q !== p) q.morale = Math.max(0, q.morale - (has(q, 'conflictivo') ? 3 : 1));
  return maybeStrike(w, p, payload) ?? `${p.name} se queda, pero está muy enfadado. Sus compañeros lo han notado.`;
}

// ---------- Contratos temporales y pagos aplazados ----------
function temporaries(w: World): void {
  for (const p of Object.values(w.players)) {
    const c = p.contract;
    if (!c?.until || !p.teamId) continue;
    const mine = p.teamId === w.userClubId;
    if (mine && w.date === addDays(c.until, -5)) {
      addNews(w, 'transfer', `Termina el contrato temporal de ${p.name}`, `Se acaba el ${dm(c.until)}. ${p.stats.gp ? `Ha jugado ${p.stats.gp} partidos.` : 'Aún no ha jugado.'}`,
        { important: true, links: [{ label: p.name, to: `jugador/${p.id}?ver=contrato` }], decision: { type: 'temp', payload: { playerId: p.id }, expires: c.until, options: [
          { key: 'extend', label: 'Ampliarlo hasta final de temporada', hint: `Seguiría cobrando a razón de ${fmtMoney(c.salary)} al año.` },
          { key: 'let', label: 'Dejar que termine', hint: 'Queda libre ese día.' },
        ] } });
    }
    if (w.date < c.until) continue;
    // El de la máquina se queda si el lesionado sigue fuera o si ha convencido
    if (!mine) {
      const list = byLevel(roster(w, p.teamId));
      const still = c.forId && w.players[c.forId]?.teamId === p.teamId && longOut(w.players[c.forId]);
      if (still || list.indexOf(p) < 8) { delete c.until; delete c.forId; continue; }
      letGo(w, p.teamId, p);
      continue;
    }
    logMove(w, p, { kind: 'baja', from: p.teamId, to: null });
    addNews(w, 'transfer', `${p.name} termina su contrato temporal`, 'Queda libre. Gracias por su ayuda estas semanas.', { important: false });
    const club = w.clubs[p.teamId];
    club.starters = club.starters.filter(id => id !== p.id);
    setTeam(p, null); p.contract = null;
    settle(w, p);
  }
}

function payables(w: World): void {
  for (const x of [...(w.payables ?? [])]) if (x.due <= w.date) {
    w.payables = w.payables!.filter(y => y !== x);
    addFinance(w, x.clubId, x.concept, -x.amount);
    if (x.clubId === w.userClubId) addNews(w, 'board', 'Pago aplazado', `Hoy se paga: ${x.concept.toLowerCase()}, ${fmtMoney(x.amount)}.`, { important: false, links: [{ label: 'Ir a finanzas', to: 'finanzas' }] });
  }
}

// ---------- Avisos ----------
function calendarNews(w: World): void {
  if (!w.userClubId || w.phase !== 'regular') return;
  const last = signingDeadline(w), def = defOf(w.clubs[w.userClubId]), all = def.deadline === 'todo';
  if (w.date === addDays(last, -7)) {
    addNews(w, 'transfer', all ? 'Una semana para cerrar la plantilla' : 'Una semana para fichar en la liga', all
      ? `El ${dm(last)} acaba el plazo para inscribir jugadores en ${def.the}. Después no se puede fichar a nadie hasta el verano, tampoco agentes libres.`
      : `El ${dm(last)} es el último día para fichar a jugadores de otros clubes de ${def.the}. Después solo quedan los agentes libres y los de otras ligas.`,
      { important: all, links: [{ label: 'Ir al mercado', to: all ? 'mercado' : 'mercado?tab=contract' }] });
  }
  if (w.date === addDays(last, 1)) {
    const here = (id?: string | null) => !!id && !!w.clubs[id] && leagueIdOf(w, id) === def.id;
    const l = (w.moves ?? []).filter(m => m.season === w.season && m.date > `${w.season}-09-20` && here(m.to) && m.kind !== 'renovacion');
    addNews(w, 'transfer', all ? `Se cierran las inscripciones en ${def.the}` : 'Se cierran los cambios entre clubes de la liga', `Desde que empezó la liga ha habido ${l.length} incorporaciones, ${l.filter(m => here(m.from)).length} de ellas entre clubes de ${def.the}.`,
      { important: false, links: [{ label: 'Ver los movimientos', to: 'mercado?tab=news' }] });
  }
}

/** Cada dos semanas, la dirección deportiva propone nombres si hay un puesto flojo o una baja larga */
function recommendations(w: World, rng: Rng): void {
  const user = w.userClubId;
  const day = w.date.slice(8);
  if (!user || !(day === '03' || day === '17') || (w.phase === 'regular' && w.date > signingDeadline(w))) return;
  const c = w.clubs[user];
  if (roster(w, user).length >= rosterMax(w, user) - 1) return;
  const need = clubNeed(w, c) ?? null;
  if (!need || (need.why === 'oportunidad' && !rng.chance(0.4))) return;
  const list = targets(w, c, { ...need, bar: need.bar - 2 }).filter(t => !(w.negotiations ?? []).some(n => n.playerId === t.p.id)).slice(0, 3);
  if (list.length < 2) return;
  const hurt = need.forId ? w.players[need.forId]?.name : null;
  addNews(w, 'transfer', hurt ? `Tres recambios para ${hurt}`.replace('Tres', list.length === 3 ? 'Tres' : 'Dos') : `${list.length === 3 ? 'Tres' : 'Dos'} nombres para reforzar el equipo`,
    `${hurt ? 'Su baja va para largo.' : `Creemos que nos hace falta ${POS_NAME[need.pos]}.`} ` + list.map(t => {
      const at = whereIs(t.p);
      return `${t.p.name} (${t.p.age} años, ${at ? clubInfo(w, at).name : 'libre'}, unos ${fmtMoney(t.salary)} al año${t.fee ? ` y ${fmtMoney(t.fee)} de traspaso` : ''})`;
    }).join('; ') + '.',
    { important: false, links: [...list.map(t => ({ label: t.p.name, to: 'jugador/' + t.p.id })), { label: 'Ver más en el mercado', to: `mercado?pos=${need.pos}` }] });
}
