// De dónde son los jugadores inventados: país, nacionalidad, cupo y un nombre propio de allí. En una partida en España solo se usa para
// los clubes de fuera; en las demás, para todos (canteranos, agentes libres y los que llegan nuevos cada verano).
import { nationality } from '../data/realDatabase.js';
import { hash01 } from './personality.js';
import { localName, SURNAMES } from '../engine/generator.js';
import { IMPORTS_EU, IMPORTS_EXT, NAMES } from '../engine/names.js';
import type { Rng } from '../engine/rng.js';
import { countryOfGame, inSpain, isLocal } from './countries.js';
import type { PlayerRecord, World } from './model.js';
import { nameTaken } from './world.js';

/** País de un jugador que llega de fuera: casi tres de cada cuatro, de los que no son de la Unión Europea */
export function importCountry(rng: Rng, home?: string): string {
  const list = (rng.chance(0.72) ? IMPORTS_EXT : IMPORTS_EU).filter(x => x[0] !== home);
  let r = rng.next() * list.reduce((s, x) => s + x[1], 0);
  for (const [c, n] of list) { r -= n; if (r <= 0) return c; }
  return list[0][0];
}

/** Pone a un jugador inventado de un país: su nacionalidad, si ocupa plaza de nacional y un nombre de allí */
export function setOrigin(w: World, rng: Rng, p: PlayerRecord, country: string): void {
  p.country = country;
  p.nationality = nationality(country);
  p.homegrown = isLocal(w, p);
  delete p.passport;
  // Algunos extranjeros tienen pasaporte comunitario
  if (p.nationality === 'EXT' && !p.homegrown && rng.chance(0.15)) p.passport = true;
  if (NAMES[country]) p.name = localName(rng, country, n => nameTaken(w, n));
}

/** Fuera de España, cada jugador inventado del mercado es del país (cerca de la mitad) o de fuera */
export function marketOrigin(w: World, rng: Rng, p: PlayerRecord): void {
  if (inSpain(w)) return;
  const home = countryOfGame(w).name;
  setOrigin(w, rng, p, rng.chance(0.48) ? home : importCountry(rng, home));
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Países de cada apellido de las listas de nombres inventados */
const SURNAME_COUNTRIES = new Map<string, string[]>();
for (const [country, n] of Object.entries(NAMES)) for (const last of n.last) SURNAME_COUNTRIES.set(plain(last), [...(SURNAME_COUNTRIES.get(plain(last)) ?? []), country]);
const SPANISH = new Set(SURNAMES.map(plain));
const LATIN: [string, number][] = [['Argentina', 30], ['República Dominicana', 25], ['Venezuela', 15], ['Puerto Rico', 10], ['Uruguay', 8], ['México', 7], ['Cuba', 5]];
const NEAR: [string, number][] = [['Francia', 40], ['Portugal', 30], ['Italia', 30]];
const AFRICAN: Record<string, string> = { diallo: 'Senegal', ndiaye: 'Senegal' };

/**
 * En una partida en España, los inventados nacen solo con su cupo. Aquí se les da un país que cuadre con él y, si se puede, con el apellido que
 * les ha tocado. No gasta azar de la partida: el mismo jugador sale siempre del mismo sitio.
 */
export function fillCountries(w: World): void {
  for (const p of Object.values(w.players)) {
    if (p.country) continue;
    if (p.nationality === 'ESP') { p.country = 'España'; continue; }
    const last = plain(p.name.split(' ').slice(1).join(' ')), fits = (c: string) => nationality(c) === p.nationality;
    const byName = [...(SURNAME_COUNTRIES.get(last) ?? []), ...(AFRICAN[last] ? [AFRICAN[last]] : [])].filter(fits);
    const list: [string, number][] = byName.length ? byName.map(c => [c, 1]) : SPANISH.has(last) ? (p.nationality === 'EXT' ? LATIN : NEAR) : (p.nationality === 'EXT' ? IMPORTS_EXT : IMPORTS_EU).filter(x => fits(x[0]));
    let r = hash01(`${p.id}|pais`) * list.reduce((s, x) => s + x[1], 0);
    p.country = list.find(x => (r -= x[1]) <= 0)?.[0] ?? list[0][0];
  }
}
