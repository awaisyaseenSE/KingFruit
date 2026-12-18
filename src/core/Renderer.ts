import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualitySettings } from './Quality';

/**
 * WebGL renderer + post-processing chain:
 *   scene (MSAA, half-float) -> gentle bloom -> colour grade + vignette -> tone map / sRGB.
 * Low tier renders straight to the canvas with no post effects.
 */

const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.42 },
    uWarmth: { value: new THREE.Vector3(1.02, 1.0, 0.97) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uVignette;
    uniform vec3 uWarmth;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSaturation) * uWarmth;
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - dot(d, d) * uVignette;
      gl_FragColor = c;
    }`,
};

/**
 * Clamps HDR values and removes NaN/Inf right after the scene render. Very glossy surfaces
 * (clearcoat eyes/skin) mirroring the sun can overflow the half-float target to Inf; without
 * this, the bloom blur smears Inf/NaN across most of the screen (seen as a blank frame).
 */
const SanitizeShader = {
  name: 'SanitizeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uMax: { value: 24 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uMax;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
      gl_FragColor = vec4(clamp(c.rgb, 0.0, uMax), clamp(c.a, 0.0, 1.0));
    }`,
};

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  pixelRatio = 1;
  /** The tier's pixel ratio before adaptive scaling. */
  basePixelRatio = 1;
  /** Phase 6 adaptive resolution: multiplier on the base pixel ratio (0.6 – 1). */
  renderScale = 1;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly quality: QualitySettings,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !quality.postProcessing,
      powerPreference: 'high-performance',
      stencil: false,
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const tm = new URLSearchParams(location.search).get('tm');
    r.toneMapping =
      tm === 'agx' ? THREE.AgXToneMapping : tm === 'neutral' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = tm === 'agx' ? 1.1 : tm === 'neutral' ? 0.9 : 1.0;
    r.shadowMap.enabled = true;
    // r18x PCF uses a soft Vogel-disk kernel driven by light.shadow.radius.
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
    this.pixelRatio = this.basePixelRatio;
    r.setPixelRatio(this.pixelRatio);
  }

  setupPost(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.quality.postProcessing) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: this.quality.msaaSamples,
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new ShaderPass(SanitizeShader));
    if (this.quality.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.16, 0.45, 1.25);
      composer.addPass(this.bloom);
    }
    composer.addPass(new ShaderPass(GradeShader));
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  /** Change the render resolution (adaptive quality); call `resize` afterwards. */
  setRenderScale(scale: number): void {
    this.renderScale = Math.round(Math.min(1, Math.max(0.6, scale)) * 100) / 100;
    this.pixelRatio = this.basePixelRatio * this.renderScale;
    this.renderer.setPixelRatio(this.pixelRatio);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(width, height);
    }
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.info.reset();
    if (this.composer) this.composer.render();
    else this.renderer.render(scene, camera);
  }
}
