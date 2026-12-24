// Lesiones: tras cada partido, cada jugador que ha jugado tiene un pequeño riesgo de lesionarse. El riesgo sube con los
// minutos, el cansancio acumulado, la edad, la poca resistencia y el entrenamiento intenso; un buen médico lo reduce
// y acorta las bajas. Un lesionado no puede jugar hasta recuperarse; las lesiones graves dejan alguna secuela física.
import type { GameResult } from '../engine/types.js';
import type { PlayerRecord, World } from './model.js';
import { loadOf, staffQuality } from './club.js';
import { dayEffects } from './training.js';
import { addNews, makeRng } from './world.js';

export interface Injury { type: string; severity: 'leve' | 'moderada' | 'grave'; daysLeft: number; total: number }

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
    * (p.age >= 31 ? 1.25 : 1) * intensity * loadOf(p).risk * (1.15 - doctor / 70);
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
      p.injury = { type: t.type, severity: t.severity, daysLeft: days, total: days };
      p.condition = Math.min(p.condition, 70);
      if (t.severity === 'grave') {
        // Secuela física leve
        for (const k of ['speed', 'jumping', 'stamina'] as const) p.attrs[k] = Math.max(1, p.attrs[k] - rng.range(0.5, 2.5));
      }
      if (clubId === w.userClubId) {
        addNews(w, 'medical', `Lesión: ${p.name}`, `${t.type} (${t.severity}) en el partido. Baja estimada: ${days < 14 ? `${days} días` : `${Math.round(days / 7)} semanas`}.`,
          { links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}` }, { label: 'Buscar un sustituto', to: `mercado?pos=${p.position}` }] });
      }
    }
  }
}

/** Recuperación diaria de los lesionados */
export function healDays(w: World, days: number): void {
  if (days <= 0) return;
  for (const p of Object.values(w.players)) {
    if (!p.injury) continue;
    p.injury.daysLeft -= days;
    if (p.injury.daysLeft <= 0) {
      if (p.teamId === w.userClubId) addNews(w, 'medical', `Alta médica: ${p.name}`, `${p.name} se ha recuperado de su ${p.injury.type.toLowerCase()} y ya puede jugar.`,
        { important: false, links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}` }, { label: 'Ir a la táctica', to: 'tactica' }] });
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
    p.injury = { type: t.type, severity: t.severity, daysLeft: d, total: d };
    if (p.teamId === w.userClubId) {
      addNews(w, 'medical', `Lesión en el entrenamiento: ${p.name}`,
        `${t.type} (${t.severity}) durante la sesión de hoy. Baja estimada: ${d < 14 ? `${d} días` : `${Math.round(d / 7)} semanas`}.`);
    }
  }
}
