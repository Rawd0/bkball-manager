// Gestión del grupo: charlas a solas, reuniones de equipo, actividades, capitán, disciplina, mentores y ruedas de prensa.
// Todo deja huella en el ánimo de los jugadores (mood.ts) durante unos días, y cada uno reacciona según su carácter.
import { leagueIdOf } from './leagues.js';
import { overall } from '../engine/engine.js';
import { pairKey } from '../engine/types.js';
import { clubInfo } from './competitions.js';
import { addDays } from './dates.js';
import type { PlayerRecord, World } from './model.js';
import { storyQuestion } from './stories.js';
import { captainOf, influence, moodContext, moodEvent, type MoodContext } from './mood.js';
import { lockerRoom } from './dynamics.js';
import { has, TRAITS, traitsOf, type Trait } from './personality.js';
import { recentMpg, roleMinutes, roleOf } from './roles.js';
import { nextDay, standings } from './season.js';
import { addFinance, addNews, fmtMoney, makeRng, nextId, roster, roundMoney } from './world.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export type IncidentType = 'tarde' | 'bronca' | 'redes' | 'noche';
export interface Incident { id: string; date: string; playerId: string; name: string; type: IncidentType; severity: number; otherId?: string; action?: string }
export interface PeopleState { meeting?: string; activity?: string; press?: string; incidents: Incident[] }

export const peopleOf = (w: World): PeopleState => (w.people ??= { incidents: [] });
const mineOf = (w: World, id: string): PlayerRecord => {
  const p = w.players[id];
  if (!p || p.teamId !== w.userClubId || p.youth) throw new Error('Ese jugador no es de tu primer equipo.');
  return p;
};
const bump = (p: PlayerRecord, morale: number, rapport = 0) => {
  p.morale = clamp(p.morale + morale, 0, 100);
  p.rapport = clamp(p.rapport + rapport, 0, 100);
};

// ---------- Charlas a solas ----------
export type Topic = 'elogiar' | 'apoyar' | 'exigir' | 'rol' | 'prometer' | 'renovar';
export const TOPICS: Record<Topic, { label: string; text: string }> = {
  elogiar: { label: 'Felicitarle', text: 'Reconocer lo bien que está jugando.' },
  apoyar: { label: 'Darle confianza', text: 'No pasa por su mejor momento: que sepa que cuentas con él.' },
  exigir: { label: 'Pedirle más', text: 'Puede dar más. Con los profesionales funciona; con otros, según el día.' },
  rol: { label: 'Explicarle su papel', text: 'Por qué juega lo que juega y qué tiene que hacer para cambiarlo.' },
  prometer: { label: 'Prometerle sus minutos', text: 'Los de su rol durante el próximo mes. Si no cumples, será peor.' },
  renovar: { label: 'Hablar de su renovación', text: 'Decirle que quieres que siga. Tienes 45 días para sentarte con su agente.' },
};
const TALK_DAYS = 10;

/** Lo que cabe esperar de una charla (positivo: le vendrá bien). null: ahora no tiene sentido */
function talkValue(w: World, p: PlayerRecord, topic: Topic): number | null {
  const amb = has(p, 'ambicioso'), pro = has(p, 'profesional') || has(p, 'competitivo'), hard = has(p, 'conflictivo'), young = p.age <= 21;
  const short = recentMpg(p) < roleMinutes(roleOf(w, p)) - 4 && (!!p.recentMin?.length || p.stats.gp > 0);
  switch (topic) {
    case 'elogiar': return (p.form >= 3 ? 6 : p.form >= 0 ? 2.5 : -3) + (amb ? 1 : 0);
    case 'apoyar': return (p.form <= -2 || p.morale < 48 ? 6 : 1) + (young ? 1 : 0) - (p.form >= 4 ? 2 : 0);
    case 'exigir': return (p.form <= -2 ? 1 : p.form >= 4 ? -2 : 0) + (pro ? 4 : 0) - (hard ? 6 : 0) - (p.morale < 40 ? 4 : 0) - (young ? 1 : 0);
    case 'rol': return short ? (pro || has(p, 'leal') || young ? 4.5 : amb ? -3 : 2) : 1;
    case 'prometer': return (w.promises ?? []).some(x => x.playerId === p.id) || p.injury ? null : short ? 7 : 3;
    case 'renovar': return p.contract?.years === 1 && !p.loan && !p.contract.until && !(w.promises ?? []).some(x => x.playerId === p.id) && !(w.negotiations ?? []).some(n => n.playerId === p.id && n.status === 'open') ? 6 : null;
  }
}

/** Temas disponibles, con lo que opina tu ayudante de cada uno */
export function talkOptions(w: World, p: PlayerRecord): { topics: { key: Topic; label: string; text: string; tip: string; good: boolean }[]; wait: number } {
  const wait = p.lastTalk ? Math.max(0, TALK_DAYS - daysBetween(p.lastTalk, w.date)) : 0;
  return {
    wait,
    topics: (Object.keys(TOPICS) as Topic[]).flatMap(k => {
      const v = talkValue(w, p, k);
      return v == null ? [] : [{ key: k, ...TOPICS[k], good: v >= 3.5, tip: v >= 3.5 ? 'Le vendrá bien' : v >= 1.5 ? 'Puede ayudar' : v >= -0.5 ? 'No cambiará mucho' : 'Arriesgado' }];
    }),
  };
}

export function talkTo(w: World, playerId: string, topic: Topic): { message: string; value: number } {
  const p = mineOf(w, playerId);
  if (!TOPICS[topic]) throw new Error('Tema no válido.');
  const { wait } = talkOptions(w, p);
  if (wait > 0) throw new Error(`Hablaste con ${p.name} hace poco: dale ${wait} ${wait === 1 ? 'día' : 'días'} antes de volver a sentarte con él.`);
  const base = talkValue(w, p, topic);
  if (base == null) throw new Error('Ahora mismo eso no viene a cuento.');
  const v = clamp(base + makeRng(w).range(-2, 2) + (p.rapport - 60) / 20, -9, 10);
  p.lastTalk = w.date;
  bump(p, v * 0.6, v * 0.5);
  moodEvent(w, p, 'charla', 'Vuestra última charla', v, addDays(w.date, 21));
  if (topic === 'exigir') p.form = clamp(p.form + (v > 1 ? 1.5 : -0.5), -10, 10);
  if (topic === 'prometer') (w.promises ??= []).push({ playerId: p.id, date: w.date, minutes: roleMinutes(roleOf(w, p)), kind: 'minutos' });
  if (topic === 'renovar') (w.promises ??= []).push({ playerId: p.id, date: w.date, minutes: 0, kind: 'renovar' });
  const how = v >= 5 ? 'sale encantado de la charla' : v >= 2 ? 'se va contento' : v >= -1 ? 'te escucha, pero no cambia mucho' : v >= -4 ? 'no se lo ha tomado bien' : 'se marcha enfadado';
  return { message: `${p.name} ${how}.${topic === 'prometer' ? ' Tienes un mes para darle esos minutos.' : topic === 'renovar' ? ' Tienes 45 días para abrir la negociación.' : ''}`, value: Math.round(v * 10) / 10 };
}

// ---------- Reunión y actividades ----------
export type MeetingTone = 'unir' | 'exigir' | 'felicitar' | 'calmar';
export const MEETING: Record<MeetingTone, { label: string; text: string }> = {
  unir: { label: 'Estamos juntos en esto', text: 'Para cerrar filas. Ayuda más si el equipo está tocado.' },
  exigir: { label: 'Esto no es suficiente', text: 'Un toque de atención. Despierta si las cosas van mal; si van bien, sienta fatal.' },
  felicitar: { label: 'Gran trabajo', text: 'Reconocer una buena racha.' },
  calmar: { label: 'Paciencia y trabajo', text: 'Quitar presión cuando la clasificación aprieta.' },
};
export const MEETING_DAYS = 21;

export function teamMeeting(w: World, tone: MeetingTone): { message: string; reactions: { playerId: string; name: string; value: number }[] } {
  const s = peopleOf(w), user = w.userClubId!;
  if (!MEETING[tone]) throw new Error('Tono no válido.');
  const left = s.meeting ? MEETING_DAYS - daysBetween(s.meeting, w.date) : 0;
  if (left > 0) throw new Error(`Hace poco que reuniste al equipo. Si lo haces a menudo pierde fuerza: espera ${left} días.`);
  const locker = lockerRoom(w, user), ctx = moodContext(w, user, locker), rng = makeRng(w);
  const cap = captainOf(w, user);
  const boost = cap && cap.morale >= 55 && influence(w, cap) >= 50 ? 1.25 : 1;
  const bad = ctx.last5 <= -0.2, good = ctx.last5 >= 0.2, late = ctx.gp >= 5 && ctx.place > ctx.expected;
  const reactions = roster(w, user).map(p => {
    let v = tone === 'unir' ? 2.5 + (bad ? 2 : 0) + (locker < 55 ? 1.5 : 0)
      : tone === 'exigir' ? (bad ? 2.5 : good ? -3.5 : 0) + (has(p, 'profesional') || has(p, 'competitivo') ? 2 : 0) - (has(p, 'conflictivo') ? 4 : 0)
        : tone === 'felicitar' ? (good ? 4 : bad ? -2.5 : 1)
          : late ? 3.5 : 0.5;
    v = (v > 0 ? v * boost : v) + rng.range(-1, 1);
    bump(p, v * 0.5, v * 0.25);
    moodEvent(w, p, 'reunion', 'Reunión de equipo', v, addDays(w.date, 16));
    return { playerId: p.id, name: p.name, value: Math.round(v * 10) / 10 };
  });
  s.meeting = w.date;
  const avg = reactions.reduce((a, r) => a + r.value, 0) / Math.max(1, reactions.length);
  return { message: avg >= 3 ? 'La reunión ha sido un acierto: el equipo sale con otra cara.' : avg >= 1 ? 'El mensaje ha llegado a la mayoría.' : avg >= -1 ? 'La reunión no ha cambiado mucho las cosas.' : 'No era el momento: el equipo se ha quedado peor.', reactions };
}

export type Activity = 'cena' | 'familias' | 'escapada';
export const ACTIVITIES: Record<Activity, { label: string; text: string; cost: number }> = {
  cena: { label: 'Cena de equipo', cost: 6_000, text: 'Mejora algo el ánimo y la química.' },
  familias: { label: 'Día con las familias', cost: 9_000, text: 'Ayuda sobre todo a los que acaban de llegar.' },
  escapada: { label: 'Dos días de convivencia', cost: 28_000, text: 'Lo que más une y descansa. Necesita tres días sin partido.' },
};
export const ACTIVITY_DAYS = 40;

export function teamActivity(w: World, key: Activity): string {
  const a = ACTIVITIES[key], s = peopleOf(w), user = w.userClubId!, c = w.clubs[user];
  if (!a) throw new Error('Actividad no válida.');
  const left = s.activity ? ACTIVITY_DAYS - daysBetween(s.activity, w.date) : 0;
  if (left > 0) throw new Error(`La próxima actividad, dentro de ${left} días.`);
  const next = w.fixtures.filter(f => !f.result && (f.homeId === user || f.awayId === user)).map(f => f.date).sort()[0];
  if (key === 'escapada' && next && daysBetween(w.date, next) < 3) throw new Error('Hace falta tener tres días sin partido.');
  addFinance(w, user, `Actividad de equipo: ${a.label.toLowerCase()}`, -a.cost);
  s.activity = w.date;
  const list = roster(w, user), v = key === 'cena' ? 2.5 : key === 'familias' ? 2 : 4;
  for (const p of list) {
    const fresh = key === 'familias' && p.joined && daysBetween(p.joined, w.date) < 120;
    moodEvent(w, p, 'actividad', a.label, v + (fresh ? 3 : 0), addDays(w.date, key === 'escapada' ? 30 : 20));
    bump(p, v * 0.6, 1);
    if (key === 'escapada') p.fatigue = Math.max(0, (p.fatigue ?? 0) - 7);
  }
  const mins = key === 'escapada' ? 40 : key === 'cena' ? 14 : 8;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const k = pairKey(list[i].id, list[j].id); c.pairMinutes[k] = (c.pairMinutes[k] ?? 0) + mins; }
  return `${a.label}: el equipo lo agradece. Ha costado ${fmtMoney(a.cost)}.`;
}

// ---------- Capitán y mentores ----------
export function setCaptain(w: World, playerId: string): string {
  const p = mineOf(w, playerId), user = w.userClubId!, c = w.clubs[user];
  if (p.loan) throw new Error('Un jugador cedido no puede ser capitán.');
  const before = captainOf(w, user);
  if (before?.id === p.id && c.captain === p.id) return `${p.name} ya es el capitán.`;
  c.captain = p.id;
  if (before && before.id !== p.id) {
    moodEvent(w, before, 'brazalete', 'Perdió la capitanía', has(before, 'leal') ? -5 : -9, addDays(w.date, 60));
    bump(before, -6, -8);
  }
  bump(p, 6, 5);
  const inf = influence(w, p);
  if (inf < 35) for (const q of roster(w, user)) if (q !== p && influence(w, q) >= 58) moodEvent(w, q, 'capitan-elegido', 'No entiende quién lleva el brazalete', -3, addDays(w.date, 30));
  return `${p.name} es el nuevo capitán.${before && before.id !== p.id ? ` A ${before.name} no le ha hecho gracia.` : ''}${inf < 35 ? ' A algunos veteranos les ha sorprendido: tiene poco peso en el vestuario.' : has(p, 'lider') ? ' Es un líder: el vestuario lo notará.' : ''}`;
}

export const canMentor = (w: World, p: PlayerRecord) => p.age >= 27 && !p.loan && influence(w, p) >= 40 && !has(p, 'conflictivo');

export function setMentor(w: World, youngId: string, mentorId: string | null): string {
  const y = w.players[youngId];
  if (!y || y.teamId !== w.userClubId || y.age > 23) throw new Error('Los mentores son para jugadores de 23 años o menos.');
  if (!mentorId) { delete y.mentor; return `${y.name} ya no tiene mentor.`; }
  const m = mineOf(w, mentorId);
  if (!canMentor(w, m)) throw new Error(`${m.name} no puede ser mentor: hacen falta 27 años o más, peso en el vestuario y buen carácter.`);
  if (Object.values(w.players).filter(p => p.teamId === w.userClubId && p.mentor === m.id && p.id !== y.id).length >= 2) throw new Error(`${m.name} ya ayuda a dos jóvenes.`);
  y.mentor = m.id;
  bump(y, 3); bump(m, 1);
  return `${m.name} será el mentor de ${y.name}.`;
}

/** Mejora de la progresión con un mentor (1 = sin efecto) y, de vez en cuando, un rasgo que se pega */
export function mentorRate(w: World, p: PlayerRecord): number {
  const m = p.mentor ? w.players[p.mentor] : undefined;
  if (!m || m.teamId !== p.teamId) return 1;
  return has(m, 'profesional') || has(m, 'lider') ? 1.18 : 1.1;
}
const PASS: Trait[] = ['profesional', 'lider', 'competitivo', 'integrador', 'clutch'];
export function mentorMonth(w: World): void {
  const rng = makeRng(w);
  for (const p of Object.values(w.players)) {
    if (!p.mentor || p.teamId !== w.userClubId) continue;
    const m = w.players[p.mentor];
    if (!m || m.teamId !== p.teamId || p.age > 23) { delete p.mentor; continue; }
    const mine = traitsOf(p), t = traitsOf(m).filter(x => PASS.includes(x) && !mine.includes(x) && !(x === 'profesional' && mine.includes('irregular')) && !(x === 'clutch' && mine.includes('frio')) && !(x === 'integrador' && mine.includes('conflictivo')));
    if (mine.length < 2 && t.length && rng.chance(0.06)) {
      const got = rng.pick(t);
      p.traits = [...mine, got];
      addNews(w, 'staff', `${p.name} aprende de ${m.name}`, `De tanto trabajar juntos se le está pegando el carácter de su mentor. Rasgo nuevo: ${TRAITS[got].label.toLowerCase()}.`, { from: 'Segundo entrenador', important: false, links: [{ label: p.name, to: 'jugador/' + p.id }] });
    }
  }
}

// ---------- Disciplina ----------
const INCIDENT: Record<IncidentType, { title: (n: string) => string; body: (n: string, o?: string) => string; severity: number }> = {
  tarde: { severity: 1, title: n => `${n} llega tarde al entrenamiento`, body: n => `${n} se ha presentado veinte minutos tarde y sin avisar.` },
  bronca: { severity: 2, title: n => `Bronca en el entrenamiento con ${n}`, body: (n, o) => `${n} y ${o} han acabado encarándose tras una falta dura. Ha empezado ${n}.` },
  redes: { severity: 2, title: n => `${n} se queja en las redes`, body: n => `${n} ha publicado un mensaje criticando los minutos que tiene. Lo ha visto todo el mundo.` },
  noche: { severity: 3, title: n => `Una noche larga de ${n}`, body: n => `Han circulado fotos de ${n} de madrugada, a pocos días de un partido.` },
};
export const ACTION_LABEL: Record<string, string> = { olvidar: 'Lo dejaste pasar', avisar: 'Aviso en privado', multar: 'Multa', apartar: 'Apartado una semana' };

function incidentsDaily(w: World): void {
  const user = w.userClubId!, s = peopleOf(w), rng = makeRng(w);
  if (s.incidents[0] && daysBetween(s.incidents[0].date, w.date) < 9) return;
  const list = roster(w, user);
  for (const p of list) {
    if (p.injury) continue;
    const chance = 0.0006 * (has(p, 'conflictivo') ? 5 : has(p, 'irregular') ? 2 : has(p, 'profesional') ? 0.15 : 1) * (p.morale < 38 ? 2.5 : p.morale > 70 ? 0.6 : 1) * (p.age <= 24 ? 1.3 : 1);
    if (!rng.chance(chance)) continue;
    const kinds: IncidentType[] = ['tarde', 'tarde', 'noche', 'bronca', ...(p.morale < 50 ? ['redes' as const, 'redes' as const] : [])];
    const type = rng.pick(kinds), info = INCIDENT[type];
    const other = type === 'bronca' ? rng.pick(list.filter(q => q !== p)) : undefined;
    const before = s.incidents.filter(i => i.playerId === p.id && daysBetween(i.date, w.date) < 200).length;
    const severity = Math.min(3, info.severity + (before ? 1 : 0));
    const inc: Incident = { id: nextId(w, 'in'), date: w.date, playerId: p.id, name: p.name, type, severity, ...(other ? { otherId: other.id } : {}) };
    s.incidents = [inc, ...s.incidents].slice(0, 40);
    if (other) {
      const k = pairKey(p.id, other.id), c = w.clubs[user];
      c.pairMinutes[k] = Math.max(0, (c.pairMinutes[k] ?? 0) - 120);
      moodEvent(w, other, 'bronca', `Se encaró con ${p.name}`, -3, addDays(w.date, 20));
    }
    const fine = fineFor(p, severity);
    addNews(w, 'player', info.title(p.name), `${info.body(p.name, other?.name)}${before ? ' No es la primera vez.' : ''} El resto del equipo está pendiente de lo que haces.`,
      { from: 'Segundo entrenador', links: [{ label: p.name, to: 'jugador/' + p.id }, { label: 'Ir al vestuario', to: 'vestuario' }], decision: { type: 'discipline', payload: { playerId: p.id, incidentId: inc.id }, expires: addDays(w.date, 4), options: [
        { key: 'olvidar', label: 'Dejarlo pasar', hint: severity > 1 ? 'Él lo agradece; los más serios, no.' : 'Una vez no pasa nada.' },
        { key: 'avisar', label: 'Avisarle en privado', hint: 'Suficiente para algo leve.' },
        { key: 'multar', label: `Multarle con ${fmtMoney(fine)}`, hint: 'Lo normal si es serio. Le molestará.' },
        { key: 'apartar', label: 'Apartarle una semana', hint: 'No va convocado. Solo para algo grave o repetido.' },
      ] } });
    return;
  }
}
const fineFor = (p: PlayerRecord, severity: number) => Math.max(1000, roundMoney((p.contract?.salary ?? 0) * 0.008 * severity));

export function resolveIncident(w: World, incidentId: string, action: string): string {
  const inc = peopleOf(w).incidents.find(i => i.id === incidentId);
  const p = inc && w.players[inc.playerId];
  if (!inc || !p || p.teamId !== w.userClubId) throw new Error('Ese asunto ya está cerrado.');
  inc.action = action;
  const until = addDays(w.date, 25), hard = has(p, 'conflictivo') ? 1.6 : has(p, 'profesional') ? 0.5 : 1, sev = inc.severity;
  const group = (value: number, label: string, only: (q: PlayerRecord) => boolean = () => true) => { for (const q of roster(w, p.teamId!)) if (q !== p && only(q)) moodEvent(w, q, 'disciplina', label, value, addDays(w.date, 18)); };
  const serious = (q: PlayerRecord) => has(q, 'profesional') || has(q, 'lider') || influence(w, q) >= 60;
  if (action === 'olvidar') {
    bump(p, 1, 2);
    if (sev >= 2) { group(-3, 'Cree que se consiente demasiado', serious); return `Lo dejas pasar. ${p.name} respira, pero a los veteranos no les ha gustado.`; }
    return 'Lo dejas pasar.';
  }
  if (action === 'avisar') {
    bump(p, -1 * hard, 0);
    if (sev >= 3) group(-2, 'Esperaba más mano dura', serious);
    return `Hablas con ${p.name} en privado.${sev >= 3 ? ' Algunos esperaban algo más.' : ' Asunto zanjado.'}`;
  }
  if (action === 'multar') {
    const fine = fineFor(p, sev);
    addFinance(w, p.teamId!, `Multa a ${p.name}`, fine);
    const v = -(sev === 1 ? 6 : 4) * hard;
    moodEvent(w, p, 'multa', 'Le has multado', v, until); bump(p, v * 0.6, -3 * hard);
    if (sev >= 2) group(1.5, 'Las normas son para todos', serious); else group(-1.5, 'Multa exagerada', q => has(q, 'integrador') || has(q, 'conflictivo'));
    return `${p.name} paga ${fmtMoney(fine)}.${sev === 1 ? ' Para llegar tarde una vez, le parece excesivo.' : ''}`;
  }
  p.benched = addDays(w.date, 7);
  const v = -(sev >= 3 ? 7 : sev === 2 ? 9 : 13) * hard;
  moodEvent(w, p, 'apartado', 'Le apartaste del equipo', v, until); bump(p, v * 0.7, -6 * hard);
  if (sev >= 3) group(2, 'Las normas son para todos', serious); else if (sev === 1) group(-3, 'Castigo desproporcionado');
  return `${p.name} no irá convocado hasta el ${dm(p.benched)}.`;
}

// ---------- Rueda de prensa ----------
interface Answer { label: string; hint: string; run: (w: World, p?: PlayerRecord) => string }
interface Question { title: string; ask: (w: World, x: Ctx) => string; answers: Record<string, Answer> }
interface Ctx { rival: string; p?: PlayerRecord; ctx: MoodContext }
const team = (w: World, v: number, label: string, days = 8, f: (p: PlayerRecord) => number = () => 0) => { for (const p of roster(w, w.userClubId!)) moodEvent(w, p, 'prensa', label, v + f(p), addDays(w.date, days)); };
const fans = (w: World, d: number) => { const c = w.clubs[w.userClubId!]; c.fanMood = clamp((c.fanMood ?? 0.5) + d, 0.05, 0.95); };
const board = (w: World, d: number) => { const c = w.clubs[w.userClubId!]; c.boardConfidence = clamp(c.boardConfidence + d, 0, 100); };

export const QUESTIONS: Record<string, Question> = {
  grande: {
    title: 'Rueda de prensa antes del partido grande', ask: (_w, x) => `«Llega ${x.rival}. ¿Hasta dónde puede llegar este equipo mañana?»`,
    answers: {
      ambicion: { label: 'Salimos a ganar', hint: 'Enchufa a los competitivos y a la afición.', run: w => { team(w, 1.5, 'Tus palabras antes del partido', 5, p => (has(p, 'competitivo') ? 2 : has(p, 'frio') ? -3 : 0)); fans(w, 0.012); return 'El titular del día: «Salimos a ganar». La afición se anima.'; } },
      respeto: { label: 'Son favoritos, pero competiremos', hint: 'Quita presión a los más jóvenes.', run: w => { team(w, 0.8, 'Tus palabras antes del partido', 5, p => (p.age <= 22 || has(p, 'frio') ? 1.5 : has(p, 'competitivo') ? -1 : 0)); return 'Un mensaje prudente que quita presión al equipo.'; } },
      grupo: { label: 'Hablo de los míos: están trabajando muy bien', hint: 'Gusta en el vestuario.', run: w => { team(w, 1.6, 'Los elogiaste en público', 7); return 'Los jugadores agradecen que hables bien de ellos.'; } },
    },
  },
  racha: {
    title: 'Preguntas por la mala racha', ask: (_w, x) => `«Solo ${x.ctx.won5} de los últimos ${x.ctx.n5} partidos. ¿Qué está fallando?»`,
    answers: {
      yo: { label: 'El responsable soy yo', hint: 'Protege al equipo; a la junta le gusta menos.', run: w => { team(w, 3, 'Diste la cara por ellos', 12); for (const p of roster(w, w.userClubId!)) p.rapport = clamp(p.rapport + 1.5, 0, 100); board(w, -2); return 'El vestuario agradece que des la cara. En el palco toman nota.'; } },
      equipo: { label: 'Tenemos que dar todos un paso adelante', hint: 'Gusta a la junta; a algunos jugadores, no.', run: w => { team(w, -1, 'Les señalaste en público', 8, p => (has(p, 'profesional') || has(p, 'competitivo') ? 3 : has(p, 'conflictivo') ? -4 : 0)); board(w, 2); return 'La junta aprecia la exigencia. En el vestuario, división de opiniones.'; } },
      calma: { label: 'Paciencia: la temporada es larga', hint: 'Ni sube ni baja, pero la afición se impacienta.', run: w => { team(w, 0.8, 'Pediste calma en público', 8); fans(w, -0.012); return 'Pides calma. En la grada empiezan a impacientarse.'; } },
    },
  },
  buena: {
    title: 'Preguntas por la buena racha', ask: (_w, x) => `«${x.ctx.won5} victorias en los últimos ${x.ctx.n5} partidos. ¿Hay que soñar?»`,
    answers: {
      sonar: { label: 'Claro que sí, vamos a por todo', hint: 'La afición se ilusiona. La junta también espera más.', run: w => { team(w, 2, 'El equipo se ve capaz de todo', 10); fans(w, 0.025); board(w, -1); return 'La ciudad se ilusiona con el equipo.'; } },
      merito: { label: 'El mérito es de los jugadores', hint: 'Sube el ánimo de todos.', run: w => { team(w, 2.8, 'Les diste el mérito', 12); return 'El vestuario está encantado con tus palabras.'; } },
      pies: { label: 'Los pies en el suelo', hint: 'Evita que se relajen. Lo aprecian los profesionales.', run: w => { team(w, 0, 'Pediste no relajarse', 8, p => (has(p, 'profesional') ? 2.5 : 0.5)); board(w, 1); return 'Mensaje de prudencia. A la junta le ha gustado.'; } },
    },
  },
  jugador: {
    title: 'Preguntas por un jugador descontento', ask: (_w, x) => `«Se comenta que ${x.p?.name} no está a gusto. ¿Cuenta con él?»`,
    answers: {
      clave: { label: 'Es clave para nosotros', hint: 'Le sube la moral y la relación contigo.', run: (w, p) => { if (p) { moodEvent(w, p, 'prensa', 'Le defendiste en público', 6, addDays(w.date, 20)); bump(p, 4, 6); } return `${p?.name ?? 'El jugador'} lo ha leído y lo agradece.`; } },
      dentro: { label: 'Eso se habla dentro', hint: 'No echas leña al fuego.', run: (w, p) => { if (p) bump(p, 0, 1); return 'Cierras el tema. Los demás aprecian la discreción.'; } },
      ganar: { label: 'Aquí nadie tiene el puesto asegurado', hint: 'Gusta a los competitivos y a la junta. A él, no.', run: (w, p) => { if (p) { moodEvent(w, p, 'prensa', 'Le señalaste en público', -6, addDays(w.date, 20)); bump(p, -4, -6); } team(w, 0.5, 'Todos tienen que ganarse el puesto', 8, q => (has(q, 'competitivo') ? 1.5 : 0)); board(w, 1); return 'Un aviso a navegantes que no ha pasado desapercibido.'; } },
    },
  },
  ex: {
    title: 'Preguntas por un viejo conocido', ask: () => '',
    answers: {
      carino: { label: 'Le deseo lo mejor, menos mañana', hint: 'Gusta a la afición y en el vestuario.', run: w => { fans(w, 0.008); team(w, 1, 'Buenas palabras para un excompañero', 6); return 'Un mensaje elegante que cae bien.'; } },
      mios: { label: 'Prefiero hablar de los que están aquí', hint: 'Lo agradecen los tuyos.', run: w => { team(w, 2, 'Los defendiste en público', 8); return 'A los tuyos les ha gustado.'; } },
      rival: { label: 'Mañana es un rival más', hint: 'Enchufa a los competitivos.', run: w => { team(w, 0.4, 'Tus palabras antes del partido', 5, p => (has(p, 'competitivo') ? 2.5 : 0)); return 'Sin sentimentalismos.'; } },
    },
  },
  cuenta: {
    title: 'Preguntas por una cuenta pendiente', ask: () => '',
    answers: {
      revancha: { label: 'Claro que hay ganas de revancha', hint: 'Anima a la afición y a los competitivos. A los que se encogen les pesa.', run: w => { team(w, 1, 'Pediste revancha', 5, p => (has(p, 'competitivo') || has(p, 'clutch') ? 2.5 : has(p, 'frio') ? -3 : 0)); fans(w, 0.015); return 'El partido se calienta.'; } },
      aprender: { label: 'Aprendimos de aquello', hint: 'Gusta a la junta y a los profesionales.', run: w => { team(w, 0.8, 'Hablaste de aprender', 7, p => (has(p, 'profesional') ? 1.5 : 0)); board(w, 1); return 'Un mensaje maduro.'; } },
      pasado: { label: 'El pasado no juega', hint: 'Quita presión a los jóvenes.', run: w => { team(w, 0.8, 'Quitaste presión', 5, p => (p.age <= 22 || has(p, 'frio') ? 1.5 : 0)); return 'Le quitas importancia.'; } },
    },
  },
  banquillo: {
    title: 'Preguntas por tu antiguo club', ask: () => '',
    answers: {
      gracias: { label: 'Allí me trataron bien', hint: 'Queda bien en todas partes.', run: w => { fans(w, 0.005); team(w, 0.6, 'Tus palabras antes del partido', 5); return 'Aplausos en las dos ciudades.'; } },
      demostrar: { label: 'Tengo algo que demostrar', hint: 'El equipo lo hace suyo. La junta prefiere otro tono.', run: w => { team(w, 2.2, 'Quieren ganar este partido por ti', 5); board(w, -1); return 'El vestuario se conjura.'; } },
      hoy: { label: 'Mi equipo es este', hint: 'Lo aprecian la junta y la afición.', run: w => { fans(w, 0.01); board(w, 1); return 'Justo lo que querían oír aquí.'; } },
    },
  },
  presion: {
    title: 'Preguntas por tu futuro', ask: () => '«Se habla de que tu puesto está en el aire. ¿Te sientes respaldado?»',
    answers: {
      junta: { label: 'Tengo el apoyo del club', hint: 'La junta agradece el gesto.', run: w => { board(w, 3); return 'La junta valora que no eches más leña al fuego.'; } },
      trabajo: { label: 'Solo pienso en el próximo partido', hint: 'El equipo se centra.', run: w => { team(w, 1.5, 'Quitaste ruido de encima', 8); return 'Desvías la atención hacia el partido.'; } },
      reto: { label: 'Que me juzguen al final de temporada', hint: 'Une al vestuario, pero la junta frunce el ceño.', run: w => { team(w, 3, 'Diste la cara', 12); board(w, -3); return 'El equipo cierra filas contigo. En los despachos no ha gustado.'; } },
    },
  },
};

function pressDaily(w: World): void {
  const user = w.userClubId!, s = peopleOf(w);
  if (w.phase !== 'regular' && w.phase !== 'playoffs') return;
  if (s.press && daysBetween(s.press, w.date) < 11) return;
  // Si el partido trae historia, la pregunta va por ahí, salvo que esté en juego tu puesto
  const told = w.clubs[user].boardConfidence < 30 ? null : storyQuestion(w);
  if (told) {
    s.press = w.date;
    addNews(w, 'info', QUESTIONS[told.topic].title, told.text, { from: 'Gabinete de prensa', important: false, decision: { type: 'press', payload: { topic: told.topic, storyId: told.storyId }, expires: addDays(w.date, 2),
      options: Object.entries(QUESTIONS[told.topic].answers).map(([key, a]) => ({ key, label: a.label, hint: a.hint })) } });
    return;
  }
  const next = nextDay(w);
  const f = next?.today.find(x => x.homeId === user || x.awayId === user);
  // La víspera de un partido propio
  if (!f || !next || daysBetween(w.date, next.day) !== 1) return;
  const ctx = moodContext(w, user), rivalId = f.homeId === user ? f.awayId : f.homeId;
  const list = [...roster(w, user)].sort((a, b) => overall(b) - overall(a));
  const upset = list.slice(0, 9).find(p => p.wantsOut || p.morale < 38);
  const rivalPlace = w.clubs[rivalId] && leagueIdOf(w, rivalId) === leagueIdOf(w, user) ? standings(w).findIndex(r => r.clubId === rivalId) + 1 : 0;
  const topic = w.clubs[user].boardConfidence < 30 ? 'presion' : ctx.n5 >= 5 && ctx.won5 <= 1 ? 'racha' : upset ? 'jugador'
    : f.phase === 'playoff' || f.phase === 'ko' || (ctx.gp >= 4 && rivalPlace >= 1 && rivalPlace <= 3) ? 'grande' : ctx.n5 >= 5 && ctx.won5 >= 5 ? 'buena' : null;
  if (!topic || !makeRng(w).chance(0.6)) return;
  s.press = w.date;
  const q = QUESTIONS[topic];
  addNews(w, 'info', q.title, q.ask(w, { rival: clubInfo(w, rivalId).name, p: upset, ctx }), {
    from: 'Gabinete de prensa', important: false, decision: { type: 'press', payload: { topic, ...(topic === 'jugador' && upset ? { playerId: upset.id } : {}) }, expires: addDays(w.date, 2),
      options: Object.entries(q.answers).map(([key, a]) => ({ key, label: a.label, hint: a.hint })) } });
}

export function answerPress(w: World, topic: string, option: string, p?: PlayerRecord): string {
  const a = QUESTIONS[topic]?.answers[option];
  if (!a) throw new Error('Respuesta no válida.');
  return a.run(w, p && p.teamId === w.userClubId ? p : undefined);
}

/** Lo que pasa cada día en el vestuario del usuario */
export function peopleDaily(w: World): void {
  if (!w.userClubId || w.phase === 'chooseClub' || w.phase === 'offseason') return;
  for (const p of roster(w, w.userClubId)) if (p.benched && p.benched < w.date) delete p.benched;
  if (w.phase === 'regular') incidentsDaily(w);
  pressDaily(w);
}
