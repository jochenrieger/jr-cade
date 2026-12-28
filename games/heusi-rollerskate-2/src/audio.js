(function(root){
'use strict';
const RS2 = root.RS2 = root.RS2 || {};

// Everything audible is synthesised here. The module only consumes sim state and events.
const LOOKAHEAD = 0.12, TICK_MS = 25;
const MAX_VOICES = 76, MAX_MUSIC_VOICES = 56;
const LP_OPEN = 19000, HP_OPEN = 20;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : (d || 0);

/* ---------- score: 'run' (128 BPM, D minor, 16 bars: A A' B A'') ---------- */
const CH = {
  Dm: { r: 38, c: [62, 65, 69, 72] },
  Bb: { r: 34, c: [58, 62, 65, 69] },
  C:  { r: 36, c: [58, 60, 64, 67] },
  A7: { r: 33, c: [57, 61, 64, 67] },
  Gm: { r: 31, c: [58, 62, 65, 67] },
  F:  { r: 41, c: [57, 60, 65, 69] }
};
const RUN_CHORDS = ['Dm','Dm','Bb','C',  'Dm','Dm','Bb','A7',  'Gm','C','F','Bb',  'Dm','F','Bb','A7'];
// Hook notes: [step, midi, length in 16ths]
const H1 = [[0,74,2],[3,74,2],[6,77,2],[8,79,2],[10,77,1],[12,74,2],[15,72,1]];
const H2 = [[0,74,3],[6,69,2],[8,72,2],[10,74,5]];
const H3 = [[0,74,2],[3,74,2],[6,77,2],[8,79,2],[10,81,2],[12,77,2],[14,74,2]];
const HOOK = [
  H1, H2, H3, [[0,76,3],[3,76,2],[6,79,2],[8,76,2],[10,72,4]],
  H1, H2, H3, [[0,73,3],[3,76,3],[6,79,2],[8,81,3],[11,79,1],[12,76,2],[14,73,2]],
  [[0,82,6],[6,81,2],[8,79,4],[12,74,4]],
  [[0,79,6],[6,76,2],[8,72,3],[11,76,1],[12,79,4]],
  [[0,81,6],[6,79,2],[8,77,4],[12,72,4]],
  [[0,77,3],[3,79,3],[6,81,2],[8,82,4],[12,84,2],[14,82,2]],
  H1, [[0,77,2],[3,77,2],[6,81,2],[8,84,2],[10,81,2],[12,77,4]],
  H3, [[0,81,3],[3,79,3],[6,76,2],[8,73,2],[10,76,2],[12,81,4]]
];
// Bass riffs: [step, semitones above root, length, accent]
const BASS_A = [[0,0,2,1],[3,0,1,.7],[4,0,1,.6],[6,12,1,1],[7,0,1,.7],[10,10,1,.9],[11,12,2,1],[14,7,1,.8],[15,10,1,.7]];
const BASS_A2 = [[0,0,2,1],[3,0,1,.7],[6,12,1,1],[7,0,1,.6],[8,0,1,.8],[10,0,1,.7],[11,3,1,.9],[12,5,1,1],[13,7,1,.9],[14,10,2,1]];
const BASS_M = [[0,0,2,1],[3,0,1,.7],[4,0,1,.6],[6,12,1,1],[7,0,1,.7],[10,7,1,.9],[11,12,2,1],[14,7,1,.8]];
const BASS_B = [[0,0,3,1],[3,0,2,.8],[6,12,2,1],[8,0,1,.7],[10,0,2,.9],[12,7,2,.9],[14,12,1,1],[15,0,1,.7]];
// turnaround over A7: C#2 leads back into D2 (semitones above A1)
const BASS_T = [[0,0,2,1],[3,0,1,.7],[4,0,1,.6],[6,12,1,1],[7,0,1,.7],[8,0,1,.8],[10,7,1,.9],[11,10,1,.9],[12,12,2,1],[14,4,2,1]];
// Clav: [step, fragment, length in s, accent]; two-note fragments per chord
const CLAV_A = [[2,0,.045,.48],[5,1,.09,.9],[7,0,.045,.58],[9,1,.045,.42],[14,0,.09,1]];
const CLAV_B = [[2,1,.065,.72],[5,0,.04,.44],[7,1,.045,.55],[9,0,.08,.92],[14,1,.075,.8]];
const CLAV_CH = {
  Dm: [[62,65],[65,69]], Bb: [[58,62],[62,65]], C: [[58,64],[60,64]],
  A7: [[57,61],[61,67]], Gm: [[58,62],[62,67]], F: [[57,60],[60,65]]
};
// Breakdown climb, last half bar of every second cycle: [step, midi, length, accent]
const CLIMB = [[8,74,2,.95],[10,77,1,.72],[11,79,1,.8],[12,81,1,1],[13,84,1,.84],[14,86,1.75,1]];
const ARP = [0,1,2,3, 4,2,3,1, 4,5,3,4, 2,3,1,2];

/* ---------- score: 'menu' (96 BPM shop groove, 8 bars) ---------- */
const MENU = [
  { r: 38, c: [60,64,65,69] }, { r: 33, c: [60,64,67,69] }, { r: 34, c: [57,60,62,65] }, { r: 36, c: [58,62,64,67] },
  { r: 38, c: [60,64,65,69] }, { r: 41, c: [57,60,64,67] }, { r: 31, c: [58,62,65,69] }, { r: 33, c: [55,61,65,69] }
];
const MENU_LEAD = [ // the run hook, half asleep on the workbench
  [], [], [], [[8,72,3],[12,74,4]],
  [[0,74,4],[6,77,2],[8,79,3],[12,77,4]], [[0,76,4],[6,72,2],[8,69,6]],
  [[0,74,4],[6,77,2],[8,82,3],[12,81,4]], [[0,77,3],[4,76,3],[8,73,6]]
];

function create() {
  const AC = root.AudioContext || root.webkitAudioContext;
  const doc = root.document;
  let ctx = null, N = null, timer = null, unlockedAt = -1e9;
  let vols = { music: .8, fx: .9 }, muted = false;
  let kind = 'off', wanted = 'off', step = 0, nextT = 0, pausedRun = false, menuHold = 0;
  let S = null, lastUpdate = -1;
  let bassOn = false, urgent = false, trans = 0, avgSpeed = 0, bailAt = -10, lastMult = 1, airTricks = 0, slowmo = false, slowOffAt = -10;
  const live = new Set(), targets = new WeakMap();
  const clock = () => (root.performance ? root.performance.now() : Date.now());

  /* ---------- plumbing ---------- */
  function glide(param, v, tau) {
    const old = targets.get(param);
    if (old !== undefined && Math.abs(old - v) <= Math.abs(old) * .004 + 1e-5) return;
    targets.set(param, v);
    param.setTargetAtTime(v, ctx.currentTime, tau);
  }
  function gain(v, out) { const g = ctx.createGain(); g.gain.value = v; if (out) g.connect(out); return g; }
  function filter(type, f, q, out) {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (out) b.connect(out); return b;
  }
  function noiseBuffer(pink) {
    const sr = ctx.sampleRate, n = sr * 3 | 0, x = sr * .1 | 0, raw = new Float32Array(n + x);
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < n + x; i++) {
      const w = Math.random() * 2 - 1;
      if (pink) {
        a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913;
        raw[i] = (a + b + c + w * .1848) * .22;
      } else raw[i] = w * .7;
    }
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { // crossfade the seam so the loop never ticks
      if (i < x) { const k = i / x; d[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); } else d[i] = raw[i];
    }
    return buf;
  }
  function verb(out, secs) {
    const sr = ctx.sampleRate, n = sr * secs | 0, buf = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) { const k = 1 - i / n; lp += ((Math.random() * 2 - 1) - lp) * (.25 + .5 * k); d[i] = lp * k * k * k; }
    }
    const c = ctx.createConvolver(); c.buffer = buf; c.connect(out); return c;
  }
  function loop(buf, out) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(out); s.start(0, Math.random() * 2.5); return s;
  }
  function osc(type, f, out) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(out); o.start(); return o; }

  function build() {
    N = {};
    N.analyser = ctx.createAnalyser(); N.analyser.fftSize = 2048; N.analyser.connect(ctx.destination);
    N.mute = gain(0, N.analyser);
    const lim = N.lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = .003; lim.release.value = .16;
    lim.connect(N.mute);
    N.musicVol = gain(0, lim); N.fxVol = gain(0, lim);

    // music: tracks -> slam -> highpass -> lowpass -> level -> volume
    N.level = gain(.8, N.musicVol);
    N.lp = filter('lowpass', LP_OPEN, .6, N.level);
    N.hp = filter('highpass', HP_OPEN, .8, N.lp);
    N.slam = gain(1, N.hp);
    N.sting = gain(.8, N.musicVol);           // endings bypass the filter and the track gates
    N.runGate = gain(0, N.slam); N.menuGate = gain(0, N.slam);
    N.drums = gain(1.1, N.runGate);
    N.duck = gain(1, N.runGate); N.duckStab = gain(1, N.runGate); N.duckHook = gain(1, N.runGate);
    N.bass = gain(0, N.duck); N.hook = gain(.2, N.duckHook); N.stab = gain(0, N.duckStab); N.clav = gain(0, N.duckStab); N.arp = gain(0, N.duck);
    N.mverb = verb(gain(.35, N.slam), 1.3);
    N.fverb = verb(gain(.4, N.fxVol), 1.6);
    N.stingVerb = verb(gain(.4, N.sting), 1.6);
    // dotted-eighth echo, stays inside the run gate
    N.echo = ctx.createDelay(1); N.echo.delayTime.value = 60 / 128 * .75;
    const fb = gain(.24), tone = filter('lowpass', 3200, .5);
    N.echo.connect(tone); tone.connect(fb); fb.connect(N.echo); tone.connect(gain(.3, N.duckStab));

    // tape speed in cents, added to every music oscillator
    if (ctx.createConstantSource) { N.bend = ctx.createConstantSource(); N.bend.offset.value = 0; N.bend.start(); }

    // shimmer pad above the lip: Dsus9, fits every chord of the track
    N.pad = gain(0, N.musicVol);
    N.slowRise = gain(0, N.musicVol);         // slow-motion riser, stays clear of the closing filter
    const pv = gain(1, N.pad); N.pad.connect(N.stingVerb);
    [[74,.3,.31],[81,.26,.43],[86,.17,.57],[88,.15,.71],[93,.08,.9]].forEach(([m, g, r], i) => {
      const v = gain(g, pv); osc('triangle', mtof(m) * (1 + (i % 2 ? .0018 : -.0018)), v);
      osc('sine', r * 5, gain(g * .4, v.gain));
    });

    N.white = noiseBuffer(false); N.pink = noiseBuffer(true);
    // continuous sounds, silent until update() feeds them
    N.rollG = gain(0, N.fxVol); N.rollF = filter('bandpass', 300, .7, N.rollG); loop(N.pink, N.rollF);
    N.roarG = gain(0, N.fxVol); N.roarF = filter('lowpass', 120, 1.2, N.roarG); loop(N.pink, N.roarF);
    N.windG = gain(0, N.fxVol); N.windF = filter('bandpass', 600, 1.1, N.windG); loop(N.pink, N.windF);
    N.scrubG = gain(0, N.fxVol); N.scrubF = filter('bandpass', 1900, 1.6, N.scrubG); loop(N.white, N.scrubF);
    N.grindG = gain(0, N.fxVol);
    const flut = gain(.6, N.grindG); osc('triangle', 23, gain(.28, flut.gain)); osc('sine', 7.3, gain(.12, flut.gain));
    loop(N.white, filter('highpass', 2200, .7, filter('lowpass', 4800, .7, gain(.5, flut))));
    const ring = gain(0, filter('bandpass', 1500, .8, gain(.4, flut)));
    N.grindO = osc('square', 311, ring); osc('square', 187, ring.gain);
    applyVolumes(.03);
  }
  function applyVolumes(tau) {
    glide(N.musicVol.gain, vols.music * vols.music * .62, tau);
    glide(N.fxVol.gain, vols.fx * vols.fx * .84, tau);
    glide(N.mute.gain, muted ? 0 : .9, tau);
  }

  /* ---------- voices ---------- */
  function claim(music) { return live.size < (music ? MAX_MUSIC_VOICES : MAX_VOICES); }
  function envelope(p, o) {
    const a = o.a || .003, d = o.d, t = o.t;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(o.g, t + a);
    if (o.rel) { p.setValueAtTime(o.g, Math.max(t + a, t + d - o.rel)); p.linearRampToValueAtTime(0, Math.max(t + a, t + d - o.rel) + o.rel); return Math.max(t + d, t + a + o.rel); }
    p.exponentialRampToValueAtTime(Math.max(1e-5, o.g * .001), t + a + d);
    p.linearRampToValueAtTime(0, t + a + d + .008);
    return t + a + d + .008;
  }
  function finishVoice(o, srcs, head, end) {
    const nodes = srcs.concat(head), vca = ctx.createGain();
    const stop = envelope(vca.gain, o);
    head[head.length - 1].connect(vca); nodes.push(vca);
    let last = vca;
    if (o.pan && ctx.createStereoPanner) { last = ctx.createStereoPanner(); last.pan.value = o.pan; vca.connect(last); nodes.push(last); }
    last.connect(o.out);
    if (o.send) { const s = gain(o.sendG || .3, o.send); last.connect(s); nodes.push(s); }
    const voice = {}; live.add(voice);
    srcs[0].onended = () => {
      live.delete(voice);
      for (const n of nodes) {
        if (n._bent) { try { N.bend.disconnect(n.detune); } catch (e) { /* already gone */ } }
        n.disconnect();
      }
    };
    srcs.forEach(s => s.stop((end || stop) + .01));
  }
  function shape(o, nodeIn) { // o.flt = [type, q, [dt, freq], ...]
    if (!o.flt) return [nodeIn];
    const [type, q, ...pts] = o.flt, f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(pts[0][1], o.t);
    for (let i = 1; i < pts.length; i++) f.frequency.exponentialRampToValueAtTime(pts[i][1], o.t + pts[i][0]);
    nodeIn.connect(f); return [nodeIn, f];
  }
  // o: t, f (Hz or list), type, dt (detune list), to/toT (pitch glide), g, a, d, rel, flt, vib, out, pan, send, music
  function tone(o) {
    if (!claim(o.music)) return;
    const mix = ctx.createGain(), srcs = [], extra = [], fs = [].concat(o.f), dts = o.dt || [0];
    mix.gain.value = 1 / Math.sqrt(fs.length * dts.length);
    fs.forEach(f => dts.forEach(dt => {
      const s = ctx.createOscillator(); s.type = o.type || 'sine'; s.detune.value = dt;
      s.frequency.setValueAtTime(f, o.t);
      if (o.to) s.frequency.exponentialRampToValueAtTime(o.to * f / fs[0], o.t + (o.toT || o.d));
      if (o.music && N.bend) { N.bend.connect(s.detune); s._bent = true; }
      if (o.vib) {
        const l = ctx.createOscillator(), lg = gain(o.vib[1], s.detune);
        l.frequency.value = o.vib[0]; l.connect(lg); l.start(o.t); srcs.push(l); extra.push(lg);
      }
      s.connect(mix); s.start(o.t); srcs.push(s);
    }));
    finishVoice(o, srcs, extra.concat(shape(o, mix)));
  }
  function hiss(o) {
    if (!claim(o.music)) return;
    const s = ctx.createBufferSource(), mix = ctx.createGain();
    s.buffer = o.pink ? N.pink : N.white; s.loop = true; s.connect(mix); s.start(o.t, Math.random() * 2.5);
    finishVoice(o, [s], shape(o, mix));
  }
  function epiano(t, m, d, g, pan) {
    if (!claim(true)) return;
    const f = mtof(m), c = ctx.createOscillator(), mod = ctx.createOscillator(), idx = ctx.createGain(), mix = ctx.createGain();
    c.frequency.value = f; mod.frequency.value = f * 2.001;
    idx.gain.setValueAtTime(f * 1.3, t); idx.gain.exponentialRampToValueAtTime(f * .12, t + .7);
    mod.connect(idx); idx.connect(c.frequency); c.connect(mix); c.start(t); mod.start(t);
    finishVoice({ t, g, a: .006, d, out: N.menuGate, pan, send: N.mverb, sendG: .35 }, [c, mod], [idx, mix]);
  }

  /* ---------- drums ---------- */
  function kick(t, g, out, soft) {
    tone({ t, type: soft ? 'sine' : 'triangle', f: soft ? 105 : 165, to: soft ? 46 : 47, toT: .07, g, d: soft ? .24 : .27, a: .002, out, music: true });
    if (!soft) tone({ t, type: 'triangle', f: 150, to: 95, toT: .05, g: g * .35, d: .06, a: .002, out, music: true }); // knock for small speakers
    if (!soft) hiss({ t, g: g * .22, d: .014, a: .001, flt: ['highpass', .5, [0, 1800]], out, music: true });
    if (out === N.drums) [[N.duck, .5], [N.duckStab, .7], [N.duckHook, .84]].forEach(([n, v]) => {
      n.gain.setTargetAtTime(v, t, .008); n.gain.setTargetAtTime(1, t + .055, .075);
    });
  }
  function snare(t, g, out) {
    tone({ t, f: 235, to: 165, toT: .05, type: 'triangle', g: g * .7, d: .1, a: .002, out, music: true });
    hiss({ t, g: g * .8, d: .15, a: .002, flt: ['bandpass', .6, [0, 3400], [.12, 1900]], out, send: N.mverb, sendG: .22, music: true });
  }
  function hat(t, g, open, out) {
    hiss({ t, g, d: open ? .13 : .035, a: .0015, flt: ['highpass', .8, [0, open ? 6800 : 7800]], out, pan: .18, music: true });
  }
  function tom(t, m, g) { tone({ t, f: mtof(m) * 1.7, to: mtof(m), toT: .08, type: 'triangle', g, d: .2, out: N.drums, pan: (50 - m) / 20, music: true }); }
  function crash(t, g, out) { hiss({ t, g, d: 1.3, a: .002, flt: ['highpass', .5, [0, 4200], [1.2, 7000]], out, pan: -.2, music: true }); }

  /* ---------- sequencer ---------- */
  function brass(t, notes, d, g, out, bright, music) {
    const b = bright || 1;
    tone({ t, f: notes.map(mtof), type: 'sawtooth', dt: [-9, 8], g, a: .008, d, rel: Math.min(.09, d * .5),
      flt: ['lowpass', 1.6, [0, 500], [.035, 2600 * b], [Math.max(.06, d), 1100 * b]], out,
      send: out === N.fxVol ? N.fverb : out === N.sting ? N.stingVerb : N.mverb, sendG: .25, music });
  }
  function runStep(st, t, s16) {
    const bar = (st >> 4) % 16, q = st & 15, sec = bar >> 2;
    if (q === 0) trans = urgent ? 2 : 0;
    const chord = CH[RUN_CHORDS[bar]], isB = sec === 2, fill = (bar & 3) === 3 && q >= 12, big = bar === 7 || bar === 15;
    const brk = !!((st >> 8) & 1) && bar === 15 && q >= 8, slam = st > 0 && st % 512 === 0;

    // layer 1: drums
    const kicks = isB ? (q === 0 || q === 6 || q === 10) : (q % 4 === 0 || (q === 10 && (bar & 1)));
    if (kicks && !brk && !(fill && q > 12)) kick(t, .85, N.drums);
    if (q === 4 || q === 12) snare(t, .62, N.drums);
    else if (q === 15 && (bar & 1) && !fill) snare(t, .2, N.drums);
    if (urgent && q % 4 === 2) snare(t, .26, N.drums);
    if (fill) {
      if (big) { snare(t, .3 + (q - 12) * .1, N.drums); if (q < 15) snare(t + s16 / 2, .25 + (q - 12) * .1, N.drums); }
      else if (q > 12) tom(t, [0, 53, 48, 43][q - 12], .6);
    }
    const dens = avgSpeed > 6 ? 3 : avgSpeed > 3 ? 2 : 1;
    if (q % 4 === 2) hat(t, .24, true, N.drums);
    else if (dens >= 2 && q % 2 === 0) hat(t, .17, false, N.drums);
    else if (dens >= 3) hat(t, q % 4 === 3 ? .13 : .09, false, N.drums);
    if (q === 0 && (bar === 0 || bar === 8)) crash(t, slam ? .4 : .28, N.drums);

    if (slam) tone({ t, f: [mtof(38 + trans), mtof(26 + trans)], type: 'triangle', g: .6, a: .004, d: .5, flt: ['lowpass', .7, [0, 900], [.4, 300]], out: N.runGate, music: true });
    if (brk) for (const n of CLIMB) if (n[0] === q) { // full level whatever layers are open
      const d = n[2] * s16 * .9, f = mtof(n[1] + trans);
      tone({ t, f: f / 2, type: 'square', g: .12 * n[3], a: .005, d, rel: Math.min(.04, d * .4), flt: ['lowpass', 1, [0, 2000]], out: N.duckHook, music: true });
      tone({ t, f, type: 'sawtooth', dt: [-8, 8], g: .3 * n[3], a: .005, d, rel: Math.min(.04, d * .4),
        flt: ['lowpass', 1.6, [0, 800], [.03, 2200 + 120 * (q - 8)], [Math.max(.06, d), 1500]], out: N.duckHook, send: N.echo, sendG: .3, music: true });
    }

    // the hook hums along from bar 1; its bus opens with the bass and again at mult 2
    if (!brk) for (const n of HOOK[bar]) if (n[0] === q) {
      const d = n[2] * s16 * .9, f = mtof(n[1] + trans);
      tone({ t, f, type: 'sawtooth', dt: [-7, 7], g: .27, a: .006, d, rel: Math.min(.05, d * .4), vib: n[2] > 3 ? [5.5, 14] : null,
        flt: ['lowpass', 1.6, [0, 900], [.03, 3200], [Math.max(.06, d), 1700]], out: N.hook, send: N.echo, sendG: .28, music: true });
      tone({ t, f: f / 2, type: 'square', g: .1, a: .006, d, rel: Math.min(.05, d * .4), flt: ['lowpass', 1, [0, 2200]], out: N.hook, music: true });
    }
    // layer 2: bass
    if (bassOn) {
      const riff = isB ? BASS_B : RUN_CHORDS[bar] === 'A7' ? BASS_T : RUN_CHORDS[bar] !== 'Dm' ? BASS_M : (bar & 1) ? BASS_A2 : BASS_A;
      if (!brk) for (const n of riff) if (n[0] === q) {
        const f = mtof(chord.r + n[1] + trans), d = n[2] * s16 * .92, peak = 500 + 1900 * n[3];
        tone({ t, f, type: 'sawtooth', dt: [-5, 6], g: .5 * n[3], a: .004, d, rel: .03,
          flt: ['lowpass', 4, [0, 180], [.01, peak], [Math.max(.05, d), 420]], out: N.bass, music: true });
        tone({ t, f, type: 'square', g: .2 * n[3], a: .004, d, rel: .03, flt: ['lowpass', .7, [0, 780]], out: N.bass, music: true });
      }
      if (st % 256 === 96) { // two-bar riser into the B part
        const d = 32 * s16;
        hiss({ t, g: .17, a: d * .92, d, rel: d * .06, flt: ['bandpass', 1.4, [0, 350], [d, 7000]], out: N.hook, music: true });
        tone({ t, f: mtof(50 + trans), to: mtof(74 + trans), toT: d, type: 'sawtooth', dt: [-12, 12], g: .06, a: d * .9, d, rel: d * .08,
          flt: ['lowpass', 2, [0, 300], [d, 5000]], out: N.hook, music: true });
      }
    }
    // layer 3: brass stabs
    if (N.stabOn && !brk) {
      const c = chord.c.map(m => m + trans);
      if (isB) { if (q === 0) brass(t, c, s16 * 5, .34, N.stab, .8, true); else if (q === 6 || q === 12) brass(t, c, s16 * 1.6, .36, N.stab, 1, true); }
      else if (q === 3 || q === 10 || (q === 13 && (bar & 1))) brass(t, c, s16 * 1.3, .4, N.stab, 1.15, true);
    }
    // offbeat clav between the stabs
    if (N.clavOn && !brk) for (const n of isB ? CLAV_B : CLAV_A) if (n[0] === q) {
      tone({ t, f: CLAV_CH[RUN_CHORDS[bar]][n[1]].map(m => mtof(m + trans)), type: 'square', dt: [-4, 4], g: .26 * n[3], a: .002, d: n[2],
        flt: ['bandpass', 2.4, [0, 2900], [.038, 950]], out: N.clav, pan: -.25, music: true });
    }
    // layer 4: arp lead
    if (N.arpOn && !brk && q !== 5 && q !== 13) {
      const i = ARP[q], m = chord.c[i % 4] + 12 * (1 + (i >> 2)) + trans;
      tone({ t, f: mtof(m), type: 'square', g: q % 4 === 0 ? .13 : .095, a: .003, d: .12, pan: q & 1 ? .45 : -.45,
        flt: ['lowpass', 1.6, [0, 3400], [.11, 1000]], out: N.arp, send: N.echo, sendG: .26, music: true });
    }
  }
  function menuStep(st, t, s16) {
    const bar = (st >> 4) % 8, q = st & 15, c = MENU[bar], out = N.menuGate;
    if (q & 1) t += s16 * .22;
    if (q === 0 || q === 10 || (q === 7 && (bar & 1))) kick(t, q === 7 ? .3 : .5, out, true);
    if (q === 4 || q === 12) hiss({ t, g: .22, d: .11, a: .003, flt: ['bandpass', .8, [0, 1900]], out, send: N.mverb, sendG: .3, music: true });
    if (q % 2 === 0 || q === 15) hat(t, q % 4 === 2 ? .07 : .04, false, out);
    const roll = (d, g) => c.c.forEach((m, i) => epiano(t + i * .009, m, d, g, (i - 1.5) * .22));
    if (q === 0) roll(1.7, .15);
    if (q === 7) roll(.5, .085);
    if (q === 14 && (bar & 1)) roll(.4, .075);
    const b = q === 0 ? [0, 5, .4] : q === 6 ? [0, 1.5, .28] : q === 8 ? [12, 1.5, .24] : q === 10 ? [7, 3, .32] : (q === 14 && (bar & 1)) ? [10, 1.6, .26] : null;
    if (b) tone({ t, f: mtof(c.r + b[0]), type: 'triangle', g: b[2], a: .008, d: b[1] * s16, rel: .05, flt: ['lowpass', .7, [0, 620]], out, music: true });
    for (const n of MENU_LEAD[bar]) if (n[0] === q)
      tone({ t, f: mtof(n[1]), type: 'triangle', g: .13, a: .025, d: n[2] * s16, rel: .08, vib: [4.8, 9], flt: ['lowpass', .7, [0, 2400]], out, send: N.mverb, sendG: .5, music: true });
  }
  function playing() { return kind === 'run' || kind === 'menu'; }
  function tick() {
    try {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (S && lastUpdate >= 0 && clock() - lastUpdate > 500) idle();
      control();
      if (!playing()) return;
      if (nextT < now + .005) nextT = now + .005; // timer was throttled: skip ahead, keep the position
      let guard = 0;
      while (nextT < now + LOOKAHEAD && guard++ < 12) {
        const s16 = 60 / (kind === 'run' ? 128 : 96) / 4;
        (kind === 'run' ? runStep : menuStep)(step, nextT, s16);
        step++; nextT += s16;
      }
    } catch (e) { /* audio must never break the game */ }
  }
  function syncTimer() {
    const on = !!ctx && playing() && !(doc && doc.hidden);
    if (on && !timer) timer = setInterval(tick, TICK_MS);
    if (!on && timer) { clearInterval(timer); timer = null; }
  }
  function setKind(k) {
    if (k === kind) return;
    const now = ctx.currentTime;
    if (k === 'run') {
      if (!pausedRun) { step = 0; bassOn = urgent = false; trans = 0; avgSpeed = 0; }
      nextT = now + .06;
    } else if (k === 'menu') { step = 0; nextT = Math.max(now + .08, menuHold); }
    pausedRun = k === 'off' ? kind === 'run' : false;
    kind = k;
    glide(N.runGate.gain, k === 'run' ? .8 : 0, k === 'run' ? .02 : .07);
    glide(N.menuGate.gain, k === 'menu' ? .95 : 0, k === 'menu' ? .05 : .12);
    control(); syncTimer();
  }

  /* ---------- adaptive mix ---------- */
  function control() {
    const now = ctx.currentTime, run = kind === 'run', since = now - bailAt, bail = run && since >= 0 && since < 1;
    const air = run && !!S && S.mode === 'air', h = air ? Math.max(0, num(S.airHeight)) : 0;
    const mult = S ? num(S.mult, 1) : 1, hype = S ? num(S.hype) : 0;
    N.stabOn = run && mult >= 2; N.clavOn = run && mult >= 3; N.arpOn = run && hype > .7;
    glide(N.bass.gain, bassOn ? .85 : 0, .12);
    glide(N.hook.gain, !run ? 0 : mult >= 2 ? .85 : bassOn ? .55 : .3, .3);
    glide(N.stab.gain, N.stabOn ? .75 : 0, .25);
    glide(N.clav.gain, N.clavOn ? .55 : 0, .2);
    glide(N.arp.gain, N.arpOn ? .8 : 0, .35);
    const slow = run && slowmo && !bail, snap = now - slowOffAt < .3;
    // slow motion closes the lowpass, so the air highpass has to make room for it
    glide(N.hp.frequency, air ? Math.min(slow ? 150 : 1e9, 170 * Math.pow(2, Math.min(3.4, h * 1.7))) : HP_OPEN, air ? .05 : .012);
    glide(N.lp.frequency, bail ? 170 : slow ? 520 : LP_OPEN, bail ? .14 : slow ? .11 : snap ? .025 : .12);
    glide(N.lp.Q, slow ? 1.6 : .6, slow ? .11 : .04);
    glide(N.slowRise.gain, slow ? 1 : 0, slow ? .03 : .025);
    glide(N.level.gain, bail ? .5 : slow ? .8 : air ? .8 - Math.min(.48, h * .24) : .8, air ? .08 : .03);
    glide(N.pad.gain, air ? .06 + Math.min(.08, h * .04) : 0, air ? .12 : .09);
    if (N.bend) glide(N.bend.offset, bail ? -2600 : 0, bail ? .3 : .04);
  }
  function setSlowmo(on) {
    if (on === slowmo) return;
    slowmo = on;
    if (!on) slowOffAt = ctx.currentTime;
    else if (kind === 'run' && audible()) {
      const t = ctx.currentTime + .003;
      hiss({ t, g: .09, a: .22, d: .55, rel: .15, pink: true, flt: ['bandpass', 1.6, [0, 300], [.5, 3200]], out: N.slowRise });
      tone({ t, f: mtof(50 + trans), to: mtof(62 + trans), toT: .5, type: 'triangle', dt: [-10, 10], g: .07, a: .22, d: .55, rel: .15, out: N.slowRise });
    }
    control();
  }
  function idle() {
    S = null;
    for (const g of [N.rollG, N.roarG, N.windG, N.scrubG, N.grindG]) glide(g.gain, 0, .06);
  }
  function update(st, dt) {
    lastUpdate = clock();
    if (!st || st.phase === 'done') { idle(); control(); return; }
    S = st;
    const v = Math.abs(num(st.speed)), ground = st.mode === 'ground', air = st.mode === 'air';
    avgSpeed += (v - avgSpeed) * (1 - Math.exp(-clamp(num(dt, .016), 0, .1) / 1.6));
    if (num(st.score) > 0) bassOn = true;
    if (typeof st.timeLeft === 'number' && st.phase === 'run') urgent = st.timeLeft <= 10;
    const k = clamp(v / 11, 0, 1.2), load = Math.max(0, num(st.load)), lean = Math.abs(num(st.lean));
    glide(N.rollG.gain, ground ? Math.pow(k, 1.3) * .5 : 0, ground ? .05 : .025);
    glide(N.rollF.frequency, 260 + 1700 * k, .06);
    glide(N.roarG.gain, ground ? clamp((load - 1) / 3, 0, 1) * k * 1.1 : 0, .05);
    glide(N.roarF.frequency, 90 + 45 * Math.min(4, load), .06);
    const vy = Math.abs(num(st.vel && st.vel.y));
    glide(N.windG.gain, air ? .05 + clamp(vy / 9, 0, 1) * .5 : 0, .07);
    glide(N.windF.frequency, 420 + 190 * Math.min(10, vy), .08);
    glide(N.scrubG.gain, ground ? clamp((lean - .25) / .75, 0, 1) * Math.min(1, k * 1.4) * .16 : 0, .05);
    glide(N.scrubF.frequency, 1500 + 1100 * lean, .06);
    const gr = !!(st.grind && st.grind.active);
    glide(N.grindG.gain, gr ? .22 : 0, gr ? .015 : .04);
    if (gr) glide(N.grindO.frequency, 300 + 60 * num(st.grind.balance) + 12 * v, .05);
    control();
  }

  /* ---------- one-shots ---------- */
  const PENTA = [74, 77, 79, 81, 84, 86, 89, 91, 93, 96, 98];
  const at = i => mtof(PENTA[clamp(i | 0, 0, PENTA.length - 1)]);
  function blip(t, f, g, d, type) { tone({ t, f, type: type || 'square', g, a: .003, d, flt: ['lowpass', 1, [0, 5000], [d, 1500]], out: N.fxVol }); }
  function cheer(t, k) {
    const d = 1.1 + k;
    hiss({ t, g: .3 * k + .12, a: .28, d, pink: true, flt: ['bandpass', .9, [0, 700], [.35, 1500], [d, 900]], out: N.fxVol, pan: -.35, send: N.fverb, sendG: .5 });
    hiss({ t: t + .05, g: .2 * k + .08, a: .22, d: d * .85, flt: ['bandpass', 1.4, [0, 1300], [.3, 2500], [d, 1500]], out: N.fxVol, pan: .35, send: N.fverb, sendG: .5 });
    for (let i = 0; i < 1 + Math.round(k * 2); i++) {
      const f = 1500 + Math.random() * 700;
      tone({ t: t + .15 + i * .21 + Math.random() * .1, f, to: f * 1.45, toT: .16, g: .045, a: .03, d: .32, rel: .1, vib: [11, 25], out: N.fxVol, pan: i % 2 ? .5 : -.5, send: N.fverb, sendG: .6 });
    }
  }
  function stomp(t, k) {
    tone({ t, f: 115, to: 42, toT: .11, g: .46 + .32 * k, a: .002, d: .16 + .12 * k, out: N.fxVol });
    tone({ t, f: 190, to: 120, toT: .06, type: 'triangle', g: .28 + .22 * k, a: .002, d: .075, out: N.fxVol });
    for (const w of [0, .012]) hiss({ t: t + w, g: .16 + .16 * k, a: .001, d: .01, flt: ['bandpass', 1.2, [0, 2400]], out: N.fxVol });
    hiss({ t, g: .35 + .35 * k, a: .002, d: .09, pink: true, flt: ['lowpass', 1, [0, 1500], [.08, 260]], out: N.fxVol });
  }
  const EV = {
    dropin(t) {
      if (kind === 'ended' && wanted === 'run') setKind('run');
      bassOn = urgent = false; lastMult = 1; airTricks = 0; bailAt = -10; slowmo = false;
      tone({ t, f: 190, to: 55, toT: .28, type: 'triangle', g: .5, d: .32, out: N.fxVol });
      hiss({ t, g: .3, a: .12, d: .4, pink: true, flt: ['bandpass', 1, [0, 400], [.35, 2400]], out: N.fxVol });
      hiss({ t: t + .02, g: .3, d: .03, a: .001, flt: ['highpass', 1, [0, 2200]], out: N.fxVol });
    },
    pump(t, e) {
      if (e.quality === 'falsch') {
        tone({ t, f: 95, to: 58, toT: .1, g: .38, d: .13, out: N.fxVol });
        hiss({ t, g: .16, d: .08, pink: true, flt: ['lowpass', .8, [0, 320]], out: N.fxVol });
        return;
      }
      const q = e.quality === 'perfekt' ? 2 : e.quality === 'gut' ? 1 : 0, p = [.82, 1, 1.26][q];
      if (q > 0) bassOn = true;
      tone({ t, f: 90 * p, to: 210 * p, toT: .08, type: 'triangle', g: [.26, .42, .52][q], d: .13, out: N.fxVol });
      hiss({ t, g: [.12, .22, .3][q], d: .11, flt: ['lowpass', 3.2, [0, 350 * p], [.07, [800, 1600, 2400][q]]], out: N.fxVol });
      hiss({ t, g: [.14, .26, .34][q], d: .009, a: .001, flt: ['bandpass', 1.4, [0, 2800]], out: N.fxVol });
      if (q === 2) { blip(t + .05, mtof(81), .1, .09, 'triangle'); blip(t + .1, mtof(86), .13, .16, 'triangle'); }
    },
    takeoff(t, e, st) {
      airTricks = 0;
      const k = clamp(num(e.speed, st ? num(st.speed) : 4) / 8, .15, 1);
      tone({ t, f: 260, to: 80, toT: .075, g: .3 + .4 * k, a: .002, d: .1, out: N.fxVol });
      tone({ t: t + .018, f: 520, to: 310, toT: .035, type: 'triangle', g: .14 + .18 * k, a: .002, d: .04, out: N.fxVol });
      hiss({ t, g: .16 + .25 * k, a: .001, d: .02, flt: ['highpass', .8, [0, 2600]], out: N.fxVol });
      hiss({ t, g: .1 * k, a: .06, d: .3, pink: true, flt: ['bandpass', 1.5, [0, 500], [.25, 2600]], out: N.fxVol });
    },
    apex(t, e) {
      const h = Math.max(0, num(e.height)), f = at(1 + Math.floor(h * 2.6)), g = .07 + Math.min(.1, h * .04);
      tone({ t, f, g, d: .7, out: N.fxVol, send: N.fverb, sendG: .8 });
      tone({ t, f: f * 2.76, g: g * .3, d: .25, out: N.fxVol, send: N.fverb, sendG: .8 });
    },
    trick(t) {
      const b = Math.min(airTricks++, 5);
      for (let i = 0; i < 3; i++) blip(t + i * .05, at(b + i * 2), .15 + i * .03, i === 2 ? .2 : .07);
      tone({ t: t + .1, f: at(b + 4) * 2, g: .05, d: .4, out: N.fxVol, send: N.fverb, sendG: .7 });
    },
    land(t, e) {
      const k = clamp(num(e.impact, .4), 0, 1);
      stomp(t, k);
      if (kind === 'run') {
        glide(N.hp.frequency, HP_OPEN, .006);
        N.slam.gain.setTargetAtTime(.68, t, .006); N.slam.gain.setTargetAtTime(1.06 + .1 * k, t + .06, .015); N.slam.gain.setTargetAtTime(1, t + .15, .14); // room for the stomp, then slam
      }
      if (e.quality === 'sketchy') {
        tone({ t: t + .01, f: [mtof(62), mtof(63), mtof(68)], type: 'sawtooth', g: .2, a: .008, d: .34, vib: [9, 70], flt: ['lowpass', 3, [0, 1900], [.3, 380]], out: N.fxVol });
        return;
      }
      const m = 62 + trans;
      brass(t + .008, [m, m + 7, m + 12, m + 15], .16 + .16 * k, .19 + .15 * k, N.fxVol, 1.1 + .4 * k);
      const h = num(e.height), p = num(e.points);
      if (h > 1.5 || p > 1500) cheer(t + .08, clamp(Math.max((h - 1) / 2.5, p / 6000), .25, 1));
    },
    bail(t, e) {
      const k = clamp(num(e.impact, .6), .2, 1);
      bailAt = ctx.currentTime;
      stomp(t, k);
      hiss({ t: t + .04, g: .3 + .2 * k, a: .02, d: .75, flt: ['lowpass', 2.2, [0, 5200], [.7, 350]], out: N.fxVol });
      tone({ t, f: 330, to: 52, toT: .75, type: 'sawtooth', dt: [-28, 0, 31], g: .27, a: .008, d: .85, flt: ['lowpass', 2, [0, 2600], [.8, 300]], out: N.fxVol });
      tone({ t: t + .42, f: 90, to: 40, toT: .1, g: .5 * k, a: .003, d: .2, out: N.fxVol });
    },
    recover(t) {
      bailAt = Math.min(bailAt, ctx.currentTime - .8);
      blip(t, mtof(69), .14, .08, 'triangle'); blip(t + .08, mtof(74), .18, .16, 'triangle');
    },
    grindStart(t) {
      tone({ t, f: [523, 789, 1307], type: 'square', g: .15, d: .16, flt: ['bandpass', 1.5, [0, 2200]], out: N.fxVol, send: N.fverb, sendG: .4 });
      hiss({ t, g: .3, d: .06, a: .001, flt: ['highpass', .8, [0, 3000]], out: N.fxVol });
    },
    grindEnd(t, e) {
      hiss({ t, g: .22, d: .09, a: .002, flt: ['bandpass', 1.5, [0, 3600], [.08, 1200]], out: N.fxVol });
      const n = clamp(Math.floor(num(e.length)), 1, 4);
      for (let i = 0; i < n; i++) blip(t + .03 + i * .045, at(2 + i), .12, .09);
    },
    mult(t, e) {
      const v = num(e.value, 1), up = v >= lastMult, i = clamp(Math.round(v * 2) - 2, 0, 8); lastMult = v;
      if (up) { blip(t, at(i), .13, .08); blip(t + .075, at(i + 2), .17, .2); }
      else { blip(t, mtof(69), .12, .09, 'triangle'); blip(t + .09, mtof(62), .15, .2, 'triangle'); }
    },
    record(t) {
      [[0,74,.09],[.1,74,.09],[.2,77,.09],[.3,81,.18],[.5,79,.09],[.6,81,.09],[.7,86,.5]].forEach(([o, m, d]) =>
        brass(t + .1 + o, [m, m - 12, m - 5], d, .26, N.fxVol, 1.3));
      cheer(t + .7, .6);
    },
    coach(t) { blip(t, 1175, .05, .03, 'triangle'); },
    time(t, e) {
      const l = num(e.left, 10); if (l <= 10) urgent = true;
      const f = l <= 3 ? 1175 : 880;
      blip(t, f, .15, .06); if (l === 10 || l === 1) blip(t + .11, f * 1.5, .15, .1);
    },
    finish(t) {
      slowmo = false;
      if (kind === 'run') { // bVI - bVII - I: ends on D major with a wink
        kind = 'ended'; pausedRun = false; glide(N.runGate.gain, 0, .03); syncTimer();
      }
      idle(); control();
      const o = N.sting, u = trans, a = t + .05, hit = (dt, r, c, d, g) => {
        brass(a + dt, c.map(m => m + u), d, g, o, 1.2);
        tone({ t: a + dt, f: mtof(r + u), type: 'sawtooth', dt: [-5, 5], g: .4, a: .005, d, rel: Math.min(.3, d * .5), flt: ['lowpass', 3, [0, 1400], [d, 200]], out: o });
        kick(a + dt, .8, o);
      };
      hit(0, 34, [62, 65, 70, 74], .17, .34); hit(.234, 36, [64, 67, 72, 76], .17, .36); hit(.469, 38, [62, 66, 69, 74, 78], 1.5, .44);
      crash(a + .469, .28, o); snare(a + .352, .35, o);
      menuHold = a + 2.1; urgent = false; trans = 0;
      cheer(a + .5, .8);
    }
  };
  const UI = {
    click(t) { blip(t, 620, .13, .035, 'triangle'); hiss({ t, g: .07, d: .012, a: .001, flt: ['highpass', .7, [0, 3000]], out: N.fxVol }); },
    tick(t) { // two-note chime
      [[0, 86, .13, .09], [.06, 93, .16, .3]].forEach(([o, m, g, d]) => {
        tone({ t: t + o, f: mtof(m), type: 'triangle', g, a: .003, d, out: N.fxVol, send: N.fverb, sendG: .35 });
        tone({ t: t + o, f: mtof(m) * 2.76, g: g * .1, a: .002, d: d * .4, out: N.fxVol });
      });
    },
    stamp(t) {
      stomp(t, .7);
      brass(t + .012, [62, 69, 74, 78, 81], .26, .3, N.fxVol, 1.3);
      tone({ t: t + .05, f: mtof(98), g: .06, d: .5, out: N.fxVol, send: N.fverb, sendG: .6 });
    },
    start(t) {
      [74, 81, 86].forEach((m, i) => blip(t + i * .07, mtof(m), .16, i === 2 ? .3 : .08));
      hiss({ t, g: .16, a: .2, d: .3, pink: true, flt: ['bandpass', 1.2, [0, 500], [.28, 4500]], out: N.fxVol });
    },
    medal(t) {
      [74, 78, 81, 86, 90, 93].forEach((m, i) => tone({ t: t + i * .085, f: mtof(m), type: 'triangle', g: .22, a: .004, d: i === 5 ? 1.1 : .35, out: N.fxVol, send: N.fverb, sendG: .6 }));
      brass(t + .43, [62, 66, 69, 74], .8, .24, N.fxVol, 1.1);
    }
  };

  /* ---------- public API ---------- */
  const audible = () => !!ctx && !(doc && doc.hidden) && (ctx.state === 'running' || clock() - unlockedAt < 400);
  const safe = fn => function () { try { return fn.apply(null, arguments); } catch (e) { return undefined; } };
  function resume() { const p = ctx.resume && ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  function onVisibility() {
    if (!ctx) return;
    if (doc.hidden) { syncTimer(); idle(); const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); }
    else { resume(); syncTimer(); }
  }
  if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', safe(onVisibility));

  return {
    unlock: safe(() => {
      if (!AC) return;
      if (!ctx) {
        const c = new AC();
        ctx = c;
        try { build(); } catch (e) { ctx = null; N = null; if (c.close) c.close(); return; }
        unlockedAt = clock();
        setKind(wanted);
      }
      if (ctx.state !== 'running' && !(doc && doc.hidden)) { unlockedAt = clock(); resume(); }
    }),
    setVolumes: safe(v => {
      if (!v) return;
      vols = { music: clamp(num(v.music, vols.music), 0, 1), fx: clamp(num(v.fx, vols.fx), 0, 1) };
      if (ctx) applyVolumes(.04);
    }),
    setMuted: safe(m => { muted = !!m; if (ctx) applyVolumes(.02); }),
    music: safe(k => {
      if (k !== 'menu' && k !== 'run' && k !== 'off') return;
      wanted = k; if (ctx) setKind(k);
    }),
    setSlowmo: safe(on => { if (ctx) setSlowmo(!!on); }),
    update: safe((st, dt) => { if (ctx) update(st, dt); }),
    event: safe((ev, st) => {
      if (!ev || !Object.prototype.hasOwnProperty.call(EV, ev.type) || !audible()) return;
      EV[ev.type](ctx.currentTime + .003, ev, st || null);
    }),
    ui: safe(k => { if (audible() && Object.prototype.hasOwnProperty.call(UI, k)) UI[k](ctx.currentTime + .003); }),
    _debug: safe(() => {
      if (!ctx) return { ctxState: 'none', voices: 0, rms: 0, peak: 0, kind, step };
      const d = new Float32Array(N.analyser.fftSize); N.analyser.getFloatTimeDomainData(d);
      let s = 0, p = 0; for (const x of d) { s += x * x; p = Math.max(p, Math.abs(x)); }
      return { ctxState: ctx.state, voices: live.size, rms: Math.sqrt(s / d.length), peak: p, kind, step, bassOn, urgent,
        reduction: N.lim.reduction, hp: N.hp.frequency.value, lp: N.lp.frequency.value, timer: !!timer,
        layers: { bass: N.bass.gain.value, hook: N.hook.gain.value, stab: N.stab.gain.value, arp: N.arp.gain.value, clav: N.clav.gain.value, pad: N.pad.gain.value },
        loops: { roll: N.rollG.gain.value, roar: N.roarG.gain.value, wind: N.windG.gain.value, scrub: N.scrubG.gain.value, grind: N.grindG.gain.value } };
    })
  };
}

RS2.Audio = { create };
})(typeof window!=='undefined'?window:globalThis);
