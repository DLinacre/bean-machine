/* Bean Machine — entry point
 * Bootstrap, PWA service-worker registration with a visible update flow,
 * and a last-resort error reporter (never takes the game loop down). */

import { Game } from './game.js';

/** Small transient toast used for SW updates and runtime errors. */
function toast(message, { action, onAction, durationMs } = {}) {
  let el = document.getElementById('bm-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'bm-toast';
    el.className = 'bm-toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = '';
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);
  let btn = el.querySelector('button');
  if (btn) btn.remove();
  if (action && onAction) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = action;
    btn.addEventListener('click', () => { hide(); onAction(); });
    el.appendChild(btn);
  }
  el.classList.add('show');
  let timer = null;
  const hide = () => {
    if (timer) clearTimeout(timer);
    el.classList.remove('show');
  };
  if (durationMs !== 0) timer = setTimeout(hide, durationMs || 6000);
  return hide;
}
window.bmToast = toast; // available to game.js for reconnection messages

window.addEventListener('DOMContentLoaded', () => {
  // ── last-resort error reporter: attach BEFORE boot so a constructor
  // failure on any device shows a visible message instead of a dead page
  const reportError = (what) => {
    // eslint-disable-next-line no-console
    console.error('[bean-machine]', what);
    try {
      toast(`Something went wrong — ${what && what.message ? what.message : what}`, { durationMs: 0 });
    } catch { /* toast itself failed; console already has it */ }
  };
  window.addEventListener('error', (e) => reportError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));

  try {
    window.beanGame = new Game();
  } catch (err) {
    reportError(err);
  }

  // ── service worker: register + explicit update flow (no stuck caches)
  // independent of Game boot so a broken boot can still receive fixes
  if ('serviceWorker' in navigator) {
    // first-ever visit has no controller — don't auto-reload those users
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const promptUpdate = () => {
        toast('A new version of Bean Machine is ready.', {
          action: 'Update',
          durationMs: 0, // stays until acted on or replaced
          onAction: () => {
            if (!reg.waiting) return;
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          },
        });
      };
      if (reg.waiting) promptUpdate();
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) promptUpdate();
        });
      });
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;
        reloading = true;
        window.location.reload();
      });
    }).catch((err) => {
      // eslint-disable-next-line no-console
      console.warn('[bean-machine] service worker unavailable:', err);
    });
  }
});

// prevent iOS bounce/zoom gestures during play
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
