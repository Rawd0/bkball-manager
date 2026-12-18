import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { realDatabase } from '../src/data/realDatabase.js';
import { createWorld, roster } from '../src/game/world.js';
import { chooseClub } from '../src/game/game.js';
import { assignPortraits, photoKey, portraitIndex, portraitUrl } from '../src/game/portraits.js';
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
});
