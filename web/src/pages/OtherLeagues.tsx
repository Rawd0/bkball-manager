import './career/Career.css';
import { useState } from 'react';
import { EUROPE, seasonText } from '../api';
import { useGame } from '../App';
import { Flag } from './Flag';
import { Crest, Loading, useLoad, useSort } from './shared';

interface OtherClub { id: string; name: string; short: string; color: string; city: string; place: number | null; prestige: number; strength: number; comp: string | null; record: { gp: number; w: number; l: number; diff: number; last5: string } | null }
interface OtherSeries { stage: 'PI' | 'QF' | 'SF' | 'F'; bestOf: number; high: { id: string; name: string }; low: { id: string; name: string }; wins: [number, number]; winner: string | null }
interface OtherLeague { id: string; country: string; countryName: string; name: string; the: string; playoffs: number; season: number | null; rounds: { played: number; total: number } | null; series: OtherSeries[]; champion: { id: string; name: string } | null; zones: { playIn: boolean; down: number }; clubs: OtherClub[]; champions: { season: number; clubId: string; name: string }[] }

const STAGE = { PI: 'Play-in', QF: 'Cuartos de final', SF: 'Semifinales', F: 'Final' };

/** Eliminatorias por el título */
function Series({ l }: { l: OtherLeague }) {
  if (!l.series.length) return null;
  return (
    <section className="panel bracket">
      <h2>Playoffs</h2>
      {l.champion && <p>Campeón: <a href={'#/club/' + l.champion.id}><strong>{l.champion.name}</strong></a></p>}
      {(['PI', 'QF', 'SF', 'F'] as const).map(st => {
        const list = l.series.filter(s => s.stage === st);
        return list.length > 0 && (
          <div key={st} className="bracket-stage">
            <h3>{STAGE[st]} <small className="muted">{list[0].bestOf > 1 ? `al mejor de ${list[0].bestOf}` : 'a un partido'}</small></h3>
            {list.map(s => (
              <div key={s.high.id + s.low.id} className="series">
                <span className={s.winner === s.high.id ? 'strong' : s.winner ? 'muted' : ''}>{s.high.name}</span><b>{s.wins[0]}</b>
                <span className={s.winner === s.low.id ? 'strong' : s.winner ? 'muted' : ''}>{s.low.name}</span><b>{s.wins[1]}</b>
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}

/** Una liga de fuera: cómo va (o cómo acabó, antes de que empiece) y los clubes que tiene */
function Table({ l, europe }: { l: OtherLeague; europe: number | null }) {
  const s = useSort(l.clubs.map((c, i) => ({ ...c, rank: i + 1 }))), live = l.rounds;
  return (
    <div className="standings-grid">
      <section className="panel">
        <div className="scroll">
          <table className="grid table-league">
            <thead><tr>{s.th('#', 'rank', r => -r.rank)}{s.th('Equipo', 'name', r => r.name, 'l')}
              {live && <>{s.th('PJ', 'gp', r => r.record?.gp ?? 0, 'r st-pj')}{s.th('V', 'w', r => r.record?.w ?? 0)}{s.th('D', 'l', r => r.record?.l ?? 0)}{s.th('Dif', 'diff', r => r.record?.diff ?? 0)}{s.th('Últimos', 'last5', r => (r.record?.last5.match(/V/g) ?? []).length, 'l ol-wide', 'Victorias en los cinco últimos')}</>}
              {s.th('Plantilla', 'strength', r => r.strength, live ? 'r ol-wide' : 'r', 'Media de sus ocho mejores jugadores, de 1 a 20')}{!live && s.th('Prestigio', 'prestige', r => r.prestige, 'r ol-pres')}{s.th('Europa', 'comp', r => (r.comp ? 3 - ['EL', 'EC', 'BCL'].indexOf(r.comp) : 0), live ? 'l ol-wide' : 'l')}</tr></thead>
            <tbody>
              {s.rows.map(r => (
                <tr key={r.id} className={l.season == null || s.sorted ? '' : r.rank === l.playoffs || (live && l.zones.playIn && r.rank === 10) ? 'cut' : live && r.rank === l.clubs.length - l.zones.down ? 'cut-down' : ''}>
                  <td className="r">{r.rank}</td>
                  <td className="l st-team"><Crest club={r} size="xs" /><a href={'#/club/' + r.id}>{r.name}</a></td>
                  {live && <>
                    <td className="r st-pj">{r.record?.gp ?? 0}</td><td className="r strong">{r.record?.w ?? 0}</td><td className="r">{r.record?.l ?? 0}</td>
                    <td className={'r ' + ((r.record?.diff ?? 0) >= 0 ? 'pos-n' : 'neg')}>{(r.record?.diff ?? 0) > 0 ? '+' : ''}{r.record?.diff ?? 0}</td>
                    <td className="l form ol-wide">{(r.record?.last5 ?? '').split('').map((c, k) => <i key={k} className={c === 'V' ? 'w' : 'l'}>{c}</i>)}</td>
                  </>}
                  <td className={live ? 'r ol-wide' : 'r strong'}>{r.strength}</td>{!live && <td className="r ol-pres">{r.prestige}</td>}
                  <td className={live ? 'l ol-wide' : 'l'}>{r.comp ? <a href={'#/competiciones/' + r.comp}>{EUROPE[r.comp]}</a> : <span className="muted">No juega</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted legend">{live ? `${live.played < live.total ? `Jornada ${live.played} de ${live.total}` : 'Liga regular terminada'}. ${l.zones.playIn ? 'Los seis primeros van a los playoffs y del 7.º al 10.º juegan el play-in' : `Los ${l.playoffs} primeros van a los playoffs`}${l.zones.down === 1 ? '; el último queda en descenso' : l.zones.down ? `; los ${l.zones.down} últimos quedan en descenso` : ''}.` : l.season != null ? `Clasificación final de ${l.the} ${seasonText(l.season)}, con las plantillas de ahora y la competición europea ${europe ? `que jugará cada uno en ${seasonText(europe)}` : 'de esta temporada'}.` : `Ordenados por prestigio. La temporada de ${l.the} aún no ha empezado.`}</p>
      </section>
      <aside>
        {live && <section className="panel"><h2>Jugadores</h2><p>Anotadores, reboteadores y todo lo demás, partido a partido.</p><p><a href={'#/estadisticas/' + l.id}>Ver las estadísticas de todos los jugadores</a></p></section>}
        <Series l={l} />
        <section className="panel st-past">
          <h2>Campeones</h2>
          {l.champions.length === 0 ? <p className="muted">El primero, en junio.</p> : l.champions.map(c => (
            <dl key={c.season}><dt>{seasonText(c.season)}</dt><dd><a href={'#/club/' + c.clubId}><strong>{c.name}</strong></a></dd></dl>
          ))}
        </section>
      </aside>
    </div>
  );
}

/** Las ligas de los demás países de la partida. `first`: la que se abre al entrar */
export function OtherLeagues({ first }: { first: string }) {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<{ here: string; europeSeason: number | null; leagues: OtherLeague[] }>(`/api/saves/${saveId}/leagues/others`, [state.date]);
  const [picked, setPicked] = useState(first);
  if (!data) return <Loading error={error} />;
  const cur = data.leagues.find(l => l.id === picked) ?? data.leagues[0];
  if (!cur) return <p className="panel muted">En esta partida no hay más ligas.</p>;
  return (
    <div>
      <p className="muted">Se juegan a la vez que la tuya, jornada a jornada. En verano te pueden llamar para dirigir en cualquiera de ellas: lo eliges en <a href="#/carrera">Mi carrera</a>.</p>
      <div className="bench-filter" role="group" aria-label="País">
        {data.leagues.map(l => <button key={l.id} aria-pressed={l.id === cur.id} className={l.id === cur.id ? 'on' : ''} onClick={() => setPicked(l.id)}><Flag id={l.country} />{l.name}</button>)}
      </div>
      <Table key={cur.id} l={cur} europe={data.europeSeason} />
    </div>
  );
}
