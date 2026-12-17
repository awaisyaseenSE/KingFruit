import * as THREE from 'three';
import { globalUniforms } from '../core/GlobalUniforms';

/**
 * Composable patches for built-in Three.js materials. Patching (instead of writing raw
 * ShaderMaterials) keeps PBR lighting, shadows and fog working everywhere.
 */

type Shader = THREE.WebGLProgramParametersWithUniforms;
type Patch = (shader: Shader) => void;

const patchKeys = new WeakMap<THREE.Material, string[]>();

function addPatch(material: THREE.Material, key: string, patch: Patch): void {
  const previous = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    patch(shader);
  };
  const keys = patchKeys.get(material) ?? [];
  keys.push(key);
  patchKeys.set(material, keys);
  material.customProgramCacheKey = () => keys.join('|');
  material.needsUpdate = true;
}

export interface WindOptions {
  /** Max horizontal sway in metres at full weight. */
  amplitude: number;
  frequency?: number;
  /**
   * 'height' weights sway by local position.y * heightScale (instanced plants);
   * 'attribute' uses a per-vertex `aWind` attribute (merged foliage).
   */
  mode?: 'height' | 'attribute';
  heightScale?: number;
  /** Bend away from the player (grass, flowers). */
  interactive?: boolean;
}

export function applyWind(material: THREE.Material, opts: WindOptions): void {
  const mode = opts.mode ?? 'height';
  const key = `wind-${mode}-${opts.interactive ? 'i' : 'n'}`;
  addPatch(material, key, (shader) => {
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.uniforms.uWindDir = globalUniforms.uWindDir;
    shader.uniforms.uWindStrength = globalUniforms.uWindStrength;
    shader.uniforms.uPlayerPos = globalUniforms.uPlayerPos;
    shader.uniforms.uWindAmp = { value: opts.amplitude };
    shader.uniforms.uWindFreq = { value: opts.frequency ?? 1.6 };
    shader.uniforms.uWindHeightScale = { value: opts.heightScale ?? 1 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform float uWindStrength;
        uniform vec3 uPlayerPos;
        uniform float uWindAmp;
        uniform float uWindFreq;
        uniform float uWindHeightScale;
        ${mode === 'attribute' ? 'attribute float aWind;' : ''}
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            mat4 kfInst = instanceMatrix;
          #else
            mat4 kfInst = mat4(1.0);
          #endif
          vec3 kfOrigin = (modelMatrix * kfInst * vec4(${mode === 'attribute' ? 'position' : 'vec3(0.0)'}, 1.0)).xyz;
          float kfWeight = ${mode === 'attribute' ? 'aWind' : 'max(position.y * uWindHeightScale, 0.0)'};
          kfWeight *= kfWeight;
          float kfPhase = uTime * uWindFreq + dot(kfOrigin.xz, vec2(0.23, 0.19));
          float kfGust = sin(uTime * 0.45 + kfOrigin.x * 0.035 + kfOrigin.z * 0.02) * 0.5 + 0.5;
          float kfWave = sin(kfPhase) * 0.55 + sin(kfPhase * 2.37 + 1.3) * 0.2 + kfGust * 0.65;
          vec2 kfWorld = uWindDir * kfWave * uWindAmp * uWindStrength * kfWeight;
          ${
            opts.interactive
              ? /* glsl */ `
          vec2 kfAway = kfOrigin.xz - uPlayerPos.xz;
          float kfDist = length(kfAway);
          float kfPush = (1.0 - smoothstep(0.25, 1.15, kfDist)) * step(abs(kfOrigin.y - uPlayerPos.y), 1.5);
          kfWorld += normalize(kfAway + vec2(1e-4)) * kfPush * 0.55 * kfWeight;
          transformed.y -= kfPush * 0.35 * kfWeight * position.y;`
              : ''
          }
          // Convert the world-space offset into the instance's local frame.
          vec3 kfAx = kfInst[0].xyz;
          vec3 kfAz = kfInst[2].xyz;
          float kfS2 = max(dot(kfAx, kfAx), 1e-4);
          transformed.x += dot(kfAx, vec3(kfWorld.x, 0.0, kfWorld.y)) / kfS2;
          transformed.z += dot(kfAz, vec3(kfWorld.x, 0.0, kfWorld.y)) / kfS2;
        }
        `,
      );
  });
}

export interface RimOptions {
  color: THREE.ColorRepresentation;
  power?: number;
  strength?: number;
}

/**
 * Soft Fresnel rim that fakes subsurface glow / backlight — the "juicy" edge seen on
 * the reference characters. Works with MeshStandardMaterial and MeshPhysicalMaterial.
 */
export function applyRimLight(material: THREE.Material, opts: RimOptions): { strength: { value: number } } {
  const strength = { value: opts.strength ?? 0.6 };
  addPatch(material, 'rim', (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(opts.color) };
    shader.uniforms.uRimPower = { value: opts.power ?? 2.5 };
    shader.uniforms.uRimStrength = strength;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimPower;
        uniform float uRimStrength;`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          float kfFres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), uRimPower);
          outgoingLight += uRimColor * kfFres * uRimStrength;
        }
        #include <opaque_fragment>`,
      );
  });
  return { strength };
}

/**
 * Vertical gradient "fake ambient occlusion" for vertex-coloured foliage — darkens
 * undersides so canopies read as soft volumes like painted references.
 */
export function applySoftBottomShade(material: THREE.Material, amount = 0.35): void {
  addPatch(material, 'bottomshade', (shader) => {
    shader.uniforms.uShadeAmount = { value: amount };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uShadeAmount;')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 kfWorldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          outgoingLight *= mix(1.0 - uShadeAmount, 1.0, smoothstep(-0.8, 0.6, kfWorldN.y));
        }
        #include <opaque_fragment>`,
      );
  });
}

/**
 * Keeps scenery from blocking the view (screen-door dithering, no sorting issues):
 *  - Whole objects dissolve when the camera gets too close to them horizontally
 *    (e.g. the camera backing into a tree). The object's centre comes from a per-vertex
 *    `aCenter` attribute (merged meshes) or from the instance matrix (instanced meshes),
 *    so a tree fades as a unit instead of showing a dithered slice.
 *  - Fragments between the camera and the player dissolve in a soft circle around the
 *    player ("x-ray" cutout), so the cherry is always visible under foliage.
 * Uses `globalUniforms.uPlayerView` (player position in view space, set each frame).
 */
export interface OcclusionOptions {
  /** Where the object's centre comes from. */
  center: 'attribute' | 'instance';
  /** Horizontal camera distance (m): fully hidden below [0], fully visible above [1]. */
  near?: [number, number];
}

export function applyOcclusionFade(material: THREE.Material, opts: OcclusionOptions): void {
  const [n0, n1] = opts.near ?? [2.6, 3.6];
  addPatch(material, `occlusion-${opts.center}`, (shader) => {
    shader.uniforms.uPlayerView = globalUniforms.uPlayerView;
    shader.uniforms.uNearFade = { value: new THREE.Vector2(n0, n1) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec2 uNearFade;
        varying float vKfNear;
        ${opts.center === 'attribute' ? 'attribute vec3 aCenter;' : ''}`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        {
          ${
            opts.center === 'attribute'
              ? 'vec3 kfC = (modelMatrix * vec4(aCenter, 1.0)).xyz;'
              : `#ifdef USE_INSTANCING
              vec3 kfC = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            #else
              vec3 kfC = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            #endif`
          }
          vKfNear = smoothstep(uNearFade.x, uNearFade.y, distance(cameraPosition.xz, kfC.xz));
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uPlayerView;
        varying float vKfNear;
        float kfBayer(vec2 p) {
          vec2 q = mod(floor(p), 4.0);
          int i = int(q.x) + int(q.y) * 4;
          int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
          return (float(b[i]) + 0.5) / 16.0;
        }`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
        {
          // Note: three's vViewPosition is the *negated* view-space position.
          float kfDepth = vViewPosition.z;
          float kfKeep = min(vKfNear, smoothstep(0.6, 1.2, kfDepth));
          float kfPlayerDepth = -uPlayerView.z;
          if (kfDepth < kfPlayerDepth - 0.6) {
            vec2 kfA = -vViewPosition.xy / kfDepth;
            vec2 kfB = uPlayerView.xy / kfPlayerDepth;
            kfKeep = min(kfKeep, smoothstep(0.08, 0.15, length(kfA - kfB)));
          }
          if (kfKeep < kfBayer(gl_FragCoord.xy)) discard;
        }`,
      );
  });
}

/** Adds an `aCenter` attribute (object centre, same space as positions) for occlusion fading. */
export function setCenterAttribute(geometry: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  const n = geometry.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = x;
    arr[i * 3 + 1] = y;
    arr[i * 3 + 2] = z;
  }
  geometry.setAttribute('aCenter', new THREE.BufferAttribute(arr, 3));
  return geometry;
}

/**
 * Phase 5 cosmetic skins: recolours a fruit's painted skin in the fragment shader (after the map
 * is sampled, before lighting), so seeds, pores, stripes and scales keep their detail.
 * Hue rotation, saturation, brightness and a luminance-preserving tint, plus an optional
 * animated rainbow sweep and twinkling specks. The neutral look is an exact identity.
 * Returns the uniforms; change them to switch skins without recompiling.
 */
export interface SkinUniforms {
  uSkinA: { value: THREE.Vector4 };
  uSkinTint: { value: THREE.Color };
  uSkinFx: { value: THREE.Vector2 };
}

export function applySkinLook(material: THREE.Material): SkinUniforms {
  const u: SkinUniforms = {
    uSkinA: { value: new THREE.Vector4(0, 1, 1, 0) },
    uSkinTint: { value: new THREE.Color(1, 1, 1) },
    uSkinFx: { value: new THREE.Vector2(0, 0) },
  };
  addPatch(material, 'skin', (shader) => {
    shader.uniforms.uSkinA = u.uSkinA;
    shader.uniforms.uSkinTint = u.uSkinTint;
    shader.uniforms.uSkinFx = u.uSkinFx;
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec4 uSkinA;   // hue (rad), saturation, brightness, tint mix
        uniform vec3 uSkinTint;
        uniform vec2 uSkinFx;  // rainbow (0/1), sparkle amount
        uniform float uTime;
        vec3 kfHue(vec3 c, float a) {
          const vec3 k = vec3(0.57735);
          float ca = cos(a);
          return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
        }
        float kfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float lum = dot(c, vec3(0.299, 0.587, 0.114));
          #ifdef USE_MAP
            vec2 kfUv = vMapUv;
          #else
            vec2 kfUv = vec2(0.5);
          #endif
          vec3 tint = uSkinTint;
          if (uSkinFx.x > 0.5) {
            // Rainbow: hue sweeps around the fruit and drifts over time.
            float h = kfUv.y * 6.2831 * 1.2 + kfUv.x * 3.1416 - uTime * 0.8;
            tint = 0.55 + 0.45 * cos(h + vec3(0.0, 2.094, 4.189));
          }
          c = kfHue(c, uSkinA.x);
          c = mix(vec3(lum), c, uSkinA.y);
          // Luminance-preserving tint: keeps the painted light/dark detail.
          vec3 tinted = tint * (0.35 + lum * 1.35);
          c = mix(c, tinted, uSkinA.w);
          c *= uSkinA.z;
          if (uSkinFx.y > 0.0) {
            vec2 cell = floor(kfUv * vec2(90.0, 60.0));
            float star = step(0.975, kfHash(cell));
            float tw = 0.5 + 0.5 * sin(uTime * 3.0 + kfHash(cell + 7.0) * 40.0);
            vec2 f = fract(kfUv * vec2(90.0, 60.0)) - 0.5;
            float dotMask = smoothstep(0.32, 0.0, length(f));
            c += star * dotMask * tw * uSkinFx.y * vec3(1.0, 0.97, 0.9) * 1.4;
          }
          diffuseColor.rgb = c;
        }`,
      );
  });
  return u;
}
