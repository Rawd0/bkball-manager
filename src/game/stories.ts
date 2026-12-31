// Historias: hilos que nacen de lo que haces, se quedan dormidos y vuelven cuando hay un motivo.
//
//  - cesion: un joven tuyo que sale a jugar. Si destaca, su agente pregunta por su regreso y lo que contestes se comprueba después.
//  - ex: uno que se fue de tu club. Vuelve cuando os enfrentáis, cuando cambia de equipo o cuando queda libre.
//  - fallido: un fichaje que no se cerró. Igual.
//  - rival: un club que te eliminó (cuenta pendiente) o con el que te has cruzado muchas veces (rivalidad).
//  - promesa: una promesa que no cumpliste.
//  - banquillo: un club que dejaste.
//
// Todo sale de hechos de la partida. La prensa cuenta lo que tiene consecuencias; lo menor se junta los lunes en una sola noticia.
// El azar de aquí no usa el de la partida, para que una noticia nunca cambie un partido.
import { overall, pir } from '../engine/engine.js';
import type { GameResult } from '../engine/types.js';
import { remember } from './agents.js';
import { clubInfo, compInfo } from './competitions.js';
import { inSpain } from './countries.js';
import { addDays } from './dates.js';
import type { Fixture, MarketMove, PlayerRecord, World } from './model.js';
import { moodEvent } from './mood.js';
import type { Negotiation } from './negotiation.js';
import { hash01 } from './personality.js';
import { addPress } from './press.js';
import { recentMpg } from './roles.js';
import { addNews, nextId, roster } from './world.js';

export type StoryKind = 'cesion' | 'ex' | 'fallido' | 'rival' | 'promesa' | 'banquillo';
export interface Beat { date: string; text: string; /** Menor: va al resumen semanal */ minor?: boolean }
export interface Story {
  id: string; kind: StoryKind; since: string; last: string;
  playerId?: string; name?: string;
  /** Club del otro lado: donde juega ahora, el rival o el que dejaste */
  clubId?: string | null;
  beats: Beat[];
  closed?: string;
  /** Veces que os habéis enfrentado desde que empezó */
  met?: number;
  /** Cosas que solo pasan una vez por temporada, con la última en que pasaron */
  once?: Record<string, number>;
  /** Club que dirigías cuando empezó */
  from: string;
  /** Le prometiste sitio al volver, en esa temporada */
  word?: number;
}
export interface Stories {
  /** Club del usuario la última vez que se miró */
  club: string;
  list: Story[];
  /** Peso de los cruces con cada club */
  duels: Record<string, number>;
}
const MAX = 40, BEATS = 12;
const n1 = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const at = (p: PlayerRecord) => p.teamId ?? p.abroad?.clubId ?? null;
const clubName = (w: World, id?: string | null) => (id ? clubInfo(w, id).name : 'otro club');
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const linkTo = (p: PlayerRecord, contract = false) => ({ label: contract ? `Negociar con ${p.name}` : p.name, to: `jugador/${p.id}${contract ? '?ver=contrato' : ''}` });

export const storiesOf = (w: World): Stories => (w.stories ??= { club: w.userClubId ?? '', list: [], duels: {} });
export const storyTitle = (w: World, s: Story): string => {
  const club = clubName(w, s.clubId), weight = s.clubId ? w.stories?.duels[s.clubId] ?? 0 : 0;
  return s.kind === 'cesion' ? `La cesión de ${s.name}` : s.kind === 'ex' ? `${s.name}, al otro lado` : s.kind === 'fallido' ? `${s.name}, el fichaje que no fue`
    : s.kind === 'promesa' ? `La promesa a ${s.name}` : s.kind === 'banquillo' ? `Tu pasado en ${club}` : weight >= 4 ? `Rivalidad con ${club}` : `Cuenta pendiente con ${club}`;
};
const find = (w: World, kind: StoryKind, id: string) => w.stories?.list.find(s => s.kind === kind && (s.playerId ?? s.clubId) === id);

/** Añade un hecho; si la historia estaba cerrada, vuelve a abrirse */
function beat(w: World, s: Story, text: string, minor = false): void {
  s.beats = [...s.beats, { date: w.date, text, ...(minor ? { minor } : {}) }].slice(-BEATS);
  s.last = w.date;
  delete s.closed;
}
const end = (w: World, s: Story, text?: string, minor = false) => { if (text) beat(w, s, text, minor); s.closed = w.date; };
/** Solo una vez por temporada */
function once(w: World, s: Story, key: string): boolean {
  if (s.once?.[key] === w.season) return false;
  (s.once ??= {})[key] = w.season;
  return true;
}
function open(w: World, kind: StoryKind, who: { p?: PlayerRecord; clubId?: string | null }, text: string): Story {
  const st = storiesOf(w), old = find(w, kind, who.p?.id ?? who.clubId ?? '');
  if (old) { old.from = w.userClubId!; old.clubId = who.clubId ?? null; old.met = 0; beat(w, old, text); return old; }
  const s: Story = { id: nextId(w, 'hs'), kind, since: w.date, last: w.date, from: w.userClubId!, clubId: who.clubId ?? null, ...(who.p ? { playerId: who.p.id, name: who.p.name } : {}), beats: [{ date: w.date, text }] };
  st.list.unshift(s);
  if (st.list.length > MAX) {
    const drop = [...st.list].reverse().find(x => x.closed) ?? st.list.at(-1)!;
    st.list = st.list.filter(x => x !== drop);
  }
  return s;
}
/** El hecho contado por la prensa, en tercera persona */
function neutral(w: World, s: Story, text: string): string {
  const team = clubName(w, s.from), club = clubName(w, s.clubId), me = w.managerName;
  const swap: [RegExp, string][] = [[/^Te eliminan/, `${club} eliminó a ${team}`], [/^Los eliminas/, `${team} eliminó a ${club}`], [/^Pierdes la final/, `${team} perdió la final`], [/^Les ganas la final/, `${team} ganó la final`],
    [/^Te destituyeron/, `El club destituyó a ${me}`], [/^Dejaste el club/, `${me} dejó el club`], [/conversaciones contigo/, `conversaciones con ${team}`], [/^Mientras negociabais/, `Mientras negociaba con ${team}`], [/^Ganas (?=\d)/, `${team} ganó `], [/^Pierdes (?=\d)/, `${team} perdió `], [/contra tu equipo\. Ganas/, `contra ${team}, que ganó`], [/contra tu equipo\. Pierdes/, `contra ${team}, que perdió`]];
  return swap.reduce((t, [a, b]) => t.replace(a, b), text);
}
const press = (w: World, s: Story, headline: string, body: string) => addPress(w, { tag: s.playerId ? 'jugador' : 'equipo', clubId: w.userClubId ?? undefined, ...(s.playerId ? { playerId: s.playerId } : {}), headline, body });

// ---------- De dónde nacen ----------
/** Un movimiento de uno de los tuyos (se llama antes de que cambie de club) */
export function storyMove(w: World, p: PlayerRecord, m: Pick<MarketMove, 'kind'> & { from: string | null; to: string | null; fee?: number }): void {
  const user = w.userClubId;
  if (!user || m.from !== user || m.to === user) return;
  if (m.kind === 'cesion') {
    // Los que habían venido cedidos a tu club solo vuelven a su casa
    if (p.age <= 23 && !p.loan) open(w, 'cesion', { p, clubId: m.to }, `Sale cedido a ${clubName(w, m.to)} para tener minutos.`);
    return;
  }
  if (p.loan) return;
  for (const kind of ['cesion', 'promesa'] as const) { const s = find(w, kind, p.id); if (s && !s.closed) end(w, s); }
  const list = roster(w, user).map(overall).sort((a, b) => b - a);
  const mattered = (!p.youth && overall(p) >= (list[Math.min(7, list.length - 1)] ?? 0)) || (p.academy === user && p.age <= 25 && p.potential >= (list[4] ?? 0));
  if (!mattered || p.contract?.until) return;
  const asked = p.wantsOut ? ' Había pedido salir.' : '', broken = find(w, 'promesa', p.id) ? ' No olvida la promesa que no cumpliste.' : '';
  open(w, 'ex', { p, clubId: m.to }, (m.kind === 'clausula' ? `${clubName(w, m.to)} paga su cláusula y se lo lleva.` : m.to ? `Se va traspasado a ${clubName(w, m.to)}.` : w.phase === 'offseason' ? 'Termina su contrato y se marcha libre.' : 'Le das de baja y queda libre.') + asked + broken);
}
/** Una negociación en la que hiciste alguna oferta y no salió */
export function storyFailed(w: World, n: Negotiation, p: PlayerRecord): void {
  if (n.kind === 'renew' || !n.rounds.some(r => r.by === 'club') || find(w, 'ex', p.id)) return;
  const list = roster(w, w.userClubId!).map(overall).sort((a, b) => b - a);
  if (overall(p) < (list[Math.min(7, list.length - 1)] ?? 0)) return;
  open(w, 'fallido', { p, clubId: at(p) }, n.status === 'broken' ? 'Su agente rompió las conversaciones contigo.' : at(p) && at(p) !== n.from ? `Mientras negociabais, firmó por ${clubName(w, at(p))}.` : 'Se acabó el plazo sin acuerdo.');
}
export function storyBroken(w: World, p: PlayerRecord, text: string): void { open(w, 'promesa', { p, clubId: w.userClubId }, text); }
export function storyKept(w: World, p: PlayerRecord): void {
  const s = find(w, 'promesa', p.id);
  if (s && !s.closed) end(w, s, 'Esta vez sí cumpliste tu palabra. Asunto cerrado.', true);
}

// ---------- Cada día ----------
export function storiesDaily(w: World): void {
  const user = w.userClubId;
  if (!user) return;
  const st = storiesOf(w);
  if (st.club !== user) changedBench(w, st);
  for (const s of st.list) if (s.playerId) follow(w, s);
  if (w.date.endsWith('-01') && w.phase === 'regular') for (const s of st.list) monthly(w, s);
  // Lo que lleva mucho sin moverse se cierra solo (puede volver si pasa algo)
  for (const s of st.list) if (!s.closed && days(s.last, w.date) > (s.kind === 'rival' || s.kind === 'banquillo' ? 760 : 500)) s.closed = w.date;
  eve(w);
  if (new Date(w.date + 'T12:00:00Z').getUTCDay() === 1) weekly(w);
}

/** Has cambiado de banquillo: lo del vestuario anterior se queda allí, y ese club pasa a tener historia contigo */
function changedBench(w: World, st: Stories): void {
  const old = st.club;
  st.club = w.userClubId!;
  for (const s of st.list) if (s.kind === 'cesion' || s.kind === 'promesa' || s.kind === 'rival') { s.closed ??= w.date; delete s.word; }
  st.duels = {};
  const back = find(w, 'banquillo', st.club);
  if (back && !back.closed) end(w, back, 'Vuelves a su banquillo.');
  if (!old || old === st.club) return;
  const fired = w.career?.stints.find(x => x.clubId === old && x.reason === 'destituido');
  open(w, 'banquillo', { clubId: old }, fired ? 'Te destituyeron.' : 'Dejaste el club para entrenar en otro sitio.');
}

/** Dónde está ahora el jugador de cada historia */
function follow(w: World, s: Story): void {
  const user = w.userClubId!, p = w.players[s.playerId!];
  if (!p) { if (!s.closed) end(w, s, 'Se ha retirado.', true); return; }
  const now = at(p);
  if (s.kind === 'cesion') {
    if (s.closed && !s.word) return;
    if (!p.loan && now === user && s.clubId !== user) {
      s.clubId = user;
      if (s.word) beat(w, s, 'Vuelve de su cesión con tu palabra de que tendrá sitio.');
      else end(w, s, 'Vuelve de su cesión.', true);
    } else if (now !== s.clubId) {
      // Se va otra vez sin haber tenido su oportunidad
      if (s.word) { delete s.word; remember(w, p, 'rota', -8, `Le dijiste que ${p.name} tendría sitio al volver y lo dejaste salir.`); }
      s.clubId = now;
      end(w, s, now ? `Se marcha a ${clubName(w, now)}.` : 'Deja el club.');
    }
    return;
  }
  if (s.kind === 'promesa' || now === s.clubId) return;
  s.clubId = now;
  s.met = 0;
  if (now === user) {
    const same = s.from === user;
    end(w, s, s.kind === 'ex' ? 'Vuelve a jugar para ti.' : 'A la segunda, sí: firma por tu club.');
    press(w, s, s.kind === 'ex' ? (same ? `${p.name} vuelve a casa` : `${p.name} se reencuentra con ${w.managerName}`) : `${p.name}, a la segunda`, s.kind === 'ex' ? (same ? `Se marchó en ${s.since.slice(0, 4)} y regresa a ${clubName(w, user)}.` : `Coincidieron en ${clubName(w, s.from)} y vuelven a trabajar juntos en ${clubName(w, user)}.`) : `${clubName(w, user)} ya lo intentó una vez y no salió. Ahora sí.`);
  } else if (now) beat(w, s, `Ficha por ${clubName(w, now)}.`, true);
  else {
    beat(w, s, 'Queda libre.');
    addNews(w, 'transfer', `${p.name} vuelve a estar libre`, `${s.kind === 'ex' ? 'Jugó para ti' : 'Estuviste cerca de ficharlo'}${s.beats[0] ? ` (${s.beats[0].text.replace(/\.$/, '').toLowerCase()})` : ''}. Ahora se puede hablar con él sin pagar traspaso.`, { from: 'Dirección deportiva', important: false, links: [linkTo(p, true)] });
  }
}

/** El día 1: cómo les va a los que están fuera */
function monthly(w: World, s: Story): void {
  const p = s.playerId ? w.players[s.playerId] : undefined, user = w.userClubId!;
  if (!p) return;
  const gp = p.stats.gp, pts = gp ? p.stats.pts / gp : 0, val = gp ? p.stats.pir / gp : 0;
  if (s.kind === 'cesion' && p.loan?.from === user && !s.closed) {
    if (gp < 6 || p.injury || (p.recentMin?.length ?? 0) < 4) return;
    const m = recentMpg(p), club = clubName(w, p.teamId);
    if (m >= 17 && val >= 8.5 && once(w, s, 'destaca')) {
      beat(w, s, `Destaca: ${n1(pts)} puntos y ${n1(val)} de valoración en ${n1(m)} minutos.`);
      press(w, s, `${p.name} se hace grande en ${club}`, `Promedia ${n1(pts)} puntos y ${n1(val)} de valoración. En ${clubName(w, user)} ya preguntan por su regreso.`);
      if (!s.word) addNews(w, 'transfer', `El agente de ${p.name} pregunta por su regreso`, `Está destacando en ${club}: ${n1(pts)} puntos en ${n1(m)} minutos. Quiere saber si tendrá sitio cuando vuelva.`,
        { from: 'Dirección deportiva', important: true, links: [linkTo(p)], decision: { type: 'historia', payload: { storyId: s.id, playerId: p.id }, expires: addDays(w.date, 14), options: [
          { key: 'sitio', label: 'Prometerle un sitio en la rotación', hint: 'Unos 12 minutos o más la próxima temporada. Se comprobará en enero.' },
          { key: 'ganar', label: 'Tendrá que ganárselo', hint: 'No te compromete a nada.' },
          { key: 'fuera', label: 'Que siga creciendo fuera', hint: 'Sincero, aunque no era lo que querían oír.' },
        ] } });
    } else if (m < 8 && w.date.slice(5, 7) !== '10' && once(w, s, 'apenas')) beat(w, s, `Apenas juega en ${club}: ${n1(m)} minutos.`, true);
    return;
  }
  // Lo que le prometiste al volver
  if (s.kind === 'cesion' && s.word === w.season && p.teamId === user && !p.loan && w.date.slice(5, 7) === '01') {
    delete s.word;
    const m = gp ? p.stats.min / gp : 0;
    if (gp >= 6 && m >= 11) { end(w, s, `Tiene el sitio que le prometiste: ${n1(m)} minutos por partido.`); p.morale = Math.min(100, p.morale + 5); remember(w, p, 'cumplida', 6, `${p.name} volvió de su cesión y tuvo el sitio que le prometiste.`); }
    else if (p.injury || gp < 6) end(w, s, 'Las lesiones no le dejaron aprovechar el sitio que le prometiste.', true);
    else {
      end(w, s, `Le prometiste un sitio y juega ${n1(m)} minutos.`);
      moodEvent(w, p, 'promesa-rota', 'No tuvo el sitio que le prometiste', -10, addDays(w.date, 60)); p.morale = Math.max(0, p.morale - 10);
      remember(w, p, 'rota', -8, `Le prometiste a ${p.name} un sitio al volver de su cesión y no lo tuvo.`);
      addNews(w, 'player', `${p.name}: «Me dijiste que tendría sitio»`, `Volvió de su cesión con tu palabra y juega ${n1(m)} minutos por partido. Él y su agente están dolidos.`, { from: p.name, important: true, links: [linkTo(p)] });
    }
    return;
  }
  if ((s.kind === 'ex' || s.kind === 'fallido') && p.teamId && p.teamId !== user && !s.closed) {
    if (gp >= 8 && val >= 15 && once(w, s, 'brilla')) beat(w, s, `Brilla en ${clubName(w, p.teamId)}: ${n1(pts)} puntos y ${n1(val)} de valoración.`, true);
    if (w.date.slice(5, 7) === '02' && p.contract?.years === 1 && !(w.futures ?? []).some(f => f.playerId === p.id) && once(w, s, 'acaba')) {
      beat(w, s, 'Acaba contrato en junio.');
      addNews(w, 'transfer', `${p.name} acaba contrato en junio`, `${s.kind === 'ex' ? 'Jugó para ti' : 'Estuviste cerca de ficharlo'} y ahora puedes hablar con él para la próxima temporada sin pagar traspaso.`, { from: 'Dirección deportiva', important: false, links: [linkTo(p, true)] });
    }
  }
}

/** Contestas al agente del cedido */
export function answerStory(w: World, storyId: string, option: string): string {
  const s = w.stories?.list.find(x => x.id === storyId), p = s?.playerId ? w.players[s.playerId] : undefined;
  if (!s || !p || p.loan?.from !== w.userClubId) return 'Ya no está cedido: no hay nada que contestar.';
  if (option === 'sitio') {
    s.word = w.season + 1; p.morale = Math.min(100, p.morale + 8);
    beat(w, s, 'Le prometes un sitio en la rotación cuando vuelva.');
    remember(w, p, 'gesto', 2, `Te comprometiste a que ${p.name} tenga sitio al volver.`);
    return `${p.name} está encantado. La próxima temporada tendrá que jugar unos 12 minutos: en enero se verá.`;
  }
  if (option === 'fuera') { p.morale = Math.max(0, p.morale - 3); beat(w, s, 'Le dices que es mejor que siga creciendo fuera.', true); return 'Agradecen la sinceridad, aunque esperaban otra cosa.'; }
  beat(w, s, 'Le dices que tendrá que ganarse el sitio.', true);
  return `${p.name} se lo toma como un reto.`;
}

// ---------- Los partidos ----------
const ORDER: StoryKind[] = ['banquillo', 'ex', 'rival', 'fallido'];
/** Historias que vuelven con un partido, de la que más cuenta a la que menos */
export function storiesFor(w: World, f: Pick<Fixture, 'homeId' | 'awayId'>): Story[] {
  const rival = f.homeId === w.userClubId ? f.awayId : f.homeId;
  return (w.stories?.list ?? []).filter(s => s.clubId === rival && ORDER.includes(s.kind) && (!s.closed || days(s.closed, w.date) < 400 && s.kind === 'rival' && (w.stories!.duels[rival] ?? 0) >= 4) && (s.playerId ? !w.players[s.playerId]?.injury : true))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (b.playerId ? overall(w.players[b.playerId]) : 0) - (a.playerId ? overall(w.players[a.playerId]) : 0));
}
const official = (f: Fixture) => f.comp !== 'amistoso';
/** Una frase para la previa */
export function storyLine(w: World, s: Story): string {
  const last = s.beats.filter(b => !b.minor).at(-1) ?? s.beats.at(-1), club = clubName(w, s.clubId), weight = w.stories?.duels[s.clubId ?? ''] ?? 0;
  if (s.kind === 'ex') return `${s.name} se enfrenta a su antiguo ${s.from === w.userClubId ? 'equipo' : 'entrenador'}${s.met ? '' : ' por primera vez desde que os separasteis'}.`;
  if (s.kind === 'fallido') return `Enfrente está ${s.name}, al que quisiste fichar.`;
  if (s.kind === 'banquillo') return `Te mides a ${club}, tu antiguo club.`;
  return weight >= 4 ? `Otro capítulo de una rivalidad: ${last?.text ?? ''}`.trim() : `Hay una cuenta pendiente: ${last?.text ?? ''}`.trim();
}

/** Partido oficial tuyo de mañana */
function tomorrow(w: World): Fixture | undefined {
  const day = addDays(w.date, 1);
  return w.fixtures.find(f => !f.result && f.date === day && (f.homeId === w.userClubId || f.awayId === w.userClubId) && official(f));
}
/** La víspera, la prensa recupera el contexto */
function eve(w: World): void {
  const f = tomorrow(w);
  if (!f) return;
  const s = storiesFor(w, f)[0];
  // Las de siempre no se repiten cada mes
  if (!s || (s.met && s.kind !== 'rival' && f.phase !== 'ko' && f.phase !== 'playoff') || !once(w, s, `antes${s.met ?? 0}${f.phase}`)) return;
  const club = clubName(w, s.clubId), home = f.homeId === w.userClubId, first = s.beats[0]?.text ?? '';
  const met = s.beats.filter(b => !b.minor && b.text.includes('contra tu equipo')).at(-1);
  const story = s.kind === 'ex' ? `${s.name} dejó ${clubName(w, s.from)} en ${s.beats[0]?.date.slice(0, 4)}.${/Había pedido salir/.test(first) ? ' Había pedido salir.' : ''}${met ? ` La última vez: ${neutral(w, s, met.text)}` : ''}`
    : s.beats.filter(b => !b.minor).slice(-2).map(b => neutral(w, s, b.text)).join(' ');
  const head = s.kind === 'ex' ? (s.from !== w.userClubId ? `${s.name} se cruza con ${w.managerName}` : home ? `${s.name} vuelve a la que fue su pista` : `${s.name} espera a sus excompañeros`) : s.kind === 'fallido' ? `${s.name} pudo jugar en el otro banquillo`
    : s.kind === 'banquillo' ? (home ? `${w.managerName} recibe a su pasado` : `${w.managerName} regresa a ${club}`) : (w.stories!.duels[s.clubId!] ?? 0) >= 4 ? `${clubName(w, w.userClubId)} y ${club}, otra vez` : `Cuentas pendientes con ${club}`;
  press(w, s, head, `Mañana ${home ? `llega ${club}` : `toca visitar a ${club}`}. ${story}`);
}

/** Pregunta para la rueda de prensa de la víspera, si el partido trae historia */
export function storyQuestion(w: World): { topic: string; text: string; storyId: string } | null {
  const f = tomorrow(w), s = f && storiesFor(w, f)[0];
  if (!s || s.met && s.kind !== 'rival' || hash01(`${w.id}|${s.id}|${w.date}|rueda`) > 0.75) return null;
  const club = clubName(w, s.clubId);
  return { storyId: s.id, ...(s.kind === 'ex' ? { topic: 'ex', text: `«Mañana se cruza con ${s.name}, ahora en ${club}. ¿Se le echa de menos?»` }
    : s.kind === 'fallido' ? { topic: 'ex', text: `«${s.name} estuvo a punto de firmar con ustedes y mañana juega con ${club}. ¿Se arrepiente de algo?»` }
      : s.kind === 'banquillo' ? { topic: 'banquillo', text: `«Mañana se mide a ${club}, su antiguo equipo. ¿Es un partido especial?»` }
        : { topic: 'cuenta', text: `«Otra vez ${club}. ¿Hay ganas de revancha?»` }) };
}
/** Lo que dijiste también queda en la historia */
export function storyQuote(w: World, storyId: string, said: string): void {
  const s = w.stories?.list.find(x => x.id === storyId);
  if (s) beat(w, s, `En la víspera dijiste: «${said}».`, true);
}

/** Tras un partido tuyo: desenlace de las historias que había y, si ha decidido algo, una nueva cuenta */
export function storiesAfterMatch(w: World, f: Fixture, game: GameResult | null): void {
  const user = w.userClubId;
  if (!user || !f.result || !official(f) || (f.homeId !== user && f.awayId !== user)) return;
  const home = f.homeId === user, rival = home ? f.awayId : f.homeId, us = home ? f.result.home : f.result.away, them = home ? f.result.away : f.result.home, won = us > them, score = `${us}-${them}`;
  const club = clubName(w, rival), side = game && (home ? game.away : game.home), st = storiesOf(w);
  let told = false;
  for (const s of storiesFor(w, f)) {
    if (s.kind === 'rival') continue;
    const line = s.playerId ? side?.players.find(l => l.playerId === s.playerId) : undefined;
    if (s.playerId && (!line || !line.seconds)) continue;
    s.met = (s.met ?? 0) + 1;
    const said = s.beats.at(-1)?.minor && s.beats.at(-1)!.text.startsWith('En la víspera') && days(s.beats.at(-1)!.date, f.date) <= 2 ? ` ${s.beats.at(-1)!.text.replace('dijiste', `${w.managerName} había dicho`)}` : '';
    const result = `${won ? 'Ganas' : 'Pierdes'} ${score}.`, team = clubName(w, user);
    beat(w, s, line ? `${line.pts} puntos y ${pir(line)} de valoración contra tu equipo. ${result}` : cap(result));
    if (!told && (s.met === 1 || (line && pir(line) >= 22))) {
      told = true;
      press(w, s, line ? (pir(line) >= 18 ? (won ? `${s.name} brilla, pero no le alcanza` : `${s.name} castiga a su ${s.kind === 'ex' ? (s.from === user ? 'exequipo' : 'antiguo entrenador') : 'pretendiente'}`) : pir(line) >= 9 ? `${s.name} cumple en el reencuentro` : `Noche discreta de ${s.name} en el reencuentro`) : won ? `${w.managerName} gana a su pasado` : `${club} se lleva el reencuentro con ${w.managerName}`, `${line ? `${s.name} terminó con ${line.pts} puntos y ${pir(line)} de valoración. ` : ''}${team} ${won ? 'gana' : 'pierde'} ${score}.${said}`);
    }
    if (s.met >= 2) s.closed = w.date;
  }
  // Cruces que deciden
  const series = f.seriesId ? w.series.find(x => x.id === f.seriesId) ?? w.comps.find(c => c.id === f.comp)?.series.find(x => x.id === f.seriesId) : undefined;
  const decided = series?.winner, old = find(w, 'rival', rival), weight = st.duels[rival] ?? 0;
  const comp = !f.comp || f.comp === 'liga' ? 'los playoffs' : f.comp === 'copa' && inSpain(w) ? 'la Copa' : compInfo(w, f.comp as Parameters<typeof compInfo>[1]).the;
  if (decided) {
    st.duels[rival] = weight + (decided === user ? 1 : 2);
    const final = 'round' in series ? /^(gran )?final$/i.test(series.round) : 'stage' in series && series.stage === 'F', tail = series.bestOf > 1 ? ' en el último partido' : '';
    const text = decided === user ? `${final ? 'Les ganas la final' : 'Los eliminas'} en ${comp}: ${score}${tail}.` : `${final ? 'Pierdes la final' : 'Te eliminan'} en ${comp}: ${score}${tail}.`;
    if (decided !== user) { const s = open(w, 'rival', { clubId: rival }, text); if (weight) press(w, s, `${club}, otra vez la piedra en el camino`, `${neutral(w, s, text)} No es la primera vez que se cruzan en un momento así.`); }
    else if (old && !old.closed) {
      beat(w, old, text);
      press(w, old, `Revancha ante ${club}`, `${neutral(w, old, text)} Quedaba una cuenta pendiente y se ha saldado en el mejor momento.`);
      if (st.duels[rival] < 4) old.closed = w.date;
    } else if (st.duels[rival] >= 4) open(w, 'rival', { clubId: rival }, text);
  } else if (old && !old.closed && !f.seriesId) {
    if (won && weight < 4) { end(w, old, `Ganas ${score} y te tomas la revancha.`); press(w, old, `${clubName(w, user)} se toma la revancha`, `${score} ante ${club}, que le había dejado una espina.`); }
    else beat(w, old, `${won ? 'Ganas' : 'Pierdes'} ${score}.`, true);
  }
}

/** Los lunes, lo menor de la semana en una sola noticia */
function weekly(w: World): void {
  const from = addDays(w.date, -7), list = w.stories!.list.flatMap(s => (s.playerId && s.kind !== 'promesa' ? s.beats.filter(b => b.minor && b.date >= from && b.date < w.date && !b.text.startsWith('En la víspera')).map(b => `${s.name}: ${b.text[0].toLowerCase()}${b.text.slice(1)}`) : []));
  if (list.length >= 2) addPress(w, { tag: 'equipo', clubId: w.userClubId!, headline: 'La semana de tus viejos conocidos', body: list.slice(0, 5).join(' ') });
}
