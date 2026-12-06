/**
 * Procedural Web Audio API Sound Engine & Adaptive Pentatonic Soundscape.
 * Zero external MP3 dependencies — crafts warm Japanese wood-marimba, koto plucks,
 * crystal air-step chimes, ascending Yo-scale close-call harmonics, temple shrine bells,
 * and a gentle generative kalimba/wind ambient backdrop.
 */

// Japanese Yo / Pentatonic scale frequencies (D major / B minor pentatonic)
const PENTATONIC = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77, 1174.66];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.muted = false;
    this.bgmEnabled = true;
    this.unlocked = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.isPlayingRun = false;
    this.noiseBuffer = null;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      this.master.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.master);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmEnabled ? 0.24 : 0;
      this.bgmGain.connect(this.master);

      this.noiseBuffer = this._createNoiseBuffer();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = enabled;
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(enabled ? 0.24 : 0, this.ctx.currentTime, 0.08);
    }
  }

  startAmbient() {
    this.isPlayingRun = true;
    if (this.bgmTimer) return;
    const motif = [0, 2, 4, 5, 4, 2, 3, 1, 0, 4, 5, 7, 5, 4, 2, 3];
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || !this.unlocked || this.muted || !this.bgmEnabled || !this.isPlayingRun) return;
      if (this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const idx = motif[this.bgmStep % motif.length];
      const freq = PENTATONIC[idx] * (this.bgmStep % 16 === 0 ? 0.5 : 1);
      this._playPluck(freq, t, 0.55, 0.16, this.bgmGain);
      // Soft harmonic fifth on every 4th beat
      if (this.bgmStep % 4 === 0) {
        this._playSinePad(PENTATONIC[0] * 0.5, t, 1.35, 0.09, this.bgmGain);
      }
      this.bgmStep++;
    }, 390);
  }

  stopAmbient() {
    this.isPlayingRun = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  pauseAmbient() {
    this.isPlayingRun = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resumeAmbient() {
    this.startAmbient();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setVisibilityPaused(hidden) {
    if (!this.ctx) return;
    if (hidden) {
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (this.isPlayingRun && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  handleEvent(ev) {
    if (!ev) return;
    if (ev.type === 'pause') {
      if (ev.paused) this.pauseAmbient();
      else this.resumeAmbient();
      return;
    }
    if (ev.type === 'return_title') {
      this.stopAmbient();
      return;
    }
    if (!this.ctx || !this.unlocked || this.muted) return;
    switch (ev.type) {
      case 'run_start':
        this.resumeAmbient();
        this.startAmbient();
        this.playStartChime();
        break;
      case 'jump':
        this.playJump(ev.isAirStep, ev.pipsLeft);
        break;
      case 'land':
        this.playLand();
        break;
      case 'footstep':
        this.playFootstep();
        break;
      case 'jump_empty':
        this.playEmptyTap();
        break;
      case 'close_call':
        this.playCloseCall(ev.combo, ev.quality === 'perfect');
        break;
      case 'shrine':
        this.playShrine();
        break;
      case 'dew':
        this.playDew();
        break;
      case 'new_best_passed':
        this.playNewBest();
        break;
      case 'crumble_shake':
        this.playCrumbleTick();
        break;
      case 'spring':
        this.playSpring(ev.chain || 1);
        break;
      case 'death':
        this.stopAmbient();
        this.playDeath();
        break;
    }
  }

  playStartChime() {
    const t = this.ctx.currentTime;
    this._playPluck(PENTATONIC[2], t, 0.25, 0.22, this.sfxGain);
    this._playPluck(PENTATONIC[5], t + 0.06, 0.35, 0.24, this.sfxGain);
  }

  playJump(isAirStep, pipsLeft) {
    const t = this.ctx.currentTime;
    if (isAirStep) {
      // Crystalline mid-air spirit chime!
      const base = pipsLeft === 0 ? PENTATONIC[8] : PENTATONIC[6];
      this._playTone('sine', base, base * 1.18, t, 0.16, 0.24, this.sfxGain);
      this._playTone('triangle', base * 1.5, base * 1.65, t + 0.015, 0.14, 0.12, this.sfxGain);
      this._playFilteredNoise(t, 0.07, 2600, 0.07, this.sfxGain);
    } else {
      // Crisp organic wood-marimba hop + light whoosh
      this._playTone('sine', 290, 490, t, 0.11, 0.26, this.sfxGain);
      this._playTone('triangle', 440, 620, t, 0.08, 0.12, this.sfxGain);
      this._playFilteredNoise(t, 0.065, 1600, 0.08, this.sfxGain);
    }
  }

  playLand() {
    const t = this.ctx.currentTime;
    this._playTone('sine', 155, 78, t, 0.075, 0.18, this.sfxGain);
    this._playFilteredNoise(t, 0.05, 650, 0.09, this.sfxGain);
  }

  playFootstep() {
    const t = this.ctx.currentTime;
    const pitch = 520 + Math.random() * 140;
    this._playFilteredNoise(t, 0.028, pitch, 0.032, this.sfxGain);
  }

  playEmptyTap() {
    // Muted wooden "tok" signaling 0 pips
    const t = this.ctx.currentTime;
    this._playTone('triangle', 190, 130, t, 0.07, 0.22, this.sfxGain);
    this._playTone('sine', 140, 105, t + 0.035, 0.06, 0.15, this.sfxGain);
  }

  playCloseCall(combo, isPerfect) {
    const t = this.ctx.currentTime;
    // Ascending Japanese pentatonic resonance!
    const rootIdx = Math.min(PENTATONIC.length - 3, 3 + Math.max(0, combo - 1));
    const f1 = PENTATONIC[rootIdx];
    const f2 = PENTATONIC[rootIdx + 2];

    // Crisp wind-slash impulse
    this._playFilteredNoise(t, 0.09, isPerfect ? 3400 : 2500, isPerfect ? 0.16 : 0.11, this.sfxGain);
    // Warm resonant koto/bell chord
    this._playPluck(f1, t, 0.42, isPerfect ? 0.34 : 0.26, this.sfxGain);
    this._playPluck(f2, t + 0.035, 0.48, isPerfect ? 0.28 : 0.2, this.sfxGain);
    if (isPerfect) {
      this._playTone('sine', f2 * 2, f2 * 2.02, t + 0.055, 0.36, 0.14, this.sfxGain);
    }
  }

  playShrine() {
    // Shimmering safe-zone lantern harp arpeggio
    const t = this.ctx.currentTime;
    const notes = [PENTATONIC[2], PENTATONIC[4], PENTATONIC[5], PENTATONIC[7]];
    notes.forEach((f, i) => {
      this._playPluck(f, t + i * 0.055, 0.52, 0.2, this.sfxGain);
    });
  }

  playDew() {
    const t = this.ctx.currentTime;
    this._playTone('sine', 784, 1175, t, 0.16, 0.2, this.sfxGain);
    this._playTone('sine', 1175, 1318, t + 0.05, 0.18, 0.14, this.sfxGain);
  }

  playNewBest() {
    const t = this.ctx.currentTime;
    const notes = [PENTATONIC[5], PENTATONIC[6], PENTATONIC[7], PENTATONIC[9], PENTATONIC[10]];
    notes.forEach((f, i) => {
      this._playPluck(f, t + i * 0.06, 0.55, 0.24, this.sfxGain);
    });
  }

  playCrumbleTick() {
    const t = this.ctx.currentTime;
    this._playFilteredNoise(t, 0.08, 950, 0.08, this.sfxGain);
  }

  playSpring(chain = 1) {
    const t = this.ctx.currentTime;
    const boost = chain >= 2 ? 1.24 : 1.0;
    // Elastic sky-launch upward glissando + airy wind gust
    this._playTone('sine', 220 * boost, 880 * boost, t, 0.26, 0.28, this.sfxGain);
    this._playFilteredNoise(t, 0.16, 2200 * boost, 0.12, this.sfxGain);
    const baseIdx = chain >= 2 ? 7 : 5;
    this._playPluck(PENTATONIC[baseIdx], t + 0.02, 0.38, 0.24, this.sfxGain);
    this._playPluck(PENTATONIC[Math.min(PENTATONIC.length - 1, baseIdx + 2)], t + 0.065, 0.42, 0.2, this.sfxGain);
    this._playPluck(PENTATONIC[Math.min(PENTATONIC.length - 1, baseIdx + 4)], t + 0.11, 0.48, 0.16, this.sfxGain);
  }

  playDeath() {
    // Gentle, never grating melancholic descending koto notes + soft thump
    const t = this.ctx.currentTime;
    this._playTone('sine', 165, 62, t, 0.22, 0.28, this.sfxGain);
    this._playPluck(PENTATONIC[4], t + 0.02, 0.35, 0.2, this.sfxGain);
    this._playPluck(PENTATONIC[2], t + 0.12, 0.42, 0.18, this.sfxGain);
    this._playPluck(PENTATONIC[0], t + 0.24, 0.55, 0.16, this.sfxGain);
  }

  _playTone(type, fStart, fEnd, startTime, duration, peakGain, dest) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), startTime + duration);

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  _playPluck(freq, startTime, duration, peakGain, dest) {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const g2 = this.ctx.createGain();
    g2.gain.value = 0.22;

    osc1.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.02);
    osc2.stop(startTime + duration + 0.02);
  }

  _playSinePad(freq, startTime, duration, peakGain, dest) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  _playFilteredNoise(startTime, duration, cutoff, peakGain, dest) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, startTime);
    filter.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peakGain, startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  _createNoiseBuffer() {
    const len = this.ctx.sampleRate * 0.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }
}
