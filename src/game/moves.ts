// Inscripciones, plazos del mercado y registro de movimientos.
//
// Reglas tomadas de las Normas Internas de la ACB (temporada 2023/24, arts. 15 y 17) y de las Bases de Competición de Primera FEB 2026-27:
//  - Cada club puede inscribir a 20 jugadores por temporada. Los de su cantera no cuentan.
//  - Liga Endesa: empezada la liga, un jugador solo puede pasar de un club a otro si deja el suyo antes del 28 de febrero. Los agentes
//    libres y los que vienen de otra liga se pueden inscribir hasta los playoffs.
//  - Primera FEB: el 28 de febrero se cierran todas las inscripciones.
import { storyMove } from './stories.js';
import { clubComps, clubInfo } from './competitions.js';
import { defOf, leagueIdOf, mainLeague, stageOfClub } from './leagues.js';
import type { MarketMove, PlayerRecord, World } from './model.js';
import { overall } from '../engine/engine.js';
import { leagueMedian, licenseOf, nextId, nonEuCount, roster } from './world.js';

export const MAX_INSCRIPTIONS = 20;

/** Fichas de la plantilla que permite la liga de un club */
export const rosterMax = (w: World, clubId: string) => defOf(w.clubs[clubId]).rosterMax;
/**
 * Extracomunitarios que un club puede tener en la plantilla. En la Liga Endesa no hay tope (el de dos es por convocatoria): tú decides.
 * Los clubes de la máquina no pagan a quien no puede jugar: dos, o tres si juegan en Europa, donde no hay cupos.
 */
export const maxNonEu = (w: World, clubId: string): number => {
  const def = defOf(w.clubs[clubId]);
  if (!def.nonEuByMatch) return def.maxNonEu;
  return clubId === w.userClubId ? 99 : def.maxNonEu + (clubComps(w, clubId).some(c => ['EL', 'EC', 'BCL'].includes(c.id)) ? 1 : 0);
};
/** Aviso al fichar a otro extracomunitario con las plazas de la convocatoria ya ocupadas (null: no hace falta) */
export function nonEuNotice(w: World, clubId: string, p: PlayerRecord): string | null {
  const def = defOf(w.clubs[clubId]), n = nonEuCount(w, clubId);
  if (!def.nonEuByMatch || p.teamId === clubId || licenseOf(p) !== 'EXT' || n < def.maxNonEu) return null;
  return `Ya tienes ${n} extracomunitarios. Puedes ficharle, pero a cada partido de liga y copa solo pueden ir ${def.maxNonEu}; en Europa no hay límite.`;
}

/** ¿Le faltan jugadores de formación (o nacionales, fuera de España) para llenar el cupo de la convocatoria? */
export const shortOfLocals = (w: World, clubId: string, spare = 0) => roster(w, clubId).filter(p => p.homegrown).length < defOf(w.clubs[clubId]).minHomegrown + spare;

/** El cupo manda: con los justos, un club de la máquina no deja salir a otro de formación (o nacional) ni ficha a uno de fuera si le faltan */
export const localsTight = (w: World, clubId: string) => shortOfLocals(w, clubId, 1);

export const signingDeadline = (w: World) => `${w.season + 1}-02-28`;
export const DOMESTIC_CLOSED = 'Desde el 28 de febrero ya no se puede fichar a jugadores de otros clubes de la liga. Quedan los agentes libres y los que juegan en otras ligas.';

/** Por qué un club no puede inscribir ahora a un jugador (null: puede). Sin jugador, si el mercado está cerrado para todos */
export function windowClosed(w: World, clubId: string, p?: PlayerRecord): string | null {
  const def = defOf(w.clubs[clubId]);
  if (w.phase === 'offseason' || w.phase === 'preseason') return null;
  if (stageOfClub(w, clubId) !== 'regular') return 'El mercado está cerrado durante los playoffs.';
  if (w.date <= signingDeadline(w)) return null;
  if (def.deadline === 'todo') return `El plazo para inscribir jugadores en ${def.the} acabó el 28 de febrero: no se puede fichar a nadie hasta el verano.`;
  return p?.teamId && leagueIdOf(w, p.teamId) === def.id ? DOMESTIC_CLOSED : null;
}
export const canSign = (w: World, clubId: string, p?: PlayerRecord) => !windowClosed(w, clubId, p);

/** Nivel desde el que nadie baja a jugar a la segunda división. Según pasan los meses sin equipo, el listón sube un poco */
export function divisionBar(w: World, clubId: string): number {
  if (defOf(w.clubs[clubId]).tier === 1) return Infinity;
  const months = w.phase === 'regular' ? Math.max(0, (Date.parse(w.date) - Date.parse(`${w.season}-10-15`)) / (30 * 864e5)) : 0;
  return leagueMedian(w, mainLeague(w)) - 2 + Math.min(3, months);
}
/** Por qué un jugador no quiere jugar en la división de un club (null: le vale). A los veteranos y a los de la casa les cuesta menos */
export function refusesDivision(w: World, p: PlayerRecord, clubId: string): string | null {
  const bar = divisionBar(w, clubId), c = w.clubs[clubId];
  if (bar === Infinity) return null;
  const soft = (p.age >= 34 ? 4 : p.age >= 32 ? 2 : 0) + (p.academy === clubId || p.history.some(h => h.teamShort === c.short) ? 3 : 0);
  return overall(p) > bar + soft ? `${p.name} tiene nivel de primera división y no quiere jugar en ${defOf(c).the}.` : null;
}

/** Jugadores inscritos esta temporada (los de la cantera propia no cuentan) */
export function inscriptions(w: World, clubId: string): string[] {
  const c = w.clubs[clubId];
  if (!c) return [];
  if (!c.inscribed || c.inscribed.season !== w.season) c.inscribed = { season: w.season, ids: [] };
  // En pretemporada la lista aún no está cerrada: cuenta la plantilla con la que se empieza
  if (w.phase !== 'preseason' && w.phase !== 'offseason' && w.fixtures.some(f => f.result)) {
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
  storyMove(w, p, m);
  (w.moves ??= []).unshift({
    id: nextId(w, 'mv'), date: w.date, season: w.season, playerId: p.id, name: p.name, pos: p.position, age: p.age, ovr: Math.round(overall(p)),
    fromName: name(m.from), toName: name(m.to), ...m,
  });
  if (w.moves.length > 360) w.moves.length = 360;
}
