// Reparto de talento del mundo. Cada verano se retiran jugadores y llegan otros; si nadie lo vigila, con los años sobran
// estrellas (cada gran club de fuera se inventa la suya) y falta clase media, que es la que da nivel a la liga. Aquí se compara
// el mundo con el del primer día y los que llegan nuevos (de la NCAA y de otras ligas, de 22 a 26 años) tapan los huecos.
import { overall } from '../engine/engine.js';
import { LEVEL_TO_OVERALL } from '../engine/generator.js';
import type { Position } from '../engine/types.js';
import type { PlayerRecord, World } from './model.js';
import { rosterChanged } from './rosters.js';
import { addNews, createPlayerRecord, makeRng } from './world.js';

/** Escalones de media (escala interna) que se cuentan */
const STEPS = [45, 50, 55, 60, 65, 70, 75, 80, 85];
/** Mundo de partida con los datos reales de 2026-27 (para las partidas que no lo tienen apuntado) */
const REAL = [164, 165, 150, 285, 347, 355, 223, 86, 14];
/** Parte de lo que falta en cada escalón que llega cada verano */
const SHARE = 0.55;

/** Cuántos jugadores hay en cada escalón (sin contar las canteras) */
export function census(w: World): number[] {
  const out = STEPS.map(() => 0);
  for (const p of Object.values(w.players)) {
    if (p.youth) continue;
    const o = overall(p);
    for (let i = STEPS.length - 1; i >= 0; i--) if (o >= STEPS[i]) { out[i]++; break; }
  }
  return out;
}

const target = (w: World): number[] => (w.talent ??= w.database?.real ? [...REAL] : census(w));

/** Han entrado de golpe más jugadores en el mundo (clubes nuevos): desde ahora también cuentan en el reparto que se mantiene */
export function widen(w: World, before: number[]): void {
  const now = census(w);
  w.talent = target(w).map((t, i) => t + Math.max(0, now[i] - before[i]));
}

/** Tope de nivel para un jugador nuevo: si ya sobran figuras, no aparece otra de la nada */
export function newcomerCap(w: World, now = census(w)): number {
  const t = target(w);
  const top = STEPS.length - 1, sum = (l: number[]) => l[top] + l[top - 1];
  if (now[top] >= Math.max(t[top], 6)) return sum(now) >= sum(t) * 1.08 ? 79 : 84;
  return 87;
}

/** Verano: llegan al mercado jugadores nuevos en los niveles donde faltan. Devuelve los creados */
export function newcomers(w: World): PlayerRecord[] {
  const rng = makeRng(w), t = target(w), now = census(w), made: PlayerRecord[] = [];
  // De los mejores (85 o más) no llega ninguno: esos se hacen aquí
  for (let i = 0; i < STEPS.length - 1; i++) {
    const missing = t[i] - now[i];
    for (let k = 0; k < Math.round(missing * SHARE); k++) {
      const p = createPlayerRecord(w, rng, rng.int(1, 5) as Position, rng.range(STEPS[i], STEPS[i] + 4.5) - LEVEL_TO_OVERALL, null, STEPS[i] < 60 ? [20, 26] : [22, 26]);
      w.players[p.id] = p; rosterChanged();
      (w.knowledge ??= {})[p.id] = Math.round(rng.range(5, 22));
      made.push(p);
    }
  }
  if (made.length && w.userClubId) {
    const top = [...made].sort((a, b) => overall(b) - overall(a)).slice(0, 5);
    addNews(w, 'transfer', 'Caras nuevas en el mercado',
      `Llegan de la universidad y de otras ligas ${made.length} jugadores sin equipo. Los que más suenan: ${top.map(p => `${p.name} (${p.age} años)`).join(', ')}. Apenas hay informes de ellos: un ojeador puede decirte si merecen la pena.`,
      { from: 'Dirección deportiva', links: [{ label: 'Agentes libres', to: 'mercado?tab=free' }, ...top.slice(0, 3).map(p => ({ label: p.name, to: `jugador/${p.id}` }))] });
  }
  return made;
}
