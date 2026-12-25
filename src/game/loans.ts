// Cesiones de jugadores de otros clubes hasta final de temporada: piden minutos que en su club no tienen.
import { setAbroad, setTeam } from './rosters.js';
import { signingsBlocked } from './finance.js';
import { overall } from '../engine/engine.js';
import { abroadRoster } from './abroad.js';
import { clubInfo } from './competitions.js';
import { settle } from './market.js';
import type { PlayerRecord, World } from './model.js';
import { canInscribe, inscriptions, logMove, MAX_INSCRIPTIONS, maxNonEu, refusesDivision, rosterMax, windowClosed } from './moves.js';
import { addFinance, addNews, autoStarters, fmtMoney, licenseOf, nonEuCount, payroll, roster, roundMoney } from './world.js';

/** ¿Se puede pedir cedido? Condiciones y precio, o el motivo por el que no */
export function loanQuote(w: World, p: PlayerRecord): { ok: boolean; why?: string; fee: number; salary: number } {
  const user = w.userClubId!, salary = p.contract?.salary ?? 0;
  const fee = roundMoney(Math.max(15_000, salary * (p.age <= 23 ? 0.08 : 0.15)));
  const no = (why: string) => ({ ok: false, why, fee, salary });
  if ((!p.teamId && !p.abroad) || p.teamId === user || p.youth || p.loan || p.contract?.until) return no('No se puede pedir cedido.');
  if (w.phase === 'playoffs' || w.phase === 'offseason') return no('Las cesiones se piden con la temporada en marcha o en pretemporada.');
  const shut = windowClosed(w, user, p);
  if (shut) return no(shut);
  // Los jóvenes sí bajan de categoría para jugar
  const proud = p.age > 23 ? refusesDivision(w, p, user) : null;
  if (proud) return no(proud);
  const club = clubInfo(w, p.teamId ?? p.abroad!.clubId).name;
  const mates = (p.teamId ? roster(w, p.teamId) : abroadRoster(w, p.abroad!.clubId)).sort((a, b) => overall(b) - overall(a));
  const rank = mates.findIndex(x => x.id === p.id);
  if (rank < (p.age <= 23 ? 6 : 8)) return no(`${club} cuenta con él: es de los ${rank < 5 ? 'cinco' : 'ocho'} primeros de su rotación.`);
  if (mates.length <= 11) return no(`${club} se quedaría corto de jugadores.`);
  const mine = roster(w, user).filter(x => overall(x) > overall(p)).length;
  if (mine >= 10) return no('No vendría: contigo jugaría menos que ahora.');
  if (p.injury && p.injury.daysLeft > 21) return no('Está lesionado.');
  return { ok: true, fee, salary };
}

export function loanIn(w: World, playerId: string): { ok: boolean; message: string } {
  const p = w.players[playerId], user = w.userClubId;
  if (!p || !user) return { ok: false, message: 'Jugador no encontrado.' };
  const q = loanQuote(w, p), c = w.clubs[user];
  if (!q.ok) return { ok: false, message: q.why! };
  const blocked = signingsBlocked(w, user);
  if (blocked) return { ok: false, message: blocked };
  const max = rosterMax(w, user), ext = maxNonEu(w, user);
  if (roster(w, user).length >= max) return { ok: false, message: `La plantilla ya tiene ${max} jugadores.` };
  if (!canInscribe(w, user, p.id)) return { ok: false, message: `Has llegado al máximo de ${MAX_INSCRIPTIONS} jugadores inscritos esta temporada.` };
  if (licenseOf(p) === 'EXT' && nonEuCount(w, user) >= ext) return { ok: false, message: `Ya tienes ${ext} extracomunitarios.` };
  if (payroll(w, user) + q.salary > c.salaryBudget) return { ok: false, message: `Su sueldo (${fmtMoney(q.salary)}) no cabe en la masa salarial que permite la junta.` };
  if (q.fee > c.transferBudget) return { ok: false, message: `El precio de la cesión (${fmtMoney(q.fee)}) supera tu presupuesto de fichajes (${fmtMoney(c.transferBudget)}).` };
  const from = p.teamId ?? p.abroad!.clubId;
  inscriptions(w, user);
  addFinance(w, user, `Traspaso: cesión de ${p.name}`, -q.fee);
  c.transferBudget = Math.max(0, c.transferBudget - q.fee);
  const seller = w.clubs[from];
  if (seller) {
    inscriptions(w, from);
    addFinance(w, from, `Venta de la cesión de ${p.name}`, q.fee);
    seller.starters = seller.starters.filter(id => id !== p.id);
    if (seller.starters.length < 5) seller.starters = autoStarters(w, from);
  }
  logMove(w, p, { kind: 'cesion', from, to: user, fee: q.fee, salary: q.salary });
  p.loan = { from, until: w.season };
  setAbroad(p, undefined);
  setTeam(p, user);
  p.morale = 75;
  settle(w, p);
  inscriptions(w, user);
  addNews(w, 'transfer', `Cesión: ${p.name}`, `${p.name} llega cedido por ${clubInfo(w, from).name} hasta final de temporada. Pagáis su sueldo.`);
  return { ok: true, message: `${p.name} llega cedido hasta final de temporada (${fmtMoney(q.fee)} y su sueldo).` };
}
