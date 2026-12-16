import { logoSvg } from './art/Logo';
import { cherryMascotSvg } from './art/CherryMascot';
import { fromHtml, h } from './dom';

const TIPS_DESKTOP = [
  'Move with <b>W A S D</b> or the <b>arrow keys</b>.',
  'Press <b>Space</b> to hop. Try hopping up the Royal Platform steps!',
  'Drag with the mouse, or hold <b>Q</b> / <b>E</b>, to look around.',
  'Press <b>Esc</b> any time to pause the game.',
  'Cross the arched bridge to explore the lily pond.',
  'The golden halo on the Royal Platform marks where the crown will appear.',
];

const TIPS_TOUCH = [
  'Touch anywhere on the <b>left side</b> to move with the joystick.',
  'Tap <b>Hop</b> to jump. Try hopping up the Royal Platform steps!',
  'Drag on the <b>right side</b> to look around; pinch to zoom.',
  'Tap the <b>pause</b> button to take a break.',
  'Cross the arched bridge to explore the lily pond.',
  'The golden halo on the Royal Platform marks where the crown will appear.',
];

/**
 * Illustrated loading screen: sky, hills, the logo, an animated cherry mascot, a real progress
 * bar driven by the world build steps, and rotating gameplay tips. Everything is HTML/SVG
 * animated with CSS transforms, so it stays smooth while the main thread builds the world.
 */
export class LoadingScreen {
  readonly root: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly percent: HTMLSpanElement;
  private readonly status: HTMLDivElement;
  private readonly tip: HTMLParagraphElement;
  private tipTimer = 0;
  private tipIndex = 0;
  private readonly tips: string[];
  private shown = 0;

  constructor(host: HTMLElement, touch: boolean) {
    this.tips = touch ? TIPS_TOUCH : TIPS_DESKTOP;
    this.tipIndex = Math.floor(Math.random() * this.tips.length);

    this.root = h('div', 'loading');
    this.root.setAttribute('role', 'status');
    this.root.setAttribute('aria-live', 'polite');

    const scenery = fromHtml(`
      <div class="loading__scenery" aria-hidden="true">
        <div class="loading__sun"></div>
        <div class="loading__cloud c1"></div><div class="loading__cloud c2"></div><div class="loading__cloud c3"></div>
        <svg class="loading__hills" viewBox="0 0 1600 420" preserveAspectRatio="none">
          <defs>
            <linearGradient id="lh-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a6dd7a"/><stop offset="1" stop-color="#6fb348"/></linearGradient>
            <linearGradient id="lh-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8dd94a"/><stop offset="1" stop-color="#4f9e2a"/></linearGradient>
            <linearGradient id="lh-c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5faa3a"/><stop offset="1" stop-color="#2f7a28"/></linearGradient>
          </defs>
          <path d="M0 210 C 180 120, 360 150, 520 190 S 860 110, 1040 160 S 1380 120, 1600 180 V420 H0Z" fill="url(#lh-a)" opacity="0.75"/>
          <path d="M0 280 C 220 200, 420 230, 640 262 S 1020 190, 1240 236 S 1480 230, 1600 250 V420 H0Z" fill="url(#lh-b)"/>
          <path d="M0 350 C 260 300, 520 320, 800 340 S 1300 300, 1600 330 V420 H0Z" fill="url(#lh-c)"/>
        </svg>
        <div class="loading__flowers"></div>
        <svg class="loading__leaves l" viewBox="0 0 220 220"><use href="#kf-leaf-cluster"/></svg>
        <svg class="loading__leaves r" viewBox="0 0 220 220"><use href="#kf-leaf-cluster"/></svg>
        <svg width="0" height="0" style="position:absolute">
          <defs>
            <linearGradient id="kf-leaf-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b8ee7a"/><stop offset="0.5" stop-color="#6fbf3c"/><stop offset="1" stop-color="#2a6e22"/></linearGradient>
            <g id="kf-leaf-cluster">
              <path d="M0 40 C 60 10, 130 30, 170 80 C 110 100, 40 90, 0 40Z" fill="url(#kf-leaf-g)" stroke="#2a6a1c" stroke-width="3"/>
              <path d="M0 40 C 60 50, 110 64, 170 80" fill="none" stroke="#2a6a1c" stroke-width="2.4" opacity="0.6"/>
              <path d="M0 110 C 50 80, 110 100, 140 150 C 80 160, 30 150, 0 110Z" fill="url(#kf-leaf-g)" stroke="#2a6a1c" stroke-width="3"/>
              <path d="M0 110 C 50 120, 100 134, 140 150" fill="none" stroke="#2a6a1c" stroke-width="2.4" opacity="0.6"/>
              <path d="M30 0 C 70 20, 96 60, 100 110 C 60 90, 34 50, 30 0Z" fill="url(#kf-leaf-g)" stroke="#2a6a1c" stroke-width="3"/>
              <circle cx="128" cy="118" r="17" fill="#e83b50" stroke="#5a0814" stroke-width="3"/>
              <circle cx="152" cy="132" r="15" fill="#d62a42" stroke="#5a0814" stroke-width="3"/>
              <ellipse cx="122" cy="111" rx="5" ry="3.4" fill="#fff" opacity="0.7" transform="rotate(-30 122 111)"/>
              <path d="M128 102 C 132 84, 142 74, 160 70 M152 118 C 154 96, 156 84, 160 70" fill="none" stroke="#3f7524" stroke-width="3.5" stroke-linecap="round"/>
            </g>
          </defs>
        </svg>
      </div>`);

    const logo = fromHtml(`<div class="loading__logo">${logoSvg()}</div>`);
    const mascot = fromHtml(`<div class="loading__mascot">${cherryMascotSvg()}</div>`);

    this.fill = h('div', 'kf-progress__fill');
    this.percent = h('span', 'kf-progress__pct', '0%');
    const bar = h('div', 'kf-progress', h('div', 'kf-progress__track', this.fill), this.percent);
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    this.status = h('div', 'loading__status', 'Preparing Fruit Paradise…');

    this.tip = h('p', 'loading__tip-text');
    const tipCard = h('div', 'loading__tip', h('span', 'loading__tip-badge', 'Tip'), this.tip);

    const center = h('div', 'loading__center', logo, mascot, h('div', 'loading__progress', bar, this.status), tipCard);
    this.root.append(scenery, center);
    host.append(this.root);

    this.showTip();
    this.tipTimer = window.setInterval(() => this.nextTip(), 3800);
  }

  /** Report real progress (0..1). The bar never moves backwards. */
  setProgress(fraction: number, label: string): void {
    const f = Math.max(this.shown, Math.min(1, fraction));
    this.shown = f;
    const pct = Math.round(f * 100);
    this.fill.style.width = `${(f * 100).toFixed(1)}%`;
    this.percent.textContent = `${pct}%`;
    this.root.querySelector('.kf-progress')?.setAttribute('aria-valuenow', String(pct));
    this.status.textContent = label === 'Ready' ? 'Ready!' : `${label}…`;
  }

  showError(message: string): void {
    this.status.textContent = message;
    this.root.classList.add('is-error');
  }

  /** Fade out and remove; stops the tip rotation. */
  finish(): Promise<void> {
    window.clearInterval(this.tipTimer);
    this.root.classList.add('is-done');
    return new Promise((resolve) =>
      window.setTimeout(() => {
        this.root.remove();
        resolve();
      }, 750),
    );
  }

  private showTip(): void {
    this.tip.innerHTML = this.tips[this.tipIndex % this.tips.length];
  }

  private nextTip(): void {
    this.tip.classList.add('is-swapping');
    window.setTimeout(() => {
      this.tipIndex++;
      this.showTip();
      this.tip.classList.remove('is-swapping');
    }, 260);
  }
}
