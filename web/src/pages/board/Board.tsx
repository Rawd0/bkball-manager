import './Board.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Loading, useChange } from '../shared';
import type { TacticDraft } from '../TacticPage';
import { AttackBoard } from './AttackBoard';
import { PlayThumb } from './BoardCourt';
import { playShare, secondUnit, useNotebook } from './data';
import { DefenseBoard } from './DefenseBoard';
import { CLASSICS, readPlay, SYSTEM_PLAYS } from './model';
import { reduced } from './usePlayback';

type Pick = { own: string } | { book: string } | 'defensa';
/** Jugada pedida desde otra pantalla (#/tactica/pizarra?jugada=j3) */
const wanted = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('jugada');

/** Pizarra: las jugadas del entrenador, las del libro y cómo se defiende al próximo rival */
export function BoardTab({ d }: { d: TacticDraft }) {
  const [unit, setUnit] = useState<'titulares' | 'suplentes'>('titulares');
  const five = useMemo(() => (unit === 'titulares' ? d.starters : secondUnit(d)), [unit, d.starters, d.players]);
  const nb = useNotebook(d, five);
  const [sel, setSel] = useState<Pick | null>(null);
  const [first, setFirst] = useState(1);
  const [adding, setAdding] = useState(false);
  const [seen, setSeen] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const { plays, data } = nb;

  // Al entrar: la que se ha pedido, tu primera jugada o, si no tienes, la que más busca el equipo
  useEffect(() => {
    if (sel || !plays || !d.t) return;
    setSel(plays.length ? { own: plays.find(p => p.id === wanted())?.id ?? plays[0].id } : { book: Object.entries(d.t.plays).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0][0] });
  }, [plays, sel, d.t]);

  // Al elegir algo, la pista queda a la vista (en el móvil y la tableta la lista va encima)
  useChange(() => {
    if (!seen) return;
    const el = root.current?.querySelector('.bd-stage, .bd-gallery'), y = el?.getBoundingClientRect().top ?? 100;
    if (y < 0 || y > innerHeight * 0.4) el!.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
  }, [seen]);

  if (!plays || !data || !d.t || !sel) return <Loading />;
  const own = sel !== 'defensa' && 'own' in sel ? sel.own : null, page = sel !== 'defensa' && 'book' in sel ? sel.book : null;
  const saved = own ? plays.find(p => p.id === own) : undefined, book = page ? SYSTEM_PLAYS[page as keyof typeof SYSTEM_PLAYS] : undefined;
  const drawn = plays.filter(p => p.steps.length).map(p => p.id), full = plays.length >= data.max;
  const choose = (p: Pick, step = 1) => { setSel(p); setFirst(step); setAdding(false); setSeen(n => n + 1); };
  const add = async (from: string) => {
    const id = await nb.create(from);
    if (id) choose({ own: id }, from === 'blanca' ? 0 : 1);
  };

  return (
    <div className="bd" ref={root}>
      <section className="panel bd-list" aria-label="Jugadas">
        <div className="bd-mine">
          <h2>Tus jugadas</h2>
          <ul>
            {plays.map(p => {
              const on = own === p.id && !adding;
              return (
                <li key={p.id}><button className={'bd-item' + (on ? ' on' : '')} aria-pressed={on} onClick={() => choose({ own: p.id }, Math.min(1, p.steps.length))}>
                  <PlayThumb play={p} spot={readPlay(p).spot} />
                  <span><strong>{p.name}</strong><small>{p.steps.length ? `${playShare(d, d.t!.ownWeights?.[p.id] ?? 0, drawn)} % de los ataques` : 'Sin dibujar'}</small></span>
                </button></li>
              );
            })}
          </ul>
          {full
            ? <p className="muted small">El cuaderno está lleno: borra alguna para dibujar otra.</p>
            : <button className={'btn bd-new' + (adding ? ' on' : '')} aria-expanded={adding} onClick={() => { setAdding(x => !x); setSeen(n => n + 1); }}>Nueva jugada</button>}
        </div>
        <div className="bd-book">
          <h2>Del libro</h2>
          <ul>
            {d.data!.options.plays.map(o => {
              const on = page === o.key && !adding;
              return <li key={o.key}><button aria-pressed={on} className={on ? 'on' : ''} onClick={() => choose({ book: o.key })}><span>{o.label}</span><b>{playShare(d, d.t!.plays[o.key] ?? 0, drawn)} %</b></button></li>;
            })}
          </ul>
        </div>
        {data.rival && (
          <div className="bd-book bd-def">
            <h2>Defensa</h2>
            <ul><li><button aria-pressed={sel === 'defensa' && !adding} className={sel === 'defensa' && !adding ? 'on' : ''} onClick={() => choose('defensa')}><span><i>Defensa contra</i><em>Contra</em> {data.rival.name}</span></button></li></ul>
          </div>
        )}
      </section>

      {adding ? (
        <section className="panel bd-gallery">
          <h2>¿Por dónde empiezas?</h2>
          <p className="muted">Elige una y cámbiala a tu gusto: el equipo jugará lo que quede dibujado. El cuaderno va contigo si cambias de club.</p>
          <div className="bd-cards">
            {[CLASSICS[CLASSICS.length - 1], ...CLASSICS.slice(0, -1)].map(c => (
              <button key={c.id} className="bd-card" onClick={() => add(c.id)}>
                <PlayThumb play={c} spot={readPlay(c).spot} /><strong>{c.name}</strong><small>{c.text}</small>
              </button>
            ))}
          </div>
          <button className="btn" onClick={() => setAdding(false)}>Cancelar</button>
        </section>
      ) : sel === 'defensa' && data.rival ? <DefenseBoard d={d} data={data} rival={data.rival} />
        : (saved ?? book) && (
          <AttackBoard key={own ?? page} d={d} data={data} nb={nb} saved={saved} book={book} five={five} unit={unit} onUnit={setUnit} first={first} drawn={drawn}
            onCopy={full ? undefined : () => add(own ?? page!)} onRemoved={() => setSel(null)} />
        )}
    </div>
  );
}
