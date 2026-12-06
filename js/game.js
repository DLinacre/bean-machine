/* =========================================================================
 * Bean Machine — game orchestration
 * Screens, match loop (fixed 60Hz), AI turns, local 2P, online lockstep.
 * ========================================================================= */

import { Match, Board, mulberry32, TICK_MS, SPAWN_COL, TOP_ROW } from './engine.js';
import { chooseMove } from './ai.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { NetSession } from './net.js';
import { portraitMarkup } from './portraits.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/* ---------------- scenario (13 original bosses, our own names) --------- */
export const STAGES = [
  { name: 'Cranky Cog',    title: 'Gate Grunt',     colors: 4, gravity: 66, ai: 0, noise: 90, style: 'turtle' },
  { name: 'Bolt Bucket',   title: 'Scrap Scout',    colors: 4, gravity: 62, ai: 0, noise: 80, style: 'rusher' },
  { name: 'Sprocket',      title: 'Gear Grinder',   colors: 4, gravity: 58, ai: 1, noise: 60, style: 'balanced' },
  { name: 'Dusty Droid',   title: 'Dust Devil',     colors: 4, gravity: 54, ai: 1, noise: 50, style: 'mason' },
  { name: 'Gasket',        title: 'Seal Breaker',   colors: 5, gravity: 52, ai: 1, noise: 45, style: 'turtle' },
  { name: 'Piston Pete',   title: 'Pressure Pro',   colors: 5, gravity: 50, ai: 2, noise: 35, style: 'rusher' },
  { name: 'Rusty Rivet',   title: 'Fastener Fiend', colors: 5, gravity: 47, ai: 2, noise: 30, style: 'mason' },
  { name: 'Widget',        title: 'Whiz Kid',       colors: 5, gravity: 44, ai: 2, noise: 24, style: 'balanced' },
  { name: 'Clutch',        title: 'Grip Master',    colors: 5, gravity: 41, ai: 3, noise: 18, style: 'rusher' },
  { name: 'Flywheel',      title: 'Spin Doctor',    colors: 5, gravity: 38, ai: 3, noise: 14, style: 'mason' },
  { name: 'Torque',        title: 'Twist Terror',   colors: 5, gravity: 35, ai: 3, noise: 10, style: 'turtle' },
  { name: 'Magneto Max',   title: 'Pole Puller',    colors: 5, gravity: 32, ai: 4, noise: 6, style: 'rusher' },
  { name: 'OMEGA-0',       title: 'The Machine',    colors: 5, gravity: 29, ai: 4, noise: 3, style: 'balanced' },
];

const CPU_LEVELS = [
  { label: 'Easiest', colors: 4, gravity: 66, ai: 0, noise: 90, garbage: 0, style: 'turtle' },
  { label: 'Easy',    colors: 4, gravity: 60, ai: 1, noise: 55, garbage: 0, style: 'mason' },
  { label: 'Normal',  colors: 5, gravity: 52, ai: 2, noise: 30, garbage: 0, style: 'balanced' },
  { label: 'Hard',    colors: 5, gravity: 44, ai: 3, noise: 16, garbage: 12, style: 'rusher' },
  { label: 'Hardest', colors: 5, gravity: 36, ai: 4, noise: 5,  garbage: 24, style: 'turtle' },
];

const store = {
  get(k, d) {
    try { const v = localStorage.getItem('bm:' + k); return v === null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem('bm:' + k, JSON.stringify(v)); } catch { /* private mode */ }
  },
};

/* ---------------- progression: records, achievements, theme rewards ------- */
const DEFAULT_PROGRESS = {
  stages: [],   // per scenario stage: { best, cleared }
  modes: {},    // per arcade mode bests / counters
  stats: {
    games: 0, wins: 0, timeMs: 0, biggestChain: 0,
    attacksSent: 0, attacksReceived: 0, bestScore: 0,
  },
  achievements: {},      // id -> unlockedAt (ms)
  themes: ['classic'],   // unlocked theme ids
  theme: 'classic',
};

/** Achievements double as unlockable original visual rewards (themes). */
const ACHIEVEMENTS = [
  { id: 'first_win', name: 'First Blood', desc: 'Win any match', theme: 'sunset' },
  { id: 'chain3', name: 'Triple Trouble', desc: 'Make a 3-chain' },
  { id: 'chain5', name: 'Chain Reaction', desc: 'Make a 5-chain', theme: 'candy' },
  { id: 'chain8', name: 'Unstoppable', desc: 'Make an 8-chain' },
  { id: 'score50k', name: 'High Roller', desc: 'Score 50,000 in one game' },
  { id: 'score100k', name: 'Century', desc: 'Score 100,000 in one game' },
  { id: 'champion', name: 'Tournament Champ', desc: 'Clear the CPU tournament', theme: 'midnight' },
  { id: 'scenario_clear', name: 'Scenario Master', desc: 'Clear all 13 stages', theme: 'forest' },
  { id: 'dig_master', name: 'Garbage Gold', desc: 'Complete a Garbage Dig' },
  { id: 'veteran', name: 'Regular', desc: 'Play 25 matches' },
];
const THEME_NAMES = {
  classic: 'Classic', sunset: 'Sunset', candy: 'Candy',
  midnight: 'Midnight', forest: 'Forest',
};

export class Game {
  constructor() {
    this.canvas = $('#game-canvas');
    this.renderer = new Renderer(this.canvas);
    this.audio = new Audio();
    this.screen = 'title';
    this.mode = null;           // 'scenario' | 'versus' | 'exercise' | 'local2p' | 'online'
    this.match = null;
    this.aiState = [null, null];
    this.acc = 0;
    this.lastTime = 0;
    this.running = false;
    this.paused = false;
    this.overlayUntil = 0;      // banner timer
    this.overlayText = '';
    this.overlaySub = '';
    this.net = null;
    this.netRole = null;
    this.inputDelay = 6;
    this.localGenTick = 0;      // tick we last generated an input on
    this.remoteGenTick = 0;     // peer's last announced generation tick
    this.inbox = [];            // remote inputs sorted by appTick
    this.started = false;       // online: sim started
    this.countdown = 0;
    this.stage = store.get('stage', 0);
    this.bestScore = store.get('best', 0);
    this.progress = this._loadProgress();
    try {
      document.documentElement.dataset.theme = this.progress.theme || 'classic';
    } catch { /* no document in exotic embeds */ }
    this.options = store.get('options', {
      sfx: true, music: true, ghost: true, buttons: false,
    });
    this.pendingOnlineConfig = null;
    this.lastResult = null;

    this.audio.sfxOn = this.options.sfx;
    this.audio.musicOn = this.options.music;

    this._bindUI();
    this._bindInput();
    // menus must be natively tappable/scrollable: gestures only run while a
    // match is active (setEnabled(true) happens in _startMatch)
    this.input.setEnabled(false);
    this._bindPause();
    window.addEventListener('resize', () => this.renderer.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.mode && !this.paused && this._allowPause()) this._setPaused(true);
      } else {
        // returning: browsers suspend AudioContext while backgrounded
        this.audio.recover();
      }
    });

    this._show('title');

    // shareable room link: ?room=XXXXX → open online screen and join
    try {
      const room = new URLSearchParams(window.location.search).get('room');
      if (room && /^[A-Za-z0-9]{5}$/.test(room)) {
        const code = room.toUpperCase();
        this._show('online');
        const inp = $('#join-code');
        if (inp) inp.value = code;
        this.onlineStatusText = `Invite link found — joining room ${code}…`;
        this._renderOnline();
        setTimeout(() => { if (this.screen === 'online') $('#btn-join')?.click(); }, 250);
      }
    } catch { /* no location / malformed — ignore */ }

    requestAnimationFrame((t) => this._loop(t));
  }

  _allowPause() {
    return ['scenario', 'versus', 'exercise', 'endless', 'timeattack',
      'chain', 'puzzle', 'tournament'].includes(this.mode);
  }

  /* ================================================================ */
  /* screens                                                          */

  _show(name) {
    this.screen = name;
    $$('.screen').forEach((el) => el.classList.toggle('active', el.id === `screen-${name}`));
    // refresh dynamic bits
    if (name === 'menu') $('#menu-best').textContent = this.bestScore.toLocaleString();
    if (name === 'scenario') this._renderScenario();
    if (name === 'versus') this._renderVersus();
    if (name === 'online') this._renderOnline();
    if (name === 'options') this._renderOptions();
    if (name === 'stats') this._renderStats();
  }

  /** Statistics: high scores, personal record, achievements, theme rewards. */
  _renderStats() {
    const p = this.progress;
    const fmtMs = (ms) => {
      const s = Math.round(ms / 1000);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      return h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
    };
    const cell = (label, value) =>
      `<div class="stat-cell"><b>${value}</b><span>${label}</span></div>`;

    // high scores per mode + scenario bests
    const modeBest = (k, label) => {
      const v = p.modes[k]?.best;
      return v ? cell(label, v.toLocaleString()) : '';
    };
    const cleared = p.stages.filter((s) => s && s.cleared).length;
    $('#stats-scores').innerHTML = [
      p.stats.bestScore ? cell('Best score (any mode)', p.stats.bestScore.toLocaleString()) : '',
      modeBest('endless', 'Endless best'),
      modeBest('timeattack', 'Time attack best'),
      p.modes.chain?.bestChain ? cell('Best chain', `${p.modes.chain.bestChain}-chain`) : '',
      cell('Scenario stages cleared', `${cleared} / 13`),
      p.modes.tournament?.bestRound ? cell('Tournament best round', `${p.modes.tournament.bestRound} / 5`) : '',
      p.modes.tournament?.champions ? cell('Tournament titles', p.modes.tournament.champions) : '',
      p.modes.puzzle?.wins ? cell('Garbage Digs cleared', p.modes.puzzle.wins) : '',
    ].filter(Boolean).join('') || '<div class="stat-cell"><b>—</b><span>Play a match to set records</span></div>';

    $('#stats-summary').innerHTML = [
      cell('Matches played', p.stats.games),
      cell('Wins', p.stats.wins),
      cell('Time playing', fmtMs(p.stats.timeMs)),
      cell('Biggest chain', `${p.stats.biggestChain}-chain`),
      cell('Attacks sent', p.stats.attacksSent.toLocaleString()),
      cell('Attacks survived', p.stats.attacksReceived.toLocaleString()),
    ].join('');

    $('#stats-achv').innerHTML = ACHIEVEMENTS.map((a) => {
      const got = !!p.achievements[a.id];
      return `<div class="achv${got ? '' : ' locked'}">
        <b>${got ? '🏆' : '🔒'} ${a.name}</b><small>${a.desc}</small></div>`;
    }).join('');

    $('#stats-themes').innerHTML = Object.entries(THEME_NAMES).map(([id, label]) => {
      const owned = p.themes.includes(id);
      const active = p.theme === id;
      const dots = id === 'classic'
        ? '<i style="background:#4cd964"></i><i style="background:#4da6ff"></i><i style="background:#ffd23f"></i>'
        : id === 'sunset'
          ? '<i style="background:#ffb03f"></i><i style="background:#ff7a5c"></i><i style="background:#ffd166"></i>'
          : id === 'candy'
            ? '<i style="background:#ff8fd0"></i><i style="background:#7fffd4"></i><i style="background:#ffe066"></i>'
            : id === 'midnight'
              ? '<i style="background:#9fd0ff"></i><i style="background:#b388ff"></i><i style="background:#64ffda"></i>'
              : '<i style="background:#f4e04d"></i><i style="background:#5cd97a"></i><i style="background:#8fe388"></i>';
      return `<button class="theme-swatch${owned ? '' : ' locked'}${active ? ' active' : ''}"
        data-theme-id="${id}" ${owned ? '' : 'disabled'}
        aria-label="Theme ${label}${owned ? '' : ' (locked)'}">
        <span>${owned ? (active ? '✓ ' : '') : '🔒 '}${label}</span>
        <span class="dots">${dots}</span></button>`;
    }).join('');
    $$('#stats-themes .theme-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        this.audio.select();
        this._applyTheme(btn.dataset.themeId);
        this._renderStats();
      });
    });
  }

  _renderScenario() {
    const wrap = $('#stage-list');
    wrap.innerHTML = '';
    STAGES.forEach((s, i) => {
      const btn = document.createElement('button');
      btn.className = 'stage-btn' + (i <= this.stage ? '' : ' locked') + (i === this.stage ? ' current' : '');
      btn.disabled = i > this.stage;
      const rec = this.progress?.stages?.[i];
      const badge = rec && rec.cleared
        ? `<span class="stage-best">✓ cleared${rec.best ? ` · ${rec.best.toLocaleString()}` : ''}</span>`
        : rec && rec.best
          ? `<span class="stage-best">best ${rec.best.toLocaleString()}</span>`
          : '';
      btn.innerHTML = `<span class="stage-thumb">${i <= this.stage ? portraitMarkup(i) : `<span class="stage-num">${i + 1}</span>`}</span>
        <span class="stage-name">${i <= this.stage ? s.name : '???'}</span>
        <span class="stage-title">${i <= this.stage ? s.title : 'locked'}</span>
        ${badge}`;
      btn.addEventListener('click', () => {
        this.audio.unlock(); this.audio.select();
        this._showIntro(i);
      });
      wrap.appendChild(btn);
    });
  }

  /** Scenario intro: portrait splash, then the fight starts. */
  _showIntro(stageIdx) {
    const s = STAGES[stageIdx];
    const ov = $('#overlay-intro');
    $('#intro-portrait').innerHTML = portraitMarkup(stageIdx, 'default');
    $('#intro-stage').textContent = `STAGE ${stageIdx + 1} / 13`;
    $('#intro-name').textContent = s.name;
    $('#intro-title').textContent = s.title;
    ov.classList.add('show');
    this._introStage = stageIdx;
    clearTimeout(this._introTimer);
    const go = () => {
      clearTimeout(this._introTimer);
      ov.classList.remove('show');
      if (this._introStage !== stageIdx) return;
      this._introStage = null;
      const st = STAGES[stageIdx];
      this._startMatch({
        mode: 'scenario', stage: stageIdx,
        boardOpts: [
          { name: 'YOU', colors: st.colors, gravity: st.gravity, gravityMin: 14, garbage: 0 },
          { name: st.name, colors: st.colors, gravity: st.gravity + 4, gravityMin: 16, garbage: 0 },
        ],
        ai: { idx: 1, difficulty: st.ai, noise: st.noise, style: st.style || 'balanced' },
      });
    };
    $('#btn-intro-fight').onclick = go;
    this._introTimer = setTimeout(go, 2800);
  }

  /** Switch the in-match opponent portrait expression (scenario only). */
  _setFoeExpr(expr) {
    const el = $('#foe-portrait');
    if (!el || el.classList.contains('hidden')) return;
    if (el.dataset.expr === expr) return;
    el.dataset.expr = expr;
    const svg = el.querySelector('svg');
    if (svg) {
      svg.setAttribute('class', `portrait expr-${expr}`);
    }
  }

  _reactPortrait(expr, ms) {
    if (this.mode !== 'scenario') return;
    this._setFoeExpr(expr);
    clearTimeout(this._portraitTimer);
    this._portraitTimer = setTimeout(() => {
      this._portraitTimer = null;
      this._setFoeExpr('default');
    }, ms);
  }

  _renderVersus() {
    const wrap = $('#cpu-list');
    wrap.innerHTML = '';
    CPU_LEVELS.forEach((lv, i) => {
      const btn = document.createElement('button');
      btn.className = 'cpu-btn';
      const styleWord = { turtle: 'careful', rusher: 'aggressive', mason: 'flat-builder', balanced: 'steady' }[lv.style] || 'steady';
      btn.innerHTML = `<b>${lv.label}</b><small>${lv.colors} colors · ${styleWord} · ${lv.garbage ? 'handicap start' : 'standard'}</small>`;
      btn.addEventListener('click', () => {
        this.audio.unlock(); this.audio.select();
        this._startMatch({
          mode: 'versus',
          boardOpts: [
            { name: 'YOU', colors: lv.colors, gravity: lv.gravity, gravityMin: 14, garbage: 0 },
            { name: lv.label, colors: lv.colors, gravity: lv.gravity, gravityMin: 14, garbage: lv.garbage },
          ],
          ai: { idx: 1, difficulty: lv.ai, noise: lv.noise, style: lv.style || 'balanced' },
        });
      });
      wrap.appendChild(btn);
    });
  }

  _renderOnline() {
    $('#online-code').textContent = this.net?.code || '—————';
    $('#online-status').textContent = this.onlineStatusText || 'Create a room or join with a code.';
    $('#online-leave').classList.toggle('hidden', !this.net);
    $('#btn-share')?.classList.toggle('hidden', !(this.net && this.net.code));
  }

  _renderOptions() {
    $('#opt-sfx').classList.toggle('on', this.options.sfx);
    $('#opt-music').classList.toggle('on', this.options.music);
    $('#opt-ghost').classList.toggle('on', this.options.ghost);
    $('#opt-buttons').classList.toggle('on', this.options.buttons);
  }

  /* ================================================================ */
  /* UI bindings                                                      */

  _bindUI() {
    $('#btn-start').addEventListener('click', () => {
      this.audio.unlock(); this.audio.select(); this._show('menu');
    });
    $$('.back-btn').forEach((b) => b.addEventListener('click', () => {
      this.audio.unlock(); this.audio.back();
      // the menu's own "◀ Title" returns to the title screen; every other
      // back button returns to the menu
      this._show(b.closest('#screen-menu') ? 'title' : 'menu');
    }));
    $('#nav-scenario').addEventListener('click', () => { this.audio.select(); this._show('scenario'); });
    $('#nav-versus').addEventListener('click', () => { this.audio.select(); this._show('versus'); });
    $('#nav-online').addEventListener('click', () => { this.audio.select(); this._show('online'); });
    $('#nav-local').addEventListener('click', () => { this.audio.select(); this._startLocal2P(); });
    $('#nav-exercise').addEventListener('click', () => { this.audio.select(); this._startExercise(); });
    $('#nav-options').addEventListener('click', () => { this.audio.select(); this._show('options'); });
    $('#nav-howto').addEventListener('click', () => { this.audio.select(); this._show('howto'); });
    $('#nav-arcade').addEventListener('click', () => { this.audio.select(); this._show('arcade'); });
    $('#nav-stats').addEventListener('click', () => { this.audio.select(); this._show('stats'); });

    // arcade screen — every mode, explained, one tap away
    $$('.arcade-card').forEach((card) => card.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.select();
      switch (card.dataset.mode) {
        case 'scenario': this._show('scenario'); break;
        case 'versus': this._show('versus'); break;
        case 'online': this._show('online'); break;
        case 'local': this._startLocal2P(); break;
        case 'exercise': this._startExercise(); break;
        case 'endless': this._startEndless(); break;
        case 'timeattack': this._startTimeAttack(); break;
        case 'chain': this._startChain(); break;
        case 'puzzle': this._startPuzzle(); break;
        case 'tournament': this._startTournament(); break;
        default: break;
      }
    }));

    // online flow
    $('#btn-create').addEventListener('click', async () => {
      this.audio.unlock(); this.audio.select();
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.onlineStatusText = "You're offline — online play needs an internet connection.";
        this._renderOnline(); return;
      }
      this._setupNet();
      try {
        const code = await this.net.createRoom();
        this.onlineStatusText = `Room ${code} — share it with a friend!`;
        this._renderOnline();
        $('#online-wait').classList.add('show');
      } catch {
        this.onlineStatusText = 'Could not create room (network blocked?).';
        this._renderOnline();
      }
    });
    $('#btn-join').addEventListener('click', async () => {
      this.audio.unlock(); this.audio.select();
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.onlineStatusText = "You're offline — online play needs an internet connection.";
        this._renderOnline(); return;
      }
      const code = $('#join-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      if (code.length < 5) { this.onlineStatusText = 'Enter the 5-character room code.'; this._renderOnline(); return; }
      this._setupNet();
      this.onlineStatusText = `Joining ${code}…`;
      this._renderOnline();
      try { await this.net.joinRoom(code); } catch { /* handled via onState */ }
    });
    $('#online-leave').addEventListener('click', () => {
      this.audio.back();
      $('#online-wait').classList.remove('show');
      this.net && this.net.close();
      this.net = null;
    });

    // options toggles
    const toggle = (key, after) => () => {
      this.options[key] = !this.options[key];
      store.set('options', this.options);
      this.audio.unlock(); this.audio.select();
      after && after();
      this._renderOptions();
    };
    $('#opt-sfx').addEventListener('click', toggle('sfx', () => this.audio.setSfx(this.options.sfx)));
    $('#opt-music').addEventListener('click', toggle('music', () => this.audio.setMusic(this.options.music)));
    $('#opt-ghost').addEventListener('click', toggle('ghost'));
    $('#opt-buttons').addEventListener('click', toggle('buttons'));

    // volume sliders — persisted, applied live
    const bindVol = (id, key, apply) => {
      const el = $(id);
      if (!el) return;
      el.value = String(this.options[key] ?? (key === 'volSfx' ? 50 : 32));
      el.addEventListener('input', () => {
        const v = Number(el.value);
        this.options[key] = v;
        store.set('options', this.options);
        apply(v / 100);
      });
      apply((Number(el.value)) / 100);
    };
    bindVol('#vol-sfx', 'volSfx', (v) => this.audio.setSfxVolume(v));
    bindVol('#vol-music', 'volMusic', (v) => this.audio.setMusicVolume(v));

    // sound test: play a representative cue from every event category
    $('#opt-soundtest')?.addEventListener('click', async () => {
      this.audio.unlock();
      const seq = [
        () => this.audio.move(),
        () => this.audio.rotate(),
        () => this.audio.land(),
        () => this.audio.pop(2, 2),
        () => this.audio.chainUp(3),
        () => this.audio.garbageWarn(),
        () => this.audio.attackLaunch(true),
        () => this.audio.attackImpact(true),
        () => this.audio.win(),
        () => this.audio.lose(),
      ];
      for (let i = 0; i < seq.length; i++) {
        setTimeout(seq[i], i * 450);
      }
    });

    // fullscreen (where supported — desktop + Android Chrome; iOS Safari has none)
    $('#opt-fullscreen')?.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        this.audio.select();
      } catch { /* denied or unsupported */ }
    });

    // pause / result overlays
    $('#btn-pause').addEventListener('click', () => {
      if (this.mode && this._allowPause()) this._setPaused(!this.paused);
    });
    $('#btn-resume').addEventListener('click', () => this._setPaused(false));
    $('#btn-quit').addEventListener('click', () => this._quitToMenu());
    $('#btn-again').addEventListener('click', () => this._restart());
    $('#btn-result-menu').addEventListener('click', () => this._quitToMenu());
    $('#btn-result-next').addEventListener('click', () => this._nextStage());

    // online match: explicit leave (forfeits to the opponent — honest loss)
    $('#btn-leave')?.addEventListener('click', () => {
      if (this.mode === 'online') { this.audio.back(); this._quitToMenu(); }
    });

    // shareable room link
    $('#btn-share')?.addEventListener('click', async () => {
      const code = this.net && this.net.code;
      if (!code) return;
      const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
      try {
        if (navigator.share) {
          await navigator.share({ title: 'Bean Machine', text: `Join my Bean Machine room: ${code}`, url });
          this.onlineStatusText = 'Invite shared!';
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
          this.onlineStatusText = 'Invite link copied — send it to your friend!';
        } else {
          this.onlineStatusText = url;
        }
      } catch { /* share sheet dismissed */ }
      this._renderOnline();
    });

    // on-screen button row — pointer events give press AND release on every
    // touchscreen (soft-drop must lift on pointerup/cancel/lost-capture);
    // touch+mouse fallback keeps desktop/jsdom working without duplicates
    // (touchstart preventDefault suppresses emulated mouse events).
    this._ctlHeld = new Set();
    const bindBtn = (b) => {
      const act = b.dataset.act;
      const press = (e) => {
        e.preventDefault();
        this.audio.unlock();
        if (this._ctlHeld.has(act)) return;
        this._ctlHeld.add(act);
        if (b.setPointerCapture && e.pointerId !== undefined) {
          try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
        }
        this._emit(act, 'main');
      };
      const release = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        if (!this._ctlHeld.has(act)) return;
        this._ctlHeld.delete(act);
        if (act === 'D+') this._emit('D-', 'main');
      };
      // bind pointer AND touch/mouse: devices fire one family or both —
      // _ctlHeld dedupes so each press/release emits exactly once
      b.addEventListener('pointerdown', press);
      b.addEventListener('pointerup', release);
      b.addEventListener('pointercancel', release);
      b.addEventListener('lostpointercapture', release);
      b.addEventListener('touchstart', press, { passive: false });
      b.addEventListener('touchend', release, { passive: false });
      b.addEventListener('touchcancel', release);
      b.addEventListener('mousedown', press);
      window.addEventListener('mouseup', release);
    };
    $$('.ctl-btn').forEach(bindBtn);

    // install prompt (Chrome/Edge/Android). iOS Safari has no
    // beforeinstallprompt — show the button with manual steps instead.
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this._installEvent = e;
      $('#btn-install').classList.remove('hidden');
    });
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) {
      let standalone = false;
      try { standalone = window.matchMedia('(display-mode: standalone)').matches; } catch { /* ignore */ }
      if (!standalone) $('#btn-install').classList.remove('hidden');
    }
    $('#btn-install').addEventListener('click', async () => {
      if (this._installEvent) {
        this._installEvent.prompt();
        await this._installEvent.userChoice;
        this._installEvent = null;
        $('#btn-install').classList.add('hidden');
        return;
      }
      // iOS (or prompt dismissed): explain the honest manual path
      try {
        window.bmToast?.('iPhone/iPad: tap Share → “Add to Home Screen”.', { durationMs: 7000 });
      } catch { /* toast optional */ }
    });
  }

  _bindInput() {
    this.input = new Input(window, (action, zone) => this._emit(action, zone));
    // Local 2P touch zones — computed LIVE so orientation changes apply
    // immediately: landscape = left(P1)/right(P2); portrait = top(P2 board)/
    // bottom(P1 board), split just below the foe board so the top of the
    // player's own well never routes to P2.
    this.input.setZoneResolver((x, y) => {
      if (this.mode !== 'local2p') return 'main';
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w > h) return x < w / 2 ? 'main' : 'foe';
      const rects = this.renderer.layout('local2p');
      const splitY = rects.foe ? rects.foe.y + rects.foe.h + 12 : h / 2;
      return y < splitY ? 'foe' : 'main';
    });
    // Local 2P keyboard: P2 = A/D move · S soft · W CCW · E CW · F slam
    this.input.setKeyZone((key) => {
      if (this.mode !== 'local2p') return 'main';
      return ['a', 'd', 's', 'w', 'q', 'e', 'f'].includes(key) ? 'foe' : 'main';
    });
  }

  _bindPause() {
    window.addEventListener('bm:pause', () => {
      if (this.mode && this._allowPause()) this._setPaused(!this.paused);
    });
  }

  _emit(action, zone = 'main') {
    if (!this.match || this.paused || !this.started) return;
    if (zone === 'foe' && this.mode === 'local2p') {
      this._applyInput(1, action);
      return;
    }
    // online: tag with the NEXT tick to process; both peers apply it at
    // gen + inputDelay (uniform input latency, deterministic lockstep).
    if (this.mode === 'online' && this.net) {
      // inputs generated while reconnecting would collide with frozen gens
      if (this.resuming) return;
      const gen = this.localGenTick + 1;
      const n = this._logSeq++; // unique per input — resume dedupe key
      this.inputLog.push({ n, g: gen, a: action });
      this.inbox.push({ app: gen + this.inputDelay, a: action, side: this.myIdx ?? 0, done: false, n });
      this.net.send({ t: 'in', g: gen, a: action, n });
      return;
    }
    this._applyInput(0, action);
  }

  _applyInput(playerIdx, action) {
    const b = this.match.boards[playerIdx];
    if (!b) return;
    const was = b.act(action);
    if (was && (action === 'L' || action === 'R')) this.audio.move();
    if (was && (action === 'CW' || action === 'CCW')) this.audio.rotate();
    if (was && action === 'SLAM') this.audio.slam();
  }

  /* ================================================================ */
  /* match lifecycle                                                  */

  _startMatch(cfg) {
    this.mode = cfg.mode;
    this.cfg = cfg;
    const seed = cfg.seed ?? (Math.floor(Math.random() * 0xffffffff) >>> 0);
    this.seed = seed;
    this.match = new Match({ seed, boardOpts: cfg.boardOpts });
    this.aiState = [null, null];
    if (cfg.ai) {
      this.aiState[cfg.ai.idx] = { difficulty: cfg.ai.difficulty, noise: cfg.ai.noise ?? 50, style: cfg.ai.style || 'balanced' };
    }
    this.paused = false;
    this.started = true;
    this.acc = 0;
    this.inbox = [];
    this.localGenTick = 0;
    this.remoteGenTick = 0;
    this.inputDelay = 6;
    this.resultShown = false;
    this.voidResult = false;
    this._endResume(true); // no stale reconnect timers across matches
    this.renderer.resetFx();
    this._seenLock = [0, 0];
    this._seenAtk = [0, 0];
    // leave button only exists for online matches
    $('#btn-leave')?.classList.toggle('hidden', this.mode !== 'online');
    // countdown HUD only exists for time attack
    this.modeTime = cfg.timeLimit ?? 0;
    this.matchStart = performance.now();
    const timerEl = $('#hud-timer');
    if (timerEl) {
      timerEl.classList.toggle('hidden', this.mode !== 'timeattack');
      if (this.mode === 'timeattack') this._updateTimerHud();
    }
    $('#overlay-pause').classList.remove('show');
    $('#overlay-result').classList.remove('show');
    this._show('game');
    // scenario: show the opponent portrait badge during the match
    const fp = $('#foe-portrait');
    if (cfg.mode === 'scenario') {
      fp.innerHTML = portraitMarkup(cfg.stage, 'default');
      fp.dataset.expr = 'default';
      fp.classList.remove('hidden');
    } else {
      fp.classList.add('hidden');
    }
    this.input.setEnabled(true);
    $('#controls-row').classList.toggle('hidden', !this.options.buttons);
    this._banner(cfg.mode === 'scenario'
      ? `STAGE ${cfg.stage + 1}`
      : cfg.mode === 'versus' ? 'VS CPU' : cfg.mode.toUpperCase(),
      cfg.mode === 'scenario' ? STAGES[cfg.stage].name : '', 90);
    if (cfg.mode === 'scenario' || cfg.mode === 'versus') {
      setTimeout(() => this.audio.countBeep(true), 500);
    }
  }

  _startExercise() {
    this._startMatch({
      mode: 'exercise',
      boardOpts: [
        { name: 'PRACTICE', colors: 5, gravity: 70, gravityMin: 12, garbage: 0 },
      ],
    });
  }

  _startLocal2P() {
    this._startMatch({
      mode: 'local2p',
      boardOpts: [
        { name: 'P1', colors: 4, gravity: 60, gravityMin: 16, garbage: 0 },
        { name: 'P2', colors: 4, gravity: 60, gravityMin: 16, garbage: 0 },
      ],
    });
  }

  /* ---------------- arcade modes (genuinely distinct rules) --------------- */

  /** Endless survival: gravity ramps forever, no opponent — outlast it. */
  _startEndless() {
    this._startMatch({
      mode: 'endless',
      boardOpts: [{
        name: 'ENDLESS', colors: 5,
        gravity: 60, gravityMin: 6, gravityRamp: 300, // ramps a step every 5s
        garbage: 0,
      }],
    });
  }

  /** Time attack: 120s on the clock — biggest score before it hits zero. */
  _startTimeAttack() {
    this._startMatch({
      mode: 'timeattack',
      timeLimit: 120000,
      boardOpts: [{
        name: 'TIME ATTACK', colors: 5,
        gravity: 46, gravityMin: 30, gravityRamp: 1e9, // steady clock pressure
        garbage: 0,
      }],
    });
  }

  /** Chain challenge: build a 5-chain to win; top-out and you're done. */
  _startChain() {
    this._startMatch({
      mode: 'chain',
      goal: 5,
      boardOpts: [{
        name: 'CHAIN', colors: 4,
        gravity: 52, gravityMin: 20, gravityRamp: 1e9,
        garbage: 0,
      }],
    });
  }

  /** Puzzle — Garbage Dig: 6 rows of grey start buried; clear every one. */
  _startPuzzle() {
    this._startMatch({
      mode: 'puzzle',
      boardOpts: [{
        name: 'GARBAGE DIG', colors: 5,
        gravity: 55, gravityMin: 26, gravityRamp: 1e9,
        garbage: 6,
      }],
    });
  }

  /** CPU Tournament: five rounds, CPU difficulty climbs each round. */
  _startTournament() {
    this.tournamentRound = 0;
    this._startTournamentRound();
  }

  _startTournamentRound() {
    const round = this.tournamentRound | 0;
    const lv = CPU_LEVELS[Math.min(round, CPU_LEVELS.length - 1)];
    this._startMatch({
      mode: 'tournament',
      boardOpts: [
        { name: 'YOU', colors: lv.colors, gravity: lv.gravity, gravityMin: 14, garbage: 0 },
        { name: `RIVAL ${round + 1}`, colors: lv.colors, gravity: lv.gravity, gravityMin: 14, garbage: lv.garbage },
      ],
      ai: { idx: 1, difficulty: lv.ai, noise: lv.noise, style: lv.style || 'balanced' },
    });
    this._banner(`ROUND ${round + 1} / 5`, lv.label, 1400);
  }

  _setupNet() {
    if (this.net) { this.net.close(); this.net = null; }
    this.netRole = null; // fresh session — never inherit a stale role
    this.net = new NetSession({
      onState: (state, info) => {
        if (state === 'waiting') {
          this.onlineStatusText = `Waiting for player… room ${info}`;
          this._renderOnline();
        } else if (state === 'connected') {
          if (this.resuming) {
            this._onReconnected();
          } else {
            this.onlineStatusText = 'Connected!';
            this._renderOnline();
            $('#online-wait').classList.remove('show');
            this._beginHandshake();
          }
        } else if (state === 'disconnected') {
          if (this.mode === 'online' && this.started && !this.resultShown) {
            // mid-match drop → freeze and attempt an honest resume
            this._beginResume();
          } else if (this.mode !== 'online') {
            this.onlineStatusText = 'Disconnected.';
            this._renderOnline();
          }
        } else if (state === 'error') {
          if (this.resuming) {
            // dial failures during resume are expected (peer not re-bound
            // yet) — keep retrying until the give-up window expires
            this._resumeLastError = info;
            return;
          }
          this.onlineStatusText = info === 'not-found'
            ? 'Room not found — check the code.'
            : `Connection error (${info}).`;
          this._renderOnline();
        }
      },
      onMessage: (msg) => this._onNet(msg),
    });
  }

  /** Host decides seed & delay; both sides start together. */
  _beginHandshake() {
    if (this.netRole === 'guest' || this.net.role === 'guest') {
      // guest just waits for 'go'
      this.onlineStatusText = 'Starting…';
      this._renderOnline();
      return;
    }
    // host
    const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    const cfg = {
      colors: 5,
      gravity: 52,
      gravityMin: 14,
      garbage: 0,
    };
    // host's own board + guest board (names filled after we know roles)
    this.pendingOnlineConfig = { seed, cfg };
    this.net.send({ t: 'offer', seed, cfg, rtt: Math.round(this.net.rtt) });
  }

  _onNet(msg) {
    // validate: never let a malformed/hostile message corrupt the sim
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    const saneTick = (g) => Number.isFinite(g) && g >= 0 && g < 1e7;
    switch (msg.t) {
      case 'offer': {
        if (!Number.isFinite(msg.seed) || msg.seed < 0 || msg.seed > 0xffffffff ||
            !msg.cfg || typeof msg.cfg !== 'object') return;
        this.lastNetMsg = performance.now();
        // guest received host config — ack with our rtt so delay can be sized
        this.pendingOnlineConfig = {
          seed: msg.seed >>> 0,
          cfg: {
            colors: Math.min(5, Math.max(4, msg.cfg.colors | 0 || 5)),
            gravity: Math.min(80, Math.max(20, msg.cfg.gravity | 0 || 52)),
            gravityMin: Math.min(40, Math.max(8, msg.cfg.gravityMin | 0 || 14)),
            garbage: 0,
          },
        };
        this.net.send({ t: 'ack', rtt: Math.round(this.net.rtt) });
        break;
      }
      case 'ack': {
        this.lastNetMsg = performance.now();
        // host got guest ack → compute delay & start both sides
        const rtt = Math.max(this.net.rtt, Number.isFinite(msg.rtt) ? msg.rtt : 0);
        const delay = Math.max(6, Math.min(24, Math.ceil(rtt / 2 / (1000 / 60)) + 3));
        this.net.send({ t: 'go', delay });
        this._startOnlineMatch(delay, 'host');
        break;
      }
      case 'go': {
        this.lastNetMsg = performance.now();
        // guest starts with the host's parameters (clamp to sane range)
        const delay = Math.max(6, Math.min(24, Number.isFinite(msg.delay) ? Math.round(msg.delay) : 8));
        this._startOnlineMatch(delay, 'guest');
        break;
      }
      case 'in': {
        if (!saneTick(msg.g)) return;
        if (msg.a !== 'L' && msg.a !== 'R' && msg.a !== 'CW' && msg.a !== 'CCW' &&
            msg.a !== 'D+' && msg.a !== 'D-' && msg.a !== 'SLAM') return;
        this.lastNetMsg = performance.now();
        // remote input generated on their tick g → apply at g + delay on
        // OUR board copy of theirs (boards are [host, guest] on both peers)
        const remoteSide = 1 - (this.myIdx ?? 0);
        const n = Number.isFinite(msg.n) ? msg.n : null;
        if (n !== null && n > (this.remoteN ?? -1)) this.remoteN = n;
        this.inbox.push({ app: msg.g + this.inputDelay, a: msg.a, side: remoteSide, done: false, n });
        if (msg.g > this.remoteGenTick) this.remoteGenTick = msg.g;
        break;
      }
      case 'tick': {
        if (!saneTick(msg.g)) return;
        this.lastNetMsg = performance.now();
        // peer processed up to tick g — releases our hold window
        if (msg.g > this.remoteGenTick) this.remoteGenTick = msg.g;
        break;
      }
      case 'over': {
        this.lastNetMsg = performance.now();
        // the sender's board died → we win
        if (!this.resultShown) this._finish(this.myIdx ?? 0);
        break;
      }
      case 'leave': {
        // opponent quit on purpose → legitimate win for us
        this.lastNetMsg = performance.now();
        if (this.mode === 'online' && !this.resultShown) {
          this._endResume();
          this._banner('OPPONENT LEFT', 'You win!', 1600);
          setTimeout(() => { if (!this.resultShown) this._finish(this.myIdx ?? 0); }, 1200);
        }
        break;
      }
      /* ---- reconnection / resume (deterministic lockstep recovery) ---- */
      case 'resume': {
        if (this.mode !== 'online' || this.resultShown) return;
        this.lastNetMsg = performance.now();
        if (!this.resuming) this._beginResume(true); // they saw a drop we didn't
        // align MY sim to their (equal-or-higher) tick using their input log,
        // then answer with my aligned state + my full input log
        this._alignToState(msg);
        if (this.net) {
          this.net.send({
            t: 'resume-state', tick: this.simTick, hash: this._netHash(), log: this.inputLog,
          });
        }
        break;
      }
      case 'resume-state': {
        if (!this.resuming || this.resultShown) return;
        this.lastNetMsg = performance.now();
        this._alignToState(msg); // catch up if we're the lower side
        if (this.simTick === msg.tick && this._netHash() === msg.hash) {
          if (this.net) this.net.send({ t: 'resume-go', tick: this.simTick, hash: msg.hash });
          this._resumeSuccess();
        } else {
          if (this.net) this.net.send({ t: 'resume-fail' });
          this._resumeFail('desync');
        }
        break;
      }
      case 'resume-go': {
        if (!this.resuming || this.resultShown) return;
        this.lastNetMsg = performance.now();
        if (this.simTick === msg.tick && this._netHash() === msg.hash) this._resumeSuccess();
        else this._resumeFail('desync');
        break;
      }
      case 'resume-fail': {
        if (this.resultShown) return;
        this._resumeFail('desync');
        break;
      }
      default: break; // unknown types ignored (forward compatible)
    }
  }

  /* ================================================================ */
  /* reconnection: freeze → re-dial → exchange logs → verify → resume  */

  /** Deterministic fingerprint of the whole match state at this instant. */
  _netHash() {
    const m = this.match;
    if (!m || !m.boards[0] || !m.boards[1]) return 0;
    const h = (m.boards[0].hash() ^ Math.imul(m.boards[1].hash(), 0x85ebca6b)
      ^ Math.imul(this.simTick >>> 0, 0xc2b2ae35)) >>> 0;
    return h;
  }

  /**
   * Import the peer's own-input log entries we don't have yet, then run our
   * frozen sim forward to their tick. Both operations are deterministic: the
   * same inputs in canonical side order always produce the same boards.
   */
  _alignToState(msg) {
    if (!this.match || !msg) return;
    const remoteSide = 1 - (this.myIdx ?? 0);
    const acts = new Set(['L', 'R', 'CW', 'CCW', 'D+', 'D-', 'SLAM']);
    const log = Array.isArray(msg.log) ? msg.log : [];
    // dedupe key: sequence number per side (gens may repeat within a tick)
    const have = new Set(this.inbox.filter((i) => i.side === remoteSide && i.n != null)
      .map((i) => i.n));
    for (const e of log) {
      if (!e || !Number.isFinite(e.n) || !Number.isFinite(e.g) || !acts.has(e.a)) continue;
      if (e.n <= (this.remoteN ?? -1) || have.has(e.n)) continue;
      have.add(e.n);
      this.inbox.push({
        app: e.g + this.inputDelay, a: e.a, side: remoteSide, done: false, n: e.n,
      });
      if (e.n > (this.remoteN ?? -1)) this.remoteN = e.n;
      if (e.g > this.remoteGenTick) this.remoteGenTick = e.g;
    }
    // fast-forward to their tick — identical to one _tickOnline step batch
    const target = Number.isFinite(msg.tick) ? msg.tick : this.simTick;
    let guard = 0;
    while (this.simTick < target && guard++ < 60 * 60 * 10) {
      this.simTick++;
      this.localGenTick = this.simTick;
      const due = this.inbox.filter((i) => !i.done && i.app <= this.simTick);
      due.sort((a, b) => a.side - b.side);
      for (const item of due) {
        this._applyInput(item.side, item.a);
        item.done = true;
      }
      this.inbox = this.inbox.filter((i) => !i.done);
      this._stepMatch();
      if (this.match.finished) break;
    }
  }

  /**
   * Connection dropped mid-match: FREEZE the sim and try to re-establish.
   * Never declares a winner by itself — an honest outcome comes from
   * 'leave' (opponent quit), a board death, or a resume failure (void).
   */
  _beginResume(fromPeer = false) {
    if (this.mode !== 'online' || this.resultShown) return;
    if (this.resuming && !fromPeer) return;
    if (!this.resuming) {
      this.resuming = true;
      this._resumeSent = false;
      this._resumeExchT0 = 0;
      this._resumeT0 = performance.now();
      this.lastNetMsg = performance.now();
      this._banner('CONNECTION LOST', 'Reconnecting…', 120000);
      this._resumeTimer = setInterval(() => this._resumeAttempt(), 2500);
    }
    this._resumeAttempt();
  }

  /** One re-dial / re-bind attempt; enforces the 45s give-up window. */
  _resumeAttempt() {
    if (!this.resuming || this.resultShown) return;
    if (performance.now() - this._resumeT0 > 45000) { this._resumeFail('timeout'); return; }
    if (this.net && this.net.isOpen()) { this._onReconnected(); return; }
    if (this.net && this._resumeExchT0 && performance.now() - this._resumeExchT0 > 8000) {
      // channel reported open but the exchange stalled — break it and redial
      this._resumeExchT0 = 0;
      this._resumeSent = false;
      try { this.net.dropConn(); } catch { /* next attempt */ }
      return;
    }
    if (!this.net) return;
    if (this.netRole === 'guest') this.net.redial();
    else this.net.rebind();
  }

  /** Channel is back: host initiates the state exchange, guest answers. */
  _onReconnected() {
    if (!this.resuming || this.resultShown || !this.net) return;
    this.lastNetMsg = performance.now();
    if (this._resumeSent) return;
    this._resumeSent = true;
    this._resumeExchT0 = performance.now();
    if (this.netRole === 'host') {
      this.net.send({
        t: 'resume', tick: this.simTick, hash: this._netHash(), log: this.inputLog,
      });
    }
    // guest waits for the host's 'resume' (handled in _onNet)
  }

  _resumeSuccess() {
    this._endResume();
    this.lastNetMsg = performance.now();
    this._banner('RECONNECTED!', '', 1400);
    // if my board died during the gap, the opponent still needs to know
    const mine = this.match && this.match.boards[this.myIdx ?? 0];
    if (mine && mine.phase === 'over') this._onNetOver();
  }

  _resumeFail(reason) {
    if (this.resultShown) return;
    this._endResume();
    this.voidResult = true;
    this._banner(reason === 'timeout' ? 'CONNECTION LOST' : 'SYNC ERROR',
      'Match abandoned', 4000);
    setTimeout(() => { if (!this.resultShown) this._voidFinish(); }, 1600);
  }

  /** Clear resume timers/flags (silent = used when starting a fresh match). */
  _endResume(silent = false) {
    if (this._resumeTimer) clearInterval(this._resumeTimer);
    this._resumeTimer = null;
    this.resuming = false;
    this._resumeSent = false;
    this._resumeExchT0 = 0;
    if (!silent) this.lastNetMsg = performance.now();
  }

  /** Honest no-winner outcome — neither side is declared the victor. */
  _voidFinish() {
    if (this.resultShown) return;
    this.voidResult = true;
    if (this.match) {
      this.match.finished = true;
      this.match.winner = -1;
    }
    this._afterFinish();
  }

  _startOnlineMatch(delay, role) {
    this.netRole = role;
    this.inputDelay = delay;
    const seed = this.pendingOnlineConfig.seed;
    const c = this.pendingOnlineConfig.cfg;
    // boards are [host, guest] on BOTH peers; renderer shows mine big
    this.myIdx = role === 'host' ? 0 : 1;
    this._startMatch({
      mode: 'online',
      seed,
      boardOpts: [
        { name: role === 'host' ? 'YOU' : 'FRIEND', colors: c.colors, gravity: c.gravity, gravityMin: c.gravityMin, garbage: 0 },
        { name: role === 'host' ? 'FRIEND' : 'YOU', colors: c.colors, gravity: c.gravity, gravityMin: c.gravityMin, garbage: 0 },
      ],
    });
    // both peers start their tick counters at 0; the hold window keeps the
    // counters within `delay` of each other despite the network offset.
    this.simTick = 0;
    this.localGenTick = 0;
    this.remoteGenTick = 0;
    this.inbox = [];
    this.inputLog = [];      // own inputs (for resume log-resend)
    this._logSeq = 0;        // monotonic input sequence number
    this.remoteN = -1;       // highest remote sequence received
    this.resuming = false;
    this._endResume(true);   // clear any stale resume timers from a prior match
    this.voidResult = false;
    this.started = true;
    this.lastNetMsg = performance.now();
    this._banner('READY…', '', 900);
    setTimeout(() => { if (this.mode === 'online') this._banner('GO!', '', 700); this.audio.countBeep(true); }, 1000);
    $('#overlay-pause').classList.remove('show');
    this._show('game');
  }

  _onNetOver() {
    if (this.net && this.net.isOpen()) this.net.send({ t: 'over' });
  }

  _setPaused(v) {
    if (!this.mode) return;
    // lift soft-drop BEFORE the paused flag blocks emissions (stuck-fast-drop fix)
    if (v) { this.input._releaseSoft(); this._ctlHeld?.clear(); }
    this.paused = v;
    $('#overlay-pause').classList.toggle('show', v);
    if (v) this.audio.select();
  }

  _quitToMenu() {
    this.audio.back();
    // leaving an online match on purpose = honest forfeit for the opponent
    if (this.mode === 'online' && this.net && this.net.isOpen()) {
      try { this.net.send({ t: 'leave' }); } catch { /* channel dying */ }
    }
    this._endResume(true);
    this.started = false;
    this.mode = null;
    this.match = null;
    this.input.setEnabled(false);
    if (this.net) { this.net.close(); this.net = null; }
    $('#overlay-pause').classList.remove('show');
    $('#overlay-result').classList.remove('show');
    $('#online-wait').classList.remove('show');
    this._show('menu');
  }

  _restart() {
    $('#overlay-result').classList.remove('show');
    const cfg = { ...this.cfg, seed: Math.floor(Math.random() * 0xffffffff) >>> 0 };
    if (this.mode === 'online') {
      // rematch: reuse handshake — but only if the channel is still alive
      if (!this.net || !this.net.isOpen()) {
        this.onlineStatusText = 'Connection lost — create or join a new room.';
        this._quitToMenu();
        return;
      }
      this.voidResult = false;
      this._beginHandshake();
      return;
    }
    this._startMatch(cfg);
  }

  _nextStage() {
    $('#overlay-result').classList.remove('show');
    if (this.mode === 'tournament') {
      this.tournamentRound = (this.tournamentRound | 0) + 1;
      if (this.tournamentRound < 5) {
        this.audio.select();
        this._startTournamentRound();
      } else {
        this._quitToMenu();
      }
      return;
    }
    const next = (this.cfg.stage ?? -1) + 1;
    if (this.mode === 'scenario' && next < STAGES.length) {
      const s = STAGES[next];
      this._startMatch({
        mode: 'scenario', stage: next,
        boardOpts: [
          { name: 'YOU', colors: s.colors, gravity: s.gravity, gravityMin: 14, garbage: 0 },
          { name: s.name, colors: s.colors, gravity: s.gravity + 4, gravityMin: 16, garbage: 0 },
        ],
        ai: { idx: 1, difficulty: s.ai, noise: s.noise, style: s.style || 'balanced' },
      });
    } else {
      this._quitToMenu();
    }
  }

  _banner(text, sub = '', ms = 1200) {
    this.overlayText = text;
    this.overlaySub = sub;
    this.overlayUntil = performance.now() + ms;
  }

  /* ================================================================ */
  /* main loop                                                        */

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(100, now - (this.lastTime || now));
    this.lastTime = now;

    if (this.mode && this.match) {
      if (!this.paused) this._tick(dt);
      this._draw();
      if (this.overlayUntil > now) {
        this.renderer.banner(this.overlayText, this.overlaySub);
      }
    } else if (this.screen === 'title' || this.screen === 'menu' ||
               this.screen === 'scenario' || this.screen === 'versus' ||
               this.screen === 'online' || this.screen === 'options' ||
               this.screen === 'howto' || this.screen === 'arcade' ||
               this.screen === 'stats') {
      this._drawIdle(now);
    }
  }

  _tick(dt) {
    const m = this.match;

    if (this.mode === 'online') {
      this._tickOnline(dt);
      return;
    }

    // AI turns (local modes)
    if (m.boards.length > 1 && this.aiState[1]) this._driveAI(1, dt);

    // arcade mode rules: clock, goals, dig-out
    this._tickArcade(dt);

    this.acc += dt;
    let steps = 0;
    while (this.acc >= TICK_MS && steps < 5) {
      this.acc -= TICK_MS;
      steps++;
      this._stepMatch();
      if (m.finished) break;
    }
    if (m.finished && !this.resultShown) this._afterFinish();
  }

  /** Per-mode win/lose rules that run alongside the normal simulation. */
  _tickArcade(dt) {
    if (this.resultShown || !this.match || !this.started) return;
    const b = this.match.boards[0];
    if (!b || b.phase === 'over') return;

    if (this.mode === 'timeattack') {
      this.modeTime = Math.max(0, (this.modeTime ?? 0) - dt);
      this._updateTimerHud();
      if (this.modeTime <= 0) {
        this._finish(0); // clock hit zero — the run ends with your score
        return;
      }
    }

    if (this.mode === 'chain') {
      const chain = Math.max(b.chainCount || 0, (b.resolve && b.resolve.chainCount) || 0);
      if (chain >= (this.cfg?.goal ?? 5)) {
        this._finish(0); // goal chain reached — win
        return;
      }
    }

    if (this.mode === 'puzzle') {
      if (this._garbageCount(b) === 0) {
        this._finish(0); // every grey bean dug out — win
        return;
      }
    }
  }

  _garbageCount(b) {
    let n = 0;
    for (let i = 0; i < b.grid.length; i++) if (b.grid[i] === 6) n++;
    return n;
  }

  _updateTimerHud() {
    const el = $('#hud-timer');
    if (!el) return;
    const ms = this.modeTime ?? 0;
    const s = Math.ceil(ms / 1000);
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    el.classList.toggle('low', ms <= 15000);
  }

  _tickOnline(dt) {
    const m = this.match;
    if (!this.started) return;

    // frozen while reconnection is in progress — sim must not advance
    if (this.resuming) {
      $('#net-stall').classList.add('show');
      return;
    }

    // connection liveness: no messages for 10s → try to recover honestly
    if (this.lastNetMsg && performance.now() - this.lastNetMsg > 10000) {
      this._beginResume();
      return;
    }

    // hold if we'd outrun the peer's processed ticks beyond the delay
    // window — this is what keeps both deterministic sims in lockstep.
    const maxAhead = this.remoteGenTick + this.inputDelay;
    if (this.simTick >= maxAhead) {
      $('#net-stall').classList.add('show');
      return;
    }
    $('#net-stall').classList.remove('show');

    this.acc += dt;
    let steps = 0;
    while (this.acc >= TICK_MS && steps < 5 && this.simTick < maxAhead) {
      this.acc -= TICK_MS;
      steps++;
      this.simTick++;
      this.localGenTick = this.simTick;
      // Apply all inputs scheduled for this tick. CRITICAL: canonical order —
      // side 0 before side 1 (stable within a side). Locking can draw from
      // the shared RNG mid-application, so both peers must apply in the
      // exact same order or the simulations desync.
      const due = this.inbox.filter((i) => !i.done && i.app <= this.simTick);
      due.sort((a, b) => a.side - b.side);
      for (const item of due) {
        this._applyInput(item.side, item.a);
        item.done = true;
      }
      if (this.inbox.length > 64) this.inbox = this.inbox.filter((i) => !i.done);
      this._stepMatch();
      // announce how far we've processed (releases the peer's hold)
      this.net.send({ t: 'tick', g: this.simTick });
      if (m.finished) break;
    }

    if (m.finished && !this.resultShown) {
      const mine = m.boards[this.myIdx];
      if (mine && mine.phase === 'over') this._onNetOver();
      this._afterFinish();
    }
  }

  _stepMatch() {
    const m = this.match;
    // track pops for audio BEFORE stepping (lastPops filled during step)
    const before = m.boards.map((b) => b.score);
    const pendingBefore = m.boards.map((b) => b.pendingNuisance);
    const chainBefore = m.boards.map((b) => (b.resolve ? b.resolve.chainCount : 0));

    m.step();

    for (let i = 0; i < m.boards.length; i++) {
      const b = m.boards[i];
      // sound: score jumped → a pop happened
      if (b.score > before[i]) {
        const chain = b.resolve ? b.resolve.chainCount || 1 : 1;
        this.audio.pop(chain);
        if (chain >= 2 && chain > (chainBefore[i] || 0)) this.audio.chainUp(chain);
        this.renderer.burstPops(b, this._rectFor(i));
        if (chain >= 5) this.renderer.addShake(Math.min(6, chain - 3));
        // progression: chain achievements from the human side(s)
        const mine = this.mode === 'online' ? (this.myIdx ?? 0) : 0;
        const isMine = this.mode === 'local2p' || i === mine;
        if (isMine) this._noteChain(chain);
      }
      if (b.pendingNuisance > pendingBefore[i]) this.audio.garbageWarn();
      if (b.shake === 8) this.audio.garbageLand(); // garbage just landed

      // landing squash (cosmetic): new lock since last tick
      if (this._seenLock[i] !== b.lockSeq) {
        this._seenLock[i] = b.lockSeq;
        if (b.lastLock) {
          const cells = b.lastLock.cells.map(([c, r]) => [c, r]);
          for (const f of b.lastFalls || []) cells.push([f.c, f.to]);
          this.renderer.queueLand(b, cells);
        }
      }

      // incoming attack → big red bean / grey volley animation
      if (this._seenAtk[i] !== b.attackSeq) {
        this._seenAtk[i] = b.attackSeq;
        const n = b.lastAttack ? b.lastAttack.n : 0;
        // progression: attack counters (attackSeq = garbage delivered to i)
        if (n > 0 && this.progress) {
          const mine = this.mode === 'online' ? (this.myIdx ?? 0) : 0;
          if (i === mine) this.progress.stats.attacksReceived += n;
          else this.progress.stats.attacksSent += n;
        }
        if (n > 0 && m.tick > 5) {
          const big = n >= 30;
          this.renderer.launchAttack({
            fromRect: this._rectFor(1 - i),
            toRect: this._rectFor(i),
            n,
            onLaunch: () => this.audio.attackLaunch(big),
            onImpact: () => this.audio.attackImpact(big),
          });
          this._reactPortrait(big ? 'surprised' : 'worried', big ? 1500 : 700);
        }
      }
    }
  }

  _driveAI(idx, dt) {
    const b = this.match.boards[idx];
    const cfg = this.aiState[idx];
    if (!cfg || !b || b.phase === 'over') return;
    if (!b.pair) { this.aiState[idx].plan = null; return; }

    let st = this.aiState[idx];
    if (!st.plan || st.plan.placed !== b.piecesPlaced) {
      const mv = chooseMove(b, {
        difficulty: cfg.difficulty,
        style: cfg.style || 'balanced',
        rand: mulberry32((this.seed ^ (b.piecesPlaced * 2654435761)) >>> 0),
      });
      if (!mv) return;
      st.plan = {
        placed: b.piecesPlaced,
        col: mv.col, rot: mv.rot,
        wait: mv.think + (cfg.noise ? Math.floor((cfg.noise / 90) * Math.random() * 300) : 0),
        step: 0,
      };
      return;
    }

    const plan = st.plan;
    if (plan.wait > 0) { plan.wait -= dt; return; }
    plan.step += dt;
    if (plan.step < 55) return; // human-ish cadence ~1 action / 55ms
    plan.step = 0;

    const pair = b.pair;
    const cur = pair.rot;
    if (cur !== plan.rot) {
      const cw = (plan.rot - cur + 4) % 4;
      const ccw = (cur - plan.rot + 4) % 4;
      this._applyInput(idx, cw <= ccw ? 'CW' : 'CCW');
      return;
    }
    if (pair.pivotCol < plan.col) { this._applyInput(idx, 'R'); return; }
    if (pair.pivotCol > plan.col) { this._applyInput(idx, 'L'); return; }
    this._applyInput(idx, 'SLAM');
    plan.placed = -1; // force re-plan after this lock
  }

  /* ================================================================ */
  /* finish & results                                                 */

  /* ---------------- progression storage ---------------- */
  _loadProgress() {
    const p = store.get('progress', {});
    return {
      stages: Array.isArray(p.stages) ? p.stages : [],
      modes: p.modes && typeof p.modes === 'object' ? p.modes : {},
      stats: { ...DEFAULT_PROGRESS.stats, ...(p.stats && typeof p.stats === 'object' ? p.stats : {}) },
      achievements: p.achievements && typeof p.achievements === 'object' ? p.achievements : {},
      themes: Array.isArray(p.themes) && p.themes.length ? p.themes : ['classic'],
      theme: typeof p.theme === 'string' ? p.theme : 'classic',
    };
  }

  _saveProgress() {
    store.set('progress', this.progress);
  }

  /** Unlock an achievement (idempotent) + its theme reward, with a toast. */
  _unlock(id) {
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def || this.progress.achievements[id]) return false;
    this.progress.achievements[id] = Date.now();
    if (def.theme && !this.progress.themes.includes(def.theme)) {
      this.progress.themes.push(def.theme);
    }
    this._saveProgress();
    try {
      window.bmToast?.(`🏆 ${def.name} — ${def.desc}`, { durationMs: 5000 });
    } catch { /* toasts optional */ }
    return true;
  }

  _applyTheme(id) {
    this.progress.theme = id;
    this._saveProgress();
    try { document.documentElement.dataset.theme = id; } catch { /* ignore */ }
  }

  /** Live chain achievements — called as resolutions complete. */
  _noteChain(chain) {
    if (!chain) return;
    if (chain > this.progress.stats.biggestChain) {
      this.progress.stats.biggestChain = chain;
      this._saveProgress();
    }
    if (chain >= 3) this._unlock('chain3');
    if (chain >= 5) this._unlock('chain5');
    if (chain >= 8) this._unlock('chain8');
  }

  /** Persist records/stats after every finished match. */
  _recordFinish(playerWon) {
    const p = this.progress;
    const m = this.match;
    if (!m) return;
    const mine = this.mode === 'online' ? (this.myIdx ?? 0) : 0;
    const score = m.boards[mine]?.score ?? 0;
    p.stats.games++;
    if (playerWon) p.stats.wins++;
    if (this.matchStart) p.stats.timeMs += Math.max(0, performance.now() - this.matchStart);
    p.stats.bestScore = Math.max(p.stats.bestScore, score);

    if (this.mode === 'scenario' && Number.isFinite(this.cfg?.stage)) {
      const i = this.cfg.stage;
      const rec = p.stages[i] || { best: 0, cleared: false };
      rec.best = Math.max(rec.best || 0, score);
      if (playerWon) rec.cleared = true;
      p.stages[i] = rec;
      if (rec.cleared) this._unlock('first_win');
      if (p.stages.length >= 13 && p.stages.slice(0, 13).every((s) => s && s.cleared)) {
        this._unlock('scenario_clear');
      }
    }

    const mode = this.mode;
    if (mode === 'endless' || mode === 'timeattack') {
      const rec = p.modes[mode] || { best: 0 };
      rec.best = Math.max(rec.best || 0, score);
      p.modes[mode] = rec;
    } else if (mode === 'chain') {
      const rec = p.modes.chain || { bestChain: 0, wins: 0 };
      rec.bestChain = Math.max(rec.bestChain || 0, m.boards[mine]?.chainCount || 0);
      if (playerWon) rec.wins = (rec.wins || 0) + 1;
      p.modes.chain = rec;
    } else if (mode === 'puzzle') {
      const rec = p.modes.puzzle || { wins: 0 };
      if (playerWon) {
        rec.wins = (rec.wins || 0) + 1;
        this._unlock('dig_master');
      }
      p.modes.puzzle = rec;
    } else if (mode === 'tournament') {
      const round = (this.tournamentRound | 0) + 1;
      const rec = p.modes.tournament || { champions: 0, bestRound: 0 };
      rec.bestRound = Math.max(rec.bestRound || 0, playerWon ? round : round - 1);
      if (playerWon && round >= 5) {
        rec.champions = (rec.champions || 0) + 1;
        this._unlock('champion');
      }
      p.modes.tournament = rec;
    }

    if (playerWon) this._unlock('first_win');
    if (score >= 50000) this._unlock('score50k');
    if (score >= 100000) this._unlock('score100k');
    if (p.stats.games >= 25) this._unlock('veteran');
    this._saveProgress();
  }

  _afterFinish() {
    const m = this.match;
    this.resultShown = true;
    this.input.setEnabled(false);
    $('#hud-timer')?.classList.add('hidden');

    let playerWon = false;
    let text = '', sub = '';

    if (this.voidResult) {
      // honest no-winner outcome (unrecoverable connection loss / desync)
      text = 'MATCH VOID';
      sub = 'Connection lost — no winner';
      this.audio.back();
    } else if (this.mode === 'online') {
      const mine = m.boards[this.myIdx];
      playerWon = mine && mine.phase !== 'over';
      text = playerWon ? 'YOU WIN!' : 'YOU LOSE';
      sub = 'Rematch?';
    } else if (this.mode === 'local2p') {
      const aDead = m.boards[0].phase === 'over';
      const bDead = m.boards[1].phase === 'over';
      if (aDead && bDead) { text = 'DRAW!'; sub = 'So close!'; }
      else if (bDead) { text = 'P1 WINS!'; sub = 'Player 1 takes it'; playerWon = true; }
      else { text = 'P2 WINS!'; sub = 'Player 2 takes it'; }
    } else if (this.mode === 'scenario' || this.mode === 'versus') {
      const foe = m.boards[1];
      playerWon = foe && foe.phase === 'over';
      text = playerWon ? 'VICTORY!' : 'DEFEATED';
      sub = playerWon
        ? (this.mode === 'scenario' ? `${STAGES[this.cfg.stage].name} is scrap!` : 'You beat the CPU!')
        : 'Try again?';
    } else if (this.mode === 'endless') {
      text = 'GAME OVER';
      sub = `Score ${m.boards[0].score.toLocaleString()} · survived ${m.boards[0].piecesPlaced} pieces`;
      playerWon = false;
    } else if (this.mode === 'timeattack') {
      const dead = m.boards[0].phase === 'over';
      playerWon = !dead;
      text = dead ? 'GAME OVER' : "TIME'S UP!";
      sub = dead ? 'Stack topped out' : `Score ${m.boards[0].score.toLocaleString()}`;
    } else if (this.mode === 'chain') {
      const goal = this.cfg?.goal ?? 5;
      playerWon = m.boards[0].phase !== 'over';
      text = playerWon ? `${goal}-CHAIN!` : 'NO CHAIN';
      sub = playerWon ? 'Challenge cleared!' : `Needed a ${goal}-chain`;
    } else if (this.mode === 'puzzle') {
      playerWon = m.boards[0].phase !== 'over' && this._garbageCount(m.boards[0]) === 0;
      text = playerWon ? 'DIG COMPLETE!' : 'BURIED!';
      sub = playerWon ? 'Every grey bean cleared' : 'The garbage won this time';
    } else if (this.mode === 'tournament') {
      const foe = m.boards[1];
      playerWon = foe && foe.phase === 'over';
      const round = (this.tournamentRound | 0) + 1;
      if (playerWon && round >= 5) {
        text = 'CHAMPION!';
        sub = 'Tournament cleared!';
      } else if (playerWon) {
        text = 'YOU WIN!';
        sub = `Round ${round} of 5 down`;
      } else {
        text = 'ELIMINATED';
        sub = `Went out in round ${round}`;
      }
    } else {
      text = 'GAME OVER';
      sub = `Score ${m.boards[0].score.toLocaleString()}`;
    }

    if (!this.voidResult) this._recordFinish(playerWon);

    if (!this.voidResult) {
      if (playerWon) this.audio.win(); else this.audio.lose();
      if (playerWon) this.renderer.confettiBurst();
    }

    // scenario result portrait — victorious or defeated
    const rp = $('#result-portrait');
    if (this.mode === 'scenario') {
      rp.innerHTML = portraitMarkup(this.cfg.stage, playerWon ? 'victorious' : 'defeated');
      rp.classList.remove('hidden');
      clearTimeout(this._portraitTimer);
      this._portraitTimer = null;
      this._setFoeExpr(playerWon ? 'defeated' : 'victorious');
    } else {
      rp.classList.add('hidden');
    }

    // progress & high scores
    const myScore = m.boards[this.myIdx ?? 0]?.score ?? 0;
    if (myScore > this.bestScore) {
      this.bestScore = myScore;
      store.set('best', myScore);
    }
    if (this.mode === 'scenario' && playerWon && this.cfg.stage === this.stage && this.stage < STAGES.length - 1) {
      this.stage = this.cfg.stage + 1;
      store.set('stage', this.stage);
    }

    this._banner(text, sub, 1400);

    setTimeout(() => {
      $('#result-title').textContent = text;
      $('#result-sub').textContent = sub;
      const scores = $('#result-scores');
      scores.innerHTML = '';
      this.match.boards.forEach((b) => {
        const row = document.createElement('div');
        row.className = 'score-row';
        row.innerHTML = `<span>${b.name}</span><b>${b.score.toLocaleString()}</b>`;
        scores.appendChild(row);
      });
      const showNext =
        (this.mode === 'scenario' && playerWon && this.cfg.stage < STAGES.length - 1) ||
        (this.mode === 'tournament' && playerWon && (this.tournamentRound | 0) < 4);
      const nextBtn = $('#btn-result-next');
      nextBtn.classList.toggle('hidden', !showNext);
      nextBtn.textContent = this.mode === 'tournament' ? 'NEXT ROUND ▶' : 'Next stage ▶';
      $('#overlay-result').classList.add('show');
    }, 1500);
  }

  _finish(winnerIdx) {
    if (this.resultShown) return;
    // synthesize finish for disconnect scenarios
    if (this.match && this.match.boards[winnerIdx]) {
      const loser = this.match.boards[1 - winnerIdx];
      if (loser) loser.phase = 'over';
      this.match.finished = true;
      this.match.winner = winnerIdx;
      this._afterFinish();
    }
  }

  /* ================================================================ */
  /* drawing                                                          */

  _rectFor(boardIdx) {
    const mode = this.mode === 'local2p' ? 'local2p'
      : (this.mode === 'versus' || this.mode === 'scenario' || this.mode === 'online') ? 'versus'
      : 'solo';
    const rects = this.renderer.layout(mode);
    // which index is "main" (big) on this peer?
    const mainIdx = this.mode === 'online' ? (this.myIdx ?? 0) : 0;
    if (boardIdx === mainIdx) return rects.main;
    return rects.foe || rects.main;
  }

  _draw() {
    const r = this.renderer;
    r.clear();
    const m = this.match;
    const mode = this.mode === 'local2p' ? 'local2p'
      : (this.mode === 'versus' || this.mode === 'scenario' || this.mode === 'online') ? 'versus'
      : 'solo';
    const rects = r.layout(mode);
    const mainIdx = this.mode === 'online' ? (this.myIdx ?? 0) : 0;
    const foeIdx = 1 - mainIdx;

    // global screen shake (big chains / impacts) applies to the boards
    const shake = r.updateShake();
    const ctx = r.ctx;
    ctx.save();
    ctx.translate(shake.x, shake.y);

    // my board
    const mine = m.boards[mainIdx];
    const myRect = rects.main;
    r.drawBoard(mine, myRect, {
      active: true,
      shake: true,
      danger: mine.heightOf(SPAWN_COL) >= 9,
    });
    r.drawPending(mine, myRect);
    r.drawHud(mine, myRect, mine.name);
    r.drawNext(mine, myRect.x + myRect.w + 10, myRect.y + 6, myRect.cell);

    // foe board
    if (rects.foe && m.boards[foeIdx]) {
      const foe = m.boards[foeIdx];
      r.drawBoard(foe, rects.foe, { shake: true, danger: foe.heightOf(SPAWN_COL) >= 9 });
      r.drawPending(foe, rects.foe);
      r.drawHud(foe, rects.foe, foe.name);
      r.drawNext(foe, rects.foe.x + rects.foe.w + 8, rects.foe.y + 4, rects.foe.cell);
    }

    ctx.restore();

    // screen-space FX: attack flight, particles, floats, confetti, flash
    r.burstPops(mine, myRect);
    if (rects.foe && m.boards[foeIdx]) r.burstPops(m.boards[foeIdx], rects.foe);
    r.drawAttacks();
    r.updateAndDrawFx();

    // opponent portrait reacts to a dangerous stack
    if (this.mode === 'scenario' && !this.resultShown) {
      const foe = m.boards[foeIdx];
      if (foe && !this._portraitTimer) {
        this._setFoeExpr(foe.heightOf(SPAWN_COL) >= 9 ? 'worried' : 'default');
      }
    }

    this._drawChip();
  }

  _drawChip() {
    const ctx = this.renderer.ctx;
    const label = {
      scenario: `STAGE ${this.cfg.stage + 1}/13`,
      versus: 'VS CPU',
      exercise: 'EXERCISE',
      local2p: '1P vs 2P',
      online: `ONLINE · ${Math.round(this.net?.rtt || 0)}ms`,
    }[this.mode] || '';
    if (!label) return;
    ctx.save();
    ctx.font = '700 13px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText(label, this.renderer.w - 10, 8);
    ctx.restore();
  }

  _drawIdle(now) {
    const r = this.renderer;
    r.clear();
    // floating demo beans behind menus
    const ctx = r.ctx;
    for (let i = 0; i < 10; i++) {
      const x = ((i * 173 + now * 0.03 * (1 + (i % 3))) % (r.w + 80)) - 40;
      const y = r.h * (0.15 + ((i * 37) % 70) / 100) + Math.sin(now / 700 + i) * 18;
      r.drawBean(x, y, 34 + (i % 3) * 10, (i % 5) + 1, { t: now / 16, seed: i, noEyes: false });
    }
  }
}
