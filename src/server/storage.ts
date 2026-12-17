// Partidas guardadas en SQLite (un único archivo en DATA_DIR).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import { migrate } from '../game/migrate.js';
import type { World } from '../game/model.js';

export interface SaveSummary {
  id: string;
  name: string;
  managerName: string;
  clubName: string | null;
  season: number;
  date: string;
  updatedAt: string;
}

export class Storage {
  private db: DatabaseSync;
  private cache = new Map<string, World>();

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(join(dataDir, 'bkball.db'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS saves (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        manager TEXT NOT NULL,
        club TEXT,
        season INTEGER NOT NULL,
        date TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        data BLOB NOT NULL
      );
    `);
  }

  list(): SaveSummary[] {
    const rows = this.db.prepare('SELECT id, name, manager, club, season, date, updated_at FROM saves ORDER BY updated_at DESC').all() as Record<string, string | number>[];
    return rows.map(r => ({
      id: String(r.id), name: String(r.name), managerName: String(r.manager), clubName: r.club ? String(r.club) : null,
      season: Number(r.season), date: String(r.date), updatedAt: String(r.updated_at),
    }));
  }

  load(id: string): World | null {
    const cached = this.cache.get(id);
    if (cached) return cached;
    const row = this.db.prepare('SELECT data FROM saves WHERE id = ?').get(id) as { data: Uint8Array } | undefined;
    if (!row) return null;
    const w = migrate(JSON.parse(gunzipSync(row.data).toString('utf8')) as World);
    this.cache.set(id, w);
    return w;
  }

  save(w: World, name?: string): void {
    const club = w.userClubId ? w.clubs[w.userClubId]?.name ?? null : null;
    const data = gzipSync(Buffer.from(JSON.stringify(w), 'utf8'));
    const existing = this.db.prepare('SELECT name FROM saves WHERE id = ?').get(w.id) as { name: string } | undefined;
    const saveName = name ?? existing?.name ?? `${w.managerName} — ${w.season}`;
    this.db.prepare(`
      INSERT INTO saves (id, name, manager, club, season, date, updated_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, manager = excluded.manager, club = excluded.club,
        season = excluded.season, date = excluded.date, updated_at = excluded.updated_at, data = excluded.data
    `).run(w.id, saveName, w.managerName, club, w.season, w.date, new Date().toISOString(), data);
    this.cache.set(w.id, w);
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM saves WHERE id = ?').run(id);
    this.cache.delete(id);
  }
}
