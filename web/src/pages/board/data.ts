// Datos del cuaderno de jugadas y su guardado automático.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { useGame } from '../../App';
import { useLoad } from '../shared';
import type { TacticDraft } from '../TacticPage';
import type { BoardPlay } from './model';
import type { Scheme } from './shapes';

export interface BoardPerson {
  id: string; name: string; position: number; dorsal: number; portrait: string | null; injury: boolean;
  three: number; mid: number; finishing: number; post: number; passing: number; handling: number; strength: number;
}
export interface SavedPlay extends BoardPlay { known: number; fresh: boolean; use: { n: number; clean: number; pts: number } | null }
export interface Rival { id: string; name: string; short: string; color: string; date: string; five: { id: string; name: string; dorsal: number; position: number }[]; defense: Scheme | null; favourite: string | null }
export interface BoardData {
  max: number; plays: SavedPlay[]; rest: { n: number; pts: number } | null; people: BoardPerson[]; five: string[];
  book: Record<string, { finish: number[]; shots: Record<'rim' | 'post' | 'mid' | 'three', number> } | null>;
  rival: Rival | null;
}

export const SLOTS = ['Base', 'Escolta', 'Alero', 'Ala-pívot', 'Pívot'];

/** Parte de los ataques que se lleva una jugada en el sistema que se edita. `drawn`: las del cuaderno que ya están dibujadas */
export function playShare(d: TacticDraft, weight: number, drawn: string[]): number {
  const t = d.t!;
  const total = Object.values(t.plays).reduce((a, b) => a + (b ?? 0), 0) + drawn.reduce((a, id) => a + (t.ownWeights?.[id] ?? 0), 0);
  return total ? Math.round((100 * weight) / total) : 0;
}

/** Segunda unidad: por cada puesto, el mejor de los que no son titulares */
export function secondUnit(d: TacticDraft): string[] {
  const used = new Set(d.starters), out: string[] = [];
  for (let pos = 1; pos <= 5; pos++) {
    const best = d.players!.filter(p => !used.has(p.id) && !p.injury).sort((a, b) => Math.abs(a.position - pos) * 25 - a.ratingRaw - (Math.abs(b.position - pos) * 25 - b.ratingRaw))[0];
    if (!best) return d.starters;
    used.add(best.id); out.push(best.id);
  }
  return out;
}

/** El cuaderno en edición: cada cambio se guarda solo un instante después. Si un guardado falla, se espera al siguiente cambio */
export function useNotebook(d: TacticDraft, five: string[]) {
  const { saveId, state, notify } = useGame();
  const url = `/api/saves/${saveId}/board`;
  const { data } = useLoad<BoardData>(`${url}?system=${d.sel}&five=${five.join(',')}`, [state.date]);
  const [plays, setPlays] = useState<SavedPlay[] | null>(null);
  const [tick, setTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const dirty = useRef(new Set<string>());
  const latest = useRef<SavedPlay[]>([]);
  latest.current = plays ?? [];
  useEffect(() => { if (data && !dirty.current.size) setPlays(data.plays); }, [data]);
  const flush = useCallback(async () => {
    const ids = [...dirty.current];
    dirty.current.clear();
    if (!ids.length) return;
    setSaving(true);
    for (const id of ids) {
      const p = latest.current.find(x => x.id === id);
      if (!p) continue;
      try {
        const r = await api.put<{ known: number }>(`${url}/${id}`, { play: { name: p.name, start: p.start, ball: p.ball, steps: p.steps } });
        setPlays(l => l && l.map(x => (x.id === id ? { ...x, known: r.known } : x)));
      } catch (e) { notify((e as Error).message); }
    }
    setSaving(false);
  }, [url, notify]);
  useEffect(() => {
    if (!tick) return;
    const id = window.setTimeout(() => { void flush(); }, 600);
    return () => window.clearTimeout(id);
  }, [tick, flush]);
  // Al salir de la pizarra con algo pendiente, se guarda igualmente
  const last = useRef(flush);
  last.current = flush;
  useEffect(() => () => { void last.current(); }, []);
  const edit = useCallback((p: BoardPlay) => {
    setPlays(l => l && l.map(x => (x.id === p.id ? { ...x, ...p } : x)));
    dirty.current.add(p.id);
    setTick(n => n + 1);
  }, []);
  const create = async (from: string): Promise<string | null> => {
    await flush();
    if (d.dirty && !(await d.save(true))) return null;
    try {
      const r = await api.post<BoardData & { created: string }>(url, { from, system: d.sel });
      setPlays(r.plays);
      d.reload();
      return r.created;
    } catch (e) { notify((e as Error).message); return null; }
  };
  const remove = async (id: string) => {
    dirty.current.delete(id);
    if (d.dirty && !(await d.save(true))) return;
    try { const r = await api.del<BoardData>(`${url}/${id}`); setPlays(r.plays); d.reload(); } catch (e) { notify((e as Error).message); }
  };
  return { data, plays, edit, create, remove, busy: saving || dirty.current.size > 0 };
}
export type Notebook = ReturnType<typeof useNotebook>;
