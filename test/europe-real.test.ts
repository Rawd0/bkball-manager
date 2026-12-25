import { singleLeagueDb } from './helpers.js';
import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { displayName, realAbroadRosters } from '../src/data/europeReal.js';
import { abroadByClub, abroadRoster } from '../src/game/abroad.js';
import { migrate } from '../src/game/migrate.js';
import { SCHEMA, createWorld } from '../src/game/world.js';
import { chooseClub } from '../src/game/game.js';
import { fictionalDatabase } from '../src/data/fictional.js';

describe('plantillas reales de los clubes europeos', { timeout: 120_000 }, () => {
  it('convierte los nombres de la API', () => {
    expect(displayName('MCCOY, JAVANTE')).toBe('Javante McCoy');
    expect(displayName('WRIGHT IV, MCKINLEY')).toBe('McKinley Wright IV');
    expect(displayName('MILLER-MCINTYRE, CODI')).toBe('Codi Miller-McIntyre');
    expect(displayName('CROCKETT JR, TJ')).toBe('TJ Crockett Jr.');
  });

  it('cada club tiene su plantilla real, sin duplicados', () => {
    const m = realAbroadRosters();
    expect(m.get('x-oly')!.some(p => p.name === 'Sasha Vezenkov')).toBe(true);
    expect(m.get('x-zal')!.some(p => p.name === 'Jonas Valanciunas')).toBe(true);
    const names = [...m.values()].flat().map(p => p.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(900);
  });

  it('una partida real usa los jugadores reales y completa hasta 13', () => {
    const w = createWorld(71, 'T', 'e1', realDatabase());
    chooseClub(w, 'uni');
    expect(abroadRoster(w, 'x-oly').some(p => p.name === 'Sasha Vezenkov')).toBe(true);
    // Los de Segunda FEB van con plantillas algo más cortas
    for (const [id, list] of abroadByClub(w)) expect(list.length, id).toBeGreaterThanOrEqual(w.foreign.clubs[id].league ? 10 : 13);
  });

  it('la ficticia sigue generando jugadores', () => {
    const w = createWorld(72, 'T', 'e2', fictionalDatabase());
    chooseClub(w, Object.keys(w.clubs)[0]);
    expect(abroadRoster(w, 'x-oly').some(p => p.name === 'Sasha Vezenkov')).toBe(false);
  });

  it('la migración v10 cambia las plantillas generadas por las reales', () => {
    const w = createWorld(73, 'T', 'e3', singleLeagueDb());
    chooseClub(w, 'uni');
    // Simula una partida v9: plantillas extranjeras generadas
    for (const p of Object.values(w.players)) if (p.abroad) delete w.players[p.id];
    for (const c of Object.values(w.foreign.clubs)) c.seeded = true;
    w.schema = 9;
    migrate(w);
    expect(w.schema).toBe(SCHEMA);
    expect(abroadRoster(w, 'x-oly').some(p => p.name === 'Sasha Vezenkov')).toBe(true);
  });
});
