import * as THREE from 'three';
import { SURFACES, royalGoldMaterial } from '../characters/fruits';
import { surfaceGeometry } from '../characters/FruitCharacter';
import { bladeGeometry, leafGeometry } from '../characters/parts/Foliage';
import { cherrySkinTexture, leafTexture, softDotTexture, cached, canvas, toTexture } from '../materials/Textures';
import { mangoTexture, orangeTextures, pineappleCell, pineappleTexture, strawberryTextures } from '../materials/FruitTextures';
import { applyRimLight } from '../materials/ShaderPatches';
import type { CollisionWorld } from '../physics/Colliders';
import { isBlockedByProps, type WorldPlan } from '../world/Placement';
import { PATH_CURVES, WORLD, groundHeight, isOnBridge, pondSDF } from '../world/WorldLayout';
import { mergeGeometries, taperedTube } from '../utils/geometry';
import { Rng } from '../utils/random';
import { COLLECTIBLES, COLLECTIBLE_KINDS, SPAWN_RULES, type CollectibleKind } from './Evolution';
import { POWERUP_RULES } from './MatchConfig';

const POWERUP_MAGNET_SPEED = POWERUP_RULES.magnetSpeed;

/**
 * Collectible fruits scattered around Fruit Paradise.
 *
 * - **Rendering:** one `InstancedMesh` per fruit kind (body + leaves as two geometry groups),
 *   plus one instanced soft shadow and one instanced additive glow ring. Matrices are rewritten
 *   compactly every frame (only visible fruit are drawn), so the cost is about 14 draw calls
 *   and ~40k triangles no matter how often fruit respawn. Nothing is created after load.
 * - **Spawning:** a pool of spawn points is validated once at load against the same data the
 *   player collides with (pond SDF + bridge, tree/rock/bush/prop colliders, play boundary).
 *   Fruit only ever appear on those points, so they are always reachable.
 * - **Loop:** a fixed number of slots; a collected fruit pops, waits a few seconds and
 *   reappears on another free point away from the player.
 */

export interface CollectEvent {
  kind: CollectibleKind;
  xp: number;
  position: THREE.Vector3;
  /** Participant id of whoever picked it up. */
  collector: number;
}

/** Anyone who can pick fruit up (the player and every bot), refreshed each frame. */
export interface Collector {
  id: number;
  x: number;
  y: number;
  z: number;
  /** Horizontal pickup radius (m). */
  radius: number;
  /** Body height for the vertical check (m). */
  height: number;
  /** Fruit Magnet pull radius (0 = no magnet). */
  magnet: number;
}

/** Lightweight read-only view of an active fruit for AI queries. */
export interface FruitInfo {
  slot: number;
  kind: CollectibleKind;
  x: number;
  z: number;
}

type SlotState = 'active' | 'popping' | 'waiting' | 'off';

interface Slot {
  kind: CollectibleKind;
  point: number;
  state: SlotState;
  /** Seconds in the current state. */
  t: number;
  /** Respawn delay when waiting. */
  wait: number;
  phase: number;
  /** Appear animation 0..1 (1 = fully grown). */
  grow: number;
  pos: THREE.Vector3;
  /** Collector the fruit is popping toward. */
  by: number;
}

/* ------------------------------------------------------------------ */
/* Miniature models                                                    */
/* ------------------------------------------------------------------ */

const WHITE = new THREE.Color(1, 1, 1);

/** Give every part the same attribute set (position, normal, uv, color) so they merge. */
function normalize(g: THREE.BufferGeometry, color = WHITE): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.getAttribute('position').count;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!geo.getAttribute('color')) {
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([color.r, color.g, color.b], i * 3);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  }
  for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) geo.deleteAttribute(name);
  return geo;
}

function miniBody(id: keyof typeof SURFACES, scale: number, segs = 26): THREE.BufferGeometry {
  const g = surfaceGeometry(SURFACES[id], segs, Math.round(segs * 0.7));
  if (id === 'pineapple') {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const cell = { h: 0, fa: 0, fb: 0 };
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      pineappleCell(uv.getX(i), uv.getY(i), cell);
      v.multiplyScalar(1 + (cell.h - 0.55) * 0.06);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
  }
  g.scale(scale, scale, scale);
  return g;
}

function leafPart(length: number, width: number, rotZ: number, rotY: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = leafGeometry(length, width, 0.05);
  g.rotateZ(rotZ);
  g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function stemPart(points: THREE.Vector3[], r: number): THREE.BufferGeometry {
  return taperedTube(new THREE.CatmullRomCurve3(points), 8, 6, (t) => r * (1 - t * 0.35));
}

interface KindModel {
  geometry: THREE.BufferGeometry;
  materials: [THREE.Material, THREE.Material];
  /** Height of the model's centre above the ground at rest. */
  lift: number;
}

function bodyMaterial(map: THREE.Texture | null, rim: string, extra: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    ...(map ? { map } : {}),
    roughness: 0.28,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.15,
    ...extra,
  });
  applyRimLight(m, { color: rim, power: 2.2, strength: 0.35 });
  return m;
}

function buildKind(kind: CollectibleKind): KindModel {
  const leafMat = new THREE.MeshPhysicalMaterial({ map: leafTexture(), roughness: 0.4, clearcoat: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  const stemGreen = new THREE.Color('#4f8a2a');
  const stemTint = (g: THREE.BufferGeometry) => normalize(g, stemGreen);
  let body: THREE.BufferGeometry[] = [];
  let top: THREE.BufferGeometry[] = [];
  let bodyMat: THREE.Material;
  let topMat: THREE.Material = leafMat;

  switch (kind) {
    case 'cherry': {
      bodyMat = bodyMaterial(cherrySkinTexture(), '#ff5468');
      for (const s of [-1, 1]) {
        const b = miniBody('cherry', 0.24, 22);
        b.translate(s * 0.1, -0.03 + (s > 0 ? -0.03 : 0), 0);
        body.push(b);
        // Leaf material samples the leaf texture centre (green) for the stems.
        top.push(stemTint(stemPart([new THREE.Vector3(s * 0.1, 0.08, 0), new THREE.Vector3(s * 0.05, 0.2, 0), new THREE.Vector3(0.01, 0.3, 0)], 0.014)));
      }
      top.push(leafPart(0.16, 0.08, 0.3, -0.4, 0.01, 0.29, 0));
      break;
    }
    case 'strawberry': {
      bodyMat = bodyMaterial(strawberryTextures().map, '#ff6a72');
      body.push(miniBody('strawberry', 0.3));
      for (let i = 0; i < 6; i++) top.push(leafPart(0.1, 0.05, -0.05, (i / 6) * Math.PI * 2, 0, 0.15, 0));
      break;
    }
    case 'orange': {
      bodyMat = bodyMaterial(orangeTextures().map, '#ffc27a', { roughness: 0.4, clearcoat: 0.75 });
      body.push(miniBody('orange', 0.3));
      top.push(stemTint(stemPart([new THREE.Vector3(0, 0.15, 0), new THREE.Vector3(0.01, 0.2, 0)], 0.016)));
      top.push(leafPart(0.15, 0.08, 0.45, 0.3, 0.01, 0.19, 0));
      break;
    }
    case 'mango': {
      bodyMat = bodyMaterial(mangoTexture(), '#ffd07a');
      body.push(miniBody('mango', 0.29));
      top.push(stemTint(stemPart([new THREE.Vector3(-0.02, 0.17, 0), new THREE.Vector3(0.0, 0.22, 0)], 0.015)));
      top.push(leafPart(0.18, 0.08, 0.3, Math.PI + 0.3, -0.02, 0.21, 0));
      break;
    }
    case 'pineapple': {
      bodyMat = bodyMaterial(pineappleTexture(), '#ffe08a');
      body.push(miniBody('pineapple', 0.27, 30));
      topMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.9 });
      for (let i = 0; i < 9; i++) {
        const g = bladeGeometry(i < 5 ? 0.13 : 0.16, 0.04, i < 5 ? 0.9 : 0.4, '#2e7a2a', '#86d24e', 6);
        g.rotateZ(i < 5 ? 0.5 : 1.1);
        g.rotateY((i / (i < 5 ? 5 : 4)) * Math.PI * 2 + (i < 5 ? 0 : 0.6));
        g.translate(0, 0.17, 0);
        top.push(g);
      }
      break;
    }
    case 'golden': {
      // A shining golden "apple": cherry-shaped body in polished gold with a gold leaf.
      bodyMat = royalGoldMaterial();
      body.push(miniBody('cherry', 0.36));
      topMat = royalGoldMaterial();
      top.push(stemPart([new THREE.Vector3(0, 0.12, 0), new THREE.Vector3(0.015, 0.2, 0), new THREE.Vector3(0.04, 0.25, 0)], 0.018));
      top.push(leafPart(0.16, 0.08, 0.4, -0.5, 0.02, 0.2, 0));
      break;
    }
  }
  const bodyGeo = mergeGeometries(body.map((g) => normalize(g)));
  const topGeo = mergeGeometries(top.map((g) => normalize(g)));
  const geometry = mergeGeometries([bodyGeo, topGeo], true);
  geometry.computeBoundingSphere();
  return { geometry, materials: [bodyMat!, topMat], lift: 0.42 };
}

/** Soft glowing ring painted for the additive halo under each fruit. */
function haloTexture(): THREE.Texture {
  return cached('collectible-halo', () => {
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.82, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return toTexture(c, false);
  });
}

/* ------------------------------------------------------------------ */

export class Collectibles {
  readonly object = new THREE.Group();
  /** Validated spawn points (x, y, z). */
  readonly points: THREE.Vector3[] = [];
  private readonly meshes = {} as Record<CollectibleKind, THREE.InstancedMesh>;
  private readonly shadow: THREE.InstancedMesh;
  private readonly glow: THREE.InstancedMesh;
  private readonly slots: Slot[] = [];
  private readonly occupied = new Set<number>();
  private rng = new Rng(1);
  private readonly events: CollectEvent[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly lift: Record<CollectibleKind, number> = { cherry: 0.42, strawberry: 0.42, orange: 0.42, mango: 0.44, pineapple: 0.46, golden: 0.5 };

  /** Slots used in the current match (the rest stay switched off). */
  private slotCount = SPAWN_RULES.activeCount;
  /** 8 m spatial grid of active fruit, rebuilt every frame (AI queries). */
  private readonly grid = new Map<number, number[]>();
  private static readonly CELL = 8;

  constructor(collisions: CollisionWorld, plan: WorldPlan, capacity = SPAWN_RULES.activeCount) {
    this.object.name = 'Collectibles';
    this.buildSpawnPoints(collisions, plan);

    const cap = Math.max(capacity, SPAWN_RULES.activeCount);
    for (const kind of COLLECTIBLE_KINDS) {
      const model = buildKind(kind);
      // Capacity = every slot, so no arrangement can overflow the instance buffer (only the
      // live instances are drawn, via `count`).
      const mesh = new THREE.InstancedMesh(model.geometry, model.materials, cap);
      mesh.name = `Collectible-${kind}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes[kind] = mesh;
      this.object.add(mesh);
    }

    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadow = new THREE.InstancedMesh(
      plane,
      new THREE.MeshBasicMaterial({ map: softDotTexture(), color: '#1d3a12', transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      cap,
    );
    this.glow = new THREE.InstancedMesh(
      plane,
      new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }),
      cap,
    );
    this.glow.setColorAt(0, this.c.set('#ffffff'));
    for (const mesh of [this.shadow, this.glow]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.object.add(mesh);
    }

    for (let i = 0; i < cap; i++) {
      this.slots.push({ kind: 'cherry', point: -1, state: 'off', t: 0, wait: 0, phase: i * 1.7, grow: 1, pos: new THREE.Vector3(), by: -1 });
    }
    this.reset();
  }

  /* ---------------- Spawn points ---------------- */

  private buildSpawnPoints(collisions: CollisionWorld, plan: WorldPlan): void {
    const rng = new Rng(9137);
    const minGap = 2.2;
    const accept = (x: number, z: number): boolean => {
      if (Math.hypot(x, z) > WORLD.playRadius - 2.5) return false;
      if (Math.hypot(x, z) < WORLD.pedestalRadius + 1.6) return false; // keep the crown cushion clear
      const onBridge = isOnBridge(x, z);
      if (!onBridge && pondSDF(x, z) < 1.4) return false;
      if (isBlockedByProps(plan, x, z, 0.8)) return false;
      if (!collisions.isFree(x, z, 0.75)) return false;
      for (const p of this.points) if (Math.hypot(p.x - x, p.z - z) < minGap) return false;
      return true;
    };
    let attempts = 0;
    while (this.points.length < 360 && attempts++ < 20000) {
      let x: number;
      let z: number;
      if (rng.chance(0.55)) {
        // Along a path (where the player naturally walks).
        const pc = rng.pick(PATH_CURVES);
        const pt = pc.curve.getPointAt(rng.range(0.02, 0.98));
        const tan = pc.curve.getTangentAt(rng.range(0, 1));
        const side = rng.range(-0.45, 0.45) * pc.def.width;
        x = pt.x - tan.z * side;
        z = pt.z + tan.x * side;
      } else {
        const a = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(rng.range(0, 1)) * (WORLD.playRadius - 2.5);
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
      }
      if (accept(x, z)) this.points.push(new THREE.Vector3(x, groundHeight(x, z), z));
    }
  }

  /* ---------------- Session ---------------- */

  /**
   * Deterministic fresh layout (Play / Restart / Main Menu). `count` fruit slots are used this
   * session (more competitors → more fruit); `seed` varies the layout between matches.
   */
  reset(count = this.slotCount, seed = 4242): void {
    this.slotCount = Math.min(count, this.slots.length);
    this.rng = new Rng(seed);
    this.occupied.clear();
    // Clear every slot first so the spacing checks below never see the previous session.
    for (const slot of this.slots) {
      slot.point = -1;
      slot.state = 'off';
      slot.by = -1;
    }
    let golden = 0;
    const start = WORLD.start;
    for (let i = 0; i < this.slotCount; i++) {
      const slot = this.slots[i];
      const kind = this.pickKind(golden);
      if (kind === 'golden') golden++;
      slot.kind = kind;
      slot.point = this.pickPoint(start, 3.5);
      slot.pos.copy(this.points[slot.point]);
      slot.state = 'active';
      slot.t = 0;
      slot.grow = 1;
    }
    this.rebuildGrid();
  }

  private pickKind(goldenActive: number): CollectibleKind {
    if (goldenActive < SPAWN_RULES.maxGolden && this.rng.chance(SPAWN_RULES.goldenChance)) return 'golden';
    let total = 0;
    for (const k of COLLECTIBLE_KINDS) total += COLLECTIBLES[k].weight;
    let r = this.rng.range(0, total);
    for (const k of COLLECTIBLE_KINDS) {
      r -= COLLECTIBLES[k].weight;
      if (r <= 0 && COLLECTIBLES[k].weight > 0) return k;
    }
    return 'cherry';
  }

  /** A free spawn point away from `avoid`, not too close to other active fruit. */
  private pickPoint(avoid: THREE.Vector3, avoidDist: number): number {
    for (let tries = 0; tries < 60; tries++) {
      const i = this.rng.int(0, this.points.length - 1);
      if (this.occupied.has(i)) continue;
      const p = this.points[i];
      if (Math.hypot(p.x - avoid.x, p.z - avoid.z) < avoidDist) continue;
      let crowded = false;
      for (const s of this.slots) {
        if (s.point < 0 || s.state === 'waiting' || s.state === 'off') continue;
        const o = this.points[s.point];
        if (Math.hypot(o.x - p.x, o.z - p.z) < SPAWN_RULES.minSpacing) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;
      this.occupied.add(i);
      return i;
    }
    // Fallback: any free point.
    for (let i = 0; i < this.points.length; i++) {
      if (!this.occupied.has(i)) {
        this.occupied.add(i);
        return i;
      }
    }
    return 0;
  }

  /* ---------------- Frame update ---------------- */

  /**
   * Animate fruit, pull fruit toward magnets and (when `canCollect`) detect pickups by any
   * collector. Fruit respawn away from `player` so they never pop in under the camera.
   * Returns this frame's collection events (the array is reused; consume it immediately).
   */
  update(dt: number, time: number, collectors: readonly Collector[], player: THREE.Vector3, canCollect: boolean): CollectEvent[] {
    this.events.length = 0;
    let golden = 0;
    for (const s of this.slots) if (s.kind === 'golden' && (s.state === 'active' || s.state === 'popping')) golden++;

    for (const s of this.slots) {
      if (s.state === 'off') continue;
      s.t += dt;
      if (s.state === 'active') {
        s.grow = Math.min(1, s.grow + dt / 0.45);
        if (!canCollect || s.grow <= 0.5) continue;
        // Fruit Magnet: drift toward the nearest magnet holder in range.
        let pull: Collector | null = null;
        let pullD = Infinity;
        for (const c of collectors) {
          if (c.magnet <= 0) continue;
          const d = Math.hypot(s.pos.x - c.x, s.pos.z - c.z);
          if (d < c.magnet && d < pullD) {
            pull = c;
            pullD = d;
          }
        }
        if (pull && pullD > 0.05) {
          const step = Math.min(pullD, POWERUP_MAGNET_SPEED * dt);
          s.pos.x += ((pull.x - s.pos.x) / pullD) * step;
          s.pos.z += ((pull.z - s.pos.z) / pullD) * step;
          s.pos.y = groundHeight(s.pos.x, s.pos.z);
        }
        // Pickup: the closest collector in reach gets it (ties → lowest id, deterministic).
        let best: Collector | null = null;
        let bestD = Infinity;
        for (const c of collectors) {
          const dx = s.pos.x - c.x;
          const dz = s.pos.z - c.z;
          const d2 = dx * dx + dz * dz;
          const dy = s.pos.y + this.lift[s.kind] - c.y;
          if (d2 < c.radius * c.radius && dy > -0.6 && dy < c.height + 0.6 && (d2 < bestD || (d2 === bestD && best && c.id < best.id))) {
            best = c;
            bestD = d2;
          }
        }
        if (best) {
          s.state = 'popping';
          s.t = 0;
          s.by = best.id;
          this.events.push({
            kind: s.kind,
            xp: COLLECTIBLES[s.kind].xp,
            position: new THREE.Vector3(s.pos.x, s.pos.y + this.lift[s.kind], s.pos.z),
            collector: best.id,
          });
        }
      } else if (s.state === 'popping') {
        // Drift toward whoever picked it up while popping.
        const c = collectors.find((k) => k.id === s.by);
        if (c) {
          s.pos.x += (c.x - s.pos.x) * Math.min(1, dt * 10);
          s.pos.z += (c.z - s.pos.z) * Math.min(1, dt * 10);
        }
        if (s.t > 0.22) {
          s.state = 'waiting';
          s.t = 0;
          s.wait = this.rng.range(SPAWN_RULES.respawnMin, SPAWN_RULES.respawnMax);
          this.occupied.delete(s.point);
          if (s.kind === 'golden') golden--;
        }
      } else if (s.t >= s.wait) {
        const kind = this.pickKind(golden);
        if (kind === 'golden') golden++;
        s.kind = kind;
        s.point = this.pickPoint(player, SPAWN_RULES.respawnMinPlayerDistance);
        s.pos.copy(this.points[s.point]);
        s.state = 'active';
        s.t = 0;
        s.grow = 0;
      }
    }
    this.writeInstances(time);
    this.rebuildGrid();
    return this.events;
  }

  /* ---------------- Spatial queries (AI) ---------------- */

  private cellKey(x: number, z: number): number {
    const C = Collectibles.CELL;
    return (Math.floor(x / C) + 64) * 1024 + (Math.floor(z / C) + 64);
  }

  private rebuildGrid(): void {
    for (const list of this.grid.values()) list.length = 0;
    this.slots.forEach((s, i) => {
      if (s.state !== 'active' || s.grow < 0.5) return;
      const k = this.cellKey(s.pos.x, s.pos.z);
      let list = this.grid.get(k);
      if (!list) this.grid.set(k, (list = []));
      list.push(i);
    });
  }

  /** Active fruit within `radius` of (x, z), via the spatial grid. */
  query(x: number, z: number, radius: number, out: FruitInfo[]): FruitInfo[] {
    out.length = 0;
    const C = Collectibles.CELL;
    const r = Math.ceil(radius / C);
    const cx = Math.floor(x / C);
    const cz = Math.floor(z / C);
    for (let ix = cx - r; ix <= cx + r; ix++) {
      for (let iz = cz - r; iz <= cz + r; iz++) {
        const list = this.grid.get((ix + 64) * 1024 + (iz + 64));
        if (!list) continue;
        for (const i of list) {
          const s = this.slots[i];
          if (Math.hypot(s.pos.x - x, s.pos.z - z) <= radius) out.push({ slot: i, kind: s.kind, x: s.pos.x, z: s.pos.z });
        }
      }
    }
    return out;
  }

  /** Is the fruit in `slot` still available? */
  isActive(slot: number): boolean {
    const s = this.slots[slot];
    return !!s && s.state === 'active';
  }

  private writeInstances(time: number): void {
    const counts = { cherry: 0, strawberry: 0, orange: 0, mango: 0, pineapple: 0, golden: 0 } as Record<CollectibleKind, number>;
    let halo = 0;
    for (const s of this.slots) {
      if (s.state === 'waiting' || s.state === 'off') continue;
      let scale: number;
      let rise = 0;
      if (s.state === 'popping') {
        const k = s.t / 0.22;
        scale = k < 0.35 ? 1 + (k / 0.35) * 0.45 : 1.45 * (1 - (k - 0.35) / 0.65);
        rise = k * 0.5;
      } else {
        // Grow in with a little overshoot.
        const g = s.grow;
        scale = g >= 1 ? 1 : 1 - Math.pow(1 - g, 3) + Math.sin(g * Math.PI) * 0.18;
      }
      const golden = s.kind === 'golden';
      const bob = Math.sin(time * 2.2 + s.phase) * 0.07;
      this.p.set(s.pos.x, s.pos.y + this.lift[s.kind] + bob + rise, s.pos.z);
      this.e.set(Math.sin(time * 1.3 + s.phase) * 0.12, time * (golden ? 1.6 : 1.1) + s.phase, Math.cos(time * 1.1 + s.phase) * 0.1);
      this.q.setFromEuler(this.e);
      const base = golden ? 1.15 : 1;
      this.s.setScalar(Math.max(0.0001, scale * base * (1 + Math.sin(time * 4 + s.phase) * 0.03)));
      this.m.compose(this.p, this.q, this.s);
      const mesh = this.meshes[s.kind];
      mesh.setMatrixAt(counts[s.kind]++, this.m);

      // Ground shadow + glow ring (fade with the fruit).
      const sh = Math.max(0.0001, Math.min(1, scale)) * (golden ? 0.95 : 0.75) * (1 - bob * 1.5);
      this.q.identity();
      this.p.set(s.pos.x, s.pos.y + 0.035, s.pos.z);
      this.s.set(sh, 1, sh);
      this.m.compose(this.p, this.q, this.s);
      this.shadow.setMatrixAt(halo, this.m);
      const pulse = 1 + Math.sin(time * 3 + s.phase) * 0.08;
      this.s.set(sh * 1.5 * pulse, 1, sh * 1.5 * pulse);
      this.p.y += 0.01;
      this.m.compose(this.p, this.q, this.s);
      this.glow.setMatrixAt(halo, this.m);
      this.c.set(golden ? '#ffd24a' : COLLECTIBLES[s.kind].color).lerp(WHITE, golden ? 0.1 : 0.45).multiplyScalar(golden ? 0.85 : 0.42);
      this.glow.setColorAt(halo, this.c);
      halo++;
    }
    for (const kind of COLLECTIBLE_KINDS) {
      const mesh = this.meshes[kind];
      mesh.count = counts[kind];
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.shadow.count = halo;
    this.glow.count = halo;
    this.shadow.instanceMatrix.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
  }

  /* ---------------- Queries (effects, tests) ---------------- */

  /** Positions of active golden fruit (for sparkle effects). */
  forEachGolden(cb: (p: THREE.Vector3, lift: number) => void): void {
    for (const s of this.slots) if (s.kind === 'golden' && s.state === 'active') cb(s.pos, this.lift.golden);
  }

  /** Debug snapshot for automated tests. */
  snapshot(): Array<{ kind: CollectibleKind; state: SlotState; x: number; y: number; z: number; point: number }> {
    return this.slots.filter((s) => s.state !== 'off').map((s) => ({ kind: s.kind, state: s.state, x: s.pos.x, y: s.pos.y, z: s.pos.z, point: s.point }));
  }

  /** Debug/screenshot helper: place specific kinds at given ground positions (slots 0..n-1). */
  debugArrange(items: Array<{ kind: CollectibleKind; x: number; z: number }>): void {
    items.forEach((it, i) => {
      const s = this.slots[i];
      if (s.point >= 0) this.occupied.delete(s.point);
      s.kind = it.kind;
      s.point = -1;
      s.pos.set(it.x, groundHeight(it.x, it.z), it.z);
      s.state = 'active';
      s.grow = 1;
      s.t = 0;
    });
  }

  get activeCount(): number {
    return this.slots.filter((s) => s.state === 'active').length;
  }

  /** Fruit slots in use this session. */
  get sessionSlots(): number {
    return this.slotCount;
  }
}
