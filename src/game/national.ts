// Ventanas FIBA: a finales de noviembre y de febrero la liga para y las selecciones juegan dos partidos de clasificación.
// Los convocados vuelven con más moral pero más cansancio, y con algún riesgo de lesión.
import { overall } from '../engine/engine.js';
import { countryOfGame } from './countries.js';
import type { PlayerRecord, World } from './model.js';
import { addDays } from './season.js';
import { copaThursday } from './competitions.js';
import { onOrAfter } from './dates.js';
import { fitnessMatch } from './fitness.js';
import { hurt, injuryRisk } from './injuries.js';
import { addNews, makeRng } from './world.js';
import { capNaturalized, careerOf, countryOf, nationalSquad, overtime, userWindow } from './career.js';

const OPPONENTS = ['Letonia', 'Georgia', 'Ucrania', 'Bélgica', 'Polonia', 'Montenegro', 'Bosnia', 'Islandia', 'Países Bajos', 'Chequia'];

/** Domingos en que terminan las ventanas FIBA de la temporada */
export function fibaWindows(season: number): string[] {
  const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const nov = addDays(onOrAfter(iso(season, 11, 24), 6), 1);
  const feb = addDays(copaThursday(season), 10);
  return [nov, feb];
}


/** Procesa las ventanas que hayan terminado entre dos fechas */
export function fibaWindowsBetween(w: World, from: string, to: string): void {
  for (const end of fibaWindows(w.season)) {
    if (from < end && to >= end) playWindow(w, end);
  }
}

function playWindow(w: World, end: string): void {
  const rng = makeRng(w), home = countryOfGame(w).name;
  const byCountry = new Map<string, PlayerRecord[]>();
  for (const p of Object.values(w.players)) {
    if (!p.teamId || p.youth) continue;
    const c = countryOf(p);
    if (!c) continue;
    byCountry.set(c, [...(byCountry.get(c) ?? []), p]);
  }
  const mine: string[] = [];
  // La selección que diriges: convocas tú (también jugadores que juegan en otras ligas)
  const coached = careerOf(w).national?.country;
  const userSquad = coached ? nationalSquad(w) : [];
  if (coached) byCountry.set(coached, userSquad);
  for (const [country, list] of byCountry) {
    list.sort((a, b) => overall(b) - overall(a));
    // La selección del país convoca a los 12 mejores de la liga; del resto, solo los que destacan (y como mucho 4 por país)
    const called = country === coached ? userSquad
      : country === home ? capNaturalized(list).slice(0, 12) : list.filter(p => overall(p) >= 72).slice(0, 4);
    called.forEach((p, i) => {
      const minutes = i < 8 ? rng.range(15, 28) : rng.range(0, 10);
      p.fatigue = Math.min(100, (p.fatigue ?? 0) + minutes * 0.5);
      fitnessMatch(p, minutes);
      p.morale = Math.min(100, p.morale + 4);
      if (rng.chance(injuryRisk(w, p, minutes) * 2)) {
        const days = rng.int(5, 25);
        hurt(w, p, 'Lesión con la selección', days > 14 ? 'moderada' : 'leve', days, 'seleccion');
        if (p.teamId === w.userClubId) addNews(w, 'medical', `Lesión con la selección: ${p.name}`, `${p.name} vuelve lesionado de la ventana FIBA. Baja estimada: ${days} días.`, { links: [{ label: `Ver la ficha de ${p.name}`, to: `jugador/${p.id}?ver=lesiones` }] });
      }
      if (p.teamId === w.userClubId) mine.push(`${p.name} (${country})`);
    });
    if (country === coached) {
      userWindow(w, end);
    } else if (country === home) {
      const level = called.slice(0, 8).reduce((s, p) => s + overall(p), 0) / Math.max(1, Math.min(8, called.length));
      const games = [0, 1].map(() => {
        const opp = rng.pick(OPPONENTS.filter(x => x !== home));
        const margin = Math.round((level - rng.range(64, 72)) * 1.6 + rng.normal(0, 10));
        const us = Math.round(rng.normal(80, 7));
        return { opp, ...overtime(rng, us, Math.max(50, us - margin)) };
      });
      const text = games.map(g => `${g.us > g.them ? 'Victoria' : 'Derrota'} ante ${g.opp} (${g.us}-${g.them})`).join('. ');
      w.press.unshift({ id: `fiba-${end}`, date: end, tag: 'liga', headline: games.every(g => g.us > g.them) ? `Pleno de ${home} en la ventana FIBA` : `${home} cierra la ventana FIBA`, body: `${text}. Convocados: ${called.map(p => p.name).join(', ')}.` });
    }
  }
  if (mine.length) {
    addNews(w, 'staff', 'Vuelven los internacionales', `Han jugado con su selección: ${mine.join(', ')}. Vuelven con más moral, pero algo cargados.`);
  }
}
