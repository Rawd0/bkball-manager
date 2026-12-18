// Generador procedural de jugadores y equipos ficticios.
import { Rng } from './rng.js';
import type { Attributes, Player, Position, Tactic, Team } from './types.js';

type AttrKey = keyof Attributes;

// Desviación de cada atributo respecto al nivel medio del jugador, por posición.
const PROFILE: Record<Position, Partial<Record<AttrKey, number>>> = {
  1: { three: 4, midRange: 4, finishing: -2, post: -25, passing: 15, ballHandling: 16, vision: 14,
       perimeterDef: 4, interiorDef: -20, steal: 8, block: -25, offReb: -25, defReb: -18,
       speed: 12, jumping: -2, strength: -14, iq: 4 },
  2: { three: 10, midRange: 8, finishing: 0, post: -18, passing: 2, ballHandling: 6, vision: 2,
       perimeterDef: 4, interiorDef: -15, steal: 5, block: -20, offReb: -18, defReb: -14,
       speed: 8, jumping: 2, strength: -10 },
  3: { three: 5, midRange: 5, finishing: 3, post: -6, passing: -2, ballHandling: 0, vision: -2,
       perimeterDef: 5, interiorDef: -5, steal: 3, block: -8, offReb: -8, defReb: -4,
       speed: 4, jumping: 4, strength: -2 },
  4: { three: -4, midRange: 0, finishing: 6, post: 6, passing: -8, ballHandling: -12, vision: -8,
       perimeterDef: -4, interiorDef: 8, steal: -6, block: 6, offReb: 8, defReb: 10,
       speed: -4, jumping: 4, strength: 10 },
  5: { three: -18, midRange: -10, finishing: 10, post: 12, passing: -12, ballHandling: -22, vision: -12,
       perimeterDef: -14, interiorDef: 14, steal: -10, block: 14, offReb: 14, defReb: 16,
       speed: -10, jumping: 2, strength: 16, freeThrow: -10 },
};

const HEIGHT: Record<Position, [number, number]> = {
  1: [183, 192], 2: [190, 198], 3: [196, 205], 4: [202, 209], 5: [206, 216],
};

const FIRST = ['Alejandro', 'Pablo', 'Sergio', 'Javier', 'Daniel', 'Marc', 'Álvaro', 'Hugo', 'Iván', 'Rubén',
  'Lucas', 'Nikola', 'Marko', 'Luka', 'Dario', 'Mateo', 'Jonas', 'Darius', 'Mike', 'Jordan', 'Tyler', 'Kevin',
  'Andrés', 'Víctor', 'Diego', 'Adrià', 'Oriol', 'Unai', 'Iker', 'Raúl', 'Theo', 'Yannick', 'Bogdan', 'Filip',
  'Jaime', 'Carlos', 'Santi', 'Nacho', 'Guillem', 'Pau', 'Jordi', 'Aleix', 'Gonzalo', 'Héctor', 'Íñigo', 'Mikel',
  'Ander', 'Bruno', 'Óscar', 'Fernando', 'Miguel', 'Tomás', 'Nil', 'Arnau', 'Xabi', 'Lorenzo', 'Matteo', 'Giorgos',
  'Kostas', 'Vasilije', 'Stefan', 'Aleksa', 'Mantas', 'Rokas', 'Tomas', 'Malik', 'Jalen', 'Isaiah', 'Trey', 'DeShawn',
  'Moussa', 'Amadou', 'Kylian', 'Baptiste', 'Lukas', 'Niklas', 'Emir', 'Cedi', 'Tim', 'Jonah', 'Elias', 'Mario'];
const LAST = ['García', 'Martínez', 'López', 'Sánchez', 'Romero', 'Navarro', 'Torres', 'Domínguez', 'Vidal',
  'Serra', 'Ferrer', 'Molina', 'Ortega', 'Delgado', 'Castro', 'Iglesias', 'Petrović', 'Jovanović', 'Kovač',
  'Dimitriou', 'Papadakis', 'Walker', 'Johnson', 'Brooks', 'Mitchell', 'Durand', 'Lambert', 'Schröder',
  'Valančius', 'Rossi', 'Bianchi', 'Aldana', 'Prieto', 'Casas', 'Ruiz', 'Hernández', 'Jiménez', 'Moreno', 'Gil',
  'Muñoz', 'Álvarez', 'Gómez', 'Pons', 'Mas', 'Roca', 'Puig', 'Font', 'Rey', 'Lozano', 'Cano', 'Marín', 'Soler',
  'Echeverría', 'Arrieta', 'Etxeberria', 'Cabrera', 'Vázquez', 'Fuentes', 'Peña', 'Herrera', 'Nikolić', 'Marković',
  'Stojanović', 'Sabonis', 'Kazlauskas', 'Georgiou', 'Antonopoulos', 'Conti', 'Ferrari', 'Moreau', 'Diallo',
  'Traoré', 'Ndiaye', 'Fischer', 'Wagner', 'Yilmaz', 'Demir', 'Davis', 'Williams', 'Thompson', 'Jackson', 'Harris'];

const clamp = (v: number) => Math.max(1, Math.min(99, Math.round(v)));

let counter = 0;
const usedNames = new Set<string>();

function uniqueName(rng: Rng): string {
  // Siempre consume lo mismo del generador aleatorio (dos elecciones), aunque el nombre ya exista:
  // así una partida sale igual aunque el servidor ya haya creado otras antes
  const f = Math.floor(rng.next() * FIRST.length), l = Math.floor(rng.next() * LAST.length);
  for (let i = 0; i < FIRST.length * LAST.length; i++) {
    const name = `${FIRST[(f + i) % FIRST.length]} ${LAST[(l + Math.floor(i / FIRST.length) * 7 + i) % LAST.length]}`;
    if (!usedNames.has(name)) { usedNames.add(name); return name; }
  }
  return `${FIRST[f]} ${LAST[l]} ${usedNames.size}`;
}

/** Vacía el registro de nombres usados (para empezar una base de datos nueva) */
export function resetNames(): void { usedNames.clear(); counter = 0; }

export function generatePlayer(rng: Rng, position: Position, level: number): Player {
  const profile = PROFILE[position];
  const keys: AttrKey[] = ['three', 'midRange', 'finishing', 'freeThrow', 'post', 'passing', 'ballHandling',
    'vision', 'perimeterDef', 'interiorDef', 'steal', 'block', 'offReb', 'defReb', 'speed', 'jumping',
    'strength', 'stamina', 'iq', 'clutch'];
  const attrs = {} as Attributes;
  for (const k of keys) {
    attrs[k] = clamp(level + (profile[k] ?? 0) + rng.normal(0, 7));
  }
  const [hMin, hMax] = HEIGHT[position];
  counter++;
  return {
    id: `p${counter}`,
    name: uniqueName(rng),
    position,
    heightCm: rng.int(hMin, hMax),
    age: rng.int(19, 35),
    attrs,
  };
}

export function defaultTactic(): Tactic {
  return {
    pace: 0.5,
    shotBias: 0,
    plays: { pickAndRoll: 30, post: 12, isolation: 10, offScreen: 15, cutsMotion: 20, drive: 13 },
    offRebFocus: 0.5,
    defPressure: 0.5,
  };
}

/**
 * Genera un equipo de 12 jugadores. `level` es la media del club (40 = cola de liga, 70 = aspirante europeo).
 * Los titulares son algo mejores que el banquillo.
 */
export function generateTeam(rng: Rng, name: string, short: string, level: number, tactic?: Tactic): Team {
  const positions: Position[] = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 3, 4];
  const players = positions.map((pos, i) => {
    const tierBonus = i < 5 ? 5 : i < 10 ? -1 : -7;
    return generatePlayer(rng, pos, level + tierBonus + rng.normal(0, 3));
  });
  return {
    id: short.toLowerCase(),
    name,
    short,
    players,
    starters: players.slice(0, 5).map(p => p.id),
    tactic: tactic ?? defaultTactic(),
  };
}

/** Liga ficticia de 18 equipos con niveles repartidos, para calibrar. */
export function generateLeague(seed: number): Team[] {
  const rng = new Rng(seed);
  const cities = ['Málaga', 'Sevilla', 'Valencia', 'Bilbao', 'Zaragoza', 'Murcia', 'Granada', 'Gijón', 'Lugo',
    'Burgos', 'Badalona', 'Manresa', 'Girona', 'Vitoria', 'Tenerife', 'Gran Canaria', 'Madrid', 'Barcelona'];
  return cities.map((city, i) => {
    const level = 52 + (i / (cities.length - 1)) * 13 + rng.normal(0, 1.5);
    const short = city.replace(/[^A-Za-zÁÉÍÓÚáéíóúñÑ]/g, '').slice(0, 3).toUpperCase();
    return generateTeam(rng, `Club Baloncesto ${city}`, short + i, level);
  });
}
