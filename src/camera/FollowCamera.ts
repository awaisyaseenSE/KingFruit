import * as THREE from 'three';
import { clamp, damp } from '../utils/math';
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
    this.pitch = FollowCamera.DEFAULT_PITCH;
    this.distance = this.preferredDistance;
    this.initialised = false;
  }

  applyInput(yawDelta: number, pitchDelta: number, zoomDelta: number): void {
    this.yaw += yawDelta;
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
