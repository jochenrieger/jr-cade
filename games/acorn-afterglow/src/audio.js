// Night radio. The score is sequenced against the audio clock, independent of RAF.
function AfterglowAudio() {
  'use strict';
  let ctx, master, music, noise, motor, whine, wind, delay, filter;
  let next = 0,
    tick = 0,
    track,
    playing = false,
    enabled = true,
    intensity = 0;
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  function node(type, to) {
    const n = ctx['create' + type]();
    n.connect(to);
    return n;
  }
  function gain(to, v) {
    const n = node('Gain', to);
    n.gain.value = v;
    return n;
  }
  function oscillator(type, to, freq) {
    const o = node('Oscillator', to);
    o.type = type;
    o.frequency.value = freq;
    return o;
  }
  function band(to, type, freq) {
    const f = node('BiquadFilter', to);
    f.type = type;
    f.frequency.value = freq;
    return f;
  }
  function init() {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio();
      master = gain(node('DynamicsCompressor', ctx.destination), enabled ? 0.54 : 0);
      music = gain(master, 0.77);
      filter = band(music, 'lowpass', 3600);
      delay = node('Delay', gain(filter, 0.29));
      delay.connect(gain(delay, 0.24));
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      motor = gain(master, 0);
      whine = oscillator('triangle', motor, 40);
      whine.start();
      wind = gain(master, 0);
      const air = node('BufferSource', band(wind, 'bandpass', 890));
      air.buffer = noise;
      air.loop = true;
      air.start();
      setInterval(schedule, 35);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }
  function tone(to, t, f, d, v, type = 'sine', end = f, attack = 0.006) {
    const g = gain(to, 0),
      o = oscillator(type, g, f);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(end, t + d);
    o.start(t);
    o.stop(t + d + 0.02);
  }
  function burst(to, t, d, v, f, end = f) {
    const g = gain(to, v),
      b = band(g, 'bandpass', f),
      src = node('BufferSource', b);
    src.buffer = noise;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    b.frequency.setValueAtTime(f, t);
    b.frequency.exponentialRampToValueAtTime(end, t + d);
    src.start(t);
    src.stop(t + d);
  }
  const basslines = [
    [38, 34, 41, 36, 38, 34, 36, 33],
    [33, 36, 40, 38, 33, 31, 36, 38],
    [35, 31, 38, 33, 35, 38, 40, 33],
  ];
  const melodies = [
    [12, 19, 22, 24, 22, 19, 17, 15, 12, 15, 17, 19, 17, 15, 10, 7],
    [19, 12, 15, 22, 17, 15, 12, 10, 19, 24, 22, 17, 19, 15, 10, 12],
    [12, 15, 19, 24, 27, 24, 19, 15, 19, 17, 15, 12, 10, 12, 15, 10],
  ];
  function beat(t, k, u) {
    const n = k % 16,
      bar = Math.floor(k / 16),
      song = track.hue;
    const bass = basslines[song][bar % 8];
    const third = [33, 35, 38, 40].includes(bass) ? 3 : 4;
    if (n % 4 === 0 || (bar % 4 === 3 && n === 14)) {
      tone(music, t, 166, 0.38, 0.72, 'sine', 39);
      burst(music, t, 0.042, 0.38, 3400, 680);
    }
    if (n === 4 || n === 12 || (bar % 8 === 7 && n > 12)) {
      burst(music, t, 0.25, 0.49, 2400, 1100);
      burst(music, t + 0.014, 0.16, 0.29, 4100, 2200);
      tone(music, t, 202, 0.16, 0.22, 'triangle', 115);
    }
    if (n % 2 === 0 || intensity > 0.42 || bar % 4 === 3)
      burst(music, t, n % 4 === 2 ? 0.18 : 0.061, n % 4 === 2 ? 0.19 : 0.087, 9600, 6200);
    if (n % 4 !== 0) {
      const f = hz(bass + (n % 4 === 3 ? 12 : 0));
      tone(filter, t, f, u * 2, 0.21, 'sawtooth', f * 0.994);
      tone(filter, t, f / 2, u * 2, 0.3, 'sine');
    }
    if (n === 0 || n === 8) {
      for (const semitone of [0, third, 7, 14]) {
        const f = hz(bass + 12 + semitone);
        tone(filter, t, f, u * 11, 0.059, 'sawtooth', f * 1.009, 0.12);
        tone(filter, t, f * 0.994, u * 10, 0.073, 'triangle', f, 0.09);
      }
    }
    if (n % 2 === 0 && (bar % 8 >= 2 || intensity > 0.3)) {
      const f = hz(bass + 24 + [0, 7, 12, third, 7, 14, 12, 7][n / 2]);
      tone(delay, t, f, 0.31, 0.16, 'triangle', f * 1.004);
      tone(filter, t, f, 0.23, 0.068, 'square');
    }
    if ((bar % 16 >= 4 || intensity > 0.67) && [0, 3, 6, 10].includes(n)) {
      const f = hz(basslines[song][0] + 12 + melodies[song][(bar % 4) * 4 + [0, 3, 6, 10].indexOf(n)]);
      tone(filter, t, f, 0.64, 0.122, 'sawtooth', f * 0.996, 0.027);
      tone(delay, t, f * 1.008, 0.77, 0.23, 'triangle', f, 0.032);
    }
  }
  function schedule() {
    if (!playing || !enabled || !ctx) return;
    const u = 15 / track.bpm;
    next = Math.max(next, ctx.currentTime + 0.006);
    while (next < ctx.currentTime + 0.16) {
      beat(next, tick++, u);
      next += u;
    }
  }
  function play(info) {
    init();
    if (!ctx) return;
    track = info;
    playing = true;
    tick = 0;
    next = ctx.currentTime + 0.04;
    delay.delayTime.value = 45 / info.bpm;
    music.gain.setTargetAtTime(0.76, ctx.currentTime, 0.02);
    schedule();
  }
  function speed(r, drive, carving) {
    if (!ctx) return;
    const t = ctx.currentTime;
    intensity = r ? Math.min(1, (r.speed - 35) / 53) : 0;
    filter.frequency.setTargetAtTime(2100 + Math.max(0, intensity) * 4300, t, 0.09);
    whine.frequency.setTargetAtTime(r ? 54 + r.speed * 2.7 : 48, t, 0.055);
    motor.gain.setTargetAtTime(r ? (drive ? 0.079 : 0.046) : 0, t, 0.06);
    wind.gain.setTargetAtTime(r ? r.speed * 0.0019 + (carving ? 0.16 : 0) : 0, t, 0.07);
  }
  function stop() {
    playing = false;
    if (ctx) {
      music.gain.setTargetAtTime(0, ctx.currentTime, 0.038);
      speed(null);
    }
  }
  function sound(on) {
    enabled = on;
    if (ctx) master.gain.setTargetAtTime(on ? 0.54 : 0, ctx.currentTime, 0.015);
  }
  function effect(id) {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime;
    if (id === 'whip' || id === 'sweep') {
      burst(master, t, 0.34, 0.64, 950, 7400);
      tone(master, t, 760, 0.29, 0.12, 'triangle', 146);
      if (id === 'sweep') burst(master, t + 0.04, 0.25, 0.49, 810, 190);
      return;
    }
    if (id === 'tap' || id === 'hit') {
      const heavy = id === 'hit';
      burst(master, t, heavy ? 0.22 : 0.11, heavy ? 0.66 : 0.29, 1450, 300);
      tone(master, t, heavy ? 121 : 185, heavy ? 0.3 : 0.12, heavy ? 0.41 : 0.21, 'triangle', 52);
      return;
    }
    if (id === 'wall' || id === 'land') {
      burst(master, t, 0.39, 0.82, 2700, 160);
      tone(master, t, 134, 0.42, 0.49, 'triangle', 32);
      return;
    }
    if (['drive', 'jump', 'release', 'perfect', 'pad', 'go'].includes(id)) {
      burst(master, t, 0.91, 0.72, 320, 6200);
      tone(master, t, 104, 0.82, 0.22, 'sawtooth', 797);
    }
    const notes = {
      count: [69],
      go: [81, 88],
      nut: [83, 90, 95],
      lap: [71, 74, 78, 83],
      drive: [69, 76, 81, 85, 88, 93],
      finish: [62, 69, 74, 78, 81, 86, 90],
      select: [76, 81],
      perfect: [74, 81, 86],
      jump: [74, 78, 81],
      left: [83, 86],
      right: [86, 83],
      flip: [78, 83, 90],
      backflip: [90, 83, 78],
      trick: [74, 81],
      double: [74, 81, 86],
      triple: [74, 81, 86, 90, 93],
    }[id];
    notes?.forEach((n, i) =>
      tone(master, t + i * (id === 'finish' ? 0.124 : 0.066), hz(n), id === 'finish' ? 1 : 0.38, 0.32, 'triangle'),
    );
  }
  return { init, play, stop, speed, sound, effect };
}
