// Plantillas reales de los clubes extranjeros (Euroliga, Eurocup y BCL 2026-27), uso privado.
// Fuentes en europe-2026-27/SOURCES.md. Los atributos se calculan igual que los de la Liga Endesa
// (deriveAttributes): posición, altura, edad, nivel del club y, si las hay, estadísticas de la temporada.
import { readFileSync } from 'node:fs';
import { overall } from '../engine/engine.js';
import { Rng } from '../engine/rng.js';
import type { Attributes, Position } from '../engine/types.js';
import type { Nationality } from '../game/model.js';
import { FOREIGN_CLUBS } from './europe.js';
import { type StatLine, deriveAttributes, nationality, potentialFor, realDatabase } from './realDatabase.js';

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
  potential: number;
  /** Minutos por partido en su competición europea (para ordenar la rotación) */
  minutes: number;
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

const key = (name: string) => name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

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

/** Máximo de jugadores reales por club (el resto de una plantilla larga son juveniles que casi no juegan) */
export const REAL_ROSTER_MAX = 15;

let cached: Map<string, RealAbroadPlayer[]> | null = null;

/** Plantillas reales por id de club extranjero (x-...) */
export function realAbroadRosters(): Map<string, RealAbroadPlayer[]> {
  if (cached) return cached;
  const rng = new Rng(27262026);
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
    if (!Number.isFinite(age) || age < 17 || age > 42) continue;
    seen.add(k);
    let pos = positionOf(r.pos, r.height || 200);
    const heightCm = r.height >= 160 ? r.height : HEIGHT_MEAN[pos];
    if (!r.height) pos = positionOf(r.pos, heightCm);
    const country = r.country ? (COUNTRY[r.country] ?? r.country) : guessCountry(name, def.country);
    const line = st.get(key(r.name)) ?? st.get(k);
    const attrs = deriveAttributes(rng, pos, heightCm, age, def.level, line);
    const potential = potentialFor(rng, overall({ id: k, name, position: pos, heightCm, age, attrs }), age);
    const list = out.get(r.clubId) ?? [];
    list.push({ clubId: r.clubId, name, position: pos, heightCm, age, country, nationality: nationality(country), dorsal: r.dorsal,
      attrs, potential, minutes: line?.min ?? 0 });
    out.set(r.clubId, list);
  }
  // Plantillas largas (juveniles de relleno): se queda la rotación y los mejores del resto
  for (const [id, list] of out) {
    list.sort((a, b) => b.minutes - a.minutes || overall({ ...b, id: '' }) - overall({ ...a, id: '' }));
    out.set(id, list.slice(0, REAL_ROSTER_MAX));
  }
  cached = out;
  return out;
}
