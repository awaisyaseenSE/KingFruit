import * as THREE from 'three';
import { Rng } from '../utils/random';
import { fbm3, noise2, noise3 } from '../utils/noise';
import { cached, canvas, toTexture } from './Textures';

/**
 * Procedural skins for the Phase 3 fruit cast. Each map is painted for a UV sphere whose seam
 * sits at the back (u = 0/1) and whose front faces u = 0.5; canvas top = fruit top.
 * Features sampled around the body use the cylinder trick (cos/sin of u) so the seam is
 * invisible, and spots are widened by 1/sin(latitude) so they stay round on the sphere.
 */

const TAU = Math.PI * 2;

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Draw at x, x−W and x+W so features crossing the seam wrap. */
function wrapDraw(W: number, x: number, draw: (x: number) => void): void {
  for (const ox of [-W, 0, W]) draw(x + ox);
}

/* ------------------------------------------------------------------ */
/* Strawberry: glossy red, golden seeds sitting in small pits           */
/* ------------------------------------------------------------------ */

export function strawberryTextures(): { map: THREE.Texture; bump: THREE.Texture } {
  const map = cached('strawberry-map', () => paintStrawberry(false));
  const bump = cached('strawberry-bump', () => paintStrawberry(true));
  return { map, bump };
}

function paintStrawberry(bump: boolean): THREE.Texture {
  const W = 1024;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  if (bump) {
    ctx.fillStyle = '#808080';
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#c8162a');
    g.addColorStop(0.18, '#e72a35');
    g.addColorStop(0.5, '#f0323a');
    g.addColorStop(0.82, '#d81d2d');
    g.addColorStop(1, '#a50e22');
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, W, H);

  if (!bump) {
    // Gentle mottling so the red isn't flat.
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const a = (x / W) * TAU;
        const n = fbm3(Math.cos(a) * 2.2, Math.sin(a) * 2.2, y * 0.02, 3) - 0.5;
        const k = 1 + n * 0.16;
        const i = (y * W + x) * 4;
        d[i] = Math.min(255, d[i] * k);
        d[i + 1] = Math.min(255, d[i + 1] * k);
        d[i + 2] = Math.min(255, d[i + 2] * k);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // Seeds on a staggered lattice; rows hold fewer seeds toward the poles.
  const rows = 15;
  const rng = new Rng(312);
  for (let r = 0; r < rows; r++) {
    const v = 0.1 + (r / (rows - 1)) * 0.78; // 0 = top
    const theta = v * Math.PI;
    const s = Math.max(0.2, Math.sin(theta));
    const count = Math.max(5, Math.round(30 * s));
    const y = v * H;
    for (let i = 0; i < count; i++) {
      const u = (i + (r % 2) * 0.5) / count + rng.range(-0.008, 0.008);
      const x = u * W;
      const sw = (5.4 / s) * (0.85 + 0.3 * s);
      const sh = 7.4;
      wrapDraw(W, x, (px) => {
        if (bump) {
          ctx.fillStyle = 'rgba(20,20,20,0.85)';
          ctx.beginPath();
          ctx.ellipse(px, y, sw * 1.5, sh * 1.45, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(200,200,200,0.9)';
          ctx.beginPath();
          ctx.ellipse(px, y + 1, sw * 0.65, sh * 0.75, 0, 0, TAU);
          ctx.fill();
          return;
        }
        // Pit shading, then the seed (teardrop pointing up) with a tiny highlight.
        ctx.fillStyle = 'rgba(110, 6, 22, 0.45)';
        ctx.beginPath();
        ctx.ellipse(px, y + 1, sw * 1.45, sh * 1.35, 0, 0, TAU);
        ctx.fill();
        const sg = ctx.createLinearGradient(px, y - sh, px, y + sh);
        sg.addColorStop(0, '#fff1a0');
        sg.addColorStop(0.5, '#ffd04a');
        sg.addColorStop(1, '#e09a1e');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(px, y - sh);
        ctx.quadraticCurveTo(px + sw, y, px, y + sh * 0.85);
        ctx.quadraticCurveTo(px - sw, y, px, y - sh);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.ellipse(px - sw * 0.25, y - sh * 0.25, sw * 0.22, sh * 0.2, 0, 0, TAU);
        ctx.fill();
      });
    }
  }
  return toTexture(c, !bump);
}

/* ------------------------------------------------------------------ */
/* Orange: warm peel with fine pores                                    */
/* ------------------------------------------------------------------ */

export function orangeTextures(): { map: THREE.Texture; bump: THREE.Texture } {
  const map = cached('orange-map', () => paintOrange(false));
  const bump = cached('orange-bump', () => paintOrange(true));
  return { map, bump };
}

function paintOrange(bump: boolean): THREE.Texture {
  const W = 1024;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const top = new THREE.Color('#ffa02a');
  const mid = new THREE.Color('#ff8c14');
  const bot = new THREE.Color('#e86c0c');
  const col = new THREE.Color();
  for (let y = 0; y < H; y++) {
    const v = y / H;
    if (v < 0.5) col.copy(top).lerp(mid, v * 2);
    else col.copy(mid).lerp(bot, (v - 0.5) * 2);
    const s = Math.max(0.15, Math.sin(v * Math.PI));
    for (let x = 0; x < W; x++) {
      const a = (x / W) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Pores: high-frequency cellular-ish noise, scaled so pores stay round toward the poles.
      const pore = noise3(ca * 60 * s, sa * 60 * s, v * 60);
      const pit = smooth(0.62, 0.78, pore);
      const mott = fbm3(ca * 3, sa * 3, v * 6, 3) - 0.5;
      const i = (y * W + x) * 4;
      if (bump) {
        const b = 150 - pit * 110 + mott * 20;
        d[i] = d[i + 1] = d[i + 2] = b;
      } else {
        const k = 1 + mott * 0.12 - pit * 0.1;
        d[i] = Math.min(255, col.r * 255 * k);
        d[i + 1] = Math.min(255, col.g * 255 * k * (1 - pit * 0.05));
        d[i + 2] = Math.min(255, col.b * 255 * k);
      }
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  if (!bump) {
    // Calyx scar at the top, navel at the bottom.
    ctx.fillStyle = 'rgba(150, 70, 10, 0.25)';
    ctx.fillRect(0, 0, W, 8);
    ctx.fillRect(0, H - 8, W, 8);
  }
  const t = toTexture(c, !bump);
  return t;
}

/* ------------------------------------------------------------------ */
/* Mango: golden yellow → orange → coral blush, fine speckles          */
/* ------------------------------------------------------------------ */

export function mangoTexture(): THREE.Texture {
  return cached('mango', () => {
    const W = 512;
    const H = 512;
    const [c, ctx] = canvas(W, H);
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const yellow = new THREE.Color('#ffd23a');
    const orange = new THREE.Color('#ff9a1e');
    const coral = new THREE.Color('#f2503c');
    const green = new THREE.Color('#b9c83a');
    const col = new THREE.Color();
    for (let y = 0; y < H; y++) {
      const v = y / H; // 0 top
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const a = u * TAU;
        // Base: orange top fading to yellow underneath.
        col.copy(orange).lerp(yellow, smooth(0.25, 0.85, v));
        // Coral blush on the upper front-left (u ≈ 0.36), soft-edged.
        const du = Math.atan2(Math.sin(a - 0.36 * TAU), Math.cos(a - 0.36 * TAU)) / Math.PI;
        const blush = Math.exp(-((du / 0.42) ** 2) - (((v - 0.28) / 0.3) ** 2));
        col.lerp(coral, blush * 0.85);
        // A hint of green near the stem end.
        col.lerp(green, smooth(0.08, 0, v) * 0.35);
        const n = fbm3(Math.cos(a) * 2.5, Math.sin(a) * 2.5, v * 5, 3) - 0.5;
        const k = 1 + n * 0.1;
        const i = (y * W + x) * 4;
        d[i] = Math.min(255, col.r * 255 * k);
        d[i + 1] = Math.min(255, col.g * 255 * k);
        d[i + 2] = Math.min(255, col.b * 255 * k);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Tiny pale lenticels.
    const rng = new Rng(55);
    for (let i = 0; i < 380; i++) {
      const v = rng.range(0.08, 0.92);
      const x = rng.range(0, W);
      const y = v * H;
      const s = Math.max(0.3, Math.sin(v * Math.PI));
      ctx.fillStyle = `rgba(255, 245, 190, ${rng.range(0.15, 0.35)})`;
      wrapDraw(W, x, (px) => {
        ctx.beginPath();
        ctx.ellipse(px, y, 1.4 / s, 1.4, 0, 0, TAU);
        ctx.fill();
      });
    }
    return toTexture(c);
  });
}

/* ------------------------------------------------------------------ */
/* Pineapple: diamond scales (shared with the geometry displacement)   */
/* ------------------------------------------------------------------ */

export const PINEAPPLE_CELLS = { around: 12, down: 7 };

/**
 * Diamond-lattice cell coordinates for a UV: returns the "pillow" height 0..1 (1 at the cell
 * centre, 0 on the grooves) and the local cell position.
 */
export function pineappleCell(u: number, v: number, out = { h: 0, fa: 0, fb: 0 }): { h: number; fa: number; fb: number } {
  const A = u * PINEAPPLE_CELLS.around + v * PINEAPPLE_CELLS.down;
  const B = u * PINEAPPLE_CELLS.around - v * PINEAPPLE_CELLS.down;
  const fa = A - Math.floor(A);
  const fb = B - Math.floor(B);
  const ea = 1 - Math.abs(fa * 2 - 1);
  const eb = 1 - Math.abs(fb * 2 - 1);
  out.h = Math.min(1, Math.pow(Math.min(ea, eb) * 2.2, 0.6));
  out.fa = fa;
  out.fb = fb;
  return out;
}

export function pineappleTexture(): THREE.Texture {
  return cached('pineapple', () => {
    const W = 1024;
    const H = 512;
    const [c, ctx] = canvas(W, H);
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const gold = new THREE.Color('#ffc634');
    const deep = new THREE.Color('#e59714');
    const groove = new THREE.Color('#9a5a0a');
    const tipCol = new THREE.Color('#fff0a0');
    const col = new THREE.Color();
    const cell = { h: 0, fa: 0, fb: 0 };
    for (let y = 0; y < H; y++) {
      const v = 1 - y / H; // uv.v (1 = top)
      for (let x = 0; x < W; x++) {
        const u = x / W;
        pineappleCell(u, v, cell);
        col.copy(deep).lerp(gold, cell.h);
        col.lerp(groove, smooth(0.35, 0.0, cell.h));
        // Little four-point star in the middle of each scale (the "eye" of the fruitlet).
        const dx = (cell.fa - 0.5) * 2;
        const dy = (cell.fb - 0.5) * 2;
        const star = Math.max(0, 1 - (Math.abs(dx) * 7 + Math.abs(dy) * 1.4)) + Math.max(0, 1 - (Math.abs(dy) * 7 + Math.abs(dx) * 1.4));
        col.lerp(groove, Math.min(1, star) * 0.55);
        col.lerp(tipCol, smooth(0.86, 1, cell.h) * 0.35);
        const i = (y * W + x) * 4;
        d[i] = col.r * 255;
        d[i + 1] = col.g * 255;
        d[i + 2] = col.b * 255;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(c);
  });
}

/* ------------------------------------------------------------------ */
/* Watermelon: wavy dark stripes on light green                        */
/* ------------------------------------------------------------------ */

export function watermelonTexture(): THREE.Texture {
  return cached('watermelon', () => {
    const W = 1024;
    const H = 512;
    const [c, ctx] = canvas(W, H);
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const light = new THREE.Color('#8fd14f');
    const lightDeep = new THREE.Color('#62ad36');
    const dark = new THREE.Color('#1f6a26');
    const darkDeep = new THREE.Color('#164f1d');
    const col = new THREE.Color();
    const darkCol = new THREE.Color();
    const STRIPES = 14;
    for (let y = 0; y < H; y++) {
      const v = y / H; // 0 top
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const a = u * TAU;
        // Distance to the nearest stripe centre, in stripe units (wraps around naturally).
        const wob = Math.sin(v * 22 + u * 3) * 0.06 + (noise2(u * 40, v * 14) - 0.5) * 0.16;
        const p = u * STRIPES + wob;
        const dist = Math.abs(p - Math.round(p)); // 0..0.5
        const width = 0.21 + 0.05 * Math.sin(v * 9 + Math.round(p) * 1.7);
        const jag = (noise2(u * 140, v * 70) - 0.5) * 0.06;
        const inStripe = smooth(width + 0.03 + jag, width - 0.03 + jag, dist);
        const shade = fbm3(Math.cos(a) * 3, Math.sin(a) * 3, v * 6, 3) - 0.5;
        col.copy(light).lerp(lightDeep, 0.4 + shade * 0.8);
        // Faint pale veins in the light bands.
        const vein = smooth(0.03, 0, Math.abs(noise2(u * 60, v * 9) - 0.5)) * 0.25;
        col.offsetHSL(0, -0.05 * vein, 0.06 * vein);
        darkCol.copy(dark).lerp(darkDeep, 0.5 + shade);
        col.lerp(darkCol, inStripe);
        // Pale blossom spot at the bottom pole, darker stem end at the top.
        col.multiplyScalar(1 - smooth(0.06, 0, v) * 0.25);
        const i = (y * W + x) * 4;
        d[i] = Math.min(255, col.r * 255);
        d[i + 1] = Math.min(255, col.g * 255);
        d[i + 2] = Math.min(255, col.b * 255);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(c);
  });
}
