// Estado de ánimo: la moral de cada jugador tiende a un valor que sale de sus circunstancias (minutos, papel, sueldo,
// resultados, relación con el entrenador, vestuario, cansancio, contrato…) y de lo que ha pasado últimamente (charlas,
// multas, capitanía). Cada causa se ve en su ficha y en Vestuario, con lo que suma o resta.
import { overall } from '../engine/engine.js';
import { countryOfGame } from './countries.js';
import { expectedPlace, leagueIdOf } from './leagues.js';
import type { PlayerRecord, World } from './model.js';
import { ROLE_INFO } from './negotiation.js';
import { has } from './personality.js';
import { positionFitAll } from './positions.js';
import { addDays } from './dates.js';
import { minutesSince, recentMpg, roleOf } from './roles.js';
import { standings } from './season.js';
import { marketSalary, roster } from './world.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export interface MoodFactor { key: string; label: string; value: number; text: string }
export interface MoodEvent { key: string; label: string; value: number; until: string }
export interface MoodContext {
  clubId: string; user: boolean; place: number; expected: number; gp: number;
  /** Balance de los últimos cinco partidos, de −1 a 1, y cuántos ganados */
  last5: number; won5: number; n5: number;
  locker: number; payRatio: number; ranking: string[]; countries: (string | undefined)[]; glue: boolean;
}

/** Lo que comparten todos los jugadores de un club (se calcula una vez) */
export function moodContext(w: World, clubId: string, locker = 66): MoodContext {
  const c = w.clubs[clubId], list = roster(w, clubId);
  const table = standings(w, leagueIdOf(w, clubId));
  const i = table.findIndex(r => r.clubId === clubId);
  const last = w.fixtures.filter(f => f.result && f.comp !== 'amistoso' && (f.homeId === clubId || f.awayId === clubId)).sort((a, b) => a.date.localeCompare(b.date)).slice(-5);
  const won = last.filter(f => (f.homeId === clubId) === (f.result!.home > f.result!.away)).length;
  const ratios = list.filter(p => p.contract).map(p => p.contract!.salary / Math.max(1, marketSalary(p, w))).sort((a, b) => a - b);
  return {
    clubId, user: clubId === w.userClubId, place: i + 1, expected: expectedPlace(c), gp: table[i]?.gp ?? 0,
    last5: last.length ? (2 * won - last.length) / last.length : 0, won5: won, n5: last.length, locker,
    payRatio: ratios.length ? ratios[ratios.length >> 1] : 1,
    ranking: [...list].sort((a, b) => overall(b) - overall(a)).map(p => p.id),
    countries: list.map(p => p.country), glue: list.some(p => has(p, 'integrador')),
  };
}

const LEVEL = (rank: number) => (rank === 0 ? 4 : rank <= 4 ? 3 : rank <= 8 ? 2 : 1);

/** Lo que suma y resta en el ánimo de un jugador, de más a menos importante */
export function moodFactors(w: World, p: PlayerRecord, ctx: MoodContext): MoodFactor[] {
  const out: MoodFactor[] = [];
  const add = (key: string, label: string, value: number, text: string) => { const v = Math.round(value * 10) / 10; if (Math.abs(v) >= 1) out.push({ key, label, value: v, text }); };
  const role = roleOf(w, p), info = ROLE_INFO[role], rank = ctx.ranking.indexOf(p.id);
  const amb = has(p, 'ambicioso'), calm = has(p, 'leal') || has(p, 'profesional');

  if (p.injury && p.injury.daysLeft > 0) add('lesion', 'Lesionado', p.injury.daysLeft > 30 ? -5 : -2, 'Quiere volver cuanto antes.');
  else if (p.recentMin?.length || p.stats.gp) {
    const m = recentMpg(p), d = m - info.minutes;
    add('minutos', 'Minutos', d >= 0 ? Math.min(7, d * 0.7) * (amb ? 1.3 : 1) : Math.max(-19, d * 1.5) * (amb ? 1.35 : calm ? 0.6 : 1),
      `Juega ${m.toFixed(0)} minutos y cuenta como ${info.label.toLowerCase()} (unos ${info.minutes}).`);
  }
  const merit = p.age <= 21 && rank > 6 ? 1.5 : LEVEL(rank);
  if (info.level < merit) add('papel', 'Papel en el equipo', -6 * (merit - info.level) * (amb ? 1.4 : calm ? 0.6 : 1), `Por nivel cree que debería ser ${merit >= 4 ? 'la estrella' : merit >= 3 ? 'titular' : 'de la rotación'}.`);
  else if (info.level > merit) add('papel', 'Papel en el equipo', Math.min(5, 3 * (info.level - merit)), 'Se siente valorado: tiene más peso del que esperaba.');

  if (p.contract && !p.loan && !p.contract.until && !p.youth) {
    const r = p.contract.salary / Math.max(1, marketSalary(p, w)) / Math.max(0.1, ctx.payRatio);
    if (r < 0.72 && rank < 10) add('sueldo', 'Sueldo', (r < 0.55 ? -8 : -4.5) * (amb ? 1.5 : has(p, 'leal') ? 0.5 : 1), 'Cobra menos que compañeros de su nivel.');
    else if (r > 1.35) add('sueldo', 'Sueldo', 3.5, 'Está muy bien pagado para lo que se paga en el vestuario.');
    if (ctx.user && p.contract.years === 1 && rank < 9 && w.date > `${w.season}-12-15` && w.phase !== 'offseason' && !(w.negotiations ?? []).some(n => n.playerId === p.id && n.status === 'open')) {
      add('contrato', 'Acaba contrato', has(p, 'leal') ? -5 : -3.5, 'Termina en junio y nadie le ha hablado de renovar.');
    }
  }
  if (ctx.gp >= 4 || ctx.n5 >= 3) {
    let v = clamp((ctx.expected - ctx.place) * 0.6, -5, 4) * (ctx.gp >= 4 ? 1 : 0) + ctx.last5 * 3.5;
    v *= has(p, 'competitivo') ? 1.35 : v < 0 && has(p, 'leal') ? 0.7 : 1;
    add('resultados', 'Resultados', v, `${ctx.won5} de los últimos ${ctx.n5} ganados${ctx.gp ? `, ${ctx.place}.º en la liga` : ''}.`);
  }
  if (ctx.user) add('entrenador', 'Relación contigo', clamp((p.rapport - 60) / 5, -8, 7), p.rapport >= 75 ? 'Confía plenamente en ti.' : p.rapport >= 60 ? 'Os entendéis bien.' : p.rapport >= 40 ? 'La relación es fría.' : 'No se fía de ti.');
  add('vestuario', 'Ambiente', clamp((ctx.locker - 66) / 6, -5, 4), ctx.locker >= 66 ? 'Hay buen ambiente en el vestuario.' : 'El vestuario está revuelto.');
  if ((p.fatigue ?? 0) > 28) add('cansancio', 'Cansancio', (p.fatigue ?? 0) > 42 ? -5 : -2.5, 'Arrastra muchos partidos seguidos.');
  if (p.wantsOut) add('salida', 'Quiere marcharse', -9, 'Ha pedido salir del club.');
  if (p.joined && daysBetween(p.joined, w.date) < 75 && p.country && p.country !== countryOfGame(w).name && ctx.countries.filter(x => x === p.country).length < 2) {
    add('adaptacion', 'Adaptación', ctx.glue ? -1.5 : -3.5, ctx.glue ? 'Es nuevo, pero hay compañeros que le ayudan.' : 'Es nuevo en el país y no tiene a nadie del suyo en el equipo.');
  }
  if (ctx.user) {
    const slot = w.clubs[ctx.clubId].starters.indexOf(p.id);
    const fit = slot >= 0 ? positionFitAll(p)[(slot + 1) as 1] ?? 100 : 100;
    if (fit < 70) add('puesto', 'Fuera de su puesto', -5, 'Sale de titular en un puesto que no es el suyo.');
    const promise = (w.promises ?? []).find(x => x.playerId === p.id);
    if (promise) add('promesa', 'Promesa pendiente', 3, promise.kind === 'renovar' ? 'Le prometiste hablar de su renovación.' : promiseText(w, p, promise));
    if (w.clubs[ctx.clubId].captain === p.id) add('capitan', 'Capitán', 4, 'Llevar el brazalete le hace sentirse importante.');
  }
  for (const e of p.moodEvents ?? []) if (e.until >= w.date) add(e.key, e.label, e.value, `Hasta el ${e.until.slice(8, 10)}/${e.until.slice(5, 7)}.`);
  return out.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

function promiseText(w: World, p: PlayerRecord, pr: { date: string; minutes: number }): string {
  const s = minutesSince(w, p, pr.date), ends = addDays(pr.date, 30);
  return `Le prometiste ${pr.minutes} minutos (hasta el ${ends.slice(8, 10)}/${ends.slice(5, 7)}). ${s.games ? `Lleva ${s.mpg.toFixed(1).replace('.', ',')} de media en ${s.games} ${s.games === 1 ? 'partido' : 'partidos'}.` : 'Aún no hay partidos que cuenten.'}`;
}

/** Moral a la que tiende (0–100) */
export const moodTarget = (factors: MoodFactor[]): number => clamp(66 + factors.reduce((s, f) => s + f.value, 0), 2, 98);

/** Cada día el ánimo se acerca a lo que piden sus circunstancias (los demás clubes, una vez por semana) */
export function moodDaily(w: World, locker: (clubId: string) => number, date = w.date): void {
  const monday = new Date(date + 'T12:00:00Z').getUTCDay() === 1;
  for (const id of Object.keys(w.clubs)) {
    const user = id === w.userClubId;
    if (!user && !monday) continue;
    const ctx = moodContext(w, id, locker(id)), step = user ? 0.045 : 0.27;
    for (const p of roster(w, id)) p.morale = clamp(p.morale + (moodTarget(moodFactors(w, p, ctx)) - p.morale) * step, 0, 100);
  }
}

/** Apunta algo que ha pasado y que le durará unos días. Sustituye a lo anterior del mismo tipo */
export function moodEvent(w: World, p: PlayerRecord, key: string, label: string, value: number, until: string): void {
  p.moodEvents = [...(p.moodEvents ?? []).filter(e => e.key !== key && e.until >= w.date), { key, label, value: Math.round(value * 10) / 10, until }].slice(-6);
}

/** Peso en el vestuario (0–100): nivel, edad, años en el club y carácter */
export function influence(w: World, p: PlayerRecord, ranking?: string[]): number {
  const club = p.teamId ? w.clubs[p.teamId] : undefined;
  if (!club) return 0;
  const rank = (ranking ?? [...roster(w, club.id)].sort((a, b) => overall(b) - overall(a)).map(x => x.id)).indexOf(p.id);
  const years = p.history.filter(h => h.teamShort === club.short).length;
  return Math.round(clamp(38 - rank * 3 + clamp((p.age - 20) * 2.1, 0, 25) + Math.min(15, years * 4) + (has(p, 'lider') ? 20 : 0) + (has(p, 'integrador') ? 5 : 0) - (has(p, 'conflictivo') ? 6 : 0) - (p.loan || p.contract?.until ? 12 : 0), 0, 100));
}
export const influenceLabel = (v: number) => (v >= 62 ? 'Líder' : v >= 42 ? 'Con peso' : v >= 24 ? 'Uno más' : 'Recién llegado');

/** Capitán del club: el que nombró el entrenador o, si no hay, el de más peso */
export function captainOf(w: World, clubId: string): PlayerRecord | undefined {
  const c = w.clubs[clubId];
  if (!c) return undefined;
  const list = roster(w, clubId).filter(p => !p.loan);
  const named = c.captain ? list.find(p => p.id === c.captain) : undefined;
  if (named || !list.length) return named;
  const ranking = [...list].sort((a, b) => overall(b) - overall(a)).map(p => p.id);
  return [...list].sort((a, b) => influence(w, b, ranking) - influence(w, a, ranking))[0];
}
