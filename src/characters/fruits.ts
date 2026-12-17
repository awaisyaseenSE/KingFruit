import * as THREE from 'three';
import { cherrySkinTexture, leafTexture } from '../materials/Textures';
import { mangoTexture, orangeTextures, pineappleCell, pineappleTexture, strawberryTextures, watermelonTexture } from '../materials/FruitTextures';
import { applyRimLight } from '../materials/ShaderPatches';
import { mergeGeometries, taperedTube } from '../utils/geometry';
import { clamp, lerp, smoothstep } from '../utils/math';
import { noise3 } from '../utils/noise';
import { dirFromAngles, type SurfaceFn } from './parts/FaceFeatures';
import { bladeGeometry, leafGeometry } from './parts/Foliage';
import { surfaceGeometry, type FruitAnimState, type FruitDesign } from './FruitCharacter';

/**
 * The six evolution stages as `FruitDesign`s for the shared `FruitCharacter` rig.
 * Every fruit is authored at roughly the cherry's size (body radius ≈ 0.56 m); the evolution
 * system scales the whole character up per stage.
 */

export type FruitId = 'cherry' | 'strawberry' | 'orange' | 'mango' | 'pineapple' | 'watermelon';

const R = 0.56;

/* ================================================================== */
/* Body shapes (also used by the collectible miniatures)               */
/* ================================================================== */

export const SURFACES: Record<FruitId, SurfaceFn> = {
  /** Round with a stem dimple (the Phase 1 cherry, unchanged). */
  cherry(dir, out) {
    const theta = Math.acos(clamp(dir.y, -1, 1));
    const r = R * (1 + 0.03 * Math.sin(theta * 2) ** 2);
    const dip = Math.exp(-((theta / 0.34) ** 2)) * 0.16 * R;
    return out.set(dir.x * r * 1.04, dir.y * r * 0.95 - dip, dir.z * r);
  },
  /** Heart-cone: broad rounded shoulders tapering to a soft point. */
  strawberry(dir, out) {
    const y = dir.y;
    const theta = Math.acos(clamp(y, -1, 1));
    const k = smoothstep(-1, 0.35, y);
    const width = (0.6 + 0.56 * Math.pow(k, 0.7)) * R;
    let py = y * R * 1.04;
    if (y < 0) py -= R * 0.18 * y * y;
    if (y > 0.6) py -= (y - 0.6) * R * 0.12;
    const dip = Math.exp(-((theta / 0.26) ** 2)) * 0.03 * R;
    return out.set(dir.x * width, py - dip, dir.z * width * 0.97);
  },
  /** Slightly squashed sphere with small dimples at both poles. */
  orange(dir, out) {
    const theta = Math.acos(clamp(dir.y, -1, 1));
    const dip = Math.exp(-((theta / 0.22) ** 2)) * 0.05 * R - Math.exp(-(((Math.PI - theta) / 0.2) ** 2)) * 0.025 * R;
    const r = R * 1.02;
    return out.set(dir.x * r * 1.03, dir.y * r * 0.95 - dip, dir.z * r);
  },
  /** Asymmetric teardrop: fuller upper body, tilted, with a soft "beak" low on one side. */
  mango(dir, out) {
    const widen = 1 + 0.07 * dir.y;
    let x = dir.x * R * 0.93 * widen;
    let y = dir.y * R * 1.17;
    const z = dir.z * R * 0.86 * widen;
    const b = Math.max(0, dir.x * 0.55 - dir.y * 0.83);
    const beak = Math.pow(b, 6) * 0.14 * R;
    x += 0.55 * beak;
    y -= 0.83 * beak;
    const theta = Math.acos(clamp(dir.y, -1, 1));
    y -= Math.exp(-((theta / 0.25) ** 2)) * 0.05 * R;
    // Tilt the whole fruit a little to the left (viewer's right).
    const a = 0.16;
    return out.set(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z);
  },
  /** Tall barrel with flattened ends (scales are added by displacement). */
  pineapple(dir, out) {
    let y = dir.y * R * 1.22;
    if (dir.y > 0.7) y -= (dir.y - 0.7) * R * 0.45;
    if (dir.y < -0.75) y += (-dir.y - 0.75) * R * 0.35;
    const barrel = 0.84 + 0.06 * (1 - dir.y * dir.y);
    return out.set(dir.x * R * barrel, y, dir.z * R * barrel * 0.97);
  },
  /** Big, very slightly squashed sphere. */
  watermelon(dir, out) {
    const theta = Math.acos(clamp(dir.y, -1, 1));
    const dip = Math.exp(-((theta / 0.2) ** 2)) * 0.03 * R;
    return out.set(dir.x * R * 1.04, dir.y * R * 0.96 - dip, dir.z * R * 1.01);
  },
};

/* ================================================================== */
/* Shared materials                                                    */
/* ================================================================== */

let leafMat: THREE.MeshPhysicalMaterial | null = null;
function leafMaterial(): THREE.MeshPhysicalMaterial {
  leafMat ??= new THREE.MeshPhysicalMaterial({
    map: leafTexture(),
    roughness: 0.38,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
    side: THREE.DoubleSide,
    envMapIntensity: 0.9,
  });
  return leafMat;
}

let bladeMat: THREE.MeshPhysicalMaterial | null = null;
function bladeMaterial(): THREE.MeshPhysicalMaterial {
  bladeMat ??= new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.4,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
    side: THREE.DoubleSide,
    envMapIntensity: 0.9,
  });
  return bladeMat;
}

let goldMat: THREE.MeshPhysicalMaterial | null = null;
export function royalGoldMaterial(): THREE.MeshPhysicalMaterial {
  goldMat ??= new THREE.MeshPhysicalMaterial({
    color: '#ffc94a',
    metalness: 1,
    roughness: 0.24,
    clearcoat: 0.6,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.5,
  });
  return goldMat;
}

const gemMats = new Map<string, THREE.MeshPhysicalMaterial>();
export function gemMaterial(color: string): THREE.MeshPhysicalMaterial {
  let m = gemMats.get(color);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.4, specularIntensity: 1 });
    gemMats.set(color, m);
  }
  return m;
}

/** Body geometry is shared by every copy of a fruit (player and bots). */
const skinGeometryCache = new Map<FruitId, THREE.BufferGeometry>();
function skinMesh(id: FruitId, mat: THREE.Material, make?: () => THREE.BufferGeometry): THREE.Mesh {
  let geo = skinGeometryCache.get(id);
  if (!geo) skinGeometryCache.set(id, (geo = make ? make() : surfaceGeometry(SURFACES[id])));
  const m = new THREE.Mesh(geo, mat);
  m.name = `${id}-skin`;
  return m;
}

/** Curved stem tube with a green-to-woody vertex gradient. */
function stemMesh(points: THREE.Vector3[], r0: number, r1: number, green = '#3f7524', tip = '#8a6a2e'): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = taperedTube(curve, 20, 10, (t) => lerp(r0, r1, t) + Math.exp(-t * 18) * r0 * 0.55);
  const colors: number[] = [];
  const c = new THREE.Color();
  const len = points[points.length - 1].y - points[0].y || 1;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) - points[0].y) / len, 0, 1);
    c.set(green).lerp(new THREE.Color('#7fb342'), smoothstep(0, 0.6, t)).lerp(new THREE.Color(tip), smoothstep(0.85, 1, t) * 0.6);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2 }));
  m.castShadow = true;
  return m;
}

function leafMesh(length: number, width: number, curl?: number): THREE.Mesh {
  const m = new THREE.Mesh(leafGeometry(length, width, curl), leafMaterial());
  m.castShadow = true;
  return m;
}

/* ================================================================== */
/* Stage 1: Cherry (Phase 1 hero, unchanged)                           */
/* ================================================================== */

export function cherryDesign(): FruitDesign {
  const surface = SURFACES.cherry;
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: cherrySkinTexture(),
    roughness: 0.26,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.15,
  });
  applyRimLight(skinMat, { color: '#ff5468', power: 2.4, strength: 0.32 });
  const skin = skinMesh('cherry', skinMat);
  skin.name = 'CherrySkin';

  const top = new THREE.Group();
  const stemPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, 0.16, -0.02),
    new THREE.Vector3(0.07, 0.33, -0.05),
    new THREE.Vector3(0.16, 0.44, -0.07),
  ];
  // Exactly the Phase 1 stem (segments, taper and colour ramp) so the cherry is unchanged.
  const stemCurve = new THREE.CatmullRomCurve3(stemPoints);
  const stemGeo = taperedTube(stemCurve, 24, 10, (t) => lerp(0.036, 0.022, t) + Math.exp(-t * 18) * 0.02);
  const stemColors: number[] = [];
  const sc = new THREE.Color();
  const sPos = stemGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const t = clamp(sPos.getY(i) / 0.45, 0, 1);
    sc.set('#3f7524').lerp(new THREE.Color('#7fb342'), smoothstep(0, 0.6, t)).lerp(new THREE.Color('#8a6a2e'), smoothstep(0.85, 1, t) * 0.6);
    stemColors.push(sc.r, sc.g, sc.b);
  }
  stemGeo.setAttribute('color', new THREE.Float32BufferAttribute(stemColors, 3));
  const stem = new THREE.Mesh(stemGeo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2 }));
  stem.castShadow = true;
  top.add(stem);
  const leafPivot = new THREE.Group();
  leafPivot.position.copy(stemCurve.getPointAt(0.72));
  leafPivot.rotation.set(0.15, -0.5, -0.55);
  leafPivot.add(leafMesh(0.56, 0.27));
  top.add(leafPivot);

  return {
    id: 'cherry',
    name: 'Cherry',
    radius: R,
    hipY: 0.2,
    bodyY: R * 0.95,
    surface,
    skin,
    colors: { lid: '#c9182b', limb: '#b5101f', shoe: '#8e0b1a', brow: '#4a0a14', blush: '#ffb3c4', rim: '#ff5468' },
    eye: { radius: 0.19, yaw: 0.38, pitch: 0.1 },
    brow: { yaw: 0.37, pitch: 0.6, length: 0.13 },
    blush: { yaw: 0.66, pitch: -0.4, w: 0.17, h: 0.1 },
    mouth: { pitch: -0.22 },
    arm: { yaw: 1.42, pitch: -0.22 },
    feet: { spacing: 0.17 },
    shadow: { w: 1.25, d: 1.1 },
    top: { anchor: surface(new THREE.Vector3(0, 1, 0), new THREE.Vector3()).add(new THREE.Vector3(0, -0.02, 0)), object: top },
  };
}

/* ================================================================== */
/* Stage 2: Strawberry                                                  */
/* ================================================================== */

/** Ring of sepals (strawberry calyx) merged into one mesh, plus a short stem. */
function calyx(count: number, length: number, width: number, droop: number, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.sin(i * 2.3 + seed) * 0.18;
    const len = length * (0.85 + 0.25 * ((i * 37) % 10) / 10);
    const geo = leafGeometry(len, width, 0.1);
    geo.rotateZ(-droop - ((i * 13) % 5) * 0.03);
    geo.rotateY(a);
    parts.push(geo);
  }
  const m = new THREE.Mesh(mergeGeometries(parts), leafMaterial());
  m.castShadow = true;
  g.add(m);
  return g;
}

export function strawberryDesign(): FruitDesign {
  const surface = SURFACES.strawberry;
  const { map, bump } = strawberryTextures();
  const skinMat = new THREE.MeshPhysicalMaterial({
    map,
    bumpMap: bump,
    bumpScale: 2.2,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.09,
    envMapIntensity: 1.1,
  });
  applyRimLight(skinMat, { color: '#ff6a72', power: 2.4, strength: 0.3 });

  const top = calyx(7, 0.38, 0.17, -0.12, 1.3);
  const inner = calyx(6, 0.27, 0.13, -0.85, 3.1);
  inner.rotation.y = 0.4;
  inner.position.y = 0.015;
  top.add(inner);
  top.add(stemMesh([new THREE.Vector3(0, -0.01, 0), new THREE.Vector3(0.01, 0.07, 0), new THREE.Vector3(0.04, 0.13, -0.01)], 0.03, 0.022, '#3f7524', '#5f8a2e'));

  return {
    id: 'strawberry',
    name: 'Strawberry',
    radius: R,
    hipY: 0.2,
    bodyY: 0.62,
    surface,
    skin: skinMesh('strawberry', skinMat),
    colors: { lid: '#e0242f', limb: '#c8162a', shoe: '#d01e2e', sole: '#fff1d6', brow: '#4a0a14', blush: '#ffb0c0', rim: '#ff6a72' },
    eye: { radius: 0.18, yaw: 0.37, pitch: 0.15 },
    brow: { yaw: 0.36, pitch: 0.62, length: 0.12 },
    blush: { yaw: 0.64, pitch: -0.26, w: 0.16, h: 0.09 },
    mouth: { pitch: -0.15 },
    arm: { yaw: 1.4, pitch: -0.02 },
    feet: { spacing: 0.15, legLength: 0.13 },
    shadow: { w: 1.2, d: 1.05 },
    top: { anchor: surface(new THREE.Vector3(0, 1, 0), new THREE.Vector3()).add(new THREE.Vector3(0, -0.012, 0)), object: top },
  };
}

/* ================================================================== */
/* Stage 3: Orange                                                      */
/* ================================================================== */

export function orangeDesign(): FruitDesign {
  const surface = SURFACES.orange;
  const { map, bump } = orangeTextures();
  const skinMat = new THREE.MeshPhysicalMaterial({
    map,
    bumpMap: bump,
    bumpScale: 1.6,
    roughness: 0.4,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.05,
  });
  applyRimLight(skinMat, { color: '#ffc27a', power: 2.4, strength: 0.3 });

  const top = new THREE.Group();
  top.add(calyx(5, 0.075, 0.06, 0.55, 4));
  const stemPts = [new THREE.Vector3(0, -0.01, 0), new THREE.Vector3(0.01, 0.06, 0), new THREE.Vector3(0.035, 0.12, -0.01)];
  top.add(stemMesh(stemPts, 0.03, 0.02, '#4d7a26', '#6b5126'));
  const leafPivot = new THREE.Group();
  leafPivot.position.set(0.03, 0.1, 0.0);
  leafPivot.rotation.set(0.5, 0.15, 0.42);
  leafPivot.add(leafMesh(0.5, 0.25, 0.08));
  top.add(leafPivot);

  return {
    id: 'orange',
    name: 'Orange',
    radius: R,
    hipY: 0.2,
    bodyY: R * 0.97,
    surface,
    skin: skinMesh('orange', skinMat),
    colors: { lid: '#ff8f1a', limb: '#f07a12', shoe: '#f57c14', sole: '#fff1d6', brow: '#5a2a0a', blush: '#ff8f84', rim: '#ffc27a', lash: '#4a1d06' },
    eye: { radius: 0.19, yaw: 0.37, pitch: 0.12 },
    brow: { yaw: 0.36, pitch: 0.6, length: 0.13 },
    blush: { yaw: 0.64, pitch: -0.36, w: 0.17, h: 0.1 },
    mouth: { pitch: -0.2 },
    arm: { yaw: 1.42, pitch: -0.2 },
    feet: { spacing: 0.18 },
    shadow: { w: 1.3, d: 1.15 },
    top: { anchor: surface(new THREE.Vector3(0, 1, 0), new THREE.Vector3()).add(new THREE.Vector3(0, -0.015, 0)), object: top },
  };
}

/* ================================================================== */
/* Stage 4: Mango                                                       */
/* ================================================================== */

export function mangoDesign(): FruitDesign {
  const surface = SURFACES.mango;
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: mangoTexture(),
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.1,
  });
  applyRimLight(skinMat, { color: '#ffd07a', power: 2.4, strength: 0.32 });

  // The tilted top sits a little to the left (−x); the stem leans right, the big leaf drapes left.
  const topDir = new THREE.Vector3(-0.16, 1, 0).normalize();
  const anchor = surface(topDir, new THREE.Vector3()).add(new THREE.Vector3(0, -0.03, 0));
  const top = new THREE.Group();
  top.add(stemMesh([new THREE.Vector3(0, -0.01, 0), new THREE.Vector3(0.02, 0.08, 0), new THREE.Vector3(0.06, 0.15, 0.0)], 0.032, 0.022, '#4d7a26', '#6b5126'));
  const leafPivot = new THREE.Group();
  leafPivot.position.set(0.0, 0.07, 0.02);
  leafPivot.rotation.set(-0.15, Math.PI + 0.35, 0.45);
  leafPivot.add(leafMesh(0.62, 0.27, 0.16));
  top.add(leafPivot);

  return {
    id: 'mango',
    name: 'Mango',
    radius: R,
    hipY: 0.2,
    bodyY: 0.64,
    surface,
    skin: skinMesh('mango', skinMat),
    colors: { lid: '#ffb02a', limb: '#f59a12', shoe: '#ffa216', sole: '#fff1d6', brow: '#5a2a0a', blush: '#ff7f70', rim: '#ffd07a', lash: '#4a1d06' },
    eye: { radius: 0.18, yaw: 0.35, pitch: 0.14 },
    brow: { yaw: 0.35, pitch: 0.6, length: 0.12 },
    blush: { yaw: 0.6, pitch: -0.28, w: 0.16, h: 0.09 },
    mouth: { pitch: -0.16 },
    arm: { yaw: 1.4, pitch: -0.15 },
    feet: { spacing: 0.15, legLength: 0.13 },
    shadow: { w: 1.2, d: 1.05 },
    top: { anchor, object: top },
  };
}

/* ================================================================== */
/* Stage 5: Pineapple                                                   */
/* ================================================================== */

function pineappleBody(w = 120, h = 80): THREE.BufferGeometry {
  const g = surfaceGeometry(SURFACES.pineapple, w, h);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const cell = { h: 0, fa: 0, fb: 0 };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    pineappleCell(uv.getX(i), uv.getY(i), cell);
    const dir = v.clone().normalize();
    // Calmer scales on the face so the eyes and mouth sit cleanly.
    const face = smoothstep(0.45, 0.85, dir.z) * (1 - smoothstep(0.35, 0.6, Math.abs(dir.y)));
    const pole = smoothstep(0.97, 0.85, Math.abs(dir.y));
    const amount = (cell.h - 0.55) * 0.05 * (1 - face * 0.65) * pole;
    v.addScaledVector(dir, amount * R);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function pineappleCrown(): THREE.Group {
  const g = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const tiers = [
    { n: 7, len: 0.42, w: 0.12, tilt: 0.45, bend: 1.0, off: 0 },
    { n: 6, len: 0.52, w: 0.12, tilt: 0.9, bend: 0.75, off: 0.45 },
    { n: 4, len: 0.46, w: 0.11, tilt: 1.25, bend: 0.5, off: 0.2 },
  ];
  let k = 0;
  for (const t of tiers) {
    for (let i = 0; i < t.n; i++) {
      const a = (i / t.n) * Math.PI * 2 + t.off + Math.sin(k++ * 1.7) * 0.12;
      const geo = bladeGeometry(t.len * (0.9 + 0.2 * Math.sin(k * 2.1) ** 2), t.w, t.bend, '#2e7a2a', '#86d24e');
      geo.rotateZ(t.tilt);
      geo.rotateY(a);
      parts.push(geo);
    }
  }
  const m = new THREE.Mesh(mergeGeometries(parts), bladeMaterial());
  m.castShadow = true;
  g.add(m);
  return g;
}

export function pineappleDesign(): FruitDesign {
  const surface = SURFACES.pineapple;
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: pineappleTexture(),
    roughness: 0.32,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.1,
  });
  applyRimLight(skinMat, { color: '#ffe08a', power: 2.4, strength: 0.3 });
  return {
    id: 'pineapple',
    name: 'Pineapple',
    radius: R,
    hipY: 0.2,
    bodyY: R * 1.17,
    surface,
    skin: skinMesh('pineapple', skinMat, pineappleBody),
    lowSkin: () => pineappleBody(48, 32),
    colors: { lid: '#f2b21e', limb: '#eaa214', shoe: '#f3ac1c', sole: '#fff1d6', brow: '#5a3208', blush: '#ff9a78', rim: '#ffe08a', lash: '#4a2a06' },
    eye: { radius: 0.18, yaw: 0.36, pitch: 0.14 },
    brow: { yaw: 0.35, pitch: 0.56, length: 0.12 },
    blush: { yaw: 0.6, pitch: -0.24, w: 0.16, h: 0.09 },
    mouth: { pitch: -0.14 },
    arm: { yaw: 1.42, pitch: -0.1 },
    feet: { spacing: 0.16 },
    shadow: { w: 1.15, d: 1.05 },
    top: { anchor: surface(new THREE.Vector3(0, 1, 0), new THREE.Vector3()).add(new THREE.Vector3(0, -0.04, 0)), object: pineappleCrown(), spring: 0.7 },
  };
}

/* ================================================================== */
/* Stage 6: King Watermelon                                             */
/* ================================================================== */

/**
 * Collapse a static group into one merged mesh per material (fewer draw calls). Child
 * transforms are baked in; only position and normal are kept, so use it for untextured parts.
 */
function collapseByMaterial(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const shadows = new Map<THREE.Material, boolean>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    let g = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld));
    g = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat)!.push(g);
    shadows.set(mat, (shadows.get(mat) ?? false) || m.castShadow);
  });
  const out = new THREE.Group();
  out.name = group.name;
  for (const [mat, list] of byMat) {
    const mesh = new THREE.Mesh(mergeGeometries(list), mat);
    mesh.castShadow = shadows.get(mat) ?? false;
    out.add(mesh);
  }
  return out;
}

/** Crown wall with pointed spikes, rim bands, tip balls, gems and a velvet cap. */
export function royalCrown(): THREE.Group {
  const crown = new THREE.Group();
  crown.name = 'RoyalCrown';
  const gold = royalGoldMaterial();
  const radius = 0.25;
  const baseH = 0.075;
  const spikeH = 0.15;
  const SPIKES = 5;
  const A = 120;
  const H = 6;
  const thick = 0.018;
  const profile = (a: number) => Math.pow((Math.cos(SPIKES * a) + 1) / 2, 2.4);

  // Outer wall, inner wall and the rim joining them, as one closed band.
  const pos: number[] = [];
  const idx: number[] = [];
  const ring = (rOff: number, flip: boolean) => {
    const start = pos.length / 3;
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2;
      const top = baseH + spikeH * profile(a);
      for (let j = 0; j <= H; j++) {
        const t = j / H;
        const y = t * top;
        const r = (radius + rOff) * (1 + 0.14 * t * (top / (baseH + spikeH)));
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      }
    }
    for (let i = 0; i < A; i++) {
      for (let j = 0; j < H; j++) {
        const a = start + i * (H + 1) + j;
        const b = a + H + 1;
        if (flip) idx.push(a, a + 1, b, a + 1, b + 1, b);
        else idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return start;
  };
  const outer = ring(0, false);
  const inner = ring(-thick, true);
  for (let i = 0; i < A; i++) {
    const o0 = outer + i * (H + 1) + H;
    const o1 = outer + (i + 1) * (H + 1) + H;
    const i0 = inner + i * (H + 1) + H;
    const i1 = inner + (i + 1) * (H + 1) + H;
    idx.push(o0, o1, i0, o1, i1, i0);
  }
  const wall = new THREE.BufferGeometry();
  wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wall.setIndex(idx);
  wall.computeVertexNormals();
  const wallMesh = new THREE.Mesh(wall, gold);
  wallMesh.castShadow = true;
  crown.add(wallMesh);

  // Rolled rim bands.
  const band = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.004, 0.02, 10, 64), gold);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.012;
  const band2 = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.045, 0.011, 8, 64), gold);
  band2.rotation.x = Math.PI / 2;
  band2.position.y = baseH * 0.92;
  crown.add(band, band2);

  // Balls on the spike tips, gems around the band.
  const ballGeo = new THREE.SphereGeometry(0.034, 16, 12);
  const gemGeo = new THREE.SphereGeometry(1, 20, 14);
  const gemColors = ['#e8103a', '#1f9e4a', '#2a6ee8', '#1f9e4a', '#2a6ee8'];
  for (let k = 0; k < SPIKES; k++) {
    const a = (k / SPIKES) * Math.PI * 2;
    const rTop = radius * 1.14;
    const ball = new THREE.Mesh(ballGeo, gold);
    ball.position.set(Math.sin(a) * rTop, baseH + spikeH + 0.022, Math.cos(a) * rTop);
    crown.add(ball);
    const gem = new THREE.Mesh(gemGeo, gemMaterial(gemColors[k]));
    const rg = radius * 1.03 + 0.006;
    gem.position.set(Math.sin(a) * rg, baseH * 0.48 + (k === 0 ? 0.004 : 0), Math.cos(a) * rg);
    const size = k === 0 ? 0.034 : 0.022;
    gem.scale.set(size, size * (k === 0 ? 1.2 : 1), size * 0.5);
    gem.lookAt(gem.position.clone().multiplyScalar(2).setY(gem.position.y));
    crown.add(gem);
    // Small ruby on each spike.
    const sg = new THREE.Mesh(gemGeo, gemMaterial(k === 0 ? '#2a6ee8' : '#e8103a'));
    const rs = radius * 1.1 + 0.008;
    sg.position.set(Math.sin(a) * rs, baseH + spikeH * 0.45, Math.cos(a) * rs);
    sg.scale.set(0.016, 0.02, 0.008);
    sg.lookAt(sg.position.clone().multiplyScalar(2).setY(sg.position.y));
    crown.add(sg);
  }

  // Velvet cap filling the crown.
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.97, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshPhysicalMaterial({ color: '#b3122d', roughness: 0.6, sheen: 1, sheenRoughness: 0.4, sheenColor: '#ff7a8c' }),
  );
  cap.scale.y = 0.65;
  crown.add(cap);
  // ~18 small meshes → one per material (gold, three gem colours, velvet).
  return collapseByMaterial(crown);
}

/** Lumpy fur tube along a curve (ermine trim). */
function furTube(points: THREE.Vector3[], radius: number, seed: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = taperedTube(curve, Math.max(16, points.length * 6), 10, () => radius, false);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const p = new THREE.Vector3();
  const segs = Math.max(16, points.length * 6);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = Math.floor(i / 11) / segs;
    curve.getPointAt(Math.min(1, t), p);
    const off = v.clone().sub(p);
    const n = noise3(v.x * 18 + seed, v.y * 18, v.z * 18) - 0.5;
    off.multiplyScalar(1 + n * 0.5);
    pos.setXYZ(i, p.x + off.x, p.y + off.y, p.z + off.z);
  }
  g.computeVertexNormals();
  return g;
}

interface Deformable {
  geo: THREE.BufferGeometry;
  rest: Float32Array;
  /** Per vertex: [height along the cape 0..1, angle around the back]. */
  param: Float32Array;
}

export function watermelonDesign(): FruitDesign {
  const surface = SURFACES.watermelon;
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: watermelonTexture(),
    roughness: 0.28,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.1,
  });
  applyRimLight(skinMat, { color: '#c4f59a', power: 2.4, strength: 0.28 });

  const bodyY = R * 0.96;
  const groundY = -bodyY - 0.2 + 0.24; // body space: hem just above the ankles

  /* ---------- Cape ---------- */
  const NU = 30;
  const NV = 14;
  const SPAN = 1.18; // radians each side of the back centre
  const shoulderPitch = 0.22;
  const capePos: number[] = [];
  const capeParam: number[] = [];
  const capeIdx: number[] = [];
  const edgeTop: THREE.Vector3[] = [];
  const edgeBottom: THREE.Vector3[] = [];
  const edgeLeft: THREE.Vector3[] = [];
  const edgeRight: THREE.Vector3[] = [];
  const tmp = new THREE.Vector3();
  const bodyRadiusAt = (yaw: number, y: number) => {
    const pitch = Math.asin(clamp(y / (R * 0.96), -1, 1));
    surface(dirFromAngles(yaw, pitch), tmp);
    return Math.hypot(tmp.x, tmp.z);
  };
  const capePoint = (a: number, v: number, out: THREE.Vector3) => {
    // Taper: the cape gathers toward the back at the collar and opens toward the hem.
    const yaw = Math.PI + a * (0.78 + 0.22 * v);
    surface(dirFromAngles(yaw, shoulderPitch), out);
    const y0 = out.y + 0.02;
    const r0 = Math.hypot(out.x, out.z) + 0.03;
    const y = lerp(y0, groundY, v);
    // Gentle flare plus vertical velvet folds that deepen toward the hem.
    const folds = Math.sin(a * 7.5) * 0.028 * smoothstep(0.1, 1, v);
    const r = Math.max(r0 + v * 0.12 + Math.sin(v * Math.PI) * 0.03, bodyRadiusAt(yaw, y) + 0.06) + folds;
    return out.set(Math.sin(yaw) * r, y, Math.cos(yaw) * r);
  };
  const p = new THREE.Vector3();
  for (let i = 0; i <= NU; i++) {
    const a = -SPAN + (2 * SPAN * i) / NU;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      capePoint(a, v, p);
      capePos.push(p.x, p.y, p.z);
      capeParam.push(v, a);
      if (j === 0) edgeTop.push(p.clone().add(new THREE.Vector3(0, 0.02, 0)));
      if (j === NV) edgeBottom.push(p.clone());
      if (i === 0) edgeLeft.push(p.clone());
      if (i === NU) edgeRight.push(p.clone());
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      capeIdx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const capeGeo = new THREE.BufferGeometry();
  capeGeo.setAttribute('position', new THREE.Float32BufferAttribute(capePos, 3));
  capeGeo.setIndex(capeIdx);
  capeGeo.computeVertexNormals();
  const velvet = new THREE.MeshPhysicalMaterial({
    color: '#c4142f',
    roughness: 0.55,
    sheen: 0.6,
    sheenRoughness: 0.5,
    sheenColor: '#ff6a7c',
    side: THREE.DoubleSide,
    envMapIntensity: 0.7,
  });
  const cape = new THREE.Mesh(capeGeo, velvet);
  cape.name = 'RoyalCape';
  cape.castShadow = true;

  /* ---------- Ermine trim: collar, hem and front edges ---------- */
  const fur = new THREE.MeshPhysicalMaterial({ color: '#fff6e8', roughness: 0.85, sheen: 1, sheenRoughness: 0.6, sheenColor: '#ffffff' });
  const furParts: Array<{ pts: THREE.Vector3[]; r: number; vAt: (k: number) => number; aAt: (k: number) => number }> = [
    { pts: edgeTop, r: 0.062, vAt: () => 0, aAt: (k) => -SPAN + 2 * SPAN * k },
    { pts: edgeBottom, r: 0.045, vAt: () => 1, aAt: (k) => -SPAN + 2 * SPAN * k },
    { pts: edgeLeft, r: 0.04, vAt: (k) => k, aAt: () => -SPAN },
    { pts: edgeRight, r: 0.04, vAt: (k) => k, aAt: () => SPAN },
  ];
  const deformables: Deformable[] = [
    { geo: capeGeo, rest: new Float32Array(capePos), param: new Float32Array(capeParam) },
  ];
  const trim = new THREE.Group();
  trim.name = 'RoyalTrim';
  furParts.forEach((f, n) => {
    const geo = furTube(f.pts, f.r, n * 7.3);
    const segs = Math.max(16, f.pts.length * 6);
    const count = geo.getAttribute('position').count;
    const param = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const k = Math.min(1, Math.floor(i / 11) / segs);
      param[i * 2] = f.vAt(k);
      param[i * 2 + 1] = f.aAt(k);
    }
    deformables.push({ geo, rest: new Float32Array(geo.getAttribute('position').array as Float32Array), param });
    const m = new THREE.Mesh(geo, fur);
    m.castShadow = true;
    trim.add(m);
  });

  /* ---------- Gold chain with a ruby clasp across the chest ---------- */
  const gold = royalGoldMaterial();
  const chainPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const s = i / 10;
    const yaw = lerp(-1.32, 1.32, s);
    const pitch = -0.28 - Math.sin(s * Math.PI) * 0.2;
    surface(dirFromAngles(yaw, pitch), p);
    chainPts.push(p.clone().multiplyScalar(1.035));
  }
  const chain = new THREE.Mesh(taperedTube(new THREE.CatmullRomCurve3(chainPts), 48, 8, () => 0.014, false), gold);
  const claspPos = chainPts[5].clone();
  const clasp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.018, 24), gold);
  clasp.position.copy(claspPos);
  clasp.lookAt(claspPos.clone().multiplyScalar(2));
  clasp.rotateX(Math.PI / 2);
  const ruby = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), gemMaterial('#e8103a'));
  ruby.position.copy(claspPos).multiplyScalar(1.025);
  ruby.scale.set(0.034, 0.04, 0.018);
  ruby.lookAt(ruby.position.clone().multiplyScalar(2));
  const jewellery = new THREE.Group();
  jewellery.add(chain, clasp, ruby);
  const regalia = new THREE.Group();
  regalia.name = 'Regalia';
  regalia.add(cape, trim, collapseByMaterial(jewellery));

  /* ---------- Crown ---------- */
  const crown = royalCrown();
  crown.rotation.set(-0.08, 0, 0.12);
  const crownHolder = new THREE.Group();
  crownHolder.add(crown);
  const anchor = surface(new THREE.Vector3(0, 1, 0), new THREE.Vector3()).add(new THREE.Vector3(0, -0.07, 0));

  /* ---------- Animation: cape flutter + reveal ---------- */
  const back = new THREE.Vector3(0, 0.3, -1).normalize();
  const animate = (s: FruitAnimState) => {
    const flutter = 0.03 + s.move * 0.17 + s.air * 0.08;
    for (const d of deformables) {
      const attr = d.geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const n = attr.count;
      for (let i = 0; i < n; i++) {
        const v = d.param[i * 2];
        const a = d.param[i * 2 + 1];
        const w = Math.pow(v, 1.4);
        const wave = Math.sin(s.time * (3 + s.move * 4) + a * 2.4 - v * 3.2) * 0.03 * (0.4 + s.move) * v;
        const lift = s.air * 0.12 * w;
        const k = flutter * w;
        const o = i * 3;
        // Radial wave (the back of the cape faces yaw = π + a).
        arr[o] = d.rest[o] + back.x * k - Math.sin(a) * wave;
        arr[o + 1] = d.rest[o + 1] + back.y * k + lift;
        arr[o + 2] = d.rest[o + 2] + back.z * k - Math.cos(a) * wave;
      }
      attr.needsUpdate = true;
      d.geo.computeVertexNormals();
    }
    // Gentle bob of the crown so it feels physical.
    crownHolder.position.y = Math.sin(s.time * 2.3) * 0.004 + (s.squash - 1) * 0.05;
  };

  const design: FruitDesign = {
    id: 'watermelon',
    name: 'King Watermelon',
    radius: R,
    hipY: 0.2,
    bodyY,
    surface,
    skin: skinMesh('watermelon', skinMat),
    colors: { lid: '#4f9e35', limb: '#2f7d2a', shoe: '#2f7d2c', sole: '#fff1d6', brow: '#123d14', blush: '#ff9aa6', rim: '#c4f59a', lash: '#0e2e10' },
    eye: { radius: 0.19, yaw: 0.37, pitch: 0.14 },
    brow: { yaw: 0.36, pitch: 0.6, length: 0.13 },
    blush: { yaw: 0.64, pitch: -0.32, w: 0.17, h: 0.1 },
    mouth: { pitch: -0.18 },
    arm: { yaw: 1.4, pitch: -0.18 },
    feet: { spacing: 0.18 },
    shadow: { w: 1.4, d: 1.3 },
    top: { anchor, object: crownHolder, spring: 0.25 },
    extras: [regalia],
    animate,
    /** 0 = no regalia (pre-coronation), 1 = crowned and caped. */
    reveal(k: number) {
      const reveal = clamp(k, 0, 1);
      const crownK = smoothstep(0.35, 1, reveal);
      crownHolder.visible = crownK > 0.001;
      crown.position.y = (1 - crownK) * 0.9;
      const ck = smoothstep(0, 0.7, reveal);
      regalia.visible = ck > 0.001;
      regalia.scale.set(lerp(0.6, 1, ck), lerp(0.05, 1, ck), lerp(0.6, 1, ck));
      regalia.position.y = (1 - ck) * 0.35;
    },
  };
  return design;
}

export const DESIGN_BUILDERS: Record<FruitId, () => FruitDesign> = {
  cherry: cherryDesign,
  strawberry: strawberryDesign,
  orange: orangeDesign,
  mango: mangoDesign,
  pineapple: pineappleDesign,
  watermelon: watermelonDesign,
};
