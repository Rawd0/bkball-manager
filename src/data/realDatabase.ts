// Base de datos real de la Liga Endesa 2026-27 (uso privado).
// Plantillas y estadísticas de acb.com (ver acb-2026-27/SOURCES.md). Los atributos salen de las estadísticas de cada jugador
// en las últimas temporadas (attributes.ts); los que no tienen, de su posición, altura, edad y nivel del club.
import { readFileSync } from 'node:fs';
import { overall } from '../engine/engine.js';
import { Rng } from '../engine/rng.js';
import type { Attributes, Position } from '../engine/types.js';
import type { Nationality } from '../game/model.js';
import { deriveFromStats, pastSeasons, type Totals } from './attributes.js';
import { legacyDerive } from './legacyAttributes.js';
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

/** Pasa una línea de medias por partido a totales de temporada */
export const totalsOf = (st: StatLine, ago = 0): Totals => {
  const g = st.gp;
  return { ago, gp: g, min: st.min * g, pts: st.pts * g, t3m: st.t3m * g, t3a: st.t3a * g, t2m: st.t2m * g, t2a: st.t2a * g, ftm: st.ftm * g, fta: st.fta * g,
    oreb: st.oreb * g, dreb: st.dreb * g, ast: st.ast * g, stl: st.stl * g, tov: st.tov * g, blk: st.blk * g, val: st.val * g };
};

const SEASON = 2026;
/** Totales por temporada en la Liga Endesa: por referencia de plantilla (r1…) y, los que ya no están en la liga, por nombre */
export interface AcbHistory { byRef: Map<string, Totals[]>; byName: Map<string, Totals[]> }
let history: AcbHistory | null = null;
export function acbHistory(): AcbHistory {
  if (history) return history;
  history = { byRef: new Map(), byName: new Map() };
  for (const r of csv('history.csv')) {
    const n = (k: string) => Number(r[k]) || 0;
    const t: Totals = { ago: SEASON - Number(r.season), gp: n('gp'), min: n('min'), pts: n('pts'), t3m: n('t3m'), t3a: n('t3a'), t2m: n('t2m'), t2a: n('t2a'),
      ftm: n('ftm'), fta: n('fta'), oreb: n('oreb'), dreb: n('dreb'), ast: n('ast'), stl: n('stl'), tov: n('tov'), blk: n('blk'), val: n('val'),
      dunks: n('dunks'), pf: n('pf'), fd: n('fd') };
    const [map, key] = r.ref ? [history.byRef, r.ref] as const : [history.byName, nameKey(r.name)] as const;
    map.set(key, [...(map.get(key) ?? []), t]);
  }
  return history;
}
export const nameKey = (name: string) => name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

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
  // Nivel deportivo de cada club: ajustado para que, simulando la liga, los márgenes de victoria se parezcan a los reales
  const strength = new Map(csv('clubs.csv').map(r => [r.id, Number(r.strength) || Number(r.level)]));
  const { byRef } = acbHistory();
  const players: DbPlayer[] = csv('rosters.csv').map((r, i) => {
    const id = `r${i + 1}`;
    const pos = POSITION[r.position] ?? 3;
    const heightCm = Math.round(Number(r.height) * 100);
    const age = Number(r.age);
    const seasons = byRef.get(id) ?? [];
    const { attrs, tend } = deriveFromStats(r.name, pos, heightCm, age, strength.get(r.club) ?? 58, seasons);
    const past = pastSeasons(seasons, SEASON);
    const nat = nationality(r.nationality);
    const p: DbPlayer = {
      id, clubId: r.club, name: r.name, position: pos, heightCm, age, nationality: nat, country: r.nationality,
      homegrown: nat === 'ESP', dorsal: Number(r.dorsal), attrs, tend, potential: 0, ...(past.length ? { past } : {}),
    };
    p.potential = potentialFor(rng, overall({ ...p, id: p.id, attrs }), age);
    return p;
  });
  cached = {
    format: 'bkball-db', version: 1, id: 'acb-2026-27',
    name: 'Liga Endesa 2026-27 (real)',
    description: 'Los 18 clubes y plantillas reales de la temporada 2026-27, con atributos calculados a partir de sus estadísticas de las últimas cinco temporadas. Solo para uso privado.',
    season: 2026, real: true, attrsVersion: 2, clubs, players, secondDivision: SECOND_DIVISION_REAL,
  };
  return structuredClone(cached);
}

/** Atributos que tenía cada jugador de esta base antes de la versión 0.24 (por id) */
export function legacyAcbAttributes(): Map<string, Attributes> {
  const rng = new Rng(20262027);
  const level = new Map(csv('clubs.csv').map(r => [r.id, Number(r.level)]));
  const rows = csv('stats.csv');
  const out = new Map<string, Attributes>();
  csv('rosters.csv').forEach((r, i) => {
    const row = rows.find(s => s.club === r.club && s.name === r.name) ?? rows.find(s => s.name === r.name);
    const n = (k: string) => Number(row?.[k]) || 0;
    const st: StatLine | undefined = row && { gp: n('gp'), min: n('min'), pts: n('pts'), t3m: n('t3m'), t3a: n('t3a'), t2m: n('t2m'), t2a: n('t2a'), ftm: n('ftm'),
      fta: n('fta'), dreb: n('dreb'), oreb: n('oreb'), ast: n('ast'), stl: n('stl'), tov: n('tov'), blk: n('blk'), val: n('val') };
    const age = Number(r.age);
    out.set(`r${i + 1}`, legacyDerive(rng, POSITION[r.position] ?? 3, Math.round(Number(r.height) * 100), age, level.get(r.club) ?? 58, st));
    // El potencial también gastaba un número del generador
    rng.range(0, 1);
  });
  return out;
}
