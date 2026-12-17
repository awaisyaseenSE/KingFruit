import * as THREE from 'three';
import type { QualitySettings } from '../core/Quality';
import { CollisionWorld } from '../physics/Colliders';
import { createWorldPlan, type WorldPlan } from './Placement';
import { createTerrain } from './Terrain';
import { createPaths } from './Paths';
import { createTrees } from './Trees';
import { createBushes, createFlowers, createGrass } from './Flora';
import { createRocks } from './Rocks';
import { createPond } from './Pond';
import { createBridge } from './Bridge';
import { createRoyalPlatform } from './RoyalPlatform';
import { createAmbient } from './Ambient';
import { createClouds, createDistantHills, createSkyDome } from './Sky';

/**
 * Fruit Paradise — assembles every environment system into the scene and
 * registers static colliders. Construction is split into steps so the loading
 * screen can report progress between them.
 */
export class FruitParadise {
  readonly root = new THREE.Group();
  readonly collisions = new CollisionWorld();
  crownAnchor = new THREE.Vector3();
  /** The deterministic placement plan (available after `build`). */
  plan!: WorldPlan;

  private updaters: Array<(dt: number, time: number, player: THREE.Vector3) => void> = [];

  constructor(private readonly quality: QualitySettings) {
    this.root.name = 'FruitParadise';
  }

  /** Builds the world in stages, yielding between them so the UI can repaint. */
  async build(onProgress: (fraction: number, label: string) => void, pixelRatio: number): Promise<void> {
    const q = this.quality;
    const yieldFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

    const steps: Array<[string, () => void]> = [];
    let plan!: ReturnType<typeof createWorldPlan>;

    steps.push(['Planning the garden', () => (plan = this.plan = createWorldPlan())]);
    steps.push([
      'Painting the sky',
      () => {
        this.root.add(createSkyDome(), createClouds(), createDistantHills());
      },
    ]);
    steps.push(['Shaping the meadow', () => this.root.add(createTerrain(plan, q.terrainSegments))]);
    steps.push(['Laying cobblestones', () => this.root.add(createPaths())]);
    steps.push([
      'Growing fruit trees',
      () => {
        const trees = createTrees(plan, q);
        this.root.add(trees.object);
        this.collisions.add(trees.colliders);
      },
    ]);
    steps.push([
      'Planting bushes',
      () => {
        const bushes = createBushes(plan);
        this.root.add(bushes.object);
        this.collisions.add(bushes.colliders);
        const rocks = createRocks(plan);
        this.root.add(rocks.object);
        this.collisions.add(rocks.colliders);
      },
    ]);
    steps.push(['Sowing grass', () => this.root.add(createGrass(plan, q.grassBlades))]);
    steps.push(['Blooming flowers', () => this.root.add(createFlowers(plan, q.flowerCount))]);
    steps.push([
      'Filling the pond',
      () => {
        const pond = createPond();
        this.root.add(pond.object);
        this.updaters.push((_dt, time) => pond.update(time));
        const bridge = createBridge();
        this.root.add(bridge.object);
        this.collisions.add(bridge.colliders);
      },
    ]);
    steps.push([
      'Raising the royal platform',
      () => {
        const platform = createRoyalPlatform();
        this.root.add(platform.object);
        this.collisions.add(platform.colliders);
        this.crownAnchor.copy(platform.crownAnchor);
        this.updaters.push((dt, time) => platform.update(time, dt));
      },
    ]);
    steps.push([
      'Waking the butterflies',
      () => {
        const ambient = createAmbient(
          plan,
          { particles: q.particleCount, petals: q.petalCount, butterflies: q.butterflyCount },
          pixelRatio,
        );
        this.root.add(ambient.object);
        this.updaters.push((dt, time, player) => ambient.update(dt, time, player));
      },
    ]);

    for (let i = 0; i < steps.length; i++) {
      const [label, run] = steps[i];
      onProgress(i / steps.length, label);
      await yieldFrame();
      run();
    }
    onProgress(1, 'Ready');
  }

  update(dt: number, time: number, player: THREE.Vector3): void {
    for (const u of this.updaters) u(dt, time, player);
  }
}
