import * as THREE from 'three';
import { FruitCharacter, type FruitAnimInput } from './FruitCharacter';
import { DESIGN_BUILDERS, type FruitId } from './fruits';
import { STAGES } from '../gameplay/Evolution';
import { stepSpring, type Spring } from '../utils/math';

/**
 * The player's visible character across all evolution stages.
 *
 * All six fruits are built once while loading (so evolving never stalls on geometry,
 * textures or shader compilation), but only the active one is attached to the scene and
 * rendered. `root` carries the world position and heading; each fruit's own root carries the
 * stage scale with a springy pop when it is swapped in.
 */
export class PlayerAvatar {
  readonly root = new THREE.Group();
  private readonly fruits: FruitCharacter[] = [];
  private activeIndex = -1;
  private readonly scale: Spring = { value: 1, velocity: 0 };
  private scaleTarget = 1;
  /** 0..1 anticipation shake applied by the evolution sequence. */
  shake = 0;
  private shakeTime = 0;

  constructor() {
    this.root.name = 'PlayerAvatar';
  }

  /** Build every fruit, yielding between them so the loading screen keeps animating. */
  async build(onEach?: (i: number, total: number) => void): Promise<void> {
    for (let i = 0; i < STAGES.length; i++) {
      this.fruits.push(new FruitCharacter(DESIGN_BUILDERS[STAGES[i].id as FruitId]()));
      onEach?.(i + 1, STAGES.length);
      await new Promise((r) => requestAnimationFrame(r));
    }
    this.setStage(0);
  }

  /** Every fruit root (for shader pre-compilation of the inactive ones). */
  get allRoots(): THREE.Object3D[] {
    return this.fruits.map((f) => f.root);
  }

  get stage(): number {
    return this.activeIndex;
  }

  get active(): FruitCharacter {
    return this.fruits[this.activeIndex];
  }

  /** Number of fruit models currently attached to the scene (should always be 1). */
  get attachedCount(): number {
    return this.root.children.filter((c) => this.fruits.some((f) => f.root === c)).length;
  }

  /**
   * Show stage `i`. With `popFrom` the new fruit starts at that fraction of its size and
   * springs up (evolution); otherwise it appears at full size.
   */
  setStage(i: number, popFrom?: number): void {
    if (i === this.activeIndex) return;
    if (this.activeIndex >= 0) this.root.remove(this.fruits[this.activeIndex].root);
    this.activeIndex = i;
    const f = this.fruits[i];
    f.resetPose();
    f.setReveal(1);
    const s = STAGES[i].scale;
    f.gaitScale = 1 / Math.sqrt(s);
    this.scaleTarget = s;
    this.scale.value = popFrom !== undefined ? s * popFrom : s;
    this.scale.velocity = 0;
    f.root.scale.setScalar(this.scale.value);
    f.root.rotation.set(0, 0, 0);
    if (popFrom !== undefined) f.popImpulse(4.5);
    this.root.add(f.root);
  }

  update(dt: number, anim: FruitAnimInput): void {
    const f = this.active;
    stepSpring(this.scale, this.scaleTarget, 160, 11, dt);
    // Anticipation: squash down, wobble side to side.
    this.shakeTime += dt;
    const k = this.shake;
    const squash = 1 - 0.12 * k;
    f.root.scale.set(this.scale.value * (1 + 0.08 * k), this.scale.value * squash, this.scale.value * (1 + 0.08 * k));
    f.root.rotation.z = Math.sin(this.shakeTime * 38) * 0.07 * k;
    f.update(dt, anim);
  }

  /* ---- Delegates ---- */
  wave(): void {
    this.active.wave();
  }
  bounce(): void {
    this.active.bounce();
  }
  cheer(strength = 1): void {
    this.active.cheer(strength);
  }
  setViewerFocus(on: boolean): void {
    for (const f of this.fruits) f.setViewerFocus(on);
  }
  setEager(on: boolean): void {
    this.active.setEager(on);
  }
  setReveal(k: number): void {
    this.active.setReveal(k);
  }
  resetPose(): void {
    this.shake = 0;
    this.active.resetPose();
  }
}
