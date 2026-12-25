// Libro de jugadas del motor: qué tiros genera cada sistema, quién lo ejecuta y qué cambia cada defensa.
import { PARAMS } from './params.js';
import type { DefenseScheme, OrderKind, Player, PlayerInstructions, PlayType, Position, ShotType, Tactic, Tendencies, TimeoutPlan } from './types.js';

/** Ajuste de la calidad defensiva según lo que se decide cerrar */
export const DEF_FOCUS: Record<'equilibrada' | 'cerrar_zona' | 'negar_triple', Record<ShotType, number>> = {
  equilibrada: { rim: 0, post: 0, mid: 0, three: 0 },
  cerrar_zona: { rim: 3, post: 3, mid: 0, three: -2.5 },
  negar_triple: { rim: -2.5, post: -1.5, mid: 0, three: 3 },
};

/** Reparto de tipos de tiro que genera cada sistema */
export const PLAY_SHOTS: Record<PlayType, Record<ShotType, number>> = {
  pickAndRoll: { rim: 0.36, post: 0.00, mid: 0.20, three: 0.44 },
  post:        { rim: 0.10, post: 0.62, mid: 0.08, three: 0.20 },
  isolation:   { rim: 0.34, post: 0.04, mid: 0.32, three: 0.30 },
  offScreen:   { rim: 0.05, post: 0.00, mid: 0.33, three: 0.62 },
  cutsMotion:  { rim: 0.45, post: 0.02, mid: 0.08, three: 0.45 },
  drive:       { rim: 0.66, post: 0.00, mid: 0.12, three: 0.22 },
  horns:       { rim: 0.32, post: 0.10, mid: 0.22, three: 0.36 },
  handoff:     { rim: 0.28, post: 0.00, mid: 0.24, three: 0.48 },
  flex:        { rim: 0.52, post: 0.08, mid: 0.16, three: 0.24 },
};
/** Parte de triples de un ataque normal: las tendencias de cada jugador se miden contra ella */
export const NEUTRAL_THREE = 0.43;

/** Peso de cada posición como ejecutor en cada sistema */
export const PLAY_ROLE: Record<PlayType, Record<Position, number>> = {
  pickAndRoll: { 1: 1.45, 2: 1.15, 3: 0.8, 4: 0.9, 5: 1.05 },
  post:        { 1: 0.3, 2: 0.5, 3: 0.9, 4: 1.4, 5: 1.7 },
  isolation:   { 1: 1.3, 2: 1.4, 3: 1.2, 4: 0.7, 5: 0.5 },
  offScreen:   { 1: 0.9, 2: 1.5, 3: 1.3, 4: 0.8, 5: 0.3 },
  cutsMotion:  { 1: 0.9, 2: 1.0, 3: 1.15, 4: 1.1, 5: 1.0 },
  drive:       { 1: 1.4, 2: 1.3, 3: 1.2, 4: 0.7, 5: 0.4 },
  horns:       { 1: 1.3, 2: 0.9, 3: 0.8, 4: 1.2, 5: 1.2 },
  handoff:     { 1: 1.1, 2: 1.5, 3: 1.2, 4: 0.8, 5: 0.9 },
  flex:        { 1: 0.8, 2: 1.0, 3: 1.2, 4: 1.3, 5: 1.1 },
};
/**
 * Lo que terminaría cada puesto solo por su papel en las jugadas y por el perfil medio de ese puesto, con un reparto de
 * jugadas normal. El motor divide por ello: cada jugador termina lo que dicen sus estadísticas (`tend.use`) y las jugadas
 * que se eligen lo suben o lo bajan a partir de ahí.
 */
export const SLOT_NEUTRAL: Record<Position, number> = { 1: 1.34, 2: 1.15, 3: 0.96, 4: 0.93, 5: 0.84 };
export const PNR_PLAYS = new Set<PlayType>(['pickAndRoll', 'horns', 'handoff']);

export const PLAY_NAMES: Record<PlayType, string> = {
  pickAndRoll: 'pick and roll', post: 'juego de poste', isolation: 'aislamiento',
  offScreen: 'salida de bloqueo', cutsMotion: 'cortes', drive: 'penetración',
  horns: 'cuernos', handoff: 'mano a mano', flex: 'flex',
};

/** Lo bueno que es un jugador para terminar cada sistema (1–100) */
export function aptitude(p: Player, play: PlayType | 'transition', slot: Position): number {
  const a = p.attrs;
  switch (play) {
    case 'pickAndRoll': return slot <= 3 ? a.ballHandling * 0.45 + a.three * 0.3 + a.midRange * 0.25 : a.finishing * 0.6 + a.strength * 0.2 + a.three * 0.2;
    case 'post': return a.post * 0.7 + a.strength * 0.3;
    case 'isolation': return a.ballHandling * 0.4 + a.midRange * 0.3 + a.finishing * 0.3;
    case 'offScreen': return a.three * 0.7 + a.midRange * 0.3;
    case 'cutsMotion': return a.finishing * 0.5 + a.three * 0.3 + a.iq * 0.2;
    case 'drive': return a.ballHandling * 0.3 + a.speed * 0.3 + a.finishing * 0.4;
    case 'horns': return a.finishing * 0.4 + a.midRange * 0.4 + a.passing * 0.2;
    case 'handoff': return a.three * 0.5 + a.ballHandling * 0.3 + a.speed * 0.2;
    case 'flex': return a.finishing * 0.5 + a.midRange * 0.3 + a.iq * 0.2;
    case 'transition': return a.speed * 0.5 + a.finishing * 0.5;
  }
}

/** Efecto de cada defensa base sobre la calidad defensiva por tipo de tiro y el reparto de tiros del rival */
export const SCHEME: Record<DefenseScheme, { def: Record<ShotType, number>; dist: Record<ShotType, number>; to: number; foul: number; offReb: number }> = {
  individual: { def: { rim: 0, post: 0, mid: 0, three: 0 }, dist: { rim: 1, post: 1, mid: 1, three: 1 }, to: 1, foul: 1, offReb: 1 },
  zona23:     { def: { rim: 6, post: 6, mid: -2, three: -6 }, dist: { rim: 0.88, post: 0.85, mid: 1.05, three: 1.18 }, to: 0.96, foul: 0.88, offReb: 1.1 },
  zona32:     { def: { rim: -4, post: -5, mid: 1, three: 3 }, dist: { rim: 1.1, post: 1.15, mid: 1, three: 0.9 }, to: 1.04, foul: 0.92, offReb: 1.12 },
  zona131:    { def: { rim: 1, post: -3, mid: -1, three: -3 }, dist: { rim: 1, post: 1.05, mid: 1, three: 1.08 }, to: 1.12, foul: 0.95, offReb: 1.15 },
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Tendencias de un jugador sin estadísticas reales: salen de lo que hace mejor */
export function autoTendencies(p: Player): Tendencies {
  const a = p.attrs;
  const inside = Math.max(a.finishing, a.post);
  const scoring = (Math.max(a.three, inside, a.midRange) + (a.finishing + a.three + a.midRange) / 3) / 2;
  const creation = (a.ballHandling + a.passing) / 2;
  const w3 = Math.exp((a.three - 50) / 18), w2 = Math.exp((inside - 56) / 40) * 1.6;
  return {
    use: clamp(1 + (scoring - 58) / 55 + (creation - 48) / 170, 0.5, 1.6),
    three: clamp(w3 / (w3 + w2), 0.01, 0.85),
    foul: clamp(1.12 + (a.strength - 52) / 200 + (a.finishing - 57) / 80, 0.6, 1.7),
  };
}
export const tendenciesOf = (p: Player): Tendencies => p.tend ?? autoTendencies(p);

/**
 * Quién termina una jugada del libro y con qué tiro, con ese quinteto y sin rival delante: la misma cuenta que hace el motor
 * en cada ataque, para enseñarla en la pizarra. `five` va ordenado por puesto en pista.
 */
export function playProfile(five: Player[], play: PlayType, tac: Tactic, ins: Record<string, PlayerInstructions> = {}): { finish: number[]; shots: Record<ShotType, number> } {
  const odds = (x: number) => Math.log(x / (1 - x)), dist = { ...PLAY_SHOTS[play] };
  dist.three *= PARAMS.threeShare * (1 + 0.5 * tac.shotBias);
  dist.rim *= 1 - 0.25 * tac.shotBias; dist.post *= 1 - 0.25 * tac.shotBias;
  const total = dist.rim + dist.post + dist.mid + dist.three;
  const w = five.map((p, i) => {
    const slot = (i + 1) as Position, o = ins[p.id] ?? {}, t = tendenciesOf(p), fit = (p.posFit?.[slot] ?? 100 - 15 * Math.abs(p.position - slot)) / 100;
    const creates = o.creator && (play === 'pickAndRoll' || play === 'isolation' || play === 'handoff' || play === 'horns') ? 1.3 : 1;
    return (PLAY_ROLE[play][slot] / SLOT_NEUTRAL[slot]) * (o.shots === 1 ? 1.6 : o.shots === -1 ? 0.55 : 1) * creates * (tac.goTo === p.id ? 1.8 : 1)
      * Math.pow(t.use, PARAMS.usageShape) * Math.pow(Math.max(8, aptitude(p, play, slot) - (1 - fit) * 18) / 55, PARAMS.aptitudeShape);
  });
  const sum = w.reduce((a, b) => a + b, 0) || 1, shots: Record<ShotType, number> = { rim: 0, post: 0, mid: 0, three: 0 };
  five.forEach((p, i) => {
    const a = p.attrs, big = i >= 3, zone = ins[p.id]?.zone, share = w[i] / sum;
    const l3 = odds(clamp(tendenciesOf(p).three, 0.008, 0.95)) + (odds(clamp(dist.three / total, 0.02, 0.95)) - odds(NEUTRAL_THREE)) * 0.9 + PARAMS.threeShift
      + (zone === 'triple' ? 0.7 : zone === 'dentro' ? -0.9 : 0);
    const three = 1 / (1 + Math.exp(-l3));
    const rim = dist.rim * Math.pow(Math.max(15, a.finishing) / 55, 1.2) * (big ? 1.15 : 1);
    const post = (dist.post + 0.02) * Math.exp((a.post - 50) / 18) * (big ? 1.35 : 0.6);
    const mid = dist.mid * Math.exp((a.midRange - 50) / 24) * (big ? 0.75 : 1) * (zone === 'dentro' ? 0.4 : 1), two = rim + post + mid;
    shots.three += share * three; shots.rim += share * (1 - three) * rim / two; shots.post += share * (1 - three) * post / two; shots.mid += share * (1 - three) * mid / two;
  });
  return { finish: w.map(x => x / sum), shots };
}

// ---------- Órdenes desde el banquillo ----------
export const ORDER_INFO: Record<OrderKind, { label: string; text: string }> = {
  defensa: { label: '¡Defensa!', text: 'Aprietan atrás: el rival tira peor y pierde más balones. Más faltas y más cansancio.' },
  correr: { label: '¡A correr!', text: 'Más contraataques y posesiones cortas. Alguna pérdida más.' },
  calma: { label: '¡Con calma!', text: 'Ataques largos y seguros: menos pérdidas. Frena la inercia del rival.' },
  aro: { label: '¡Al aro!', text: 'Atacan la zona y buscan la falta. Menos triples.' },
  triple: { label: '¡Abrid el campo!', text: 'Más triples y más espacio para tirar.' },
  animo: { label: '¡Vamos, equipo!', text: 'Empuja al equipo cuando la inercia va en contra. Si se repite, pierde efecto.' },
};
/** Posesiones (de los dos equipos) que dura una orden y las que hay que esperar para dar otra */
export const ORDER_TICKS = 18;
export const ORDER_COOLDOWN = 14;

export const TIMEOUT_INFO: Record<TimeoutPlan, { label: string; text: string }> = {
  jugada: { label: 'Dibujar una jugada', text: 'El próximo ataque sale mucho mejor: buen tiro para tu mejor hombre y casi sin pérdidas.' },
  defensa: { label: 'Ajustar la defensa', text: 'Las próximas cuatro defensas son más duras.' },
  calma: { label: 'Cortar la inercia', text: 'Borra la inercia del rival y calma al equipo: menos pérdidas un par de minutos.' },
  descanso: { label: 'Dar aire', text: 'Los cinco de pista recuperan el doble de energía.' },
};
