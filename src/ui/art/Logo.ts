import { nextId } from './icons';

/**
 * The King Fruit: Crown Rush logo as layered SVG:
 *
 *   crown (gold, gems) tucked behind the title
 *   KING FRUIT: cream halo → dark extrusion → outline → deep-gold bevel → gold face → gloss
 *   CROWN RUSH: on a curved cherry-red ribbon with folded tails
 *   decoration: a cherry pair, leaves on the ribbon tails, sparkles
 *
 * The title uses the bundled Fredoka 700. `textLength` pins the width so every layer lines
 * up and the layout never depends on font metrics. Callers should wait for the font before
 * showing the logo (see `fontsReady` in `ui/dom.ts`).
 */
export function logoSvg(className = ''): string {
  const id = nextId('logo');
  const title = (cls: string, extra = '') =>
    `<text class="${cls}" x="320" y="204" text-anchor="middle" textLength="574" lengthAdjust="spacingAndGlyphs" ${extra}>KING FRUIT</text>`;
  return `
<svg class="kf-logo ${className}" viewBox="0 0 640 330" role="img" aria-label="King Fruit: Crown Rush">
  <defs>
    <linearGradient id="${id}gold" x1="0" y1="118" x2="0" y2="206" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff7cf"/>
      <stop offset="0.28" stop-color="#ffe17a"/>
      <stop offset="0.55" stop-color="#ffc83d"/>
      <stop offset="1" stop-color="#f29a16"/>
    </linearGradient>
    <linearGradient id="${id}crown" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#e8920f"/><stop offset="0.32" stop-color="#ffe38a"/>
      <stop offset="0.6" stop-color="#ffc83d"/><stop offset="1" stop-color="#d98510"/>
    </linearGradient>
    <linearGradient id="${id}gloss" x1="0" y1="120" x2="0" y2="160" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0.05"/>
    </linearGradient>
    <linearGradient id="${id}ribbon" x1="0" y1="226" x2="0" y2="304" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ff7a8b"/><stop offset="0.45" stop-color="#e83b50"/><stop offset="1" stop-color="#b01d38"/>
    </linearGradient>
    <radialGradient id="${id}ruby" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#ffb3bd"/><stop offset="0.45" stop-color="#e83b50"/><stop offset="1" stop-color="#7d0c20"/>
    </radialGradient>
    <radialGradient id="${id}emerald" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#d9ffb0"/><stop offset="0.5" stop-color="#5fc23c"/><stop offset="1" stop-color="#1d6b2a"/>
    </radialGradient>
    <radialGradient id="${id}cherry" cx="0.35" cy="0.32" r="0.75">
      <stop offset="0" stop-color="#ff8a98"/><stop offset="0.5" stop-color="#e83b50"/><stop offset="1" stop-color="#7d0818"/>
    </radialGradient>
    <linearGradient id="${id}leaf" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b8ee7a"/><stop offset="0.5" stop-color="#8dd94a"/><stop offset="1" stop-color="#3f8a2a"/>
    </linearGradient>
    <clipPath id="${id}top"><rect x="0" y="110" width="640" height="44"/></clipPath>
    <filter id="${id}shadow" x="-10%" y="-10%" width="120%" height="140%">
      <feDropShadow dx="0" dy="7" stdDeviation="5" flood-color="#2a1503" flood-opacity="0.38"/>
    </filter>
  </defs>

  <g class="kf-logo__crown">
    <g filter="url(#${id}shadow)">
      <path d="M252 122 L238 50 L284 84 L320 26 L356 84 L402 50 L388 122 Z" fill="#6b3306" stroke="#6b3306" stroke-width="16" stroke-linejoin="round"/>
      <circle cx="237" cy="47" r="13" fill="#6b3306"/><circle cx="320" cy="22" r="13" fill="#6b3306"/><circle cx="403" cy="47" r="13" fill="#6b3306"/>
    </g>
    <path d="M252 122 L238 50 L284 84 L320 26 L356 84 L402 50 L388 122 Z" fill="url(#${id}crown)" stroke="#6b3306" stroke-width="5" stroke-linejoin="round"/>
    <path d="M262 112 L253 70 L286 95 L320 44" fill="none" stroke="#fff3b8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.75"/>
    <rect x="246" y="100" width="148" height="24" rx="10" fill="url(#${id}crown)" stroke="#6b3306" stroke-width="5"/>
    <circle cx="237" cy="47" r="9" fill="url(#${id}ruby)" stroke="#6b3306" stroke-width="4"/>
    <circle cx="320" cy="22" r="9" fill="url(#${id}emerald)" stroke="#6b3306" stroke-width="4"/>
    <circle cx="403" cy="47" r="9" fill="url(#${id}ruby)" stroke="#6b3306" stroke-width="4"/>
    <path d="M320 64 l12 13 -12 13 -12 -13 z" fill="url(#${id}ruby)" stroke="#6b3306" stroke-width="3.5" stroke-linejoin="round"/>
    <circle cx="280" cy="112" r="5" fill="url(#${id}emerald)" stroke="#6b3306" stroke-width="2.5"/>
    <circle cx="360" cy="112" r="5" fill="url(#${id}emerald)" stroke="#6b3306" stroke-width="2.5"/>
    <circle cx="316" cy="73" r="2.6" fill="#fff" opacity="0.9"/>
  </g>

  <g class="kf-logo__title" font-family="Fredoka, ui-rounded, sans-serif" font-weight="700" font-size="104" letter-spacing="1">
    ${title('l-halo', `fill="#fff4d6" stroke="#fff4d6" stroke-width="30" stroke-linejoin="round" filter="url(#${id}shadow)"`)}
    ${title('l-depth', `fill="#6b3306" stroke="#6b3306" stroke-width="15" stroke-linejoin="round" transform="translate(0 10)"`)}
    ${title('l-outline', `fill="#6b3306" stroke="#6b3306" stroke-width="15" stroke-linejoin="round"`)}
    ${title('l-bevel', `fill="#d9820f" transform="translate(0 5)"`)}
    ${title('l-face', `fill="url(#${id}gold)"`)}
    ${title('l-gloss', `fill="url(#${id}gloss)" clip-path="url(#${id}top)"`)}
  </g>

  <g class="kf-logo__ribbon">
    <g filter="url(#${id}shadow)">
      <path d="M176 246 L96 252 L120 276 L94 302 L184 296 Z" fill="#a3182f" stroke="#5a0814" stroke-width="5" stroke-linejoin="round"/>
      <path d="M464 246 L544 252 L520 276 L546 302 L456 296 Z" fill="#a3182f" stroke="#5a0814" stroke-width="5" stroke-linejoin="round"/>
    </g>
    <path d="M150 282 L184 296 L182 278 Z" fill="#6e0d1d"/>
    <path d="M490 282 L456 296 L458 278 Z" fill="#6e0d1d"/>
    <path d="M150 228 Q320 256 490 228 L490 282 Q320 310 150 282 Z" fill="url(#${id}ribbon)" stroke="#5a0814" stroke-width="5" stroke-linejoin="round"/>
    <path d="M162 238 Q320 264 478 238" fill="none" stroke="#ffd2d8" stroke-width="3.2" stroke-linecap="round" opacity="0.7"/>
    <path id="${id}arc" d="M140 269 Q320 297 500 269" fill="none"/>
    <text font-family="Fredoka, ui-rounded, sans-serif" font-weight="700" font-size="38" letter-spacing="6"
      fill="#fff4d6" stroke="#6e0d1d" stroke-width="8" stroke-linejoin="round" paint-order="stroke">
      <textPath href="#${id}arc" startOffset="50%" text-anchor="middle" textLength="250" lengthAdjust="spacing">CROWN RUSH</textPath>
    </text>
    <path d="M102 254 C 84 238, 70 240, 60 250 C 74 262, 90 262, 102 254 Z" fill="url(#${id}leaf)" stroke="#2f6a1c" stroke-width="3" stroke-linejoin="round"/>
    <path d="M538 254 C 556 238, 570 240, 580 250 C 566 262, 550 262, 538 254 Z" fill="url(#${id}leaf)" stroke="#2f6a1c" stroke-width="3" stroke-linejoin="round"/>
  </g>

  <g class="kf-logo__cherries" transform="translate(-34 -36)">
    <path d="M62 120 C 70 96, 84 84, 104 78 M104 78 C 104 98, 98 116, 92 128" fill="none" stroke="#3f7524" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M104 78 C 112 66, 126 62, 136 66 C 128 78, 114 82, 104 78 Z" fill="url(#${id}leaf)" stroke="#2f6a1c" stroke-width="2.6" stroke-linejoin="round"/>
    <circle cx="60" cy="136" r="19" fill="url(#${id}cherry)" stroke="#5a0814" stroke-width="3.5"/>
    <circle cx="94" cy="142" r="17" fill="url(#${id}cherry)" stroke="#5a0814" stroke-width="3.5"/>
    <ellipse cx="53" cy="128" rx="6" ry="4" fill="#fff" opacity="0.75" transform="rotate(-30 53 128)"/>
    <ellipse cx="88" cy="135" rx="5" ry="3.4" fill="#fff" opacity="0.75" transform="rotate(-30 88 135)"/>
  </g>

  <g class="kf-logo__sparkles" fill="#fffbe6">
    <path d="M462 64c1 7 4.6 11 13 12.5-8.4 1.5-12 5.5-13 12.5-1-7-4.6-11-13-12.5 8.4-1.5 12-5.5 13-12.5z"/>
    <path d="M190 40c.7 5 3.2 7.8 9 8.8-5.8 1-8.3 3.8-9 8.8-.7-5-3.2-7.8-9-8.8 5.8-1 8.3-3.8 9-8.8z"/>
    <path d="M610 118c.7 5 3.2 7.8 9 8.8-5.8 1-8.3 3.8-9 8.8-.7-5-3.2-7.8-9-8.8 5.8-1 8.3-3.8 9-8.8z"/>
  </g>
</svg>`;
}

/**
 * Layered gold celebration title ("KING FRUIT!") in the same style as the logo title, with a
 * small crown. Used by the final-evolution celebration.
 */
export function royalTitleSvg(text: string): string {
  const id = nextId('royal');
  const layer = (extra: string) =>
    `<text x="320" y="190" text-anchor="middle" textLength="560" lengthAdjust="spacingAndGlyphs" ${extra}>${text}</text>`;
  return `
<svg class="kf-royal-title" viewBox="0 0 640 230" role="img" aria-label="${text}">
  <defs>
    <linearGradient id="${id}gold" x1="0" y1="105" x2="0" y2="195" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff7cf"/><stop offset="0.3" stop-color="#ffe17a"/>
      <stop offset="0.6" stop-color="#ffc83d"/><stop offset="1" stop-color="#f29a16"/>
    </linearGradient>
    <linearGradient id="${id}gloss" x1="0" y1="105" x2="0" y2="150" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0.05"/>
    </linearGradient>
    <clipPath id="${id}top"><rect x="0" y="95" width="640" height="46"/></clipPath>
    <filter id="${id}shadow" x="-10%" y="-10%" width="120%" height="140%">
      <feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#2a1503" flood-opacity="0.45"/>
    </filter>
  </defs>
  <g transform="translate(320 52)">
    <path d="M-56 34 L-66 -14 L-30 8 L0 -36 L30 8 L66 -14 L56 34 Z" fill="url(#${id}gold)" stroke="#6b3306" stroke-width="6" stroke-linejoin="round"/>
    <rect x="-60" y="26" width="120" height="18" rx="8" fill="url(#${id}gold)" stroke="#6b3306" stroke-width="6"/>
    <circle cx="0" cy="12" r="8" fill="#e8103a" stroke="#6e0d1d" stroke-width="3"/>
    <circle cx="-66" cy="-16" r="7" fill="#ffe17a" stroke="#6b3306" stroke-width="3.5"/>
    <circle cx="0" cy="-38" r="7" fill="#ffe17a" stroke="#6b3306" stroke-width="3.5"/>
    <circle cx="66" cy="-16" r="7" fill="#ffe17a" stroke="#6b3306" stroke-width="3.5"/>
  </g>
  <g font-family="Fredoka, ui-rounded, sans-serif" font-weight="700" font-size="100" letter-spacing="1">
    ${layer(`fill="#fff4d6" stroke="#fff4d6" stroke-width="30" stroke-linejoin="round" filter="url(#${id}shadow)"`)}
    ${layer('fill="#6b3306" stroke="#6b3306" stroke-width="15" stroke-linejoin="round" transform="translate(0 10)"')}
    ${layer('fill="#6b3306" stroke="#6b3306" stroke-width="15" stroke-linejoin="round"')}
    ${layer('fill="#d9820f" transform="translate(0 5)"')}
    ${layer(`fill="url(#${id}gold)"`)}
    ${layer(`fill="url(#${id}gloss)" clip-path="url(#${id}top)"`)}
  </g>
</svg>`;
}
