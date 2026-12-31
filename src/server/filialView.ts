// Vistas de la cantera: el filial y la Liga U, los jóvenes del primer equipo, los cedidos y el equipo júnior.
import { overall } from '../engine/engine.js';
import { staffQuality } from '../game/club.js';
import { countryIdOf } from '../game/countries.js';
import { FILIAL_SIZE, filialName, groupTable, inLigaU, linkedPlayers, LINKED_MAX, playsWithFilial, stageName, U22_MAX, type URow } from '../game/filial.js';
import { juniorDate, juniorTeam } from '../game/junior.js';
import { defOf } from '../game/leagues.js';
import type { LigaU, LigaUStage, PlayerRecord, SeasonStats, UFixture, World } from '../game/model.js';
import { LOAN_MAX_AGE, YOUTH_MAX, loanedOut } from '../game/youth.js';
import { portraitUrl } from '../game/portraits.js';
import { roster, youthSquad } from '../game/world.js';
import { playerRow, potentialText } from './views.js';

const POS = ['', 'B', 'E', 'A', 'AP', 'P'];
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Medias de la temporada con el filial */
export function filialLine(s: SeasonStats | undefined) {
  if (!s?.gp) return null;
  const per = (v: number) => r1(v / s.gp), pct = (m: number, a: number) => (a ? r1((100 * m) / a) : null);
  return { gp: s.gp, min: per(s.min), pts: per(s.pts), reb: per(s.reb), ast: per(s.ast), stl: per(s.stl), blk: per(s.blk), pir: per(s.pir), fg2: pct(s.fg2m, s.fg2a), fg3: pct(s.fg3m, s.fg3a), ft: pct(s.ftm, s.fta) };
}

export type UZone = 'final' | 'sube' | 'cruce' | 'baja' | null;
/** Lo que se juega cada puesto: en la primera fase, el grupo A de la segunda; en la segunda, la final a seis */
function zone(stage: 1 | 3, group: 'A' | 'B', place: number, n: number): UZone {
  if (stage === 1) return group === 'A' ? (place === n ? 'baja' : place >= n - 2 ? 'cruce' : null) : place === 1 ? 'sube' : place <= 3 ? 'cruce' : null;
  return group === 'A' ? (place <= 4 ? 'final' : place <= 6 ? 'cruce' : null) : place <= 2 ? 'cruce' : null;
}

const club = (w: World, u: LigaU, id: string) => ({ id, name: u.names[id] ?? w.clubs[id]?.name ?? id, short: w.clubs[id]?.short ?? id.toUpperCase().slice(0, 3), color: w.clubs[id]?.color ?? '#5a6675' });
export const uLabel = (f: UFixture) => (f.group ? `${stageName(f.stage)}, grupo ${f.group}, jornada ${f.round}` : stageName(f.stage));
const uGame = (w: World, u: LigaU, f: UFixture) => ({
  id: f.id, date: f.date, stage: f.stage, group: f.group ?? null, round: f.round, label: uLabel(f), neutral: !!f.neutral, home: club(w, u, f.homeId), away: club(w, u, f.awayId),
  result: f.result ? { home: f.result.home, away: f.result.away, ot: !!f.result.ot } : null, gameId: f.gameId && w.games[f.gameId] ? f.gameId : null, mine: f.homeId === w.userClubId || f.awayId === w.userClubId,
});

/** Cómo le va al filial del usuario: grupo, puesto, último partido y el siguiente */
export function filialTeamView(w: World) {
  const u = w.ligaU, id = w.userClubId!;
  if (!u || !inLigaU(w, id)) return null;
  const mine = u.fixtures.filter(f => f.homeId === id || f.awayId === id).sort((a, b) => a.date.localeCompare(b.date));
  const played = mine.filter(f => f.result), stage = u.stage >= 3 ? 3 : 1;
  const at = (['A', 'B'] as const).map(g => ({ g, rows: groupTable(u, stage, g) })).find(x => x.rows.some(r => r.clubId === id));
  const place = at ? at.rows.findIndex(r => r.clubId === id) + 1 : 0, row = at?.rows[place - 1];
  const won = played.filter(f => (f.homeId === id) === (f.result!.home > f.result!.away)).length;
  return {
    name: filialName(w, id), stage: u.stage, stageLabel: stageName(u.stage), group: at?.g ?? null, place: row?.gp ? place : null, teams: at?.rows.length ?? 0, zone: row?.gp ? zone(stage, at!.g, place, at!.rows.length) : null,
    record: { w: won, l: played.length - won }, last: played.length ? uGame(w, u, played.at(-1)!) : null, next: mine.find(f => !f.result) ? uGame(w, u, mine.find(f => !f.result)!) : null,
    champion: u.champion ? u.names[u.champion] : null, games: mine.map(f => uGame(w, u, f)),
  };
}

/** La Liga U: grupos de cada fase, cruces, partidos y líderes */
export function ligaUView(w: World) {
  const u = w.ligaU;
  if (!u || u.season !== w.season) return null;
  const rows = (stage: 1 | 3, g: 'A' | 'B') => groupTable(u, stage, g).map((r: URow, i, all) => ({ ...r, ...club(w, u, r.clubId), place: i + 1, zone: zone(stage, g, i + 1, all.length) }));
  const people = Object.values(w.players).filter(p => p.uStats && p.uStats.gp >= 3 && p.teamId && u.names[p.teamId]);
  const top = (k: 'pts' | 'reb' | 'ast' | 'pir') => people.map(p => ({ id: p.id, name: p.name, club: club(w, u, p.teamId!), portrait: portraitUrl(w, p), age: p.age, gp: p.uStats!.gp, value: r1(p.uStats![k] / p.uStats!.gp) })).sort((a, b) => b.value - a.value).slice(0, 10);
  return {
    season: `${u.season}-${String((u.season + 1) % 100).padStart(2, '0')}`, stage: u.stage, stageLabel: stageName(u.stage), mine: w.userClubId && u.names[w.userClubId] ? w.userClubId : null,
    phases: ([1, 3] as const).filter(s => s === 1 || u.stage >= 3).map(s => ({ id: s, label: stageName(s), groups: (['A', 'B'] as const).map(g => ({ name: g, rows: rows(s, g) })) })),
    knockouts: ([2, 4, 5, 6, 7] as LigaUStage[]).map(s => ({ stage: s, label: stageName(s), games: u.fixtures.filter(f => f.stage === s).map(f => uGame(w, u, f)) })).filter(k => k.games.length),
    games: u.fixtures.map(f => uGame(w, u, f)).sort((a, b) => a.date.localeCompare(b.date)),
    leaders: { pts: top('pts'), reb: top('reb'), ast: top('ast'), pir: top('pir') },
    champion: u.champion ? club(w, u, u.champion) : null, past: (w.ligaUPast ?? []).filter(e => (e.country ?? 'esp') === countryIdOf(w)),
  };
}

export function youthView(w: World) {
  const id = w.userClubId!;
  const detail = (p: PlayerRecord) => ({ ...playerRow(w, p), potential: potentialText(w, p), u: filialLine(p.uStats), change: p.ovrSeasonStart != null ? r1((overall(p) - p.ovrSeasonStart) / 5) : null });
  return {
    max: YOUTH_MAX, loanMaxAge: LOAN_MAX_AGE, u22: U22_MAX, size: FILIAL_SIZE, linkedMax: LINKED_MAX, linked: linkedPlayers(w, id).length,
    team: filialTeamView(w), room: defOf(w.clubs[id]).rosterMax - roster(w, id).length,
    youth: youthSquad(w, id).map(p => ({ ...detail(p), role: p.filialRole ?? 'rotacion', linked: !!p.linked, debut: p.debut ?? null, lastYear: p.age >= U22_MAX })).sort((a, b) => b.ratingRaw - a.ratingRaw),
    young: roster(w, id).filter(p => p.age <= LOAN_MAX_AGE).map(p => ({ ...detail(p), role: p.filialRole ?? 'rotacion', eligible: p.age <= U22_MAX && !p.loan && inLigaU(w, id), withFilial: playsWithFilial(w, p) })).sort((a, b) => a.age - b.age),
    loans: loanedOut(w).map(p => ({ ...detail(p), clubName: w.clubs[p.teamId ?? '']?.name ?? '—' })),
    director: staffQuality(w, id, 'youth'), facility: w.clubs[id].facilities?.youth ?? 2,
    junior: {
      date: juniorDate(w.season), played: (w.junior ?? []).some(e => e.season === w.season),
      team: juniorTeam(w, id).map(p => ({ id: p.id, name: p.name, pos: POS[p.position], age: p.age, youth: !!p.youth })),
      editions: (w.junior ?? []).filter(e => (e.country ?? 'esp') === countryIdOf(w)),
    },
  };
}
