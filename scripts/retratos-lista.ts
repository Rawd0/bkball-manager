// Genera docs/retratos/jugadores.csv y equipos.csv: la lista de jugadores reales (clave de foto) y de equipos (colores)
// para el encargo de retratos. Uso: npx tsx scripts/retratos-lista.ts
import { writeFileSync } from 'node:fs';
import { realDatabase } from '../src/data/realDatabase.js';
import { realAbroadPlayers } from '../src/data/europeReal.js';
import { FOREIGN_CLUBS } from '../src/data/europe.js';
import { photoKey } from '../src/game/portraits.js';

const POS = ['', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];
const db = realDatabase();
const COMP = { acb: 'Liga Endesa', feb: 'Primera FEB', feb2: 'Segunda FEB' } as const;
const rows: string[] = ['key;name;club_id;club;competicion;posicion;edad;pais'];
const clubs: string[] = ['club_id;nombre;abreviatura;color;competicion;pais'];
const clubName = new Map(db.clubs.map(c => [c.id, c.name]));
const comp = new Map(db.clubs.map(c => [c.id, COMP[c.league ?? 'acb']]));
for (const c of db.clubs) clubs.push([c.id, c.name, c.short, c.color, comp.get(c.id), 'España'].join(';'));
for (const p of db.players) {
  // De los menores de edad no se buscan fotos: se quedan con el banco generado
  if (!p.clubId || p.age < 18) continue;
  rows.push([photoKey(p.name), p.name, p.clubId, clubName.get(p.clubId), p.youth ? 'Liga U' : comp.get(p.clubId), POS[p.position], p.age, p.country ?? ''].join(';'));
}
const real = realAbroadPlayers();
for (const c of FOREIGN_CLUBS) {
  const list = real.filter(p => p.clubId === c.id && p.age >= 18);
  if (!list.length) continue;
  clubs.push([c.id, c.name, c.short, c.color, 'Europa', c.country].join(';'));
  for (const p of list) rows.push([photoKey(p.name), p.name, c.id, c.name, 'Europa', POS[p.position], p.age, p.country].join(';'));
}
writeFileSync('docs/retratos/jugadores.csv', rows.join('\n') + '\n');
writeFileSync('docs/retratos/equipos.csv', clubs.join('\n') + '\n');
console.log(`${rows.length - 1} jugadores, ${clubs.length - 1} equipos`);
