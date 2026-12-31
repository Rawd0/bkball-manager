// Informe tras el partido, desde el lado de tu equipo: de dónde sale la diferencia, los dos tramos que lo marcaron, los quintetos y una cosa
// que probar. Las cinco partidas de «de dónde sale la diferencia» suman exactamente el resultado.
import type { FiveLine, GameEvent, GameResult, PlayType, ShotType, TeamLine } from '../engine/types.js';

export type FactorKey = 'calidad' | 'acierto' | 'volumen' | 'libres';
export interface Factor { key: FactorKey; label: string; pts: number; text: string }
export interface Stretch {
  /** Minutos de juego transcurridos al empezar y al acabar (desde 0) */
  from: number; to: number;
  us: number; them: number;
  /** Marcador al empezar y al acabar: [nosotros, ellos] */
  score: [[number, number], [number, number]];
  /** Lo que pasó, en frases cortas */
  why: string[];
  /** Los tuyos que más estuvieron en pista en ese tramo */
  five: string[];
}
export interface MatchReport {
  side: 0 | 1;
  headline: string;
  factors: Factor[];
  good: Stretch | null; bad: Stretch | null;
  /** Última vez que el ganador se puso por delante: segundos que quedaban, periodo y marcador [local, visitante]; null si mandó siempre */
  turn: { period: number; clock: number; score: [number, number] } | null;
  /** Tus quintetos con más de dos minutos, del que más jugó al que menos */
  fives: (FiveLine & { ids: string[] })[];
  /** Tiros por tipo: intentados, metidos y los que se esperaban */
  shots: Record<'us' | 'them', { type: ShotType; n: number; made: number; exp: number }[]>;
  /** Tus jugadas: tiros que salieron de cada una, puntos esperados y reales */
  plays: { key: string; n: number; exp: number; pts: number }[];
  tip: { title: string; text: string; link: { label: string; to: string } };
}

const TYPES: ShotType[] = ['rim', 'post', 'mid', 'three'];
const value = (t?: ShotType) => (t === 'three' ? 3 : 2);
const sum = <T>(l: T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0);
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('es-ES');
const n2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2 });
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
export const elapsed = (period: number, clock: number) => (period <= 4 ? (period - 1) * 600 + 600 - clock : 2400 + (period - 5) * 300 + 300 - clock);

/** Redondea a enteros sin que cambie la suma */
function toInts(values: number[], total: number): number[] {
  const out = values.map(Math.floor);
  const order = values.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  let left = total - sum(out, x => x);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]]++;
  return out;
}

export function matchReport(game: GameResult, side: 0 | 1): MatchReport | null {
  const us = side ? game.away : game.home, them = side ? game.home : game.away, margin = us.pts - them.pts;
  const shots = game.events.filter(e => e.d?.k === 'shot' && e.d.q !== undefined && e.d.play !== undefined);
  const mine = shots.filter(e => e.teamId === us.teamId), theirs = shots.filter(e => e.teamId === them.teamId);
  if (!mine.length || !theirs.length || us.teamId === them.teamId) return null;

  // ---- De dónde sale la diferencia ----
  const xp = (l: GameEvent[]) => sum(l, e => e.d!.q! * value(e.d!.shot)), fg = (t: TeamLine) => sum(t.players, p => p.fg2m * 2 + p.fg3m * 3), ft = (t: TeamLine) => sum(t.players, p => p.ftm);
  const of = (t: TeamLine, k: 'ftm' | 'fta' | 'tov' | 'oreb' | 'fg3a' | 'fg3m') => sum(t.players, p => p[k]);
  const [nu, nt, xu, xt] = [mine.length, theirs.length, xp(mine), xp(theirs)], qu = xu / nu, qt = xt / nt;
  const raw = [(qu - qt) * (nu + nt) / 2, (fg(us) - xu) - (fg(them) - xt), (nu - nt) * (qu + qt) / 2, ft(us) - ft(them)];
  const pts = toInts(raw, margin);
  const factors: Factor[] = [
    { key: 'calidad', label: 'Calidad de los tiros', pts: pts[0], text: `Cada tiro vuestro valía ${n2(qu)} puntos; cada uno suyo, ${n2(qt)}. Depende de dónde se tira, con cuánta oposición y con qué piernas.` },
    { key: 'acierto', label: 'Acierto', pts: pts[1], text: `${gap(fg(us) - xu, 'Metisteis', 'de lo normal para esos tiros')}. ${gap(fg(them) - xt, 'Ellos metieron', 'de lo normal')}. Es la parte con más suerte.` },
    { key: 'volumen', label: 'Número de tiros', pts: pts[2], text: `Tirasteis ${nu} veces y ellos ${nt}. Pérdidas: ${of(us, 'tov')} vuestras y ${of(them, 'tov')} suyas. Rebotes de ataque: ${of(us, 'oreb')} y ${of(them, 'oreb')}.` },
    { key: 'libres', label: 'Tiros libres', pts: pts[3], text: `${of(us, 'ftm')} de ${of(us, 'fta')} vosotros y ${of(them, 'ftm')} de ${of(them, 'fta')} ellos.` },
  ];

  // ---- Tramos ----
  const steps = timeline(game, side), good = stretch(steps, us, them, 1), bad = stretch(steps, us, them, -1);

  // ---- Quién se puso por delante para siempre ----
  let turn: MatchReport['turn'] = null, lead = 0;
  const wins = Math.sign(game.home.pts - game.away.pts);
  for (const e of game.events) {
    const now = Math.sign(e.score[0] - e.score[1]);
    if (now === wins && lead !== wins) turn = { period: e.period, clock: e.clock, score: [...e.score] };
    lead = now;
  }
  // Si fue en los primeros tres minutos, mandó siempre
  if (turn && elapsed(turn.period, turn.clock) < 180) turn = null;

  const fives = Object.entries(us.fives ?? {}).map(([k, v]) => ({ ids: k.split('|'), ...v, s: Math.round(v.s) })).filter(f => f.s >= 120).sort((a, b) => b.s - a.s).slice(0, 8);
  const byType = (l: GameEvent[]) => TYPES.map(type => { const x = l.filter(e => e.d!.shot === type); return { type, n: x.length, made: x.filter(e => e.d!.made).length, exp: Math.round(sum(x, e => e.d!.q!) * 10) / 10 }; }).filter(x => x.n);
  const playMap = new Map<string, { key: string; n: number; exp: number; pts: number }>();
  for (const e of mine) {
    const key = e.d!.play!, p = playMap.get(key) ?? { key, n: 0, exp: 0, pts: 0 };
    p.n++; p.exp += e.d!.q! * value(e.d!.shot); p.pts += e.d!.made ? value(e.d!.shot) : 0;
    playMap.set(key, p);
  }
  const plays = [...playMap.values()].map(p => ({ ...p, exp: Math.round(p.exp * 10) / 10 })).sort((a, b) => b.n - a.n);
  const r = { factors, good, bad, turn, fives, plays, shots: { us: byType(mine), them: byType(theirs) } };
  return { side, headline: headline(margin, factors, margin > 0 ? good : bad, game.periods), ...r, tip: tip(margin, us, them, factors, r.shots, plays, fives) };
}

const gap = (v: number, verb: string, what: string) => (Math.abs(v) < 1 ? `${verb} lo esperado` : `${verb} ${n1(Math.abs(v))} puntos ${v > 0 ? 'más' : 'menos'} ${what}`);

const CAUSE: Record<FactorKey, [string, string]> = {
  calidad: ['por la calidad de los tiros', 'por la mejor calidad de los tiros del rival'], acierto: ['por el acierto', 'por el acierto del rival'],
  volumen: ['por el mayor número de tiros', 'por el mayor número de tiros del rival'], libres: ['por la diferencia en los tiros libres', 'por la diferencia en los tiros libres'],
};
function headline(margin: number, factors: Factor[], run: Stretch | null, periods: number): string {
  const s = Math.sign(margin), top = [...factors].sort((a, b) => (b.pts - a.pts) * s)[0];
  const how = `${margin > 0 ? 'Se ganó' : 'Se perdió'} sobre todo ${CAUSE[top.key][margin > 0 ? 0 : 1]}, que pesó ${Math.abs(top.pts)} ${Math.abs(top.pts) === 1 ? 'punto' : 'puntos'}`;
  if (!run || Math.abs(run.us - run.them) < 7) return `${how}, en un partido sin grandes parciales${periods > 4 ? ' y con prórroga' : ''}.`;
  return `${how}. El tramo clave, del minuto ${Math.floor(run.from)} al ${Math.ceil(run.to)}: ${Math.max(run.us, run.them)}-${Math.min(run.us, run.them)} ${margin > 0 ? 'a favor' : 'en contra'}.`;
}

interface Step { t: number; us: number; them: number; e: GameEvent; five: string[] }
/** Cada jugada con el marcador visto desde tu lado y quiénes estaban en pista */
function timeline(game: GameResult, side: 0 | 1): Step[] {
  const us = side ? game.away : game.home;
  let five = us.players.filter(p => p.started).map(p => p.playerId);
  return game.events.map(e => {
    if (e.d?.k === 'sub' && e.teamId === us.teamId) five = [...five.filter(x => x !== e.d!.o), e.d.p!];
    return { t: elapsed(e.period, e.clock), us: e.score[side], them: e.score[1 - side], e, five };
  });
}

/** El mejor parcial (dir 1) o el peor (dir −1) en seis minutos o menos, si pasó con el partido abierto */
function stretch(steps: Step[], us: TeamLine, them: TeamLine, dir: 1 | -1): Stretch | null {
  let best: [number, number] | null = null, top = 0;
  for (let i = -1; i < steps.length; i++) {
    const a = i < 0 ? { t: 0, us: 0, them: 0 } : steps[i];
    if ((a.us - a.them) * dir > 12) continue;
    for (let j = i + 1; j < steps.length && steps[j].t - a.t <= 360; j++) {
      const swing = ((steps[j].us - a.us) - (steps[j].them - a.them)) * dir;
      // A igual parcial, el más corto y el más cercano al final
      const score = swing + a.t / 4000 - (steps[j].t - a.t) / 900;
      if (swing >= 5 && score > top) { top = score; best = [i, j]; }
    }
  }
  if (!best) return null;
  const [i, j] = best, a = i < 0 ? { t: 0, us: 0, them: 0 } : steps[i], b = steps[j], part = steps.slice(i + 1, j + 1);
  const [me, foe] = dir > 0 ? [us, them] : [them, us];
  const scorer = new Map<string, number>();
  let prev = dir > 0 ? a.us : a.them;
  for (const s of part) {
    const now = dir > 0 ? s.us : s.them;
    if (now > prev && s.e.d?.p && s.e.teamId === me.teamId) scorer.set(s.e.d.p, (scorer.get(s.e.d.p) ?? 0) + now - prev);
    prev = now;
  }
  const name = (id: string) => me.players.find(p => p.playerId === id)?.name ?? '';
  const [star, starPts] = [...scorer].sort((x, y) => y[1] - x[1])[0] ?? ['', 0];
  const kind = (k: string, team: string) => part.filter(s => s.e.d?.k === k && s.e.teamId === team);
  const lost = kind('to', foe.teamId).length, foeShots = kind('shot', foe.teamId), miss = foeShots.filter(s => !s.e.d!.made).length;
  const threes = kind('shot', me.teamId).filter(s => s.e.d!.made && s.e.d!.shot === 'three').length, fast = kind('shot', me.teamId).filter(s => s.e.d!.made && s.e.d!.play === 'transition').length;
  const second = part.filter(s => s.e.d?.k === 'reb' && s.e.d.off && s.e.teamId === me.teamId).length;
  const [who, whom] = dir > 0 ? ['vuestros', 'del rival'] : ['del rival', 'vuestros'];
  const why = [
    starPts >= 4 ? `${name(star)} metió ${starPts} puntos` : '',
    threes >= 2 ? `${threes} triples ${who}` : '',
    lost >= 2 ? `${lost} pérdidas ${dir > 0 ? 'del rival' : 'vuestras'}` : '',
    fast >= 2 ? `${many(fast, 'canasta', 'canastas')} al contraataque` : '',
    miss >= 3 ? `${miss} tiros fallados ${whom}` : '',
    second >= 2 ? `${second} rebotes de ataque ${who}` : '',
  ].filter(Boolean).slice(0, 4);
  const time = new Map<string, number>();
  part.forEach((s, k) => { const d = (part[k + 1]?.t ?? b.t) - s.t + 1; for (const id of s.five) time.set(id, (time.get(id) ?? 0) + d); });
  return {
    from: a.t / 60, to: b.t / 60, us: b.us - a.us, them: b.them - a.them, score: [[a.us, a.them], [b.us, b.them]], why,
    five: [...time].sort((x, y) => y[1] - x[1]).slice(0, 5).map(x => x[0]),
  };
}

const NAME: Record<string, string> = {
  pickAndRoll: 'el pick and roll', horns: 'los cuernos', handoff: 'el mano a mano', post: 'el juego de poste', isolation: 'el aislamiento', offScreen: 'la salida de bloqueos',
  cutsMotion: 'los cortes', flex: 'el flex', drive: 'la penetración',
} satisfies Record<PlayType, string>;

/** Una sola cosa que probar: la que más puntos costó de las que dependen de ti */
function tip(margin: number, us: TeamLine, them: TeamLine, factors: Factor[], shots: MatchReport['shots'], plays: MatchReport['plays'], fives: MatchReport['fives']): MatchReport['tip'] {
  const f = Object.fromEntries(factors.map(x => [x.key, x.pts])) as Record<FactorKey, number>;
  const tov = sum(us.players, p => p.tov), theirReb = sum(them.players, p => p.oreb), fouls = sum(them.players, p => p.fta), fast = them.extra?.fast ?? 0;
  const theirs = (t: ShotType) => shots.them.find(x => x.type === t), n = sum(shots.them, x => x.n) || 1;
  const options: { cost: number; tip: MatchReport['tip'] }[] = [];
  const add = (cost: number, title: string, text: string, label: string, to: string) => { if (cost > 0) options.push({ cost, tip: { title, text, link: { label, to } } }); };
  add((tov - 13) * 1.1, 'Cuidar el balón', `${tov} pérdidas son muchas. Baja el ritmo o da el balón a quien mejor lo maneja.`, 'Ir a ataque', 'tactica/ataque');
  add((fast - 13) * 0.7, 'Volver a defender', `El rival metió ${fast} puntos al contraataque. Manda menos gente al rebote de ataque o baja el ritmo.`, 'Ir a ataque', 'tactica/ataque');
  add((theirReb - 11) * 1.1, 'Cerrar el rebote', `Les disteis ${theirReb} rebotes de ataque. Con más altura en pista o menos defensa en zona se sufre menos.`, 'Ir a defensa', 'tactica/defensa');
  add((fouls - 24) * 0.7, 'Defender con menos faltas', `El rival tiró ${fouls} libres. Una defensa menos agresiva concede algún tiro más, pero no regala puntos.`, 'Ir a defensa', 'tactica/defensa');
  if (f.calidad < -2) {
    const rim = (theirs('rim')?.n ?? 0) + (theirs('post')?.n ?? 0), three = theirs('three')?.n ?? 0;
    if (rim / n > 0.5) add(-f.calidad * 0.8, 'Proteger el aro', `${Math.round(rim / n * 100)} % de sus tiros fueron cerca del aro. Prueba a cerrar la zona o a hundir al pívot en los bloqueos.`, 'Ir a defensa', 'tactica/defensa');
    else if (three / n > 0.44) add(-f.calidad * 0.8, 'Salir a los tiradores', `Os tiraron ${three} triples. Prueba a negar el triple.`, 'Ir a defensa', 'tactica/defensa');
  }
  const own = plays.filter(p => p.key in NAME), total = sum(own, p => p.n) || 1, mean = sum(own, p => p.exp) / total;
  const best = own.filter(p => p.n >= 5).sort((a, b) => b.exp / b.n - a.exp / a.n)[0];
  if (best && best.exp / best.n - mean >= 0.07 && best.n / total < 0.3) {
    add((best.exp / best.n - mean) * 25 + Math.max(0, -f.calidad) * 0.3, `Buscar más ${NAME[best.key]}`, `Fue la jugada de la que salieron mejores tiros (${n2(best.exp / best.n)} puntos esperados por tiro; la media, ${n2(mean)}) y solo la usasteis en ${many(best.n, 'tiro', 'tiros')}.`, 'Ir a ataque', 'tactica/ataque');
  }
  const worst = fives.filter(x => x.s >= 240).sort((a, b) => (a.pf - a.pa) - (b.pf - b.pa))[0];
  if (worst && worst.pa - worst.pf >= 9) {
    const names = worst.ids.map(id => us.players.find(p => p.playerId === id)?.name.split(' ').slice(-1)[0]).join(', ');
    add((worst.pa - worst.pf) * 0.5, 'Revisar un quinteto', `${names} jugaron ${Math.round(worst.s / 60)} minutos juntos y salieron ${worst.pf}-${worst.pa}. Es poco tiempo para sacar conclusiones, pero conviene mirarlo si se repite.`, 'Ir a roles y minutos', 'tactica/roles');
  }
  const pick = options.sort((a, b) => b.cost - a.cost)[0];
  if (pick && pick.cost >= 2) return pick.tip;
  if (margin < 0 && f.acierto < 0 && f.calidad >= -1) return { title: 'No cambies el plan por este partido', text: 'Los tiros que generasteis eran buenos y no entraron. Lo normal es que el próximo día entren más.', link: { label: 'Ver el plan', to: 'tactica/plan' } };
  return { title: 'Mantener lo que funciona', text: 'No hay nada que os costara muchos puntos. Es buen momento para ensayar algo nuevo en los entrenamientos.', link: { label: 'Ir a entrenamiento', to: 'entrenamiento' } };
}
