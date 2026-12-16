import { coinArt, glyph } from './art/icons';
import { cherryMascotSvg } from './art/CherryMascot';
import { fromHtml, h } from './dom';

/**
 * Reusable UI components that share the Phase 2 design system.
 *
 * In use now: `CoinCounter` (main menu) and `FruitBadge` (gameplay HUD).
 * Prepared for later phases, not shown in gameplay yet: `XpBar`, `MatchTimer`, `Leaderboard`
 * and `AbilityButton`. They can be previewed with `?debug&uikit`.
 */

const formatNumber = (n: number): string => Math.max(0, Math.floor(n)).toLocaleString('en-US');

/** Coin balance pill with a gold coin overlapping its left end. */
export class CoinCounter {
  readonly el: HTMLDivElement;
  private readonly value: HTMLSpanElement;

  constructor(amount = 0) {
    this.value = h('span', 'kf-coins__value', formatNumber(amount));
    this.el = h('div', 'kf-coins', fromHtml(`<span class="kf-coins__icon">${coinArt()}</span>`), this.value);
    this.el.setAttribute('aria-label', `${amount} coins`);
  }

  set(amount: number): void {
    this.value.textContent = formatNumber(amount);
    this.el.setAttribute('aria-label', `${amount} coins`);
  }
}

/** Current fruit indicator: round gold medallion with a portrait and a name plate. */
export class FruitBadge {
  readonly el: HTMLDivElement;
  private readonly name: HTMLSpanElement;

  constructor(fruit = 'Cherry') {
    this.name = h('span', 'kf-fruit__name', fruit);
    const medal = fromHtml(`<span class="kf-fruit__medal">${cherryMascotSvg({ portrait: true })}</span>`);
    this.el = h('div', 'kf-fruit', medal, h('span', 'kf-fruit__plate', h('span', 'kf-fruit__label', 'Playing as'), this.name));
  }

  set(fruit: string): void {
    this.name.textContent = fruit;
  }
}

/** Experience / evolution progress bar with a level star. (Prepared for a later phase.) */
export class XpBar {
  readonly el: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly level: HTMLSpanElement;
  private readonly caption: HTMLSpanElement;

  constructor() {
    this.fill = h('div', 'kf-xp__fill');
    this.level = h('span', 'kf-xp__level', '1');
    this.caption = h('span', 'kf-xp__caption', '');
    const star = h('span', 'kf-xp__star', fromHtml(glyph('star')), this.level);
    this.el = h('div', 'kf-xp', star, h('div', 'kf-xp__track', this.fill, this.caption));
  }

  set(level: number, fraction: number, caption = ''): void {
    this.level.textContent = String(level);
    this.fill.style.transform = `scaleX(${Math.max(0, Math.min(1, fraction)).toFixed(3)})`;
    this.caption.textContent = caption;
  }
}

/** Match countdown badge. Turns red and pulses in the final seconds. (Prepared for a later phase.) */
export class MatchTimer {
  readonly el: HTMLDivElement;
  private readonly text: HTMLSpanElement;

  constructor() {
    this.text = h('span', 'kf-timer__text', '0:00');
    this.el = h('div', 'kf-timer', fromHtml(glyph('clock')), this.text);
  }

  set(secondsLeft: number): void {
    const s = Math.max(0, Math.ceil(secondsLeft));
    this.text.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    this.el.classList.toggle('is-urgent', s <= 10);
  }
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  isPlayer?: boolean;
}

/** Compact ranked list (crown holder at the top). (Prepared for a later phase.) */
export class Leaderboard {
  readonly el: HTMLOListElement;

  constructor() {
    this.el = h('ol', 'kf-board');
  }

  set(entries: LeaderboardEntry[]): void {
    const rows = entries.map((e, i) => {
      const li = h('li', `kf-board__row${e.isPlayer ? ' is-player' : ''}${i === 0 ? ' is-first' : ''}`);
      const rank = h('span', 'kf-board__rank', i === 0 ? fromHtml(glyph('crown')) : String(i + 1));
      li.append(rank, h('span', 'kf-board__name', e.name), h('span', 'kf-board__score', formatNumber(e.score)));
      return li;
    });
    this.el.replaceChildren(...rows);
  }
}

/** Round ability button with a radial cooldown sweep. (Prepared for a later phase.) */
export class AbilityButton {
  readonly el: HTMLButtonElement;
  private readonly sweep: HTMLSpanElement;

  constructor(label: string) {
    this.sweep = h('span', 'kf-ability__cooldown');
    this.el = h('button', 'kf-ability', fromHtml(glyph('bolt')), this.sweep, h('span', 'kf-ability__label', label));
    this.el.type = 'button';
    this.el.setAttribute('aria-label', label);
  }

  /** 0 = ready, 1 = just used. */
  setCooldown(fraction: number): void {
    const f = Math.max(0, Math.min(1, fraction));
    this.sweep.style.setProperty('--cd', `${(f * 360).toFixed(1)}deg`);
    this.el.classList.toggle('is-cooling', f > 0);
  }
}
