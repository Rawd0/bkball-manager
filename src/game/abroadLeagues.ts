// Las ligas de los demás países, partido a partido: el mismo motor y las mismas plantillas que se encuentran en Europa y en el mercado.
// De cada partido solo se guardan el marcador y lo que suma cada jugador (lines.ts); el calendario sale del orden de los clubes.
import { Rng } from '../engine/rng.js';
import { simulateGame } from '../engine/engine.js';
import type { GameResult, PlayerLine } from '../engine/types.js';
import { roundRobin } from './competitions.js';
import { addDays } from './dates.js';
import { LEAGUES, type LeagueId } from './leagues.js';
import { addLines } from './lines.js';
import type { AbroadLeague, AbroadSeries, Fixture, World } from './model.js';
import { foreignLeague, foreignLevel, otherCountries } from './otherLeagues.js';
import { abroadRoster, withRosters } from './rosters.js';
import { foreignTeam, saturdays } from './season.js';

/** Con menos clubes no hay liga (partidas con pocas plantillas de fuera) */
const MIN_CLUBS = 8;
/** De vez en cuando alguien se pierde un partido y juega el del fondo del banquillo */
const REST = 0.05;

/** Su propio azar: lo que pase en estas ligas no cambia el resto de la partida */
const dice = (w: World, league: LeagueId, n: number) => new Rng((w.seed * 7919 + w.season * 15485863 + Object.keys(LEAGUES).indexOf(league) * 32452843 + n * 104729 + 17) >>> 0);

function shuffled(rng: Rng, l: string[]): string[] {
  const out = [...l];
  for (let i = out.length - 1; i > 0; i--) { const j = rng.int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Las ligas de fuera de esta temporada; si aún no están hechas, se sortea el calendario */
function thisSeason(w: World): Partial<Record<LeagueId, AbroadLeague>> {
  if (w.abroadLeagues?.season !== w.season) {
    const leagues: Partial<Record<LeagueId, AbroadLeague>> = {};
    for (const c of otherCountries(w)) {
      const ids = foreignLeague(w, c.league).filter(x => !x.bare).map(x => x.id).sort();
      if (ids.length >= MIN_CLUBS) leagues[c.league] = { ids: shuffled(dice(w, c.league, 0), ids), scores: [] };
    }
    w.abroadLeagues = { season: w.season, leagues };
  }
  return w.abroadLeagues.leagues;
}
/** Una liga de fuera de esta temporada, si se está jugando */
export const abroadLeague = (w: World, id: string): AbroadLeague | null => (w.abroadLeagues?.season === w.season ? w.abroadLeagues.leagues[id as LeagueId] ?? null : null);
export const abroadLeagueIds = (w: World): LeagueId[] => (w.abroadLeagues?.season === w.season ? Object.keys(w.abroadLeagues.leagues) as LeagueId[] : []);

/** Un partido: marcador y estadísticas. Si a alguno no le llega la plantilla, solo el marcador, por nivel */
function play(w: World, league: LeagueId, h: string, a: string, rng: Rng, phase: Fixture['phase'], date: string): [number, number] {
  const [home, away] = [h, a].map(id => foreignTeam(w, id, new Set(abroadRoster(w, id).filter(() => rng.chance(REST)).map(p => p.id))));
  const seed = Math.floor(rng.next() * 2 ** 31);
  if (home.players.length < 8 || away.players.length < 8) {
    const margin = Math.round((foreignLevel(w, w.foreign.clubs[h]) - foreignLevel(w, w.foreign.clubs[a])) * 1.6 + 3 + rng.normal(0, 11.5)) || 1, low = Math.round(rng.normal(81, 6) - Math.abs(margin) / 2);
    return margin > 0 ? [low + margin, low] : [low, low - margin];
  }
  const g = simulateGame(home, away, seed, { events: false, homeEdge: 1.05, style: LEAGUES[league].style });
  addLines(w, { id: '', comp: 'liga', league, round: 0, date, homeId: h, awayId: a, phase }, g);
  return [g.home.pts, g.away.pts];
}

export interface AbroadRow { clubId: string; gp: number; w: number; l: number; pf: number; pa: number; diff: number; last5: string }
/** Clasificación de la liga regular, con el mismo desempate que la de aquí */
export function abroadTable(l: AbroadLeague): AbroadRow[] {
  const rows = new Map(l.ids.map(id => [id, { clubId: id, gp: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0, last5: '' }]));
  const rounds = roundRobin(l.ids);
  l.scores.forEach((s, r) => rounds[r]?.forEach(([h, a], i) => {
    const x = s[2 * i], y = s[2 * i + 1];
    for (const [id, us, them] of [[h, x, y], [a, y, x]] as const) {
      const t = rows.get(id)!;
      t.gp++; t.pf += us; t.pa += them; t.diff = t.pf - t.pa;
      if (us > them) t.w++; else t.l++;
      t.last5 = (t.last5 + (us > them ? 'V' : 'D')).slice(-5);
    }
  }));
  return [...rows.values()].sort((a, b) => b.w - a.w || b.diff - a.diff || b.pf - a.pf || a.clubId.localeCompare(b.clubId));
}

const series = (stage: AbroadSeries['stage'], order: string[], a: string, b: string, bestOf: number): AbroadSeries => {
  const [high, low] = order.indexOf(a) < order.indexOf(b) ? [a, b] : [b, a];
  return { stage, high, low, bestOf, games: [] };
};
export const winsOf = (s: AbroadSeries): [number, number] => [s.games.filter(g => g[0] > g[1]).length, s.games.filter(g => g[0] < g[1]).length];
const loser = (s: AbroadSeries) => (s.winner === s.high ? s.low : s.high);

/** Un día de playoffs: cada eliminatoria abierta juega un partido y, si se cierra la ronda, salen los cruces de la siguiente */
function playoffDay(w: World, league: LeagueId, l: AbroadLeague): void {
  const fmt = LEAGUES[league].format, order = abroadTable(l).map(r => r.clubId), day = l.next!;
  if (!l.po) {
    l.po = fmt.playIn ? [series('PI', order, order[6], order[7], 1), ...(order[9] ? [series('PI', order, order[8], order[9], 1)] : [])]
      : fmt.pairs.map(([a, b]) => series('QF', order, order[a - 1], order[b - 1], fmt.best.QF));
  }
  const po = l.po;
  for (const s of po.filter(x => !x.winner)) {
    const n = s.games.length + 1, atHigh = s.bestOf === 1 || (s.bestOf === 3 ? n !== 2 : [1, 2, 5].includes(n));
    const rng = dice(w, league, 1000 + po.indexOf(s) * 10 + n);
    const [x, y] = atHigh ? play(w, league, s.high, s.low, rng, 'playoff', day) : play(w, league, s.low, s.high, rng, 'playoff', day);
    s.games.push(atHigh ? [x, y] : [y, x]);
    const [wh, wl] = winsOf(s), need = Math.ceil(s.bestOf / 2);
    if (wh >= need) s.winner = s.high; else if (wl >= need) s.winner = s.low;
  }
  l.next = addDays(day, 2);
  if (po.some(s => !s.winner)) return;
  const of = (stage: AbroadSeries['stage']) => po.filter(s => s.stage === stage), pi = of('PI'), qf = of('QF'), sf = of('SF'), fin = of('F');
  if (fin.length) { l.champion = fin[0].winner; delete l.next; }
  else if (sf.length) po.push(series('F', order, sf[0].winner!, sf[1].winner!, fmt.best.F));
  else if (qf.length) po.push(series('SF', order, qf[0].winner!, qf[1].winner!, fmt.best.SF), series('SF', order, qf[2].winner!, qf[3].winner!, fmt.best.SF));
  else if (pi.length === 2) po.push(series('PI', order, loser(pi[0]), pi[1].winner!, 1));
  else {
    const seeds = [...order.slice(0, 6), pi[0].winner!, pi.length === 3 ? pi[2].winner! : loser(pi[0])];
    po.push(...fmt.pairs.map(([a, b]) => series('QF', order, seeds[a - 1], seeds[b - 1], fmt.best.QF)));
  }
}

/** Juega todo lo que toca hasta un día, incluido (sin día, hasta que haya campeón) */
export function playAbroadLeagues(w: World, until = '9999'): void {
  withRosters(w, () => {
    for (const [id, l] of Object.entries(thisSeason(w)) as [LeagueId, AbroadLeague][]) {
      if (l.champion) continue;
      if (!l.next) {
        const rounds = roundRobin(l.ids), dates = saturdays(w.season, rounds.length, id);
        while (l.scores.length < rounds.length && dates[l.scores.length] <= until) {
          const r = l.scores.length, rng = dice(w, id, r + 1);
          l.scores.push(rounds[r].flatMap(([h, a]) => play(w, id, h, a, rng, 'regular', dates[r])));
        }
        if (l.scores.length === rounds.length) l.next = addDays(dates.at(-1)!, 4);
      }
      while (l.next && l.next <= until) playoffDay(w, id, l);
    }
  });
}

/** Jornadas de la liga regular */
export const abroadRounds = (l: AbroadLeague): number => roundRobin(l.ids).length;

// ---------- Partidas de antes de la 0.36: los partidos de Europa que no guardaron estadísticas ----------

/** Ajusta lo que ha metido cada uno para que un equipo sume justo esos puntos */
function fitScore(rng: Rng, team: { pts: number; players: PlayerLine[] }, target: number): void {
  const on = team.players.filter(l => l.seconds > 0), pick = (ok: (l: PlayerLine) => boolean) => { const l = on.filter(ok); return l.length ? rng.pick(l) : null; };
  for (let i = 0; team.pts !== target && i < 400; i++) {
    const d = target - team.pts;
    let l: PlayerLine | null, v = 0;
    if (d >= 3 && rng.chance(0.35) && (l = pick(x => x.fg3a > x.fg3m))) { l.fg3m++; v = 3; }
    else if (d >= 2 && (l = pick(x => x.fg2a > x.fg2m))) { l.fg2m++; v = 2; }
    else if (d >= 1 && (l = pick(x => x.fta > x.ftm))) { l.ftm++; v = 1; }
    else if (d >= 1 && (l = pick(x => x.fg2m > 0))) { l.fg2m--; l.fg2a--; l.fg3m++; l.fg3a++; v = 1; }
    else if (d <= -3 && rng.chance(0.35) && (l = pick(x => x.fg3m > 0))) { l.fg3m--; v = -3; }
    else if (d <= -2 && (l = pick(x => x.fg2m > 0))) { l.fg2m--; v = -2; }
    else if (d <= -1 && (l = pick(x => x.ftm > 0))) { l.ftm--; v = -1; }
    else if (d <= -1 && (l = pick(x => x.fg3m > 0))) { l.fg3m--; l.fg3a--; l.fg2m++; l.fg2a++; v = -1; }
    else return;
    l.pts += v; team.pts += v;
  }
}

/** Reconstruye las estadísticas de esos partidos a partir de su marcador, que no cambia */
export function fillEurope(w: World): void {
  const from = w.linesFrom;
  if (!from || from.filled || from.season !== w.season) return;
  withRosters(w, () => {
    const rng = new Rng((w.seed * 7919 + w.season * 15485863 + 5) >>> 0), key = (comp: string | undefined, id: string) => `${comp} ${id}`;
    // Los del mismo día en que se empezó a guardar pueden estar ya sumados: se sabe por los puntos que tiene apuntados el equipo
    const noted = new Map<string, number>(), due = new Map<string, number>(), plus = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    for (const p of Object.values(w.players)) for (const [comp, l] of Object.entries(p.lines ?? {})) plus(noted, key(comp, l.team), l.pts);
    for (const f of w.fixtures) if (f.comp !== 'amistoso' && f.result && (f.result.gameId || f.date > from.date)) { plus(due, key(f.comp, f.homeId), f.result.home); plus(due, key(f.comp, f.awayId), f.result.away); }
    const saved = (f: Fixture) => f.date === from.date && (noted.get(key(f.comp, f.homeId)) ?? 0) >= (due.get(key(f.comp, f.homeId)) ?? 0) + f.result!.home;
    for (const f of w.fixtures) {
      if ((f.comp ?? 'liga') === 'liga' || f.comp === 'amistoso' || !f.result || f.result.gameId || f.date > from.date || w.clubs[f.homeId] || w.clubs[f.awayId] || saved(f)) continue;
      const { home, away } = f.result, off = (g: GameResult) => Math.abs(g.home.pts - home) + Math.abs(g.away.pts - away);
      const a = foreignTeam(w, f.homeId), b = foreignTeam(w, f.awayId);
      if (a.players.length < 8 || b.players.length < 8) continue;
      // El que más se acerca de dos, y se ajusta al marcador
      const [g] = [0, 1].map(() => simulateGame(a, b, Math.floor(rng.next() * 2 ** 31), { events: false, homeEdge: f.neutral ? 0 : 1.05 })).sort((x, y) => off(x) - off(y));
      fitScore(rng, g.home, home); fitScore(rng, g.away, away);
      addLines(w, f, g);
    }
  });
  from.filled = true;
}
