// Buscador global: jugadores, clubes, competiciones, partidos, personal, mensajes, premios, secciones y conceptos del juego.
// Todo se busca sin tildes ni mayúsculas, por trozos y en cualquier orden. También entiende filtros sencillos
// («pívots libres», «escoltas sub 23 de formación») y perdona una errata si no encuentra nada.
import { activeLeagues, defOf, divisionName, fixtureLeague, hasLeague, type LeagueId, LEAGUES, userLeague } from '../game/leagues.js';
import { overall } from '../engine/engine.js';
import { clubInfo, compIds, compInfo } from '../game/competitions.js';
import { countryOfGame, inSpain } from '../game/countries.js';
import type { Fixture, PlayerRecord, World } from '../game/model.js';
import { compOf } from '../game/season.js';
import { licenseOf } from '../game/world.js';
import { portraitUrl } from '../game/portraits.js';
import { knownAttrs } from './views.js';

export interface Hit {
  title: string; sub: string;
  /** Ruta de la interfaz; sin ella, el resultado se explica solo (conceptos) */
  to?: string;
  badge?: { short: string; color: string };
  portrait?: string | null;
  tag?: string;
}
export interface HitGroup { key: string; label: string; total: number; items: Hit[] }

export const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ#]+/g, ' ').trim();
const POS = ['', 'Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];
type CupId = Parameters<typeof compInfo>[1];
/** Con qué nombre se ganó un título: las copas llevan el país */
const wonAs = (t: World['titles'][number]) => compInfo({ country: t.country }, t.comp as CupId);
const shortDay = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const SECTIONS: { title: string; sub: string; to: string; words: string }[] = [
  { title: 'Buzón', sub: 'Mensajes, decisiones y prensa', to: 'buzon', words: 'inicio noticias mensajes correo prensa decisiones pendientes' },
  { title: 'Historias', sub: 'Cesiones, exjugadores, fichajes fallidos y cuentas pendientes', to: 'historias', words: 'historia rivalidad revancha exjugadores cedidos pasado promesas' },
  { title: 'Agentes de jugadores', sub: 'Qué opina de ti cada representante y por qué', to: 'mercado?tab=agentes', words: 'agente agentes representante representantes confianza relacion garantia' },
  { title: 'Plantilla', sub: 'Jugadores, forma física, roles y contratos', to: 'plantilla', words: 'equipo jugadores moral forma lesionados lesiones roles cansancio' },
  { title: 'Vestuario', sub: 'Ambiente, capitán, charlas, reuniones, mentores y disciplina', to: 'vestuario', words: 'moral felicidad animo capitan lideres grupo charla reunion multas personas mentor disciplina' },
  { title: 'Comparar jugadores', sub: 'Atributos y estadísticas cara a cara', to: 'comparar', words: 'comparador comparacion' },
  { title: 'Táctica', sub: 'Quinteto, sistemas, defensa, plan de partido e instrucciones', to: 'tactica', words: 'quinteto sistema defensa zona pick and roll convocatoria titulares plan instrucciones ritmo' },
  { title: 'Pizarra', sub: 'Dibuja tus jugadas, mira las del libro y cómo defendéis', to: 'tactica/pizarra', words: 'jugadas dibujar cuaderno sistema propio bloqueo corte pase emparejamientos defensa movimientos' },
  { title: 'Entrenamiento', sub: 'Semana, enfoques y progresión', to: 'entrenamiento', words: 'entrenar semana carga progresion evolucion atributos descanso' },
  { title: 'Planificador', sub: 'Plantilla y sueldos de las tres próximas temporadas', to: 'planificador', words: 'planificar futuro contratos renovaciones masa salarial plan temporadas proyecto' },
  { title: 'Pretemporada', sub: 'Fechas, plan de trabajo, amistosos y torneo', to: 'pretemporada', words: 'amistosos torneo agosto preparacion forma fisica vacaciones' },
  { title: 'Cantera', sub: 'Filial, promesas y cesiones', to: 'cantera', words: 'juveniles jovenes filial promesas cedidos cesion junior' },
  { title: 'Cuerpo técnico', sub: 'Ayudantes, preparador y médico', to: 'cuerpo-tecnico', words: 'staff ayudante entrenador preparador fisico medico doctor' },
  { title: 'Calendario', sub: 'Tus partidos y los de la liga', to: 'calendario', words: 'partidos jornada fechas resultados' },
  { title: 'Mercado', sub: 'Agentes libres, jugadores con contrato y Europa', to: 'mercado', words: 'fichajes fichar agentes libres traspasos comprar' },
  { title: 'Actualidad del mercado', sub: 'Rumores y movimientos de todos los clubes', to: 'mercado?tab=news', words: 'rumores fichajes movimientos altas bajas traspasos noticias' },
  { title: 'Tus operaciones', sub: 'Negociaciones, ofertas, cesiones y fichajes para la próxima temporada', to: 'mercado?tab=deals', words: 'negociaciones ofertas cesiones cedidos proxima temporada precontrato presion interes publico vender ofertas venta traspaso negociar agente' },
  { title: 'Lista de seguimiento', sub: 'Los jugadores que vigilas', to: 'mercado?tab=watch', words: 'seguimiento favoritos estrella vigilados' },
  { title: 'Ojeo', sub: 'Ojeadores, encargos e informes', to: 'ojeo', words: 'ojeadores informes scouting busqueda ligas competiciones' },
  { title: 'Estadísticas', sub: 'Todos los jugadores de cada liga y competición', to: 'estadisticas', words: 'estadisticas lideres maximos anotadores reboteadores puntos triples porcentajes valoracion' },
  { title: 'Instalaciones', sub: 'Pabellón, entrenamiento, cantera y zona comercial', to: 'instalaciones', words: 'pabellon obras aforo gimnasio ampliar' },
  { title: 'Finanzas', sub: 'Caja, ingresos, gastos y presupuestos', to: 'finanzas', words: 'dinero caja presupuesto masa salarial ingresos gastos balance cuentas junta' },
  { title: 'Cuentas del club', sub: 'Ingresos y gastos por mes, movimientos y temporadas anteriores', to: 'finanzas?ver=cuentas', words: 'contabilidad movimientos ingresos gastos resultado beneficio perdidas mes' },
  { title: 'Sueldos y contratos', sub: 'Masa salarial, compromisos y lo que cobra cada uno', to: 'finanzas?ver=sueldos', words: 'salarios nominas contratos masa salarial compromisos' },
  { title: 'Precio de las entradas y abonos', sub: 'Con lo que ingresaría cada precio', to: 'finanzas?ver=entradas', words: 'entradas abonos taquilla precio tickets aficion asistencia publico' },
  { title: 'Campañas de marketing', sub: 'Familias, redes, colegios y medio abono', to: 'finanzas?ver=entradas', words: 'marketing campana promocion familias colegios redes medio abono' },
  { title: 'Patrocinadores', sub: 'Principal y secundarios', to: 'finanzas?ver=patrocinio', words: 'patrocinio sponsor patrocinador marketing publicidad camiseta espalda pantalon pabellon nombre' },
  { title: 'Préstamos', sub: 'Lo que presta el banco y las cuotas', to: 'finanzas?ver=banco', words: 'prestamo banco credito deuda intereses cuota' },
  { title: 'Pedir dinero a la junta', sub: 'Más masa salarial, más para fichar o mover presupuesto', to: 'finanzas?ver=banco', words: 'junta presupuesto pedir ampliar entidad propietario mover traspasos' },
  { title: 'El dinero en la liga', sub: 'Presupuestos, sueldos y asistencia de todos los clubes', to: 'finanzas?ver=liga', words: 'presupuestos clubes ricos comparar asistencia abonados' },
  { title: 'Mi carrera', sub: 'Reputación, junta, selección e historial', to: 'carrera', words: 'entrenador reputacion seleccion nacional trabajo ofertas historial junta confianza' },
  { title: 'Banquillos libres', sub: 'Clubes que buscan entrenador en verano y de qué países escuchas ofertas', to: 'carrera', words: 'cambiar de club equipo pais liga extranjero mudarse ofrecerse candidatura oferta trabajo entrenador' },
];

const GLOSSARY: [string, string, string][] = [
  ['Valoración', 'Suma de lo bueno (puntos, rebotes, asistencias, robos, tapones y faltas recibidas) menos lo malo (fallos, pérdidas, tapones recibidos y faltas).', 'val pir'],
  ['Cláusula de rescisión', 'Lo que hay que pagar para llevarse a un jugador aunque su club no quiera vender.', 'clausula'],
  ['Masa salarial', 'Suma de los sueldos de la plantilla. La junta fija el máximo cada verano y lo revisa en enero.', 'sueldos salarios tope'],
  ['Descubierto', 'Cuando la caja baja de cero el banco cobra intereses y la junta puede bloquear los fichajes.', 'numeros rojos deuda caja'],
  ['Aportación de la entidad', 'Lo que pone el propietario para llegar al gasto que quiere el club. Si generas más, la mitad de la mejora se queda en la plantilla.', 'propietario junta dinero'],
  ['Inercia', 'Hacia dónde sopla el partido: sube con los parciales, los mates, los robos y los tapones. Un tiempo muerto la corta.', 'momentum racha'],
  ['Factor cancha', 'Un pabellón lleno y animado ayuda al local a tirar mejor y perder menos balones.', 'publico casa'],
  ['Dominio del sistema', 'Lo bien que conoce cada jugador vuestra táctica: con poco se pierden más balones. Se gana entrenando y jugando.', 'familiaridad'],
  ['Química', 'Minutos que dos jugadores han compartido en pista: mejora las asistencias y la selección de tiro.', 'quimica'],
  ['Cansancio acumulado', 'Sube si juegas mucho y seguido; limita la frescura y aumenta el riesgo de lesión. Se quita descansando.', 'fatiga'],
  ['Forma física', 'Lo rodado que está un jugador. Sube con los entrenamientos y los minutos, y baja con las vacaciones, las lesiones y sin jugar. Quien está corto se cansa antes y se lesiona más.', 'ritmo estado fisico'],
  ['Frescura', 'Lo descansado que llega al próximo partido. Baja al jugar y se recupera en unos días.', 'estado fisico condicion cansado'],
  ['Tendencias', 'Cómo juega cada uno: cuánto tira, cuántos triples y cuántas faltas saca. No es calidad, es estilo.', 'estilo'],
  ['Cambiar de país', 'En verano puedes firmar por un club de otra de las seis ligas, y la partida se muda contigo: cambian la liga, la copa y el cupo, y los clubes que dejas siguen en Europa y en el mercado.', 'mudarse extranjero liga ofertas banquillo'],
  ['Opción de contrato', 'Un año más al terminar, a elección del club o del jugador (2+1).', 'opcion 2+1'],
  ['Conferencias de la Euroliga', 'Oeste y Este, desde 2027-28: ida y vuelta con los once rivales de la tuya y un partido con cada uno de la otra. La clasificación es única.', 'oeste este euroliga formato 24 equipos'],
  ['Plaza en la Euroliga', 'Desde 2027-28 la juegan 18 clubes con franquicia, tres con licencia de tres años, los dos finalistas de la Eurocup y un invitado: el mejor de los demás, si acabó entre los doce primeros.', 'franquicia licencia invitacion invitado wild card eurocup clasificarse'],
];

/** Las secciones y conceptos que dependen del país y de las ligas de la partida */
const sectionsOf = (w: World): typeof SECTIONS => {
  const c = countryOfGame(w);
  return [...SECTIONS,
    ...activeLeagues(w).map(id => ({ title: `Clasificación de ${LEAGUES[id].the}`, sub: LEAGUES[id].tier === 1 ? 'Tabla, líderes, playoffs y premios' : 'Tabla y ascensos', to: LEAGUES[id].tier === 1 ? 'clasificacion' : `clasificacion?liga=${id}`, words: `tabla puesto lideres playoffs premios mvp ${LEAGUE_WORDS[id]}` })),
    { title: 'Copa y Europa', sub: `${[c.cup.name, ...(c.superCup.kind ? [c.superCup.name] : [])].join(', ')} y competiciones europeas`, to: 'competiciones', words: 'copa euroliga eurocup champions bcl supercopa palmares titulos' }];
};
const LEAGUE_WORDS: Record<LeagueId, string> = {
  acb: 'liga endesa acb', feb: 'primera feb leb segunda ascenso descenso', ita: 'liga italiana lega serie a lba', ger: 'liga alemana bundesliga bbl', fra: 'liga francesa betclic elite pro a lnb',
  gre: 'liga griega a1 heba gbl', tur: 'liga turca super ligi bsl tbl',
};
const glossaryOf = (w: World): typeof GLOSSARY => {
  const c = countryOfGame(w), d = LEAGUES[userLeague(w)];
  return [...GLOSSARY,
    inSpain(w) ? ['Jugador de formación', 'Formado en España: en liga y Copa hacen falta al menos cuatro en la convocatoria.', 'jfl cupo']
      : [`Cupo de ${c.quota}`, `En la convocatoria de liga y copa hacen falta al menos ${d.minHomegrown} ${c.quota}.`, 'jfl formacion nacionales cupo'],
    ['Extracomunitario', d.maxNonEu < 99 ? `Sin pasaporte de la UE ni Cotonou: como mucho ${d.maxNonEu === 2 ? 'dos' : d.maxNonEu} en cada convocatoria de liga y copa. ${d.nonEuByMatch ? 'En la plantilla puede haber los que quieras.' : 'Con ese número en la plantilla no puedes fichar más.'}` : `Sin pasaporte de la UE ni Cotonou. En ${d.the} no hay límite: lo que cuenta es el cupo de ${c.quota}.`, 'ext cupo licencia']];
};

/** Distancia de edición (con cambios de orden) para perdonar erratas */
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

interface Filters { pos?: number; license?: 'JFL' | 'COM' | 'EXT'; free?: boolean; maxAge?: number; injured?: boolean }
/** Saca de la frase los filtros que se entienden y devuelve el resto de palabras */
function parse(q: string): { words: string[]; f: Filters } {
  const f: Filters = {};
  let s = ` ${q} `;
  const take = (re: RegExp, on: (m: RegExpExecArray) => void) => { const m = re.exec(s); if (m) { on(m); s = s.replace(re, ' '); } };
  take(/ sub ?(\d{2}) /, m => { f.maxAge = Number(m[1]) - 1; });
  take(/ ala ?pivots? /, () => { f.pos = 4; });
  take(/ pivots? /, () => { f.pos = 5; });
  take(/ bases? /, () => { f.pos = 1; });
  take(/ escoltas? /, () => { f.pos = 2; });
  take(/ aleros? /, () => { f.pos = 3; });
  take(/ (agentes? libres?|libres?|sin equipo) /, () => { f.free = true; });
  take(/ (jugador(es)? de formacion|formacion|jfl) /, () => { f.license = 'JFL'; });
  take(/ (extracomunitarios?|extras?) /, () => { f.license = 'EXT'; });
  take(/ comunitarios? /, () => { f.license = 'COM'; });
  take(/ lesionados? /, () => { f.injured = true; });
  const words = s.split(' ').filter(x => x && !['de', 'del', 'la', 'el', 'los', 'las', 'en', 'y', 'a', 'jugadores', 'jugador'].includes(x));
  return { words, f };
}

/** Puntuación de unas palabras contra un texto: 0 si falta alguna; más si están al principio */
function match(words: string[], text: string): number {
  let score = 0;
  const parts = text.split(' ');
  for (const w of words) {
    if (text === w) score += 14;
    else if (parts[0]?.startsWith(w)) score += 11;
    else if (parts.some(p => p === w)) score += 11;
    else if (parts.some(p => p.startsWith(w))) score += 9;
    else if (w.length >= 3 && text.includes(w)) score += 4;
    else return 0;
  }
  return score / Math.max(1, words.length);
}

function playerHits(w: World, words: string[], f: Filters): { p: PlayerRecord; s: number }[] {
  const hasFilter = Object.keys(f).length > 0;
  if (!words.length && !hasFilter) return [];
  const clubText = new Map<string, string>();
  const textOf = (id: string) => { let t = clubText.get(id); if (t === undefined) { const c = clubInfo(w, id); t = norm(`${c.name} ${c.short}`); clubText.set(id, t); } return t; };
  const out: { p: PlayerRecord; s: number }[] = [];
  for (const p of Object.values(w.players)) {
    if (f.pos && p.position !== f.pos) continue;
    if (f.free && (p.teamId || p.abroad)) continue;
    if (f.maxAge && p.age > f.maxAge) continue;
    if (f.license && licenseOf(p) !== f.license) continue;
    if (f.injured && !(p.injury && p.injury.daysLeft > 0)) continue;
    let s = 0;
    if (words.length) {
      const name = norm(p.name), club = p.teamId ?? p.abroad?.clubId;
      const rest: string[] = [];
      for (const x of words) { const m = match([x], name); if (m) s += m; else rest.push(x); }
      if (rest.length) {
        const extra = `${club ? textOf(club) : 'libre'} ${norm(p.country ?? '')} ${p.dorsal != null ? '#' + p.dorsal : ''}`;
        const m = match(rest, extra);
        if (!m) continue;
        s += m * 0.35;
      }
      s /= words.length;
    }
    if (p.teamId === w.userClubId) s += 3;
    if (w.shortlist?.includes(p.id)) s += 1.5;
    if (p.teamId) s += p.youth ? 0.3 : 1;
    out.push({ p, s });
  }
  return out;
}

export function search(w: World, raw: string, only?: string): { q: string; fuzzy: boolean; groups: HitGroup[] } {
  const q = norm(raw).slice(0, 60);
  const { words, f } = parse(q);
  const all = q.split(' ').filter(Boolean);
  const groups: HitGroup[] = [];
  const max = (k: string, n: number) => (only === k ? 60 : n);
  const add = (key: string, label: string, hits: Hit[], n: number, total = hits.length) => {
    if (!total || (only && only !== key)) return;
    groups.push({ key, label, total, items: hits.slice(0, max(key, n)) });
  };
  if (q.length < 2) return { q, fuzzy: false, groups };

  // ---------- Clubes ----------
  type ClubHit = { id: string; name: string; short: string; color: string; sub: string; to: string; s: number };
  const clubs: ClubHit[] = [];
  const pushClub = (c: Omit<ClubHit, 's'>, city: string, bonus: number) => {
    const s = Math.max(match(all, norm(`${c.name}`)), match(all, norm(c.short)) ? 12 : 0, match(all, norm(`${c.name} ${city}`)) * 0.7);
    if (s) clubs.push({ ...c, s: s + bonus });
  };
  for (const c of Object.values(w.clubs)) pushClub({ id: c.id, name: c.name, short: c.short, color: c.color, sub: `${c.city}, ${defOf(c).name}`, to: 'club/' + c.id }, c.city, c.id === w.userClubId ? 6 : defOf(c).id === userLeague(w) ? 4 : 3);
  for (const c of Object.values(w.foreign?.clubs ?? {})) pushClub({ id: c.id, name: c.name, short: c.short, color: c.color, sub: c.league ? `${c.city}, ${divisionName(c.league)}` : c.country, to: 'club/' + c.id }, c.city ?? c.country, 0);
  for (const c of w.feb?.clubs ?? []) pushClub({ id: 'feb-' + c.short, name: c.name, short: c.short, color: c.color, sub: `${c.city}, Primera FEB`, to: 'clasificacion?liga=feb' }, c.city, 1);
  clubs.sort((a, b) => b.s - a.s);

  // ---------- Jugadores ----------
  const found = playerHits(w, words, f);
  const rated = found.map(x => ({ ...x, k: knownAttrs(w, x.p) }));
  rated.sort((a, b) => b.s - a.s || b.k.sortRating - a.k.sortRating || overall(b.p) - overall(a.p));
  if (!words.length) rated.sort((a, b) => b.k.sortRating - a.k.sortRating);
  const playerHit = (p: PlayerRecord): Hit => {
    const id = p.teamId ?? p.abroad?.clubId;
    const c = id ? clubInfo(w, id) : null;
    return {
      title: p.name, sub: `${POS[p.position]}, ${p.age} años, ${c ? c.name : 'agente libre'}`, to: 'jugador/' + p.id, portrait: portraitUrl(w, p),
      ...(c ? { badge: { short: c.short, color: c.color } } : {}),
      ...(p.injury && p.injury.daysLeft > 0 ? { tag: 'Lesionado' } : p.teamId === w.userClubId ? { tag: p.youth ? 'Tu cantera' : 'Tu equipo' } : w.shortlist?.includes(p.id) ? { tag: 'En seguimiento' } : !id ? { tag: 'Libre' } : p.youth ? { tag: 'Filial' } : {}),
    };
  };
  const players = rated.slice(0, max('jugadores', 7)).map(x => playerHit(x.p));

  const clubHits: Hit[] = clubs.map(c => ({ title: c.name, sub: c.sub, to: c.to, badge: { short: c.short, color: c.color } }));
  // Si se busca un club por su nombre, sale antes que sus jugadores
  const clubFirst = clubs.length > 0 && !Object.keys(f).length && !(rated[0] && match(words, norm(rated[0].p.name)));
  if (clubFirst) add('clubes', 'Clubes', clubHits, 5);
  add('jugadores', 'Jugadores', players, 7, rated.length);
  if (!clubFirst) add('clubes', 'Clubes', clubHits, 4);

  // ---------- Competiciones ----------
  const comps: { name: string; sub: string; to: string; words: string }[] = [
    ...activeLeagues(w).map(id => ({ name: LEAGUES[id].name, sub: id === 'feb' ? 'La segunda división: tabla, playoffs de ascenso y líderes' : 'Clasificación, líderes y playoffs', to: `clasificacion?liga=${id}`, words: LEAGUE_WORDS[id] })),
    ...(w.comps ?? []).map(c => ({ name: c.name, sub: c.stage, to: 'competiciones/' + c.id, words: norm(`${c.name} ${c.short} ${c.id === 'EL' ? 'euroleague' : ''}`) })),
    ...(w.feb && !hasLeague(w, 'feb') ? [{ name: 'Primera FEB', sub: 'La segunda división: tabla y ascensos', to: 'clasificacion?liga=feb', words: 'primera feb leb segunda' }] : []),
  ];
  for (const [id, c] of compIds(w).map(id => [id, compInfo(w, id)] as const)) if (!comps.some(x => x.name === c.name)) comps.push({ name: c.name, sub: 'Todavía no ha empezado', to: 'competiciones', words: norm(`${c.name} ${c.short} ${id}`) });
  add('competiciones', 'Competiciones', comps.filter(c => match(all, `${norm(c.name)} ${c.words}`)).map(c => ({ title: c.name, sub: c.sub, to: c.to })), 4);

  // ---------- Partidos ----------
  const round = /jornada (\d{1,2})/.exec(q);
  const fx = (l: Fixture[]): Hit[] => l.map(x => {
    const h = clubInfo(w, x.homeId), a = clubInfo(w, x.awayId);
    const comp = compOf(x) === 'liga' ? (x.phase === 'playoff' ? 'Playoffs' : `Jornada ${x.round}`) : x.label ?? compInfo(w, compOf(x) as CupId).name;
    return { title: x.result ? `${h.name} ${x.result.home}-${x.result.away} ${a.name}` : `${h.name} – ${a.name}`, sub: `${comp}, ${shortDay(x.date)}`, to: x.result?.gameId ? 'partido/' + x.result.gameId : 'calendario', badge: { short: h.short, color: h.color } };
  });
  if (round) {
    const l = w.fixtures.filter(x => compOf(x) === 'liga' && fixtureLeague(x) === userLeague(w) && x.phase === 'regular' && x.round === Number(round[1]));
    add('partidos', `Jornada ${round[1]}`, fx(l), 9);
  } else if (clubs.length || all.length >= 2) {
    // Dos clubes en la frase: sus enfrentamientos. Uno: su próximo partido contra ti y sus últimos resultados
    const named = (x: string) => new Set([...Object.values(w.clubs), ...Object.values(w.foreign?.clubs ?? {})].filter(c => match([x], norm(`${c.name} ${c.short}`)) >= 9).map(c => c.id));
    const sets = all.map(named).filter(s => s.size > 0 && s.size <= 4);
    let l: Fixture[] = [];
    if (sets.length >= 2) l = w.fixtures.filter(x => (sets[0].has(x.homeId) && sets[1].has(x.awayId)) || (sets[1].has(x.homeId) && sets[0].has(x.awayId)));
    if (!l.length && clubs[0] && w.userClubId && clubs[0].id !== w.userClubId) l = w.fixtures.filter(x => [x.homeId, x.awayId].includes(clubs[0].id) && [x.homeId, x.awayId].includes(w.userClubId!));
    if (!l.length && clubs[0]) l = w.fixtures.filter(x => (x.homeId === clubs[0].id || x.awayId === clubs[0].id) && x.result).slice(-3);
    l.sort((a, b) => Number(!!a.result) - Number(!!b.result) || (a.result ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
    add('partidos', 'Partidos', fx(l), 4);
  }

  // ---------- Personal, mensajes y premios ----------
  const ROLE: Record<string, string> = { assistant: 'Segundo entrenador', fitness: 'Preparador físico', youth: 'Responsable de cantera', doctor: 'Médico' };
  add('personal', 'Cuerpo técnico y ojeadores', [
    ...(w.staff ?? []).filter(s => match(all, norm(`${s.name} ${ROLE[s.role]}`))).map(s => ({ title: s.name, sub: ROLE[s.role], to: 'cuerpo-tecnico' })),
    ...(w.scouts ?? []).filter(s => match(all, norm(`${s.name} ojeador`))).map(s => ({ title: s.name, sub: 'Ojeador', to: 'ojeo' })),
  ], 4);
  if (q.length >= 3) {
    const news = w.news.filter(n => match(all, norm(n.title)) || (all.length > 1 && match(all, norm(`${n.title} ${n.body}`)))).sort((a, b) => b.date.localeCompare(a.date));
    add('mensajes', 'Buzón', news.map(n => ({ title: n.title, sub: `${n.from ?? 'Club'}, ${shortDay(n.date)}`, to: `buzon?msg=${n.id}` })), 4);
    const seasonText = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
    add('premios', 'Premios y palmarés', [
      ...(w.awards ?? []).filter(a => match(all, norm(`${a.label} ${a.name} ${a.season}`))).map(a => ({ title: `${a.label}: ${a.name}`, sub: `Temporada ${seasonText(a.season)}`, to: a.playerId ? 'jugador/' + a.playerId : 'clasificacion' })),
      ...w.champions.filter(c => match(all, norm(`campeon ${LEAGUES[c.league ?? 'acb'].name} ${c.name} ${c.season}`))).map(c => ({ title: `${c.name}, campeón de ${LEAGUES[c.league ?? 'acb'].the}`, sub: `Temporada ${seasonText(c.season)}`, to: 'club/' + c.clubId })),
      ...(w.titles ?? []).filter(t => match(all, norm(`campeon ${wonAs(t).name} ${t.name} ${t.season}`))).map(t => ({ title: `${t.name}, campeón de ${wonAs(t).the}`, sub: `Temporada ${seasonText(t.season)}`, to: 'competiciones/' + t.comp })),
    ], 4);
  }

  // ---------- Secciones y conceptos ----------
  const sections = sectionsOf(w).map(s => ({ s, m: Math.max(match(all, norm(s.title)) * 1.3, match(all, `${norm(s.title)} ${s.words}`)) })).filter(x => x.m).sort((a, b) => b.m - a.m);
  add('secciones', 'Secciones', sections.map(({ s }) => ({ title: s.title, sub: s.sub, to: s.to })), 5);
  add('conceptos', 'Qué significa', glossaryOf(w).filter(([t, , k]) => match(all, `${norm(t)} ${k}`)).map(([title, sub]) => ({ title, sub })), 2);
  // Una sección que se llama justo así va la primera
  const exact = groups.findIndex(g => g.key === 'secciones' && norm(g.items[0].title).startsWith(q) && q.length >= 4);
  if (exact > 0 && !(groups[0].key === 'jugadores' && match(words, norm(groups[0].items[0]?.title ?? '')) >= 11)) groups.unshift(...groups.splice(exact, 1));
  // ---------- Erratas: solo si no se ha encontrado nada, los nombres más parecidos ----------
  let fuzzy = false;
  if (!groups.length && words.length && words.every(x => x.length >= 4)) {
    const close = (text: string) => {
      const d = words.map(x => Math.min(...text.split(' ').map(y => editDistance(x, y))));
      return d.every((v, i) => v <= (words[i].length >= 7 ? 2 : 1)) ? d.reduce((a, b) => a + b, 0) : null;
    };
    const near = Object.values(w.players).flatMap(p => { const d = close(norm(p.name)); return d === null ? [] : [{ p, d }]; })
      .sort((a, b) => a.d - b.d || overall(b.p) - overall(a.p));
    const nearClubs = [...Object.keys(w.clubs), ...Object.keys(w.foreign?.clubs ?? {})].map(id => clubInfo(w, id)).filter(c => close(norm(c.name)) !== null);
    add('clubes', 'Clubes', nearClubs.map(c => ({ title: c.name, sub: c.country ?? (w.clubs[c.id] ? defOf(w.clubs[c.id]).name : ''), to: 'club/' + c.id, badge: { short: c.short, color: c.color } })), 3);
    add('jugadores', 'Jugadores', near.slice(0, 7).map(x => playerHit(x.p)), 7);
    fuzzy = groups.length > 0;
  }
  return { q, fuzzy, groups };
}
