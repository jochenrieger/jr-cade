/* Acorn Overdrive · Neon Trails – loop, input, camera, HUD and the developed photo.
   The simulation advances in fixed 120 Hz ticks. Each tick also lays one stroke per light onto the exposure,
   so the photo is a record of the ticks and does not depend on the display's frame rate. */
(function () {
  'use strict';
  const Sim = window.NeonSim, Sc = window.NeonScene, Juno = window.NeonJuno;
  const Bot = window.NeonBot.Bot, Sound = window.NeonAudio.Sound;
  const W = Sc.W, H = Sc.H, PPM = Sc.PPM;
  const $ = id => document.getElementById(id);
  const TEST = new URLSearchParams(location.search).has('test');
  const API = (TEST && !new URLSearchParams(location.search).has('api')) || !/^https?:$/.test(location.protocol) ? '' : (((document.querySelector('meta[name="hall-of-fame-api"]') || {}).content || '').trim().replace(/\/+$/, ''));
  const KEY = { name: 'acorn-neon-name', client: 'acorn-neon-client', best: 'acorn-neon-best', sheet: 'acorn-neon-kontaktbogen', sound: 'acorn-neon-ton', count: 'acorn-neon-zaehler' };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be full or blocked */ } },
  };
  const de = n => Math.round(n).toLocaleString('de-DE');
  const dec = (n, d) => n.toFixed(d == null ? 1 : d).replace('.', ',');
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  const view = $('view'), vg = view.getContext('2d');
  const stage = new Sc.Stage();
  const sprite = Sc.canvas(8, 8), rim = Sc.canvas(8, 8), sg = sprite.getContext('2d'), rg = rim.getContext('2d');
  const snd = new Sound();
  snd.on = store.get(KEY.sound, true);

  let state = 'menu';                 // menu | play | pause | developing | print
  let S = null, rig = new Juno.Rig(), bot = null, mode = 'timed';
  let acc = 0, last = 0, wall = 0, dpr = 1, vw = 0, vh = 0, manual = false;
  const cam = { s: 1, x: 0, y: 0, ox: 0, oy: 0, visW: W, visH: H, fw: 0, fh: 0, shake: 0 };
  const input = { crouch: false, dir: 0, lane: 0, tail: false };
  const keys = new Set(), touch = { left: false, right: false, up: false, down: false, pump: false, tail: false };
  const prev = { wheelA: null, wheelB: null, tail: null, lamp: null };
  let particles = [], apexPose = null, apexId = 0, bestPose = null, noteIdx = -1, lastHeight = 0, photo = null, callTimer = 0;
  const P = {}, Q = {};
  const AFTERGLOW = 3.2, TRACE = 0.16;   // seconds until a third of a trail's light is left; brightness of the kept trace

  // ---- layout and camera -----------------------------------------------------------------------
  function layout() {
    dpr = Math.min(2, window.devicePixelRatio || 1); vw = window.innerWidth; vh = window.innerHeight;
    view.width = Math.round(vw * dpr); view.height = Math.round(vh * dpr);
    let s = Math.max(vw / W, vh / H);
    if (vw / s < 1100) s = vw / 1100;                   // narrow screens keep eleven metres of the frame in view
    cam.s = s; cam.visW = Math.min(W, vw / s); cam.visH = Math.min(H, vh / s);
    cam.fw = cam.visW * s; cam.fh = cam.visH * s;
    cam.ox = (vw - cam.fw) / 2;
    const free = vh - cam.fh;
    cam.oy = free > 0 ? free * 0.36 : 0;
    cam.y = (H - cam.visH) * 0.62;
    cam.x = (W - cam.visW) / 2;
  }
  function follow(dt) {
    const slack = W - cam.visW;
    if (slack < 200 || !S || state === 'menu') { cam.x += (slack / 2 - cam.x) * Math.min(1, 4 * dt); return; }
    const jx = Sc.px(rig.po.x || 0, S.z);
    const lo = Math.min(330, slack / 2), hi = Math.max(slack - 330, slack / 2);
    const target = Math.max(lo, Math.min(hi, jx - cam.visW / 2 + S.w * 9));
    cam.x += (target - cam.x) * Math.min(1, 3.2 * dt);
  }

  // ---- session ---------------------------------------------------------------------------------
  function setState(next) {
    state = next;
    document.body.className = 'is-' + next + (document.body.classList.contains('touch') ? ' touch' : '') + (S && S.od > 0 && next === 'play' ? ' overdrive' : '');
    $('menu').hidden = next !== 'menu';
    $('hud').hidden = !(next === 'play' || next === 'pause');
    $('pause').hidden = next !== 'pause';
    $('print').hidden = next !== 'print';
    $('touch').hidden = !(next === 'play' && document.body.classList.contains('touch'));
  }
  function resetLights() { prev.wheelA = prev.wheelB = prev.tail = prev.lamp = null; }
  function shutter(then) {
    const el = $('shutter');
    el.classList.add('closed'); snd.shutter();
    setTimeout(() => { then(); requestAnimationFrame(() => el.classList.remove('closed')); }, TEST ? 0 : 190);
  }

  function attract() {
    if (typeof hof !== 'undefined') hof.runId++;
    S = Sim.create({ limit: 0, seed: 7 }); rig = new Juno.Rig(); bot = new Bot({ flips: 1, lanes: false });
    stage.open(); resetLights(); particles = []; setState('menu'); renderMenu();
  }
  function begin(m, seed) {
    mode = m;
    S = Sim.create({ limit: m === 'timed' ? 60 : 0, seed: seed == null ? (Date.now() & 0x7fffffff) : seed });
    rig = new Juno.Rig(); bot = null;
    stage.open(); resetLights(); particles = []; apexPose = bestPose = null; noteIdx = -1; lastHeight = 0; acc = 0;
    $('hudMode').textContent = m === 'timed' ? '60 s' : 'Bulb';
    $('hudTurns').innerHTML = m === 'timed' ? '<i></i><i></i><i></i><i></i><i></i><i></i>' : '';
    hud.reset();
    hof.newRun(m);
    setState('play');
    snd.setLevel(0, false); snd.play('game'); snd.hush(false);
  }
  function start(m, seed) {
    wake();
    shutter(() => begin(m, seed));
  }
  function pause() { if (state === 'play') { setState('pause'); snd.roll(0, false); snd.hush(true); $('pauseInfo').textContent = 'Der Verschluss bleibt offen. ' + de(S.score) + ' Lux bisher.'; } }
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
    input.lane = ((keys.has('ArrowUp') || keys.has('KeyW') || touch.up) ? 1 : 0) - ((keys.has('ArrowDown') || keys.has('KeyS') || touch.down) ? 1 : 0);
    input.tail = keys.has('KeyT') || touch.tail;
  }
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;          // typing a name
    if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); return; }
    const modal = !$('help').hidden || !$('top').hidden;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (modal) { closeHelp(); $('top').hidden = true; } else if (state === 'play') pause(); else if (state === 'pause') resume();
      return;
    }
    if (e.code === 'KeyM') { toggleSound(); return; }
    if (modal) return;
    if (e.code === 'Enter' || e.code === 'Space') {
      const tag = document.activeElement && document.activeElement.tagName;
      if (state === 'menu' && (tag === 'BUTTON' || (tag === 'A' && e.code === 'Enter'))) return;
      if (state === 'menu') { e.preventDefault(); start('timed'); return; }
      if (state === 'print' && e.code === 'Enter') { start(mode); return; }
    }
    if (state === 'play') { keys.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); }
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
    reset() { this.cache = {}; $('hudCall').className = 'hud-call'; this.update(); },
    call(title, sub, cls, ms) {
      const el = $('hudCall');
      el.firstElementChild.textContent = title; el.lastElementChild.textContent = sub || '';
      el.className = 'hud-call show ' + (cls || '');
      clearTimeout(callTimer); callTimer = setTimeout(() => el.classList.remove('show'), ms || 1500);
    },
    update() {
      if (!S) return;
      const t = S.limit ? Math.max(0, S.limit - S.time) : S.time;
      this.put('hudTime', clock(S.limit ? Math.ceil(t) : t));
      this.put('hudScore', de(S.score));
      const mult = (1 + 0.25 * Math.min(S.chain, 8)) * (S.od > 0 ? 2 : 1);
      this.put('hudChain', S.chain > 0 || S.od > 0 ? '×' + dec(mult, 2).replace(/,?0+$/, '') + (S.chain > 0 ? ' · Kette ' + S.chain : '') : '');
      const turns = $('hudTurns').children, done = Math.floor(S.time / Sc.BEAM_PERIOD);
      for (let i = 0; i < turns.length; i++) turns[i].classList.toggle('on', i < done);
      const pips = $('hudAcorns').querySelectorAll('.pips i');
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < S.pips);
      const od = S.od > 0;
      $('hudAcorns').classList.toggle('drive', od);
      this.put('hudAcornLabel', od ? 'Overdrive ' + dec(S.od) + ' s' : 'Eicheln');
      if (od) $('hudOd').style.width = Math.min(100, S.od / Sim.OD_TIME * 100) + '%';
      const cue = S.c > 0.3 ? Sim.pumpCue(S) : 0, go = cue > 0.3 && S.c > 0.5;
      $('hudPump').style.width = Math.round(cue * 100) + '%';
      $('hudMeter').classList.toggle('go', go); $('touchPump').classList.toggle('go', go);
      this.put('hudHeight', dec(S.air ? Math.max(0, Math.abs(S.s) - Sim.S_COPING) : lastHeight) + ' m');
      document.body.classList.toggle('overdrive', od && state === 'play');
      // one line of coaching until the player has shown each skill once
      const st = S.stats, tap = document.body.classList.contains('touch');
      let hint = '';
      if (st.pumps < 2) hint = 'Juno pumpt von selbst. Mehr Schwung: ' + (tap ? 'PUMP' : 'Leertaste') + ' im Flat halten, in der Kurve loslassen';
      else if (st.bestAir > 1.2 && st.flips + st.whips === 0) hint = tap ? 'In der Luft: ◀ oder ▶ für einen Flip, TAIL für den Tail Whip' : 'In der Luft: ← oder → für einen Flip, T für den Tail Whip';
      else if (st.acorns === 0 && st.airs >= 4 && S.time > 14) hint = (tap ? '▲ ▼' : '↑ ↓') + ' wechseln die Spur zur Eichel';
      this.put('hudHint', hint);
    },
  };

  // ---- light -----------------------------------------------------------------------------------
  function lightColours() {
    if (S.mode === 'bail') return { wheelA: '#ff3b30', wheelB: '#ff3b30', tail: '#ff5a3c', lamp: '#ffd0c8' };
    if (S.od > 0) {
      const h = (S.time * 170) % 360;
      return { wheelA: 'hsl(' + h + ',100%,60%)', wheelB: 'hsl(' + ((h + 70) % 360) + ',100%,60%)', tail: 'hsl(' + ((h + 190) % 360) + ',100%,62%)', lamp: '#ffffff' };
    }
    return Sc.GELS[S.gel];
  }
  function paintLight(dim) {
    const k = Sc.scaleAt(S.z), sc = k * PPM, col = lightColours(), L = rig.lights;
    const flick = S.mode === 'bail' ? 0.25 + 0.75 * Math.abs(Math.sin(S.tick * 1.7)) : 1, wide = S.od > 0 ? 1.5 : 1, a = (dim || 1) * flick;
    for (const name of ['wheelA', 'wheelB', 'tail', 'lamp']) {
      const x = Sc.CX + L[name].x * sc, y = Sc.HORIZON - (L[name].y - Sc.EYE) * sc, p = prev[name];
      if (p) {
        if (name === 'tail') {                       // the brush: a soft band with a bright thread in it
          stage.stroke(p.x, p.y, x, y, col.tail, 5 * k * wide, 0.13 * a, 15 * k * wide, 0.07 * a);
          stage.stroke(p.x, p.y, x, y, col.tail, 1.3 * k, 0.36 * a);
        } else if (name === 'lamp') stage.stroke(p.x, p.y, x, y, col.lamp, 1.2 * k, 0.34 * a, 6 * k, 0.03 * a);
        else stage.stroke(p.x, p.y, x, y, col[name], 2.1 * k * wide, 0.5 * a, 10 * k * wide, 0.08 * a);
        p.x = x; p.y = y;
      } else prev[name] = { x, y };
    }
  }
  function sparks(x, y, n, col, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = speed * (0.3 + Math.random());
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life, max: life, col, size: 1 + Math.random() * 2 });
    }
  }
  const framePoint = (p, out) => { const k = Sc.scaleAt(S.z) * PPM; out.x = Sc.CX + p.x * k; out.y = Sc.HORIZON - (p.y - Sc.EYE) * k; return out; };

  function onEvent(e) {
    const live = state === 'play';
    if (e.type === 'apex') { apexPose = rig.snapshot(); apexId = e.airId; return; }
    if (e.type === 'end') { if (live) finish(); return; }
    const at = framePoint(rig.o, P), gel = Sc.GELS[S.gel];
    if (e.type === 'pump') { rig.pump = Math.min(1, e.gain / 0.9); sparks(at.x, at.y, Math.round(4 + e.gain * 9), gel.wheelA, 150 + e.gain * 120, 0.4); if (live) snd.pump(e.gain); }
    else if (e.type === 'assist') { return; }
    else if (e.type === 'takeoff') { if (live) snd.clack(); }
    else if (e.type === 'whipStart') { if (live) snd.whip(); }
    else if (e.type === 'acorn') {
      const a = Sc.proj(e.side * (Sim.WALL_X - 0.6), Sim.H_COPING + e.h, e.z, Q);
      stage.flare(a.x, a.y, Sc.GELS[e.gel].wheelA, 80 * a.k, 0.5); sparks(a.x, a.y, 26, Sc.GELS[e.gel].wheelA, 260, 0.7);
      if (live) { snd.acorn(); hud.call('Eichel', 'Sicher landen', '', 1100); }
    } else if (e.type === 'bank') {
      lastHeight = e.height;
      if (e.best && apexPose && apexId === e.airId) bestPose = apexPose;
      sparks(at.x, at.y, e.result === 'clean' ? 10 : 22, e.result === 'clean' ? '#ffffff' : '#ff8a5c', 170, 0.35);
      if (!live) return;
      snd.land(e.result === 'clean');
      if (e.result !== 'clean') cam.shake = 5;
      const tricks = e.items.filter(i => i.k !== 'air').map(i => i.label), air = e.items.find(i => i.k === 'air');
      if (e.gain > 0 && (tricks.length || e.height >= 1)) {
        const title = (tricks.length ? tricks.join(' + ') : air.label);
        const note = e.result === 'clean' ? (e.perfect ? ' · perfekt gelandet' : '') + (e.mult > 1 ? ' · ×' + dec(e.mult, 2).replace(/,?0+$/, '') : '') : ' · wacklig: halbe Lux, weniger Tempo';
        hud.call(title, '+' + de(e.gain) + ' Lux' + (tricks.length && air ? ' · ' + air.label : '') + note, e.result === 'clean' ? '' : 'bad', 1700);
      }
    } else if (e.type === 'bail') {
      cam.shake = 12; sparks(at.x, at.y, 30, '#ff5a3c', 260, 0.6);
      if (live) { snd.bail(); hud.call('Sturz', e.reason === 'whip' ? 'Tail Whip kaum begonnen' : 'Flip zu weit weg von den Füßen', 'bad', 1700); }
    } else if (e.type === 'overdrive') { if (live) hud.call('Overdrive', 'Doppelte Lux · ' + Sim.OD_TIME + ' Sekunden', 'drive', 2200); }
    else if (e.type === 'chainLost') { if (live) hud.call('Kette gerissen', 'Die Kante nicht erreicht', 'bad', 1100); }
  }

  function tick() {
    if (bot) bot.drive(S, input); else readInput();
    Sim.step(S, input);
    rig.step(S, Sim.DT);
    paintLight(bot ? 0.8 : 1);
    for (let i = 0; i < S.events.length; i++) onEvent(S.events[i]);
    S.events.length = 0;
    if (state !== 'play') return;
    if (S.air) {
      const idx = Math.floor(Math.max(0, Math.abs(S.s) - Sim.S_COPING) / 0.5);
      if (idx !== noteIdx) { noteIdx = idx; snd.airNote(idx, 0.7 + Math.min(0.6, idx * 0.08)); }
    } else noteIdx = -1;
    if (S.tick % 12 === 0) {
      snd.roll(Math.abs(S.w), !S.air);
      snd.setLevel(S.chain >= 3 ? 2 : S.chain >= 1 ? 1 : 0, S.od > 0);
    }
  }

  // ---- drawing ---------------------------------------------------------------------------------
  function frameTransform() {
    const s = cam.s * dpr, jx = cam.shake ? (Math.random() - 0.5) * cam.shake : 0, jy = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
    vg.setTransform(s, 0, 0, s, (cam.ox - cam.x * cam.s + jx) * dpr, (cam.oy - cam.y * cam.s + jy) * dpr);
  }
  function drawJuno(beam) {
    const k = Sc.scaleAt(S.z), ppm = k * PPM * cam.s * dpr, size = Math.max(16, Math.ceil(4.6 * ppm));
    if (sprite.width !== size) { sprite.width = sprite.height = rim.width = rim.height = size; }
    const po = rig.po;
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, size, size);
    sg.setTransform(ppm, 0, 0, -ppm, size / 2 - po.x * ppm, size / 2 + po.y * ppm);
    Juno.draw(sg, rig, Juno.NIGHT);
    // rim light: keep only the edge that faces the moon
    const off = Math.max(1.5, ppm * 0.028), warm = Math.pow(beam.toward, 6);
    rg.setTransform(1, 0, 0, 1, 0, 0); rg.globalCompositeOperation = 'source-over'; rg.clearRect(0, 0, size, size);
    rg.drawImage(sprite, 0, 0);
    rg.globalCompositeOperation = 'source-in';
    rg.fillStyle = warm > 0.2 ? 'rgba(255,232,190,' + (0.55 + 0.4 * warm).toFixed(2) + ')' : 'rgba(170,196,255,.62)'; rg.fillRect(0, 0, size, size);
    rg.globalCompositeOperation = 'destination-out'; rg.drawImage(sprite, off, off);
    const fx = Sc.CX + po.x * k * PPM, fy = Sc.HORIZON - (po.y - Sc.EYE) * k * PPM;
    const dx = ((fx - cam.x) * cam.s + cam.ox) * dpr - size / 2, dy = ((fy - cam.y) * cam.s + cam.oy) * dpr - size / 2;
    vg.setTransform(1, 0, 0, 1, 0, 0);
    vg.globalCompositeOperation = 'source-over'; vg.drawImage(sprite, dx, dy);
    vg.globalCompositeOperation = 'lighter'; vg.drawImage(rim, dx, dy);
    vg.globalCompositeOperation = 'source-over';
  }
  function halo(x, y, r, col, alpha) {
    const g = vg.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.12, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    vg.globalAlpha = alpha; vg.fillStyle = g; vg.fillRect(x - r, y - r, r * 2, r * 2); vg.globalAlpha = 1;
  }

  function render(dt) {
    follow(dt);
    cam.shake = Math.max(0, cam.shake - dt * 40);
    vg.setTransform(1, 0, 0, 1, 0, 0); vg.globalCompositeOperation = 'source-over'; vg.globalAlpha = 1;
    vg.fillStyle = '#02030a'; vg.fillRect(0, 0, view.width, view.height);
    vg.save();
    vg.beginPath(); vg.rect(cam.ox * dpr, cam.oy * dpr, cam.fw * dpr, cam.fh * dpr); vg.clip();
    frameTransform();
    const t = S ? S.time : wall;
    vg.drawImage(stage.sky, 0, 0);
    vg.globalCompositeOperation = 'lighter'; vg.drawImage(stage.starTrail, 0, 0);
    const beam = Sc.drawBeam(vg, t, 1);
    vg.globalCompositeOperation = 'source-over';
    vg.drawImage(stage.sea, 0, 0);
    Sc.drawGlints(vg, wall);
    vg.drawImage(stage.pipe, 0, 0);
    if (state === 'play' && Math.floor(wall * 1.6) % 2 === 0) { vg.fillStyle = '#ff3b30'; vg.beginPath(); vg.arc(Sc.REC_LIGHT.x, Sc.REC_LIGHT.y, 4, 0, 7); vg.fill(); }
    if (S) {
      const k = Sc.scaleAt(S.z), sc = k * PPM, col = lightColours(), gel = Sc.GELS[S.gel];
      // her shadow on the wood
      if (!S.air) {
        const o = framePoint(rig.o, P), p = Sim.at(S.s, Q);
        vg.save(); vg.translate(o.x, o.y); vg.rotate(-p.side * p.th); vg.scale(1, 0.22);
        const sh = vg.createRadialGradient(0, 0, 0, 0, 0, 0.62 * sc);
        sh.addColorStop(0, 'rgba(0,0,6,.55)'); sh.addColorStop(1, 'rgba(0,0,6,0)');
        vg.fillStyle = sh; vg.beginPath(); vg.arc(0, 0, 0.62 * sc, 0, 7); vg.fill(); vg.restore();
      }
      // what the shutter has gathered so far
      vg.globalCompositeOperation = 'lighter';
      // the fresh light, and under it a faint trace of everything the shutter has gathered
      if (state !== 'menu') { vg.globalAlpha = TRACE; vg.drawImage(stage.glow, 0, 0, W, H); vg.drawImage(stage.exposure, 0, 0); vg.globalAlpha = 1; }
      vg.drawImage(stage.liveGlow, 0, 0, W, H); vg.drawImage(stage.live, 0, 0);
      // the acorn above the lip, with its lane marked on the coping
      const ac = S.acorn;
      if (ac && !ac.got && state !== 'menu') {
        const a = Sc.proj(ac.side * (Sim.WALL_X - 0.6), Sim.H_COPING + ac.h, ac.z, P), c = Sc.proj(ac.side * Sim.WALL_X, Sim.H_COPING, ac.z, Q);
        const next = Sc.GELS[(S.gel + 1) % Sc.GELS.length].wheelA;
        vg.strokeStyle = next; vg.globalAlpha = 0.35; vg.lineWidth = 1.4; vg.setLineDash([3, 9]);
        vg.beginPath(); vg.moveTo(c.x, c.y); vg.lineTo(a.x, a.y + 40 * a.k); vg.stroke(); vg.setLineDash([]); vg.globalAlpha = 1;
        halo(c.x, c.y, 26 * c.k, next, 0.8);
        vg.globalCompositeOperation = 'source-over';
        Sc.drawAcorn(vg, a.x, a.y, a.k, next, wall);
        vg.globalCompositeOperation = 'lighter';
      }
      // pump cue under the skates
      const cue = S.c > 0.4 ? Sim.pumpCue(S) : 0;
      if (cue > 0.05 && state === 'play') { const o = framePoint(rig.o, P); halo(o.x, o.y, (50 + 90 * cue) * k, gel.wheelA, 0.5 * cue); }
      // sparks, which also leave a trace on the exposure
      for (const p of particles) {
        const a = p.life / p.max;
        vg.globalAlpha = a; vg.fillStyle = p.col; vg.beginPath(); vg.arc(p.x, p.y, p.size * (0.5 + a), 0, 7); vg.fill();
      }
      vg.globalAlpha = 1; vg.globalCompositeOperation = 'source-over';
      drawJuno(beam);
      frameTransform();
      vg.globalCompositeOperation = 'lighter';
      const L = rig.lights;
      for (const name of ['wheelA', 'wheelB', 'tail', 'lamp']) {
        const o = framePoint(L[name], P);
        halo(o.x, o.y, (name === 'lamp' ? 16 : name === 'tail' ? 34 : 30) * k * (S.od > 0 ? 1.5 : 1), col[name], name === 'lamp' ? 0.7 : 0.9);
      }
      vg.globalCompositeOperation = 'source-over';
    }
    const flash = Math.pow(beam.toward, 8);
    if (flash > 0.02) { vg.globalCompositeOperation = 'lighter'; vg.fillStyle = 'rgba(255,236,196,' + (0.07 * flash).toFixed(3) + ')'; vg.fillRect(0, 0, W, H); vg.globalCompositeOperation = 'source-over'; }
    vg.drawImage(stage.vignette, 0, 0);
    vg.restore();
  }

  function updateParticles(dt) {
    if (!particles.length) return;
    for (const p of particles) {
      const x0 = p.x, y0 = p.y;
      p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      stage.stroke(x0, y0, p.x, p.y, p.col, 1, 0.14 * Math.max(0, p.life / p.max));
    }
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
      if (state === 'play' || state === 'menu') {
        updateParticles(dt);
        stage.exposeSky(S.time);
        stage.fade(dt, state === 'menu' ? 5 : AFTERGLOW);
        if (state === 'play') hud.update();
      }
    }
    if (state !== 'print') render(dt);
  }

  // ---- developing the photo --------------------------------------------------------------------
  function develop() {
    const B = 80, CAP = 190, c = Sc.canvas(W + 2 * B, H + B + CAP), g = c.getContext('2d');
    const st = S.stats, pose = bestPose || rig.snapshot();
    g.fillStyle = '#efe7d4'; g.fillRect(0, 0, c.width, c.height);
    g.save(); g.translate(B, B); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    g.drawImage(stage.sky, 0, 0);
    g.globalCompositeOperation = 'lighter'; g.drawImage(stage.starTrail, 0, 0); Sc.drawBeamFan(g, S.time / Sc.BEAM_PERIOD);
    g.globalCompositeOperation = 'source-over'; g.drawImage(stage.sea, 0, 0); Sc.drawGlints(g, 2.4); g.drawImage(stage.pipe, 0, 0);
    g.globalCompositeOperation = 'lighter';
    g.drawImage(stage.glow, 0, 0, W, H); g.globalAlpha = 0.35; g.drawImage(stage.glow, 0, 0, W, H); g.globalAlpha = 1; g.drawImage(stage.exposure, 0, 0);
    // the flash at the end of the exposure freezes Juno at her best moment
    const k = Sc.scaleAt(pose.z), sc = k * PPM, cx = Sc.CX + (pose.o.x + pose.U.x * 0.7) * sc, cy = Sc.HORIZON - (pose.o.y + pose.U.y * 0.7 - Sc.EYE) * sc;
    const fl = g.createRadialGradient(cx, cy, 0, cx, cy, 330 * k);
    fl.addColorStop(0, 'rgba(255,246,226,.22)'); fl.addColorStop(1, 'rgba(255,246,226,0)');
    g.fillStyle = fl; g.fillRect(cx - 340, cy - 340, 680, 680);
    g.globalCompositeOperation = 'source-over';
    g.save(); g.transform(sc, 0, 0, -sc, Sc.CX, Sc.HORIZON + Sc.EYE * sc);
    Juno.draw(g, pose, Juno.FLASH);
    g.restore();
    g.globalCompositeOperation = 'lighter';
    for (const name of ['wheelA', 'wheelB', 'tail']) {
      const x = Sc.CX + pose.lights[name].x * sc, y = Sc.HORIZON - (pose.lights[name].y - Sc.EYE) * sc, r = 26 * k;
      const hg = g.createRadialGradient(x, y, 0, x, y, r);
      hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.15, Sc.GELS[S.gel][name]); hg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = hg; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over'; g.drawImage(stage.vignette, 0, 0);
    g.restore();
    g.strokeStyle = 'rgba(30,24,20,.35)'; g.lineWidth = 2; g.strokeRect(B, B, W, H);
    // caption
    const count = store.get(KEY.count, 0) + 1, secs = Math.round(S.time), ink = '#211c1c', y0 = H + B;
    if (!TEST) store.set(KEY.count, count);
    const date = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    g.fillStyle = ink; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = '64px Anton, Impact, sans-serif'; g.fillText('ACORN OVERDRIVE', B, y0 + 92);
    const tw = g.measureText('ACORN OVERDRIVE').width;
    g.font = '700 30px "Space Grotesk", sans-serif'; g.fillStyle = '#c2572b';
    g.fillText('N E O N   T R A I L S', B + tw + 34, y0 + 90);
    g.fillStyle = ink; g.font = '500 28px "Space Grotesk", sans-serif';
    g.fillText('Kap Koralle · ' + date + ' · Belichtung ' + (mode === 'timed' ? '60 s' : 'Bulb ' + clock(secs)) + ' · f/8 · ISO 100', B, y0 + 142);
    g.textAlign = 'right';
    g.font = '64px Anton, Impact, sans-serif'; g.fillText(de(S.score) + ' LUX', W + B, y0 + 92);
    g.font = '500 28px "Space Grotesk", sans-serif';
    g.fillText('Höchster Air ' + dec(st.bestAir) + ' m · ' + st.flips + (st.flips === 1 ? ' Flip' : ' Flips') + ' · ' + st.acorns + (st.acorns === 1 ? ' Eichel' : ' Eicheln') + ' · Nr. ' + String(count).padStart(3, '0'), W + B, y0 + 142);
    photo = c;
    // screen
    const paper = $('paper'); paper.textContent = ''; paper.appendChild(c);
    const best = store.get(KEY.best, {}), record = S.score > (best[mode] || 0) && S.score > 0;
    if (record && !TEST) { best[mode] = S.score; store.set(KEY.best, best); }
    $('printKicker').textContent = record ? 'Neue Bestmarke' : mode === 'timed' ? 'Entwickelt · 60 s' : 'Entwickelt · Bulb ' + clock(secs);
    $('printLux').textContent = de(S.score);
    hof.offer();
    const rows = [['Höchster Air', dec(st.bestAir) + ' m'], ['Flips', st.flips], ['Tail Whips', st.whips], ['Eicheln', st.acorns], ['Längste Kette', st.chainBest], ['Stürze', st.bails], ['Schnellste Fahrt', dec(st.topSpeed * 3.6, 0) + ' km/h']];
    $('printStats').innerHTML = rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('');
    if (!TEST) {
      const th = Sc.canvas(480, 270); th.getContext('2d').drawImage(c, B, B, W, H, 0, 0, 480, 270);
      const sheet = store.get(KEY.sheet, []);
      sheet.unshift({ img: th.toDataURL('image/jpeg', 0.72), lux: S.score, nr: count });
      store.set(KEY.sheet, sheet.slice(0, 4));
    }
    return c;
  }
  function save() {
    if (!photo) return;
    photo.toBlob(blob => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'acorn-neon-' + String(store.get(KEY.count, 1)).padStart(3, '0') + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  }

  // ---- menu ------------------------------------------------------------------------------------
  function renderMenu() {
    const best = store.get(KEY.best, {}), parts = [];
    if (best.timed) parts.push('Bestmarke 60 s: ' + de(best.timed) + ' Lux');
    if (best.bulb) parts.push('Bulb: ' + de(best.bulb) + ' Lux');
    $('menuBest').textContent = parts.join(' · ');
    const sheet = store.get(KEY.sheet, []);
    $('sheet').hidden = !sheet.length;
    $('sheetFrames').innerHTML = '';
    for (const f of sheet.slice(0, 4)) {
      const fig = document.createElement('figure'), img = new Image(); img.src = f.img; img.alt = 'Aufnahme Nr. ' + f.nr;
      const cap = document.createElement('figcaption'); cap.innerHTML = '<span>' + String(f.nr).padStart(3, '0') + '</span><span>' + de(f.lux) + ' Lux</span>';
      fig.appendChild(img); fig.appendChild(cap); $('sheetFrames').appendChild(fig);
    }
    $('btnSound').textContent = !snd.on ? 'Ton aus' : awake || TEST ? 'Ton an' : 'Ton starten'; $('btnSound').setAttribute('aria-pressed', String(snd.on));
  }
  function toggleSound() {
    if (!awake && snd.on && !TEST) { wake(); return; }      // the first press only lets the sound start
    snd.setOn(!snd.on); store.set(KEY.sound, snd.on); renderMenu();
  }
  function openHelp() { if (state === 'play') pause(); $('help').hidden = false; $('btnHelpClose').focus(); }
  function closeHelp() { $('help').hidden = true; }

  // ---- online top ten: names and scores of timed sessions, kept by the website -------------------
  const hof = {
    online: false, token: null, entries: [], mine: null, runId: 0,
    call(path, body) {
      if (!API) return Promise.reject(new Error('offline'));
      return fetch(API + path, { method: body === undefined ? 'GET' : 'POST', cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(r => r.json().then(j => ({ ok: r.ok, j })));
    },
    load() {
      if (!API) return;
      this.call('').then(r => { if (r.ok && Array.isArray(r.j.entries)) { this.online = true; this.entries = r.j.entries; $('btnTop').hidden = false; } }).catch(() => { /* offline: the game works without the list */ });
    },
    newRun(m) {
      const id = ++this.runId;
      this.token = null; this.mine = null;
      if (!this.online || m !== 'timed') return;
      this.call('/run', {}).then(r => { if (r.ok && this.runId === id) this.token = r.j.token; }).catch(() => {});
    },
    offer() {
      const can = !!this.token && mode === 'timed' && S.score > 0;
      $('hofForm').hidden = !can; $('hofStatus').textContent = ''; $('hofSend').disabled = false;
      if (can) $('hofName').value = store.get(KEY.name, '');
    },
    send() {
      const id = this.runId;
      const name = $('hofName').value.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20).trim();
      if (!name) { $('hofStatus').textContent = 'Bitte einen Namen eingeben.'; return; }
      let client = store.get(KEY.client, '');
      if (!client) { client = (crypto.randomUUID ? crypto.randomUUID() : 'c' + Date.now() + '-' + Math.random().toString(36).slice(2)); store.set(KEY.client, client); }
      store.set(KEY.name, name);
      const st = S.stats;
      $('hofSend').disabled = true; $('hofStatus').textContent = 'Wird eingetragen …';
      this.call('', { token: this.token, name, score: S.score, bestAir: Math.round(st.bestAir * 100) / 100, bestCombo: Math.min(S.score, st.bestBank), landed: st.airs, bails: st.bails, challenges: Math.min(st.acorns, st.airs), client })
        .then(r => {
          if (this.runId !== id) return;
          if (!r.ok) throw new Error(r.j.error || 'server');
          this.token = null; this.entries = r.j.entries; this.mine = r.j.id;
          $('hofForm').hidden = true;
          $('hofStatus').textContent = r.j.rank <= 10 ? 'Platz ' + r.j.rank + ' in der Top Ten.' : 'Eingetragen auf Platz ' + r.j.rank + '. Für die Top Ten fehlt noch etwas.';
          if (r.j.rank <= 10) this.show();
        })
        .catch(err => {
          if (this.runId !== id) return;
          $('hofSend').disabled = false;
          $('hofStatus').textContent = err.message === 'rate_limited' ? 'Zu viele Einträge. Bitte kurz warten.' : err.message === 'token_expired' ? 'Diese Aufnahme ist zu alt für einen Eintrag.' : 'Eintrag gerade nicht möglich.';
        });
    },
    show() {
      const list = $('hofList'); list.textContent = '';
      if (!this.entries.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Noch kein Eintrag. Die erste Aufnahme gehört dir.'; list.appendChild(li); }
      this.entries.forEach((e, i) => {
        const li = document.createElement('li'), b = document.createElement('b'), n = document.createElement('span'), v = document.createElement('em');
        b.textContent = i + 1; n.textContent = e.name; v.textContent = de(e.score) + ' Lux';
        if (e.id === this.mine) li.className = 'me';
        li.append(b, n, v); list.appendChild(li);
      });
      $('top').hidden = false; $('btnTopClose').focus();
    },
  };
  $('hofForm').addEventListener('submit', e => { e.preventDefault(); hof.send(); });
  $('btnTop').onclick = () => { hof.show(); hof.call('').then(r => { if (r.ok) { hof.entries = r.j.entries; if (!$('top').hidden) hof.show(); } }).catch(() => {}); };
  $('btnTopClose').onclick = () => { $('top').hidden = true; };
  hof.load();

  $('btnTimed').onclick = () => start('timed');
  $('btnBulb').onclick = () => start('bulb');
  $('btnHelp').onclick = openHelp; $('btnPauseHelp').onclick = openHelp; $('btnHelpClose').onclick = closeHelp;
  $('btnSound').onclick = toggleSound;
  $('btnPause').onclick = pause; $('btnResume').onclick = resume;
  $('btnClose').onclick = () => { Sim.finish(S); S.events.length = 0; finish(); };
  $('btnRestart').onclick = () => start(mode);
  $('btnMenu').onclick = () => { snd.setLevel(0, false); snd.hush(false); snd.play('menu'); attract(); };
  $('btnAgain').onclick = () => start(mode);
  $('btnSave').onclick = save;
  $('btnPrintMenu').onclick = attract;
  window.addEventListener('resize', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { stage.paint(true); });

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
    window.__neon = {
      get state() { return state; }, get sim() { return S; }, get photo() { return photo; }, input,
      start: (m, seed) => { manual = true; begin(m || 'timed', seed == null ? 1 : seed); },
      /** Advance the session by whole ticks without waiting for frames. A bot drives unless inputs are given. */
      run(seconds, opts) {
        const b = opts === false ? null : new Bot(opts || {});
        const n = Math.round(seconds * 120);
        for (let i = 0; i < n && state === 'play'; i++) {
          if (b) b.drive(S, input);
          Sim.step(S, input); rig.step(S, Sim.DT); paintLight(1);
          const ended = S.events.some(e => e.type === 'end');
          for (const e of S.events) if (e.type !== 'end') onEvent(e);
          S.events.length = 0;
          if (ended) { stage.exposeSky(S.time); develop(); setState('print'); }
        }
        stage.exposeSky(S.time); hud.update();
        return { time: S.time, score: S.score, stats: S.stats, state };
      },
      /** Share of exposure pixels that received light, sampled on a coarse grid. */
      lit() {
        const d = stage.xg.getImageData(0, 0, W, H).data; let n = 0, m = 0;
        for (let i = 0; i < d.length; i += 4 * 37) { m++; if (d[i] + d[i + 1] + d[i + 2] > 24) n++; }
        return n / m;
      },
      pause, resume,
    };
  }
})();
