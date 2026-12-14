/* Acorn Overdrive · Flashpoint – sound. Native Web Audio only.
   The score is the night session's tune moved up a fourth and driven harder: a rolling octave bass, an
   arpeggio through a dotted delay, a gated snare and a slow lead. The title plays it slowly and sparsely,
   a race plays it at 132 BPM and adds parts with the flow. Overdrive opens the filters and sends the music
   through a waveshaper. Around it: wheels and wind that rise with speed, pumps, pads, rails and the start lamps. */
(function (root) {
  'use strict';
  const TEMPO = { menu: 88, game: 138 };
  // D minor: Dm9, Bbmaj7, Fadd9, C6. Root as MIDI, then the tones the pad, the arp and the bells use.
  const CHORDS = [
    { root: 38, tones: [62, 65, 69, 76, 77, 81, 84, 88] },
    { root: 34, tones: [62, 65, 69, 72, 77, 81, 84, 86] },
    { root: 41, tones: [60, 65, 67, 69, 72, 77, 79, 81] },
    { root: 36, tones: [60, 64, 67, 69, 72, 76, 79, 81] },
  ];
  // The lead: [step in the bar, MIDI note, length in steps] for each of the four bars.
  const LEAD = [
    [[0, 81, 4], [4, 84, 2], [6, 81, 2], [8, 77, 8]],
    [[0, 74, 4], [4, 77, 4], [8, 82, 6], [14, 81, 2]],
    [[0, 84, 6], [6, 81, 2], [8, 79, 4], [12, 77, 4]],
    [[0, 79, 4], [4, 76, 4], [8, 72, 4], [12, 76, 2], [14, 79, 2]],
  ];
  const ARP = [0, 2, 4, 5, 2, 4, 5, 6, 0, 2, 4, 5, 6, 5, 4, 2];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function Sound() { this.ctx = null; this.on = true; this.level = 0; this.drive = false; this.step = 0; this.next = 0; this.timer = 0; this.mode = null; this.stepLen = 0.134; }

  Sound.prototype.init = function () {
    if (this.ctx) return;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.9 : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    this.master.connect(comp); comp.connect(c.destination);
    // music bus: clean and driven path side by side
    this.music = c.createGain(); this.music.gain.value = 0.8;
    this.clean = c.createGain(); this.clean.gain.value = 1;
    this.dirty = c.createGain(); this.dirty.gain.value = 0;
    const shaper = c.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(4.5 * x) * 0.8; }
    shaper.curve = curve; shaper.oversample = '2x';
    const tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 4200;
    this.music.connect(this.clean); this.clean.connect(this.master);
    this.music.connect(shaper); shaper.connect(tone); tone.connect(this.dirty); this.dirty.connect(this.master);
    // the synths duck under every kick
    this.duck = c.createGain(); this.duck.connect(this.music);
    // dotted delay for the arpeggio and the lead
    this.delay = c.createDelay(1.5); this.delay.delayTime.value = this.stepLen * 3;
    const fb = c.createGain(); fb.gain.value = 0.38;
    const damp = c.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2600;
    this.send = c.createGain(); this.send.gain.value = 0.5;
    this.send.connect(this.delay); this.delay.connect(damp); damp.connect(fb); fb.connect(this.delay); damp.connect(this.duck);
    // a short room for the snare and the lead
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 2.6); }
    this.room = c.createConvolver(); this.room.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.3; this.room.connect(wet); wet.connect(this.music);
    this.sfx = c.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    // wheels: looped noise through a band that opens with speed
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    this.rollBand = c.createBiquadFilter(); this.rollBand.type = 'bandpass'; this.rollBand.Q.value = 0.9; this.rollBand.frequency.value = 300;
    this.rollGain = c.createGain(); this.rollGain.gain.value = 0;
    src.connect(this.rollBand); this.rollBand.connect(this.rollGain); this.rollGain.connect(this.sfx); src.start();
    // wind: the same noise through a high band, louder and brighter the faster she goes and quieter in a tow
    const wsrc = c.createBufferSource(); wsrc.buffer = buf; wsrc.loop = true;
    this.windBand = c.createBiquadFilter(); this.windBand.type = 'bandpass'; this.windBand.Q.value = 0.5; this.windBand.frequency.value = 700;
    this.windGain = c.createGain(); this.windGain.gain.value = 0;
    wsrc.connect(this.windBand); this.windBand.connect(this.windGain); this.windGain.connect(this.sfx); wsrc.start(0, 0.7);
  };
  Sound.prototype.resume = function () { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); };
  Sound.prototype.setOn = function (on) { this.on = on; if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.03); };

  Sound.prototype.voice = function (type, freq, t, attack, hold, release, gain, dest, cutoff) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    let node = o;
    if (cutoff) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; o.connect(f); node = f; o.filter = f; }
    node.connect(g); g.connect(dest || this.music);
    o.start(t); o.stop(t + attack + hold + release + 0.05);
    o.out = g;
    return o;
  };
  Sound.prototype.burst = function (t, dur, gain, type, freq, q, dest) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q || 0.7;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.sfx);
    s.start(t, Math.random() * 1.5, dur + 0.05);
    f.out = g;
    return f;
  };

  // ---- music ----------------------------------------------------------------------------------
  /** Start the title tune ('menu') or the session tune ('game'). Switching restarts at bar one. */
  Sound.prototype.play = function (mode) {
    if (!this.ctx || this.mode === mode) return;
    clearInterval(this.timer);
    this.mode = mode; this.stepLen = 60 / TEMPO[mode] / 4;
    this.step = 0; this.next = this.ctx.currentTime + 0.1;
    this.delay.delayTime.setTargetAtTime(this.stepLen * 3, this.ctx.currentTime, 0.05);
    this.music.gain.setTargetAtTime(mode === 'menu' ? 0.7 : 0.8, this.ctx.currentTime, 0.2);
    this.timer = setInterval(() => this.schedule(), 40);
  };
  Sound.prototype.stop = function () {
    clearInterval(this.timer); this.mode = null;
    if (this.ctx) { this.rollGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); }
  };
  /** Pause holds the tune back without stopping it. */
  Sound.prototype.hush = function (on) { if (this.ctx && this.mode) this.music.gain.setTargetAtTime(on ? 0.25 : this.mode === 'menu' ? 0.7 : 0.8, this.ctx.currentTime, 0.15); };
  Sound.prototype.chord = function () { return CHORDS[this.bar() & 3]; };
  Sound.prototype.bar = function () { return this.mode === 'menu' ? this.step >> 5 : this.step >> 4; };   // the title holds each chord for two bars

  Sound.prototype.kick = function (t, gain) {
    const o = this.voice('sine', 150, t, 0.003, 0.03, 0.22, gain);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.42, t); this.duck.gain.linearRampToValueAtTime(1, t + this.stepLen * 1.7);
  };
  Sound.prototype.snare = function (t) {
    // gated: a bright noise tail that is cut off instead of fading out
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.8;
    const loud = this.mode === 'menu' ? 0.09 : 0.15;
    g.gain.setValueAtTime(loud, t); g.gain.linearRampToValueAtTime(loud * 0.5, t + 0.11); g.gain.linearRampToValueAtTime(0.0001, t + 0.14);
    const send = c.createGain(); send.gain.value = 0.4;
    s.connect(f); f.connect(g); g.connect(this.music); g.connect(send); send.connect(this.room);
    s.start(t, Math.random(), 0.25);
    this.voice('triangle', 190, t, 0.002, 0.02, 0.09, 0.22).frequency.exponentialRampToValueAtTime(120, t + 0.08);
  };
  Sound.prototype.schedule = function () {
    const c = this.ctx, L = this.stepLen, menu = this.mode === 'menu';
    while (this.next < c.currentTime + 0.14) {
      const s = this.step & 15, bar = this.bar(), ch = CHORDS[bar & 3], t = this.next, lv = menu ? -1 : this.level, hot = this.drive;
      const first = menu ? (this.step & 31) === 0 : s === 0;
      // pad: detuned saws, one swell per chord
      if (first) for (const i of [0, 1, 2]) for (const det of [0.994, 1.006]) {
        this.voice('sawtooth', hz(ch.tones[i]) * det, t, 0.6, L * (menu ? 26 : 11), 1.2, menu ? 0.028 : 0.022, this.duck, hot ? 2400 : 1100);
      }
      // bass: rolling octaves in a session, long notes on the title
      if (menu) { if (s === 0) this.voice('sawtooth', hz(ch.root), t, 0.02, L * 10, 0.6, 0.2, this.duck, 260); }
      else if (s % 2 === 0 || (lv >= 1 && s % 4 === 3)) {
        const o = this.voice('sawtooth', hz(ch.root + (s % 4 === 2 ? 12 : s % 4 === 3 ? 7 : 0)), t, 0.005, L * (s % 2 ? 0.6 : 1.1), 0.08, s % 2 ? 0.13 : 0.2, this.duck, 900);
        o.filter.frequency.setValueAtTime(hot ? 1700 : 950, t); o.filter.frequency.exponentialRampToValueAtTime(180, t + L * 1.6);
        this.voice('sine', hz(ch.root - 12), t, 0.005, L * 1.2, 0.06, 0.16, this.duck);
      }
      // arpeggio into the delay: every second step on the title, every step in a session
      if (menu ? s % 2 === 0 : lv >= 0) {
        const n = ch.tones[ARP[menu ? s >> 1 : s]] + (hot ? 12 : 0);
        const o = this.voice('square', hz(n), t, 0.004, L * 0.5, 0.12, menu ? 0.04 : 0.034 + 0.008 * lv, this.duck, hot ? 3800 : 1500 + 500 * lv);
        o.out.connect(this.send);
      }
      // top tier: the arpeggio answers itself an octave up on the off-beats
      if (!menu && lv >= 3 && s % 2 === 1) {
        const o = this.voice('triangle', hz(ch.tones[ARP[(s + 5) & 15]] + 12), t, 0.004, L * 0.4, 0.14, 0.03, this.duck, 5200);
        o.out.connect(this.send);
      }
      // drums
      if (menu) { if (s === 0) this.kick(t, 0.34); if (s === 8 && (this.step & 16)) this.snare(t); }
      else {
        if (s % 8 === 0 || (lv >= 1 && s === 10) || (hot && s % 4 === 0)) this.kick(t, 0.5);
        if (lv >= 1 && (s === 4 || s === 12)) this.snare(t);
        if (lv >= 3 && s % 4 === 2) this.burst(t, 0.16, 0.035, 'highpass', 6400, 0.6, this.music);
        if (lv >= 1 && (s % 2 === 0 || lv >= 2)) this.burst(t, s % 4 === 2 ? 0.07 : 0.025, s % 4 === 2 ? 0.05 : 0.03, 'highpass', 8200, 0.7, this.music);
      }
      // lead: always on the title, from the third link of a chain in a session
      if (menu ? (this.step & 16) === 0 : lv >= 2) for (const n of LEAD[bar & 3]) if (n[0] === s) {
        const len = L * n[2] * (menu ? 1.6 : 1);
        const o = this.voice('sawtooth', hz(n[1]), t, 0.03, len * 0.8, 0.3, menu ? 0.05 : 0.06, this.duck, hot ? 4200 : 2300);
        const lfo = c.createOscillator(), dep = c.createGain(); lfo.frequency.value = 5.2; dep.gain.value = 5;
        lfo.connect(dep); dep.connect(o.frequency); lfo.start(t + 0.12); lfo.stop(t + len + 0.4);
        o.out.connect(this.send); o.out.connect(this.room);
      }
      this.step++; this.next += L;
    }
  };
  /** The speed tier: 0 bass, arp and kick; 1 adds snare and hats; 2 adds the lead; 3 an answering arpeggio and open hats.
      Overdrive opens the filters and the waveshaper. */
  Sound.prototype.setLevel = function (level, drive) {
    this.level = level;
    if (drive !== this.drive && this.ctx) {
      const t = this.ctx.currentTime;
      this.dirty.gain.setTargetAtTime(drive ? 0.42 : 0, t, 0.12); this.clean.gain.setTargetAtTime(drive ? 0.62 : 1, t, 0.12);
      if (drive) { this.voice('sawtooth', 110, t, 0.5, 0.05, 0.5, 0.1, this.music, 1800).frequency.exponentialRampToValueAtTime(880, t + 0.55); }
    }
    this.drive = drive;
  };
  /** A bell on the current chord. Index follows the flow, so a clean run climbs the chord. */
  Sound.prototype.airNote = function (index, loud) {
    if (!this.ctx) return;
    const ch = this.chord(), t = this.ctx.currentTime, m = ch.tones[Math.max(0, Math.min(ch.tones.length - 1, index))] + 12;
    this.voice('sine', hz(m), t, 0.004, 0.02, 0.5, 0.11 * (loud || 1));
    this.voice('triangle', hz(m) * 2.01, t, 0.004, 0.01, 0.18, 0.03 * (loud || 1));
  };

  /** The answer to a pump: a Perfect is a rising chord that climbs with the combo, a Good one chime, a miss a low thud. */
  Sound.prototype.grade = function (grade, combo) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, ch = this.chord(), n = ch.tones.length;
    if (grade === 'perfect') {
      const up = Math.min(9, Math.max(0, (combo || 1) - 1));
      for (let k = 0; k < 3; k++) {
        const m = ch.tones[(k * 2 + up) % n] + 12 + 12 * Math.floor((k * 2 + up) / n);
        this.voice('triangle', hz(m), t + k * 0.05, 0.004, 0.05, 0.42, 0.085);
        this.voice('sine', hz(m) * 2.005, t + k * 0.05, 0.004, 0.02, 0.22, 0.028);
      }
      this.burst(t, 0.14, 0.09, 'highpass', 6200, 0.7);
      this.voice('sine', 150, t, 0.004, 0.03, 0.14, 0.2).frequency.exponentialRampToValueAtTime(64, t + 0.15);
    } else if (grade === 'good') {
      this.voice('sine', hz(ch.tones[2] + 12), t, 0.004, 0.03, 0.34, 0.085);
      this.voice('sine', 120, t, 0.004, 0.02, 0.1, 0.12).frequency.exponentialRampToValueAtTime(70, t + 0.1);
    } else if (grade === 'miss') {
      this.voice('sine', 74, t, 0.005, 0.05, 0.18, 0.2).frequency.exponentialRampToValueAtTime(42, t + 0.2);
    }
  };
  /** A tier gained: a stab of the chord that opens upward. A tier lost: one falling note. */
  Sound.prototype.tier = function (up, tier) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, ch = this.chord();
    if (up) {
      for (const i of [0, 2, 4]) {
        const o = this.voice('sawtooth', hz(ch.tones[i] + 12), t, 0.01, 0.16 + 0.05 * tier, 0.5, 0.05, undefined, 900);
        o.filter.frequency.exponentialRampToValueAtTime(3600 + 900 * tier, t + 0.3); o.out.connect(this.send);
      }
      this.burst(t, 0.4, 0.07, 'bandpass', 2400 + 700 * tier, 0.8);
    } else this.voice('triangle', hz(ch.tones[2] + 12), t, 0.005, 0.06, 0.3, 0.07).frequency.exponentialRampToValueAtTime(hz(ch.tones[0]), t + 0.3);
  };

  // ---- skates and camera -----------------------------------------------------------------------
  Sound.prototype.roll = function (speed, grounded, tow) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = Math.min(1, speed / 40);
    this.rollGain.gain.setTargetAtTime(grounded ? v * 0.42 : 0, t, 0.04);
    this.rollBand.frequency.setTargetAtTime(160 + speed * 34, t, 0.05);
    this.windGain.gain.setTargetAtTime(v * v * (tow ? 0.1 : 0.3), t, 0.12);
    this.windBand.frequency.setTargetAtTime(500 + speed * 46, t, 0.1);
  };
  Sound.prototype.clack = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.burst(t, 0.03, 0.5, 'bandpass', 2600, 4); this.burst(t + 0.045, 0.03, 0.4, 'bandpass', 2200, 4);
  };
  Sound.prototype.land = function (clean) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.voice('sine', clean ? 95 : 70, t, 0.003, 0.02, 0.16, 0.5, this.sfx).frequency.exponentialRampToValueAtTime(42, t + 0.12);
    this.burst(t, clean ? 0.07 : 0.2, 0.34, 'bandpass', clean ? 1400 : 700, 1);
    this.clack();
  };
  Sound.prototype.pump = function (gain) {
    if (!this.ctx) return; const t = this.ctx.currentTime, g = Math.min(1, gain / 1.2);
    const f = this.burst(t, 0.22, 0.10 + 0.22 * g, 'bandpass', 500, 1.4);
    f.frequency.exponentialRampToValueAtTime(1500 + 1600 * g, t + 0.18);
  };
  Sound.prototype.whip = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const f = this.burst(t, 0.34, 0.26, 'bandpass', 700, 2.2);
    f.frequency.exponentialRampToValueAtTime(3200, t + 0.17); f.frequency.exponentialRampToValueAtTime(800, t + 0.34);
  };
  Sound.prototype.acorn = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime, ch = this.chord();
    [ch.tones[2] + 12, ch.tones[4] + 12, ch.tones[2] + 24].forEach((m, i) => this.voice('sine', hz(m), t + i * 0.07, 0.004, 0.03, 0.5, 0.16, this.sfx));
  };
  Sound.prototype.bail = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.burst(t, 0.55, 0.5, 'bandpass', 420, 0.8);
    this.voice('sawtooth', 190, t, 0.005, 0.05, 0.4, 0.2, this.sfx, 700).frequency.exponentialRampToValueAtTime(52, t + 0.4);
  };
  Sound.prototype.shutter = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.burst(t, 0.022, 0.8, 'highpass', 2400, 0.7); this.burst(t + 0.06, 0.03, 0.6, 'bandpass', 1500, 2);
    this.voice('sine', 150, t, 0.002, 0.01, 0.07, 0.4, this.sfx);
  };
  Sound.prototype.flash = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.burst(t, 0.3, 0.4, 'highpass', 5000, 0.7);
    this.voice('sine', 2400, t, 0.002, 0.01, 0.6, 0.06, this.sfx).frequency.exponentialRampToValueAtTime(9000, t + 0.6);
  };

  Sound.prototype.pad = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const f = this.burst(t, 0.5, 0.32, 'bandpass', 500, 1.6); f.frequency.exponentialRampToValueAtTime(5200, t + 0.42);
    this.voice('sawtooth', 220, t, 0.01, 0.05, 0.3, 0.1, this.sfx, 2400).frequency.exponentialRampToValueAtTime(880, t + 0.3);
  };
  Sound.prototype.boost = function (big) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const f = this.burst(t, big ? 1.1 : 0.45, big ? 0.3 : 0.2, 'bandpass', 380, 1.2); f.frequency.exponentialRampToValueAtTime(big ? 6000 : 3600, t + (big ? 0.9 : 0.36));
    if (big) this.voice('sawtooth', 73.4, t, 0.02, 0.3, 0.7, 0.2, this.sfx, 900).frequency.exponentialRampToValueAtTime(293.7, t + 0.8);
  };
  Sound.prototype.scrape = function (hit) {
    if (!this.ctx) return; const t = this.ctx.currentTime, g = Math.min(1, hit / 6);
    this.burst(t, 0.2 + 0.25 * g, 0.18 + 0.22 * g, 'bandpass', 2900, 5);
    this.voice('square', 1240, t, 0.002, 0.03, 0.2, 0.05 + 0.06 * g, this.sfx, 5000).frequency.exponentialRampToValueAtTime(760, t + 0.2);
  };
  Sound.prototype.bump = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.voice('sine', 130, t, 0.002, 0.02, 0.1, 0.3, this.sfx).frequency.exponentialRampToValueAtTime(60, t + 0.09);
    this.burst(t, 0.05, 0.2, 'bandpass', 900, 1);
  };
  /** The start lamps: three low beeps, one high. */
  Sound.prototype.count = function (go) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.voice('square', go ? 1174.7 : 587.3, t, 0.004, go ? 0.3 : 0.12, 0.12, 0.13, this.sfx, 3200);
    this.voice('sine', go ? 587.3 : 293.7, t, 0.004, go ? 0.3 : 0.12, 0.12, 0.16, this.sfx);
  };
  Sound.prototype.lap = function (best) {
    if (!this.ctx) return; const t = this.ctx.currentTime, ch = this.chord();
    (best ? [ch.tones[2], ch.tones[4], ch.tones[5], ch.tones[7]] : [ch.tones[4], ch.tones[5]]).forEach((m, i) => this.voice('triangle', hz(m + 12), t + i * 0.08, 0.004, 0.05, 0.5, 0.12, this.sfx));
  };
  Sound.prototype.tow = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const f = this.burst(t, 0.5, 0.14, 'lowpass', 2400, 0.7); f.frequency.exponentialRampToValueAtTime(300, t + 0.45);
  };

  root.FlashAudio = { Sound };
})(typeof globalThis !== 'undefined' ? globalThis : this);
