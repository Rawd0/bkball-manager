import { useEffect } from 'react';
import { api, fixtureLabel, longDate, money, type NewsItem } from '../api';
import { useGame } from '../App';
import { TeamStatusPanel, useLoad } from './shared';

export function Home() {
  const { saveId, state, refresh } = useGame();
  const { data: news } = useLoad<NewsItem[]>(`/api/saves/${saveId}/news`, [state.date, state.phase]);
  const club = state.club!;
  useEffect(() => {
    if (state.unread > 0) {
      const t = window.setTimeout(() => { api.post(`/api/saves/${saveId}/news/read`).then(refresh); }, 2500);
      return () => window.clearTimeout(t);
    }
  }, [state.unread, saveId, refresh]);

  const next = state.nextFixture;
  const last = state.lastFixture;
  const confidence = club.boardConfidence;
  return (
    <div className="home">
      <section className="panel news">
        <h2>Bandeja de entrada</h2>
        {!news && <p className="muted">Cargando…</p>}
        {news?.length === 0 && <p className="muted">Sin mensajes.</p>}
        <ul>
          {news?.map(n => (
            <li key={n.id} className={(n.read ? '' : 'unread ') + 'k-' + n.kind}>
              <time>{longDate(n.date)}</time>
              <strong>{n.title}</strong>
              <p>{n.body}</p>
            </li>
          ))}
        </ul>
      </section>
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
