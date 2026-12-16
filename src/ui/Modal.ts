import { h, iconButton } from './dom';

/**
 * Shared modal shell: a dimming scrim plus a framed panel (gold rim, cream body) with a
 * ribbon title and an optional round close button. Built once and reused; `open()` and
 * `close()` only toggle classes, so opening and closing repeatedly never adds DOM nodes or
 * event listeners.
 */
export class Modal {
  readonly root: HTMLDivElement;
  readonly panel: HTMLElement;
  readonly body: HTMLDivElement;
  readonly footer: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private hideTimer = 0;
  private returnFocus: HTMLElement | null = null;
  /** Called when the player dismisses the modal (close button, scrim click, Escape). */
  onDismiss: (() => void) | null = null;

  constructor(
    host: HTMLElement,
    opts: { title: string; className?: string; closable?: boolean; ribbon?: 'forest' | 'cherry' },
  ) {
    this.root = h('div', `kf-modal ${opts.className ?? ''}`);
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');

    const scrim = h('div', 'kf-modal__scrim');
    scrim.addEventListener('click', () => this.onDismiss?.());

    this.titleEl = h('h2', 'kf-ribbon__text', opts.title);
    const titleId = `kf-dlg-${Math.random().toString(36).slice(2, 8)}`;
    this.titleEl.id = titleId;
    this.root.setAttribute('aria-labelledby', titleId);
    const ribbon = h('div', `kf-ribbon kf-ribbon--${opts.ribbon ?? 'forest'}`, this.titleEl);

    this.body = h('div', 'kf-panel__body');
    this.footer = h('div', 'kf-panel__footer');
    this.panel = h('section', 'kf-panel', ribbon, h('div', 'kf-panel__inner', this.body, this.footer));

    if (opts.closable !== false) {
      const close = iconButton({
        icon: 'close',
        variant: 'red',
        size: 'sm',
        ariaLabel: 'Close',
        className: 'kf-panel__close',
        sound: 'close',
        onClick: () => this.onDismiss?.(),
      });
      this.panel.append(close);
    }

    this.root.append(scrim, this.panel);
    host.append(this.root);
  }

  get isOpen(): boolean {
    return this.root.classList.contains('is-open');
  }

  setTitle(title: string): void {
    this.titleEl.textContent = title;
  }

  open(): void {
    window.clearTimeout(this.hideTimer);
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.root.hidden = false;
    // Force a style flush so the entrance transition runs from the hidden state.
    void this.root.offsetWidth;
    this.root.classList.add('is-open');
    const first = this.panel.querySelector<HTMLElement>('[data-autofocus]') ?? this.panel.querySelector<HTMLElement>('button');
    first?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.classList.remove('is-open');
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      this.root.hidden = true;
    }, 320);
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = null;
  }
}
