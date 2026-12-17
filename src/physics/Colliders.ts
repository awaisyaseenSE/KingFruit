import { BRIDGE, WORLD, isOnBridge, pondSDF } from '../world/WorldLayout';

/**
 * Simple 2D (XZ) collision world for characters: static circles in a spatial hash,
 * the pond (blocked except along the bridge deck) and the outer play boundary.
 */

export interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

const CELL = 4;

export class CollisionWorld {
  private readonly cells = new Map<number, CircleCollider[]>();
  private readonly all: CircleCollider[] = [];

  private key(ix: number, iz: number): number {
    return (ix + 1024) * 4096 + (iz + 1024);
  }

  add(colliders: CircleCollider | CircleCollider[]): void {
    for (const c of Array.isArray(colliders) ? colliders : [colliders]) {
      this.all.push(c);
      const x0 = Math.floor((c.x - c.r) / CELL);
      const x1 = Math.floor((c.x + c.r) / CELL);
      const z0 = Math.floor((c.z - c.r) / CELL);
      const z1 = Math.floor((c.z + c.r) / CELL);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const k = this.key(ix, iz);
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, (list = []));
          list.push(c);
        }
      }
    }
  }

  get count(): number {
    return this.all.length;
  }

  /**
   * True when a circle of radius `r` at (x, z) touches no obstacle, is out of the water (or on
   * the bridge deck) and lies inside the play boundary. Used to validate collectible spawns.
   */
  isFree(x: number, z: number, r: number): boolean {
    if (Math.hypot(x, z) > WORLD.playRadius - r) return false;
    if (pondSDF(x, z) < r && !isOnBridge(x, z)) return false;
    const x0 = Math.floor((x - r) / CELL) - 1;
    const x1 = Math.floor((x + r) / CELL) + 1;
    const z0 = Math.floor((z - r) / CELL) - 1;
    const z1 = Math.floor((z + r) / CELL) + 1;
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = this.cells.get(this.key(ix, iz));
        if (!list) continue;
        for (const c of list) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
      }
    }
    return true;
  }

  /**
   * Push a circle of radius `radius` at (pos.x, pos.z) out of all obstacles.
   * Returns the accumulated push normal (zero when nothing was hit) so the caller
   * can remove velocity into walls.
   */
  resolve(pos: { x: number; z: number }, radius: number, outNormal: { x: number; z: number }): boolean {
    outNormal.x = 0;
    outNormal.z = 0;
    let hit = false;

    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      const ix = Math.floor(pos.x / CELL);
      const iz = Math.floor(pos.z / CELL);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = this.cells.get(this.key(ix + dx, iz + dz));
          if (!list) continue;
          for (const c of list) {
            const ox = pos.x - c.x;
            const oz = pos.z - c.z;
            const min = c.r + radius;
            const d2 = ox * ox + oz * oz;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2) || 1e-4;
            const nx = ox / d;
            const nz = oz / d;
            pos.x = c.x + nx * min;
            pos.z = c.z + nz * min;
            outNormal.x += nx;
            outNormal.z += nz;
            hit = moved = true;
          }
        }
      }

      // Pond: walkable only on the bridge.
      if (!isOnBridge(pos.x, pos.z)) {
        const margin = radius + 0.15;
        const sd = pondSDF(pos.x, pos.z);
        if (sd < margin) {
          const e = 0.05;
          const gx = pondSDF(pos.x + e, pos.z) - pondSDF(pos.x - e, pos.z);
          const gz = pondSDF(pos.x, pos.z + e) - pondSDF(pos.x, pos.z - e);
          const gl = Math.hypot(gx, gz) || 1;
          const nx = gx / gl;
          const nz = gz / gl;
          const push = margin - sd;
          pos.x += nx * push;
          pos.z += nz * push;
          outNormal.x += nx;
          outNormal.z += nz;
          hit = moved = true;
        }
      } else {
        // Keep characters between the bridge rails.
        const maxOff = BRIDGE.halfWidth - 0.2 - radius;
        const off = pos.z - BRIDGE.z;
        if (Math.abs(off) > maxOff && pos.x > BRIDGE.x0 + 0.6 && pos.x < BRIDGE.x1 - 0.6) {
          const nz = -Math.sign(off);
          pos.z = BRIDGE.z + Math.sign(off) * maxOff;
          outNormal.z += nz;
          hit = moved = true;
        }
      }

      // Play-area boundary.
      const r = Math.hypot(pos.x, pos.z);
      const maxR = WORLD.playRadius - radius;
      if (r > maxR) {
        pos.x *= maxR / r;
        pos.z *= maxR / r;
        outNormal.x -= pos.x / r;
        outNormal.z -= pos.z / r;
        hit = moved = true;
      }
      if (!moved) break;
    }

    const nl = Math.hypot(outNormal.x, outNormal.z);
    if (nl > 0) {
      outNormal.x /= nl;
      outNormal.z /= nl;
    }
    return hit;
  }
}
