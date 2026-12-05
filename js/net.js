/* =========================================================================
 * Bean Machine — networking
 * PeerJS (WebRTC) room-code multiplayer with tick lockstep:
 *   • both peers run the identical deterministic Match
 *   • inputs are tagged with the tick they were generated on and applied
 *     on BOTH sides at tick + INPUT_DELAY (uniform ~100ms input latency)
 *   • a peer holds its simulation when it would run ahead of the other
 *     peer's announced generation tick (never desyncs, brief freezes only)
 *   • periodic heartbeats carry generation ticks; ping is measured during
 *     the handshake to size the input delay
 * ========================================================================= */

const ROOM_PREFIX = 'beanmachine-';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no confusable chars

export class NetSession {
  /**
   * @param {object} handlers
   * @param {(msg:any)=>void} handlers.onMessage  raw protocol message from peer
   * @param {(state:string, info?:any)=>void} handlers.onState
   *   states: 'connecting' | 'waiting' | 'connected' | 'disconnected' | 'error'
   */
  constructor(handlers) {
    this.h = handlers;
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' | 'guest'
    this.code = null;
    this.rtt = 120;   // ms, measured
    this._pingTimer = null;
    this._lastPong = 0;
  }

  /** Host: create a room, wait for a guest. Returns the room code. */
  createRoom() {
    this.role = 'host';
    this.h.onState('connecting');
    return new Promise((resolve, reject) => {
      const tryCreate = (attempt) => {
        const code = randomCode();
        const id = ROOM_PREFIX + code;
        const peer = new Peer(id, { debug: 0 });
        peer.on('open', (myId) => {
          this.peer = peer;
          this.code = code;
          this._listen();
          this.h.onState('waiting', code);
          resolve(code);
        });
        peer.on('error', (err) => {
          if (err.type === 'unavailable-id' && attempt < 4) {
            peer.destroy();
            tryCreate(attempt + 1);
          } else {
            this.h.onState('error', String(err.type || err.message || err));
            reject(err);
          }
        });
      };
      tryCreate(0);
    });
  }

  /** Guest: join a room by code. */
  joinRoom(code) {
    this.role = 'guest';
    this.code = code.toUpperCase().trim();
    this.h.onState('connecting');
    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      peer.on('open', () => {
        this.peer = peer;
        this._listen();
        const conn = peer.connect(ROOM_PREFIX + this.code, {
          reliable: true,
          serialization: 'json',
        });
        this._attach(conn);
        const to = setTimeout(() => {
          if (!this.conn || !this.conn.open) {
            this.h.onState('error', 'timeout');
            reject(new Error('join timeout'));
          }
        }, 10000);
        conn.on('open', () => { clearTimeout(to); resolve(); });
      });
      peer.on('error', (err) => {
        this.h.onState('error', String(err.type || err.message || err));
        reject(err);
      });
    });
  }

  _listen() {
    this.peer.on('connection', (conn) => {
      this._attach(conn);
    });
    this.peer.on('disconnected', () => {
      // cloud broker dropped — not fatal while a datachannel is open
    });
    this.peer.on('close', () => {
      this.h.onState('disconnected');
    });
    this.peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        this.h.onState('error', 'not-found');
      } else {
        this.h.onState('error', String(err.type || err.message || err));
      }
    });
  }

  _attach(conn) {
    if (this.conn) { try { conn.close(); } catch { /* ignore */ } return; }
    this.conn = conn;
    conn.on('open', () => {
      this.h.onState('connected');
      this._startPing();
      // host initiates the handshake
      if (this.role === 'host') {
        this.send({ t: 'hello', v: 1, rtt: 0 });
      }
    });
    conn.on('data', (msg) => this._onData(msg));
    conn.on('close', () => this._bye());
    conn.on('error', () => this._bye());
  }

  _onData(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'hello':
        // guest replying with measured rtt estimate; host answers with 'go'
        this.send({ t: 'welcome', v: 1 });
        break;
      case 'welcome':
        this.h.onState('connected');
        break;
      case 'ping':
        this.send({ t: 'pong', n: msg.n });
        break;
      case 'pong': {
        const now = performance.now();
        if (msg.n && this._pingSent) {
          const rtt = now - this._pingSent.get(msg.n);
          if (rtt > 0) this.rtt = this.rtt * 0.7 + rtt * 0.3;
        }
        break;
      }
      default:
        this.h.onMessage(msg);
    }
  }

  _startPing() {
    let n = 0;
    this._pingSent = new Map();
    this._pingTimer = setInterval(() => {
      if (!this.isOpen()) return;
      n++;
      this._pingSent.set(n, performance.now());
      if (this._pingSent.size > 8) {
        const oldest = this._pingSent.keys().next().value;
        this._pingSent.delete(oldest);
      }
      this.send({ t: 'ping', n });
    }, 2000);
  }

  _bye() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    this._pingTimer = null;
    const had = this.conn;
    this.conn = null; // allows a fresh dial/attach after the channel dies
    if (had) this.h.onState('disconnected');
  }

  /* ---------------- reconnection (resume after a dropped channel) ---------- */

  /**
   * Guest: re-dial the host's room id on a live (or fresh) peer.
   * Safe to call repeatedly while resuming — no-ops if a channel is open.
   */
  redial() {
    if (!this.code || this.isOpen()) return;
    const hostId = ROOM_PREFIX + this.code;
    const dial = (peer) => {
      try {
        const conn = peer.connect(hostId, { reliable: true, serialization: 'json' });
        this._attach(conn);
      } catch { /* next attempt */ }
    };
    if (this.peer && !this.peer.destroyed && !this.peer.disconnected) {
      dial(this.peer);
      return;
    }
    // peer object dead or broker-dropped: start clean (our id needn't be stable)
    try { this.peer && this.peer.destroy(); } catch { /* ignore */ }
    const peer = new Peer({ debug: 0 });
    peer.on('open', () => {
      this.peer = peer;
      this._listen();
      dial(peer);
    });
    peer.on('error', (err) => {
      this.h.onState('error', String(err.type || err.message || err));
    });
  }

  /**
   * Host: make sure our room id is registered again so the guest can find
   * us — reconnect to the broker if merely dropped, re-bind the same id if
   * the peer object is gone entirely.
   */
  rebind() {
    if (this.role !== 'host' || !this.code) return;
    if (this.peer && !this.peer.destroyed) {
      if (this.peer.disconnected) {
        try { this.peer.reconnect(); } catch { /* recreate below next tick */ }
      }
      return; // alive: wait for the guest's redial
    }
    const id = ROOM_PREFIX + this.code;
    try { this.peer && this.peer.destroy(); } catch { /* ignore */ }
    const peer = new Peer(id, { debug: 0 });
    peer.on('open', () => {
      this.peer = peer;
      this._listen();
    });
    peer.on('error', (err) => {
      this.h.onState('error', String(err.type || err.message || err));
    });
  }

  /** Drop only the data channel (peer stays) — used to break a half-open stall. */
  dropConn() {
    try { this.conn && this.conn.close(); } catch { /* ignore */ }
    this._bye();
  }

  isOpen() {
    return !!(this.conn && this.conn.open);
  }

  send(msg) {
    if (this.isOpen()) {
      try { this.conn.send(msg); } catch { /* channel just died */ }
    }
  }

  close() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    try { this.conn && this.conn.close(); } catch { /* ignore */ }
    try { this.peer && this.peer.destroy(); } catch { /* ignore */ }
    this.conn = null;
    this.peer = null;
  }
}

function randomCode() {
  let s = '';
  const buf = new Uint32Array(6);
  (crypto.getRandomValues || (() => buf.fill(Date.now()))).call(crypto, buf);
  for (let i = 0; i < 5; i++) s += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
  return s;
}
