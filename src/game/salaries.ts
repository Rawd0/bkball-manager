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
import type { PlayerRecord, World } from './model.js';
import { roster, roundMoney } from './world.js';

export const MIN_SALARY = 40_000;
export const MAX_SALARY = 5_500_000;

/** Sueldo de mercado por nivel: ~110.000 € con media 60, ~450.000 € con 72, ~2 M€ con 84 y ~4 M€ con 90 */
export function salaryForLevel(ovr: number): number {
  return Math.min(MAX_SALARY, Math.max(MIN_SALARY, 60_000 * Math.exp((ovr - 55) * 0.12)));
}

/** Masa salarial de jugadores según el prestigio: unos 38 M€ el Madrid, unos 15 M€ un equipo de BCL, unos 3 M€ los modestos */
export function targetPayroll(prestige: number): number {
  const x = Math.max(0, (prestige - 40) / 55);
  return roundMoney(2_500_000 + 36_000_000 * Math.pow(x, 2.5));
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

/**
 * Reparte la masa salarial del club entre su plantilla: proporcional al sueldo de mercado de cada uno,
 * con un mínimo por jugador y sin que nadie se lleve más del 22 % del total.
 */
export function normalizeClubPayroll(w: World, clubId: string, target = targetPayroll(w.clubs[clubId].prestige)): void {
  const ps = roster(w, clubId).filter(p => p.contract);
  if (!ps.length) return;
  const raw = new Map(ps.map(p => [p.id, salaryForLevel(overall(p)) * (p.age <= 21 ? 0.7 : p.age >= 33 ? 0.85 : 1)]));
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
      if (v < MIN_SALARY) { fixed.set(p.id, MIN_SALARY); changed = true; }
      else if (v > cap) { fixed.set(p.id, cap); changed = true; }
    }
    if (!changed) {
      for (const p of free) fixed.set(p.id, raw.get(p.id)! * k);
      break;
    }
  }
  if (fixed.size < ps.length) { const k = target / ps.reduce((s, p) => s + raw.get(p.id)!, 0); for (const p of ps) if (!fixed.has(p.id)) fixed.set(p.id, raw.get(p.id)! * k); }
  for (const p of ps) p.contract!.salary = Math.max(MIN_SALARY, roundMoney(fixed.get(p.id)!));
}
