import { AbilityButton, CoinCounter, FruitBadge, Leaderboard, MatchTimer, XpBar } from './components';
import { button, h, iconButton } from './dom';
import { Modal } from './Modal';

/**
 * Debug-only gallery (`?debug&uikit`) for reviewing the design system, including components
 * prepared for later phases. Sample values here are clearly preview data and never appear in
 * gameplay.
 */
export function openUiKitPreview(host: HTMLElement): void {
  const modal = new Modal(host, { title: 'UI Kit Preview', className: 'uikit' });
  modal.onDismiss = () => modal.close();

  const xp = new XpBar();
  xp.set(3, 0.62, '62 / 125 XP', 'mango', 'Mango');
  const timer = new MatchTimer();
  timer.set(154);
  const urgent = new MatchTimer();
  urgent.set(8);
  const board = new Leaderboard();
  board.set([
    { name: 'Mango', score: 1240 },
    { name: 'You', score: 980, isPlayer: true },
    { name: 'Orange', score: 610 },
  ]);
  const ability = new AbilityButton('Sugar Rush');
  ability.setCooldown(0.35);

  const row = (label: string, ...els: HTMLElement[]) =>
    h('div', 'uikit__row', h('div', 'uikit__label', label), h('div', 'uikit__items', ...els));

  modal.body.append(
    h('p', 'uikit__note', 'Debug preview with sample data. Components marked "later" are not shown in gameplay yet.'),
    row(
      'Buttons',
      button({ label: 'Play', icon: 'play', variant: 'gold', size: 'md' }),
      button({ label: 'Resume', variant: 'green', size: 'md' }),
      button({ label: 'Settings', variant: 'cream', size: 'md' }),
      button({ label: 'Quit', variant: 'red', size: 'md' }),
      button({ label: 'Forest', variant: 'forest', size: 'md' }),
      iconButton({ icon: 'pause', variant: 'cream', ariaLabel: 'Pause' }),
      iconButton({ icon: 'close', variant: 'red', size: 'sm', ariaLabel: 'Close' }),
    ),
    row('Coins · Fruit', new CoinCounter(1250).el, new FruitBadge('cherry', 'Cherry').el),
    row('XP bar', xp.el),
    row('Match timer (later)', timer.el, urgent.el),
    row('Leaderboard (later)', board.el),
    row('Ability (later)', h('div', 'uikit__ability', ability.el)),
  );
  modal.footer.append(button({ label: 'Close', variant: 'green', size: 'md', onClick: () => modal.close() }));
  modal.open();
}
