// Cuaderno de jugadas del entrenador: las que dibuja en la pizarra (ver engine/board.ts).
//  - Cada sistema dice cuánto se busca cada una (`ownWeights`), en la misma escala que las jugadas del libro.
//  - El equipo las aprende entrenando (sobre todo táctica) y jugándolas. Al cambiar el dibujo se conserva lo que se parezca.
//  - El cuaderno es del entrenador: si cambia de club se lo lleva, pero hay que volver a enseñarlo.
//  - Se apunta cuántas veces se juega cada una y los puntos que da, para comparar con el resto del ataque.
//  - El cuerpo técnico avisa en el buzón cuando el equipo domina una jugada o cuando una muy usada no funciona.
import { cleanPlay, readPlay, similarity, templateById, type BoardPlay, type OwnPlay } from '../engine/board.js';
import type { Tactic, TeamLine } from '../engine/types.js';
import { staffQuality } from './club.js';
import type { ClubRecord, World } from './model.js';
import { activeSystem, engineTactic, systemsOf } from './systems.js';
import { addNews, dec } from './world.js';

type Drawing = Pick<BoardPlay, 'start' | 'ball' | 'steps'>;
interface Use { season: number; n: number; clean: number; pts: number }

export interface NotebookPlay extends BoardPlay {
  /** Dominio del equipo (0–100) del dibujo que se entrenó por última vez */
  known: number;
  learned: Drawing;
  /** Aún no se ha entrenado ni jugado: se puede cambiar sin perder nada */
  fresh?: boolean;
  use: Use;
  /** Avisos ya enviados al buzón: dominada, y la última temporada en la que se avisó de que no funciona */
  mastered?: boolean;
  warned?: number;
}
export interface Notebook {
  clubId: string;
  plays: NotebookPlay[];
  next: number;
  /** Ataques del equipo sin jugada propia esta temporada, para comparar */
  rest: { season: number; n: number; pts: number };
}

export const MAX_PLAYS = 10;
/** Lo que domina el equipo una jugada recién explicada */
export const NEW_PLAY = 22;
/** Peso con el que entra una jugada nueva en el sistema (las nueve del libro suman unos 100) */
const NEW_WEIGHT = 8;

const drawingOf = (p: Drawing): Drawing => structuredClone({ start: p.start, ball: p.ball, steps: p.steps });

export function notebookOf(w: World): Notebook {
  const id = w.userClubId ?? '';
  const nb = (w.notebook ??= { clubId: id, plays: [], next: 1, rest: { season: w.season, n: 0, pts: 0 } });
  if (id && nb.clubId !== id) {
    for (const p of nb.plays) { p.known = Math.min(playKnown(p), NEW_PLAY); p.learned = drawingOf(p); delete p.mastered; }
    nb.clubId = id;
    nb.rest = { season: w.season, n: 0, pts: 0 };
  }
  return nb;
}

/** Dominio actual (0–100): lo aprendido, según lo que se parezca el dibujo de hoy al que se entrenó */
export const playKnown = (p: NotebookPlay): number => (p.fresh ? NEW_PLAY : Math.round(p.known * similarity(p.learned, p) * 10) / 10);

/** Da por bueno el dibujo de hoy: a partir de aquí se aprende este */
function settle(p: NotebookPlay): number {
  p.known = playKnown(p);
  p.learned = drawingOf(p);
  delete p.fresh;
  return p.known;
}

const find = (w: World, id: string): NotebookPlay => {
  const p = notebookOf(w).plays.find(x => x.id === id);
  if (!p) throw new Error('Esa jugada no está en tu cuaderno.');
  return p;
};

/** Jugada nueva: en blanco, de una plantilla o copiando otra del cuaderno. Entra en el sistema indicado con poco peso */
export function createPlay(w: World, from?: string, systemId?: string): NotebookPlay {
  const nb = notebookOf(w), c = w.clubs[w.userClubId!];
  if (nb.plays.length >= MAX_PLAYS) throw new Error(`En el cuaderno caben ${MAX_PLAYS} jugadas: borra alguna antes.`);
  const own = nb.plays.find(p => p.id === from);
  const src = own ?? templateById(from ?? 'blanca') ?? templateById('blanca')!;
  const names = new Set(nb.plays.map(p => p.name));
  let name = own ? own.name.replace(/ \d+$/, '') : src.id === 'blanca' ? 'Jugada' : src.name;
  if (names.has(name) || name === 'Jugada') { let n = own || name !== 'Jugada' ? 2 : 1; while (names.has(`${name} ${n}`)) n++; name = `${name} ${n}`; }
  const p: NotebookPlay = {
    id: `j${nb.next++}`, name, ...drawingOf(src), known: own ? Math.round(playKnown(own) * 0.85) : NEW_PLAY, learned: drawingOf(src),
    ...(own && !own.fresh ? {} : { fresh: true }), use: { season: w.season, n: 0, clean: 0, pts: 0 },
  };
  nb.plays.push(p);
  const s = systemsOf(c).find(x => x.id === systemId) ?? activeSystem(c);
  (s.tactic.ownWeights ??= {})[p.id] = NEW_WEIGHT;
  if (activeSystem(c).id === s.id) c.tactic = engineTactic(s);
  return p;
}

export function editPlay(w: World, id: string, input: unknown): NotebookPlay {
  const p = find(w, id), v = cleanPlay(input);
  if (!v) throw new Error('No se entiende el dibujo de la jugada.');
  Object.assign(p, { name: v.name || p.name, start: v.start, ball: v.ball, steps: v.steps });
  return p;
}

export function deletePlay(w: World, id: string): void {
  const nb = notebookOf(w), p = find(w, id), c = w.clubs[w.userClubId!];
  nb.plays = nb.plays.filter(x => x !== p);
  for (const s of systemsOf(c)) if (s.tactic.ownWeights) delete s.tactic.ownWeights[id];
  c.tactic = engineTactic(activeSystem(c));
}

const forEngine = (p: NotebookPlay, weight: number): OwnPlay =>
  ({ id: p.id, name: p.name, ...drawingOf(p), weight, known: playKnown(p) / 100 });

/** Una jugada del cuaderno lista para el motor (tiempo muerto o última posesión) */
export const playForEngine = (w: World, id: string): OwnPlay => {
  const p = find(w, id);
  if (!p.steps.length) throw new Error(`«${p.name}» está sin dibujar.`);
  return forEngine(p, 0);
};

/** Añade a la táctica las jugadas del cuaderno, con su peso en ese sistema. Solo para el equipo del usuario */
export function withPlays(w: World, clubId: string, t: Tactic): Tactic {
  if (clubId !== w.userClubId || !w.notebook) return t;
  const plays = notebookOf(w).plays.filter(p => p.steps.length);
  return plays.length ? { ...t, own: plays.map(p => forEngine(p, t.ownWeights?.[p.id] ?? 0)) } : t;
}

// ---------- Avisos ----------
const MASTERED = 70;
const linkTo = (p: NotebookPlay) => [{ label: 'Verla en la pizarra', to: `tactica/pizarra?jugada=${p.id}` }];

function tellMastered(w: World, p: NotebookPlay): void {
  if (p.known < 50) delete p.mastered;
  if (p.known < MASTERED || p.mastered) return;
  p.mastered = true;
  addNews(w, 'staff', `El equipo ya domina «${p.name}»`,
    'En los entrenamientos la hacen de memoria. Es buen momento para buscarla más o para guardarla: en un tiempo muerto o en la última posesión, el rival no se la espera.', { links: linkTo(p) });
}

/** Muy usada y con menos puntos que el resto del ataque: una vez por temporada */
function tellFailing(w: World, nb: Notebook, p: NotebookPlay): void {
  if (p.warned === w.season || p.use.n < 80 || nb.rest.n < 200) return;
  const mine = p.use.pts / p.use.n, rest = nb.rest.pts / nb.rest.n;
  if (mine > rest - 0.2) return;
  p.warned = w.season;
  addNews(w, 'staff', `«${p.name}» no está funcionando`,
    `La habéis jugado ${p.use.n} veces y da ${dec(mine, 2)} puntos por ataque, frente a ${dec(rest, 2)} en el resto. ${p.use.clean / p.use.n < 0.45
      ? 'Muchas veces no sale como está dibujada: haría falta entrenarla más o hacerla más sencilla.'
      : 'Sale como la dibujaste, pero no da ventaja: prueba a cambiar quién la termina o desde dónde.'}`, { links: linkTo(p) });
}

// ---------- Aprenderlas ----------
/** Un día de entrenamiento: `active` y `others` son los mismos puntos que reciben los sistemas */
export function learnPlays(w: World, active: number, others: number): void {
  const nb = w.notebook;
  if (!nb?.plays.length || !w.userClubId || (active <= 0 && others <= 0)) return;
  const c = w.clubs[w.userClubId], weightIn = (id: string, sys: { tactic: Tactic }) => sys.tactic.ownWeights?.[id] ?? 0;
  const act = activeSystem(c), used = nb.plays.filter(p => weightIn(p.id, act) > 0).length;
  // Con muchas jugadas a la vez, a cada una le toca menos rato
  const share = used <= 3 ? 1 : Math.sqrt(3 / used), asst = 0.7 + staffQuality(w, c.id, 'assistant') / 35;
  for (const p of notebookOf(w).plays) {
    if (!p.steps.length) continue;
    const mine = weightIn(p.id, act) > 0 ? active * share : systemsOf(c).some(s => weightIn(p.id, s) > 0) ? Math.max(others, active * 0.5) * share : active * 0.3;
    if (mine <= 0) continue;
    const known = settle(p);
    p.known = Math.round(Math.min(100, known + (1.5 * mine * asst * (1 - known / 112)) / (0.7 + readPlay(p).moves * 0.06)) * 10) / 10;
    tellMastered(w, p);
  }
}

/** Tras un partido: lo jugado se apunta y también enseña */
export function playsAfterGame(w: World, line: TeamLine): void {
  if (!w.notebook) return;
  const nb = notebookOf(w), own = Object.entries(line.own ?? {});
  if (nb.rest.season !== w.season) nb.rest = { season: w.season, n: 0, pts: 0 };
  nb.rest.n += line.possessions - own.reduce((s, [, c]) => s + c.n, 0);
  nb.rest.pts += line.pts - own.reduce((s, [, c]) => s + c.pts, 0);
  for (const [id, c] of own) {
    const p = nb.plays.find(x => x.id === id);
    if (!p) continue;
    if (p.use.season !== w.season) p.use = { season: w.season, n: 0, clean: 0, pts: 0 };
    p.use.n += c.n; p.use.clean += c.clean; p.use.pts += c.pts;
    const known = settle(p);
    p.known = Math.round(Math.min(100, known + Math.min(4, c.n * 0.3) * (1 - known / 112)) * 10) / 10;
    tellMastered(w, p);
    tellFailing(w, nb, p);
  }
}

/** En verano se olvida algo */
export function summerPlays(w: World): void {
  for (const p of w.notebook?.plays ?? []) if (!p.fresh) p.known = Math.round(Math.max(NEW_PLAY, settle(p) * 0.82) * 10) / 10;
}
