import * as THREE from 'three';
import { Rng } from '../utils/random';
import { lumpySphere, mergeGeometries, prepForMerge } from '../utils/geometry';
import { globalUniforms } from '../core/GlobalUniforms';

/** Palette shared by sky, fog and environment reflections. */
export const SKY_COLORS = {
  top: new THREE.Color('#3f9ee8'),
  horizon: new THREE.Color('#c9ecfb'),
  bottom: new THREE.Color('#a8d8a0'),
  sun: new THREE.Color('#fff3d6'),
  fog: new THREE.Color('#bfe3f2'),
};

export const SUN_DIRECTION = new THREE.Vector3(0.55, 0.82, 0.42).normalize();

function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SkyGradient',
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: SKY_COLORS.top },
      uHorizon: { value: SKY_COLORS.horizon },
      uBottom: { value: SKY_COLORS.bottom },
      uSunDir: { value: SUN_DIRECTION },
      uSunColor: { value: SKY_COLORS.sun },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uBottom;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uTop, pow(smoothstep(-0.02, 0.85, h), 0.7));
        col = mix(col, uBottom, smoothstep(0.0, -0.25, h));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(s, 6.0) * 0.18 + pow(s, 90.0) * 0.6 + pow(s, 1200.0) * 4.0);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createSkyDome(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), skyMaterial());
  mesh.name = 'SkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/**
 * Pre-filtered environment map built from the same sky + a green ground hemisphere,
 * so glossy fruit reflects blue sky above and meadow below.
 */
export function createEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMaterial()));
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(90, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#6fae4a' }),
  );
  ground.position.y = -6;
  envScene.add(ground);
  // A few bright soft panels give pleasant broad highlights on glossy surfaces.
  const panelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(3) });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(40, 22), panelMat);
  panel.position.copy(SUN_DIRECTION).multiplyScalar(70);
  panel.lookAt(0, 0, 0);
  envScene.add(panel);
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(50, 18), new THREE.MeshBasicMaterial({ color: new THREE.Color('#dff1ff').multiplyScalar(1.2) }));
  fill.position.set(-50, 30, 40);
  fill.lookAt(0, 0, 0);
  envScene.add(fill);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.02);
  pmrem.dispose();
  return rt.texture;
}

/** Puffy stylised clouds drifting slowly around the horizon. */
export function createClouds(): THREE.Object3D {
  const rng = new Rng(55);
  const group = new THREE.Group();
  group.name = 'Clouds';
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng.range(-0.15, 0.15);
    const r = rng.range(210, 290);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const cy = rng.range(55, 95);
    const puffs = rng.int(5, 9);
    const size = rng.range(14, 24);
    for (let p = 0; p < puffs; p++) {
      const t = p / (puffs - 1) - 0.5;
      const pr = size * rng.range(0.45, 0.8) * (1 - Math.abs(t) * 0.8);
      const g = lumpySphere(pr, 2, rng.range(0, 100), 0.12);
      g.scale(1, 0.72, 1);
      // Tangential spread so clouds face the centre.
      const tx = -Math.sin(a) * t * size * 2.6;
      const tz = Math.cos(a) * t * size * 2.6;
      g.translate(cx + tx + rng.range(-3, 3), cy + rng.range(-2, 4) + (1 - Math.abs(t)) * size * 0.25, cz + tz + rng.range(-3, 3));
      geos.push(
        prepForMerge(g, (pos, n, out) => {
          const shade = 0.82 + Math.max(0, n.y) * 0.18;
          out.setRGB(shade, shade, Math.min(1, shade * 1.03));
          void pos;
        }),
      );
    }
  }
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    emissive: new THREE.Color('#dfeefa'),
    emissiveIntensity: 0.55,
    fog: false,
  });
  const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
  mesh.name = 'CloudMesh';
  group.add(mesh);
  // onBeforeRender only fires for renderables, so the mesh drives its parent's drift.
  mesh.onBeforeRender = () => {
    group.rotation.y = globalUniforms.uTime.value * 0.0035;
  };
  return group;
}

/** Soft rolling hills ringing the valley, tinted by fog into atmospheric layers. */
export function createDistantHills(): THREE.Mesh {
  const rng = new Rng(808);
  const geos: THREE.BufferGeometry[] = [];
  const greens = ['#5fa548', '#6db552', '#4f9845', '#7cbf5a'];
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 22 : 18;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.range(-0.1, 0.1) + ring * 0.13;
      const r = ring === 0 ? rng.range(98, 118) : rng.range(140, 175);
      const s = ring === 0 ? rng.range(18, 30) : rng.range(30, 48);
      const g = lumpySphere(1, 2, rng.range(0, 99), 0.08);
      g.scale(s * rng.range(1.2, 1.8), s * rng.range(0.45, 0.7), s * rng.range(0.9, 1.2));
      g.rotateY(-a);
      g.translate(Math.cos(a) * r, -s * 0.15 + (ring ? 4 : 0), Math.sin(a) * r);
      const base = new THREE.Color(rng.pick(greens));
      geos.push(
        prepForMerge(g, (p, n, out) => {
          out.copy(base).multiplyScalar(0.75 + Math.max(0, n.y) * 0.35);
          void p;
        }),
      );
    }
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(geos),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  mesh.name = 'DistantHills';
  return mesh;
}

export interface SunRig {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** Keep the shadow frustum centred on the player, snapped to texels to avoid shimmer. */
  follow(target: THREE.Vector3): void;
}

export function createLighting(scene: THREE.Scene, shadowMapSize: number, softShadows = true): SunRig {
  const hemi = new THREE.HemisphereLight('#cfe8ff', '#4a7a30', 0.75);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff0d4', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  const ext = 26;
  sun.shadow.camera.left = -ext;
  sun.shadow.camera.right = ext;
  sun.shadow.camera.top = ext;
  sun.shadow.camera.bottom = -ext;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = softShadows ? 2.5 : 1;
  scene.add(sun);
  scene.add(sun.target);

  const texel = (ext * 2) / shadowMapSize;
  const center = new THREE.Vector3();
  return {
    sun,
    hemi,
    follow(target: THREE.Vector3) {
      center.copy(target);
      center.x = Math.round(center.x / texel) * texel;
      center.z = Math.round(center.z / texel) * texel;
      sun.target.position.copy(center);
      sun.position.copy(center).addScaledVector(SUN_DIRECTION, 70);
    },
  };
}
