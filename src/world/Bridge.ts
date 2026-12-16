import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Rng } from '../utils/random';
import { noise3 } from '../utils/noise';
import { mergeGeometries, prepForMerge, taperedTube } from '../utils/geometry';
import { BRIDGE, bridgeDeckHeight, terrainHeight } from './WorldLayout';
import type { CircleCollider } from '../physics/Colliders';

/** Arched wooden footbridge spanning the pond's narrow waist. */

const WOOD = ['#b9824f', '#a9733f', '#c99561', '#9e6a3a', '#bf8a55'].map((h) => new THREE.Color(h));
const WOOD_DARK = new THREE.Color('#7a4c28');

const woodColor = (base: THREE.Color) => (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => {
  const grain = noise3(p.x * 1.5, p.y * 18, p.z * 18);
  out.copy(base).multiplyScalar(0.9 + grain * 0.2);
  if (n.y < -0.3) out.lerp(WOOD_DARK, 0.4);
};

export interface BridgeResult {
  object: THREE.Mesh;
  colliders: CircleCollider[];
}

export function createBridge(): BridgeResult {
  const rng = new Rng(1212);
  const geos: THREE.BufferGeometry[] = [];
  const colliders: CircleCollider[] = [];
  const span = BRIDGE.x1 - BRIDGE.x0;
  const deckW = BRIDGE.halfWidth * 2;

  // Planks.
  const plankW = 0.5;
  const planks = Math.floor(span / (plankW + 0.07));
  for (let i = 0; i < planks; i++) {
    const x = BRIDGE.x0 + (i + 0.5) * (span / planks);
    const y = bridgeDeckHeight(x) - 0.07;
    const slope = (bridgeDeckHeight(x + 0.05) - bridgeDeckHeight(x - 0.05)) / 0.1;
    const g = new RoundedBoxGeometry(plankW, 0.13, deckW + rng.range(-0.06, 0.06), 2, 0.04);
    g.rotateZ(Math.atan(slope));
    g.rotateY(rng.range(-0.02, 0.02));
    g.translate(x, y, BRIDGE.z + rng.range(-0.04, 0.04));
    geos.push(prepForMerge(g, woodColor(rng.pick(WOOD))));
  }

  const arch = (z: number, yOff: number, extend = 0) =>
    new THREE.CatmullRomCurve3(
      Array.from({ length: 13 }, (_, i) => {
        const x = BRIDGE.x0 - extend + (i / 12) * (span + extend * 2);
        return new THREE.Vector3(x, bridgeDeckHeight(x) + yOff, z);
      }),
    );

  // Stringers under each edge.
  for (const side of [-1, 1]) {
    const z = BRIDGE.z + side * (BRIDGE.halfWidth - 0.15);
    geos.push(prepForMerge(taperedTube(arch(z, -0.2, 0.1), 40, 8, () => 0.13, false), woodColor(WOOD[3])));
  }

  // Posts, rails and ball caps.
  const postCount = 7;
  for (const side of [-1, 1]) {
    const z = BRIDGE.z + side * (BRIDGE.halfWidth - 0.08);
    for (let i = 0; i < postCount; i++) {
      const x = BRIDGE.x0 + 0.25 + (i / (postCount - 1)) * (span - 0.5);
      const y = bridgeDeckHeight(x);
      const post = new THREE.CylinderGeometry(0.085, 0.1, 1.05, 10);
      post.translate(x, y + 0.45, z);
      geos.push(prepForMerge(post, woodColor(WOOD[1])));
      const cap = new THREE.SphereGeometry(0.12, 12, 8);
      cap.translate(x, y + 1.02, z);
      geos.push(prepForMerge(cap, woodColor(WOOD[2])));
    }
    geos.push(prepForMerge(taperedTube(arch(z, 0.92, -0.25), 48, 8, () => 0.06, false), woodColor(WOOD[4])));
    geos.push(prepForMerge(taperedTube(arch(z, 0.48, -0.25), 48, 6, () => 0.04, false), woodColor(WOOD[0])));
  }

  // Support piles into the water at the quarter points.
  for (const t of [0.3, 0.7]) {
    const x = BRIDGE.x0 + t * span;
    for (const side of [-1, 1]) {
      const z = BRIDGE.z + side * (BRIDGE.halfWidth - 0.2);
      const top = bridgeDeckHeight(x) - 0.2;
      const bottom = terrainHeight(x, z) - 0.3;
      const h = top - bottom;
      const pile = new THREE.CylinderGeometry(0.13, 0.15, h, 10);
      pile.translate(x, bottom + h / 2, z);
      geos.push(prepForMerge(pile, woodColor(WOOD[3])));
    }
  }

  // Rail colliders along both sides (keeps the player on the deck and off the rails).
  for (const side of [-1, 1]) {
    const z = BRIDGE.z + side * (BRIDGE.halfWidth + 0.05);
    for (let x = BRIDGE.x0 - 0.1; x <= BRIDGE.x1 + 0.1; x += 0.55) colliders.push({ x, z, r: 0.22 });
  }

  const mesh = new THREE.Mesh(
    mergeGeometries(geos),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, envMapIntensity: 0.5 }),
  );
  mesh.name = 'Bridge';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { object: mesh, colliders };
}
