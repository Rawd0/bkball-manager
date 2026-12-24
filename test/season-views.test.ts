import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { advance, chooseClub } from '../src/game/game.js';
import { standings } from '../src/game/season.js';
import { createWorld, roster } from '../src/game/world.js';
import { gameLog, matchup, ratingTrack, tableEvolution } from '../src/server/seasonViews.js';
import { playerDetail, stateView } from '../src/server/views.js';

describe('vistas de la temporada', { timeout: 120_000 }, () => {
  const w = createWorld(61, 'T', 'sv', realDatabase());
  chooseClub(w, 'uni'); w.liveMode = 'off';
  let g = 0;
  while (w.date < '2026-12-05' && w.userClubId && g++ < 60) advance(w);

  it('partidos de un jugador: cuadran con sus estadísticas de liga', () => {
    const p = roster(w, 'uni').sort((a, b) => b.stats.min - a.stats.min)[0];
    const log = gameLog(w, p.id), liga = log.filter(x => x.comp === 'liga');
    expect(liga).toHaveLength(p.stats.gp);
    expect(liga.reduce((s, x) => s + x.pts, 0)).toBe(p.stats.pts);
    expect([...log].sort((a, b) => a.date.localeCompare(b.date)).map(x => x.gameId)).toEqual(log.map(x => x.gameId));
    expect(log.every(x => x.opp.id !== 'uni' && /^\d+-\d+$/.test(x.score))).toBe(true);
  });

  it('evolución de la clasificación: una posición por club y jornada, y la última es la tabla', () => {
    const e = tableEvolution(w);
    expect(e.rounds.length).toBeGreaterThan(5);
    for (let i = 0; i < e.rounds.length; i++) expect(new Set(e.clubs.map(c => c.places[i])).size).toBe(18);
    const table = standings(w);
    for (const c of e.clubs) expect(table[c.places.at(-1)! - 1].clubId).toBe(c.id);
  });

  it('la portada sabe cómo llegan los dos equipos y tu puesto en cada jornada', () => {
    const s = stateView(w);
    expect(s.places.length).toBe(tableEvolution(w).rounds.length);
    const next = s.nextFixture!;
    expect(s.matchup).toEqual(matchup(w, next.home.id, next.away.id));
    const mine = next.home.id === 'uni' ? s.matchup!.home : s.matchup!.away;
    expect(mine!.place).toBe(standings(w).findIndex(r => r.clubId === 'uni') + 1);
  });

  it('la media se apunta mes a mes', () => {
    const p = roster(w, 'uni')[0], t = ratingTrack(p);
    expect(t[0].ym).toBe('2026-08');
    expect(t.length).toBeGreaterThanOrEqual(3);
    expect(t.at(-1)!.v).toBeCloseTo(overall(p) / 5, 0);
    expect(playerDetail(w, p).track.length).toBe(t.length);
  });
});
