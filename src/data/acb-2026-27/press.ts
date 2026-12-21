// Ajustes de atributos a partir de la prensa (temporada 2026-27).
// Reglas del documento de diseño: solo atributos poco visibles en las estadísticas, como mucho ±2 en la escala 1–20
// y al menos tres fuentes de medios distintos. No se aplican solos: se revisan uno a uno en el editor de bases.
import type { Attributes } from '../../engine/types.js';

/** Atributos que las estadísticas miden mal y donde la prensa aporta algo */
export const PRESS_ATTRS = ['perimeterDef', 'interiorDef', 'iq', 'clutch', 'vision'] as const satisfies readonly (keyof Attributes)[];
export type PressAttr = (typeof PRESS_ATTRS)[number];
export const PRESS_MAX_DELTA = 2;
export const PRESS_MIN_SOURCES = 3;

export interface PressSource { outlet: string; title: string; url: string; date?: string }
export interface PressAdjustment {
  playerId: string;
  /** Nombre real, para comprobar que la base es la misma (las bases con nombres regenerados conservan los ids) */
  playerName: string;
  attr: PressAttr;
  /** En la escala 1–20 */
  delta: number;
  /** Por qué, en una frase */
  summary: string;
  sources: PressSource[];
}

export const PRESS_ADJUSTMENTS: PressAdjustment[] = [
  {
    playerId: 'r12', playerName: 'Edy Tavares', attr: 'interiorDef', delta: 2,
    summary: 'Único ganador del premio al mejor defensor de la Liga Endesa desde que existe (seis temporadas seguidas, la última en 2025-26) y tres veces mejor defensor de la Euroliga.',
    sources: [
      { outlet: 'Real Madrid', title: 'Tavares, mejor defensor de la Liga por sexto año seguido', url: 'https://www.realmadrid.com/es-ES/noticias/baloncesto/primer-equipo/actualidad/tavares-mejor-defensor-de-la-liga-por-sexto-ano-seguido-02-06-2026', date: '2026-06-02' },
      { outlet: 'EuroLeague', title: "Real's Tavares repeats as EuroLeague Best Defender", url: 'https://www.euroleaguebasketball.net/euroleague/news/reals-tavares-repeats-as-euroleague-best-defender' },
      { outlet: 'Eurohoops', title: 'Edy Tavares named 2023 EuroLeague Best Defender; wins award for third time', url: 'https://eurohoops.net/en/euroleague/1502390/edy-tavares-named-2023-euroleague-best-defender-wins-award-for-third-time', date: '2023-05-13' },
    ],
  },
  {
    playerId: 'r13', playerName: 'Sergio Llull', attr: 'clutch', delta: 2,
    summary: 'Historial de canastas decisivas en el último segundo: la de la final de la Euroliga de 2023, el triple desde su campo en Valencia y, con 38 años, la ganadora en Tenerife en diciembre de 2025.',
    sources: [
      { outlet: 'La Patilla (EFE)', title: 'Real Madrid conquistó su undécima Euroliga con un final dramático', url: 'https://lapatilla.com/2023/05/21/real-madrid-conquisto-su-undecima-euroliga-con-un-final-dramatico/', date: '2023-05-21' },
      { outlet: 'ESdiario', title: 'Llull rescata al Real Madrid en Tenerife con una canasta sobre la bocina', url: 'https://www.esdiario.com/deportes/251207/174136/llull-rescata-real-madrid-tenerife_amp.html', date: '2025-12-07' },
      { outlet: 'Flashscore (Soccerway)', title: 'Llull vuelve a obrar un milagro y da la victoria al Madrid en Tenerife sobre la bocina', url: 'https://es.soccerway.com/noticias/baloncesto-liga-endesa-llull-vuelve-a-obrar-un-milagro-y-da-la-victoria-al-madrid-en-tenerife-sobre-la-bocina/6TN4Bk6k', date: '2025-12-07' },
      { outlet: 'Menorca Es Diari', title: 'Los sueños se cumplen', url: 'https://www.menorca.info/deportes/baloncesto/2016/03/01/1512554/suenos-cumplen.html', date: '2016-03-01' },
    ],
  },
  {
    playerId: 'r56', playerName: 'Alberto Díaz', attr: 'perimeterDef', delta: 2,
    summary: 'Segundo en la votación al mejor defensor de la Liga Endesa en 2023-24 y 2024-25, elegido mejor base defensivo de la BCL y destacado por una presión que no recogen las estadísticas.',
    sources: [
      { outlet: 'Real Madrid', title: 'Tavares, recibió el trofeo al mejor defensor de la Liga 2024/25', url: 'https://www.realmadrid.com/es-ES/noticias/baloncesto/primer-equipo/actualidad/tavares-elegido-mejor-defensor-de-la-liga-2024-25-23-05-2025', date: '2025-05-23' },
      { outlet: 'Unicaja Baloncesto', title: 'Alberto Díaz, the best defensive point guard in the BCL', url: 'https://www.unicajabaloncesto.com/en/news/show/id/169236/title/alberto-diaz-the-best-defensive-point-guard-in-the-bcl.html' },
      { outlet: 'Flashscore (Diretta)', title: 'Alberto Díaz sufre una fractura del tabique nasal y jugará con una máscara', url: 'https://www.diretta.it/news/alberto-diaz-sufre-una-fractura-del-tabique-nasal-y-jugara-con-una-mascara/SQWOL2up/' },
      { outlet: 'Universidad Isabel I', title: 'Alberto Díaz besando la Copa del Rey 2025', url: 'https://www.ui1.es/node/15348', date: '2025-02-17' },
    ],
  },
  {
    playerId: 'r36', playerName: 'Kameron Taylor', attr: 'perimeterDef', delta: 1,
    summary: 'En el podio del mejor defensor de la Liga Endesa tres temporadas seguidas (2023-24, 2024-25 y 2025-26) y entre los diez mejores en rating defensivo.',
    sources: [
      { outlet: 'Real Madrid', title: 'Tavares recibió el trofeo al mejor defensor de la Liga 2025/26', url: 'https://www.realmadrid.com/es-ES/noticias/baloncesto/primer-equipo/actualidad/tavares-recibio-el-trofeo-al-mejor-defensor-de-la-liga-2025-26-06-06-2026', date: '2026-06-06' },
      { outlet: 'Unicaja Baloncesto', title: 'Alberto Díaz and Kameron Taylor, once again on the podium for the best defenders in the Liga Endesa', url: 'https://www.unicajabaloncesto.com/en/news/show/id/253584/title/alberto-diaz-and-kameron-taylor-once-again-on-the-podium-for-the-best-defenders-in-the-liga-endesa.html' },
      { outlet: 'Valencia Basket', title: 'Kameron Taylor completes his signing with Valencia Basket', url: 'https://www.valenciabasket.com/en/kameron-taylor-completes-his-signing-with-valencia-basket', date: '2025-08-19' },
    ],
  },
];

/** Comprueba las reglas de un ajuste; devuelve el problema o null */
export function pressRuleError(a: PressAdjustment): string | null {
  if (!(PRESS_ATTRS as readonly string[]).includes(a.attr)) return `${a.playerName}: ${a.attr} no es un atributo ajustable por prensa`;
  if (!Number.isInteger(a.delta) || a.delta === 0 || Math.abs(a.delta) > PRESS_MAX_DELTA) return `${a.playerName}: el ajuste debe ser de ±1 o ±2`;
  const outlets = new Set(a.sources.map(s => new URL(s.url).hostname.replace(/^(www|es|en)\./, '')));
  if (outlets.size < PRESS_MIN_SOURCES) return `${a.playerName}: hacen falta ${PRESS_MIN_SOURCES} medios distintos (tiene ${outlets.size})`;
  return null;
}
