// Actualiza partidas guardadas con versiones anteriores al formato actual.
import type { World } from './model.js';
import { SCHEMA, capNonEu } from './world.js';
import { initialKnowledge, initialScouts } from './scouting.js';
import { overall } from '../engine/engine.js';

export function migrate(w: World): World {
  if ((w.schema ?? 1) < 2) {
    for (const p of Object.values(w.players)) {
      p.condition ??= 100;
      p.form ??= 0;
      p.rapport ??= 60;
      p.recentPir ??= [];
    }
    for (const c of Object.values(w.clubs)) {
      c.familiarity ??= 60;
      c.pairMinutes ??= {};
    }
    w.press ??= [];
    w.database ??= { id: 'ficticia', name: 'Liga ficticia', real: false };
  }
  if ((w.schema ?? 1) < 3) {
    // 0.3: competiciones, cansancio acumulado y cupos. La temporada en curso sigue sin Europa (empieza la siguiente).
    for (const p of Object.values(w.players)) p.fatigue ??= 0;
    for (const f of w.fixtures) f.comp ??= 'liga';
    w.comps ??= [];
    w.foreign ??= { clubs: {}, rosters: {} };
    w.euroleagueLicenses ??= [];
    w.titles ??= [];
    for (const id of Object.keys(w.clubs)) capNonEu(w, id);
  }
  if ((w.schema ?? 1) < 4) {
    // 0.5: evolución mensual y ojeo
    if (!w.knowledge) initialKnowledge(w);
    if (!w.scouts) initialScouts(w);
    for (const p of Object.values(w.players)) p.ovrSeasonStart ??= overall(p);
  }
  w.schema = SCHEMA;
  return w;
}
