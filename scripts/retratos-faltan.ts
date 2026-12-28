// Qué imágenes faltan: reparte el banco en una partida nueva y escribe docs/retratos/faltan.md (retratos por aspecto y edad, bancos de club
// y fotos por competición) y docs/retratos/sin-foto.csv. Uso: npx tsx scripts/retratos-faltan.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { realDatabase } from '../src/data/realDatabase.js';
import { chooseClub } from '../src/game/game.js';
import { type Look, LOOKS } from '../src/game/looks.js';
import { photoKey, portraitIndex, type PortraitBank } from '../src/game/portraits.js';
import { createWorld } from '../src/game/world.js';
import { readSources } from '../src/server/portraits.js';

/** Con más jugadores que estos por cara, se nota que se repiten */
const PER_FACE = 7, PER_CLUB = 16;
const bank = JSON.parse(readFileSync('assets/portraits/generated/manifest.json', 'utf8')) as PortraitBank;
const photos = new Set(readSources('src/data/photos/sources.csv').map(s => s.key));
portraitIndex.bank = bank;
for (const k of photos) portraitIndex.real.set(k, 'foto');
const w = createWorld(1, 'Retratos', 'retratos', realDatabase()), byFile = new Map(bank.items.map(i => [i.file, i]));
// Al elegir club llegan también los jugadores de fuera
chooseClub(w, 'uni');

const AGES = [['joven', '18 a 22'], ['adulto', '23 a 31'], ['veterano', '32 a 38']] as const;
const LOOK_TEXT: Record<Look, string> = {
  'clara-rubio': 'Piel clara, pelo rubio', 'clara-pelirrojo': 'Piel clara, pelirrojo', 'clara-castaño': 'Piel clara, pelo castaño', 'clara-negro': 'Piel clara u oliva, pelo negro (Mediterráneo, Balcanes, Turquía, Cáucaso)',
  'media-negro': 'Piel morena, pelo negro liso u ondulado (Latinoamérica, Magreb, Oriente Próximo, Asia)', 'media-afro': 'Piel morena, pelo rizado o afro (origen mixto, Caribe)', 'oscura-afro': 'Piel oscura, pelo afro',
};
const wear = new Map<string, number>();
for (const p of Object.values(w.players)) {
  const i = p.portrait && !photos.has(photoKey(p.name)) ? byFile.get(p.portrait) : undefined;
  if (!i || i.club) continue;
  const k = `${i.skin}-${i.hair}|${p.age <= 22 ? 'joven' : p.age <= 31 ? 'adulto' : 'veterano'}`;
  wear.set(k, (wear.get(k) ?? 0) + 1);
}
let total = 0;
const rows = LOOKS.flatMap(l => AGES.map(([a, years]) => {
  const n = wear.get(`${l}|${a}`) ?? 0, have = bank.items.filter(i => !i.club && `${i.skin}-${i.hair}` === l && i.age === a).length, need = Math.max(0, Math.ceil(n / PER_FACE) - have);
  total += need;
  return need ? `| ${LOOK_TEXT[l]} | \`${l.replace('-', '`, `')}\` | ${a} (${years}) | ${n} | ${have} | **${need}** |` : '';
}).filter(Boolean));

const csv = (f: string) => { const [h, ...l] = readFileSync(f, 'utf8').trim().split('\n').map(x => x.split(';')); return l.map(c => Object.fromEntries(h.map((k, i) => [k, c[i]]))); };
const teams = csv('docs/retratos/equipos.csv').filter(t => t.competicion === 'Liga Endesa').map(t => ({ ...t, n: PER_CLUB - bank.items.filter(i => i.club === t.club_id).length })).filter(t => t.n > 0) as { club_id: string; nombre: string; color: string; n: number }[];
const players = csv('docs/retratos/jugadores.csv'), without = players.filter(p => !photos.has(p.key));
writeFileSync('docs/retratos/sin-foto.csv', ['key;name;club;competicion;edad;pais', ...without.map(p => [p.key, p.name, p.club, p.competicion, p.edad, p.pais].join(';'))].join('\n') + '\n');
const comps = [...new Set(players.map(p => p.competicion))].map(c => ({ c, all: players.filter(p => p.competicion === c).length, no: without.filter(p => p.competicion === c).length }));

writeFileSync('docs/retratos/faltan.md', `# Imágenes que faltan

Este archivo se genera solo con \`npx tsx scripts/retratos-faltan.ts\`: vuelve a lanzarlo al añadir imágenes. El encargo completo está en
[RETRATOS.md](../RETRATOS.md).

## Banco genérico: ${total}

Para que ninguna cara la lleven más de ${PER_FACE} jugadores en toda Europa. En cada fila, 40 % de exteriores, 25 % de aleros y 35 % de interiores.

| Aspecto | \`skin\`, \`hair\` | Edad que aparenta | Jugadores | Hay | Faltan |
|---|---|---|---|---|---|
${rows.join('\n')}

## Bancos de club: ${teams.reduce((s, t) => s + t.n, 0)}

Canteranos de aspecto muy joven (18 años), con la camiseta del club. Para los clubes españoles, unas once o doce caras de piel clara
(mitad pelo castaño y mitad negro, algún rubio) y cuatro o cinco de piel media u oscura.

| Club | \`club\` | Color | Faltan |
|---|---|---|---|
${teams.map(t => `| ${t.nombre} | \`${t.club_id}\` | ${t.color} | **${t.n}** |`).join('\n')}

## Fotos reales: ${without.length} de ${players.length}

Los jugadores, uno a uno, en [sin-foto.csv](sin-foto.csv). Hasta que tengan foto llevan un retrato del banco.

| Competición | Con foto | Sin foto |
|---|---|---|
${comps.map(c => `| ${c.c} | ${c.all - c.no} | ${c.no} |`).join('\n')}
`);
console.log(`${total} retratos genéricos, ${teams.reduce((s, t) => s + t.n, 0)} de club y ${without.length} fotos`);
