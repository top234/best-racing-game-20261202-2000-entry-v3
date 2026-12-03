// audio.js — every sound is synthesized with WebAudio: an engine hum that
// follows speed, tyre noise while drifting, a boost sweep, countdown beeps
// and a finish fanfare. No audio files, no network, nothing to load.
export class AudioEngine {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engineOsc = null; this.engineGain = null;
    this.skidSrc = null; this.skidGain = null;
  }

  // Must be called from a user gesture at least once (autoplay policy).
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const master = this.ctx.createGain();
    master.gain.value = 0.5;
    master.connect(this.ctx.destination);
    this.master = master;
    // Engine: a sawtooth through a lowpass, pitch follows speed.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 900;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filt); filt.connect(this.engineGain); this.engineGain.connect(master);
    this.engineOsc.start();
    // Skid: looped noise through a bandpass.
    const len = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSrc = this.ctx.createBufferSource();
    this.skidSrc.buffer = buf; this.skidSrc.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.8;
    this.skidGain = this.ctx.createGain(); this.skidGain.gain.value = 0;
    this.skidSrc.connect(bp); bp.connect(this.skidGain); this.skidGain.connect(master);
    this.skidSrc.start();
  }

  // Called every frame while racing: engine pitch by speed, skid by slip.
  update(speedRatio, throttle, drifting) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 210 + throttle * 18, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.05 + throttle * 0.06 + speedRatio * 0.05, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting ? 0.12 : 0, t, 0.06);
  }

  beep(freq, dur = 0.12, type = 'square', vol = 0.2) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(this.ctx.currentTime + dur);
  }

  countdownTick(n) { this.beep(n === 3 ? 880 : 440, 0.14); }
  goBeep() { this.beep(880, 0.3, 'square', 0.25); this.beep(1320, 0.3, 'sine', 0.15); }

  boostWhoosh() {
    if (!this.ctx || this.muted) return;
    const len = this.ctx.sampleRate * 0.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass';
    f.frequency.setValueAtTime(400, this.ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(3200, this.ctx.currentTime + 0.45);
    const g = this.ctx.createGain(); g.gain.value = 0.25;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
  }

  fanfare() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784, 1047].forEach((freq, i) => {
      setTimeout(() => this.beep(freq, 0.35, 'triangle', 0.25), i * 140);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
