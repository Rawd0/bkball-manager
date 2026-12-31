// Agentes de los jugadores: cada uno lleva a varios clientes y se acuerda de cómo tratas a todos.
//
//  - Quién lleva a cada jugador sale de su identidad (no se guarda). Los nombres son inventados.
//  - La confianza va de 0 a 100 y empieza en 50. Cumplir lo pactado la sube; romper una negociación o una promesa la baja. Con el
//    tiempo vuelve poco a poco a la mitad.
//  - Con confianza piden algo menos, tienen más paciencia y te ofrecen a sus clientes. Sin ella, al revés. Si le has fallado a uno de los
//    suyos, el siguiente pide una garantía por escrito hasta que cumplas con alguno.
//  - El azar de aquí no usa el de la partida: que un agente llame no cambia un partido.
import { overall } from '../engine/engine.js';
import { clubInfo } from './competitions.js';
import { addDays } from './dates.js';
import { loanQuote } from './loans.js';
import { askingSalary } from './market.js';
import type { PlayerRecord, World } from './model.js';
import { moodEvent } from './mood.js';
import { canInscribe, maxNonEu, refusesDivision, rosterMax, windowClosed } from './moves.js';
import { ROLE_INFO, type Terms } from './negotiation.js';
import { hash01 } from './personality.js';
import { addNews, fmtMoney, freeAgents, licenseOf, nonEuCount, payroll, roster, roundMoney } from './world.js';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export type AgentStyle = 'cercano' | 'duro' | 'paciente' | 'formador';
export const STYLE: Record<AgentStyle, { label: string; text: string }> = {
  cercano: { label: 'Cercano', text: 'Valora el trato: los gestos, buenos y malos, le pesan más.' },
  duro: { label: 'Duro', text: 'Las ofertas bajas le sientan fatal y tarda en perdonar.' },
  paciente: { label: 'Paciente', text: 'Le importa poco una mala tarde: casi todo le pesa menos.' },
  formador: { label: 'De jóvenes', text: 'Mira sobre todo los minutos y las cesiones de los suyos.' },
};
export interface Agent { id: string; name: string; agency: string; style: AgentStyle }
type Region = 'esp' | 'usa' | 'latino' | 'balcanes' | 'norte' | 'oeste';
const A = (id: string, name: string, agency: string, style: AgentStyle): Agent => ({ id, name, agency, style });
const AGENTS: Record<Region, Agent[]> = {
  esp: [A('berrocal', 'Julián Berrocal', 'Berrocal y Asociados', 'cercano'), A('casamitjana', 'Nuria Casamitjana', 'Quinteto Sport', 'formador'), A('lizarraga', 'Óscar Lizarraga', 'Tablero Norte', 'duro'),
    A('valdeolmos', 'Fermín Valdeolmos', 'Línea de Tres', 'paciente'), A('montalvo', 'Elena Montalvo', 'Montalvo Baloncesto', 'cercano')],
  usa: [A('halloway', 'Derek Halloway', 'Halloway Hoops', 'duro'), A('strandley', 'Monica Strandley', 'Baseline Group', 'paciente'), A('bellwether', 'Curtis Bellwether', 'Sixth Man Agency', 'cercano')],
  latino: [A('etchegaray', 'Ramiro Etchegaray', 'Doble Paso', 'cercano'), A('santelices', 'Wilkin Santelices', 'Caribe Hoops', 'formador')],
  balcanes: [A('velimirac', 'Dragan Velimirac', 'Velimirac Sport', 'duro'), A('kolarec', 'Ivana Kolarec', 'Adria Basket', 'formador'), A('karamitros', 'Stelios Karamitros', 'Egeo Sports', 'paciente')],
  norte: [A('petrulis', 'Mindaugas Petrulis', 'Ámbar Sport', 'formador'), A('wielgosz', 'Tomasz Wielgosz', 'Vístula Basket', 'paciente'), A('solbakk', 'Anniken Solbakk', 'Nordlys Management', 'cercano')],
  oeste: [A('marchadier', 'Étienne Marchadier', 'Marchadier Conseil', 'duro'), A('baldissera', 'Lorenzo Baldissera', 'Terzo Tempo', 'cercano'), A('hohlweg', 'Katrin Hohlweg', 'Rheinkorb', 'paciente'), A('falcato', 'Rui Falcato', 'Atlântico Sport', 'formador')],
};
const BY_ID = new Map(Object.values(AGENTS).flat().map(a => [a.id, a]));
const LANDS: [Region, string][] = [
  ['usa', 'EE.UU.|Estados Unidos|Canadá|Reino Unido|Jamaica|Bahamas|Barbados|Australia|Nueva Zelanda|Islas Vírgenes|San Vicente y las Granadinas|Irlanda'],
  ['latino', 'República Dominicana|Argentina|Brasil|Cuba|Uruguay|Chile|México|Venezuela|Colombia|Puerto Rico|Panamá|Haití|Paraguay'],
  ['balcanes', 'Serbia|Croacia|Eslovenia|Montenegro|Bosnia y Herzegovina|Macedonia del Norte|Bulgaria|Rumanía|Grecia|Turquía|Albania|Kosovo|Chipre|Israel'],
  ['norte', 'Lituania|Letonia|Estonia|Polonia|Chequia|Eslovaquia|Ucrania|Georgia|Rusia|Finlandia|Suecia|Dinamarca|Noruega|Islandia|Hungría|Armenia|Azerbaiyán|Bielorrusia'],
];
const REGION = new Map(LANDS.flatMap(([r, l]) => l.split('|').map(c => [c, r] as const)));
const known = new WeakMap<PlayerRecord, Agent>();

/** Quién lleva a un jugador */
export function agentOf(p: PlayerRecord): Agent {
  const hit = known.get(p);
  if (hit) return hit;
  const list = AGENTS[p.country === 'España' || (!p.country && p.nationality === 'ESP') ? 'esp' : REGION.get(p.country ?? '') ?? 'oeste'];
  const a = list[Math.floor(hash01(`${p.id}|agente`) * list.length)];
  known.set(p, a);
  return a;
}
export const agentById = (id: string) => BY_ID.get(id);

// ---------- Lo que recuerda ----------
export type AgentMemory = 'acuerdo' | 'ruptura' | 'plantón' | 'ofensa' | 'cumplida' | 'rota' | 'rol' | 'cesion' | 'gesto' | 'baja';
export interface AgentEvent { date: string; kind: AgentMemory; delta: number; text: string; playerId: string }
export interface AgentBook {
  book: Record<string, { trust: number; log: AgentEvent[]; warned?: boolean }>;
  /** Última vez que alguno te ofreció a un cliente */
  lastOffer?: string;
  /** Cliente que te ha ofrecido y hasta cuándo valen esas condiciones */
  favor?: { playerId: string; until: string };
}
const LOG = 14;
export const agentsOf = (w: World): AgentBook => (w.agents ??= { book: {} });
export const trustOf = (w: World, agentId: string) => w.agents?.book[agentId]?.trust ?? 50;
export const trustLabel = (t: number) => (t >= 75 ? 'Muy buena' : t >= 58 ? 'Buena' : t > 40 ? 'Normal' : t > 25 ? 'Fría' : 'Mala');
const YOUNG: AgentMemory[] = ['cumplida', 'rota', 'rol', 'cesion'];

/** El agente de un jugador se apunta algo que has hecho */
export function remember(w: World, p: PlayerRecord, kind: AgentMemory, delta: number, text: string): void {
  if (!w.userClubId) return;
  const a = agentOf(p), b = (agentsOf(w).book[a.id] ??= { trust: 50, log: [] });
  // La misma queja no se cuenta dos veces en un mes
  if (kind === 'rol' && b.log.some(e => e.playerId === p.id && e.delta < 0 && (e.kind === 'rol' || e.kind === 'rota') && daysBetween(e.date, w.date) < 28)) return;
  const weight = a.style === 'cercano' ? 1.25 : a.style === 'paciente' ? (delta < 0 ? 0.7 : 0.9) : a.style === 'duro' ? (delta < 0 ? 1.2 : 0.9) : YOUNG.includes(kind) ? 1.35 : 0.85;
  const d = Math.round(delta * weight) || Math.sign(delta), before = b.trust;
  b.trust = clamp(b.trust + d, 0, 100);
  b.log = [{ date: w.date, kind, delta: d, text, playerId: p.id }, ...b.log].slice(0, LOG);
  // Lo que le haces a uno lo comentan los demás que lleva
  if ((kind === 'rota' || kind === 'rol') && d <= -5) for (const q of roster(w, w.userClubId)) if (q !== p && agentOf(q) === a) moodEvent(w, q, 'agente', `Su agente está molesto por lo de ${p.name}`, -2, addDays(w.date, 30));
  if (before > 28 && b.trust <= 28 && !b.warned) {
    b.warned = true;
    const mine = roster(w, w.userClubId).filter(q => agentOf(q) === a).map(q => q.name);
    addNews(w, 'transfer', `${a.name} ya no se fía de ti`, `${text} Lleva a varios jugadores${mine.length ? `, entre ellos ${mine.slice(0, 3).join(', ')} de tu plantilla` : ''}, y con todos pedirá más y aguantará menos. Se arregla cumpliendo lo que pactes con sus clientes.`,
      { from: 'Dirección deportiva', important: false, links: [{ label: 'Ver los agentes', to: 'mercado?tab=agentes' }] });
  } else if (b.trust >= 45) delete b.warned;
}

/** Efecto de la confianza en una negociación (con 50 no cambia nada) */
export function agentTerms(w: World, p: PlayerRecord): { ask: number; patience: number } {
  const d = trustOf(w, agentOf(p).id) - 50, favor = favorFor(w, p);
  return { ask: (1 - d * 0.0012) * (favor ? 0.95 : 1), patience: Math.round(d * 0.4) + (favor ? 10 : 0) };
}
export const favorFor = (w: World, p: PlayerRecord): boolean => w.agents?.favor?.playerId === p.id && w.agents.favor.until >= w.date;

// ---------- Garantías ----------
export interface Guarantee { bonus: number; why: string }
/** Si le fallaste a un cliente y desde entonces no has cumplido con ninguno, pide una garantía */
export function guaranteeFor(w: World, p: PlayerRecord, salary: number): Guarantee | null {
  const log = w.agents?.book[agentOf(p).id]?.log ?? [];
  const last = log.find(e => ['rota', 'rol', 'cumplida', 'cesion'].includes(e.kind) && daysBetween(e.date, w.date) <= 540);
  if (!last || last.delta >= 0) return null;
  return { bonus: roundMoney(Math.max(10_000, salary * 0.2)), why: last.text };
}
/** Vale la opción de jugador (puede irse antes) o la prima por adelantado */
export const guaranteed = (g: Guarantee, t: Terms) => !!t.months || t.option === 'player' || t.signingBonus >= g.bonus * 0.98;
export const guaranteeText = (g: Guarantee) => `una garantía por escrito: opción de año a elección del jugador o una prima de al menos ${fmtMoney(g.bonus)}`;

// ---------- El día a día ----------
export function agentsDaily(w: World): void {
  const s = w.agents;
  if (!s || !w.userClubId) return;
  if (s.favor && s.favor.until < w.date) delete s.favor;
  // Con el tiempo todo se olvida un poco
  // Lo malo se olvida mes a mes; lo bueno dura más (pierde un punto cada tres meses)
  if (w.date.endsWith('-01')) for (const b of Object.values(s.book)) if (b.trust < 50 || (b.trust > 50 && Number(w.date.slice(5, 7)) % 3 === 1)) b.trust += Math.sign(50 - b.trust);
  if ((w.phase === 'preseason' || w.phase === 'regular') && new Date(w.date + 'T12:00:00Z').getUTCDay() === 3) offerClient(w);
}

/** Un agente contento te llama antes que a nadie: un joven para cederte o un jugador libre */
function offerClient(w: World): void {
  const s = agentsOf(w), user = w.userClubId!;
  if (s.favor || (s.lastOffer && daysBetween(s.lastOffer, w.date) < 45)) return;
  const good = Object.entries(s.book).filter(([, b]) => b.trust >= 58).sort((a, b) => b[1].trust - a[1].trust);
  const pickIt = good.find(([id, b]) => hash01(`${w.id}|${w.date}|${id}|llama`) < (b.trust >= 75 ? 0.5 : 0.3));
  if (!pickIt) return;
  const a = agentById(pickIt[0]), mine = roster(w, user), levels = mine.map(overall).sort((x, y) => y - x);
  if (!a || mine.length >= rosterMax(w, user)) return;
  const full = nonEuCount(w, user) >= maxNonEu(w, user), room = w.clubs[user].salaryBudget - payroll(w, user), busy = (p: PlayerRecord) => (w.negotiations ?? []).some(n => n.playerId === p.id && n.status !== 'agreed' && daysBetween(n.started, w.date) < 60);
  const fits = (p: PlayerRecord) => agentOf(p) === a && !p.injury && !(full && licenseOf(p) === 'EXT') && canInscribe(w, user, p.id) && !busy(p);
  const good9 = levels[Math.min(9, levels.length - 1)] ?? 60;
  const because = pickIt[1].log.find(e => e.delta > 0)?.text ?? 'Le gusta cómo tratas a los suyos.';
  // Los jóvenes, primero si ya has cuidado a alguno suyo
  const young = Object.values(w.players).filter(p => p.age <= 22 && (p.teamId || p.abroad) && p.teamId !== user && !p.loan && !p.youth && overall(p) >= good9 - 6 && p.potential >= overall(p) + 5 && fits(p))
    .sort((x, y) => y.potential - x.potential).slice(0, 8).find(p => { const q = loanQuote(w, p); return q.ok && q.salary * q.terms.share / 100 <= room && q.terms.fee <= w.clubs[user].transferBudget; });
  const free = windowClosed(w, user) ? undefined : freeAgents(w).filter(p => !p.youth && p.age <= 34 && overall(p) >= good9 - 1 && fits(p) && !refusesDivision(w, p, user) && askingSalary(w, p, user) * 1.1 <= room)
    .sort((x, y) => overall(y) - overall(x))[0];
  const loan = young && (!free || pickIt[1].log.some(e => e.kind === 'cesion' && e.delta > 0) || hash01(`${w.id}|${w.date}|cual`) < 0.5), p = loan ? young : free;
  if (!p) return;
  s.lastOffer = w.date;
  s.favor = { playerId: p.id, until: addDays(w.date, 10) };
  (w.knowledge ??= {})[p.id] = Math.max(w.knowledge[p.id] ?? 0, 55);
  const links = [{ label: p.name, to: 'jugador/' + p.id }], extra = { important: true, from: a.name, links };
  if (loan) {
    const q = loanQuote(w, p).terms, club = clubInfo(w, p.teamId ?? p.abroad!.clubId).name;
    addNews(w, 'transfer', `${a.name} te ofrece a ${p.name}`, `${because} Ahora te propone que ${p.name} (${p.age} años, ${club}) juegue cedido contigo hasta final de temporada: pagarías el ${q.share} % de su sueldo${q.fee ? ` y ${fmtMoney(q.fee)} por la cesión` : ''}, y tendría que jugar unos ${ROLE_INFO[q.role].minutes} minutos.`,
      { ...extra, decision: { type: 'agente', payload: { playerId: p.id, kind: 'cesion' }, expires: addDays(w.date, 10), options: [
        { key: 'si', label: 'Traerlo cedido así', hint: 'Con las condiciones de su club, algo mejores que las normales.' },
        { key: 'ver', label: 'Ver su ficha', link: `jugador/${p.id}?ver=contrato` }, { key: 'no', label: 'Ahora no' },
      ] } });
  } else addNews(w, 'transfer', `${a.name} te ofrece a ${p.name}`, `${because} ${p.name} (${p.age} años) está libre y te lo dice a ti antes que a nadie. Si os sentáis antes de diez días, pedirá algo menos.`,
    { ...extra, decision: { type: 'agente', payload: { playerId: p.id, kind: 'libre' }, expires: addDays(w.date, 10), options: [
      { key: 'si', label: 'Sentarme con él', hint: 'Abre la negociación. No te compromete a nada.' }, { key: 'ver', label: 'Ver su ficha', link: `jugador/${p.id}` }, { key: 'no', label: 'Ahora no' },
    ] } });
}
