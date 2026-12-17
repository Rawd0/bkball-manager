// Simula muchos partidos de una liga ficticia y compara las medias con las reales.
// Uso: npm run calibrate -- [número de partidos] [semilla]
import { generateLeague, simulateGame } from '../engine/index.js';
import type { TeamLine } from '../engine/types.js';
import { ACB_TARGETS } from './targets.js';

const n = Number(process.argv[2] ?? 2000);
const seed = Number(process.argv[3] ?? 2026);
const league = generateLeague(seed);

const acc: Record<string, number> = {};
let teamGames = 0;
let overtimes = 0;
let homeWins = 0;
const margins: number[] = [];
const minutesTop: number[] = [];

const add = (k: string, v: number) => { acc[k] = (acc[k] ?? 0) + v; };

function collect(t: TeamLine) {
  const s = (k: keyof TeamLine['players'][number]) => t.players.reduce((a, l) => a + (l[k] as number), 0);
  add('pts', t.pts); add('poss', t.possessions);
  add('fg3a', s('fg3a')); add('fg3m', s('fg3m'));
  add('fg2a', s('fg2a')); add('fg2m', s('fg2m'));
  add('fta', s('fta')); add('ftm', s('ftm'));
  add('oreb', s('oreb')); add('dreb', s('dreb'));
  add('ast', s('ast')); add('tov', s('tov')); add('stl', s('stl')); add('blk', s('blk')); add('pf', s('pf'));
  minutesTop.push(Math.max(...t.players.map(l => l.seconds)) / 60);
  teamGames++;
}

const start = Date.now();
for (let i = 0; i < n; i++) {
  const h = league[i % league.length];
  const a = league[(i * 7 + 3 + Math.floor(i / league.length)) % league.length];
  if (h === a) continue;
  const g = simulateGame(h, a, seed * 100_000 + i, { events: false });
  collect(g.home); collect(g.away);
  if (g.periods > 4) overtimes++;
  if (g.home.pts > g.away.pts) homeWins++;
  margins.push(Math.abs(g.home.pts - g.away.pts));
}
const ms = Date.now() - start;

const avg = (k: string) => acc[k] / teamGames;
const sim: Record<string, number> = {
  pts: avg('pts'), poss: avg('poss'),
  fg3a: avg('fg3a'), fg3p: 100 * acc.fg3m / acc.fg3a,
  fg2a: avg('fg2a'), fg2p: 100 * acc.fg2m / acc.fg2a,
  fta: avg('fta'), ftp: 100 * acc.ftm / acc.fta,
  oreb: avg('oreb'), dreb: avg('dreb'), ast: avg('ast'),
  tov: avg('tov'), stl: avg('stl'), blk: avg('blk'), pf: avg('pf'),
};

console.log(`\nCalibración: ${teamGames / 2} partidos simulados en ${ms} ms (${(ms / (teamGames / 2)).toFixed(2)} ms/partido)\n`);
console.log('Estadística'.padEnd(26) + 'Simulado'.padStart(10) + 'Real'.padStart(10) + 'Dif.'.padStart(9) + '  Estado');
let ok = 0;
const keys = Object.keys(ACB_TARGETS);
for (const k of keys) {
  const t = ACB_TARGETS[k];
  const d = sim[k] - t.value;
  const inside = Math.abs(d) <= t.tolerance;
  if (inside) ok++;
  console.log(t.label.padEnd(26) + sim[k].toFixed(1).padStart(10) + t.value.toFixed(1).padStart(10)
    + ((d >= 0 ? '+' : '') + d.toFixed(1)).padStart(9) + '  ' + (inside ? 'OK' : 'AJUSTAR'));
}
const ortg = 100 * sim.pts / sim.poss;
margins.sort((a, b) => a - b);
console.log(`\n${ok}/${keys.length} dentro de tolerancia`);
console.log(`Eficiencia ofensiva: ${ortg.toFixed(1)} puntos por 100 posesiones`);
console.log(`Prórrogas: ${(100 * overtimes / (teamGames / 2)).toFixed(1)}% de los partidos`);
console.log(`Victorias locales: ${(100 * homeWins / (teamGames / 2)).toFixed(1)}% (sin factor cancha todavía)`);
console.log(`Diferencia final mediana: ${margins[Math.floor(margins.length / 2)]} puntos`);
console.log(`Minutos del jugador más usado por equipo: ${(minutesTop.reduce((a, b) => a + b, 0) / minutesTop.length).toFixed(1)} de media`);
