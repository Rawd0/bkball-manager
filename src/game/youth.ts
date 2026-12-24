// Cantera, filial y cesiones.
// - Cada verano llegan juveniles a la cantera de cada club (más y mejores con buenas instalaciones y buen director).
// - La cantera y el filial no cuentan en la plantilla del primer equipo; sus jugadores progresan jugando en el filial.
// - Los jóvenes se pueden ceder a otro club de la liga para que jueguen minutos; vuelven al terminar la temporada.
import { rosterChanged, setAbroad, setTeam, setYouth } from './rosters.js';
import { overall } from '../engine/engine.js';
import type { Position } from '../engine/types.js';
import { ROSTER_MAX, type PlayerRecord, type World } from './model.js';
import { staffQuality } from './club.js';
import { logMove } from './moves.js';
import { addNews, autoStarters, createPlayerRecord, makeRng, roster, youthSquad } from './world.js';

export const YOUTH_MAX = 15;
export const LOAN_MAX_AGE = 23;

/** Juveniles nuevos de un club (verano) */
export function youthIntake(w: World): void {
  const rng = makeRng(w);
  for (const c of Object.values(w.clubs)) {
    const isUser = c.id === w.userClubId;
    const fac = c.facilities?.youth ?? 2;
    const dir = staffQuality(w, c.id, 'youth');
    const n = isUser ? 2 + Math.round(fac / 2 + rng.range(0, 1)) : 2;
    const names: string[] = [];
    for (let i = 0; i < n; i++) {
      if (youthSquad(w, c.id).length >= YOUTH_MAX) break;
      const pos = rng.int(1, 5) as Position;
      const p = createPlayerRecord(w, rng, pos, rng.range(34, 44) + fac, c.id, [16, 18]);
      p.nationality = 'ESP';
      p.homegrown = true;
      setYouth(p, true);
      const quality = 0.7 + fac * 0.06 + dir / 60;
      p.potential = Math.min(92, Math.round(overall(p) + rng.range(10, 30) * quality));
      p.contract = { salary: 15_000, years: 3 };
      w.players[p.id] = p; rosterChanged();
      names.push(`${p.name} (${p.age} años)`);
    }
    if (isUser && names.length) {
      addNews(w, 'info', 'Nuevos juveniles en la cantera', `Llegan ${names.join(', ')}. Los tienes en Cantera; los informes del director de cantera dicen cuánto prometen.`);
    }
  }
}

/** Verano (IA): suben los juveniles que ya están para el primer equipo; los que no llegan, salen a los 21 */
export function aiYouth(w: World): void {
  for (const c of Object.values(w.clubs)) {
    if (c.id === w.userClubId) continue;
    const first = roster(w, c.id).sort((a, b) => overall(b) - overall(a));
    const bar = overall(first[Math.min(9, first.length - 1)] ?? first[0]);
    for (const p of youthSquad(w, c.id)) {
      if (p.age >= 19 && (overall(p) >= bar - 2 || first.length < 12) && roster(w, c.id).length < ROSTER_MAX) setYouth(p, false);
      else if (p.age >= 21) { setYouth(p, false); setTeam(p, null); p.contract = null; }
    }
  }
}

function own(w: World, playerId: string): PlayerRecord {
  const p = w.players[playerId];
  if (!p || p.teamId !== w.userClubId) throw new Error('Ese jugador no es de tu club.');
  return p;
}

export function promote(w: World, playerId: string): string {
  const p = own(w, playerId);
  if (!p.youth) throw new Error(`${p.name} ya está en el primer equipo.`);
  if (roster(w, p.teamId!).length >= ROSTER_MAX) throw new Error(`El primer equipo ya tiene ${ROSTER_MAX} jugadores.`);
  setYouth(p, false);
  p.academy = p.teamId!;
  p.contract = { salary: Math.max(p.contract?.salary ?? 0, 30_000), years: Math.max(2, p.contract?.years ?? 2) };
  p.morale = Math.min(100, p.morale + 10);
  return `${p.name} sube al primer equipo con contrato de 30 mil € al año.`;
}

export function demote(w: World, playerId: string): string {
  const p = own(w, playerId);
  if (p.youth) throw new Error(`${p.name} ya está en la cantera.`);
  if (p.age > 21) throw new Error('Al filial solo pueden bajar jugadores de 21 años o menos.');
  if (youthSquad(w, p.teamId!).length >= YOUTH_MAX) throw new Error(`La cantera ya tiene ${YOUTH_MAX} jugadores.`);
  const c = w.clubs[p.teamId!];
  setYouth(p, true);
  c.starters = c.starters.filter(id => id !== p.id);
  if (c.starters.length < 5) c.starters = autoStarters(w, c.id);
  p.morale = Math.max(0, p.morale - 8);
  return `${p.name} baja al filial para jugar más minutos.`;
}

export function releaseYouth(w: World, playerId: string): string {
  const p = own(w, playerId);
  if (!p.youth) throw new Error('Desde aquí solo se da de baja a jugadores de la cantera.');
  setYouth(p, false);
  setTeam(p, null);
  p.contract = null;
  (w.knowledge ??= {})[p.id] = 100;
  return `${p.name} deja la cantera.`;
}

/** Clubes que aceptarían una cesión: necesitan sitio y que el jugador pueda jugar algo */
export function loanTargets(w: World, p: PlayerRecord): { id: string; name: string; accepts: boolean }[] {
  return Object.values(w.clubs).filter(c => c.id !== w.userClubId).map(c => {
    const list = roster(w, c.id).sort((a, b) => overall(b) - overall(a));
    const twelfth = list[Math.min(11, list.length - 1)];
    const accepts = list.length < 16 && (!twelfth || overall(p) >= overall(twelfth) - 4);
    return { id: c.id, name: c.name, accepts };
  }).sort((a, b) => Number(b.accepts) - Number(a.accepts) || a.name.localeCompare(b.name));
}

export function loanOut(w: World, playerId: string, clubId: string): string {
  const p = own(w, playerId);
  if (p.age > LOAN_MAX_AGE) throw new Error(`Solo se ceden jugadores de ${LOAN_MAX_AGE} años o menos.`);
  if (w.phase === 'playoffs') throw new Error('No se puede ceder durante los playoffs.');
  const dest = w.clubs[clubId];
  if (!dest) throw new Error('Club no encontrado.');
  const t = loanTargets(w, p).find(x => x.id === clubId);
  if (!t?.accepts) throw new Error(`${dest.name} no le ve sitio en su rotación.`);
  const from = w.userClubId!;
  const c = w.clubs[from];
  c.starters = c.starters.filter(id => id !== p.id);
  if (c.starters.length < 5) c.starters = autoStarters(w, from);
  logMove(w, p, { kind: 'cesion', from, to: clubId });
  p.loan = { from, until: w.season };
  setYouth(p, false);
  setTeam(p, clubId);
  (w.knowledge ??= {})[p.id] = 100;
  return `${p.name} se va cedido a ${dest.name} hasta final de temporada. Su sueldo lo paga ${dest.short}.`;
}

/** Verano: vuelven los cedidos (a la cantera si tienen 20 años o menos) */
export function returnLoans(w: World): void {
  for (const p of Object.values(w.players)) {
    if (!p.loan || p.loan.until >= w.season + 1) continue;
    const back = w.clubs[p.loan.from];
    if (back && p.teamId) {
      const c = w.clubs[p.teamId];
      if (c) c.starters = c.starters.filter(id => id !== p.id);
      setTeam(p, back.id);
      setYouth(p, p.age <= 20 && back.id === w.userClubId);
      if (c && c.id === w.userClubId) addNews(w, 'transfer', `Termina la cesión de ${p.name}`, `${p.name} vuelve a ${back.name}.`, { important: false });
      if (back.id === w.userClubId) addNews(w, 'transfer', `Vuelve de su cesión: ${p.name}`, `${p.name} regresa ${p.youth ? 'a la cantera' : 'al primer equipo'} tras ${p.stats.gp} partidos.`);
    }
    else if (p.teamId && w.foreign?.clubs[p.loan.from]) {
      // Cedido por un club extranjero: vuelve a su plantilla
      const c = w.clubs[p.teamId];
      if (c) c.starters = c.starters.filter(id => id !== p.id);
      if (p.teamId === w.userClubId) addNews(w, 'transfer', `Termina la cesión de ${p.name}`, `${p.name} vuelve a ${w.foreign.clubs[p.loan.from].name}.`, { important: false });
      setTeam(p, null);
      setAbroad(p, { clubId: p.loan.from });
    }
    delete p.loan;
  }
}

export function loanedOut(w: World): PlayerRecord[] {
  return Object.values(w.players).filter(p => p.loan?.from === w.userClubId);
}
