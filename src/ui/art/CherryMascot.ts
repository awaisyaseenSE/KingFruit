import { nextId } from './icons';

/**
 * 2D illustration of the hero cherry for the loading screen and the HUD portrait.
 * Drawn to match the 3D character: deep glossy crimson with darker poles, a top dimple, a
 * curved stem with one leaf, big brown eyes with two catchlights, rosy blush, an open smile,
 * mitten hands and bean shoes.
 *
 * Animated parts are separate groups (`.m-body`, `.m-arm-r`, `.m-lid`) that CSS animates.
 */
export function cherryMascotSvg(opts: { className?: string; portrait?: boolean } = {}): string {
  const id = nextId('mas');
  const viewBox = opts.portrait ? '14 24 172 160' : '0 0 200 232';
  const eye = (cx: number) => `
    <g class="m-eye">
      <ellipse cx="${cx}" cy="116" rx="17.5" ry="21.5" fill="url(#${id}sclera)" stroke="#43060f" stroke-width="2.4"/>
      <circle cx="${cx + 2}" cy="120" r="12.5" fill="url(#${id}iris)"/>
      <circle cx="${cx + 2.5}" cy="121" r="6.6" fill="#1c0305"/>
      <circle cx="${cx - 3.5}" cy="112.5" r="4.8" fill="#fff"/>
      <circle cx="${cx + 7}" cy="126" r="2.2" fill="#fff" opacity="0.9"/>
      <ellipse class="m-lid" cx="${cx}" cy="116" rx="19" ry="23" fill="url(#${id}lid)" clip-path="url(#${id}eyeclip${cx})"/>
      <clipPath id="${id}eyeclip${cx}"><ellipse cx="${cx}" cy="116" rx="18.2" ry="22.2"/></clipPath>
    </g>`;
  return `
<svg class="kf-mascot ${opts.className ?? ''}" viewBox="${viewBox}" aria-hidden="true">
  <defs>
    <radialGradient id="${id}skin" cx="0.36" cy="0.34" r="0.78">
      <stop offset="0" stop-color="#ff7a89"/><stop offset="0.3" stop-color="#e83b50"/>
      <stop offset="0.72" stop-color="#bd1230"/><stop offset="1" stop-color="#6e0616"/>
    </radialGradient>
    <radialGradient id="${id}rim" cx="0.78" cy="0.8" r="0.5">
      <stop offset="0" stop-color="#ff5468" stop-opacity="0.55"/><stop offset="1" stop-color="#ff5468" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${id}lid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d8283f"/><stop offset="1" stop-color="#b4152e"/>
    </linearGradient>
    <radialGradient id="${id}sclera" cx="0.4" cy="0.35" r="0.8">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.75" stop-color="#f6eee8"/><stop offset="1" stop-color="#dccfc6"/>
    </radialGradient>
    <radialGradient id="${id}iris" cx="0.5" cy="0.62" r="0.6">
      <stop offset="0" stop-color="#d9703f"/><stop offset="0.55" stop-color="#6b1d12"/><stop offset="1" stop-color="#2a0507"/>
    </radialGradient>
    <linearGradient id="${id}stem" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="#3f7524"/><stop offset="0.7" stop-color="#7fb342"/><stop offset="1" stop-color="#8a6a2e"/>
    </linearGradient>
    <linearGradient id="${id}leaf" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b8ee7a"/><stop offset="0.45" stop-color="#6fbf3c"/><stop offset="1" stop-color="#2f7a22"/>
    </linearGradient>
    <radialGradient id="${id}shoe" cx="0.4" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#d0344a"/><stop offset="1" stop-color="#6c0614"/>
    </radialGradient>
    <radialGradient id="${id}shadow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#173010" stop-opacity="0.38"/><stop offset="1" stop-color="#173010" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse class="m-shadow" cx="100" cy="220" rx="66" ry="11" fill="url(#${id}shadow)"/>
  <g class="m-body">
    <g class="m-feet">
      <ellipse cx="76" cy="209" rx="21" ry="11.5" fill="url(#${id}shoe)" stroke="#4a0410" stroke-width="2.4"/>
      <ellipse cx="124" cy="209" rx="21" ry="11.5" fill="url(#${id}shoe)" stroke="#4a0410" stroke-width="2.4"/>
      <ellipse cx="70" cy="204" rx="7" ry="3" fill="#fff" opacity="0.4"/>
      <ellipse cx="118" cy="204" rx="7" ry="3" fill="#fff" opacity="0.4"/>
    </g>
    <g class="m-arm-l">
      <path d="M30 140 C 22 150, 20 160, 24 168" stroke="#b5101f" stroke-width="10" stroke-linecap="round" fill="none"/>
      <circle cx="24" cy="170" r="11.5" fill="#c2142a" stroke="#5c0614" stroke-width="2.4"/>
    </g>
    <path d="M100 50 C 66 28, 16 50, 18 120 C 20 178, 60 206, 100 206 C 140 206, 180 178, 182 120 C 184 50, 134 28, 100 50 Z"
      fill="url(#${id}skin)" stroke="#5c0614" stroke-width="3"/>
    <path d="M100 50 C 66 28, 16 50, 18 120 C 20 178, 60 206, 100 206 C 140 206, 180 178, 182 120 C 184 50, 134 28, 100 50 Z" fill="url(#${id}rim)"/>
    <path d="M84 47 C 92 49, 96 53, 100 58 C 104 53, 108 49, 116 47" fill="none" stroke="#7d0818" stroke-width="3" stroke-linecap="round" opacity="0.6"/>
    <ellipse cx="62" cy="80" rx="22" ry="12" fill="#fff" opacity="0.28" transform="rotate(-34 62 80)"/>
    <ellipse cx="55" cy="76" rx="8.5" ry="5" fill="#fff" opacity="0.9" transform="rotate(-34 55 76)"/>
    <ellipse cx="152" cy="170" rx="10" ry="4" fill="#fff" opacity="0.18" transform="rotate(-40 152 170)"/>
    <path d="M58 91 Q 70 84 84 89" fill="none" stroke="#4a0a14" stroke-width="4.6" stroke-linecap="round"/>
    <path d="M116 89 Q 130 84 142 91" fill="none" stroke="#4a0a14" stroke-width="4.6" stroke-linecap="round"/>
    ${eye(76)}
    ${eye(124)}
    <ellipse cx="52" cy="148" rx="15" ry="8.5" fill="#ffb3c4" opacity="0.6"/>
    <ellipse cx="148" cy="148" rx="15" ry="8.5" fill="#ffb3c4" opacity="0.6"/>
    <path d="M83 147 Q 100 150 117 147 Q 115 170 100 172 Q 85 170 83 147 Z" fill="#5a0a16" stroke="#3d0610" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M89 162 Q 100 156 111 162 Q 106 171 100 171 Q 93 171 89 162 Z" fill="#ff7d93"/>
    <path d="M86 149 Q 100 152 114 149" fill="none" stroke="#fff" stroke-width="2.2" opacity="0.85" stroke-linecap="round"/>
    <g class="m-arm-r">
      <path d="M170 136 C 180 126, 184 114, 182 102" stroke="#b5101f" stroke-width="10" stroke-linecap="round" fill="none"/>
      <circle cx="181" cy="98" r="11.5" fill="#c2142a" stroke="#5c0614" stroke-width="2.4"/>
      <circle cx="174" cy="103" r="5" fill="#c2142a" stroke="#5c0614" stroke-width="2"/>
    </g>
    <g class="m-stem">
      <path d="M100 56 C 100 40, 106 22, 128 8" fill="none" stroke="#2f5a1a" stroke-width="10" stroke-linecap="round"/>
      <path d="M100 56 C 100 40, 106 22, 128 8" fill="none" stroke="url(#${id}stem)" stroke-width="6.5" stroke-linecap="round"/>
      <path d="M110 30 C 126 14, 152 12, 170 22 C 158 40, 130 44, 110 30 Z" fill="url(#${id}leaf)" stroke="#2f6a1c" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M114 30 C 130 26, 148 24, 164 23" fill="none" stroke="#2f6a1c" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
      <path d="M124 22 C 134 18, 146 17, 154 19" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity="0.45"/>
    </g>
  </g>
</svg>`;
}
