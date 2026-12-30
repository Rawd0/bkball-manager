// Paso de los atributos de versiones anteriores a la 0.24 a los nuevos: los jugadores reales, a los que salen de sus
// estadísticas de varias temporadas; los inventados, al perfil nuevo de su puesto con el mismo nivel. En los dos casos se
// conserva lo que cada uno ha cambiado desde entonces (progreso en la partida o retoques a mano en el editor).
import { ligaUPlayers } from './ligaU.js';
import { overall } from '../engine/engine.js';
import type { Attributes, Position, Tendencies } from '../engine/types.js';
import { realAbroadPlayers } from './europeReal.js';
import { convertLegacy, legacyOverall } from './legacyAttributes.js';
import { legacyAcbAttributes, nameKey, realDatabase } from './realDatabase.js';
import { fictionalLower } from './fictional.js';
import { febDatabase } from './febReal.js';
import { Rng } from '../engine/rng.js';
import type { DatabaseFile, DbPlayer, PastSeason } from './schema.js';

type AttrKey = keyof Attributes;
export interface Change { from: Attributes; to: Attributes; tend: Tendencies; past: PastSeason[] }
interface Person { id: string; name: string; position: Position; heightCm: number; attrs: Attributes; youth?: boolean }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Perfil antiguo y nuevo de los jugadores que vienen de la base real */
export function realChanges(people: Person[]): Map<string, Change> {
  const out = new Map<string, Change>();
  const old = legacyAcbAttributes();
  const acb = new Map(realDatabase().players.map(p => [p.id, p]));
  const abroad = new Map(realAbroadPlayers().map(p => [`${nameKey(p.name)}|${p.heightCm}`, p]));
  for (const p of people) {
    const r = acb.get(p.id);
    // Los de la Primera y la Segunda FEB llegaron con los atributos nuevos: no tienen perfil antiguo
    if (r && old.has(p.id) && nameKey(r.name) === nameKey(p.name)) { out.set(p.id, { from: old.get(p.id)!, to: r.attrs, tend: r.tend!, past: r.past ?? [] }); continue; }
    const e = abroad.get(`${nameKey(p.name)}|${p.heightCm}`);
    if (e && !p.youth) out.set(p.id, { from: e.legacy, to: e.attrs, tend: e.tend, past: e.past });
  }
  return out;
}

const moved = (cur: Attributes, c: Change): Attributes =>
  Object.fromEntries((Object.keys(cur) as AttrKey[]).map(k => [k, Math.round(clamp(cur[k] + c.to[k] - c.from[k], 1, 99) * 10) / 10])) as unknown as Attributes;

/** Atributos puestos al día de un jugador (con su cambio, si viene de la base real) */
export const upgraded = (position: Position, attrs: Attributes, c: Change | undefined) => (c ? moved(attrs, c) : convertLegacy(position, attrs));

/** Pone al día una base de datos personalizada hecha con una versión anterior (conserva lo editado a mano) */
export function reviseDatabase(db: DatabaseFile): DatabaseFile {
  return withLicenses(withFilials(withDivisions(reviseAttributes(db))));
}

type License = Pick<DbPlayer, 'homegrown' | 'formedIn' | 'passport' | 'country' | 'nationality'>;
/** Licencia real de un jugador de la Liga Endesa (por su referencia y su nombre) */
export function realLicense(p: { id: string; name: string }): License | null {
  licenses ??= new Map(realDatabase().players.filter(x => /^r\d+$/.test(x.id)).map(x => [x.id, x]));
  const d = licenses.get(p.id);
  return d && nameKey(d.name) === nameKey(p.name) ? d : null;
}
let licenses: Map<string, DbPlayer> | null = null;

/** Las bases reales hechas antes de la 0.43 daban por formados en España a los españoles y a nadie más. Lo retocado a mano no se toca */
function withLicenses(db: DatabaseFile): DatabaseFile {
  if (!db.real || (db.country && db.country !== 'esp') || db.licenses) return db;
  return { ...db, licenses: true, players: db.players.map(p => {
    const d = p.passport === undefined && !p.formedIn && p.homegrown === (p.nationality === 'ESP') ? realLicense(p) : null;
    return d ? { ...p, homegrown: d.homegrown, country: d.country, ...(d.formedIn ? { formedIn: d.formedIn } : {}), ...(d.passport !== undefined ? { passport: d.passport } : {}) } : p;
  }) };
}

/** Las bases reales hechas antes de la versión 0.31 no traían los filiales */
function withFilials(db: DatabaseFile): DatabaseFile {
  if (!db.real || db.players.some(p => p.youth)) return db;
  const clubs = new Set(db.clubs.map(c => c.id)), names = new Set(db.players.map(p => nameKey(p.name))), ids = new Set(db.players.map(p => p.id));
  return { ...db, players: [...db.players, ...ligaUPlayers().filter(p => clubs.has(p.clubId!) && !names.has(nameKey(p.name)) && !ids.has(p.id))] };
}

/** Las bases hechas antes de la versión 0.30 solo traían la primera división: se les añaden las de debajo */
export function withDivisions(db: DatabaseFile): DatabaseFile {
  if (db.clubs.some(c => c.league)) return db;
  const add = db.real ? febDatabase(new Rng(20262028)) : fictionalLower();
  // Un club que ya está en la base (por identificador o abreviatura) no se repite
  const ids = new Set(db.clubs.map(c => c.id)), shorts = new Set(db.clubs.map(c => c.short));
  const clubs = add.clubs.filter(c => !ids.has(c.id) && !shorts.has(c.short));
  if (clubs.filter(c => c.league === 'feb').length % 2) clubs.splice(clubs.findIndex(c => c.league === 'feb'), 1);
  const ok = new Set(clubs.map(c => c.id)), names = new Set(db.players.map(p => nameKey(p.name)));
  return { ...db, clubs: [...db.clubs, ...clubs], players: [...db.players, ...add.players.filter(p => ok.has(p.clubId!) && !names.has(nameKey(p.name)))], secondDivision: [] };
}

function reviseAttributes(db: DatabaseFile): DatabaseFile {
  if ((db.attrsVersion ?? 1) >= 2) return db;
  const list = realChanges(db.players);
  return {
    ...db, attrsVersion: 2,
    players: db.players.map(p => {
      const c = list.get(p.id), old = legacyOverall(p.position, p.attrs);
      const attrs = upgraded(p.position, p.attrs, c);
      const now = overall({ ...p, attrs });
      for (const k of Object.keys(attrs) as AttrKey[]) attrs[k] = Math.round(attrs[k]);
      return { ...p, attrs, ...(c ? { tend: { ...c.tend }, past: p.past ?? c.past } : {}), potential: Math.round(clamp(Math.max(now, p.potential + now - old), 1, 99)) };
    }),
  };
}
