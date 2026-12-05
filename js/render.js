/* =========================================================================
 * Bean Machine — canvas renderer (smooth cartoon style)
 * Draws boards, beans with eyes, squash & stretch, pop/sparkle FX,
 * garbage meters, chain callouts, and screen shake.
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

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.t = 0; // frame counter for idle animation
    this.popFx = [];   // {c,r,x,y,vx,vy,life,color}
    this.sparkFx = [];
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
  }

  /* ------------------------------------------------------------------ */
  /* layout                                                              */

  /**
   * Compute board rects for the current screen.
   * mode: 'solo' | 'versus' | 'local2p'
   * Returns { main: {x,y,w,h,cell}, foe: {...} | null }
   */
  layout(mode) {
    const pad = Math.max(8, Math.min(this.w, this.h) * 0.02);
    const headerH = Math.min(72, this.h * 0.1);
    if (mode === 'local2p' && this.w > this.h) {
      // side by side
      const usableW = this.w - pad * 3;
      const boardW = usableW / 2;
      const usableH = this.h - headerH - pad * 2;
      const cellByW = boardW / COLS;
      const cellByH = usableH / (ROWS - 1);
      const cell = Math.min(cellByW, cellByH, 34);
      const bw = cell * COLS;
      const bh = cell * (ROWS - 1);
      const y = headerH + (usableH - bh) / 2;
      return {
        main: { x: pad + (boardW - bw) / 2, y, w: bw, h: bh, cell },
        foe: { x: pad * 2 + boardW + (boardW - bw) / 2, y, w: bw, h: bh, cell },
      };
    }
    if (mode === 'versus' && this.w > this.h * 0.9 && this.w >= 640) {
      // desktop side-by-side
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
  /* frame                                                               */

  clear(theme = 'default') {
    const ctx = this.ctx;
    this.t++;
    const g = ctx.createLinearGradient(0, 0, 0, this.h);
    if (theme === 'night') {
      g.addColorStop(0, '#1a1440');
      g.addColorStop(1, '#2d1b4e');
    } else {
      g.addColorStop(0, '#2b1e5e');
      g.addColorStop(0.55, '#3c2a78');
      g.addColorStop(1, '#5b3fa0');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);

    // drifting background blobs
    ctx.save();
    ctx.globalAlpha = 0.07;
    for (let i = 0; i < 7; i++) {
      const bx = ((i * 347 + this.t * 0.15 * (i % 2 ? 1 : -1)) % (this.w + 200)) - 100;
      const by = this.h * (0.12 + (i * 0.13) % 0.8) + Math.sin((this.t + i * 40) / 60) * 12;
      const br = 40 + (i * 23) % 50;
      ctx.fillStyle = i % 2 ? '#ffffff' : '#ffd23f';
      ctx.beginPath();
      ctx.ellipse(bx, by, br, br * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Draw one playfield. */
  drawBoard(board, rect, opts = {}) {
    const { cell } = rect;
    const ctx = this.ctx;
    const mini = cell < 18;
    const shake = opts.shake && board.shake > 0
      ? Math.sin(board.shake * 2.7) * Math.min(4, board.shake * 0.5)
      : 0;

    ctx.save();
    ctx.translate(shake, shake * 0.4);

    // well background
    roundRect(ctx, rect.x - 6, rect.y - 6, rect.w + 12, rect.h + 12, 10);
    ctx.fillStyle = 'rgba(10, 6, 30, 0.55)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = opts.active ? 'rgba(255, 210, 63, 0.85)' : 'rgba(255,255,255,0.25)';
    ctx.stroke();

    // subtle column guides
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

    // spawn-column danger highlight
    if (opts.danger && !mini) {
      ctx.fillStyle = 'rgba(255, 60, 60, 0.08)';
      ctx.fillRect(rect.x + 2 * cell, rect.y, cell, rect.h);
    }

    // grid beans
    for (let r = TOP_ROW; r <= BOTTOM_ROW; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = board.grid[r * COLS + c];
        if (v === 0) continue;
        const isPop = board.resolve && board.resolve.phase !== 'mark' &&
          board.lastPops && board.lastPops.some(([pc, pr]) => pc === c && pr === r);
        const x = rect.x + c * cell;
        const y = rect.y + (r - TOP_ROW) * cell;
        this.drawBean(x, y, cell, v, {
          mini,
          popping: isPop,
          t: this.t,
          seed: r * 7 + c * 13,
        });
      }
    }

    // active pair + ghost
    if (board.pair && !mini) {
      const p = board.pair;
      const offs = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.rot];
      // ghost landing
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
      // falling beans with slight squash
      const fall = Math.min(1, board.fallTimer / Math.max(1, board.gravity));
      const stretch = 1 + fall * 0.08;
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

    // pop particles
    this.updateAndDrawFx(rect);

    // chain callout
    if (board.resolve && board.resolve.chainCount > 1 && !mini) {
      const cx = rect.x + rect.w / 2;
      const cy = rect.y + rect.h * 0.35;
      const prog = Math.min(1, (board.comboShow || 0) / 45);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, prog * 1.5));
      const scale = 1 + (1 - prog) * 0.6;
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.font = `900 ${Math.round(cell * 1.15)}px "Baloo 2", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, cell * 0.14);
      ctx.strokeStyle = 'rgba(20,10,40,0.9)';
      ctx.strokeText(`${board.resolve.chainCount}× CHAIN!`, 0, 0);
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(`${board.resolve.chainCount}× CHAIN!`, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  /** Garbage pending indicator above the board. */
  drawPending(board, rect) {
    if (!board.pendingNuisance) return;
    const ctx = this.ctx;
    const n = Math.min(board.pendingNuisance, 30);
    const size = Math.max(8, Math.min(16, rect.cell * 0.7));
    const x0 = rect.x;
    const y0 = rect.y - size - 8;
    ctx.save();
    ctx.font = `700 ${Math.round(size)}px "Baloo 2", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = board.pendingNuisance > 30 ? '30+' : `${n}`;
    ctx.fillStyle = '#ff8a8a';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeText(`🪨×${label}`, x0, y0);
    ctx.fillText(`🪨×${label}`, x0, y0);
    ctx.restore();
  }

  /** Next pair preview. */
  drawNext(board, x, y, cell) {
    if (!board.nextPair) return;
    const ctx = this.ctx;
    const s = Math.max(10, cell * 0.75);
    ctx.save();
    ctx.font = `700 ${Math.round(s * 0.7)}px "Baloo 2", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('NEXT', x, y - 2);
    this.drawBean(x, y + 2, s, board.nextPair[1], { mini: s < 16, noEyes: s < 14 });
    this.drawBean(x, y + 2 + s, s, board.nextPair[0], { mini: s < 16, noEyes: s < 14 });
    ctx.restore();
  }

  /** Score/HUD text. */
  drawHud(board, rect, label) {
    const ctx = this.ctx;
    const size = Math.max(12, Math.min(18, rect.cell * 0.55));
    ctx.save();
    ctx.font = `700 ${Math.round(size)}px "Baloo 2", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 3;
    const text = `${label}  ${board.score.toLocaleString()}`;
    ctx.strokeText(text, rect.x, rect.y - 8);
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
    const wob = o.popping ? 1 + Math.sin((o.t || 0) * 0.9) * 0.12 : 1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sqX * wob, sqY / wob);

    if (o.popping) ctx.globalAlpha = 0.55;

    // body
    const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r);
    grad.addColorStop(0, p.light);
    grad.addColorStop(0.55, p.base);
    grad.addColorStop(1, p.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    // slightly squashed circle (egg-ish)
    ctx.ellipse(0, r * 0.06, r * 0.94, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // outline
    ctx.lineWidth = Math.max(1.5, size * 0.06);
    ctx.strokeStyle = p.dark;
    ctx.stroke();

    // shine
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.4, r * 0.22, r * 0.14, -0.6, 0, Math.PI * 2);
    ctx.fill();

    if (color === 6) {
      // garbage: cracks + grumpy brow
      ctx.strokeStyle = 'rgba(60,65,70,0.8)';
      ctx.lineWidth = Math.max(1, size * 0.05);
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, r * 0.1);
      ctx.lineTo(-r * 0.15, r * 0.35);
      ctx.lineTo(r * 0.1, r * 0.15);
      ctx.lineTo(r * 0.45, r * 0.45);
      ctx.stroke();
      if (!o.noEyes && !o.mini) {
        ctx.fillStyle = '#3a3f44';
        ctx.beginPath();
        ctx.arc(-r * 0.3, -r * 0.15, r * 0.1, 0, Math.PI * 2);
        ctx.arc(r * 0.3, -r * 0.15, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // eyes — big cartoon eyes with a glance direction
    if (!o.noEyes && !o.mini) {
      const glance = Math.sin(((o.seed || 0) + (o.t || 0) * 0.02)) * 0.12;
      const eyeR = r * 0.3;
      const eyeY = -r * 0.08;
      for (const sx of [-1, 1]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx * r * 0.34, eyeY, eyeR * 0.85, eyeR, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(30,30,50,0.35)';
        ctx.lineWidth = Math.max(1, size * 0.035);
        ctx.stroke();
        ctx.fillStyle = '#26243a';
        ctx.beginPath();
        ctx.arc(sx * r * 0.34 + glance * r, eyeY + eyeR * 0.18, eyeR * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx * r * 0.34 + glance * r - eyeR * 0.15, eyeY - eyeR * 0.1, eyeR * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      // mouth
      ctx.strokeStyle = 'rgba(30,30,50,0.55)';
      ctx.lineWidth = Math.max(1.2, size * 0.05);
      ctx.beginPath();
      if (o.popping) {
        ctx.ellipse(0, r * 0.42, r * 0.2, r * 0.22, 0, 0, Math.PI * 2); // "ooh!" mouth
      } else {
        ctx.arc(0, r * 0.28, r * 0.28, 0.35, Math.PI - 0.35);
      }
      ctx.stroke();
    } else if (!o.noEyes && o.mini) {
      ctx.fillStyle = '#26243a';
      ctx.beginPath();
      ctx.arc(-r * 0.28, -r * 0.05, r * 0.14, 0, Math.PI * 2);
      ctx.arc(r * 0.28, -r * 0.05, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawBeanGhost(x, y, size, color) {
    const ctx = this.ctx;
    const p = PALETTE[color] || PALETTE[6];
    const r = size / 2;
    ctx.save();
    ctx.globalAlpha = 0.28;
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

  burstPops(board, rect) {
    // spawn particles for cells popped this frame
    if (!board.lastPops || !board.lastPops.length) return;
    for (const [c, r] of board.lastPops) {
      const v = board.grid[r * COLS + c] || 6;
      const col = PALETTE[v] || PALETTE[6];
      const x = rect.x + c * rect.cell + rect.cell / 2;
      const y = rect.y + (r - TOP_ROW) * rect.cell + rect.cell / 2;
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1 + Math.random() * 3;
        this.popFx.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 1.5,
          life: 24 + Math.random() * 14,
          color: Math.random() < 0.5 ? col.base : '#ffffff',
          size: rect.cell * (0.12 + Math.random() * 0.16),
        });
      }
    }
    board.lastPops = [];
  }

  updateAndDrawFx(rect) {
    const ctx = this.ctx;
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
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size * (f.life / 30), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /* banners                                                             */

  banner(text, sub = '', color = '#ffd23f') {
    const ctx = this.ctx;
    const cx = this.w / 2;
    const cy = this.h / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.min(56, this.w * 0.11);
    ctx.font = `900 ${Math.round(size)}px "Baloo 2", system-ui, sans-serif`;
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = 'rgba(15,8,40,0.92)';
    ctx.strokeText(text, cx, cy);
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy);
    if (sub) {
      const s2 = Math.round(size * 0.45);
      ctx.font = `700 ${s2}px "Baloo 2", system-ui, sans-serif`;
      ctx.lineWidth = s2 * 0.2;
      ctx.strokeText(sub, cx, cy + size * 0.85);
      ctx.fillStyle = '#fff';
      ctx.fillText(sub, cx, cy + size * 0.85);
    }
    ctx.restore();
  }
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
