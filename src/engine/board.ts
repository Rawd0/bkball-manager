// Pizarra: las jugadas que dibuja el entrenador. Aquí está todo lo que se deduce del dibujo (bloqueos, cortes, pases, quién
// termina y con qué ventaja), para que la web, el servidor y el motor lean la misma jugada de la misma manera.
// No depende de ningún otro módulo: la web lo importa tal cual.
import type { PlayType, ShotType } from './types.js';

/** Sitio en la media pista: [lateral, fondo] en metros. El aro está en [0, 1,575]; la izquierda del ataque es negativa */
export type Spot = [number, number];

export interface BoardStep {
  /** Dónde acaba cada puesto en este paso (null = no se mueve) */
  to: (Spot | null)[];
  /** Puesto que recibe el balón al terminar el paso */
  pass?: number | null;
}

export interface BoardPlay {
  id: string;
  name: string;
  /** Colocación de salida de los cinco puestos, de base (0) a pívot (4) */
  start: Spot[];
  /** Puesto que sale con el balón */
  ball: number;
  steps: BoardStep[];
}

/** Jugada propia lista para el motor: cuánto se busca en ese sistema (como las demás jugadas) y cuánto la domina el equipo (0–1) */
export interface OwnPlay extends BoardPlay { weight: number; known: number }

export const RIM: Spot = [0, 1.575];
export const MAX_STEPS = 6;
export const MAX_NAME = 26;
/** Límites para colocar jugadores: dentro de la pista y sin salirse del dibujo */
export const LIMIT = { x: 7.1, y0: 0.6, y1: 11 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const dist = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const rimDist = (s: Spot) => dist(s, RIM);
/** Línea de tres: 6,75 m al aro y 6,60 m en las esquinas (con un palmo de margen, que un pie no se ve en la pizarra) */
export const isThree = (s: Spot) => (s[1] <= 2.99 ? Math.abs(s[0]) >= 6.5 : rimDist(s) >= 6.65);

/** Distancia de un punto a un tramo */
function toPath(p: Spot, a: Spot, b: Spot): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1) : 0;
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
}

// ---------- Fotogramas ----------
export interface Frame { at: Spot[]; ball: number }

/** Dónde está cada uno y quién lleva el balón: la salida y el final de cada paso */
export function framesOf(p: Pick<BoardPlay, 'start' | 'ball' | 'steps'>): Frame[] {
  const out: Frame[] = [{ at: p.start.map(s => [...s] as Spot), ball: p.ball }];
  for (const st of p.steps) {
    const prev = out[out.length - 1];
    out.push({ at: prev.at.map((s, i) => [...(st.to[i] ?? s)] as Spot), ball: st.pass ?? prev.ball });
  }
  return out;
}

/** Lo que dura un paso en la pista (segundos): lo que tarda el que más corre, más el pase */
export function stepSeconds(from: Frame, to: Frame): number {
  const run = Math.max(...from.at.map((s, i) => dist(s, to.at[i])));
  return Math.max(0.7, run / 4.8) + (to.ball !== from.ball ? 0.45 : 0.15);
}

// ---------- Acciones ----------
export type BoardAction =
  /** Bota de un sitio a otro */
  | { k: 'bote'; who: number; from: Spot; to: Spot }
  /** Se mueve sin balón: hacia el aro, hacia fuera o a otro sitio */
  | { k: 'corte'; who: number; from: Spot; to: Spot; how: 'aro' | 'fuera' | 'sitio' }
  /** Va a poner un bloqueo (directo si es al que lleva el balón) */
  | { k: 'bloqueo'; who: number; for: number; ball: boolean; from: Spot; to: Spot }
  /** Sale de un bloqueo que ya estaba puesto */
  | { k: 'salida'; who: number; by: number; ball: boolean }
  | { k: 'pase'; who: number; to: number; long: number }
  | { k: 'mano'; who: number; to: number };

/** Lo que se tarda en rozar a un compañero para que el defensor se quede en el bloqueo */
const SCREEN = 1.3;
/** Entrega en mano: los dos juntos al terminar el paso */
const HAND = 1.75;

interface Use { step: number; who: number; by: number; ball: boolean }

/** Bloqueos aprovechados en cada paso: el recorrido de uno pasa pegado a un compañero que ya estaba colocado */
function screensOf(fr: Frame[]): Use[] {
  const out: Use[] = [];
  for (let k = 1; k < fr.length; k++) {
    const a = fr[k - 1], b = fr[k], step: Use[] = [];
    const run = (i: number) => dist(a.at[i], b.at[i]);
    for (let who = 0; who < 5; who++) {
      if (run(who) < 1.6) continue;
      const near = [0, 1, 2, 3, 4]
        // El que viene a entregar el balón cuenta como mano a mano, no como bloqueo
        .filter(by => by !== who && !(a.ball === by && b.ball === who))
        .map(by => ({ by, d: toPath(a.at[by], a.at[who], b.at[who]), end: dist(a.at[by], b.at[who]) }))
        // Pasar a su lado es salir del bloqueo; quedarse a su lado es ir a ponerle uno
        .filter(x => x.d <= SCREEN && (x.end > 1.55 || run(x.by) > 1.6))
        .sort((x, y) => x.d - y.d);
      for (const x of near.slice(0, 2)) step.push({ step: k, who, by: x.by, ball: a.ball === who });
    }
    // Si dos se cruzan, solo uno bloquea: el que ya estaba quieto. El balón siempre es el que aprovecha
    const settled = (i: number) => k === 1 || dist(fr[k - 2].at[i], a.at[i]) < 0.5;
    const wins = (u: Use, v: Use) => u.ball !== v.ball ? u.ball : settled(u.by) !== settled(v.by) ? settled(u.by)
      : (b.ball === u.who) !== (b.ball === v.who) ? b.ball === u.who : run(u.who) > run(v.who);
    out.push(...step.filter(u => { const v = step.find(x => x.who === u.by && x.by === u.who); return !v || wins(u, v); }));
  }
  return out;
}

/** Lo que hace cada uno en cada paso, en el orden en el que se cuenta */
export function actionsOf(p: Pick<BoardPlay, 'start' | 'ball' | 'steps'>): BoardAction[][] {
  const fr = framesOf(p), uses = screensOf(fr);
  return p.steps.map((_, i) => {
    const k = i + 1, a = fr[k - 1], b = fr[k], out: BoardAction[] = [];
    for (let who = 0; who < 5; who++) {
      const from = a.at[who], to = b.at[who], run = dist(from, to);
      for (const u of uses.filter(u => u.step === k && u.who === who)) out.push({ k: 'salida', who, by: u.by, ball: u.ball });
      if (run < 0.5) continue;
      if (a.ball === who) { out.push({ k: 'bote', who, from, to }); continue; }
      // ¿Va a bloquear? Acaba pegado a un compañero (o alguien aprovecha su sitio en el paso siguiente)
      const mate = [0, 1, 2, 3, 4].filter(m => m !== who && dist(to, b.at[m]) <= 1.6 && !(b.ball === who && a.ball === m))
        .sort((x, y) => Number(b.ball === y) - Number(b.ball === x) || dist(to, b.at[x]) - dist(to, b.at[y]))[0]
        ?? uses.find(u => u.step === k + 1 && u.by === who)?.who;
      if (mate !== undefined && b.ball !== who) { out.push({ k: 'bloqueo', who, for: mate, ball: b.ball === mate, from, to }); continue; }
      out.push({ k: 'corte', who, from, to, how: rimDist(to) <= 3.2 && rimDist(from) - rimDist(to) > 1 ? 'aro' : isThree(to) && !isThree(from) ? 'fuera' : 'sitio' });
    }
    if (b.ball !== a.ball) {
      const gap = dist(b.at[a.ball], b.at[b.ball]);
      out.push(gap <= HAND ? { k: 'mano', who: a.ball, to: b.ball } : { k: 'pase', who: a.ball, to: b.ball, long: gap });
    }
    const rank: Record<BoardAction['k'], number> = { bloqueo: 0, salida: 1, bote: 2, corte: 3, mano: 4, pase: 5 };
    return out.sort((x, y) => rank[x.k] - rank[y.k]);
  });
}

// ---------- Lectura de la jugada ----------
export interface PlayOption { slot: number; spot: Spot; shot: ShotType; open: number }
export interface PlayRead {
  /** Jugada del libro a la que más se parece: decide cómo la defiende el rival */
  base: PlayType;
  finisher: number;
  spot: Spot;
  shot: ShotType;
  /** Quién da el último pase (null si el que tira se la fabrica) */
  passer: number | null;
  /** Los demás, por si cierran al primero */
  others: PlayOption[];
  /** Espacios, ventaja y riesgo, de 0 a 1 */
  space: number;
  edge: number;
  risk: number;
  /** Acciones (cuantas más, más cuesta aprenderla) y lo que dura en segundos */
  moves: number;
  seconds: number;
  /** Cómo va contra una zona, de −1 a 1 */
  zone: number;
  /** ¿Hay bloqueo directo? */
  direct: boolean;
  /** Compañeros cerca del aro cuando se tira */
  crash: number;
  /** Resumen para el motor, de −1 a 1: 0 es una jugada corriente */
  quality: number;
  /** De dónde sale la ventaja, para explicarla */
  why: { screens: number; hand: boolean; roll: boolean; kick: boolean; cut: boolean; passes: number; side: boolean; decoy: number; clear: boolean; near: number; inside: number; outside: number; pairs: [number, number][] };
}

const shotAt = (s: Spot, still: boolean): ShotType => {
  if (isThree(s)) return 'three';
  const d = rimDist(s);
  if (still && d >= 1.6 && d <= 4.4 && Math.abs(s[0]) >= 1.1) return 'post';
  return d <= 3 ? 'rim' : 'mid';
};

export function readPlay(p: Pick<BoardPlay, 'start' | 'ball' | 'steps'>): PlayRead {
  const fr = framesOf(p), uses = screensOf(fr), n = fr.length - 1;
  const end = fr[n], before = fr[Math.max(0, n - 1)];
  const finisher = end.ball, spot = end.at[finisher];
  const run = dist(before.at[finisher], spot);
  const received = n > 0 && before.ball !== finisher;
  const shot = shotAt(spot, received && run < 1.8);
  const passer = received ? before.ball : null;
  const mates = [0, 1, 2, 3, 4].filter(i => i !== finisher);
  const recent = (u: Use) => u.step >= n - 1;

  // --- Ventaja ---
  const passes = fr.slice(1).filter((f, i) => f.ball !== fr[i].ball).length;
  const mine = uses.filter(u => u.who === finisher && recent(u));
  const ownScreens = Math.min(2, mine.length);
  // Bloquear y continuar (o abrirse): su defensor se queda ayudando
  const set = received && run >= 1.8 ? uses.find(u => u.by === finisher && u.step >= n - 1) : undefined, roll = !!set;
  const drove = (k: number, who: number) => k > 0 && fr[k - 1].ball === who && dist(fr[k - 1].at[who], fr[k].at[who]) >= 2.6 && rimDist(fr[k].at[who]) <= 4.8;
  const kick = received && isThree(spot) && passer !== null && (drove(n, passer) || drove(n - 1, passer));
  const cut = received && !roll && !ownScreens && shot === 'rim' && run >= 2.8;
  const side = fr.slice(1).some((f, i) => f.ball !== fr[i].ball && Math.abs(f.at[f.ball][0] - f.at[fr[i].ball][0]) >= 7.5);
  const decoy = Math.min(2, uses.filter(u => u.who !== finisher && u.by !== finisher && recent(u)).length);
  const helpers = mine.filter(u => u.step === n).map(u => u.by);
  const around = mates.filter(m => !(m === passer && dist(end.at[m], spot) <= HAND) && !helpers.includes(m));
  const clear = passes === 0 && !ownScreens && around.every(m => dist(end.at[m], spot) >= 4);
  const sum = (ownScreens ? (mine[0].ball ? 0.32 : 0.36) + (ownScreens > 1 ? 0.18 : 0) : 0)
    + (set ? (set.ball ? 0.38 : 0.3) : 0) + (kick ? 0.28 : 0) + (cut ? 0.26 : 0) + (received && run >= 2.5 ? 0.1 : 0)
    + 0.06 * Math.min(3, passes) + (side ? 0.07 : 0) + 0.07 * decoy + (clear ? 0.2 : 0) + (shot === 'post' ? 0.2 : 0);
  const edge = 1 - Math.exp(-1.25 * sum);

  // --- Espacios ---
  const outside = mates.filter(m => isThree(end.at[m])).length;
  const inside = mates.filter(m => rimDist(end.at[m]) <= 3.2 && !(kick && m === passer)).length;
  const near = around.filter(m => dist(end.at[m], spot) <= 2.2).length;
  const pairs: [number, number][] = [];
  for (const [i, a] of mates.entries()) for (const b of mates.slice(i + 1)) if (dist(end.at[a], end.at[b]) < 2.2) pairs.push([a, b]);
  const close = shot === 'rim' || shot === 'post';
  const space = clamp(0.3 + 0.15 * outside - 0.2 * near - (close ? 0.14 : 0.08) * Math.max(0, inside - 1) - 0.1 * pairs.length
    - (close ? 0.07 * inside : 0), 0, 1);

  // --- Riesgo ---
  let risk = 0.16 + 0.07 * Math.max(0, passes - 2) + 0.06 * Math.max(0, n - 3) + 0.05 * near;
  for (let k = 1; k <= n; k++) {
    const a = fr[k - 1], b = fr[k];
    if (a.ball !== b.ball) {
      const from = b.at[a.ball], to = b.at[b.ball], long = dist(from, to);
      if (long > 8.5) risk += 0.13;
      if (long > 3.5 && toPath([0, 3.4], from, to) < 1.5) risk += 0.08;
      if (rimDist(to) <= 3) risk += 0.05;
    }
    if (dist(a.at[a.ball], b.at[a.ball]) > 5.5) risk += 0.06;
  }
  risk = clamp(risk, 0, 1);

  // --- Contra una zona: circular, ocupar las esquinas y el poste alto; los bloqueos directos sirven de poco ---
  const direct = uses.some(u => u.ball);
  const high = fr.some(f => f.at.some(s => Math.abs(s[0]) <= 2.3 && s[1] >= 4.3 && s[1] <= 6.6));
  const corners = [-1, 1].filter(d => end.at.some(s => s[0] * d >= 6.2 && s[1] <= 3.2)).length;
  const zone = clamp(-0.25 + 0.17 * Math.min(4, passes) + (high ? 0.25 : 0) + 0.15 * corners - (direct ? 0.2 : 0) - (passes === 0 ? 0.25 : 0), -1, 1);

  // --- Las demás opciones ---
  const others = mates.map((m): PlayOption => {
    const at = end.at[m], s = shotAt(at, true);
    const gap = Math.min(...[0, 1, 2, 3, 4].filter(x => x !== m).map(x => dist(end.at[x], at)));
    const moved = dist(before.at[m], at);
    const good = s === 'three' ? 1 : s === 'post' ? 0.75 : s === 'rim' ? 1.1 : 0.45;
    return { slot: m, spot: at, shot: s, open: clamp(good * (gap >= 3.2 ? 1 : gap >= 2 ? 0.7 : 0.35) * (moved > 2 ? 1.15 : 1), 0, 1.3) };
  }).sort((a, b) => b.open - a.open);

  const lengths = fr.slice(1).map((f, i) => stepSeconds(fr[i], f));
  const cuts = fr.slice(1).reduce((s, f, i) => s + f.at.filter((q, m) => dist(q, fr[i].at[m]) >= 2).length, 0);
  const hand = fr.slice(1).some((f, i) => f.ball === finisher && f.ball !== fr[i].ball && dist(f.at[f.ball], f.at[fr[i].ball]) <= HAND);
  const elbows = [3, 4].every(i => p.start[i] && Math.abs(Math.abs(p.start[i][0]) - 2.6) <= 1 && p.start[i][1] >= 4.8 && p.start[i][1] <= 7.2);
  const base: PlayType = shot === 'post' ? 'post' : hand ? 'handoff' : direct ? (elbows ? 'horns' : 'pickAndRoll')
    : ownScreens ? (shot === 'rim' ? 'flex' : 'offScreen') : received ? 'cutsMotion' : run >= 3 && shot === 'rim' ? 'drive' : 'isolation';

  return {
    base, finisher, spot, shot, passer, others, space, edge, risk,
    moves: Math.min(20, passes + uses.length + cuts), seconds: Math.round((2.5 + lengths.reduce((s, x) => s + x, 0)) * 10) / 10,
    zone, direct, crash: inside,
    quality: clamp((edge - 0.45) * 1.2 + (space - 0.62) * 0.9, -1, 1),
    why: { screens: ownScreens, hand, roll, kick, cut, passes, side, decoy, clear, near, inside, outside, pairs },
  };
}

/** Puntos de acierto que suma (o resta) la jugada bien hecha. Una corriente no regala nada; una buena y trabajada, hasta 6 */
export const playGain = (quality: number, known: number) => (quality >= 0 ? 0.06 * quality * (0.4 + 0.6 * known) : 0.07 * quality);
/**
 * Veces que el que tiene que terminar queda de verdad libre. Cerca del aro nadie tira solo porque lo diga el dibujo: hace falta
 * ventaja y sitio; un tiro de media distancia se encuentra casi siempre.
 */
export const freeChance = (r: Pick<PlayRead, 'edge' | 'space' | 'shot'>) => clamp(r.shot === 'rim' ? 0.26 + 0.68 * r.edge + 0.3 * (r.space - 0.6)
  : r.shot === 'three' ? 0.46 + 0.5 * r.edge + 0.15 * (r.space - 0.6) : r.shot === 'post' ? 0.6 + 0.25 * r.edge + 0.2 * (r.space - 0.6) : 0.74 + 0.15 * r.edge, 0.12, 0.92);
/** Veces que sale como está dibujada: depende de cuánto se haya entrenado y de lo complicada que sea */
export const cleanChance = (r: Pick<PlayRead, 'risk' | 'moves'>, known: number) =>
  clamp(0.52 + 0.42 * known - 0.2 * r.risk - 0.012 * Math.max(0, r.moves - 6), 0.28, 0.93);

// ---------- Sitios con nombre ----------
export const SPOTS: { key: string; label: string; at: Spot }[] = [
  { key: 'esq-i', label: 'Esquina izquierda', at: [-6.95, 1.4] }, { key: 'esq-d', label: 'Esquina derecha', at: [6.95, 1.4] },
  { key: 'ala-i', label: 'Ala izquierda', at: [-5.7, 5.7] }, { key: 'ala-d', label: 'Ala derecha', at: [5.7, 5.7] },
  { key: 'fro-i', label: 'Frontal izquierdo', at: [-3.2, 8] }, { key: 'fro-d', label: 'Frontal derecho', at: [3.2, 8] },
  { key: 'fro', label: 'Frontal', at: [0, 8.8] },
  { key: 'cod-i', label: 'Codo izquierdo', at: [-2.5, 5.9] }, { key: 'cod-d', label: 'Codo derecho', at: [2.5, 5.9] },
  { key: 'tl', label: 'Línea de tiros libres', at: [0, 5.8] },
  { key: 'pos-i', label: 'Poste bajo izquierdo', at: [-2.8, 2.6] }, { key: 'pos-d', label: 'Poste bajo derecho', at: [2.8, 2.6] },
  { key: 'med-i', label: 'Media distancia izquierda', at: [-4.6, 3.6] }, { key: 'med-d', label: 'Media distancia derecha', at: [4.6, 3.6] },
  { key: 'aro', label: 'Bajo el aro', at: [0.8, 2.2] }, { key: 'mitad', label: 'Cerca del medio campo', at: [0, 10.6] },
];

/** Nombre de la zona de la pista, para contar la jugada con palabras */
export function areaName(s: Spot): string {
  const [x, y] = s, hand = x < 0 ? 'izquierda' : 'derecha', handM = x < 0 ? 'izquierdo' : 'derecho';
  if (rimDist(s) <= 2) return 'debajo del aro';
  if (isThree(s)) {
    if (y <= 3.4) return `la esquina ${hand}`;
    if (y >= 10) return 'el medio campo';
    return Math.abs(x) <= 1.6 ? 'el frontal' : Math.abs(x) <= 4.4 ? `el frontal ${handM}` : `el ala ${hand}`;
  }
  if (Math.abs(x) <= 1.5 && y >= 4.6) return 'el tiro libre';
  if (Math.abs(x) <= 3.6 && y >= 4.6) return `el codo ${handM}`;
  if (Math.abs(x) <= 2.45) return 'la zona';
  if (Math.abs(x) <= 4.2 && y <= 4.2) return `el poste bajo ${handM}`;
  return `la media distancia ${hand}`;
}
/** «a el frontal» → «al frontal» */
const toArea = (s: Spot) => { const a = areaName(s); return a.startsWith('el ') ? 'al ' + a.slice(3) : a.startsWith('debajo') ? 'hasta ' + a : 'a ' + a; };
const inArea = (s: Spot) => { const a = areaName(s); return a.startsWith('debajo') ? a : 'en ' + a; };

export const SHOT_LABEL: Record<ShotType, string> = { rim: 'una canasta cerca del aro', post: 'un tiro al poste', mid: 'un tiro de media distancia', three: 'un triple' };

/** Cada paso contado con palabras: es la versión del dibujo para quien no lo ve y el texto que acompaña a la animación */
export function describePlay(p: Pick<BoardPlay, 'start' | 'ball' | 'steps'>, names: string[]): string[][] {
  const n = (i: number) => names[i] ?? `Puesto ${i + 1}`;
  return actionsOf(p).map(list => list.flatMap((a): string | string[] => {
    switch (a.k) {
      case 'bloqueo': return `${n(a.who)} bloquea a ${n(a.for)}${a.ball ? ', que lleva el balón' : ''}.`;
      case 'salida': {
        const all = list.filter(x => x.k === 'salida' && x.who === a.who) as typeof a[];
        if (all[0] !== a) return [];
        return all.length > 1 ? `${n(a.who)} sale de los bloqueos de ${n(all[0].by)} y ${n(all[1].by)}.` : `${n(a.who)} sale del bloqueo de ${n(a.by)}.`;
      }
      case 'bote': return `${n(a.who)} bota ${toArea(a.to)}.`;
      case 'corte': return a.how === 'aro' ? `${n(a.who)} corta al aro.` : a.how === 'fuera' ? `${n(a.who)} se abre ${toArea(a.to)}.`
        : areaName(a.from) === areaName(a.to) ? `${n(a.who)} se recoloca ${inArea(a.to)}.` : `${n(a.who)} va ${toArea(a.to)}.`;
      case 'mano': return `${n(a.who)} entrega en mano a ${n(a.to)}.`;
      case 'pase': return `Pase de ${n(a.who)} a ${n(a.to)}.`;
    }
  }));
}

// ---------- Lo que ve el segundo entrenador ----------
/** Lo que hace falta saber de cada uno de los cinco, en la escala 1–20 que ve el usuario */
export interface BoardFive { name: string; three: number; mid: number; finishing: number; post: number; passing: number; handling: number; strength: number }
export interface BoardNote { good: boolean; text: string }

const skillFor = (f: BoardFive, s: ShotType) => (s === 'three' ? f.three : s === 'mid' ? f.mid : s === 'post' ? f.post : f.finishing);
const SKILL_LABEL: Record<ShotType, string> = { three: 'tiro de tres', mid: 'media distancia', post: 'poste', rim: 'finalización' };

/** Consejos concretos sobre la jugada y sobre los cinco que la harían, de más a menos importantes */
export function boardNotes(p: Pick<BoardPlay, 'start' | 'ball' | 'steps'>, five: BoardFive[]): BoardNote[] {
  if (!p.steps.length) return [{ good: false, text: 'Aún no pasa nada: añade un paso y mueve a alguien.' }];
  const r = readPlay(p), w = r.why, out: (BoardNote & { v: number })[] = [];
  const add = (good: boolean, v: number, text: string) => out.push({ good, v, text });
  const who = five[r.finisher], best = five.map((f, i) => ({ i, f, v: skillFor(f, r.shot) })).sort((a, b) => b.v - a.v)[0];
  const mine = skillFor(who, r.shot), skill = SKILL_LABEL[r.shot];
  // El que termina
  if (mine >= 14) add(true, 5, `${who.name} termina con lo que mejor hace: ${mine} en ${skill}.`);
  else if (best.i !== r.finisher && best.v >= mine + 3 && r.shot !== 'rim') add(false, 6, `${who.name} tiene ${mine} en ${skill} y ${best.f.name}, ${best.v}: prueba a que termine ${best.f.name}.`);
  else if (mine <= 9) add(false, 5, `${who.name} solo tiene ${mine} en ${skill}: busca otro final para él.`);
  // De dónde sale la ventaja
  if (w.roll) add(true, 4, `${who.name} bloquea y continúa: su defensor llega tarde.`);
  else if (w.screens > 1) add(true, 4, `${who.name} sale de dos bloqueos: difícil seguirle.`);
  else if (w.hand && w.screens) add(true, 3.4, `La entrega en mano hace de bloqueo: ${who.name} sale con ventaja.`);
  else if (w.screens === 1) add(true, 3.4, `El bloqueo le da a ${who.name} el metro que necesita para tirar.`);
  else if (w.kick) add(true, 4, 'La penetración atrae a la defensa y el pase fuera encuentra el tiro.');
  else if (w.cut) add(true, 3.2, `${who.name} corta por sorpresa hacia el aro.`);
  else if (r.edge < 0.3) add(false, 5.5, w.passes ? `Nada le quita el defensor a ${who.name}: añade un bloqueo antes del tiro.` : `Es un uno contra uno: sin bloqueos ni pases, la defensa solo tiene que aguantar a ${who.name}.`);
  // Espacios
  if (w.near) add(false, 5.2, `Hay ${w.near === 1 ? 'un compañero pegado' : `${w.near} compañeros pegados`} a ${who.name} cuando tira: su defensor puede ayudar.`);
  else if (w.inside >= 2) add(false, 4.8, `Hay ${w.inside} compañeros debajo del aro: la zona está llena.`);
  else if (w.outside >= 3) add(true, 2.6, 'Los demás abren el campo: ayudar deja un triple librado.');
  else if (w.outside <= 1) add(false, 4.2, `${w.outside ? 'Solo un compañero' : 'Ningún compañero'} espera en la línea de tres: la defensa se puede cerrar.`);
  if (w.pairs.length && !w.near) add(false, 3.6, `${five[w.pairs[0][0]].name} y ${five[w.pairs[0][1]].name} acaban juntos: un defensor vale para los dos.`);
  // Tiradores que no lo son
  const cold = r.others.filter(o => o.shot === 'three' && five[o.slot].three <= 7);
  if (cold.length >= 2) add(false, 3.4, `${five[cold[0].slot].name} y ${five[cold[1].slot].name} esperan en la línea de tres y no tiran bien: sus defensores ayudarán.`);
  // Pases y riesgo
  if (r.passer !== null && five[r.passer].passing <= 8) add(false, 3.8, `El último pase lo da ${five[r.passer].name}, que tiene ${five[r.passer].passing} en pase.`);
  else if (r.passer !== null && five[r.passer].passing >= 14) add(true, 2.2, `El último pase lo da ${five[r.passer].name}, que tiene ${five[r.passer].passing} en pase.`);
  if (r.risk >= 0.45) add(false, 4.4, 'Hay muchos pases o alguno muy largo: se perderán más balones.');
  if (r.moves >= 12) add(false, 3, 'Es una jugada larga: tardarán en aprenderla.');
  if (r.zone >= 0.35) add(true, 2.4, 'También sirve contra una zona: mueve el balón y ocupa las esquinas.');
  else if (r.zone <= -0.35) add(false, 1.8, 'Contra una zona pierde casi todo su efecto.');
  if (r.crash === 0 && r.shot === 'three') add(false, 1.6, 'Nadie va al rebote ofensivo, pero estaréis bien colocados para volver a defender.');
  return out.sort((a, b) => b.v - a.v).slice(0, 4).map(({ good, text }) => ({ good, text }));
}

/** Palabra para cada barra de la valoración */
export const gradeWord = (v: number, kind: 'edge' | 'space' | 'risk') =>
  kind === 'edge' ? (v >= 0.62 ? 'muy buena' : v >= 0.45 ? 'buena' : v >= 0.28 ? 'justa' : 'poca')
    : kind === 'space' ? (v >= 0.75 ? 'mucho' : v >= 0.55 ? 'suficiente' : v >= 0.35 ? 'justo' : 'poco')
      : v >= 0.45 ? 'alto' : v >= 0.28 ? 'medio' : 'bajo';

// ---------- Parecido entre dos versiones ----------
/** Cuánto se parece una jugada a otra versión suya (0–1): lo que se conserva de lo aprendido al cambiarla */
export function similarity(a: Pick<BoardPlay, 'start' | 'ball' | 'steps'>, b: Pick<BoardPlay, 'start' | 'ball' | 'steps'>): number {
  const fa = framesOf(a), fb = framesOf(b), n = Math.max(fa.length, fb.length);
  let move = 0, balls = 0;
  for (let k = 0; k < n; k++) {
    const x = fa[Math.min(k, fa.length - 1)], y = fb[Math.min(k, fb.length - 1)];
    move += x.at.reduce((s, q, i) => s + Math.max(0, dist(q, y.at[i]) - 0.6), 0) / 5;
    if (x.ball !== y.ball) balls++;
  }
  return clamp(1 - (move / n) * 0.16 - (balls / n) * 0.45 - Math.abs(fa.length - fb.length) * 0.08, 0.15, 1);
}

// ---------- Validación ----------
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const spotOf = (v: unknown): Spot | null =>
  Array.isArray(v) && num(v[0]) && num(v[1])
    ? [Math.round(clamp(v[0], -LIMIT.x, LIMIT.x) * 100) / 100, Math.round(clamp(v[1], LIMIT.y0, LIMIT.y1) * 100) / 100] : null;
const slotOf = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 4 ? v as number : null);

/** Jugada válida a partir de lo que llega de fuera; null si no se puede entender */
export function cleanPlay(v: unknown): Omit<BoardPlay, 'id'> | null {
  const o = v as Partial<BoardPlay> | undefined;
  if (!o || !Array.isArray(o.start) || o.start.length !== 5) return null;
  const start = o.start.map(spotOf);
  if (start.some(s => !s)) return null;
  const ball = slotOf(o.ball) ?? 0;
  const steps: BoardStep[] = [];
  let has = ball, at = start as Spot[];
  for (const st of (Array.isArray(o.steps) ? o.steps : []).slice(0, MAX_STEPS)) {
    const to = [0, 1, 2, 3, 4].map(i => { const s = spotOf(st?.to?.[i]); return s && dist(s, at[i]) >= 0.15 ? s : null; });
    const pass = slotOf(st?.pass);
    const step: BoardStep = { to, ...(pass !== null && pass !== has ? { pass } : {}) };
    if (step.pass != null) has = step.pass;
    at = at.map((s, i) => to[i] ?? s);
    steps.push(step);
  }
  return { name: String(o.name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME), start: start as Spot[], ball, steps };
}

// ---------- Plantillas ----------
export interface PlayTemplate extends BoardPlay { text: string }
const T = (id: string, name: string, text: string, start: Spot[], ball: number, steps: BoardStep[]): PlayTemplate => ({ id, name, text, start, ball, steps });
const _ = null;

/** Las nueve jugadas del libro, dibujadas: es lo que hace el equipo cuando el motor elige cada una */
export const SYSTEM_PLAYS: Record<PlayType, PlayTemplate> = {
  pickAndRoll: T('pickAndRoll', 'Pick and roll', 'El pívot bloquea al base y continúa hacia el aro.',
    [[0, 9], [-6.95, 1.6], [6.95, 1.6], [-5.6, 6.6], [2.6, 6]], 0,
    [{ to: [_, _, _, _, [1, 8.3]] }, { to: [[3.4, 6.4], _, _, [-4.2, 7.6], [0.9, 2.5]], pass: 4 }]),
  post: T('post', 'Juego de poste', 'Balón al poste bajo: el pívot ataca de espaldas al aro.',
    [[2.8, 8.4], [-5.8, 5.6], [6.4, 4.6], [-2.4, 8.4], [-0.6, 5.4]], 0,
    [{ to: [_, _, _, _, [2.9, 2.6]], pass: 2 }, { to: [[-0.6, 8.8], [-6.9, 2.2], _, [-4.4, 7.2], _], pass: 4 }]),
  isolation: T('isolation', 'Aislamiento', 'Todos se apartan y el exterior juega uno contra uno.',
    [[-0.4, 8.6], [-6.95, 1.6], [6.95, 1.6], [-5.6, 6.4], [5.4, 6.6]], 0,
    [{ to: [[1.8, 7.6], _, _, _, _] }, { to: [[1.4, 4.6], _, _, _, [6.2, 5.2]] }]),
  offScreen: T('offScreen', 'Salida de bloqueo', 'El escolta corre la línea de fondo y sale de un bloqueo para tirar.',
    [[0.6, 8.8], [1.6, 1.2], [6.95, 2], [-3.4, 3.4], [3, 5.6]], 0,
    [{ to: [[-1.2, 8.8], [-2.6, 1.6], _, _, _] }, { to: [_, [-5.8, 5.6], _, [-1.6, 2.2], _], pass: 1 }]),
  cutsMotion: T('cutsMotion', 'Cortes', 'Balón a un lado y corte por la espalda desde el otro.',
    [[0, 8.8], [-5.8, 5.6], [5.8, 5.6], [-6.95, 1.6], [2.4, 5.6]], 0,
    [{ to: [_, _, _, _, _], pass: 1 }, { to: [[4, 7.4], _, [1.1, 2.2], _, _], pass: 2 }]),
  drive: T('drive', 'Penetración', 'El exterior ataca el aro con la pista abierta.',
    [[0.6, 8.8], [-6.95, 1.6], [6.95, 1.6], [-5.6, 6.2], [5, 7]], 0,
    [{ to: [[-1.2, 7.4], _, _, _, _] }, { to: [[0.8, 2.4], [-6.8, 2.8], _, _, _] }]),
  horns: T('horns', 'Cuernos', 'Dos bloqueadores en los codos: el base elige lado, uno continúa y el otro se abre.',
    [[0, 9.2], [-6.95, 1.6], [6.95, 1.6], [-2.6, 6.2], [2.6, 6.2]], 0,
    [{ to: [_, _, _, [-0.9, 8.4], _] }, { to: [[-3.6, 6.8], _, _, [1.5, 8.6], [1.2, 2.5]], pass: 3 }]),
  handoff: T('handoff', 'Mano a mano', 'El pívot recibe arriba y entrega en mano al tirador que llega.',
    [[3.4, 8.2], [-6.9, 2.4], [6.95, 1.6], [5.4, 6], [-2.4, 7.2]], 0,
    [{ to: [_, _, _, _, _], pass: 4 }, { to: [_, [-3.2, 8.3], _, _, _], pass: 1 }, { to: [_, [0.4, 7.6], _, _, [-0.8, 2.6]] }, { to: [_, [1.3, 3.8], _, _, _] }]),
  flex: T('flex', 'Flex', 'Bloqueo ciego en la línea de fondo y corte al aro.',
    [[2.8, 8], [-6.9, 2], [6.9, 2.2], [-2.8, 7.8], [-2.8, 2.3]], 0,
    [{ to: [_, _, _, _, _], pass: 3 }, { to: [_, [0.8, 1.9], [5.4, 6], _, _], pass: 1 }]),
};

/** Clásicos del baloncesto para empezar a dibujar */
export const CLASSICS: PlayTemplate[] = [
  T('espanol', 'Bloqueo español', 'Pick and roll central con un tercer hombre que bloquea por detrás al defensor del pívot y se abre al triple.',
    [[0, 9.2], [-6.95, 1.6], [0.2, 4.6], [6.95, 1.6], [2.8, 6.4]], 0,
    [{ to: [_, _, _, _, [1, 8.4]] }, { to: [[3.6, 6.9], _, _, _, [0.9, 5.4]] }, { to: [_, _, [-0.4, 8.6], _, [0.8, 2.2]], pass: 2 }]),
  T('cuernos', 'Cuernos con continuación', 'Dos bloqueadores en los codos: el pívot bloquea y cae al aro mientras el ala-pívot espera fuera.',
    [[0, 9.2], [-6.95, 1.6], [6.95, 1.6], [-2.6, 6.2], [2.6, 6.2]], 0,
    [{ to: [_, _, _, _, [0.9, 8.4]] }, { to: [[3.8, 6.9], _, _, [-3.4, 7.8], [0.9, 2.4]], pass: 4 }]),
  T('floppy', 'Floppy', 'El tirador sale de la línea de fondo por un doble bloqueo y recibe en el ala.',
    [[0, 8.9], [0, 1.4], [6.6, 3.2], [-3, 3.4], [-4, 4.6]], 0,
    [{ to: [[-1.6, 8.6], _, [6.95, 1.8], _, _] }, { to: [_, [-5.7, 5.9], _, [2.6, 2.4], _], pass: 1 }]),
  T('hammer', 'Hammer', 'Penetración por la línea de fondo y pase a la esquina contraria, donde un bloqueo libera al tirador.',
    [[4.6, 7.2], [-5.6, 5.8], [-0.6, 8.8], [-5.3, 3.5], [2.8, 6.2]], 0,
    [{ to: [_, _, _, _, [4.2, 6]] }, { to: [[3, 1.6], _, _, _, [3.4, 7.8]] }, { to: [_, [-6.95, 1.4], _, _, _], pass: 1 }]),
  T('ucla', 'Corte UCLA', 'El base pasa al ala y corta al aro por un bloqueo en el codo.',
    [[0, 8.8], [5.8, 5.6], [-6.95, 1.6], [-4.6, 7], [1.4, 6]], 0,
    [{ to: [_, _, _, _, _], pass: 1 }, { to: [[0.9, 2.2], _, _, [-3.2, 8], _], pass: 0 }]),
  T('mano', 'Mano a mano y triple', 'Pase al pívot, entrega en mano al tirador y triple saliendo del contacto.',
    [[3.4, 8.2], [-6.9, 2.4], [6.95, 1.6], [5.4, 6], [-2.4, 7.2]], 0,
    [{ to: [_, _, _, _, _], pass: 4 }, { to: [_, [-3.2, 8.3], _, _, _], pass: 1 }, { to: [_, [0.2, 8.6], _, _, [-0.8, 2.6]] }]),
  T('pinza', 'Penetrar y doblar', 'Bloqueo directo, el base ataca el aro y dobla el pase a la esquina.',
    [[0, 9.2], [-6.95, 1.6], [6.95, 1.6], [-5.4, 6.8], [-1.8, 6.4]], 0,
    [{ to: [_, _, _, _, [-0.9, 8.3]] }, { to: [[-2.2, 3.4], [-6.95, 2.2], _, [-4, 8], [1.6, 3]], pass: 1 }]),
  T('blanca', 'En blanco', 'Cinco abiertos y nada más: para dibujar desde cero.',
    [[0, 8.8], [-5.7, 5.7], [5.7, 5.7], [-6.95, 1.4], [6.95, 1.4]], 0, []),
];
export const templateById = (id: string): PlayTemplate | undefined => CLASSICS.find(t => t.id === id) ?? Object.values(SYSTEM_PLAYS).find(t => t.id === id);
