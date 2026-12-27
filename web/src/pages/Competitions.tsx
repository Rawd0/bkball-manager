import './Competition.css';
import './career/Career.css';
import { useState } from 'react';
import { inStage, seasonText, type CompDetail, type CompSummary, type GroupRow } from '../api';
import { useGame } from '../App';
import { ClubGames } from './ClubGames';
import { EuroFormat, NextEurope, type NextPlaces } from './Europe';
import { Crest, Loading, useLoad, useSort } from './shared';
import { StatsTable } from './Stats';

interface CompList { season: number; comps: (CompSummary & { mine: boolean })[]; titles: { season: number; comp: string; compName: string; clubId: string; name: string }[]; next: NextPlaces | null }

/** Corte de clasificación de cada fase: [puestos que pasan directos, puestos que van al play-in] */
const CUTS: Record<string, Record<string, [number, number]>> = {
  EL: { 'Fase regular': [6, 10] },
  EC: { 'Fase regular': [4, 4] },
  BCL: { 'Fase regular': [1, 3], 'Octavos de final': [2, 2] },
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const ORDER = ['EL', 'EC', 'BCL', 'copa', 'super', 'cfeb'];

type Conferences = CompDetail['conferences'];

/** Clasificación de un grupo. En la Euroliga de 24 equipos, con la conferencia de cada uno y un filtro para ver solo una */
function GroupTable({ name, rows: base, cut, userId, single, conferences }: { name: string; rows: GroupRow[]; cut?: [number, number]; userId: string | null; single: boolean; conferences?: Conferences }) {
  const [only, setOnly] = useState('');
  const s = useSort(base.map((r, i) => ({ ...r, rank: i + 1, conf: conferences?.find(c => c.clubIds.includes(r.clubId))?.name ?? '' })));
  const rows = only ? s.rows.filter(r => r.conf === only) : s.rows, zone = (rank: number) => (!cut ? '' : rank <= cut[0] ? 'q' : rank <= cut[1] ? 'pi' : '');
  return (
    <section className={'panel group' + (single ? ' wide' : '')}>
      {!single && <h3>Grupo {name}</h3>}
      {conferences && (
        <div className="bench-filter" role="group" aria-label="Conferencia">
          {['', ...conferences.map(c => c.name)].map(k => <button key={k} aria-pressed={only === k} className={only === k ? 'on' : ''} onClick={() => setOnly(k)}>{k || 'Todos'}</button>)}
        </div>
      )}
      <table className="grid standings">
        <thead><tr>{s.th('#', 'rank', r => -r.rank, 'c')}{s.th('Equipo', 'name', r => r.name, 'l')}{conferences && s.th('Conferencia', 'conf', r => r.conf, 'l hide-sm')}{s.th('PJ', 'gp', r => r.gp)}{s.th('V', 'w', r => r.w)}{s.th('D', 'l', r => r.l)}{s.th('+/−', 'diff', r => r.diff)}</tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const z = zone(r.rank), last = !s.sorted && z && i < rows.length - 1 && zone(rows[i + 1].rank) !== z;
            return (
              <tr key={r.clubId} className={[r.clubId === userId ? 'starter' : '', z ? 'z-' + z : '', last ? 'cut' : ''].join(' ')}>
                <td className="c">{r.rank}</td>
                <td className="l"><Crest club={r} size="xs" /><a className={r.foreign ? '' : 'strong'} href={'#/club/' + r.clubId}>{r.name}</a></td>
                {conferences && <td className="l hide-sm">{r.conf}</td>}
                <td className="r">{r.gp}</td><td className="r">{r.w}</td><td className="r">{r.l}</td>
                <td className={'r ' + (r.diff < 0 ? 'neg' : '')}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Detail({ id }: { id: string }) {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<CompDetail>(`/api/saves/${saveId}/competitions/${id}`, [state.date]);
  const [showPast, setShowPast] = useState(false);
  if (!data) return <Loading error={error} />;
  const user = data.userClubId;
  const mine = data.fixtures.filter(f => f.home.id === user || f.away.id === user);
  const phase = (stage: string, groups: CompDetail['groups']) => {
    // La Euroliga de 24 equipos lleva a doce más allá de la fase regular
    const cut: [number, number] | undefined = data.conferences && stage === 'Fase regular' ? [6, 12] : CUTS[data.id]?.[stage], one = groups.length === 1;
    const tables = (
      <div className="comp-table">
        <div className={'groups' + (one ? ' one' : '')}>
          {groups.map(g => <GroupTable key={g.name} name={g.name} rows={g.table} cut={cut} userId={user} single={one} conferences={data.conferences} />)}
        </div>
        {cut && (
          <p className="muted legend">
            <span className="key q" /> Pasan a la siguiente fase{cut[1] > cut[0] && <> <span className="key pi" /> Play-in</>}
          </p>
        )}
      </div>
    );
    return data.entry ? <div className="euro-page">{tables}<EuroFormat entry={data.entry} userId={user} /></div> : tables;
  };
  return (
    <div className="comp">
      <div className="comp-head">
        <div>
          <h2>{data.name}</h2>
          <p className="muted">{data.champion ? 'Terminada' : `Fase actual: ${data.stage.startsWith('Final Four') ? data.stage : data.stage.toLowerCase()}`}{data.eliminatedIn ? `. Tu equipo cayó en ${inStage(data.eliminatedIn)}.` : ''}</p>
        </div>
        {data.champion && (
          <div className="champ"><Crest club={data.champion} /><span>Campeón<strong>{data.champion.name}</strong></span></div>
        )}
      </div>

      {data.rounds.length > 0 && (
        <section className="rounds">
          {data.rounds.slice().reverse().map(r => (
            <div key={r.name} className="round">
              <h3>{r.name}</h3>
              {r.series.map((s, i) => (
                <div key={i} className={'series' + (s.a.id === user || s.b.id === user ? ' mine' : '')}>
                  {s.note && <small className="series-note">{s.note}</small>}
                  <span className={s.winner === s.a.id ? 'w' : s.winner ? 'l' : ''}><Crest club={s.a} size="sm" />{s.a.name}{s.seeds && <small>{s.seeds[0]}.º</small>}</span>
                  {s.score ? <b className="series-score"><span className={s.winner === s.a.id ? '' : 'l'}>{s.score[0]}</span><span className={s.winner === s.b.id ? '' : 'l'}>{s.score[1]}</span></b> : <b>{s.bestOf > 1 ? `${s.winsA}–${s.winsB}` : s.winner ? (s.winner === s.a.id ? 'V' : 'D') : 'vs'}</b>}
                  <span className={s.winner === s.b.id ? 'w' : s.winner ? 'l' : ''}><Crest club={s.b} size="sm" />{s.b.name}{s.seeds && <small>{s.seeds[1]}.º</small>}</span>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {data.groups.length > 0 && phase(data.stage, data.groups)}

      {data.pastGroups.length > 0 && (
        <section>
          <button className="link" onClick={() => setShowPast(v => !v)}>{showPast ? 'Ocultar' : 'Ver'} {data.pastGroups.length === 1 ? 'la fase regular' : 'las fases de grupos'}</button>
          {showPast && data.pastGroups.map(p => <div key={p.stage}><h3 className="sub">{p.stage}</h3>{phase(p.stage, p.groups)}</div>)}
        </section>
      )}

      {user && mine.length > 0 && <section className="panel comp-games"><h2>Partidos de tu equipo</h2><ClubGames list={mine} clubId={user} /></section>}
    </div>
  );
}

export function Competitions({ id, stats = false }: { id?: string; stats?: boolean }) {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<CompList>(`/api/saves/${saveId}/competitions`, [state.date]);
  if (!data) return <Loading error={error} />;
  const comps = [...data.comps].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  const current = id ?? comps.find(c => c.mine && c.id !== 'copa' && c.id !== 'super')?.id ?? comps.find(c => c.mine)?.id ?? comps[0]?.id;
  return (
    <div>
      <div className="page-head row-between cup-nav">
        <h1>Copa y Europa</h1>
        {comps.length > 0 && (
          <div className="tabs" role="tablist">
            {comps.map(c => (
              <a key={c.id} role="tab" aria-selected={c.id === current} className={'tab' + (c.id === current ? ' on' : '')} href={'#/competiciones/' + c.id + (stats ? '/estadisticas' : '')}>
                {c.short}{c.mine && <i className="dot" title="Tu equipo juega esta competición" />}
              </a>
            ))}
          </div>
        )}
      </div>
      {data.next && <NextEurope next={data.next} userId={state.club?.id ?? null} />}
      {comps.length === 0 && (
        <p className="panel muted">
          Esta temporada no hay competiciones europeas en tu partida (las partidas creadas antes de la versión 0.3 las estrenan la temporada que viene).
          {cap(state.country.cup.the)} se sortea al terminar la primera vuelta.
        </p>
      )}
      {current && (
        <div className="tabs sub-tabs" role="tablist" aria-label="Apartado">
          <a role="tab" aria-selected={!stats} className={'tab' + (stats ? '' : ' on')} href={'#/competiciones/' + current}>Partidos y clasificación</a>
          <a role="tab" aria-selected={stats} className={'tab' + (stats ? ' on' : '')} href={`#/competiciones/${current}/estadisticas`}>Estadísticas de jugadores</a>
        </div>
      )}
      {current && (stats ? <StatsTable key={current} comp={current} /> : <Detail key={current} id={current} />)}
      {!comps.some(c => c.id === 'copa') && comps.length > 0 && (
        <p className="muted legend">{cap(state.country.cup.the)} aparecerá al terminar la primera vuelta de {state.leagues[0].the}: juegan los ocho primeros.</p>
      )}
      {data.titles.length > 0 && (
        <section className="panel">
          <h2>Palmarés</h2>
          <table className="grid wrap">
            <tbody>
              {data.titles.map((t, i) => (
                <tr key={i}><td className="l">{seasonText(t.season)}</td><td className="l">{t.compName}</td><td className="l strong">{t.name}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
