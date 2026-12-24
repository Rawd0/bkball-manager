import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { overall } from '../src/engine/engine.js';
import { lockerRoom } from '../src/game/dynamics.js';
import { addDays } from '../src/game/dates.js';
import { advanceDay, chooseClub, confirmPrematch } from '../src/game/game.js';
import { decide, inboxDaily } from '../src/game/inbox.js';
import { captainOf, influence, moodContext, moodDaily, moodEvent, moodFactors, moodTarget } from '../src/game/mood.js';
import { canMentor, mentorRate, peopleOf, resolveIncident, setCaptain, setMentor, talkOptions, talkTo, teamActivity, teamMeeting } from '../src/game/people.js';
import { createWorld, matchTeam, roster } from '../src/game/world.js';
import { lockerView } from '../src/server/views.js';

const game = (seed = 21) => { const w = createWorld(seed, 'T', 'pe' + seed, realDatabase()); chooseClub(w, 'uni'); w.phase = 'regular'; w.date = '2026-11-10'; return w; };
const best = (w: ReturnType<typeof game>) => [...roster(w, 'uni')].sort((a, b) => overall(b) - overall(a));

describe('gestión del grupo', () => {
  it('la moral tiende a lo que piden las circunstancias, con causas que se pueden leer', () => {
    const w = game();
    const [star] = best(w);
    delete star.traits; star.traits = ['ambicioso'];
    star.squadRole = 'suplente'; star.recentMin = [3, 2, 0, 4, 1];
    const f = moodFactors(w, star, moodContext(w, 'uni'));
    expect(f.find(x => x.key === 'papel')!.value).toBeLessThan(-10);
    expect(f[0].text.length).toBeGreaterThan(10);
    const target = moodTarget(f);
    expect(target).toBeLessThan(50);
    for (let i = 0; i < 40; i++) moodDaily(w, id => lockerRoom(w, id));
    expect(star.morale).toBeLessThan(55);
    const low = star.morale;
    // Con su papel y sus minutos, se recupera
    star.squadRole = 'estrella'; star.recentMin = [30, 29, 31, 28, 30];
    for (let i = 0; i < 40; i++) moodDaily(w, id => lockerRoom(w, id));
    expect(star.morale).toBeGreaterThan(low + 15);
  });

  it('charlas a solas: cuentan el momento y el carácter, y no se pueden repetir cada día', () => {
    const w = game();
    const p = best(w)[2];
    p.traits = ['profesional']; p.form = 7; p.morale = 60;
    const opt = talkOptions(w, p);
    expect(opt.topics.find(t => t.key === 'elogiar')!.good).toBe(true);
    const r = talkTo(w, p.id, 'elogiar');
    expect(r.value).toBeGreaterThan(2);
    expect(p.morale).toBeGreaterThan(60);
    expect(() => talkTo(w, p.id, 'exigir')).toThrow(/hace poco/);
    const q = best(w)[3];
    q.traits = ['conflictivo']; q.morale = 30; q.form = 2;
    expect(talkOptions(w, q).topics.find(t => t.key === 'exigir')!.tip).toBe('Arriesgado');
  });

  it('una promesa de renovación incumplida se paga', () => {
    const w = game();
    const p = best(w)[4];
    p.contract!.years = 1; p.morale = 70;
    talkTo(w, p.id, 'renovar');
    const before = p.morale;
    for (let i = 0; i < 46; i++) { w.date = addDays(w.date, 1); inboxDaily(w); }
    expect(p.morale).toBeLessThan(before);
    expect(w.news.some(n => /hablaríamos/.test(n.title))).toBe(true);
    expect(w.promises!.some(x => x.playerId === p.id)).toBe(false);
  });

  it('reunión, actividad, capitán y mentores', () => {
    const w = game();
    const r = teamMeeting(w, 'unir');
    expect(r.reactions).toHaveLength(roster(w, 'uni').length);
    expect(() => teamMeeting(w, 'unir')).toThrow(/espera/);
    const cash = w.clubs.uni.balance;
    teamActivity(w, 'cena');
    expect(cash - w.clubs.uni.balance).toBe(6000);
    const before = captainOf(w, 'uni')!;
    const other = roster(w, 'uni').filter(p => p.id !== before.id).sort((a, b) => influence(w, b) - influence(w, a))[0];
    setCaptain(w, other.id);
    expect(captainOf(w, 'uni')!.id).toBe(other.id);
    expect(before.moodEvents!.some(e => e.key === 'brazalete' && e.value < 0)).toBe(true);
    const mentor = roster(w, 'uni').find(p => canMentor(w, p))!;
    mentor.traits = ['profesional'];
    const young = Object.values(w.players).find(p => p.teamId === 'uni' && p.age <= 20)!;
    setMentor(w, young.id, mentor.id);
    expect(mentorRate(w, young)).toBeGreaterThan(1.1);
    expect(() => setMentor(w, mentor.id, young.id)).toThrow();
  });

  it('disciplina: la multa entra en caja y apartar a un jugador le deja fuera de la convocatoria', () => {
    const w = game();
    const p = best(w)[1];
    const add = (severity: number) => { peopleOf(w).incidents.unshift({ id: 'i' + severity, date: w.date, playerId: p.id, name: p.name, type: 'noche', severity }); return 'i' + severity; };
    const cash = w.clubs.uni.balance;
    resolveIncident(w, add(2), 'multar');
    expect(w.clubs.uni.balance).toBeGreaterThan(cash);
    expect(matchTeam(w, 'uni').players.some(x => x.id === p.id)).toBe(true);
    resolveIncident(w, add(3), 'apartar');
    expect(matchTeam(w, 'uni').players.some(x => x.id === p.id)).toBe(false);
    expect(lockerView(w).incidents[0].action).toMatch(/Apartado/);
  });

  it('en una temporada día a día hay ruedas de prensa y un solo aviso de cansancio para todos', () => {
    const w = createWorld(22, 'T', 'pe-dia', realDatabase());
    chooseClub(w, 'bkn'); w.liveMode = 'off';
    const seen = new Map<string, number>();
    const ids = new Set<string>();
    for (let i = 0; i < 190 && w.userClubId; i++) {
      const r = advanceDay(w);
      if (r.stop === 'preview') { confirmPrematch(w); }
      for (const n of w.news.slice(0, 25)) if (n.decision && !ids.has(n.id)) {
        ids.add(n.id); seen.set(n.decision.type, (seen.get(n.decision.type) ?? 0) + 1);
        if (n.decision.type === 'press' || n.decision.type === 'restall' || n.decision.type === 'discipline') expect(decide(w, n.id, n.decision.options[0].key).ok).toBe(true);
      }
    }
    expect(seen.get('press') ?? 0).toBeGreaterThan(1);
    expect(seen.get('press') ?? 0).toBeLessThan(16);
    expect(seen.get('restall') ?? 0).toBeLessThan(14);
    expect(seen.get('discipline') ?? 0).toBeLessThan(12);
  }, 60_000);

  it('los efectos caducan', () => {
    const w = game();
    const p = best(w)[0];
    moodEvent(w, p, 'charla', 'Charla', 8, addDays(w.date, 5));
    const ctx = moodContext(w, 'uni');
    expect(moodFactors(w, p, ctx).some(f => f.key === 'charla')).toBe(true);
    w.date = addDays(w.date, 6);
    expect(moodFactors(w, p, ctx).some(f => f.key === 'charla')).toBe(false);
  });
});
