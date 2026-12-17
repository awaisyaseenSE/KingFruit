import * as THREE from 'three';

/**
 * Leaf and blade geometry shared by fruit characters and collectibles.
 * Leaves grow along +X from the origin; their face is roughly the XZ plane.
 */

/** Almond leaf: grid along its length, folded along the midrib and gently curled (the cherry's leaf). */
export function leafGeometry(length: number, width: number, curl = 0.06): THREE.BufferGeometry {
  const nu = 16;
  const nv = 8;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const half = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.05)), 0.85) * width * 0.5 * (1 - 0.25 * u);
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * 2 - 1;
      const x = u * length;
      const z = v * half;
      const y = Math.abs(v) * half * 0.45 - u * u * curl + Math.sin(u * Math.PI) * 0.04;
      pos.push(x, y, z);
      uvs.push(v * 0.5 + 0.5, u);
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j;
      const b = a + nv + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Long pointed blade (pineapple crown, strawberry sepals) with a V-fold and a bend.
 * `bend` curves the blade downward along its length (radians at the tip); colours run
 * from `base` to `tip` as vertex colours.
 */
export function bladeGeometry(
  length: number,
  width: number,
  bend: number,
  base: THREE.ColorRepresentation,
  tip: THREE.ColorRepresentation,
  segments = 10,
): THREE.BufferGeometry {
  const nv = 4;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const cb = new THREE.Color(base);
  const ct = new THREE.Color(tip);
  const c = new THREE.Color();
  let x = 0;
  let y = 0;
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = bend * u * u;
    if (i > 0) {
      const step = length / segments;
      x += Math.cos(ang) * step;
      y -= Math.sin(ang) * step;
    }
    const half = width * 0.5 * Math.pow(1 - u, 0.75) * (0.55 + 0.45 * Math.sin(Math.min(1, u * 3) * Math.PI * 0.5));
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * 2 - 1;
      // V-fold: edges raised relative to the midrib.
      const fold = Math.abs(v) * half * 0.55;
      pos.push(x - Math.sin(ang) * fold, y + Math.cos(ang) * fold, v * half);
      c.copy(cb).lerp(ct, Math.pow(u, 0.8)).multiplyScalar(1 - Math.abs(v) * 0.12);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j;
      const b = a + nv + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
