// Actualiza partidas guardadas con versiones anteriores al formato actual.
import type { World } from './model.js';
import { SCHEMA } from './world.js';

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
  w.schema = SCHEMA;
  return w;
}
