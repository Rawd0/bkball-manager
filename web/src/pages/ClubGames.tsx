import './Competition.css';
import { fixtureLabel, type FixtureView, shortDate } from '../api';
import { Crest } from './shared';

/** Partidos vistos desde un club: rival, ronda y resultado */
export function ClubGames({ list, clubId, empty = '' }: { list: FixtureView[]; clubId: string; empty?: string }) {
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
            {r && <b className={us > them ? 'win' : 'loss'}>{us}-{them}{r.ot ? <small> pr.</small> : ''}</b>}
          </>
        );
        return <li key={f.id}>{r?.gameId ? <a href={'#/partido/' + r.gameId}>{body}</a> : <span>{body}</span>}</li>;
      })}
    </ul>
  );
}
