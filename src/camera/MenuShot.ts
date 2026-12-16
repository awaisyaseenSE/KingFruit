import * as THREE from 'three';

/**
 * Main-menu camera composition: a low, close hero shot of the cherry facing the viewer, with
 * the cobblestone path and the Royal Platform behind it.
 *
 * - Landscape: the cherry is pushed right with a projection view offset (no perspective
 *   change), leaving the left side for the logo and buttons.
 * - Portrait: the cherry is centred between the logo (top) and the Play button (bottom).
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

  update(time: number, focus: THREE.Vector3, aspect: number): void {
    const portrait = aspect < 1.05;
    let dist: number;
    let height: number;
    let lookY: number;
    let angle: number;
    if (portrait) {
      dist = 4.5;
      height = 1.05;
      lookY = 0.86;
      angle = 0.18;
      this.offsetX = 0;
      this.offsetY = aspect < 0.62 ? 0.035 : 0.02;
    } else {
      // Wider screens get a little more distance so the platform reads behind the cherry.
      // Camera on the west side of the carpet: the Royal Platform and its halo sit in the
      // open middle of the screen, between the menu column and the cherry.
      dist = aspect > 1.9 ? 4.4 : 4.1;
      height = 1.08;
      lookY = 0.8;
      angle = -0.26;
      this.offsetX = aspect > 1.45 ? 0.17 : 0.2;
      this.offsetY = 0.02;
    }
    if (!this.calm) {
      angle += Math.sin(time * 0.16) * 0.06;
      height += Math.sin(time * 0.23 + 1.3) * 0.05;
      dist += Math.sin(time * 0.11) * 0.12;
    }
    this.position.set(focus.x + Math.sin(angle) * dist, focus.y + height + 0.45, focus.z + Math.cos(angle) * dist);
    this.target.set(focus.x, focus.y + lookY, focus.z);
  }
}
