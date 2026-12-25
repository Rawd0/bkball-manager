import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { realDatabase } from '../src/data/realDatabase.js';
import { fictionalDatabase } from '../src/data/fictional.js';
import { validateDatabase } from '../src/server/dbEditor.js';
import { buildServer } from '../src/server/main.js';
import { PRESS_ADJUSTMENTS, pressRuleError } from '../src/data/acb-2026-27/press.js';

describe('editor de bases de datos', () => {
  it('las bases incluidas son válidas y los errores se explican', () => {
    expect(validateDatabase(realDatabase())).toEqual([]);
    expect(validateDatabase(fictionalDatabase(1))).toEqual([]);
    const db = realDatabase();
    db.clubs.splice(db.clubs.findIndex(c => c.league === 'feb'), 1);
    db.players[0].position = 9 as never;
    db.players[1].clubId = 'nope';
    const errs = validateDatabase(db);
    expect(errs.some(e => e.includes('La Primera FEB: el número de clubes debe ser par'))).toBe(true);
    expect(errs.some(e => e.includes('puesto no válido'))).toBe(true);
    expect(errs.some(e => e.includes('(nope) no existe'))).toBe(true);
  });

  it('copiar, editar, exportar, importar y jugar con una base propia', async () => {
    const app = buildServer(mkdtempSync(join(tmpdir(), 'bk-db-')));
    // Las incluidas no se pueden modificar
    const ro = await app.inject({ method: 'PUT', url: '/api/databases/acb-2026-27', payload: realDatabase() });
    expect(ro.statusCode).toBe(400);

    const copy = await app.inject({ method: 'POST', url: '/api/databases', payload: { from: 'acb-2026-27', name: 'Mi ACB' } });
    const { id } = copy.json() as { id: string };
    expect(id).toBe('mi-acb');
    const db = (await app.inject({ url: `/api/databases/${id}` })).json();
    expect(db.editable).toBe(true);
    expect(db.errors).toEqual([]);

    // Renombrar un club y fichar a un jugador inventado
    const club = db.clubs[0];
    club.name = 'Club Editado';
    const p = { ...db.players.find((x: { clubId: string }) => x.clubId === club.id), id: 'edit-1', name: 'Jugador Editado' };
    db.players.push(p);
    const { editable: _e, errors: _x, ...file } = db;
    const saved = (await app.inject({ method: 'PUT', url: `/api/databases/${id}`, payload: file })).json();
    expect(saved).toEqual({ ok: true, errors: [] });

    // Con un problema se guarda igual, pero no se puede jugar
    const broken = { ...file, clubs: file.clubs.slice(1) };
    const r = (await app.inject({ method: 'PUT', url: `/api/databases/${id}`, payload: broken })).json();
    expect(r.ok).toBe(false);
    const blocked = await app.inject({ method: 'POST', url: '/api/saves', payload: { managerName: 'X', database: id } });
    expect(blocked.statusCode).toBe(400);
    await app.inject({ method: 'PUT', url: `/api/databases/${id}`, payload: file });

    // Exportar e importar da una copia nueva con otro identificador
    const exp = await app.inject({ url: `/api/databases/${id}/export` });
    expect(exp.headers['content-disposition']).toContain('mi-acb.bkball-db.json');
    const imp = (await app.inject({ method: 'POST', url: '/api/databases/import', payload: exp.json() })).json();
    expect(imp.id).not.toBe(id);
    expect(imp.errors).toEqual([]);

    // La partida usa la base editada
    const save = (await app.inject({ method: 'POST', url: '/api/saves', payload: { managerName: 'X', database: id } })).json();
    const clubs = (await app.inject({ url: `/api/saves/${save.id}/clubs` })).json() as { name: string }[];
    expect(clubs.some(c => c.name === 'Club Editado')).toBe(true);

    // Borrar
    expect((await app.inject({ method: 'DELETE', url: `/api/databases/${imp.id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: '/api/databases/ficticia' })).statusCode).toBe(400);
    const list = (await app.inject({ url: '/api/databases' })).json() as { id: string }[];
    expect(list.map(d => d.id)).toContain(id);
    expect(list.map(d => d.id)).not.toContain(imp.id);
  }, 60000);

  it('ajustes de prensa: cumplen las reglas y se aceptan, rechazan y deshacen', async () => {
    const real = realDatabase();
    for (const a of PRESS_ADJUSTMENTS) {
      expect(pressRuleError(a)).toBeNull();
      expect(real.players.find(p => p.id === a.playerId)?.name).toBe(a.playerName);
    }
    expect(pressRuleError({ ...PRESS_ADJUSTMENTS[0], delta: 3 })).toMatch(/±1 o ±2/);
    expect(pressRuleError({ ...PRESS_ADJUSTMENTS[0], attr: 'three' as never })).toMatch(/no es un atributo/);
    expect(pressRuleError({ ...PRESS_ADJUSTMENTS[0], sources: PRESS_ADJUSTMENTS[0].sources.slice(0, 2) })).toMatch(/medios distintos/);

    const app = buildServer(mkdtempSync(join(tmpdir(), 'bk-press-')));
    expect((await app.inject({ method: 'POST', url: '/api/databases/acb-2026-27/press', payload: { key: 'r12:interiorDef', decision: 'aceptada' } })).statusCode).toBe(400);
    const { id } = (await app.inject({ method: 'POST', url: '/api/databases', payload: { from: 'acb-2026-27', name: 'Prensa' } })).json();
    const list = (await app.inject({ url: `/api/databases/${id}/press` })).json() as { key: string; before: number; after: number; status: string }[];
    expect(list.length).toBe(PRESS_ADJUSTMENTS.length);
    const t = list.find(x => x.key === 'r12:interiorDef')!;
    expect(t.status).toBe('pendiente');
    const attr = async () => (await app.inject({ url: `/api/databases/${id}` })).json().players.find((p: { id: string }) => p.id === 'r12').attrs.interiorDef as number;
    const v0 = await attr();
    const decide = (decision: string) => app.inject({ method: 'POST', url: `/api/databases/${id}/press`, payload: { key: t.key, decision } });
    const after = (await decide('aceptada')).json().find((x: { key: string }) => x.key === t.key);
    expect(after).toMatchObject({ status: 'aceptada', before: t.before, after: t.after });
    expect(await attr()).toBe(v0 + 10);
    await decide('aceptada'); // repetir no suma dos veces
    expect(await attr()).toBe(v0 + 10);
    await decide('rechazada');
    expect(await attr()).toBe(v0);
    await decide('pendiente');
    expect(await attr()).toBe(v0);
  });
});
