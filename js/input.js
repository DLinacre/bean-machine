/* =========================================================================
 * Bean Machine — input
 * Touch: drag horizontally to steer, tap to rotate CW, swipe down to slam,
 *        swipe up to rotate CCW, hold bottom zone for soft drop.
 * Keyboard: ←/→ move, ↓ soft drop, Z/↑ CCW, X/Space/CW rotate, Shift slam.
 * Emits action codes consumed by the engine: L R CW CCW D+ D- SLAM
 * ========================================================================= */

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
    this.softHeld = false;
    this.dragCol = null;
    this.startX = 0;
    this.startY = 0;
    this.startT = 0;
    this.moved = false;
    this.lastTaps = new Map(); // zone -> timestamp for double-tap rotate-ccw

    this._bind();
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) this._releaseSoft();
  }

  /** For split-screen: map pointer to a player zone by x position. */
  setZoneResolver(fn) { this.zoneResolver = fn; }

  _bind() {
    const el = this.el;
    const opts = { passive: false };

    el.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const zone = this.zoneResolver ? this.zoneResolver(t.clientX, t.clientY) : 'main';
        this.pointerZone.set(t.identifier, zone);
        if (zone !== 'main' && !this.dragByZone) {
          // per-zone drag state
        }
        this._startGesture(t, zone);
      }
      e.preventDefault();
    }, opts);

    el.addEventListener('touchmove', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const zone = this.pointerZone.get(t.identifier) || 'main';
        this._moveGesture(t, zone);
      }
      e.preventDefault();
    }, opts);

    el.addEventListener('touchend', (e) => {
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

    // keyboard
    this.keyDown = new Set();
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.repeat) {
        // let movement repeat via browser
        if (e.key === 'ArrowLeft' || e.key === 'a') { this.emit('L'); e.preventDefault(); }
        if (e.key === 'ArrowRight' || e.key === 'd') { this.emit('R'); e.preventDefault(); }
        return;
      }
      switch (e.key) {
        case 'ArrowLeft': case 'a': this.emit('L'); break;
        case 'ArrowRight': case 'd': this.emit('R'); break;
        case 'ArrowDown': case 's':
          if (!this.softHeld) { this.softHeld = true; this.emit('D+'); }
          break;
        case 'ArrowUp': case 'w': this.emit('CCW'); break;
        case 'z': case 'Z': this.emit('CCW'); break;
        case 'x': case 'X': case ' ': case 'c': case 'C': this.emit('CW'); break;
        case 'Shift': this.emit('SLAM'); break;
        case 'p': case 'P': case 'Escape':
          window.dispatchEvent(new CustomEvent('bm:pause'));
          break;
        default: return;
      }
      e.preventDefault();
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowDown' || e.key === 's') {
        if (this.softHeld) { this.softHeld = false; this.emit('D-'); }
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
    if (this.softHeld) { this.softHeld = false; this.emit('D-'); }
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
