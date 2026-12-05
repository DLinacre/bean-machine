/* Lockstep protocol simulation — run with: node tests/net.test.js
 * Simulates two peers exchanging tagged inputs the way game.js does and
 * verifies both deterministic simulations end in identical states. */
import { Match, mulberry32 } from '../js/engine.js';

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.error(`  ✗ FAIL: ${msg}`); }
}
function section(name) { console.log(`\n${name}`); }

/**
 * Two virtual peers. Each runs its own Match (same seed). Inputs are
 * generated on a "generation tick", delivered after `netLatency` ticks of
 * delay, and applied at gen + inputDelay on BOTH sides.
 */
function simulateNet({ latencyAtoB, latencyBtoA, inputDelay, seed, ticks, scriptA, scriptB }) {
  const mk = () => new Match({
    seed,
    boardOpts: [
      { colors: 4, gravity: 25, gravityMin: 25, gravityRamp: 10 ** 9, name: 'A' },
      { colors: 4, gravity: 25, gravityMin: 25, gravityRamp: 10 ** 9, name: 'B' },
    ],
  });
  const peerA = { match: mk(), inbox: [], gen: 0 };
  const peerB = { match: mk(), inbox: [], gen: 0 };

  const wire = []; // {deliverAt, to:'A'|'B', side, gen, action}
  let simTick = 0;

  // boards are [A, B] on BOTH peers: A's inputs apply to side 0 everywhere,
  // B's inputs apply to side 1 everywhere. The wire only routes delivery.
  const send = (from, gen, action, latency) => {
    const side = from === 'A' ? 0 : 1;
    const to = from === 'A' ? 'B' : 'A';
    wire.push({ deliverAt: simTick + latency, to, side, gen, action });
  };

  for (simTick = 0; simTick < ticks; simTick++) {
    // generate inputs (as if from players/AI), tagged with current gen tick
    const aAction = scriptA(simTick, peerA.match);
    if (aAction) { send('A', peerA.gen + 1, aAction, latencyAtoB); peerA.inbox.push({ app: peerA.gen + 1 + inputDelay, a: aAction, side: 0 }); }
    const bAction = scriptB(simTick, peerB.match);
    if (bAction) { send('B', peerB.gen + 1, bAction, latencyBtoA); peerB.inbox.push({ app: peerB.gen + 1 + inputDelay, a: bAction, side: 1 }); }

    // deliver in-flight messages
    for (let i = wire.length - 1; i >= 0; i--) {
      if (wire[i].deliverAt <= simTick) {
        const w = wire[i];
        const dest = w.to === 'A' ? peerA : peerB;
        dest.inbox.push({ app: w.gen + inputDelay, a: w.action, side: w.side });
        wire.splice(i, 1);
      }
    }

    // apply due inputs (canonical order: side 0 first, stable within side —
    // mirrors game.js so shared-RNG draws interleave identically), then step
    for (const p of [peerA, peerB]) {
      const due = p.inbox.filter((i) => !i.done && i.app <= simTick);
      due.sort((a, b) => a.side - b.side);
      for (const item of due) {
        p.match.input(item.side, item.a);
        item.done = true;
      }
      p.inbox = p.inbox.filter((i) => !i.done);
      p.gen = simTick;
      p.match.step();
    }
  }
  return { hashA: peerA.match.hash(), hashB: peerB.match.hash(), tickA: peerA.match.tick, tickB: peerB.match.tick };
}

section('Zero latency, zero extra delay → identical states');
{
  const script = (t, m) => {
    if (!m.boards[0].pair) return null;
    const seq = ['L', 'L', 'CW', 'R', 'R', 'SLAM'];
    return t % 7 === 0 ? seq[(t / 7 | 0) % seq.length] : null;
  };
  const scriptB = (t, m) => {
    if (!m.boards[1].pair) return null;
    const seq = ['R', 'CW', 'L', 'CCW', 'SLAM'];
    return t % 9 === 0 ? seq[(t / 9 | 0) % seq.length] : null;
  };
  const r = simulateNet({
    latencyAtoB: 0, latencyBtoA: 0, inputDelay: 0,
    seed: 42, ticks: 2000, scriptA: script, scriptB: scriptB,
  });
  ok(r.hashA === r.hashB, `hashes match (A=${r.hashA}, B=${r.hashB})`);
  ok(r.tickA === 2000 && r.tickB === 2000, 'both advanced to tick 2000');
}

section('100ms latency + 100ms input delay → identical states');
{
  const script = (t, m) => {
    if (!m.boards[0].pair) return null;
    const seq = ['R', 'CW', 'L', 'SLAM', 'CCW'];
    return t % 6 === 0 ? seq[(t / 6 | 0) % seq.length] : null;
  };
  const scriptB = (t, m) => {
    if (!m.boards[1].pair) return null;
    const seq = ['L', 'CCW', 'R', 'SLAM'];
    return t % 11 === 0 ? seq[(t / 11 | 0) % seq.length] : null;
  };
  const r = simulateNet({
    latencyAtoB: 6, latencyBtoA: 6, inputDelay: 6,
    seed: 777, ticks: 3000, scriptA: script, scriptB: scriptB,
  });
  ok(r.hashA === r.hashB, `hashes match under latency (A=${r.hashA}, B=${r.hashB})`);
}

section('Asymmetric latency → identical states');
{
  const script = (t, m) => (m.boards[0].pair && t % 5 === 0 ? ['L', 'CW', 'SLAM'][(t / 5 | 0) % 3] : null);
  const scriptB = (t, m) => (m.boards[1].pair && t % 8 === 0 ? ['R', 'CCW', 'SLAM'][(t / 8 | 0) % 3] : null);
  const r = simulateNet({
    latencyAtoB: 2, latencyBtoA: 11, inputDelay: 13, // ≥ worst one-way + margin
    seed: 31337, ticks: 2500, scriptA: script, scriptB: scriptB,
  });
  ok(r.hashA === r.hashB, `hashes match with asymmetric latency (A=${r.hashA}, B=${r.hashB})`);
}

section('Long match with garbage exchange stays in sync');
{
  const rndA = mulberry32(9), rndB = mulberry32(10);
  const script = (t, m) => {
    if (!m.boards[0].pair) return null;
    const r = rndA();
    if (r < 0.2) return 'L';
    if (r < 0.4) return 'R';
    if (r < 0.55) return 'CW';
    if (r < 0.7) return 'CCW';
    if (r < 0.95) return 'SLAM';
    return null;
  };
  const scriptB = (t, m) => {
    if (!m.boards[1].pair) return null;
    const r = rndB();
    if (r < 0.2) return 'R';
    if (r < 0.4) return 'L';
    if (r < 0.55) return 'CCW';
    if (r < 0.7) return 'CW';
    if (r < 0.95) return 'SLAM';
    return null;
  };
  const r = simulateNet({
    latencyAtoB: 5, latencyBtoA: 9, inputDelay: 11, // ≥ worst one-way + margin
    seed: 24601, ticks: 6000, scriptA: script, scriptB: scriptB,
  });
  ok(r.hashA === r.hashB, `6000-tick match stays locked (A=${r.hashA}, B=${r.hashB})`);
}

console.log(`\n${'='.repeat(40)}\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
