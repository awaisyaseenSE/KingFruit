import { coinArt, glyph } from './art/icons';
import { fruitPortraitSvg } from './art/FruitPortraits';
import type { FruitId } from '../characters/fruits';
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

  private shown = 0;
  private target = 0;

  set(amount: number): void {
    this.shown = this.target = amount;
    this.value.textContent = formatNumber(amount);
    this.el.setAttribute('aria-label', `${amount} coins`);
  }

  /** Count up (or down) to `amount` over about a second; drive with `update(dt)`. */
  animateTo(amount: number): void {
    this.target = amount;
    this.el.setAttribute('aria-label', `${amount} coins`);
    if (amount > this.shown) this.el.classList.add('is-gain');
  }

  update(dt: number): void {
    if (this.shown === this.target) return;
    const diff = this.target - this.shown;
    const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 4)));
    this.shown = Math.abs(step) >= Math.abs(diff) ? this.target : this.shown + step;
    this.value.textContent = formatNumber(this.shown);
    if (this.shown === this.target) this.el.classList.remove('is-gain');
  }
}

/** Current fruit indicator: round gold medallion with a portrait and a name plate. */
export class FruitBadge {
  readonly el: HTMLDivElement;
  private readonly name: HTMLSpanElement;
  private readonly medal: HTMLSpanElement;
  private current: FruitId | null = null;

  constructor(fruit: FruitId = 'cherry', name = 'Cherry') {
    this.name = h('span', 'kf-fruit__name', name);
    this.medal = h('span', 'kf-fruit__medal');
    this.el = h('div', 'kf-fruit', this.medal, h('span', 'kf-fruit__plate', h('span', 'kf-fruit__label', 'Playing as'), this.name));
    this.set(fruit, name);
  }

  set(fruit: FruitId, name: string): void {
    this.name.textContent = name;
    if (fruit !== this.current) {
      this.current = fruit;
      this.medal.innerHTML = fruitPortraitSvg(fruit);
      this.el.dataset.fruit = fruit;
    }
  }
}

/** Evolution XP bar: stage star, animated fill with caption, and the next fruit's portrait. */
export class XpBar {
  readonly el: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly level: HTMLSpanElement;
  private readonly caption: HTMLSpanElement;
  private readonly next: HTMLSpanElement;
  private readonly nextLabel: HTMLSpanElement;
  private nextFruit: FruitId | 'max' | null = null;
  private lastFraction = -1;

  constructor() {
    this.fill = h('div', 'kf-xp__fill');
    this.level = h('span', 'kf-xp__level', '1');
    this.caption = h('span', 'kf-xp__caption', '');
    this.next = h('span', 'kf-xp__next-icon');
    this.nextLabel = h('span', 'kf-xp__next-label', 'Next');
    const star = h('span', 'kf-xp__star', fromHtml(glyph('star')), this.level);
    const track = h('div', 'kf-xp__track', this.fill, this.caption);
    this.el = h('div', 'kf-xp', star, track, h('span', 'kf-xp__next', this.next, this.nextLabel));
  }

  /** `next` = upcoming fruit (portrait) or 'max' at the final stage. */
  set(level: number, fraction: number, caption = '', next?: FruitId | 'max', nextName = ''): void {
    this.level.textContent = String(level);
    const f = Math.max(0, Math.min(1, fraction));
    this.fill.style.transform = `scaleX(${f.toFixed(3)})`;
    if (f > this.lastFraction && this.lastFraction >= 0) {
      this.el.classList.remove('is-gain');
      void this.el.offsetWidth;
      this.el.classList.add('is-gain');
    }
    this.lastFraction = f;
    this.caption.textContent = caption;
    if (next && next !== this.nextFruit) {
      this.nextFruit = next;
      this.next.innerHTML = next === 'max' ? glyph('crown') : fruitPortraitSvg(next);
      this.el.classList.toggle('is-max', next === 'max');
    }
    this.nextLabel.textContent = next === 'max' ? 'Max' : nextName ? `Next` : '';
    this.next.title = nextName;
  }

  /** Forget the previous fill so a session reset doesn't play the gain pulse. */
  resetPulse(): void {
    this.lastFraction = -1;
    this.el.classList.remove('is-gain');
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
  /** Evolution stage (0..5), shown as a small level chip. */
  stage?: number;
  /** Accent colour dot. */
  color?: string;
  /** Currently holding the Golden Crown. */
  crown?: boolean;
  /** Displayed rank (defaults to the row position). */
  rank?: number;
}

/** Compact ranked list. Rows are reused; only changed text is written. */
export class Leaderboard {
  readonly el: HTMLOListElement;
  private rows: Array<{ li: HTMLLIElement; rank: HTMLSpanElement; dot: HTMLSpanElement; name: HTMLSpanElement; lv: HTMLSpanElement; score: HTMLSpanElement; key: string }> = [];

  constructor() {
    this.el = h('ol', 'kf-board');
  }

  set(entries: LeaderboardEntry[]): void {
    while (this.rows.length < entries.length) {
      const rank = h('span', 'kf-board__rank');
      const dot = h('span', 'kf-board__dot');
      const name = h('span', 'kf-board__name');
      const lv = h('span', 'kf-board__lv');
      const score = h('span', 'kf-board__score');
      const li = h('li', 'kf-board__row', rank, dot, name, lv, score);
      this.el.append(li);
      this.rows.push({ li, rank, dot, name, lv, score, key: '' });
    }
    this.rows.forEach((r, i) => {
      const e = entries[i];
      r.li.hidden = !e;
      if (!e) return;
      const rank = e.rank ?? i + 1;
      const key = `${rank}|${e.name}|${e.score}|${e.stage}|${e.crown}|${e.isPlayer}|${e.color}`;
      if (key === r.key) return;
      r.key = key;
      r.li.className = `kf-board__row${e.isPlayer ? ' is-player' : ''}${rank === 1 ? ' is-first' : ''}${e.crown ? ' has-crown' : ''}`;
      if (e.crown) r.rank.innerHTML = glyph('crown');
      else r.rank.textContent = String(rank);
      r.dot.style.background = e.color ?? 'transparent';
      r.name.textContent = e.name;
      r.lv.textContent = e.stage !== undefined ? `Lv${e.stage + 1}` : '';
      r.score.textContent = formatNumber(e.score);
    });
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
