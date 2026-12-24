// Revisión de atributos (0.24): las partidas ya empezadas con la base real pueden pasar a los atributos nuevos, que
// salen de las estadísticas de varias temporadas. A cada jugador se le suma la diferencia entre su perfil nuevo y el que
// tenía al empezar, así conserva lo que ha mejorado o empeorado en la partida. El usuario decide desde el buzón.
import { overall } from '../engine/engine.js';
import type { Attributes, Tendencies } from '../engine/types.js';
import { realAbroadPlayers } from '../data/europeReal.js';
import { legacyAcbAttributes, nameKey, realDatabase } from '../data/realDatabase.js';
import type { PlayerRecord, World } from './model.js';
import { addNews, roster } from './world.js';

type AttrKey = keyof Attributes;
interface Change { from: Attributes; to: Attributes; tend: Tendencies }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Perfil antiguo y nuevo de cada jugador de la partida que venga de la base real */
function changes(w: World): Map<string, Change> {
  const out = new Map<string, Change>();
  const old = legacyAcbAttributes();
  const acb = new Map(realDatabase().players.map(p => [p.id, p]));
  const abroad = new Map(realAbroadPlayers().map(p => [`${nameKey(p.name)}|${p.heightCm}`, p]));
  for (const p of Object.values(w.players)) {
    const r = acb.get(p.id);
    if (r && nameKey(r.name) === nameKey(p.name)) { out.set(p.id, { from: old.get(p.id)!, to: r.attrs, tend: r.tend! }); continue; }
    const e = abroad.get(`${nameKey(p.name)}|${p.heightCm}`);
    if (e && !p.youth) out.set(p.id, { from: e.legacy, to: e.attrs, tend: e.tend });
  }
  return out;
}

const moved = (cur: Attributes, c: Change): Attributes =>
  Object.fromEntries((Object.keys(cur) as AttrKey[]).map(k => [k, clamp(cur[k] + c.to[k] - c.from[k], 1, 99)])) as unknown as Attributes;

const media = (list: number[]) => list.sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(10, list.length));

/** Ofrece la revisión en el buzón (una sola vez, solo partidas con la base real) */
export function offerRevision(w: World): void {
  if (!w.database?.real || w.database.id !== 'acb-2026-27' || w.attrRevision || !w.userClubId) return;
  const list = changes(w);
  if (!list.size) return;
  const mine = roster(w, w.userClubId).filter(p => !p.youth);
  const now = media(mine.map(p => overall(p))) / 5;
  const next = media(mine.map(p => { const c = list.get(p.id); return overall(c ? { ...p, attrs: moved(p.attrs, c) } : p); })) / 5;
  const fmt = (v: number) => v.toFixed(1).replace('.', ',');
  w.attrRevision = 'ofrecida';
  addNews(w, 'info', 'Nuevos atributos para los jugadores reales',
    `Los atributos de los ${list.size} jugadores reales de esta partida se han vuelto a calcular con sus estadísticas de las últimas cinco temporadas: un tirador tira, un pívot protege el aro y cada uno juega como en la realidad. `
    + `Si los aplicas, cada jugador conserva lo que ha mejorado o empeorado en tu partida. La media de tus diez mejores pasaría de ${fmt(now)} a ${fmt(next)}.`,
    { from: 'BKBALL Manager', important: true, decision: {
      type: 'revision', payload: {},
      options: [
        { key: 'apply', label: 'Aplicar los atributos nuevos', hint: 'Recomendado: el simulador está ajustado con ellos. No se puede deshacer.' },
        { key: 'keep', label: 'Seguir con los de ahora', hint: 'Los jugadores no cambian.' },
      ],
    } });
}

/** Aplica la revisión y devuelve cuántos jugadores han cambiado */
export function applyRevision(w: World): number {
  const list = changes(w);
  let n = 0;
  for (const [id, c] of list) {
    const p: PlayerRecord = w.players[id];
    const before = overall(p);
    p.attrs = moved(p.attrs, c);
    p.tend = { ...c.tend };
    if (p.attrsSeasonStart) p.attrsSeasonStart = moved(p.attrsSeasonStart, c);
    const after = overall(p);
    if (p.ovrSeasonStart !== undefined) p.ovrSeasonStart = clamp(p.ovrSeasonStart + after - before, 1, 99);
    p.potential = Math.round(clamp(Math.max(after, p.potential + after - before), 1, 95));
    n++;
  }
  w.attrRevision = 'aplicada';
  return n;
}
