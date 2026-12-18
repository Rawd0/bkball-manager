// Base de datos real de la Liga Endesa 2026-27 (uso privado).
// Plantillas y estadísticas de acb.com (ver acb-2026-27/SOURCES.md). Los atributos se calculan aquí:
// base por posición, altura, edad y nivel del club, más un ajuste por estadísticas que pesa según los minutos jugados.
import { readFileSync } from 'node:fs';
import { overall } from '../engine/engine.js';
import { generatePlayer } from '../engine/generator.js';
import { Rng } from '../engine/rng.js';
import type { Attributes, Position } from '../engine/types.js';
import type { Nationality } from '../game/model.js';
import type { DatabaseFile, DbClub, DbPlayer } from './schema.js';

const DIR = new URL('./acb-2026-27/', import.meta.url);

function csv(name: string): Record<string, string>[] {
  const lines = readFileSync(new URL(name, DIR), 'utf8').trim().split(/\r?\n/);
  const head = lines[0].split(';');
  return lines.slice(1).map(l => {
    const cells = l.split(';');
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
  });
}

const POSITION: Record<string, Position> = { Base: 1, Escolta: 2, Alero: 3, 'Ala-pívot': 4, Pívot: 5 };

// Países de la UE (y del Espacio Económico Europeo) → comunitarios. El resto, extracomunitarios.
const EU = new Set(['Alemania', 'Austria', 'Bélgica', 'Bulgaria', 'Chequia', 'Chipre', 'Croacia', 'Dinamarca', 'Eslovaquia',
  'Eslovenia', 'Estonia', 'Finlandia', 'Francia', 'Grecia', 'Hungría', 'Irlanda', 'Italia', 'Letonia', 'Lituania',
  'Luxemburgo', 'Malta', 'Países Bajos', 'Polonia', 'Portugal', 'Rumanía', 'Suecia', 'Noruega', 'Islandia']);

export const nationality = (country: string): Nationality => (country === 'España' ? 'ESP' : EU.has(country) ? 'UE' : 'EXT');

export interface StatLine {
  gp: number; min: number; pts: number; t3m: number; t3a: number; t2m: number; t2a: number; ftm: number; fta: number;
  dreb: number; oreb: number; ast: number; stl: number; tov: number; blk: number; val: number;
}

// Valores típicos por 36 minutos según la posición: el ajuste mide la diferencia con lo esperado
const NORM: Record<string, Record<Position, number>> = {
  ast: { 1: 5.5, 2: 3.0, 3: 2.3, 4: 1.8, 5: 1.5 },
  oreb: { 1: 0.8, 2: 1.0, 3: 1.4, 4: 2.2, 5: 3.0 },
  dreb: { 1: 2.6, 2: 3.0, 3: 3.8, 4: 4.8, 5: 5.5 },
  blk: { 1: 0.1, 2: 0.15, 3: 0.3, 4: 0.5, 5: 1.0 },
  stl: { 1: 1.3, 2: 1.2, 3: 1.1, 4: 0.9, 5: 0.8 },
  t3a: { 1: 5.5, 2: 6.5, 3: 5.5, 4: 4, 5: 1 },
  t2a: { 1: 6, 2: 5.5, 3: 6, 4: 7, 5: 8 },
  tov: { 1: 2.6, 2: 2.0, 3: 1.8, 4: 1.7, 5: 1.9 },
};
const HEIGHT_MEAN: Record<Position, number> = { 1: 188, 2: 194, 3: 200, 4: 205, 5: 210 };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Atributos a partir de posición, altura, edad, nivel del club y estadísticas */
export function deriveAttributes(rng: Rng, pos: Position, heightCm: number, age: number, clubLevel: number, st?: StatLine): Attributes {
  // Rol dentro del equipo según minutos: un titular de 28 min está por encima de la media del club
  let level = clubLevel;
  if (st && st.gp > 0) level += clamp((st.min - 17) * 0.35, -6, 6);
  else if (age <= 20) level -= 7;
  else level -= 2;
  if (age <= 21) level -= 2;
  const a = generatePlayer(rng, pos, level).attrs;
  // Altura respecto a lo normal en su posición
  const dh = heightCm - HEIGHT_MEAN[pos];
  a.block += dh * 0.6; a.defReb += dh * 0.4; a.offReb += dh * 0.3; a.post += dh * 0.3; a.speed -= dh * 0.4;
  // Edad: experiencia arriba, físico abajo
  if (age > 24) { a.iq += Math.min(8, (age - 24) * 0.8); a.clutch += Math.min(6, (age - 24) * 0.6); }
  if (age >= 32) { const k = age - 31; a.speed -= k * 1.6; a.jumping -= k * 1.6; a.stamina -= k; }

  if (st && st.gp > 0 && st.min >= 3) {
    // Peso del ajuste: 0 sin minutos, hasta 0,7 con 250 minutos o más (las muestras de inicio de temporada son cortas)
    const w = Math.min(0.7, (st.gp * st.min) / 250 * 0.7);
    const p36 = (v: number) => (v / st.min) * 36;
    const total3a = st.t3a * st.gp, total2a = st.t2a * st.gp, totalFta = st.fta * st.gp;
    const pct3 = (st.t3m * st.gp + 0.34 * 15) / (total3a + 15);
    const pct2 = (st.t2m * st.gp + 0.53 * 20) / (total2a + 20);
    const pctFt = (st.ftm * st.gp + 0.75 * 15) / (totalFta + 15);
    const d: Partial<Record<keyof Attributes, number>> = {
      three: total3a >= 3 ? (pct3 - 0.34) * 180 + clamp((p36(st.t3a) - NORM.t3a[pos]) * 1.5, -6, 8) : 0,
      finishing: (pct2 - 0.53) * 120 + clamp((p36(st.t2a) - NORM.t2a[pos]) * 1.0, -5, 8),
      freeThrow: totalFta >= 2 ? (pctFt - 0.75) * 140 : 0,
      passing: (p36(st.ast) - NORM.ast[pos]) * 4.5,
      vision: (p36(st.ast) - NORM.ast[pos]) * 4.5,
      ballHandling: (p36(st.ast) - NORM.ast[pos]) * 3 - (p36(st.tov) - NORM.tov[pos]) * 3 + (p36(st.pts) - 14) * 0.3,
      steal: (p36(st.stl) - NORM.stl[pos]) * 12,
      block: (p36(st.blk) - NORM.blk[pos]) * 18,
      offReb: (p36(st.oreb) - NORM.oreb[pos]) * 7,
      defReb: (p36(st.dreb) - NORM.dreb[pos]) * 5,
      post: pos >= 4 ? (p36(st.t2a) - NORM.t2a[pos]) * 1.2 + (pct2 - 0.53) * 60 : 0,
    };
    d.midRange = ((d.three ?? 0) + (d.freeThrow ?? 0)) * 0.4;
    const eff = clamp((p36(st.val) - 12) * 0.9, -8, 10);
    for (const k of Object.keys(a) as (keyof Attributes)[]) {
      a[k] += w * (clamp(d[k] ?? 0, -15, 15) + eff * (k === 'iq' ? 1 : 0.45));
    }
  }
  for (const k of Object.keys(a) as (keyof Attributes)[]) a[k] = clamp(Math.round(a[k]), 1, 99);
  return a;
}

export function potentialFor(rng: Rng, ovr: number, age: number): number {
  const extra = age <= 20 ? rng.range(8, 22) : age <= 23 ? rng.range(3, 14) : age <= 26 ? rng.range(0, 6) : rng.range(0, 2);
  return Math.min(92, Math.round(ovr + extra));
}

/** Primera FEB 2026-27: los 18 inscritos (fuente en src/data/acb-2026-27/SOURCES.md). `level`: nivel estimado (la ACB va de 57 a 70) */
export const SECOND_DIVISION_REAL = [
  { name: 'Dreamland Gran Canaria', short: 'GCA', city: 'Las Palmas de Gran Canaria', color: '#f5c400', level: 56 },
  { name: 'Covirán Granada', short: 'GRA', city: 'Granada', color: '#8e1b3b', level: 55 },
  { name: 'Movistar Estudiantes', short: 'EST', city: 'Madrid', color: '#1b4f9c', level: 55 },
  { name: 'Súper Agropal Palencia', short: 'PAL', city: 'Palencia', color: '#6a1b9a', level: 54 },
  { name: 'Alimerka Oviedo', short: 'OVI', city: 'Oviedo', color: '#0057a8', level: 53 },
  { name: 'Flexicar Fuenlabrada', short: 'FUE', city: 'Fuenlabrada', color: '#ff6f00', level: 53 },
  { name: 'Hestia Menorca', short: 'MEN', city: 'Mahón', color: '#d71920', level: 52 },
  { name: 'Inveready Gipuzkoa', short: 'GBC', city: 'San Sebastián', color: '#1565c0', level: 52 },
  { name: 'HLA Alicante', short: 'ALI', city: 'Alicante', color: '#00838f', level: 52 },
  { name: 'Cloud.gal Ourense', short: 'OUR', city: 'Ourense', color: '#c62828', level: 51 },
  { name: 'Grupo Alega Cantabria', short: 'CAN', city: 'Torrelavega', color: '#0d47a1', level: 51 },
  { name: 'Grupo Ureta Tizona Burgos', short: 'TIZ', city: 'Burgos', color: '#37474f', level: 51 },
  { name: 'Fibwi Mallorca Palma', short: 'FMA', city: 'Palma', color: '#e65100', level: 50 },
  { name: 'Palmer Mallorca Palma', short: 'PMA', city: 'Palma', color: '#1e88e5', level: 50 },
  { name: 'Caja Rural Zamora', short: 'ZAM', city: 'Zamora', color: '#2e7d32', level: 50 },
  { name: 'Coto Córdoba', short: 'CCO', city: 'Córdoba', color: '#5d4037', level: 49 },
  { name: 'Insolac Caja 87', short: 'C87', city: 'Sevilla', color: '#ad1457', level: 49 },
  { name: 'Bueno Arenas Albacete Básket', short: 'ALB', city: 'Albacete', color: '#7b1fa2', level: 48 },
];

let cached: DatabaseFile | null = null;

export function realDatabase(): DatabaseFile {
  if (cached) return structuredClone(cached);
  const rng = new Rng(20262027);
  const clubs: DbClub[] = csv('clubs.csv').map(r => ({
    id: r.id, name: r.name, short: r.short, city: r.city, color: r.color, level: Number(r.level),
    arenaCapacity: Number(r.arena), arenaName: r.arenaName,
  }));
  const level = new Map(clubs.map(c => [c.id, c.level]));
  const statsRows = csv('stats.csv');
  const statFor = (club: string, name: string): StatLine | undefined => {
    const row = statsRows.find(s => s.club === club && s.name === name) ?? statsRows.find(s => s.name === name);
    if (!row) return undefined;
    const n = (k: string) => Number(row[k]) || 0;
    return { gp: n('gp'), min: n('min'), pts: n('pts'), t3m: n('t3m'), t3a: n('t3a'), t2m: n('t2m'), t2a: n('t2a'), ftm: n('ftm'),
      fta: n('fta'), dreb: n('dreb'), oreb: n('oreb'), ast: n('ast'), stl: n('stl'), tov: n('tov'), blk: n('blk'), val: n('val') };
  };
  const players: DbPlayer[] = csv('rosters.csv').map((r, i) => {
    const pos = POSITION[r.position] ?? 3;
    const heightCm = Math.round(Number(r.height) * 100);
    const age = Number(r.age);
    const attrs = deriveAttributes(rng, pos, heightCm, age, level.get(r.club) ?? 58, statFor(r.club, r.name));
    const nat = nationality(r.nationality);
    const p: DbPlayer = {
      id: `r${i + 1}`, clubId: r.club, name: r.name, position: pos, heightCm, age, nationality: nat, country: r.nationality,
      homegrown: nat === 'ESP', dorsal: Number(r.dorsal), attrs, potential: 0,
    };
    p.potential = potentialFor(rng, overall({ ...p, id: p.id, attrs }), age);
    return p;
  });
  cached = {
    format: 'bkball-db', version: 1, id: 'acb-2026-27',
    name: 'Liga Endesa 2026-27 (real)',
    description: 'Los 18 clubes y plantillas reales de la temporada 2026-27, con atributos calculados a partir de las estadísticas. Solo para uso privado.',
    season: 2026, real: true, clubs, players, secondDivision: SECOND_DIVISION_REAL,
  };
  return structuredClone(cached);
}
