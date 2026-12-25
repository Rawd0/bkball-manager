import './Competition.css';
import { useState } from 'react';
import { inStage, shortDate, fixtureLabel, type CompDetail, type CompSummary, type GroupRow } from '../api';
import { useGame } from '../App';
import { ClubLink, Crest, Loading, useLoad, useSort } from './shared';

interface CompList { season: number; comps: (CompSummary & { mine: boolean })[]; titles: { season: number; comp: string; compName: string; clubId: string; name: string }[] }

/** Corte de clasificación de cada fase: [puestos que pasan directos, puestos que van al play-in] */
const CUTS: Record<string, Record<string, [number, number]>> = {
  EL: { 'Fase regular': [6, 10] },
  EC: { 'Fase regular': [4, 4] },
  BCL: { 'Fase regular': [1, 3], 'Octavos de final': [2, 2] },
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const ORDER = ['EL', 'EC', 'BCL', 'copa', 'super', 'cfeb'];

function GroupTable({ name, rows: base, cut, userId, single }: { name: string; rows: GroupRow[]; cut?: [number, number]; userId: string | null; single: boolean }) {
  const s = useSort(base.map((r, i) => ({ ...r, rank: i + 1 })));
  return (
    <section className={'panel group' + (single ? ' wide' : '')}>
      {!single && <h3>Grupo {name}</h3>}
      <table className="grid standings">
        <thead><tr>{s.th('#', 'rank', r => -r.rank, 'c')}{s.th('Equipo', 'name', r => r.name, 'l')}{s.th('PJ', 'gp', r => r.gp)}{s.th('V', 'w', r => r.w)}{s.th('D', 'l', r => r.l)}{s.th('+/−', 'diff', r => r.diff)}</tr></thead>
        <tbody>
          {s.rows.map(r => {
            const i = r.rank - 1;
            const zone = cut ? (i < cut[0] ? 'q' : i < cut[1] ? 'pi' : '') : '';
            return (
              <tr key={r.clubId} className={[r.clubId === userId ? 'starter' : '', zone ? 'z-' + zone : '', !s.sorted && cut && (i === cut[0] - 1 || i === cut[1] - 1) ? 'cut' : ''].join(' ')}>
                <td className="c">{r.rank}</td>
                <td className="l"><Crest club={r} size="xs" /><a className={r.foreign ? '' : 'strong'} href={'#/club/' + r.clubId}>{r.name}</a></td>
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
  const cut = CUTS[data.id]?.[data.stage];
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
                  <span className={s.winner === s.a.id ? 'w' : s.winner ? 'l' : ''}><Crest club={s.a} size="sm" />{s.a.name}</span>
                  {s.score ? <b className="series-score"><span className={s.winner === s.a.id ? '' : 'l'}>{s.score[0]}</span><span className={s.winner === s.b.id ? '' : 'l'}>{s.score[1]}</span></b> : <b>{s.bestOf > 1 ? `${s.winsA}–${s.winsB}` : s.winner ? (s.winner === s.a.id ? 'V' : 'D') : 'vs'}</b>}
                  <span className={s.winner === s.b.id ? 'w' : s.winner ? 'l' : ''}><Crest club={s.b} size="sm" />{s.b.name}</span>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {data.groups.length > 0 && (
        <div className={'groups' + (data.groups.length === 1 ? ' one' : '')}>
          {data.groups.map(g => <GroupTable key={g.name} name={g.name} rows={g.table} cut={cut} userId={user} single={data.groups.length === 1} />)}
        </div>
      )}
      {cut && data.groups.length > 0 && (
        <p className="muted legend">
          <span className="key q" /> Pasan a la siguiente fase{cut[1] > cut[0] && <> <span className="key pi" /> Play-in</>}
        </p>
      )}

      {data.pastGroups.length > 0 && (
        <section>
          <button className="link" onClick={() => setShowPast(v => !v)}>{showPast ? 'Ocultar' : 'Ver'} fases de grupos anteriores</button>
          {showPast && data.pastGroups.map(p => (
            <div key={p.stage}>
              <h3 className="sub">{p.stage}</h3>
              <div className={'groups' + (p.groups.length === 1 ? ' one' : '')}>
                {p.groups.map(g => <GroupTable key={g.name} name={g.name} rows={g.table} userId={user} single={p.groups.length === 1} />)}
              </div>
            </div>
          ))}
        </section>
      )}

      {mine.length > 0 && (
        <section className="panel">
          <h2>Partidos de tu equipo</h2>
          <div className="scroll"><table className="grid fx mine">
            <tbody>
              {mine.map(f => {
                const r = f.result;
                const us = r ? (f.home.id === user ? r.home : r.away) : 0;
                const them = r ? (f.home.id === user ? r.away : r.home) : 0;
                return (
                  <tr key={f.id}>
                    <td className="l muted">{shortDate(f.date)}</td>
                    <td className="l muted small hide-sm">{fixtureLabel(f).replace(data.name + ', ', '')}</td>
                    <td className="r"><ClubLink club={f.home} /></td>
                    <td className="c score">{r ? <a href={'#/partido/' + r.gameId} className={'res ' + (us > them ? 'win' : 'loss')}>{r.home} – {r.away}{r.ot ? ' (pr.)' : ''}</a> : <span className="muted">vs</span>}</td>
                    <td className="l"><ClubLink club={f.away} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}

export function Competitions({ id }: { id?: string }) {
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
              <a key={c.id} role="tab" aria-selected={c.id === current} className={'tab' + (c.id === current ? ' on' : '')} href={'#/competiciones/' + c.id}>
                {c.short}{c.mine && <i className="dot" title="Tu equipo juega esta competición" />}
              </a>
            ))}
          </div>
        )}
      </div>
      {comps.length === 0 && (
        <p className="panel muted">
          Esta temporada no hay competiciones europeas en tu partida (las partidas creadas antes de la versión 0.3 las estrenan la temporada que viene).
          {cap(state.country.cup.the)} se sortea al terminar la primera vuelta.
        </p>
      )}
      {current && <Detail key={current} id={current} />}
      {!comps.some(c => c.id === 'copa') && comps.length > 0 && (
        <p className="muted legend">{cap(state.country.cup.the)} aparecerá al terminar la primera vuelta de {state.leagues[0].the}: juegan los ocho primeros.</p>
      )}
      {data.titles.length > 0 && (
        <section className="panel">
          <h2>Palmarés</h2>
          <table className="grid wrap">
            <tbody>
              {data.titles.map((t, i) => (
                <tr key={i}><td className="l">{t.season}-{String((t.season + 1) % 100).padStart(2, '0')}</td><td className="l">{t.compName}</td><td className="l strong">{t.name}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
