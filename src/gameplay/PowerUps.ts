import * as THREE from 'three';
import { applyRimLight } from '../materials/ShaderPatches';
import { cached, canvas, toTexture } from '../materials/Textures';
import { Rng } from '../utils/random';
import type { PowerUpInfo } from './BotBrain';
import { POWERUPS, POWERUP_KINDS, POWERUP_RULES, type PowerUpKind } from './MatchConfig';

/**
 * Power-up pickups: Speed Boost (cyan winged lightning orb), Golden Shield (gold badge),
 * Fruit Magnet (red horseshoe) and Double XP (violet double star). Each is a small
 * hand-modelled object built once and shared; a handful sit on validated spawn points and
 * respawn elsewhere after being taken. Effects are applied by the match (same rules for all).
 */

export interface PowerUpEvent {
  kind: PowerUpKind;
  collector: number;
  position: THREE.Vector3;
}

export interface PowerUpTaker {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  /** Whether this participant may take `kind` now (slot limit). */
  canTake: (kind: PowerUpKind) => boolean;
}

interface Slot {
  kind: PowerUpKind;
  point: number;
  state: 'active' | 'waiting' | 'off';
  t: number;
  wait: number;
  pos: THREE.Vector3;
  models: Record<PowerUpKind, THREE.Group>;
  ring: THREE.Mesh;
  phase: number;
}

/* ------------------------------------------------------------------ */
/* Models                                                              */
/* ------------------------------------------------------------------ */

function glossy(color: string, extra: THREE.MeshPhysicalMaterialParameters = {}, rim = '#ffffff'): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.3, ...extra });
  applyRimLight(m, { color: rim, power: 2.2, strength: 0.35 });
  return m;
}

const extrudeOpts = (depth: number, bevel: number): THREE.ExtrudeGeometryOptions => ({
  depth,
  bevelEnabled: true,
  bevelThickness: bevel,
  bevelSize: bevel,
  bevelSegments: 4,
  curveSegments: 10,
});

function starShape(r0: number, r1: number, points = 5): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? r0 : r1;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}

function centred(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  return g;
}

interface SharedModels {
  build: (kind: PowerUpKind) => THREE.Group;
}

function makeModels(): SharedModels {
  const gold = glossy('#ffc83d', { metalness: 0.85, roughness: 0.25 }, '#fff4c0');
  const goldLight = glossy('#ffe27a', { metalness: 0.7, roughness: 0.2 }, '#fff8d8');

  // Speed: glossy cyan orb, gold-rimmed lightning bolt, two white feathered wings.
  const orbGeo = new THREE.SphereGeometry(0.2, 28, 20);
  const orbMat = glossy('#38d4f0', { roughness: 0.08, emissive: '#0a5f74', emissiveIntensity: 0.35 }, '#c8fbff');
  const bolt = new THREE.Shape();
  [
    [0.03, 0.13],
    [-0.07, -0.01],
    [-0.005, -0.01],
    [-0.04, -0.13],
    [0.08, 0.025],
    [0.01, 0.025],
    [0.05, 0.13],
  ].forEach(([x, y], i) => (i === 0 ? bolt.moveTo(x, y) : bolt.lineTo(x, y)));
  const boltGeo = centred(new THREE.ExtrudeGeometry(bolt, extrudeOpts(0.03, 0.012)));
  const boltMat = glossy('#ffe14a', { emissive: '#a86a00', emissiveIntensity: 0.3 });
  const wing = new THREE.Shape();
  wing.moveTo(0, 0);
  wing.bezierCurveTo(0.08, 0.12, 0.2, 0.16, 0.28, 0.13);
  wing.bezierCurveTo(0.24, 0.09, 0.26, 0.07, 0.22, 0.05);
  wing.bezierCurveTo(0.2, 0.02, 0.21, 0.0, 0.16, -0.01);
  wing.bezierCurveTo(0.1, -0.03, 0.05, -0.04, 0, 0);
  const wingGeo = new THREE.ExtrudeGeometry(wing, extrudeOpts(0.015, 0.012));
  const wingMat = glossy('#f4fbff', { roughness: 0.35 }, '#bfe9ff');

  // Shield: bevelled gold badge with a lighter inner panel.
  const shieldShape = (w: number, h: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, h * 0.5);
    s.bezierCurveTo(w * 0.25, h * 0.42, w * 0.38, h * 0.45, w * 0.5, h * 0.4);
    s.bezierCurveTo(w * 0.52, h * 0.0, w * 0.35, -h * 0.32, 0, -h * 0.5);
    s.bezierCurveTo(-w * 0.35, -h * 0.32, -w * 0.52, h * 0.0, -w * 0.5, h * 0.4);
    s.bezierCurveTo(-w * 0.38, h * 0.45, -w * 0.25, h * 0.42, 0, h * 0.5);
    return s;
  };
  const shieldGeo = centred(new THREE.ExtrudeGeometry(shieldShape(0.36, 0.42), extrudeOpts(0.05, 0.025)));
  const panelGeo = centred(new THREE.ExtrudeGeometry(shieldShape(0.24, 0.29), extrudeOpts(0.03, 0.012)));

  // Magnet: red horseshoe tube with silver tips.
  const magnetPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.11, 0.1, 0),
    new THREE.Vector3(-0.11, 0.0, 0),
    new THREE.Vector3(-0.08, -0.09, 0),
    new THREE.Vector3(0, -0.125, 0),
    new THREE.Vector3(0.08, -0.09, 0),
    new THREE.Vector3(0.11, 0.0, 0),
    new THREE.Vector3(0.11, 0.1, 0),
  ]);
  const magnetGeo = new THREE.TubeGeometry(magnetPath, 40, 0.055, 16, false);
  const magnetMat = glossy('#e83b50', {}, '#ffb0ba');
  const tipGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.07, 18);
  const silver = glossy('#e8edf2', { metalness: 0.9, roughness: 0.18 }, '#ffffff');

  // Double XP: violet star with a smaller star, both gold-rimmed.
  const bigStar = centred(new THREE.ExtrudeGeometry(starShape(0.16, 0.075), extrudeOpts(0.04, 0.02)));
  const bigRim = centred(new THREE.ExtrudeGeometry(starShape(0.19, 0.09), extrudeOpts(0.025, 0.012)));
  const violet = glossy('#a259f0', { emissive: '#3d1166', emissiveIntensity: 0.35 }, '#ead2ff');

  const build = (kind: PowerUpKind): THREE.Group => {
    const g = new THREE.Group();
    g.name = `PowerUp-${kind}`;
    if (kind === 'speed') {
      g.add(new THREE.Mesh(orbGeo, orbMat));
      const b = new THREE.Mesh(boltGeo, boltMat);
      b.position.z = 0.19;
      g.add(b);
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(wingGeo, wingMat);
        w.position.set(side * 0.16, 0.02, -0.02);
        w.scale.set(side, 1, 1);
        g.add(w);
      }
    } else if (kind === 'shield') {
      g.add(new THREE.Mesh(shieldGeo, gold));
      const p = new THREE.Mesh(panelGeo, goldLight);
      p.position.z = 0.04;
      g.add(p);
    } else if (kind === 'magnet') {
      g.add(new THREE.Mesh(magnetGeo, magnetMat));
      for (const side of [-1, 1]) {
        const t = new THREE.Mesh(tipGeo, silver);
        t.position.set(side * 0.11, 0.135, 0);
        g.add(t);
      }
    } else {
      const rim = new THREE.Mesh(bigRim, gold);
      rim.position.z = -0.02;
      const star = new THREE.Mesh(bigStar, violet);
      star.position.z = 0.015;
      const small = new THREE.Group();
      const rim2 = new THREE.Mesh(bigRim, gold);
      const star2 = new THREE.Mesh(bigStar, violet);
      star2.position.z = 0.03;
      small.add(rim2, star2);
      small.scale.setScalar(0.6);
      small.position.set(0.15, -0.08, 0.05);
      g.add(rim, star, small);
    }
    g.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : null));
    return g;
  };
  return { build };
}

function ringTexture(): THREE.Texture {
  return cached('powerup-ring', () => {
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.1)');
    g.addColorStop(0.68, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.78, 'rgba(255,255,255,0.3)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return toTexture(c, false);
  });
}

/* ------------------------------------------------------------------ */

export class PowerUps {
  readonly object = new THREE.Group();
  private readonly slots: Slot[] = [];
  private readonly occupied = new Set<number>();
  private rng = new Rng(7);
  private readonly events: PowerUpEvent[] = [];
  private readonly info: PowerUpInfo[] = [];
  private count = POWERUP_RULES.active;
  /** Debug/screenshot: fixed yaw for every pickup instead of spinning (null = spin). */
  debugFacing: number | null = null;

  constructor(private readonly points: readonly THREE.Vector3[], maxSlots = POWERUP_RULES.active) {
    this.object.name = 'PowerUps';
    const models = makeModels();
    const ringGeo = new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2);
    for (let i = 0; i < maxSlots; i++) {
      const m = {} as Record<PowerUpKind, THREE.Group>;
      for (const k of POWERUP_KINDS) {
        m[k] = models.build(k);
        m[k].visible = false;
        this.object.add(m[k]);
      }
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }),
      );
      ring.visible = false;
      ring.renderOrder = 1;
      this.object.add(ring);
      this.slots.push({ kind: 'speed', point: -1, state: 'off', t: 0, wait: 0, pos: new THREE.Vector3(), models: m, ring, phase: i * 2.1 });
    }
  }

  /** Fresh deterministic placement for a new session. */
  reset(seed: number, count = POWERUP_RULES.active, avoid?: THREE.Vector3): void {
    this.rng = new Rng(seed ^ 0x5bd1e995);
    this.count = Math.min(count, this.slots.length);
    this.occupied.clear();
    this.slots.forEach((s, i) => {
      s.state = i < this.count ? 'active' : 'off';
      s.point = -1;
    });
    for (let i = 0; i < this.count; i++) this.spawn(this.slots[i], avoid ?? new THREE.Vector3(9999, 0, 9999));
    this.syncVisibility();
  }

  private pickKind(): PowerUpKind {
    let total = 0;
    for (const k of POWERUP_KINDS) total += POWERUPS[k].weight;
    let r = this.rng.range(0, total);
    for (const k of POWERUP_KINDS) {
      r -= POWERUPS[k].weight;
      if (r <= 0) return k;
    }
    return 'speed';
  }

  private spawn(s: Slot, avoid: THREE.Vector3): void {
    // Spread out: away from the avoid point and from other power-ups.
    let pick = -1;
    for (let tries = 0; tries < 80 && pick < 0; tries++) {
      const i = this.rng.int(0, this.points.length - 1);
      if (this.occupied.has(i)) continue;
      const p = this.points[i];
      if (Math.hypot(p.x - avoid.x, p.z - avoid.z) < 9) continue;
      if (Math.hypot(p.x, p.z) < 6) continue; // keep the crown dais clear
      let near = false;
      for (const o of this.slots) if (o !== s && o.state === 'active' && o.point >= 0 && o.pos.distanceTo(p) < 14) near = true;
      if (!near) pick = i;
    }
    if (pick < 0) pick = this.rng.int(0, this.points.length - 1);
    this.occupied.add(pick);
    s.point = pick;
    s.pos.copy(this.points[pick]);
    s.kind = this.pickKind();
    s.state = 'active';
    s.t = 0;
  }

  update(dt: number, time: number, takers: readonly PowerUpTaker[], avoid: THREE.Vector3, canCollect: boolean): PowerUpEvent[] {
    this.events.length = 0;
    for (const s of this.slots) {
      if (s.state === 'off') continue;
      s.t += dt;
      if (s.state === 'active' && canCollect && s.t > 0.4) {
        for (const c of takers) {
          if (Math.hypot(s.pos.x - c.x, s.pos.z - c.z) > c.radius + 0.15) continue;
          const dy = s.pos.y + 0.6 - c.y;
          if (dy < -0.6 || dy > c.height + 0.6 || !c.canTake(s.kind)) continue;
          this.events.push({ kind: s.kind, collector: c.id, position: new THREE.Vector3(s.pos.x, s.pos.y + 0.6, s.pos.z) });
          s.state = 'waiting';
          s.t = 0;
          s.wait = this.rng.range(POWERUP_RULES.respawnMin, POWERUP_RULES.respawnMax);
          this.occupied.delete(s.point);
          break;
        }
      } else if (s.state === 'waiting' && s.t >= s.wait) {
        this.spawn(s, avoid);
      }
    }
    this.syncVisibility(time);
    return this.events;
  }

  private syncVisibility(time = 0): void {
    for (const s of this.slots) {
      for (const k of POWERUP_KINDS) {
        const g = s.models[k];
        const on = s.state === 'active' && k === s.kind;
        g.visible = on;
        if (!on) continue;
        const grow = Math.min(1, s.t / 0.4);
        g.position.set(s.pos.x, s.pos.y + 0.75 + Math.sin(time * 2 + s.phase) * 0.08, s.pos.z);
        g.rotation.set(0, this.debugFacing ?? time * 1.4 + s.phase, Math.sin(time * 1.7 + s.phase) * 0.1);
        g.scale.setScalar(1.55 * (grow < 1 ? grow * grow * (3 - 2 * grow) * (1 + Math.sin(grow * Math.PI) * 0.2) : 1));
      }
      s.ring.visible = s.state === 'active';
      if (s.ring.visible) {
        s.ring.position.set(s.pos.x, s.pos.y + 0.05, s.pos.z);
        const pulse = 1 + Math.sin(time * 3 + s.phase) * 0.08;
        s.ring.scale.set(pulse, 1, pulse);
        (s.ring.material as THREE.MeshBasicMaterial).color.set(POWERUPS[s.kind].color).multiplyScalar(0.75);
      }
    }
  }

  /** Active power-ups (AI queries). */
  list(): readonly PowerUpInfo[] {
    this.info.length = 0;
    this.slots.forEach((s, i) => {
      if (s.state === 'active') this.info.push({ slot: i, kind: s.kind, x: s.pos.x, z: s.pos.z });
    });
    return this.info;
  }

  /** Debug/screenshot helper: put specific kinds at specific places. */
  debugArrange(items: Array<{ kind: PowerUpKind; x: number; y: number; z: number }>): void {
    items.forEach((it, i) => {
      const s = this.slots[i];
      if (!s) return;
      s.kind = it.kind;
      s.state = 'active';
      s.point = -1;
      s.t = 1;
      s.pos.set(it.x, it.y, it.z);
    });
    this.syncVisibility();
  }
}
