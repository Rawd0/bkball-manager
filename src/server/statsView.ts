// Estadísticas de los jugadores de una liga o competición: la tabla completa, para ordenar y filtrar.
import { clubInfo, compInfo } from '../game/competitions.js';
import { reserveLeague } from '../game/countries.js';
import { filialName } from '../game/filial.js';
import { abroadLeague } from '../game/abroadLeagues.js';
import { otherCountries } from '../game/otherLeagues.js';
import { activeLeagues, LEAGUES, userLeague } from '../game/leagues.js';
import { type CompLine, emptyLine, lineIn } from '../game/lines.js';
import type { PlayerRecord, World } from '../game/model.js';
import { knowledgeOf } from '../game/scouting.js';
import { licenseOf } from '../game/world.js';
import { portraitUrl } from '../game/portraits.js';
import { scoutJob } from './views.js';

const POS = ['', 'B', 'E', 'A', 'AP', 'P'];
const ORDER = ['EL', 'EC', 'BCL', 'copa', 'super', 'cfeb'];
type CupId = Parameters<typeof compInfo>[1];

/** Ligas y competiciones de esta temporada con estadísticas de jugadores: las de la partida y, al final, las ligas de los demás países */
export function statComps(w: World): { id: string; name: string; short: string; kind: 'liga' | 'copa' | 'filial' | 'fuera'; country?: string }[] {
  return [
    ...activeLeagues(w).map(id => ({ id, name: LEAGUES[id].name, short: LEAGUES[id].short, kind: 'liga' as const })),
    ...[...(w.comps ?? [])].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map(c => ({ id: c.id, name: compInfo(w, c.id).name, short: compInfo(w, c.id).short, kind: 'copa' as const })),
    ...(w.ligaU ? [{ id: 'U', name: reserveLeague(w), short: reserveLeague(w), kind: 'filial' as const }] : []),
    ...otherCountries(w).filter(c => abroadLeague(w, c.league)).map(c => ({ id: c.league, name: LEAGUES[c.league].name, short: LEAGUES[c.league].short, kind: 'fuera' as const, country: c.id })),
  ];
}
/** Línea de un jugador en una competición y una fase (null: no ha jugado) */
export function lineOf(p: PlayerRecord, comp: string, phase = 'todo'): CompLine | null {
  if (comp === 'U') return p.uStats?.gp && p.teamId ? { ...emptyLine(p.teamId), ...p.uStats } : null;
  return lineIn(p, comp, phase);
}

export function statsView(w: World, wanted?: string, phase = 'todo') {
  const comps = statComps(w), comp = comps.find(c => c.id === wanted) ?? comps.find(c => c.id === userLeague(w)) ?? comps[0];
  const rows = Object.values(w.players).flatMap(p => {
    const l = lineOf(p, comp.id, phase);
    if (!l) return [];
    const c = clubInfo(w, l.team), now = p.teamId ?? p.abroad?.clubId ?? null;
    return [{
      id: p.id, name: p.name, pos: POS[p.position], position: p.position, age: p.age, portrait: portraitUrl(w, p), license: licenseOf(p),
      team: { id: l.team, name: comp.id === 'U' ? filialName(w, l.team) : c.name, short: c.short, color: c.color },
      /** Ya no está en ese club */
      left: now !== l.team, own: p.teamId === w.userClubId || p.loan?.from === w.userClubId,
      knowledge: knowledgeOf(w, p), shortlisted: !!w.shortlist?.includes(p.id), scoutJob: scoutJob(w, p.id),
      gp: l.gp, gs: l.dg ? l.gs : null, min: Math.round(l.min * 10) / 10, pts: l.pts, reb: l.reb, ast: l.ast, stl: l.stl, blk: l.blk, tov: l.tov, pir: l.pir,
      fg2m: l.fg2m, fg2a: l.fg2a, fg3m: l.fg3m, fg3a: l.fg3a, ftm: l.ftm, fta: l.fta,
      dg: l.dg, oreb: l.oreb, dreb: l.dreb, pf: l.pf, fd: l.fd, pm: l.pm,
    }];
  }).sort((a, b) => b.pir / b.gp - a.pir / a.gp || b.pts / b.gp - a.pts / a.gp);
  const isLeague = comp.kind === 'liga' || comp.kind === 'fuera', from = w.linesFrom?.season === w.season && !w.linesFrom.filled ? w.linesFrom.date : null;
  // Partidas de antes de la 0.36: de lo jugado hasta entonces no hay estadísticas de los partidos entre clubes de otros países
  const missing = from && comp.kind === 'copa' ? w.fixtures.filter(f => f.comp === (comp.id as CupId) && f.result && !f.result.gameId && f.date < from).length : 0;
  return {
    comps, comp: comp.id, name: comp.name, kind: comp.kind, phase, rows,
    playoffs: isLeague && Object.values(w.players).some(p => p.lines?.[comp.id + '+po']),
    missing, from, partial: rows.some(r => r.dg < r.gp),
  };
}
