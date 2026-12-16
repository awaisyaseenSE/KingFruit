import * as THREE from 'three';
import { cherrySkinTexture, leafTexture, softDotTexture } from '../materials/Textures';
import { applyRimLight } from '../materials/ShaderPatches';
import { taperedTube } from '../utils/geometry';
import { clamp, damp, lerp, smoothstep, stepSpring, type Spring } from '../utils/math';
import { CartoonEye } from './parts/CartoonEye';
import { CartoonMouth, createBlush, createBrow, dirFromAngles } from './parts/FaceFeatures';

/**
 * Cherry — the playable hero of Phase 1.
 *
 * Hierarchy (character faces +Z):
 *   root                     world position / heading (set by the controller)
 *   ├ shadow                 soft contact shadow on the ground
 *   ├ footL / footR          legs + glossy shoes, animated by the walk cycle
 *   └ hips                   squash & stretch + lean pivot (at the bottom of the body)
 *       └ body               bob offset
 *           ├ skin           deformed sphere with a stem dimple
 *           ├ eyes, brows, mouth, blush
 *           ├ armL / armR    shoulder pivots
 *           └ stemPivot      stem + leaf with spring wobble
 */

const R = 0.56; // body radius
const HIP_Y = 0.2; // body bottom above the ground

/** Maps a unit direction from the body centre to the cherry's surface. */
function cherrySurface(dir: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const theta = Math.acos(clamp(dir.y, -1, 1));
  // Gentle heart-ish widening around the upper middle, slightly flatter top/bottom.
  let r = R * (1 + 0.03 * Math.sin(theta * 2) ** 2);
  // Stem dimple.
  const dip = Math.exp(-((theta / 0.34) ** 2)) * 0.16 * R;
  out.set(dir.x * r * 1.04, dir.y * r * 0.95 - dip, dir.z * r);
  return out;
}

export interface CherryAnimInput {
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

export class CherryCharacter {
  readonly root = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly footL = new THREE.Group();
  private readonly footR = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly stemPivot = new THREE.Group();
  private readonly eyes: CartoonEye[] = [];
  private readonly brows: THREE.Group[] = [];
  private readonly browBase: Array<{ pos: THREE.Vector3; rot: THREE.Euler }> = [];
  private readonly mouth: CartoonMouth;
  private readonly shadow: THREE.Mesh;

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
  /** 0..1: how strongly the cherry looks at the viewer (main menu). */
  private viewerFocus = 0;
  private viewerFocusTarget = 0;
  /** Sustained happiness while the player hovers the Play button. */
  private eager = 0;
  private eagerTarget = 0;

  constructor() {
    this.root.name = 'Cherry';
    this.hips.position.y = HIP_Y;
    this.body.position.y = R * 0.95;
    this.root.add(this.hips);
    this.hips.add(this.body);

    /* ---------------- Materials ---------------- */
    const skinMat = new THREE.MeshPhysicalMaterial({
      map: cherrySkinTexture(),
      roughness: 0.26,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.15,
    });
    applyRimLight(skinMat, { color: '#ff5468', power: 2.4, strength: 0.32 });
    const lidMat = new THREE.MeshPhysicalMaterial({
      color: '#c9182b',
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.1,
    });
    applyRimLight(lidMat, { color: '#ff5468', power: 2.4, strength: 0.25 });
    const limbMat = new THREE.MeshPhysicalMaterial({
      color: '#b5101f',
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.1,
    });
    applyRimLight(limbMat, { color: '#ff5468', power: 2.5, strength: 0.25 });
    const shoeMat = new THREE.MeshPhysicalMaterial({
      color: '#8e0b1a',
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.2,
    });
    const browMat = new THREE.MeshStandardMaterial({ color: '#4a0a14', roughness: 0.45 });

    /* ---------------- Body ---------------- */
    const bodyGeo = new THREE.SphereGeometry(1, 96, 72);
    bodyGeo.rotateY(-Math.PI / 2); // move the UV seam to the back
    const p = bodyGeo.getAttribute('position') as THREE.BufferAttribute;
    const dir = new THREE.Vector3();
    const out = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      dir.fromBufferAttribute(p, i).normalize();
      cherrySurface(dir, out);
      p.setXYZ(i, out.x, out.y, out.z);
    }
    bodyGeo.computeVertexNormals();
    const skin = new THREE.Mesh(bodyGeo, skinMat);
    skin.name = 'CherrySkin';
    skin.castShadow = true;
    skin.receiveShadow = true;
    this.body.add(skin);

    /* ---------------- Eyes ---------------- */
    const eyeR = 0.19;
    for (const side of [-1, 1] as const) {
      const eye = new CartoonEye({
        radius: eyeR,
        lidMaterial: lidMat,
        side,
        irisColors: ['#6b1d12', '#1f0507', '#d9703f'],
      });
      const d = dirFromAngles(side * 0.38, 0.1);
      const surf = cherrySurface(d, new THREE.Vector3());
      eye.root.position.copy(surf).addScaledVector(d, -eyeR * 0.3);
      // Face mostly forward (cute, slightly cross-eyed look) rather than along the normal.
      const look = d.clone().lerp(new THREE.Vector3(0, 0.05, 1), 0.55).normalize();
      eye.root.lookAt(eye.root.position.clone().add(look));
      this.body.add(eye.root);
      this.eyes.push(eye);

      const browDir = dirFromAngles(side * 0.37, 0.6);
      const brow = createBrow(cherrySurface, browDir, 0.13, browMat);
      brow.rotateZ(side * -0.12);
      this.body.add(brow);
      this.brows.push(brow);
      this.browBase.push({ pos: brow.position.clone(), rot: brow.rotation.clone() });

      const blush = createBlush(cherrySurface, R, dirFromAngles(side * 0.66, -0.4), 0.17, 0.1, '#ffb3c4');
      this.body.add(blush);
    }

    /* ---------------- Mouth ---------------- */
    this.mouth = new CartoonMouth(cherrySurface, R, dirFromAngles(0, -0.22));
    this.body.add(this.mouth.mesh);

    /* ---------------- Arms ---------------- */
    for (const side of [-1, 1] as const) {
      const pivot = side < 0 ? this.armL : this.armR;
      const d = dirFromAngles(side * 1.42, -0.22);
      pivot.position.copy(cherrySurface(d, new THREE.Vector3())).addScaledVector(d, -0.03);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.13, 6, 12), limbMat);
      arm.position.y = -0.09;
      arm.castShadow = true;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.078, 20, 14), limbMat);
      hand.position.y = -0.2;
      hand.scale.set(1, 0.9, 0.85);
      hand.castShadow = true;
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 8), limbMat);
      thumb.position.set(-side * 0.02, -0.17, 0.055);
      pivot.add(arm, hand, thumb);
      this.body.add(pivot);
    }

    /* ---------------- Feet ---------------- */
    const shoeGeo = new THREE.SphereGeometry(1, 28, 18);
    const sp = shoeGeo.getAttribute('position') as THREE.BufferAttribute;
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
    shoeGeo.computeVertexNormals();
    for (const [foot, side] of [
      [this.footL, -1],
      [this.footR, 1],
    ] as const) {
      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(0, 0.021, 0.03);
      shoe.castShadow = true;
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.15, 4, 10), limbMat);
      leg.position.set(0, 0.15, -0.01);
      leg.castShadow = true;
      foot.add(shoe, leg);
      foot.position.x = side * 0.17;
      this.root.add(foot);
    }

    /* ---------------- Stem & leaf ---------------- */
    const top = cherrySurface(new THREE.Vector3(0, 1, 0), new THREE.Vector3());
    this.stemPivot.position.copy(top).add(new THREE.Vector3(0, -0.02, 0));
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.015, 0.16, -0.02),
      new THREE.Vector3(0.07, 0.33, -0.05),
      new THREE.Vector3(0.16, 0.44, -0.07),
    ]);
    const stemGeo = taperedTube(stemCurve, 24, 10, (t) => lerp(0.036, 0.022, t) + Math.exp(-t * 18) * 0.02);
    const stemColors: number[] = [];
    const sc = new THREE.Color();
    const sPos = stemGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const t = clamp(sPos.getY(i) / 0.45, 0, 1);
      sc.set('#3f7524').lerp(new THREE.Color('#7fb342'), smoothstep(0, 0.6, t)).lerp(new THREE.Color('#8a6a2e'), smoothstep(0.85, 1, t) * 0.6);
      stemColors.push(sc.r, sc.g, sc.b);
    }
    stemGeo.setAttribute('color', new THREE.Float32BufferAttribute(stemColors, 3));
    const stem = new THREE.Mesh(
      stemGeo,
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    );
    stem.castShadow = true;
    this.stemPivot.add(stem);

    const leaf = new THREE.Mesh(
      this.leafGeometry(0.56, 0.27),
      new THREE.MeshPhysicalMaterial({
        map: leafTexture(),
        roughness: 0.38,
        clearcoat: 0.6,
        clearcoatRoughness: 0.25,
        side: THREE.DoubleSide,
        envMapIntensity: 0.9,
      }),
    );
    leaf.castShadow = true;
    const leafPivot = new THREE.Group();
    leafPivot.position.copy(stemCurve.getPointAt(0.72));
    leafPivot.rotation.set(0.15, -0.5, -0.55);
    leafPivot.add(leaf);
    this.stemPivot.add(leafPivot);
    this.body.add(this.stemPivot);

    /* ---------------- Contact shadow ---------------- */
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 1.1).rotateX(-Math.PI / 2),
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
  }

  /** Almond leaf: grid along its length, folded along the midrib and gently curled. */
  private leafGeometry(length: number, width: number): THREE.BufferGeometry {
    const nu = 16;
    const nv = 8;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const half = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.05)), 0.85) * width * 0.5 * (1 - 0.25 * u);
      for (let j = 0; j <= nv; j++) {
        const v = (j / nv) * 2 - 1;
        const x = u * length;
        const z = v * half;
        const y = Math.abs(v) * half * 0.45 - u * u * 0.06 + Math.sin(u * Math.PI) * 0.04;
        pos.push(x, y, z);
        uvs.push(v * 0.5 + 0.5, u);
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = i * (nv + 1) + j;
        const b = a + nv + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** Visual radius used by the controller for collisions. */
  static readonly collisionRadius = 0.45;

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

  /** Main menu: keep eye contact with the camera instead of wandering around. */
  setViewerFocus(on: boolean): void {
    this.viewerFocusTarget = on ? 1 : 0;
  }

  /** Big smile and brighter eyes, e.g. while the Play button is hovered. */
  setEager(on: boolean): void {
    this.eagerTarget = on ? 1 : 0;
  }

  /** Clear transient animation state (used when a session restarts). */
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
    this.excitement = 0;
    this.wasGrounded = true;
  }

  update(dt: number, a: CherryAnimInput): void {
    this.time += dt;
    const t = this.time;

    /* ---- Locomotion blends ---- */
    this.moveBlend = damp(this.moveBlend, a.grounded ? a.speedNorm : this.moveBlend * 0.5, 10, dt);
    this.airBlend = damp(this.airBlend, a.grounded ? 0 : 1, 14, dt);
    const move = this.moveBlend;
    const stepRate = 5 + 8.5 * a.speedNorm;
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
    this.body.position.y = R * 0.95 + stepBounce * 0.075 * move + hopLift;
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

    /* ---- Stem secondary motion ---- */
    stepSpring(this.stemX, clamp(-a.localAccel.y * 0.02, -0.4, 0.4) - move * 0.12, 90, 6, dt);
    stepSpring(this.stemZ, clamp(a.localAccel.x * 0.02, -0.4, 0.4) + Math.sin(ph) * 0.05 * move, 90, 6, dt);
    this.stemPivot.rotation.x = this.stemX.value + (s - 1) * -1.2;
    this.stemPivot.rotation.z = this.stemZ.value;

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
    const h = Math.max(0, a.heightAboveGround);
    const sh = 1 / (1 + h * 1.2);
    this.shadow.position.y = -h + 0.03;
    this.shadow.scale.setScalar(sh * (1 + (1 - s) * 0.6));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.5 * sh;
  }
}
