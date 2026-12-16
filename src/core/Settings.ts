/**
 * Persistent player settings and profile, stored in LocalStorage.
 *
 * Everything is versioned and validated on load, so a corrupted or outdated entry falls back to
 * defaults instead of breaking the game. Storage failures (private mode, quota) are ignored:
 * the game still works, it just won't remember the choice.
 */

export type QualityPreference = 'auto' | 'low' | 'medium' | 'high';
export type CameraDistancePreference = 'close' | 'normal' | 'far';

export interface GameSettings {
  quality: QualityPreference;
  /** Camera orbit sensitivity multiplier (0.4 – 2.0). */
  sensitivity: number;
  invertY: boolean;
  cameraDistance: CameraDistancePreference;
  /** Calmer camera and fewer decorative UI animations. */
  reduceMotion: boolean;
  /** 0 – 100. */
  musicVolume: number;
  /** 0 – 100. */
  sfxVolume: number;
}

export interface PlayerProfile {
  coins: number;
}

const SETTINGS_KEY = 'kingfruit.settings.v1';
const PROFILE_KEY = 'kingfruit.profile.v1';

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

export const DEFAULT_SETTINGS: Readonly<GameSettings> = Object.freeze({
  quality: 'auto',
  sensitivity: 1,
  invertY: false,
  cameraDistance: 'normal',
  reduceMotion: false,
  musicVolume: 70,
  sfxVolume: 80,
});

export const CAMERA_DISTANCES: Record<CameraDistancePreference, number> = {
  close: 7.5,
  normal: 9.5,
  far: 12.5,
};

const clampNum = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : fallback;

function readJson(key: string): Record<string, unknown> | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: keep running with in-memory values */
  }
}

function sanitize(raw: Record<string, unknown> | null): GameSettings {
  const d = { ...DEFAULT_SETTINGS, reduceMotion: prefersReducedMotion() };
  if (!raw) return d;
  return {
    quality: oneOf(raw.quality, ['auto', 'low', 'medium', 'high'] as const, d.quality),
    sensitivity: clampNum(raw.sensitivity, 0.4, 2, d.sensitivity),
    invertY: typeof raw.invertY === 'boolean' ? raw.invertY : d.invertY,
    cameraDistance: oneOf(raw.cameraDistance, ['close', 'normal', 'far'] as const, d.cameraDistance),
    reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : d.reduceMotion,
    musicVolume: Math.round(clampNum(raw.musicVolume, 0, 100, d.musicVolume)),
    sfxVolume: Math.round(clampNum(raw.sfxVolume, 0, 100, d.sfxVolume)),
  };
}

type Listener = (settings: Readonly<GameSettings>, changed: ReadonlyArray<keyof GameSettings>) => void;

/** Observable settings store. Call `update()` to change values; listeners receive the changed keys. */
export class SettingsStore {
  private value: GameSettings;
  private readonly listeners = new Set<Listener>();

  constructor() {
    this.value = sanitize(readJson(SETTINGS_KEY));
  }

  get(): Readonly<GameSettings> {
    return this.value;
  }

  update(patch: Partial<GameSettings>): void {
    const next = sanitize({ ...this.value, ...patch });
    const changed = (Object.keys(next) as Array<keyof GameSettings>).filter((k) => next[k] !== this.value[k]);
    if (!changed.length) return;
    this.value = next;
    writeJson(SETTINGS_KEY, next);
    for (const l of this.listeners) l(next, changed);
  }

  reset(): void {
    this.update({ ...DEFAULT_SETTINGS, reduceMotion: prefersReducedMotion() });
  }

  /** Subscribe; returns an unsubscribe function. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** Player profile (coins for now). Coins are earned in a later phase; the balance starts at zero. */
export class ProfileStore {
  private value: PlayerProfile;

  constructor() {
    const raw = readJson(PROFILE_KEY);
    this.value = { coins: Math.floor(clampNum(raw?.coins, 0, 1e9, 0)) };
  }

  get(): Readonly<PlayerProfile> {
    return this.value;
  }
}
