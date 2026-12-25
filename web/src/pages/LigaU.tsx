// Liga U: la competición sub-22 del filial. Grupos de cada fase, cruces, partidos del equipo y líderes.
import { useState } from 'react';
import { shortDate } from '../api';
import { useGame } from '../App';
import { Crest, Loading, useLoad } from './shared';

export interface UClub { id: string; name: string; short: string; color: string }
export interface UGame { id: string; date: string; stage: number; group: 'A' | 'B' | null; round: number; label: string; neutral: boolean; home: UClub; away: UClub; result: { home: number; away: number; ot: boolean } | null; gameId: string | null; mine: boolean }
interface URow extends UClub { clubId: string; place: number; gp: number; w: number; l: number; pf: number; pa: number; diff: number; last5: string; zone: 'final' | 'sube' | 'cruce' | 'baja' | null }
interface ULeader { id: string; name: string; club: UClub; age: number; gp: number; value: number }
interface LigaUView {
  season: string; stage: number; stageLabel: string; mine: string | null;
  phases: { id: 1 | 3; label: string; groups: { name: 'A' | 'B'; rows: URow[] }[] }[];
  knockouts: { stage: number; label: string; games: UGame[] }[]; games: UGame[];
  leaders: Record<'pts' | 'reb' | 'ast' | 'pir', ULeader[]>; champion: UClub | null;
  past: { season: number; champion: { id: string; name: string }; runnerUp: { id: string; name: string }; user?: { name: string; place: number; won: number; lost: number } }[];
}

const ZONES: Record<number, Record<'A' | 'B', [string, string][]>> = {
  1: { A: [['cruce', 'Se juega seguir en el grupo A'], ['baja', 'Baja al grupo B']], B: [['sube', 'Sube al grupo A'], ['cruce', 'Se juega subir']] },
  3: { A: [['final', 'Final a seis'], ['cruce', 'Cruce por la final a seis']], B: [['cruce', 'Cruce por la final a seis']] },
};

/** Partidos de un filial, del más reciente al más antiguo o los que quedan */
export function UGames({ games, clubId }: { games: UGame[]; clubId: string }) {
  return (
    <ul className="lu-games">
      {games.map(g => {
        const home = g.home.id === clubId, opp = home ? g.away : g.home, r = g.result, us = r && (home ? r.home : r.away), them = r && (home ? r.away : r.home);
        const body = <><time dateTime={g.date}>{shortDate(g.date)}</time><span>{g.neutral ? 'Contra' : home ? 'En casa ante' : 'En la pista de'} {opp.name}<small>{g.label}</small></span>{r && <b className={us! > them! ? 'w' : 'l'}>{us}-{them}</b>}</>;
        return <li key={g.id}>{g.gameId ? <a href={'#/partido/' + g.gameId}>{body}</a> : <div>{body}</div>}</li>;
      })}
    </ul>
  );
}

export function LigaU() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<LigaUView>(`/api/saves/${saveId}/youth/league`, [state.date]);
  const [phase, setPhase] = useState<1 | 3 | null>(null);
  const [whole, setWhole] = useState(false);
  if (!data) return <Loading error={error} />;
  const shown = data.phases.find(p => p.id === phase) ?? data.phases.at(-1)!;
  const mine = data.games.filter(g => g.mine), played = mine.filter(g => g.result).reverse(), left = mine.filter(g => !g.result);
  const list = whole ? [...left].reverse().concat(played) : [...left.slice(0, 2).reverse(), ...played.slice(0, 6)];
  const n1 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 1 });
  return (
    <>
      <div className="row-between">
        <h2>{state.country.reserve} {data.season}</h2>
        {data.phases.length > 1 && (
          <div className="tabs" role="tablist" aria-label="Fase">
            {data.phases.map(p => <button key={p.id} role="tab" aria-selected={shown.id === p.id} className={shown.id === p.id ? 'on' : ''} onClick={() => setPhase(p.id)}>{p.label}</button>)}
          </div>
        )}
      </div>
      <p className="muted">Los filiales sub-22 de los clubes de {state.leagues[0].the}. Dos grupos a doble vuelta hasta Navidad, otros dos de enero a abril y una final a seis en mayo.</p>
      <div className="lu-groups">
        {shown.groups.map(g => (
          <section key={g.name} className="panel">
            <h3>Grupo {g.name}</h3>
            <div className="scroll">
              <table className="grid table-league">
                <thead><tr><th className="r">#</th><th className="l">Equipo</th><th className="r st-pj">PJ</th><th className="r">V</th><th className="r">D</th><th className="r st-pts">PF</th><th className="r st-pts">PC</th><th className="r">Dif</th></tr></thead>
                <tbody>
                  {g.rows.map(r => (
                    <tr key={r.clubId} className={[r.clubId === data.mine ? 'starter' : '', r.zone ? 'zn-' + r.zone : ''].join(' ')}>
                      <td className="r">{r.place}</td>
                      <td className="l st-team"><Crest club={r} size="xs" /><a href={'#/club/' + r.clubId}>{r.name}</a></td>
                      <td className="r st-pj">{r.gp}</td><td className="r strong">{r.w}</td><td className="r">{r.l}</td>
                      <td className="r st-pts">{r.pf}</td><td className="r st-pts">{r.pa}</td>
                      <td className={'r ' + (r.diff >= 0 ? 'pos-n' : 'neg')}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="lu-key">{ZONES[shown.id][g.name].map(([z, t]) => <li key={z} className={'zn-' + z}><i />{t}</li>)}</ul>
          </section>
        ))}
      </div>
      <div className="lu-cols">
        {data.knockouts.length > 0 && (
          <section className="panel">
            <h2>Eliminatorias</h2>
            {[...data.knockouts].reverse().map(k => (
              <div key={k.stage}>
                <h3 className="sub">{k.label}</h3>
                {k.games.map(g => {
                  const r = g.result, cls = (won: boolean) => (r ? (won ? 'strong' : 'muted') : '');
                  return (
                    <div key={g.id} className="lu-duel">
                      <span className={cls(!!r && r.home > r.away)}>{g.home.name}</span><b>{r?.home ?? ''}</b>
                      <span className={cls(!!r && r.away > r.home)}>{g.away.name}</span><b>{r?.away ?? ''}</b>
                      {!r && <small className="muted">{shortDate(g.date)}</small>}
                    </div>
                  );
                })}
              </div>
            ))}
            {data.champion && <p>Campeón: <strong>{data.champion.name}</strong>.</p>}
          </section>
        )}
        {data.mine && (
          <section className="panel">
            <h2>Partidos del filial</h2>
            {mine.length ? <UGames games={list} clubId={data.mine} /> : <p className="muted">Todavía no hay calendario.</p>}
            {mine.length > list.length || whole ? <button className="link" onClick={() => setWhole(v => !v)}>{whole ? 'Ver menos' : `Ver los ${mine.length} partidos`}</button> : null}
          </section>
        )}
        <section className="panel leaders">
          <h2>Líderes por partido</h2>
          {data.leaders.pts.length === 0 ? <p className="muted">Aparecen a partir de la tercera jornada.</p> : ([['pir', 'Valoración'], ['pts', 'Puntos'], ['reb', 'Rebotes'], ['ast', 'Asistencias']] as const).map(([k, label]) => (
            <div key={k}>
              <h3>{label}</h3>
              <ol>{data.leaders[k].slice(0, 5).map(l => <li key={l.id}><a href={'#/jugador/' + l.id}>{l.name}</a> <small className="muted">{l.club.short}, {l.age} años</small><b>{n1(l.value)}</b></li>)}</ol>
            </div>
          ))}
        </section>
        {data.past.length > 0 && (
          <section className="panel st-past">
            <h2>Ediciones anteriores</h2>
            {data.past.map(p => (
              <dl key={p.season}>
                <dt>{p.season}-{String((p.season + 1) % 100).padStart(2, '0')}</dt>
                <dd>Campeón: <strong>{p.champion.name}</strong>. Finalista: {p.runnerUp.name}</dd>
                {p.user && <dd>{p.user.name}: {p.user.place}.º, con {p.user.won} {p.user.won === 1 ? 'victoria' : 'victorias'} y {p.user.lost} {p.user.lost === 1 ? 'derrota' : 'derrotas'}</dd>}
              </dl>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
