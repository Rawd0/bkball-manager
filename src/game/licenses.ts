// Partidas anteriores a la 0.43: solo los españoles contaban como jugadores de formación y la licencia de los de fuera de la UE se suponía por
// el país. Se corrige con la licencia real de cada jugador de la Liga Endesa y de los que se formaron en España y juegan fuera.
import { nameKey } from '../data/realDatabase.js';
import { realLicense } from '../data/upgrade.js';
import { formedInSpain } from '../data/europeReal.js';
import { inSpain, isLocal } from './countries.js';
import type { PlayerRecord, World } from './model.js';
import { addNews, licenseOf, nonEuCount } from './world.js';
import { maxNonEu } from './moves.js';

const list = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);

export function fixLicenses(w: World): void {
  const user = w.userClubId, changed: { p: PlayerRecord; was: string }[] = [];
  // Primero los que dejan de ocupar plaza de extracomunitario; así queda sitio en tu plantilla para los que la recuperan
  const known = (p: PlayerRecord) => (realLicense(p)?.passport === false ? 1 : 0);
  for (const p of Object.values(w.players).sort((a, b) => known(a) - known(b))) {
    const d = realLicense(p), was = licenseOf(p);
    if (d) {
      if (!p.naturalized) { p.country = d.country; p.nationality = d.nationality; }
      if (d.formedIn) p.formedIn = d.formedIn;
      if (d.passport) p.passport = true;
      // A un extracomunitario al que se le supuso pasaporte se le quita, salvo que a tu equipo no le quede plaza para él
      else if (d.passport === false && !p.naturalized && (!p.passport || p.teamId !== user || nonEuCount(w, user!) < maxNonEu(w, user!))) p.passport = false;
    } else if (!p.teamId && !p.formedIn && p.abroad && formedInSpain(nameKey(p.name))) p.formedIn = 'España';
    else continue;
    p.homegrown = isLocal(w, p);
    if (user && p.teamId === user && licenseOf(p) !== was) changed.push({ p, was });
  }
  if (!changed.length || !inSpain(w)) return;
  const by = (l: string) => changed.filter(x => licenseOf(x.p) === l).map(x => x.p.name);
  const jfl = by('JFL'), com = by('COM'), ext = by('EXT');
  addNews(w, 'board', 'Licencias corregidas en tu plantilla', [
    jfl.length ? `${list(jfl)} ${jfl.length > 1 ? 'cuentan' : 'cuenta'} ahora como de formación.` : '',
    com.length ? `${list(com)} ${com.length > 1 ? 'pasan' : 'pasa'} a ocupar plaza de comunitario.` : '',
    ext.length ? `${list(ext)} ${ext.length > 1 ? 'pasan' : 'pasa'} a ocupar plaza de extracomunitario.` : '',
    'Son las licencias reales de la liga. Repasa la convocatoria si la eliges tú.',
  ].filter(Boolean).join(' '), { important: false, from: 'Secretaría técnica', links: [{ label: 'Ver la convocatoria', to: 'tactica' }] });
}
