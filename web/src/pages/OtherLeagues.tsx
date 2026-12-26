import './career/Career.css';
import { useState } from 'react';
import { EUROPE, seasonText } from '../api';
import { useGame } from '../App';
import { Flag } from './Flag';
import { Crest, Loading, useLoad, useSort } from './shared';

interface OtherClub { id: string; name: string; short: string; color: string; city: string; place: number | null; prestige: number; strength: number; comp: string | null }
interface OtherLeague { id: string; country: string; countryName: string; name: string; the: string; playoffs: number; season: number | null; clubs: OtherClub[]; champions: { season: number; clubId: string; name: string }[] }

/** Una liga de fuera: cómo acabó y los clubes que tiene */
function Table({ l, europe }: { l: OtherLeague; europe: number | null }) {
  const s = useSort(l.clubs.map((c, i) => ({ ...c, rank: i + 1 })));
  return (
    <div className="standings-grid">
      <section className="panel">
        <div className="scroll">
          <table className="grid table-league">
            <thead><tr>{s.th('#', 'rank', r => -r.rank)}{s.th('Equipo', 'name', r => r.name, 'l')}{s.th('Plantilla', 'strength', r => r.strength, 'r', 'Media de sus ocho mejores jugadores, de 1 a 20')}{s.th('Prestigio', 'prestige', r => r.prestige, 'r ol-pres')}{s.th('Europa', 'comp', r => (r.comp ? 3 - ['EL', 'EC', 'BCL'].indexOf(r.comp) : 0), 'l')}</tr></thead>
            <tbody>
              {s.rows.map(r => (
                <tr key={r.id} className={l.season != null && !s.sorted && r.rank === l.playoffs ? 'cut' : ''}>
                  <td className="r">{r.rank}</td>
                  <td className="l st-team"><Crest club={r} size="xs" /><a href={'#/club/' + r.id}>{r.name}</a></td>
                  <td className="r strong">{r.strength}</td><td className="r ol-pres">{r.prestige}</td>
                  <td className="l">{r.comp ? <a href={'#/competiciones/' + r.comp}>{EUROPE[r.comp]}</a> : <span className="muted">No juega</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted legend">{l.season != null ? `Clasificación final de ${l.the} ${seasonText(l.season)}, con las plantillas de ahora y la competición europea ${europe ? `que jugará cada uno en ${seasonText(europe)}` : 'de esta temporada'}.` : `Ordenados por prestigio. En junio se sabrá cómo acaba ${l.the}.`}</p>
      </section>
      <aside>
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
      <p className="muted">Se deciden al acabar la temporada, según las plantillas de cada club. En verano te pueden llamar para dirigir en cualquiera de ellas: lo eliges en <a href="#/carrera">Mi carrera</a>.</p>
      <div className="bench-filter" role="group" aria-label="País">
        {data.leagues.map(l => <button key={l.id} aria-pressed={l.id === cur.id} className={l.id === cur.id ? 'on' : ''} onClick={() => setPicked(l.id)}><Flag id={l.country} />{l.name}</button>)}
      </div>
      <Table key={cur.id} l={cur} europe={data.europeSeason} />
    </div>
  );
}
