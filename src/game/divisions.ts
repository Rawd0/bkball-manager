// Divisiones: clubes que cambian de liga, ascensos y descensos de cada verano, y la bolsa de clubes sin liga propia.
//
// En los países con una sola división en juego (todos menos España), los clubes de la segunda son solo un nombre: el que asciende llega con
// los jugadores que ya tenía y completa la plantilla en el mercado, y el que baja sale de la partida.
// Los clubes de la bolsa son clubes de fuera (`w.foreign`, id «x-es-…») con jugadores de verdad: se pueden ojear y fichar, juegan
// la Copa España FEB y, cuando ascienden, pasan a ser clubes completos. Al bajar de la Primera FEB, al revés.
import { investments, restoreInvestments, repriceStaff } from './club.js';
import { fictionalLower } from '../data/fictional.js';
import { febDatabase } from '../data/febReal.js';
import { nameKey } from '../data/realDatabase.js';
import type { DatabaseFile, DbClub, DbPlayer } from '../data/schema.js';
import { overall } from '../engine/engine.js';
import { pairKey } from '../engine/types.js';
import { Rng } from '../engine/rng.js';
import { abroadRoster, ensureAbroad } from './abroad.js';
import { passYears } from './development.js';
import { initEconomy, rebaseBudgets, sponsorWorth } from './economy.js';
import { countryOfGame, inSpain } from './countries.js';
import { activeLeagues, hasLeague, leagueClubs, leagueIds, leagueOf, LEAGUES, type LeagueId, mainLeague, type PoolId, POOLS, theDivision } from './leagues.js';
import { letGo } from './market.js';
import type { ClubRecord, ForeignClub, PlayerRecord, World } from './model.js';
import { rosterChanged, setAbroad, setTeam, setYouth } from './rosters.js';
import { normalizeClubPayroll, salaryForLevel, targetPayroll } from './salaries.js';
import { standings } from './season.js';
import { activeSystem, setFam } from './systems.js';
import { addNews, autoStarters, capNonEu, clubRecord, createClub, fmtMoney, makeRng, payroll, playerFromDb, roster, roundMoney, squadLevel, youthSquad } from './world.js';

const PREFIX = 'x-es-';
export const isPool = (id: string) => id.startsWith(PREFIX);
/** Clubes de la división que hay por debajo de las que se juegan */
export const poolClubs = (w: World, id: PoolId = 'feb2'): ForeignClub[] => Object.values(w.foreign?.clubs ?? {}).filter(c => c.league === id);

const top10 = (l: PlayerRecord[]) => { const o = l.map(p => overall(p)).sort((a, b) => b - a).slice(0, 10); return o.reduce((s, x) => s + x, 0) / Math.max(1, o.length); };

/** Clubes de Segunda FEB de la base de datos, con sus jugadores */
export function seedPool(w: World, db: Pick<DatabaseFile, 'clubs' | 'players'>, years = 0): void {
  w.foreign ??= { clubs: {}, rosters: {} };
  const rng = makeRng(w);
  const taken = new Set(Object.values(w.players).map(p => nameKey(p.name)));
  // Los de las segundas divisiones de los demás países, solo con el nombre
  for (const c of db.clubs.filter(x => x.league && x.league !== 'feb2' && x.league in POOLS)) {
    w.foreign.clubs[c.id] = { id: c.id, name: c.name, short: c.short, country: countryOfGame(w).name, color: c.color, level: c.level - 5, seeded: true, bare: true,
      league: c.league as PoolId, size: c.level, city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName };
  }
  for (const c of db.clubs.filter(x => x.league === 'feb2')) {
    const id = PREFIX + c.id;
    if (w.foreign.clubs[id] || w.clubs[c.id]) continue;
    const mine: PlayerRecord[] = [];
    for (const d of db.players.filter(p => p.clubId === c.id)) {
      if (w.players[d.id] || (years > 0 && taken.has(nameKey(d.name)))) continue;
      const p = recruit(rng, d, years);
      if (!p) continue;
      p.teamId = null;
      p.abroad = { clubId: id };
      p.contract = { salary: roundMoney(Math.max(20_000, salaryForLevel(overall(p)) * 0.6)), years: rng.int(1, 2) };
      w.players[p.id] = p; rosterChanged();
      (w.knowledge ??= {})[p.id] ??= Math.round(rng.range(5, 20));
      mine.push(p);
    }
    w.foreign.clubs[id] = {
      id, name: c.name, short: c.short, country: 'España', color: c.color, level: Math.round(top10(mine) - 10) || Math.round(c.level - 5), seeded: true,
      league: 'feb2', size: c.level, city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName,
    };
  }
}

/** Jugador de la base de datos, con los años que hayan pasado desde entonces (los que ya serían demasiado mayores, no) */
function recruit(rng: Rng, d: DbPlayer, years: number): PlayerRecord | null {
  const age = d.age + years;
  if (years > 0 && age > 36) return null;
  const p = playerFromDb(rng, { ...d, age });
  passYears(p, years);
  return p;
}

/**
 * Partidas empezadas antes de la versión 0.30: al llegar el verano entra la Primera FEB completa (con los clubes que tuviera la de
 * resultados rápidos) y la bolsa de Segunda.
 */
export function installDivisions(w: World, years = Math.max(0, w.season + 1 - 2026)): void {
  if (hasLeague(w, 'feb') || !hasLeague(w, 'acb')) return;
  const src = w.database?.real ? febDatabase(new Rng(20262028)) : fictionalLower();
  const rng = makeRng(w);
  const taken = new Set(Object.values(w.players).map(p => nameKey(p.name)));
  // Los que tenía la liga rápida; si faltan, los de la base que no estén ya en la primera división
  const want: { def: DbClub; real: boolean }[] = [];
  const byShort = new Map(src.clubs.filter(c => c.league === 'feb').map(c => [c.short, c]));
  const inTop = (c: { id: string; short: string }) => Object.values(w.clubs).some(x => x.id === c.id || x.short === c.short);
  for (const f of w.feb?.clubs ?? []) {
    const r = byShort.get(f.short);
    want.push(r ? { def: r, real: true } : { def: { id: f.short.toLowerCase(), league: 'feb', name: f.name, short: f.short, city: f.city, color: f.color, level: f.level, arenaCapacity: 5000 }, real: false });
  }
  for (const c of byShort.values()) if (want.length < 18 && !want.some(x => x.def.short === c.short)) want.push({ def: c, real: true });
  for (const { def, real } of want.filter(x => !inTop(x.def)).slice(0, 18)) {
    if (real) {
      const list: PlayerRecord[] = [];
      for (const d of src.players.filter(p => p.clubId === def.id)) {
        if (w.players[d.id] || taken.has(nameKey(d.name))) continue;
        const p = recruit(rng, d, years);
        if (p) { w.players[p.id] = p; list.push(p); }
      }
      rosterChanged();
      const club = clubRecord(w, { ...def, league: 'feb' }, list);
      w.clubs[club.id] = club;
      capNonEu(w, club.id);
      initEconomy(w, club);
    } else createClub(w, rng, { ...def, league: 'feb' }, Math.min(62, def.level + 5));
  }
  seedPool(w, src, years);
  delete w.feb;
  w.secondDivision = [];
}

// ---------- Cambios de división ----------
/** De una liga a la bolsa: deja de ser un club completo */
function toPool(w: World, id: string): string {
  const c = w.clubs[id], key = PREFIX + id;
  const first = roster(w, id), kids = youthSquad(w, id);
  for (const p of kids) {
    if (p.age >= 18 && first.length < 13) { setYouth(p, false); first.push(p); }
    else { delete w.players[p.id]; rosterChanged(); }
  }
  for (const p of first) { setTeam(p, null); setAbroad(p, { clubId: key }); p.contract = { salary: roundMoney(Math.max(20_000, salaryForLevel(overall(p)) * 0.6)), years: Math.max(1, Math.min(2, p.contract?.years ?? 1)) }; }
  w.foreign.clubs[key] = {
    id: key, name: c.name, short: c.short, country: 'España', color: c.color, level: Math.round(top10(first) - 10), seeded: true,
    league: 'feb2', investments: investments(w, c), size: Math.max(42, c.level - 2), city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName,
  };
  delete w.clubs[id];
  return key;
}

/** De la bolsa a una liga: vuelve a ser un club completo, con sus jugadores */
function fromPool(w: World, key: string, league: LeagueId): ClubRecord {
  const f = w.foreign.clubs[key];
  let id = key.slice(PREFIX.length);
  while (w.clubs[id]) id += 'x';
  const list = abroadRoster(w, key);
  for (const p of list) { setAbroad(p, undefined); setTeam(p, id); p.joined = w.date; }
  const club = clubRecord(w, { id, league, name: f.name, short: f.short, city: f.city ?? '', color: f.color, level: Math.max(48, (f.size ?? 46) + 2), arenaCapacity: f.arenaCapacity ?? 2500, arenaName: f.arenaName }, list);
  restoreInvestments(w, club, f);
  w.clubs[id] = club;
  delete w.foreign.clubs[key];
  capNonEu(w, id);
  initEconomy(w, club);
  return club;
}

/**
 * Un club cambia de liga: su dinero pasa a la escala de la nueva (televisión, patrocinio, afición y masa salarial). Los contratos llevan
 * cláusula de descenso: quien tiene nivel para seguir arriba se va libre y el resto acepta cobrar menos.
 */
function changeLeague(w: World, c: ClubRecord, to: LeagueId): { left: PlayerRecord[]; stay: PlayerRecord[] } {
  const from = leagueOf(c), up = LEAGUES[to].tier < LEAGUES[from].tier;
  const rng = makeRng(w);
  const left: PlayerRecord[] = [], stay: PlayerRecord[] = [];
  if (to === 'acb') delete c.league; else c.league = to;
  c.prestige = Math.round(up ? Math.max(46, c.prestige + 8) : Math.min(44, c.prestige * 0.82));
  c.level = Math.round(up ? Math.max(54, c.level + 2) : Math.max(50, c.level - 3));
  c.tvIncome = LEAGUES[to].tv;
  const worth = sponsorWorth(c.prestige);
  c.sponsorValue = roundMoney(up ? Math.max(worth, (c.sponsorValue ?? c.sponsorIncome) * 1.5) : Math.min(worth, (c.sponsorValue ?? c.sponsorIncome) * 0.65));
  if (c.sponsor && !up) c.sponsor.fixed = roundMoney(c.sponsor.fixed * 0.7);
  c.sponsorIncome = c.sponsor && c.id === w.userClubId ? c.sponsor.fixed : c.sponsorValue;
  c.fanBase = Math.round(c.fanBase * (up ? 1.15 : 0.82));
  c.fanMood = up ? Math.max(0.68, c.fanMood ?? 0.5) : Math.min(0.42, c.fanMood ?? 0.5);
  const target = targetPayroll(c.prestige, to);
  const list = roster(w, c.id).filter(p => !p.loan).sort((a, b) => overall(b) - overall(a));
  if (!up) {
    // Lo que un club de la división puede pagar a un jugador importante marca quién se queda
    const ceiling = Math.max(...leagueClubs(w, to).filter(x => x.id !== c.id).map(x => squadLevel(w, x.id)), 60) + 3;
    for (const p of list) {
      if (!p.contract) continue;
      const q = overall(p), cares = (p.rapport - 55) / 200 + (p.homegrown ? 0.15 : 0);
      const keep = q <= ceiling && rng.chance(Math.max(0.1, Math.min(0.92, 0.78 - Math.max(0, q - (ceiling - 7)) * 0.08 + cares)));
      if (keep || p.age <= 20) { p.contract = { ...p.contract, salary: roundMoney(Math.max(LEAGUES[to].minSalary, Math.min(p.contract.salary * 0.6, salaryForLevel(q) * 1.1))) }; stay.push(p); }
      else left.push(p);
    }
    for (const p of left) letGo(w, c.id, p);
  } else {
    stay.push(...list);
    for (const p of list) if (p.contract && p.contract.salary < LEAGUES[to].minSalary) p.contract.salary = LEAGUES[to].minSalary;
  }
  c.ambition = target;
  rebaseBudgets(w, c, target);
  if (c.id === w.userClubId) repriceStaff(w);
  return { left, stay };
}

export interface SummerMoves { down: string[]; up: string[] }

/**
 * Ascensos y descensos entre las ligas que se juegan y la bolsa de Segunda FEB. `floor`: media de los cinco últimos de la primera
 * división, el nivel con el que los ascendidos tienen que poder competir.
 */
export function promotionRelegation(w: World, floor: number): SummerMoves {
  const out: SummerMoves = { down: [], up: [] };
  if (!inSpain(w)) return singleDivision(w, floor);
  if (!hasLeague(w, 'feb')) return out;
  const rng = makeRng(w);
  const acb = (w.lastTables?.acb ?? w.lastTable ?? standings(w, 'acb').map(r => r.clubId)).filter(id => w.clubs[id] && leagueOf(w.clubs[id]) === 'acb');
  const feb = (w.lastTables?.feb ?? standings(w, 'feb').map(r => r.clubId)).filter(id => w.clubs[id] && leagueOf(w.clubs[id]) === 'feb');
  const final = w.series.find(s => s.league === 'feb' && s.stage === 'F')?.winner;
  const up = [feb[0], final && final !== feb[0] ? final : feb[1]];
  const downAcb = acb.slice(-LEAGUES.acb.down), downFeb = feb.filter(id => !up.includes(id)).slice(-LEAGUES.feb.down);
  const log = { season: w.season, up: [] as NonNullable<World['promotions']>[number]['up'], down: [] as NonNullable<World['promotions']>[number]['down'] };
  const user = w.userClubId;
  // De la Primera FEB a la bolsa
  for (const id of downFeb) {
    log.down.push({ from: 'feb', to: 'feb2', clubId: id, name: w.clubs[id].name });
    out.down.push(id);
    toPool(w, id);
  }
  // Primero bajan los de arriba (sus jugadores salen al mercado) y luego suben los de abajo
  for (const id of downAcb) {
    const c = w.clubs[id];
    log.down.push({ from: 'acb', to: 'feb', clubId: id, name: c.name });
    out.down.push(id);
    const { left, stay } = changeLeague(w, c, 'feb');
    if (id === user) {
      const names = (l: PlayerRecord[]) => l.slice(0, 6).map(p => p.name).join(', ') + (l.length > 6 ? ` y ${l.length - 6} más` : '');
      addNews(w, 'board', `${c.name} jugará la Primera FEB`,
        `Con el descenso se activan las cláusulas de los contratos. ${left.length ? `Se van libres ${names(left)}. ` : ''}${stay.length ? `Se quedan, cobrando menos, ${names(stay)}. ` : ''}` +
        `Sin televisión y con menos patrocinio, la masa salarial baja a ${fmtMoney(c.salaryBudget)}. El primero sube directo y del 2.º al 9.º juegan los playoffs de ascenso.`,
        { important: true, links: [{ label: 'Plantilla', to: 'plantilla' }, { label: 'Finanzas', to: 'finanzas' }, { label: 'Agentes libres', to: 'mercado' }] });
    }
  }
  up.forEach((id, i) => {
    const c = w.clubs[id];
    if (!c) return;
    log.up.push({ from: 'feb', to: 'acb', clubId: id, name: c.name, how: i === 0 ? 'campeón' : 'playoffs' });
    out.up.push(id);
    changeLeague(w, c, 'acb');
    if (id === user) {
      addNews(w, 'board', `${c.name} jugará la Liga Endesa`,
        `El ascenso trae ${fmtMoney(c.tvIncome)} de televisión y más patrocinio: la masa salarial sube a ${fmtMoney(c.salaryBudget)} y hay ${fmtMoney(c.transferBudget)} para fichajes. Toca reforzar la plantilla: los modestos de la Liga Endesa están ${Math.max(1, Math.round((floor - squadLevel(w, id)) / 5))} o más puntos por encima de media.`,
        { important: true, links: [{ label: 'Mercado', to: 'mercado' }, { label: 'Finanzas', to: 'finanzas' }] });
    } else rebuild(w, c);
  });
  // Suben tres de Segunda: los más fuertes con algo de azar (no se juega su liga). El filial de un club que ya está en una liga no puede
  const pool = poolClubs(w).filter(c => !out.down.some(id => c.id === PREFIX + id) && !/ B$/.test(c.name))
    .map(c => ({ c, s: c.level + rng.normal(0, 2.5) })).sort((a, b) => b.s - a.s).slice(0, LEAGUES.feb.down);
  for (const { c } of pool) {
    const club = fromPool(w, c.id, 'feb');
    log.up.push({ from: 'feb2', to: 'feb', clubId: club.id, name: club.name, how: 'ascenso' });
    out.up.push(club.id);
  }
  // El nivel de los que siguen en la bolsa se mueve un poco
  for (const c of poolClubs(w)) c.level = Math.max(29, Math.min(44, Math.round((c.level + rng.normal(0, 1.3)) * 10) / 10));
  ensureAbroad(w);
  (w.promotions ??= []).unshift(log);
  w.promotions = w.promotions.slice(0, 20);
  return out;
}

/**
 * Países con una sola división en juego: los últimos bajan y dejan la partida, con sus jugadores en el mercado, y suben los mejores de la
 * segunda, con algo de azar. En Francia el penúltimo se juega la plaza en los playoffs de ascenso: se salva una de cada dos veces.
 */
function singleDivision(w: World, floor: number): SummerMoves {
  const out: SummerMoves = { down: [], up: [] }, id = mainLeague(w), def = LEAGUES[id], pool = def.below as PoolId | undefined;
  if (!pool || !(pool in POOLS)) return out;
  const rng = makeRng(w);
  const table = (w.lastTables?.[id] ?? w.lastTable ?? standings(w, id).map(r => r.clubId)).filter(x => w.clubs[x]);
  const last = table.slice(-def.down), saved = def.playout && rng.chance(0.5) ? last[0] : null;
  const log = { season: w.season, up: [] as NonNullable<World['promotions']>[number]['up'], down: [] as NonNullable<World['promotions']>[number]['down'] };
  if (def.playout && w.clubs[last[0]]) {
    addNews(w, saved === w.userClubId ? 'board' : 'info', saved ? `${w.clubs[last[0]].name} salva la categoría` : `${w.clubs[last[0]].name} pierde la categoría`,
      saved ? `Gana los playoffs de ascenso de ${theDivision(pool)} y seguirá en ${def.the}.` : `Cae en los playoffs de ascenso de ${theDivision(pool)}, donde se jugaba seguir en ${def.the}.`, { important: last[0] === w.userClubId });
  }
  const candidates = poolClubs(w, pool);
  for (const x of last.filter(c => c !== saved)) {
    const c = w.clubs[x];
    log.down.push({ from: id, to: pool, clubId: x, name: c.name });
    out.down.push(x);
    for (const p of [...roster(w, x), ...youthSquad(w, x)]) {
      if (p.youth || p.age < 18) { delete w.players[p.id]; rosterChanged(); }
      else letGo(w, x, p);
    }
    w.foreign.clubs[x] = { id: x, name: c.name, short: c.short, country: def.country, color: c.color, level: Math.max(40, c.level - 7), seeded: true, bare: true,
      league: pool, investments: investments(w, c), size: Math.max(44, c.level - 2), city: c.city, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName };
    delete w.clubs[x];
  }
  const up = candidates.map(c => ({ c, s: (c.size ?? c.level) + rng.normal(0, 3) })).sort((a, b) => b.s - a.s).slice(0, out.down.length);
  for (const { c } of up) {
    delete w.foreign.clubs[c.id];
    // Llega con ocho jugadores de los que tenía, algo por debajo de los modestos de la división; el resto los pone el mercado
    const club = createClub(w, rng, { id: c.id, name: c.name, short: c.short, city: c.city ?? '', color: c.color, level: Math.max(49, (c.size ?? 48) + 1), league: id, arenaCapacity: c.arenaCapacity, arenaName: c.arenaName }, floor - 2.5, 8);
    restoreInvestments(w, club, c);
    settleBlock(w, club);
    log.up.push({ from: pool, to: id, clubId: club.id, name: club.name, how: 'ascenso' });
    out.up.push(club.id);
  }
  // El tamaño de los que siguen abajo se mueve un poco: no suben siempre los mismos
  for (const c of poolClubs(w, pool)) c.size = Math.max(42, Math.min(56, Math.round(((c.size ?? 48) + rng.normal(0, 0.8)) * 10) / 10));
  ensureAbroad(w);
  (w.promotions ??= []).unshift(log);
  w.promotions = w.promotions.slice(0, 20);
  return out;
}

/** El bloque que sube ya jugaba junto: llega conjuntado como los demás clubes y deja sitio en la masa salarial para reforzarse */
function settleBlock(w: World, c: ClubRecord): void {
  const list = roster(w, c.id), sys = activeSystem(c).id;
  normalizeClubPayroll(w, c.id, c.salaryBudget * 0.55);
  for (const p of list) setFam(p, c.id, sys, 68);
  c.familiarity = 68;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) c.pairMinutes[pairKey(list[i].id, list[j].id)] = 280;
}

/** Un ascendido de la máquina renueva media plantilla: se quedan los mejores y el mercado trae al resto */
function rebuild(w: World, c: ClubRecord): void {
  const list = roster(w, c.id).filter(p => !p.loan).sort((a, b) => overall(b) - overall(a));
  for (const p of list.slice(7)) if (p.age > 21) letGo(w, c.id, p);
  normalizeClubPayroll(w, c.id, Math.min(payroll(w, c.id) * 1.25, c.salaryBudget * 0.45));
  c.starters = autoStarters(w, c.id);
}

/** Clubes de cada liga, para comprobar que nadie se pierde por el camino */
export const divisionSizes = (w: World) => Object.fromEntries(activeLeagues(w).map(id => [id, leagueIds(w, id).length]));
