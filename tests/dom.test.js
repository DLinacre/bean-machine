/* DOM smoke test — run with: node tests/dom.test.js
 * Loads index.html in jsdom, stubs canvas/audio, constructs the Game,
 * and drives the real UI flow: title → menus → exercise match → pause →
 * versus CPU → scenario list → options. Fails on any thrown exception. */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

let passed = 0, failed = 0;
const errors = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.error(`  ✗ FAIL: ${msg}`); }
}
function section(name) { console.log(`\n${name}`); }

/* ---------------- jsdom setup ---------------- */
const dom = new JSDOM(html, { url: 'http://localhost:8000/', pretendToBeVisual: false });
const win = dom.window;

// shared monotonic clock (rAF timestamps + performance.now must agree)
let mockNow = 0;
const rafQueue = [];

// canvas 2D context stub
function makeGradient() { return { addColorStop() {} }; }
function makeCtx() {
  const store = {};
  return new Proxy(store, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return makeGradient;
      if (p === 'measureText') return () => ({ width: 0 });
      if (p === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (typeof p === 'symbol') return undefined;
      return (..._args) => undefined;
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}
win.HTMLCanvasElement.prototype.getContext = () => makeCtx();

// globals used by the game modules
const g = globalThis;
g.window = win;
g.document = win.document;
Object.defineProperty(g, 'navigator', { value: win.navigator, configurable: true });
g.location = win.location;
g.localStorage = win.localStorage;
g.CustomEvent = win.CustomEvent;
g.Event = win.Event;
g.KeyboardEvent = win.KeyboardEvent;
g.getComputedStyle = win.getComputedStyle.bind(win);
g.performance = { now: () => mockNow };
g.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
g.cancelAnimationFrame = () => {};
Object.defineProperty(g, 'devicePixelRatio', { value: 1, configurable: true });
// no AudioContext, no Peer on purpose — code must handle their absence

function pumpFrames(n, dtMs = 1000 / 60) {
  for (let i = 0; i < n; i++) {
    mockNow += dtMs;
    const cbs = rafQueue.splice(0, rafQueue.length);
    for (const cb of cbs) {
      try { cb(mockNow); } catch (e) { errors.push(`rAF: ${e.stack || e}`); }
    }
  }
}

function click(id) {
  const el = win.document.getElementById(id);
  if (!el) { errors.push(`click: #${id} not found`); return null; }
  try { el.click(); } catch (e) { errors.push(`click #${id}: ${e.stack || e}`); }
  return el;
}
const activeScreen = () =>
  [...win.document.querySelectorAll('.screen')].find((s) => s.classList.contains('active'))?.id;

/* ---------------- static selector audit ---------------- */
section('Static: every selector in game.js exists in index.html');
{
  const js = readFileSync(join(root, 'js/game.js'), 'utf8');
  const ids = new Set([...js.matchAll(/\$\('#([\w-]+)'\)/g)].map((m) => m[1]));
  const classes = new Set([...js.matchAll(/\$\$\('\.([\w-]+)'\)/g)].map((m) => m[1]));
  const missing = [];
  for (const id of ids) if (!html.includes(`id="${id}"`)) missing.push(`#${id}`);
  for (const c of classes) {
    const re = new RegExp(`class="[^"]*\\b${c}\\b`);
    if (!re.test(html)) missing.push(`.${c}`);
  }
  ok(missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : `all ${ids.size} ids + ${classes.size} classes present`);
}

/* ---------------- boot ---------------- */
section('Boot: Game constructs without exceptions');
let game = null;
{
  const { Game } = await import(join(root, 'js/game.js'));
  try {
    game = new Game();
    ok(true, 'Game constructed');
  } catch (e) {
    ok(false, `constructor threw: ${e.stack || e}`);
  }
  pumpFrames(3);
  ok(activeScreen() === 'screen-title', `title screen active (${activeScreen()})`);
}

/* ---------------- navigation ---------------- */
section('Navigation: title → menu');
{
  click('btn-start');
  ok(activeScreen() === 'screen-menu', `menu active (${activeScreen()})`);
  pumpFrames(2);
}

section('Scenario list renders 13 stages with portrait thumbnails');
{
  click('nav-scenario');
  ok(activeScreen() === 'screen-scenario', 'scenario screen active');
  const stages = win.document.querySelectorAll('#stage-list .stage-btn');
  ok(stages.length === 13, `13 stage buttons (${stages.length})`);
  ok(stages[0] && !stages[0].disabled, 'stage 1 unlocked');
  ok(stages[1] && stages[1].disabled, 'stage 2 locked initially');
  ok(stages[0].querySelectorAll('svg.portrait').length === 1, 'stage 1 shows a portrait thumbnail');
}

section('Scenario intro shows opponent portrait, then starts the fight');
{
  win.document.querySelector('#stage-list .stage-btn').click();
  const ov = win.document.getElementById('overlay-intro');
  ok(ov.classList.contains('show'), 'intro overlay shown on stage click');
  const port = ov.querySelector('#intro-portrait svg.portrait');
  ok(!!port, 'portrait SVG injected into intro');
  ok(port && port.getAttribute('aria-label')?.includes('Cranky Cog'), 'portrait labelled with opponent name');
  ok(win.document.getElementById('intro-name').textContent === 'Cranky Cog', 'opponent name displayed');
  // fight!
  click('btn-intro-fight');
  ok(!ov.classList.contains('show'), 'intro dismissed on FIGHT');
  ok(activeScreen() === 'screen-game', 'match screen active after intro');
  ok(game.mode === 'scenario' && game.match, 'scenario match running');
  const badge = win.document.getElementById('foe-portrait');
  ok(!badge.classList.contains('hidden'), 'in-match opponent portrait badge visible');
  ok(badge.querySelector('svg.portrait'), 'badge carries portrait SVG');
  // leave the match so the rest of the suite starts clean
  game._setPaused(true);
  click('btn-quit');
  ok(activeScreen() === 'screen-menu', 'quit back to menu after intro test');
}

section('Versus list renders 5 difficulties');
{
  click('nav-versus') || (game._show('menu'), click('nav-versus'));
  // back-btn path: scenario → menu first if needed
  if (activeScreen() !== 'screen-versus') {
    win.document.querySelector('#screen-scenario .back-btn').click();
    click('nav-versus');
  }
  ok(activeScreen() === 'screen-versus', `versus screen active (${activeScreen()})`);
  const cpus = win.document.querySelectorAll('#cpu-list .cpu-btn');
  ok(cpus.length === 5, `5 difficulty buttons (${cpus.length})`);
}

section('Online screen renders (no network needed to view)');
{
  win.document.querySelector('#screen-versus .back-btn').click();
  click('nav-online');
  ok(activeScreen() === 'screen-online', 'online screen active');
  ok(win.document.getElementById('online-code').textContent.includes('—'), 'code placeholder shown');
  ok(win.document.getElementById('online-leave').classList.contains('hidden'), 'leave button hidden with no room');
}

section('Options screen toggles persist');
{
  win.document.querySelector('#screen-online .back-btn').click();
  click('nav-options');
  ok(activeScreen() === 'screen-options', 'options screen active');
  const sfx = win.document.getElementById('opt-sfx');
  const before = sfx.classList.contains('on');
  sfx.click();
  ok(sfx.classList.contains('on') !== before, 'sfx toggle flips');
  sfx.click(); // restore
  ok(sfx.classList.contains('on') === before, 'sfx toggle restores');
}

/* ---------------- exercise match ---------------- */
section('Exercise: match starts and simulation advances');
{
  win.document.querySelector('#screen-options .back-btn').click();
  click('nav-exercise');
  ok(activeScreen() === 'screen-game', `game screen active (${activeScreen()})`);
  ok(game.mode === 'exercise', 'mode = exercise');
  ok(game.match && game.match.boards.length === 1, 'one board');
  const t0 = game.match.tick;
  pumpFrames(180); // 3 seconds
  ok(game.match.tick > t0 + 100, `sim advanced (${t0} → ${game.match.tick})`);
  const pieces0 = game.match.boards[0].piecesPlaced;
  pumpFrames(60 * 15); // 15 more seconds — piece should fall & lock
  ok(game.match.boards[0].piecesPlaced > pieces0,
    `piece locked naturally (${pieces0} → ${game.match.boards[0].piecesPlaced})`);
  ok(errors.length === 0, 'no exceptions during exercise run');
}

section('Pause overlay works');
{
  click('btn-pause');
  ok(win.document.getElementById('overlay-pause').classList.contains('show'), 'pause overlay shown');
  ok(game.paused === true, 'game paused');
  const t = game.match.tick;
  pumpFrames(30);
  ok(game.match.tick === t, 'tick frozen while paused');
  click('btn-resume');
  ok(!win.document.getElementById('overlay-pause').classList.contains('show'), 'overlay hidden');
  pumpFrames(30);
  ok(game.match.tick > t, 'tick advances after resume');
}

section('Keyboard input reaches the board');
{
  const before = game.match.boards[0].pair?.pivotCol ?? null;
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  const after = game.match.boards[0].pair?.pivotCol;
  if (before !== null && after !== null) {
    ok(after <= before, `left key moved/stayed (col ${before} → ${after})`);
  } else {
    ok(true, 'pair not falling at this instant (input path exercised without error)');
  }
}

section('Quit to menu');
{
  click('btn-quit');
  ok(activeScreen() === 'screen-menu', 'back on menu');
  ok(game.match === null, 'match cleared');
  pumpFrames(5);
}

/* ---------------- versus CPU with AI ---------------- */
section('Versus CPU: AI opponent plays');
{
  click('nav-versus');
  const cpus = win.document.querySelectorAll('#cpu-list .cpu-btn');
  cpus[0].click();
  ok(game.mode === 'versus', 'versus started');
  ok(game.aiState[1] !== null && game.aiState[1] !== undefined, 'AI configured for board 1');
  pumpFrames(60 * 20); // 20 seconds of simulated play
  const aiBoard = game.match.boards[1];
  const myBoard = game.match.boards[0];
  ok(aiBoard.piecesPlaced > 0, `AI placed pieces (${aiBoard.piecesPlaced})`);
  ok(myBoard.piecesPlaced >= 0, 'player board alive');
  // AI should have moved its pieces somewhere sensible
  ok(aiBoard.maxHeight() < 13, `AI stack in bounds (maxH=${aiBoard.maxHeight()})`);
  ok(errors.length === 0, 'no exceptions during AI match');
}

section('Result flow: force a win, overlay appears');
{
  // kill the CPU board to trigger the finish path
  const foe = game.match.boards[1];
  for (let r = 1; r <= 12; r++) foe.set(2, r, 6);
  foe.phase = 'over';
  game.match.finished = true;
  game.match.winner = 0;
  pumpFrames(5);
  ok(game.resultShown === true, 'finish handled');
  // result overlay appears after a 1.5s timeout — advance mock timers
  await new Promise((r) => setTimeout(r, 1700));
  ok(win.document.getElementById('overlay-result').classList.contains('show'), 'result overlay shown');
  const title = win.document.getElementById('result-title').textContent;
  ok(title.includes('VICTORY'), `victory title (${title})`);
  click('btn-result-menu');
  ok(activeScreen() === 'screen-menu', 'returned to menu');
}

section('No exceptions accumulated across the whole run');
{
  if (errors.length) {
    console.error(errors.slice(0, 5).join('\n---\n'));
  }
  ok(errors.length === 0, `${errors.length} errors`);
}

console.log(`\n${'='.repeat(40)}\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
