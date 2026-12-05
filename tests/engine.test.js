/* Engine tests — run with: node tests/engine.test.js */
import {
  Board, Match, COLS, ROWS, TOP_ROW, BOTTOM_ROW, SPAWN_COL,
  mulberry32,
} from '../js/engine.js';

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
    gravityMin: 10,
    gravityRamp: 10 ** 9,
    ...o,
  });
}

/**
 * Force the board layout. `rows` = exactly 12 strings, row1 first → row12
 * (bottom) last. Resting beans must touch the floor.
 */
function setGrid(board, rows) {
  if (rows.length !== 12) throw new Error('setGrid needs 12 rows');
  board.grid.fill(0);
  for (let i = 0; i < 12; i++) {
    const r = TOP_ROW + i;
    for (let c = 0; c < COLS; c++) {
      const ch = rows[i][c];
      board.grid[r * COLS + c] =
        ch === '.' ? 0 : ch === 'O' ? 6 : Number(ch);
    }
  }
  board.phase = 'falling';
  board.pair = null;
  board.score = 0;
  board.outgoing = 0;
}

function visibleRows(board) {
  const out = [];
  for (let r = TOP_ROW; r <= BOTTOM_ROW; r++) {
    let s = '';
    for (let c = 0; c < COLS; c++) {
      const v = board.grid[r * COLS + c];
      s += v === 0 ? '.' : v === 6 ? 'O' : String(v);
    }
    out.push(s);
  }
  return out;
}

const EMPTY9 = Array(9).fill('......'); // rows 1..9

/* ------------------------------------------------------------------ */
section('Spawn');
{
  const b = makeBoard();
  ok(b.phase === 'falling', 'board starts with a falling pair');
  ok(b.pair && b.pair.pivotCol === SPAWN_COL, 'pair spawns in third column');
  ok(b.pair.pivotRow === TOP_ROW + 1, 'pivot spawns on top visible row +1');
  ok(b.nextPair !== null, 'next pair is pre-rolled for the preview');
}

section('Movement & walls');
{
  const b = makeBoard();
  for (let i = 0; i < 10; i++) b.act('L');
  ok(b.pair.pivotCol === 0, 'cannot move past left wall');
  for (let i = 0; i < 10; i++) b.act('R');
  ok(b.pair.pivotCol === 5, 'cannot move past right wall');
  const before = b.pair.pivotCol;
  ok(b.act('L') === true && b.pair.pivotCol === before - 1, 'normal move works');
}

section('Rotation & kicks');
{
  const b = makeBoard();
  ok(b.pair.rot === 0, 'starts upright');
  b.act('CW');
  ok(b.pair.rot === 1, 'CW rotates to right');
  b.act('CCW');
  ok(b.pair.rot === 0, 'CCW rotates back');
  for (let i = 0; i < 10; i++) b.act('L');
  b.act('CW'); b.act('CW'); b.act('CW'); // rot3 = satellite left → kick
  const dx = [0, 1, 0, -1][b.pair.rot];
  const satX = b.pair.pivotCol + dx;
  ok(satX >= 0 && satX < COLS, `satellite stays in bounds after kick (satX=${satX})`);
  ok(b.pair.pivotCol >= 1, 'pair kicked away from the wall');
}

section('Locking & gravity collapse');
{
  const b = makeBoard();
  setGrid(b, [
    ...EMPTY9,
    '1..1..', // row10 — floating on purpose
    '1....1', // row11 — floating on purpose
    '......', // row12
  ]);
  b.pair = { pivotCol: 0, pivotRow: TOP_ROW + 1, rot: 0, a: 1, b: 1 };
  b.act('SLAM');
  let floating = false;
  for (let c = 0; c < COLS; c++) {
    let seenEmpty = false;
    for (let r = BOTTOM_ROW; r >= TOP_ROW; r--) {
      const v = b.grid[r * COLS + c];
      if (v === 0) seenEmpty = true;
      else if (seenEmpty) floating = true;
    }
  }
  ok(!floating, 'all beans settled to the floor after collapse');
  ok(b.grid[BOTTOM_ROW * COLS + 0] === 1, 'slammed bean rests on the floor');
}

section('Lock delay: piece locks ~150ms after touchdown');
{
  const b2 = makeBoard();
  setGrid(b2, [...EMPTY9, '......', '......', '......']);
  b2.pair = { pivotCol: 0, pivotRow: BOTTOM_ROW - 1, rot: 0, a: 2, b: 2 };
  // pivot one cell above the floor: falls 1 cell (gravity ticks) + 9 tick grace
  let t = 0;
  while (b2.piecesPlaced === 0 && t < 1000) { b2.step(); t++; }
  ok(b2.piecesPlaced === 1, `locked naturally (after ${t} ticks)`);
  ok(t <= 60 + 9 + 5, `fall(1 cell)+grace ≈ ≤74 ticks, got ${t}`);
  ok(t >= 60, `grace is real, not instant (got ${t})`);
}

section('Group detection: 3 do not pop, 4 pop');
{
  const b = makeBoard();
  setGrid(b, [
    ...EMPTY9,
    '......',
    '......',
    '111...',
  ]);
  b.pair = { pivotCol: 5, pivotRow: BOTTOM_ROW, rot: 0, a: 3, b: 3 };
  b.act('SLAM');
  for (let i = 0; i < 300 && b.phase === 'resolving'; i++) b.step();
  let rows = visibleRows(b);
  ok(rows[11].startsWith('111'), `3 reds do not pop (${rows[11]})`);

  // pivot red completes row12; blue sat lands above and stays out of the group
  b.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 0, a: 1, b: 3 };
  b.act('SLAM');
  for (let i = 0; i < 600 && b.phase === 'resolving'; i++) b.step();
  rows = visibleRows(b);
  ok(!rows[11].includes('1'), `4 reds pop (${rows[11]})`);
  ok(b.score === 40, `exactly one group scored 40 (got ${b.score})`);
}

section('Chain reactions: prepared 2-chain');
{
  const b = makeBoard();
  // reds resting on floor; 3 greens above them; 4th green waits one row up
  // in the same column so it only joins AFTER the reds pop.
  setGrid(b, [
    ...EMPTY9,
    '...2..', // row10 — 4th green, supported by the red below it
    '2221..', // row11 — 3 greens + 1 red (the red that will pop first)
    '111...', // row12
  ]);
  // pivot red completes the bottom row; green sat parks to the right
  b.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 1, a: 1, b: 2 };
  b.act('SLAM');
  let steps = 0;
  while (b.phase === 'resolving' && steps < 1200) { b.step(); steps++; }
  const rows = visibleRows(b);
  const cleared = rows.every((r) => r === '......');
  ok(cleared, `2-chain clears everything (rows: ${rows.join('|')})`);
  ok(b.score === 650, `score = 150 + 500 = 650 (got ${b.score})`);
  ok(b.chainCount >= 2, `chain count recorded: ${b.chainCount}`);
  ok(b.outgoing === 10, `2-chain sends 10 garbage (got ${b.outgoing})`);
}

section('Scoring: 1-chain of 4 = 40 pts = 1 garbage');
{
  const b = makeBoard();
  setGrid(b, [
    ...EMPTY9,
    '......',
    '......',
    '111...',
  ]);
  b.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 0, a: 1, b: 3 };
  b.act('SLAM');
  while (b.phase === 'resolving') b.step();
  ok(b.score === 40, `single 4-pop scores 40 (got ${b.score})`);
  ok(b.outgoing === 1, `sends 1 garbage (got ${b.outgoing})`);
}

section('Scoring: chain power grows');
{
  const b1 = makeBoard({ seed: 7 });
  setGrid(b1, [
    ...EMPTY9,
    '......',
    '......',
    '111...',
  ]);
  b1.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 0, a: 1, b: 3 };
  b1.act('SLAM');
  while (b1.phase === 'resolving') b1.step();
  const single = b1.score;

  const b2 = makeBoard({ seed: 7 });
  setGrid(b2, [
    ...EMPTY9,
    '...2..',
    '2221..',
    '111...',
  ]);
  b2.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 1, a: 1, b: 2 };
  b2.act('SLAM');
  while (b2.phase === 'resolving') b2.step();
  const chained = b2.score;
  ok(chained > single * 4, `2-chain (${chained}) >> 1-chain (${single})`);
}

section('Garbage: adjacent clearing removes it, isolated survives');
{
  const b = makeBoard();
  setGrid(b, [
    ...EMPTY9,
    '.....O', // row10 — falls to the floor away from the pop
    'O.....', // row11 — sits directly on a red
    '111...',
  ]);
  b.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 0, a: 1, b: 3 };
  b.act('SLAM');
  while (b.phase === 'resolving') b.step();
  const rows = visibleRows(b);
  ok(rows[11][0] !== 'O' && rows[10][0] !== 'O', `garbage on popped bean cleared (${rows[10]}, ${rows[11]})`);
  ok(rows.join('').includes('O'), `isolated garbage survives (${rows[11]})`);
}

section('Garbage: fully isolated garbage survives alone');
{
  const b = makeBoard();
  setGrid(b, [
    ...EMPTY9,
    '......',
    '......',
    '111..O',
  ]);
  b.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 0, a: 1, b: 3 };
  b.act('SLAM');
  while (b.phase === 'resolving') b.step();
  const rows = visibleRows(b);
  ok(rows[11].includes('O'), `isolated garbage survives (${rows[11]})`);
}

section('Garbage drop: full rows then remainder, deterministic');
{
  const b1 = makeBoard({ seed: 99 });
  const b2 = makeBoard({ seed: 99 });
  for (const b of [b1, b2]) {
    b.phase = 'garbage';
    b.garbageTimer = 0;
    b.pendingNuisance = 8;
    b.step();
  }
  const r1 = visibleRows(b1).join('');
  const r2 = visibleRows(b2).join('');
  ok(r1 === r2, 'same seed → same garbage layout');
  ok(r1.endsWith('OOOOOO'), `full bottom row first (${visibleRows(b1)[11]})`);
  const count = (r1.match(/O/g) || []).length;
  ok(count === 8, `exactly 8 garbage beans placed (got ${count})`);
}

section('Game over: blocked spawn');
{
  const b = makeBoard();
  for (let r = TOP_ROW; r <= BOTTOM_ROW; r++) b.set(SPAWN_COL, r, 2);
  b.phase = 'falling';
  b.pair = null;
  const spawned = b._spawn();
  ok(spawned === false && b.phase === 'over', 'blocked third column ends the game');
}

section('Determinism: identical inputs → identical hash');
{
  const script = [];
  const rng = mulberry32(1234);
  for (let i = 0; i < 400; i++) {
    const r = rng();
    if (r < 0.25) script.push('L');
    else if (r < 0.5) script.push('R');
    else if (r < 0.7) script.push('CW');
    else if (r < 0.8) script.push('CCW');
    else if (r < 0.9) script.push('SLAM');
    else script.push(null);
  }
  const run = () => {
    const m = new Match({
      seed: 555,
      boardOpts: [{ colors: 4, gravity: 30, gravityMin: 30, gravityRamp: 10 ** 9 }],
    });
    for (const a of script) {
      if (a) m.input(0, a);
      m.step();
    }
    return m.hash();
  };
  ok(run() === run(), 'two runs with same seed+inputs produce same hash');
}

section('Match: garbage routes to opponent');
{
  const m = new Match({
    seed: 3,
    boardOpts: [
      { colors: 4, gravity: 30, gravityMin: 30, gravityRamp: 10 ** 9, name: 'A' },
      { colors: 4, gravity: 30, gravityMin: 30, gravityRamp: 10 ** 9, name: 'B' },
    ],
  });
  const [a, b] = m.boards;
  setGrid(a, [
    ...EMPTY9,
    '......',
    '......',
    '111...',
  ]);
  a.score = 0;
  a.pair = { pivotCol: 3, pivotRow: BOTTOM_ROW, rot: 0, a: 1, b: 3 };
  a.act('SLAM');
  for (let i = 0; i < 600 && (a.phase === 'resolving' || a.outgoing > 0); i++) m.step();
  ok(b.pendingNuisance > 0 || b.phase === 'garbage', `B receives garbage (pending=${b.pendingNuisance}, phase=${b.phase})`);
}

section('RNG: mulberry32 in [0,1) and stable');
{
  const r1 = mulberry32(10), r2 = mulberry32(10);
  let same = true, inRange = true;
  for (let i = 0; i < 100; i++) {
    const a = r1(), b = r2();
    if (a !== b) same = false;
    if (!(a >= 0 && a < 1)) inRange = false;
  }
  ok(same, 'stable across instances');
  ok(inRange, 'values in [0,1)');
}

console.log(`\n${'='.repeat(40)}\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
