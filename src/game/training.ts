// Planificación semanal del entrenamiento: cada día de la semana tiene su sesión y su intensidad.
// El día que se juega no hay sesión. «Automático» decide según el calendario: recuperación tras un partido,
// preparación la víspera, descanso el domingo libre y el enfoque general del club el resto.
// Cada sesión cuenta para la progresión (mensual), la recuperación, el riesgo de lesión y el dominio de los sistemas.
import { learnPlays } from './board.js';
import { famTraining } from './systems.js';
import type { ClubRecord, TrainingFocus, TrainingIntensity, World } from './model.js';
import { addDays } from './dates.js';
import { fitnessDay, playerLoad, summerShape } from './fitness.js';
import { closedDoor, holiday, PRE_LOAD, preSession, preState } from './preseason.js';
import { roster } from './rosters.js';
import { staffQuality } from './club.js';

export type Session = 'auto' | 'descanso' | 'recuperacion' | 'partido' | 'tactica' | 'tiro' | 'defensa' | 'fisico' | 'creacion' | 'equilibrado';
export type RealSession = Exclude<Session, 'auto'>;
export interface DayPlan { session: Session; intensity: TrainingIntensity }
export interface WeekTemplate { id: string; name: string; days: DayPlan[] }

export const SESSIONS: RealSession[] = ['descanso', 'recuperacion', 'partido', 'tactica', 'tiro', 'defensa', 'fisico', 'creacion', 'equilibrado'];

/** Efecto de cada sesión. dev: progresión; recovery: recuperación del cansancio; risk: lesiones; fam: dominio del sistema activo */
export const SESSION_INFO: Record<RealSession, { label: string; text: string; dev: number; recovery: number; risk: number; fam: number; famOthers: number; focus?: TrainingFocus }> = {
  descanso: { label: 'Descanso', text: 'Día libre: recuperación máxima, sin progreso.', dev: 0, recovery: 1.5, risk: 0, fam: 0, famOthers: 0 },
  recuperacion: { label: 'Recuperación', text: 'Sesión regenerativa tras el partido: recupera mucho y casi no hay riesgo.', dev: 0.3, recovery: 1.3, risk: 0.35, fam: 0.2, famOthers: 0 },
  partido: { label: 'Preparación de partido', text: 'Vídeo del rival y del plan de partido: dominio del sistema y un plus de cohesión en el próximo partido.', dev: 0.4, recovery: 1.1, risk: 0.6, fam: 1, famOthers: 0.2 },
  tactica: { label: 'Táctica', text: 'Pizarra y repeticiones de los sistemas: es lo que más hace aprenderlos, también los secundarios.', dev: 0.6, recovery: 0.95, risk: 0.75, fam: 1.5, famOthers: 0.6, focus: 'tactica' },
  tiro: { label: 'Tiro', text: 'Triple, media distancia, finalización, libres y poste.', dev: 1.15, recovery: 0.9, risk: 1, fam: 0.15, famOthers: 0, focus: 'tiro' },
  defensa: { label: 'Defensa', text: 'Defensa exterior e interior, robos, tapones y rebote defensivo.', dev: 1.15, recovery: 0.88, risk: 1.1, fam: 0.25, famOthers: 0.05, focus: 'defensa' },
  fisico: { label: 'Físico', text: 'Velocidad, salto, fuerza y resistencia. Cansa más.', dev: 1.15, recovery: 0.8, risk: 1.2, fam: 0, famOthers: 0, focus: 'fisico' },
  creacion: { label: 'Creación de juego', text: 'Pase, manejo, visión y lectura del juego.', dev: 1.15, recovery: 0.9, risk: 0.95, fam: 0.2, famOthers: 0, focus: 'creacion' },
  equilibrado: { label: 'Equilibrado', text: 'Un poco de todo.', dev: 1.1, recovery: 0.9, risk: 1, fam: 0.2, famOthers: 0.05, focus: 'equilibrado' },
};

export const INTENSITY: Record<TrainingIntensity, { dev: number; recovery: number; risk: number; fam: number }> = {
  suave: { dev: 0.8, recovery: 1.2, risk: 0.8, fam: 0.85 },
  normal: { dev: 1, recovery: 1, risk: 1, fam: 1 },
  intensa: { dev: 1.2, recovery: 0.8, risk: 1.25, fam: 1.15 },
};

/** Lo que progresa un día de partido (jugar también enseña) */
const MATCH_DEV = 0.8;
/** Progresión media de una semana normal: la progresión mensual se mide contra ella */
const DEV_REF = 0.78;

const d = (session: Session, intensity: TrainingIntensity = 'normal'): DayPlan => ({ session, intensity });
/** Plantillas de serie (lunes a domingo) */
export const PRESETS: WeekTemplate[] = [
  { id: 'auto', name: 'Automática según el calendario', days: Array.from({ length: 7 }, () => d('auto')) },
  { id: 'un-partido', name: 'Semana de un partido (domingo)', days: [d('recuperacion', 'suave'), d('tiro'), d('defensa', 'intensa'), d('tactica'), d('equilibrado'), d('partido', 'suave'), d('auto')] },
  { id: 'dos-partidos', name: 'Semana con Europa (jueves y domingo)', days: [d('recuperacion', 'suave'), d('tactica'), d('partido', 'suave'), d('auto'), d('recuperacion', 'suave'), d('partido', 'suave'), d('auto')] },
  { id: 'pretemporada', name: 'Pretemporada', days: [d('fisico', 'intensa'), d('tactica'), d('fisico', 'intensa'), d('tiro'), d('tactica'), d('defensa'), d('descanso')] },
  { id: 'carga', name: 'Semana de carga (sin partido)', days: [d('fisico', 'intensa'), d('tiro', 'intensa'), d('defensa', 'intensa'), d('tactica'), d('creacion'), d('equilibrado'), d('descanso')] },
];

export const MAX_TEMPLATES = 8;

export const weekOf = (c: ClubRecord): DayPlan[] => c.week?.length === 7 ? c.week : PRESETS[0].days;

/** 0 = lunes … 6 = domingo */
export const dayIndex = (date: string) => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;

const playsOn = (w: World, clubId: string, date: string) =>
  w.fixtures.some(f => f.date === date && (f.homeId === clubId || f.awayId === clubId));

/** Partido, o uno de los amistosos que los demás clubes juegan sin que se simulen */
const plays = (w: World, c: ClubRecord, date: string) => playsOn(w, c.id, date) || closedDoor(w, c, date);

/** Sesión real de un club un día: null si juega ese día */
export function sessionOn(w: World, c: ClubRecord, date: string): { session: RealSession; intensity: TrainingIntensity; auto: boolean; pre?: 'vacaciones' | 'pretemporada' } | null {
  if (plays(w, c, date)) return null;
  const pre = preState(c, w.season, date);
  if (pre === 'vacaciones') return { session: 'descanso', intensity: 'normal', auto: true, pre };
  const plan = weekOf(c)[dayIndex(date)];
  const base = c.training?.intensity ?? 'normal';
  if (plan.session !== 'auto') return { session: plan.session, intensity: plan.intensity, auto: false, ...(pre ? { pre } : {}) };
  const general = (c.training?.focus ?? 'equilibrado') as RealSession;
  // En pretemporada, el día antes de un amistoso solo se afloja
  if (pre && !plays(w, c, addDays(date, -1))) {
    const s = preSession(w, c, dayIndex(date));
    if (!plays(w, c, addDays(date, 1))) return { session: s.session as RealSession, intensity: s.intensity, auto: true, pre };
    return { session: s.session === 'fisico' ? 'tactica' : s.session as RealSession, intensity: 'suave', auto: true, pre };
  }
  if (plays(w, c, addDays(date, -1))) return { session: 'recuperacion', intensity: 'suave', auto: true };
  if (plays(w, c, addDays(date, 1))) return { session: 'partido', intensity: 'normal', auto: true };
  if (dayIndex(date) === 6) return { session: 'descanso', intensity: 'normal', auto: true };
  return { session: general, intensity: base, auto: true };
}

/** Próximo partido del club en los próximos días (para la preparación) */
function nextMatchWithin(w: World, clubId: string, date: string, days: number): string | null {
  for (let i = 1; i <= days; i++) {
    const day = addDays(date, i);
    if (playsOn(w, clubId, day)) return day;
  }
  return null;
}

/** Un día de entrenamiento de todos los clubes de la liga */
export function trainingDay(w: World, date: string): void {
  if (w.phase === 'offseason' || w.phase === 'chooseClub') return;
  for (const c of Object.values(w.clubs)) {
    const log = (c.trainLog ??= { days: 0, dev: 0, focus: {} });
    const s = sessionOn(w, c, date);
    const q = staffQuality(w, c.id, 'fitness');
    for (const p of roster(w, c.id)) {
      p.fit ??= preState(c, w.season, date) ? summerShape(w, p) : undefined;
      fitnessDay(w, p, s ? playerLoad(p, s.session, s.intensity, s.pre === 'pretemporada' ? PRE_LOAD : 1) : 0, q);
      if (s?.pre === 'vacaciones') holiday(p);
    }
    log.days++;
    if (!s) { log.dev += MATCH_DEV; continue; }
    const info = SESSION_INFO[s.session];
    const int = INTENSITY[s.intensity];
    log.dev += info.dev * int.dev;
    if (info.focus && info.dev > 0) log.focus[info.focus] = (log.focus[info.focus] ?? 0) + info.dev * int.dev;
    famTraining(w, c.id, info.fam * int.fam, info.famOthers * int.fam);
    if (c.id === w.userClubId) learnPlays(w, info.fam * int.fam, info.famOthers * int.fam);
    if (s.session === 'partido') {
      const match = nextMatchWithin(w, c.id, date, 3);
      if (match) {
        const prev = c.prep?.date === match ? c.prep.level : 0;
        c.prep = { date: match, level: Math.min(1, prev + 0.6 * int.fam) };
      }
    }
  }
}

/** Recuperación y riesgo del día para un club (los días de partido, neutros) */
export function dayEffects(w: World, c: ClubRecord | undefined, date: string): { recovery: number; risk: number } {
  if (!c || w.phase === 'offseason') return { recovery: 1, risk: 0 };
  const s = sessionOn(w, c, date);
  if (!s) return { recovery: 1, risk: 0 };
  const info = SESSION_INFO[s.session], int = INTENSITY[s.intensity];
  return { recovery: info.recovery * int.recovery, risk: info.risk * int.risk };
}

/** Lo entrenado desde la última evolución mensual: ritmo de progresión y reparto de enfoques */
export function trainedMix(c: ClubRecord): { rate: number; shares: Partial<Record<TrainingFocus, number>> } | null {
  const log = c.trainLog;
  if (!log || log.days < 5) return null;
  const rate = Math.max(0.6, Math.min(1.25, log.dev / log.days / DEV_REF));
  const total = Object.values(log.focus).reduce((s, v) => s + (v ?? 0), 0);
  const shares: Partial<Record<TrainingFocus, number>> = {};
  if (total > 0) for (const [k, v] of Object.entries(log.focus)) shares[k as TrainingFocus] = (v ?? 0) / total;
  return { rate, shares };
}

export function resetTrainLogs(w: World): void {
  for (const c of Object.values(w.clubs)) c.trainLog = { days: 0, dev: 0, focus: {} };
}

/** Valida y guarda el plan semanal */
export function cleanWeek(days: unknown): DayPlan[] {
  if (!Array.isArray(days) || days.length !== 7) throw new Error('El plan semanal tiene que tener los 7 días.');
  const ints: TrainingIntensity[] = ['suave', 'normal', 'intensa'];
  return days.map(x => {
    const v = x as Partial<DayPlan>;
    const session = (['auto', ...SESSIONS] as Session[]).includes(v?.session as Session) ? v.session as Session : 'auto';
    const intensity = ints.includes(v?.intensity as TrainingIntensity) ? v.intensity as TrainingIntensity : 'normal';
    return { session, intensity };
  });
}

export function saveTemplate(c: ClubRecord, name: string, days: DayPlan[]): WeekTemplate {
  const list = (c.weekTemplates ??= []);
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!clean) throw new Error('Ponle un nombre a la plantilla.');
  const existing = list.find(t => t.name.toLowerCase() === clean.toLowerCase());
  if (existing) { existing.days = cleanWeek(days); return existing; }
  if (list.length >= MAX_TEMPLATES) throw new Error(`Puedes guardar ${MAX_TEMPLATES} plantillas como máximo. Borra alguna.`);
  let n = list.length + 1;
  while (list.some(t => t.id === `t${n}`)) n++;
  const t = { id: `t${n}`, name: clean, days: cleanWeek(days) };
  list.push(t);
  return t;
}

export function deleteTemplate(c: ClubRecord, id: string): void {
  c.weekTemplates = (c.weekTemplates ?? []).filter(t => t.id !== id);
}

export function templateById(c: ClubRecord, id: string): WeekTemplate | undefined {
  return PRESETS.find(t => t.id === id) ?? c.weekTemplates?.find(t => t.id === id);
}
