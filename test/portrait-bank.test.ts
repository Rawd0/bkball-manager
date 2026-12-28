// Comprueba el banco de retratos generados (si existe) y la lista de fuentes de fotos reales.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { realDatabase } from '../src/data/realDatabase.js';
import { FOREIGN_CLUBS } from '../src/data/europe.js';
import { LOOKS } from '../src/game/looks.js';
import { readSources } from '../src/server/portraits.js';

const DIR = 'assets/portraits/generated/';

describe('banco de retratos', () => {
  it('el manifiesto (si existe) apunta a archivos válidos y cubre todas las edades', () => {
    if (!existsSync(DIR + 'manifest.json')) return;
    const m = JSON.parse(readFileSync(DIR + 'manifest.json', 'utf8')) as { version: number; items: { file: string; club: string | null; age: string; build?: string; years?: number[]; skin?: string; hair?: string }[] };
    const clubs = new Set([...realDatabase().clubs.map(c => c.id), ...FOREIGN_CLUBS.map(c => c.id)]);
    const files = new Set<string>();
    for (const i of m.items) {
      expect(existsSync(DIR + i.file), i.file).toBe(true);
      expect(statSync(DIR + i.file).size, i.file).toBeLessThanOrEqual(60_000);
      expect(['joven', 'adulto', 'veterano']).toContain(i.age);
      if (i.build) expect(['exterior', 'alero', 'interior']).toContain(i.build);
      expect(i.years?.length, i.file).toBe(2);
      expect(i.years![0]).toBeLessThan(i.years![1]);
      expect(LOOKS, i.file).toContain(`${i.skin}-${i.hair}`);
      if (i.club) expect(clubs.has(i.club), i.club).toBe(true);
      expect(files.has(i.file)).toBe(false);
      files.add(i.file);
    }
    const generic = m.items.filter(i => !i.club);
    for (const age of ['joven', 'adulto', 'veterano']) expect(generic.some(i => i.age === age)).toBe(true);
  });

  it('las fuentes de fotos reales usan claves de jugadores reales', () => {
    const src = readSources('src/data/photos/sources.csv');
    if (!src.length) return;
    const keys = new Set(readFileSync('docs/retratos/jugadores.csv', 'utf8').trim().split('\n').slice(1).map(l => l.split(';')[0]));
    for (const s of src) expect(keys.has(s.key), s.key).toBe(true);
  });
});
