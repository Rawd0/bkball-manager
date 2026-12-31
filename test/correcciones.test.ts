// Errores del análisis de la 0.43: cada prueba reproduce el caso que fallaba.
import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overtime } from '../src/game/career.js';
import { participation, TRAINING_ONLY } from '../src/game/development.js';
import { cashForecast } from '../src/game/finance.js';
import { chooseClub } from '../src/game/game.js';
import { emptyLine } from '../src/game/lines.js';
import { relocate } from '../src/game/relocate.js';
import { minutesSince, setSquadRole } from '../src/game/roles.js';
import { addDays } from '../src/game/dates.js';
import { createWorld, makeRng, roster, youthSquad } from '../src/game/world.js';
import type { World } from '../src/game/model.js';

const start = (seed = 21): World => { const w = createWorld(seed, 'T', 'c', realDatabase()); chooseClub(w, 'uni'); return w; };

describe('correcciones', () => {
  it('repetir el mismo papel solo disgusta una vez', () => {
    const w = start(), p = roster(w, 'uni')[0];
    p.contract!.role = 'estrella'; p.squadRole = 'estrella'; p.morale = 70; p.rapport = 60;
    setSquadRole(w, p.id, 'rotacion');
    const once = [p.morale, p.rapport];
    expect(once[0]).toBeLessThan(70);
    setSquadRole(w, p.id, 'rotacion'); setSquadRole(w, p.id, 'rotacion');
    expect([p.morale, p.rapport]).toEqual(once);
    // Y subirle y bajarle el papel no regala moral
    const m = p.morale;
    setSquadRole(w, p.id, 'estrella');
    expect(p.morale).toBe(m);
  });

  it('debutar con pocos minutos no baja la progresión, y cuentan todas las competiciones', () => {
    const w = start(), p = roster(w, 'uni')[0];
    delete p.lines; p.stats.gp = 0;
    expect(participation(p)).toBe(TRAINING_ONLY);
    let last = 0;
    for (const min of [1, 3, 6, 9, 15, 22, 30]) {
      p.lines = { acb: { ...emptyLine('uni'), gp: 1, min } };
      expect(participation(p)).toBeGreaterThanOrEqual(Math.max(last, TRAINING_ONLY));
      last = participation(p);
    }
    p.lines = { acb: { ...emptyLine('uni'), gp: 10, min: 80 }, BCL: { ...emptyLine('uni'), gp: 10, min: 240 } };
    expect(participation(p)).toBeCloseTo(16 / 22, 5);
  });

  it('aplazar un partido de otros no cambia la previsión de caja', () => {
    const w = start(), c = w.clubs.uni, end = cashForecast(w, c).end;
    const f = w.fixtures.find(x => x.comp === 'liga' && x.league !== 'feb' && x.round === 8 && x.homeId !== 'uni' && x.awayId !== 'uni')!;
    f.date = addDays(f.date, 3);
    expect(cashForecast(w, c).end).toBe(end);
  });

  it('las prórrogas de selecciones se reparten a medias', () => {
    const rng = makeRng(start());
    let won = 0;
    for (let i = 0; i < 4000; i++) { const g = overtime(rng, 80, 80); expect(g.us).not.toBe(g.them); if (g.us > g.them) won++; }
    expect(won / 4000).toBeGreaterThan(0.47); expect(won / 4000).toBeLessThan(0.53);
    expect(overtime(rng, 82, 80)).toEqual({ us: 82, them: 80 });
  });

  it('los minutos prometidos se cuentan desde la promesa, sin los partidos en los que estaba lesionado', () => {
    const w = start(), p = roster(w, 'uni')[0], l = w.fixtures.filter(f => f.homeId === 'uni' || f.awayId === 'uni').slice(0, 5);
    l.forEach((f, i) => {
      f.result = { home: 80, away: 70, gameId: 'x' + i, ot: false };
      const mine = { players: i === 3 ? [] : [{ playerId: p.id, seconds: (i < 2 ? 5 : 24) * 60 }] }, none = { players: [] };
      w.games['x' + i] = { id: 'x' + i, date: f.date, homeId: f.homeId, awayId: f.awayId, box: f.homeId === 'uni' ? { home: mine, away: none } : { home: none, away: mine } } as unknown as World['games'][string];
    });
    p.injuries = [{ type: 'Contusión', severity: 'leve', from: l[2].date, to: addDays(l[3].date, 1), days: 7, cause: 'partido' }];
    expect(minutesSince(w, p, l[1].date)).toEqual({ games: 2, injured: 1, mpg: 24 });
    // Sano y sin jugar cuenta como cero
    p.injuries = [];
    expect(minutesSince(w, p, l[1].date)).toEqual({ games: 3, injured: 0, mpg: 16 });
  });

  it('al irse a otro país y volver, la cantera, la caja y los préstamos siguen ahí', () => {
    const w = start(22);
    w.clubs.uni.balance = 3_210_000;
    const kids = new Map(Object.keys(w.clubs).flatMap(id => youthSquad(w, id).map(p => [p.id, p.age] as const)));
    relocate(w, 'ita');
    w.season++; w.date = `${w.season}-08-20`;
    relocate(w, 'esp');
    const back = [...kids].filter(([id]) => w.players[id]);
    expect(back.length / [...kids].filter(([, age]) => age <= 20).length).toBeGreaterThan(0.9);
    for (const [id, age] of back) if (w.players[id].youth) expect(w.players[id].age).toBe(age + 1);
    expect(w.clubs.uni.balance).toBe(3_210_000);
  }, 60_000);
});
