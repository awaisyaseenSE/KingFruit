import * as THREE from 'three';
import type { CollisionWorld } from '../physics/Colliders';
import { groundHeight } from '../world/WorldLayout';
import { angleDelta, clamp, damp, dampAngle } from '../utils/math';
import type { FruitAnimInput } from './FruitCharacter';

/**
 * Kinematic character motor: smooth acceleration/deceleration, responsive turning,
 * a small hop, ground following (terrain, platform steps, bridge arch) and collisions.
 * Produces the animation inputs consumed by the character rig.
 */

export interface MoveIntent {
  /** Desired move direction in world XZ, length 0..1 (analog). */
  x: number;
  z: number;
  jump: boolean;
}

export const MOVE_TUNING = {
  maxSpeed: 6.2,
  acceleration: 26,
  deceleration: 22,
  /** Extra acceleration when reversing direction so turns feel snappy. */
  reverseBoost: 1.8,
  turnRate: 13,
  gravity: 26,
  jumpSpeed: 7.4,
  coyoteTime: 0.12,
  jumpBuffer: 0.14,
  /** Max ledge the character steps up without jumping (platform tiers are 0.42). */
  stepUp: 0.5,
};

export type MoveTuning = typeof MOVE_TUNING;

export class CharacterController {
  /** Live tuning; evolution stages replace it via `setTuning`. Starts as the cherry's. */
  readonly tuning: MoveTuning = { ...MOVE_TUNING };
  /** Temporary multiplier on max speed (e.g. 0.35 during an evolution). */
  speedScale = 1;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  heading = Math.PI; // facing -Z (toward the platform) at spawn
  grounded = true;

  private coyote = 0;
  /** Downward speed at the moment of landing; reported for exactly one frame. */
  private landingImpact = 0;
  private jumpBuffer = 0;
  private prevHeading = Math.PI;
  private readonly prevVel = new THREE.Vector2();
  private readonly accelSmoothed = new THREE.Vector2();
  private readonly normal = { x: 0, z: 0 };
  readonly anim: FruitAnimInput = {
    speed: 0,
    speedNorm: 0,
    grounded: true,
    verticalVelocity: 0,
    localAccel: new THREE.Vector2(),
    turnRate: 0,
    heightAboveGround: 0,
  };

  constructor(
    private readonly collisions: CollisionWorld,
    /** Collision radius (m); grows with each evolution stage. */
    public radius: number,
  ) {}

  setTuning(t: Partial<MoveTuning>): void {
    Object.assign(this.tuning, t);
  }

  spawn(at: THREE.Vector3, heading = Math.PI): void {
    this.position.set(at.x, groundHeight(at.x, at.z), at.z);
    this.velocity.set(0, 0, 0);
    this.heading = this.prevHeading = heading;
    this.grounded = true;
  }

  update(dt: number, intent: MoveIntent): void {
    const T = this.tuning;
    const vx = this.velocity.x;
    const vz = this.velocity.z;

    /* ---- Horizontal acceleration ---- */
    const len = Math.hypot(intent.x, intent.z);
    const ix = len > 1 ? intent.x / len : intent.x;
    const iz = len > 1 ? intent.z / len : intent.z;
    const maxSpeed = T.maxSpeed * this.speedScale;
    const tx = ix * maxSpeed;
    const tz = iz * maxSpeed;
    let rate = len > 0.01 ? T.acceleration : T.deceleration;
    if (len > 0.01 && vx * tx + vz * tz < 0) rate *= T.reverseBoost;
    if (!this.grounded) rate *= 0.6;
    const dx = tx - vx;
    const dz = tz - vz;
    const dl = Math.hypot(dx, dz);
    const maxStep = rate * dt;
    if (dl > maxStep) {
      this.velocity.x += (dx / dl) * maxStep;
      this.velocity.z += (dz / dl) * maxStep;
    } else {
      this.velocity.x = tx;
      this.velocity.z = tz;
    }

    /* ---- Integrate + collide ---- */
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    if (this.collisions.resolve(this.position, this.radius, this.normal)) {
      const vn = this.velocity.x * this.normal.x + this.velocity.z * this.normal.z;
      if (vn < 0) {
        this.velocity.x -= this.normal.x * vn;
        this.velocity.z -= this.normal.z * vn;
      }
    }

    /* ---- Vertical: jump, gravity, ground follow ---- */
    const ground = groundHeight(this.position.x, this.position.z);
    this.coyote = this.grounded ? T.coyoteTime : this.coyote - dt;
    this.jumpBuffer = intent.jump ? T.jumpBuffer : this.jumpBuffer - dt;

    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.velocity.y = T.jumpSpeed;
      this.grounded = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
    }

    if (this.grounded) {
      if (ground > this.position.y + T.stepUp) {
        // Too tall to step onto — treat like a wall (rare with current layout).
        this.position.y = ground;
      } else if (ground < this.position.y - 0.35) {
        this.grounded = false; // walked off a ledge
      } else if (ground > this.position.y) {
        this.position.y = damp(this.position.y, ground, 28, dt); // step up smoothly
      } else {
        this.position.y = ground; // stick to slopes going down
      }
      if (this.grounded) this.velocity.y = 0;
    }
    if (!this.grounded) {
      this.velocity.y -= T.gravity * dt;
      this.position.y += this.velocity.y * dt;
      if (this.position.y <= ground) {
        this.landingImpact = this.velocity.y; // impact speed for the landing squash
        this.position.y = ground;
        this.velocity.y = 0;
        this.grounded = true;
      }
    }

    /* ---- Heading ---- */
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    if (speed > 0.25 && len > 0.01) {
      const target = Math.atan2(this.velocity.x, this.velocity.z);
      this.heading = dampAngle(this.heading, target, T.turnRate, dt);
    }
    const turnRate = dt > 0 ? angleDelta(this.prevHeading, this.heading) / dt : 0;
    this.prevHeading = this.heading;

    /* ---- Animation inputs ---- */
    const ax = dt > 0 ? (this.velocity.x - this.prevVel.x) / dt : 0;
    const az = dt > 0 ? (this.velocity.z - this.prevVel.y) / dt : 0;
    this.prevVel.set(this.velocity.x, this.velocity.z);
    this.accelSmoothed.x = damp(this.accelSmoothed.x, ax, 10, dt);
    this.accelSmoothed.y = damp(this.accelSmoothed.y, az, 10, dt);
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    // Local frame: forward = (sin, cos), right = (cos, -sin).
    const localForward = this.accelSmoothed.x * sin + this.accelSmoothed.y * cos;
    const localRight = this.accelSmoothed.x * cos - this.accelSmoothed.y * sin;

    const a = this.anim;
    a.speed = speed;
    a.speedNorm = clamp(speed / T.maxSpeed, 0, 1);
    a.grounded = this.grounded;
    a.verticalVelocity = this.grounded ? this.landingImpact : this.velocity.y;
    this.landingImpact = 0;
    a.localAccel.set(localRight, localForward);
    a.turnRate = turnRate;
    a.heightAboveGround = this.position.y - ground;
  }
}
