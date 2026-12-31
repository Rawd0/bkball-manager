// Cuerpo técnico, entrenamientos e instalaciones.
//
// - Cuerpo técnico (solo el club del usuario tiene personas concretas; la IA usa un nivel según su categoría):
//   segundo entrenador (dominio del sistema y efecto del entrenamiento), preparador físico (recuperación) y
//   director de cantera (calidad de los juveniles).
// - Entrenamiento: enfoque (qué atributos mejoran más) e intensidad (más progresión, pero más cansancio).
// - Instalaciones (niveles 1–5): ciudad deportiva (progresión), cantera (juveniles), zona comercial (merchandising)
//   y ampliación del pabellón (aforo). Las obras las aprueba la junta según la caja y su confianza.
import type { Attributes } from '../engine/types.js';
import { NAMES } from '../engine/names.js';
import { countryOfGame, inSpain } from './countries.js';
import { defOf, homeGames, LEAGUES, userLeague } from './leagues.js';
import { scoutSalary } from './scouting.js';
import { trainedMix } from './training.js';
import { monthsBetween } from './development.js';
import type { ForeignClub, FacilityProject, ClubRecord, FacilityKind, PlayerRecord, StaffMember, StaffRole, TrainingFocus, TrainingIntensity, TrainingLoad, World } from './model.js';
import { addFinance, addNews, fmtMoney, makeRng, nextId, payroll, roundMoney } from './world.js';

type AttrKey = keyof Attributes;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ---------- Cuerpo técnico ----------
export const ROLE_NAME: Record<StaffRole, string> = { assistant: 'Segundo entrenador', fitness: 'Preparador físico', youth: 'Director de cantera', doctor: 'Médico' };
export const ROLES: StaffRole[] = ['assistant', 'fitness', 'doctor', 'youth'];
const FIRST = ['Álex', 'Bea', 'Carles', 'Dani', 'Eva', 'Fran', 'Gemma', 'Héctor', 'Irene', 'Javi', 'Laia', 'Manu', 'Olga', 'Pau', 'Rocío', 'Santi', 'Tere', 'Unai'];
const LAST = ['Aguilar', 'Benítez', 'Casals', 'Durán', 'Escudero', 'Font', 'Gallego', 'Herrero', 'Ibarra', 'Jurado', 'Llorente', 'Mena', 'Nadal', 'Pons', 'Quintana', 'Roca', 'Sanz', 'Tous'];

export const staffSalary = (role: StaffRole, q: number) => roundMoney((role === 'assistant' ? 40_000 : 30_000) + q * q * (role === 'assistant' ? 700 : 500));

function newStaff(w: World, role: StaffRole, quality: number): StaffMember {
  const rng = makeRng(w);
  const id = nextId(w, 'st');
  // El nombre sale de un hash del id: con generadores recién creados el primer número se repetía y salían todos «Pau»
  let h = 2166136261;
  for (const ch of `${w.seed}:${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const taken = new Set([...(w.staff ?? []), ...(w.staffPool ?? [])].map(x => x.name));
  let name = '';
  const local = inSpain(w) ? null : NAMES[countryOfGame(w).name], first = local?.first ?? FIRST, last = local?.last ?? LAST;
  for (let k = 0; k < 20 && (!name || taken.has(name)); k++) name = `${first[(h + k * 7) % first.length]} ${last[Math.floor(h / 97 + k * 5) % last.length]}`;
  return { id, name, age: rng.int(30, 64), role, quality, salary: roundMoney(staffSalary(role, quality) * staffScale(w)) };
}

/** En la segunda división los técnicos y los ojeadores cobran menos */
export const staffScale = (w: World) => LEAGUES[userLeague(w)].costs;
const second = (w: World) => LEAGUES[userLeague(w)].tier > 1;

export function initialStaff(w: World): void {
  const rng = makeRng(w), low = second(w) ? 3 : 0;
  w.staff = ROLES.map(r => newStaff(w, r, rng.int(7 - low, 12 - low)));
  refreshStaffPool(w);
}

export function refreshStaffPool(w: World): void {
  const rng = makeRng(w), low = second(w) ? 3 : 0;
  w.staffPool = ROLES.flatMap(r => [newStaff(w, r, rng.int(6 - low, 12 - low)), newStaff(w, r, rng.int(10 - low, 18 - low))]);
}

/** Cambio de división del entrenador (ascenso, descenso u otro club): su gente pasa a cobrar como en la nueva categoría */
export function repriceStaff(w: World): void {
  const k = staffScale(w);
  for (const s of [...(w.staff ?? []), ...(w.staffPool ?? [])]) s.salary = roundMoney(staffSalary(s.role, s.quality) * k);
  for (const s of [...(w.scouts ?? []), ...(w.scoutPool ?? [])]) s.salary = scoutSalary(s.judging, k);
}

/** Calidad 1–20 de un puesto del cuerpo técnico (la IA, según su nivel; el usuario, la de su técnico o 3 si está vacante) */
export function staffQuality(w: World, clubId: string, role: StaffRole): number {
  if (clubId === w.userClubId) return w.staff?.find(s => s.role === role)?.quality ?? 3;
  const c = w.clubs[clubId];
  return c ? clamp(Math.round((c.level - 45) / 1.5), 5, 18) : 10;
}

export function hireStaff(w: World, id: string): StaffMember {
  const s = (w.staffPool ?? []).find(x => x.id === id);
  if (!s) throw new Error('Ese técnico ya no está disponible.');
  const old = (w.staff ?? []).find(x => x.role === s.role);
  if (old) releaseStaff(w, old.id, true);
  w.staffPool = w.staffPool!.filter(x => x !== s);
  (w.staff ??= []).push(s);
  addNews(w, 'info', `Nuevo ${ROLE_NAME[s.role].toLowerCase()}: ${s.name}`, `${s.name} (calidad ${s.quality}/20) se incorpora al cuerpo técnico por ${fmtMoney(s.salary)} al año.`);
  return s;
}

export function releaseStaff(w: World, id: string, replacing = false): void {
  const s = (w.staff ?? []).find(x => x.id === id);
  if (!s) throw new Error('Ese técnico no trabaja en el club.');
  w.staff = w.staff!.filter(x => x !== s);
  if (w.userClubId) addFinance(w, w.userClubId, `Indemnización al técnico ${s.name}`, -Math.round(s.salary * 0.5));
  if (!replacing) w.staffPool = [...(w.staffPool ?? []), s];
}

export function payStaff(w: World): void {
  if (!w.userClubId || !w.staff?.length) return;
  addFinance(w, w.userClubId, 'Sueldos del cuerpo técnico (jornada)', -w.staff.reduce((a, s) => a + s.salary, 0) / (homeGames(w.clubs[w.userClubId]) * 2));
}

// ---------- Entrenamiento ----------
export const FOCUS_LABEL: Record<TrainingFocus, string> = {
  equilibrado: 'Equilibrado', tiro: 'Tiro', defensa: 'Defensa', fisico: 'Físico', creacion: 'Creación de juego', tactica: 'Táctica',
};
export const INTENSITY_LABEL: Record<TrainingIntensity, string> = { suave: 'Suave', normal: 'Normal', intensa: 'Intensa' };

const FOCUS_ATTRS: Record<TrainingFocus, AttrKey[]> = {
  equilibrado: [],
  tiro: ['three', 'midRange', 'finishing', 'freeThrow', 'post'],
  defensa: ['perimeterDef', 'interiorDef', 'steal', 'block', 'defReb'],
  fisico: ['speed', 'jumping', 'strength', 'stamina'],
  creacion: ['passing', 'ballHandling', 'vision', 'iq'],
  tactica: ['iq', 'vision', 'clutch'],
};

export const LOAD_LABEL: Record<TrainingLoad, string> = { descanso: 'Descanso activo', normal: 'Normal', extra: 'Trabajo extra' };
/** Efecto de la carga individual: progresión, recuperación del cansancio y riesgo de lesión */
export const LOAD_EFFECT: Record<TrainingLoad, { dev: number; recovery: number; risk: number }> = {
  descanso: { dev: 0.55, recovery: 1.45, risk: 0.75 },
  normal: { dev: 1, recovery: 1, risk: 1 },
  extra: { dev: 1.2, recovery: 0.85, risk: 1.15 },
};
export const loadOf = (p: PlayerRecord) => LOAD_EFFECT[p.plan?.load ?? 'normal'];
/** Atributos que mejora cada enfoque (para explicarlo en la interfaz) */
export const focusAttrs = (f: TrainingFocus) => FOCUS_ATTRS[f];

export const trainingOf = (c: ClubRecord | undefined) => c?.training ?? { focus: 'equilibrado' as TrainingFocus, intensity: 'normal' as TrainingIntensity };

/** Cómo afecta el club a la evolución mensual de un jugador: lo que se ha entrenado ese mes (plan semanal) */
export function devContext(w: World, clubId: string | null, plan?: PlayerRecord['plan']): { rate: number; attrMult: (k: AttrKey) => number; declineMult: (k: AttrKey) => number } {
  const c = clubId ? w.clubs[clubId] : undefined;
  if (!c) return { rate: 0.9, attrMult: () => 1, declineMult: () => 1 };
  const mix = trainedMix(c);
  // Reparto de enfoques: el individual manda; si no, lo entrenado; sin registro, el enfoque general
  const shares: Partial<Record<TrainingFocus, number>> = plan?.focus ? { [plan.focus]: 1 } : mix?.shares ?? { [trainingOf(c).focus]: 1 };
  const load = LOAD_EFFECT[plan?.load ?? 'normal'].dev;
  const fac = 0.94 + ((c.facilities?.training ?? 2) - 2) * 0.04;
  const asst = 0.9 + staffQuality(w, c.id, 'assistant') / 100;
  const rate = mix ? mix.rate : (trainingOf(c).intensity === 'intensa' ? 1.15 : trainingOf(c).intensity === 'suave' ? 0.85 : 1);
  const weight = (k: AttrKey) => {
    let m = 0, tot = 0;
    for (const [f, sh] of Object.entries(shares) as [TrainingFocus, number][]) {
      const attrs = FOCUS_ATTRS[f];
      tot += sh;
      m += sh * (!attrs.length ? 1 : attrs.includes(k) ? 1.5 : 0.85);
    }
    return tot ? m / tot : 1;
  };
  const physical = shares.fisico ?? 0;
  return {
    rate: fac * asst * rate * load,
    attrMult: weight,
    declineMult: k => (FOCUS_ATTRS.fisico.includes(k) ? 1 - 0.25 * physical : 1),
  };
}

/** Recuperación diaria según el preparador físico (la sesión de cada día se aplica aparte) */
export function recoveryContext(w: World, clubId: string | null): { fatigueMult: number; conditionBonus: number } {
  const c = clubId ? w.clubs[clubId] : undefined;
  if (!c) return { fatigueMult: 1, conditionBonus: 0 };
  const q = staffQuality(w, c.id, 'fitness');
  return { fatigueMult: 0.85 + q / 66, conditionBonus: (q - 10) * 0.15 };
}

// ---------- Instalaciones ----------
export const FACILITY_NAME: Record<FacilityKind, string> = {
  training: 'Ciudad deportiva', youth: 'Cantera', commercial: 'Zona comercial y tienda', arena: 'Ampliación del pabellón',
};
const LEVEL_COST: Record<Exclude<FacilityKind, 'arena'>, number[]> = {
  training: [0, 0, 1_200_000, 2_500_000, 4_500_000, 7_000_000],
  youth: [0, 0, 1_000_000, 2_000_000, 3_500_000, 5_500_000],
  commercial: [0, 0, 800_000, 1_600_000, 3_000_000, 5_000_000],
};
const MONTHS: Record<FacilityKind, number> = { training: 6, youth: 6, commercial: 4, arena: 10 };
export const ARENA_STEP = 1000;
export const ARENA_MAX_EXTRA = 5000;

export function facilityOptions(w: World, c: ClubRecord) {
  const lv = c.facilities ?? { training: 2, youth: 2, commercial: 2 };
  const busy = (k: FacilityKind) => (c.projects ?? []).some(p => p.kind === k);
  const base = c.arenaBase ?? c.arenaCapacity;
  return (['training', 'youth', 'commercial', 'arena'] as FacilityKind[]).map(kind => {
    const level = kind === 'arena' ? c.arenaCapacity : lv[kind];
    const max = kind === 'arena' ? c.arenaCapacity >= base + ARENA_MAX_EXTRA : level >= 5;
    const cost = (kind === 'arena' ? 3_500_000 + Math.round(c.arenaCapacity * 50) : max ? 0 : LEVEL_COST[kind][level + 1]) * defOf(c).costs;
    const target = kind === 'arena' ? c.arenaCapacity + ARENA_STEP : level + 1;
    const why = busy(kind) ? 'Ya hay una obra en marcha.' : max ? 'Ya está al máximo.' : approval(w, c, cost);
    return { kind, name: FACILITY_NAME[kind], level, target, cost: roundMoney(cost), months: MONTHS[kind], available: !why, reason: why };
  });
}

/** null si la junta aprueba la obra; si no, el motivo */
function approval(w: World, c: ClubRecord, cost: number): string | null {
  if ((c.projects ?? []).length >= 2) return 'La junta no quiere más de dos obras a la vez.';
  if ((c.boardConfidence ?? 60) < 45) return 'La junta no confía lo suficiente en el proyecto deportivo para invertir ahora.';
  if (c.balance - cost < -payroll(w, c.id) * 0.1) return `No hay caja suficiente: la obra cuesta ${fmtMoney(cost)} y la caja es de ${fmtMoney(c.balance)}.`;
  return null;
}

export function requestFacility(w: World, c: ClubRecord, kind: FacilityKind): string {
  const opt = facilityOptions(w, c).find(o => o.kind === kind)!;
  if (!opt.available) throw new Error(opt.reason ?? 'La junta no aprueba la obra.');
  const end = new Date(Date.parse(w.date + 'T12:00:00Z'));
  end.setUTCMonth(end.getUTCMonth() + opt.months);
  c.arenaBase ??= c.arenaCapacity;
  (c.projects ??= []).push({ id: nextId(w, 'ob'), kind, target: opt.target, cost: opt.cost, paid: 0, start: w.date, end: end.toISOString().slice(0, 10) });
  // 30 % al empezar; el resto se paga mes a mes
  const first = Math.round(opt.cost * 0.3);
  addFinance(w, c.id, `Obra: ${FACILITY_NAME[kind].toLowerCase()} (inicio)`, -first);
  c.projects!.at(-1)!.paid = first;
  return `La junta aprueba la obra: ${FACILITY_NAME[kind].toLowerCase()} por ${fmtMoney(opt.cost)}. Estará lista en unos ${opt.months} meses.`;
}

const installment = (p: FacilityProject, months: number) =>
  Math.min(p.cost - p.paid, Math.round(p.cost * 0.7 / MONTHS[p.kind] * months));

export function investments(w: World, c: ClubRecord): ForeignClub['investments'] {
  return { date: w.date, facilities: c.facilities, arenaBase: c.arenaBase, projects: c.projects, balance: Math.round(c.balance), ...(c.bankLoans?.length ? { bankLoans: c.bankLoans } : {}) };
}

/** En el extranjero los plazos corren a cargo de la economía simplificada del club.
 * Al volver solo se presupuestan los pendientes. Respetar el aforo original impide
 * ganar otros 5.000 asientos cada vez que se cambia de país. */
export function restoreInvestments(w: World, c: ClubRecord, f: ForeignClub): void {
  const saved = f.investments;
  if (!saved) return;
  if (saved.facilities) c.facilities = { ...saved.facilities };
  c.arenaBase = saved.arenaBase ?? c.arenaCapacity;
  const months = monthsBetween(saved.date, w.date);
  for (const p of saved.projects ?? []) {
    if (p.end > w.date) {
      (c.projects ??= []).push({ ...p, paid: p.paid + installment(p, months) });
    } else if (p.kind === 'arena') c.arenaCapacity = p.target;
    else (c.facilities ??= { training: 2, youth: 2, commercial: 2 })[p.kind] = p.target;
  }
}

/** Cada mes: pagos de las obras, obras terminadas y mantenimiento de las instalaciones */
export function monthlyFacilities(w: World, months: number): void {
  if (months <= 0) return;
  for (const c of Object.values(w.clubs)) {
    const lv = c.facilities ?? { training: 2, youth: 2, commercial: 2 };
    addFinance(w, c.id, 'Mantenimiento de instalaciones (mes)', -months * (lv.training + lv.youth + lv.commercial) * 8000 * defOf(c).costs);
    for (const p of [...(c.projects ?? [])]) {
      const due = installment(p, months);
      if (due > 0) { addFinance(w, c.id, `Obra: ${FACILITY_NAME[p.kind].toLowerCase()} (plazo)`, -due); p.paid += due; }
      if (w.date >= p.end) {
        if (p.cost > p.paid) { addFinance(w, c.id, `Obra: ${FACILITY_NAME[p.kind].toLowerCase()} (último pago)`, -(p.cost - p.paid)); p.paid = p.cost; }
        if (p.kind === 'arena') { c.arenaCapacity = p.target; c.fanBase = Math.round(c.fanBase * 1.04); }
        else (c.facilities ??= { training: 2, youth: 2, commercial: 2 })[p.kind] = p.target;
        c.projects = c.projects!.filter(x => x !== p);
        if (c.id === w.userClubId) {
          addNews(w, 'board', `Obra terminada: ${FACILITY_NAME[p.kind].toLowerCase()}`,
            p.kind === 'arena' ? `El pabellón tiene ahora ${p.target.toLocaleString('es-ES')} asientos.` : `Nivel ${p.target} de 5.`);
        }
      }
    }
  }
}
