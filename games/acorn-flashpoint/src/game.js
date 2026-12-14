/* Acorn Overdrive · Flashpoint – loop, input, chase camera, HUD, modes, medals, ghost, locker and the developed photo.
   The simulation advances in fixed 120 Hz ticks. Each tick also lays one stroke per light onto the tripod's
   exposure, so the photo is a record of the ticks and does not depend on the display's frame rate. */
(function () {
  'use strict';
  const Sim = window.FlashSim, Sc = window.FlashScene, Juno = window.FlashJuno, Sound = window.FlashAudio.Sound;
  const W = Sc.W, H = Sc.H, HW = Sim.W, Ghost = Sim.Ghost;
  const $ = id => document.getElementById(id);
  const TEST = new URLSearchParams(location.search).has('test');
  const KEY = { save: 'acorn-flashpoint-save', sheet: 'acorn-flashpoint-contact-sheet', sound: 'acorn-flashpoint-sound', count: 'acorn-flashpoint-counter', ghost: 'acorn-flashpoint-ghost-' };
  const mem = {};                     // a test session keeps its progress in memory and leaves the browser's alone
  const store = {
    get(k, d) { try { const v = TEST ? mem[k] : localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { if (TEST) mem[k] = JSON.stringify(v); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be full or blocked */ } },
  };
  const dec = (n, d) => n.toFixed(d == null ? 1 : d);
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const lapClock = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0');
  const kmh = v => Math.round(v * 3.6);
  const clamp = Sim.clamp;
  const NAMES = ['wheelA', 'wheelB', 'tail', 'lamp'];
  const GEAR = Juno.GEAR || { helmet: [], ribbon: [], skates: [] };
  const SLOTS = [['helmet', 'Helmet'], ['ribbon', 'Tail'], ['skates', 'Skates'], ['trail', 'Trail']];
  const itemsOf = slot => slot === 'trail' ? Sc.TRAILS : GEAR[slot] || [];
  // What the locker opens, and at how many stamps. A circuit gives up to seven: four medals, a podium, a win, the Ace beaten.
  const UNLOCKS = [['helmet', 1, 2], ['trail', 1, 4], ['skates', 1, 6], ['ribbon', 1, 8], ['helmet', 2, 10], ['trail', 2, 12], ['skates', 2, 15], ['ribbon', 2, 18]];
  const EXPOSURE = ['Underexposed', 'Balanced', 'Brilliant', 'Flashpoint'];
  const MODE = {
    race: { title: 'Race', kicker: 'Race' }, attack: { title: 'Time Attack', kicker: 'Time Attack' },
    daily: { title: 'Daily Run', kicker: 'Daily Run' }, bulb: { title: 'Bulb', kicker: 'Bulb' },
  };

  const view = $('view'), vg = view.getContext('2d');
  const stage = new Sc.Stage(), cam = new Sc.Camera();
  const snd = new Sound();
  snd.on = store.get(KEY.sound, true);

  const save = Object.assign({ best: {}, gear: {}, daily: {}, circuit: 'ring', mode: 'race' }, store.get(KEY.save, {}));
  save.gear = Object.assign({ helmet: 'classic', ribbon: 'none', skates: 'classic', trail: 'spectrum' }, save.gear);
  const persist = () => store.set(KEY.save, save);

  let state = 'menu';                 // menu | play | pause | developing | print
  let S = null, T = null, mode = MODE[save.mode] ? save.mode : 'race', circuit = save.circuit, pilot = null, V = [], trace = null;
  if (!Sim.CIRCUITS.some(c => c.id === circuit)) circuit = 'ring';
  let acc = 0, last = 0, wall = 0, dpr = 1, vw = 0, vh = 0, quality = 1, slow = 0, manual = false;
  let gels = Sc.GELS, day = null, timed = false, medalTimes = null, ghost = null, rec = null, split = null, stars = 0;
  const input = { crouch: false, dir: 0, tail: false, boost: false, brake: false };
  const keys = new Set(), touch = { left: false, right: false, up: false, pump: false, tail: false };
  const fx = { camX: 0, camY: 0, shake: 0, rush: 0, flash: 0, lamps: 0, gain: 0, gainT: 0, orbit: 0, fov: 0, kick: 0, pump: 0, tierT: 0 };
  const ap = { id: -1, armed: false, cue: 0, lastId: -1, grade: '', age: 9 };     // what the bands on the wood show
  const G = { R: { kind: 'squirrel', c: 0, v: 0, vx: 0, lean: 0, steer: 0, striding: false, rudder: false, mode: 'ride', wob: 0, air: null, s: 0, x: 0, y: 0, od: 0 }, rig: null, tr: null, F: {}, on: false, px: 0 };
  let particles = [], finishShot = null, photo = null, callTimer = 0, mapBase = null, lastPlace = 0;
  const F = {}, Q2 = {}, P = {}, P2 = {}, GP = {};

  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dayBefore = s => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // ---- progress ----------------------------------------------------------------------------------
  function stampsOf(b) { return b ? (b.medal || 0) + (b.place && b.place <= 3 ? 1 : 0) + (b.place === 1 ? 1 : 0) + (b.ace ? 1 : 0) : 0; }
  function stamps() { let n = 0; for (const c of Sim.CIRCUITS) n += stampsOf(save.best[c.id]); return n; }
  const STAMPS_MAX = Sim.CIRCUITS.length * 7;
  function unlocked(slot, index) { if (!index) return true; const u = UNLOCKS.find(x => x[0] === slot && x[1] === index); return !u || stamps() >= u[2]; }
  function gearOf() { return { helmet: save.gear.helmet, ribbon: save.gear.ribbon, skates: save.gear.skates }; }
  function setGels() { gels = (Sc.TRAILS.find(t => t.id === save.gear.trail) || Sc.TRAILS[0]).gels; }

  // ---- layout ----------------------------------------------------------------------------------
  function layout() {
    dpr = Math.min(2, window.devicePixelRatio || 1) * quality; vw = window.innerWidth; vh = window.innerHeight;
    view.width = Math.round(vw * dpr); view.height = Math.round(vh * dpr);
  }

  // ---- session ---------------------------------------------------------------------------------
  function setState(next) {
    state = next;
    const od = S && S.player.od > 0 && next === 'play';
    document.body.className = 'is-' + next + ' mode-' + mode + (document.body.classList.contains('touch') ? ' touch' : '') + (od ? ' overdrive' : '');
    $('menu').hidden = next !== 'menu';
    $('hud').hidden = !(next === 'play' || next === 'pause');
    $('pause').hidden = next !== 'pause';
    $('print').hidden = next !== 'print';
    $('touch').hidden = !(next === 'play' && document.body.classList.contains('touch'));
  }
  function shutter(then) {
    const el = $('shutter');
    el.classList.add('closed'); snd.shutter();
    setTimeout(() => { then(); requestAnimationFrame(() => el.classList.remove('closed')); }, TEST ? 0 : 150);
  }
  function mount(sim) {
    S = sim; T = S.track; setGels(); expo = clamp(2.2 / (S.laps || 3), 0.5, 1) * (S.racers.length > 1 ? 0.85 : 1);
    V = S.racers.map(R => ({ R, rig: new Juno.Rig(R.kind, R.id === 0 ? gearOf() : null), tr: [new Sc.Trail(110), new Sc.Trail(110), new Sc.Trail(130)], prev: [{}, {}, {}, {}], F: {}, z: 0 }));
    trace = new Sc.Trace(T); trace.gels = gels;
    stage.open(T); particles = []; finishShot = null; stars = 0;
    Object.assign(fx, { camX: S.player.x, camY: 0, shake: 0, rush: 0, flash: 0, lamps: 0, fov: 0, kick: 0, pump: 0, orbit: 0, gainT: 0, tierT: 0 });
    Object.assign(ap, { id: -1, lastId: -1, age: 9, cue: 0, armed: false });
    lastPlace = 0; mapBase = null; split = null; G.on = false;
  }
  function sessionOpts(m, seed) {
    if (m === 'daily') { day = Sim.daily(today()); return { track: day.circuit, variant: day.variant, mod: day.mod.id, rivals: 0, seed: day.seed }; }
    return { track: circuit, laps: m === 'bulb' ? 0 : undefined, rivals: m === 'race' ? undefined : 0, seed };
  }
  /** A pilot's run behind the title. */
  function demo() {
    const o = sessionOpts(mode === 'daily' ? 'daily' : 'race', 7); o.rivals = undefined;
    mount(Sim.create(o));
    S.tick = -90; pilot = Sim.pilotOpts({ skill: 1, acorns: true }); timed = false; ghost = null; rec = null;
  }
  function attract() { demo(); setState('menu'); renderMenu(); }
  const ghostKey = () => KEY.ghost + (mode === 'daily' ? 'daily' : circuit);
  function loadGhost() {
    const g = store.get(ghostKey(), null);
    return g && (mode !== 'daily' || g.date === today()) ? Ghost.decode(g) : null;
  }
  function begin(m, seed, id) {
    mode = m; if (id) circuit = id;
    const o = sessionOpts(m, seed == null ? (Date.now() & 0x7fffffff) : seed);
    mount(Sim.create(o));
    pilot = null; acc = 0;
    timed = m === 'attack' || m === 'daily';
    medalTimes = timed ? Sim.medals(o.track, o.variant, o.mod) : null;
    ghost = timed ? loadGhost() : null; rec = timed ? Ghost.start() : null;
    if (ghost) { G.rig = new Juno.Rig('squirrel', gearOf()); G.tr = new Sc.Trail(70); G.on = true; G.px = 0; }
    $('hudRank').hidden = m === 'bulb'; $('hudRank').className = 'hud-rank' + (timed ? ' medal' : '');
    hud.reset();
    setState('play');
    snd.setLevel(0, false); snd.play('game'); snd.hush(false);
  }
  function start(m, seed, id) { wake(); shutter(() => begin(m || mode, seed, id)); }
  function pause() {
    if (state !== 'play') return;
    setState('pause'); snd.roll(0, false); snd.hush(true);
    $('pauseInfo').textContent = 'The shutter stays open. ' + (S.laps ? 'Lap ' + clamp(S.player.lap, 1, S.laps) + ' of ' + S.laps + '.' : clock(S.time) + ' on the clock.');
  }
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
    input.brake = keys.has('ArrowDown') || keys.has('KeyS');
    input.tail = keys.has('KeyT') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.tail;
  }
  const HELD = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const modal = () => !$('help').hidden || !$('locker').hidden;
  window.addEventListener('keydown', e => {
    if (e.repeat) { if (HELD.includes(e.code)) e.preventDefault(); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (modal()) { closeHelp(); closeLocker(); } else if (state === 'play') pause(); else if (state === 'pause') resume();
      return;
    }
    if (e.code === 'KeyM') { toggleSound(); return; }
    if (modal()) return;
    if (e.code === 'KeyR' && (state === 'play' || state === 'pause' || state === 'print')) { start(mode); return; }
    if (e.code === 'Enter' || e.code === 'Space') {
      const tag = document.activeElement && document.activeElement.tagName;
      if (state === 'menu' && (tag === 'BUTTON' || (tag === 'A' && e.code === 'Enter'))) return;
      if (state === 'menu') { e.preventDefault(); start(mode); return; }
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
    cls(id, name) { if (this.cache['c:' + id] !== name) { this.cache['c:' + id] = name; $(id).className = name; } },
    until: 0,
    reset() { this.cache = {}; this.until = 0; $('hudCall').className = 'hud-call'; $('hudGrade').className = 'hud-grade'; this.update(); },
    /** A call-out in the middle of the frame. A minor one is small and never talks over a major one. */
    call(title, sub, cls, ms, minor) {
      const el = $('hudCall'), now = performance.now();
      if (minor && now < this.until) return;
      if (minor) cls = (cls || '') + ' minor'; else this.until = now + (ms || 1500);
      el.firstElementChild.textContent = title; el.lastElementChild.textContent = sub || '';
      el.className = 'hud-call show ' + (cls || '');
      clearTimeout(callTimer); callTimer = setTimeout(() => el.classList.remove('show'), ms || 1500);
    },
    /** The one label a pump gets, popping up over the tier bar. */
    grade(text, cls) {
      const el = $('hudGrade');
      el.textContent = text; el.className = 'hud-grade'; void el.offsetWidth; el.className = 'hud-grade pop ' + cls;
    },
    update() {
      if (!S) return;
      const R = S.player, race = mode === 'race', tap = document.body.classList.contains('touch');
      this.put('hudLap', S.laps ? 'Lap ' + clamp(R.lap, 1, S.laps) + '/' + S.laps : 'Bulb · Lap ' + Math.max(1, R.lap));
      const now = Math.max(0, R.finished ? R.finishTime : S.time);
      this.put('hudTime', lapClock(now));
      this.put('hudSplit', split == null ? '' : (split <= 0 ? '−' : '+') + dec(Math.abs(split), 2));
      this.cls('hudSplit', split != null && split <= 0 ? 'ahead' : 'behind');
      if (race) { this.put('hudPlace', 'P' + R.place); this.put('hudOf', '/' + S.racers.length); }
      else if (timed) {
        // the best medal that is still in reach on the clock
        let m = -1; for (let i = 3; i >= 0; i--) if (now <= medalTimes[i]) { m = i; break; }
        this.put('hudPlace', m < 0 ? '–' : Sim.MEDALS[m]); this.put('hudOf', m < 0 ? '' : lapClock(medalTimes[m]));
        this.cls('hudRank', 'hud-rank medal m' + (m + 1));
      }
      this.put('hudSpeed', String(kmh(R.v)));
      const ace = race ? S.racers.find(X => X.ace) : null;
      if (ace && !ace.finished && !R.finished && S.time > 1) {
        const d = Math.round(ace.prog - R.prog);
        this.put('hudAce', ace.name + (d >= 0 ? ' +' + d : ' −' + -d) + ' m'); this.cls('hudAce', d >= 0 ? 'behind' : 'ahead');
      } else this.put('hudAce', '');
      // tier bar and the two steps to the next tier
      this.put('hudTierName', Sim.TIERS[R.tier].name);
      this.cls('hudTier', 'hud-tier t' + R.tier + (fx.tierT > 0 ? ' bump' : ''));
      const bars = $('hudTier').querySelectorAll('.tier-bar i'), nx = $('hudStreak').children;
      const steps = R.tier === 0 ? Math.min(2, R.warm) : R.tier < 3 ? R.streak : 2;
      for (let i = 0; i < 4; i++) bars[i].classList.toggle('on', i <= R.tier);
      for (let i = 0; i < 2; i++) nx[i].classList.toggle('on', i < steps);
      const pips = $('hudAcorns').querySelectorAll('.pips i');
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < R.pips);
      const od = R.od > 0;
      $('hudAcorns').classList.toggle('drive', od); $('hudAcorns').classList.toggle('ready', R.odReady);
      this.put('hudAcornLabel', od ? 'Overdrive ' + dec(R.od) + ' s' : R.odReady ? (tap ? 'Overdrive · tap OD' : 'Overdrive · press ↑') : 'Acorns');
      if (od) $('hudOd').style.width = Math.min(100, R.od / Sim.OD_TIME * 100) + '%';
      $('touchBoost').classList.toggle('go', R.odReady);
      $('touchPump').classList.toggle('go', ap.armed && ap.cue > 0.75);
      $('hudTow').classList.toggle('on', R.draft > 0.5);
      document.body.classList.toggle('overdrive', od && state === 'play');
      // one line of coaching until the player has shown each skill once
      const st = R.stats, key = tap ? 'PUMP' : 'Space';
      let hint = '';
      if (S.time < 0 && S.laps) hint = 'Hold ' + key + ' and let go on green for a launch';
      else if (st.perfects + st.goods < 2 && S.time > 1.5) hint = 'Hold ' + key + ' into the berm. Let go as your skates reach the bright band';
      else if (st.perfects + st.goods >= 2 && st.perfects < 2 && R.tier === 1 && S.time < 45) hint = 'Flow. Two Perfects in a row lift you to Surge: let go right on the band';
      else if (st.scrapes > 2 && !R.rudder && S.time < 50) hint = 'Running wide? Hold ' + (tap ? 'TAIL' : 'T') + ' with the arrow: the tail is a rudder';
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
      if (G.on) { Sim.point(T, G.R.s, G.R.x, 0, P); g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.arc(mx(P.x), mz(P.z), 3.4, 0, 7); g.fill(); }
      for (let i = V.length - 1; i >= 0; i--) {
        const R = V[i].R; Sim.point(T, R.s, R.x, 0, P);
        g.fillStyle = i ? Sc.RIVAL_LIGHTS[R.kind].wheelA : '#ffffff'; g.beginPath(); g.arc(mx(P.x), mz(P.z), i ? (R.ace ? 4 : 3.2) : 5, 0, 7); g.fill();
        if (!i) { g.strokeStyle = gels[R.gel].wheelA; g.lineWidth = 2.4; g.stroke(); }
      }
    },
  };

  // ---- light -----------------------------------------------------------------------------------
  function coloursOf(R) {
    if (R.mode === 'bail') return BAIL;
    if (R.id !== 0) return Sc.RIVAL_LIGHTS[R.kind];
    if (R.od > 0) { const i = Math.floor(S.time * 11) % 24; OD.wheelA = RAINBOW[i]; OD.wheelB = RAINBOW[(i + 5) % 24]; OD.tail = RAINBOW[(i + 13) % 24]; return OD; }
    return gels[R.gel];
  }
  const BAIL = { wheelA: '#ff3b30', wheelB: '#ff3b30', tail: '#ff5a3c', lamp: '#ffd0c8' };
  const PALE = { wheelA: '#dfe6ff', wheelB: '#dfe6ff', tail: '#dfe6ff', lamp: '#ffffff' };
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
  let expo = 1;                       // more laps and more skaters lay more light on the same film
  function paintLights(v, dim) {
    const R = v.R, rig = v.rig, f = frameOf(R, v.F), col = coloursOf(R), me = R.id === 0;
    const flick = R.mode === 'bail' ? 0.25 + 0.75 * Math.abs(Math.sin(S.tick * 1.7)) : 1, wide = R.od > 0 ? 1.5 : 1, a = (me ? 1 : 0.24) * flick * dim * expo;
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

  /** The ghost of the best run skates the same clock. */
  function stepGhost() {
    if (!G.on) return;
    if (S.time < 0) { G.R.s = S.player.s; G.R.x = 0; G.R.y = 0; G.R.c = 0; G.R.v = 0; G.rig.step(G.R, Sim.DT); frameOf(G.R, G.F); return; }
    if (!Ghost.at(ghost, S.time, GP)) { G.on = false; return; }
    const R = G.R, vx = (GP.x - G.px) / Sim.DT;
    G.px = GP.x; R.s = GP.prog % T.L; R.x = GP.x; R.y = GP.y; R.c = GP.c; R.v = GP.v; R.vx = vx;
    R.lean += (clamp(vx / 14, -0.6, 0.6) - R.lean) * 0.06; R.steer = R.lean; R.striding = R.c < 0.3 && R.v < 34;
    R.air = R.y > 0.4 ? G.air || (G.air = { phi: 0, whipT: -1 }) : null;
    G.rig.step(R, Sim.DT);
    const f = frameOf(R, G.F);
    if (S.tick % 3 === 0) G.tr.push(f.x, f.y + 0.06, f.z);
  }

  function onEvent(e) {
    const live = state === 'play';
    if (e.type === 'end') { if (live) finish(); else if (state === 'menu') demo(); return; }
    if (e.type === 'count') { fx.lamps = e.n === 3 ? 1 : e.n === 2 ? 3 : 5; if (live) { snd.count(false); hud.call(String(e.n), '', 'count', 600); } return; }
    if (e.type === 'go') { fx.lamps = 6; if (live) { snd.count(true); hud.call('Go', '', 'count go', 800); } return; }
    if (e.r !== 0) {
      if (e.type === 'bump' && e.o === 0 && live) { snd.bump(); fx.shake = 4; }
      if (e.type === 'overdrive' && live) { snd.boost(true); hud.call(S.racers[e.r].name + ' fires Overdrive', '', 'bad', 1300, true); }
      return;
    }
    const R = S.player, v = V[0], at = screenOf(R, P2), gel = gels[R.gel];
    if (e.type === 'pump') {
      const gr = e.grade, a = T.apex[e.apex];
      v.rig.pump = gr === 'perfect' ? 1 : gr === 'good' ? 0.7 : gr === 'auto' ? 0.4 : 0.15;
      ap.lastId = e.apex; ap.grade = gr; ap.age = 0;
      if (gr === 'perfect') {
        fx.fov = 2.5; fx.kick = 1; fx.pump = 1; fx.rush = Math.max(fx.rush, 0.75);
        if (at) { sparks(at.x, at.y + 22, 26, '#fff6dc', 300, 0.45); sparks(at.x, at.y + 22, 12, gel.wheelA, 220, 0.5); }
        if (stage.star(v.F.x, v.F.y + 0.35, v.F.z, gel.wheelA, 1.25)) stars++;
        trace.tint(R.lap, a.s, Sim.BAND, 250);
      } else if (gr === 'good') {
        fx.fov = 1; fx.pump = 0.55; fx.rush = Math.max(fx.rush, 0.4);
        if (at) sparks(at.x, at.y + 22, 10, gel.wheelA, 170, 0.4);
      } else if (gr === 'miss') trace.tint(R.lap, a.s, Sim.BAND, 251);
      if (live) {
        snd.grade(gr, e.combo); if (gr === 'auto') snd.pump(0.3);
        if (gr === 'perfect') hud.grade(e.combo > 1 ? 'Perfect ×' + e.combo : 'Perfect', 'perfect');
        else if (gr === 'good') hud.grade(e.off > 0 ? 'Good · early' : 'Good · late', 'good');
        else if (gr === 'miss') hud.grade(e.off > 0 ? 'Too early' : 'Too late', 'miss');
        if (gr === 'perfect' || gr === 'good') { fx.gain = e.gain; fx.gainT = 1.1; }
      }
    } else if (e.type === 'tier') {
      const tr = Sim.TIERS[e.tier], up = e.tier > e.was;
      fx.tierT = 0.5;
      if (up) { fx.rush = 1; if (e.tier === 3) fx.flash = 0.35; }
      if (!live) return;
      snd.tier(up, e.tier);
      if (up) hud.call(tr.name, 'Stride ceiling ' + kmh(tr.v) + ' km/h', e.tier === 3 ? 'drive' : 'tier', 1300);
      else hud.call('Back to ' + tr.name, e.why === 'rail' ? 'Stay off the rail' : e.why === 'bail' ? 'Back on your skates' : 'Two berms without a Perfect', 'bad', 1200, e.why === 'cold');
    } else if (e.type === 'launch') { fx.rush = 1; if (live) { snd.boost(false); hud.call(e.quality > 0.9 ? 'Perfect Launch' : 'Good Launch', '', '', 900, true); } }
    else if (e.type === 'takeoff') { if (live && e.kick) { snd.clack(); if (e.pop > 0.6) hud.call('Pop', '', '', 700, true); } }
    else if (e.type === 'whipStart') { if (live) snd.whip(); }
    else if (e.type === 'touch') { if (live) snd.land(true); }
    else if (e.type === 'acorn') {
      const a = S.acorns[e.id]; Sim.point(T, a.s, a.x, a.h, P);
      stage.flare(P.x, P.y, P.z, gels[e.gel].wheelA, 2.4, 0.5);
      if (at) sparks(at.x, at.y, 22, gels[e.gel].wheelA, 240, 0.6);
      if (live) { snd.acorn(); if (e.air) hud.call('Acorn', 'Land it', '', 900, true); }
    } else if (e.type === 'odReady') { if (live) hud.call('Overdrive Ready', document.body.classList.contains('touch') ? 'Tap OD on a straight' : 'Press ↑ on a straight', 'drive', 1800); }
    else if (e.type === 'overdrive') { fx.rush = 1; fx.flash = 0.5; if (live) { snd.boost(true); hud.call('Overdrive', Sim.OD_TIME + ' seconds of full spectrum', 'drive', 1600); } }
    else if (e.type === 'pad') { fx.rush = Math.max(fx.rush, 0.8); fx.fov = Math.max(fx.fov, 1.5); if (live) snd.pad(); }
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
      hud.call(title, note + (tricks.length && ac ? ' · ' + ac.label : ''), e.result === 'clean' ? '' : 'bad', 1500);
    } else if (e.type === 'bail') {
      fx.shake = 12; if (at) sparks(at.x, at.y, 30, '#ff5a3c', 260, 0.6);
      if (live) { snd.bail(); hud.call('Bail', e.reason === 'whip' ? 'Tail Whip barely started' : 'Roll came down off-axis', 'bad', 1300); }
    } else if (e.type === 'scrape') {
      fx.shake = Math.max(fx.shake, 3 + e.hit * 1.2);
      const f = v.F;
      for (let i = 0; i < 5; i++) stage.light(f.x, f.y + 0.4, f.z, f.x + (Math.random() - 0.5) * 1.6, f.y + 0.4 + Math.random() * 1.4, f.z + (Math.random() - 0.5) * 1.6, '#ffd9a0', 0.03, 0.5);
      if (at) sparks(at.x + e.side * 40, at.y + 20, 16 + Math.round(e.hit * 3), '#ffd9a0', 260, 0.45);
      if (live) snd.scrape(e.hit);
    } else if (e.type === 'lap') {
      trace.wipe(e.lap + 1);
      if (!live || e.lap === 0 || e.finished) return;
      snd.lap(e.best);
      const next = e.lap + 1;
      hud.call(S.laps ? (next === S.laps ? 'Final Lap' : 'Lap ' + next + '/' + S.laps) : 'Lap ' + next, lapClock(e.time) + (e.best && e.lap > 1 ? ' · best lap' : ''), '', 1300);
    } else if (e.type === 'place') {
      if (live && lastPlace && e.place < lastPlace) snd.airNote(7 - e.place, 0.5);
      lastPlace = e.place;
    } else if (e.type === 'finish') {
      finishShot = V.map(x => ({ pose: x.rig.snapshot(), F: Object.assign({}, frameOf(x.R, {})), col: Object.assign({}, coloursOf(x.R)), me: x.R.id === 0 }));
      fx.flash = 1; fx.orbit = 0;
      if (live) { snd.flash(); snd.lap(true); hud.call(mode === 'race' ? (e.place === 1 ? 'Winner' : 'P' + e.place) : 'Finish', lapClock(e.time), e.place === 1 && mode === 'race' ? 'drive' : '', 2200); }
    }
  }

  function tick() {
    const R = S.player;
    if (pilot) Sim.pilot(S, R, input, pilot); else readInput();
    Sim.step(S, input);
    if (rec && !R.finished) Ghost.sample(rec, S);
    for (const v of V) { v.rig.step(v.R, Sim.DT); paintLights(v, pilot ? 0.8 : 1); }
    stepGhost();
    if (!R.air && R.mode === 'ride' && S.time > 0 && !R.finished) trace.mark(R.lap, R.s, R.x, R.od > 0 ? (S.tick >> 4) % gels.length : R.gel);
    for (let i = 0; i < S.events.length; i++) onEvent(S.events[i]);
    S.events.length = 0;
    ap.id = R.apI; ap.cue = Math.max(0, Sim.pumpCue(R)); ap.armed = R.c >= 0.45 && !R.auto; ap.age += Sim.DT;
    if (state !== 'play') return;
    if (ghost && S.tick % 24 === 0 && S.time > 0.5 && !R.finished) split = S.time - Ghost.timeAt(ghost, R.prog);
    if (S.tick % 12 === 0) {
      snd.roll(R.v, !R.air, R.draft > 0.5);
      snd.setLevel(R.tier, R.od > 0);
    }
  }

  // ---- camera ----------------------------------------------------------------------------------
  function aim(dt, w, h) {
    const R = S.player, menu = state === 'menu', tall = Math.max(0, 1 - w / h);
    const sp = clamp((R.v * 3.6 - 80) / 120, 0, 1);                      // 80 to 200 km/h opens the lens
    const rush = Math.max(fx.rush, R.od > 0 ? 1 : 0, R.boostT > 0 ? 0.6 : 0, clamp((R.v - 38) / 16, 0, 1) * 0.7);
    fx.rushS = (fx.rushS || 0) + (rush - (fx.rushS || 0)) * Math.min(1, 5 * dt);
    fx.spS = (fx.spS || 0) + (sp - (fx.spS || 0)) * Math.min(1, 3 * dt);
    // the lens widens with speed while the camera moves in, so she keeps her size and the world stretches
    let back = 5.0 - 1.35 * fx.spS + tall * 0.9 + (menu ? 3.2 : 0) - 0.35 * fx.kick, up = 1.95 - 0.25 * fx.spS + tall * 0.5 + (menu ? 1.2 : 0);
    fx.camX += (R.x * 0.84 - fx.camX) * Math.min(1, 6 * dt);
    fx.camY += ((R.y * 0.6 + rampOf(R)) - fx.camY) * Math.min(1, 7 * dt);
    let side = 0;
    if (R.finished) {                                    // past the line the camera swings out to her side
      fx.orbit = Math.min(1, fx.orbit + dt / 1.2); const o = fx.orbit * fx.orbit * (3 - 2 * fx.orbit);
      back -= 1.6 * o; side = 6 * o; up -= 0.5 * o;
    }
    const cs = R.s - back, cx = clamp(fx.camX + side, -(HW + (R.finished ? 3 : -1.2)), HW - 1.2);
    fx.camS = cs;
    Sim.point(T, cs, cx, up + fx.camY, P);
    const px = P.x, py = P.y, pz = P.z, bank = P.bank;
    const lead = R.finished ? 2 : 14;
    Sim.point(T, R.s + lead, R.x * (R.finished ? 1 : 0.55), 1.15 + R.y * 0.55 + fx.camY * 0.4, P);
    const jx = fx.shake ? (Math.random() - 0.5) * fx.shake * 0.012 : 0, jy = fx.shake ? (Math.random() - 0.5) * fx.shake * 0.012 : 0;
    cam.look(px, py + jy, pz, P.x + jx, P.y, P.z, bank * 0.6 + R.lean * 0.06);
    const fov = (64 + 18 * fx.spS + fx.fov + 3 * fx.rushS) * Math.PI / 180;
    cam.f = Math.min((h / 2) / Math.tan(fov / 2), (w / 2) / Math.tan(tall > 0.2 ? 0.43 : 0.5));
    cam.cx = w / 2; cam.cy = h * (0.44 - 0.05 * tall) - 6 * fx.kick; cam.near = 0.5;
  }

  // ---- drawing ---------------------------------------------------------------------------------
  const DOPT = { rimL: '#cfd9ff', rimR: '#cfd9ff', lod: 0, ghost: false };
  function drawRacer(g, c, v, pal, col, flash) {
    const f = v.F, pose = v.pose || v.rig;
    if (!c.project(f.x, f.y, f.z, P)) return;
    const k = P.k, ox = P.x, oy = P.y;
    const exx = k * (f.rx * c.rx + f.ry * c.ry + f.rz * c.rz), exy = -k * (f.rx * c.ux + f.ry * c.uy + f.rz * c.uz);
    const eyx = k * (f.ux * c.rx + f.uy * c.ry + f.uz * c.rz), eyy = -k * (f.ux * c.ux + f.uy * c.uy + f.uz * c.uz);
    g.globalCompositeOperation = 'lighter';
    if (k < 7) { Sc.halo(g, ox, oy - 0.5 * k, Math.max(3, 1.4 * k), col.wheelA, 0.9); g.globalCompositeOperation = 'source-over'; return; }
    // the light of her wheels and her tail lies behind her, so boots and wheels stay sharp
    const L = pose.lights, rig = v.rig, wide = v.R && v.R.od > 0 ? 1.5 : 1;
    const at = (i, o) => { const q = rig.frame.call(pose, L[NAMES[i]], Q2); o.x = ox + q.x * exx + q.y * eyx; o.y = oy + q.x * exy + q.y * eyy; return o; };
    Sc.halo(g, ox + 0.9 * eyx, oy + 0.9 * eyy, 1.5 * k, col.tail, flash ? 0.5 : 0.2);
    for (let i = 0; i < 3; i++) { at(i, P2); Sc.halo(g, P2.x, P2.y, (i === 2 ? 0.5 : 0.44) * k * wide, col[NAMES[i]], i === 2 ? 0.8 : 0.9); }
    g.globalCompositeOperation = 'source-over';
    DOPT.rimL = T.left; DOPT.rimR = T.right; DOPT.lod = k < 30 ? 1 : 0; DOPT.ghost = false;
    g.save(); g.transform(exx, exy, eyx, eyy, ox, oy);
    Juno.draw(g, pose, pal, col, DOPT);
    g.restore();
    g.globalCompositeOperation = 'lighter';
    at(3, P2); Sc.halo(g, P2.x, P2.y, 0.16 * k, col.lamp, 0.7);
    at(2, P2); Sc.halo(g, P2.x, P2.y, 0.14 * k, col.tail, 0.75);
    g.globalCompositeOperation = 'source-over';
  }
  function drawGhost(g, c) {
    const f = G.F;
    g.globalCompositeOperation = 'lighter'; g.setLineDash([7, 9]);
    G.tr.draw(g, c, '#dfe6ff', 0.06, 0.55, 0);
    g.setLineDash([]); g.globalCompositeOperation = 'source-over';
    if (!c.project(f.x, f.y, f.z, P) || P.k < 7) return;
    const k = P.k;
    DOPT.ghost = true; DOPT.lod = k < 30 ? 1 : 0;
    g.save(); g.globalAlpha = 0.34;
    g.transform(k * (f.rx * c.rx + f.ry * c.ry + f.rz * c.rz), -k * (f.rx * c.ux + f.ry * c.uy + f.rz * c.uz), k * (f.ux * c.rx + f.uy * c.ry + f.uz * c.rz), -k * (f.ux * c.ux + f.uy * c.uy + f.uz * c.uz), P.x, P.y);
    Juno.draw(g, G.rig, GHOST_PAL, PALE, DOPT);
    g.restore(); g.globalAlpha = 1; DOPT.ghost = false;
  }
  const GHOST_PAL = (function () { const p = Object.assign({}, Juno.LOOKS.squirrel.pal); for (const k in p) p[k] = '#dfe6ff'; return p; })();
  function drawShadow(g, c, R) {
    Sim.point(T, R.s, R.x, rampOf(R) + 0.02, P);
    if (!c.project(P.x, P.y, P.z, P2) || P2.k < 9) return;
    const s = clamp(1 - R.y / 6, 0.25, 1);
    g.save(); g.translate(P2.x, P2.y); g.rotate(c.roll - P.bank); g.scale(1, 0.26);
    const r = 0.6 * P2.k * (0.6 + 0.4 * s), sh = g.createRadialGradient(0, 0, 0, 0, 0, r);
    sh.addColorStop(0, 'rgba(0,0,6,' + (0.6 * s).toFixed(2) + ')'); sh.addColorStop(1, 'rgba(0,0,6,0)');
    g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
  }

  function render(dt) {
    fx.shake = Math.max(0, fx.shake - dt * 40); fx.pump = Math.max(0, fx.pump - dt * 2.4); fx.rush = Math.max(0, fx.rush - dt * 1.4); fx.flash = Math.max(0, fx.flash - dt * 1.8);
    fx.gainT = Math.max(0, fx.gainT - dt); fx.fov = Math.max(0, fx.fov - dt * 11); fx.kick = Math.max(0, fx.kick - dt * 4.5); fx.tierT = Math.max(0, fx.tierT - dt);
    vg.setTransform(dpr, 0, 0, dpr, 0, 0); vg.globalCompositeOperation = 'source-over'; vg.globalAlpha = 1;
    aim(dt, vw, vh);
    const R = S.player, Ge = Sc.geometry(T), env = { wall, lamps: fx.lamps, reach: 210, ap: state === 'menu' ? null : ap };
    Sc.drawSky(vg, cam, vw, vh, Math.max(0, S.time), 0, 0);
    const from = ((Math.floor(Sim.ahead(T, fx.camS, 0) / Ge.step) - 1) % Ge.nR + Ge.nR) % Ge.nR;
    const reach = quality < 0.8 ? 190 : 260, list = Sc.chaseSegs(T, from, reach);
    Sc.drawReflections(vg, cam, T, wall);
    Sc.drawFarRails(vg, cam, T, from, list.count);
    Sc.drawTrack(vg, cam, T, list.segs, env);
    vg.globalCompositeOperation = 'lighter';
    trace.draw(vg, cam, T, from, Math.min(Ge.nR - 1, Math.round(170 / Ge.step)), 0.2);
    for (const v of V) {
      const col = coloursOf(v.R), me = v.R.id === 0, wide = (v.R.od > 0 ? 1.5 : 1) * (me ? 1 + 1.2 * fx.pump : 1);   // a pump flares her trails
      v.tr[0].draw(vg, cam, col.wheelA, 0.07 * wide, me ? 0.95 : 0.8, 5); v.tr[1].draw(vg, cam, col.wheelB, 0.07 * wide, me ? 0.95 : 0.8, 5);
      v.tr[2].draw(vg, cam, col.tail, 0.15 * wide, me ? 0.5 : 0.4, 3.5);
    }
    vg.globalCompositeOperation = 'source-over';
    // acorns, the photographer, the ghost and the field, farthest first
    const list2 = [];
    for (const a of S.acorns) { if (a.got || state === 'menu') continue; Sim.point(T, a.s, a.x, a.h, P); if (cam.project(P.x, P.y, P.z, P2) && P2.z < 280) list2.push({ z: P2.z, a, x: P2.x, y: P2.y, k: P2.k }); }
    if (cam.project(stage.spot.x, stage.spot.y, stage.spot.z, P2) && P2.z < 200) list2.push({ z: P2.z, ph: true, x: P2.x, y: P2.y, k: P2.k });
    for (const v of V) { const f = v.F; v.z = (f.x - cam.px) * cam.fx + (f.y - cam.py) * cam.fy + (f.z - cam.pz) * cam.fz; if (v.z > cam.near) list2.push(v); }
    if (G.on && state !== 'menu') { const f = G.F; G.z = (f.x - cam.px) * cam.fx + (f.y - cam.py) * cam.fy + (f.z - cam.pz) * cam.fz; if (G.z > cam.near) list2.push(G); }
    list2.sort((p, q) => q.z - p.z);
    const next = gels[(R.gel + 1) % gels.length].wheelA;
    for (const it of list2) {
      if (it.a) Sc.drawAcorn(vg, it.x, it.y, it.k, next, wall);
      else if (it.ph) Sc.photographer(vg, it.x, it.y, it.k);
      else if (it === G) drawGhost(vg, cam);
      else { drawShadow(vg, cam, it.R); drawRacer(vg, cam, it, it.rig.look.pal, coloursOf(it.R)); }
    }
    // the wind-up: a glow under her skates that tightens toward the apex
    if (ap.armed && ap.cue > 0.02 && state === 'play') {
      const o = screenOf(R, P2);
      if (o) { vg.globalCompositeOperation = 'lighter'; Sc.halo(vg, o.x, o.y + 0.25 * o.k, (2.3 - 1.4 * ap.cue) * o.k, ap.cue > 0.75 ? '#fff0c8' : gels[R.gel].wheelA, 0.25 + 0.6 * ap.cue); vg.globalCompositeOperation = 'source-over'; }
    }
    // speed: streaks from the vanishing point
    const rush = fx.rushS || 0;
    if (rush > 0.08 && state !== 'pause') {
      vg.globalCompositeOperation = 'lighter'; vg.lineCap = 'round';
      const n = Math.round(30 * rush), reachR = Math.hypot(vw, vh) * 0.6;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r0 = reachR * (0.32 + Math.random() * 0.5), r1 = r0 + reachR * (0.08 + 0.24 * rush) * Math.random();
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

  // ---- after the line: what the run was worth ------------------------------------------------------
  /** Book the session into the saved progress. Returns what the result screen says about it. */
  function book() {
    const R = S.player, out = { pb: false, goal: '', medal: 0, unlocked: [] };
    const before = stamps(), b = save.best[T.id] || (save.best[T.id] = {});
    if (mode === 'race' && R.finished) {
      const ace = S.racers.find(X => X.ace), front = S.racers.find(X => X.place === R.place - 1);
      if (!b.place || R.place < b.place) b.place = R.place;
      if (!b.time || R.finishTime < b.time) { out.pb = !!b.time; b.time = R.finishTime; }
      if (ace && R.place < ace.place) b.ace = true;
      const gapTo = X => X.finished ? Math.abs(X.finishTime - R.finishTime) : Math.max(0.01, (R.prog - X.prog) / Math.max(12, X.v));
      if (R.place === 1) out.goal = ace ? 'You beat ' + ace.name + ' by ' + dec(gapTo(ace), 2) + ' s.' + (b.medal >= 4 ? '' : ' The medals wait in Time Attack.') : '';
      else out.goal = front.name + ' crossed the line ' + dec(gapTo(front), 2) + ' s ahead of you.' + (R.place <= 3 ? '' : ' The podium starts at P3.');
    } else if (mode === 'attack' && R.finished) {
      const t = R.finishTime, m = Sim.medalFor(medalTimes, t), old = b.ta;
      out.medal = m;
      if (!old || t < old) { out.pb = !!old; b.ta = t; store.set(ghostKey(), Ghost.encode(rec, t)); }
      if (m > (b.medal || 0)) b.medal = m;
      out.goal = (m < 4 ? Sim.MEDALS[m] + ' is ' + dec(t - medalTimes[m], 2) + ' s away.' : 'Flash medal. The clock is all that is left to beat.') + (old ? (t < old ? ' ' + dec(old - t, 2) + ' s faster than your ghost.' : ' Your ghost was ' + dec(t - old, 2) + ' s ahead.') : ' This run is now your ghost.');
    } else if (mode === 'daily' && R.finished) {
      const t = R.finishTime, m = Sim.medalFor(medalTimes, t), d = save.daily, same = d.date === day.date;
      out.medal = m;
      if (!same) { d.streak = d.date === dayBefore(day.date) ? (d.streak || 0) + 1 : 1; d.date = day.date; d.time = 0; d.medal = 0; }
      if (!d.time || t < d.time) { out.pb = !!d.time; d.time = t; const g = Ghost.encode(rec, t); g.date = day.date; store.set(ghostKey(), g); }
      if (m > (d.medal || 0)) d.medal = m;
      out.goal = (m < 4 ? Sim.MEDALS[m] + ' is ' + dec(t - medalTimes[m], 2) + ' s away.' : 'Flash medal on today\'s run.') + ' Day ' + d.streak + ' of your streak. A new run comes at midnight.';
    }
    if (R.bestLap > 0 && (!b.lap || R.bestLap < b.lap)) b.lap = R.bestLap;
    const after = stamps();
    for (const u of UNLOCKS) if (before < u[2] && after >= u[2]) out.unlocked.push(itemsOf(u[0])[u[1]].name);
    if (after < STAMPS_MAX && !out.unlocked.length) { const nx = UNLOCKS.find(u => u[2] > after); if (nx) out.next = itemsOf(nx[0])[nx[1]].name + ' at ' + nx[2] + ' stamps (' + after + ' now)'; }
    persist();
    return out;
  }

  // ---- developing the photo --------------------------------------------------------------------
  function develop() {
    const B = 80, CAP = 190, c = Sc.canvas(W + 2 * B, H + B + CAP), g = c.getContext('2d');
    const R = S.player, st = R.stats, pc = stage.cam, done = !!S.laps && R.finished, dnf = !!S.laps && !R.finished, race = mode === 'race';
    g.fillStyle = '#efe7d4'; g.fillRect(0, 0, c.width, c.height);
    g.save(); g.translate(B, B); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    const secs = Math.max(1, S.time);
    Sc.drawSky(g, pc, W, H, secs, Math.max(0.03, secs * Sc.STAR_RATE), Math.min(1, secs / Sc.BEAM_PERIOD / 3));
    Sc.drawTrack(g, pc, T, Sc.allSegs(T, pc), { wall: 0.3, lamps: 6, reach: 560, ap: null });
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
    const share = st.berms ? st.perfects / st.berms : 0, grade = EXPOSURE[share >= 0.75 ? 3 : share >= 0.5 ? 2 : share >= 0.25 ? 1 : 0];
    const count = store.get(KEY.count, 0) + 1, ink = '#211c1c', y0 = H + B;
    store.set(KEY.count, count);
    const date = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
    g.fillStyle = ink; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = '64px Anton, Impact, sans-serif'; g.fillText('ACORN OVERDRIVE', B, y0 + 92);
    const tw = g.measureText('ACORN OVERDRIVE').width;
    g.font = '700 30px "Space Grotesk", sans-serif'; g.fillStyle = '#c2572b';
    g.fillText('F L A S H P O I N T', B + tw + 34, y0 + 90);
    g.fillStyle = ink; g.font = '500 28px "Space Grotesk", sans-serif';
    g.fillText(T.name + (T.mirror ? ' mirrored' : '') + ' · ' + date + ' · Exposure ' + clock(secs) + ' · ' + grade + ' · ' + stars + (stars === 1 ? ' star' : ' stars'), B, y0 + 142);
    g.textAlign = 'right';
    const head = done ? (race ? 'P' + R.place + ' · ' : '') + lapClock(R.finishTime) : dnf ? 'DNF · LAP ' + clamp(R.lap, 1, S.laps) + '/' + S.laps : 'BULB · ' + Math.max(0, R.lap - 1) + (R.lap - 1 === 1 ? ' LAP' : ' LAPS');
    g.font = '64px Anton, Impact, sans-serif'; g.fillText(head, W + B, y0 + 92);
    g.font = '500 28px "Space Grotesk", sans-serif';
    g.fillText(MODE[mode].kicker + ' · Top ' + kmh(st.topSpeed) + ' km/h · ' + st.perfects + ' Perfect of ' + st.berms + ' · No. ' + String(count).padStart(3, '0'), W + B, y0 + 142);
    photo = c;
    // screen
    const paper = $('paper'); paper.textContent = ''; paper.appendChild(c);
    const res = book();
    $('printKicker').textContent = res.pb ? 'New Personal Best' : 'Developed · ' + MODE[mode].kicker + ' · ' + T.name;
    $('printPlace').textContent = done ? (race ? 'P' + R.place : res.medal ? Sim.MEDALS[res.medal - 1] : 'No Medal') : dnf ? 'DNF' : clock(secs);
    $('printPlace').className = 'print-lux' + (!race && done ? ' m' + res.medal : '');
    $('printTime').textContent = done ? lapClock(R.finishTime) : dnf ? 'Lap ' + clamp(R.lap, 1, S.laps) + ' of ' + S.laps : Math.max(0, R.lap - 1) + (R.lap - 1 === 1 ? ' lap' : ' laps') + ' on the exposure';
    $('printGoal').textContent = res.goal; $('printGoal').hidden = !res.goal;
    const med = $('printMedals'); med.textContent = ''; med.hidden = !(timed && done);
    if (timed && done) Sim.MEDALS.forEach((name, i) => {
      const li = document.createElement('li'), b = document.createElement('b'), t = document.createElement('em');
      li.className = 'm' + (i + 1) + (res.medal > i ? ' on' : ''); b.textContent = name; t.textContent = lapClock(medalTimes[i]); li.append(b, t); med.appendChild(li);
    });
    const rows = [['Exposure', grade + ' · ' + stars + (stars === 1 ? ' star' : ' stars')], ['Perfect · Good', st.perfects + ' · ' + st.goods + ' of ' + st.berms], ['Best Streak · Tier', st.comboBest + ' · ' + Sim.TIERS[st.tierBest].name], ['Top Speed', kmh(st.topSpeed) + ' km/h'], ['Best Lap', R.bestLap ? lapClock(R.bestLap) : 'none'], ['Rolls · Whips', st.rolls + ' · ' + st.whips], ['Scrapes · Bails', st.scrapes + ' · ' + st.bails]];
    if (race) rows.splice(4, 1);
    $('printStats').innerHTML = rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('');
    const field = $('printField'); field.textContent = ''; field.hidden = !(race && done);
    if (race && done) {
      S.racers.slice().sort((a, b) => a.place - b.place).forEach(X => {
        const li = document.createElement('li'), b = document.createElement('b'), n = document.createElement('span'), t = document.createElement('em');
        b.textContent = X.place; n.textContent = X.name + (X.ace ? ' · Ace' : '');
        t.textContent = X.id === 0 ? lapClock(R.finishTime) : X.finished ? (X.finishTime < R.finishTime ? '−' : '+') + dec(Math.abs(X.finishTime - R.finishTime), 2) : '+' + dec(Math.max(0.1, (R.prog - X.prog) / Math.max(12, X.v)), 1);
        if (X.id === 0) li.className = 'me';
        li.append(b, n, t); field.appendChild(li);
      });
    }
    const un = $('printUnlock'); un.hidden = !(res.unlocked.length || res.next);
    un.className = 'unlock' + (res.unlocked.length ? ' new' : '');
    un.textContent = res.unlocked.length ? 'New in the locker: ' + res.unlocked.join(', ') : res.next ? 'Next in the locker: ' + res.next : '';
    const idx = Sim.CIRCUITS.findIndex(d => d.id === circuit), nxt = Sim.CIRCUITS[(idx + 1) % Sim.CIRCUITS.length];
    $('btnNext').hidden = mode === 'daily';
    $('btnNext').title = nxt.name; $('btnNext').dataset.id = nxt.id;
    const th = Sc.canvas(480, 270); th.getContext('2d').drawImage(c, B, B, W, H, 0, 0, 480, 270);
    const sheet = store.get(KEY.sheet, []);
    sheet.unshift({ img: TEST ? '' : th.toDataURL('image/jpeg', 0.72), cap: done ? (race ? 'P' + R.place + ' ' : '') + lapClock(R.finishTime) : dnf ? 'DNF' : 'Bulb', nr: count });
    store.set(KEY.sheet, sheet.slice(0, 4));
    return c;
  }
  function savePhoto() {
    if (!photo) return;
    photo.toBlob(blob => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'acorn-flashpoint-' + String(store.get(KEY.count, 1)).padStart(3, '0') + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  }

  // ---- menu ------------------------------------------------------------------------------------
  function miniMap(t, left, right) {
    const b = t.box, sc = Math.min(64 / (b.maxX - b.minX), 44 / (b.maxZ - b.minZ));
    let d = '';
    for (let i = 0; i < t.n; i += 4) d += (i ? 'L' : 'M') + (36 + (t.X[i] - b.cx) * sc).toFixed(1) + ' ' + (26 - (t.Z[i] - b.cz) * sc).toFixed(1);
    return '<svg viewBox="0 0 72 52" aria-hidden="true"><path d="' + d + 'Z" fill="none" stroke="' + left + '" stroke-width="2.2" stroke-linejoin="round"/><path d="' + d + 'Z" fill="none" stroke="' + right + '" stroke-width="2.2" stroke-linejoin="round" stroke-dasharray="40 400"/></svg>';
  }
  function card(html, name, note, badge, on) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'circuit' + (on ? ' on' : ''); b.setAttribute('aria-pressed', String(!!on));
    b.innerHTML = html + '<span><b></b><i></i><em></em></span>';
    b.querySelector('b').textContent = name; b.querySelector('i').textContent = note; b.querySelector('em').textContent = badge;
    return b;
  }
  function renderMenu() {
    const box = $('circuits');
    box.textContent = '';
    for (const t of document.querySelectorAll('#modes button')) { const on = t.dataset.mode === mode; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); }
    if (mode === 'daily') {
      const d = Sim.daily(today()), t = Sim.track(d.circuit, d.variant), sv = save.daily, mine = sv.date === d.date;
      const b = card(miniMap(t, t.left, t.right), t.name + (d.mirror ? ' · mirrored' : ''), d.mod.name + ': ' + d.mod.note, mine && sv.time ? 'Today ' + lapClock(sv.time) + (sv.medal ? ' · ' + Sim.MEDALS[sv.medal - 1] : '') + ' · day ' + sv.streak : sv.date === dayBefore(d.date) ? 'Day ' + ((sv.streak || 0) + 1) + ' of your streak is waiting' : 'One circuit a day, the same for everyone', true);
      b.disabled = true; box.appendChild(b);
    } else for (const def of Sim.CIRCUITS) {
      const m = save.best[def.id] || {}, t = Sim.track(def.id);
      const badge = mode === 'race' ? (m.place ? 'Best P' + m.place + ' · ' + lapClock(m.time) + (m.ace ? ' · Ace beaten' : '') : 'No race yet')
        : mode === 'attack' ? (m.ta ? (m.medal ? Sim.MEDALS[m.medal - 1] : 'No medal') + ' · ' + lapClock(m.ta) : 'No time yet') : (m.lap ? 'Best lap ' + lapClock(m.lap) : 'No lap yet');
      const b = card(miniMap(t, def.left, def.right), def.name, def.laps + ' laps · ' + def.note, badge, def.id === circuit);
      b.dataset.id = def.id;
      b.onclick = () => { if (circuit !== def.id) { circuit = def.id; save.circuit = circuit; persist(); attract(); } };
      box.appendChild(b);
    }
    const def = Sim.CIRCUITS.find(d => d.id === circuit), n = ['', 'One lap', 'Two laps', 'Three laps', 'Four laps'][def.laps] || def.laps + ' laps';
    $('startTitle').textContent = MODE[mode].title;
    $('startRule').textContent = mode === 'race' ? n + ', five rivals, you start last. Beat Pepper, the Ace'
      : mode === 'attack' ? 'Alone against the clock, four medals and your own ghost'
        : mode === 'daily' ? 'Today\'s circuit, today\'s twist, four medals' : 'Free laps until you close the shutter';
    $('stampCount').textContent = stamps() + '/' + STAMPS_MAX;
    const sheet = store.get(KEY.sheet, []).filter(f => f.img);
    $('sheet').hidden = !sheet.length;
    $('sheetFrames').innerHTML = '';
    for (const f of sheet.slice(0, 4)) {
      const fig = document.createElement('figure'), img = new Image(); img.src = f.img; img.alt = 'Exposure No. ' + f.nr;
      const cap = document.createElement('figcaption'), a = document.createElement('span'), b = document.createElement('span');
      a.textContent = String(f.nr).padStart(3, '0'); b.textContent = f.cap; cap.append(a, b);
      fig.appendChild(img); fig.appendChild(cap); $('sheetFrames').appendChild(fig);
    }
    $('btnSound').textContent = !snd.on ? 'Sound off' : awake || TEST ? 'Sound on' : 'Start sound'; $('btnSound').setAttribute('aria-pressed', String(snd.on));
  }
  function setMode(m) { if (m === mode || !MODE[m]) return; const wasDaily = mode === 'daily'; mode = m; save.mode = m; persist(); if (wasDaily || m === 'daily') attract(); else { setState('menu'); renderMenu(); } }
  function toggleSound() {
    if (!awake && snd.on && !TEST) { wake(); return; }      // the first press only lets the sound start
    snd.setOn(!snd.on); store.set(KEY.sound, snd.on); renderMenu();
  }
  function openHelp() { if (state === 'play') pause(); $('help').hidden = false; $('btnHelpClose').focus(); }
  function closeHelp() { $('help').hidden = true; }

  // ---- locker ----------------------------------------------------------------------------------
  const STILL = { kind: 'squirrel', c: 0, v: 0, vx: 0, lean: 0, steer: 0, striding: false, rudder: false, mode: 'ride', wob: 0, air: null };
  function drawLocker() {
    const c = $('lockerView'), g = c.getContext('2d'), w = c.width, h = c.height, k = 250, ox = w / 2, oy = h - 54;
    const rig = new Juno.Rig('squirrel', gearOf()), set = (Sc.TRAILS.find(t => t.id === save.gear.trail) || Sc.TRAILS[0]).gels, col = set[0];
    for (let i = 0; i < 360; i++) rig.step(STILL, Sim.DT);
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#0a1030'); bg.addColorStop(0.72, '#141e4c'); bg.addColorStop(0.73, '#27346e'); bg.addColorStop(1, '#141c44');
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    set.forEach((gl, i) => { g.strokeStyle = gl.wheelA; g.globalAlpha = 0.8; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(26 + i * 16, h - 22); g.lineTo(36 + i * 16, h - 34); g.stroke(); });
    g.globalAlpha = 1;
    for (let i = 0; i < 3; i++) { const q = rig.frame(rig.lights[NAMES[i]], Q2); Sc.halo(g, ox + q.x * k, oy - q.y * k, (i === 2 ? 0.5 : 0.44) * k, col[NAMES[i]], 0.9); }
    g.globalCompositeOperation = 'source-over';
    g.save(); g.transform(k, 0, 0, -k, ox, oy);
    Juno.draw(g, rig, rig.look.pal, col, { rimL: '#ff4f8b', rimR: '#3df0d0', lod: 0, ghost: false });
    g.restore();
  }
  function renderLocker() {
    const n = stamps(), box = $('lockerSlots');
    $('lockerInfo').textContent = n + ' of ' + STAMPS_MAX + ' stamps. A circuit gives up to seven: four medals in Time Attack, a podium, a win and the Ace beaten.';
    box.textContent = '';
    for (const [slot, label] of SLOTS) {
      const row = document.createElement('div'), h = document.createElement('h3'); row.className = 'slot'; h.textContent = label; row.appendChild(h);
      itemsOf(slot).forEach((it, i) => {
        const b = document.createElement('button'), open = unlocked(slot, i), u = UNLOCKS.find(x => x[0] === slot && x[1] === i);
        b.type = 'button'; b.className = 'item' + (save.gear[slot] === it.id ? ' on' : '') + (open ? '' : ' locked'); b.disabled = !open;
        b.textContent = open ? it.name : it.name + ' · ' + u[2] + ' stamps';
        b.onclick = () => { save.gear[slot] = it.id; persist(); renderLocker(); };
        row.appendChild(b);
      });
      box.appendChild(row);
    }
    drawLocker();
  }
  function openLocker() { $('locker').hidden = false; renderLocker(); $('btnLockerClose').focus(); }
  function closeLocker() { if ($('locker').hidden) return; $('locker').hidden = true; if (state === 'menu') attract(); }

  for (const t of document.querySelectorAll('#modes button')) t.onclick = () => setMode(t.dataset.mode);
  $('btnStart').onclick = () => start(mode);
  $('btnLocker').onclick = openLocker; $('btnLockerClose').onclick = closeLocker;
  $('btnHelp').onclick = openHelp; $('btnPauseHelp').onclick = openHelp; $('btnHelpClose').onclick = closeHelp;
  $('btnSound').onclick = toggleSound;
  $('btnPause').onclick = pause; $('btnResume').onclick = resume;
  $('btnClose').onclick = () => { Sim.finish(S); S.events.length = 0; finish(); };
  $('btnRestart').onclick = () => start(mode);
  $('btnMenu').onclick = () => { snd.setLevel(0, false); snd.hush(false); snd.play('menu'); attract(); };
  $('btnAgain').onclick = () => start(mode);
  $('btnNext').onclick = () => { save.circuit = $('btnNext').dataset.id; persist(); start(mode, null, $('btnNext').dataset.id); };
  $('btnSave').onclick = savePhoto;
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
    let runPilot = null, runKey = '';
    window.__flash = {
      shot: q => { const c = Sc.canvas(1280, 810); c.getContext('2d').drawImage(photo, 0, 0, 1280, 810); return c.toDataURL('image/jpeg', q || 0.85); },
      get state() { return state; }, get sim() { return S; }, get photo() { return photo; }, get circuit() { return circuit; }, get mode() { return mode; },
      get save() { return save; }, get stamps() { return stamps(); }, get stars() { return stars; }, get ghost() { return ghost; }, get medals() { return medalTimes; }, get split() { return split; },
      input, stage, fx, cam, store,
      start: (m, seed, id) => { manual = true; runKey = ''; begin(m || 'race', seed == null ? 1 : seed, id); },
      /** The same session in real time, with a pilot on Juno's skates. */
      watch: (m, seed, id, opts) => { manual = false; begin(m || 'race', seed == null ? 1 : seed, id); pilot = Sim.pilotOpts(Object.assign({ skill: 1, acorns: true }, opts || {})); },
      /** Advance the session by whole ticks without waiting for frames. A pilot skates unless opts is false. */
      run(seconds, opts) {
        // the pilot keeps its plans from one call to the next, unless it is given new settings or a new session
        const key = JSON.stringify(opts || 0);
        if (opts !== false && runKey !== key) { runKey = key; runPilot = Sim.pilotOpts(Object.assign({ skill: 1, acorns: true }, opts || {})); }
        const o = opts === false ? null : runPilot, n = Math.round(seconds * 120), R = S.player;
        for (let i = 0; i < n && state === 'play'; i++) {
          if (o) Sim.pilot(S, R, input, o);
          Sim.step(S, input);
          if (rec && !R.finished) Ghost.sample(rec, S);
          for (const v of V) { v.rig.step(v.R, Sim.DT); paintLights(v, 1); }
          stepGhost();
          if (!R.air && R.mode === 'ride' && S.time > 0 && !R.finished) trace.mark(R.lap, R.s, R.x, R.gel);
          const ended = S.events.some(e => e.type === 'end');
          for (const e of S.events) if (e.type !== 'end') onEvent(e);
          S.events.length = 0;
          ap.id = R.apI; ap.cue = Math.max(0, Sim.pumpCue(R)); ap.armed = R.c >= 0.45 && !R.auto; ap.age += Sim.DT;
          if (ghost && S.tick % 24 === 0 && S.time > 0.5 && !R.finished) split = S.time - Ghost.timeAt(ghost, R.prog);
          if (ended) { develop(); setState('print'); }
        }
        hud.update();
        return { time: S.time, state, place: R.place, lap: R.lap, finished: R.finished, finishTime: R.finishTime, stats: R.stats, tier: R.tier };
      },
      lit: () => stage.lit(),
      pause, resume, attract, setMode, openLocker, closeLocker,
    };
  }
})();
