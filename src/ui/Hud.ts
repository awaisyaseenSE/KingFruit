/**
 * Minimal, warm HUD layer: loading screen, game logo, an area title card and
 * context-aware control hints. Pure DOM + CSS so it stays crisp on every screen.
 */

const CROWN_SVG = `
<svg viewBox="0 0 64 48" aria-hidden="true">
  <defs>
    <linearGradient id="kf-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffe9a3"/>
      <stop offset="0.55" stop-color="#f3bd45"/>
      <stop offset="1" stop-color="#d48a1c"/>
    </linearGradient>
  </defs>
  <path d="M6 38 L3 12 L18 24 L32 4 L46 24 L61 12 L58 38 Z" fill="url(#kf-gold)" stroke="#a8620f" stroke-width="2.5" stroke-linejoin="round"/>
  <rect x="6" y="38" width="52" height="7" rx="3" fill="url(#kf-gold)" stroke="#a8620f" stroke-width="2.5"/>
  <circle cx="32" cy="27" r="5" fill="#e8344d" stroke="#8f1426" stroke-width="2"/>
  <circle cx="3" cy="11" r="3.4" fill="#ffe08a" stroke="#a8620f" stroke-width="2"/>
  <circle cx="32" cy="4" r="3.4" fill="#ffe08a" stroke="#a8620f" stroke-width="2"/>
  <circle cx="61" cy="11" r="3.4" fill="#ffe08a" stroke="#a8620f" stroke-width="2"/>
</svg>`;

export class Hud {
  private readonly loading: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly status: HTMLDivElement;
  private readonly hints: HTMLDivElement;
  private readonly fps: HTMLDivElement | null = null;
  private hintsHidden = false;

  constructor(private readonly root: HTMLElement, touch: boolean, debug: boolean) {
    this.loading = document.createElement('div');
    this.loading.className = 'loading';
    this.loading.innerHTML = `
      <div class="loading__card">
        <div class="logo logo--large">
          <div class="logo__crown">${CROWN_SVG}</div>
          <div class="logo__title">King Fruit</div>
          <div class="logo__subtitle">Crown Rush</div>
        </div>
        <div class="loading__bar"><div class="loading__fill"></div></div>
        <div class="loading__status">Preparing Fruit Paradise…</div>
      </div>`;
    root.appendChild(this.loading);
    this.bar = this.loading.querySelector('.loading__fill') as HTMLDivElement;
    this.status = this.loading.querySelector('.loading__status') as HTMLDivElement;

    const logo = document.createElement('div');
    logo.className = 'logo logo--hud';
    logo.innerHTML = `<div class="logo__crown">${CROWN_SVG}</div><div><div class="logo__title">King Fruit</div><div class="logo__subtitle">Crown Rush</div></div>`;
    root.appendChild(logo);

    this.hints = document.createElement('div');
    this.hints.className = touch ? 'hints hints--touch' : 'hints';
    this.hints.innerHTML = touch
      ? `<span class="hint"><b>Left thumb</b> move</span><span class="hint"><b>Hop</b> jump</span><span class="hint"><b>Drag right</b> look</span>`
      : `<span class="hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows · move</span><span class="hint"><kbd class="wide">Space</kbd> hop</span><span class="hint"><b>Drag</b> / <kbd>Q</kbd><kbd>E</kbd> look</span>`;
    root.appendChild(this.hints);

    if (debug) {
      this.fps = document.createElement('div');
      this.fps.className = 'fps';
      root.appendChild(this.fps);
    }
  }

  setProgress(fraction: number, label: string): void {
    this.bar.style.width = `${Math.round(fraction * 100)}%`;
    this.status.textContent = label === 'Ready' ? 'Ready!' : `${label}…`;
  }

  hideLoading(): void {
    this.loading.classList.add('is-hidden');
    window.setTimeout(() => this.loading.remove(), 900);
    this.root.classList.add('is-playing');
    this.showAreaTitle('Fruit Paradise', 'A sunny garden at the heart of the kingdom');
  }

  showError(message: string): void {
    this.status.textContent = message;
    this.loading.classList.add('is-error');
  }

  showAreaTitle(title: string, subtitle: string): void {
    const card = document.createElement('div');
    card.className = 'area-title';
    card.innerHTML = `<div class="area-title__rule"></div><div class="area-title__name">${title}</div><div class="area-title__sub">${subtitle}</div>`;
    this.root.appendChild(card);
    window.setTimeout(() => card.classList.add('is-visible'), 400);
    window.setTimeout(() => card.classList.remove('is-visible'), 4200);
    window.setTimeout(() => card.remove(), 5400);
  }

  hideHints(): void {
    if (this.hintsHidden) return;
    this.hintsHidden = true;
    window.setTimeout(() => this.hints.classList.add('is-hidden'), 2500);
  }

  setFps(fps: number, extra: string): void {
    if (this.fps) this.fps.textContent = `${fps.toFixed(0)} fps · ${extra}`;
  }
}
