import { ClubSummaryBar } from './ClubSummary';
import './Competition.css';
import { clubVars, fixtureLabel, inStage, money, shortDate, type FixtureView, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Crest, Loading, PlayerTable, useLoad } from './shared';
import { MoveList, type Move } from './MarketNews';

interface ClubPage {
  id: string; name: string; short: string; color: string; foreign: boolean; own: boolean; place: string; league: { id: string; name: string } | null;
  arena: { name: string | null; capacity: number } | null; position: number | null; record: string | null; prestige: number; payroll: number; objective: string | null;
  comps: { id: string; name: string; eliminated: string | null }[]; last: FixtureView[]; next: FixtureView[]; versus: FixtureView[];
  titles: { season: number; name: string }[]; starters: string[]; players: PlayerRow[]; moves: Move[];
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

/** Ficha de un club: de la liga o extranjero */
export function ClubView({ id }: { id: string }) {
  const { saveId, state } = useGame();
  const { data: c, error } = useLoad<ClubPage>(`/api/saves/${saveId}/clubs/${id}`, [state.date]);
  if (!c || c.id !== id) return <Loading error={error} />;
  const seasons = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
  const facts: [string, string][] = [
    ...(c.league ? [['Liga', c.league.name] as [string, string]] : []),
    ...(c.position ? [['Puesto', `${c.position}.º${c.record ? ` (${c.record})` : ''}`] as [string, string]] : []),
    ['Prestigio', `${c.prestige}/100`],
    [c.foreign ? 'Sueldos (estimado)' : 'Masa salarial', money(c.payroll)],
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
      <div className="club-cols">
        <section className="panel"><h2>Últimos partidos</h2><Games list={c.last} clubId={c.id} empty="Todavía no ha jugado." /></section>
        <section className="panel"><h2>Próximos partidos</h2><Games list={c.next} clubId={c.id} empty="Sin partidos pendientes." /></section>
        {!c.own && c.versus.length > 0 && <section className="panel"><h2>Contra tu equipo</h2><Games list={c.versus} clubId={c.id} empty="" /></section>}
        {c.titles.length > 0 && <section className="panel"><h2>Palmarés en la partida</h2><ul className="plain">{c.titles.map((t, i) => <li key={i}>{t.name}, {seasons(t.season)}</li>)}</ul></section>}
      </div>
      <section className="panel"><h2>Plantilla</h2><PlayerTable players={c.players} starters={c.starters} /></section>
      {c.moves.length > 0 && <section className="panel"><h2>Altas y bajas de la temporada</h2><MoveList moves={c.moves} clubId={c.id} /></section>}
    </div>
  );
}
