import * as THREE from 'three';
import { globalUniforms } from './GlobalUniforms';
import { createQualitySettings, detectTier, type QualitySettings } from './Quality';
import { GameRenderer } from './Renderer';
import { CAMERA_DISTANCES, SettingsStore, type GameSettings } from './Settings';
import { ProfileStore } from '../progression/Profile';
import { FruitParadise } from '../world/FruitParadise';
import { SKY_COLORS, createEnvironmentMap, createLighting, type SunRig } from '../world/Sky';
import { WORLD, pondSDF } from '../world/WorldLayout';
import { PlayerAvatar } from '../characters/PlayerAvatar';
import { CharacterController } from '../characters/CharacterController';
import { FollowCamera } from '../camera/FollowCamera';
import { MenuShot } from '../camera/MenuShot';
import { Input } from '../input/Input';
import { AudioManager, type UiSound } from '../audio/AudioManager';
import { LoadingScreen } from '../ui/LoadingScreen';
import { MainMenu } from '../ui/MainMenu';
import { SettingsPanel } from '../ui/SettingsPanel';
import { GameHud, PauseMenu, Veil } from '../ui/Screens';
import { Wardrobe } from '../ui/Wardrobe';
import { TrophiesPanel } from '../ui/Trophies';
import { COSMETIC_BY_ID, type Loadout } from '../progression/Catalog';
import type { MatchRecord } from '../progression/Profile';
import { fontsReady } from '../ui/dom';
import { clamp, damp, dampAngle } from '../utils/math';
import { COLLECTIBLES, MAX_STAGE, Progression, STAGES, type CollectibleKind } from '../gameplay/Evolution';
import { Collectibles } from '../gameplay/Collectibles';
import { Effects } from '../gameplay/Effects';
import { EvolutionSequence } from '../gameplay/EvolutionSequence';
import { Match, type MatchEvent } from '../gameplay/Match';
import { BotVisuals, type BotRenderState } from '../gameplay/BotVisuals';
import { PowerUps } from '../gameplay/PowerUps';
import { CrownObjective } from '../gameplay/CrownObjective';
import { BotBrain } from '../gameplay/BotBrain';
import { ABSORB, CROWN, DASH, MATCH, POWERUPS } from '../gameplay/MatchConfig';
import { canAbsorb, createParticipant, resetParticipant, type Participant } from '../gameplay/Participant';
import { MatchHud, type TagData } from '../ui/MatchHud';
import { ResultsScreen } from '../ui/Results';

declare const __APP_VERSION__: string;

/**
 * Game flow:
 *
 *   loading → menu → starting → playing ⇄ paused
 *              ↑                           │
 *              └───── (veil) main menu ────┘     restart: paused → (veil) → playing
 *
 * Phase 3 gameplay: collect fruit → XP → evolve through six fruits (see gameplay/Evolution.ts).
 * Phase 4: every Play / Restart / Play Again starts a competitive `Match` (bots, absorption,
 * power-ups, Golden Crown, clock, results). Flow: starting → countdown → playing → results.
 * Phase 5: Wardrobe (menu ⇄ wardrobe: the live fruit framed for the shop, drag to spin) and
 * Trophies; a finished match commits coins, stats, bests and achievements once (`onMatchEnd`).
 * Collection, evolution, effects and HUD timers all run on game time inside `tick`, so pausing
 * (which stops ticking) freezes them; `resetSession` resets every one of them.
 *
 * There is one scene, one render loop and one set of UI screens for the whole session.
 * The menu is the live Fruit Paradise seen through `MenuShot`; Play blends that shot into
 * the gameplay `FollowCamera`. Screens are built once and only shown or hidden, so restarting
 * or returning to the menu never duplicates entities or event listeners.
 */
export type FlowState = 'loading' | 'menu' | 'wardrobe' | 'starting' | 'countdown' | 'playing' | 'paused' | 'results' | 'transition';
const FLOW_STATES: FlowState[] = ['loading', 'menu', 'wardrobe', 'starting', 'countdown', 'playing', 'paused', 'results', 'transition'];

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
  private readonly tmpZero = new THREE.Vector3();
  /** Debug/screenshot "photo mode": fixed camera position and target relative to the player. */
  debugPhoto: { offset: THREE.Vector3; lookHeight: number; target?: THREE.Vector3 } | null = null;
  /** Debug/test only: world-space movement intent (x, z) used instead of input while playing. */
  debugIntent: { x: number; z: number } | null = null;
  /** Debug/test only: run this many fixed 1/60 s ticks per rendered frame (match simulations). */
  debugTimeScale = 1;
  /** Debug/test only: let the AI brain drive the player (match simulations). */
  debugAutopilot: BotBrain | null = null;

  // Phase 4: competitive match
  match!: Match;
  private playerP!: Participant;
  private botVisuals!: BotVisuals;
  private powerups!: PowerUps;
  private crown!: CrownObjective;
  private matchHud!: MatchHud;
  private readonly results: ResultsScreen;
  private botStates: BotRenderState[] = [];
  private readonly tags: TagData[] = [];
  private standingsIn = 0;
  private arrowTop = 0;
  private lastTick = -1;
  private flowBeforePause: FlowState = 'playing';
  /** Bots per match on this device (fixed before each match). */
  readonly botCount: number;
  private readonly timer = new THREE.Timer();

  // UI
  private readonly loading: LoadingScreen;
  private readonly menu: MainMenu;
  private readonly hud: GameHud;
  private readonly pauseMenu: PauseMenu;
  private readonly settingsPanel: SettingsPanel;
  private readonly wardrobe: Wardrobe;
  private readonly trophies: TrophiesPanel;
  private readonly veil: Veil;
  // Phase 5: wardrobe preview spin and the current match's record for the profile.
  private previewYaw = 0;
  private previewSpin = 0;
  private previewIdle = 0;
  private achievementSoundIn = -1;
  // Phase 6: pond ambience timers (cosmetic only).
  private rippleIn = 2;
  private splashIn = 9;
  // Phase 6 adaptive resolution: frame-time windows (real time, not game time).
  private perfTime = 0;
  private perfFrames = 0;
  private perfGood = 0;
  /** Debug/test only: pretend every frame took this long (ms) to exercise adaptive quality. */
  debugFrameMs = 0;
  private rec = Game.emptyRecord();
  private readonly recKinds = new Set<string>();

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
        wardrobe: () => this.openWardrobe(),
        achievements: () => this.openTrophies(),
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
    this.wardrobe = new Wardrobe(uiRoot, this.profile, {
      close: () => this.closeWardrobe(),
      preview: (l) => this.player.setLoadout(l),
      previewStage: (i) => this.previewStage(i),
      rotate: (dx) => {
        this.previewSpin = dx * 0.6;
        this.previewYaw += dx * 0.011;
        this.previewIdle = 0;
      },
      purchased: () => this.celebrateUnlock(true),
      equipped: (id) => this.celebrateUnlock(false, id),
      achievements: () => (this.achievementSoundIn = 0.5),
      denied: () => this.audio.playGame('deny'),
    });
    this.trophies = new TrophiesPanel(uiRoot, this.profile);
    this.trophies.modal.root.addEventListener('transitionend', () => this.syncBadges());
    this.profile.subscribe((p) => {
      // Coins earned in a match are counted up when the menu comes back (enterMenu).
      if (this.flow === 'menu' || this.flow === 'wardrobe' || this.flow === 'loading') this.menu.coins.set(p.coins);
      this.syncBadges();
    });
    this.syncBadges();
    this.results = new ResultsScreen(uiRoot, {
      playAgain: () => void this.restart(),
      mainMenu: () => void this.returnToMenu(),
    });
    this.matchHud = new MatchHud(this.hud.root, this.hud.topCenter, this.hud.topRight, this.hud.underXp);
    this.matchHud.bindDashButton(this.input.dashButton);
    this.results.onCoinTick = () => this.audio.playGame('coin');
    // `?bots=N` (debug only) overrides the tier's opponent count; 0 runs a solo session for tests.
    const qBotsRaw = new URLSearchParams(location.search).get('bots');
    const qBots = qBotsRaw === null || qBotsRaw === '' ? NaN : Number(qBotsRaw);
    this.botCount = this.debug && Number.isInteger(qBots) && qBots >= 0 ? Math.min(12, qBots) : MATCH.bots[this.quality.tier];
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
    this.collectibles = new Collectibles(this.world.collisions, this.world.plan, MATCH.fruitBase + MATCH.fruitPerParticipant * 13);
    this.scene.add(this.collectibles.object);
    const tier = this.quality.tier;
    this.effects = new Effects(tier === 'low' ? 200 : tier === 'medium' ? 300 : 420);
    this.effects.onFirework = () => this.audio.playGame('firework');
    this.effects.density = tier === 'low' ? 0.55 : tier === 'medium' ? 0.8 : 1;
    this.effects.reduceMotion = this.settings.get().reduceMotion;
    this.scene.add(this.effects.object);

    this.loading.setProgress(0.84, 'Waking up the fruit friends');
    await this.player.build((i, n) => this.loading.setProgress(0.84 + (i / n) * 0.05, 'Waking up the fruit friends'));
    this.player.setLoadout(this.profile.get().equipped);
    this.scene.add(this.player.root);
    this.controller = new CharacterController(this.world.collisions, STAGES[0].collisionRadius);

    // Phase 4: rivals, power-ups and the Golden Crown.
    this.loading.setProgress(0.89, 'Inviting rival fruit');
    const rigs = tier === 'low' ? 1 : tier === 'medium' ? 2 : 3;
    this.botVisuals = new BotVisuals(12, rigs, tier !== 'low');
    this.botVisuals.nearDistance = tier === 'low' ? 11 : tier === 'medium' ? 14 : 17;
    await this.botVisuals.build((i, n) => this.loading.setProgress(0.89 + (i / n) * 0.04, 'Inviting rival fruit'));
    this.scene.add(this.botVisuals.object);
    this.powerups = new PowerUps(this.collectibles.points);
    this.scene.add(this.powerups.object);
    this.crown = new CrownObjective(this.world.crownAnchor);
    this.crown.arrival = CROWN.arrivalTime;
    this.scene.add(this.crown.object);
    this.playerP = createParticipant(0, 'You', true, '#fff4d6', null, this.controller, this.progression);
    this.match = new Match(this.playerP, 12, this.world.collisions, this.collectibles, this.powerups, this.crown);
    this.botStates = this.match.participants.slice(1).map((p) => ({
      id: p.id,
      stage: 0,
      visible: false,
      pop: 1,
      position: p.controller.position,
      heading: 0,
      anim: p.controller.anim,
      hero: false,
    }));
    this.evolution.onSwap = (to) => this.onEvolutionSwap(to);
    this.evolution.onEnd = () => this.onEvolutionEnd();
    this.resetSession('menu');

    this.gfx.setupPost(this.scene, this.cam.camera);
    this.resize();

    // Compile shaders up-front to avoid hitches on the first frames.
    this.loading.setProgress(0.94, 'Polishing');
    await new Promise((r) => requestAnimationFrame(r));
    this.tick(1 / 60);
    // Everything that appears later (crown, power-ups, effect rings) is shown for one compile
    // pass, so a single scene pass plus the staging pass cover every shader (Phase 6: was three).
    this.crown.object.visible = true;
    this.powerups.object.traverse((o) => (o.visible = true));
    this.effects.object.traverse((o) => (o.visible = true));
    this.releaseStaticGeometry();
    await this.gfx.renderer.compileAsync(this.scene, this.cam.camera);
    // Pre-compile the fruits that aren't on screen yet so evolving never hitches.
    const staging = new THREE.Group();
    const hidden = this.player.allRoots.filter((r) => !r.parent);
    staging.add(...hidden, ...this.botVisuals.allRigRoots);
    staging.position.copy(this.controller.position);
    staging.updateMatrixWorld(true);
    await this.gfx.renderer.compileAsync(staging, this.cam.camera, this.scene);
    staging.remove(...hidden, ...this.botVisuals.allRigRoots);
    this.crown.reset();
    this.powerups.reset(1, 0);
    this.effects.clear();
    this.gfx.render(this.scene, this.cam.camera);
    this.loading.setProgress(1, 'Ready');

    this.timer.connect(document);
    this.timer.reset();
    this.gfx.renderer.setAnimationLoop(() => this.frame());

    if (this.debug) {
      (window as unknown as { __kf: unknown }).__kf = { game: this, THREE, BotBrain };
      if (new URLSearchParams(location.search).has('holdloading')) {
        // Screenshot helper: keep the loading screen up until released.
        await new Promise<void>((r) => ((window as unknown as { __kfRelease: () => void }).__kfRelease = r));
      }
    }

    await new Promise((r) => window.setTimeout(r, 100));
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
    for (const s of FLOW_STATES) cls.toggle(`is-${s}`, s === state);
    this.input.setEnabled(state === 'playing');
    // Gameplay keys (Space) must never activate a UI button that still has focus.
    if (state === 'playing') (document.activeElement as HTMLElement | null)?.blur?.();
  }

  private enterMenu(): void {
    this.setFlow('menu');
    this.audio.duckMusic(false);
    this.audio.playMusic('menu');
    this.menu.coins.animateTo(this.profile.get().coins);
    this.camBlend = 0;
    this.menuWaveTimer = 0.9;
    this.player.setViewerFocus(true);
    this.hud.hide();
    this.menu.show();
  }

  private startPlay(): void {
    if (this.flow !== 'menu' || this.busy) return;
    this.trophies.modal.close();
    this.setFlow('starting');
    this.audio.playMusic('match');
    this.player.setViewerFocus(false);
    this.player.setEager(false);
    this.menu.hide();
    this.startT = 0;
    this.startJump = true;
    this.freshSession = true;
    this.beginMatch();
  }

  /** Start a fresh competitive match (bots placed, 3-2-1 countdown armed). */
  private beginMatch(): void {
    const q = new URLSearchParams(location.search).get('seed');
    const seed = this.debug && q ? Number(q) : (Math.random() * 1e9) | 0;
    this.match.start(seed, this.botCount);
    this.matchHud.reset();
    this.results.hide();
    this.botVisuals.reset();
    this.effects.clearShields();
    this.lastTick = -1;
    this.standingsIn = 0;
    for (const b of this.botStates) b.hero = false;
    this.rec = Game.emptyRecord();
    this.recKinds.clear();
  }

  private static emptyRecord(): MatchRecord {
    return { rank: 0, participants: 0, won: false, reason: 'timeout', xp: 0, fruit: 0, golden: 0, absorbs: 0, timesAbsorbed: 0, evolutions: 0, kingAt: -1, captures: 0, steals: 0, crownTime: 0, powerups: 0, powerupKinds: 0, duration: 0 };
  }

  /* ================================================================== */
  /* Phase 5: wardrobe & trophies                                        */
  /* ================================================================== */

  private openWardrobe(): void {
    if (this.flow !== 'menu' || this.busy) return;
    this.trophies.modal.close();
    this.menu.hide();
    this.setFlow('wardrobe');
    this.menuShot.mode = 'wardrobe';
    this.previewYaw = this.controller.heading;
    this.previewSpin = 0;
    this.previewIdle = 0;
    this.player.setViewerFocus(true);
    this.player.setEager(false);
    this.wardrobe.open();
  }

  private closeWardrobe(): void {
    if (this.flow !== 'wardrobe') return;
    this.wardrobe.close();
    this.player.setLoadout(this.profile.get().equipped);
    this.previewStage(0);
    this.menuShot.mode = 'menu';
    this.controller.heading = this.previewYaw;
    this.setFlow('menu');
    this.menuWaveTimer = 1.2;
    this.menu.show();
    this.menu.focusPlay();
    this.syncBadges();
  }

  private previewStage(i: number): void {
    if (i === this.player.stage) return;
    this.player.setStage(i, 0.6);
    this.menuShot.subjectScale = STAGES[i].scale;
    this.player.cheer(0.6);
  }

  private openTrophies(): void {
    if (this.flow !== 'menu' || this.busy) return;
    this.trophies.open();
    this.syncBadges();
  }

  private syncBadges(): void {
    const p = this.profile.get();
    this.menu.setBadges(p.unseen.items.length, p.unseen.achievements.length);
  }

  /** 3D + audio feedback for buying (big) or equipping (small) in the wardrobe. */
  private celebrateUnlock(bought: boolean, id?: string | null): void {
    const pos = this.controller.position;
    const scale = STAGES[this.player.stage].scale;
    if (bought) {
      this.audio.playGame('purchase');
      this.effects.confetti(pos, 1.1 * scale);
      this.effects.burst(pos, 0.9 * scale, '#ffc83d');
      this.player.cheer(1.5);
    } else {
      this.audio.playGame('equip');
      if (id && COSMETIC_BY_ID.get(id)) this.effects.burst(pos, 0.6 * scale, '#fff4d6');
      this.player.cheer(0.9);
    }
  }

  /** Debug/test: what the player avatar currently wears. */
  get debugLoadout(): Readonly<Loadout> {
    return this.player.currentLoadout;
  }

  /** After the camera arrives: show the HUD and run the 3-2-1 countdown. */
  private enterPlaying(): void {
    this.camBlend = 1;
    this.setFlow('countdown');
    // In a match the 3-2-1 countdown is the intro, so the area title card is skipped.
    this.hud.show(false);
    if (this.freshSession) this.hud.resetHints();
    this.freshSession = false;
  }

  pause(): void {
    if (this.flow !== 'playing' && this.flow !== 'countdown') return;
    this.flowBeforePause = this.flow;
    this.setFlow('paused');
    this.audio.duckMusic(true);
    this.hud.hide();
    this.pauseMenu.modal.open();
  }

  resume(): void {
    if (this.flow !== 'paused' || this.busy) return;
    this.settingsPanel.modal.close();
    this.pauseMenu.modal.close();
    this.timer.reset();
    this.setFlow(this.flowBeforePause);
    this.audio.duckMusic(false);
    this.hud.show(false);
  }

  async restart(): Promise<void> {
    if ((this.flow !== 'paused' && this.flow !== 'results') || this.busy) return;
    this.busy = true;
    this.pauseMenu.modal.close();
    this.results.hide();
    this.setFlow('transition');
    await this.veil.in();
    this.resetSession('play');
    this.beginMatch();
    this.audio.duckMusic(false);
    this.audio.playMusic('match');
    this.renderNow();
    this.freshSession = true;
    this.enterPlaying();
    await this.veil.out();
    this.busy = false;
  }

  async returnToMenu(): Promise<void> {
    if ((this.flow !== 'paused' && this.flow !== 'results') || this.busy) return;
    this.busy = true;
    this.pauseMenu.modal.close();
    this.results.hide();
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
    this.effects.clearShields();
    this.match.stop();
    resetParticipant(this.playerP);
    this.botVisuals.reset();
    this.powerups.reset(1, 0);
    this.matchHud.reset();
    this.player.root.visible = true;
    this.player.root.scale.setScalar(1);
    this.hud.resetFeedback();
    this.updateHud();
    this.player.resetPose();
    this.player.setViewerFocus(mode === 'menu');
    this.player.setEager(false);
    this.input.reset();
    this.input.hasMoved = false;
    this.cam.reset(0);
    this.camBlend = mode === 'menu' ? 0 : 1;
    this.menuShot.mode = 'menu';
    this.menuShot.subjectScale = 1;
    this.menuShot.snap();
    this.hud.resetHints();
    this.timer.reset();
  }

  private openSettings(): void {
    if (this.flow === 'paused') this.pauseMenu.modal.close();
    this.trophies.modal.close();
    this.settingsPanel.open();
  }

  private onSettingsClosed(): void {
    if (this.flow === 'paused') this.pauseMenu.modal.open();
    else if (this.flow === 'menu') this.menu.focusPlay();
  }

  private onBackKey(): void {
    if (this.trophies.modal.isOpen) return this.trophies.modal.close();
    if (this.settingsPanel.isOpen) return this.settingsPanel.close();
    if (this.flow === 'wardrobe') return this.closeWardrobe();
    if (this.settingsPanel.isOpen) return this.settingsPanel.close();
    if (this.flow === 'playing' || this.flow === 'countdown') this.pause();
    else if (this.flow === 'paused') this.resume();
  }

  private applySettings(s: Readonly<GameSettings>, changed: ReadonlyArray<keyof GameSettings>): void {
    this.input.sensitivity = s.sensitivity;
    this.input.invertY = s.invertY;
    this.cam.preferredDistance = CAMERA_DISTANCES[s.cameraDistance];
    if (changed.includes('cameraDistance') || changed.length === 0) this.cam.distance = this.cam.preferredDistance;
    this.cam.lookAheadScale = s.reduceMotion ? 0.35 : 1;
    this.cam.followScale = s.reduceMotion ? 0.5 : 1;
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

  /**
   * Adaptive resolution (Phase 6): over 2-second windows, if frames average slower than
   * ~45 fps the render resolution steps down (to 60% at most); after three smooth windows
   * (~58 fps or better) it steps back up. Only while the world is animating (not paused,
   * not loading, not in a hidden tab).
   */
  private adaptQuality(frameS: number): void {
    if (this.flow === 'loading' || this.flow === 'paused' || this.flow === 'transition' || frameS > 0.5) return;
    this.perfTime += frameS;
    this.perfFrames++;
    if (this.perfTime < 2) return;
    const avgMs = (this.perfTime / this.perfFrames) * 1000;
    this.perfTime = 0;
    this.perfFrames = 0;
    const scale = this.gfx.renderScale;
    if (avgMs > 22 && scale > 0.6) {
      this.perfGood = 0;
      this.gfx.setRenderScale(scale - 0.1);
      this.resize();
    } else if (avgMs < 17.5 && scale < 1) {
      if (++this.perfGood >= 3) {
        this.perfGood = 0;
        this.gfx.setRenderScale(scale + 0.1);
        this.resize();
      }
    } else this.perfGood = 0;
  }

  /**
   * Phase 6 memory: the garden's static geometry (terrain, paths, merged trees, bushes, rocks,
   * flowers, grass) never changes after it reaches the GPU, so its JavaScript copy is released
   * right after upload. Bounds are computed first (frustum culling needs them); attributes that
   * are ever updated (dynamic usage, instance matrices) are kept.
   */
  private releaseStaticGeometry(): void {
    const release = function (this: THREE.BufferAttribute): void {
      (this as unknown as { array: unknown }).array = null;
    };
    this.world.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (!g.boundingBox) g.computeBoundingBox();
      if ((m as THREE.InstancedMesh).isInstancedMesh) {
        const im = m as THREE.InstancedMesh;
        if (!im.boundingSphere) im.computeBoundingSphere();
        if (!im.boundingBox) im.computeBoundingBox();
      }
      for (const a of Object.values(g.attributes)) {
        const attr = a as THREE.BufferAttribute;
        if (!attr.isBufferAttribute || attr.usage !== THREE.StaticDrawUsage || (attr as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) continue;
        attr.onUpload(release);
      }
      if (g.index && g.index.usage === THREE.StaticDrawUsage) g.index.onUpload(release);
    });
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
    const rawDt = this.timer.getDelta();
    this.adaptQuality(this.debugFrameMs > 0 ? this.debugFrameMs / 1000 : rawDt);
    let dt = Math.min(rawDt, 1 / 20);
    if (this.debugTimeScale > 1) {
      // Simulation mode: several fixed steps per rendered frame.
      for (let i = 0; i < this.debugTimeScale - 1 && (this.flow === 'playing' || this.flow === 'countdown'); i++) this.tick(1 / 60);
      dt = 1 / 60;
    }
    this.tick(dt);
    this.gfx.render(this.scene, this.cam.camera);

    if (this.debug) {
      this.fpsFrames++;
      this.fpsTime += dt;
      if (this.fpsTime > 0.5) {
        const info = this.gfx.renderer.info.render;
        this.hud.setFps(
          `${(this.fpsFrames / this.fpsTime).toFixed(0)} fps · ${info.calls} calls · ${(info.triangles / 1000).toFixed(0)}k tris · ${this.quality.tier}${this.gfx.renderScale < 1 ? ` ×${this.gfx.renderScale.toFixed(1)}` : ''} · ${this.flow}`,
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
    // Movement is read in the camera's input frame, which holds still while a sideways/backward
    // direction is held so the auto-follow swing can't turn "back" into a circle.
    this.cam.updateInputFrame(dt, playing ? move.x : 0, playing ? move.y : 0);
    const f = this.cam.inputForward;
    const r = this.cam.inputRight;
    let jump = this.input.consumeJump();
    let dash = this.input.consumeDash();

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

    // Speed Boost applies to the player exactly as to bots.
    this.controller.speedScale = evo.speed * (this.match ? this.match.speedFactor(this.playerP) : 1);
    let ix = r.x * move.x + f.x * move.y;
    let iz = r.y * move.x + f.y * move.y;
    if (playing && this.debugIntent) {
      ix = this.debugIntent.x;
      iz = this.debugIntent.z;
    }
    if (playing && this.debugAutopilot) {
      const a = this.debugAutopilot.update(dt, this.botWorldView());
      ix = a.x;
      iz = a.z;
      jump ||= a.jump;
      dash ||= a.dash;
    }
    if (!this.playerP.alive || this.flow === 'countdown' || this.flow === 'results') {
      ix = iz = 0;
      jump = false;
    }
    // Dash: the same Match rule as the bots (cooldown, no dash while carrying the crown).
    if (playing && dash && this.match?.tryDash(this.playerP, ix, iz)) {
      this.controller.speedScale = evo.speed * this.match.speedFactor(this.playerP);
    }
    this.controller.update(dt, { x: ix, z: iz, jump });
    // Auto-follow: the camera eases round behind the direction the fruit is running, so the way
    // ahead stays in view even when running back toward the camera.
    if (playing && this.playerP.alive) this.cam.follow(dt, this.controller.velocity, 6);
    if (playing && this.input.hasMoved) this.hud.hideHints();

    if (this.flow === 'wardrobe') {
      // Drag to spin with a little inertia; after a few idle seconds, turn back to face the camera.
      this.previewIdle += dt;
      this.previewSpin = damp(this.previewSpin, 0, 4, dt);
      this.previewYaw += this.previewSpin * dt * 0.02;
      if (this.previewIdle > 3.5) this.previewYaw = dampAngle(this.previewYaw, Math.round(this.previewYaw / (Math.PI * 2)) * Math.PI * 2, 2.2, dt);
      this.controller.heading = this.previewYaw;
      this.wardrobe.update(dt);
    }
    if (this.achievementSoundIn >= 0) {
      this.achievementSoundIn -= dt;
      if (this.achievementSoundIn < 0) this.audio.playGame('achievement');
    }
    if (this.flow === 'results') {
      this.results.update(dt);
      // Keep the fireworks behind the winner as the results camera orbits.
      const w = this.match.result ? this.match.participants[this.match.result.winner].controller.position : null;
      if (w) this.effects.fireworksAway.set(w.x - this.cam.camera.position.x, 0, w.z - this.cam.camera.position.z).normalize();
    }
    if (this.flow === 'menu') this.menu.coins.update(dt);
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
    this.player.root.visible = this.playerP.pop > 0.01;
    this.player.root.scale.setScalar(Math.max(0.001, this.playerP.pop));
    if (evo.reveal >= 0) this.player.setReveal(easeOutBack(evo.reveal));
    this.player.update(dt, this.controller.anim);
    globalUniforms.uPlayerPos.value.copy(pos);

    this.updateGameplay(dt, time, playing);

    this.world.update(dt, time, pos);
    if (this.flow === 'results' && this.match.result) {
      // Results: slowly orbit the winner, with a flatter, more cinematic angle (sky in frame
      // for the fireworks).
      const w = this.match.participants[this.match.result.winner];
      this.cam.yaw += dt * 0.22;
      this.cam.pitch = damp(this.cam.pitch, 0.18, 1.2, dt);
      this.cam.update(dt, w.controller.position, this.tmpZero);
    } else this.cam.update(dt, pos, this.controller.velocity);
    this.applyCameraBlend(time, dt);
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

  /**
   * Match, collectibles, power-ups, crown, evolution triggers, bot rendering, effects and HUD
   * (runs every tick, on game time; nothing here runs while paused).
   */
  private updateGameplay(dt: number, time: number, playing: boolean): void {
    const pos = this.controller.position;
    const inMatch = this.flow === 'countdown' || this.flow === 'playing';
    if (inMatch && this.match.state !== 'idle') {
      const events = this.match.update(dt, time);
      for (const ev of events) this.onMatchEvent(ev);
    } else if (this.flow !== 'results') {
      // Menu / camera fly-in: fruit and power-ups keep floating, nobody collects.
      this.collectibles.update(dt, time, [], pos, false);
      this.powerups.update(dt, time, [], pos, false);
    }

    // The player's evolution: one at a time; a pending one starts when the previous finishes.
    if (playing && !this.evolution.active && this.progression.pendingStage >= 0 && this.playerP.alive) {
      this.evolution.start(this.progression.stage, this.progression.pendingStage, this.settings.get().reduceMotion);
    }

    const stage = STAGES[this.player.stage];
    const size = stage.scale;
    const evo = this.evolution.frame;
    if (this.evolution.active) {
      this.effects.setGlow(pos, 0.75 * size, 1.45 * size, evo.glow * 0.8);
      if (evo.charge > 0) this.effects.charge(pos, 0.7 * size, evo.charge, dt);
    }
    if (this.player.stage === MAX_STAGE && this.playerP.alive && (playing || this.flow === 'starting')) this.effects.royalMotes(pos, 0.8 * size, dt);
    this.collectibles.forEachGolden((p, lift) => this.effects.goldenGlint(p, lift));

    // Crown: follow its holder.
    const holder = this.crown.state === 'held' ? this.match.participants[this.crown.holder] : null;
    this.crown.update(dt, time, holder ? holder.controller.position : null, holder ? 1.45 * STAGES[holder.progression.stage].scale : 0);
    if (this.crown.state !== 'inactive' && this.match.crownLandsIn <= 0) this.effects.crownSparkles(this.crown.position, holder ? 0.55 : 0.7, dt);
    this.pondAmbience(dt);

    // Bots, shields and power-up trails.
    this.updateBots(dt, time);
    this.effects.update(dt);
    this.hud.update(dt);
    // Touch layouts: match tips wait until the control hints have gone (they share the space).
    this.matchHud.update(dt, this.input.dashButton !== null && this.hud.hintsShowing);
    if (this.match.state !== 'idle') this.updateMatchHud(dt);
  }

  /** Occasional ripples and a fish-jump splash on the pond when the camera is near it. */
  private pondAmbience(dt: number): void {
    const cam = this.cam.camera.position;
    if (Math.hypot(cam.x + 25.5, cam.z + 14) > 46) return;
    this.rippleIn -= dt;
    this.splashIn -= dt;
    if (this.rippleIn > 0 && this.splashIn > 0) return;
    // A random point well inside the water, away from the bridge deck.
    let x = 0;
    let z = 0;
    for (let i = 0; i < 12; i++) {
      x = -25.5 + (Math.random() - 0.5) * 18;
      z = -14 + (Math.random() - 0.5) * 34;
      if (pondSDF(x, z) < -1.2 && Math.abs(z + 14) > 2.4) break;
      x = NaN;
    }
    if (Number.isNaN(x)) return;
    const p = this.tmpVec.set(x, WORLD.waterLevel + 0.03, z);
    if (this.rippleIn <= 0) {
      this.effects.ripple(p, 0.9 + Math.random() * 0.8);
      this.rippleIn = 1.4 + Math.random() * 2;
    } else {
      this.effects.splash(p);
      this.splashIn = 8 + Math.random() * 7;
    }
  }

  private updateBots(dt: number, time: number): void {
    const camPos = this.cam.camera.position;
    const ps = this.match.participants;
    for (const b of this.botStates) {
      const p = ps[b.id];
      const inMatch = p.id <= this.match.botCount && this.match.state !== 'idle';
      b.visible = inMatch && p.pop > 0.01;
      b.stage = p.progression.stage;
      b.pop = p.pop;
      b.heading = p.controller.heading;
      b.hero = this.flow === 'results' && this.match.result?.winner === p.id;
    }
    this.botVisuals.update(dt, time, camPos, this.botStates);
    // Shields / spawn protection bubbles and power-up trails, for everyone in the match.
    for (const p of this.match.state === 'idle' ? [] : this.match.active) {
      const st = STAGES[p.progression.stage];
      const r = st.collisionRadius * 1.25 + 0.15;
      const h = 1.45 * st.scale;
      const mode = !p.alive ? null : p.power.shield > 0 ? 'shield' : p.protectedFor > 0 ? 'protect' : null;
      this.effects.setShield(p.id, p.controller.position, r, h, mode, time);
      if (!p.alive || this.flow !== 'playing') continue;
      const near = p.isPlayer || p.controller.position.distanceTo(camPos) < 30;
      if (!near) continue;
      if (p.power.speed > 0) this.effects.powerTrail(p.id, p.controller.position, h, 'speed', p.controller.anim.speedNorm > 0.3, dt);
      if (p.power.double > 0) this.effects.powerTrail(p.id + 100, p.controller.position, h, 'double', true, dt);
      if (p.power.magnet > 0) this.effects.magnetField(p.id, p.controller.position, 2.6 + st.scale, dt);
    }
    if (this.match.state === 'idle') this.effects.clearShields();
  }

  private botWorldView() {
    return {
      now: this.match.elapsed,
      participants: this.match.participants,
      collectibles: this.collectibles,
      powerups: this.powerups.list(),
      crown: { state: this.crown.state, holder: this.crown.holder, x: this.crown.home.x, z: this.crown.home.z },
      collisions: this.world.collisions,
    };
  }

  /** Screen position of a world point (CSS px); `z > 1` means behind the camera. */
  private toScreen(v: THREE.Vector3): { x: number; y: number; behind: boolean } {
    const p = this.tmpVec.copy(v).project(this.cam.camera);
    return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight, behind: p.z > 1 };
  }

  private onMatchEvent(ev: MatchEvent): void {
    const ps = this.match.participants;
    const me = this.playerP;
    const camPos = this.cam.camera.position;
    switch (ev.type) {
      case 'go':
        this.setFlow('playing');
        this.audio.playGame('go');
        this.matchHud.tipOnce('grow', 'Collect fruit to grow. Bigger fruit can absorb smaller ones, so watch the rings!');
        break;
      case 'collect': {
        const p = ps[ev.who];
        if (p.isPlayer && ev.kind === 'golden') this.rec.golden++;
        if (p.isPlayer) this.onCollect(ev.kind, ev.pos, ev.xp);
        else {
          this.botVisuals.cheer(p.id, 0.6);
          if (ev.pos.distanceTo(camPos) < 28) this.effects.collect(ev.pos, COLLECTIBLES[ev.kind].color, ev.kind === 'golden');
        }
        if (p.isPlayer) this.updateHud();
        break;
      }
      case 'evolve': {
        const p = ps[ev.who];
        const st = STAGES[ev.stage];
        if (p.controller.position.distanceTo(camPos) < 40) this.effects.burst(p.controller.position, 0.7 * st.scale, st.color);
        if (ev.stage === MAX_STAGE) this.matchHud.showToast(`<b>${p.name}</b> became <b>King Watermelon</b>!`, 'gold');
        break;
      }
      case 'absorb': {
        const a = ps[ev.attacker];
        const v = ps[ev.victim];
        const color = STAGES[v.progression.stage].color;
        this.effects.absorbBurst(ev.pos, color, 0.7 * STAGES[v.progression.stage].scale);
        if (a.isPlayer) {
          this.audio.playGame('absorb');
          this.player.cheer(1.3);
          this.matchHud.showToast(`You absorbed <b>${v.name}</b>! <span class="plus">+${ev.reward} XP</span>`, 'green');
          const sp = this.toScreen(ev.pos);
          if (!sp.behind) this.hud.floatXp(sp.x, sp.y, ev.reward, '#8dd94a', true);
          this.updateHud();
        } else if (v.isPlayer) {
          this.audio.playGame('absorbed');
          this.matchHud.showToast(`<b>${a.name}</b> absorbed you! <span class="minus">−${ev.lost} XP</span> · respawning…`, 'red', 3);
          this.updateHud();
        } else {
          this.botVisuals.cheer(a.id, 1.2);
          if (ev.pos.distanceTo(camPos) < 25) this.audio.playGame('absorb');
        }
        break;
      }
      case 'respawn':
        if (ps[ev.who].isPlayer) {
          this.cam.reset(this.cam.yaw);
          this.player.resetPose();
          this.matchHud.showToast('Back in the garden. You are protected for a moment.', 'cream');
        }
        break;
      case 'powerup': {
        const p = ps[ev.who];
        const cfg = POWERUPS[ev.kind];
        if (p.isPlayer || ev.pos.distanceTo(camPos) < 28) this.effects.collect(ev.pos, cfg.color, true);
        if (p.isPlayer) {
          this.recKinds.add(ev.kind);
          this.audio.playGame('powerup');
          this.matchHud.showToast(`<b>${cfg.name}</b>${ev.refreshed ? ' refreshed' : '!'}`, 'cream', 1.8);
          this.matchHud.tipOnce(`pu-${ev.kind}`, cfg.tip);
          this.player.cheer(1);
        }
        break;
      }
      case 'powerupEnd':
        break;
      case 'dash': {
        const p = ps[ev.who];
        if (p.isPlayer || ev.pos.distanceTo(camPos) < 30) {
          const color = p.isPlayer ? STAGES[p.progression.stage].color : p.color;
          this.effects.dash(ev.pos, ev.dirX, ev.dirZ, p.controller.radius, color);
        }
        if (p.isPlayer) this.audio.playGame('dash');
        break;
      }
      case 'crownSpawn':
        this.audio.playGame('crownSpawn');
        this.audio.playMusic('crown');
        this.matchHud.showToast(`The <b>Golden Crown</b> is descending on the Royal Platform! It lands in ${CROWN.arrivalTime} seconds.`, 'gold', 3.6);
        this.matchHud.tipOnce('crown', 'Only King Watermelons can claim the Golden Crown. Hold it for 20 seconds to win!');
        break;
      case 'crownCapture': {
        const p = ps[ev.who];
        if (p.isPlayer) this.rec.captures++;
        this.audio.playGame('crownCapture');
        this.effects.burst(p.controller.position, 0.9 * STAGES[MAX_STAGE].scale, '#ffc83d');
        this.matchHud.showToast(p.isPlayer ? 'You claimed the <b>Golden Crown</b>! Keep it for 20 seconds!' : `<b>${p.name}</b> claimed the Golden Crown!`, 'gold', 3);
        if (!p.isPlayer && me.progression.stage === MAX_STAGE) this.matchHud.tipOnce('steal', 'Stay pressed against the crown holder to steal the crown.');
        break;
      }
      case 'crownSteal': {
        const to = ps[ev.to];
        const from = ps[ev.from];
        if (to.isPlayer) this.rec.steals++;
        this.audio.playGame(from.isPlayer ? 'crownLost' : 'crownSteal');
        this.effects.burst(to.controller.position, 0.9 * STAGES[MAX_STAGE].scale, '#ffc83d');
        this.matchHud.showToast(to.isPlayer ? 'You stole the <b>Golden Crown</b>!' : from.isPlayer ? `<b>${to.name}</b> stole your crown!` : `<b>${to.name}</b> stole the crown from <b>${from.name}</b>!`, to.isPlayer ? 'green' : from.isPlayer ? 'red' : 'gold', 2.6);
        break;
      }
      case 'crownReturn':
        this.matchHud.showToast('The Golden Crown returned to the Royal Platform.', 'gold');
        break;
      case 'end':
        this.onMatchEnd();
        break;
    }
  }

  private onMatchEnd(): void {
    const r = this.match.result!;
    this.setFlow('results');
    this.evolution.cancel();
    this.effects.setGlow(this.controller.position, 1, 1, 0);
    // The ranking decides (a crown victory already puts the defender first).
    const won = r.standings[0].id === this.playerP.id;
    this.audio.playGame(won ? 'victory' : 'defeat');
    this.audio.musicSting(won ? 'victory' : 'defeat');
    const w = this.match.participants[r.winner];
    this.effects.confetti(w.controller.position, 1.2 * STAGES[w.progression.stage].scale);
    // The player's victory gets a fireworks show around the winner.
    if (won) this.effects.fireworks(w.controller.position, STAGES[w.progression.stage].scale, this.settings.get().reduceMotion ? 4 : 8);
    this.cam.reset(this.cam.yaw);
    this.matchHud.setMeter(null, 0);
    // Phase 5: commit this match to the profile exactly once (coins, stats, bests, achievements).
    const me = r.standings.find((s) => s.id === this.playerP.id)!;
    const st = this.playerP.stats;
    const rec: MatchRecord = {
      ...this.rec,
      rank: me.rank,
      participants: r.standings.length,
      won,
      reason: r.reason,
      xp: me.xp,
      fruit: st.collected,
      absorbs: st.absorbed,
      timesAbsorbed: st.timesAbsorbed,
      kingAt: st.kingAt,
      crownTime: st.crownTime,
      powerups: st.powerups,
      powerupKinds: this.recKinds.size,
      duration: r.duration,
    };
    const rewards = this.profile.commitMatch(rec);
    if (rewards.achievements.length) this.achievementSoundIn = 1.6;
    this.results.show(r, this.playerP.id, rewards);
  }

  /** Per-frame HUD data: clock, crown, standings, power-ups, name tags, meters, arrow. */
  private updateMatchHud(dt: number): void {
    const m = this.match;
    const me = this.playerP;
    const ps = m.active;
    this.matchHud.setClock(m.state === 'countdown' ? MATCH.duration : m.remaining, true);
    this.matchHud.setCountdown(m.state === 'countdown' ? m.countdown : this.flow === 'playing' && m.elapsed < 0.8 ? 0 : -1, (m.state === 'countdown' && this.flow === 'countdown') || (this.flow === 'playing' && m.elapsed < 0.8));
    if (m.state === 'countdown' && this.flow === 'countdown') {
      const n = Math.ceil(m.countdown);
      if (n !== this.lastTick) {
        this.lastTick = n;
        this.audio.playGame('countdown');
      }
    }
    this.matchHud.setPowers(me.power);
    this.matchHud.setDash(1 - me.dashCooldown / DASH.cooldown, me.dash > 0, this.crown.state === 'held' && this.crown.holder === me.id);

    // Crown objective.
    const c = this.crown;
    const lands = this.match.crownLandsIn;
    if (c.state === 'idle' && lands > 0) this.matchHud.setObjective(`The Golden Crown lands in ${Math.ceil(lands)}s · Kings only`, 1 - lands / CROWN.arrivalTime, lands, 'spawn');
    else if (c.state === 'idle') this.matchHud.setObjective('Claim the Golden Crown on the Royal Platform · Kings only', -1, 0, 'spawn');
    else if (c.state === 'held') {
      const h = m.participants[c.holder];
      const left = CROWN.defenseTime - c.defense;
      this.matchHud.setObjective(h.isPlayer ? 'Defend the crown!' : `${h.name} has the crown`, c.defense / CROWN.defenseTime, left, h.isPlayer ? 'mine' : 'held');
      const tick = Math.ceil(left);
      if (left <= 5 && tick !== this.lastTick && this.flow === 'playing') {
        this.lastTick = tick;
        this.audio.playGame('defenseTick');
      }
    } else this.matchHud.setObjective('', -1, 0, 'idle');

    // Standings (a few times per second).
    this.standingsIn -= dt;
    if (this.standingsIn <= 0) {
      this.standingsIn = 0.3;
      // Keep the crown arrow below the timer and crown objective (measured a few times per
      // second, not per frame).
      this.arrowTop = this.hud.topCenter.getBoundingClientRect().bottom;
      const st = m.standings();
      const mine = st.find((s) => s.isPlayer)!;
      const top = st.slice(0, 5);
      if (!top.some((s) => s.isPlayer)) top.push(mine);
      this.matchHud.setStandings(
        mine.rank,
        st.length,
        top.map((s) => ({
          name: s.isPlayer ? 'You' : s.name,
          score: s.xp,
          isPlayer: s.isPlayer,
          stage: s.stage,
          rank: s.rank,
          color: m.participants[s.id].color,
          crown: c.state === 'held' && c.holder === s.id,
        })),
      );
    }

    // Name tags with danger / prey colours, and absorb / steal progress.
    const camPos = this.cam.camera.position;
    this.tags.length = 0;
    const now = m.elapsed;
    for (const p of ps) {
      if (p.isPlayer) continue;
      const st = STAGES[p.progression.stage];
      const head = this.tmpTarget.copy(p.controller.position);
      head.y += 1.5 * st.scale + 0.25;
      const dist = head.distanceTo(camPos);
      const sp = this.toScreen(head);
      const onScreen = !sp.behind && sp.x > -40 && sp.x < window.innerWidth + 40 && sp.y > -20 && sp.y < window.innerHeight + 40;
      const gap = p.progression.stage - me.progression.stage;
      const relation = gap >= ABSORB.minStageGap ? 'danger' : -gap >= ABSORB.minStageGap ? 'prey' : 'equal';
      let progress = 0;
      if (me.absorbBy === p.id) progress = me.absorbProgress;
      else if (p.absorbBy === me.id) progress = p.absorbProgress;
      else if (c.state === 'held' && c.holder === me.id) progress = p.stealProgress;
      this.tags.push({
        id: p.id,
        name: p.name,
        x: sp.x,
        y: sp.y,
        visible: p.alive && onScreen && dist < 46 && this.flow !== 'results',
        relation,
        stage: p.progression.stage,
        color: p.color,
        crown: c.state === 'held' && c.holder === p.id,
        progress,
        dist,
      });
    }
    this.matchHud.setTags(this.tags);

    // Player meters and contextual tips.
    const thief = c.state === 'held' && c.holder === me.id ? ps.reduce<Participant | null>((best, p) => (p.stealProgress > (best?.stealProgress ?? 0) ? p : best), null) : null;
    if (me.absorbBy >= 0 && me.absorbProgress > 0) {
      const dashHint = this.match.canDash(me) ? ` · ${this.input.dashButton ? 'Tap Dash' : 'Shift to dash'}!` : '';
      this.matchHud.setMeter('danger', me.absorbProgress, `Escape! ${m.participants[me.absorbBy].name} is absorbing you${dashHint}`);
    }
    else if (thief) this.matchHud.setMeter('danger', thief.stealProgress, `Hold on! ${thief.name} is stealing your crown`);
    else if (c.state === 'held' && me.stealProgress > 0) this.matchHud.setMeter('steal', me.stealProgress, 'Stealing the crown…');
    else {
      const prey = ps.find((p) => p.absorbBy === me.id && p.absorbProgress > 0);
      if (prey) this.matchHud.setMeter('absorb', prey.absorbProgress, `Absorbing ${prey.name}…`);
      else this.matchHud.setMeter(null, 0);
    }
    if (this.flow === 'playing') {
      for (const p of ps) {
        if (p.isPlayer || !p.alive) continue;
        const d = p.controller.position.distanceTo(me.controller.position);
        if (d > 11) continue;
        if (canAbsorb(p, me, now, ABSORB.minStageGap)) this.matchHud.tipOnce('danger', `Red names are bigger than you and can absorb you. Run, ${this.input.dashButton ? 'tap Dash' : 'press Shift to dash'} (nobody can absorb you mid-dash), or grab a Golden Shield!`);
        else if (canAbsorb(me, p, now, ABSORB.minStageGap)) this.matchHud.tipOnce('prey', 'Green names are smaller: stay pressed against them to absorb them for bonus XP.');
      }
      if (me.progression.stage === MAX_STAGE && c.state === 'idle') this.matchHud.tipOnce('claim', 'You are a King! Walk onto the Royal Platform to claim the Golden Crown.');
    }

    // Off-screen arrow toward the crown (or its holder).
    let target: THREE.Vector3 | null = null;
    if (c.state === 'idle') target = c.position;
    else if (c.state === 'held' && c.holder !== me.id) target = c.position;
    if (target && this.flow === 'playing') {
      const sp = this.toScreen(target);
      const W = window.innerWidth;
      const H = window.innerHeight;
      const margin = 56;
      const top = Math.min(H * 0.5 - 40, Math.max(margin * 1.6, this.arrowTop + 34));
      const bottom = H - margin * 1.6;
      // On screen (even behind the top HUD, where its beam still shows): no arrow needed.
      const inside = !sp.behind && sp.x > 0 && sp.x < W && sp.y > 0 && sp.y < H - margin;
      if (inside) this.matchHud.setArrow(false);
      else {
        // Ray from the centre of the free area to the target, clamped to that area's edge.
        const cx = W / 2;
        const cy = (top + bottom) / 2;
        let dx = sp.x - cx;
        let dy = sp.y - cy;
        if (sp.behind) {
          dx = -dx;
          dy = -dy;
        }
        const a = Math.atan2(dy, dx);
        const k = Math.min((W / 2 - margin) / Math.abs(Math.cos(a) || 1e-3), ((bottom - top) / 2) / Math.abs(Math.sin(a) || 1e-3));
        this.matchHud.setArrow(true, cx + Math.cos(a) * k, cy + Math.sin(a) * k, a + Math.PI / 2);
      }
    } else this.matchHud.setArrow(false);
  }

  private onCollect(kind: CollectibleKind, at: THREE.Vector3, xp: number): void {
    const golden = kind === 'golden';
    const cfg = COLLECTIBLES[kind];
    this.effects.collect(at, cfg.color, golden);
    if (golden) this.audio.playGame('golden');
    else this.audio.collect(['cherry', 'strawberry', 'orange', 'mango', 'pineapple'].indexOf(kind));
    this.player.cheer(golden ? 1.4 : 0.8);
    // Floating "+XP" above the pickup, in screen space.
    const v = this.tmpVec.copy(at).setY(at.y + 0.4).project(this.cam.camera);
    if (v.z < 1) this.hud.floatXp(((v.x + 1) / 2) * window.innerWidth, ((1 - v.y) / 2) * window.innerHeight, xp, this.playerP.power.double > 0 ? '#a259f0' : cfg.color, golden);
  }

  private onEvolutionSwap(to: number): void {
    const king = to === MAX_STAGE;
    if (this.match.state === 'active') this.rec.evolutions++;
    this.progression.stage = to;
    this.player.setStage(to, 0.55);
    if (king) this.player.setReveal(0);
    this.applyStage(to, false);
    const st = STAGES[to];
    const pos = this.controller.position;
    this.effects.burst(pos, 0.7 * st.scale, st.color);
    this.effects.pillar(pos, 0.9 * st.scale, 3 * st.scale, st.color);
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

  /** Debug/test: set any participant's stage (0 = player uses `debugSetStage`). */
  debugParticipantStage(id: number, stage: number): void {
    if (id === 0) return this.debugSetStage(stage);
    const p = this.match.participants[id];
    p.progression.xp = Math.max(p.progression.xp, STAGES[stage].xp);
    p.progression.stage = stage;
    this.match.applyStage(p);
  }

  /** Debug/test: put a bot somewhere, optionally without spawn protection. */
  debugPlaceBot(id: number, x: number, z: number, heading = 0, protect = false): void {
    const p = this.match.participants[id];
    p.controller.spawn(new THREE.Vector3(x, 0, z), heading);
    p.alive = true;
    p.pop = 1;
    p.protectedFor = protect ? ABSORB.spawnProtection : 0;
  }

  /** Debug/test: land the descending crown immediately. */
  debugLandCrown(): void {
    if (this.crown.state === 'inactive') this.crown.activate(this.match.elapsed);
    this.crown.appearedAt = this.match.elapsed - CROWN.arrivalTime - 0.01;
    this.crown.finishArrival();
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
  private applyCameraBlend(time: number, dt: number): void {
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
    this.menuShot.update(time, this.controller.position, w / h, dt);
    const e = this.camBlend;
    camera.position.lerpVectors(this.menuShot.position, camera.position, e);
    this.tmpTarget.lerpVectors(this.menuShot.target, this.cam.target, e);
    camera.lookAt(this.tmpTarget);
    const k = 1 - e;
    camera.setViewOffset(w, h, -this.menuShot.offsetX * w * k, -this.menuShot.offsetY * h * k, w, h);
    this.viewOffsetActive = true;
  }
}
