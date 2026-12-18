import type { CollisionWorld } from '../physics/Colliders';
import { BRIDGE, WORLD, isOnBridge, pondSDF } from '../world/WorldLayout';
import { Rng } from '../utils/random';
import type { Collectibles, FruitInfo } from './Collectibles';
import { COLLECTIBLES, MAX_STAGE } from './Evolution';
import { ABSORB, DASH, PERSONALITIES, POWERUP_RULES, type PowerUpKind, type PersonalityTuning } from './MatchConfig';
import { activePowerCount, canAbsorb, type Participant } from './Participant';

/**
 * Offline AI for one bot. Decisions are made a few times per second (staggered across bots,
 * plus a per-personality reaction delay); steering runs every frame.
 *
 * Fairness: bots use the same controller, speed, pickup radius, XP and absorption rules as the
 * player. They only "see" fruit, power-ups and rivals within a perception radius (the crown is
 * announced to everyone), never teleport and get no hidden XP.
 *
 * Navigation: the arena is open ground with round obstacles and one pond. Each frame the bot
 * steers toward its goal, sampling candidate directions and probing them against the collision
 * world (trees, rocks, bushes, props, water, boundary). Trips across the pond are routed via
 * the bridge or around the pond's ends. Stuck detection bans the current target and escapes.
 */

/** A bot's movement for one frame (world XZ direction, 0..1), plus hop and dash requests. */
export interface BotIntent {
  x: number;
  z: number;
  jump: boolean;
  dash: boolean;
}

export type Goal = 'fruit' | 'powerup' | 'hunt' | 'flee' | 'crown' | 'chase' | 'evade' | 'wander' | 'escape';

export interface PowerUpInfo {
  slot: number;
  kind: PowerUpKind;
  x: number;
  z: number;
}

export interface CrownView {
  state: 'inactive' | 'idle' | 'held';
  holder: number;
  x: number;
  z: number;
}

export interface BotWorld {
  now: number;
  participants: readonly Participant[];
  collectibles: Collectibles;
  powerups: readonly PowerUpInfo[];
  crown: CrownView;
  collisions: CollisionWorld;
}

const PERCEPTION = 34;
const fruitBuf: FruitInfo[] = [];

/**
 * Waypoints for routing around or over the pond: both bridge ends plus a ring of points just
 * outside the shoreline (12 directions from the pond centre).
 */
const POND_WAYPOINTS: Array<{ x: number; z: number }> = (() => {
  const pts: Array<{ x: number; z: number }> = [
    { x: BRIDGE.x1 + 1.6, z: BRIDGE.z },
    { x: BRIDGE.x0 - 1.6, z: BRIDGE.z },
  ];
  const cx = -25.5;
  const cz = -14;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    let r = 3;
    while (r < 30 && pondSDF(cx + Math.cos(a) * r, cz + Math.sin(a) * r) < 3) r += 0.25;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    if (Math.hypot(x, z) < WORLD.playRadius - 2.5 && !isOnBridge(x, z)) pts.push({ x, z });
  }
  return pts;
})();

function segmentCrossesPond(ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    if (pondSDF(x, z) < 0.6 && !isOnBridge(x, z)) return true;
  }
  return false;
}

export class BotBrain {
  goal: Goal = 'wander';
  readonly tuning: PersonalityTuning;
  private gx = 0;
  private gz = 0;
  private targetSlot = -1;
  private targetId = -1;
  private thinkIn: number;
  private readonly rng: Rng;
  private readonly banned = new Map<number, number>();
  private stuckCheckIn = 1;
  private lastX = 0;
  private lastZ = 0;
  private escapeFor = 0;
  private escapeX = 0;
  private escapeZ = 0;
  private dirX = 0;
  private dirZ = 0;
  jumpQueued = false;
  /** Gap (m, beyond both radii) to the closest fruit that could absorb me, from the last think. */
  private threatGap = Infinity;
  /** Readable status for debugging and tests. */
  lastDecision = '';

  constructor(
    private readonly self: Participant,
    seed: number,
    stagger: number,
  ) {
    this.tuning = PERSONALITIES[self.personality ?? 'opportunist'];
    this.rng = new Rng(seed);
    this.thinkIn = stagger;
  }

  reset(stagger: number): void {
    this.goal = 'wander';
    this.thinkIn = stagger;
    this.banned.clear();
    this.escapeFor = 0;
    this.targetSlot = -1;
    this.targetId = -1;
    this.dirX = this.dirZ = 0;
    this.threatGap = Infinity;
    this.stuckCheckIn = 1;
    const p = this.self.controller.position;
    this.lastX = p.x;
    this.lastZ = p.z;
    this.gx = p.x;
    this.gz = p.z;
  }

  /** Per-frame: think when due, then return a world-space movement intent. */
  update(dt: number, w: BotWorld): BotIntent {
    const me = this.self;
    const pos = me.controller.position;
    if (!me.alive) return { x: 0, z: 0, jump: false, dash: false };

    this.thinkIn -= dt;
    if (this.thinkIn <= 0) {
      this.think(w);
      this.thinkIn = 0.22 + this.tuning.reaction + this.rng.range(0, 0.08);
    } else {
      this.refreshMovingGoal(w);
    }

    // Stuck detection: little progress while trying to move → ban the target and escape.
    this.stuckCheckIn -= dt;
    if (this.stuckCheckIn <= 0) {
      const moved = Math.hypot(pos.x - this.lastX, pos.z - this.lastZ);
      const wantsToMove = Math.hypot(this.gx - pos.x, this.gz - pos.z) > 1.2;
      if (wantsToMove && moved < 0.7 && this.escapeFor <= 0) {
        if (this.targetSlot >= 0) this.banned.set(this.targetSlot, w.now + 6);
        const a = this.rng.range(0, Math.PI * 2);
        this.escapeX = Math.cos(a);
        this.escapeZ = Math.sin(a);
        this.escapeFor = 0.9;
        this.jumpQueued = true;
        this.goal = 'escape';
      }
      this.lastX = pos.x;
      this.lastZ = pos.z;
      this.stuckCheckIn = 1;
    }

    let dx: number;
    let dz: number;
    if (this.escapeFor > 0) {
      this.escapeFor -= dt;
      dx = this.escapeX;
      dz = this.escapeZ;
      if (this.escapeFor <= 0) this.thinkIn = 0;
    } else {
      dx = this.gx - pos.x;
      dz = this.gz - pos.z;
    }
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25) return { x: 0, z: 0, jump: this.takeJump(), dash: false };
    dx /= dist;
    dz /= dist;
    const [sx, sz] = this.avoid(dx, dz, w.collisions);
    // Smooth direction changes so bots don't jitter between candidate directions.
    const k = Math.min(1, dt * 10);
    this.dirX += (sx - this.dirX) * k;
    this.dirZ += (sz - this.dirZ) * k;
    const l = Math.hypot(this.dirX, this.dirZ) || 1;
    const speed = dist < 1 && this.goal !== 'flee' && this.goal !== 'chase' && this.goal !== 'hunt' ? Math.max(0.35, dist) : 1;
    return { x: (this.dirX / l) * speed, z: (this.dirZ / l) * speed, jump: this.takeJump(), dash: this.wantsDash() };
  }

  /**
   * Dash only to escape: when something is already absorbing me, or a bigger fruit is right
   * behind me while I flee. (Match decides whether a dash is allowed: cooldown, crown.)
   */
  private wantsDash(): boolean {
    const me = this.self;
    if (me.dashCooldown > 0 || me.dash > 0) return false;
    if (me.absorbBy >= 0 && me.absorbProgress > DASH.botPanicProgress) return true;
    return this.goal === 'flee' && this.threatGap < DASH.botPanicGap;
  }

  private takeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  /** Choose the free direction closest to the desired one (probing the collision world). */
  private avoid(dx: number, dz: number, collisions: CollisionWorld): [number, number] {
    const p = this.self.controller.position;
    const r = this.self.controller.radius;
    let bestX = dx;
    let bestZ = dz;
    let best = -Infinity;
    const base = Math.atan2(dz, dx);
    for (let i = 0; i < 11; i++) {
      const off = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 0.33;
      const a = base + off;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      let score = Math.cos(off);
      for (const d of [0.9, 1.9, 3.0]) {
        if (!collisions.isFree(p.x + cx * d, p.z + cz * d, r * 0.9)) {
          score -= d < 1 ? 3 : d < 2 ? 1.6 : 0.7;
          break;
        }
      }
      if (score > best) {
        best = score;
        bestX = cx;
        bestZ = cz;
      }
    }
    return [bestX, bestZ];
  }

  /** Route the goal via the bridge or around the pond if a straight line would cross it. */
  private setGoal(goal: Goal, x: number, z: number): void {
    this.goal = goal;
    const p = this.self.controller.position;
    if (segmentCrossesPond(p.x, p.z, x, z)) {
      let best = Infinity;
      let bx = x;
      let bz = z;
      for (const wpt of POND_WAYPOINTS) {
        // Never re-pick the waypoint we're standing on (that caused stalls), and only use
        // waypoints we can reach without wading.
        if (Math.hypot(wpt.x - p.x, wpt.z - p.z) < 2.2) continue;
        if (segmentCrossesPond(p.x, p.z, wpt.x, wpt.z)) continue;
        const cost = Math.hypot(wpt.x - p.x, wpt.z - p.z) + Math.hypot(x - wpt.x, z - wpt.z);
        if (cost < best) {
          best = cost;
          bx = wpt.x;
          bz = wpt.z;
        }
      }
      // On the bridge deck (or at its entrance) head straight for the far end.
      if (isOnBridge(p.x, p.z) || Math.hypot(p.x - bx, p.z - bz) < 1.2) {
        const east = Math.abs(p.x - POND_WAYPOINTS[0].x) < Math.abs(p.x - POND_WAYPOINTS[1].x);
        const far = POND_WAYPOINTS[east ? 1 : 0];
        if (!segmentCrossesPond(p.x, p.z, far.x, far.z)) {
          bx = far.x;
          bz = far.z;
        }
      }
      x = bx;
      z = bz;
    }
    // Stay inside the arena.
    const rr = Math.hypot(x, z);
    const max = WORLD.playRadius - 2;
    if (rr > max) {
      x *= max / rr;
      z *= max / rr;
    }
    this.gx = x;
    this.gz = z;
  }

  /** Between decisions, keep moving goals (prey, holder) up to date. */
  private refreshMovingGoal(w: BotWorld): void {
    if (this.goal !== 'hunt' && this.goal !== 'chase') return;
    const t = w.participants[this.targetId];
    if (!t || !t.alive) return;
    const tp = t.controller.position;
    const tv = t.controller.velocity;
    this.setGoal(this.goal, tp.x + tv.x * 0.35, tp.z + tv.z * 0.35);
  }

  private think(w: BotWorld): void {
    const me = this.self;
    const T = this.tuning;
    const pos = me.controller.position;
    const stage = me.progression.stage;
    const shielded = me.power.shield > 0 || me.protectedFor > 0;

    // 1. Danger: bigger fruit that could absorb me.
    let fx = 0;
    let fz = 0;
    let threat = false;
    this.threatGap = Infinity;
    if (!shielded) {
      for (const o of w.participants) {
        if (!canAbsorb(o, me, w.now, ABSORB.minStageGap)) continue;
        const op = o.controller.position;
        const d = Math.hypot(op.x - pos.x, op.z - pos.z);
        if (d > T.fleeRadius) continue;
        threat = true;
        this.threatGap = Math.min(this.threatGap, d - o.controller.radius - me.controller.radius);
        const k = 1 / Math.max(0.5, d * d);
        fx += (pos.x - op.x) * k;
        fz += (pos.z - op.z) * k;
      }
    }
    if (threat) {
      // A shield nearby is the best escape.
      const shield = this.nearestPowerup(w, 8, (k) => k === 'shield');
      if (shield) {
        this.targetSlot = -1;
        this.setGoal('powerup', shield.x, shield.z);
        this.lastDecision = 'flee→shield';
        return;
      }
      const l = Math.hypot(fx, fz) || 1;
      // Bias toward the arena centre when near the edge so bots don't get cornered.
      let tx = pos.x + (fx / l) * 9;
      let tz = pos.z + (fz / l) * 9;
      if (Math.hypot(tx, tz) > WORLD.playRadius - 6) {
        tx = tx * 0.6;
        tz = tz * 0.6;
      }
      this.targetSlot = -1;
      this.setGoal('flee', tx, tz);
      this.lastDecision = 'flee';
      return;
    }

    // 2. The Golden Crown (Kings only).
    if (stage === MAX_STAGE && w.crown.state !== 'inactive') {
      if (w.crown.state === 'held' && w.crown.holder === me.id) {
        // Defend: keep away from rival Kings, grab speed or shield if handy.
        const boost = this.nearestPowerup(w, 9, (k) => k === 'speed' || k === 'shield');
        if (boost) {
          this.setGoal('powerup', boost.x, boost.z);
          this.lastDecision = 'crown: boost';
          return;
        }
        let ex = 0;
        let ez = 0;
        for (const o of w.participants) {
          if (o === me || !o.alive || o.progression.stage < MAX_STAGE) continue;
          const op = o.controller.position;
          const d = Math.hypot(op.x - pos.x, op.z - pos.z);
          if (d > 16) continue;
          ex += (pos.x - op.x) / Math.max(1, d * d);
          ez += (pos.z - op.z) / Math.max(1, d * d);
        }
        const l = Math.hypot(ex, ez);
        if (l > 0) {
          let tx = pos.x + (ex / l) * 10;
          let tz = pos.z + (ez / l) * 10;
          if (Math.hypot(tx, tz) > WORLD.playRadius - 6) {
            tx *= 0.55;
            tz *= 0.55;
          }
          this.setGoal('evade', tx, tz);
        } else this.wander(w);
        this.lastDecision = 'crown: defend';
        return;
      }
      if (w.crown.state === 'idle' && T.crownDrive >= 0.7) {
        const d = Math.hypot(pos.x, pos.z) || 1;
        this.setGoal('crown', (pos.x / d) * 1.7, (pos.z / d) * 1.7);
        this.lastDecision = 'crown: claim';
        return;
      }
      if (w.crown.state === 'held') {
        const h = w.participants[w.crown.holder];
        const hp = h.controller.position;
        const d = Math.hypot(hp.x - pos.x, hp.z - pos.z);
        if (T.crownDrive >= 1 || d < 22) {
          this.targetId = h.id;
          this.setGoal('chase', hp.x + h.controller.velocity.x * 0.35, hp.z + h.controller.velocity.z * 0.35);
          this.lastDecision = 'crown: chase holder';
          return;
        }
      }
    }

    // 3. Hunt smaller fruit.
    if (T.huntRadius > 0) {
      let prey: Participant | null = null;
      let preyD = Infinity;
      for (const o of w.participants) {
        if (!canAbsorb(me, o, w.now, ABSORB.minStageGap)) continue;
        const op = o.controller.position;
        const d = Math.hypot(op.x - pos.x, op.z - pos.z);
        if (d < T.huntRadius && d < preyD) {
          prey = o;
          preyD = d;
        }
      }
      if (prey) {
        this.targetId = prey.id;
        const pp = prey.controller.position;
        this.setGoal('hunt', pp.x + prey.controller.velocity.x * 0.35, pp.z + prey.controller.velocity.z * 0.35);
        this.lastDecision = 'hunt';
        return;
      }
    }

    // 4. Useful power-ups within reach.
    if (activePowerCount(me) < POWERUP_RULES.maxActive) {
      const pu = this.nearestPowerup(w, T.powerupRange, (k) => me.power[k] <= 0 && !(k === 'double' && stage === MAX_STAGE && w.crown.state === 'held'));
      if (pu) {
        this.setGoal('powerup', pu.x, pu.z);
        this.lastDecision = `powerup ${pu.kind}`;
        return;
      }
    }

    // 5. Fruit: best value per distance, skipping banned or dangerous fruit.
    const fruit = this.bestFruit(w, 20) ?? this.bestFruit(w, PERCEPTION);
    if (fruit) {
      this.targetSlot = fruit.slot;
      this.setGoal('fruit', fruit.x, fruit.z);
      this.lastDecision = 'fruit';
      return;
    }
    this.wander(w);
  }

  private bestFruit(w: BotWorld, radius: number): FruitInfo | null {
    const me = this.self;
    const pos = me.controller.position;
    const list = w.collectibles.query(pos.x, pos.z, radius, fruitBuf);
    let best: FruitInfo | null = null;
    let bestScore = 0;
    for (const f of list) {
      if ((this.banned.get(f.slot) ?? 0) > w.now) continue;
      // Avoid fruit sitting next to something that could absorb me.
      let risky = false;
      for (const o of w.participants) {
        if (!canAbsorb(o, me, w.now, ABSORB.minStageGap)) continue;
        if (Math.hypot(o.controller.position.x - f.x, o.controller.position.z - f.z) < 4) risky = true;
      }
      if (risky) continue;
      const d = Math.hypot(f.x - pos.x, f.z - pos.z);
      const score = (COLLECTIBLES[f.kind].xp * this.tuning.greed) / (d + 3) + (f.slot === this.targetSlot ? 0.6 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  }

  private nearestPowerup(w: BotWorld, range: number, want: (k: PowerUpKind) => boolean): PowerUpInfo | null {
    const pos = this.self.controller.position;
    let best: PowerUpInfo | null = null;
    let bestD = range;
    for (const p of w.powerups) {
      if (!want(p.kind)) continue;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  private wander(w: BotWorld): void {
    const pos = this.self.controller.position;
    if (this.goal === 'wander' && Math.hypot(this.gx - pos.x, this.gz - pos.z) > 2) return;
    for (let i = 0; i < 8; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(8, 30);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (w.collisions.isFree(x, z, 1)) {
        this.setGoal('wander', x, z);
        this.lastDecision = 'wander';
        return;
      }
    }
  }
}
