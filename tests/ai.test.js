/* AI tests — run with: node tests/ai.test.js */
import { Board, Match, mulberry32, SPAWN_COL, COLS, ROWS, TOP_ROW } from '../js/engine.js';
import { chooseMove, _internal } from '../js/ai.js';

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.error(`  ✗ FAIL: ${msg}`); }
}
function section(name) { console.log(`\n${name}`); }

function makeBoard(o = {}) {
  return new Board({
    colors: 4,
    rand: mulberry32(o.seed ?? 42),
    gravity: 60,
    gravityRamp: 10 ** 9,
    ...o,
  });
}

section('chooseMove returns a legal placement');
{
  const b = makeBoard();
  const mv = chooseMove(b, { difficulty: 2, rand: mulberry32(1) });
  ok(mv && mv.col >= 0 && mv.col < COLS, `col in range (${mv?.col})`);
  ok(mv.rot >= 0 && mv.rot < 4, `rot in range (${mv?.rot})`);
  ok(typeof mv.think === 'number' && mv.think > 0, `has think delay (${mv.think})`);
}

section('simulatePlacement respects occupied cells');
{
  const b = makeBoard();
  // fill bottom row except col 5
  for (let c = 0; c < 5; c++) b.set(c, 12, 4);
  const sim = _internal.simulatePlacement(b, 0, 0, 1, 1);
  // col0 bottom occupied → pivot must stack above
  if (sim) {
    const occupied = [];
    for (let r = TOP_ROW; r < 13; r++) if (sim.grid[r * COLS + 0] !== 0) occupied.push(r);
    ok(occupied.includes(11), `pivot stacked above filled floor (rows: ${occupied})`);
  } else {
    ok(false, 'simulatePlacement returned null for col0 (unexpected)');
  }
  const sim5 = _internal.simulatePlacement(b, 5, 0, 2, 2);
  ok(sim5 && sim5.grid[12 * COLS + 5] === 2, 'col5 placement lands on floor');
}

section('AI prefers a winning chain over a dead drop');
{
  // Board where placing red at col3 completes a 4-chain that clears a lot;
  // placing at col0 does nothing. AI must choose col3 (rot 0 or wherever
  // the red pivot lands at col3).
  const b = makeBoard();
  const set = (rows) => {
    b.grid.fill(0);
    for (let i = 0; i < rows.length; i++) {
      const r = TOP_ROW + i;
      for (let c = 0; c < COLS; c++) {
        const ch = rows[i][c];
        b.grid[r * COLS + c] = ch === '.' ? 0 : ch === 'O' ? 6 : Number(ch);
      }
    }
    b.phase = 'falling';
    b.pair = null;
  };
  set([
    '......', '......', '......', '......', '......', '......',
    '......', '......', '......', '......',
    '......',
    '111...',
  ]);
  // pair: pivot red so landing at col3 completes 1111
  b.pair = { pivotCol: SPAWN_COL, pivotRow: TOP_ROW + 1, rot: 0, a: 1, b: 3 };
  // brute force: evaluate each col with rot such that red pivot lands bottom
  // AI sees pair a=1(red pivot) b=3(blue sat). rot0 → sat above pivot.
  // Landing at col3: pivot row12 red completes the four.
  const mv = chooseMove(b, { difficulty: 0, rand: mulberry32(7) }); // easiest still sees the attack
  const placed = _internal.simulatePlacement(b, mv.col, mv.rot, 1, 3);
  ok(placed && placed.garbageSent > 0, `AI found the attacking move (col=${mv.col}, rot=${mv.rot}, garbage=${placed?.garbageSent})`);
}

section('AI avoids topping out');
{
  const b = makeBoard();
  // nearly full board, spawn column very high
  for (let r = 6; r <= 12; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c === 5 && r < 10) continue;
      b.set(c, r, 1 + ((r + c) % 3));
    }
  }
  b.phase = 'falling';
  b.pair = { pivotCol: SPAWN_COL, pivotRow: TOP_ROW + 1, rot: 0, a: 2, b: 2 };
  const mv = chooseMove(b, { difficulty: 4, rand: mulberry32(3) });
  const placed = _internal.simulatePlacement(b, mv.col, mv.rot, 2, 2);
  ok(placed, `AI found a legal placement on a crowded board (col=${mv.col})`);
  if (placed) {
    let maxH = 0;
    for (let c = 0; c < COLS; c++) {
      let h = 0;
      for (let r = TOP_ROW; r < ROWS; r++) if (placed.grid[r * COLS + c] !== 0) h++;
      maxH = Math.max(maxH, h);
    }
    ok(maxH <= 12, `resulting stack not over cap (${maxH})`);
  }
}

section('AI vs AI: game terminates');
{
  // Two AI boards battle with random-ish input; run up to N ticks and make
  // sure the match engine doesn't crash and eventually someone tops out or
  // we hit the tick cap cleanly.
  const seedRng = mulberry32(2024);
  const m = new Match({
    seed: 9001,
    boardOpts: [
      { colors: 4, gravity: 20, gravityMin: 20, gravityRamp: 10 ** 9, name: 'CPU-A' },
      { colors: 4, gravity: 20, gravityMin: 20, gravityRamp: 10 ** 9, name: 'CPU-B' },
    ],
  });
  const rngA = mulberry32(11), rngB = mulberry(22);
  function mulberry(s) { return mulberry32(s); }
  let thinkA = 0, thinkB = 0;
  let mvA = null, mvB = null;
  const applyAI = (idx, mv, rng) => {
    const b = m.boards[idx];
    if (!b.pair) return;
    if (!mv || b.piecesPlaced !== mv.placed) {
      const c = chooseMove(b, { difficulty: 2, rand: rng });
      mv = { ...c, placed: b.piecesPlaced, acted: 0, step: 0 };
    }
    return mv;
  };
  for (let t = 0; t < 60 * 120 && !m.finished; t++) {
    // A
    if (m.boards[0].pair) {
      if (!mvA || mvA.placed !== m.boards[0].piecesPlaced) {
        const c = chooseMove(m.boards[0], { difficulty: 2, rand: rngA });
        mvA = c ? { ...c, placed: m.boards[0].piecesPlaced, rot0: m.boards[0].pair.rot, done: false, i: 0 } : null;
      }
      if (mvA && !mvA.done) executePlan(m.boards[0], mvA, (a) => m.input(0, a));
    }
    if (m.boards[1].pair) {
      if (!mvB || mvB.placed !== m.boards[1].piecesPlaced) {
        const c = chooseMove(m.boards[1], { difficulty: 2, rand: rngB });
        mvB = c ? { ...c, placed: m.boards[1].piecesPlaced, rot0: m.boards[1].pair.rot, done: false, i: 0 } : null;
      }
      if (mvB && !mvB.done) executePlan(m.boards[1], mvB, (a) => m.input(1, a));
    }
    m.step();
  }
  ok(m.finished || m.tick >= 60 * 120, `match ran to conclusion or cap (finished=${m.finished}, tick=${m.tick})`);
  const h0 = m.boards[0].hash(), h1 = m.boards[1].hash();
  ok(h0 !== h1, 'boards diverged (AI actually played differently)');
  ok(m.boards[0].piecesPlaced > 3 && m.boards[1].piecesPlaced > 3,
    `both AIs placed pieces (A=${m.boards[0].piecesPlaced}, B=${m.boards[1].piecesPlaced})`);
}

/** Drive a board toward (col, rot) then slam. */
function executePlan(board, mv, send) {
  if (!board.pair) { mv.done = true; return; }
  // rotations
  let target = mv.rot;
  let cur = board.pair.rot;
  if (cur !== target) {
    // try CW first
    const cw = (target - cur + 4) % 4;
    const ccw = (cur - target + 4) % 4;
    send(cw <= ccw ? 'CW' : 'CCW');
    return;
  }
  if (board.pair.pivotCol < mv.col) { send('R'); return; }
  if (board.pair.pivotCol > mv.col) { send('L'); return; }
  send('SLAM');
  mv.done = true;
}

section('AI styles reweight the same heuristics (no cheating)');
{
  const { evaluate } = _internal;
  // identical mid-height board — only the personality changes
  const grid = new Uint8Array(COLS * 13);
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < 4; r++) grid[(TOP_ROW + 6 + r) * COLS + c] = 1 + ((r + c) % 3);
  }
  const rush = evaluate(grid, 4, 2, 'rusher');
  const turtle = evaluate(grid, 4, 2, 'turtle');
  ok(rush > turtle, `rusher values attacks more than turtle (${rush} vs ${turtle})`);

  // tall stack: turtle punishes height far more than rusher
  const tall = new Uint8Array(COLS * 13);
  for (let r = 0; r < 9; r++) tall[(TOP_ROW + 3 + r) * COLS + 4] = 2;
  const tallTurtle = evaluate(tall, 0, 2, 'turtle');
  const tallRusher = evaluate(tall, 0, 2, 'rusher');
  ok(tallTurtle < tallRusher, `turtle dislikes tall stacks more (${tallTurtle} vs ${tallRusher})`);

  // flat builder rewards even rows
  const flat = new Uint8Array(COLS * 13);
  for (let c = 0; c < COLS; c++) flat[(TOP_ROW + 8) * COLS + c] = 1 + (c % 3);
  const mason = evaluate(flat, 0, 2, 'mason');
  const uneven = new Uint8Array(COLS * 13);
  for (let r = 0; r < 6; r++) uneven[(TOP_ROW + 6 + r) * COLS + 0] = 1;
  const masonUneven = evaluate(uneven, 0, 2, 'mason');
  ok(mason > masonUneven, `mason prefers the flat board (${mason} vs ${masonUneven})`);

  // every style still returns legal moves on a real board
  for (const style of ['turtle', 'rusher', 'mason', 'balanced']) {
    const b = makeBoard();
    b.phase = 'falling';
    b.pair = { pivotCol: SPAWN_COL, pivotRow: TOP_ROW + 1, rot: 0, a: 2, b: 4 };
    const mv = chooseMove(b, { difficulty: 3, style, rand: mulberry32(11) });
    ok(mv && mv.col >= 0 && mv.col < COLS && mv.rot >= 0 && mv.rot < 4,
      `style '${style}' produces a legal move (col=${mv && mv.col}, rot=${mv && mv.rot})`);
  }
}

console.log(`\n${'='.repeat(40)}\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
