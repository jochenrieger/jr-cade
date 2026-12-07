/* Acorn Overdrive · Neon Apex – loop, input, chase camera, HUD and the developed photo.
   The simulation advances in fixed 120 Hz ticks. Each tick also lays one stroke per light onto the tripod's
   exposure, so the photo is a record of the ticks and does not depend on the display's frame rate. */
(function () {
  'use strict';
  const Sim = window.ApexSim, Sc = window.ApexScene, Juno = window.ApexJuno, Sound = window.ApexAudio.Sound;
  const W = Sc.W, H = Sc.H, HW = Sim.W;
  const $ = id => document.getElementById(id);
  const TEST = new URLSearchParams(location.search).has('test');
  const KEY = { best: 'acorn-apex-best', sheet: 'acorn-apex-contact-sheet', sound: 'acorn-apex-sound', count: 'acorn-apex-counter', circuit: 'acorn-apex-circuit' };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be full or blocked */ } },
  };
  const dec = (n, d) => n.toFixed(d == null ? 1 : d);
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const lapClock = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0');
  const kmh = v => Math.round(v * 3.6);
  const clamp = Sim.clamp;
  const NAMES = ['wheelA', 'wheelB', 'tail', 'lamp'];

  const view = $('view'), vg = view.getContext('2d');
  const stage = new Sc.Stage(), cam = new Sc.Camera();
  const snd = new Sound();
  snd.on = store.get(KEY.sound, true);

  let state = 'menu';                 // menu | play | pause | developing | print
  let S = null, T = null, mode = 'race', circuit = store.get(KEY.circuit, 'ring'), pilot = null, V = [], trace = null;
  if (!Sim.CIRCUITS.some(c => c.id === circuit)) circuit = 'ring';
  let acc = 0, last = 0, wall = 0, dpr = 1, vw = 0, vh = 0, quality = 1, slow = 0, manual = false;
  const input = { crouch: false, dir: 0, tail: false, boost: false, brake: false };
  const keys = new Set(), touch = { left: false, right: false, up: false, down: false, pump: false, tail: false };
  const fx = { camX: 0, camY: 0, shake: 0, rush: 0, flash: 0, lamps: 0, gain: 0, gainT: 0, orbit: 0 };
  let particles = [], finishShot = null, photo = null, callTimer = 0, mapBase = null, lastPlace = 0;
  const F = {}, Q2 = {}, P = {}, P2 = {};

  // ---- layout ----------------------------------------------------------------------------------
  function layout() {
    dpr = Math.min(2, window.devicePixelRatio || 1) * quality; vw = window.innerWidth; vh = window.innerHeight;
    view.width = Math.round(vw * dpr); view.height = Math.round(vh * dpr);
  }

  // ---- session ---------------------------------------------------------------------------------
  function setState(next) {
    state = next;
    const od = S && S.player.od > 0 && next === 'play';
    document.body.className = 'is-' + next + (document.body.classList.contains('touch') ? ' touch' : '') + (od ? ' overdrive' : '');
    $('menu').hidden = next !== 'menu';
    $('hud').hidden = !(next === 'play' || next === 'pause');
    $('pause').hidden = next !== 'pause';
    $('print').hidden = next !== 'print';
    $('touch').hidden = !(next === 'play' && document.body.classList.contains('touch'));
  }
  function shutter(then) {
    const el = $('shutter');
    el.classList.add('closed'); snd.shutter();
    setTimeout(() => { then(); requestAnimationFrame(() => el.classList.remove('closed')); }, TEST ? 0 : 190);
  }
  function mount(sim) {
    S = sim; T = S.track;
    V = S.racers.map(R => ({ R, rig: new Juno.Rig(R.kind), tr: [new Sc.Trail(110), new Sc.Trail(110), new Sc.Trail(130)], prev: [{}, {}, {}, {}], F: {}, z: 0 }));
    trace = new Sc.Trace(T);
    stage.open(T); particles = []; finishShot = null; fx.camX = S.player.x; fx.camY = 0; fx.shake = 0; fx.rush = 0; fx.flash = 0; fx.lamps = 0; lastPlace = 0;
    mapBase = null;
  }
  /** A pilot's race behind the title. */
  function demo() {
    mount(Sim.create({ track: circuit, seed: 7 }));
    S.tick = -90; pilot = Sim.pilotOpts({ skill: 1, acorns: true });
  }
  function attract() { demo(); setState('menu'); renderMenu(); }
  function begin(m, seed, id) {
    mode = m; if (id) circuit = id;
    mount(Sim.create({ track: circuit, laps: m === 'race' ? undefined : 0, seed: seed == null ? (Date.now() & 0x7fffffff) : seed }));
    pilot = null; acc = 0;
    $('hudOf').textContent = '/' + S.racers.length; $('hudRank').hidden = m !== 'race';
    hud.reset();
    setState('play');
    snd.setLevel(0, false); snd.play('game'); snd.hush(false);
  }
  function start(m, seed, id) { wake(); shutter(() => begin(m, seed, id)); }
  function pause() { if (state === 'play') { setState('pause'); snd.roll(0, false); snd.hush(true); $('pauseInfo').textContent = 'The shutter stays open. ' + (mode === 'race' ? 'Lap ' + Math.max(1, S.player.lap) + ' of ' + S.laps + '.' : clock(S.time) + ' on the clock.'); } }
  function resume() { if (state === 'pause') { setState('play'); acc = 0; snd.hush(false); } }
  function finish() {
    if (state === 'developing' || state === 'print') return;
    state = 'developing'; snd.stop(); snd.setLevel(0, false);
    shutter(() => { develop(); setState('print'); snd.flash(); snd.hush(false); snd.play('menu'); });
  }

  // ---- input -----------------------------------------------------------------------------------
  function readInput() {
    input.crouch = keys.has('Space') || touch.pump;
    input.dir = ((keys.has('ArrowRight') || keys.has('KeyD') || touch.right) ? 1 : 0) - ((keys.has('ArrowLeft') || keys.has('KeyA') || touch.left) ? 1 : 0);
    input.boost = keys.has('ArrowUp') || keys.has('KeyW') || touch.up;
    input.brake = keys.has('ArrowDown') || keys.has('KeyS') || touch.down;
    input.tail = keys.has('KeyT') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.tail;
  }
  const HELD = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  window.addEventListener('keydown', e => {
    if (e.repeat) { if (HELD.includes(e.code)) e.preventDefault(); return; }
    const modal = !$('help').hidden;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (modal) closeHelp(); else if (state === 'play') pause(); else if (state === 'pause') resume();
      return;
    }
    if (e.code === 'KeyM') { toggleSound(); return; }
    if (modal) return;
    if (e.code === 'Enter' || e.code === 'Space') {
      const tag = document.activeElement && document.activeElement.tagName;
      if (state === 'menu' && (tag === 'BUTTON' || (tag === 'A' && e.code === 'Enter'))) return;
      if (state === 'menu') { e.preventDefault(); start('race'); return; }
      if (state === 'print' && e.code === 'Enter') { start(mode); return; }
    }
    if (state === 'play') { keys.add(e.code); if (HELD.includes(e.code)) e.preventDefault(); }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); for (const k in touch) touch[k] = false; if (state === 'play') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });

  function enableTouch() {
    if (document.body.classList.contains('touch')) return;
    document.body.classList.add('touch'); $('touch').hidden = state !== 'play'; layout();
  }
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) enableTouch();
  window.addEventListener('touchstart', enableTouch, { passive: true, once: true });
  for (const b of document.querySelectorAll('#touch button')) {
    const k = b.dataset.k;
    const set = on => e => { e.preventDefault(); touch[k] = on; b.classList.toggle('down', on); if (on && b.setPointerCapture) { try { b.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } } };
    b.addEventListener('pointerdown', set(true)); b.addEventListener('pointerup', set(false)); b.addEventListener('pointercancel', set(false));
    b.addEventListener('contextmenu', e => e.preventDefault());
  }

  // ---- HUD -------------------------------------------------------------------------------------
  const hud = {
    cache: {},
    put(id, text) { if (this.cache[id] !== text) { this.cache[id] = text; $(id).textContent = text; } },
    until: 0,
    reset() { this.cache = {}; this.until = 0; $('hudCall').className = 'hud-call'; this.update(); },
    /** A call-out in the middle of the frame. A minor one is small and never talks over a major one. */
    call(title, sub, cls, ms, minor) {
      const el = $('hudCall'), now = performance.now();
      if (minor && now < this.until) return;
      if (minor) cls = (cls || '') + ' minor'; else this.until = now + (ms || 1500);
      el.firstElementChild.textContent = title; el.lastElementChild.textContent = sub || '';
      el.className = 'hud-call show ' + (cls || '');
      clearTimeout(callTimer); callTimer = setTimeout(() => el.classList.remove('show'), ms || 1500);
    },
    update() {
      if (!S) return;
      const R = S.player, race = mode === 'race';
      this.put('hudLap', race ? 'Lap ' + clamp(R.lap, 1, S.laps) + '/' + S.laps : 'Bulb · Lap ' + Math.max(1, R.lap));
      this.put('hudTime', lapClock(Math.max(0, R.finished ? R.finishTime : S.time)));
      this.put('hudPlace', 'P' + R.place);
      this.put('hudSpeed', String(kmh(R.v)));
      const flow = Math.min(R.chain, Sim.FLOW_MAX);
      this.put('hudChain', R.chain > 0 ? 'Flow ' + R.chain + (flow >= Sim.FLOW_MAX ? ' · max' : '') : '');
      const pips = $('hudAcorns').querySelectorAll('.pips i');
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < R.pips);
      const od = R.od > 0;
      $('hudAcorns').classList.toggle('drive', od); $('hudAcorns').classList.toggle('ready', R.odReady);
      this.put('hudAcornLabel', od ? 'Overdrive ' + dec(R.od) + ' s' : R.odReady ? (document.body.classList.contains('touch') ? 'Overdrive · tap ▲' : 'Overdrive · press ↑') : 'Acorns');
      if (od) $('hudOd').style.width = Math.min(100, R.od / Sim.OD_TIME * 100) + '%';
      $('touchBoost').classList.toggle('go', R.odReady);
      const cue = R.c > 0.3 ? Sim.pumpCue(R) : 0, go = cue > 0.3 && R.c > 0.5;
      $('hudPump').style.width = Math.round(cue * 100) + '%';
      $('hudMeter').classList.toggle('go', go); $('touchPump').classList.toggle('go', go);
      this.put('hudGain', fx.gainT > 0 ? '+' + kmh(fx.gain) + ' km/h' : R.boostT > 0.05 ? 'Boost' : '');
      $('hudTow').classList.toggle('on', R.draft > 0.5);
      document.body.classList.toggle('overdrive', od && state === 'play');
      // one line of coaching until the player has shown each skill once
      const st = R.stats, tap = document.body.classList.contains('touch');
      let hint = '';
      if (S.time < 0) hint = 'Hold ' + (tap ? 'PUMP' : 'Space') + ' and let go on green for a launch';
      else if (st.pumps < 2 && S.time > 2) hint = 'Juno pumps a bit on her own. For real speed: hold ' + (tap ? 'PUMP' : 'Space') + ' on the straight, let go in the berm';
      else if (st.scrapes > 2 && !R.rudder && st.pumps >= 2 && S.time < 40) hint = 'Running wide? Hold ' + (tap ? 'TAIL' : 'T') + ' in the berm: the tail is a rudder';
      else if (st.rolls === 0 && R.air && R.air.kick) hint = tap ? 'In the air: hold ◀ or ▶ for a barrel roll, let go and she levels out' : 'In the air: hold ← or → for a barrel roll, let go and she levels out';
      this.put('hudHint', hint);
      this.map();
    },
    map() {
      const c = $('hudMap'), g = c.getContext('2d'), b = T.box, pad = 10;
      const sc = Math.min((c.width - 2 * pad) / (b.maxX - b.minX), (c.height - 2 * pad) / (b.maxZ - b.minZ));
      const mx = x => c.width / 2 + (x - b.cx) * sc, mz = z => c.height / 2 - (z - b.cz) * sc;
      if (!mapBase) {
        mapBase = Sc.canvas(c.width, c.height); const m = mapBase.getContext('2d');
        m.lineJoin = 'round'; m.beginPath();
        for (let i = 0; i <= T.n; i += 3) { const j = Math.min(i, T.n); if (i) m.lineTo(mx(T.X[j]), mz(T.Z[j])); else m.moveTo(mx(T.X[j]), mz(T.Z[j])); }
        m.closePath(); m.strokeStyle = 'rgba(207,217,255,.2)'; m.lineWidth = 7; m.stroke(); m.strokeStyle = 'rgba(207,217,255,.85)'; m.lineWidth = 1.6; m.stroke();
        m.fillStyle = '#fff'; m.fillRect(mx(T.X[0]) - 4, mz(T.Z[0]) - 1.5, 8, 3);
      }
      g.clearRect(0, 0, c.width, c.height); g.drawImage(mapBase, 0, 0);
      for (let i = V.length - 1; i >= 0; i--) {
        const R = V[i].R; Sim.point(T, R.s, R.x, 0, P);
        g.fillStyle = i ? Sc.RIVAL_LIGHTS[R.kind].wheelA : '#ffffff'; g.beginPath(); g.arc(mx(P.x), mz(P.z), i ? 3.2 : 5, 0, 7); g.fill();
        if (!i) { g.strokeStyle = Sc.GELS[R.gel].wheelA; g.lineWidth = 2.4; g.stroke(); }
      }
    },
  };

  // ---- light -----------------------------------------------------------------------------------
  function coloursOf(R) {
    if (R.id !== 0) return R.mode === 'bail' ? BAIL : Sc.RIVAL_LIGHTS[R.kind];
    if (R.mode === 'bail') return BAIL;
    if (R.od > 0) { const i = Math.floor(S.time * 11) % 24; OD.wheelA = RAINBOW[i]; OD.wheelB = RAINBOW[(i + 5) % 24]; OD.tail = RAINBOW[(i + 13) % 24]; return OD; }
    return Sc.GELS[R.gel];
  }
  const BAIL = { wheelA: '#ff3b30', wheelB: '#ff3b30', tail: '#ff5a3c', lamp: '#ffd0c8' };
  // Overdrive runs through the spectrum in 24 steps
  const RAINBOW = Array.from({ length: 24 }, (_, i) => {
    const h = i / 24 * 6, f = n => { const k = (n + h) % 6; return Math.round(255 * (0.2 + 0.8 * (1 - Math.max(0, Math.min(k, 4 - k, 1))))).toString(16).padStart(2, '0'); };
    return '#' + f(5) + f(3) + f(1);
  });
  const OD = { wheelA: '#ffffff', wheelB: '#ffffff', tail: '#ffffff', lamp: '#ffffff' };
  function rampOf(R) {
    if (R.air) return 0;
    for (const k of T.kickers) { const d = Sim.ahead(T, R.s, k.s); if (d < k.len && Math.abs(R.x - k.x) < k.w / 2) return Sim.KICK_H * d / k.len; }
    return 0;
  }
  /** Where a racer stands in the world, with the right and up axes of the plane she is drawn in. */
  function frameOf(R, o) {
    Sim.point(T, R.s, R.x, R.y + rampOf(R), o);
    const cb = Math.cos(o.bank), sb = Math.sin(o.bank), c = Math.cos(o.th), sn = Math.sin(o.th);
    o.rx = c * cb; o.ry = sb; o.rz = -sn * cb; o.ux = -c * sb; o.uy = cb; o.uz = sn * sb;
    return o;
  }
  function paintLights(v, dim) {
    const R = v.R, rig = v.rig, f = frameOf(R, v.F), col = coloursOf(R), me = R.id === 0;
    const flick = R.mode === 'bail' ? 0.25 + 0.75 * Math.abs(Math.sin(S.tick * 1.7)) : 1, wide = R.od > 0 ? 1.5 : 1, a = (me ? 1 : 0.28) * flick * dim;
    const live = S.time > 0;
    for (let i = 0; i < 4; i++) {
      const q = rig.frame(rig.lights[NAMES[i]], Q2), x = f.x + f.rx * q.x + f.ux * q.y, y = f.y + f.ry * q.x + f.uy * q.y, z = f.z + f.rz * q.x + f.uz * q.y, p = v.prev[i];
      if (p.ok && live) {
        if (i === 2) {                                   // the brush: a soft band with a bright thread in it
          stage.light(p.x, p.y, p.z, x, y, z, col.tail, 0.2 * wide, 0.13 * a, 0.7 * wide, 0.07 * a);
          stage.light(p.x, p.y, p.z, x, y, z, col.tail, 0.05, 0.36 * a);
        } else if (i === 3) { if (me) stage.light(p.x, p.y, p.z, x, y, z, col.lamp, 0.04, 0.3 * a, 0.25, 0.03 * a); }
        else stage.light(p.x, p.y, p.z, x, y, z, col[NAMES[i]], 0.08 * wide, 0.5 * a, 0.45 * wide, 0.08 * a);
      }
      p.x = x; p.y = y; p.z = z; p.ok = true;
      if (i < 3 && (S.tick & 1) === 0) v.tr[i].push(x, y, z);
    }
  }
  function sparks(x, y, n, col, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random());
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.4, life, max: life, col, size: 1 + Math.random() * 2 });
    }
  }
  function screenOf(R, o) { const f = frameOf(R, F); return cam.project(f.x, f.y + 0.3, f.z, o) ? o : null; }

  function onEvent(e) {
    const live = state === 'play';
    if (e.type === 'end') { if (live) finish(); else if (state === 'menu') demo(); return; }
    if (e.type === 'count') { fx.lamps = e.n === 3 ? 1 : e.n === 2 ? 3 : 5; if (live) { snd.count(false); hud.call(String(e.n), '', 'count', 800); } return; }
    if (e.type === 'go') { fx.lamps = 6; if (live) { snd.count(true); hud.call('Go', '', 'count go', 900); } return; }
    if (e.r !== 0) {
      if (e.type === 'bump' && e.o === 0 && live) { snd.bump(); fx.shake = 4; }
      return;
    }
    const R = S.player, v = V[0], at = screenOf(R, P2), gel = Sc.GELS[R.gel];
    if (e.type === 'pump') {
      v.rig.pump = Math.min(1, e.gain / 6);
      if (at) sparks(at.x, at.y + 20, Math.round(4 + e.gain * 2), gel.wheelA, 120 + e.gain * 30, 0.4);
      if (!e.auto) { fx.pump = Math.min(1, e.gain / 5); fx.rush = Math.max(fx.rush, 0.5 * fx.pump); }
      if (live) { snd.pump(e.gain / 5); if (!e.auto) { fx.gain = e.gain; fx.gainT = 1.1; if (e.good) snd.airNote(Math.min(7, R.chain - 1), 0.6); } }
    } else if (e.type === 'launch') { fx.rush = 1; if (live) { snd.boost(false); hud.call(e.quality > 0.9 ? 'Perfect Launch' : 'Good Launch', '', '', 1000, true); } }
    else if (e.type === 'takeoff') { if (live && e.kick) { snd.clack(); if (e.pop > 0.6) hud.call('Pop', '', '', 700, true); } }
    else if (e.type === 'whipStart') { if (live) snd.whip(); }
    else if (e.type === 'touch') { if (live) snd.land(true); }
    else if (e.type === 'acorn') {
      const a = S.acorns[e.id]; Sim.point(T, a.s, a.x, a.h, P);
      stage.flare(P.x, P.y, P.z, Sc.GELS[e.gel].wheelA, 2.4, 0.5);
      if (at) sparks(at.x, at.y, 22, Sc.GELS[e.gel].wheelA, 240, 0.6);
      if (live) { snd.acorn(); if (e.air) hud.call('Acorn', 'Land it', '', 900, true); }
    } else if (e.type === 'odReady') { if (live) hud.call('Overdrive Ready', document.body.classList.contains('touch') ? 'Tap ▲ on a straight' : 'Press ↑ on a straight', 'drive', 2000); }
    else if (e.type === 'overdrive') { fx.rush = 1; fx.flash = 0.5; if (live) { snd.boost(true); hud.call('Overdrive', Sim.OD_TIME + ' seconds of full spectrum', 'drive', 1800); } }
    else if (e.type === 'pad') { fx.rush = Math.max(fx.rush, 0.8); if (live) snd.pad(); }
    else if (e.type === 'sling') { fx.rush = Math.max(fx.rush, 0.6); if (live) { snd.boost(false); hud.call('Slingshot', '', '', 800, true); } }
    else if (e.type === 'draft') { if (live) snd.tow(); }
    else if (e.type === 'bank') {
      if (at) sparks(at.x, at.y + 24, e.result === 'clean' ? 12 : 22, e.result === 'clean' ? '#ffffff' : '#ff8a5c', 170, 0.35);
      if (!live) return;
      snd.land(e.result === 'clean');
      if (e.result !== 'clean') fx.shake = 6; else if (e.boost > 0) { fx.rush = Math.max(fx.rush, 0.7); snd.boost(false); }
      const tricks = e.items.filter(i => i.k !== 'acorn').map(i => i.label), ac = e.items.find(i => i.k === 'acorn');
      const title = tricks.length ? tricks.join(' + ') : ac ? ac.label : 'Landed';
      const note = e.result === 'clean' ? (e.boost > 0 ? '+' + dec(e.boost) + ' s boost' : 'Banked') + (e.perfect ? ' · perfect landing' : '') : 'Sketchy: no boost, lost speed';
      hud.call(title, note + (tricks.length && ac ? ' · ' + ac.label : ''), e.result === 'clean' ? '' : 'bad', 1700);
    } else if (e.type === 'bail') {
      fx.shake = 14; if (at) sparks(at.x, at.y, 30, '#ff5a3c', 260, 0.6);
      if (live) { snd.bail(); hud.call('Bail', e.reason === 'whip' ? 'Tail Whip barely started' : 'Roll came down off-axis', 'bad', 1700); }
    } else if (e.type === 'scrape') {
      fx.shake = Math.max(fx.shake, 3 + e.hit * 1.4);
      const f = v.F;
      for (let i = 0; i < 5; i++) stage.light(f.x, f.y + 0.4, f.z, f.x + (Math.random() - 0.5) * 1.6, f.y + 0.4 + Math.random() * 1.4, f.z + (Math.random() - 0.5) * 1.6, '#ffd9a0', 0.03, 0.5);
      if (at) sparks(at.x + e.side * 40, at.y + 20, 16 + Math.round(e.hit * 3), '#ffd9a0', 260, 0.45);
      if (live) snd.scrape(e.hit);
    } else if (e.type === 'chainLost') { if (live) hud.call('Flow Broken', e.why === 'rail' ? 'Stay off the rail' : 'Back on your skates', 'bad', 1100); }
    else if (e.type === 'lap') {
      trace.wipe(e.lap + 1);
      if (!live || e.lap === 0 || e.finished) return;
      snd.lap(e.best);
      const next = e.lap + 1;
      hud.call(mode === 'race' ? (next === S.laps ? 'Final Lap' : 'Lap ' + next + '/' + S.laps) : 'Lap ' + next, lapClock(e.time) + (e.best && e.lap > 1 ? ' · best lap' : ''), '', 1500);
    } else if (e.type === 'place') {
      if (live && lastPlace && e.place < lastPlace) snd.airNote(7 - e.place, 0.5);
      lastPlace = e.place;
    } else if (e.type === 'finish') {
      finishShot = V.map(x => ({ pose: x.rig.snapshot(), F: Object.assign({}, frameOf(x.R, {})), col: Object.assign({}, coloursOf(x.R)), me: x.R.id === 0 }));
      fx.flash = 1; fx.orbit = 0;
      if (live) { snd.flash(); snd.lap(true); hud.call(e.place === 1 ? 'Winner' : 'P' + e.place, lapClock(e.time), e.place === 1 ? 'drive' : '', 2200); }
    }
  }

  function tick() {
    const R = S.player;
    if (pilot) Sim.pilot(S, R, input, pilot); else readInput();
    Sim.step(S, input);
    for (const v of V) { v.rig.step(v.R, Sim.DT); paintLights(v, pilot ? 0.8 : 1); }
    if (!R.air && R.mode === 'ride' && S.time > 0 && !R.finished) trace.mark(R.lap, R.s, R.x, R.od > 0 ? (S.tick >> 4) % Sc.GELS.length : R.gel);
    for (let i = 0; i < S.events.length; i++) onEvent(S.events[i]);
    S.events.length = 0;
    if (state !== 'play') return;
    if (S.tick % 12 === 0) {
      snd.roll(R.v, !R.air, R.draft > 0.5);
      snd.setLevel(R.chain >= 3 ? 2 : R.chain >= 1 ? 1 : 0, R.od > 0);
    }
  }

  // ---- camera ----------------------------------------------------------------------------------
  function aim(dt, w, h) {
    const R = S.player, menu = state === 'menu', tall = Math.max(0, 1 - w / h);
    const rush = Math.max(fx.rush, R.od > 0 ? 1 : 0, R.boostT > 0 ? 0.6 : 0, clamp((R.v - 30) / 20, 0, 1) * 0.7);
    fx.rushS = (fx.rushS || 0) + (rush - (fx.rushS || 0)) * Math.min(1, 5 * dt);
    let back = 7.6 + tall * 4.5 + (menu ? 3.5 : 0), up = 2.7 + tall * 1.9 + (menu ? 1.3 : 0);
    fx.camX += (R.x * 0.84 - fx.camX) * Math.min(1, 6 * dt);
    fx.camY += ((R.y * 0.6 + rampOf(R)) - fx.camY) * Math.min(1, 7 * dt);
    let side = 0;
    if (R.finished) {                                    // past the line the camera swings out to her side
      fx.orbit = Math.min(1, fx.orbit + dt / 1.2); const o = fx.orbit * fx.orbit * (3 - 2 * fx.orbit);
      back -= 3.2 * o; side = 7 * o; up -= 0.9 * o;
    }
    const cs = R.s - back, cx = clamp(fx.camX + side, -(HW + (R.finished ? 3 : -1.2)), HW - 1.2);
    fx.camS = cs;
    Sim.point(T, cs, cx, up + fx.camY, P);
    const px = P.x, py = P.y, pz = P.z, bank = P.bank;
    const lead = R.finished ? 2 : 13;
    Sim.point(T, R.s + lead, R.x * (R.finished ? 1 : 0.55), 1.0 + R.y * 0.55 + fx.camY * 0.4, P);
    const jx = fx.shake ? (Math.random() - 0.5) * fx.shake * 0.012 : 0, jy = fx.shake ? (Math.random() - 0.5) * fx.shake * 0.012 : 0;
    cam.look(px, py + jy, pz, P.x + jx, P.y, P.z, bank * 0.6 + R.lean * 0.05);
    const fov = (62 + 16 * fx.rushS) * Math.PI / 180;
    cam.f = Math.min((h / 2) / Math.tan(fov / 2), (w / 2) / Math.tan(0.5));
    cam.cx = w / 2; cam.cy = h * 0.47; cam.near = 0.5;
  }

  // ---- drawing ---------------------------------------------------------------------------------
  function drawRacer(g, c, v, pal, col, ghost) {
    const f = v.F, pose = v.pose || v.rig;
    if (!c.project(f.x, f.y, f.z, P)) return;
    const k = P.k, ox = P.x, oy = P.y;
    const exx = k * (f.rx * c.rx + f.ry * c.ry + f.rz * c.rz), exy = -k * (f.rx * c.ux + f.ry * c.uy + f.rz * c.uz);
    const eyx = k * (f.ux * c.rx + f.uy * c.ry + f.uz * c.rz), eyy = -k * (f.ux * c.ux + f.uy * c.uy + f.uz * c.uz);
    g.globalCompositeOperation = 'lighter';
    if (k < 9) { Sc.halo(g, ox, oy - 0.5 * k, Math.max(3, 1.4 * k), col.wheelA, 0.9); g.globalCompositeOperation = 'source-over'; return; }
    Sc.halo(g, ox + 0.9 * eyx, oy + 0.9 * eyy, 1.5 * k, col.tail, ghost ? 0.5 : 0.22);
    g.globalCompositeOperation = 'source-over';
    g.save(); g.transform(exx, exy, eyx, eyy, ox, oy);
    Juno.draw(g, pose, pal, col);
    g.restore();
    g.globalCompositeOperation = 'lighter';
    const L = pose.lights, rig = v.rig;
    for (let i = 0; i < 4; i++) {
      const q = rig.frame.call(pose, L[NAMES[i]], Q2), x = ox + q.x * exx + q.y * eyx, y = oy + q.x * exy + q.y * eyy;
      Sc.halo(g, x, y, (i === 3 ? 0.16 : i === 2 ? 0.36 : 0.3) * k * (v.R && v.R.od > 0 ? 1.5 : 1), col[NAMES[i]], i === 3 ? 0.7 : 0.95);
    }
    g.globalCompositeOperation = 'source-over';
  }
  function drawShadow(g, c, R) {
    Sim.point(T, R.s, R.x, rampOf(R) + 0.02, P);
    if (!c.project(P.x, P.y, P.z, P2) || P2.k < 9) return;
    const s = clamp(1 - R.y / 6, 0.25, 1);
    g.save(); g.translate(P2.x, P2.y); g.rotate(c.roll - P.bank); g.scale(1, 0.26);
    const r = 0.55 * P2.k * (0.6 + 0.4 * s), sh = g.createRadialGradient(0, 0, 0, 0, 0, r);
    sh.addColorStop(0, 'rgba(0,0,6,' + (0.6 * s).toFixed(2) + ')'); sh.addColorStop(1, 'rgba(0,0,6,0)');
    g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
  }

  function render(dt) {
    fx.shake = Math.max(0, fx.shake - dt * 40); fx.pump = Math.max(0, (fx.pump || 0) - dt * 2.4); fx.rush = Math.max(0, fx.rush - dt * 1.4); fx.flash = Math.max(0, fx.flash - dt * 1.8); fx.gainT = Math.max(0, fx.gainT - dt);
    vg.setTransform(dpr, 0, 0, dpr, 0, 0); vg.globalCompositeOperation = 'source-over'; vg.globalAlpha = 1;
    aim(dt, vw, vh);
    const R = S.player, G = Sc.geometry(T), env = { wall, lamps: fx.lamps, reach: 190 };
    Sc.drawSky(vg, cam, vw, vh, Math.max(0, S.time), 0, 0);
    const from = ((Math.floor(Sim.ahead(T, fx.camS, 0) / G.step) - 1) % G.nR + G.nR) % G.nR;
    const reach = quality < 0.8 ? 170 : 230, list = Sc.chaseSegs(T, from, reach);
    Sc.drawReflections(vg, cam, T, wall);
    Sc.drawFarRails(vg, cam, T, from, list.count);
    Sc.drawTrack(vg, cam, T, list.segs, env);
    vg.globalCompositeOperation = 'lighter';
    trace.draw(vg, cam, T, from, Math.min(G.nR - 1, Math.round(150 / G.step)), 0.3);
    for (const v of V) {
      const col = coloursOf(v.R), me = v.R.id === 0, wide = (v.R.od > 0 ? 1.5 : 1) * (me ? 1 + 0.9 * (fx.pump || 0) : 1);   // a pump flares her trails
      v.tr[0].draw(vg, cam, col.wheelA, 0.07 * wide, me ? 0.95 : 0.8, 5); v.tr[1].draw(vg, cam, col.wheelB, 0.07 * wide, me ? 0.95 : 0.8, 5);
      v.tr[2].draw(vg, cam, col.tail, 0.15 * wide, me ? 0.5 : 0.4, 3.5);
    }
    vg.globalCompositeOperation = 'source-over';
    // acorns, the photographer and the field, farthest first
    const list2 = [];
    for (const a of S.acorns) { if (a.got || state === 'menu') continue; Sim.point(T, a.s, a.x, a.h, P); if (cam.project(P.x, P.y, P.z, P2) && P2.z < 260) list2.push({ z: P2.z, a, x: P2.x, y: P2.y, k: P2.k }); }
    if (cam.project(stage.spot.x, stage.spot.y, stage.spot.z, P2) && P2.z < 200) list2.push({ z: P2.z, ph: true, x: P2.x, y: P2.y, k: P2.k });
    for (const v of V) { const f = v.F; v.z = (f.x - cam.px) * cam.fx + (f.y - cam.py) * cam.fy + (f.z - cam.pz) * cam.fz; if (v.z > cam.near) list2.push(v); }
    list2.sort((p, q) => q.z - p.z);
    const next = Sc.GELS[(R.gel + 1) % Sc.GELS.length].wheelA;
    for (const it of list2) {
      if (it.a) Sc.drawAcorn(vg, it.x, it.y, it.k, next, wall);
      else if (it.ph) Sc.photographer(vg, it.x, it.y, it.k);
      else { drawShadow(vg, cam, it.R); drawRacer(vg, cam, it, it.rig.look.pal, coloursOf(it.R)); }
    }
    // pump cue under her skates
    const cue = R.c > 0.4 ? Sim.pumpCue(R) : 0;
    if (cue > 0.05 && state === 'play') { const o = screenOf(R, P2); if (o) { vg.globalCompositeOperation = 'lighter'; Sc.halo(vg, o.x, o.y + 0.1 * o.k, (0.8 + 1.4 * cue) * o.k, Sc.GELS[R.gel].wheelA, 0.5 * cue); vg.globalCompositeOperation = 'source-over'; } }
    // speed: streaks from the vanishing point
    const rush = fx.rushS || 0;
    if (rush > 0.08 && state !== 'pause') {
      vg.globalCompositeOperation = 'lighter'; vg.lineCap = 'round';
      const n = Math.round(26 * rush), reachR = Math.hypot(vw, vh) * 0.6;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r0 = reachR * (0.3 + Math.random() * 0.5), r1 = r0 + reachR * (0.08 + 0.2 * rush) * Math.random();
        vg.strokeStyle = 'rgba(214,226,255,' + (0.05 + 0.16 * rush * Math.random()).toFixed(3) + ')'; vg.lineWidth = 1 + Math.random() * 1.6;
        vg.beginPath(); vg.moveTo(cam.cx + Math.cos(a) * r0, cam.cy + Math.sin(a) * r0); vg.lineTo(cam.cx + Math.cos(a) * r1, cam.cy + Math.sin(a) * r1); vg.stroke();
      }
      vg.globalCompositeOperation = 'source-over';
    }
    vg.globalCompositeOperation = 'lighter';
    for (const p of particles) { const a = p.life / p.max; vg.globalAlpha = a; vg.fillStyle = p.col; vg.beginPath(); vg.arc(p.x, p.y, p.size * (0.5 + a), 0, 7); vg.fill(); }
    vg.globalAlpha = 1;
    if (fx.flash > 0.01) { vg.fillStyle = 'rgba(255,244,226,' + (0.5 * fx.flash).toFixed(3) + ')'; vg.fillRect(0, 0, vw, vh); }
    vg.globalCompositeOperation = 'source-over';
    Sc.drawVignette(vg, vw, vh, 0.5 + 0.2 * rush);
  }

  function updateParticles(dt) {
    if (!particles.length) return;
    for (const p of particles) { p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now; wall += dt;
    if ((state === 'play' || state === 'menu') && !(manual && state === 'play')) {
      acc += dt;
      let n = 0;
      while (acc >= Sim.DT && n++ < 14 && (state === 'play' || state === 'menu')) { tick(); acc -= Sim.DT; }
      if (state === 'play') hud.update();
      // a display that cannot keep up gets a coarser canvas
      slow = dt > 0.03 ? slow + 1 : Math.max(0, slow - 0.25);
      if (slow > 50 && quality > 0.55 && !TEST) { quality -= 0.15; slow = 0; layout(); }
    }
    updateParticles(dt);
    if (state !== 'print' && S) render(dt);
  }

  // ---- developing the photo --------------------------------------------------------------------
  function develop() {
    const B = 80, CAP = 190, c = Sc.canvas(W + 2 * B, H + B + CAP), g = c.getContext('2d');
    const R = S.player, st = R.stats, pc = stage.cam, race = mode === 'race' && R.finished, dnf = mode === 'race' && !R.finished;
    g.fillStyle = '#efe7d4'; g.fillRect(0, 0, c.width, c.height);
    g.save(); g.translate(B, B); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    const secs = Math.max(1, S.time);
    Sc.drawSky(g, pc, W, H, secs, Math.max(0.03, secs * Sc.STAR_RATE), Math.min(1, secs / Sc.BEAM_PERIOD / 3));
    Sc.drawTrack(g, pc, T, Sc.allSegs(T, pc), { wall: 0.3, lamps: 6, reach: 520 });
    g.globalCompositeOperation = 'lighter';
    g.drawImage(stage.glow, 0, 0, W, H); g.globalAlpha = 0.35; g.drawImage(stage.glow, 0, 0, W, H); g.globalAlpha = 1; g.drawImage(stage.exposure, 0, 0);
    // the flash at the end of the exposure freezes the field where the shutter found it
    const shot = (finishShot || V.map(x => ({ pose: x.rig.snapshot(), F: frameOf(x.R, {}), col: coloursOf(x.R), me: x.R.id === 0 })))
      .map(s => { const f = s.F; s.z = (f.x - pc.px) * pc.fx + (f.y - pc.py) * pc.fy + (f.z - pc.pz) * pc.fz; return s; }).sort((p, q) => q.z - p.z);
    for (const s of shot) {
      if (!pc.project(s.F.x, s.F.y + 0.7, s.F.z, P)) continue;
      const r = 3.2 * P.k, fl = g.createRadialGradient(P.x, P.y, 0, P.x, P.y, r);
      fl.addColorStop(0, 'rgba(255,246,226,' + (s.me ? 0.26 : 0.14) + ')'); fl.addColorStop(1, 'rgba(255,246,226,0)');
      g.globalCompositeOperation = 'lighter'; g.fillStyle = fl; g.fillRect(P.x - r, P.y - r, r * 2, r * 2);
      g.globalCompositeOperation = 'source-over';
      const look = s.pose.look;
      drawRacer(g, pc, { F: s.F, pose: s.pose, rig: V[0].rig }, look.flash || look.pal, s.col, true);
    }
    g.globalCompositeOperation = 'source-over'; Sc.drawVignette(g, W, H, 0.6);
    g.restore();
    g.strokeStyle = 'rgba(30,24,20,.35)'; g.lineWidth = 2; g.strokeRect(B, B, W, H);
    // caption
    const count = store.get(KEY.count, 0) + 1, ink = '#211c1c', y0 = H + B;
    if (!TEST) store.set(KEY.count, count);
    const date = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
    g.fillStyle = ink; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = '64px Anton, Impact, sans-serif'; g.fillText('ACORN OVERDRIVE', B, y0 + 92);
    const tw = g.measureText('ACORN OVERDRIVE').width;
    g.font = '700 30px "Space Grotesk", sans-serif'; g.fillStyle = '#c2572b';
    g.fillText('N E O N   A P E X', B + tw + 34, y0 + 90);
    g.fillStyle = ink; g.font = '500 28px "Space Grotesk", sans-serif';
    g.fillText(T.name + ' · ' + date + ' · Exposure ' + clock(secs) + ' · f/8 · ISO 100', B, y0 + 142);
    g.textAlign = 'right';
    g.font = '64px Anton, Impact, sans-serif'; g.fillText(race ? 'P' + R.place + ' · ' + lapClock(R.finishTime) : dnf ? 'DNF · LAP ' + clamp(R.lap, 1, S.laps) + '/' + S.laps : 'BULB · ' + Math.max(0, R.lap - 1) + (R.lap - 1 === 1 ? ' LAP' : ' LAPS'), W + B, y0 + 92);
    g.font = '500 28px "Space Grotesk", sans-serif';
    g.fillText((R.bestLap ? 'Best Lap ' + lapClock(R.bestLap) + ' · ' : '') + 'Top ' + kmh(st.topSpeed) + ' km/h · ' + st.acorns + (st.acorns === 1 ? ' Acorn' : ' Acorns') + ' · No. ' + String(count).padStart(3, '0'), W + B, y0 + 142);
    photo = c;
    // screen
    const paper = $('paper'); paper.textContent = ''; paper.appendChild(c);
    const best = store.get(KEY.best, {}), mine = best[T.id] || {};
    const recTime = race && (!mine.time || R.finishTime < mine.time), recLap = R.bestLap > 0 && (!mine.lap || R.bestLap < mine.lap);
    if (!TEST && (recTime || recLap || (race && (!mine.place || R.place < mine.place)))) {
      if (recTime) mine.time = R.finishTime;
      if (recLap) mine.lap = R.bestLap;
      if (race && (!mine.place || R.place < mine.place)) mine.place = R.place;
      best[T.id] = mine; store.set(KEY.best, best);
    }
    $('printKicker').textContent = recTime ? 'New Personal Best' : (mode === 'race' ? 'Developed · ' : 'Developed · Bulb · ') + T.name;
    $('printPlace').textContent = race ? 'P' + R.place : dnf ? 'DNF' : clock(secs);
    $('printTime').textContent = race ? lapClock(R.finishTime) : dnf ? 'Lap ' + clamp(R.lap, 1, S.laps) + ' of ' + S.laps : Math.max(0, R.lap - 1) + (R.lap - 1 === 1 ? ' lap' : ' laps') + ' on the exposure';
    const rows = [['Best Lap', R.bestLap ? lapClock(R.bestLap) : 'none'], ['Top Speed', kmh(st.topSpeed) + ' km/h'], ['Best Flow', st.chainBest], ['Rolls · Whips', st.rolls + ' · ' + st.whips], ['Acorns', st.acorns], ['Scrapes · Bails', st.scrapes + ' · ' + st.bails]];
    $('printStats').innerHTML = rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('');
    const field = $('printField'); field.textContent = ''; field.hidden = !race;
    if (race) {
      S.racers.slice().sort((a, b) => a.place - b.place).forEach(X => {
        const li = document.createElement('li'), b = document.createElement('b'), n = document.createElement('span'), t = document.createElement('em');
        b.textContent = X.place; n.textContent = X.name;
        t.textContent = X.id === 0 ? lapClock(R.finishTime) : X.finished ? (X.finishTime < R.finishTime ? '-' : '+') + dec(Math.abs(X.finishTime - R.finishTime), 2) : '+' + dec(Math.max(0.1, (R.prog - X.prog) / Math.max(12, X.v)), 1);
        if (X.id === 0) li.className = 'me';
        li.append(b, n, t); field.appendChild(li);
      });
    }
    const idx = Sim.CIRCUITS.findIndex(d => d.id === T.id), nxt = Sim.CIRCUITS[(idx + 1) % Sim.CIRCUITS.length];
    $('btnNext').querySelector('span').textContent = nxt.name; $('btnNext').dataset.id = nxt.id;
    if (!TEST) {
      const th = Sc.canvas(480, 270); th.getContext('2d').drawImage(c, B, B, W, H, 0, 0, 480, 270);
      const sheet = store.get(KEY.sheet, []);
      sheet.unshift({ img: th.toDataURL('image/jpeg', 0.72), cap: race ? 'P' + R.place + ' ' + lapClock(R.finishTime) : dnf ? 'DNF' : 'Bulb', nr: count });
      store.set(KEY.sheet, sheet.slice(0, 4));
    }
    return c;
  }
  function save() {
    if (!photo) return;
    photo.toBlob(blob => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'acorn-apex-' + String(store.get(KEY.count, 1)).padStart(3, '0') + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  }

  // ---- menu ------------------------------------------------------------------------------------
  function miniMap(def) {
    const t = Sim.track(def.id), b = t.box, sc = Math.min(64 / (b.maxX - b.minX), 44 / (b.maxZ - b.minZ));
    let d = '';
    for (let i = 0; i < t.n; i += 4) d += (i ? 'L' : 'M') + (36 + (t.X[i] - b.cx) * sc).toFixed(1) + ' ' + (26 - (t.Z[i] - b.cz) * sc).toFixed(1);
    return '<svg viewBox="0 0 72 52" aria-hidden="true"><path d="' + d + 'Z" fill="none" stroke="' + def.left + '" stroke-width="2.2" stroke-linejoin="round"/><path d="' + d + 'Z" fill="none" stroke="' + def.right + '" stroke-width="2.2" stroke-linejoin="round" stroke-dasharray="40 400"/></svg>';
  }
  function renderMenu() {
    const best = store.get(KEY.best, {}), box = $('circuits');
    box.textContent = '';
    for (const def of Sim.CIRCUITS) {
      const b = document.createElement('button'), m = best[def.id] || {};
      b.type = 'button'; b.className = 'circuit' + (def.id === circuit ? ' on' : ''); b.dataset.id = def.id; b.setAttribute('aria-pressed', String(def.id === circuit));
      b.innerHTML = miniMap(def) + '<span><b></b><i></i><em></em></span>';
      b.querySelector('b').textContent = def.name; b.querySelector('i').textContent = def.laps + ' laps · ' + def.note;
      b.querySelector('em').textContent = m.time ? 'Best ' + lapClock(m.time) + ' · P' + m.place : m.lap ? 'Best lap ' + lapClock(m.lap) : 'No time yet';
      b.onclick = () => { if (circuit !== def.id) { circuit = def.id; store.set(KEY.circuit, circuit); attract(); } };
      box.appendChild(b);
    }
    const sheet = store.get(KEY.sheet, []);
    $('sheet').hidden = !sheet.length;
    $('sheetFrames').innerHTML = '';
    for (const f of sheet.slice(0, 4)) {
      const fig = document.createElement('figure'), img = new Image(); img.src = f.img; img.alt = 'Exposure No. ' + f.nr;
      const cap = document.createElement('figcaption'), a = document.createElement('span'), b = document.createElement('span');
      a.textContent = String(f.nr).padStart(3, '0'); b.textContent = f.cap; cap.append(a, b);
      fig.appendChild(img); fig.appendChild(cap); $('sheetFrames').appendChild(fig);
    }
    const def = Sim.CIRCUITS.find(d => d.id === circuit);
    $('raceRule').textContent = def.laps + ' laps, five rivals, you start last';
    $('btnSound').textContent = !snd.on ? 'Sound off' : awake || TEST ? 'Sound on' : 'Start sound'; $('btnSound').setAttribute('aria-pressed', String(snd.on));
  }
  function toggleSound() {
    if (!awake && snd.on && !TEST) { wake(); return; }      // the first press only lets the sound start
    snd.setOn(!snd.on); store.set(KEY.sound, snd.on); renderMenu();
  }
  function openHelp() { if (state === 'play') pause(); $('help').hidden = false; $('btnHelpClose').focus(); }
  function closeHelp() { $('help').hidden = true; }

  $('btnRace').onclick = () => start('race');
  $('btnBulb').onclick = () => start('bulb');
  $('btnHelp').onclick = openHelp; $('btnPauseHelp').onclick = openHelp; $('btnHelpClose').onclick = closeHelp;
  $('btnSound').onclick = toggleSound;
  $('btnPause').onclick = pause; $('btnResume').onclick = resume;
  $('btnClose').onclick = () => { Sim.finish(S); S.events.length = 0; finish(); };
  $('btnRestart').onclick = () => start(mode);
  $('btnMenu').onclick = () => { snd.setLevel(0, false); snd.hush(false); snd.play('menu'); attract(); };
  $('btnAgain').onclick = () => start(mode);
  $('btnNext').onclick = () => { store.set(KEY.circuit, $('btnNext').dataset.id); start(mode, null, $('btnNext').dataset.id); };
  $('btnSave').onclick = save;
  $('btnPrintMenu').onclick = attract;
  window.addEventListener('resize', layout);

  // Browsers only allow sound after a gesture: the first touch or key on the title starts its tune.
  let awake = false;
  function wake() {
    if (TEST || awake) return;
    snd.init();
    if (!snd.ctx) return;
    snd.ctx.resume().then(() => {
      if (awake || snd.ctx.state !== 'running') return;
      awake = true;
      if (state === 'menu' || state === 'print') snd.play('menu');
      renderMenu();
    });
  }
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown']) window.addEventListener(type, wake, true);
  wake();                                           // works at once where the browser already trusts the page

  layout(); attract();
  requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });

  if (TEST) {
    window.__apex = {
      shot: q => { const c = Sc.canvas(1280, 810); c.getContext('2d').drawImage(photo, 0, 0, 1280, 810); return c.toDataURL('image/jpeg', q || 0.85); },
      get state() { return state; }, get sim() { return S; }, get photo() { return photo; }, get circuit() { return circuit; }, input, stage, fx,
      start: (m, seed, id) => { manual = true; begin(m || 'race', seed == null ? 1 : seed, id); },
      /** The same session in real time, with a pilot on Juno's skates. */
      watch: (m, seed, id) => { manual = false; begin(m || 'race', seed == null ? 1 : seed, id); pilot = Sim.pilotOpts({ skill: 1, acorns: true }); },
      /** Advance the session by whole ticks without waiting for frames. A pilot skates unless opts is false. */
      run(seconds, opts) {
        const o = opts === false ? null : Sim.pilotOpts(Object.assign({ skill: 1, acorns: true }, opts || {}));
        const n = Math.round(seconds * 120), R = S.player;
        for (let i = 0; i < n && state === 'play'; i++) {
          if (o) Sim.pilot(S, R, input, o);
          Sim.step(S, input);
          for (const v of V) { v.rig.step(v.R, Sim.DT); paintLights(v, 1); }
          if (!R.air && R.mode === 'ride' && S.time > 0 && !R.finished) trace.mark(R.lap, R.s, R.x, R.gel);
          const ended = S.events.some(e => e.type === 'end');
          for (const e of S.events) if (e.type !== 'end') onEvent(e);
          S.events.length = 0;
          if (ended) { develop(); setState('print'); }
        }
        hud.update();
        return { time: S.time, state, place: R.place, lap: R.lap, finished: R.finished, finishTime: R.finishTime, stats: R.stats };
      },
      lit: () => stage.lit(),
      pause, resume, attract,
    };
  }
})();
