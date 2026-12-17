import { useEffect, useState } from 'react';

export interface CourtEvent { period: number; clock: number; teamId: string; text: string; score: [number, number] }
interface Side { id: string; name: string; short: string; color: string }

type Kind = 'shot' | 'ft' | 'rebound' | 'turnover' | 'foul' | 'block' | 'sub' | 'other';

/** Qué tipo de acción es, a partir del texto del jugada a jugada */
export function eventKind(text: string): Kind {
  if (/^Cambio|tiempo muerto/i.test(text)) return 'sub';
  if (/tiros? libres?/i.test(text)) return 'ft';
  if (/^Rebote/i.test(text)) return 'rebound';
  if (/^Pérdida|Falta en ataque/i.test(text)) return 'turnover';
  if (/^Tapón/i.test(text)) return 'block';
  if (/^Falta/i.test(text)) return 'foul';
  if (/anota|falla/i.test(text)) return 'shot';
  return 'other';
}

/** Duración de la animación de cada acción en el modo inmersivo (ms) */
export const eventDuration = (e: CourtEvent) => {
  const k = eventKind(e.text);
  return k === 'shot' || k === 'block' ? 3600 : k === 'turnover' ? 2400 : k === 'ft' ? 2000 : k === 'sub' ? 900 : 1500;
};

const PLAY_TEXT: Record<string, string> = {
  'pick and roll': 'monta el pick and roll', cuernos: 'pone a los dos grandes en los codos (cuernos)', 'mano a mano': 'busca el mano a mano',
  'juego de poste': 'mete el balón al poste', aislamiento: 'abre la pista para un aislamiento', 'salida de bloqueo': 'busca al tirador tras bloqueos',
  cortes: 'mueve el balón y corta', flex: 'corre el flex', 'penetración': 'ataca el aro', contraataque: 'sale al contraataque',
};

type Pt = [number, number];
/** Formación de ataque (hacia la derecha) según la fase y la jugada */
function formation(stage: number, play: string, shotSpot: Pt): Pt[] {
  if (stage === 0) return [[150, 75], [188, 22], [188, 128], [205, 50], [210, 100]];
  const sets: Record<string, Pt[]> = {
    'pick and roll': [[198, 70], [236, 12], [236, 138], [214, 112], [206, 78]],
    cuernos: [[194, 75], [240, 12], [240, 138], [222, 55], [222, 95]],
    'mano a mano': [[205, 40], [214, 50], [236, 138], [258, 108], [196, 100]],
    'juego de poste': [[200, 75], [234, 14], [232, 136], [214, 108], [252, 62]],
    aislamiento: [[205, 108], [238, 12], [236, 48], [255, 22], [255, 128]],
    'salida de bloqueo': [[196, 75], [244, 30], [236, 136], [250, 46], [250, 108]],
    cortes: [[204, 60], [232, 22], [246, 106], [220, 128], [240, 80]],
    flex: [[204, 75], [240, 30], [254, 106], [222, 118], [244, 74]],
  };
  const f = sets[play] ?? [[212, 75], [238, 18], [238, 132], [228, 56], [246, 96]];
  if (stage === 1) return f;
  return [shotSpot, ...f.slice(1)];
}

/** Pista 2D animada para el modo inmersivo: sube el balón, se monta la jugada y se resuelve */
export function LiveCourt({ event, prev, home, away, immersive }: { event: CourtEvent; prev?: CourtEvent; home: Side; away: Side; immersive: boolean }) {
  const kind = eventKind(event.text);
  const animated = immersive && (kind === 'shot' || kind === 'block' || kind === 'turnover');
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [stage, setStage] = useState(animated && !reduced ? 0 : 2);
  useEffect(() => {
    if (!animated || reduced) { setStage(2); return; }
    setStage(0);
    const a = window.setTimeout(() => setStage(1), 60);
    const b = window.setTimeout(() => setStage(2), 1300);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, [event, animated, reduced]);

  const atkHome = event.teamId === home.id;
  const attack = atkHome ? home : away;
  const defense = atkHome ? away : home;
  const before = prev?.score ?? [0, 0];
  const points = event.score[0] + event.score[1] - before[0] - before[1];
  const play = (/\(([^)]+)\)/.exec(event.text)?.[1] ?? (/contraataque/.test(event.text) ? 'contraataque' : '')).replace(/s$/, '') || '';
  const playKey = Object.keys(PLAY_TEXT).find(k => play.startsWith(k.replace(/s$/, ''))) ?? '';
  const three = /triple/.test(event.text);
  const rim = /bandeja|mate|tras rebote/.test(event.text);
  const ft = kind === 'ft';
  const spot: Pt = ft ? [222, 75] : three ? [200, 30] : rim ? [256, 82] : /poste/.test(event.text) ? [250, 62] : [228, 48];
  const atk = ft ? [spot, [236, 58], [236, 92], [194, 40], [194, 110]] as Pt[] : formation(stage, playKey, spot);
  // Defensores: entre su par y el aro
  const def = atk.map(([x, y], i) => [x + (268 - x) * 0.22 + (i === 0 && kind === 'turnover' && stage === 2 ? -14 : 0), y + (75 - y) * 0.15] as Pt);
  const ballAt: Pt = stage === 2 && points > 0 ? [264, 75] : stage === 2 && kind === 'turnover' ? def[0] : atk[0];
  const shooterName = /^([^\s]+(?:\s[^\s]+)?)\s(?:anota|falla)/.exec(event.text)?.[1];
  const narration = stage === 0 ? `${attack.name} sube el balón`
    : stage === 1 && playKey ? `${attack.name} ${PLAY_TEXT[playKey]}` : event.text;
  const flip = atkHome ? undefined : 'translate(280 0) scale(-1 1)';
  const move = (p: Pt) => ({ transform: `translate(${p[0]}px, ${p[1]}px)`, transition: animated && !reduced ? 'transform 1s cubic-bezier(.4,.1,.2,1)' : 'none' });

  return (
    <div className="lc">
      <svg className="court" viewBox="-6 -6 292 162" role="img" aria-label={`Jugada de ${attack.name}: ${event.text}`}>
        <defs>
          <pattern id="lc-parquet" width="54" height="12" patternUnits="userSpaceOnUse">
            <rect width="54" height="12" fill="#eac18a" />
            <path fill="#f3cf9e" d="M0 0h35v6H0zM12 6h32v6H12z" />
          </pattern>
        </defs>
        <g stroke="white" fill="none" strokeWidth="1">
          <rect width="280" height="150" fill="url(#lc-parquet)" />
          <path d="M140 0v150" />
          <circle cx="140" cy="75" r="18" />
          {[0, 1].map(i => (
            <g key={i} transform={i ? 'translate(280 0) scale(-1 1)' : undefined}>
              <path d="M0 9h30a67.5 67.5 0 0 1 0 132H0" />
              <rect y="50.5" width="58" height="49" fill="#33485c" />
              <path d="M58 57a18 18 0 0 1 0 36M16 62a13 13 0 0 1 0 26M12 66v18" />
              <circle cx="16" cy="75" r="3" stroke="#ff924a" />
            </g>
          ))}
        </g>
        <g transform={flip}>
          {def.map((p, i) => (
            <g key={'d' + i} style={move(p)}>
              {defense === home ? <circle r="5.6" fill={defense.color} stroke="#17202b" /> : <rect x="-5" y="-5" width="10" height="10" rx="1" fill={defense.color} stroke="#17202b" />}
            </g>
          ))}
          {atk.map((p, i) => (
            <g key={'a' + i} style={move(p)}>
              {attack === home ? <circle r="5.6" fill={attack.color} stroke="#17202b" /> : <rect x="-5" y="-5" width="10" height="10" rx="1" fill={attack.color} stroke="#17202b" />}
              {i === 0 && stage === 2 && shooterName && (
                <text y="-9" textAnchor="middle" fontSize="7" fill="#17202b" stroke="white" strokeWidth="2" paintOrder="stroke" transform={flip ? 'scale(-1 1)' : undefined}>{shooterName}</text>
              )}
            </g>
          ))}
          <g style={move(ballAt)}>
            <circle r="4" fill="#ff892b" stroke="#47200d" strokeWidth=".65" transform="translate(4 -4)" />
          </g>
        </g>
      </svg>
      <p className={'lc-text stage-' + stage} key={narration}>{narration}</p>
    </div>
  );
}
