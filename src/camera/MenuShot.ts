import * as THREE from 'three';
import { damp } from '../utils/math';

/**
 * Main-menu camera composition: a low, close hero shot of the cherry facing the viewer, with
 * the cobblestone path and the Royal Platform behind it.
 *
 * - Landscape: the cherry is pushed right with a projection view offset (no perspective
 *   change), leaving the left side for the logo and buttons.
 * - Portrait: the cherry is centred between the logo (top) and the Play button (bottom).
 *
 * Phase 5 adds the Wardrobe framing: a front-on, full-body shot of the previewed fruit (scaled
 * to its evolution stage), pushed left (landscape) or up (portrait) to make room for the shop
 * panel. Switching between framings eases smoothly.
 *
 * A very slow drift keeps the shot alive; Reduce Motion turns it off.
 */
export class MenuShot {
  readonly position = new THREE.Vector3();
  readonly target = new THREE.Vector3();
  /** Subject offset as a fraction of the viewport (x: + = right, y: + = down). */
  offsetX = 0;
  offsetY = 0;
  calm = false;
  mode: 'menu' | 'wardrobe' = 'menu';
  /** Scale of the subject (evolution stage) for the Wardrobe framing. */
  subjectScale = 1;
  private initialised = false;
  private readonly goalPos = new THREE.Vector3();
  private readonly goalTarget = new THREE.Vector3();
  private goalX = 0;
  private goalY = 0;

  /** Jump straight to the current framing on the next update (no easing). */
  snap(): void {
    this.initialised = false;
  }

  update(time: number, focus: THREE.Vector3, aspect: number, dt = 0): void {
    const portrait = aspect < 1.05;
    let dist: number;
    let height: number;
    let lookY: number;
    let angle: number;
    if (this.mode === 'wardrobe') {
      const s = this.subjectScale;
      if (portrait) {
        dist = 5.4 * s + 1.1;
        height = 0.7 * s;
        lookY = 0.78 * s;
        angle = 0.12;
        this.goalX = 0;
        this.goalY = -0.25;
      } else {
        dist = 3.5 * s + 0.8;
        height = 0.62 * s;
        lookY = 0.86 * s;
        angle = 0.14;
        this.goalX = aspect > 1.6 ? -0.21 : -0.23;
        this.goalY = 0.04;
      }
    } else if (portrait) {
      dist = 4.5;
      height = 1.05;
      lookY = 0.86;
      angle = 0.18;
      this.goalX = 0;
      this.goalY = aspect < 0.62 ? 0.035 : 0.02;
    } else {
      // Wider screens get a little more distance so the platform reads behind the cherry.
      // Camera on the west side of the carpet: the Royal Platform and its halo sit in the
      // open middle of the screen, between the menu column and the cherry.
      dist = aspect > 1.9 ? 4.4 : 4.1;
      height = 1.08;
      lookY = 0.8;
      angle = -0.26;
      this.goalX = aspect > 1.45 ? 0.17 : 0.2;
      this.goalY = 0.02;
    }
    if (!this.calm) {
      angle += Math.sin(time * 0.16) * 0.06;
      height += Math.sin(time * 0.23 + 1.3) * 0.05;
      dist += Math.sin(time * 0.11) * 0.12;
    }
    this.goalPos.set(focus.x + Math.sin(angle) * dist, focus.y + height + 0.45, focus.z + Math.cos(angle) * dist);
    this.goalTarget.set(focus.x, focus.y + lookY, focus.z);
    if (!this.initialised || dt <= 0) {
      this.initialised = true;
      this.position.copy(this.goalPos);
      this.target.copy(this.goalTarget);
      this.offsetX = this.goalX;
      this.offsetY = this.goalY;
      return;
    }
    const k = 5;
    this.position.set(damp(this.position.x, this.goalPos.x, k, dt), damp(this.position.y, this.goalPos.y, k, dt), damp(this.position.z, this.goalPos.z, k, dt));
    this.target.set(damp(this.target.x, this.goalTarget.x, k, dt), damp(this.target.y, this.goalTarget.y, k, dt), damp(this.target.z, this.goalTarget.z, k, dt));
    this.offsetX = damp(this.offsetX, this.goalX, k, dt);
    this.offsetY = damp(this.offsetY, this.goalY, k, dt);
  }
}
