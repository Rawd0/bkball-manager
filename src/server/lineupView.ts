// Listas de quinteto y convocatoria: las que hay, cuándo entra cada una y cuál juega el próximo partido.
import { clubInfo } from '../game/competitions.js';
import { activeLineup, hasQuotas, lineupFor, lineupsOf, spareLineup, MAX_LINEUPS, modestRivals, onlyEurope, playsEurope, resolveLineup, type LineupUse } from '../game/lineups.js';
import type { Fixture, World } from '../game/model.js';
import { compOf } from '../game/season.js';
import { fixtureView } from './views.js';

const USES: { key: LineupUse; label: string }[] = [
  { key: 'liga', label: 'Liga' },
  { key: 'modestos', label: 'Liga, contra rivales modestos' },
  { key: 'copa', label: 'Copas nacionales' },
  { key: 'europa', label: 'Europa' },
];

/** Próximo partido del club del usuario */
const nextMatch = (w: World): Fixture | undefined => w.fixtures
  .filter(f => !f.result && (f.homeId === w.userClubId || f.awayId === w.userClubId))
  .sort((a, b) => a.date.localeCompare(b.date))[0];

/** Con la previa abierta, la lista que se elige es la de ese partido; con `next`, la del próximo aunque aún falten días */
export function pickPending(w: World, id: string, next = false): void {
  const f = nextMatch(w), club = w.clubs[w.userClubId!];
  if (!f) return;
  if (next || w.prematch?.fixtureId === f.id) club.lineupPick = { fixture: f.id, list: id };
}

export function lineupsView(w: World) {
  const c = w.clubs[w.userClubId!];
  const list = lineupsOf(c), active = activeLineup(c), f = nextMatch(w);
  const plays = f && lineupFor(w, c, f);
  const europe = playsEurope(w, c) || !!c.lineupUse?.europa;
  const rival = f && clubInfo(w, f.homeId === c.id ? f.awayId : f.homeId);
  const name = (id: string) => w.players[id]?.name ?? 'Un jugador';
  return {
    max: MAX_LINEUPS, active: active.id,
    /** ¿La que se ve tiene que cumplir los cupos? (no, si solo es para Europa o si va a jugar ahora un partido europeo) */
    quotas: !(onlyEurope(c, active.id) || (!!f && !hasQuotas(compOf(f)) && plays?.list.id === active.id && w.prematch?.fixtureId === f.id)),
    lists: list.map(l => ({ id: l.id, name: l.name, uses: USES.filter(u => c.lineupUse?.[u.key] === l.id).map(u => u.key), auto: !l.squad })),
    /** Titulares de la elegida que ya no están y quién ocupa su puesto */
    gone: resolveLineup(w, c, active).gone.map(g => ({ name: name(g.id), by: g.by ? name(g.by) : null })),
    uses: USES.filter(u => u.key !== 'europa' || europe).map(u => ({ ...u, list: c.lineupUse?.[u.key] ?? null })),
    /** La que juega lo que no tiene lista asignada */
    spare: spareLineup(c).id,
    modest: modestRivals(w, c).map(x => x.name),
    next: f && plays && rival ? {
      list: plays.list.id, why: plays.why, use: plays.use, rival: rival.name, date: f.date, comp: fixtureView(w, f).compName,
      /** Es el partido de la previa abierta */
      now: w.prematch?.fixtureId === f.id,
    } : null,
  };
}
