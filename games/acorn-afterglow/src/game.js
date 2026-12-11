(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const R = AfterglowRace(THREE),
    audio = AfterglowAudio();
  const menu = $('menu'),
    hud = $('hud'),
    panel = $('panel'),
    view = $('view');
  const keys = new Set(),
    cache = [],
    fx = $('fx').getContext('2d');
  const racers = ['#fff', '#b28aff', '#1bf5ec', '#ff3592', '#639cff', '#b5ff5a'];
  const read = (k) => {
    try {
      return localStorage.getItem('afterglow-' + k);
    } catch {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem('afterglow-' + k, v);
    } catch {}
  };
  function time(t) {
    const cents = Math.round(t * 100);
    return Math.floor(cents / 6000) + ':' + ((cents % 6000) / 100).toFixed(2).padStart(5, '0');
  }
  let index = 0,
    world,
    state,
    track,
    phase = 'menu',
    count = 0,
    pausedFrom,
    clock = 0,
    carry = 0;
  let muted = read('sound') === 'off',
    radio = false,
    messageUntil = 0,
    impact = 0;
  function setSound(on) {
    muted = !on;
    audio.sound(on);
    $('audio').setAttribute('aria-pressed', String(on));
    $('radio').classList.toggle('playing', radio && on);
    write('sound', on ? 'on' : 'off');
    if ($('pauseAudio')) $('pauseAudio').textContent = muted ? 'Sound off · Enable' : 'Sound on · Mute';
  }
  setSound(!muted);
  function toggleSound() {
    audio.init();
    setSound(muted);
    if (!muted) audio.effect('select');
  }
  $('audio').onclick = toggleSound;
  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').onclick = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen().catch(() => {});
  function route(canvas, live) {
    const c = canvas.getContext('2d'),
      w = canvas.width,
      h = canvas.height;
    const { cx, cz, size } = track.bounds,
      k = (Math.min(w, h) - (live ? 30 : 14)) / size;
    const map = (p) => [w / 2 + (p.x - cx) * k, h / 2 + (p.z - cz) * k];
    c.clearRect(0, 0, w, h);
    c.lineJoin = 'round';
    c.beginPath();
    for (let i = 0; i < track.frames.length; i += 9) c.lineTo(...map(track.frames[i].p));
    c.closePath();
    c.strokeStyle = '#14082f';
    c.lineWidth = live ? 15 : 10;
    c.stroke();
    c.lineWidth = live ? 7 : 5;
    c.strokeStyle = live ? '#ceaaff' : '#5afaff';
    c.stroke();
    if (live)
      for (let i = 5; i >= 0; i--) {
        const r = state.riders[i],
          p = track.sample(r.d);
        c.fillStyle = racers[i];
        c.strokeStyle = i ? '#0c0731' : '#ff4194';
        c.lineWidth = 4;
        c.beginPath();
        c.arc(...map(p.p), i ? 7 : 11, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
  }
  function select(delta = 0) {
    index = R.wrap(index + delta, R.courses.length);
    if (!cache[index]) {
      const t = (cache[index] = R.circuit(index));
      const box = new THREE.Box3().setFromPoints(t.frames.map((f) => f.p));
      const { x: cx, z: cz } = box.getCenter(new THREE.Vector3()),
        { x, z } = box.getSize(new THREE.Vector3());
      t.bounds = { cx, cz, size: Math.max(x, z) };
    }
    track = cache[index];
    $('level').textContent = '0' + (index + 1) + ' / 03 · ' + track.info.level;
    $('name').textContent = track.info.name;
    $('song').textContent = track.info.song;
    $('radio').title = 'Preview music · ' + track.info.bpm + ' BPM';
    $('record').textContent = read('best' + index) ? 'Best  ' + time(+read('best' + index)) : '';
    route($('route'), false);
    if (delta) {
      audio.init();
      audio.effect('select');
      if (radio) audio.play(track.info);
    }
  }
  select();
  $('prev').onclick = () => select(-1);
  $('next').onclick = () => select(1);
  $('radio').onclick = () => {
    radio = !radio;
    if (radio) {
      setSound(true);
      audio.play(track.info);
    } else audio.stop();
    $('radio').classList.toggle('playing', radio);
  };
  // Keep short taps until the next physics step, even between animation frames.
  const input = { axis: 0, carve: false, brake: false, tail: false, move: null };
  function press(key) {
    keys.add(key);
    if (phase !== 'race') return;
    if (key === 'KeyT') input.tail = true;
    if (state.hero.air) {
      const move = {
        ArrowLeft: 'left',
        KeyA: 'left',
        ArrowRight: 'right',
        KeyD: 'right',
        KeyW: 'flip',
        ArrowUp: 'flip',
        Space: 'flip',
        KeyS: 'backflip',
        ArrowDown: 'backflip',
      }[key];
      if (move) input.move = move;
    }
  }
  function clear() {
    input.tail = false;
    input.move = null;
    keys.clear();
    document.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'));
  }
  function dialog(label, title, body, button, action, canExit = false, retry = false) {
    $('subtitle').textContent = label;
    $('heading').textContent = title;
    $('details').innerHTML = body;
    $('accept').textContent = button;
    $('accept').onclick = action;
    $('exit').hidden = !canExit;
    $('retry').hidden = !retry;
    if (!panel.open) panel.showModal();
    $('accept').focus();
  }
  function closePanel() {
    panel.close();
    document.activeElement?.blur();
  }
  $('controls').onclick = () => {
    dialog(
      '3 laps · 6 skaters',
      'Controls',
      '<p><b>← → or A D</b> steer. Juno accelerates on her own. Hold <b>↓ or S</b> to brake.</p>' +
        '<p><b>Hold Space</b> in a bend to carve. Release when the charge turns gold for a burst of speed. Follow a rival closely to draft.</p>' +
        '<p>Collect <b>3 acorns</b> for Overdrive. Cyan arrows boost you. Pink ramps launch you into the air.</p>' +
        '<p><b>T / Tail</b> sweeps nearby skaters aside and reaches acorns. Recharge takes 2.2 seconds.</p>' +
        '<p><b>In the air</b>, tap ← or → to roll, ↑ or Space to flip, ↓ to backflip. Chain two moves and a tail whip for a triple landing boost.</p>' +
        '<p>On laps 2 and 3, follow the <b>gold trail</b> you painted on your last lap for extra speed.</p>' +
        '<p>Hold <b>C</b> or touch the map to look back. <b>Esc / P</b> pauses. <b>M</b> toggles sound. On touchscreens, use the steering and carve buttons together.</p>',
      'Got it',
      closePanel,
    );
  };
  const photo = document.createElement('canvas');
  photo.id = 'photo';
  let bestShot = 0;
  function highlight() {
    const s = state,
      r = s.hero;
    if (
      s.time < 2 ||
      bestShot === 5 ||
      r.air ||
      r.bump ||
      s.riders.slice(1).some((b) => Math.abs(R.gap(r, b, track.length)) < 8)
    )
      return;
    // Keep at most one shot per tier. A fast banked turn beats a straight.
    const score =
      1 + Number(r.speed > 67) + Number(r.speed > 87) + Number(s.drive > 0) + Number(Math.abs(r.tilt) > 0.56);
    if (score <= bestShot) return;
    bestShot = score;
    return (canvas) => {
      const w = (photo.width = canvas.width),
        h = (photo.height = canvas.height);
      const c = photo.getContext('2d');
      c.drawImage(canvas, 0, 0);
      const gradient = c.createLinearGradient(0, 0.72 * h, 0, h);
      gradient.addColorStop(0, '#06021f00');
      gradient.addColorStop(1, '#06021ff5');
      c.fillStyle = gradient;
      c.fillRect(0, 0, w, h);
      const u = Math.min(w, h) / 100;
      c.translate(0.05 * w, 0.904 * h);
      c.transform(1, 0, -0.16, 1, 0, 0);
      c.fillStyle = '#ffcb53';
      c.font = 7 * u + 'px Anton';
      c.fillText('AFTERGLOW', 0, 0);
      c.fillStyle = '#fff';
      c.font = '700 ' + 2.8 * u + 'px Space';
      c.fillText(
        track.info.name.toUpperCase() +
          '   /   LAP ' +
          Math.min(R.laps, s.splits.length + 1) +
          '   /   ' +
          Math.round(r.speed * 3.6) +
          ' KM/H',
        0,
        4.7 * u,
      );
    };
  }
  function start() {
    closePanel();
    clear();
    audio.init();
    audio.stop();
    radio = false;
    $('radio').classList.remove('playing');
    if (!world) {
      try {
        world = AfterglowWorld(THREE, R, view);
      } catch (error) {
        console.error(error);
        dialog(
          'Graphics',
          'WebGL unavailable',
          'Enable hardware acceleration or try a WebGL-capable browser.',
          'Back',
          closePanel,
        );
        return;
      }
    }
    state = R.create(track, Math.floor(Math.random() * 4294967296));
    world.load(track);
    count = 3;
    phase = 'grid';
    carry = 0;
    messageUntil = impact = bestShot = 0;
    menu.hidden = $('options').hidden = true;
    hud.hidden = view.hidden = false;
    announce('3', true);
    display();
    world.render(state, 0, count);
    clock = performance.now();
    audio.effect('count');
  }
  function pause() {
    if (phase !== 'race' && phase !== 'grid') return;
    pausedFrom = phase;
    phase = 'pause';
    clear();
    audio.stop();
    dialog(
      track.info.name,
      'Paused',
      '<p><b>Steer</b> with ← → or A D. Hold Space through a turn and release to boost. ↓ or S brakes.</p>' +
        '<p><b>T</b> whips your tail. In the air tap left or right to roll, up or down to flip. Combine two moves and a whip for a triple.</p>' +
        '<button class="secondary" id="pauseAudio"></button>',
      'Resume',
      resume,
      true,
      true,
    );
    const button = $('pauseAudio');
    button.onclick = toggleSound;
    button.textContent = muted ? 'Sound off · Enable' : 'Sound on · Mute';
  }
  function resume() {
    closePanel();
    phase = pausedFrom;
    clock = performance.now();
    clear();
    if (phase === 'race') audio.play(track.info);
  }
  function home() {
    closePanel();
    phase = 'menu';
    clear();
    audio.stop();
    menu.hidden = $('options').hidden = false;
    hud.hidden = view.hidden = true;
    select();
  }
  function finish() {
    phase = 'finish';
    clear();
    audio.stop();
    const best = Number(read('best' + index)) || Infinity;
    if (state.finish < best) write('best' + index, state.finish);
    const line = (k, v) => '<div>' + k + '<b>' + v + '</b></div>';
    const splits = state.splits
      .map((v, i) => line('Lap ' + (i + 1), time(v - (state.splits[i - 1] || 0))))
      .join('');
    dialog(
      track.info.name + ' · ' + (state.finish < best ? 'New record' : 'Finish'),
      ['Victory!', '2nd place', '3rd place', '4th place', '5th place', '6th place'][state.rank - 1],
      '<section class="summary">' +
        line('Race time', time(state.finish)) +
        splits +
        line('Top speed', Math.round(state.peak * 3.6) + ' km/h') +
        line('Acorns collected', state.total) +
        line('Air tricks landed', state.tricks) +
        line('Personal best', time(Math.min(best, state.finish))) +
        '</section>',
      'Race again',
      start,
      true,
    );
    if (bestShot) {
      const save = document.createElement('a');
      save.id = 'save';
      save.download = 'afterglow-' + track.info.name.toLowerCase().replace(' ', '-') + '.png';
      save.textContent = 'Save race photo ↓';
      save.href = photo.toDataURL('image/png');
      const print = document.createElement('section');
      print.append(photo, save);
      $('details').prepend(print);
    }
  }
  $('start').onclick = $('retry').onclick = start;
  $('pause').onclick = pause;
  $('exit').onclick = home;
  panel.oncancel = (e) => {
    e.preventDefault();
    if (phase === 'pause') resume();
    else if (phase === 'finish') home();
    else closePanel();
  };
  function announce(text, big = false, duration = 0.88) {
    $('announce').textContent = text;
    $('announce').className = big ? 'big' : '';
    messageUntil = state.time + duration;
  }
  function events() {
    for (const id of state.events) {
      audio.effect(id);
      if (['wall', 'land', 'tap', 'hit', 'sweep'].includes(id))
        impact = id === 'tap' ? 0.105 : id === 'hit' ? 0.34 : 0.44;
      const message = {
        nut: state.nuts + ' / 3  ACORNS',
        drive: 'OVERDRIVE',
        perfect: 'PERFECT CARVE',
        release: 'SLINGSHOT',
        jump: 'AIR TIME',
        whip: 'TAIL WHIP',
        sweep: 'TAIL SWEEP',
        flip: 'FRONT FLIP',
        backflip: 'BACKFLIP',
        left: 'LEFT ROLL',
        right: 'RIGHT ROLL',
        trick: 'TRICK BOOST',
        double: 'DOUBLE BOOST',
        triple: 'TRIPLE BOOST',
        pad: 'BOOST',
        land: 'CLEAN LANDING',
        lap: state.splits.length === 2 ? 'FINAL LAP' : 'LAP 2',
      }[id];
      if (message) announce(message, false, id === 'drive' || id === 'lap' ? 1.39 : 0.78);
    }
    state.events.length = 0;
  }
  function effects() {
    const w = innerWidth,
      h = innerHeight,
      r = state.hero;
    if (fx.canvas.width !== w || fx.canvas.height !== h) {
      fx.canvas.width = w;
      fx.canvas.height = h;
    }
    fx.clearRect(0, 0, w, h);
    const t = state.time;
    if (state.drive || r.boost || impact > 0) {
      const amount = impact > 0 ? impact * 2 : state.drive ? 0.88 : 0.51;
      fx.save();
      fx.translate(w / 2, h * 0.46);
      fx.scale(w, h);
      const g = fx.createRadialGradient(0, 0, 0.32, 0, 0, 0.67);
      g.addColorStop(0, 'transparent');
      g.addColorStop(1, impact > 0 ? '#ff8b195c' : state.drive ? '#ff0e8dcc' : '#28deffc2');
      fx.fillStyle = g;
      fx.globalAlpha = amount;
      fx.fillRect(-0.5, -0.5, 1, 1.1);
      fx.restore();
      for (let i = 0; i < 59; i++) {
        const a = i * 2.39,
          d = 0.29 + ((t * (1 + (i % 3) * 0.16) + i * 0.237) % 1) * 0.49;
        const x = Math.cos(a) * w,
          y = Math.sin(a) * h;
        fx.strokeStyle = impact > 0 ? '#ffb52e' : i % 2 ? '#fe65d4' : '#7dfcff';
        fx.globalAlpha = amount * 0.62;
        fx.lineWidth = 1 + (i % 3);
        fx.beginPath();
        fx.moveTo(w * 0.5 + x * d, h * 0.46 + y * d);
        fx.lineTo(w * 0.5 + x * (d + 0.074), h * 0.46 + y * (d + 0.074));
        fx.stroke();
      }
      fx.globalAlpha = 1;
    }
  }
  function display() {
    const s = state,
      r = s.hero;
    $('velocity').textContent = Math.round(r.speed * 3.6);
    $('bar').firstElementChild.style.transform = 'scaleX(' + Math.min(1, r.speed / 105) + ')';
    $('pos').textContent = s.rank;
    let closest = Infinity,
      other = null;
    for (const bot of s.riders.slice(1)) {
      const d = R.gap(r, bot, track.length);
      if (Math.abs(d) < Math.abs(closest)) {
        closest = d;
        other = bot;
      }
    }
    const duel = $('duel');
    duel.style.opacity = R.clamp((40 - Math.abs(closest)) / 12, 0, 1);
    if (other) {
      duel.style.color = racers[other.id];
      duel.textContent =
        other.name +
        '  ' +
        (Math.abs(closest) < 2
          ? ' · alongside'
          : (closest > 0 ? ' ↑ ' : ' ↓ ') + Math.round(Math.abs(closest)) + ' m');
    }
    const ready = r.air ? Number(!s.airWhip && r.air > 0.33) : 1 - s.cooldown / 2.2;
    $('tailGauge').style.setProperty('--ready', Math.round(ready * 100) + '%');
    $('tailButton').classList.toggle('wait', ready < 1);
    $('carveButton').textContent = r.air ? 'Flip' : 'Carve';
    $('brakeButton').textContent = r.air ? 'Backflip' : 'Brake';
    $('lap').textContent = Math.min(3, s.splits.length + 1);
    $('timer').textContent = time(s.time);
    $('charge').textContent = s.drive ? 'OVERDRIVE ' + s.drive.toFixed(1) : 'OVERDRIVE';
    [...$('pips').children].forEach((el, i) => el.classList.toggle('on', i < s.nuts || s.drive > 0));
    const hint = $('hint');
    hint.style.color = s.charged >= 0.29 ? '#ffdd52' : 'white';
    hint.textContent = s.carving
      ? (s.charged >= 0.29 ? 'Release!  ' : 'Carving  ') + Math.round(s.charged * 100) + '%'
      : s.draft
        ? 'Slipstream'
        : s.splits.length === 1 && s.time - s.splits[0] < 4
          ? 'Ride your gold trail for speed'
          : s.following
            ? 'Afterglow  +18 km/h'
            : s.time < 5
              ? matchMedia('(pointer:coarse)').matches
                ? 'Steer and hold Carve in bends'
                : '← →  Steer    ·    Hold Space in bends'
              : '';
    if (r.air) {
      const n = s.combo + Number(s.airWhip);
      hint.style.color = '#7cfaff';
      hint.textContent =
        s.move || r.air <= R.moveTime + 0.025
          ? n
            ? 'Landing boost ×' + n
            : 'Airborne'
          : matchMedia('(pointer:coarse)').matches
            ? 'Tap arrows, Flip or Tail'
            : '← → Roll   ·   ↑ ↓ Flip   ·   T Whip';
    } else if (!hint.textContent && s.time < 10 && !s.cooldown) {
      hint.textContent = matchMedia('(pointer:coarse)').matches ? 'Tap Tail to sweep' : 'T  ·  Tail sweep';
    }
    if (phase === 'race' && s.time > messageUntil) $('announce').textContent = '';
    route($('map'), true);
    effects();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.1, (now - clock) / 1000));
    clock = now;
    if (phase === 'grid') {
      const was = Math.ceil(count);
      count = Math.max(0, count - dt);
      if (!count) {
        phase = 'race';
        audio.play(track.info);
        audio.effect('go');
        announce('GO!', true, 0.69);
      } else if (Math.ceil(count) !== was) {
        audio.effect('count');
        announce(Math.ceil(count), true);
      }
    } else if (phase === 'race') {
      carry += dt;
      input.axis =
        Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA'));
      input.carve = keys.has('Space');
      input.brake = !state.hero.air && (keys.has('ArrowDown') || keys.has('KeyS'));
      while (carry >= 1 / 120) {
        R.step(state, input, 1 / 120);
        input.tail = false;
        input.move = null;
        carry -= 1 / 120;
      }
      impact = Math.max(0, impact - dt);
      events();
      audio.speed(state.hero, state.drive, state.carving);
    } else return;
    display();
    const reverse = phase === 'race' && keys.has('KeyC');
    world.render(state, dt, count, reverse ? null : highlight(), reverse);
    if (state.finish) finish();
  }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.code;
    if (k === 'KeyM' && !e.repeat) {
      toggleSound();
      return;
    }
    if (panel.open) {
      if (phase === 'pause' && k === 'KeyP' && !e.repeat) resume();
      return;
    }
    if (k === 'KeyF' && !e.repeat && !$('fullscreen').hidden) $('fullscreen').click();
    if (phase === 'menu') {
      if (e.repeat) return;
      if (k === 'ArrowLeft' || k === 'ArrowRight') select(k === 'ArrowLeft' ? -1 : 1);
      if ((k === 'Enter' || k === 'Space') && !e.target.closest('button,a')) {
        e.preventDefault();
        start();
      }
      return;
    }
    if (k === 'Escape' || k === 'KeyP') {
      e.preventDefault();
      if (!e.repeat) pause();
      return;
    }
    if (
      [
        'ArrowRight',
        'ArrowLeft',
        'ArrowDown',
        'KeyA',
        'KeyS',
        'KeyD',
        'Space',
        'KeyC',
        'KeyT',
        'KeyW',
        'ArrowUp',
      ].includes(k)
    ) {
      e.preventDefault();
      if (!e.repeat) press(k);
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  for (const btn of document.querySelectorAll('[data-key]')) {
    btn.onpointerdown = (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('pressed');
      press(btn.dataset.key);
    };
    btn.onlostpointercapture = () => {
      keys.delete(btn.dataset.key);
      btn.classList.remove('pressed');
    };
    btn.oncontextmenu = (e) => e.preventDefault();
  }
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  requestAnimationFrame(frame);
})();
