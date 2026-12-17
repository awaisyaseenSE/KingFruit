import { fruitPortraitSvg } from './art/FruitPortraits';
import { glyph } from './art/icons';
import { button, fromHtml, h } from './dom';
import type { FruitId } from '../characters/fruits';
import { STAGES } from '../gameplay/Evolution';
import type { MatchResult } from '../gameplay/Match';
import { RANKING_RULES } from '../gameplay/MatchConfig';

/**
 * Victory / defeat results. Every number comes from the finished match: rank, XP, fruit,
 * absorptions, crown time and duration. The headline distinguishes a crown defence from a
 * time-out win, and the time-out ranking rule is spelled out.
 */
export class ResultsScreen {
  readonly root: HTMLDivElement;
  private readonly heading: HTMLDivElement;
  private readonly portrait: HTMLDivElement;
  private readonly winnerName: HTMLDivElement;
  private readonly badge: HTMLDivElement;
  private readonly reason: HTMLParagraphElement;
  private readonly cards: HTMLDivElement;
  private readonly table: HTMLOListElement;
  private readonly rule: HTMLParagraphElement;
  private hideTimer = 0;

  constructor(host: HTMLElement, actions: { playAgain: () => void; mainMenu: () => void }) {
    this.root = h('div', 'results');
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.heading = h('div', 'results__heading');
    const laurel = (side: string) => `<svg class="results__laurel results__laurel--${side}" viewBox="0 0 40 60" aria-hidden="true">${Array.from(
      { length: 5 },
      (_, i) => `<ellipse cx="${20 + (side === 'l' ? -1 : 1) * (6 - i)}" cy="${50 - i * 10}" rx="5" ry="9" transform="rotate(${(side === 'l' ? -1 : 1) * (35 - i * 4)} ${20} ${50 - i * 10})" fill="#ffc83d" stroke="#7a3f06" stroke-width="2"/>`,
    ).join('')}</svg>`;
    const banner = h('div', 'results__banner', fromHtml(laurel('l')), this.heading, fromHtml(laurel('r')));
    this.portrait = h('div', 'results__portrait');
    this.winnerName = h('div', 'results__winner');
    this.badge = h('div', 'results__badge');
    this.reason = h('p', 'results__reason');
    this.cards = h('div', 'results__cards');
    this.table = h('ol', 'results__table');
    this.rule = h('p', 'results__rule', RANKING_RULES);
    const again = button({ label: 'Play Again', icon: 'play', variant: 'gold', size: 'lg', sound: 'play', onClick: () => actions.playAgain() });
    again.classList.add('results__again');
    again.dataset.autofocus = '';
    const menu = button({ label: 'Main Menu', icon: 'home', variant: 'cream', size: 'md', onClick: () => actions.mainMenu() });
    const hero = h('div', 'results__hero', h('div', 'results__medal', this.portrait, h('span', 'results__crown', fromHtml(glyph('crown')))), this.winnerName, this.badge);
    const panel = h(
      'section',
      'results__panel',
      banner,
      h('div', 'results__body', hero, h('div', 'results__info', this.reason, this.cards, this.table, this.rule)),
      h('div', 'results__actions', again, menu),
    );
    this.root.append(h('div', 'results__scrim'), h('div', 'results__rays'), panel);
    host.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  show(r: MatchResult, playerId: number): void {
    window.clearTimeout(this.hideTimer);
    const me = r.standings.find((s) => s.id === playerId)!;
    const win = r.standings[0];
    const victory = win.id === playerId;
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    this.root.className = `results ${victory ? 'is-victory' : 'is-defeat'} is-${r.reason}`;
    this.heading.textContent = victory ? 'Victory!' : r.reason === 'timeout' ? "Time's Up!" : 'Try Again!';
    const fruit = STAGES[win.stage].id as FruitId;
    this.portrait.innerHTML = fruitPortraitSvg(fruit);
    this.winnerName.textContent = victory ? `You · ${STAGES[win.stage].name}` : `${win.name} · ${STAGES[win.stage].name}`;
    this.badge.textContent = r.reason === 'crown' ? 'Crown defended' : 'Time-out win';
    if (r.reason === 'crown') {
      this.reason.textContent = victory
        ? 'You held the Golden Crown for 20 seconds. Long live the King!'
        : `${win.name} held the Golden Crown for 20 seconds. You finished #${me.rank} of ${r.standings.length}.`;
    } else {
      this.reason.textContent = victory
        ? "Time's up and nobody defended the crown: you finished with the most XP!"
        : `Time's up and nobody defended the crown. ${win.name} finished with the most XP; you placed #${me.rank} of ${r.standings.length}.`;
    }
    const card = (icon: string, value: string, label: string) => `<div class="results__card">${icon}<b>${value}</b><span>${label}</span></div>`;
    this.cards.innerHTML = [
      card(glyph('star'), `#${me.rank}`, `of ${r.standings.length}`),
      card(glyph('sparkle'), String(me.xp), 'XP'),
      card(glyph('bolt'), String(me.collected), 'Fruit'),
      card(glyph('crown'), `${Math.floor(me.crownTime)}s`, 'Crown'),
      card(glyph('clock'), fmt(r.duration), 'Match'),
    ].join('');
    const top = r.standings.slice(0, 5);
    if (!top.some((s) => s.id === playerId)) top.push(me);
    this.table.innerHTML = top
      .map(
        (s) =>
          `<li class="${s.id === playerId ? 'is-player' : ''}"><span class="r">${s.rank}</span><span class="n">${s.id === playerId ? 'You' : s.name}</span><span class="l">Lv${s.stage + 1}</span><span class="x">${s.xp} XP</span></li>`,
      )
      .join('');
    this.root.hidden = false;
    void this.root.offsetWidth;
    this.root.classList.add('is-open');
    (this.root.querySelector('[data-autofocus]') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  hide(): void {
    this.root.classList.remove('is-open');
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => (this.root.hidden = true), 300);
  }
}
