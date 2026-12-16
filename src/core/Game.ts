import * as THREE from 'three';
import { globalUniforms } from './GlobalUniforms';
import { createQualitySettings, detectTier, type QualitySettings } from './Quality';
import { GameRenderer } from './Renderer';
import { CAMERA_DISTANCES, ProfileStore, SettingsStore, type GameSettings } from './Settings';
import { FruitParadise } from '../world/FruitParadise';
import { SKY_COLORS, createEnvironmentMap, createLighting, type SunRig } from '../world/Sky';
import { WORLD } from '../world/WorldLayout';
import { CherryCharacter } from '../characters/CherryCharacter';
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

declare const __APP_VERSION__: string;

/**
 * Game flow:
 *
 *   loading → menu → starting → playing ⇄ paused
 *              ↑                           │
 *              └───── (veil) main menu ────┘     restart: paused → (veil) → playing
 *
 * There is one scene, one render loop and one set of UI screens for the whole session.
 * The menu is the live Fruit Paradise seen through `MenuShot`; Play blends that shot into
 * the gameplay `FollowCamera`. Screens are built once and only shown or hidden, so restarting
 * or returning to the menu never duplicates entities or event listeners.
 */
export type FlowState = 'loading' | 'menu' | 'starting' | 'playing' | 'paused' | 'transition';

const START_DURATION = 1.65;
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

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
  private player!: CherryCharacter;
  private controller!: CharacterController;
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

    this.loading.setProgress(0.9, 'Waking up Cherry');
    this.player = new CherryCharacter();
    this.scene.add(this.player.root);
    this.controller = new CharacterController(this.world.collisions, CherryCharacter.collisionRadius);
    this.resetSession('menu');

    this.gfx.setupPost(this.scene, this.cam.camera);
    this.resize();

    // Compile shaders up-front to avoid hitches on the first frames.
    this.loading.setProgress(0.94, 'Polishing');
    await new Promise((r) => requestAnimationFrame(r));
    this.tick(1 / 60);
    await this.gfx.renderer.compileAsync(this.scene, this.cam.camera);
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
  }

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

    this.controller.update(dt, {
      x: r.x * move.x + f.x * move.y,
      z: r.y * move.x + f.y * move.y,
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
    this.player.update(dt, this.controller.anim);
    globalUniforms.uPlayerPos.value.copy(pos);

    this.world.update(dt, time, pos);
    this.cam.update(dt, pos, this.controller.velocity);
    this.applyCameraBlend(time);
    this.cam.camera.updateMatrixWorld();
    globalUniforms.uCameraPos.value.copy(this.cam.camera.position);
    globalUniforms.uPlayerView.value.set(pos.x, pos.y + 0.8, pos.z).applyMatrix4(this.cam.camera.matrixWorldInverse);
    this.sun.follow(pos);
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
