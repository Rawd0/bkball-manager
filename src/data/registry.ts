// Registro de bases de datos: las incluidas en el juego y las personalizadas (DATA_DIR/databases/*.json).
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { anonymizeDatabase, fictionalDatabase } from './fictional.js';
import { LEAGUES } from '../game/leagues.js';
import { countryDatabase, countryDbId, OTHER_COUNTRIES } from './countryDatabase.js';
import { realDatabase } from './realDatabase.js';
import type { DatabaseFile, DatabaseInfo } from './schema.js';
import { reviseDatabase } from './upgrade.js';

export const DEFAULT_DATABASE = 'acb-2026-27';

const BUILT_IN: Record<string, () => DatabaseFile> = {
  'acb-2026-27': realDatabase,
  ...Object.fromEntries(OTHER_COUNTRIES.map(c => [countryDbId(c), () => countryDatabase(c)])),
  'acb-2026-27-anonima': () => anonymizeDatabase(realDatabase()),
  ...Object.fromEntries(OTHER_COUNTRIES.map(c => [`${countryDbId(c)}-anonima`, () => anonymizeDatabase(countryDatabase(c))])),
  ficticia: () => fictionalDatabase(1),
};

const playable = (db: DatabaseFile): DatabaseInfo['leagues'] => Object.values(LEAGUES)
  .map(l => ({ id: l.id, name: l.name, tier: l.tier, clubs: db.clubs.filter(c => (c.league ?? 'acb') === l.id).length }))
  .filter(l => l.clubs).sort((a, b) => a.tier - b.tier).map(({ tier: _t, ...l }) => l);
const info = (db: DatabaseFile, source: DatabaseInfo['source']): DatabaseInfo => ({
  id: db.id, name: db.name, description: db.description, real: db.real, country: db.country ?? 'esp', leagues: playable(db), clubs: db.clubs.length, players: db.players.length, source,
});
let builtInInfo: DatabaseInfo[] | null = null;

function customDir(dataDir: string) {
  const dir = join(dataDir, 'databases');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function readCustom(dataDir: string): DatabaseFile[] {
  const dir = customDir(dataDir);
  const out: DatabaseFile[] = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    try {
      const db = JSON.parse(readFileSync(join(dir, f), 'utf8')) as DatabaseFile;
      if (db.format === 'bkball-db' && Array.isArray(db.clubs) && Array.isArray(db.players)) out.push(reviseDatabase(db));
    } catch { /* archivo inválido: se ignora */ }
  }
  return out;
}

export function listDatabases(dataDir: string): DatabaseInfo[] {
  builtInInfo ??= Object.values(BUILT_IN).map(f => info(f(), 'incluida'));
  return [...builtInInfo, ...readCustom(dataDir).map(db => info(db, 'personalizada'))];
}

export function loadDatabase(id: string, dataDir: string): DatabaseFile {
  if (BUILT_IN[id]) return BUILT_IN[id]();
  const custom = readCustom(dataDir).find(db => db.id === id);
  if (custom) return custom;
  throw new Error(`Base de datos "${id}" no encontrada.`);
}

export const customDatabaseDir = (dataDir: string) => (existsSync(dataDir) ? customDir(dataDir) : join(dataDir, 'databases'));
