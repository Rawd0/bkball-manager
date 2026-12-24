// Jugadores de otras ligas europeas: las plantillas de los clubes extranjeros (Euroliga, Eurocup, BCL y sus ligas)
// son jugadores completos del mundo. Evolucionan, se pueden ojear y fichar, y juegan contra ti en Europa.
// Con la base de datos real, cada club recibe su plantilla real 2026-27 (europeReal.ts) y se completa
// con jugadores generados hasta 13 si hace falta; con la ficticia, todos se generan.
import { rosterChanged, setAbroad, setTeam } from './rosters.js';
import { overall } from '../engine/engine.js';
import type { Position, Team } from '../engine/types.js';
import { FOREIGN_CLUBS } from '../data/europe.js';
import { type RealAbroadPlayer, realAbroadRosters } from '../data/europeReal.js';
import type { PlayerRecord, World } from './model.js';
import { positionFitAll } from './positions.js';
import { createPlayerRecord, emptyStats, makeRng, marketSalary, nextId, roundMoney } from './world.js';

export const ABROAD_ROSTER = 13;
/** Países de la Unión Europea (sus jugadores son comunitarios en la liga) */
const EU = new Set(['Grecia', 'Italia', 'Francia', 'Alemania', 'Lituania', 'Letonia', 'Eslovenia', 'Croacia', 'Polonia', 'Chequia',
  'Hungría', 'Bélgica', 'Finlandia', 'Rumanía', 'Bulgaria', 'Mónaco', 'Estonia', 'Países Bajos', 'Portugal', 'Austria', 'Suecia', 'Dinamarca']);
const SALARY_FACTOR: Record<string, number> = { Turquía: 1.15, Grecia: 1.05, Israel: 1, 'Emiratos Árabes': 1.2, Italia: 0.9, Francia: 0.85, Alemania: 0.85, Serbia: 0.85, Lituania: 0.75 };

export const abroadRoster = (w: World, clubId: string): PlayerRecord[] =>
  Object.values(w.players).filter(p => p.abroad?.clubId === clubId);

/** Todos los jugadores de clubes extranjeros, agrupados por club (una sola pasada) */
export function abroadByClub(w: World): Map<string, PlayerRecord[]> {
  const m = new Map<string, PlayerRecord[]>();
  for (const p of Object.values(w.players)) if (p.abroad) m.set(p.abroad.clubId, [...(m.get(p.abroad.clubId) ?? []), p]);
  return m;
}

const levelOf = (w: World, id: string) => w.foreign?.clubs[id]?.level ?? FOREIGN_CLUBS.find(c => c.id === id)?.level ?? 55;

/** Completa las plantillas de todos los clubes extranjeros hasta 13 jugadores, equilibradas por puestos */
export function ensureAbroad(w: World): void {
  w.foreign ??= { clubs: {}, rosters: {} };
  const rng = makeRng(w);
  const byClub = abroadByClub(w);
  const target: Record<number, number> = { 1: 3, 2: 3, 3: 3, 4: 2, 5: 2 };
  for (const def of FOREIGN_CLUBS) {
    w.foreign.clubs[def.id] ??= { ...def };
    const level = levelOf(w, def.id);
    const cur = byClub.get(def.id) ?? [];
    const fc = w.foreign.clubs[def.id];
    if (!fc.seeded) {
      fc.seeded = true;
      if (w.database?.real && cur.length === 0) {
        for (const r of realAbroadRosters().get(def.id) ?? []) cur.push(addReal(w, rng, r, def.country));
      }
    }
    let i = cur.length;
    for (const pos of [1, 2, 3, 4, 5] as Position[]) {
      for (let k = cur.filter(p => p.position === pos).length; k < target[pos] && i < ABROAD_ROSTER + 2; k++, i++) {
        // Los primeros de cada plantilla son mejores (titulares), el resto rotación y jóvenes
        const tier = i < 5 ? 5 : i < 10 ? -1 : -7;
        const young = i >= 10 && rng.chance(0.6);
        const p = createPlayerRecord(w, rng, pos, level + tier + rng.normal(0, 3), null, young ? [19, 22] : [21, 33]);
        const local = rng.chance(0.55);
        p.country = local ? def.country : rng.chance(0.75) ? 'Estados Unidos' : rng.pick(['Serbia', 'Francia', 'Lituania', 'Grecia', 'Croacia', 'Canadá', 'Australia']);
        p.nationality = p.country === 'España' ? 'ESP' : EU.has(p.country) ? 'UE' : 'EXT';
        // Algunos extranjeros tienen pasaporte comunitario
        if (p.nationality === 'EXT' && rng.chance(0.15)) p.passport = true;
        p.homegrown = false;
        setAbroad(p, { clubId: def.id });
        p.contract = { salary: roundMoney(marketSalary(p) * (SALARY_FACTOR[def.country] ?? 0.8)), years: rng.int(1, 3) };
        w.players[p.id] = p; rosterChanged();
        // Ya los conocemos un poco por la tele y los informes generales
        const k0 = Math.round(rng.range(8, 30));
        (w.knowledge ??= {})[p.id] ??= k0;
      }
    }
  }
}

/** Crea el registro de un jugador real de un club extranjero */
function addReal(w: World, rng: ReturnType<typeof makeRng>, r: RealAbroadPlayer, clubCountry: string): PlayerRecord {
  const p: PlayerRecord = {
    id: nextId(w, 'p'), name: r.name, position: r.position, heightCm: r.heightCm, age: r.age, attrs: { ...r.attrs }, tend: { ...r.tend },
    potential: r.potential, nationality: r.nationality, homegrown: false, country: r.country, dorsal: r.dorsal,
    teamId: null, contract: null, morale: 70, condition: 100, fatigue: 0, form: 0, rapport: 60, recentPir: [],
    stats: emptyStats(), history: r.past.map(h => ({ ...h })), abroad: { clubId: r.clubId },
  };
  if (p.nationality === 'EXT' && rng.chance(0.15)) p.passport = true;
  p.contract = { salary: roundMoney(marketSalary(p) * (SALARY_FACTOR[clubCountry] ?? 0.8)), years: rng.int(1, 3) };
  w.players[p.id] = p; rosterChanged();
  const k0 = Math.round(rng.range(10, 32));
  (w.knowledge ??= {})[p.id] ??= k0;
  return p;
}

/** Equipo de un club extranjero para el motor: sus jugadores disponibles, cada uno en su puesto */
export function abroadTeam(w: World, id: string, name: string, short: string, tactic: Team['tactic']): Team | null {
  const all = abroadRoster(w, id).filter(p => !(p.injury && p.injury.daysLeft > 0));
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
    if (rng.chance(0.72) && p.age <= 33) {
      p.contract = { salary: roundMoney(marketSalary(p) * 0.9), years: rng.int(1, 3) };
    } else {
      // Queda libre: pasa a la bolsa de agentes libres
      setAbroad(p, undefined);
      setTeam(p, null);
      p.contract = null;
    }
  }
  ensureAbroad(w);
}
