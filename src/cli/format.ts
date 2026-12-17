// Utilidades para mostrar resultados en consola.
import { pir } from '../engine/engine.js';
import type { GameResult, TeamLine } from '../engine/types.js';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const pad = (v: string | number, n: number) => String(v).padStart(n);
const padR = (v: string, n: number) => v.length > n ? v.slice(0, n - 1) + '.' : v.padEnd(n);

export function boxScore(t: TeamLine): string {
  const rows: string[] = [];
  rows.push(`\n${t.name} — ${t.pts} puntos (${t.quarters.join(' / ')})`);
  rows.push(`${padR('Jugador', 22)} ${pad('MIN', 5)} ${pad('PTS', 4)} ${pad('T2', 6)} ${pad('T3', 6)} ${pad('TL', 6)} ${pad('RO', 3)} ${pad('RD', 3)} ${pad('AS', 3)} ${pad('BR', 3)} ${pad('BP', 3)} ${pad('TAP', 4)} ${pad('FC', 3)} ${pad('+/-', 4)} ${pad('VAL', 4)}`);
  const sorted = [...t.players].sort((a, b) => b.seconds - a.seconds);
  for (const l of sorted) {
    if (l.seconds === 0) { rows.push(`${padR((l.started ? '*' : ' ') + l.name, 22)}   no jugó`); continue; }
    rows.push(`${padR((l.started ? '*' : ' ') + l.name, 22)} ${pad(mmss(l.seconds), 5)} ${pad(l.pts, 4)} ${pad(`${l.fg2m}/${l.fg2a}`, 6)} ${pad(`${l.fg3m}/${l.fg3a}`, 6)} ${pad(`${l.ftm}/${l.fta}`, 6)} ${pad(l.oreb, 3)} ${pad(l.dreb, 3)} ${pad(l.ast, 3)} ${pad(l.stl, 3)} ${pad(l.tov, 3)} ${pad(l.blk, 4)} ${pad(l.pf, 3)} ${pad(l.plusMinus, 4)} ${pad(pir(l), 4)}`);
  }
  const sum = (k: keyof (typeof t.players)[number]) => t.players.reduce((s, l) => s + (l[k] as number), 0);
  rows.push(`${padR('Totales', 22)} ${pad('', 5)} ${pad(t.pts, 4)} ${pad(`${sum('fg2m')}/${sum('fg2a')}`, 6)} ${pad(`${sum('fg3m')}/${sum('fg3a')}`, 6)} ${pad(`${sum('ftm')}/${sum('fta')}`, 6)} ${pad(sum('oreb'), 3)} ${pad(sum('dreb'), 3)} ${pad(sum('ast'), 3)} ${pad(sum('stl'), 3)} ${pad(sum('tov'), 3)} ${pad(sum('blk'), 4)} ${pad(sum('pf'), 3)}`);
  rows.push(`Posesiones: ${t.possessions}`);
  return rows.join('\n');
}

export function playByPlay(g: GameResult, homeId: string): string {
  return g.events.map(e => {
    const q = e.period <= 4 ? `${e.period}C` : `PR${e.period - 4}`;
    const side = e.teamId === homeId ? 'L' : 'V';
    return `${q} ${mmss(e.clock).padStart(5)}  ${String(e.score[0]).padStart(3)}-${String(e.score[1]).padEnd(3)} [${side}] ${e.text}`;
  }).join('\n');
}
