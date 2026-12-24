// Puesta al día de los atributos de una partida empezada con una versión anterior a la 0.24 (ver data/upgrade.ts)
import { overall } from '../engine/engine.js';
import { legacyOverall } from '../data/legacyAttributes.js';
import { realChanges, upgraded } from '../data/upgrade.js';
import type { PlayerRecord, World } from './model.js';
import { addNews, roster } from './world.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Pone al día los atributos de todos los jugadores de una partida antigua */
export function reviseWorld(w: World): void {
  const all = Object.values(w.players);
  const list = realChanges(all);
  const best = (score: (p: PlayerRecord) => number) => {
    const top = (w.userClubId ? roster(w, w.userClubId) : []).filter(p => !p.youth).map(score).sort((a, b) => b - a).slice(0, 10);
    return (top.reduce((a, b) => a + b, 0) / Math.max(1, top.length) / 5).toFixed(1).replace('.', ',');
  };
  const before = best(p => legacyOverall(p.position, p.attrs));
  for (const p of all) {
    const c = list.get(p.id);
    const old = legacyOverall(p.position, p.attrs);
    const start = p.attrsSeasonStart;
    p.attrs = upgraded(p.position, p.attrs, c);
    if (c) p.tend = { ...c.tend };
    // Sus temporadas reales anteriores, para la ficha
    if (c && !p.history.some(h => h.season < 2026)) p.history.unshift(...c.past.map(h => ({ ...h })));
    const now = overall(p);
    if (start) { p.attrsSeasonStart = upgraded(p.position, start, c); p.ovrSeasonStart = overall({ ...p, attrs: p.attrsSeasonStart }); }
    else if (p.ovrSeasonStart !== undefined) p.ovrSeasonStart = clamp(p.ovrSeasonStart + now - old, 1, 99);
    p.potential = Math.round(clamp(Math.max(now, p.potential + now - old), 1, 95));
  }
  for (const id of Object.keys(w.foreign?.rosters ?? {})) w.foreign.rosters[id] = [];
  if (!w.userClubId) return;
  const real = list.size > 0;
  addNews(w, 'info', real ? 'Atributos nuevos para los jugadores' : 'Los atributos se ponen al día',
    (real
      ? `Los atributos de ${list.size} jugadores reales salen ahora de sus estadísticas de las últimas cinco temporadas: los tiradores tiran, los pívots protegen el aro y cada uno juega como en la realidad. `
      : 'Los jugadores tienen perfiles más marcados según su puesto y su estilo. ')
    + `Se conserva lo que cada uno ha mejorado o empeorado en tu partida. La media de tus diez mejores era ${before} y ahora es ${best(p => overall(p))}.`,
    { from: 'BKBALL Manager', important: true, links: [{ label: 'Ver la plantilla', to: 'plantilla' }] });
}
