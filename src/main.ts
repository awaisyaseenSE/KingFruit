import './styles/main.css';
import { Game } from './core/Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ui = document.getElementById('ui-root') as HTMLElement;

const game = new Game(canvas, ui);
game.start().catch((err) => {
  console.error('[KingFruit] failed to start', err);
  const status = document.querySelector('.loading__status');
  if (status) status.textContent = 'Something went wrong while loading. Please refresh.';
  document.querySelector('.loading')?.classList.add('is-error');
});
