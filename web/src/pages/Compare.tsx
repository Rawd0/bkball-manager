import './Management.css';
import { Fragment, useEffect, useRef, useState } from 'react';
import { replaceHash } from '../history';
import { api, money, type PlayerDetail, type PlayerRow, type Shown, metres } from '../api';
import { go, useGame } from '../App';
import { Attr, Loading, PlayerAvatar, useChange, useLoad } from './shared';
import { Radar } from './Radar';

const MAX = 4;
const KEY = 'bkball.compare';

/** Lista del comparador: la de la dirección (#/comparar?ids=a,b) o la última usada */
export function compareIds(): string[] {
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '').get('ids');
  if (q) return q.split(',').filter(Boolean).slice(0, MAX);
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).slice(0, MAX); } catch { return []; }
}

/** Añade un jugador al comparador y abre la página */
export function addToCompare(id: string) {
  const ids = [...compareIds().filter(x => x !== id), id].slice(-MAX);
  go('comparar?ids=' + ids.join(','));
}

const mid = (v: Shown | undefined | null) => (v == null ? null : Array.isArray(v) ? (v[0] + v[1]) / 2 : v);

interface Hit { id: string; name: string; pos: string; team: string; own: boolean }

export function Compare() {
  const { saveId, state } = useGame();
  const [ids, setIds] = useState<string[]>(compareIds);
  const [players, setPlayers] = useState<Record<string, PlayerDetail>>({});
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const { data: squad } = useLoad<{ players: PlayerRow[] }>(`/api/saves/${saveId}/squad`, [state.date]);

  // La fecha de los datos: si han pasado días desde la última vez, se piden otra vez
  const day = useRef(state.date);
  useChange(() => {
    try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* sin almacenamiento */ }
    const hash = 'comparar' + (ids.length ? '?ids=' + ids.join(',') : '');
    if (location.hash !== '#/' + hash) replaceHash('#/' + hash);
    const old = day.current !== state.date;
    day.current = state.date;
    for (const id of ids) if (old || !players[id]) {
      api.get<PlayerDetail>(`/api/saves/${saveId}/players/${id}`).then(p => setPlayers(old => ({ ...old, [id]: p }))).catch(() => setIds(old => old.filter(x => x !== id)));
    }
  }, [ids, saveId, state.date]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = window.setTimeout(() => { api.get<Hit[]>(`/api/saves/${saveId}/player-search?q=${encodeURIComponent(q)}`).then(setHits).catch(() => setHits([])); }, 250);
    return () => window.clearTimeout(t);
  }, [q, saveId]);

  const add = (id: string) => { if (!ids.includes(id)) setIds(old => [...old, id].slice(-MAX)); setQ(''); setHits([]); };
  const remove = (id: string) => setIds(old => old.filter(x => x !== id));
  const list = ids.map(id => players[id]).filter(Boolean);
  const groups = list[0]?.groups ?? [];

  /** Fila: el mejor valor de la fila se resalta (o el menor, si menos es mejor) */
  const row = (label: string, get: (p: PlayerDetail) => number | null, show: (p: PlayerDetail) => React.ReactNode, lowerIsBetter = false) => {
    const vals = list.map(get);
    const known = vals.filter((v): v is number => v != null);
    // Solo se resalta si hay diferencias (si todos empatan, nadie destaca)
    const best = known.length > 1 && new Set(known).size > 1 ? (lowerIsBetter ? Math.min(...known) : Math.max(...known)) : null;
    return (
      <tr key={label}>
        <th className="l" scope="row">{label}</th>
        {list.map((p, i) => <td key={p.id} className={'c' + (best != null && vals[i] === best ? ' cmp-best' : '')}>{show(p)}</td>)}
      </tr>
    );
  };
  const num = (v: number | null | undefined, d = 1) => (v == null ? '—' : v.toLocaleString('es-ES', { maximumFractionDigits: d }));

  return (
    <div className="compare">
      <div className="page-head">
        <h1>Comparar jugadores</h1>
        <p className="muted">Hasta {MAX} jugadores, tuyos o de otros equipos. De los que no son tuyos se ve lo que sabes por el ojeo: con horquillas, compara el punto medio.</p>
      </div>
      <section className="panel cmp-pick">
        <label>
          <span>Añadir de tu plantilla</span>
          <select value="" onChange={e => e.target.value && add(e.target.value)} disabled={ids.length >= MAX}>
            <option value="">Elige un jugador…</option>
            {squad?.players.filter(p => !ids.includes(p.id)).map(p => <option key={p.id} value={p.id}>{p.pos} {p.name}</option>)}
          </select>
        </label>
        <label className="cmp-search">
          <span>Buscar cualquier jugador</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre, al menos 2 letras" disabled={ids.length >= MAX} />
          {hits.length > 0 && (
            <ul className="cmp-hits" role="listbox">
              {hits.map(h => <li key={h.id}><button type="button" onClick={() => add(h.id)}>{h.name} <small className="muted">{h.pos}, {h.own ? 'tu equipo' : h.team}</small></button></li>)}
            </ul>
          )}
        </label>
      </section>

      {ids.length === 0 && <p className="muted">Añade jugadores para compararlos. También puedes hacerlo con el botón «Comparar» de la ficha de cualquier jugador.</p>}
      {ids.length > 0 && list.length < ids.length && <Loading />}
      {list.length === 2 && ids.length === 2 && list[0].profile && list[1].profile && (
        <section className="panel cmp-radar">
          <h2>Cara a cara</h2>
          <Radar axes={list[0].profile.axes} name={`${list[0].name} (${list[0].profile.style.toLowerCase()})`} other={list[1].profile.axes} otherName={`${list[1].name} (${list[1].profile.style.toLowerCase()})`} />
        </section>
      )}
      {list.length > 0 && list.length === ids.length && (
        <section className="panel">
          <div className="scroll">
            <table className="grid cmp-table">
              <thead>
                <tr>
                  <th />
                  {list.map(p => (
                    <th key={p.id} className="c cmp-head">
                      <PlayerAvatar portrait={p.portrait} />
                      <a href={'#/jugador/' + p.id}>{p.name}</a>
                      <small>{p.pos}, {p.age} años, {p.own ? 'tu equipo' : p.teamShort ?? 'libre'}</small>
                      <button className="btn link-btn" onClick={() => remove(p.id)} aria-label={`Quitar a ${p.name}`}>Quitar</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="cmp-sec"><th colSpan={list.length + 1}>Resumen</th></tr>
                {row('Media', p => mid(p.rating), p => <Attr v={p.rating} />)}
                {row('Proyección', () => null, p => p.potential)}
                {row('Altura', p => p.heightCm, p => metres(p.heightCm) + ' m')}
                {row('Edad', () => null, p => p.age)}
                {row('Sueldo', p => p.salary, p => (p.salary ? money(p.salary) : '—'), true)}
                {row('Contrato', () => null, p => (p.years ? `${p.years} ${p.years === 1 ? 'temporada' : 'temporadas'}` : '—'))}
                <tr className="cmp-sec"><th colSpan={list.length + 1}>Esta temporada (por partido)</th></tr>
                {row('Partidos', p => p.gp, p => p.gp)}
                {row('Minutos', p => p.min, p => num(p.min))}
                {row('Puntos', p => p.pts, p => num(p.pts))}
                {row('Rebotes', p => p.reb, p => num(p.reb))}
                {row('Asistencias', p => p.ast, p => num(p.ast))}
                {row('Valoración', p => p.pir, p => num(p.pir))}
                {row('T2 %', p => p.shooting.fg2, p => num(p.shooting.fg2))}
                {row('T3 %', p => p.shooting.fg3, p => num(p.shooting.fg3))}
                {row('TL %', p => p.shooting.ft, p => num(p.shooting.ft))}
                {groups.map(g => (
                  <Fragment key={g.group}>
                    <tr className="cmp-sec"><th colSpan={list.length + 1}>{g.group}</th></tr>
                    {g.attrs.map(a => row(a.label, p => mid(p.attrs[a.key]), p => <Attr v={p.attrs[a.key]} />))}
                  </Fragment>
                ))}
                <tr className="cmp-sec"><th colSpan={list.length + 1}>Personalidad</th></tr>
                {row('Rasgos', () => null, p => (p.traits ? (p.traits.length ? p.traits.map(t => t.label).join(', ') : 'Sin rasgos destacados') : 'Sin informe'))}
              </tbody>
            </table>
          </div>
          <p className="muted legend">En verde, el mejor de cada fila (en el sueldo, el más barato).</p>
        </section>
      )}
    </div>
  );
}
