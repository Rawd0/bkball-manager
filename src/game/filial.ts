// Filial: la Liga U (sub-22), que juegan los segundos equipos de los clubes de la Liga Endesa, con el formato de 2026-27. En las partidas de
// otros países hay una liga de filiales con el mismo formato (Liga U22).
//  - Primera fase: dos grupos a doble vuelta, los viernes desde finales de septiembre hasta Navidad.
//  - Cruces: el primero del B sube al grupo A y el último del A baja; las otras dos plazas se juegan a un partido.
//  - Segunda fase, de enero a abril: otra liga a doble vuelta en cada grupo, desde cero.
//  - Final a seis en mayo: los cuatro primeros del A y los dos ganadores de los cruces entre A5–B2 y B1–A6.
// Los partidos se juegan con el motor. Los minutos hacen crecer a los jóvenes (development.ts) y el director de cantera cuenta en el
// buzón lo que pasa. Los del filial pueden ir convocados con el primer equipo sin dejar de jugar aquí («vinculados»), y los más
// jóvenes del primer equipo bajan a coger ritmo.
import { conversionMatch } from './conversion.js';
import { matchReport } from './matchReport.js';
import { fitnessMatch } from './fitness.js';
import { knowledgeFromGame } from './scouting.js';
import { ligaUPlayers, ligaUTeams } from '../data/ligaU.js';
import { nameKey } from '../data/realDatabase.js';
import { overall, pir, simulateGame, type LeagueStyle } from '../engine/engine.js';
import { defaultTactic } from '../engine/generator.js';
import { Rng } from '../engine/rng.js';
import { shapedAttributes } from '../engine/shape.js';
import type { GameResult, Player, PlayerLine, Position, Team } from '../engine/types.js';
import { staffQuality } from './club.js';
import { countryOfGame, reserveLeague } from './countries.js';
import { addDays, onOrAfter, weekday } from './dates.js';
import { injuriesAfterGame, injuryRisk } from './injuries.js';
import { defOf, leagueClubs, mainLeague } from './leagues.js';
import type { Decision, FilialRole, LigaU, LigaUStage, PlayerRecord, SeasonStats, UFixture, World } from './model.js';
import { hash01 } from './personality.js';
import { positionFitAll } from './positions.js';
import { rosterChanged } from './rosters.js';
import { activeSystem, engineTactic, famAfterGame } from './systems.js';
import { addNews, dec, emptyStats, makeRng, matchTeam, playerFromDb, roster, youthSquad } from './world.js';
import { newYouth, YOUTH_MAX } from './youth.js';

/** Categoría sub-22: hasta los que cumplen 21 años en la temporada */
export const U22_MAX = 21;
/** Jugadores con los que trabaja un filial (si le faltan, llegan juveniles) y máximo de vinculados al primer equipo a la vez */
export const FILIAL_SIZE = 12;
export const LINKED_MAX = 4;
const MIN_TEAM = 8;

/** Cómo se juega entre jóvenes: los mismos 79 puntos por partido que en la Liga U real, con menos acierto y más pérdidas que en la Liga Endesa */
export const U_STYLE: LeagueStyle = { two: -0.074, three: -0.084, ft: -0.06, pace: 1, ast: 0.9, blk: 0.95, tov: 1.05, stl: 0.95, foul: 1, out: 1 };
const HOME_EDGE = 0.95;

const STAGE_NAME: Record<LigaUStage, string> = {
  1: 'Primera fase', 2: 'Cruces de diciembre', 3: 'Segunda fase', 4: 'Cruces por la final a seis', 5: 'Cuartos de final', 6: 'Semifinales', 7: 'Final', 8: 'Terminada',
};
export const stageName = (s: LigaUStage) => STAGE_NAME[s];

// ---------- Fechas ----------
const FRI = 5;

/** Viernes desde finales de septiembre y una jornada más entre semana, la del puente de diciembre */
function firstPhaseDates(season: number, n: number): string[] {
  const start = onOrAfter(`${season}-09-24`, FRI), out: string[] = [];
  for (let i = 0; out.length < n; i++) {
    if (i === 11 && n > 12) out.push(addDays(start, 7 * i - 3));
    if (out.length < n) out.push(addDays(start, 7 * i));
  }
  return out;
}
/** Viernes de enero a abril, con descanso en la última semana de febrero (ventana FIBA) */
function secondPhaseDates(season: number, n: number): string[] {
  const start = onOrAfter(`${season + 1}-01-04`, FRI), rest = onOrAfter(`${season + 1}-02-24`, FRI), out: string[] = [];
  for (let i = 0; out.length < n; i++) { const d = addDays(start, 7 * i); if (d !== rest) out.push(d); }
  return out;
}
const finalWeek = (season: number) => onOrAfter(`${season + 1}-05-10`, 4);

// ---------- Equipos ----------
export const inLigaU = (w: World, clubId: string | null | undefined): boolean => !!clubId && w.ligaU?.season === w.season && !!w.ligaU.names[clubId];
export const filialName = (w: World, clubId: string): string => w.ligaU?.names[clubId] ?? `${w.clubs[clubId]?.name ?? 'Filial'} U22`;

const hashSeed = (s: string) => Math.floor(hash01(s) * 2 ** 31);

/** Clasificación final de una edición, del campeón al último */
export function finalOrder(u: LigaU): string[] {
  const ko = (s: LigaUStage) => u.fixtures.filter(f => f.stage === s && f.result);
  const loser = (f: UFixture) => (f.result!.home > f.result!.away ? f.awayId : f.homeId);
  const out = [u.champion, u.runnerUp, ...ko(6).map(loser), ...ko(5).map(loser), ...ko(4).map(loser)].filter((x): x is string => !!x);
  for (const id of [...groupTable(u, 3, 'A'), ...groupTable(u, 3, 'B'), ...groupTable(u, 1, 'A'), ...groupTable(u, 1, 'B')].map(r => r.clubId)) if (!out.includes(id)) out.push(id);
  return out;
}

/** Clubes que tienen equipo esta temporada: los de la anterior, los que falten hasta 14 y, siempre, el del usuario */
function entrants(w: World): string[] {
  const prev = w.ligaU && w.ligaU.season < w.season ? finalOrder(w.ligaU) : null;
  let ids = (prev ?? (w.database?.real ? ligaUTeams().map(t => t.club) : [])).filter(id => w.clubs[id]);
  const care = (id: string) => (w.clubs[id].facilities?.youth ?? 2) * 12 + w.clubs[id].prestige;
  const top = leagueClubs(w, mainLeague(w)).map(c => c.id).filter(id => !ids.includes(id)).sort((a, b) => care(b) - care(a));
  while (ids.length < 14 && top.length) ids.push(top.shift()!);
  ids = ids.slice(0, 15);
  if (w.userClubId && w.clubs[w.userClubId] && !ids.includes(w.userClubId)) ids.push(w.userClubId);
  return ids;
}

function splitGroups(w: World, ids: string[]): { A: string[]; B: string[] } {
  const real = !w.ligaU && w.database?.real && w.season === 2026 ? new Map(ligaUTeams().map(t => [t.club, t.group])) : null;
  if (real) return { A: ids.filter(id => real.get(id) === 'A'), B: ids.filter(id => real.get(id) !== 'A') };
  const half = Math.ceil(ids.length / 2);
  return { A: ids.slice(0, half), B: ids.slice(half) };
}

/** Doble vuelta de un grupo (con siete equipos, uno descansa en cada jornada) */
function schedule(u: LigaU, ids: string[], group: 'A' | 'B', stage: 1 | 3, dates: string[], rng: Rng): void {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  if (arr.length % 2) arr.push('');
  const n = arr.length, rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]); }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!);
  }
  const all = [...rounds, ...rounds.map(p => p.map(([h, a]) => [a, h] as [string, string]))];
  all.forEach((pairs, i) => { for (const [h, a] of pairs) u.fixtures.push({ id: `u${u.season}-${u.fixtures.length + 1}`, stage, group, round: i + 1, date: dates[i], homeId: h, awayId: a }); });
}
const roundsOf = (a: string[], b: string[]) => 2 * Math.max(...[a, b].map(g => (g.length % 2 ? g.length : g.length - 1)));

/**
 * Prepara la Liga U de la temporada: equipos, grupos y calendario, y completa los filiales que se han quedado cortos. Con `past`, en una
 * partida ya empezada, se juegan de golpe las jornadas que ya habrían pasado.
 */
export function setupLigaU(w: World, past = false): void {
  if (w.ligaU?.season === w.season) return;
  const ids = entrants(w);
  if (ids.length < 8) { delete w.ligaU; return; }
  const real = new Map(w.database?.real ? ligaUTeams().map(t => [t.club, t.name]) : []);
  const groups = splitGroups(w, ids);
  if (groups.A.length < 4 || groups.B.length < 4) { groups.A = ids.slice(0, Math.ceil(ids.length / 2)); groups.B = ids.slice(Math.ceil(ids.length / 2)); }
  const u: LigaU = { season: w.season, stage: 1, names: Object.fromEntries(ids.map(id => [id, real.get(id) ?? `${w.clubs[id].name} U22`])), groups, fixtures: [] };
  w.ligaU = u;
  for (const p of Object.values(w.players)) { delete p.uStats; delete p.uMonth; delete p.uRecent; }
  fillFilials(w, ids);
  calendar(w, u);
  if (past) {
    for (let guard = 0; guard < 400; guard++) {
      const next = u.fixtures.filter(f => !f.result && f.date <= w.date).sort((a, b) => a.date.localeCompare(b.date))[0];
      if (!next) break;
      for (const f of u.fixtures.filter(x => !x.result && x.date === next.date)) playU(w, u, f, true);
      advance(w, u, true);
    }
  }
}

/** Calendario de la primera fase */
function calendar(w: World, u: LigaU): void {
  u.fixtures = [];
  const { A, B } = u.groups, rng = new Rng(hashSeed(`${w.seed}|ligau|${u.season}`)), dates = firstPhaseDates(u.season, roundsOf(A, B));
  schedule(u, A, 'A', 1, dates, rng);
  schedule(u, B, 'B', 1, dates, rng);
}

/** Los filiales con menos jugadores de la cuenta reciben juveniles (la primera vez, de todas las edades) */
function fillFilials(w: World, ids: string[]): void {
  const rng = makeRng(w);
  for (const id of ids) {
    const have = youthSquad(w, id).length, made: PlayerRecord[] = [];
    for (let i = have; i < FILIAL_SIZE; i++) made.push(newYouth(w, id, true, rng, have < 5 ? [16, 20] : [16, 17]));
    if (made.length && id === w.userClubId) {
      addNews(w, 'staff', 'El filial completa la plantilla', `Para jugar la ${reserveLeague(w)} suben de los equipos de formación ${list(made.map(p => `${p.name} (${p.age} años)`))}.`,
        { from: 'Director de cantera', important: false, links: [{ label: 'Ir a la cantera', to: 'cantera' }] });
    }
  }
}

/** Los clubes que tendrán filial, con la plantilla hecha: al llegar a otro país, de ahí sale quien falte en el primer equipo */
export const stockFilials = (w: World): void => fillFilials(w, entrants(w));

// ---------- Plantilla de cada partido ----------
const healthy = (p: PlayerRecord) => !(p.injury && p.injury.daysLeft > 0) && !p.callUp && !p.loan;

/** Por encima de este nivel, un joven ya no aprende nada en la Liga U */
const TOO_GOOD = 65;
/** ¿Baja a jugar con el filial este joven del primer equipo? Si nadie lo ha decidido, los que apenas cuentan arriba */
export function playsWithFilial(w: World, p: PlayerRecord): boolean {
  if (p.youth || !p.teamId || p.age > U22_MAX || p.loan) return false;
  if (p.withFilial !== undefined && p.teamId === w.userClubId) return p.withFilial;
  if (overall(p) > TOO_GOOD) return false;
  const mpg = p.recentMin?.length ? p.recentMin.reduce((a, b) => a + b, 0) / p.recentMin.length : p.stats.gp ? p.stats.min / p.stats.gp : 0;
  if (mpg >= 10) return false;
  return roster(w, p.teamId).filter(x => overall(x) > overall(p)).length >= 8;
}

/** Disponibles para el partido de un día. Si el primer equipo juega ese mismo día, los que van con él no bajan */
export function filialSquad(w: World, clubId: string, date: string): PlayerRecord[] {
  const busy = w.fixtures.some(f => f.date === date && !f.result && (f.homeId === clubId || f.awayId === clubId));
  const up = new Set(busy && youthSquad(w, clubId).some(p => p.linked) ? matchTeam(w, clubId, true).players.map(p => p.id) : []);
  return [...youthSquad(w, clubId).filter(p => healthy(p) && !(p.linked && up.has(p.id))), ...(busy ? [] : roster(w, clubId).filter(p => healthy(p) && playsWithFilial(w, p)))];
}

/** Juvenil sin ficha para que un equipo diezmado pueda jugar (no se guarda) */
function filler(clubId: string, i: number): Player {
  const position = (1 + (i % 5)) as Position, heightCm = [184, 190, 196, 201, 205][position - 1];
  return { id: `junior-${clubId}-${i}`, name: `Júnior ${i + 1}`, position, heightCm, age: 16, attrs: shapedAttributes(new Rng(hashSeed(`${clubId}|${i}`)), position, 32, 16, heightCm) };
}

const SHARE = [31, 29, 27, 25, 23, 18, 15, 12, 9, 6, 3, 2];
const ROLE_BONUS: Record<FilialRole, number> = { protagonista: 40, rotacion: 0, poco: -40 };

export function filialTeam(w: World, clubId: string, date: string): Team {
  const club = w.clubs[clubId], mine = clubId === w.userClubId;
  const value = (p: PlayerRecord) => overall(p) + (mine ? ROLE_BONUS[p.filialRole ?? 'rotacion'] : 0) - Math.max(0, 70 - p.condition) * 0.25;
  const list = filialSquad(w, clubId, date).sort((a, b) => value(b) - value(a));
  // Uno por puesto y, después, los mejores sin pasar de cuatro en el mismo
  const squad: PlayerRecord[] = [];
  for (const pos of [1, 2, 3, 4, 5]) { const p = list.find(x => x.position === pos); if (p) squad.push(p); }
  for (const p of list) if (squad.length < 12 && !squad.includes(p) && squad.filter(x => x.position === p.position).length < 4) squad.push(p);
  for (const p of list) if (squad.length < 12 && !squad.includes(p)) squad.push(p);
  squad.sort((a, b) => value(b) - value(a));
  const minutes: Record<string, number> = {};
  squad.forEach((p, i) => { minutes[p.id] = mine && p.filialRole === 'protagonista' ? Math.max(30, SHARE[i] ?? 0) : mine && p.filialRole === 'poco' ? Math.min(7, SHARE[i] ?? 0) : SHARE[i] ?? 0; });
  const total = Object.values(minutes).reduce((a, b) => a + b, 0);
  if (total) for (const id of Object.keys(minutes)) minutes[id] = Math.min(36, (minutes[id] * 200) / total);
  const players: Player[] = squad.map(p => ({ ...p, posFit: positionFitAll(p) }));
  for (let i = 0; players.length < MIN_TEAM; i++) { const f = filler(clubId, i); players.push(f); minutes[f.id] = 6; }
  // Quinteto: los que más van a jugar, cada uno en el puesto en que está más cómodo
  const starters: string[] = [];
  // Quien aprende otro puesto juega en él siempre que va a tener minutos
  const learning = new Map(squad.filter(p => p.convert && !p.convert.done && minutes[p.id] >= 8).map(p => [p.convert!.to, p.id]));
  for (const pos of [1, 2, 3, 4, 5] as Position[]) {
    const learner = learning.get(pos);
    if (learner) { starters.push(learner); continue; }
    const free = players.filter(p => !starters.includes(p.id) && ![...learning.values()].includes(p.id));
    starters.push(free.sort((a, b) => ((b.posFit?.[pos] ?? (b.position === pos ? 100 : 40)) * 0.35 + minutes[b.id]) - ((a.posFit?.[pos] ?? (a.position === pos ? 100 : 40)) * 0.35 + minutes[a.id]))[0].id);
  }
  return {
    id: clubId, name: filialName(w, clubId), short: club.short, players, starters,
    // El filial del usuario juega con el sistema del primer equipo: quien sube llega sabiéndolo
    tactic: mine ? { ...engineTactic(activeSystem(club)), goTo: undefined } : defaultTactic(),
    mods: {
      familiarity: 0.42 + staffQuality(w, clubId, 'youth') * 0.008, lockerRoom: 0.55, minutes,
      energy: Object.fromEntries(squad.map(p => [p.id, 0.6 + 0.4 * (p.condition / 100)])),
      ...(mine ? { injury: Object.fromEntries(squad.map(p => [p.id, injuryRisk(w, p, 40) * 0.8])) } : {}),
    },
  };
}

// ---------- Partidos ----------
function addStats(s: SeasonStats, l: PlayerLine): void {
  s.gp++; s.min += l.seconds / 60; s.pts += l.pts; s.reb += l.oreb + l.dreb; s.ast += l.ast; s.stl += l.stl; s.blk += l.blk; s.tov += l.tov;
  s.fg2m += l.fg2m; s.fg2a += l.fg2a; s.fg3m += l.fg3m; s.fg3a += l.fg3a; s.ftm += l.ftm; s.fta += l.fta; s.pir += pir(l);
}

function playU(w: World, u: LigaU, f: UFixture, quiet = false): void {
  const home = filialTeam(w, f.homeId, f.date), away = filialTeam(w, f.awayId, f.date);
  const mine = f.homeId === w.userClubId || f.awayId === w.userClubId;
  const game = simulateGame(home, away, hashSeed(`${w.seed}|${f.id}`), { events: mine && !quiet, homeEdge: f.neutral ? 0 : HOME_EDGE, style: U_STYLE });
  f.result = { home: game.home.pts, away: game.away.pts, ...(game.periods > 4 ? { ot: true } : {}) };
  for (const [line, team] of [[game.home, home], [game.away, away]] as const) {
    const played = new Map(line.players.map(l => [l.playerId, l]));
    for (const { id } of team.players) {
      const p = w.players[id], l = played.get(id), min = (l?.seconds ?? 0) / 60;
      if (!p) continue;
      // Lo que juega cada mes, para su evolución: minutos y partidos en los que podía haber jugado
      if (!quiet) { const m = (p.uMonth ??= [0, 0]); m[0] += min; m[1]++; }
      if (!l || l.seconds === 0) continue;
      addStats((p.uStats ??= emptyStats()), l);
      p.uRecent = [...(p.uRecent ?? []), pir(l)].slice(-5);
      if (quiet || team.id !== w.userClubId) continue;
      if (p.convert) conversionMatch(w, p, l);
      p.condition = Math.max(20, p.condition - min * 0.6 * (1.35 - p.attrs.stamina / 100));
      p.fatigue = Math.min(100, (p.fatigue ?? 0) + min * 0.5 * (1.4 - p.attrs.stamina / 100));
      if (!p.youth) fitnessMatch(p, min);
      if (!p.youth) p.morale = Math.min(100, p.morale + Math.min(0.8, min / 40));
    }
  }
  if (!mine || quiet) return;
  famAfterGame(w, w.userClubId!, (f.homeId === w.userClubId ? game.home : game.away).players);
  injuriesAfterGame(w, game, f.homeId, f.awayId);
  knowledgeFromGame(w, game, f.homeId, f.awayId);
  store(w, f, game);
  report(w, u, f, game);
}

/** Se guarda el acta de los partidos del filial del usuario y el jugada a jugada de los tres últimos */
function store(w: World, f: UFixture, game: GameResult): void {
  const { events, ...rest } = game;
  const { pairSeconds: _h, fives: _hf, ...home } = rest.home, { pairSeconds: _a, fives: _af, ...away } = rest.away;
  const report = matchReport(game, f.homeId === w.userClubId ? 0 : 1);
  const id = `g${f.id}`;
  f.gameId = id;
  w.games[id] = { id, date: f.date, homeId: f.homeId, awayId: f.awayId, box: { ...rest, home, away }, events, filial: true, ...(report ? { report } : {}) };
  for (const g of Object.values(w.games).filter(x => x.filial && x.events).sort((a, b) => b.date.localeCompare(a.date)).slice(3)) delete g.events;
}

export const list = (names: string[]): string => (names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`);
const ord = (n: number) => `${n}.º`;

/** Crónica del director de cantera */
function report(w: World, u: LigaU, f: UFixture, game: GameResult): void {
  const user = w.userClubId!, home = f.homeId === user, us = home ? game.home : game.away, them = home ? game.away : game.home;
  const rival = filialName(w, home ? f.awayId : f.homeId), won = us.pts > them.pts;
  const best = [...us.players].filter(l => w.players[l.playerId]).sort((a, b) => pir(b) - pir(a)).slice(0, 3);
  const say = (l: PlayerLine) => `${l.name}, ${list([`${l.pts} ${l.pts === 1 ? 'punto' : 'puntos'}`, ...(l.oreb + l.dreb >= 6 ? [`${l.oreb + l.dreb} rebotes`] : []), ...(l.ast >= 4 ? [`${l.ast} asistencias`] : [])])} en ${Math.round(l.seconds / 60)} minutos`;
  const down = us.players.filter(l => { const p = w.players[l.playerId]; return p && !p.youth && l.seconds > 0; }).map(l => l.name);
  let where = '';
  if (f.group) { const t = groupTable(u, f.stage as 1 | 3, f.group), i = t.findIndex(r => r.clubId === user); if (i >= 0) where = ` Va ${ord(i + 1)} del grupo ${f.group} (${t[i].w}-${t[i].l}).`; }
  addNews(w, 'staff', `Filial: ${won ? 'victoria' : 'derrota'} ${home ? 'ante' : 'en la pista de'} ${rival} (${us.pts}-${them.pts})`,
    `${best.map(say).join('. ')}.${where}${down.length ? ` Del primer equipo ${down.length === 1 ? 'jugó' : 'jugaron'} ${list(down)}.` : ''}`,
    { from: 'Director de cantera', important: false, links: [{ label: 'Ver el partido', to: `partido/g${f.id}` }, ...best.slice(0, 2).map(l => ({ label: `Ver la ficha de ${l.name}`, to: `jugador/${l.playerId}` })), { label: 'Ir al filial', to: 'cantera?tab=liga' }] });
}

/** Partidos de la Liga U de un día y lo que decidan. Se llama una vez por día de juego */
export function filialDay(w: World, date: string): void {
  const u = w.ligaU;
  if (!u || u.season !== w.season || u.stage === 8) return;
  const today = u.fixtures.filter(f => f.date === date && !f.result);
  for (const f of today) playU(w, u, f);
  if (today.length) advance(w, u);
}

// ---------- Clasificación y fases ----------
export interface URow { clubId: string; gp: number; w: number; l: number; pf: number; pa: number; diff: number; last5: string }
export function groupTable(u: LigaU, stage: 1 | 3, group: 'A' | 'B'): URow[] {
  const ids = stage === 1 ? u.first?.[group] ?? (u.stage <= 2 ? u.groups[group] : []) : u.stage >= 3 ? u.groups[group] : [];
  const rows = new Map(ids.map(id => [id, { clubId: id, gp: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0, last5: '' }]));
  for (const f of u.fixtures.filter(x => x.stage === stage && x.group === group && x.result).sort((a, b) => a.date.localeCompare(b.date))) {
    for (const [id, us, them] of [[f.homeId, f.result!.home, f.result!.away], [f.awayId, f.result!.away, f.result!.home]] as const) {
      const r = rows.get(id);
      if (!r) continue;
      r.gp++; r.pf += us; r.pa += them; r.diff = r.pf - r.pa;
      if (us > them) r.w++; else r.l++;
      r.last5 = (r.last5 + (us > them ? 'V' : 'D')).slice(-5);
    }
  }
  return [...rows.values()].sort((a, b) => b.w - a.w || b.diff - a.diff || b.pf - a.pf || a.clubId.localeCompare(b.clubId));
}

const winner = (f: UFixture) => (f.result!.home > f.result!.away ? f.homeId : f.awayId);
const loser = (f: UFixture) => (f.result!.home > f.result!.away ? f.awayId : f.homeId);

function knockout(u: LigaU, stage: LigaUStage, date: string, pairs: [string, string][], neutral = false): void {
  pairs.forEach(([h, a], i) => u.fixtures.push({ id: `u${u.season}-${u.fixtures.length + 1}`, stage, round: i + 1, date, homeId: h, awayId: a, ...(neutral ? { neutral: true } : {}) }));
}

/** Cuando se completa una fase, prepara la siguiente */
function advance(w: World, u: LigaU, quiet = false): void {
  if (u.fixtures.some(f => f.stage === u.stage && !f.result)) return;
  const user = w.userClubId, mine = !!user && !!u.names[user] && !quiet;
  const done = u.fixtures.filter(f => f.stage === u.stage), order = (s: 1 | 3, g: 'A' | 'B') => groupTable(u, s, g).map(r => r.clubId);
  const say = (title: string, body: string, important = false) => addNews(w, 'staff', title, body, { from: 'Director de cantera', important, links: [{ label: `Ver la ${reserveLeague(w)}`, to: 'cantera?tab=liga' }] });
  const last = done.reduce((d, f) => (f.date > d ? f.date : d), '');
  const inIt = (pairs: [string, string][]) => pairs.find(p => p.includes(user!));
  if (u.stage === 1) {
    const A = order(1, 'A'), B = order(1, 'B'), n = A.length;
    u.first = { A, B };
    u.stage = 2;
    const pairs: [string, string][] = [[A[n - 3], B[2]], [A[n - 2], B[1]]], date = addDays(last, 5);
    knockout(u, 2, date, pairs);
    if (mine) {
      const g = A.includes(user!) ? 'A' : 'B', place = (g === 'A' ? A : B).indexOf(user!) + 1, duel = inIt(pairs);
      say(`El filial acaba ${ord(place)} del grupo ${g}`, duel ? `Se juega una plaza en el grupo A contra ${filialName(w, duel.find(x => x !== user)!)}, a un partido, el ${day(date)}.`
        : (g === 'A' && place < n) || (g === 'B' && place === 1) ? `Jugará la segunda fase en el grupo A, con los mejores filiales de ${countryOfGame(w).name}.` : 'Jugará la segunda fase en el grupo B. Los dos primeros podrán llegar a la final a seis.');
    }
  } else if (u.stage === 2) {
    const { A, B } = u.first!, n = A.length;
    const ga = [...A.slice(0, n - 3), B[0], ...done.map(winner)], gb = [A[n - 1], ...done.map(loser), ...B.slice(3)];
    u.groups = { A: ga, B: gb };
    u.stage = 3;
    const rng = new Rng(hashSeed(`${w.seed}|ligau2|${u.season}`)), dates = secondPhaseDates(u.season, roundsOf(ga, gb));
    schedule(u, ga, 'A', 3, dates, rng);
    schedule(u, gb, 'B', 3, dates, rng);
    if (mine && done.some(f => f.homeId === user || f.awayId === user)) say(`El filial jugará la segunda fase en el grupo ${ga.includes(user!) ? 'A' : 'B'}`, `Empieza el ${day(dates[0])}, a doble vuelta y desde cero.`);
  } else if (u.stage === 3) {
    const A = order(3, 'A'), B = order(3, 'B'), pairs: [string, string][] = [[A[4], B[1]], [B[0], A[5]]], date = addDays(last, 7);
    u.second = { A, B };
    u.stage = 4;
    knockout(u, 4, date, pairs);
    if (mine) {
      const top = A.indexOf(user!), duel = inIt(pairs), g = A.includes(user!) ? 'A' : 'B', place = (g === 'A' ? A : B).indexOf(user!) + 1;
      if (top >= 0 && top < 4) say(`El filial jugará la final a seis de la ${reserveLeague(w)}`, `Acaba ${ord(place)} del grupo A y está entre los seis mejores filiales de ${countryOfGame(w).name}. Se juega a mediados de mayo.`, true);
      else if (duel) say('El filial, a un partido de la final a seis', `Acaba ${ord(place)} del grupo ${g} y se juega el pase contra ${filialName(w, duel.find(x => x !== user)!)} el ${day(date)}.`);
      else say(`El filial termina la ${reserveLeague(w)}: ${ord(place)} del grupo ${g}`, 'Los partidos han acabado para los nuestros. Hasta el verano seguirán entrenando.');
    }
  } else if (u.stage === 4) {
    const A = u.second!.A.slice(0, 4), win = done.map(winner), date = finalWeek(u.season);
    u.stage = 5;
    knockout(u, 5, date, [[A[2], win[1]], [A[3], win[0]]], true);
    if (mine && win.includes(user!)) say(`El filial jugará la final a seis de la ${reserveLeague(w)}`, `Gana el cruce y está entre los seis mejores filiales de ${countryOfGame(w).name}. Empieza el ${day(date)}.`, true);
  } else if (u.stage === 5) {
    const A = u.second!.A, date = addDays(finalWeek(u.season), 2);
    u.stage = 6;
    knockout(u, 6, date, [[A[0], winner(done[1])], [A[1], winner(done[0])]], true);
  } else if (u.stage === 6) {
    u.stage = 7;
    knockout(u, 7, addDays(finalWeek(u.season), 3), [[winner(done[0]), winner(done[1])]], true);
    if (mine && done.some(f => winner(f) === user)) say(`¡El filial jugará la final de la ${reserveLeague(w)}!`, `Contra ${filialName(w, done.map(winner).find(x => x !== user)!)}, mañana.`, true);
  } else if (u.stage === 7) {
    u.stage = 8;
    u.champion = winner(done[0]); u.runnerUp = loser(done[0]);
    const all = finalOrder(u), place = user ? all.indexOf(user) + 1 : 0;
    const rec = u.fixtures.filter(f => f.result && (f.homeId === user || f.awayId === user));
    (w.ligaUPast ??= []).unshift({
      season: u.season, champion: { id: u.champion, name: u.names[u.champion] }, runnerUp: { id: u.runnerUp, name: u.names[u.runnerUp] },
      ...(place > 0 ? { user: { clubId: user!, name: u.names[user!], place, won: rec.filter(f => winner(f) === user).length, lost: rec.filter(f => winner(f) !== user).length } } : {}),
      ...(w.country ? { country: w.country } : {}),
    });
    w.ligaUPast.length = Math.min(w.ligaUPast.length, 20);
    if (mine && u.champion === user) {
      const c = w.clubs[user!];
      c.boardConfidence = Math.min(100, c.boardConfidence + 4);
      c.fanMood = Math.min(1, (c.fanMood ?? 0.5) + 0.03);
      for (const p of youthSquad(w, user!)) p.morale = Math.min(100, p.morale + 8);
      say(`¡El filial, campeón de la ${reserveLeague(w)}!`, `${filialName(w, user!)} gana la final y la cantera sale en todas las portadas. La junta está encantada con el trabajo de la casa.`, true);
    } else if (mine) say(`${u.names[u.champion]}, campeón de la ${reserveLeague(w)}`, `Gana la final a ${u.names[u.runnerUp]} (${done[0].result!.home}-${done[0].result!.away}). ${filialName(w, user!)} acaba ${ord(place)}.`);
  }
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const day = (d: string) => `${Number(d.slice(8, 10))} de ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

// ---------- Lo que decide el entrenador ----------
function own(w: World, id: string): PlayerRecord {
  const p = w.players[id];
  if (!p || p.teamId !== w.userClubId) throw new Error('Ese jugador no es de tu club.');
  return p;
}
export const linkedPlayers = (w: World, clubId: string): PlayerRecord[] => youthSquad(w, clubId).filter(p => p.linked);

/** Vincular a un jugador del filial: se le puede convocar con el primer equipo y sigue jugando la Liga U */
export function linkPlayer(w: World, id: string, on: boolean): string {
  const p = own(w, id), club = w.clubs[p.teamId!];
  if (!p.youth) throw new Error(`${p.name} ya es del primer equipo.`);
  if (!on) {
    delete p.linked;
    if (club.squad) club.squad = club.squad.filter(x => x !== id);
    club.starters = club.starters.filter(x => x !== id);
    return `${p.name} vuelve a jugar solo con el filial.`;
  }
  if (p.age > U22_MAX) throw new Error(`${p.name} ya no tiene edad de filial: súbelo al primer equipo.`);
  if (linkedPlayers(w, p.teamId!).length >= LINKED_MAX) throw new Error(`Puede haber ${LINKED_MAX} vinculados a la vez. Quita antes a otro.`);
  if (!p.linked) p.morale = Math.min(100, p.morale + 8);
  p.linked = true;
  return `${p.name} entrena desde hoy con el primer equipo: ya puedes convocarle, y sigue jugando con el filial.`;
}

export function setFilialRole(w: World, id: string, role: FilialRole): string {
  const p = own(w, id);
  if (!(role in ROLE_BONUS)) throw new Error('Papel no válido.');
  if (role === 'protagonista') {
    const n = [...youthSquad(w, p.teamId!), ...roster(w, p.teamId!)].filter(x => x !== p && x.filialRole === 'protagonista').length;
    if (n >= 4) throw new Error('Con más de cuatro protagonistas no hay minutos para todos. Quita antes a otro.');
  }
  if (role === 'rotacion') delete p.filialRole; else p.filialRole = role;
  return role === 'protagonista' ? `El filial jugará para ${p.name}: unos 30 minutos por partido.` : role === 'poco' ? `${p.name} jugará pocos minutos en el filial.` : `${p.name} tendrá los minutos que se gane.`;
}

/** Que un joven del primer equipo baje (o no) a jugar con el filial */
export function setWithFilial(w: World, id: string, on: boolean): string {
  const p = own(w, id);
  if (p.youth) throw new Error(`${p.name} ya es del filial.`);
  if (p.age > U22_MAX) throw new Error(`Con el filial solo pueden jugar los de ${U22_MAX} años o menos.`);
  p.withFilial = on;
  return on ? `${p.name} jugará también con el filial cuando no coincida con el primer equipo.` : `${p.name} solo jugará con el primer equipo.`;
}

/** Parte de los minutos que cuenta para su evolución: entre 0,25 (no juega) y 0,85 (es el protagonista). La media de un equipo es 0,55 */
export function filialShare(p: PlayerRecord): number | null {
  const [min, games] = p.uMonth ?? [0, 0];
  return games ? Math.min(0.85, 0.25 + 0.018 * (min / games)) : null;
}

/** Los lunes, el director de cantera propone al que lo está haciendo muy bien */
export function filialWeekly(w: World): void {
  const user = w.userClubId;
  if (!user || !inLigaU(w, user) || weekday(w.date) !== 1) return;
  const first = roster(w, user).map(p => overall(p)).sort((a, b) => b - a), bar = first[Math.min(11, first.length - 1)] ?? 60;
  const recent = (d?: string) => !!d && Date.parse(w.date) - Date.parse(d) < 60 * 864e5;
  const hot = youthSquad(w, user).filter(p => !p.linked && healthy(p) && p.age >= 17 && !recent(p.lastNotice) && (p.uStats?.gp ?? 0) >= 4 && (p.uRecent?.length ?? 0) >= 4)
    .map(p => ({ p, form: p.uRecent!.slice(-4).reduce((a, b) => a + b, 0) / 4 }))
    .filter(x => x.form >= 14 && overall(x.p) >= bar - 14).sort((a, b) => b.form + overall(b.p) * 0.5 - a.form - overall(a.p) * 0.5)[0];
  if (!hot) return;
  const { p, form } = hot, s = p.uStats!;
  p.lastNotice = w.date;
  const room = linkedPlayers(w, user).length < LINKED_MAX, seat = roster(w, user).length < defOf(w.clubs[user]).rosterMax;
  const decision: Decision = {
    type: 'filial', payload: { playerId: p.id }, expires: addDays(w.date, 10),
    options: [
      ...(room ? [{ key: 'link', label: 'Que entrene con el primer equipo', hint: 'Podrás convocarle y seguirá jugando con el filial.' }] : []),
      ...(seat ? [{ key: 'promote', label: 'Subirlo al primer equipo', hint: 'Ocupa una ficha y firma como profesional.' }] : []),
      { key: 'stay', label: 'Que siga creciendo en el filial', hint: 'Allí juega; arriba quizá no.' },
    ],
  };
  addNews(w, 'staff', `${p.name} pide paso`,
    `Tiene ${p.age} años y promedia ${dec(s.pts / s.gp)} puntos, ${dec(s.reb / s.gp)} rebotes y ${dec(s.ast / s.gp)} ${dec(s.ast / s.gp) === '1' ? 'asistencia' : 'asistencias'} en la ${reserveLeague(w)}, con ${dec(form)} de valoración en los cuatro últimos partidos. Creo que está para probar con los mayores.`,
    { from: 'Director de cantera', important: true, decision, links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}` }] });
}

/** Primeros minutos de un canterano con el primer equipo */
export function debuts(w: World, lines: { playerId: string; seconds: number; pts: number }[], gameId: string): void {
  for (const l of lines) {
    const p = w.players[l.playerId];
    if (!p || p.debut || l.seconds < 1 || p.teamId !== w.userClubId || !(p.youth || p.academy === p.teamId)) continue;
    p.debut = w.date;
    p.morale = Math.min(100, p.morale + 6);
    addNews(w, 'staff', `Debuta ${p.name}`, `A los ${p.age} años juega sus primeros minutos con el primer equipo: ${Math.max(1, Math.round(l.seconds / 60))} en pista y ${l.pts} ${l.pts === 1 ? 'punto' : 'puntos'}.`,
      { from: 'Director de cantera', important: false, links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}` }, { label: 'Ver el partido', to: `partido/${gameId}` }] });
  }
}

/** Fin de temporada: quién cumple la edad y no puede seguir en el filial */
export function agingOut(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  const out = youthSquad(w, user).filter(p => p.age >= U22_MAX);
  if (!out.length) return;
  addNews(w, 'staff', out.length === 1 ? `${out[0].name} acaba su etapa en el filial` : `${out.length} jugadores acaban su etapa en el filial`,
    `${list(out.map(p => p.name))} ${out.length === 1 ? 'cumple' : 'cumplen'} la edad y no ${out.length === 1 ? 'podrá' : 'podrán'} jugar la próxima ${reserveLeague(w)}. Si no ${out.length === 1 ? 'lo subes' : 'los subes'} al primer equipo antes de empezar la nueva temporada, ${out.length === 1 ? 'quedará libre' : 'quedarán libres'}.`,
    { from: 'Director de cantera', important: true, links: [{ label: 'Ir a la cantera', to: 'cantera' }, ...out.slice(0, 4).map(p => ({ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}` }))] });
}

/** Fin de temporada: las estadísticas pasan al historial y los papeles se olvidan */
export function archiveFilial(w: World): void {
  for (const p of Object.values(w.players)) {
    delete p.linked; delete p.withFilial; delete p.filialRole;
    if (p.uStats?.gp) (p.uHistory ??= []).push({ season: w.season, team: p.teamId && w.ligaU ? w.ligaU.names[p.teamId] ?? '' : '', gp: p.uStats.gp, min: r1(p.uStats.min / p.uStats.gp), pts: r1(p.uStats.pts / p.uStats.gp), reb: r1(p.uStats.reb / p.uStats.gp), ast: r1(p.uStats.ast / p.uStats.gp), pir: r1(p.uStats.pir / p.uStats.gp) });
  }
}
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Partidas de antes de la 0.31. Si es la primera temporada de la base real, los filiales reciben a sus jugadores de verdad (los inventados
 * de los demás clubes les dejan sitio) y la Liga U entra en marcha con las jornadas que ya habrían pasado.
 */
export function installFilials(w: World): void {
  const user = w.userClubId;
  if (w.database?.real && w.season === 2026) {
    for (const t of ligaUTeams()) if (w.clubs[t.club] && t.club !== user) for (const p of youthSquad(w, t.club)) if (p.id.startsWith('p')) delete w.players[p.id];
    rosterChanged();
    const names = new Set(Object.values(w.players).map(p => nameKey(p.name))), rng = makeRng(w);
    for (const d of ligaUPlayers()) {
      if (!w.clubs[d.clubId!] || w.players[d.id] || names.has(nameKey(d.name)) || youthSquad(w, d.clubId!).length >= YOUTH_MAX) continue;
      const p = playerFromDb(rng, d);
      p.ovrSeasonStart = overall(p); p.attrsSeasonStart = { ...p.attrs };
      w.players[p.id] = p; rosterChanged();
      (w.knowledge ??= {})[p.id] ??= 15;
    }
  }
  if (!user || (w.phase !== 'preseason' && w.phase !== 'regular' && w.phase !== 'playoffs')) return;
  setupLigaU(w, true);
  if (!inLigaU(w, user)) return;
  const t = (['A', 'B'] as const).map(g => ({ g, rows: groupTable(w.ligaU!, w.ligaU!.stage >= 3 ? 3 : 1, g) })).find(x => x.rows.some(r => r.clubId === user)), i = t?.rows.findIndex(r => r.clubId === user) ?? -1;
  addNews(w, 'staff', `El filial compite en la ${reserveLeague(w)}`,
    `${filialName(w, user)} juega desde ahora partidos de verdad, contra los filiales de los demás clubes. ${t && t.rows[i].gp ? `Va ${ord(i + 1)} del grupo ${t.g} (${t.rows[i].w}-${t.rows[i].l}). ` : ''}` +
    'Los minutos que jueguen los harán crecer. Puedes decidir quién es protagonista, hacer que entrenen con el primer equipo para convocarlos sin sacarlos del filial, y bajar a los jóvenes de arriba a coger ritmo.',
    { from: 'Director de cantera', important: true, links: [{ label: 'Ver el filial', to: 'cantera' }, { label: `Ver la ${reserveLeague(w)}`, to: 'cantera?tab=liga' }] });
}

/** El club del usuario entra en la Liga U si no estaba y aún no se ha jugado; si ya ha empezado, le toca la temporada siguiente */
export function joinLigaU(w: World): void {
  const u = w.ligaU, user = w.userClubId;
  if (!u || u.season !== w.season) { setupLigaU(w, w.phase !== 'preseason'); return; }
  if (!user || u.names[user] || u.fixtures.some(f => f.result)) return;
  const real = w.database?.real ? ligaUTeams().find(t => t.club === user)?.name : undefined;
  u.names[user] = real ?? `${w.clubs[user].name} U22`;
  u.groups[u.groups.A.length < u.groups.B.length ? 'A' : 'B'].push(user);
  fillFilials(w, [user]);
  calendar(w, u);
}
