// Mi carrera: reputación, club y junta, ofertas, banquillos libres, selección e historial. Y los clubes entre los que se elige.
import { overall } from '../engine/engine.js';
import { canChoose, careerOf, nationalPools, nationalRanking, nationalReach, nationalSquad, reachOf, repLabel } from '../game/career.js';
import { clubInfo } from '../game/competitions.js';
import { COUNTRIES, countryIdOf, countryOfGame } from '../game/countries.js';
import { askChance, type Bench, benchOf, chanceLabel, listensTo, MAX_ASKS } from '../game/jobs.js';
import { euroOfPlan } from '../game/euroleague.js';
import { defOf, expectedPlace, goalFor, goalText, LEAGUES } from '../game/leagues.js';
import type { PlayerRecord, World } from '../game/model.js';
import { foreignLeague, otherCountries } from '../game/otherLeagues.js';
import { abroadRoster } from '../game/rosters.js';
import { standings } from '../game/season.js';
import { roster } from '../game/world.js';
import { clubSummary, POS, to20 } from './views.js';

/** Lo que vale una plantilla, 1–20: la media de sus ocho mejores */
export const strengthOf = (w: World, id: string): number => {
  const o = (w.clubs[id] ? roster(w, id) : abroadRoster(w, id)).map(p => overall(p)).sort((a, b) => b - a).slice(0, 8);
  return o.length ? to20(o.reduce((a, b) => a + b, 0) / o.length) : 0;
};
const leagueRef = (b: Bench) => { const d = LEAGUES[b.league]; return { id: d.id, name: d.name, the: d.the, short: d.short, tier: d.tier, country: d.country, cut: d.format.playIn ? 10 : d.playoffs[1] }; };

/** Ficha corta de un banquillo, de aquí o de fuera */
function benchView(w: World, b: Bench) {
  const c = w.clubs[b.id];
  return { id: b.id, name: b.name, short: b.short, color: b.color, city: b.city, league: leagueRef(b), foreign: b.foreign, prestige: b.prestige, place: b.place || null, teams: b.teams,
    /** Competición europea que va a jugar, en cuanto se reparten las plazas */
    europe: w.europe ? euroOfPlan(w.europe, b.id) : null, europeKnown: !!w.europe,
    salaryBudget: b.salaryBudget, strength: strengthOf(w, b.id), objective: c ? goalText(c) : LEAGUES[b.league].goalText[goalFor(b.expected, b.league)] };
}

/** Clubes entre los que se puede elegir: al empezar, los del país; sin equipo, los que te llaman, también de fuera */
export function clubsForChoice(w: World) {
  const here = Object.values(w.clubs).filter(c => canChoose(w, c.id)).map(c => ({ ...clubSummary(w, c), strength: strengthOf(w, c.id), foreign: false }));
  const away = careerOf(w).jobOffers.filter(id => !w.clubs[id]).map(id => benchOf(w, id)).filter((b): b is Bench => !!b).map(b => benchView(w, b));
  return [...here, ...away].sort((a, b) => a.league.tier - b.league.tier || b.prestige - a.prestige);
}

export function careerView(w: World) {
  const c = careerOf(w);
  const user = w.userClubId ? w.clubs[w.userClubId] : null;
  const table = standings(w);
  const place = user && table.find(r => r.clubId === user.id)?.gp ? table.findIndex(r => r.clubId === user.id) + 1 : 0;
  const ranking = nationalRanking(w);
  const nat = c.national;
  const pool = nat ? nationalPools(w).get(nat.country) ?? [] : [];
  const squad = new Set(nationalSquad(w).map(p => p.id));
  const natRow = (p: PlayerRecord) => ({
    id: p.id, name: p.name, pos: POS[p.position], age: p.age,
    club: p.teamId ? w.clubs[p.teamId]?.short ?? '' : p.abroad ? clubInfo(w, p.abroad.clubId).short : '',
    rating: to20(overall(p)), injury: !!p.injury, chosen: c.national!.squad.includes(p.id), inSquad: squad.has(p.id),
  });
  const pending = w.news.filter(n => (n.decision?.type === 'job' || n.decision?.type === 'national') && !n.decision.resolved);
  const offers = pending.map(n => {
    const id = n.decision!.payload?.clubId, b = id ? benchOf(w, id) : null;
    return { newsId: n.id, title: n.title, type: n.decision!.type, clubId: id ?? null, country: n.decision!.payload?.country ?? null, bench: b ? benchView(w, b) : null };
  });
  const asked = new Set(offers.map(o => o.clubId));
  // Los banquillos libres solo se miran en verano, y dejan de importar cuando ya has firmado
  const openings = w.phase === 'offseason' && !c.moveTo
    ? (c.openings ?? []).map(o => ({ o, b: benchOf(w, o.clubId) })).filter((x): x is { o: typeof x.o; b: Bench } => !!x.b && x.o.clubId !== w.userClubId)
      .map(({ o, b }) => { const p = askChance(w, b); return { ...benchView(w, b), expected: b.expected, chance: chanceLabel(p), possible: p > 0, asked: o.asked ?? null, offered: asked.has(b.id) }; })
      // Primero los que ya te quieren, después los más grandes a tu alcance y al final los que no
      .sort((a, b) => Number(b.offered) - Number(a.offered) || Number(b.possible) - Number(a.possible) || b.prestige - a.prestige)
    : [];
  const moveTo = c.moveTo ? benchOf(w, c.moveTo) : null, here = countryIdOf(w);
  // Solo los países cuyas ligas existen en la partida
  const playable = [countryOfGame(w), ...otherCountries(w).filter(x => foreignLeague(w, x.league).length >= 6)];
  return {
    manager: w.managerName,
    reputation: Math.round(c.reputation), label: repLabel(c.reputation),
    reach: Math.round(reachOf(c.reputation)),
    club: user ? {
      id: user.id, name: user.name, short: user.short, color: user.color, prestige: user.prestige,
      confidence: user.boardConfidence, objective: goalText(user), place, expected: expectedPlace(user), league: defOf(user).name,
      since: c.stints.at(-1)?.from ?? null,
    } : null,
    moveTo: moveTo ? { id: moveTo.id, name: moveTo.name, foreign: moveTo.foreign, country: moveTo.country } : null,
    offers, openings, asksLeft: Math.max(0, MAX_ASKS - (c.asks ?? 0)),
    /** De qué países se escuchan ofertas */
    countries: playable.map(x => ({ id: x.id, name: x.name, league: LEAGUES[x.league].name, here: x.id === here, on: listensTo(w, x.id) })),
    national: nat ? {
      country: nat.country, since: nat.since, rank: ranking.findIndex(r => r.country === nat.country) + 1, teams: ranking.length,
      squad: pool.filter(p => squad.has(p.id)).map(natRow),
      pool: pool.slice(0, 40).map(natRow),
      log: c.nationalLog.slice(0, 12), titles: c.nationalTitles,
    } : null,
    nationalTeams: ranking.map((r, i) => ({ country: r.country, need: nationalReach(i, ranking.length) })),
    stints: c.stints.map(s => { const i = clubInfo(w, s.clubId), x = w.foreign?.clubs[s.clubId]; return { ...s, short: i.short, color: i.color, country: x?.country ?? (w.clubs[s.clubId] ? COUNTRIES[here].name : null) }; }),
    history: [...c.history].reverse().map(h => { const d = LEAGUES[h.league ?? 'acb']; return { ...h, league: d.id, leagueName: d.name, tier: d.tier, country: d.country }; }),
    titles: c.history.flatMap(h => h.titles.map(t => ({ season: h.season, title: t, club: h.clubName }))),
    awards: (w.awards ?? []).filter(a => a.key === 'entrenador' && c.stints.some(s => s.clubId === a.clubId) && c.history.some(h => h.season === a.season && h.clubId === a.clubId)).map(a => ({ season: a.season, label: a.label })),
  };
}
