// Proyección: hasta dónde puede llegar un jugador, y cómo cambia esa idea con lo que hace.
//
//  - El techo de verdad (`potential`) no se enseña nunca. Hasta los 25 años se revisa dos veces por temporada, en enero y al acabar el
//    curso, según cómo rinde para su nivel, cuánto juega, las lesiones, su carácter y una parte de maduración que no depende de nadie.
//  - Lo que sube a unos se lo quita a otros de su edad: el talento del mundo no crece ni mengua por las revisiones.
//  - Lo que se ve es una horquilla del cuerpo técnico. Es más ancha cuanto más joven es el jugador, peor es quien lo mira y menos se le
//    conoce. El techo de verdad siempre cae dentro, pero no tiene por qué estar en el centro.
//  - El azar sale de `hash01`, no del de la partida: volver a cargar no cambia el resultado.
import { overall } from '../engine/engine.js';
import { staffQuality } from './club.js';
import { addDays } from './dates.js';
import { TRAINING_ONLY, participation } from './development.js';
import { leagueIdOf } from './leagues.js';
import { lentBy } from './rosters.js';
import type { PlayerRecord, World } from './model.js';
import { has, hash01 } from './personality.js';
import { knowledgeOf } from './scouting.js';
import { addNews, roster, youthSquad } from './world.js';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mean = (l: number[]) => l.reduce((s, v) => s + v, 0) / Math.max(1, l.length);
/** Normal a partir de dos números fijos */
const normal = (key: string) => Math.sqrt(-2 * Math.log(Math.max(1e-6, hash01(key + '|a')))) * Math.cos(2 * Math.PI * hash01(key + '|b'));

export const REVIEW_AGE = 25;
/** Lo más que puede alejarse del techo con el que empezó */
const MAX_DRIFT = 15;
/** Desviación típica de una revisión (escala interna de 1 a 100) */
const swing = (age: number) => (age <= 19 ? 2.6 : age <= 21 ? 2.1 : age <= 23 ? 1.4 : 0.8);

export interface Outlook { lo: number; hi: number; label: string }
export interface OutlookChange { date: string; from: [number, number]; to: [number, number]; dir: -1 | 0 | 1; why: string }

// ---------- Lo que ve el cuerpo técnico ----------
/** Techo estimado y margen de error (escala interna), con el ojo de quien mira (1–20) */
function guess(p: PlayerRecord, eye: number): { mid: number; half: number } {
  const base = p.age <= 18 ? 15 : p.age === 19 ? 12.5 : p.age <= 21 ? 10 : p.age <= 23 ? 7.5 : p.age <= 25 ? 5 : 2.5;
  const half = base * (1.25 - clamp(eye, 1, 20) / 40);
  return { mid: p.potential + (hash01(`${p.id}|techo`) * 2 - 1) * 0.7 * half, half };
}
/** Techo a ojo, para los cálculos que el usuario ve (sin delatar el de verdad) */
export const ceilingGuess = (p: PlayerRecord): number => guess(p, 12).mid;
/** Es tuyo: del primer equipo, del filial o cedido fuera */
export const isMine = (w: World, p: PlayerRecord): boolean => !!w.userClubId && (p.teamId === w.userClubId || p.loan?.from === w.userClubId);
const eyeOn = (w: World, p: PlayerRecord): number => (isMine(w, p) ? staffQuality(w, w.userClubId!, p.youth ? 'youth' : 'assistant') : clamp((knowledgeOf(w, p) - 60) * 0.35, 1, 14));

/** Horquilla del techo en la escala que se ve (1–20) */
export function outlookOf(w: World, p: PlayerRecord): Outlook {
  const now = overall(p), seen = Math.max(1, Math.round(now / 5));
  if (p.age >= 29) return { lo: seen, hi: seen, label: 'Ha tocado techo' };
  const { mid, half } = guess(p, eyeOn(w, p)), lo = clamp(Math.round((mid - half) / 5), seen, 19), hi = clamp(Math.round((mid + half) / 5), lo, 19), gap = mid - now;
  return { lo: Math.min(lo, hi), hi, label: hi <= seen ? 'Ha tocado techo' : gap < 3 ? 'Cerca de su techo' : gap < 7 ? 'Puede mejorar algo' : gap < 13 ? 'Buen margen de mejora' : 'Gran proyección' };
}
export const rangeText = (r: [number, number]) => (r[0] === r[1] ? String(r[0]) : `${r[0]}-${r[1]}`);
export const outlookText = (w: World, p: PlayerRecord): string => { const o = outlookOf(w, p); return o.label === 'Ha tocado techo' ? o.label : `${o.label}, techo de ${o.lo === o.hi ? o.lo : `${o.lo} a ${o.hi}`}`; };

// ---------- La revisión ----------
interface Case { p: PlayerRecord; group: string; perf: number; play: number; hurt: number; mind: number; luck: number; score: number }

/** Días de baja en los últimos seis meses */
function daysOut(w: World, p: PlayerRecord): number {
  const from = addDays(w.date, -182);
  return (p.injuries ?? []).reduce((s, i) => {
    const a = i.from > from ? i.from : from, b = i.to && i.to < w.date ? i.to : w.date;
    return s + Math.max(0, (Date.parse(b) - Date.parse(a)) / 864e5);
  }, 0);
}
const REASON = {
  perf: ['rinde por encima de lo que se espera de su nivel', 'rinde por debajo de lo que se espera de su nivel'],
  play: ['juega muchos minutos y los aprovecha para crecer', 'juega poco y se está frenando'],
  hurt: ['', 'ha perdido mucho tiempo por lesión'],
  mind: ['trabaja como un profesional cada día', 'le falta constancia en el día a día'],
  luck: ['está madurando mejor de lo previsto', 'su progresión se ha estancado'],
} as const;

/** Revisa el techo de todos los jóvenes. Se llama en enero y al acabar la temporada, antes de archivar las estadísticas */
export function reviewProjections(w: World, half: 'enero' | 'verano'): void {
  const all = Object.values(w.players), line = (p: PlayerRecord) => {
    const s = p.youth ? p.uStats : p.stats;
    return s && s.min >= 120 ? { min: s.min, gp: s.gp, rate: (s.pir / s.min) * 36 } : null;
  };
  const groupOf = (p: PlayerRecord) => (p.youth ? 'filial' : p.abroad ? 'fuera' : p.teamId && w.clubs[p.teamId] ? leagueIdOf(w, p.teamId) : 'libre');
  // Lo normal para cada nivel en cada competición: recta de valoración por 36 minutos según la media, con todos los que juegan
  const fits = new Map<string, { a: number; b: number; sd: number }>(), byGroup = new Map<string, [number, number][]>();
  for (const p of all) { const l = line(p); if (l) { const g = groupOf(p); byGroup.set(g, [...(byGroup.get(g) ?? []), [overall(p), l.rate]]); } }
  for (const [g, pts] of byGroup) {
    if (pts.length < 25) continue;
    const mx = mean(pts.map(x => x[0])), my = mean(pts.map(x => x[1])), b = pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / Math.max(1, pts.reduce((s, [x]) => s + (x - mx) ** 2, 0));
    const a = my - b * mx;
    fits.set(g, { a, b, sd: Math.max(1, Math.sqrt(mean(pts.map(([x, y]) => (y - a - b * x) ** 2)))) });
  }
  const cases: Case[] = [];
  for (const p of all) {
    if (p.age > REVIEW_AGE) continue;
    const group = groupOf(p), l = line(p), f = fits.get(group);
    const perf = l && f ? clamp((l.rate - f.a - f.b * overall(p)) / f.sd, -2, 2) * Math.min(1, l.min / 400) : 0;
    const play = p.youth ? (p.uStats?.gp ? clamp(p.uStats.min / p.uStats.gp / 24, 0, 1) : 0.5) : (participation(p) - TRAINING_ONLY) / (1 - TRAINING_ONLY);
    cases.push({ p, group, perf, play, hurt: -clamp((daysOut(w, p) - 30) / 45, 0, 2), mind: (has(p, 'profesional') ? 1 : 0) - (has(p, 'conflictivo') ? 1 : 0), luck: normal(`${p.id}|${w.season}|${half}`), score: 0 });
  }
  const watched = new Set(watchedPlayers(w).map(p => p.id)), before = new Map<string, Outlook>(), told: { p: PlayerRecord; delta: number; change: OutlookChange }[] = [];
  // Por edades y por si están en un filial: lo que cuenta es destacar entre los que están como tú
  const bands = new Map<string, Case[]>();
  for (const c of cases) { const k = `${c.p.age <= 19 ? 1 : c.p.age <= 21 ? 2 : c.p.age <= 23 ? 3 : 4}${c.p.youth ? 'f' : ''}`; bands.set(k, [...(bands.get(k) ?? []), c]); }
  for (const list of bands.values()) {
    const mp = mean(list.map(c => c.play)), sp = Math.max(0.12, Math.sqrt(mean(list.map(c => (c.play - mp) ** 2))));
    for (const c of list) { c.play = clamp((c.play - mp) / sp, -1.6, 1.6); c.score = c.perf * 0.85 + c.play * 0.5 + c.hurt * 0.6 + c.mind * 0.35 + c.luck * 0.65; }
    const m = mean(list.map(c => c.score)), sd = Math.max(0.5, Math.sqrt(mean(list.map(c => (c.score - m) ** 2))));
    // Nadie baja de lo que ya es; cuanto más se ha movido ya en un sentido, o más cerca está de la élite, menos sigue
    const moves = list.map(c => {
      const { p } = c, raw = clamp((c.score - m) / sd, -2.4, 2.4) * swing(p.age), drift = p.potential - (p.firstPotential ?? p.potential);
      const left = clamp(1 - (drift * Math.sign(raw)) / MAX_DRIFT, 0, 1);
      return raw > 0 ? raw * left * clamp((95 - p.potential) / 18, 0, 1) : -Math.min(-raw * left, Math.max(0, p.potential - overall(p)));
    });
    // Lo que suben unos es lo que bajan los otros
    const ups = moves.reduce((s, v) => s + Math.max(0, v), 0), downs = moves.reduce((s, v) => s + Math.max(0, -v), 0), kUp = ups > downs ? downs / ups : 1, kDown = downs > ups ? ups / downs : 1;
    for (const [i, c] of list.entries()) {
      const { p } = c;
      if (watched.has(p.id)) before.set(p.id, outlookOf(w, p));
      const old = p.potential;
      p.firstPotential ??= old;
      p.potential = Math.round((old + moves[i] * (moves[i] > 0 ? kUp : kDown)) * 10) / 10;
      const b = before.get(p.id);
      if (!b) continue;
      const delta = p.potential - old, a = outlookOf(w, p), dir = delta >= 1 ? 1 : delta <= -1 ? -1 : 0;
      const parts: [keyof typeof REASON, number][] = [['perf', c.perf * 0.85], ['play', c.play * 0.5], ['hurt', c.hurt * 0.6], ['mind', c.mind * 0.35], ['luck', c.luck * 0.65]];
      const top = dir ? parts.sort((x, y) => (y[1] - x[1]) * dir)[0][0] : null;
      const change: OutlookChange = { date: w.date, from: [b.lo, b.hi], to: [a.lo, a.hi], dir, why: top ? REASON[top][dir > 0 ? 0 : 1] : 'evoluciona como se esperaba' };
      p.outlook = [change, ...(p.outlook ?? [])].slice(0, 8);
      if (dir) told.push({ p, delta, change });
    }
  }
  tell(w, told, half);
}

/** Los tuyos y los que sigues, si ya los conoces bien */
function watchedPlayers(w: World): PlayerRecord[] {
  if (!w.userClubId) return [];
  const mine = [...roster(w, w.userClubId), ...youthSquad(w, w.userClubId), ...lentBy(w, w.userClubId)];
  return [...new Set([...mine, ...(w.shortlist ?? []).map(id => w.players[id]).filter(p => p && knowledgeOf(w, p) >= 60)])];
}

function tell(w: World, told: { p: PlayerRecord; delta: number; change: OutlookChange }[], half: 'enero' | 'verano'): void {
  if (!w.userClubId || !told.length) return;
  const line = (t: (typeof told)[number]) => `${t.p.name} (${t.p.age} años${isMine(w, t.p) ? '' : ', en seguimiento'}): ${t.change.why}${t.change.from.join() !== t.change.to.join() ? `. Techo estimado: antes ${rangeText(t.change.from)}, ahora ${rangeText(t.change.to)}` : ''}.`;
  const by = told.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)), up = by.filter(t => t.delta > 0).slice(0, 4), down = by.filter(t => t.delta < 0).slice(0, 4);
  addNews(w, 'staff', half === 'enero' ? 'Revisión de proyecciones a mitad de curso' : 'Revisión de proyecciones de final de curso',
    [up.length ? `Apuntan más alto. ${up.map(line).join(' ')}` : '', down.length ? `Bajan las expectativas. ${down.map(line).join(' ')}` : ''].filter(Boolean).join(' '),
    { from: 'Cuerpo técnico', important: false, links: [...up, ...down].slice(0, 5).map(t => ({ label: t.p.name, to: `jugador/${t.p.id}` })) });
}
