import { RolesPanel } from './Roles';
import './Home.css';
import { useState } from 'react';
import { api, clubVars, longDate, type FixtureView, type PlayerRow } from '../api';
import { go, useGame, type ContinueResponse } from '../App';
import { Attr, Crest, Loading, PlayerAvatar, useLoad } from './shared';
import { AttackEditor, DefenseEditor, GameOptionsEditor, GamePlanEditor, InstructionsEditor, LineupEditor, SquadPanel, SystemBar, useTacticDraft } from './TacticPage';

interface Standing { w: number; l: number; streak: string; last5: string }
interface RivalPlayer { id: string; name: string; portrait?: string | null; pos: string; position: number; rating: number | [number, number] | null; pts: number; reb: number; ast: number; knowledge: number; injury: boolean }
interface PrematchView {
  fixture: FixtureView; confirmed: boolean; live: boolean;
  rival: { id: string; name: string; short: string; color: string; foreign: boolean; standing: Standing | null; likelyStarters: string[] };
  me: { standing: Standing | null };
  rivals: RivalPlayer[]; report: string[];
  h2h: { date: string; home: string; away: string; score: string; gameId: string | null }[];
}

const STEPS = [['rival', 'El rival'], ['equipo', 'Convocatoria y quinteto'], ['roles', 'Roles y minutos'], ['sistemas', 'Sistemas y plan'], ['ataque', 'Ataque'], ['defensa', 'Defensa'], ['partido', 'Momento de partido'], ['individual', 'Instrucciones']] as const;

/** Previa del partido: repasar al rival, confirmar convocatoria, táctica e instrucciones, y jugar */
export function Prematch() {
  const { saveId, state, notify, setGameState } = useGame();
  const { data, error } = useLoad<PrematchView | null>(`/api/saves/${saveId}/prematch`, [state.date]);
  const d = useTacticDraft();
  const { data: rivalSquad } = useLoad<{ players: PlayerRow[] }>(data && !data.rival.foreign ? `/api/saves/${saveId}/squad?club=${encodeURIComponent(data.rival.id)}` : null, [state.date]);
  const portraits = new Map(rivalSquad?.players.map(p => [p.id, p.portrait]));
  const [step, setStep] = useState<(typeof STEPS)[number][0]>('rival');
  const [busy, setBusy] = useState(false);

  if (data === null) {
    return <section className="panel"><h1>Previa del partido</h1><p className="muted">No tienes ningún partido pendiente. Pulsa Continuar para avanzar.</p></section>;
  }
  if (!data || !d.t || !d.players || !d.data) return <Loading error={error} />;

  const f = data.fixture;
  const home = f.home.id === state.club!.id;
  const opponents = data.rivals.filter(r => !r.injury).map(r => ({ id: r.id, name: r.name, pos: r.pos }));

  const play = async () => {
    setBusy(true);
    try {
      if (d.dirty && !(await d.save(true))) return;
      await api.post(`/api/saves/${saveId}/prematch/confirm`);
      const r = await api.post<ContinueResponse>(`/api/saves/${saveId}/continue`, { mode: 'day' });
      setGameState(r.state);
      if (r.live) { go('directo'); return; }
      if (r.userGameId) { go('partido/' + r.userGameId); return; }
      notify(r.message); go('buzon');
    } catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };

  const rec = (s: Standing | null) => !s ? 'Sin partidos de liga' : (
    <span className="pm-record">
      {s.w} V / {s.l} D
      {s.last5 && <span aria-label="Últimos resultados">{[...s.last5].map((r, i) =>
        <i key={i} className={r === 'V' ? 'won' : ''}>{r}</i>)}</span>}
    </span>
  );

  return (
    <div className="prematch" style={clubVars(state.club!.color)}>
      <section className="pm-head">
        <h1>Previa del partido</h1>
        <p className="pm-comp">{f.label && f.comp !== 'liga' ? f.label : f.compName}{f.label && f.comp === 'liga' ? `, ${f.label.toLowerCase()}` : ''}. {longDate(f.date)}{f.neutral ? ', pista neutral' : home ? ', en casa' : ', a domicilio'}</p>
        <div className="pm-teams">
          <div className="pm-team"><Crest club={f.home} /><strong>{f.home.name}</strong><span>{rec(home ? data.me.standing : data.rival.standing)}</span></div>
          <b className="pm-vs">contra</b>
          <div className="pm-team"><Crest club={f.away} /><strong>{f.away.name}</strong><span>{rec(home ? data.rival.standing : data.me.standing)}</span></div>
        </div>
        <button className="btn primary pm-play" onClick={play} disabled={busy}>
          {busy ? 'Saliendo a la pista…' : data.live ? 'Confirmar y jugar en directo' : 'Confirmar y jugar'}
        </button>
        {d.dirty && <p className="pm-note">Tienes cambios sin guardar: se guardan al confirmar.</p>}
      </section>

      <div className="tabs page-tabs" role="tablist" aria-label="Pasos de la previa">
        {STEPS.map(([k, label]) => <button key={k} role="tab" aria-selected={step === k} className={step === k ? 'on' : ''} onClick={() => setStep(k)}>{label}</button>)}
      </div>

      {step === 'rival' && (
        <div className="pm-grid">
          <section className="panel">
            <h2>Informe del cuerpo técnico</h2>
            <ul className="pm-report">{data.report.map((r, i) => <li key={i}>{r}</li>)}</ul>
            {data.h2h.length > 0 && (
              <>
                <h3 className="sub">Esta temporada</h3>
                <ul className="plain">
                  {data.h2h.map(h => <li key={h.date}>{longDate(h.date)}: {h.home} {h.score} {h.away}{h.gameId && <>, <a href={'#/partido/' + h.gameId}>ver</a></>}</li>)}
                </ul>
              </>
            )}
          </section>
          <section className="panel">
            <h2>{data.rival.name}</h2>
            <p className="muted small">Quinteto probable arriba. Las valoraciones dependen de lo que hayas ojeado.</p>
            <div className="scroll"><table className="grid">
              <thead><tr><th className="l">Jugador</th><th>Media</th><th className="r">Pts</th><th className="r">Reb</th><th className="r">Ast</th></tr></thead>
              <tbody>
                {data.rivals.map(p => (
                  <tr key={p.id} className={data.rival.likelyStarters.includes(p.id) ? 'starter' : ''} style={clubVars(data.rival.color)}>
                    <td className="l"><span className="tr-pos">{p.pos}</span><span className="player-label"><PlayerAvatar portrait={p.portrait ?? portraits.get(p.id)} />{data.rival.foreign ? p.name : <a href={'#/jugador/' + p.id}>{p.name}</a>}</span>{p.injury && <span className="injury inj-leve pm-inj">Lesionado</span>}</td>
                    <td><Attr v={p.rating} /></td>
                    <td className="r">{p.pts}</td><td className="r">{p.reb}</td><td className="r">{p.ast}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </section>
        </div>
      )}
      {step === 'equipo' && <div className="tactic-grid"><LineupEditor d={d} /><SquadPanel d={d} /></div>}
      {step === 'roles' && <RolesPanel />}
      {step === 'sistemas' && (
        <div className="playbook">
          <SystemBar d={d} />
          <p className="muted small">Elige con qué sistema empiezas («Usar de inicio») y qué hará el asistente según el marcador. En Ataque, Defensa y Momento de partido editas el sistema seleccionado arriba.</p>
          <GamePlanEditor d={d} />
        </div>
      )}
      {step === 'ataque' && <div className="playbook"><SystemBar d={d} /><AttackEditor d={d} /></div>}
      {step === 'defensa' && <div className="playbook"><SystemBar d={d} /><DefenseEditor d={d} /></div>}
      {step === 'partido' && <div className="playbook"><SystemBar d={d} /><GameOptionsEditor d={d} /></div>}
      {step === 'individual' && <InstructionsEditor d={d} opponents={opponents} only={[...new Set([...(d.squadSel ?? d.data.matchSquad), ...d.starters])]} />}
    </div>
  );
}
