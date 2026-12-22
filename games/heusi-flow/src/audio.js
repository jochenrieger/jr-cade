/* Sound: everything is synthesised at run time. Two original tracks (menu strut, surf punk for the run)
   on a step sequencer, a crowd that follows the hype, wheels and wind that follow the rider, one-shots. */
const FlowAudio = (() => {
  'use strict';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  /** 'e2' / 'f#3' / 'bb2' to a MIDI number. */
  const midi = n => { const m = /^([a-g])([#b]?)(\d)$/.exec(n); return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); }, hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // One row per bar of sixteen steps. Bass and riff: note or '.'; '-' holds.
  const row = s => s.trim().split(/\s+/);
  const TRACKS = {
    strut: { title: 'Ich häng hier nur rum', bpm: 108, swing: 0.16, order: ['A', 'A', 'B', 'A', 'C', 'C', 'B', 'A'], parts: {
      A: { chords: ['e', 'e', 'g', 'a'], bass: ['e2 . . e2 . . g2 . a2 . . bb2 . a2 g2 .', 'e2 . . e2 . . g2 . e2 . d2 . . . b1 .', 'g2 . . g2 . . bb2 . b2 . . d3 . b2 g2 .', 'a2 . . a2 . . g2 . e2 . d2 . b1 . d2 .'], lead: ['. . . . b3 . d4 . e4 - - . d4 . b3 .', '. . . . . . . . g3 . a3 . b3 - - .', '. . . . b3 . d4 . g4 - - . e4 . d4 .', 'e4 - - - - . . . . . . . . . . .'] },
      B: { chords: ['c', 'g', 'b', 'b'], bass: ['c2 . . c2 . . e2 . g2 . . e2 . c2 . .', 'g2 . . g2 . . b2 . d3 . . b2 . g2 . .', 'b1 . . b1 . . d#2 . f#2 . . a2 . f#2 . .', 'b1 . b1 . b1 . . . b2 . a2 . f#2 . d#2 .'], lead: ['e4 - - . g4 - - . e4 - . . c4 . . .', 'd4 - - . g4 - - . d4 - . . b3 . . .', 'd#4 - - - - . . . f#4 - - . a4 - . .', 'b4 - - - - - - - . . . . . . . .'] },
      C: { chords: ['a', 'a', 'e', 'e'], bass: ['a1 . . a2 . . a1 . c2 . . a2 . g2 . .', 'a1 . . a2 . . a1 . c2 . . e2 . d2 . .', 'e2 . . e3 . . e2 . g2 . . e3 . d3 . .', 'e2 . . e3 . . e2 . b1 . . d2 . . . .'], lead: ['a4 . . a4 . . g4 . e4 - - . . . . .', '. . . . . . . . c4 . d4 . e4 . . .', 'g4 . . g4 . . e4 . d4 - - . . . . .', '. . . . . . . . b3 . d4 . e4 . . .'] } } },
    punk: { title: 'Krone runter', bpm: 172, swing: 0, order: ['A', 'A', 'B', 'A', 'C', 'C', 'B', 'D'], parts: {
      A: { chords: ['e', 'e', 'g', 'a'], bass: null, lead: ['e4 e4 e4 e4 g4 g4 e4 e4 d4 d4 e4 e4 b3 b3 b3 b3', 'e4 e4 e4 e4 g4 g4 a4 a4 bb4 bb4 a4 a4 g4 g4 e4 e4', 'g4 g4 g4 g4 b4 b4 g4 g4 d4 d4 g4 g4 b4 b4 d5 d5', 'c5 c5 c5 c5 b4 b4 a4 a4 g4 g4 a4 a4 e4 e4 e4 e4'] },
      B: { chords: ['c', 'd', 'e', 'e'], bass: null, lead: ['g4 - - - - - e4 - - - g4 - - - c5 -', 'a4 - - - - - f#4 - - - a4 - - - d5 -', 'b4 - - - - - - - e5 - - - - - d5 -', 'e5 - - - - - - - . . . . . . . .'] },
      C: { chords: ['a', 'f', 'c', 'g'], bass: null, lead: ['a4 . c5 . e5 . c5 . a4 . c5 . e5 . . .', 'f4 . a4 . c5 . a4 . f4 . a4 . c5 . . .', 'e4 . g4 . c5 . g4 . e4 . g4 . c5 . . .', 'd4 . g4 . b4 . d5 . g5 - - - f#5 . d5 .'] },
      D: { chords: ['a', 'c', 'b', 'b'], bass: null, lead: ['c5 - - - b4 - a4 - - - - - e4 - - -', 'e5 - - - d5 - c5 - - - - - g4 - - -', 'd#5 d#5 d#5 d#5 d#5 d#5 d#5 d#5 f#5 f#5 f#5 f#5 f#5 f#5 f#5 f#5', 'b4 . . . b4 . . . b4 . b4 . b4 b4 b4 b4'] } } },
  };
  for (const t of Object.values(TRACKS)) for (const p of Object.values(t.parts)) { p.lead = p.lead.map(row); p.bass = p.bass && p.bass.map(row); }

  function create(makeContext) {
    let ac = null, N = {}, noise = null, playing = null, step = 0, nextT = 0, key = 0, wantTrack = null, frenzy = false, muted = false, vol = { music: 0.6, sfx: 0.8 }, last = {};
    const make = makeContext || (() => new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }));
    const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, filter = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
    const env = (g, t, a, peak, d, end = 0.0001) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(end, 0.0001), t + a + d); };
    function osc(type, f, t, d, to, bend, detune = 0) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (bend) o.frequency.exponentialRampToValueAtTime(Math.max(12, bend), t + d); o.detune.value = detune; o.connect(to); o.start(t); o.stop(t + d + 0.03); return o; }
    function hiss(t, d, to, rate = 1) { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(t, Math.random() * 1.5); s.stop(t + d + 0.03); return s; }
    const curve = (k, n = 1024) => { const c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k + 0.12 * k * x * x) * 0.9; } return c; };

    function boot() {
      ac = make(); const len = ac.sampleRate * 2; noise = ac.createBuffer(1, len, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16; N.out = gain(muted ? 0 : 0.85, ac.destination); comp.connect(N.out); N.music = gain(vol.music, comp); N.duck = gain(1, N.music); N.sfx = gain(vol.sfx, comp);
      N.muffle = filter('lowpass', 19000, 0.4, N.duck);
      // Guitar amp: everything a chord plays is summed first, then driven, then sent through one speaker
      N.amp = ac.createWaveShaper(); N.amp.curve = curve(9); N.amp.oversample = '2x'; const cab = filter('lowpass', 3600, 0.8, gain(0.2, N.muffle)), mid = filter('peaking', 900, 0.9, cab); mid.gain.value = 5; const hp = filter('highpass', 95, 0.7, mid); N.amp.connect(hp); N.gtr = gain(0.55, N.amp);
      // Twang: clean lead with a short spring echo
      N.lead = gain(0.5, N.muffle); const dl = ac.createDelay(0.6), fb = gain(0.32), wet = gain(0.3, N.muffle); dl.delayTime.value = 0.13; N.lead.connect(dl); dl.connect(fb); fb.connect(dl); const wf = filter('bandpass', 1700, 0.6, wet); dl.connect(wf);
      N.drums = gain(0.85, N.muffle); N.bass = gain(0.5, N.muffle);
      // Loops that follow the game
      const loop = (rate, to) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); return s; };
      N.grindG = gain(0, N.sfx); N.grindF = filter('bandpass', 2300, 2.2, N.grindG); loop(1.3, N.grindF); const gb = filter('bandpass', 640, 3, N.grindG); loop(0.7, gb); N.rollG = gain(0, N.sfx); N.rollF = filter('bandpass', 320, 0.8, N.rollG); loop(0.5, N.rollF); N.windG = gain(0, N.sfx); N.windF = filter('bandpass', 900, 0.7, N.windG); loop(0.8, N.windF);
      N.crowdG = gain(0, N.sfx); const cf = filter('bandpass', 620, 0.55, N.crowdG), cg = filter('peaking', 1150, 1.2, cf); cg.gain.value = 9; loop(0.42, cg); const lfo = ac.createOscillator(), lg = gain(180, cf.frequency); lfo.frequency.value = 0.23; lfo.connect(lg); lfo.start();
    }
    // ---- Instruments ------------------------------------------------------------------------------
    const kick = (t, v = 1) => { const g = gain(0, N.drums); env(g, t, 0.002, v, 0.2); osc('sine', 150, t, 0.2, g, 42); const c = gain(0, N.drums); env(c, t, 0.001, v * 0.35, 0.02); osc('square', 900, t, 0.02, c, 200); };
    const snare = (t, v = 1) => { const g = gain(0, filter('highpass', 1300, 0.6, N.drums)); env(g, t, 0.001, v * 0.62, 0.16); hiss(t, 0.18, g); const b = gain(0, N.drums); env(b, t, 0.001, v * 0.5, 0.1); osc('triangle', 230, t, 0.11, b, 150); };
    const hat = (t, v = 1, open = false) => { const g = gain(0, filter('highpass', 7600, 0.7, N.drums)); env(g, t, 0.001, v * 0.22, open ? 0.22 : 0.035); hiss(t, open ? 0.24 : 0.05, g, 1.5); };
    const crash = (t, v = 1) => { const g = gain(0, filter('highpass', 3800, 0.5, N.drums)); env(g, t, 0.002, v * 0.38, 1.2); hiss(t, 1.3, g, 1.3); };
    const tom = (t, f, v = 1) => { const g = gain(0, N.drums); env(g, t, 0.002, v * 0.7, 0.2); osc('sine', f * 1.6, t, 0.22, g, f); };
    const chord = (t, m, d, mute) => { const g = gain(0, mute ? filter('lowpass', 900, 0.8, N.gtr) : N.gtr); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(mute ? 0.5 : 0.34, t + 0.004); g.gain.setTargetAtTime(mute ? 0 : 0.2, t + 0.03, mute ? 0.035 : 0.18); g.gain.setTargetAtTime(0, t + d * 0.92, 0.014); for (const [iv, dt] of [[0, -5], [7, 4], [12, 7]]) osc('sawtooth', hz(m + iv), t, d + 0.06, g, 0, dt); };
    const bassN = (t, m, d, v = 1) => { const f = filter('lowpass', 850, 2.5, N.bass), g = gain(0, f); env(g, t, 0.004, v * 0.7, d); f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(260, t + d); osc('sawtooth', hz(m), t, d, g); osc('square', hz(m - 12), t, d, gain(0.35, g)); };
    const twang = (t, m, d, v = 1) => { const f = filter('lowpass', 3800, 1.4, N.lead), g = gain(0, f); env(g, t, 0.003, v * 0.34, Math.max(0.12, d)); f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1100, t + d + 0.05); const a = osc('triangle', hz(m), t, d + 0.1, g), b = osc('sawtooth', hz(m), t, d + 0.1, gain(0.4, g), 0, 6); const l = ac.createOscillator(), lg = gain(d > 0.2 ? 9 : 0); l.frequency.value = 5.6; l.connect(lg); lg.connect(a.detune); lg.connect(b.detune); l.start(t); l.stop(t + d + 0.15); };

    function tick(track, n, t) {
      const T = TRACKS[track], bar = Math.floor(n / 16), i = n % 16, part = T.parts[T.order[Math.floor(bar / 4) % T.order.length]], b = bar % 4, s16 = 60 / T.bpm / 4, root = midi(part.chords[b] + '2'), low = root > 45 ? root - 12 : root, k = track === 'punk' ? key : 0, L = part.lead[b], fill = b === 3 && i >= 12;
      if (track === 'strut') {
        if (i === 0 || i === 7 || i === 10) kick(t, i ? 0.7 : 0.95); if (i === 4 || i === 12) { snare(t, 0.7); } if (i % 2 === 0) hat(t, i % 4 === 2 ? 0.95 : 0.5, i === 14 && b % 2 === 1);
        const q = part.bass[b][i]; if (q !== '.' && q !== '-') bassN(t, midi(q), s16 * 2.4); if (i === 6 || i === 14) chord(t, low + 12, s16 * 0.8, false); if (i === 0 && bar % 8 === 0) crash(t, 0.4);
      } else {
        const four = frenzy; if (four ? i % 4 === 0 : i === 0 || i === 6 || i === 8 || (i === 14 && b % 2 === 1)) kick(t, 1); if (fill) { if (i % 2 === 0 || b === 3) (i < 14 ? snare(t, 0.55 + (i - 12) * 0.1) : tom(t, 150 - (i - 14) * 40)); } else if (i === 4 || i === 12) snare(t, 1); if (i % 2 === 0) hat(t, i % 4 === 0 ? 0.9 : 0.6, frenzy && i % 4 === 2);
        if (i === 0 && (bar % 8 === 0 || (frenzy && b % 2 === 0))) crash(t, 0.8); if (i % 2 === 0) bassN(t, low + k + (i === 14 ? 7 : i === 10 ? 12 : 0), s16 * 1.8, 0.9);
        const letter = T.order[Math.floor(bar / 4) % T.order.length]; if (letter === 'A') { if (i % 2 === 0) chord(t, low + 12 + k, i === 0 || i === 6 ? s16 * 2.4 : s16 * 1.6, !(i === 0 || i === 6 || i === 12)); } else if (letter === 'D' && b === 2) { if (i % 4 === 0) chord(t, low + 12 + k, s16 * 3.6); } else if (i === 0 || i === 6 || i === 12) chord(t, low + 12 + k, s16 * (i === 12 ? 3.8 : 5.6));
      }
      const q = L[i]; if (q !== '.' && q !== '-') { let d = 1; while (L[i + d] === '-') d++; const trem = track === 'punk' && d === 1; twang(t, midi(q) + k, s16 * (trem ? 0.9 : d + 0.4), track === 'punk' ? (trem && i % 2 ? 0.6 : 0.95) : 0.75); if (frenzy && track === 'punk' && (d > 1 || i % 2 === 0)) twang(t, midi(q) + k + 12, s16 * d, 0.45); }
    }
    function pump() { if (!ac || !playing) return; const T = TRACKS[playing], s16 = 60 / T.bpm / 4; if (nextT < ac.currentTime - 0.2) nextT = ac.currentTime + 0.05; while (nextT < ac.currentTime + 0.18) { tick(playing, step, nextT + (step % 2 ? s16 * T.swing : 0)); nextT += s16; step++; } }

    // ---- One-shots ----------------------------------------------------------------------------------
    const thump = (t, f0, f1, d, v) => { const g = gain(0, N.sfx); env(g, t, 0.002, v, d); osc('sine', f0, t, d, g, f1); }, burst = (t, type, f, q, d, v, rate = 1, f1 = 0) => { const b = filter(type, f, q, N.sfx), g = gain(0, b); if (f1) b.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, 0.002, v, d); hiss(t, d, g, rate); }, blip = (t, type, f, d, v, bend) => { const g = gain(0, N.sfx); env(g, t, 0.003, v, d); osc(type, f, t, d, g, bend); };
    const voice = (t, f0, f1, d, v, form, type = 'sawtooth') => { const g = gain(0, N.sfx); env(g, t, 0.015, v, d); for (const [f, q, k] of form) { const b = filter('bandpass', f, q, gain(k, g)); osc(type, f0, t, d, b, f1, Math.random() * 14 - 7); } };
    const cheer = (t, d, v, up = 1) => { const b = filter('bandpass', 700, 0.7, N.sfx), g = gain(0, b); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + d * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + d); b.frequency.setValueAtTime(600, t); b.frequency.linearRampToValueAtTime(up > 0 ? 1300 : 420, t + d * 0.35); hiss(t, d, g, 0.6); for (let i = 0; i < 6; i++) voice(t + Math.random() * 0.1, (150 + i * 34) * (up > 0 ? 1 : 1.2), (150 + i * 34) * (up > 0 ? 1.3 : 0.8), d * 0.7, v * 0.12, up > 0 ? [[720, 5, 1], [1150, 6, 0.6]] : [[430, 5, 1], [820, 6, 0.5]]); };
    // ---- The stand ---------------------------------------------------------------------------------
    const rate = 24000, rnd = Math.random, grains = {};
    function grain(name, seconds, draw) {
      if (grains[name]) return grains[name];
      const pair = [0, 1].map(side => {
        const a = new Float32Array(Math.round(seconds * rate));
        draw(a, side);
        return a;
      });
      let power = 0;
      for (const a of pair) for (let i = 0; i < a.length; i++) power += a[i] * a[i];
      const scale = Math.sqrt(2 * pair[0].length / power);
      for (const a of pair) for (let i = 0; i < a.length; i++) a[i] *= scale;
      return grains[name] = pair;
    }
    // One tract per person. Update resonances every millisecond, independently of glottal pitch.
    // Singers follow the notes with rounded lips. Without notes everybody cheers for themselves, no words.
    function* section(channels, at, length, notes, level, count) {
      const n = Math.round(length * rate), mix = [new Float32Array(n), new Float32Array(n)];
      const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
      for (let j = 0; j < count; j++) {
        const child = j % 13 === 12, high = child || j % 4 === 3;
        const tract = (child ? 1.24 : high ? 1.12 : 1) * (0.95 + rnd() * 0.1), pan = rnd(), power = 0.47 + rnd() * 0.68;
        const delay = rnd() * (notes ? 0.16 : length * 0.3), span = length - delay - rnd() * (notes ? 0.11 : length * 0.25);
        const base = (child ? 333 : high ? 272 : 191) * (0.91 + 0.2 * rnd());
        const drift = (rnd() - 0.5) * (notes ? j % 9 ? 0.108 : 0.27 : 0.6), phase = rnd() * 6, tempo = 1.7 + rnd() * 3.5, mouth = rnd();
        const bands = [86, 124, 185, 265].map((width, k) => {
          const r = Math.exp(-Math.PI * width * (0.85 + rnd() * 0.55) / rate);
          return { r, weight: [1, 0.89, 0.55, 0.26][k], scale: tract * (0.97 + 0.06 * rnd()), y: 0, z: 0, c: 0 };
        });
        let cycle = 0, amp = 1, stepHz = 0, old = 0, far = 0, note = 0;
        for (let m = 0; m < span * 1000; m++) {
          const t = m / 1000, wobble = Math.sin(phase + 31 * t);
          let pitch, f1, f2, f3, breath, volume = 1;
          if (notes) {
            while (note + 1 < notes.length && t >= notes[note + 1][0]) note++;
            const [start, target] = notes[note], prev = note ? notes[note - 1][1] : target * 0.82;
            const slide = ease((t - start) / (0.105 + 0.055 * Math.sin(phase)));
            pitch = (prev + (target - prev) * slide) * (1 + drift) * (high && notes[0][1] < 233 ? 2 : 1);
            const open = Math.sin(phase + 5 * t);
            breath = 0.067 + 0.018 * open;
            f1 = 465 + 48 * open; f2 = 870 + 90 * open; f3 = 2460;
            volume = 0.64 + 0.23 * slide + 0.13 * open;
          } else {
            pitch = base * (1.24 + 0.27 * Math.sin(phase + t * tempo) + drift);
            f1 = 610 + 190 * mouth; f2 = 1120 + 330 * mouth; f3 = 2620; breath = 0.16;
          }
          const fade = notes ? 0.085 : span * 0.3, envelope = power * ease(t / fade) * ease((span - t) / (notes ? 0.26 : span * 0.5));
          for (let k = 0; k < 4; k++) {
            const b = bands[k], f = k === 0 ? f1 : k === 1 ? f2 : k === 2 ? f3 : 3620;
            b.c = 2 * b.r * Math.cos(2 * Math.PI * f * b.scale / rate);
          }
          for (let s = 0; s < 24; s++) {
            const i = Math.floor(delay * rate) + m * 24 + s;
            if (i >= n) break;
            if (cycle >= 1 || !stepHz) {
              cycle %= 1; amp = 0.77 + 0.46 * rnd();
              stepHz = pitch * (0.972 + 0.056 * rnd() + 0.021 * wobble) / rate;
            }
            // Asymmetric glottal flow, slow opening and faster closure. Radiate its derivative.
            const p = cycle < 0.42 ? cycle / 0.42 : Math.max(0, (0.56 - cycle) / 0.14);
            const flow = amp * p * p * (3 - 2 * p), x = (flow - old) * volume + (rnd() - 0.5) * breath;
            cycle += stepHz; old = flow;
            let v = 0;
            for (let k = 0; k < 4; k++) {
              const b = bands[k], y = x + b.c * b.y - b.r * b.r * b.z;
              v += (y - b.z) * b.weight;
              b.z = b.y; b.y = y;
            }
            far += 0.56 * (v - far);
            mix[0][i] += far * envelope * (1 - pan); mix[1][i] += far * envelope * pan;
          }
          if (m % 128 === 127) yield;
        }
      }
      yield;
      let energy = 0;
      for (const a of mix) for (let i = 0; i < n; i++) energy += a[i] * a[i];
      const scale = level * Math.sqrt(2 * n / energy), start = Math.round(at * rate);
      for (let side = 0; side < 2; side++) {
        const a = channels[side], b = mix[side];
        for (let i = 0; i < n && start + i < a.length; i++) a[start + i] += scale * b[i];
        yield;
      }
    }
    /** Two fingers in the mouth: a breathy tone that jumps up and falls. */
    function whistle(channels, at, length, top, pan, level) {
      const n = length * rate, start = Math.round(at * rate);
      let phase = 0, low = 0;
      for (let i = 0; i < n && start + i < channels[0].length; i++) {
        const u = i / n; low += 0.02 * (rnd() - 0.5 - low);
        phase += 6.283 * top * (0.74 + 0.26 * Math.sin(Math.PI * Math.min(1, u * 1.35)) + low * 0.5) / rate;
        const v = level * (Math.sin(phase) + (rnd() - 0.5) * 0.35) * Math.min(1, i / 500, (n - i) / 1500);
        channels[0][start + i] += v * (1 - pan); channels[1][start + i] += v * pan;
      }
    }
    // Short, overlapping noise envelopes. Higher cutoffs for paper edges and palms, low folds for cloth.
    function texture(name, seconds, count, length, cutoff, travel = false) {
      const samples = noise.getChannelData(0);
      return grain(name, seconds, (a, side) => {
        for (let j = 0; j < count; j++) {
          const p = rnd(), start = Math.floor(p * (seconds - length) * rate), n = length * rate * (0.25 + rnd() * 0.75);
          const pan = travel ? 0.12 + (side ? p : 1 - p) : 1, k = cutoff * (0.45 + rnd() * 0.55);
          const off = Math.floor(rnd() * (samples.length - Math.ceil(n)));
          let low = 0, body = 0;
          for (let i = 0; i < n; i++) {
            low += k * (samples[off + i] - low); body += k * 0.22 * (low - body);
            a[start + i] += (low - body) * pan * Math.min(1, i / (n * 0.09)) * (1 - i / n);
          }
        }
      });
    }
    function* stand(big, rankKey) {
      const punk = playing === 'punk', beat = 60 / TRACKS[playing || 'strut'].bpm, root = punk ? rankKey : 0;
      const duration = big ? 7.7 : 6, buffer = ac.createBuffer(2, duration * rate, rate), channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
      const put = (at, pair, level, speed = 1, len = pair[0].length / rate / speed) => {
        const n = Math.min(Math.floor(len * rate), Math.floor((pair[0].length - 1) / speed)), start = Math.round(at * rate);
        channels.forEach((a, side) => {
          const b = pair[side];
          for (let i = 0; i < n && start + i < a.length; i++) {
            const p = i * speed, j = p | 0;
            a[start + i] += level * (b[j] + (p - j) * (b[j + 1] - b[j])) * Math.min(1, i / 60, (n - i) / (n * 0.26));
          }
        });
      };
      const origin = nextT - step * beat / 4 - ac.currentTime;
      const intro = big ? texture('cloth', 1.3, 38, 0.24, 0.11) : texture('paper', 0.93, 205, 0.063, 0.81, true);
      put(0, intro, big ? 0.066 : 0.042);
      // Start the cloth or paper while the individual voices are being built.
      const opening = ac.createBuffer(2, intro[0].length, rate);
      channels.forEach((a, i) => opening.copyToChannel(a.subarray(0, opening.length), i));
      yield opening;
      if (big) {
        const hands = texture('hands', 0.19, 52, 0.071, 0.86), grid = t => origin + Math.round((t - origin) / beat) * beat;
        const feet = texture('feet', 0.26, 38, 0.135, 0.055);
        const drum = grain('drum', 0.45, a => {
          for (let i = 0; i < a.length; i++) {
            const t = i / rate;
            a[i] = Math.sin(6.283 * (62 * t + 1.8 * (1 - Math.exp(-32 * t)))) * Math.exp(-10 * t);
          }
        });
        put(6.6, intro, 0.054, 1.31);
        yield;
        const first = grid(1.3), unit = punk ? beat : beat / 2;
        const tune = [[0, 0], [3, 7], [4.5, 5], [6, 3], [9, -2], [11, punk ? 0 : 5]];
        if (!punk) tune.push([13, 0]);
        yield* section(channels, first, 5.05, tune.map(([i, note]) => [i * unit, hz(52 + root + note)]), 0.079, 24);
        for (const i of [-2, 0, 3, 4.5, 8, 11, 13.5]) {
          const at = first + i * unit;
          put(at, drum, i === 4.5 || i === 13.5 ? 0.041 : 0.078); put(at - 0.056, feet, 0.052);
        }
        for (const i of [1.5, 2, 5.5, 7, 9.5, 10, 12, 14]) put(first + i * unit - 0.045, hands, 0.046, 0.89 + rnd() * 0.24);
        yield* section(channels, 5.5, 2.1, null, 0.08, 24);
        yield;
        put(5.86, texture('rush', 1.5, 63, 0.21, 0.36), 0.034);
      } else {
        put(2.7, intro, 0.045, 0.87); put(5.2, intro, 0.029, 1.38);
        // Cheers and applause swell as the word stands, and again, larger, as the colours turn.
        const claps = texture('claps', 1.5, 330, 0.034, 0.9), rush = texture('rush', 1.5, 63, 0.21, 0.36);
        yield;
        yield* section(channels, 0.55, 2.3, null, 0.05, 20);
        yield* section(channels, 2.75, 3.1, null, 0.075, 30);
        for (const [at, level] of [[0.7, 0.014], [1.5, 0.018], [2.3, 0.017], [3, 0.03], [3.75, 0.03], [4.45, 0.018]]) { put(at, claps, level, 0.9 + rnd() * 0.2); yield; }
        for (const [at, level] of [[0.6, 0.016], [2.8, 0.03], [3.7, 0.026]]) put(at, rush, level, 0.9);
        yield;
        for (const [at, length, top] of [[1.15, 0.42, 2350], [3.1, 0.5, 2620], [3.85, 0.36, 2180]]) whistle(channels, at + rnd() * 0.2, length, top, 0.15 + rnd() * 0.7, 0.016);
      }
      yield;
      // Distant terraces and three increasingly dark returns from across the ramp.
      const wash = texture('wash', 1.62, 53, 0.23, 0.24);
      yield;
      for (let t = 0.2; t < duration; t += 1.08) { put(t, wash, 0.012, 0.85 + rnd() * 0.3); yield; }
      for (const [lag, level, cutoff] of [[0.043, 0.26, 0.63], [0.092, 0.19, 0.41], [0.157, 0.13, 0.26]]) {
        for (let side = 0; side < 2; side++) {
          const a = channels[side], b = channels[1 - side], delay = Math.round((lag + side * 0.009) * rate);
          let low = 0;
          for (let i = delay; i < a.length; i++) { low += cutoff * (b[i - delay] - low); a[i] += level * low; }
          yield;
        }
      }
      for (const a of channels) for (let i = 0; i < 5800; i++) a[a.length - i - 1] *= i / 5800;
      return buffer;
    }
    // Yield to gameplay between small batches. Keep at most one pending render.
    let pending = null;
    function startShow(big, rankKey) {
      stopShow();
      const job = stand(big, rankKey), { port1, port2 } = new MessageChannel();
      const cancel = () => { port1.close(); port2.close(); pending = null; };
      pending = cancel;
      show = { buffer: job.next().value, offset: 0, kind: big ? 'flag' : 'cards', paused: false };
      playShow();
      port1.onmessage = () => {
        if (pending !== cancel) return;
        const until = performance.now() + 2;
        do {
          const result = job.next();
          if (result.done) {
            pending(); fadeShow(); show.buffer = result.value;
            if (!show.paused) playShow();
            return;
          }
        } while (performance.now() < until);
        port2.postMessage(0);
      };
      port2.postMessage(0);
    }
    function stopShow() { if (pending) pending(); fadeShow(); show = null; }
    let show = null;
    function fadeShow() {
      if (!show || !show.source) return;
      const t = ac.currentTime;
      show.offset = Math.max(0, t - show.start);
      show.bus.gain.cancelScheduledValues(t); show.bus.gain.setTargetAtTime(0, t, 0.005); show.source.stop(t + 0.03);
      show.source = null;
      N.duck.gain.cancelScheduledValues(t); N.duck.gain.setTargetAtTime(1, t, 0.06);
    }
    function playShow() {
      if (!show || show.source) return;
      const { buffer, offset } = show;
      if (offset >= buffer.duration) { if (!pending) show = null; return; }
      const t = ac.currentTime, bus = gain(0, N.sfx), source = ac.createBufferSource();
      Object.assign(show, { bus, source, start: t - offset });
      source.buffer = buffer; source.connect(bus); bus.gain.setTargetAtTime(1, t, 0.005);
      source.onended = () => { source.disconnect(); bus.disconnect(); if (!pending && show && show.source === source) show = null; };
      source.start(t, offset);
      if (vol.sfx) duck(0.58, buffer.duration - offset, 0.95);
    }
    function duck(d = 0.35, len = 0.5, release = 0.12) {
      if (!ac) return;
      const g = N.duck.gain, t = ac.currentTime;
      g.cancelScheduledValues(t); g.setTargetAtTime(d, t, 0.01); g.setTargetAtTime(1, t + len, release);
    }

    const FX = {
      grind: (t, o) => { burst(t, 'bandpass', 2900, 2, 0.12, 0.9, 1.4); thump(t, 240, 110, 0.09, 0.8); if (o.grade === 'perfekt') chimes(t + 0.02, 71); }, stall: t => { burst(t, 'bandpass', 1500, 1.4, 0.07, 0.8, 1.2); thump(t, 170, 90, 0.1, 0.9); },
      exit: (t, o) => { burst(t, 'bandpass', 1200, 1.2, 0.08, 0.5, 1.1); if (o.grade === 'perfekt') chimes(t, 76); else if (o.grade === 'wacklig') blip(t, 'triangle', 240, 0.2, 0.2, 170); }, popout: t => { burst(t, 'bandpass', 1900, 1.1, 0.06, 0.9, 1.4); thump(t, 210, 70, 0.1, 0.8); }, early: t => blip(t, 'triangle', 260, 0.09, 0.16, 190),
      pump: (t, o) => { const p = o.grade === 'perfekt', g = o.grade === 'gut'; burst(t, 'bandpass', p ? 520 : 380, 0.8, p ? 0.22 : 0.14, o.grade === 'auto' ? 0.25 : 0.55, 0.7, p ? 1500 : 700); if (o.grade !== 'auto') thump(t, 120, 55, 0.12, 0.6); if (p) { const n = Math.min(12, o.streak || 1); chimes(t, 64 + n * 2); } else if (g) blip(t, 'triangle', 520, 0.09, 0.25, 780); },
      launch: t => burst(t, 'bandpass', 700, 0.8, 0.28, 0.28, 0.9, 1900), start: (t, o) => burst(t, 'bandpass', o.what === 'kick' ? 2600 : 1100, 1.4, o.what === 'grab' ? 0.06 : 0.16, 0.3, 1, o.what === 'grab' ? 500 : 2400), trick: (t, o) => { const n = Math.min(14, o.n || 1); blip(t, 'square', hz(64 + [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29, 31][n - 1]), 0.09, 0.13); },
      promote: t => { crashFx(t); cheer(t, 1.8, 0.72); chimes(t + 0.15, 72); },
      choreo: (t, { big, rankKey = key }) => startShow(big, rankKey),
      land: (t, o) => { thump(t, 130, 48, 0.13, 0.75); burst(t, 'bandpass', 900, 0.9, 0.09, 0.6, 0.8); const n = o.n || 0; if (o.grade === 'wacklig') blip(t, 'triangle', 240, 0.2, 0.2, 170); else if (n) { for (let i = 0; i < Math.min(4, n); i++) blip(t + i * 0.055, 'triangle', hz(67 + [0, 4, 7, 12][i]), 0.13, 0.26); if (n > 2) cheer(t + 0.05, 0.9 + n * 0.12, Math.min(0.8, 0.25 + n * 0.08)); } },
      bail: t => { for (let i = 0; i < 4; i++) { thump(t + i * 0.12, 150 - i * 16, 40, 0.13, 0.9 - i * 0.16); burst(t + i * 0.12, 'bandpass', 800, 0.9, 0.09, 0.6 - i * 0.1, 0.6); } cheer(t + 0.1, 1.0, 0.45, -1); }, plant: t => { burst(t, 'bandpass', 2400, 1, 0.05, 0.5, 1.3); thump(t, 160, 80, 0.08, 0.5); },
      hurry: t => { for (let i = 0; i < 3; i++) blip(t + i * 0.13, 'square', 880, 0.08, 0.2); }, tickdown: t => blip(t, 'square', 660, 0.05, 0.14), last: t => { blip(t, 'square', 330, 0.7, 0.22, 325); blip(t, 'square', 247, 0.7, 0.2, 243); cheer(t, 1.4, 0.4); }, end: t => { cheer(t, 2.4, 0.8); }, ui: t => blip(t, 'triangle', 620, 0.05, 0.2, 760), go: t => { crashFx(t); }, calm: () => {},
    };
    const chimes = (t, m) => { for (const [i, iv] of [0, 7, 12].entries()) blip(t + i * 0.04, 'triangle', hz(m + iv), 0.22, 0.2); }, crashFx = t => { burst(t, 'highpass', 3000, 0.5, 0.9, 0.5, 1.2); thump(t, 160, 40, 0.3, 0.9); };
    const GAP = { start: 0.04, trick: 0.04 };

    return {
      get context() { return ac; }, get track() { return playing; }, get title() { return playing ? TRACKS[playing].title : ''; }, TRACKS, FX,
      unlock() { if (!ac) { boot(); if (wantTrack) this.play(wantTrack); if (!makeContext) setInterval(pump, 40); } if (ac.state === 'suspended' && !makeContext) ac.resume(); },
      volume(v) { Object.assign(vol, v); if (ac) { N.music.gain.setTargetAtTime(vol.music, ac.currentTime, 0.03); N.sfx.gain.setTargetAtTime(vol.sfx, ac.currentTime, 0.03); } }, mute(m) { muted = m; if (ac) N.out.gain.setTargetAtTime(m ? 0 : 0.85, ac.currentTime, 0.02); }, get muted() { return muted; },
      play(track) { wantTrack = track; if (!ac || playing === track) return; playing = track; step = 0; nextT = ac.currentTime + 0.06; key = 0; frenzy = false; }, stop() { wantTrack = playing = null; }, pump,
      /** The run gets a semitone higher with each rank and doubles its lead during long lines. */
      mood(o) { key = Math.min(5, (o.level || 1) - 1); frenzy = !!o.frenzy; }, muffle(on) { if (ac) N.muffle.frequency.setTargetAtTime(on ? 420 : 19000, ac.currentTime, 0.07); }, duck,
      stopShow, pauseShow(on) { if (!show) return; show.paused = on; if (on) fadeShow(); else playShow(); },
      get showSound() { return show && show.source ? show.kind : ''; },
      frame(o) { if (!ac) return; const t = ac.currentTime, set = (p, v, k = 0.05) => p.setTargetAtTime(v, t, k); set(N.rollG.gain, o.ramp ? clamp(o.speed / 16, 0, 1) * 0.55 : 0, 0.03); set(N.rollF.frequency, 180 + o.speed * 42); set(N.grindG.gain, o.grind ? 0.28 + clamp(o.grind / 5, 0, 1) * 0.5 : 0, 0.015); set(N.grindF.frequency, 1500 + (o.grind || 0) * 420, 0.03); set(N.windG.gain, o.air ? clamp(o.speed / 18, 0, 1) * 0.22 : 0); set(N.windF.frequency, 500 + o.speed * 95); set(N.crowdG.gain, o.on ? 0.1 + clamp(o.hype, 0, 1) * 0.5 : 0, 0.25); },
      fx(name, o = {}) { if (!ac || !FX[name]) return; const t = ac.currentTime + 0.002; if (t - (last[name] || -9) < (GAP[name] || 0)) return; last[name] = t;
        if (show && show.source && ['pump', 'grind', 'exit', 'hurry', 'tickdown'].includes(name)) {
          const g = show.bus.gain;
          g.cancelScheduledValues(t); g.setTargetAtTime(0.42, t, 0.008); g.setTargetAtTime(1, t + (name === 'hurry' ? 0.35 : 0.13), 0.09);
        }
        FX[name](t, o);
      },
    };
  }
  return { create, TRACKS };
})();
