import './Team.css';
import { money, type ClubSummary, type PlayerRow, type TeamStatus } from '../api';
import { useGame } from '../App';
import { useState } from 'react';
import { Attr, Condition, Loading, PlayerAvatar, PlayerTable, TeamStatusPanel, useLoad } from './shared';

interface SquadData { club: ClubSummary; status: TeamStatus; starters: string[]; players: PlayerRow[] }

export function Squad() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<SquadData>(`/api/saves/${saveId}/squad`, [state.date]);
  const [view, setView] = useState<'lista' | 'puestos'>('lista');
  if (!data) return <Loading error={error} />;
  const c = data.club;
  // En España importa la nacionalidad (el cupo de formación va aparte); en los demás países, los que cuentan como nacionales
  const kind = (p: PlayerRow) => (state.country.id === 'esp' ? p.nationality : p.license === 'JFL' ? 'ESP' : p.license === 'EXT' ? 'EXT' : 'UE');
  const counts = { ESP: 0, UE: 0, EXT: 0 } as Record<string, number>;
  data.players.forEach(p => counts[kind(p)]++);
  return (
    <div>
      <div className="page-head roster-head">
        <h1>Plantilla</h1>
        <p className="muted">
          {data.players.length} jugadores. Masa salarial {money(c.payroll)} de {money(c.salaryBudget)}.
          {' '}{state.country.id === 'esp' ? 'Nacionales' : state.country.formed} {counts.ESP}, {state.country.id === 'esp' ? 'comunitarios' : 'otros comunitarios'} {counts.UE}, extracomunitarios {counts.EXT}.
          {' '}Los titulares aparecen resaltados; cámbialos en Táctica.
        </p>
      </div>
      <div className="roster-links">
        <a href="#/tactica">Elegir quinteto</a>
        <a href="#/entrenamiento">Ajustar entrenamiento</a>
        <a href="#/vestuario">Ver el vestuario</a>
        <strong>{data.players.filter(p => p.injury).length} de baja</strong>
        <div className="tabs" role="group" aria-label="Vista"><button aria-pressed={view === 'lista'} className={view === 'lista' ? 'on' : ''} onClick={() => setView('lista')}>Lista</button><button aria-pressed={view === 'puestos'} className={view === 'puestos' ? 'on' : ''} onClick={() => setView('puestos')}>Por puestos</button></div>
      </div>
      <TeamStatusPanel status={data.status} />
      {view === 'lista' ? <PlayerTable players={data.players} starters={data.starters} /> : <Depth players={data.players} starters={data.starters} />}
    </div>
  );
}

interface Need { position: number; first: number | null; leagueStarter: number; need: 'urgente' | 'mejorable' | 'profundidad' | 'cubierto'; note: string }
const NEED = { urgente: 'Hace falta', mejorable: 'Mejorable', profundidad: 'Falta fondo', cubierto: 'Cubierto' };
const PLACES = ['Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];

/** Quién hay en cada puesto, del mejor al peor, y quién puede ayudar desde otro */
function Depth({ players, starters }: { players: PlayerRow[]; starters: string[] }) {
  const { saveId, state } = useGame();
  const { data: needs } = useLoad<Need[]>(`/api/saves/${saveId}/market/needs`, [state.date]);
  return (
    <div className="depth">
      {PLACES.map((label, i) => {
        const pos = i + 1, own = players.filter(p => p.position === pos).sort((a, b) => b.ratingRaw - a.ratingRaw);
        const help = players.filter(p => p.position !== pos && (p.posFit?.[pos]?.value ?? 0) >= 80).sort((a, b) => b.ratingRaw * b.posFit![pos].value - a.ratingRaw * a.posFit![pos].value).slice(0, 3);
        const n = needs?.find(x => x.position === pos);
        return (
          <section key={label} className="panel dp-col">
            <div className="dp-head"><h2>{label}</h2>{n && <span className={'dp-need n-' + n.need}>{NEED[n.need]}</span>}</div>
            {n && <p className="muted small">El mejor: {n.first ?? '—'}. Titular medio de la liga: {n.leagueStarter}.</p>}
            <ul>
              {own.map(p => (
                <li key={p.id} className={starters.includes(p.id) ? 'starter' : p.injury ? 'out' : ''}>
                  <PlayerAvatar portrait={p.portrait} />
                  <span className="dp-name"><a href={'#/jugador/' + p.id}>{p.name}</a><small>{p.age} años{p.gp > 0 ? `, ${Math.round(p.min)} min` : ''}{p.injury ? `, ${p.injury.daysLeft} días de baja` : ''}</small></span>
                  <Attr v={p.rating} />
                  <Condition v={p.condition} injury={p.injury} />
                </li>
              ))}
              {own.length === 0 && <li className="dp-none muted">Nadie en este puesto</li>}
            </ul>
            {help.length > 0 && <div className="dp-help"><h3>Pueden ayudar</h3><p>{help.map((p, k) => <span key={p.id}>{k > 0 && ', '}<a href={'#/jugador/' + p.id}>{p.name}</a> <small className="muted">{p.posFit![pos].label.toLowerCase()}</small></span>)}</p></div>}
          </section>
        );
      })}
    </div>
  );
}
