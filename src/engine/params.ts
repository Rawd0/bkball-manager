// Parámetros de ajuste del motor. Son los "mandos" de la calibración:
// se cambian aquí, se ejecuta `npm run calibrate` y se comparan las medias con las reales.

/**
 * Versión del motor. Súbela si un cambio hace que el mismo partido (misma semilla) salga distinto: los directos a medias se
 * reconstruyen repitiéndolos desde el principio, y con otro motor cambiaría el marcador, así que se vuelven a empezar.
 */
export const ENGINE_VERSION = 30;

export const PARAMS = {
  // Ritmo
  possessionSeconds: 15.2,     // duración media de una posesión en estático
  paceSpread: 0.30,            // cuánto acelera/frena el deslizador de ritmo
  transitionSeconds: 6.5,      // duración de una posesión en transición
  transitionBase: 0.10,        // probabilidad base de correr tras rebote defensivo
  // Variación sobre el balance neutro tras un tiro de campo. Se modula por el ritmo del rival.
  retreatDiscount: 0.07,
  crashExposure: 0.24,
  transitionAfterSteal: 0.55,  // probabilidad de correr tras un robo
  secondChanceSeconds: 6,      // tiempo consumido tras un rebote ofensivo

  // Pérdidas y faltas
  turnoverBase: 0.155,         // por intento de tiro
  stealShareOfTurnovers: 0.585,
  offensiveFoulShare: 0.10,
  nonShootingFoulBase: 0.162,  // falta sin tiro por posesión (entra en bonus a partir de 5 de equipo)
  shootingFoul: { rim: 0.20, post: 0.175, mid: 0.07, three: 0.02 },
  andOneFactor: 0.30,          // probabilidad de anotar la canasta con falta = prob. normal × factor

  // Tiro
  threeShare: 1.12,            // multiplicador global de la frecuencia de triple
  baseMake: { rim: 0.633, post: 0.537, mid: 0.404, three: 0.341 },
  attrSlope: { rim: 0.24, post: 0.22, mid: 0.24, three: 0.26 }, // efecto de (ataque − defensa)/100
  transitionRimBonus: 0.08,
  sizeFinish: 0.27,            // cuánto ayuda acabar por encima del aro
  fatiguePenalty: 0.12,        // acierto que se pierde al bajar de fresco a agotado (0.965: lo normal al entrar en pista)
  blockRate: { rim: 0.088, post: 0.075, mid: 0.026, three: 0.007 },
  assistRate: { rim: 0.555, post: 0.39, mid: 0.44, three: 0.78 },

  // Tiros libres: prob = ftBase + ftSlope × atributo/100
  ftBase: 0.462,
  ftSlope: 0.52,

  // Reparto entre los cinco: cuanto más alto el exponente, más se concentra en los mejores
  usageShape: 1.08,            // quién termina las jugadas según su tendencia
  aptitudeShape: 1.1,          // y según lo bueno que es para cada sistema
  assistShape: 2.45,
  handlerLoses: 3.5,           // peso extra de quien lleva el balón al repartir las pérdidas
  screenLoses: 1.4,            // las faltas en ataque y los bloqueos ilegales caen sobre todo en el pívot
  foulTouchShape: 0.14,        // cuánto cuenta tener el balón para que te hagan falta sin tiro
  offRebShape: 1.35,
  defRebShape: 1.1,
  threeShift: 0.12,               // ajuste general de la frecuencia de triple (en log-odds)
  /** Diferencia típica entre el defensor del tirador y la media de sus compañeros */
  helpOffset: { rim: 0, post: 18, mid: 6, three: 6 },

  // Factor cancha e inercia
  homeShot: 0.0068,            // acierto que gana el local (y pierde el visitante) con el factor cancha normal
  momentumShot: 0.028,         // acierto con la inercia al máximo
  momentumDecay: 0.94,
  leadShot: 0.0013,            // acierto que pierde quien va ganando, por punto de ventaja (y gana quien va perdiendo)

  // Rebote
  offRebBase: 0.36,
  offRebAfterFt: 0.13,
  teamRebound: 0.135,          // rechaces que se van fuera: rebote de equipo
  putbackShare: 0.45,          // parte de los rebotes ofensivos que acaban en tiro inmediato cerca del aro

  // Cansancio (energía 1 = fresco, 0 = agotado)
  drainPerSecond: 0.00085,
  recoverPerSecond: 0.0009,    // en el banquillo: de 60 a 80 en unos cuatro minutos
  wearPerMinute: 0.006,        // cada minuto jugado baja el tope al que se puede volver: con 25, nadie está fresco del todo

  // Cohesión del equipo (sistema + química + vestuario): efecto máximo con cohesión 0 o 1
  cohesionNeutral: 0.6,         // cohesión de un equipo normal a mitad de temporada (sin efecto)
  cohesionTurnover: 0.40,      // ±20 % de pérdidas
  cohesionShot: 0.05,          // ±2,5 puntos porcentuales de acierto

  // Faltas personales para ser eliminado (FIBA)
  foulOut: 5,
  teamFoulBonus: 4,            // a partir de la 5ª falta de equipo en el cuarto, tiros libres
};

export type { ShotType } from './types.js';
