// node --import tsx scripts/balance.ts [semilla] [vueltas]
// Para cada combinación se repiten rivales y semillas en pista neutral.
// Cada equipo se enfrenta a todos los demás con la orden como primer equipo.
import { defaultTactic, overall, simulateGame } from '../src/engine/index.js';
import { realDatabase } from '../src/data/realDatabase.js';

const seed = Number(process.argv[2] ?? 2026), rounds = Number(process.argv[3] ?? 1);
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(rounds) || rounds < 1) throw Error('Se requieren semilla entera y vueltas enteras positivas.');
const db = realDatabase();
const teams = db.clubs.filter(c => (c.league ?? 'acb') === 'acb').map(c => {
  const players = db.players.filter(p => p.clubId === c.id).sort((a, b) => overall(b) - overall(a)).slice(0, 12);
  const starters: string[] = [];
  for (let pos = 1; pos <= 5; pos++) {
    const fit = (p: typeof players[number]) => overall(p) - Math.abs(p.position - pos) * 12;
    starters.push(players.filter(p => !starters.includes(p.id)).sort((a, b) => fit(b) - fit(a))[0].id);
  }
  return { id: c.id, name: c.name, short: c.short, players, starters, tactic: defaultTactic() };
});

for (const [plan, focus, crash] of [['Balance', 0, false], ['Normal', 0.5, false], ['Carga', 1, false], ['Todos', 1, true]] as const) {
  let n = 0, wins = 0, margin = 0, second = 0, fast = 0;
  for (let r = 0; r < rounds; r++) for (const a of teams) for (const b of teams) {
    if (a === b) continue;
    const instructions = Object.fromEntries(a.players.map(p => [p.id, { crash }]));
    const g = simulateGame({ ...a, instructions, tactic: { ...a.tactic, offRebFocus: focus } },
      { ...b, tactic: { ...b.tactic, pace: 1 } }, seed + n++, { homeEdge: 0, events: false });
    wins += Number(g.home.pts > g.away.pts);
    margin += g.home.pts - g.away.pts;
    second += g.home.extra!.second;
    fast += g.away.extra!.fast;
  }
  const mean = (v: number) => +(v / n).toFixed(2);
  console.log({ plan, n, victoriasPct: mean(100 * wins), margen: mean(margin), puntosSegunda: mean(second), puntosContraataqueRival: mean(fast) });
}
