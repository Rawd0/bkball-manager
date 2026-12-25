import './Management.css';
import './career/Career.css';
import { useRef, useState } from 'react';
import { api, clubVars } from '../api';
import { useGame } from '../App';
import { type CountryRow, Listen, type OfferRow, Offers, type Opening, Openings } from './career/Benches';
import { Attr, Loading, useLoad } from './shared';

type Shown = number | [number, number] | null;
interface NatPlayer { id: string; name: string; pos: string; age: number; club: string; rating: Shown; injury: boolean; chosen: boolean; inSquad: boolean }
interface CareerV {
  manager: string; reputation: number; label: string; reach: number;
  club: { id: string; name: string; short: string; color: string; prestige: number; confidence: number; objective: string; place: number; expected: number; league: string; since: string | null } | null;
  moveTo: { id: string; name: string; foreign: boolean; country: string } | null;
  offers: OfferRow[]; openings: Opening[]; asksLeft: number; countries: CountryRow[];
  national: {
    country: string; since: number; rank: number; teams: number;
    squad: NatPlayer[]; pool: NatPlayer[];
    log: { date: string; event: string; opp: string; us: number; them: number }[];
    titles: { season: number; event: string; result: string }[];
  } | null;
  nationalTeams: { country: string; need: number }[];
  stints: { clubId: string; clubName: string; short: string; color: string; country: string | null; from: string; to?: string; reason?: string }[];
  history: { season: number; clubName: string; league?: string; leagueName?: string; tier?: number; moved?: 'ascenso' | 'descenso'; place: number; won: number; lost: number; playoff: string; titles: string[]; objective: string; met: boolean; repDelta: number }[];
  titles: { season: number; title: string; club: string }[];
  awards: { season: number; label: string }[];
}

const seasonLabel = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
const tone = (v: number) => (v >= 60 ? 'good' : v >= 35 ? 'mid' : 'bad');
const OBJ: Record<string, string> = { title: 'Título', playoffs: 'Playoffs', midtable: 'Zona media', avoidRelegation: 'Permanencia' };
const OBJ_FEB: Record<string, string> = { ...OBJ, title: 'Ascenso', playoffs: 'Playoffs de ascenso' };

/** Mi carrera: reputación, junta, ofertas, selección e historial del entrenador */
export function Career() {
  const { saveId, state, notify, refresh } = useGame();
  const { data, error, reload, set } = useLoad<CareerV>(`/api/saves/${saveId}/career`, [state.date]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  // La convocatoria se guarda sola: cada cambio espera a que acabe de guardarse el anterior
  const queue = useRef<{ next: string[] | null; on: boolean }>({ next: null, on: false });
  if (!data) return <Loading error={error} />;
  const nat = data.national;
  const chosen = picked ?? nat?.pool.filter(p => p.chosen).map(p => p.id) ?? [];

  const answer = async (newsId: string, option: string) => {
    setBusy(true);
    try {
      const r = await api.post<{ message: string }>(`/api/saves/${saveId}/inbox/${newsId}/decide`, { option });
      notify(r.message); reload(); refresh();
    } catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };
  const saveSquad = async (ids: string[]) => {
    const q = queue.current;
    setPicked(ids); q.next = ids;
    if (q.on) return;
    q.on = true;
    try { while (q.next) { const squad = q.next; q.next = null; set(await api.put<CareerV>(`/api/saves/${saveId}/career/national`, { squad })); } }
    catch (e) { notify((e as Error).message); }
    finally { q.on = false; q.next = null; setPicked(null); }
  };
  const apply = async (clubId: string) => {
    setBusy(true);
    try {
      const r = await api.post<{ message: string; career: CareerV }>(`/api/saves/${saveId}/career/apply`, { clubId });
      set(r.career); notify(r.message); refresh();
    } catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  };
  const listen = async (countries: string[]) => {
    set({ ...data, countries: data.countries.map(c => ({ ...c, on: c.here || countries.includes(c.id) })) });
    try { set(await api.put<CareerV>(`/api/saves/${saveId}/career/countries`, { countries })); }
    catch (e) { notify((e as Error).message); reload(); }
  };
  const resign = async () => {
    if (!confirm(`¿Dejar la selección de ${nat!.country}?`)) return;
    try { await api.post(`/api/saves/${saveId}/career/national/resign`); reload(); }
    catch (e) { notify((e as Error).message); }
  };
  const toggle = (id: string) => { if (chosen.includes(id)) void saveSquad(chosen.filter(x => x !== id)); else if (chosen.length < 12) void saveSquad([...chosen, id]); };
  const free = data.openings.filter(o => !o.offered);
  const abroad = data.stints.some(x => x.country && x.country !== state.country.name);

  return (
    <div className="career">
      <div className="page-head"><h1>Mi carrera</h1></div>
      <div className="career-top">
        <section className="panel">
          <h2>{data.manager}</h2>
          <p className="career-rep"><strong>{data.reputation}</strong><span>/100 de reputación: {data.label.toLowerCase()}</span></p>
          <div className="meter big"><div className={tone(data.reputation)} style={{ width: data.reputation + '%' }} /></div>
          <p className="muted small">Te llamarían clubes de prestigio {data.reach} o menos. La reputación sube cumpliendo objetivos (más con clubes grandes), ganando títulos y con la selección; baja al fracasar y con cada destitución.</p>
        </section>
        {data.club && (
          <section className="panel" style={clubVars(data.club.color)}>
            <h2>{data.club.name}</h2>
            <dl className="career-facts">
              <dt>Liga</dt><dd>{data.club.league}</dd>
              <dt>Desde</dt><dd>{data.club.since ? new Date(data.club.since).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }) : '—'}</dd>
              <dt>Objetivo</dt><dd>{data.club.objective} (puesto {data.club.expected} o mejor)</dd>
              <dt>Ahora</dt><dd>{data.club.place ? `${data.club.place}.º` : '—'}</dd>
            </dl>
            <p className="small">Confianza de la junta: <strong>{data.club.confidence}/100</strong></p>
            <div className="meter"><div className={tone(data.club.confidence)} style={{ width: data.club.confidence + '%' }} /></div>
            <p className="muted small">La junta revisa la marcha del equipo cada mes. Por debajo de 30 avisa; por debajo de 12 te destituye.</p>
            {data.moveTo && <p className="career-move">Has firmado con <strong>{data.moveTo.name}</strong>{data.moveTo.foreign ? ` (${data.moveTo.country})` : ''}: empiezas allí la temporada que viene.{data.moveTo.foreign ? ' La partida se muda contigo.' : ''}</p>}
          </section>
        )}
      </div>

      <Offers offers={data.offers} busy={busy} answer={answer} />
      {free.length > 0 && <Openings list={free} left={data.asksLeft} busy={busy} apply={apply} />}
      <Listen countries={data.countries} change={listen} />

      <section className="panel">
        <h2>{nat ? `Selección de ${nat.country}` : 'Selecciones'}</h2>
        {nat ? (
          <>
            <p className="small">Seleccionador desde {seasonLabel(nat.since)}. {nat.country} es la {nat.rank}.ª de {nat.teams} selecciones de la base de datos. Diriges las ventanas FIBA (finales de noviembre y de febrero) y el torneo de verano.</p>
            {nat.log.length > 0 && (
              <>
                <h3 className="sub">Últimos partidos</h3>
                <ul className="plain career-games">
                  {nat.log.map((g, i) => <li key={i} className={g.us > g.them ? 'won' : 'lost'}><span>{g.event}</span> {g.us > g.them ? 'V' : 'D'} ante {g.opp}, {g.us}-{g.them}</li>)}
                </ul>
              </>
            )}
            {nat.titles.length > 0 && <p className="small">Torneos: {nat.titles.map(t => `${t.event}, ${t.result.toLowerCase()}`).join('; ')}.</p>}
            <div className="row-between">
              <h3 className="sub">Convocatoria ({chosen.length} elegidos de 12)</h3>
              <span className="row-end">
                <span className="muted small" role="status" aria-live="polite">{picked ? 'Guardando…' : 'Cambios guardados'}</span>
                <button className="btn link-btn" onClick={resign}>Dejar la selección</button>
              </span>
            </div>
            <p className="muted small">Marca hasta 12. Si eliges menos o alguno se lesiona, se completa con los mejores disponibles. Los que estén en la convocatoria vuelven con más moral pero algo cargados.</p>
            <div className="scroll"><table className="grid">
              <thead><tr><th /><th className="l">Jugador</th><th>Pos</th><th className="r">Edad</th><th className="l">Club</th><th>Media</th><th className="l">Convocado</th></tr></thead>
              <tbody>
                {nat.pool.map(p => (
                  <tr key={p.id} className={chosen.includes(p.id) ? 'starter' : ''}>
                    <td><input type="checkbox" aria-label={`Convocar a ${p.name}`} checked={chosen.includes(p.id)} disabled={!chosen.includes(p.id) && chosen.length >= 12} onChange={() => toggle(p.id)} /></td>
                    <td className="l"><a href={'#/jugador/' + p.id}>{p.name}</a>{p.injury && <span className="injury inj-leve pm-inj">Lesionado</span>}</td>
                    <td>{p.pos}</td><td className="r">{p.age}</td><td className="l">{p.club}</td><td><Attr v={p.rating} /></td>
                    <td className="l small">{p.inSquad ? (p.chosen ? 'Elegido' : 'Completa la lista') : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </>
        ) : (
          <>
            <p className="small">Las federaciones buscan seleccionador al acabar la temporada, entre los entrenadores con la reputación que piden (el número junto a cada país). Se puede llevar a la vez que tu club.</p>
            <ul className="career-nations">
              {data.nationalTeams.slice(0, 16).map(t => <li key={t.country} className={t.need <= data.reputation ? 'ok' : ''}><span>{t.country}</span><small>{t.need}</small></li>)}
            </ul>
          </>
        )}
      </section>

      <section className="panel">
        <h2>Historial</h2>
        {data.history.length === 0 ? <p className="muted">Aquí aparecerá cada temporada terminada: puesto, playoffs, títulos y si cumpliste el objetivo.</p> : (
          <div className="scroll"><table className="grid">
            <thead><tr><th className="l">Temporada</th><th className="l">Club</th><th className="r">Puesto</th><th className="r">V-D</th><th className="l">Playoffs</th><th className="l">Títulos y ascensos</th><th className="l">Objetivo</th><th className="r">Reputación</th></tr></thead>
            <tbody>
              {data.history.map(h => (
                <tr key={h.season + h.clubName}>
                  <td className="l">{seasonLabel(h.season)}</td><td className="l">{h.clubName}{h.league && h.leagueName && h.league !== state.leagues[0].id && <small className="muted"> {h.leagueName}</small>}</td><td className="r">{h.place}.º</td>
                  <td className="r">{h.won}-{h.lost}</td><td className="l">{h.playoff}</td><td className="l">{[...(h.moved === 'ascenso' ? ['Ascenso'] : []), ...h.titles].join(', ') || (h.moved === 'descenso' ? 'Descenso' : '—')}</td>
                  <td className="l">{((h.tier ?? 1) > 1 ? OBJ_FEB : OBJ)[h.objective] ?? h.objective}: {h.met ? 'cumplido' : 'no cumplido'}</td>
                  <td className="r">{h.repDelta >= 0 ? '+' : ''}{String(h.repDelta).replace('.', ',')}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        <h3 className="sub">Etapas</h3>
        <ul className="plain">
          {data.stints.map((s, i) => (
            <li key={i}><strong>{s.clubName}</strong>{abroad && s.country ? ` (${s.country})` : ''}: desde {new Date(s.from).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })}
              {s.to ? ` hasta ${new Date(s.to).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })} (${s.reason})` : ', actual'}</li>
          ))}
        </ul>
        {(data.titles.length > 0 || data.awards.length > 0) && (
          <>
            <h3 className="sub">Palmarés</h3>
            <ul className="plain">
              {data.titles.map((t, i) => <li key={i}>{t.title} {seasonLabel(t.season)} ({t.club})</li>)}
              {data.awards.map((a, i) => <li key={'a' + i}>{a.label} {seasonLabel(a.season)}</li>)}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
