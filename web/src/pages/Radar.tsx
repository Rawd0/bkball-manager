import './Radar.css';

export interface Axis { key: string; label: string; value: number; avg?: number }

/** Perfil en seis ejes (1–20). Hasta dos jugadores, o un jugador frente a la media de su puesto */
export function Radar({ axes, name, other, otherName, color = 'var(--club)', max = 20 }: { axes: Axis[]; name: string; other?: Axis[]; otherName?: string; color?: string; max?: number }) {
  const R = 74, C = 160, H = 212, CY = 106;
  const n = axes.length;
  const pt = (i: number, v: number): [number, number] => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2, r = (Math.max(0, Math.min(max, v)) / max) * R;
    return [C + Math.cos(a) * r, CY + Math.sin(a) * r];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).map(x => x.toFixed(1)).join(',')).join(' ');
  const second = other ? other.map(a => a.value) : axes.every(a => a.avg != null) ? axes.map(a => a.avg!) : null;
  const label = otherName ?? 'Media de su puesto en la liga';
  return (
    <figure className="radar">
      <svg viewBox={`0 0 ${C * 2} ${H}`} role="img" aria-label={`Perfil de ${name}: ${axes.map(a => `${a.label} ${String(a.value).replace('.', ',')}`).join(', ')}.`}>
        {[5, 10, 15, 20].map(v => <polygon key={v} points={poly(axes.map(() => v))} className="rd-grid" />)}
        {axes.map((a, i) => { const [x, y] = pt(i, max); return <line key={a.key} x1={C} y1={CY} x2={x} y2={y} className="rd-grid" />; })}
        <polygon points={poly(axes.map(a => a.value))} style={{ fill: color, stroke: color }} className="rd-a" />
        {second && <polygon points={poly(second)} className="rd-b" />}
        {axes.map((a, i) => { const [x, y] = pt(i, a.value); return <circle key={a.key} cx={x} cy={y} r={4} style={{ fill: color }} className="rd-dot"><title>{`${a.label}: ${String(a.value).replace('.', ',')}${second ? ` (${label.toLowerCase()}: ${String(second[i]).replace('.', ',')})` : ''}`}</title></circle>; })}
        {axes.map((a, i) => {
          const ang = -Math.PI / 2 + (i / n) * Math.PI * 2, x = C + Math.cos(ang) * (R + 12), y = CY + Math.sin(ang) * (R + 14);
          const anchor = Math.abs(Math.cos(ang)) < 0.2 ? 'middle' : Math.cos(ang) > 0 ? 'start' : 'end';
          return <text key={a.key} x={x} y={y + 4} textAnchor={anchor}>{a.label}<tspan className="rd-v" dx="4">{String(Math.round(a.value * 10) / 10).replace('.', ',')}</tspan></text>;
        })}
      </svg>
      {second && <figcaption><span><i style={{ background: color }} />{name}</span><span><i className="b" />{label}</span></figcaption>}
    </figure>
  );
}
