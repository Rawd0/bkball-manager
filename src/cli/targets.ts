// Medias reales por equipo y partido para calibrar el motor.
// Fuente: acb.com, totales oficiales de todos los jugadores de la Liga Endesa 2026-27 hasta la jornada 13
// (235 actuaciones de equipo) y, como referencia, los de 2025-26 de los que siguen en la liga (src/data/acb-2026-27/history.csv).

export interface Target {
  label: string;
  value: number;
  tolerance: number; // diferencia aceptable
}

export const ACB_TARGETS: Record<string, Target> = {
  pts:   { label: 'Puntos',                value: 91.0, tolerance: 2.0 },
  poss:  { label: 'Posesiones',            value: 79.5, tolerance: 1.5 },
  fg3a:  { label: 'Triples intentados',    value: 29.5, tolerance: 1.5 },
  fg3p:  { label: '% triples',             value: 36.1, tolerance: 1.0 },
  fg2a:  { label: 'Tiros de 2 intentados', value: 37.7, tolerance: 1.5 },
  fg2p:  { label: '% tiros de 2',          value: 55.6, tolerance: 1.2 },
  fta:   { label: 'Tiros libres intentados', value: 22.9, tolerance: 1.5 },
  ftp:   { label: '% tiros libres',        value: 76.0, tolerance: 1.5 },
  oreb:  { label: 'Rebotes ofensivos',     value: 10.0, tolerance: 0.8 },
  dreb:  { label: 'Rebotes defensivos',    value: 22.8, tolerance: 1.0 },
  ast:   { label: 'Asistencias',           value: 18.3, tolerance: 1.0 },
  tov:   { label: 'Pérdidas',              value: 12.4, tolerance: 0.8 },
  stl:   { label: 'Robos',                 value: 7.2,  tolerance: 0.6 },
  blk:   { label: 'Tapones',               value: 2.6,  tolerance: 0.4 },
  pf:    { label: 'Faltas',                value: 22.2, tolerance: 1.5 },
};

/**
 * Primera FEB 2026-27 tras 12 jornadas: totales de los jugadores de los 18 clubes (src/data/feb-2026-27/stats.csv), subidos un
 * 3,6 % por lo que hicieron los que ya no están (los equipos suman 80,8 puntos por partido en la clasificación).
 */
export const FEB_TARGETS: Record<string, Target> = {
  pts:   { label: 'Puntos',                value: 80.8, tolerance: 2.0 },
  poss:  { label: 'Posesiones',            value: 75.8, tolerance: 1.5 },
  fg3a:  { label: 'Triples intentados',    value: 27.7, tolerance: 1.5 },
  fg3p:  { label: '% triples',             value: 32.6, tolerance: 1.0 },
  fg2a:  { label: 'Tiros de 2 intentados', value: 36.4, tolerance: 1.5 },
  fg2p:  { label: '% tiros de 2',          value: 51.9, tolerance: 1.2 },
  fta:   { label: 'Tiros libres intentados', value: 22.0, tolerance: 1.5 },
  ftp:   { label: '% tiros libres',        value: 73.1, tolerance: 1.5 },
  oreb:  { label: 'Rebotes ofensivos',     value: 9.9,  tolerance: 0.8 },
  dreb:  { label: 'Rebotes defensivos',    value: 22.7, tolerance: 1.0 },
  ast:   { label: 'Asistencias',           value: 14.7, tolerance: 1.0 },
  tov:   { label: 'Pérdidas',              value: 11.9, tolerance: 0.8 },
  stl:   { label: 'Robos',                 value: 6.5,  tolerance: 0.6 },
  blk:   { label: 'Tapones',               value: 2.0,  tolerance: 0.4 },
  pf:    { label: 'Faltas',                value: 22.1, tolerance: 1.5 },
};

/** Líderes reales (jornada 13 de 2026-27 y temporada 2025-26 completa entre los que siguen en la liga) */
export const REAL_LEADERS: Record<string, string> = {
  pts: '21,5 · 19,4 · 19,2 (25-26: 18,1 · 15,6)', reb: '8,0 · 7,7 · 7,3 (25-26: 6,8 · 6,5)', ast: '7,6 · 7,6 · 6,9 (25-26: 5,9 · 5,5)',
  stl: '2,2 · 1,9 · 1,9', blk: '2,0 · 1,9 · 1,9', tov: '4,6 · 3,8 · 3,8', pir: '22,7 · 21,0 · 20,6', min: '29,3 · 27,2 · 27,2',
};
