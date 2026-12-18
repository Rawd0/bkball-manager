// Genera docs/retratos/jugadores.csv y equipos.csv: la lista de jugadores reales (clave de foto) y de equipos (colores)
// para el encargo de retratos. Uso: npx tsx scripts/retratos-lista.ts
import { writeFileSync } from 'node:fs';
import { realDatabase } from '../src/data/realDatabase.js';
import { realAbroadRosters } from '../src/data/europeReal.js';
import { FOREIGN_CLUBS } from '../src/data/europe.js';
import { photoKey } from '../src/game/portraits.js';

const POS = ['', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];
const db = realDatabase();
const rows: string[] = ['key;name;club_id;club;competicion;posicion;edad;pais'];
const clubs: string[] = ['club_id;nombre;abreviatura;color;competicion;pais'];
const clubName = new Map(db.clubs.map(c => [c.id, c.name]));
for (const c of db.clubs) clubs.push([c.id, c.name, c.short, c.color, 'Liga Endesa', 'España'].join(';'));
for (const p of db.players) {
  if (!p.clubId) continue;
  rows.push([photoKey(p.name), p.name, p.clubId, clubName.get(p.clubId), 'Liga Endesa', POS[p.position], p.age, p.country ?? ''].join(';'));
}
const real = realAbroadRosters();
for (const c of FOREIGN_CLUBS) {
  const list = real.get(c.id) ?? [];
  if (!list.length) continue;
  clubs.push([c.id, c.name, c.short, c.color, 'Europa', c.country].join(';'));
  for (const p of list) rows.push([photoKey(p.name), p.name, c.id, c.name, 'Europa', POS[p.position], p.age, p.country].join(';'));
}
writeFileSync('docs/retratos/jugadores.csv', rows.join('\n') + '\n');
writeFileSync('docs/retratos/equipos.csv', clubs.join('\n') + '\n');
console.log(`${rows.length - 1} jugadores, ${clubs.length - 1} equipos`);
