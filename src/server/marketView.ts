// Vistas del mercado que rodean a un fichaje: lo que piensa el jugador, el interés público, la próxima temporada y las cesiones.
import { clubInfo } from '../game/competitions.js';
import { breakCost, futureOptions, nextSeason, seasonName } from '../game/futures.js';
import { lendIssue, lendOpening, loanQuote, loanTargets, loanText, recallIssue } from '../game/loans.js';
import { releaseClause } from '../game/market.js';
import type { Courtship, PlayerRecord, World } from '../game/model.js';
import { activeNegotiation, futureAsk, ROLE_INFO, ROLES } from '../game/negotiation.js';
import { courtIssue, notForSale, pullLabel, pullOf, pushIssue, relationLabel, relationWith } from '../game/pressure.js';
import { portraitUrl } from '../game/portraits.js';
import { recentMpg } from '../game/roles.js';
import { knowledgeOf } from '../game/scouting.js';
import { lentBy, roster } from '../game/world.js';

const POS = ['', 'B', 'E', 'A', 'AP', 'P'];
const STAGE: Record<Courtship['stage'], string> = {
  anunciado: 'Interés público: falta saber qué dice él', halagado: 'Se deja querer, pero no da el paso', presiona: 'Ha pedido salir y su club se resiste',
  rebelde: 'En rebeldía: no entrena para forzar su salida', vendible: 'Su club acepta venderlo',
};
const mini = (w: World, p: PlayerRecord) => {
  const at = p.teamId ?? p.abroad?.clubId ?? null;
  return { id: p.id, name: p.name, pos: POS[p.position], age: p.age, portrait: portraitUrl(w, p), team: at ? clubInfo(w, at).name : null };
};
const courtView = (w: World, c: Courtship) => ({
  stage: c.stage, label: STAGE[c.stage], next: c.next, heat: Math.round(c.heat), refusals: c.refusals, price: c.price ?? null, rebel: !!c.rebel,
  push: pushIssue(w, c), log: [...c.log].reverse(),
});

/** Todo lo que se puede hacer para fichar, ceder o recuperar a un jugador */
export function approachView(w: World, p: PlayerRecord) {
  const user = w.userClubId!, home = p.teamId ?? p.abroad?.clubId ?? null, own = home === user || p.loan?.from === user;
  const c = (w.courtships ?? []).find(x => x.playerId === p.id), next = nextSeason(w, user);
  const roles = ROLES.map(k => ({ key: k, label: ROLE_INFO[k].label, minutes: ROLE_INFO[k].minutes }));
  const base = { roles, nextSeason: seasonName(w.season + 1), nextWages: next.wages, nextPlayers: next.players, salaryBudget: w.clubs[user].salaryBudget, transferBudget: w.clubs[user].transferBudget, salary: p.contract?.salary ?? 0 };
  const signedWith = (w.futures ?? []).find(f => f.playerId === p.id);
  const signed = signedWith ? { id: signedWith.id, mine: signedWith.clubId === user, club: clubInfo(w, signedWith.clubId).name, season: seasonName(signedWith.season), salary: signedWith.salary, years: signedWith.years, fee: signedWith.fee ?? 0, breakCost: breakCost(signedWith) } : null;
  const loan = p.loan ? { out: p.loan.from === user, text: loanText(p.loan.deal, p.loan.from === user ? 'dueño' : 'destino'), recall: p.loan.from === user ? recallIssue(w, p) : null, club: clubInfo(w, p.loan.from === user ? p.teamId! : p.loan.from).name } : null;
  if (own || !home) {
    const issue = own && !p.loan ? lendIssue(w, p) : 'x', list = own && !issue ? loanTargets(w, p) : [];
    // El que juega cedido contigo: si acaba contrato con su club, lo puedes fichar para la próxima temporada
    const f = own && p.loan && p.loan.from !== user && !signed ? futureOptions(w, p) : null;
    return { ...base, own: true, signed, loan, future: f && { kind: f.kind, why: f.why ?? null, ask: f.kind === 'traspaso' ? futureAsk(w, p) : null, clause: releaseClause(p, w), option: p.loan!.deal?.buy?.kind === 'opcion' ? p.loan!.deal.buy.price : null }, lend: own && !p.loan ? { issue, targets: list.filter(t => t.accepts).map(t => ({ ...t, opening: lendOpening(w, p, t) })), refused: list.filter(t => !t.accepts).length } : null };
  }
  const known = knowledgeOf(w, p) >= 60, pull = pullOf(w, p, user), f = futureOptions(w, p), rel = relationWith(w, home), quote = loanQuote(w, p);
  return {
    ...base, own: false, signed, loan,
    club: clubInfo(w, home).name, relation: { value: rel, label: relationLabel(rel) },
    pull: { value: pull.value, label: pull.refuse ?? pullLabel(pull.value), refuse: !!pull.refuse, factors: pull.factors.filter(x => known || x.key !== 'caracter'), known },
    closed: notForSale(w, p), clause: releaseClause(p, w),
    courtship: c ? courtView(w, c) : null, courtIssue: c ? null : courtIssue(w, p),
    future: { kind: f.kind, why: f.why ?? null, from: f.from ?? null, interest: !!f.interest, ask: f.kind === 'traspaso' && known ? futureAsk(w, p) : null },
    ask: { ok: quote.ok, why: quote.why ?? null, terms: quote.terms, value: known ? quote.value : null },
  };
}

/** La mesa de trabajo: lo que tienes a medias en el mercado, además de las negociaciones */
export function deskView(w: World) {
  const user = w.userClubId!, P = (id: string) => w.players[id];
  const loanRow = (p: PlayerRecord, out: boolean) => ({
    player: mini(w, p), club: clubInfo(w, out ? p.teamId ?? p.abroad!.clubId : p.loan!.from).name, text: loanText(p.loan!.deal, out ? 'dueño' : 'destino'),
    minutes: p.recentMin?.length || !p.loan!.deal ? Math.round(recentMpg(p) * 10) / 10 : null, promised: p.loan!.deal ? ROLE_INFO[p.loan!.deal.role].minutes : null, broken: p.loan!.deal?.broken ?? 0,
    recall: out ? recallIssue(w, p) : null, sign: out || activeNegotiation(w, p.id) ? null : futureOptions(w, p).kind,
  });
  const next = nextSeason(w, user);
  return {
    courtships: (w.courtships ?? []).filter(c => P(c.playerId)).map(c => ({ ...courtView(w, c), player: mini(w, P(c.playerId)), club: clubInfo(w, c.clubId).name, pull: pullLabel(pullOf(w, P(c.playerId), user).value) })),
    futures: (w.futures ?? []).filter(f => P(f.playerId) && f.clubId === user).map(f => ({ here: P(f.playerId).teamId === user, id: f.id, player: mini(w, P(f.playerId)), salary: f.salary, years: f.years, fee: f.fee ?? 0, pending: (w.payables ?? []).find(x => x.id === f.payId)?.amount ?? 0, breakCost: breakCost(f) })),
    leaving: (w.futures ?? []).filter(f => P(f.playerId) && f.from === user && f.clubId !== user).map(f => ({ player: mini(w, P(f.playerId)), club: clubInfo(w, f.clubId).name })),
    poaches: (w.poaches ?? []).filter(x => P(x.playerId)?.teamId === user).map(x => ({ player: mini(w, P(x.playerId)), club: clubInfo(w, x.clubId).name, salary: x.salary, until: x.until })),
    interest: Object.keys(w.summerInterest ?? {}).filter(id => P(id) && !activeNegotiation(w, id)).map(id => { const o = futureOptions(w, P(id)); return { player: mini(w, P(id)), ready: !!o.kind, why: o.why ?? null, pull: pullLabel(pullOf(w, P(id), user).value) }; }),
    loansOut: lentBy(w, user).filter(p => p.teamId || p.abroad).map(p => loanRow(p, true)),
    loansIn: roster(w, user).filter(p => p.loan).map(p => loanRow(p, false)),
    relations: Object.entries(w.clubRelations ?? {}).filter(([id, v]) => v <= -12 && (w.clubs[id] || w.foreign?.clubs[id])).map(([id, v]) => ({ club: clubInfo(w, id).name, label: relationLabel(v), value: v })).sort((a, b) => a.value - b.value),
    next: { season: seasonName(w.season + 1), players: next.players, wages: next.wages, ext: next.ext },
  };
}
