import * as THREE from 'three';
import { softDotTexture } from '../materials/Textures';
import { applyRimLight, applySkinLook, type SkinUniforms } from '../materials/ShaderPatches';
import { clamp, damp, lerp, smoothstep, stepSpring, type Spring } from '../utils/math';
import { CartoonEye } from './parts/CartoonEye';
import { CartoonMouth, createBlush, createBrow, dirFromAngles, type SurfaceFn } from './parts/FaceFeatures';

/**
 * Shared rig and procedural animation for every fruit character (Cherry → King Watermelon).
 *
 * A fruit supplies a `FruitDesign` (body shape, skin, colours, face placement, accessories);
 * everything else (eyes, brows, blush, live mouth, mitten arms, bean shoes, contact shadow and
 * the full animation set) is shared. The animation code is the Phase 1 cherry's, unchanged,
 * with its cherry-specific constants moved into the design.
 *
 * Hierarchy (character faces +Z):
 *   root                     world position / heading / evolution scale (set by PlayerAvatar)
 *   ├ shadow                 soft contact shadow on the ground
 *   ├ footL / footR          legs + glossy shoes, animated by the walk cycle
 *   └ hips                   squash & stretch + lean pivot (at the bottom of the body)
 *       └ body               bob offset
 *           ├ skin           the fruit body
 *           ├ eyes, brows, mouth, blush
 *           ├ armL / armR    shoulder pivots
 *           ├ topPivot       stem / leaves / calyx / crown with spring wobble
 *           ├ extras         cape, chain, ...
 *           └ mount          Phase 5 cosmetics (hats, faces, outfits), player only
 */

export interface FruitAnimInput {
  /** Horizontal speed (m/s). */
  speed: number;
  /** Speed relative to max (0..1). */
  speedNorm: number;
  grounded: boolean;
  verticalVelocity: number;
  /** Acceleration in the character's local frame (x = right, z = forward), m/s². */
  localAccel: THREE.Vector2;
  /** Yaw rate (rad/s). */
  turnRate: number;
  /** Height above the ground (for the contact shadow). */
  heightAboveGround: number;
}

/** State handed to a design's `animate` hook (capes, crowns, sparkles). */
export interface FruitAnimState {
  time: number;
  dt: number;
  move: number;
  air: number;
  squash: number;
  localAccel: THREE.Vector2;
  turnRate: number;
  verticalVelocity: number;
}

export interface FruitColors {
  /** Eyelids: the mid skin tone. */
  lid: string;
  /** Arms and hands. */
  limb: string;
  shoe: string;
  /** Optional two-tone sneaker sole. */
  sole?: string;
  brow: string;
  blush: string;
  /** Warm Fresnel rim tint. */
  rim: string;
  iris?: [string, string, string];
  lash?: string;
  mouth?: { cavity: string; tongue: string };
}

export interface FruitDesign {
  id: string;
  name: string;
  /** Nominal body radius used to project face features onto the surface. */
  radius: number;
  /** Body bottom above the ground. */
  hipY: number;
  /** Body centre above the hips. */
  bodyY: number;
  surface: SurfaceFn;
  skin: THREE.Mesh;
  colors: FruitColors;
  eye: { radius: number; yaw: number; pitch: number; look?: number };
  brow: { yaw: number; pitch: number; length: number; tilt?: number };
  blush: { yaw: number; pitch: number; w: number; h: number };
  mouth: { pitch: number };
  arm: { yaw: number; pitch: number; inset?: number; scale?: number };
  feet: { spacing: number; scale?: number; legLength?: number };
  shadow: { w: number; d: number };
  /** Stem / leaves / calyx / crown, placed at `anchor` (body space) with a spring wobble. */
  top?: { anchor: THREE.Vector3; object: THREE.Object3D; spring?: number };
  /** Extra parts parented to the body (cape, chain, ...). */
  extras?: THREE.Object3D[];
  animate?: (s: FruitAnimState) => void;
  /** Optional regalia reveal (0 = hidden, 1 = shown), used by the royal evolution. */
  reveal?: (k: number) => void;
  /** Low-poly body for distant LOD statues (defaults to a coarse `surfaceGeometry`). */
  lowSkin?: () => THREE.BufferGeometry;
}

/** Deform a UV sphere onto a surface function (UV seam moved to the back). */
export function surfaceGeometry(surface: SurfaceFn, widthSegments = 96, heightSegments = 72): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  g.rotateY(-Math.PI / 2);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const dir = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    dir.fromBufferAttribute(p, i).normalize();
    surface(dir, out);
    p.setXYZ(i, out.x, out.y, out.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Glossy physical material with the warm rim patch used by every fruit part. */
export function glossy(
  color: string | null,
  rim: string,
  opts: THREE.MeshPhysicalMaterialParameters = {},
  rimStrength = 0.25,
  rimPower = 2.4,
): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    ...(color ? { color } : {}),
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.1,
    ...opts,
  });
  applyRimLight(m, { color: rim, power: rimPower, strength: rimStrength });
  return m;
}

/**
 * CPU copy of the skin shader's colour transform (`applySkinLook`), for parts that are skin but
 * use a plain colour (eyelids). Works in linear colour, like the shader.
 */
export function skinTransform(
  base: THREE.Color,
  look: { hue: number; sat: number; light: number; tintMix: number; tint: string; rainbow?: boolean },
): THREE.Color {
  const c = new THREE.Vector3(base.r, base.g, base.b);
  const lum = c.x * 0.299 + c.y * 0.587 + c.z * 0.114;
  const k = new THREE.Vector3(1, 1, 1).normalize();
  const ca = Math.cos(look.hue);
  const cross = new THREE.Vector3().crossVectors(k, c).multiplyScalar(Math.sin(look.hue));
  c.multiplyScalar(ca).add(cross).addScaledVector(k, k.dot(c.clone()) * (1 - ca));
  c.set(lum + (c.x - lum) * look.sat, lum + (c.y - lum) * look.sat, lum + (c.z - lum) * look.sat);
  const tint = new THREE.Color(look.rainbow ? '#ff7ab8' : look.tint);
  const f = 0.35 + lum * 1.35;
  c.set(c.x + (tint.r * f - c.x) * look.tintMix, c.y + (tint.g * f - c.y) * look.tintMix, c.z + (tint.b * f - c.z) * look.tintMix);
  c.multiplyScalar(look.light);
  return new THREE.Color(Math.max(0, c.x), Math.max(0, c.y), Math.max(0, c.z));
}

/** Bean-shaped shoe shared by every fruit. */
let shoeGeometry: THREE.BufferGeometry | null = null;
function getShoeGeometry(): THREE.BufferGeometry {
  if (shoeGeometry) return shoeGeometry;
  const g = new THREE.SphereGeometry(1, 28, 18);
  const sp = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) {
    let x = sp.getX(i);
    let y = sp.getY(i);
    let z = sp.getZ(i);
    if (y < -0.25) y = -0.25 + (y + 0.25) * 0.2; // flat sole
    z *= 1 + Math.max(0, z) * 0.15; // slightly longer toe
    y += Math.max(0, z) ** 3 * 0.12; // toe spring
    x *= 1 - Math.max(0, -z) * 0.1;
    sp.setXYZ(i, x * 0.105, y * 0.085, z * 0.15);
  }
  g.computeVertexNormals();
  shoeGeometry = g;
  return g;
}

export class FruitCharacter {
  readonly root = new THREE.Group();
  readonly design: FruitDesign;
  private readonly hips = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly footL = new THREE.Group();
  private readonly footR = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly topPivot = new THREE.Group();
  private readonly eyes: CartoonEye[] = [];
  private readonly brows: THREE.Group[] = [];
  private readonly browBase: Array<{ pos: THREE.Vector3; rot: THREE.Euler }> = [];
  private readonly mouth: CartoonMouth;
  private readonly shadow: THREE.Mesh;
  private readonly animState: FruitAnimState;
  /** Phase 5: where cosmetics attach (body space, follows bob, squash and lean). */
  readonly mount = new THREE.Group();
  /** Eye placements (body space): centre and the direction the eye faces. */
  readonly eyePlacement: Array<{ side: -1 | 1; position: THREE.Vector3; look: THREE.Vector3; radius: number }> = [];
  /** Phase 5: cosmetic animation (tails, capes, the parrot); runs after the design's own. */
  cosmeticAnimate: ((s: FruitAnimState) => void) | null = null;
  private skinLook: SkinUniforms | null = null;
  private skinBase: { metalness: number; roughness: number } | null = null;
  /** Eyelids are skin: they follow the skin look (colour transform done on the CPU). */
  private lidMat!: THREE.MeshPhysicalMaterial;
  private lidBase = new THREE.Color();

  /** Step-rate multiplier; bigger fruits take slower, longer strides. */
  gaitScale = 1;

  // Animation state.
  private time = 0;
  private walkPhase = 0;
  private moveBlend = 0;
  private airBlend = 0;
  private readonly squash: Spring = { value: 1, velocity: 0 };
  private readonly stemX: Spring = { value: 0, velocity: 0 };
  private readonly stemZ: Spring = { value: 0, velocity: 0 };
  private lean = 0;
  private bank = 0;
  private blinkTimer = 2;
  private blinkT = -1;
  private doubleBlink = false;
  private gaze = new THREE.Vector2();
  private gazeTarget = new THREE.Vector2();
  private gazeTimer = 1.5;
  private idleTime = 0;
  private hopTimer = 6;
  private hopT = -1;
  private wasGrounded = true;
  private excitement = 0;
  /** Wave gesture progress 0..1 (-1 = idle). */
  private waveT = -1;
  private waveBlend = 0;
  /** Arms-up cheer after collecting a fruit, 0..1 (-1 = idle). */
  private cheerT = -1;
  /** 0..1: how strongly the fruit looks at the viewer (main menu). */
  private viewerFocus = 0;
  private viewerFocusTarget = 0;
  /** Sustained happiness while the player hovers the Play button. */
  private eager = 0;
  private eagerTarget = 0;

  /**
   * @param detail geometry detail (1 = full rig; ~0.4 builds the coarse version used to bake
   *               distant LOD statues of bots).
   */
  constructor(design: FruitDesign, detail = 1) {
    this.design = design;
    const d = design;
    const seg = (n: number, min = 4) => Math.max(min, Math.round(n * detail));
    if (detail < 1) d.skin.geometry = d.lowSkin ? d.lowSkin() : surfaceGeometry(d.surface, seg(96), seg(72));
    const R = d.radius;
    const C = d.colors;
    this.root.name = d.name;
    this.hips.position.y = d.hipY;
    this.body.position.y = d.bodyY;
    this.root.add(this.hips);
    this.hips.add(this.body);

    /* ---------------- Materials ---------------- */
    const lidMat = glossy(C.lid, C.rim);
    this.lidMat = lidMat;
    this.lidBase.copy(lidMat.color);
    const limbMat = glossy(C.limb, C.rim, { clearcoatRoughness: 0.1 }, 0.25, 2.5);
    const shoeMat = new THREE.MeshPhysicalMaterial({
      color: C.shoe,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.2,
    });
    const browMat = new THREE.MeshStandardMaterial({ color: C.brow, roughness: 0.45 });

    /* ---------------- Body ---------------- */
    d.skin.castShadow = true;
    d.skin.receiveShadow = true;
    this.body.add(d.skin);

    /* ---------------- Eyes, brows, blush ---------------- */
    const eyeR = d.eye.radius;
    const surf = d.surface;
    for (const side of [-1, 1] as const) {
      const eye = new CartoonEye({ radius: eyeR, lidMaterial: lidMat, side, irisColors: C.iris ?? ['#6b1d12', '#1f0507', '#d9703f'], lashColor: C.lash, detail });
      const dir = dirFromAngles(side * d.eye.yaw, d.eye.pitch);
      const pos = surf(dir, new THREE.Vector3());
      eye.root.position.copy(pos).addScaledVector(dir, -eyeR * 0.3);
      // Face mostly forward (cute, slightly cross-eyed look) rather than along the normal.
      const look = dir.clone().lerp(new THREE.Vector3(0, 0.05, 1), d.eye.look ?? 0.55).normalize();
      eye.root.lookAt(eye.root.position.clone().add(look));
      this.body.add(eye.root);
      this.eyes.push(eye);
      this.eyePlacement.push({ side, position: eye.root.position.clone(), look, radius: eyeR });

      const browDir = dirFromAngles(side * d.brow.yaw, d.brow.pitch);
      const brow = createBrow(surf, browDir, d.brow.length, browMat);
      brow.rotateZ(side * (d.brow.tilt ?? -0.12));
      this.body.add(brow);
      this.brows.push(brow);
      this.browBase.push({ pos: brow.position.clone(), rot: brow.rotation.clone() });

      this.body.add(createBlush(surf, R, dirFromAngles(side * d.blush.yaw, d.blush.pitch), d.blush.w, d.blush.h, C.blush));
    }

    /* ---------------- Mouth ---------------- */
    this.mouth = new CartoonMouth(surf, R, dirFromAngles(0, d.mouth.pitch), C.mouth);
    this.body.add(this.mouth.mesh);

    /* ---------------- Arms ---------------- */
    const armScale = d.arm.scale ?? 1;
    for (const side of [-1, 1] as const) {
      const pivot = side < 0 ? this.armL : this.armR;
      const dir = dirFromAngles(side * d.arm.yaw, d.arm.pitch);
      pivot.position.copy(surf(dir, new THREE.Vector3())).addScaledVector(dir, -(d.arm.inset ?? 0.03));
      pivot.scale.setScalar(armScale);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.13, seg(6, 2), seg(12, 5)), limbMat);
      arm.position.y = -0.09;
      arm.castShadow = true;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.078, seg(20, 6), seg(14, 4)), limbMat);
      hand.position.y = -0.2;
      hand.scale.set(1, 0.9, 0.85);
      hand.castShadow = true;
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.034, seg(12, 5), seg(8, 3)), limbMat);
      thumb.position.set(-side * 0.02, -0.17, 0.055);
      pivot.add(arm, hand, thumb);
      this.body.add(pivot);
    }

    /* ---------------- Feet ---------------- */
    const shoeGeo = detail < 1 ? getShoeGeometry().clone() : getShoeGeometry();
    const soleMat = C.sole ? new THREE.MeshPhysicalMaterial({ color: C.sole, roughness: 0.45, clearcoat: 0.4 }) : null;
    const legLen = d.feet.legLength ?? 0.15;
    for (const [foot, side] of [
      [this.footL, -1],
      [this.footR, 1],
    ] as const) {
      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(0, 0.021, 0.03);
      shoe.castShadow = true;
      foot.add(shoe);
      if (soleMat) {
        // Cream sneaker sole peeking out under the shoe.
        const sole = new THREE.Mesh(shoeGeo, soleMat);
        sole.position.set(0, 0.012, 0.03);
        sole.scale.set(1.07, 0.5, 1.05);
        foot.add(sole);
      }
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, legLen, seg(4, 2), seg(10, 5)), limbMat);
      leg.position.set(0, legLen, -0.01);
      leg.castShadow = true;
      foot.add(leg);
      foot.position.x = side * d.feet.spacing;
      foot.scale.setScalar(d.feet.scale ?? 1);
      this.root.add(foot);
    }

    /* ---------------- Top accessory & extras ---------------- */
    if (d.top) {
      this.topPivot.position.copy(d.top.anchor);
      this.topPivot.add(d.top.object);
      this.body.add(this.topPivot);
    }
    for (const e of d.extras ?? []) this.body.add(e);
    this.mount.name = 'CosmeticMount';
    this.body.add(this.mount);

    /* ---------------- Contact shadow ---------------- */
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(d.shadow.w, d.shadow.d).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: softDotTexture(),
        color: '#173010',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.shadow.renderOrder = 2;
    this.root.add(this.shadow);

    this.animState = {
      time: 0,
      dt: 0,
      move: 0,
      air: 0,
      squash: 1,
      localAccel: new THREE.Vector2(),
      turnRate: 0,
      verticalVelocity: 0,
    };
  }

  /* ---------------- Phase 5 cosmetics ---------------- */

  /** Recolour the skin (patches the skin material once; later calls only change uniforms). */
  setSkinLook(look: { hue: number; sat: number; light: number; tintMix: number; tint: string; rainbow?: boolean; sparkle?: number; metalness?: number; roughness?: number }): void {
    const mat = this.design.skin.material as THREE.MeshPhysicalMaterial;
    if (!this.skinLook) {
      this.skinLook = applySkinLook(mat);
      this.skinBase = { metalness: mat.metalness, roughness: mat.roughness };
    }
    const u = this.skinLook;
    u.uSkinA.value.set(look.hue, look.sat, look.light, look.tintMix);
    u.uSkinTint.value.set(look.tint);
    u.uSkinFx.value.set(look.rainbow ? 1 : 0, look.sparkle ?? 0);
    mat.metalness = look.metalness ?? this.skinBase!.metalness;
    mat.roughness = look.roughness ?? this.skinBase!.roughness;
    this.lidMat.color.copy(skinTransform(this.lidBase, look));
  }

  /** True once a cosmetic skin has been applied (the Classic look never patches the material). */
  get skinPatched(): boolean {
    return this.skinLook !== null;
  }

  /** Hide the design's own top (stem, calyx, leaves, the King's crown) under a hat. */
  setTopHidden(hidden: boolean): void {
    this.topPivot.visible = !hidden;
  }

  /** Hide the King's built-in cape and its fur trim (replaced by a cosmetic outfit). */
  setCapeHidden(hidden: boolean): void {
    for (const e of this.design.extras ?? [])
      e.traverse((o) => {
        if (o.name === 'RoyalCape' || o.name === 'RoyalTrim') o.visible = !hidden;
      });
  }

  /** Hide one eye (side -1 = character's right / viewer's left) under an eye patch. */
  setEyeHidden(side: -1 | 1, hidden: boolean): void {
    const i = this.eyePlacement.findIndex((e) => e.side === side);
    if (i >= 0) this.eyes[i].root.visible = !hidden;
  }

  /** Friendly wave with the right hand (main menu). Ignored if a wave is already playing. */
  wave(): void {
    if (this.waveT < 0) this.waveT = 0;
  }

  /** A quick happy hop in place (the controller handles real jumps). */
  bounce(): void {
    if (this.hopT < 0) {
      this.hopT = 0;
      this.squash.velocity -= 2.2;
    }
  }

  /** Happy reaction after collecting a fruit: squash pop, arms up, big smile. */
  cheer(strength = 1): void {
    this.cheerT = 0;
    this.squash.velocity -= 2.4 * strength;
    this.stemX.velocity -= 3 * strength;
    this.excitement = Math.max(this.excitement, 0.75 * strength);
  }

  /** Strong squash impulse (used when this fruit pops out of an evolution). */
  popImpulse(amount: number): void {
    this.squash.velocity += amount;
    this.stemX.velocity -= amount * 1.5;
  }

  /** Show or hide design regalia (King Watermelon's crown and cape). */
  setReveal(k: number): void {
    this.design.reveal?.(k);
  }

  /** Main menu: keep eye contact with the camera instead of wandering around. */
  setViewerFocus(on: boolean): void {
    this.viewerFocusTarget = on ? 1 : 0;
  }

  /** Big smile and brighter eyes, e.g. while the Play button is hovered. */
  setEager(on: boolean): void {
    this.eagerTarget = on ? 1 : 0;
  }

  /** Clear transient animation state (used when a session restarts or a fruit is swapped in). */
  resetPose(): void {
    this.squash.value = 1;
    this.squash.velocity = 0;
    this.stemX.value = this.stemX.velocity = 0;
    this.stemZ.value = this.stemZ.velocity = 0;
    this.walkPhase = this.moveBlend = this.airBlend = 0;
    this.lean = this.bank = 0;
    this.hopT = -1;
    this.hopTimer = 6;
    this.idleTime = 0;
    this.waveT = -1;
    this.waveBlend = 0;
    this.cheerT = -1;
    this.excitement = 0;
    this.wasGrounded = true;
  }

  update(dt: number, a: FruitAnimInput): void {
    this.time += dt;
    const t = this.time;
    const d = this.design;

    /* ---- Locomotion blends ---- */
    this.moveBlend = damp(this.moveBlend, a.grounded ? a.speedNorm : this.moveBlend * 0.5, 10, dt);
    this.airBlend = damp(this.airBlend, a.grounded ? 0 : 1, 14, dt);
    const move = this.moveBlend;
    const stepRate = (5 + 8.5 * a.speedNorm) * this.gaitScale;
    if (a.grounded && a.speedNorm > 0.02) this.walkPhase += dt * stepRate;
    else this.walkPhase = damp(this.walkPhase, Math.round(this.walkPhase / Math.PI) * Math.PI, 8, dt);
    const ph = this.walkPhase;

    /* ---- Landing / take-off impulses ---- */
    if (a.grounded && !this.wasGrounded) {
      this.squash.velocity -= clamp(-a.verticalVelocity * 0.55, 1.5, 6);
      this.stemX.velocity -= 6;
      this.excitement = 1;
    }
    if (!a.grounded && this.wasGrounded && a.verticalVelocity > 1) {
      this.squash.velocity += 3.5;
      this.stemX.velocity += 4;
    }
    this.wasGrounded = a.grounded;

    /* ---- Idle behaviour: occasional happy hop ---- */
    if (move < 0.05 && a.grounded) this.idleTime += dt;
    else this.idleTime = 0;
    this.hopTimer -= dt;
    let hopLift = 0;
    if (this.hopT < 0 && this.hopTimer <= 0 && this.idleTime > 3) {
      this.hopT = 0;
      this.squash.velocity -= 2.2;
    }
    if (this.hopT >= 0) {
      this.hopT += dt / 0.55;
      const k = this.hopT;
      if (k > 0.18 && k < 0.82) hopLift = Math.sin(((k - 0.18) / 0.64) * Math.PI) * 0.12;
      if (k >= 0.82 && k - dt / 0.55 < 0.82) this.squash.velocity -= 2.5;
      if (k >= 1) {
        this.hopT = -1;
        this.hopTimer = 5 + Math.random() * 5;
      }
    }

    /* ---- Squash & stretch ---- */
    const breath = Math.sin(t * 2.3) * 0.022 * (1 - move);
    const stepBounce = Math.abs(Math.sin(ph));
    const stepStretch = (stepBounce - 0.55) * 0.11 * move;
    const airStretch = clamp(a.verticalVelocity * 0.022, -0.1, 0.14) * this.airBlend;
    const hopStretch = hopLift * 0.4;
    stepSpring(this.squash, 1 + breath + stepStretch + airStretch + hopStretch, 220, 9, dt);
    const s = clamp(this.squash.value, 0.72, 1.3);
    const sq = 1 / Math.sqrt(s);
    this.hips.scale.set(sq, s, sq);

    /* ---- Body bob, lean and banking ---- */
    this.body.position.y = d.bodyY + stepBounce * 0.075 * move + hopLift;
    this.lean = damp(this.lean, move * 0.14 + clamp(a.localAccel.y * 0.012, -0.12, 0.12), 8, dt);
    this.bank = damp(this.bank, clamp(-a.turnRate * 0.06, -0.25, 0.25) * move, 8, dt);
    this.hips.rotation.x = this.lean;
    this.hips.rotation.z = this.bank + Math.sin(ph) * 0.05 * move;
    this.body.rotation.y = Math.sin(ph) * 0.08 * move;

    /* ---- Feet (walk cycle) ---- */
    const stride = 0.17;
    for (const [foot, offset] of [
      [this.footL, 0],
      [this.footR, Math.PI],
    ] as const) {
      const fp = ph + offset;
      const swing = Math.sin(fp);
      const lift = Math.max(0, Math.cos(fp)) * 0.11 * move;
      foot.position.z = swing * stride * move + 0.02 + this.airBlend * -0.06;
      foot.position.y = lift + this.airBlend * 0.05 + hopLift * 0.6;
      foot.rotation.x = -Math.cos(fp) * 0.45 * move + this.airBlend * 0.5;
    }

    /* ---- Arms ---- */
    const armSwing = Math.sin(ph) * 0.9 * move;
    const idleSway = Math.sin(t * 1.6) * 0.06 * (1 - move);
    const armsUp = this.airBlend * 1.1 + hopLift * 4;
    this.armL.rotation.set(armSwing, 0, -(0.42 + idleSway + armsUp));
    this.armR.rotation.set(-armSwing, 0, 0.42 + idleSway + armsUp);

    /* ---- Cheer gesture (collection reaction: quick arms-up) ---- */
    if (this.cheerT >= 0) {
      this.cheerT += dt / 0.6;
      const c = Math.sin(Math.min(1, this.cheerT) * Math.PI);
      this.armL.rotation.z -= c * 1.3;
      this.armR.rotation.z += c * 1.3;
      if (this.cheerT >= 1) this.cheerT = -1;
    }

    /* ---- Wave gesture (right hand up, wrist wiggle) ---- */
    let waveEnv = 0;
    if (this.waveT >= 0) {
      this.waveT += dt / 2.1;
      waveEnv = smoothstep(0, 0.14, this.waveT) * (1 - smoothstep(0.82, 1, this.waveT));
      if (this.waveT >= 1) this.waveT = -1;
    }
    this.waveBlend = damp(this.waveBlend, waveEnv, 14, dt);
    if (this.waveBlend > 0.001) {
      const w = this.waveBlend;
      const wiggle = Math.sin(t * 11) * 0.38;
      this.armR.rotation.z = lerp(this.armR.rotation.z, 2.55 + wiggle, w);
      this.armR.rotation.x = lerp(this.armR.rotation.x, -0.35, w);
      this.armL.rotation.z = lerp(this.armL.rotation.z, -0.3, w * 0.6);
      this.hips.rotation.z += -0.07 * w + Math.sin(t * 5.5) * 0.015 * w;
    }

    /* ---- Top accessory secondary motion ---- */
    const springK = d.top?.spring ?? 1;
    stepSpring(this.stemX, clamp(-a.localAccel.y * 0.02, -0.4, 0.4) - move * 0.12, 90, 6, dt);
    stepSpring(this.stemZ, clamp(a.localAccel.x * 0.02, -0.4, 0.4) + Math.sin(ph) * 0.05 * move, 90, 6, dt);
    this.topPivot.rotation.x = (this.stemX.value + (s - 1) * -1.2) * springK;
    this.topPivot.rotation.z = this.stemZ.value * springK;

    /* ---- Face: blinking, gaze, expressions ---- */
    this.excitement = damp(this.excitement, 0, 1.5, dt);
    this.blinkTimer -= dt;
    if (this.blinkT < 0 && this.blinkTimer <= 0) {
      this.blinkT = 0;
      this.doubleBlink = Math.random() < 0.22;
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt / 0.17;
      blink = Math.sin(Math.min(1, this.blinkT) * Math.PI);
      if (this.blinkT >= 1) {
        if (this.doubleBlink) {
          this.blinkT = 0;
          this.doubleBlink = false;
        } else {
          this.blinkT = -1;
          this.blinkTimer = 1.8 + Math.random() * 3.4;
        }
      }
    }

    this.viewerFocus = damp(this.viewerFocus, this.viewerFocusTarget, 3, dt);
    this.eager = damp(this.eager, this.eagerTarget, 5, dt);
    this.gazeTimer -= dt;
    if (move > 0.2) {
      this.gazeTarget.set(-a.turnRate * 0.06, -0.05);
    } else if (this.gazeTimer <= 0) {
      this.gazeTarget.set((Math.random() - 0.5) * 0.55, (Math.random() - 0.4) * 0.3);
      if (Math.random() < 0.35) this.gazeTarget.set(0, 0.02);
      this.gazeTimer = 1.2 + Math.random() * 2.2;
    }
    // In the menu the gaze mostly holds eye contact, with small glances away.
    const vf = this.viewerFocus;
    const gx = lerp(this.gazeTarget.x, this.gazeTarget.x * 0.25, vf);
    const gy = lerp(this.gazeTarget.y, 0.02 + this.gazeTarget.y * 0.2, vf);
    this.gaze.x = damp(this.gaze.x, clamp(gx, -0.32, 0.32), 12, dt);
    this.gaze.y = damp(this.gaze.y, clamp(gy, -0.2, 0.2), 12, dt);

    // Happy squint while running or after landing; wide eyes when airborne. Waving and
    // eagerness only brighten the smile: up close (menu) a squint reads as sleepy.
    const squint = clamp(move * 0.6 + this.excitement * 0.8, 0, 1);
    const happy = clamp(squint + this.waveBlend * 0.7 + this.eager * 0.9, 0, 1);
    const wide = clamp(this.eager * 0.6 + this.waveBlend * 0.3, 0, 1);
    const surprised = this.airBlend;
    const upperOpen = lerp(0.3, 0.55, squint) - surprised * 0.12 - wide * 0.06;
    const lowerOpen = lerp(2.85, 2.45, squint) + surprised * 0.1;
    const closed = 1.75;
    const upper = lerp(upperOpen, closed, blink);
    const lower = lerp(lowerOpen, closed + 0.02, blink);
    for (const eye of this.eyes) {
      eye.setLids(upper, lower);
      eye.setGaze(this.gaze.x, this.gaze.y);
    }

    // Brows lift with surprise/excitement.
    this.brows.forEach((brow, i) => {
      const side = i === 0 ? -1 : 1;
      const base = this.browBase[i];
      brow.position.copy(base.pos);
      brow.position.y += 0.025 * surprised + 0.012 * happy + Math.sin(t * 2.3) * 0.002;
      brow.rotation.copy(base.rot);
      brow.rotateZ(side * (-0.1 * surprised + 0.06 * happy));
    });

    // Mouth.
    const talk = 0.03 * Math.sin(t * 2.3);
    this.mouth.open = lerp(0.62 + talk, 0.95, happy) + surprised * 0.35 + hopLift * 2;
    this.mouth.smile = lerp(1, 0.75, surprised);
    this.mouth.width = lerp(0.21, 0.24, happy) - surprised * 0.06;
    this.mouth.update();

    /* ---- Contact shadow ---- */
    const h = Math.max(0, a.heightAboveGround) / Math.max(0.01, this.root.scale.y);
    const sh = 1 / (1 + h * 1.2);
    this.shadow.position.y = -h + 0.03;
    this.shadow.scale.setScalar(sh * (1 + (1 - s) * 0.6));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.5 * sh;

    /* ---- Design-specific animation (capes, crowns, ...) and cosmetics ---- */
    if (d.animate || this.cosmeticAnimate) {
      const st = this.animState;
      st.time = t;
      st.dt = dt;
      st.move = move;
      st.air = this.airBlend;
      st.squash = s;
      st.localAccel.copy(a.localAccel);
      st.turnRate = a.turnRate;
      st.verticalVelocity = a.verticalVelocity;
      d.animate?.(st);
      this.cosmeticAnimate?.(st);
    }
  }
}
