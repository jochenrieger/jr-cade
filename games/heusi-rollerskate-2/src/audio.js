(function (root) {
  'use strict';
  const RS2 = root.RS2 = root.RS2 || {};
  const hz = (note) => 440 * 2 ** ((note - 69) / 12);
  const unit = (v) => Math.max(0, Math.min(1, v || 0));
  const MAX_VOICES = 64, MAX_MUSIC_VOICES = 40;
  const RUN = 15 / 140.8, SHOP = 15 / 94; // one sixteenth

  // Relative truck volume, pitch, plate volume and centre frequency of the scrape.
  const CONTACT = {
    fifty:     [1,   1,    0,    1000],
    axle:      [.80, 1.27, 0,    1000],
    fiveo:     [.80, 1.48, 0,    1000],
    soul:      [.74, 1.13, .54,  1000],
    fsslide:   [.15, 1,    1.08, 1000],
    bsslide:   [.15, 1,    1.08, 780],
    fastslide: [.08, 1,    .86,  1630],
    backslide: [.15, 1,    1.08, 1350],
  };

  // Root and close voicing for each bar. The shop plays the same changes with a softer attack.
  const CHORDS = {
    d: [38, 57, 60, 65, 69],
    b: [34, 57, 62, 65, 70],
    f: [41, 57, 60, 64, 69],
    c: [36, 55, 60, 64, 67],
    g: [31, 58, 62, 65, 69],
    a: [33, 55, 61, 64, 69],
    m: [33, 55, 60, 64, 67],
  };
  // [onset, pitch, length] in sixteenths. Leave holes for the rhythm section to answer.
  const CALL = [[0, 69, 2], [3, 74, 2], [6, 74, 1], [7, 69, 1], [8, 77, 3], [11, 76, 1], [12, 74, 3]],
    REPLY = [[2, 77, 1], [3, 79, 2], [6, 77, 2], [8, 74, 4], [13, 72, 1], [14, 69, 2]],
    TURN = [[0, 69, 2], [3, 72, 2], [6, 72, 1], [7, 69, 1], [8, 67, 3], [12, 69, 2]],
    LIFT = [[0, 72, 3], [3, 74, 2], [6, 76, 2], [8, 79, 4], [12, 76, 2], [14, 72, 1]],
    TOP = [[0, 81, 3], [3, 79, 2], [6, 77, 3], [10, 74, 3], [14, 77, 2]],
    BACK = [[0, 76, 4], [6, 73, 2], [8, 69, 4], [13, 64, 1], [14, 67, 2]];
  const HOOK = [CALL, REPLY, TURN, LIFT, CALL, [[2, 77, 1], [3, 79, 2], [6, 77, 2], [8, 81, 6]], TOP, BACK];
  const VERSE = [
    [[2, 62, 1], [3, 65, 3], [7, 67, 1], [8, 70, 4]],
    [[0, 69, 4], [6, 65, 2], [10, 62, 2], [14, 60, 2]],
    [[2, 62, 1], [3, 65, 3], [7, 67, 1], [8, 69, 3], [12, 72, 3]],
    [[0, 67, 5], [8, 64, 2], [11, 67, 1], [12, 69, 2]],
    [[0, 70, 6], [7, 69, 1], [8, 67, 3], [12, 74, 4]],
    [[0, 77, 6], [6, 74, 2], [10, 70, 4]],
    [[0, 72, 3], [3, 74, 3], [6, 76, 3], [10, 79, 5]],
    BACK,
  ];
  const BRIDGE = [
    [[0, 74, 7], [10, 69, 5]],
    [[0, 67, 6], [8, 64, 6]],
    [[2, 65, 5], [8, 69, 4], [14, 72, 2]],
    [[0, 73, 10]],
    [[0, 74, 6], [6, 72, 2], [8, 70, 6]],
    [[0, 72, 6], [6, 76, 2], [8, 79, 6]],
    TOP,
    [[0, 76, 3], [3, 73, 3], [6, 69, 2], [8, 73, 2], [10, 76, 2], [12, 79, 2], [14, 81, 2]],
  ];
  const FORM = [
    ['dbfcdbga', HOOK],
    ['gbdcgbca', VERSE],
    ['dbfcdbga', HOOK],
    ['dcfagbca', BRIDGE],
    ['bfcdga', [REPLY, TURN, LIFT, CALL, TOP, BACK]],
    ['dbfcga', [CALL, REPLY, TURN, LIFT, TOP, BACK]],
  ];
  const SHOP_LEAD = [
    [[3, 69, 2], [6, 74, 2], [10, 77, 3], [13, 76, 1], [14, 74, 4]],
    [],
    [[6, 72, 2], [9, 69, 3], [14, 67, 3]],
    [[6, 64, 2], [10, 67, 4]],
    [[3, 69, 2], [6, 74, 2], [10, 77, 3], [13, 79, 1], [14, 81, 4]],
    [],
    [[6, 79, 2], [9, 77, 3], [14, 74, 3]],
    [[6, 73, 3], [10, 69, 4]],
  ];

  function create() {
    const doc = root.document, targets = new WeakMap();
    const safe = (fn) => (...args) => {
      try {
        return fn(...args);
      } catch (_) { /* Sound is optional. */ }
    };
    let ctx, master, musicVol, fx, bus, gate, echo, duck, room, ambience, wheel, wind, scrape, rail;
    let white, bassWave, reed, tine, shimmer;
    let music = .45, effects = .7, muted = false, kind = 'off', timer = null, step = 0, next = 0;
    let layers = {}, previous = {}, state = null, lastUpdate = 0, pace = 0, mult = 1, tricks = 0;
    let rush = -1, paused = false, dragging = false, pose = null, poseAt = 0, tickAt = 0;
    let effectsBus, wet, impulse, tailGate;
    let switches = 0, greenAt = null, sparkle = 0;
    const notes = new Set(), hits = new Set();
    function glide(param, v, tau = .035) {
      const old = targets.get(param);
      if (Math.abs(old - v) < .003 * Math.abs(v) + .00001) return;
      targets.set(param, v);
      param.setTargetAtTime(v, ctx.currentTime, tau);
    }
    function gain(out, value = 1) {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(out);
      return g;
    }
    function filter(out, type, frequency, q) {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      f.connect(out);
      return f;
    }
    function wave(harmonics) {
      return ctx.createPeriodicWave(new Float32Array(harmonics.length + 1), new Float32Array([0, ...harmonics]));
    }
    function texture(material) {
      const sr = ctx.sampleRate, b = ctx.createBuffer(1, sr * 2, sr), data = b.getChannelData(0);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
        const noise = Math.random() * 2 - 1;
        const sec = i / sr;
        if (material === 'wood') {
          // Pairs of axles cross the board joints. Vary their weight over the loop.
          low += (noise - low) * .14;
          const t = (sec * 11) % 1;
          const hit = Math.exp(-t * 18) + .77 * Math.exp(-((t + .81) % 1) * 22);
          const weight = .85 + .31 * Math.sin(sec * 5 * Math.PI);
          data[i] = low * (.69 + hit * weight * 1.6) + .20 * Math.sin(t * 22 * Math.PI) * hit;
        } else if (material === 'metal') {
          const a = sec * 2 * Math.PI;
          const rings = Math.sin(a * 587) + .6 * Math.sin(a * 937) + .48 * Math.sin(a * 1933);
          data[i] = (noise * .64 + rings * .145) * (.68 + .17 * Math.sin(a * 37) + .13 * Math.sin(a * 11));
        } else data[i] = noise;
      }
      return b;
    }
    function bed(buffer, type, f, q) {
      const level = gain(fx, 0), tone = filter(level, type, f, q), src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(tone);
      src.start(0, Math.random());
      return { level: level.gain, freq: tone.frequency, q: tone.Q, rate: src.playbackRate };
    }
    function reflection(out, time, level, pan) {
      const delay = ctx.createDelay(.6), side = ctx.createStereoPanner();
      delay.delayTime.value = time;
      side.pan.value = pan;
      delay.connect(side);
      side.connect(gain(out, level));
      return delay;
    }
    function plate(out) {
      // A short stereo tail for the snare and keys, generated once at the device rate.
      const reverb = ctx.createConvolver();
      const b = impulse || ctx.createBuffer(2, Math.floor(ctx.sampleRate * .82), ctx.sampleRate);
      if (!impulse) for (let ch = 0; ch < 2; ch++) {
        const data = b.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < data.length; i++) {
          lp += (Math.random() * 2 - 1 - lp) * .46;
          data[i] = lp * (1 - i / data.length) ** 4;
        }
      }
      reverb.buffer = impulse = b;
      reverb.connect(gain(out, .39));
      return reverb;
    }
    function build() {
      master = gain(ctx.destination, 0);
      // Soft saturation rounds off a coincident kick, landing and UI hit even at full sliders.
      const soft = ctx.createWaveShaper();
      soft.curve = Float32Array.from({ length: 2049 }, (_, i) => .93 * Math.tanh(1.65 * (i / 1024 - 1)));
      soft.connect(master);
      musicVol = gain(soft, 0);
      fx = gain(soft, 0);
      shimmer = gain(fx, 0);
      const low = filter(musicVol, 'lowpass', 15000, -.7);
      const high = filter(low, 'highpass', 26, -.7);
      bus = gain(high);
      returns();
      white = texture();
      wheel = bed(texture('wood'), 'lowpass', 850, 2);
      rail = bed(texture('metal'), 'bandpass', 1200, .7);
      wind = bed(white, 'bandpass', 600, .92);
      scrape = bed(white, 'bandpass', 2100, 1.2);
      bassWave = wave([1, .63, .36, .33, .31, .22, .11, .12, .08, .06, .05, .03]);
      reed = wave([1, .51, .63, .24, .31, .13, .16, .08, .08, .03]);
      tine = wave([1, .18, .08, .02, .065]);
      levels();
    }
    // A restart needs fresh delay lines so queued echoes cannot leak into bar one.
    function returns() {
      wet = gain(bus);
      effectsBus = gain(fx);
      room = plate(wet);
      echo = filter(reflection(wet, RUN * 3, .32, .5), 'lowpass', 2550, 0);
      echo.connect(reflection(wet, RUN * 5, .16, -.55));
      ambience = filter(reflection(effectsBus, .076, .17, -.5), 'lowpass', 3600, 0);
      ambience.connect(reflection(effectsBus, .134, .10, .45));
      echo.connect(room);
    }
    function levels() {
      glide(master.gain, muted ? 0 : 1, .012);
      glide(musicVol.gain, music);
      glide(fx.gain, effects * .68);
    }

    // One source per voice, including scheduled notes. Only short-lived nodes attach to the buses.
    function play(out, t, wave, pitch, amp, length, opt = {}) {
      const score = out === gate || out === duck;
      const pool = score ? notes : hits;
      if (pool.size >= (score ? MAX_MUSIC_VOICES : MAX_VOICES - MAX_MUSIC_VOICES)) return;
      const source = wave ? ctx.createOscillator() : ctx.createBufferSource();
      if (wave) {
        if (typeof wave === 'string') source.type = wave;
        else source.setPeriodicWave(wave);
        source.frequency.setValueAtTime(pitch, t);
        if (opt.to) source.frequency.exponentialRampToValueAtTime(opt.to, t + (opt.slide || length));
      } else source.buffer = white;
      let tail = source;
      if (opt.cut) {
        const f = ctx.createBiquadFilter();
        f.type = opt.type || 'lowpass';
        f.Q.value = opt.q || 0;
        f.frequency.setValueAtTime(opt.cut, t);
        if (opt.end) f.frequency.exponentialRampToValueAtTime(opt.end, t + length);
        tail.connect(f);
        tail = f;
      }
      const v = ctx.createGain(), p = v.gain, end = t + length;
      tail.connect(v);
      tail = v;
      p.setValueAtTime(0, t);
      p.linearRampToValueAtTime(amp, t + (opt.a || .003));
      if (opt.hold) {
        p.linearRampToValueAtTime(amp * .75, t + length * opt.hold);
        p.linearRampToValueAtTime(0, end);
      } else {
        p.exponentialRampToValueAtTime(amp * .001, end);
      }
      if (opt.pan) {
        const side = ctx.createStereoPanner();
        side.pan.value = opt.pan;
        tail.connect(side);
        tail = side;
      }
      tail.connect(out === fx ? effectsBus : out);
      if (opt.send) tail.connect(opt.send);
      pool.add(source);
      source.onended = () => {
        source.onended = null;
        pool.delete(source);
        source.disconnect();
        tail.disconnect();
      };
      if (wave) source.start(t);
      else source.start(t, Math.random() * .65);
      source.stop(end + .002);
    }
    function noise(out, t, amp, length, cut, end, extra) {
      play(out, t, null, 0, amp, length, { type: 'bandpass', q: .9, cut, end, ...extra });
    }

    function kick(t, amp) {
      play(gate, t, 'sine', 178, amp, .39, { to: 49, slide: .049, a: .001 });
      play(gate, t, 'triangle', 410, amp * .54, .118, { to: 102, slide: .025, a: .001 });
      noise(gate, t, amp * .67, .061, 2590, 730, { a: .001, q: .69 });
      duck.gain.setTargetAtTime(kind === 'menu' ? .32 : .78, t, .005);
      duck.gain.setTargetAtTime(1, t + .047, .054);
    }
    function snare(t, amp) {
      play(gate, t, 'triangle', 273, amp * .72, .19, { to: 178, slide: .028, a: .001 });
      noise(gate, t, amp, .22, 3300, 1400, { q: .5, a: .001, pan: -.1 });
      noise(gate, t + .017, amp * .84, .32, 4900, 2700, { pan: .16, send: room });
    }
    function hat(t, amp, length, pan = .27) {
      noise(gate, t, amp, length, 6800, 8600, { type: 'highpass', a: .001, pan });
    }
    function bass(t, note, length, amp, mellow) {
      const f = hz(note);
      play(duck, t, bassWave, f * 1.07, amp, length, { to: f, slide: .018, hold: .73, cut: mellow ? 470 : 1350, end: mellow ? 260 : 380, q: 2 });
    }
    function lead(t, note, length, amp, mellow) {
      const f = hz(note), bend = length > .24 ? .93 : .985;
      play(gate, t, mellow ? tine : reed, f * bend, amp, length, {
        to: f,
        slide: .032,
        hold: .78,
        a: .008,
        cut: mellow ? 1800 : 3800,
        end: 1650,
        pan: -.12,
        send: echo,
      });
      if (!mellow) {
        play(gate, t, 'sawtooth', f * .503, amp * .79, length, { cut: 2400, end: 900, a: .008, hold: .77, pan: .19 });
        play(gate, t, 'sawtooth', f * 1.006, amp * .49, length, { cut: 3600, end: 1450, a: .011, hold: .7, pan: .45, send: room });
      } else play(gate, t, 'sine', f * 3.007, amp * .28, .39, { pan: .31, send: room });
    }
    function keys(t, chord, length, amp, mellow) {
      chord.slice(1).forEach((m, i) =>
        play(gate, t + i * .005, mellow ? tine : 'sawtooth', hz(m), amp, length, {
          a: mellow ? .014 : .006,
          cut: mellow ? 1600 : 2700,
          end: 550,
          pan: i % 2 ? .46 : -.46,
          hold: mellow ? 0 : .46,
          send: room,
        })
      );
    }
    function shopStep(t, bar, q) {
      const chord = CHORDS['dbfcdmga'[bar]];
      if (q === 0 || q === 10 || (q === 7 && bar % 2)) kick(t, .35);
      if (q === 4 || q === 12) snare(t + .012, .18);
      if (q % 2 === 0 || q === 11) hat(t, q % 4 === 2 ? .083 : .048, q === 14 ? .2 : .085);
      if (q === 0 || q === 7 || (q === 14 && bar % 2)) keys(t, chord, q === 0 ? 2.85 : 1.04, q === 0 ? .108 : .079, true);
      if (q === 0 || q === 6 || q === 10 || q === 13) {
        bass(t, chord[0] + (q === 6 ? 12 : q === 13 ? 7 : 0), q === 0 ? .7 : q === 10 ? .35 : .19, q === 0 ? .29 : .20, true);
      }
      for (const [at, n, d] of SHOP_LEAD[bar]) if (q === at) lead(t, n, d * SHOP, .104, true);
    }
    function runStep(t, bar, q) {
      // Change the countdown phrase on a bar line even after time penalties or slow motion.
      if (!q && rush < 0 && state?.timeLeft != null && state.timeLeft <= 10) {
        rush = bar;
      }
      const final = rush >= 0, index = final ? 38 + (bar - rush) % 6 : bar % 44;
      let section = 0, i = index;
      while (i >= FORM[section][0].length) i -= FORM[section++][0].length;
      const [changes, tune] = FORM[section], chord = CHORDS[changes[i]];
      const half = section === 3 && i < 4, verse = section === 1, build = section === 3 && !half;
      const big = final || section === 2 || section >= 4, fill = i === changes.length - 1, odd = i % 2;
      const stop = fill && q >= 12, accent = q % 4 === 2;
      // Sample play once per bar. Fade the velocities of new notes over two beats.
      if (!q) {
        const combo = state?.mult || 1, hype = unit(state?.hype);
        previous = layers;
        layers = { hype, hats: +(pace > 6), pluck: +(big || combo >= 2), octave: +(big || combo >= 3),
          power: +(big || combo >= 4), arp: +(final || hype > .68) };
      }
      const level = key => (previous[key] || 0) + ((layers[key] || 0) - (previous[key] || 0)) * Math.min(1, q / 8);
      const flow = level('hype'), hats = level('hats'), power = level('power');
      const octave = level('octave'), pluck = level('pluck'), arp = level('arp');
      // Breakbeat verse, a half-time middle eight and four to the floor on the return.
      const kicks = half ? [0, 10] : verse ? [0, 6, 10] : big ? [0, 4, 8, 12] : odd ? [0, 6, 8, 11] : [0, 6, 8];
      if (!stop && kicks.includes(q)) kick(t, .60);
      if (half ? q === 8 : q === 4 || q === 12) snare(t + .004, .43);
      if (q === 15 && odd && !fill && !half) snare(t, .12);
      if (!half && (q % 2 === 0 || (hats && (q === 7 || q === 13)) || (final && q % 2))) {
        hat(t, accent ? .163 : q % 2 ? .064 * (final ? 1 : hats) : .092, accent && !verse ? .245 : .098);
      }
      if (!q && !i) hat(t, .195, 1.26, -.32);
      if (stop && q > 12) {
        if (build || final) {
          snare(t, .19);
          snare(t + RUN / 2, .27);
        } else play(gate, t, 'triangle', 230 - (q - 13) * 46, .35, .23, { to: 127 - (q - 13) * 25, slide: .058, pan: (q - 14) * .45 });
      }
      if ((build || final) && accent && !stop) snare(t, .088 + .018 * i);
      if (fill && !q) noise(gate, t, .103, RUN * 15, 550, 5100, { a: RUN * 12, pan: -.26 });
      if (final && i >= 3 && q % 4 === 3) snare(t, .11 + .045 * (i - 3));

      if (final && q % 4 === 0) {
        // Accent the closest beat, even when it falls just before the HUD tick.
        const left = state?.timeLeft - (t - ctx.currentTime), count = Math.round(left);
        const accentTick = count >= 1 && count <= 5 && Math.abs(left - count) <= RUN * 2;
        clap(t, accentTick ? .39 : q % 8 ? .21 : .12);
      }
      const root = chord[0];
      if (half) {
        if (q === 0 || q === 10) bass(t, root, q === 0 ? .85 : .44, .31, true);
      } else if (!stop) {
        if (verse) {
          if (q === 0 || q === 7 || q === 10) bass(t, root, RUN * (q === 0 ? 5.5 : 2.2), .34, false);
          if (q === 6 || q === 14) bass(t, root + (odd ? 7 : 12), RUN * .92, .29, false);
        } else if (big) {
          if (q % 2 === 0) bass(t, root + (q === 6 ? 12 : q === 14 && odd ? 7 : 0), RUN * (q === 14 && !odd ? .91 : 1.83), .35, false);
          if (q === 15 && !odd) bass(t, root + 12, RUN * .87, .24, false);
        } else {
          if (q === 0 || q === 6 || q === 10 || q === 14) bass(t, root + (q === 14 ? 7 : 0), RUN * (q === 0 ? 2.88 : 1.75), .32, false);
          if (q === 3 || q === 8 || (odd && q === 11)) bass(t, root + (q === 3 ? 12 : 0), RUN * (q === 8 ? 1.7 : .87), .26, false);
        }
      }
      if (power && !half && !stop && (q === 0 || q === 6 || q === 10)) {
        for (const pitch of [root + 12, root + 19]) {
          play(duck, t, 'sawtooth', hz(pitch) * .996, .091 * power, RUN * (q ? 3.5 : 5.5), { cut: 2200, end: 780, pan: -.31, hold: .74 });
        }
      }
      if (half || verse) {
        if (q === 0 || q === 10) keys(t, chord, half ? 2.8 : 1.3, half ? .115 : .101, true);
      } else if (q === 3 || q === 10 || (q === 14 && !fill)) {
        keys(t, chord, q === 10 ? .22 : .132, .058 + flow * .031, false);
      }
      for (const [at, n, d] of tune[i]) {
        if (q === at) {
          lead(t, n, d * RUN * .94, (half ? .12 : .177) + .036 * flow, half || (verse && i < 4));
          if (octave && d >= 3) play(gate, t, 'triangle', hz(n + 12), .043 * octave, d * RUN, { hold: .62, pan: -.34 });
        }
      }
      if (!half && !stop && pluck && (q === 5 || q === 7 || q === 13)) {
        play(gate, t, reed, hz(chord[q === 7 ? 4 : 2]), .089 * pluck, .115, { cut: 2300, end: 580, pan: -.38 });
      }
      if (!half && !stop && arp && q % 2 && (odd || big)) {
        const m = chord[1 + ((q >> 1) % 4)] + 12;
        play(gate, t, tine, hz(m), .059 * arp, .22, { pan: q % 4 === 1 ? .5 : -.5 });
      }
    }

    function clap(t, amp) {
      noise(gate, t, amp, .097, 1850, 980, { q: .52, a: .001, pan: -.36 });
      noise(gate, t + .018, amp, .19, 2400, 1170, { q: .62, a: .002, pan: .36, send: room });
    }
    function crowd(t, amp, length) {
      for (const pan of [-.57, .57]) {
        noise(fx, t, amp, length, 510, 1380, { a: length * .35, hold: .62, pan, q: .72 });
      }
    }
    function lastStep(t, q) {
      if (q % 4 === 0) {
        kick(t, .39);
        clap(t, .26);
      }
      if (q % 2 === 0) bass(t, q % 8 === 6 ? 45 : 38, RUN * 1.65, .34, false);
    }
    function cadence(t, i) {
      const chord = [CHORDS.b, CHORDS.c, [38, 57, 62, 66, 74]][i], last = i === 2;
      const soft = !pose.medal || pose.bailed;
      kick(t, soft ? .29 : .51);
      keys(t, chord, last ? 2.8 : .2, soft ? .093 : .13, soft);
      play(gate, t, bassWave, hz(chord[0]), soft ? .22 : .32, last ? 1.6 : .17, { hold: last ? .28 : .65, cut: 1300, end: 390 });
      play(gate, t, soft ? tine : reed, hz([77, 79, 81][i]), soft ? .12 : .16, last ? 2 : .19, { hold: last ? .18 : .48, cut: 3600, end: 870, send: room });
      if (!last) return;
      // A quiet open fifth carries the resolution into the shop crossfade.
      for (const m of [62, 69]) play(gate, t, tine, hz(m), .073, 5.3, { a: .09, hold: .48, send: room });
      if (pose.bailed) {
        play(gate, t + .12, reed, hz(62), .19, .55, { to: hz(50), slide: .39, hold: .57, cut: 1450, end: 420 });
        for (let n = 0; n < 6; n++) clap(t + .57 + n * .153, .19 - n * .014);
      } else if (pose.medal === 'gold') {
        for (const m of [62, 66, 69, 74]) play(gate, t, 'sawtooth', hz(m) * .98, .075, .58,
          { to: hz(m), slide: .042, cut: 3200, end: 650, a: .032, hold: .42, send: room });
        crowd(t, .28, 2.3);
        for (const pan of [-.6, .48]) {
          play(fx, t, tine, 360 + pan * 72, .042, 1.4, { to: 680 + pan * 120, a: .26, hold: .36, pan });
          noise(fx, t, .19, 1.85, 780, 1630, { a: .27, hold: .45, q: 4, pan });
        }
      }
      if (pose.best) shine(t + .17, [6, 8, 10, 13], .13, .065);
    }
    function resolve(e) {
      pose = e;
      track('ending');
    }

    function tick() {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (state && now - lastUpdate > .5) update(null, 0);
      if (!timer) return;
      if (kind === 'ending') {
        if (next < now + .125) {
          cadence(Math.max(now, next), step++);
          next += RUN * 2;
          if (step === 3) {
            kind = 'ended';
            syncTimer();
          }
        }
        return;
      }
      const menu = kind === 'menu', spacing = menu ? SHOP : RUN;
      // Skip missed notes if a frame stalled. The next downbeat stays on the grid.
      if (step === 0 && next < now) next = now + .005;
      if (next < now) {
        const missed = Math.ceil((now - next) / spacing);
        next += missed * spacing;
        step += missed;
      }
      while (next < now + .125) {
        const bar = Math.floor(step / 16), q = step % 16;
        if (kind === 'last') lastStep(next, q);
        else if (kind === 'roll') {
          lastStep(next, q);
          for (const [at, n, d] of CALL) if (at === q) lead(next, n, d * RUN * .91, .16, false);
        } else if (menu) shopStep(next + (q % 2 ? .023 : 0), bar % 8, q);
        else runStep(next + (q % 2 ? .006 : 0), bar, q);
        step++;
        next += spacing;
      }
    }
    function syncTimer() {
      const on = kind !== 'off' && kind !== 'ended' && !paused && !doc?.hidden;
      if (!on && timer) {
        clearInterval(timer);
        timer = null;
      }
      if (on && !timer) {
        next = ctx.currentTime + .033;
        timer = setInterval(safe(tick), 25);
        tick();
      }
    }
    function track(name, blend = false) {
      const leaving = pose || kind === 'roll' || kind === 'last' || rush >= 0 || tailGate;
      if (!blend && leaving && (name === 'run' || name === 'menu')) {
        // A restart can also interrupt the shop crossfade. Override its slower decay.
        if (tailGate) tailGate.gain.setTargetAtTime(0, ctx.currentTime, .009);
        glide(wet.gain, 0, .009);
        glide(effectsBus.gain, 0, .009);
        for (const pool of [notes, hits]) for (const source of pool) source.stop(ctx.currentTime + .07);
        returns();
      }
      tailGate = blend ? gate : null;
      if (gate) glide(gate.gain, 0, blend ? SHOP * 5 : .009);
      if (name === 'run' || name === 'menu') {
        pose = null;
        tickAt = 0;
      }
      dragging = false;
      kind = name;
      step = 0;
      if (name === 'ending') step = pose.bailed || !pose.medal ? 2 : pose.medal === 'bronze' ? 1 : 0;
      rush = -1;
      paused = false;
      layers = previous = {};
      state = null;
      mult = 1;
      tricks = pace = 0;
      greenAt = null;
      glide(shimmer.gain, 0, .02);
      gate = gain(bus, 0);
      duck = gain(gate);
      for (const bed of [wheel, wind, scrape, rail]) glide(bed.level, 0, .023);
      glide(gate.gain, 1, blend ? SHOP * 5 : .018);
      next = ctx.currentTime + .033;
      mix();
      syncTimer();
    }
    function mix() {
      glide(bus.gain, paused || kind === 'off' ? 0 : 1, .025);
    }
    // Let the two surfaces overlap briefly as weight moves between trucks and plates.
    function coping(grind, carve) {
      const lip = state?.lip, id = lip?.trick;
      const air = state?.mode === 'air', hold = state?.mode === 'lip';
      glide(scrape.q, air ? 2.8 : 1.2);
      if (grind) {
        const [metal, ratio, plastic, freq] = CONTACT[id] || CONTACT.fifty;
        const speed = unit(Math.abs(state.vz ?? state.speed) / 4.5);
        const weight = .20 + .115 * speed;
        const single = id === 'axle' || id === 'fiveo';
        glide(rail.level, weight * metal, .024);
        glide(rail.rate, (.62 + .52 * speed) * ratio);
        glide(rail.freq, (880 + 410 * speed) * ratio * (single ? 1.16 : 1));
        glide(scrape.level, weight * plastic, .024);
        glide(scrape.freq, freq + 320 * speed);
      } else {
        glide(rail.level, 0, .024);
        // The plate loop is free in flight. Its moving band follows the actual turn, including coast.
        const turn = air ? unit(Math.hypot(state.spin?.rate || 0, state.flip?.rate || 0) / 720) : 0;
        glide(scrape.level, air ? .31 * turn : hold ? .103 : carve, .024);
        glide(scrape.freq, air ? 440 + 2430 * turn : hold ? (lip?.kind === 'plant' ? 580 : 940) : 2450, .027);
      }

      // Start on entry, even mid-beat. Never queue another cue after the window closes.
      if (!(grind || state?.mode === 'lip') || !lip?.inGreen || id === 'deathdrop') {
        if (greenAt !== null) glide(shimmer.gain, 0, .02);
        greenAt = null;
        return;
      }
      const now = ctx.currentTime;
      if (greenAt === null) {
        glide(shimmer.gain, 1, .014);
        greenAt = now;
        sparkle = 0;
      }
      if (now >= greenAt) {
        const note = [74, 77, 81, 84, 86][sparkle] || (sparkle % 2 ? 81 : 86);
        const level = sparkle < 5 ? .093 : .06;
        play(shimmer, now, tine, hz(note), level, .36, { a: .035, hold: .29, pan: sparkle % 2 ? -.23 : .23 });
        play(shimmer, now, 'sine', hz(note) * 2.007, level * .53, .28, { a: .04 });
        sparkle++;
        greenAt = now + (sparkle < 5 ? .108 : .185);
      }
    }
    function update(s, dt) {
      lastUpdate = ctx.currentTime;
      state = s?.phase === 'done' ? null : s;
      if ((kind === 'run' || kind === 'last' || kind === 'roll') && paused !== !state) {
        paused = !state;
        mix();
        syncTimer();
      }
      if (kind === 'roll' && !dragging && state?.outro?.stage === 'stop') {
        dragging = true;
        const t = ctx.currentTime + .004;
        play(fx, t, reed, 875, .104, .18, { to: 355, slide: .14, hold: .44 });
        noise(fx, t, .31, .56, 2150, 510, { a: .039, hold: .32 });
      }
      const speed = state?.speed || 0, k = unit(speed / 13), load = unit((state?.load - 1) / 3);
      pace += (speed - pace) * (1 - Math.exp(-Math.min(dt || 0, .1)));
      const ground = state?.mode === 'ground', air = state?.mode === 'air', grind = state?.mode === 'grind';
      const vy = unit(Math.abs(state?.vel?.y) / 9);
      // Ease the wheels into contact, then let speed and ramp load take over.
      const exit = ground && state.lip?.exit;
      const contact = exit ? unit(exit.t / .16) * (1 - unit(exit.x)) : 0;
      glide(wheel.rate, .35 + 1.15 * k);
      glide(wheel.freq, 450 + 950 * k + 660 * load);
      glide(wheel.level, ground ? k * (.165 + .125 * load) + .083 * contact : 0, .023);
      glide(wind.freq, 460 + 980 * vy);
      glide(wind.level, air ? .065 + .095 * vy : 0);
      coping(grind, ground ? .09 * k * Math.abs(state.lean || 0) : 0);
    }
    // Short D-minor pentatonic rewards leave space for the next physical hit.
    const scale = [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91, 93];
    function glint(t, index, amp, length = .31, pan = 0) {
      const f = hz(scale[Math.min(index, scale.length - 1)]);
      play(fx, t, tine, f, amp, length, { pan, send: ambience });
      play(fx, t, 'sine', f * 2.006, amp * .39, length * .77, { pan: -pan });
    }
    function shine(t, notes, amp, gap = .056) {
      notes.forEach((n, i) => glint(t + gap * i, n, amp * (.8 + .1 * i), i === notes.length - 1 ? .49 : .195, i % 2 ? .24 : -.24));
    }
    function knock(t, strength, pitch = 1) {
      play(fx, t, 'triangle', 255 * pitch, .40 * strength, .112, { to: 105 * pitch, slide: .038, a: .001 });
      play(fx, t + .007, 'sine', 115 * pitch, .51 * strength, .28, { to: 48 * pitch, slide: .107 });
      noise(fx, t, .55 * strength, .083, 1450, 380, { q: .5, a: .001 });
      noise(fx, t + .024, .35 * strength, .065, 2700, 900, { a: .001, pan: .22, send: ambience });
    }
    function pop(t, amp, pitch) {
      play(fx, t, 'triangle', pitch * .6, amp, .12, { to: pitch, slide: .034 });
      noise(fx, t, .75 * amp, .073, 2400, 4500, { a: .001 });
    }
    function lock(t, e) {
      switches = 0;
      if (e.kind === 'plant') {
        noise(fx, t, .65, .115, 2700, 670, { q: .48, a: .001, send: ambience });
        noise(fx, t + .012, .36, .078, 1320, 370);
        play(fx, t, 'triangle', 270, .30, .11, { to: 135, slide: .032 });
      } else if (e.trick === 'fsstall') {
        knock(t, .54, 1.22);
        noise(fx, t, .33, .24, 1550, 590, { a: .018 });
      } else if (e.trick === 'toestall') {
        knock(t, .44);
        play(fx, t + .012, reed, 385, .18, .092, { to: 930, slide: .077, hold: .75 });
        play(fx, t + .089, tine, 930, .16, .15, { to: 412, slide: .073 });
      } else if (e.kind === 'stall') {
        knock(t, .66, 1.15);
        play(fx, t + .046, 'triangle', 387, .28, .17, { to: 324, slide: .018, send: ambience });
      } else {
        knock(t, .77, 1.35);
        [731, 1177, 2218].forEach((f, i) => play(fx, t, 'sine', f, .149 / (1 + i * .7), .55, { send: ambience }));
      }
      if (e.perfect) glint(t + .042, 8, .165, .39);
    }
    function release(t, e) {
      if (e.trick === 'deathdrop') {
        knock(t, 1.32, .91);
        noise(fx, t + .009, .48, .29, 2100, 235, { q: .53, send: ambience });
        play(fx, t + .032, bassWave, hz(50), .37, .49, { to: hz(38), slide: .09 });
      } else if (e.exit === 'hop') {
        pop(t, .32, 736);
      } else {
        const hand = e.kind === 'plant';
        noise(fx, t, hand ? .21 : .26, .19, hand ? 1380 : 2320, 620, { a: .014, q: .62 });
        if (!hand) play(fx, t, 'sine', 731, .084, .24, { a: .006, send: ambience });
      }
      if (e.exit === 'perfekt') {
        [62, 69, 77].forEach(m => play(fx, t + .014, tine, hz(m), .079, .4, { a: .039, send: ambience }));
      } else if (e.exit === 'sketchy') {
        for (let i = 0; i < 3; i++) play(fx, t + i * .071, 'triangle', 410 - 85 * i, .12, .14, { to: 195 - 36 * i, slide: .05 });
      }
    }
    function event(t, e, s) {
      const impact = unit(e.impact ?? .45);
      switch (e.type) {
        case 'dropin':
          mult = 1;
          tricks = 0;
          knock(t, .74, 1.08);
          noise(fx, t + .02, .235, .42, 350, 2360, { a: .145 });
          break;
        case 'pump': {
          const grade = ['falsch', 'mau', 'auto', 'gut', 'perfekt'].indexOf(e.quality);
          if (grade < 0) break;
          const f = [64, 126, 185, 246, 294][grade];
          play(fx, t, 'triangle', grade ? 104 : 148, .21 + .038 * grade, .25, { to: f, slide: .079 });
          noise(fx, t, .14 + .045 * grade, .2, 380, 540 + grade * 510, { a: .037 });
          if (grade === 2) pop(t + .022, .169, 443);
          if (grade === 3) glint(t + .041, 3, .139);
          if (grade === 4) shine(t + .026, [3, 5], .205, .068);
          break;
        }
        case 'takeoff':
          tricks = 0;
          knock(t, .59, 1.86);
          play(fx, t + .014, 'triangle', 765, .169, .104, { to: 456, slide: .026 });
          noise(fx, t + .009, .44, .066, 3860, 1510, { a: .001, send: ambience });
          noise(fx, t, .144, .33, 1100, 3640, { a: .055 });
          if (e.pop === 'perfekt') shine(t + .082, [6, 8, 10], .162, .053);
          else if (e.pop === 'gut') glint(t + .07, 6, .114);
          break;
        case 'apex':
          glint(t, 6 + Math.floor(unit(e.height / 3) * 4), .096, .92, .26);
          break;
        case 'trick': {
          const n = Math.min(9, 4 + tricks++);
          const id = e.id === 'grab' ? s?.grabTrick : e.id;
          const cloth = { straddle: 1800, straightleg: 2450, zen: 1190 }[id];
          if (cloth) {
            noise(fx, t, .23, .29, cloth, 610, { a: .047, hold: .26, pan: -.18 });
            glint(t + .042, n, .103, .32, .18);
            break;
          }
          const grab = { safety: 2700, liukang: 4700, method: 1750, cannonball: 1050 }[id];
          noise(fx, t, .31, .053, grab || 3340, 1870, { a: .001 });
          if (id === 'liukang') glint(t + .043, n + 3, .11, .16);
          if (id === 'method') glint(t + .043, n - 2, .14, .21);
          if (id === 'cannonball') pop(t + .013, .21, 233);
          glint(t + .005, n, .215, .36, tricks % 2 ? -.21 : .21);
          break;
        }
        case 'land':
          if (e.quality === 'sketchy') {
            knock(t, .55 + impact * .31, 1.24);
            noise(fx, t + .02, .38, .32, 3100, 790, { a: .03 });
            play(fx, t + .027, reed, 960, .15, .137, { to: 385, slide: .096, hold: .45 });
            knock(t + .127, .41, 1.52);
          } else {
            knock(t, .8 + impact * .61);
            noise(fx, t + .013, .33 + .17 * impact, .17, 1930, 230, { q: .65, send: ambience });
            if (e.quality === 'clean' && e.height >= .25 && s?.mode === 'ground' && s.line > 0 && s.line % 5 === 0)
              play(fx, t, 'triangle', hz(38), .23, .31, { a: .112, hold: .49, to: hz(45) });
            if (e.absorb === 'perfekt') shine(t + .049, [0, 3, 5, 8], .208, .046);
            else if (e.absorb === 'gut') shine(t + .039, [0, 3], .134);
            else if (tricks || e.height > 1.5) glint(t + .057, 3, .12, .43);
          }
          break;
        case 'pivot':
          noise(fx, t, .38, .16, 770, 4700, { a: .046, pan: .42 * e.dir });
          noise(fx, t + .055, .32, .151, 4200, 640, { pan: -.42 * e.dir });
          knock(t + .091, .49, 1.49);
          break;
        case 'flipBlocked':
          play(fx, t + .071, reed, 305, .175, .12, { to: 221, slide: .062 });
          play(fx, t + .157, reed, 202, .195, .21, { to: 154, slide: .087 });
          break;
        case 'bail':
          knock(t, 1.03 + .38 * impact, .87);
          noise(fx, t + .033, .58, .63, 3350, 440, { q: .43, a: .019 });
          if (e.reason === 'rotation') {
            knock(t + .147, .72, 1.28);
            knock(t + .373, .70, .83);
            noise(fx, t + .34, .35, .59, 1850, 370, { a: .068, pan: .32 });
            break;
          }
          play(fx, t + .08, reed, 625, .224, .37, { to: 128, slide: .31, hold: .61, send: ambience });
          play(fx, t + .095, 'sawtooth', 310, .22, .35, { to: 65, slide: .29, cut: 1870, end: 320, hold: .58 });
          knock(t + .393, .85, .85);
          pop(t + .54, .212, 432);
          break;
        case 'recover':
          shine(t, [0, 3], .134, .085);
          break;
        case 'lipStart':
          lock(t, e);
          break;
        case 'lipVariant':
          if (e.trick === 'fsstall') { lock(t, e); break; }
          glint(t, Math.min(10, 4 + switches++), .19, .26);
          if (e.trick === 'deathdrop') noise(fx, t, .19, .42, 1700, 320, { a: .13 });
          break;
        case 'lipEnd':
          release(t, e);
          break;
        // A simulation with lip events also emits the legacy grind pair.
        case 'grindStart':
          if (!s?.lip) lock(t, e);
          break;
        case 'grindTick':
          noise(fx, t, .25, .085, 3200, 1400, { a: .001 });
          play(fx, t, 'triangle', 750, .093, .091, { to: 396, slide: .033 });
          break;
        case 'grindEnd':
          if (!s?.lip) release(t, e);
          break;
        case 'mult':
          if (e.value > mult) shine(t + .196, [3, 4 + Math.floor(e.value)], s?.lip?.exit ? .083 : .168, .064);
          else if (e.value < mult) glint(t + .13, 0, .097);
          mult = e.value;
          break;
        case 'record':
          shine(t + .25, [5, 6, 8, 10], .165, .09);
          break;
        case 'time':
          if (e.left === 10) shine(t, [5, 8], .155, .097);
          if (e.left > 0) crowd(t, .055 + .009 * (10 - e.left), e.left === 10 ? 5.6 : 1.32);
          break;
        case 'lastTrick':
          if (kind !== 'run') break;
          track('last');
          for (const m of [50, 57]) play(fx, t, reed, hz(m), .22, .45, { a: .012, hold: .58, cut: 2200, end: 740 });
          break;
        case 'finish':
          if (s?.phase === 'outro' || s?.outro) {
            track('roll');
            next = t + .12;
            crowd(t + .15, .18, 1.95);
          } else resolve(e.result || {});
          break;
        case 'pose':
          poseAt = s?.outro?.t || 0;
          resolve(e);
          break;
        case 'outroEnd':
          track('menu', !!pose && s?.outro?.t - poseAt >= (RS2.Sim?.TUNING?.POSE_HOLD || 2.4) - .05);
          break;
      }
    }
    function ui(t, action) {
      switch (action) {
        case 'click':
          pop(t, .193, 680);
          break;
        case 'tick':
          if (t < tickAt) break;
          tickAt = t + RUN * 2;
          glint(t, pose ? 5 : 8, pose ? .045 : .105, .11);
          break;
        case 'start':
          noise(fx, t, .21, .33, 550, 3400, { a: .14 });
          shine(t, [0, 3, 5], .184, .067);
          break;
        case 'stamp':
          if (pose || kind === 'roll') {
            knock(t, .56, 1.31);
            glint(t + .03, 8, .087, .27);
            break;
          }
          knock(t, 1.07);
          [62, 69, 74].forEach((m) => play(fx, t + .011, reed, hz(m), .146, .26, { cut: 2400, end: 860, hold: .29, send: ambience }));
          glint(t + .093, 10, .158, .48);
          break;
        case 'medal':
          if (pose) { shine(t, [5, 8, 10], .105, .079); break; }
          shine(t, [0, 3, 5, 8, 10, 13], .19, .082);
          [62, 69, 74].forEach((m) => play(fx, t + .41, tine, hz(m), .146, 1.22, { send: ambience }));
          break;
      }
    }
    function resume() {
      if (ctx.state !== 'running' && !doc?.hidden) ctx.resume().catch(() => {});
    }
    function visibility() {
      if (doc.hidden) {
        syncTimer();
        ctx.suspend().catch(() => {});
      } else {
        resume();
        syncTimer();
      }
    }
    return {
      unlock: safe(() => {
        if (!ctx) {
          const AC = root.AudioContext || root.webkitAudioContext;
          if (!AC) return;
          ctx = new AC();
          try {
            build();
            track(kind);
          } catch (e) {
            ctx.close().catch(() => {});
            ctx = null;
            throw e;
          }
          doc?.addEventListener('visibilitychange', safe(visibility));
        }
        resume();
      }),
      setVolumes: safe((v) => {
        if (Number.isFinite(v?.music)) music = unit(v.music);
        if (Number.isFinite(v?.fx)) effects = unit(v.fx);
        if (ctx) levels();
      }),
      setMuted: safe((m) => {
        muted = !!m;
        if (ctx) levels();
      }),
      music: safe((k) => {
        if (k !== 'menu' && k !== 'run' && k !== 'off') return;
        if (!ctx) kind = k;
        else if (kind !== k || k === 'run') track(k);
      }),
      update: safe((st, dt) => {
        if (ctx) update(st, dt);
      }),
      event: safe((e, s) => {
        if (ctx && !doc?.hidden && e) event(ctx.currentTime + .004, e, s);
      }),
      ui: safe((k) => {
        if (ctx && !doc?.hidden) ui(ctx.currentTime + .004, k);
      }),
      _debug: () => ({ ctxState: ctx?.state || 'none', voices: notes.size + hits.size, musicVoices: notes.size, step, kind, timer: !!timer }),
    };
  }
  RS2.Audio = { create };
})(typeof window !== 'undefined' ? window : globalThis);
