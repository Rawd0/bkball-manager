// Fichajes para la temporada siguiente.
//
//  - Desde el 1 de enero se puede negociar con quien acaba contrato en junio y firmarle sin pagar traspaso: termina la temporada
//    en su club y llega en verano. Antes de esa fecha puedes decirle que te interesa: esperará algo más antes de renovar.
//  - Con quien tiene más contrato se puede pactar un traspaso para el verano. Se paga una cuarta parte al firmar y el resto al llegar, en agosto.
//  - A un cedido en tu equipo se le ficha igual: gratis si acaba contrato con su club o pactando el traspaso con su dueño.
//  - Cuentan para la plantilla, los cupos y los sueldos de la próxima temporada, no para los de esta.
//  - A los tuyos que acaban contrato también les llegan ofertas desde enero.
import { overall } from '../engine/engine.js';
import { clubInfo } from './competitions.js';
import { addDays } from './dates.js';
import { signingsBlocked } from './finance.js';
import { defOf } from './leagues.js';
import { defaultClause, settle } from './market.js';
import type { FutureDeal, PlayerRecord, World } from './model.js';
import { logMove, maxNonEu, refusesDivision, rosterMax } from './moves.js';
import { activeNegotiation, ROLE_INFO, type Negotiation, type Terms } from './negotiation.js';
import { has } from './personality.js';
import { addPress } from './press.js';
import { courtshipSigned, pullOf } from './pressure.js';
import { setAbroad, setTeam } from './rosters.js';
import { interestIn } from './transfers.js';
import { addFinance, addNews, fmtMoney, lentBy, licenseOf, makeRng, marketSalary, nextId, roster, roundMoney } from './world.js';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** Club con el que tiene contrato: el de un cedido es su dueño, no donde juega */
export const ownerOf = (p: PlayerRecord): string | null => p.loan?.from ?? p.teamId ?? p.abroad?.clubId ?? null;
export const seasonName = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
/** Parte del traspaso que se paga al firmar */
export const DOWN = 0.25;

export const futureOf = (w: World, playerId: string): FutureDeal | undefined => (w.futures ?? []).find(f => f.playerId === playerId);
/** Primer día en el que se puede firmar a quien acaba contrato */
export const freeSigningDate = (w: World) => `${w.season + 1}-01-01`;
const ending = (p: PlayerRecord) => !!p.contract && p.contract.years === 1 && !p.contract.until && !p.contract.optionExercised;

// ---------- La próxima temporada ----------
/** Quién seguirá en un club la temporada que viene, con los fichajes ya cerrados, y lo que cobrarán */
export function nextSeason(w: World, clubId: string) {
  const gone = new Set((w.futures ?? []).filter(f => f.clubId !== clubId).map(f => f.playerId));
  const stay = [...roster(w, clubId).filter(p => !p.loan), ...lentBy(w, clubId)].filter(p => p.contract && !p.contract.until && (p.contract.years > 1 || p.contract.optionExercised) && !gone.has(p.id));
  const come = (w.futures ?? []).filter(f => f.clubId === clubId && w.players[f.playerId]);
  const ext = stay.filter(p => licenseOf(p) === 'EXT').length + come.filter(f => licenseOf(w.players[f.playerId]) === 'EXT').length;
  return {
    stay, come, players: stay.length + come.length, ext,
    wages: Math.round(stay.reduce((s, p) => s + p.contract!.salary, 0) + come.reduce((s, f) => s + f.salary, 0)),
    pending: come.reduce((s, f) => s + (f.payId ? (w.payables ?? []).find(x => x.id === f.payId)?.amount ?? 0 : 0), 0),
  };
}

/** Qué se puede hacer con él de cara al verano */
export function futureOptions(w: World, p: PlayerRecord): { kind: 'libre' | 'traspaso' | null; why?: string; from?: string; interest?: string | null; signed?: FutureDeal } {
  const user = w.userClubId!, signed = futureOf(w, p.id), home = ownerOf(p);
  if (signed) return { kind: null, signed, why: signed.clubId === user ? undefined : `Ya ha firmado con ${clubInfo(w, signed.clubId).name} para la próxima temporada.` };
  if (!home || home === user) return { kind: null, why: 'No hace falta.' };
  if (p.youth) return { kind: null, why: 'Es del filial de su club: quedará libre si no le suben.' };
  if (p.contract?.until) return { kind: null, why: 'Tiene un contrato temporal: quedará libre antes.' };
  // El que tienes cedido con obligación de compra ya va a ser tuyo
  if (p.teamId === user && p.loan?.deal?.buy?.kind === 'obligacion') return { kind: null, why: 'Al acabar la cesión se cumple la obligación de compra: será tuyo.' };
  const interest = w.summerInterest?.[p.id] ?? null;
  if (ending(p)) return w.date >= freeSigningDate(w) ? { kind: 'libre', interest } : { kind: null, from: freeSigningDate(w), interest, why: `Acaba contrato en junio. Podrás negociar con él desde el ${dm(freeSigningDate(w))}, sin pagar traspaso.` };
  if (p.loan) return p.teamId === user ? { kind: 'traspaso', interest } : { kind: null, why: 'Está cedido y tiene contrato con su club.' };
  if (w.phase === 'preseason') return { kind: null, interest, why: 'En pretemporada puedes ficharle ya mismo.' };
  return { kind: 'traspaso', interest };
}

/** Decirle que te interesa para el verano, antes de poder negociar */
export function markInterest(w: World, playerId: string, on: boolean): { ok: boolean; message: string } {
  const p = w.players[playerId], list = (w.summerInterest ??= {});
  if (!p) return { ok: false, message: 'Jugador no encontrado.' };
  if (!on) { delete list[playerId]; return { ok: true, message: `Le dices a su agente que ya no cuentas con ${p.name}.` }; }
  const o = futureOptions(w, p);
  if (o.signed || (!o.kind && !o.from)) return { ok: false, message: o.why ?? 'No es posible.' };
  if (Object.keys(list).length >= 8) return { ok: false, message: 'Ya has hablado con ocho jugadores para el verano: tu palabra perdería valor.' };
  list[playerId] = w.date;
  const v = pullOf(w, p, w.userClubId!).value;
  return { ok: true, message: `El agente de ${p.name} ya sabe que cuentas con él para la próxima temporada. ${v >= 55 ? 'Le ilusiona la idea: esperará tu oferta.' : v >= 35 ? 'Lo tendrá en cuenta antes de renovar.' : 'Escucha por educación: ahora mismo no le atrae mucho.'} Te avisaremos cuando puedas negociar.` };
}

/** Lo que impide firmarle para la próxima temporada (null: cabe) */
export function futureProblem(w: World, p: PlayerRecord, salary: number, fee: number, bonus: number): string | null {
  const user = w.userClubId!, c = w.clubs[user], n = nextSeason(w, user);
  const blocked = signingsBlocked(w, user);
  if (blocked) return blocked;
  if (n.players >= rosterMax(w, user)) return `Para la próxima temporada ya tienes ${n.players} jugadores comprometidos, el máximo.`;
  if (licenseOf(p) === 'EXT' && n.ext >= maxNonEu(w, user)) return `Para la próxima temporada ya tienes ${n.ext} extracomunitarios, el máximo de la liga.`;
  if (n.wages + salary > c.salaryBudget) return `Para la próxima temporada ya hay ${fmtMoney(n.wages)} en sueldos comprometidos: con este pasarías de la masa salarial que permite la junta (${fmtMoney(c.salaryBudget)}).`;
  if (fee + bonus + n.pending > c.transferBudget) return `Entre el traspaso${bonus ? ', la prima' : ''} y lo que ya tienes pendiente para agosto pasarías de tu presupuesto de fichajes (${fmtMoney(c.transferBudget)}).`;
  return null;
}

/** Se cierra el acuerdo: el jugador llega en verano */
export function signFuture(w: World, p: PlayerRecord, n: Negotiation, t: Terms): FutureDeal {
  const user = w.userClubId!, home = clubInfo(w, ownerOf(p)!), fee = n.fee ?? 0, c = w.clubs[user];
  const down = roundMoney(fee * DOWN), rest = fee - down + t.signingBonus;
  const f: FutureDeal = {
    id: nextId(w, 'fu'), playerId: p.id, clubId: user, from: ownerOf(p), signed: w.date, season: w.season + 1, kind: fee ? 'traspaso' : 'libre',
    salary: t.salary, years: t.years, role: t.role, option: t.option, clause: t.clause,
    ...(t.bonusPlayoffs ? { bonusPlayoffs: t.bonusPlayoffs } : {}), ...(t.bonusTitle ? { bonusTitle: t.bonusTitle } : {}),
    ...(fee ? { fee } : {}), ...(t.signingBonus ? { signingBonus: t.signingBonus } : {}),
  };
  if (down) {
    addFinance(w, user, `Traspaso de ${p.name} para la próxima temporada (primer pago)`, -down);
    c.transferBudget = Math.max(0, c.transferBudget - down);
    const seller = ownerOf(p);
    if (seller && w.clubs[seller]) addFinance(w, seller, `Venta de ${p.name} a ${c.short} para la próxima temporada`, fee);
  }
  if (rest) {
    f.payId = nextId(w, 'pg');
    (w.payables ??= []).push({ id: f.payId, clubId: user, concept: fee ? `Traspaso de ${p.name} (resto${t.signingBonus ? ' y prima' : ''})` : `Prima de fichaje de ${p.name}`, amount: rest, due: `${w.season + 1}-08-25` });
  }
  (w.futures ??= []).push(f);
  delete w.summerInterest?.[p.id];
  courtshipSigned(w, p);
  addNews(w, 'transfer', `Fichaje para la ${seasonName(f.season)}: ${p.name}`, `Firma por ${t.years} ${t.years === 1 ? 'temporada' : 'temporadas'} como ${ROLE_INFO[t.role].label.toLowerCase()}, a ${fmtMoney(t.salary)} al año${fee ? `, y ${home.name} cobra ${fmtMoney(fee)}` : ', sin traspaso'}. ${p.teamId === user ? 'Hasta junio sigue cedido contigo' : `Hasta junio sigue en ${home.name}`}.`,
    { important: false, links: [{ label: p.name, to: 'jugador/' + p.id }, { label: 'Tus operaciones', to: 'mercado?tab=deals' }] });
  addPress(w, { tag: 'mercado', clubId: user, playerId: p.id, headline: `${p.name} jugará en ${c.name} la próxima temporada`, body: p.teamId === user ? `Ya estaba allí, cedido por ${home.name}.` : `Terminará esta en ${home.name}.` });
  return f;
}

/** Un acuerdo que ya no se puede cumplir */
function voidFuture(w: World, f: FutureDeal, why: string): void {
  w.futures = (w.futures ?? []).filter(x => x !== f);
  if (f.payId) w.payables = (w.payables ?? []).filter(x => x.id !== f.payId);
  if (f.clubId === w.userClubId) addNews(w, 'transfer', `No llegará ${w.players[f.playerId]?.name ?? 'el fichaje pactado'}`, why, { important: true, links: [{ label: 'Tus operaciones', to: 'mercado?tab=deals' }] });
}
/** Cambia de club antes de tiempo: el acuerdo para el verano deja de valer */
export function movedBeforeJoining(w: World, p: PlayerRecord): void {
  const f = futureOf(w, p.id);
  if (!f || !ownerOf(p) || ownerOf(p) === f.from || p.teamId === f.from) return;
  voidFuture(w, f, `Ha cambiado de club y el acuerdo para la próxima temporada queda sin efecto. No pagas nada más.`);
}

/** Romper un acuerdo: cuesta un cuarto de su sueldo anual y lo ya pagado no vuelve */
export const breakCost = (f: FutureDeal) => roundMoney(f.salary * 0.25);
export function breakFuture(w: World, id: string): { ok: boolean; message: string } {
  const f = (w.futures ?? []).find(x => x.id === id && x.clubId === w.userClubId), p = f && w.players[f.playerId];
  if (!f || !p) return { ok: false, message: 'Ese acuerdo ya no existe.' };
  const cost = breakCost(f);
  w.futures = w.futures!.filter(x => x !== f);
  if (f.payId) w.payables = (w.payables ?? []).filter(x => x.id !== f.payId);
  addFinance(w, f.clubId, `Indemnización a ${p.name} por romper el acuerdo`, -cost);
  return { ok: true, message: `Rompes el acuerdo con ${p.name}. Le pagas ${fmtMoney(cost)}${f.fee ? ' y lo adelantado a su club no vuelve' : ''}.` };
}

// ---------- Verano ----------
/** Los que habían firmado para esta temporada cambian de club. Va antes de que venzan los contratos de los extranjeros */
export function joinFutures(w: World): void {
  for (const f of w.futures ?? []) {
    const p = w.players[f.playerId];
    if (!p || (!w.clubs[f.clubId] && !w.foreign?.clubs[f.clubId])) {
      if (f.payId) w.payables = (w.payables ?? []).filter(x => x.id !== f.payId);
      if (!p && f.clubId === w.userClubId) addNews(w, 'transfer', 'Un fichaje que no llegará', 'El jugador que habías firmado para esta temporada se ha retirado. No pagas nada más.', { important: true });
      continue;
    }
    const from = ownerOf(p), old = from ? w.clubs[from] : undefined, mine = f.clubId === w.userClubId;
    logMove(w, p, { kind: f.kind === 'traspaso' ? 'traspaso' : 'fichaje', from, to: f.clubId, fee: f.fee, salary: f.salary, years: f.years });
    if (old) old.starters = old.starters.filter(id => id !== p.id);
    if (w.clubs[f.clubId]) { setAbroad(p, undefined); setTeam(p, f.clubId); } else { setTeam(p, null); setAbroad(p, { clubId: f.clubId }); }
    p.contract = { salary: f.salary, years: f.years, role: f.role, option: f.option, bonusPlayoffs: f.bonusPlayoffs, bonusTitle: f.bonusTitle, clause: f.clause ?? defaultClause(p, f.salary, f.years, w), signedOn: `${f.season}-08-20` };
    p.morale = 80;
    settle(w, p);
    if (mine) {
      (w.knowledge ??= {})[p.id] = 100;
      addNews(w, 'transfer', `Ya es tuyo ${p.name}`, `${from ? `Viene de ${clubInfo(w, from).name}` : 'Se incorpora'}, como habíais firmado el ${dm(f.signed)}.`, { important: false, links: [{ label: p.name, to: 'jugador/' + p.id }] });
    } else if (from && from === w.userClubId) addNews(w, 'transfer', `${p.name} se va a ${clubInfo(w, f.clubId).name}`, 'Se marcha libre al acabar su contrato, como había firmado.', { important: false });
  }
  w.futures = []; w.poaches = []; w.summerInterest = {};
}
/** Si el club ha bajado, los que habían firmado y no quieren jugar en esa división quedan libres */
export function relegationBreak(w: World, before: Set<string>): void {
  const user = w.userClubId;
  if (!user || !w.clubs[user]) return;
  for (const p of roster(w, user)) {
    if (!before.has(p.id) || !refusesDivision(w, p, user)) continue;
    logMove(w, p, { kind: 'baja', from: user, to: null });
    w.payables = (w.payables ?? []).filter(x => !(x.clubId === user && x.concept.includes(p.name) && x.due >= `${w.season}-08-20`));
    setTeam(p, null); p.contract = null;
    settle(w, p);
    addNews(w, 'transfer', `${p.name} no vendrá`, `Había firmado contigo, pero no quiere jugar en ${defOf(w.clubs[user]).the}: el descenso rompe el acuerdo.`, { important: true });
  }
}

// ---------- Cada día ----------
export function futuresDaily(w: World): void {
  const user = w.userClubId;
  if (!user || w.phase === 'preseason') return;
  if (w.date === freeSigningDate(w)) {
    const mine = Object.keys(w.summerInterest ?? {}).map(id => w.players[id]).filter(p => p && ending(p) && !futureOf(w, p.id));
    if (mine.length) addNews(w, 'transfer', mine.length === 1 ? `Ya puedes negociar con ${mine[0].name}` : 'Ya puedes negociar para la próxima temporada',
      `Acaba${mine.length > 1 ? 'n' : ''} contrato en junio y desde hoy puede${mine.length > 1 ? 'n' : ''} firmar por otro club: ${mine.map(p => p.name).join(', ')}. Otros equipos también llamarán.`,
      { important: true, links: mine.slice(0, 4).map(p => ({ label: p.name, to: `jugador/${p.id}?ver=contrato` })) });
    const here = roster(w, user).filter(p => ending(p) && p.loan && futureOptions(w, p).kind === 'libre' && !mine.includes(p));
    if (here.length) addNews(w, 'transfer', here.length === 1 ? `${here[0].name}, cedido contigo, ya puede firmar para la próxima temporada` : 'Tus cedidos que acaban contrato ya pueden firmar',
      `Acaba${here.length > 1 ? 'n' : ''} contrato con su club en junio: ${here.map(p => p.name).join(', ')}. Desde hoy puedes negociar para que siga${here.length > 1 ? 'n' : ''} contigo, sin pagar traspaso.`,
      { important: true, links: here.slice(0, 4).map(p => ({ label: p.name, to: `jugador/${p.id}?ver=contrato` })) });
    const own = roster(w, user).filter(p => ending(p) && !p.loan);
    if (own.length) addNews(w, 'transfer', 'Los tuyos que acaban contrato ya pueden firmar por otros', `Desde hoy cualquier club puede negociar con ellos para la próxima temporada: ${own.map(p => p.name).join(', ')}. Si quieres que sigan, no lo dejes para el final.`,
      { important: false, links: own.slice(0, 4).map(p => ({ label: p.name, to: `jugador/${p.id}?ver=contrato` })) });
  }
  for (const id of Object.keys(w.summerInterest ?? {})) {
    const p = w.players[id];
    if (!p || ownerOf(p) === user || (!ownerOf(p) && w.phase !== 'offseason')) delete w.summerInterest![id];
    else if (p.contract && p.contract.years > 1 && w.moves?.some(m => m.playerId === id && m.kind === 'renovacion' && m.date >= w.summerInterest![id])) {
      delete w.summerInterest![id];
      addNews(w, 'transfer', `${p.name} renueva con su club`, `No ha querido esperar a tu oferta y sigue en ${clubInfo(w, ownerOf(p)!).name}. Si aún lo quieres, tendrás que pagar traspaso.`, { important: false, links: [{ label: p.name, to: 'jugador/' + p.id }] });
    }
  }
  poachers(w);
}

/** Desde enero, otros clubes negocian con los tuyos que acaban contrato */
function poachers(w: World): void {
  const user = w.userClubId!, rng = makeRng(w);
  for (const x of [...(w.poaches ?? [])]) {
    const p = w.players[x.playerId];
    if (!p || p.teamId !== user || !ending(p) || futureOf(w, p.id)) { w.poaches = w.poaches!.filter(y => y !== x); continue; }
    if (w.date < x.until) continue;
    // Si estáis negociando, espera a ver cómo acaba
    if (activeNegotiation(w, p.id)?.kind === 'renew') { x.until = addDays(w.date, 5); continue; }
    w.poaches = w.poaches!.filter(y => y !== x);
    const pull = pullOf(w, p, x.clubId).value, club = clubInfo(w, x.clubId);
    if (rng.chance(clamp(0.35 + (pull - 45) / 90 + (60 - p.morale) / 160 - (has(p, 'leal') ? 0.25 : 0) - (p.rapport - 60) / 200, 0.08, 0.9))) {
      (w.futures ??= []).push({ id: nextId(w, 'fu'), playerId: p.id, clubId: x.clubId, from: user, signed: w.date, season: w.season + 1, kind: 'libre', salary: x.salary, years: p.age >= 32 ? 1 : 2, role: 'titular' });
      addNews(w, 'transfer', `${p.name} firma con ${club.name} para la próxima temporada`, `Acaba contrato en junio y se irá libre. Hasta entonces sigue a tus órdenes.`, { important: true, links: [{ label: p.name, to: 'jugador/' + p.id }, { label: 'Buscar recambio', to: `mercado?tab=contract&pos=${p.position}` }] });
      addPress(w, { tag: 'mercado', clubId: w.clubs[x.clubId] ? x.clubId : undefined, playerId: p.id, headline: `${p.name} será jugador de ${club.name}`, body: `Dejará ${w.clubs[user].name} en junio, cuando termine su contrato.` });
    } else addNews(w, 'transfer', `${p.name} no firma con ${club.name}`, 'Han hablado, pero no hay acuerdo. Sigue sin equipo para la próxima temporada: aún puedes renovarle.', { important: false, links: [{ label: `Renovar a ${p.name}`, to: 'jugador/' + p.id }] });
  }
  if (w.date < freeSigningDate(w) || w.phase === 'offseason' || new Date(w.date + 'T12:00:00Z').getUTCDay() !== 2 || (w.poaches ?? []).length >= 2) return;
  for (const p of roster(w, user).filter(q => ending(q) && !q.loan && !(q.contract!.option === 'club') && !futureOf(w, q.id) && !(w.poaches ?? []).some(x => x.playerId === q.id)).sort((a, b) => overall(b) - overall(a)).slice(0, 8)) {
    const list = interestIn(w, p, true).map(x => ({ ...x, pull: pullOf(w, p, x.clubId).value })).filter(x => x.pull >= 30).sort((a, b) => b.pull - a.pull);
    if (!list.length || !rng.chance(0.07 + list[0].score * 0.09)) continue;
    const b = list[Math.min(list.length - 1, rng.int(0, 2))], salary = roundMoney(Math.max(p.contract!.salary, marketSalary(p, w)) * rng.range(1, 1.2)), until = addDays(w.date, rng.int(12, 20));
    (w.poaches ??= []).push({ playerId: p.id, clubId: b.clubId, until, salary });
    addNews(w, 'transfer', `${b.name} negocia con ${p.name} para el verano`, `Acaba contrato en junio y puede firmar ya por ellos: le ofrecen unos ${fmtMoney(salary)} al año. Si quieres que siga, habla con su agente antes del ${dm(until)}.`,
      { important: true, links: [{ label: `Renovar a ${p.name}`, to: 'jugador/' + p.id }] });
    return;
  }
}

/** Otro club se adelanta en una negociación tuya para el verano */
export function rivalSignsFuture(w: World, p: PlayerRecord, clubId: string, salary: number): void {
  (w.futures ??= []).push({ id: nextId(w, 'fu'), playerId: p.id, clubId, from: ownerOf(p), signed: w.date, season: w.season + 1, kind: 'libre', salary, years: p.age >= 32 ? 1 : 2 });
  const club = clubInfo(w, clubId);
  addNews(w, 'transfer', `${p.name} firma con ${club.name} para la próxima temporada`, 'Había más de un club en la puja y han sido los más rápidos.', { important: true, links: [{ label: p.name, to: 'jugador/' + p.id }] });
  addPress(w, { tag: 'mercado', clubId: w.clubs[clubId] ? clubId : undefined, playerId: p.id, headline: `${p.name} será jugador de ${club.name}`, body: 'Firma ya para la próxima temporada.' });
}
