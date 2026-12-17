import { useState } from 'react';
import { money, type PlayerRow } from '../api';
import { useGame } from '../App';
import { Loading, PlayerTable, useLoad } from './shared';

const POS = ['Todos', 'B', 'E', 'A', 'AP', 'P'];

export function Market() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<PlayerRow[]>(`/api/saves/${saveId}/free-agents`, [state.date]);
  const [pos, setPos] = useState('Todos');
  const [maxAge, setMaxAge] = useState(40);
  const [affordable, setAffordable] = useState(false);
  if (!data) return <Loading error={error} />;
  const club = state.club!;
  const room = club.salaryBudget - club.payroll;
  const list = data.filter(p => (pos === 'Todos' || p.pos === pos) && p.age <= maxAge && (!affordable || (p.asking ?? 0) <= room));
  return (
    <div>
      <div className="page-head">
        <h1>Mercado de agentes libres</h1>
        <p className="muted">
          Margen salarial: <strong className={room < 0 ? 'neg' : ''}>{money(room)}</strong> ({money(club.payroll)} de {money(club.salaryBudget)}).
          {' '}Plantilla: {club.rosterSize} de 18. Abre la ficha de un jugador para hacerle una oferta.
          {state.phase === 'playoffs' && ' El mercado está cerrado durante los playoffs.'}
        </p>
      </div>
      <div className="filters">
        <div className="tabs">{POS.map(p => <button key={p} className={pos === p ? 'on' : ''} onClick={() => setPos(p)}>{p}</button>)}</div>
        <label className="field inline"><span>Edad máxima</span>
          <select value={maxAge} onChange={e => setMaxAge(Number(e.target.value))}>{[21, 24, 27, 30, 33, 40].map(a => <option key={a} value={a}>{a === 40 ? 'Cualquiera' : a}</option>)}</select>
        </label>
        <label className="check"><input type="checkbox" checked={affordable} onChange={e => setAffordable(e.target.checked)} /> Solo los que caben en el presupuesto</label>
      </div>
      {list.length === 0 ? <p className="muted">Ningún jugador cumple los filtros.</p> : (
        <PlayerTable players={list} extra={[{ header: 'Pide', cell: p => <span className={(p.asking ?? 0) > room ? 'neg' : ''}>{money(p.asking)}</span> }]} />
      )}
    </div>
  );
}
