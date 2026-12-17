// Crea una partida de ejemplo con datos (para desarrollar la interfaz sin jugar a mano).
// Uso: npm run demo -- [jornadas] [club]   (por defecto 12 jornadas con Unicaja)
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDatabase } from '../data/registry.js';
import { advance, chooseClub } from '../game/game.js';
import { createWorld } from '../game/world.js';
import { Storage } from '../server/storage.js';

const root = resolve(fileURLToPath(import.meta.url), '../../..');
const dataDir = process.env.DATA_DIR ?? join(root, 'data');
const rounds = Number(process.argv[2] ?? 12);
const club = process.argv[3] ?? 'uni';

const storage = new Storage(dataDir);
const w = createWorld(2026, 'Demo', `demo-${Date.now().toString(36)}`, loadDatabase('acb-2026-27', dataDir));
chooseClub(w, club);
for (let i = 0; i < rounds; i++) advance(w);
storage.save(w, `Demo — ${w.clubs[club].name}, jornada ${rounds}`);
console.log(`Partida de ejemplo creada en ${dataDir} (${w.clubs[club].name}, ${rounds} jornadas). Ábrela desde la pantalla de partidas.`);
