import './Competition.css';
import { useState } from 'react';
import { longDate, type PressItem } from '../api';
import { useGame } from '../App';
import { Loading, useLoad } from './shared';

const TAG: Record<string, string> = { jugador: 'Jugadores', equipo: 'Equipo', liga: 'Liga', vestuario: 'Vestuario' };

export function Press() {
  const { saveId, state } = useGame();
  const [mine, setMine] = useState(false);
  const { data, error } = useLoad<PressItem[]>(`/api/saves/${saveId}/press${mine ? '?mine=1' : ''}`, [state.date]);
  if (!data) return <Loading error={error} />;
  const [lead, ...rest] = data;
  return (
    <div className="press">
      <div className="page-head row-between">
        <div>
          <h1>Prensa</h1>
          <p className="muted">Lo que se publica sobre tu equipo y la liga.</p>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={!mine} className={!mine ? 'on' : ''} onClick={() => setMine(false)}>Toda la liga</button>
          <button role="tab" aria-selected={mine} className={mine ? 'on' : ''} onClick={() => setMine(true)}>Mi equipo</button>
        </div>
      </div>
      {!lead && <p className="muted">Todavía no hay noticias. La prensa empieza a escribir cuando arranca la liga.</p>}
      {lead && (
        <article className="press-lead" style={lead.clubColor ? { borderColor: lead.clubColor } : undefined}>
          <span className="press-meta">{TAG[lead.tag]}{lead.clubShort ? `, ${lead.clubShort}` : ''}. {longDate(lead.date)}</span>
          <h2>{lead.playerId ? <a href={'#/jugador/' + lead.playerId}>{lead.headline}</a> : lead.headline}</h2>
          <p>{lead.body}</p>
        </article>
      )}
      <div className="press-grid">
        {rest.map(p => (
          <article key={p.id} className="press-item">
            <span className="press-meta">{TAG[p.tag]}{p.clubShort ? `, ${p.clubShort}` : ''}. {longDate(p.date)}</span>
            <h3>{p.playerId ? <a href={'#/jugador/' + p.playerId}>{p.headline}</a> : p.headline}</h3>
            <p>{p.body}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
