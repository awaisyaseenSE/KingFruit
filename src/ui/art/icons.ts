/**
 * Custom SVG icon set for the UI. Two families:
 *
 * - **Glyphs** (`glyph`): single-colour icons drawn in `currentColor` with rounded caps, used
 *   on buttons (play, pause, gear, close, restart, home, ...).
 * - **Illustrations** (`coinArt`, `trophyArt`, `wardrobeArt`, ...): small multi-colour pictures
 *   with gradients and highlights for feature buttons and the coin counter.
 *
 * Every illustration takes a fresh id prefix so gradient ids never collide between copies.
 * (In Chrome, an SVG that references a gradient defined inside a hidden or removed SVG
 * renders unfilled.)
 */

let uid = 0;
export const nextId = (prefix: string): string => `${prefix}${(++uid).toString(36)}`;

const svg = (viewBox: string, body: string, cls = 'kf-icon'): string =>
  `<svg class="${cls}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

/** Gear outline as a single even-odd path (outer teeth plus centre hole). */
function gearPath(cx: number, cy: number, teeth: number, rOuter: number, rInner: number, rHole: number): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    const corners = [
      [a - step * 0.5, rInner],
      [a - step * 0.22, rInner],
      [a - step * 0.16, rOuter],
      [a + step * 0.16, rOuter],
      [a + step * 0.22, rInner],
    ];
    for (const [ang, r] of corners) pts.push(`${(cx + Math.cos(ang) * r).toFixed(2)} ${(cy + Math.sin(ang) * r).toFixed(2)}`);
  }
  const hole = `M${cx + rHole} ${cy} a${rHole} ${rHole} 0 1 0 ${-rHole * 2} 0 a${rHole} ${rHole} 0 1 0 ${rHole * 2} 0z`;
  return `M${pts.join(' L')}Z ${hole}`;
}

const GLYPHS = {
  play: `<path d="M9.2 5.6c0-1.5 1.6-2.4 2.9-1.6l12.6 8.4c1.1.8 1.1 2.4 0 3.2L12.1 24c-1.3.8-2.9-.1-2.9-1.6z" fill="currentColor"/>`,
  pause: `<rect x="7.5" y="5.5" width="6" height="19" rx="2.6" fill="currentColor"/><rect x="16.5" y="5.5" width="6" height="19" rx="2.6" fill="currentColor"/>`,
  gear: `<path d="${gearPath(15, 15, 8, 12.6, 9.6, 4.1)}" fill="currentColor" fill-rule="evenodd" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  close: `<path d="M8.5 8.5l13 13M21.5 8.5l-13 13" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" fill="none"/>`,
  restart: `<path d="M22.6 11.2A9 9 0 1 0 24 16.4" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" fill="none"/><path d="M24.9 4.8l.4 8.1-8-1.1z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  home: `<path d="M4.8 14.6L15 5.8l10.2 8.8" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M8 13.4V24c0 .9.7 1.6 1.6 1.6h3.6v-6.2h3.6v6.2h3.6c.9 0 1.6-.7 1.6-1.6V13.4L15 7.6z" fill="currentColor"/>`,
  music: `<path d="M12 22.2V7.6l12-2.8v14.6" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/><ellipse cx="9" cy="22.6" rx="4" ry="3.3" fill="currentColor"/><ellipse cx="21" cy="19.6" rx="4" ry="3.3" fill="currentColor"/>`,
  speaker: `<path d="M5 12.2c0-.9.7-1.6 1.6-1.6h3.6l6.1-4.8c.8-.6 1.9-.1 1.9.9v16.6c0 1-1.1 1.5-1.9.9l-6.1-4.8H6.6c-.9 0-1.6-.7-1.6-1.6z" fill="currentColor"/><path d="M21.6 10.6a6 6 0 0 1 0 8.8M24.6 7.6a10.2 10.2 0 0 1 0 14.8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/>`,
  camera: `<path d="M4.5 11.2c0-1.3 1-2.3 2.3-2.3h3l1.6-2.6c.4-.6 1-.9 1.7-.9h3.8c.7 0 1.3.3 1.7.9l1.6 2.6h3c1.3 0 2.3 1 2.3 2.3v10.4c0 1.3-1 2.3-2.3 2.3H6.8c-1.3 0-2.3-1-2.3-2.3z" fill="currentColor"/><circle cx="15" cy="16.2" r="4.6" fill="none" stroke="var(--glyph-cut, #fff4d6)" stroke-width="2.6"/>`,
  sparkle: `<path d="M13 3.5l2.2 6.3 6.3 2.2-6.3 2.2L13 20.5l-2.2-6.3L4.5 12l6.3-2.2z" fill="currentColor"/><path d="M22.5 17l1.1 3 3 1.1-3 1.1-1.1 3-1.1-3-3-1.1 3-1.1z" fill="currentColor"/>`,
  lock: `<rect x="6" y="13" width="18" height="13" rx="3.4" fill="currentColor"/><path d="M10 13.6V10a5 5 0 0 1 10 0v3.6" stroke="currentColor" stroke-width="3.2" fill="none"/>`,
  check: `<path d="M7 15.6l5.2 5.2L23.4 9" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  back: `<path d="M17.8 7L9.8 15l8 8" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  clock: `<circle cx="15" cy="15.6" r="10" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M15 10v6l4 2.4" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  bolt: `<path d="M17.4 3.6L7.4 17h6.4l-1.6 9.4L22.6 13h-6.6z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>`,
  star: `<path d="M15 3.8l3.3 6.9 7.5 1-5.5 5.2 1.4 7.5L15 20.8l-6.7 3.6 1.4-7.5-5.5-5.2 7.5-1z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  crown: `<path d="M5.2 22.4L3.6 9.6l6.4 5L15 6.2l5 8.4 6.4-5-1.6 12.8z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><rect x="5.2" y="22.6" width="19.6" height="3.4" rx="1.6" fill="currentColor"/>`,
  person: `<circle cx="15" cy="10" r="5" fill="currentColor"/><path d="M5.6 25.4c.6-5 4.5-8.2 9.4-8.2s8.8 3.2 9.4 8.2z" fill="currentColor"/>`,
  shield: `<path d="M15 3.5c3.4 2 6.6 2.8 10 2.8 0 9.4-2.8 15.6-10 20.2C7.8 21.9 5 15.7 5 6.3c3.4 0 6.6-.8 10-2.8z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M15 7.6v15" stroke="var(--glyph-cut, #fff4d6)" stroke-width="2" stroke-linecap="round" opacity=".55"/>`,
  magnet: `<path d="M7.5 4.5h5v10a2.5 2.5 0 0 0 5 0v-10h5v10a7.5 7.5 0 0 1-15 0z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M7.5 4.5h5v4h-5zM17.5 4.5h5v4h-5z" fill="var(--glyph-cut, #fff4d6)" opacity=".85"/>`,
  doubleStar: `<path d="M11.5 4.5l2.4 5 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M21.5 15.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`,
  arrow: `<path d="M15 3l9 12h-5.5v12h-7V15H6z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>`,
  dash: `<path d="M8.6 7.4l7.6 7.6-7.6 7.6M16.2 7.4l7.6 7.6-7.6 7.6" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M2.6 11.4h3.2M1.6 15h4.2M2.6 18.6h3.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity=".7"/>`,
} as const;

export type GlyphName = keyof typeof GLYPHS;

export const glyph = (name: GlyphName): string => svg('0 0 30 30', GLYPHS[name]);

/* ------------------------------------------------------------------ */
/* Illustrations                                                      */
/* ------------------------------------------------------------------ */

/** Gold coin with a raised rim and an embossed crown. */
export function coinArt(): string {
  const g = nextId('coin');
  return svg(
    '0 0 48 48',
    `<defs>
      <radialGradient id="${g}a" cx="0.38" cy="0.32" r="0.75">
        <stop offset="0" stop-color="#fff6c4"/><stop offset="0.45" stop-color="#ffd24a"/><stop offset="1" stop-color="#e38f12"/>
      </radialGradient>
      <linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffcf45"/><stop offset="1" stop-color="#f7b524"/>
      </linearGradient>
    </defs>
    <circle cx="24" cy="26" r="20" fill="#9a5207"/>
    <circle cx="24" cy="23.5" r="20" fill="url(#${g}a)" stroke="#8a4705" stroke-width="2.4"/>
    <circle cx="24" cy="23.5" r="14.2" fill="url(#${g}b)" stroke="#d38a14" stroke-width="2"/>
    <path d="M15.5 29.5l-1.6-10.6 5.4 4.2 4.7-7.4 4.7 7.4 5.4-4.2-1.6 10.6z" fill="#e9981a" stroke="#b36a0b" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M15.5 29.5l-1.6-10.6 5.4 4.2 4.7-7.4 4.7 7.4 5.4-4.2-1.6 10.6z" fill="none" stroke="#fff3b8" stroke-width="1" stroke-linejoin="round" transform="translate(-.5 -.8)" opacity=".6"/>
    <ellipse cx="17" cy="12.5" rx="6.5" ry="3.4" fill="#fff" opacity=".55" transform="rotate(-28 17 12.5)"/>`,
    'kf-art',
  );
}

/** Gold trophy cup with a ruby. */
export function trophyArt(): string {
  const g = nextId('tro');
  return svg(
    '0 0 64 64',
    `<defs>
      <linearGradient id="${g}a" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#e8960f"/><stop offset="0.3" stop-color="#ffe48a"/><stop offset="0.55" stop-color="#ffc83d"/><stop offset="1" stop-color="#d98712"/>
      </linearGradient>
      <radialGradient id="${g}b" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#ff9aa6"/><stop offset="0.5" stop-color="#e83b50"/><stop offset="1" stop-color="#8c1024"/></radialGradient>
    </defs>
    <path d="M14 15c-7 0-9 5-7 10s7 8 12 8M50 15c7 0 9 5 7 10s-7 8-12 8" fill="none" stroke="#7a3f06" stroke-width="7.5" stroke-linecap="round"/>
    <path d="M14 15c-7 0-9 5-7 10s7 8 12 8M50 15c7 0 9 5 7 10s-7 8-12 8" fill="none" stroke="#ffcf4a" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M24 52h16l-2.5-9h-11z" fill="url(#${g}a)" stroke="#7a3f06" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="17" y="51" width="30" height="8" rx="3" fill="url(#${g}a)" stroke="#7a3f06" stroke-width="2.6"/>
    <path d="M13 8h38v8c0 13-8.5 22-19 22S13 29 13 16z" fill="url(#${g}a)" stroke="#7a3f06" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M18 12h5v6c0 6 2 10 5 13-6-1-10-7-10-13z" fill="#fff" opacity=".45"/>
    <path d="M32 15.5l5.2 5.4L32 26.3l-5.2-5.4z" fill="url(#${g}b)" stroke="#6e0d1d" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M30.4 18.4l1.6-1.6" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>`,
    'kf-art',
  );
}

/** A small royal top hat with a cherry badge: the Wardrobe (customisation) entry. */
export function wardrobeArt(): string {
  const g = nextId('war');
  return svg(
    '0 0 64 64',
    `<defs>
      <linearGradient id="${g}a" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#7d1730"/><stop offset="0.35" stop-color="#d23a57"/><stop offset="0.6" stop-color="#b82342"/><stop offset="1" stop-color="#6c1028"/>
      </linearGradient>
      <linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe48a"/><stop offset="1" stop-color="#e3991c"/></linearGradient>
      <radialGradient id="${g}c" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#ff8796"/><stop offset="0.55" stop-color="#e83b50"/><stop offset="1" stop-color="#8f0c1f"/></radialGradient>
    </defs>
    <ellipse cx="32" cy="51" rx="26" ry="8" fill="url(#${g}a)" stroke="#4d0a18" stroke-width="2.6"/>
    <path d="M17 49V19c0-4 6.7-7 15-7s15 3 15 7v30c0 3-6.7 5-15 5s-15-2-15-5z" fill="url(#${g}a)" stroke="#4d0a18" stroke-width="2.6" stroke-linejoin="round"/>
    <ellipse cx="32" cy="19" rx="15" ry="5.4" fill="#9a1d36" stroke="#4d0a18" stroke-width="2.2"/>
    <path d="M17 38c0 3 6.7 5 15 5s15-2 15-5v6.5c0 3-6.7 5-15 5s-15-2-15-5z" fill="url(#${g}b)" stroke="#7a3f06" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M21 24v12" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".35"/>
    <path d="M37 33.5c1.5-4 4.5-6.5 8-7.5" stroke="#3f7524" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    <path d="M45 26c2.5-2.8 6.2-3 8.6-1.6-2 2.6-5.6 3.6-8.6 1.6z" fill="#6fbf3c" stroke="#2f6a1c" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="36" cy="38" r="5.4" fill="url(#${g}c)" stroke="#5c0614" stroke-width="1.8"/>
    <circle cx="34.4" cy="36.4" r="1.6" fill="#fff" opacity=".85"/>`,
    'kf-art',
  );
}

/** Four-point sparkle used as decoration. */
export const sparkleArt = (): string =>
  svg('0 0 20 20', `<path d="M10 0c.8 5 3.4 8.6 10 10-6.6 1.4-9.2 5-10 10-.8-5-3.4-8.6-10-10C6.6 8.6 9.2 5 10 0z" fill="currentColor"/>`, 'kf-sparkle');
