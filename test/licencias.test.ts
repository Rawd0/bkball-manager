import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { realAbroadPlayers } from '../src/data/europeReal.js';
import { reviseDatabase } from '../src/data/upgrade.js';
import { chooseClub } from '../src/game/game.js';
import { overall } from '../src/engine/engine.js';
import { makeOffer } from '../src/game/market.js';
import { migrate } from '../src/game/migrate.js';
import { maxNonEu } from '../src/game/moves.js';
import { negotiationView } from '../src/game/negotiation.js';
import { setTeam } from '../src/game/rosters.js';
import type { World } from '../src/game/model.js';
import { autoStarters, createWorld, licenseOf, matchTeam, roster } from '../src/game/world.js';

const named = (w: World, name: string) => Object.values(w.players).find(p => p.name === name)!;
const LIC: Record<string, string> = {
  'Yannick Nzosa': 'JFL', 'Melwin Pantzar': 'JFL', 'Nihad Djedovic': 'JFL', 'Edy Tavares': 'JFL', 'Dino Radoncic': 'JFL', 'Alberto Díaz': 'JFL',
  'Facu Campazzo': 'COM', 'Gabriel Deck': 'COM', 'Andrés Feliz': 'COM', 'Kendrick Perry': 'COM', 'Tyler Kalinoski': 'COM', 'Kobi Simmons': 'COM',
  'Kevin Knox': 'EXT', 'Pedro Souza': 'EXT', 'Nate Darling': 'EXT',
};

describe('licencia real de cada jugador', { timeout: 120_000 }, () => {
  it('de formación, comunitario o extracomunitario según la ACB, no por su nacionalidad', () => {
    const w = createWorld(71, 'T', 'l1', realDatabase());
    for (const [name, lic] of Object.entries(LIC)) expect(licenseOf(named(w, name)), name).toBe(lic);
    for (const c of Object.values(w.clubs).filter(x => (x.league ?? 'acb') === 'acb')) expect(roster(w, c.id).filter(p => licenseOf(p) === 'JFL').length, c.id).toBeGreaterThanOrEqual(4);
    expect(realAbroadPlayers().filter(p => p.formedIn === 'España').map(p => p.name).sort()).toEqual(['Mario Nakic', 'Oumar Ballo']);
  });

  it('un club con más extracomunitarios de los que caben los reparte: a la liga van dos como mucho', () => {
    const w = createWorld(72, 'T', 'l2', realDatabase());
    for (const id of ['bkn', 'rma']) {
      expect(roster(w, id).filter(p => licenseOf(p) === 'EXT').length).toBeGreaterThan(2);
      const ext = (ids: string[]) => ids.filter(x => licenseOf(w.players[x]) === 'EXT').length;
      expect(ext(autoStarters(w, id))).toBeLessThanOrEqual(2);
      // Aunque el quinteto lleve a todos los extracomunitarios
      const all = roster(w, id), five = [...all.filter(p => licenseOf(p) === 'EXT'), ...all.filter(p => licenseOf(p) !== 'EXT')].slice(0, 5).map(p => p.id);
      w.clubs[id].starters = five;
      const t = matchTeam(w, id, true);
      expect(ext(t.players.map(p => p.id))).toBeLessThanOrEqual(2);
      expect(new Set(t.starters).size).toBe(5);
      expect(t.starters.every(x => t.players.some(p => p.id === x))).toBe(true);
      expect(ext(matchTeam(w, id, false).starters)).toBe(ext(five));
    }
  });

  it('en la Liga Endesa se puede fichar a más de dos extracomunitarios; a cada partido de liga van dos y a los de Europa, todos', () => {
    const w = createWorld(74, 'T', 'l4', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni, ext = () => roster(w, 'uni').filter(p => licenseOf(p) === 'EXT');
    c.salaryBudget += 60_000_000; c.balance += 60_000_000; c.transferBudget = 20_000_000;
    // La plantilla real está llena: se hace hueco
    for (const p of roster(w, 'uni').filter(p => licenseOf(p) === 'COM').slice(0, 4)) { setTeam(p, null); p.contract = null; }
    expect(ext()).toHaveLength(2);
    const free = () => Object.values(w.players).filter(p => !p.teamId && !p.abroad && !p.youth && licenseOf(p) === 'EXT').sort((a, b) => overall(b) - overall(a));
    while (free().length < 2) { const p = roster(w, 'bkn').find(x => licenseOf(x) === 'EXT')!; setTeam(p, null); p.contract = null; }
    const [a, b] = free();
    expect(negotiationView(w, a.id)).toMatchObject({ blocker: null, notice: expect.stringMatching(/Ya tienes 2 extracomunitarios.*solo pueden ir 2/) });
    for (const p of [a, b]) { const r = makeOffer(w, 'uni', p.id, 6_000_000, 2); expect(r.ok, r.message).toBe(true); }
    expect(ext()).toHaveLength(4);
    const n = (q: boolean, five = c.starters) => { c.starters = five; const t = matchTeam(w, 'uni', q); expect(new Set(t.starters).size).toBe(5); return t.players.filter(p => licenseOf(w.players[p.id]) === 'EXT').length; };
    expect(n(true)).toBeLessThanOrEqual(2);
    // Con los cuatro de titulares, en Europa juegan todos y en liga se quedan en dos
    const five = [...ext(), roster(w, 'uni').find(p => licenseOf(p) === 'JFL')!].map(p => p.id);
    expect(n(false, five)).toBe(4);
    expect(n(true, five)).toBe(2);
    // Los clubes de la máquina: dos, o tres si juegan en Europa. En Primera FEB el tope es de la plantilla
    expect(['uni', 'val', 'cor', 'est'].map(id => maxNonEu(w, id))).toEqual([99, 3, 2, 2]);
  });

  it('las partidas y las bases anteriores se corrigen, sin tocar lo editado a mano', () => {
    const w = createWorld(73, 'T', 'l3', realDatabase());
    chooseClub(w, 'uni');
    // Como estaba antes: solo los españoles son de formación
    const old = (p: { nationality: string; homegrown: boolean; formedIn?: string; passport?: boolean }) => { p.homegrown = p.nationality === 'ESP'; delete p.formedIn; delete p.passport; };
    for (const p of Object.values(w.players)) if (/^r\d+$/.test(p.id)) old(p);
    named(w, 'Pedro Souza').passport = true;
    // Perry ocupaba plaza y a Knox se le suponía pasaporte: tienen que cambiarse el sitio
    named(w, 'Kevin Knox').passport = true;
    w.schema = 23;
    migrate(w);
    for (const [name, lic] of Object.entries(LIC)) expect(licenseOf(named(w, name)), name).toBe(lic);
    const n = w.news.find(x => x.title === 'Licencias corregidas en tu plantilla')!;
    expect(n.body).toMatch(/Yannick Nzosa/);
    expect(n.body).toMatch(/Kendrick Perry.*comunitario/);

    const db = realDatabase();
    delete db.licenses;
    for (const p of db.players) if (/^r\d+$/.test(p.id)) old(p);
    const hand = db.players.find(p => p.name === 'Edy Tavares')!, knox = db.players.find(p => p.name === 'Kevin Knox')!;
    knox.homegrown = true;
    const fixed = reviseDatabase(db);
    expect(fixed.players.find(p => p.id === hand.id)!.homegrown).toBe(true);
    expect(fixed.players.find(p => p.id === knox.id)!.homegrown).toBe(true);
    expect(fixed.players.find(p => p.name === 'Facu Campazzo')!.homegrown).toBe(false);
  });
});
