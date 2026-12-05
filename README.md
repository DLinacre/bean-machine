# 🫘 Bean Machine

An original, fully-owned web game inspired by *Dr. Robotnik's Mean Bean Machine*
(Genesis, 1993 — Compile's Puyo Puyo reskin). Everything here is written from
scratch: original code, original art, original sound. No ROM, no emulator, no
Sega assets — just the *gameplay rules*, faithfully recreated.

## ▶ Play it

**https://bean-machine-eight.vercel.app**

Open that link on desktop or phone — it's an installable PWA (offline shell,
touch controls). Or run it locally:

```bash
npm run serve        # python3 -m http.server 8000
# → http://localhost:8000
```

## The game

Two beans fall as a pair into a 6-wide well. Move, rotate, and slam them down.
Line up **4+ beans of the same colour** and they pop. Beans above fall — if that
clears another colour, you've started a **chain**. Chains and big combos fill
your **nuisance meter**; when it tops up, garbage beans rain on your opponent
(or, in Scenario, on you between stages).

- Top out (column 3 blocked at the ceiling) and you lose the round.
- Garbage is only removed when a clearing group touches it.

## Modes

| Mode | What it is |
|---|---|
| **Scenario** | 13-stage ladder vs AI opponents with escalating difficulty, bean counts, and handicap garbage. Cleared stages unlock the next (saved locally). |
| **Versus CPU** | Single round vs one of five difficulty levels. |
| **Exercise** | Practice: infinite play, no pressure. Pause or quit any time. |
| **Online** | Peer-to-peer over WebRTC. Create a room, share the 5-character code, play in lockstep. |
| **2 Players** | Same device, shared keyboard or split touch zones. |

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move | ← → | drag horizontally |
| Rotate CW / CCW | Z / X (or ↑ / ↓ arrows as alternate) | tap = CW · swipe up = CCW · double-tap = CCW |
| Soft drop | ↓ | hold ▼ button / press and hold down-drag |
| Slam | Space / Enter | swipe down |
| Pause | P | ⏸ button |

(On-screen button row can be enabled in Options.)

## Tech

- **No build step.** Plain ES modules — `index.html` loads `js/*.js` directly.
- `js/engine.js` — deterministic simulation: boards, pairs, collapse, chains,
  scoring (chain-power × colour/group bonus × chain count, nuisance = ceil(score/70)),
  garbage exchange, seeded RNG.
- `js/ai.js` — 4-rot × 6-col search with chain evaluation and difficulty noise.
- `js/render.js` — canvas2D, smooth cartoon beans with eyes and squash-and-stretch.
- `js/net.js` — PeerJS wrapper (room codes) + lockstep protocol in `game.js`:
  inputs are tagged with a generation and applied on both peers at the same
  simulation tick, with an input delay ≥ round-trip latency and a
  tick-announce hold so neither peer runs ahead.
- `js/audio.js` — WebAudio SFX and an original 132 BPM chiptune loop (synthesized).
- `sw.js` / `manifest.webmanifest` — offline PWA shell.

## Tests

```bash
npm install   # once, for jsdom (DOM smoke test only)
npm test      # engine 38 · ai 11 · net 5 · dom 41  = 95 assertions
```

- `tests/engine.test.js` — rules, scoring, garbage, determinism.
- `tests/ai.test.js` — legal moves, chain play, AI-vs-AI termination.
- `tests/net.test.js` — two virtual peers over a latency-simulated wire;
  both must hash identically at every tick (zero, symmetric, asymmetric
  latency, and a 6000-tick match with garbage exchange).
- `tests/dom.test.js` — jsdom smoke test of the full UI flow.

## Credits

Design inspiration: *Puyo Puyo* / *Dr. Robotnik's Mean Bean Machine* (Compile /
Sega, 1993). This project reimplements the *rules* only — all code, art, and
audio here are original.
