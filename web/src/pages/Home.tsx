import './Home.css';
import { fixtureLabel, longDate, money } from '../api';
import { Inbox } from './Inbox';
import { WeekStrip } from './Advance';
import { useGame } from '../App';
import { TeamStatusPanel, useLoad } from './shared';

export function Home() {
  const { state } = useGame();
  const club = state.club!;

  const next = state.nextFixture;
  const last = state.lastFixture;
  const confidence = club.boardConfidence;
  return (
    <div className="home">
      <div className="home-main">
        <header className="day-plan">
          <div>
            <small>{longDate(state.date)}</small>
            <h1>{state.live ? 'Partido en directo' : state.prematch ? 'Día de partido' : club.name}</h1>
            {next && <span>{next.home.name} contra {next.away.name}</span>}
          </div>
          <a href={state.live ? '#/directo' : state.prematch ? '#/previa' : '#/calendario'}>
            {state.live ? 'Volver a la pista' : state.prematch ? 'Preparar partido' : 'Ver calendario'}
          </a>
        </header>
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
          {next && (
            <li>
              <span>Próximo partido</span>
              <b>{(() => { const d = Math.round((Date.parse(next.date) - Date.parse(state.date)) / 864e5); return d <= 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`; })()}</b>
            </li>
          )}
          <li>
            <span>Junta</span>
            <b className={confidence < 30 ? 'neg' : ''}>{confidence}/100</b>
          </li>
        </ul>
        <WeekStrip />
        <Inbox />
      </div>
      <aside className="home-side">
        <section className="panel">
          <h2>Próximo partido</h2>
          {next ? (
            <div className="match-card">
              <span>{next.comp === 'liga' ? `Liga Endesa, ${fixtureLabel(next).toLowerCase()}` : fixtureLabel(next)}</span>
              <strong>{next.home.name}</strong>
              <em>contra</em>
              <strong>{next.away.name}</strong>
              <time>{longDate(next.date)}{next.neutral ? ', pista neutral' : ''}</time>
            </div>
          ) : <p className="muted">{state.phase === 'offseason' ? 'La temporada ha terminado. Renueva contratos y pulsa Continuar para empezar la siguiente.' : 'Sin partidos pendientes.'}</p>}
        </section>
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
                  <span className="muted">{c.champion ? (c.champion.name === club.name ? '¡Campeones!' : c.eliminatedIn ? `Eliminados en ${c.eliminatedIn.toLowerCase()}` : 'Terminada')
                    : c.eliminatedIn ? `Eliminados en ${c.eliminatedIn.toLowerCase()}` : c.stage}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {last?.result && (
          <section className="panel">
            <h2>Último resultado</h2>
            <a className="result-line" href={'#/partido/' + last.result.gameId}>
              <span>{last.home.short}</span><b>{last.result.home}</b><i>–</i><b>{last.result.away}</b><span>{last.away.short}</span>
            </a>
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
        {state.champions.length > 0 && (
          <section className="panel">
            <h2>Palmarés de la liga</h2>
            <ul className="plain">
              {state.champions.slice().reverse().map(c => <li key={c.season}>{c.season}-{(c.season + 1) % 100}: {c.name}</li>)}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
