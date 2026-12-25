// Fechas en formato ISO (AAAA-MM-DD), siempre a mediodía UTC para evitar saltos de horario
export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** 0 domingo … 6 sábado */
export const weekday = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();
/** Primer día de la semana indicado en o después de la fecha */
export const onOrAfter = (d: string, wd: number) => addDays(d, (wd - weekday(d) + 7) % 7);
