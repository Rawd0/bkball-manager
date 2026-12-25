import { describe, expect, it } from 'vitest';
import { chooseClub } from '../src/game/game.js';
import { createWorld } from '../src/game/world.js';
import { realDatabase } from '../src/data/realDatabase.js';
import { ensureAbroad } from '../src/game/abroad.js';
import { assignScout, criteriaLabel, knowledgeOf, normalizeCriteria, scoutingDays, searchPool } from '../src/game/scouting.js';
import { scoutingView, squadNeeds } from '../src/server/views.js';

describe('ojeo por perfil y necesidades', () => {
  it('el ojeador trae candidatos que cumplen el perfil y los deja mejor conocidos', () => {
    const w = createWorld(611, 'T', 'sc1', realDatabase());
    chooseClub(w, 'uni');
    ensureAbroad(w);
    const c = normalizeCriteria({ pos: 1, maxAge: 27, where: 'todo', license: 'sin-ext' });
    expect(criteriaLabel(w, c)).toBe('Base, hasta 27 años, sin extracomunitarios, en cualquier sitio');
    const pool = searchPool(w, c);
    expect(pool.length).toBeGreaterThan(5);
    for (const p of pool) {
      expect(p.position).toBe(1);
      expect(p.age).toBeLessThanOrEqual(27);
      expect(p.teamId).not.toBe('uni');
      expect(p.nationality === 'EXT' && !p.passport && !p.homegrown).toBe(false);
    }
    const a = assignScout(w, undefined, 'search', '', c);
    expect(a.days).toBeGreaterThanOrEqual(10);
    scoutingDays(w, a.days);
    const rep = w.scoutReports![0];
    expect(rep.kind).toBe('search');
    expect(rep.results!.length).toBe(6);
    for (const r of rep.results!) {
      expect(pool.some(p => p.id === r.playerId)).toBe(true);
      expect(knowledgeOf(w, w.players[r.playerId])).toBeGreaterThanOrEqual(55);
      expect(['Mejora al titular', 'Rotación', 'Proyecto de futuro', 'Fondo de armario']).toContain(r.verdict);
    }
    const view = scoutingView(w);
    expect(view.reports[0].targetName).toContain('Base');
    expect(view.reports[0].results!.length).toBe(6);
    // Límite de búsquedas a la vez
    assignScout(w, undefined, 'search', '', c); assignScout(w, undefined, 'search', '', c); assignScout(w, undefined, 'search', '', c);
    expect(() => assignScout(w, undefined, 'search', '', c)).toThrow(/tres búsquedas/);
  });

  it('las necesidades marcan el puesto sin jugadores como urgente', () => {
    const w = createWorld(612, 'T', 'sc2', realDatabase());
    chooseClub(w, 'uni');
    const needs = squadNeeds(w);
    expect(needs).toHaveLength(5);
    for (const p of Object.values(w.players)) if (p.teamId === 'uni' && p.position === 5) p.teamId = null;
    expect(squadNeeds(w).find(n => n.position === 5)!.need).toBe('urgente');
  });
});

describe('lista de fichables', () => {
  it('en la liga salen todos los del puesto y el filtro de licencia distingue formación, comunitarios y extracomunitarios', async () => {
    const { transferListView } = await import('../src/server/views.js');
    const { roster, licenseOf } = await import('../src/game/world.js');
    const w = createWorld(613, 'T', 'tl', realDatabase());
    chooseClub(w, 'uni');
    const pivots = Object.keys(w.clubs).filter(id => id !== 'uni').flatMap(id => roster(w, id)).filter(p => p.position === 5);
    expect(transferListView(w, 5, 'liga').length).toBe(pivots.length);
    for (const lic of ['JFL', 'COM', 'EXT'] as const) {
      const rows = transferListView(w, undefined, 'liga', undefined, { license: lic });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every(r => r.license === lic)).toBe(true);
    }
    expect(transferListView(w, undefined, 'liga', undefined, { license: 'sin-ext' }).every(r => r.license !== 'EXT')).toBe(true);
    expect(licenseOf(w.players[transferListView(w, undefined, 'liga', undefined, { maxAge: 22 })[0].id]).length).toBe(3);
    expect(transferListView(w, undefined, 'liga', undefined, { maxAge: 22 }).every(r => r.age <= 22)).toBe(true);
  });
});

describe('buzón con enlaces', () => {
  it('los mensajes enlazan al informe, a la ficha y a la sección que toca', async () => {
    const { inboxView } = await import('../src/server/views.js');
    const { addNews } = await import('../src/game/world.js');
    const w = createWorld(614, 'T', 'ib', realDatabase());
    chooseClub(w, 'uni');
    const c = normalizeCriteria({ pos: 5, maxAge: 30, style: 'protector', minHeight: 205 });
    expect(criteriaLabel(w, c)).toBe('Pívot protector del aro, hasta 30 años, desde 2,05 m, en cualquier sitio');
    for (const p of searchPool(w, c)) expect(p.heightCm).toBeGreaterThanOrEqual(205);
    const a = assignScout(w, undefined, 'search', '', c);
    scoutingDays(w, a.days);
    const rep = w.scoutReports![0];
    const view = inboxView(w);
    const msg = view.items.find(n => n.title.startsWith('Búsqueda terminada'))!;
    expect(msg.links[0]).toEqual({ label: 'Ver el informe', to: `ojeo?informe=${rep.id}` });
    expect(msg.links.some(l => l.to === `jugador/${rep.results![0].playerId}`)).toBe(true);
    // Un mensaje cualquiera que nombra a un jugador propio y una oferta
    const mine = Object.values(w.players).find(p => p.teamId === 'uni' && !p.youth)!;
    addNews(w, 'transfer', `Oferta de Real Madrid por ${mine.name}`, 'Piden respuesta pronto.');
    const offer = inboxView(w).items.find(n => n.title.includes('Oferta de Real Madrid'))!;
    expect(offer.links.map(l => l.to)).toEqual(expect.arrayContaining([`jugador/${mine.id}`, 'club/rma', 'mercado?tab=offers']));
  });
});
