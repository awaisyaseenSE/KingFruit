import * as THREE from 'three';
import { globalUniforms } from './GlobalUniforms';
import { createQualitySettings, detectTier, type QualitySettings } from './Quality';
import { GameRenderer } from './Renderer';
import { CAMERA_DISTANCES, ProfileStore, SettingsStore, type GameSettings } from './Settings';
import { FruitParadise } from '../world/FruitParadise';
import { SKY_COLORS, createEnvironmentMap, createLighting, type SunRig } from '../world/Sky';
import { WORLD } from '../world/WorldLayout';
import { PlayerAvatar } from '../characters/PlayerAvatar';
import { CharacterController } from '../characters/CharacterController';
import { FollowCamera } from '../camera/FollowCamera';
import { MenuShot } from '../camera/MenuShot';
import { Input } from '../input/Input';
import { AudioManager, type UiSound } from '../audio/AudioManager';
import { LoadingScreen } from '../ui/LoadingScreen';
import { MainMenu } from '../ui/MainMenu';
import { SettingsPanel } from '../ui/SettingsPanel';
import { ComingSoonPanel, GameHud, PauseMenu, Veil } from '../ui/Screens';
import { fontsReady } from '../ui/dom';
import { clamp, dampAngle } from '../utils/math';
import { COLLECTIBLES, MAX_STAGE, Progression, STAGES, type CollectibleKind } from '../gameplay/Evolution';
import { Collectibles } from '../gameplay/Collectibles';
import { Effects } from '../gameplay/Effects';
import { EvolutionSequence } from '../gameplay/EvolutionSequence';

declare const __APP_VERSION__: string;

/**
 * Game flow:
 *
 *   loading → menu → starting → playing ⇄ paused
 *              ↑                           │
 *              └───── (veil) main menu ────┘     restart: paused → (veil) → playing
 *
 * Phase 3 gameplay: collect fruit → XP → evolve through six fruits (see gameplay/Evolution.ts).
 * Collection, evolution, effects and HUD timers all run on game time inside `tick`, so pausing
 * (which stops ticking) freezes them; `resetSession` resets every one of them.
 *
 * There is one scene, one render loop and one set of UI screens for the whole session.
 * The menu is the live Fruit Paradise seen through `MenuShot`; Play blends that shot into
 * the gameplay `FollowCamera`. Screens are built once and only shown or hidden, so restarting
 * or returning to the menu never duplicates entities or event listeners.
 */
export type FlowState = 'loading' | 'menu' | 'starting' | 'playing' | 'paused' | 'transition';

const START_DURATION = 1.65;
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

export class Game {
  readonly settings = new SettingsStore();
  readonly profile = new ProfileStore();
  readonly audio = new AudioManager();
  readonly quality: QualitySettings;
  readonly scene = new THREE.Scene();
  private readonly gfx: GameRenderer;
  private readonly cam: FollowCamera;
  private readonly menuShot = new MenuShot();
  private readonly input: Input;
  private readonly debug: boolean;
  private world!: FruitParadise;
  private sun!: SunRig;
  private readonly player = new PlayerAvatar();
  private controller!: CharacterController;
  readonly progression = new Progression();
  private collectibles!: Collectibles;
  private effects!: Effects;
  private readonly evolution = new EvolutionSequence();
  private readonly tmpVec = new THREE.Vector3();
  /** Debug/screenshot "photo mode": fixed camera position and target relative to the player. */
  debugPhoto: { offset: THREE.Vector3; lookHeight: number; target?: THREE.Vector3 } | null = null;
  /** Debug/test only: world-space movement intent (x, z) used instead of input while playing. */
  debugIntent: { x: number; z: number } | null = null;
  private readonly timer = new THREE.Timer();

  // UI
  private readonly loading: LoadingScreen;
  private readonly menu: MainMenu;
  private readonly hud: GameHud;
  private readonly pauseMenu: PauseMenu;
  private readonly settingsPanel: SettingsPanel;
  private readonly soon: ComingSoonPanel;
  private readonly veil: Veil;

  // Flow
  private flow: FlowState = 'loading';
  /** 0 = menu shot, 1 = gameplay follow camera. */
  private camBlend = 0;
  private startT = 0;
  private startJump = false;
  private menuWaveTimer = 0.8;
  private viewOffsetActive = false;
  private needsRender = false;
  private busy = false;
  private freshSession = true;
  private fpsFrames = 0;
  private fpsTime = 0;
  private readonly tmpTarget = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly uiRoot: HTMLElement,
  ) {
    this.debug = new URLSearchParams(location.search).has('debug');
    this.quality = createQualitySettings(this.settings.get().quality);
    this.gfx = new GameRenderer(canvas, this.quality);
    this.cam = new FollowCamera(window.innerWidth / window.innerHeight);
    this.input = new Input(canvas, uiRoot);

    this.loading = new LoadingScreen(uiRoot, this.input.touch);
    this.menu = new MainMenu(
      uiRoot,
      {
        play: () => this.startPlay(),
        settings: () => this.openSettings(),
        wardrobe: () => this.soon.open('wardrobe'),
        achievements: () => this.soon.open('achievements'),
        playHover: (on) => this.player?.setEager(on),
      },
      __APP_VERSION__,
    );
    this.menu.coins.set(this.profile.get().coins);
    this.hud = new GameHud(uiRoot, this.input.touch, this.debug, () => this.pause());
    this.pauseMenu = new PauseMenu(uiRoot, {
      resume: () => this.resume(),
      restart: () => void this.restart(),
      settings: () => this.openSettings(),
      mainMenu: () => void this.returnToMenu(),
    });
    this.settingsPanel = new SettingsPanel(uiRoot, this.settings, this.quality.tier, detectTier(), this.audio);
    this.settingsPanel.onClose = () => this.onSettingsClosed();
    this.soon = new ComingSoonPanel(uiRoot);
    this.veil = new Veil(uiRoot);

    // One delegated listener plays every UI sound (buttons carry `data-sound`).
    uiRoot.addEventListener('click', (e) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>('[data-sound]');
      if (el?.dataset.sound) this.audio.play(el.dataset.sound as UiSound);
    });

    this.input.onPauseKey = () => this.onBackKey();
    this.settings.subscribe((s, changed) => this.applySettings(s, changed));
    this.applySettings(this.settings.get(), []);
    this.setFlow('loading');

    this.scene.fog = new THREE.Fog(SKY_COLORS.fog, 55, 210);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause();
        this.audio.suspend();
      } else {
        this.timer.reset(); // swallow the long frame after a tab switch
        this.audio.resume();
      }
    });
    window.addEventListener('blur', () => this.pause());
  }

  get state(): FlowState {
    return this.flow;
  }

  async start(): Promise<void> {
    this.resize();
    await fontsReady();
    this.loading.setProgress(0.04, 'Waking up the garden');
    await new Promise((r) => requestAnimationFrame(r));

    this.scene.environment = createEnvironmentMap(this.gfx.renderer);
    this.sun = createLighting(this.scene, this.quality.shadowMapSize, this.quality.shadowsSoft);

    this.world = new FruitParadise(this.quality);
    await this.world.build((f, label) => this.loading.setProgress(0.06 + f * 0.82, label), this.gfx.pixelRatio);
    this.scene.add(this.world.root);

    this.loading.setProgress(0.84, 'Scattering fruit');
    await new Promise((r) => requestAnimationFrame(r));
    this.collectibles = new Collectibles(this.world.collisions, this.world.plan);
    this.scene.add(this.collectibles.object);
    const tier = this.quality.tier;
    this.effects = new Effects(tier === 'low' ? 160 : tier === 'medium' ? 240 : 320);
    this.effects.density = tier === 'low' ? 0.55 : tier === 'medium' ? 0.8 : 1;
    this.effects.reduceMotion = this.settings.get().reduceMotion;
    this.scene.add(this.effects.object);

    this.loading.setProgress(0.86, 'Waking up the fruit friends');
    await this.player.build((i, n) => this.loading.setProgress(0.86 + (i / n) * 0.08, 'Waking up the fruit friends'));
    this.scene.add(this.player.root);
    this.controller = new CharacterController(this.world.collisions, STAGES[0].collisionRadius);
    this.evolution.onSwap = (to) => this.onEvolutionSwap(to);
    this.evolution.onEnd = () => this.onEvolutionEnd();
    this.resetSession('menu');

    this.gfx.setupPost(this.scene, this.cam.camera);
    this.resize();

    // Compile shaders up-front to avoid hitches on the first frames.
    this.loading.setProgress(0.94, 'Polishing');
    await new Promise((r) => requestAnimationFrame(r));
    this.tick(1 / 60);
    await this.gfx.renderer.compileAsync(this.scene, this.cam.camera);
    // Pre-compile the fruits that aren't on screen yet so evolving never hitches.
    const staging = new THREE.Group();
    const hidden = this.player.allRoots.filter((r) => !r.parent);
    staging.add(...hidden);
    staging.position.copy(this.controller.position);
    staging.updateMatrixWorld(true);
    await this.gfx.renderer.compileAsync(staging, this.cam.camera, this.scene);
    staging.remove(...hidden);
    this.gfx.render(this.scene, this.cam.camera);
    this.loading.setProgress(1, 'Ready');

    this.timer.connect(document);
    this.timer.reset();
    this.gfx.renderer.setAnimationLoop(() => this.frame());

    if (this.debug) {
      (window as unknown as { __kf: unknown }).__kf = { game: this, THREE };
      if (new URLSearchParams(location.search).has('holdloading')) {
        // Screenshot helper: keep the loading screen up until released.
        await new Promise<void>((r) => ((window as unknown as { __kfRelease: () => void }).__kfRelease = r));
      }
    }

    await new Promise((r) => window.setTimeout(r, 200));
    this.enterMenu();
    void this.loading.finish();

    if (this.debug && new URLSearchParams(location.search).has('uikit')) {
      const { openUiKitPreview } = await import('../ui/UiKitPreview');
      openUiKitPreview(this.uiRoot);
    }
  }

  /* ================================================================== */
  /* Flow                                                                */
  /* ================================================================== */

  private setFlow(state: FlowState): void {
    this.flow = state;
    const cls = this.uiRoot.classList;
    for (const s of ['loading', 'menu', 'starting', 'playing', 'paused', 'transition']) cls.toggle(`is-${s}`, s === state);
    this.input.setEnabled(state === 'playing');
    // Gameplay keys (Space) must never activate a UI button that still has focus.
    if (state === 'playing') (document.activeElement as HTMLElement | null)?.blur?.();
  }

  private enterMenu(): void {
    this.setFlow('menu');
    this.camBlend = 0;
    this.menuWaveTimer = 0.9;
    this.player.setViewerFocus(true);
    this.hud.hide();
    this.menu.show();
  }

  private startPlay(): void {
    if (this.flow !== 'menu' || this.busy) return;
    this.soon.modal.close();
    this.setFlow('starting');
    this.player.setViewerFocus(false);
    this.player.setEager(false);
    this.menu.hide();
    this.startT = 0;
    this.startJump = true;
    this.freshSession = true;
  }

  private enterPlaying(): void {
    this.camBlend = 1;
    this.setFlow('playing');
    this.hud.show(this.freshSession);
    this.freshSession = false;
  }

  pause(): void {
    if (this.flow !== 'playing') return;
    this.setFlow('paused');
    this.hud.hide();
    this.pauseMenu.modal.open();
  }

  resume(): void {
    if (this.flow !== 'paused' || this.busy) return;
    this.settingsPanel.modal.close();
    this.pauseMenu.modal.close();
    this.timer.reset();
    this.setFlow('playing');
    this.hud.show(false);
  }

  async restart(): Promise<void> {
    if (this.flow !== 'paused' || this.busy) return;
    this.busy = true;
    this.pauseMenu.modal.close();
    this.setFlow('transition');
    await this.veil.in();
    this.resetSession('play');
    this.renderNow();
    this.freshSession = true;
    this.enterPlaying();
    await this.veil.out();
    this.busy = false;
  }

  async returnToMenu(): Promise<void> {
    if (this.flow !== 'paused' || this.busy) return;
    this.busy = true;
    this.pauseMenu.modal.close();
    this.setFlow('transition');
    await this.veil.in();
    this.resetSession('menu');
    this.hud.hide();
    this.renderNow();
    this.enterMenu();
    await this.veil.out();
    this.busy = false;
  }

  /** Put the player, camera and input back to a clean start. Reuses every object. */
  private resetSession(mode: 'menu' | 'play'): void {
    const heading = mode === 'menu' ? 0 : Math.PI;
    this.controller.spawn(WORLD.start, heading);
    // Progression, evolution, collectibles and effects all start fresh.
    this.evolution.cancel();
    this.progression.reset();
    this.player.setStage(0);
    this.applyStage(0, true);
    this.controller.speedScale = 1;
    this.collectibles.reset();
    this.effects.clear();
    this.hud.resetFeedback();
    this.updateHud();
    this.player.resetPose();
    this.player.setViewerFocus(mode === 'menu');
    this.player.setEager(false);
    this.input.reset();
    this.input.hasMoved = false;
    this.cam.reset(0);
    this.camBlend = mode === 'menu' ? 0 : 1;
    this.hud.resetHints();
    this.timer.reset();
  }

  private openSettings(): void {
    if (this.flow === 'paused') this.pauseMenu.modal.close();
    this.soon.modal.close();
    this.settingsPanel.open();
  }

  private onSettingsClosed(): void {
    if (this.flow === 'paused') this.pauseMenu.modal.open();
    else if (this.flow === 'menu') this.menu.focusPlay();
  }

  private onBackKey(): void {
    if (this.soon.modal.isOpen) return this.soon.modal.close();
    if (this.settingsPanel.isOpen) return this.settingsPanel.close();
    if (this.flow === 'playing') this.pause();
    else if (this.flow === 'paused') this.resume();
  }

  private applySettings(s: Readonly<GameSettings>, changed: ReadonlyArray<keyof GameSettings>): void {
    this.input.sensitivity = s.sensitivity;
    this.input.invertY = s.invertY;
    this.cam.preferredDistance = CAMERA_DISTANCES[s.cameraDistance];
    if (changed.includes('cameraDistance') || changed.length === 0) this.cam.distance = this.cam.preferredDistance;
    this.cam.lookAheadScale = s.reduceMotion ? 0.35 : 1;
    this.menuShot.calm = s.reduceMotion;
    if (this.effects) this.effects.reduceMotion = s.reduceMotion;
    this.uiRoot.classList.toggle('reduce-motion', s.reduceMotion);
    this.audio.setVolumes(s.musicVolume / 100, s.sfxVolume / 100);
    if (changed.length) this.needsRender = true;
  }

  /* ================================================================== */
  /* Loop                                                                */
  /* ================================================================== */

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.gfx.resize(w, h);
    this.cam.resize(w / h);
    this.viewOffsetActive = false; // re-applied with the new size on the next tick
    this.needsRender = true;
    this.effects?.setViewport(this.gfx.renderer.getDrawingBufferSize(this.tmpSize).y, this.cam.camera.fov);
  }
  private readonly tmpSize = new THREE.Vector2();

  private renderNow(): void {
    this.tick(0);
    this.gfx.render(this.scene, this.cam.camera);
  }

  private frame(): void {
    // While paused the world is frozen and nothing is re-rendered: the last frame stays on
    // the canvas under the pause menu, and the GPU idles. A resize forces one fresh frame.
    if (this.flow === 'paused' || this.flow === 'loading') {
      if (this.needsRender && this.flow === 'paused') {
        this.needsRender = false;
        this.renderNow();
      }
      return;
    }
    this.needsRender = false;
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 1 / 20);
    this.tick(dt);
    this.gfx.render(this.scene, this.cam.camera);

    if (this.debug) {
      this.fpsFrames++;
      this.fpsTime += dt;
      if (this.fpsTime > 0.5) {
        const info = this.gfx.renderer.info.render;
        this.hud.setFps(
          `${(this.fpsFrames / this.fpsTime).toFixed(0)} fps · ${info.calls} calls · ${(info.triangles / 1000).toFixed(0)}k tris · ${this.quality.tier} · ${this.flow}`,
        );
        this.fpsFrames = 0;
        this.fpsTime = 0;
      }
    }
  }

  private tick(dt: number): void {
    globalUniforms.uTime.value += dt;
    const time = globalUniforms.uTime.value;
    const playing = this.flow === 'playing';

    // Camera input first so movement uses this frame's orientation.
    const camIn = this.input.consumeCamera(dt);
    if (playing) this.cam.applyInput(camIn.yaw, camIn.pitch, camIn.zoom);

    const move = this.input.getMove();
    const f = this.cam.forward;
    const r = this.cam.right;
    let jump = this.input.consumeJump();

    if (this.flow === 'starting') {
      this.startT += dt;
      if (this.startJump && dt > 0) {
        jump = true;
        this.startJump = false;
      }
      if (this.startT > 0.18) this.controller.heading = dampAngle(this.controller.heading, Math.PI, 7, dt);
      this.camBlend = easeInOutCubic(clamp((this.startT - 0.12) / (START_DURATION - 0.2), 0, 1));
      if (this.startT >= START_DURATION) this.enterPlaying();
    }

    // Evolution timeline (anticipation → swap → settle).
    const evo = this.evolution.update(dt);
    this.player.shake = evo.shake;
    this.controller.speedScale = evo.speed;

    const bot = playing ? this.debugIntent : null;
    this.controller.update(dt, {
      x: bot ? bot.x : r.x * move.x + f.x * move.y,
      z: bot ? bot.z : r.y * move.x + f.y * move.y,
      jump,
    });
    if (playing && this.input.hasMoved) this.hud.hideHints();

    if (this.flow === 'menu') {
      this.menuWaveTimer -= dt;
      if (this.menuWaveTimer <= 0) {
        this.player.wave();
        this.menuWaveTimer = 7 + Math.random() * 5;
      }
    }

    const pos = this.controller.position;
    this.player.root.position.copy(pos);
    this.player.root.rotation.y = this.controller.heading;
    if (evo.reveal >= 0) this.player.setReveal(easeOutBack(evo.reveal));
    this.player.update(dt, this.controller.anim);
    globalUniforms.uPlayerPos.value.copy(pos);

    this.updateGameplay(dt, time, playing);

    this.world.update(dt, time, pos);
    this.cam.update(dt, pos, this.controller.velocity);
    this.applyCameraBlend(time);
    if (this.debugPhoto) {
      const c = this.cam.camera;
      c.position.copy(pos).add(this.debugPhoto.offset);
      if (this.debugPhoto.target) c.lookAt(this.debugPhoto.target);
      else c.lookAt(pos.x, pos.y + this.debugPhoto.lookHeight, pos.z);
    }
    this.cam.camera.updateMatrixWorld();
    globalUniforms.uCameraPos.value.copy(this.cam.camera.position);
    const scale = STAGES[this.player.stage].scale;
    globalUniforms.uPlayerView.value.set(pos.x, pos.y + 0.8 * scale, pos.z).applyMatrix4(this.cam.camera.matrixWorldInverse);
    this.sun.follow(pos);
  }

  /* ================================================================== */
  /* Collection & evolution                                              */
  /* ================================================================== */

  /** Collectibles, XP, evolution triggers and effects (runs every tick, on game time). */
  private updateGameplay(dt: number, time: number, playing: boolean): void {
    const pos = this.controller.position;
    const stage = STAGES[this.player.stage];
    const events = this.collectibles.update(dt, time, pos, stage.collectRadius, 1.3 * stage.scale, playing);
    for (const ev of events) this.onCollect(ev.kind, ev.position);
    if (events.length) this.updateHud();

    // One evolution at a time; a pending one starts as soon as the previous finishes.
    if (playing && !this.evolution.active && this.progression.pendingStage >= 0) {
      this.evolution.start(this.progression.stage, this.progression.pendingStage, this.settings.get().reduceMotion);
    }

    const size = stage.scale;
    const evo = this.evolution.frame;
    if (this.evolution.active) {
      this.effects.setGlow(pos, 0.75 * size, 1.45 * size, evo.glow * 0.8);
      if (evo.charge > 0) this.effects.charge(pos, 0.7 * size, evo.charge, dt);
    }
    if (this.player.stage === MAX_STAGE && (playing || this.flow === 'starting')) this.effects.royalMotes(pos, 0.8 * size, dt);
    this.collectibles.forEachGolden((p, lift) => this.effects.goldenGlint(p, lift));
    this.effects.update(dt);
    this.hud.update(dt);
  }

  private onCollect(kind: CollectibleKind, at: THREE.Vector3): void {
    const xp = this.progression.add(kind);
    const golden = kind === 'golden';
    const cfg = COLLECTIBLES[kind];
    this.effects.collect(at, cfg.color, golden);
    if (golden) this.audio.playGame('golden');
    else this.audio.collect(['cherry', 'strawberry', 'orange', 'mango', 'pineapple'].indexOf(kind));
    this.player.cheer(golden ? 1.4 : 0.8);
    // Floating "+XP" above the pickup, in screen space.
    const v = this.tmpVec.copy(at).setY(at.y + 0.4).project(this.cam.camera);
    if (v.z < 1) this.hud.floatXp(((v.x + 1) / 2) * window.innerWidth, ((1 - v.y) / 2) * window.innerHeight, xp, cfg.color, golden);
  }

  private onEvolutionSwap(to: number): void {
    const king = to === MAX_STAGE;
    this.progression.stage = to;
    this.player.setStage(to, 0.55);
    if (king) this.player.setReveal(0);
    this.applyStage(to, false);
    const st = STAGES[to];
    const pos = this.controller.position;
    this.effects.burst(pos, 0.7 * st.scale, st.color);
    if (king) {
      this.effects.confetti(pos, 0.9 * st.scale);
      this.audio.playGame('royal');
      this.hud.showRoyal();
    } else {
      this.audio.playGame('evolve');
      this.hud.showEvolution(st.id, st.name, to, STAGES.length);
    }
    this.updateHud();
  }

  private onEvolutionEnd(): void {
    this.controller.speedScale = 1;
    this.player.shake = 0;
    this.effects.setGlow(this.controller.position, 1, 1, 0);
  }

  /**
   * Debug/test helper (only reachable through the `?debug` hook): jump straight to a stage, as
   * if exactly enough XP had been collected, with or without the evolution animation.
   */
  debugSetStage(i: number, animate = false): void {
    const to = Math.max(0, Math.min(MAX_STAGE, i));
    this.progression.xp = STAGES[to].xp;
    if (animate && to > this.progression.stage) {
      this.progression.stage = to - 1;
      this.player.setStage(to - 1);
      this.applyStage(to - 1, true);
      this.evolution.start(to - 1, to, this.settings.get().reduceMotion);
    } else {
      this.evolution.cancel();
      this.progression.stage = to;
      this.player.setStage(to);
      this.applyStage(to, true);
    }
    this.updateHud();
  }

  /** Movement stats, collision radius and camera framing for a stage. */
  private applyStage(i: number, instant: boolean): void {
    const st = STAGES[i];
    this.controller.setTuning({
      maxSpeed: st.maxSpeed,
      acceleration: st.acceleration,
      deceleration: st.deceleration,
      jumpSpeed: st.jumpSpeed,
      turnRate: st.turnRate,
    });
    this.controller.radius = st.collisionRadius;
    this.cam.setStageFraming(st.cameraZoom, st.cameraHeight, instant);
  }

  private updateHud(): void {
    const p = this.progression;
    const st = STAGES[p.stage];
    const next = STAGES[p.stage + 1];
    const bar = p.bar;
    this.hud.setProgress({
      fruit: st.id,
      name: st.name,
      stage: p.stage,
      stages: STAGES.length,
      xp: p.xp,
      from: bar.from,
      to: bar.to,
      fraction: bar.fraction,
      max: bar.max,
      next: next?.id ?? null,
      nextName: next?.name ?? '',
      collected: p.collected,
    });
  }

  /** Blend the menu hero shot into the follow camera (position, aim and view offset). */
  private applyCameraBlend(time: number): void {
    const camera = this.cam.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.camBlend >= 1) {
      if (this.viewOffsetActive || camera.view?.enabled) {
        camera.clearViewOffset();
        this.viewOffsetActive = false;
      }
      return;
    }
    this.menuShot.update(time, this.controller.position, w / h);
    const e = this.camBlend;
    camera.position.lerpVectors(this.menuShot.position, camera.position, e);
    this.tmpTarget.lerpVectors(this.menuShot.target, this.cam.target, e);
    camera.lookAt(this.tmpTarget);
    const k = 1 - e;
    camera.setViewOffset(w, h, -this.menuShot.offsetX * w * k, -this.menuShot.offsetY * h * k, w, h);
    this.viewOffsetActive = true;
  }
}
