import './Team.css';
import { Programs } from './Conversion';
import { useState } from 'react';
import { api, compShort, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Attr, Condition, Loading, Shape, useLoad, useSort } from './shared';

interface Delta { key: string; label: string; d: number }
interface TrainingPlayer extends PlayerRow {
  potential: string; seasonChange: number | null;
  plan: { focus: string | null; load: string };
  gains: Delta[]; losses: Delta[];
  fam: number; famLabel: string; newcomer: boolean;
}
interface DayPlan { session: string; intensity: string }
interface WeekDayView {
  date: string; past: boolean; today: boolean; plan: DayPlan;
  match: { rival: string; home: boolean; comp: string } | null;
  actual: { session: string; intensity: string; auto: boolean } | null;
}
interface TrainingView {
  week: WeekDayView[];
  templates: { id: string; name: string; days: DayPlan[]; builtin: boolean }[];
  maxTemplates: number;
  sessions: { key: string; label: string; text: string }[];
  intensities: { key: string; label: string }[];
  prep: { date: string; level: number } | null;
  systems: { id: string; name: string; active: boolean; familiarity: number }[];
  programs: Parameters<typeof Programs>[0]['list']; maxPrograms: number;
  team: { focus: string; intensity: string };
  focusOptions: { key: string; label: string; text: string; attrs: string[] }[];
  intensityOptions: { key: string; label: string }[];
  loadOptions: { key: string; label: string; text: string }[];
  factors: { facilities: number; assistant: number; fitness: number; doctor: number };
  players: TrainingPlayer[];
}

const INTENSITY_TEXT: Record<string, string> = {
  suave: 'Progresión más lenta, pero el equipo llega más fresco y se lesiona menos.',
  normal: 'El punto medio.',
  intensa: 'Más progresión, pero se recupera peor el cansancio y hay más lesiones: cuidado con el doble calendario.',
};

const DOW = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Plan semanal: una tarjeta por día con la sesión y la intensidad; los días de partido no hay sesión */
function WeekPlanner({ data, busy, put }: { data: TrainingView; busy: boolean; put: (body: unknown, ok: string) => void }) {
  const { state } = useGame();
  const [tpl, setTpl] = useState('');
  const label = (k: string) => data.sessions.find(s => s.key === k)?.label ?? k;
  const setDay = (i: number, patch: Partial<DayPlan>) => {
    const week = data.week.map(d => d.plan);
    week[i] = { ...week[i], ...patch };
    put({ week }, `${DOW[i]}: ${label(week[i].session).toLowerCase()}${week[i].session !== 'auto' && week[i].session !== 'descanso' ? `, ${week[i].intensity}` : ''}.`);
  };
  const own = data.templates.filter(t => !t.builtin);
  return (
    <section className="panel tr-week">
      <div className="row-between">
        <h2>Plan semanal</h2>
        {data.prep && <span className="tr-prep">Partido preparado al {data.prep.level} %</span>}
      </div>
      <p className="muted small">El plan se repite cada semana. Los días de partido no hay sesión. Debajo de cada día ves lo que se hará de verdad esta semana.</p>
      <ol className="tr-days">
        {data.week.map((d, i) => {
          const s = data.sessions.find(x => x.key === d.plan.session);
          return (
            <li key={d.date} className={(d.today ? 'today ' : '') + (d.past ? 'past ' : '') + (d.match ? 'match' : '')}>
              <div className="tr-dayhead">
                <b>{DOW[i]}</b><small>{Number(d.date.slice(8, 10))}</small>
              </div>
              {d.match ? (
                <div className="tr-matchday">
                  <span className={'chip c-' + d.match.comp}>{compShort(d.match.comp, state.country)}</span>
                  <strong>{d.match.home ? 'vs' : 'en'} {d.match.rival}</strong>
                  <small className="muted">Día de partido</small>
                </div>
              ) : (
                <>
                  <label className="tr-sel">
                    <span className="sr-only">Sesión del {DOW[i].toLowerCase()}</span>
                    <select value={d.plan.session} disabled={busy} title={s?.text} onChange={e => setDay(i, { session: e.target.value })}>
                      {data.sessions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </label>
                  {d.plan.session !== 'auto' && d.plan.session !== 'descanso' && (
                    <div className="tr-int" role="radiogroup" aria-label={`Intensidad del ${DOW[i].toLowerCase()}`}>
                      {data.intensities.map(o => (
                        <button key={o.key} role="radio" aria-checked={d.plan.intensity === o.key} disabled={busy}
                          className={d.plan.intensity === o.key ? 'on' : ''} onClick={() => setDay(i, { intensity: o.key })}>{o.label}</button>
                      ))}
                    </div>
                  )}
                  {d.actual && d.plan.session === 'auto' && <small className="tr-actual">Hará: {label(d.actual.session).toLowerCase()}</small>}
                </>
              )}
            </li>
          );
        })}
      </ol>
      <div className="tr-templates">
        <label className="field">
          <span>Plantillas</span>
          <select value={tpl} onChange={e => setTpl(e.target.value)}>
            <option value="">Elige una plantilla</option>
            <optgroup label="De serie">{data.templates.filter(t => t.builtin).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
            {own.length > 0 && <optgroup label="Tuyas">{own.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
          </select>
        </label>
        <button className="btn" disabled={!tpl || busy} onClick={() => { put({ applyTemplate: tpl }, 'Plantilla aplicada al plan semanal.'); setTpl(''); }}>Aplicar</button>
        {own.some(t => t.id === tpl) && (
          <button className="link danger" onClick={() => { if (confirm('¿Borrar esta plantilla?')) { put({ deleteTemplate: tpl }, 'Plantilla borrada.'); setTpl(''); } }}>Borrar</button>
        )}
        <button className="btn" disabled={busy || own.length >= data.maxTemplates} onClick={() => {
          const name = prompt('Nombre de la plantilla (si ya existe, se sobrescribe):', '');
          if (name) put({ saveTemplate: name }, `Plan guardado como «${name.trim()}».`);
        }}>Guardar el plan como plantilla</button>
      </div>
    </section>
  );
}

const qText = (q: number) => (q >= 16 ? 'excelente' : q >= 12 ? 'bueno' : q >= 8 ? 'correcto' : q > 0 ? 'flojo' : 'sin nadie');
const sign = (d: number) => (d > 0 ? '+' : '') + d.toFixed(1).replace('.', ',');

export function Training() {
  const { saveId, state, notify } = useGame();
  const { data, error, reload } = useLoad<TrainingView>(`/api/saves/${saveId}/training`, [state.date]);
  const ts = useSort(data?.players ?? []);
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;

  const put = async (body: unknown, ok: string) => {
    setBusy(true);
    try { await api.put(`/api/saves/${saveId}/training`, body); notify(ok); reload(); }
    catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };
  const teamFocus = data.focusOptions.find(o => o.key === data.team.focus);
  const f = data.factors;
  const custom = data.players.filter(p => p.plan.focus || p.plan.load !== 'normal').length;

  return (
    <div className="training">
      <div className="page-head">
        <h1>Entrenamiento</h1>
          <strong>{custom} de {data.players.length} con plan individual</strong>
        <p className="muted">Lo que se trabaja cada día decide cómo evoluciona cada jugador mes a mes, cómo llega el equipo a los partidos y cuánto domina sus sistemas. Los cambios se notan desde el próximo día.</p>
      </div>

      <WeekPlanner data={data} busy={busy} put={put} />

      <div className="tr-top">
        <section className="panel">
          <h2>Días automáticos</h2>
          <p className="muted small">Lo que se entrena los días «automáticos» que no son de recuperación, preparación ni descanso.</p>
          <h3 className="sub">Enfoque general</h3>
          <div className="tr-focus" role="radiogroup" aria-label="Enfoque del equipo">
            {data.focusOptions.map(o => (
              <button key={o.key} role="radio" aria-checked={data.team.focus === o.key} disabled={busy}
                className={'tr-chip' + (data.team.focus === o.key ? ' on' : '')}
                onClick={() => put({ focus: o.key }, `Enfoque del equipo: ${o.label.toLowerCase()}.`)}>
                {o.label}
              </button>
            ))}
          </div>
          {teamFocus && <p className="tr-explain">{teamFocus.text}{teamFocus.attrs.length > 0 && <> Mejoran un 50 % más: {teamFocus.attrs.join(', ').toLowerCase()}; el resto, algo menos.</>}</p>}
          <h3 className="sub">Intensidad</h3>
          <div className="tr-focus" role="radiogroup" aria-label="Intensidad">
            {data.intensityOptions.map(o => (
              <button key={o.key} role="radio" aria-checked={data.team.intensity === o.key} disabled={busy}
                className={'tr-chip' + (data.team.intensity === o.key ? ' on' : '')}
                onClick={() => put({ intensity: o.key }, `Intensidad: ${o.label.toLowerCase()}.`)}>
                {o.label}
              </button>
            ))}
          </div>
          <p className="tr-explain">{INTENSITY_TEXT[data.team.intensity]}</p>
          <h3 className="sub">Dominio de los sistemas</h3>
          <ul className="tr-sys">
            {data.systems.map(s => (
              <li key={s.id}><span>{s.name}{s.active && <small className="muted"> (activo)</small>}</span>
                <span className="know-bar"><i style={{ width: s.familiarity + '%' }} /></span><b>{s.familiarity}</b></li>
            ))}
          </ul>
          <p className="muted small">Se aprende con las sesiones de táctica (todos los sistemas) y de preparación de partido (el activo), y jugando. Los fichajes llegan sin conocerlos. <a href="#/tactica">Ir a Táctica</a>.</p>
        </section>

        <section className="panel">
          <h2>Qué influye</h2>
          <dl className="tr-factors">
            <div><dt>Ciudad deportiva</dt><dd>Nivel {f.facilities} de 5</dd></div>
            <div><dt>Segundo entrenador</dt><dd>{f.assistant}/20, {qText(f.assistant)}</dd></div>
            <div><dt>Preparador físico</dt><dd>{f.fitness}/20, {qText(f.fitness)}</dd></div>
            <div><dt>Médico</dt><dd>{f.doctor}/20, {qText(f.doctor)}</dd></div>
          </dl>
          <p className="muted small">La ciudad deportiva y el segundo entrenador aceleran la progresión; el preparador físico, la recuperación; el médico reduce las lesiones. Hasta los 25 años, la proyección se revisa en enero y al acabar la temporada. Los jóvenes que juegan minutos progresan más; a partir de los 30, el físico empieza a bajar.</p>
          <p className="small">Para mejorarlos: <a href="#/cuerpo-tecnico">contrata técnicos</a> o <a href="#/instalaciones">amplía la ciudad deportiva</a>.</p>
        </section>
      </div>

      <Programs list={data.programs} max={data.maxPrograms} />

      <section className="panel">
        <div className="row-between">
          <h2>Planes individuales</h2>
          <span className="muted small">{custom ? `${custom} con plan propio` : 'Todos siguen el plan del equipo'}</span>
        </div>
        <p className="muted small">
          Un enfoque propio sustituye al del equipo para ese jugador. {data.loadOptions.filter(o => o.key !== 'normal').map(o => `${o.label}: ${o.text.charAt(0).toLowerCase() + o.text.slice(1)}`).join(' ')}
        </p>
        <div className="scroll">
          <table className="grid tr-table">
            <thead>
              <tr>
                {ts.th('Jugador', 'name', p => p.name, 'l')}{ts.th('Edad', 'age', p => p.age)}{ts.th('Media', 'rating', p => (p.rating == null ? null : Array.isArray(p.rating) ? (p.rating[0] + p.rating[1]) / 2 : p.rating), '')}{ts.th('Frescura', 'cond', p => p.condition, 'l')}{ts.th('Forma física', 'shape', p => p.shape, 'l')}
                {ts.th('Sistema', 'fam', p => p.fam, 'l', 'Dominio del sistema')}<th className="l">Enfoque</th><th className="l">Carga</th>{ts.th('Esta temporada', 'evo', p => p.seasonChange, 'l')}
              </tr>
            </thead>
            <tbody>
              {ts.rows.map(p => (
                <tr key={p.id} className={p.plan.focus || p.plan.load !== 'normal' ? 'custom' : ''}>
                  <td className="l"><span className="tr-pos">{p.pos}</span><a href={'#/jugador/' + p.id}>{p.name}</a><small className="tr-pot">{p.potential}</small></td>
                  <td className="r">{p.age}</td>
                  <td><Attr v={p.rating} /></td>
                  <td className="l"><Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} /></td>
                  <td className="l"><Shape p={p} /><small className="tr-load">Carga: {p.loadLabel.toLowerCase()}</small></td>
                  <td className="l tr-fam" title={p.famLabel}>
                    <span className="know-bar"><i style={{ width: p.fam + '%' }} /></span><small>{p.newcomer ? 'Recién llegado' : p.famLabel}</small>
                  </td>
                  <td className="l">
                    <select aria-label={`Enfoque de ${p.name}`} value={p.plan.focus ?? ''} disabled={busy}
                      onChange={e => put({ player: { id: p.id, focus: e.target.value || null } }, `${p.name}: ${e.target.value ? 'enfoque propio' : 'sigue el plan del equipo'}.`)}>
                      <option value="">Del equipo ({teamFocus?.label.toLowerCase()})</option>
                      {data.focusOptions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </td>
                  <td className="l">
                    <select aria-label={`Carga de ${p.name}`} value={p.plan.load} disabled={busy}
                      onChange={e => put({ player: { id: p.id, load: e.target.value } }, `${p.name}: ${data.loadOptions.find(o => o.key === e.target.value)?.label.toLowerCase()}.`)}>
                      {data.loadOptions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </td>
                  <td className="l tr-evo">
                    {p.seasonChange != null && <b className={p.seasonChange > 0.05 ? 'up' : p.seasonChange < -0.05 ? 'down' : ''}>{sign(p.seasonChange)}</b>}
                    {p.gains.map(g => <span key={g.key} className="tr-d up">{g.label} {sign(g.d)}</span>)}
                    {p.losses.map(g => <span key={g.key} className="tr-d down">{g.label} {sign(g.d)}</span>)}
                    {!p.gains.length && !p.losses.length && <span className="muted small">Sin cambios todavía</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted legend">Evolución en la escala de 1 a 20 desde el inicio de la temporada. Los atributos cambian una vez al mes.</p>
      </section>
    </div>
  );
}
