// Paso de los atributos de versiones anteriores a la 0.24 a los nuevos: los jugadores reales, a los que salen de sus
// estadísticas de varias temporadas; los inventados, al perfil nuevo de su puesto con el mismo nivel. En los dos casos se
// conserva lo que cada uno ha cambiado desde entonces (progreso en la partida o retoques a mano en el editor).
import { overall } from '../engine/engine.js';
import type { Attributes, Position, Tendencies } from '../engine/types.js';
import { realAbroadPlayers } from './europeReal.js';
import { convertLegacy, legacyOverall } from './legacyAttributes.js';
import { legacyAcbAttributes, nameKey, realDatabase } from './realDatabase.js';
import type { DatabaseFile, PastSeason } from './schema.js';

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
    if (r && nameKey(r.name) === nameKey(p.name)) { out.set(p.id, { from: old.get(p.id)!, to: r.attrs, tend: r.tend!, past: r.past ?? [] }); continue; }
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
