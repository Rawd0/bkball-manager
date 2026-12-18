// Charlas del entrenador: antes del partido (en la previa) y en el descanso del directo.
// Cada jugador reacciona según el tono, el contexto (favorito, igualado, inferior; resultado al descanso),
// su personalidad y su edad. La reacción ajusta sus atributos para ese partido (o la segunda parte) y algo su moral.
import { overall } from '../engine/engine.js';
import type { Match } from '../engine/engine.js';
import type { PlayerRecord, World } from './model.js';
import { has, hash01 } from './personality.js';
import { roster } from './world.js';

export type PreTone = 'motivar' | 'exigir' | 'tranquilizar' | 'confianza' | 'respeto' | 'ninguna';
export type HalfTone = 'elogiar' | 'exigir' | 'calmar' | 'ninguna';

export const PRE_TONES: Record<PreTone, { label: string; text: string }> = {
  motivar: { label: 'Salid a por ellos', text: 'Arenga para salir enchufados. Funciona casi siempre, sobre todo si sois inferiores.' },
  exigir: { label: 'Os exijo el máximo', text: 'Presión y exigencia. A los profesionales y competitivos les activa; a los jóvenes y conflictivos puede pesarles.' },
  tranquilizar: { label: 'Sin presión, disfrutad', text: 'Quita peso. Bien contra un rival superior o con muchos jóvenes; si sois favoritos, invita a relajarse.' },
  confianza: { label: 'Confío en vosotros', text: 'Respaldo al grupo. Sube algo la moral; a los ambiciosos les encanta.' },
  respeto: { label: 'Respeto al rival', text: 'Nada de confiarse. Útil cuando sois claros favoritos; contra un rival superior no aporta.' },
  ninguna: { label: 'Sin charla', text: 'Que cada uno se prepare a su manera.' },
};

export const HALF_TONES: Record<HalfTone, { label: string; text: string }> = {
  elogiar: { label: 'Muy bien, seguid así', text: 'Reconocer lo bueno. Ideal si vais por delante; si perdéis, suena a conformismo.' },
  exigir: { label: 'Esto no vale', text: 'Bronca para reaccionar. Despierta al equipo si va perdiendo; si ganáis, puede sentar mal.' },
  calmar: { label: 'Calma, está en nuestra mano', text: 'Ordenar las ideas. Bien en partidos igualados o si se ha perdido la cabeza.' },
  ninguna: { label: 'Sin charla', text: 'Los jugadores descansan y punto.' },
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function reactionLabel(v: number): string {
  return v >= 2.5 ? 'Muy motivado' : v >= 0.8 ? 'Motivado' : v > -0.8 ? 'Indiferente' : v > -2 ? 'Tenso' : 'Molesto';
}

/** Contexto del partido: diferencia de nivel (media de los 8 mejores) con el rival */
export function strengthGap(w: World, rivalTop: number[], home: boolean): number {
  const mine = roster(w, w.userClubId!).filter(p => !p.injury).map(p => overall(p)).sort((a, b) => b - a).slice(0, 8);
  const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  return avg(mine) - avg(rivalTop.slice(0, 8)) + (home ? 1.5 : -1.5);
}

export const contextLabel = (gap: number) => (gap > 3 ? 'favoritos' : gap < -3 ? 'inferiores' : 'igualado');

/** Reacción de un jugador a la charla previa (puntos de atributo para el partido, −3 a +4) */
function preReaction(p: PlayerRecord, tone: PreTone, gap: number, seed: string): number {
  if (tone === 'ninguna') return 0;
  const fav = gap > 3, under = gap < -3, young = p.age <= 21;
  let v = 0;
  switch (tone) {
    case 'motivar': v = 1.4 + (under ? 0.8 : 0) + (young ? 0.4 : 0); break;
    case 'exigir':
      v = 0.6 + (fav ? 0.6 : 0) + (has(p, 'profesional') || has(p, 'competitivo') ? 2 : 0)
        - (has(p, 'conflictivo') ? 2.5 : 0) - (young ? 1.3 : 0) - (p.morale < 40 ? 1 : 0);
      break;
    case 'tranquilizar': v = (under ? 2 : fav ? -1.2 : 0.6) + (young ? 1.2 : 0) - (has(p, 'competitivo') ? 0.8 : 0); break;
    case 'confianza': v = 1 + (has(p, 'ambicioso') ? 1.5 : 0) + (p.morale < 45 ? 0.8 : 0); break;
    case 'respeto': v = fav ? 2 : under ? -0.6 : 0.6; break;
  }
  if (has(p, 'lider')) v *= 1.2;
  if (has(p, 'irregular')) v *= 1.3;
  v += (hash01(`${p.id}|${seed}`) - 0.5) * 2;   // cada uno es un mundo
  return Math.round(clamp(v, -3, 4) * 10) / 10;
}

/** Reacción a la charla del descanso según el marcador (dif. = nuestros puntos − los suyos) */
function halfReaction(p: PlayerRecord, tone: HalfTone, diff: number, seed: string): number {
  if (tone === 'ninguna') return 0;
  const ahead = diff >= 6, behind = diff <= -6;
  let v = 0;
  switch (tone) {
    case 'elogiar': v = ahead ? 2 : behind ? -1.2 : 0.8; break;
    case 'exigir': v = (behind ? 2.2 : ahead ? -1 : 0.5) + (has(p, 'profesional') || has(p, 'competitivo') ? 1 : 0) - (has(p, 'conflictivo') ? 2 : 0) - (p.age <= 21 ? 0.8 : 0); break;
    case 'calmar': v = Math.abs(diff) <= 6 ? 1.8 : behind ? 0.6 : 0.3; break;
  }
  if (has(p, 'lider')) v *= 1.2;
  v += (hash01(`${p.id}|${seed}`) - 0.5) * 1.6;
  return Math.round(clamp(v, -3, 4) * 10) / 10;
}

/** Charla previa: queda guardada para el día del partido */
export function preMatchTalk(w: World, fixtureId: string, date: string, tone: PreTone, playerIds: string[], gap: number) {
  if (!PRE_TONES[tone]) throw new Error('Tono no válido.');
  if (w.talk?.fixtureId === fixtureId) throw new Error('Ya les has hablado antes de este partido.');
  const reactions = playerIds.map(id => w.players[id]).filter(Boolean).map(p => {
    const v = preReaction(p, tone, gap, fixtureId + tone);
    p.morale = clamp(p.morale + v * 0.8, 0, 100);
    return { playerId: p.id, name: p.name, value: v, label: reactionLabel(v) };
  });
  w.talk = { fixtureId, date, tone, boosts: Object.fromEntries(reactions.map(r => [r.playerId, r.value])), reactions };
  return w.talk;
}

/** Charla del descanso: ajusta a los jugadores para la segunda parte */
export function halftimeTalk(w: World, m: Match, side: 0 | 1, tone: HalfTone) {
  if (!HALF_TONES[tone]) throw new Error('Tono no válido.');
  const live = w.live!;
  const [h, a] = m.score();
  const diff = side === 0 ? h - a : a - h;
  const team = side === 0 ? live.home : live.away;
  const reactions = team.players.map(pl => w.players[pl.id]).filter(Boolean).map(p => {
    const v = halfReaction(p, tone, diff, live.fixtureId + tone);
    p.morale = clamp(p.morale + v * 0.5, 0, 100);
    return { playerId: p.id, name: p.name, value: v, label: reactionLabel(v) };
  });
  live.halftimeTalk = { tone: HALF_TONES[tone].label, reactions };
  return { deltas: Object.fromEntries(reactions.filter(r => r.value).map(r => [r.playerId, r.value])), reactions };
}

/** Ajuste de la charla previa para el partido de hoy */
export const talkBoost = (w: World, playerId: string) => (w.talk?.date === w.date ? w.talk.boosts[playerId] ?? 0 : 0);
