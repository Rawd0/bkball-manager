// Primera y Segunda FEB 2026-27: clubes y plantillas reales (uso privado). Fuentes en feb-2026-27/SOURCES.md.
// Los atributos se calculan como los de la Liga Endesa (attributes.ts): en Primera, con las estadísticas de la temporada; en
// Segunda, sin estadísticas, con el puesto, la altura, la edad y el nivel del club.
import { readFileSync } from 'node:fs';
import { overall } from '../engine/engine.js';
import type { Rng } from '../engine/rng.js';
import type { Position } from '../engine/types.js';
import { deriveFromStats, type Totals } from './attributes.js';
import { nameKey, nationality, potentialFor } from './realDatabase.js';
import type { DbClub, DbPlayer } from './schema.js';

const DIR = new URL('./feb-2026-27/', import.meta.url);
/** Fecha de referencia para las edades */
const REF = '2026-12-25';

function csv(name: string): Record<string, string>[] {
  const lines = readFileSync(new URL(name, DIR), 'utf8').trim().split(/\r?\n/);
  const head = lines[0].split(';');
  return lines.slice(1).filter(l => l.trim()).map(l => {
    const cells = l.split(';');
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? '').trim()]));
  });
}

/** Países con acuerdo de asociación con la Unión Europea (Cotonou): sus jugadores no ocupan plaza de extracomunitario */
export const COTONOU = new Set(['Angola', 'Antigua y Barbuda', 'Bahamas', 'Barbados', 'Benín', 'Burkina Faso', 'Cabo Verde', 'Camerún', 'Chad', 'Congo', 'Costa de Marfil',
  'Gabón', 'Gambia', 'Ghana', 'Guinea', 'Guinea Ecuatorial', 'Guinea-Bisáu', 'Haití', 'Jamaica', 'Kenia', 'Liberia', 'Mali', 'Mozambique', 'Nigeria',
  'RD del Congo', 'República Centroafricana', 'República Dominicana', 'Ruanda', 'San Cristóbal y Nieves', 'San Vicente y las Granadinas', 'Santa Lucía',
  'Senegal', 'Sierra Leona', 'Sudán del Sur', 'Togo', 'Trinidad y Tobago', 'Uganda', 'Zimbabue']);
// Países del Espacio Económico Europeo o con libre circulación que no están en la lista de la Liga Endesa
const FREE = new Set(['Suiza', 'Islandia', 'Noruega']);

const POSITION: Record<string, Position> = { Base: 1, Escolta: 2, Alero: 3, 'Ala-pívot': 4, Pívot: 5 };
const HEIGHT: Record<Position, number> = { 1: 187, 2: 193, 3: 199, 4: 204, 5: 208 };

const ageAt = (birth: string) => {
  const [y, m, d] = birth.split('-').map(Number), [ry, rm, rd] = REF.split('-').map(Number);
  return ry - y - (rm < m || (rm === m && rd < d) ? 1 : 0);
};

/** Sin estadísticas no se sabe qué papel tiene: se le supone uno (siempre el mismo) alrededor del nivel de su club, con más o menos margen */
function status(name: string, age: number, country: string, spread: number): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  const u = ((h >>> 0) % 1009) / 1009;
  const prime = age >= 24 && age <= 32 ? 2 : age >= 35 ? -2.5 : age <= 20 ? -9 : age <= 22 ? -4 : 0;
  return -1.5 + (u - 0.5) * spread + prime + (country === 'EE.UU.' ? 2.5 : 0);
}

const pair = (s: string) => s.split('/').map(Number) as [number, number];

/** Clubes (Primera con `league: 'feb'`, Segunda con `'feb2'`) y jugadores */
export function febDatabase(rng: Rng): { clubs: DbClub[]; players: DbPlayer[] } {
  const rows = csv('clubs.csv');
  const clubs: DbClub[] = rows.map(r => ({
    id: r.id, league: r.league as 'feb' | 'feb2', name: r.name, short: r.short, city: r.city, color: r.color, level: Number(r.level),
    arenaCapacity: Number(r.arena), arenaName: r.arenaName,
  }));
  const strength = new Map(rows.map(r => [r.id, Number(r.strength)]));
  const stats = new Map<string, Totals>();
  for (const s of csv('stats.csv')) {
    const [t2m, t2a] = pair(s.t2), [t3m, t3a] = pair(s.t3), [ftm, fta] = pair(s.ft), n = (k: string) => Number(s[k]) || 0;
    stats.set(`${s.club}|${nameKey(s.name)}`, { ago: 0, gp: n('gp'), min: n('min'), pts: n('pts'), t2m, t2a, t3m, t3a, ftm, fta, oreb: n('oreb'), dreb: n('reb') - n('oreb'),
      ast: n('ast'), stl: n('stl'), tov: n('tov'), blk: n('blk'), pf: n('pf'), val: n('val') });
  }
  const make = (r: Record<string, string>, id: string): DbPlayer => {
    const position = POSITION[r.position] ?? 3, heightCm = Number(r.height) || HEIGHT[position], age = ageAt(r.birth);
    const line = stats.get(`${r.club}|${nameKey(r.name)}`);
    const { attrs, tend } = deriveFromStats(r.name, position, heightCm, age, strength.get(r.club) ?? 46, line ? [line] : [], line && line.min >= 40 ? undefined : status(nameKey(r.name), age, r.nationality, id.startsWith('feb') ? 5 : 12));
    const nat = FREE.has(r.nationality) ? 'UE' : nationality(r.nationality);
    const p: DbPlayer = {
      id, clubId: r.club, name: r.name, position, heightCm, age, nationality: nat, country: r.nationality, homegrown: r.formed === '1',
      ...(nat === 'EXT' && COTONOU.has(r.nationality) ? { passport: true } : {}), ...(r.dorsal ? { dorsal: Number(r.dorsal) } : {}), attrs, tend, potential: 0,
    };
    p.potential = potentialFor(rng, overall({ ...p }), age);
    return p;
  };
  const players = [
    ...csv('rosters.csv').map((r, i) => make(r, `feb${i + 1}`)),
    ...csv('segunda.csv').map((r, i) => make(r, `seg${i + 1}`)),
  ];
  return { clubs, players };
}
