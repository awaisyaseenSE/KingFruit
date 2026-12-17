/**
 * Device quality tier. Chosen once at startup; every system reads its budget from here
 * so desktop gets lush density while phones keep a stable framerate.
 *
 * Override with the URL parameter `?quality=low|medium|high`.
 */
export type QualityTier = 'low' | 'medium' | 'high';

export interface QualitySettings {
  tier: QualityTier;
  maxPixelRatio: number;
  shadowMapSize: number;
  shadowsSoft: boolean;
  postProcessing: boolean;
  bloom: boolean;
  msaaSamples: number;
  grassBlades: number;
  flowerCount: number;
  particleCount: number;
  petalCount: number;
  butterflyCount: number;
  canopyDetail: number;
  terrainSegments: number;
  /** Fraction of far forest-ring trees (beyond the play area) that are rendered. */
  borderTreeKeep: number;
  fruitShadows: boolean;
}

const PRESETS: Record<QualityTier, Omit<QualitySettings, 'tier'>> = {
  low: {
    maxPixelRatio: 1.25,
    shadowMapSize: 1024,
    shadowsSoft: false,
    postProcessing: false,
    bloom: false,
    msaaSamples: 0,
    grassBlades: 9000,
    flowerCount: 900,
    particleCount: 120,
    petalCount: 50,
    butterflyCount: 4,
    canopyDetail: 2,
    terrainSegments: 140,
    borderTreeKeep: 0.5,
    fruitShadows: false,
  },
  medium: {
    maxPixelRatio: 1.6,
    shadowMapSize: 2048,
    shadowsSoft: true,
    postProcessing: true,
    bloom: true,
    msaaSamples: 2,
    grassBlades: 18000,
    flowerCount: 1500,
    particleCount: 220,
    petalCount: 110,
    butterflyCount: 7,
    canopyDetail: 2,
    terrainSegments: 180,
    borderTreeKeep: 0.75,
    fruitShadows: false,
  },
  high: {
    maxPixelRatio: 2,
    shadowMapSize: 2048,
    shadowsSoft: true,
    postProcessing: true,
    bloom: true,
    msaaSamples: 4,
    grassBlades: 42000,
    flowerCount: 2800,
    particleCount: 320,
    petalCount: 160,
    butterflyCount: 10,
    canopyDetail: 3,
    terrainSegments: 220,
    borderTreeKeep: 1,
    fruitShadows: true,
  },
};

export const isTouchDevice = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);

/** Tier forced through the URL (`?quality=`), used by tests and for troubleshooting. */
export function urlQualityOverride(): QualityTier | null {
  const param = new URLSearchParams(window.location.search).get('quality');
  return param === 'low' || param === 'medium' || param === 'high' ? param : null;
}

/** Best tier for this device, from simple hardware hints. */
export function detectTier(): QualityTier {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || isTouchDevice();
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;

  if (mobile) return cores >= 8 && memory >= 6 ? 'medium' : 'low';
  return cores >= 4 ? 'high' : 'medium';
}

/**
 * Resolves the tier to run: URL override, then the player's saved preference, then
 * auto-detection. The tier is fixed for the session because it decides how dense the
 * world is when it is built; the Settings screen reloads the page to change it.
 */
export function resolveTier(preference: 'auto' | QualityTier): QualityTier {
  return urlQualityOverride() ?? (preference === 'auto' ? detectTier() : preference);
}

export function createQualitySettings(preference: 'auto' | QualityTier = 'auto'): QualitySettings {
  const tier = resolveTier(preference);
  return { tier, ...PRESETS[tier] };
}
