import type { QualityTier } from '../core/Quality';
import { resolveTier, urlQualityOverride } from '../core/Quality';
import type { GameSettings, SettingsStore } from '../core/Settings';
import type { AudioManager } from '../audio/AudioManager';
import { glyph, type GlyphName } from './art/icons';
import { button, fromHtml, h } from './dom';
import { Modal } from './Modal';

const TIER_LABEL: Record<QualityTier, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/**
 * Settings screen. Every control writes straight to the `SettingsStore` (persisted to
 * LocalStorage); the game applies changes live through its store subscription.
 *
 * Graphics quality decides how dense the world is when it is built (grass, flowers, trees,
 * shadows), so a different tier only takes effect after a reload. The panel says so and
 * offers an "Apply now" button instead of pretending it changed instantly.
 */
export class SettingsPanel {
  readonly modal: Modal;
  private readonly controls: Array<(s: Readonly<GameSettings>) => void> = [];
  private readonly qualityNote: HTMLDivElement;
  private readonly applyBtn: HTMLButtonElement;

  constructor(
    host: HTMLElement,
    private readonly store: SettingsStore,
    private readonly runningTier: QualityTier,
    detectedTier: QualityTier,
    private readonly audio: AudioManager,
  ) {
    this.modal = new Modal(host, { title: 'Settings', className: 'settings' });
    this.modal.onDismiss = () => this.close();

    /* ---------------- Graphics ---------------- */
    const quality = this.segmented<GameSettings['quality']>(
      'quality',
      [
        ['auto', `Auto`],
        ['low', 'Low'],
        ['medium', 'Medium'],
        ['high', 'High'],
      ],
      (v) => store.update({ quality: v }),
    );
    const autoHint = h('span', 'kf-auto-hint', `Auto picks ${TIER_LABEL[detectedTier]} on this device`);
    this.qualityNote = h('div', 'kf-note');
    this.applyBtn = button({
      label: 'Reload now',
      icon: 'restart',
      variant: 'green',
      size: 'sm',
      className: 'kf-note__apply',
      onClick: () => window.location.reload(),
    });

    const graphics = this.section('Graphics', 'sparkle', [
      this.row('Quality', quality, h('div', 'kf-row__sub', autoHint)),
      h('div', 'kf-note-wrap', this.qualityNote, this.applyBtn),
    ]);

    /* ---------------- Camera ---------------- */
    const sens = this.slider('sensitivity', 0.4, 2, 0.1, (v) => `${v.toFixed(1)}×`, (v) => store.update({ sensitivity: v }));
    const invert = this.toggle('invertY', 'Invert vertical look', (v) => store.update({ invertY: v }));
    const dist = this.segmented<GameSettings['cameraDistance']>(
      'cameraDistance',
      [
        ['close', 'Close'],
        ['normal', 'Normal'],
        ['far', 'Far'],
      ],
      (v) => store.update({ cameraDistance: v }),
    );
    const motion = this.toggle('reduceMotion', 'Reduce motion', (v) => store.update({ reduceMotion: v }));
    const camera = this.section('Camera', 'camera', [
      this.row('Look sensitivity', sens),
      this.row('Camera distance', dist),
      this.row('Invert vertical look', invert),
      this.row('Reduce motion', motion, h('div', 'kf-row__sub', 'Calmer camera and fewer menu animations')),
    ]);

    /* ---------------- Audio ---------------- */
    const music = this.slider('musicVolume', 0, 100, 5, (v) => `${v}%`, (v) => store.update({ musicVolume: v }));
    const sfx = this.slider('sfxVolume', 0, 100, 5, (v) => `${v}%`, (v) => store.update({ sfxVolume: v }));
    const audioSection = this.section('Audio', 'speaker', [
      this.row('Music', music, h('div', 'kf-row__sub', h('span', 'kf-tag', 'Coming soon'), ' No music tracks yet')),
      this.row('Sound effects', sfx, h('div', 'kf-row__sub', 'Menu and button sounds')),
    ]);

    this.modal.body.append(graphics, camera, audioSection);

    const reset = button({ label: 'Defaults', variant: 'cream', size: 'sm', onClick: () => store.reset() });
    const done = button({ label: 'Done', icon: 'check', variant: 'green', size: 'md', sound: 'close', onClick: () => this.close() });
    this.modal.footer.append(reset, done);

    store.subscribe((s) => this.sync(s));
    this.sync(store.get());
  }

  get isOpen(): boolean {
    return this.modal.isOpen;
  }

  open(): void {
    this.sync(this.store.get());
    this.modal.open();
  }

  close(): void {
    this.modal.close();
    this.onClose?.();
  }

  onClose: (() => void) | null = null;

  /* ------------------------------------------------------------------ */

  private sync(s: Readonly<GameSettings>): void {
    for (const c of this.controls) c(s);
    const override = urlQualityOverride();
    const target = resolveTier(s.quality);
    const needsReload = target !== this.runningTier;
    if (override) {
      this.qualityNote.textContent = `Running ${TIER_LABEL[this.runningTier]} (set by the page address).`;
    } else if (needsReload) {
      this.qualityNote.textContent = `Switches to ${TIER_LABEL[target]} after a reload. Running ${TIER_LABEL[this.runningTier]} now.`;
    } else {
      this.qualityNote.textContent = `Running ${TIER_LABEL[this.runningTier]} quality.`;
    }
    this.applyBtn.hidden = !needsReload || override !== null;
    this.qualityNote.classList.toggle('is-pending', needsReload && !override);
  }

  private section(title: string, icon: GlyphName, rows: HTMLElement[]): HTMLElement {
    const head = h('h3', 'kf-section__title', fromHtml(glyph(icon)), title);
    return h('section', 'kf-section', head, ...rows);
  }

  private row(label: string, control: HTMLElement, sub?: HTMLElement): HTMLElement {
    const lab = h('div', 'kf-row__label', label);
    if (sub) lab.append(sub);
    return h('div', 'kf-row', lab, h('div', 'kf-row__control', control));
  }

  private segmented<T extends string>(key: keyof GameSettings, options: Array<[T, string]>, onPick: (v: T) => void): HTMLElement {
    const group = h('div', 'kf-seg');
    group.setAttribute('role', 'radiogroup');
    const buttons = options.map(([value, label]) => {
      const b = h('button', 'kf-seg__opt', label);
      b.type = 'button';
      b.dataset.sound = 'toggle';
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => onPick(value));
      group.append(b);
      return [value, b] as const;
    });
    this.controls.push((s) => {
      for (const [value, b] of buttons) {
        const on = s[key] === value;
        b.classList.toggle('is-selected', on);
        b.setAttribute('aria-checked', String(on));
      }
    });
    return group;
  }

  private toggle(key: keyof GameSettings, label: string, onChange: (v: boolean) => void): HTMLElement {
    const b = h('button', 'kf-switch', h('span', 'kf-switch__knob'));
    b.type = 'button';
    b.dataset.sound = 'toggle';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => onChange(b.getAttribute('aria-checked') !== 'true'));
    this.controls.push((s) => b.setAttribute('aria-checked', String(Boolean(s[key]))));
    return b;
  }

  private slider(
    key: keyof GameSettings,
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
    onChange: (v: number) => void,
  ): HTMLElement {
    const input = h('input', 'kf-slider');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.setAttribute('aria-label', String(key));
    const out = h('output', 'kf-slider__value');
    const paint = (v: number) => {
      input.style.setProperty('--fill', `${(((v - min) / (max - min)) * 100).toFixed(1)}%`);
      out.textContent = format(v);
    };
    input.addEventListener('input', () => {
      const v = Number(input.value);
      paint(v);
      onChange(v);
      this.audio.play('tick');
    });
    this.controls.push((s) => {
      const v = Number(s[key]);
      if (document.activeElement !== input) input.value = String(v);
      paint(v);
    });
    return h('div', 'kf-slider-wrap', input, out);
  }
}
