// Campeonato de España Júnior (U18), o el del país de la partida: en mayo juegan los equipos júnior de los clubes de las dos primeras divisiones
// (jugadores de 18 años o menos de la cantera y del primer equipo). Los 32 mejores, en ocho grupos de cuatro, y desde ahí
// eliminatorias a un partido hasta la final (en las partidas con una sola división, cuatro grupos y cuartos).
// Los que juegan con tu club ganan algo de progresión y moral; el campeón, más.
import { overall } from '../engine/engine.js';
import type { Attributes } from '../engine/types.js';
import { countryOfGame, type CountryId } from './countries.js';
import type { PlayerRecord, World } from './model.js';
import { addNews, makeRng } from './world.js';

export interface JuniorGame { stage: string; opp: string; us: number; them: number }
export interface JuniorEdition {
  season: number;
  champion: string; runnerUp: string;
  mvp: { id: string; name: string; club: string } | null;
  /** Lo que hizo el equipo del usuario */
  user?: { club: string; result: string; games: JuniorGame[]; players: string[] };
  /** De qué país es, si no es España */
  country?: CountryId;
}

export const juniorDate = (season: number) => `${season + 1}-05-09`;
export const JUNIOR_MAX_AGE = 18;

/** Equipo júnior de un club: sus jugadores de 18 años o menos (cantera y primer equipo) */
export function juniorTeam(w: World, clubId: string): PlayerRecord[] {
  return Object.values(w.players).filter(p => p.teamId === clubId && p.age <= JUNIOR_MAX_AGE && !p.loan)
    .sort((a, b) => overall(b) - overall(a)).slice(0, 12);
}

/** Nivel del equipo: media de los 8 mejores. Los huecos los cubren juveniles sin ficha profesional,
 *  mejores en los clubes con más prestigio y mejor cantera */
export function juniorLevel(ps: PlayerRecord[], filler = 34): number {
  const top = ps.map(p => overall(p)).slice(0, 8);
  while (top.length < 8) top.push(filler);
  return top.reduce((s, v) => s + v, 0) / 8;
}

export const juniorFiller = (w: World, clubId: string) => {
  const c = w.clubs[clubId];
  return 30 + (c.facilities?.youth ?? 2) * 1.5 + c.prestige / 12;
};

export function juniorBetween(w: World, from: string, to: string): void {
  const d = juniorDate(w.season);
  if (from < d && to >= d) playJunior(w);
}

function playJunior(w: World): void {
  if ((w.junior ?? []).some(e => e.season === w.season)) return;
  const rng = makeRng(w);
  const user = w.userClubId;
  const all = Object.values(w.clubs).map(c => ({ id: c.id, name: c.name, players: juniorTeam(w, c.id) }))
    .map(t => ({ ...t, level: juniorLevel(t.players, juniorFiller(w, t.id)) }));
  // Fase final de 32: los mejores y, si tiene jugadores, el tuyo
  const field = all.length >= 32 ? 32 : all.length;
  const clubs = [...all].sort((a, b) => Number(b.id === user && b.players.length > 0) - Number(a.id === user && a.players.length > 0) || b.level - a.level).slice(0, field);
  if (clubs.length < 8) return;
  const G = field === 32 ? 8 : 4;
  const log: JuniorGame[] = [];
  const play = (a: typeof clubs[0], b: typeof clubs[0], stage: string) => {
    const margin = (a.level - b.level) * 1.5 + rng.normal(0, 12);
    const total = rng.normal(140, 12);
    let x = Math.round((total + margin) / 2), y = Math.round((total - margin) / 2);
    if (x === y) { if (rng.chance(0.5)) x += rng.int(2, 7); else y += rng.int(2, 7); }
    if (a.id === user) log.push({ stage, opp: b.name, us: x, them: y });
    if (b.id === user) log.push({ stage, opp: a.name, us: y, them: x });
    return x > y ? a : b;
  };
  // Grupos sorteados por nivel (bombos), todos contra todos; pasan los dos primeros
  const pots = [...clubs].sort((a, b) => b.level - a.level);
  const groups: typeof clubs[] = Array.from({ length: G }, () => []);
  pots.forEach((t, i) => groups[Math.floor(i / G) % 2 ? G - 1 - (i % G) : i % G].push(t));
  const qualified: typeof clubs[] = [];
  for (const [gi, g] of groups.entries()) {
    const wins = new Map(g.map(t => [t.id, 0]));
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const win = play(g[i], g[j], `Grupo ${'ABCDEFGH'[gi]}`);
      wins.set(win.id, wins.get(win.id)! + 1);
    }
    qualified.push([...g].sort((a, b) => wins.get(b.id)! - wins.get(a.id)! || b.level - a.level).slice(0, 2));
  }
  // Cruces: 1.º A – 2.º B, 1.º C – 2.º D… y, por el otro lado del cuadro, 1.º B – 2.º A, 1.º D – 2.º C…
  const cross = [0, 1].flatMap(k => Array.from({ length: G / 2 }, (_, i) => [qualified[i * 2 + k][0], qualified[i * 2 + 1 - k][1]]));
  let left = cross.map(([a, b]) => play(a, b, G === 8 ? 'Octavos' : 'Cuartos'));
  if (G === 8) left = [0, 2, 4, 6].map(i => play(left[i], left[i + 1], 'Cuartos'));
  const sf = left;
  const fin = [play(sf[0], sf[1], 'Semifinales'), play(sf[2], sf[3], 'Semifinales')];
  const champ = play(fin[0], fin[1], 'Final');
  const runner = fin[0] === champ ? fin[1] : fin[0];
  const best = champ.players[0];
  const ed: JuniorEdition = {
    season: w.season, champion: champ.name, runnerUp: runner.name,
    mvp: best ? { id: best.id, name: best.name, club: champ.name } : null,
  };
  // Tu equipo: resultado, progresión y moral de los que jugaron
  const mine = clubs.find(t => t.id === user);
  if (mine) {
    const result = champ === mine ? 'Campeón' : runner === mine ? 'Subcampeón' : log.some(g => g.stage === 'Semifinales') ? 'Semifinales'
      : log.some(g => g.stage === 'Cuartos') ? 'Cuartos' : log.some(g => g.stage === 'Octavos') ? 'Octavos' : 'Fase de grupos';
    ed.user = { club: mine.name, result, games: log, players: mine.players.map(p => p.name) };
    const keys = Object.keys(mine.players[0]?.attrs ?? {}) as (keyof Attributes)[];
    for (const p of mine.players) {
      // Cada partido suma algo de progresión, repartida en atributos al azar (sin pasar del techo)
      const gain = Math.round(log.length * 0.35 + (result === 'Campeón' ? 1 : 0));
      for (let i = 0; i < gain && overall(p) < p.potential; i++) {
        const k = keys[rng.int(0, keys.length - 1)];
        p.attrs[k] = Math.min(99, p.attrs[k] + 1);
      }
      p.morale = Math.min(100, p.morale + (result === 'Campeón' ? 8 : 3));
    }
    const def = countryOfGame(w);
    if (mine.players.length) {
      addNews(w, 'info', result === 'Campeón' ? def.juniorChamps : `${def.junior}: ${result.toLowerCase()}`,
        `${log.map(g => `${g.stage}: ${g.us > g.them ? 'victoria' : 'derrota'} ante ${g.opp} (${g.us}-${g.them})`).join('. ')}. ` +
        `Campeón: ${champ.name}${best ? `; MVP, ${best.name}` : ''}. Los que han jugado vuelven con algo más de nivel y moral.`, { important: result === 'Campeón' });
    } else {
      addNews(w, 'info', def.junior, `Tu club no tiene jugadores júnior (18 años o menos) y no participa. Campeón: ${champ.name}.`);
    }
  }
  if (w.country) ed.country = w.country;
  w.junior = [ed, ...(w.junior ?? [])].slice(0, 10);
}
