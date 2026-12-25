// Vistas que recorren la temporada: partidos de un jugador, evolución de la clasificación y datos del próximo partido.
import { filialName } from '../game/filial.js';
import { pir } from '../engine/engine.js';
import type { GameResult, PlayerLine } from '../engine/types.js';
import { clubInfo } from '../game/competitions.js';
import { fixtureLeague, leagueIdOf, leagueIds, type LeagueId, userLeague } from '../game/leagues.js';
import type { PlayerRecord, World } from '../game/model.js';
import { compOf, standings } from '../game/season.js';

const side = (w: World, id: string) => { const c = clubInfo(w, id); return { id, name: c.name, short: c.short, color: c.color }; };

/** Partidos que ha jugado esta temporada un jugador, del más antiguo al más reciente */
export function gameLog(w: World, playerId: string) {
  const out = [];
  for (const g of Object.values(w.games)) {
    const box = g.box as GameResult;
    for (const at of [0, 1] as const) {
      const team = at === 0 ? box.home : box.away;
      const l = team.players.find((x: PlayerLine) => x.playerId === playerId);
      if (!l) continue;
      const mine = team.pts, theirs = (at === 0 ? box.away : box.home).pts;
      const f = w.fixtures.find(x => x.result?.gameId === g.id), rival = at === 0 ? g.awayId : g.homeId;
      out.push({
        gameId: g.id, date: g.date, comp: g.filial ? 'U' : f ? compOf(f) : 'liga', home: at === 0, opp: { ...side(w, rival), ...(g.filial ? { name: filialName(w, rival) } : {}) }, won: mine > theirs, score: `${mine}-${theirs}`,
        starter: l.started, min: Math.round(l.seconds / 60), pts: l.pts, reb: l.oreb + l.dreb, ast: l.ast, stl: l.stl, blk: l.blk, tov: l.tov,
        fg2: `${l.fg2m}/${l.fg2a}`, fg3: `${l.fg3m}/${l.fg3a}`, ft: `${l.ftm}/${l.fta}`, pir: pir(l),
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Media del jugador mes a mes (1–20, con un decimal). Solo si es tuyo o lo conoces bien */
export const ratingTrack = (p: PlayerRecord) => (p.track ?? []).map(([ym, v]) => ({ ym, v: Math.round(v * 2) / 10 }));

/** Puesto de cada club tras cada jornada de la liga regular */
export function tableEvolution(w: World, league: LeagueId = userLeague(w)) {
  const games = w.fixtures.filter(f => compOf(f) === 'liga' && fixtureLeague(f) === league && f.phase === 'regular' && f.result);
  const rounds = [...new Set(games.map(f => f.round))].sort((a, b) => a - b);
  const acc = new Map(leagueIds(w, league).map(id => [id, { w: 0, diff: 0, pf: 0, places: [] as number[] }]));
  for (const r of rounds) {
    for (const f of games) if (f.round === r) {
      const h = acc.get(f.homeId), a = acc.get(f.awayId), d = f.result!.home - f.result!.away;
      if (h) { h.w += d > 0 ? 1 : 0; h.diff += d; h.pf += f.result!.home; }
      if (a) { a.w += d < 0 ? 1 : 0; a.diff -= d; a.pf += f.result!.away; }
    }
    [...acc.entries()].sort(([ia, a], [ib, b]) => b.w - a.w || b.diff - a.diff || b.pf - a.pf || w.clubs[ia].name.localeCompare(w.clubs[ib].name)).forEach(([, x], i) => x.places.push(i + 1));
  }
  // El último puesto es el de la tabla que se ve, que desempata con más detalle
  const now = standings(w, league).map(r => r.clubId);
  return { rounds, clubs: [...acc.entries()].map(([id, x]) => ({ ...side(w, id), places: x.places.map((p, i) => (i === rounds.length - 1 ? now.indexOf(id) + 1 : p)) })) };
}

/** Los dos equipos del próximo partido: puesto, balance y racha */
export function matchup(w: World, homeId: string, awayId: string) {
  const info = (id: string) => {
    // Cada uno, en su liga (en copa pueden ser de distinta división)
    const table = w.clubs[id] ? standings(w, leagueIdOf(w, id)) : [];
    const i = table.findIndex(r => r.clubId === id), r = table[i];
    return r && r.gp > 0 ? { place: i + 1, w: r.w, l: r.l, last5: r.last5 } : null;
  };
  return { home: info(homeId), away: info(awayId), arena: w.clubs[homeId]?.arenaName ?? null };
}
