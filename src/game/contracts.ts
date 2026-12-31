// Lo pactado en los contratos durante la temporada: rol prometido, bonus por objetivos y opciones de año extra.
// También los avisos de la lista de seguimiento.
import type { PlayerRecord, World } from './model.js';
import { ROLE_INFO, tidyNegotiations } from './negotiation.js';
import { remember } from './agents.js';
import { has } from './personality.js';
import { recentMpg, roleOf } from './roles.js';
import { addDays } from './dates.js';
import { addFinance, addNews, fmtMoney, marketSalary, roster } from './world.js';

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Revisión diaria (el día 1 de cada mes se mira el rol prometido) */
export function contractsDaily(w: World): void {
  const user = w.userClubId;
  if (!user || w.phase === 'chooseClub') return;
  tidyNegotiations(w);
  if (!w.date.endsWith('-01') || w.phase === 'offseason') return;
  for (const p of roster(w, user)) {
    // Los minutos de los cedidos se miran aparte (loans.ts)
    if (p.youth || p.injury || p.stats.gp < 6 || p.loan?.deal) continue;
    const promised = p.contract?.role;
    const role = promised ?? roleOf(w, p);
    const info = ROLE_INFO[role];
    const mpg = recentMpg(p);
    // Más minutos de los de su rol: se siente importante y se motiva
    if (mpg >= info.minutes + 5) {
      p.morale = Math.min(100, p.morale + (has(p, 'ambicioso') ? 6 : 3));
      p.form = Math.min(10, p.form + 1);
      if (!p.lastPraise || daysBetween(p.lastPraise, w.date) >= 60) {
        p.lastPraise = w.date;
        addNews(w, 'player', `${p.name} está encantado`,
          `Cuenta como ${info.label.toLowerCase()} (unos ${info.minutes} minutos) y está jugando ${mpg.toFixed(1).replace('.', ',')}. Se le ve muy motivado.`,
          { from: 'Segundo entrenador', important: false });
      }
      continue;
    }
    if (mpg >= info.minutes - 4) {
      if (promised) {
        p.morale = Math.min(100, p.morale + 2);
        // A mitad de curso, el agente ve que el papel pactado era verdad
        if (w.date.slice(5, 7) === '02') remember(w, p, 'cumplida', 3, `${p.name} tiene el papel que pactasteis.`);
      }
      continue;
    }
    // Por debajo: si se le prometió, se queja seguro; si no, solo los ambiciosos o los que ya están tocados
    if (!promised && !has(p, 'ambicioso') && !(has(p, 'conflictivo') && p.morale < 50)) continue;
    // Recién firmado: se le da un mes
    if (p.contract?.signedOn && daysBetween(p.contract.signedOn, w.date) < 30) continue;
    if (p.lastNotice && daysBetween(p.lastNotice, w.date) < 25) continue;
    p.lastNotice = w.date;
    const gap = info.minutes - mpg;
    const temper = has(p, 'ambicioso') || has(p, 'conflictivo') ? 1.4 : has(p, 'leal') ? 0.6 : 1;
    p.morale = Math.max(0, p.morale - Math.round((gap > 10 ? 8 : 5) * (promised ? 1 : 0.6) * temper));
    p.rapport = Math.max(0, (p.rapport ?? 50) - Math.round(4 * temper));
    if (promised) remember(w, p, 'rol', info.level <= 1 ? -1 : -4, `${p.name} firmó como ${info.label.toLowerCase()} y juega bastante menos.`);
    addNews(w, 'player', promised ? `${p.name}: «Me prometiste otro papel»` : `${p.name} quiere más minutos`,
      promised
        ? `${p.name} firmó como ${info.label.toLowerCase()} (unos ${info.minutes} minutos) y está jugando ${mpg.toFixed(1).replace('.', ',')}. Su moral baja y su agente ya ha llamado.`
        : `Cree que como ${info.label.toLowerCase()} debería jugar unos ${info.minutes} minutos y está jugando ${mpg.toFixed(1).replace('.', ',')}. No está contento.`,
      { from: p.name, decision: {
        type: 'minutes', payload: { playerId: p.id, minutes: String(info.minutes) }, expires: addDays(w.date, 7),
        options: [
          { key: 'promise', label: `Prometerle sus ${info.minutes} minutos`, hint: 'Sube su moral; si no lo cumples en un mes, se enfadará más.' },
          { key: 'earn', label: 'Que se lo gane en los entrenamientos', hint: 'Baja algo más su moral.' },
        ],
      } });
  }
}

/** Bonus por clasificarse para los playoffs (jugadores del usuario) */
export function payPlayoffBonuses(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  const paid = roster(w, user).filter(p => (p.contract?.bonusPlayoffs ?? 0) > 0);
  for (const p of paid) addFinance(w, user, `Bonus por playoffs de ${p.name}`, -p.contract!.bonusPlayoffs!);
  if (paid.length) {
    const total = paid.reduce((s, p) => s + p.contract!.bonusPlayoffs!, 0);
    addNews(w, 'transfer', 'Bonus por los playoffs', `Se pagan ${fmtMoney(total)} en bonus por entrar en playoffs a ${paid.map(p => p.name).join(', ')}.`, { important: false });
  }
}

/** Bonus por título (cualquier título del club del usuario) */
export function payTitleBonuses(w: World, clubId: string, title: string): void {
  if (clubId !== w.userClubId) return;
  const paid = roster(w, clubId).filter(p => (p.contract?.bonusTitle ?? 0) > 0);
  for (const p of paid) addFinance(w, clubId, `Bonus por la ${title}: ${p.name}`, -p.contract!.bonusTitle!);
  if (paid.length) {
    const total = paid.reduce((s, p) => s + p.contract!.bonusTitle!, 0);
    addNews(w, 'transfer', `Bonus por la ${title}`, `Se pagan ${fmtMoney(total)} en bonus por el título.`, { important: false });
  }
}

/** Final de temporada: el usuario decide si ejerce las opciones de club que vencen */
export function clubOptionDecisions(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  for (const p of roster(w, user)) {
    const c = p.contract;
    if (!c || c.years > 1 || c.option !== 'club' || c.optionExercised) continue;
    addNews(w, 'transfer', `Opción de club: ${p.name}`,
      `El contrato de ${p.name} termina, pero tienes una temporada más a tu elección por ${fmtMoney(c.salary)}. Decide antes de empezar la nueva temporada.`,
      { decision: {
        type: 'option', payload: { playerId: p.id }, expires: `${w.season + 1}-08-19`,
        options: [
          { key: 'exercise', label: 'Ejercer la opción (+1 temporada)', hint: `Se queda una temporada más por ${fmtMoney(c.salary)}.` },
          { key: 'decline', label: 'No ejercerla', hint: 'Se marcha libre al terminar el contrato.' },
          { key: 'player', label: 'Ver su ficha', link: `jugador/${p.id}?ver=contrato` },
        ],
      } });
  }
}

/**
 * Al vencer un contrato con opción: decide si sigue un año más. Devuelve true si se queda.
 * La opción de jugador la ejerce él si no tiene nada mejor en el mercado.
 */
export function resolveOption(w: World, p: PlayerRecord): boolean {
  const c = p.contract;
  if (!c || !c.option || c.option === 'none') return false;
  const stay = c.option === 'club' ? !!c.optionExercised : marketSalary(p, w) <= c.salary * 1.15;
  if (p.teamId === w.userClubId && c.option === 'player') {
    addNews(w, 'transfer', stay ? `${p.name} ejerce su opción` : `${p.name} no ejerce su opción`,
      stay ? `Se queda una temporada más por ${fmtMoney(c.salary)}.` : 'Cree que puede ganar más en otro sitio y se marcha libre.');
  }
  if (!stay) return false;
  p.contract = { ...c, years: 1, option: 'none', optionExercised: false };
  return true;
}

// ---------- Lista de seguimiento ----------
export function setShortlist(w: World, playerId: string, on: boolean): void {
  if (!w.players[playerId]) throw new Error('Jugador no encontrado.');
  const list = (w.shortlist ??= []);
  if (on && !list.includes(playerId)) {
    if (list.length >= 50) throw new Error('La lista de seguimiento admite 50 jugadores como máximo.');
    list.push(playerId);
  }
  if (!on) w.shortlist = list.filter(id => id !== playerId);
}

/** Avisos de la lista: queda libre o cambia de club */
export function shortlistMoved(w: World, p: PlayerRecord, to: string | null): void {
  if (!w.shortlist?.includes(p.id) || to === w.userClubId) return;
  addNews(w, 'transfer', to ? `${p.name} cambia de club` : `${p.name}, agente libre`,
    to ? `Un jugador de tu lista de seguimiento ficha por ${to}.` : 'Un jugador de tu lista de seguimiento queda libre: se puede negociar con él sin pagar traspaso.',
    { important: !to });
}

/** Limpia de la lista a los que ya no existen (retirados) */
export function tidyShortlist(w: World): void {
  if (w.shortlist) w.shortlist = w.shortlist.filter(id => w.players[id]);
}
