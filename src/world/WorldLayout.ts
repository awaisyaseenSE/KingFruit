import * as THREE from 'three';
import { fbm2 } from '../utils/noise';
import { clamp, smin, smoothstep } from '../utils/math';

/**
 * Fruit Paradise layout — the single source of truth for the map.
 *
 * Rendering (terrain, paths, water, bridge), placement (trees, flowers) and physics
 * (ground height, collision) all query these functions, so visuals and gameplay never drift apart.
 *
 * Coordinate convention: +Y up, the default camera looks toward -Z. The royal platform is at the origin.
 */

export const WORLD = {
  /** Half-extent of the terrain mesh. */
  terrainHalfSize: 95,
  /** Characters can not walk beyond this radius. */
  playRadius: 49,
  plazaRadius: 12,
  tier1Radius: 7.2,
  tier1Height: 0.42,
  tier2Radius: 5.2,
  tier2Height: 0.84,
  pedestalRadius: 1.05,
  waterLevel: -0.42,
  spawn: new THREE.Vector3(0.5, 0, 30),
  /**
   * Where the cherry stands in the main menu and where each session starts: the south end of
   * the plaza, at the foot of the red carpet, facing the Royal Platform.
   */
  start: new THREE.Vector3(0.4, 0, 12.4),
} as const;

export const BRIDGE = {
  x0: -34,
  x1: -17,
  z: -14,
  halfWidth: 1.35,
  archHeight: 1.55,
  deckThickness: 0.16,
} as const;

/* ------------------------------------------------------------------ */
/* Pond: smooth union of circles, expressed as a signed distance field */
/* ------------------------------------------------------------------ */

export const POND_CIRCLES = [
  { x: -26, z: -22.5, r: 7 },
  { x: -25.5, z: -14, r: 3.3 },
  { x: -25, z: -5.8, r: 6.3 },
] as const;
export const POND_SMOOTH = 5;

/** Signed distance to the pond shoreline (negative inside the water). */
export function pondSDF(x: number, z: number): number {
  let d = Infinity;
  for (const c of POND_CIRCLES) {
    const dc = Math.hypot(x - c.x, z - c.z) - c.r;
    d = d === Infinity ? dc : smin(d, dc, POND_SMOOTH);
  }
  // Gentle organic wobble on the shoreline.
  return d + (fbm2(x * 0.22 + 11, z * 0.22 - 4, 2) - 0.5) * 0.9;
}

/* ------------------------------------------------------------------ */
/* Paths                                                               */
/* ------------------------------------------------------------------ */

export interface PathDef {
  id: string;
  width: number;
  points: THREE.Vector3[];
}

const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);

export const PATHS: PathDef[] = [
  {
    id: 'south',
    width: 3.2,
    points: [v(2, 56), v(-4, 45), v(-7, 35), v(0, 25), v(3.5, 18), v(0.5, 10.5)],
  },
  {
    id: 'east',
    width: 3.0,
    points: [v(58, 9), v(46, 13), v(35, 9), v(25, 2.5), v(16, 1.8), v(10.5, 0.8)],
  },
  {
    id: 'north',
    width: 3.0,
    points: [v(-7, -58), v(-1, -46), v(6.5, -35), v(3.5, -24), v(0, -17), v(-0.3, -10.5)],
  },
  {
    id: 'west',
    width: 2.7,
    points: [v(-60, -21), v(-50, -20), v(-42, -15.5), v(-36.5, -14.1), v(-33.6, -14)],
  },
  {
    id: 'bridge-east',
    width: 2.7,
    points: [v(-17.4, -14), v(-14.8, -13.6), v(-12.2, -11.2), v(-9.6, -7.2)],
  },
];

export const PATH_CURVES = PATHS.map((p) => {
  const curve = new THREE.CatmullRomCurve3(p.points, false, 'centripetal', 0.5);
  return { def: p, curve, length: curve.getLength() };
});

/**
 * Distance-to-path field, rasterised once into a grid for O(1) queries.
 * Values are capped at FIELD_MAX metres.
 */
const FIELD_RES = 0.4;
const FIELD_HALF = 70;
const FIELD_N = Math.ceil((FIELD_HALF * 2) / FIELD_RES) + 1;
const FIELD_MAX = 12;
const pathField = new Float32Array(FIELD_N * FIELD_N).fill(FIELD_MAX);

(function buildPathField() {
  const stampCells = Math.ceil(FIELD_MAX / FIELD_RES);
  for (const { def, curve, length } of PATH_CURVES) {
    const samples = Math.ceil(length / 0.35);
    const pts = curve.getSpacedPoints(samples);
    for (const p of pts) {
      const cx = Math.round((p.x + FIELD_HALF) / FIELD_RES);
      const cz = Math.round((p.z + FIELD_HALF) / FIELD_RES);
      for (let j = -stampCells; j <= stampCells; j++) {
        const gz = cz + j;
        if (gz < 0 || gz >= FIELD_N) continue;
        for (let i = -stampCells; i <= stampCells; i++) {
          const gx = cx + i;
          if (gx < 0 || gx >= FIELD_N) continue;
          const wx = gx * FIELD_RES - FIELD_HALF;
          const wz = gz * FIELD_RES - FIELD_HALF;
          // Distance to the path *edge* (0 inside the path).
          const d = Math.max(0, Math.hypot(wx - p.x, wz - p.z) - def.width * 0.5);
          const idx = gz * FIELD_N + gx;
          if (d < pathField[idx]) pathField[idx] = d;
        }
      }
    }
  }
})();

/** Distance from (x,z) to the nearest path or plaza edge; 0 when standing on paving. */
export function pathDistance(x: number, z: number): number {
  const plaza = Math.max(0, Math.hypot(x, z) - WORLD.plazaRadius);
  const fx = clamp((x + FIELD_HALF) / FIELD_RES, 0, FIELD_N - 1.001);
  const fz = clamp((z + FIELD_HALF) / FIELD_RES, 0, FIELD_N - 1.001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const i0 = iz * FIELD_N + ix;
  const a = pathField[i0];
  const b = pathField[i0 + 1];
  const c = pathField[i0 + FIELD_N];
  const d = pathField[i0 + FIELD_N + 1];
  const field = (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  return Math.min(plaza, field);
}

/* ------------------------------------------------------------------ */
/* Heights                                                             */
/* ------------------------------------------------------------------ */

/** Height of the natural terrain (grass, path beds, pond basin, outer hills). */
export function terrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Gentle rolling meadow, flattened near paths and the plaza.
  let h = (fbm2(x * 0.03 + 3.1, z * 0.03 - 7.7, 3) - 0.5) * 3.0;
  const pd = pathDistance(x, z);
  h *= smoothstep(0.5, 9, pd);

  // Rising rim that frames the valley and hides the world edge.
  const rim = smoothstep(47, 78, r);
  h += rim * rim * 9 + rim * (fbm2(x * 0.06, z * 0.06, 3) - 0.4) * 5;

  // Pond basin.
  const sd = pondSDF(x, z);
  if (sd < 4) {
    const bank = sd > 0 ? -0.28 + sd * 0.1 : -0.28 + Math.max(sd, -3.2) * 0.42;
    const w = 1 - smoothstep(0, 4, sd);
    h = h * (1 - w) + bank * w;
  }
  return h;
}

/** Royal platform tiers (walkable steps). */
export function platformHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r > WORLD.tier1Radius + 0.2) return 0;
  const t1 = smoothstep(WORLD.tier1Radius + 0.05, WORLD.tier1Radius - 0.2, r) * WORLD.tier1Height;
  const t2 =
    smoothstep(WORLD.tier2Radius + 0.05, WORLD.tier2Radius - 0.2, r) *
    (WORLD.tier2Height - WORLD.tier1Height);
  return t1 + t2;
}

/** Top surface of the bridge deck at x (ignores z bounds). */
export function bridgeDeckHeight(x: number): number {
  const t = clamp((x - BRIDGE.x0) / (BRIDGE.x1 - BRIDGE.x0), 0, 1);
  const hA = terrainHeight(BRIDGE.x0, BRIDGE.z);
  const hB = terrainHeight(BRIDGE.x1, BRIDGE.z);
  return hA + (hB - hA) * t + Math.sin(Math.PI * t) * BRIDGE.archHeight + BRIDGE.deckThickness;
}

export function isOnBridge(x: number, z: number): boolean {
  return x > BRIDGE.x0 - 0.3 && x < BRIDGE.x1 + 0.3 && Math.abs(z - BRIDGE.z) < BRIDGE.halfWidth;
}

/** Height a character should stand at. */
export function groundHeight(x: number, z: number): number {
  let h = terrainHeight(x, z) + platformHeight(x, z);
  if (isOnBridge(x, z)) h = Math.max(h, bridgeDeckHeight(x));
  return h;
}
