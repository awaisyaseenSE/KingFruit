import * as THREE from 'three';
import { Rng } from '../utils/random';
import { fbm2, noise3 } from '../utils/noise';
import { smoothstep } from '../utils/math';
import { lumpySphere, mergeGeometries, prepForMerge } from '../utils/geometry';
import { applyOcclusionFade, applySoftBottomShade, applyWind, setCenterAttribute } from '../materials/ShaderPatches';
import { SUN_DIRECTION } from './Sky';
import { WORLD, pathDistance, pondSDF, terrainHeight } from './WorldLayout';
import { isBlockedByProps } from './Placement';
import type { FlowerKind, WorldPlan } from './Placement';
import type { CircleCollider } from '../physics/Colliders';

/* ================================================================== */
/* Grass                                                              */
/* ================================================================== */

function bladeGeometry(): THREE.BufferGeometry {
  // A gently curved, tapered blade: 7 vertices, unit height.
  const w = 0.085;
  const verts = [
    -w, 0, 0, w, 0, 0,
    -w * 0.8, 0.35, 0.03, w * 0.8, 0.35, 0.03,
    -w * 0.5, 0.7, 0.1, w * 0.5, 0.7, 0.1,
    0, 1, 0.22,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]);
  // Up-facing normals make blades shade like the ground they grow from.
  const normals = new Float32Array(7 * 3);
  for (let i = 0; i < 7; i++) normals[i * 3 + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const colors = new Float32Array(7 * 3);
  const base = new THREE.Color('#2a6c22');
  const tip = new THREE.Color('#9ccf58');
  const c = new THREE.Color();
  for (let i = 0; i < 7; i++) {
    c.copy(base).lerp(tip, Math.pow(verts[i * 3 + 1], 0.9));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export function createGrass(plan: WorldPlan, maxBlades: number): THREE.InstancedMesh {
  const rng = new Rng(9001);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  applyWind(mat, { amplitude: 0.16, heightScale: 1, frequency: 2.1, interactive: true });

  const mesh = new THREE.InstancedMesh(bladeGeometry(), mat, maxBlades);
  mesh.name = 'Grass';
  mesh.receiveShadow = true;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const color = new THREE.Color();
  const tints = ['#7fbf52', '#6aae45', '#8fc858', '#5ea03e', '#a0cf60'].map((h) => new THREE.Color(h));

  let n = 0;
  let guard = 0;
  while (n < maxBlades && guard++ < maxBlades * 4) {
    // Tuft centres, biased toward path edges, the pond and tree bases.
    const cx = rng.range(-56, 56);
    const cz = rng.range(-56, 56);
    const r = Math.hypot(cx, cz);
    if (r > 58) continue;
    const pd = pathDistance(cx, cz);
    const sd = pondSDF(cx, cz);
    const edgeBias = pd < 1.4 ? 1 : sd > 0 && sd < 2 ? 0.9 : 0.55;
    if (!rng.chance(edgeBias)) continue;
    const tuft = rng.int(12, 24);
    const tuftR = rng.range(0.2, 0.5);
    const tuftH = rng.range(0.2, 0.36) * (pd < 1.2 ? 1.15 : 1) * (0.8 + fbm2(cx * 0.1, cz * 0.1, 2) * 0.5);
    const tint = rng.pick(tints);
    for (let k = 0; k < tuft && n < maxBlades; k++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * tuftR;
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      if (pathDistance(x, z) < 0.12) continue;
      if (pondSDF(x, z) < 0.15) continue;
      if (Math.hypot(x, z) < WORLD.plazaRadius + 0.2) continue;
      if (isBlockedByProps(plan, x, z, 0)) continue;
      const h = tuftH * rng.range(0.7, 1.25);
      e.set(rng.range(-0.25, 0.25) + Math.cos(a) * 0.18, rng.range(0, Math.PI * 2), rng.range(-0.25, 0.25) + Math.sin(a) * 0.18);
      q.setFromEuler(e);
      s.set(h * rng.range(0.8, 1.3), h, h);
      p.set(x, terrainHeight(x, z) - 0.02, z);
      m.compose(p, q, s);
      mesh.setMatrixAt(n, m);
      color.copy(tint).multiplyScalar(rng.range(0.92, 1.1));
      mesh.setColorAt(n, color);
      n++;
    }
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/* ================================================================== */
/* Flowers                                                            */
/* ================================================================== */

interface FlowerStyle {
  petal: string;
  petalTip?: string;
  center: string;
  petals: number;
  petalLen: number;
  petalWidth: number;
  tulip?: boolean;
}

const FLOWER_STYLES: Record<FlowerKind, FlowerStyle> = {
  pink: { petal: '#ff5d9e', petalTip: '#ffb3d2', center: '#ffc928', petals: 5, petalLen: 0.085, petalWidth: 0.065 },
  white: { petal: '#ffffff', petalTip: '#f6f2ff', center: '#ffb81f', petals: 12, petalLen: 0.08, petalWidth: 0.028 },
  yellow: { petal: '#ffc21a', petalTip: '#ffe874', center: '#ff7f11', petals: 5, petalLen: 0.075, petalWidth: 0.065 },
  purple: { petal: '#8f5cff', petalTip: '#c9adff', center: '#ffd84a', petals: 6, petalLen: 0.08, petalWidth: 0.05 },
  coral: { petal: '#ff6a4d', petalTip: '#ffb08f', center: '#ffe066', petals: 6, petalLen: 0.08, petalWidth: 0.055 },
  tulipRed: { petal: '#f2213f', petalTip: '#ff7d94', center: '#ffd23b', petals: 6, petalLen: 0.12, petalWidth: 0.075, tulip: true },
  tulipYellow: { petal: '#ffb81a', petalTip: '#ffe27a', center: '#ff9a1a', petals: 6, petalLen: 0.12, petalWidth: 0.075, tulip: true },
};

/** Flower head only (no stem) — reused for bush blossoms. */
function flowerHead(style: FlowerStyle): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const petalCol = new THREE.Color(style.petal);
  const tipCol = new THREE.Color(style.petalTip ?? style.petal);
  for (let i = 0; i < style.petals; i++) {
    const g = new THREE.CircleGeometry(1, 7);
    g.scale(style.petalLen * 0.5, style.petalWidth * 0.5, 1);
    g.translate(style.petalLen * 0.5, 0, 0);
    // Lay flat, then cup upward.
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const t = x / style.petalLen;
      pos.setY(k, pos.getY(k) + (style.tulip ? t * t * style.petalLen * 1.4 : t * t * style.petalLen * 0.45));
    }
    if (style.tulip) g.rotateZ(Math.PI * 0.38);
    g.rotateY((i / style.petals) * Math.PI * 2 + (style.tulip ? 0 : 0.2));
    g.computeVertexNormals();
    parts.push(
      prepForMerge(g, (p, _n, out) => {
        const t = Math.hypot(p.x, p.z) / style.petalLen;
        out.copy(petalCol).lerp(tipCol, smoothstep(0.2, 1.1, style.tulip ? p.y / (style.petalLen * 0.9) : t));
      }),
    );
  }
  const center = new THREE.IcosahedronGeometry(style.tulip ? 0.02 : 0.026, 0);
  center.scale(1, 0.6, 1);
  center.translate(0, 0.008, 0);
  const cc = new THREE.Color(style.center);
  parts.push(prepForMerge(center, (_p, n, out) => out.copy(cc).multiplyScalar(0.8 + Math.max(0, n.y) * 0.3)));
  return parts;
}

function flowerGeometry(style: FlowerStyle): THREE.BufferGeometry {
  const stemH = style.tulip ? 0.24 : 0.15;
  const stemCol = new THREE.Color('#4f9a35');
  const leafCol = new THREE.Color('#5fae3c');
  const parts: THREE.BufferGeometry[] = [];
  const stem = new THREE.CylinderGeometry(0.008, 0.012, stemH, 4, 1);
  stem.translate(0, stemH / 2, 0);
  parts.push(prepForMerge(stem, (_p, _n, out) => out.copy(stemCol)));
  for (const sgn of [-1, 1]) {
    const leaf = new THREE.CircleGeometry(1, 6);
    leaf.scale(0.07, 0.022, 1);
    leaf.translate(0.06, 0, 0);
    leaf.rotateX(-Math.PI / 2);
    leaf.rotateZ(0.5);
    leaf.rotateY(sgn > 0 ? 0 : Math.PI);
    leaf.translate(0, stemH * (sgn > 0 ? 0.25 : 0.4), 0);
    parts.push(prepForMerge(leaf, (_p, _n, out) => out.copy(leafCol)));
  }
  for (const g of flowerHead(style)) {
    g.rotateX(style.tulip ? 0 : -0.25);
    g.translate(0, stemH, 0);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

export function createFlowers(plan: WorldPlan, budget: number): THREE.Group {
  const rng = new Rng(777);
  const group = new THREE.Group();
  group.name = 'Flowers';
  const transforms = new Map<FlowerKind, THREE.Matrix4[]>();
  const push = (kind: FlowerKind, x: number, z: number, scale: number) => {
    const e = new THREE.Euler(rng.range(-0.18, 0.18), rng.range(0, Math.PI * 2), rng.range(-0.18, 0.18));
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, terrainHeight(x, z) - 0.01, z),
      new THREE.Quaternion().setFromEuler(e),
      new THREE.Vector3().setScalar(scale),
    );
    if (!transforms.has(kind)) transforms.set(kind, []);
    transforms.get(kind)!.push(m);
  };

  const valid = (x: number, z: number) =>
    pathDistance(x, z) > 0.25 &&
    pondSDF(x, z) > 0.5 &&
    Math.hypot(x, z) > WORLD.plazaRadius + 0.15 &&
    !isBlockedByProps(plan, x, z, 0.1);

  let total = 0;
  const patchBudget = budget * 0.82;
  const totalArea = plan.flowerPatches.reduce((a, p) => a + p.radius * p.radius * p.density, 0);
  for (const patch of plan.flowerPatches) {
    const count = Math.round((patch.radius * patch.radius * patch.density * patchBudget) / totalArea);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * patch.radius;
      const x = patch.x + Math.cos(a) * d;
      const z = patch.z + Math.sin(a) * d;
      if (!valid(x, z)) continue;
      push(rng.pick(patch.kinds), x, z, rng.range(1.25, 1.85));
      total++;
    }
  }
  // Wildflower sprinkle across the meadow.
  let guard = 0;
  while (total < budget && guard++ < budget * 6) {
    const x = rng.range(-50, 50);
    const z = rng.range(-50, 50);
    if (Math.hypot(x, z) > 50 || !valid(x, z)) continue;
    if (fbm2(x * 0.12, z * 0.12, 2) < 0.5) continue;
    push(rng.chance(0.6) ? 'white' : rng.pick(['yellow', 'pink', 'purple'] as FlowerKind[]), x, z, rng.range(1.0, 1.5));
    total++;
  }

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  applyWind(mat, { amplitude: 0.05, heightScale: 2.6, frequency: 2.3, interactive: true });
  for (const [kind, list] of transforms) {
    const inst = new THREE.InstancedMesh(flowerGeometry(FLOWER_STYLES[kind]), mat, list.length);
    inst.name = `Flowers-${kind}`;
    const c = new THREE.Color();
    list.forEach((m, i) => {
      inst.setMatrixAt(i, m);
      c.setScalar(rng.range(0.9, 1.08));
      inst.setColorAt(i, c);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }
  return group;
}

/* ================================================================== */
/* Bushes                                                             */
/* ================================================================== */

export interface BushesResult {
  object: THREE.Group;
  colliders: CircleCollider[];
}

const withCenter = (x: number, y: number, z: number, g: THREE.BufferGeometry) => setCenterAttribute(g, x, y, z);

export function createBushes(plan: WorldPlan): BushesResult {
  const geos: THREE.BufferGeometry[] = [];
  const blossomGeos: THREE.BufferGeometry[] = [];
  const berryGeos: THREE.BufferGeometry[] = [];
  const colliders: CircleCollider[] = [];
  const dark = new THREE.Color('#2c7334');
  const mid = new THREE.Color('#4a9e3c');
  const light = new THREE.Color('#93d25a');
  const hi = new THREE.Color('#cfee88');
  const berryCols = ['#3b4fd1', '#d62a54', '#7d2bb3'].map((h) => new THREE.Color(h));

  for (const b of plan.bushes) {
    const rng = new Rng(b.seed);
    const y = terrainHeight(b.x, b.z);
    const lobes = rng.int(3, 5);
    const lobeData: Array<{ c: THREE.Vector3; r: number }> = [];
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + rng.range(-0.4, 0.4);
      const off = i === 0 ? 0 : b.radius * rng.range(0.35, 0.6);
      const r = b.radius * (i === 0 ? 0.85 : rng.range(0.5, 0.7));
      const c = new THREE.Vector3(b.x + Math.cos(a) * off, y + r * 0.62, b.z + Math.sin(a) * off);
      lobeData.push({ c, r });
      const g = lumpySphere(r, 2, rng.range(0, 999), 0.12, 1.8);
      g.scale(1, 0.85, 1);
      g.translate(c.x, c.y, c.z);
      const top = y + b.radius * 1.4;
      geos.push(
        withCenter(b.x, y, b.z, prepForMerge(
          g,
          (p, n, out) => {
            const h = smoothstep(y, top, p.y);
            out.copy(dark).lerp(mid, smoothstep(0, 0.5, h)).lerp(light, smoothstep(0.4, 1, h) * 0.7 + Math.max(0, n.dot(SUN_DIRECTION)) * 0.25);
            out.lerp(hi, smoothstep(0.7, 1, n.y) * smoothstep(0.5, 0.8, noise3(p.x * 3, p.y * 3, p.z * 3)) * 0.5);
            out.multiplyScalar(0.92 + noise3(p.x * 8, p.y * 8, p.z * 8) * 0.16);
          },
          (p) => smoothstep(y, top, p.y) * 0.6,
        )),
      );
    }
    if (Math.hypot(b.x, b.z) < WORLD.playRadius) colliders.push({ x: b.x, z: b.z, r: b.radius * 0.8 });

    // Blossoms and berries scattered over the upper surface.
    const head = b.flowers ? flowerHead(FLOWER_STYLES[b.flowers]) : null;
    const headGeo = head ? mergeGeometries(head) : null;
    const extras = b.flowers ? rng.int(8, 16) : 0;
    for (let i = 0; i < extras && headGeo; i++) {
      const lobe = rng.pick(lobeData);
      const dir = new THREE.Vector3(rng.range(-1, 1), rng.range(0.15, 1), rng.range(-1, 1)).normalize();
      const pos = lobe.c.clone().addScaledVector(dir.clone().multiply(new THREE.Vector3(1, 0.85, 1)), lobe.r * 0.98);
      const g = headGeo.clone();
      g.scale(1.6, 1.6, 1.6);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      g.translate(pos.x, pos.y, pos.z);
      blossomGeos.push(g);
    }
    if (b.berries) {
      const bc = rng.pick(berryCols);
      for (let i = 0; i < rng.int(8, 14); i++) {
        const lobe = rng.pick(lobeData);
        const dir = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.2, 0.9), rng.range(-1, 1)).normalize();
        const pos = lobe.c.clone().addScaledVector(dir, lobe.r * 0.92);
        const g = new THREE.IcosahedronGeometry(0.06, 1);
        g.translate(pos.x, pos.y, pos.z);
        berryGeos.push(prepForMerge(g, (_p, n, out) => out.copy(bc).multiplyScalar(0.75 + Math.max(0, n.y) * 0.5)));
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'Bushes';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.5 });
  applyWind(mat, { amplitude: 0.035, mode: 'attribute', frequency: 1.5 });
  applySoftBottomShade(mat, 0.3);
  applyOcclusionFade(mat, { center: 'attribute', near: [1.4, 2.2] });
  const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
  mesh.name = 'BushFoliage';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  if (blossomGeos.length) {
    const bm = new THREE.Mesh(
      mergeGeometries(blossomGeos),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }),
    );
    bm.name = 'BushBlossoms';
    group.add(bm);
  }
  if (berryGeos.length) {
    const berries = new THREE.Mesh(
      mergeGeometries(berryGeos),
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
    );
    berries.name = 'BushBerries';
    group.add(berries);
  }
  return { object: group, colliders };
}
