// Crea una partida de ejemplo con datos (para desarrollar la interfaz sin jugar a mano).
// Uso: npm run demo -- [jornadas] [club]   (por defecto 12 jornadas con Unicaja)
// La partida queda parada en el siguiente partido del usuario en directo, con unos minutos jugados,
// para poder diseñar también la pantalla de partido en directo.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDatabase } from '../data/registry.js';
import { advance, chooseClub } from '../game/game.js';
import { liveStep } from '../game/live.js';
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
// Algún lesionado y plan individual para que esas etiquetas se vean en la interfaz
const mine = Object.values(w.players).filter(p => p.teamId === club && !p.youth);
if (mine[3] && !mine[3].injury) mine[3].injury = { type: 'Esguince de tobillo', severity: 'leve', daysLeft: 9, total: 12 };
if (mine[6]) mine[6].plan = { focus: 'tiro', load: 'extra' };
for (let i = 0; i < 6 && !w.live; i++) advance(w, { live: true });
if (w.live) liveStep(w, 40);
storage.save(w, `Demo — ${w.clubs[club].name}, jornada ${rounds}`);
console.log(`Partida de ejemplo creada en ${dataDir} (${w.clubs[club].name}, ${rounds} jornadas). Ábrela desde la pantalla de partidas.`);
