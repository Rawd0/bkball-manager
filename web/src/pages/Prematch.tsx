import { RolesPanel } from './Roles';
import './Home.css';
import './Stories.css';
import { useState } from 'react';
import { avg, api, clubVars, longDate, type FixtureView, type PlayerRow } from '../api';
import { go, useGame, type ContinueResponse } from '../App';
import { Attr, Crest, Loading, PlayerAvatar, useLoad, useSort } from './shared';
import { Coach, type CoachInfo } from './Coach';
import { MatchLineup } from './MatchLineup';
import { AttackEditor, DefenseEditor, GameOptionsEditor, GamePlanEditor, InstructionsEditor, SystemBar, useTacticDraft } from './TacticPage';

interface Standing { w: number; l: number; streak: string; last5: string }
interface RivalPlayer { id: string; name: string; portrait?: string | null; pos: string; position: number; rating: number | [number, number] | null; pts: number; reb: number; ast: number; knowledge: number; injury: boolean }
interface PrematchView {
  fixture: FixtureView; confirmed: boolean; live: boolean;
  rival: { id: string; name: string; short: string; color: string; foreign: boolean; standing: Standing | null; likelyStarters: string[]; coach: CoachInfo | null; changes: string[] };
  me: { standing: Standing | null };
  rivals: RivalPlayer[]; report: string[];
  scouting: Scouting; talk: TalkInfo;
  stories: string[];
  h2h: { date: string; home: string; away: string; score: string; gameId: string | null }[];
}

export interface Reaction { playerId: string; name: string; value: number; label: string }
interface Scouting {
  depth: number; depthLabel: string; assistant: number;
  tactic: { plays: { label: string; pct: number }[]; defense: string; pnr: string; pace: string; defFocus: string } | null;
  keyPlayers: { id: string; name: string; pos: string; role: string; played: boolean; pts: number; reb: number; ast: number; stopperId: string | null; stopper: string | null }[];
  form: string[]; advice: string[]; injuries: string[];
}
interface TalkInfo {
  context: 'favoritos' | 'igualado' | 'inferiores'; gap: number;
  tones: { key: string; label: string; text: string }[];
  done: { tone: string; reactions: Reaction[] } | null;
}
const CONTEXT_TEXT = { favoritos: 'Sois favoritos', igualado: 'Partido igualado', inferiores: 'El rival es superior' };

/** Reacciones de los jugadores a una charla, de más a menos motivado */
export function Reactions({ list }: { list: Reaction[] }) {
  const sorted = [...list].sort((a, b) => b.value - a.value);
  return (
    <ul className="talk-reactions">
      {sorted.map(r => (
        <li key={r.playerId} className={r.value >= 0.8 ? 'up' : r.value <= -0.8 ? 'down' : ''}>
          <a href={'#/jugador/' + r.playerId}>{r.name}</a><span>{r.label}</span>
        </li>
      ))}
    </ul>
  );
}

const STEPS = [['rival', 'El rival'], ['charla', 'Charla'], ['equipo', 'Convocatoria y quinteto'], ['roles', 'Roles y minutos'], ['sistemas', 'Sistemas y plan'], ['ataque', 'Ataque'], ['defensa', 'Defensa'], ['partido', 'Momento de partido'], ['individual', 'Instrucciones']] as const;

/** Previa del partido: repasar al rival, confirmar convocatoria, táctica e instrucciones, y jugar */
export function Prematch() {
  const { saveId, state, notify, setGameState } = useGame();
  const { data, error, reload } = useLoad<PrematchView | null>(`/api/saves/${saveId}/prematch`, [state.date]);
  const d = useTacticDraft();
  const { data: rivalSquad } = useLoad<{ players: PlayerRow[] }>(data && !data.rival.foreign ? `/api/saves/${saveId}/squad?club=${encodeURIComponent(data.rival.id)}` : null, [state.date]);
  const portraits = new Map(rivalSquad?.players.map(p => [p.id, p.portrait]));
  const [step, setStep] = useState<(typeof STEPS)[number][0]>('rival');
  const [busy, setBusy] = useState(false);
  const rs = useSort(data?.rivals ?? []);

  if (data === null) {
    return <section className="panel"><h1>Previa del partido</h1><p className="muted">No tienes ningún partido pendiente. Pulsa Continuar para avanzar.</p></section>;
  }
  if (!data || !d.t || !d.players || !d.data) return <Loading error={error} />;

  const f = data.fixture;
  const home = f.home.id === state.club!.id;
  const opponents = data.rivals.filter(r => !r.injury).map(r => ({ id: r.id, name: r.name, pos: r.pos }));

  const talk = async (tone: string) => {
    setBusy(true);
    try { await api.post(`/api/saves/${saveId}/prematch/talk`, { tone }); reload(); }
    catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };

  const play = async () => {
    // La charla no se salta: si aún no se ha dado, se pide antes de salir (vale «Sin charla»)
    if (data && !data.talk.done) {
      setStep('charla');
      notify('Antes de salir a la pista, elige la charla para el equipo (o «Sin charla»).');
      return;
    }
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
      {s.w}-{s.l}
      {s.last5 && <span aria-label="Últimos resultados">{[...s.last5].map((r, i) =>
        <i key={i} className={r === 'V' ? 'won' : ''}>{r}</i>)}</span>}
    </span>
  );

  return (
    <div className="prematch" style={clubVars(state.club!.color)}>
      <section className="pm-head" style={{ ['--a' as string]: f.home.color, ['--b' as string]: f.away.color }}>
        <h1>Previa del partido</h1>
        <p className="pm-comp">{f.label && f.comp !== 'liga' ? f.label : f.compName}{f.label && f.comp === 'liga' ? `, ${f.label.toLowerCase()}` : ''}. {longDate(f.date)}{f.neutral ? ', pista neutral' : home ? ', en casa' : ', a domicilio'}</p>
        <div className="pm-teams">
          <div className="pm-team"><Crest club={f.home} size="xl" /><strong>{f.home.name}</strong><span>{rec(home ? data.me.standing : data.rival.standing)}</span></div>
          <b className="pm-vs">contra</b>
          <div className="pm-team"><Crest club={f.away} size="xl" /><strong>{f.away.name}</strong><span>{rec(home ? data.rival.standing : data.me.standing)}</span></div>
        </div>
        <button className="btn primary pm-play" onClick={play} disabled={busy}>
          {busy ? 'Saliendo a la pista…' : data.live ? 'Confirmar y jugar en directo' : 'Confirmar y jugar'}
        </button>
      </section>

      {data.stories.length > 0 && <ul className="pm-tales" aria-label="Lo que hay detrás del partido">{data.stories.map(s => <li key={s}>{s}</li>)}</ul>}

      <div className="tabs page-tabs" role="tablist" aria-label="Pasos de la previa">
        {STEPS.map(([k, label]) => <button key={k} role="tab" aria-selected={step === k} className={step === k ? 'on' : ''} onClick={() => setStep(k)}>{label}</button>)}
      </div>

      {step === 'rival' && (
        <div className="pm-grid">
          <section className="panel">
            <h2>Informe del cuerpo técnico</h2>
            <p className="muted small">{data.scouting.depthLabel}: depende de lo ojeado y de tu asistente (calidad {data.scouting.assistant} de 20).</p>
            {data.rival.coach && <><h3 className="sub">Su entrenador</h3><Coach c={data.rival.coach} changes={data.rival.changes} /></>}
            {data.scouting.tactic && (
              <dl className="pm-facts">
                <dt>Jugadas</dt><dd>{data.scouting.tactic.plays.map(p => `${p.label} (${p.pct} %)`).join(', ')}</dd>
                <dt>Defensa</dt><dd>{data.scouting.tactic.defense}{data.scouting.tactic.pnr && `; bloqueo directo: ${data.scouting.tactic.pnr.toLowerCase()}`}</dd>
                <dt>Ritmo</dt><dd>{data.scouting.tactic.pace}</dd>
                {data.scouting.tactic.defFocus && <><dt>Prioridad defensiva</dt><dd>{data.scouting.tactic.defFocus}</dd></>}
              </dl>
            )}
            {data.scouting.keyPlayers.length > 0 && (
              <>
                <h3 className="sub">Jugadores clave</h3>
                <ul className="pm-keys">
                  {data.scouting.keyPlayers.map(k => (
                    <li key={k.id}>
                      <strong>{data.rival.foreign ? k.name : <a href={'#/jugador/' + k.id}>{k.name}</a>}</strong>
                      <span>{k.pos}, {k.role.toLowerCase()}{k.played ? `: ${avg(k.pts)} pts, ${avg(k.reb)} reb, ${avg(k.ast)} ast` : ' (aún sin partidos esta temporada)'}</span>
                      {k.stopper && <span className="muted small">Su par natural en tu equipo: {k.stopper}</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3 className="sub">Recomendaciones</h3>
            <ul className="pm-report">
              {(data.scouting.advice.length ? data.scouting.advice : data.report.filter(r => !r.startsWith('Bajas'))).map((r, i) => <li key={i}>{r}</li>)}
            </ul>
            {data.scouting.injuries.length > 0 && <p className="small">Bajas por lesión: {data.scouting.injuries.join(', ')}.</p>}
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
              <thead><tr>{rs.th('Jugador', 'name', p => p.name, 'l')}{rs.th('Media', 'rating', p => (p.rating == null ? null : Array.isArray(p.rating) ? (p.rating[0] + p.rating[1]) / 2 : p.rating), '')}{rs.th('Pts', 'pts', p => p.pts)}{rs.th('Reb', 'reb', p => p.reb)}{rs.th('Ast', 'ast', p => p.ast)}</tr></thead>
              <tbody>
                {rs.rows.map(p => (
                  <tr key={p.id} className={data.rival.likelyStarters.includes(p.id) ? 'starter' : ''} style={clubVars(data.rival.color)}>
                    <td className="l"><span className="tr-pos">{p.pos}</span><span className="player-label"><PlayerAvatar portrait={p.portrait ?? portraits.get(p.id)} />{data.rival.foreign ? p.name : <a href={'#/jugador/' + p.id}>{p.name}</a>}</span>{p.injury && <span className="injury inj-leve pm-inj">Lesionado</span>}</td>
                    <td><Attr v={p.rating} /></td>
                    <td className="r">{avg(p.pts)}</td><td className="r">{avg(p.reb)}</td><td className="r">{avg(p.ast)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </section>
        </div>
      )}
      {step === 'charla' && (
        <section className="panel talk-panel">
          <h2>Charla antes del partido</h2>
          <p>{CONTEXT_TEXT[data.talk.context]}. Cada jugador reacciona según su carácter, su edad y su moral; lo que les digas cuenta en este partido.</p>
          {data.talk.done ? (
            <>
              <p><strong>Les has dicho: «{data.talk.done.tone}».</strong></p>
              <Reactions list={data.talk.done.reactions} />
              <button className="btn primary" onClick={play} disabled={busy}>{data.live ? 'Confirmar y jugar en directo' : 'Confirmar y jugar'}</button>
            </>
          ) : (
            <div className="talk-tones">
              {data.talk.tones.map(t => (
                <button key={t.key} className="talk-tone" onClick={() => talk(t.key)} disabled={busy}>
                  <strong>{t.label}</strong><span>{t.text}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      {step === 'equipo' && <MatchLineup d={d} />}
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
