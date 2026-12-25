// Simula muchos partidos y compara las medias con las reales de la Liga Endesa o de otra liga (--liga=feb, ita, ger, fra, gre o tur).
// Uso: npm run calibrate -- [número de vueltas completas] [semilla] [--ficticia] [--liga=feb]
//   Con la base real (por defecto) también enseña líderes, márgenes por equipo y reparto de minutos.
import { countryDatabase } from '../data/countryDatabase.js';
import { realDatabase } from '../data/realDatabase.js';
import { defaultTactic, generateLeague, overall, pir, simulateGame } from '../engine/index.js';
import type { PlayerLine, Team, TeamLine } from '../engine/types.js';
import { type LeagueId, LEAGUES } from '../game/leagues.js';
import { ACB_TARGETS, FEB_TARGETS, leagueTargets, REAL_LEADERS, statClubs } from './targets.js';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const fictional = process.argv.includes('--ficticia');
const liga = (process.argv.find(a => a.startsWith('--liga='))?.slice(7) ?? 'acb') as LeagueId;
const TARGETS = liga === 'feb' ? FEB_TARGETS : liga === 'acb' ? ACB_TARGETS : leagueTargets(liga);
const rounds = Number(args[0] ?? 3);
const seed = Number(args[1] ?? 2026);

/** Equipos de la base real: los 12 mejores y el quinteto por puestos */
function realTeams(): Team[] {
  const db = liga === 'acb' || liga === 'feb' ? realDatabase() : countryDatabase(liga);
  return db.clubs.filter(c => (c.league ?? 'acb') === liga).map(c => {
    const squad = db.players.filter(p => p.clubId === c.id).sort((a, b) => overall(b) - overall(a)).slice(0, 12);
    const starters: string[] = [];
    for (const pos of [1, 2, 3, 4, 5]) {
      const fit = (p: typeof squad[number]) => overall(p) - Math.abs(p.position - pos) * 12;
      starters.push(squad.filter(p => !starters.includes(p.id)).sort((a, b) => fit(b) - fit(a))[0].id);
    }
    return { id: c.id, name: c.name, short: c.short, players: squad, starters, tactic: defaultTactic() };
  });
}

const league = fictional ? generateLeague(seed) : realTeams();
const acc: Record<string, number> = {};
// En las demás ligas solo hay estadísticas de los clubes que no juegan la Euroliga ni la Eurocup: se miden los mismos (los puntos, todos)
const measured = liga === 'acb' || liga === 'feb' ? null : statClubs(liga);
let teamGames = 0, points = 0, measuredGames = 0, overtimes = 0, homeWins = 0, homeMargin = 0;
const margins: number[] = [];
const diff = new Map<string, number>();
interface Sum { name: string; team: string; gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; pir: number }
const people = new Map<string, Sum>();
const add = (k: string, v: number) => { acc[k] = (acc[k] ?? 0) + v; };

function collect(t: TeamLine, d: number) {
  const s = (k: keyof PlayerLine) => t.players.reduce((a, l) => a + (l[k] as number), 0);
  points += t.pts;
  if (!measured || measured.has(t.teamId)) {
    measuredGames++;
    add('poss', t.possessions);
    for (const k of ['fg3a', 'fg3m', 'fg2a', 'fg2m', 'fta', 'ftm', 'oreb', 'dreb', 'ast', 'tov', 'stl', 'blk', 'pf'] as const) add(k, s(k));
  }
  diff.set(t.teamId, (diff.get(t.teamId) ?? 0) + d);
  for (const l of t.players) {
    if (!l.seconds) continue;
    const p = people.get(l.playerId) ?? { name: l.name, team: t.teamId, gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pir: 0 };
    p.gp++; p.min += l.seconds / 60; p.pts += l.pts; p.reb += l.oreb + l.dreb; p.ast += l.ast; p.stl += l.stl; p.blk += l.blk; p.tov += l.tov; p.pir += pir(l);
    people.set(l.playerId, p);
  }
  teamGames++;
}

const start = Date.now();
let n = 0;
for (let r = 0; r < rounds; r++) for (const h of league) for (const a of league) {
  if (h === a) continue;
  const g = simulateGame(h, a, seed * 100_000 + n++, { events: false, style: LEAGUES[liga].style });
  const m = g.home.pts - g.away.pts;
  collect(g.home, m); collect(g.away, -m);
  if (g.periods > 4) overtimes++;
  if (m > 0) homeWins++;
  homeMargin += m;
  margins.push(Math.abs(m));
}
const ms = Date.now() - start;

const avg = (k: string) => acc[k] / measuredGames;
const sim: Record<string, number> = {
  pts: points / teamGames, poss: avg('poss'), fg3a: avg('fg3a'), fg3p: 100 * acc.fg3m / acc.fg3a, fg2a: avg('fg2a'), fg2p: 100 * acc.fg2m / acc.fg2a,
  fta: avg('fta'), ftp: 100 * acc.ftm / acc.fta, oreb: avg('oreb'), dreb: avg('dreb'), ast: avg('ast'),
  tov: avg('tov'), stl: avg('stl'), blk: avg('blk'), pf: avg('pf'),
};

console.log(`\nCalibración (${fictional ? 'liga ficticia' : LEAGUES[liga].name + ' real'}): ${n} partidos simulados en ${ms} ms (${(ms / n).toFixed(2)} ms/partido)\n`);
console.log('Estadística'.padEnd(26) + 'Simulado'.padStart(10) + 'Real'.padStart(10) + 'Dif.'.padStart(9) + '  Estado');
let ok = 0;
const keys = Object.keys(TARGETS);
for (const k of keys) {
  const t = TARGETS[k];
  const d = sim[k] - t.value;
  const inside = Math.abs(d) <= t.tolerance;
  if (inside) ok++;
  console.log(t.label.padEnd(26) + sim[k].toFixed(1).padStart(10) + t.value.toFixed(1).padStart(10)
    + ((d >= 0 ? '+' : '') + d.toFixed(1)).padStart(9) + '  ' + (inside ? 'OK' : 'AJUSTAR'));
}
margins.sort((a, b) => a - b);
const share = (f: (m: number) => boolean) => (100 * margins.filter(f).length / margins.length).toFixed(0);
console.log(`\n${ok}/${keys.length} dentro de tolerancia`);
console.log(`Eficiencia ofensiva: ${(100 * sim.pts / sim.poss).toFixed(1)} puntos por 100 posesiones`);
console.log(`Prórrogas: ${(100 * overtimes / n).toFixed(1)} % de los partidos`);
console.log(`Factor cancha: ${(100 * homeWins / n).toFixed(1)} % de victorias locales, ${(homeMargin / n).toFixed(1)} puntos de media`);
console.log(`Diferencia final: mediana ${margins[margins.length >> 1]}, ${share(m => m <= 5)} % de 5 o menos, ${share(m => m >= 20)} % de 20 o más`);
const list = [...people.values()].filter(p => p.gp >= n / league.length / 2);
if (!fictional && liga === 'acb') {
  console.log('\nLíderes por partido (simulado | real)');
  for (const [k, real] of Object.entries(REAL_LEADERS)) {
    const top = [...list].sort((a, b) => (b[k as 'pts'] / b.gp) - (a[k as 'pts'] / a.gp)).slice(0, 4);
    console.log(`  ${k.padEnd(4)} ${top.map(p => `${p.name.split(' ').slice(-1)[0]} ${(p[k as 'pts'] / p.gp).toFixed(1)}`).join(', ')} | ${real}`);
  }
  const mpg = list.map(p => p.min / p.gp);
  console.log('  minutos por jugador (<8, 8-14, 14-20, 20-25, 25-30, >30): '
    + [[0, 8], [8, 14], [14, 20], [20, 25], [25, 30], [30, 50]].map(([a, b]) => mpg.filter(x => x >= a && x < b).length).join(' ') + ' | real: 4 32 83 74 9 0');
}
console.log('\nMargen medio por equipo: ' + [...diff].map(([id, d]) => [id, d / ((n * 2) / league.length)] as const).sort((a, b) => b[1] - a[1])
  .map(([id, d]) => `${id} ${d >= 0 ? '+' : ''}${d.toFixed(1)}`).join('  '));
