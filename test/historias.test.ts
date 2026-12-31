import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { agentOf, agentsDaily, agentsOf, agentTerms, guaranteeFor, remember, trustOf } from '../src/game/agents.js';
import { decide } from '../src/game/inbox.js';
import { addDays } from '../src/game/dates.js';
import { chooseClub } from '../src/game/game.js';
import { lendOpening, loanTargets, offerLoan } from '../src/game/loans.js';
import { executeTransfer, releasePlayer } from '../src/game/market.js';
import type { Fixture, World } from '../src/game/model.js';
import { acceptCounter, sendOffer, startNegotiation } from '../src/game/negotiation.js';
import { setTeam } from '../src/game/rosters.js';
import { answerStory, storiesAfterMatch, storiesDaily, storiesFor, storyQuestion } from '../src/game/stories.js';
import { createWorld, freeAgents, roster, youthSquad } from '../src/game/world.js';
import { agentsView, rumourState, storiesView } from '../src/server/storiesView.js';

const start = (seed = 41): World => { const w = createWorld(seed, 'T', 'hs', realDatabase()); chooseClub(w, 'uni'); return w; };
const best = (w: World, id: string) => [...roster(w, id)].sort((a, b) => overall(b) - overall(a));
const clientsOf = (w: World) => { const by = new Map<string, ReturnType<typeof roster>>(); for (const p of roster(w, 'uni')) { const k = agentOf(p).id; by.set(k, [...(by.get(k) ?? []), p]); } return [...by.values()].sort((a, b) => b.length - a.length)[0]; };

describe('agentes con memoria', () => {
  it('cada jugador tiene siempre el mismo, y uno lleva a varios', () => {
    const w = start(), p = roster(w, 'uni')[0];
    expect(agentOf({ ...p })).toBe(agentOf(p));
    expect(clientsOf(w).length).toBeGreaterThan(1);
    expect(agentTerms(w, p)).toEqual({ ask: 1, patience: 0 });
  });
  it('lo que haces con un cliente cuenta en la negociación con otro', () => {
    const w = start(), [a, b] = clientsOf(w);
    remember(w, a, 'rota', -8, 'Le prometiste 20 minutos y no los tuvo.');
    expect(trustOf(w, agentOf(b).id)).toBeLessThan(50);
    expect(agentTerms(w, b).ask).toBeGreaterThan(1);
    expect(guaranteeFor(w, b, 500_000)?.why).toContain('20 minutos');
    remember(w, a, 'cumplida', 5, 'Cumpliste.');
    expect(guaranteeFor(w, b, 500_000)).toBeNull();
  });
  it('con una promesa rota, sin garantía no firma; con ella, sí', () => {
    const w = start();
    for (const q of roster(w, 'uni').slice(0, 3)) releasePlayer(w, 'uni', q.id);
    w.clubs.uni.salaryBudget *= 2; w.clubs.uni.transferBudget += 1_000_000;
    const p = freeAgents(w).filter(x => x.age <= 28).sort((x, y) => overall(y) - overall(x)).slice(20, 200).find(x => startNegotiation(structuredClone(w), x.id).ok)!;
    remember(w, p, 'rota', -8, 'Le fallaste a otro.');
    const n = startNegotiation(w, p.id).negotiation!, asked = n.rounds[0].terms;
    expect(n.guarantee).toBeTruthy();
    expect(asked.option).toBe('player');
    const r = sendOffer(w, n.id, { ...asked, salary: asked.salary * 1.3, option: 'none', signingBonus: 0 });
    expect(r.agreed).toBeFalsy();
    expect(r.message).toContain('garantía');
    expect(n.rounds.at(-1)!.terms.option).toBe('player');
    expect(acceptCounter(w, n.id).agreed).toBe(true);
    expect(agentsOf(w).book[agentOf(p).id].log[0].kind).toBe('acuerdo');
  });
  it('uno que se fía de ti te ofrece a un cliente, y se puede aceptar desde el buzón', () => {
    const w = start();
    for (const p of roster(w, 'uni').slice(0, 3)) releasePlayer(w, 'uni', p.id);
    for (const p of Object.values(w.players).slice(0, 400)) (agentsOf(w).book[agentOf(p).id] ??= { trust: 85, log: [] }).trust = 85;
    let news;
    for (let i = 0; i < 40 && !news; i++) { w.date = addDays(w.date, 1); agentsDaily(w); news = w.news.find(n => n.decision?.type === 'agente'); }
    expect(news).toBeTruthy();
    const p = w.players[news!.decision!.payload!.playerId], r = decide(w, news!.id, 'si');
    expect(r.ok).toBe(true);
    expect(p.teamId === 'uni' || w.negotiations!.some(n => n.playerId === p.id && n.status === 'open')).toBe(true);
    expect(agentsView(w).length).toBeGreaterThan(5);
  });
});

describe('historias', () => {
  const match = (w: World, rival: string, us: number, them: number, extra: Partial<Fixture> = {}): Fixture => ({ id: 'fx' + us, comp: 'liga', round: 5, date: w.date, homeId: 'uni', awayId: rival, phase: 'regular', result: { home: us, away: them } as Fixture['result'], ...extra });
  it('el que se fue vuelve cuando os enfrentáis y cuando queda libre', () => {
    const w = start(), p = best(w, 'uni')[0];
    executeTransfer(w, 'bar', p, 500_000, p.contract!.salary, 2);
    const s = w.stories!.list[0];
    expect(s).toMatchObject({ kind: 'ex', clubId: 'bar', from: 'uni' });
    storiesDaily(w);
    expect(storiesFor(w, { homeId: 'uni', awayId: 'bar' })).toEqual([s]);
    w.fixtures.push({ ...match(w, 'bar', 0, 0), result: undefined, date: addDays(w.date, 1) });
    storiesDaily(w);
    expect(w.press[0].headline).toContain(p.name);
    for (let i = 0; i < 9; i++) { const q = storyQuestion({ ...w, id: 'x' + i } as World); if (q) expect(q.topic).toBe('ex'); }
    const line = { playerId: p.id, name: p.name, seconds: 1500, pts: 24, fg2m: 9, fg2a: 12, fg3m: 2, fg3a: 4, ftm: 0, fta: 0, oreb: 1, dreb: 4, ast: 3, stl: 1, tov: 1, blk: 0, blkAgainst: 0, pf: 1, pfd: 1, plusMinus: 5 };
    storiesAfterMatch(w, match(w, 'bar', 80, 88), { home: { players: [] }, away: { players: [line] } } as never);
    expect(s.beats.at(-1)!.text).toContain('24 puntos');
    expect(s.met).toBe(1);
    setTeam(p, null);
    storiesDaily(w);
    expect(w.news[0].title).toContain('vuelve a estar libre');
    expect(storiesView(w).open.some(x => x.id === s.id && x.player?.id === p.id)).toBe(true);
  });
  it('un cedido que destaca: prometes sitio y en enero se comprueba', () => {
    const w = start(), y = youthSquad(w, 'uni').filter(p => p.age >= 18).sort((a, b) => overall(b) - overall(a)).find(p => loanTargets(w, p).some(t => t.accepts))!, t = loanTargets(w, y).find(x => x.accepts)!;
    expect(offerLoan(w, y.id, t.id, lendOpening(w, y, t)).agreed).toBe(true);
    const s = w.stories!.list.find(x => x.playerId === y.id)!;
    w.phase = 'regular'; w.date = `${w.season}-12-01`;
    y.stats.gp = 10; y.stats.pts = 120; y.stats.pir = 130; y.stats.min = 240; y.recentMin = [24, 24, 24, 24, 24];
    storiesDaily(w);
    const n = w.news.find(x => x.decision?.type === 'historia')!;
    expect(n.title).toContain(y.name);
    decide(w, n.id, 'sitio');
    expect(s.word).toBe(w.season + 1);
    // Vuelve y no juega
    w.season++; w.date = `${w.season}-08-21`; delete y.loan; setTeam(y, 'uni'); y.youth = false;
    storiesDaily(w);
    expect(s.closed).toBeUndefined();
    w.date = `${w.season + 1}-01-01`; y.stats.gp = 12; y.stats.min = 40;
    const before = trustOf(w, agentOf(y).id);
    storiesDaily(w);
    expect(s.closed).toBe(w.date);
    expect(trustOf(w, agentOf(y).id)).toBeLessThan(before);
    expect(answerStory(w, s.id, 'sitio')).toContain('Ya no');
  });
  it('quien te elimina deja una cuenta pendiente que se cierra al ganarle', () => {
    const w = start();
    w.series.push({ id: 'sx', stage: 'QF', highSeed: 'uni', lowSeed: 'val', bestOf: 3, winsHigh: 0, winsLow: 2, winner: 'val' });
    storiesAfterMatch(w, match(w, 'val', 70, 80, { seriesId: 'sx', phase: 'playoff' }), null);
    const s = w.stories!.list[0];
    expect(s.kind).toBe('rival');
    expect(storiesView(w).open[0].title).toContain('Cuenta pendiente');
    storiesAfterMatch(w, match(w, 'val', 90, 80), null);
    expect(s.closed).toBe(w.date);
    w.series.push({ id: 'sy', stage: 'F', highSeed: 'uni', lowSeed: 'val', bestOf: 5, winsHigh: 1, winsLow: 3, winner: 'val' });
    storiesAfterMatch(w, match(w, 'val', 60, 80, { seriesId: 'sy', phase: 'playoff' }), null);
    expect(s.closed).toBeUndefined();
    expect(s.beats.at(-1)!.text).toContain('final');
    expect(storiesView(w).open[0].title).toContain('Rivalidad');
  });
  it('un rumor acaba confirmado, desmentido o frío', () => {
    const w = start(), p = best(w, 'jov')[0], r = { id: 'r1', date: w.date, headline: '', body: '', tag: 'mercado' as const, clubId: 'val', playerId: p.id, trust: 2 };
    expect(rumourState(w, r).key).toBe('abierto');
    expect(rumourState({ ...w, date: addDays(w.date, 40) } as World, r).key).toBe('frio');
    executeTransfer(w, 'bar', p, 500_000, p.contract!.salary, 2);
    expect(rumourState(w, r).key).toBe('no');
    expect(rumourState(w, { ...r, clubId: 'bar' }).key).toBe('si');
  });
});
