/* =========================================================================
 * Bean Machine — canvas renderer (smooth cartoon style)
 * Draws: layered factory background, boards, expressive bean characters,
 * landing/pop FX, chain callouts, ghost-row garbage warnings, the big red
 * attack animation, floating scores, confetti, and screen shake.
 * ========================================================================= */

import { COLS, ROWS, TOP_ROW, BOTTOM_ROW } from './engine.js';

const PALETTE = {
  1: { base: '#ff5a5a', dark: '#d23737', light: '#ffb0b0', name: 'red' },
  2: { base: '#ffd23f', dark: '#d9a800', light: '#ffeaa3', name: 'yellow' },
  3: { base: '#4cd964', dark: '#2fa84a', light: '#b1f0c0', name: 'green' },
  4: { base: '#4da6ff', dark: '#2b7fd4', light: '#b7dbff', name: 'blue' },
  5: { base: '#b06ef2', dark: '#8244c4', light: '#ddc2fb', name: 'purple' },
  6: { base: '#9aa0a6', dark: '#6d7379', light: '#c9cdd2', name: 'garbage' },
};

const FONT = (weight, px) =>
  `${weight} ${Math.round(px)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

/* Per-colour personality (drawn when not mini). */
const PERSONALITY = {
  1: { brows: 'angry', mouth: 'smirk', freckles: false, blush: false, glance: 0.10 },
  2: { brows: 'none', mouth: 'open', freckles: true, blush: false, glance: 0.14 },
  3: { brows: 'none', mouth: 'chill', lids: 'half', freckles: false, blush: false, glance: 0.06 },
  4: { brows: 'raised', mouth: 'smirk', freckles: false, blush: false, glance: 0.18 },
  5: { brows: 'none', mouth: 'shy', freckles: false, blush: true, glance: 0.24 },
  6: { brows: 'grumpy', mouth: 'none', freckles: false, blush: false, glance: 0 },
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.t = 0;
    this.popFx = [];
    this.rings = [];
    this.floats = [];
    this.landFx = new Map();   // board -> { cells: Map(key -> age), age }
    this.attacks = [];
    this.exprFx = new Map();   // board -> { expr, until }
    this.confetti = [];
    this.scoreShown = new Map();
    this.shakeMag = 0;
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.bannerKey = '';
    this.bannerT = 0;
    this.steam = [];
    this.reducedMotion = false;
    try {
      this.reducedMotion = !!window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch { /* no matchMedia */ }
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.w = w;
    this.h = h;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._buildStaticBg();
  }

  /** Clear all per-match FX (new game). */
  resetFx() {
    this.popFx = [];
    this.rings = [];
    this.floats = [];
    this.landFx = new Map();
    this.attacks = [];
    this.exprFx = new Map();
    this.confetti = [];
    this.scoreShown = new Map();
    this.shakeMag = 0;
    this.flash = 0;
  }

  /* ------------------------------------------------------------------ */
  /* layout                                                              */

  /**
   * Compute board rects for the current screen.
   * mode: 'solo' | 'versus' | 'local2p'
   */
  layout(mode) {
    const pad = Math.max(8, Math.min(this.w, this.h) * 0.02);
    const headerH = Math.min(72, this.h * 0.1);
    if (mode === 'local2p' && this.w > this.h) {
      const usableW = this.w - pad * 3;
      const boardW = usableW / 2;
      const usableH = this.h - headerH - pad * 2;
      const cell = Math.min(boardW / COLS, usableH / (ROWS - 1), 34);
      const bw = cell * COLS;
      const bh = cell * (ROWS - 1);
      const y = headerH + (usableH - bh) / 2;
      return {
        main: { x: pad + (boardW - bw) / 2, y, w: bw, h: bh, cell },
        foe: { x: pad * 2 + boardW + (boardW - bw) / 2, y, w: bw, h: bh, cell },
      };
    }
    if (mode === 'versus' && this.w > this.h * 0.9 && this.w >= 640) {
      const usableW = this.w - pad * 3;
      const boardW = usableW / 2;
      const usableH = this.h - headerH - pad * 2;
      const cell = Math.min(boardW / COLS, usableH / (ROWS - 1), 40);
      const bw = cell * COLS;
      const bh = cell * (ROWS - 1);
      const y = headerH + (usableH - bh) / 2;
      return {
        main: { x: pad + (boardW - bw) / 2, y, w: bw, h: bh, cell },
        foe: { x: pad * 2 + boardW + (boardW - bw) / 2, y, w: bw, h: bh, cell },
      };
    }
    // phone portrait: own board big at bottom, foe mini on top
    const foeH = mode === 'versus' || mode === 'local2p'
      ? Math.min(this.h * 0.22, 170) : 0;
    const usableH = this.h - headerH - foeH - pad * 2;
    const usableW = this.w - pad * 2;
    const cell = Math.min(usableW / COLS, usableH / (ROWS - 1), 44);
    const bw = cell * COLS;
    const bh = cell * (ROWS - 1);
    const x = (this.w - bw) / 2;
    const y = headerH + foeH + pad + Math.max(0, (usableH - bh) / 2);
    const foe = foeH > 0
      ? (() => {
          const fcell = Math.min(foeH / (ROWS - 1), (this.w * 0.4) / COLS, 15);
          const fw = fcell * COLS;
          const fh = fcell * (ROWS - 1);
          return { x: (this.w - fw) / 2, y: headerH + (foeH - fh) / 2, w: fw, h: fh, cell: fcell };
        })()
      : null;
    return { main: { x, y, w: bw, h: bh, cell }, foe };
  }

  /* ------------------------------------------------------------------ */
  /* factory background                                                  */

  _buildStaticBg() {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    const W = Math.max(1, Math.floor(this.w * this.dpr));
    const H = Math.max(1, Math.floor(this.h * this.dpr));
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    if (!g) { this.bgCanvas = null; return; }
    const s = this.dpr;
    g.scale(s, s);
    const w = this.w;
    const h = this.h;

    // base gradient — deep indigo factory night
    const base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#241a52');
    base.addColorStop(0.55, '#31236b');
    base.addColorStop(1, '#1f1748');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    // riveted wall panels (mid layer)
    g.strokeStyle = 'rgba(255,255,255,0.045)';
    g.lineWidth = 2;
    const panel = 110;
    for (let x = 0; x < w + panel; x += panel) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    for (let y = 0; y < h + panel; y += panel) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = panel / 2; x < w + panel; x += panel) {
      for (let y = panel / 2; y < h + panel; y += panel) {
        g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
      }
    }

    // silhouette machinery (far layer) — hoppers & chutes
    g.fillStyle = 'rgba(12, 8, 34, 0.55)';
    const mach = [
      [-20, h * 0.55, w * 0.22, h], [w * 0.78, h * 0.48, w * 0.26, h],
      [w * 0.3, h * 0.7, w * 0.18, h], [w * 0.52, h * 0.62, w * 0.14, h],
    ];
    for (const [mx, my, mw] of mach) {
      g.beginPath();
      g.moveTo(mx, my);
      g.lineTo(mx + mw, my);
      g.lineTo(mx + mw * 0.8, h);
      g.lineTo(mx + mw * 0.2, h);
      g.closePath();
      g.fill();
    }

    // pipes (near-static layer)
    const pipe = (x1, y1, x2, y2, th, col = '#3d4a7a') => {
      g.strokeStyle = col;
      g.lineWidth = th;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.10)';
      g.lineWidth = Math.max(2, th * 0.22);
      g.beginPath(); g.moveTo(x1, y1 - th * 0.22); g.lineTo(x2, y2 - th * 0.22); g.stroke();
      // joints
      g.fillStyle = '#4c5b93';
      for (const [jx, jy] of [[x1, y1], [x2, y2]]) {
        g.beginPath(); g.arc(jx, jy, th * 0.72, 0, Math.PI * 2); g.fill();
      }
    };
    pipe(-10, h * 0.16, w * 0.36, h * 0.16, 16);
    pipe(w * 0.36, h * 0.16, w * 0.36, h * 0.3, 16);
    pipe(w + 10, h * 0.34, w * 0.74, h * 0.34, 18, '#46356f');
    pipe(w * 0.74, h * 0.34, w * 0.74, h * 0.5, 18, '#46356f');
    pipe(-10, h * 0.78, w * 0.18, h * 0.78, 14, '#38456f');
    pipe(w + 10, h * 0.82, w * 0.86, h * 0.82, 14, '#38456f');

    // soft light pools
    for (const [lx, ly, lr] of [[w * 0.2, h * 0.1, w * 0.3], [w * 0.8, h * 0.4, w * 0.28]]) {
      const glow = g.createRadialGradient(lx, ly, 0, lx, ly, lr);
      glow.addColorStop(0, 'rgba(255, 214, 120, 0.10)');
      glow.addColorStop(1, 'rgba(255, 214, 120, 0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
    }

    // vignette so boards always pop
    const vig = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(8, 4, 24, 0.5)');
    g.fillStyle = vig;
    g.fillRect(0, 0, w, h);

    this.bgCanvas = c;
  }

  _gear(ctx, x, y, r, teeth, angle, col) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(15, 8, 40, 0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2;
      const a1 = a0 + Math.PI / teeth * 0.55;
      const a2 = a0 + Math.PI / teeth;
      const a3 = a2 + Math.PI / teeth * 0.55;
      ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
      ctx.lineTo(Math.cos(a1) * (r * 1.22), Math.sin(a1) * (r * 1.22));
      ctx.lineTo(Math.cos(a2) * (r * 1.22), Math.sin(a2) * (r * 1.22));
      ctx.lineTo(Math.cos(a3) * r, Math.sin(a3) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(15, 8, 40, 0.85)';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* frame                                                               */

  clear() {
    const ctx = this.ctx;
    this.t++;
    if (this.bgCanvas) {
      ctx.drawImage(this.bgCanvas, 0, 0, this.w, this.h);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, '#241a52');
      g.addColorStop(1, '#1f1748');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    const spin = this.reducedMotion ? 0 : this.t;
    // slow machinery — reads as a living factory, kept dim behind boards
    ctx.save();
    ctx.globalAlpha = 0.5;
    this._gear(ctx, this.w * 0.1, this.h * 0.62, 30, 8, spin * 0.006, '#3a3f77');
    this._gear(ctx, this.w * 0.9, this.h * 0.24, 38, 9, -spin * 0.0045, '#443a80');
    this._gear(ctx, this.w * 0.86, this.h * 0.74, 24, 7, spin * 0.008, '#3a3f77');
    ctx.restore();

    // conveyor stripe near the floor
    if (!this.reducedMotion) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#5b6ab5';
      ctx.lineWidth = 5;
      ctx.setLineDash([16, 14]);
      ctx.lineDashOffset = -this.t * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, this.h - 14);
      ctx.lineTo(this.w, this.h - 14);
      ctx.stroke();
      ctx.restore();
    }

    // steam puffs rising from pipe joints
    if (!this.reducedMotion && this.t % 46 === 0 && this.steam.length < 8) {
      const side = Math.random() < 0.5;
      this.steam.push({
        x: side ? this.w * 0.36 : this.w * 0.74,
        y: side ? this.h * 0.3 : this.h * 0.5,
        r: 6, life: 90,
      });
    }
    for (let i = this.steam.length - 1; i >= 0; i--) {
      const p = this.steam[i];
      p.life--;
      p.y -= 0.5;
      p.r += 0.22;
      if (p.life <= 0) { this.steam.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = Math.min(0.22, p.life / 90 * 0.22);
      ctx.fillStyle = '#cfd8ff';
      ctx.beginPath();
      ctx.arc(p.x + Math.sin((this.t + i * 20) / 30) * 6, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** Per-frame global screen shake (decays). Returns offset for ctx.translate. */
  updateShake() {
    if (this.reducedMotion) { this.shakeMag = 0; return { x: 0, y: 0 }; }
    if (this.shakeMag > 0.2) {
      const m = this.shakeMag;
      const x = Math.sin(this.t * 2.9) * m;
      const y = Math.cos(this.t * 3.7) * m * 0.6;
      this.shakeMag *= 0.86;
      return { x, y };
    }
    this.shakeMag = 0;
    return { x: 0, y: 0 };
  }

  addShake(mag) {
    if (this.reducedMotion) return;
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  /* ------------------------------------------------------------------ */
  /* board                                                               */

  drawBoard(board, rect, opts = {}) {
    const { cell } = rect;
    const ctx = this.ctx;
    const mini = cell < 18;
    const shake = opts.shake && board.shake > 0
      ? Math.sin(board.shake * 2.7) * Math.min(4, board.shake * 0.5)
      : 0;

    ctx.save();
    ctx.translate(shake, shake * 0.4);

    // well — factory chute with inner shadow
    roundRect(ctx, rect.x - 6, rect.y - 6, rect.w + 12, rect.h + 12, 10);
    ctx.fillStyle = 'rgba(8, 5, 26, 0.68)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = opts.active ? 'rgba(255, 210, 63, 0.9)' : 'rgba(255,255,255,0.28)';
    ctx.stroke();
    // top lip
    ctx.fillStyle = opts.active ? 'rgba(255, 210, 63, 0.14)' : 'rgba(255,255,255,0.07)';
    roundRect(ctx, rect.x - 6, rect.y - 6, rect.w + 12, 8, 4);
    ctx.fill();

    if (!mini) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      for (let c = 1; c < COLS; c++) {
        const gx = rect.x + c * cell;
        ctx.beginPath();
        ctx.moveTo(gx, rect.y);
        ctx.lineTo(gx, rect.y + rect.h);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (opts.danger && !mini) {
      const dg = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
      dg.addColorStop(0, 'rgba(255, 60, 60, 0.16)');
      dg.addColorStop(0.4, 'rgba(255, 60, 60, 0.05)');
      dg.addColorStop(1, 'rgba(255, 60, 60, 0)');
      ctx.fillStyle = dg;
      ctx.fillRect(rect.x + 2 * cell, rect.y, cell, rect.h);
    }

    // landing squash lookup for this board
    let landMap = null;
    const land = this.landFx.get(board);
    if (land) landMap = land.cells;

    const popSet = board.resolve && board.resolve.phase !== 'mark' && board.lastPops && board.lastPops.length
      ? new Set(board.lastPops.map(([c, r]) => r * COLS + c))
      : null;

    // expression override (surprised when attacked)
    let expr;
    const efx = this.exprFx.get(board);
    if (efx && this.t < efx.until) expr = efx.expr;
    else if (efx) this.exprFx.delete(board);

    for (let r = TOP_ROW; r <= BOTTOM_ROW; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = board.grid[r * COLS + c];
        if (v === 0) continue;
        const key = r * COLS + c;
        const isPop = popSet ? popSet.has(key) : false;
        const x = rect.x + c * cell;
        const y = rect.y + (r - TOP_ROW) * cell;
        const landAge = landMap ? landMap.get(key) : undefined;
        let squashY;
        if (landAge !== undefined && landAge < 16) {
          // squash → stretch → settle
          squashY = landAge < 5
            ? 0.62 + (landAge / 5) * 0.5   // 0.62 → 1.12
            : 1.12 - ((landAge - 5) / 11) * 0.12;
        }
        this.drawBean(x, y, cell, v, {
          mini,
          popping: isPop,
          expr: isPop ? 'happy' : expr,
          t: this.t,
          seed: r * 7 + c * 13,
          squashY,
        });
      }
    }

    // active pair + ghost
    if (board.pair && !mini) {
      const p = board.pair;
      const offs = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.rot];
      let gy = p.pivotRow;
      while (true) {
        const ny = gy + 1;
        const sy = ny + offs[1];
        const sc = p.pivotCol + offs[0];
        if (ny >= ROWS || sy < 0 || sy >= ROWS || sc < 0 || sc >= COLS) break;
        if (board.grid[ny * COLS + p.pivotCol] !== 0) break;
        if (board.grid[sy * COLS + sc] !== 0) break;
        gy = ny;
      }
      if (gy !== p.pivotRow) {
        this.drawBeanGhost(rect.x + p.pivotCol * cell, rect.y + (gy - TOP_ROW) * cell, cell, p.a);
        this.drawBeanGhost(rect.x + (p.pivotCol + offs[0]) * cell, rect.y + (gy + offs[1] - TOP_ROW) * cell, cell, p.b);
      }
      const fall = Math.min(1, board.fallTimer / Math.max(1, board.gravity));
      const stretch = 1 + fall * 0.1;
      this.drawBean(rect.x + p.pivotCol * cell, rect.y + (p.pivotRow - TOP_ROW) * cell,
        cell, p.a, { t: this.t, seed: 3, squashY: stretch });
      this.drawBean(rect.x + (p.pivotCol + offs[0]) * cell, rect.y + (p.pivotRow + offs[1] - TOP_ROW) * cell,
        cell, p.b, { t: this.t, seed: 9, squashY: stretch });
    } else if (board.pair && mini) {
      const p = board.pair;
      const offs = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.rot];
      this.drawBean(rect.x + p.pivotCol * cell, rect.y + (p.pivotRow - TOP_ROW) * cell, cell, p.a, { mini: true });
      this.drawBean(rect.x + (p.pivotCol + offs[0]) * cell, rect.y + (p.pivotRow + offs[1] - TOP_ROW) * cell, cell, p.b, { mini: true });
    }

    // chain callout — drama scales with chain length
    if (board.resolve && board.resolve.chainCount > 1 && !mini) {
      this._chainCallout(board, rect, cell);
    }

    ctx.restore();
  }

  _chainCallout(board, rect, cell) {
    const ctx = this.ctx;
    const n = board.resolve.chainCount;
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h * 0.34;
    const prog = Math.min(1, (board.comboShow || 0) / 45);
    const color = n >= 7 ? '#ff5a5a' : n >= 5 ? '#ff9f43' : '#ffd23f';
    const size = cell * 1.15 * (1 + Math.min(n - 2, 6) * 0.13);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, prog * 1.6));
    const scale = 1 + (1 - prog) * (n >= 5 ? 1.1 : 0.65);
    ctx.translate(cx, cy);
    ctx.rotate(this.reducedMotion ? 0 : (1 - prog) * (n >= 6 ? 0.12 : 0) * Math.sin(this.t * 0.5));
    ctx.scale(scale, scale);
    ctx.font = FONT(900, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, cell * 0.15);
    ctx.strokeStyle = 'rgba(20,10,40,0.92)';
    ctx.strokeText(`${n}× CHAIN!`, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(`${n}× CHAIN!`, 0, 0);
    // sparkle crown for big chains
    if (n >= 5 && !this.reducedMotion) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + this.t * 0.1;
        const rr = size * (1.4 + Math.sin(this.t * 0.3 + i) * 0.15);
        star(ctx, Math.cos(a) * rr, Math.sin(a) * rr * 0.5, size * 0.12);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Garbage warning: ghost incoming rows drawn inside the top of the well
   * (red-tinted for a big attack ≥30 = five rows), plus the count badge.
   */
  drawPending(board, rect) {
    const n = board.pendingNuisance;
    const ctx = this.ctx;
    if (!n) return;
    const cell = rect.cell;
    const mini = cell < 18;

    // ghost rows inside the well top
    const rows = Math.min(5, Math.floor(n / COLS));
    if (rows > 0 && !mini) {
      const big = n >= 30;
      const pulse = 0.3 + Math.sin(this.t * 0.22) * 0.1;
      ctx.save();
      for (let i = 0; i < rows; i++) {
        const y = rect.y + i * cell;
        for (let c = 0; c < COLS; c++) {
          const x = rect.x + c * cell + cell / 2;
          const yy = y + cell / 2;
          ctx.globalAlpha = pulse * (big ? 1 : 0.8);
          ctx.fillStyle = big ? 'rgba(255, 90, 90, 0.35)' : 'rgba(154, 160, 166, 0.3)';
          ctx.beginPath();
          ctx.ellipse(x, yy, cell * 0.4, cell * 0.38, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = pulse * 1.4;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = big ? '#ff8a8a' : 'rgba(201,205,210,0.9)';
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    // count badge above the board
    const size = Math.max(9, Math.min(16, cell * 0.7));
    const x0 = rect.x;
    const y0 = rect.y - size - 8;
    ctx.save();
    ctx.font = FONT(800, size);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = n > 30 ? '30+' : `${n}`;
    // mini garbage bean icon
    this.drawBean(x0, y0 - size * 0.5, size, 6, { mini: true, noEyes: true });
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.fillStyle = n >= 30 ? '#ffb3b3' : '#ff8a8a';
    ctx.strokeText(`×${label}`, x0 + size + 3, y0);
    ctx.fillText(`×${label}`, x0 + size + 3, y0);
    ctx.restore();
  }

  /** Next pair preview. */
  drawNext(board, x, y, cell) {
    if (!board.nextPair) return;
    const ctx = this.ctx;
    const s = Math.max(10, cell * 0.75);
    ctx.save();
    ctx.font = FONT(700, s * 0.62);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeText('NEXT', x, y - 2);
    ctx.fillText('NEXT', x, y - 2);
    this.drawBean(x, y + 2, s, board.nextPair[1], { mini: s < 16, noEyes: s < 14 });
    this.drawBean(x, y + 2 + s, s, board.nextPair[0], { mini: s < 16, noEyes: s < 14 });
    ctx.restore();
  }

  /** Score/HUD — animated count-up with a gold flash on increase. */
  drawHud(board, rect, label) {
    const ctx = this.ctx;
    const size = Math.max(12, Math.min(18, rect.cell * 0.55));
    let st = this.scoreShown.get(board);
    if (!st) { st = { v: board.score, flash: 0, cool: 0 }; this.scoreShown.set(board, st); }
    if (st.v < board.score) {
      const delta = board.score - st.v;
      st.v += Math.max(1, Math.ceil(delta * 0.18));
      if (st.v > board.score) st.v = board.score;
      st.flash = 1;
      if (st.cool <= 0 && delta >= 10) {
        this.floats.push({
          x: rect.x + rect.w * 0.5, y: rect.y - 10,
          text: `+${delta}`, color: '#ffd23f', size: Math.max(13, size),
          life: 50, max: 50, vy: -0.55,
        });
        st.cool = 10;
      }
    } else if (st.v > board.score) {
      st.v = board.score; // reset on new match
    }
    st.flash = Math.max(0, st.flash - 0.045);
    st.cool = Math.max(0, st.cool - 1);

    ctx.save();
    ctx.font = FONT(800, size);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    if (st.flash > 0.05) {
      ctx.shadowColor = `rgba(255, 210, 63, ${st.flash})`;
      ctx.shadowBlur = 12 * st.flash;
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    const text = `${label}  ${Math.round(st.v).toLocaleString()}`;
    ctx.strokeText(text, rect.x, rect.y - 8);
    ctx.fillStyle = st.flash > 0.05 ? '#ffe9a3' : 'rgba(255,255,255,0.92)';
    ctx.fillText(text, rect.x, rect.y - 8);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* beans                                                               */

  drawBean(x, y, size, color, o = {}) {
    const ctx = this.ctx;
    const p = PALETTE[color] || PALETTE[6];
    const r = size / 2;
    const cx = x + r;
    const cy = y + r;
    const sqY = o.squashY || 1;
    const sqX = 1 / sqY;
    const wob = o.popping ? 1 + Math.sin((o.t || 0) * 0.9) * 0.14 : 1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sqX * wob, sqY / wob);

    if (o.popping) ctx.globalAlpha = 0.6;

    // body — glossy egg shape
    const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.12, 0, 0, r * 1.05);
    grad.addColorStop(0, p.light);
    grad.addColorStop(0.5, p.base);
    grad.addColorStop(1, p.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.06, r * 0.94, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // soft bottom rim light
    ctx.lineWidth = Math.max(1.2, size * 0.05);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.1, r * 0.86, r * 0.82, 0, Math.PI * 0.25, Math.PI * 0.75);
    ctx.stroke();

    // outline
    ctx.lineWidth = Math.max(1.5, size * 0.06);
    ctx.strokeStyle = p.dark;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.06, r * 0.94, r * 0.9, 0, 0, Math.PI * 2);
    ctx.stroke();

    // gloss — big specular + sparkle dot
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.42, r * 0.24, r * 0.15, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(-r * 0.18, -r * 0.52, r * 0.07, 0, Math.PI * 2);
    ctx.fill();

    if (color === 6) { this._garbageFace(ctx, r, size, o); ctx.restore(); return; }
    if (o.noEyes || o.mini) { ctx.restore(); return; }

    this._beanFace(ctx, r, size, color, o);
    ctx.restore();
  }

  _garbageFace(ctx, r, size, o) {
    // cracks + grumpy brow
    ctx.strokeStyle = 'rgba(60,65,70,0.85)';
    ctx.lineWidth = Math.max(1, size * 0.05);
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, r * 0.12);
    ctx.lineTo(-r * 0.15, r * 0.38);
    ctx.lineTo(r * 0.1, r * 0.18);
    ctx.lineTo(r * 0.45, r * 0.48);
    ctx.stroke();
    if (o.expr === 'happy') return;
    const surprised = o.expr === 'surprised';
    ctx.fillStyle = '#3a3f44';
    if (surprised) {
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sx * r * 0.3, -r * 0.16, r * 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#3a3f44';
      ctx.lineWidth = Math.max(1.2, size * 0.05);
      ctx.beginPath();
      ctx.ellipse(0, r * 0.34, r * 0.12, r * 0.15, 0, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.15, r * 0.1, 0, Math.PI * 2);
    ctx.arc(r * 0.3, -r * 0.15, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
    // grumpy brow
    ctx.strokeStyle = '#3a3f44';
    ctx.lineWidth = Math.max(1.4, size * 0.055);
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, -r * 0.36);
    ctx.lineTo(-r * 0.14, -r * 0.26);
    ctx.moveTo(r * 0.48, -r * 0.36);
    ctx.lineTo(r * 0.14, -r * 0.26);
    ctx.stroke();
  }

  _beanFace(ctx, r, size, color, o) {
    const pers = PERSONALITY[color] || PERSONALITY[1];
    const expr = o.expr || 'normal';
    const glance = Math.sin(((o.seed || 0) + (o.t || 0) * 0.02)) * (pers.glance || 0.12);
    const eyeR = r * 0.3;
    const eyeY = -r * 0.06;
    const eyeX = r * 0.34;

    if (expr === 'happy') {
      // closed happy eyes (arcs) + open smile
      ctx.strokeStyle = 'rgba(30,30,50,0.8)';
      ctx.lineWidth = Math.max(1.6, size * 0.06);
      ctx.beginPath();
      ctx.arc(-eyeX, eyeY + eyeR * 0.3, eyeR, Math.PI * 1.15, Math.PI * 1.85);
      ctx.arc(eyeX, eyeY + eyeR * 0.3, eyeR, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30,30,50,0.7)';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.34, r * 0.24, r * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(30,30,50,0.15)';
      ctx.fill();
      if (pers.blush) this._blush(ctx, r);
      return;
    }

    const surprised = expr === 'surprised';

    // eyes
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      if (surprised) {
        ctx.ellipse(sx * eyeX, eyeY - r * 0.02, eyeR * 0.95, eyeR * 1.1, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(sx * eyeX, eyeY, eyeR * 0.85, eyeR, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,30,50,0.35)';
      ctx.lineWidth = Math.max(1, size * 0.035);
      ctx.stroke();

      const pr = surprised ? eyeR * 0.34 : eyeR * 0.48;
      ctx.fillStyle = '#26243a';
      ctx.beginPath();
      ctx.arc(sx * eyeX + glance * r, eyeY + (surprised ? 0 : eyeR * 0.18), pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx * eyeX + glance * r - pr * 0.3, eyeY - pr * 0.5, pr * 0.35, 0, Math.PI * 2);
      ctx.fill();

      // personality lids
      if (pers.lids === 'half' && !surprised) {
        ctx.fillStyle = p2(color).base;
        ctx.beginPath();
        ctx.ellipse(sx * eyeX, eyeY - eyeR * 0.62, eyeR * 0.9, eyeR * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = p2(color).dark;
        ctx.lineWidth = Math.max(1, size * 0.04);
        ctx.beginPath();
        ctx.moveTo(sx * eyeX - eyeR * 0.8, eyeY - eyeR * 0.3);
        ctx.lineTo(sx * eyeX + eyeR * 0.8, eyeY - eyeR * 0.3);
        ctx.stroke();
      }
    }

    // brows — personality
    ctx.strokeStyle = 'rgba(30,30,50,0.75)';
    if (!surprised && pers.brows === 'angry') {
      ctx.lineWidth = Math.max(1.8, size * 0.07);
      ctx.beginPath();
      ctx.moveTo(-eyeX - eyeR, eyeY - eyeR * 1.4);
      ctx.lineTo(-eyeX + eyeR * 0.5, eyeY - eyeR * 0.85);
      ctx.moveTo(eyeX + eyeR, eyeY - eyeR * 1.4);
      ctx.lineTo(eyeX - eyeR * 0.5, eyeY - eyeR * 0.85);
      ctx.stroke();
    } else if (!surprised && pers.brows === 'raised') {
      ctx.lineWidth = Math.max(1.6, size * 0.06);
      ctx.beginPath();
      ctx.arc(-eyeX, eyeY - eyeR * 1.5, eyeR * 0.8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(eyeX - eyeR * 0.7, eyeY - eyeR * 1.5);
      ctx.lineTo(eyeX + eyeR * 0.9, eyeY - eyeR * 1.8);
      ctx.stroke();
    } else if (surprised) {
      ctx.lineWidth = Math.max(1.6, size * 0.06);
      ctx.beginPath();
      ctx.arc(-eyeX, eyeY - eyeR * 1.7, eyeR * 0.8, Math.PI * 1.2, Math.PI * 1.8);
      ctx.arc(eyeX, eyeY - eyeR * 1.7, eyeR * 0.8, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();
    }

    // freckles / blush personality details
    if (pers.freckles) {
      ctx.fillStyle = 'rgba(180, 120, 0, 0.5)';
      for (const [fx, fy] of [[-r * 0.55, r * 0.18], [-r * 0.44, r * 0.3], [-r * 0.62, r * 0.32],
                              [r * 0.55, r * 0.18], [r * 0.44, r * 0.3], [r * 0.62, r * 0.32]]) {
        ctx.beginPath(); ctx.arc(fx, fy, r * 0.045, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (pers.blush) this._blush(ctx, r);

    // mouth — personality
    ctx.strokeStyle = 'rgba(30,30,50,0.65)';
    ctx.lineWidth = Math.max(1.3, size * 0.05);
    ctx.beginPath();
    if (pers.mouth === 'open') {
      ctx.ellipse(0, r * 0.4, r * 0.2, r * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(30,30,50,0.12)';
      ctx.fill();
    } else if (pers.mouth === 'smirk') {
      ctx.moveTo(-r * 0.2, r * 0.36);
      ctx.quadraticCurveTo(r * 0.05, r * 0.48, r * 0.3, r * 0.28);
      ctx.stroke();
    } else if (pers.mouth === 'shy') {
      ctx.moveTo(-r * 0.14, r * 0.38);
      ctx.quadraticCurveTo(0, r * 0.48, r * 0.14, r * 0.38);
      ctx.stroke();
    } else if (pers.mouth === 'chill') {
      ctx.moveTo(-r * 0.18, r * 0.38);
      ctx.quadraticCurveTo(0, r * 0.44, r * 0.18, r * 0.38);
      ctx.stroke();
    } else if (pers.mouth === 'none') {
      // garbage handled elsewhere
    } else {
      ctx.arc(0, r * 0.26, r * 0.26, 0.35, Math.PI - 0.35);
      ctx.stroke();
    }
  }

  _blush(ctx, r) {
    ctx.fillStyle = 'rgba(255, 120, 160, 0.4)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.56, r * 0.2, r * 0.13, r * 0.08, -0.2, 0, Math.PI * 2);
    ctx.ellipse(r * 0.56, r * 0.2, r * 0.13, r * 0.08, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  drawBeanGhost(x, y, size, color) {
    const ctx = this.ctx;
    const p = PALETTE[color] || PALETTE[6];
    const r = size / 2;
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = p.light;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(x + r, y + r + r * 0.06, r * 0.88, r * 0.84, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* FX                                                                  */

  /** Queue a landing squash for cells that just locked/landed on a board. */
  queueLand(board, cells) {
    let entry = this.landFx.get(board);
    if (!entry) { entry = { cells: new Map(), age: 0 }; this.landFx.set(board, entry); }
    for (const [c, r] of cells) {
      if (r < TOP_ROW || r > BOTTOM_ROW) continue;
      entry.cells.set(r * COLS + c, 0);
    }
  }

  burstPops(board, rect) {
    if (!board.lastPops || !board.lastPops.length) return;
    const chain = (board.resolve && board.resolve.chainCount) || 1;
    const perCell = Math.min(10, 4 + chain);
    for (const [c, r] of board.lastPops) {
      const v = board.grid[r * COLS + c] || 6;
      const col = PALETTE[v] || PALETTE[6];
      const x = rect.x + c * rect.cell + rect.cell / 2;
      const y = rect.y + (r - TOP_ROW) * rect.cell + rect.cell / 2;
      for (let i = 0; i < perCell; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1 + Math.random() * 3.4;
        const star = chain >= 2 && i % 3 === 0;
        this.popFx.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 1.6,
          life: 24 + Math.random() * 16,
          color: star ? '#ffffff' : (Math.random() < 0.5 ? col.base : col.light),
          size: rect.cell * (0.12 + Math.random() * 0.18),
          star,
          rot: Math.random() * Math.PI,
        });
      }
      // colour burst ring
      this.rings.push({
        x, y, life: 22, max: 22,
        color: col.light, r0: rect.cell * 0.2, r1: rect.cell * 0.75,
      });
      if (this.popFx.length > 700) this.popFx.splice(0, this.popFx.length - 700);
    }
    board.lastPops = [];
  }

  floatText(x, y, text, color = '#ffd23f', size = 16) {
    this.floats.push({ x, y, text, color, size, life: 55, max: 55, vy: -0.6 });
  }

  confettiBurst() {
    if (this.reducedMotion) return;
    const cols = ['#ff5a5a', '#ffd23f', '#4cd964', '#4da6ff', '#b06ef2', '#ff6b9d'];
    for (let i = 0; i < 110; i++) {
      this.confetti.push({
        x: Math.random() * this.w,
        y: -20 - Math.random() * this.h * 0.3,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 1.6 + Math.random() * 2.6,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.3,
        w: 7 + Math.random() * 7,
        h: 5 + Math.random() * 5,
        color: cols[i % cols.length],
        life: 140 + Math.random() * 60,
      });
    }
  }

  updateAndDrawFx() {
    const ctx = this.ctx;
    // particles
    for (let i = this.popFx.length - 1; i >= 0; i--) {
      const f = this.popFx[i];
      f.x += f.vx;
      f.y += f.vy;
      f.vy += 0.15;
      f.life--;
      if (f.life <= 0) { this.popFx.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life / 18);
      ctx.fillStyle = f.color;
      if (f.star) {
        ctx.translate(f.x, f.y);
        ctx.rotate((f.rot || 0) + f.life * 0.1);
        star(ctx, 0, 0, f.size * (f.life / 26));
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (f.life / 30), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // pop rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.life--;
      if (rg.life <= 0) { this.rings.splice(i, 1); continue; }
      const p = 1 - rg.life / rg.max;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.7;
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = 3 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r0 + (rg.r1 - rg.r0) * p, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // landing squash ages
    for (const [board, entry] of this.landFx) {
      entry.age++;
      for (const [key, age] of entry.cells) {
        if (age >= 16) entry.cells.delete(key);
        else entry.cells.set(key, age + 1);
      }
      if (entry.cells.size === 0 && entry.age > 20) this.landFx.delete(board);
    }
    // floating scores
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const ft = this.floats[i];
      ft.y += ft.vy;
      ft.vy *= 0.97;
      ft.life--;
      if (ft.life <= 0) { this.floats.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life / 20);
      ctx.font = FONT(900, ft.size);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(20,10,40,0.9)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
    // confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const cf = this.confetti[i];
      cf.x += cf.vx + Math.sin(cf.life * 0.1) * 0.6;
      cf.y += cf.vy;
      cf.rot += cf.vr;
      cf.life--;
      if (cf.life <= 0 || cf.y > this.h + 30) { this.confetti.splice(i, 1); continue; }
      ctx.save();
      ctx.translate(cf.x, cf.y);
      ctx.rotate(cf.rot);
      ctx.globalAlpha = Math.min(1, cf.life / 40);
      ctx.fillStyle = cf.color;
      ctx.fillRect(-cf.w / 2, -cf.h / 2, cf.w, cf.h);
      ctx.restore();
    }
    // impact flash
    if (this.flash > 0) {
      ctx.save();
      ctx.globalAlpha = this.flash * 0.22;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.restore();
      this.flash *= 0.82;
      if (this.flash < 0.03) this.flash = 0;
    }
  }

  /* ------------------------------------------------------------------ */
  /* attack animation                                                    */

  /**
   * Launch a garbage attack across the screen.
   * n >= 30 → the Big Red Bean: one dramatic token + five-row impact.
   * smaller → a quick volley of grey beans.
   */
  launchAttack({ fromRect, toRect, n, onLaunch, onImpact }) {
    const big = n >= 30;
    const fx = fromRect.x + fromRect.w / 2;
    const fy = fromRect.y + fromRect.h * 0.35;
    const tx = toRect.x + toRect.w / 2;
    const ty = toRect.y + toRect.h * 0.1;
    const arc = (fx + tx) / 2;
    const topY = Math.min(fy, ty) - (big ? 90 : 60);
    this.attacks.push({
      fx, fy, tx, ty, cx: arc, cy: topY,
      n, big, t: 0, dur: big ? 48 : 30,
      trail: [], hit: false, launched: false,
      onLaunch, onImpact,
    });
  }

  drawAttacks() {
    const ctx = this.ctx;
    for (let i = this.attacks.length - 1; i >= 0; i--) {
      const a = this.attacks[i];
      a.t++;
      if (!a.launched) { a.launched = true; a.onLaunch && a.onLaunch(); }
      const u = Math.min(1, a.t / a.dur);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; // easeInOutQuad
      // quadratic bezier
      const ix = (1 - e) * (1 - e) * a.fx + 2 * (1 - e) * e * a.cx + e * e * a.tx;
      const iy = (1 - e) * (1 - e) * a.fy + 2 * (1 - e) * e * a.cy + e * e * a.ty;

      a.trail.push({ x: ix, y: iy });
      if (a.trail.length > (a.big ? 14 : 8)) a.trail.shift();

      if (a.big) {
        // bright trail
        for (let k = 0; k < a.trail.length; k++) {
          const tp = a.trail[k];
          const alpha = (k / a.trail.length) * 0.5;
          const scale = 0.4 + (k / a.trail.length) * 0.7;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#ff8a8a';
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, 26 * scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        // pulsing glow
        const glow = ctx.createRadialGradient(ix, iy, 4, ix, iy, 64);
        glow.addColorStop(0, 'rgba(255, 120, 120, 0.55)');
        glow.addColorStop(1, 'rgba(255, 120, 120, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(ix, iy, 64, 0, Math.PI * 2); ctx.fill();
        // the big red bean token
        const pulse = 1 + Math.sin(a.t * 0.55) * 0.14;
        this.drawAttackToken(ix, iy, 52 * pulse, a.t);
      } else {
        // small volley of grey beans
        const count = Math.min(4, 1 + Math.floor(a.n / 8));
        for (let k = 0; k < count; k++) {
          const lag = k * 5;
          const uk = Math.min(1, Math.max(0, (a.t - lag) / a.dur));
          const ek = uk < 0.5 ? 2 * uk * uk : 1 - Math.pow(-2 * uk + 2, 2) / 2;
          const kx = (1 - ek) * (1 - ek) * a.fx + 2 * (1 - ek) * ek * a.cx + ek * ek * a.tx;
          const ky = (1 - ek) * (1 - ek) * a.fy + 2 * (1 - ek) * ek * a.cy + ek * ek * a.ty;
          if (uk <= 0) continue;
          ctx.save();
          ctx.globalAlpha = 0.85;
          this.drawBean(kx - 9, ky - 9, 18, 6, { mini: true, noEyes: true });
          ctx.restore();
        }
      }

      if (u >= 1 && !a.hit) {
        a.hit = true;
        a.onImpact && a.onImpact();
        // impact FX
        this.rings.push({
          x: a.tx, y: a.ty, life: a.big ? 30 : 18, max: a.big ? 30 : 18,
          color: a.big ? '#ff8a8a' : '#c9cdd2',
          r0: 8, r1: a.big ? 130 : 55,
        });
        this.flash = a.big ? 1 : 0.45;
        this.flashColor = a.big ? '#fff1f1' : '#ffffff';
        this.addShake(a.big ? 9 : 4);
        this.attacks.splice(i, 1);
        continue;
      }
      if (u >= 1) this.attacks.splice(i, 1);
    }
  }

  /** The Big Red Bean attack token — glossy red with a furious face. */
  drawAttackToken(x, y, size, t) {
    const ctx = this.ctx;
    const r = size / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 0.18) * 0.18);
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    grad.addColorStop(0, '#ffb0b0');
    grad.addColorStop(0.5, '#ff4d4d');
    grad.addColorStop(1, '#b02020');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.05, r * 0.95, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(2.5, size * 0.07);
    ctx.strokeStyle = '#7a1010';
    ctx.stroke();
    // gloss
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.4, r * 0.24, r * 0.14, -0.6, 0, Math.PI * 2);
    ctx.fill();
    // furious face
    ctx.strokeStyle = 'rgba(40, 5, 5, 0.9)';
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.34);
    ctx.lineTo(-r * 0.14, -r * 0.16);
    ctx.moveTo(r * 0.5, -r * 0.34);
    ctx.lineTo(r * 0.14, -r * 0.16);
    ctx.stroke();
    ctx.fillStyle = '#2b0505';
    ctx.beginPath();
    ctx.arc(-r * 0.28, r * 0.02, r * 0.12, 0, Math.PI * 2);
    ctx.arc(r * 0.28, r * 0.02, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // gritted mouth
    ctx.strokeStyle = '#2b0505';
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, r * 0.36);
    ctx.lineTo(-r * 0.1, r * 0.3);
    ctx.lineTo(r * 0.1, r * 0.36);
    ctx.lineTo(r * 0.3, r * 0.3);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* banners                                                             */

  banner(text, sub = '', color = '#ffd23f') {
    const ctx = this.ctx;
    if (text !== this.bannerKey) { this.bannerKey = text; this.bannerT = 0; }
    this.bannerT++;
    const cx = this.w / 2;
    const cy = this.h / 2;
    // elastic pop-in
    const u = Math.min(1, this.bannerT / 14);
    const back = 1.70158;
    const pop = u === 1 ? 1 : 1 + (back + 1) * Math.pow(u - 1, 3) + back * Math.pow(u - 1, 2);
    const size = Math.min(56, this.w * 0.11);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    ctx.font = FONT(900, size);
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = 'rgba(15,8,40,0.92)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    if (sub) {
      const s2 = Math.round(size * 0.45);
      ctx.font = FONT(700, s2);
      ctx.lineWidth = s2 * 0.2;
      ctx.strokeText(sub, 0, size * 0.85);
      ctx.fillStyle = '#fff';
      ctx.fillText(sub, 0, size * 0.85);
    }
    ctx.restore();
  }
}

function p2(color) { return PALETTE[color] || PALETTE[6]; }

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 === 0 ? r : r * 0.42;
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
