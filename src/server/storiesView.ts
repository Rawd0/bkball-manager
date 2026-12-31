// Vistas de las historias y de los agentes de los jugadores.
import { agentById, agentOf, agentTerms, guaranteeFor, STYLE, trustLabel, trustOf } from '../game/agents.js';
import { clubInfo } from '../game/competitions.js';
import type { PressItem, World } from '../game/model.js';
import { type Story, storyTitle } from '../game/stories.js';
import { overall } from '../engine/engine.js';
import { marketSalary, roster } from '../game/world.js';
import { addDays } from '../game/dates.js';
import { portraitUrl } from '../game/portraits.js';

const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
export const KIND_LABEL: Record<Story['kind'], string> = { cesion: 'Cesión', ex: 'Exjugador', fallido: 'Fichaje fallido', rival: 'Rival', promesa: 'Promesa', banquillo: 'Tu antiguo club' };

/** Qué haría que la historia volviera */
function nextStep(w: World, s: Story): string {
  const user = w.userClubId, p = s.playerId ? w.players[s.playerId] : undefined;
  if (s.kind === 'cesion') return s.word ? (p?.loan ? 'Al volver tendrá que jugar unos 12 minutos por partido.' : 'En enero se verá si tiene el sitio que le prometiste.') : w.news.some(n => n.decision?.type === 'historia' && !n.decision.resolved && n.decision.payload?.storyId === s.id) ? 'Su agente espera tu respuesta en el buzón.' : s.once?.destaca === w.season ? 'Vuelve al acabar la temporada.' : 'Si destaca, su agente te llamará.';
  if (s.kind === 'promesa') return 'Se cierra si cumples con él la próxima vez.';
  const f = s.clubId ? w.fixtures.filter(x => !x.result && x.comp !== 'amistoso' && (x.homeId === user ? x.awayId : x.awayId === user ? x.homeId : null) === s.clubId).sort((a, b) => a.date.localeCompare(b.date))[0] : undefined;
  if (f) return `Os cruzáis el ${dm(f.date)}.`;
  return s.playerId ? (s.clubId ? 'Volverá si os cruzáis, si cambia de club o si queda libre.' : 'Está libre: puedes negociar con él.') : 'Volverá la próxima vez que os crucéis.';
}
export function storiesView(w: World) {
  const row = (s: Story) => {
    const p = s.playerId ? w.players[s.playerId] : undefined, club = s.clubId && s.clubId !== w.userClubId ? clubInfo(w, s.clubId) : null;
    return { id: s.id, kind: s.kind, label: KIND_LABEL[s.kind], title: storyTitle(w, s), since: s.since, last: s.last, closed: s.closed ?? null, next: s.closed ? null : nextStep(w, s),
      player: p ? { id: p.id, name: p.name, portrait: portraitUrl(w, p) } : null, club: club ? { id: club.id, name: club.name, short: club.short, color: club.color, foreign: !w.clubs[club.id] } : null,
      beats: s.beats.map(b => ({ date: b.date, text: b.text })) };
  };
  const list = [...(w.stories?.list ?? [])].sort((a, b) => b.last.localeCompare(a.last));
  return { open: list.filter(s => !s.closed).map(row), closed: list.filter(s => s.closed).slice(0, 15).map(row) };
}

/** Los agentes con los que tienes algo que ver: llevan a alguno de los tuyos o ya habéis tratado */
export function agentsView(w: World) {
  const mine = roster(w, w.userClubId!), ids = new Set([...mine.map(p => agentOf(p).id), ...Object.keys(w.agents?.book ?? {})]);
  return [...ids].flatMap(id => {
    const a = agentById(id);
    if (!a) return [];
    const trust = trustOf(w, id), clients = mine.filter(p => agentOf(p).id === id).sort((x, y) => overall(y) - overall(x)), g = clients[0] ? guaranteeFor(w, clients[0], marketSalary(clients[0], w)) : null;
    const pct = clients[0] ? Math.round((agentTerms(w, clients[0]).ask - 1) * 100) : Math.round((50 - trust) * 0.12);
    return [{ id, name: a.name, agency: a.agency, style: STYLE[a.style], trust, label: trustLabel(trust), effect: pct ? `Pide un ${Math.abs(pct)} % ${pct > 0 ? 'más' : 'menos'} que uno neutral.` : null,
      guarantee: !!g, clients: clients.map(p => ({ id: p.id, name: p.name, years: p.contract?.years ?? 0 })),
      log: (w.agents?.book[id]?.log ?? []).map(e => ({ date: e.date, text: e.text, delta: e.delta })) }];
  }).sort((a, b) => Math.abs(b.trust - 50) - Math.abs(a.trust - 50) || b.clients.length - a.clients.length || a.name.localeCompare(b.name));
}

/** En qué ha quedado un rumor */
export function rumourState(w: World, r: PressItem): { key: 'abierto' | 'si' | 'no' | 'frio'; text: string } {
  const move = [...(w.moves ?? [])].reverse().find(m => m.playerId === r.playerId && m.date >= r.date && (m.to || m.kind === 'baja'));
  if (move?.kind === 'renovacion') return { key: 'no', text: 'No se cumplió: renovó con su club' };
  if (move && move.kind !== 'baja') return move.to === r.clubId ? { key: 'si', text: 'Confirmado' } : { key: 'no', text: `No se cumplió: fue a ${move.toName ?? 'otro club'}` };
  return addDays(r.date, 25) < w.date ? { key: 'frio', text: 'Se ha enfriado' } : { key: 'abierto', text: 'Sin confirmar' };
}
