import * as THREE from 'three';
import { Rng } from '../utils/random';
import { noise3 } from '../utils/noise';
import { smoothstep } from '../utils/math';
import { flattenBase, lumpySphere, mergeGeometries, prepForMerge } from '../utils/geometry';
import { WORLD, terrainHeight } from './WorldLayout';
import type { WorldPlan } from './Placement';
import type { CircleCollider } from '../physics/Colliders';

/** Smooth, pebble-like rounded rocks with soft moss caps, merged into a single mesh. */

const STONE = [new THREE.Color('#ad9f87'), new THREE.Color('#a19279'), new THREE.Color('#b8ab93'), new THREE.Color('#988a73')];
const STONE_DARK = new THREE.Color('#5c5143');
const STONE_LIGHT = new THREE.Color('#d4c8b2');
const MOSS = new THREE.Color('#5f9e38');
const MOSS_LIGHT = new THREE.Color('#94c955');

export interface RocksResult {
  object: THREE.Mesh;
  colliders: CircleCollider[];
}

export function createRocks(plan: WorldPlan): RocksResult {
  const geos: THREE.BufferGeometry[] = [];
  const colliders: CircleCollider[] = [];

  for (const r of plan.rocks) {
    const rng = new Rng(r.seed);
    const big = Math.max(r.sx, r.sz) > 1;
    const g = flattenBase(lumpySphere(1, big ? 3 : 2, rng.range(0, 500), 0.2, 1.3), -0.35);
    const stone = rng.pick(STONE);
    const y = terrainHeight(r.x, r.z);
    const colored = prepForMerge(g, (p, n, out) => {
      const grain = noise3(p.x * 3.5, p.y * 3.5, p.z * 3.5);
      out.copy(stone).multiplyScalar(0.9 + grain * 0.18);
      out.lerp(STONE_DARK, smoothstep(0.15, -0.45, p.y) * 0.6);
      out.lerp(STONE_LIGHT, smoothstep(0.3, 0.9, n.y) * 0.35);
      if (r.mossy) {
        const m = smoothstep(0.45, 0.8, n.y + (noise3(p.x * 2.2 + 9, p.y * 2.2, p.z * 2.2) - 0.5) * 0.8);
        out.lerp(MOSS, m).lerp(MOSS_LIGHT, m * smoothstep(0.5, 0.8, grain) * 0.6);
      }
    });
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(r.x, y + r.sy * 0.18, r.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.12, 0.12), r.rotation, rng.range(-0.12, 0.12))),
      new THREE.Vector3(r.sx, r.sy, r.sz),
    );
    geos.push(colored.applyMatrix4(m));
    if (Math.hypot(r.x, r.z) < WORLD.playRadius && Math.max(r.sx, r.sz) > 0.42) {
      colliders.push({ x: r.x, z: r.z, r: Math.max(r.sx, r.sz) * 0.78 });
    }
  }

  const mesh = new THREE.Mesh(
    mergeGeometries(geos),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, envMapIntensity: 0.3 }),
  );
  mesh.name = 'Rocks';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { object: mesh, colliders };
}
