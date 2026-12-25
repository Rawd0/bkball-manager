// Salarios y duración de contratos (cifras brutas anuales, en euros).
//
// Referencias públicas (consultadas en diciembre de 2026):
// - Eurohoops, «The Top 10 EuroLeague salaries of 2026-27»: hacen falta unos 3,2 M$ netos para entrar en el top 10;
//   el mejor pagado de Europa (Micic) cobra unos 5,6 M$ netos.
// - Talkbasket (sep. 2025): la mediana de la Euroliga ronda o supera el millón de dólares neto.
// - Ara (2026): el Real Madrid destina 44,4 M€ brutos a los salarios de jugadores y técnicos en 2026-27.
// - Encuestas a jugadores (josecolorado.com): un extranjero en la ACB suele cobrar entre 200.000 y 500.000 $.
// En España la retención ronda el 45–50 %: un neto se multiplica por algo menos de 2 para pasar a bruto.
//
// La media de los jugadores sale de sus estadísticas, y en los equipos modestos los líderes tienen números
// inflados. Por eso el sueldo inicial no sale solo de la media: cada club tiene una masa salarial acorde a su
// tamaño y se reparte entre su plantilla según el nivel de cada uno.
import { overall } from '../engine/engine.js';
import type { Rng } from '../engine/rng.js';
import type { LeagueId } from './leagues.js';
import { leagueIdOf, LEAGUES } from './leagues.js';
import type { PlayerRecord, World } from './model.js';
import { roster, roundMoney } from './world.js';

/** Lo menos que cobra un profesional; cada liga tiene su mínimo (`minSalary` en leagues.ts) */
export const FLOOR_SALARY = 20_000;
export const MAX_SALARY = 5_500_000;

/** Sueldo de mercado por nivel: ~110.000 € con media 60, ~450.000 € con 72, ~2 M€ con 84 y ~4 M€ con 90 */
export function salaryForLevel(ovr: number): number {
  return Math.min(MAX_SALARY, Math.max(FLOOR_SALARY, 60_000 * Math.exp((ovr - 55) * 0.12)));
}

/**
 * Cuánto se paga en una liga por un jugador de cierto nivel respecto a la Liga Endesa. A las figuras (80 o más) se las rifa media Europa y
 * cobran lo mismo en todas partes; al resto se le paga según lo que mueven los clubes modestos del país.
 */
export const wageScale = (league: LeagueId, ovr: number): number => Math.pow(LEAGUES[league].wages, Math.max(0, Math.min(1, (80 - ovr) / 15)));

/**
 * Masa salarial de jugadores según el prestigio: en la Liga Endesa, unos 38 M€ el Madrid, unos 15 M€ un equipo de BCL y unos 3 M€ los
 * modestos; en la Primera FEB, de 400.000 € a millón y medio (los presupuestos completos van de 1,1 a 3,3 M€ según Solobasket). En las
 * demás ligas los grandes pagan lo mismo que un grande español y los modestos, menos (`payBase`): en Grecia, menos de un millón
 */
export function targetPayroll(prestige: number, league: LeagueId = 'acb'): number {
  const base = LEAGUES[league].payBase;
  if (LEAGUES[league].tier === 2) return roundMoney(base + 1_050_000 * Math.pow(Math.max(0, Math.min(1.25, (prestige - 10) / 32)), 1.3));
  const x = Math.max(0, (prestige - 40) / 55);
  return roundMoney(base + 36_000_000 * Math.pow(x, 2.5));
}

/** Contratos comprobados en prensa (temporadas que quedan contando la 2026-27) */
const REAL_YEARS: Record<string, number> = {
  'Jaime Pradilla': 5,     // Real Madrid: cinco temporadas (Ara, 2026)
  'Nate Reuvers': 2,       // Valencia Basket: hasta 2027-28 (acb.com)
  'Tyler Kalinoski': 1,    // Unicaja: hasta 2027 (Flashscore)
  'Omari Moore': 1,        // Valencia Basket: hasta 2026-27 (Official Press)
};

/** Años de contrato al empezar: los veteranos firman por poco, los jóvenes con proyección por más */
export function initialYears(rng: Rng, p: PlayerRecord): number {
  if (REAL_YEARS[p.name]) return REAL_YEARS[p.name];
  const pick = (w: number[]) => { let r = rng.next() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i + 1; } return w.length; };
  if (p.age >= 33) return pick([0.75, 0.25]);
  if (p.age >= 30) return pick([0.45, 0.45, 0.1]);
  if (p.age >= 25) return pick([0.35, 0.4, 0.25]);
  return pick([0.15, 0.35, 0.3, 0.2]);
}

/** Reparte la masa salarial de un club de la partida entre su plantilla */
export function normalizeClubPayroll(w: World, clubId: string, target = targetPayroll(w.clubs[clubId].prestige, leagueIdOf(w, clubId)), min = LEAGUES[leagueIdOf(w, clubId)].minSalary): void {
  spreadWages(roster(w, clubId), target, leagueIdOf(w, clubId), min);
}

/**
 * Reparte una masa salarial entre los que tienen contrato: proporcional al sueldo de mercado de cada uno,
 * con un mínimo por jugador y sin que nadie se lleve más del 22 % del total.
 */
export function spreadWages(list: PlayerRecord[], target: number, league: LeagueId, min = LEAGUES[league].minSalary): void {
  const ps = list.filter(p => p.contract);
  if (!ps.length) return;
  const raw = new Map(ps.map(p => [p.id, salaryForLevel(overall(p)) * wageScale(league, overall(p)) * (p.age <= 21 ? 0.7 : p.age >= 33 ? 0.85 : 1)]));
  // Nadie se lleva una parte desmesurada: en los grandes, como mucho el 16 %; en los modestos, el 22 %
  const cap = target * (target > 15_000_000 ? 0.16 : 0.22);
  const fixed = new Map<string, number>();
  // Iterar: los que tocan el suelo o el techo se fijan y el resto se reparte lo que queda
  for (let it = 0; it < 6; it++) {
    const free = ps.filter(p => !fixed.has(p.id));
    const left = target - [...fixed.values()].reduce((a, b) => a + b, 0);
    const sum = free.reduce((s, p) => s + raw.get(p.id)!, 0) || 1;
    const k = left / sum;
    let changed = false;
    for (const p of free) {
      const v = raw.get(p.id)! * k;
      if (v < min) { fixed.set(p.id, min); changed = true; }
      else if (v > cap) { fixed.set(p.id, cap); changed = true; }
    }
    if (!changed) {
      for (const p of free) fixed.set(p.id, raw.get(p.id)! * k);
      break;
    }
  }
  if (fixed.size < ps.length) { const k = target / ps.reduce((s, p) => s + raw.get(p.id)!, 0); for (const p of ps) if (!fixed.has(p.id)) fixed.set(p.id, raw.get(p.id)! * k); }
  for (const p of ps) p.contract!.salary = Math.max(min, roundMoney(fixed.get(p.id)!));
}
