// Sound effects are synthesized with WebAudio. The one real audio asset is
// the background music track (audio/dark-fantasy-theme.wav), which plays
// only occasionally — see musicTick().
// Everything is guarded so the game (and the headless renderer) run fine
// without an AudioContext.

const MUSIC_URL = 'audio/dark-fantasy-theme.wav';
const MUSIC_GAIN = 0.5;
const MUSIC_FIRST_DELAY = [10000, 25000];    // first play 10–25s after load
const MUSIC_GAP_PLAYING = [45000, 120000];   // 45–120s of silence between plays
const MUSIC_GAP_IDLE = [20000, 60000];       // when gameplay isn't running
const randGap = ([a, b]) => a + Math.random() * (b - a);

export class AudioBus {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this._noise = null;
    this._stepFlip = false;
    // Occasional background music (loaded lazily, played sparingly).
    this._musicBuf = null;
    this._musicLoading = false;
    this._musicSrc = null;
    this._musicGain = null;
    this._musicNextAt = 0;     // performance.now() ms when the next play is due
    this._musicWanted = false; // mirrors "gameplay is running"
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);
      this.startAmbience();
    } catch (e) {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.45;
    return this.muted;
  }

  get ok() { return !!this.ctx && !this.muted; }

  noiseBuf() {
    if (this._noise) return this._noise;
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noise = buf;
    return buf;
  }

  // Generic filtered noise hit.
  noise(o) {
    if (!this.ok) return;
    try {
      const t = this.ctx.currentTime + (o.delay || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf();
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = o.type || 'bandpass';
      f.frequency.setValueAtTime(o.f0 || 800, t);
      if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + (o.dur || 0.2));
      f.Q.value = o.q || 1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(o.gain || 0.2, t + (o.attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (o.dur || 0.2));
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t);
      src.stop(t + (o.dur || 0.2) + 0.05);
    } catch (e) { /* ignore */ }
  }

  // Generic tone.
  tone(o) {
    if (!this.ok) return;
    try {
      const t = this.ctx.currentTime + (o.delay || 0);
      const osc = this.ctx.createOscillator();
      osc.type = o.wave || 'sine';
      osc.frequency.setValueAtTime(o.f0 || 220, t);
      if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + (o.dur || 0.2));
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(o.gain || 0.2, t + (o.attack || 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (o.dur || 0.2));
      osc.connect(g); g.connect(this.master);
      osc.start(t);
      osc.stop(t + (o.dur || 0.2) + 0.05);
    } catch (e) { /* ignore */ }
  }

  drawSword() {
    // steel sliding out of the scabbard: bright metallic scrape
    this.noise({ type: 'bandpass', f0: 1800, f1: 4300, dur: 0.18, gain: 0.13, q: 7 });
    this.tone({ wave: 'triangle', f0: 720, f1: 1250, dur: 0.12, gain: 0.05 });
  }
  chargeFull() {
    this.tone({ wave: 'square', f0: 880, f1: 1320, dur: 0.09, gain: 0.07 });
    this.noise({ type: 'highpass', f0: 3200, dur: 0.06, gain: 0.05 });
  }
  swing(i) {
    this.noise({ f0: 1400 + i * 250, f1: 300, dur: 0.16, gain: 0.22, q: 1.4 });
  }
  roll() {
    this.noise({ type: 'lowpass', f0: 420, dur: 0.22, gain: 0.14 });
    this.tone({ wave: 'sine', f0: 110, f1: 55, dur: 0.16, gain: 0.16 });
  }
  jump() {
    this.noise({ type: 'highpass', f0: 900, dur: 0.09, gain: 0.06 });
  }
  land() {
    this.noise({ type: 'lowpass', f0: 300, dur: 0.13, gain: 0.2 });
    this.tone({ wave: 'sine', f0: 75, f1: 40, dur: 0.14, gain: 0.18 });
  }
  step() {
    this._stepFlip = !this._stepFlip;
    this.noise({ type: 'lowpass', f0: this._stepFlip ? 620 : 480, dur: 0.045, gain: 0.045 });
  }
  bow(charge = 1) {
    // string thump + arrow whoosh; harder draw = sharper snap
    this.tone({ wave: 'triangle', f0: 150 + charge * 60, f1: 65, dur: 0.12, gain: 0.16 + charge * 0.14 });
    this.noise({ f0: 2200 + charge * 800, f1: 800, dur: 0.16, gain: 0.07 + charge * 0.08, delay: 0.015 });
  }
  draw() {
    // creaking limb as the bow comes to full draw
    this.noise({ type: 'bandpass', f0: 700, f1: 1100, dur: 0.22, gain: 0.05, q: 6 });
  }
  denied() {
    this.tone({ wave: 'square', f0: 140, f1: 110, dur: 0.07, gain: 0.10 });
  }
  breakProp() {
    // wax snap + wooden clatter
    this.noise({ type: 'highpass', f0: 1800, dur: 0.09, gain: 0.20 });
    this.tone({ wave: 'square', f0: 320, f1: 140, dur: 0.08, gain: 0.10 });
    this.noise({ f0: 900, dur: 0.07, gain: 0.12, delay: 0.03 });
  }
  knock() {
    this.tone({ wave: 'square', f0: 190, f1: 120, dur: 0.06, gain: 0.16 });
    this.noise({ f0: 900, dur: 0.05, gain: 0.14 });
  }
  hurt() {
    this.tone({ wave: 'sawtooth', f0: 220, f1: 70, dur: 0.28, gain: 0.22 });
  }
  rest() {
    this.tone({ wave: 'sine', f0: 523, dur: 1.4, gain: 0.16, attack: 0.02 });
    this.tone({ wave: 'sine', f0: 784, dur: 1.6, gain: 0.10, delay: 0.06, attack: 0.02 });
    this.tone({ wave: 'sine', f0: 1046, dur: 1.2, gain: 0.05, delay: 0.12 });
  }
  door() {
    this.tone({ wave: 'sine', f0: 55, f1: 38, dur: 0.7, gain: 0.22 });
    this.noise({ type: 'lowpass', f0: 180, dur: 0.6, gain: 0.12 });
  }
  ui() {
    this.tone({ wave: 'square', f0: 660, f1: 520, dur: 0.05, gain: 0.06 });
  }

  // Called every frame by the game loop. The music track is NOT looped:
  // it plays once in a while — a first play shortly after load, then long
  // random silences (45–120s) between plays — and only while gameplay runs.
  // Routed through the master gain, so mute / Sound setting silence it too.
  musicTick(inPlay) {
    if (!this.ctx) return; // headless, or before the first user gesture
    this._musicWanted = !!inPlay;
    if (!inPlay) {
      if (this._musicSrc) this._stopMusic();
      return;
    }
    if (!this._musicBuf) { this._loadMusic(); return; }
    if (this._musicSrc) return;
    if (performance.now() >= this._musicNextAt) this._playMusic();
  }

  _loadMusic() {
    if (this._musicLoading || this._musicBuf || !this.ctx) return;
    if (typeof fetch !== 'function') return;
    this._musicLoading = true;
    fetch(MUSIC_URL)
      .then(r => { if (!r.ok) throw new Error('music http ' + r.status); return r.arrayBuffer(); })
      .then(ab => {
        this.ctx.decodeAudioData(ab,
          (buf) => {
            this._musicBuf = buf;
            this._musicLoading = false;
            this._musicNextAt = performance.now() + randGap(MUSIC_FIRST_DELAY);
          },
          () => { this._musicLoading = false; });
      })
      .catch(() => { this._musicLoading = false; });
  }

  _playMusic() {
    if (!this.ctx || !this._musicBuf || this._musicSrc) return;
    if (this.muted) { // don't burn an occasional play while muted
      this._musicNextAt = performance.now() + randGap(MUSIC_GAP_PLAYING);
      return;
    }
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this._musicBuf;
      const g = this.ctx.createGain();
      const t0 = this.ctx.currentTime;
      const dur = this._musicBuf.duration;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(MUSIC_GAIN, t0 + 1.2); // gentle fade-in
      if (dur > 4) { // gentle fade-out at the tail (scheduled, no timers)
        g.gain.setValueAtTime(MUSIC_GAIN, t0 + dur - 2);
        g.gain.linearRampToValueAtTime(0, t0 + dur);
      }
      src.connect(g); g.connect(this.master);
      src.onended = () => {
        if (this._musicSrc !== src) return;
        this._musicSrc = null; this._musicGain = null;
        const gap = this._musicWanted ? randGap(MUSIC_GAP_PLAYING) : randGap(MUSIC_GAP_IDLE);
        this._musicNextAt = performance.now() + gap;
      };
      this._musicSrc = src; this._musicGain = g;
      src.start();
    } catch (e) { this._musicSrc = null; }
  }

  _stopMusic() {
    const src = this._musicSrc, g = this._musicGain;
    if (!src) return;
    try {
      const t = this.ctx.currentTime;
      if (g) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + 0.3);
      }
      src.stop(t + 0.35); // onended schedules the next occasional play
    } catch (e) { try { src.stop(); } catch (_) { /* ignore */ } }
  }

  startAmbience() {
    if (!this.ctx) return;
    try {
      // wind
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf();
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 220;
      const g = this.ctx.createGain();
      g.gain.value = 0.035;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoG = this.ctx.createGain();
      lfoG.gain.value = 0.02;
      lfo.connect(lfoG); lfoG.connect(g.gain);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(); lfo.start();
      // deep drone
      for (const fr of [55, 55.6]) {
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = fr;
        const og = this.ctx.createGain();
        og.gain.value = 0.022;
        o.connect(og); og.connect(this.master);
        o.start();
      }
    } catch (e) { /* ignore */ }
  }
}
