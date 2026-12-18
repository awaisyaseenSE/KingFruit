import './styles/main.css';
import { Game } from './core/Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ui = document.getElementById('ui-root') as HTMLElement;

// Mobile: no browser zoom, callouts or scrolling while playing (iOS Safari ignores
// user-scalable=no for pinches; these keep the page fixed). UI scroll areas still scroll.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend'] as const) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false });
document.addEventListener(
  'touchmove',
  (e) => {
    // Allow scrolling only inside elements that are meant to scroll (panel bodies, shop grid).
    const scroller = (e.target as Element | null)?.closest?.('.kf-panel__body, .wardrobe__grid, .results__body');
    if (!scroller) e.preventDefault();
  },
  { passive: false },
);

const game = new Game(canvas, ui);
game.start().catch((err) => {
  console.error('[KingFruit] failed to start', err);
  const status = document.querySelector('.loading__status');
  if (status) status.textContent = 'Something went wrong while loading. Please refresh.';
  document.querySelector('.loading')?.classList.add('is-error');
});
