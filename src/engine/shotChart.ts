// Carta de tiro: zonas, puntos en la zona y sitio de cada marca. Lo usan la ficha del partido y el directo.

/** Un tiro: metros desde el centro del aro (x) y desde la línea de fondo (y), 2 o 3 puntos y si entró */
export interface ChartShot { x: number; y: number; v: 2 | 3; m: 0 | 1 }
export type ShotZone = 'rim' | 'mid' | 'corner' | 'wing' | 'top';

/** La zona pintada mide 4,9 × 5,8 m */
export function zoneOf(s: ChartShot): ShotZone {
  if (s.v === 2) return Math.abs(s.x) <= 2.45 && s.y <= 5.8 ? 'rim' : 'mid';
  if (s.y < 2.99) return 'corner';
  return Math.abs(s.x) > 3.4 ? 'wing' : 'top';
}

/** Puntos en la zona, contados sobre la propia carta para que las dos cosas digan lo mismo */
export const paintPoints = (shots: ChartShot[]): number => shots.filter(s => s.m && zoneOf(s) === 'rim').length * 2;

/** Distancia entre marcas para que se vean todas */
export const MARK_GAP = 0.44;
/**
 * Sitio donde se dibuja cada tiro. Los que caen encima de otro se apartan lo justo, sin cambiar de zona, para que en la carta se puedan contar
 * todos. Los primeros no se mueven cuando llegan más, así que en el directo las marcas no bailan
 */
export function spreadShots<T extends ChartShot>(shots: T[]): (T & { px: number; py: number })[] {
  const out: (T & { px: number; py: number })[] = [];
  for (const s of shots) {
    const zone = zoneOf(s), free = (x: number, y: number) => Math.abs(x) <= 7.25 && y >= 0.25 && y <= 10.75 && zoneOf({ ...s, x, y }) === zone && out.every(o => Math.hypot(o.px - x, o.py - y) >= MARK_GAP);
    let at: [number, number] = [s.x, s.y];
    search: for (let r = 0; r <= 3; r += 0.11) for (let k = 0, n = r ? Math.ceil(r * 40) : 1; k < n; k++) {
      const a = (k / n) * 2 * Math.PI, x = s.x + Math.cos(a) * r, y = s.y + Math.sin(a) * r;
      if (free(x, y)) { at = [x, y]; break search; }
    }
    out.push({ ...s, px: at[0], py: at[1] });
  }
  return out;
}
