// Editor de bases de datos: copias editables de las incluidas, guardado, importación y exportación.
// Las bases incluidas no se tocan; se edita siempre una copia en DATA_DIR/databases/<id>.json.
// Las partidas son independientes: una partida nueva copia la base al crearse y no cambia si luego se edita.
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { customDatabaseDir, listDatabases, loadDatabase } from '../data/registry.js';
import type { DatabaseFile, DbClub, DbPlayer } from '../data/schema.js';
import { COUNTRIES } from '../game/countries.js';
import { divisionName, type LeagueId, LEAGUES, type PoolId } from '../game/leagues.js';
import { reviseDatabase } from '../data/upgrade.js';
import { ATTR_KEYS } from '../engine/types.js';
import { PRESS_ADJUSTMENTS, pressRuleError } from '../data/acb-2026-27/press.js';

export const MIN_CLUBS = 10;
export const MAX_CLUBS = 24;
export const MIN_PLAYERS_PER_CLUB = 10;
/** Clubes de la división que no se juega (Segunda FEB, Serie A2…): de ahí salen los ascendidos */
export const MIN_POOL = 6;
export const MAX_POOL = 60;
/** Divisiones de una base, según su país. La última es la que no se juega: solo aporta clubes para los ascensos */
export function divisionsOf(db: Pick<DatabaseFile, 'country'>): { id: LeagueId | PoolId; name: string }[] {
  const main = COUNTRIES[db.country ?? 'esp'].league, ids: (LeagueId | PoolId)[] = [];
  for (let id: LeagueId | PoolId | undefined = main; id; id = id in LEAGUES ? LEAGUES[id as LeagueId].below : undefined) ids.push(id);
  return ids.map(id => ({ id, name: divisionName(id) }));
}

const slug = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'base';

/** Comprueba que la base se puede jugar; devuelve los problemas en castellano (vacío si está bien) */
export function validateDatabase(db: DatabaseFile): string[] {
  const errors: string[] = [];
  if (db.format !== 'bkball-db') errors.push('No es una base de datos de BKBALL MANAGER (falta format: "bkball-db").');
  if (!db.name?.trim()) errors.push('La base necesita un nombre.');
  if (!Number.isInteger(db.season) || db.season < 2000 || db.season > 2100) errors.push('La temporada debe ser un año (por ejemplo, 2026 para la 2026-27).');
  if (db.country && !(db.country in COUNTRIES)) return [...errors, 'El país de la base no es válido.'];
  const clubs = db.clubs ?? [], players = db.players ?? [], divisions = divisionsOf(db), pool = divisions.at(-1)!.id;
  for (const c of clubs) if (!divisions.some(d => d.id === (c.league ?? 'acb'))) errors.push(`${c.name || c.id}: división no válida.`);
  // Sin divisiones por debajo (bases hechas antes de la 0.30) se añaden solas al crear la partida
  const lower = clubs.some(c => c.league && c.league !== divisions[0].id);
  for (const d of divisions) {
    const n = clubs.filter(c => (c.league ?? 'acb') === d.id).length;
    if (d !== divisions[0] && !lower) continue;
    const [min, max] = d.id === pool ? [MIN_POOL, MAX_POOL] : [MIN_CLUBS, MAX_CLUBS];
    if (n < min || n > max) errors.push(`${d.name}: necesita entre ${min} y ${max} clubes (tiene ${n}).`);
    if (d.id !== pool && n % 2) errors.push(`${d.name}: el número de clubes debe ser par para el calendario (tiene ${n}).`);
  }
  const ids = new Set<string>(), shorts = new Set<string>();
  for (const c of clubs) {
    const who = c.name || c.id || 'un club';
    if (!/^(x-)?[a-z0-9]{2,8}$/.test(c.id ?? '')) errors.push(`${who}: el identificador debe tener de 2 a 8 letras minúsculas o números.`);
    if (ids.has(c.id)) errors.push(`Identificador de club repetido: ${c.id}.`);
    ids.add(c.id);
    if (!c.name?.trim()) errors.push(`El club ${c.id} no tiene nombre.`);
    if (!/^[A-ZÁÉÍÓÚÑ0-9]{2,4}$/.test(c.short ?? '')) errors.push(`${who}: la abreviatura debe tener de 2 a 4 letras mayúsculas.`);
    if (shorts.has(c.short)) errors.push(`Abreviatura repetida: ${c.short}.`);
    shorts.add(c.short);
    if (!/^#[0-9a-fA-F]{6}$/.test(c.color ?? '')) errors.push(`${who}: el color debe ser hexadecimal (#rrggbb).`);
    if (!(c.level >= 40 && c.level <= 75)) errors.push(`${who}: el nivel debe estar entre 40 y 75.`);
    if (!(c.arenaCapacity >= 500 && c.arenaCapacity <= 25000)) errors.push(`${who}: el aforo debe estar entre 500 y 25.000.`);
    // Los del filial no cuentan para el primer equipo
    const n = players.filter(p => p.clubId === c.id && !p.youth).length, need = c.league === pool ? 0 : MIN_PLAYERS_PER_CLUB;
    if (n < need) errors.push(`${who}: necesita al menos ${need} jugadores en el primer equipo (tiene ${n}).`);
  }
  const pids = new Set<string>();
  for (const p of players) {
    const who = p.name || p.id || 'un jugador';
    if (!p.id || pids.has(p.id)) errors.push(`${who}: identificador vacío o repetido.`);
    pids.add(p.id);
    if (!p.name?.trim()) errors.push(`Hay un jugador sin nombre (${p.id}).`);
    if (p.clubId !== null && !ids.has(p.clubId)) errors.push(`${who}: su club (${p.clubId}) no existe.`);
    if (![1, 2, 3, 4, 5].includes(p.position)) errors.push(`${who}: puesto no válido.`);
    if (!(p.age >= 15 && p.age <= 45)) errors.push(`${who}: edad fuera de rango (15–45).`);
    if (p.youth && p.age > 21) errors.push(`${who}: en el filial solo puede haber jugadores de 21 años o menos.`);
    if (!(p.heightCm >= 160 && p.heightCm <= 235)) errors.push(`${who}: altura fuera de rango (160–235 cm).`);
    if (!['ESP', 'UE', 'EXT'].includes(p.nationality)) errors.push(`${who}: nacionalidad no válida.`);
    for (const k of ATTR_KEYS) {
      const v = p.attrs?.[k];
      if (!(typeof v === 'number' && v >= 1 && v <= 100)) { errors.push(`${who}: el atributo ${k} debe estar entre 1 y 100.`); break; }
    }
    if (!(p.potential >= 1 && p.potential <= 100)) errors.push(`${who}: el potencial debe estar entre 1 y 100.`);
  }
  if (errors.length > 40) return [...errors.slice(0, 40), `… y ${errors.length - 40} problemas más.`];
  return errors;
}

const fileOf = (dataDir: string, id: string) => {
  const dir = customDatabaseDir(dataDir);
  mkdirSync(dir, { recursive: true });
  return join(dir, `${id}.json`);
};
const isCustom = (dataDir: string, id: string) => listDatabases(dataDir).some(d => d.id === id && d.source === 'personalizada');

function freeId(dataDir: string, base: string): string {
  const taken = new Set(listDatabases(dataDir).map(d => d.id));
  let id = slug(base), i = 2;
  while (taken.has(id)) id = `${slug(base)}-${i++}`;
  return id;
}

/** Copia editable de cualquier base (incluida o personalizada) */
export function duplicateDatabase(dataDir: string, fromId: string, name?: string): DatabaseFile {
  const src = loadDatabase(fromId, dataDir);
  const newName = (name?.trim() || `${src.name} (copia)`).slice(0, 80);
  const db: DatabaseFile = { ...structuredClone(src), id: freeId(dataDir, newName), name: newName };
  writeFileSync(fileOf(dataDir, db.id), JSON.stringify(db));
  return db;
}

export function saveDatabase(dataDir: string, id: string, db: DatabaseFile): { ok: boolean; errors: string[] } {
  if (!isCustom(dataDir, id)) throw new Error('Las bases incluidas no se pueden modificar: haz una copia.');
  db = { ...db, id, format: 'bkball-db', version: 1 };
  const errors = validateDatabase(db);
  // Se guarda aunque tenga problemas (para no perder trabajo); solo se puede jugar cuando está bien
  writeFileSync(fileOf(dataDir, id), JSON.stringify(db));
  return { ok: errors.length === 0, errors };
}

export function deleteDatabase(dataDir: string, id: string): void {
  if (!isCustom(dataDir, id)) throw new Error('Solo se pueden borrar las bases personalizadas.');
  const f = fileOf(dataDir, id);
  if (existsSync(f)) unlinkSync(f);
}

/** Importa un archivo exportado (o hecho a mano): siempre con un identificador nuevo para no pisar nada */
export function importDatabase(dataDir: string, raw: unknown): { db: DatabaseFile; errors: string[] } {
  const db = raw as DatabaseFile;
  if (!db || typeof db !== 'object' || db.format !== 'bkball-db' || !Array.isArray(db.clubs) || !Array.isArray(db.players)) {
    throw new Error('El archivo no es una base de datos de BKBALL MANAGER.');
  }
  let name = (db.name || 'Base importada').slice(0, 70);
  if (listDatabases(dataDir).some(d => d.name === name)) name = `${name} (importada)`;
  let out: DatabaseFile = { ...db, version: 1, id: freeId(dataDir, name), name, secondDivision: db.secondDivision ?? [] };
  const errors = validateDatabase(out);
  // Un archivo de una versión anterior pasa a la escala de atributos actual
  if (!errors.length) out = reviseDatabase(out);
  writeFileSync(fileOf(dataDir, out.id), JSON.stringify(out));
  return { db: out, errors };
}

/** Lo que el editor necesita saber del país de la base: sus divisiones, qué pide cada una y cómo se llama a los que cuentan para el cupo */
export interface DbRules { country: string; nationality: DbPlayer['nationality']; license: string; quota: string; divisions: { id: string; name: string; note: string; level: number; arena: number }[] }
export function rulesOf(db: Pick<DatabaseFile, 'country'>): DbRules {
  const c = COUNTRIES[db.country ?? 'esp'], list = divisionsOf(db);
  const full = `número par de clubes, entre ${MIN_CLUBS} y ${MAX_CLUBS}, con al menos ${MIN_PLAYERS_PER_CLUB} jugadores en cada primer equipo.`;
  return {
    country: c.name, nationality: c.nationality, license: c.license, quota: c.quota,
    divisions: list.map((d, i) => i === 0 ? { ...d, note: `La primera división se juega entera: ${full}`, level: 55, arena: 6000 }
      : i < list.length - 1 ? { ...d, note: `La segunda división se juega entera, igual que la primera: ${full}`, level: 51, arena: 4000 }
        : { ...d, level: 45, arena: 2500, note: d.id === 'feb2'
          ? `No juegan su liga en la partida: disputan la Copa España, se les puede fichar y suben tres cada verano. Hacen falta al menos ${MIN_POOL} clubes; si les faltan jugadores, se completan solos.`
          : `No juegan su liga en la partida y no necesitan jugadores: de aquí salen los que suben cada verano. Hacen falta al menos ${MIN_POOL} clubes.` }),
  };
}

export function readDatabase(dataDir: string, id: string): DatabaseFile & { editable: boolean; errors: string[]; rules: DbRules } {
  const db = loadDatabase(id, dataDir);
  return { ...db, editable: isCustom(dataDir, id), errors: validateDatabase(db), rules: rulesOf(db) };
}

/** Jugador nuevo con atributos medios para su puesto (para el editor) */
export function blankPlayer(id: string, clubId: string | null): DbPlayer {
  const attrs = Object.fromEntries(ATTR_KEYS.map(k => [k, 50])) as unknown as DbPlayer['attrs'];
  return { id, clubId, name: 'Jugador nuevo', position: 3, heightCm: 200, age: 24, nationality: 'ESP', country: 'España', homegrown: false, attrs, potential: 60 };
}
export const blankClub = (id: string): DbClub => ({ id, name: 'Club nuevo', short: 'NUE', city: '', color: '#2a8c4a', level: 55, arenaCapacity: 6000 });

// ---------- Revisión de prensa ----------
export type PressDecision = 'aceptada' | 'rechazada' | 'pendiente';
const pressKey = (a: { playerId: string; attr: string }) => `${a.playerId}:${a.attr}`;
const scale20 = (v: number) => Math.max(1, Math.min(20, Math.round(v / 5)));

/** Ajustes de prensa aplicables a esta base (los de jugadores que siguen en ella), con su estado */
export function pressProposals(dataDir: string, id: string) {
  const db = loadDatabase(id, dataDir);
  const review = db.pressReview ?? {};
  return PRESS_ADJUSTMENTS.filter(a => !pressRuleError(a)).flatMap(a => {
    const p = db.players.find(x => x.id === a.playerId);
    if (!p) return [];
    const status: PressDecision = review[pressKey(a)] ?? 'pendiente';
    const now = scale20(p.attrs[a.attr]);
    // Si está aceptada, el valor actual ya lleva el ajuste
    const before = status === 'aceptada' ? Math.max(1, Math.min(20, now - a.delta)) : now;
    return [{
      key: pressKey(a), playerId: p.id, name: p.name, realName: a.playerName, clubId: p.clubId, attr: a.attr, delta: a.delta,
      before, after: Math.max(1, Math.min(20, before + a.delta)), summary: a.summary, sources: a.sources, status,
    }];
  });
}

/** Acepta (aplica el ajuste), rechaza o deja pendiente; deshacer una aceptación devuelve el valor anterior */
export function decidePress(dataDir: string, id: string, key: string, decision: PressDecision) {
  if (!isCustom(dataDir, id)) throw new Error('Las bases incluidas no se modifican: haz una copia para revisar los ajustes.');
  if (!['aceptada', 'rechazada', 'pendiente'].includes(decision)) throw new Error('Decisión no válida.');
  const adj = PRESS_ADJUSTMENTS.find(a => pressKey(a) === key && !pressRuleError(a));
  if (!adj) throw new Error('Ese ajuste de prensa no existe.');
  const db = loadDatabase(id, dataDir);
  const p = db.players.find(x => x.id === adj.playerId);
  if (!p) throw new Error('Ese jugador ya no está en la base.');
  const review = { ...(db.pressReview ?? {}) };
  const was: PressDecision = review[key] ?? 'pendiente';
  const shift = (d: number) => { p.attrs[adj.attr] = Math.max(1, Math.min(100, p.attrs[adj.attr] + d * 5)); };
  if (was === 'aceptada' && decision !== 'aceptada') shift(-adj.delta);
  if (was !== 'aceptada' && decision === 'aceptada') shift(adj.delta);
  if (decision === 'pendiente') delete review[key]; else review[key] = decision;
  db.pressReview = review;
  writeFileSync(fileOf(dataDir, id), JSON.stringify(db));
  return pressProposals(dataDir, id);
}
