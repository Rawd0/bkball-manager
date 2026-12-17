// Medias reales por equipo y partido para calibrar el motor.
// Fuente: tablas de estadísticas de equipo de acb.com (temporada sin confirmar en la página).
// Pendiente: verificar con las tablas oficiales de 2025-26 y añadir la Euroliga.

export interface Target {
  label: string;
  value: number;
  tolerance: number; // diferencia aceptable
  verified: boolean;
}

export const ACB_TARGETS: Record<string, Target> = {
  pts:   { label: 'Puntos',                value: 86.4, tolerance: 2.0, verified: false },
  poss:  { label: 'Posesiones',            value: 75.5, tolerance: 2.5, verified: false },
  fg3a:  { label: 'Triples intentados',    value: 27.1, tolerance: 1.5, verified: false },
  fg3p:  { label: '% triples',             value: 34.1, tolerance: 1.5, verified: false },
  fg2a:  { label: 'Tiros de 2 intentados', value: 37.4, tolerance: 2.0, verified: false },
  fg2p:  { label: '% tiros de 2',          value: 53.6, tolerance: 1.5, verified: false },
  fta:   { label: 'Tiros libres intentados', value: 24.5, tolerance: 2.5, verified: false },
  ftp:   { label: '% tiros libres',        value: 75.9, tolerance: 2.0, verified: false },
  oreb:  { label: 'Rebotes ofensivos',     value: 11.1, tolerance: 1.0, verified: false },
  dreb:  { label: 'Rebotes defensivos',    value: 25.0, tolerance: 1.5, verified: false },
  ast:   { label: 'Asistencias',           value: 17.4, tolerance: 1.5, verified: false },
  // Sin dato fiable todavía: referencia orientativa
  tov:   { label: 'Pérdidas (orientativo)', value: 12.5, tolerance: 2.0, verified: false },
  stl:   { label: 'Robos (orientativo)',    value: 6.5,  tolerance: 1.5, verified: false },
  blk:   { label: 'Tapones (orientativo)',  value: 2.5,  tolerance: 1.0, verified: false },
  pf:    { label: 'Faltas (orientativo)',   value: 20.0, tolerance: 2.5, verified: false },
};
