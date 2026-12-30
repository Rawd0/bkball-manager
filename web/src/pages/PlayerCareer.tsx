import { useGame } from '../App';
import { dayText, LEAGUE_NAME, money, type PlayerDetail, seasonText } from '../api';
import { KIND } from './MarketNews';
import { PlayerGames } from './PlayerGames';
import { useSort } from './shared';

type Num = number | string | null;
interface Line { gp: number; min: Num; pts: number; reb: number; ast: number; pir: number }
interface SeasonRow extends Line { season: number; current: boolean; team: string; clubId: string | null; club: string; fg2: Num; fg3: Num; ft: Num }

const dec = (v: Num) => (v == null ? '—' : String(v).replace('.', ','));
const num = (v: Num) => (v == null ? null : typeof v === 'number' ? v : parseFloat(v.replace(',', '.')));
const avg = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const ClubName = ({ id, name }: { id: string | null; name: string }) => (id ? <a href={'#/club/' + id}>{name}</a> : <>{name}</>);

function seasonRows(p: PlayerDetail, season: number, home: string): SeasonRow[] {
  const unknown = (league?: string) => `${LEAGUE_NAME[league ?? 'acb'] ?? league} (sin club anotado)`;
  const now: SeasonRow[] = p.gp > 0 ? [{ season, current: true, team: p.abroad?.name ?? p.teamName ?? 'Sin equipo', clubId: p.abroad?.clubId ?? p.teamId, club: p.abroad?.name ?? p.teamName ?? 'Sin equipo',
    gp: p.gp, min: p.min, pts: p.pts, reb: p.reb, ast: p.ast, pir: p.pir, ...p.shooting }] : [];
  const filial = p.filial?.season ? [{ ...p.filial.season, season, current: true, team: p.filial.team ?? 'Filial', clubId: null, club: p.filial.team ?? 'Filial' }] : [];
  const past = p.history.map(h => {
    const club = h.club?.name ?? unknown(h.league);
    return { season: h.season, current: false, clubId: h.club?.id ?? null, club, team: club + (h.club && h.league && h.league !== home ? `, ${LEAGUE_NAME[h.league] ?? h.league}` : ''),
      gp: h.gp, min: h.min ?? null, pts: h.pts, reb: h.reb, ast: h.ast, pir: h.pir, fg2: h.fg2 ?? null, fg3: h.fg3 ?? null, ft: h.ft ?? null };
  });
  const youth = (p.filial?.history ?? []).map(h => ({ ...h, current: false, team: h.team || 'Filial', clubId: null, club: h.team || 'Filial', fg2: null, fg3: null, ft: null }));
  return [...now, ...filial, ...past, ...youth].sort((a, b) => b.season - a.season || Number(b.current) - Number(a.current));
}

/** Suma de sus temporadas en cada club, del último al primero */
function byClub(rows: SeasonRow[]) {
  const out = new Map<string, { club: string; clubId: string | null; seasons: number[]; gp: number; sum: Record<'min' | 'pts' | 'reb' | 'ast' | 'pir', number>; withMin: number }>();
  for (const r of rows) {
    const c = out.get(r.club) ?? { club: r.club, clubId: r.clubId, seasons: [], gp: 0, sum: { min: 0, pts: 0, reb: 0, ast: 0, pir: 0 }, withMin: 0 };
    if (!c.seasons.includes(r.season)) c.seasons.push(r.season);
    c.gp += r.gp; c.clubId ??= r.clubId;
    for (const k of ['pts', 'reb', 'ast', 'pir'] as const) c.sum[k] += r[k] * r.gp;
    if (num(r.min) != null) { c.sum.min += num(r.min)! * r.gp; c.withMin += r.gp; }
    out.set(r.club, c);
  }
  return [...out.values()];
}
/** «2022-23 a 2024-25, 2026-27» */
function spans(seasons: number[]): string {
  const l = [...seasons].sort((a, b) => a - b), out: [number, number][] = [];
  for (const s of l) { const last = out.at(-1); if (last && s === last[1] + 1) last[1] = s; else out.push([s, s]); }
  return out.map(([a, b]) => (a === b ? seasonText(a) : `${seasonText(a)} a ${seasonText(b)}`)).join(', ');
}

/** Historial: clubes, temporadas, esta campaña partido a partido, movimientos y premios */
export function CareerTab({ p }: { p: PlayerDetail }) {
  const { state } = useGame();
  const rows = seasonRows(p, state.season, state.leagues[0].id), clubs = byClub(rows);
  return (
    <>
      <section className="panel">
        <h2>Clubes</h2>
        {clubs.length === 0 ? <p className="muted">Todavía no ha jugado ningún partido.</p> : (
          <div className="scroll">
            <table className="grid pc-table">
              <thead><tr><th className="l">Club</th><th className="l">Temporadas</th><th className="r">PJ</th><th className="r">Min</th><th className="r">Pts</th><th className="r">Reb</th><th className="r">Ast</th><th className="r">Val</th></tr></thead>
              <tbody>
                {clubs.map(c => (
                  <tr key={c.club}>
                    <td className="l strong"><ClubName id={c.clubId} name={c.club} /></td><td className="l">{spans(c.seasons)}</td><td className="r">{c.gp}</td>
                    <td className="r">{c.withMin ? avg(c.sum.min / c.withMin) : '—'}</td><td className="r">{avg(c.sum.pts / c.gp)}</td><td className="r">{avg(c.sum.reb / c.gp)}</td><td className="r">{avg(c.sum.ast / c.gp)}</td><td className="r">{avg(c.sum.pir / c.gp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">Partidos de liga y medias por partido. De antes de empezar la partida solo constan las temporadas en la Liga Endesa desde 2022-23.</p>
      </section>
      {rows.length > 0 && <section className="panel pl-stats"><h2>Temporada a temporada</h2><div className="scroll"><SeasonTable rows={rows} /></div></section>}
      {p.comps.length > 1 && (
        <section className="panel">
          <h2>Esta temporada, por competición</h2>
          <div className="scroll">
            <table className="grid pc-table">
              <thead><tr><th className="l">Competición</th><th className="r">PJ</th><th className="r">Min</th><th className="r">Pts</th><th className="r">Reb</th><th className="r">Ast</th><th className="r">Val</th><th className="r">T2 %</th><th className="r">T3 %</th><th className="r">TL %</th></tr></thead>
              <tbody>
                {p.comps.map(c => (
                  <tr key={c.id}><td className="l"><a href={'#/estadisticas/' + c.id}>{c.name}</a></td><td className="r">{c.gp}</td><td className="r">{dec(c.min)}</td><td className="r">{dec(c.pts)}</td><td className="r">{dec(c.reb)}</td><td className="r">{dec(c.ast)}</td>
                    <td className="r">{dec(c.pir)}</td><td className="r">{dec(c.fg2)}</td><td className="r">{dec(c.fg3)}</td><td className="r">{dec(c.ft)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <PlayerGames log={p.log} />
      <div className="player-two">
        {p.moves.length > 0 && (
          <section className="panel">
            <h2>Movimientos</h2>
            <ul className="pc-moves">
              {p.moves.map(m => (
                <li key={m.id}><time dateTime={m.date}>{dayText(m.date)}</time>
                  <span><strong>{KIND[m.kind]}</strong> {m.kind === 'renovacion' ? `con ${m.to?.name}` : m.kind === 'baja' ? `de ${m.from?.name}` : `${m.from ? `de ${m.from.name}` : 'como agente libre'}${m.to ? ` a ${m.to.name}` : ''}`}
                    {(m.fee || m.salary) && <small className="muted">{[m.fee ? `Traspaso: ${money(m.fee)}` : '', m.salary ? `Sueldo: ${money(m.salary)} al año` : ''].filter(Boolean).join('. ')}</small>}</span></li>
              ))}
            </ul>
          </section>
        )}
        {p.awards && p.awards.length > 0 && (
          <section className="panel">
            <h2>Premios</h2>
            <ul className="plain">
              {p.awards.map((a, i) => <li key={i}><strong>{a.label}</strong> {seasonText(a.season)}<br /><small className="muted">{a.detail}</small></li>)}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

/** Estadísticas por temporada, ordenables por columna */
function SeasonTable({ rows }: { rows: SeasonRow[] }) {
  const s = useSort(rows);
  return (
    <table className="grid pc-table">
      <thead><tr>
        {s.th('Temporada', 'season', r => r.season, 'l')}{s.th('Club', 'team', r => r.team, 'l')}{s.th('PJ', 'gp', r => r.gp)}{s.th('Min', 'min', r => num(r.min))}{s.th('Pts', 'pts', r => r.pts)}
        {s.th('Reb', 'reb', r => r.reb)}{s.th('Ast', 'ast', r => r.ast)}{s.th('Val', 'pir', r => r.pir)}{s.th('T2 %', 'fg2', r => num(r.fg2))}{s.th('T3 %', 'fg3', r => num(r.fg3))}{s.th('TL %', 'ft', r => num(r.ft))}
      </tr></thead>
      <tbody>
        {s.rows.map((r, i) => (
          <tr key={`${r.season}${r.team}${r.gp}${i}`} className={r.current ? 'starter' : ''}>
            <td className="l">{seasonText(r.season)}{r.current && ' (actual)'}</td><td className="l"><ClubName id={r.clubId} name={r.team} /></td>
            <td className="r">{r.gp}</td><td className="r">{dec(r.min)}</td><td className="r">{dec(r.pts)}</td><td className="r">{dec(r.reb)}</td><td className="r">{dec(r.ast)}</td><td className="r">{dec(r.pir)}</td>
            <td className="r">{dec(r.fg2)}</td><td className="r">{dec(r.fg3)}</td><td className="r">{dec(r.ft)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const CAUSE = { partido: 'En un partido', entrenamiento: 'Entrenando', seleccion: 'Con la selección' };
const SEVERITY = { leve: 'Leve', moderada: 'Moderada', grave: 'Grave' };
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** Lesiones: la que tiene, las que ha tenido y lo que ha durado cada una */
export function InjuriesTab({ p }: { p: PlayerDetail }) {
  const now = p.injuries.find(i => !i.to), season = p.injuries.filter(i => (i.to ?? '9999') >= p.seasonStart);
  const total = (l: PlayerDetail['injuries']) => ({ n: l.length, days: l.reduce((s, i) => s + i.days, 0), missed: l.reduce((s, i) => s + (i.missed ?? 0), 0) });
  const box = (label: string, t: ReturnType<typeof total>) => <div><dt>{label}</dt><dd>{t.n === 0 ? 'Ninguna' : <>{many(t.n, 'lesión', 'lesiones')}<small>{many(t.days, 'día', 'días')} de baja, {many(t.missed, 'partido perdido', 'partidos perdidos')}</small></>}</dd></div>;
  return (
    <>
      {now && (
        <section className="panel pc-now">
          <h2>De baja: {now.type.toLowerCase()}</h2>
          <p>Se lesionó el {dayText(now.from)}{now.cause && ` (${CAUSE[now.cause].toLowerCase()})`}. Lleva {many(now.days, 'día', 'días')} y se le espera hacia el <strong>{dayText(now.back!)}</strong>.</p>
        </section>
      )}
      <section className="panel">
        <h2>Historial de lesiones</h2>
        {p.injuries.length === 0 ? <p>{p.abroad ? 'Sin lesiones anotadas. En las ligas de otros países no se siguen.' : 'No se ha lesionado.'}</p> : (
          <>
            <dl className="pl-strip pc-sum">{box('Esta temporada', total(season))}{box('En total', total(p.injuries))}</dl>
            <div className="scroll">
              <table className="grid pc-table">
                <thead><tr><th className="l">Lesión</th><th className="l">Gravedad</th><th className="l">Desde</th><th className="l">Vuelta</th><th className="r">Duración</th><th className="r">Partidos perdidos</th><th className="l">Cómo</th></tr></thead>
                <tbody>
                  {p.injuries.map((i, k) => (
                    <tr key={i.from + k} className={i.to ? '' : 'starter'}>
                      <td className="l strong">{i.type}</td><td className="l"><span className={'pc-sev ' + i.severity}>{SEVERITY[i.severity]}</span></td><td className="l">{dayText(i.from)}</td>
                      <td className="l">{i.to ? dayText(i.to) : `Hacia el ${dayText(i.back!)}`}</td><td className="r">{many(i.days, 'día', 'días')}</td><td className="r">{i.missed ?? '—'}</td><td className="l">{i.cause ? CAUSE[i.cause] : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {p.injuriesSince && <p className="muted small">Se apuntan todas desde el {dayText(p.injuriesSince)}. De antes solo constan las de tus jugadores que seguían en el buzón.</p>}
      </section>
    </>
  );
}
