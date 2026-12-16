import * as THREE from 'three';
import { Rng } from '../utils/random';
import { globalUniforms } from '../core/GlobalUniforms';
import { butterflyTexture, softDotTexture } from '../materials/Textures';
import { groundHeight, terrainHeight } from './WorldLayout';
import type { WorldPlan } from './Placement';

/**
 * Ambient life: glowing pollen motes, drifting blossom petals and fluttering butterflies.
 * Everything is centred on the player so the density budget is spent where it is seen.
 */

const POLLEN_BOX = new THREE.Vector3(44, 7, 44);

function createPollen(count: number, pixelRatio: number): THREE.Points {
  const rng = new Rng(5);
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rng.range(0, POLLEN_BOX.x);
    pos[i * 3 + 1] = rng.range(0, POLLEN_BOX.y);
    pos[i * 3 + 2] = rng.range(0, POLLEN_BOX.z);
    seed[i] = rng.next();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: globalUniforms.uTime,
      uCenter: globalUniforms.uPlayerPos,
      uBox: { value: POLLEN_BOX },
      uMap: { value: softDotTexture() },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCenter;
      uniform vec3 uBox;
      uniform float uPixelRatio;
      attribute float aSeed;
      varying float vAlpha;
      varying float vWarm;
      void main() {
        vec3 drift = vec3(sin(uTime * 0.21 + aSeed * 40.0) * 0.9 + uTime * 0.25,
                          sin(uTime * 0.37 + aSeed * 17.0) * 0.6 + uTime * 0.05,
                          cos(uTime * 0.17 + aSeed * 29.0) * 0.9 + uTime * 0.15);
        vec3 p = mod(position + drift - uCenter + uBox * 0.5, uBox) + uCenter - uBox * 0.5;
        p.y = mod(position.y + drift.y, uBox.y) + uCenter.y - 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 2.5) + aSeed * 60.0);
        // Fade near the wrap edges so particles never pop.
        vec3 rel = abs(p - uCenter) / (uBox * 0.5);
        float edge = 1.0 - smoothstep(0.75, 1.0, max(rel.x, rel.z));
        vAlpha = tw * edge;
        vWarm = aSeed;
        gl_PointSize = (0.09 + aSeed * 0.08) * 380.0 * uPixelRatio / -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying float vWarm;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
        vec3 c = mix(vec3(1.0, 0.95, 0.7), vec3(1.0, 1.0, 0.92), vWarm);
        gl_FragColor = vec4(c * a * 0.9, a);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.name = 'Pollen';
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  return pts;
}

interface Petal {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  phase: number;
}

function petalGeometry(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(1, 8);
  g.scale(0.07, 0.045, 1);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, (pos.getX(i) * pos.getX(i)) * 6);
  g.computeVertexNormals();
  return g;
}

export interface AmbientResult {
  object: THREE.Group;
  update(dt: number, time: number, player: THREE.Vector3): void;
}

export function createAmbient(
  plan: WorldPlan,
  counts: { particles: number; petals: number; butterflies: number },
  pixelRatio: number,
): AmbientResult {
  const group = new THREE.Group();
  group.name = 'Ambient';
  const rng = new Rng(2025);

  group.add(createPollen(counts.particles, pixelRatio));

  /* ---------------- Petals ---------------- */
  const petals: Petal[] = [];
  const petalMesh = new THREE.InstancedMesh(
    petalGeometry(),
    new THREE.MeshStandardMaterial({ color: '#ffc4d8', roughness: 0.6, side: THREE.DoubleSide }),
    counts.petals,
  );
  petalMesh.name = 'Petals';
  petalMesh.frustumCulled = false;
  const petalColors = ['#ffc4d8', '#ffd9e6', '#ffffff', '#ffb0c9'].map((h) => new THREE.Color(h));
  const spawnPetal = (p: Petal, center: THREE.Vector3, anywhere: boolean) => {
    p.pos.set(center.x + rng.range(-20, 20), 0, center.z + rng.range(-16, 16));
    const ground = terrainHeight(p.pos.x, p.pos.z);
    p.pos.y = ground + (anywhere ? rng.range(0.2, 6) : rng.range(4.5, 7));
    p.vel.set(rng.range(0.25, 0.6), -rng.range(0.25, 0.45), rng.range(0.1, 0.4));
    p.spin.set(rng.range(-2, 2), rng.range(-2, 2), rng.range(-2, 2));
    p.phase = rng.range(0, 10);
  };
  for (let i = 0; i < counts.petals; i++) {
    const p: Petal = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), phase: 0 };
    spawnPetal(p, new THREE.Vector3(0, 0, 25), true);
    petals.push(p);
    petalMesh.setColorAt(i, rng.pick(petalColors));
  }
  group.add(petalMesh);

  /* ---------------- Butterflies ---------------- */
  const hues = ['pink', 'blue', 'orange', 'yellow'] as const;
  const wingGeo = new THREE.PlaneGeometry(0.34, 0.34);
  wingGeo.translate(0.17, 0, 0);
  // Forewing (texture top) toward +Z, the butterfly's facing direction.
  wingGeo.rotateX(Math.PI / 2);
  const bodyGeo = new THREE.CapsuleGeometry(0.018, 0.12, 3, 6);
  bodyGeo.rotateX(Math.PI / 2);
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#3b2a2a', roughness: 0.6 });
  const patches = plan.flowerPatches;
  interface Butterfly {
    root: THREE.Group;
    left: THREE.Object3D;
    right: THREE.Object3D;
    target: THREE.Vector3;
    vel: THREE.Vector3;
    phase: number;
    retarget: number;
  }
  const butterflies: Butterfly[] = [];
  for (let i = 0; i < counts.butterflies; i++) {
    const mat = new THREE.MeshStandardMaterial({
      map: butterflyTexture(hues[i % hues.length]),
      side: THREE.DoubleSide,
      alphaTest: 0.4,
      roughness: 0.6,
    });
    const root = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const left = new THREE.Group();
    const right = new THREE.Group();
    const lw = new THREE.Mesh(wingGeo, mat);
    const rw = new THREE.Mesh(wingGeo, mat);
    rw.scale.x = -1;
    left.add(rw);
    right.add(lw);
    root.add(body, left, right);
    root.scale.setScalar(1.25);
    const patch = rng.pick(patches);
    root.position.set(patch.x, terrainHeight(patch.x, patch.z) + 1, patch.z);
    group.add(root);
    butterflies.push({ root, left, right, target: root.position.clone(), vel: new THREE.Vector3(), phase: rng.range(0, 10), retarget: 0 });
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const tmp = new THREE.Vector3();

  const update = (dt: number, time: number, player: THREE.Vector3) => {
    // Petals.
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      const flutter = Math.sin(time * 2.3 + p.phase);
      p.pos.x += (p.vel.x + flutter * 0.25) * dt;
      p.pos.y += (p.vel.y + Math.sin(time * 3.1 + p.phase) * 0.15) * dt;
      p.pos.z += (p.vel.z + Math.cos(time * 1.7 + p.phase) * 0.2) * dt;
      p.rot.x += p.spin.x * dt;
      p.rot.y += p.spin.y * dt;
      p.rot.z += p.spin.z * dt;
      const ground = terrainHeight(p.pos.x, p.pos.z);
      if (p.pos.y < ground + 0.02 || Math.abs(p.pos.x - player.x) > 24 || Math.abs(p.pos.z - player.z) > 20) {
        spawnPetal(p, player, false);
      }
      q.setFromEuler(p.rot);
      m.compose(p.pos, q, s);
      petalMesh.setMatrixAt(i, m);
    }
    petalMesh.instanceMatrix.needsUpdate = true;

    // Butterflies: wander between nearby flower patches.
    for (const b of butterflies) {
      b.retarget -= dt;
      const far = b.root.position.distanceTo(player) > 28;
      if (b.retarget <= 0 || far) {
        const near = patches.filter((pt) => Math.hypot(pt.x - player.x, pt.z - player.z) < 22);
        const pt = near.length ? rng.pick(near) : rng.pick(patches);
        b.target.set(pt.x + rng.range(-1.5, 1.5), terrainHeight(pt.x, pt.z) + rng.range(0.5, 1.8), pt.z + rng.range(-1.5, 1.5));
        b.retarget = rng.range(2.5, 6);
        if (far) b.root.position.set(player.x + rng.range(-12, 12), player.y + 2.5, player.z + rng.range(-12, 6));
      }
      tmp.subVectors(b.target, b.root.position);
      const dist = tmp.length();
      tmp.normalize().multiplyScalar(Math.min(1.8, dist * 1.4));
      // Flutter away from the player instead of flying through them.
      const ax = b.root.position.x - player.x;
      const az = b.root.position.z - player.z;
      const ad = Math.hypot(ax, az);
      if (ad < 1.8) {
        const push = (1.8 - ad) * 3;
        tmp.x += (ax / (ad || 1)) * push;
        tmp.z += (az / (ad || 1)) * push;
        tmp.y += push * 0.5;
      }
      // ...and out of the camera's face (the menu camera sits low and close to the cherry).
      const cam = globalUniforms.uCameraPos.value;
      const cx = b.root.position.x - cam.x;
      const cy = b.root.position.y - cam.y;
      const cz = b.root.position.z - cam.z;
      const cd = Math.hypot(cx, cy, cz);
      if (cd < 3.6) {
        // Strong enough to beat the pull toward the flower target, and pick a new target so
        // it doesn't hover at the edge of the zone.
        const push = (3.6 - cd) * 9;
        if (cd < 2.6) b.retarget = Math.min(b.retarget, 0.05);
        tmp.x += (cx / (cd || 1)) * push;
        tmp.y += (cy / (cd || 1)) * push;
        tmp.z += (cz / (cd || 1)) * push;
      }
      tmp.y += Math.sin(time * 4 + b.phase) * 0.6;
      tmp.x += Math.sin(time * 1.3 + b.phase) * 0.5;
      b.vel.lerp(tmp, 1 - Math.exp(-2.5 * dt));
      b.root.position.addScaledVector(b.vel, dt);
      const minY = groundHeight(b.root.position.x, b.root.position.z) + 0.25;
      if (b.root.position.y < minY) b.root.position.y = minY;
      if (b.vel.lengthSq() > 0.01) b.root.rotation.y = Math.atan2(b.vel.x, b.vel.z);
      const flap = Math.sin(time * 22 + b.phase) * 0.9 + 0.25;
      // `left` holds the mirrored (-X) wing, so both wings rise together.
      b.left.rotation.z = -flap;
      b.right.rotation.z = flap;
    }
  };

  return { object: group, update };
}
