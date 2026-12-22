/* Sound: everything is synthesised at run time. Two original tracks (menu strut, surf punk for the run)
   on a step sequencer, a crowd that follows the hype, wheels and wind that follow the rider, one-shots. */
const SturzAudio = (() => {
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
      N.rollG = gain(0, N.sfx); N.rollF = filter('bandpass', 320, 0.8, N.rollG); loop(0.5, N.rollF); N.windG = gain(0, N.sfx); N.windF = filter('bandpass', 900, 0.7, N.windG); loop(0.8, N.windF);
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
    const haha = (t, v = 0.7) => { for (let i = 0; i < 5; i++) voice(t + i * 0.13, 92 - i * 7, 70 - i * 6, 0.11, v, [[560, 4, 1], [980, 5, 0.7], [160, 2, 0.8]]); };
    const FX = {
      pop: (t, o) => { const p = o.grade === 'perfekt', g = o.grade === 'gut'; burst(t, 'bandpass', 1900, 1.1, 0.06, 0.9, 1.4); thump(t, 210, 70, 0.1, 0.8); if (p) { const n = Math.min(12, o.streak || 1); chimes(t, 64 + n * 2); } else if (g) blip(t, 'triangle', 520, 0.09, 0.25, 780); },
      launch: t => burst(t, 'bandpass', 700, 0.8, 0.28, 0.28, 0.9, 1900), start: (t, o) => burst(t, 'bandpass', o.what === 'kick' ? 2600 : 1100, 1.4, o.what === 'grab' ? 0.06 : 0.16, 0.3, 1, o.what === 'grab' ? 500 : 2400), trick: (t, o) => { const n = Math.min(14, o.n || 1); blip(t, 'square', hz(64 + [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29, 31][n - 1]), 0.09, 0.13); },
      collect: (t, o) => { const m = 72 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(10, o.chain || 0)]; blip(t, 'triangle', hz(m), 0.12, 0.3); blip(t + 0.035, 'triangle', hz(m + 12), 0.1, 0.16); if (o.kind === 'gold') { chimes(t, 76); } if (o.kind !== 'kern') burst(t, 'bandpass', 900, 1.6, 0.06, 0.4, 0.8); },
      ram: (t, o) => { const k = o.dmg >= 4 ? 1.25 : o.dmg >= 2 ? 1 : 0.75; thump(t, 170, 34, 0.34 * k, 1.1 * k); burst(t, 'lowpass', 2600, 0.7, 0.2 * k, 1.0 * k, 0.7, 260); burst(t + 0.02, 'bandpass', 420, 1.5, 0.22, 0.7, 0.5, 160); voice(t + 0.05, 130, 66, 0.26, 0.6, [[620, 4, 1], [1080, 5, 0.6]]); clank(t, 1.0); },
      boing: t => { thump(t, 120, 60, 0.16, 0.8); clank(t, 0.8); haha(t + 0.2, 0.6); }, klonk: t => { clank(t, 1.5); blip(t, 'square', 214, 0.3, 0.22, 190); blip(t, 'triangle', 1170, 0.5, 0.25, 1150); }, helm: t => { clank(t, 1.6); burst(t, 'highpass', 2400, 0.7, 0.35, 0.8, 1.2); thump(t, 200, 50, 0.3, 1); },
      dive: t => blip(t, 'sawtooth', 900, 0.4, 0.14, 160), slam: t => { thump(t, 120, 26, 0.5, 1.3); burst(t, 'lowpass', 1500, 0.6, 0.4, 1.1, 0.5, 120); }, turbo: t => { burst(t, 'bandpass', 500, 0.9, 0.4, 0.7, 1, 3200); blip(t, 'sawtooth', 110, 0.34, 0.2, 440); },
      super: t => { blip(t, 'sawtooth', 82, 0.75, 0.4, 660); blip(t, 'square', 41, 0.75, 0.25, 330); burst(t, 'bandpass', 300, 0.8, 0.75, 0.8, 1, 5200); }, sturz: t => { thump(t, 260, 20, 0.95, 1.5); burst(t, 'lowpass', 5200, 0.5, 0.9, 1.4, 0.7, 90); clank(t, 1.4); }, blast: t => { thump(t, 130, 28, 0.4, 0.9); burst(t, 'lowpass', 2400, 0.6, 0.36, 0.8, 0.6, 140); },
      ko: t => { voice(t, 210, 38, 1.2, 1, [[640, 4, 1], [1050, 5, 0.7], [220, 2, 0.7]]); for (let i = 0; i < 9; i++) burst(t + 0.05 + i * 0.045, 'bandpass', 500 + Math.random() * 900, 2, 0.07, 0.6, 0.8); cheer(t + 0.12, 2.6, 0.9); chimes(t + 0.35, 69); },
      enter: t => { for (let i = 0; i < 7; i++) clank(t + i * 0.09, 0.5 + i * 0.07); thump(t + 0.62, 90, 30, 0.6, 1); haha(t + 0.8, 0.7); }, laugh: t => haha(t, 0.55), charge: t => voice(t, 58, 120, 0.7, 0.55, [[380, 3, 1], [900, 5, 0.5]]), spit: t => { burst(t, 'bandpass', 700, 1.2, 0.14, 0.9, 0.8, 1900); thump(t, 190, 80, 0.12, 0.6); }, reflect: t => { blip(t, 'square', 520, 0.1, 0.25, 1300); burst(t, 'bandpass', 2400, 1.5, 0.08, 0.6); }, hurt: t => { thump(t, 140, 60, 0.18, 0.8); blip(t, 'sawtooth', 300, 0.24, 0.24, 110); }, fizz: t => burst(t, 'bandpass', 420, 1.4, 0.09, 0.25, 0.5),
      land: (t, o) => { thump(t, 130, 48, 0.13, 0.75); burst(t, 'bandpass', 900, 0.9, 0.09, 0.6, 0.8); const n = o.n || 0; if (o.grade === 'wacklig') blip(t, 'triangle', 240, 0.2, 0.2, 170); else if (n) { for (let i = 0; i < Math.min(4, n); i++) blip(t + i * 0.055, 'triangle', hz(67 + [0, 4, 7, 12][i]), 0.13, 0.26); if (n > 2) cheer(t + 0.05, 0.9 + n * 0.12, Math.min(0.8, 0.25 + n * 0.08)); } },
      bail: t => { for (let i = 0; i < 4; i++) { thump(t + i * 0.12, 150 - i * 16, 40, 0.13, 0.9 - i * 0.16); burst(t + i * 0.12, 'bandpass', 800, 0.9, 0.09, 0.6 - i * 0.1, 0.6); } cheer(t + 0.1, 1.0, 0.45, -1); }, plant: t => { burst(t, 'bandpass', 2400, 1, 0.05, 0.5, 1.3); thump(t, 160, 80, 0.08, 0.5); }, catapult: (t, o) => { blip(t, 'sawtooth', 160, 0.26, o.green ? 0.24 : 0.12, 520); burst(t, 'bandpass', 700, 0.9, 0.24, 0.5, 1, 2600); },
      dose: t => { burst(t, 'highpass', 3000, 0.7, 0.5, 0.8, 1.4); blip(t, 'triangle', 300, 0.3, 0.3, 1300); }, full: t => { chimes(t, 71); chimes(t + 0.12, 76); }, wave: t => { chimes(t, 74); cheer(t, 0.9, 0.35); }, hurry: t => { for (let i = 0; i < 3; i++) blip(t + i * 0.13, 'square', 880, 0.08, 0.2); }, tickdown: t => blip(t, 'square', 660, 0.05, 0.14), last: t => { blip(t, 'square', 330, 0.7, 0.22, 325); blip(t, 'square', 247, 0.7, 0.2, 243); cheer(t, 1.4, 0.4); }, end: t => { cheer(t, 2.4, 0.8); }, ui: t => blip(t, 'triangle', 620, 0.05, 0.2, 760), go: t => { crashFx(t); }, calm: () => {},
    };
    const chimes = (t, m) => { for (const [i, iv] of [0, 7, 12].entries()) blip(t + i * 0.04, 'triangle', hz(m + iv), 0.22, 0.2); }, clank = (t, v) => { for (const f of [523, 811, 1377, 2093]) blip(t, 'square', f * (0.97 + Math.random() * 0.06), 0.1 + 60 / f, 0.055 * v); burst(t, 'highpass', 3600, 0.8, 0.07, 0.35 * v, 1.3); }, crashFx = t => { burst(t, 'highpass', 3000, 0.5, 0.9, 0.5, 1.2); thump(t, 160, 40, 0.3, 0.9); };
    const GAP = { collect: 0.03, start: 0.04, trick: 0.04, fizz: 0.12, blast: 0.08, spit: 0.08 };

    return {
      get context() { return ac; }, get track() { return playing; }, get title() { return playing ? TRACKS[playing].title : ''; }, TRACKS, FX,
      unlock() { if (!ac) { boot(); if (wantTrack) this.play(wantTrack); if (!makeContext) setInterval(pump, 40); } if (ac.state === 'suspended' && !makeContext) ac.resume(); },
      volume(v) { Object.assign(vol, v); if (ac) { N.music.gain.setTargetAtTime(vol.music, ac.currentTime, 0.03); N.sfx.gain.setTargetAtTime(vol.sfx, ac.currentTime, 0.03); } }, mute(m) { muted = m; if (ac) N.out.gain.setTargetAtTime(m ? 0 : 0.85, ac.currentTime, 0.02); }, get muted() { return muted; },
      play(track) { wantTrack = track; if (!ac || playing === track) return; playing = track; step = 0; nextT = ac.currentTime + 0.06; key = 0; frenzy = false; }, stop() { wantTrack = playing = null; }, pump,
      /** The run gets a semitone higher with every king and doubles its lead while the seeds rain. */
      mood(o) { key = Math.min(5, (o.level || 1) - 1); frenzy = !!o.frenzy; }, muffle(on) { if (ac) N.muffle.frequency.setTargetAtTime(on ? 420 : 19000, ac.currentTime, 0.07); }, duck(d = 0.35, len = 0.5) { if (!ac) return; const g = N.duck.gain, t = ac.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(d, t, 0.01); g.setTargetAtTime(1, t + len, 0.12); },
      frame(o) { if (!ac) return; const t = ac.currentTime, set = (p, v, k = 0.05) => p.setTargetAtTime(v, t, k); set(N.rollG.gain, o.ramp ? clamp(o.speed / 16, 0, 1) * 0.55 : 0, 0.03); set(N.rollF.frequency, 180 + o.speed * 42); set(N.windG.gain, o.air ? clamp(o.speed / 18, 0, 1) * 0.22 : 0); set(N.windF.frequency, 500 + o.speed * 95); set(N.crowdG.gain, o.on ? 0.1 + clamp(o.hype, 0, 1) * 0.5 : 0, 0.25); },
      fx(name, o = {}) { if (!ac || !FX[name]) return; const t = ac.currentTime + 0.002; if (t - (last[name] || -9) < (GAP[name] || 0)) return; last[name] = t; FX[name](t, o); },
    };
  }
  return { create, TRACKS };
})();
