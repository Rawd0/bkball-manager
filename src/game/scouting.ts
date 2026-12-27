// Ojeo: lo que el jugador de BKBALL sabe de cada jugador que no es suyo.
// El conocimiento (0–100) no cambia el rendimiento real: solo cómo se muestran los atributos en la interfaz.
//  - Jugadores propios: 100.
//  - Se gana viendo partidos contra ellos y, sobre todo, enviando ojeadores (a un jugador o a toda una plantilla).
//  - Baja un 25 % cada verano, porque los jugadores cambian.
import { overall } from '../engine/engine.js';
import type { Attributes } from '../engine/types.js';
import type { GameResult } from '../engine/types.js';
import { NAMES } from '../engine/names.js';
import { COUNTRIES, countryOfGame, inSpain } from './countries.js';
import { compInfo } from './competitions.js';
import { pullOf } from './pressure.js';
import { hasLeague, homeGames, leagueIds, POOLS, type LeagueId, leagueIdOf, LEAGUES, levelIn, type PoolId, userLeague } from './leagues.js';
import type { PlayerRecord, World } from './model.js';
import { abroadRoster } from './rosters.js';
import { addFinance, addNews, makeRng, marketSalary, nextId, payroll, roster, youthSquad, roundMoney } from './world.js';

export interface Scout { id: string; name: string; age: number; judging: number; salary: number }
/** Encargo de ojeo. Sin ojeador (scoutId vacío) está en cola: lo coge el primero que quede libre, por orden de llegada. */
export type ScoutKind = 'player' | 'club' | 'search' | 'league';
/** Perfil que se le pide a un ojeador que busque */
export interface SearchCriteria {
  pos: 0 | 1 | 2 | 3 | 4 | 5;            // 0 = cualquier puesto
  maxAge: number;
  maxSalary: number;                     // 0 = sin límite
  where: SearchWhere;
  license: 'todas' | 'sin-ext' | 'jfl' | 'com' | 'ext';
  /** Tipo de jugador que se busca: pesa los atributos que importan para ese papel */
  style?: SearchStyle;
  /** Altura mínima en cm (0 = cualquiera) */
  minHeight?: number;
}
/** Dónde buscar: una de las ligas de la partida, otra de las grandes ligas europeas, la Segunda FEB, toda Europa, los agentes libres o en cualquier sitio */
export type SearchWhere = LeagueId | PoolId | 'europa' | 'libres' | 'todo';
export type SearchStyle = 'cualquiera' | 'tirador' | 'anotador' | 'director' | 'defensor' | 'protector' | 'reboteador' | 'atleta';
export const STYLE_ATTRS: Record<Exclude<SearchStyle, 'cualquiera'>, { label: string; attrs: (keyof Attributes)[] }> = {
  tirador: { label: 'tirador', attrs: ['three', 'midRange', 'freeThrow'] },
  anotador: { label: 'anotador', attrs: ['finishing', 'midRange', 'three', 'ballHandling', 'clutch'] },
  director: { label: 'director de juego', attrs: ['passing', 'vision', 'ballHandling', 'iq'] },
  defensor: { label: 'defensor exterior', attrs: ['perimeterDef', 'steal', 'speed', 'stamina'] },
  protector: { label: 'protector del aro', attrs: ['interiorDef', 'block', 'defReb', 'jumping'] },
  reboteador: { label: 'reboteador', attrs: ['offReb', 'defReb', 'strength', 'jumping'] },
  atleta: { label: 'atleta', attrs: ['speed', 'jumping', 'strength', 'stamina'] },
};
const styleAvg = (p: PlayerRecord, st: SearchStyle | undefined) =>
  !st || st === 'cualquiera' ? overall(p) : STYLE_ATTRS[st].attrs.reduce((s, k) => s + p.attrs[k], 0) / STYLE_ATTRS[st].attrs.length;
export type SearchVerdict = 'Mejora al titular' | 'Rotación' | 'Proyecto de futuro' | 'Fondo de armario';
/** Encargo de ojeo. Sin ojeador (scoutId vacío) está en cola: lo coge el primero que quede libre, por orden de llegada. */
export interface ScoutAssignment { id: string; scoutId: string; kind: ScoutKind; targetId: string; days: number; done: number; criteria?: SearchCriteria;
  /** Liga o competición: vuelve a empezar al terminar, y si ya ha mandado las primeras impresiones */
  repeat?: boolean; early?: boolean }
export interface ScoutReport {
  id: string; date: string; kind: ScoutKind; targetId: string; scoutName: string;
  criteria?: SearchCriteria;
  /** Búsqueda por perfil: candidatos ordenados por lo que vio el ojeador */
  results?: { playerId: string; verdict: SearchVerdict; note?: string }[];
}

export const MAX_SCOUTS = 4;

/** Atributos que se intuyen viendo estadísticas: siempre se muestran, aunque sea en una horquilla amplia */
export const VISIBLE: (keyof Attributes)[] = ['three', 'freeThrow', 'finishing', 'offReb', 'defReb', 'passing', 'steal', 'block'];

// ---------- Conocimiento ----------
export function knowledgeOf(w: World, p: PlayerRecord): number {
  if (p.teamId && p.teamId === w.userClubId) return 100;
  return w.knowledge?.[p.id] ?? 0;
}

export function raiseKnowledge(w: World, playerId: string, to: number, add = 0): void {
  w.knowledge ??= {};
  const cur = w.knowledge[playerId] ?? 0;
  w.knowledge[playerId] = Math.round(Math.min(100, Math.max(cur + add, to > cur ? to : cur)));
}

/** Conocimiento inicial: los jugadores de la liga son conocidos de oídas; los agentes libres, menos */
export function initialKnowledge(w: World): void {
  w.knowledge = {};
  for (const p of Object.values(w.players)) w.knowledge[p.id] = p.teamId ? 20 : 8;
}

/** A quien entrenas lo conoces del todo, y se nota cuando se va él o te vas tú: después se olvida como los demás */
export function knowOwn(w: World): void {
  if (!w.userClubId) return;
  const k = (w.knowledge ??= {});
  for (const p of Object.values(w.players)) if (p.teamId === w.userClubId) k[p.id] = 100;
}

/** Tras un partido: el cuerpo técnico aprende algo de los rivales que han jugado */
export function knowledgeFromGame(w: World, game: GameResult, homeId: string, awayId: string): void {
  if (!w.userClubId || (homeId !== w.userClubId && awayId !== w.userClubId)) return;
  const rival = homeId === w.userClubId ? game.away : game.home;
  for (const l of rival.players) {
    if (!w.players[l.playerId] || l.seconds < 60) continue;
    const cur = w.knowledge?.[l.playerId] ?? 0;
    if (cur >= 65) continue;
    raiseKnowledge(w, l.playerId, 0, 4 + Math.min(8, l.seconds / 240));
    if ((w.knowledge![l.playerId] ?? 0) > 65) w.knowledge![l.playerId] = 65;
  }
}

// ---------- Horquillas ----------
/** Número pseudoaleatorio estable por jugador y atributo (para que la horquilla no esté centrada en el valor real) */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

export type Shown = number | [number, number] | null;

/** Valor mostrado (escala 1–20) según el conocimiento: exacto, horquilla o desconocido */
export function shownValue(real: number, k: number, key: string, visible: boolean): Shown {
  if (k >= 90) return real;
  if (!visible && k < 30) return null;
  const half = Math.max(1, Math.round(((100 - k) / 100) * (visible ? 5 : 6)));
  const width = half * 2;
  // Posición del valor real dentro de la horquilla, fija para cada jugador y atributo
  const a = Math.floor(hash(key) * (width + 1));
  let lo = real - a, hi = real + (width - a);
  if (lo < 1) { hi += 1 - lo; lo = 1; }
  if (hi > 20) { lo -= hi - 20; hi = 20; }
  return [Math.max(1, lo), Math.min(20, hi)];
}

// ---------- Ojeadores ----------
const FIRST = ['Paco', 'Luis', 'Marta', 'Jordi', 'Ana', 'Iñaki', 'Rubén', 'Nuria', 'Sergio', 'Elena', 'Toni', 'Carmen', 'Xavi', 'Lucía', 'Andrés', 'Pilar'];
const LAST = ['Ortega', 'Vidal', 'Lozano', 'Arrieta', 'Ferrer', 'Castaño', 'Uriarte', 'Molina', 'Rey', 'Salas', 'Prats', 'Iglesias', 'Bravo', 'Otero', 'Garrido', 'Soler'];

export const scoutSalary = (judging: number, scale = 1) => roundMoney((25_000 + judging * judging * 450) * scale);
function newScout(w: World, judging: number): Scout {
  const rng = makeRng(w), local = inSpain(w) ? null : NAMES[countryOfGame(w).name];
  return {
    id: nextId(w, 'sc'), name: `${rng.pick(local?.first ?? FIRST)} ${rng.pick(local?.last ?? LAST)}`, age: rng.int(29, 62), judging,
    salary: scoutSalary(judging, LEAGUES[userLeague(w)].costs),
  };
}

/** Ojeadores al empezar: dos en el club (uno en segunda) y una bolsa de libres */
export function initialScouts(w: World): void {
  const rng = makeRng(w), low = LEAGUES[userLeague(w)].tier > 1;
  w.scouts = low ? [newScout(w, rng.int(5, 9))] : [newScout(w, rng.int(8, 12)), newScout(w, rng.int(6, 11))];
  w.scoutPool = Array.from({ length: 6 }, () => newScout(w, low ? rng.int(4, 14) : rng.int(6, 18)));
  w.assignments = [];
  w.scoutReports = [];
}

const durationDays = (kind: ScoutKind, judging: number, clubs = 16) =>
  kind === 'league' ? Math.max(14, Math.round((34 - judging * 0.8) * Math.max(0.6, Math.min(1.6, clubs / 16))))
    : kind === 'player' ? Math.max(4, Math.round(12 - judging / 2.5))
    : kind === 'club' ? Math.max(8, Math.round(30 - judging))
    : Math.max(10, Math.round(24 - judging * 0.7));

const POS_NAME = ['cualquier puesto', 'base', 'escolta', 'alero', 'ala-pívot', 'pívot'];
const WHERE_NAME: Record<string, string> = { feb2: 'en la Segunda FEB', europa: 'en otras ligas europeas', libres: 'entre los agentes libres', todo: 'en cualquier sitio' };
const whereName = (x: SearchWhere) => WHERE_NAME[x] ?? `en ${LEAGUES[whereOf(x) as LeagueId].the}`;
/** Descripción corta del perfil: «Base, hasta 27 años, hasta 600.000 €, en la Liga Endesa» */
export function criteriaLabel(w: World, c: SearchCriteria): string {
  const pos = c.pos ? POS_NAME[c.pos][0].toUpperCase() + POS_NAME[c.pos].slice(1) : 'Cualquier puesto';
  const money = c.maxSalary ? `, sueldo hasta ${c.maxSalary >= 1e6 ? (c.maxSalary / 1e6).toLocaleString('es-ES') + ' M€' : Math.round(c.maxSalary / 1000) + '.000 €'}` : '';
  const lic = { todas: '', jfl: `, ${countryOfGame(w).formed.replace(/^./, x => x.toLowerCase())}`, com: ', comunitarios', ext: ', extracomunitarios', 'sin-ext': ', sin extracomunitarios' }[c.license];
  const style = c.style && c.style !== 'cualquiera' ? ` ${STYLE_ATTRS[c.style].label}` : '';
  const height = c.minHeight ? `, desde ${(c.minHeight / 100).toFixed(2).replace('.', ',')} m` : '';
  return `${pos}${style}, hasta ${c.maxAge} años${height}${money}${lic}, ${whereName(c.where)}`;
}

export function normalizeCriteria(raw: Partial<SearchCriteria> | undefined): SearchCriteria {
  const pos = Number(raw?.pos ?? 0);
  const c: SearchCriteria = {
    pos: ([0, 1, 2, 3, 4, 5].includes(pos) ? pos : 0) as SearchCriteria['pos'],
    maxAge: Math.max(18, Math.min(40, Math.round(Number(raw?.maxAge ?? 30)))),
    maxSalary: Math.max(0, Math.round(Number(raw?.maxSalary ?? 0))),
    where: whereOf(raw?.where),
    license: (['todas', 'sin-ext', 'jfl', 'com', 'ext'] as const).includes(raw?.license as never) ? raw!.license! : 'todas',
  };
  if (raw?.style && raw.style in STYLE_ATTRS) c.style = raw.style;
  const h = Math.round(Number(raw?.minHeight ?? 0));
  if (h >= 160 && h <= 230) c.minHeight = h;
  return c;
}

/** Las partidas de antes guardaban «liga» para la Liga Endesa */
function whereOf(raw: string | undefined): SearchWhere {
  if (raw === 'liga') return 'acb';
  return raw && (raw in LEAGUES || raw in WHERE_NAME) ? raw as SearchWhere : 'todo';
}
/** En qué grupo de búsqueda está un jugador */
export function whereIs(w: World, p: PlayerRecord): Exclude<SearchWhere, 'todo'> {
  // Los de la segunda división de aquí van aparte; dirigiendo fuera, los clubes de la Primera y la Segunda FEB son unos más de Europa
  if (p.abroad) { const f = w.foreign?.clubs[p.abroad.clubId]; return f?.league && f.country === countryOfGame(w).name ? f.league : 'europa'; }
  return p.teamId && w.clubs[p.teamId] ? leagueIdOf(w, p.teamId) : 'libres';
}

/** ¿Está en ese grupo? Las primeras divisiones de otros países también se pueden mirar de una en una */
export function inWhere(w: World, p: PlayerRecord, where: string): boolean {
  if (whereIs(w, p) === where) return true;
  const f = p.abroad && w.foreign?.clubs[p.abroad.clubId];
  return !!f && ((f.top === where && !hasLeague(w, where as LeagueId)) || f.league === where);
}

/** Jugadores que encajan en el perfil (sin contar los propios ni los de cantera) */
export function searchPool(w: World, c: SearchCriteria): PlayerRecord[] {
  const bar = levelIn(w, w.userClubId, 55);
  return Object.values(w.players).filter(p => {
    if (p.youth || p.teamId === w.userClubId || p.loan?.from === w.userClubId) return false;
    if (c.where !== 'todo' && !inWhere(w, p, whereOf(c.where))) return false;
    if (c.pos && p.position !== c.pos) return false;
    if (p.age > c.maxAge) return false;
    if (c.minHeight && p.heightCm < c.minHeight) return false;
    // Para un perfil concreto, que al menos destaque algo en lo que se pide
    if (c.style && c.style !== 'cualquiera' && styleAvg(p, c.style) < bar) return false;
    const lic = p.homegrown ? 'JFL' : p.nationality === 'EXT' && !p.passport ? 'EXT' : 'COM';
    if (c.license === 'jfl' && lic !== 'JFL') return false;
    if (c.license === 'sin-ext' && lic === 'EXT') return false;
    if (c.license === 'com' && lic !== 'COM') return false;
    if (c.license === 'ext' && lic !== 'EXT') return false;
    if (c.maxSalary) {
      const ask = Math.max(p.contract?.salary ?? 0, marketSalary(p, w));
      if (ask > c.maxSalary * 1.1) return false;
    }
    return true;
  });
}

/**
 * Lo que ve el ojeador: media con un error que depende de su criterio, y en los jóvenes una parte del margen de mejora.
 * Devuelve los mejores con un veredicto respecto a la plantilla del usuario.
 */
export function runSearch(w: World, c: SearchCriteria, judging: number, n = 6): { playerId: string; verdict: SearchVerdict }[] {
  // Con un perfil, la mitad de la nota es lo bueno que es en lo que se pide
  const fit = (p: PlayerRecord) => (c.style && c.style !== 'cualquiera' ? (overall(p) + styleAvg(p, c.style)) / 2 : overall(p));
  const rng = makeRng(w);
  const noise = Math.max(1, (21 - judging) * 0.45);
  const seen = searchPool(w, c).map(p => {
    const err = rng.normal(0, noise);
    const now = overall(p) + err;
    const growth = p.age <= 23 ? Math.max(0, p.potential - overall(p)) * (0.25 + judging / 50) : 0;
    return { p, now, score: fit(p) + err + growth * 0.6, pot: now + growth };
  }).sort((a, b) => b.score - a.score).slice(0, n);
  const mine = w.userClubId ? roster(w, w.userClubId) : [];
  return seen.map(({ p, now, pot }) => {
    const same = mine.filter(x => x.position === p.position).map(overall).sort((a, b) => b - a);
    const best = same[0] ?? 0, second = same[1] ?? 0;
    const verdict: SearchVerdict = now >= best - 1 ? 'Mejora al titular'
      : p.age <= 23 && pot >= best ? 'Proyecto de futuro'
      : now >= second - 1 ? 'Rotación' : 'Fondo de armario';
    return { playerId: p.id, verdict };
  });
}

/** Encargos en cola (todavía sin ojeador), en orden */
export const queuedAssignments = (w: World) => (w.assignments ?? []).filter(a => !a.scoutId);

// ---------- Ligas y competiciones ----------
export interface ScoutTarget { id: string; name: string; the: string; country: string | null; clubs: number; players: number; knowledge: number }
/** Clubes de una liga o competición que se puede mandar a ver */
function targetClubs(w: World, id: string): string[] {
  const comp = (w.comps ?? []).find(c => c.id === id);
  if (comp) return [...new Set([...comp.groups, ...comp.pastGroups.flatMap(p => p.groups)].flatMap(g => g.clubIds))];
  if (id in LEAGUES && hasLeague(w, id as LeagueId)) return leagueIds(w, id as LeagueId);
  return Object.values(w.foreign?.clubs ?? {}).filter(c => c.top === id || (c.league === id && !c.bare)).map(c => c.id);
}
/** Jugadores que ve quien va a una liga o competición (los tuyos, no) */
export function targetPlayers(w: World, id: string): PlayerRecord[] {
  return targetClubs(w, id).filter(c => c !== w.userClubId).flatMap(c => (w.clubs[c] ? roster(w, c) : abroadRoster(w, c))).filter(p => !p.youth && p.loan?.from !== w.userClubId);
}
export function targetName(w: World, id: string): string {
  if (id === 'EL' || id === 'EC' || id === 'BCL') return compInfo(w, id).name;
  return LEAGUES[id as LeagueId]?.name ?? POOLS[id as PoolId]?.name ?? 'Liga desaparecida';
}
/** Ligas y competiciones europeas a las que se puede mandar a un ojeador */
export function scoutTargets(w: World): ScoutTarget[] {
  const ids = [...Object.keys(LEAGUES), ...Object.keys(POOLS), ...(w.phase === 'offseason' ? [] : ['EL', 'EC', 'BCL'].filter(id => w.comps?.some(c => c.id === id)))];
  return ids.map(id => {
    const list = targetPlayers(w, id), clubs = targetClubs(w, id), home = Object.values(LEAGUES).find(l => l.id === id || l.below === id);
    return { id, name: targetName(w, id), the: id in LEAGUES ? LEAGUES[id as LeagueId].the : targetName(w, id), country: Object.values(COUNTRIES).find(x => x.name === home?.country || x.id === home?.country)?.name ?? home?.country ?? null, clubs: clubs.length, players: list.length,
      knowledge: list.length ? Math.round(list.reduce((s, p) => s + knowledgeOf(w, p), 0) / list.length) : 0 };
  }).filter(t => t.clubs >= 6 && t.players >= 40);
}
/** Lo que tarda un ojeador en ver una liga o competición entera */
export const leagueDays = (w: World, id: string, judging: number) => durationDays('league', judging, targetClubs(w, id).length);

const n1 = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');
/**
 * Los más interesantes de una liga para el club: los que mejorarían la plantilla, los jóvenes con futuro y las ocasiones, siempre que
 * se dejasen convencer. El ojeador se equivoca según su criterio, y explica por qué ha apuntado a cada uno.
 */
export function leagueFinds(w: World, id: string, judging: number, n = 10): { playerId: string; verdict: SearchVerdict; note: string }[] {
  const user = w.userClubId!, club = w.clubs[user], rng = makeRng(w), noise = Math.max(0.6, (21 - judging) * 0.24), mine = roster(w, user), room = club.salaryBudget - payroll(w, user);
  // Los del informe anterior de la misma liga ya los tienes: ahora busca otros
  const told = new Set((w.scoutReports ?? []).find(r => r.kind === 'league' && r.targetId === id)?.results?.map(r => r.playerId));
  const level = new Map([1, 2, 3, 4, 5].map(pos => [pos, mine.filter(x => x.position === pos).map(overall).sort((a, b) => b - a)]));
  const seen = targetPlayers(w, id).flatMap(p => {
    if ((w.futures ?? []).some(f => f.playerId === p.id) || p.contract?.until) return [];
    const now = overall(p) + rng.normal(0, noise), growth = p.age <= 23 ? Math.max(0, p.potential - overall(p)) * (0.3 + judging / 45) : 0;
    const [best = 0, second = 0] = level.get(p.position) ?? [];
    const verdict: SearchVerdict = now >= best - 1 ? 'Mejora al titular' : p.age <= 23 && now + growth >= best ? 'Proyecto de futuro' : now >= second - 1 ? 'Rotación' : 'Fondo de armario';
    if (verdict === 'Fondo de armario') return [];
    const pull = pullOf(w, p, user).value;
    if (pull < 24) return [];
    const pay = Math.max(marketSalary(p, w), (p.contract?.salary ?? 0) * 0.8), fits = pay <= Math.max(room, club.salaryBudget * 0.12), ending = p.contract?.years === 1;
    return [{ p, verdict, pull, pay, fits, ending, score: (now - second) * 0.8 + growth * 0.8 + (pull - 40) / 8 + (ending ? 3 : 0) + (fits ? 2 : -5) + (p.listed ? 2 : 0) - Math.max(0, p.age - 31) * 1.5 - (told.has(p.id) ? 7 : 0) }];
  }).sort((a, b) => b.score - a.score);
  const per = new Map<number, number>(), out: typeof seen = [];
  for (const x of seen) {
    if ((per.get(x.p.position) ?? 0) >= 3) continue;
    per.set(x.p.position, (per.get(x.p.position) ?? 0) + 1);
    if (out.push(x) >= n) break;
  }
  return out.map(({ p, verdict, pull, pay, fits, ending }) => {
    const parts: string[] = [], line = p.lines?.[id], s = line && line.gp >= 3 ? line : p.teamId && p.stats.gp >= 3 ? p.stats : null;
    const top = (Object.keys(STYLE_ATTRS) as Exclude<SearchStyle, 'cualquiera'>[]).map(k => ({ k, v: styleAvg(p, k) })).sort((a, b) => b.v - a.v)[0];
    if (s) parts.push(`${n1(s.pts / s.gp)} puntos, ${n1(s.reb / s.gp)} rebotes y ${n1(s.ast / s.gp)} asistencias en ${Math.round(s.min / s.gp)} minutos`);
    if (top.v >= overall(p) + 4) parts.push(`destaca como ${STYLE_ATTRS[top.k].label}`);
    if (p.age <= 23 && verdict === 'Proyecto de futuro') parts.push(`con ${p.age} años tiene mucho margen`);
    if (ending) parts.push('acaba contrato en junio');
    if (!fits) parts.push(`es caro: pediría unos ${pay >= 1e6 ? n1(pay / 1e6) + ' M€' : Math.round(pay / 1000) + ' mil €'}`);
    if (pull >= 55) parts.push('le gustaría venir');
    if (!parts.length) parts.push(verdict === 'Rotación' ? 'daría relevo en su puesto' : 'por nivel, sería de los mejores en su puesto');
    const t = parts.join('; ');
    return { playerId: p.id, verdict, note: t[0].toUpperCase() + t.slice(1) + '.' };
  });
}
/** Lo que se aprende de una liga: algo de todos y más de los que juegan */
function learnLeague(w: World, id: string, judging: number, part: number): void {
  for (const c of targetClubs(w, id)) {
    if (c === w.userClubId) continue;
    const list = (w.clubs[c] ? roster(w, c) : abroadRoster(w, c)).sort((a, b) => overall(b) - overall(a));
    list.forEach((p, i) => {
      const to = Math.round(Math.min(62, (i < 9 ? 34 : 26) + judging * 1.3) * part), k = knowledgeOf(w, p);
      // Quien ya estaba visto se conoce algo mejor con cada vuelta
      raiseKnowledge(w, p.id, to, part === 1 && k >= to && k < 70 ? Math.min(5, 70 - k) : 0);
    });
  }
}
const reportLinks = (w: World, rid: string | null, ids: string[]) => [...(rid ? [{ label: 'Ver el informe', to: `ojeo?informe=${rid}` }] : []), ...ids.slice(0, 3).map(p => ({ label: w.players[p].name, to: `jugador/${p}` }))];

/** A mitad del encargo, las primeras impresiones */
function firstLook(w: World, a: ScoutAssignment, scout: Scout): void {
  a.early = true;
  learnLeague(w, a.targetId, scout.judging, 0.75);
  const l = leagueFinds(w, a.targetId, scout.judging, 3);
  if (l.length) addNews(w, 'info', `Primeras impresiones de ${targetName(w, a.targetId)}`, `${scout.name} va por la mitad y ya se ha fijado en ${l.map(x => w.players[x.playerId].name).join(', ')}. El informe completo llegará en unos ${Math.max(1, a.days - a.done)} días.`,
    { important: false, from: scout.name, links: reportLinks(w, null, l.map(x => x.playerId)) });
}
function leagueReport(w: World, a: ScoutAssignment, scout: Scout): void {
  const id = a.targetId, name = targetName(w, id);
  if (!targetPlayers(w, id).length) {
    addNews(w, 'info', `Se queda sin ver ${name}`, `${scout.name} vuelve: la competición ha terminado y ya no hay partidos que ver.`, { important: false, from: scout.name });
    return;
  }
  const before = scoutTargets(w).find(t => t.id === id)?.knowledge ?? 0;
  learnLeague(w, id, scout.judging, 1);
  const results = leagueFinds(w, id, scout.judging), rid = nextId(w, 'rp');
  for (const r of results) raiseKnowledge(w, r.playerId, Math.min(82, 50 + scout.judging * 1.6));
  const after = scoutTargets(w).find(t => t.id === id)?.knowledge ?? before;
  addNews(w, 'info', `Informe de ${name}`, (results.length
    ? `${scout.name} ha visto a todos los equipos y te propone ${results.length} ${results.length === 1 ? 'nombre' : 'nombres'}. Los que más le gustan: ${results.slice(0, 3).map(r => `${w.players[r.playerId].name} (${r.verdict.toLowerCase()})`).join(', ')}.`
    : `${scout.name} ha visto a todos los equipos y no cree que haya nadie que os mejore y quiera venir.`)
    + (after > before ? ` Lo que sabemos de sus jugadores pasa del ${before} % al ${after} %.` : '') + (a.repeat ? ' Sigue allí y te mandará otro informe.' : ''),
    { from: scout.name, links: reportLinks(w, rid, results.map(r => r.playerId)) });
  (w.scoutReports ??= []).unshift({ id: rid, date: w.date, kind: 'league', targetId: id, scoutName: scout.name, results });
  w.scoutReports.length = Math.min(w.scoutReports.length, 30);
  // Se queda en esa liga, pero lo que espere en la cola va antes
  if (a.repeat) (w.assignments ??= []).push({ id: nextId(w, 'as'), scoutId: '', kind: 'league', targetId: id, days: 0, done: 0, repeat: true });
}

function checkTarget(w: World, kind: ScoutKind, targetId: string): void {
  if (kind === 'league') {
    const t = scoutTargets(w).find(x => x.id === targetId);
    if (!t) throw new Error('Esa liga o competición no se puede ver ahora.');
    if ((w.assignments ?? []).some(a => a.kind === 'league' && a.targetId === targetId)) throw new Error(`Ya hay un ojeador para ${t.name}.`);
    return;
  }
  if (kind === 'search') {
    if ((w.assignments ?? []).filter(a => a.kind === 'search').length >= 3) throw new Error('Ya hay tres búsquedas en marcha o en cola. Espera a que termine alguna.');
    return;
  }
  if (kind === 'player') {
    const p = w.players[targetId];
    if (!p) throw new Error('Jugador no encontrado.');
    if (p.teamId === w.userClubId) throw new Error('Es un jugador de tu plantilla: ya lo conoces.');
  } else {
    if (!w.clubs[targetId] && !w.foreign?.clubs[targetId]) throw new Error('Club no encontrado.');
    if (targetId === w.userClubId) throw new Error('Es tu propio club.');
  }
  if ((w.assignments ?? []).some(a => a.kind === kind && a.targetId === targetId)) {
    throw new Error(kind === 'player' ? 'Ya hay un informe pedido sobre este jugador.' : 'Ya hay un informe pedido sobre ese club.');
  }
}

/**
 * Pide un informe. Si se indica ojeador, debe estar libre; si no, lo coge el mejor libre y,
 * si todos están ocupados, el encargo queda en cola (nunca se quita a nadie su trabajo en curso).
 */
export function assignScout(w: World, scoutId: string | undefined, kind: ScoutKind, targetId: string, criteria?: SearchCriteria, repeat = false): ScoutAssignment {
  checkTarget(w, kind, targetId);
  let scout: Scout | undefined;
  if (scoutId) {
    scout = (w.scouts ?? []).find(s => s.id === scoutId);
    if (!scout) throw new Error('Ese ojeador no trabaja en el club.');
    if ((w.assignments ?? []).some(a => a.scoutId === scoutId)) throw new Error(`${scout.name} ya tiene un encargo. Elige otro ojeador o deja el informe en cola.`);
  } else scout = freeScout(w);
  if (!scout && !(w.scouts ?? []).length) throw new Error('No tienes ojeadores. Contrata uno en la página de Ojeo.');
  const a: ScoutAssignment = { id: nextId(w, 'as'), scoutId: scout?.id ?? '', kind, targetId: kind === 'search' ? '' : targetId, days: scout ? daysFor(w, kind, targetId, scout) : 0, done: 0, ...(kind === 'league' && repeat ? { repeat: true } : {}) };
  if (kind === 'search') a.criteria = normalizeCriteria(criteria);
  (w.assignments ??= []).push(a);
  return a;
}

const daysFor = (w: World, kind: ScoutKind, targetId: string, s: Scout) => (kind === 'league' ? leagueDays(w, targetId, s.judging) : durationDays(kind, s.judging));

/** Da los encargos en cola a los ojeadores que estén libres */
export function startQueued(w: World): void {
  for (const a of queuedAssignments(w)) {
    const scout = freeScout(w);
    if (!scout) return;
    a.scoutId = scout.id;
    a.days = daysFor(w, a.kind, a.targetId, scout);
    a.done = 0;
  }
}

/** Elige el ojeador libre con mejor criterio */
export function freeScout(w: World): Scout | undefined {
  return (w.scouts ?? []).filter(s => !(w.assignments ?? []).some(a => a.scoutId === s.id)).sort((a, b) => b.judging - a.judging)[0];
}

export function cancelAssignment(w: World, id: string): void {
  w.assignments = (w.assignments ?? []).filter(a => a.id !== id);
  startQueued(w);
}

export function hireScout(w: World, scoutId: string): Scout {
  if ((w.scouts ?? []).length >= MAX_SCOUTS) throw new Error(`Ya tienes ${MAX_SCOUTS} ojeadores, el máximo.`);
  const s = (w.scoutPool ?? []).find(x => x.id === scoutId);
  if (!s) throw new Error('Ese ojeador ya no está disponible.');
  w.scoutPool = w.scoutPool!.filter(x => x.id !== scoutId);
  w.scouts!.push(s);
  if (w.userClubId) addFinance(w, w.userClubId, `Fichaje del ojeador ${s.name}`, -Math.round(s.salary * 0.25));
  startQueued(w);
  return s;
}

export function releaseScout(w: World, scoutId: string): void {
  const s = (w.scouts ?? []).find(x => x.id === scoutId);
  if (!s) throw new Error('Ese ojeador no trabaja en el club.');
  w.scouts = w.scouts!.filter(x => x.id !== scoutId);
  // Su encargo no se pierde: vuelve al principio de la cola
  const mine = (w.assignments ?? []).filter(a => a.scoutId === scoutId);
  w.assignments = [...mine.map(a => ({ ...a, scoutId: '', done: 0 })), ...(w.assignments ?? []).filter(a => a.scoutId !== scoutId)];
  startQueued(w);
  w.scoutPool = [...(w.scoutPool ?? []), s].slice(-8);
  if (w.userClubId) addFinance(w, w.userClubId, `Indemnización al ojeador ${s.name}`, -Math.round(s.salary * 0.5));
}

/** Avanza los encargos los días indicados y entrega los informes terminados */
export function scoutingDays(w: World, days: number): void {
  if (days <= 0 || !w.assignments?.length) return;
  for (const a of [...w.assignments]) {
    if (!a.scoutId) continue;
    a.done += days;
    const scout = w.scouts!.find(s => s.id === a.scoutId);
    if (a.kind === 'league' && scout && !a.early && a.done >= a.days / 2 && a.done < a.days) firstLook(w, a, scout);
    if (a.done < a.days) continue;
    w.assignments = w.assignments!.filter(x => x !== a);
    if (!scout) continue;
    if (a.kind === 'league') { leagueReport(w, a, scout); continue; }
    const quality = scout.judging;
    const rid = nextId(w, 'rp');
    if (a.kind === 'search') {
      const c = a.criteria ?? normalizeCriteria(undefined);
      const results = runSearch(w, c, quality);
      for (const r of results) raiseKnowledge(w, r.playerId, Math.min(88, 55 + quality * 1.6));
      const names = results.slice(0, 3).map(r => w.players[r.playerId]?.name).filter(Boolean);
      addNews(w, 'info', `Búsqueda terminada: ${criteriaLabel(w, c).split(',')[0]}`, results.length
        ? `${scout.name} ha encontrado ${results.length} candidatos (${criteriaLabel(w, c)}). Los que más le gustan: ${names.join(', ')}. Tienes el informe completo en Ojeo.`
        : `${scout.name} no ha encontrado a nadie con ese perfil (${criteriaLabel(w, c)}). Prueba a abrir un poco la búsqueda.`,
        { links: [{ label: 'Ver el informe', to: `ojeo?informe=${rid}` }, ...results.slice(0, 3).map(r => ({ label: w.players[r.playerId].name, to: `jugador/${r.playerId}` }))] });
      (w.scoutReports ??= []).unshift({ id: rid, date: w.date, kind: 'search', targetId: '', scoutName: scout.name, criteria: c, results });
      w.scoutReports.length = Math.min(w.scoutReports.length, 30);
      continue;
    }
    if (a.kind === 'player') {
      const p = w.players[a.targetId];
      if (!p) continue;
      raiseKnowledge(w, p.id, Math.min(100, 72 + quality * 1.4));
      addNews(w, 'info', `Informe de ojeo: ${p.name}`, `${scout.name} ha terminado su informe. Los atributos de ${p.name} ya se ven con más detalle en su ficha.`,
        { links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}` }, { label: 'Comparar', to: `comparar?ids=${p.id}` }] });
    } else {
      const club = w.clubs[a.targetId] ?? w.foreign?.clubs[a.targetId];
      if (!club) continue;
      const players = w.clubs[a.targetId] ? roster(w, club.id) : abroadRoster(w, club.id), kids = w.clubs[a.targetId] ? youthSquad(w, club.id) : [];
      for (const p of players) raiseKnowledge(w, p.id, Math.min(92, 50 + quality * 1.6));
      // De paso ve algún partido del filial
      for (const p of kids) raiseKnowledge(w, p.id, Math.min(80, 38 + quality * 1.4));
      addNews(w, 'info', `Informe de ojeo: ${club.name}`, `${scout.name} ha visto a toda la plantilla de ${club.name}${kids.length ? ' y a su filial' : ''}. Los datos de sus jugadores ya se ven con más detalle.`,
        { links: [{ label: `Ver la plantilla de ${club.name}`, to: `club/${club.id}` }] });
    }
    (w.scoutReports ??= []).unshift({ id: rid, date: w.date, kind: a.kind, targetId: a.targetId, scoutName: scout.name });
    w.scoutReports.length = Math.min(w.scoutReports.length, 30);
  }
  startQueued(w);
}

/** Sueldos de los ojeadores (se cobran por jornada de liga) */
export function payScouts(w: World): void {
  if (!w.userClubId || !w.scouts?.length) return;
  const total = w.scouts.reduce((s, x) => s + x.salary, 0);
  addFinance(w, w.userClubId, 'Sueldos de los ojeadores (jornada)', -total / (homeGames(w.clubs[w.userClubId]) * 2));
}

/** Texto del potencial según lo que se sabe */
export function potentialKnown(k: number): boolean { return k >= 60; }

export const overallShown = (p: PlayerRecord, k: number): Shown =>
  shownValue(Math.max(1, Math.min(20, Math.round(overall(p) / 5))), k, p.id + ':ovr', true);
