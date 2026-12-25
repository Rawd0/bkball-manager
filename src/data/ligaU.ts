// Liga U 2026-27 (sub-22): los filiales de los clubes de la Liga Endesa y sus jugadores reales (uso privado). Fuentes en
// ligau-2026-27/SOURCES.md. Solo se conocen los puntos, los minutos y la valoración de los más destacados: el nivel de cada jugador
// sale de eso, de su edad y de los resultados de su equipo; la forma de jugar, de su puesto y su altura.
import { readFileSync } from 'node:fs';
import { autoTendencies } from '../engine/playbook.js';
import { Rng } from '../engine/rng.js';
import { shapedAttributes } from '../engine/shape.js';
import type { Position } from '../engine/types.js';
import { COTONOU } from './febReal.js';
import { nationality } from './realDatabase.js';
import type { DbPlayer } from './schema.js';

const DIR = new URL('./ligau-2026-27/', import.meta.url);

function csv(name: string): Record<string, string>[] {
  const lines = readFileSync(new URL(name, DIR), 'utf8').trim().split(/\r?\n/);
  const head = lines[0].split(';');
  return lines.slice(1).filter(l => l.trim()).map(l => {
    const cells = l.split(';');
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? '').trim()]));
  });
}

/** Equipo de la Liga U: el club al que pertenece, cómo se llama y en qué grupo empieza */
export interface FilialTeam { club: string; name: string; group: 'A' | 'B'; strength: number }
let teams: FilialTeam[] | null = null;
export const ligaUTeams = (): FilialTeam[] => (teams ??= csv('teams.csv').map(r => ({ club: r.club, name: r.name, group: r.group as 'A' | 'B', strength: Number(r.strength) })));

const POSITION: Record<string, Position> = { Base: 1, Escolta: 2, Alero: 3, 'Ala-pívot': 4, Pívot: 5 };
const HEIGHT: Record<Position, number> = { 1: 185, 2: 191, 3: 197, 4: 202, 5: 206 };
/** Lo que se espera de cada edad (los de 16 aún no son lo que serán) y lo que les queda por crecer */
const AGE_LEVEL: Record<number, number> = { 16: -3, 17: -1, 18: 1, 19: 2, 20: 3, 21: 3.5 };
const AGE_ROOM: Record<number, [number, number]> = { 16: [19, 8], 17: [17, 8], 18: [13, 7], 19: [10, 6], 20: [7, 5], 21: [5, 4] };

/** Número estable a partir de un texto: el mismo jugador sale siempre igual */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Edad que cumple en la temporada (la que cuenta para la categoría) */
export const ageInSeason = (birth: string, season = 2026) => season - Number(birth.slice(0, 4));

/** Rasgos con los que puede salir un menor de edad: los que no le dejan mal */
const KIND_TRAITS = ['profesional', 'integrador', 'competitivo', 'leal', 'lider', 'clutch'];

let cached: DbPlayer[] | null = null;
/**
 * Jugadores de los filiales que no están ya en el primer equipo, a partir de 16 años. Los del primer equipo que también juegan la Liga U
 * (columna `first`) vienen con la plantilla de su club.
 */
export function ligaUPlayers(): DbPlayer[] {
  if (cached) return structuredClone(cached);
  const offset = new Map(csv('teams.csv').map(r => [r.club, Number(r.offset)]));
  cached = csv('rosters.csv').flatMap((r, i) => {
    if (r.first) return [];
    const age = ageInSeason(r.birth), u = hash(r.name), v = hash(`${r.name}|techo`);
    const position = POSITION[r.position] ?? 3, heightCm = Number(r.height) || Math.round(HEIGHT[position] + (hash(`${r.name}|altura`) - 0.5) * 6);
    // Nivel: puntos y valoración por partido de los que se conocen; del resto, que juegan menos, un nivel de rotación
    const gp = Number(r.gp), ppg = gp ? Number(r.pts) / gp : 0, val = Number(r.val) ? Number(r.val) / gp : ppg * 0.9;
    const base = gp ? 43 + 0.55 * (ppg - 8) + 0.55 * (val - 7.5) : 38.5 + (AGE_LEVEL[age] ?? 3.5) + (u - 0.5) * 7;
    const level = clamp(base + (offset.get(r.club) ?? 0), 30, 62);
    const [mean, spread] = AGE_ROOM[age] ?? [4, 3];
    // Quien ya destaca entre mayores siendo muy joven tiene más por delante
    const gifted = Math.max(0, level - 46) * (21 - Math.min(21, age)) * 0.28;
    const potential = clamp(Math.round(level + mean + (v - 0.5) * 2 * spread + gifted), Math.round(level) + 3, 90);
    const attrs = shapedAttributes(new Rng(Math.floor(u * 2 ** 31)), position, level, age, heightCm);
    const nat = nationality(r.country);
    return [{
      id: `lu${i + 1}`, clubId: r.club, youth: true, name: r.name, position, heightCm, age, nationality: nat, country: r.country, homegrown: r.formed === '1',
      ...(nat === 'EXT' && COTONOU.has(r.country) ? { passport: true } : {}), attrs, tend: autoTendencies({ id: r.name, name: r.name, position, heightCm, age, attrs }), potential,
      ...(age < 18 ? { traits: [KIND_TRAITS[Math.floor(hash(`${r.name}|carácter`) * KIND_TRAITS.length)]] } : {}),
    } satisfies DbPlayer];
  });
  return structuredClone(cached);
}

/** Los del primer equipo de cada club que también juegan con el filial (nombre con el que están en la plantilla) */
export const ligaUFirstTeam = (): { club: string; name: string }[] => csv('rosters.csv').filter(r => r.first).map(r => ({ club: r.club, name: r.first }));
