import './MatchReport.css';

export interface CoachInfo { name: string; tags: string[]; vs: { won: number; lost: number } | null; time: string; past: string[]; mood: string | null }

/** Entrenador de otro club: quién es, cómo le gusta jugar y cómo te ha ido contra él */
export function Coach({ c, changes = [] }: { c: CoachInfo; changes?: string[] }) {
  return (
    <div className="coach">
      <p><strong>{c.name}</strong>. <span className="muted">{c.time}.{c.past.length > 0 && ` Antes: ${c.past.join(', ')}.`}{c.vs && ` Contra ti: le has ganado ${c.vs.won} y ha ganado ${c.vs.lost}.`}</span></p>
      <ul className="coach-tags" aria-label={`Cómo juega ${c.name}`}>{c.tags.map(t => <li key={t}>{t}</li>)}</ul>
      {c.mood && <p className="small">{c.mood}</p>}
      {changes.length > 0 && <p><strong>Respecto a la última vez:</strong> {changes.join('; ')}.</p>}
    </div>
  );
}
