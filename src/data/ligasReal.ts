// Las ligas de Italia, Alemania, Francia, Grecia y Turquía 2026-27: clubes, plantillas y estadísticas reales (uso privado). Fuentes en
// ligas-2026-27/SOURCES.md. Los clubes que juegan la Euroliga o la Eurocup traen su plantilla de esas competiciones (europeReal.ts); el
// resto sale de aquí, con los atributos calculados igual que en la Liga Endesa (attributes.ts) a partir de lo que hace cada uno en su liga.
import { readFileSync } from 'node:fs';
import type { Position } from '../engine/types.js';
import type { LeagueId, PoolId } from '../game/leagues.js';
import type { Totals } from './attributes.js';
import { nameKey } from './realDatabase.js';

const DIR = new URL('./ligas-2026-27/', import.meta.url);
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

export interface LeagueClubDef {
  league: LeagueId | PoolId;
  id: string; name: string; short: string; city: string; color: string;
  /** Tamaño del club, en la escala de los de la Liga Endesa */
  level: number;
  arenaCapacity: number; arenaName: string;
  /** Nivel deportivo de su plantilla: ajustado para que, simulando la liga, los márgenes de victoria se parezcan a los reales */
  strength: number;
}

const club = (r: Record<string, string>): LeagueClubDef => ({
  league: r.league as LeagueId | PoolId, id: r.id, name: r.name, short: r.short, city: r.city, color: r.color, level: Number(r.level),
  arenaCapacity: Number(r.arena), arenaName: r.arenaName, strength: Number(r.strength) || Number(r.level),
});

let clubs: LeagueClubDef[] | null = null, lower: LeagueClubDef[] | null = null;
/** Los 80 clubes de las cinco primeras divisiones */
export const leagueClubList = (): LeagueClubDef[] => (clubs ??= csv('clubs.csv').map(club));
/** Clubes de sus segundas divisiones: no se juegan, pero de ahí salen los que ascienden */
export const lowerClubList = (): LeagueClubDef[] => (lower ??= csv('segunda.csv').map(club));

export interface LeagueRow {
  clubId: string; name: string; position: Position; heightCm: number; age: number; country: string;
  /** Formado en el país donde juega (cuenta para el cupo de nacionales) */
  formed: boolean;
  stats?: Totals;
}

const POSITION: Record<string, Position> = { PG: 1, SG: 2, SF: 3, PF: 4, C: 5 };

function ageOf(birth: string, age: string): number {
  if (!birth) return Number(age);
  if (/^\d{4}$/.test(birth)) return 2026 - Number(birth);
  const [y, m, d] = birth.split('-').map(Number), [ry, rm, rd] = REF.split('-').map(Number);
  return ry - y - (rm < m || (rm === m && rd < d) ? 1 : 0);
}

/**
 * Las fuentes no dan la valoración ni las faltas recibidas ni los tapones encajados. Las faltas recibidas se estiman por los tiros libres
 * (en la Liga Endesa, unas 1,3 por cada 40 minutos más 0,72 por tiro libre) y los tapones encajados, por los minutos.
 */
function rating(t: Omit<Totals, 'val' | 'ago'>): number {
  const drawn = 1.3 * (t.min / 40) + 0.72 * t.fta;
  return t.pts + t.oreb + t.dreb + t.ast + t.stl + t.blk + drawn - (t.t2a - t.t2m) - (t.t3a - t.t3m) - (t.fta - t.ftm) - t.tov - (t.pf ?? 0) - 0.4 * (t.min / 40);
}

let rows: LeagueRow[] | null = null;
/** Jugadores de los clubes que no están en la Euroliga ni en la Eurocup, con sus totales de liga */
export function leaguePlayers(): LeagueRow[] {
  if (rows) return rows;
  const stats = new Map<string, Totals>();
  for (const s of csv('stats.csv')) {
    const n = (k: string) => Number(s[k]) || 0;
    const t = { gp: n('gp'), min: n('min'), pts: n('pts'), t2m: n('t2m'), t2a: n('t2a'), t3m: n('t3m'), t3a: n('t3a'), ftm: n('ftm'), fta: n('fta'), oreb: n('oreb'), dreb: n('dreb'),
      ast: n('ast'), stl: n('stl'), tov: n('tov'), blk: n('blk'), pf: n('pf') };
    stats.set(`${s.club}|${nameKey(s.name)}`, { ago: 0, ...t, val: rating(t) });
  }
  rows = csv('rosters.csv').map(r => ({
    clubId: r.club, name: r.name, position: POSITION[r.position] ?? 3, heightCm: Number(r.height), age: ageOf(r.birth, r.age), country: r.country, formed: r.formed === '1',
    stats: stats.get(`${r.club}|${nameKey(r.name)}`),
  }));
  return rows;
}
