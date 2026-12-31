// Planificador a tres temporadas: filas por jugador, resumen de cada temporada y comparación entre los dos planes.
import { clubInfo } from '../game/competitions.js';
import { defOf } from '../game/leagues.js';
import type { World } from '../game/model.js';
import { maxNonEu, rosterMax } from '../game/moves.js';
import { cells, feeGuess, MAX_TARGETS, type Plan, planPlayers, plannerOf, planSums, risks, salaryGuess, YEARS } from '../game/planner.js';
import { countryOfGame } from '../game/countries.js';
import { portraitUrl } from '../game/portraits.js';
import { fmtMoney, licenseOf } from '../game/world.js';
import { knownAttrs, POS, potentialText } from './views.js';

const to20 = (v: number) => Math.round(v / 5 * 10) / 10;

export function plannerView(w: World) {
  const pl = plannerOf(w), id = w.userClubId!, c = w.clubs[id], def = defOf(c), plan = pl.plans[pl.active], quota = countryOfGame(w).quota;
  const label = (x: string, s: ReturnType<typeof planSums>[number]) => x === 'sueldos' ? `Se pasa del límite en ${fmtMoney(s.wages - c.salaryBudget)}` : x === 'cupo' ? `Faltan ${quota}: ${s.locals} de ${def.minHomegrown}`
    : x === 'extra' ? `Sobran extracomunitarios: ${s.ext} y caben ${maxNonEu(w, id)}` : x === 'pocos' ? `Solo ${s.players} jugadores: lo normal son 12 o más` : x === 'muchos' ? `Sobran jugadores: ${s.players} y caben ${rosterMax(w, id)}` : x;
  const sums = (p: Plan) => planSums(w, p).map(s => ({ ...s, level: to20(s.level), best: s.best.map(to20), age: Math.round(s.age * 10) / 10, warnings: s.warnings.map(x => label(x, s)) }));
  const rows = planPlayers(w, plan).map(p => {
    const own = p.teamId === id || p.loan?.from === id, known = knownAttrs(w, p), a = plan.moves[p.id] ?? null;
    const source = p.teamId === id ? (p.youth ? 'filial' : p.loan ? 'prestado' : 'plantilla') : p.loan?.from === id ? 'cedido' : (w.futures ?? []).some(f => f.playerId === p.id && f.clubId === id) ? 'acordado' : 'objetivo';
    const cs = cells(w, p, plan);
    return {
      id: p.id, name: p.name, portrait: portraitUrl(w, p), position: p.position, pos: POS[p.position], age: p.age, license: licenseOf(p), source,
      where: p.teamId && p.teamId !== id ? clubInfo(w, p.teamId).name : p.abroad ? clubInfo(w, p.abroad.clubId).name : null,
      rating: known.rating, potential: own ? potentialText(w, p) : null,
      action: a, years: p.contract?.until ? 1 : p.contract?.years ?? 0, option: p.contract?.option && p.contract.option !== 'none' ? p.contract.option : null,
      ask: salaryGuess(w, p), fee: source === 'objetivo' ? feeGuess(w, p) : 0,
      cells: cs.map(x => ({ ...x, level: own || known.k >= 60 ? Math.round(x.level / 5) : null })),
      risks: risks(w, p),
    };
  }).sort((a, b) => a.position - b.position || (a.source === 'objetivo' ? 1 : 0) - (b.source === 'objetivo' ? 1 : 0) || b.cells[0].salary - a.cells[0].salary);
  return {
    active: pl.active, plans: pl.plans.map(p => ({ name: p.name, moves: Object.keys(p.moves).length, targets: Object.values(p.moves).filter(m => m.do === 'fichar').length, seasons: sums(p) })),
    limit: c.salaryBudget, years: YEARS, rows, maxTargets: MAX_TARGETS, minLocals: def.minHomegrown,
    /** Los que sigues y aún no están en el plan, para añadirlos */
    shortlist: (w.shortlist ?? []).map(x => w.players[x]).filter(p => p && p.teamId !== id && p.loan?.from !== id && !plan.moves[p.id] && !(w.futures ?? []).some(f => f.playerId === p.id)).map(p => ({ id: p.id, name: p.name, pos: POS[p.position], age: p.age, ask: salaryGuess(w, p) })),
  };
}
