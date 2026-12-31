// Modo carrera: reputación del entrenador, valoración de la junta durante la temporada (con destitución),
// ofertas de otros clubes, selecciones nacionales e historial.
import { clearPressure } from './pressure.js';
import { repriceStaff } from './club.js';
import { sponsorBonuses } from './sponsors.js';
import { dropLineups } from './lineups.js';
import { leaveClub, payTeamBonus } from './finance.js';
import { overall } from '../engine/engine.js';
import { compInfo } from './competitions.js';
import type { CountryId } from './countries.js';
import { abroadForUnemployed, clubNameOf, type Opening, seasonJobOffers } from './jobs.js';
import { activeLeagues, expectedPlace, goalText, leagueIdOf, LEAGUES, type LeagueId } from './leagues.js';
import type { ClubRecord, Objective, PlayerRecord, World } from './model.js';
import { pressArrival } from './press.js';
import { knowOwn } from './scouting.js';
import { compOf, standings } from './season.js';
import { dec, addNews, autoStarters, makeRng } from './world.js';

export interface SeasonRecord {
  season: number; clubId: string; clubName: string;
  /** Liga (sin valor: Liga Endesa) y si el equipo subió o bajó */
  league?: LeagueId; moved?: 'ascenso' | 'descenso';
  place: number; won: number; lost: number;
  /** Hasta dónde llegó en los playoffs de la liga */
  playoff: string;
  titles: string[];
  objective: Objective; met: boolean;
  repDelta: number;
}
export interface Stint { clubId: string; clubName: string; from: string; to?: string; reason?: 'destituido' | 'fichado por otro club' }
export interface NationalGame { date: string; event: string; opp: string; us: number; them: number; ot?: boolean }
export interface Career {
  reputation: number;
  history: SeasonRecord[];
  stints: Stint[];
  /** Clubes que te ofrecen banquillo mientras estás sin equipo */
  jobOffers: string[];
  /** Club con el que ya has firmado para la temporada que viene */
  moveTo?: string;
  /** Clubes que buscan entrenador este verano, a cuántos te has ofrecido y de qué países escuchas ofertas (sin valor: de todos) */
  openings?: Opening[]; asks?: number; countries?: CountryId[];
  /** Temporada en la que la junta ya dio el ultimátum */
  warned?: number;
  /** Último mes revisado por la junta (AAAA-MM) */
  reviewed?: string;
  national?: { country: string; since: number; squad: string[] };
  nationalLog: NationalGame[];
  nationalTitles: { season: number; event: string; result: string }[];
}

export function careerOf(w: World): Career {
  w.career ??= { reputation: 30, history: [], stints: [], jobOffers: [], nationalLog: [], nationalTitles: [] };
  return w.career;
}

export function repLabel(r: number): string {
  return r < 25 ? 'Desconocido' : r < 40 ? 'Prometedor' : r < 55 ? 'Respetado' : r < 70 ? 'Reputado' : r < 85 ? 'Prestigioso' : 'Leyenda';
}

export function adjustRep(w: World, d: number): number {
  const c = careerOf(w);
  const before = c.reputation;
  c.reputation = Math.max(1, Math.min(99, Math.round((c.reputation + d) * 10) / 10));
  return c.reputation - before;
}

/** El prestigio máximo de un club que te contrataría con tu reputación */
export const reachOf = (rep: number) => Math.min(100, rep + 18);

// ---------- Contratación ----------

/** Al empezar la partida se elige cualquier club; después, solo los que te hacen una oferta */
export function canChoose(w: World, clubId: string): boolean {
  const c = careerOf(w);
  return c.stints.length === 0 || c.jobOffers.includes(clubId);
}

export function openStint(w: World, clubId: string): void {
  const c = careerOf(w);
  c.stints.push({ clubId, clubName: w.clubs[clubId].name, from: w.date });
  c.jobOffers = [];
  c.warned = undefined;
}

function closeStint(w: World, reason: Stint['reason']): void {
  const s = careerOf(w).stints.at(-1);
  if (s && !s.to) { s.to = w.date; s.reason = reason; }
}

/** Puesto de cada club en la clasificación de su liga */
const placesOf = (w: World) => new Map(activeLeagues(w).flatMap(id => standings(w, id).map((r, i) => [r.clubId, i + 1] as [string, number])));

/** Clubes que llaman a un entrenador sin equipo: los que van peor de lo esperado y están a su alcance */
export function unemployedOffers(w: World, exclude: string[]): string[] {
  const rep = careerOf(w).reputation;
  const place = placesOf(w);
  const pool = Object.values(w.clubs).filter(c => !exclude.includes(c.id));
  const score = (c: ClubRecord) => (place.get(c.id) ?? 9) - expectedPlace(c) + (c.prestige <= reachOf(rep) ? 0 : -50) + makeRng(w).range(-3, 3);
  const fit = pool.filter(c => c.prestige <= reachOf(rep)).sort((a, b) => score(b) - score(a)).slice(0, 3);
  // Siempre hay alguien: los modestos
  const fallback = [...pool].sort((a, b) => a.prestige - b.prestige).filter(c => !fit.includes(c));
  while (fit.length < 2 && fallback.length) fit.push(fallback.shift()!);
  return fit.map(c => c.id);
}

/** Te quedas sin equipo: el club sigue con otro entrenador y tú eliges entre las ofertas */
function becomeUnemployed(w: World, why: string): void {
  const old = w.userClubId!;
  closeStint(w, 'destituido');
  clearDesk(w);
  leaveClub(w, old);
  adjustRep(w, -6);
  w.clubs[old].boardConfidence = 70;
  w.clubs[old].starters = autoStarters(w, old);
  w.userClubId = null;
  w.phase = 'chooseClub';
  w.live = undefined; w.prematch = undefined; w.talk = undefined;
  w.negotiations = []; w.offers = []; w.promises = []; w.raids = []; clearPressure(w);
  const c = careerOf(w);
  c.jobOffers = unemployedOffers(w, [old]);
  addNews(w, 'board', 'Has sido destituido', `${why} Te llaman ${c.jobOffers.map(id => clubNameOf(w, id)).join(', ')}: elige tu nuevo banquillo.`, { important: true });
}

// ---------- La junta durante la temporada ----------

/** Una vez al mes, en liga regular, la junta revisa la marcha del equipo frente al objetivo */
export function boardReview(w: World): void {
  if (w.phase !== 'regular' || !w.userClubId) return;
  const c0 = careerOf(w);
  const month = w.date.slice(0, 7);
  if (c0.reviewed === month) return;
  const user = w.userClubId;
  const table = standings(w);
  const row = table.find(r => r.clubId === user);
  if (!row || row.gp < 6) return;
  c0.reviewed = month;
  // Con la liga casi acabada ya no se cambia de entrenador: se decide en verano
  const left = w.fixtures.filter(f => !f.result && f.phase === 'regular' && (f.homeId === user || f.awayId === user) && compOf(f) === 'liga').length;
  const club = w.clubs[user];
  const place = table.indexOf(row) + 1;
  const gap = expectedPlace(club) - place;      // >0: mejor de lo esperado
  const d = Math.max(-9, Math.min(3, Math.round(gap * 1.3)));
  club.boardConfidence = Math.max(0, Math.min(100, club.boardConfidence + d));
  const c = careerOf(w);
  if (club.boardConfidence < 12 && left >= 3) {
    becomeUnemployed(w, `Tras ${row.w} victorias y ${row.l} derrotas, puesto ${place}, la junta de ${club.name} ha decidido prescindir de ti.`);
    return;
  }
  if (club.boardConfidence < 30 && c.warned !== w.season) {
    c.warned = w.season;
    addNews(w, 'board', 'La junta pierde la paciencia',
      `Vais ${place}.º y el objetivo es ${goalText(club)}. La confianza de la junta está en ${club.boardConfidence}/100: si no mejoran los resultados, buscarán otro entrenador.`, { important: true });
  } else if (d <= -6 && club.boardConfidence < 50) {
    addNews(w, 'board', 'Preocupación en la junta', `El equipo está ${place}.º, lejos de lo esperado. Confianza: ${club.boardConfidence}/100.`);
  }
}

// ---------- Fin de temporada ----------

const TITLE_REP: Record<string, number> = { liga: 10, feb: 4, EL: 12, EC: 6, BCL: 5, copa: 5, super: 2, cfeb: 2 };

/** Cierre de la temporada del entrenador: historial, reputación y ofertas */
export function careerEndSeason(w: World, o: { place: number; champ: boolean; relegated: boolean; promoted: boolean; confDelta: number }): void {
  const user = w.userClubId!;
  const club = w.clubs[user];
  const c = careerOf(w);
  const row = standings(w).find(r => r.clubId === user);
  const reached = (['F', 'SF', 'QF', 'PI'] as const).find(st => w.series.some(s => s.stage === st && (s.highSeed === user || s.lowSeed === user)));
  const league = leagueIdOf(w, user), def = LEAGUES[league], tier2 = def.tier > 1;
  const playoff = tier2 ? (o.champ ? 'Campeón' : o.promoted ? 'Ascenso' : reached === 'F' ? 'Final' : reached === 'SF' ? 'Final Four' : reached === 'QF' ? 'Cuartos' : '—') : o.champ ? 'Campeón' : reached === 'F' ? 'Final' : reached === 'SF' ? 'Semifinales' : reached === 'QF' ? 'Cuartos' : reached === 'PI' ? 'Play-in' : '—';
  const inPlayoffs = playoff !== '—' && playoff !== 'Play-in';
  const titles = (w.titles ?? []).filter(t => t.season === w.season && t.clubId === user).map(t => t.comp as string);
  if (o.champ) titles.unshift(tier2 ? 'feb' : 'liga');
  let rep = 0;
  // Cumplir con un grande pesa más que con un modesto; fallar resta
  const weight = 1 + Math.max(-0.5, Math.min(0.6, (club.prestige - c.reputation) / 50));
  rep += o.confDelta > 0 ? (2 + o.confDelta / 10) * weight : o.confDelta < 0 ? Math.max(-8, o.confDelta / 5) : 0;
  for (const t of titles) rep += TITLE_REP[t] ?? 2;
  if (o.promoted) rep += 6;
  if (o.relegated) rep -= 3;
  if ((w.awards ?? []).some(a => a.season === w.season && a.key === 'entrenador' && a.clubId === user)) rep += 5;
  const repDelta = Math.round(adjustRep(w, rep) * 10) / 10;
  const final = playoff === 'Final' || playoff === 'Campeón' || playoff === 'Ascenso';
  sponsorBonuses(w, { playoffs: inPlayoffs, final, champ: o.champ, cups: titles.filter(t => t !== 'liga' && t !== 'feb').length });
  payTeamBonus(w, { place: o.place, playoffs: inPlayoffs, final, champ: o.champ, relegated: o.relegated, promoted: o.promoted });
  c.history.push({
    season: w.season, clubId: user, clubName: club.name, ...(league !== 'acb' ? { league } : {}), ...(o.promoted ? { moved: 'ascenso' as const } : o.relegated ? { moved: 'descenso' as const } : {}), place: o.place, won: row?.w ?? 0, lost: row?.l ?? 0,
    playoff, titles: titles.map(t => t === 'liga' || t === 'feb' ? def.name : compInfo(w, t as Parameters<typeof compInfo>[1])?.name ?? t),
    objective: club.objective, met: o.confDelta > 0, repDelta,
  });
  addNews(w, 'board', 'Tu reputación como entrenador',
    `Termina la temporada con una reputación de ${Math.round(c.reputation)}/100 (${repLabel(c.reputation).toLowerCase()}), ${repDelta >= 0 ? '+' : ''}${dec(repDelta)} respecto al año pasado.`);
  seasonJobOffers(w);
  nationalOffer(w);
}

// ---------- Selecciones ----------

const NO_NATIONAL = new Set(['Estados Unidos', 'EE.UU.']);
export const countryOf = (p: PlayerRecord) => p.naturalized ?? p.country ?? (p.nationality === 'ESP' ? 'España' : null);

/** FIBA: como mucho un nacionalizado por convocatoria (se queda el primero de la lista) */
export function capNaturalized(list: PlayerRecord[]): PlayerRecord[] {
  let seen = false;
  return list.filter(p => { if (!p.naturalized) return true; if (seen) return false; seen = true; return true; });
}

/** Jugadores seleccionables por país (de la liga y de las plantillas europeas) */
export function nationalPools(w: World): Map<string, PlayerRecord[]> {
  const out = new Map<string, PlayerRecord[]>();
  for (const p of Object.values(w.players)) {
    if ((!p.teamId && !p.abroad) || p.youth) continue;
    const c = countryOf(p);
    if (!c || NO_NATIONAL.has(c)) continue;
    out.set(c, [...(out.get(c) ?? []), p]);
  }
  for (const [k, l] of out) {
    if (l.length < 12) out.delete(k);
    else l.sort((a, b) => overall(b) - overall(a));
  }
  return out;
}

export const teamLevel = (ps: PlayerRecord[]) => {
  const top = ps.filter(p => !p.injury).map(p => overall(p)).sort((a, b) => b - a).slice(0, 8);
  return top.reduce((s, v) => s + v, 0) / Math.max(1, top.length);
};

/** Selecciones ordenadas de más a menos fuerte */
export function nationalRanking(w: World): { country: string; level: number }[] {
  return [...nationalPools(w)].map(([country, ps]) => ({ country, level: teamLevel(ps) })).sort((a, b) => b.level - a.level);
}

/** Reputación que pide cada selección: la mejor, 85; las más modestas, 40 */
export const nationalReach = (rank: number, total: number) => Math.round(40 + 45 * (1 - rank / Math.max(1, total - 1)));

function nationalOffer(w: World): void {
  const c = careerOf(w);
  if (c.national || c.reputation < 40) return;
  const ranking = nationalRanking(w);
  const ok = ranking.map((r, i) => ({ ...r, need: nationalReach(i, ranking.length) })).filter(r => r.need <= c.reputation);
  if (!ok.length || !makeRng(w).chance(0.6)) return;
  const pick = ok[Math.min(ok.length - 1, makeRng(w).int(0, 2))];
  addNews(w, 'board', `La federación de ${pick.country} te quiere de seleccionador`,
    `${pick.country} te ofrece su banquillo, compatible con tu club: dirigirás las ventanas FIBA de noviembre y febrero y el torneo de verano. Esperan tu respuesta hasta octubre.`,
    { important: true, decision: { type: 'national', options: [{ key: 'accept', label: 'Aceptar' }, { key: 'reject', label: 'Rechazar' }], payload: { country: pick.country }, expires: `${w.season + 1}-10-31` } });
}

export function acceptNational(w: World, country: string): string {
  const c = careerOf(w);
  if (c.national) return `Ya eres seleccionador de ${c.national.country}.`;
  if (!nationalPools(w).has(country)) return 'Esa selección no está disponible.';
  c.national = { country, since: w.season, squad: [] };
  adjustRep(w, 2);
  return `Eres el nuevo seleccionador de ${country}. Elige tu convocatoria en Mi carrera.`;
}

export function resignNational(w: World): void {
  const c = careerOf(w);
  if (!c.national) throw new Error('No diriges ninguna selección.');
  addNews(w, 'board', `Dejas la selección de ${c.national.country}`, 'Has presentado tu dimisión como seleccionador.');
  c.national = undefined;
}

/** Convocatoria: la elegida (si siguen disponibles) completada con los mejores hasta 12 */
export function nationalSquad(w: World): PlayerRecord[] {
  const c = careerOf(w);
  if (!c.national) return [];
  const pool = nationalPools(w).get(c.national.country) ?? [];
  const ok = new Set(pool.filter(p => !p.injury).map(p => p.id));
  const chosen = capNaturalized(c.national.squad.filter(id => ok.has(id)).map(id => w.players[id]));
  for (const p of pool) if (chosen.length < 12 && !p.injury && !chosen.includes(p) && !(p.naturalized && chosen.some(x => x.naturalized))) chosen.push(p);
  return chosen.slice(0, 12);
}

export function setNationalSquad(w: World, ids: string[]): void {
  const c = careerOf(w);
  if (!c.national) throw new Error('No diriges ninguna selección.');
  const pool = new Set((nationalPools(w).get(c.national.country) ?? []).map(p => p.id));
  const clean = [...new Set(ids)].filter(id => pool.has(id));
  if (clean.length > 12) throw new Error('La convocatoria es de 12 jugadores como máximo.');
  if (clean.filter(id => w.players[id].naturalized).length > 1) throw new Error('FIBA solo permite un jugador nacionalizado por convocatoria.');
  c.national.squad = clean;
}

/** Un empate se juega en una prórroga: cinco minutos más, con las mismas opciones para los dos */
export function overtime(rng: { int(a: number, b: number): number; chance(p: number): boolean }, us: number, them: number): { us: number; them: number; ot?: boolean } {
  if (us !== them) return { us, them };
  const low = rng.int(5, 11), high = low + rng.int(1, 6), won = rng.chance(0.5);
  return { us: us + (won ? high : low), them: them + (won ? low : high), ot: true };
}

/** Partido de selección: diferencia de nivel más azar (y un plus por la mano del seleccionador) */
export function nationalGame(w: World, ours: number, theirs: number, event: string, opp: string, date: string): NationalGame {
  const rng = makeRng(w);
  const rep = careerOf(w).reputation;
  const margin = Math.round((ours - theirs) * 1.7 + (rep - 50) / 25 + rng.normal(0, 9));
  const us = Math.round(rng.normal(80, 7));
  const them = Math.max(48, us - margin);
  const g: NationalGame = { date, event, opp, ...overtime(rng, us, them) };
  const c = careerOf(w);
  c.nationalLog = [g, ...c.nationalLog].slice(0, 40);
  return g;
}

/** Ventana FIBA del seleccionador: dos partidos de clasificación ante rivales de su nivel */
export function userWindow(w: World, end: string): NationalGame[] {
  const c = careerOf(w);
  if (!c.national) return [];
  const ranking = nationalRanking(w);
  const me = ranking.findIndex(r => r.country === c.national!.country);
  const squad = nationalSquad(w);
  const ours = teamLevel(squad);
  const rng = makeRng(w);
  const near = ranking.filter((r, i) => i !== me && Math.abs(i - me) <= 8);
  const games = [0, 1].map(() => {
    const opp = rng.pick(near.length ? near : ranking);
    return nationalGame(w, ours, opp.level, 'Ventana FIBA', opp.country, end);
  });
  const wins = games.filter(g => g.us > g.them).length;
  adjustRep(w, wins * 0.8 - (2 - wins) * 0.6);
  addNews(w, 'board', `${c.national.country}: ${wins === 2 ? 'pleno en la ventana' : wins === 1 ? 'una de dos en la ventana' : 'dos derrotas en la ventana'}`,
    games.map(g => `${g.us > g.them ? 'Victoria' : 'Derrota'} ante ${g.opp} (${g.us}-${g.them})`).join('. ') +
    `. Convocados: ${squad.map(p => p.name).join(', ')}.`);
  return games;
}

/** Torneo de verano (Mundial, Juegos Olímpicos o EuroBasket) al acabar la temporada */
export function summerTournament(w: World): void {
  const c = careerOf(w);
  if (!c.national) return;
  const year = w.season + 1;
  const event = year % 4 === 3 ? `Mundial ${year}` : year % 4 === 0 ? `Juegos Olímpicos ${year}` : year % 4 === 1 ? `EuroBasket ${year}` : null;
  if (!event) return;
  const ranking = nationalRanking(w);
  const me = ranking.findIndex(r => r.country === c.national!.country);
  const slots = event.startsWith('Juegos') ? 6 : event.startsWith('Euro') ? 18 : 14;   // las de la base de datos que entran (el resto del cuadro son otras)
  if (me >= slots) {
    c.nationalTitles.push({ season: w.season, event, result: 'No clasificada' });
    addNews(w, 'board', `${c.national.country} no estará en el ${event}`, 'La selección no logró la clasificación.');
    adjustRep(w, -1);
    return;
  }
  const squad = nationalSquad(w);
  const ours = teamLevel(squad);
  const rivals = ranking.filter((_, i) => i !== me && i < slots + 2);
  const rng = makeRng(w);
  const date = `${year}-08-20`;
  const play = (opp: { country: string; level: number }) => nationalGame(w, ours, opp.level, event, opp.country, date);
  // Grupo: tres partidos ante rivales al azar; pasan con dos victorias
  const group = [...rivals].sort(() => rng.next() - 0.5).slice(0, 3).map(play);
  const gw = group.filter(g => g.us > g.them).length;
  let result = 'Fase de grupos';
  if (gw >= 2 || (gw === 1 && rng.chance(0.35))) {
    const ko = [...rivals].sort((a, b) => b.level - a.level);
    const stages = ['Cuartos', 'Semifinales', 'Final'];
    result = 'Cuartos';
    for (let i = 0; i < 3; i++) {
      const opp = ko[Math.min(ko.length - 1, Math.max(0, rng.int(0, 5 - i * 2)))];
      const g = play(opp);
      if (g.us < g.them) {
        if (i === 1) {
          const bronze = play(ko[rng.int(1, 4)]);
          result = bronze.us > bronze.them ? 'Bronce' : 'Cuarta';
        } else result = i === 2 ? 'Plata' : stages[i];
        break;
      }
      if (i === 2) result = 'Oro';
    }
  }
  c.nationalTitles.push({ season: w.season, event, result });
  const rep = { Oro: 10, Plata: 6, Bronce: 4, Cuarta: 2, Semifinales: 2, Cuartos: 0, 'Fase de grupos': -3 }[result] ?? 0;
  adjustRep(w, rep);
  for (const p of squad) p.morale = Math.min(100, p.morale + (rep > 0 ? 6 : 0));
  addNews(w, 'board', `${c.national.country} en el ${event}: ${result === 'Oro' ? '¡medalla de oro!' : result.toLowerCase()}`,
    `Resultados: ${c.nationalLog.filter(g => g.event === event).reverse().map(g => `${g.opp} ${g.us}-${g.them}`).join(', ')}.`, { important: rep > 0 });
}

// ---------- Cambio de club en verano ----------

/** Las ofertas de otros banquillos valen hasta que empieza la temporada siguiente o firmas por alguien */
export function expireJobOffers(w: World): void {
  for (const n of w.news) if (n.decision?.type === 'job' && !n.decision.resolved) n.decision.resolved = 'expired';
}

/** Al dejar un club, lo que quedaba por decidir allí ya no es cosa tuya (la selección, sí) */
function clearDesk(w: World): void {
  for (const n of w.news) if (n.decision && !n.decision.resolved && n.decision.type !== 'national') n.decision.resolved = 'expired';
}

/** Al empezar la temporada nueva: si firmaste con otro club, cambias de banquillo */
export function applyMove(w: World): boolean {
  const c = careerOf(w);
  const to = c.moveTo;
  c.moveTo = undefined;
  expireJobOffers(w);
  if (to && !w.clubs[to]) addNews(w, 'board', 'Tu nuevo club ya no te espera', 'El equipo con el que habías firmado ha bajado a una división que no se juega y el acuerdo queda sin efecto. Sigues donde estabas.', { important: true });
  if (!to || !w.clubs[to] || to === w.userClubId) return false;
  const from = w.userClubId!;
  closeStint(w, 'fichado por otro club');
  clearDesk(w);
  if (w.clubs[from]) {   // si descendió, ya no está en la liga
    leaveClub(w, from);
    w.clubs[from].boardConfidence = 70;
    w.clubs[from].starters = autoStarters(w, from);
  }
  w.negotiations = []; w.offers = []; w.promises = []; w.raids = []; clearPressure(w);
  w.userClubId = to;
  repriceStaff(w);
  w.clubs[to].boardConfidence = 60;
  dropLineups(w.clubs[to]);
  w.clubs[to].starters = autoStarters(w, to);
  knowOwn(w);
  openStint(w, to);
  addNews(w, 'board', `Bienvenido a ${w.clubs[to].name}`, `Empieza tu etapa en ${w.clubs[to].name}. Objetivo de la junta: ${goalText(w.clubs[to])}.`);
  pressArrival(w);
  return true;
}

/** Destitución o descenso en verano: ofertas para elegir nuevo club */
export function firedInSummer(w: World, old: string): void {
  closeStint(w, 'destituido');
  clearDesk(w);
  adjustRep(w, -6);
  careerOf(w).jobOffers = [...unemployedOffers(w, [old]), ...abroadForUnemployed(w)];
}
