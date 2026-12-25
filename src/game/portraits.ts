// Retratos de los jugadores.
//  - Fotos reales: solo en el volumen de datos del servidor (DATA_DIR/portraits/real/<clave>.<ext>), nunca en el repositorio.
//    Se descargan de las URLs de src/data/photos/sources.csv. Solo se usan con la base de datos real.
//  - Banco generado (imágenes de personas que no existen): assets/portraits/generated/, con un manifest.json.
//    Cada jugador sin foto real recibe uno al azar (estable: se guarda en p.portrait). Los canteranos, del banco de su club.
import type { PlayerRecord, World } from './model.js';
import { hash01 } from './personality.js';

export interface PortraitItem { file: string; club: string | null; age: 'joven' | 'adulto' | 'veterano'; build?: 'exterior' | 'alero' | 'interior' }
export interface PortraitBank { version: number; items: PortraitItem[] }

/** Clave de la foto real de un jugador: su nombre en minúsculas, sin tildes y con guiones */
export const photoKey = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Lo que hay disponible ahora mismo (lo rellena el servidor al arrancar y tras cada descarga) */
export const portraitIndex = { real: new Map<string, string>(), bank: null as PortraitBank | null };

const ageGroup = (age: number): PortraitItem['age'] => (age <= 22 ? 'joven' : age <= 31 ? 'adulto' : 'veterano');
const buildOf = (pos: number): NonNullable<PortraitItem['build']> => (pos <= 2 ? 'exterior' : pos === 3 ? 'alero' : 'interior');

/**
 * Elige un retrato del banco para un jugador: del banco de su club si es canterano, si no del genérico; por edad y físico. Primero, los que
 * no lleva ningún compañero (`used`): en un filial hay más de doce jóvenes.
 */
function pickFromBank(p: PlayerRecord, used: Set<string>): string | null {
  const items = portraitIndex.bank?.items ?? [];
  const club = p.youth && p.teamId ? items.filter(i => i.club === p.teamId) : [], generic = items.filter(i => !i.club);
  const age = (l: PortraitItem[]) => l.filter(i => i.age === ageGroup(p.age)), build = (l: PortraitItem[]) => l.filter(i => !i.build || i.build === buildOf(p.position));
  const steps = [club, generic].flatMap(l => [build(age(l)), age(l), l]);
  const pool = steps.map(l => l.filter(i => !used.has(i.file))).find(l => l.length) ?? steps.find(l => l.length);
  return pool ? pool[Math.floor(hash01(`${p.id}|retrato`) * pool.length)].file : null;
}

/** URL del retrato de un jugador (o null: la interfaz pinta la silueta) */
export function portraitUrl(w: World, p: PlayerRecord): string | null {
  if (w.database?.real) {
    const real = portraitIndex.real.get(photoKey(p.name));
    if (real) return `/portraits/real/${real}`;
  }
  return p.portrait ? `/portraits/generated/${p.portrait}` : null;
}

/** Da un retrato del banco a quien aún no tiene (una vez: luego es suyo aunque cambie de club) */
export function assignPortraits(w: World): void {
  if (!portraitIndex.bank?.items.length) return;
  const byClub = new Map<string, Set<string>>();
  const usedIn = (p: PlayerRecord) => { const id = p.teamId ?? p.abroad?.clubId ?? ''; if (!byClub.has(id)) byClub.set(id, new Set()); return byClub.get(id)!; };
  for (const p of Object.values(w.players)) if (p.portrait && (p.teamId || p.abroad)) usedIn(p).add(p.portrait);
  for (const p of Object.values(w.players)) {
    if (p.portrait) continue;
    if (w.database?.real && portraitIndex.real.has(photoKey(p.name))) continue;
    const free = !p.teamId && !p.abroad, f = pickFromBank(p, free ? new Set() : usedIn(p));
    if (f) { p.portrait = f; if (!free) usedIn(p).add(f); }
  }
}
