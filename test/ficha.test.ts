import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { chooseClub } from '../src/game/game.js';
import { countMissed, healDays, hurt } from '../src/game/injuries.js';
import { migrate } from '../src/game/migrate.js';
import { startNewSeason } from '../src/game/offseason.js';
import { setTeam } from '../src/game/rosters.js';
import { addNews, createWorld, roster } from '../src/game/world.js';
import { newsLinks, playerDetail } from '../src/server/views.js';

const start = () => { const w = createWorld(31, 'Ficha', 'ficha', realDatabase()); chooseClub(w, 'uni'); w.liveMode = 'off'; return w; };
/** Días, por orden, en los que juega un club */
const days = (w: ReturnType<typeof start>, id: string) => [...new Set(w.fixtures.filter(f => f.homeId === id || f.awayId === id).map(f => f.date))].sort();

describe('ficha del jugador', () => {
  it('las lesiones se apuntan con lo que han durado y los partidos que se ha perdido', () => {
    const w = start(), p = roster(w, 'uni')[0], d = days(w, 'uni');
    w.date = d[2];
    for (const f of w.fixtures) if (f.date <= d[6]) f.result = { home: 80, away: 70, ot: false, gameId: '' };
    hurt(w, p, 'Esguince de tobillo', 'leve', 10, 'partido');
    const gap = 10, back = new Date(Date.parse(d[2]) + gap * 864e5).toISOString().slice(0, 10);
    expect(playerDetail(w, p).injuries[0]).toMatchObject({ type: 'Esguince de tobillo', to: null, back, days: 0 });
    healDays(w, 30);
    expect(p.injury).toBeUndefined();
    const lost = w.fixtures.filter(f => f.result && (f.homeId === 'uni' || f.awayId === 'uni') && f.date > d[2] && f.date < back).length;
    expect(p.injuries).toEqual([{ type: 'Esguince de tobillo', severity: 'leve', from: d[2], days: 10, cause: 'partido', to: back, missed: lost }]);
    expect(playerDetail(w, p).injuries[0]).toMatchObject({ days: 10, missed: lost, to: back });
    // Otra lesión estando ya de baja: la primera se cierra
    const q = roster(w, 'uni')[1];
    hurt(w, q, 'Contusión', 'leve', 6, 'entrenamiento'); w.date = d[4];
    hurt(w, q, 'Lesión con la selección', 'leve', 5, 'seleccion');
    expect(q.injuries!.map(i => i.to)).toEqual([d[4], undefined]);
  });

  it('una lesión larga sigue contando en verano y no pierde los partidos del curso anterior', () => {
    const w = start(), p = roster(w, 'uni')[0], d = days(w, 'uni');
    p.age = 24; p.contract!.years = 3;
    for (const f of w.fixtures) if (!f.result) f.result = { home: 80, away: 70, ot: false, gameId: '' };
    w.date = d.at(-3)!;
    hurt(w, p, 'Rotura del ligamento cruzado', 'grave', 200, 'partido');
    w.date = d.at(-1)!;
    countMissed(w, p);
    const lost = p.injuries![0].missed!;
    expect(lost).toBeGreaterThan(0);
    w.phase = 'offseason';
    startNewSeason(w);
    expect(p.injury!.daysLeft).toBe(200 - Math.round((Date.parse(w.date) - Date.parse(d.at(-1)!)) / 864e5));
    expect(p.injuries![0]).toMatchObject({ missed: lost });
    expect(p.injuries![0].to).toBeUndefined();
  });

  it('en las partidas de antes se rescatan los partes médicos y los clubes de las temporadas reales', () => {
    const w = start(), [a, b] = roster(w, 'uni'), c = roster(w, 'rma')[0];
    w.date = '2026-10-01'; addNews(w, 'medical', `Lesión: ${a.name}`, 'Rotura fibrilar (moderada) en el partido. Baja estimada: 3 semanas.');
    w.date = '2026-10-20'; addNews(w, 'medical', `Alta médica: ${a.name}`, `${a.name} se ha recuperado de su rotura fibrilar y ya puede jugar.`);
    w.date = '2026-11-01'; addNews(w, 'medical', `Lesión en el entrenamiento: ${b.name}`, 'Contusión (leve) durante la sesión de hoy. Baja estimada: 5 días.');
    w.date = '2026-11-03'; b.injury = { type: 'Contusión', severity: 'leve', daysLeft: 3, total: 5 };
    c.injury = { type: 'Fractura en la mano', severity: 'grave', daysLeft: 20, total: 40 };
    const named = Object.values(w.players).flatMap(p => p.history.map(h => [p.id, h.season, h.at]));
    for (const p of Object.values(w.players)) for (const h of p.history) delete h.at;
    w.schema = 22;
    const m = migrate(w);
    expect(m.players[a.id].injuries).toEqual([{ type: 'Rotura fibrilar', severity: 'moderada', from: '2026-10-01', days: 21, cause: 'partido', to: '2026-10-20', missed: 0 }]);
    expect(m.players[b.id].injuries).toEqual([{ type: 'Contusión', severity: 'leve', from: '2026-11-01', days: 5, cause: 'entrenamiento' }]);
    expect(m.players[c.id].injuries).toEqual([{ type: 'Fractura en la mano', severity: 'grave', from: '2026-10-14', days: 40 }]);
    expect(Object.values(m.players).flatMap(p => p.history.map(h => [p.id, h.season, h.at]))).toEqual(named);
    expect(m.injuriesSince).toBe('2026-11-03');
  });

  it('el historial dice en qué club jugó cada temporada, también las reales', () => {
    const w = start(), p = Object.values(w.players).find(x => x.name === 'Alberto Díaz')!, all = Object.values(w.players).flatMap(x => x.history);
    expect(playerDetail(w, p).history.map(h => h.club?.name)).toEqual(['Unicaja', 'Unicaja', 'Unicaja', 'Unicaja']);
    expect(all.length).toBeGreaterThan(400);
    expect(all.filter(h => !h.at).length).toBe(0);
    p.stats = { ...p.stats, gp: 10, min: 200, pts: 90 }; p.contract!.years = 3;
    w.phase = 'offseason';
    startNewSeason(w);
    expect(p.history.at(-1)).toMatchObject({ season: 2026, at: 'uni', gp: 10 });
  });

  it('el contrato enseña cuándo acaba y la cláusula que se aplica', () => {
    const w = start(), p = roster(w, 'uni')[0], rival = roster(w, 'rma')[0];
    p.contract = { salary: 500_000, years: 2, clause: 3_000_000 };
    expect(playerDetail(w, p)).toMatchObject({ contractEnd: '2028-06-30', clause: 3_000_000, clauseAgreed: true });
    const d = playerDetail(w, rival);
    expect(d.clause).toBe(d.transfer!.clause);
    setTeam(rival, null); rival.contract = null;
    expect(playerDetail(w, rival)).toMatchObject({ contractEnd: null, clause: null });
  });

  it('los mensajes para negociar abren el contrato y no repiten el enlace', () => {
    const w = start(), p = roster(w, 'uni')[0];
    const l = newsLinks(w, { title: `Oferta por ${p.name}`, body: '', kind: 'transfer', links: [{ label: `Negociar con ${p.name}`, to: 'jugador/' + p.id }] }).filter(x => x.to.startsWith('jugador/'));
    expect(l).toEqual([{ label: `Negociar con ${p.name}`, to: `jugador/${p.id}?ver=contrato` }]);
  });
});
