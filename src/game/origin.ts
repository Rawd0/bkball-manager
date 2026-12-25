// De dónde son los jugadores inventados: país, nacionalidad, cupo y un nombre propio de allí. En una partida en España solo se usa para
// los clubes de fuera; en las demás, para todos (canteranos, agentes libres y los que llegan nuevos cada verano).
import { nationality } from '../data/realDatabase.js';
import { localName } from '../engine/generator.js';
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
