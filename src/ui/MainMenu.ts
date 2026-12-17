import { logoSvg } from './art/Logo';
import { sparkleArt, trophyArt, wardrobeArt } from './art/icons';
import { button, fromHtml, h, iconButton } from './dom';
import { CoinCounter } from './components';

export interface MainMenuActions {
  play(): void;
  settings(): void;
  wardrobe(): void;
  achievements(): void;
  /** Hover/focus on Play; the 3D cherry reacts. */
  playHover(on: boolean): void;
}

/**
 * Main menu overlay drawn over the live 3D scene. The cherry itself is the real 3D character;
 * this layer only holds the logo and controls, laid out so they never cover it:
 *
 *   landscape: logo + Play + feature buttons in a left column, cherry on the right
 *   portrait:  logo at the top, cherry in the middle, Play and feature buttons at the bottom
 *
 * Everything is created once; `show()` and `hide()` toggle entrance and exit animations.
 */
export class MainMenu {
  readonly root: HTMLDivElement;
  readonly coins: CoinCounter;
  private readonly playBtn: HTMLButtonElement;
  private readonly badges = new Map<string, HTMLSpanElement>();
  private hideTimer = 0;

  constructor(host: HTMLElement, actions: MainMenuActions, version: string) {
    this.root = h('div', 'menu');
    this.root.hidden = true;

    const logo = fromHtml(`<div class="menu__logo">${logoSvg()}</div>`);
    for (let i = 0; i < 6; i++) {
      const s = fromHtml(`<span class="menu__mote m${i}">${sparkleArt()}</span>`);
      logo.append(s);
    }

    this.playBtn = button({
      label: 'Play',
      icon: 'play',
      variant: 'gold',
      size: 'xl',
      className: 'menu__play',
      sound: 'play',
      onClick: () => actions.play(),
    });
    this.playBtn.dataset.autofocus = '';
    for (const ev of ['pointerenter', 'focus'] as const) this.playBtn.addEventListener(ev, () => actions.playHover(true));
    for (const ev of ['pointerleave', 'blur'] as const) this.playBtn.addEventListener(ev, () => actions.playHover(false));

    const feature = (label: string, art: string, cls: string, onClick: () => void): HTMLButtonElement => {
      const b = h('button', `menu-feature ${cls}`);
      b.type = 'button';
      b.dataset.sound = 'open';
      b.setAttribute('aria-label', label);
      const badge = h('span', 'menu-feature__badge');
      badge.hidden = true;
      this.badges.set(cls, badge);
      const disc = fromHtml(`<span class="menu-feature__disc">${art}</span>`);
      disc.append(badge);
      b.append(disc, h('span', 'menu-feature__label', label));
      b.addEventListener('click', onClick);
      return b;
    };

    const features = h(
      'div',
      'menu__features',
      feature('Wardrobe', wardrobeArt(), 'menu-feature--wardrobe', actions.wardrobe),
      feature('Trophies', trophyArt(), 'menu-feature--trophies', actions.achievements),
    );

    this.coins = new CoinCounter(0);
    const settings = iconButton({
      icon: 'gear',
      variant: 'cream',
      size: 'md',
      ariaLabel: 'Settings',
      className: 'menu__settings',
      sound: 'open',
      onClick: () => actions.settings(),
    });
    const top = h('div', 'menu__top', this.coins.el, settings);

    const brand = h('div', 'menu__brand', logo);
    const actionsCol = h('div', 'menu__actions', this.playBtn, features);
    const version_ = h('div', 'menu__version', `v${version}`);

    this.root.append(h('div', 'menu__shade'), top, brand, actionsCol, version_);
    host.append(this.root);
  }

  get isVisible(): boolean {
    return !this.root.hidden && !this.root.classList.contains('is-leaving');
  }

  show(): void {
    window.clearTimeout(this.hideTimer);
    this.root.classList.remove('is-leaving', 'is-open');
    this.root.hidden = false;
    void this.root.offsetWidth;
    this.root.classList.add('is-open');
  }

  /** Play the exit animation, then hide. */
  hide(): void {
    if (this.root.hidden) return;
    this.root.classList.add('is-leaving');
    this.root.classList.remove('is-open');
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      this.root.hidden = true;
      this.root.classList.remove('is-leaving');
    }, 520);
  }

  /** Little counters for things the player hasn't looked at yet (new unlocks). */
  setBadges(wardrobe: number, trophies: number): void {
    for (const [cls, n] of [
      ['menu-feature--wardrobe', wardrobe],
      ['menu-feature--trophies', trophies],
    ] as const) {
      const b = this.badges.get(cls)!;
      b.hidden = n <= 0;
      b.textContent = n > 9 ? '9+' : String(n);
    }
  }

  focusPlay(): void {
    this.playBtn.focus({ preventScroll: true });
  }
}
