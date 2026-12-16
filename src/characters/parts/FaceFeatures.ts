import * as THREE from 'three';
import { softDotTexture } from '../../materials/Textures';

/**
 * Face features that hug a curved fruit body. Each takes a `surface(dir)` function
 * that maps a unit direction (from the body centre) to a point on the body surface,
 * so the same parts fit any fruit shape.
 */

export type SurfaceFn = (dir: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3;

/** Tangent frame at a direction on the body (right, up, normal). */
function frameAt(dir: THREE.Vector3) {
  const n = dir.clone().normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, n).normalize();
  const up = new THREE.Vector3().crossVectors(n, right).normalize();
  return { n, right, up };
}

/** Direction from yaw (around Y, 0 = +Z/front) and pitch (up). */
export function dirFromAngles(yaw: number, pitch: number): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
}

/**
 * Live-deforming cartoon mouth. The outline is rebuilt every frame from a few
 * expression parameters, then projected onto the body so it always sits on the skin.
 */
export class CartoonMouth {
  readonly mesh: THREE.Group;
  private readonly cavity: THREE.Mesh;
  private readonly tongue: THREE.Mesh;
  private readonly cols = 22;
  private readonly frame: ReturnType<typeof frameAt>;
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();

  /** Expression parameters — animate these freely. */
  width = 0.17;
  smile = 1;
  open = 0.4;

  constructor(
    private readonly surface: SurfaceFn,
    private readonly radius: number,
    center: THREE.Vector3,
    colors = { cavity: '#4a0712', tongue: '#ff6f84' },
  ) {
    this.frame = frameAt(center);
    this.mesh = new THREE.Group();
    this.mesh.name = 'Mouth';
    this.cavity = new THREE.Mesh(this.makeStrip(3), new THREE.MeshStandardMaterial({ color: colors.cavity, roughness: 0.35 }));
    this.tongue = new THREE.Mesh(this.makeStrip(2), new THREE.MeshStandardMaterial({ color: colors.tongue, roughness: 0.3 }));
    this.mesh.add(this.cavity, this.tongue);
    this.update();
  }

  private makeStrip(rows: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.cols * rows * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < this.cols - 1; i++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = i * rows + r;
        const b = (i + 1) * rows + r;
        // Rows run top -> bottom, columns left -> right: wind so faces point outward.
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    g.setIndex(idx);
    return g;
  }

  /** Map local mouth-plane coords (metres) onto the body surface with a small lift. */
  private place(u: number, v: number, lift: number, out: THREE.Vector3): THREE.Vector3 {
    const f = this.frame;
    this.tmpDir.copy(f.n).multiplyScalar(this.radius).addScaledVector(f.right, u).addScaledVector(f.up, v).normalize();
    this.surface(this.tmpDir, out);
    return out.addScaledVector(this.tmpDir, lift);
  }

  update(): void {
    const w = this.width;
    const open = Math.max(0, this.open);
    const top = (s: number) => this.smile * s * s * 0.045 - this.smile * 0.012 + open * 0.006 * (1 - s * s);
    const bottom = (s: number) => top(s) - 0.013 - open * 0.11 * Math.pow(Math.max(0, 1 - s * s), 0.75);

    const cp = this.cavity.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tp = this.tongue.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.cols; i++) {
      const s = (i / (this.cols - 1)) * 2 - 1;
      const x = s * w * 0.5;
      const yt = top(s);
      const yb = bottom(s);
      for (let r = 0; r < 3; r++) {
        const y = yt + ((yb - yt) * r) / 2;
        this.place(x, y, 0.004, this.tmpPos);
        cp.setXYZ(i * 3 + r, this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
      }
      // Tongue: a soft mound resting on the bottom lip, only visible when open.
      const ts = s * 1.25;
      const mound = Math.max(0, 1 - ts * ts);
      const tb = yb + 0.004;
      const tt = yb + mound * open * 0.055 + 0.002;
      this.place(x * 0.98, Math.max(tb, tt), 0.006, this.tmpPos);
      tp.setXYZ(i * 2, this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
      this.place(x * 0.98, tb, 0.006, this.tmpPos);
      tp.setXYZ(i * 2 + 1, this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
    }
    cp.needsUpdate = true;
    tp.needsUpdate = true;
    this.cavity.geometry.computeVertexNormals();
    this.cavity.geometry.computeBoundingSphere();
    this.tongue.geometry.computeBoundingSphere();
    this.tongue.visible = open > 0.12;
  }
}

/** Soft rosy cheek patch conforming to the body. */
export function createBlush(surface: SurfaceFn, radius: number, center: THREE.Vector3, w: number, h: number, color = '#ff6f8f'): THREE.Mesh {
  const f = frameAt(center);
  const g = new THREE.PlaneGeometry(1, 1, 8, 6);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const dir = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * w;
    const v = pos.getY(i) * h;
    dir.copy(f.n).multiplyScalar(radius).addScaledVector(f.right, u).addScaledVector(f.up, v).normalize();
    surface(dir, out).addScaledVector(dir, 0.003);
    pos.setXYZ(i, out.x, out.y, out.z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({
      color,
      map: softDotTexture(),
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  m.name = 'Blush';
  m.renderOrder = 3;
  return m;
}

/** Small curved eyebrow capsule resting on the skin, returned with its pivot for animation. */
export function createBrow(surface: SurfaceFn, center: THREE.Vector3, length: number, material: THREE.Material): THREE.Group {
  const f = frameAt(center);
  const pivot = new THREE.Group();
  const p = surface(center.clone().normalize(), new THREE.Vector3());
  pivot.position.copy(p).addScaledVector(f.n, 0.006);
  const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.n);
  pivot.quaternion.setFromRotationMatrix(m);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-length / 2, -0.008, 0),
    new THREE.Vector3(0, 0.014, 0.01),
    new THREE.Vector3(length / 2, -0.008, 0),
  );
  const geo = new THREE.TubeGeometry(curve, 12, 0.017, 8, false);
  const brow = new THREE.Mesh(geo, material);
  // Round end caps.
  const capGeo = new THREE.SphereGeometry(0.017, 10, 8);
  for (const t of [0, 1]) {
    const cap = new THREE.Mesh(capGeo, material);
    cap.position.copy(curve.getPoint(t));
    brow.add(cap);
  }
  pivot.add(brow);
  return pivot;
}
