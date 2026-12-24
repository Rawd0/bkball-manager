// Base de datos ficticia (la de la versión 0.1) y regeneración de nombres para publicar sin derechos de imagen.
import { overall } from '../engine/engine.js';
import { generatePlayer, resetNames } from '../engine/generator.js';
import { Rng } from '../engine/rng.js';
import type { Position } from '../engine/types.js';
import type { Nationality } from '../game/model.js';
import type { DatabaseFile, DbClub, DbPlayer } from './schema.js';

export const FICTIONAL_CLUBS: Omit<DbClub, 'arenaCapacity'>[] = [
  { id: 'rcb', name: 'Real Capital Basket', short: 'RCB', city: 'Madrid', color: '#5c3c92', level: 69 },
  { id: 'ccb', name: 'Ciutat Comtal BC', short: 'CCB', city: 'Barcelona', color: '#a3194b', level: 68 },
  { id: 'tur', name: 'Turia Basket', short: 'TUR', city: 'Valencia', color: '#f28c28', level: 66 },
  { id: 'ara', name: 'Araba Gasteiz', short: 'ARA', city: 'Vitoria', color: '#1f4ea3', level: 64 },
  { id: 'csb', name: 'Costa del Sol Basket', short: 'CSB', city: 'Málaga', color: '#2a8c4a', level: 64 },
  { id: 'tei', name: 'Teide Basket', short: 'TEI', city: 'Tenerife', color: '#ffd23f', level: 62 },
  { id: 'agc', name: 'Atlántico Gran Canaria', short: 'AGC', city: 'Las Palmas', color: '#f5c400', level: 62 },
  { id: 'mza', name: 'Mudéjar Zaragoza', short: 'MZA', city: 'Zaragoza', color: '#d7263d', level: 59 },
  { id: 'bvn', name: 'Badalona Verd-i-Negre', short: 'BVN', city: 'Badalona', color: '#0f7a3a', level: 59 },
  { id: 'hmu', name: 'Huerta Murcia', short: 'HMU', city: 'Murcia', color: '#c0392b', level: 59 },
  { id: 'rbi', name: 'Ría de Bilbao', short: 'RBI', city: 'Bilbao', color: '#111111', level: 57 },
  { id: 'alh', name: 'Alhambra Granada', short: 'ALH', city: 'Granada', color: '#8e1b3b', level: 56 },
  { id: 'bag', name: 'Bages Manresa', short: 'BAG', city: 'Manresa', color: '#2b6cb0', level: 56 },
  { id: 'ter', name: 'Ter Girona', short: 'TER', city: 'Girona', color: '#d62828', level: 55 },
  { id: 'cab', name: 'Castilla Burgos', short: 'CAB', city: 'Burgos', color: '#6a1b9a', level: 55 },
  { id: 'mlu', name: 'Muralla Lugo', short: 'MLU', city: 'Lugo', color: '#1565c0', level: 54 },
  { id: 'pva', name: 'Pisuerga Valladolid', short: 'PVA', city: 'Valladolid', color: '#7b1fa2', level: 53 },
  { id: 'gse', name: 'Guadalquivir Sevilla', short: 'GSE', city: 'Sevilla', color: '#e65100', level: 53 },
];

export const FICTIONAL_SECOND_DIVISION = [
  { name: 'Ebro Logroño', short: 'ELO', city: 'Logroño', color: '#b71c1c' },
  { name: 'Duero Zamora', short: 'DZA', city: 'Zamora', color: '#4a148c' },
  { name: 'Cantábrico Santander', short: 'CSA', city: 'Santander', color: '#0d47a1' },
  { name: 'Mar Menor Cartagena', short: 'MMC', city: 'Cartagena', color: '#006064' },
  { name: 'Miño Ourense', short: 'MOU', city: 'Ourense', color: '#1b5e20' },
  { name: 'Tormes Salamanca', short: 'TSA', city: 'Salamanca', color: '#bf360c' },
  { name: 'Ponent Lleida', short: 'PLL', city: 'Lleida', color: '#263238' },
  { name: 'Huelva Atlántica', short: 'HAT', city: 'Huelva', color: '#01579b' },
];

const arenaFor = (level: number) => Math.round((5000 + (level - 50) * 450) / 100) * 100;

function nationalityFor(rng: Rng): Nationality {
  const r = rng.next();
  return r < 0.45 ? 'ESP' : r < 0.72 ? 'UE' : 'EXT';
}

function potentialFor(rng: Rng, ovr: number, age: number): number {
  const extra = age <= 20 ? rng.range(6, 22) : age <= 23 ? rng.range(3, 14) : age <= 26 ? rng.range(0, 6) : rng.range(0, 2);
  return Math.min(92, Math.round(ovr + extra));
}

/** Liga ficticia generada (sin ningún nombre real) */
export function fictionalDatabase(seed = 1): DatabaseFile {
  resetNames();
  const rng = new Rng(seed);
  let n = 0;
  const players: DbPlayer[] = [];
  const clubs: DbClub[] = FICTIONAL_CLUBS.map(c => ({ ...c, level: c.level + rng.normal(0, 0.8), arenaCapacity: arenaFor(c.level) }));
  const positions: Position[] = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 3, 4, 1];
  for (const c of clubs) {
    positions.forEach((pos, i) => {
      const tier = i < 5 ? 5 : i < 10 ? -1 : -8;
      const base = generatePlayer(rng, pos, c.level + tier + rng.normal(0, 3));
      if (i >= 11) base.age = rng.int(18, 21);
      const nat = nationalityFor(rng);
      const p: DbPlayer = { id: `f${++n}`, clubId: c.id, name: base.name, position: pos, heightCm: base.heightCm, age: base.age,
        nationality: nat, homegrown: nat === 'ESP' && rng.chance(0.85), attrs: base.attrs, potential: 0 };
      p.potential = potentialFor(rng, overall({ ...p }), p.age);
      players.push(p);
    });
  }
  return {
    format: 'bkball-db', version: 1, attrsVersion: 2, id: 'ficticia', name: 'Liga ficticia',
    description: 'Clubes y jugadores inventados. Sirve para partidas sin datos reales o para una versión pública.',
    season: 2026, real: false, clubs, players, secondDivision: FICTIONAL_SECOND_DIVISION,
  };
}

/**
 * Regenera los nombres de una base de datos: jugadores con nombres inventados y clubes con nombres por ciudad.
 * Conserva atributos, edades, posiciones y plantillas. Es lo que se usaría para publicar el juego.
 */
export function anonymizeDatabase(db: DatabaseFile, seed = 7): DatabaseFile {
  resetNames();
  const rng = new Rng(seed);
  const out = structuredClone(db);
  const used = new Set<string>();
  const NICK = ['Basket', 'BC', 'Bàsquet', 'Club Baloncesto', 'Baloncesto'];
  for (const c of out.clubs) {
    let name = `${rng.pick(NICK)} ${c.city}`;
    if (used.has(name)) name = `${c.city} Basket ${used.size}`;
    used.add(name);
    c.name = name;
    c.arenaName = undefined;
  }
  for (const p of out.players) {
    p.name = generatePlayer(rng, p.position, 50).name;
    p.country = undefined;
  }
  out.secondDivision = FICTIONAL_SECOND_DIVISION;
  out.id = `${db.id}-anonima`;
  out.name = `${db.name.replace(/\s*\(real\)/, '')} (nombres regenerados)`;
  out.description = 'Copia de la base de datos real con todos los nombres de jugadores y clubes regenerados.';
  out.real = false;
  return out;
}
