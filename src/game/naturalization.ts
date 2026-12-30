// Nacionalización de jugadores extracomunitarios del club del usuario. Solo en las partidas de España: en las demás ligas no hay límite de
// extracomunitarios (o es amplio) y el pasaporte no cambia el cupo de nacionales.
// Dos vías (simplificadas respecto a la ley):
// - Residencia: 2 temporadas en España para iberoamericanos (y Filipinas, Guinea Ecuatorial, Andorra, Portugal);
//   5 para el resto (la ley pide 10 años: se acorta para que tenga sentido en una partida). Casi siempre sale.
// - Carta de naturaleza: para jugadores de nivel que interesan a la Federación, sin esperar. Lenta e incierta.
// Al conseguirla, el jugador deja de ocupar plaza de extracomunitario y pasa a ser seleccionable por España
// (como nacionalizado: FIBA solo admite uno por convocatoria).
import { overall } from '../engine/engine.js';
import { countryOfLeague, inSpain } from './countries.js';
import type { PlayerRecord, World } from './model.js';
import { addDays } from './dates.js';
import { addFinance, addNews, makeRng } from './world.js';

export type NatRoute = 'residencia' | 'carta';
export interface NatProcess { route: NatRoute; started: string; until: string; chance: number }

const IBERO = new Set(['Argentina', 'Bolivia', 'Brasil', 'Chile', 'Colombia', 'Costa Rica', 'Cuba', 'Ecuador', 'El Salvador', 'Guatemala',
  'Honduras', 'México', 'Nicaragua', 'Panamá', 'Paraguay', 'Perú', 'Puerto Rico', 'República Dominicana', 'Rep. Dominicana',
  'Uruguay', 'Venezuela', 'Filipinas', 'Guinea Ecuatorial', 'Andorra', 'Portugal']);

export const ROUTES: Record<NatRoute, { label: string; days: number; cost: number }> = {
  residencia: { label: 'Por residencia', days: 150, cost: 15_000 },
  carta: { label: 'Carta de naturaleza', days: 240, cost: 40_000 },
};
export const CARTA_MIN = 74;

/** Temporadas jugadas en España (historial archivado más la actual) */
export function seasonsInSpain(p: PlayerRecord): number {
  return p.history.filter(h => h.teamShort !== '-' && countryOfLeague(h.league ?? 'acb') === 'esp').length + (p.teamId ? 1 : 0);
}

export function natOptions(w: World, p: PlayerRecord) {
  const ext = p.nationality === 'EXT' && !p.passport && !p.homegrown;
  const ibero = IBERO.has(p.country ?? '');
  const need = ibero ? 2 : 5;
  const years = seasonsInSpain(p);
  const failed = p.natFailed === w.season;
  const can = (ok: boolean, why: string) => ({ ok: ext && !p.natProcess && !failed && ok, why: ok ? '' : why });
  return {
    eligible: ext,
    process: p.natProcess ?? null,
    failed,
    routes: {
      residencia: { ...ROUTES.residencia, chance: 0.92, ...can(years >= need, `Necesita ${need} temporadas en España (lleva ${years}).`) },
      carta: { ...ROUTES.carta, chance: overall(p) >= 82 ? 0.6 : 0.4, ...can(overall(p) >= CARTA_MIN, 'La Federación solo la promueve para jugadores de nivel de selección.') },
    },
  };
}

export function startNaturalization(w: World, playerId: string, route: NatRoute): string {
  const p = w.players[playerId];
  if (!p || p.teamId !== w.userClubId) throw new Error('Ese jugador no es de tu club.');
  if (!inSpain(w)) throw new Error('En esta liga la nacionalidad no libera ninguna plaza.');
  const o = natOptions(w, p).routes[route];
  if (!o) throw new Error('Vía no válida.');
  if (!o.ok) throw new Error(o.why || 'No se puede iniciar el trámite ahora.');
  p.natProcess = { route, started: w.date, until: addDays(w.date, o.days), chance: o.chance };
  addFinance(w, w.userClubId!, `Trámite de nacionalidad de ${p.name}`, -o.cost);
  p.morale = Math.min(100, p.morale + 5);
  return `Empieza el trámite (${o.label.toLowerCase()}) de ${p.name}. Resolución hacia el ${p.natProcess.until.slice(8)}/${p.natProcess.until.slice(5, 7)}/${p.natProcess.until.slice(0, 4)}.`;
}

/** Resolución de los trámites vencidos (se llama cada día) */
export function naturalizationDaily(w: World): void {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    const n = p.natProcess;
    if (!n || n.until > w.date) continue;
    p.natProcess = undefined;
    const mine = p.teamId === w.userClubId;
    if (rng.chance(n.chance)) {
      p.passport = true;
      p.naturalized = 'España';
      p.morale = Math.min(100, p.morale + 8);
      if (mine) addNews(w, 'player', `${p.name} ya es español`, 'Aprobada su nacionalidad: deja de ocupar plaza de extracomunitario y es seleccionable por España.', { important: true, from: p.name });
    } else {
      p.natFailed = w.season;
      if (mine) addNews(w, 'player', `Denegada la nacionalidad de ${p.name}`, 'El trámite no ha salido. Se podrá volver a intentar la temporada que viene.', { from: p.name });
    }
  }
}
