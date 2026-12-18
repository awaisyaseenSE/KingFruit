import * as THREE from 'three';
import { cached, canvas, toTexture } from '../materials/Textures';

/**
 * Lightweight gameplay VFX: pooled particles plus an evolution glow shell and ground ring.
 *
 * Two fixed-size `THREE.Points` pools (normal blending for juice and confetti, additive for
 * sparkles), each one draw call, share a 2×2 sprite atlas. Nothing is allocated after load:
 * emitting reuses dead particles, and when a pool is full the oldest particle is recycled.
 * Counts scale with the quality tier and with Reduce Motion.
 */

const FRAME = { droplet: 0, star: 1, confetti: 2, glow: 3 } as const;

function atlasTexture(): THREE.Texture {
  return cached('fx-atlas', () => {
    const S = 128;
    const [c, ctx] = canvas(S * 2, S * 2);
    // 0: juice droplet (soft-edged disc with a specular dot)
    let g = ctx.createRadialGradient(S * 0.5, S * 0.5, 0, S * 0.5, S * 0.5, S * 0.46);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.7, 'rgba(235,235,235,1)');
    g.addColorStop(0.9, 'rgba(200,200,200,0.9)');
    g.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.beginPath();
    ctx.ellipse(S * 0.38, S * 0.36, S * 0.1, S * 0.07, -0.6, 0, Math.PI * 2);
    ctx.fill();
    // 1: four-point star with a soft glow
    ctx.save();
    ctx.translate(S * 1.5, S * 0.5);
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, S * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-S / 2, -S / 2, S, S);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    const r0 = S * 0.46;
    const r1 = S * 0.07;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? r0 : r1;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 2: confetti strip with a fold shade
    ctx.save();
    ctx.translate(S * 0.5, S * 1.5);
    g = ctx.createLinearGradient(-S * 0.2, 0, S * 0.2, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(210,210,210,1)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.fillRect(-S * 0.2, -S * 0.36, S * 0.4, S * 0.72);
    ctx.restore();
    // 3: soft glow dot
    g = ctx.createRadialGradient(S * 1.5, S * 1.5, 0, S * 1.5, S * 1.5, S * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(S, S, S, S);
    return toTexture(c, false);
  });
}

export interface EmitOptions {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: THREE.Color;
  size: number;
  sizeEnd?: number;
  life: number;
  gravity?: number;
  drag?: number;
  frame: number;
  spin?: number;
}

class ParticlePool {
  readonly points: THREE.Points;
  private readonly cap: number;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly angle: Float32Array;
  private readonly frame: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly spin: Float32Array;
  private next = 0;
  private alive = 0;
  readonly uniforms = { uAtlas: { value: null as THREE.Texture | null }, uScale: { value: 600 } };

  constructor(cap: number, additive: boolean) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.angle = new Float32Array(cap);
    this.frame = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.size0 = new Float32Array(cap);
    this.size1 = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.spin = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    const dyn = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(this.pos, 3));
    g.setAttribute('aColor', dyn(this.col, 3));
    g.setAttribute('aSize', dyn(this.size, 1));
    g.setAttribute('aAlpha', dyn(this.alpha, 1));
    g.setAttribute('aAngle', dyn(this.angle, 1));
    g.setAttribute('aFrame', dyn(this.frame, 1));
    this.uniforms.uAtlas.value = atlasTexture();
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aAngle;
        attribute float aFrame;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vAngle;
        varying float vFrame;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale / max(0.1, -mv.z);
          vColor = aColor;
          vAlpha = aAlpha;
          vAngle = aAngle;
          vFrame = aFrame;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vAngle;
        varying float vFrame;
        void main() {
          if (vAlpha <= 0.001) discard;
          vec2 p = gl_PointCoord - 0.5;
          float c = cos(vAngle), s = sin(vAngle);
          p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
          if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
          float col = mod(vFrame, 2.0);
          float row = floor(vFrame / 2.0);
          vec2 uv = vec2((col + p.x) * 0.5, 1.0 - (row + p.y) * 0.5);
          vec4 t = texture2D(uAtlas, uv);
          float a = t.a * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor * t.rgb, a);
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  get count(): number {
    return this.alive;
  }

  emit(o: EmitOptions): void {
    // Find a dead slot starting from the ring cursor; recycle the cursor slot if full.
    let i = this.next;
    for (let k = 0; k < this.cap; k++) {
      const j = (this.next + k) % this.cap;
      if (this.life[j] <= 0) {
        i = j;
        break;
      }
    }
    this.next = (i + 1) % this.cap;
    const i3 = i * 3;
    this.pos[i3] = o.x;
    this.pos[i3 + 1] = o.y;
    this.pos[i3 + 2] = o.z;
    this.vel[i3] = o.vx;
    this.vel[i3 + 1] = o.vy;
    this.vel[i3 + 2] = o.vz;
    this.col[i3] = o.color.r;
    this.col[i3 + 1] = o.color.g;
    this.col[i3 + 2] = o.color.b;
    this.life[i] = o.life;
    this.maxLife[i] = o.life;
    this.size0[i] = o.size;
    this.size1[i] = o.sizeEnd ?? o.size;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.spin[i] = o.spin ?? 0;
    this.angle[i] = Math.random() * Math.PI * 2;
    this.frame[i] = o.frame;
  }

  update(dt: number): void {
    let alive = 0;
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) {
        if (this.size[i] !== 0) {
          this.size[i] = 0;
          this.alpha[i] = 0;
        }
        continue;
      }
      alive++;
      this.life[i] -= dt;
      const i3 = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= dr;
      this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt;
      this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.angle[i] += this.spin[i] * dt;
      const k = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      this.size[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * k;
      this.alpha[i] = Math.min(1, k * 12) * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
    }
    this.alive = alive;
    const g = this.points.geometry;
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha', 'aAngle', 'aFrame']) g.getAttribute(name).needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.size.fill(0);
    this.alpha.fill(0);
    this.alive = 0;
    this.update(0);
  }
}

export class Effects {
  readonly object = new THREE.Group();
  private readonly normal: ParticlePool;
  private readonly additive: ParticlePool;
  private readonly glowShell: THREE.Mesh;
  private readonly glowUniforms = { uColor: { value: new THREE.Color('#ffd76a') }, uIntensity: { value: 0 } };
  private readonly ring: THREE.Mesh;
  private ringT = -1;
  private readonly c = new THREE.Color();
  private readonly tmp = new THREE.Vector3();
  private moteAccum = 0;
  /** Multiplier on particle counts (quality × reduce motion). */
  density = 1;
  reduceMotion = false;
  // Phase 6: pooled pulse rings, fireworks, per-participant field timers.
  private readonly rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; life: number; r0: number; r1: number; peak: number }> = [];
  private readonly rockets: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number; color: string }> = [];
  private fireworksLeft = 0;
  private fireworksTimer = 0;
  private readonly fireworksCenter = new THREE.Vector3();
  private fireworksRadius = 1;
  /** Horizontal direction from the camera to the celebration (rockets go up behind the winner). */
  readonly fireworksAway = new THREE.Vector3(0, 0, -1);
  private readonly fieldTimers = new Map<number, number>();
  private crownAccum = 0;
  /** Called when a firework bursts (sound). */
  onFirework: (() => void) | null = null;

  constructor(capacity: number) {
    this.object.name = 'Effects';
    this.normal = new ParticlePool(capacity, false);
    this.additive = new ParticlePool(capacity, true);
    this.object.add(this.normal.points, this.additive.points);

    this.glowShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: this.glowUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uIntensity;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            // Soft orb: brightest facing the camera, fading to nothing at the silhouette, so it
            // reads as a warm glow around the fruit rather than a hard-edged bubble.
            float facing = abs(dot(normalize(vN), normalize(vV)));
            float a = pow(facing, 1.8) * 0.55;
            gl_FragColor = vec4(uColor, a * uIntensity);
          }`,
      }),
    );
    this.glowShell.visible = false;
    this.glowShell.renderOrder = 6;

    const ringTex = cached('fx-ring', () => {
      const [c, ctx] = canvas(128, 128);
      const g = ctx.createRadialGradient(64, 64, 30, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.75, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      return toTexture(c, false);
    });
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: ringTex, color: '#ffd76a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }),
    );
    this.ring.visible = false;
    this.object.add(this.glowShell, this.ring);
    // A small pool of extra rings (pickup pops, magnet pulses, evolution waves, water ripples).
    for (let i = 0; i < 8; i++) {
      const mat = (this.ring.material as THREE.MeshBasicMaterial).clone();
      const mesh = new THREE.Mesh(this.ring.geometry, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.rings.push({ mesh, mat, t: -1, life: 1, r0: 0, r1: 1, peak: 1 });
      this.object.add(mesh);
    }
  }

  /* ---------------- Phase 6 effects ---------------- */

  /** An expanding (or shrinking) flat ring that fades out. */
  pulseRing(p: THREE.Vector3, r0: number, r1: number, color: string, life: number, peak = 0.8): void {
    let slot = this.rings.find((r) => r.t < 0);
    if (!slot) slot = this.rings.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    slot.t = 0;
    slot.life = life;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.peak = peak;
    slot.mat.color.set(color);
    slot.mat.opacity = 0;
    slot.mesh.position.copy(p);
    slot.mesh.scale.setScalar(r0 * 2);
    slot.mesh.visible = true;
  }

  /** Celebration fireworks around `center` for `seconds` (results). */
  fireworks(center: THREE.Vector3, radius: number, seconds: number): void {
    this.fireworksCenter.copy(center);
    this.fireworksRadius = radius;
    this.fireworksLeft = seconds;
    this.fireworksTimer = 0.2;
  }

  stopFireworks(): void {
    this.fireworksLeft = 0;
    this.rockets.length = 0;
  }

  private launchRocket(): void {
    const c = this.fireworksCenter;
    const aw = this.fireworksAway;
    // Behind the winner as seen from the camera, spread sideways, so the bursts frame the hero.
    const back = this.fireworksRadius * (2.6 + Math.random() * 2.6);
    const side = (Math.random() - 0.5) * 7 * this.fireworksRadius;
    const palette = ['#ff6b81', '#ffd23d', '#7be07b', '#5ab4ff', '#c79bff', '#ffa94d', '#fff4d6'];
    this.rockets.push({
      x: c.x + aw.x * back - aw.z * side,
      y: c.y + 0.3,
      z: c.z + aw.z * back + aw.x * side,
      vx: (Math.random() - 0.5) * 1.2,
      vy: 7.4 + Math.random() * 1.6,
      vz: (Math.random() - 0.5) * 1.2,
      fuse: 0.7 + Math.random() * 0.35,
      color: palette[Math.floor(Math.random() * palette.length)],
    });
  }

  private burstRocket(x: number, y: number, z: number, color: string): void {
    const n = this.n(64);
    const second = Math.random() < 0.5 ? '#fff6d0' : color;
    for (let i = 0; i < n; i++) {
      // Even-ish sphere of directions.
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(1 - u * u);
      const sp = 6 + Math.random() * 2.4;
      // Most sparks are alpha-blended so their colour survives a bright sky; a third are
      // additive glints for sparkle.
      const glint = i % 3 === 0;
      this.c.set(glint ? second : color);
      (glint ? this.additive : this.normal).emit({
        x,
        y,
        z,
        vx: rr * Math.cos(th) * sp,
        vy: u * sp + 0.8,
        vz: rr * Math.sin(th) * sp,
        color: this.c,
        size: glint ? 0.55 : 0.46 + Math.random() * 0.2,
        sizeEnd: 0,
        life: 1.0 + Math.random() * 0.55,
        gravity: 2.4,
        drag: 1.5,
        frame: glint ? FRAME.star : FRAME.droplet,
        spin: 3,
      });
    }
    this.c.set('#fff8e0');
    this.additive.emit({ x, y, z, vx: 0, vy: 0, vz: 0, color: this.c, size: 2.4, sizeEnd: 0.3, life: 0.25, frame: FRAME.glow });
    this.onFirework?.();
  }

  /** Gold stars orbiting the Golden Crown (call every frame while it is visible). */
  crownSparkles(p: THREE.Vector3, radius: number, dt: number): void {
    this.crownAccum += dt * (this.reduceMotion ? 5 : 12) * this.density;
    while (this.crownAccum >= 1) {
      this.crownAccum -= 1;
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.8 + Math.random() * 0.5);
      this.c.set(Math.random() < 0.65 ? '#ffd76a' : '#fff6d0');
      this.additive.emit({
        x: p.x + Math.cos(a) * r,
        y: p.y + (Math.random() - 0.3) * radius * 0.8,
        z: p.z + Math.sin(a) * r,
        vx: -Math.sin(a) * 0.9,
        vy: 0.5 + Math.random() * 0.4,
        vz: Math.cos(a) * 0.9,
        color: this.c,
        size: 0.12 + Math.random() * 0.08,
        sizeEnd: 0,
        life: 0.7 + Math.random() * 0.5,
        frame: Math.random() < 0.6 ? FRAME.star : FRAME.glow,
        spin: 2.5,
      });
    }
  }

  /** Evolution: a column of rising light and a ground wave. */
  pillar(center: THREE.Vector3, radius: number, height: number, color: string): void {
    const n = this.n(56);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius * 0.85;
      this.c.set(i % 3 === 0 ? color : Math.random() < 0.5 ? '#fff6d0' : '#ffd76a');
      this.additive.emit({
        x: center.x + Math.cos(a) * r,
        y: center.y + Math.random() * height * 0.35,
        z: center.z + Math.sin(a) * r,
        vx: 0,
        vy: 3 + Math.random() * 4,
        vz: 0,
        color: this.c,
        size: 0.16 + Math.random() * 0.12,
        sizeEnd: 0,
        life: 0.55 + Math.random() * 0.45,
        drag: 1.2,
        frame: i % 2 ? FRAME.glow : FRAME.star,
        spin: 2,
      });
    }
    this.pulseRing(new THREE.Vector3(center.x, center.y + 0.06, center.z), radius * 0.4, radius * 2.6, '#ffd76a', 0.7, 0.9);
  }

  /** Fruit Magnet: motes drawn inward and a shrinking pulse (call every frame while active). */
  magnetField(id: number, p: THREE.Vector3, radius: number, dt: number): void {
    const t = (this.fieldTimers.get(id) ?? 0) + dt;
    const rate = (this.reduceMotion ? 14 : 36) * this.density;
    let acc = t * rate;
    let emitted = 0;
    while (acc >= 1) {
      acc -= 1;
      emitted++;
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.85 + Math.random() * 0.3);
      const x = p.x + Math.cos(a) * r;
      const z = p.z + Math.sin(a) * r;
      // Motes travel ~60% of the way in and fade before reaching the body (no pile-up).
      this.c.set(Math.random() < 0.75 ? '#ff3b5c' : '#ffd0d8');
      this.normal.emit({
        x,
        y: p.y + 0.3 + Math.random() * 0.9,
        z,
        vx: (p.x - x) * 1.7,
        vy: 0.2,
        vz: (p.z - z) * 1.7,
        color: this.c,
        size: 0.28,
        sizeEnd: 0,
        life: 0.36,
        frame: FRAME.droplet,
      });
    }
    // Store the remainder as time, so the rate is frame-rate independent.
    this.fieldTimers.set(id, emitted > 0 ? acc / rate : t);
  }

  /** A slow water ripple (pond ambience). */
  ripple(p: THREE.Vector3, size: number): void {
    this.pulseRing(p, size * 0.15, size, '#ffffff', 2.2, 0.6);
  }

  /** A little splash, as if a fish jumped (pond ambience). */
  splash(p: THREE.Vector3): void {
    const n = this.n(14);
    this.c.set('#dff6ff');
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 1.2;
      this.normal.emit({ x: p.x, y: p.y + 0.05, z: p.z, vx: Math.cos(a) * sp, vy: 2.4 + Math.random() * 1.6, vz: Math.sin(a) * sp, color: this.c, size: 0.12, sizeEnd: 0.04, life: 0.6, gravity: 9, frame: FRAME.droplet });
    }
    this.pulseRing(p, 0.1, 1.2, '#eafcff', 1.2, 0.45);
  }

  /** Point-size scale from the camera projection (call on resize or FOV change). */
  setViewport(heightPx: number, fovDeg: number): void {
    const s = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.normal.uniforms.uScale.value = s;
    this.additive.uniforms.uScale.value = s;
  }

  private n(count: number): number {
    return Math.max(1, Math.round(count * this.density * (this.reduceMotion ? 0.6 : 1)));
  }

  /** Juice splash and sparkles when a fruit is collected. */
  collect(p: THREE.Vector3, color: string, golden: boolean): void {
    this.c.set(color);
    const juice = this.n(golden ? 12 : 18);
    for (let i = 0; i < juice; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.6 + Math.random() * 2.4;
      this.normal.emit({
        x: p.x,
        y: p.y + 0.35,
        z: p.z,
        vx: Math.cos(a) * sp,
        vy: 3.4 + Math.random() * 2.8,
        vz: Math.sin(a) * sp,
        color: this.c,
        size: 0.16 + Math.random() * 0.12,
        sizeEnd: 0.05,
        life: 0.5 + Math.random() * 0.3,
        gravity: 11,
        drag: 1.2,
        frame: FRAME.droplet,
      });
    }
    // A quick flash and a ring on the ground: the pickup "pop".
    this.additive.emit({ x: p.x, y: p.y + 0.3, z: p.z, vx: 0, vy: 0, vz: 0, color: this.c.set(golden ? '#ffe27a' : '#fff6e6'), size: golden ? 1.3 : 0.9, sizeEnd: 0.1, life: 0.18, frame: FRAME.glow });
    this.pulseRing(new THREE.Vector3(p.x, p.y + 0.04, p.z), 0.15, golden ? 1.5 : 1.0, golden ? '#ffd76a' : color, 0.35, golden ? 0.9 : 0.6);
    const sparks = this.n(golden ? 22 : 7);
    for (let i = 0; i < sparks; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 2;
      this.c.set(golden ? (Math.random() < 0.5 ? '#ffe27a' : '#fff6d0') : '#fff4d6');
      this.additive.emit({
        x: p.x,
        y: p.y + 0.1,
        z: p.z,
        vx: Math.cos(a) * sp,
        vy: 1.2 + Math.random() * 1.8,
        vz: Math.sin(a) * sp,
        color: this.c,
        size: golden ? 0.32 : 0.24,
        sizeEnd: 0.03,
        life: 0.5 + Math.random() * 0.35,
        drag: 2.4,
        frame: FRAME.star,
        spin: (Math.random() - 0.5) * 6,
      });
    }
  }

  /** Occasional glints rising from golden fruit. */
  goldenGlint(p: THREE.Vector3, lift: number): void {
    if (Math.random() > 0.08) return;
    this.c.set('#fff2b0');
    this.additive.emit({
      x: p.x + (Math.random() - 0.5) * 0.4,
      y: p.y + lift + (Math.random() - 0.3) * 0.4,
      z: p.z + (Math.random() - 0.5) * 0.4,
      vx: 0,
      vy: 0.35,
      vz: 0,
      color: this.c,
      size: 0.18,
      sizeEnd: 0,
      life: 0.7,
      frame: FRAME.star,
      spin: 2,
    });
  }

  /** Evolution anticipation: sparkles spiralling in around the player. `k` ramps 0..1. */
  charge(center: THREE.Vector3, radius: number, k: number, dt: number): void {
    const rate = this.reduceMotion ? 30 : 70;
    const count = Math.floor(rate * dt + Math.random()) * (k > 0 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * (1.6 - k * 0.5);
      const pink = Math.random() < 0.4;
      this.c.set(pink ? '#ff8fc0' : Math.random() < 0.5 ? '#ffd76a' : '#fff4d6');
      // Tangential + inward velocity gives the swirl.
      const tx = -Math.sin(a);
      const tz = Math.cos(a);
      this.additive.emit({
        x: center.x + Math.cos(a) * r,
        y: center.y + Math.random() * radius * 1.8,
        z: center.z + Math.sin(a) * r,
        vx: tx * 3.5 - Math.cos(a) * 1.5,
        vy: 0.8 + Math.random(),
        vz: tz * 3.5 - Math.sin(a) * 1.5,
        color: this.c,
        size: 0.14 + Math.random() * 0.1,
        sizeEnd: 0.02,
        life: 0.55,
        drag: 0.8,
        frame: pink ? FRAME.glow : FRAME.star,
        spin: 4,
      });
    }
  }

  /** Evolution reveal: bright burst of colourful sparkles and new-fruit juice, ground ring. */
  burst(center: THREE.Vector3, radius: number, color: string): void {
    const sparks = this.n(46);
    for (let i = 0; i < sparks; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = 3 + Math.random() * 3.5;
      this.c.set(['#ffd76a', '#fff4d6', '#ff8fc0', '#8dd94a', color][i % 5]);
      this.additive.emit({
        x: center.x,
        y: center.y + radius * 0.9,
        z: center.z,
        vx: Math.cos(a) * r * sp,
        vy: u * sp * 0.6 + 2,
        vz: Math.sin(a) * r * sp,
        color: this.c,
        size: 0.2 + Math.random() * 0.12,
        sizeEnd: 0.02,
        life: 0.7 + Math.random() * 0.4,
        gravity: 3,
        drag: 2.2,
        frame: i % 3 === 0 ? FRAME.glow : FRAME.star,
        spin: (Math.random() - 0.5) * 8,
      });
    }
    const juice = this.n(18);
    this.c.set(color);
    for (let i = 0; i < juice; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 3;
      this.normal.emit({
        x: center.x,
        y: center.y + radius * 0.8,
        z: center.z,
        vx: Math.cos(a) * sp,
        vy: 3 + Math.random() * 3,
        vz: Math.sin(a) * sp,
        color: this.c,
        size: 0.12 + Math.random() * 0.08,
        sizeEnd: 0.04,
        life: 0.6 + Math.random() * 0.3,
        gravity: 12,
        drag: 1,
        frame: FRAME.droplet,
      });
    }
    this.ringT = 0;
    this.ring.position.set(center.x, center.y + 0.05, center.z);
    this.ringRadius = radius;
  }
  private ringRadius = 1;

  /** Royal celebration: golden and cherry-red confetti falling around the King. */
  confetti(center: THREE.Vector3, radius: number): void {
    const count = this.n(90);
    const colors = ['#ffc83d', '#ffe58c', '#fff4d6', '#e83b50', '#ffd76a'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 1.5;
      this.c.set(colors[i % colors.length]);
      this.normal.emit({
        x: center.x + Math.cos(a) * r * 0.4,
        y: center.y + radius * 1.4,
        z: center.z + Math.sin(a) * r * 0.4,
        vx: Math.cos(a) * (2 + Math.random() * 3),
        vy: 4.5 + Math.random() * 4,
        vz: Math.sin(a) * (2 + Math.random() * 3),
        color: this.c,
        size: 0.16 + Math.random() * 0.08,
        life: 2.2 + Math.random() * 1.2,
        gravity: 5.5,
        drag: 1.6,
        frame: FRAME.confetti,
        spin: (Math.random() - 0.5) * 14,
      });
    }
  }

  /** Subtle golden motes floating up around the King (call every frame). */
  royalMotes(center: THREE.Vector3, radius: number, dt: number): void {
    this.moteAccum += dt * (this.reduceMotion ? 3 : 6) * this.density;
    while (this.moteAccum >= 1) {
      this.moteAccum -= 1;
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.7 + Math.random() * 0.6);
      this.c.set(Math.random() < 0.7 ? '#ffd76a' : '#fff4d6');
      this.additive.emit({
        x: center.x + Math.cos(a) * r,
        y: center.y + Math.random() * radius * 1.6,
        z: center.z + Math.sin(a) * r,
        vx: 0,
        vy: 0.35 + Math.random() * 0.3,
        vz: 0,
        color: this.c,
        size: 0.09 + Math.random() * 0.06,
        sizeEnd: 0,
        life: 1.4 + Math.random() * 0.8,
        frame: Math.random() < 0.5 ? FRAME.star : FRAME.glow,
        spin: 1.5,
      });
    }
  }

  /** Golden glow shell around the evolving fruit (intensity 0 hides it). */
  setGlow(center: THREE.Vector3, radius: number, height: number, intensity: number): void {
    this.glowUniforms.uIntensity.value = intensity;
    this.glowShell.visible = intensity > 0.002;
    if (this.glowShell.visible) {
      this.glowShell.position.set(center.x, center.y + height * 0.5, center.z);
      this.glowShell.scale.set(radius * 1.35, height * 0.75, radius * 1.35);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Phase 4: absorption, shields, power-up trails                        */
  /* ------------------------------------------------------------------ */

  private readonly shields = new Map<number, THREE.Mesh>();
  private shieldGeo: THREE.SphereGeometry | null = null;
  private trailAccum = new Map<number, number>();

  /** Playful "gulp": the absorbed fruit bursts into juice and stars, with a ground ring. */
  absorbBurst(p: THREE.Vector3, color: string, radius: number): void {
    this.c.set(color);
    const juice = this.n(22);
    for (let i = 0; i < juice; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2.2 + Math.random() * 3;
      this.normal.emit({
        x: p.x,
        y: p.y + radius * 0.8,
        z: p.z,
        vx: Math.cos(a) * sp,
        vy: 3 + Math.random() * 3.5,
        vz: Math.sin(a) * sp,
        color: this.c,
        size: 0.2 + Math.random() * 0.14,
        sizeEnd: 0.05,
        life: 0.6 + Math.random() * 0.35,
        gravity: 12,
        drag: 1,
        frame: FRAME.droplet,
      });
    }
    const sparks = this.n(14);
    for (let i = 0; i < sparks; i++) {
      const a = Math.random() * Math.PI * 2;
      this.c.set(i % 2 ? '#fff4d6' : '#ffd76a');
      this.additive.emit({
        x: p.x,
        y: p.y + radius,
        z: p.z,
        vx: Math.cos(a) * 2.5,
        vy: 1.5 + Math.random() * 2,
        vz: Math.sin(a) * 2.5,
        color: this.c,
        size: 0.26,
        sizeEnd: 0.02,
        life: 0.6,
        drag: 2,
        frame: FRAME.star,
        spin: 6,
      });
    }
    this.ringT = 0;
    this.ring.position.set(p.x, p.y + 0.05, p.z);
    this.ringRadius = radius * 0.7;
  }

  /**
   * Bubble around a participant: gold for Golden Shield, pale and blinking for spawn
   * protection; `null` hides it. Meshes are pooled per participant id.
   */
  setShield(id: number, pos: THREE.Vector3, radius: number, height: number, mode: 'shield' | 'protect' | null, time: number): void {
    let m = this.shields.get(id);
    if (!mode) {
      if (m) m.visible = false;
      return;
    }
    if (!m) {
      this.shieldGeo ??= new THREE.SphereGeometry(1, 28, 18);
      m = new THREE.Mesh(
        this.shieldGeo,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { uColor: { value: new THREE.Color() }, uA: { value: 1 } },
          vertexShader: /* glsl */ `
            varying vec3 vN; varying vec3 vV;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vN = normalize(mat3(modelMatrix) * normal);
              vV = normalize(cameraPosition - wp.xyz);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }`,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor; uniform float uA;
            varying vec3 vN; varying vec3 vV;
            void main() {
              float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
              gl_FragColor = vec4(uColor, (0.05 + rim * 0.6) * uA);
            }`,
        }),
      );
      m.renderOrder = 6;
      this.shields.set(id, m);
      this.object.add(m);
    }
    const mat = m.material as THREE.ShaderMaterial;
    mat.uniforms.uColor.value.set(mode === 'shield' ? '#ffcf4d' : '#e8f6ff');
    mat.uniforms.uA.value = mode === 'shield' ? 0.9 + Math.sin(time * 5) * 0.1 : 0.45 + Math.sin(time * 12) * 0.25;
    m.visible = true;
    m.position.set(pos.x, pos.y + height * 0.5, pos.z);
    m.scale.set(radius * 1.25, height * 0.62, radius * 1.25);
  }

  /** Speed Boost trail / Double XP motes while those power-ups are active. */
  powerTrail(id: number, pos: THREE.Vector3, height: number, kind: 'speed' | 'double', moving: boolean, dt: number): void {
    const acc = (this.trailAccum.get(id) ?? 0) + dt * (kind === 'speed' ? (moving ? 26 : 4) : 7) * this.density;
    let left = acc;
    while (left >= 1) {
      left -= 1;
      if (kind === 'speed') {
        this.c.set(Math.random() < 0.6 ? '#7ee8fa' : '#fff4d6');
        this.additive.emit({ x: pos.x + (Math.random() - 0.5) * 0.4, y: pos.y + 0.15 + Math.random() * 0.4, z: pos.z + (Math.random() - 0.5) * 0.4, vx: 0, vy: 0.4, vz: 0, color: this.c, size: 0.16, sizeEnd: 0, life: 0.45, frame: FRAME.glow });
      } else {
        const a = Math.random() * Math.PI * 2;
        this.c.set(Math.random() < 0.7 ? '#c79bff' : '#ffe27a');
        this.additive.emit({ x: pos.x + Math.cos(a) * 0.5, y: pos.y + height + Math.random() * 0.3, z: pos.z + Math.sin(a) * 0.5, vx: 0, vy: 0.5, vz: 0, color: this.c, size: 0.2, sizeEnd: 0, life: 0.8, frame: FRAME.star, spin: 3 });
      }
    }
    this.trailAccum.set(id, left);
  }

  /**
   * Dash: a puff of dust and juice behind the fruit plus a quick ground ring. Uses the pooled
   * particles and rings only, scaled by density.
   */
  dash(p: THREE.Vector3, dirX: number, dirZ: number, radius: number, color: string): void {
    this.pulseRing(this.tmp.set(p.x, p.y + 0.06, p.z), radius * 0.8, radius * 2.8, '#ffffff', 0.4, 0.75);
    const n = this.n(20);
    for (let i = 0; i < n; i++) {
      const side = (Math.random() - 0.5) * 2;
      const back = 1.6 + Math.random() * 2.2;
      this.c.set(i % 3 === 0 ? color : '#fff4d6');
      this.normal.emit({
        x: p.x - dirX * radius * 0.6 + dirZ * side * radius * 0.6,
        y: p.y + 0.12 + Math.random() * radius * 0.5,
        z: p.z - dirZ * radius * 0.6 - dirX * side * radius * 0.6,
        vx: -dirX * back + dirZ * side * 1.2,
        vy: 0.6 + Math.random() * 1.2,
        vz: -dirZ * back - dirX * side * 1.2,
        color: this.c,
        size: 0.3 + Math.random() * 0.22,
        sizeEnd: 0.05,
        life: 0.4 + Math.random() * 0.25,
        drag: 3,
        frame: i % 3 === 0 ? FRAME.droplet : FRAME.glow,
      });
    }
  }

  /** Hide every per-participant bubble (session reset). */
  clearShields(): void {
    for (const m of this.shields.values()) m.visible = false;
    this.trailAccum.clear();
  }

  update(dt: number): void {
    this.normal.update(dt);
    this.additive.update(dt);
    if (this.ringT >= 0) {
      this.ringT += dt / 0.8;
      const k = Math.min(1, this.ringT);
      this.ring.visible = true;
      const s = this.ringRadius * (1 + k * 3.2);
      this.ring.scale.set(s, 1, s);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
      if (this.ringT >= 1) {
        this.ringT = -1;
        this.ring.visible = false;
      }
    }
    for (const r of this.rings) {
      if (r.t < 0) continue;
      r.t += dt;
      const k = Math.min(1, r.t / r.life);
      const e = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar((r.r0 + (r.r1 - r.r0) * e) * 2);
      r.mat.opacity = r.peak * Math.min(1, k * 8) * Math.pow(1 - k, 1.4);
      if (k >= 1) {
        r.t = -1;
        r.mesh.visible = false;
      }
    }
    // Fireworks: launch on a timer, fly with a sparkling trail, burst at the top.
    if (this.fireworksLeft > 0) {
      this.fireworksLeft -= dt;
      this.fireworksTimer -= dt;
      if (this.fireworksTimer <= 0) {
        this.launchRocket();
        if (!this.reduceMotion && Math.random() < 0.35) this.launchRocket();
        this.fireworksTimer = (this.reduceMotion ? 1.1 : 0.5) + Math.random() * 0.35;
      }
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.vy -= 6 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.fuse -= dt;
      this.c.set('#fff2c8');
      this.additive.emit({ x: r.x, y: r.y, z: r.z, vx: 0, vy: -0.4, vz: 0, color: this.c, size: 0.22, sizeEnd: 0, life: 0.4, frame: FRAME.glow });
      if (r.fuse <= 0 || r.vy < 1) {
        this.burstRocket(r.x, r.y, r.z, r.color);
        this.rockets.splice(i, 1);
      }
    }
  }

  /** Live particle count (for tests and the debug overlay). */
  get particleCount(): number {
    return this.normal.count + this.additive.count;
  }

  clear(): void {
    this.normal.clear();
    this.additive.clear();
    this.setGlow(new THREE.Vector3(), 1, 1, 0);
    this.ringT = -1;
    this.ring.visible = false;
    this.moteAccum = 0;
    for (const r of this.rings) {
      r.t = -1;
      r.mesh.visible = false;
    }
    this.stopFireworks();
    this.fieldTimers.clear();
  }
}
