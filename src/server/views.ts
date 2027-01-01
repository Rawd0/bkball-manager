// Conversión del estado interno a lo que ve la interfaz (escala 1–20, sin datos ocultos).
import { conversionOptions, conversionStatus, GOAL_MINUTES, goalMet, MAX_PROGRAMS, programsOf } from '../game/conversion.js';
import { posNeeds, PROJECT, projectOf } from '../game/project.js';
import { coachOf, styleTags } from '../game/coaches.js';
import type { MatchReport, Stretch } from '../game/matchReport.js';
import { authority, losing, planKey, rivalTactic } from '../game/rival.js';
import { entryView, nextEurope } from './europeView.js';
import { filialLine, uLabel } from './filialView.js';
import { filialName, inLigaU } from '../game/filial.js';
import { clubDorsals, dorsalsOf } from '../game/dorsals.js';
import { gameLog, matchup, ratingTrack, tableEvolution } from './seasonViews.js';
import { ROLE_INFO, expectedRole } from '../game/negotiation.js';
import { traitView } from '../game/personality.js';
import { PRE_TONES, contextLabel, strengthGap, type PreTone } from '../game/talks.js';
import { awardsOf } from '../game/awards.js';
import { interestIn, interestLevel } from '../game/transfers.js';
import { febOf, febTable } from '../game/feb.js';
import { natOptions, seasonsInSpain } from '../game/naturalization.js';
import { activeLeagues, defOf, divisionName, fixtureLeague, goalText, hasLeague, leagueClubs, type LeagueId, leagueIdOf, LEAGUES, levelIn, mainLeague, seriesLeague, stageOf, userLeague, zoneOf } from '../game/leagues.js';
import { careerOf } from '../game/career.js';
import { benchOf } from '../game/jobs.js';
import { foreignPrestige } from '../game/otherLeagues.js';
import { canChangePortrait, portraitUrl } from '../game/portraits.js';
import { mpgOf, recentMpg, roleMinutes, roleOf, roleStatus } from '../game/roles.js';
import { gameFlow, shotList } from '../game/live.js';
import { tendenciesOf } from '../engine/playbook.js';
import { archetypeOf } from '../engine/shape.js';
import { overall, pir } from '../engine/engine.js';
import type { Attributes, GameResult, PlayerInstructions, PlayerLine, Tactic } from '../engine/types.js';
import { MAX_PLAN_RULES, MAX_SYSTEMS, activeSystem, famLabel, famOf, isNewcomer, systemsOf, teamFamiliarity } from '../game/systems.js';
import { INTENSITY, MAX_TEMPLATES, PRESETS, SESSIONS, SESSION_INFO, dayIndex, sessionOn, weekOf } from '../game/training.js';
import { askingSalary, missingPlayers } from '../game/market.js';
import { MATCHDAY_SQUAD, type ClubRecord, type Competition, type Fixture, type PlayerRecord, type World } from '../game/model.js';
import { addDays, champion, compOf, foreignTeam, nextDay, playoffWinner, standings } from '../game/season.js';
import { fibaWindows } from '../game/national.js';
import { userFixtureOn } from '../game/game.js';
import { playsEurope } from '../game/lineups.js';
import { lineupsView } from './lineupView.js';
import { loadLabel, safeMinutes, shapeLabel, shapeOf } from '../game/fitness.js';
import { teamShape } from '../game/preseason.js';
import { fatigueLabel, formLabel, lockerRoom, starterChemistry } from '../game/dynamics.js';
import { clubComps, clubInfo, compInfo, groupTable } from '../game/competitions.js';
import { euroOfPlan } from '../game/euroleague.js';
import { countryOfGame, inSpain, reserveLeague } from '../game/countries.js';
import { isMine, outlookOf, outlookText, rangeText, REVIEW_AGE } from '../game/projection.js';
import { rumourState } from './storiesView.js';
import { storiesFor, storyLine } from '../game/stories.js';
import { available, freeAgents, licenseOf, marketSalary, matchTeam, payroll, roster, youthSquad } from '../game/world.js';
import { ROLES, LOAD_LABEL, focusAttrs, staffQuality as sq, ARENA_MAX_EXTRA, FACILITY_NAME, FOCUS_LABEL, INTENSITY_LABEL, ROLE_NAME, facilityOptions, staffQuality, trainingOf } from '../game/club.js';
import { positionFit } from '../game/positions.js';
import { abroadByClub, abroadRoster } from '../game/abroad.js';
import { releaseClause, releaseCost, transferValue } from '../game/market.js';
import { canSign, inscriptions, MAX_INSCRIPTIONS, signingDeadline, windowClosed } from '../game/moves.js';
import { deskView } from './marketView.js';
import { lineOf, statComps } from './statsView.js';
import { gamesMissed } from '../game/injuries.js';
import type { CompLine } from '../game/lines.js';
import { abroadLeague, abroadTable } from '../game/abroadLeagues.js';
import { seasonStats } from '../game/lines.js';
import { captainOf, influence, influenceLabel, moodContext, moodFactors, moodTarget } from '../game/mood.js';
import { ACTION_LABEL, ACTIVITIES, ACTIVITY_DAYS, canMentor, MEETING, MEETING_DAYS, peopleOf, talkOptions } from '../game/people.js';
import { freeScout, inWhere, leagueDays, MAX_SCOUTS, scoutTargets, targetName as leagueTarget, VISIBLE, criteriaLabel, knowledgeOf, normalizeCriteria, overallShown, potentialKnown, shownValue, type ScoutKind, type SearchCriteria, type Shown } from '../game/scouting.js';

type CupId = Exclude<ReturnType<typeof compOf>, 'liga'>;
const compName = (w: World, f: Fixture) => (compOf(f) === 'liga' ? LEAGUES[fixtureLeague(f)].name : compInfo(w, compOf(f) as CupId).name);
/** Nombre de un título de copa o de Europa: las copas llevan el país en el que se ganaron */
const titleName = (t: World['titles'][number]) => compInfo({ country: t.country }, t.comp as CupId)?.name ?? t.comp;

/** Partido para la interfaz (sirve para liga, Copa y Europa) */
export function fixtureView(w: World, f: Fixture) {
  const side = (id: string) => { const c = clubInfo(w, id); return { id, name: c.name, short: c.short, color: c.color, foreign: c.foreign, ...(c.foreign ? { country: c.country ?? null } : {}) }; };
  return {
    id: f.id, date: f.date, round: f.round, phase: f.phase, seriesId: f.seriesId ?? null,
    comp: compOf(f), ...(compOf(f) === 'liga' ? { league: fixtureLeague(f) } : {}), compName: compName(w, f), label: f.label ?? null, neutral: !!f.neutral,
    home: side(f.homeId), away: side(f.awayId),
    result: f.result ?? null,
  };
}

export const POS = ['', 'B', 'E', 'A', 'AP', 'P'];
export const POS_LONG = ['', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];
export const to20 = (v: number) => Math.max(1, Math.min(20, Math.round(v / 5)));

export const ATTR_GROUPS: { group: string; attrs: { key: keyof Attributes; label: string }[] }[] = [
  { group: 'Tiro', attrs: [
    { key: 'three', label: 'Tiro de tres' }, { key: 'midRange', label: 'Media distancia' }, { key: 'finishing', label: 'Finalización' },
    { key: 'freeThrow', label: 'Tiros libres' }, { key: 'post', label: 'Juego de poste' }] },
  { group: 'Creación', attrs: [
    { key: 'passing', label: 'Pase' }, { key: 'ballHandling', label: 'Manejo de balón' }, { key: 'vision', label: 'Visión de juego' }] },
  { group: 'Defensa', attrs: [
    { key: 'perimeterDef', label: 'Defensa exterior' }, { key: 'interiorDef', label: 'Defensa interior' }, { key: 'steal', label: 'Robos' },
    { key: 'block', label: 'Tapones' }, { key: 'offReb', label: 'Rebote ofensivo' }, { key: 'defReb', label: 'Rebote defensivo' }] },
  { group: 'Físico', attrs: [
    { key: 'speed', label: 'Velocidad' }, { key: 'jumping', label: 'Salto' }, { key: 'strength', label: 'Fuerza' }, { key: 'stamina', label: 'Resistencia' }] },
  { group: 'Mental', attrs: [{ key: 'iq', label: 'IQ baloncestístico' }, { key: 'clutch', label: 'Concentración' }] },
];

const ATTR_LABEL = new Map(ATTR_GROUPS.flatMap(g => g.attrs.map(a => [a.key as string, a.label] as const)));
export function conversionProgram(w: World, p: PlayerRecord) {
  const s = conversionStatus(w, p);
  return s && { ...s, goals: s.goals.map(g => ({ ...g, label: ATTR_LABEL.get(g.key) ?? g.key })) };
}
function conversionView(w: World, p: PlayerRecord) {
  return { program: conversionProgram(w, p), goalMinutes: GOAL_MINUTES, slots: [programsOf(w).length, MAX_PROGRAMS],
    options: p.convert ? [] : conversionOptions(w, p).map(o => ({ ...o, goals: o.goals.map(g => ({ key: g.key as string, label: ATTR_LABEL.get(g.key) ?? g.key, from: Math.round(g.from / 5), now: Math.round(g.from / 5), goal: g.goal, met: goalMet(p, g) })) })) };
}
/** Horquilla del techo y sus revisiones, para la ficha */
function outlookView(w: World, p: PlayerRecord) {
  const o = outlookOf(w, p);
  return { ...o, now: Math.max(1, Math.round(overall(p) / 5)), closed: p.age > REVIEW_AGE, mine: isMine(w, p), changes: (p.outlook ?? []).map(c => ({ date: c.date, from: rangeText(c.from), to: rangeText(c.to), dir: c.dir, why: c.why })) };
}
/** Proyección según el cuerpo técnico: una horquilla, nunca el techo de verdad */
export const potentialText = outlookText;

/** Atributos y media tal como los conoce el jugador de BKBALL (exactos, en horquilla o desconocidos) */
export function knownAttrs(w: World, p: PlayerRecord) {
  const k = knowledgeOf(w, p);
  const exact = k >= 90;
  const attrs = Object.fromEntries(Object.entries(p.attrs).map(([key, v]) => [key,
    exact ? to20(v) : shownValue(to20(v), k, `${p.id}:${key}`, VISIBLE.includes(key as keyof Attributes))])) as Record<keyof Attributes, Shown>;
  const rating = exact ? to20(overall(p)) : overallShown(p, k);
  const mid = (v: Shown) => (v == null ? 0 : typeof v === 'number' ? v : (v[0] + v[1]) / 2);
  return { k, attrs, rating, sortRating: exact ? Math.round(overall(p) * 10) / 10 : mid(rating) * 5 };
}

/** Informe pedido sobre un jugador: en marcha o en la cola */
export const scoutJob = (w: World, id: string) => { const a = (w.assignments ?? []).find(x => x.kind === 'player' && x.targetId === id); return a ? { id: a.id, queued: !a.scoutId } : null; };

export function playerRow(w: World, p: PlayerRecord) {
  const s = seasonStats(w, p);
  const per = (v: number) => (s.gp ? Math.round((v / s.gp) * 10) / 10 : 0);
  const known = knownAttrs(w, p);
  return {
    id: p.id, name: p.name, pos: POS[p.position], position: p.position, age: p.age, heightCm: p.heightCm,
    portrait: portraitUrl(w, p),
    nationality: p.nationality, origin: inSpain(w) ? licenseOf(p) : p.country === countryOfGame(w).name ? countryOfGame(w).id.toUpperCase() : p.nationality, homegrown: p.homegrown,
    // Comodidad por puesto (solo de los tuyos), para avisar en el quinteto
    posFit: p.teamId === w.userClubId ? Object.fromEntries(positionFit(p).map(x => [x.position, { value: x.value, label: x.label }])) : null,
    rating: known.rating, ratingRaw: known.sortRating, knowledge: known.k, own: (!!p.teamId && p.teamId === w.userClubId) || p.loan?.from === w.userClubId,
    youth: !!p.youth, linked: !!p.linked, loan: p.loan ? { from: p.loan.from, fromShort: clubInfo(w, p.loan.from).short } : null,
    morale: Math.round(p.morale),
    condition: Math.round(p.condition),
    fatigue: Math.round(p.fatigue ?? 0),
    /** Forma física (lo rodado que está), carga de la semana y minutos que le convienen si está corto */
    shape: Math.round(shapeOf(p)), shapeLabel: shapeLabel(shapeOf(p)), loadLabel: loadLabel(p), safeMinutes: safeMinutes(p),
    injury: p.injury && p.injury.daysLeft > 0 ? { type: p.injury.type, severity: p.injury.severity, daysLeft: p.injury.daysLeft } : null,
    fatigueLabel: fatigueLabel(p.fatigue ?? 0),
    license: licenseOf(p),
    form: Math.round(p.form * 10) / 10,
    formLabel: formLabel(p.form),
    rapport: Math.round(p.rapport),
    teamId: p.teamId, league: p.teamId && w.clubs[p.teamId] ? leagueIdOf(w, p.teamId) : null, teamShort: p.teamId ? w.clubs[p.teamId]?.short ?? null : p.abroad ? clubInfo(w, p.abroad.clubId).short : null,
    /** Club extranjero en el que juega (si juega fuera de la liga) */
    abroad: p.abroad ? { clubId: p.abroad.clubId, name: clubInfo(w, p.abroad.clubId).name, country: clubInfo(w, p.abroad.clubId).country ?? null } : null,
    salary: p.contract?.salary ?? null, years: p.contract?.years ?? null,
    listed: !!p.listed,
    shortlisted: !!w.shortlist?.includes(p.id), scoutJob: scoutJob(w, p.id),
    gp: s.gp, min: per(s.min), pts: per(s.pts), reb: per(s.reb), ast: per(s.ast), pir: per(s.pir),
    attrs: known.attrs,
  };
}

/** Una liga de la partida: clasificación con sus zonas, playoffs, campeones y ascensos */
export function leagueView(w: World, id: LeagueId) {
  const d = LEAGUES[id], table = standings(w, id), total = table.length;
  const season = `${w.season}-${String((w.season + 1) % 100).padStart(2, '0')}`;
  return {
    id, name: d.name, the: d.the, short: d.short, tier: d.tier, season, stage: stageOf(w, id), mine: w.userClubId ? leagueIdOf(w, w.userClubId) === id : false,
    table: table.map((r, i) => ({ ...r, zone: zoneOf(id, i + 1, total) })), evolution: tableEvolution(w, id), series: seriesView(w, id), userClubId: w.userClubId,
    champion: champion(w, id), playoffWinner: playoffWinner(w, id),
    rules: { playoffs: d.playoffs, playIn: !!d.format.playIn, playout: !!d.playout, best: d.format.best, up: d.up, down: d.down, above: d.above ? LEAGUES[d.above].name : null, below: d.below ? divisionName(d.below) : null },
    champions: w.champions.filter(c => (c.league ?? 'acb') === id),
    moves: (w.promotions ?? []).map(p => ({ season: p.season, up: p.up.filter(x => x.from === id || x.to === id).map(x => ({ clubId: x.clubId, name: x.name, how: x.how, arrives: x.to === id })), down: p.down.filter(x => x.from === id || x.to === id).map(x => ({ clubId: x.clubId, name: x.name, arrives: x.to === id })) })),
  };
}
/** Primeras divisiones de otros países con jugadores que se pueden fichar */
const abroadLeagues = (w: World) => (Object.keys(LEAGUES) as LeagueId[]).filter(id => !hasLeague(w, id) && Object.values(w.foreign?.clubs ?? {}).some(c => c.top === id)).map(id => ({ id, name: LEAGUES[id].name, the: LEAGUES[id].the, country: LEAGUES[id].country }));
/** Ligas de la partida, para las pestañas */
export const leaguesList = (w: World) => activeLeagues(w).map(id => ({ id, name: LEAGUES[id].name, the: LEAGUES[id].the, short: LEAGUES[id].short, tier: LEAGUES[id].tier, clubs: leagueClubs(w, id).length }));

/** Primera FEB de las partidas anteriores a la 0.30 (resultados rápidos): clasificación, Final Four y ascensos */
export function febView(w: World) {
  if (!w.feb) return null;
  const f = febOf(w);
  return {
    season: f.season,
    table: febTable(f).map(r => ({ short: r.short, name: r.name, color: r.color, gp: r.gp, w: r.w, l: r.l, pf: r.pf, pa: r.pa, diff: r.pf - r.pa })),
    rounds: f.played.length,
    champion: f.champion ? f.clubs.find(c => c.short === f.champion)?.name ?? f.champion : null,
    finalFour: f.finalFour ? {
      semis: f.finalFour.semis.map(([a, b, x, y]) => ({ a: nameOf(f, a), b: nameOf(f, b), x, y })),
      final: (([a, b, x, y]) => ({ a: nameOf(f, a), b: nameOf(f, b), x, y }))(f.finalFour.final),
    } : null,
    promoted: (f.promoted ?? []).map(s => nameOf(f, s)),
    past: f.past,
  };
}
const nameOf = (f: ReturnType<typeof febOf>, short: string) => f.clubs.find(c => c.short === short)?.name ?? short;

/** Palmarés individual: premios por temporada, la más reciente primero */
export function awardsView(w: World) {
  const all = w.awards ?? [];
  const seasons = [...new Set(all.map(a => a.season))].sort((a, b) => b - a);
  return {
    seasons: seasons.map(season => ({
      season, label: `${season}-${String((season + 1) % 100).padStart(2, '0')}`,
      awards: all.filter(a => a.season === season).map(a => {
        const c = clubInfo(w, a.clubId);
        return { key: a.key, label: a.label, league: a.league ?? 'acb', playerId: a.playerId ?? null, name: a.name, detail: a.detail,
          club: { id: a.clubId, short: c.short, color: c.color }, mine: a.clubId === w.userClubId };
      }),
    })),
  };
}

/** Los seis ejes del perfil de un jugador (para el radar de su ficha y el comparador) */
const AXES: { key: string; label: string; attrs: (keyof Attributes)[] }[] = [
  { key: 'tiro', label: 'Tiro', attrs: ['three', 'midRange', 'freeThrow'] },
  { key: 'aro', label: 'Cerca del aro', attrs: ['finishing', 'post'] },
  { key: 'creacion', label: 'Creación', attrs: ['passing', 'ballHandling', 'vision'] },
  { key: 'defensa', label: 'Defensa', attrs: ['perimeterDef', 'interiorDef', 'steal', 'block'] },
  { key: 'rebote', label: 'Rebote', attrs: ['offReb', 'defReb'] },
  { key: 'fisico', label: 'Físico', attrs: ['speed', 'jumping', 'strength', 'stamina'] },
];

/** Cómo juega: estilo, tendencias y perfil frente a la media de su puesto en la liga (si ya se le conoce algo) */
function styleView(w: World, p: PlayerRecord, k: number) {
  if (p.teamId !== w.userClubId && k < 30) return null;
  // La media se saca de los jugadores de la liga de su puesto que forman parte de la rotación
  const league = p.teamId && w.clubs[p.teamId] ? leagueIdOf(w, p.teamId) : userLeague(w), bar = LEAGUES[league].tier === 1 ? 58 : 48;
  const peers = Object.values(w.players).filter(x => x.teamId && !x.youth && x.position === p.position && overall(x) >= bar && w.clubs[x.teamId] && leagueIdOf(w, x.teamId) === league);
  const axis = (x: PlayerRecord, a: typeof AXES[number]) => a.attrs.reduce((s, key) => s + x.attrs[key], 0) / a.attrs.length;
  // Lo poco conocido se redondea más: el perfil es orientativo
  const step = p.teamId === w.userClubId || k >= 80 ? 0.5 : k >= 55 ? 1 : 2;
  const show = (v: number) => Math.max(1, Math.min(20, Math.round(v / 5 / step) * step));
  const t = tendenciesOf(p);
  return {
    style: archetypeOf(p.position, p.attrs),
    axes: AXES.map(a => ({ key: a.key, label: a.label, value: show(axis(p, a)), avg: Math.round(peers.reduce((s, x) => s + axis(x, a), 0) / Math.max(1, peers.length) / 5 * 10) / 10 })),
    tendencies: [
      { label: 'Volumen de tiro', value: t.use, text: t.use >= 1.35 ? 'Muy alto: el juego pasa por él' : t.use >= 1.12 ? 'Alto' : t.use >= 0.88 ? 'Normal' : t.use >= 0.7 ? 'Bajo' : 'Muy bajo: vive de lo que le crean' },
      { label: 'Triples', value: t.three, text: t.three < 0.08 ? 'No tira de tres' : `${Math.round(t.three * 100)} % de sus tiros${t.three >= 0.62 ? ': especialista' : ''}` },
      { label: 'Faltas que saca', value: t.foul, text: t.foul >= 1.35 ? 'Muchas: va mucho a la línea' : t.foul >= 0.85 ? 'Normales' : 'Pocas' },
    ],
  };
}

/** El club de una temporada pasada: por su id, por el nombre que venía en los datos o, si no consta, por la abreviatura en su liga */
function pastClub(w: World, h: PlayerRecord['history'][number]): { id: string | null; name: string } | null {
  if (h.at) {
    if (w.clubs[h.at] || w.foreign?.clubs[h.at] || w.foreign?.clubs['x-es-' + h.at] || h.at.startsWith('x-es-')) { const c = clubInfo(w, h.at); return { id: c.id, name: c.name }; }
    return { id: null, name: h.at };
  }
  if (h.teamShort === 'ACB' || h.teamShort === '-') return null;
  const here = Object.values(w.clubs).find(c => c.short === h.teamShort) ?? Object.values(w.foreign?.clubs ?? {}).find(c => c.short === h.teamShort && c.top === h.league);
  return here ? { id: here.id, name: here.name } : { id: null, name: h.teamShort };
}
const perGame = (l: CompLine) => {
  const v = (n: number) => Math.round((n / l.gp) * 10) / 10, pct = (m: number, a: number) => (a ? Math.round((1000 * m) / a) / 10 : null);
  return { min: v(l.min), pts: v(l.pts), reb: v(l.reb), ast: v(l.ast), pir: v(l.pir), fg2: pct(l.fg2m, l.fg2a), fg3: pct(l.fg3m, l.fg3a), ft: pct(l.ftm, l.fta) };
};

export function playerDetail(w: World, p: PlayerRecord) {
  const s = seasonStats(w, p);
  const pct = (m: number, a: number) => (a ? Math.round((1000 * m) / a) / 10 : null);
  const row = playerRow(w, p);
  const k = row.knowledge;
  const assignment = (w.assignments ?? []).find(a => (a.kind === 'player' && a.targetId === p.id) || (a.kind === 'club' && (a.targetId === p.teamId || a.targetId === p.abroad?.clubId)));
  const devKnown = p.teamId === w.userClubId || k >= 60, mine = isMine(w, p);
  return {
    ...row,
    // Polivalencia: exacta en los tuyos; en los demás, cuando ya se le conoce bien
    positions: p.teamId === w.userClubId || k >= 45 ? positionFit(p) : null,
    positionLong: POS_LONG[p.position],
    potential: mine || potentialKnown(k) ? potentialText(w, p) : 'Sin informe de ojeo',
    /** Aprender otro puesto: el programa en marcha o lo que costaría (solo los de tu club) */
    convert: p.teamId === w.userClubId && !p.loan ? conversionView(w, p) : null,
    outlook: mine || potentialKnown(k) ? outlookView(w, p) : null,
    marketSalary: devKnown ? marketSalary(p, w) : null,
    log: gameLog(w, p.id), track: devKnown ? ratingTrack(p) : [],
    seasonChange: devKnown && p.ovrSeasonStart != null ? Math.round((overall(p) - p.ovrSeasonStart) / 5 * 10) / 10 : null,
    scouting: assignment ? { kind: assignment.kind, queued: !assignment.scoutId, daysLeft: Math.max(0, assignment.days - assignment.done) } : null,
    transfer: transferInfo(w, p),
    nextClub: (() => { const f = (w.futures ?? []).find(x => x.playerId === p.id); return f && p.teamId === w.userClubId && f.clubId !== w.userClubId ? clubInfo(w, f.clubId).name : null; })(),
    temporary: p.contract?.until ?? null,
    wantsOut: p.teamId === w.userClubId ? p.wantsOut ?? null : null,
    /** Ánimo y charla a solas (solo los tuyos del primer equipo) */
    mood: p.teamId === w.userClubId && !p.youth ? moodView(w, p) : null,
    talk: p.teamId === w.userClubId && !p.youth ? talkOptions(w, p) : null,
    /** La que se aplica: la pactada o, si no se pactó, la que le corresponde por sueldo, años y nivel */
    clause: p.contract && !p.contract.until ? releaseClause(p, w) : null, clauseAgreed: p.contract?.clause != null,
    /** Lo pactado (solo de tus jugadores): rol prometido, opción y bonus */
    deal: p.teamId === w.userClubId && p.contract ? {
      role: p.contract.role ?? null, roleLabel: p.contract.role ? ROLE_INFO[p.contract.role].label : null,
      roleMinutes: p.contract.role ? ROLE_INFO[p.contract.role].minutes : null,
      option: p.contract.option ?? 'none', optionExercised: !!p.contract.optionExercised,
      bonusPlayoffs: p.contract.bonusPlayoffs ?? 0, bonusTitle: p.contract.bonusTitle ?? 0,
    } : null,
    shortlisted: (w.shortlist ?? []).includes(p.id),
    /** Lleva un retrato generado, que se puede cambiar por otro (las fotos reales, no) */
    portraitChange: canChangePortrait(w, p),
    profile: styleView(w, p, k),
    /** Personalidad: de los tuyos siempre; de los demás, cuando ya se le conoce */
    traits: p.teamId === w.userClubId || k >= 50 ? traitView(p) : null,
    awards: awardsOf(w, p.id).map(a => ({ season: a.season, label: a.label, detail: a.detail })),
    naturalized: p.naturalized ?? null,
    market: p.teamId === w.userClubId && !p.youth ? (() => {
      const list = interestIn(w, p);
      return { listed: !!p.listed, since: p.listed?.since ?? null, level: interestLevel(list), clubs: list.slice(0, 4).map(x => x.name),
        releaseCost: releaseCost(w, p) };
    })() : null,
    naturalization: inSpain(w) && p.teamId === w.userClubId && licenseOf(p) === 'EXT' ? { ...natOptions(w, p), years: seasonsInSpain(p) } : null,
    squadRole: p.teamId === w.userClubId && (!p.youth || p.linked) ? { role: roleOf(w, p), label: ROLE_INFO[roleOf(w, p)].label, minutes: roleMinutes(roleOf(w, p)), status: roleStatus(w, p), recent: p.recentMin ?? [] } : null,
    youth: !!p.youth,
    /** Con el filial: esta temporada, las anteriores y lo que se ha decidido sobre él */
    filial: p.uStats?.gp || p.uHistory?.length || p.youth ? { team: p.teamId && w.clubs[p.teamId] ? filialName(w, p.teamId) : null, season: filialLine(p.uStats), history: p.uHistory ?? [], role: p.filialRole ?? 'rotacion', linked: !!p.linked, debut: p.debut ?? null } : null,
    negotiating: (w.negotiations ?? []).some(n => n.playerId === p.id && n.status === 'open'),
    askingSalary: w.userClubId ? askingSalary(w, p, w.userClubId) : null,
    /** Temporadas anteriores, con el club (nulo: jugó en esa liga, pero no consta dónde) */
    history: p.history.map(h => ({ ...h, club: pastClub(w, h) })),
    /** Esta temporada, competición a competición */
    comps: statComps(w).flatMap(c => {
      const l = c.id === 'U' ? null : lineOf(p, c.id);
      return l?.gp ? [{ id: c.id, name: c.name, team: clubInfo(w, l.team).name, gp: l.gp, ...perGame(l) }] : [];
    }),
    moves: movesView(w, { player: p.id }),
    /** Lesiones, de la última a la más antigua */
    injuries: [...(p.injuries ?? [])].reverse().map(i => ({ type: i.type, severity: i.severity, from: i.from, to: i.to ?? null, cause: i.cause ?? null, expected: i.days,
      back: i.to ? null : addDays(w.date, Math.max(1, p.injury?.daysLeft ?? 1)),
      days: Math.max(0, Math.round((Date.parse(i.to ?? w.date) - Date.parse(i.from)) / 864e5)),
      missed: p.youth && !p.linked ? null : i.to ? i.missed ?? null : (i.missed ?? 0) + gamesMissed(w, p, i) })),
    injuriesSince: w.injuriesSince ?? null,
    seasonStart: `${w.season}-08-20`,
    /** Fin del contrato, cuándo lo firmó y desde cuándo está en el club */
    contractEnd: p.contract ? p.contract.until ?? `${w.season + p.contract.years}-06-30` : null,
    signedOn: p.contract?.signedOn ?? null, joined: p.joined ?? null,
    academy: p.academy ? clubInfo(w, p.academy).name : null, formedIn: p.formedIn ?? null,
    loanFrom: p.loan ? clubInfo(w, p.loan.from).name : null,
    teamName: p.teamId ? clubInfo(w, p.teamId).name : null,
    country: p.country ?? null,
    dorsal: (p.teamId || p.abroad ? clubDorsals(w, p.teamId ?? p.abroad!.clubId).get(p.id) : null) ?? p.dorsal ?? null,
    recentPir: p.recentPir,
    shooting: { fg2: pct(s.fg2m, s.fg2a), fg3: pct(s.fg3m, s.fg3a), ft: pct(s.ftm, s.fta) },
    totals: s,
    groups: ATTR_GROUPS,
  };
}

export function clubSummary(w: World, c: ClubRecord) {
  const table = standings(w, leagueIdOf(w, c.id)), d = defOf(c);
  return {
    id: c.id, name: c.name, short: c.short, city: c.city, color: c.color, prestige: c.prestige,
    league: { id: d.id, name: d.name, the: d.the, short: d.short, tier: d.tier, country: d.country, cut: d.format.playIn ? 10 : d.playoffs[1] }, rosterMax: d.rosterMax,
    salaryBudget: c.salaryBudget, payroll: payroll(w, c.id), balance: Math.round(c.balance), transferBudget: c.transferBudget,
    arenaCapacity: c.arenaCapacity, ticketPrice: c.ticketPrice, fanBase: c.fanBase,
    boardConfidence: c.boardConfidence, objective: goalText(c),
    position: table.findIndex(r => r.clubId === c.id) + 1,
    rosterSize: roster(w, c.id).length,
    arenaName: c.arenaName ?? null,
  };
}

/** Ficha de cualquier club (de la liga o extranjero): datos, últimos y próximos partidos, palmarés y plantilla */
export function clubPageView(w: World, id: string) {
  const c = w.clubs[id], x = w.foreign?.clubs[id];
  if (!c && !x) return null;
  const info = clubInfo(w, id);
  const mine = w.fixtures.filter(f => f.homeId === id || f.awayId === id).sort((a, b) => a.date.localeCompare(b.date));
  const played = mine.filter(f => f.result), next = mine.filter(f => !f.result);
  const user = w.userClubId;
  const people = c ? roster(w, id) : abroadRoster(w, id), bench = benchOf(w, id);
  const rows = people.map(p => playerRow(w, p)).sort((a, b) => a.position - b.position || b.ratingRaw - a.ratingRaw);
  const abroad = c ? null : abroadLeague(w, x!.top ?? ''), table: { clubId: string; w: number; l: number }[] = c ? standings(w, leagueIdOf(w, id)) : abroad?.scores.length ? abroadTable(abroad) : [], row = table.find(r => r.clubId === id);
  const titles = [
    ...[...w.champions.map(t => ({ ...t, league: t.league ?? 'acb' as LeagueId })), ...(w.abroadChampions ?? [])].filter((t, i, l) => t.clubId === id && l.findIndex(x => x.season === t.season && x.league === t.league) === i).map(t => ({ season: t.season, name: LEAGUES[t.league].name })),
    ...(w.promotions ?? []).flatMap(p => p.up.filter(x => x.clubId === id && LEAGUES[x.to as LeagueId]?.tier === 1).map(x => ({ season: p.season, name: `Ascenso a ${LEAGUES[x.to as LeagueId].the}` }))),
    ...(w.titles ?? []).filter(t => t.clubId === id).map(t => ({ season: t.season, name: titleName(t) })),
  ].sort((a, b) => b.season - a.season);
  return {
    id, name: info.name, short: info.short, color: info.color, foreign: info.foreign, own: id === user,
    place: c ? c.city : x!.league ? `${x!.city ?? ''}, ${divisionName(x!.league)}` : x!.city ? `${x!.city}, ${x!.country}` : x!.country,
    coach: c ? coachView(w, id) : null,
    /** A qué aspira y qué puestos quiere reforzar (los demás clubes de la partida) */
    project: c && id !== user ? { ...PROJECT[projectOf(w, c)], needs: posNeeds(w, id).filter(n => n.score >= 4 || n.pos === c.vacancy?.pos).slice(0, 2).map(n => ({ pos: POS_LONG[n.pos], why: n.pos === c.vacancy?.pos ? `se fue ${c.vacancy.name}` : n.count < 2 ? 'tiene poca gente' : 'es donde menos nivel tiene' })) } : null,
    /** Solo el nombre: juega en una división de la que no hay jugadores */
    bare: !c && !!x!.bare, local: !!c || x!.country === countryOfGame(w).name,
    /** Cómo quedó la temporada pasada en su liga, si es de otro país, y si busca entrenador este verano */
    lastSeason: bench?.foreign && bench.place ? { place: bench.place, teams: bench.teams, league: LEAGUES[bench.league].name } : null,
    opening: w.phase === 'offseason' && !careerOf(w).moveTo && !!careerOf(w).openings?.some(o => o.clubId === id),
    league: c ? { id: leagueIdOf(w, id), name: defOf(c).name } : x!.top ? { id: x!.top, name: LEAGUES[x!.top].name } : null,
    arena: (c ?? x)!.arenaCapacity ? { name: (c ?? x)!.arenaName ?? null, capacity: (c ?? x)!.arenaCapacity! } : null,
    position: row ? table.indexOf(row) + 1 : null, record: row ? `${row.w}-${row.l}` : null,
    prestige: c ? c.prestige : foreignPrestige(x!),
    payroll: c ? payroll(w, id) : people.reduce((s, p) => s + (p.contract?.salary ?? 0), 0),
    objective: c ? goalText(c) : null,
    comps: clubComps(w, id).map(k => ({ id: k.id, name: k.name, eliminated: k.eliminated[id] ?? null })),
    /** Con la temporada acabada, qué competición europea le toca en la siguiente (null: ninguna) */
    nextEurope: w.europe && w.europe.season > w.season ? { season: w.europe.season, comp: euroOfPlan(w.europe, id) } : null,
    last: played.slice(-5).reverse().map(f => fixtureView(w, f)), next: next.slice(0, 4).map(f => fixtureView(w, f)),
    versus: user && user !== id ? mine.filter(f => f.homeId === user || f.awayId === user).map(f => fixtureView(w, f)) : [],
    titles, starters: c?.starters ?? [], players: rows,
    moves: movesView(w, { club: id, season: w.season, limit: 40 }),
    /** Su filial en la Liga U */
    filial: c && inLigaU(w, id) ? { name: filialName(w, id), players: youthSquad(w, id).map(p => ({ ...playerRow(w, p), u: filialLine(p.uStats) })).sort((a, b) => b.ratingRaw - a.ratingRaw) } : null,
  };
}

/** Estado colectivo del equipo (0–100) */
export function teamStatus(w: World, clubId: string) {
  const rules = defOf(w.clubs[clubId]);
  const players = roster(w, clubId);
  const avgCond = players.length ? players.reduce((s, p) => s + p.condition, 0) / players.length : 100;
  const avgFatigue = players.length ? players.reduce((s, p) => s + (p.fatigue ?? 0), 0) / players.length : 0;
  return {
    familiarity: Math.round(w.clubs[clubId].familiarity),
    starterChemistry: starterChemistry(w, clubId),
    lockerRoom: Math.round(lockerRoom(w, clubId)),
    condition: Math.round(avgCond),
    fatigue: Math.round(avgFatigue),
    shape: teamShape(w, clubId),
    quotas: {
      homegrown: players.filter(p => licenseOf(p) === 'JFL').length, minHomegrown: rules.minHomegrown,
      nonEu: players.filter(p => licenseOf(p) === 'EXT').length, maxNonEu: rules.maxNonEu, nonEuByMatch: !!rules.nonEuByMatch,
    },
  };
}

/** Lo que cambia de un país a otro en los textos de la interfaz */
export function countryView(w: World) {
  const c = countryOfGame(w);
  return { id: c.id, name: c.name, license: c.license, formed: c.formed, quota: c.quota, cup: c.cup, superCup: { name: c.superCup.name, the: c.superCup.the, short: c.superCup.short, played: !!c.superCup.kind }, junior: c.junior, reserve: reserveLeague(w), pool: poolOf(w) };
}
/** La división que hay por debajo, si sus clubes tienen jugadores (la Segunda FEB) */
const poolOf = (w: World) => (inSpain(w) && Object.values(w.foreign?.clubs ?? {}).some(c => c.league === 'feb2') ? { id: 'feb2', name: divisionName('feb2') } : null);

export function stateView(w: World) {
  const user = w.userClubId ? w.clubs[w.userClubId] : null;
  const next = w.fixtures
    .filter(f => !f.result && user && (f.homeId === user.id || f.awayId === user.id))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const lastUserGame = w.fixtures
    .filter(f => f.result && user && (f.homeId === user.id || f.awayId === user.id))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const fx = (f: typeof next) => f && fixtureView(w, f);
  return {
    id: w.id, managerName: w.managerName, season: w.season, date: w.date, phase: w.phase,
    club: user ? clubSummary(w, user) : null,
    status: user ? teamStatus(w, user.id) : null,
    database: w.database,
    /** Hay pretemporada que preparar o en marcha */
    preseason: !!user?.pre && user.pre.season === w.season && w.date < user.pre.first,
    /** País de la partida, con el nombre de su cupo, sus copas y sus categorías inferiores */
    country: countryView(w),
    nextFixture: fx(next) ?? null,
    /** Puesto, balance y racha de los dos equipos del próximo partido, y tu puesto tras cada jornada */
    matchup: next ? matchup(w, next.homeId, next.awayId) : null,
    places: user ? tableEvolution(w, leagueIdOf(w, user.id)).clubs.find(c => c.id === user.id)?.places ?? [] : [],
    /** Ligas que se juegan en la partida y en qué punto está la tuya */
    leagues: leaguesList(w), abroadLeagues: abroadLeagues(w), leagueStage: user ? stageOf(w, leagueIdOf(w, user.id)) : null,
    lastFixture: fx(lastUserGame) ?? null,
    unread: w.news.slice(0, INBOX_MAX).filter(n => !n.read).length,
    champions: w.champions,
    comps: user ? clubComps(w, user.id).map(c => compSummary(w, c, user.id)) : [],
    live: !!w.live,
    liveMode: w.liveMode ?? 'all',
    /** Previa pendiente de confirmar (el próximo partido es hoy) */
    prematch: !!w.prematch && !w.prematch.confirmed && w.fixtures.some(f => f.id === w.prematch!.fixtureId && !f.result && f.date === w.date),
    pending: w.news.filter(n => n.decision && !n.decision.resolved).length,
    /** Jugadores que faltan para llegar al mínimo con el que se puede seguir (0 si no falta ninguno) */
    missing: missingPlayers(w),
    /** Ya has entrenado antes: al elegir club solo salen los que te llaman */
    rehire: (w.career?.stints.length ?? 0) > 0,
  };
}

export function fixturesView(w: World, clubId?: string, comp?: string, league?: LeagueId) {
  return w.fixtures
    .filter(f => !clubId || f.homeId === clubId || f.awayId === clubId)
    .filter(f => !comp || compOf(f) === comp)
    .filter(f => !league || compOf(f) !== 'liga' || fixtureLeague(f) === league)
    .sort((a, b) => a.date.localeCompare(b.date) || a.homeId.localeCompare(b.homeId))
    .map(f => fixtureView(w, f));
}

// ---------- Competiciones ----------
function compSummary(w: World, c: Competition, clubId?: string) {
  return {
    id: c.id, name: c.name, short: c.short, prestige: c.prestige, stage: c.stage,
    champion: c.champion ? clubInfo(w, c.champion) : null,
    eliminatedIn: clubId ? c.eliminated[clubId] ?? null : null,
  };
}

export function competitionsView(w: World) {
  return {
    season: w.season,
    comps: (w.comps ?? []).map(c => ({ ...compSummary(w, c, w.userClubId ?? undefined), mine: !!w.userClubId && clubComps(w, w.userClubId).includes(c) })),
    titles: (w.titles ?? []).slice().reverse().map(t => ({ ...t, compName: titleName(t) })),
    /** Plazas de la temporada que viene, mientras no empieza */
    next: nextEurope(w),
  };
}

export function competitionView(w: World, id: string) {
  const c = (w.comps ?? []).find(x => x.id === id);
  if (!c) return null;
  const groupsOf = (groups: Competition['groups'], stage: number) => groups.map(g => ({ name: g.name, table: groupTable(w, c, g.name, stage) }));
  const series = (w.fixtures.filter(f => f.comp === id && f.seriesId));
  const seriesIds = new Set(series.map(f => f.seriesId));
  // Eliminatorias jugadas (de todas las rondas): se reconstruyen a partir de los partidos
  const rounds = new Map<string, { round: string; note: string | null; a: ReturnType<typeof clubInfo>; b: ReturnType<typeof clubInfo>; seeds: [number, number] | null; winsA: number; winsB: number; bestOf: number; winner: string | null; score: [number, number] | null }[]>();
  const known = new Map(c.series.map(s => [s.id, s]));
  for (const sid of seriesIds) {
    const games = series.filter(f => f.seriesId === sid).sort((a, b) => a.date.localeCompare(b.date));
    const first = games[0];
    const cur = known.get(sid!);
    const a = cur?.a ?? first.homeId, b = cur?.b ?? first.awayId;
    const winsA = games.filter(f => f.result && (f.result.home > f.result.away ? f.homeId : f.awayId) === a).length;
    const winsB = games.filter(f => f.result).length - winsA;
    // «Play-in (7.º contra 8.º)»: los partidos del play-in van juntos, cada uno con su nota
    const [, roundName, note = null] = (first.label ?? '').replace(/, partido \d+$/, '').replace(new RegExp(`^(${c.name}|${c.short}), `), '').replace(/^./, x => x.toUpperCase()).match(/^(.*?)(?: \((.+)\))?$/)!;
    const bestOf = cur?.bestOf ?? (games.length > 1 ? (id === 'EL' ? 5 : 3) : 1);
    const need = Math.ceil(bestOf / 2);
    const winner = cur?.winner ?? (winsA >= need ? a : winsB >= need ? b : null);
    const list = rounds.get(roundName) ?? [];
    // A partido único se enseña el resultado
    const only = bestOf === 1 ? games.find(f => f.result) : undefined;
    const score: [number, number] | null = only ? (only.homeId === a ? [only.result!.home, only.result!.away] : [only.result!.away, only.result!.home]) : null;
    const seeds: [number, number] | null = c.table ? [c.table.indexOf(a) + 1, c.table.indexOf(b) + 1] : null;
    list.push({ round: roundName, note: note === 'plaza 8' ? 'Por la octava plaza' : note && note.charAt(0).toUpperCase() + note.slice(1), a: clubInfo(w, a), b: clubInfo(w, b), seeds, winsA, winsB, bestOf, winner, score });
    rounds.set(roundName, list);
  }
  return {
    ...compSummary(w, c, w.userClubId ?? undefined),
    groups: groupsOf(c.groups, c.stageIndex),
    pastGroups: c.pastGroups.map(p => ({ stage: Number(p.stage) === 0 ? 'Fase regular' : 'Octavos de final', groups: groupsOf(p.groups, Number(p.stage)) })),
    rounds: [...rounds.entries()].map(([name, list]) => ({ name, series: list })),
    /** Euroliga desde 2027-28: conferencias y, durante la temporada, cómo ha entrado cada club */
    conferences: c.conferences ?? null,
    entry: c.ways && w.europe?.season === w.season ? entryView(w, w.europe.EL, c.ways, w.europe.licences.until) : null,
    fixtures: fixturesView(w, undefined, id).filter(f => f.home.foreign === false || f.away.foreign === false || f.phase === 'ko'),
    userClubId: w.userClubId,
  };
}

export function seriesView(w: World, league: LeagueId = userLeague(w)) {
  return w.series.filter(s => seriesLeague(s) === league).map(s => ({
    ...s,
    high: { id: s.highSeed, name: w.clubs[s.highSeed]?.name, short: w.clubs[s.highSeed]?.short },
    low: { id: s.lowSeed, name: w.clubs[s.lowSeed]?.name, short: w.clubs[s.lowSeed]?.short },
  }));
}

const PLAY_LABEL: Record<string, string> = { transition: 'Contraataque', putback: 'Tras rebote de ataque' };
function reportView(w: World, r: MatchReport, lines: PlayerLine[]) {
  const who = (id: string) => ({ id, name: lines.find(l => l.playerId === id)?.name ?? w.players[id]?.name ?? '—' });
  const run = (s: Stretch | null) => s && { ...s, five: s.five.map(who) };
  return { ...r, good: run(r.good), bad: run(r.bad), fives: r.fives.map(f => ({ ...f, players: f.ids.map(who).sort((a, b) => (w.players[a.id]?.position ?? 3) - (w.players[b.id]?.position ?? 3)) })),
    plays: r.plays.map(p => ({ ...p, label: TACTIC_OPTIONS.plays.find(x => x.key === p.key)?.label ?? PLAY_LABEL[p.key] ?? p.key })) };
}

/** Entrenador de un club para la previa y su ficha */
export function coachView(w: World, clubId: string) {
  const c = coachOf(w, clubId);
  if (!c) return null;
  const years = w.season - (c.log.at(-1)?.from ?? w.season);
  return {
    name: c.name, tags: styleTags(c), vs: c.vs ? { won: c.vs[1], lost: c.vs[0] } : null, since: c.since,
    time: c.early ? 'Ya estaba en el club cuando empezaste la partida' : years > 0 ? `${years + 1}.ª temporada en el club` : c.since.slice(5) > '09-15' || c.since.slice(5) < '07-01' ? 'Llegó con la temporada empezada' : 'Primera temporada en el club',
    past: c.log.slice(0, -1).map(l => l.club).reverse().slice(0, 3),
    /** ¿Está imponiendo su idea o cediendo? */
    mood: losing(w, clubId, w.date) ? 'Lleva una mala racha: ha simplificado el juego y se adapta más a lo que tiene.' : authority(w, c, w.date) < 0.45 && years === 0 ? 'Aún no ha impuesto del todo su idea.' : null,
  };
}

/** Qué ha cambiado en su plan desde el último partido contra ti */
function planChanges(w: World, clubId: string, now: Tactic): string[] {
  const last = w.clubs[clubId]?.lastPlan, k = planKey(now);
  if (!last || last.date.slice(0, 4) < String(w.season)) return [];
  const out: string[] = [], opt = (l: { key: string; label: string }[], key: string) => (l.find(x => x.key === key)?.label ?? key).toLowerCase();
  if (last.pnr !== k.pnr) out.push(`contra el bloqueo directo pasan de «${opt(TACTIC_OPTIONS.pnrCoverage, last.pnr)}» a «${opt(TACTIC_OPTIONS.pnrCoverage, k.pnr)}»`);
  if (last.focus !== k.focus) out.push(k.focus === 'negar_triple' ? 'van a salir más a los tiradores' : k.focus === 'cerrar_zona' ? 'van a cerrar más la zona' : 'vuelven a una defensa equilibrada');
  if (last.pace !== k.pace) out.push(k.pace === 'alto' ? 'quieren correr más' : k.pace === 'lento' ? 'quieren jugar más despacio' : 'jugarán a un ritmo normal');
  return out;
}

export function gameView(w: World, gameId: string) {
  const g = w.games[gameId];
  if (!g) return null;
  const box = g.box as Omit<GameResult, 'events'>;
  const events = (g.events as GameResult['events'] | undefined) ?? [];
  const lines = (pl: PlayerLine[]) => pl.map(l => { const p = w.players[l.playerId]; return { ...l, pir: pir(l), min: Math.round(l.seconds / 60), portrait: p ? portraitUrl(w, p) : null }; });
  const f = w.fixtures.find(x => x.result?.gameId === gameId);
  // Un partido del filial: los equipos se llaman de otra manera y los dorsales son los suyos
  const u = g.filial ? w.ligaU?.fixtures.find(x => x.gameId === gameId) : undefined;
  const club = (id: string) => { const c = clubInfo(w, id); return { id, name: g.filial ? filialName(w, id) : c.name, short: c.short, color: c.color, foreign: c.foreign }; };
  // Quinteto inicial por puestos y dorsales, para repetir el partido en la pista
  const cast = (pl: PlayerLine[], clubId: string, num = g.filial ? dorsalsOf(pl.map(l => w.players[l.playerId]).filter(Boolean)) : clubDorsals(w, clubId)) => ({
    starters: pl.filter(l => l.started).map(l => l.playerId).sort((x, y) => (w.players[x]?.position ?? 3) - (w.players[y]?.position ?? 3) || (w.players[x]?.heightCm ?? 0) - (w.players[y]?.heightCm ?? 0)),
    // Quien ya no está en el club conserva el suyo si no lo lleva otro
    dorsals: Object.fromEntries(pl.map((l, i) => { const d = w.players[l.playerId]?.dorsal; return [l.playerId, num.get(l.playerId) ?? (d != null && ![...num.values()].includes(d) ? d : 80 + i)]; })),
  });
  const detailed = events.some(e => e.d?.k === 'shot');
  return {
    id: g.id, date: g.date,
    filial: !!g.filial,
    comp: g.filial ? 'ligau' : f ? compOf(f) : 'liga', compName: g.filial ? reserveLeague(w) : f ? compName(w, f) : LEAGUES[mainLeague(w)].name, label: u ? uLabel(u) : f?.label ?? null, neutral: !!(u ?? f)?.neutral,
    attendance: f?.crowd?.attendance ?? null, capacity: f?.crowd ? w.clubs[f.homeId]?.arenaCapacity ?? null : null,
    home: { ...box.home, players: lines(box.home.players), club: club(g.homeId), ...cast(box.home.players, g.homeId) },
    away: { ...box.away, players: lines(box.away.players), club: club(g.awayId), ...cast(box.away.players, g.awayId) },
    periods: box.periods, leadChanges: box.leadChanges ?? null, ties: box.ties ?? null,
    injuries: (box.injuries ?? []).map(id => ({ id, name: w.players[id]?.name ?? '—' })),
    events,
    /** Dibujo de las jugadas de la pizarra que salieron, para repetirlas en la pista */
    drawn: g.drawn ?? {},
    /** Uso de las jugadas de la pizarra en el partido (solo tu equipo) */
    ownPlays: g.filial ? [] : Object.entries((g.homeId === w.userClubId ? box.home : g.awayId === w.userClubId ? box.away : null)?.own ?? {}).map(([pid, c]) => ({ id: pid, ...c })).sort((a, b) => b.n - a.n),
    /** Evolución del marcador y tiros (partidos jugados desde la versión 0.24) */
    flow: events.length ? gameFlow(events, f?.neutral ? 0 : 3) : null,
    shots: detailed ? shotList(events, g.homeId) : null,
    /** Dónde se decidió, visto desde tu lado */
    report: g.report ? reportView(w, g.report, (g.report.side ? box.away : box.home).players) : null,
  };
}

export function freeAgentsView(w: World) {
  return freeAgents(w)
    .map(p => ({ ...playerRow(w, p), asking: w.userClubId ? askingSalary(w, p, w.userClubId) : marketSalary(p, w) }))
    .sort((a, b) => b.ratingRaw - a.ratingRaw);
}

export function leadersView(w: World, league: LeagueId = userLeague(w)) {
  const all = Object.values(w.players).flatMap(p => { const l = lineOf(p, league); return l && l.gp >= 3 ? [{ p, l }] : []; });
  const top = (key: 'pts' | 'reb' | 'ast' | 'pir') =>
    all.map(({ p, l }) => ({ id: p.id, name: p.name, team: clubInfo(w, l.team).short, value: Math.round((l[key] / l.gp) * 10) / 10 }))
      .sort((a, b) => b.value - a.value).slice(0, 10);
  return { pts: top('pts'), reb: top('reb'), ast: top('ast'), pir: top('pir') };
}

// ---------- Ojeo ----------
export function scoutingView(w: World) {
  const targetName = (a: { kind: ScoutKind; targetId: string; criteria?: SearchCriteria }) =>
    a.kind === 'search' ? criteriaLabel(w, a.criteria ?? normalizeCriteria(undefined)) : a.kind === 'league' ? leagueTarget(w, a.targetId)
      : a.kind === 'player' ? (w.players[a.targetId]?.name ?? 'Jugador retirado') : (w.clubs[a.targetId]?.name ?? w.foreign?.clubs[a.targetId]?.name ?? 'Club desaparecido');
  return {
    max: MAX_SCOUTS,
    scouts: (w.scouts ?? []).map(s => {
      const a = (w.assignments ?? []).find(x => x.scoutId === s.id);
      return { ...s, assignment: a ? { id: a.id, kind: a.kind, targetId: a.targetId, targetName: targetName(a), days: a.days, done: Math.min(a.days, a.done), repeat: !!a.repeat } : null };
    }),
    /** Encargos esperando a que quede libre un ojeador, por orden */
    queue: (w.assignments ?? []).filter(a => !a.scoutId).map(a => ({ id: a.id, kind: a.kind, targetId: a.targetId, targetName: targetName(a) })),
    pool: w.scoutPool ?? [],
    /** Ligas y competiciones que se pueden mandar a ver, con lo que se tarda (el mejor ojeador libre o, si no hay, el mejor) */
    leagues: (() => { const j = freeScout(w)?.judging ?? Math.max(0, ...(w.scouts ?? []).map(s => s.judging)); return scoutTargets(w).map(t => ({ ...t, days: leagueDays(w, t.id, j), busy: (w.assignments ?? []).some(a => a.kind === 'league' && a.targetId === t.id) })); })(),
    reports: (w.scoutReports ?? []).map(r => ({
      id: r.id, date: r.date, kind: r.kind, targetId: r.targetId, scoutName: r.scoutName, targetName: targetName(r),
      results: r.results?.filter(x => w.players[x.playerId]).map(x => ({
        ...playerRow(w, w.players[x.playerId]), verdict: x.verdict, note: x.note ?? null, shortlisted: !!w.shortlist?.includes(x.playerId),
      })) ?? null,
    })),
    clubs: activeLeagues(w).flatMap(id => leagueClubs(w, id)).filter(c => c.id !== w.userClubId).map(c => {
      const players = roster(w, c.id);
      const avg = players.length ? Math.round(players.reduce((s, p) => s + knowledgeOf(w, p), 0) / players.length) : 0;
      return { id: c.id, name: c.name, short: c.short, color: c.color, league: defOf(c).name, knowledge: avg };
    }).sort((a, b) => a.name.localeCompare(b.name)),
    /** Clubes de otras ligas europeas, agrupables por país */
    abroad: [...abroadByClub(w)].map(([id, players]) => {
      const c = clubInfo(w, id);
      const avg = players.length ? Math.round(players.reduce((s, p) => s + knowledgeOf(w, p), 0) / players.length) : 0;
      return { id, name: c.name, short: c.short, color: c.color, country: c.country ?? 'Otros', knowledge: avg };
    }).sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name)),
  };
}

// ---------- Necesidades de la plantilla (mercado) ----------
/**
 * Por puesto: cuántos hay, la media del titular y la del segundo (escala 1–20), y qué falta.
 * Se compara con lo habitual en la liga para el titular: el punto débil es el puesto más lejos de la media de la liga.
 */
export function squadNeeds(w: World) {
  const uid = w.userClubId;
  if (!uid) return [];
  const r20 = (v: number) => Math.round(v / 5);
  const mine = roster(w, uid);
  const league = leagueClubs(w, leagueIdOf(w, uid)).map(c => c.id).filter(id => id !== uid);
  const rows = [1, 2, 3, 4, 5].map(pos => {
    const here = mine.filter(p => p.position === pos).sort((a, b) => overall(b) - overall(a));
    const starters = league.map(id => roster(w, id).filter(p => p.position === pos).map(overall).sort((a, b) => b - a)[0] ?? 0);
    const leagueTop = starters.reduce((s, x) => s + x, 0) / Math.max(1, starters.length);
    const first = here[0] ? overall(here[0]) : 0, second = here[1] ? overall(here[1]) : 0;
    const expiring = here.filter(p => (p.contract?.years ?? 9) <= 1).length;
    const gap = leagueTop - first;
    const need: 'urgente' | 'mejorable' | 'profundidad' | 'cubierto' =
      here.length === 0 || gap >= 6 ? 'urgente' : gap >= 2 ? 'mejorable' : here.length < 2 || first - second > 8 ? 'profundidad' : 'cubierto';
    return {
      position: pos, pos: POS[pos], count: here.length, first: here[0] ? r20(first) : null, second: here[1] ? r20(second) : null,
      leagueStarter: r20(leagueTop), expiring, need, firstName: here[0]?.name ?? null,
      note: need === 'urgente' ? (here.length ? `Tu titular está bastante por debajo del titular medio de la liga (${r20(first)} frente a ${r20(leagueTop)}).` : 'No tienes a nadie en este puesto.')
        : need === 'mejorable' ? `Tu titular (${r20(first)}) está algo por debajo del titular medio de la liga (${r20(leagueTop)}).`
        : need === 'profundidad' ? (here.length < 2 ? 'Solo tienes un jugador: si se lesiona, no hay recambio.' : 'Mucha distancia entre el titular y el suplente.')
        : 'Bien cubierto.',
    };
  });
  return rows;
}

// ---------- Traspasos ----------
export function transferInfo(w: World, p: PlayerRecord) {
  if ((!p.teamId && !p.abroad) || p.teamId === w.userClubId) return null;
  const k = knowledgeOf(w, p);
  return { clause: releaseClause(p, w), value: k >= 60 ? transferValue(p, w) : null, onLoan: !!p.loan, abroad: !!p.abroad };
}

/** Roles y minutos de la plantilla */
export function rolesView(w: World) {
  const c = w.clubs[w.userClubId!];
  const squad = matchTeam(w, c.id, true).players.map(p => p.id);
  return {
    roles: Object.entries(ROLE_INFO).map(([key, r]) => ({ key, label: r.label, minutes: r.minutes, text: r.text })),
    /** Minutos que suman los roles de los convocados para el próximo partido (un partido tiene 200) */
    squadMinutes: available(w, c.id).filter(p => squad.includes(p.id)).reduce((s, p) => s + roleMinutes(roleOf(w, p)), 0),
    players: available(w, c.id).sort((a, b) => overall(b) - overall(a)).map(p => {
      const role = roleOf(w, p);
      return {
        ...playerRow(w, p),
        role, roleLabel: ROLE_INFO[role].label, target: roleMinutes(role),
        source: p.squadRole ? 'entrenador' : p.contract?.role ? 'contrato' : 'calidad',
        promised: p.contract?.role ?? null, promisedLabel: p.contract?.role ? ROLE_INFO[p.contract.role].label : null,
        expected: expectedRole(w, p, c.id),
        recent: p.recentMin ?? [], recentAvg: Math.round(recentMpg(p) * 10) / 10, seasonAvg: Math.round(mpgOf(p) * 10) / 10,
        status: roleStatus(w, p),
        traits: traitView(p),
        called: squad.includes(p.id),
      };
    }),
  };
}

export type LicenseFilter = 'todas' | 'JFL' | 'COM' | 'EXT' | 'sin-ext';
export const licenseMatch = (p: PlayerRecord, f: LicenseFilter | undefined) =>
  !f || f === 'todas' || (f === 'sin-ext' ? licenseOf(p) !== 'EXT' : licenseOf(p) === f);

/** Qué jugadores con contrato se enseñan: los de una liga de la partida (o los de todas), los de Segunda FEB, los del resto de Europa… */
export type ListWhere = 'liga' | LeagueId | 'feb2' | 'europa' | 'todos' | 'seguimiento';
export function transferListView(w: World, pos?: number, where: ListWhere = 'liga', country?: string,
  opts: { maxAge?: number; license?: LicenseFilter } = {}) {
  if (where === 'seguimiento') {
    return (w.shortlist ?? []).map(id => w.players[id]).filter(Boolean)
      .filter(p => !pos || p.position === pos)
      .map(p => ({
        ...playerRow(w, p), transfer: p.teamId === w.userClubId ? null : transferInfo(w, p),
        free: !p.teamId && !p.abroad, years: p.contract?.years ?? null,
        negotiating: (w.negotiations ?? []).some(n => n.playerId === p.id && n.status === 'open'),
      }));
  }
  return Object.values(w.players)
    .filter(p => {
      if (where === 'todos') return !!(p.teamId || p.abroad);
      if (where === 'liga') return !!p.teamId;
      return inWhere(w, p, where);
    })
    .filter(p => p.teamId !== w.userClubId && !p.youth && (!pos || p.position === pos))
    .filter(p => !country || (p.abroad && clubInfo(w, p.abroad.clubId).country === country))
    .filter(p => (!opts.maxAge || p.age <= opts.maxAge) && licenseMatch(p, opts.license))
    .map(p => ({ ...playerRow(w, p), transfer: transferInfo(w, p) }))
    .sort((a, b) => b.ratingRaw - a.ratingRaw)
    // Una liga entera cabe; de Europa, los 400 mejores que cumplen los filtros (ya filtrados aquí, no después)
    .slice(0, where === 'europa' || where === 'todos' ? 400 : Infinity);
}

export function offersView(w: World) {
  return (w.offers ?? []).filter(o => w.players[o.playerId]?.teamId === w.userClubId).map(o => ({
    ...o, player: playerRow(w, w.players[o.playerId]), value: transferValue(w.players[o.playerId], w), club: clubInfo(w, o.clubId),
    newsId: w.news.find(n => n.decision?.payload?.offerId === o.id)?.id ?? null,
  }));
}

/** Ánimo de un jugador del usuario: hacia dónde va y por qué */
export function moodView(w: World, p: PlayerRecord, ctx = moodContext(w, p.teamId!, lockerRoom(w, p.teamId!))) {
  const factors = moodFactors(w, p, ctx), target = Math.round(moodTarget(factors));
  return { value: Math.round(p.morale), target, trend: target > p.morale + 4 ? 'sube' as const : target < p.morale - 4 ? 'baja' as const : 'igual' as const, factors: factors.slice(0, 7) };
}

/** Vestuario: ambiente, jerarquía, ánimo de cada uno, reuniones, mentores y disciplina */
export function lockerView(w: World) {
  const user = w.userClubId!, c = w.clubs[user], s = peopleOf(w);
  const locker = lockerRoom(w, user), ctx = moodContext(w, user, locker);
  const list = roster(w, user), cap = captainOf(w, user);
  const since = (d: string | undefined, n: number) => (d ? Math.max(0, n - Math.round((Date.parse(w.date) - Date.parse(d)) / 864e5)) : 0);
  const players = [...list].sort((a, b) => a.position - b.position || overall(b) - overall(a)).map(p => {
    const inf = influence(w, p, ctx.ranking), t = talkOptions(w, p), role = roleOf(w, p);
    return {
      id: p.id, name: p.name, pos: POS[p.position], age: p.age, portrait: portraitUrl(w, p), mood: moodView(w, p, ctx), rapport: Math.round(p.rapport),
      influence: inf, influenceLabel: influenceLabel(inf), role: ROLE_INFO[role].label, minutes: roleMinutes(role), recent: p.recentMin?.length ? Math.round(p.recentMin.reduce((a, b) => a + b, 0) / p.recentMin.length) : null,
      traits: traitView(p), talk: t, captain: cap?.id === p.id, wantsOut: !!p.wantsOut, benched: p.benched && p.benched >= w.date ? p.benched : null,
      promise: (w.promises ?? []).some(x => x.playerId === p.id), loan: !!p.loan,
    };
  });
  const young = Object.values(w.players).filter(p => p.teamId === user && p.age <= 23).sort((a, b) => Number(!!a.youth) - Number(!!b.youth) || overall(b) - overall(a));
  return {
    locker: Math.round(locker), label: locker >= 78 ? 'Una piña' : locker >= 66 ? 'Buen ambiente' : locker >= 52 ? 'Normal, con roces' : locker >= 38 ? 'Tenso' : 'Roto',
    average: Math.round(list.reduce((a, p) => a + p.morale, 0) / Math.max(1, list.length)), last: { won: ctx.won5, played: ctx.n5 },
    captain: cap ? { id: cap.id, name: cap.name, named: c.captain === cap.id, portrait: portraitUrl(w, cap) } : null,
    players,
    meeting: { wait: since(s.meeting, MEETING_DAYS), options: Object.entries(MEETING).map(([key, v]) => ({ key, ...v })) },
    activities: { wait: since(s.activity, ACTIVITY_DAYS), options: Object.entries(ACTIVITIES).map(([key, v]) => ({ key, ...v })) },
    mentors: list.filter(p => canMentor(w, p)).map(p => ({ id: p.id, name: p.name, traits: traitView(p).filter(t => t.good).map(t => t.label), busy: list.concat(young).filter((q, i, a) => a.indexOf(q) === i && q.mentor === p.id).length })),
    young: young.slice(0, 14).map(p => ({ id: p.id, name: p.name, pos: POS[p.position], age: p.age, youth: !!p.youth, portrait: portraitUrl(w, p), mentor: p.mentor ?? null })),
    incidents: s.incidents.slice(0, 12).map(i => ({ id: i.id, date: i.date, playerId: w.players[i.playerId] ? i.playerId : null, name: i.name, text: INCIDENT_LABEL[i.type], severity: i.severity,
      action: i.action ? ACTION_LABEL[i.action] ?? i.action : null, newsId: i.action ? null : w.news.find(n => n.decision?.payload?.incidentId === i.id && !n.decision.resolved)?.id ?? null })),
  };
}
const INCIDENT_LABEL: Record<string, string> = { tarde: 'Llegó tarde al entrenamiento', bronca: 'Bronca con un compañero', redes: 'Queja en redes sociales', noche: 'Salida nocturna antes de un partido' };

/** Movimientos del mercado (de un club o de todos), del más reciente al más antiguo */
export function movesView(w: World, opts: { club?: string; season?: number; limit?: number; player?: string } = {}) {
  // En la Primera FEB interesa lo que se mueve en su división, con jugadores de menos nivel
  const leagueAt = (id: string | null) => (id && w.clubs[id] ? leagueIdOf(w, id) : null);
  const barFor = (id: string | null) => { const l = leagueAt(id); return l && LEAGUES[l].tier > 1 ? 54 : 64; };
  return (w.moves ?? [])
    .filter(m => (!opts.player || m.playerId === opts.player) && (!opts.club || m.from === opts.club || m.to === opts.club) && (!opts.season || m.season === opts.season))
    // Las bajas y fichajes de jugadores de muy poco nivel no son noticia
    .filter(m => opts.club || opts.player || m.from === w.userClubId || m.to === w.userClubId || m.ovr >= Math.min(barFor(m.from), barFor(m.to)))
    .slice(0, opts.limit ?? 80)
    .map(m => {
      const side = (id: string | null, name?: string | null) => (id ? { ...clubInfo(w, id), name: name ?? clubInfo(w, id).name } : null);
      return { id: m.id, date: m.date, kind: m.kind, playerId: w.players[m.playerId] ? m.playerId : null, name: m.name, pos: POS[m.pos as 1], age: m.age,
        from: side(m.from, m.fromName), to: side(m.to, m.toName), fee: m.fee ?? null, salary: m.from === w.userClubId || m.to === w.userClubId ? m.salary ?? null : null,
        years: m.years ?? null, until: m.until ?? null, leagues: [...new Set([leagueAt(m.from), leagueAt(m.to)].filter(Boolean))] };
    });
}

/** Actualidad del mercado: plazos, inscripciones, rumores, movimientos y lo que tienes entre manos */
export function marketLiveView(w: World) {
  const user = w.userClubId!;
  const last = signingDeadline(w), def = defOf(w.clubs[user]);
  const days = Math.round((Date.parse(last) - Date.parse(w.date)) / 864e5);
  // ¿Se puede fichar en otros clubes de la liga? (uno cualquiera sirve de prueba)
  const other = Object.values(w.players).find(p => p.teamId && p.teamId !== user && w.clubs[p.teamId] && leagueIdOf(w, p.teamId) === def.id);
  return {
    window: { phase: w.phase, domestic: canSign(w, user, other), all: canSign(w, user), why: windowClosed(w, user), allCloses: def.deadline === 'todo', league: def.name, until: w.phase === 'regular' && days >= 0 ? last : null, daysLeft: w.phase === 'regular' && days >= 0 ? days : null, closed: !canSign(w, user) },
    inscriptions: { used: w.phase === 'regular' || w.phase === 'playoffs' ? inscriptions(w, user).length : 0, max: MAX_INSCRIPTIONS },
    rumours: w.press.filter(p => p.trust && p.playerId && w.players[p.playerId] && Date.parse(w.date) - Date.parse(p.date) <= 60 * 864e5).slice(0, 14).map(p => {
      const pl = w.players[p.playerId!];
      const at = pl.teamId ?? pl.abroad?.clubId ?? null;
      return { id: p.id, date: p.date, headline: p.headline, body: p.body, outlet: p.outlet ?? '', trust: p.trust!, state: rumourState(w, p), club: p.clubId ? clubInfo(w, p.clubId) : null,
        player: { id: pl.id, name: pl.name, pos: POS[pl.position], age: pl.age, portrait: portraitUrl(w, pl), team: at ? clubInfo(w, at).short : null, own: pl.teamId === user } };
    }),
    moves: movesView(w, { limit: 110 }),
    negotiations: (w.negotiations ?? []).filter(n => n.status === 'open' && w.players[n.playerId]).map(n => {
      const pl = w.players[n.playerId], ask = [...n.rounds].reverse().find(r => r.by === 'agent')?.terms;
      return { id: n.id, kind: n.kind, expires: n.expires, patience: n.patience, fee: n.fee ?? null, next: n.next ?? null, rival: n.rival ?? null, salary: ask?.salary ?? null, years: ask?.years ?? null,
        player: { id: pl.id, name: pl.name, pos: POS[pl.position], age: pl.age, portrait: portraitUrl(w, pl) } };
    }),
    offers: offersView(w),
    desk: deskView(w),
    payables: (w.payables ?? []).filter(x => x.clubId === user).sort((a, b) => a.due.localeCompare(b.due)).map(x => ({ concept: x.concept, amount: x.amount, due: x.due })),
  };
}

// ---------- Club: cuerpo técnico, entrenamiento, instalaciones y cantera ----------
export function staffView(w: World) {
  const c = w.clubs[w.userClubId!];
  const t = trainingOf(c);
  return {
    staff: ROLES.map(role => ({ role, roleName: ROLE_NAME[role], member: (w.staff ?? []).find(s => s.role === role) ?? null })),
    pool: (w.staffPool ?? []).map(s => ({ ...s, roleName: ROLE_NAME[s.role] })),
    training: { focus: t.focus, intensity: t.intensity },
    focusOptions: Object.entries(FOCUS_LABEL).map(([key, label]) => ({ key, label })),
    intensityOptions: Object.entries(INTENSITY_LABEL).map(([key, label]) => ({ key, label })),
  };
}

export function facilitiesView(w: World) {
  const c = w.clubs[w.userClubId!];
  return {
    levels: c.facilities ?? { training: 2, youth: 2, commercial: 2 },
    arena: { capacity: c.arenaCapacity, name: c.arenaName ?? null, max: (c.arenaBase ?? c.arenaCapacity) + ARENA_MAX_EXTRA },
    projects: (c.projects ?? []).map(p => ({ ...p, name: FACILITY_NAME[p.kind] })),
    options: facilityOptions(w, c),
    balance: Math.round(c.balance), confidence: c.boardConfidence,
  };
}

// ---------- Táctica y convocatoria ----------
/** Comprueba una convocatoria manual: de 8 a 12 jugadores propios y los cupos de la liga */
export function validateSquad(w: World, clubId: string, ids: string[], quotas = true): string[] {
  const own = available(w, clubId);
  const set = [...new Set(ids)].filter(id => own.some(p => p.id === id));
  if (set.length < 8 || set.length > MATCHDAY_SQUAD) throw new Error(`La convocatoria debe tener entre 8 y ${MATCHDAY_SQUAD} jugadores (ahora ${set.length}).`);
  if (!quotas) return set;
  const chosen = own.filter(p => set.includes(p.id));
  const ext = chosen.filter(p => licenseOf(p) === 'EXT').length;
  const rules = defOf(w.clubs[clubId]);
  if (ext > rules.maxNonEu) throw new Error(`En liga y Copa solo puedes convocar ${rules.maxNonEu} extracomunitarios (llevas ${ext}).${playsEurope(w, w.clubs[clubId]) ? ' Si esta lista es solo para Europa, asígnala a Europa y podrás convocar a todos.' : ''}`);
  const needJfl = Math.min(rules.minHomegrown, own.filter(p => licenseOf(p) === 'JFL').length);
  const jfl = chosen.filter(p => licenseOf(p) === 'JFL').length;
  if (jfl < needJfl) throw new Error(`Necesitas al menos ${needJfl} ${countryOfGame(w).quota} en la convocatoria (llevas ${jfl}).`);
  return set;
}

export const PLAY_KEYS = ['pickAndRoll', 'horns', 'handoff', 'post', 'isolation', 'offScreen', 'cutsMotion', 'flex', 'drive'] as const;

/** Sistemas, defensas e instrucciones con sus textos (los usan Táctica y la previa) */
export const TACTIC_OPTIONS = {
  plays: [
    { key: 'pickAndRoll', label: 'Pick and roll', text: 'Bloqueo directo del pívot al base: triple, penetración o continuación.' },
    { key: 'horns', label: 'Cuernos', text: 'Dos interiores en los codos; el base elige lado. Lee bien las ayudas.' },
    { key: 'handoff', label: 'Mano a mano', text: 'Entrega y bloqueo para los escoltas: tiros liberados tras bote.' },
    { key: 'post', label: 'Juego de poste', text: 'Balón dentro para los interiores, de espaldas al aro.' },
    { key: 'isolation', label: 'Aislamiento', text: 'Uno contra uno de tu mejor creador; pocas asistencias.' },
    { key: 'offScreen', label: 'Salida de bloqueos', text: 'Bloqueos indirectos para que los tiradores reciban liberados.' },
    { key: 'cutsMotion', label: 'Cortes y movimiento', text: 'Circulación y cortes: muchas asistencias, buen tiro.' },
    { key: 'flex', label: 'Flex', text: 'Bloqueos ciegos y cortes de lado a lado: canastas cerca del aro para aleros y ala-pívots.' },
    { key: 'drive', label: 'Penetración', text: 'Ataques directos al aro: bandejas y faltas.' },
  ],
  defense: [
    { key: 'individual', label: 'Individual', text: 'Cada uno con su par. La base de todo.' },
    { key: 'zona23', label: 'Zona 2-3', text: 'Cierra la zona y protege el rebote, pero concede triples.' },
    { key: 'zona32', label: 'Zona 3-2', text: 'Presiona el perímetro; sufre en la pintura y el poste.' },
    { key: 'zona131', label: 'Zona 1-3-1', text: 'Busca pérdidas y trampas en las esquinas; arriesga el rebote.' },
  ],
  pnrCoverage: [
    { key: 'drop', label: 'Hundirse', text: 'El grande protege el aro y concede el tiro de media distancia.' },
    { key: 'hedge', label: 'Flash', text: 'El grande sale un momento al bote: incomoda pero puede dejar libre al que continúa.' },
    { key: 'switch', label: 'Cambiar', text: 'Se cambia en todos los bloqueos: sin ventajas claras, pero con emparejamientos raros.' },
    { key: 'blitz', label: 'Trampa', text: 'Dos al balón: provoca pérdidas, pero si el pase sale hay tiro abierto.' },
  ],
  clock: [
    { key: 'normal', label: 'Normal', text: 'Cada posesión dura lo que pida la jugada.' },
    { key: 'agotar', label: 'Agotar posesiones', text: 'Posesiones largas para proteger una ventaja: menos tiros (y algo peores) para los dos.' },
    { key: 'rapido', label: 'Jugar rápido', text: 'Tiros pronto y salir a correr tras rebote: más posesiones para remontar.' },
  ],
  fouls: [
    { key: 'normal', label: 'Normal', text: 'Se defiende con el contacto habitual.' },
    { key: 'evitar', label: 'Evitar faltas', text: 'Defensa más blanda para no cargarse de faltas ni dar bonus.' },
    { key: 'tactica', label: 'Falta táctica al final', text: 'Perdiendo de 1 a 9 en el último minuto y cuarto, se para el reloj haciendo falta al peor tirador de libres.' },
  ],
  defFocus: [
    { key: 'equilibrada', label: 'Equilibrada', text: 'Sin prioridad: se defiende todo por igual.' },
    { key: 'cerrar_zona', label: 'Cerrar la zona', text: 'Ayudas pronto y pintura llena: concede más triples (y mejor defendidos dentro).' },
    { key: 'negar_triple', label: 'Negar el triple', text: 'Se sale fuerte a los tiradores: llegan más penetraciones al aro.' },
  ],
  rotation: [
    { key: 'corta', label: 'Corta', text: 'Los mejores juegan más minutos y tardan más en descansar.' },
    { key: 'normal', label: 'Normal', text: 'Reparto habitual de minutos.' },
    { key: 'larga', label: 'Larga', text: 'Se rota antes: más frescura y menos desgaste, más minutos para el banquillo.' },
  ],
  planWhen: [
    { key: 'perdiendo', label: 'Si vamos perdiendo', text: 'Por al menos los puntos indicados, desde el cuarto indicado.' },
    { key: 'ganando', label: 'Si vamos ganando', text: 'Por al menos los puntos indicados, desde el cuarto indicado.' },
    { key: 'final_igualado', label: 'Final igualado', text: 'Últimos 3 minutos del último cuarto (y prórroga) con una diferencia de como mucho esos puntos.' },
  ],
  shots: [{ key: -1, label: 'Menos' }, { key: 0, label: 'Normal' }, { key: 1, label: 'Más' }],
  zone: [{ key: 'auto', label: 'Lo que salga' }, { key: 'dentro', label: 'Cerca del aro' }, { key: 'triple', label: 'Triple' }],
  defenseStyle: [{ key: 'conservadora', label: 'Conservadora' }, { key: 'normal', label: 'Normal' }, { key: 'agresiva', label: 'Agresiva' }],
};

/** Limpia las instrucciones que llegan de la interfaz: solo jugadores propios y valores válidos */
/** Deja solo lo válido en las instrucciones de un jugador */
export function cleanOne(r: PlayerInstructions, isRival: (id: string) => boolean): PlayerInstructions {
  const i: PlayerInstructions = {};
  if (r.shots === 1 || r.shots === -1) i.shots = r.shots;
  if (r.zone === 'dentro' || r.zone === 'triple') i.zone = r.zone;
  if (r.creator) i.creator = true;
  if (r.crash) i.crash = true;
  if (r.defense === 'agresiva' || r.defense === 'conservadora') i.defense = r.defense;
  if (typeof r.mark === 'string' && isRival(r.mark)) i.mark = r.mark;
  return i;
}

export function cleanInstructions(w: World, clubId: string, raw: Record<string, PlayerInstructions>): Record<string, PlayerInstructions> {
  const own = new Set(available(w, clubId).map(p => p.id));
  const out: Record<string, PlayerInstructions> = {};
  for (const [id, r] of Object.entries(raw ?? {})) {
    if (!own.has(id) || !r) continue;
    const i = cleanOne(r, x => !!w.players[x] && !own.has(x));
    if (Object.keys(i).length) out[id] = i;
  }
  return out;
}

const fullTactic = (t: Tactic) => ({
  ...t, plays: Object.fromEntries(PLAY_KEYS.map(k => [k, t.plays[k] ?? 0])), defense: t.defense ?? 'individual', pnrCoverage: t.pnrCoverage ?? 'drop',
  fullCourt: t.fullCourt ?? 0, clock: t.clock ?? 'normal', fouls: t.fouls ?? 'normal', defFocus: t.defFocus ?? 'equilibrada', rotation: t.rotation ?? 'normal', goTo: t.goTo ?? null,
});

export function tacticView(w: World) {
  const club = w.clubs[w.userClubId!];
  const own = available(w, club.id);
  const lineups = lineupsView(w), quotas = lineups.quotas;
  const team = matchTeam(w, club.id, quotas);
  const squad = club.squad?.filter(id => own.some(p => p.id === id)) ?? null;
  const systems = systemsOf(club);
  const active = activeSystem(club);
  return {
    tactic: fullTactic(club.tactic),
    /** Sistemas de juego: el activo es con el que se empieza el partido */
    systems: systems.map(s => ({ id: s.id, name: s.name, tactic: fullTactic(s.tactic), familiarity: Math.round(teamFamiliarity(w, club.id, s.id)) })),
    activeSystem: active.id,
    gamePlan: club.gamePlan ?? [],
    maxSystems: MAX_SYSTEMS, maxPlanRules: MAX_PLAN_RULES,
    /** Dominio de cada jugador de cada sistema */
    playerFam: Object.fromEntries(own.map(p => [p.id, {
      newcomer: isNewcomer(p),
      sys: Object.fromEntries(systems.map(s => [s.id, Math.round(famOf(p, club.id, s.id))])),
    }])),
    /** Listas de quinteto y convocatoria; `starters` y `squad` son los de la elegida */
    lineups,
    starters: club.starters, familiarity: Math.round(club.familiarity), autoRest: !!club.autoRest,
    instructions: club.instructions ?? {},
    options: TACTIC_OPTIONS,
    /** Convocatoria manual (null = automática) */
    squad,
    /** Los que irían convocados al próximo partido tal y como está todo ahora */
    matchSquad: team.players.map(p => p.id),
    matchStarters: team.starters,
    rules: {
      size: MATCHDAY_SQUAD, min: 8, maxNonEu: quotas ? defOf(club).maxNonEu : 99,
      minHomegrown: !quotas ? 0 : Math.min(defOf(club).minHomegrown, own.filter(p => licenseOf(p) === 'JFL').length),
    },
  };
}

// ---------- Entrenamiento ----------
const FOCUS_TEXT: Record<string, string> = {
  equilibrado: 'Todos los atributos mejoran por igual.',
  tiro: 'Tiro de tres, media distancia, finalización, tiros libres y poste.',
  defensa: 'Defensa exterior e interior, robos, tapones y rebote defensivo.',
  fisico: 'Velocidad, salto, fuerza y resistencia; los veteranos pierden menos físico.',
  creacion: 'Pase, manejo de balón, visión e IQ.',
  tactica: 'IQ, visión y concentración; el equipo domina antes el sistema.',
};
const LOAD_TEXT: Record<string, string> = {
  descanso: 'Recupera mucho antes el cansancio y se lesiona menos, pero progresa la mitad.',
  normal: 'El plan del equipo.',
  extra: 'Progresa un 20 % más, pero recupera peor y se arriesga más a lesionarse.',
};

export function trainingView(w: World) {
  const c = w.clubs[w.userClubId!];
  const t = trainingOf(c);
  const label = new Map(ATTR_GROUPS.flatMap(g => g.attrs.map(a => [a.key as string, a.label] as const)));
  const players = roster(w, c.id).sort((a, b) => a.position - b.position || overall(b) - overall(a)).map(p => {
    const start = p.attrsSeasonStart;
    const deltas = start ? (Object.keys(p.attrs) as (keyof Attributes)[])
      .map(k => ({ key: k, label: label.get(k) ?? k, d: Math.round((p.attrs[k] - start[k]) / 5 * 10) / 10 }))
      .filter(x => Math.abs(x.d) >= 0.2).sort((a, b) => b.d - a.d) : [];
    return {
      ...playerRow(w, p),
      potential: potentialText(w, p),
      seasonChange: p.ovrSeasonStart != null ? Math.round((overall(p) - p.ovrSeasonStart) / 5 * 10) / 10 : null,
      plan: { focus: p.plan?.focus ?? null, load: p.plan?.load ?? 'normal' },
      /** Dominio del sistema activo */
      fam: Math.round(famOf(p, c.id, activeSystem(c).id)), famLabel: famLabel(famOf(p, c.id, activeSystem(c).id)), newcomer: isNewcomer(p),
      gains: deltas.filter(x => x.d > 0).slice(0, 3),
      losses: deltas.filter(x => x.d < 0).slice(-3).reverse(),
    };
  });
  // Semana en curso (de lunes a domingo) con lo que se hará cada día según el plan y el calendario
  const monday = addDays(w.date, -dayIndex(w.date));
  const plan = weekOf(c);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const f = w.fixtures.find(x => x.date === date && (x.homeId === c.id || x.awayId === c.id));
    const real = sessionOn(w, c, date);
    return {
      date, past: date < w.date, today: date === w.date,
      plan: plan[i],
      match: f ? { rival: clubInfo(w, f.homeId === c.id ? f.awayId : f.homeId).short, home: f.homeId === c.id, comp: compOf(f) } : null,
      /** Lo que se entrenará de verdad (con «automático» ya resuelto) */
      actual: real ? { session: real.session, intensity: real.intensity, auto: real.auto, pre: real.pre ?? null } : null,
    };
  });
  const prep = c.prep && c.prep.date >= w.date ? { date: c.prep.date, level: Math.round(c.prep.level * 100) } : null;
  return {
    week: days,
    templates: [...PRESETS.map(t => ({ ...t, builtin: true })), ...(c.weekTemplates ?? []).map(t => ({ ...t, builtin: false }))],
    maxTemplates: MAX_TEMPLATES,
    sessions: [{ key: 'auto', label: 'Automático', text: 'Según el calendario: recuperación tras el partido, preparación la víspera, descanso el domingo libre y el enfoque general el resto.' },
      ...SESSIONS.map(k => ({ key: k, label: SESSION_INFO[k].label, text: SESSION_INFO[k].text }))],
    intensities: Object.keys(INTENSITY).map(k => ({ key: k, label: INTENSITY_LABEL[k as keyof typeof INTENSITY_LABEL] })),
    prep,
    systems: systemsOf(c).map(s => ({ id: s.id, name: s.name, active: s.id === activeSystem(c).id, familiarity: Math.round(teamFamiliarity(w, c.id, s.id)) })),
    programs: programsOf(w).map(p => ({ id: p.id, name: p.name, pos: POS[p.position], youth: !!p.youth, program: conversionProgram(w, p)! })), maxPrograms: MAX_PROGRAMS,
    team: { focus: t.focus, intensity: t.intensity },
    focusOptions: Object.entries(FOCUS_LABEL).map(([key, l]) => ({ key, label: l, text: FOCUS_TEXT[key], attrs: focusAttrs(key as never).map(k => label.get(k) ?? k) })),
    intensityOptions: Object.entries(INTENSITY_LABEL).map(([key, l]) => ({ key, label: l })),
    loadOptions: Object.entries(LOAD_LABEL).map(([key, l]) => ({ key, label: l, text: LOAD_TEXT[key] })),
    factors: {
      facilities: c.facilities?.training ?? 2,
      assistant: sq(w, c.id, 'assistant'),
      fitness: sq(w, c.id, 'fitness'),
      doctor: sq(w, c.id, 'doctor'),
    },
    players,
  };
}

// ---------- Previa del partido ----------
export function prematchView(w: World) {
  const user = w.userClubId!;
  const next = nextDay(w);
  const f = next ? userFixtureOn(w, next.day) : undefined;
  if (!f) return null;
  const rivalId = f.homeId === user ? f.awayId : f.homeId;
  const info = clubInfo(w, rivalId), tales = f.comp === 'amistoso' ? [] : storiesFor(w, f).slice(0, 2);
  const foreign = !w.clubs[rivalId];
  // Cada equipo, en la clasificación de su liga (en copa pueden ser de distinta división)
  const tables = new Map(activeLeagues(w).map(id => [id, standings(w, id)]));
  const row = (id: string) => (w.clubs[id] ? tables.get(leagueIdOf(w, id))?.find(r => r.clubId === id) ?? null : null);
  // Jugadores del rival: con lo que sabemos de ellos (ojeo)
  let rivals: { id: string; name: string; pos: string; position: number; rating: Shown; pts: number; reb: number; ast: number; knowledge: number; injury: boolean }[];
  let likelyStarters: string[] = [];
  {
    const t = foreign ? foreignTeam(w, rivalId) : matchTeam(w, rivalId, true);
    likelyStarters = t.starters;
    const pool = foreign ? abroadRoster(w, rivalId) : roster(w, rivalId);
    rivals = pool.map(p => {
      const r = playerRow(w, p);
      return { id: p.id, name: p.name, pos: POS[p.position], position: p.position, rating: r.rating, pts: r.pts, reb: r.reb, ast: r.ast, knowledge: r.knowledge, injury: !!p.injury };
    }).sort((a, b) => Number(likelyStarters.includes(b.id)) - Number(likelyStarters.includes(a.id)) || b.pts - a.pts);
  }
  // Informe del cuerpo técnico sobre el rival (más detallado cuanto mejor se le conoce)
  const report: string[] = [];
  const known = rivals.length ? rivals.reduce((a, r) => a + r.knowledge, 0) / rivals.length : 0;
  const plan = foreign ? null : rivalTactic(w, rivalId, user, f.date, activeSystem(w.clubs[rivalId]).tactic);
  if (plan) {
    const plays = Object.entries(plan.plays).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    const playName = (k: string) => TACTIC_OPTIONS.plays.find(x => x.key === k)?.label.toLowerCase() ?? k;
    const ps = roster(w, rivalId);
    const avg = (k: keyof Attributes) => ps.reduce((a, p) => a + p.attrs[k], 0) / Math.max(1, ps.length);
    const mineAvg = (k: keyof Attributes) => roster(w, user).reduce((a, p) => a + p.attrs[k], 0) / Math.max(1, roster(w, user).length);
    if (known >= 25) report.push(`Lo que más juegan es ${playName(plays[0][0])}, y después ${playName(plays[1][0])}.`);
    if (known >= 25 && plan.pace > 0.6) report.push('Les gusta correr: cuidado con las pérdidas y el balance defensivo.');
    if (known >= 25 && plan.pace < 0.35) report.push('Juegan posesiones largas: un ritmo alto puede sacarles de su sitio.');
    if (avg('three') > mineAvg('three') + 4) report.push('Tiran mejor de tres que nosotros: una zona les daría tiros que meten.');
    if (avg('defReb') + avg('offReb') > mineAvg('defReb') + mineAvg('offReb') + 6) report.push('Nos superan en el rebote: cerrar el rebote defensivo será clave.');
    if (avg('interiorDef') > mineAvg('interiorDef') + 4) report.push('Defienden bien la pintura: conviene mover el balón y buscar el tiro exterior.');
    if (avg('perimeterDef') > mineAvg('perimeterDef') + 4) report.push('Su defensa exterior es buena: el juego interior puede ser la vía.');
    if (avg('speed') > mineAvg('speed') + 4) report.push('Son más rápidos que nosotros: una presión a toda pista nos costaría cara.');
    const injured = ps.filter(p => p.injury).map(p => p.name);
    if (injured.length) report.push(`Bajas por lesión: ${injured.join(', ')}.`);
    if (known < 25) report.push('Apenas tenemos informes de este equipo: manda un ojeador para saber cómo juegan.');
  } else {
    const known = rivals.length ? rivals.reduce((a, r) => a + r.knowledge, 0) / rivals.length : 0;
    report.push(known < 40
      ? `Equipo ${info.country === 'Segunda FEB' ? 'de Segunda FEB' : 'extranjero'} del que sabemos poco: puedes mandar un ojeador a ver a su plantilla desde Ojeo.`
      : 'Tenemos informes de su plantilla: las valoraciones de sus jugadores son fiables.');
    const injured = rivals.filter(r => r.injury).map(r => r.name);
    if (injured.length) report.push(`Bajas por lesión: ${injured.join(', ')}.`);
  }
  // Informe estructurado: cuanto mejor es el asistente y más se conoce al rival, más detalle
  const asst = staffQuality(w, user, 'assistant');
  const depth = Math.min(100, known + asst * 2.5);   // calidad del asistente 1–20
  const pool = foreign ? abroadRoster(w, rivalId) : roster(w, rivalId);
  const mine = roster(w, user).filter(p => !p.injury);
  const label = (list: { key: string; label: string }[], k?: string) => list.find(x => x.key === k)?.label ?? '';
  let tactic: { plays: { label: string; pct: number }[]; defense: string; pnr: string; pace: string; defFocus: string } | null = null;
  if (plan && depth >= 40) {
    const t = plan;
    const plays = Object.entries(t.plays).filter(([, v]) => (v ?? 0) > 0) as [string, number][];
    const sum = plays.reduce((a, [, v]) => a + v, 0) || 1;
    tactic = {
      plays: plays.sort((a, b) => b[1] - a[1]).slice(0, depth >= 70 ? 4 : 2).map(([k, v]) => ({ label: label(TACTIC_OPTIONS.plays, k) || k, pct: Math.round(v / sum * 100) })),
      defense: label(TACTIC_OPTIONS.defense, t.defense ?? 'individual'),
      pnr: depth >= 60 ? label(TACTIC_OPTIONS.pnrCoverage, t.pnrCoverage ?? 'drop') : '',
      pace: t.pace > 0.6 ? 'Rápido' : t.pace < 0.35 ? 'Lento' : 'Normal',
      defFocus: depth >= 70 ? label(TACTIC_OPTIONS.defFocus, t.defFocus ?? 'equilibrada') : '',
    };
  }
  // Jugadores clave y a quién emparejar con ellos: a cada uno, un defensor distinto
  const taken = new Set<string>();
  const keyPlayers = rivals.filter(r => !r.injury && r.knowledge >= 15).slice(0, 12).sort((a, b) => b.pts - a.pts || overall(w.players[b.id]) - overall(w.players[a.id])).slice(0, depth >= 60 ? 3 : 2).map(r => {
    const rec = w.players[r.id];
    const role = !rec?.stats.gp ? (r.position === 1 ? 'Director' : r.position >= 4 ? 'Interior' : 'Exterior') : r.ast >= Math.max(5, r.pts / 2.5) ? 'Director' : r.reb >= 7 ? 'Reboteador' : rec && rec.attrs.three >= 70 && r.knowledge >= 50 ? 'Tirador' : 'Anotador';
    const inside = r.position >= 4;
    const free = mine.filter(p => !taken.has(p.id) && (inside ? p.position >= 4 : p.position <= 3)).sort((a, b) => (inside ? b.attrs.interiorDef - a.attrs.interiorDef : b.attrs.perimeterDef - a.attrs.perimeterDef));
    const stopper = free.find(p => Math.abs(p.position - r.position) <= 1) ?? free[0];
    if (stopper) taken.add(stopper.id);
    return { id: r.id, name: r.name, pos: r.pos, role, played: (rec?.stats.gp ?? 0) > 0, pts: r.pts, reb: r.reb, ast: r.ast, stopperId: stopper?.id ?? null, stopper: stopper?.name ?? null };
  });
  const st = row(rivalId);
  const form = !foreign && st ? st.last5.split('') : [];
  const advice: string[] = report.filter(r => !r.startsWith('Bajas') && !r.startsWith('Su sistema') && !r.startsWith('Apenas') && !r.startsWith('Equipo extranjero') && !r.startsWith('Equipo de Segunda') && !r.startsWith('Tenemos informes'));
  if (tactic?.defense.startsWith('Zona')) advice.push('Defienden en zona: abre la pista con tiradores y ataca los huecos entre líneas.');
  if (keyPlayers[0]?.stopper && depth >= 50) advice.push(`Pon a ${keyPlayers[0].stopper} sobre ${keyPlayers[0].name} (Táctica → Individual).`);
  if (form.length >= 3 && form.slice(-3).every(x => x === 'D')) advice.push('Llegan en mala racha: un inicio fuerte puede hundirles.');
  if (form.length >= 3 && form.slice(-3).every(x => x === 'V')) advice.push('Llegan lanzados: no conviene concederles un buen arranque.');
  const scouting = {
    depth: Math.round(depth),
    depthLabel: depth >= 70 ? 'Informe completo' : depth >= 40 ? 'Informe parcial' : 'Informe básico',
    assistant: Math.round(asst),
    tactic, keyPlayers, form, advice,
    injuries: rivals.filter(r => r.injury).map(r => r.name),
  };
  // Charla previa: contexto (favoritos, igualado, inferiores) y lo que ya se dijo
  const gap = strengthGap(w, pool.filter(p => !p.injury).map(p => overall(p)).sort((a, b) => b - a), f.homeId === user);
  const talk = {
    context: contextLabel(gap), gap: Math.round(gap * 10) / 10,
    tones: Object.entries(PRE_TONES).map(([key, v]) => ({ key, ...v })),
    done: w.talk?.fixtureId === f.id ? { tone: PRE_TONES[w.talk.tone as PreTone]?.label ?? w.talk.tone, reactions: w.talk.reactions } : null,
  };
  const h2h = w.fixtures.filter(x => x.result && x.date.slice(0, 4) >= String(w.season) &&
    ((x.homeId === user && x.awayId === rivalId) || (x.awayId === user && x.homeId === rivalId)))
    .map(x => ({ date: x.date, home: clubInfo(w, x.homeId).short, away: clubInfo(w, x.awayId).short, score: `${x.result!.home}-${x.result!.away}`, gameId: x.result!.gameId || null }));
  return {
    fixture: fixtureView(w, f),
    confirmed: w.prematch?.fixtureId === f.id && w.prematch.confirmed,
    rival: { ...info, foreign, standing: row(rivalId), likelyStarters, coach: coachView(w, rivalId), changes: plan && depth >= 40 ? planChanges(w, rivalId, plan) : [] },
    me: { standing: row(user) },
    rivals, report, scouting, talk, h2h, stories: tales.map(s => storyLine(w, s)), live: w.liveMode !== 'off',
  };
}

// ---------- Buzón ----------
type Link = { label: string; to: string };
/** Secciones a las que lleva un mensaje según su tipo y su título */
function sectionLinks(kind: string, title: string, body: string): Link[] {
  const t = `${title} ${body}`.toLowerCase();
  const out: Link[] = [];
  const add = (label: string, to: string) => out.push({ label, to });
  if (/oferta de .* por /.test(title.toLowerCase())) add('Ver ofertas recibidas', 'mercado?tab=offers');
  if (/nadie pregunta|transferible/.test(t)) add('Ir al mercado', 'mercado');
  if (/contratos que terminan|termina contrato|opción de club/.test(t)) add('Ver la plantilla', 'plantilla');
  if (/patrocin|abonos|presupuesto|primas del/.test(t)) add('Ir a finanzas', 'finanzas');
  if (/obra terminada|instalaci/.test(t)) add('Ir a instalaciones', 'instalaciones');
  if (/selecci[oó]n|federaci[oó]n|reputaci[oó]n|destituido|quiere ficharte|bienvenido a|objetivos de la junta|valoraci[oó]n de la junta|junta pierde|preocupaci[oó]n en la junta/.test(t)) add('Ir a Mi carrera', 'carrera');
  if (/copa del rey|copa españa|supercopa|euroliga|eurocup|champions/.test(t) && kind !== 'match') add('Ir a competiciones', 'competiciones');
  if (/playoffs|campe[oó]n de la? ?liga|mvp|ascensos y descensos|primera feb|asciende|descien/.test(t)) add('Ver la clasificación', 'clasificacion');
  if (/j[uú]nior|juveniles|cantera/.test(t)) add('Ir a la cantera', 'cantera');
  if (/^nuevo .*:/i.test(title) || kind === 'staff' && /cansancio|agotado/.test(t)) add(/agotado|cansancio/.test(t) ? 'Ir a entrenamiento' : 'Ir al cuerpo técnico', /agotado|cansancio/.test(t) ? 'entrenamiento' : 'cuerpo-tecnico');
  if (/minutos|papel/.test(t) && kind === 'player') add('Ir a roles y minutos', 'tactica/roles');
  return out;
}

/** Índice de nombres para enlazar jugadores y clubes mencionados en un mensaje (se rehace si cambia el número de jugadores) */
let nameIndex: { w: World; size: number; players: [string, string][]; clubs: [string, string][] } | null = null;
function namesOf(w: World) {
  const size = Object.keys(w.players).length;
  if (nameIndex?.w === w && nameIndex.size === size) return nameIndex;
  const seen = new Map<string, string | null>();
  for (const p of Object.values(w.players)) {
    if (!p.name.includes(' ') || p.name.length < 6) continue;
    seen.set(p.name, seen.has(p.name) ? null : p.id); // nombres repetidos: no se enlazan
  }
  const players = [...seen].filter((e): e is [string, string] => !!e[1]).sort((a, b) => b[0].length - a[0].length);
  const clubs = [...Object.values(w.clubs), ...Object.values(w.foreign?.clubs ?? {}).filter(c => c.league)].map(c => [c.name, c.id] as [string, string]).sort((a, b) => b[0].length - a[0].length);
  nameIndex = { w, size, players, clubs };
  return nameIndex;
}

/** Enlaces de un mensaje: los suyos, los jugadores y clubes que nombra (tuyos primero) y la sección que le toca */
export function newsLinks(w: World, n: { title: string; body: string; kind: string; links?: Link[] }): Link[] {
  const text = `${n.title} ${n.body}`;
  const idx = namesOf(w);
  const people: Link[] = [];
  let rest = text;
  for (const [name, id] of idx.players) {
    if (!rest.includes(name)) continue;
    rest = rest.split(name).join(' ');
    people.push({ label: name, to: `jugador/${id}` });
  }
  const own = (l: Link) => w.players[l.to.slice(8)]?.teamId === w.userClubId ? 0 : 1;
  people.sort((a, b) => own(a) - own(b));
  const clubs: Link[] = [];
  for (const [name, id] of idx.clubs) {
    if (id === w.userClubId || !rest.includes(name)) continue;
    rest = rest.split(name).join(' ');
    clubs.push({ label: name, to: `club/${id}` });
  }
  // «Negociar con X» y «Renovar a X» van directos a su contrato, también en mensajes antiguos
  const direct = (n.links ?? []).map(l => (/^(Negociar con|Renovar a) /.test(l.label) && /^jugador\/[^?]+$/.test(l.to) ? { ...l, to: l.to + '?ver=contrato' } : l));
  const all = [...direct, ...people.slice(0, 4), ...clubs.slice(0, 1), ...sectionLinks(n.kind, n.title, n.body)];
  // Si nada encaja, al menos la sección de ese tipo de mensaje
  const fallback: Record<string, Link> = {
    match: { label: 'Ver el calendario', to: 'calendario' }, season: { label: 'Ver el calendario', to: 'calendario' },
    medical: { label: 'Ver la plantilla', to: 'plantilla' }, staff: { label: 'Ir a entrenamiento', to: 'entrenamiento' },
    transfer: { label: 'Ir al mercado', to: 'mercado' }, board: { label: 'Ir a Mi carrera', to: 'carrera' },
  };
  if (!all.length && fallback[n.kind]) all.push(fallback[n.kind]);
  const seen = new Set<string>();
  // Una ficha enlazada a mano («Ver la ficha de X») tapa el enlace con el nombre a secas
  const key = (l: Link) => (l.to.startsWith('jugador/') ? l.to.split('?')[0] : l.to);
  return all.filter(l => !seen.has(key(l)) && seen.add(key(l))).slice(0, 6);
}

/** Buzón: mensajes del club y noticias de prensa juntos, del más reciente al más antiguo */
/** Mensajes del club que enseña el buzón: los más recientes */
const INBOX_MAX = 150;

export function inboxView(w: World) {
  const club = w.news.slice(0, INBOX_MAX).map(n => ({
    id: n.id, date: n.date, source: 'club' as const, kind: n.kind, from: n.from ?? null, title: n.title, body: n.body,
    important: !!n.important, read: n.read, decision: n.decision ?? null, clubShort: null as string | null, clubColor: null as string | null, mine: true,
    links: newsLinks(w, n),
  }));
  // Del mercado ajeno, en «Todo» solo sale lo que te toca: los tuyos, los que sigues o negocias y las estrellas
  const followed = new Set([...(w.shortlist ?? []), ...(w.negotiations ?? []).filter(n => n.status === 'open').map(n => n.playerId)]);
  const minor = (p: World['press'][number]) => {
    const pl = p.playerId ? w.players[p.playerId] : undefined;
    return p.tag === 'mercado' && p.clubId !== w.userClubId && !(pl && (pl.teamId === w.userClubId || followed.has(pl.id) || overall(pl) >= 83 || (!!pl.teamId && pl.teamId in w.clubs && leagueIdOf(w, pl.teamId) === userLeague(w) && overall(pl) >= levelIn(w, pl.teamId, 83))));
  };
  const press = w.press.slice(0, 140).map(p => ({
    id: p.id, date: p.date, source: 'prensa' as const, kind: p.tag, from: p.outlet ?? 'Prensa', title: p.headline, body: p.body,
    important: false, read: true, decision: null, mine: p.clubId === w.userClubId || (!!p.playerId && w.players[p.playerId]?.teamId === w.userClubId), minor: minor(p),
    clubShort: p.clubId ? clubInfo(w, p.clubId).short : null, clubColor: p.clubId ? clubInfo(w, p.clubId).color : null,
    links: newsLinks(w, { title: p.headline, body: p.body, kind: 'press' }),
  }));
  const items = [...club, ...press].sort((a, b) => b.date.localeCompare(a.date) || Number(b.source === 'club') - Number(a.source === 'club'));
  return {
    items,
    unread: club.filter(n => !n.read).length,
    pending: club.filter(n => n.decision && !n.decision.resolved).length,
  };
}

// ---------- Semana (para el avance día a día) ----------
export function weekView(w: World) {
  const d = new Date(w.date + 'T12:00:00Z');
  const monday = addDays(w.date, -((d.getUTCDay() + 6) % 7));
  const fiba = fibaWindows(w.season);
  const focus = trainingOf(w.userClubId ? w.clubs[w.userClubId] : undefined).focus;
  const days = Array.from({ length: 14 }, (_, i) => addDays(monday, i)).map(day => {
    const events: { kind: string; label: string; comp?: string; fixtureId?: string; home?: boolean }[] = [];
    for (const f of w.fixtures.filter(x => x.date === day && (x.homeId === w.userClubId || x.awayId === w.userClubId))) {
      const home = f.homeId === w.userClubId;
      const rival = clubInfo(w, home ? f.awayId : f.homeId);
      events.push({ kind: 'match', comp: compOf(f), fixtureId: f.id, home, label: `${home ? 'vs' : 'en'} ${rival.short}${f.result ? ` ${home ? f.result.home : f.result.away}-${home ? f.result.away : f.result.home}` : ''}` });
    }
    const league = userLeague(w);
    const others = w.fixtures.filter(x => x.date === day && x.homeId !== w.userClubId && x.awayId !== w.userClubId && compOf(x) === 'liga' && fixtureLeague(x) === league).length;
    if (others && !events.length) events.push({ kind: 'league', label: 'Jornada de liga' });
    if (fiba.some(e => day > addDays(e, -7) && day <= e)) events.push({ kind: 'fiba', label: 'Ventana FIBA' });
    if (day.endsWith('-01')) events.push({ kind: 'month', label: 'Informe mensual' });
    const u = w.ligaU?.season === w.season ? w.ligaU.fixtures.find(x => x.date === day && (x.homeId === w.userClubId || x.awayId === w.userClubId)) : undefined;
    if (u) { const home = u.homeId === w.userClubId; events.push({ kind: 'filial', fixtureId: u.id, home, label: `Filial ${home ? 'vs' : 'en'} ${w.clubs[home ? u.awayId : u.homeId]?.short ?? ''}${u.result ? ` ${home ? u.result.home : u.result.away}-${home ? u.result.away : u.result.home}` : ''}` }); }
    if (!events.some(e => e.kind === 'match')) events.push({ kind: 'training', label: focus === 'equilibrado' ? 'Entreno general' : `Entreno de ${FOCUS_LABEL[focus].toLowerCase()}` });
    return { date: day, today: day === w.date, past: day < w.date, events };
  });
  return { date: w.date, days };
}

/** Ligas europeas con clubes y jugadores fichables, para filtrar el mercado */
export function abroadCountries(w: World): { country: string; clubs: number; players: number }[] {
  const m = new Map<string, { clubs: Set<string>; players: number }>();
  for (const p of Object.values(w.players)) {
    const f = p.abroad && w.foreign.clubs[p.abroad.clubId];
    if (!f || (f.league && f.country === countryOfGame(w).name)) continue; // la segunda división de aquí va aparte
    const c = f.country;
    const e = m.get(c) ?? { clubs: new Set<string>(), players: 0 };
    e.clubs.add(f.id); e.players++;
    m.set(c, e);
  }
  return [...m].map(([country, e]) => ({ country, clubs: e.clubs.size, players: e.players })).sort((a, b) => b.players - a.players);
}
