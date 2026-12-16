import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm3 } from './noise';

export { mergeGeometries };

/** Tube along a curve whose radius varies along its length (trunks, stems, rails). */
export function taperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  segments: number,
  radialSegments: number,
  radiusAt: (t: number) => number,
  capEnd = true,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, p);
    const r = radiusAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegments; j++) {
      const a = (j / radialSegments) * Math.PI * 2;
      const s = Math.sin(a);
      const c = -Math.cos(a);
      n.set(c * N.x + s * B.x, c * N.y + s * B.y, c * N.z + s * B.z).normalize();
      positions.push(p.x + r * n.x, p.y + r * n.y, p.z + r * n.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(j / radialSegments, t);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  if (capEnd) {
    // Rounded-ish end cap: a small fan at the tip.
    const tip = curve.getPointAt(1);
    const tan = curve.getTangentAt(1);
    const centerIndex = positions.length / 3;
    positions.push(tip.x + tan.x * radiusAt(1) * 0.6, tip.y + tan.y * radiusAt(1) * 0.6, tip.z + tan.z * radiusAt(1) * 0.6);
    normals.push(tan.x, tan.y, tan.z);
    uvs.push(0.5, 1);
    const last = segments * (radialSegments + 1);
    for (let j = 0; j < radialSegments; j++) indices.push(last + j, centerIndex, last + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/** Organic blob: icosphere with low-frequency noise displacement and smooth normals. */
export function lumpySphere(radius: number, detail: number, seed: number, amount = 0.18, freq = 1.6): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(radius, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const d = v.clone().normalize();
    const n = fbm3(d.x * freq + seed, d.y * freq + seed * 0.37, d.z * freq - seed * 0.71, 3) - 0.5;
    v.multiplyScalar(1 + n * amount * 2);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Ensure a geometry has exactly position/normal/color/aWind so any two prepared
 * geometries can be merged. `aWind` (foliage sway weight) defaults to 0.
 */
export function prepForMerge(
  geometry: THREE.BufferGeometry,
  colorAt: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void,
  windAt?: (p: THREE.Vector3) => number,
): THREE.BufferGeometry {
  let g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const wind = new Float32Array(pos.count);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    colorAt(p, n, c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    if (windAt) wind[i] = windAt(p);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aWind', new THREE.BufferAttribute(wind, 1));
  g = mergeVertices(g);
  return g;
}

/** Linear-space colour helper from hex. */
export const col = (hex: THREE.ColorRepresentation): THREE.Color => new THREE.Color(hex);

/** Squashed sphere with a flattened base — used for rocks resting on the ground. */
export function flattenBase(geometry: THREE.BufferGeometry, cutoff: number): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < cutoff) pos.setY(i, cutoff + (y - cutoff) * 0.15);
  }
  geometry.computeVertexNormals();
  return geometry;
}
