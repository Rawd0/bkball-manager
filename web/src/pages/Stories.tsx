import { useState } from 'react';
import { longDate } from '../api';
import { useGame } from '../App';
import { Crest, Loading, PlayerAvatar, useLoad } from './shared';
import './Stories.css';

interface Story {
  id: string; kind: string; label: string; title: string; since: string; last: string; closed: string | null; next: string | null;
  player: { id: string; name: string; portrait: string | null } | null; club: { id: string; name: string; short: string; color: string } | null;
  beats: { date: string; text: string }[];
}
const SHOWN = 3;

/** Historias: lo que has ido haciendo y sigue teniendo consecuencias */
export function Stories() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<{ open: Story[]; closed: Story[] }>(`/api/saves/${saveId}/stories`, [state.date]);
  const [kind, setKind] = useState('');
  if (!data) return <Loading error={error} />;
  const kinds = [...new Map(data.open.map(s => [s.kind, s.label]))], on = kinds.some(([k]) => k === kind) ? kind : '', list = data.open.filter(s => !on || s.kind === on);
  return (
    <div className="stories">
      <div className="page-head">
        <h1>Historias</h1>
        <p className="muted">Cesiones, exjugadores, fichajes que no salieron y cuentas pendientes. Vuelven solas cuando pasa algo que las toca.</p>
      </div>
      {kinds.length > 1 && (
        <div className="tabs" role="group" aria-label="Tipo de historia">
          {[['', 'Todas'], ...kinds].map(([k, l]) => <button key={k} aria-pressed={on === k} className={on === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}
        </div>
      )}
      {list.length ? <ul className="st-list">{list.map(s => <Row key={s.id} s={s} />)}</ul>
        : <section className="panel"><p className="muted">Aún no hay ninguna abierta. Empezarán con tus cesiones, ventas, fichajes fallidos y eliminatorias.</p></section>}
      {data.closed.length > 0 && (
        <details className="st-closed">
          <summary>Cerradas ({data.closed.length})</summary>
          <ul className="st-list">{data.closed.map(s => <Row key={s.id} s={s} />)}</ul>
        </details>
      )}
    </div>
  );
}

function Row({ s }: { s: Story }) {
  const [all, setAll] = useState(false), beats = all ? s.beats : s.beats.slice(-SHOWN), hidden = s.beats.length - beats.length;
  const to = s.player ? 'jugador/' + s.player.id : s.club ? 'club/' + s.club.id : null;
  return (
    <li className="panel">
      {s.player ? <PlayerAvatar portrait={s.player.portrait} /> : s.club ? <Crest club={s.club} /> : <span />}
      <div>
        <h2>{to ? <a href={'#/' + to}>{s.title}</a> : s.title}</h2>
        <p className="st-kind">{s.label}{s.player && s.club && <>. Ahora en <a href={'#/club/' + s.club.id}>{s.club.name}</a></>}</p>
        {hidden > 0 && <button className="link" onClick={() => setAll(true)}>Ver desde el principio ({hidden} más)</button>}
        <ol className="st-beats">{beats.map((b, i) => <li key={b.date + i}><time dateTime={b.date}>{longDate(b.date)}</time><span>{b.text}</span></li>)}</ol>
        {s.next && <p className="st-next">{s.next}</p>}
      </div>
    </li>
  );
}
