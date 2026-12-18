// Primera FEB simulada: 18 clubes, liga a doble vuelta al ritmo de la Liga Endesa (una jornada por jornada ACB),
// ascenso directo del primero y Final Four (2.º a 5.º) por la segunda plaza. Los resultados son rápidos, sin motor.
import type { World } from './model.js';
import { addNews, makeRng } from './world.js';

export interface FebClub { name: string; short: string; city: string; color: string; level: number }
export interface FebRow { short: string; gp: number; w: number; l: number; pf: number; pa: number }
export interface FebState {
  season: number;
  clubs: FebClub[];
  table: FebRow[];
  /** Jornadas ya jugadas */
  played: number[];
  /** Resultado de la temporada: campeón de liga y Final Four */
  champion?: string;
  finalFour?: { semis: [string, string, number, number][]; final: [string, string, number, number] };
  promoted?: string[];
  /** Temporadas anteriores (ascensos) */
  past: { season: number; champion: string; promoted: string[] }[];
}

const DEFAULT_LEVEL = 50;

/** Crea (o recupera) la Primera FEB de la temporada actual */
export function febOf(w: World): FebState {
  if (!w.feb) {
    w.feb = { season: w.season, clubs: [], table: [], played: [], past: [] };
    const rng = makeRng(w);
    w.feb.clubs = w.secondDivision.map(d => ({ name: d.name, short: d.short, city: d.city, color: d.color, level: d.level ?? Math.round(rng.range(DEFAULT_LEVEL - 3, DEFAULT_LEVEL + 3)) }));
    resetTable(w.feb);
  }
  return w.feb;
}

function resetTable(f: FebState) {
  f.table = f.clubs.map(c => ({ short: c.short, gp: 0, w: 0, l: 0, pf: 0, pa: 0 }));
  f.played = [];
  f.champion = undefined; f.finalFour = undefined; f.promoted = undefined;
}

/** Emparejamientos de una jornada (método del círculo; la segunda vuelta invierte la localía) */
export function febPairs(n: number, round: number): [number, number][] {
  const teams = n % 2 ? n + 1 : n;
  const rounds = teams - 1;
  const r = (round - 1) % rounds;
  const second = round > rounds;
  const idx = [0, ...Array.from({ length: teams - 1 }, (_, i) => ((i + r) % (teams - 1)) + 1)];
  const out: [number, number][] = [];
  for (let i = 0; i < teams / 2; i++) {
    let a = idx[i], b = idx[teams - 1 - i];
    if (a >= n || b >= n) continue;
    if ((i + r) % 2) [a, b] = [b, a];
    out.push(second ? [b, a] : [a, b]);
  }
  return out;
}

const totalRounds = (f: FebState) => 2 * ((f.clubs.length % 2 ? f.clubs.length + 1 : f.clubs.length) - 1);

function game(w: World, a: FebClub, b: FebClub, neutral = false): [number, number] {
  const rng = makeRng(w);
  const margin = (a.level - b.level) * 1.6 + (neutral ? 0 : 3) + rng.normal(0, 11);
  const total = rng.normal(158, 12);
  let h = Math.round((total + margin) / 2), v = Math.round((total - margin) / 2);
  if (h === v) { if (rng.chance(0.5)) h += rng.int(2, 8); else v += rng.int(2, 8); }
  return [h, v];
}

/** Se juega la jornada `round` de la Primera FEB (se llama con cada jornada de liga regular ACB) */
export function febRound(w: World, round: number): void {
  const f = febOf(w);
  if (f.played.includes(round) || round > totalRounds(f)) return;
  for (const [i, j] of febPairs(f.clubs.length, round)) {
    const a = f.clubs[i], b = f.clubs[j];
    const [h, v] = game(w, a, b);
    const ra = f.table.find(r => r.short === a.short)!, rb = f.table.find(r => r.short === b.short)!;
    ra.gp++; rb.gp++; ra.pf += h; ra.pa += v; rb.pf += v; rb.pa += h;
    if (h > v) { ra.w++; rb.l++; } else { rb.w++; ra.l++; }
  }
  f.played.push(round);
  if (f.played.length >= totalRounds(f) && !f.champion) finishFeb(w);
}

export function febTable(f: FebState): (FebRow & FebClub)[] {
  return f.table.map(r => ({ ...r, ...f.clubs.find(c => c.short === r.short)! }))
    .sort((a, b) => b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa));
}

/** Fin de la liga regular: sube el primero; del 2.º al 5.º, Final Four a partido único por la otra plaza */
function finishFeb(w: World) {
  const f = febOf(w);
  const t = febTable(f);
  f.champion = t[0].short;
  const [s2, s3, s4, s5] = t.slice(1, 5);
  const semi = (a: FebClub, b: FebClub): [string, string, number, number] => { const [x, y] = game(w, a, b, true); return [a.short, b.short, x, y]; };
  const sA = semi(s2, s5), sB = semi(s3, s4);
  const winner = (s: [string, string, number, number]) => f.clubs.find(c => c.short === (s[2] > s[3] ? s[0] : s[1]))!;
  const fin = semi(winner(sA), winner(sB));
  f.finalFour = { semis: [sA, sB], final: fin };
  f.promoted = [f.champion, fin[2] > fin[3] ? fin[0] : fin[1]];
  const name = (s: string) => f.clubs.find(c => c.short === s)!.name;
  addNews(w, 'info', `Primera FEB: ascienden ${name(f.promoted[0])} y ${name(f.promoted[1])}`,
    `${name(f.champion)} gana la liga regular y sube directamente. ${name(f.promoted[1])} gana la Final Four (${fin[2]}-${fin[3]} en la final). Jugarán la Liga Endesa la temporada que viene.`);
}

/** Verano: los dos ascendidos salen de la FEB y entran los descendidos de la ACB; nueva temporada */
export function febSummer(w: World, relegated: FebClub[]): FebClub[] {
  const f = febOf(w);
  // Por si la liga no llegó a completarse (partidas antiguas): se termina ahora
  const rounds = totalRounds(f);
  for (let r = 1; r <= rounds; r++) febRound(w, r);
  const up = (f.promoted ?? []).map(s => f.clubs.find(c => c.short === s)!).filter(Boolean);
  f.past.unshift({ season: f.season, champion: f.champion ?? '', promoted: up.map(c => c.name) });
  f.past = f.past.slice(0, 10);
  f.clubs = [...f.clubs.filter(c => !up.includes(c)), ...relegated];
  // El nivel se mueve un poco cada verano (proyectos que crecen o se desinflan)
  const rng = makeRng(w);
  for (const c of f.clubs) c.level = Math.max(44, Math.min(57, Math.round(c.level + rng.normal(0, 1.2))));
  f.season = w.season + 1;
  resetTable(f);
  w.secondDivision = f.clubs.map(c => ({ ...c }));
  return up;
}
