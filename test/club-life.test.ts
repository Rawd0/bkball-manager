import { describe, expect, it } from 'vitest';
import { chooseClub } from '../src/game/game.js';
import { createWorld, licenseOf, roster } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { febOf, febPairs, febRound, febSummer, febTable } from '../src/game/feb.js';
import { signSponsor, sponsorAutoSign, sponsorBonuses, sponsorSummer } from '../src/game/sponsors.js';
import { natOptions, naturalizationDaily, startNaturalization } from '../src/game/naturalization.js';
import { juniorBetween, juniorDate } from '../src/game/junior.js';
import { capNaturalized } from '../src/game/career.js';

describe('Primera FEB', () => {
  it('calendario a doble vuelta: todos contra todos dos veces, una en casa y otra fuera', () => {
    const seen = new Map<string, number>();
    for (let r = 1; r <= 34; r++) {
      const pairs = febPairs(18, r);
      expect(pairs).toHaveLength(9);
      expect(new Set(pairs.flat()).size).toBe(18);
      for (const [a, b] of pairs) seen.set(`${a}-${b}`, (seen.get(`${a}-${b}`) ?? 0) + 1);
    }
    expect(seen.size).toBe(18 * 17);
    expect([...seen.values()].every(v => v === 1)).toBe(true);
  });

  it('temporada completa, Final Four y ascensos reales', () => {
    const w = createWorld(501, 'T', 'f1', realDatabase());
    const f = febOf(w);
    expect(f.clubs).toHaveLength(18);
    expect(f.clubs.some(c => c.name === 'Movistar Estudiantes')).toBe(true);
    for (let r = 1; r <= 34; r++) febRound(w, r);
    expect(febTable(f).every(r => r.gp === 34)).toBe(true);
    expect(f.champion).toBe(febTable(f)[0].short);
    expect(f.promoted).toHaveLength(2);
    expect(new Set(f.promoted).size).toBe(2);
    const up = febSummer(w, [{ name: 'Bajado A', short: 'BJA', city: 'X', color: '#000', level: 56 }, { name: 'Bajado B', short: 'BJB', city: 'Y', color: '#111', level: 55 }]);
    expect(up).toHaveLength(2);
    expect(f.clubs).toHaveLength(18);
    expect(f.clubs.some(c => c.short === 'BJA')).toBe(true);
    expect(f.table.every(r => r.gp === 0)).toBe(true);
    expect(f.past[0].promoted).toEqual(up.map(c => c.name));
  });
});

describe('patrocinio', () => {
  it('tres ofertas al elegir club; firmar fija el ingreso; primas y fin de contrato', () => {
    const w = createWorld(502, 'T', 'p1', realDatabase());
    chooseClub(w, 'uni');
    const c = w.clubs.uni;
    expect(w.sponsorOffers).toHaveLength(3);
    const [fijo, primas, largo] = w.sponsorOffers!;
    expect(fijo.fixed).toBeGreaterThan(primas.fixed);
    expect(largo.years).toBe(3);
    signSponsor(w, 1);
    expect(c.sponsorIncome).toBe(primas.fixed);
    expect(w.sponsorOffers).toHaveLength(0);
    const before = c.balance;
    const paid = sponsorBonuses(w, { playoffs: true, final: true, champ: false, cups: 1 });
    expect(paid).toBe(primas.bonus.playoffs + primas.bonus.final + primas.bonus.cup);
    expect(c.balance).toBeCloseTo(before + paid, 0);
    sponsorSummer(w); expect(c.sponsor?.yearsLeft).toBe(1);
    sponsorSummer(w); expect(c.sponsor).toBeUndefined();
  });

  it('si nadie elige, al empezar la liga se firma la de más dinero fijo', () => {
    const w = createWorld(503, 'T', 'p2', realDatabase());
    chooseClub(w, 'bil');
    const max = Math.max(...w.sponsorOffers!.map(o => o.fixed));
    sponsorAutoSign(w);
    expect(w.clubs.bil.sponsor?.fixed).toBe(max);
  });
});

describe('nacionalización y júnior', () => {
  it('residencia: hacen falta temporadas en España; al aprobarse deja de ser extracomunitario', () => {
    const w = createWorld(504, 'T', 'n1', realDatabase());
    chooseClub(w, 'rma');
    const p = roster(w, 'rma').find(x => licenseOf(x) === 'EXT')!;
    expect(p).toBeTruthy();
    p.country = 'Argentina';
    p.history = [];
    expect(natOptions(w, p).routes.residencia.ok).toBe(false);
    p.history = [{ season: 2025, teamShort: 'RMA', gp: 30, pts: 10, reb: 3, ast: 2, pir: 11 }];
    expect(natOptions(w, p).routes.residencia.ok).toBe(true);
    startNaturalization(w, p.id, 'residencia');
    expect(() => startNaturalization(w, p.id, 'residencia')).toThrow();
    p.natProcess!.chance = 1;
    w.date = p.natProcess!.until;
    naturalizationDaily(w);
    expect(p.passport).toBe(true);
    expect(licenseOf(p)).toBe('COM');
    expect(p.naturalized).toBe('España');
    const q = { ...p, id: 'x2' };
    expect(capNaturalized([p, q]).length).toBe(1);
  });

  it('Campeonato de España Júnior en mayo, con campeón y resultado de tu club', () => {
    const w = createWorld(505, 'T', 'j1', realDatabase());
    chooseClub(w, 'jov');
    const d = juniorDate(w.season);
    juniorBetween(w, '2027-05-01', d);
    const e = w.junior![0];
    expect(e.champion).toBeTruthy();
    expect(e.champion).not.toBe(e.runnerUp);
    expect(e.user?.games.length).toBeGreaterThanOrEqual(3);
    juniorBetween(w, '2027-05-01', d);   // no se juega dos veces
    expect(w.junior).toHaveLength(1);
  });
});
