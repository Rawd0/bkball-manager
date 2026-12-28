import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { abroadLeague, abroadLeagueIds, abroadRounds, abroadTable, playAbroadLeagues } from '../src/game/abroadLeagues.js';
import { advance, chooseClub } from '../src/game/game.js';
import { migrate } from '../src/game/migrate.js';
import type { World } from '../src/game/model.js';
import { closeForeignLeagues } from '../src/game/otherLeagues.js';
import { createWorld } from '../src/game/world.js';
import { otherLeaguesView } from '../src/server/otherLeaguesView.js';
import { statsView } from '../src/server/statsView.js';
import { playerDetail } from '../src/server/views.js';

const start = () => { const w = createWorld(7, 'Prueba', 'fuera', realDatabase()); chooseClub(w, 'uni'); w.liveMode = 'off'; return w; };
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** Puntos de todos los marcadores de una liga, playoffs incluidos */
const scored = (w: World, id: string) => { const l = abroadLeague(w, id)!; return sum(l.scores.flat()) + sum((l.po ?? []).flatMap(s => s.games.flat())); };

describe('las ligas de los demás países', () => {
  it('se juegan jornada a jornada y las estadísticas cuadran con los marcadores', () => {
    const w = start();
    for (let i = 0; i < 60 && w.date < '2026-11-10'; i++) advance(w);
    expect(abroadLeagueIds(w).sort()).toEqual(['fra', 'ger', 'gre', 'ita', 'tur']);
    for (const id of abroadLeagueIds(w)) {
      const l = abroadLeague(w, id)!, v = statsView(w, id);
      expect(l.scores.length).toBeGreaterThan(2);
      expect(l.scores.length).toBeLessThan(abroadRounds(l));
      expect(sum(v.rows.map(r => r.pts))).toBe(scored(w, id));
      expect(v.rows.length).toBeGreaterThan(120);
      expect(sum(abroadTable(l).map(r => r.w))).toBe(l.scores.flat().length / 2);
    }
    // En la ficha sale lo mismo que en la tabla
    const top = statsView(w, 'ita').rows.find(r => !r.left)!, d = playerDetail(w, w.players[top.id]);
    expect([d.gp, d.pts]).toEqual([top.gp, Math.round((top.pts / top.gp) * 10) / 10]);
    const view = otherLeaguesView(w).leagues.find(l => l.id === 'ita')!;
    expect(view.rounds?.played).toBe(abroadLeague(w, 'ita')!.scores.length);
    expect(view.clubs.map(c => c.id)).toEqual(abroadTable(abroadLeague(w, 'ita')!).map(r => r.clubId));

    // Al cerrar la temporada hay playoffs y campeón
    closeForeignLeagues(w);
    for (const id of abroadLeagueIds(w)) {
      const l = abroadLeague(w, id)!, fin = l.po!.at(-1)!;
      expect(l.scores.length).toBe(abroadRounds(l));
      expect(fin.stage).toBe('F');
      expect(w.abroadChampions!.find(c => c.league === id && c.season === w.season)!.clubId).toBe(fin.winner);
      expect(w.foreignTables![id]).toEqual(abroadTable(l).map(r => r.clubId));
      expect(sum(statsView(w, id).rows.map(r => r.pts))).toBe(scored(w, id));
      expect(statsView(w, id).playoffs).toBe(true);
    }
  });

  it('no cambian nada más de la partida y siempre salen igual', () => {
    const a = start(), b = start(), before = a.counter;
    playAbroadLeagues(a, '2026-10-20'); playAbroadLeagues(b, '2026-10-05'); playAbroadLeagues(b, '2026-10-20');
    expect(a.counter).toBe(before);
    expect(a.abroadLeagues).toEqual(b.abroadLeagues);
  });

  it('las partidas de antes se ponen al día, también los partidos de Europa que no guardaron estadísticas', () => {
    const w = start();
    for (let i = 0; i < 60 && w.date < '2026-11-10'; i++) advance(w);
    const el = w.fixtures.filter(f => f.comp === 'EL' && f.result), results = el.map(f => ({ ...f.result! }));
    // Como si solo se hubieran guardado los partidos con un club de aquí
    w.schema = 20; delete w.abroadLeagues;
    const m = migrate(w);
    expect(m.fixtures.filter(f => f.comp === 'EL' && f.result).map(f => ({ ...f.result! }))).toEqual(results);
    const v = statsView(m, 'EL'), max = Math.max(...v.rows.map(r => r.gp));
    expect(v.missing).toBe(0);
    expect(sum(v.rows.map(r => r.pts))).toBe(sum(results.map(r => r.home + r.away)));
    expect(v.rows.filter(r => !m.clubs[r.team.id] && r.gp >= max / 2).length).toBeGreaterThan(100);
    for (const r of v.rows) { expect(r.pts).toBe(2 * r.fg2m + 3 * r.fg3m + r.ftm); expect(r.fg3m).toBeLessThanOrEqual(r.fg3a); expect(r.fg2m).toBeLessThanOrEqual(r.fg2a); expect(r.ftm).toBeLessThanOrEqual(r.fta); }
    expect(abroadLeague(m, 'ita')!.scores.length).toBeGreaterThan(2);
  });
});
