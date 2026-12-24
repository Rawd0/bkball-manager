// Inscripciones, plazos del mercado y registro de movimientos.
//
// Reglas tomadas de las Normas Internas de la ACB (temporada 2023/24, arts. 15 y 17):
//  - Cada club puede inscribir a 20 jugadores por temporada. Los de su cantera no cuentan.
//  - Empezada la liga, un jugador solo puede pasar de un club ACB a otro si deja el suyo antes del 28 de febrero.
//  - Los agentes libres y los que vienen de otra liga se pueden inscribir hasta los playoffs.
import { clubInfo } from './competitions.js';
import type { MarketMove, PlayerRecord, World } from './model.js';
import { overall } from '../engine/engine.js';
import { nextId, roster } from './world.js';

export const MAX_INSCRIPTIONS = 20;

export const domesticDeadline = (w: World) => `${w.season + 1}-02-28`;
/** ¿Se puede fichar ahora a jugadores de otros clubes de la liga? */
export const domesticOpen = (w: World) => w.phase !== 'playoffs' && (w.phase !== 'regular' || w.date <= domesticDeadline(w));

/** Jugadores inscritos esta temporada (los de la cantera propia no cuentan) */
export function inscriptions(w: World, clubId: string): string[] {
  const c = w.clubs[clubId];
  if (!c) return [];
  if (!c.inscribed || c.inscribed.season !== w.season) c.inscribed = { season: w.season, ids: [] };
  // En pretemporada la lista aún no está cerrada: cuenta la plantilla con la que se empieza
  if (w.phase === 'regular' || w.phase === 'playoffs') {
    for (const p of roster(w, clubId)) if (p.academy !== clubId && !c.inscribed.ids.includes(p.id)) c.inscribed.ids.push(p.id);
  }
  return c.inscribed.ids;
}

export function canInscribe(w: World, clubId: string, playerId: string): boolean {
  const ids = inscriptions(w, clubId);
  return ids.includes(playerId) || ids.length < MAX_INSCRIPTIONS;
}

/** Apunta un movimiento (la interfaz los enseña en Mercado y en la ficha de cada club) */
export function logMove(w: World, p: PlayerRecord, m: Pick<MarketMove, 'kind'> & Partial<MarketMove> & { from: string | null; to: string | null }): void {
  const name = (id: string | null) => (id ? clubInfo(w, id).name : null);
  (w.moves ??= []).unshift({
    id: nextId(w, 'mv'), date: w.date, season: w.season, playerId: p.id, name: p.name, pos: p.position, age: p.age, ovr: Math.round(overall(p)),
    fromName: name(m.from), toName: name(m.to), ...m,
  });
  if (w.moves.length > 360) w.moves.length = 360;
}
