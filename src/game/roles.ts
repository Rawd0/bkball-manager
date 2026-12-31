// Roles en la plantilla y reparto de minutos: cada jugador tiene un rol (el que le da el entrenador, el que se le
// prometió en el contrato o, si no, el que le corresponde por calidad). El asistente reparte la rotación según esos
// minutos y la moral depende de si se cumplen: por debajo se quejan; por encima se motivan.
import type { GameResult } from '../engine/types.js';
import type { ContractRole, PlayerRecord, World } from './model.js';
import { ROLE_INFO, expectedRole } from './negotiation.js';
import { addDays } from './dates.js';
import { has } from './personality.js';
import { addNews } from './world.js';

/** Rol con el que cuenta el jugador */
export function roleOf(w: World, p: PlayerRecord): ContractRole {
  if (!p.teamId) return 'suplente';
  return p.squadRole ?? p.contract?.role ?? expectedRole(w, p, p.teamId);
}

export const roleMinutes = (r: ContractRole) => ROLE_INFO[r].minutes;

/** El entrenador cambia el rol de un jugador de su plantilla (null = el que le corresponda) */
export function setSquadRole(w: World, playerId: string, role: ContractRole | null): { ok: boolean; message: string } {
  const p = w.players[playerId];
  if (!p || p.teamId !== w.userClubId) return { ok: false, message: 'Ese jugador no es de tu plantilla.' };
  if (role && !ROLE_INFO[role]) return { ok: false, message: 'Rol no válido.' };
  const before = roleOf(w, p);
  if (role) p.squadRole = role; else delete p.squadRole;
  const after = roleOf(w, p);
  const promised = p.contract?.role;
  const drop = ROLE_INFO[before].level - ROLE_INFO[after].level;
  // Repetir el papel que ya tiene no cambia nada: el disgusto (o la alegría) es uno por cambio
  if (!drop) return { ok: true, message: `${p.name}: ${ROLE_INFO[after].label.toLowerCase()}.` };
  // Subir y bajar el papel una y otra vez tampoco da moral gratis
  const recent = !!p.roleChanged && p.roleChanged > addDays(w.date, -21);
  p.roleChanged = w.date;
  if (drop > 0 && promised && ROLE_INFO[after].level < ROLE_INFO[promised].level) {
    // Bajarle del rol prometido es romper la promesa
    p.morale = Math.max(0, p.morale - (has(p, 'ambicioso') || has(p, 'conflictivo') ? 12 : 7));
    p.rapport = Math.max(0, p.rapport - 6);
    addNews(w, 'player', `${p.name} no entiende su nuevo papel`,
      `Firmó como ${ROLE_INFO[promised].label.toLowerCase()} y ahora le dices que será ${ROLE_INFO[after].label.toLowerCase()}. Su moral baja.`, { from: p.name });
    return { ok: true, message: `${p.name} pasa a ${ROLE_INFO[after].label.toLowerCase()}. No le ha sentado bien: se le prometió ser ${ROLE_INFO[promised].label.toLowerCase()}.` };
  }
  if (drop >= 1) {
    p.morale = Math.max(0, p.morale - (has(p, 'ambicioso') ? 6 : has(p, 'leal') || has(p, 'profesional') ? 1 : 3));
    return { ok: true, message: `${p.name} pasa a ${ROLE_INFO[after].label.toLowerCase()}. Le ha sentado algo mal.` };
  }
  if (drop <= -1) {
    if (recent) return { ok: true, message: `${p.name} pasa a ${ROLE_INFO[after].label.toLowerCase()}. Hace poco que le cambiaste el papel: espera a ver si esta vez va en serio.` };
    p.morale = Math.min(100, p.morale + (has(p, 'ambicioso') ? 6 : 3));
    return { ok: true, message: `${p.name} pasa a ${ROLE_INFO[after].label.toLowerCase()}. Está encantado con la confianza.` };
  }
  return { ok: true, message: `${p.name} pasa a ${ROLE_INFO[after].label.toLowerCase()}.` };
}

/** Minutos por partido de la temporada */
export const mpgOf = (p: PlayerRecord) => (p.stats.gp ? p.stats.min / p.stats.gp : 0);
/** Media de minutos de los últimos partidos (o de la temporada) */
export const recentMpg = (p: PlayerRecord) => (p.recentMin?.length ? p.recentMin.reduce((a, b) => a + b, 0) / p.recentMin.length : mpgOf(p));

/**
 * Minutos desde una fecha, en todas las competiciones oficiales. Los partidos en los que estaba sano y no jugó cuentan como cero;
 * los que se perdió lesionado, no cuentan.
 */
export function minutesSince(w: World, p: PlayerRecord, since: string): { games: number; injured: number; mpg: number } {
  let games = 0, injured = 0, total = 0;
  for (const f of w.fixtures) {
    if (!f.result?.gameId || f.comp === 'amistoso' || f.date <= since || (f.homeId !== p.teamId && f.awayId !== p.teamId)) continue;
    const box = w.games[f.result.gameId]?.box as GameResult | undefined;
    if (!box) continue;
    const line = (f.homeId === p.teamId ? box.home : box.away).players.find(l => l.playerId === p.id);
    if (!line?.seconds && (p.injuries ?? []).some(i => i.from <= f.date && (!i.to || i.to > f.date))) { injured++; continue; }
    games++; total += (line?.seconds ?? 0) / 60;
  }
  return { games, injured, mpg: games ? total / games : 0 };
}

/** Cumplimiento del rol: 'debajo' | 'cumple' | 'encima' */
export function roleStatus(w: World, p: PlayerRecord): 'debajo' | 'cumple' | 'encima' | 'sin datos' {
  if (!p.recentMin?.length && !p.stats.gp) return 'sin datos';
  const m = recentMpg(p);
  const t = roleMinutes(roleOf(w, p));
  return m < t - 4 ? 'debajo' : m > t + 4 ? 'encima' : 'cumple';
}
