import { COSMETIC_BY_ID, type AchievementDef } from '../../progression/Catalog';
import { glyph, nextId } from './icons';

/**
 * Phase 5 item art: small multi-colour SVG illustrations for every cosmetic (shop cards, set
 * banners, results) and medallion glyphs for achievements. Hand-written in the same style as
 * the Phase 2 illustrations (outlined shapes, gradients, a soft highlight). Every call uses
 * fresh gradient ids.
 */

const wrap = (body: string): string => `<svg class="kf-art" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${body}</svg>`;
const INK = '#4a2a10';

/** A glossy cherry-shaped swatch painted with a skin's colours. */
function skinSwatch(id: string): string {
  const g = nextId('sk');
  const fills: Record<string, string> = {
    'skin-classic': `<radialGradient id="${g}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ff8a99"/><stop offset=".55" stop-color="#e83b50"/><stop offset="1" stop-color="#8f0c1f"/></radialGradient>`,
    'skin-sunset': `<radialGradient id="${g}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffd2a1"/><stop offset=".5" stop-color="#ff8f52"/><stop offset="1" stop-color="#d9433f"/></radialGradient>`,
    'skin-ocean': `<radialGradient id="${g}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#b7e2ff"/><stop offset=".5" stop-color="#3f8fff"/><stop offset="1" stop-color="#1d3fa6"/></radialGradient>`,
    'skin-mint': `<radialGradient id="${g}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#eafff6"/><stop offset=".55" stop-color="#8ee9c3"/><stop offset="1" stop-color="#3fae86"/></radialGradient>`,
    'skin-candy': `<radialGradient id="${g}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffe0f2"/><stop offset=".5" stop-color="#ff7ac8"/><stop offset="1" stop-color="#c2368a"/></radialGradient>`,
    'skin-midnight': `<radialGradient id="${g}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#9a8cff"/><stop offset=".5" stop-color="#4b37b8"/><stop offset="1" stop-color="#1b1352"/></radialGradient>`,
    'skin-golden': `<radialGradient id="${g}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff6c4"/><stop offset=".45" stop-color="#ffcf45"/><stop offset="1" stop-color="#c47a0c"/></radialGradient>`,
    'skin-rainbow': `<linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6b6b"/><stop offset=".25" stop-color="#ffc83d"/><stop offset=".5" stop-color="#6fdc6f"/><stop offset=".75" stop-color="#4aa8ff"/><stop offset="1" stop-color="#b86bff"/></linearGradient>`,
  };
  const stars =
    id === 'skin-midnight' || id === 'skin-mint' || id === 'skin-golden'
      ? `<g fill="#fff" opacity=".9"><circle cx="38" cy="30" r="1.3"/><circle cx="24" cy="44" r="1"/><circle cx="42" cy="46" r="1.5"/><circle cx="30" cy="36" r=".9"/></g>`
      : '';
  return wrap(`<defs>${fills[id] ?? fills['skin-classic']}</defs>
    <path d="M32 21c2-6 6-11 12-13" stroke="#3f7524" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M44 8c4-3 9-2 11 1-3 3-8 4-11-1z" fill="#6fbf3c" stroke="#2f6a1c" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="32" cy="39" r="19" fill="url(#${g})" stroke="${INK}" stroke-width="2.4"/>
    ${stars}
    <ellipse cx="24" cy="31" rx="6" ry="3.6" fill="#fff" opacity=".6" transform="rotate(-30 24 31)"/>`);
}

const ART: Record<string, () => string> = {
  'head-little-crown': () => {
    const g = nextId('lc');
    return wrap(`<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe58c"/><stop offset="1" stop-color="#e3991c"/></linearGradient></defs>
      <g transform="rotate(-10 32 36)">
      <path d="M14 46l-3-22 11 9 10-15 10 15 11-9-3 22z" fill="url(#${g})" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
      <rect x="13" y="44" width="38" height="7" rx="3.5" fill="url(#${g})" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="11" cy="22" r="3.6" fill="#fff8ee" stroke="${INK}" stroke-width="1.8"/><circle cx="32" cy="16" r="3.6" fill="#fff8ee" stroke="${INK}" stroke-width="1.8"/><circle cx="53" cy="22" r="3.6" fill="#fff8ee" stroke="${INK}" stroke-width="1.8"/>
      <path d="M32 33c-3-4-8-1-5 3l5 5 5-5c3-4-2-7-5-3z" fill="#e8103a" stroke="#6e0d1d" stroke-width="1.6"/>
      <path d="M19 33l3 9" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".55"/></g>`);
  },
  'head-laurel': () => {
    const g = nextId('la');
    const leaves = (side: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const a = (-90 + side * (35 + i * 22)) * (Math.PI / 180);
        const x = 32 + Math.cos(a) * 20;
        const y = 34 + Math.sin(a) * 20;
        const rot = ((a * 180) / Math.PI + 90 * side).toFixed(0);
        return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="4" ry="8" fill="url(#${g})" stroke="${INK}" stroke-width="1.6" transform="rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
      }).join('');
    return wrap(`<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffc83d"/><stop offset="1" stop-color="#d98712"/></linearGradient></defs>
      <path d="M14 46a20 20 0 0 1 4-26M50 46a20 20 0 0 0-4-26" stroke="#b8670c" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      ${leaves(-1)}${leaves(1)}
      <circle cx="28" cy="54" r="3" fill="url(#${g})" stroke="${INK}" stroke-width="1.6"/><circle cx="36" cy="54" r="3" fill="url(#${g})" stroke="${INK}" stroke-width="1.6"/>`);
  },
  'head-royal-crown': () => {
    const g = nextId('rc');
    return wrap(`<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe58c"/><stop offset="1" stop-color="#e3991c"/></linearGradient>
      <radialGradient id="${g}v" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#b47cff"/><stop offset="1" stop-color="#4a0f7c"/></radialGradient></defs>
      <path d="M16 36c0-12 7-18 16-18s16 6 16 18z" fill="url(#${g}v)" stroke="${INK}" stroke-width="2.2"/>
      <path d="M10 50l-2-24 10 8 7-14 7 14 7-14 7 14 10-8-2 24z" fill="url(#${g})" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
      <rect x="9" y="47" width="46" height="8" rx="4" fill="url(#${g})" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="32" cy="42" r="4.2" fill="#9b4de8" stroke="#3a1068" stroke-width="1.6"/><circle cx="19" cy="43" r="2.6" fill="#fff8ee" stroke="${INK}" stroke-width="1.4"/><circle cx="45" cy="43" r="2.6" fill="#fff8ee" stroke="${INK}" stroke-width="1.4"/>
      <circle cx="8" cy="25" r="3" fill="#fff8ee" stroke="${INK}" stroke-width="1.6"/><circle cx="25" cy="19" r="3" fill="#fff8ee" stroke="${INK}" stroke-width="1.6"/><circle cx="39" cy="19" r="3" fill="#fff8ee" stroke="${INK}" stroke-width="1.6"/><circle cx="56" cy="25" r="3" fill="#fff8ee" stroke="${INK}" stroke-width="1.6"/>`);
  },
  'head-ninja-band': () =>
    wrap(`<path d="M44 30c6 2 12 8 14 16M44 32c4 6 6 12 5 20" stroke="#8e1428" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M44 30c6 2 12 8 14 16M44 32c4 6 6 12 5 20" stroke="#e8303d" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M6 28c8-6 44-6 52 0v10c-8-6-44-6-52 0z" fill="#e8303d" stroke="#6e0d1d" stroke-width="2.4" stroke-linejoin="round"/>
      <rect x="20" y="24" width="24" height="14" rx="3.5" fill="#dfe6ee" stroke="#4b5560" stroke-width="2.2"/>
      <path d="M25 33c4-6 10-6 14-3-4 4-10 5-14 3z" fill="#7d8894" stroke="#4b5560" stroke-width="1.2"/>
      <circle cx="44" cy="31" r="4.6" fill="#e8303d" stroke="#6e0d1d" stroke-width="2"/>`),
  'head-pirate-hat': () => {
    const g = nextId('ph');
    return wrap(`<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b3a5c"/><stop offset="1" stop-color="#211829"/></linearGradient></defs>
      <path d="M50 22c6-6 9-10 8-15-5 2-9 7-11 14" fill="#e8303d" stroke="#6e0d1d" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M4 40c8-14 18-18 28-18s20 4 28 18c-6-2-12-1-16 4-4-6-20-6-24 0-4-5-10-6-16-4z" fill="url(#${g})" stroke="#140d1a" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M4 40c6-2 12-1 16 4 4-6 20-6 24 0 4-5 10-6 16-4" stroke="#ffc83d" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <circle cx="32" cy="32" r="5.4" fill="#ffc83d" stroke="#7a3f06" stroke-width="1.8"/><path d="M32 28.6l1 2.2 2.4.3-1.8 1.6.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z" fill="#fff6e0"/>`);
  },
  'face-eye-patch': () =>
    wrap(`<path d="M6 22c14 2 40-8 54 6" stroke="#1b1520" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M20 30c0-6 6-10 13-10s13 5 13 12c0 8-7 14-14 14s-12-7-12-16z" fill="#2a2030" stroke="#0e0a12" stroke-width="2.4"/>
      <ellipse cx="28" cy="27" rx="5" ry="2.6" fill="#fff" opacity=".35" transform="rotate(-20 28 27)"/>`),
  'face-monocle': () =>
    wrap(`<path d="M40 44c2 6 4 10 10 14" stroke="#d98712" stroke-width="2.2" fill="none" stroke-dasharray="3 2.4" stroke-linecap="round"/>
      <circle cx="30" cy="30" r="16" fill="#dff3ff" opacity=".55"/>
      <circle cx="30" cy="30" r="16" fill="none" stroke="#7a3f06" stroke-width="7"/><circle cx="30" cy="30" r="16" fill="none" stroke="#ffc83d" stroke-width="4"/>
      <path d="M21 24c2-4 6-6 10-6" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".8"/>`),
  'outfit-royal-cape': () => {
    const g = nextId('cp');
    return wrap(`<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a0b5c"/><stop offset=".4" stop-color="#7a2ab8"/><stop offset=".7" stop-color="#5a1690"/><stop offset="1" stop-color="#2e0a4a"/></linearGradient></defs>
      <path d="M16 18c8 4 24 4 32 0l8 38c-12 4-36 4-48 0z" fill="url(#${g})" stroke="#1f0634" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M24 24l-4 30M32 25v31M40 24l4 30" stroke="#b47cff" stroke-width="1.4" opacity=".45"/>
      <path d="M12 17c10 7 30 7 40 0" stroke="#4a2a10" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M12 17c10 7 30 7 40 0" stroke="#fff6e8" stroke-width="7" fill="none" stroke-linecap="round"/>
      <g fill="#1a1418"><circle cx="20" cy="20" r="1"/><circle cx="32" cy="22" r="1"/><circle cx="44" cy="20" r="1"/></g>
      <circle cx="12" cy="17" r="3.4" fill="#ffc83d" stroke="#7a3f06" stroke-width="1.6"/><circle cx="52" cy="17" r="3.4" fill="#ffc83d" stroke="#7a3f06" stroke-width="1.6"/>`);
  },
  'outfit-ninja-sash': () =>
    wrap(`<path d="M28 34c-2 8-6 14-10 20M36 34c2 8 6 14 10 20" stroke="#14111a" stroke-width="9" fill="none" stroke-linecap="round"/>
      <path d="M28 34c-2 8-6 14-10 20M36 34c2 8 6 14 10 20" stroke="#3a3446" stroke-width="5.5" fill="none" stroke-linecap="round"/>
      <path d="M32 30c-8-10-22-8-20 2 2 8 14 6 20-2zM32 30c8-10 22-8 20 2-2 8-14 6-20-2z" fill="#3a3446" stroke="#14111a" stroke-width="2.4" stroke-linejoin="round"/>
      <rect x="4" y="22" width="56" height="5" rx="2.5" fill="#e8303d" opacity=".9"/>
      <circle cx="32" cy="30" r="6" fill="#2c2836" stroke="#14111a" stroke-width="2.2"/>`),
  'outfit-parrot': () =>
    wrap(`<path d="M28 44c-2 8-2 12 0 16M34 44c2 8 4 12 8 15" stroke="#2a62d6" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="31" cy="36" rx="12" ry="14" fill="#e3263b" stroke="#6e0d1d" stroke-width="2.4"/>
      <path d="M22 32c-6 4-6 12-2 16 4-2 8-8 6-14z" fill="#2a62d6" stroke="#14327a" stroke-width="2"/><path d="M22 32c-2 2-3 4-2 6 2-1 4-3 4-6z" fill="#ffcd2e"/>
      <circle cx="33" cy="20" r="11" fill="#e3263b" stroke="#6e0d1d" stroke-width="2.4"/>
      <ellipse cx="36" cy="20" rx="5" ry="6" fill="#fff7ee"/><circle cx="37" cy="19" r="2.4" fill="#1a1216"/><circle cx="38" cy="18" r=".9" fill="#fff"/>
      <path d="M42 18c6 0 8 4 6 10-2-2-4-3-6-3z" fill="#f3dcb0" stroke="#4a2a10" stroke-width="2" stroke-linejoin="round"/>`),
  'outfit-golden-wings': () => {
    const g = nextId('gw');
    const wing = (s: number) =>
      [0, 1, 2, 3].map((k) => `<ellipse cx="${32 + s * (12 + k * 3)}" cy="${30 + k * 4}" rx="${14 - k * 2}" ry="5" fill="url(#${g})" stroke="${INK}" stroke-width="1.8" transform="rotate(${s * (-30 + k * 18)} ${32 + s * (12 + k * 3)} ${30 + k * 4})"/>`).join('');
    return wrap(`<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffc83d"/><stop offset="1" stop-color="#d98712"/></linearGradient></defs>
      ${wing(-1)}${wing(1)}<circle cx="32" cy="34" r="5" fill="url(#${g})" stroke="${INK}" stroke-width="2"/>`);
  },
};

/** Illustration for a cosmetic (skins get a painted swatch). */
export function cosmeticArt(id: string | null): string {
  if (!id) return wrap(`<circle cx="32" cy="32" r="19" fill="none" stroke="#c9a463" stroke-width="3" stroke-dasharray="5 4"/><path d="M24 24l16 16M40 24L24 40" stroke="#c9a463" stroke-width="3.4" stroke-linecap="round"/>`);
  const item = COSMETIC_BY_ID.get(id);
  if (item?.slot === 'skin') return skinSwatch(id);
  return (ART[id] ?? (() => wrap('')))();
}

/** Simple glyphs used on achievement medallions (currentColor). */
const MEDAL: Record<AchievementDef['icon'], string> = {
  fruit: `<circle cx="13" cy="18" r="7.5" fill="currentColor"/><path d="M13 10.5c1-3 4-5 8-6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M19 6c2-2 5-2 6 0-2 2-4 2-6 0z" fill="currentColor"/>`,
  basket: `<path d="M4 13h22l-3 11c-.3 1.2-1.4 2-2.6 2H9.6c-1.2 0-2.3-.8-2.6-2z" fill="currentColor"/><path d="M9 13l4-8M21 13l-4-8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
  star: glyph('star').replace(/^<svg[^>]*>|<\/svg>$/g, ''),
  crown: glyph('crown').replace(/^<svg[^>]*>|<\/svg>$/g, ''),
  trophy: `<path d="M8 4h14v6c0 5-3 8-7 8s-7-3-7-8z" fill="currentColor"/><path d="M8 7H4c0 4 2 6 5 6M22 7h4c0 4-2 6-5 6" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M12 18h6l1 5h-8z" fill="currentColor"/><rect x="8" y="23" width="14" height="4" rx="1.6" fill="currentColor"/>`,
  bolt: glyph('bolt').replace(/^<svg[^>]*>|<\/svg>$/g, ''),
  shield: glyph('shield').replace(/^<svg[^>]*>|<\/svg>$/g, ''),
  clock: glyph('clock').replace(/^<svg[^>]*>|<\/svg>$/g, ''),
  sparkle: glyph('sparkle').replace(/^<svg[^>]*>|<\/svg>$/g, ''),
  hanger: `<path d="M15 9a3 3 0 1 1 3-3" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M15 9v3L3.5 20c-1.4 1-.7 3 1 3h21c1.7 0 2.4-2 1-3L15 12" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linejoin="round"/>`,
  gem: `<path d="M8 6h14l5 6-12 14L3 12z" fill="currentColor"/><path d="M3 12h24M11 6l4 20 4-20" stroke="var(--glyph-cut, #fff4d6)" stroke-width="1.4" fill="none" opacity=".6"/>`,
  mouth: `<circle cx="15" cy="15" r="11" fill="currentColor"/><path d="M8.5 15.5c2 5 11 5 13 0z" fill="var(--glyph-cut, #fff4d6)"/><circle cx="11" cy="11" r="1.6" fill="var(--glyph-cut, #fff4d6)"/><circle cx="19" cy="11" r="1.6" fill="var(--glyph-cut, #fff4d6)"/>`,
};

export function medalGlyph(icon: AchievementDef['icon']): string {
  return `<svg class="kf-icon" viewBox="0 0 30 30" aria-hidden="true" focusable="false">${MEDAL[icon]}</svg>`;
}
