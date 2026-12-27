import './Competition.css';
import { seasonText } from '../api';
import { useGame } from '../App';
import { useEffect, useState } from 'react';
import { useWidth } from './MatchCharts';
import { OtherLeagues } from './OtherLeagues';
import { Crest, Loading, useLoad, useSort } from './shared';

type Zone = 'ascenso' | 'playoff' | 'playin' | 'playout' | 'descenso' | null;
interface Row { clubId: string; name: string; short: string; color: string; gp: number; w: number; l: number; pf: number; pa: number; diff: number; streak: string; last5: string; zone: Zone }
interface SeriesV {
  id: string; stage: 'PI' | 'QF' | 'SF' | 'F'; bestOf: number; winsHigh: number; winsLow: number; winner?: string; neutral?: boolean;
  high: { id: string; name: string; short: string }; low: { id: string; name: string; short: string };
}
interface Leader { id: string; name: string; team: string; value: number }

const STAGE = { PI: 'Play-in', QF: 'Cuartos de final', SF: 'Semifinales', F: 'Final' };

interface Rules { playoffs: [number, number]; playIn: boolean; playout: boolean; best: Record<'QF' | 'SF' | 'F', number>; up: number; down: number; above: string | null; below: string | null }
interface SummerV { season: number; up: { clubId: string; name: string; how: string; arrives: boolean }[]; down: { clubId: string; name: string; arrives: boolean }[] }
interface LeagueV {
  id: string; name: string; the: string; season: string; stage: 'regular' | 'playoffs' | 'done'; mine: boolean;
  table: Row[]; evolution: Evolution; series: SeriesV[]; userClubId: string; champion: string | null; playoffWinner: string | null; rules: Rules;
  champions: { season: number; clubId: string; name: string }[]; moves: SummerV[];
}
const join = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] ?? '');

interface AwardV { key: string; label: string; league: string; playerId: string | null; name: string; detail: string; club: { id: string; short: string; color: string }; mine: boolean }
interface AwardsV { seasons: { season: number; label: string; awards: AwardV[] }[] }

/** Premios de la liga: la temporada más reciente arriba y las anteriores plegadas */
function Awards({ data: all, league }: { data: AwardsV; league: string }) {
  const data = { seasons: all.seasons.map(x => ({ ...x, awards: x.awards.filter(a => a.league === league) })).filter(x => x.awards.length) };
  if (!data.seasons.length) return null;
  const block = (awards: AwardV[]) => {
    const five = awards.filter(a => a.key === 'quinteto');
    const solo = awards.filter(a => a.key !== 'quinteto');
    const who = (a: AwardV) => (
      <span className={a.mine ? 'aw-mine' : ''}>
        {a.playerId ? <a href={'#/jugador/' + a.playerId}>{a.name}</a> : a.name} <small className="muted">{a.club.short}</small>
      </span>
    );
    return (
      <dl className="awards">
        {solo.map(a => <div key={a.key}><dt>{a.label}</dt><dd>{who(a)}<small>{a.detail}</small></dd></div>)}
        {five.length > 0 && <div><dt>Quinteto ideal</dt><dd className="aw-five">{five.map(a => <span key={a.playerId ?? a.name}>{who(a)}</span>)}</dd></div>}
      </dl>
    );
  };
  const [last, ...older] = data.seasons;
  return (
    <section className="panel">
      <h2>Premios {last.label}</h2>
      {block(last.awards)}
      {older.map(s => (
        <details key={s.season}>
          <summary>Premios {s.label}</summary>
          {block(s.awards)}
        </details>
      ))}
    </section>
  );
}

interface FebV {
  season: number; rounds: number;
  table: { short: string; name: string; color: string; gp: number; w: number; l: number; pf: number; pa: number; diff: number }[];
  champion: string | null; promoted: string[];
  finalFour: { semis: { a: string; b: string; x: number; y: number }[]; final: { a: string; b: string; x: number; y: number } } | null;
  past: { season: number; champion: string; promoted: string[] }[];
}

/** Primera FEB de las partidas anteriores a la 0.30 (resultados rápidos hasta que termine la temporada) */
function QuickFeb() {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<FebV>(`/api/saves/${saveId}/feb`, [state.date]);
  const s = useSort((data?.table ?? []).map((r, i) => ({ ...r, rank: i + 1 })));
  if (!data) return <Loading error={error} />;
  const g = (m: { a: string; b: string; x: number; y: number }) => <li key={m.a + m.b}><span className={m.x > m.y ? 'strong' : ''}>{m.a}</span> {m.x}-{m.y} <span className={m.y > m.x ? 'strong' : ''}>{m.b}</span></li>;
  return (
    <div className="standings-grid">
      <section className="panel">
        <div className="scroll">
          <table className="grid table-league">
            <thead><tr>{s.th('#', 'rank', r => -r.rank)}{s.th('Equipo', 'name', r => r.name, 'l')}{s.th('PJ', 'gp', r => r.gp)}{s.th('V', 'w', r => r.w)}{s.th('D', 'l', r => r.l)}{s.th('PF', 'pf', r => r.pf)}{s.th('PC', 'pa', r => r.pa)}{s.th('Dif', 'diff', r => r.diff)}</tr></thead>
            <tbody>
              {s.rows.map(r => (
                <tr key={r.short} className={s.sorted ? '' : [r.rank === 1 ? 'cut' : '', r.rank === 5 ? 'cut' : '', r.rank === data.table.length - 2 ? 'cut-down' : ''].join(' ')}>
                  <td className="r">{r.rank}</td>
                  <td className="l"><Crest club={r} size="xs" />{r.name}</td>
                  <td className="r">{r.gp}</td><td className="r strong">{r.w}</td><td className="r">{r.l}</td>
                  <td className="r">{r.pf}</td><td className="r">{r.pa}</td>
                  <td className={'r ' + (r.diff >= 0 ? 'pos-n' : 'neg')}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted legend">El primero sube directo a la Liga Endesa; del 2.º al 5.º juegan la Final Four por la otra plaza. Esta temporada los resultados van al ritmo de la Liga Endesa (jornada {data.rounds} de 34); desde el próximo verano se jugará entera, con sus jugadores.</p>
      </section>
      <aside>
        <section className="panel">
          <h2>Ascenso</h2>
          {data.finalFour ? (
            <>
              <p>Campeón de liga: <strong>{data.champion}</strong>.</p>
              <h3 className="sub">Final Four</h3>
              <ul className="plain">{data.finalFour.semis.map(g)}</ul>
              <h3 className="sub">Final</h3>
              <ul className="plain">{g(data.finalFour.final)}</ul>
              <p>Suben: <strong>{data.promoted.join(' y ')}</strong>.</p>
            </>
          ) : <p className="muted">Se decide al acabar la liga regular.</p>}
          {data.past.length > 0 && (
            <>
              <h3 className="sub">Ascensos anteriores</h3>
              <ul className="plain">{data.past.map(p => <li key={p.season}>{seasonText(p.season)}: {p.promoted.join(' y ')}</li>)}</ul>
            </>
          )}
        </section>
      </aside>
    </div>
  );
}

/** Ligas que se pueden abrir desde un enlace aunque no se jueguen en la partida */
const ABROAD = ['acb', 'ita', 'ger', 'fra', 'gre', 'tur'];

export function Standings() {
  const { state } = useGame();
  const mine = state.club!.league.id;
  // En las partidas de España de antes, la Primera FEB aún no es una liga entera
  const quick = state.country.id === 'esp' && !state.leagues.some(l => l.id === 'feb') && mine === 'acb';
  const tabs = [...state.leagues.map(l => ({ id: l.id, name: l.name })), ...(quick ? [{ id: 'feb', name: 'Primera FEB' }] : []), { id: 'europa', name: 'Resto de Europa' }];
  const asked = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('liga') ?? '';
  const wanted = () => { const l = asked(); return tabs.some(t => t.id === l) ? l : ABROAD.includes(l) ? 'europa' : mine; };
  const [league, setLeague] = useState(wanted), [abroad, setAbroad] = useState(asked);
  useEffect(() => {
    const on = () => { if (location.hash.startsWith('#/clasificacion')) { setLeague(wanted()); setAbroad(asked()); } };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <div>
      <div className="page-head row-between">
        <h1>Clasificación</h1>
        <div className="tabs" role="tablist" aria-label="Liga">
          {tabs.map(t => <button key={t.id} role="tab" aria-selected={league === t.id} className={league === t.id ? 'on' : ''} onClick={() => setLeague(t.id)}>{t.name}</button>)}
        </div>
      </div>
      {league === 'europa' ? <OtherLeagues key={abroad} first={abroad} /> : quick && league === 'feb' ? <QuickFeb /> : <League key={league} id={league} />}
    </div>
  );
}

interface Evolution { rounds: number[]; clubs: { id: string; name: string; short: string; color: string; places: number[] }[] }

/** Lo que ha subido o bajado desde la jornada anterior */
function Move({ places }: { places?: number[] }) {
  if (!places || places.length < 2) return null;
  const d = places.at(-2)! - places.at(-1)!;
  if (!d) return <span className="mv0" title="Igual que la jornada anterior">=</span>;
  return <span className={d > 0 ? 'mvup' : 'mvdn'} title={`${d > 0 ? 'Sube' : 'Baja'} ${Math.abs(d)} ${Math.abs(d) === 1 ? 'puesto' : 'puestos'}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>;
}

/** Puesto de cada club tras cada jornada: el tuyo y otro a elegir, sobre el resto en gris */
function EvolutionChart({ data, mine, rules }: { data: Evolution; mine: string; rules: Rules }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  // En la otra división no está tu club: se comparan los dos primeros
  const order = [...data.clubs].sort((a, b) => (a.places.at(-1) ?? 99) - (b.places.at(-1) ?? 99));
  const lead = data.clubs.some(c => c.id === mine) ? mine : order[0]?.id ?? '';
  const [first, setFirst] = useState(lead);
  const [other, setOther] = useState(() => order.find(c => c.id !== lead)?.id ?? '');
  const [at, setAt] = useState<number | null>(null);
  const n = data.clubs.length, last = data.rounds.length - 1;
  const H = 300, L = 30, R = 46, T = 12, B = 24;
  const X = (i: number) => L + (i / Math.max(1, last)) * Math.max(1, w - L - R), Y = (p: number) => T + ((p - 1) / Math.max(1, n - 1)) * (H - T - B);
  const own = first === mine, me = data.clubs.find(c => c.id === first), rival = data.clubs.find(c => c.id === other);
  const path = (ps: number[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p).toFixed(1)}`).join('');
  const i = at ?? last, every = Math.max(1, Math.ceil(data.rounds.length / Math.max(1, Math.floor((w - L - R) / 34))));
  if (data.rounds.length < 2) return null;
  const pickable = (skip: string) => data.clubs.filter(c => c.id !== skip).sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>);
  return (
    <section className="panel evo">
      <div className="row-between"><h2>Jornada a jornada</h2>
        <span className="evo-picks">
          {!own && <label className="evo-pick"><span>Club</span><select value={first} onChange={e => setFirst(e.target.value)}>{pickable(other)}</select></label>}
          <label className="evo-pick"><span>Comparar con</span><select value={other} onChange={e => setOther(e.target.value)}>{pickable(first)}</select></label>
        </span></div>
      <p className="evo-read" aria-live="polite">Jornada {data.rounds[i]}: {me && <><i style={{ background: 'var(--club)' }} />{me.name}, {me.places[i]}.º</>}{rival && <><i className="alt" />{rival.name}, {rival.places[i]}.º</>}</p>
      <div ref={ref}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label={`Puesto en la liga tras cada jornada. ${me ? `${me.name} empezó ${me.places[0]}.º y va ${me.places[last]}.º` : ''}${rival ? `; ${rival.name}, ${rival.places[last]}.º` : ''}.`} tabIndex={0}
            onPointerLeave={() => setAt(null)} onPointerMove={e => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setAt(Math.max(0, Math.min(last, Math.round(((x - L) / Math.max(1, w - L - R)) * last)))); }}
            onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAt(v => Math.max(0, Math.min(last, (v ?? last) + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
            {[1, 4, 8, 12, 16, n].filter((v, k, a) => v <= n && a.indexOf(v) === k).map(p => <g key={p}><line x1={L} x2={w - R} y1={Y(p)} y2={Y(p)} className="fc-grid" /><text x={L - 8} y={Y(p) + 4} textAnchor="end">{p}</text></g>)}
            {rules.playoffs[0] > 1 && <line x1={L} x2={w - R} y1={Y(1.5)} y2={Y(1.5)} className="evo-cut" />}
            <line x1={L} x2={w - R} y1={Y(rules.playoffs[1] + 0.5)} y2={Y(rules.playoffs[1] + 0.5)} className="evo-cut" />
            {rules.playIn && <line x1={L} x2={w - R} y1={Y(10.5)} y2={Y(10.5)} className="evo-cut" />}{rules.down > 0 && <line x1={L} x2={w - R} y1={Y(n - rules.down + 0.5)} y2={Y(n - rules.down + 0.5)} className="evo-cut down" />}
            {data.rounds.map((r, k) => (k % every === 0 || k === last) && <text key={r} x={X(k)} y={H - 6} textAnchor="middle">{r}</text>)}
            {data.clubs.filter(c => c.id !== first && c.id !== other).map(c => <path key={c.id} d={path(c.places)} className="evo-bg" />)}
            {rival && <g><path d={path(rival.places)} className="evo-line alt" /><circle cx={X(last)} cy={Y(rival.places[last])} r={4.5} className="evo-dot alt" /><text x={X(last) + 9} y={Y(rival.places[last]) + 4} className="evo-name">{rival.short}</text></g>}
            {me && <g><path d={path(me.places)} className="evo-line" /><circle cx={X(last)} cy={Y(me.places[last])} r={4.5} className="evo-dot" /><text x={X(last) + 9} y={Y(me.places[last]) + 4} className="evo-name">{me.short}</text></g>}
            {at != null && <line x1={X(at)} x2={X(at)} y1={T} y2={H - B} className="fc-cross" />}
          </svg>
        )}
      </div>
      <p className="muted small">{rules.playoffs[0] > 1 ? 'Las líneas separan el ascenso directo, los playoffs' : rules.playIn ? 'Las líneas separan los playoffs, el play-in' : 'Las líneas separan los playoffs'}{rules.down > 0 ? ' y el descenso' : ''}.</p>
    </section>
  );
}

/** Lo que se juega en cada zona de la tabla, en una frase */
function zonesText(r: Rules, n: number): string {
  const to = r.below ? ` a la ${r.below}` : '';
  const down = !r.down ? '' : r.playout ? ` El último baja${to} y el penúltimo se juega la plaza en los playoffs de ascenso de esa división.`
    : r.down === 1 ? ` El último baja${to}.` : ` Los ${r.down} últimos bajan${to}.`;
  if (r.up) return `El primero sube directo a la ${r.above}; del ${r.playoffs[0]}.º al ${r.playoffs[1]}.º juegan los playoffs por la otra plaza.${down}`;
  if (r.playIn) return `Los ${r.playoffs[1]} primeros de ${n} van a los playoffs. Del 7.º al 10.º juegan el play-in, a partido único: el que gana entre el 7.º y el 8.º entra como séptimo; el que pierde se juega la última plaza con el ganador del 9.º contra el 10.º.${down}`;
  return `Los ${r.playoffs[1]} primeros de ${n} juegan los playoffs.${down}`;
}

function Bracket({ data }: { data: LeagueV }) {
  const four = data.series.some(s => s.neutral);
  return (
    <section className="panel bracket">
      <h2>{data.rules.up ? 'Playoffs de ascenso' : 'Playoffs'}</h2>
      {(['PI', 'QF', 'SF', 'F'] as const).map(st => {
        const list = data.series.filter(s => s.stage === st);
        if (!list.length) return null;
        return (
          <div key={st} className="bracket-stage">
            <h3>{STAGE[st]} <small className="muted">{list[0].bestOf > 1 ? `al mejor de ${list[0].bestOf}` : four && st !== 'PI' ? 'Final Four, a un partido' : 'a un partido'}</small></h3>
            {list.map(s => (
              <div key={s.id} className="series">
                <span className={s.winner === s.high.id ? 'strong' : s.winner ? 'muted' : ''}>{s.high.name}</span><b>{s.winsHigh}</b>
                <span className={s.winner === s.low.id ? 'strong' : s.winner ? 'muted' : ''}>{s.low.name}</span><b>{s.winsLow}</b>
              </div>
            ))}
          </div>
        );
      })}
      {data.playoffWinner && data.rules.up > 0 && <p>{data.table.find(r => r.clubId === data.playoffWinner)?.name} sube con {data.table[0].name}.</p>}
    </section>
  );
}

/** Campeones de esta liga y clubes que han subido o bajado, verano a verano */
function Past({ data }: { data: LeagueV }) {
  if (!data.champions.length && !data.moves.length) return null;
  const seasons = [...new Set([...data.champions.map(c => c.season), ...data.moves.map(m => m.season)])].sort((a, b) => b - a);
  return (
    <section className="panel st-past">
      <h2>Temporadas anteriores</h2>
      {seasons.map(y => {
        const champ = data.champions.find(c => c.season === y), m = data.moves.find(x => x.season === y);
        const inn = m ? [...m.up.filter(x => x.arrives), ...m.down.filter(x => x.arrives)] : [], up = m?.up.filter(x => !x.arrives) ?? [], down = m?.down.filter(x => !x.arrives) ?? [];
        return (
          <dl key={y}>
            <dt>{seasonText(y)}</dt>
            {champ && <dd>Campeón: <a href={'#/club/' + champ.clubId}><strong>{champ.name}</strong></a></dd>}
            {up.length > 0 && <dd>Subieron {join(up.map(x => x.name))}</dd>}
            {down.length > 0 && <dd>Bajaron {join(down.map(x => x.name))}</dd>}
            {inn.length > 0 && <dd>Llegaron {join(inn.map(x => x.name))}</dd>}
          </dl>
        );
      })}
    </section>
  );
}

const ZONE_NAME: Record<string, string> = { ascenso: 'Ascenso directo', playoff: 'Playoffs', playin: 'Play-in', playout: 'Promoción por la permanencia', descenso: 'Descenso' };
const ZONE_IN: Record<string, string> = { ascenso: 'puesto de ascenso directo', playoff: 'puesto de playoffs', playin: 'puesto de play-in', playout: 'puesto de promoción', descenso: 'puesto de descenso' };

function League({ id }: { id: string }) {
  const { saveId, state } = useGame();
  const { data, error } = useLoad<LeagueV>(`/api/saves/${saveId}/standings?league=${id}`, [state.date]);
  const { data: awards } = useLoad<AwardsV>(`/api/saves/${saveId}/awards`, [state.date]);
  const { data: leaders } = useLoad<Record<'pts' | 'reb' | 'ast' | 'pir', Leader[]>>(`/api/saves/${saveId}/leaders?league=${id}`, [state.date]);
  const s = useSort((data?.table ?? []).map((r, i) => ({ ...r, rank: i + 1 })));
  if (!data) return <Loading error={error} />;
  const n = data.table.length;
  const moves = new Map(data.evolution.clubs.map(c => [c.id, c.places]));
  const place = data.table.findIndex(r => r.clubId === data.userClubId);
  const us = data.table[place];
  /** Última fila de cada zona: ahí va la raya */
  const cutAt = (rank: number) => rank < n && data.table[rank - 1].zone !== data.table[rank].zone;
  return (
    <div>
      {us && (
        <div className="fixture-banner">
          <h2>{place + 1}.º {us.name}</h2>
          <strong>{us.w} {us.w === 1 ? 'victoria' : 'victorias'} y {us.l} {us.l === 1 ? 'derrota' : 'derrotas'}</strong>
          <span>{us.zone && us.gp > 0 ? `En ${ZONE_IN[us.zone]}. ` : ''}Últimos cinco en liga: {us.last5 || 'Sin partidos'}</span>
        </div>
      )}
      <div className="standings-grid">
        <section className="panel">
          <div className="scroll">
            <table className="grid table-league">
              <thead>
                <tr>{s.th('#', 'rank', r => -r.rank)}{s.th('Equipo', 'name', r => r.name, 'l')}{s.th('PJ', 'gp', r => r.gp, 'r st-pj')}{s.th('V', 'w', r => r.w)}{s.th('D', 'l', r => r.l)}{s.th('PF', 'pf', r => r.pf, 'r st-pts')}{s.th('PC', 'pa', r => r.pa, 'r st-pts')}{s.th('Dif', 'diff', r => r.diff)}{s.th('Últimos', 'last5', r => r.last5.split('').filter(c => c === 'V').length, 'l', 'Ordena por victorias en los últimos cinco')}</tr>
              </thead>
              <tbody>
                {s.rows.map(r => (
                  <tr key={r.clubId} className={[r.clubId === data.userClubId ? 'starter' : '', r.zone ? 'zn-' + r.zone : '', !s.sorted && cutAt(r.rank) ? (data.table[r.rank].zone === 'descenso' || data.table[r.rank].zone === 'playout' ? 'cut-down' : 'cut') : ''].join(' ')}>
                    <td className="r" title={r.zone ? ZONE_NAME[r.zone] : undefined}>{r.rank}</td>
                    <td className="l st-team"><Crest club={r} size="xs" /><a href={'#/club/' + r.clubId}>{r.name}</a><Move places={moves.get(r.clubId)} /></td>
                    <td className="r st-pj">{r.gp}</td>
                    <td className="r strong">{r.w}</td>
                    <td className="r">{r.l}</td>
                    <td className="r st-pts">{r.pf}</td>
                    <td className="r st-pts">{r.pa}</td>
                    <td className={'r ' + (r.diff >= 0 ? 'pos-n' : 'neg')}>{r.diff > 0 ? '+' : ''}{r.diff}</td>
                    <td className="l form">{r.last5.split('').map((c, k) => <i key={k} className={c === 'V' ? 'w' : 'l'}>{c}</i>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted legend">{zonesText(data.rules, n)}</p>
        </section>
        <div className="st-evo"><EvolutionChart data={data.evolution} mine={data.userClubId} rules={data.rules} /></div>
        <aside>
          {data.series.length > 0 && <Bracket data={data} />}
          {leaders && (
            <section className="panel leaders">
              <h2>Líderes por partido</h2>
              {([['pir', 'Valoración'], ['pts', 'Puntos'], ['reb', 'Rebotes'], ['ast', 'Asistencias']] as const).map(([k, label]) => (
                <div key={k}>
                  <h3>{label}</h3>
                  <ol>
                    {leaders[k].slice(0, 5).map(l => <li key={l.id}><a href={'#/jugador/' + l.id}>{l.name}</a> <small className="muted">{l.team}</small><b>{l.value.toLocaleString('es-ES', { minimumFractionDigits: 1 })}</b></li>)}
                  </ol>
                </div>
              ))}
              <p><a href={'#/estadisticas/' + id}>Ver las estadísticas de todos los jugadores</a></p>
              {leaders.pts.length === 0 && <p className="muted">Aún no se ha jugado ninguna jornada.</p>}
            </section>
          )}
          {awards && <Awards data={awards} league={id} />}
          <Past data={data} />
        </aside>
      </div>
    </div>
  );
}
