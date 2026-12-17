import * as THREE from 'three';
import { irisTexture } from '../../materials/Textures';

/**
 * Big glossy cartoon eye, reusable by every fruit character.
 *
 *  eye (Group, +Z = looking direction)
 *   └ ball (Group, scaled into a tall flattened oval)
 *      ├ sclera            glossy white
 *      ├ irisPivot         rotates for gaze
 *      │   └ iris          spherical cap with painted iris/pupil (planar UVs)
 *      ├ catchlights       fixed specular sparkles (don't move with gaze)
 *      ├ upperLid + lash   rotates down to blink / squint
 *      └ lowerLid          rises for happy squints
 */

export interface CartoonEyeOptions {
  radius: number;
  lidMaterial: THREE.Material;
  irisColors?: [string, string, string];
  lashColor?: string;
  /** Mirror for the left/right eye so catchlights stay consistent. */
  side: 1 | -1;
  /** Geometry detail multiplier (1 = full, ~0.4 = distant LOD). */
  detail?: number;
}

const UPPER_THETA = Math.PI * 0.62;
const LOWER_THETA = Math.PI * 0.45;

export class CartoonEye {
  readonly root = new THREE.Group();
  private readonly ball = new THREE.Group();
  private readonly irisPivot = new THREE.Group();
  private readonly upperLid = new THREE.Group();
  private readonly lowerLid = new THREE.Group();

  constructor(opts: CartoonEyeOptions) {
    const r = opts.radius;
    const k = opts.detail ?? 1;
    const seg = (n: number, min = 6) => Math.max(min, Math.round(n * k));
    this.root.name = 'CartoonEye';
    this.ball.scale.set(1, 1.16, 0.62);
    this.root.add(this.ball);

    const sclera = new THREE.Mesh(
      new THREE.SphereGeometry(r, seg(40), seg(28)),
      new THREE.MeshPhysicalMaterial({
        color: '#fffdfb',
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        envMapIntensity: 0.9,
      }),
    );
    this.ball.add(sclera);

    // Iris cap facing +Z with planar UVs so the painted disc maps cleanly.
    const capAngle = 0.78;
    const irisGeo = new THREE.SphereGeometry(r * 1.006, seg(48), seg(16, 4), 0, Math.PI * 2, 0, capAngle);
    irisGeo.rotateX(Math.PI / 2);
    const pos = irisGeo.getAttribute('position') as THREE.BufferAttribute;
    const uv = irisGeo.getAttribute('uv') as THREE.BufferAttribute;
    const extent = r * 1.006 * Math.sin(capAngle);
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / extent / 2 + 0.5, pos.getY(i) / extent / 2 + 0.5);
    }
    const [a, b, c] = opts.irisColors ?? ['#7a2416', '#2a0806', '#d0603a'];
    const iris = new THREE.Mesh(
      irisGeo,
      new THREE.MeshPhysicalMaterial({
        map: irisTexture(a, b, c),
        roughness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.0,
      }),
    );
    this.irisPivot.add(iris);
    this.ball.add(this.irisPivot);

    // Catchlights: unlit so they always read as bright sparkles.
    const sparkleMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    const big = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), sparkleMat);
    const bigDir = new THREE.Vector3(-0.38 * opts.side, 0.42, 0.82).normalize();
    big.position.copy(bigDir).multiplyScalar(r * 1.03);
    big.scale.set(r * 0.27, r * 0.24, r * 0.12);
    big.lookAt(bigDir.clone().multiplyScalar(2));
    const small = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), sparkleMat);
    const smallDir = new THREE.Vector3(0.3 * opts.side, -0.32, 0.9).normalize();
    small.position.copy(smallDir).multiplyScalar(r * 1.03);
    small.scale.set(r * 0.12, r * 0.12, r * 0.06);
    const tiny = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), sparkleMat);
    const tinyDir = new THREE.Vector3(-0.12 * opts.side, 0.56, 0.82).normalize();
    tiny.position.copy(tinyDir).multiplyScalar(r * 1.03);
    tiny.scale.set(r * 0.07, r * 0.07, r * 0.04);
    this.ball.add(big, small, tiny);

    // Eyelids (body-coloured shells) with a dark lash line on the upper edge.
    const lidR = r * 1.07;
    const upper = new THREE.Mesh(new THREE.SphereGeometry(lidR, seg(40), seg(20, 5), 0, Math.PI * 2, 0, UPPER_THETA), opts.lidMaterial);
    const lash = new THREE.Mesh(
      new THREE.TorusGeometry(lidR * Math.sin(UPPER_THETA), r * 0.075, seg(8, 4), seg(48), Math.PI),
      new THREE.MeshStandardMaterial({ color: opts.lashColor ?? '#3a0711', roughness: 0.4 }),
    );
    lash.rotation.x = Math.PI / 2;
    lash.position.y = lidR * Math.cos(UPPER_THETA);
    lash.scale.set(1.01, 1.01, 1);
    this.upperLid.add(upper, lash);

    const lower = new THREE.Mesh(
      new THREE.SphereGeometry(lidR * 0.995, seg(40), seg(16, 4), 0, Math.PI * 2, Math.PI - LOWER_THETA, LOWER_THETA),
      opts.lidMaterial,
    );
    this.lowerLid.add(lower);
    this.ball.add(this.upperLid, this.lowerLid);

    this.setLids(0.3, 2.8);
  }

  /**
   * Position lid edges by polar angle (radians from the top of the eye).
   * Upper ~0.3 = wide open, ~1.75 = closed. Lower ~2.8 = open, ~1.75 = closed.
   */
  setLids(upperEdge: number, lowerEdge: number): void {
    this.upperLid.rotation.x = upperEdge - UPPER_THETA;
    this.lowerLid.rotation.x = lowerEdge - (Math.PI - LOWER_THETA);
  }

  /** Gaze in radians (x = right, y = up). */
  setGaze(x: number, y: number): void {
    this.irisPivot.rotation.y = x;
    this.irisPivot.rotation.x = -y;
  }
}
