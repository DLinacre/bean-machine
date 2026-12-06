**PLAY LATEST DEVELOPMENT BUILD**

[https://bean-machine-git-arena-d33c8b7f-bean-machine-linacres-projects.vercel.app](https://bean-machine-git-arena-d33c8b7f-bean-machine-linacres-projects.vercel.app)

**PRODUCTION VERSION**

[https://bean-machine-eight.vercel.app](https://bean-machine-eight.vercel.app)

**GITHUB SOURCE**

[https://github.com/DLinacre/bean-machine](https://github.com/DLinacre/bean-machine)

**VERCEL DASHBOARD**

[https://vercel.com/linacres-projects/bean-machine](https://vercel.com/linacres-projects/bean-machine)

---

# 🫘 Bean Machine

An original, fully-owned web game inspired by *Dr. Robotnik's Mean Bean Machine*
(Genesis, 1993 — Compile's Puyo Puyo reskin). Everything here is written from
scratch: original code, original art, original sound. No ROM, no emulator, no
Sega assets — just the *gameplay rules*, faithfully recreated.

## ✨ Features

- **Faithful rules** — 6×13 board, connect 4+, chains send garbage (score/70,
  rounded up), refugee beans only clear next to a pop, gravity ramps, classic
  handicap starts. No modern offsetting/margin-time (not in the original).
- **10 distinct modes** with their own rules (below) behind a full
  **Arcade** mode-selection screen that explains each one.
- **13 original robot opponents** with hand-drawn SVG portraits, expressions,
  names, titles — and per-stage CPU *personalities* (careful / aggressive /
  flat-builder / steady) with no hidden advantages: every CPU sees only its
  own board.
- **Online multiplayer** — room codes *and* shareable `?room=` invite links,
  waiting-room status, deterministic lockstep, latency-tolerant input delay,
  and a real **reconnection/resume protocol** (state-hash verified; honest
  outcomes: win on opponent leave, `MATCH VOID` if unrecoverable).
- **Local 2P on one device** — independent boards/scores/attack indicators,
  P1 + P2 keyboard maps, touch zones that follow orientation, simultaneous
  attacks resolved in canonical order on both sides.
- **Progression, no accounts** — per-stage records + cleared badges, per-mode
  bests, personal stats (games, wins, time, biggest chain, attacks), 10
  achievements with toasts, and **unlockable original UI themes** as visual
  rewards. All in `localStorage`.
- **Full sound & animation** — every move/rotate/drop/land, small + large
  clears, every chain stage, attack launch/impact (incl. big red), win/lose,
  menu cues; escalating combo feedback; volume sliders + sound test; audio
  recovers after tab suspension.
- **PWA** — installable, service-worker cached, **single-player works
  offline**; online play clearly reports that it needs a connection.
- **Accessibility & reliability** — reduced-motion support, focus indicators,
  keyboard access, safe-area insets, on-screen button press *and* release,
  global error reporting, no broken nav.

## 🎮 Modes

| Mode | Rules |
| --- | --- |
| **Scenario** | 13 story battles vs unique robots; win to unlock the next; per-stage records. |
| **Versus CPU** | One duel vs 5 difficulty levels (harder rivals start with garbage). |
| **Online** | Room code or invite link vs a friend. Needs internet. |
| **1P vs 2P** | Same device, split controls, simultaneous attacks. |
| **Exercise** | Relaxed solo practice — no opponent, no pressure. |
| **Endless Survival** | Gravity ramps forever; chase score until you top out. |
| **Time Attack** | 120s clock; biggest score before zero (top-out still loses). |
| **Chain Challenge** | Reach a 5-chain to win; top out first and it's over. |
| **Garbage Dig** (puzzle) | 6 grey rows buried in; clear every one via adjacent pops. |
| **CPU Tournament** | 5 rounds, CPU difficulty climbs each round; win them all → champion. |

## 🕹 Controls

**Touch** — drag to steer · tap to rotate ↻ · double-tap ↺ · swipe ↓ slam ·
swipe ↑ rotate ↺ · hold ↓ soft drop. On-screen buttons (◀ ▼ ▶ ↺ ↻ SLAM)
with proper press/release.

**Keyboard (P1)** — ←/→ move · Z or ↑ CCW · X/Space CW · Shift slam ·
↓ soft · P or Esc pause.

**Keyboard (P2, 1P vs 2P)** — A/D move · S soft · W or Q CCW · E CW · F slam.

**1P vs 2P touch zones** — landscape: left half = P1, right half = P2.
portrait: top board = P2, bottom board = P1 (split sits below the foe board).

## 🌐 Multiplayer

- **Online** — one player creates a room (5-character code), the other enters
  the code *or* opens the shareable invite link (`?room=CODE`). Both run the
  identical deterministic simulation; inputs are tagged with their generation
  tick and applied on both sides at `tick + inputDelay` (sized from measured
  RTT). Heartbeats hold the sims within a bounded window.
- **Connection loss** — detection via heartbeats/channel events → sim freezes →
  automatic re-dial/re-bind → full input-log + state-hash exchange →
  deterministic fast-forward → verified resume. If the opponent *quits*, the
  remaining player wins honestly; if recovery is impossible the match ends
  **MATCH VOID** (no winner is invented).
- **Testing honesty** — `tests/e2e/multiplayer.spec.js` runs **two separate
  browser contexts** (separate sessions): create → link join → both sims
  advance → every common sampled tick must produce an *identical* state hash →
  leave → opponent sees `YOU WIN!`. Unit lockstep coverage (`tests/net.test.js`)
  simulates latency on a virtual wire. Nothing here fakes networking.
- **Local 2P** — same device, no network needed.

## 📴 Offline / PWA

- The service worker caches the full app shell **network-first**: a new
  deploy is picked up on the next load (no stale-cache lock-in), with an
  explicit **Update** toast when a new version is waiting.
- **Single-player (Scenario, Versus, Exercise, all Arcade modes, local 2P)
  works fully offline** once the app has loaded once.
- **Online multiplayer requires an internet connection** — the game says so
  plainly and blocks room creation with a clear message when offline.
  Online play is *never* claimed to work offline.
- **Installing** — Android/Chrome shows the in-app *⬇ Install app* button
  (native prompt). iOS Safari has no install prompt API, so the same button
  appears with the manual steps: *Share → Add to Home Screen*.

## 📱 Mobile / tablet / desktop

- Phone portrait & landscape, tablet, and desktop layouts; board proportions
  adapt; safe-area insets respected; no accidental page scroll/zoom during play.
- Touch, keyboard, and on-screen controls; audio unlocks on first gesture;
  fullscreen where the browser supports it (desktop/Android; iOS Safari has no
  fullscreen API). Works in current Chromium, Firefox, and WebKit browsers
  with ES-module support.

## 🖼 Screenshots

Every CI run of this repo produces Playwright screenshots (title, menus,
scenario intro, matches, pause, results, versus, exercise, plus the
multiplayer and offline flows) and uploads them as a **`screenshots` artifact**
on the run's summary page: [Actions](https://github.com/DLinacre/bean-machine/actions).
The live game is the best screenshot — use the production link at the top.

## 🧪 Tests

Run everything with:

```bash
npm ci
npm test          # static integrity + all unit suites
npx playwright test   # browser e2e (needs: npx playwright install --with-deps chromium)
```

- `tools/check-static.js` — every referenced file exists; SW precache and
  manifest icons resolve (59 references).
- `tests/engine.test.js` — rules, scoring, garbage, chains, determinism.
- `tests/ai.test.js` — legal moves, chain play, AI-vs-AI termination,
  personality style reweighting (no cheating — same heuristics, different
  priorities).
- `tests/net.test.js` — two virtual peers over a latency-simulated wire;
  identical hashes at every tick (zero/symmetric/asymmetric latency + a
  6000-tick garbage match).
- `tests/portraits.test.js` — 13 portraits: structure, expressions,
  originality, offline safety.
- `tests/dom.test.js` — jsdom smoke of the entire UI: navigation, all 10
  modes, input reliability (soft-drop release, pause release, zone routing),
  net-message validation, resume/leave/void outcomes, progression, stats.
- `tests/e2e/visual.spec.js` — three-viewport walkthrough + console/resource
  health (fails on any page error, console error, or failed local resource).
- `tests/e2e/multiplayer.spec.js` — genuine two-session WebRTC match with
  per-tick hash verification, offline single-player, PWA manifest checks.

CI (GitHub Actions) runs static checks, all unit suites, and the full browser
e2e on every push and PR; screenshots are uploaded as artifacts.

## ⚠ Known limitations

- **Online multiplayer needs the internet** (WebRTC + PeerJS's free public
  broker). It does not work offline, and restrictive NATs can still fail to
  connect — the UI reports this honestly rather than pretending.
- iOS Safari has no Fullscreen API (everything else works).
- Screenshots are produced by CI rather than committed (no local browser in
  the release environment) — see Actions artifacts.
- Progress lives in `localStorage` per browser/device (by design: no
  accounts); clearing site data clears records.

## 🛠 Local run

Plain static site — no build step:

```bash
npm ci                # dev dependencies (tests only)
npm start             # serves on http://localhost:8000 (or any static server)
# e.g. python3 -m http.server 8000
```

Open `http://localhost:8000`. Service worker and clipboard APIs work on
`localhost`; use a tunnel/HTTPS host to try online play between devices.

## 🚀 Release workflow

1. Develop on a branch → `npm test` green → push.
2. GitHub Actions: static checks + unit suites + Playwright e2e (artifacts).
3. Vercel deploys every push as a **preview**; production only after merge.
4. PR → review diff → merge to `main` → Vercel **production** deploy →
   verify the live site serves the merged commit.

Current production: [bean-machine-eight.vercel.app](https://bean-machine-eight.vercel.app).

## Credits

Design inspiration: *Puyo Puyo* / *Dr. Robotnik's Mean Bean Machine*
(Compile / Sega, 1993). This project reimplements the *rules* only — all
code, art, and audio here are original. Networking uses
[PeerJS](https://peerjs.com/) (MIT, vendored locally).
