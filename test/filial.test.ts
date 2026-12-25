import { beforeAll, describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { filialShare, filialSquad, filialTeam, finalOrder, groupTable, inLigaU, linkedPlayers, linkPlayer, LINKED_MAX, playsWithFilial, setFilialRole, setWithFilial, U22_MAX } from '../src/game/filial.js';
import { advance, chooseClub } from '../src/game/game.js';
import { completeSquad, missingPlayers, releasePlayer } from '../src/game/market.js';
import { migrate } from '../src/game/migrate.js';
import type { World } from '../src/game/model.js';
import { available, createWorld, matchTeam, payroll, roster, youthSquad } from '../src/game/world.js';
import { demote, promote } from '../src/game/youth.js';
import { validateDatabase } from '../src/server/dbEditor.js';
import { ligaUView, youthView } from '../src/server/filialView.js';
import { clubPageView, gameView, playerDetail, tacticView, validateSquad, weekView } from '../src/server/views.js';
import { search } from '../src/server/search.js';

const game = (seed: number, club: string) => { const w = createWorld(seed, 'T', 'fi' + seed, realDatabase()); chooseClub(w, club); w.liveMode = 'off'; return w; };
const play = (w: World, stop: (w: World) => boolean) => {
  let g = 0;
  while (!stop(w) && g++ < 2000) {
    if (w.phase === 'chooseClub') { chooseClub(w, w.career!.jobOffers[0]); continue; }
    w.clubs[w.userClubId!].boardConfidence = Math.max(60, w.clubs[w.userClubId!].boardConfidence);
    if (missingPlayers(w)) completeSquad(w);
    advance(w);
  }
};
const weekday = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();

describe('el filial y la Liga U', { timeout: 180_000 }, () => {
  it('catorce filiales con jugadores reales, en dos grupos, que juegan los viernes', () => {
    const w = game(1, 'uni'), u = w.ligaU!;
    expect(Object.keys(u.names)).toHaveLength(14);
    expect(u.names.uni).toBe('Unicaja Alhaurín de la Torre');
    expect([u.groups.A.length, u.groups.B.length]).toEqual([7, 7]);
    expect(u.fixtures).toHaveLength(84);
    expect(u.fixtures[0].date >= '2026-09-24' && u.fixtures.at(-1)!.date < '2026-12-24').toBe(true);
    // Todas las jornadas en viernes menos la del puente de diciembre, y nadie juega dos veces el mismo día
    const days = [...new Set(u.fixtures.map(f => f.date))];
    expect(days.filter(d => weekday(d) !== 5)).toEqual(['2026-12-08']);
    for (const d of days) { const ids = u.fixtures.filter(f => f.date === d).flatMap(f => [f.homeId, f.awayId]); expect(new Set(ids).size, d).toBe(ids.length); }
    for (const id of Object.keys(u.names)) expect(u.fixtures.filter(f => f.homeId === id || f.awayId === id), id).toHaveLength(12);
    // Los jugadores: en edad, sin contar en la plantilla ni en los sueldos del primer equipo, y ninguno repetido
    for (const id of Object.keys(u.names)) {
      const kids = youthSquad(w, id);
      expect(kids.length, id).toBeGreaterThanOrEqual(12);
      for (const p of kids) { expect(p.age, p.name).toBeLessThanOrEqual(U22_MAX); expect(p.age, p.name).toBeGreaterThanOrEqual(16); }
      expect(roster(w, id).some(p => p.youth)).toBe(false);
    }
    expect(Object.values(w.players).filter(p => p.id.startsWith('lu')).length).toBeGreaterThan(200);
    const names = Object.values(w.players).filter(p => p.teamId).map(p => p.name);
    expect(new Set(names).size).toBe(names.length);
    expect(payroll(w, 'uni')).toBe(roster(w, 'uni').reduce((s, p) => s + p.contract!.salary, 0));
  });

  it('un club sin equipo en la Liga U real entra con su filial recién hecho, también uno de la Primera FEB', () => {
    for (const club of ['and', 'est']) {
      const w = game(2, club), u = w.ligaU!;
      expect(Object.keys(u.names)).toHaveLength(15);
      expect(inLigaU(w, club)).toBe(true);
      expect(youthSquad(w, club).length).toBeGreaterThanOrEqual(12);
      const mine = u.fixtures.filter(f => f.homeId === club || f.awayId === club);
      expect(mine.length).toBeGreaterThanOrEqual(12);
      expect([1, 2, 3, 4, 5].every(pos => youthSquad(w, club).some(p => p.position === pos))).toBe(true);
    }
  });

  it('vinculados: se les puede convocar sin sacarlos del filial, hasta cuatro a la vez', () => {
    const w = game(3, 'uni'), kids = youthSquad(w, 'uni').filter(p => p.homegrown).sort((a, b) => overall(b) - overall(a)), [a, b, c, d, e] = kids;
    expect(validateSquad(w, 'uni', [...matchTeam(w, 'uni', true).players.map(p => p.id), a.id])).not.toContain(a.id);
    expect(available(w, 'uni').some(p => p.youth)).toBe(false);
    linkPlayer(w, a.id, true);
    expect(available(w, 'uni').some(p => p.id === a.id)).toBe(true);
    expect(roster(w, 'uni').some(p => p.id === a.id)).toBe(false);
    // Convocado a mano en lugar de un jugador de formación
    const out = [...matchTeam(w, 'uni', true).players].filter(p => w.players[p.id].homegrown).at(-1)!, ids = matchTeam(w, 'uni', true).players.map(p => p.id).filter(id => id !== out.id).concat(a.id);
    w.clubs.uni.squad = validateSquad(w, 'uni', ids);
    expect(matchTeam(w, 'uni', true).players.some(p => p.id === a.id)).toBe(true);
    expect(Object.keys(tacticView(w).playerFam)).toContain(a.id);
    // El día que los dos equipos juegan, el que va convocado no baja; los demás sí
    const day = w.ligaU!.fixtures.find(f => f.homeId === 'uni' || f.awayId === 'uni')!.date;
    w.fixtures.push({ ...w.fixtures.find(f => f.homeId === 'uni' && !f.result)!, id: 'prueba', date: day });
    expect(filialSquad(w, 'uni', day).some(p => p.id === a.id)).toBe(false);
    expect(filialSquad(w, 'uni', day).some(p => p.id === b.id)).toBe(true);
    expect(filialSquad(w, 'uni', '2026-10-01').some(p => p.id === a.id)).toBe(true);
    for (const p of [b, c, d]) linkPlayer(w, p.id, true);
    expect(linkedPlayers(w, 'uni')).toHaveLength(LINKED_MAX);
    expect(() => linkPlayer(w, e.id, true)).toThrow();
    // Al dejar de estarlo, sale de la convocatoria
    linkPlayer(w, a.id, false);
    expect(w.clubs.uni.squad).not.toContain(a.id);
    // Los de otro club no se tocan, y a los del filial no se les rescinde como a un profesional
    expect(() => linkPlayer(w, youthSquad(w, 'rma')[0].id, true)).toThrow();
    expect(releasePlayer(w, 'uni', b.id).ok).toBe(false);
  });

  it('minutos: protagonista, los que se gane o pocos, y los jóvenes del primer equipo que bajan', () => {
    const w = game(4, 'uni'), kids = youthSquad(w, 'uni').sort((a, b) => overall(a) - overall(b)), low = kids[0], top = kids.at(-1)!;
    const min = (id: string) => filialTeam(w, 'uni', '2026-10-02').mods!.minutes![id] ?? 0;
    setFilialRole(w, low.id, 'protagonista');
    setFilialRole(w, top.id, 'poco');
    expect(min(low.id)).toBeGreaterThan(24);
    expect(min(top.id)).toBeLessThan(9);
    const total = Object.values(filialTeam(w, 'uni', '2026-10-02').mods!.minutes!).reduce((a, b) => a + b, 0);
    expect(Math.abs(total - 200)).toBeLessThan(8);
    for (const p of kids.slice(1, 4)) setFilialRole(w, p.id, 'protagonista');
    expect(() => setFilialRole(w, kids[5].id, 'protagonista')).toThrow();
    // Uno del primer equipo sin sitio arriba baja solo; con una decisión tomada, manda la decisión
    const young = roster(w, 'uni').find(p => p.age <= U22_MAX)!;
    young.recentMin = [0, 0, 0];
    expect(playsWithFilial(w, young)).toBe(true);
    setWithFilial(w, young.id, false);
    expect(filialSquad(w, 'uni', '2026-10-02').some(p => p.id === young.id)).toBe(false);
    setWithFilial(w, young.id, true);
    expect(filialSquad(w, 'uni', '2026-10-02').some(p => p.id === young.id)).toBe(true);
    expect(() => setWithFilial(w, roster(w, 'uni').find(p => p.age > U22_MAX)!.id, true)).toThrow();
    // Cuantos más minutos, más crece: el que no juega cuenta 0,25 y el protagonista, 0,85 como mucho
    expect(filialShare({ ...low, uMonth: [0, 4] })).toBeCloseTo(0.25);
    expect(filialShare({ ...low, uMonth: [120, 4] })).toBeCloseTo(0.79);
    expect(filialShare({ ...low, uMonth: undefined })).toBeNull();
    // Subir y bajar
    demote(w, young.id);
    expect(youthSquad(w, 'uni').some(p => p.id === young.id)).toBe(true);
    promote(w, young.id);
    expect(roster(w, 'uni').some(p => p.id === young.id)).toBe(true);
  });

  describe('una temporada entera', () => {
    let w: World;
    beforeAll(() => { w = game(6, 'uni'); play(w, x => x.ligaU?.stage === 8 || x.season > 2026); }, 180_000);

    it('primera fase, cruces, segunda fase y final a seis, con marcadores de verdad', () => {
      const u = w.ligaU!, of = (s: number) => u.fixtures.filter(f => f.stage === s);
      expect(u.stage).toBe(8);
      expect(u.fixtures.every(f => f.result)).toBe(true);
      expect([of(1).length, of(2).length, of(3).length, of(4).length, of(5).length, of(6).length, of(7).length]).toEqual([84, 2, 84, 2, 2, 2, 1]);
      expect([u.groups.A.length, u.groups.B.length]).toEqual([7, 7]);
      // El primero del B sube y el último del A baja
      expect(u.groups.A).toContain(u.first!.B[0]);
      expect(u.groups.B).toContain(u.first!.A.at(-1));
      const pts = u.fixtures.flatMap(f => [f.result!.home, f.result!.away]), avg = pts.reduce((a, b) => a + b, 0) / pts.length;
      expect(avg).toBeGreaterThan(74);
      expect(avg).toBeLessThan(84);
      const order = finalOrder(u);
      expect(order).toHaveLength(14);
      expect(order[0]).toBe(u.champion);
      expect(w.ligaUPast![0]).toMatchObject({ season: 2026, champion: { id: u.champion } });
      expect(of(7)[0].date.slice(0, 7)).toBe('2027-05');
      expect(groupTable(u, 3, 'A').every(r => r.gp === 12)).toBe(true);
    });

    it('los partidos del filial llegan al buzón con sus enlaces y se pueden ver', () => {
      const u = w.ligaU!, mine = u.fixtures.filter(f => f.homeId === 'uni' || f.awayId === 'uni');
      const news = w.news.filter(n => n.title.startsWith('Filial:'));
      expect(news.length).toBeGreaterThan(5);
      expect(news[0].links!.map(l => l.to)).toContain('cantera?tab=liga');
      const g = gameView(w, mine.at(-1)!.gameId!)!;
      expect(g).toMatchObject({ filial: true, compName: 'Liga U' });
      expect([g.home.club.name, g.away.club.name]).toContain('Unicaja Alhaurín de la Torre');
      expect(g.events.length).toBeGreaterThan(100);
      // Solo se guarda el jugada a jugada de los tres últimos
      expect(Object.values(w.games).filter(x => x.filial && x.events)).toHaveLength(3);
      const v = youthView(w), l = ligaUView(w)!;
      expect(v.team!.record.w + v.team!.record.l).toBe(mine.length);
      expect(v.youth.every(p => p.youth)).toBe(true);
      expect(l.phases).toHaveLength(2);
      expect(l.leaders.pts).toHaveLength(10);
      expect(l.games.filter(x => x.mine)).toHaveLength(mine.length);
    });

    it('sus jugadores tienen estadísticas, crecen con los minutos y se ven en las fichas', () => {
      const kids = youthSquad(w, 'uni').filter(p => (p.uStats?.gp ?? 0) >= 10);
      expect(kids.length).toBeGreaterThan(6);
      const p = kids.sort((a, b) => b.uStats!.min - a.uStats!.min)[0], d = playerDetail(w, p);
      expect(d.filial).toMatchObject({ team: 'Unicaja Alhaurín de la Torre' });
      expect(d.filial!.season!.gp).toBe(p.uStats!.gp);
      expect(d.log.every(g => g.comp === 'U')).toBe(true);
      expect(d.squadRole).toBeNull();
      const grown = Object.values(w.players).filter(x => x.youth && x.age <= 19 && x.ovrSeasonStart != null && (x.uStats?.gp ?? 0) >= 12);
      expect(grown.reduce((s, x) => s + overall(x) - x.ovrSeasonStart!, 0) / grown.length).toBeGreaterThan(1.5);
      expect(clubPageView(w, 'rma')!.filial!.players.length).toBeGreaterThanOrEqual(12);
      expect(clubPageView(w, 'rma')!.players.some(x => x.youth)).toBe(false);
      const other = youthSquad(w, 'rma')[0], hit = search(w, other.name).groups.flatMap(x => x.items).find(x => x.to === `jugador/${other.id}`);
      expect(hit).toMatchObject({ tag: 'Filial' });
    });

    it('en verano salen los que cumplen la edad, llegan otros y empieza una edición nueva', () => {
      const old = youthSquad(w, 'uni').filter(p => p.age >= U22_MAX).map(p => p.id), played = youthSquad(w, 'uni').find(p => p.age < U22_MAX && p.uStats?.gp)!;
      expect(old.length).toBeGreaterThan(0);
      play(w, x => x.season === 2027 && x.date >= '2027-10-12');
      const u = w.ligaU!;
      expect(u.season).toBe(2027);
      expect(u.fixtures.filter(f => f.result).length).toBeGreaterThan(5);
      for (const id of old) expect(w.players[id] && w.players[id].teamId === 'uni' && w.players[id].youth, id).toBeFalsy();
      for (const id of Object.keys(u.names)) {
        const kids = youthSquad(w, id);
        expect(kids.length, id).toBeGreaterThanOrEqual(12);
        expect(Math.max(...kids.map(p => p.age)), id).toBeLessThanOrEqual(U22_MAX);
      }
      expect(w.players[played.id].uHistory!.at(-1)).toMatchObject({ season: 2026, team: 'Unicaja Alhaurín de la Torre' });
      // El reparto de grupos sale de la clasificación anterior
      expect(u.groups.A).toContain(w.ligaUPast![0].champion.id);
      // La semana enseña el partido del filial
      const next = u.fixtures.find(f => !f.result && (f.homeId === 'uni' || f.awayId === 'uni'))!;
      w.date = next.date;
      expect(weekView(w).days.flatMap(d => d.events).some(e => e.kind === 'filial')).toBe(true);
    });
  });

  it('una partida de antes de la 0.31 recibe los filiales reales con la temporada en marcha', () => {
    const w = game(7, 'val');
    play(w, x => x.date >= '2027-01-20');
    // Como la guardaba la versión anterior: sin Liga U ni jugadores reales en el filial
    delete w.ligaU; delete w.ligaUPast;
    for (const p of Object.values(w.players)) { if (p.youth && p.id.startsWith('lu')) delete w.players[p.id]; delete p.uStats; delete p.uMonth; delete p.uRecent; }
    for (const [k, g] of Object.entries(w.games)) if (g.filial) delete w.games[k];
    w.schema = 17;
    const m = migrate(JSON.parse(JSON.stringify(w)) as World), u = m.ligaU!;
    expect(u.names.val).toBe('Valencia Basket');
    expect(u.stage).toBe(3);
    expect(u.fixtures.filter(f => f.date <= m.date).every(f => f.result)).toBe(true);
    expect(u.fixtures.filter(f => f.date > m.date).some(f => f.result)).toBe(false);
    expect(youthSquad(m, 'val').filter(p => p.id.startsWith('lu')).length).toBeGreaterThan(8);
    expect(m.news.some(n => n.title === 'El filial compite en la Liga U')).toBe(true);
    const names = Object.values(m.players).filter(p => p.teamId).map(p => p.name);
    expect(new Set(names).size).toBeGreaterThan(names.length - 4);
    play(m, x => x.date >= '2027-02-15');
    expect(m.ligaU!.fixtures.filter(f => f.result && f.gameId).length).toBeGreaterThan(1);
  });

  it('en el editor, los del filial no cuentan para el mínimo del primer equipo y no pueden pasar de 21 años', () => {
    const db = structuredClone(realDatabase());
    expect(validateDatabase(db)).toEqual([]);
    for (const p of db.players.filter(x => x.clubId === 'uni' && !x.youth).slice(9)) p.clubId = null;
    expect(validateDatabase(db).join(' ')).toContain('en el primer equipo (tiene 9)');
    db.players.find(p => p.youth)!.age = 24;
    expect(validateDatabase(db).join(' ')).toContain('21 años o menos');
  });
});
