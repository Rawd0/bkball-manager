// Servidor de retratos: índice de fotos reales descargadas, banco generado y descarga desde sources.csv.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { photoKey, portraitIndex, type PortraitBank } from '../game/portraits.js';

const EXT = new Set(['webp', 'jpg', 'jpeg', 'png']);
const MAX_BYTES = 5_000_000;   // algunas fotos de la Euroliga son PNG grandes

export interface PortraitDirs { real: string; generated: string; sources: string }

export function portraitDirs(dataDir: string, root: string): PortraitDirs {
  return {
    real: join(dataDir, 'portraits', 'real'),
    generated: join(root, 'assets', 'portraits', 'generated'),
    sources: [join(root, 'dist', 'data', 'photos', 'sources.csv'), join(root, 'src', 'data', 'photos', 'sources.csv')].find(existsSync) ?? '',
  };
}

/** Cuánto se acerca la foto según de dónde viene: las de la FEB y la liga griega son de medio cuerpo o más; las de la ACB y la liga alemana ya son de cara */
const ZOOM: Record<string, number> = { 'baloncestoenvivo.feb.es': 2, 'esake.gr': 2.2, 'legabasket.it': 1.6, 'euroleaguebasketball.net': 1.6 };

/** Relee lo que hay en disco */
export function loadPortraitIndex(d: PortraitDirs): void {
  portraitIndex.real.clear();
  portraitIndex.zoom.clear();
  for (const s of readSources(d.sources)) if (ZOOM[s.source]) portraitIndex.zoom.set(s.key, ZOOM[s.source]);
  if (existsSync(d.real)) {
    for (const f of readdirSync(d.real)) {
      const m = f.match(/^(.+)\.([a-z]+)$/);
      if (m && EXT.has(m[2])) portraitIndex.real.set(m[1], f);
    }
  }
  const manifest = join(d.generated, 'manifest.json');
  try {
    portraitIndex.bank = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) as PortraitBank : null;
  } catch { portraitIndex.bank = null; }
}

interface Source { key: string; url: string; source: string }
export function readSources(file: string): Source[] {
  if (!file || !existsSync(file)) return [];
  const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const head = lines.shift()?.split(';') ?? [];
  const ki = head.indexOf('key'), ui = head.indexOf('url'), si = head.indexOf('source');
  if (ki < 0 || ui < 0) return [];
  return lines.map(l => l.split(';')).filter(c => c[ki] && /^https:\/\//.test(c[ui] ?? ''))
    .map(c => ({ key: photoKey(c[ki]), url: c[ui].trim(), source: c[si]?.trim() ?? '' }));
}

let running: Promise<{ downloaded: number; failed: number; skipped: number }> | null = null;
export const fetchStatus = { running: false, last: null as null | { date: string; downloaded: number; failed: number; skipped: number; total: number } };

/** Descarga las fotos que falten (de 4 en 4). Las ya descargadas no se tocan */
export function fetchPortraits(d: PortraitDirs, log: (m: string) => void = () => {}) {
  if (running) return running;
  const sources = readSources(d.sources);
  mkdirSync(d.real, { recursive: true });
  const todo = sources.filter(s => !portraitIndex.real.has(s.key));
  fetchStatus.running = true;
  running = (async () => {
    let downloaded = 0, failed = 0;
    const queue = [...todo];
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        try {
          const res = await fetch(s.url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'BKBALL-MANAGER (uso privado)' } });
          const type = res.headers.get('content-type') ?? '';
          const ext = type.includes('webp') ? 'webp' : type.includes('png') ? 'png' : type.includes('jpeg') || type.includes('jpg') ? 'jpg' : null;
          if (!res.ok || !ext) throw new Error(`${res.status} ${type}`);
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > MAX_BYTES || buf.length < 500) throw new Error(`tamaño ${buf.length}`);
          writeFileSync(join(d.real, `${s.key}.${ext}`), buf);
          portraitIndex.real.set(s.key, `${s.key}.${ext}`);
          downloaded++;
        } catch (e) {
          failed++;
          log(`Retrato ${s.key}: ${(e as Error).message}`);
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const r = { downloaded, failed, skipped: sources.length - todo.length };
    fetchStatus.last = { date: new Date().toISOString(), total: sources.length, ...r };
    fetchStatus.running = false;
    running = null;
    return r;
  })();
  return running;
}
