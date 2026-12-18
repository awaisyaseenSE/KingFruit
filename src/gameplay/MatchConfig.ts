import type { QualityTier } from '../core/Quality';

/**
 * Every Phase 4 competitive rule in one place: match length, absorption, crown objective,
 * power-ups and AI. The same rules apply to the player and to every bot.
 * Balance was measured with `scripts/match-sim.mjs` (see PROJECT_STATUS.md).
 */

export const MATCH = {
  /** Match length in seconds once "GO!" is shown. */
  duration: 300,
  /** Countdown before play starts (3-2-1). */
  countdown: 3,
  /** Bots per quality tier (fixed for the whole match). */
  bots: { low: 6, medium: 10, high: 10 } as Record<QualityTier, number>,
  /** Fruit on the map: base + per participant (more competitors → more fruit). */
  fruitBase: 18,
  fruitPerParticipant: 2,
  /**
   * Catch-up: fruit XP × (1 + this × stages behind the current leader), capped. The same rule
   * applies to everyone, so the field stays close enough for several Kings to contest the crown.
   */
  catchUpPerStage: 0.15,
  catchUpMax: 1.6,
};

export const ABSORB = {
  /** The attacker must be at least this many stages bigger. */
  minStageGap: 1,
  /** Seconds of sustained deep contact needed (progress decays when contact breaks). */
  contactTime: 0.75,
  /** Contact = centre distance below attacker radius + this × victim radius. */
  contactDepth: 0.55,
  /** Progress decay speed (× contact rate) when the victim slips away. */
  decay: 1.6,
  /** XP reward: base + per victim stage. */
  rewardBase: 12,
  rewardPerStage: 8,
  /** Victim loses this fraction of the XP earned inside their current stage (stage is kept). */
  penaltyFraction: 0.35,
  /** Seconds the absorbed fruit is out of play before respawning. */
  respawnDelay: 2.5,
  /** Protection after (re)spawning: can't be absorbed. */
  spawnProtection: 3.5,
  /** The same attacker can't absorb the same victim again for this long (anti-farming). */
  repeatCooldown: 30,
};

export const CROWN = {
  /**
   * After the first King appears, the crown descends its golden beam and lands after this long
   * (an on-screen countdown is shown). Rivals close to King get a fair chance to evolve and gather.
   */
  arrivalTime: 15,
  /** Seconds of continuous possession that win the match. */
  defenseTime: 20,
  /** Horizontal capture radius around the pedestal centre (m). */
  captureRadius: 2.4,
  /** Sustained contact needed to steal from the holder (s). */
  stealTime: 1.1,
  /** Contact = centre distance below rA + rB + this (m). */
  stealReach: 0.55,
  /** The crown is heavy: its holder moves at this fraction of their speed, so rivals can catch up. */
  holderSpeed: 0.92,
  /** The new holder can't be robbed for this long (s). */
  transferImmunity: 3.5,
  /** Steal progress decay (× steal rate) when contact breaks. */
  stealDecay: 1.5,
};

/**
 * Dash (Phase 6 review, owner request): everyone's own escape tool, so a small fruit isn't
 * helpless against a bigger, faster one. Same rule for the player and every bot.
 *
 * While dashing nobody can absorb you, and any absorb progress on you is cleared. The crown is
 * heavy: its holder can't dash, so the crown contest is unchanged.
 */
export const DASH = {
  /** Speed multiplier while dashing (the burst starts at full speed, no acceleration ramp). */
  speedMultiplier: 2.1,
  /** Seconds the burst lasts. */
  duration: 0.3,
  /** Seconds before the next dash. */
  cooldown: 5,
  /** Bots dash when absorb progress on them passes this (they react, not foresee)... */
  botPanicProgress: 0.3,
  /** ...or when a fleeing bot's threat is this close (m, centre to centre beyond both radii). */
  botPanicGap: 1.2,
};

export type PowerUpKind = 'speed' | 'shield' | 'magnet' | 'double';

export interface PowerUpConfig {
  kind: PowerUpKind;
  name: string;
  /** Seconds the effect lasts. Picking up the same kind again refreshes it (no stacking). */
  duration: number;
  weight: number;
  color: string;
  tip: string;
}

export const POWERUPS: Record<PowerUpKind, PowerUpConfig> = {
  speed: { kind: 'speed', name: 'Speed Boost', duration: 6, weight: 30, color: '#38d4f0', tip: 'Speed Boost: you run 35% faster for a few seconds.' },
  shield: { kind: 'shield', name: 'Golden Shield', duration: 7, weight: 25, color: '#ffc83d', tip: 'Golden Shield: nobody can absorb you, and it stops crown thieves.' },
  magnet: { kind: 'magnet', name: 'Fruit Magnet', duration: 8, weight: 25, color: '#e83b50', tip: 'Fruit Magnet: nearby fruit flies to you.' },
  double: { kind: 'double', name: 'Double XP', duration: 10, weight: 20, color: '#a259f0', tip: 'Double XP: every fruit is worth twice as much.' },
};

export const POWERUP_KINDS = Object.keys(POWERUPS) as PowerUpKind[];

export const POWERUP_RULES = {
  /** Power-ups on the map at once. */
  active: 4,
  /** Seconds before a collected power-up reappears elsewhere. */
  respawnMin: 10,
  respawnMax: 16,
  /** Speed Boost multiplier on max speed. */
  speedMultiplier: 1.35,
  /** Fruit Magnet pull radius (m) and fruit pull speed (m/s). */
  magnetRadius: 6.5,
  magnetSpeed: 7,
  /** A participant can hold at most this many different effects at once. */
  maxActive: 2,
};

export type Personality = 'collector' | 'hunter' | 'survivor' | 'opportunist' | 'crown';

export interface PersonalityTuning {
  label: string;
  /** Flee from bigger fruit within this range (m). */
  fleeRadius: number;
  /** Chase smaller fruit within this range (m). */
  huntRadius: number;
  /** Multiplier on fruit desirability. */
  greed: number;
  /** How much a King wants the crown (0..1.5). */
  crownDrive: number;
  /** Detour range for power-ups (m). */
  powerupRange: number;
  /** Decision reaction delay (s), on top of the staggered update. */
  reaction: number;
}

export const PERSONALITIES: Record<Personality, PersonalityTuning> = {
  collector: { label: 'Collector', fleeRadius: 7, huntRadius: 4, greed: 1.3, crownDrive: 0.8, powerupRange: 7, reaction: 0.25 },
  hunter: { label: 'Hunter', fleeRadius: 6, huntRadius: 15, greed: 0.8, crownDrive: 1, powerupRange: 9, reaction: 0.15 },
  survivor: { label: 'Survivor', fleeRadius: 13, huntRadius: 0, greed: 1.1, crownDrive: 0.7, powerupRange: 10, reaction: 0.2 },
  opportunist: { label: 'Opportunist', fleeRadius: 9, huntRadius: 9, greed: 1, crownDrive: 1, powerupRange: 9, reaction: 0.2 },
  crown: { label: 'Crown Hunter', fleeRadius: 8, huntRadius: 7, greed: 1, crownDrive: 1.5, powerupRange: 8, reaction: 0.18 },
};

/** Original fruit-themed bot names and their accent colours (name tags). */
export const BOT_ROSTER: Array<{ name: string; color: string }> = [
  { name: 'Juicy Jo', color: '#ff6b81' },
  { name: 'Pip Pop', color: '#ffa94d' },
  { name: 'Zesty Zoe', color: '#ffd43b' },
  { name: 'Mango Max', color: '#ff922b' },
  { name: 'Kiwi Kai', color: '#8ce99a' },
  { name: 'Plum Pal', color: '#b197fc' },
  { name: 'Lulu Lime', color: '#a9e34b' },
  { name: 'Captain Citrus', color: '#ffc078' },
  { name: 'Bramble Bea', color: '#e599f7' },
  { name: 'Peachy Pete', color: '#ffa8a8' },
  { name: 'Coco Cruz', color: '#d0bfff' },
  { name: 'Berry Belle', color: '#f783ac' },
];

/** Ranking at time-out: XP, then crown possession time, then fruits collected, then join order. */
export const RANKING_RULES = 'Most XP wins. Ties: longest crown possession, then most fruit collected.';
