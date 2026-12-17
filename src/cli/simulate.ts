// Simula un partido y muestra play-by-play y estadísticas.
// Uso: npm run sim -- [semilla] [--sin-pbp]
import { generateTeam, Rng, simulateGame } from '../engine/index.js';
import { boxScore, playByPlay } from './format.js';

const args = process.argv.slice(2);
const seed = Number(args.find(a => /^\d+$/.test(a)) ?? Date.now() % 1_000_000);
const showPbp = !args.includes('--sin-pbp');

const rng = new Rng(seed);
const home = generateTeam(rng, 'Club Baloncesto Málaga', 'MAL', 64);
const away = generateTeam(rng, 'Club Baloncesto Bilbao', 'BIL', 58);

const game = simulateGame(home, away, seed, { events: showPbp });

if (showPbp) console.log(playByPlay(game, home.id));
console.log(`\n=== ${home.name} ${game.home.pts} - ${game.away.pts} ${away.name} ${game.periods > 4 ? `(${game.periods - 4} prórroga/s)` : ''} ===  semilla ${seed}`);
console.log(boxScore(game.home));
console.log(boxScore(game.away));
