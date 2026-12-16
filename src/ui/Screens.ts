import { glyph, trophyArt, wardrobeArt } from './art/icons';
import { button, fromHtml, h, iconButton } from './dom';
import { Modal } from './Modal';
import { FruitBadge } from './components';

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

/**
 * Minimal gameplay HUD: the current fruit (top left) and a pause button (top right), plus
 * first-time control hints and the area title card. The centre of the screen stays clear.
 */
export class GameHud {
  readonly root: HTMLDivElement;
  readonly fruit: FruitBadge;
  private readonly hints: HTMLDivElement;
  private readonly areaTitle: HTMLDivElement;
  private readonly fps: HTMLDivElement | null = null;
  private hintsHidden = false;
  private hintTimer = 0;
  private titleTimers: number[] = [];

  constructor(host: HTMLElement, touch: boolean, debug: boolean, onPause: () => void) {
    this.root = h('div', 'hud');
    this.fruit = new FruitBadge('Cherry');
    const pause = iconButton({
      icon: 'pause',
      variant: 'cream',
      size: 'md',
      ariaLabel: 'Pause',
      className: 'hud__pause',
      sound: 'open',
      onClick: () => onPause(),
    });

    this.hints = h('div', touch ? 'hints hints--touch' : 'hints');
    this.hints.innerHTML = touch
      ? `<span class="hint"><b>Left thumb</b> move</span><span class="hint"><b>Hop</b> jump</span><span class="hint"><b>Drag right</b> look</span>`
      : `<span class="hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span><span class="hint"><kbd class="wide">Space</kbd> hop</span><span class="hint"><b>Drag</b> / <kbd>Q</kbd><kbd>E</kbd> look</span><span class="hint"><kbd class="wide">Esc</kbd> pause</span>`;

    this.areaTitle = h('div', 'area-title');
    this.areaTitle.innerHTML = `<div class="area-title__rule"></div><div class="area-title__name">Fruit Paradise</div><div class="area-title__sub">A sunny garden at the heart of the kingdom</div>`;

    this.root.append(h('div', 'hud__top', this.fruit.el, pause), this.hints, this.areaTitle);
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

  resetHints(): void {
    window.clearTimeout(this.hintTimer);
    this.hintsHidden = false;
    this.hints.classList.remove('is-hidden');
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
