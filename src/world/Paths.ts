import * as THREE from 'three';
import { cobbleTextures } from '../materials/Textures';
import { noise2 } from '../utils/noise';
import { smoothstep } from '../utils/math';
import { PATH_CURVES, WORLD, terrainHeight } from './WorldLayout';

/**
 * Cobblestone paths (terrain-conforming ribbons) and the circular royal plaza.
 * Edges fade through vertex alpha so the paving melts into the meadow.
 */

const TEX_METRES = 3.2; // world metres covered by one texture tile
const ACROSS = [0, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 1];

function pathMaterial(): THREE.MeshStandardMaterial {
  const { map, bump } = cobbleTextures();
  return new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: 3,
    vertexColors: true,
    transparent: true,
    roughness: 0.82,
    envMapIntensity: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** Metres of edge fade at the outer start (t=0) and inner end (t=1) of each path. */
const END_FADES: Record<string, [number, number]> = {
  south: [4, 2.2],
  east: [4, 2.2],
  north: [4, 2.2],
  west: [4, 0],
  'bridge-east': [0, 2.2],
};

function buildRibbon(
  curve: THREE.Curve<THREE.Vector3>,
  length: number,
  width: number,
  seed: number,
  fades: [number, number],
): THREE.BufferGeometry {
  const segs = Math.ceil(length / 0.45);
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const cols = ACROSS.length;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tan);
    side.set(-tan.z, 0, tan.x).normalize();
    const dist = t * length;
    const w = width * (1 + (noise2(dist * 0.35 + seed, seed) - 0.5) * 0.18);
    // Fade the outer end into the forest and the inner end into the plaza paving.
    const fadeIn = fades[0] > 0 ? smoothstep(0, fades[0], dist) : 1;
    const fadeOut = fades[1] > 0 ? smoothstep(0, fades[1], length - dist) : 1;
    const endFade = fadeIn * fadeOut;
    for (let k = 0; k < cols; k++) {
      const a = ACROSS[k];
      const edgeJitter = k === 0 || k === cols - 1 ? (noise2(dist * 1.3, k * 7 + seed) - 0.5) * 0.35 : 0;
      const off = (a - 0.5) * w + Math.sign(a - 0.5) * edgeJitter;
      const x = p.x + side.x * off;
      const z = p.z + side.z * off;
      positions.push(x, terrainHeight(x, z) + 0.035, z);
      uvs.push(off / TEX_METRES + 0.5, dist / TEX_METRES);
      const edge = k === 0 || k === cols - 1 ? 0 : 1;
      const shade = 0.82 + 0.18 * Math.sin(a * Math.PI);
      colors.push(shade, shade, shade, edge * endFade);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let k = 0; k < cols - 1; k++) {
      const a = i * cols + k;
      const b = (i + 1) * cols + k;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function buildPlaza(): THREE.BufferGeometry {
  const outer = WORLD.plazaRadius + 0.6;
  const g = new THREE.RingGeometry(0, outer, 160, 24);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const jitter = (noise2(Math.cos(a) * 6 + 3, Math.sin(a) * 6) - 0.5) * 0.5;
    const alpha = 1 - smoothstep(WORLD.plazaRadius - 0.1 + jitter, outer + jitter, r);
    pos.setY(i, 0.03);
    uv.setXY(i, x / TEX_METRES, z / TEX_METRES);
    // Decorative darker stone bands.
    const band = (rb: number, w: number) => 1 - smoothstep(w * 0.5, w * 0.5 + 0.08, Math.abs(r - rb));
    const tint = 1 - 0.16 * Math.max(band(WORLD.plazaRadius - 0.9, 0.7), band(9.2, 0.45));
    colors.push(tint, tint * 0.98, tint * 0.95, alpha);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  g.computeVertexNormals();
  return g;
}

export function createPaths(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Paths';
  const mat = pathMaterial();
  PATH_CURVES.forEach(({ curve, length, def }, i) => {
    const mesh = new THREE.Mesh(buildRibbon(curve, length, def.width, i * 13.7, END_FADES[def.id] ?? [3, 3]), mat);
    mesh.name = `Path-${def.id}`;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
  });
  const plaza = new THREE.Mesh(buildPlaza(), mat);
  plaza.name = 'Plaza';
  plaza.receiveShadow = true;
  plaza.renderOrder = 0;
  group.add(plaza);
  return group;
}
