/* =========================================================================
 * Bean Machine — audio
 * All sounds are synthesized live with WebAudio (original chiptune loop +
 * retro SFX). No sampled/copyrighted audio anywhere.
 * ========================================================================= */

export class Audio {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.masterSfx = null;
    this.masterMusic = null;
    this.sfxVol = 0.5;
    this.musicVol = 0.32;
    this.musicTimer = null;
    this.step = 0;
    this.nextNoteTime = 0;
    this.started = false;
  }

  /** Must be called from a user gesture. */
  unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.masterSfx = this.ctx.createGain();
    this.masterSfx.connect(this.ctx.destination);
    this.masterMusic = this.ctx.createGain();
    this.masterMusic.connect(this.ctx.destination);
    this._applyVolumes();
    this.started = true;
    if (this.musicOn) this.startMusic();
  }

  setSfx(v) { this.sfxOn = v; }
  setMusic(v) {
    this.musicOn = v;
    if (!this.started) return;
    if (v) this.startMusic();
    else this.stopMusic();
  }

  /* ---------------- SFX ---------------- */

  _blip(freq, dur = 0.08, type = 'square', vol = 0.5, slideTo = null) {
    if (!this.started || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.masterSfx);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur = 0.15, vol = 0.3, lp = 1200) {
    if (!this.started || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = lp;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(filt).connect(g).connect(this.masterSfx);
    src.start(t);
  }

  move() { this._blip(220, 0.04, 'square', 0.25); }
  rotate() { this._blip(440, 0.06, 'square', 0.35, 660); }
  land() { this._blip(140, 0.09, 'triangle', 0.5, 90); this._noise(0.06, 0.18, 700); }
  slam() { this._blip(300, 0.1, 'sawtooth', 0.3, 60); this._noise(0.1, 0.3, 900); }

  pop(chain = 1) {
    // rising pitch with chain length
    const base = 330 * Math.pow(1.18, Math.min(chain - 1, 12));
    this._blip(base, 0.1, 'square', 0.5, base * 1.5);
    if (chain >= 2) this._blip(base * 1.5, 0.12, 'triangle', 0.4, base * 2);
  }

  chainUp(chain) {
    const notes = [523, 587, 659, 784, 880, 1047, 1175, 1319];
    const n = notes[Math.min(chain - 2, notes.length - 1)] || 880;
    this._blip(n, 0.14, 'square', 0.45);
  }

  garbageWarn() { this._blip(180, 0.18, 'sawtooth', 0.4, 120); }
  garbageLand() { this._noise(0.25, 0.45, 500); this._blip(70, 0.2, 'triangle', 0.5, 45); }

  /* ---------------- volumes (0..1) ---------------- */
  setSfxVolume(v) {
    this.sfxVol = Math.max(0, Math.min(1, v));
    if (this.masterSfx) this.masterSfx.gain.value = this.sfxVol;
  }
  setMusicVolume(v) {
    this.musicVol = Math.max(0, Math.min(1, v));
    if (this.masterMusic) this.masterMusic.gain.value = this.musicVol;
  }
  /** Apply stored volumes to freshly created gain nodes (called from unlock). */
  _applyVolumes() {
    if (this.masterSfx) this.masterSfx.gain.value = this.sfxVol;
    if (this.masterMusic) this.masterMusic.gain.value = this.musicVol;
  }
  /** Recover from browser autoplay suspension: resume ctx, restart music. */
  recover() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (this.started && this.musicOn && !this.musicTimer) {
      try { this.startMusic(); } catch { /* next gesture */ }
    }
  }
  /* attack animation cues (synced to the big red bean / grey volley) */
  attackLaunch(big = false) {
    if (big) { this._blip(150, 0.4, 'sawtooth', 0.38, 760); this._noise(0.35, 0.16, 1400); }
    else this._blip(320, 0.14, 'square', 0.28, 540);
  }
  attackImpact(big = false) {
    if (big) { this._noise(0.45, 0.5, 380); this._blip(58, 0.32, 'triangle', 0.6, 38); }
    else { this._noise(0.16, 0.3, 640); this._blip(95, 0.12, 'triangle', 0.4, 60); }
  }
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._blip(f, 0.18, 'square', 0.5), i * 110)); }
  lose() { [440, 370, 294, 220].forEach((f, i) => setTimeout(() => this._blip(f, 0.22, 'sawtooth', 0.4), i * 140)); }
  select() { this._blip(660, 0.07, 'square', 0.4, 880); }
  back() { this._blip(440, 0.08, 'square', 0.35, 300); }
  countBeep(high = false) { this._blip(high ? 880 : 440, 0.12, 'square', 0.5); }

  /* ---------------- music (original loop) ---------------- */

  startMusic() {
    if (!this.started || !this.musicOn || this.musicTimer) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.step = 0;
    const BPM = 132;
    const stepDur = 60 / BPM / 4; // 16th notes
    const lookahead = () => {
      while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
        this._playStep(this.step, this.nextNoteTime);
        this.step = (this.step + 1) % 32;
        this.nextNoteTime += stepDur;
      }
    };
    this.musicTimer = setInterval(lookahead, 40);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }

  _note(freq, time, dur, type, vol, dest) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(g).connect(dest || this.masterMusic);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  _playStep(step, time) {
    if (!this.musicOn || !this.started) return;
    // ---- original composition: bouncy minor-key chiptune groove ----
    // bass line (root notes, 8ths)
    const bass = [110, 110, 146.8, 110, 130.8, 130.8, 98, 98,
                  110, 110, 146.8, 110, 164.8, 164.8, 146.8, 130.8];
    if (step % 2 === 0) {
      const b = bass[(step / 2) % bass.length];
      this._note(b, time, 0.16, 'square', 0.5);
    }
    // lead: sparse arpeggio motif
    const lead = [
      440, 0, 523, 0, 659, 0, 523, 0,
      440, 0, 587, 0, 698, 0, 587, 0,
      659, 0, 784, 0, 880, 0, 784, 0,
      698, 659, 587, 0, 523, 0, 440, 0,
    ];
    const n = lead[step];
    if (n) this._note(n, time, 0.12, 'triangle', 0.34);
    // hats (short noise ticks on offbeats)
    if (step % 4 === 2) this._hat(time, 0.05);
    // kick-ish thump every 8 steps
    if (step % 8 === 0) this._thump(time);
  }

  _hat(time, vol) {
    const len = Math.floor(this.ctx.sampleRate * 0.04);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6000;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(hp).connect(g).connect(this.masterMusic);
    src.start(time);
  }

  _thump(time) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.1);
    g.gain.setValueAtTime(0.55, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc.connect(g).connect(this.masterMusic);
    osc.start(time);
    osc.stop(time + 0.16);
  }
}
