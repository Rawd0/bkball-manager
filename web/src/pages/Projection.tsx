import { longDate, type PlayerDetail } from '../api';
import './Projection.css';

const DIR = { '1': 'Al alza', '0': 'Sin cambios', '-1': 'A la baja' } as const;

/** Hasta dónde puede llegar, según el cuerpo técnico, y cómo ha ido cambiando esa idea */
export function Projection({ o, name }: { o: NonNullable<PlayerDetail['outlook']>; name: string }) {
  const pct = (v: number) => (100 * v) / 20, range = o.lo === o.hi ? String(o.lo) : `${o.lo}-${o.hi}`, open = o.label !== 'Ha tocado techo';
  return (
    <section className="panel pj">
      <div className="row-between"><h2>Proyección</h2><strong>{o.label}</strong></div>
      {open && (
        <>
          <div className="pj-bar" role="img" aria-label={`${name}: media actual ${o.now}. Techo estimado: ${range}, sobre 20.`}>
            <i className="pj-now" style={{ width: pct(o.now) + '%' }} />
            <i className="pj-range" style={{ left: pct(Math.max(o.now, o.lo - 0.5)) + '%', width: Math.max(2, pct(Math.min(20, o.hi + 0.5)) - pct(Math.max(o.now, o.lo - 0.5))) + '%' }} />
          </div>
          <p>Ahora, <b>{o.now}</b>. Techo estimado, <b>{range}</b>.</p>
        </>
      )}
      {o.changes.length > 0 && (
        <ol className="pj-log">
          {o.changes.slice(0, 5).map(c => (
            <li key={c.date} className={c.dir > 0 ? 'up' : c.dir < 0 ? 'down' : ''}>
              <time dateTime={c.date}>{longDate(c.date)}</time>
              <span><b>{DIR[`${c.dir}`]}.</b> {c.why[0].toUpperCase() + c.why.slice(1)}{c.from !== c.to && `. De ${c.from} a ${c.to}`}.</span>
            </li>
          ))}
        </ol>
      )}
      <p className="muted small">{o.closed ? 'A partir de los 26 años ya no se revisa.' : 'Se revisa en enero y al acabar la temporada, hasta los 25 años. Cuentan su rendimiento para su nivel, los minutos, las lesiones y el trabajo diario.'}
        {open && (o.mine ? ' La horquilla se estrecha con la edad y con mejores técnicos.' : ' La horquilla se estrecha con la edad y si le ojeas más.')}</p>
    </section>
  );
}
