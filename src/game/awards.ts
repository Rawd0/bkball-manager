// Premios de la temporada: en cada liga se entregan al acabar la liga regular.
// MVP, quinteto ideal, mejor joven, mejor sexto hombre, mejor defensor y entrenador del año.
import { overall, pir } from '../engine/engine.js';
import type { GameResult } from '../engine/types.js';
import { leagueClubs, type LeagueId, LEAGUES, userLeague } from './leagues.js';
import type { ClubRecord, PlayerRecord, World } from './model.js';
import { addNews, roster } from './world.js';

export interface Award {
  season: number;
  /** Liga del premio (sin valor: Liga Endesa) */
  league?: LeagueId;
  key: 'mvp' | 'quinteto' | 'joven' | 'sexto' | 'defensor' | 'entrenador' | 'final';
  label: string;
  playerId?: string;
  clubId: string;
  name: string;
  /** Media de valoración, puntos… lo que justifica el premio */
  detail: string;
}

const LABEL: Record<Award['key'], string> = {
  mvp: 'MVP de la temporada', quinteto: 'Quinteto ideal', joven: 'Mejor jugador joven',
  sexto: 'Mejor sexto hombre', defensor: 'Mejor defensor', entrenador: 'Entrenador del año', final: 'MVP de la final',
};
export const awardLabel = (k: Award['key']) => LABEL[k];

const per = (p: PlayerRecord, v: number) => (p.stats.gp ? v / p.stats.gp : 0);
const f1 = (v: number) => v.toFixed(1).replace('.', ',');

/** Rendimiento de la temporada: valoración por partido, con peso de los partidos jugados y de las victorias de su equipo */
function score(p: PlayerRecord, winPct: number): number {
  const gpShare = Math.min(1, p.stats.gp / 20);
  return per(p, p.stats.pir) * gpShare * (0.85 + 0.3 * winPct);
}

export function giveSeasonAwards(w: World, table: { clubId: string; won: number; lost: number }[], league: LeagueId = userLeague(w)): Award[] {
  const winPct = new Map(table.map(r => [r.clubId, r.won / Math.max(1, r.won + r.lost)]));
  const pool = leagueClubs(w, league).flatMap(c => roster(w, c.id)).filter(p => p.stats.gp >= 10 && !p.loan);
  if (!pool.length) return [];
  const sc = (p: PlayerRecord) => score(p, winPct.get(p.teamId!) ?? 0.5);
  const out: Award[] = [];
  const add = (key: Award['key'], p: PlayerRecord, detail: string) =>
    out.push({ season: w.season, league, key, label: LABEL[key], playerId: p.id, clubId: p.teamId!, name: p.name, detail });
  const line = (p: PlayerRecord) => `${f1(per(p, p.stats.pts))} pts, ${f1(per(p, p.stats.reb))} reb, ${f1(per(p, p.stats.ast))} ast, ${f1(per(p, p.stats.pir))} de valoración`;

  const byScore = [...pool].sort((a, b) => sc(b) - sc(a));
  add('mvp', byScore[0], line(byScore[0]));
  // Quinteto ideal: el mejor de cada puesto
  for (const pos of [1, 2, 3, 4, 5]) {
    const p = byScore.find(x => x.position === pos);
    if (p) add('quinteto', p, line(p));
  }
  const young = byScore.find(p => p.age <= 22);
  if (young) add('joven', young, line(young));
  const sixth = byScore.find(p => !w.clubs[p.teamId!]?.starters.includes(p.id) && per(p, p.stats.min) >= 12 && per(p, p.stats.min) <= 24);
  if (sixth) add('sexto', sixth, `${line(sixth)} saliendo del banquillo`);
  const def = (p: PlayerRecord) => per(p, p.stats.stl) * 2.2 + per(p, p.stats.blk) * 2 + (p.attrs.perimeterDef + p.attrs.interiorDef) / 40 + per(p, p.stats.min) / 30;
  const defender = [...pool].sort((a, b) => def(b) - def(a))[0];
  add('defensor', defender, `${f1(per(defender, p0(defender).stl))} robos y ${f1(per(defender, p0(defender).blk))} tapones por partido`);
  // Entrenador del año: el que más supera lo que se esperaba de su plantilla
  const expected = leagueClubs(w, league).map(c => ({ c, q: squadQuality(w, c) })).sort((a, b) => b.q - a.q);
  const pos = new Map(table.map((r, i) => [r.clubId, i]));
  const over = expected.map((e, i) => ({ c: e.c, gain: i - (pos.get(e.c.id) ?? i) })).sort((a, b) => b.gain - a.gain)[0];
  if (over) out.push({
    season: w.season, league, key: 'entrenador', label: LABEL.entrenador, clubId: over.c.id,
    name: over.c.id === w.userClubId ? (w.managerName ?? 'Tú') : `Entrenador de ${over.c.name}`,
    detail: `${(pos.get(over.c.id) ?? 0) + 1}.º con la ${expected.findIndex(e => e.c.id === over.c.id) + 1}.ª plantilla de la liga`,
  });

  (w.awards ??= []).push(...out);
  // Efectos y noticias
  for (const a of out) {
    const p = a.playerId ? w.players[a.playerId] : undefined;
    if (p) p.morale = Math.min(100, p.morale + (a.key === 'mvp' ? 12 : 7));
  }
  const mine = out.filter(a => a.clubId === w.userClubId);
  const mvp = out.find(a => a.key === 'mvp')!;
  // Los de otra división solo se cuentan si hay alguien tuyo (un cedido, por ejemplo)
  if (league !== userLeague(w)) return out;
  addNews(w, 'season', `${mvp.name}, MVP de la temporada`,
    `Premios de ${LEAGUES[league].the} ${w.season}-${(w.season + 1) % 100}. MVP: ${mvp.name} (${mvp.detail}). ` +
    `Quinteto ideal: ${out.filter(a => a.key === 'quinteto').map(a => a.name).join(', ')}.` +
    (mine.length ? ` De tu equipo: ${mine.map(a => `${a.name} (${a.label.toLowerCase()})`).join(', ')}.` : ''),
    { important: mine.length > 0 });
  if (mine.some(a => a.key === 'entrenador')) {
    const c = w.clubs[w.userClubId!];
    c.boardConfidence = Math.min(100, c.boardConfidence + 5);
  }
  return out;
}

const p0 = (p: PlayerRecord) => p.stats;
function squadQuality(w: World, c: ClubRecord): number {
  const top = roster(w, c.id).map(p => overall(p)).sort((a, b) => b - a).slice(0, 8);
  return top.reduce((s, v) => s + v, 0) / Math.max(1, top.length);
}

/** MVP de la final: el mejor del ganador en la serie (valoración total) */
export function giveFinalsMvp(w: World, seriesId: string, championId: string, league: LeagueId = userLeague(w)): Award | null {
  if ((w.awards ?? []).some(a => a.season === w.season && a.key === 'final' && (a.league ?? 'acb') === league)) return null;
  const tot = new Map<string, { pir: number; pts: number; gp: number }>();
  for (const f of w.fixtures) {
    if (f.seriesId !== seriesId || !f.result?.gameId) continue;
    const box = w.games[f.result.gameId]?.box as GameResult | undefined;
    if (!box) continue;
    const line = box.home.teamId === championId ? box.home : box.away.teamId === championId ? box.away : null;
    for (const l of line?.players ?? []) {
      if (!l.seconds) continue;
      const t = tot.get(l.playerId) ?? { pir: 0, pts: 0, gp: 0 };
      t.pir += pir(l); t.pts += l.pts; t.gp++;
      tot.set(l.playerId, t);
    }
  }
  const best = [...tot.entries()].filter(([id]) => w.players[id]).sort((a, b) => b[1].pir - a[1].pir)[0];
  if (!best) return null;
  const p = w.players[best[0]], t = best[1];
  const a: Award = { season: w.season, league, key: 'final', label: LABEL.final, playerId: p.id, clubId: championId, name: p.name,
    detail: `${f1(t.pts / t.gp)} pts y ${f1(t.pir / t.gp)} de valoración por partido en la final` };
  (w.awards ??= []).push(a);
  p.morale = Math.min(100, p.morale + 10);
  if (league === userLeague(w)) addNews(w, 'season', `${p.name}, MVP de la final`, `${a.detail}.`, { important: championId === w.userClubId });
  return a;
}

/** Premios de un jugador (para su ficha) */
export const awardsOf = (w: World, playerId: string) => (w.awards ?? []).filter(a => a.playerId === playerId);
