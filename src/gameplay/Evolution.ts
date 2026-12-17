import type { FruitId } from '../characters/fruits';

/**
 * Central, data-driven evolution and collectible configuration. Tune balance here only.
 *
 * XP thresholds are cumulative. Collectible XP values and spawn weights were balanced with
 * `scripts/balance-check.mjs` (a bot that walks to the nearest fruit) so that steady active
 * play reaches King Watermelon in a few minutes.
 */

export interface StageConfig {
  id: FruitId;
  name: string;
  /** Cumulative XP needed to reach this stage. */
  xp: number;
  /** Visual scale of the character (1 = cherry). */
  scale: number;
  maxSpeed: number;
  acceleration: number;
  deceleration: number;
  jumpSpeed: number;
  turnRate: number;
  /** Physical collision radius (m). */
  collisionRadius: number;
  /** Pickup radius for collectibles (m, horizontal). */
  collectRadius: number;
  /** Camera distance multiplier relative to the player's chosen distance. */
  cameraZoom: number;
  /** Camera look-at height above the feet (m). */
  cameraHeight: number;
  /** UI accent colour. */
  color: string;
}

export const STAGES: readonly StageConfig[] = [
  { id: 'cherry', name: 'Cherry', xp: 0, scale: 1.0, maxSpeed: 6.2, acceleration: 26, deceleration: 22, jumpSpeed: 7.4, turnRate: 13, collisionRadius: 0.45, collectRadius: 1.05, cameraZoom: 1.0, cameraHeight: 1.0, color: '#e83b50' },
  { id: 'strawberry', name: 'Strawberry', xp: 50, scale: 1.12, maxSpeed: 6.45, acceleration: 25.5, deceleration: 22, jumpSpeed: 7.5, turnRate: 12.6, collisionRadius: 0.5, collectRadius: 1.2, cameraZoom: 1.07, cameraHeight: 1.1, color: '#f0323a' },
  { id: 'orange', name: 'Orange', xp: 125, scale: 1.24, maxSpeed: 6.7, acceleration: 25, deceleration: 21.5, jumpSpeed: 7.6, turnRate: 12.2, collisionRadius: 0.56, collectRadius: 1.35, cameraZoom: 1.14, cameraHeight: 1.2, color: '#ff8c14' },
  { id: 'mango', name: 'Mango', xp: 250, scale: 1.36, maxSpeed: 6.95, acceleration: 24.5, deceleration: 21, jumpSpeed: 7.7, turnRate: 11.8, collisionRadius: 0.61, collectRadius: 1.5, cameraZoom: 1.21, cameraHeight: 1.3, color: '#ffa216' },
  { id: 'pineapple', name: 'Pineapple', xp: 450, scale: 1.5, maxSpeed: 7.2, acceleration: 24, deceleration: 20.5, jumpSpeed: 7.85, turnRate: 11.4, collisionRadius: 0.67, collectRadius: 1.65, cameraZoom: 1.29, cameraHeight: 1.42, color: '#f3ac1c' },
  { id: 'watermelon', name: 'King Watermelon', xp: 750, scale: 1.72, maxSpeed: 7.45, acceleration: 23.5, deceleration: 20, jumpSpeed: 8.0, turnRate: 11, collisionRadius: 0.77, collectRadius: 1.9, cameraZoom: 1.4, cameraHeight: 1.6, color: '#2f7d2c' },
];

export const MAX_STAGE = STAGES.length - 1;

export type CollectibleKind = 'cherry' | 'strawberry' | 'orange' | 'mango' | 'pineapple' | 'golden';

export interface CollectibleConfig {
  kind: CollectibleKind;
  name: string;
  xp: number;
  /** Relative spawn weight. */
  weight: number;
  /** Juice / text colour. */
  color: string;
}

export const COLLECTIBLES: Record<CollectibleKind, CollectibleConfig> = {
  cherry: { kind: 'cherry', name: 'Cherry', xp: 5, weight: 30, color: '#e8253a' },
  strawberry: { kind: 'strawberry', name: 'Strawberry', xp: 8, weight: 24, color: '#ff3b4f' },
  orange: { kind: 'orange', name: 'Orange', xp: 12, weight: 18, color: '#ff9a1a' },
  mango: { kind: 'mango', name: 'Mango', xp: 16, weight: 13, color: '#ffae22' },
  pineapple: { kind: 'pineapple', name: 'Pineapple', xp: 22, weight: 9, color: '#ffd23a' },
  golden: { kind: 'golden', name: 'Golden Fruit', xp: 40, weight: 0, color: '#ffd84a' },
};

export const COLLECTIBLE_KINDS = Object.keys(COLLECTIBLES) as CollectibleKind[];

export const SPAWN_RULES = {
  /** Fruits on the map at any time (same on every quality tier so balance never changes). */
  activeCount: 40,
  /** At most this many golden fruits at once; each spawn has this chance to be golden. */
  maxGolden: 1,
  goldenChance: 0.06,
  /** Seconds before a collected fruit reappears somewhere else. */
  respawnMin: 4,
  respawnMax: 8,
  /** Respawns avoid the player's surroundings so fruit never pops in under their feet. */
  respawnMinPlayerDistance: 9,
  /** Minimum spacing between active fruits (m). */
  minSpacing: 2.6,
};

export function stageForXp(xp: number): number {
  let s = 0;
  for (let i = 0; i < STAGES.length; i++) if (xp >= STAGES[i].xp) s = i;
  return s;
}

/**
 * Session progression: XP, stage and collection statistics. The visible stage can lag behind
 * the XP-derived target while an evolution animation is playing; `pendingStage` tells the game
 * when to start the next evolution (one stage at a time).
 */
export class Progression {
  xp = 0;
  /** Stage currently shown (advanced by the evolution sequence). */
  stage = 0;
  collected = 0;
  readonly byKind: Record<CollectibleKind, number> = { cherry: 0, strawberry: 0, orange: 0, mango: 0, pineapple: 0, golden: 0 };

  reset(): void {
    this.xp = 0;
    this.stage = 0;
    this.collected = 0;
    for (const k of COLLECTIBLE_KINDS) this.byKind[k] = 0;
  }

  add(kind: CollectibleKind): number {
    const xp = COLLECTIBLES[kind].xp;
    this.xp += xp;
    this.collected++;
    this.byKind[kind]++;
    return xp;
  }

  /** Add XP from any source (fruit already goes through `add`). */
  gain(xp: number): void {
    this.xp += Math.max(0, Math.round(xp));
  }

  /**
   * Absorption penalty: lose `fraction` of the XP earned inside the current stage. The stage
   * itself is never lost (no de-evolution). Returns the XP lost.
   */
  lose(fraction: number): number {
    const floor = STAGES[this.stage].xp;
    const lost = Math.floor(Math.max(0, this.xp - floor) * fraction);
    this.xp -= lost;
    return lost;
  }

  /** The stage the current XP earns. */
  get targetStage(): number {
    return stageForXp(this.xp);
  }

  /** Next stage to evolve into, or -1 if none is due. */
  get pendingStage(): number {
    return this.targetStage > this.stage ? this.stage + 1 : -1;
  }

  /** XP progress within the shown stage: [floor, ceiling, fraction]; at max stage the bar is full. */
  get bar(): { from: number; to: number; fraction: number; max: boolean } {
    if (this.stage >= MAX_STAGE) return { from: STAGES[MAX_STAGE].xp, to: STAGES[MAX_STAGE].xp, fraction: 1, max: true };
    const from = STAGES[this.stage].xp;
    const to = STAGES[this.stage + 1].xp;
    return { from, to, fraction: Math.min(1, (this.xp - from) / (to - from)), max: false };
  }
}
