import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import {
  actionsOf, areaName, boardNotes, CLASSICS, cleanChance, cleanPlay, describePlay, dist, framesOf, freeChance, isThree, LIMIT, MAX_STEPS, playGain, readPlay, similarity, SPOTS,
  SYSTEM_PLAYS, type BoardPlay, type OwnPlay, type Spot,
} from '../src/engine/board.js';
import { createMatch, simulateGame } from '../src/engine/engine.js';
import { generateLeague } from '../src/engine/generator.js';
import { playProfile } from '../src/engine/playbook.js';
import type { PlayType, Team } from '../src/engine/types.js';
import { createPlay, deletePlay, editPlay, learnPlays, MAX_PLAYS, NEW_PLAY, notebookOf, playForEngine, playKnown, playsAfterGame, withPlays } from '../src/game/board.js';
import { clubDorsals } from '../src/game/dorsals.js';
import { matchTeamWithState } from '../src/game/dynamics.js';
import { advance, chooseClub, finishLive } from '../src/game/game.js';
import { liveAction, liveStep, liveView } from '../src/game/live.js';
import { activeSystem, editSystem, engineTactic, sanitizeTactic, systemsOf } from '../src/game/systems.js';
import { createWorld } from '../src/game/world.js';
import { boardView } from '../src/server/boardView.js';
import { gameView } from '../src/server/views.js';

const classic = (id: string) => CLASSICS.find(p => p.id === id)!;
const own = (p: BoardPlay, weight = 50, known = 0.8): OwnPlay => ({ id: p.id, name: p.name, start: p.start, ball: p.ball, steps: p.steps, weight, known });
const NAMES = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'];
const FIVE = NAMES.map((name, i) => ({ name, three: [13, 17, 12, 9, 3][i], mid: 11, finishing: 13, post: 9, passing: [16, 11, 10, 9, 8][i], handling: 11, strength: 11 }));
const _ = null;

describe('pizarra: lo que se lee del dibujo', () => {
  it('cada jugada del libro se reconoce como lo que es', () => {
    for (const [key, p] of Object.entries(SYSTEM_PLAYS)) expect(readPlay(p).base, p.name).toBe(key);
    // Son jugadas corrientes: ni regalan ventaja ni la quitan
    for (const p of Object.values(SYSTEM_PLAYS)) expect(Math.abs(readPlay(p).quality), p.name).toBeLessThan(0.25);
  });

  it('todas las plantillas caben en la pista y no amontonan a nadie al salir', () => {
    for (const p of [...CLASSICS, ...Object.values(SYSTEM_PLAYS)]) {
      const fr = framesOf(p);
      expect(p.steps.length).toBeLessThanOrEqual(MAX_STEPS);
      for (const f of fr) for (const [x, y] of f.at) { expect(Math.abs(x)).toBeLessThanOrEqual(LIMIT.x); expect(y).toBeGreaterThanOrEqual(LIMIT.y0); expect(y).toBeLessThanOrEqual(LIMIT.y1); }
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(dist(p.start[i], p.start[j]), p.name).toBeGreaterThan(1.1);
      expect(cleanPlay(p)).toEqual({ name: p.name, start: p.start, ball: p.ball, steps: p.steps });
    }
  });

  it('distingue bloqueo directo, continuación, corte, entrega en mano y pase', () => {
    const pnr = actionsOf(classic('cuernos'));
    expect(pnr[0]).toEqual([expect.objectContaining({ k: 'bloqueo', who: 4, for: 0, ball: true })]);
    expect(pnr[1].map(a => a.k)).toEqual(expect.arrayContaining(['salida', 'bote', 'corte', 'pase']));
    const r = readPlay(classic('cuernos'));
    expect(r).toMatchObject({ finisher: 4, passer: 0, shot: 'rim', direct: true, base: 'horns' });
    expect(r.why.roll).toBe(true);
    expect(actionsOf(classic('mano'))[1].some(a => a.k === 'mano' && a.to === 1)).toBe(true);
    expect(readPlay(classic('floppy'))).toMatchObject({ finisher: 1, shot: 'three', why: { screens: 2 } });
    expect(readPlay(classic('ucla'))).toMatchObject({ finisher: 0, shot: 'rim' });
    expect(readPlay(classic('hammer')).why.screens).toBe(1);
  });

  it('más ventaja y más espacio, mejor jugada; los amontonamientos y los pases largos la estropean', () => {
    const solo = readPlay({ start: classic('blanca').start, ball: 0, steps: [{ to: [_, _, _, _, _] }] });
    const roll = readPlay(classic('cuernos'));
    expect(roll.edge).toBeGreaterThan(solo.edge + 0.15);
    const crowd: BoardPlay = { id: 'x', name: 'x', start: [[0, 8], [1.6, 3], [-1.6, 3], [0.6, 4.6], [-0.6, 2]], ball: 0, steps: [{ to: [_, _, _, _, _], pass: 4 }] };
    expect(readPlay(crowd).space).toBeLessThan(0.1);
    expect(readPlay(crowd).quality).toBeLessThan(-0.5);
    expect(freeChance(readPlay(crowd))).toBeLessThan(freeChance(roll) - 0.1);
    const long: BoardPlay = { id: 'y', name: 'y', start: [[-6.9, 1.4], [6.9, 1.4], [0, 9], [-5, 7], [5, 7]], ball: 0, steps: [{ to: [_, _, _, _, _], pass: 1 }, { to: [_, _, _, _, _], pass: 0 }, { to: [_, _, _, _, _], pass: 1 }] };
    expect(readPlay(long).risk).toBeGreaterThan(readPlay(classic('mano')).risk + 0.2);
  });

  it('el dominio decide cuántas veces sale y cuánto se gana', () => {
    const r = readPlay(classic('espanol'));
    expect(cleanChance(r, 0.9)).toBeGreaterThan(cleanChance(r, 0.2) + 0.2);
    expect(playGain(0.5, 0.9)).toBeGreaterThan(playGain(0.5, 0.2));
    expect(playGain(1, 1)).toBeLessThanOrEqual(0.06);
    expect(playGain(-1, 1)).toBeLessThan(-0.05);
  });

  it('cuenta la jugada con palabras y da consejos sobre los cinco', () => {
    const text = describePlay(classic('floppy'), NAMES).flat().join(' ');
    expect(text).toContain('Dos sale de los bloqueos de');
    expect(text).toContain('Pase de Uno a Dos.');
    const notes = boardNotes(classic('floppy'), FIVE);
    expect(notes[0]).toMatchObject({ good: true });
    // Si termina quien no debe, lo dice y propone a otro
    const wrong = boardNotes(SYSTEM_PLAYS.horns, FIVE);
    expect(wrong.some(n => !n.good && n.text.includes('Dos'))).toBe(true);
    expect(boardNotes(classic('blanca'), FIVE)[0].good).toBe(false);
  });

  it('sitios con nombre y línea de tres', () => {
    expect(isThree([6.95, 1.4])).toBe(true);
    expect(isThree([6.2, 1.4])).toBe(false);
    expect(isThree([0, 8.8])).toBe(true);
    expect(areaName([-6.95, 1.4])).toBe('la esquina izquierda');
    expect(areaName([0.8, 2.2])).toBe('debajo del aro');
    for (const s of SPOTS) expect(Math.abs(s.at[0])).toBeLessThanOrEqual(LIMIT.x);
  });

  it('no acepta dibujos imposibles y arregla los que se salen', () => {
    expect(cleanPlay(null)).toBeNull();
    expect(cleanPlay({ start: [[0, 1]], ball: 0, steps: [] })).toBeNull();
    expect(cleanPlay({ start: [[0, 'a'], [0, 1], [0, 1], [0, 1], [0, 1]], ball: 0, steps: [] })).toBeNull();
    const p = cleanPlay({ name: '  Muy   larga '.repeat(9), start: [[99, -5], [0, 5], [1, 6], [2, 7], [3, 8]], ball: 7, steps: Array.from({ length: 12 }, () => ({ to: [[50, 50], 'x', null], pass: 0 })) })!;
    expect(p.start[0]).toEqual([LIMIT.x, LIMIT.y0]);
    expect(p.ball).toBe(0);
    expect(p.steps).toHaveLength(MAX_STEPS);
    expect(p.name.length).toBeLessThanOrEqual(26);
    // Pasarse el balón a uno mismo no es un pase
    expect(p.steps.every(s => s.pass === undefined)).toBe(true);
    expect(similarity(p, p)).toBe(1);
    expect(similarity(classic('floppy'), classic('hammer'))).toBeLessThan(0.75);
  });
});

describe('pizarra: el motor juega lo dibujado', () => {
  const L = generateLeague(3);
  const using = (t: Team, list: OwnPlay[]): Team => ({ ...t, tactic: { ...t.tactic, own: list } });
  const strip = (r: unknown) => JSON.stringify(r);

  it('sin jugadas propias, o con peso cero, el partido es el mismo de siempre', () => {
    const a = simulateGame(L[4], L[9], 77), b = simulateGame(using(L[4], []), L[9], 77), c = simulateGame(using(L[4], [own(classic('floppy'), 0, 0.2)]), L[9], 77);
    expect(strip(b)).toBe(strip(a));
    expect(strip(c)).toBe(strip(a));
  });

  it('el tiro sale de donde está dibujado y casi siempre lo hace quien tiene que hacerlo', () => {
    const p = classic('floppy'), spot = readPlay(p).spot;
    let shots = 0, right = 0, near = 0, assisted = 0, made = 0, used = 0;
    for (let i = 0; i < 12; i++) {
      const g = simulateGame(using(L[6], [own(p, 100, 0.9)]), L[11], 400 + i);
      used += g.home.own![p.id].n;
      expect(g.home.own![p.id].clean).toBeLessThanOrEqual(g.home.own![p.id].n);
      // Quién juega de escolta en cada momento
      let five = [...g.home.players.filter(x => x.started).map(x => x.playerId)];
      five = L[6].starters.slice();
      for (const e of g.events) {
        if (e.teamId !== L[6].id && !(e.d?.k === 'shot' && e.d.blocked)) continue;
        if (e.d?.k === 'sub' && e.teamId === L[6].id) five = five.map(id => (id === e.d!.o ? e.d!.p! : id));
        if (e.d?.k !== 'shot' || e.d.own !== p.id) continue;
        shots++;
        if (e.d.p === five[1]) { right++; if (dist([e.d.x!, e.d.y!], spot) < 1.2) near++; if (e.d.made) { made++; if (e.d.a === five[0]) assisted++; } }
      }
    }
    expect(used).toBeGreaterThan(250);
    expect(right / shots).toBeGreaterThan(0.5);
    expect(near / right).toBeGreaterThan(0.95);
    expect(assisted / made).toBeGreaterThan(0.75);
  }, 30_000);

  it('una pizarra buena y trabajada gana a una mala, y repetir siempre lo mismo se paga', () => {
    const bad: BoardPlay = { id: 'j9', name: 'Montón', start: [[0, 8], [1.6, 3], [-1.6, 3], [0.6, 4.6], [-0.6, 2]], ball: 0, steps: [{ to: [_, _, _, _, _], pass: 4 }] };
    const ppp = (list: OwnPlay[]) => { let pts = 0, n = 0; for (let i = 0; i < 260; i++) { const g = simulateGame(using(L[i % 18], list), L[(i * 5 + 7) % 18 === i % 18 ? (i + 1) % 18 : (i * 5 + 7) % 18], 900 + i, { events: false }); pts += g.home.pts; n += g.home.possessions; } return pts / n; };
    const good = ppp(['espanol', 'floppy', 'cuernos', 'ucla', 'mano', 'hammer'].map(id => own(classic(id), 30, 0.95)));
    expect(good).toBeGreaterThan(ppp([own(bad, 180, 0.95)]) + 0.02);
    expect(good).toBeGreaterThan(ppp([own(classic('floppy'), 2000, 0.95)]) + 0.02);
  }, 60_000);

  it('en un tiempo muerto se puede pedir una jugada concreta y sale en el siguiente ataque', () => {
    const p = own(classic('ucla'), 0, 0.3);
    let seen = 0, asked = 0;
    for (let i = 0; i < 30; i++) {
      const m = createMatch(L[2], L[3], 60 + i, { coach: ['usuario', 'ia'] });
      while (m.ticks < 12) m.tick();
      m.timeout(0, 'jugada', undefined, p);
      expect(m.events.at(-1)!.text).toContain(p.name);
      asked++;
      const from = m.events.length;
      for (let k = 0; k < 6; k++) m.tick();
      if (m.events.slice(from).some(e => e.d?.own === p.id || e.text.includes(p.name))) seen++;
    }
    expect(seen / asked).toBeGreaterThan(0.6);
  });

  it('lo que enseña la pizarra de cada jugada del libro coincide con lo que hace el motor', () => {
    const five = { ...L[7], players: L[7].starters.map(id => ({ ...L[7].players.find(p => p.id === id)! })) };
    for (const p of five.players) p.attrs = { ...p.attrs, stamina: 100 };
    for (const play of ['pickAndRoll', 'post', 'offScreen'] as PlayType[]) {
      const tactic = { ...five.tactic, plays: { [play]: 100 } };
      const want = playProfile(five.players, play, tactic), got = [0, 0, 0, 0, 0];
      let n = 0;
      for (let i = 0; i < 40; i++) for (const e of simulateGame({ ...five, tactic }, L[12], 70 + i).events) {
        if (e.d?.k === 'shot' && e.d.play === play && five.starters.includes(e.d.p!)) { got[five.starters.indexOf(e.d.p!)]++; n++; }
      }
      got.forEach((g, i) => expect(Math.abs(g / n - want.finish[i]), `${play} puesto ${i + 1}`).toBeLessThan(0.06));
      expect(Object.values(want.shots).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    }
  }, 30_000);
});

describe('pizarra: el cuaderno del entrenador', () => {
  const game = (seed = 3) => { const w = createWorld(seed, 'T', 'bo' + seed, realDatabase()); chooseClub(w, 'uni'); return w; };

  it('una jugada nueva entra en el sistema con poco peso y llega al partido', () => {
    const w = game(), c = w.clubs.uni, p = createPlay(w, 'espanol');
    expect(p).toMatchObject({ id: 'j1', name: 'Bloqueo español', known: NEW_PLAY });
    expect(activeSystem(c).tactic.ownWeights).toEqual({ j1: 8 });
    const t = matchTeamWithState(w, 'uni').tactic;
    expect(t.own).toEqual([expect.objectContaining({ id: 'j1', weight: 8, known: NEW_PLAY / 100 })]);
    // Los demás equipos no tienen pizarra
    expect(matchTeamWithState(w, 'rma').tactic.own).toBeUndefined();
    // La que está en blanco no se juega hasta que se dibuja
    const empty = createPlay(w);
    expect(matchTeamWithState(w, 'uni').tactic.own).toHaveLength(1);
    expect(() => playForEngine(w, empty.id)).toThrow('sin dibujar');
    expect(createPlay(w, 'espanol').name).toBe('Bloqueo español 2');
    while (notebookOf(w).plays.length < MAX_PLAYS) createPlay(w);
    expect(() => createPlay(w)).toThrow('caben');
  });

  it('se aprende entrenando, se olvida lo que se cambia y dibujar el primer día no cuesta nada', () => {
    const w = game(), p = createPlay(w, 'cuernos');
    const moved = structuredClone({ name: p.name, start: p.start, ball: p.ball, steps: p.steps });
    moved.start[1] = [5, 8] as Spot;
    editPlay(w, p.id, moved);
    expect(playKnown(p)).toBe(NEW_PLAY);
    for (let i = 0; i < 25; i++) learnPlays(w, 1.5, 0.4);
    const learned = playKnown(p);
    expect(learned).toBeGreaterThan(45);
    expect(learned).toBeLessThan(90);
    // Un retoque pequeño casi no se nota; volver a dejarla como estaba, nada
    const tweak = structuredClone(moved); tweak.start[2] = [6.6, 2.1];
    editPlay(w, p.id, tweak);
    expect(playKnown(p)).toBeGreaterThan(learned * 0.93);
    editPlay(w, p.id, { ...moved, steps: [{ to: [_, _, _, _, _], pass: 1 }] });
    expect(playKnown(p)).toBeLessThan(learned * 0.8);
    editPlay(w, p.id, moved);
    expect(playKnown(p)).toBe(learned);
    expect(() => editPlay(w, p.id, { start: 3 })).toThrow('No se entiende');
  });

  it('los pesos se guardan con el sistema y borrar una jugada la quita de todos', () => {
    const w = game(), c = w.clubs.uni, a = createPlay(w, 'floppy'), b = createPlay(w, 'ucla');
    const s = systemsOf(c)[0];
    editSystem(w, c, s.id, sanitizeTactic({ ...s.tactic, ownWeights: { [a.id]: 30, [b.id]: 999, mala: 5 }, own: [{ hackeo: 1 }] as never }, s.tactic));
    expect(s.tactic.ownWeights).toEqual({ [a.id]: 30, [b.id]: 50 });
    expect(s.tactic.own).toBeUndefined();
    expect(withPlays(w, 'uni', engineTactic(s)).own!.map(p => p.weight)).toEqual([30, 50]);
    deletePlay(w, a.id);
    expect(s.tactic.ownWeights).toEqual({ [b.id]: 50 });
    expect(notebookOf(w).plays.map(p => p.id)).toEqual([b.id]);
    expect(() => deletePlay(w, a.id)).toThrow('no está');
  });

  it('si cambias de club el cuaderno va contigo, pero hay que enseñarlo otra vez', () => {
    const w = game(), p = createPlay(w, 'floppy');
    for (let i = 0; i < 30; i++) learnPlays(w, 1.5, 0.4);
    expect(playKnown(p)).toBeGreaterThan(50);
    w.userClubId = 'jov';
    expect(notebookOf(w).plays[0].known).toBe(NEW_PLAY);
    expect(withPlays(w, 'jov', engineTactic(activeSystem(w.clubs.jov))).own![0].weight).toBe(0);
    expect(withPlays(w, 'uni', engineTactic(activeSystem(w.clubs.uni))).own).toBeUndefined();
  });

  it('el buzón avisa cuando el equipo domina una jugada y cuando una muy usada no funciona', () => {
    const w = game(), p = createPlay(w, 'floppy'), told = (t: string) => w.news.filter(n => n.title.includes(t));
    for (let i = 0; i < 70; i++) learnPlays(w, 1.5, 0.4);
    expect(playKnown(p)).toBeGreaterThan(75);
    expect(told('ya domina')).toHaveLength(1);
    expect(told('ya domina')[0]).toMatchObject({ kind: 'staff', important: false, links: [{ to: `tactica/pizarra?jugada=${p.id}` }] });
    for (let i = 0; i < 7; i++) playsAfterGame(w, { possessions: 75, pts: 90, own: { [p.id]: { name: p.name, n: 30, clean: 10, pts: 20 } } } as never);
    expect(told('no está funcionando')).toHaveLength(1);
    expect(told('no está funcionando')[0].body).toContain('0,67 puntos por ataque');
    expect(told('no está funcionando')[0].body).toContain('no sale como está dibujada');
  });

  it('se juega en los partidos simulados y se apunta cuánto da', () => {
    const w = game(6), c = w.clubs.uni, p = createPlay(w, 'cuernos');
    w.liveMode = 'off';
    activeSystem(c).tactic.ownWeights![p.id] = 40;
    let games = 0;
    while (games < 3) { const r = advance(w); if (r.userGameId) games++; }
    expect(p.use.n).toBeGreaterThan(15);
    expect(p.use.pts).toBeGreaterThan(p.use.n * 0.5);
    expect(playKnown(p)).toBeGreaterThan(NEW_PLAY);
    const v = boardView(w);
    expect(v.plays[0].use!.n).toBe(p.use.n);
    expect(v.rest!.pts / v.rest!.n).toBeGreaterThan(0.7);
    expect(v.people.length).toBeGreaterThan(10);
    expect(v.five).toHaveLength(5);
    expect(v.book.pickAndRoll!.finish.reduce((a, b) => a + b, 0)).toBeGreaterThan(96);
    expect(v.rival!.five).toHaveLength(5);
    // La repetición tiene el dibujo de las que salieron
    const g = Object.values(w.games).find(x => x.drawn)!;
    expect(gameView(w, g.id)!.drawn[p.id].steps).toEqual(p.steps);
  }, 60_000);

  it('en la pista nadie repite dorsal y siempre es el mismo', () => {
    const w = game(4);
    for (const id of ['uni', 'tfe', 'x-oly']) {
      const a = clubDorsals(w, id), b = clubDorsals(w, id);
      expect(new Set(a.values()).size).toBe(a.size);
      expect([...a]).toEqual([...b]);
    }
    const [one, two] = Object.values(w.players).filter(p => p.teamId === 'uni');
    one.dorsal = two.dorsal = 77; one.joined = '2020-08-01'; two.joined = '2026-08-01';
    expect(clubDorsals(w, 'uni').get(one.id)).toBe(77);
    expect(clubDorsals(w, 'uni').get(two.id)).not.toBe(77);
  });

  it('en directo: tiempo muerto y última posesión con una jugada del cuaderno', () => {
    const w = game(8), p = createPlay(w, 'ucla');
    let r = advance(w, { live: true }), n = 0;
    while (!w.live && n++ < 30) { if (w.prematch) w.prematch.confirmed = true; r = advance(w, { live: true }); }
    expect(r.live).toBe(true);
    liveStep(w, 10);
    expect(liveView(w).ownPlays).toEqual([expect.objectContaining({ id: p.id, name: p.name, finisher: 0 })]);
    const m = liveAction(w, { type: 'timeout', plan: 'jugada', play: playForEngine(w, p.id) });
    expect(m.events.at(-1)!.text).toContain(`«${p.name}»`);
    // Aunque se borre a mitad de partido, el partido en curso se reconstruye igual
    deletePlay(w, p.id);
    liveStep(w, 8);
    expect(liveView(w).drawn[p.id].name).toBe(p.name);
    const id = finishLive(w).userGameId;
    expect(id).toBeTruthy();
  }, 60_000);
});
