// Datos de la pizarra: el cuaderno de jugadas, quién termina cada jugada del libro con este quinteto y el próximo rival.
import { PLAY_SHOTS, playProfile } from '../engine/playbook.js';
import type { Player, PlayType, Position } from '../engine/types.js';
import { MAX_PLAYS, notebookOf, playKnown } from '../game/board.js';
import { clubInfo } from '../game/competitions.js';
import { clubDorsals } from '../game/dorsals.js';
import type { PlayerRecord, World } from '../game/model.js';
import { positionFitAll } from '../game/positions.js';
import { foreignTeam, nextDay } from '../game/season.js';
import { activeSystem, systemsOf } from '../game/systems.js';
import { matchTeam, roster } from '../game/world.js';
import { portraitUrl } from '../game/portraits.js';
import { knownAttrs } from './views.js';

const scale = (v: number) => Math.max(1, Math.min(20, Math.round(v / 5)));

/** `line` permite ver las jugadas del libro con otros cinco (la segunda unidad) */
export function boardView(w: World, systemId?: string, line?: string[]) {
  const club = w.clubs[w.userClubId!], nb = notebookOf(w);
  const own = roster(w, club.id).filter(p => !p.youth), num = clubDorsals(w, club.id);
  const sys = systemsOf(club).find(s => s.id === systemId) ?? activeSystem(club);
  const ids = line?.length === 5 && line.every(id => own.some(p => p.id === id)) ? line : club.starters;
  const five = ids.map(id => own.find(p => p.id === id)).filter((p): p is PlayerRecord => !!p);
  const players: Player[] = five.map(p => ({ ...p, posFit: positionFitAll(p) }));
  return {
    max: MAX_PLAYS,
    plays: nb.plays.map(p => ({
      id: p.id, name: p.name, start: p.start, ball: p.ball, steps: p.steps, known: Math.round(playKnown(p)), fresh: !!p.fresh,
      use: p.use.season === w.season && p.use.n ? { n: p.use.n, clean: p.use.clean, pts: p.use.pts } : null,
    })),
    /** El resto del ataque esta temporada, para comparar */
    rest: nb.rest.season === w.season && nb.rest.n >= 40 ? { n: nb.rest.n, pts: nb.rest.pts } : null,
    people: own.map(p => ({
      id: p.id, name: p.name, position: p.position, dorsal: num.get(p.id)!, portrait: portraitUrl(w, p), injury: !!p.injury && p.injury.daysLeft > 0,
      three: scale(p.attrs.three), mid: scale(p.attrs.midRange), finishing: scale(p.attrs.finishing), post: scale(p.attrs.post),
      passing: scale(p.attrs.passing), handling: scale(p.attrs.ballHandling), strength: scale(p.attrs.strength),
    })),
    five: club.starters,
    /** Jugadas del libro: parte de cada uno de los cinco (por puesto) y tipos de tiro, en % */
    book: Object.fromEntries((Object.keys(PLAY_SHOTS) as PlayType[]).map(k => {
      const r = players.length === 5 ? playProfile(players, k, sys.tactic, club.instructions) : null;
      const pct = (v: number) => Math.round(v * 100);
      return [k, r ? { finish: r.finish.map(pct), shots: { rim: pct(r.shots.rim), post: pct(r.shots.post), mid: pct(r.shots.mid), three: pct(r.shots.three) } } : null];
    })),
    rival: rivalOf(w),
  };
}

/** Quinteto probable del próximo rival y cómo defiende, si se sabe */
function rivalOf(w: World) {
  const user = w.userClubId!, day = w.phase === 'offseason' ? null : nextDay(w);
  const f = day?.today.find(x => x.homeId === user || x.awayId === user) ?? w.fixtures.filter(x => !x.result && (x.homeId === user || x.awayId === user)).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!f) return null;
  const id = f.homeId === user ? f.awayId : f.homeId, info = clubInfo(w, id), home = !!w.clubs[id];
  const team = home ? matchTeam(w, id, true) : foreignTeam(w, id);
  const list = team.starters.map(x => w.players[x]).filter(Boolean), num = clubDorsals(w, id);
  const known = list.length ? list.reduce((s, p) => s + knownAttrs(w, p).k, 0) / list.length : 0;
  const t = home ? activeSystem(w.clubs[id]).tactic : null;
  return {
    id, name: info.name, short: info.short, color: info.color, date: f.date,
    five: list.map((p, i) => ({ id: p.id, name: p.name, dorsal: num.get(p.id) ?? p.dorsal ?? 0, position: (i + 1) as Position, rating: knownAttrs(w, p).rating })),
    /** Con pocos informes no se sabe cómo juegan */
    defense: t && known >= 25 ? t.defense ?? 'individual' : null,
    favourite: t && known >= 25 ? (Object.entries(t.plays).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] as PlayType | undefined) ?? null : null,
  };
}
