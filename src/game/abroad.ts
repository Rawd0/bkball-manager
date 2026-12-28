// Jugadores de otras ligas europeas: las plantillas de los clubes extranjeros (Euroliga, Eurocup, BCL y sus ligas)
// son jugadores completos del mundo. Evolucionan, se pueden ojear y fichar, y juegan contra ti en Europa.
// Con la base de datos real, cada club recibe su plantilla real 2026-27 (europeReal.ts) y se completa
// con jugadores generados hasta 13 si hace falta; con la ficticia, todos se generan.
import { shortlistMoved } from './contracts.js';
import { hasLeague } from './leagues.js';
import { logMove } from './moves.js';
import { abroadRoster, freeAgents, rosterChanged, setAbroad, setTeam } from './rosters.js';
import { overall } from '../engine/engine.js';
import { LEVEL_TO_OVERALL } from '../engine/generator.js';
import type { Position, Team } from '../engine/types.js';
import { EUROPE_2026, FOREIGN_CLUBS } from '../data/europe.js';
import { acbAsForeign, type RealAbroadPlayer, realAbroadRosters } from '../data/europeReal.js';
import { nameKey } from '../data/realDatabase.js';
import { worldClub, worldClubs } from '../data/worldClubs.js';
import { countryIdOf, countryOfGame, inSpain, isLocal } from './countries.js';
import type { ForeignClub, PlayerRecord, World } from './model.js';
import { passYears } from './development.js';
import { importCountry, setOrigin } from './origin.js';
import { foreignPrestige } from './otherLeagues.js';
import { positionFitAll } from './positions.js';
import { spreadWages, targetPayroll } from './salaries.js';
import { census, newcomerCap, widen } from './talent.js';
import { addNews, createPlayerRecord, emptyStats, makeRng, marketSalary, nextId, roundMoney } from './world.js';

export const ABROAD_ROSTER = 13;
const SALARY_FACTOR: Record<string, number> = { España: 0.6, Turquía: 1.15, Grecia: 1.05, Israel: 1, 'Emiratos Árabes': 1.2, Italia: 0.9, Francia: 0.85, Alemania: 0.85, Serbia: 0.85, Lituania: 0.75 };

/** Lo que paga un club de fuera respecto a la Liga Endesa por el mismo jugador (los españoles de fuera de ella, los de Segunda FEB) */
const payFactor = (c: { id: string; country: string; league?: string }) => (c.country === 'España' && !c.id.startsWith('x-') && !c.league ? 1 : SALARY_FACTOR[c.country] ?? 0.8);

export { abroadRoster };

/**
 * Los clubes de las grandes ligas pagan fuera lo mismo que pagarían si se dirigieran: los de Euroliga, treinta millones largos, y un modesto
 * griego, menos de uno. Así, ni las figuras de Olympiacos salen baratas ni los sueldos cambian de golpe al mudarse allí.
 */
export function payForeign(w: World): void {
  for (const c of Object.values(w.foreign.clubs)) {
    const league = c.top ?? (c.league === 'feb' ? 'feb' : null);
    if (!league || c.bare) continue;
    const list = abroadRoster(w, c.id);
    if (list.length >= 8) spreadWages(list, targetPayroll(foreignPrestige(c), league), league);
  }
}

/**
 * Los clubes de los demás países, al empezar una partida: con la base real, los de las otras cinco grandes ligas y los que juegan en
 * Europa; con las demás, solo estos últimos. Los jugadores llegan luego (ensureAbroad).
 */
export function seedWorldClubs(w: World): void {
  w.foreign ??= { clubs: {}, rosters: {} };
  const home = countryIdOf(w), european = new Set(Object.values(EUROPE_2026).flatMap(g => g.flatMap(x => x.clubs)));
  for (const c of worldClubs()) {
    if (w.clubs[c.id] || w.foreign.clubs[c.id] || c.country === countryOfGame(w).name) continue;
    // Una partida en España sin la base real se queda con los de siempre
    if (!w.database.real && (home === 'esp' ? !c.id.startsWith('x-') || !FOREIGN_CLUBS.some(f => f.id === c.id) : !european.has(c.id))) continue;
    w.foreign.clubs[c.id] = { ...c };
  }
}

/**
 * Partidas de antes de la 0.32: en verano entran los clubes que faltaban de las otras cinco grandes ligas, con sus jugadores reales y los
 * años que hayan pasado desde 2026. El mundo tiene ahora más jugadores, y con ese reparto se mide el de los años siguientes.
 */
export function completeWorld(w: World): void {
  if (!w.database?.real || !inSpain(w)) return;
  const home = countryOfGame(w).name, fresh = worldClubs().filter(c => c.top && c.country !== home && !w.clubs[c.id] && !w.foreign.clubs[c.id]);
  if (!fresh.length) return;
  const rng = makeRng(w), years = Math.max(0, w.season + 1 - 2026), names = new Set(Object.values(w.players).map(p => nameKey(p.name))), before = census(w);
  let n = 0;
  for (const c of fresh) {
    w.foreign.clubs[c.id] = { ...c, seeded: true };
    for (const r of realRoster(c.id)) {
      if (names.has(nameKey(r.name)) || r.age + years > 36) continue;
      passYears(addReal(w, rng, { ...r, age: r.age + years }, c), years);
      n++;
    }
  }
  widen(w, before);
  if (w.userClubId) {
    addNews(w, 'transfer', 'Más ligas en el mapa',
      `Desde este verano se siguen enteras las ligas de Italia, Alemania, Francia, Grecia y Turquía: llegan ${fresh.length} clubes y ${n} jugadores más a los que ojear y fichar. En el mercado y en el ojeo puedes buscar en cada una por separado.`,
      { from: 'Dirección deportiva', links: [{ label: 'Mercado europeo', to: 'mercado?tab=europe' }, { label: 'Ojeo', to: 'ojeo' }] });
  }
}

const realRoster = (id: string): RealAbroadPlayer[] => realAbroadRosters().get(id) ?? acbAsForeign().get(id) ?? [];

/** Todos los jugadores de clubes extranjeros, agrupados por club (una sola pasada) */
export function abroadByClub(w: World): Map<string, PlayerRecord[]> {
  const m = new Map<string, PlayerRecord[]>();
  for (const p of Object.values(w.players)) if (p.abroad) m.set(p.abroad.clubId, [...(m.get(p.abroad.clubId) ?? []), p]);
  return m;
}

const levelOf = (w: World, id: string) => w.foreign?.clubs[id]?.level ?? worldClub(id)?.level ?? 55;

/**
 * Completa las plantillas de todos los clubes extranjeros hasta 13 jugadores, equilibradas por puestos. En verano recibe en
 * `pool` a los agentes libres dispuestos a salir: los clubes más fuertes eligen primero y solo se crean jugadores para lo que falte.
 */
export function ensureAbroad(w: World, pool: PlayerRecord[] = []): void {
  w.foreign ??= { clubs: {}, rosters: {} };
  const rng = makeRng(w);
  const byClub = abroadByClub(w);
  const started = w.champions.length > 0;
  // Nadie aparece de la nada por encima de los mejores de la base de datos real, ni si ya sobran figuras
  const best = started ? newcomerCap(w) : 87;
  // Las plantillas reales están unos dos puntos por encima de las generadas para el mismo nivel de club
  const scale = LEVEL_TO_OVERALL + (w.database?.real ? 2 : 0);
  const target: Record<number, number> = { 1: 3, 2: 3, 3: 3, 4: 2, 5: 2 };
  // Los de fuera y, detrás, los españoles que juegan por debajo de la Primera FEB (plantillas algo más cortas). Los de las segundas
  // divisiones de los demás países son solo un nombre
  const always = new Set(FOREIGN_CLUBS.map(c => c.id));
  const all: Pick<ForeignClub, 'id' | 'name' | 'short' | 'country' | 'color' | 'level'>[] = [
    ...FOREIGN_CLUBS.filter(c => !w.clubs[c.id] && c.country !== countryOfGame(w).name), ...Object.values(w.foreign.clubs).filter(c => !always.has(c.id) && !c.bare)];
  const order = pool.length ? all.sort((a, b) => levelOf(w, b.id) - levelOf(w, a.id)) : all;
  for (const def of order) {
    w.foreign.clubs[def.id] ??= { ...def };
    const base = levelOf(w, def.id) + scale;
    const cur = byClub.get(def.id) ?? [];
    const fc = w.foreign.clubs[def.id], home = fc.league === 'feb2' || fc.league === 'feb';
    if (!fc.seeded) {
      fc.seeded = true;
      if (w.database?.real && cur.length === 0) {
        for (const r of realRoster(def.id)) cur.push(addReal(w, rng, r, def));
      }
    }
    // Huecos por puestos, de titular a fondo de banquillo, para que un equipo nuevo no salga con los mejores en un solo puesto
    const levels = cur.map(p => overall(p));
    const open: Position[] = [];
    for (let k = 0; k < 3; k++) for (const pos of [1, 2, 3, 4, 5] as Position[]) if (k < target[pos] - (home && pos <= 2 ? 1 : 0) - cur.filter(p => p.position === pos).length) open.push(pos);
    for (const pos of open.slice(0, Math.max(0, ABROAD_ROSTER + (home ? -2 : 2) - cur.length))) {
      const goal = missingRung(levels, base);
      // Antes de inventar a nadie, el agente libre que encaja en ese hueco
      const at = pool.findIndex(p => p.position === pos && overall(p) >= goal - 4 && overall(p) <= Math.max(goal + 7, base + 12));
      if (at >= 0) {
        const p = pool.splice(at, 1)[0];
        signFree(w, rng, p, def);
        levels.push(overall(p));
        continue;
      }
      const young = goal < base && rng.chance(0.6);
      // Con el mundo en marcha, los que aparecen son sobre todo jóvenes: los veteranos ya existen
      const ages: [number, number] = young ? [19, 22] : started ? (rng.chance(0.65) ? [20, 24] : [24, 30]) : [21, 33];
      const p = createPlayerRecord(w, rng, pos, Math.min(best, goal + rng.normal(0, 3)) - LEVEL_TO_OVERALL, null, ages);
      setOrigin(w, rng, p, rng.chance(home ? 0.72 : 0.55) ? def.country : importCountry(rng, def.country));
      setAbroad(p, { clubId: def.id });
      p.contract = { salary: roundMoney(marketSalary(p) * payFactor(def)), years: rng.int(1, 3) };
      w.players[p.id] = p; rosterChanged();
      levels.push(overall(p));
      // Ya los conocemos un poco por la tele y los informes generales
      const k0 = Math.round(rng.range(8, 30));
      (w.knowledge ??= {})[p.id] ??= k0;
    }
  }
  payForeign(w);
}

/** Plantilla tipo respecto a la media del club: cinco titulares, cinco de rotación y el fondo de banquillo */
const LADDER = [5, 5, 5, 5, 5, -1, -1, -1, -1, -1, -7, -7, -7, -7, -7];
/** Nivel del peldaño más alto que le falta a una plantilla: si se va la estrella, se busca una estrella */
function missingRung(levels: number[], base: number): number {
  const have = [...levels].sort((a, b) => b - a);
  const r = LADDER.findIndex((d, i) => have[i] === undefined || have[i] < base + d - 4);
  return base + (r < 0 ? LADDER.at(-1)! : LADDER[r]);
}

/** Un club de fuera firma a un agente libre. Solo se apunta el movimiento de quien jugaba en la liga */
function signFree(w: World, rng: ReturnType<typeof makeRng>, p: PlayerRecord, def: { id: string; name: string; country: string }): void {
  const salary = roundMoney(marketSalary(p) * payFactor(def)), years = p.age >= 33 ? 1 : rng.int(1, 3);
  const last = p.history.at(-1);
  if (last && last.season >= w.season - 1 && last.teamShort !== '-' && hasLeague(w, last.league ?? 'acb')) logMove(w, p, { kind: 'fichaje', from: null, to: def.id, salary, years });
  shortlistMoved(w, p, def.name);
  setAbroad(p, { clubId: def.id });
  setTeam(p, null);
  p.contract = { salary, years };
  p.morale = 75;
}

/** Crea el registro de un jugador real de un club extranjero */
function addReal(w: World, rng: ReturnType<typeof makeRng>, r: RealAbroadPlayer, club: { id: string; country: string }): PlayerRecord {
  const p: PlayerRecord = {
    id: nextId(w, 'p'), name: r.name, position: r.position, heightCm: r.heightCm, age: r.age, attrs: { ...r.attrs }, tend: { ...r.tend },
    potential: r.potential, nationality: r.nationality, homegrown: isLocal(w, r), ...(r.formedIn ? { formedIn: r.formedIn } : {}), country: r.country, dorsal: r.dorsal,
    teamId: null, contract: null, morale: 70, condition: 100, fatigue: 0, form: 0, rapport: 60, recentPir: [],
    stats: emptyStats(), history: r.past.map(h => ({ ...h })), abroad: { clubId: r.clubId },
  };
  if (p.nationality === 'EXT' && rng.chance(0.15)) p.passport = true;
  p.contract = { salary: roundMoney(marketSalary(p) * payFactor(club)), years: rng.int(1, 3) };
  w.players[p.id] = p; rosterChanged();
  const k0 = Math.round(rng.range(10, 32));
  (w.knowledge ??= {})[p.id] ??= k0;
  return p;
}

/** Equipo de un club extranjero para el motor: sus jugadores disponibles, cada uno en su puesto. `out`: los que hoy no juegan */
export function abroadTeam(w: World, id: string, name: string, short: string, tactic: Team['tactic'], out?: Set<string>): Team | null {
  const all = abroadRoster(w, id).filter(p => !(p.injury && p.injury.daysLeft > 0) && !out?.has(p.id));
  if (all.length < 8) return null;
  const squad = [...all].sort((a, b) => overall(b) - overall(a)).slice(0, 12);
  const starters: string[] = [];
  for (const pos of [1, 2, 3, 4, 5] as Position[]) {
    const pick = squad.find(p => !starters.includes(p.id) && p.position === pos)
      ?? squad.find(p => !starters.includes(p.id) && Math.abs(p.position - pos) === 1)
      ?? squad.find(p => !starters.includes(p.id));
    if (pick) starters.push(pick.id);
  }
  return { id, name, short, players: squad.map(p => ({ ...p, posFit: positionFitAll(p) })), starters, tactic };
}

/** Verano: los contratos en el extranjero avanzan; al acabar, la mayoría renueva y algunos quedan libres */
export function abroadOffseason(w: World): void {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    if (!p.abroad || !p.contract) continue;
    p.contract.years--;
    if (p.contract.years > 0) continue;
    if (rng.chance(p.age <= 33 ? 0.72 : 0.42) && p.age <= 37) {
      p.contract = { salary: roundMoney(marketSalary(p) * 0.9), years: rng.int(1, 3) };
    } else {
      // Queda libre: pasa a la bolsa de agentes libres
      setAbroad(p, undefined);
      setTeam(p, null);
      p.contract = null;
    }
  }
  // Más de la mitad de los del país prefiere seguir aquí; casi todos los demás escuchan ofertas de otras ligas, que buscan antes
  // a los menores de 34 años. Los que acaban de dejar tu club esperan: aún puedes repescarlos
  const mine = w.userClubId ? w.clubs[w.userClubId]?.short : undefined;
  const open = freeAgents(w).filter(p => p.age <= 37 && p.history.at(-1)?.teamShort !== mine && rng.chance(((inSpain(w) ? p.nationality === 'ESP' : p.homegrown) ? 0.4 : 0.85) * (p.age >= 34 ? 0.35 : 1)));
  ensureAbroad(w, open.sort((a, b) => overall(b) - overall(a)));
}
