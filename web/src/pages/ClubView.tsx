import { ClubSummaryBar } from './ClubSummary';
import './Competition.css';
import { clubVars, fixtureLabel, inStage, money, shortDate, type FixtureView, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Attr, Crest, Loading, PlayerAvatar, PlayerTable, useLoad, useSort } from './shared';
import { MoveList, type Move } from './MarketNews';

interface ClubPage {
  id: string; name: string; short: string; color: string; foreign: boolean; own: boolean; place: string; bare: boolean; local: boolean; opening: boolean; lastSeason: { place: number; teams: number; league: string } | null; league: { id: string; name: string } | null;
  arena: { name: string | null; capacity: number } | null; position: number | null; record: string | null; prestige: number; payroll: number; objective: string | null;
  comps: { id: string; name: string; eliminated: string | null }[]; last: FixtureView[]; next: FixtureView[]; versus: FixtureView[];
  titles: { season: number; name: string }[]; starters: string[]; players: PlayerRow[]; moves: Move[];
  filial: { name: string; players: (PlayerRow & { u: { gp: number; min: number; pts: number; reb: number; pir: number } | null })[] } | null;
}

/** Lista corta de partidos vistos desde un club */
function Games({ list, clubId, empty }: { list: FixtureView[]; clubId: string; empty: string }) {
  if (!list.length) return <p className="muted">{empty}</p>;
  return (
    <ul className="club-games">
      {list.map(f => {
        const home = f.home.id === clubId, rival = home ? f.away : f.home, r = f.result;
        const us = r ? (home ? r.home : r.away) : 0, them = r ? (home ? r.away : r.home) : 0;
        const body = (
          <>
            <span className="cg-d">{shortDate(f.date)}</span>
            <Crest club={rival} size="sm" />
            <span className="cg-n">{f.neutral ? '' : home ? 'vs ' : 'en '}{rival.name}<small>{fixtureLabel(f)}</small></span>
            {r && <b className={us > them ? 'win' : 'loss'}>{us}-{them}</b>}
          </>
        );
        return <li key={f.id}>{r?.gameId ? <a href={'#/partido/' + r.gameId}>{body}</a> : <span>{body}</span>}</li>;
      })}
    </ul>
  );
}

/** Los jóvenes de su filial, con lo que hacen en su liga */
function Filial({ data, own }: { data: NonNullable<ClubPage['filial']>; own: boolean }) {
  const { state } = useGame();
  const s = useSort(data.players), n1 = (v?: number) => (v == null ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  return (
    <section className="panel">
      <div className="row-between"><h2>{data.name}</h2><a href={own ? '#/cantera' : '#/cantera?tab=liga'}>{own ? 'Ir a la cantera' : `Ver la ${state.country.reserve}`}</a></div>
      <div className="scroll">
        <table className="grid players">
          <thead><tr>{s.th('Pos', 'pos', p => p.position, 'c')}{s.th('Jugador', 'name', p => p.name, 'l')}{s.th('Edad', 'age', p => p.age)}{s.th('Media', 'rating', p => p.ratingRaw)}{s.th('PJ', 'gp', p => p.u?.gp ?? 0)}{s.th('Min', 'min', p => p.u?.min ?? null)}{s.th('Pts', 'pts', p => p.u?.pts ?? null)}{s.th('Reb', 'reb', p => p.u?.reb ?? null, 'r hide-sm')}{s.th('Val', 'pir', p => p.u?.pir ?? null)}</tr></thead>
          <tbody>{s.rows.map(p => (
            <tr key={p.id}><td className="c"><span className="pos">{p.pos}</span></td><td className="l"><span className="player-label"><PlayerAvatar portrait={p.portrait} /><a className="strong" href={'#/jugador/' + p.id}>{p.name}</a></span></td>
              <td className="r">{p.age}</td><td className="r"><Attr v={p.rating} /></td><td className="r">{p.u?.gp ?? 0}</td><td className="r">{n1(p.u?.min)}</td><td className="r strong">{n1(p.u?.pts)}</td><td className="r hide-sm">{n1(p.u?.reb)}</td><td className="r">{n1(p.u?.pir)}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

/** Ficha de un club: de la liga o extranjero */
export function ClubView({ id }: { id: string }) {
  const { saveId, state } = useGame();
  const { data: c, error } = useLoad<ClubPage>(`/api/saves/${saveId}/clubs/${id}`, [state.date]);
  if (!c || c.id !== id) return <Loading error={error} />;
  const seasons = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
  const facts: [string, string][] = [
    ...(c.league ? [['Liga', c.league.name] as [string, string]] : []),
    ...(c.position ? [['Puesto', `${c.position}.º${c.record ? ` (${c.record})` : ''}`] as [string, string]] : []),
    ...(c.lastSeason ? [['Último curso', `${c.lastSeason.place}.º de ${c.lastSeason.teams}`] as [string, string]] : []),
    ['Prestigio', `${c.prestige}/100`],
    ...(c.bare ? [] : [[c.foreign ? 'Sueldos (estimado)' : 'Masa salarial', money(c.payroll)] as [string, string]]),
    ...(c.arena ? [['Pabellón', `${c.arena.name ? c.arena.name + ', ' : ''}${c.arena.capacity.toLocaleString('es-ES')} asientos`] as [string, string]] : []),
    ...(c.objective ? [['Objetivo', c.objective] as [string, string]] : []),
  ];
  return (
    <div className="management" style={clubVars(c.color)}>
      <div className="page-head with-crest">
        <Crest club={c} />
        <div>
          <h1>{c.name}</h1>
          <p className="muted">{c.place}{c.comps.length > 0 && <>. Competiciones: {c.comps.map((k, i) => <span key={k.id}>{i > 0 && ', '}<a href={'#/competiciones/' + k.id}>{k.name}</a>{k.eliminated ? ` (cayó en ${inStage(k.eliminated)})` : ''}</span>)}</>}</p>
        </div>
      </div>
      <ClubSummaryBar items={facts} />
      {c.opening && <p className="panel">Busca entrenador para la próxima temporada. <a href="#/carrera">Ver los banquillos libres</a></p>}
      {c.bare && <p className="panel muted">Esa división no se juega en la partida, así que no hay plantilla ni resultados.{c.local && ` Cada verano suben los mejores a ${state.leagues[0].the}: si asciende, llegará con sus jugadores.`}</p>}
      {!c.bare && <div className="club-cols">
        <section className="panel"><h2>Últimos partidos</h2><Games list={c.last} clubId={c.id} empty="Todavía no ha jugado." /></section>
        <section className="panel"><h2>Próximos partidos</h2><Games list={c.next} clubId={c.id} empty="Sin partidos pendientes." /></section>
        {!c.own && c.versus.length > 0 && <section className="panel"><h2>Contra tu equipo</h2><Games list={c.versus} clubId={c.id} empty="" /></section>}
        {c.titles.length > 0 && <section className="panel"><h2>Palmarés en la partida</h2><ul className="plain">{c.titles.map((t, i) => <li key={i}>{t.name}, {seasons(t.season)}</li>)}</ul></section>}
      </div>}
      {!c.bare && <section className="panel"><h2>Plantilla</h2><PlayerTable players={c.players} starters={c.starters} /></section>}
      {c.filial && c.filial.players.length > 0 && <Filial data={c.filial} own={c.own} />}
      {c.moves.length > 0 && <section className="panel"><h2>Altas y bajas de la temporada</h2><MoveList moves={c.moves} clubId={c.id} /></section>}
    </div>
  );
}
