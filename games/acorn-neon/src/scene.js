/* Acorn Overdrive · Neon Trails – the fixed camera, the night scene and the exposure layers.
   Everything is drawn into a 2400 × 1350 photo frame. The camera stands at the open end of the pipe and
   looks down its length, so the rider's profile plane stays undistorted and only scales with depth. */
(function (root) {
  'use strict';
  const Sim = root.NeonSim;

  const W = 2400, H = 1350, PPM = 100, CX = 1200, HORIZON = 700;
  const EYE = 5.0, CAM_D = 18, PIPE_LEN = 9, DECK = 2.4, GROUND = -0.5, CLIFF_Z = 14;
  const MOON = { x: 800, y: 250, r: 44 };
  const LAMP = { x: 1512, y: 452 };
  const POLE = { x: 1560, y: 60 };          // the stars turn around this point
  const BEAM_PERIOD = 10;                     // one lighthouse turn in seconds

  const GELS = [
    { name: 'Bernstein', wheelA: '#ffb44a', wheelB: '#ff7d3a', tail: '#ff4f8b', lamp: '#eaf2ff' },
    { name: 'Lagune', wheelA: '#3df0d0', wheelB: '#2bb6ff', tail: '#8f7bff', lamp: '#f2fbff' },
    { name: 'Koralle', wheelA: '#ff6f61', wheelB: '#ff3d8a', tail: '#ffc24a', lamp: '#fff0e6' },
    { name: 'Limette', wheelA: '#c8ff4a', wheelB: '#4affa1', tail: '#27d9ff', lamp: '#f5ffe8' },
    { name: 'Violett', wheelA: '#b07bff', wheelB: '#ff5fd2', tail: '#5fb4ff', lamp: '#f4eaff' },
  ];

  const scaleAt = z => CAM_D / (CAM_D + z);
  function proj(x, y, z, out) {
    const k = scaleAt(z);
    out = out || {};
    out.k = k; out.x = CX + x * k * PPM; out.y = HORIZON - (y - EYE) * k * PPM;
    return out;
  }
  const px = (x, z) => CX + x * scaleAt(z) * PPM;
  const py = (y, z) => HORIZON - (y - EYE) * scaleAt(z) * PPM;

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function rand(seed) {
    let s = seed | 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mix = (a, b, t) => a + (b - a) * t;
  function rgb(a, b, t) {
    return 'rgb(' + Math.round(mix(a[0], b[0], t)) + ',' + Math.round(mix(a[1], b[1], t)) + ',' + Math.round(mix(a[2], b[2], t)) + ')';
  }

  // ---- sky ------------------------------------------------------------------------------------
  function drawSky(c) {
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, HORIZON + 30);
    sky.addColorStop(0, '#03050f'); sky.addColorStop(0.38, '#081030'); sky.addColorStop(0.74, '#16204f');
    sky.addColorStop(0.93, '#33295f'); sky.addColorStop(1, '#6b4563');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // afterglow low on the horizon, off to the right where the sun went
    let rg = g.createRadialGradient(1900, HORIZON + 40, 10, 1900, HORIZON + 40, 900);
    rg.addColorStop(0, 'rgba(255,150,110,.30)'); rg.addColorStop(0.35, 'rgba(200,90,130,.12)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, HORIZON + 40);
    // thin cloud bands
    const r = rand(77);
    for (let i = 0; i < 26; i++) {
      const x = r() * W, y = HORIZON - 30 - r() * r() * 330, w = 260 + r() * 520, h = 5 + r() * 12;
      const cg = g.createRadialGradient(x, y, 0, x, y, w);
      cg.addColorStop(0, 'rgba(120,130,190,' + (0.05 + r() * 0.07).toFixed(3) + ')'); cg.addColorStop(1, 'rgba(120,130,190,0)');
      g.save(); g.translate(x, y); g.scale(1, h / w); g.translate(-x, -y);
      g.fillStyle = cg; g.beginPath(); g.arc(x, y, w, 0, 7); g.fill(); g.restore();
    }
    // moon
    rg = g.createRadialGradient(MOON.x, MOON.y, MOON.r * 0.8, MOON.x, MOON.y, 430);
    rg.addColorStop(0, 'rgba(190,205,255,.30)'); rg.addColorStop(0.25, 'rgba(150,170,255,.10)'); rg.addColorStop(1, 'rgba(120,140,255,0)');
    g.fillStyle = rg; g.fillRect(MOON.x - 440, MOON.y - 440, 880, 880);
    g.fillStyle = '#f4f0df'; g.beginPath(); g.arc(MOON.x, MOON.y, MOON.r, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(MOON.x, MOON.y, MOON.r, 0, 7); g.clip();
    g.fillStyle = 'rgba(150,150,165,.20)';
    [[-14, -10, 13], [12, 6, 9], [-4, 18, 7], [18, -18, 6], [-22, 12, 5]].forEach(m => { g.beginPath(); g.arc(MOON.x + m[0], MOON.y + m[1], m[2], 0, 7); g.fill(); });
    rg = g.createRadialGradient(MOON.x - 16, MOON.y - 14, 4, MOON.x, MOON.y, MOON.r * 1.3);
    rg.addColorStop(0, 'rgba(255,255,255,.30)'); rg.addColorStop(0.7, 'rgba(255,255,255,0)'); rg.addColorStop(1, 'rgba(90,100,150,.22)');
    g.fillStyle = rg; g.fillRect(MOON.x - 60, MOON.y - 60, 120, 120);
    g.restore();
  }

  // ---- stars: every star is an arc that grows while the shutter is open ------------------------
  function makeStars() {
    const r = rand(4711), stars = [];
    for (let i = 0; i < 240; i++) {
      const x = r() * W, y = r() * (HORIZON - 20);
      const d = Math.hypot(x - MOON.x, y - MOON.y);
      const b = (0.25 + r() * r() * 0.75) * Math.min(1, d / 320) * (0.35 + 0.65 * (1 - y / HORIZON));
      const hue = r();
      stars.push({
        rad: Math.hypot(x - POLE.x, y - POLE.y), ang: Math.atan2(y - POLE.y, x - POLE.x), b,
        w: 0.7 + r() * 1.1, col: hue < 0.15 ? '255,214,170' : hue < 0.3 ? '170,200,255' : '235,240,255',
      });
    }
    return stars;
  }
  const STARS = makeStars();
  const STAR_RATE = 0.0042;      // radians per second: a minute of play reads as two hours of sky

  function drawStars(g, a0, a1, gain) {
    g.lineCap = 'round';
    for (const s of STARS) {
      g.strokeStyle = 'rgba(' + s.col + ',' + Math.min(1, s.b * gain).toFixed(3) + ')';
      g.lineWidth = s.w;
      g.beginPath();
      if (a1 - a0 < 1e-5) { const x = POLE.x + Math.cos(s.ang + a0) * s.rad, y = POLE.y + Math.sin(s.ang + a0) * s.rad; g.moveTo(x, y); g.lineTo(x + 0.01, y); }
      else g.arc(POLE.x, POLE.y, s.rad, s.ang + a0, s.ang + a1);
      g.stroke();
    }
  }

  // ---- sea, stacks and the lighthouse ----------------------------------------------------------
  function pine(g, x, base, h, w, seed, col) {
    const r = rand(seed);
    g.fillStyle = col;
    g.fillRect(x - w * 0.03, base - h * 0.5, w * 0.06, h * 0.5);
    const tiers = Math.max(5, Math.round(h / 46));
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), y = base - h * 0.16 - (h * 0.84) * t, half = w * 0.5 * (1 - t * 0.9) * (0.8 + r() * 0.35), drop = h / tiers * (0.9 + r() * 0.5);
      g.beginPath(); g.moveTo(x, y - drop * 0.55);
      const n = 5;
      for (let k = 0; k <= n; k++) { const u = k / n; g.lineTo(x + half * u, y + drop * (u * u) * 0.7 + (k % 2 ? drop * 0.07 : 0)); }
      g.lineTo(x + half * 0.2, y + drop * 0.1);
      for (let k = n; k >= 0; k--) { const u = k / n; g.lineTo(x - half * u * (0.85 + r() * 0.3), y + drop * (u * u) * 0.7 + (k % 2 ? drop * 0.07 : 0)); }
      g.closePath(); g.fill();
    }
  }
  function stack(g, x0, x1, top, seed, lit) {
    const r = rand(seed), base = HORIZON + 8, n = 9;
    g.beginPath(); g.moveTo(x0 - 14, base);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = mix(x0, x1, t), edge = Math.min(1, Math.min(t, 1 - t) * 5);
      g.lineTo(x + (r() - 0.5) * 9, mix(base - 12, top, edge) + r() * 9);
    }
    g.lineTo(x1 + 14, base); g.closePath();
    const sg = g.createLinearGradient(x0, 0, x1, 0);
    sg.addColorStop(0, lit); sg.addColorStop(0.3, '#0c1230'); sg.addColorStop(1, '#070b20');
    g.fillStyle = sg; g.fill();
    g.fillStyle = 'rgba(160,185,255,.18)'; g.fillRect(x0 - 16, base - 3, x1 - x0 + 32, 2);
  }

  function drawSea(c) {
    const g = c.getContext('2d');
    const far = py(GROUND, CLIFF_Z);
    let sg = g.createLinearGradient(0, HORIZON, 0, far + 40);
    sg.addColorStop(0, '#273465'); sg.addColorStop(0.08, '#18244f'); sg.addColorStop(0.5, '#0b1434'); sg.addColorStop(1, '#070d24');
    g.fillStyle = sg; g.fillRect(0, HORIZON, W, H - HORIZON);
    g.fillStyle = 'rgba(190,205,255,.22)'; g.fillRect(0, HORIZON, W, 1.5);
    // distant coast on the left with three windows
    g.fillStyle = '#0c1335'; g.beginPath(); g.moveTo(0, HORIZON + 2);
    const r = rand(9);
    for (let x = 0; x <= 640; x += 40) g.lineTo(x, HORIZON - 26 * Math.sin(Math.PI * Math.min(1, x / 640)) * (0.7 + r() * 0.5) * (1 - x / 760));
    g.lineTo(660, HORIZON + 2); g.closePath(); g.fill();
    [[90, 6, '#ffcf8a'], [150, 9, '#ffcf8a'], [262, 5, '#ffe2b0']].forEach(l => { g.fillStyle = l[2]; g.fillRect(l[0], HORIZON - l[1], 2.4, 2.4); });
    // moon path on the water
    const mr = rand(31);
    for (let i = 0; i < 520; i++) {
      const t = mr() * mr(), y = HORIZON + 3 + t * (far - HORIZON - 6), spread = 26 + t * 190;
      const x = MOON.x + (mr() + mr() + mr() - 1.5) * spread, w = 5 + t * 46 * mr(), a = (0.10 + 0.34 * mr()) * (1 - t * 0.55);
      g.fillStyle = 'rgba(214,224,255,' + a.toFixed(3) + ')';
      g.fillRect(x - w / 2, y, w, 1 + t * 1.8);
    }
    // a cool sheen spread wide across the swell
    for (let i = 0; i < 360; i++) {
      const t = mr(), y = HORIZON + 4 + t * (far - HORIZON - 8), x = mr() * W, w = 10 + t * 70 * mr();
      g.fillStyle = 'rgba(120,150,230,' + (0.03 + 0.07 * mr()).toFixed(3) + ')';
      g.fillRect(x, y, w, 1 + t);
    }
    // sea stacks with pines
    stack(g, 300, 392, HORIZON - 58, 3, '#1a2452');
    pine(g, 330, HORIZON - 52, 56, 30, 11, '#070b1e'); pine(g, 362, HORIZON - 50, 44, 26, 12, '#070b1e');
    stack(g, 1990, 2130, HORIZON - 74, 5, '#1a2452');
    pine(g, 2030, HORIZON - 66, 70, 36, 13, '#070b1e'); pine(g, 2072, HORIZON - 68, 52, 30, 14, '#070b1e'); pine(g, 2104, HORIZON - 58, 40, 24, 15, '#070b1e');
    stack(g, 1436, 1590, HORIZON - 96, 7, '#202b5e');
    pine(g, 1462, HORIZON - 86, 50, 28, 16, '#070b1e'); pine(g, 1566, HORIZON - 78, 44, 26, 17, '#070b1e');
    // lighthouse
    const bx = LAMP.x, by = HORIZON - 92;
    g.fillStyle = '#0a0f28';
    g.beginPath(); g.moveTo(bx - 15, by); g.lineTo(bx - 9, LAMP.y + 24); g.lineTo(bx + 9, LAMP.y + 24); g.lineTo(bx + 15, by); g.closePath(); g.fill();
    g.save(); g.clip();
    g.fillStyle = 'rgba(214,222,250,.20)'; g.fillRect(bx - 16, LAMP.y + 24, 9, by - LAMP.y);       // moonlit flank
    g.fillStyle = 'rgba(190,60,70,.34)';
    for (let i = 0; i < 3; i++) g.fillRect(bx - 20, LAMP.y + 52 + i * 62, 40, 30);                   // red bands
    g.restore();
    g.fillStyle = '#080c20';
    g.fillRect(bx - 15, LAMP.y + 18, 30, 6); g.fillRect(bx - 9, LAMP.y - 12, 18, 30);
    g.beginPath(); g.moveTo(bx - 12, LAMP.y - 12); g.lineTo(bx, LAMP.y - 30); g.lineTo(bx + 12, LAMP.y - 12); g.closePath(); g.fill();
    g.fillRect(bx - 0.8, LAMP.y - 42, 1.6, 14);
    g.fillStyle = '#ffe9b8'; g.fillRect(bx - 6, LAMP.y - 8, 12, 20);
    g.fillStyle = '#080c20'; g.fillRect(bx - 0.7, LAMP.y - 8, 1.4, 20);
    // the headland the pipe stands on
    const edge = far;
    g.fillStyle = '#081210';
    g.beginPath(); g.moveTo(0, edge + 6);
    const er = rand(41);
    for (let x = 0; x <= W; x += 30) g.lineTo(x, edge + (er() - 0.5) * 7 + 4 * Math.sin(x / 190));
    g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(150,180,220,.16)'; g.lineWidth = 1.2; g.stroke();
    g.strokeStyle = '#081210'; g.lineWidth = 1.6;
    for (let i = 0; i < 420; i++) {
      const x = er() * W, y = edge + 4 + (er() - 0.4) * 8, hgt = 5 + er() * 12;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (er() - 0.5) * 6, y - hgt * 0.6, x + (er() - 0.5) * 11, y - hgt); g.stroke();
    }
  }

  // ---- the pipe --------------------------------------------------------------------------------
  const SHADOW = [19, 25, 58], LIT = [80, 98, 152], HAZE = [46, 60, 108];
  function surfaceColour(nx, ny, depth) {
    const d = Math.max(0, -0.52 * nx + 0.78 * ny);
    const base = [mix(SHADOW[0], LIT[0], d), mix(SHADOW[1], LIT[1], d), mix(SHADOW[2], LIT[2], d)];
    return rgb(base, HAZE, depth * 0.32);
  }

  function drawPipe(c, fontsReady) {
    const g = c.getContext('2d');
    const S = Sim, sc = S.S_COPING, wall = S.WALL_X, cop = S.H_COPING, out = wall + DECK;
    const P = {}, Q = {};
    const step = 0.2, n = Math.round(2 * sc / step);

    // riding surface, one strip per profile step, shaded by its normal
    for (let i = 0; i < n; i++) {
      const s0 = -sc + (2 * sc) * i / n, s1 = -sc + (2 * sc) * (i + 1) / n;
      S.at(s0, P); S.at(s1, Q);
      const mid = S.at((s0 + s1) / 2, {});
      const fx0 = px(P.x, 0), fy0 = py(P.y, 0), fx1 = px(Q.x, 0), fy1 = py(Q.y, 0);
      const bx0 = px(P.x, PIPE_LEN), by0 = py(P.y, PIPE_LEN), bx1 = px(Q.x, PIPE_LEN), by1 = py(Q.y, PIPE_LEN);
      const lg = g.createLinearGradient((fx0 + fx1) / 2, (fy0 + fy1) / 2, (bx0 + bx1) / 2, (by0 + by1) / 2);
      lg.addColorStop(0, surfaceColour(mid.nx, mid.ny, 0)); lg.addColorStop(1, surfaceColour(mid.nx, mid.ny, 1));
      g.fillStyle = lg; g.strokeStyle = lg; g.lineWidth = 1;
      g.beginPath(); g.moveTo(fx0, fy0); g.lineTo(fx1, fy1); g.lineTo(bx1, by1); g.lineTo(bx0, by0); g.closePath(); g.fill(); g.stroke();
    }
    // plank seams run down the pipe, sheet seams cross it
    g.lineWidth = 1;
    for (let i = 0; i <= n; i++) {
      S.at(-sc + (2 * sc) * i / n, P);
      g.strokeStyle = i % 3 ? 'rgba(4,6,18,.20)' : 'rgba(4,6,18,.42)';
      g.beginPath(); g.moveTo(px(P.x, 0), py(P.y, 0)); g.lineTo(px(P.x, PIPE_LEN), py(P.y, PIPE_LEN)); g.stroke();
    }
    for (const z of [2.25, 4.5, 6.75]) {
      g.strokeStyle = 'rgba(4,6,18,.38)'; g.beginPath();
      for (let i = 0; i <= n; i++) { S.at(-sc + (2 * sc) * i / n, P); const X = px(P.x, z), Y = py(P.y, z); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
      g.stroke();
    }
    // moonlight pooling on the flat
    const sheen = g.createLinearGradient(px(-S.FLAT, 0), 0, px(S.FLAT, 0), 0);
    sheen.addColorStop(0, 'rgba(150,175,255,0)'); sheen.addColorStop(0.36, 'rgba(150,175,255,.13)'); sheen.addColorStop(0.5, 'rgba(190,205,255,.05)'); sheen.addColorStop(1, 'rgba(150,175,255,0)');
    g.fillStyle = sheen;
    g.beginPath(); g.moveTo(px(-S.FLAT, 0), py(0, 0)); g.lineTo(px(S.FLAT, 0), py(0, 0)); g.lineTo(px(S.FLAT, PIPE_LEN), py(0, PIPE_LEN)); g.lineTo(px(-S.FLAT, PIPE_LEN), py(0, PIPE_LEN)); g.closePath(); g.fill();

    // decks
    for (const side of [-1, 1]) {
      const a = side * wall, b = side * out;
      const dg = g.createLinearGradient(0, py(cop, 0), 0, py(cop, PIPE_LEN));
      dg.addColorStop(0, '#2c3a68'); dg.addColorStop(1, '#3a4a7c');
      g.fillStyle = dg;
      g.beginPath(); g.moveTo(px(a, 0), py(cop, 0)); g.lineTo(px(b, 0), py(cop, 0)); g.lineTo(px(b, PIPE_LEN), py(cop, PIPE_LEN)); g.lineTo(px(a, PIPE_LEN), py(cop, PIPE_LEN)); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(4,6,18,.35)'; g.lineWidth = 1;
      for (let k = 1; k < 6; k++) { const x = mix(a, b, k / 6); g.beginPath(); g.moveTo(px(x, 0), py(cop, 0)); g.lineTo(px(x, PIPE_LEN), py(cop, PIPE_LEN)); g.stroke(); }
      // railing on the outer edge
      g.strokeStyle = '#070b1c'; g.lineCap = 'round';
      for (const hgt of [1.1, 0.6]) {
        g.lineWidth = hgt > 1 ? 7 : 4; g.beginPath(); g.moveTo(px(b, 0), py(cop + hgt, 0)); g.lineTo(px(b, PIPE_LEN), py(cop + hgt, PIPE_LEN)); g.stroke();
      }
      for (let z = 0; z <= PIPE_LEN; z += 1.5) {
        g.lineWidth = 7 * scaleAt(z); g.beginPath(); g.moveTo(px(b, z), py(cop, z)); g.lineTo(px(b, z), py(cop + 1.1, z)); g.stroke();
      }
      g.strokeStyle = 'rgba(170,190,255,.30)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(px(b, 0), py(cop + 1.1, 0) - 3); g.lineTo(px(b, PIPE_LEN), py(cop + 1.1, PIPE_LEN) - 2); g.stroke();
      // coping: moonlit steel
      g.strokeStyle = '#5f6f9c'; g.lineWidth = 6; g.beginPath(); g.moveTo(px(a, 0), py(cop, 0)); g.lineTo(px(a, PIPE_LEN), py(cop, PIPE_LEN)); g.stroke();
      g.strokeStyle = '#c9d6f5'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(px(a, 0), py(cop, 0) - 2); g.lineTo(px(a, PIPE_LEN), py(cop, PIPE_LEN) - 1.4); g.stroke();
      // lamp post at the far end
      const lx = px(side * (out - 0.2), PIPE_LEN - 0.3), ly = py(cop + 3.0, PIPE_LEN - 0.3), lb = py(cop, PIPE_LEN - 0.3);
      g.strokeStyle = '#070b1c'; g.lineWidth = 4; g.beginPath(); g.moveTo(lx, lb); g.lineTo(lx, ly); g.lineTo(lx - side * 22, ly - 4); g.stroke();
      g.save(); g.globalCompositeOperation = 'lighter';
      const hg = g.createRadialGradient(lx - side * 22, ly + 2, 0, lx - side * 22, ly + 2, 150);
      hg.addColorStop(0, 'rgba(255,190,110,.55)'); hg.addColorStop(0.12, 'rgba(255,160,90,.20)'); hg.addColorStop(1, 'rgba(255,140,80,0)');
      g.fillStyle = hg; g.fillRect(lx - 180, ly - 150, 360, 300);
      const pool = g.createRadialGradient(lx - side * 40, lb + 4, 0, lx - side * 40, lb + 4, 190);
      pool.addColorStop(0, 'rgba(255,170,100,.20)'); pool.addColorStop(1, 'rgba(255,170,100,0)');
      g.save(); g.translate(lx - side * 40, lb + 4); g.scale(1, 0.22); g.translate(-(lx - side * 40), -(lb + 4));
      g.fillStyle = pool; g.beginPath(); g.arc(lx - side * 40, lb + 4, 190, 0, 7); g.fill(); g.restore();
      g.restore();
      g.fillStyle = '#fff1cf'; g.beginPath(); g.arc(lx - side * 22, ly + 2, 4.5, 0, 7); g.fill();
    }
    // string of lights between the two posts
    const l0 = proj(-(out - 0.2), cop + 2.9, PIPE_LEN - 0.3, {}), l1 = proj(out - 0.2, cop + 2.9, PIPE_LEN - 0.3, {});
    g.strokeStyle = 'rgba(8,11,28,.9)'; g.lineWidth = 1.2; g.beginPath();
    const bulbs = [];
    for (let i = 0; i <= 44; i++) {
      const t = i / 44, x = mix(l0.x, l1.x, t), y = mix(l0.y, l1.y, t) + Math.sin(Math.PI * t) * 96 - Math.abs(Math.sin(Math.PI * t * 4)) * 14;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
      if (i % 2 === 1) bulbs.push([x, y + 3, ['#ffc46b', '#ff7a6b', '#58e0d0', '#ffe3a8'][(i >> 1) % 4]]);
    }
    g.stroke();
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const b of bulbs) {
      const bg = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], 15);
      bg.addColorStop(0, b[2]); bg.addColorStop(0.2, b[2] + '55'); bg.addColorStop(1, b[2] + '00');
      g.fillStyle = bg; g.globalAlpha = 0.6; g.fillRect(b[0] - 15, b[1] - 15, 30, 30);
    }
    g.restore();

    // front fascia: the cut end of the ramp, a plain dark board with the stencil
    const ground = py(GROUND, 0);
    g.beginPath(); g.moveTo(px(-out, 0), py(cop, 0));
    for (let i = 0; i <= n; i++) { S.at(-sc + (2 * sc) * i / n, P); g.lineTo(px(P.x, 0), py(P.y, 0)); }
    g.lineTo(px(out, 0), py(cop, 0)); g.lineTo(px(out, 0), ground); g.lineTo(px(-out, 0), ground); g.closePath();
    const fg = g.createLinearGradient(0, py(cop, 0), 0, ground);
    fg.addColorStop(0, '#0d1330'); fg.addColorStop(1, '#060917');
    g.fillStyle = fg; g.fill();
    g.save(); g.clip();
    if (fontsReady) {
      g.fillStyle = 'rgba(190,205,255,.10)'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = '74px Anton, Impact, sans-serif';
      g.fillText('KAP', px(-out + DECK * 0.5 + 0.2, 0), py(2.55, 0)); g.fillText('KORALLE', px(-out + DECK * 0.5 + 0.2, 0), py(1.65, 0));
      g.font = '500 22px "Space Grotesk", sans-serif';
      g.fillText('V E R T  ·  4 , 0 0  m', px(-out + DECK * 0.5 + 0.2, 0), py(1.2, 0));
      acornMark(g, px(out - DECK * 0.5 - 0.2, 0), py(2.0, 0), 62, 'rgba(190,205,255,.10)');
    }
    g.restore();
    // ply edge of the cut and the deck lip catch the moon
    g.strokeStyle = '#6b7cae'; g.lineWidth = 3.2; g.lineJoin = 'round'; g.beginPath();
    g.moveTo(px(-out, 0), py(cop, 0));
    for (let i = 0; i <= n; i++) { S.at(-sc + (2 * sc) * i / n, P); g.lineTo(px(P.x, 0), py(P.y, 0)); }
    g.lineTo(px(out, 0), py(cop, 0)); g.stroke();
    for (const side of [-1, 1]) { g.fillStyle = '#d5e0fa'; g.beginPath(); g.arc(px(side * wall, 0), py(cop, 0), 5, 0, 7); g.fill(); }

    // ground in front, pines framing the picture, grass
    const gg = g.createLinearGradient(0, ground - 6, 0, H);
    gg.addColorStop(0, '#0c1a1b'); gg.addColorStop(0.5, '#060e10'); gg.addColorStop(1, '#020506');
    g.fillStyle = gg; g.fillRect(0, ground - 2, W, H - ground + 2);
    pine(g, 96, H + 30, 1180, 470, 21, '#04070f');
    pine(g, 232, H + 10, 760, 300, 22, '#060a16');
    pine(g, 2318, H + 20, 930, 380, 23, '#04070f');
    const gr = rand(57);
    g.strokeStyle = '#03060a'; g.lineWidth = 2.4; g.lineCap = 'round';
    for (let i = 0; i < 520; i++) {
      const x = gr() * W, y = ground + 4 + gr() * (H - ground), hgt = 14 + gr() * 34;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (gr() - 0.5) * 10, y - hgt * 0.6, x + (gr() - 0.5) * 26, y - hgt); g.stroke();
    }
    photographer(g, 2096, ground + 62);
  }

  function acornMark(g, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = col;
    g.beginPath(); g.moveTo(-34, -6); g.bezierCurveTo(-34, 50, -8, 78, 0, 84); g.bezierCurveTo(8, 78, 34, 50, 34, -6); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-42, -12); g.bezierCurveTo(-40, -52, 40, -52, 42, -12); g.closePath(); g.fill();
    g.fillRect(-4, -66, 8, 20);
    g.restore();
  }

  /** The rabbit from the Brandungsbar, tonight behind the camera. */
  function photographer(g, x, y) {
    g.save(); g.translate(x, y);
    g.strokeStyle = '#020409'; g.fillStyle = '#020409'; g.lineCap = 'round'; g.lineJoin = 'round';
    g.lineWidth = 5; g.beginPath(); g.moveTo(0, -104); g.lineTo(-38, 10); g.moveTo(0, -104); g.lineTo(30, 10); g.moveTo(0, -104); g.lineTo(-4, 6); g.stroke();
    g.save(); g.translate(0, -112); g.rotate(-0.16);
    g.fillRect(-28, -18, 54, 32); g.fillRect(-8, -27, 22, 10); g.fillRect(-62, -12, 36, 22); g.fillRect(-70, -15, 10, 28);
    g.restore();
    g.beginPath(); g.ellipse(78, -38, 36, 52, 0.12, 0, 7); g.fill();                    // body
    g.beginPath(); g.ellipse(62, -112, 27, 25, -0.2, 0, 7); g.fill();                   // head
    g.beginPath(); g.ellipse(40, -106, 13, 10, -0.3, 0, 7); g.fill();                   // muzzle
    g.save(); g.translate(64, -132); g.rotate(-0.22); g.beginPath(); g.ellipse(0, -36, 9, 40, 0, 0, 7); g.fill(); g.restore();
    g.save(); g.translate(82, -128); g.rotate(0.62); g.beginPath(); g.ellipse(0, -32, 9, 36, 0, 0, 7); g.fill(); g.restore();
    g.lineWidth = 11; g.beginPath(); g.moveTo(62, -74); g.quadraticCurveTo(34, -78, 20, -100); g.stroke();   // paw on the shutter
    g.beginPath(); g.ellipse(112, 6, 26, 12, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(60, 8, 24, 10, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(116, -20, 13, 0, 7); g.fill();                                 // tail
    g.strokeStyle = 'rgba(170,195,255,.6)'; g.lineWidth = 2;                            // moon rim
    g.beginPath(); g.ellipse(62, -112, 27, 25, -0.2, 3.3, 4.9); g.stroke();
    g.save(); g.translate(64, -132); g.rotate(-0.22); g.beginPath(); g.ellipse(0, -36, 9, 40, 0, 3.4, 5.6); g.stroke(); g.restore();
    g.beginPath(); g.ellipse(78, -38, 36, 52, 0.12, 3.5, 4.7); g.stroke();
    g.restore();
  }
  const REC_LIGHT = { x: 2096 + 18, y: 1250 + 62 - 140 };

  function drawVignette(c) {
    const g = c.getContext('2d');
    const v = g.createRadialGradient(W / 2, H * 0.46, H * 0.42, W / 2, H * 0.5, W * 0.70);
    v.addColorStop(0, 'rgba(0,0,8,0)'); v.addColorStop(1, 'rgba(0,0,8,.62)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
  }

  // ---- the stage: static layers, exposure layers and what moves between them --------------------
  function Stage() {
    this.sky = canvas(W, H); this.sea = canvas(W, H); this.pipe = canvas(W, H); this.vignette = canvas(W, H);
    this.starTrail = canvas(W, H);
    this.exposure = canvas(W, H);                 // the light painting at full sharpness
    this.glow = canvas(W / 4, H / 4);             // the same strokes, wide and soft
    this.live = canvas(W, H);                     // what the eye still sees: the same strokes, fading
    this.liveGlow = canvas(W / 4, H / 4);
    this.xg = this.exposure.getContext('2d'); this.gg = this.glow.getContext('2d');
    this.lx = this.live.getContext('2d'); this.lg = this.liveGlow.getContext('2d');
    this.lg.setTransform(0.25, 0, 0, 0.25, 0, 0); this.fadeDebt = 0;
    this.sg = this.starTrail.getContext('2d');
    this.xg.lineCap = this.gg.lineCap = 'round';
    this.gg.setTransform(0.25, 0, 0, 0.25, 0, 0);
    this.starAngle = 0; this.starDrawn = 0;
    this.paint(false);
  }
  Stage.prototype.paint = function (fontsReady) {
    for (const c of [this.sky, this.sea, this.pipe, this.vignette]) c.getContext('2d').clearRect(0, 0, W, H);
    drawSky(this.sky); drawSea(this.sea); drawPipe(this.pipe, fontsReady); drawVignette(this.vignette);
  };
  /** Open the shutter: everything recorded so far is discarded. */
  Stage.prototype.open = function () {
    for (const g of [this.xg, this.gg, this.lx, this.lg, this.sg]) g.clearRect(0, 0, W, H);
    this.starAngle = 0; this.starDrawn = 0;
    drawStars(this.sg, 0, 0, 1);
  };
  /** Advance the sky by the exposure time that has passed. */
  Stage.prototype.exposeSky = function (time) {
    const a = time * STAR_RATE;
    if (a - this.starDrawn < 0.0009) return;
    this.sg.globalCompositeOperation = 'lighter';
    drawStars(this.sg, this.starDrawn - 0.0003, a, 0.55);
    this.starDrawn = a;
  };
  /** One stroke of light between two frame positions. */
  function core(g, x0, y0, x1, y1, col, width, alpha) {
    // butt caps, so a slow stretch is exposed no more than a fast one
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'butt';
    g.strokeStyle = col; g.globalAlpha = alpha; g.lineWidth = Math.max(1, width);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  function soft(g, x0, y0, x1, y1, col, halo, alpha, d) {
    // round strokes overlap along the path, so each one carries only its share
    g.globalCompositeOperation = 'screen'; g.lineCap = 'round';
    g.strokeStyle = col; g.globalAlpha = alpha * Math.min(1, d / halo); g.lineWidth = halo;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  /** One stroke of light. It goes onto the exposure, which keeps it, and onto the live layer, which fades. */
  Stage.prototype.stroke = function (x0, y0, x1, y1, col, width, alpha, halo, haloAlpha) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d < 0.05 || d > 260) return;
    core(this.xg, x0, y0, x1, y1, col, width, alpha); core(this.lx, x0, y0, x1, y1, col, width, alpha);
    if (!halo) return;
    soft(this.gg, x0, y0, x1, y1, col, halo, haloAlpha, d); soft(this.lg, x0, y0, x1, y1, col, halo, haloAlpha, d);
  };
  /** Let the live layer fade: about a third of its light is left after `life` seconds. */
  Stage.prototype.fade = function (dt, life) {
    this.fadeDebt += dt / life;
    if (this.fadeDebt < 0.03) return;                // in steps large enough for 8-bit pixels to follow
    for (const g of [this.lx, this.lg]) {
      g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,' + Math.min(1, this.fadeDebt).toFixed(4) + ')'; g.fillRect(0, 0, W, H);
    }
    this.fadeDebt = 0;
  };
  /** A point of light, used for sparks and the acorn's last flare. */
  Stage.prototype.flare = function (x, y, col, radius, alpha) {
    const gg = this.gg;
    gg.globalCompositeOperation = 'lighter'; gg.globalAlpha = alpha;
    const rg = gg.createRadialGradient(x, y, 0, x, y, radius);
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
    gg.fillStyle = rg; gg.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    gg.globalAlpha = 1;
  };

  /** The lamp's beam at a session time: direction on screen and how much of it faces the camera. */
  function beamAt(time) {
    const a = time * 2 * Math.PI / BEAM_PERIOD + 1.2;
    return { side: Math.cos(a), toward: Math.max(0, -Math.sin(a)) };
  }
  function drawBeam(g, time, strength) {
    const b = beamAt(time), len = 1500 * Math.abs(b.side), dir = Math.sign(b.side) || 1;
    g.save(); g.globalCompositeOperation = 'lighter';
    if (len > 30) {
      const lg = g.createLinearGradient(LAMP.x, 0, LAMP.x + dir * len, 0);
      lg.addColorStop(0, 'rgba(255,236,190,' + (0.30 * strength).toFixed(3) + ')'); lg.addColorStop(0.3, 'rgba(255,230,180,' + (0.10 * strength).toFixed(3) + ')'); lg.addColorStop(1, 'rgba(255,230,180,0)');
      g.fillStyle = lg;
      const spread = 0.055 + 0.05 * b.toward;
      g.beginPath(); g.moveTo(LAMP.x, LAMP.y - 3); g.lineTo(LAMP.x + dir * len, LAMP.y - 14 - len * spread); g.lineTo(LAMP.x + dir * len, LAMP.y - 6 + len * spread); g.lineTo(LAMP.x, LAMP.y + 5); g.closePath(); g.fill();
    }
    const rad = 60 + 620 * Math.pow(b.toward, 6);
    const hg = g.createRadialGradient(LAMP.x, LAMP.y, 0, LAMP.x, LAMP.y, rad);
    hg.addColorStop(0, 'rgba(255,244,214,' + (0.9 * strength).toFixed(3) + ')'); hg.addColorStop(0.1, 'rgba(255,225,170,' + (0.36 * strength).toFixed(3) + ')'); hg.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = hg; g.fillRect(LAMP.x - rad, LAMP.y - rad, rad * 2, rad * 2);
    g.restore();
    return b;
  }
  /** What the turning lamp leaves on a long exposure: every position of one turn, each faint. */
  function drawBeamFan(g, turns) {
    const a = 0.2 * Math.min(1, turns / 3), len = 1500;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const dir of [-1, 1]) {
      const lg = g.createLinearGradient(LAMP.x, 0, LAMP.x + dir * len, 0);
      lg.addColorStop(0, 'rgba(255,236,190,' + a.toFixed(3) + ')'); lg.addColorStop(0.25, 'rgba(255,230,180,' + (a * 0.4).toFixed(3) + ')'); lg.addColorStop(1, 'rgba(255,230,180,0)');
      g.fillStyle = lg;
      g.beginPath(); g.moveTo(LAMP.x, LAMP.y - 3); g.lineTo(LAMP.x + dir * len, LAMP.y - 14 - len * 0.075); g.lineTo(LAMP.x + dir * len, LAMP.y - 6 + len * 0.075); g.lineTo(LAMP.x, LAMP.y + 5); g.closePath(); g.fill();
    }
    const hg = g.createRadialGradient(LAMP.x, LAMP.y, 0, LAMP.x, LAMP.y, 190);
    hg.addColorStop(0, 'rgba(255,244,214,.95)'); hg.addColorStop(0.1, 'rgba(255,225,170,.34)'); hg.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = hg; g.fillRect(LAMP.x - 190, LAMP.y - 190, 380, 380);
    g.restore();
  }

  /** Moonlight breaking on the swell; redrawn every frame under the pipe. */
  const GLINTS = (function () {
    const r = rand(88), list = [];
    const far = py(GROUND, CLIFF_Z);
    for (let i = 0; i < 90; i++) {
      const t = r() * r();
      list.push({ y: HORIZON + 4 + t * (far - HORIZON - 8), x: MOON.x + (r() + r() - 1) * (30 + t * 220), w: 6 + t * 40 * r(), f: 1.3 + r() * 3.4, p: r() * 7, t });
    }
    return list;
  })();
  function drawGlints(g, time) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const s of GLINTS) {
      const a = Math.max(0, Math.sin(time * s.f + s.p));
      if (a < 0.05) continue;
      g.fillStyle = 'rgba(225,232,255,' + (0.5 * a * a).toFixed(3) + ')';
      g.fillRect(s.x - s.w / 2 + Math.sin(time * 0.7 + s.p) * 5, s.y, s.w, 1.4 + s.t * 1.6);
    }
    g.restore();
  }

  /** A glowing acorn hanging above the lip. */
  function drawAcorn(g, x, y, k, col, time) {
    const s = 34 * k, bob = Math.sin(time * 2.3) * 5 * k;
    g.save(); g.globalCompositeOperation = 'lighter';
    const hg = g.createRadialGradient(x, y + bob, 0, x, y + bob, s * 4.2);
    hg.addColorStop(0, col + 'cc'); hg.addColorStop(0.16, col + '55'); hg.addColorStop(1, col + '00');
    g.fillStyle = hg; g.fillRect(x - s * 4.2, y + bob - s * 4.2, s * 8.4, s * 8.4);
    g.restore();
    acornMark(g, x, y + bob - s * 0.1, s * 1.15, '#fff6e2');
    g.save(); g.globalAlpha = 0.55; acornMark(g, x, y + bob - s * 0.1, s * 1.15, col); g.restore();
  }

  root.NeonScene = {
    W, H, PPM, CX, HORIZON, EYE, GELS, REC_LIGHT, BEAM_PERIOD,
    proj, scaleAt, px, canvas, Stage, drawBeam, drawBeamFan, drawGlints, drawAcorn,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
