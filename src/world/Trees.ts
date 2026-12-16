import * as THREE from 'three';
import { Rng } from '../utils/random';
import { noise3 } from '../utils/noise';
import { lerp, smoothstep } from '../utils/math';
import { lumpySphere, mergeGeometries, prepForMerge, taperedTube } from '../utils/geometry';
import { applyOcclusionFade, applySoftBottomShade, applyWind, setCenterAttribute } from '../materials/ShaderPatches';
import { SUN_DIRECTION } from './Sky';
import { WORLD, terrainHeight } from './WorldLayout';
import type { TreeKind, WorldPlan } from './Placement';
import type { CircleCollider } from '../physics/Colliders';

/**
 * Stylised fruit trees: curved tapered trunks with root flare, clumped "cloud" canopies
 * painted with vertex-colour gradients, glossy hanging fruit, and tiered rounded pines.
 * All trunks merge into one mesh and all foliage into another to keep draw calls tiny.
 */

type FruitKind = 'cherry' | 'orange' | 'apple' | 'lemon' | 'peach';

interface CanopyPalette {
  dark: THREE.Color;
  mid: THREE.Color;
  light: THREE.Color;
  hi: THREE.Color;
}

const pal = (dark: string, mid: string, light: string, hi: string): CanopyPalette => ({
  dark: new THREE.Color(dark),
  mid: new THREE.Color(mid),
  light: new THREE.Color(light),
  hi: new THREE.Color(hi),
});

const PALETTES: Record<string, CanopyPalette> = {
  fruit: pal('#2a7333', '#4b9f3e', '#8ccf56', '#d2ef8a'),
  citrus: pal('#2c7a30', '#4fa53a', '#93d356', '#dcf28c'),
  blossom: pal('#c75b88', '#ef8fb5', '#ffc2d8', '#fff0f6'),
  forest: pal('#215a30', '#33793b', '#5ca34a', '#9fcf6a'),
  pine: pal('#1c5538', '#2c7448', '#55a45a', '#94cf74'),
};

const FRUIT_OF: Partial<Record<TreeKind, FruitKind>> = {
  cherry: 'cherry',
  orange: 'orange',
  apple: 'apple',
  lemon: 'lemon',
  peach: 'peach',
};

const BARK = {
  dark: new THREE.Color('#5a3720'),
  mid: new THREE.Color('#87583a'),
  light: new THREE.Color('#a87550'),
};

/* ------------------------------------------------------------------ */
/* Fruit geometry                                                      */
/* ------------------------------------------------------------------ */

function fruitGeometry(kind: FruitKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stemCol = new THREE.Color('#6a8f33');
  const brown = new THREE.Color('#6b4a2a');
  const solid = (g: THREE.BufferGeometry, color: THREE.Color) => prepForMerge(g, (_p, _n, out) => out.copy(color));

  switch (kind) {
    case 'cherry': {
      for (const s of [-1, 1]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(s * 0.05, -0.1, 0.01),
          new THREE.Vector3(s * 0.1, -0.22, 0),
        ]);
        parts.push(solid(taperedTube(curve, 6, 4, () => 0.012, false), stemCol));
        const ball = new THREE.SphereGeometry(0.1, 12, 8);
        ball.translate(s * 0.1, -0.31, 0);
        const dark = new THREE.Color('#8f0a1d');
        const red = new THREE.Color('#e0263a');
        parts.push(prepForMerge(ball, (_p, n, out) => out.copy(dark).lerp(red, smoothstep(-0.6, 0.6, n.y * 0.5 + n.x * s * 0.3 + 0.2))));
      }
      break;
    }
    case 'orange': {
      const ball = new THREE.SphereGeometry(0.17, 14, 10);
      ball.translate(0, -0.18, 0);
      const a = new THREE.Color('#f07a12');
      const b = new THREE.Color('#ffb547');
      parts.push(prepForMerge(ball, (p, n, out) => out.copy(a).lerp(b, smoothstep(-0.4, 1, n.y) * 0.7 + noise3(p.x * 40, p.y * 40, p.z * 40) * 0.12)));
      const nub = new THREE.CylinderGeometry(0.018, 0.024, 0.05, 6);
      nub.translate(0, -0.005, 0);
      parts.push(solid(nub, stemCol));
      break;
    }
    case 'apple': {
      // Bottom-to-top profile with a dimple at the stem and a softer one underneath.
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const a = t * Math.PI;
        const r = Math.max(0.001, Math.sin(a) * 0.17 * (1 + 0.1 * Math.sin(a * 2 - 0.6)));
        const y = -Math.cos(a) * 0.15 - 0.05 * Math.exp(-(((1 - t) / 0.13) ** 2)) + 0.03 * Math.exp(-((t / 0.12) ** 2));
        pts.push(new THREE.Vector2(r, y));
      }
      const lathe = new THREE.LatheGeometry(pts, 14);
      lathe.translate(0, -0.17, 0);
      const red = new THREE.Color('#d32a2f');
      const blush = new THREE.Color('#f1b046');
      parts.push(prepForMerge(lathe, (p, n, out) => out.copy(red).lerp(blush, Math.max(0, noise3(p.x * 9, p.y * 9, p.z * 9) - 0.45) * 1.2 + smoothstep(0.3, -0.9, n.y) * 0.25)));
      const stem = new THREE.CylinderGeometry(0.01, 0.014, 0.08, 5);
      stem.translate(0, -0.02, 0);
      parts.push(solid(stem, brown));
      break;
    }
    case 'lemon': {
      const ball = new THREE.SphereGeometry(0.13, 14, 10);
      const pos = ball.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const k = 1 + Math.pow(Math.abs(y) / 0.13, 6) * 0.35;
        pos.setY(i, y * 1.3 * k);
      }
      ball.computeVertexNormals();
      ball.translate(0, -0.2, 0);
      const a = new THREE.Color('#f2c418');
      const b = new THREE.Color('#fff07a');
      parts.push(prepForMerge(ball, (_p, n, out) => out.copy(a).lerp(b, smoothstep(-0.2, 1, n.y) * 0.6)));
      const nub = new THREE.CylinderGeometry(0.012, 0.02, 0.06, 6);
      parts.push(solid(nub, stemCol));
      break;
    }
    case 'peach': {
      const ball = new THREE.SphereGeometry(0.16, 14, 10);
      const pos = ball.getAttribute('position') as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const crease = Math.exp(-Math.pow(v.x / 0.03, 2)) * Math.max(0, v.z) * 0.25;
        v.z -= crease;
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      ball.computeVertexNormals();
      ball.translate(0, -0.17, 0);
      const a = new THREE.Color('#ffbe7d');
      const b = new THREE.Color('#ff6b5a');
      parts.push(prepForMerge(ball, (_p, n, out) => out.copy(a).lerp(b, smoothstep(-0.3, 0.9, n.z * 0.6 + n.y * 0.4) * 0.85)));
      parts.push(solid(new THREE.CylinderGeometry(0.01, 0.014, 0.05, 5), brown));
      break;
    }
  }
  return mergeGeometries(parts);
}

/** Approximate distance from a fruit's attach point to its lowest point (for ground placement). */
const FRUIT_DROP: Record<FruitKind, number> = { cherry: 0.41, orange: 0.35, apple: 0.32, lemon: 0.37, peach: 0.33 };

/* ------------------------------------------------------------------ */
/* Tree parts                                                          */
/* ------------------------------------------------------------------ */

interface Clump {
  center: THREE.Vector3;
  radius: number;
}

function barkColor(p: THREE.Vector3, out: THREE.Color): void {
  const stripes = noise3(p.x * 5, p.y * 0.9, p.z * 5);
  out.copy(BARK.mid).lerp(BARK.light, smoothstep(0.45, 0.8, stripes));
  out.lerp(BARK.dark, smoothstep(0.4, 0.15, stripes) * 0.6);
  out.lerp(BARK.dark, smoothstep(0.6, 0, p.y) * 0.5);
}

function canopyColor(
  palette: CanopyPalette,
  bottom: number,
  top: number,
  p: THREE.Vector3,
  n: THREE.Vector3,
  out: THREE.Color,
): void {
  const h = smoothstep(bottom, top, p.y);
  const sun = Math.max(0, n.dot(SUN_DIRECTION));
  out.copy(palette.dark).lerp(palette.mid, smoothstep(0, 0.45, h));
  out.lerp(palette.light, smoothstep(0.35, 1, h) * 0.75 + sun * 0.3);
  const spark = noise3(p.x * 2.3, p.y * 2.3, p.z * 2.3);
  out.lerp(palette.hi, smoothstep(0.55, 1, n.y) * smoothstep(0.45, 0.75, spark) * 0.55);
  out.multiplyScalar(0.93 + noise3(p.x * 7, p.y * 7, p.z * 7) * 0.14);
}

interface TreeParts {
  trunk: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  clumps: Clump[];
  height: number;
}

function buildBroadleaf(kind: TreeKind, rng: Rng, detail: number, isBorder: boolean): TreeParts {
  const trunk: THREE.BufferGeometry[] = [];
  const canopy: THREE.BufferGeometry[] = [];
  const clumps: Clump[] = [];

  const H = kind === 'forest' ? rng.range(4.2, 5.4) : rng.range(2.6, 3.3);
  const leanA = rng.range(0, Math.PI * 2);
  const lean = rng.range(0.15, 0.55);
  const lx = Math.cos(leanA) * lean;
  const lz = Math.sin(leanA) * lean;
  const crown = new THREE.Vector3(lx, H, lz);
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.2, 0),
    new THREE.Vector3(lx * 0.15 + rng.range(-0.1, 0.1), H * 0.33, lz * 0.15 + rng.range(-0.1, 0.1)),
    new THREE.Vector3(lx * 0.65 - rng.range(-0.15, 0.15), H * 0.68, lz * 0.65 + rng.range(-0.15, 0.15)),
    crown,
  ]);
  const r0 = kind === 'forest' ? 0.34 : 0.27;
  const r1 = r0 * 0.5;
  const windTrunk = (p: THREE.Vector3) => smoothstep(H * 0.5, H, p.y) * 0.25;
  trunk.push(
    prepForMerge(
      taperedTube(trunkCurve, isBorder ? 6 : 12, isBorder ? 7 : 10, (t) => lerp(r0, r1, Math.pow(t, 0.7)) + Math.pow(1 - t, 7) * r0 * 0.9),
      (p, _n, out) => barkColor(p, out),
      windTrunk,
    ),
  );

  // Roots.
  // Distant border trees skip roots and branches (hidden by distance and fog).
  const roots = isBorder ? 0 : rng.int(3, 5);
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const len = rng.range(0.55, 0.9) * (r0 / 0.27);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * r0 * 0.4, 0.35, Math.sin(a) * r0 * 0.4),
      new THREE.Vector3(Math.cos(a) * len * 0.6, 0.08, Math.sin(a) * len * 0.6),
      new THREE.Vector3(Math.cos(a) * len, -0.12, Math.sin(a) * len),
    ]);
    trunk.push(prepForMerge(taperedTube(curve, 5, 6, (t) => lerp(r0 * 0.42, 0.03, t), false), (p, _n, out) => barkColor(p, out)));
  }

  // Canopy envelope.
  const palette = kind === 'blossom' ? PALETTES.blossom : kind === 'forest' ? PALETTES.forest : kind === 'orange' || kind === 'lemon' ? PALETTES.citrus : PALETTES.fruit;
  const CR = (kind === 'forest' ? rng.range(2.2, 2.8) : rng.range(1.8, 2.2)) * (kind === 'blossom' ? 1.08 : 1);
  const center = crown.clone().add(new THREE.Vector3(0, CR * 0.55, 0));
  const mainR = CR * 0.82;
  clumps.push({ center: center.clone(), radius: mainR });

  const n = isBorder ? rng.int(4, 6) : rng.int(7, 10);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const tier = i % 3;
    const elev = tier === 0 ? rng.range(-0.35, -0.05) : tier === 1 ? rng.range(0.05, 0.4) : rng.range(0.45, 0.8);
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(elev), Math.sin(elev), Math.sin(a) * Math.cos(elev));
    const r = CR * rng.range(0.48, 0.62);
    const c = center.clone().addScaledVector(dir, CR * rng.range(0.62, 0.78));
    c.y *= 1;
    clumps.push({ center: c, radius: r });
  }

  let bottom = Infinity;
  let top = -Infinity;
  for (const c of clumps) {
    bottom = Math.min(bottom, c.center.y - c.radius);
    top = Math.max(top, c.center.y + c.radius);
  }

  // Branches reaching into the lower clumps.
  for (const c of isBorder ? [] : clumps.slice(1, 5)) {
    const start = trunkCurve.getPointAt(rng.range(0.6, 0.85));
    const end = c.center.clone().lerp(center, 0.35);
    const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.35, 0));
    trunk.push(
      prepForMerge(
        taperedTube(new THREE.CatmullRomCurve3([start, mid, end]), 6, 6, (t) => lerp(r1 * 0.75, 0.04, t), true),
        (p, _n, out) => barkColor(p, out),
        windTrunk,
      ),
    );
  }

  clumps.forEach((c, i) => {
    const g = lumpySphere(c.radius, detail, rng.range(0, 1000), 0.13, 1.4);
    g.scale(1, i === 0 ? 0.85 : 0.92, 1);
    g.translate(c.center.x, c.center.y, c.center.z);
    canopy.push(
      prepForMerge(
        g,
        (p, nn, out) => canopyColor(palette, bottom, top, p, nn, out),
        (p) => 0.45 + 0.55 * smoothstep(bottom, top, p.y),
      ),
    );
  });

  return { trunk, canopy, clumps, height: top };
}

function buildPine(rng: Rng, detail: number): TreeParts {
  const trunk: THREE.BufferGeometry[] = [];
  const canopy: THREE.BufferGeometry[] = [];
  const H = rng.range(6, 8);
  const trunkCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, H * 0.5, 0), new THREE.Vector3(0, H * 0.75, 0)]);
  trunk.push(prepForMerge(taperedTube(trunkCurve, 6, 8, (t) => lerp(0.32, 0.14, t) + Math.pow(1 - t, 6) * 0.2), (p, _n, out) => barkColor(p, out)));

  const tiers = 4;
  const baseY = H * 0.22;
  const radial = detail >= 3 ? 22 : 16;
  const palette = PALETTES.pine;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const R = lerp(2.3, 1.0, t) * rng.range(0.92, 1.08);
    const h = lerp(2.4, 1.6, t);
    const y0 = baseY + i * (H - baseY) * 0.24;
    // Rounded skirt profile: tip at top, soft rolled lip at the bottom.
    const pts: THREE.Vector2[] = [];
    pts.push(new THREE.Vector2(0.001, y0 - 0.25));
    pts.push(new THREE.Vector2(R * 0.6, y0 - 0.22));
    pts.push(new THREE.Vector2(R * 0.92, y0 - 0.08));
    pts.push(new THREE.Vector2(R, y0 + 0.1));
    pts.push(new THREE.Vector2(R * 0.9, y0 + 0.28));
    pts.push(new THREE.Vector2(R * 0.55, y0 + h * 0.55));
    pts.push(new THREE.Vector2(R * 0.18, y0 + h * 0.92));
    pts.push(new THREE.Vector2(0.001, y0 + h));
    const g = new THREE.LatheGeometry(pts, radial);
    // Scalloped lip wobble.
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const z = pos.getZ(k);
      const a = Math.atan2(z, x);
      const w = 1 + Math.sin(a * 7 + i) * 0.05;
      pos.setX(k, x * w);
      pos.setZ(k, z * w);
    }
    g.computeVertexNormals();
    const bottom = y0 - 0.25;
    const top = y0 + h;
    canopy.push(
      prepForMerge(
        g,
        (p, n, out) => {
          canopyColor(palette, bottom - 0.4, top, p, n, out);
          out.multiplyScalar(lerp(0.85, 1.08, t));
        },
        (p) => 0.3 + 0.5 * (p.y / (H + 2)),
      ),
    );
  }
  return { trunk, canopy, clumps: [], height: H + 2 };
}

/* ------------------------------------------------------------------ */
/* Public builder                                                      */
/* ------------------------------------------------------------------ */

export interface TreesResult {
  object: THREE.Group;
  colliders: CircleCollider[];
}

export interface TreeQuality {
  canopyDetail: number;
  borderTreeKeep: number;
  fruitShadows: boolean;
}

export function createTrees(plan: WorldPlan, quality: TreeQuality): TreesResult {
  const { canopyDetail } = quality;
  // Geometry is merged per spatial chunk so off-screen trees (and trees outside the
  // shadow frustum) are culled, while draw calls stay low.
  const CHUNK = 34;
  const trunkChunks = new Map<string, THREE.BufferGeometry[]>();
  const canopyChunks = new Map<string, THREE.BufferGeometry[]>();
  const chunkOf = (map: Map<string, THREE.BufferGeometry[]>, x: number, z: number) => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    if (!map.has(key)) map.set(key, []);
    return map.get(key)!;
  };
  const fruitMatrices: Record<FruitKind, THREE.Matrix4[]> = { cherry: [], orange: [], apple: [], lemon: [], peach: [] };
  /** Owning tree's base position per fruit, so fruit fades together with its tree. */
  const fruitCenters: Record<FruitKind, number[]> = { cherry: [], orange: [], apple: [], lemon: [], peach: [] };
  const colliders: CircleCollider[] = [];

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();

  for (const tree of plan.trees) {
    const rng = new Rng(tree.seed);
    const r = Math.hypot(tree.x, tree.z);
    const isBorder = r > WORLD.playRadius;
    // Thin out the far forest ring on weaker devices (deterministic per tree).
    if (r > 58 && (tree.seed % 1000) / 1000 >= quality.borderTreeKeep) continue;
    const detail = isBorder ? Math.max(1, canopyDetail - 1) : canopyDetail;
    const parts = tree.kind === 'pine' ? buildPine(rng, detail) : buildBroadleaf(tree.kind, rng, detail, isBorder);

    const y = terrainHeight(tree.x, tree.z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), tree.rotation);
    s.setScalar(tree.scale);
    p.set(tree.x, y, tree.z);
    m.compose(p, q, s);

    const trunkList = chunkOf(trunkChunks, tree.x, tree.z);
    const canopyList = chunkOf(canopyChunks, tree.x, tree.z);
    for (const g of parts.trunk) trunkList.push(setCenterAttribute(g.applyMatrix4(m), tree.x, y, tree.z));
    for (const g of parts.canopy) canopyList.push(setCenterAttribute(g.applyMatrix4(m), tree.x, y, tree.z));

    if (r < WORLD.playRadius + 3) {
      colliders.push({ x: tree.x, z: tree.z, r: (tree.kind === 'forest' || tree.kind === 'pine' ? 0.45 : 0.38) * tree.scale });
    }

    // Hanging fruit on the clump surfaces + a few fallen ones.
    const fruit = FRUIT_OF[tree.kind];
    if (fruit && parts.clumps.length) {
      const count = isBorder ? rng.int(4, 8) : rng.int(14, 22);
      for (let i = 0; i < count; i++) {
        const clump = parts.clumps[1 + (i % (parts.clumps.length - 1))] ?? parts.clumps[0];
        const a = rng.range(0, Math.PI * 2);
        const elev = rng.range(-0.75, 0.35);
        const dir = new THREE.Vector3(Math.cos(a) * Math.cos(elev), Math.sin(elev), Math.sin(a) * Math.cos(elev));
        const local = clump.center.clone().addScaledVector(dir, clump.radius * 0.93);
        local.applyMatrix4(m);
        e.set(rng.range(-0.15, 0.15), rng.range(0, Math.PI * 2), rng.range(-0.15, 0.15));
        q.setFromEuler(e);
        s.setScalar(tree.scale * rng.range(1.25, 1.55));
        fruitMatrices[fruit].push(new THREE.Matrix4().compose(local, q, s));
        fruitCenters[fruit].push(tree.x, y, tree.z);
      }
      if (!isBorder) {
        const fallen = rng.int(1, 4);
        for (let i = 0; i < fallen; i++) {
          const a = rng.range(0, Math.PI * 2);
          const d = rng.range(0.9, 2.4) * tree.scale;
          const fx = tree.x + Math.cos(a) * d;
          const fz = tree.z + Math.sin(a) * d;
          const sc = rng.range(1.2, 1.45);
          e.set(rng.range(-0.4, 0.4), rng.range(0, Math.PI * 2), rng.range(-0.4, 0.4));
          q.setFromEuler(e);
          s.setScalar(sc);
          p.set(fx, terrainHeight(fx, fz) + FRUIT_DROP[fruit] * sc - 0.03, fz);
          fruitMatrices[fruit].push(new THREE.Matrix4().compose(p, q, s));
          fruitCenters[fruit].push(tree.x, y, tree.z);
        }
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'Trees';

  const trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, envMapIntensity: 0.4 });
  applyWind(trunkMat, { amplitude: 0.05, mode: 'attribute', frequency: 1.1 });
  applyOcclusionFade(trunkMat, { center: 'attribute', near: [2.4, 3.4] });
  for (const [key, list] of trunkChunks) {
    const trunks = new THREE.Mesh(mergeGeometries(list), trunkMat);
    trunks.name = `TreeTrunks-${key}`;
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    group.add(trunks);
  }

  const canopyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, envMapIntensity: 0.55 });
  applyWind(canopyMat, { amplitude: 0.06, mode: 'attribute', frequency: 1.1 });
  applySoftBottomShade(canopyMat, 0.3);
  applyOcclusionFade(canopyMat, { center: 'attribute', near: [2.4, 3.4] });
  for (const [key, list] of canopyChunks) {
    const canopies = new THREE.Mesh(mergeGeometries(list), canopyMat);
    canopies.name = `TreeCanopies-${key}`;
    canopies.castShadow = true;
    canopies.receiveShadow = true;
    group.add(canopies);
  }

  const fruitMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.36,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.9,
  });
  applyOcclusionFade(fruitMat, { center: 'attribute', near: [2.4, 3.4] });
  (Object.keys(fruitMatrices) as FruitKind[]).forEach((kind) => {
    const list = fruitMatrices[kind];
    if (!list.length) return;
    const geo = fruitGeometry(kind);
    geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(fruitCenters[kind]), 3));
    const inst = new THREE.InstancedMesh(geo, fruitMat, list.length);
    inst.name = `Fruit-${kind}`;
    list.forEach((mat, i) => inst.setMatrixAt(i, mat));
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = quality.fruitShadows;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  return { object: group, colliders };
}
