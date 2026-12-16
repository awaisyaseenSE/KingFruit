import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { globalUniforms } from '../core/GlobalUniforms';
import { bannerTexture, carpetTexture, royalEmblemTextures, softDotTexture } from '../materials/Textures';
import { WORLD, groundHeight } from './WorldLayout';
import type { CircleCollider } from '../physics/Colliders';

/**
 * The Royal Platform — the heart of Fruit Paradise and the future crown objective.
 * Two rounded marble tiers with gold trim, an inlaid emblem, a pedestal with a velvet
 * cushion, a floating golden halo marking where the crown will appear, lantern bollards
 * and four swaying royal banners.
 */

export interface PlatformResult {
  object: THREE.Group;
  colliders: CircleCollider[];
  /** World position where the crown will rest (Phase 2). */
  crownAnchor: THREE.Vector3;
  update(time: number, dt: number): void;
}

function tierProfile(R: number, y0: number, y1: number): THREE.Vector2[] {
  const b = 0.1; // bevel radius
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.001, y1)];
  pts.push(new THREE.Vector2(R - b * 1.6, y1));
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - b + Math.sin(a) * b, y1 - b + Math.cos(a) * b));
  }
  pts.push(new THREE.Vector2(R, y0 + 0.08));
  pts.push(new THREE.Vector2(R + 0.06, y0 + 0.02));
  pts.push(new THREE.Vector2(R + 0.1, y0 - 0.05));
  // Reverse so lathe normals face outward (profile must go bottom -> top).
  return pts.reverse();
}

function pedestalProfile(): THREE.Vector2[] {
  const raw: Array<[number, number]> = [
    [0.95, 0],
    [0.98, 0.08],
    [0.9, 0.16],
    [0.7, 0.24],
    [0.58, 0.4],
    [0.54, 0.62],
    [0.58, 0.82],
    [0.72, 0.94],
    [0.86, 1.0],
    [0.9, 1.06],
    [0.86, 1.12],
    [0.001, 1.12],
  ];
  return raw.map(([r, y]) => new THREE.Vector2(r, y));
}

/** Carpet strip along `angle`, draped over the platform steps via the ground height function. */
function carpetGeometry(angle: number, r0: number, r1: number, width: number): THREE.BufferGeometry {
  const dir = new THREE.Vector2(Math.sin(angle), Math.cos(angle));
  const side = new THREE.Vector2(dir.y, -dir.x);
  const along = Math.ceil((r1 - r0) / 0.06);
  const across = 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= along; i++) {
    const r = r0 + ((r1 - r0) * i) / along;
    for (let j = 0; j <= across; j++) {
      const s = (j / across - 0.5) * width;
      const x = dir.x * r + side.x * s;
      const z = dir.y * r + side.y * s;
      // Sample the height slightly inward so the carpet drapes over each step's rounded lip.
      const rr = Math.max(r0, r - 0.22);
      const h = groundHeight(dir.x * rr + side.x * s, dir.y * rr + side.y * s);
      // Sit above the path ribbons (+0.035) that overlap the carpet ends on the plaza.
      pos.push(x, h + 0.055, z);
      uv.push(j / across, (r - r0) / (width * 4));
    }
  }
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + across + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Make sure faces point up regardless of strip orientation.
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  if (n.getY(0) < 0) {
    g.setIndex(idx.map((_, k) => idx[k - (k % 3) + 2 - (k % 3)]));
    g.computeVertexNormals();
  }
  return g;
}

export function createRoyalPlatform(): PlatformResult {
  const group = new THREE.Group();
  group.name = 'RoyalPlatform';
  const colliders: CircleCollider[] = [];

  const marble = new THREE.MeshStandardMaterial({ color: '#e3d6bd', roughness: 0.38, envMapIntensity: 0.7 });
  const marbleShade = new THREE.MeshStandardMaterial({ color: '#cdbd9e', roughness: 0.48, envMapIntensity: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ color: '#f0bf55', metalness: 1, roughness: 0.24, envMapIntensity: 1.3 });

  // Tiers.
  const tier1 = new THREE.Mesh(new THREE.LatheGeometry(tierProfile(WORLD.tier1Radius, 0, WORLD.tier1Height), 128), marbleShade);
  const tier2 = new THREE.Mesh(new THREE.LatheGeometry(tierProfile(WORLD.tier2Radius, WORLD.tier1Height - 0.05, WORLD.tier2Height), 128), marble);
  for (const t of [tier1, tier2]) {
    t.castShadow = true;
    t.receiveShadow = true;
    group.add(t);
  }
  // Gold trim rings.
  for (const [r, y] of [
    [WORLD.tier1Radius - 0.02, WORLD.tier1Height - 0.06],
    [WORLD.tier2Radius - 0.02, WORLD.tier2Height - 0.06],
  ] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 8, 160), gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }

  // Emblem inlay on the top tier.
  const emblem = royalEmblemTextures();
  const inlay = new THREE.Mesh(
    new THREE.CircleGeometry(WORLD.tier2Radius - 0.3, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      map: emblem.map,
      metalnessMap: emblem.metalRough,
      roughnessMap: emblem.metalRough,
      metalness: 1,
      roughness: 1,
      envMapIntensity: 1.1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  inlay.position.y = WORLD.tier2Height + 0.002;
  inlay.receiveShadow = true;
  group.add(inlay);

  // Royal carpets running up the steps from the four cardinal paths.
  const carpetMat = new THREE.MeshPhysicalMaterial({
    map: carpetTexture(),
    roughness: 0.75,
    sheen: 0.9,
    sheenColor: new THREE.Color('#ff8aa0'),
    sheenRoughness: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (let i = 0; i < 4; i++) {
    const carpet = new THREE.Mesh(carpetGeometry((i * Math.PI) / 2, 1.25, WORLD.plazaRadius - 0.6, 1.5), carpetMat);
    carpet.receiveShadow = true;
    carpet.name = 'RoyalCarpet';
    group.add(carpet);
  }

  // Pedestal.
  const pedestal = new THREE.Mesh(new THREE.LatheGeometry(pedestalProfile(), 64), marble);
  pedestal.position.y = WORLD.tier2Height;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);
  for (const [r, y] of [
    [0.9, 0.1],
    [0.56, 0.62],
    [0.88, 1.06],
  ] as const) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 8, 64), gold);
    band.rotation.x = Math.PI / 2;
    band.position.y = WORLD.tier2Height + y;
    group.add(band);
  }
  colliders.push({ x: 0, z: 0, r: WORLD.pedestalRadius });

  // Velvet cushion.
  const cushionGeo = new RoundedBoxGeometry(1.4, 0.38, 1.4, 5, 0.18);
  const cp = cushionGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i);
    const z = cp.getZ(i);
    const y = cp.getY(i);
    const puff = 1 - (x * x + z * z) * 0.55;
    cp.setY(i, y * Math.max(0.35, puff));
  }
  cushionGeo.computeVertexNormals();
  const velvet = new THREE.MeshPhysicalMaterial({
    color: '#a8102c',
    roughness: 0.62,
    sheen: 1,
    sheenColor: new THREE.Color('#ff7d98'),
    sheenRoughness: 0.35,
  });
  const cushion = new THREE.Mesh(cushionGeo, velvet);
  const cushionY = WORLD.tier2Height + 1.12 + 0.12;
  cushion.position.y = cushionY;
  cushion.rotation.y = Math.PI / 4;
  cushion.castShadow = true;
  cushion.receiveShadow = true;
  group.add(cushion);
  // Tassels.
  const tasselGeo = new THREE.ConeGeometry(0.05, 0.16, 10);
  const knotGeo = new THREE.SphereGeometry(0.05, 10, 8);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2 + Math.PI / 4;
    const x = Math.cos(a) * 0.93;
    const z = Math.sin(a) * 0.93;
    const knot = new THREE.Mesh(knotGeo, gold);
    knot.position.set(x, cushionY - 0.02, z);
    const tassel = new THREE.Mesh(tasselGeo, gold);
    tassel.position.set(x, cushionY - 0.13, z);
    group.add(knot, tassel);
  }

  // Floating golden halo + light column marking the crown spot.
  const crownAnchor = new THREE.Vector3(0, cushionY + 0.55, 0);
  const haloMat = new THREE.MeshStandardMaterial({
    color: '#ffd36b',
    emissive: new THREE.Color('#ffb52e'),
    emissiveIntensity: 1.4,
    metalness: 0.6,
    roughness: 0.3,
  });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 12, 72), haloMat);
  halo.position.copy(crownAnchor);
  halo.rotation.x = Math.PI / 2;
  group.add(halo);
  const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.026, 10, 56), haloMat);
  halo2.position.copy(crownAnchor);
  group.add(halo2);

  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: globalUniforms.uTime, uColor: { value: new THREE.Color('#ffcf6e') } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float fade = pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.08, vUv.y);
        float shimmer = 0.75 + 0.25 * sin(vUv.y * 18.0 - uTime * 2.0 + vUv.x * 6.2831 * 3.0);
        gl_FragColor = vec4(uColor * fade * shimmer * 0.32, 1.0);
      }`,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 5, 32, 1, true), beamMat);
  beam.position.y = cushionY + 2.5;
  beam.renderOrder = 5;
  group.add(beam);

  // Orbiting sparkles.
  const sparkleCount = 26;
  const sparkleGeo = new THREE.BufferGeometry();
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sparkleCount * 3), 3));
  const sparkles = new THREE.Points(
    sparkleGeo,
    new THREE.PointsMaterial({
      map: softDotTexture(),
      color: '#ffe39a',
      size: 0.22,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sparkles.frustumCulled = false;
  group.add(sparkles);

  // Lantern bollards around the lower tier.
  const bollardGeo = new THREE.LatheGeometry(
    [
      [0.2, 0],
      [0.22, 0.06],
      [0.15, 0.12],
      [0.12, 0.5],
      [0.17, 0.56],
      [0.001, 0.58],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    20,
  );
  const orbMat = new THREE.MeshStandardMaterial({ color: '#fff1c2', emissive: new THREE.Color('#ffc65c'), emissiveIntensity: 1.1, roughness: 0.3 });
  const orbGeo = new THREE.SphereGeometry(0.13, 16, 12);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * (WORLD.tier1Radius - 0.45);
    const z = Math.sin(a) * (WORLD.tier1Radius - 0.45);
    const b = new THREE.Mesh(bollardGeo, marbleShade);
    b.position.set(x, WORLD.tier1Height, z);
    b.castShadow = true;
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.set(x, WORLD.tier1Height + 0.68, z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 6, 24), gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, WORLD.tier1Height + 0.58, z);
    group.add(b, orb, ring);
    colliders.push({ x, z, r: 0.24 });
  }

  // Banners on poles at the plaza diagonals.
  const poleMat = new THREE.MeshStandardMaterial({ color: '#6e4426', roughness: 0.6 });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTexture(),
    side: THREE.DoubleSide,
    alphaTest: 0.5,
    roughness: 0.75,
  });
  bannerMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        float hang = (1.0 - uv.y);
        float ph = modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.3;
        transformed.z += sin(uTime * 2.2 + position.y * 2.4 + ph) * 0.12 * hang + hang * hang * 0.15;
        transformed.x += sin(uTime * 1.7 + position.y * 3.1 + ph) * 0.04 * hang;`,
      );
  };
  bannerMat.customProgramCacheKey = () => 'banner-wave';
  const bannerGeo = new THREE.PlaneGeometry(0.95, 2.4, 6, 16);
  bannerGeo.translate(0, -1.2, 0);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const r = WORLD.plazaRadius - 1.6;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 4.6, 12), poleMat);
    pole.position.set(x, 2.3, z);
    pole.castShadow = true;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), gold);
    finial.position.set(x, 4.7, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.3, 16), marbleShade);
    base.position.set(x, 0.15, z);
    base.castShadow = true;
    // Holder's +Z faces the plaza centre; the banner hangs from a crossbar in front of the pole.
    const holder = new THREE.Group();
    holder.position.set(x, 4.35, z);
    holder.lookAt(0, 4.35, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 8), gold);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0, 0.13);
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, -0.05, 0.13);
    banner.castShadow = true;
    holder.add(bar, banner);
    group.add(pole, finial, base, holder);
    colliders.push({ x, z, r: 0.38 });
  }

  const sparklePos = sparkleGeo.getAttribute('position') as THREE.BufferAttribute;
  const update = (time: number) => {
    halo.position.y = crownAnchor.y + Math.sin(time * 1.6) * 0.07;
    halo.rotation.z = time * 0.6;
    halo2.position.y = halo.position.y;
    halo2.rotation.y = time * 0.9;
    haloMat.emissiveIntensity = 1.2 + Math.sin(time * 2.4) * 0.3;
    for (let i = 0; i < sparkleCount; i++) {
      const a = time * (0.5 + (i % 5) * 0.12) + i * 2.399;
      const r = 0.55 + (i % 3) * 0.18 + Math.sin(time + i) * 0.05;
      const y = crownAnchor.y - 0.4 + ((time * 0.25 + i * 0.137) % 1) * 1.6;
      sparklePos.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
    }
    sparklePos.needsUpdate = true;
  };

  return { object: group, colliders, crownAnchor, update };
}
