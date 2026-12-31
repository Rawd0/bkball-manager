// Plan previo de la IA. Solo usa la plantilla propia y actas ya disputadas.
// El partido en directo guarda una copia del plan, igual que con el técnico humano.
import { overall } from '../engine/engine.js';
import type { Attributes, GameResult, Player, Tactic, Team } from '../engine/types.js';
import type { World } from './model.js';
import { roster } from './world.js';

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
  const mobile = avg(bigs, 'perimeterDef') >= avg(bigs, 'interiorDef') - 7;
  return {
    ...base, pace, shotBias: inside ? -0.16 : outside ? 0.18 : 0,
    pnrCoverage: mobile ? 'switch' : pace > 0.6 ? 'hedge' : 'drop',
    plays: { ...base.plays, ...(inside ? { post: 34, pickAndRoll: 24 }
      : outside ? { offScreen: 32, cutsMotion: 23 } : { pickAndRoll: 38, drive: 19 }) },
  };
}

/** Una muestra pequeña o sin actas disponibles no justifica cambiar el plan. */
export function scoutFocus(w: World, opponent: string, date: string): Tactic['defFocus'] {
  const recent = w.fixtures.filter(f => f.date < date && f.result?.gameId &&
    (f.homeId === opponent || f.awayId === opponent) && w.games[f.result.gameId]?.box)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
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

export function rivalTactic(w: World, id: string, opponent: string, date: string, base: Tactic): Tactic {
  const style = clubStyle(roster(w, id).filter(p => !p.injury && !p.callUp), base);
  return { ...style, defFocus: scoutFocus(w, opponent, date) ?? style.defFocus };
}

export function prepareRival(w: World, team: Team, opponent: string, date: string): Team {
  if (team.id === w.userClubId || !w.clubs[team.id]) return team;
  const tactic = rivalTactic(w, team.id, opponent, date, team.tactic);
  // Se conservan las reglas expresas si el club ya las tiene.
  return { ...team, tactic, plans: team.plans?.length ? team.plans : [
    { when: 'perdiendo', fromPeriod: 4, margin: 9, tactic: {
      ...tactic, name: 'Remontada', pace: 0.76, shotBias: tactic.shotBias + 0.18, defPressure: 0.68,
    } },
    { when: 'ganando', fromPeriod: 4, margin: 10, tactic: {
      ...tactic, name: 'Control', pace: 0.32, offRebFocus: 0.35, defPressure: 0.4,
    } },
  ] };
}
