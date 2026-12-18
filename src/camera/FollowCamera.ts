import * as THREE from 'three';
import { angleDelta, clamp, damp, dampAngle } from '../utils/math';

/** Auto-follow: how fast the camera swings behind the direction of travel (1/s at full speed). */
const FOLLOW_RATE = 1.7;
/** Seconds after a manual orbit before auto-follow resumes. */
const MANUAL_HOLD = 1.6;
/** Seconds of running before auto-follow reaches full strength. */
const FOLLOW_RAMP = 0.6;
/** Stick directions within this angle of "forward" steer with the camera (radians, 60°). */
const FORWARDISH = Math.PI / 3;
import { groundHeight } from '../world/WorldLayout';

/**
 * Smooth elevated third-person camera. Follows a look-ahead point in front of the
 * player, orbits on user input, and never dips below the terrain.
 */
export class FollowCamera {
  static readonly DEFAULT_PITCH = 0.44;
  readonly camera: THREE.PerspectiveCamera;
  yaw = 0; // 0 = camera south of the player (+Z), looking north (-Z)
  pitch = FollowCamera.DEFAULT_PITCH;
  distance = 9.5;
  /** Starting distance after a reset (Settings → camera distance). */
  preferredDistance = 9.5;
  /** Look-ahead strength; lowered by the Reduce Motion setting. */
  lookAheadScale = 1;
  /** The damped point the camera looks at (player + look-ahead). */
  readonly target = new THREE.Vector3();
  /** Evolution stage framing: distance multiplier and look-at height, eased toward targets. */
  private zoom = 1;
  private zoomTarget = 1;
  private height = 1;
  private heightTarget = 1;
  private readonly lookAhead = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private initialised = false;
  /**
   * Input frame for camera-relative movement. It follows the camera, except that it stays put
   * while a sideways or backward direction is held, so auto-follow can swing the camera around
   * without the "back" direction swinging with it (which would make the fruit run in circles).
   * It snaps back to the camera when the controls are released or the direction changes a lot.
   */
  private moveYaw = 0;
  private lockAngle: number | null = null;
  /** Time left before auto-follow resumes after the player orbited the camera by hand. */
  private manualHold = 0;
  /** Swing the camera behind the direction of travel (off while the player orbits manually). */
  autoFollow = true;
  /** Auto-follow speed multiplier (halved by the Reduce Motion setting). */
  followScale = 1;
  /** 0..1 ramp while moving, so a quick step back doesn't whip the camera round. */
  private followRamp = 0;

  static readonly MIN_DISTANCE = 7;
  static readonly MAX_DISTANCE = 18;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 900);
  }

  /** Unit vectors for camera-relative movement on the ground plane. */
  get forward(): THREE.Vector2 {
    return new THREE.Vector2(-Math.sin(this.yaw), -Math.cos(this.yaw));
  }

  get right(): THREE.Vector2 {
    return new THREE.Vector2(Math.cos(this.yaw), -Math.sin(this.yaw));
  }

  /** Forward / right of the movement input frame (see `moveYaw`). */
  get inputForward(): THREE.Vector2 {
    return new THREE.Vector2(-Math.sin(this.moveYaw), -Math.cos(this.moveYaw));
  }

  get inputRight(): THREE.Vector2 {
    return new THREE.Vector2(Math.cos(this.moveYaw), -Math.sin(this.moveYaw));
  }

  /**
   * Update the movement input frame from this frame's stick/keys (x = right, y = forward).
   * Call before reading `inputForward` / `inputRight`.
   */
  updateInputFrame(dt: number, moveX: number, moveY: number): void {
    if (Math.hypot(moveX, moveY) < 0.12) {
      this.moveYaw = this.yaw;
      this.lockAngle = null;
      return;
    }
    const a = Math.atan2(moveX, moveY); // 0 = forward, +π/2 = right, ±π = back
    if (this.lockAngle === null || Math.abs(angleDelta(this.lockAngle, a)) > FORWARDISH) {
      // New or clearly changed direction: read it relative to what is on screen now.
      this.moveYaw = this.yaw;
      this.lockAngle = a;
    } else if (Math.abs(a) < FORWARDISH) {
      // Forward-ish: steer with the camera (W+D curves round, like a chase camera).
      this.moveYaw = dampAngle(this.moveYaw, this.yaw, FOLLOW_RATE * 1.6, dt);
    }
    // Sideways / backward: keep the frame, so the fruit keeps its course while the camera swings.
  }

  /**
   * Auto-follow: ease the camera round behind the direction of travel, scaled by speed so a small
   * step back doesn't spin the view. Paused for a moment after a manual orbit.
   */
  follow(dt: number, vel: THREE.Vector3, refSpeed: number): void {
    if (this.manualHold > 0) {
      this.manualHold -= dt;
      return;
    }
    if (!this.autoFollow) return;
    const speed = Math.hypot(vel.x, vel.z);
    if (speed < 1) {
      this.followRamp = 0;
      return;
    }
    this.followRamp = Math.min(1, this.followRamp + dt / FOLLOW_RAMP);
    const behind = Math.atan2(-vel.x, -vel.z);
    const ramp = this.followRamp * this.followRamp * (3 - 2 * this.followRamp);
    const strength = clamp((speed - 1) / Math.max(1, refSpeed - 1), 0, 1) * ramp;
    this.yaw = dampAngle(this.yaw, behind, FOLLOW_RATE * this.followScale * strength, dt);
  }

  /** Frame a bigger or smaller character; eases over about a second unless `instant`. */
  setStageFraming(zoom: number, height: number, instant = false): void {
    this.zoomTarget = zoom;
    this.heightTarget = height;
    if (instant) {
      this.zoom = zoom;
      this.height = height;
    }
  }

  /** Current distance including the stage zoom. */
  get effectiveDistance(): number {
    return this.distance * this.zoom;
  }

  /** Back to the default framing behind the player; the next update snaps instead of easing. */
  reset(yaw = 0): void {
    this.yaw = yaw;
    this.moveYaw = yaw;
    this.lockAngle = null;
    this.manualHold = 0;
    this.followRamp = 0;
    this.pitch = FollowCamera.DEFAULT_PITCH;
    this.distance = this.preferredDistance;
    this.initialised = false;
  }

  applyInput(yawDelta: number, pitchDelta: number, zoomDelta: number): void {
    this.yaw += yawDelta;
    if (yawDelta !== 0) {
      // A manual orbit turns the controls with it and pauses auto-follow briefly.
      this.moveYaw += yawDelta;
      this.manualHold = MANUAL_HOLD;
    }
    this.pitch = clamp(this.pitch + pitchDelta, 0.3, 1.1);
    this.distance = clamp(this.distance + zoomDelta, FollowCamera.MIN_DISTANCE, FollowCamera.MAX_DISTANCE);
  }

  update(dt: number, playerPos: THREE.Vector3, playerVel: THREE.Vector3): void {
    // Look slightly ahead of the player so the path in front is visible.
    const ahead = 0.32 * this.lookAheadScale;
    this.lookAhead.set(playerVel.x * ahead, 0, playerVel.z * ahead);
    this.zoom = damp(this.zoom, this.zoomTarget, 2.2, dt);
    this.height = damp(this.height, this.heightTarget, 2.2, dt);
    const goal = this.desired.copy(playerPos).add(this.lookAhead);
    goal.y += this.height;

    if (!this.initialised) {
      this.target.copy(goal);
      this.initialised = true;
    }
    this.target.x = damp(this.target.x, goal.x, 5, dt);
    this.target.z = damp(this.target.z, goal.z, 5, dt);
    this.target.y = damp(this.target.y, goal.y, 3.5, dt);

    const dist = this.distance * this.zoom;
    const horiz = Math.cos(this.pitch) * dist;
    const cx = this.target.x + Math.sin(this.yaw) * horiz;
    const cz = this.target.z + Math.cos(this.yaw) * horiz;
    let cy = this.target.y + Math.sin(this.pitch) * dist;
    cy = Math.max(cy, groundHeight(cx, cz) + 1.2);
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    // Portrait phones: widen the view so the character keeps context.
    this.camera.fov = aspect < 0.8 ? 55 : aspect < 1.2 ? 47 : 40;
    this.camera.updateProjectionMatrix();
  }
}
