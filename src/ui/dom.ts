import { glyph, type GlyphName } from './art/icons';
import type { UiSound } from '../audio/AudioManager';

/** Tiny element factory: `h('div', 'class names', child, 'text', ...)`. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const c of children) el.append(c);
  return el;
}

/** Parse trusted, code-authored markup (icons, logo) into an element. */
export function fromHtml<T extends Element = HTMLElement>(html: string): T {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}

export type ButtonVariant = 'gold' | 'green' | 'cream' | 'red' | 'forest';

export interface ButtonOptions {
  label?: string;
  variant?: ButtonVariant;
  icon?: GlyphName;
  /** Size step; maps to font-size so padding and radii scale together. */
  size?: 'xl' | 'lg' | 'md' | 'sm';
  className?: string;
  ariaLabel?: string;
  sound?: UiSound;
  onClick?: (e: MouseEvent) => void;
}

/**
 * Layered "candy" button: outline rim, gradient face, glossy highlight, a solid lip that
 * gives depth and squashes on press, plus a soft drop shadow. See `styles/ui-kit.css`.
 */
export function button(o: ButtonOptions): HTMLButtonElement {
  const b = h('button', `kf-btn kf-btn--${o.variant ?? 'gold'} kf-btn--${o.size ?? 'md'} ${o.className ?? ''}`.trim());
  b.type = 'button';
  b.dataset.sound = o.sound ?? 'tap';
  if (o.ariaLabel) b.setAttribute('aria-label', o.ariaLabel);
  const face = h('span', 'kf-btn__face');
  if (o.icon) face.append(fromHtml(glyph(o.icon)));
  if (o.label) face.append(h('span', 'kf-btn__label', o.label));
  b.append(face);
  if (o.onClick) b.addEventListener('click', o.onClick);
  return b;
}

/** Round icon-only button (pause, settings, close). */
export function iconButton(o: Omit<ButtonOptions, 'label'> & { ariaLabel: string; icon: GlyphName }): HTMLButtonElement {
  const b = button({ ...o, className: `kf-btn--round ${o.className ?? ''}` });
  return b;
}

/** Resolves when the UI font is ready (or after a short timeout so loading never stalls). */
export function fontsReady(timeoutMs = 2500): Promise<void> {
  const fonts = document.fonts;
  if (!fonts?.load) return Promise.resolve();
  const loads = Promise.all([fonts.load('700 32px Fredoka'), fonts.load('600 16px Fredoka'), fonts.load('400 16px Fredoka')]);
  return Promise.race([loads.then(() => undefined), new Promise<void>((r) => window.setTimeout(r, timeoutMs))]).catch(() => undefined);
}

export const wait = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
