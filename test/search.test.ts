import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { chooseClub } from '../src/game/game.js';
import { createWorld } from '../src/game/world.js';
import { search } from '../src/server/search.js';
import { clubPageView, playerDetail } from '../src/server/views.js';

describe('buscador global', () => {
  const w = createWorld(71, 'T', 'busca', realDatabase());
  chooseClub(w, 'uni');
  const first = (q: string) => search(w, q).groups[0];
  const group = (q: string, key: string) => search(w, q).groups.find(g => g.key === key);

  it('encuentra jugadores sin tildes, a trozos, por club y con erratas', () => {
    expect(first('tavares').items[0].title).toBe('Edy Tavares');
    expect(first('alberto diaz').items[0]).toMatchObject({ title: 'Alberto Díaz', tag: 'Tu equipo' });
    expect(group('perry unicaja', 'jugadores')!.items[0].title).toBe('Kendrick Perry');
    const typo = search(w, 'campaso');
    expect(typo.fuzzy).toBe(true);
    expect(typo.groups[0].items[0].title).toBe('Facu Campazzo');
    expect(search(w, 'xqzw').groups).toHaveLength(0);
  });

  it('entiende filtros en la frase', () => {
    const free = group('pívots libres', 'jugadores')!;
    expect(free.total).toBeGreaterThan(3);
    for (const h of free.items) { expect(h.sub).toMatch(/^Pívot/); expect(h.sub).toMatch(/agente libre$/); }
    for (const h of group('bases sub 23 formación', 'jugadores')!.items) expect(Number(/(\d+) años/.exec(h.sub)![1])).toBeLessThan(23);
    expect(search(w, 'pívots libres', 'jugadores').groups[0].items.length).toBeGreaterThan(7);
  });

  it('encuentra clubes, competiciones, partidos, secciones y conceptos', () => {
    expect(first('real madrid')).toMatchObject({ key: 'clubes' });
    expect(group('olympiacos', 'clubes')!.items[0].to).toBe('club/x-oly');
    expect(group('estudiantes', 'clubes')!.items[0]).toMatchObject({ to: 'club/est', sub: 'Madrid, Primera FEB' });
    expect(group('melilla', 'clubes')!.items[0].sub).toBe('Melilla, Segunda FEB');
    expect(group('primera feb', 'competiciones')!.items[0].to).toBe('clasificacion?liga=feb');
    expect(group('euroliga', 'competiciones')!.items[0].to).toBe('competiciones/EL');
    expect(group('jornada 5', 'partidos')!.total).toBe(9);
    expect(group('unicaja joventut', 'partidos')!.total).toBe(2);
    expect(first('finanzas').items[0].to).toBe('finanzas');
    expect(group('entradas', 'secciones')!.items[0].to).toContain('finanzas');
    expect(group('extracomunitario', 'conceptos')!.items[0].to).toBeUndefined();
    expect(group('bienvenido', 'mensajes')!.items[0].to).toMatch(/^buzon\?msg=/);
  });

  it('a los del filial de otros clubes los señala como tales, y no revela atributos ocultos', () => {
    const other = Object.values(w.players).find(p => p.youth && p.teamId && p.teamId !== 'uni')!;
    expect(group(other.name, 'jugadores')!.items.find(h => h.to === 'jugador/' + other.id)).toMatchObject({ tag: 'Filial' });
    expect(JSON.stringify(search(w, 'tavares'))).not.toContain('attrs');
  });

  it('cualquier club tiene ficha y los jugadores, su perfil de juego', () => {
    const c = clubPageView(w, 'x-oly')!;
    expect(c.foreign).toBe(true);
    expect(c.players.length).toBeGreaterThan(9);
    expect(c.comps[0].id).toBe('EL');
    expect(clubPageView(w, 'nada')).toBeNull();
    const mine = Object.values(w.players).find(p => p.teamId === 'uni' && !p.youth)!;
    const d = playerDetail(w, mine);
    expect(d.profile!.axes).toHaveLength(6);
    expect(d.profile!.style).toBeTruthy();
  });
});
