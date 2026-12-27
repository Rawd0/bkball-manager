// Interés público y presión para fichar a un jugador de otro club.
//
//  - Cuando un club no quiere vender, puedes decir en público que quieres a su jugador. Lo que pase depende de él: compara el
//    prestigio de los dos clubes, los minutos y el papel que tendría, Europa, el sueldo, cómo está donde está y su carácter.
//  - Puede cerrar la puerta, dejarse querer o pedir la salida. Si su club no cede, unos pocos llegan a plantarse.
//  - Su club acaba abriendo la puerta (con un precio) o se mantiene firme. Todo tiene coste: tu relación con ese club, lo que
//    piden al saber que lo quieres, y cómo lo encajan los tuyos que juegan en ese puesto.
//  - Los demás clubes te lo pueden hacer a ti cuando rechazas una oferta suya.
import { overall } from '../engine/engine.js';
import { abroadRoster } from './abroad.js';
import { clubInfo } from './competitions.js';
import { countryOfGame } from './countries.js';
import { addDays } from './dates.js';
import { euroComp } from './economy.js';
import { homePrestige, releaseClause, sellerAsk, transferValue } from './market.js';
import type { ContractRole, Courtship, PlayerRecord, World } from './model.js';
import { moodEvent } from './mood.js';
import { refusesDivision } from './moves.js';
import { ROLE_INFO } from './negotiation.js';
import { has, hash01 } from './personality.js';
import { addPress } from './press.js';
import { recentMpg } from './roles.js';
import { addNews, autoStarters, fmtMoney, makeRng, marketSalary, nextId, roster, roundMoney } from './world.js';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const MAX_COURTSHIPS = 3;
const COOLDOWN = 90;
const whereIs = (p: PlayerRecord) => p.teamId ?? p.abroad?.clubId ?? null;
const squadOf = (w: World, id: string) => (w.clubs[id] ? roster(w, id) : abroadRoster(w, id));

/** Papel que tiene (o tendría) un jugador en un club cualquiera, por los que son mejores que él */
export function roleIn(w: World, p: PlayerRecord, clubId: string): ContractRole {
  const me = overall(p), better = squadOf(w, clubId).filter(x => x !== p && overall(x) > me).length;
  return better === 0 ? 'estrella' : better <= 4 ? 'titular' : better <= 8 ? (p.age <= 21 ? 'proyecto' : 'rotacion') : p.age <= 21 ? 'proyecto' : 'suplente';
}
const prestigeOf = (w: World, clubId: string) => w.clubs[clubId]?.prestige ?? clamp(Math.round(((w.foreign?.clubs[clubId]?.level ?? 60) - 45) * 3), 5, 98);
const EURO_LEVEL = { EL: 3, EC: 2, BCL: 1 } as const;
const EURO_NAME = { EL: 'la Euroliga', EC: 'la Eurocup', BCL: 'la Champions' } as const;

// ---------- Lo que piensa el jugador ----------
export interface PullFactor { key: string; label: string; value: number; text: string }
/** Lo que atrae a un jugador un club, de 0 a 100, con sus motivos */
export function pullOf(w: World, p: PlayerRecord, clubId: string): { value: number; factors: PullFactor[]; refuse?: string } {
  const home = whereIs(p), out: PullFactor[] = [];
  const add = (key: string, label: string, value: number, text: string) => { const v = Math.round(value); if (v) out.push({ key, label, value: v, text }); };
  const refuse = w.clubs[clubId] ? refusesDivision(w, p, clubId) : null;
  if (!home || refuse) return { value: 0, factors: [], ...(refuse ? { refuse } : {}) };
  const mine = clubInfo(w, clubId).name, his = clubInfo(w, home).name;
  const dp = prestigeOf(w, clubId) - homePrestige(w, p);
  add('prestigio', 'Prestigio', clamp(dp * 0.9, -38, 30), dp > 4 ? `${mine} es un club más grande que ${his}.` : dp < -4 ? `${his} es un club más grande que ${mine}.` : 'Los dos clubes son parecidos.');
  // Minutos de ahora (los que juega o, si no hay partidos, los de su papel) y los que tendría
  const next = roleIn(w, p, clubId), now = p.teamId && p.stats.gp >= 4 ? recentMpg(p) : ROLE_INFO[roleIn(w, p, home)].minutes, then = ROLE_INFO[next].minutes;
  add('minutos', 'Papel y minutos', clamp((then - now) * 1.7, -26, 26), `Ahora juega unos ${Math.round(now)} minutos. En ${mine} sería ${ROLE_INFO[next].label.toLowerCase()}, unos ${then}.`);
  const e = [euroComp(w, clubId), euroComp(w, home)], level = (x: typeof e[number]) => (x ? EURO_LEVEL[x] : 0);
  const de = level(e[0]) - level(e[1]);
  add('europa', 'Europa', de * 6, de > 0 ? `Jugaría ${EURO_NAME[e[0]!]}${e[1] ? ` en vez de ${EURO_NAME[e[1]]}` : ', y ahora no juega en Europa'}.` : `Dejaría ${EURO_NAME[e[1] ?? 'BCL']}.`);
  const pay = (p.contract?.salary ?? 0) / Math.max(1, marketSalary(p, w));
  if (pay && pay < 0.8) add('sueldo', 'Sueldo', 8, 'Cobra menos de lo que vale.');
  else if (pay > 1.3) add('sueldo', 'Sueldo', -9, 'En su club cobra más de lo que le pagarían en otros.');
  if (p.teamId) add('animo', 'Cómo está en su club', clamp((62 - p.morale) / 2.6, -13, 16), p.morale < 50 ? 'No está a gusto donde está.' : 'Está bien donde está.');
  const years = p.contract?.years ?? 1;
  if (years >= 3) add('contrato', 'Contrato', -5, `Le quedan ${years} temporadas: no tiene prisa.`);
  if (p.joined && Date.parse(w.date) - Date.parse(p.joined) < 130 * 864e5) add('reciente', 'Recién llegado', -12, 'Lleva poco en su club y no quiere quedar mal.');
  if (p.academy === clubId) add('casa', 'Vuelta a casa', 12, `Se formó en ${mine}.`);
  else if (!p.teamId && p.country && p.country === countryOfGame(w).name && w.clubs[clubId]) add('casa', 'Vuelta a casa', 9, 'Volvería a jugar en su país.');
  if (has(p, 'leal')) add('caracter', 'Carácter', -15, 'Es leal: le cuesta dejar a los suyos.');
  else if (has(p, 'ambicioso') && (dp > 4 || then - now > 4)) add('caracter', 'Carácter', 9, 'Es ambicioso: no quiere dejar pasar un paso adelante.');
  else if (has(p, 'conflictivo')) add('caracter', 'Carácter', 4, 'Tiene un carácter difícil: no le importa tensar la cuerda.');
  return { value: clamp(Math.round(38 + out.reduce((s, f) => s + f.value, 0)), 0, 100), factors: out.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)) };
}
export const pullLabel = (v: number) => (v >= 72 ? 'Quiere venir' : v >= 55 ? 'Le atrae mucho' : v >= 40 ? 'Os escucharía' : v >= 25 ? 'Poco interés' : 'No le interesa');

// ---------- Relación entre clubes ----------
export const relationWith = (w: World, clubId: string) => w.clubRelations?.[clubId] ?? 0;
export function hurtRelation(w: World, clubId: string, by: number): void {
  const r = (w.clubRelations ??= {});
  r[clubId] = clamp(Math.round((r[clubId] ?? 0) - by), -100, 0);
}
export const relationLabel = (v: number) => (v <= -60 ? 'Rota' : v <= -35 ? 'Mala' : v <= -12 ? 'Tensa' : 'Normal');

// ---------- Si su club lo vende ----------
const courting = (w: World, p: PlayerRecord) => (w.courtships ?? []).find(c => c.playerId === p.id);
/** Por qué su club no te lo vende a ningún precio (null: se puede hablar). La cláusula siempre se puede pagar */
export function notForSale(w: World, p: PlayerRecord): string | null {
  const home = whereIs(p);
  if (!home || home === w.userClubId) return null;
  const name = clubInfo(w, home).name, c = courting(w, p);
  if (c?.stage === 'vendible') return null;
  if (relationWith(w, home) <= -60) return `${name} no quiere negociar nada contigo: la relación está rota.`;
  if (c && (c.stage === 'presiona' || c.stage === 'rebelde')) return `${name} dice que ${p.name} no se vende, aunque él haya pedido salir.`;
  if (p.listed || (p.contract?.years ?? 1) < 2) return null;
  const list = squadOf(w, home).sort((a, b) => overall(b) - overall(a)), rank = list.indexOf(p);
  const young = p.age <= 22 && p.potential >= overall(p) + 8 && rank < 7;
  if (rank > 2 && !young) return null;
  // Unos clubes se cierran en banda y otros escuchan: cada temporada, lo mismo para cada jugador
  const odds = rank === 0 ? 0.75 : rank === 1 ? 0.55 : rank === 2 ? 0.4 : 0.45;
  if (hash01(`venta ${w.id} ${w.season} ${p.id}`) >= odds) return null;
  return `${name} no vende a ${p.name}: ${young && rank > 2 ? 'es su gran promesa' : rank === 0 ? 'el equipo gira a su alrededor' : 'es una pieza clave de su equipo'}.`;
}
/** Lo que te pide su club, según cómo esté vuestra relación y la presión que haya */
export function priceFor(w: World, p: PlayerRecord): number | null {
  const c = courting(w, p), home = whereIs(p)!;
  if (c?.stage === 'vendible' && c.price) return c.price;
  const ask = sellerAsk(w, p);
  if (ask == null) return null;
  return roundMoney(ask * (1 - relationWith(w, home) / 250) * (c ? 1.1 : 1));
}

// ---------- Hacer público el interés ----------
export function courtIssue(w: World, p: PlayerRecord): string | null {
  const home = whereIs(p);
  if (!home) return 'No tiene club: habla directamente con su agente.';
  if (home === w.userClubId || p.loan?.from === w.userClubId) return 'Ya es tuyo.';
  if (p.youth) return 'Es del filial de su club.';
  if (p.loan) return 'Está cedido: no tiene sentido presionar ahora.';
  if (p.contract?.until) return 'Tiene un contrato temporal: quedará libre dentro de poco.';
  if (w.phase === 'offseason') return 'La temporada ha terminado: espera a la próxima.';
  if ((w.futures ?? []).some(f => f.playerId === p.id)) return 'Ya tiene firmado su club de la próxima temporada.';
  if (courting(w, p)) return 'Tu interés ya es público.';
  const cool = w.courtshipCooldown?.[p.id];
  if (cool && cool > w.date) return `Hace poco que lo intentaste: espera al ${dm(cool)}.`;
  if ((w.courtships ?? []).length >= MAX_COURTSHIPS) return `Ya has hecho público tu interés por ${MAX_COURTSHIPS} jugadores: más no resulta creíble.`;
  const { refuse } = pullOf(w, p, w.userClubId!);
  return refuse ?? null;
}

const link = (p: PlayerRecord) => [{ label: p.name, to: 'jugador/' + p.id }, { label: 'Tus operaciones', to: 'mercado?tab=deals' }];
const note = (w: World, c: Courtship, text: string) => { c.log = [...c.log, { date: w.date, text }].slice(-8); };

export function goPublic(w: World, playerId: string): { ok: boolean; message: string } {
  const p = w.players[playerId], user = w.userClubId;
  if (!p || !user) return { ok: false, message: 'Jugador no encontrado.' };
  const no = courtIssue(w, p);
  if (no) return { ok: false, message: no };
  const home = whereIs(p)!, rng = makeRng(w), me = w.clubs[user], his = clubInfo(w, home);
  const c: Courtship = { id: nextId(w, 'ct'), playerId, clubId: home, since: w.date, stage: 'anunciado', next: addDays(w.date, rng.int(2, 4)), heat: 0, refusals: 0, pushes: 0, log: [] };
  (w.courtships ??= []).push(c);
  hurtRelation(w, home, 12);
  note(w, c, 'Haces público que quieres ficharle.');
  addPress(w, { tag: 'mercado', clubId: user, playerId, headline: `${me.name} dice en público que quiere a ${p.name}`,
    body: `${his.name} no ha tardado en responder: «Es jugador nuestro y tiene contrato». Ahora se espera lo que diga él.` });
  // Los tuyos que juegan en ese puesto toman nota
  const rivals = roster(w, user).filter(q => q.position === p.position && !q.loan && overall(q) <= overall(p) + 2).sort((a, b) => overall(b) - overall(a)).slice(0, 2);
  for (const q of rivals) moodEvent(w, q, 'competencia', 'El club busca a otro en su puesto', has(q, 'ambicioso') || has(q, 'conflictivo') ? -7 : has(q, 'profesional') || has(q, 'competitivo') ? -2 : -4, addDays(w.date, 40));
  return { ok: true, message: `Todo el mundo sabe ya que quieres a ${p.name}. A ${his.name} no le ha gustado. En unos días te llegará al buzón lo que dice él.${rivals.length ? ` ${rivals.map(q => q.name).join(' y ')} también se ha${rivals.length > 1 ? 'n' : ''} enterado.` : ''}` };
}

/** Reunirte con su agente: le animas a dar el paso. Cuenta, pero su club se entera */
export function pushIssue(w: World, c: Courtship): string | null {
  if (c.stage === 'vendible') return 'Su club ya acepta vender: haz la oferta.';
  if (c.stage === 'rebelde') return 'Ya no hace falta: se ha plantado.';
  if (c.pushes >= 3) return 'Su agente ya sabe todo lo que necesita.';
  if (c.pushed && Date.parse(w.date) - Date.parse(c.pushed) < 6 * 864e5) return `Os visteis el ${dm(c.pushed)}: espera unos días.`;
  return null;
}
export function pushAgent(w: World, playerId: string): { ok: boolean; message: string } {
  const c = (w.courtships ?? []).find(x => x.playerId === playerId), p = w.players[playerId];
  if (!c || !p) return { ok: false, message: 'Antes tienes que hacer público tu interés.' };
  const no = pushIssue(w, c);
  if (no) return { ok: false, message: no };
  c.pushes++; c.pushed = w.date;
  hurtRelation(w, c.clubId, 8);
  c.heat = clamp(c.heat + 10, 0, 100);
  if (c.next > addDays(w.date, 3)) c.next = addDays(w.date, 3);
  note(w, c, c.stage === 'presiona' ? 'Te reúnes con su agente y le pides que apriete.' : 'Te reúnes con su agente y le explicas el papel que tendría.');
  return { ok: true, message: c.stage === 'presiona' ? `Su agente promete subir el tono. Si ${p.name} es de los que se plantan, puede pasar.` : `Has explicado a su agente lo que quieres hacer con ${p.name}. En unos días sabrás si se decide.` };
}

function end(w: World, c: Courtship, days = COOLDOWN): void {
  w.courtships = (w.courtships ?? []).filter(x => x !== c);
  (w.courtshipCooldown ??= {})[c.playerId] = addDays(w.date, days);
}
export function dropCourtship(w: World, playerId: string): { ok: boolean; message: string } {
  const c = (w.courtships ?? []).find(x => x.playerId === playerId), p = w.players[playerId];
  if (!c || !p) return { ok: false, message: 'No hay nada que retirar.' };
  const late = c.stage === 'presiona' || c.stage === 'rebelde' || c.stage === 'vendible';
  end(w, c, late ? 240 : COOLDOWN);
  const r = w.clubRelations;
  if (r && c.stage !== 'rebelde') r[c.clubId] = Math.min(0, (r[c.clubId] ?? 0) + 5);
  if (late) {
    p.morale = Math.max(0, p.morale - 10);
    addNews(w, 'player', `${p.name} se siente utilizado`, `Había pedido salir para ir contigo y ahora te echas atrás. No querrá saber nada de tu club durante mucho tiempo.`, { from: p.name, important: false, links: link(p) });
  }
  return { ok: true, message: late ? `Retiras tu interés por ${p.name}. Había dado la cara por ti y no lo va a olvidar.` : `Retiras tu interés por ${p.name}.` };
}

const openDoor = (w: World, c: Courtship, p: PlayerRecord) => {
  const value = transferValue(p, w), ask = sellerAsk(w, p) ?? value * 1.6;
  c.stage = 'vendible';
  c.price = roundMoney(clamp(ask * (c.rebel ? 0.68 : 0.97 - c.heat / 420), value * 0.6, releaseClause(p, w)));
  c.next = addDays(w.date, 21);
};

/** Cada día: lo que toca en cada interés público */
export function pressureDaily(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  suitorsDaily(w);
  if (new Date(w.date + 'T12:00:00Z').getUTCDay() === 3) for (const [id, v] of Object.entries(w.clubRelations ?? {})) { if (v >= -1) delete w.clubRelations![id]; else w.clubRelations![id] = v + 1; }
  for (const c of [...(w.courtships ?? [])]) {
    const p = w.players[c.playerId];
    if (!p || whereIs(p) !== c.clubId) {
      w.courtships = w.courtships!.filter(x => x !== c);
      if (p && whereIs(p) && whereIs(p) !== user) addNews(w, 'transfer', `${p.name} se va a otro club`, `Al final sale, pero para jugar en ${clubInfo(w, whereIs(p)!).name}. Tu interés queda en nada.`, { important: false, links: link(p) });
      continue;
    }
    if (c.stage === 'rebelde' && p.teamId) { p.benched = addDays(w.date, 2); p.condition = Math.max(60, p.condition - 1); }
    if (w.date < c.next) continue;
    step(w, c, p);
  }
}

function step(w: World, c: Courtship, p: PlayerRecord): void {
  const user = w.userClubId!, me = w.clubs[user], his = clubInfo(w, c.clubId), rng = makeRng(w);
  const { value } = pullOf(w, p, user), pull = value + c.pushes * 5;
  const say = (title: string, body: string, important = true) => { note(w, c, title); addNews(w, 'transfer', title, body, { important, from: 'Dirección deportiva', links: link(p) }); };
  const asks = () => {
    c.stage = 'presiona'; c.heat = clamp(c.heat + pull - 25, 15, 90); c.next = addDays(w.date, rng.int(5, 8));
    if (p.teamId) p.morale = Math.max(10, p.morale - 8);
    say(`${p.name} pide salir para fichar contigo`, `Su agente ha hablado con ${his.name}: quiere jugar en ${me.name}. Ahora la presión la tiene su club, que contestará en unos días. Puedes esperar o reunirte con su agente para que apriete más.`);
    addPress(w, { tag: 'mercado', clubId: c.clubId, playerId: p.id, headline: `${p.name} pide a ${his.name} que le deje salir`, body: `Quiere jugar en ${me.name}. En el club dicen que «nadie está por encima del escudo».` });
  };
  if (c.stage === 'anunciado') {
    const v = pull + rng.int(-7, 7);
    if (v < 30) {
      say(`${p.name} cierra la puerta`, `«Agradezco el interés de ${me.name}, pero estoy bien donde estoy». No tiene sentido insistir por ahora.`);
      return end(w, c);
    }
    if (v >= 56) return asks();
    c.stage = 'halagado'; c.heat = clamp(c.heat + 8, 0, 100); c.next = addDays(w.date, 14);
    return say(`${p.name} se deja querer`, `«Es bonito que un club como ${me.name} se fije en ti, pero tengo contrato». No cierra la puerta. Si te reúnes con su agente y le explicas el papel que tendría, quizá dé el paso; si no, se enfriará en un par de semanas.`);
  }
  if (c.stage === 'halagado') {
    if (c.pushes > 0 && pull + rng.int(-6, 8) >= 54) return asks();
    say(`Se enfría lo de ${p.name}`, `${c.pushes ? 'Ha escuchado tu propuesta, pero prefiere seguir donde está.' : 'Nadie ha movido ficha y se centra en su equipo.'} Podrás volver a intentarlo dentro de unos meses.`, false);
    return end(w, c);
  }
  if (c.stage === 'vendible') {
    say(`${his.name} se cansa de esperar`, `Te habían puesto un precio por ${p.name} y no has hecho la oferta. Vuelven a cerrar la puerta y a él no le ha sentado bien.`);
    if (p.teamId) p.morale = Math.max(10, p.morale - 6);
    hurtRelation(w, c.clubId, 5);
    return end(w, c, 150);
  }
  // Presiona o está en rebeldía: su club cede o se planta
  const list = squadOf(w, c.clubId).sort((a, b) => overall(b) - overall(a)), rank = list.indexOf(p);
  const yields = clamp(c.heat / 215 + ((p.contract?.years ?? 1) <= 1 ? 0.15 : 0) + (c.stage === 'rebelde' ? 0.3 : 0) - (rank === 0 ? 0.18 : rank < 3 ? 0.1 : 0) + (list.length > 13 ? 0.06 : 0) + relationWith(w, c.clubId) / 500, 0.05, 0.85);
  if (list.length > 9 && rng.chance(yields)) {
    openDoor(w, c, p);
    if (p.teamId && p.benched) delete p.benched;
    say(`${his.name} abre la puerta a ${p.name}`, `${c.rebel ? 'Después de lo que ha pasado, prefieren venderlo.' : 'No quieren a nadie a disgusto en el vestuario.'} Piden ${fmtMoney(c.price!)} (cláusula: ${fmtMoney(releaseClause(p, w))}) y te dan de plazo hasta el ${dm(c.next)}. Aún te falta llegar a un acuerdo con él.`);
    return;
  }
  c.refusals++;
  if (c.stage === 'rebelde') {
    if (c.refusals < 5) {
      c.next = addDays(w.date, rng.int(6, 9)); c.heat = clamp(c.heat + 6, 0, 100);
      p.morale = Math.max(5, p.morale - 5);
      return say(`${his.name} no cede con ${p.name}`, `${p.teamId ? 'Sigue sin entrenar con el grupo y no va convocado.' : 'Sigue apartado del equipo.'} El club insiste en que tiene contrato y le ha abierto un expediente.`, false);
    }
    say(`${p.name} vuelve a los entrenamientos`, `${his.name} no ha cedido. Le han multado, ha pedido perdón a sus compañeros y se queda hasta final de temporada. Con ese club no podrás negociar durante mucho tiempo.`);
    hurtRelation(w, c.clubId, 25);
    p.morale = clamp(p.morale, 25, 40); delete p.benched;
    return end(w, c, 240);
  }
  // ¿Es de los que se plantan? Cuenta mucho el carácter
  const prone = pull + (has(p, 'conflictivo') ? 18 : 0) + (has(p, 'ambicioso') ? 9 : 0) - (has(p, 'profesional') ? 25 : 0) - (has(p, 'leal') ? 25 : 0) - (p.morale > 65 && p.teamId ? 6 : 0);
  if (c.refusals >= 2 && prone >= 76 && rng.chance(clamp((prone - 60) / 60, 0.2, 0.75))) {
    c.stage = 'rebelde'; c.rebel = true; c.heat = clamp(c.heat + 20, 0, 100); c.next = addDays(w.date, rng.int(5, 8));
    p.morale = Math.max(5, Math.min(p.morale, 40) - 12); p.form = Math.max(-10, p.form - 3);
    if (p.teamId) { p.benched = addDays(w.date, 2); const club = w.clubs[p.teamId]; club.starters = club.starters.filter(id => id !== p.id); if (club.starters.length < 5) club.starters = autoStarters(w, p.teamId); }
    hurtRelation(w, c.clubId, 20);
    addPress(w, { tag: 'mercado', clubId: c.clubId, playerId: p.id, headline: `${p.name} se planta: no entrena con ${his.name}`, body: `Quiere que le dejen ir a ${me.name}. Sus compañeros están divididos y la afición, muy enfadada.` });
    return say(`${p.name} se declara en rebeldía`, `No se ha presentado a entrenar para forzar su salida. ${his.name} os culpa a vosotros: la relación queda muy tocada. Es fácil que acaben vendiendo barato, pero mientras no juega y pierde la forma.`);
  }
  if (c.refusals >= 4) {
    say(`${p.name} acepta quedarse`, `Lo ha intentado, pero ${his.name} no cede y prefiere no ir más lejos. ${p.contract?.years === 1 ? 'Acaba contrato: puede ser buena idea hablar con él para la próxima temporada.' : 'Podrás volver a intentarlo dentro de unos meses.'}`);
    return end(w, c, 120);
  }
  c.next = addDays(w.date, rng.int(6, 10)); c.heat = clamp(c.heat + (pull > 70 ? 9 : 4), 0, 100);
  say(`${his.name} dice que ${p.name} no se vende`, `${c.refusals === 1 ? 'Primera respuesta: que cumpla su contrato.' : 'Vuelven a decir que no.'} Él sigue queriendo salir y su agente no se rinde.`, false);
}

/** Fichado después de plantarse: llega sin ritmo pero con muchas ganas */
export function courtshipSigned(w: World, p: PlayerRecord): void {
  const c = courting(w, p);
  if (!c) return;
  w.courtships = w.courtships!.filter(x => x !== c);
  p.morale = Math.min(100, p.morale + 10);
  moodEvent(w, p, 'deseado', 'Te empeñaste en ficharle', 6, addDays(w.date, 120));
  if (c.rebel) { p.condition = Math.min(p.condition, 70); p.form = Math.min(p.form, -3); }
}

// ---------- Otros clubes hacen lo mismo con los tuyos ----------
/** Rechazas una oferta: si el club es más atractivo para él, puede ir a por el jugador en público */
export function bidRejected(w: World, p: PlayerRecord, clubId: string, fee: number): void {
  if (!w.userClubId || p.teamId !== w.userClubId || (w.suitors ?? []).some(s => s.playerId === p.id)) return;
  const pull = pullOf(w, p, clubId).value, rng = makeRng(w);
  if (pull < 40 || !rng.chance(clamp(0.15 + (pull - 40) / 90, 0, 0.7))) return;
  (w.suitors ??= []).push({ playerId: p.id, clubId, on: addDays(w.date, rng.int(3, 7)), pull, fee });
}

function suitorsDaily(w: World): void {
  const due = (w.suitors ?? []).filter(s => s.on <= w.date);
  if (!due.length) return;
  w.suitors = w.suitors!.filter(s => s.on > w.date);
  for (const s of due) {
    const p = w.players[s.playerId];
    if (!p || p.teamId !== w.userClubId || p.wantsOut) continue;
    const club = clubInfo(w, s.clubId), rng = makeRng(w);
    addPress(w, { tag: 'mercado', clubId: w.clubs[s.clubId] ? s.clubId : undefined, playerId: p.id, headline: `${club.name} no se rinde: quiere a ${p.name}`, body: 'Su entrenador lo ha dicho en público después de que le rechazaran la oferta.' });
    if (s.pull + rng.int(-8, 8) >= 60 && !has(p, 'leal')) {
      p.morale = Math.max(0, p.morale - 8);
      addNews(w, 'player', `${p.name} quiere irse a ${club.name}`,
        `${club.name} ha dicho en público que lo quiere y él te pide que le dejes salir. Ofrecían ${fmtMoney(s.fee)}. ${pullOf(w, p, s.clubId).factors.filter(f => f.value > 5).slice(0, 2).map(f => f.text).join(' ')}`,
        { from: p.name, important: true, links: [{ label: p.name, to: 'jugador/' + p.id }], decision: { type: 'leave', payload: { playerId: p.id, clubId: s.clubId, pull: String(s.pull) }, expires: addDays(w.date, 7), options: [
          { key: 'list', label: 'Escuchar ofertas por él', hint: 'Lo agradece. Las ofertas llegarán al buzón.' },
          { key: 'talk', label: 'Convencerle de que se quede', hint: 'Depende de vuestra relación. Si sale mal, empeora.' },
          { key: 'refuse', label: 'Negarte: tiene contrato', hint: has(p, 'conflictivo') || has(p, 'ambicioso') ? 'Por su carácter, puede llegar a plantarse.' : 'Se queda a la fuerza y el vestuario lo nota.' },
        ] } });
    } else {
      moodEvent(w, p, 'pretendiente', `Le quieren en ${club.name}`, -4, addDays(w.date, 30));
      addNews(w, 'player', `${club.name} insiste con ${p.name}`, `Han dicho en público que lo quieren. ${p.name} dice que está centrado en tu equipo, pero lo tiene en la cabeza.`, { important: false, links: [{ label: p.name, to: 'jugador/' + p.id }] });
    }
  }
}

/** Te niegas a que salga y tiene un club esperándole: los de carácter fuerte pueden plantarse */
export function maybeStrike(w: World, p: PlayerRecord, payload: Record<string, string>): string | null {
  const pull = Number(payload.pull ?? 0), club = payload.clubId;
  if (!club || has(p, 'leal') || has(p, 'profesional')) return null;
  const odds = (pull - 55) / 90 + (has(p, 'conflictivo') ? 0.35 : 0) + (has(p, 'ambicioso') ? 0.2 : 0) - (p.rapport - 50) / 150;
  if (!makeRng(w).chance(clamp(odds, 0, 0.8))) return null;
  p.benched = addDays(w.date, 7);
  p.form = Math.max(-10, p.form - 2);
  const fine = roundMoney((p.contract?.salary ?? 0) / 20);
  addNews(w, 'player', `${p.name} no se presenta a entrenar`, `Quiere forzar su salida a ${clubInfo(w, club).name}. No contará para los partidos hasta que se arregle. El vestuario espera a ver qué haces.`,
    { from: 'Segundo entrenador', important: true, links: [{ label: p.name, to: 'jugador/' + p.id }, { label: 'Ir al vestuario', to: 'vestuario' }], decision: { type: 'strike', payload: { playerId: p.id, clubId: club }, expires: addDays(w.date, 6), options: [
      { key: 'fine', label: `Multarle (${fmtMoney(fine)}) y apartarle una semana más`, hint: 'El vestuario te respalda. Él puede ceder o romper contigo del todo.' },
      { key: 'meet', label: 'Sentarte con él', hint: 'Si lleváis buena relación, vuelve ya. Algunos lo verán como una debilidad.' },
      { key: 'sell', label: 'Ponerlo en el mercado', hint: 'Vuelve a entrenar y las ofertas llegarán al buzón, algo más bajas.' },
    ] } });
  return `${p.name} se lo toma muy mal y no se presenta a entrenar.`;
}
export function answerStrike(w: World, p: PlayerRecord, option: string): string {
  const mates = roster(w, p.teamId!).filter(q => q !== p), rng = makeRng(w);
  if (option === 'sell') { p.listed = { since: w.date, warned: false }; delete p.benched; p.morale = Math.min(100, p.morale + 6); return `${p.name} vuelve a entrenar mientras esperáis ofertas.`; }
  if (option === 'meet') {
    for (const q of mates) if (has(q, 'lider') || has(q, 'profesional')) moodEvent(w, q, 'mano-blanda', 'Le consentiste el plante a un compañero', -4, addDays(w.date, 30));
    if (rng.chance(clamp(0.4 + (p.rapport - 50) / 80, 0.1, 0.9))) { delete p.benched; delete p.wantsOut; p.morale = Math.max(p.morale, 48); return `${p.name} vuelve a entrenar. Le has prometido hablar en verano.`; }
    p.benched = addDays(w.date, 5); return `No hay acuerdo: ${p.name} sigue sin entrenar hasta el ${dm(p.benched)}.`;
  }
  p.rapport = Math.max(0, p.rapport - 12);
  p.benched = addDays(w.date, 7);
  for (const q of mates) moodEvent(w, q, 'mano-firme', 'Pusiste orden en el vestuario', 2, addDays(w.date, 25));
  if (rng.chance(0.55)) { delete p.wantsOut; p.morale = Math.max(p.morale, 38); return `Multa y una semana apartado. ${p.name} ha pedido perdón a sus compañeros: volverá el ${dm(p.benched)}.`; }
  p.morale = Math.max(0, p.morale - 8);
  return `Multa y una semana apartado. ${p.name} no da su brazo a torcer: habrá que buscarle una salida.`;
}

/** Al dejar un club, lo que tenías a medias en el mercado desaparece contigo */
export function clearPressure(w: World): void {
  w.courtships = []; w.courtshipCooldown = {}; w.clubRelations = {}; w.suitors = []; w.poaches = []; w.summerInterest = {}; w.loanTalks = {};
}
