// Crea una partida de ejemplo con datos (para desarrollar la interfaz sin jugar a mano).
// Uso: npm run demo -- [jornadas] [club]   (por defecto 12 jornadas con Unicaja)
// La partida queda parada en el siguiente partido del usuario en directo, con unos minutos jugados,
// para poder diseñar también la pantalla de partido en directo.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDatabase } from '../data/registry.js';
import { advance, advanceDay, chooseClub, confirmPrematch } from '../game/game.js';
import { liveStep } from '../game/live.js';
import { addNews, createWorld } from '../game/world.js';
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
// Un mensaje con decisión pendiente en el buzón
addNews(w, 'staff', `${mine[1]?.name ?? 'Un jugador'} está agotado`, 'Arrastra mucho cansancio. Propongo una semana de descanso activo.', {
  from: 'Preparador físico',
  decision: { type: 'rest', payload: { playerId: mine[1]?.id ?? '' }, options: [{ key: 'rest', label: 'Una semana de descanso activo' }, { key: 'keep', label: 'Que siga entrenando normal' }] },
});
// Partida 1: parada en la previa del siguiente partido
for (let i = 0; i < 30 && advanceDay(w, { live: true }).stop !== 'preview'; i++) { /* avanzar día a día */ }
storage.save(w, `Demo previa — ${w.clubs[club].name}`);
// Partida 2: el mismo partido en directo, con unos minutos jugados
const w2 = structuredClone(w);
w2.id = `${w.id}-directo`;
confirmPrematch(w2);
advanceDay(w2, { live: true });
if (w2.live) liveStep(w2, 40);
storage.save(w2, `Demo directo — ${w2.clubs[club].name}`);
console.log(`Partidas de ejemplo creadas en ${dataDir} («Demo previa» y «Demo directo», ${w.clubs[club].name}). Ábrelas desde la pantalla de partidas.`);
