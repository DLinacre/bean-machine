/* Bean Machine — entry point */
import { Game } from './game.js';

window.addEventListener('DOMContentLoaded', () => {
  window.beanGame = new Game();
});

// prevent iOS bounce/zoom gestures during play
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
