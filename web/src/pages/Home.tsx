import './Home.css';
import { fixtureLabel, inStage, longDate, money, type Standing } from '../api';
import { Inbox } from './Inbox';
import { WeekStrip } from './Advance';
import { useGame } from '../App';
import { Crest, TeamStatusPanel } from './shared';

export function Home() {
  const { state } = useGame();
  const club = state.club!;

  const last = state.lastFixture;
  const confidence = club.boardConfidence;
  const place = club.position;
  const champions = state.champions.filter(c => (c.league ?? 'acb') === club.league.id);
  return (
    <div className="home">
      <div className="home-main">
        <MatchHero />
        <ul className="today" aria-label="Resumen del día">
          <li>
            <span>Buzón</span>
            <a href="#/buzon?filtro=todo"><b>{state.unread}</b> sin leer{state.pending > 0 && <>, <b>{state.pending}</b> por decidir</>}</a>
          </li>
          {last?.result && (() => {
            const us = last.home.id === club.id;
            const [a, b] = us ? [last.result.home, last.result.away] : [last.result.away, last.result.home];
            return (
              <li className={a > b ? 'won' : 'lost'}>
                <span>Último partido</span>
                <a href={'#/partido/' + last.result.gameId}>{a > b ? 'Victoria' : 'Derrota'} {a}-{b} {us ? 'ante' : 'en'} {us ? last.away.short : last.home.short}</a>
              </li>
            );
          })()}
          <li className="t-place">
            <span>Puesto en la liga</span>
            <a href="#/clasificacion">{state.places.length ? `${place}.º` : 'Aún no ha empezado'}</a>
            {state.places.length > 1 && <PlaceSpark places={state.places} cut={club.league.id === 'feb' ? 9.5 : 8.5} />}
          </li>
          <li className={confidence < 30 ? 'lost' : ''}>
            <span>Confianza de la junta</span>
            <a href="#/carrera" className={confidence < 30 ? 'neg' : ''}>{confidence}/100</a>
          </li>
        </ul>
        <WeekStrip />
        <Inbox />
      </div>
      <aside className="home-side">
        {state.status && (
          <section className="panel">
            <h2>Estado del equipo</h2>
            <TeamStatusPanel status={state.status} />
          </section>
        )}
        {state.comps.length > 0 && (
          <section className="panel">
            <h2>Copa y Europa</h2>
            <ul className="plain comps-mini">
              {state.comps.map(c => (
                <li key={c.id}>
                  <a href={'#/competiciones/' + c.id}><strong>{c.name}</strong></a>
                  <span className="muted">{c.champion ? (c.champion.name === club.name ? '¡Campeones!' : c.eliminatedIn ? `Eliminados en ${inStage(c.eliminatedIn)}` : 'Terminada')
                    : c.eliminatedIn ? `Eliminados en ${inStage(c.eliminatedIn)}` : c.stage}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="panel">
          <h2>La junta</h2>
          <p className="objective">Objetivo: {club.objective}.</p>
          <div className="meter" aria-label={`Confianza ${confidence} de 100`}>
            <div style={{ width: confidence + '%' }} className={confidence < 35 ? 'bad' : confidence < 60 ? 'mid' : 'good'} />
          </div>
          <p className="muted">Confianza {confidence}/100</p>
          <dl className="facts">
            <div><dt>Presupuesto salarial</dt><dd>{money(club.salaryBudget)}</dd></div>
            <div><dt>Masa salarial</dt><dd className={club.payroll > club.salaryBudget ? 'neg' : ''}>{money(club.payroll)}</dd></div>
            <div><dt>Caja</dt><dd className={club.balance < 0 ? 'neg' : ''}>{money(club.balance)}</dd></div>
          </dl>
        </section>
        {champions.length > 0 && (
          <section className="panel">
            <h2>Campeones de {club.league.the}</h2>
            <ul className="plain">
              {champions.slice().reverse().map(c => <li key={c.season}>{c.season}-{(c.season + 1) % 100}: {c.name}</li>)}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}

/** Puesto tras cada jornada: arriba, los primeros */
export function PlaceSpark({ places, cut = 8.5, width = 132, height = 34 }: { places: number[]; cut?: number; width?: number; height?: number }) {
  const n = 18, X = (i: number) => 4 + (i / Math.max(1, places.length - 1)) * (width - 10), Y = (p: number) => 4 + ((p - 1) / (n - 1)) * (height - 8);
  const d = places.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p).toFixed(1)}`).join('');
  const last = places.length - 1;
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Evolución: empezasteis ${places[0]}.º y vais ${places[last]}.º`}>
      <line x1="0" x2={width} y1={Y(cut)} y2={Y(cut)} className="spark-cut" />
      <path d={d} className="spark-line" />
      <circle cx={X(last)} cy={Y(places[last])} r="3.5" className="spark-dot" />
    </svg>
  );
}

const Last5 = ({ v }: { v: string }) => <span className="mh-form" aria-label={`Últimos partidos: ${[...v].map(c => (c === 'V' ? 'victoria' : 'derrota')).join(', ')}`}>{[...v].map((c, i) => <i key={i} className={c === 'V' ? 'w' : 'l'}>{c}</i>)}</span>;

/** Próximo partido: los dos equipos, cómo llegan y cuándo se juega */
function MatchHero() {
  const { state } = useGame();
  const club = state.club!, f = state.nextFixture, m = state.matchup;
  if (!f) {
    return (
      <header className="day-plan mh-none">
        <div><small>{longDate(state.date)}</small><h1>{club.name}</h1><span>{state.phase === 'offseason' ? 'La temporada ha terminado. Renueva contratos y pulsa Continuar para empezar la siguiente.' : state.leagueStage === 'done' ? 'Tu temporada ha terminado. Las demás ligas siguen: pulsa Continuar para llegar al cierre del curso.' : 'Sin partidos pendientes.'}</span></div>
      </header>
    );
  }
  const d = Math.round((Date.parse(f.date) - Date.parse(state.date)) / 864e5);
  const when = state.live ? 'En directo' : d <= 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`;
  const side = (t: typeof f.home, s: Standing | null, home: boolean) => (
    <a className={'mh-team' + (home ? '' : ' away')} href={'#/club/' + t.id}>
      <Crest club={t} size="lg" />
      <strong>{t.name}</strong>
      <span className="mh-rec">{s ? `${s.place}.º, ${s.w}-${s.l}` : t.foreign ? (t.country === 'Segunda FEB' ? 'Equipo de Segunda FEB' : 'Rival europeo') : 'Aún sin jugar'}</span>
      {s && <Last5 v={s.last5} />}
    </a>
  );
  return (
    <header className="day-plan match-hero" style={{ ['--a' as string]: f.home.color, ['--b' as string]: f.away.color }}>
      <h1 className="sr-only">{f.home.name} contra {f.away.name}</h1>
      {side(f.home, m?.home ?? null, true)}
      <div className="mh-mid">
        <small>{f.comp === 'liga' ? `${f.compName}, ${fixtureLabel(f).toLowerCase()}` : fixtureLabel(f)}</small>
        <b>{when}</b>
        <time>{longDate(f.date)}</time>
        <span>{f.neutral ? 'Pista neutral' : m?.arena ?? ''}</span>
        <a className="mh-go" href={state.live ? '#/directo' : state.prematch ? '#/previa' : '#/tactica'}>{state.live ? 'Volver a la pista' : state.prematch ? 'Preparar partido' : 'Preparar el equipo'}</a>
      </div>
      {side(f.away, m?.away ?? null, false)}
    </header>
  );
}
