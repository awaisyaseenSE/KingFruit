import * as THREE from 'three';
import { fbm2, noise2 } from '../utils/noise';
import { smoothstep } from '../utils/math';
import { grassDetailTexture } from '../materials/Textures';
import { WORLD, pathDistance, pondSDF, terrainHeight } from './WorldLayout';
import type { WorldPlan } from './Placement';

/**
 * Meadow terrain: a displaced grid with painted vertex colours (grass hue variation,
 * worn path edges, wet pond banks, darker forest rim) and baked ambient occlusion
 * under trees, bushes and rocks. A tiled detail texture adds micro grain.
 */

const C = (hex: string) => new THREE.Color(hex);
const PALETTE = {
  grassLight: C('#68b03c'),
  grassMid: C('#4a9531'),
  grassDark: C('#327a28'),
  grassSun: C('#93c94e'),
  worn: C('#86a852'),
  sand: C('#c4ad7c'),
  wetBank: C('#5b8f3c'),
  pondShallow: C('#5aa59a'),
  pondDeep: C('#2f7c86'),
  forest: C('#3f8a3a'),
};

export function createTerrain(plan: WorldPlan, segments: number): THREE.Mesh {
  const size = WORLD.terrainHalfSize * 2;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const ao = new Float32Array(count).fill(1);

  const c = new THREE.Color();
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    uv.setXY(i, x / 4.5, z / 4.5);

    const r = Math.hypot(x, z);
    const large = fbm2(x * 0.045 + 50, z * 0.045 - 20, 3);
    const small = noise2(x * 0.35, z * 0.35);

    // Base meadow colour.
    c.copy(PALETTE.grassMid).lerp(PALETTE.grassLight, smoothstep(0.35, 0.7, large));
    c.lerp(PALETTE.grassDark, smoothstep(0.55, 0.2, large) * 0.6);
    c.lerp(PALETTE.grassSun, smoothstep(0.62, 0.85, fbm2(x * 0.08 - 9, z * 0.08 + 3, 2)) * 0.5);
    c.multiplyScalar(0.94 + small * 0.12);

    // Worn grass along path edges and sandy bed beneath the paving.
    const pd = pathDistance(x, z);
    c.lerp(PALETTE.worn, (1 - smoothstep(0, 1.6, pd)) * 0.55);
    c.lerp(PALETTE.sand, 1 - smoothstep(0, 0.35, pd));

    // Pond banks: wet grass -> sand -> underwater.
    const sd = pondSDF(x, z);
    if (sd < 2.5) {
      c.lerp(PALETTE.wetBank, (1 - smoothstep(0.3, 2.5, sd)) * 0.6);
      c.lerp(PALETTE.sand, 1 - smoothstep(-0.2, 0.6, sd));
      tmp.copy(PALETTE.pondShallow).lerp(PALETTE.pondDeep, smoothstep(-0.8, -3, sd));
      c.lerp(tmp, 1 - smoothstep(-0.9, -0.25, sd));
    }

    // Deeper, cooler greens toward the forest rim.
    c.lerp(PALETTE.forest, smoothstep(46, 62, r) * 0.6);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  // Baked contact AO from props (stamped on the regular grid).
  const step = size / segments;
  const stamp = (x: number, z: number, radius: number, strength: number) => {
    const i0 = Math.max(0, Math.floor((x - radius + size / 2) / step));
    const i1 = Math.min(segments, Math.ceil((x + radius + size / 2) / step));
    const j0 = Math.max(0, Math.floor((z - radius + size / 2) / step));
    const j1 = Math.min(segments, Math.ceil((z + radius + size / 2) / step));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const idx = j * (segments + 1) + i;
        const vx = -size / 2 + i * step;
        const vz = -size / 2 + j * step;
        const d = Math.hypot(vx - x, vz - z) / radius;
        if (d >= 1) continue;
        const f = 1 - strength * Math.pow(1 - d, 1.6);
        ao[idx] = Math.min(ao[idx], f);
      }
    }
  };
  for (const t of plan.trees) {
    const big = t.kind === 'forest' || t.kind === 'pine' ? 1.25 : 1;
    stamp(t.x, t.z, 3.4 * t.scale * big, 0.42);
    stamp(t.x, t.z, 1.2 * t.scale, 0.35);
  }
  for (const b of plan.bushes) stamp(b.x, b.z, b.radius * 1.7, 0.4);
  for (const r of plan.rocks) stamp(r.x, r.z, Math.max(r.sx, r.sz) * 1.5, 0.4);
  // Platform base.
  stamp(0, 0, WORLD.tier1Radius + 1.2, 0.0);

  for (let i = 0; i < count; i++) {
    colors[i * 3] *= ao[i];
    colors[i * 3 + 1] *= ao[i] * 0.98 + 0.02;
    colors[i * 3 + 2] *= ao[i];
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const detail = grassDetailTexture();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detail,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.35,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Terrain';
  mesh.receiveShadow = true;
  return mesh;
}
