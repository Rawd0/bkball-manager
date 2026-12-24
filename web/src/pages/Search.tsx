// Buscador global de la barra superior: jugadores, clubes, competiciones, partidos, personal, mensajes, secciones y conceptos.
// Atajos: «/» o Ctrl+K para abrirlo, flechas para moverse, Intro para ir y Escape para cerrar.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '../api';
import { go, useGame } from '../App';
import { Crest, PlayerAvatar } from './shared';
import './Search.css';

interface Hit { title: string; sub: string; to?: string; badge?: { short: string; color: string }; portrait?: string | null; tag?: string }
interface Group { key: string; label: string; total: number; items: Hit[] }
interface Result { q: string; fuzzy: boolean; groups: Group[] }

const RECENT = 'bkball.search';
const recent = {
  get: (): Hit[] => { try { return JSON.parse(localStorage.getItem(RECENT) ?? '[]') as Hit[]; } catch { return []; } },
  add: (h: Hit) => { try { localStorage.setItem(RECENT, JSON.stringify([h, ...recent.get().filter(x => x.to !== h.to)].slice(0, 6))); } catch { /* sin almacenamiento */ } },
};
const IDEAS = ['pívots libres', 'escoltas sub 23', 'jornada 10', 'Euroliga', 'masa salarial'];

export function Magnifier() {
  return <svg className="magnifier" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M15.6 15.6 21 21" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" /></svg>;
}

/** Resalta las letras que coinciden, sin tener en cuenta las tildes */
function Mark({ text, q }: { text: string; q: string }) {
  const plain = [...text].map(c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()[0] ?? c).join('');
  const words = q.split(' ').filter(w => w.length > 1);
  const hit = new Array<boolean>(text.length).fill(false);
  for (const w of words) { let i = plain.indexOf(w); if (i >= 0) for (let k = 0; k < w.length; k++) hit[i + k] = true; i = -1; }
  const out: { t: string; on: boolean }[] = [];
  [...text].forEach((c, i) => { const last = out[out.length - 1]; if (last && last.on === !!hit[i]) last.t += c; else out.push({ t: c, on: !!hit[i] }); });
  return <>{out.map((p, i) => (p.on ? <b key={i}>{p.t}</b> : <span key={i}>{p.t}</span>))}</>;
}

export function Search() {
  const { saveId, state } = useGame();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [data, setData] = useState<Result | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const uid = useId();

  const close = () => { setOpen(false); input.current?.blur(); };
  const start = () => { setOpen(true); requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); }); };

  // Atajos de teclado, salvo si ya se está escribiendo en otro campo
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); start(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  // Un clic fuera cierra la lista
  useEffect(() => {
    if (!open) return;
    const on = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', on);
    return () => document.removeEventListener('pointerdown', on);
  }, [open]);

  // Se busca al dejar de escribir un momento; la respuesta de una búsqueda antigua se descarta
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setData(null); return; }
    let old = false;
    const t = window.setTimeout(async () => {
      try {
        const r = await api.get<Result>(`/api/saves/${saveId}/search?q=${encodeURIComponent(text)}${only ? `&only=${only}` : ''}`);
        if (!old) { setData(r); setCursor(0); setFailed(false); }
      } catch { if (!old) setFailed(true); }
    }, 130);
    return () => { old = true; window.clearTimeout(t); };
  }, [q, only, saveId, state.date]);

  const last = recent.get();
  const flat: Hit[] = data ? data.groups.flatMap(g => g.items.filter(h => h.to)) : q.trim().length < 2 ? last : [];
  const choose = (h: Hit | undefined) => {
    if (!h?.to) return;
    recent.add(h);
    setOpen(false); setQ(''); setOnly(null); setData(null);
    input.current?.blur();
    go(h.to);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Enter') { e.preventDefault(); choose(flat[cursor]); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const n = Math.max(1, flat.length), next = (cursor + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    setCursor(next);
    list.current?.querySelector(`[data-i="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  let index = -1;
  const row = (h: Hit, key: string) => {
    const i = h.to ? ++index : -1;
    const body = (
      <>
        <span className="gs-ic">{h.portrait !== undefined ? <PlayerAvatar portrait={h.portrait} /> : h.badge ? <Crest club={h.badge} size="sm" /> : <span className="gs-dot" />}</span>
        <span className="gs-tx"><span className="gs-t"><Mark text={h.title} q={data?.q ?? ''} /></span><small>{h.sub}</small></span>
        {h.tag && <em className={h.tag === 'Lesionado' ? 'bad' : ''}>{h.tag}</em>}
      </>
    );
    if (!h.to) return <div key={key} className="gs-row note">{body}</div>;
    return (
      <a key={key} id={`${uid}-${i}`} data-i={i} role="option" aria-selected={cursor === i} href={'#/' + h.to} className={'gs-row' + (cursor === i ? ' on' : '')}
        onPointerMove={() => setCursor(i)} onClick={e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); choose(h); }}>{body}</a>
    );
  };

  return (
    <div className={'gs' + (open ? ' open' : '')} ref={box}>
      <button className="gs-open" aria-label="Buscar" onClick={start}><Magnifier /></button>
      <div className="gs-field">
        <Magnifier />
        <input ref={input} type="text" inputMode="search" autoComplete="off" spellCheck={false} placeholder="Buscar jugadores, clubes, competiciones…" aria-label="Buscar en el juego"
          role="combobox" aria-expanded={open} aria-controls={uid} aria-activedescendant={open && flat.length ? `${uid}-${cursor}` : undefined}
          value={q} onChange={e => { setQ(e.target.value); setOnly(null); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={keys} />
        {q ? <button className="gs-x" aria-label="Borrar" onClick={() => { setQ(''); setOnly(null); input.current?.focus(); }}>×</button> : <kbd aria-hidden="true">/</kbd>}
        <button className="gs-close" onClick={close}>Cerrar</button>
      </div>
      {open && (
        <div className="gs-list" ref={list} id={uid} role="listbox" aria-label="Resultados">
          {q.trim().length < 2 ? (
            <>
              {last.length > 0 && <><h3>Lo último que abriste</h3>{last.map((h, i) => row(h, 'r' + i))}</>}
              <h3>Prueba con</h3>
              <div className="gs-ideas">{IDEAS.map(t => <button key={t} onClick={() => { setQ(t); input.current?.focus(); }}>{t}</button>)}</div>
            </>
          ) : failed ? <p className="gs-empty">No se ha podido buscar. Comprueba la conexión con el servidor.</p>
            : !data ? <p className="gs-empty">Buscando…</p>
            : data.groups.length === 0 ? <p className="gs-empty">Nada con «{q.trim()}». Prueba con parte del nombre, un club, una posición o una sección.</p>
            : (
              <>
                {data.fuzzy && <p className="gs-empty">No hay nada escrito exactamente así. Quizá buscabas:</p>}
                {only && <button className="gs-more" onClick={() => setOnly(null)}>Volver a todos los resultados</button>}
                {data.groups.map(g => (
                  <section key={g.key} role="group" aria-label={g.label}>
                    <h3>{g.label}</h3>
                    {g.items.map((h, i) => row(h, g.key + i))}
                    {!only && g.total > g.items.length && <button className="gs-more" onClick={() => { setOnly(g.key); input.current?.focus(); }}>Ver {g.total > 60 ? 'los 60 mejores de' : 'los'} {g.total}</button>}
                  </section>
                ))}
              </>
            )}
        </div>
      )}
    </div>
  );
}
