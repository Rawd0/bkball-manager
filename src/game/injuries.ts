// Lesiones: tras cada partido, cada jugador que ha jugado tiene un pequeño riesgo de lesionarse. El riesgo sube con los
// minutos, el cansancio acumulado, la edad, la poca resistencia y el entrenamiento intenso; un buen médico lo reduce
// y acorta las bajas. Un lesionado no puede jugar hasta recuperarse; las lesiones graves dejan alguna secuela física.
import type { GameResult } from '../engine/types.js';
import type { PlayerRecord, World } from './model.js';
import { loadOf, staffQuality } from './club.js';
import { addDays } from './dates.js';
import { fitnessRisk, safeMinutes, shapeOf } from './fitness.js';
import { dayEffects } from './training.js';
import { addNews, makeRng } from './world.js';

export interface Injury { type: string; severity: 'leve' | 'moderada' | 'grave'; daysLeft: number; total: number }

/** Una lesión en el historial del jugador */
export interface PastInjury {
  type: string; severity: Injury['severity']; from: string;
  /** Días de baja previstos al lesionarse */
  days: number;
  /** Día en que volvió (sin él, sigue de baja) */
  to?: string;
  /** Sin valor: no se sabe (partidas de antes de la 0.41) */
  cause?: 'partido' | 'entrenamiento' | 'seleccion';
  /** Partidos de su equipo que se ha perdido, contados hasta `counted` */
  missed?: number; counted?: string;
}
const MAX_LOG = 40;

/** Lesiona a un jugador y lo apunta en su historial */
export function hurt(w: World, p: PlayerRecord, type: string, severity: Injury['severity'], days: number, cause: NonNullable<PastInjury['cause']>, date = w.date): void {
  // Si ya estaba de baja por otra cosa, esa se da por acabada: manda la nueva
  const last = p.injuries?.at(-1);
  if (last && !last.to) { countMissed(w, p, date); last.to = date; delete last.counted; }
  p.injury = { type, severity, daysLeft: days, total: days };
  p.injuries = [...(p.injuries ?? []), { type, severity, from: date, days, cause }].slice(-MAX_LOG);
}
/** Partidos de su equipo desde que se lesionó (o desde la última cuenta) que aún no se han sumado */
export const gamesMissed = (w: World, p: PlayerRecord, l: PastInjury, until?: string): number => (p.teamId
  ? w.fixtures.filter(f => f.result && f.comp !== 'amistoso' && (f.homeId === p.teamId || f.awayId === p.teamId) && f.date > (l.counted ?? l.from) && (!until || f.date < until)).length : 0);
/** Suma los partidos que se ha perdido por la lesión que tiene (hasta hoy, sin contar el día en que vuelve) */
export function countMissed(w: World, p: PlayerRecord, until?: string): void {
  const l = p.injuries?.at(-1);
  if (!l || l.to || (p.youth && !p.linked) || !p.teamId) return;
  l.missed = (l.missed ?? 0) + gamesMissed(w, p, l, until);
  l.counted = w.date;
}

const TYPES: { type: string; severity: Injury['severity']; days: [number, number]; weight: number }[] = [
  { type: 'Esguince de tobillo', severity: 'leve', days: [5, 14], weight: 22 },
  { type: 'Sobrecarga muscular', severity: 'leve', days: [3, 9], weight: 20 },
  { type: 'Contusión', severity: 'leve', days: [2, 7], weight: 14 },
  { type: 'Molestias en la espalda', severity: 'leve', days: [4, 12], weight: 8 },
  { type: 'Rotura fibrilar', severity: 'moderada', days: [14, 30], weight: 14 },
  { type: 'Esguince de rodilla', severity: 'moderada', days: [20, 45], weight: 8 },
  { type: 'Fascitis plantar', severity: 'moderada', days: [21, 50], weight: 5 },
  { type: 'Fractura en la mano', severity: 'grave', days: [35, 60], weight: 4 },
  { type: 'Fractura por estrés', severity: 'grave', days: [50, 90], weight: 3 },
  { type: 'Rotura del tendón de Aquiles', severity: 'grave', days: [200, 270], weight: 1 },
  { type: 'Rotura del ligamento cruzado', severity: 'grave', days: [190, 260], weight: 1 },
];

export const isInjured = (p: PlayerRecord) => !!p.injury && p.injury.daysLeft > 0;

/** Riesgo de lesión en un partido (probabilidad) */
export function injuryRisk(w: World, p: PlayerRecord, minutes: number): number {
  if (minutes <= 0) return 0;
  const club = p.teamId ? w.clubs[p.teamId] : undefined;
  const doctor = p.teamId ? staffQuality(w, p.teamId, 'doctor') : 10;
  // La carga de los entrenamientos se nota también en el partido: el cansancio acumulado ya lo recoge
  const intensity = 1;
  void club;
  return 0.0065 * (minutes / 28) * (1 + (p.fatigue ?? 0) / 45) * (1.25 - p.attrs.stamina / 200)
    * (p.age >= 31 ? 1.25 : 1) * intensity * loadOf(p).risk * fitnessRisk(p) * (1.15 - doctor / 70);
}

/** Tras un partido: diagnóstico de los que se han lesionado en la pista (el riesgo lo aplica el motor minuto a minuto) */
export function injuriesAfterGame(w: World, game: GameResult, homeId: string, awayId: string): void {
  if (!game.injuries?.length) return;
  const rng = makeRng(w);
  for (const [line, clubId] of [[game.home, homeId], [game.away, awayId]] as const) {
    for (const l of line.players) {
      const p = w.players[l.playerId];
      if (!p || isInjured(p) || !game.injuries.includes(l.playerId)) continue;
      const t = rng.weighted(TYPES, TYPES.map(x => x.weight));
      const doctor = staffQuality(w, clubId, 'doctor');
      const days = Math.max(1, Math.round(rng.int(t.days[0], t.days[1]) * (1.15 - doctor / 70)));
      hurt(w, p, t.type, t.severity, days, 'partido');
      p.condition = Math.min(p.condition, 70);
      if (t.severity === 'grave') {
        // Secuela física leve
        for (const k of ['speed', 'jumping', 'stamina'] as const) p.attrs[k] = Math.max(1, p.attrs[k] - rng.range(0.5, 2.5));
      }
      if (clubId === w.userClubId) {
        addNews(w, 'medical', `Lesión: ${p.name}`, `${t.type} (${t.severity}) en el partido. Baja estimada: ${days < 14 ? `${days} días` : `${Math.round(days / 7)} semanas`}.`,
          { links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}?ver=lesiones` }, { label: 'Buscar un sustituto', to: `mercado?pos=${p.position}` }] });
      }
    }
  }
}

/** Vuelve, pero no como si nada: con cuántos minutos conviene empezar */
function comeback(p: PlayerRecord): string {
  const m = safeMinutes(p), s = Math.round(shapeOf(p));
  return m === null ? ` Su forma física es del ${s} %: puede entrar en la rotación normal.`
    : ` Su forma física ha bajado al ${s} %: los primeros partidos no le conviene pasar de ${m} minutos. Entrenando y jugando la irá recuperando.`;
}

/** Recuperación de los lesionados durante `days` días contados desde `from` */
export function healDays(w: World, days: number, from = w.date): void {
  if (days <= 0) return;
  for (const p of Object.values(w.players)) {
    if (!p.injury) continue;
    const back = addDays(from, Math.max(0, p.injury.daysLeft));
    p.injury.daysLeft -= days;
    if (p.injury.daysLeft <= 0) {
      const l = p.injuries?.at(-1);
      if (l && !l.to) { countMissed(w, p, back); l.to = back; delete l.counted; }
      if (p.teamId === w.userClubId) addNews(w, 'medical', `Alta médica: ${p.name}`, `${p.name} se ha recuperado de su ${p.injury.type.toLowerCase()} y ya puede jugar.${comeback(p)}`,
        { important: false, links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}?ver=lesiones` }, { label: 'Ir a la táctica', to: 'tactica' }] });
      delete p.injury;
    }
  }
}

/** Lesiones en el entrenamiento de un día: riesgo pequeño, mayor con sesiones duras y cansancio (nulo en descanso o partido) */
export function trainingInjuries(w: World, date: string): void {
  if (w.phase === 'offseason') return;
  const rng = makeRng(w);
  const light = TYPES.filter(t => t.severity !== 'grave');
  const risks = new Map<string, number>();
  for (const p of Object.values(w.players)) {
    if (!p.teamId || p.youth || isInjured(p) || p.callUp) continue;
    if (!risks.has(p.teamId)) risks.set(p.teamId, dayEffects(w, w.clubs[p.teamId], date).risk);
    const dayRisk = risks.get(p.teamId)!;
    if (dayRisk <= 0) continue;
    const risk = injuryRisk(w, p, 28) * 0.06 * dayRisk;
    if (!rng.chance(risk)) continue;
    const t = rng.weighted(light, light.map(x => x.weight));
    const doctor = staffQuality(w, p.teamId, 'doctor');
    const d = Math.max(1, Math.round(rng.int(t.days[0], t.days[1]) * 0.7 * (1.15 - doctor / 70)));
    hurt(w, p, t.type, t.severity, d, 'entrenamiento', date);
    if (p.teamId === w.userClubId) {
      addNews(w, 'medical', `Lesión en el entrenamiento: ${p.name}`,
        `${t.type} (${t.severity}) durante la sesión de hoy. Baja estimada: ${d < 14 ? `${d} días` : `${Math.round(d / 7)} semanas`}.`,
        { links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}?ver=lesiones` }, { label: 'Buscar un sustituto', to: `mercado?pos=${p.position}` }] });
    }
  }
}

/** Partidas de antes: las lesiones de tus jugadores se rescatan de los partes médicos del buzón, y las actuales, de su estado */
export function injuriesFromNews(w: World): void {
  const all = Object.values(w.players), byName = new Map<string, PlayerRecord>();
  for (const p of all) if (!byName.has(p.name) || p.teamId === w.userClubId) byName.set(p.name, p);
  for (const n of [...w.news].filter(x => x.kind === 'medical').sort((a, b) => a.date.localeCompare(b.date))) {
    const [, head, name] = /^(Lesión(?: en el entrenamiento| con la selección)?|Alta médica): (.+)$/.exec(n.title) ?? [];
    const p = name ? byName.get(name) : undefined;
    if (!p) continue;
    const open = p.injuries?.at(-1);
    if (head === 'Alta médica') { if (open && !open.to) open.to = n.date; continue; }
    const [, amount, unit] = /estimada: (\d+) (día|semana)/.exec(n.body) ?? [], days = Number(amount ?? 7) * (unit === 'semana' ? 7 : 1);
    const [, type, severity] = /^(.+?) \((leve|moderada|grave)\)/.exec(n.body) ?? [];
    if (open && !open.to) open.to = addDays(open.from, open.days);
    (p.injuries ??= []).push({ type: type ?? 'Lesión con la selección', severity: (severity as Injury['severity'] | undefined) ?? (days > 14 ? 'moderada' : 'leve'), from: n.date, days,
      cause: head === 'Lesión' ? 'partido' : head.endsWith('entrenamiento') ? 'entrenamiento' : 'seleccion' });
  }
  for (const p of all) {
    const last = p.injuries?.at(-1), i = p.injury && p.injury.daysLeft > 0 ? p.injury : null;
    if (i && !(last && !last.to)) (p.injuries ??= []).push({ type: i.type, severity: i.severity, from: addDays(w.date, i.daysLeft - i.total), days: i.total, ...(i.type.includes('selección') ? { cause: 'seleccion' as const } : {}) });
    else if (!i && last && !last.to) last.to = addDays(last.from, last.days);
    // Los partidos perdidos, solo de esta temporada: es el calendario que hay
    for (const l of p.injuries ?? []) if (l.to && p.teamId && !p.youth && l.from >= `${w.season}-08-01`) {
      l.missed = w.fixtures.filter(f => f.result && f.comp !== 'amistoso' && (f.homeId === p.teamId || f.awayId === p.teamId) && f.date > l.from && f.date < l.to!).length;
    }
  }
  w.injuriesSince = w.date;
}
