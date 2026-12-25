// Dorsales para enseñar en la pista: el de la base de datos y, si falta o se repite en el equipo, el primero libre.
import { abroadRoster } from './abroad.js';
import type { PlayerRecord, World } from './model.js';
import { available } from './world.js';

/** Dorsal de cada uno de la lista. Si dos llevan el mismo, se lo queda el que llegó antes */
export function dorsalsOf(list: PlayerRecord[]): Map<string, number> {
  const out = new Map<string, number>(), used = new Set<number>(), order = [...list].sort((a, b) => (a.joined ?? '').localeCompare(b.joined ?? '') || a.id.localeCompare(b.id));
  for (const p of order) if (p.dorsal != null && !used.has(p.dorsal)) { out.set(p.id, p.dorsal); used.add(p.dorsal); }
  let free = 4;
  for (const p of order) if (!out.has(p.id)) { while (used.has(free)) free++; out.set(p.id, free); used.add(free); }
  return out;
}
export const clubDorsals = (w: World, clubId: string): Map<string, number> => dorsalsOf(w.clubs[clubId] ? available(w, clubId) : abroadRoster(w, clubId));
