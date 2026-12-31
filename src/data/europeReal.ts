// Plantillas reales de los clubes extranjeros (Euroliga, Eurocup y BCL 2026-27), uso privado.
// Fuentes en europe-2026-27/SOURCES.md. Los atributos se calculan igual que los de la Liga Endesa (attributes.ts):
// con sus estadísticas europeas de la temporada y, si han jugado en la Liga Endesa, también con las de esos años.
import { readFileSync } from 'node:fs';
import { overall } from '../engine/engine.js';
import { Rng } from '../engine/rng.js';
import type { Attributes, Position, Tendencies } from '../engine/types.js';
import { COUNTRIES } from '../game/countries.js';
import type { Nationality } from '../game/model.js';
import { FOREIGN_CLUBS } from './europe.js';
import { deriveFromStats, pastSeasons, type Totals } from './attributes.js';
import { legacyDerive } from './legacyAttributes.js';
import type { PastSeason } from './schema.js';
import { leagueClubList, leaguePlayers } from './ligasReal.js';
import { acbHistory, acbStrength, nameKey as key, nationality, potentialFor, realDatabase, type StatLine, totalsOf } from './realDatabase.js';

const DIR = new URL('./europe-2026-27/', import.meta.url);
/** Fecha de referencia para las edades y para descartar a los que ya dejaron el club */
const REF = '2026-12-18';

export interface RealAbroadPlayer {
  clubId: string;
  name: string;
  position: Position;
  heightCm: number;
  age: number;
  country: string;
  nationality: Nationality;
  dorsal?: number;
  attrs: Attributes;
  tend: Tendencies;
  /** Atributos que tenía antes de la versión 0.24 (para revisar partidas ya empezadas) */
  legacy: Attributes;
  /** Temporadas anteriores en la Liga Endesa */
  past: PastSeason[];
  potential: number;
  /** Minutos por partido en su competición europea o en su liga (para ordenar la rotación) */
  minutes: number;
  /** País donde se formó, si no es el suyo */
  formedIn?: string;
}

function csv(name: string): Record<string, string>[] {
  const lines = readFileSync(new URL(name, DIR), 'utf8').trim().split(/\r?\n/);
  const head = lines[0].split(';');
  return lines.slice(1).filter(l => l.trim()).map(l => {
    const cells = l.split(';');
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? '').trim()]));
  });
}

// Códigos de la API de la Euroleague (plantillas) → id del club
const CODE: Record<string, string> = {
  OLY: 'oly', PAN: 'pao', IST: 'efs', ULK: 'fen', BES: 'bjk', HTA: 'hta', TEL: 'mta', MTA: 'mta', MIL: 'mil', VIR: 'vir',
  ASV: 'asv', PRS: 'par', PAR: 'ptz', RED: 'czv', MUN: 'bay', ZAL: 'zal', DUB: 'dub',
  LEM: 'lms', JER: 'hmj', LJU: 'olj', TRT: 'tor', ARI: 'ari', RTK: 'ros', RIG: 'rig', TTK: 'ttk', CLU: 'clu', VNC: 'ven',
  MRO: 'mrm', SIA: 'sia', LDN: 'lon', FRA: 'fra', BOU: 'jlb', BUR: 'tof', BUD: 'bud', TRN: 'tre', NAP: 'nap', KLA: 'nep',
  NIN: 'che', WRO: 'wro', BAH: 'bah', ULM: 'ulm', BCR: 'rom', LKB: 'pan', PAO: 'pao2', BLK: 'bot', BOS: 'bos',
};

// Países (inglés de la API) → nombre en español, como en la base de datos de la liga
const COUNTRY: Record<string, string> = {
  'United States of America': 'Estados Unidos', France: 'Francia', Italy: 'Italia', Germany: 'Alemania', Lithuania: 'Lituania',
  Turkiye: 'Turquía', Turkey: 'Turquía', Serbia: 'Serbia', Greece: 'Grecia', Canada: 'Canadá', Israel: 'Israel', Latvia: 'Letonia',
  Slovenia: 'Eslovenia', Poland: 'Polonia', Bulgaria: 'Bulgaria', 'Bosnia and Herzegovina': 'Bosnia y Herzegovina', Romania: 'Rumanía',
  'United Kingdom': 'Reino Unido', Senegal: 'Senegal', Montenegro: 'Montenegro', Nigeria: 'Nigeria', Cameroon: 'Camerún', Spain: 'España',
  Croatia: 'Croacia', Australia: 'Australia', Ukraine: 'Ucrania', Switzerland: 'Suiza', Estonia: 'Estonia', Denmark: 'Dinamarca',
  Austria: 'Austria', Netherlands: 'Países Bajos', Mali: 'Mali', Ireland: 'Irlanda', Gabon: 'Gabón', 'Czech Republic': 'Chequia',
  Brazil: 'Brasil', Sweden: 'Suecia', 'South Sudan': 'Sudán del Sur', 'South Africa': 'Sudáfrica', Slovakia: 'Eslovaquia', Panama: 'Panamá',
  'North Macedonia': 'Macedonia del Norte', Mexico: 'México', Jamaica: 'Jamaica', Iceland: 'Islandia', Guinea: 'Guinea', Georgia: 'Georgia',
  Gambia: 'Gambia', 'Dominican Republic': 'República Dominicana', 'Democratic Republic of the Congo': 'RD del Congo', Cuba: 'Cuba',
  Congo: 'Congo', Chile: 'Chile', Belgium: 'Bélgica', Bahamas: 'Bahamas', Armenia: 'Armenia', 'Antigua and Barbuda': 'Antigua y Barbuda',
  Angola: 'Angola', Finland: 'Finlandia', Hungary: 'Hungría', Portugal: 'Portugal', Azerbaijan: 'Azerbaiyán', Argentina: 'Argentina',
};

/** "MCCOY, JAVANTE" → "Javante McCoy" */
export function displayName(raw: string): string {
  const [last, first] = raw.includes(',') ? raw.split(',').map(s => s.trim()) : ['', raw.trim()];
  const word = (t: string) => {
    if (/^(II|III|IV|V)$/i.test(t)) return t.toUpperCase();
    if (/^jr\.?$/i.test(t)) return 'Jr.';
    if (t.length <= 2 && !/[aeiouy]/i.test(t)) return t.toUpperCase();   // TJ, JD, DJ
    return t.toLowerCase()
      .replace(/(^|[-.])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
      .replace(/^([od])'([a-z])/, (_, a: string, b: string) => a.toUpperCase() + "'" + b.toUpperCase())
      .replace(/(^|-)Mc([a-z])/g, (_, a: string, b: string) => a + 'Mc' + b.toUpperCase());
  };
  const fix = (s: string) => s.replace(/\s+-\s+/g, '-').split(/\s+/).filter(Boolean).map(word).join(' ');
  const out = `${fix(first)} ${fix(last)}`.trim().replace(/\bMc ([A-Z])/g, 'Mc$1');
  return out;
}

const ageAt = (birth: string) => {
  if (/^\d{4}$/.test(birth)) return 2026 - Number(birth);
  const [y, m, d] = birth.split('-').map(Number);
  const [ry, rm, rd] = REF.split('-').map(Number);
  return ry - y - (rm < m || (rm === m && rd < d) ? 1 : 0);
};

const HEIGHT_MEAN: Record<Position, number> = { 1: 188, 2: 194, 3: 200, 4: 205, 5: 210 };

function positionOf(raw: string, h: number): Position {
  switch (raw) {
    case 'Guard': case 'G': return h <= 191 ? 1 : 2;
    case 'Forward': return h <= 202 ? 3 : 4;
    case 'F': return h <= 203 ? 3 : 4;
    case 'Center': case 'C': return 5;
    case 'PG': return 1;
    case 'SG': return 2;
    case 'SF': return 3;
    case 'PF': return 4;
    default: return 3;
  }
}

// ---------- Nacionalidad aproximada (la fuente de la BCL no la da) ----------
// Se supone que es del país del club salvo que el nombre de pila sea típicamente estadounidense:
// los fichajes de fuera en la BCL son, sobre todo, estadounidenses. Es una aproximación (ver SOURCES.md).
const US_FIRST = new Set(('alijah andre andy armaan b.j. brady brandon brendan cameron cassius chase charles childe claudell corey ' +
  "d'mitrik d.j. daeshon darrion deandre derek derrick devin devon devonte donta drew dyshawn elijah evan gerald gerry grayson greg " +
  "hason hassani hunter isaac isaiah j'wan jt jacari jack jalen jalon james jarred jarrod javian javon jayden jaylen jeff jehloni " +
  'jequan jerome joe johnathan john-michael jordan joshua justice justin juwan k.j. kamaka kenny keyshawn khalif kihei landers ' +
  'lester lloyd lynn malcolm marcus matt miguell mitchell mychael mylik nate nelly nijel noel pauly quincy rickey ricky rob royce ' +
  'ryan skylar speedy stanley tajuan tanner tevian t.j. tony travis tre trey troy ty tymu tytan will william xavier xeyrius zach zack ' +
  'zed chimezie michael kevin john brian chris tyler kyle').split(' '));

function guessCountry(name: string, clubCountry: string): string {
  const first = name.toLowerCase().split(/\s+/)[0] ?? '';
  return US_FIRST.has(first) ? 'Estados Unidos' : clubCountry;
}

function stats(file: string): Map<string, StatLine> {
  const m = new Map<string, StatLine>();
  for (const r of csv(file)) {
    const n = (k: string) => Number(r[k]) || 0;
    m.set(key(r.name), { gp: n('gp'), min: n('min'), pts: n('pts'), t3m: n('t3m'), t3a: n('t3a'), t2m: n('t2m'), t2a: n('t2a'),
      ftm: n('ftm'), fta: n('fta'), dreb: n('dreb'), oreb: n('oreb'), ast: n('ast'), stl: n('stl'), tov: n('tov'), blk: n('blk'), val: n('pir') });
  }
  return m;
}

/**
 * Sin estadísticas no se sabe qué papel tiene un jugador: se le supone uno (siempre el mismo) alrededor del nivel de su club.
 * En las ligas de la BCL los extranjeros en edad buena suelen ser los que mandan; los muy jóvenes casi no juegan.
 */
function status(name: string, age: number, country: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  const u = ((h >>> 0) % 1009) / 1009;
  const prime = age >= 24 && age <= 32 ? 2 : age >= 35 ? -2.5 : age <= 20 ? -11 : age <= 22 ? -5 : 0;
  return -1.5 + (u - 0.5) * 13 + prime + (country === 'Estados Unidos' ? 2.5 : 0);
}

/** Máximo de jugadores reales por club (el resto de una plantilla larga son juveniles que casi no juegan) */
export const REAL_ROSTER_MAX = 15;

let cached: Map<string, RealAbroadPlayer[]> | null = null;
let everyone: RealAbroadPlayer[] = [];

/** Plantillas reales por id de club extranjero (x-...) */
export function realAbroadRosters(): Map<string, RealAbroadPlayer[]> {
  if (cached) return cached;
  const rng = new Rng(27262026), legacyRng = new Rng(27262026);
  const acb = acbHistory();
  const clubs = new Map(FOREIGN_CLUBS.map(c => [c.id, c]));
  const st = new Map([...stats('euroleague-stats.csv'), ...stats('eurocup-stats.csv')]);
  // Los que ya están en la Liga Endesa no se repiten en Europa
  const seen = new Set<string>(realDatabase().players.map(p => key(p.name)));
  const out = new Map<string, RealAbroadPlayer[]>();

  interface Row { clubId: string; name: string; pos: string; country?: string; height: number; birth: string; dorsal?: number }
  const rows: Row[] = [];
  // Prioridad ante duplicados: Euroliga > Eurocup > BCL (el primero que aparece se queda)
  for (const file of ['euroleague.csv', 'eurocup.csv']) {
    for (const r of csv(file)) {
      if (r.end && r.end < REF) continue;
      const id = CODE[r.code];
      if (!id) continue;
      rows.push({ clubId: `x-${id}`, name: r.name, pos: r.position, country: r.country, height: Number(r.height) || 0, birth: r.birth,
        dorsal: Number(r.dorsal) || undefined });
    }
  }
  for (const r of csv('bcl.csv')) rows.push({ clubId: `x-${r.club}`, name: r.name, pos: r.position, height: Number(r.height) || 0, birth: r.birth });

  for (const r of rows) {
    const def = clubs.get(r.clubId);
    if (!def) continue;
    const name = r.name.includes(',') ? displayName(r.name) : r.name;
    const k = key(name);
    if (seen.has(k)) continue;
    const age = ageAt(r.birth);
    if (!Number.isFinite(age) || age < 17 || age > 44) continue;
    seen.add(k);
    let pos = positionOf(r.pos, r.height || 200);
    const heightCm = r.height >= 160 ? r.height : HEIGHT_MEAN[pos];
    if (!r.height) pos = positionOf(r.pos, heightCm);
    const country = r.country ? (COUNTRY[r.country] ?? r.country) : guessCountry(name, def.country);
    const line = st.get(key(r.name)) ?? st.get(k);
    // El generador antiguo solo se usa para reconstruir los atributos de entonces (a los mayores de 42 los descartaba)
    const legacy = age <= 42 ? legacyDerive(legacyRng, pos, heightCm, age, def.level, line) : undefined;
    if (legacy) legacyRng.range(0, 1);
    const seasons: Totals[] = [...(line ? [totalsOf(line)] : []), ...(acb.byName.get(k) ?? [])];
    const { attrs, tend } = deriveFromStats(name, pos, heightCm, age, def.level, seasons, seasons.length ? undefined : status(k, age, country));
    const potential = potentialFor(rng, overall({ id: k, name, position: pos, heightCm, age, attrs }), age);
    const list = out.get(r.clubId) ?? [];
    list.push({ clubId: r.clubId, name, position: pos, heightCm, age, country, nationality: nationality(country), dorsal: r.dorsal,
      attrs, tend, legacy: legacy ?? attrs, potential, minutes: line?.min ?? 0, past: pastSeasons(acb.byName.get(k) ?? [], 2026) });
    out.set(r.clubId, list);
  }
  everyone = [...out.values()].flat();
  // Plantillas largas (juveniles de relleno): se queda la rotación y los mejores del resto
  for (const [id, list] of out) {
    list.sort((a, b) => b.minutes - a.minutes || overall({ ...b, id: '' }) - overall({ ...a, id: '' }));
    out.set(id, list.slice(0, REAL_ROSTER_MAX));
  }
  leagueRosters(out, clubs, acb);
  for (const p of [...(everyone ?? []), ...[...out.values()].flat()]) if (formedInSpain(key(p.name))) p.formedIn = 'España';
  cached = out;
  return out;
}

/** No españoles con licencia de formación de la ACB que juegan fuera (acb.com y Gigantes del Basket) */
const FORMED_IN_SPAIN = new Set(['Mario Nakic', 'Oumar Ballo'].map(key));
export const formedInSpain = (key: string): boolean => FORMED_IN_SPAIN.has(key);

/** Un jugador que apenas ha pisado la pista en su liga: fondo de banquillo o juvenil */
const benchStatus = (name: string, age: number) => (age <= 20 ? -12 : age <= 22 ? -9 : -7) + (status(name, 28, '') + 1.5 - 2) * 0.3;

/**
 * Los clubes de las cinco grandes ligas que no juegan la Euroliga ni la Eurocup (también los de la BCL, de los que antes no había
 * estadísticas ni nacionalidad): plantillas y números de su liga. Los que ya están en otro club no se repiten.
 */
function leagueRosters(out: Map<string, RealAbroadPlayer[]>, clubs: Map<string, { country: string }>, acb: ReturnType<typeof acbHistory>): void {
  const rows = leaguePlayers(), own = new Set(rows.map(r => r.clubId)), rng = new Rng(26272027);
  const defs = new Map(leagueClubList().map(c => [c.id, c]));
  for (const id of own) out.set(id, []);
  const taken = new Set([...realDatabase().players.map(p => key(p.name)), ...[...out.values()].flat().map(p => key(p.name))]);
  for (const r of rows) {
    const k = key(r.name), def = defs.get(r.clubId);
    if (!def || taken.has(k)) continue;
    taken.add(k);
    const past = acb.byName.get(k) ?? [], seasons: Totals[] = [...(r.stats ? [r.stats] : []), ...past];
    const { attrs, tend } = deriveFromStats(r.name, r.position, r.heightCm, r.age, def.strength, seasons, benchStatus(k, r.age));
    const home = COUNTRIES[def.league as keyof typeof COUNTRIES]?.name ?? clubs.get(r.clubId)?.country;
    out.get(r.clubId)!.push({
      clubId: r.clubId, name: r.name, position: r.position, heightCm: r.heightCm, age: r.age, country: r.country, nationality: nationality(r.country), attrs, tend, legacy: attrs,
      potential: potentialFor(rng, overall({ id: k, name: r.name, position: r.position, heightCm: r.heightCm, age: r.age, attrs }), r.age),
      minutes: r.stats && r.stats.gp ? r.stats.min / r.stats.gp : 0, past: pastSeasons(past, 2026), ...(r.formed && r.country !== home ? { formedIn: home } : {}),
    });
  }
  for (const id of own) out.set(id, out.get(id)!.sort((a, b) => b.minutes - a.minutes || overall({ ...b, id: '' }) - overall({ ...a, id: '' })).slice(0, REAL_ROSTER_MAX));
}

/** Los clubes de la Liga Endesa, para las partidas que se juegan en otro país */
export function acbAsForeign(): Map<string, RealAbroadPlayer[]> {
  const out = new Map<string, RealAbroadPlayer[]>(), top = acbStrength();
  for (const p of realDatabase().players) {
    if (!p.clubId || p.youth || !top.has(p.clubId)) continue;
    const list = out.get(p.clubId) ?? [];
    list.push({ clubId: p.clubId, name: p.name, position: p.position, heightCm: p.heightCm, age: p.age, country: p.country === 'EE.UU.' ? 'Estados Unidos' : p.country ?? 'España', nationality: p.nationality, dorsal: p.dorsal,
      ...(p.formedIn ? { formedIn: p.formedIn } : {}), attrs: p.attrs, tend: p.tend!, legacy: p.attrs, past: p.past ?? [], potential: p.potential, minutes: 0 });
    out.set(p.clubId, list);
  }
  return out;
}

/** Todos los jugadores reales de clubes extranjeros, también los que no caben en la plantilla de su club */
export function realAbroadPlayers(): RealAbroadPlayer[] {
  realAbroadRosters();
  return everyone;
}

let names: Set<string> | null = null;
/** Nombres (sin acentos, `nameKey`) de todos los jugadores reales: los inventados no los llevan, tampoco si el real aún no ha llegado a la partida */
export const realNames = (): Set<string> =>
  (names ??= new Set([...realDatabase().players, ...realAbroadPlayers(), ...[...realAbroadRosters().values()].flat()].map(p => key(p.name))));
