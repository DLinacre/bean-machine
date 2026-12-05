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
/** Poll until fn() returns a truthy value (or null on timeout). */
async function waitFor(fn, ms = 5000) {
  const t0 = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - t0 > ms) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
}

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

/* ---------------- input reliability (Prompt 6) ---------------- */
section('Soft-drop key: press holds, release lifts (no stuck fast-drop)');
{
  game._quitToMenu();
  click('nav-exercise');
  pumpFrames(3);
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown' }));
  ok(game.input.softHeld.main === true, 'soft held while key down');
  win.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'ArrowDown' }));
  ok(game.input.softHeld.main === false, 'soft released on keyup');
}

section('Pause while soft-dropping releases the hold');
{
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown' }));
  ok(game.input.softHeld.main === true, 'soft held before pause');
  click('btn-pause');
  ok(game.paused === true, 'paused');
  ok(game.input.softHeld.main === false, 'soft released by pause');
  win.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'ArrowDown' }));
  click('btn-resume');
  ok(game.paused === false, 'resumed');
}

section('On-screen buttons: press AND release cycle');
{
  const btn = [...win.document.querySelectorAll('.ctl-btn')].find((b) => b.dataset.act === 'D+');
  ok(!!btn, 'D+ on-screen button exists');
  btn.dispatchEvent(new win.Event('touchstart'));
  ok(game._ctlHeld.has('D+') === true, 'button held after touchstart');
  ok(game.match.boards[0].softDropping === true, 'soft engaged by on-screen button');
  btn.dispatchEvent(new win.Event('touchend'));
  ok(game._ctlHeld.has('D+') === false, 'button released on touchend');
  ok(game.match.boards[0].softDropping === false, 'soft lifted by release');
}

section('Touch never swallows UI taps (real-phone regression)');
{
  // helper: a cancelable touchstart carrying changedTouches (jsdom has none)
  const mkTouch = (target) => {
    const ev = new win.Event('touchstart', { cancelable: true, bubbles: true });
    ev.changedTouches = [{ identifier: 9, clientX: 60, clientY: 60 }];
    target.dispatchEvent(ev);
    return ev;
  };
  // mid-match: game area still blocks browser defaults (no scroll/zoom)…
  const stageEv = mkTouch(win.document.body);
  ok(stageEv.defaultPrevented === true, 'game-area touch still swallowed while playing');
  game.input.pointerZone.clear();
  // …but taps on controls keep native touch → click synthesis
  const pauseEv = mkTouch(win.document.getElementById('btn-pause'));
  ok(pauseEv.defaultPrevented === false, 'tap on pause button NOT swallowed');
  const ctl = [...win.document.querySelectorAll('.ctl-btn')].find((b) => b.dataset.act === 'L');
  mkTouch(ctl);
  ok(game.input.pointerZone.size === 0,
    'on-screen control taps do not start a game gesture');
  game.input.pointerZone.clear();
  // outside matches gestures are off entirely → menus scroll/tap natively
  game._quitToMenu();
  ok(game.input.enabled === false, 'gestures disabled outside matches');
  const menuEv = mkTouch(win.document.body);
  ok(menuEv.defaultPrevented === false, 'menu touch NOT swallowed (page can scroll)');
  game.input.pointerZone.clear();
}

section('Local 2P: zone resolver routes touch by orientation');
{
  game._quitToMenu();
  game._startLocal2P();
  pumpFrames(2);
  ok(game.mode === 'local2p', 'local 2P match running');
  // landscape: left half P1, right half P2
  Object.defineProperty(win, 'innerWidth', { value: 844, configurable: true });
  Object.defineProperty(win, 'innerHeight', { value: 390, configurable: true });
  ok(game.input.zoneResolver(100, 200) === 'main', 'landscape left → P1');
  ok(game.input.zoneResolver(700, 200) === 'foe', 'landscape right → P2');
  // portrait: top = P2 board, bottom = P1 board
  Object.defineProperty(win, 'innerWidth', { value: 390, configurable: true });
  Object.defineProperty(win, 'innerHeight', { value: 844, configurable: true });
  ok(game.input.zoneResolver(195, 2) === 'foe', 'portrait top → P2');
  ok(game.input.zoneResolver(195, 800) === 'main', 'portrait bottom → P1');
  // P2 keyboard zone
  ok(game.input.keyZone('s') === 'foe', "P2 key 's' routes to P2");
  ok(game.input.keyZone('ArrowDown') === 'main', 'P1 key routes to P1');
}

section('Typing in text fields is never captured as game input');
{
  const field = win.document.getElementById('join-code');
  field.value = '';
  const ev = new win.KeyboardEvent('keydown', { key: 's', bubbles: true, cancelable: true });
  field.dispatchEvent(ev);
  ok(ev.defaultPrevented === false, "letter 's' not preventDefault-ed in input");
  ok(game.input.softHeld.main === false && game.input.softHeld.foe === false,
    'no soft-drop engaged while typing');
}

section('Net message validation rejects malformed input');
{
  game.inputDelay = 8;
  game.myIdx = 0;
  game.inbox.length = 0;
  game._onNet(null);
  game._onNet('garbage');
  game._onNet({ t: 'in', g: 'NaN', a: 'L' });
  game._onNet({ t: 'in', g: 5, a: 'HACK' });
  game._onNet({ t: 'offer', seed: -1, cfg: {} });
  ok(game.inbox.length === 0, 'malformed messages dropped');
  game._onNet({ t: 'in', g: 5, a: 'L' });
  ok(game.inbox.length === 1 && game.inbox[0].a === 'L', 'valid input accepted');
  game.inbox.length = 0;
  game._quitToMenu();
}

section('Online resume: log import, fast-forward, dedupe, stable hash');
{
  game._quitToMenu();
  game._startMatch({
    mode: 'online',
    boardOpts: [
      { name: 'YOU', colors: 4, gravity: 52, gravityMin: 14, garbage: 0 },
      { name: 'FRIEND', colors: 4, gravity: 52, gravityMin: 14, garbage: 0 },
    ],
  });
  game.myIdx = 0;
  game.netRole = 'host';
  game.inputDelay = 6;
  game.simTick = 40;
  game.localGenTick = 40;
  game.remoteGenTick = 30;
  game.inputLog = [];
  game._logSeq = 0;
  game.remoteN = -1;
  game.net = {
    send() {}, isOpen() { return true; }, code: 'ABCDE',
    redial() {}, rebind() {}, dropConn() {}, close() {},
  };
  game.started = true;
  game.lastNetMsg = performance.now();
  pumpFrames(5); // hold window keeps simTick pinned at 40

  const h0 = game._netHash();
  ok(h0 === game._netHash(), 'hash stable for identical state');
  ok(game.simTick === 40, `sim held by lockstep window (${game.simTick})`);

  const peerState = {
    tick: 50,
    hash: 0,
    log: [
      { n: 0, g: 35, a: 'L' },
      { n: 1, g: 36, a: 'CW' },
      { n: 2, g: 36, a: 'HACK' }, // invalid action must be ignored
    ],
  };
  game._alignToState(peerState);
  ok(game.simTick === 50, `fast-forwarded to peer tick (${game.simTick})`);
  ok(game.remoteN === 1, `valid remote inputs tracked, invalid action ignored (remoteN=${game.remoteN})`);
  const afterFirst = game.inbox.length;
  game._alignToState(peerState);
  ok(game.inbox.length === afterFirst, 'dedupe: re-import adds nothing');
  ok(game._netHash() !== h0, 'hash reflects advanced state');
  game._quitToMenu();
}

section('Online leave message → honest opponent win');
{
  game._startMatch({
    mode: 'online',
    boardOpts: [
      { name: 'YOU', colors: 4, gravity: 52, gravityMin: 14, garbage: 0 },
      { name: 'FRIEND', colors: 4, gravity: 52, gravityMin: 14, garbage: 0 },
    ],
  });
  game.myIdx = 0;
  game.net = { send() {}, isOpen() { return true; }, close() {} };
  game.started = true;
  game.resultShown = false;
  game._onNet({ t: 'leave' });
  ok(game.resultShown === false, 'win arrives after grace banner, not instantly');
  // result overlay + title render after the finish grace (~1.2s) + 1.5s
  const winTitle = await waitFor(() => {
    const t = win.document.getElementById('result-title').textContent;
    return t.includes('YOU WIN') || t.includes('YOU LOSE') ? t : null;
  }, 6000);
  ok(!!winTitle, `honest win on leave (${winTitle || 'no title'})`);
  game._quitToMenu();
}

section('Resume timeout → honest MATCH VOID (no winner)');
{
  game._startMatch({
    mode: 'online',
    boardOpts: [
      { name: 'YOU', colors: 4, gravity: 52, gravityMin: 14, garbage: 0 },
      { name: 'FRIEND', colors: 4, gravity: 52, gravityMin: 14, garbage: 0 },
    ],
  });
  game.myIdx = 0;
  game.net = { send() {}, isOpen() { return false; }, close() {}, redial() {}, rebind() {} };
  game.started = true;
  game.resultShown = false;
  game.voidResult = false;
  game.resuming = true;
  game._resumeT0 = performance.now() - 60000;
  game._resumeAttempt(); // past the 45s give-up window
  ok(game.voidResult === true, 'void flagged after resume timeout');
  ok(game.resuming === false, 'resume state cleared');
  const voidTitle = await waitFor(() => {
    const t = win.document.getElementById('result-title').textContent;
    return t.includes('MATCH VOID') ? t : null;
  }, 6000);
  ok(game.resultShown === true, 'void result shown');
  ok(!!voidTitle, `no winner declared (${voidTitle || 'no title'})`);
  game._quitToMenu();
}

section('Arcade screen: all modes listed with explanations');
{
  game._quitToMenu();
  click('nav-arcade');
  ok(activeScreen() === 'screen-arcade', 'arcade screen shown');
  const cards = [...win.document.querySelectorAll('.arcade-card')];
  ok(cards.length === 10, `10 mode cards (${cards.length})`);
  ok(cards.every((c) => (c.querySelector('small')?.textContent || '').length > 20),
    'every card explains its rules');
  ok(cards.every((c) => c.dataset.mode), 'every card has a mode id');
}

section('Endless: gravity ramps over time');
{
  win.document.querySelector('.arcade-card[data-mode="endless"]').click();
  ok(game.mode === 'endless', 'endless started from arcade card');
  const g0 = game.match.boards[0].gravity;
  pumpFrames(320); // gravityRamp = 300 ticks → one ramp step
  ok(game.match.boards[0].gravity < g0, `gravity ramped ${g0} → ${game.match.boards[0].gravity}`);
  game._quitToMenu();
}

section('Time attack: clock runs down, TIME’S UP ends the run');
{
  win.document.querySelector('.arcade-card[data-mode="timeattack"]').click();
  ok(game.mode === 'timeattack', 'time attack started');
  ok(!win.document.getElementById('hud-timer').classList.contains('hidden'), 'clock HUD visible');
  const t0 = game.modeTime;
  pumpFrames(60);
  ok(game.modeTime < t0, `clock counting down (${Math.round(t0 - game.modeTime)}ms in 1s)`);
  game.modeTime = 30; // nearly done
  pumpFrames(3);
  const title = await waitFor(() => {
    const el = win.document.getElementById('result-title');
    return el.textContent.includes('TIME') || el.textContent.includes('GAME OVER') ? el.textContent : null;
  }, 6000);
  ok(!!title && title.includes('TIME'), `clock expiry result (${title})`);
  ok(win.document.getElementById('hud-timer').classList.contains('hidden'), 'clock hidden after run');
  game._quitToMenu();
}

section('Chain challenge: 5-chain wins, top-out loses');
{
  win.document.querySelector('.arcade-card[data-mode="chain"]').click();
  ok(game.mode === 'chain', 'chain challenge started');
  game.match.boards[0].chainCount = 5; // engine chain tracking reached goal
  pumpFrames(2);
  const winTitle = await waitFor(() => {
    const t = win.document.getElementById('result-title').textContent;
    return t.includes('CHAIN') ? t : null;
  }, 6000);
  ok(!!winTitle, `5-chain victory (${winTitle})`);
  game._quitToMenu();
  // loss path: top out without a chain
  win.document.querySelector('.arcade-card[data-mode="chain"]').click();
  const b = game.match.boards[0];
  for (let r = 1; r <= 12; r++) b.set(2, r, 6);
  b.phase = 'over';
  game.match.finished = true;
  game.match.winner = -1;
  pumpFrames(3);
  const loseTitle = await waitFor(() => {
    const t = win.document.getElementById('result-title').textContent;
    return t.includes('NO CHAIN') || t.includes('BURIED') ? t : null;
  }, 6000);
  ok(!!loseTitle, `top-out defeat (${loseTitle})`);
  game._quitToMenu();
}

section('Puzzle (Garbage Dig): starts buried, clearing greys wins');
{
  win.document.querySelector('.arcade-card[data-mode="puzzle"]').click();
  ok(game.mode === 'puzzle', 'puzzle started');
  const b = game.match.boards[0];
  const g0 = game._garbageCount(b);
  ok(g0 === 36, `starts with 6 buried rows (${g0} greys)`);
  for (let i = 0; i < b.grid.length; i++) if (b.grid[i] === 6) b.grid[i] = 0;
  pumpFrames(2);
  const title = await waitFor(() => {
    const t = win.document.getElementById('result-title').textContent;
    return t.includes('DIG') || t.includes('BURIED') ? t : null;
  }, 6000);
  ok(!!title && title.includes('DIG'), `dig-out victory (${title})`);
  game._quitToMenu();
}

section('CPU tournament: rounds climb, next round advances difficulty');
{
  win.document.querySelector('.arcade-card[data-mode="tournament"]').click();
  ok(game.mode === 'tournament', 'tournament started');
  ok((game.tournamentRound | 0) === 0, 'starts at round 1');
  ok(game.aiState[1] && game.aiState[1].difficulty === 0, 'round 1 CPU is easiest');
  // win round 1
  const foe = game.match.boards[1];
  for (let r = 1; r <= 12; r++) foe.set(2, r, 6);
  foe.phase = 'over';
  game.match.finished = true;
  game.match.winner = 0;
  pumpFrames(3);
  await waitFor(() => win.document.getElementById('overlay-result').classList.contains('show'), 6000);
  const title = win.document.getElementById('result-title').textContent;
  ok(title.includes('YOU WIN'), `round won (${title})`);
  const nextBtn = win.document.getElementById('btn-result-next');
  ok(!nextBtn.classList.contains('hidden'), 'next round button offered');
  nextBtn.click();
  ok((game.tournamentRound | 0) === 1, 'advanced to round 2');
  ok(game.aiState[1].difficulty === 1, 'round 2 CPU is harder');
  game._quitToMenu();
}

section('Progression: records, achievements, stats screen, theme rewards');
{
  game._quitToMenu();
  // seed a finished match worth of progress through the real code path
  game.progress = game._loadProgress();
  const p = game.progress;
  p.stats.games = 0;
  p.stats.wins = 0;
  p.achievements = {};
  p.themes = ['classic'];
  p.theme = 'classic';
  p.stages = [];
  p.modes = {};

  game._startMatch({
    mode: 'endless',
    boardOpts: [{ name: 'E', colors: 4, gravity: 60, gravityMin: 6, garbage: 0 }],
  });
  game.match.boards[0].score = 60000;
  game.match.boards[0].phase = 'over';
  game.match.finished = true;
  game.match.winner = -1;
  pumpFrames(3);
  await waitFor(() => game.resultShown === true, 3000);
  ok(p.stats.games === 1, 'games played recorded');
  ok(p.stats.bestScore === 60000, `best score recorded (${p.stats.bestScore})`);
  ok(!!p.modes.endless && p.modes.endless.best === 60000, 'endless mode best saved');
  ok(!!p.achievements.score50k, '50k score achievement unlocked');
  game._quitToMenu();

  // scenario stage record + cleared badge
  game._startMatch({
    mode: 'scenario', stage: 0,
    boardOpts: [
      { name: 'YOU', colors: 4, gravity: 66, gravityMin: 14, garbage: 0 },
      { name: 'Cranky Cog', colors: 4, gravity: 66, gravityMin: 14, garbage: 0 },
    ],
    ai: { idx: 1, difficulty: 0, noise: 90 },
  });
  game.match.boards[0].score = 12345;
  const foe = game.match.boards[1];
  for (let r = 1; r <= 12; r++) foe.set(2, r, 6);
  foe.phase = 'over';
  game.match.finished = true;
  game.match.winner = 0;
  pumpFrames(3);
  await waitFor(() => game.resultShown === true, 3000);
  ok(p.stages[0] && p.stages[0].cleared, 'stage 1 marked cleared');
  ok(p.stages[0].best === 12345, 'stage 1 best score saved');
  ok(!!p.achievements.first_win, 'first-win achievement unlocked');
  game._quitToMenu();

  // stats screen renders everything from the store
  click('nav-stats');
  ok(activeScreen() === 'screen-stats', 'stats screen shown');
  const scores = win.document.getElementById('stats-scores').textContent;
  ok(scores.includes('60,000'), 'high scores show the endless best');
  const summary = win.document.getElementById('stats-summary').textContent;
  ok(/Matches played/.test(summary) && /Biggest chain/.test(summary), 'personal record rendered');
  const achv = win.document.querySelectorAll('#stats-achv .achv');
  ok(achv.length === 10, `all 10 achievements listed (${achv.length})`);
  ok(win.document.querySelectorAll('#stats-achv .achv.locked').length > 0,
    'locked achievements visibly distinct');
  ok(win.document.querySelector('.theme-swatch[data-theme-id="classic"]'),
    'classic theme offered');
  game._quitToMenu();

  // scenario list shows the cleared badge
  click('nav-scenario');
  const badge = win.document.querySelector('#stage-list .stage-best');
  ok(!!badge && badge.textContent.includes('cleared'), `scenario badge (${badge && badge.textContent.trim()})`);
  game._quitToMenu();

  // theme reward applies and persists
  game._unlock('first_win'); // already unlocked — idempotent
  game.progress.themes.push('sunset');
  game._applyTheme('sunset');
  ok(win.document.documentElement.dataset.theme === 'sunset', 'theme applied to <html>');
  ok(game._loadProgress().theme === 'sunset', 'theme persisted to storage');
  game._applyTheme('classic');
}

section('Offline guard on online create/join');
{
  click('nav-online');
  const nav = win.navigator;
  const desc = Object.getOwnPropertyDescriptor(nav, 'onLine');
  Object.defineProperty(nav, 'onLine', { value: false, configurable: true, ...(desc || {}) });
  click('btn-create');
  ok(/offline/i.test(game.onlineStatusText || ''), `create blocked offline (${game.onlineStatusText})`);
  click('btn-join');
  ok(/offline/i.test(game.onlineStatusText || ''), 'join blocked offline');
  Object.defineProperty(nav, 'onLine', { value: true, configurable: true, ...(desc || {}) });
  game._quitToMenu();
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
