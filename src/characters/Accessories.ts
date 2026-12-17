import * as THREE from 'three';
import { applyRimLight } from '../materials/ShaderPatches';
import { mergeGeometries, taperedTube } from '../utils/geometry';
import { lerp, smoothstep } from '../utils/math';
import { dirFromAngles } from './parts/FaceFeatures';
import { leafGeometry } from './parts/Foliage';
import type { FruitAnimState, FruitCharacter } from './FruitCharacter';
import { gemMaterial, royalCrown, royalGoldMaterial } from './fruits';

/**
 * Phase 5 cosmetic accessories, built procedurally and fitted to each fruit's own body.
 *
 * Every builder receives a `Fit` for one character: it samples that fruit's surface function
 * (the same one that shapes the body), so a headband hugs the cherry's round head, the mango's
 * tilted top and the pineapple's barrel alike. Accessories attach to `FruitCharacter.mount`
 * (body space), so they bob, squash and lean with the fruit. Materials are shared; geometry is
 * built once per (item, fruit) and cached by `CosmeticRig`.
 *
 * Nothing here touches gameplay: no colliders, no size or speed changes.
 */

export interface Accessory {
  object: THREE.Object3D;
  /** Hide the fruit's own top (stem, leaves, calyx, the King's crown). */
  hidesTop?: boolean;
  /** Hide the King's crown only (the accessory sits where it would). */
  hidesKingCrown?: boolean;
  /** Hide this eye (eye patch). */
  hidesEye?: -1 | 1;
  /** Replaces the King's built-in cape. */
  replacesCape?: boolean;
  animate?: (s: FruitAnimState) => void;
}

/* ==================================================================== */
/* Fitting                                                               */
/* ==================================================================== */

export class Fit {
  readonly surface: FruitCharacter['design']['surface'];
  constructor(readonly ch: FruitCharacter) {
    this.surface = ch.design.surface;
  }

  get design() {
    return this.ch.design;
  }

  point(yaw: number, pitch: number, out = new THREE.Vector3()): THREE.Vector3 {
    return this.surface(dirFromAngles(yaw, pitch), out);
  }

  /** Outward surface normal by finite differences. */
  normal(yaw: number, pitch: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 0.004;
    const p = this.point(yaw, pitch);
    const pu = this.point(yaw + e, pitch).sub(p);
    const pv = this.point(yaw, pitch + e).sub(p);
    out.crossVectors(pu, pv).normalize();
    if (out.dot(p) < 0) out.negate();
    return out;
  }

  /** Point on the surface pushed out along the normal. */
  out(yaw: number, pitch: number, offset: number): THREE.Vector3 {
    return this.point(yaw, pitch).addScaledVector(this.normal(yaw, pitch), offset);
  }

  /** A horizontal slice of the body at `pitch`: centre, its tilt (up) and mean radius. */
  ring(pitch: number, n = 48): { center: THREE.Vector3; up: THREE.Vector3; radius: number } {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) pts.push(this.point((i / n) * Math.PI * 2, pitch));
    const center = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / n);
    const up = new THREE.Vector3();
    for (let i = 0; i < n; i++) up.add(new THREE.Vector3().crossVectors(pts[i].clone().sub(center), pts[(i + 1) % n].clone().sub(center)));
    up.normalize();
    if (up.y < 0) up.negate();
    const radius = pts.reduce((a, p) => a + p.distanceTo(center), 0) / n;
    return { center, up, radius };
  }
}

/* ==================================================================== */
/* Geometry helpers                                                      */
/* ==================================================================== */

/**
 * Sweep a 2D profile along a path. Each path point has a frame: `n` (profile x) and `b`
 * (profile y). Closed paths join their ends.
 */
function sweep(path: THREE.Vector3[], ns: THREE.Vector3[], bs: THREE.Vector3[], profile: Array<[number, number]>, closed: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const P = profile.length;
  for (let i = 0; i < path.length; i++) {
    for (const [x, y] of profile) {
      const p = path[i].clone().addScaledVector(ns[i], x).addScaledVector(bs[i], y);
      pos.push(p.x, p.y, p.z);
    }
  }
  const rows = closed ? path.length : path.length - 1;
  for (let i = 0; i < rows; i++) {
    const i2 = (i + 1) % path.length;
    for (let j = 0; j < P; j++) {
      const j2 = (j + 1) % P;
      const a = i * P + j;
      const b = i2 * P + j;
      const c = i2 * P + j2;
      const d = i * P + j2;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Rounded rectangle profile (x = thickness outward, y = width), centred on y. */
function bandProfile(thick: number, width: number, steps = 4): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const r = Math.min(thick * 0.5, width * 0.25);
  const corners: Array<[number, number, number]> = [
    [thick - r, width / 2 - r, 0],
    [r, width / 2 - r, Math.PI / 2],
    [r, -width / 2 + r, Math.PI],
    [thick - r, -width / 2 + r, (Math.PI * 3) / 2],
  ];
  for (const [cx, cy, a0] of corners)
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (k / steps) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  return pts;
}

/**
 * A band that hugs the body along a loop of (yaw, pitch) samples. Width runs along the surface
 * (up the meridian); thickness pushes outward.
 */
function surfaceBand(fit: Fit, samples: Array<[number, number]>, width: number, thick: number, lift: number, closed = true): THREE.BufferGeometry {
  const path: THREE.Vector3[] = [];
  const ns: THREE.Vector3[] = [];
  const bs: THREE.Vector3[] = [];
  for (const [yaw, pitch] of samples) {
    const n = fit.normal(yaw, pitch);
    path.push(fit.point(yaw, pitch).addScaledVector(n, lift));
    ns.push(n);
  }
  for (let i = 0; i < path.length; i++) {
    const a = path[(i - 1 + path.length) % path.length];
    const b = path[(i + 1) % path.length];
    const t = (closed || (i > 0 && i < path.length - 1) ? b.clone().sub(a) : i === 0 ? path[1].clone().sub(path[0]) : path[i].clone().sub(path[i - 1])).normalize();
    const up = new THREE.Vector3().crossVectors(t, ns[i]).normalize();
    if (up.y < 0) up.negate();
    bs.push(up);
  }
  return sweep(path, ns, bs, bandProfile(thick, width), closed);
}

/**
 * A domed patch lying on the body (eye patch, plates). `rx`, `ry` are half sizes along the
 * surface's sideways and upward directions; `bulge` raises the centre.
 */
function surfacePatch(fit: Fit, yaw: number, pitch: number, rx: number, ry: number, bulge: number, lift: number, rings = 10, segs = 32): THREE.BufferGeometry {
  const c = fit.point(yaw, pitch);
  const n = fit.normal(yaw, pitch);
  const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
  const up = new THREE.Vector3().crossVectors(n, side).normalize();
  const pos: number[] = [];
  const idx: number[] = [];
  const dir = new THREE.Vector3();
  const sp = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const r = i / rings;
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const q = c.clone().addScaledVector(side, Math.cos(a) * rx * r).addScaledVector(up, Math.sin(a) * ry * r);
      dir.copy(q).normalize();
      fit.surface(dir, sp);
      const h = lift + bulge * (1 - r * r);
      sp.addScaledVector(n, h);
      pos.push(sp.x, sp.y, sp.z);
      if (i === 0) break;
    }
  }
  // Fan for the centre, quads for the rings.
  for (let j = 0; j < segs; j++) idx.push(0, 1 + j, 1 + ((j + 1) % segs));
  for (let i = 1; i < rings; i++) {
    const s0 = 1 + (i - 1) * segs;
    const s1 = 1 + i * segs;
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      idx.push(s0 + j, s1 + j, s1 + j2, s0 + j, s1 + j2, s0 + j2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Orientation that maps local +Y to `up` and local +Z as close as possible to `forward`. */
function basis(up: THREE.Vector3, forward: THREE.Vector3): THREE.Quaternion {
  const y = up.clone().normalize();
  const x = new THREE.Vector3().crossVectors(y, forward).normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** A flat cloth strip hanging along -Y from the origin (tails), with per-vertex rest data. */
function ribbonStrip(width: number, length: number, segs = 12): { geo: THREE.BufferGeometry; rest: Float32Array; v: Float32Array } {
  const geo = new THREE.PlaneGeometry(width, length, 2, segs);
  geo.translate(0, -length / 2, 0);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const v = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const t = -p.getY(i) / length;
    v[i] = t;
    // Taper to a soft V at the end and a little twist.
    const x = p.getX(i) * (1 - 0.25 * t);
    const tipCut = t > 0.92 ? (Math.abs(p.getX(i)) / (width / 2)) * 0.06 * length : 0;
    p.setXYZ(i, x, p.getY(i) + tipCut, Math.sin(t * 2.2) * 0.012);
  }
  geo.computeVertexNormals();
  return { geo, rest: new Float32Array(p.array as Float32Array), v };
}

/** Animate ribbon tails: sway, flutter back while moving, lift in the air. */
function flutterRibbon(r: { geo: THREE.BufferGeometry; rest: Float32Array; v: Float32Array }, s: FruitAnimState, phase: number, strength = 1): void {
  const attr = r.geo.getAttribute('position') as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const back = 0.08 + s.move * 0.28 + s.air * 0.2;
  for (let i = 0; i < attr.count; i++) {
    const t = r.v[i];
    const w = t * t;
    const wave = Math.sin(s.time * (4 + s.move * 6) + phase - t * 4) * (0.025 + s.move * 0.04) * t;
    const o = i * 3;
    arr[o] = r.rest[o] + wave * 0.6 * strength;
    arr[o + 1] = r.rest[o + 1] + w * back * 0.35 * strength;
    // Local +Z points away from the body: tails stream outward and back.
    arr[o + 2] = r.rest[o + 2] + w * back * strength + wave * strength;
  }
  attr.needsUpdate = true;
  r.geo.computeVertexNormals();
}

/* ==================================================================== */
/* Shared materials                                                      */
/* ==================================================================== */

const mats = new Map<string, THREE.Material>();
function mat<T extends THREE.Material>(key: string, make: () => T): T {
  let m = mats.get(key) as T | undefined;
  if (!m) mats.set(key, (m = make()));
  return m;
}

const gold = () => royalGoldMaterial();
const cloth = (key: string, color: string, sheen: string, side: THREE.Side = THREE.FrontSide) =>
  mat(key, () => {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, sheen: 0.8, sheenRoughness: 0.45, sheenColor: sheen, side, envMapIntensity: 0.8 });
    applyRimLight(m, { color: sheen, power: 2.6, strength: 0.18 });
    return m;
  });
const glossyMat = (key: string, color: string, opts: THREE.MeshPhysicalMaterialParameters = {}) =>
  mat(key, () => {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1, ...opts });
    applyRimLight(m, { color: '#ffffff', power: 2.6, strength: 0.15 });
    return m;
  });
const silver = () =>
  mat('silver', () => new THREE.MeshPhysicalMaterial({ color: '#dfe6ee', metalness: 1, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.1, envMapIntensity: 1.6 }));
const pearl = () => mat('pearl', () => new THREE.MeshPhysicalMaterial({ color: '#fff8ee', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 1, sheenColor: '#ffd9f0', envMapIntensity: 1.6 }));

/**
 * Merge every mesh under `group` into one mesh per material (transforms baked, relative to the
 * group), keeping the group's own transform. Used for the static parts of each accessory so a
 * parrot or a hat costs a handful of draw calls instead of dozens.
 */
function collapse(group: THREE.Object3D): THREE.Group {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; shadow: boolean }>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let g = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld));
    g = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const mat = m.material as THREE.Material;
    const e = byMat.get(mat) ?? { geos: [], shadow: false };
    e.geos.push(g);
    e.shadow ||= m.castShadow;
    byMat.set(mat, e);
  });
  const out = new THREE.Group();
  out.position.copy(group.position);
  out.quaternion.copy(group.quaternion);
  out.scale.copy(group.scale);
  for (const [mat, e] of byMat) out.add(mesh(mergeGeometries(e.geos), mat, e.shadow));
  return out;
}

/** `collapse` for a group whose own transform is identity-relative: merged meshes in place. */
function collapseInPlace(group: THREE.Group): THREE.Group {
  const pos = group.position.clone();
  const quat = group.quaternion.clone();
  const scl = group.scale.clone();
  group.position.set(0, 0, 0);
  group.quaternion.identity();
  group.scale.set(1, 1, 1);
  const out = collapse(group);
  out.position.copy(pos);
  out.quaternion.copy(quat);
  out.scale.copy(scl);
  return out;
}

/** Merge a group's direct mesh children (not its sub-groups, which may be animated). */
function collapseChildren(group: THREE.Group): void {
  const meshes = group.children.filter((c) => (c as THREE.Mesh).isMesh);
  if (meshes.length < 2) return;
  const tmp = new THREE.Group();
  tmp.add(...meshes);
  group.add(collapse(tmp));
}

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = shadow;
  return m;
}

/** Crown wall with `spikes` rounded points (open band, no cap). */
function crownWall(radius: number, baseH: number, spikeH: number, spikes: number, pow: number, thick: number, flare = 0.12): THREE.BufferGeometry {
  const A = 96;
  const H = 6;
  const pos: number[] = [];
  const idx: number[] = [];
  const profile = (a: number) => Math.pow((Math.cos(spikes * a) + 1) / 2, pow);
  const ring = (rOff: number, flip: boolean) => {
    const start = pos.length / 3;
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2;
      const top = baseH + spikeH * profile(a);
      for (let j = 0; j <= H; j++) {
        const t = j / H;
        const r = (radius + rOff) * (1 + flare * t * (top / (baseH + spikeH)));
        pos.push(Math.sin(a) * r, t * top, Math.cos(a) * r);
      }
    }
    for (let i = 0; i < A; i++)
      for (let j = 0; j < H; j++) {
        const a = start + i * (H + 1) + j;
        const b = a + H + 1;
        if (flip) idx.push(a, a + 1, b, a + 1, b + 1, b);
        else idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    return start;
  };
  const o = ring(0, false);
  const n = ring(-thick, true);
  for (let i = 0; i < A; i++) {
    const o0 = o + i * (H + 1) + H;
    const o1 = o + (i + 1) * (H + 1) + H;
    const i0 = n + i * (H + 1) + H;
    const i1 = n + (i + 1) * (H + 1) + H;
    idx.push(o0, o1, i0, o1, i1, i0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ==================================================================== */
/* Hats                                                                  */
/* ==================================================================== */

function littleCrown(fit: Fit): Accessory {
  const g = new THREE.Group();
  const radius = 0.13;
  const baseH = 0.05;
  const spikeH = 0.085;
  const spikes = 4;
  const crown = new THREE.Group();
  crown.add(mesh(crownWall(radius, baseH, spikeH, spikes, 1.5, 0.014, 0.16), gold()));
  const band = mesh(new THREE.TorusGeometry(radius + 0.003, 0.013, 10, 48), gold());
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.008;
  crown.add(band);
  const ballGeo = new THREE.SphereGeometry(0.024, 16, 12);
  for (let k = 0; k < spikes; k++) {
    const a = (k / spikes) * Math.PI * 2;
    const r = radius * 1.16;
    const ball = mesh(ballGeo, pearl());
    ball.position.set(Math.sin(a) * r, baseH + spikeH + 0.016, Math.cos(a) * r);
    crown.add(ball);
  }
  // A heart-ish ruby on the front.
  const gem = mesh(new THREE.SphereGeometry(1, 20, 14), gemMaterial('#e8103a'), false);
  gem.scale.set(0.026, 0.03, 0.013);
  gem.position.set(0, baseH * 0.62, radius * 1.05);
  crown.add(gem);
  // Worn jauntily on one side of the head, tilted by the surface itself.
  const yaw = -0.7;
  const pitch = 1.18;
  const p = fit.point(yaw, pitch);
  const n = fit.normal(yaw, pitch);
  const up = n.clone().lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize();
  crown.position.copy(p).addScaledVector(up, -0.02);
  crown.quaternion.copy(basis(up, new THREE.Vector3(0, 0, 1)));
  crown.scale.setScalar(1.45);
  g.add(collapseInPlace(crown));
  return { object: g, hidesKingCrown: true };
}

function laurel(fit: Fit): Accessory {
  const pitch = 0.76;
  const leaves: THREE.BufferGeometry[] = [];
  const stems: THREE.BufferGeometry[] = [];
  const leafBase = leafGeometry(0.19, 0.085, 0.03);
  for (const side of [-1, 1] as const) {
    // A branch from the back of the head round to the front, leaving a gap over the forehead.
    const pts: THREE.Vector3[] = [];
    const N = 22;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const yaw = side * lerp(Math.PI - 0.12, 0.3, t);
      const pt = pitch + Math.sin(t * Math.PI) * 0.04 - t * 0.03;
      pts.push(fit.out(yaw, pt, 0.012));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    stems.push(taperedTube(curve, 40, 6, (t) => lerp(0.009, 0.005, t), true));
    const LEAVES = 8;
    for (let i = 0; i < LEAVES; i++) {
      const t = (i + 0.6) / (LEAVES + 0.4);
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const n = p.clone().normalize();
      for (const flip of [-1, 1]) {
        const up = new THREE.Vector3().crossVectors(n, tan).normalize().multiplyScalar(flip * side);
        const dir = tan.clone().multiplyScalar(0.8).addScaledVector(up, 0.75).normalize();
        const y = n.clone().addScaledVector(dir, -n.dot(dir)).normalize();
        const z = new THREE.Vector3().crossVectors(dir, y).normalize();
        const s = lerp(0.75, 1.1, t) * (flip > 0 ? 1 : 0.9);
        const m = new THREE.Matrix4().makeBasis(dir, y, z).scale(new THREE.Vector3(s, s, s)).setPosition(p);
        leaves.push(leafBase.clone().applyMatrix4(m));
      }
    }
  }
  const g = new THREE.Group();
  const leafMat = mat('gold-leaf', () => {
    const m = royalGoldMaterial().clone();
    m.side = THREE.DoubleSide;
    m.roughness = 0.3;
    return m;
  });
  g.add(mesh(mergeGeometries(leaves), leafMat), mesh(mergeGeometries(stems), gold()));
  // Two gold berries where the branches meet at the back.
  const berryGeo = new THREE.SphereGeometry(0.02, 14, 10);
  for (const s of [-1, 1]) {
    const b = mesh(berryGeo, gold());
    b.position.copy(fit.out(Math.PI + s * 0.05, pitch + 0.02, 0.03));
    g.add(b);
  }
  return { object: collapseInPlace(g), hidesKingCrown: true };
}

function royalCrownCosmetic(fit: Fit): Accessory {
  const crown = royalCrown();
  const violet = mat('violet-velvet', () => new THREE.MeshPhysicalMaterial({ color: '#5b1fa8', roughness: 0.58, sheen: 1, sheenRoughness: 0.4, sheenColor: '#c69bff' }));
  crown.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mm = m.material as THREE.MeshPhysicalMaterial;
    if (mm.sheen > 0) m.material = violet;
    else if (mm.color && mm !== royalGoldMaterial()) {
      // Gems: amethyst, pearl and sapphire instead of the King's ruby/emerald/sapphire.
      const hex = mm.color.getHexString();
      m.material = hex === 'e8103a' ? gemMaterial('#9b4de8') : hex === '1f9e4a' ? pearl() : gemMaterial('#5a7dff');
    }
  });
  const holder = new THREE.Group();
  const anchor = fit.design.top?.anchor ?? fit.point(0, Math.PI / 2 - 0.001);
  holder.position.copy(anchor).add(new THREE.Vector3(0, -0.06, 0));
  crown.rotation.set(-0.08, 0, -0.1);
  crown.scale.setScalar(0.96);
  holder.add(crown);
  return { object: holder, hidesTop: true };
}

function ninjaBand(fit: Fit): Accessory {
  const g = new THREE.Group();
  const red = cloth('ninja-red', '#d8283c', '#ff8a8a', THREE.DoubleSide);
  const pitch = 0.76;
  const samples: Array<[number, number]> = [];
  for (let i = 0; i < 72; i++) samples.push([(i / 72) * Math.PI * 2, pitch - 0.03 * Math.cos((i / 72) * Math.PI * 2)]);
  g.add(mesh(surfaceBand(fit, samples, 0.1, 0.024, 0.004), red));

  // Silver plate with an engraved leaf on the forehead.
  const p = fit.point(0, pitch - 0.03);
  const n = fit.normal(0, pitch - 0.03);
  const shape = new THREE.Shape();
  const w = 0.15;
  const h = 0.078;
  const r = 0.02;
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const plateGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3, curveSegments: 6 });
  const plate = mesh(plateGeo, silver());
  // Bend the flat plate a little to follow the forehead.
  const pp = plateGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) pp.setZ(i, pp.getZ(i) - (pp.getX(i) * pp.getX(i)) * 1.6);
  plateGeo.computeVertexNormals();
  const leaf = new THREE.Shape();
  leaf.moveTo(-0.032, -0.006);
  leaf.quadraticCurveTo(-0.004, 0.03, 0.03, 0.012);
  leaf.quadraticCurveTo(0.006, -0.022, -0.032, -0.006);
  const leafMesh = mesh(new THREE.ExtrudeGeometry(leaf, { depth: 0.003, bevelEnabled: false }), mat('steel-dark', () => new THREE.MeshPhysicalMaterial({ color: '#7d8894', metalness: 1, roughness: 0.35 })), false);
  leafMesh.position.z = 0.0125;
  const plateGroup = new THREE.Group();
  plateGroup.add(plate, leafMesh);
  plateGroup.position.copy(p).addScaledVector(n, 0.03);
  // The plate's face is +Z: aim it along the forehead normal.
  plateGroup.lookAt(plateGroup.position.clone().add(n));
  g.add(plateGroup);

  // Knot and two tails at the back.
  const kp = fit.out(Math.PI, pitch - 0.02, 0.02);
  const kn = fit.normal(Math.PI, pitch - 0.02);
  const knot = mesh(new THREE.SphereGeometry(0.048, 16, 12), red);
  knot.scale.set(1.25, 0.85, 0.7);
  knot.position.copy(kp);
  g.add(knot);
  const staticPart = collapseInPlace(g);
  g.clear();
  g.add(staticPart);
  const tails: Array<ReturnType<typeof ribbonStrip>> = [];
  [-1, 1].forEach((s, i) => {
    const rib = ribbonStrip(0.07, i === 0 ? 0.46 : 0.38);
    tails.push(rib);
    const t = mesh(rib.geo, red);
    const pivot = new THREE.Group();
    pivot.position.copy(kp).addScaledVector(kn, 0.01);
    // Drape down the back of the head (along the surface), slightly splayed.
    pivot.lookAt(pivot.position.clone().add(kn));
    pivot.rotateX(-0.12);
    pivot.rotateZ(s * 0.14);
    pivot.add(t);
    g.add(pivot);
  });
  return {
    object: g,
    animate: (s) => tails.forEach((r, i) => flutterRibbon(r, s, i * 1.7)),
  };
}

function pirateHat(fit: Fit): Accessory {
  const g = new THREE.Group();
  const felt = mat('pirate-felt', () => {
    const m = new THREE.MeshPhysicalMaterial({ color: '#2b2134', roughness: 0.78, sheen: 0.6, sheenColor: '#8a6fb0', sheenRoughness: 0.5, side: THREE.DoubleSide });
    applyRimLight(m, { color: '#b79ad6', power: 2.4, strength: 0.22 });
    return m;
  });
  const top = fit.ring(1.0);
  const R = top.radius;
  const hat = new THREE.Group();
  // Crown of the hat: a soft dome.
  const dome = mesh(new THREE.SphereGeometry(R * 1.04, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), felt);
  dome.scale.y = 0.78;
  hat.add(dome);
  // Brim folded up on three sides (tricorn): radius and lift vary with cos(3a).
  const A = 120;
  const T = 8;
  const inner = R * 0.96;
  const outer = R * 1.62;
  const height = R * 0.62;
  const pos: number[] = [];
  const idx: number[] = [];
  const edge: THREE.Vector3[] = [];
  for (let i = 0; i <= A; i++) {
    const a = (i / A) * Math.PI * 2;
    const c3 = Math.cos(3 * a); // a = 0 is the front point
    const rOut = outer * (1 + 0.16 * c3);
    for (let j = 0; j <= T; j++) {
      const t = j / T;
      const r = lerp(inner, rOut, t);
      const lift = Math.pow(t, 1.6) * height * (0.92 - 0.38 * c3) - 0.01;
      pos.push(Math.sin(a) * r, lift, Math.cos(a) * r);
      if (j === T && i < A) edge.push(new THREE.Vector3(Math.sin(a) * r, lift, Math.cos(a) * r));
    }
  }
  for (let i = 0; i < A; i++)
    for (let j = 0; j < T; j++) {
      const a = i * (T + 1) + j;
      const b = a + T + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const brimGeo = new THREE.BufferGeometry();
  brimGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  brimGeo.setIndex(idx);
  brimGeo.computeVertexNormals();
  hat.add(mesh(brimGeo, felt));
  // Gold trim along the brim edge.
  const trimCurve = new THREE.CatmullRomCurve3(edge, true);
  hat.add(mesh(new THREE.TubeGeometry(trimCurve, 180, 0.014, 8, true), gold()));
  // Gold band round the dome.
  const band = mesh(new THREE.TorusGeometry(R * 1.02, 0.016, 8, 64), gold());
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.02;
  hat.add(band);
  // Front emblem: a small gold doubloon with a white star.
  const coin = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.014, 28), gold());
  coin.rotation.x = Math.PI / 2;
  const emblem = new THREE.Group();
  emblem.add(coin);
  const starShape = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + Math.PI / 2;
    const rr = k % 2 ? 0.014 : 0.032;
    if (k === 0) starShape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else starShape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const star = mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.004, bevelEnabled: false }), glossyMat('ivory', '#fff6e0'), false);
  star.position.z = 0.007;
  emblem.add(star);
  emblem.position.set(0, R * 0.42, R * 0.98);
  emblem.rotation.x = -0.35;
  hat.add(emblem);
  // A feather plume sweeping back from the left side.
  const plumeMat = mat('plume', () => {
    const m = new THREE.MeshPhysicalMaterial({ color: '#e8303d', roughness: 0.5, sheen: 1, sheenColor: '#ffd0d6', side: THREE.DoubleSide });
    return m;
  });
  const plume = mesh(leafGeometry(0.42, 0.13, 0.12), plumeMat);
  plume.position.set(R * 0.7, R * 0.3, -R * 0.1);
  plume.rotation.set(0.2, Math.PI * 0.78, 0.75);
  hat.add(plume);
  const plume2 = mesh(leafGeometry(0.3, 0.09, 0.1), glossyMat('plume-white', '#fff4ea', { roughness: 0.55, clearcoat: 0.2, side: THREE.DoubleSide }));
  plume2.position.set(R * 0.72, R * 0.34, -R * 0.06);
  plume2.rotation.set(0.35, Math.PI * 0.72, 0.95);
  hat.add(plume2);

  hat.position.copy(top.center).addScaledVector(top.up, -0.01);
  hat.quaternion.copy(basis(top.up, new THREE.Vector3(0, 0, 1)));
  hat.rotateZ(-0.08);
  g.add(collapseInPlace(hat));
  return { object: g, hidesTop: true };
}

/* ==================================================================== */
/* Faces                                                                 */
/* ==================================================================== */

function eyePatch(fit: Fit): Accessory {
  const side = 1 as const;
  const e = fit.design.eye;
  const yaw = side * e.yaw;
  const pitch = e.pitch;
  const leather = glossyMat('patch', '#1b1520', { roughness: 0.45, clearcoat: 0.6 });
  const g = new THREE.Group();
  g.add(mesh(surfacePatch(fit, yaw, pitch + 0.02, e.radius * 1.02, e.radius * 0.92, 0.05, 0.01), leather));
  // Strap: from the patch's outer side round the back, and up over the brow to the top.
  /** A thin strap following the surface along (yaw, pitch)(t). */
  const strap = (via: (t: number) => [number, number]) => {
    const pts: THREE.Vector3[] = [];
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const [yw, pt] = via(i / N);
      pts.push(fit.out(yw, pt, 0.008));
    }
    return taperedTube(new THREE.CatmullRomCurve3(pts), 60, 6, () => 0.012, false);
  };
  // Outer side of the patch round to the back; inner corner up over the brow, over the top.
  const s1 = strap((t) => [side * lerp(e.yaw + e.radius * 1.6, Math.PI, t), pitch + 0.08 + t * 0.28]);
  const s2 = strap((t) => [side * lerp(e.yaw - e.radius * 0.3, -0.25, t), lerp(pitch + e.radius * 1.4, 1.35, t)]);
  const s3 = strap((t) => [lerp(-0.25 * side, side * (Math.PI - 0.6), t), lerp(1.35, pitch + 0.36, t)]);
  g.add(mesh(mergeGeometries([s1, s2, s3]), leather));
  return { object: collapseInPlace(g), hidesEye: side };
}

function monocle(fit: Fit): Accessory {
  const eye = fit.ch.eyePlacement.find((x) => x.side === -1)!;
  const g = new THREE.Group();
  const holder = new THREE.Group();
  const R = eye.radius * 1.06;
  const ring = mesh(new THREE.TorusGeometry(R, 0.017, 12, 48), gold());
  const glass = mesh(
    new THREE.CircleGeometry(R * 0.98, 40),
    mat('monocle-glass', () => new THREE.MeshPhysicalMaterial({ color: '#dff3ff', roughness: 0.02, metalness: 0, transparent: true, opacity: 0.22, specularIntensity: 1, envMapIntensity: 2.2, depthWrite: false })),
    false,
  );
  holder.add(ring, glass);
  holder.position.copy(eye.position).addScaledVector(eye.look, eye.radius * 0.86);
  holder.lookAt(holder.position.clone().add(eye.look));
  g.add(holder);
  // Chain from the rim down to the side of the body.
  const start = holder.localToWorld(new THREE.Vector3(-R * 0.75, -R * 0.65, 0));
  const yawEnd = -1.25;
  const end = fit.out(yawEnd, -0.25, 0.015);
  const mid = start.clone().lerp(end, 0.5);
  const midDir = mid.clone().normalize();
  const sp = fit.surface(midDir, new THREE.Vector3());
  const midOut = sp.addScaledVector(midDir, 0.05).add(new THREE.Vector3(0, -0.06, 0));
  const chain = mesh(taperedTube(new THREE.CatmullRomCurve3([start, midOut, end]), 40, 6, () => 0.006, false), gold());
  g.add(chain);
  return { object: collapseInPlace(g) };
}

/* ==================================================================== */
/* Outfits                                                               */
/* ==================================================================== */

function royalCape(fit: Fit): Accessory {
  const d = fit.design;
  const surface = d.surface;
  const groundY = -d.bodyY - d.hipY + 0.26;
  const NU = 26;
  const NV = 12;
  const SPAN = 1.12;
  const shoulderPitch = 0.26;
  const pos: number[] = [];
  const param: number[] = [];
  const idx: number[] = [];
  const top: THREE.Vector3[] = [];
  const tmp = new THREE.Vector3();
  const radiusAt = (yaw: number, y: number) => {
    let best = 0;
    for (let k = -8; k <= 8; k++) {
      surface(dirFromAngles(yaw, (k / 8) * 1.4), tmp);
      if (Math.abs(tmp.y - y) < 0.09) best = Math.max(best, Math.hypot(tmp.x, tmp.z));
    }
    return best;
  };
  const p = new THREE.Vector3();
  for (let i = 0; i <= NU; i++) {
    const a = -SPAN + (2 * SPAN * i) / NU;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      const yaw = Math.PI + a * (0.76 + 0.24 * v);
      fit.point(yaw, shoulderPitch, p);
      const y0 = p.y + 0.02;
      const r0 = Math.hypot(p.x, p.z) + 0.03;
      const y = lerp(y0, groundY, v);
      const folds = Math.sin(a * 7) * 0.04 * smoothstep(0.05, 1, v);
      const r = Math.max(r0 + v * 0.1 + Math.sin(v * Math.PI) * 0.03, radiusAt(yaw, y) + 0.06) + folds;
      p.set(Math.sin(yaw) * r, y, Math.cos(yaw) * r);
      pos.push(p.x, p.y, p.z);
      param.push(v, a);
      if (j === 0) top.push(p.clone().add(new THREE.Vector3(0, 0.02, 0)));
    }
  }
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const velvet = mat('cape-violet', () => {
    const m = new THREE.MeshPhysicalMaterial({ color: '#5a1272', roughness: 0.55, sheen: 0.7, sheenRoughness: 0.45, sheenColor: '#a873e0', side: THREE.DoubleSide, envMapIntensity: 0.7 });
    applyRimLight(m, { color: '#b77cf0', power: 2.4, strength: 0.15 });
    return m;
  });
  const fur = mat('ermine', () => new THREE.MeshPhysicalMaterial({ color: '#fff6e8', roughness: 0.85, sheen: 1, sheenRoughness: 0.6, sheenColor: '#ffffff' }));
  const g = new THREE.Group();
  const trim = new THREE.Group();
  const collar = mesh(taperedTube(new THREE.CatmullRomCurve3(top), 60, 10, () => 0.05, false), fur);
  trim.add(collar);
  // Ermine spots and gold clasps at the collar ends.
  const spotGeo = new THREE.SphereGeometry(0.012, 8, 6);
  const spotMat = glossyMat('ermine-spot', '#1a1418', { roughness: 0.5 });
  for (let k = 1; k < top.length - 1; k += 3) {
    const s = mesh(spotGeo, spotMat, false);
    s.position.copy(top[k]).multiplyScalar(1.09).add(new THREE.Vector3(0, 0.02, 0));
    trim.add(s);
  }
  for (const end of [top[0], top[top.length - 1]]) {
    const clasp = mesh(new THREE.SphereGeometry(0.035, 16, 12), gold());
    clasp.position.copy(end).multiplyScalar(1.04);
    trim.add(clasp);
    const gem = mesh(new THREE.SphereGeometry(0.016, 12, 10), gemMaterial('#9b4de8'), false);
    gem.position.copy(end).multiplyScalar(1.1);
    trim.add(gem);
  }
  g.add(mesh(geo, velvet), collapseInPlace(trim));
  const rest = new Float32Array(pos);
  const back = new THREE.Vector3(0, 0.3, -1).normalize();
  return {
    object: g,
    replacesCape: true,
    animate: (s) => {
      const attr = geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const flutter = 0.03 + s.move * 0.17 + s.air * 0.08;
      for (let i = 0; i < attr.count; i++) {
        const v = param[i * 2];
        const a = param[i * 2 + 1];
        const w = Math.pow(v, 1.4);
        const wave = Math.sin(s.time * (3 + s.move * 4) + a * 2.4 - v * 3.2) * 0.03 * (0.4 + s.move) * v;
        const k = flutter * w;
        const o = i * 3;
        arr[o] = rest[o] + back.x * k - Math.sin(a) * wave;
        arr[o + 1] = rest[o + 1] + back.y * k + s.air * 0.12 * w;
        arr[o + 2] = rest[o + 2] + back.z * k - Math.cos(a) * wave;
      }
      attr.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}

function ninjaSash(fit: Fit): Accessory {
  const g = new THREE.Group();
  const charcoal = cloth('sash-charcoal', '#2c2836', '#8b86a8', THREE.DoubleSide);
  const red = cloth('ninja-red', '#d8283c', '#ff8a8a', THREE.DoubleSide);
  const pitch = -0.44;
  const ring: Array<[number, number]> = [];
  const edgeA: Array<[number, number]> = [];
  const edgeB: Array<[number, number]> = [];
  for (let i = 0; i < 72; i++) {
    const yaw = (i / 72) * Math.PI * 2;
    const pt = pitch + 0.06 * Math.cos(yaw - Math.PI * 0.8);
    ring.push([yaw, pt]);
    edgeA.push([yaw, pt + 0.11]);
    edgeB.push([yaw, pt - 0.11]);
  }
  g.add(mesh(surfaceBand(fit, ring, 0.13, 0.02, 0.006), charcoal));
  g.add(mesh(surfaceBand(fit, edgeA, 0.022, 0.024, 0.006), red));
  g.add(mesh(surfaceBand(fit, edgeB, 0.022, 0.024, 0.006), red));
  // Bow at the back-left: two loops and two tails.
  const ky = Math.PI * 0.8;
  const kp = fit.out(ky, pitch + 0.06 * Math.cos(ky - Math.PI * 0.8), 0.03);
  const kn = fit.normal(ky, pitch);
  const bow = new THREE.Group();
  bow.position.copy(kp);
  bow.lookAt(kp.clone().add(kn));
  const knot = mesh(new THREE.SphereGeometry(0.038, 16, 12), charcoal);
  knot.scale.set(1, 0.9, 0.7);
  bow.add(knot);
  for (const s of [-1, 1]) {
    const loop = mesh(new THREE.TorusGeometry(0.05, 0.018, 10, 24), charcoal);
    loop.scale.set(1.25, 0.75, 0.6);
    loop.position.set(s * 0.065, 0.01, 0);
    loop.rotation.z = s * 0.25;
    bow.add(loop);
  }
  g.add(bow);
  const staticPart = collapseInPlace(g);
  g.clear();
  g.add(staticPart);
  const tails: Array<ReturnType<typeof ribbonStrip>> = [];
  [-1, 1].forEach((s, i) => {
    const rib = ribbonStrip(0.075, i === 0 ? 0.24 : 0.19);
    tails.push(rib);
    const pivot = new THREE.Group();
    pivot.position.copy(kp);
    // Below the waist the body curves inward: hang straight down, facing outward.
    pivot.lookAt(kp.clone().add(kn.clone().setY(0).normalize()));
    pivot.rotateZ(s * 0.22);
    pivot.add(mesh(rib.geo, charcoal));
    g.add(pivot);
  });
  // On the King the sash replaces the cape (it would be hidden under it otherwise).
  return { object: g, replacesCape: true, animate: (s) => tails.forEach((r, i) => flutterRibbon(r, s, 2 + i * 1.3, 0.7)) };
}

function parrot(fit: Fit): Accessory {
  const red = glossyMat('parrot-red', '#e3263b');
  const blue = glossyMat('parrot-blue', '#2a62d6');
  const yellow = glossyMat('parrot-yellow', '#ffcd2e');
  const white = glossyMat('parrot-white', '#fff7ee', { roughness: 0.4 });
  const beakMat = glossyMat('parrot-beak', '#f3dcb0', { roughness: 0.3 });
  const dark = glossyMat('parrot-dark', '#1a1216', { roughness: 0.15 });
  const feet = glossyMat('parrot-feet', '#9c8a8f', { roughness: 0.5 });

  const bird = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(1, 28, 20), red);
  body.scale.set(0.075, 0.1, 0.08);
  body.position.set(0, 0.1, 0);
  body.rotation.x = 0.25;
  bird.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.2, 0.025);
  const skull = mesh(new THREE.SphereGeometry(0.07, 26, 18), red);
  head.add(skull);
  for (const s of [-1, 1]) {
    const cheek = mesh(new THREE.SphereGeometry(0.034, 16, 12), white, false);
    cheek.position.set(s * 0.045, 0.005, 0.03);
    cheek.scale.set(0.6, 1, 1);
    head.add(cheek);
    const eye = mesh(new THREE.SphereGeometry(0.014, 12, 10), dark, false);
    eye.position.set(s * 0.055, 0.012, 0.038);
    head.add(eye);
    const glint = mesh(new THREE.SphereGeometry(0.005, 8, 6), white, false);
    glint.position.set(s * 0.06, 0.018, 0.048);
    head.add(glint);
  }
  // Hooked beak: an upper curved cone and a small lower jaw.
  const beakCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.005, 0.05), new THREE.Vector3(0, 0.0, 0.09), new THREE.Vector3(0, -0.035, 0.105)]);
  head.add(mesh(taperedTube(beakCurve, 16, 12, (t) => lerp(0.03, 0.004, t)), beakMat));
  const jaw = mesh(new THREE.SphereGeometry(0.02, 12, 10), dark);
  jaw.position.set(0, -0.022, 0.065);
  jaw.scale.set(0.9, 0.6, 1);
  head.add(jaw);
  bird.add(head);
  // Wings: blue with a yellow shoulder.
  const wings: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.position.set(s * 0.066, 0.14, -0.005);
    const wing = mesh(new THREE.SphereGeometry(1, 20, 14), blue);
    wing.scale.set(0.022, 0.085, 0.06);
    wing.position.set(0, -0.05, -0.01);
    wing.rotation.x = 0.35;
    const shoulder = mesh(new THREE.SphereGeometry(1, 16, 12), yellow);
    shoulder.scale.set(0.024, 0.035, 0.045);
    shoulder.position.set(0, -0.005, 0.005);
    w.add(wing, shoulder);
    wings.push(w);
    bird.add(w);
  }
  // Long tail feathers.
  const tailGeo = leafGeometry(0.2, 0.05, 0.02);
  [
    [red, 0, 0.2],
    [blue, -0.03, 0.16],
    [blue, 0.03, 0.16],
  ].forEach(([m, x, len]) => {
    const t = mesh(tailGeo, m as THREE.Material);
    t.scale.setScalar((len as number) / 0.2);
    t.position.set(x as number, 0.05, -0.06);
    t.rotation.set(0, Math.PI / 2, -2.0);
    bird.add(t);
  });
  for (const s of [-1, 1]) {
    const f = mesh(new THREE.CapsuleGeometry(0.009, 0.03, 4, 8), feet, false);
    f.position.set(s * 0.025, 0.012, 0.01);
    f.rotation.x = Math.PI / 2;
    bird.add(f);
  }
  // Static parts merged per material: head, each wing, the body with tail and feet.
  collapseChildren(head);
  wings.forEach(collapseChildren);
  collapseChildren(bird);
  // Perch on the left shoulder (viewer's right), upright, facing forward.
  const yaw = 1.0;
  const pitch = 0.68;
  const p = fit.point(yaw, pitch);
  const n = fit.normal(yaw, pitch);
  const holder = new THREE.Group();
  holder.position.copy(p).addScaledVector(n, -0.005);
  holder.quaternion.copy(basis(n.clone().lerp(new THREE.Vector3(0, 1, 0), 0.75).normalize(), new THREE.Vector3(0.25, 0, 1)));
  holder.scale.setScalar(1.5);
  holder.add(bird);
  let flapT = -1;
  let nextFlap = 2.5;
  return {
    object: holder,
    animate: (s) => {
      // Bob with the step, look around, an occasional happy flap (more when jumping).
      head.rotation.y = Math.sin(s.time * 0.9) * 0.5 + Math.sin(s.time * 2.3) * 0.1;
      head.rotation.x = Math.sin(s.time * 1.7) * 0.08 - s.move * 0.1;
      bird.position.y = (s.squash - 1) * -0.05;
      bird.rotation.x = s.move * 0.18;
      nextFlap -= s.dt;
      if (flapT < 0 && (nextFlap <= 0 || s.air > 0.5)) {
        flapT = 0;
        nextFlap = 3 + Math.random() * 4;
      }
      let flap = 0;
      if (flapT >= 0) {
        flapT += s.dt / 0.7;
        flap = Math.sin(flapT * Math.PI * 4) * Math.sin(Math.min(1, flapT) * Math.PI);
        if (flapT >= 1) flapT = -1;
      }
      wings.forEach((w, i) => (w.rotation.z = (i === 0 ? -1 : 1) * (0.05 + Math.max(0, flap) * 0.9)));
    },
  };
}

function goldenWings(fit: Fit): Accessory {
  const featherMat = mat('wing-gold', () => {
    return new THREE.MeshPhysicalMaterial({ color: '#f2a91c', metalness: 1, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 1.25, side: THREE.DoubleSide });
  });
  const pitch = 0.42;
  const p = fit.point(Math.PI, pitch);
  const n = fit.normal(Math.PI, pitch);
  const root = new THREE.Group();
  root.position.copy(p).addScaledVector(n, 0.03);
  const wings: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(s * 0.07, 0, 0);
    const feathers: THREE.BufferGeometry[] = [];
    // Leaf geometry grows along +X with its face in XZ; turn the face to XY (facing back),
    // then fan the feathers upward from the root, longest at the top.
    const add = (len: number, width: number, angle: number, z: number) => {
      const g = leafGeometry(len, width, 0.04);
      g.rotateX(Math.PI / 2);
      g.rotateZ(angle);
      g.translate(0, 0, z);
      if (s < 0) g.scale(-1, 1, 1);
      feathers.push(g.toNonIndexed());
    };
    const primaries = 6;
    for (let k = 0; k < primaries; k++) {
      const t = k / (primaries - 1);
      add(lerp(0.6, 0.3, t), lerp(0.14, 0.11, t), lerp(1.2, -0.25, t), -0.004 * k);
    }
    for (let k = 0; k < 4; k++) add(0.22, 0.12, lerp(0.85, -0.1, k / 3), 0.012);
    for (let k = 0; k < 3; k++) add(0.12, 0.1, lerp(0.7, 0.1, k / 2), 0.022);
    wing.add(mesh(mergeGeometries(feathers), featherMat));
    wings.push(wing);
    root.add(wing);
  }
  // Face backwards: local +Z (the feathers' front) looks away from the body.
  root.lookAt(root.position.clone().add(n.clone().setY(0).normalize()));
  return {
    object: root,
    animate: (s) => {
      const speed = 2.4 + s.move * 6 + s.air * 7;
      const amp = 0.14 + s.move * 0.3 + s.air * 0.4;
      const f = Math.sin(s.time * speed) * amp;
      // Sweep slightly back, flap around the vertical axis.
      // Positive local +Z is away from the body: both wings sweep back from the root.
      wings.forEach((w, i) => (w.rotation.y = (i === 0 ? -1 : 1) * (-0.45 + f)));
    },
  };
}

/* ==================================================================== */
/* Registry                                                              */
/* ==================================================================== */

export const ACCESSORY_BUILDERS: Record<string, (fit: Fit) => Accessory> = {
  'head-little-crown': littleCrown,
  'head-laurel': laurel,
  'head-royal-crown': royalCrownCosmetic,
  'head-ninja-band': ninjaBand,
  'head-pirate-hat': pirateHat,
  'face-eye-patch': eyePatch,
  'face-monocle': monocle,
  'outfit-royal-cape': royalCape,
  'outfit-ninja-sash': ninjaSash,
  'outfit-parrot': parrot,
  'outfit-golden-wings': goldenWings,
};

