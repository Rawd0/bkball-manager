// Retratos de los jugadores.
//  - Fotos reales: solo en el volumen de datos del servidor (DATA_DIR/portraits/real/<clave>.<ext>), nunca en el repositorio.
//    Se descargan de las URLs de src/data/photos/sources.csv. Solo se usan con la base de datos real.
//  - Banco generado (imágenes de personas que no existen): assets/portraits/generated/, con un manifest.json.
//    Cada jugador sin foto real recibe uno según su país (looks.ts), su edad y su físico, y se guarda en p.portrait. Los canteranos, del
//    banco de su club. Con los años, cuando la cara ya no pega con la edad, pasa a otra del mismo aspecto.
import type { PlayerRecord, World } from './model.js';
import { type Hair, type Look, LOOKS, mixOf, type Skin } from './looks.js';
import { fillCountries } from './origin.js';
import { hash01 } from './personality.js';

export interface PortraitItem { file: string; club: string | null; age: 'joven' | 'adulto' | 'veterano'; build?: 'exterior' | 'alero' | 'interior';
  /** Años que aparenta, tono de piel y pelo (sin ellos, vale para cualquiera) */
  years?: [number, number]; skin?: Skin; hair?: Hair }
export interface PortraitBank { version: number; items: PortraitItem[] }

/** Clave de la foto real de un jugador: su nombre en minúsculas, sin tildes y con guiones */
export const photoKey = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Lo que hay disponible ahora mismo (lo rellena el servidor al arrancar y tras cada descarga) */
export const portraitIndex = { real: new Map<string, string>(), bank: null as PortraitBank | null,
  /** Cuánto hay que acercar la foto real para que se vea la cara (las hay de cuerpo entero) */
  zoom: new Map<string, number>() };

const buildOf = (pos: number): NonNullable<PortraitItem['build']> => (pos <= 2 ? 'exterior' : pos === 3 ? 'alero' : 'interior');

const lookOf = (i: PortraitItem): Look | null => (i.skin && i.hair ? `${i.skin}-${i.hair}` : null);
/** Cuántos años se aleja la edad de los que aparenta la cara */
function yearsOff(i: PortraitItem, age: number): number {
  const [from, to] = i.years ?? { joven: [15, 22], adulto: [23, 31], veterano: [32, 45] }[i.age];
  return age < from ? from - age : age > to ? age - to : 0;
}
/** El aspecto que le toca por su país: siempre el mismo para el mismo jugador */
function drawLook(p: PlayerRecord, among: Set<Look>): Look | null {
  const mix = mixOf(p.country, p.nationality), l = LOOKS.filter(x => among.has(x) && mix[x] > 0), sum = l.reduce((s, x) => s + mix[x], 0);
  let r = hash01(`${p.id}|aspecto`) * sum;
  for (const x of l) if ((r -= mix[x]) <= 0) return x;
  return l.at(-1) ?? null;
}

/**
 * Elige un retrato del banco: del de su club si es canterano, si no del genérico. Manda el aspecto; después, que no lo lleve un compañero
 * (`used`), que la edad pegue y el físico. Entre los que quedan, el que menos se ha repartido (`times`), para que no se repitan siempre las mismas caras.
 */
function pickFromBank(p: PlayerRecord, used: Set<string>, times: Map<string, number>, same?: Look | null): string | null {
  const items = portraitIndex.bank?.items ?? [], generic = items.filter(i => !i.club), club = p.youth && p.teamId ? items.filter(i => i.club === p.teamId) : [];
  const best = (list: PortraitItem[], strict: boolean): PortraitItem | null => {
    const ok = strict ? list.filter(i => !used.has(i.file) && yearsOff(i, p.age) <= 2) : list;
    if (!ok.length) return null;
    const looks = new Set(ok.map(lookOf).filter((x): x is Look => !!x)), look = same && looks.has(same) ? same : drawLook(p, looks);
    const cost = (i: PortraitItem) => (used.has(i.file) ? 1000 : 0) + yearsOff(i, p.age) * 12 + (times.get(i.file) ?? 0) * 6 + (i.build && i.build !== buildOf(p.position) ? 9 : 0) + hash01(`${p.id}|${i.file}`) * 5;
    return ok.filter(i => !look || !lookOf(i) || lookOf(i) === look).map(i => ({ i, c: cost(i) })).sort((a, b) => a.c - b.c)[0]?.i ?? null;
  };
  // En el banco del club hay pocos: el aspecto se sortea entre los que quedan libres
  return (best(club, true) ?? best(generic, true) ?? best(generic, false) ?? best(items, false))?.file ?? null;
}

/** Si tiene foto real (con esa se queda: solo se cambian los retratos generados) */
const hasPhoto = (w: World, p: PlayerRecord): boolean => !!w.database?.real && portraitIndex.real.has(photoKey(p.name));
export const canChangePortrait = (w: World, p: PlayerRecord): boolean => !!portraitIndex.bank?.items.length && !hasPhoto(w, p);

/** URL del retrato de un jugador (o null: la interfaz pinta la silueta) */
export function portraitUrl(w: World, p: PlayerRecord): string | null {
  if (w.database?.real) {
    const key = photoKey(p.name), real = portraitIndex.real.get(key), zoom = portraitIndex.zoom.get(key);
    if (real) return `/portraits/real/${real}${zoom ? `#z=${zoom}` : ''}`;
  }
  return p.portrait ? `/portraits/generated/${p.portrait}` : null;
}

/** Cambia cuando cambia la forma de repartir. Las partidas anteriores a la 2 lo reparten todo otra vez, una sola vez */
const RULE = 3;
/** Regla 3: con el banco completo, a partir de aquí una cara se considera repetida */
const REPEATED = 4;
/** Con el banco completo cambian de cara, una sola vez, los canteranos cuyo club ya tiene las suyas y quien lleva una muy repetida (nunca los tuyos ni las elegidas a mano) */
function spreadFaces(w: World, items: PortraitItem[]): void {
  const clubs = new Set(items.map(i => i.club)), times = new Map<string, number>();
  const all = Object.values(w.players).filter(p => p.portrait && !hasPhoto(w, p)), keep = (p: PlayerRecord) => !!p.portraitPicked || (!!p.teamId && p.teamId === w.userClubId && !p.youth);
  for (const p of all.filter(keep)) times.set(p.portrait!, (times.get(p.portrait!) ?? 0) + 1);
  for (const p of all.filter(x => !keep(x))) {
    const n = (times.get(p.portrait!) ?? 0) + 1;
    if (n > REPEATED || (p.youth && p.teamId && clubs.has(p.teamId) && !p.portrait!.startsWith(`clubs/${p.teamId}/`))) delete p.portrait;
    else times.set(p.portrait!, n);
  }
}
/** Años que se deja envejecer a un jugador con la misma cara */
const AGING = 4;

/** Da un retrato del banco a quien no tiene, y otro del mismo aspecto a quien ya no pega con el suyo por la edad */
export function assignPortraits(w: World): void {
  fillCountries(w);
  const items = portraitIndex.bank?.items;
  if (!items?.length) return;
  if (w.portraitRule !== RULE) {
    if ((w.portraitRule ?? 1) < 2) { for (const p of Object.values(w.players)) if (!p.portraitPicked) delete p.portrait; } else spreadFaces(w, items);
    w.portraitRule = RULE;
  }
  const byFile = new Map(items.map(i => [i.file, i])), byClub = new Map<string, Set<string>>(), times = new Map<string, number>();
  const usedIn = (p: PlayerRecord) => { const id = p.teamId ?? p.abroad?.clubId ?? ''; if (!byClub.has(id)) byClub.set(id, new Set()); return byClub.get(id)!; };
  const todo: { p: PlayerRecord; same: Look | null }[] = [];
  for (const p of Object.values(w.players)) {
    if (hasPhoto(w, p)) continue;
    const i = p.portrait ? byFile.get(p.portrait) : undefined;
    if (!i) delete p.portraitPicked;
    if (!i || (!p.portraitPicked && yearsOff(i, p.age) > AGING)) { todo.push({ p, same: i ? lookOf(i) : null }); continue; }
    times.set(i.file, (times.get(i.file) ?? 0) + 1);
    if (p.teamId || p.abroad) usedIn(p).add(i.file);
  }
  for (const { p, same } of todo) {
    const free = !p.teamId && !p.abroad, f = pickFromBank(p, free ? new Set() : usedIn(p), times, same);
    // Si no hay otra que pegue más, se queda con la que tenía: no cambia de cara cada día
    const old = p.portrait ? byFile.get(p.portrait) : undefined;
    if (!f || (old && yearsOff(byFile.get(f)!, p.age) >= yearsOff(old, p.age))) continue;
    p.portrait = f;
    times.set(f, (times.get(f) ?? 0) + 1);
    if (!free) usedIn(p).add(f);
  }
}

/** Los retratos generados que puede llevar: los genéricos y, si es de un club de aquí, los de ese club. Primero los que más le pegan */
export function portraitOptions(w: World, p: PlayerRecord) {
  const mates = new Map<string, string>();
  const club = p.teamId ?? p.abroad?.clubId;
  if (club) for (const x of Object.values(w.players)) if (x.id !== p.id && x.portrait && (x.teamId ?? x.abroad?.clubId) === club && !hasPhoto(w, x)) mates.set(x.portrait, x.name);
  const mix = mixOf(p.country, p.nationality), build = buildOf(p.position), likely = (i: PortraitItem) => { const l = lookOf(i); return l ? mix[l] : 0; };
  return (portraitIndex.bank?.items ?? []).filter(i => !i.club || i.club === p.teamId || i.file === p.portrait)
    .map(i => ({ file: i.file, url: `/portraits/generated/${i.file}`, look: lookOf(i), years: i.years ?? null, fits: yearsOff(i, p.age) <= 2, mate: mates.get(i.file) ?? null,
      score: yearsOff(i, p.age) * 20 - likely(i) - (i.build === build ? 6 : 0) }))
    .sort((a, b) => a.score - b.score || a.file.localeCompare(b.file)).map(({ score: _, ...i }) => i);
}

/** Le pone un retrato generado o, sin archivo, lo devuelve al reparto automático */
export function setPortrait(w: World, p: PlayerRecord, file: string | null): string {
  if (!canChangePortrait(w, p)) throw new Error('Este jugador tiene foto real: solo se cambian los retratos generados.');
  if (file === null) {
    delete p.portraitPicked; delete p.portrait;
    assignPortraits(w);
    return `${p.name} vuelve al retrato automático.`;
  }
  if (!portraitOptions(w, p).some(i => i.file === file)) throw new Error('Ese retrato no está disponible.');
  p.portrait = file; p.portraitPicked = true;
  return `Retrato de ${p.name} cambiado.`;
}
