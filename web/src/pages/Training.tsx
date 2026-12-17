import './Team.css';
import { useState } from 'react';
import { api, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Attr, Condition, Loading, useLoad } from './shared';

interface Delta { key: string; label: string; d: number }
interface TrainingPlayer extends PlayerRow {
  potential: string; seasonChange: number | null;
  plan: { focus: string | null; load: string };
  gains: Delta[]; losses: Delta[];
}
interface TrainingView {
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

const qText = (q: number) => (q >= 16 ? 'excelente' : q >= 12 ? 'bueno' : q >= 8 ? 'correcto' : q > 0 ? 'flojo' : 'sin nadie');
const sign = (d: number) => (d > 0 ? '+' : '') + d.toFixed(1).replace('.', ',');

export function Training() {
  const { saveId, state, notify } = useGame();
  const { data, error, reload } = useLoad<TrainingView>(`/api/saves/${saveId}/training`, [state.date]);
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
        <p className="muted">Lo que se trabaja cada semana decide cómo evoluciona cada jugador mes a mes y cómo llega el equipo a los partidos. Los cambios se notan desde el próximo día.</p>
      </div>

      <div className="tr-top">
        <section className="panel">
          <h2>Plan del equipo</h2>
          <h3 className="sub">Enfoque</h3>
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
        </section>

        <section className="panel">
          <h2>Qué influye</h2>
          <dl className="tr-factors">
            <div><dt>Ciudad deportiva</dt><dd>Nivel {f.facilities} de 5</dd></div>
            <div><dt>Segundo entrenador</dt><dd>{f.assistant}/20, {qText(f.assistant)}</dd></div>
            <div><dt>Preparador físico</dt><dd>{f.fitness}/20, {qText(f.fitness)}</dd></div>
            <div><dt>Médico</dt><dd>{f.doctor}/20, {qText(f.doctor)}</dd></div>
          </dl>
          <p className="muted small">La ciudad deportiva y el segundo entrenador aceleran la progresión; el preparador físico, la recuperación; el médico reduce las lesiones. Los jóvenes que juegan minutos progresan más; a partir de los 30, el físico empieza a bajar.</p>
          <p className="small">Para mejorarlos: <a href="#/cuerpo-tecnico">contrata técnicos</a> o <a href="#/instalaciones">amplía la ciudad deportiva</a>.</p>
        </section>
      </div>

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
                <th className="l">Jugador</th><th className="r">Edad</th><th>Media</th><th className="l">Estado</th>
                <th className="l">Enfoque</th><th className="l">Carga</th><th className="l">Esta temporada</th>
              </tr>
            </thead>
            <tbody>
              {data.players.map(p => (
                <tr key={p.id} className={p.plan.focus || p.plan.load !== 'normal' ? 'custom' : ''}>
                  <td className="l"><span className="tr-pos">{p.pos}</span><a href={'#/jugador/' + p.id}>{p.name}</a><small className="tr-pot">{p.potential}</small></td>
                  <td className="r">{p.age}</td>
                  <td><Attr v={p.rating} /></td>
                  <td className="l"><Condition v={p.condition} fatigue={p.fatigue} label={p.fatigueLabel} injury={p.injury} /></td>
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
