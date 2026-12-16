import * as THREE from 'three';
import { Rng } from '../utils/random';
import { smoothstep } from '../utils/math';
import { mergeGeometries, prepForMerge } from '../utils/geometry';
import { globalUniforms } from '../core/GlobalUniforms';
import { applyWind } from '../materials/ShaderPatches';
import { SKY_COLORS, SUN_DIRECTION } from './Sky';
import { BRIDGE, POND_CIRCLES, WORLD, pondSDF, terrainHeight } from './WorldLayout';

/**
 * Lily pond: stylised animated water (depth tint from a baked shoreline SDF, soft ripples,
 * sky Fresnel, sun glints and an animated foam line), floating lily pads with lotus
 * blossoms, and reed clumps along the banks.
 */

function pondBounds() {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const c of POND_CIRCLES) {
    minX = Math.min(minX, c.x - c.r);
    maxX = Math.max(maxX, c.x + c.r);
    minZ = Math.min(minZ, c.z - c.r);
    maxZ = Math.max(maxZ, c.z + c.r);
  }
  const pad = 3;
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}

/** Bake the pond SDF into an 8-bit texture: value = (sd + 6) / 8. */
function bakeSdfTexture(b: ReturnType<typeof pondBounds>): THREE.DataTexture {
  const N = 128;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = b.minX + ((i + 0.5) / N) * (b.maxX - b.minX);
      const z = b.minZ + ((j + 0.5) / N) * (b.maxZ - b.minZ);
      const v = Math.round(THREE.MathUtils.clamp((pondSDF(x, z) + 6) / 8, 0, 1) * 255);
      const k = (j * N + i) * 4;
      data[k] = data[k + 1] = data[k + 2] = v;
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function waterMaterial(sdf: THREE.Texture, b: ReturnType<typeof pondBounds>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'StylisedWater',
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uSdf: { value: sdf },
        uBounds: { value: new THREE.Vector4(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ) },
        uShallow: { value: new THREE.Color('#56cbbf') },
        uDeep: { value: new THREE.Color('#0f6f94') },
        uSky: { value: SKY_COLORS.horizon.clone().lerp(SKY_COLORS.top, 0.35) },
        uSunDir: { value: SUN_DIRECTION },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uSdf;
      uniform vec4 uBounds;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSky;
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorld;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float waves(vec2 p) {
        float t = uTime;
        return vnoise(p * 0.9 + vec2(t * 0.25, t * 0.18)) * 0.55
             + vnoise(p * 2.1 - vec2(t * 0.32, -t * 0.21)) * 0.3
             + vnoise(p * 4.3 + vec2(-t * 0.4, t * 0.35)) * 0.15;
      }

      void main() {
        vec2 uv = (vWorld.xz - uBounds.xy) / uBounds.zw;
        float sd = texture2D(uSdf, uv).r * 8.0 - 6.0;
        if (sd > 0.05) discard;

        // Ripple normal from the height field.
        vec2 p = vWorld.xz;
        float e = 0.15;
        float h0 = waves(p);
        vec3 n = normalize(vec3((h0 - waves(p + vec2(e, 0.0))) * 1.4, 1.0, (h0 - waves(p + vec2(0.0, e))) * 1.4));

        vec3 V = normalize(cameraPosition - vWorld);
        float depth = smoothstep(-0.2, -3.6, sd);
        vec3 col = mix(uShallow, uDeep, depth);

        // Fresnel sky reflection.
        float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        col = mix(col, uSky, 0.12 + fres * 0.5);

        // Sun glints.
        vec3 R = reflect(-V, n);
        float spec = pow(max(dot(R, uSunDir), 0.0), 220.0);
        col += vec3(1.0, 0.96, 0.85) * spec * 2.2;
        float sparkle = step(0.86, vnoise(p * 7.0 + uTime * 0.6)) * pow(max(dot(R, uSunDir), 0.0), 18.0);
        col += sparkle * 0.9;

        // Animated foam ring along the shore.
        float shore = 1.0 - smoothstep(-0.95, -0.35, sd);
        float ring = sin(sd * 9.0 + uTime * 1.6 + vnoise(p * 1.5) * 4.0) * 0.5 + 0.5;
        float foam = (1.0 - shore) * smoothstep(0.55, 0.95, ring) * 0.75 + smoothstep(-0.55, -0.32, sd) * 0.6;
        col = mix(col, vec3(0.97, 1.0, 1.0), clamp(foam, 0.0, 1.0) * 0.8);

        float alpha = mix(0.78, 0.95, depth);
        alpha = max(alpha, foam * 0.9);
        alpha *= smoothstep(0.05, -0.25, sd);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

function lilyPadGeometry(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(1, 22, 0.3, Math.PI * 2 - 0.45);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    pos.setY(i, r * r * 0.05);
  }
  g.computeVertexNormals();
  const inner = new THREE.Color('#9ad35a');
  const outer = new THREE.Color('#3f8d36');
  return prepForMerge(g, (p, _n, out) => {
    const r = Math.hypot(p.x, p.z);
    const a = Math.atan2(p.z, p.x);
    const vein = Math.pow(Math.abs(Math.cos(a * 6)), 40) * 0.25;
    out.copy(inner).lerp(outer, smoothstep(0.1, 1, r)).multiplyScalar(1 + vein);
  });
}

function lotusGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pink = new THREE.Color('#ff8dbb');
  const tip = new THREE.Color('#fff0f6');
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 8 : 6;
    for (let i = 0; i < count; i++) {
      const g = new THREE.SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      g.scale(0.07, 0.2, 0.03);
      g.translate(0, 0, 0.03);
      g.rotateX(ring === 0 ? 0.95 : 0.45);
      g.rotateY((i / count) * Math.PI * 2 + ring * 0.3);
      parts.push(prepForMerge(g, (p, _n, out) => out.copy(pink).lerp(tip, smoothstep(0.02, 0.18, p.y))));
    }
  }
  const center = new THREE.IcosahedronGeometry(0.05, 1);
  center.translate(0, 0.04, 0);
  const yellow = new THREE.Color('#ffd23b');
  parts.push(prepForMerge(center, (_p, _n, out) => out.copy(yellow)));
  return mergeGeometries(parts);
}

function reedClumpGeometry(rng: Rng): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const green = new THREE.Color('#5c9e3a');
  const tipGreen = new THREE.Color('#b9dc75');
  const brown = new THREE.Color('#7a4a26');
  for (let i = 0; i < 7; i++) {
    const h = rng.range(0.7, 1.3);
    const g = new THREE.ConeGeometry(0.03, h, 4, 3, true);
    g.translate(0, h / 2, 0);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const lean = rng.range(0.1, 0.35);
    const la = rng.range(0, Math.PI * 2);
    for (let k = 0; k < pos.count; k++) {
      const t = pos.getY(k) / h;
      pos.setX(k, pos.getX(k) + Math.cos(la) * lean * t * t);
      pos.setZ(k, pos.getZ(k) + Math.sin(la) * lean * t * t);
    }
    g.computeVertexNormals();
    g.translate(rng.range(-0.15, 0.15), 0, rng.range(-0.15, 0.15));
    parts.push(prepForMerge(g, (p, _n, out) => out.copy(green).lerp(tipGreen, smoothstep(0, 1.2, p.y))));
  }
  for (let i = 0; i < 2; i++) {
    const h = rng.range(0.9, 1.2);
    const x = rng.range(-0.1, 0.1);
    const z = rng.range(-0.1, 0.1);
    const stem = new THREE.CylinderGeometry(0.012, 0.016, h, 4);
    stem.translate(x, h / 2, z);
    parts.push(prepForMerge(stem, (_p, _n, out) => out.copy(green)));
    const head = new THREE.CapsuleGeometry(0.035, 0.16, 3, 6);
    head.translate(x, h + 0.02, z);
    parts.push(prepForMerge(head, (_p, n, out) => out.copy(brown).multiplyScalar(0.85 + Math.max(0, n.y) * 0.3)));
  }
  return mergeGeometries(parts);
}

export interface PondResult {
  object: THREE.Group;
  update(time: number): void;
}

export function createPond(): PondResult {
  const group = new THREE.Group();
  group.name = 'Pond';
  const b = pondBounds();
  const sdf = bakeSdfTexture(b);
  const mat = waterMaterial(sdf, b);
  mat.uniforms.uTime = globalUniforms.uTime;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ).rotateX(-Math.PI / 2), mat);
  water.position.set((b.minX + b.maxX) / 2, WORLD.waterLevel, (b.minZ + b.maxZ) / 2);
  water.renderOrder = 2;
  water.name = 'Water';
  group.add(water);

  const rng = new Rng(31337);

  // Lily pads (animated bob/drift).
  const pads: Array<{ x: number; z: number; s: number; rot: number; phase: number }> = [];
  for (let i = 0; i < 400 && pads.length < 26; i++) {
    const x = rng.range(b.minX, b.maxX);
    const z = rng.range(b.minZ, b.maxZ);
    if (pondSDF(x, z) > -1.3) continue;
    if (Math.abs(z - BRIDGE.z) < 2.2) continue;
    if (pads.some((p) => Math.hypot(p.x - x, p.z - z) < 1.1)) continue;
    pads.push({ x, z, s: rng.range(0.35, 0.62), rot: rng.range(0, Math.PI * 2), phase: rng.range(0, 10) });
  }
  const padMesh = new THREE.InstancedMesh(
    lilyPadGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide }),
    pads.length,
  );
  padMesh.name = 'LilyPads';
  padMesh.receiveShadow = true;
  group.add(padMesh);

  const lotusPads = pads.filter((_, i) => i % 4 === 0);
  const lotus = new THREE.InstancedMesh(
    lotusGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide }),
    lotusPads.length,
  );
  lotus.name = 'Lotus';
  lotus.castShadow = true;
  group.add(lotus);

  // Reeds on the banks.
  const reedGeo = reedClumpGeometry(rng);
  const reedSpots: THREE.Matrix4[] = [];
  for (let i = 0; i < 600 && reedSpots.length < 24; i++) {
    const x = rng.range(b.minX, b.maxX);
    const z = rng.range(b.minZ, b.maxZ);
    const sd = pondSDF(x, z);
    if (sd < -0.7 || sd > 0.2) continue;
    if (Math.abs(z - BRIDGE.z) < 3.2) continue;
    reedSpots.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, Math.max(terrainHeight(x, z), WORLD.waterLevel - 0.1), z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, 6.28)),
        new THREE.Vector3().setScalar(rng.range(0.8, 1.2)),
      ),
    );
  }
  const reedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  applyWind(reedMat, { amplitude: 0.12, heightScale: 0.9, frequency: 1.7 });
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedSpots.length);
  reedSpots.forEach((m, i) => reeds.setMatrixAt(i, m));
  reeds.name = 'Reeds';
  reeds.castShadow = true;
  reeds.computeBoundingSphere();
  group.add(reeds);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();

  const update = (time: number) => {
    pads.forEach((pad, i) => {
      const bob = Math.sin(time * 0.9 + pad.phase) * 0.015;
      e.set(Math.sin(time * 0.7 + pad.phase) * 0.03, pad.rot + Math.sin(time * 0.15 + pad.phase) * 0.15, Math.cos(time * 0.8 + pad.phase) * 0.03);
      q.setFromEuler(e);
      s.setScalar(pad.s);
      p.set(pad.x, WORLD.waterLevel + 0.02 + bob, pad.z);
      m.compose(p, q, s);
      padMesh.setMatrixAt(i, m);
      const li = lotusPads.indexOf(pad);
      if (li >= 0) {
        s.setScalar(pad.s * 1.6);
        p.y += 0.02;
        m.compose(p, q, s);
        lotus.setMatrixAt(li, m);
      }
    });
    padMesh.instanceMatrix.needsUpdate = true;
    lotus.instanceMatrix.needsUpdate = true;
  };
  update(0);
  padMesh.computeBoundingSphere();
  lotus.computeBoundingSphere();

  return { object: group, update };
}
