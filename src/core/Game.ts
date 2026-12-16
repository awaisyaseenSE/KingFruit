import * as THREE from 'three';
import { globalUniforms } from './GlobalUniforms';
import { createQualitySettings, type QualitySettings } from './Quality';
import { GameRenderer } from './Renderer';
import { FruitParadise } from '../world/FruitParadise';
import { SKY_COLORS, createEnvironmentMap, createLighting, type SunRig } from '../world/Sky';
import { WORLD } from '../world/WorldLayout';
import { CherryCharacter } from '../characters/CherryCharacter';
import { CharacterController } from '../characters/CharacterController';
import { FollowCamera } from '../camera/FollowCamera';
import { Input } from '../input/Input';
import { Hud } from '../ui/Hud';

/**
 * Top-level game object: owns the renderer, scene, world, player and main loop.
 * Phase 1 contains a single playable character in Fruit Paradise.
 */
export class Game {
  readonly quality: QualitySettings;
  readonly scene = new THREE.Scene();
  private readonly gfx: GameRenderer;
  private readonly cam: FollowCamera;
  private readonly hud: Hud;
  private readonly input: Input;
  private world!: FruitParadise;
  private sun!: SunRig;
  private player!: CherryCharacter;
  private controller!: CharacterController;
  private readonly timer = new THREE.Timer();
  private running = false;
  private fpsFrames = 0;
  private fpsTime = 0;
  private readonly debug: boolean;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.quality = createQualitySettings();
    this.debug = new URLSearchParams(location.search).has('debug');
    this.gfx = new GameRenderer(canvas, this.quality);
    this.cam = new FollowCamera(window.innerWidth / window.innerHeight);
    this.input = new Input(canvas, uiRoot);
    this.hud = new Hud(uiRoot, this.input.touch, this.debug);

    this.scene.fog = new THREE.Fog(SKY_COLORS.fog, 55, 210);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.timer.reset(); // swallow the long frame after a tab switch
    });
  }

  async start(): Promise<void> {
    this.resize();
    this.scene.environment = createEnvironmentMap(this.gfx.renderer);
    this.sun = createLighting(this.scene, this.quality.shadowMapSize, this.quality.shadowsSoft);

    this.world = new FruitParadise(this.quality);
    await this.world.build((f, label) => this.hud.setProgress(f * 0.92, label), this.gfx.pixelRatio);
    this.scene.add(this.world.root);

    this.player = new CherryCharacter();
    this.scene.add(this.player.root);
    this.controller = new CharacterController(this.world.collisions, CherryCharacter.collisionRadius);
    this.controller.spawn(WORLD.spawn);

    this.gfx.setupPost(this.scene, this.cam.camera);
    this.resize();

    // Compile shaders up-front to avoid hitches on the first frames.
    this.hud.setProgress(0.96, 'Polishing');
    await new Promise((r) => requestAnimationFrame(r));
    this.tick(1 / 60);
    await this.gfx.renderer.compileAsync(this.scene, this.cam.camera);
    this.hud.setProgress(1, 'Ready');

    this.running = true;
    this.timer.connect(document);
    this.timer.reset();
    this.gfx.renderer.setAnimationLoop(() => this.frame());
    window.setTimeout(() => this.hud.hideLoading(), 250);

    if (this.debug) {
      (window as unknown as { __kf: unknown }).__kf = { game: this, THREE };
    }
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.gfx.resize(w, h);
    this.cam.resize(w / h);
  }

  private frame(): void {
    if (!this.running) return;
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 1 / 20);
    this.tick(dt);
    this.gfx.render(this.scene, this.cam.camera);

    if (this.debug) {
      this.fpsFrames++;
      this.fpsTime += dt;
      if (this.fpsTime > 0.5) {
        const info = this.gfx.renderer.info.render;
        this.hud.setFps(this.fpsFrames / this.fpsTime, `${info.calls} calls · ${(info.triangles / 1000).toFixed(0)}k tris · ${this.quality.tier}`);
        this.fpsFrames = 0;
        this.fpsTime = 0;
      }
    }
  }

  private tick(dt: number): void {
    globalUniforms.uTime.value += dt;
    const time = globalUniforms.uTime.value;

    // Camera input first so movement uses this frame's orientation.
    const camIn = this.input.consumeCamera(dt);
    this.cam.applyInput(camIn.yaw, camIn.pitch, camIn.zoom);

    const move = this.input.getMove();
    const f = this.cam.forward;
    const r = this.cam.right;
    this.controller.update(dt, {
      x: r.x * move.x + f.x * move.y,
      z: r.y * move.x + f.y * move.y,
      jump: this.input.consumeJump(),
    });
    if (this.input.hasMoved) this.hud.hideHints();

    const pos = this.controller.position;
    this.player.root.position.copy(pos);
    this.player.root.rotation.y = this.controller.heading;
    this.player.update(dt, this.controller.anim);
    globalUniforms.uPlayerPos.value.copy(pos);

    this.world.update(dt, time, pos);
    this.cam.update(dt, pos, this.controller.velocity);
    this.cam.camera.updateMatrixWorld();
    globalUniforms.uPlayerView.value.set(pos.x, pos.y + 0.8, pos.z).applyMatrix4(this.cam.camera.matrixWorldInverse);
    this.sun.follow(pos);
  }
}
