// Plan previo de la IA: lo que le gusta a su entrenador, lo que permite su plantilla y lo que se sabe del rival por actas ya disputadas.
// El partido en directo guarda una copia del plan, igual que con el técnico humano.
import { overall } from '../engine/engine.js';
import type { Attributes, GameResult, Player, Tactic, Team } from '../engine/types.js';
import { coachOf, type Coach } from './coaches.js';
import type { Fixture, World } from './model.js';
import { roster } from './world.js';

const mix = (a: number, b: number, k: number) => Math.round((a + (b - a) * k) * 100) / 100;

export function clubStyle(players: Player[], base: Tactic): Tactic {
  const rotation = [...players].sort((a, b) => overall(b) - overall(a)).slice(0, 9);
  const guards = rotation.filter(p => p.position <= 3), bigs = rotation.filter(p => p.position >= 4);
  if (!guards.length || !bigs.length) return base;
  const avg = (ps: Player[], key: keyof Attributes) => ps.reduce((s, p) => s + p.attrs[key], 0) / ps.length;
  const speed = avg(rotation, 'speed');
  const three = avg(guards, 'three'), post = avg(bigs, 'post'), pass = avg(guards, 'passing');
  // Fortalezas relativas: también un equipo modesto puede jugar alrededor de su pívot.
  const inside = post >= three && post >= pass;
  const outside = !inside && three >= pass;
  const pace = speed >= 59 ? 0.64 : speed < 52 ? 0.33 : 0.5;
  return {
    ...base, pace, shotBias: inside ? -0.16 : outside ? 0.18 : 0,
    pnrCoverage: mobileBigs(bigs) ? 'switch' : pace > 0.6 ? 'hedge' : 'drop',
    plays: { ...base.plays, ...(inside ? { post: 34, pickAndRoll: 24 }
      : outside ? { offScreen: 32, cutsMotion: 23 } : { pickAndRoll: 38, drive: 19 }) },
  };
}
function mobileBigs(bigs: Player[]): boolean {
  const avg = (key: keyof Attributes) => bigs.reduce((s, p) => s + p.attrs[key], 0) / Math.max(1, bigs.length);
  return avg('perimeterDef') >= avg('interiorDef') - 7;
}

/** Últimos partidos de un equipo con acta, del más reciente al más antiguo */
const playedBefore = (w: World, id: string, date: string): Fixture[] => w.fixtures.filter(f => f.date < date && f.result?.gameId &&
  (f.homeId === id || f.awayId === id) && w.games[f.result.gameId]?.box).sort((a, b) => b.date.localeCompare(a.date));

/** Una muestra pequeña o sin actas disponibles no justifica cambiar el plan. */
export function scoutFocus(w: World, opponent: string, date: string): Tactic['defFocus'] {
  const recent = playedBefore(w, opponent, date).slice(0, 5);
  let two = 0, three = 0;
  for (const f of recent) {
    const box = w.games[f.result!.gameId].box as GameResult;
    const side = f.homeId === opponent ? box.home : box.away;
    for (const p of side.players) { two += p.fg2a; three += p.fg3a; }
  }
  if (recent.length < 3 || two + three < 120) return;
  const share = three / (two + three);
  return share >= 0.48 ? 'negar_triple' : share <= 0.35 ? 'cerrar_zona' : undefined;
}

/** Cuánto manda la idea del entrenador (0–1): con el tiempo la impone; si es flexible o el equipo va mal, cede ante lo que hay */
export function authority(w: World, coach: Coach, date: string): number {
  const here = Math.max(0, (Date.parse(date) - Date.parse(coach.since)) / 864e5);
  return (0.4 + 0.6 * Math.min(1, here / 75)) * (1 - 0.55 * coach.style.flex) * (losing(w, coach.clubId!, date) ? 0.55 : 1);
}
/** Cuatro derrotas en los cinco últimos partidos oficiales */
export function losing(w: World, id: string, date: string): boolean {
  const last = w.fixtures.filter(f => f.result && f.comp !== 'amistoso' && f.date < date && (f.homeId === id || f.awayId === id)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  return last.length === 5 && last.filter(f => (f.homeId === id) === (f.result!.home < f.result!.away)).length >= 4;
}

/** Lo que cambia tras perder hace poco con el mismo rival (en una eliminatoria, casi siempre): le quita lo que más daño le hizo */
function lesson(w: World, id: string, opponent: string, date: string, coach: Coach, t: Tactic): Partial<Tactic> {
  if (coach.style.flex < 0.35) return {};
  const f = playedBefore(w, opponent, date).find(x => x.homeId === id || x.awayId === id);
  if (!f || f.comp === 'amistoso' || Date.parse(date) - Date.parse(f.date) > 21 * 864e5) return {};
  const box = w.games[f.result!.gameId].box as GameResult, [me, them] = f.homeId === id ? [box.home, box.away] : [box.away, box.home];
  if (me.pts > them.pts) return {};
  const m3 = them.players.reduce((s, p) => s + p.fg3m, 0), paint = them.extra?.paint ?? 0;
  const out: Partial<Tactic> = m3 * 3 >= paint ? { defFocus: 'negar_triple' } : { defFocus: 'cerrar_zona' };
  if (them.pts - me.pts >= 8) out.pnrCoverage = t.pnrCoverage === 'drop' ? 'hedge' : 'drop';
  return out;
}

export function rivalTactic(w: World, id: string, opponent: string, date: string, base: Tactic): Tactic {
  const players = roster(w, id).filter(p => !p.injury && !p.callUp), style = clubStyle(players, base), coach = coachOf(w, id);
  if (!coach) return { ...style, defFocus: scoutFocus(w, opponent, date) ?? style.defFocus };
  const s = coach.style, k = authority(w, coach, date);
  const bigs = [...players].sort((a, b) => overall(b) - overall(a)).slice(0, 9).filter(p => p.position >= 4);
  // Quien quiere cambiar en los bloqueos necesita interiores que defiendan lejos del aro
  const fits = s.pnr !== 'switch' || mobileBigs(bigs);
  const t: Tactic = {
    ...style, pace: mix(style.pace, s.pace, k), shotBias: mix(style.shotBias, s.three, k), defPressure: mix(style.defPressure, s.pressure, k), offRebFocus: mix(style.offRebFocus, s.reb, k),
    pnrCoverage: fits && k >= 0.3 ? s.pnr : style.pnrCoverage === 'switch' && s.pnr !== 'switch' ? s.pnr : style.pnrCoverage,
    rotation: s.depth > 0.55 ? 'larga' : s.depth < -0.55 ? 'corta' : 'normal',
    defFocus: (s.flex >= 0.3 ? scoutFocus(w, opponent, date) : undefined) ?? style.defFocus,
  };
  return { ...t, ...lesson(w, id, opponent, date, coach, t) };
}

export function prepareRival(w: World, team: Team, opponent: string, date: string): Team {
  if (team.id === w.userClubId || !w.clubs[team.id]) return team;
  const tactic = rivalTactic(w, team.id, opponent, date, team.tactic), coach = coachOf(w, team.id), risk = coach?.style.risk ?? 0.5, youth = coach?.style.youth ?? 0.5;
  // Quien confía en los jóvenes les da más minutos
  const minutes = team.mods?.minutes && Object.fromEntries(team.players.map(p => { const m = team.mods!.minutes![p.id] ?? 0; return [p.id, p.age <= 21 ? m * (0.75 + youth * 0.5) : m]; }));
  // Se conservan las reglas expresas si el club ya las tiene.
  return { ...team, tactic, ...(minutes ? { mods: { ...team.mods, minutes } } : {}), plans: team.plans?.length ? team.plans : [
    { when: 'perdiendo', fromPeriod: risk > 0.7 ? 3 : 4, margin: risk > 0.7 ? 10 : 9, tactic: {
      ...tactic, name: 'Remontada', pace: Math.max(tactic.pace, 0.62 + 0.24 * risk), shotBias: tactic.shotBias + 0.1 + 0.16 * risk, defPressure: Math.max(tactic.defPressure, 0.58 + 0.2 * risk),
    } },
    { when: 'ganando', fromPeriod: 4, margin: risk < 0.35 ? 8 : 11, tactic: {
      ...tactic, name: 'Control', pace: Math.min(tactic.pace, 0.32), offRebFocus: Math.min(tactic.offRebFocus, 0.35), defPressure: Math.min(tactic.defPressure, 0.4),
    } },
  ] };
}

/** Resumen de un plan, para decir en la previa qué ha cambiado desde el último partido contra ti */
export const planKey = (t: Tactic) => ({ pnr: t.pnrCoverage ?? 'drop', focus: t.defFocus ?? 'equilibrada', pace: t.pace > 0.6 ? 'alto' : t.pace < 0.38 ? 'lento' : 'medio' });
export type PlanKey = ReturnType<typeof planKey>;
