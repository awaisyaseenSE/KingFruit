import { glyph, type GlyphName } from './art/icons';
import { fromHtml, h } from './dom';
import { Leaderboard, MatchTimer, type LeaderboardEntry } from './components';
import type { PowerUpKind } from '../gameplay/MatchConfig';
import { POWERUPS, POWERUP_KINDS } from '../gameplay/MatchConfig';

/**
 * Competitive HUD layer (Phase 4), mounted inside the gameplay HUD so it shows, hides and
 * pauses with it:
 *
 *   top centre   match clock; Golden Crown status with the defence countdown bar
 *   top right    rank + compact live leaderboard (top 5, plus you if lower)
 *   under XP     active power-ups with a draining ring
 *   world        name tags (red = can absorb you, green = you can absorb them), crown arrow
 *   centre       3-2-1-GO countdown, event toasts, danger / steal meters
 *   bottom       one-off contextual tips
 *
 * Every timer advances in `update(dt)` on game time, so pausing freezes the HUD too.
 */

export type Relation = 'danger' | 'prey' | 'equal';

export interface TagData {
  id: number;
  name: string;
  x: number;
  y: number;
  visible: boolean;
  relation: Relation;
  stage: number;
  color: string;
  crown: boolean;
  /** 0..1 absorb / steal progress shown under the name. */
  progress: number;
  dist: number;
}

const POWER_GLYPH: Record<PowerUpKind, GlyphName> = { speed: 'bolt', shield: 'shield', magnet: 'magnet', double: 'doubleStar' };

interface Tag {
  el: HTMLDivElement;
  name: HTMLSpanElement;
  lv: HTMLSpanElement;
  bar: HTMLSpanElement;
  key: string;
}

export class MatchHud {
  readonly root: HTMLDivElement;
  readonly timer: MatchTimer;
  readonly board: Leaderboard;
  private readonly rank: HTMLDivElement;
  private readonly objective: HTMLDivElement;
  private readonly objectiveText: HTMLSpanElement;
  private readonly defenseFill: HTMLDivElement;
  private readonly defenseTime: HTMLSpanElement;
  private readonly powers: Record<PowerUpKind, HTMLDivElement> = {} as Record<PowerUpKind, HTMLDivElement>;
  private readonly tags: Tag[] = [];
  private readonly tagLayer: HTMLDivElement;
  private readonly arrow: HTMLDivElement;
  private readonly countdown: HTMLDivElement;
  private countdownLast = '';
  private readonly toast: HTMLDivElement;
  private toastLife = 0;
  private readonly tip: HTMLDivElement;
  private readonly tipText: HTMLSpanElement;
  private tipLife = 0;
  private readonly tipQueue: string[] = [];
  private readonly shownTips = new Set<string>();
  private readonly danger: HTMLDivElement;
  private readonly meter: HTMLDivElement;
  private readonly meterFill: HTMLDivElement;
  private readonly meterLabel: HTMLSpanElement;
  /** Dash readiness: a HUD chip (keyboard) and, on touch devices, the Dash button itself. */
  private readonly dashChip: HTMLDivElement;
  private dashButton: HTMLElement | null = null;
  private dashKey = '';

  constructor(hudRoot: HTMLElement, topCenter: HTMLElement, topRight: HTMLElement, underXp: HTMLElement) {
    this.root = hudRoot as HTMLDivElement;

    // Clock and crown objective.
    this.timer = new MatchTimer();
    this.timer.el.classList.add('hud__timer');
    this.objectiveText = h('span', 'objective__text');
    this.defenseFill = h('div', 'objective__fill');
    this.defenseTime = h('span', 'objective__time');
    this.objective = h(
      'div',
      'objective',
      h('span', 'objective__icon', fromHtml(glyph('crown'))),
      h('div', 'objective__main', this.objectiveText, h('div', 'objective__bar', this.defenseFill, this.defenseTime)),
    );
    this.objective.hidden = true;
    topCenter.append(this.timer.el, this.objective);

    // Rank + leaderboard.
    this.rank = h('div', 'hud__rank');
    this.board = new Leaderboard();
    this.board.el.classList.add('hud__board');
    topRight.append(h('div', 'hud__standings', this.rank, this.board.el));

    // Power-up slots.
    const slots = h('div', 'hud__powers');
    for (const k of POWERUP_KINDS) {
      const el = h('div', `power-slot power-slot--${k}`, fromHtml(glyph(POWER_GLYPH[k])));
      el.style.setProperty('--c', POWERUPS[k].color);
      el.setAttribute('aria-label', POWERUPS[k].name);
      el.hidden = true;
      this.powers[k] = el;
      slots.append(el);
    }
    underXp.append(slots);

    // World-space layers.
    this.tagLayer = h('div', 'name-tags');
    this.arrow = h('div', 'crown-arrow', fromHtml(glyph('arrow')), h('span', 'crown-arrow__crown', fromHtml(glyph('crown'))));
    this.arrow.hidden = true;
    this.countdown = h('div', 'countdown');
    this.toast = h('div', 'match-toast');
    this.tipText = h('span', 'tip__text');
    this.tip = h('div', 'match-tip', h('span', 'tip__badge', 'Tip'), this.tipText);
    this.danger = h('div', 'danger-vignette');
    this.meterFill = h('div', 'meter__fill');
    this.meterLabel = h('span', 'meter__label');
    this.meter = h('div', 'meter', this.meterLabel, h('div', 'meter__track', this.meterFill));
    this.dashChip = h('div', 'dash-chip', h('span', 'dash-chip__ring'), h('span', 'dash-chip__icon', fromHtml(glyph('dash'))), h('span', 'dash-chip__key', 'Shift'));
    this.dashChip.setAttribute('aria-label', 'Dash (Shift)');
    this.root.append(this.dashChip);
    this.meter.hidden = true;
    this.root.prepend(this.danger, this.tagLayer);
    this.root.append(this.arrow, this.countdown, this.toast, this.meter, this.tip);
  }

  /** Clear transient state for a new match. */
  reset(): void {
    this.dashKey = '';
    this.objective.hidden = true;
    this.objective.className = 'objective';
    this.countdown.className = 'countdown';
    this.countdownLast = '';
    this.toastLife = 0;
    this.toast.classList.remove('is-on');
    this.tipLife = 0;
    this.tipQueue.length = 0;
    this.tip.classList.remove('is-on');
    this.meter.hidden = true;
    this.danger.style.opacity = '0';
    for (const k of POWERUP_KINDS) this.powers[k].hidden = true;
    for (const t of this.tags) t.el.hidden = true;
    this.arrow.hidden = true;
  }

  setClock(secondsLeft: number, visible: boolean): void {
    this.timer.el.hidden = !visible;
    this.timer.set(secondsLeft);
  }

  setCountdown(value: number, active: boolean): void {
    const label = !active ? '' : value > 0 ? String(Math.ceil(value)) : 'GO!';
    if (label === this.countdownLast) return;
    this.countdownLast = label;
    this.countdown.textContent = label;
    this.countdown.className = 'countdown';
    if (label) {
      void this.countdown.offsetWidth;
      this.countdown.classList.add('is-on', label === 'GO!' ? 'is-go' : 'is-num');
    }
  }

  /** Crown status pill. `text` empty hides it; `fraction` < 0 hides the defence bar. */
  setObjective(text: string, fraction: number, seconds: number, mode: 'spawn' | 'held' | 'mine' | 'idle'): void {
    this.objective.hidden = !text;
    if (!text) return;
    this.objectiveText.textContent = text;
    this.objective.className = `objective objective--${mode}`;
    const bar = this.objective.querySelector('.objective__bar') as HTMLElement;
    bar.hidden = fraction < 0;
    if (fraction >= 0) {
      this.defenseFill.style.transform = `scaleX(${Math.min(1, fraction).toFixed(3)})`;
      this.defenseTime.textContent = `${Math.ceil(seconds)}s`;
    }
  }

  setStandings(rank: number, total: number, entries: LeaderboardEntry[]): void {
    this.rank.innerHTML = `<span class="hud__rank-label">Rank</span><b>#${rank}</b><span class="hud__rank-of">/ ${total}</span>`;
    this.board.set(entries);
  }

  setPowers(power: Record<PowerUpKind, number>): void {
    for (const k of POWERUP_KINDS) {
      const el = this.powers[k];
      const t = power[k];
      el.hidden = t <= 0;
      if (t > 0) el.style.setProperty('--p', `${((t / POWERUPS[k].duration) * 360).toFixed(1)}deg`);
      el.classList.toggle('is-ending', t > 0 && t < 2);
    }
  }

  /**
   * Touch devices draw dash readiness on the Dash button (the keyboard chip is hidden); `null`
   * keeps the chip.
   */
  bindDashButton(button: HTMLElement | null): void {
    this.dashButton = button;
    this.dashChip.hidden = button !== null;
  }

  /**
   * Dash readiness: `ready` 0..1 (1 = can dash), `blocked` while carrying the crown, `active`
   * during the burst. Written only when something visible changes.
   */
  setDash(ready: number, active: boolean, blocked: boolean): void {
    const deg = Math.round(ready * 90) * 4;
    const key = `${deg}|${active ? 1 : 0}|${blocked ? 1 : 0}`;
    if (key === this.dashKey) return;
    this.dashKey = key;
    const el = this.dashButton ?? this.dashChip;
    el.style.setProperty('--p', `${deg}deg`);
    el.classList.toggle('is-ready', ready >= 1 && !blocked);
    el.classList.toggle('is-active', active);
    el.classList.toggle('is-blocked', blocked);
  }

  /** Danger (being absorbed) or steal progress meter for the player; null hides it. */
  setMeter(kind: 'danger' | 'steal' | 'absorb' | null, progress: number, label = ''): void {
    this.meter.hidden = kind === null;
    this.danger.style.opacity = kind === 'danger' ? String(0.35 + progress * 0.65) : '0';
    if (!kind) return;
    this.meter.className = `meter meter--${kind}`;
    this.meterLabel.textContent = label;
    this.meterFill.style.transform = `scaleX(${Math.min(1, progress).toFixed(3)})`;
  }

  setTags(list: readonly TagData[]): void {
    while (this.tags.length < list.length) {
      const name = h('span', 'tag__name');
      const lv = h('span', 'tag__lv');
      const bar = h('span', 'tag__bar');
      const el = h('div', 'tag', h('span', 'tag__row', lv, name), h('span', 'tag__track', bar));
      this.tagLayer.append(el);
      this.tags.push({ el, name, lv, bar, key: '' });
    }
    this.tags.forEach((t, i) => {
      const d = list[i];
      if (!d || !d.visible) {
        t.el.hidden = true;
        return;
      }
      t.el.hidden = false;
      const key = `${d.name}|${d.relation}|${d.stage}|${d.crown}|${d.color}`;
      if (key !== t.key) {
        t.key = key;
        t.name.textContent = d.name;
        t.lv.textContent = d.crown ? '♛' : `${d.stage + 1}`;
        t.el.className = `tag tag--${d.relation}${d.crown ? ' tag--crown' : ''}`;
        t.el.style.setProperty('--accent', d.color);
      }
      const scale = Math.max(0.65, Math.min(1, 14 / Math.max(1, d.dist)));
      t.el.style.transform = `translate(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      t.el.classList.toggle('has-progress', d.progress > 0.01);
      if (d.progress > 0.01) t.bar.style.transform = `scaleX(${Math.min(1, d.progress).toFixed(3)})`;
    });
  }

  /** Off-screen pointer toward the crown (or its holder). */
  setArrow(visible: boolean, x = 0, y = 0, angle = 0): void {
    this.arrow.hidden = !visible;
    if (visible) this.arrow.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    if (visible) (this.arrow.firstElementChild as HTMLElement).style.transform = `rotate(${angle.toFixed(3)}rad)`;
  }

  /** Short centred event message. */
  showToast(html: string, tone: 'gold' | 'red' | 'green' | 'cream' = 'cream', seconds = 2.6): void {
    this.toast.innerHTML = html;
    this.toast.className = `match-toast match-toast--${tone}`;
    void this.toast.offsetWidth;
    this.toast.classList.add('is-on');
    this.toastLife = seconds;
  }

  /** Contextual tip, shown once per page session (queued, one at a time). */
  tipOnce(key: string, text: string): void {
    if (this.shownTips.has(key)) return;
    this.shownTips.add(key);
    this.tipQueue.push(text);
  }

  /**
   * `holdTips`: don't start the next queued tip yet (touch layouts, while the control hints share
   * the same part of the screen). A tip already showing finishes normally.
   */
  update(dt: number, holdTips = false): void {
    if (this.toastLife > 0) {
      this.toastLife -= dt;
      if (this.toastLife <= 0) this.toast.classList.remove('is-on');
    }
    if (this.tipLife > 0) {
      this.tipLife -= dt;
      if (this.tipLife <= 0) this.tip.classList.remove('is-on');
    } else if (this.tipQueue.length && !holdTips) {
      this.tipText.textContent = this.tipQueue.shift()!;
      this.tip.classList.add('is-on');
      this.tipLife = 5;
    }
  }
}
