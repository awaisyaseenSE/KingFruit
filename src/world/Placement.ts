import { Rng } from '../utils/random';
import { BRIDGE, WORLD, pathDistance, pondSDF } from './WorldLayout';

/**
 * Deterministic scatter plan for Fruit Paradise. Produces plain data that the
 * environment builders, terrain painter and collision system all consume.
 */

export type TreeKind = 'cherry' | 'orange' | 'apple' | 'blossom' | 'lemon' | 'peach' | 'forest' | 'pine';
export type FlowerKind = 'pink' | 'white' | 'yellow' | 'purple' | 'coral' | 'tulipRed' | 'tulipYellow';

export interface TreePlacement {
  x: number;
  z: number;
  kind: TreeKind;
  scale: number;
  rotation: number;
  seed: number;
}

export interface BushPlacement {
  x: number;
  z: number;
  radius: number;
  rotation: number;
  flowers: FlowerKind | null;
  berries: boolean;
  seed: number;
}

export interface RockPlacement {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotation: number;
  mossy: boolean;
  seed: number;
}

export interface FlowerPatch {
  x: number;
  z: number;
  radius: number;
  kinds: FlowerKind[];
  density: number;
}

export interface WorldPlan {
  trees: TreePlacement[];
  bushes: BushPlacement[];
  rocks: RockPlacement[];
  flowerPatches: FlowerPatch[];
}

interface Occupant {
  x: number;
  z: number;
  r: number;
}

const BRIDGE_CLEAR = (x: number, z: number, margin: number) =>
  x > BRIDGE.x0 - margin && x < BRIDGE.x1 + margin && Math.abs(z - BRIDGE.z) < BRIDGE.halfWidth + margin;

export function createWorldPlan(): WorldPlan {
  const rng = new Rng(20241216);
  const occupied: Occupant[] = [];
  const free = (x: number, z: number, r: number) =>
    occupied.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r);
  const occupy = (x: number, z: number, r: number) => occupied.push({ x, z, r });

  const spawnClear = (x: number, z: number, margin: number) =>
    Math.hypot(x - WORLD.spawn.x, z - WORLD.spawn.z) > margin;

  const trees: TreePlacement[] = [];
  const bushes: BushPlacement[] = [];
  const rocks: RockPlacement[] = [];
  const flowerPatches: FlowerPatch[] = [];

  /* ---------------- Hero trees: hand-placed for composition ---------------- */
  const hero: Array<[number, number, TreeKind, number]> = [
    [-9.5, 21, 'cherry', 1.15],
    [11, 23, 'orange', 1.05],
    [-17, 9, 'blossom', 1.15],
    [18, -11, 'apple', 1.1],
    [-36, -27, 'blossom', 1.2],
    [-36, -3, 'cherry', 1.0],
    [-14, -24, 'peach', 1.05],
    [15, 13, 'lemon', 0.95],
    [-14, 31, 'apple', 1.0],
    [13, 33, 'blossom', 1.0],
    [24, -24, 'cherry', 1.1],
    [-25, 18, 'orange', 1.1],
  ];
  for (const [x, z, kind, scale] of hero) {
    trees.push({ x, z, kind, scale, rotation: rng.range(0, Math.PI * 2), seed: rng.int(1, 1e6) });
    occupy(x, z, 3.2 * scale);
  }

  /* ---------------- Interior fruit trees ---------------- */
  const interiorKinds: TreeKind[] = ['cherry', 'cherry', 'orange', 'apple', 'blossom', 'lemon', 'peach', 'orange'];
  let attempts = 0;
  while (trees.length < 40 && attempts++ < 4000) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.range(16 * 16, 46 * 46));
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const scale = rng.range(0.85, 1.15);
    if (pathDistance(x, z) < 3.4 * scale) continue;
    if (pondSDF(x, z) < 4.5) continue;
    if (!spawnClear(x, z, 7)) continue;
    if (!free(x, z, 3.0 * scale)) continue;
    trees.push({ x, z, kind: rng.pick(interiorKinds), scale, rotation: rng.range(0, Math.PI * 2), seed: rng.int(1, 1e6) });
    occupy(x, z, 3.0 * scale);
  }

  /* ---------------- Border forest ring ---------------- */
  attempts = 0;
  let border = 0;
  while (border < 120 && attempts++ < 6000) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(50.5, 74);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const scale = rng.range(1.0, 1.6) * (r > 62 ? 1.25 : 1);
    if (pathDistance(x, z) < 2.5 && r < 58) continue;
    if (!free(x, z, 2.2 * scale)) continue;
    const kind: TreeKind = rng.chance(0.38) ? 'pine' : rng.chance(0.2) ? rng.pick(['orange', 'blossom', 'apple'] as TreeKind[]) : 'forest';
    trees.push({ x, z, kind, scale, rotation: rng.range(0, Math.PI * 2), seed: rng.int(1, 1e6) });
    occupy(x, z, 2.2 * scale);
    border++;
  }

  /* ---------------- Rocks ---------------- */
  const addRock = (x: number, z: number, size: number, mossy: boolean, flat = 0.6) => {
    rocks.push({
      x,
      z,
      sx: size * rng.range(0.85, 1.25),
      sy: size * rng.range(flat * 0.8, flat * 1.2),
      sz: size * rng.range(0.85, 1.25),
      rotation: rng.range(0, Math.PI * 2),
      mossy,
      seed: rng.int(1, 1e6),
    });
    occupy(x, z, size * 0.9);
  };

  // Pond rim stones: walk around the shoreline.
  for (let i = 0; i < 220 && rocks.length < 30; i++) {
    const x = rng.range(-36, -14);
    const z = rng.range(-32, 3);
    const sd = pondSDF(x, z);
    if (sd < -0.3 || sd > 0.9) continue;
    if (BRIDGE_CLEAR(x, z, 1.4)) continue;
    const size = rng.range(0.35, 0.95);
    if (!free(x, z, size)) continue;
    addRock(x, z, size, rng.chance(0.5), 0.55);
  }

  // Path-side pebbles and accent boulders.
  attempts = 0;
  let pathRocks = 0;
  while (pathRocks < 34 && attempts++ < 3000) {
    const x = rng.range(-48, 48);
    const z = rng.range(-48, 48);
    const pd = pathDistance(x, z);
    if (pd < 0.4 || pd > 1.6 || Math.hypot(x, z) > 47) continue;
    if (pondSDF(x, z) < 1) continue;
    if (BRIDGE_CLEAR(x, z, 1)) continue;
    const size = rng.chance(0.18) ? rng.range(0.8, 1.3) : rng.range(0.25, 0.55);
    if (!free(x, z, size)) continue;
    addRock(x, z, size, size > 0.6 && rng.chance(0.7));
    pathRocks++;
  }

  // Large mossy boulders near the rim.
  attempts = 0;
  let bigRocks = 0;
  while (bigRocks < 16 && attempts++ < 2000) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(40, 50);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (pathDistance(x, z) < 3) continue;
    const size = rng.range(1.2, 2.3);
    if (!free(x, z, size)) continue;
    addRock(x, z, size, true, 0.65);
    bigRocks++;
  }

  /* ---------------- Bushes ---------------- */
  const flowerKinds: FlowerKind[] = ['pink', 'white', 'yellow', 'purple', 'coral'];
  attempts = 0;
  while (bushes.length < 80 && attempts++ < 6000) {
    const x = rng.range(-48, 48);
    const z = rng.range(-48, 48);
    const r = Math.hypot(x, z);
    if (r > 48) continue;
    const pd = pathDistance(x, z);
    // Hug the paths and the plaza for a manicured-garden read.
    const nearPath = pd > 1.3 && pd < 3.2;
    if (!nearPath && !rng.chance(0.12)) continue;
    if (pd < 1.3) continue;
    if (pondSDF(x, z) < 1.6) continue;
    if (BRIDGE_CLEAR(x, z, 1.6)) continue;
    if (!spawnClear(x, z, 3)) continue;
    const radius = rng.range(0.6, 1.25);
    if (!free(x, z, radius)) continue;
    bushes.push({
      x,
      z,
      radius,
      rotation: rng.range(0, Math.PI * 2),
      flowers: rng.chance(0.55) ? rng.pick(flowerKinds) : null,
      berries: rng.chance(0.25),
      seed: rng.int(1, 1e6),
    });
    occupy(x, z, radius);
  }

  /* ---------------- Flower patches ---------------- */
  const patchSets: FlowerKind[][] = [
    ['pink', 'white'],
    ['yellow', 'white'],
    ['purple', 'pink'],
    ['coral', 'yellow'],
    ['tulipRed', 'tulipYellow'],
    ['white', 'purple', 'yellow'],
    ['pink', 'coral'],
  ];
  // Plaza ring beds.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    const x = Math.cos(a) * 13.6;
    const z = Math.sin(a) * 13.6;
    if (pathDistance(x, z) < 0.9) continue;
    flowerPatches.push({ x, z, radius: 1.8, kinds: patchSets[i % patchSets.length], density: 1.3 });
  }
  attempts = 0;
  while (flowerPatches.length < 85 && attempts++ < 5000) {
    const x = rng.range(-48, 48);
    const z = rng.range(-48, 48);
    if (Math.hypot(x, z) > 47) continue;
    const pd = pathDistance(x, z);
    const sd = pondSDF(x, z);
    const nearPath = pd > 0.6 && pd < 4;
    const nearPond = sd > 0.6 && sd < 3.5;
    if (!nearPath && !nearPond && !rng.chance(0.25)) continue;
    if (pd < 0.6 || sd < 0.6) continue;
    flowerPatches.push({
      x,
      z,
      radius: rng.range(1.2, 3.2),
      kinds: rng.pick(patchSets),
      density: rng.range(0.7, 1.2),
    });
  }

  // Keep the opening shots clear: the main-menu close-up and the first gameplay camera both
  // look along the corridor south of the start spot. Filtering afterwards (instead of rejecting
  // during the scatter) removes only the props in that corridor and leaves every other
  // placement exactly where it was.
  const inStartView = (x: number, z: number, r: number) => {
    const sx = WORLD.start.x;
    const z0 = WORLD.start.z + 1.5;
    const z1 = WORLD.start.z + 11;
    const dz = Math.max(z0 - z, 0, z - z1);
    return Math.hypot(Math.abs(x - sx) * 0.75, dz) < r + 2.6;
  };
  return {
    trees,
    bushes: bushes.filter((b) => !inStartView(b.x, b.z, b.radius)),
    rocks: rocks.filter((r) => !inStartView(r.x, r.z, Math.max(r.sx, r.sz) * 0.8)),
    flowerPatches,
  };
}

/** Rough footprint used to keep grass/flowers out of trunks, rocks and bushes. */
export function isBlockedByProps(plan: WorldPlan, x: number, z: number, pad = 0): boolean {
  for (const t of plan.trees) {
    if (Math.abs(t.x - x) < 2 && Math.abs(t.z - z) < 2 && Math.hypot(t.x - x, t.z - z) < 0.55 * t.scale + pad) return true;
  }
  for (const r of plan.rocks) {
    if (Math.abs(r.x - x) < 3 && Math.abs(r.z - z) < 3 && Math.hypot(r.x - x, r.z - z) < Math.max(r.sx, r.sz) * 0.85 + pad) return true;
  }
  return false;
}
