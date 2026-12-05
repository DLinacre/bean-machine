/* =========================================================================
 * Bean Machine — CPU opponent
 * Evaluates every legal placement by simulating it on a scratch copy of
 * the board, resolving any chains, then scoring the outcome with
 * heuristics (attack value, stack height, spawn-column safety, flatness).
 * ========================================================================= */

import { COLS, ROWS, TOP_ROW, BOTTOM_ROW, SPAWN_COL, POINTS_PER_NUISANCE, ROT_OFFSETS } from './engine.js';

/** How far the AI plans ahead: 0 = greedy, 1 = also weighs the next pair. */
const LOOKAHEAD_LEVELS = [0, 0, 0, 1, 1]; // indexed by difficulty 0..4

/**
 * @param {Board} board  the AI's board (read-only; we clone)
 * @param {object} opts
 * @param {number} opts.difficulty 0..4
 * @param {() => number} opts.rand  independent noise source (not the match RNG)
 * @returns {{col:number, rot:number, think:number}}
 */
export function chooseMove(board, opts = {}) {
  const difficulty = opts.difficulty ?? 2;
  const style = opts.style || 'balanced';
  const rand = opts.rand ?? Math.random;
  const noise = [90, 45, 18, 6, 0][difficulty] ?? 18;
  const thinkBase = [900, 650, 420, 260, 140][difficulty] ?? 420;
  const thinkJitter = [400, 250, 150, 90, 50][difficulty] ?? 150;

  if (!board.pair) return null;
  const { a, b } = board.pair;
  const useNext = LOOKAHEAD_LEVELS[difficulty] === 1 && board.nextPair;

  let best = null;
  for (let rot = 0; rot < 4; rot++) {
    for (let col = 0; col < COLS; col++) {
      const sim = simulatePlacement(board, col, rot, a, b);
      if (!sim) continue;
      let value = evaluate(sim.grid, sim.garbageSent, difficulty, style);

      if (useNext) {
        // one-ply response: what's the best follow-up with the next pair?
        let bestFollow = -Infinity;
        const [na, nb] = board.nextPair;
        for (let nr = 0; nr < 4; nr++) {
          for (let nc = 0; nc < COLS; nc++) {
            const sim2 = simulatePlacement(sim, nc, nr, na, nb, true);
            if (!sim2) continue;
            const v = evaluate(sim2.grid, sim.garbageSent + sim2.garbageSent, difficulty, style);
            if (v > bestFollow) bestFollow = v;
          }
        }
        if (bestFollow > -Infinity) value = value * 0.35 + bestFollow * 0.65;
      }

      value += (rand() - 0.5) * noise;
      if (!best || value > best.value) best = { col, rot, value };
    }
  }

  if (!best) return { col: SPAWN_COL, rot: 0, think: thinkBase };
  return {
    col: best.col,
    rot: best.rot,
    think: thinkBase + Math.floor(rand() * thinkJitter),
  };
}

/** Drop a virtual pair at (col, rot), resolve chains, return resulting state. */
function simulatePlacement(board, col, rot, a, b, isSecond) {
  const grid = board.grid.slice();
  const [dx, dy] = ROT_OFFSETS[rot];

  // find landing rows for pivot & satellite (simple column gravity drop)
  const cells = [
    [col, 0],
    [col + dx, 0],
  ];
  if (cells[0][0] < 0 || cells[0][0] >= COLS || cells[1][0] < 0 || cells[1][0] >= COLS) {
    return null;
  }
  // drop: simulate by finding lowest free spots honouring the pair shape.
  // Approximation: pivot lands at bottom of its column; satellite relative.
  // For horizontal (dy=0) both land on their own columns; for vertical we
  // stack. To stay exact we walk the pair down tick-style:
  let pivotRow = TOP_ROW + 1;
  const fitsAt = (pr) => {
    const sRow = pr + dy;
    const sCol = col + dx;
    if (pr < 0 || pr >= ROWS || sCol < 0 || sCol >= COLS || sRow < 0 || sRow >= ROWS) return false;
    if (grid[pr * COLS + col] !== 0) return false;
    if (grid[sRow * COLS + sCol] !== 0) return false;
    return true;
  };
  if (!fitsAt(pivotRow)) return null;
  while (fitsAt(pivotRow + 1)) pivotRow++;

  grid[pivotRow * COLS + col] = a;
  grid[(pivotRow + dy) * COLS + (col + dx)] = b;

  // global collapse
  collapse(grid);

  // resolve chains (returns garbage sent)
  const garbageSent = resolveChains(grid);

  return { grid, garbageSent, pivotRow };
}

function collapse(grid) {
  for (let c = 0; c < COLS; c++) {
    let write = BOTTOM_ROW;
    for (let r = BOTTOM_ROW; r >= 0; r--) {
      const v = grid[r * COLS + c];
      if (v !== 0) {
        if (write !== r) {
          grid[write * COLS + c] = v;
          grid[r * COLS + c] = 0;
        }
        write--;
      }
    }
  }
}

function findGroups(grid) {
  const seen = new Uint8Array(COLS * ROWS);
  const groups = [];
  for (let r = TOP_ROW; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      const v = grid[i];
      if (v === 0 || v === 6 || seen[i]) continue;
      const stack = [[c, r]];
      const cells = [];
      seen[i] = 1;
      while (stack.length) {
        const [cc, rr] = stack.pop();
        cells.push([cc, rr]);
        for (const [nc, nr] of [[cc + 1, rr], [cc - 1, rr], [cc, rr + 1], [cc, rr - 1]]) {
          if (nc < 0 || nc >= COLS || nr < TOP_ROW || nr >= ROWS) continue;
          const ni = nr * COLS + nc;
          if (seen[ni] || grid[ni] !== v) continue;
          seen[ni] = 1;
          stack.push([nc, nr]);
        }
      }
      if (cells.length >= 4) groups.push({ color: v, cells });
    }
  }
  return groups;
}

function adjacentGarbage(grid, groups) {
  const out = new Set();
  for (const g of groups) {
    for (const [c, r] of g.cells) {
      for (const [nc, nr] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) {
        if (nc < 0 || nc >= COLS || nr < TOP_ROW || nr >= ROWS) continue;
        if (grid[nr * COLS + nc] === 6) out.add(nr * COLS + nc);
      }
    }
  }
  return [...out];
}

const GROUP_BONUS = [0, 2, 3, 4, 5, 6, 7, 10];
const CHAIN_POWER = [0, 1, 8, 16, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384];
const COLOR_BONUS = [0, 3, 6, 12, 24];

function resolveChains(grid) {
  let totalScore = 0;
  let chain = 0;
  for (let guard = 0; guard < 64; guard++) {
    const groups = findGroups(grid);
    if (groups.length === 0) break;
    const garbage = adjacentGarbage(grid, groups);
    const cells = groups.flatMap((g) => g.cells);
    const pc = cells.length;
    const distinct = new Set(groups.map((g) => g.color)).size;
    let gb = 0;
    for (const g of groups) gb += GROUP_BONUS[Math.min(Math.max(g.cells.length, 4), 11) - 4];
    const cp = CHAIN_POWER[Math.min(chain + 1, CHAIN_POWER.length - 1)];
    const cb = COLOR_BONUS[Math.min(distinct, COLOR_BONUS.length) - 1] ?? 0;
    const mult = Math.max(1, Math.min(999, cp + cb + gb));
    totalScore += 10 * pc * mult;
    chain++;
    for (const [c, r] of cells) grid[r * COLS + c] = 0;
    for (const i of garbage) grid[i] = 0;
    collapse(grid);
  }
  return totalScore > 0 ? Math.ceil(totalScore / POINTS_PER_NUISANCE) : 0;
}

/**
 * Personality styles: identical heuristics, different priorities — no hidden
 * information, no cheating, just weighting. Every CPU sees only its board.
 *   turtle → careful, low stacks, values safety over attacks
 *   rusher → aggressive, trades height for garbage pressure
 *   mason  → flatness lover, builds tidy even rows
 *   balanced (default) → the baseline trade-off
 */
const STYLE_WEIGHTS = {
  balanced: { atk: 1, danger: 1, height: 1, flat: 1 },
  turtle: { atk: 0.55, danger: 1.7, height: 1.5, flat: 1.2 },
  rusher: { atk: 1.55, danger: 0.7, height: 0.55, flat: 0.7 },
  mason: { atk: 0.85, danger: 1.15, height: 1.1, flat: 2.4 },
};

function evaluate(grid, garbageSent, difficulty, style = 'balanced') {
  const w = STYLE_WEIGHTS[style] || STYLE_WEIGHTS.balanced;
  let value = garbageSent * 90 * w.atk; // attack is the main goal

  // heights & danger
  const heights = [];
  let maxH = 0;
  let sumH = 0;
  let holes = 0;
  for (let c = 0; c < COLS; c++) {
    let h = 0;
    let seenEmpty = false;
    for (let r = TOP_ROW; r < ROWS; r++) {
      const v = grid[r * COLS + c];
      if (v !== 0) {
        if (seenEmpty) holes++;
        h++;
      } else {
        if (h > 0) seenEmpty = true;
      }
    }
    heights.push(h);
    maxH = Math.max(maxH, h);
    sumH += h;
  }

  const danger = Math.max(0, maxH - 7);
  value -= danger * danger * 14 * w.danger;
  value -= heights[SPAWN_COL] * 12 * w.danger; // keep the drop column clear
  value -= sumH * 2.5 * w.height;              // prefer low stacks
  value -= holes * 10;                         // buried beans are wasted
  // flatness preference (masons care most)
  const avg = sumH / COLS;
  let variance = 0;
  for (const h of heights) variance += (h - avg) * (h - avg);
  value -= variance * 1.5 * w.flat;

  // keep some colour variety reachable on top (avoid all-one-colour tombstones)
  if (difficulty <= 1) value -= maxH * 3;

  return value;
}

/** Exported for tests. */
export const _internal = { simulatePlacement, evaluate, resolveChains };
