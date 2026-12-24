import { describe, expect, it } from 'vitest';
import { simulateGame } from '../src/engine/engine.js';
import { generateTeam } from '../src/engine/generator.js';
import { Rng } from '../src/engine/rng.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { chooseClub } from '../src/game/game.js';
import { createWorld, roster } from '../src/game/world.js';
import { traitsOf, TRAITS } from '../src/game/personality.js';
import { roleOf, setSquadRole } from '../src/game/roles.js';
import { contractsDaily } from '../src/game/contracts.js';
import { lockerRoom, matchTeamWithState } from '../src/game/dynamics.js';

describe('personalidad', () => {
  it('cada jugador tiene 0–2 rasgos estables y compatibles', () => {
    const w = createWorld(101, 'T', 'p1', realDatabase());
    const all = Object.values(w.players);
    for (const p of all) {
      const t = traitsOf(p);
      expect(t.length).toBeLessThanOrEqual(2);
      expect(traitsOf(p)).toEqual(t);
      expect(t.includes('clutch') && t.includes('frio')).toBe(false);
      for (const k of t) expect(TRAITS[k]).toBeTruthy();
    }
    const share = all.filter(p => traitsOf(p).length).length / all.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.85);
  });

  it('los líderes mejoran el vestuario y los conflictivos descontentos lo empeoran', () => {
    const w = createWorld(102, 'T', 'p2', realDatabase());
    chooseClub(w, 'uni');
    const ps = roster(w, 'uni');
    for (const p of ps) p.traits = [];
    const base = lockerRoom(w, 'uni');
    ps[0].traits = ['lider'];
    expect(lockerRoom(w, 'uni')).toBeGreaterThan(base);
    ps[0].traits = ['conflictivo']; ps[0].morale = 30;
    expect(lockerRoom(w, 'uni')).toBeLessThan(base);
  });

  it('los clutch tiran más y mejor en los finales igualados', () => {
    // Solo cambia algo en los finales apretados (uno de cada diez partidos): hacen falta muchos para verlo
    let clutchPts = 0, frioPts = 0;
    const pairs = Array.from({ length: 30 }, (_, k) => { const rng = new Rng(300 + k); return [generateTeam(rng, 'A', 'AAA', 62), generateTeam(rng, 'B', 'BBB', 62)] as const; });
    for (let i = 0; i < 700; i++) {
      const [a, b] = pairs[i % 30];
      const ids = a.players.map(p => p.id);
      const mk = (v: number) => ({ ...a, mods: { clutch: Object.fromEntries(ids.map(id => [id, v])) } });
      clutchPts += simulateGame(mk(1), b, i, { events: false }).home.pts;
      frioPts += simulateGame(mk(-1), b, i, { events: false }).home.pts;
    }
    expect(clutchPts).toBeGreaterThan(frioPts);
  });
});

describe('roles y minutos', { timeout: 120_000 }, () => {
  it('el rol sale del entrenador, si no del contrato y si no de su calidad; los minutos van al motor', () => {
    const w = createWorld(103, 'T', 'r1', realDatabase());
    chooseClub(w, 'uni');
    const p = roster(w, 'uni').find(x => !x.youth && !w.clubs.uni.starters.includes(x.id))!;
    const auto = roleOf(w, p);
    p.contract!.role = 'titular';
    expect(roleOf(w, p)).toBe('titular');
    const morale = p.morale;
    setSquadRole(w, p.id, 'suplente');
    expect(roleOf(w, p)).toBe('suplente');
    expect(p.morale).toBeLessThan(morale);   // le baja del rol prometido
    setSquadRole(w, p.id, null);
    expect(roleOf(w, p)).toBe('titular');
    delete p.contract!.role;
    expect(roleOf(w, p)).toBe(auto);
    const team = matchTeamWithState(w, 'uni');
    const m = team.mods!.minutes!;
    if (m[p.id] != null) expect(m[p.id]).toBeGreaterThan(0);
  });

  it('cada mes: se queja quien juega menos de lo prometido y se motiva quien juega más', () => {
    const w = createWorld(104, 'T', 'r2', realDatabase());
    chooseClub(w, 'uni');
    const [a, b] = roster(w, 'uni').filter(x => !x.youth);
    a.contract!.role = 'titular'; a.stats.gp = 10; a.stats.min = 80; a.recentMin = [8, 6, 9, 7, 10]; a.morale = 70;
    b.squadRole = 'suplente'; b.stats.gp = 10; b.stats.min = 250; b.recentMin = [25, 26, 24, 27, 25]; b.morale = 60;
    w.date = '2026-11-01';
    contractsDaily(w);
    expect(a.morale).toBeLessThan(70);
    expect(b.morale).toBeGreaterThan(60);
    expect(w.news.some(n => n.title.includes(a.name))).toBe(true);
  });
});
