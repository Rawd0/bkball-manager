// Fechas en formato ISO (AAAA-MM-DD), siempre a mediodía UTC para evitar saltos de horario
export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
