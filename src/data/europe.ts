// Competiciones europeas 2026-27: participantes reales y grupos del sorteo.
// Fuentes (consultadas el 17 de diciembre de 2026): euroleaguebasketball.net y prensa (Flashscore, Eurohoops)
// para Euroliga y Eurocup; fiba.basketball para la BCL. Ver SOURCES.md.
// Las plantillas reales de Euroliga, Eurocup y BCL están en europe-2026-27/ (ver SOURCES.md).
// El nivel de cada club es un valor de juego aproximado, en la misma escala que los clubes de la liga.

export interface ForeignDef { id: string; name: string; short: string; country: string; color: string; level: number }

const f = (id: string, name: string, short: string, country: string, color: string, level: number): ForeignDef =>
  ({ id: `x-${id}`, name, short, country, color, level });

export const FOREIGN_CLUBS: ForeignDef[] = [
  // Euroliga
  f('oly', 'Olympiacos', 'OLY', 'Grecia', '#c8102e', 70),
  f('pao', 'Panathinaikos', 'PAO', 'Grecia', '#007841', 70),
  f('efs', 'Anadolu Efes', 'EFS', 'Turquía', '#0b2a6f', 67),
  f('fen', 'Fenerbahçe', 'FEN', 'Turquía', '#1b2c5e', 70),
  f('bjk', 'Besiktas', 'BJK', 'Turquía', '#111111', 63),
  f('hta', 'Hapoel Tel Aviv', 'HTA', 'Israel', '#d0021b', 67),
  f('mta', 'Maccabi Tel Aviv', 'MTA', 'Israel', '#f4c300', 65),
  f('mil', 'Olimpia Milano', 'MIL', 'Italia', '#d6001c', 67),
  f('vir', 'Virtus Bolonia', 'VIR', 'Italia', '#111111', 65),
  f('asv', 'ASVEL Villeurbanne', 'ASV', 'Francia', '#1a1a1a', 63),
  f('par', 'Paris Basketball', 'PAR', 'Francia', '#e4002b', 65),
  f('ptz', 'Partizán', 'PTZ', 'Serbia', '#222222', 66),
  f('czv', 'Estrella Roja', 'CZV', 'Serbia', '#d40000', 66),
  f('bay', 'Bayern Múnich', 'BAY', 'Alemania', '#dc052d', 66),
  f('zal', 'Zalgiris Kaunas', 'ZAL', 'Lituania', '#006a44', 67),
  f('dub', 'Dubai Basketball', 'DUB', 'Emiratos Árabes', '#0a1f44', 66),
  // Eurocup
  f('lms', 'Le Mans Sarthe Basket', 'LMS', 'Francia', '#e94e0f', 59),
  f('hmj', 'Hapoel Midtown Jerusalem', 'HMJ', 'Israel', '#d4001a', 61),
  f('olj', 'Cedevita Olimpija Ljubljana', 'OLJ', 'Eslovenia', '#00855a', 61),
  f('tor', 'Baglietto Derthona Tortona', 'TOR', 'Italia', '#0b4ea2', 61),
  f('ari', 'Aris Thessaloniki', 'ARI', 'Grecia', '#f6c700', 60),
  f('ros', 'Rostock Seawolves', 'ROS', 'Alemania', '#0a3a7a', 58),
  f('rig', 'Riga Zelli', 'RZE', 'Letonia', '#8b1d2c', 56),
  f('ttk', 'Turk Telekom Ankara', 'TTK', 'Turquía', '#0b2a6f', 61),
  f('clu', 'U-BT Cluj-Napoca', 'CLU', 'Rumanía', '#e30613', 60),
  f('ven', 'Umana Reyer Venecia', 'VEN', 'Italia', '#8b1538', 62),
  f('mrm', 'Maxima Roma', 'MRM', 'Italia', '#5b2c83', 60),
  f('sia', 'Siauliai Basketball', 'SIA', 'Lituania', '#d71920', 57),
  f('lon', 'London Lions', 'LON', 'Reino Unido', '#1d1d1b', 57),
  f('fra', 'Skyliners Frankfurt', 'FRA', 'Alemania', '#00579c', 58),
  f('jlb', 'JL Bourg-en-Bresse', 'JLB', 'Francia', '#e2001a', 62),
  f('tof', 'Tofas Bursa', 'TOF', 'Turquía', '#003c7d', 61),
  f('bud', 'Budućnost Podgorica', 'BUD', 'Montenegro', '#1e3f8f', 61),
  f('tre', 'Dolomiti Energia Trento', 'TRE', 'Italia', '#003e7e', 61),
  f('nap', 'Napoli Basketball', 'NAP', 'Italia', '#1aa0db', 58),
  f('nep', 'Neptunas Klaipeda', 'NEP', 'Lituania', '#002f6c', 57),
  f('che', 'NINERS Chemnitz', 'CHE', 'Alemania', '#f39200', 59),
  f('wro', 'Śląsk Wrocław', 'WRO', 'Polonia', '#007a3d', 58),
  f('mon', 'AS Monaco', 'MON', 'Mónaco', '#d6001c', 65),
  f('bah', 'Bahçeşehir College', 'BAH', 'Turquía', '#ea5b0c', 61),
  f('ulm', 'ratiopharm Ulm', 'ULM', 'Alemania', '#f28c00', 60),
  f('rom', 'Roma Basketball', 'ROM', 'Italia', '#7b1e26', 58),
  f('pan', 'Lietkabelis Panevėžys', 'LIE', 'Lituania', '#e2001a', 58),
  f('pao2', 'PAOK Thessaloniki', 'PAK', 'Grecia', '#111111', 59),
  f('bos', 'Bosna BH Telecom', 'BOS', 'Bosnia y Herzegovina', '#1e4fa0', 57),
  f('bot', 'Balkan Botevgrad', 'BOT', 'Bulgaria', '#00843d', 55),
  // Basketball Champions League
  f('nan', 'Nanterre 92', 'NAN', 'Francia', '#00539f', 58),
  f('ryt', 'Rytas Vilnius', 'RYT', 'Lituania', '#0057a8', 62),
  f('sab', 'Sabah BC', 'SAB', 'Azerbaiyán', '#c8102e', 56),
  f('tra', 'Trabzonspor', 'TRA', 'Turquía', '#7a1631', 58),
  f('cib', 'Cibona', 'CIB', 'Croacia', '#003da5', 57),
  f('gal', 'Galatasaray', 'GAL', 'Turquía', '#a6192e', 61),
  f('leg', 'Legia Varsovia', 'LEG', 'Polonia', '#007a3d', 57),
  f('sig', 'SIG Strasbourg', 'SIG', 'Francia', '#d0021b', 59),
  f('aek', 'AEK', 'AEK', 'Grecia', '#f5c400', 61),
  f('fal', 'Falco Szombathely', 'FAL', 'Hungría', '#007a33', 56),
  f('ant', 'Antwerp Giants', 'ANT', 'Bélgica', '#e2001a', 56),
  f('vil', 'Salon Vilpas', 'VIP', 'Finlandia', '#004b93', 54),
  f('bam', 'Bamberg Baskets', 'BAM', 'Alemania', '#003a70', 58),
  f('var', 'Pallacanestro Varese', 'VAR', 'Italia', '#e30613', 58),
  f('per', 'Peristeri', 'PER', 'Grecia', '#00329f', 60),
  f('ute', 'Juventus Utena', 'UTE', 'Lituania', '#ffd200', 56),
  f('pdu', 'KVIS Pardubice', 'PDU', 'Chequia', '#e2001a', 55),
  f('reg', 'Pallacanestro Reggiana', 'REG', 'Italia', '#d40000', 59),
  f('cho', 'Cholet Basket', 'CHO', 'Francia', '#e30613', 57),
  f('hol', 'Hapoel Holon', 'HOL', 'Israel', '#fdd700', 60),
  f('spa', 'Spartak Subotica', 'SPA', 'Serbia', '#0b4ea2', 56),
  f('vec', 'RASTA Vechta', 'VEC', 'Alemania', '#f39200', 57),
  f('alb', 'ALBA Berlin', 'ALB', 'Alemania', '#ffd800', 61),
  f('igo', 'Igokea', 'IGO', 'Bosnia y Herzegovina', '#d40000', 57),
  f('sla', 'Slavia Praga', 'SLA', 'Chequia', '#e2001a', 55),
  f('her', 'Bnei Herzliya', 'HER', 'Israel', '#1b75bb', 57),
  f('por', 'FC Porto', 'POR', 'Portugal', '#003da5', 57),
  f('bon', 'Telekom Baskets Bonn', 'BON', 'Alemania', '#e20074', 59),
];

const x = (s: string) => `x-${s}`;

/** Grupos reales 2026-27. Los ids sin "x-" son clubes de la liga española (ids de la base real). */
export const EUROPE_2026: Record<'EL' | 'EC' | 'BCL', { name: string; clubs: string[] }[]> = {
  EL: [{ name: 'Fase regular', clubs: ['rma', 'bar', 'val', 'bkn', ...['oly', 'pao', 'efs', 'fen', 'bjk', 'hta', 'mta', 'mil', 'vir', 'asv', 'par', 'ptz', 'czv', 'bay', 'zal', 'dub'].map(x)] }],
  EC: [
    { name: 'A', clubs: [x('lms'), x('hmj'), 'bur', x('olj'), x('tor'), x('ari'), x('ros'), x('rig')] },
    { name: 'B', clubs: [x('ttk'), x('clu'), 'tfe', x('ven'), x('mrm'), x('sia'), x('lon'), x('fra')] },
    { name: 'C', clubs: [x('jlb'), x('tof'), x('bud'), x('tre'), x('nap'), x('nep'), x('che'), x('wro')] },
    { name: 'D', clubs: [x('bos'), x('bah'), 'man', x('ulm'), x('rom'), x('pan'), x('pao2'), x('bot')] },
  ],
  BCL: [
    { name: 'A', clubs: [x('nan'), x('ryt'), x('sab'), x('tra')] },
    { name: 'B', clubs: [x('cib'), x('gal'), x('leg'), x('sig')] },
    { name: 'C', clubs: [x('aek'), x('fal'), x('ant'), x('vil')] },
    { name: 'D', clubs: [x('bam'), x('var'), x('per'), 'ucm'] },
    { name: 'E', clubs: [x('ute'), x('pdu'), x('reg'), 'uni'] },
    { name: 'F', clubs: [x('cho'), x('hol'), x('spa'), x('vec')] },
    { name: 'G', clubs: [x('alb'), x('igo'), x('sla'), 'bil'] },
    { name: 'H', clubs: ['jov', x('her'), x('por'), x('bon')] },
  ],
};

/**
 * Euroliga desde 2027-28: 24 equipos en dos conferencias, formato aprobado por la ECA el 14 de diciembre de 2026. Los clubes aún no son
 * oficiales (la ECA los decide a principios de 2027): son los doce accionistas, las seis franquicias nuevas y las tres licencias de varios años
 * que da la prensa. Las otras tres plazas son para los dos finalistas de la Eurocup y un invitado. Fuentes en europe-2026-27/SOURCES.md. Lo que
 * pasa cuando acaban las licencias tampoco está decidido: en el juego se reparten otras tres (euroleague.ts).
 */
export const EL_2027 = {
  since: 2027, size: 24,
  franchises: ['rma', 'bar', 'bkn', 'val', ...['oly', 'pao', 'pao2', 'efs', 'fen', 'mil', 'mrm', 'bay', 'asv', 'par', 'zal', 'mta', 'hta', 'dub'].map(x)],
  /** Licencias de tres años: hasta la temporada 2029-30 */
  licences: { clubs: ['ptz', 'czv', 'vir'].map(x), until: 2029, years: 3 },
  /** Llegan desde la Eurocup con una franquicia, y con el dinero para sostenerla */
  newcomers: ['pao2', 'mrm'].map(x),
};
/** ¿Se juega ya la Euroliga de 24 equipos esa temporada? */
export const bigEuroleague = (season: number): boolean => season >= EL_2027.since;

/** Longitud de cada país y, donde hace falta afinar, de la ciudad: de oeste a este se reparten las dos conferencias */
const LON: Record<string, number> = {
  Portugal: -9, España: -3, 'Reino Unido': 0, Francia: 3, Bélgica: 4, Mónaco: 7, Alemania: 8.5, Italia: 12, Chequia: 14.4, Eslovenia: 14.5, Croacia: 16, Hungría: 16.6,
  'Bosnia y Herzegovina': 18, Montenegro: 19.3, Polonia: 19, Serbia: 20.5, Grecia: 23.7, Bulgaria: 23.8, Lituania: 23.9, Letonia: 24.1, Rumanía: 23.6, Finlandia: 24.9, Turquía: 29,
  Israel: 34.8, Azerbaiyán: 49.9, 'Emiratos Árabes': 55.3,
  Milán: 9.2, Cantù: 9.1, Varese: 8.8, Tortona: 8.9, 'Reggio Emilia': 10.6, Verona: 11, Trento: 11.1, Bolonia: 11.3, Treviso: 12.2, Venecia: 12.3, Roma: 12.5, Údine: 13.2, Trieste: 13.8, Nápoles: 14.3, Scafati: 14.5,
  Salónica: 22.9, Ankara: 32.9, Bursa: 29.1, Esmirna: 27.1, Trabzon: 39.7,
};
/** Ciudad de los que no la traen en su ficha y comparten vecino en la Euroliga */
const CITY: Record<string, string> = { 'x-ptz': 'Belgrado', 'x-czv': 'Belgrado', 'x-mta': 'Tel Aviv', 'x-hta': 'Tel Aviv' };
/** Dónde está un club: su ciudad, si se sabe, y su longitud */
export const placeOf = (id: string, country: string | undefined, city: string | undefined): { city: string | null; lon: number } =>
  ({ city: city || CITY[id] || null, lon: LON[city ?? ''] ?? LON[country ?? ''] ?? 15 });
