import { useCallback, useEffect, useState } from 'react';
import { api, attrClass, money, type PlayerRow } from '../api';

/** Carga datos de la API y los recarga cuando cambia la clave */
export function useLoad<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!url) return;
    api.get<T>(url).then(d => { setData(d); setError(''); }).catch(e => setError(e.message));
  }, [url]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload, ...deps]);
  return { data, error, reload };
}

export function Attr({ v }: { v: number }) {
  return <span className={'attr ' + attrClass(v)}>{v}</span>;
}

export function Morale({ v }: { v: number }) {
  const label = v >= 80 ? 'Muy alta' : v >= 60 ? 'Buena' : v >= 40 ? 'Normal' : v >= 25 ? 'Baja' : 'Muy baja';
  return <span className={'morale m' + Math.min(4, Math.floor(v / 20))} title={`Moral ${Math.round(v)}/100`}>{label}</span>;
}

export function Loading({ error }: { error?: string }) {
  return error ? <p className="error">{error}</p> : <p className="muted">Cargando…</p>;
}

type SortKey = keyof PlayerRow;

/** Tabla de jugadores con orden por columna */
export function PlayerTable({ players, starters, extra, showTeam }: {
  players: PlayerRow[];
  starters?: string[];
  extra?: { header: string; cell: (p: PlayerRow) => React.ReactNode }[];
  showTeam?: boolean;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const rows = sort
    ? [...players].sort((a, b) => {
      const va = a[sort.key] ?? 0, vb = b[sort.key] ?? 0;
      return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir;
    })
    : players;
  const th = (label: string, key: SortKey, cls = 'r') => (
    <th className={cls + ' sortable'} onClick={() => setSort(s => ({ key, dir: s?.key === key && s.dir === -1 ? 1 : -1 }))}
      aria-sort={sort?.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      {label}
    </th>
  );
  return (
    <div className="scroll">
      <table className="grid players">
        <thead>
          <tr>
            {th('Pos', 'position', 'c')}
            {th('Jugador', 'name', 'l')}
            {showTeam && th('Equipo', 'teamShort', 'l')}
            {th('Edad', 'age')}
            {th('Alt.', 'heightCm')}
            <th className="l">Origen</th>
            {th('Media', 'ratingRaw')}
            {th('Moral', 'morale', 'l')}
            {th('PJ', 'gp')}
            {th('Min', 'min')}
            {th('Pts', 'pts')}
            {th('Reb', 'reb')}
            {th('Ast', 'ast')}
            {th('Val', 'pir')}
            {th('Salario', 'salary')}
            {th('Años', 'years')}
            {extra?.map(e => <th key={e.header} className="r">{e.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(p => (
            <tr key={p.id} className={starters?.includes(p.id) ? 'starter' : ''}>
              <td className="c"><span className="pos">{p.pos}</span></td>
              <td className="l"><a className="strong" href={'#/jugador/' + p.id}>{p.name}</a>{p.homegrown && <span className="tag" title="Jugador de formación">F</span>}</td>
              {showTeam && <td className="l">{p.teamShort ?? 'Libre'}</td>}
              <td className="r">{p.age}</td>
              <td className="r">{(p.heightCm / 100).toFixed(2)}</td>
              <td className="l">{p.nationality}</td>
              <td className="r"><Attr v={p.rating} /></td>
              <td className="l"><Morale v={p.morale} /></td>
              <td className="r">{p.gp}</td>
              <td className="r">{p.min || '—'}</td>
              <td className="r">{p.pts || '—'}</td>
              <td className="r">{p.reb || '—'}</td>
              <td className="r">{p.ast || '—'}</td>
              <td className="r">{p.pir || '—'}</td>
              <td className="r">{money(p.salary)}</td>
              <td className="r">{p.years ?? '—'}</td>
              {extra?.map(e => <td key={e.header} className="r">{e.cell(p)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
