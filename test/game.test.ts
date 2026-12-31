import { leagueIds } from '../src/game/leagues.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { advance, chooseClub } from '../src/game/game.js';
import { completeSquad, makeOffer, missingPlayers, releasePlayer } from '../src/game/market.js';
import { ROSTER_MIN } from '../src/game/model.js';
import { standings } from '../src/game/season.js';
import { createWorld, freeAgents, roster } from '../src/game/world.js';
import { fictionalDatabase } from '../src/data/fictional.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { buildServer } from '../src/server/main.js';

describe('temporada', () => {
  it('juega dos temporadas completas con playoffs, ascensos y descensos', () => {
    const w = createWorld(42, 'Test', 'w1', realDatabase());
    chooseClub(w, 'uni');
    for (let season = 0; season < 2; season++) {
      let guard = 0;
      while (w.phase !== 'offseason') {
        // La junta puede destituirte a mitad de temporada: se sigue con el primer club que llama
        if ((w.phase as string) === 'chooseClub') chooseClub(w, w.career!.jobOffers[0]);
        else {
          // Nadie renueva ni ficha en esta prueba: si falta gente, se completa como desde el aviso del juego
          if (missingPlayers(w)) completeSquad(w);
          advance(w);
        }
        if (++guard > 200) throw new Error('bucle');
      }
      const table = standings(w);
      expect(table).toHaveLength(18);
      expect(table.every(r => r.gp === 34)).toBe(true);
      expect(w.series.filter(s => s.stage === 'F')[0].winner).toBeTruthy();
      expect(w.champions.filter(c => !c.league)).toHaveLength(season + 1);
      expect(w.champions.filter(c => c.league === 'feb')).toHaveLength(season + 1);
      advance(w); // nueva temporada
      if ((w.phase as string) === 'chooseClub') chooseClub(w, w.career!.jobOffers[0]);
      expect(leagueIds(w, 'acb')).toHaveLength(18);
      expect(leagueIds(w, 'feb')).toHaveLength(18);
      for (const c of Object.values(w.clubs)) {
        if (c.id !== w.userClubId) expect(roster(w, c.id).length).toBeGreaterThanOrEqual(ROSTER_MIN);
      }
      expect(w.fixtures.filter(f => (f.comp ?? 'liga') === 'liga')).toHaveLength(612);
    }
  });

  it('fichajes: rechaza ofertas bajas, acepta las buenas y cobra la indemnización al despedir', () => {
    const w = createWorld(7, 'Test', 'w2', fictionalDatabase(1));
    chooseClub(w, 'gse');
    const club = w.clubs.gse;
    club.salaryBudget += 5_000_000;
    club.transferBudget = 0;
    const fa = freeAgents(w)[0];
    expect(makeOffer(w, 'gse', fa.id, 10_000, 2).ok).toBe(false);
    // La prima de fichaje (15 %) tiene que caber en el presupuesto de fichajes
    expect(makeOffer(w, 'gse', fa.id, 5_000_000, 2).message).toMatch(/prima de fichaje/);
    club.transferBudget = 1_000_000;
    expect(makeOffer(w, 'gse', fa.id, 5_000_000, 2).ok).toBe(true);
    expect(club.transferBudget).toBe(250_000);
    expect(w.players[fa.id].teamId).toBe('gse');
    const before = club.balance;
    const r = releasePlayer(w, 'gse', fa.id);
    expect(r.ok).toBe(true);
    expect(club.balance).toBeLessThan(before);
  });
});

describe('API', () => {
  it('crea partida, elige club, juega y guarda', async () => {
    const app = buildServer(mkdtempSync(join(tmpdir(), 'bk-')));
    const post = (url: string, payload: object = {}) => app.inject({ method: 'POST', url, payload });
    const { id } = (await post('/api/saves', { managerName: 'Ana', seed: 3 })).json();
    expect((await post(`/api/saves/${id}/club`, { clubId: 'val' })).statusCode).toBe(200);
    // Continuar se detiene en el primer partido de Valencia, que se juega en directo
    let r = (await post(`/api/saves/${id}/continue`)).json();
    for (let i = 0; i < 10 && !r.live; i++) {
      // También el primer partido pasa por la previa
      if (r.stop === 'preview') await post(`/api/saves/${id}/prematch/confirm`);
      r = (await post(`/api/saves/${id}/continue`)).json();
    }
    expect(r.live).toBe(true);
    expect(r.state.phase).toBe('regular');
    const step = (await post(`/api/saves/${id}/live/step`, { mode: 10 })).json();
    expect(step.home.pts + step.away.pts).toBeGreaterThan(0);
    const fin = (await post(`/api/saves/${id}/live/finish`)).json();
    expect(fin.gameId).toBeTruthy();
    expect(fin.state.live).toBe(false);
    const game = (await app.inject({ url: `/api/saves/${id}/games/${fin.gameId}` })).json();
    expect(game.events.length).toBeGreaterThan(100);
    const bad = await app.inject({ method: 'PUT', url: `/api/saves/${id}/tactic`, payload: { starters: ['x'] } });
    expect(bad.statusCode).toBe(400);
    const saves = (await app.inject({ url: '/api/saves' })).json();
    expect(saves[0].clubName).toBe('Valencia Basket');
    await app.close();
  });
});
