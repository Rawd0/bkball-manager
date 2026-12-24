// Escudos inventados: forma, dibujo y segundo color salen de las siglas del club, así cada uno es siempre igual y
// distinto de los demás. No reproducen los escudos oficiales: solo usan el color del club y sus siglas.
import { memo, useId } from 'react';
import { clubVars } from '../api';

const SHAPES = [
  'M20 1.5 37.5 6.5V24C37.5 34.5 30 41.5 20 45 10 41.5 2.5 34.5 2.5 24V6.5Z',
  'M3 3.5H37V27C37 36.5 28.5 41 20 45 11.5 41 3 36.5 3 27Z',
  'M20 1.5 37 10V34.5L20 45 3 34.5V10Z',
  'M20 2.5C31 2.5 37.5 11 37.5 23S31 43.5 20 43.5 2.5 35 2.5 23 9 2.5 20 2.5Z',
  'M5 2H35C34 6 35 8 38 10V25C38 35.5 30 41 20 45 10 41 2 35.5 2 25V10C5 8 6 6 5 2Z',
];
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) || 0);
const toHex = (v: number[]) => '#' + v.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
const mix = (a: string, b: string, k: number) => { const [x, y] = [rgb(a), rgb(b)]; return toHex(x.map((v, i) => v + (y[i] - v) * k)); };
const light = (hex: string) => { const [r, g, b] = rgb(hex); return (r * 299 + g * 587 + b * 114) / 255000; };

/** Dibujo de fondo; la franja central queda lisa para que las siglas se lean */
function Pattern({ kind, a, b }: { kind: number; a: string; b: string }) {
  switch (kind) {
    case 0: return <><path d="M0 0H40V13H0Z" fill={a} /><path d="M0 13H40V15H0Z" fill={b} /></>;
    case 1: return <><path d="M0 0H20V46H0Z" fill={a} opacity=".9" /></>;
    case 2: return <><path d="M0 0H40V5H0ZM0 9H40V13H0ZM0 32H40V36H0ZM0 40H40V46H0Z" fill={a} /></>;
    case 3: return <><path d="M20 31 40 44V46H0V44Z" fill={a} /><path d="M20 28 40 41V44L20 31 0 44V41Z" fill={b} /></>;
    case 4: return <><path d="M0 0H40L0 24Z" fill={a} /></>;
    case 5: return <g fill="none" stroke={a} strokeWidth="2.2"><path d="M20 0V13M20 33V46M4 0C10 6 11 10 10 14M36 0C30 6 29 10 30 14M4 46C10 40 11 36 10 32M36 46C30 40 29 36 30 32" /></g>;
    case 6: return <><path d="M0 0H20V14H0ZM20 32H40V46H20Z" fill={a} /></>;
    default: return <><path d="M12 0H17V14H12ZM23 0H28V14H23ZM12 32H17V46H12ZM23 32H28V46H23Z" fill={a} /></>;
  }
}

export interface CrestClub { short: string; color: string }

export const Crest = memo(function Crest({ club, size }: { club: CrestClub; size?: 'xs' | 'sm' | 'lg' | 'xl' }) {
  const color = /^#[0-9a-f]{6}$/i.test(club.color) ? club.color : '#5a6675';
  const h = hash(club.short), l = light(color);
  const ink = clubVars(color)['--club-ink'] ?? '#fff';
  const shape = SHAPES[h % SHAPES.length], kind = (h >>> 4) % 8;
  // Segundo color: otro tono del mismo, blanco u oro viejo
  const tone = l < 0.22 ? mix(color, '#ffffff', 0.28) : mix(color, '#0d141c', 0.36);
  const second = [tone, l > 0.7 ? '#1c2633' : '#ffffff', tone, l > 0.55 ? '#1c2633' : '#e9c46a'][(h >>> 9) % 4];
  const id = useId();
  return (
    <span className={'crest-badge' + (size ? ' ' + size : '')}>
      <svg viewBox="0 0 40 47" aria-hidden="true" focusable="false">
        <clipPath id={id}><path d={shape} /></clipPath>
        <g clipPath={`url(#${id})`}>
          <path d="M0 0H40V47H0Z" fill={color} />
          <Pattern kind={kind} a={second} b={mix(second, color, 0.45)} />
          <path d="M0 15H40V31H0Z" fill={color} />
        </g>
        <path d={shape} fill="none" stroke="#fff" strokeWidth="1.6" />
        <path d={shape} fill="none" stroke="#17202b" strokeOpacity=".45" strokeWidth=".7" />
        <text x="20" y="27.8" textAnchor="middle" fill={ink}>{club.short.slice(0, 3)}</text>
      </svg>
      <span className="sr-only">{club.short}</span>
    </span>
  );
});
