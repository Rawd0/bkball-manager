// Estadísticas de cada jugador por competición: la liga regular y los playoffs de su liga, las copas y Europa.
// `p.stats` sigue siendo el total de la liga (con los playoffs). Aquí hay más detalle y no se mezclan competiciones ni ligas.
import { pir } from '../engine/engine.js';
import type { GameResult, PlayerLine } from '../engine/types.js';
import { fixtureLeague, type LeagueId, LEAGUES, leagueIdOf } from './leagues.js';
import type { CompId, Fixture, PlayerRecord, World } from './model.js';

export interface CompLine {
  /** Último club con el que jugó en esa competición */
  team: string;
  gp: number; gs: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; pir: number;
  fg2m: number; fg2a: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  /** Partidos con el detalle completo: de los de antes de la 0.36 en otras ligas no se guardó y lo de abajo se reparte solo entre estos */
  dg: number;
  oreb: number; dreb: number; pf: number; fd: number; pm: number;
}
/** Liga («acb»), sus playoffs («acb+po») o competición («EL») */
export const lineKey = (f: Fixture): string => {
  const comp: CompId = f.comp ?? 'liga';
  return comp === 'liga' ? fixtureLeague(f) + (f.phase === 'playoff' ? '+po' : '') : comp;
};
export const emptyLine = (team: string): CompLine => ({ team, gp: 0, gs: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pir: 0, fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, dg: 0, oreb: 0, dreb: 0, pf: 0, fd: 0, pm: 0 });

function add(p: PlayerRecord, key: string, team: string, l: PlayerLine): void {
  const s = ((p.lines ??= {})[key] ??= emptyLine(team));
  s.team = team;
  s.gp++; s.dg++; if (l.started) s.gs++;
  s.min += l.seconds / 60; s.pts += l.pts; s.reb += l.oreb + l.dreb; s.oreb += l.oreb; s.dreb += l.dreb; s.ast += l.ast; s.stl += l.stl; s.blk += l.blk; s.tov += l.tov;
  s.fg2m += l.fg2m; s.fg2a += l.fg2a; s.fg3m += l.fg3m; s.fg3a += l.fg3a; s.ftm += l.ftm; s.fta += l.fta;
  s.pf += l.pf; s.fd += l.fd; s.pm += l.plusMinus; s.pir += pir(l);
}
/** Suma un partido a las estadísticas de su competición */
export function addLines(w: World, f: Fixture, game: Pick<GameResult, 'home' | 'away'>): void {
  if (f.comp === 'amistoso') return;
  const key = lineKey(f);
  for (const [team, id] of [[game.home, f.homeId], [game.away, f.awayId]] as const) for (const l of team.players) {
    const p = w.players[l.playerId];
    if (p && l.seconds > 0) add(p, key, id, l);
  }
}

/** Suma de varias (liga regular y playoffs) */
export function sumLines(list: CompLine[]): CompLine {
  const out = { ...list[list.length - 1] };
  for (const l of list.slice(0, -1)) for (const k of Object.keys(l) as (keyof CompLine)[]) if (k !== 'team') (out[k] as number) += l[k] as number;
  return out;
}

/**
 * Partidas de antes de la 0.36: se rehacen con las fichas guardadas (están todas las de la liga del usuario y las de copa y Europa
 * de los clubes de aquí). De los partidos de otras ligas ya borrados solo queda el total de cada jugador.
 */
export function rebuildLines(w: World): void {
  const leagues = new Set<LeagueId>();
  for (const p of Object.values(w.players)) delete p.lines;
  for (const f of w.fixtures) if (f.result && (f.comp ?? 'liga') === 'liga' && !w.games[f.result.gameId]) leagues.add(fixtureLeague(f));
  for (const f of [...w.fixtures].filter(x => x.result && w.games[x.result.gameId]).sort((a, b) => a.date.localeCompare(b.date))) {
    if ((f.comp ?? 'liga') === 'liga' && leagues.has(fixtureLeague(f))) continue;
    addLines(w, f, w.games[f.result!.gameId].box as GameResult);
  }
  for (const p of Object.values(w.players)) {
    const c = p.teamId ? w.clubs[p.teamId] : undefined, id = c ? leagueIdOf(w, c.id) : undefined;
    if (!c || !id || !leagues.has(id) || !p.stats.gp) continue;
    (p.lines ??= {})[id] = { ...emptyLine(c.id), ...p.stats };
  }
  if (w.fixtures.some(f => f.result)) w.linesFrom = { season: w.season, date: w.date };
}

/** Línea de un jugador en una competición y una fase (null: no ha jugado) */
export function lineIn(p: PlayerRecord, comp: string, phase = 'todo'): CompLine | null {
  const l = linePhases(comp, phase).map(k => p.lines?.[k]).filter((x): x is CompLine => !!x);
  return l.length ? sumLines(l) : null;
}
/** Lo que lleva un jugador en su liga: en las de aquí, `p.stats`; en las de otros países, la línea de su liga (con los playoffs) */
export function seasonStats(w: World, p: PlayerRecord): PlayerRecord['stats'] {
  const top = p.abroad && w.foreign?.clubs[p.abroad.clubId]?.top;
  return (top && lineIn(p, top)) || p.stats;
}

/** Competiciones con estadísticas esta temporada, y qué líneas suma cada parte */
export const linePhases = (id: string, phase: string): string[] => (id in LEAGUES ? (phase === 'regular' ? [id] : phase === 'playoffs' ? [id + '+po'] : [id, id + '+po']) : [id]);
