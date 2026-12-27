// Historial de pantallas de la partida. Cada paso guarda qué pantalla era, cómo se llama y por dónde iba; la pantalla misma se queda
// montada pero oculta (App.tsx), así que al volver están los mismos filtros, pestañas y textos.
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Step {
  id: string;
  /** Orden dentro del historial del navegador */
  n: number;
  hash: string;
  title: string;
  /** Pasos seguidos por las pestañas de una misma página (Táctica) comparten pantalla: así no se pierde lo que se está editando */
  group: string;
  y: number;
  /** Tablas y listas con desplazamiento propio */
  inner: [Element, number, number][];
}
interface Saved { scope: string; base: number; steps: { id: string; n: number; hash: string; title: string }[] }
const KEY = 'bkball.nav';
let serial = 0;
let current: Step | null = null;

/** Cambia la dirección de la pantalla actual sin crear un paso nuevo */
export function replaceHash(hash: string): void {
  history.replaceState(history.state, '', hash);
  if (current) current.hash = hash;
}
/** La prensa se lee en el buzón: la dirección antigua se cambia sin dejar un paso en medio */
function tidyHash(): string {
  if (/^#\/?prensa/.test(location.hash)) history.replaceState(history.state, '', '#/buzon?filtro=prensa');
  return location.hash;
}
export const routeOf = (hash: string): string[] => (hash.replace(/^#\/?/, '').split('?')[0] || 'buzon').split('/');
/** Lo que está a la vista con ese identificador: puede haber otra pantalla igual, oculta, en el historial */
export const visibleById = (id: string) => (id ? [...document.querySelectorAll<HTMLElement>('#' + CSS.escape(id))].find(el => el.getClientRects().length > 0) ?? null : null);

/**
 * Pasos de la partida (`scope`: partida y club; al cambiar, se empieza de cero). `keep`: pantallas que se conservan;
 * `tabs`: páginas con pestañas en la dirección que son una sola pantalla; `label`: nombre de una pantalla si no tiene título propio.
 */
export function useSteps(scope: string, keep: number, kept: (page: string) => boolean, tabs: (page: string) => boolean, label: (route: string[]) => string) {
  const steps = useRef(new Map<string, Step>()), base = useRef(0);
  const make = (n: number, id = `${Date.now().toString(36)}-${++serial}`, group = id): Step => ({ id, n, hash: tidyHash(), title: '', group, y: 0, inner: [] });
  const save = () => {
    try { sessionStorage.setItem(KEY, JSON.stringify({ scope, base: base.current, steps: [...steps.current.values()].map(({ id, n, hash, title }) => ({ id, n, hash, title })) } satisfies Saved)); } catch { /* sin almacenamiento */ }
  };
  const [now, setNow] = useState<Step>(() => {
    history.scrollRestoration = 'manual';
    const st = history.state as { step?: string; n?: number } | null;
    let saved: Saved | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null; } catch { /* sin almacenamiento */ }
    // Al recargar la página se conserva el camino, aunque las pantallas se vuelven a cargar
    const mine = saved?.scope === scope && st?.step ? saved.steps.find(s => s.id === st.step) : undefined;
    if (saved && mine) {
      base.current = saved.base;
      for (const s of saved.steps) steps.current.set(s.id, { ...s, group: s.id, y: 0, inner: [] });
      return (current = steps.current.get(mine.id)!);
    }
    const s = make((st?.n ?? 0) + 1);
    base.current = s.n;
    history.replaceState({ step: s.id, n: s.n }, '');
    steps.current.set(s.id, s);
    return (current = s);
  });
  const [alive, setAlive] = useState<Step[]>([now]);

  useEffect(() => {
    const on = () => {
      const from = current!;
      from.y = window.scrollY;
      const main = document.querySelector('main');
      from.title = [...(main?.querySelectorAll('h1') ?? [])].find(h => h.getClientRects().length)?.textContent?.trim() || label(routeOf(from.hash));
      from.inner = [...(main?.querySelectorAll('.scroll') ?? [])].filter(e => e.scrollLeft || e.scrollTop).map(e => [e, e.scrollLeft, e.scrollTop]);
      const st = history.state as { step?: string; n?: number } | null;
      let to = st?.step ? steps.current.get(st.step) : undefined;
      if (!to && st?.step) to = make(st.n ?? from.n, st.step);           // un paso de antes de entrar en la partida
      if (!to) {
        to = make(from.n + 1);
        if (tabs(routeOf(from.hash)[0]) && routeOf(from.hash)[0] === routeOf(to.hash)[0]) to.group = from.group;
        history.replaceState({ step: to.id, n: to.n }, '', to.hash);
        // Al tomar otro camino, lo que había hacia adelante deja de existir
        for (const s of [...steps.current.values()]) if (s.n >= to.n) steps.current.delete(s.id);
      }
      steps.current.set(to.id, to);
      current = to;
      const next = to;
      setNow(next);
      setAlive(old => [...old.filter(s => s !== next && steps.current.has(s.id) && (s !== from || kept(routeOf(s.hash)[0]))), next].slice(-keep));
      save();
    };
    window.addEventListener('hashchange', on);
    save();
    return () => window.removeEventListener('hashchange', on);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  const at = useCallback((n: number) => [...steps.current.values()].find(s => s.n === n) ?? null, []);
  return { now, alive, back: now.n > base.current ? at(now.n - 1) : null, forward: at(now.n + 1) };
}
