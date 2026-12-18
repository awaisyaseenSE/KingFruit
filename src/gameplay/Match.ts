import * as THREE from 'three';
import { CharacterController } from '../characters/CharacterController';
import type { CollisionWorld } from '../physics/Colliders';
import { Rng } from '../utils/random';
import { WORLD } from '../world/WorldLayout';
import { BotBrain, type BotWorld } from './BotBrain';
import type { Collectibles, Collector } from './Collectibles';
import type { CrownObjective } from './CrownObjective';
import { MAX_STAGE, STAGES, type CollectibleKind } from './Evolution';
import { ABSORB, BOT_ROSTER, CROWN, DASH, MATCH, POWERUPS, POWERUP_RULES, type Personality, type PowerUpKind } from './MatchConfig';
import { activePowerCount, canAbsorb, createParticipant, resetParticipant, type Participant } from './Participant';
import type { PowerUps, PowerUpTaker } from './PowerUps';

/**
 * The competitive match: participants (player + bots), AI, absorption, power-ups, the Golden
 * Crown, the clock, ranking and results.
 *
 *   idle ──start()──► countdown (3-2-1) ──► active ──► ended (exactly once)
 *
 * Frame order inside `update` (deterministic, ids ascending where it matters):
 *   timers → bot movement (and bot dashes) → separation → fruit → power-ups → absorption → evolution →
 *   crown (capture / steal / defence) → time-out.
 * A crown defence that completes on the same frame as the time-out wins by crown.
 *
 * Everything runs on game time, so pausing the game (no ticks) freezes the whole match.
 */

export type MatchState = 'idle' | 'countdown' | 'active' | 'ended';
export type EndReason = 'crown' | 'timeout';

export interface Standing {
  id: number;
  name: string;
  isPlayer: boolean;
  stage: number;
  xp: number;
  crownTime: number;
  collected: number;
  absorbed: number;
  rank: number;
}

export interface MatchResult {
  reason: EndReason;
  winner: number;
  duration: number;
  standings: Standing[];
}

export type MatchEvent =
  | { type: 'go' }
  | { type: 'collect'; who: number; kind: CollectibleKind; xp: number; pos: THREE.Vector3 }
  | { type: 'evolve'; who: number; stage: number }
  | { type: 'absorb'; attacker: number; victim: number; reward: number; lost: number; pos: THREE.Vector3 }
  | { type: 'respawn'; who: number }
  | { type: 'powerup'; who: number; kind: PowerUpKind; pos: THREE.Vector3; refreshed: boolean }
  | { type: 'powerupEnd'; who: number; kind: PowerUpKind }
  | { type: 'dash'; who: number; pos: THREE.Vector3; dirX: number; dirZ: number }
  | { type: 'crownSpawn'; by: number }
  | { type: 'crownCapture'; who: number }
  | { type: 'crownSteal'; from: number; to: number }
  | { type: 'crownReturn' }
  | { type: 'end'; result: MatchResult };

const PERSONALITY_CYCLE: Personality[] = ['collector', 'hunter', 'survivor', 'opportunist', 'crown'];

export class Match {
  state: MatchState = 'idle';
  readonly participants: Participant[] = [];
  readonly brains: Array<BotBrain | null> = [];
  /** Seconds since GO. */
  elapsed = 0;
  countdown = 0;
  seed = 1;
  result: MatchResult | null = null;
  /** Bots taking part in the current match (fixed for the whole match). */
  botCount = 0;
  private readonly events: MatchEvent[] = [];
  /** Events raised between frames (e.g. an end forced from outside), delivered next update. */
  private readonly pending: MatchEvent[] = [];
  private rng = new Rng(1);
  private readonly collectorsBuf: Collector[] = [];
  private readonly takersBuf: PowerUpTaker[] = [];

  constructor(
    player: Participant,
    maxBots: number,
    private readonly collisions: CollisionWorld,
    private readonly collectibles: Collectibles,
    private readonly powerups: PowerUps,
    readonly crown: CrownObjective,
  ) {
    this.participants.push(player);
    this.brains.push(null);
    for (let i = 0; i < maxBots; i++) {
      const r = BOT_ROSTER[i % BOT_ROSTER.length];
      const p = createParticipant(i + 1, r.name, false, r.color, 'opportunist', new CharacterController(collisions, STAGES[0].collisionRadius));
      p.alive = false;
      this.participants.push(p);
      this.brains.push(new BotBrain(p, 1000 + i, 0));
    }
  }

  get player(): Participant {
    return this.participants[0];
  }

  /** Participants taking part in the current match (player + active bots). */
  get active(): Participant[] {
    return this.participants.slice(0, 1 + this.botCount);
  }

  /** Seconds until the crown lands and can be claimed (0 once landed). */
  get crownLandsIn(): number {
    return this.crown.state === 'idle' ? Math.max(0, CROWN.arrivalTime - (this.elapsed - this.crown.appearedAt)) : 0;
  }

  get remaining(): number {
    return Math.max(0, MATCH.duration - this.elapsed);
  }

  /** Reset everything and begin the 3-2-1 countdown. */
  start(seed: number, bots: number): void {
    this.seed = seed;
    this.rng = new Rng(seed);
    this.botCount = Math.min(bots, this.participants.length - 1);
    this.state = 'countdown';
    this.countdown = MATCH.countdown;
    this.elapsed = 0;
    this.result = null;
    this.events.length = 0;
    this.pending.length = 0;
    this.crown.reset();
    const fruit = Math.round(MATCH.fruitBase + MATCH.fruitPerParticipant * (1 + this.botCount));
    this.collectibles.reset(fruit, seed);
    this.powerups.reset(seed, POWERUP_RULES.active, WORLD.start);

    // Personalities: every type appears, then a seeded shuffle of the rest.
    const roster = this.participants.slice(1);
    const order = roster.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i);
      [order[i], order[j]] = [order[j], order[i]];
    }
    roster.forEach((p, i) => {
      resetParticipant(p);
      p.personality = PERSONALITY_CYCLE[order[i] % PERSONALITY_CYCLE.length];
      p.alive = i < this.botCount;
    });
    resetParticipant(this.player);

    // Spawn bots spread over the arena, away from the player and from each other.
    const taken: THREE.Vector3[] = [WORLD.start.clone()];
    roster.slice(0, this.botCount).forEach((p, i) => {
      const at = this.pickSpawn((pt) => taken.every((t) => t.distanceTo(pt) > 9) && pt.distanceTo(WORLD.start) > 13);
      taken.push(at.clone());
      p.controller.spawn(at, this.rng.range(0, Math.PI * 2));
      this.applyStage(p);
      p.protectedFor = ABSORB.spawnProtection;
      p.pop = 1;
      // Fresh brain per match so the personality and seed take effect; staggered thinking.
      const brain = new BotBrain(p, seed * 31 + i * 977, 0);
      brain.reset((i / Math.max(1, this.botCount)) * 0.25);
      this.brains[p.id] = brain;
    });
    this.player.protectedFor = ABSORB.spawnProtection;
  }

  /** Back to the menu: no match. */
  stop(): void {
    this.state = 'idle';
    this.crown.reset();
    for (const p of this.participants.slice(1)) p.alive = false;
    this.botCount = 0;
  }

  private pickSpawn(ok: (p: THREE.Vector3) => boolean): THREE.Vector3 {
    const pts = this.collectibles.points;
    for (let i = 0; i < 200; i++) {
      const p = pts[this.rng.int(0, pts.length - 1)];
      if (ok(p)) return p;
    }
    return pts[this.rng.int(0, pts.length - 1)];
  }

  /** Safe respawn: the spawn point farthest from anything that could absorb this participant. */
  private safeSpawn(p: Participant): THREE.Vector3 {
    const pts = this.collectibles.points;
    let best = pts[0];
    let bestScore = -Infinity;
    for (let i = 0; i < 40; i++) {
      const c = pts[this.rng.int(0, pts.length - 1)];
      let nearest = 60;
      for (const o of this.active) {
        if (o === p || !o.alive || o.progression.stage - p.progression.stage < ABSORB.minStageGap) continue;
        nearest = Math.min(nearest, o.controller.position.distanceTo(c));
      }
      const crownDist = c.distanceTo(this.crown.home);
      const score = nearest + Math.min(crownDist, 15) * 0.2;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  /** Fruit XP multiplier for being behind the leader (same rule for everyone). */
  catchUp(p: Participant): number {
    let lead = 0;
    for (const o of this.active) lead = Math.max(lead, o.progression.stage);
    return Math.min(MATCH.catchUpMax, 1 + MATCH.catchUpPerStage * (lead - p.progression.stage));
  }

  /** Speed multiplier from power-ups and the (heavy) crown; same for player and bots. */
  speedFactor(p: Participant): number {
    const boost = p.power.speed > 0 ? POWERUP_RULES.speedMultiplier : 1;
    const crown = this.crown.state === 'held' && this.crown.holder === p.id ? CROWN.holderSpeed : 1;
    const dash = p.dash > 0 ? DASH.speedMultiplier : 1;
    return boost * crown * dash;
  }

  /** Is `p` allowed to dash right now (alive, match running, off cooldown, not carrying the crown)? */
  canDash(p: Participant): boolean {
    if (this.state !== 'active' || !p.alive || p.dashCooldown > 0 || p.dash > 0) return false;
    return !(this.crown.state === 'held' && this.crown.holder === p.id);
  }

  /**
   * Dash: a short burst at `DASH.speedMultiplier`, starting at full speed in the given world
   * direction (or the way the fruit faces when there is no input). Clears any absorb progress on
   * `p`; nobody can absorb a dashing fruit. Same rule for the player and every bot.
   */
  tryDash(p: Participant, dirX: number, dirZ: number): boolean {
    if (!this.canDash(p)) return false;
    let l = Math.hypot(dirX, dirZ);
    if (l < 0.2) {
      dirX = Math.sin(p.controller.heading);
      dirZ = Math.cos(p.controller.heading);
      l = 1;
    }
    dirX /= l;
    dirZ /= l;
    p.dash = DASH.duration;
    p.dashCooldown = DASH.cooldown;
    p.absorbProgress = 0;
    p.absorbBy = -1;
    p.stats.dashes++;
    const speed = p.controller.tuning.maxSpeed * this.speedFactor(p);
    p.controller.velocity.x = dirX * speed;
    p.controller.velocity.z = dirZ * speed;
    const ev: MatchEvent = { type: 'dash', who: p.id, pos: p.controller.position.clone(), dirX, dirZ };
    (this.inUpdate ? this.events : this.pending).push(ev);
    return true;
  }

  /** Movement stats, collision radius for a participant's current stage. */
  applyStage(p: Participant): void {
    const st = STAGES[p.progression.stage];
    p.controller.setTuning({
      maxSpeed: st.maxSpeed,
      acceleration: st.acceleration,
      deceleration: st.deceleration,
      jumpSpeed: st.jumpSpeed,
      turnRate: st.turnRate,
    });
    p.controller.radius = st.collisionRadius;
  }

  /* ================================================================== */

  /**
   * Advance the match. The player's controller has already moved this frame (by the game,
   * from input); bots move here. Returns this frame's events (array reused).
   */
  private inUpdate = false;

  update(dt: number, time: number): MatchEvent[] {
    this.inUpdate = true;
    try {
      return this.step(dt, time);
    } finally {
      this.inUpdate = false;
    }
  }

  private step(dt: number, time: number): MatchEvent[] {
    this.events.length = 0;
    if (this.pending.length) {
      this.events.push(...this.pending);
      this.pending.length = 0;
    }
    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.state = 'active';
        this.events.push({ type: 'go' });
      }
      this.writeBotIdle(dt);
      return this.events;
    }
    if (this.state !== 'active') return this.events;

    this.elapsed += dt;
    const now = this.elapsed;
    const ps = this.active;

    // 1. Timers: protection, power-ups, respawns.
    for (const p of ps) {
      p.protectedFor = Math.max(0, p.protectedFor - dt);
      p.dash = Math.max(0, p.dash - dt);
      p.dashCooldown = Math.max(0, p.dashCooldown - dt);
      for (const k of Object.keys(p.power) as PowerUpKind[]) {
        if (p.power[k] <= 0) continue;
        p.power[k] = Math.max(0, p.power[k] - dt);
        if (p.power[k] === 0) this.events.push({ type: 'powerupEnd', who: p.id, kind: k });
      }
      if (!p.alive) {
        p.pop = Math.max(0, p.pop - dt / 0.3);
        p.respawnIn -= dt;
        if (p.respawnIn <= 0) this.respawn(p);
      } else if (p.pop < 1) p.pop = Math.min(1, p.pop + dt / 0.45);
    }

    // 2. Bot movement (staggered decisions, per-frame steering).
    const view = this.botWorld();
    for (const p of ps) {
      if (p.isPlayer) continue;
      const brain = this.brains[p.id]!;
      p.controller.speedScale = this.speedFactor(p);
      const intent = p.alive ? brain.update(dt, view) : { x: 0, z: 0, jump: false, dash: false };
      if (intent.dash && this.tryDash(p, intent.x, intent.z)) p.controller.speedScale = this.speedFactor(p);
      p.controller.update(dt, intent);
    }

    // 3. Soft separation between fruit that can't absorb each other.
    this.separate(ps, now);

    // 4. Fruit.
    const collectors = this.collectorsBuf;
    collectors.length = 0;
    for (const p of ps) {
      if (!p.alive) continue;
      const st = STAGES[p.progression.stage];
      const pos = p.controller.position;
      collectors.push({
        id: p.id,
        x: pos.x,
        y: pos.y,
        z: pos.z,
        radius: st.collectRadius,
        height: 1.3 * st.scale,
        magnet: p.power.magnet > 0 ? POWERUP_RULES.magnetRadius : 0,
      });
    }
    for (const ev of this.collectibles.update(dt, time, collectors, this.player.controller.position, true)) {
      const p = this.participants[ev.collector];
      const base = p.progression.add(ev.kind);
      const mult = (p.power.double > 0 ? 2 : 1) * this.catchUp(p);
      const xp = Math.round(base * mult);
      if (xp > base) p.progression.gain(xp - base);
      p.stats.collected++;
      this.events.push({ type: 'collect', who: p.id, kind: ev.kind, xp: xp, pos: ev.position });
    }

    // 5. Power-ups.
    const takers = this.takersBuf;
    takers.length = 0;
    for (const p of ps) {
      if (!p.alive) continue;
      const st = STAGES[p.progression.stage];
      const pos = p.controller.position;
      takers.push({
        id: p.id,
        x: pos.x,
        y: pos.y,
        z: pos.z,
        radius: st.collectRadius,
        height: 1.3 * st.scale,
        canTake: (k) => p.power[k] > 0 || activePowerCount(p) < POWERUP_RULES.maxActive,
      });
    }
    for (const ev of this.powerups.update(dt, time, takers, this.player.controller.position, true)) {
      const p = this.participants[ev.collector];
      const refreshed = p.power[ev.kind] > 0;
      p.power[ev.kind] = POWERUPS[ev.kind].duration;
      p.stats.powerups++;
      if (ev.kind === 'shield') {
        p.absorbProgress = 0;
        p.absorbBy = -1;
      }
      this.events.push({ type: 'powerup', who: p.id, kind: ev.kind, pos: ev.position, refreshed });
    }

    // 6. Absorption.
    this.absorption(ps, dt, now);

    // 7. Bot evolution (the player's is driven by the game's evolution sequence).
    for (const p of ps) {
      if (p.isPlayer || !p.alive) continue;
      const next = p.progression.pendingStage;
      if (next >= 0) {
        p.progression.stage = next;
        this.applyStage(p);
        if (next === MAX_STAGE && p.stats.kingAt < 0) p.stats.kingAt = now;
        this.events.push({ type: 'evolve', who: p.id, stage: next });
      }
    }
    if (this.player.progression.stage === MAX_STAGE && this.player.stats.kingAt < 0) this.player.stats.kingAt = now;

    // 8. The Golden Crown.
    this.updateCrown(ps, dt, now);
    if (this.state !== 'active') return this.events;

    // 9. Time-out.
    if (this.elapsed >= MATCH.duration) {
      this.elapsed = MATCH.duration;
      const standings = this.standings();
      this.end('timeout', standings[0].id);
    }
    return this.events;
  }

  /** During the countdown bots stand still (but keep animating). */
  private writeBotIdle(dt: number): void {
    for (const p of this.active) if (!p.isPlayer) p.controller.update(dt, { x: 0, z: 0, jump: false });
  }

  private botWorld(): BotWorld {
    return {
      now: this.elapsed,
      participants: this.participants,
      collectibles: this.collectibles,
      powerups: this.powerups.list(),
      crown: { state: this.crown.state, holder: this.crown.holder, x: this.crown.home.x, z: this.crown.home.z },
      collisions: this.collisions,
    };
  }

  private separate(ps: Participant[], now: number): void {
    const n = { x: 0, z: 0 };
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (!b.alive) continue;
        if (canAbsorb(a, b, now, ABSORB.minStageGap) || canAbsorb(b, a, now, ABSORB.minStageGap)) continue;
        const pa = a.controller.position;
        const pb = b.controller.position;
        const dx = pb.x - pa.x;
        const dz = pb.z - pa.z;
        const d = Math.hypot(dx, dz);
        const min = a.controller.radius + b.controller.radius;
        if (d >= min || d < 1e-4) continue;
        const push = (min - d) / 2;
        pa.x -= (dx / d) * push;
        pa.z -= (dz / d) * push;
        pb.x += (dx / d) * push;
        pb.z += (dz / d) * push;
        this.collisions.resolve(pa, a.controller.radius, n);
        this.collisions.resolve(pb, b.controller.radius, n);
      }
    }
  }

  private absorption(ps: Participant[], dt: number, now: number): void {
    for (const v of ps) {
      if (!v.alive) continue;
      // Find eligible attackers in deep contact.
      let current: Participant | null = null;
      let nearest: Participant | null = null;
      let nearestD = Infinity;
      for (const a of ps) {
        if (!canAbsorb(a, v, now, ABSORB.minStageGap)) continue;
        const d = a.controller.position.distanceTo(v.controller.position);
        const reach = a.controller.radius + v.controller.radius * ABSORB.contactDepth;
        if (d > reach) continue;
        if (a.id === v.absorbBy) current = a;
        if (d < nearestD) {
          nearest = a;
          nearestD = d;
        }
      }
      const rate = dt / ABSORB.contactTime;
      if (current) v.absorbProgress += rate;
      else if (nearest) {
        v.absorbProgress = v.absorbBy >= 0 ? v.absorbProgress * 0.5 : 0;
        v.absorbBy = nearest.id;
        v.absorbProgress += rate;
      } else if (v.absorbProgress > 0) {
        v.absorbProgress = Math.max(0, v.absorbProgress - rate * ABSORB.decay);
        if (v.absorbProgress === 0) v.absorbBy = -1;
      }
      if (v.absorbProgress >= 1 && v.absorbBy >= 0) this.absorb(this.participants[v.absorbBy], v, now);
    }
  }

  private absorb(a: Participant, v: Participant, now: number): void {
    const reward = ABSORB.rewardBase + ABSORB.rewardPerStage * v.progression.stage;
    a.progression.gain(reward);
    a.stats.absorbed++;
    const lost = v.progression.lose(ABSORB.penaltyFraction);
    v.stats.xpLost += lost;
    v.stats.timesAbsorbed++;
    v.alive = false;
    v.respawnIn = ABSORB.respawnDelay;
    v.absorbProgress = 0;
    v.absorbBy = -1;
    v.stealProgress = 0;
    v.dash = 0;
    v.power.speed = v.power.shield = v.power.magnet = v.power.double = 0;
    v.cooldownFrom.set(a.id, now + ABSORB.repeatCooldown);
    v.controller.velocity.set(0, 0, 0);
    this.events.push({ type: 'absorb', attacker: a.id, victim: v.id, reward, lost, pos: v.controller.position.clone() });
  }

  private respawn(p: Participant): void {
    const at = this.safeSpawn(p);
    p.controller.spawn(at, this.rng.range(0, Math.PI * 2));
    p.alive = true;
    p.pop = 0;
    p.protectedFor = ABSORB.spawnProtection;
    this.events.push({ type: 'respawn', who: p.id });
  }

  private updateCrown(ps: Participant[], dt: number, now: number): void {
    const c = this.crown;
    if (c.state === 'inactive') {
      const king = ps.find((p) => p.alive && p.progression.stage === MAX_STAGE);
      if (king) {
        c.activate(now);
        this.events.push({ type: 'crownSpawn', by: king.id });
      }
      return;
    }
    if (c.state === 'idle') {
      if (now - c.appearedAt < CROWN.arrivalTime) return; // still descending its beam
      let best: Participant | null = null;
      let bestD = Infinity;
      for (const p of ps) {
        if (!p.alive || p.progression.stage !== MAX_STAGE) continue;
        const pos = p.controller.position;
        const d = Math.hypot(pos.x - c.home.x, pos.z - c.home.z);
        if (d < CROWN.captureRadius && d < bestD) {
          best = p;
          bestD = d;
        }
      }
      if (best) {
        c.capture(best.id, CROWN.transferImmunity);
        for (const p of ps) p.stealProgress = 0;
        this.events.push({ type: 'crownCapture', who: best.id });
      }
      return;
    }
    // Held.
    const h = this.participants[c.holder];
    if (!h || !h.alive || h.progression.stage !== MAX_STAGE || !ps.includes(h)) {
      c.returnHome();
      this.events.push({ type: 'crownReturn' });
      return;
    }
    c.defense += dt;
    h.stats.crownTime += dt;
    if (c.defense >= CROWN.defenseTime) {
      this.end('crown', h.id);
      return;
    }
    // Stealing: sustained contact by another King; a shield on the holder interrupts it.
    const rate = dt / CROWN.stealTime;
    let thief: Participant | null = null;
    for (const p of ps) {
      if (p === h) continue;
      if (!p.alive || p.progression.stage !== MAX_STAGE || c.immunity > 0 || h.power.shield > 0) {
        p.stealProgress = 0;
        continue;
      }
      const d = p.controller.position.distanceTo(h.controller.position);
      if (d < p.controller.radius + h.controller.radius + CROWN.stealReach) p.stealProgress += rate;
      else p.stealProgress = Math.max(0, p.stealProgress - rate * CROWN.stealDecay);
      if (p.stealProgress >= 1 && (!thief || p.stealProgress > thief.stealProgress)) thief = p;
    }
    if (thief) {
      const from = h.id;
      c.capture(thief.id, CROWN.transferImmunity);
      for (const p of ps) p.stealProgress = 0;
      this.events.push({ type: 'crownSteal', from, to: thief.id });
    }
  }

  /** Ranking: XP, then crown time, then fruit collected, then join order (deterministic). */
  standings(): Standing[] {
    const list = this.active.map((p) => ({
      id: p.id,
      name: p.name,
      isPlayer: p.isPlayer,
      stage: p.progression.stage,
      xp: p.progression.xp,
      crownTime: p.stats.crownTime,
      collected: p.stats.collected,
      absorbed: p.stats.absorbed,
      rank: 0,
    }));
    list.sort((a, b) => b.xp - a.xp || b.crownTime - a.crownTime || b.collected - a.collected || a.id - b.id);
    list.forEach((s, i) => (s.rank = i + 1));
    return list;
  }

  private end(reason: EndReason, winner: number): void {
    if (this.state === 'ended') return;
    this.state = 'ended';
    const standings = this.standings();
    // A crown victory puts the defender first regardless of XP.
    if (reason === 'crown') {
      const i = standings.findIndex((s) => s.id === winner);
      const [w] = standings.splice(i, 1);
      standings.unshift(w);
      standings.forEach((s, k) => (s.rank = k + 1));
    }
    this.result = { reason, winner, duration: this.elapsed, standings };
    (this.inUpdate ? this.events : this.pending).push({ type: 'end', result: this.result });
  }

  /** Debug/test: force an end now (e.g. to test results screens). */
  debugEnd(reason: EndReason, winner: number): void {
    this.end(reason, winner);
  }
}
