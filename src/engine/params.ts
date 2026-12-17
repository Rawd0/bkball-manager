// Parámetros de ajuste del motor. Son los "mandos" de la calibración:
// se cambian aquí, se ejecuta `npm run calibrate` y se comparan las medias con las reales.

export const PARAMS = {
  // Ritmo
  possessionSeconds: 15.2,     // duración media de una posesión en estático
  paceSpread: 0.30,            // cuánto acelera/frena el deslizador de ritmo
  transitionSeconds: 6.5,      // duración de una posesión en transición
  transitionBase: 0.10,        // probabilidad base de correr tras rebote defensivo
  transitionAfterSteal: 0.55,  // probabilidad de correr tras un robo
  secondChanceSeconds: 6,      // tiempo consumido tras un rebote ofensivo

  // Pérdidas y faltas
  turnoverBase: 0.152,         // por intento de tiro
  stealShareOfTurnovers: 0.50,
  offensiveFoulShare: 0.10,
  nonShootingFoulBase: 0.12,  // falta sin tiro por posesión (entra en bonus a partir de 5 de equipo)
  shootingFoul: { rim: 0.28, post: 0.25, mid: 0.095, three: 0.03 },
  andOneFactor: 0.30,          // probabilidad de anotar la canasta con falta = prob. normal × factor

  // Tiro
  threeShare: 1.12,            // multiplicador global de la frecuencia de triple
  baseMake: { rim: 0.625, post: 0.52, mid: 0.40, three: 0.345 },
  attrSlope: { rim: 0.24, post: 0.22, mid: 0.24, three: 0.26 }, // efecto de (ataque − defensa)/100
  transitionRimBonus: 0.08,
  fatiguePenalty: 0.12,        // pérdida de acierto con energía 0
  blockRate: { rim: 0.047, post: 0.04, mid: 0.014, three: 0.004 },
  assistRate: { rim: 0.64, post: 0.45, mid: 0.53, three: 0.88 },

  // Tiros libres: prob = ftBase + ftSlope × atributo/100
  ftBase: 0.455,
  ftSlope: 0.52,

  // Rebote
  offRebBase: 0.345,
  offRebAfterFt: 0.13,
  putbackShare: 0.45,          // parte de los rebotes ofensivos que acaban en tiro inmediato cerca del aro

  // Cansancio (energía 1 = fresco, 0 = agotado)
  drainPerSecond: 0.00085,
  recoverPerSecond: 0.0016,
  subOutEnergy: 0.76,
  subInEnergy: 0.88,

  // Cohesión del equipo (sistema + química + vestuario): efecto máximo con cohesión 0 o 1
  cohesionNeutral: 0.6,         // cohesión de un equipo normal a mitad de temporada (sin efecto)
  cohesionTurnover: 0.40,      // ±20 % de pérdidas
  cohesionShot: 0.05,          // ±2,5 puntos porcentuales de acierto

  // Faltas personales para ser eliminado (FIBA)
  foulOut: 5,
  teamFoulBonus: 4,            // a partir de la 5ª falta de equipo en el cuarto, tiros libres
};

export type ShotType = 'rim' | 'post' | 'mid' | 'three';
