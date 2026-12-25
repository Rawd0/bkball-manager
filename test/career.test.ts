import { describe, expect, it } from 'vitest';
import { advance, chooseClub } from '../src/game/game.js';
import { createWorld, roster } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { fictionalDatabase } from '../src/data/fictional.js';
import { acceptNational, boardReview, careerOf, nationalPools, nationalRanking, nationalSquad, repLabel, setNationalSquad, summerTournament, userWindow } from '../src/game/career.js';
import { standings } from '../src/game/season.js';
import { decide } from '../src/game/inbox.js';
import { careerView } from '../src/server/careerView.js';

describe('modo carrera', { timeout: 120_000 }, () => {
  it('la primera vez eliges cualquier club; la junta te destituye y solo puedes ir a quien te llama', () => {
    const w = createWorld(401, 'T', 'k1', realDatabase());
    const weak = Object.values(w.clubs).sort((a, b) => a.prestige - b.prestige)[0].id;
    chooseClub(w, weak);
    const c = careerOf(w);
    expect(c.stints).toHaveLength(1);
    expect(repLabel(c.reputation)).toBe('Prometedor');
    let g = 0;
    while ((standings(w).find(r => r.clubId === weak)?.gp ?? 0) < 7 && g++ < 200) advance(w);
    expect(w.phase).toBe('regular');
    // Junta a punto de estallar y objetivo imposible
    w.clubs[weak].objective = 'title';
    w.clubs[weak].boardConfidence = 10;
    const place = standings(w).findIndex(r => r.clubId === weak) + 1;
    c.reviewed = undefined;
    boardReview(w);
    expect(place).toBeGreaterThan(2);
    {
      expect(w.phase).toBe('chooseClub');
      expect(w.userClubId).toBeNull();
      expect(c.jobOffers.length).toBeGreaterThanOrEqual(2);
      expect(c.jobOffers).not.toContain(weak);
      const other = Object.keys(w.clubs).find(id => !c.jobOffers.includes(id))!;
      expect(() => chooseClub(w, other)).toThrow();
      chooseClub(w, c.jobOffers[0]);
      expect(w.phase).toBe('regular');
      expect(c.stints).toHaveLength(2);
      expect(c.stints[0].reason).toBe('destituido');
      advance(w);   // la temporada sigue con el nuevo club
      expect(roster(w, w.userClubId!).length).toBeGreaterThan(8);
    }
  });

  it('seleccionador: convocatoria, ventana FIBA y torneo de verano', () => {
    const w = createWorld(402, 'T', 'k2', realDatabase());
    chooseClub(w, 'rma');
    const ranking = nationalRanking(w);
    expect(ranking.length).toBeGreaterThan(8);
    expect(ranking.some(r => r.country === 'España')).toBe(true);
    expect(ranking.some(r => r.country === 'Estados Unidos')).toBe(false);
    const country = ranking[5].country;
    acceptNational(w, country);
    const pool = nationalPools(w).get(country)!;
    setNationalSquad(w, pool.slice(2, 8).map(p => p.id));
    const squad = nationalSquad(w);
    expect(squad).toHaveLength(12);
    expect(squad.slice(0, 6).map(p => p.id)).toEqual(pool.slice(2, 8).filter(p => !p.injury).map(p => p.id).slice(0, 6));
    expect(() => setNationalSquad(w, pool.slice(0, 13).map(p => p.id))).toThrow();
    const games = userWindow(w, '2026-11-30');
    expect(games).toHaveLength(2);
    summerTournament(w);   // verano de 2027: Mundial
    const t = careerOf(w).nationalTitles.at(-1)!;
    expect(t.event).toBe('Mundial 2027');
    expect(t.result).toBeTruthy();
    const v = careerView(w);
    expect(v.national?.squad).toHaveLength(12);
  });

  it('fin de temporada: historial y reputación; si firmas con otro club, empiezas allí', () => {
    const w = createWorld(403, 'T', 'k3', fictionalDatabase(7));
    const first = Object.keys(w.clubs)[8];
    chooseClub(w, first);
    let g = 0;
    while (w.phase !== 'offseason' && g++ < 400) {
      if (w.phase === 'chooseClub') chooseClub(w, careerOf(w).jobOffers[0]);
      advance(w);
    }
    const c = careerOf(w);
    expect(c.history).toHaveLength(1);
    expect(c.history[0].clubId).toBe(w.userClubId);
    // Una oferta de verano (si no ha llegado ninguna, se fuerza una con un club cualquiera)
    const target = Object.keys(w.clubs).find(id => id !== w.userClubId && id !== first)!;
    const offer = w.news.find(n => n.decision?.type === 'job' && !n.decision.resolved);
    if (offer) {
      expect(decide(w, offer.id, 'accept').ok).toBe(true);
      expect(c.moveTo).toBe(offer.decision!.payload!.clubId);
    } else c.moveTo = target;
    const dest = c.moveTo!;
    const from = w.userClubId!;
    for (const p of roster(w, dest)) if (p.contract) p.contract.years = Math.max(2, p.contract.years);
    advance(w);
    if (w.clubs[dest]) {
      expect(w.userClubId).toBe(dest);
      expect(c.stints.at(-2)!.clubId).toBe(from);
      expect(c.stints.at(-1)!.clubId).toBe(dest);
    }
  });
});
