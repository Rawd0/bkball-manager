// Escena 2D del partido: coloca a los diez jugadores y el balón, anima cada jugada y la pinta en un canvas.
// Las medidas van en metros (pista FIBA de 28 × 15). Es una representación: el resultado lo decide el simulador.

import { framesOf, stepSeconds, type BoardPlay } from '../../../../src/engine/board';

export type DefenseScheme = 'individual' | 'zona23' | 'zona32' | 'zona131';
export interface EventDetail {
  k: 'shot' | 'ft' | 'reb' | 'to' | 'foul' | 'sub' | 'timeout' | 'injury' | 'swap' | 'bench';
  /** Jugada de la pizarra que ha salido como estaba dibujada */
  own?: string;
  p?: string; a?: string; o?: string; play?: string; shot?: 'rim' | 'post' | 'mid' | 'three';
  x?: number; y?: number; made?: boolean; pts?: number; dunk?: boolean; blocked?: boolean; and1?: boolean; n?: [number, number]; s?: string; off?: boolean;
}
export interface CourtEvent { period: number; clock: number; teamId: string; text: string; score: [number, number]; d?: EventDetail; m?: number }
export interface CourtPerson { id: string; name: string; dorsal?: number | null; energy?: number }
export interface CourtTeam { id: string; short: string; color: string; people: CourtPerson[]; scheme?: DefenseScheme; fullCourt?: boolean }
/** Los cinco de cada equipo, ordenados por puesto (base … pívot) */
export type Lineups = [string[], string[]];

type P = [number, number];
interface Key { t: number; x: number; y: number; z?: number; arc?: number }
interface Actor { id: string; side: 0 | 1; x: number; y: number; keys: Key[]; from: P; leaving?: number; enter?: number }
interface Float { text: string; x: number; y: number; at: number; life: number; color: string; big?: boolean }
interface Ring { x: number; y: number; at: number; life: number; color: string }

const LEN = 28, WID = 15, RIM = 1.575;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------- Formaciones: [lateral, fondo] desde el aro que se ataca, por puesto; posición inicial y final de cada sistema ----------
const CARRY: P[] = [[0, 12.4], [-5.6, 10.8], [5.6, 10.8], [-2.6, 9.6], [2.6, 10.2]];
const SETS: Record<string, { a: P[]; b: P[] }> = {
  pickAndRoll: { a: [[0.6, 9.4], [-6.8, 1.6], [6.9, 1.6], [-5.6, 7.2], [1.9, 8.2]], b: [[2.9, 6.6], [-6.8, 1.8], [6.9, 1.8], [-5.2, 7.4], [0.6, 2.6]] },
  post: { a: [[4.8, 7.6], [-5.8, 6.4], [6.9, 1.8], [-1.2, 8.6], [2.6, 3.4]], b: [[5.4, 6.8], [-6.2, 4.5], [6.6, 2.4], [-2.6, 7.8], [2.2, 2.3]] },
  isolation: { a: [[0, 9.2], [-6.7, 2], [6.8, 2], [-5.6, 7], [5.4, 7.2]], b: [[1.8, 6.4], [-6.7, 2.2], [6.8, 2.2], [-5.8, 6.6], [5.7, 6.8]] },
  offScreen: { a: [[0.4, 9.4], [0.4, 1.2], [6.6, 3.2], [-3.4, 4.2], [3.2, 4.4]], b: [[0.4, 8.8], [-5.9, 5.6], [6.4, 5.6], [-3.9, 3.9], [2.4, 3.2]] },
  cutsMotion: { a: [[0, 9], [-5.8, 6.4], [5.8, 6.4], [-6.4, 1.8], [2.4, 5.4]], b: [[-2.4, 8.4], [0.4, 2.2], [6.6, 1.9], [-5.6, 6], [3.6, 6.2]] },
  drive: { a: [[1.4, 9], [-6.7, 2], [6.8, 2], [-5.4, 6.8], [4.8, 7.4]], b: [[1.2, 3.2], [-6.6, 3], [6.7, 3], [-5.6, 6.4], [4.2, 6.4]] },
  horns: { a: [[0, 9.6], [-6.8, 1.6], [6.9, 1.6], [-2.5, 5.9], [2.5, 5.9]], b: [[-2.6, 7.2], [-6.4, 3.4], [6.6, 3.2], [-0.8, 3.2], [3.6, 7]] },
  handoff: { a: [[2.4, 9.2], [-6.4, 4], [6.8, 2], [4.8, 6.4], [-2.8, 7.4]], b: [[4.4, 8.4], [-1.4, 7], [6.7, 2.4], [5.6, 5.2], [-1.2, 3]] },
  flex: { a: [[2.6, 8.6], [-6.6, 1.6], [6.6, 1.8], [-2.4, 6.2], [2.6, 2.6]], b: [[-2.4, 8.6], [0.8, 2.2], [6.4, 2.2], [2.6, 6.4], [-1.4, 4.2]] },
  transition: { a: [[0, 11.6], [-6, 9.6], [6, 9.2], [-2.6, 8.4], [2.4, 11]], b: [[1, 6.5], [-5.6, 3.6], [5.6, 3.4], [-1.6, 4.8], [2.6, 7]] },
};
const FT_OFF: P[] = [[0, 5.8], [-3.1, 9.2], [3.1, 9.2], [-2.75, 3.3], [2.75, 3.3]];
const FT_DEF: P[] = [[0.9, 8.4], [-2.75, 4.7], [2.75, 4.7], [-2.75, 2.1], [2.75, 2.1]];
const ZONES: Record<Exclude<DefenseScheme, 'individual'>, P[]> = {
  zona23: [[-2.4, 6.4], [2.4, 6.4], [-4.9, 3], [4.9, 3], [0, 2.3]],
  zona32: [[0, 7.3], [-4.3, 6], [4.3, 6], [-2.7, 2.7], [2.7, 2.7]],
  zona131: [[0, 7.7], [-4.8, 4.9], [4.8, 4.9], [0, 4.7], [0, 1.9]],
};

const inkOn = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 150 ? '#17202b' : '#ffffff';
};
const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const far = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
/** Colores demasiado parecidos: el visitante juega de blanco con el borde de su color */
export const colorsClash = (a: string, b: string) => far(a, b) < 95;
export const lastName = (n: string) => { const w = n.split(' ').filter(Boolean); return w.length > 1 ? w.slice(1).filter(x => !/^(Jr\.?|II|III)$/.test(x)).slice(-1)[0] ?? w[1] : n; };

/** Equipo que ataca en la jugada (un tapón o una falta los firma el que defiende) */
function offenseOf(e: CourtEvent, home: string): 0 | 1 | null {
  const own: 0 | 1 = e.teamId === home ? 0 : 1;
  const d = e.d;
  if (!d) return null;
  if (d.k === 'shot') return d.blocked ? (1 - own) as 0 | 1 : own;
  if (d.k === 'ft' || d.k === 'to') return own;
  if (d.k === 'foul') return d.off ? own : (1 - own) as 0 | 1;
  return null;
}

export class CourtScene {
  private teams: [CourtTeam, CourtTeam];
  private people = new Map<string, CourtPerson>();
  private actors = new Map<string, Actor>();
  private lineups: Lineups = [[], []];
  private ball = { x: 14, y: 7.5, z: 0, keys: [] as Key[], from: [14, 7.5, 0] as [number, number, number] };
  private holder: string | null = null;
  private floats: Float[] = [];
  private rings: Ring[] = [];
  private spotlight = new Set<string>();
  private offense: 0 | 1 = 0;
  private period = 1;
  private start = 0;
  private until = 0;
  private lastFrame = 0;
  private cam = 14;
  private floor: HTMLCanvasElement | null = null;
  private floorKey = '';
  private flip = 1;
  private netAt = { t: -9999, side: 0 };
  private font = 'sans-serif';
  private setFt = false;

  constructor(home: CourtTeam, away: CourtTeam) { this.teams = [home, away]; this.setTeams(home, away); }

  setTeams(home: CourtTeam, away: CourtTeam) {
    this.teams = [home, away];
    for (const t of this.teams) for (const p of t.people) this.people.set(p.id, p);
  }
  setFont(f: string) { this.font = f; }
  /** Dibujo de las jugadas de la pizarra: cuando sale una, los cinco se mueven como en ella */
  setDrawn(d: Record<string, BoardPlay>) { this.drawn = d; }
  private drawn: Record<string, BoardPlay> = {};
  private clash() { return colorsClash(this.teams[0].color, this.teams[1].color); }

  /** ¿Ataca hacia la derecha? El local, en la primera parte; después se cambia de campo */
  private right(side: 0 | 1) { return (side === 0) === (this.period <= 2); }
  private world(side: 0 | 1, p: P): P {
    const [l, d] = p;
    return this.right(side) ? [LEN - d, WID / 2 + l] : [d, WID / 2 - l];
  }
  private hoop(side: 0 | 1): P { return this.world(side, [0, RIM]); }

  // ---------- Quintetos ----------
  setLineups(next: Lineups, now: number, animate = true) {
    for (const s of [0, 1] as const) {
      const gone = this.lineups[s].filter(id => !next[s].includes(id));
      const benchY = WID + 1.05;
      for (const id of gone) {
        const a = this.actors.get(id);
        if (!a) continue;
        if (animate) { a.leaving = now; a.from = [a.x, a.y]; a.keys = [{ t: now + 520, x: s === 0 ? 7 : 21, y: benchY }]; } else this.actors.delete(id);
      }
      next[s].forEach((id, i) => {
        if (this.actors.has(id) && !this.actors.get(id)!.leaving) return;
        const old = gone.length ? this.actors.get(gone[0]) : undefined;
        const home = old ? [old.from[0], old.from[1]] as P : this.world(s, s === this.offense ? CARRY[i] : [CARRY[i][0] * 0.6, CARRY[i][1] - 3]);
        const a: Actor = { id, side: s, x: animate ? (s === 0 ? 7 : 21) : home[0], y: animate ? benchY : home[1], keys: [], from: [0, 0], enter: now };
        a.from = [a.x, a.y];
        if (animate) a.keys = [{ t: now + 520, x: home[0], y: home[1] }];
        this.actors.set(id, a);
      });
    }
    this.lineups = [[...next[0]], [...next[1]]];
  }

  private slot(id: string | undefined): number { if (!id) return -1; const i = this.lineups[0].indexOf(id); return i >= 0 ? i : this.lineups[1].indexOf(id); }
  private go(id: string, t: number, p: P) { this.actors.get(id)?.keys.push({ t, x: p[0], y: p[1] }); }
  private ballTo(t: number, p: P, z = 1, arc = 0) { this.ball.keys.push({ t, x: p[0], y: p[1], z, arc }); }

  private reset(now: number) {
    for (const a of this.actors.values()) if (!a.leaving && !(a.enter && now - a.enter < 520)) { a.from = [a.x, a.y]; a.keys = []; }
    this.ball.from = [this.ball.x, this.ball.y, this.ball.z];
    this.ball.keys = [];
    this.holder = null;
    this.spotlight.clear();
    this.floats = this.floats.filter(f => f.life < 1e8);
    this.start = now;
    this.setFt = false;
  }

  /** Milisegundos desde el principio de la última jugada hasta que se sabe cómo acaba */
  reveal = 0;

  /** Prepara la animación de una jugada y devuelve lo que dura (ms). `scale`: 1 = inmersivo, menos = más rápido */
  play(e: CourtEvent, now: number, scale = 1): number {
    const d = e.d;
    this.period = e.period;
    const off = offenseOf(e, this.teams[0].id);
    const newPossession = off !== null && off !== this.offense;
    if (off !== null) this.offense = off;
    const T = (ms: number) => now + ms * scale;
    const ours = this.lineups[this.offense];
    this.clearShot();
    this.reset(now);
    const color = (side: 0 | 1) => this.teams[side].color;
    const evSide: 0 | 1 = e.teamId === this.teams[0].id ? 0 : 1;
    let total = 700;
    this.reveal = 0;
    if (!d) { this.until = T(total); return total * scale; }
    if (d.p) this.spotlight.add(d.p);

    const w = (p: P) => this.world(this.offense, [p[0] * this.flip, p[1]]);
    switch (d.k) {
      case 'shot': {
        this.flip = ((e.clock * 7 + e.period * 3 + ours.length) % 2) ? 1 : -1;
        const spot: P = [d.x ?? 0, d.y ?? 3];
        // La jugada se monta hacia el lado del tiro
        if (Math.abs(spot[0]) > 1.5) this.flip = 1;
        const shooter = this.slot(d.p), passer = this.slot(d.a);
        const quick = d.play === 'putback' || (!newPossession && d.play !== 'transition');
        const set = SETS[d.play ?? ''] ?? SETS.pickAndRoll;
        const drawn = d.own ? this.drawn[d.own] : undefined;
        const t1 = d.play === 'putback' ? 0 : quick ? 550 : d.play === 'transition' ? 650 : 1150;
        const t2 = drawn ? this.runDrawn(drawn, shooter, spot, T, quick) : d.play === 'putback' ? 260 : t1 + (d.play === 'transition' ? 800 : 1450);
        const fly = d.dunk ? 200 : { rim: 340, post: 460, mid: 640, three: 820 }[d.shot ?? 'rim'];
        const target = this.world(this.offense, spot);
        if (!drawn) ours.forEach((id, i) => {
          if (d.play === 'putback') { if (i === shooter) this.go(id, T(t2), target); return; }
          this.go(id, T(t1), w(set.a[i]));
          let end = w(set.b[i]);
          if (i === shooter) end = target;
          else {
            // Nadie se queda encima del que tira
            const dx = end[0] - target[0], dy = end[1] - target[1], dist = Math.hypot(dx, dy) || 1;
            if (dist < 1.7) end = [target[0] + (dx / dist) * 1.9, target[1] + (dy / dist) * 1.9];
          }
          this.go(id, T(i === shooter && d.dunk ? t2 + 120 : t2), end);
        });
        // Balón: sube el base, pasa por el asistente y llega al que tira
        if (drawn) { /* el recorrido del balón ya lo pone el dibujo */ }
        else if (d.play !== 'putback') {
          const first = 0;
          const chain = [first, ...(passer >= 0 && passer !== first ? [passer] : []), shooter].filter((x, i, l) => x >= 0 && x !== l[i - 1]);
          this.route = chain.map((s, i) => ({ id: ours[s], t: i === 0 ? T(Math.min(t1 * 0.35, 350)) : i === chain.length - 1 ? T(chain.length === 1 ? t1 : t2 - 330) : T(t1 + (t2 - t1) * 0.38) }));
        } else this.route = [{ id: d.p!, t: now }];
        const hoop = this.hoop(this.offense);
        if (d.blocked) {
          this.shotAt = { t: T(t2), end: T(t2 + fly * 0.45), arc: 1.2, to: [lerp(target[0], hoop[0], 0.35), lerp(target[1], hoop[1], 0.35)] };
          if (d.a) this.spotlight.add(d.a);
          this.floats.push({ text: 'TAPÓN', x: target[0], y: target[1] - 1.2, at: T(t2 + fly * 0.45), life: 900 * scale + 300, color: color((1 - this.offense) as 0 | 1), big: true });
          this.loose = [lerp(target[0], hoop[0], -0.35) + 0.8, lerp(target[1], hoop[1], -0.35)];
          total = t2 + 700;
          this.reveal = (t2 + fly * 0.45) * scale;
        } else {
          this.shotAt = { t: T(t2 + (d.dunk ? 120 : 0)), end: T(t2 + fly + (d.dunk ? 120 : 0)), arc: d.dunk ? 0.2 : { rim: 1.1, post: 1.7, mid: 2.6, three: 3.6 }[d.shot ?? 'rim'], to: hoop };
          const at = T(t2 + fly + (d.dunk ? 120 : 0));
          this.reveal = at - now;
          if (d.made) {
            this.netAt = { t: at, side: this.offense };
            this.rings.push({ x: hoop[0], y: hoop[1], at, life: 600 * scale + 200, color: color(this.offense) });
            this.floats.push({ text: d.dunk ? '¡MATE!' : d.and1 ? `+${d.pts} y falta` : `+${d.pts}`, x: hoop[0] + (this.right(this.offense) ? -1.7 : 1.7), y: hoop[1] - 1, at, life: 1000 * scale + 350, color: color(this.offense), big: true });
            if (d.a) this.spotlight.add(d.a);
            this.loose = [hoop[0], hoop[1] + 0.2];
            total = t2 + fly + 620;
          } else {
            const a = ((e.clock * 37 + (d.x ?? 0) * 11) % 7) / 7 * Math.PI - Math.PI / 2;
            const back = d.shot === 'three' ? 2.7 : 1.7;
            this.loose = [hoop[0] + (this.right(this.offense) ? -1 : 1) * Math.cos(a) * back, hoop[1] + Math.sin(a) * back];
            total = t2 + fly + 330;
          }
        }
        this.until = T(total);
        break;
      }
      case 'reb': {
        const side: 0 | 1 = evSide;
        const at = this.loose ?? this.hoop(this.offense);
        if (d.p) { this.go(d.p, T(330), at); this.route = [{ id: d.p, t: T(330) }]; }
        this.floats.push({ text: d.off ? 'Rebote ofensivo' : 'Rebote', x: at[0], y: at[1] - 1.1, at: T(300), life: 600 * scale + 200, color: color(side) });
        total = 620;
        break;
      }
      case 'to': {
        const set = SETS.cutsMotion;
        const t1 = newPossession ? 1050 : 450;
        ours.forEach((id, i) => this.go(id, T(t1), w(set.a[i])));
        const p = this.actors.get(d.p ?? '');
        this.route = [{ id: d.p ?? ours[0], t: T(Math.min(400, t1 * 0.5)) }];
        if (d.a) {
          this.route.push({ id: d.a, t: T(t1 + 380) });
          this.spotlight.add(d.a);
          const slot = Math.max(0, this.slot(d.p));
          const spot = w(set.a[slot]);
          this.steal = { id: d.a, t: T(t1 + 380), x: spot[0], y: spot[1] };
          this.floats.push({ text: 'ROBO', x: spot[0], y: spot[1] - 1.1, at: T(t1 + 380), life: 900 * scale + 250, color: color((1 - this.offense) as 0 | 1), big: true });
        } else if (p) this.floats.push({ text: 'Pérdida', x: w(set.a[Math.max(0, this.slot(d.p))])[0], y: w(set.a[Math.max(0, this.slot(d.p))])[1] - 1.1, at: T(t1 + 200), life: 800 * scale + 250, color: '#b4413a' });
        total = t1 + 900;
        this.reveal = (t1 + 380) * scale;
        break;
      }
      case 'foul': {
        if (newPossession && !d.off) { ours.forEach((id, i) => this.go(id, T(900), w(SETS.isolation.a[i]))); this.route = [{ id: ours[0], t: T(300) }, ...(d.o ? [{ id: d.o, t: T(700) }] : [])]; }
        else if (d.o) this.route = [{ id: d.o, t: now }];
        const who = this.actors.get(d.p ?? '');
        if (d.o) this.spotlight.add(d.o);
        const at = newPossession ? 900 : 120;
        this.floats.push({ text: 'FALTA', x: who?.x ?? 14, y: (who?.y ?? 7.5) - 1.1, at: T(at), life: 700 * scale + 250, color: '#b4413a', big: true });
        this.whistle = { id: d.p ?? '', at: T(at) };
        total = at + 650;
        this.reveal = at * scale;
        break;
      }
      case 'ft': {
        this.setFt = true;
        const order = [d.p!, ...ours.filter(id => id !== d.p)];
        order.forEach((id, i) => this.go(id, T(480), w(FT_OFF[i])));
        const rival = this.lineups[1 - this.offense];
        rival.forEach((id, i) => this.go(id, T(480), w(FT_DEF[i])));
        const [made, n] = d.n ?? [0, 1];
        const hoop = this.hoop(this.offense), line = w(FT_OFF[0]);
        this.ballTo(T(420), line, 1);
        for (let i = 0; i < n; i++) {
          const ok = d.s ? d.s[i] === '1' : i >= n - made;
          const t0 = 620 + i * 620;
          this.ballTo(T(t0), line, 1.8);
          this.ballTo(T(t0 + 380), hoop, ok ? 2.6 : 3.2, 2.2);
          if (ok) { this.floats.push({ text: '+1', x: hoop[0] + (this.right(this.offense) ? -1.4 : 1.4), y: hoop[1] - 0.9, at: T(t0 + 380), life: 500 * scale + 200, color: color(this.offense) }); }
          this.ballTo(T(t0 + 560), ok ? [hoop[0], hoop[1]] : [hoop[0] + (this.right(this.offense) ? -1.5 : 1.5), hoop[1] + 0.8], 0.4);
        }
        this.loose = [hoop[0] + (this.right(this.offense) ? -1.5 : 1.5), hoop[1] + 0.8];
        total = 640 + n * 620;
        this.reveal = (total - 240) * scale;
        break;
      }
      case 'timeout': {
        for (const s of [0, 1] as const) this.lineups[s].forEach((id, i) => this.go(id, T(520), [(s === 0 ? 5.2 : 19.2) + i * 0.95, WID - 1.3 - (i % 2) * 0.9]));
        this.floats.push({ text: 'TIEMPO MUERTO', x: evSide === 0 ? 7 : 21, y: WID - 4, at: T(120), life: 900 * scale + 300, color: color(evSide), big: true });
        total = 1100;
        break;
      }
      case 'injury': {
        const who = this.actors.get(d.p ?? '');
        this.floats.push({ text: '✚ Lesión', x: who?.x ?? 14, y: (who?.y ?? 7.5) - 1.1, at: T(50), life: 1300 * scale + 300, color: '#b4413a', big: true });
        total = 1300;
        break;
      }
      case 'bench': {
        this.floats.push({ text: 'Banquillo', x: evSide === 0 ? 7 : 21, y: WID - 1.2, at: T(20), life: 700 * scale + 300, color: color(evSide) });
        total = 700;
        break;
      }
      default: total = 520;
    }
    if (d.k !== 'shot') this.until = T(total);
    return total * scale;
  }

  /** Los cinco siguen el dibujo paso a paso. Devuelve cuándo se tira (ms sin escalar) */
  private runDrawn(p: BoardPlay, shooter: number, spot: P, T: (ms: number) => number, quick: boolean): number {
    this.flip = 1;
    const ours = this.lineups[this.offense], fr = framesOf(p), last = fr.length - 1, w = (q: P) => this.world(this.offense, q);
    let t = quick ? 650 : 1100;
    ours.forEach((id, i) => this.go(id, T(t), w(fr[0].at[i])));
    this.route = [{ id: ours[fr[0].ball], t: T(Math.min(350, t * 0.35)) }];
    for (let k = 1; k <= last; k++) {
      t += clamp(stepSeconds(fr[k - 1], fr[k]) * 520, 420, 950);
      const end = k === last && shooter === fr[last].ball;
      ours.forEach((id, i) => this.go(id, T(t), w(end && i === shooter ? spot : fr[k].at[i])));
      if (fr[k].ball !== fr[k - 1].ball) this.route.push({ id: ours[fr[k].ball], t: T(t) });
    }
    // Han tapado al primero: el balón sigue hasta el que se ha quedado solo
    if (shooter >= 0 && shooter !== fr[last].ball) { t += 520; this.go(ours[shooter], T(t), w(spot)); this.route.push({ id: ours[shooter], t: T(t) }); }
    return t + 90;
  }

  /** Salto inicial: los pívots en el círculo y el resto alrededor */
  tipoff(now: number) {
    this.clearShot(); this.reset(now); this.floats = []; this.rings = [];
    const around: P[] = [[-5.2, 0], [-3.2, -3.6], [-3.2, 3.6], [-2.2, 1.9], [-0.95, 0]];
    for (const s of [0, 1] as const) this.lineups[s].forEach((id, i) => {
      const a = this.actors.get(id), dir = this.right(s) ? 1 : -1;
      if (a) { a.x = LEN / 2 + around[i][0] * dir; a.y = WID / 2 + around[i][1] * dir; a.from = [a.x, a.y]; a.keys = [{ t: now, x: a.x, y: a.y }]; }
    });
    Object.assign(this.ball, { x: LEN / 2, y: WID / 2, z: 2.2, from: [LEN / 2, WID / 2, 2.2], keys: [{ t: now, x: LEN / 2, y: WID / 2, z: 2.2 }] });
    this.cam = LEN / 2;
    this.until = now;
  }

  /** Coloca la jugada ya resuelta, sin animación (al abrir, en pausa o con movimiento reducido) */
  snap(e: CourtEvent, now: number) {
    this.play(e, now, 0.001);
    this.floats = []; this.rings = [];
    this.update(now + 5000, 5);
    const d = e.d;
    if (d?.k === 'shot' && d.made) {
      const h = this.hoop(this.offense);
      this.floats.push({ text: `+${d.pts}`, x: h[0] + (this.right(this.offense) ? -1.7 : 1.7), y: h[1] - 1, at: now, life: 1e9, color: this.teams[this.offense].color, big: true });
    }
  }

  private route: { id: string; t: number }[] = [];
  private shotAt: { t: number; end: number; arc: number; to: P } | null = null;
  private loose: P | null = null;
  private steal: { id: string; t: number; x: number; y: number } | null = null;
  private whistle: { id: string; at: number } | null = null;

  // ---------- Movimiento ----------
  private follow(keys: Key[], from: P, now: number): P | null {
    if (!keys.length) return null;
    let t0 = this.start, prev: P = from;
    for (const k of keys) {
      if (now <= k.t) { const f = ease(clamp((now - t0) / Math.max(1, k.t - t0), 0, 1)); return [lerp(prev[0], k.x, f), lerp(prev[1], k.y, f)]; }
      t0 = k.t; prev = [k.x, k.y];
    }
    return prev;
  }

  private update(now: number, dt: number) {
    // Atacantes: siguen su recorrido
    for (const a of this.actors.values()) {
      const p = this.follow(a.keys, a.from, now);
      if (p) { a.x = p[0]; a.y = p[1]; }
      if (a.leaving && now - a.leaving > 560) this.actors.delete(a.id);
    }
    this.updateBall(now);
    // Defensores: cada uno con su par, entre él y el aro; en zona, en su sitio y basculando hacia el balón
    if (this.setFt) return;
    const def = (1 - this.offense) as 0 | 1;
    const team = this.teams[def], hoop = this.hoop(this.offense);
    const ours = this.lineups[this.offense];
    const toward = (p: P, t: P, m: number): P => { const dx = t[0] - p[0], dy = t[1] - p[1], d = Math.hypot(dx, dy) || 1; return [p[0] + (dx / d) * Math.min(m, d), p[1] + (dy / d) * Math.min(m, d)]; };
    const ball: P = [this.ball.x, this.ball.y];
    const speed = 1 - Math.exp(-dt * 7);
    this.lineups[def].forEach((id, i) => {
      const a = this.actors.get(id);
      if (!a || a.keys.length || a.leaving) return;
      let goal: P;
      const depth = Math.abs(ball[0] - hoop[0]);
      if (team.scheme && team.scheme !== 'individual' && depth < 12) {
        const z = this.world(this.offense, ZONES[team.scheme][i]);
        goal = toward(z, ball, Math.min(2.1, Math.hypot(ball[0] - z[0], ball[1] - z[1]) * 0.3));
      } else {
        const m = this.actors.get(ours[i]);
        if (!m) return;
        const onBall = this.holder === ours[i];
        const p: P = [m.x, m.y];
        const gap = Math.hypot(hoop[0] - m.x, hoop[1] - m.y);
        goal = toward(p, hoop, onBall ? 1.25 : Math.min(3, 0.9 + gap * 0.22));
        if (!onBall) goal = toward(goal, ball, 0.7);
      }
      if (this.steal?.id === id && now > this.steal.t - 260) goal = [this.steal.x, this.steal.y];
      a.x = lerp(a.x, goal[0], speed); a.y = lerp(a.y, goal[1], speed);
      a.from = [a.x, a.y];
    });
    // Que no se pisen
    const list = [...this.actors.values()].filter(a => !a.leaving);
    for (let k = 0; k < 2; k++) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      if (d < 1.42) {
        const push = (1.42 - d) * 0.6;
        const mover = b.side === def ? b : a.side === def ? a : b;
        const s = mover === b ? 1 : -1;
        mover.x += (dx / d) * push * s; mover.y += (dy / d) * push * s;
      }
    }
  }

  private updateBall(now: number) {
    const b = this.ball;
    if (b.keys.length) {
      let t0 = this.start, prev = b.from;
      for (const k of b.keys) {
        if (now <= k.t) {
          const f = clamp((now - t0) / Math.max(1, k.t - t0), 0, 1);
          b.x = lerp(prev[0], k.x, f); b.y = lerp(prev[1], k.y, f); b.z = lerp(prev[2], k.z ?? 1, f) + Math.sin(Math.PI * f) * (k.arc ?? 0);
          return;
        }
        t0 = k.t; prev = [k.x, k.y, k.z ?? 1];
      }
      [b.x, b.y, b.z] = prev;
      return;
    }
    const s = this.shotAt;
    if (s && now >= s.t) {
      const from = this.shotFrom ?? (this.shotFrom = [b.x, b.y, 2]);
      if (now <= s.end) {
        const f = (now - s.t) / Math.max(1, s.end - s.t);
        b.x = lerp(from[0], s.to[0], f); b.y = lerp(from[1], s.to[1], f); b.z = lerp(from[2], 3.05, f) + Math.sin(Math.PI * f) * s.arc;
      } else if (this.loose) {
        const f = clamp((now - s.end) / 320, 0, 1);
        b.x = lerp(s.to[0], this.loose[0], f); b.y = lerp(s.to[1], this.loose[1], f); b.z = Math.max(0.3, 3 * (1 - f) + Math.abs(Math.sin(f * Math.PI)) * 0.5);
      }
      this.holder = null;
      return;
    }
    if (!this.route.length) return;
    // Quién la lleva ahora y, si está en camino, el pase
    let i = 0;
    while (i < this.route.length - 1 && now >= this.route[i + 1].t) i++;
    const cur = this.actors.get(this.route[i].id);
    const next = this.route[i + 1];
    const bounce = (a: Actor): [number, number, number] => [a.x + (a.x < this.hoop(this.offense)[0] ? 0.55 : -0.55), a.y + 0.35, 0.35 + Math.abs(Math.sin(now / 130)) * 0.75];
    if (!cur) return;
    if (now < this.route[0].t) {
      const f = clamp((now - this.start) / Math.max(1, this.route[0].t - this.start), 0, 1), to = bounce(cur);
      b.x = lerp(b.from[0], to[0], f); b.y = lerp(b.from[1], to[1], f); b.z = lerp(b.from[2], to[2], f);
      this.holder = this.route[0].id;
      return;
    }
    if (next && now > next.t - 260) {
      const to = this.actors.get(next.id);
      if (to) {
        const f = clamp((now - (next.t - 260)) / 260, 0, 1), p0 = bounce(cur), p1 = bounce(to);
        b.x = lerp(p0[0], p1[0], f); b.y = lerp(p0[1], p1[1], f); b.z = 1.3 + Math.sin(Math.PI * f) * 0.5;
        this.holder = f > 0.5 ? next.id : this.route[i].id;
        return;
      }
    }
    this.holder = this.route[i].id;
    const p = bounce(cur);
    [b.x, b.y, b.z] = p;
  }
  private shotFrom: [number, number, number] | null = null;

  busy(now: number) { return now < this.until + 400 || this.floats.some(f => f.life < 1e8 && now < f.at + f.life) || [...this.actors.values()].some(a => a.leaving || (a.enter && now - a.enter < 600)); }

  // ---------- Dibujo ----------
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, now: number, zoom: number) {
    const dt = clamp((now - this.lastFrame) / 1000, 0, 0.05);
    this.lastFrame = now;
    if (now >= this.start) this.update(now, dt || 0.016);
    if (this.shotAt && now < this.shotAt.t) this.shotFrom = null;
    const full = LEN + 2.4, tall = WID + 3.4;
    const s = (W / full) * zoom;
    const view = W / s;
    this.cam = lerp(this.cam, clamp(this.ball.x * 0.55 + this.hoop(this.offense)[0] * 0.45, view / 2 - 1.2, LEN + 1.2 - view / 2), zoom > 1 ? 1 - Math.exp(-dt * 3.2) : 1);
    const ox = zoom > 1 ? W / 2 - this.cam * s : 1.2 * s;
    const oy = zoom > 1 ? (H - tall * s) / 2 + 1.3 * s : 1.3 * s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.paintFloor(ctx, s, ox, oy, dpr);
    const X = (x: number) => ox + x * s, Y = (y: number) => oy + y * s;

    // Red y anillos al anotar
    for (const r of this.rings) {
      const f = (now - r.at) / r.life;
      if (f < 0 || f > 1) continue;
      ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), (0.3 + f * 1.6) * s, 0, 7); ctx.strokeStyle = r.color; ctx.globalAlpha = 1 - f; ctx.lineWidth = 0.14 * s; ctx.stroke(); ctx.globalAlpha = 1;
    }

    // Banquillo: los que no están en pista
    for (const side of [0, 1] as const) {
      const t = this.teams[side], bench = t.people.filter(p => !this.lineups[side].includes(p.id)).slice(0, 7);
      bench.forEach((p, i) => {
        const x = X((side === 0 ? 3.6 : 17.4) + 0.55 + i * 0.98), y = Y(WID + 1.02);
        ctx.beginPath(); ctx.arc(x, y, 0.4 * s, 0, 7); ctx.fillStyle = side === 1 && this.clash() ? '#ffffff' : t.color; ctx.fill();
        ctx.lineWidth = Math.max(1, 0.06 * s); ctx.strokeStyle = side === 1 && this.clash() ? t.color : '#ffffff'; ctx.stroke();
        ctx.fillStyle = side === 1 && this.clash() ? t.color : inkOn(t.color); ctx.font = `600 ${0.46 * s}px ${this.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (s > 15) ctx.fillText(p.dorsal != null ? String(p.dorsal) : '', x, y + 0.5);
      });
    }

    const R = 0.74 * s;
    const list = [...this.actors.values()].sort((a, b) => a.y - b.y);
    const clash = this.clash();
    const small = s < 19;
    for (const a of list) {
      const p = this.people.get(a.id);
      const col = this.teams[a.side].color;
      const x = X(a.x), y = Y(a.y);
      ctx.globalAlpha = a.leaving ? clamp(1 - (now - a.leaving) / 560, 0, 1) : 1;
      // Sombra
      ctx.beginPath(); ctx.ellipse(x + R * 0.12, y + R * 0.55, R * 0.95, R * 0.5, 0, 0, 7); ctx.fillStyle = 'rgba(40,24,8,.32)'; ctx.fill();
      if (this.spotlight.has(a.id)) { ctx.beginPath(); ctx.arc(x, y, R * 1.42, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill(); }
      const away = a.side === 1 && clash;
      ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fillStyle = away ? '#ffffff' : col; ctx.fill();
      ctx.lineWidth = Math.max(1.5, 0.13 * s); ctx.strokeStyle = away ? col : '#ffffff'; ctx.stroke();
      // Aro de energía
      if (p?.energy != null) {
        ctx.beginPath(); ctx.arc(x, y, R + ctx.lineWidth * 0.95, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * clamp(p.energy, 0, 100)) / 100);
        ctx.strokeStyle = p.energy >= 80 ? '#2f7d4f' : p.energy >= 62 ? '#e39a1c' : '#c0392b'; ctx.lineWidth = Math.max(1.5, 0.12 * s); ctx.stroke();
      }
      ctx.fillStyle = away ? col : inkOn(col);
      ctx.font = `700 ${Math.max(10, 0.86 * s)}px ${this.font}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p?.dorsal != null ? String(p.dorsal) : (p?.name ?? '?').slice(0, 1), x, y + 0.5);
      if (this.whistle?.id === a.id && now >= this.whistle.at && now < this.whistle.at + 900) { ctx.beginPath(); ctx.arc(x, y, R * 1.3, 0, 7); ctx.strokeStyle = '#b4413a'; ctx.lineWidth = 0.16 * s; ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    // Nombres: primero los protagonistas; los demás solo si no se pisan con nada
    const boxes: [number, number, number, number][] = list.map(a => [X(a.x) - R, Y(a.y) - R, X(a.x) + R, Y(a.y) + R]);
    const hits = (b: [number, number, number, number], own: number) => boxes.some((o, i) => i !== own && b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    const isHot = (a: Actor) => this.spotlight.has(a.id) || this.holder === a.id;
    for (const a of [...list].sort((p, q) => Number(isHot(q)) - Number(isHot(p)))) {
      const p = this.people.get(a.id), hot = isHot(a);
      if (!p || a.leaving) continue;
      const size = Math.max(10.5, hot ? 0.62 * s : 0.54 * s);
      ctx.font = `600 ${size}px ${this.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const name = lastName(p.name), tw = ctx.measureText(name).width + size * 0.7;
      const x = X(a.x), ly = Y(a.y) + R + size * 0.85;
      const box: [number, number, number, number] = [x - tw / 2, ly - size * 0.62, x + tw / 2, ly + size * 0.62];
      if (!hot && (small || hits(box, list.indexOf(a)))) continue;
      boxes.push(box);
      ctx.fillStyle = hot ? 'rgba(15,22,30,.88)' : 'rgba(15,22,30,.5)';
      ctx.beginPath(); ctx.roundRect(box[0], box[1], tw, size * 1.24, size * 0.3); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillText(name, x, ly + 0.5);
    }

    // Balón: sombra en el suelo y balón a su altura
    const b = this.ball, br = 0.3 * s;
    ctx.beginPath(); ctx.ellipse(X(b.x), Y(b.y), br * (1 - Math.min(0.5, b.z * 0.07)), br * 0.5, 0, 0, 7); ctx.fillStyle = 'rgba(30,18,6,.35)'; ctx.fill();
    const by = Y(b.y) - b.z * s * 0.42, k = 1 + b.z * 0.09;
    ctx.beginPath(); ctx.arc(X(b.x), by, br * k, 0, 7); ctx.fillStyle = '#f07f23'; ctx.fill();
    ctx.lineWidth = Math.max(0.8, 0.045 * s); ctx.strokeStyle = '#5b2a08'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(b.x) - br * k, by); ctx.lineTo(X(b.x) + br * k, by); ctx.moveTo(X(b.x), by - br * k); ctx.lineTo(X(b.x), by + br * k); ctx.stroke();

    this.floats = this.floats.filter(f => now < f.at + f.life);
    for (const f of this.floats) {
      if (now < f.at) continue;
      const q = clamp((now - f.at) / f.life, 0, 1), size = Math.max(f.big ? 17 : 12.5, (f.big ? 1.35 : 0.9) * s);
      ctx.font = `700 ${size}px ${this.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const x = clamp(X(f.x), ctx.measureText(f.text).width / 2 + 4, W - ctx.measureText(f.text).width / 2 - 4), y = Math.max(size, Y(f.y) - (f.life > 1e8 ? 0 : q * s * 1.1));
      ctx.globalAlpha = q > 0.75 && f.life < 1e8 ? (1 - q) * 4 : 1;
      ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.26; ctx.strokeStyle = '#ffffff'; ctx.strokeText(f.text, x, y);
      ctx.fillStyle = far(f.color, '#ffffff') < 120 ? '#17202b' : f.color; ctx.fillText(f.text, x, y);
      ctx.globalAlpha = 1;
    }
  }

  /** Parqué, líneas y banquillos: se pinta una vez y se copia en cada fotograma */
  private paintFloor(ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number, dpr: number) {
    const key = [Math.round(s * 100), dpr, this.teams[0].color, this.teams[0].short, this.font].join('|');
    const w = Math.ceil((LEN + 2.4) * s), h = Math.ceil((WID + 3.4) * s);
    if (this.floorKey !== key || !this.floor) {
      const c = document.createElement('canvas');
      c.width = w * dpr; c.height = h * dpr;
      paintCourt(c.getContext('2d')!, s, dpr, this.teams[0].color, this.teams[0].short, this.font);
      this.floor = c; this.floorKey = key;
    }
    ctx.drawImage(this.floor, ox - 1.2 * s, oy - 1.3 * s, w, h);
  }

  /** Al empezar una jugada nueva hay que olvidar el tiro anterior */
  clearShot() { this.shotAt = null; this.shotFrom = null; this.route = []; this.steal = null; this.whistle = null; }
}

/** Pista completa vista desde arriba. El origen está 1,2 m a la izquierda y 1,3 m por encima de la línea de banda */
export function paintCourt(c: CanvasRenderingContext2D, s: number, dpr: number, color: string, short: string, font: string) {
  c.setTransform(s * dpr, 0, 0, s * dpr, 1.2 * s * dpr, 1.3 * s * dpr);
  c.fillStyle = color; c.fillRect(-1.2, -1.3, LEN + 2.4, WID + 3.4);
  c.fillStyle = 'rgba(12,18,25,.34)'; c.fillRect(-1.2, -1.3, LEN + 2.4, WID + 3.4);
  // Parqué
  c.fillStyle = '#e0b377'; c.fillRect(0, 0, LEN, WID);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let y = 0, row = 0; y < WID; y += 0.375, row++) {
    let x = -(row % 3) * 0.7;
    while (x < LEN) {
      const len = 1.6 + rnd() * 1.4, v = rnd();
      c.fillStyle = v > 0.66 ? 'rgba(255,236,200,.24)' : v < 0.3 ? 'rgba(150,92,38,.14)' : 'rgba(0,0,0,0)';
      c.fillRect(Math.max(0, x), y, Math.min(LEN - Math.max(0, x), len), 0.375);
      x += len;
    }
  }
  c.strokeStyle = 'rgba(120,70,25,.2)'; c.lineWidth = 0.02;
  for (let y = 0.375; y < WID; y += 0.375) { c.beginPath(); c.moveTo(0, y); c.lineTo(LEN, y); c.stroke(); }
  c.lineWidth = 0.07; c.strokeStyle = '#ffffff';
  for (const k of [0, 1]) {
    c.save();
    if (k) { c.translate(LEN, 0); c.scale(-1, 1); }
    c.fillStyle = color; c.globalAlpha = 0.82; c.fillRect(0, WID / 2 - 2.45, 5.8, 4.9); c.globalAlpha = 1;
    c.strokeRect(0, WID / 2 - 2.45, 5.8, 4.9);
    c.beginPath(); c.arc(5.8, WID / 2, 1.8, -Math.PI / 2, Math.PI / 2); c.stroke();
    c.beginPath(); c.moveTo(0, 0.9); c.lineTo(2.99, 0.9); c.arc(RIM, WID / 2, 6.75, -Math.acos((2.99 - RIM) / 6.75), Math.acos((2.99 - RIM) / 6.75)); c.lineTo(0, WID - 0.9); c.stroke();
    c.beginPath(); c.arc(RIM, WID / 2, 1.25, -Math.PI / 2, Math.PI / 2); c.stroke();
    c.lineWidth = 0.12; c.strokeStyle = '#17202b'; c.beginPath(); c.moveTo(1.2, WID / 2 - 0.9); c.lineTo(1.2, WID / 2 + 0.9); c.stroke();
    c.lineWidth = 0.1; c.strokeStyle = '#e8611a'; c.beginPath(); c.arc(RIM, WID / 2, 0.3, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 0.035; c.beginPath(); for (let a = 0; a < 6; a++) { c.moveTo(RIM, WID / 2); c.lineTo(RIM + Math.cos(a) * 0.27, WID / 2 + Math.sin(a) * 0.27); } c.stroke();
    c.lineWidth = 0.07; c.strokeStyle = '#ffffff';
    c.restore();
  }
  c.strokeRect(0, 0, LEN, WID);
  c.beginPath(); c.moveTo(LEN / 2, 0); c.lineTo(LEN / 2, WID); c.stroke();
  c.beginPath(); c.arc(LEN / 2, WID / 2, 1.8, 0, 7); c.fillStyle = color; c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1; c.stroke();
  c.fillStyle = inkOn(color); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 1.35px ${font}`; c.fillText(short, LEN / 2, WID / 2 + 0.08);
  // Banquillos
  c.fillStyle = 'rgba(255,255,255,.2)';
  for (const x of [3.6, 17.4]) { c.beginPath(); c.roundRect(x, WID + 0.55, 7, 0.95, 0.3); c.fill(); }
}

const BUILD: Record<string, string> = {
  pickAndRoll: 'juega el bloqueo y continuación', horns: 'pone a los dos grandes en los codos', handoff: 'busca el mano a mano', post: 'mete el balón al poste',
  isolation: 'abre la pista para un uno contra uno', offScreen: 'busca al tirador tras los bloqueos', cutsMotion: 'mueve el balón y corta', flex: 'corre el flex',
  drive: 'ataca el aro', transition: 'sale al contraataque', putback: 'pelea bajo el aro',
};
/** Lo que se va contando mientras la jugada se monta, antes de saber cómo acaba */
export function buildUp(e: CourtEvent, home: CourtTeam, away: CourtTeam, drawn: Record<string, BoardPlay> = {}): string {
  const side = offenseOf(e, home.id);
  const t = side === 1 ? away : home, d = e.d;
  if (d?.k === 'shot') return d.own && drawn[d.own] ? `${t.short} juega «${drawn[d.own].name}»…` : `${t.short} ${BUILD[d.play ?? ''] ?? 'ataca'}…`;
  if (d?.k === 'ft') return `${lastName(t.people.find(p => p.id === d.p)?.name ?? '')} va a la línea de tiros libres…`;
  return `${t.short} ataca…`;
}
