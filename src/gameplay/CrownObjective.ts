import * as THREE from 'three';
import { royalCrown } from '../characters/fruits';
import { cached, canvas, toTexture } from '../materials/Textures';

/**
 * The competitive Golden Crown (separate from King Watermelon's cosmetic crown).
 *
 * States: `inactive` (hidden) → `idle` (floating above the Royal Platform cushion inside a
 * golden light column) → `held` (floating over the holder's head, with a gold aura ring and a
 * slimmer beam so everyone can find the holder). Ownership rules live in `Match`; this class
 * only stores the state and draws it.
 */

export type CrownState = 'inactive' | 'idle' | 'held';

function ringTex(): THREE.Texture {
  return cached('crown-ring', () => {
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.15)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.82, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return toTexture(c, false);
  });
}

export class CrownObjective {
  readonly object = new THREE.Group();
  state: CrownState = 'inactive';
  holder = -1;
  /** Seconds of continuous possession by the current holder. */
  defense = 0;
  /** Seconds left before the holder can be robbed. */
  immunity = 0;
  /** Match time the crown first appeared (-1 = never). */
  appearedAt = -1;
  /** Where the crown rests when nobody holds it. */
  readonly home: THREE.Vector3;
  private readonly trophy: THREE.Group;
  private readonly aura: THREE.Mesh;
  private readonly beam: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly beamUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
  private appearT = 0;
  readonly position = new THREE.Vector3();
  /** Seconds the crown takes to descend its beam onto the cushion. */
  arrival = 15;

  constructor(home: THREE.Vector3) {
    this.object.name = 'GoldenCrownObjective';
    this.home = home.clone();
    this.trophy = new THREE.Group();
    const crown = royalCrown();
    crown.scale.setScalar(1.9);
    crown.position.y = -0.2;
    this.trophy.add(crown);
    this.aura = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color('#ffd76a') }, uI: { value: 0.6 } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uI;
          varying vec3 vN; varying vec3 vV;
          void main() {
            float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
            gl_FragColor = vec4(uColor, f * 0.45 * uI);
          }`,
      }),
    );
    this.aura.scale.setScalar(0.85);
    this.trophy.add(this.aura);
    this.trophy.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : null));
    this.aura.castShadow = false;

    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1.25, 1, 40, 1, true).translate(0, 0.5, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: this.beamUniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uOpacity;
          varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            float facing = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
            float fade = pow(1.0 - vUv.y, 1.4) * smoothstep(0.0, 0.04, vUv.y);
            float bands = 0.75 + 0.25 * sin(vUv.y * 40.0 - uTime * 4.0);
            vec3 col = mix(vec3(1.0, 0.86, 0.45), vec3(1.0, 0.97, 0.85), facing);
            gl_FragColor = vec4(col, facing * fade * bands * uOpacity * 0.5);
          }`,
      }),
    );
    this.beam.renderOrder = 4;
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: ringTex(), color: '#ffcf4d', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.ring.renderOrder = 2;
    this.object.add(this.trophy, this.beam, this.ring);
    this.object.visible = false;
  }

  reset(): void {
    this.state = 'inactive';
    this.holder = -1;
    this.defense = 0;
    this.immunity = 0;
    this.appearedAt = -1;
    this.appearT = 0;
    this.object.visible = false;
    this.position.copy(this.home);
  }

  /** The crown appears on the Royal Platform. */
  activate(now: number): void {
    if (this.state !== 'inactive') return;
    this.state = 'idle';
    this.appearedAt = now;
    this.appearT = 0;
    this.object.visible = true;
  }

  /** Skip the descent (debug / screenshots). */
  finishArrival(): void {
    this.appearT = 1;
  }

  capture(id: number, immunity: number): void {
    this.state = 'held';
    this.holder = id;
    this.defense = 0;
    this.immunity = immunity;
  }

  /** Back to the cushion (holder invalid, session reset, ...). */
  returnHome(): void {
    if (this.state === 'inactive') return;
    this.state = 'idle';
    this.holder = -1;
    this.defense = 0;
    this.immunity = 0;
  }

  /**
   * @param holderPos feet of the holder (when held)
   * @param holderHeight body height of the holder (m)
   */
  update(dt: number, time: number, holderPos: THREE.Vector3 | null, holderHeight: number): void {
    if (this.state === 'inactive') return;
    this.appearT = Math.min(1, this.appearT + dt / this.arrival);
    this.beamUniforms.uTime.value = time;
    const k = this.appearT;
    const ease = k * k * (3 - 2 * k);
    if (this.state === 'held' && holderPos) {
      // Clearly bigger and higher than King Watermelon's own cosmetic crown, with a bright aura.
      this.position.set(holderPos.x, holderPos.y + holderHeight + 1.15 + Math.sin(time * 2.4) * 0.1, holderPos.z);
      this.trophy.position.copy(this.position);
      this.trophy.scale.setScalar(1.15);
      (this.aura.material as THREE.ShaderMaterial).uniforms.uI.value = 1.2;
      this.beam.position.set(holderPos.x, holderPos.y, holderPos.z);
      this.beam.scale.set(0.45, 12, 0.45);
      this.beamUniforms.uOpacity.value = 0.55;
      this.ring.position.set(holderPos.x, holderPos.y + 0.06, holderPos.z);
      const s = 2.6 + Math.sin(time * 3) * 0.15;
      this.ring.scale.set(s, 1, s);
    } else {
      (this.aura.material as THREE.ShaderMaterial).uniforms.uI.value = 0.6;
      // The beam lights up at once; the crown descends it slowly and lands on the cushion.
      const beamIn = Math.min(1, this.appearT * this.arrival / 1.5);
      this.position.set(this.home.x, this.home.y + 0.35 + (1 - ease) * 12 + Math.sin(time * 1.6) * 0.1, this.home.z);
      this.trophy.position.copy(this.position);
      this.trophy.scale.setScalar(Math.max(0.01, 0.6 + 0.4 * beamIn));
      this.beam.position.set(this.home.x, this.home.y - 1.2, this.home.z);
      this.beam.scale.set(1.15, 24 * beamIn, 1.15);
      this.beamUniforms.uOpacity.value = beamIn;
      this.ring.position.set(this.home.x, this.home.y - 0.95, this.home.z);
      const s = 4.6 + Math.sin(time * 2) * 0.2;
      this.ring.scale.set(s, 1, s);
    }
    this.trophy.rotation.y = time * 0.9;
    this.immunity = Math.max(0, this.immunity - dt);
  }
}
