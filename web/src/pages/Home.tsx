import { useEffect } from 'react';
import { api, fixtureLabel, longDate, money, type NewsItem } from '../api';
import { useGame } from '../App';
import './Home.css';
import { Crest, TeamStatusPanel, useLoad } from './shared';

export function Home() {
  const { saveId, state, refresh } = useGame();
  const { data: news } = useLoad<NewsItem[]>(`/api/saves/${saveId}/news`, [state.date, state.phase]);
  const { data: standings } = useLoad<{ table: { clubId: string; last5: string }[] }>(
    `/api/saves/${saveId}/standings`, [state.date, state.phase]);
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
  const priority = (n: NewsItem) =>
    /lesi[oó]n|lesionad|baja médica|oferta|contrato|renovaci[oó]n|junta|injury|offer|contract|board/i.test(n.kind + ' ' + n.title);
  const ordered = news?.slice().sort((a, b) => Number(priority(b)) - Number(priority(a)));
  return (
    <div className="home today">
      <section className="today-game">
        {next ? (
          <>
            <h2>{state.live ? 'Partido en directo' : 'Próximo partido'}</h2>
            <p>{next.comp === 'liga' ? 'Liga Endesa, ' : ''}{fixtureLabel(next)}. {longDate(next.date)}{next.neutral ? ', pista neutral' : ''}</p>
            <div className="today-pair">
              {[next.home, next.away].map(side => {
                const form = standings?.table.find(row => row.clubId === side.id)?.last5;
                return (
                  <div key={side.id}>
                    <Crest club={side} />
                    <strong>{side.name}</strong>
                    {form ? <span aria-label="Últimos resultados en liga">{[...form].map((c, i) =>
                      <i key={i} title={c === 'V' ? 'Victoria' : 'Derrota'}>{c}</i>)}</span>
                      : <small>Sin forma de liga disponible</small>}
                  </div>
                );
              })}
            </div>
          </>
        ) : <h2>{state.phase === 'offseason' ? 'Fin de temporada' : 'Sin partidos pendientes'}</h2>}
        <a href={state.live ? '#/directo' : next ? '#/tactica' : '#/plantilla'}>
          {state.live ? 'Volver al partido' : next ? 'Preparar el partido' : 'Revisar contratos'}
        </a>
        {state.phase === 'offseason' && <p>Renueva contratos y pulsa Continuar para empezar la siguiente temporada.</p>}
      </section>
      <section className="panel news">
        <h2>Hoy en el club</h2>
        {confidence < 35 && <p className="neg">La confianza de la junta es baja ({confidence}/100). Objetivo: {club.objective}.</p>}
        {club.payroll > club.salaryBudget && <a className="neg" href="#/finanzas">Revisar exceso salarial de {money(club.payroll - club.salaryBudget)}</a>}
        <h3>Bandeja de entrada</h3>
        {!news && <p className="muted">Cargando…</p>}
        {news?.length === 0 && <p className="muted">Sin mensajes.</p>}
        <ul>
          {ordered?.map(n => (
            <li key={n.id} className={(n.read ? '' : 'unread ') + 'k-' + n.kind}>
              <time>{priority(n) && <b>Destacado</b>}{longDate(n.date)}</time>
              <strong>{n.title}</strong>
              <p>{n.body}</p>
            </li>
          ))}
        </ul>
      </section>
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
