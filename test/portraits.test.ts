import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { realDatabase } from '../src/data/realDatabase.js';
import { createWorld, roster } from '../src/game/world.js';
import { chooseClub } from '../src/game/game.js';
import { assignPortraits, canChangePortrait, photoKey, portraitIndex, portraitOptions, portraitUrl, setPortrait } from '../src/game/portraits.js';
import { IMPORTS_EU, IMPORTS_EXT, NAMES } from '../src/engine/names.js';
import { knownCountry } from '../src/game/looks.js';
import { loadPortraitIndex, readSources } from '../src/server/portraits.js';

describe('retratos', { timeout: 60_000 }, () => {
  it('claves de foto', () => {
    expect(photoKey('Timothé Luwawu-Cabarrot')).toBe('timothe-luwawu-cabarrot');
    expect(photoKey('Nick Smith Jr.')).toBe('nick-smith-jr');
  });

  it('foto real si la hay; si no, uno del banco, estable y del club para la cantera', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bk-'));
    const real = join(dir, 'real'), gen = join(dir, 'gen');
    mkdirSync(real); mkdirSync(gen);
    writeFileSync(join(gen, 'manifest.json'), JSON.stringify({ version: 1, items: [
      { file: 'generic/0001.webp', club: null, age: 'adulto' }, { file: 'generic/0002.webp', club: null, age: 'joven' },
      { file: 'generic/0003.webp', club: null, age: 'veterano' }, { file: 'clubs/uni/0001.webp', club: 'uni', age: 'joven' },
    ] }));
    const w = createWorld(111, 'T', 'pt', realDatabase());
    chooseClub(w, 'uni');
    const star = roster(w, 'uni')[0];
    writeFileSync(join(real, `${photoKey(star.name)}.jpg`), 'x');
    writeFileSync(join(dir, 'sources.csv'), `key;name;club;url;source\n${star.name};${star.name};uni;https://example.org/a.jpg;oficial\nmal;mal;uni;http://x;\n`);
    loadPortraitIndex({ real, generated: gen, sources: join(dir, 'sources.csv') });
    expect(readSources(join(dir, 'sources.csv')).length).toBe(1);
    assignPortraits(w);
    expect(portraitUrl(w, star)).toBe(`/portraits/real/${photoKey(star.name)}.jpg`);
    const other = roster(w, 'rma')[0];
    const url = portraitUrl(w, other);
    expect(url).toMatch(/^\/portraits\/generated\/generic\//);
    other.teamId = 'uni';
    expect(portraitUrl(w, other)).toBe(url);
    const youth = Object.values(w.players).find(p => p.youth && p.teamId === 'uni');
    if (youth) expect(portraitUrl(w, youth)).toBe('/portraits/generated/clubs/uni/0001.webp');
    portraitIndex.real.clear(); portraitIndex.bank = null;
  });

  it('todos los países de los jugadores tienen su mezcla de aspectos', () => {
    const w = createWorld(112, 'T', 'pp', realDatabase());
    expect(Object.values(w.players).every(p => p.country)).toBe(true);
    const used = [...Object.values(w.players).map(p => p.country), ...Object.keys(NAMES), ...IMPORTS_EU.map(x => x[0]), ...IMPORTS_EXT.map(x => x[0])];
    expect([...new Set(used)].filter(c => c && !knownCountry(c))).toEqual([]);
  });

  it('el banco se reparte por país, edad y físico, sin repetir en un equipo, y cambia al envejecer', () => {
    loadPortraitIndex({ real: '/no-existe', generated: 'assets/portraits/generated', sources: '' });
    const w = createWorld(113, 'T', 'pr', realDatabase());
    chooseClub(w, 'uni');
    const all = Object.values(w.players), item = (p: { portrait?: string }) => portraitIndex.bank!.items.find(i => i.file === p.portrait)!;
    expect(all.every(p => p.portrait)).toBe(true);
    const share = (country: string, skin: string) => { const l = all.filter(p => p.country === country); return l.filter(p => item(p).skin === skin).length / l.length; };
    expect(share('Lituania', 'clara')).toBeGreaterThan(0.9);
    expect(share('Senegal', 'oscura')).toBeGreaterThan(0.75);
    expect(share('Francia', 'clara')).toBeGreaterThan(0.2);
    expect(share('Francia', 'oscura')).toBeGreaterThan(0.2);
    // La edad pega en casi todos
    expect(all.filter(p => p.age < item(p).years![0] - 3 || p.age > item(p).years![1] + 3).length / all.length).toBeLessThan(0.02);
    for (const id of Object.keys(w.clubs)) { const l = roster(w, id).map(p => p.portrait); expect(new Set(l).size, id).toBe(l.length); }
    // Siempre igual; con los años, otra cara del mismo aspecto
    const before = all.map(p => p.portrait);
    assignPortraits(w);
    expect(all.map(p => p.portrait)).toEqual(before);
    const kid = all.find(p => p.teamId === 'rma' && !p.youth && p.age <= 24)!, was = item(kid);
    kid.age = 35;
    assignPortraits(w);
    expect(kid.portrait).not.toBe(was.file);
    expect([item(kid).skin, item(kid).hair]).toEqual([was.skin, was.hair]);
    // Elegido a mano: ni la edad ni un reparto nuevo lo tocan, hasta volver al automático
    const other = portraitOptions(w, kid).find(i => i.file !== kid.portrait && !i.fits)!;
    setPortrait(w, kid, other.file);
    delete w.portraitRule;
    assignPortraits(w);
    expect(kid.portrait).toBe(other.file);
    expect(() => setPortrait(w, kid, 'clubs/uni/0001.webp')).toThrow();
    expect(() => setPortrait(w, kid, '../real/x.jpg')).toThrow();
    setPortrait(w, kid, null);
    expect(kid.portraitPicked).toBeUndefined();
    expect(portraitOptions(w, kid).find(i => i.file === kid.portrait)!.fits).toBe(true);
    // Con foto real no se cambia
    portraitIndex.real.set(photoKey(kid.name), 'x.jpg');
    expect(canChangePortrait(w, kid)).toBe(false);
    expect(() => setPortrait(w, kid, other.file)).toThrow(/foto real/);
    portraitIndex.real.clear();
    // Las partidas de antes se reparten otra vez al abrirlas
    delete w.portraitRule; for (const p of all) p.portrait = 'generic/0001.webp';
    assignPortraits(w);
    expect(new Set(all.map(p => p.portrait)).size).toBeGreaterThan(150);
    // Al completarse el banco: las caras muy repetidas se reparten y cada canterano lleva la de su club; los tuyos no cambian
    const club = w.userClubId!;
    w.portraitRule = 2;
    const mine = roster(w, club).filter(p => !p.youth), boys = all.filter(p => p.youth && p.teamId === 'man');
    boys.forEach((p, i) => { p.portrait = `generic/${String(i + 1).padStart(4, '0')}.webp`; });
    const twins = all.filter(p => p.teamId && p.teamId !== club && !p.youth && p.age >= 22 && p.age <= 29).slice(0, 12);
    for (const p of twins) p.portrait = 'generic/0004.webp';
    const faces = mine.map(p => p.portrait);
    assignPortraits(w);
    expect(mine.map(p => p.portrait)).toEqual(faces);
    expect(twins.filter(p => p.portrait === 'generic/0004.webp').length).toBeLessThanOrEqual(5);
    expect(boys.length).toBeGreaterThan(4);
    expect(boys.filter(p => p.portrait!.startsWith('clubs/man/')).length).toBeGreaterThanOrEqual(Math.min(12, boys.length - 2));
    portraitIndex.bank = null;
  });
});
