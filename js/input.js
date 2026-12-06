/* =========================================================================
 * Bean Machine — input
 * Touch: drag horizontally to steer, tap to rotate CW, swipe down to slam,
 *        swipe up to rotate CCW, hold bottom zone for soft drop.
 * Keyboard: ←/→ move, ↓ soft drop, Z/↑ CCW, X/Space/CW rotate, Shift slam.
 * Emits action codes consumed by the engine: L R CW CCW D+ D- SLAM
 * ========================================================================= */

/**
 * True for taps that belong to the UI (buttons, links, form fields).
 * Those must keep the browser's native touch → click synthesis — cancelling
 * touchstart on them would make every menu button dead on real phones.
 */
function isUiControl(target) {
  return !!(target && typeof target.closest === 'function' &&
    target.closest('button, a, input, textarea, select, label'));
}

export class Input {
  /**
   * @param {HTMLElement} el  element that captures touch (usually window/canvas)
   * @param {(action:string)=>void} emit
   */
  constructor(el, emit) {
    this.el = el;
    this.emit = emit;
    this.enabled = true;
    this.zone = null;       // rect the current pointer is bound to (for 2P split)
    this.pointerZone = new Map(); // pointerId -> zone id
    this.softHeld = { main: false, foe: false }; // per-zone soft-drop state
    this.lastTaps = new Map(); // zone -> timestamp for double-tap rotate-ccw
    this.zoneResolver = null;  // (x, y) -> 'main' | 'foe'
    this.keyZone = null;       // (key) -> 'main' | 'foe' (local 2P keyboard split)

    this._bind();
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) this._releaseSoft();
  }

  /** Map a pointer position to a player zone ('main' | 'foe'). */
  setZoneResolver(fn) { this.zoneResolver = fn; }
  /** Map a keyboard key to a player zone (local 2P: P2 keys → 'foe'). */
  setKeyZone(fn) { this.keyZone = fn; }

  _bind() {
    const el = this.el;
    const opts = { passive: false };

    el.addEventListener('touchstart', (e) => {
      // UI controls keep native behaviour (tap → click) — never swallow them
      if (isUiControl(e.target)) return;
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const zone = this.zoneResolver
          ? this.zoneResolver(t.clientX, t.clientY)
          : 'main';
        this.pointerZone.set(t.identifier, zone);
        this._startGesture(t, zone);
      }
      e.preventDefault();
    }, opts);

    el.addEventListener('touchmove', (e) => {
      if (isUiControl(e.target)) return;
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const zone = this.pointerZone.get(t.identifier) || 'main';
        this._moveGesture(t, zone);
      }
      e.preventDefault();
    }, opts);

    el.addEventListener('touchend', (e) => {
      if (isUiControl(e.target)) return;
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const zone = this.pointerZone.get(t.identifier) || 'main';
        this._endGesture(t, zone);
        this.pointerZone.delete(t.identifier);
      }
      e.preventDefault();
    }, opts);

    el.addEventListener('touchcancel', (e) => {
      for (const t of e.changedTouches) {
        this._endGesture(t, this.pointerZone.get(t.identifier) || 'main', true);
        this.pointerZone.delete(t.identifier);
      }
    });

    // mouse fallback (desktop testing)
    let mouseDown = false;
    el.addEventListener('mousedown', (e) => {
      if (isUiControl(e.target)) return; // clicking a button must not gesture
      if (!this.enabled) return;
      mouseDown = true;
      this._startGesture({ clientX: e.clientX, clientY: e.clientY, identifier: 'mouse' }, 'main');
    });
    el.addEventListener('mousemove', (e) => {
      if (!mouseDown || !this.enabled) return;
      this._moveGesture({ clientX: e.clientX, clientY: e.clientY, identifier: 'mouse' }, 'main');
    });
    window.addEventListener('mouseup', (e) => {
      if (!mouseDown) return;
      mouseDown = false;
      this._endGesture({ clientX: e.clientX, clientY: e.clientY, identifier: 'mouse' }, 'main');
    });

    // keyboard — zone-aware for local 2P (P1: arrows/Z/X/Shift,
    // P2: A/D move · S soft · W CCW · E CW · F slam)
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      // never swallow typing in text fields (room-code entry etc.)
      const tgt = e.target;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' ||
                  tgt.tagName === 'SELECT' || tgt.isContentEditable)) {
        if (e.key === 'Escape') window.dispatchEvent(new CustomEvent('bm:pause'));
        return;
      }
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const zone = this.keyZone ? this.keyZone(key) : 'main';
      if (e.repeat) {
        if (key === 'ArrowLeft' || key === 'a' || key === 'ArrowRight' || key === 'd') {
          this.emitTo(zone, key === 'ArrowLeft' || key === 'a' ? 'L' : 'R');
          e.preventDefault();
        }
        return;
      }
      switch (key) {
        case 'ArrowLeft': case 'a': this.emitTo(zone, 'L'); break;
        case 'ArrowRight': case 'd': this.emitTo(zone, 'R'); break;
        case 'ArrowDown': case 's':
          if (!this.softHeld[zone]) { this.softHeld[zone] = true; this.emitTo(zone, 'D+'); }
          break;
        case 'ArrowUp': case 'w': this.emitTo(zone, 'CCW'); break;
        case 'z': case 'Z': this.emitTo(zone, 'CCW'); break;
        case 'x': case 'X': case ' ': case 'c': case 'C': this.emitTo(zone, 'CW'); break;
        case 'e': this.emitTo(zone, 'CW'); break;
        case 'q': this.emitTo(zone, 'CCW'); break;
        case 'f': this.emitTo(zone, 'SLAM'); break;
        case 'Shift': this.emitTo(zone, 'SLAM'); break;
        case 'p': case 'P': case 'Escape':
          window.dispatchEvent(new CustomEvent('bm:pause'));
          break;
        default: return;
      }
      e.preventDefault();
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === 'ArrowDown' || key === 's') {
        const zone = this.keyZone ? this.keyZone(key) : 'main';
        if (this.softHeld[zone]) { this.softHeld[zone] = false; this.emitTo(zone, 'D-'); }
      }
    });
  }

  /* ---------------- gesture logic ---------------- */

  _startGesture(t, zone) {
    this.startX = t.clientX;
    this.startY = t.clientY;
    this.startT = performance.now();
    this.moved = false;
    this.dragCol = null;
    this.zone = zone;
    this._zoneState = this._zoneState || {};
    this._zoneState[zone] = {
      startX: t.clientX, startY: t.clientY, startT: performance.now(),
      moved: false, dragging: false, soft: false,
    };
  }

  _moveGesture(t, zone) {
    const st = this._zoneState && this._zoneState[zone];
    if (!st) return;
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;
    if (!st.moved && Math.abs(dx) > 14) st.moved = true;

    // horizontal steering: piece follows finger, quantised to columns
    if (st.moved && Math.abs(dx) > Math.abs(dy) * 0.8) {
      if (!st.dragging) { st.dragging = true; st.lastEmitX = st.startX; }
      const step = Math.round((t.clientX - st.startX) / STEPPX);
      if (st.stepCol === undefined) st.stepCol = 0;
      while (st.stepCol < step) { this.emitTo(zone, 'R'); st.stepCol++; }
      while (st.stepCol > step) { this.emitTo(zone, 'L'); st.stepCol--; }
    }

    // downward slam: fast swipe down
    if (!st.slammed && dy > 70 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      st.slammed = true;
      this.emitTo(zone, 'SLAM');
      st.soft = false;
      this.emitTo(zone, 'D-');
    }

    // upward rotate
    if (!st.rotated && dy < -64 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      st.rotated = true;
      this.emitTo(zone, 'CCW');
    }

    // hold-to-soft-drop once mostly settled
    if (!st.soft && st.dragging && dy > 24 && Math.abs(dx) < Math.abs(dy) * 0.7 && !st.slammed) {
      st.soft = true;
      this.emitTo(zone, 'D+');
    }
  }

  _endGesture(t, zone, cancelled) {
    const st = this._zoneState && this._zoneState[zone];
    if (!st) return;
    const dt = performance.now() - st.startT;
    const dx = Math.abs(t.clientX - st.startX);
    const dy = Math.abs(t.clientY - st.startY);

    if (st.soft) this.emitTo(zone, 'D-');

    if (!cancelled && !st.moved && !st.slammed && !st.rotated && dt < 260 && dx < 14 && dy < 14) {
      // tap → rotate CW; double-tap → rotate CCW
      const now = performance.now();
      const last = this.lastTaps.get(zone) || 0;
      if (now - last < 280) {
        this.emitTo(zone, 'CCW');
        this.lastTaps.set(zone, 0);
      } else {
        this.emitTo(zone, 'CW');
        this.lastTaps.set(zone, now);
      }
    }
    this._zoneState[zone] = null;
  }

  emitTo(zone, action) {
    // zone lets the game route input to the right player ('main' | 'foe')
    this.emit(action, zone);
  }

  _releaseSoft() {
    for (const z of ['main', 'foe']) {
      if (this.softHeld[z]) { this.softHeld[z] = false; this.emitTo(z, 'D-'); }
    }
    if (this._zoneState) {
      for (const z of Object.keys(this._zoneState)) {
        const st = this._zoneState[z];
        if (st && st.soft) this.emitTo(z, 'D-');
        this._zoneState[z] = null;
      }
    }
  }
}

const STEPPX = 34; // finger travel per column
