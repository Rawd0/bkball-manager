// Generador procedural de jugadores y equipos ficticios.
import { NAMES } from './names.js';
import { Rng } from './rng.js';
import { shapedAttributes } from './shape.js';
import type { Player, Position, Tactic, Team } from './types.js';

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

let counter = 0;
const usedNames = new Set<string>();

/** Nombre que no lleve nadie: ni otro inventado ni, con `taken`, ningún jugador de la partida */
function uniqueName(rng: Rng, taken?: (name: string) => boolean, first = FIRST, last = LAST): string {
  // Siempre consume lo mismo del generador aleatorio (dos elecciones), aunque el nombre ya exista:
  // así una partida sale igual aunque el servidor ya haya creado otras antes
  const f = Math.floor(rng.next() * first.length), l = Math.floor(rng.next() * last.length);
  for (let i = 0; i < first.length * last.length; i++) {
    const name = `${first[(f + i) % first.length]} ${last[(l + Math.floor(i / first.length) * 7 + i) % last.length]}`;
    if (!usedNames.has(name) && !taken?.(name)) { usedNames.add(name); return name; }
  }
  return `${first[f]} ${last[l]} ${usedNames.size}`;
}

// Los que más se repiten entre los nacidos en España en los últimos años, para los juveniles
const KIDS = ('Hugo Daniel Pablo Alejandro Álvaro Adrián David Martín Mario Diego Javier Lucas Nicolás Manuel Marcos Leo Iker Sergio Izan Jorge Carlos Miguel Antonio Gonzalo Juan '
  + 'Ángel Rubén Samuel Víctor Eric Marc Aitor Joel Ignacio Rodrigo Raúl Guillermo Jaime Pau Jan Arnau Biel Pol Nil Unai Ander Markel Julen Oier Xabier Brais Iago Xoel Bruno Mateo Gabriel '
  + 'Saúl Héctor Óscar Francisco Rafael Andrés Enrique Alonso Yago Santiago Tomás Jesús Cristian Darío Isaac Aarón Asier Teo Jordi Oriol Roger Bernat Guillem Ferran Ibai Eneko Beñat').split(' ');
export const SURNAMES = ('García Martínez López Sánchez Pérez Gómez Martín Jiménez Ruiz Hernández Díaz Moreno Álvarez Muñoz Romero Alonso Gutiérrez Navarro Torres Domínguez Vázquez Ramos Gil Ramírez '
  + 'Serrano Blanco Molina Suárez Morales Ortega Delgado Castro Ortiz Rubio Marín Sanz Iglesias Núñez Medina Garrido Cortés Castillo Santos Lozano Guerrero Cano Prieto Méndez Cruz Calvo Gallego '
  + 'Vidal León Herrera Márquez Peña Cabrera Flores Campos Vega Fuentes Carrasco Reyes Caballero Nieto Aguilar Pascual Herrero Santana Lorenzo Hidalgo Montero Ibáñez Giménez Ferrer Durán '
  + 'Benítez Arias Mora Vargas Carmona Crespo Román Pastor Soto Sáez Velasco Soler Moya Esteban Parra Bravo Gallardo Rojas Pardo Merino Franco Espinosa Lara Izquierdo Rivas Casado Arroyo '
  + 'Redondo Camacho Otero Luque Galán Montes Ríos Segura Sierra Carrillo Soriano Bernal Vila Robles Valero Palacios Guerra Varela Miranda Roldán Bueno Villar Escudero Casas Aparicio '
  + 'Menéndez Estévez Beltrán Plaza Quintana Roca Acosta Aguirre Bermúdez Etxeberria Aranburu Zabala Urrutia Garmendia Elorza Puig Serra Roig Riera Pujol Bosch Ribas Font Vives Seoane Lago').split(' ');
/** Nombre de un juvenil español (o del país indicado) que no lleve nadie en la partida */
export const youthName = (rng: Rng, taken?: (name: string) => boolean, country = 'España'): string =>
  (country === 'España' ? uniqueName(rng, taken, KIDS, SURNAMES) : localName(rng, country, taken));
/** Nombre propio de un país (si no hay lista, de la general) que no lleve nadie en la partida */
export const localName = (rng: Rng, country: string, taken?: (name: string) => boolean): string => uniqueName(rng, taken, NAMES[country]?.first, NAMES[country]?.last);

/** Vacía el registro de nombres usados (para empezar una base de datos nueva) */
export function resetNames(): void { usedNames.clear(); counter = 0; }

/** Valoración global media de un jugador de nivel `level` (60 → 68): el nivel de un club es algo menor que la media de los suyos */
export const LEVEL_TO_OVERALL = 8;

/** Jugador inventado de un puesto y un nivel: perfil coherente con su puesto y un estilo de juego propio */
export function generatePlayer(rng: Rng, position: Position, level: number, taken?: (name: string) => boolean): Player {
  const [hMin, hMax] = HEIGHT[position];
  counter++;
  const name = uniqueName(rng, taken);
  const heightCm = rng.int(hMin, hMax);
  const age = rng.int(19, 35);
  const target = Math.max(20, Math.min(96, level + LEVEL_TO_OVERALL + rng.normal(0, 2)));
  return { id: `p${counter}`, name, position, heightCm, age, attrs: shapedAttributes(rng, position, target, age, heightCm) };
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
