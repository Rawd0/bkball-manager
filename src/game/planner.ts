// Planificador a tres temporadas: qué plantilla y qué masa salarial quedan si se cumplen los contratos y lo que decidas para cada uno. No
// ficha, renueva ni vende a nadie: es un borrador. Se pueden tener dos planes y compararlos.
import { overall } from '../engine/engine.js';
import type { Position } from '../engine/types.js';
import { ceilingGuess } from './projection.js';
import { ageCurve } from './development.js';
import { defOf } from './leagues.js';
import { askingSalary, releaseClause, sellerAsk, transferValue } from './market.js';
import type { PlayerRecord, World } from './model.js';
import { maxNonEu, rosterMax } from './moves.js';
import { interestIn } from './transfers.js';
import { lentBy, licenseOf, marketSalary, payroll, roster, roundMoney, salaryShare, youthSquad } from './world.js';

export const YEARS = 3;
export type Action =
  /** `left`: temporadas que le quedaban al decidirlo, para saber luego si ya se ha renovado */
  | { do: 'renovar'; years: number; left: number; salary?: number }
  | { do: 'salir'; from: number }
  | { do: 'subir'; from: number }
  | { do: 'fichar'; from: number; years: number; salary?: number };
export interface Plan { name: string; moves: Record<string, Action> }
export interface Planner { active: 0 | 1; plans: Plan[]; club: string }
export const MAX_TARGETS = 8;

const user = (w: World) => { if (!w.userClubId) throw new Error('Ahora mismo no diriges ningún club.'); return w.userClubId; };

export function plannerOf(w: World): Planner {
  const id = user(w);
  if (!w.planner || w.planner.club !== id) w.planner = { active: 0, plans: [{ name: 'Plan A', moves: {} }], club: id };
  return w.planner;
}

/** Quién es para el club: de la plantilla, cedido fuera, del filial, ya fichado para el verano o de otro equipo */
type Source = 'plantilla' | 'cedido' | 'prestado' | 'filial' | 'acordado' | 'objetivo';
function sourceOf(w: World, p: PlayerRecord): Source {
  const id = user(w);
  if (p.teamId === id) return p.youth ? 'filial' : p.loan ? 'prestado' : 'plantilla';
  if (p.loan?.from === id) return 'cedido';
  return (w.futures ?? []).some(f => f.playerId === p.id && f.clubId === id) ? 'acordado' : 'objetivo';
}

/** Lo que pediría por renovar o por venir, a ojo del director deportivo */
export function salaryGuess(w: World, p: PlayerRecord): number {
  const src = sourceOf(w, p);
  if (src === 'objetivo') return !p.teamId && !p.abroad ? askingSalary(w, p, user(w)) : roundMoney(Math.max(marketSalary(p, w), (p.contract?.salary ?? 0) * 1.05));
  return roundMoney(Math.max(marketSalary(p, w), (p.contract?.salary ?? 0) * 0.85));
}
/** Lo que costaría traerlo ahora si tiene contrato */
export function feeGuess(w: World, p: PlayerRecord): number {
  if (!p.contract || (!p.teamId && !p.abroad)) return 0;
  return Math.min(sellerAsk(w, p) ?? Infinity, releaseClause(p, w));
}

/** Nivel dentro de unos años, a ojo: los jóvenes suben según su margen (en tramos, sin afinar) y los veteranos bajan */
export function futureLevel(p: PlayerRecord, years: number): number {
  let v = overall(p);
  const gap = ceilingGuess(p) - v, room = p.age >= 29 || gap < 2 ? 0 : gap < 6 ? 4 : gap < 12 ? 9 : 14, top = v + room;
  for (let i = 0; i < years; i++) {
    const c = ageCurve(p.age + i);
    v = c > 0 ? v + (top - v) * 0.38 * c : v + c * 3.2;
  }
  return Math.max(1, v);
}

export type Status = 'contrato' | 'opcion' | 'renovado' | 'fichado' | 'sube' | 'fuera' | 'acaba' | 'filial';
export interface Cell { status: Status; salary: number; level: number }

/** Estado de un jugador cada temporada con un plan */
export function cells(w: World, p: PlayerRecord, plan: Plan): Cell[] {
  const src = sourceOf(w, p), a = plan.moves[p.id], c = p.contract, id = user(w);
  const deal = (w.futures ?? []).find(f => f.playerId === p.id), leaves = !!deal && deal.clubId !== id;
  return Array.from({ length: YEARS }, (_, i): Cell => {
    const level = futureLevel(p, i), on = (status: Status, salary: number): Cell => ({ status, salary: Math.round(salary), level }), off = (status: Status = 'fuera'): Cell => ({ status, salary: 0, level });
    if (src === 'acordado') return i && i <= deal!.years ? on('fichado', deal!.salary) : off();
    if (src === 'objetivo') return a?.do === 'fichar' && i >= a.from && i < a.from + a.years ? on('fichado', a.salary ?? salaryGuess(w, p)) : off();
    if (src === 'filial') return a?.do === 'subir' && i >= a.from ? on('sube', Math.max(c?.salary ?? 0, defOf(w.clubs[id]).minSalary)) : off('filial');
    if (src === 'prestado') return i === 0 ? on('contrato', salaryShare(p, id)) : off('acaba');
    if (src === 'cedido' && i === 0) return { status: 'fuera', salary: Math.round(salaryShare(p, id)), level };
    if (a?.do === 'salir' && i >= a.from) return off();
    const years = c?.until ? 1 : c?.years ?? 0;
    if (i > 0 && leaves) return off();
    if (i < years) return on('contrato', c!.salary);
    if (a?.do === 'renovar' && i < years + a.years) return on('renovado', a.salary ?? salaryGuess(w, p));
    if (i === years && c?.option === 'club' && (c.optionExercised || a?.do !== 'salir')) return on('opcion', c.salary);
    if (i === years && c?.option === 'player' && marketSalary(p, w) <= c.salary * 1.15) return on('opcion', c.salary);
    return off('acaba');
  }).map((c, i, l): Cell => (c.status === 'acaba' && l[i - 1]?.status === 'acaba' ? { ...c, status: 'fuera' } : c));
}

export interface SeasonSum { season: number; wages: number; players: number; locals: number; ext: number; level: number; age: number; at: number[]; best: number[]; warnings: string[] }
const POS = ['', 'base', 'escolta', 'alero', 'ala-pívot', 'pívot'];
const inTeam = (c: Cell) => c.status !== 'fuera' && c.status !== 'acaba' && c.status !== 'filial';

/** Los que salen en el planificador: los de la casa, los que ya tienes atados y los objetivos del plan */
export function planPlayers(w: World, plan: Plan): PlayerRecord[] {
  const id = user(w), ids = new Set<string>();
  const out: PlayerRecord[] = [], add = (p?: PlayerRecord) => { if (p && !ids.has(p.id)) { ids.add(p.id); out.push(p); } };
  roster(w, id).forEach(add); lentBy(w, id).forEach(add);
  for (const f of w.futures ?? []) if (f.clubId === id) add(w.players[f.playerId]);
  // Del filial, los que has decidido subir y los que ya tienen edad para ello
  youthSquad(w, id).filter(p => plan.moves[p.id] || p.age >= 18).sort((a, b) => overall(b) - overall(a)).slice(0, 6).forEach(add);
  for (const [pid, a] of Object.entries(plan.moves)) if (a.do === 'fichar') add(w.players[pid]);
  return out;
}

export function planSums(w: World, plan: Plan): SeasonSum[] {
  const id = user(w), club = w.clubs[id], def = defOf(club), rows = planPlayers(w, plan).map(p => ({ p, c: cells(w, p, plan) }));
  return Array.from({ length: YEARS }, (_, i) => {
    const on = rows.filter(r => inTeam(r.c[i])), levels = on.map(r => r.c[i].level).sort((a, b) => b - a).slice(0, 10);
    // La de este año es la de verdad (con lo que se paga por los cedidos); a los cambios del plan se les suma la diferencia
    const base = i ? 0 : payroll(w, id) - rows.filter(r => r.p.contract && sourceOf(w, r.p) !== 'objetivo' && sourceOf(w, r.p) !== 'acordado' && sourceOf(w, r.p) !== 'filial').reduce((s, r) => s + salaryShare(r.p, id), 0);
    const wages = Math.round(rows.reduce((s, r) => s + r.c[i].salary, 0) + base);
    const at = [1, 2, 3, 4, 5].map(pos => on.filter(r => r.p.position === pos).length), best = [1, 2, 3, 4, 5].map(pos => Math.max(0, ...on.filter(r => r.p.position === pos).map(r => r.c[i].level)));
    const locals = on.filter(r => licenseOf(r.p) === 'JFL').length, ext = on.filter(r => licenseOf(r.p) === 'EXT').length;
    const warnings: string[] = [];
    if (wages > club.salaryBudget) warnings.push('sueldos');
    if (on.length < 12) warnings.push('pocos');
    at.forEach((n, k) => { if (n === 0) warnings.push(`Sin ${POS[k + 1]}`); else if (n === 1) warnings.push(`Solo un ${POS[k + 1]}`); });
    if (locals < def.minHomegrown) warnings.push('cupo');
    if (ext > maxNonEu(w, id)) warnings.push('extra');
    if (on.length > rosterMax(w, id)) warnings.push('muchos');
    return {
      season: w.season + i, wages, players: on.length, locals, ext, at, best, warnings,
      level: levels.length ? levels.reduce((s, v) => s + v, 0) / levels.length : 0, age: on.length ? on.reduce((s, r) => s + r.p.age + i, 0) / on.length : 0,
    };
  });
}

/** Lo que puede torcer el plan con un jugador tuyo */
export function risks(w: World, p: PlayerRecord): string[] {
  const src = sourceOf(w, p), out: string[] = [], c = p.contract;
  if (src !== 'plantilla' || !c || c.until) return out;
  if (p.wantsOut) out.push('Quiere marcharse');
  const clause = releaseClause(p, w);
  if (c.years > 1 && clause < transferValue(p, w) * 1.3 && (interestIn(w, p)[0]?.score ?? 0) >= 0.6) out.push('Gusta fuera y su cláusula es asequible');
  if (c.option === 'player') out.push(marketSalary(p, w) > c.salary * 1.15 ? 'La opción es suya y hoy no la usaría: cobra poco para su nivel' : 'La opción de seguir es suya');
  if (c.years <= 1 && p.morale < 45) out.push('Está descontento y acaba contrato');
  if (p.age >= 33) out.push(`Tiene ${p.age} años: su nivel bajará`);
  return out;
}

const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

/** Cambia la decisión sobre un jugador en el plan activo. Sin acción, vuelve a lo que diga su contrato */
export function setMove(w: World, playerId: string, input: { do?: string; from?: unknown; years?: unknown; salary?: unknown } | null): string {
  const pl = plannerOf(w), plan = pl.plans[pl.active], p = w.players[playerId];
  if (!p) throw new Error('Jugador no encontrado.');
  const src = sourceOf(w, p), old = plan.moves[playerId];
  if (!input?.do) { delete plan.moves[playerId]; return ''; }
  const salary = input.salary == null || input.salary === '' ? undefined : roundMoney(num(input.salary, 15_000, 8_000_000, 0)) || undefined;
  const allowed: Record<Source, string[]> = { plantilla: ['renovar', 'salir'], cedido: ['renovar', 'salir'], filial: ['subir'], prestado: [], acordado: [], objetivo: ['fichar'] };
  if (!allowed[src].includes(input.do)) throw new Error('Esa decisión no vale para este jugador.');
  if (input.do === 'renovar') plan.moves[playerId] = { do: 'renovar', years: num(input.years, 1, 3, 2), left: p.contract?.years ?? 1, ...(salary ? { salary } : {}) };
  else if (input.do === 'salir') plan.moves[playerId] = { do: 'salir', from: num(input.from, 0, YEARS - 1, 1) };
  else if (input.do === 'subir') plan.moves[playerId] = { do: 'subir', from: num(input.from, 0, YEARS - 1, 1) };
  else {
    if (!old && Object.values(plan.moves).filter(a => a.do === 'fichar').length >= MAX_TARGETS) throw new Error(`En cada plan caben ${MAX_TARGETS} fichajes.`);
    plan.moves[playerId] = { do: 'fichar', from: num(input.from, 0, YEARS - 1, 1), years: num(input.years, 1, 3, 2), ...(salary ? { salary } : {}) };
    return old ? '' : `${p.name} está en el ${plan.name}.`;
  }
  return '';
}

/** Segundo plan: copia del que se está viendo */
export function copyPlan(w: World): string {
  const pl = plannerOf(w);
  if (pl.plans.length > 1) throw new Error('Ya tienes dos planes.');
  const free = pl.plans[0].name === 'Plan B' ? 'Plan A' : 'Plan B';
  pl.plans.push({ name: free, moves: structuredClone(pl.plans[0].moves) });
  pl.active = 1;
  return `${free} creado como copia: cámbialo y compáralos.`;
}
export function dropPlan(w: World): string {
  const pl = plannerOf(w);
  if (pl.plans.length < 2) { pl.plans[0].moves = {}; return 'Plan vaciado: vuelve a lo que dicen los contratos.'; }
  const [gone] = pl.plans.splice(pl.active, 1);
  pl.active = 0;
  return `${gone.name} borrado.`;
}
export function pickPlan(w: World, i: unknown): void { const pl = plannerOf(w); pl.active = Number(i) === 1 && pl.plans.length > 1 ? 1 : 0; }

/** En verano: lo decidido para «la próxima» pasa a ser de esta, y se olvida lo que ya no tiene sentido */
export function plannerSummer(w: World): void {
  const pl = w.planner;
  if (!pl) return;
  if (pl.club !== w.userClubId) { delete w.planner; return; }
  for (const plan of pl.plans) for (const [id, a] of Object.entries(plan.moves)) {
    const p = w.players[id], src = p && sourceOf(w, p);
    // Renovado, vendido, subido o fichado de verdad: ya está hecho
    if (!p || (a.do === 'renovar' && (p.contract?.years ?? 0) !== a.left - 1) || (a.do === 'fichar') !== (src === 'objetivo') || (a.do === 'subir') !== (src === 'filial')) { delete plan.moves[id]; continue; }
    if (a.do === 'renovar') a.left--;
    if ('from' in a) { if (a.from === 0) { if (a.do !== 'fichar' || --a.years < 1) delete plan.moves[id]; } else a.from--; }
  }
}
