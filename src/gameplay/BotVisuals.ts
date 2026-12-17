import * as THREE from 'three';
import { FruitCharacter, type FruitAnimInput } from '../characters/FruitCharacter';
import { DESIGN_BUILDERS, type FruitId } from '../characters/fruits';
import { mergeGeometries } from '../utils/geometry';
import { clamp, stepSpring, type Spring } from '../utils/math';
import { STAGES } from './Evolution';

/**
 * Rendering for bot fruits with two levels of detail and no per-bot scenes or loops:
 *
 * - **Rig (near):** the nearest bots (up to `rigsPerStage` per stage, within `nearDistance`)
 *   borrow a full `FruitCharacter` from a pool built at load: every blink, step and expression.
 * - **Statue (far):** everyone else is drawn with instanced "statues": each stage's character,
 *   built once at low detail, baked into a handful of merged meshes (one per material group).
 *   A whole stage costs ~6 draw calls however many bots share it; statues bob, squash, lean and
 *   turn through their instance matrices.
 *
 * Hysteresis on the rig distance avoids LOD flicker. All bots share geometry and materials.
 */

export interface BotRenderState {
  id: number;
  stage: number;
  /** False while absorbed / waiting to respawn. */
  visible: boolean;
  /** 0..1 spawn-in / absorb-out scale factor. */
  pop: number;
  position: THREE.Vector3;
  heading: number;
  anim: FruitAnimInput;
  /** Forces a full rig (e.g. the match winner on the results screen). */
  hero: boolean;
}

interface Bucket {
  mesh: THREE.InstancedMesh;
}

interface StatueBank {
  buckets: Bucket[];
  count: number;
}

interface BotVisualState {
  rig: FruitCharacter | null;
  rigStage: number;
  squash: Spring;
  walk: number;
  phase: number;
  lean: number;
}

/** Distinct material groups for baking (opaque untextured parts share one vertex-coloured material). */
function bucketKey(m: THREE.Material): string {
  const mm = m as THREE.MeshPhysicalMaterial;
  if (mm.transparent) return `T:${mm.map?.uuid ?? ''}:${mm.color?.getHexString?.() ?? ''}:${mm.opacity}:${mm.blending}`;
  if (mm.map) return `M:${mm.map.uuid}:${mm.side}`;
  if ((mm.metalness ?? 0) > 0.5) return 'metal';
  return mm.side === THREE.DoubleSide ? 'generic2' : 'generic';
}

export class BotVisuals {
  readonly object = new THREE.Group();
  private readonly rigs: FruitCharacter[][] = [];
  private readonly rigOwner: Array<Array<number | null>> = [];
  private readonly banks: StatueBank[] = [];
  private readonly states = new Map<number, BotVisualState>();
  private readonly genericMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.05 });
  private readonly genericMat2 = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  private readonly metalMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 1, roughness: 0.25, clearcoat: 0.5, envMapIntensity: 1.5 });
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  /** Distance (m) under which a bot may get a full rig. */
  nearDistance = 15;

  constructor(
    private readonly maxBots: number,
    private readonly rigsPerStage: number,
    private readonly statueShadows: boolean,
  ) {
    this.object.name = 'BotVisuals';
  }

  /** Build rig pools and statue banks, yielding between stages. */
  async build(onEach?: (i: number, n: number) => void): Promise<void> {
    for (let st = 0; st < STAGES.length; st++) {
      const id = STAGES[st].id as FruitId;
      const pool: FruitCharacter[] = [];
      for (let k = 0; k < this.rigsPerStage; k++) {
        const f = new FruitCharacter(DESIGN_BUILDERS[id]());
        f.setReveal(1);
        f.gaitScale = 1 / Math.sqrt(STAGES[st].scale);
        pool.push(f);
      }
      this.rigs.push(pool);
      this.rigOwner.push(pool.map(() => null));
      this.banks.push(this.bakeStatue(id));
      onEach?.(st + 1, STAGES.length);
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  /** Every pooled rig root (for shader pre-compilation). */
  get allRigRoots(): THREE.Object3D[] {
    return this.rigs.flat().map((r) => r.root);
  }

  private bakeStatue(id: FruitId): StatueBank {
    const tmpl = new FruitCharacter(DESIGN_BUILDERS[id](), 0.4);
    tmpl.setReveal(1);
    const idle: FruitAnimInput = { speed: 0, speedNorm: 0, grounded: true, verticalVelocity: 0, localAccel: new THREE.Vector2(), turnRate: 0, heightAboveGround: 0 };
    for (let i = 0; i < 4; i++) tmpl.update(1 / 30, idle);
    tmpl.root.updateMatrixWorld(true);
    const groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; shadow: boolean }>();
    const col = new THREE.Color();
    tmpl.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      let visible = true;
      for (let p: THREE.Object3D | null = mesh; p; p = p.parent) if (!p.visible) visible = false;
      if (!visible) return;
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      const key = bucketKey(mat);
      let g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      if (!g.index) {
        const n = g.getAttribute('position').count;
        g.setIndex(Array.from({ length: n }, (_, i) => i));
      }
      const n = g.getAttribute('position').count;
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      // Bake the material colour into vertex colours for the shared untextured materials.
      const shared = key === 'generic' || key === 'generic2' || key === 'metal';
      const c = new Float32Array(n * 3);
      const src = g.getAttribute('color') as THREE.BufferAttribute | undefined;
      const base = shared ? (mat.color ?? col.set('#ffffff')) : col.set('#ffffff');
      for (let i = 0; i < n; i++) {
        const r = src && mat.vertexColors ? src.getX(i) : 1;
        const gg = src && mat.vertexColors ? src.getY(i) : 1;
        const b = src && mat.vertexColors ? src.getZ(i) : 1;
        c[i * 3] = base.r * r;
        c[i * 3 + 1] = base.g * gg;
        c[i * 3 + 2] = base.b * b;
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
      g.morphAttributes = {};
      let grp = groups.get(key);
      if (!grp) {
        const useMat = key === 'generic' ? this.genericMat : key === 'generic2' ? this.genericMat2 : key === 'metal' ? this.metalMat : mat;
        groups.set(key, (grp = { mat: useMat, geos: [], shadow: false }));
      }
      grp.geos.push(g);
      grp.shadow ||= mesh.castShadow;
    });
    const buckets: Bucket[] = [];
    for (const [, grp] of groups) {
      const geo = mergeGeometries(grp.geos);
      for (const g of grp.geos) g.dispose();
      const mesh = new THREE.InstancedMesh(geo, grp.mat, this.maxBots);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = this.statueShadows && grp.shadow;
      mesh.receiveShadow = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.object.add(mesh);
      buckets.push({ mesh });
    }
    // The low-detail template is no longer needed: its geometry was copied into the bank.
    tmpl.root.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
    return { buckets, count: 0 };
  }

  private stateOf(id: number): BotVisualState {
    let st = this.states.get(id);
    if (!st) this.states.set(id, (st = { rig: null, rigStage: -1, squash: { value: 1, velocity: 0 }, walk: 0, phase: id * 1.37, lean: 0 }));
    return st;
  }

  /** Release every rig and hide everything (session reset / menu). */
  reset(): void {
    for (const [id, st] of this.states) this.releaseRig(id, st);
    for (const bank of this.banks) {
      bank.count = 0;
      for (const b of bank.buckets) b.mesh.count = 0;
    }
  }

  private releaseRig(id: number, st: BotVisualState): void {
    if (!st.rig) return;
    const owners = this.rigOwner[st.rigStage];
    const i = owners.indexOf(id);
    if (i >= 0) owners[i] = null;
    this.object.remove(st.rig.root);
    st.rig = null;
    st.rigStage = -1;
  }

  private acquireRig(id: number, st: BotVisualState, stage: number): boolean {
    const owners = this.rigOwner[stage];
    const free = owners.indexOf(null);
    if (free < 0) return false;
    owners[free] = id;
    st.rig = this.rigs[stage][free];
    st.rigStage = stage;
    st.rig.resetPose();
    this.object.add(st.rig.root);
    return true;
  }

  /** Happy reaction (pickup): full cheer on rigs, a squash pop on statues. */
  cheer(id: number, strength = 1): void {
    const st = this.stateOf(id);
    if (st.rig) st.rig.cheer(strength);
    st.squash.velocity -= 2.4 * strength;
  }

  /** Is this bot currently drawn with a full rig? */
  hasRig(id: number): boolean {
    return !!this.states.get(id)?.rig;
  }

  get rigCount(): number {
    return this.rigOwner.flat().filter((o) => o !== null).length;
  }

  update(dt: number, time: number, cameraPos: THREE.Vector3, bots: readonly BotRenderState[]): void {
    // 1. Level of detail: rank visible bots by camera distance and hand out rigs.
    const order = bots
      .filter((b) => b.visible)
      .map((b) => ({ b, d: b.hero ? -1 : b.position.distanceTo(cameraPos) }))
      .sort((a, b) => a.d - b.d);
    for (const b of bots) {
      const st = this.stateOf(b.id);
      if (!b.visible || (st.rig && st.rigStage !== b.stage)) this.releaseRig(b.id, st);
    }
    for (const { b, d } of order) {
      const st = this.stateOf(b.id);
      const keep = d < this.nearDistance + 3;
      if (st.rig && !keep) this.releaseRig(b.id, st);
      if (!st.rig && d < this.nearDistance) this.acquireRig(b.id, st, b.stage);
    }

    // 2. Animate.
    for (const bank of this.banks) bank.count = 0;
    for (const b of bots) {
      const st = this.stateOf(b.id);
      if (!b.visible) continue;
      const scale = STAGES[b.stage].scale * Math.max(0.001, b.pop);
      if (st.rig) {
        const r = st.rig;
        r.root.position.copy(b.position);
        r.root.rotation.set(0, b.heading, 0);
        r.root.scale.setScalar(scale);
        r.update(dt, b.anim);
        continue;
      }
      // Statue: procedural bounce, squash and lean from the same animation inputs.
      const a = b.anim;
      st.walk += dt * (5 + 8.5 * a.speedNorm) / Math.sqrt(STAGES[b.stage].scale);
      const move = a.grounded ? a.speedNorm : 0;
      const bounce = Math.abs(Math.sin(st.walk)) * 0.07 * move;
      const breath = Math.sin(time * 2.3 + st.phase) * 0.02 * (1 - move);
      const air = a.grounded ? 0 : clamp(a.verticalVelocity * 0.02, -0.1, 0.14);
      stepSpring(st.squash, 1 + breath + (Math.abs(Math.sin(st.walk)) - 0.55) * 0.1 * move + air, 200, 9, dt);
      const sy = clamp(st.squash.value, 0.75, 1.3);
      const sx = 1 / Math.sqrt(sy);
      st.lean += (move * 0.14 - st.lean) * Math.min(1, dt * 8);
      this.e.set(st.lean, b.heading, Math.sin(st.walk) * 0.05 * move, 'YXZ');
      this.q.setFromEuler(this.e);
      this.p.set(b.position.x, b.position.y + bounce * scale, b.position.z);
      this.s.set(scale * sx, scale * sy, scale * sx);
      this.m.compose(this.p, this.q, this.s);
      const bank = this.banks[b.stage];
      for (const bk of bank.buckets) bk.mesh.setMatrixAt(bank.count, this.m);
      bank.count++;
    }
    for (const bank of this.banks) {
      for (const bk of bank.buckets) {
        bk.mesh.count = bank.count;
        bk.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /** Draw-call-relevant counts for tests and the debug overlay. */
  stats(): { rigs: number; statues: number; buckets: number } {
    let statues = 0;
    let buckets = 0;
    for (const bank of this.banks) {
      statues += bank.count;
      if (bank.count) buckets += bank.buckets.length;
    }
    return { rigs: this.rigCount, statues, buckets };
  }
}
