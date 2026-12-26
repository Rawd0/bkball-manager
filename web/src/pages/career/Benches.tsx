import { useState } from 'react';
import { clubVars, EUROPE, type LeagueRef, money } from '../../api';
import { Crest } from '../Crest';
import { Flag } from '../Flag';

export interface Bench {
  id: string; name: string; short: string; color: string; city: string; league: LeagueRef & { country: string }; foreign: boolean;
  prestige: number; place: number | null; teams: number; salaryBudget: number; strength: number; objective: string;
  /** Competición europea que va a jugar; `europeKnown`: ya se han repartido las plazas */
  europe: string | null; europeKnown: boolean;
}
export interface Opening extends Bench { expected: number; chance: string; possible: boolean; asked: 'si' | 'no' | null; offered: boolean }
export interface CountryRow { id: string; name: string; league: string; here: boolean; on: boolean }
export interface OfferRow { newsId: string; title: string; type: 'job' | 'national'; clubId: string | null; country: string | null; bench: Bench | null }

const FLAG: Record<string, string> = { España: 'esp', Italia: 'ita', Alemania: 'ger', Francia: 'fra', Grecia: 'gre', Turquía: 'tur' };
/** Bandera y nombre de la liga; el país, solo si es otro */
export const LeagueTag = ({ b }: { b: Pick<Bench, 'league' | 'foreign'> }) => (
  <span className="bench-league"><Flag id={FLAG[b.league.country] ?? 'esp'} />{b.league.name}{b.foreign ? `, ${b.league.country}` : ''}</span>
);
const Facts = ({ b }: { b: Bench }) => (
  <dl className="bench-facts">
    <div><dt>Prestigio</dt><dd>{b.prestige}</dd></div>
    <div><dt>Plantilla</dt><dd>{b.strength}/20</dd></div>
    <div><dt>Masa salarial</dt><dd>{money(b.salaryBudget)}</dd></div>
    <div><dt>Último curso</dt><dd>{b.place ? `${b.place}.º de ${b.teams}` : '—'}</dd></div>
    {b.europeKnown && <div><dt>Europa</dt><dd>{b.europe ? EUROPE[b.europe] : 'No juega'}</dd></div>}
  </dl>
);
const Who = ({ b }: { b: Bench }) => (
  <>
    <Crest club={b} />
    <div className="bench-who"><a href={'#/club/' + b.id}>{b.name}</a><LeagueTag b={b} /></div>
  </>
);

/** Ofertas sin contestar: las de clubes, con su ficha; las de selecciones, en una línea */
export function Offers({ offers, busy, answer }: { offers: OfferRow[]; busy: boolean; answer: (newsId: string, option: 'accept' | 'reject') => void }) {
  if (!offers.length) return null;
  return (
    <section className="panel">
      <h2>Ofertas</h2>
      <ul className="benches">
        {offers.map(o => (
          <li key={o.newsId} className="bench bench-offer" style={clubVars(o.bench?.color ?? '#5a6675')}>
            {o.bench ? <><Who b={o.bench} /><Facts b={o.bench} /></> : <div className="bench-who wide"><strong>{o.title}</strong><span>Compatible con tu club.</span></div>}
            <div className="bench-do">
              <button className="btn primary" disabled={busy} onClick={() => answer(o.newsId, 'accept')}>Aceptar</button>
              <button className="btn" disabled={busy} onClick={() => answer(o.newsId, 'reject')}>Rechazar</button>
            </div>
            {o.bench && <p className="bench-note">Te pedirían {o.bench.objective}.{o.bench.foreign && ` Si aceptas, la partida se muda contigo a ${o.bench.league.country}, y las ligas de aquí siguen su camino desde fuera.`}</p>}
          </li>
        ))}
      </ul>
      {offers.some(o => o.bench) && <p className="muted small">Si aceptas la de un club, dejas el tuyo al pasar a la temporada nueva. Hasta entonces cierras el verano donde estás.</p>}
    </section>
  );
}

/** Cuántos banquillos se enseñan antes de pedir el resto */
const FIRST = 8;

/** Clubes que buscan entrenador, y ofrecerse a ellos. Los que ya te han hecho una oferta están arriba, en `Offers` */
export function Openings({ list, left, busy, apply }: { list: Opening[]; left: number; busy: boolean; apply: (id: string) => void }) {
  const [country, setCountry] = useState(''), [all, setAll] = useState(false);
  const countries = [...new Map(list.map(b => [b.league.country, 0])).keys()].map(k => ({ k, n: list.filter(b => b.league.country === k).length }));
  const cur = countries.some(c => c.k === country) ? country : '';
  const fit = cur ? list.filter(b => b.league.country === cur) : list, shown = all || fit.length <= FIRST + 2 ? fit : fit.slice(0, FIRST);
  return (
    <section className="panel">
      <div className="row-between"><h2>Banquillos libres</h2><span className="muted small" role="status">{left === 0 ? 'Ya te has ofrecido a tres clubes este verano' : `Puedes ofrecerte a ${left === 1 ? 'un club' : `${left} clubes`} más`}</span></div>
      <p className="muted small">Clubes que cambian de entrenador este verano. Contestan en el momento: cuenta tu reputación frente a su prestigio, si acabas de cumplir tu objetivo y si ya has dirigido fuera.</p>
      {countries.length > 1 && (
        <div className="bench-filter" role="group" aria-label="País">
          <button aria-pressed={!cur} className={cur ? '' : 'on'} onClick={() => setCountry('')}>Todos <span>{list.length}</span></button>
          {countries.map(c => <button key={c.k} aria-pressed={cur === c.k} className={cur === c.k ? 'on' : ''} onClick={() => setCountry(c.k)}><Flag id={FLAG[c.k] ?? 'esp'} />{c.k} <span>{c.n}</span></button>)}
        </div>
      )}
      <ul className="benches">
        {shown.map(b => (
          <li key={b.id} className="bench" style={clubVars(b.color)}>
            <Who b={b} /><Facts b={b} />
            <div className="bench-do">
              {b.asked ? <span className="bench-no">{b.asked === 'no' ? 'Ha dicho que no' : 'Rechazaste su oferta'}</span> : (
                <>
                  <span className={'bench-chance' + (b.possible ? '' : ' none')}>{b.chance}</span>
                  <button className="btn" disabled={busy || !left || !b.possible} onClick={() => apply(b.id)} aria-label={`Ofrecerme a ${b.name}`}>Ofrecerme</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {shown.length < fit.length && <button className="btn link-btn bench-more" onClick={() => setAll(true)}>Ver los {fit.length} banquillos</button>}
    </section>
  );
}

/** De qué países se escuchan ofertas. Se guarda al tocarlo */
export function Listen({ countries, change }: { countries: CountryRow[]; change: (ids: string[]) => void }) {
  if (countries.length < 2) return null;
  const on = countries.filter(c => c.on).map(c => c.id);
  return (
    <section className="panel">
      <h2>De dónde escuchas ofertas</h2>
      <p className="muted small">Al acabar la temporada te pueden llamar clubes de estas ligas. Si firmas por uno de otro país, sigues en la misma partida: cambian la liga, la copa y los cupos, y tu carrera continúa.</p>
      <div className="listen">
        {countries.map(c => (
          <label key={c.id} className={c.on ? 'on' : ''}>
            <input type="checkbox" checked={c.on} disabled={c.here} onChange={() => change(c.on ? on.filter(x => x !== c.id) : [...on, c.id])} />
            <Flag id={c.id} /><span><strong>{c.name}</strong><small>{c.here ? 'Donde estás ahora' : c.league}</small></span>
          </label>
        ))}
      </div>
    </section>
  );
}
