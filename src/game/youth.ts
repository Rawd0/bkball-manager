// Cantera, filial y cesiones.
// - Cada verano llegan juveniles a la cantera de cada club (más y mejores con buenas instalaciones y buen director).
// - La cantera y el filial no cuentan en la plantilla del primer equipo; sus jugadores progresan jugando en el filial (filial.ts).
// - Los jóvenes se pueden ceder a otro club de la liga para que jueguen minutos; vuelven al terminar la temporada.
import { youthName } from '../engine/generator.js';
import { rosterChanged, setAbroad, setTeam, setYouth } from './rosters.js';
import { overall } from '../engine/engine.js';
import type { Rng } from '../engine/rng.js';
import type { Position } from '../engine/types.js';
import { countryOfGame, inSpain } from './countries.js';
import type { PlayerRecord, World } from './model.js';
import { activeLeagues, defOf, leagueOf, type LeagueId } from './leagues.js';
import { staffQuality } from './club.js';
import { canSign, logMove, rosterMax } from './moves.js';
import { addNews, autoStarters, createPlayerRecord, leagueMedian, licenseOf, makeRng, nameTaken, nonEuCount, roster, youthSquad } from './world.js';

export const YOUTH_MAX = 20;
export const LOAN_MAX_AGE = 23;

/**
 * Hasta dónde puede llegar un juvenil. El canterano medio no da para la liga (el jugador típico ronda el 70): uno de cada cuatro
 * o cinco llega a completar plantillas, uno de cada quince a ser titular y muy pocos a estrella. Las instalaciones y el director
 * de cantera mueven esas probabilidades.
 */
export function youthPotential(rng: { normal(m?: number, s?: number): number; chance(p: number): boolean; range(a: number, b: number): number }, ovr: number, facilities: number, director: number): number {
  const gifted = rng.chance(0.03 + facilities * 0.006) ? rng.range(8, 18) : 0;
  const pot = 56 + (facilities - 3) * 1.8 + (director - 10) * 0.4 + rng.normal(0, 9) + gifted;
  return Math.round(Math.min(90, Math.max(ovr + 4, pot)));
}

/**
 * Juvenil nuevo de un club. Con `filler`, uno de los que completan el filial: algo peor y con menos recorrido, para que las canteras
 * den los mismos profesionales tengan los jugadores que tengan.
 */
export function newYouth(w: World, clubId: string, filler = false, rng: Rng = makeRng(w), ages: [number, number] = [16, 18]): PlayerRecord {
  const c = w.clubs[clubId], fac = c.facilities?.youth ?? 2, low = defOf(c).tier > 1;
  // Al filial le faltan jugadores en algún puesto: que vengan de ese
  const have = youthSquad(w, clubId), count = (q: number) => have.filter(p => p.position === q).length;
  const pos = (filler ? [1, 2, 3, 4, 5].sort((x, y) => count(x) - count(y))[0] : rng.int(1, 5)) as Position;
  const p = createPlayerRecord(w, rng, pos, (low ? rng.range(28, 38) : rng.range(34, 44)) + fac - (filler ? 7 : 0), clubId, ages);
  if (filler) for (const k of Object.keys(p.attrs) as (keyof typeof p.attrs)[]) p.attrs[k] = Math.min(99, p.attrs[k] + (p.age - 16) * 1.5);
  const home = countryOfGame(w);
  p.name = youthName(rng, name => nameTaken(w, name), home.name);
  p.nationality = home.nationality;
  p.homegrown = true;
  if (!inSpain(w)) { p.country = home.name; delete p.passport; }
  setYouth(p, true);
  p.potential = Math.max(overall(p) + 3, youthPotential(rng, overall(p), fac, staffQuality(w, clubId, 'youth')) - (low ? 6 : 0) - (filler ? 9 : 0));
  p.contract = { salary: 15_000, years: 3 };
  w.players[p.id] = p; rosterChanged();
  return p;
}

/** Juveniles nuevos de cada club (verano). Con `empty`, solo para los que no tienen a nadie en la cantera */
export function youthIntake(w: World, empty = false): void {
  const rng = makeRng(w);
  for (const c of Object.values(w.clubs)) {
    if (empty && youthSquad(w, c.id).length) continue;
    const isUser = c.id === w.userClubId;
    const n = isUser ? 2 + Math.round((c.facilities?.youth ?? 2) / 2 + rng.range(0, 1)) : 2;
    const names: string[] = [];
    for (let i = 0; i < n; i++) {
      if (youthSquad(w, c.id).length >= YOUTH_MAX) break;
      const p = newYouth(w, c.id, false, rng);
      names.push(`${p.name} (${p.age} años)`);
    }
    if (isUser && names.length) {
      addNews(w, 'info', 'Nuevos juveniles en la cantera', `Llegan ${names.join(', ')}. Jugarán en el filial; los informes del director de cantera dicen cuánto prometen.`, { links: [{ label: 'Ir a la cantera', to: 'cantera' }] });
    }
  }
}

/** Jóvenes de 21 años o menos que un club suele tener en el primer equipo (en la Liga Endesa real, 34 entre 18 clubes) */
export const YOUNG_IN_FIRST = 2;

/**
 * Verano (IA): suben los juveniles que ya están para jugar y, si no hay bastantes jóvenes en el primer equipo, los más prometedores
 * para completar la convocatoria. Los que no llegan, salen a los 21 (a los 22 en los clubes con equipo en la Liga U).
 */
export function aiYouth(w: World): void {
  const bars = Object.fromEntries(activeLeagues(w).map(id => [id, leagueMedian(w, id) - 5])) as Record<LeagueId, number>;
  for (const c of Object.values(w.clubs)) {
    if (c.id === w.userClubId) continue;
    const bar = bars[leagueOf(c)];
    let young = roster(w, c.id).filter(p => p.age <= 21).length;
    const limit = w.ligaU?.names[c.id] ? 22 : 21;
    for (const p of youthSquad(w, c.id).sort((a, b) => overall(b) - overall(a))) {
      const ready = overall(p) >= bar;
      if (p.age >= 18 && (ready || (p.age >= 19 && young < YOUNG_IN_FIRST)) && roster(w, c.id).length < rosterMax(w, c.id)) { setYouth(p, false); young++; }
      else if (p.age >= limit) { setYouth(p, false); setTeam(p, null); p.contract = null; }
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
  const max = rosterMax(w, p.teamId!), pay = Math.min(30_000, defOf(w.clubs[p.teamId!]).minSalary);
  if (roster(w, p.teamId!).length >= max) throw new Error(`El primer equipo ya tiene ${max} jugadores.`);
  const rules = defOf(w.clubs[p.teamId!]);
  if (licenseOf(p) === 'EXT' && nonEuCount(w, p.teamId!) >= rules.maxNonEu) throw new Error(`${p.name} ocuparía plaza de extracomunitario y ya tienes ${rules.maxNonEu}.`);
  setYouth(p, false);
  delete p.linked;
  p.academy = p.teamId!;
  p.contract = { salary: Math.max(p.contract?.salary ?? 0, pay), years: Math.max(2, p.contract?.years ?? 2) };
  p.morale = Math.min(100, p.morale + 10);
  return `${p.name} sube al primer equipo con contrato de ${Math.round(p.contract.salary / 1000)} mil € al año.`;
}

export function demote(w: World, playerId: string): string {
  const p = own(w, playerId);
  if (p.youth) throw new Error(`${p.name} ya está en la cantera.`);
  if (p.age > 21) throw new Error('En el filial solo pueden jugar los de 21 años o menos.');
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
export function loanTargets(w: World, p: PlayerRecord): { id: string; name: string; league: string; accepts: boolean; minutes: number }[] {
  return Object.values(w.clubs).filter(c => c.id !== w.userClubId).map(c => {
    const list = roster(w, c.id).sort((a, b) => overall(b) - overall(a));
    const twelfth = list[Math.min(11, list.length - 1)];
    const accepts = list.length < Math.min(16, rosterMax(w, c.id)) && canSign(w, c.id, p) && (!twelfth || overall(p) >= overall(twelfth) - 4);
    // Minutos que se le ven: los que tienen por delante en su puesto
    const ahead = list.filter(x => overall(x) > overall(p)).length;
    return { id: c.id, name: c.name, league: defOf(c).name, accepts, minutes: Math.max(4, Math.round(30 - ahead * 2.4)) };
  }).sort((a, b) => Number(b.accepts) - Number(a.accepts) || b.minutes - a.minutes || a.name.localeCompare(b.name));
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
  delete p.linked; delete p.withFilial; delete p.filialRole;
  if (c.squad) c.squad = c.squad.filter(id => id !== p.id);
  setYouth(p, false);
  setTeam(p, clubId);
  (w.knowledge ??= {})[p.id] = 100;
  return `${p.name} se va cedido a ${dest.name} hasta final de temporada. Su sueldo lo paga ${dest.short}.`;
}

/** Verano: vuelven los cedidos (a la cantera si tienen 21 años o menos) */
export function returnLoans(w: World): void {
  for (const p of Object.values(w.players)) {
    if (!p.loan || p.loan.until >= w.season + 1) continue;
    const back = w.clubs[p.loan.from];
    if (back && p.teamId) {
      const c = w.clubs[p.teamId];
      if (c) c.starters = c.starters.filter(id => id !== p.id);
      setTeam(p, back.id);
      setYouth(p, p.age <= 21 && back.id === w.userClubId);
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
