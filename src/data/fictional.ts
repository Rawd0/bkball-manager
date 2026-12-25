// Base de datos ficticia (la de la versión 0.1) y regeneración de nombres para publicar sin derechos de imagen.
import { overall } from '../engine/engine.js';
import { generatePlayer, localName, resetNames } from '../engine/generator.js';
import { NAMES } from '../engine/names.js';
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

/** Segunda división ficticia: 18 clubes con liga propia */
export const FICTIONAL_SECOND: Omit<DbClub, 'arenaCapacity'>[] = ([
  ['elo', 'Ebro Logroño', 'ELO', 'Logroño', '#b71c1c', 55], ['dza', 'Duero Zamora', 'DZA', 'Zamora', '#4a148c', 54], ['csa', 'Cantábrico Santander', 'CSA', 'Santander', '#0d47a1', 54],
  ['mmc', 'Mar Menor Cartagena', 'MMC', 'Cartagena', '#006064', 53], ['mou', 'Miño Ourense', 'MOU', 'Ourense', '#1b5e20', 53], ['tsa', 'Tormes Salamanca', 'TSA', 'Salamanca', '#bf360c', 52],
  ['pll', 'Ponent Lleida', 'PLL', 'Lleida', '#263238', 52], ['hat', 'Huelva Atlántica', 'HAT', 'Huelva', '#01579b', 52], ['nou', 'Naranco Oviedo', 'NOU', 'Oviedo', '#1565c0', 51],
  ['dva', 'Carrión Palencia', 'CPA', 'Palencia', '#6a1b9a', 51], ['uss', 'Urumea Donostia', 'URU', 'San Sebastián', '#1976d2', 51], ['lac', 'Lucentum Playa', 'LUP', 'Alicante', '#00838f', 50],
  ['tpm', 'Tramuntana Palma', 'TPM', 'Palma', '#e65100', 50], ['mma', 'Menorca Tramuntana', 'MTR', 'Mahón', '#d32f2f', 50], ['omc', 'Omeya Córdoba', 'OMC', 'Córdoba', '#5d4037', 49],
  ['alb', 'Llanos Albacete', 'LAL', 'Albacete', '#7b1fa2', 49], ['msu', 'Madrid Sur', 'MSU', 'Fuenlabrada', '#ff6f00', 48], ['tca', 'Tajo Cáceres', 'TCA', 'Cáceres', '#2e7d32', 48],
] as const).map(([id, name, short, city, color, level]) => ({ id, league: 'feb' as const, name, short, city, color, level }));

/** Clubes ficticios de tercera: juegan la copa de la segunda división y de ellos salen los que ascienden */
export const FICTIONAL_POOL: Omit<DbClub, 'arenaCapacity'>[] = ([
  ['mel', 'Rusadir Melilla', 'RME', 'Melilla', '#1f4fa3'], ['cst', 'La Plana Castelló', 'LPC', 'Castellón', '#c8102e'], ['ibi', 'Pitiusas Ibiza', 'PIT', 'Ibiza', '#1d6fb8'], ['hue', 'Hoya de Huesca', 'HOH', 'Huesca', '#2e7d32'],
  ['tol', 'Imperial Toledo', 'IMT', 'Toledo', '#4a148c'], ['pfe', 'Bierzo Ponferrada', 'BPO', 'Ponferrada', '#01579b'], ['leo', 'Bernesga León', 'BLE', 'León', '#9e1b32'], ['jae', 'Olivares Jaén', 'OLJ', 'Jaén', '#558b2f'],
  ['alg', 'Estrecho Algeciras', 'EAL', 'Algeciras', '#c62828'], ['gan', 'La Safor Gandía', 'SAF', 'Gandía', '#f57c00'], ['bad', 'Guadiana Badajoz', 'GBA', 'Badajoz', '#37474f'], ['tgn', 'Tarraco Basket', 'TRC', 'Tarragona', '#1976d2'],
  ['pam', 'Arga Pamplona', 'ARG', 'Pamplona', '#b71c1c'], ['cua', 'Hoces de Cuenca', 'HCU', 'Cuenca', '#6d4c41'], ['cad', 'Bahía de Cádiz', 'BCA', 'Cádiz', '#fbc02d'], ['vig', 'Rías Vigo', 'RIV', 'Vigo', '#0277bd'],
] as const).map(([id, name, short, city, color], i) => ({ id, league: 'feb2' as const, name, short, city, color, level: 47 - Math.floor(i / 3) }));

const arenaFor = (level: number) => Math.max(1000, Math.round((5000 + (level - 50) * 450) / 100) * 100);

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
  // Las divisiones de abajo van aparte, con su propio generador: la primera no cambia
  const lower = fictionalLower(seed);
  return {
    format: 'bkball-db', version: 1, attrsVersion: 2, id: 'ficticia', name: 'Ligas ficticias',
    description: 'Dos divisiones con clubes y jugadores inventados. Sirve para partidas sin datos reales o para una versión pública.',
    season: 2026, real: false, clubs: [...clubs, ...lower.clubs], players: [...players, ...lower.players], secondDivision: [],
  };
}

/** Segunda división y clubes de tercera inventados, con sus plantillas */
export function fictionalLower(seed = 1): { clubs: DbClub[]; players: DbPlayer[] } {
  const rng = new Rng(seed * 31 + 17);
  const players: DbPlayer[] = [];
  const clubs: DbClub[] = [...FICTIONAL_SECOND, ...FICTIONAL_POOL].map(c => ({ ...c, arenaCapacity: arenaFor(c.level) }));
  const positions: Position[] = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 3, 4];
  let n = 0;
  for (const c of clubs) {
    // Nivel deportivo: unos puntos por debajo del tamaño del club, como en las ligas reales
    const base = c.level - (c.league === 'feb' ? 5 : 7);
    positions.forEach((pos, i) => {
      const tier = i < 5 ? 5 : i < 10 ? -1 : -7;
      const g = generatePlayer(rng, pos, base + tier + rng.normal(0, 3));
      if (i >= 10) g.age = rng.int(18, 21);
      const nat = nationalityFor(rng);
      const p: DbPlayer = { id: `g${++n}`, clubId: c.id, name: g.name, position: pos, heightCm: g.heightCm, age: g.age,
        nationality: nat, homegrown: nat === 'ESP' && rng.chance(0.9), attrs: g.attrs, potential: 0 };
      p.potential = potentialFor(rng, overall({ ...p }), p.age);
      players.push(p);
    });
  }
  return { clubs, players };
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
  // En otros países hay ciudades con cinco o seis clubes (Estambul, Atenas): más fórmulas y ninguna en castellano
  const ABROAD = ['Basket *', 'BC *', '* Basket', '* Stars', 'Racing *', '* United', 'Sporting *', '* Towers'];
  for (const c of out.clubs) {
    let name = db.country ? rng.pick(ABROAD).replace('*', c.city) : `${rng.pick(NICK)} ${c.city}`;
    if (db.country && used.has(name)) name = ABROAD.map(x => x.replace('*', c.city)).find(x => !used.has(x)) ?? name;
    if (used.has(name)) name = `${c.city} Basket ${used.size}`;
    used.add(name);
    c.name = name;
    c.arenaName = undefined;
  }
  for (const p of out.players) {
    // En las ligas de otros países, con un nombre de donde es cada uno
    if (db.country && p.country && NAMES[p.country]) p.name = localName(rng, p.country);
    else { p.name = generatePlayer(rng, p.position, 50).name; if (!db.country) p.country = undefined; }
  }
  out.secondDivision = [];
  out.id = `${db.id}-anonima`;
  out.name = `${db.name.replace(/\s*\(real\)/, '')} (nombres regenerados)`;
  out.description = 'Copia de la base de datos real con todos los nombres de jugadores y clubes regenerados.';
  out.real = false;
  return out;
}
