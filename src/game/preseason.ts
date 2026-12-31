// Pretemporada: desde el 20 de agosto hasta el primer partido oficial de cada club. Se elige qué día vuelve la plantilla, cuántas semanas
// dura la preparación, en qué se centra y con qué carga, y se juegan amistosos y un torneo. No es decorado: de aquí sale la forma física
// con la que se empieza (fitness.ts), lo que se domina el sistema, la química, los lesionados, algo de moral y algo de dinero.
// Los amistosos son partidos de verdad (`comp: 'amistoso'`), pero no cuentan para estadísticas, promesas ni rachas.
import { overall } from '../engine/engine.js';
import { pairKey } from '../engine/types.js';
import { clubInfo, clubLevel } from './competitions.js';
import { countryOfGame } from './countries.js';
import { addDays, onOrAfter } from './dates.js';
import { fitnessMatch, fixed01, loadRatio, shapeOf, summerShape } from './fitness.js';
import { defOf } from './leagues.js';
import type { ClubRecord, Fixture, PlayerRecord, TrainingIntensity, World } from './model.js';
import { abroadRoster } from './rosters.js';
import { famAfterGame } from './systems.js';
import type { DayPlan, RealSession } from './training.js';
import { addFinance, addNews, makeRng, nextId, roster, roundMoney } from './world.js';

export type PreFocus = 'equilibrada' | 'fisica' | 'tactica' | 'rodaje';
export interface PrePlan { start: string; weeks: number; focus: PreFocus; intensity: TrainingIntensity }
export interface PreTournament { id: string; name: string; city: string; hostId: string; teams: string[]; date: string; fee: number; prize: number; own?: boolean }
export interface Preseason extends PrePlan {
  season: number;
  /** El entrenador ya ha decidido (o ha dejado hacerlo al ayudante) */
  ready?: boolean;
  offers: PreTournament[];
  tournament?: PreTournament & { winner?: string };
  /** Cómo llegó la plantilla: forma física media y dominio del sistema el primer día */
  from: { shape: number; fam: number };
  /** Lo que ha dejado en caja */
  money: number;
  report?: { date: string; shape: number; fam: number; won: number; lost: number; injured: number; short: string[] };
}

export const PRE_FOCUS: Record<PreFocus, { label: string; text: string; week: RealSession[] }> = {
  equilibrada: { label: 'Equilibrada', text: 'Dos días físicos por semana, dos de táctica y el resto con balón.', week: ['fisico', 'tactica', 'fisico', 'tiro', 'defensa', 'tactica', 'descanso'] },
  fisica: { label: 'Física', text: 'Se llega antes a la forma, con más cansancio y más riesgo de lesión. El sistema se aprende menos.', week: ['fisico', 'defensa', 'fisico', 'tactica', 'fisico', 'defensa', 'descanso'] },
  tactica: { label: 'Táctica', text: 'Lo que más hace dominar el sistema, sobre todo con muchos fichajes. La forma sube más despacio.', week: ['tactica', 'fisico', 'tactica', 'tiro', 'tactica', 'defensa', 'descanso'] },
  rodaje: { label: 'De rodaje', text: 'Carga ligera y con balón, pensada para coger ritmo jugando muchos amistosos.', week: ['creacion', 'tactica', 'equilibrado', 'fisico', 'tactica', 'recuperacion', 'descanso'] },
};
/** En pretemporada hay días de doble sesión */
export const PRE_LOAD = 1.25;
export const MAX_FRIENDLIES = 8;
export const MIN_WEEKS = 2, MAX_WEEKS = 6;
/** Días de trabajo antes del primer amistoso */
const WARMUP = 5;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const involves = (f: Fixture, id: string) => f.homeId === id || f.awayId === id;
export const isFriendly = (f: Fixture) => f.comp === 'amistoso';
export const opening = (season: number) => `${season}-08-20`;

/** Primer partido oficial de un club esta temporada */
export function firstOfficial(w: World, clubId: string): string | null {
  let d: string | null = null;
  for (const f of w.fixtures) if (!isFriendly(f) && involves(f, clubId) && (!d || f.date < d)) d = f.date;
  return d;
}

const cap = (start: string, weeks: number, first: string) => { const e = addDays(start, weeks * 7), last = addDays(first, -1); return e < last ? e : last; };

/** Al hacer el calendario: cada club con sus fechas. La máquina vuelve entre el 20 y el 26 de agosto y trabaja hasta que empieza */
export function initPreseason(w: World): void {
  w.fixtures = w.fixtures.filter(f => !isFriendly(f) || f.result);
  for (const c of Object.values(w.clubs)) {
    const first = firstOfficial(w, c.id);
    if (!first) { delete c.pre; continue; }
    for (const p of roster(w, c.id)) p.fit ??= summerShape(w, p);
    c.pre = { season: w.season, start: addDays(opening(w.season), Math.floor(fixed01(c.id, w.season) * 7)), end: addDays(first, -1), first };
  }
  delete w.preseason;
  const user = w.userClubId ? w.clubs[w.userClubId] : null;
  if (!user?.pre || w.date >= user.pre.first) return;
  const start = addDays(w.date, 2) > user.pre.start ? addDays(w.date, 2) : user.pre.start;
  const weeks = maxWeeks(start, user.pre.first);
  w.preseason = { season: w.season, start, weeks, focus: 'equilibrada', intensity: 'normal', offers: tournamentOffers(w, user), from: { shape: teamShape(w, user.id), fam: Math.round(user.familiarity) }, money: 0 };
  user.pre.start = start; user.pre.end = cap(start, weeks, user.pre.first);
  addNews(w, 'staff', 'Hay que preparar la pretemporada',
    `El primer partido oficial es el ${dm(user.pre.first)}. La plantilla vuelve de vacaciones con una forma física media del ${w.preseason.from.shape} %, y lo normal para competir es estar cerca del 75 %. Decide qué día empezamos, cuántas semanas trabajamos y qué amistosos jugamos. Si no dices nada, empezaremos el ${dm(start)} con un plan equilibrado y sin amistosos.`,
    { from: 'Tu ayudante', important: true, links: [{ label: 'Ir a la pretemporada', to: 'pretemporada' }],
      decision: { type: 'pretemporada', payload: {}, expires: addDays(w.date, 7), options: [
        { key: 'auto', label: 'Que la prepare mi ayudante', hint: 'Plan equilibrado, un torneo y varios amistosos de menos a más.' },
        { key: 'own', label: 'La preparo yo', hint: 'En la pantalla de Pretemporada.', link: 'pretemporada' },
      ] } });
}

const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
export const maxWeeks = (start: string, first: string) => Math.max(1, Math.min(MAX_WEEKS, Math.ceil((days(start, first) - 1) / 7)));

/** ¿En qué punto está la pretemporada de un club ese día? */
export function preState(c: ClubRecord, season: number, date: string): 'vacaciones' | 'pretemporada' | null {
  const p = c.pre;
  if (!p || p.season !== season || date >= p.first) return null;
  return date < p.start ? 'vacaciones' : date <= p.end ? 'pretemporada' : null;
}

/** Sesión de pretemporada de un día (0 = lunes) */
export function preSession(w: World, c: ClubRecord, weekday: number): DayPlan {
  const plan = c.id === w.userClubId ? w.preseason : undefined;
  return { session: PRE_FOCUS[plan?.focus ?? 'equilibrada'].week[weekday], intensity: plan?.intensity ?? 'normal' };
}

export function teamShape(w: World, clubId: string): number {
  const l = roster(w, clubId).filter(p => !p.injury).map(p => shapeOf(p)).sort((a, b) => b - a).slice(0, 12);
  return Math.round(l.reduce((s, v) => s + v, 0) / Math.max(1, l.length));
}

function need(w: World): { c: ClubRecord; p: Preseason; first: string } {
  const c = w.userClubId ? w.clubs[w.userClubId] : null, p = w.preseason;
  if (!c?.pre || !p || p.season !== w.season || w.date >= c.pre.first) throw new Error('La pretemporada ya ha terminado.');
  return { c, p, first: c.pre.first };
}

/** Cambia fechas, enfoque o carga. El día de inicio solo se toca antes de empezar */
export function setPrePlan(w: World, patch: Partial<PrePlan>): string {
  const { c, p, first } = need(w);
  const start = patch.start ?? p.start;
  if (start !== p.start) {
    if (w.date >= p.start) throw new Error('La pretemporada ya ha empezado: el día de inicio no se puede cambiar.');
    if (!/^\d{4}-\d\d-\d\d$/.test(start) || start <= w.date || start > addDays(first, -MIN_WEEKS * 7)) throw new Error(`Elige un día entre mañana y el ${dm(addDays(first, -MIN_WEEKS * 7))}.`);
  }
  const weeks = Math.max(1, Math.min(maxWeeks(start, first), Math.round(Number(patch.weeks ?? p.weeks)) || 1));
  const end = cap(start, weeks, first), early = addDays(start, WARMUP);
  const bad = w.fixtures.find(f => isFriendly(f) && !f.result && involves(f, c.id) && f.date < early);
  if (bad) throw new Error(`El ${dm(bad.date)} hay un amistoso: hacen falta al menos ${WARMUP} días de trabajo antes. Quítalo o empieza antes.`);
  if (end < w.date && w.date > p.start) throw new Error('Esa duración ya ha pasado.');
  if (patch.focus && !PRE_FOCUS[patch.focus]) throw new Error('Enfoque no válido.');
  if (patch.intensity && !['suave', 'normal', 'intensa'].includes(patch.intensity)) throw new Error('Carga no válida.');
  Object.assign(p, { start, weeks, focus: patch.focus ?? p.focus, intensity: patch.intensity ?? p.intensity });
  c.pre!.start = start; c.pre!.end = end;
  settled(w);
  return 'Plan de pretemporada actualizado.';
}

/** El aviso del buzón se da por contestado en cuanto se toca el plan */
function settled(w: World): void {
  if (w.preseason) w.preseason.ready = true;
  for (const n of w.news) if (n.decision?.type === 'pretemporada' && !n.decision.resolved) { n.decision.resolved = 'own'; n.read = true; }
}

// ---------- Amistosos ----------
export interface Rival { id: string; name: string; short: string; color: string; country: string; diff: number; level: 'mucho más flojo' | 'más flojo' | 'parejo' | 'más fuerte' | 'mucho más fuerte'; home: number | null; away: number }

const levelText = (d: number): Rival['level'] => (d <= -9 ? 'mucho más flojo' : d <= -3 ? 'más flojo' : d < 3 ? 'parejo' : d < 9 ? 'más fuerte' : 'mucho más fuerte');

/** Lo que deja (o cuesta) un amistoso: en casa, media entrada a mitad de precio menos los gastos y lo que cobra el rival; fuera, lo que nos pagan menos el viaje */
export function friendlyMoney(w: World, c: ClubRecord, rivalId: string, home: boolean): number {
  const diff = clubLevel(w, rivalId) - clubLevel(w, c.id), far = !w.clubs[rivalId];
  if (home) {
    const people = Math.min(c.arenaCapacity * 0.75, (c.fanBase ?? c.arenaCapacity * 0.6) * Math.max(0.15, Math.min(0.7, 0.34 + diff * 0.02)));
    return roundMoney(people * (c.ticketPrice ?? 15) * 0.45 - 3500 - people * 1.6 - (far ? 9000 : 3000) - Math.max(0, diff) * 1500);
  }
  return roundMoney(2000 + c.prestige * 90 * defOf(c).costs - (far ? 13_000 : 5000));
}

export function friendlyRivals(w: World): Rival[] {
  const { c } = need(w), mine = clubLevel(w, c.id), here = countryOfGame(w).name;
  const ids = [...Object.keys(w.clubs).filter(id => id !== c.id), ...Object.values(w.foreign?.clubs ?? {}).filter(f => !f.bare && abroadRoster(w, f.id).length >= 8).map(f => f.id)];
  return ids.map(id => {
    const i = clubInfo(w, id), diff = Math.round((clubLevel(w, id) - mine) * 10) / 10;
    // Los que son mucho mejores no viajan para jugar un amistoso con nosotros
    return { id, name: i.name, short: i.short, color: i.color, country: i.country ?? here, diff, level: levelText(diff), home: diff >= 9 ? null : friendlyMoney(w, c, id, true), away: friendlyMoney(w, c, id, false) };
  }).sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff) || a.name.localeCompare(b.name, 'es'));
}

const mineFriendlies = (w: World) => w.fixtures.filter(f => isFriendly(f) && involves(f, w.userClubId!));
/** Partidos que ocupará el torneo, también la final que aún no tiene rival */
const count = (w: World) => mineFriendlies(w).length + (w.preseason?.tournament && !w.preseason.tournament.winner && mineFriendlies(w).filter(f => f.group === 'torneo').length < 2 ? 1 : 0);

/** Por qué un club no puede jugar ese día; null si puede */
function busy(w: World, id: string, date: string, gap: number): string | null {
  const near = w.fixtures.find(f => involves(f, id) && Math.abs(days(f.date, date)) <= gap);
  return near ? (near.date === date ? 'ya juega ese día' : `juega el ${dm(near.date)}`) : null;
}

/** Días en los que se puede poner un amistoso */
export function freeFriendlyDays(w: World, start?: string): string[] {
  const { c, p, first } = need(w), out: string[] = [], t = p.tournament;
  let d = addDays(start ?? p.start, WARMUP);
  if (d <= w.date) d = addDays(w.date, 1);
  for (; d < addDays(first, -2); d = addDays(d, 1)) if (!busy(w, c.id, d, 1) && !(t && !t.winner && days(t.date, d) >= 0 && days(t.date, d) <= 2)) out.push(d);
  return out;
}

export function addFriendly(w: World, rivalId: string, date: string, home: boolean): string {
  const { c } = need(w), r = friendlyRivals(w).find(x => x.id === rivalId);
  if (!r) throw new Error('Ese club no está disponible para jugar.');
  if (count(w) >= MAX_FRIENDLIES) throw new Error(`Como mucho ${MAX_FRIENDLIES} partidos de pretemporada.`);
  if (!freeFriendlyDays(w).includes(date)) throw new Error(`El ${dm(date)} no se puede: tiene que haber al menos ${WARMUP} días de trabajo antes del primer amistoso y uno libre entre partidos.`);
  if (home && r.home === null) throw new Error(`${r.name} solo jugaría en su pista.`);
  const why = busy(w, rivalId, date, 1);
  if (why) throw new Error(`${r.name} no puede el ${dm(date)}: ${why}.`);
  push(w, date, home ? c.id : rivalId, home ? rivalId : c.id, 'Amistoso');
  settled(w);
  return `Amistoso ${home ? 'en casa contra' : 'en la pista de'} ${r.name} el ${dm(date)}.`;
}

function push(w: World, date: string, homeId: string, awayId: string, label: string, extra: Partial<Fixture> = {}): void {
  w.fixtures.push({ id: nextId(w, 'f'), comp: 'amistoso', phase: 'ko', round: 1, date, homeId, awayId, label, ...extra });
}

export function removeFriendly(w: World, id: string): string {
  need(w);
  const f = w.fixtures.find(x => x.id === id);
  if (!f || !isFriendly(f) || f.result || f.group === 'torneo') throw new Error('Ese partido no se puede quitar.');
  if (w.prematch?.fixtureId === id || w.live?.fixtureId === id) throw new Error('Ese partido es hoy: ya no se puede quitar.');
  w.fixtures = w.fixtures.filter(x => x !== f);
  return 'Amistoso anulado.';
}

// ---------- Torneos ----------
/** Tres invitaciones y la opción de organizar uno en casa: cuatro equipos, semifinal el sábado y final o tercer puesto el domingo */
function tournamentOffers(w: World, c: ClubRecord): PreTournament[] {
  const rng = makeRng(w), first = c.pre!.first, mine = clubLevel(w, c.id);
  const pool = [...Object.keys(w.clubs), ...Object.values(w.foreign?.clubs ?? {}).filter(f => !f.bare && abroadRoster(w, f.id).length >= 8).map(f => f.id)]
    .filter(id => id !== c.id).map(id => ({ id, d: clubLevel(w, id) - mine }));
  const sats: string[] = [];
  for (let d = onOrAfter(addDays(opening(w.season), 8), 6); d < addDays(first, -3); d = addDays(d, 7)) sats.push(d);
  if (!sats.length || pool.length < 12) return [];
  const used = new Set<string>(), out: PreTournament[] = [];
  let date = sats[0];
  const pick = (lo: number, hi: number): string | null => {
    const free = pool.filter(x => !used.has(x.id) && !busy(w, x.id, date, 1)), ok = free.filter(x => x.d >= lo && x.d <= hi), list = ok.length ? ok : free;
    const x = list.length ? rng.pick(list) : null;
    if (x) used.add(x.id);
    return x?.id ?? null;
  };
  // Uno modesto, uno parejo y uno de nivel; cuanto mejor el cartel, más se cobra
  for (const [lo, hi, fee, prize] of [[-14, -2, 12_000, 15_000], [-5, 5, 22_000, 30_000], [1, 13, 40_000, 60_000]] as const) {
    date = rng.pick(sats);
    const teams = [pick(lo, hi), pick(lo, hi), pick(lo, hi)].filter((x): x is string => !!x);
    if (teams.length < 3) continue;
    const hostId = teams.find(id => w.clubs[id]?.city || w.foreign.clubs[id]?.city) ?? teams[0], city = w.clubs[hostId]?.city || w.foreign.clubs[hostId]?.city || clubInfo(w, hostId).name;
    const k = defOf(c).costs;
    out.push({ id: nextId(w, 'tp'), name: `Torneo de ${city}`, city, hostId, teams, date, fee: roundMoney(fee * k), prize: roundMoney(prize * k) });
  }
  date = sats.at(-1)!;
  const guests = [pick(-9, -1), pick(-6, 4), pick(-3, 7)].filter((x): x is string => !!x);
  if (guests.length === 3) out.push({ id: nextId(w, 'tp'), name: `Torneo de ${c.city || c.name}`, city: c.city || c.name, hostId: c.id, teams: guests, date, fee: roundMoney(friendlyMoney(w, c, guests[1], true) * 1.7), prize: 0, own: true });
  return out;
}

/** Por qué no se puede ir a un torneo; null si se puede */
export function tournamentProblem(w: World, t: PreTournament): string | null {
  const { c, p } = need(w);
  if (p.tournament) return 'Ya tienes un torneo';
  if (t.date <= w.date) return 'Ya se ha jugado';
  if (t.date < addDays(p.start, WARMUP)) return `Hace falta empezar antes: el ${dm(addDays(t.date, -WARMUP))} como tarde`;
  if (count(w) + 2 > MAX_FRIENDLIES) return `Como mucho ${MAX_FRIENDLIES} partidos de pretemporada`;
  for (const d of [t.date, addDays(t.date, 1)]) { const why = busy(w, c.id, d, 1); if (why) return `El equipo ${why}`; }
  const out = t.teams.find(id => busy(w, id, t.date, 1));
  return out ? `${clubInfo(w, out).name} ya juega esos días` : null;
}

export function joinTournament(w: World, id: string): string {
  const { c, p } = need(w), t = p.offers.find(x => x.id === id);
  if (!t) throw new Error('Ese torneo ya no está disponible.');
  const why = tournamentProblem(w, t);
  if (why) throw new Error(`${why}.`);
  p.tournament = { ...t };
  // El que organiza juega en casa; el resto de partidos, en campo neutral. Nuestro primer rival, el segundo del cartel
  const [a, b, d] = t.own ? [t.teams[0], t.teams[1], t.teams[2]] : [t.teams.find(x => x !== t.hostId)!, t.hostId, t.teams.filter(x => x !== t.hostId)[1]];
  const neutral = !t.own;
  push(w, t.date, c.id, a, `${t.name}, semifinal`, { group: 'torneo', stage: 1, ...(neutral ? { neutral } : {}) });
  push(w, t.date, b, d, `${t.name}, semifinal`, { group: 'torneo', stage: 1, ...(b === t.hostId ? {} : { neutral: true }) });
  settled(w);
  return `Jugaremos el ${t.name} el ${dm(t.date)} y el ${dm(addDays(t.date, 1))}.`;
}

export function leaveTournament(w: World): string {
  const { p } = need(w), t = p.tournament;
  if (!t || w.date >= t.date) throw new Error('Ya no se puede dejar el torneo.');
  w.fixtures = w.fixtures.filter(f => f.group !== 'torneo' || !isFriendly(f));
  delete p.tournament;
  return `No iremos al ${t.name}.`;
}

/** Tras un día de amistosos: dinero, moral y las finales del torneo */
export function friendliesAfterDay(w: World, today: Fixture[]): void {
  const user = w.userClubId, p = w.preseason, c = user ? w.clubs[user] : null;
  if (!c || !p) return;
  for (const f of today) {
    if (!f.result || !involves(f, c.id)) continue;
    const home = f.homeId === c.id, won = f.result.home > f.result.away === home;
    // Ganar o perder en pretemporada se nota poco
    for (const q of roster(w, c.id)) q.morale = Math.max(0, Math.min(100, q.morale + (won ? 0.6 : -0.4)));
    if (f.group !== 'torneo') income(w, c, p, `Amistoso contra ${clubInfo(w, home ? f.awayId : f.homeId).name}`, friendlyMoney(w, c, home ? f.awayId : f.homeId, home));
  }
  const t = p.tournament, games = today.filter(f => f.group === 'torneo' && f.result);
  if (!t || !games.length) return;
  const win = (f: Fixture) => (f.result!.home > f.result!.away ? f.homeId : f.awayId), lose = (f: Fixture) => (win(f) === f.homeId ? f.awayId : f.homeId);
  if (games[0].stage === 1 && games.length === 2) {
    for (const [l, ids] of [['tercer puesto', games.map(lose)], ['final', games.map(win)]] as const) {
      const [h, a] = ids[1] === t.hostId ? [ids[1], ids[0]] : [ids[0], ids[1]];
      push(w, addDays(t.date, 1), h, a, `${t.name}, ${l}`, { group: 'torneo', stage: 2, ...(h === t.hostId ? {} : { neutral: true }) });
    }
  } else if (games[0].stage === 2) {
    const final = games.find(f => f.label?.endsWith('final'))!;
    t.winner = win(final);
    const champion = t.winner === c.id;
    income(w, c, p, t.own ? `${t.name}: taquilla de los dos días` : `${t.name}: por participar`, t.fee);
    if (champion && t.prize) income(w, c, p, `${t.name}: premio al campeón`, t.prize);
    if (champion) for (const q of roster(w, c.id)) q.morale = Math.min(100, q.morale + 2.5);
    if (champion) c.fanMood = Math.min(1, (c.fanMood ?? 0.5) + 0.03);
    addNews(w, 'season', champion ? `Ganamos el ${t.name}` : `${clubInfo(w, t.winner).name} gana el ${t.name}`,
      champion ? 'Buen final de semana: el equipo coge confianza antes de empezar.' : 'Nos sirve para coger ritmo y ver cómo estamos.', { important: false, links: [{ label: 'Ver la pretemporada', to: 'pretemporada' }] });
  }
}
function income(w: World, c: ClubRecord, p: Preseason, concept: string, v: number): void { if (v) { addFinance(w, c.id, concept, v); p.money += v; } }

// ---------- El ayudante ----------
/** Plan del ayudante: cuatro o cinco semanas, un torneo de nivel parecido y amistosos de menos a más */
export function autoPreseason(w: World): string {
  const { c, p, first } = need(w);
  if (w.date < p.start) {
    const last = addDays(first, -MIN_WEEKS * 7), want = addDays(w.date, 1);
    p.start = want > last ? last : want;
    if (p.start <= w.date) p.start = addDays(w.date, 1);
    p.weeks = maxWeeks(p.start, first);
    c.pre!.start = p.start; c.pre!.end = cap(p.start, p.weeks, first);
  }
  p.focus = 'equilibrada'; p.intensity = 'normal';
  if (!p.tournament) {
    const t = [p.offers[1], p.offers[0], p.offers[2]].find(x => x && !tournamentProblem(w, x));
    if (t) joinTournament(w, t.id);
  }
  const rivals = friendlyRivals(w), wanted = [-9, -5, -2, 0, 3], total = p.tournament ? 6 : 5;
  let home = true, k = 0;
  for (const d of freeFriendlyDays(w)) {
    if (count(w) >= total || k >= wanted.length) break;
    // Uno o dos por semana: miércoles, sábado o domingo
    if (![3, 6, 0].includes(new Date(d + 'T12:00:00Z').getUTCDay()) || !freeFriendlyDays(w).includes(d) || busy(w, c.id, d, 3)) continue;
    const played = new Set(mineFriendlies(w).flatMap(f => [f.homeId, f.awayId]));
    const r = rivals.filter(x => !played.has(x.id) && !p.tournament?.teams.includes(x.id) && !busy(w, x.id, d, 1) && (!home || (x.home ?? -1) > -2e4)).sort((a, b) => Math.abs(a.diff - wanted[k]) - Math.abs(b.diff - wanted[k]) || (w.clubs[b.id] ? 1 : 0) - (w.clubs[a.id] ? 1 : 0))[0];
    if (!r) continue;
    addFriendly(w, r.id, d, home && r.home !== null);
    home = !home; k++;
  }
  settled(w);
  const n = count(w);
  return `Pretemporada preparada: empezamos el ${dm(p.start)}, ${p.weeks} ${p.weeks === 1 ? 'semana' : 'semanas'}, con ${n} ${n === 1 ? 'partido' : 'partidos'}${p.tournament ? ` (incluido el ${p.tournament.name})` : ''}.`;
}

// ---------- Los demás clubes ----------
const AI_MINUTES = [22, 21, 20, 20, 19, 18, 17, 16, 15, 13, 11, 8];
/** ¿Tiene ese día un club de la máquina uno de sus amistosos? Uno cada seis días desde la segunda semana */
export function closedDoor(w: World, c: ClubRecord, date: string): boolean {
  if (c.id === w.userClubId || preState(c, w.season, date) !== 'pretemporada') return false;
  const n = days(c.pre!.start, date) - 9;
  return n >= 0 && n % 6 === 0 && days(date, c.pre!.first) >= 3;
}
/** Los demás clubes también juegan amistosos: no se simulan, pero dejan los minutos, la química y el dominio del sistema de uno */
export function rivalFriendlies(w: World, date: string): void {
  for (const c of Object.values(w.clubs)) {
    if (!closedDoor(w, c, date) || w.fixtures.some(f => f.date === date && involves(f, c.id))) continue;
    const squad = roster(w, c.id).filter(p => !p.injury).sort((a, b) => overall(b) - overall(a)).slice(0, 12);
    playMinutes(w, c, squad);
  }
}
function playMinutes(w: World, c: ClubRecord, squad: PlayerRecord[]): void {
  squad.forEach((p, i) => fitnessMatch(p, AI_MINUTES[i]));
  famAfterGame(w, c.id, squad.map((p, i) => ({ playerId: p.id, seconds: AI_MINUTES[i] * 60 })));
  for (let i = 0; i < squad.length; i++) for (let j = i + 1; j < squad.length; j++) {
    const k = pairKey(squad[i].id, squad[j].id);
    c.pairMinutes[k] = (c.pairMinutes[k] ?? 0) + (AI_MINUTES[i] * AI_MINUTES[j]) / 40;
  }
}

/** Las vacaciones sientan bien: cada día de más antes de empezar, algo de moral */
export function holiday(p: PlayerRecord): void { if (p.morale < 82) p.morale = Math.min(82, p.morale + 0.25); }

// ---------- Balance ----------
/** La víspera del primer partido oficial: cómo llega el equipo */
export function preseasonReport(w: World): void {
  const p = w.preseason, c = w.userClubId ? w.clubs[w.userClubId] : null;
  if (!p || p.report || p.season !== w.season || !c?.pre || w.date < addDays(c.pre.first, -1)) return;
  const team = roster(w, c.id), games = mineFriendlies(w).filter(f => f.result), won = games.filter(f => (f.result!.home > f.result!.away) === (f.homeId === c.id)).length;
  const short = team.filter(q => !q.injury && shapeOf(q) < 70), spike = team.filter(q => !q.injury && loadRatio(q) >= 1.6).length >= 4;
  p.report = { date: w.date, shape: teamShape(w, c.id), fam: Math.round(c.familiarity), won, lost: games.length - won, injured: team.filter(q => q.injury).length, short: short.map(q => q.id) };
  const r = p.report;
  addNews(w, 'staff', 'Balance de la pretemporada', [
    `La forma física media pasa del ${p.from.shape} % al ${r.shape} %${r.shape >= 75 ? ': llegamos bien' : r.shape >= 69 ? ': nos falta algo de ritmo' : ': llegamos cortos y se notará en los finales de partido'}.`,
    `El dominio del sistema, del ${p.from.fam} al ${r.fam}.`,
    games.length ? `En los amistosos, ${plural(won, 'victoria', 'victorias')} y ${plural(r.lost, 'derrota', 'derrotas')}.` : 'No hemos jugado amistosos: el equipo llega con menos rodaje que los demás.',
    r.injured ? `${plural(r.injured, 'jugador empieza', 'jugadores empiezan')} de baja.` : '',
    short.length ? `Cortos de forma: ${short.map(q => q.name).join(', ')}.` : '', spike ? 'La última semana ha sido muy dura: conviene aflojar.' : '',
  ].filter(Boolean).join(' '), { from: 'Preparador físico', important: true, links: [{ label: 'Ver la pretemporada', to: 'pretemporada' }, { label: 'Entrenamiento', to: 'entrenamiento' }] });
}
