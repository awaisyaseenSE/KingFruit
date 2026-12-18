import type { CharacterController } from '../characters/CharacterController';
import { Progression } from './Evolution';
import type { Personality, PowerUpKind } from './MatchConfig';

/**
 * One competitor: the player or a bot. Every rule (collection, XP, evolution, absorption,
 * power-ups, crown) reads and writes these fields the same way for everyone.
 */
export interface Participant {
  id: number;
  name: string;
  isPlayer: boolean;
  /** Accent colour for the name tag. */
  color: string;
  personality: Personality | null;
  controller: CharacterController;
  progression: Progression;
  /** Out of play (absorbed) until `respawnIn` reaches zero. */
  alive: boolean;
  respawnIn: number;
  /** Seconds of protection left after (re)spawning. */
  protectedFor: number;
  /** 0..1 spawn-in / absorb-out visual scale. */
  pop: number;
  /** Remaining seconds of each active power-up (0 = inactive). */
  power: Record<PowerUpKind, number>;
  /** Seconds left of the current dash burst (0 = not dashing). */
  dash: number;
  /** Seconds until the next dash is ready (0 = ready). */
  dashCooldown: number;
  /** Absorption in progress against this participant. */
  absorbBy: number;
  absorbProgress: number;
  /** attackerId → match time until which that attacker can't absorb this participant again. */
  cooldownFrom: Map<number, number>;
  /** Crown-steal progress against the current holder (0..1). */
  stealProgress: number;
  stats: ParticipantStats;
}

export interface ParticipantStats {
  collected: number;
  absorbed: number;
  timesAbsorbed: number;
  crownTime: number;
  powerups: number;
  dashes: number;
  xpLost: number;
  /** Match time at which this participant became King (-1 = never). */
  kingAt: number;
}

export function createParticipant(
  id: number,
  name: string,
  isPlayer: boolean,
  color: string,
  personality: Personality | null,
  controller: CharacterController,
  progression = new Progression(),
): Participant {
  return {
    id,
    name,
    isPlayer,
    color,
    personality,
    controller,
    progression,
    alive: true,
    respawnIn: 0,
    protectedFor: 0,
    pop: 1,
    power: { speed: 0, shield: 0, magnet: 0, double: 0 },
    dash: 0,
    dashCooldown: 0,
    absorbBy: -1,
    absorbProgress: 0,
    cooldownFrom: new Map(),
    stealProgress: 0,
    stats: { collected: 0, absorbed: 0, timesAbsorbed: 0, crownTime: 0, powerups: 0, dashes: 0, xpLost: 0, kingAt: -1 },
  };
}

/** Clear everything except identity, controller and progression object (session reset). */
export function resetParticipant(p: Participant): void {
  p.progression.reset();
  p.alive = true;
  p.respawnIn = 0;
  p.protectedFor = 0;
  p.pop = 1;
  p.power.speed = p.power.shield = p.power.magnet = p.power.double = 0;
  p.dash = p.dashCooldown = 0;
  p.absorbBy = -1;
  p.absorbProgress = 0;
  p.cooldownFrom.clear();
  p.stealProgress = 0;
  Object.assign(p.stats, { collected: 0, absorbed: 0, timesAbsorbed: 0, crownTime: 0, powerups: 0, dashes: 0, xpLost: 0, kingAt: -1 });
}

export const activePowerCount = (p: Participant): number => (Object.values(p.power) as number[]).filter((t) => t > 0).length;

/** Can `a` absorb `b` right now (stage gap, protection, shields, dashing, anti-farming)? */
export function canAbsorb(a: Participant, b: Participant, now: number, minGap: number): boolean {
  if (!a.alive || !b.alive || a === b) return false;
  if (a.progression.stage - b.progression.stage < minGap) return false;
  if (b.protectedFor > 0 || b.power.shield > 0 || b.dash > 0) return false;
  if ((b.cooldownFrom.get(a.id) ?? -1) > now) return false;
  return true;
}
