// Forma física: lo rodado que está un jugador (0–100). No es lo mismo que la frescura (`condition`, lo descansado que llega al partido) ni que
// el cansancio acumulado (`fatigue`): se gana en semanas de trabajo y se pierde parado. La suben el entrenamiento físico, los demás
// entrenamientos y los minutos; la bajan las vacaciones, las lesiones y no jugar. Quien llega corto de forma se cansa antes, rinde
// algo menos, se recupera peor y se lesiona más; subir la carga de golpe también tiene riesgo.
import { has } from './personality.js';
import type { PlayerRecord, TrainingIntensity, World } from './model.js';
import type { RealSession } from './training.js';

/** s: forma física; a y c: carga diaria media de la última semana y del último mes (1 = una sesión completa) */
export interface Fit { s: number; a: number; c: number }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Forma con la que un jugador rinde a su nivel: la normal de quien entrena y juega cada semana */
export const REF = 76;
const GAIN = 0.07, LOSS = 0.016, FLOOR = 30;

/** Carga de cada sesión */
export const SESSION_LOAD: Record<RealSession, number> = {
  descanso: 0, recuperacion: 0.15, partido: 0.35, tactica: 0.5, tiro: 0.6, creacion: 0.6, equilibrado: 0.75, defensa: 0.85, fisico: 1.5,
};
const INTENSITY_LOAD: Record<TrainingIntensity, number> = { suave: 0.7, normal: 1, intensa: 1.3 };
const PLAN_LOAD = { descanso: 0.4, normal: 1, extra: 1.35 } as const;

export const shapeOf = (p: PlayerRecord): number => p.fit?.s ?? REF;

/** Número fijo entre 0 y 1 para cada jugador y temporada: así volver de vacaciones no gasta azar de la partida */
export function fixed01(id: string, season: number): number {
  let h = 2166136261 ^ season;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Con qué forma vuelve de vacaciones: los profesionales se cuidan, y a los veteranos les cuesta más */
export function summerShape(w: World, p: PlayerRecord): Fit {
  const pro = has(p, 'profesional') ? 7 : 0;
  const s = 49 + fixed01(p.id, w.season) * 9 + pro - (p.age >= 32 ? 3 : 0) - (p.injury ? 12 : 0);
  return { s: r3(s), a: 0.15, c: 0.25 };
}

/** Hasta dónde lleva cada cosa: entrenando solo no se llega al ritmo de competición, eso lo dan los partidos */
const TRAINING_TOP = 84, MATCH_TOP = 120;

function work(p: PlayerRecord, load: number, q: number, top: number): void {
  const f = p.fit!;
  const ease = (p.age >= 32 ? 0.92 : 1) * (0.88 + p.attrs.stamina / 600) * q;
  f.s = r3(clamp(f.s + GAIN * load * ease * Math.max(0, top - f.s), FLOOR, 99));
}

/** Pasa un día: lo que se entrena y lo que se pierde. `load`: carga de la sesión; `staff`: calidad del preparador físico (1–20) */
export function fitnessDay(w: World, p: PlayerRecord, load: number, staff = 10): void {
  const f = (p.fit ??= { s: REF, a: 0.6, c: 0.6 });
  const old = p.age >= 32 ? 1.2 : 1;
  f.s = r3(f.s - LOSS * old * Math.max(0, f.s - FLOOR));
  if (load > 0) work(p, load, 0.92 + staff / 125, TRAINING_TOP);
  f.a = r3(f.a + (load - f.a) / 7);
  f.c = r3(f.c + (load - f.c) / 28);
  // Lo que pasa de una sesión normal también deja cansancio
  if (load > 1) p.fatigue = clamp((p.fatigue ?? 0) + (load - 1) * 3.5, 0, 100);
}

/** Lo que carga un partido, por minutos jugados */
export const matchLoad = (minutes: number) => (minutes / 30) * 2;
export function fitnessMatch(p: PlayerRecord, minutes: number): void {
  if (minutes <= 0) return;
  const f = (p.fit ??= { s: REF, a: 0.6, c: 0.6 }), load = matchLoad(minutes);
  work(p, load, 1, MATCH_TOP);
  f.a = r3(f.a + load / 7);
  f.c = r3(f.c + load / 28);
}

/** Carga de una sesión para un jugador, con su plan individual. Los lesionados solo hacen readaptación en la parte final de la baja */
export function playerLoad(p: PlayerRecord, session: RealSession, intensity: TrainingIntensity, extra = 1): number {
  const i = p.injury;
  if (i && i.daysLeft > 0) return i.severity === 'leve' ? 0.3 : i.daysLeft <= i.total * 0.35 ? 0.4 : 0;
  const base = SESSION_LOAD[session] * INTENSITY_LOAD[intensity] * extra;
  return base * PLAN_LOAD[p.plan?.load ?? 'normal'] + (base > 0.3 && p.plan?.focus === 'fisico' ? 0.2 : 0);
}

/** Cuánta más carga lleva esta semana que la que tiene asimilada (1 = lo de siempre) */
export const loadRatio = (p: PlayerRecord): number => (p.fit ? p.fit.a / Math.max(0.45, p.fit.c) : 1);

/** Lo que cambia su riesgo de lesión: corto de forma y con un salto de carga, más */
export function fitnessRisk(p: PlayerRecord): number {
  const s = shapeOf(p), low = clamp((REF - s) * 0.018, -0.12, 0.7), spike = clamp((loadRatio(p) - 1.3) * 0.9, 0, 0.5);
  return (1 + low) * (1 + spike);
}

/** Cómo lo nota en la pista: energía al salir, resistencia y nivel */
export function fitnessEffect(p: PlayerRecord): { energy: number; stamina: number; delta: number } {
  const d = shapeOf(p) - REF;
  return { energy: 1 + clamp(d, -40, 0) * 0.0025, stamina: clamp(d * 0.5, -20, 6), delta: clamp(d * 0.05, -2, 0.6) };
}
/** Un jugador en forma descansa mejor; uno corto, peor */
export const fitnessRecovery = (p: PlayerRecord) => clamp(1 + (shapeOf(p) - REF) * 0.005, 0.8, 1.08);

/** Minutos que aguanta bien quien está corto de forma; null si puede jugar lo que haga falta */
export function safeMinutes(p: PlayerRecord): number | null {
  const s = shapeOf(p);
  return s >= 70 ? null : Math.round(clamp(12 + (s - 45) * 0.7, 8, 28));
}

export const shapeLabel = (s: number): string => (s >= 86 ? 'En plenitud' : s >= 74 ? 'En forma' : s >= 65 ? 'Le falta ritmo' : s >= 52 ? 'Corto de forma' : 'Muy corto de forma');
export function loadLabel(p: PlayerRecord): string {
  const r = loadRatio(p);
  return r >= 1.5 ? 'Subida brusca' : r >= 1.25 ? 'Subiendo' : r <= 0.65 ? 'Muy baja' : r <= 0.85 ? 'Bajando' : 'Estable';
}
