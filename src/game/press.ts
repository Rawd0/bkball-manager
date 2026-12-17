// Prensa: noticias generadas sobre la actualidad del equipo y de la liga. Poco invasiva: 1–3 piezas por jornada,
// en su propia sección, sin avisos. Los textos usan plantillas con variaciones para no repetirse.
import { overall, pir } from '../engine/engine.js';
import type { GameResult, PlayerLine } from '../engine/types.js';
import { expectedMinutes, lockerRoom } from './dynamics.js';
import type { PressItem, World } from './model.js';
import { standings } from './season.js';
import { makeRng, nextId, roster } from './world.js';

const MAX_ITEMS = 120;

function add(w: World, item: Omit<PressItem, 'id' | 'date'>) {
  // Evita repetir el mismo titular sobre el mismo jugador en pocas jornadas
  const recent = w.press.slice(0, 12);
  if (item.playerId && recent.some(p => p.playerId === item.playerId && p.tag === item.tag)) return;
  w.press.unshift({ id: nextId(w, 'pr'), date: w.date, ...item });
  if (w.press.length > MAX_ITEMS) w.press.length = MAX_ITEMS;
}

const pick = <T>(w: World, list: T[]) => makeRng(w).pick(list);

/** Se llama tras jugar todos los partidos de un día */
export function pressAfterDay(w: World, games: { game: GameResult; homeId: string; awayId: string; round: number; playoff: boolean }[]): void {
  if (!games.length || !w.userClubId) return;
  const user = w.userClubId;
  const userClub = w.clubs[user];

  // 1. Mejor jugador del día (liga)
  let best: { line: PlayerLine; clubId: string; won: boolean; oppId: string } | null = null;
  for (const g of games) {
    for (const [side, clubId, oppId] of [[g.game.home, g.homeId, g.awayId], [g.game.away, g.awayId, g.homeId]] as const) {
      const won = side.pts > (side === g.game.home ? g.game.away.pts : g.game.home.pts);
      for (const l of side.players) if (!best || pir(l) > pir(best.line)) best = { line: l, clubId, won, oppId };
    }
  }
  if (best && pir(best.line) >= 25) {
    const l = best.line;
    const club = w.clubs[best.clubId];
    const round = games[0].playoff ? 'de la jornada de playoffs' : `de la jornada ${games[0].round}`;
    add(w, {
      tag: 'liga', clubId: best.clubId, playerId: l.playerId,
      headline: pick(w, [`${l.name}, MVP ${round}`, `Exhibición de ${l.name}`, `${l.name} firma la mejor valoración ${round}`]),
      body: `${l.pts} puntos, ${l.oreb + l.dreb} rebotes y ${l.ast} asistencias para ${pir(l)} de valoración en la ${best.won ? 'victoria' : 'derrota'} de ${club?.name} ante ${w.clubs[best.oppId]?.name}.`,
    });
  }

  // 2. Rachas del equipo del jugador
  if (!games[0].playoff) {
    const row = standings(w).find(r => r.clubId === user);
    if (row?.streak) {
      const kind = row.streak[0];
      const n = Number(row.streak.slice(1));
      if (n >= 3 && (n === 3 || n % 2 === 1)) {
        add(w, {
          tag: 'equipo', clubId: user,
          headline: kind === 'V'
            ? pick(w, [`${userClub.name} encadena ${n} victorias`, `${userClub.short} no conoce la derrota: ${n} seguidas`, `Racha de ${n} triunfos para ${userClub.name}`])
            : pick(w, [`${userClub.name} suma ${n} derrotas seguidas`, `Crisis en ${userClub.city}: ${n} derrotas consecutivas`, `${userClub.short} no levanta cabeza`]),
          body: kind === 'V'
            ? `El equipo de ${w.managerName} ocupa la ${standings(w).findIndex(r => r.clubId === user) + 1}ª plaza con un balance de ${row.w}-${row.l}.`
            : `El balance cae a ${row.w}-${row.l} y en el entorno del club empiezan las dudas sobre el rumbo del equipo.`,
        });
      }
    }
  }

  // 3. Jugadores propios en racha o en mal momento (como mucho uno por día)
  const mine = roster(w, user).filter(p => p.stats.gp >= 3);
  const hot = mine.filter(p => p.form >= 6).sort((a, b) => b.form - a.form)[0];
  const cold = mine.filter(p => p.form <= -6 && expectedMinutes(w, p) >= 15).sort((a, b) => a.form - b.form)[0];
  const avg = (p: typeof mine[number], k: 'pts' | 'pir') => Math.round((p.stats[k] / p.stats.gp) * 10) / 10;
  if (hot && makeRng(w).chance(0.6)) {
    add(w, {
      tag: 'jugador', clubId: user, playerId: hot.id,
      headline: pick(w, [`${hot.name}, en estado de gracia`, `El gran momento de ${hot.name}`, `${hot.name} tira del carro`]),
      body: `Promedia ${avg(hot, 'pts')} puntos y ${avg(hot, 'pir')} de valoración, y sus últimos partidos están por encima de lo esperado.`,
    });
  } else if (cold && makeRng(w).chance(0.6)) {
    add(w, {
      tag: 'jugador', clubId: user, playerId: cold.id,
      headline: pick(w, [`${cold.name} no encuentra su mejor versión`, `Dudas con ${cold.name}`, `${cold.name}, lejos de su nivel`]),
      body: `Sus últimos partidos están por debajo de lo esperado para un jugador de su calidad (${avg(cold, 'pir')} de valoración media).`,
    });
  }

  // 4. Vestuario: jugadores descontentos y ambiente general (de vez en cuando)
  const unhappy = roster(w, user).filter(p => p.morale < 28 && overall(p) >= 60).sort((a, b) => a.morale - b.morale)[0];
  if (unhappy && makeRng(w).chance(0.35)) {
    add(w, {
      tag: 'vestuario', clubId: user, playerId: unhappy.id,
      headline: pick(w, [`${unhappy.name}, descontento con su papel`, `Malestar de ${unhappy.name} por los minutos`, `${unhappy.name} pide más protagonismo`]),
      body: `Según el entorno del jugador, no está contento con su situación. Su relación con ${w.managerName} pasa por un momento delicado.`,
    });
  }
  const room = lockerRoom(w, user);
  if (makeRng(w).chance(0.08)) {
    add(w, {
      tag: 'vestuario', clubId: user,
      headline: room >= 72 ? `Buen ambiente en el vestuario de ${userClub.name}` : room <= 40 ? `Tensión en el vestuario de ${userClub.name}` : `${userClub.name} busca regularidad`,
      body: room >= 72 ? 'Los jugadores destacan la unión del grupo y la confianza en el cuerpo técnico.'
        : room <= 40 ? 'Las caras largas se repiten tras los entrenamientos y la plantilla acusa los últimos resultados.'
          : 'El equipo alterna buenos y malos momentos mientras el cuerpo técnico ajusta las rotaciones.',
    });
  }

  // 5. Resumen de la liga cada 6 jornadas
  const round = games[0].round;
  if (!games[0].playoff && round % 6 === 0) {
    const t = standings(w);
    add(w, {
      tag: 'liga',
      headline: `${t[0].name} lidera la liga tras ${round} jornadas`,
      body: `Con ${t[0].w}-${t[0].l}, por delante de ${t[1].name} (${t[1].w}-${t[1].l}) y ${t[2].name} (${t[2].w}-${t[2].l}). En la zona baja, ${t.at(-1)!.name} cierra la tabla con ${t.at(-1)!.w} victorias.`,
    });
  }
}
