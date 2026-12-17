import type { FruitId } from '../../characters/fruits';
import { cherryMascotSvg } from './CherryMascot';
import { nextId } from './icons';

/**
 * Head-and-shoulders portraits of every fruit stage for the HUD, the "next evolution" icon and
 * the evolution banner. Drawn to match the 3D characters, sharing one face (eyes with two
 * catchlights, brows, blush, open smile) with the existing cherry mascot.
 */

function face(id: string, cx: number, cy: number, s = 1): string {
  const eye = (x: number) => `
    <ellipse cx="${x}" cy="${cy}" rx="${15 * s}" ry="${18.5 * s}" fill="url(#${id}sclera)" stroke="#2c0a08" stroke-width="2.2"/>
    <circle cx="${x + 2 * s}" cy="${cy + 3.5 * s}" r="${10.8 * s}" fill="url(#${id}iris)"/>
    <circle cx="${x + 2.4 * s}" cy="${cy + 4.4 * s}" r="${5.6 * s}" fill="#1c0305"/>
    <circle cx="${x - 3 * s}" cy="${cy - 3.4 * s}" r="${4.2 * s}" fill="#fff"/>
    <circle cx="${x + 6 * s}" cy="${cy + 8.4 * s}" r="${1.9 * s}" fill="#fff" opacity=".9"/>`;
  const dx = 23 * s;
  return `
    <path d="M${cx - dx - 13 * s} ${cy - 24 * s} q ${12 * s} ${-7 * s} ${25 * s} ${-2 * s}" fill="none" stroke="#3a1208" stroke-width="${4 * s}" stroke-linecap="round"/>
    <path d="M${cx + dx - 12 * s} ${cy - 26 * s} q ${13 * s} ${-5 * s} ${25 * s} ${2 * s}" fill="none" stroke="#3a1208" stroke-width="${4 * s}" stroke-linecap="round"/>
    ${eye(cx - dx)}${eye(cx + dx)}
    <ellipse cx="${cx - 44 * s}" cy="${cy + 28 * s}" rx="${12 * s}" ry="${7 * s}" fill="#ff9fb4" opacity=".6"/>
    <ellipse cx="${cx + 44 * s}" cy="${cy + 28 * s}" rx="${12 * s}" ry="${7 * s}" fill="#ff9fb4" opacity=".6"/>
    <path d="M${cx - 14 * s} ${cy + 27 * s} Q ${cx} ${cy + 30 * s} ${cx + 14 * s} ${cy + 27 * s} Q ${cx + 12 * s} ${cy + 45 * s} ${cx} ${cy + 46 * s} Q ${cx - 12 * s} ${cy + 45 * s} ${cx - 14 * s} ${cy + 27 * s} Z" fill="#5a0a16" stroke="#3d0610" stroke-width="2" stroke-linejoin="round"/>
    <path d="M${cx - 9 * s} ${cy + 38 * s} Q ${cx} ${cy + 33 * s} ${cx + 9 * s} ${cy + 38 * s} Q ${cx + 5 * s} ${cy + 45 * s} ${cx} ${cy + 45 * s} Q ${cx - 5 * s} ${cy + 45 * s} ${cx - 9 * s} ${cy + 38 * s} Z" fill="#ff7d93"/>`;
}

function defs(id: string, body: [string, string, string, string], extra = ''): string {
  return `<defs>
    <radialGradient id="${id}body" cx="0.36" cy="0.32" r="0.8">
      <stop offset="0" stop-color="${body[0]}"/><stop offset="0.35" stop-color="${body[1]}"/>
      <stop offset="0.75" stop-color="${body[2]}"/><stop offset="1" stop-color="${body[3]}"/>
    </radialGradient>
    <radialGradient id="${id}sclera" cx="0.4" cy="0.35" r="0.8">
      <stop offset="0" stop-color="#fff"/><stop offset="0.75" stop-color="#f6eee8"/><stop offset="1" stop-color="#dccfc6"/>
    </radialGradient>
    <radialGradient id="${id}iris" cx="0.5" cy="0.62" r="0.6">
      <stop offset="0" stop-color="#d9703f"/><stop offset="0.55" stop-color="#6b1d12"/><stop offset="1" stop-color="#2a0507"/>
    </radialGradient>
    <linearGradient id="${id}leaf" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b8ee7a"/><stop offset="0.45" stop-color="#6fbf3c"/><stop offset="1" stop-color="#2f7a22"/>
    </linearGradient>
    ${extra}
  </defs>`;
}

const gloss = (x: number, y: number, rot = -34) =>
  `<ellipse cx="${x}" cy="${y}" rx="20" ry="11" fill="#fff" opacity=".3" transform="rotate(${rot} ${x} ${y})"/>
   <ellipse cx="${x - 6}" cy="${y - 3}" rx="7.5" ry="4.4" fill="#fff" opacity=".9" transform="rotate(${rot} ${x - 6} ${y - 3})"/>`;

const leaf = (id: string, d: string) => `<path d="${d}" fill="url(#${id}leaf)" stroke="#2f6a1c" stroke-width="2.6" stroke-linejoin="round"/>`;

function strawberry(cls: string): string {
  const id = nextId('pst');
  const seeds: string[] = [];
  for (let r = 0; r < 6; r++) {
    const y = 70 + r * 20;
    const half = 64 - Math.abs(r - 1.5) * 9 - (r > 3 ? (r - 3) * 6 : 0);
    const n = 5 - (r > 3 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const x = 100 - half + ((i + (r % 2) * 0.5) / (n - 0.5)) * half * 2;
      if (Math.abs(x - 100) < 52 && y > 92 && y < 162) continue; // keep the face clear
      seeds.push(`<path d="M${x} ${y - 5} q 3.6 5 0 9 q -3.6 -4 0 -9z" fill="#ffd04a" stroke="#c98a14" stroke-width="1"/>`);
    }
  }
  return `<svg class="kf-portrait ${cls}" viewBox="0 0 200 200" aria-hidden="true">
    ${defs(id, ['#ff7a80', '#f0323a', '#d01e2e', '#8c0a1e'])}
    <path d="M100 46 C 150 42, 184 74, 178 112 C 172 152, 130 190, 100 192 C 70 190, 28 152, 22 112 C 16 74, 50 42, 100 46 Z" fill="url(#${id}body)" stroke="#5c0614" stroke-width="3"/>
    ${seeds.join('')}
    ${gloss(64, 82)}
    ${face(id, 100, 112, 1)}
    ${leaf(id, 'M100 50 C 86 30, 62 26, 46 36 C 62 52, 84 56, 100 50 Z')}
    ${leaf(id, 'M100 50 C 114 30, 138 26, 154 36 C 138 52, 116 56, 100 50 Z')}
    ${leaf(id, 'M100 50 C 92 30, 96 14, 106 6 C 116 22, 110 40, 100 50 Z')}
    ${leaf(id, 'M100 52 C 84 50, 66 58, 58 70 C 78 72, 92 64, 100 52 Z')}
    ${leaf(id, 'M100 52 C 116 50, 134 58, 142 70 C 122 72, 108 64, 100 52 Z')}
  </svg>`;
}

function orange(cls: string): string {
  const id = nextId('por');
  const pores: string[] = [];
  for (let i = 0; i < 70; i++) {
    const a = (i * 2.399) % (Math.PI * 2);
    const r = 20 + ((i * 37) % 56);
    const x = 100 + Math.cos(a) * r;
    const y = 112 + Math.sin(a) * r * 0.92;
    if (Math.abs(x - 100) < 50 && y > 82 && y < 165) continue;
    pores.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.4" fill="#c25a08" opacity=".35"/>`);
  }
  return `<svg class="kf-portrait ${cls}" viewBox="0 0 200 200" aria-hidden="true">
    ${defs(id, ['#ffc46a', '#ff9a1e', '#f07a12', '#b14c06'])}
    <circle cx="100" cy="112" r="80" fill="url(#${id}body)" stroke="#8a3a04" stroke-width="3"/>
    ${pores.join('')}
    ${gloss(62, 72)}
    ${face(id, 100, 112, 1)}
    <path d="M100 34 C 100 26, 103 18, 110 12" fill="none" stroke="#6b5126" stroke-width="7" stroke-linecap="round"/>
    ${leaf(id, 'M106 22 C 124 6, 158 6, 176 20 C 158 38, 126 40, 106 22 Z')}
  </svg>`;
}

function mango(cls: string): string {
  const id = nextId('pma');
  // Tall tilted teardrop: coral-red shoulder, golden-yellow belly, big leaf; distinct from the orange.
  return `<svg class="kf-portrait ${cls}" viewBox="0 0 200 200" aria-hidden="true">
    ${defs(
      id,
      ['#fff09a', '#ffd23a', '#ffab1e', '#c46a12'],
      `<linearGradient id="${id}blush" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#f0443a" stop-opacity=".95"/><stop offset=".45" stop-color="#ff7a3a" stop-opacity=".55"/><stop offset=".75" stop-color="#ff9a2a" stop-opacity="0"/></linearGradient>`,
    )}
    <g transform="rotate(-14 100 112)">
      <path d="M102 22 C 146 22, 166 62, 162 112 C 158 162, 128 196, 96 196 C 62 196, 38 164, 40 116 C 42 62, 62 22, 102 22 Z" fill="url(#${id}body)" stroke="#8a4006" stroke-width="3"/>
      <path d="M102 22 C 146 22, 166 62, 162 112 C 158 162, 128 196, 96 196 C 62 196, 38 164, 40 116 C 42 62, 62 22, 102 22 Z" fill="url(#${id}blush)"/>
    </g>
    ${gloss(70, 66)}
    ${face(id, 100, 118, 0.92)}
    <path d="M104 26 C 106 18, 110 12, 116 8" fill="none" stroke="#6b5126" stroke-width="6" stroke-linecap="round"/>
    ${leaf(id, 'M106 18 C 84 -2, 40 -2, 16 18 C 40 40, 84 40, 106 18 Z')}
  </svg>`;
}

function pineapple(cls: string): string {
  const id = nextId('ppi');
  const blades = [
    [-40, 70, -0.9],
    [-22, 86, -0.45],
    [0, 96, 0],
    [22, 86, 0.45],
    [40, 70, 0.9],
  ]
    .map(([dx, h, rot]) => {
      const x = 100 + dx;
      return `<path d="M${x - 9} 50 Q ${x} ${50 - h} ${x + 9 * Math.sign(rot || 1) * 0.2} ${50 - h} Q ${x + 6} ${50 - h * 0.4} ${x + 10} 50 Z" fill="url(#${id}leaf)" stroke="#2f6a1c" stroke-width="2.2" stroke-linejoin="round" transform="rotate(${rot * 12} ${x} 50)"/>`;
    })
    .join('');
  return `<svg class="kf-portrait ${cls}" viewBox="0 0 200 200" aria-hidden="true">
    ${defs(
      id,
      ['#ffe58c', '#ffc634', '#e89a14', '#a8620f'],
      `<pattern id="${id}scales" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="26" height="26" fill="none" stroke="#9a5a0a" stroke-width="2.4" opacity=".7"/>
        <path d="M13 8 l1.6 4 4 1 -4 1 -1.6 4 -1.6 -4 -4 -1 4 -1z" fill="#9a5a0a" opacity=".55"/>
      </pattern>`,
    )}
    ${blades}
    <ellipse cx="100" cy="122" rx="70" ry="76" fill="url(#${id}body)" stroke="#8a4a06" stroke-width="3"/>
    <ellipse cx="100" cy="122" rx="70" ry="76" fill="url(#${id}scales)"/>
    <ellipse cx="100" cy="124" rx="54" ry="46" fill="url(#${id}body)" opacity=".55"/>
    ${gloss(66, 80)}
    ${face(id, 100, 118, 0.95)}
  </svg>`;
}

function watermelon(cls: string): string {
  const id = nextId('pwm');
  const stripes = [-62, -38, -14, 14, 38, 62]
    .map((dx) => {
      const x = 100 + dx;
      const bend = dx * 0.35;
      return `<path d="M${x - 6 - bend * 0.2} 40 C ${x - 12 + bend} 80, ${x + 8 + bend} 130, ${x - 4 - bend * 0.3} 190" fill="none" stroke="#1f6a26" stroke-width="${dx === -14 || dx === 14 ? 12 : 14}" stroke-linecap="round" opacity=".92"/>`;
    })
    .join('');
  return `<svg class="kf-portrait ${cls}" viewBox="0 0 200 200" aria-hidden="true">
    ${defs(
      id,
      ['#c4f08a', '#8fd14f', '#4e9a32', '#1f5a1e'],
      `<clipPath id="${id}clip"><circle cx="100" cy="118" r="78"/></clipPath>
       <linearGradient id="${id}gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffc83d"/><stop offset="1" stop-color="#d98510"/></linearGradient>`,
    )}
    <circle cx="100" cy="118" r="78" fill="url(#${id}body)" stroke="#164a1c" stroke-width="3"/>
    <g clip-path="url(#${id}clip)">${stripes}</g>
    ${gloss(62, 80)}
    ${face(id, 100, 120, 1)}
    <path d="M58 52 L50 14 L76 34 L100 6 L124 34 L150 14 L142 52 Z" fill="url(#${id}gold)" stroke="#6b3306" stroke-width="3.5" stroke-linejoin="round"/>
    <rect x="54" y="46" width="92" height="14" rx="6" fill="url(#${id}gold)" stroke="#6b3306" stroke-width="3.5"/>
    <circle cx="100" cy="53" r="5" fill="#e8103a" stroke="#6e0d1d" stroke-width="2"/>
    <circle cx="50" cy="12" r="5" fill="url(#${id}gold)" stroke="#6b3306" stroke-width="2.4"/>
    <circle cx="100" cy="5" r="5" fill="url(#${id}gold)" stroke="#6b3306" stroke-width="2.4"/>
    <circle cx="150" cy="12" r="5" fill="url(#${id}gold)" stroke="#6b3306" stroke-width="2.4"/>
  </svg>`;
}

export function fruitPortraitSvg(id: FruitId, className = ''): string {
  switch (id) {
    case 'cherry':
      return cherryMascotSvg({ portrait: true, className: `kf-portrait ${className}` });
    case 'strawberry':
      return strawberry(className);
    case 'orange':
      return orange(className);
    case 'mango':
      return mango(className);
    case 'pineapple':
      return pineapple(className);
    case 'watermelon':
      return watermelon(className);
  }
}
