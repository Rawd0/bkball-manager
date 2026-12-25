import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { Rng } from '../src/engine/rng.js';
import { abroadRoster, ensureAbroad } from '../src/game/abroad.js';
import { advance, chooseClub } from '../src/game/game.js';
import { completeSquad, missingPlayers, refillFreeAgents } from '../src/game/market.js';
import { leagueIds } from '../src/game/leagues.js';
import type { World } from '../src/game/model.js';
import { retireChance } from '../src/game/offseason.js';
import { setAbroad, setTeam } from '../src/game/rosters.js';
import { prepareDay, standings } from '../src/game/season.js';
import { createPlayerRecord, createWorld, freeAgents, leagueMedian, makeRng, payroll, roster } from '../src/game/world.js';
import { youthPotential } from '../src/game/youth.js';

const mean = (l: number[]) => l.reduce((s, x) => s + x, 0) / Math.max(1, l.length);
const game = (seed: number) => { const w = createWorld(seed, 'T', 'ls' + seed, realDatabase()); chooseClub(w, 'uni'); w.liveMode = 'off'; return w; };
/** Clubes de la Liga Endesa: son los que tienen cifras reales con las que comparar */
const acb = (w: World) => leagueIds(w, 'acb');
const firstTeams = (w: World) => acb(w).flatMap(id => roster(w, id));

// La primera juega cinco temporadas enteras: en una máquina lenta pasa de los dos minutos
describe('partidas largas', { timeout: 300_000 }, () => {
  it('cinco temporadas después la liga se parece a la del principio', () => {
    const w = game(31);
    const seasons: { age: number; old: number; young: number; last: number; first: number; pay: number; abroad: number; modest: number; squad: number; morale: [number, number] }[] = [];
    let g = 0, modest = 99;
    while (seasons.length < 5 && g++ < 4000) {
      if (w.phase === 'chooseClub') { Object.keys(w.clubs).some(id => { try { chooseClub(w, id); return true; } catch { return false; } }); continue; }
      if (missingPlayers(w)) completeSquad(w);
      if (w.phase === 'preseason') modest = freeAgents(w).filter(p => overall(p) <= leagueMedian(w, 'acb') - 3).length;
      const before = w.phase;
      advance(w);
      if (before !== 'regular' || (w.phase as string) !== 'playoffs') continue;
      const all = firstTeams(w), t = standings(w, 'acb'), mood = (ids: string[]) => mean(ids.flatMap(id => roster(w, id)).map(p => p.morale));
      seasons.push({
        age: mean(all.map(p => p.age)), old: all.filter(p => p.age >= 34).length / all.length, young: all.filter(p => p.age <= 21).length / all.length,
        last: t.at(-1)!.w, first: t[0].w, pay: acb(w).reduce((s, id) => s + payroll(w, id), 0),
        abroad: mean(Object.values(w.players).filter(p => p.abroad).map(p => overall(p))), modest,
        squad: Math.min(...acb(w).filter(id => id !== w.userClubId).map(id => roster(w, id).length)),
        morale: [mood(t.slice(0, 4).map(r => r.clubId)), mood(t.slice(-4).map(r => r.clubId))],
      });
    }
    expect(seasons).toHaveLength(5);
    const start = seasons[0];
    for (const s of seasons) {
      // La plantilla media de la liga real ronda los 27–28 años
      expect(s.age).toBeGreaterThan(26.3);
      expect(s.age).toBeLessThan(29.6);
      expect(s.old).toBeLessThan(0.26);
      expect(s.young).toBeLessThan(0.28);
      // Nadie se queda sin jugadores ni sin suplentes que pueda pagar
      expect(s.squad).toBeGreaterThanOrEqual(10);
      expect(s.modest).toBeGreaterThanOrEqual(25);
      expect(s.pay / start.pay).toBeGreaterThan(0.8);
      expect(s.pay / start.pay).toBeLessThan(1.25);
      // Las ligas de fuera no se hunden: los rivales europeos siguen al nivel del primer año
      expect(Math.abs(s.abroad - start.abroad)).toBeLessThan(3);
      // Ni euforia perpetua arriba ni depresión abajo
      expect(s.morale[0]).toBeLessThan(88);
      expect(s.morale[1]).toBeGreaterThan(42);
    }
    // El líder de las últimas ligas reales ganó 28 y 30 partidos; el colista, 6 y 7
    expect(mean(seasons.map(s => s.first))).toBeLessThanOrEqual(31.5);
    expect(mean(seasons.map(s => s.last))).toBeGreaterThanOrEqual(4.5);
  });

  it('las retiradas suben con la edad y dependen de si se juega y se tiene equipo', () => {
    const w = game(2);
    const p = roster(w, 'uni')[0];
    const at = (age: number, min?: number, team: string | null = 'uni') => {
      p.age = age; setTeam(p, team);
      p.history = min === undefined ? [] : [{ season: w.season, teamShort: 'UNI', gp: 30, min, pts: 8, reb: 3, ast: 2, pir: 9 }];
      return retireChance(w, p);
    };
    expect(at(30)).toBe(0);
    expect(at(33)).toBe(0);
    for (let age = 34; age < 41; age++) expect(at(age + 1)).toBeGreaterThan(at(age));
    expect(at(37, 24)).toBeLessThan(at(37, 9));
    expect(at(36, undefined, null)).toBeGreaterThan(at(36));
    expect(at(45)).toBeLessThanOrEqual(0.95);
  });

  it('pocos canteranos llegan a la élite y una buena cantera ayuda', () => {
    const rng = new Rng(8);
    const draw = (fac: number, dir: number) => Array.from({ length: 4000 }, () => youthPotential(rng, 48, fac, dir));
    const normal = draw(3, 10), top = draw(5, 17);
    const share = (l: number[], v: number) => l.filter(x => x >= v).length / l.length;
    expect(share(normal, 70)).toBeGreaterThan(0.06);
    expect(share(normal, 70)).toBeLessThan(0.3);
    expect(share(normal, 82)).toBeLessThan(0.03);
    expect(share(top, 70)).toBeGreaterThan(share(normal, 70) * 1.3);
    expect(Math.max(...top)).toBeLessThanOrEqual(90);
  });

  it('un club de fuera que pierde a su estrella busca a otra, antes entre los agentes libres', () => {
    const w = game(3);
    ensureAbroad(w);
    const id = 'x-oly', best = () => abroadRoster(w, id).sort((a, b) => overall(b) - overall(a));
    const star = best()[0], level = overall(star);
    const same = freeAgents(w)[0];
    same.position = star.position;
    let n = 0;
    while (overall(same) < level - 2 && n++ < 200) for (const k of Object.keys(same.attrs) as (keyof typeof same.attrs)[]) same.attrs[k] = Math.min(99, same.attrs[k] + 0.5);
    // Se van la estrella y otros dos de su puesto; queda sitio para fichar
    for (const p of best().filter(p => p.position === star.position)) { setAbroad(p, undefined); setTeam(p, null); p.contract = null; }
    ensureAbroad(w, [same]);
    expect(same.abroad?.clubId).toBe(id);
    expect(same.contract).toBeTruthy();
    expect(overall(best()[0])).toBeGreaterThan(level - 6);
    expect(abroadRoster(w, id).length).toBeGreaterThanOrEqual(12);
  });

  it('en la bolsa siempre quedan jugadores de equipo al alcance de los modestos', () => {
    const w = game(4), bar = leagueMedian(w, 'acb');
    for (const p of freeAgents(w)) if (overall(p) < bar) delete w.players[p.id];
    setTeam(roster(w, 'uni')[0], 'uni'); // la lista de libres se vuelve a leer
    refillFreeAgents(w, (pos, ovr) => createPlayerRecord(w, makeRng(w), pos, ovr - 8, null));
    // Los de nivel de Liga Endesa (debajo están los que sirven a la Primera FEB)
    const modest = freeAgents(w).filter(p => overall(p) <= bar - 1 && overall(p) >= bar - 17);
    expect(modest.length).toBeGreaterThanOrEqual(45);
    expect(mean(modest.map(p => overall(p)))).toBeGreaterThan(bar - 14);
  });

  it('el ánimo de los demás clubes se pone al día aunque se avance de golpe', () => {
    const w = game(5);
    w.phase = 'regular'; w.date = '2026-10-06'; w.preparedDay = w.date;
    const others = Object.keys(w.clubs).filter(id => id !== 'uni').flatMap(id => roster(w, id));
    for (const p of others) p.morale = 98;
    prepareDay(w, '2026-10-15', () => {}); // pasa el lunes 12 y acaba en jueves
    expect(mean(others.map(p => p.morale))).toBeLessThan(93);
  });
});
