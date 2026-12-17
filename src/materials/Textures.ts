import * as THREE from 'three';
import { Rng } from '../utils/random';
import { fbm2, fbm3, noise2, noise3 } from '../utils/noise';

/**
 * Procedurally painted textures. Everything is generated at load time on <canvas>,
 * so the project ships zero third-party image assets (see ASSET_LICENSES.md).
 */

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: false })!;
  return [c, ctx];
}

export function toTexture(c: HTMLCanvasElement, srgb = true, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, THREE.Texture>();
export function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

/* ------------------------------------------------------------------ */

/** Soft radial falloff used for blob shadows, blush and glows. */
export function softDotTexture(): THREE.Texture {
  return cached('softdot', () => {
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return toTexture(c, false);
  });
}

/** Cherry skin: deep crimson with darker poles, faint mottling and tiny lenticels. */
export function cherrySkinTexture(): THREE.Texture {
  return cached('cherry', () => {
    const W = 1024;
    const H = 512;
    const [c, ctx] = canvas(W, H);
    // Vertical gradient (v=0 bottom in three's sphere UVs -> canvas bottom).
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0.0, '#6e0617');
    g.addColorStop(0.1, '#9e0c1f');
    g.addColorStop(0.3, '#cc1528');
    g.addColorStop(0.55, '#d91b2c');
    g.addColorStop(0.85, '#b5101f');
    g.addColorStop(1.0, '#7d0818');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Soft mottling, sampled on a cylinder so the texture wraps around the body seamlessly.
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const ang = (x / W) * Math.PI * 2;
        const cx = Math.cos(ang);
        const cy = Math.sin(ang);
        const n = fbm3(cx * 2, cy * 2, y * 0.024, 3) - 0.5;
        const streak = (noise3(cx * 13, cy * 13, y * 0.006) - 0.5) * 0.5;
        const k = 1 + n * 0.18 + streak * 0.08;
        const i = (y * W + x) * 4;
        d[i] = Math.min(255, d[i] * k);
        d[i + 1] = Math.min(255, d[i + 1] * (k * 0.95));
        d[i + 2] = Math.min(255, d[i + 2] * (k * 0.95));
      }
    }
    ctx.putImageData(img, 0, 0);

    // Lenticels: tiny pale dots, more visible near the equator.
    const rng = new Rng(77);
    for (let i = 0; i < 520; i++) {
      const x = rng.range(0, W);
      const y = rng.range(H * 0.12, H * 0.9);
      const r = rng.range(0.8, 2.2);
      ctx.fillStyle = `rgba(255, 150, 150, ${rng.range(0.08, 0.22)})`;
      for (const ox of [-W, 0, W]) {
        ctx.beginPath();
        ctx.ellipse(x + ox, y, r * 1.6, r, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return toTexture(c);
  });
}

/** Big glossy cartoon iris with painted catchlights (catchlights are also added in 3D). */
export function irisTexture(inner = '#7a2416', outer = '#2a0806', glow = '#d0603a'): THREE.Texture {
  return cached(`iris-${inner}-${outer}`, () => {
    const S = 512;
    const [c, ctx] = canvas(S, S);
    const m = S / 2;
    // Sclera fill outside the iris disc (cap edges).
    ctx.fillStyle = '#fdfbff';
    ctx.fillRect(0, 0, S, S);

    const R = S * 0.5;
    // Iris base.
    const ig = ctx.createRadialGradient(m, m * 1.08, R * 0.1, m, m, R);
    ig.addColorStop(0, glow);
    ig.addColorStop(0.45, inner);
    ig.addColorStop(0.86, outer);
    ig.addColorStop(1, '#14030a');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.arc(m, m, R, 0, Math.PI * 2);
    ctx.fill();

    // Radial fibres.
    const rng = new Rng(9);
    ctx.globalCompositeOperation = 'overlay';
    for (let i = 0; i < 140; i++) {
      const a = rng.range(0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,200,170,${rng.range(0.05, 0.18)})`;
      ctx.lineWidth = rng.range(1, 3);
      ctx.beginPath();
      ctx.moveTo(m + Math.cos(a) * R * 0.42, m + Math.sin(a) * R * 0.42);
      ctx.lineTo(m + Math.cos(a) * R * rng.range(0.75, 0.95), m + Math.sin(a) * R * rng.range(0.75, 0.95));
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Warm lower crescent (light bouncing inside the eye).
    const lg = ctx.createRadialGradient(m, m + R * 0.55, 0, m, m + R * 0.55, R * 0.6);
    lg.addColorStop(0, 'rgba(255,170,110,0.55)');
    lg.addColorStop(1, 'rgba(255,170,110,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(m, m, R * 0.95, 0, Math.PI * 2);
    ctx.fill();

    // Pupil.
    const pg = ctx.createRadialGradient(m, m, 0, m, m, R * 0.46);
    pg.addColorStop(0, '#050102');
    pg.addColorStop(0.85, '#0a0204');
    pg.addColorStop(1, 'rgba(10,2,4,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(m, m, R * 0.46, 0, Math.PI * 2);
    ctx.fill();

    // Dark limbal ring.
    ctx.strokeStyle = 'rgba(15,2,6,0.85)';
    ctx.lineWidth = R * 0.07;
    ctx.beginPath();
    ctx.arc(m, m, R * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    return toTexture(c);
  });
}

/** Leaf with midrib and side veins (v runs base->tip). */
export function leafTexture(): THREE.Texture {
  return cached('leaf', () => {
    const W = 256;
    const H = 512;
    const [c, ctx] = canvas(W, H);
    const g = ctx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, '#2f7a22');
    g.addColorStop(0.5, '#4ea52f');
    g.addColorStop(1, '#78c240');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const edge = ctx.createLinearGradient(0, 0, W, 0);
    edge.addColorStop(0, 'rgba(30,80,20,0.35)');
    edge.addColorStop(0.3, 'rgba(30,80,20,0)');
    edge.addColorStop(0.7, 'rgba(30,80,20,0)');
    edge.addColorStop(1, 'rgba(30,80,20,0.35)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(215,245,160,0.75)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(W / 2, H);
    ctx.lineTo(W / 2, 10);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(205,240,150,0.45)';
    for (let i = 1; i < 9; i++) {
      const y = H - (i / 9) * H * 0.95;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(W / 2, y);
        ctx.quadraticCurveTo(W / 2 + s * W * 0.22, y - 30, W / 2 + s * W * 0.46, y - 70);
        ctx.stroke();
      }
    }
    return toTexture(c);
  });
}

/* ------------------------------------------------------------------ */
/* Cobblestones                                                        */
/* ------------------------------------------------------------------ */

export interface CobbleTextures {
  map: THREE.Texture;
  bump: THREE.Texture;
}

/** Tileable rounded cobblestones in warm stone tones (both axes wrap). */
export function cobbleTextures(): CobbleTextures {
  const key = 'cobble';
  if (cache.has(key)) {
    return { map: cache.get(key)!, bump: cache.get(key + '-bump')! };
  }
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  const [b, bctx] = canvas(S, S);
  const rng = new Rng(4242);

  // Mortar: warm sand with noise.
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = fbm2((x / S) * 16, (y / S) * 16, 3);
      const i = (y * S + x) * 4;
      img.data[i] = 158 + n * 36;
      img.data[i + 1] = 134 + n * 32;
      img.data[i + 2] = 92 + n * 24;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.fillStyle = '#000';
  bctx.fillRect(0, 0, S, S);

  const palette = ['#c4b8a3', '#b9ab94', '#cdc1ab', '#b2a38a', '#c1b29a', '#a99a82', '#c8b496', '#bca78c'];
  const rows = 14;
  const rowH = S / rows;
  for (let row = 0; row < rows; row++) {
    let x = rng.range(0, 60);
    const y0 = row * rowH;
    while (x < S + 40) {
      const w = rng.range(58, 92);
      const h = rowH * rng.range(0.78, 0.9);
      const cx = x + w / 2;
      const cy = y0 + rowH / 2 + rng.range(-3, 3);
      const rot = rng.range(-0.08, 0.08);
      const col = rng.pick(palette);
      const rad = Math.min(w, h) * rng.range(0.32, 0.45);
      // Draw with wrap-around copies so the texture tiles seamlessly.
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          drawStone(ctx, bctx, cx + ox, cy + oy, w * 0.92, h, rad, rot, col, rng.next());
        }
      }
      x += w + rng.range(4, 9);
    }
  }

  // Tiny grass & moss specks in the joints.
  const bumpData = bctx.getImageData(0, 0, S, S).data;
  for (let i = 0; i < 1400; i++) {
    const x = rng.range(0, S);
    const y = rng.range(0, S);
    const p = bumpData[((y | 0) * S + (x | 0)) * 4];
    if (p > 40) continue;
    ctx.fillStyle = `rgba(${rng.int(70, 110)}, ${rng.int(130, 170)}, ${rng.int(50, 70)}, ${rng.range(0.4, 0.8)})`;
    ctx.beginPath();
    ctx.arc(x, y, rng.range(1, 3), 0, Math.PI * 2);
    ctx.fill();
  }

  const map = toTexture(c, true, true);
  const bump = toTexture(b, false, true);
  cache.set(key, map);
  cache.set(key + '-bump', bump);
  return { map, bump };
}

function drawStone(
  ctx: CanvasRenderingContext2D,
  bctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
  rot: number,
  color: string,
  seed: number,
): void {
  const path = (c: CanvasRenderingContext2D, inset = 0) => {
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    c.beginPath();
    c.roundRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2, Math.max(1, r - inset));
    c.restore();
  };
  // Contact shadow.
  ctx.save();
  ctx.translate(2, 3);
  path(ctx, -1);
  ctx.fillStyle = 'rgba(90,70,45,0.35)';
  ctx.fill();
  ctx.restore();
  // Body.
  path(ctx);
  ctx.fillStyle = color;
  ctx.fill();
  // Lit top-left, shaded bottom-right.
  path(ctx);
  const g = ctx.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
  g.addColorStop(0, 'rgba(255,250,240,0.38)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(70,50,30,0.28)');
  ctx.fillStyle = g;
  ctx.fill();
  // Mottling.
  const spots = 6 + Math.floor(seed * 8);
  for (let i = 0; i < spots; i++) {
    const a = seed * 50 + i * 2.1;
    const sx = cx + Math.cos(a) * w * 0.3 * ((i % 3) / 3);
    const sy = cy + Math.sin(a * 1.3) * h * 0.25 * ((i % 4) / 4);
    ctx.fillStyle = `rgba(120,100,80,${0.05 + (i % 3) * 0.03})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 2 + (i % 4) * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bump: rounded dome.
  path(bctx);
  const bg = bctx.createRadialGradient(cx - w * 0.1, cy - h * 0.1, 0, cx, cy, Math.max(w, h) * 0.62);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.6, '#c8c8c8');
  bg.addColorStop(1, '#505050');
  bctx.fillStyle = bg;
  bctx.fill();
}

/* ------------------------------------------------------------------ */
/* Terrain detail                                                      */
/* ------------------------------------------------------------------ */

/** Subtle tileable grass detail (multiplied over vertex colours). */
export function grassDetailTexture(): THREE.Texture {
  return cached('grassdetail', () => {
    const S = 512;
    const [c, ctx] = canvas(S, S);
    const img = ctx.createImageData(S, S);
    const rng = new Rng(3);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        // Tileable noise via periodic sampling.
        const u = x / S;
        const v = y / S;
        const n =
          noise2(Math.cos(u * Math.PI * 2) * 3 + 10, Math.sin(v * Math.PI * 2) * 3 + Math.sin(u * Math.PI * 2) * 3) * 0.5 +
          noise2(u * 64, v * 64) * 0.5;
        const val = 212 + n * 43;
        const i = (y * S + x) * 4;
        img.data[i] = val * 0.98;
        img.data[i + 1] = val;
        img.data[i + 2] = val * 0.94;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Blade strokes.
    for (let i = 0; i < 2600; i++) {
      const x = rng.range(0, S);
      const y = rng.range(0, S);
      const l = rng.range(4, 10);
      const light = rng.chance(0.5);
      ctx.strokeStyle = light ? `rgba(255,255,230,${rng.range(0.1, 0.25)})` : `rgba(40,70,20,${rng.range(0.08, 0.2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng.range(-2, 2), y - l);
      ctx.stroke();
    }
    return toTexture(c, true, true);
  });
}

/* ------------------------------------------------------------------ */
/* Royal platform                                                      */
/* ------------------------------------------------------------------ */

export interface EmblemTextures {
  map: THREE.Texture;
  metalRough: THREE.Texture;
}

/** Cream marble inlay with gold sunburst, rings and an (original) crown motif. */
export function royalEmblemTextures(): EmblemTextures {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  // metalnessMap reads B, roughnessMap reads G.
  const [m, mctx] = canvas(S, S);
  const cx = S / 2;

  // Marble.
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const vein = Math.abs(Math.sin((x * 0.006 + fbm2(x * 0.004, y * 0.004, 4) * 6) * Math.PI));
      const v = Math.pow(vein, 18) * 0.25;
      const n = fbm2(x * 0.01, y * 0.01, 3) * 0.06;
      const i = (y * S + x) * 4;
      img.data[i] = 232 - v * 60 - n * 60;
      img.data[i + 1] = 222 - v * 66 - n * 60;
      img.data[i + 2] = 200 - v * 70 - n * 60;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  mctx.fillStyle = 'rgb(0, 90, 0)'; // non-metal, fairly smooth marble
  mctx.fillRect(0, 0, S, S);

  const gold = (c2: CanvasRenderingContext2D, isMask: boolean) => {
    if (isMask) {
      c2.fillStyle = 'rgb(0, 70, 255)';
      c2.strokeStyle = 'rgb(0, 70, 255)';
    } else {
      const g = c2.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, '#f6d77a');
      g.addColorStop(0.5, '#d9a53a');
      g.addColorStop(1, '#f2c75c');
      c2.fillStyle = g;
      c2.strokeStyle = g;
    }
  };

  for (const [c2, mask] of [
    [ctx, false],
    [mctx, true],
  ] as const) {
    gold(c2, mask);
    // Rings.
    for (const [r, w] of [
      [S * 0.485, 14],
      [S * 0.445, 5],
      [S * 0.25, 8],
      [S * 0.225, 3],
    ] as const) {
      c2.lineWidth = w;
      c2.beginPath();
      c2.arc(cx, cx, r, 0, Math.PI * 2);
      c2.stroke();
    }
    // Sunburst rays.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const long = i % 2 === 0;
      const r0 = S * 0.27;
      const r1 = long ? S * 0.43 : S * 0.38;
      const hw = long ? 0.045 : 0.03;
      c2.beginPath();
      c2.moveTo(cx + Math.cos(a - hw) * r0, cx + Math.sin(a - hw) * r0);
      c2.lineTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1);
      c2.lineTo(cx + Math.cos(a + hw) * r0, cx + Math.sin(a + hw) * r0);
      c2.closePath();
      c2.fill();
    }
    // Small diamonds on the outer band.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
      const r = S * 0.465;
      const x = cx + Math.cos(a) * r;
      const y = cx + Math.sin(a) * r;
      c2.save();
      c2.translate(x, y);
      c2.rotate(a);
      c2.beginPath();
      c2.moveTo(-10, 0);
      c2.lineTo(0, -6);
      c2.lineTo(10, 0);
      c2.lineTo(0, 6);
      c2.closePath();
      c2.fill();
      c2.restore();
    }
  }

  // Ruby-red centre medallion (non-metal glaze).
  const rg = ctx.createRadialGradient(cx, cx, 0, cx, cx, S * 0.215);
  rg.addColorStop(0, '#e0344a');
  rg.addColorStop(0.8, '#a60f25');
  rg.addColorStop(1, '#7a0a1c');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(cx, cx, S * 0.215, 0, Math.PI * 2);
  ctx.fill();
  mctx.fillStyle = 'rgb(0, 40, 0)';
  mctx.beginPath();
  mctx.arc(cx, cx, S * 0.215, 0, Math.PI * 2);
  mctx.fill();

  const map = toTexture(c);
  const metalRough = toTexture(m, false);
  return { map, metalRough };
}

/** Royal pennant: cherry-red cloth, gold trim and a simple original crown glyph. */
export function bannerTexture(): THREE.Texture {
  return cached('banner', () => {
    const W = 256;
    const H = 640;
    const [c, ctx] = canvas(W, H);
    ctx.clearRect(0, 0, W, H);
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, H * 0.8);
      ctx.lineTo(W / 2, H);
      ctx.lineTo(0, H * 0.8);
      ctx.closePath();
    };
    shape();
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#9e0d22');
    g.addColorStop(0.5, '#cf1b33');
    g.addColorStop(1, '#9e0d22');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    shape();
    ctx.clip();
    ctx.lineWidth = 26;
    ctx.strokeStyle = '#e9b949';
    shape();
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fff1c4';
    ctx.beginPath();
    ctx.moveTo(26, 30);
    ctx.lineTo(W - 26, 30);
    ctx.lineTo(W - 26, H * 0.78);
    ctx.lineTo(W / 2, H * 0.95);
    ctx.lineTo(26, H * 0.78);
    ctx.closePath();
    ctx.globalAlpha = 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();
    // Crown glyph.
    ctx.save();
    ctx.translate(W / 2, H * 0.42);
    ctx.fillStyle = '#f3c650';
    ctx.beginPath();
    ctx.moveTo(-62, 40);
    ctx.lineTo(-70, -30);
    ctx.lineTo(-34, 4);
    ctx.lineTo(0, -48);
    ctx.lineTo(34, 4);
    ctx.lineTo(70, -30);
    ctx.lineTo(62, 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-62, 46, 124, 16);
    for (const x of [-70, 0, 70]) {
      ctx.beginPath();
      ctx.arc(x, x === 0 ? -54 : -36, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.35;
    ctx.fillRect(-58, 16, 116, 6);
    ctx.restore();
    return toTexture(c);
  });
}

/** Painted butterfly wing pair (left half; mirrored by geometry UVs). */
export function butterflyTexture(hue: 'pink' | 'blue' | 'orange' | 'yellow'): THREE.Texture {
  return cached('bfly-' + hue, () => {
    const S = 256;
    const [c, ctx] = canvas(S, S);
    const cols = {
      pink: ['#ffb3d1', '#ff6fa8', '#b82e6a'],
      blue: ['#bfe8ff', '#5cb8ff', '#235fa8'],
      orange: ['#ffe0a3', '#ff9f3d', '#b5521a'],
      yellow: ['#fff6b8', '#ffd84d', '#b38a12'],
    }[hue];
    const wing = (x: number, y: number, rx: number, ry: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      const g = ctx.createRadialGradient(-rx * 0.6, 0, 2, 0, 0, Math.max(rx, ry));
      g.addColorStop(0, cols[0]);
      g.addColorStop(0.6, cols[1]);
      g.addColorStop(1, cols[2]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = cols[2];
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(rx * 0.55 - i * 10, -ry * 0.45 + i * 14, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    // Wing root sits at the left edge (x=0); wings extend to the right.
    wing(S * 0.5, S * 0.34, S * 0.44, S * 0.3, -0.35);
    wing(S * 0.42, S * 0.72, S * 0.32, S * 0.22, 0.45);
    return toTexture(c);
  });
}

/** Royal carpet: deep cherry velvet with gold borders and a repeating diamond motif (tiles along V). */
export function carpetTexture(): THREE.Texture {
  return cached('carpet', () => {
    const W = 256;
    const H = 1024;
    const [c, ctx] = canvas(W, H);
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#7e0a1d');
    g.addColorStop(0.5, '#b3142d');
    g.addColorStop(1, '#7e0a1d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Gold borders.
    ctx.fillStyle = '#e6b44a';
    ctx.fillRect(10, 0, 14, H);
    ctx.fillRect(W - 24, 0, 14, H);
    ctx.fillStyle = '#fbe3a0';
    ctx.fillRect(30, 0, 4, H);
    ctx.fillRect(W - 34, 0, 4, H);
    // Diamond motif.
    ctx.fillStyle = 'rgba(240, 190, 80, 0.85)';
    for (let y = 64; y < H; y += 128) {
      ctx.beginPath();
      ctx.moveTo(W / 2, y - 34);
      ctx.lineTo(W / 2 + 26, y);
      ctx.lineTo(W / 2, y + 34);
      ctx.lineTo(W / 2 - 26, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c21a35';
      ctx.beginPath();
      ctx.arc(W / 2, y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(240, 190, 80, 0.85)';
    }
    const t = toTexture(c);
    t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}
