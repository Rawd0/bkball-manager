// Actualiza partidas guardadas con versiones anteriores al formato actual.
import { installFilials } from './filial.js';
import { hasLeague } from './leagues.js';
import { normalizeClubPayroll } from './salaries.js';
import { rebaseBudgets } from './economy.js';
import { febOf } from './feb.js';
import { makeSponsorOffers } from './sponsors.js';
import { initFamiliarity } from './systems.js';
import { ensureAbroad, payForeign } from './abroad.js';
import { injuriesFromNews } from './injuries.js';
import { nameHistoryClubs } from './pastClubs.js';
import { assignPortraits } from './portraits.js';
import { fillEurope, playAbroadLeagues } from './abroadLeagues.js';
import { worldClub } from '../data/worldClubs.js';
import type { World } from './model.js';
import { rebuildLines } from './lines.js';
import { SCHEMA, addNews, capNonEu, facilityLevel, marketSalary, roundMoney } from './world.js';
import { ST_SHARE, categoryOf, estimateSeasonTickets, initEconomy, projection, refPrice, syncSponsor } from './economy.js';
import { initialPartners, sponsorValue } from './sponsors.js';
import { initialStaff } from './club.js';
import { initialKnowledge, initialScouts, knowOwn } from './scouting.js';
import { overall } from '../engine/engine.js';
import { ENGINE_VERSION } from '../engine/params.js';
import { syncCoaches } from './coaches.js';
import { initPreseason } from './preseason.js';
import { reviseWorld } from './revision.js';
import { fixLicenses } from './licenses.js';

export function migrate(w: World): World {
  const original = w.schema ?? 1;
  if ((w.schema ?? 1) < 2) {
    for (const p of Object.values(w.players)) {
      p.condition ??= 100;
      p.form ??= 0;
      p.rapport ??= 60;
      p.recentPir ??= [];
    }
    for (const c of Object.values(w.clubs)) {
      c.familiarity ??= 60;
      c.pairMinutes ??= {};
    }
    w.press ??= [];
    w.database ??= { id: 'ficticia', name: 'Liga ficticia', real: false };
  }
  if ((w.schema ?? 1) < 3) {
    // 0.3: competiciones, cansancio acumulado y cupos. La temporada en curso sigue sin Europa (empieza la siguiente).
    for (const p of Object.values(w.players)) p.fatigue ??= 0;
    for (const f of w.fixtures) f.comp ??= 'liga';
    w.comps ??= [];
    w.foreign ??= { clubs: {}, rosters: {} };
    w.euroleagueLicenses ??= [];
    w.titles ??= [];
    for (const id of Object.keys(w.clubs)) capNonEu(w, id);
  }
  if ((w.schema ?? 1) < 4) {
    // 0.5: evolución mensual y ojeo
    if (!w.knowledge) initialKnowledge(w);
    if (!w.scouts) initialScouts(w);
    for (const p of Object.values(w.players)) p.ovrSeasonStart ??= overall(p);
  }
  if ((w.schema ?? 1) < 5) {
    // 0.6: economía. Se recalcula con los datos actuales; la campaña de abonos de esta temporada se da por hecha.
    for (const c of Object.values(w.clubs)) {
      const balance = c.balance;
      c.facilities ??= { training: facilityLevel(c.level), youth: facilityLevel(c.level), commercial: facilityLevel(c.level) };
      initEconomy(w, c);
      c.balance = balance;
      if (w.phase !== 'offseason' && w.phase !== 'chooseClub' && w.date >= `${w.season}-09-01`) { c.stSeason = w.season; c.seasonTickets = estimateSeasonTickets(c); }
    }
    w.offers ??= [];
  }
  if ((w.schema ?? 1) < 6) {
    // 0.7: cuerpo técnico, entrenamientos, instalaciones y cantera
    if (!w.staff) initialStaff(w);
    for (const c of Object.values(w.clubs)) { c.arenaBase ??= c.arenaCapacity; c.projects ??= []; }
  }
  if ((w.schema ?? 1) < 7) {
    // 0.8: médico en el cuerpo técnico
    if (w.staff && !w.staff.some(s => s.role === 'doctor')) w.staff.push({ id: 'st-doc', name: 'Doctor del club', age: 45, role: 'doctor', quality: 9, salary: 70_000 });
  }
  if ((w.schema ?? 1) < 8) {
    // v8: buzón con remitentes. Los avisos antiguos de lesiones pasan a servicios médicos
    for (const n of w.news) {
      if (/^(Lesión|Alta médica)/.test(n.title)) { n.kind = 'medical'; n.from = 'Servicios médicos'; }
      if (n.kind === 'board') n.from ??= 'Junta directiva';
      if (n.kind === 'transfer') n.from ??= 'Dirección deportiva';
    }
  }
  if ((w.schema ?? 1) < 9) {
    // v9: los clubes extranjeros pasan a tener jugadores de verdad del mundo (fichables)
    w.foreign ??= { clubs: {}, rosters: {} };
    w.foreign.rosters = {};
    ensureAbroad(w);
  }
  if ((w.schema ?? 1) < 10 && w.database?.real) {
    // v10: los clubes extranjeros reciben sus plantillas reales 2026-27 en lugar de las generadas.
    // Los que ya fichó algún club de la liga se quedan donde están.
    const gone = new Set(Object.values(w.players).filter(p => p.abroad).map(p => p.id));
    for (const id of gone) { delete w.players[id]; if (w.knowledge) delete w.knowledge[id]; }
    w.scoutReports = w.scoutReports?.filter(r => r.kind !== 'player' || !gone.has(r.targetId));
    w.assignments = w.assignments?.filter(a => a.kind !== 'player' || !gone.has(a.targetId));
    w.press = w.press.filter(n => !n.playerId || !gone.has(n.playerId));
    for (const c of Object.values(w.foreign?.clubs ?? {})) c.seeded = false;
    ensureAbroad(w);
  }
  if ((w.schema ?? 1) < 11) {
    // v11: varios sistemas por club y dominio de cada sistema por jugador (parte del dominio que tenía el equipo)
    initFamiliarity(w);
  }
  if ((w.schema ?? 1) < 12 && !w.career && w.userClubId) {
    // v12: modo carrera. La etapa actual empieza el día de la migración; la reputación, según el club
    const club = w.clubs[w.userClubId];
    w.career = { reputation: Math.max(25, Math.min(60, Math.round(club.prestige * 0.6))), history: [], stints: [{ clubId: club.id, clubName: club.name, from: w.date }], jobOffers: [], nationalLog: [], nationalTitles: [] };
  }
  if ((w.schema ?? 1) < 13 && w.userClubId && !w.clubs[w.userClubId].sponsor && !w.sponsorOffers?.length) {
    // v13: patrocinador principal con contrato. Las partidas en curso reciben sus ofertas ya
    makeSponsorOffers(w);
  }
  if ((w.schema ?? 1) < 14) {
    // v14: salarios realistas. Se reparte de nuevo la masa salarial de cada club según su tamaño y el nivel de cada
    // jugador, y se recalculan los presupuestos de la junta. Los años de contrato no cambian.
    for (const c of Object.values(w.clubs)) { normalizeClubPayroll(w, c.id); rebaseBudgets(w, c); }
    for (const p of Object.values(w.players)) if (p.abroad && p.contract) p.contract.salary = roundMoney(marketSalary(p) * 0.8);
    if (w.userClubId) addNews(w, 'board', 'Revisión de salarios', 'La liga ha revisado los salarios: las fichas de todos los clubes se ajustan a cifras realistas (las de tu plantilla incluidas) y la junta rehace los presupuestos.', { important: true });
  }
  if ((w.schema ?? 1) < 15) {
    // v15: motor nuevo y atributos nuevos: se ponen al día todos los jugadores
    reviseWorld(w);
  }
  // Un directo a medias empezado con otra versión del motor no se puede reconstruir: se vuelve a la previa
  if (w.live && w.live.engine !== ENGINE_VERSION) {
    delete w.live;
    if (w.prematch) w.prematch.confirmed = false;
    addNews(w, 'match', 'El partido se repite desde el principio', 'El simulador de partidos se ha actualizado y el que tenías a medias empieza de nuevo. La previa sigue como la dejaste.', { important: true });
  }
  if ((w.schema ?? 1) < 16) financeV16(w, original);
  if ((w.schema ?? 1) < 17 && !hasLeague(w, 'feb')) {
    // v17: la Primera FEB se juega entera, con sus clubes y jugadores. Las partidas en marcha terminan la temporada con la de
    // resultados rápidos y en verano reciben la división completa (divisions.ts)
    febOf(w);
    if (w.userClubId) addNews(w, 'info', 'La Primera FEB, completa desde el próximo verano',
      'La temporada que viene la segunda división se jugará entera: sus dieciocho clubes, sus jugadores reales, su mercado, sus playoffs de ascenso y la Copa España. Si tu equipo baja, podrás seguir en el banquillo y pelear por volver.',
      { from: 'Federación Española de Baloncesto', links: [{ label: 'Ver la Primera FEB', to: 'clasificacion?liga=feb' }] });
  }
  // v18: el filial juega la Liga U
  if ((w.schema ?? 1) < 18) installFilials(w);
  // v19: se sabe en qué liga juega cada club de fuera. Los que faltan de las otras cinco grandes ligas llegan en verano (abroad.ts)
  if ((w.schema ?? 1) < 19) {
    for (const c of Object.values(w.foreign?.clubs ?? {})) {
      const d = worldClub(c.id);
      if (d?.top && d.country !== 'España') Object.assign(c, { top: d.top, size: d.size, city: d.city, arenaCapacity: d.arenaCapacity, arenaName: d.arenaName });
    }
  }
  // v20: las ediciones del filial y del júnior dicen de qué país son, a los tuyos los conoces del todo y en las demás ligas se cobra lo de allí
  if ((w.schema ?? 1) < 20) {
    if (w.foreign) payForeign(w);
    if (w.country) for (const e of [...(w.ligaUPast ?? []), ...(w.junior ?? [])]) e.country = w.country;
    knowOwn(w);
  }
  // v21: estadísticas por competición
  if ((w.schema ?? 1) < 21) rebuildLines(w);
  // v22: las ligas de los demás países se juegan. Se ponen al día las jornadas que ya habrían pasado y se completan las estadísticas de Europa
  if ((w.schema ?? 1) < 22 && w.foreign && w.clubs) {
    fillEurope(w);
    if (w.phase === 'regular' || w.phase === 'playoffs') playAbroadLeagues(w, w.date);
  }
  // v23: historial de lesiones y club de cada temporada real
  if ((w.schema ?? 1) < 23 && w.players && w.news) {
    injuriesFromNews(w);
    if (w.database?.real) nameHistoryClubs(w);
  }
  // v24: licencia real de cada jugador (de formación, comunitario o extracomunitario)
  if ((w.schema ?? 1) < 24 && w.players && w.clubs && w.database?.real) fixLicenses(w);
  // 0.46: quien está en pretemporada ya puede organizarla
  if ((w.schema ?? 1) < 25 && w.phase === 'preseason' && w.userClubId) initPreseason(w);
  // 0.47: los demás clubes tienen entrenador
  if (!w.coaches?.length && w.phase !== 'chooseClub') syncCoaches(w);
  w.schema = SCHEMA;
  // Al abrir la partida, no al avanzar el día: si el banco de retratos ha cambiado, ya se ve
  if (w.players) assignPortraits(w);
  return w;
}

/**
 * v16: finanzas en profundidad. Precios, abonados y patrocinio pasan a las cifras reales de la liga (más abonados y más
 * baratos, menos taquilla en Europa, más patrocinio) sin tocar la caja, y las cuentas del club se ordenan por meses.
 */
function financeV16(w: World, original: number): void {
  const user = w.userClubId;
  for (const c of Object.values(w.clubs)) {
    if (original >= 5) {
      const oldRef = Math.round(14 + c.prestige * 0.25), ref = refPrice(c);
      const mine = c.id === user;
      c.seasonTicketPrice = Math.round((mine ? (c.seasonTicketPrice ?? oldRef * 10.2) / (oldRef * 10.2) : 1) * ref * 17 * ST_SHARE / 5) * 5;
      c.ticketPrice = Math.max(5, Math.round((mine ? c.ticketPrice / oldRef : 1) * ref));
      if (c.seasonTickets) c.seasonTickets = Math.round(Math.min(c.arenaCapacity * 0.88, c.seasonTickets * 1.58));
      const k = (300_000 + c.prestige * c.prestige * 650) / (300_000 + c.prestige * c.prestige * 500);
      c.sponsorValue = roundMoney(sponsorValue(c) * k);
    } else c.sponsorValue = sponsorValue(c);
    syncSponsor(w, c);
  }
  if (user && w.clubs[user]) {
    const c = w.clubs[user];
    if (!c.partners?.length) initialPartners(w, c);
    // Las cuentas por meses se reconstruyen con los movimientos guardados
    let cash = c.balance;
    const books = new Map<string, NonNullable<typeof c.books>[number]>();
    for (const e of [...(w.finances[user] ?? [])].reverse()) {
      const ym = e.date.slice(0, 7), k = categoryOf(e.concept);
      const b = books.get(ym) ?? { ym, items: {}, end: cash };
      b.items[k] = (b.items[k] ?? 0) + e.amount;
      books.set(ym, b);
      cash -= e.amount;
    }
    c.books = [...books.values()].sort((a, b) => a.ym.localeCompare(b.ym)).slice(-24);
    addNews(w, 'board', 'Finanzas, a fondo', 'Ahora llevas las cuentas del club mes a mes, con previsión de caja, precios por tipo de partido, patrocinadores secundarios, campañas, préstamos y peticiones a la junta. Los precios y los abonados se han ajustado a las cifras reales de la liga.',
      { important: false, from: 'Dirección financiera', links: [{ label: 'Ver las finanzas', to: 'finanzas' }] });
  }
  for (const c of Object.values(w.clubs)) {
    const p = projection(w, c);
    if (c.budgetPlan?.season === w.season) c.budgetPlan = { season: w.season, income: Math.round(p.income), fixed: Math.round(p.fixed) };
    c.ownIncome = Math.round(p.income - (c.ownerSupport ?? 0));
  }
}
