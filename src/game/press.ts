// Prensa: noticias generadas sobre la actualidad del equipo y de la liga. Poco invasiva: 1–3 piezas por jornada,
// en su propia sección, sin avisos. Los textos usan plantillas con variaciones para no repetirse.
import { overall, pir } from '../engine/engine.js';
import type { GameResult, PlayerLine } from '../engine/types.js';
import { expectedMinutes, lockerRoom } from './dynamics.js';
import { type LeagueId, LEAGUES, levelIn, userLeague } from './leagues.js';
import type { Fixture, PressItem, World } from './model.js';
import { clubInfo, clubLevel, compInfo } from './competitions.js';
import { countryOfGame, inSpain } from './countries.js';
import { standings } from './season.js';
import { dec, makeRng, nextId, roster } from './world.js';

const MAX_ITEMS = 170;

/** Publica una noticia (también la usa el mercado) */
export function addPress(w: World, item: Omit<PressItem, 'id' | 'date'>): void {
  w.press.unshift({ id: nextId(w, 'pr'), date: w.date, ...item });
  if (w.press.length > MAX_ITEMS) w.press.length = MAX_ITEMS;
}

function add(w: World, item: Omit<PressItem, 'id' | 'date'>) {
  // Evita repetir el mismo titular sobre el mismo jugador en pocas jornadas
  const recent = w.press.slice(0, 12);
  if (item.playerId && recent.some(p => p.playerId === item.playerId && p.tag === item.tag)) return;
  addPress(w, item);
}

const pick = <T>(w: World, list: T[]) => makeRng(w).pick(list);

/** Se llama tras jugar todos los partidos de un día */
export function pressAfterDay(w: World, all: { game: GameResult; homeId: string; awayId: string; round: number; playoff: boolean; league: LeagueId }[]): void {
  if (!all.length || !w.userClubId) return;
  otherLeague(w, all.filter(g => g.league !== userLeague(w)));
  const games = all.filter(g => g.league === userLeague(w));
  if (!games.length) return;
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
  const hot = mine.filter(p => p.form >= 4).sort((a, b) => b.form - a.form)[0];
  const cold = mine.filter(p => p.form <= -4 && expectedMinutes(w, p) >= 15).sort((a, b) => a.form - b.form)[0];
  const avg = (p: typeof mine[number], k: 'pts' | 'pir') => dec(p.stats[k] / p.stats.gp);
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
  const unhappy = roster(w, user).filter(p => p.morale < 28 && overall(p) >= levelIn(w, user, 60)).sort((a, b) => a.morale - b.morale)[0];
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
      headline: `${t[0].name} lidera ${LEAGUES[userLeague(w)].the} tras ${round} jornadas`,
      body: `Con ${t[0].w}-${t[0].l}, por delante de ${t[1].name} (${t[1].w}-${t[1].l}) y ${t[2].name} (${t[2].w}-${t[2].l}). En la zona baja, ${t.at(-1)!.name} cierra la tabla con ${t.at(-1)!.w} victorias.`,
    });
  }
}

/** De la otra división, solo el resumen cada seis jornadas */
function otherLeague(w: World, games: { round: number; playoff: boolean; league: LeagueId }[]): void {
  const g = games[0];
  if (!g || g.playoff || g.round % 6) return;
  const d = LEAGUES[g.league], t = standings(w, g.league);
  if (t.length < 6) return;
  add(w, { tag: 'liga', clubId: t[0].clubId, headline: `${t[0].name} manda en ${d.the} tras ${g.round} jornadas`,
    body: `Suma ${t[0].w} victorias y ${t[0].l} derrotas. Le siguen ${t[1].name} (${t[1].w}-${t[1].l}) y ${t[2].name} (${t[2].w}-${t[2].l}). En puestos de descenso, ${t.slice(-d.down).map(r => r.name).join(', ')}.` });
}

/** Prensa de Copa y Europa: solo los partidos del equipo del jugador que tienen historia */
export function pressCompetition(w: World, games: { f: Fixture; game: GameResult | null }[]): void {
  const user = w.userClubId;
  if (!user) return;
  for (const { f, game } of games) {
    if (!game || (f.homeId !== user && f.awayId !== user)) continue;
    const comp = f.comp === 'copa' && inSpain(w) ? 'la Copa' : compInfo(w, f.comp as Parameters<typeof compInfo>[1]).the;
    const userHome = f.homeId === user;
    const us = userHome ? game.home : game.away, them = userHome ? game.away : game.home;
    const opp = clubInfo(w, userHome ? f.awayId : f.homeId);
    const margin = us.pts - them.pts;
    const top = [...us.players].sort((a, b) => pir(b) - pir(a))[0];
    const stronger = clubLevel(w, opp.id) > clubLevel(w, user) + 2;
    const club = w.clubs[user];
    if (margin > 0 && (stronger || f.phase === 'ko')) {
      add(w, {
        tag: 'equipo', clubId: user,
        headline: pick(w, [`${club.short} da un golpe en ${comp} ante ${opp.name}`, `Noche grande de ${club.name} en ${comp}`, `${top.name} lidera el triunfo ante ${opp.name}`]),
        body: `${us.pts}-${them.pts}${f.label ? ` (${f.label})` : ''}. ${top.name} terminó con ${top.pts} puntos y ${pir(top)} de valoración.`,
      });
    } else if (margin <= -20) {
      add(w, {
        tag: 'equipo', clubId: user,
        headline: pick(w, [`Noche para olvidar en ${comp}`, `${opp.name} pasa por encima de ${club.short}`, `Varapalo en ${comp} (${us.pts}-${them.pts})`]),
        body: `El equipo de ${w.managerName} encaja una derrota de ${-margin} puntos${f.label ? ` (${f.label})` : ''}.`,
      });
    }
  }
}

/** Cambias de banquillo: así lo cuenta la prensa del sitio al que llegas */
export function pressArrival(w: World): void {
  const c = w.career, club = w.userClubId ? w.clubs[w.userClubId] : undefined, prev = c?.stints.at(-2);
  if (!c || !club || !prev) return;
  const here = countryOfGame(w).name, from = (id: string) => (w.clubs[id] ? here : w.foreign?.clubs[id]?.country ?? here), old = from(prev.clubId), me = w.managerName;
  const fired = prev.reason === 'destituido', back = old !== here && c.stints.slice(0, -1).some(s => from(s.clubId) === here), last = c.history.at(-1);
  const past = last?.clubId === prev.clubId
    ? `Viene de acabar ${last.place}.º en ${LEAGUES[last.league ?? 'acb'].the} con ${prev.clubName}${last.titles.length ? ` y ${last.titles.length === 1 ? 'un título' : `${last.titles.length} títulos`}` : ''}${fired ? ', que prescindió de él' : ''}. `
    : `Llega tras su paso por ${prev.clubName}${fired ? ', que prescindió de él' : ''}. `;
  const talk = c.reputation >= 75 ? 'En la ciudad se habla de un fichaje de primera para el banquillo.' : c.reputation >= 45 ? 'La afición lo recibe con curiosidad.' : 'Parte de la afición esperaba un nombre más conocido.';
  addPress(w, {
    tag: 'equipo', clubId: club.id,
    headline: pick(w, old === here ? [`${club.name} ya tiene entrenador: ${me}`, `${me} toma el mando en ${club.name}`]
      : back ? [`${me} vuelve a ${here}`, `${club.name} trae de vuelta a ${me}`] : [`${me} hace las maletas: de ${old} a ${here}`, `${club.name} ficha fuera: llega ${me}`]),
    body: `${club.name} presenta a su nuevo entrenador${old === here ? '' : back ? `, que deja ${old} y vuelve a dirigir en ${here}` : `, que deja ${old} para dirigir por primera vez en ${here}`}. ${past}${talk}`,
  });
}
