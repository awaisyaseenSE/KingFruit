import { glyph, nextId, trophyArt, wardrobeArt } from './art/icons';
import { fruitPortraitSvg } from './art/FruitPortraits';
import { royalTitleSvg } from './art/Logo';
import { button, fromHtml, h, iconButton } from './dom';
import { Modal } from './Modal';
import { FruitBadge, XpBar } from './components';
import type { FruitId } from '../characters/fruits';

/* ==================================================================== */
/* Pause menu                                                            */
/* ==================================================================== */

export interface PauseActions {
  resume(): void;
  restart(): void;
  settings(): void;
  mainMenu(): void;
}

/** Pause menu: Resume, Restart, Settings, Main Menu. */
export class PauseMenu {
  readonly modal: Modal;

  constructor(host: HTMLElement, actions: PauseActions) {
    this.modal = new Modal(host, { title: 'Paused', className: 'pause', ribbon: 'forest' });
    this.modal.onDismiss = () => actions.resume();
    const resume = button({ label: 'Resume', icon: 'play', variant: 'green', size: 'lg', onClick: () => actions.resume() });
    resume.dataset.autofocus = '';
    this.modal.body.append(
      h(
        'div',
        'pause__buttons',
        resume,
        button({ label: 'Restart', icon: 'restart', variant: 'gold', size: 'lg', onClick: () => actions.restart() }),
        button({ label: 'Settings', icon: 'gear', variant: 'cream', size: 'lg', sound: 'open', onClick: () => actions.settings() }),
        button({ label: 'Main Menu', icon: 'home', variant: 'cream', size: 'lg', onClick: () => actions.mainMenu() }),
      ),
    );
    this.modal.footer.remove();
  }
}

/* ==================================================================== */
/* Coming soon                                                           */
/* ==================================================================== */

const FEATURES = {
  wardrobe: {
    title: 'Wardrobe',
    art: wardrobeArt,
    heading: 'Dress up your fruit',
    text: 'Hats, trails and crown styles for every fruit are on the way. They will be cosmetic only and never affect gameplay.',
  },
  achievements: {
    title: 'Trophies',
    art: trophyArt,
    heading: 'Trophies are coming',
    text: 'Trophies will celebrate your best moments once matches, evolutions and the Golden Crown arrive.',
  },
} as const;

export type ComingSoonFeature = keyof typeof FEATURES;

/** Honest placeholder for features that belong to later phases. */
export class ComingSoonPanel {
  readonly modal: Modal;
  private readonly art: HTMLDivElement;
  private readonly heading: HTMLHeadingElement;
  private readonly text: HTMLParagraphElement;

  constructor(host: HTMLElement) {
    this.modal = new Modal(host, { title: 'Coming Soon', className: 'soon', ribbon: 'cherry' });
    this.modal.onDismiss = () => this.modal.close();
    this.art = h('div', 'soon__art');
    this.heading = h('h3', 'soon__heading');
    this.text = h('p', 'soon__text');
    const stamp = h('div', 'soon__stamp', fromHtml(glyph('lock')), 'Coming in a future update');
    this.modal.body.append(h('div', 'soon__medal', this.art), this.heading, this.text, stamp);
    this.modal.footer.append(button({ label: 'Got it', variant: 'green', size: 'md', sound: 'close', onClick: () => this.modal.close() }));
  }

  open(feature: ComingSoonFeature): void {
    const f = FEATURES[feature];
    this.modal.setTitle(f.title);
    this.art.innerHTML = f.art();
    this.heading.textContent = f.heading;
    this.text.textContent = f.text;
    this.modal.open();
  }
}

/* ==================================================================== */
/* Gameplay HUD                                                          */
/* ==================================================================== */

/** Data the HUD shows; set by the game from real progression state. */
export interface HudProgress {
  fruit: FruitId;
  name: string;
  stage: number;
  stages: number;
  xp: number;
  from: number;
  to: number;
  fraction: number;
  max: boolean;
  next: FruitId | null;
  nextName: string;
  collected: number;
}

interface FloatText {
  el: HTMLDivElement;
  life: number;
}

/**
 * Gameplay HUD. Top-left: current fruit, evolution level and XP bar with the next fruit.
 * Top-right: fruits collected and the pause button. Also the floating "+XP" labels, the
 * evolution banner and the King Fruit celebration. All timers run on game time (`update`),
 * so they freeze with the game when it is paused. The centre of the screen stays clear.
 */
export class GameHud {
  readonly root: HTMLDivElement;
  readonly fruit: FruitBadge;
  readonly xp: XpBar;
  private readonly count: HTMLSpanElement;
  private readonly countPill: HTMLDivElement;
  private readonly hints: HTMLDivElement;
  private readonly areaTitle: HTMLDivElement;
  private readonly fps: HTMLDivElement | null = null;
  private readonly floats: FloatText[] = [];
  private floatCursor = 0;
  private readonly banner: HTMLDivElement;
  private readonly bannerPortrait: HTMLDivElement;
  private readonly bannerName: HTMLDivElement;
  private readonly bannerStage: HTMLDivElement;
  private bannerLife = 0;
  private readonly royal: HTMLDivElement;
  private royalLife = 0;
  private hintsHidden = false;
  private hintTimer = 0;
  private titleTimers: number[] = [];
  private lastCollected = -1;
  /** Layout slots for the competitive HUD (Phase 4). */
  readonly topCenter: HTMLDivElement;
  readonly topRight: HTMLDivElement;
  readonly underXp: HTMLDivElement;

  constructor(host: HTMLElement, touch: boolean, debug: boolean, onPause: () => void) {
    this.root = h('div', 'hud');
    this.fruit = new FruitBadge('cherry', 'Cherry');
    this.xp = new XpBar();
    const pause = iconButton({
      icon: 'pause',
      variant: 'cream',
      size: 'md',
      ariaLabel: 'Pause',
      className: 'hud__pause',
      sound: 'open',
      onClick: () => onPause(),
    });
    this.count = h('span', 'hud__count-value', '0');
    this.countPill = h('div', 'hud__count', fromHtml(`<span class="hud__count-icon">${basketArt()}</span>`), this.count);
    this.countPill.setAttribute('aria-label', 'Fruits collected');

    this.hints = h('div', touch ? 'hints hints--touch' : 'hints');
    this.hints.innerHTML = touch
      ? `<span class="hint"><b>Left thumb</b> move</span><span class="hint"><b>Hop</b> jump</span><span class="hint"><b>Drag right</b> look</span>`
      : `<span class="hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span><span class="hint"><kbd class="wide">Space</kbd> hop</span><span class="hint"><kbd class="wide">Shift</kbd> dash</span><span class="hint"><b>Drag</b> / <kbd>Q</kbd><kbd>E</kbd> look</span><span class="hint"><kbd class="wide">Esc</kbd> pause</span>`;

    this.areaTitle = h('div', 'area-title');
    this.areaTitle.innerHTML = `<div class="area-title__rule"></div><div class="area-title__name">Fruit Paradise</div><div class="area-title__sub">Collect fruit to grow into the King!</div>`;

    // Floating "+XP" labels (pooled).
    const floatLayer = h('div', 'xp-floats');
    for (let i = 0; i < 10; i++) {
      const el = h('div', 'xp-float');
      floatLayer.append(el);
      this.floats.push({ el, life: 0 });
    }

    // Evolution banner.
    this.bannerPortrait = h('div', 'evo-banner__portrait');
    this.bannerName = h('div', 'evo-banner__name');
    this.bannerStage = h('div', 'evo-banner__stage');
    this.banner = h(
      'div',
      'evo-banner',
      h('div', 'evo-banner__ribbon', 'Evolved!'),
      h('div', 'evo-banner__card', this.bannerPortrait, h('div', 'evo-banner__text', this.bannerName, this.bannerStage)),
    );

    // King Fruit celebration.
    this.royal = h('div', 'royal-celebration');
    this.royal.innerHTML = `<div class="royal-celebration__rays"></div><div class="royal-celebration__title">${royalTitleSvg('KING FRUIT!')}</div><div class="royal-celebration__sub">You became King Watermelon! Keep exploring and collecting.</div>`;

    this.underXp = h('div', 'hud__under-xp');
    const left = h('div', 'hud__left', this.fruit.el, this.xp.el, this.underXp);
    this.topCenter = h('div', 'hud__center');
    this.topRight = h('div', 'hud__right-col', h('div', 'hud__right', this.countPill, pause));
    this.root.append(floatLayer, h('div', 'hud__top', left, this.topCenter, this.topRight), this.hints, this.areaTitle, this.banner, this.royal);
    host.append(this.root);

    if (debug) {
      this.fps = h('div', 'fps');
      host.append(this.fps);
    }
  }

  /** Show the HUD; `fresh` replays the area title and control hints (new session). */
  show(fresh: boolean): void {
    this.root.classList.add('is-visible');
    if (fresh) {
      this.resetHints();
      this.showAreaTitle();
    }
  }

  hide(): void {
    this.root.classList.remove('is-visible');
    this.clearTitle();
  }

  /** Clear transient feedback (session reset). */
  resetFeedback(): void {
    for (const f of this.floats) {
      f.life = 0;
      f.el.classList.remove('is-on');
    }
    this.bannerLife = 0;
    this.banner.classList.remove('is-on');
    this.royalLife = 0;
    this.royal.classList.remove('is-on');
    this.xp.resetPulse();
    this.lastCollected = -1;
  }

  setProgress(p: HudProgress): void {
    this.fruit.set(p.fruit, p.name);
    const caption = p.max ? `${p.xp} XP · Max level` : `${p.xp - p.from} / ${p.to - p.from} XP`;
    this.xp.set(p.stage + 1, p.fraction, caption, p.max ? 'max' : (p.next ?? undefined), p.nextName);
    this.xp.el.setAttribute('aria-label', `Level ${p.stage + 1} of ${p.stages}. ${caption}${p.max ? '' : `. Next: ${p.nextName}`}`);
    if (p.collected !== this.lastCollected) {
      this.count.textContent = String(p.collected);
      if (this.lastCollected >= 0 && p.collected > this.lastCollected) {
        this.countPill.classList.remove('is-bump');
        void this.countPill.offsetWidth;
        this.countPill.classList.add('is-bump');
      }
      this.lastCollected = p.collected;
    }
  }

  /** Floating "+N XP" at a screen position (CSS px). */
  floatXp(x: number, y: number, xp: number, color: string, golden: boolean): void {
    const f = this.floats[this.floatCursor];
    this.floatCursor = (this.floatCursor + 1) % this.floats.length;
    f.el.innerHTML = `+${xp}<small>XP</small>`;
    f.el.style.setProperty('--x', `${x.toFixed(0)}px`);
    f.el.style.setProperty('--y', `${y.toFixed(0)}px`);
    f.el.style.setProperty('--c', color);
    f.el.classList.toggle('is-golden', golden);
    f.el.classList.remove('is-on');
    void f.el.offsetWidth;
    f.el.classList.add('is-on');
    f.life = 1;
  }

  showEvolution(fruit: FruitId, name: string, stage: number, stages: number): void {
    this.bannerPortrait.innerHTML = fruitPortraitSvg(fruit);
    this.bannerName.textContent = name;
    this.bannerStage.textContent = `Stage ${stage + 1} of ${stages}`;
    this.banner.classList.remove('is-on');
    void this.banner.offsetWidth;
    this.banner.classList.add('is-on');
    this.bannerLife = 2.6;
  }

  showRoyal(): void {
    this.royal.classList.remove('is-on');
    void this.royal.offsetWidth;
    this.royal.classList.add('is-on');
    this.royalLife = 4.2;
  }

  /** Advance HUD timers on game time. */
  update(dt: number): void {
    for (const f of this.floats) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) f.el.classList.remove('is-on');
    }
    if (this.bannerLife > 0) {
      this.bannerLife -= dt;
      if (this.bannerLife <= 0) this.banner.classList.remove('is-on');
    }
    if (this.royalLife > 0) {
      this.royalLife -= dt;
      if (this.royalLife <= 0) this.royal.classList.remove('is-on');
    }
  }

  resetHints(): void {
    window.clearTimeout(this.hintTimer);
    this.hintsHidden = false;
    this.hints.classList.remove('is-hidden');
  }

  /** Are the control hints on screen (touch layouts hold match tips until they go)? */
  get hintsShowing(): boolean {
    return !this.hints.classList.contains('is-hidden');
  }

  hideHints(): void {
    if (this.hintsHidden) return;
    this.hintsHidden = true;
    this.hintTimer = window.setTimeout(() => this.hints.classList.add('is-hidden'), 2500);
  }

  setFps(text: string): void {
    if (this.fps) this.fps.textContent = text;
  }

  private showAreaTitle(): void {
    this.clearTitle();
    this.titleTimers.push(
      window.setTimeout(() => this.areaTitle.classList.add('is-visible'), 300),
      window.setTimeout(() => this.areaTitle.classList.remove('is-visible'), 3900),
    );
  }

  private clearTitle(): void {
    for (const t of this.titleTimers) window.clearTimeout(t);
    this.titleTimers = [];
    this.areaTitle.classList.remove('is-visible');
  }
}

/** Woven fruit basket icon for the collection counter. */
function basketArt(): string {
  const id = nextId('bsk');
  return `<svg class="kf-art" viewBox="0 0 48 48" aria-hidden="true">
    <defs><linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8a85a"/><stop offset="1" stop-color="#a8651f"/></linearGradient></defs>
    <circle cx="17" cy="19" r="7" fill="#e83b50" stroke="#6e0d1d" stroke-width="1.6"/>
    <circle cx="29" cy="17" r="7.5" fill="#ff9a1e" stroke="#8a3a04" stroke-width="1.6"/>
    <circle cx="23" cy="13" r="5.5" fill="#8dd94a" stroke="#2f6a1c" stroke-width="1.6"/>
    <circle cx="15" cy="17" r="2" fill="#fff" opacity=".8"/>
    <path d="M5 22 h38 l-5 18 a4 4 0 0 1 -4 3 h-20 a4 4 0 0 1 -4 -3 z" fill="url(#${id}w)" stroke="#6b3306" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M9 29 h30 M11 35 h26" stroke="#7a4410" stroke-width="2" opacity=".6"/>
    <path d="M16 23 v18 M24 23 v19 M32 23 v18" stroke="#7a4410" stroke-width="1.8" opacity=".45"/>
    <rect x="4" y="20" width="40" height="5" rx="2.5" fill="#d99045" stroke="#6b3306" stroke-width="2.2"/>
  </svg>`;
}

/* ==================================================================== */
/* Transition veil                                                       */
/* ==================================================================== */

/** Full-screen soft fade used to cover teleports (restart, back to menu). */
export class Veil {
  private readonly el: HTMLDivElement;

  constructor(host: HTMLElement) {
    this.el = h('div', 'veil');
    this.el.innerHTML = `<div class="veil__crown">${glyph('crown')}</div>`;
    host.append(this.el);
  }

  in(): Promise<void> {
    this.el.classList.add('is-on');
    return new Promise((r) => window.setTimeout(r, 330));
  }

  out(): Promise<void> {
    this.el.classList.remove('is-on');
    return new Promise((r) => window.setTimeout(r, 380));
  }
}
