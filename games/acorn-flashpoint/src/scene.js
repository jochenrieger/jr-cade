/* Acorn Overdrive · Flashpoint – cameras, the night over Cape Coral, the circuit, what stands beside it and the light.
   Everything is projected by hand onto a 2D canvas. The same drawing serves the chase camera during a race
   and the tripod beside the finish line, whose long exposure becomes the photo. */
(function (root) {
  'use strict';
  const Sim = root.FlashSim;
  const W = 2400, H = 1350;                       // the photo frame
  const HW = Sim.W, WF = Sim.WF;

  const GELS = [
    { name: 'Amber', wheelA: '#ffb44a', wheelB: '#ff7d3a', tail: '#ff4f8b', lamp: '#eaf2ff' },
    { name: 'Lagoon', wheelA: '#3df0d0', wheelB: '#2bb6ff', tail: '#8f7bff', lamp: '#f2fbff' },
    { name: 'Coral', wheelA: '#ff6f61', wheelB: '#ff3d8a', tail: '#ffc24a', lamp: '#fff0e6' },
    { name: 'Lime', wheelA: '#c8ff4a', wheelB: '#4affa1', tail: '#27d9ff', lamp: '#f5ffe8' },
    { name: 'Violet', wheelA: '#b07bff', wheelB: '#ff5fd2', tail: '#5fb4ff', lamp: '#f4eaff' },
  ];
  // Trail colours Juno can wear. Each acorn moves her on to the next gel of her set.
  const TRAILS = [
    { id: 'spectrum', name: 'Spectrum', gels: GELS },
    { id: 'aurora', name: 'Aurora', gels: [
      { name: 'Ice', wheelA: '#7df9ff', wheelB: '#4aa8ff', tail: '#b7fff0', lamp: '#f2fbff' },
      { name: 'Mint', wheelA: '#4affc0', wheelB: '#27d9ff', tail: '#d6ff7a', lamp: '#f5ffe8' },
      { name: 'Glacier', wheelA: '#9fb8ff', wheelB: '#6f7bff', tail: '#7df9ff', lamp: '#eef2ff' },
      { name: 'Polar', wheelA: '#e8fbff', wheelB: '#7df9ff', tail: '#b07bff', lamp: '#ffffff' },
      { name: 'Teal', wheelA: '#27e0b0', wheelB: '#2bb6ff', tail: '#e8fbff', lamp: '#f2fbff' }] },
    { id: 'ember', name: 'Ember', gels: [
      { name: 'Gold', wheelA: '#ffd24a', wheelB: '#ff9a3a', tail: '#ff5a3c', lamp: '#fff6e2' },
      { name: 'Flame', wheelA: '#ff7a3a', wheelB: '#ff3d5a', tail: '#ffd24a', lamp: '#fff0e6' },
      { name: 'Rose', wheelA: '#ff5f9a', wheelB: '#ff3d5a', tail: '#ffb44a', lamp: '#fff0f4' },
      { name: 'Sun', wheelA: '#fff0a0', wheelB: '#ffd24a', tail: '#ff7a3a', lamp: '#ffffff' },
      { name: 'Magma', wheelA: '#ff4a2a', wheelB: '#ffb44a', tail: '#ff5fd2', lamp: '#fff0e6' }] },
  ];
  const RIVAL_LIGHTS = {
    raccoon: { wheelA: '#b07bff', wheelB: '#b07bff', tail: '#e7b8ff', lamp: '#f4eaff' },
    fox: { wheelA: '#6fd8ff', wheelB: '#6fd8ff', tail: '#dff6ff', lamp: '#f2fbff' },
    otter: { wheelA: '#4affa1', wheelB: '#4affa1', tail: '#c8ff4a', lamp: '#f5ffe8' },
    cat: { wheelA: '#ffe04a', wheelB: '#ffe04a', tail: '#fff3b0', lamp: '#fffbe6' },
    hedgehog: { wheelA: '#ff6f61', wheelB: '#ff6f61', tail: '#ffb0a0', lamp: '#fff0e6' },
  };

  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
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
  const clamp = Sim.clamp;
  const wrapPi = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

  // ---- camera ---------------------------------------------------------------------------------
  function Camera() {
    this.px = 0; this.py = 0; this.pz = 0;
    this.rx = 1; this.ry = 0; this.rz = 0; this.ux = 0; this.uy = 1; this.uz = 0; this.fx = 0; this.fy = 0; this.fz = 1;
    this.f = 900; this.cx = 0; this.cy = 0; this.near = 0.5; this.yaw = 0; this.elev = 0; this.roll = 0;
  }
  Camera.prototype.look = function (px, py, pz, tx, ty, tz, roll) {
    let fx = tx - px, fy = ty - py, fz = tz - pz; const d = Math.hypot(fx, fy, fz) || 1; fx /= d; fy /= d; fz /= d;
    let rx = fz, rz = -fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    const ux = fy * rz, uy = fz * rx - fx * rz, uz = -fy * rx;         // forward × right
    const c = Math.cos(roll || 0), s = Math.sin(roll || 0);
    this.px = px; this.py = py; this.pz = pz; this.fx = fx; this.fy = fy; this.fz = fz;
    this.rx = rx * c + ux * s; this.ry = uy * s; this.rz = rz * c + uz * s;
    this.ux = -rx * s + ux * c; this.uy = uy * c; this.uz = -rz * s + uz * c;
    this.yaw = Math.atan2(fx, fz); this.elev = Math.asin(clamp(fy, -1, 1)); this.roll = roll || 0;
  };
  Camera.prototype.project = function (x, y, z, o) {
    const dx = x - this.px, dy = y - this.py, dz = z - this.pz;
    const zc = dx * this.fx + dy * this.fy + dz * this.fz;
    o.z = zc;
    if (zc < this.near) return false;
    const k = this.f / zc;
    o.x = this.cx + k * (dx * this.rx + dy * this.ry + dz * this.rz);
    o.y = this.cy - k * (dx * this.ux + dy * this.uy + dz * this.uz);
    o.k = k;
    return true;
  };

  // ---- drawing in camera space, clipped at the near plane ---------------------------------------
  const BUF = new Float32Array(48);
  let bn = 0;
  function put(cam, x, y, z) {
    const dx = x - cam.px, dy = y - cam.py, dz = z - cam.pz, o = bn * 3;
    BUF[o] = dx * cam.rx + dy * cam.ry + dz * cam.rz; BUF[o + 1] = dx * cam.ux + dy * cam.uy + dz * cam.uz; BUF[o + 2] = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    bn++;
  }
  /** Trace the buffered polygon (closed) or polyline (open). Returns false if nothing is in front of the lens. */
  function trace(g, cam, closed) {
    const n = bn, near = cam.near, f = cam.f, cx = cam.cx, cy = cam.cy;
    bn = 0;
    let any = false, all = true;
    for (let i = 0; i < n; i++) { if (BUF[i * 3 + 2] >= near) any = true; else all = false; }
    if (!any) return false;
    g.beginPath();
    if (all) {
      for (let i = 0; i < n; i++) { const o = i * 3, k = f / BUF[o + 2], x = cx + k * BUF[o], y = cy - k * BUF[o + 1]; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    } else {
      let first = true;
      const last = closed ? n : n - 1;
      for (let i = 0; i < n; i++) {
        const a = i * 3, za = BUF[a + 2], ina = za >= near;
        if (ina) { const k = f / za, x = cx + k * BUF[a], y = cy - k * BUF[a + 1]; if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y); }
        if (i >= last) continue;
        const b = ((i + 1) % n) * 3, zb = BUF[b + 2];
        if (ina !== (zb >= near)) {
          const t = (near - za) / (zb - za), k = f / near, x = cx + k * mix(BUF[a], BUF[b], t), y = cy - k * mix(BUF[a + 1], BUF[b + 1], t);
          if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
        }
      }
    }
    if (closed) g.closePath();
    return true;
  }

  const glows = {};
  /** A soft disc of light in a colour, drawn once and reused. */
  function glow(col) {
    let c = glows[col];
    if (c) return c;
    c = glows[col] = canvas(64, 64);
    const g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.14, col); rg.addColorStop(0.45, col + '55'); rg.addColorStop(1, col + '00');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    return c;
  }
  function halo(g, x, y, r, col, alpha) {
    if (r < 0.6) return;
    g.globalAlpha = alpha; g.drawImage(glow(col), x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
  }

  // ---- the sky and the sea: one turn of the horizon, painted once --------------------------------
  const F0 = 700, PW = Math.round(2 * Math.PI * F0), SKY_UP = 760, SEA_DOWN = 430, PH = SKY_UP + SEA_DOWN;
  const MOON = { az: 0.42, el: 0.5 }, LIGHTHOUSE = { az: -0.52, el: 0.085 }, POLE = { az: -0.9, el: 0.95 };
  const BEAM_PERIOD = 10;
  const azX = az => ((az / (2 * Math.PI) % 1 + 1) % 1) * PW;

  function pine(g, x, base, h, w, seed, col) {
    const r = rand(seed);
    g.fillStyle = col;
    g.fillRect(x - w * 0.03, base - h * 0.5, w * 0.06, h * 0.5);
    const tiers = Math.max(5, Math.round(h / 12));
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), y = base - h * 0.16 - (h * 0.84) * t, half = w * 0.5 * (1 - t * 0.9) * (0.8 + r() * 0.35), drop = h / tiers * (0.9 + r() * 0.5);
      g.beginPath(); g.moveTo(x, y - drop * 0.55); g.lineTo(x + half, y + drop * 0.7); g.lineTo(x - half, y + drop * 0.7); g.closePath(); g.fill();
    }
  }
  function stack(g, x0, x1, top, base, seed, lit) {
    const r = rand(seed), n = 9;
    g.beginPath(); g.moveTo(x0 - 8, base);
    for (let i = 0; i <= n; i++) { const t = i / n, x = mix(x0, x1, t), edge = Math.min(1, Math.min(t, 1 - t) * 5); g.lineTo(x + (r() - 0.5) * 5, mix(base - 6, top, edge) + r() * 5); }
    g.lineTo(x1 + 8, base); g.closePath();
    const sg = g.createLinearGradient(x0, 0, x1, 0);
    sg.addColorStop(0, lit); sg.addColorStop(0.3, '#0c1230'); sg.addColorStop(1, '#070b20');
    g.fillStyle = sg; g.fill();
    g.fillStyle = 'rgba(160,185,255,.18)'; g.fillRect(x0 - 9, base - 2, x1 - x0 + 18, 1.5);
  }

  function paintPanorama() {
    const c = canvas(PW, PH), g = c.getContext('2d'), HZ = SKY_UP;
    const sky = g.createLinearGradient(0, 0, 0, HZ);
    sky.addColorStop(0, '#03050f'); sky.addColorStop(0.42, '#081030'); sky.addColorStop(0.78, '#141e4c'); sky.addColorStop(0.95, '#2a2a5e'); sky.addColorStop(1, '#3d3266');
    g.fillStyle = sky; g.fillRect(0, 0, PW, HZ);
    const each = fn => { for (const dx of [-PW, 0, PW]) { g.save(); g.translate(dx, 0); fn(); g.restore(); } };
    // afterglow low in the west, where the sun went
    each(() => {
      const x = azX(-1.9), rg = g.createRadialGradient(x, HZ + 20, 6, x, HZ + 20, 760);
      rg.addColorStop(0, 'rgba(255,150,110,.42)'); rg.addColorStop(0.3, 'rgba(210,90,130,.18)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(x - 780, 0, 1560, HZ);
    });
    // thin cloud bands
    const r = rand(77);
    for (let i = 0; i < 46; i++) {
      const x = r() * PW, y = HZ - 16 - r() * r() * 300, w = 150 + r() * 380, h = 3 + r() * 8, a = (0.05 + r() * 0.07).toFixed(3);
      each(() => {
        const cg = g.createRadialGradient(x, y, 0, x, y, w);
        cg.addColorStop(0, 'rgba(120,130,190,' + a + ')'); cg.addColorStop(1, 'rgba(120,130,190,0)');
        g.save(); g.translate(x, y); g.scale(1, h / w); g.translate(-x, -y);
        g.fillStyle = cg; g.beginPath(); g.arc(x, y, w, 0, 7); g.fill(); g.restore();
      });
    }
    // moon
    const mx = azX(MOON.az), my = HZ - MOON.el * F0, mr = 26;
    each(() => {
      let rg = g.createRadialGradient(mx, my, mr * 0.8, mx, my, 300);
      rg.addColorStop(0, 'rgba(190,205,255,.34)'); rg.addColorStop(0.25, 'rgba(150,170,255,.11)'); rg.addColorStop(1, 'rgba(120,140,255,0)');
      g.fillStyle = rg; g.fillRect(mx - 310, my - 310, 620, 620);
      g.fillStyle = '#f4f0df'; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
      g.save(); g.beginPath(); g.arc(mx, my, mr, 0, 7); g.clip();
      g.fillStyle = 'rgba(150,150,165,.22)';
      [[-8, -6, 8], [7, 4, 5], [-2, 11, 4], [11, -11, 4], [-13, 7, 3]].forEach(m => { g.beginPath(); g.arc(mx + m[0], my + m[1], m[2], 0, 7); g.fill(); });
      rg = g.createRadialGradient(mx - 9, my - 8, 2, mx, my, mr * 1.3);
      rg.addColorStop(0, 'rgba(255,255,255,.3)'); rg.addColorStop(0.7, 'rgba(255,255,255,0)'); rg.addColorStop(1, 'rgba(90,100,150,.24)');
      g.fillStyle = rg; g.fillRect(mx - 36, my - 36, 72, 72);
      g.restore();
    });
    // sea
    const sea = g.createLinearGradient(0, HZ, 0, PH);
    sea.addColorStop(0, '#2a376a'); sea.addColorStop(0.06, '#18244f'); sea.addColorStop(0.4, '#0b1434'); sea.addColorStop(1, '#050a1c');
    g.fillStyle = sea; g.fillRect(0, HZ, PW, SEA_DOWN);
    g.fillStyle = 'rgba(190,205,255,.24)'; g.fillRect(0, HZ, PW, 1.2);
    const mr2 = rand(31);
    for (let i = 0; i < 520; i++) {                 // the moon's path on the water
      const t = mr2() * mr2(), y = HZ + 2 + t * (SEA_DOWN - 60), spread = 16 + t * 190;
      const x = mx + (mr2() + mr2() + mr2() - 1.5) * spread, w = 4 + t * 46 * mr2(), a = ((0.10 + 0.34 * mr2()) * (1 - t * 0.55)).toFixed(3), hh = 1 + t * 2;
      each(() => { g.fillStyle = 'rgba(214,224,255,' + a + ')'; g.fillRect(x - w / 2, y, w, hh); });
    }
    for (let i = 0; i < 900; i++) {                 // a cool sheen across the swell
      const t = mr2(), y = HZ + 3 + t * (SEA_DOWN - 20), x = mr2() * PW, w = 8 + t * 70 * mr2();
      g.fillStyle = 'rgba(120,150,230,' + (0.03 + 0.07 * mr2()).toFixed(3) + ')'; g.fillRect(x, y, w, 1 + t * 1.4);
    }
    // a far coast with a few windows, sea stacks with pines
    each(() => {
      const x0 = azX(2.3); g.fillStyle = '#0c1335'; g.beginPath(); g.moveTo(x0 - 420, HZ + 1);
      const cr = rand(9);
      for (let x = -420; x <= 420; x += 30) g.lineTo(x0 + x, HZ - 22 * Math.cos(x / 420 * Math.PI / 2) * (0.6 + cr() * 0.5));
      g.lineTo(x0 + 420, HZ + 1); g.closePath(); g.fill();
      [[-210, 5], [-150, 8], [-40, 4], [90, 6], [130, 9], [240, 4]].forEach(l => { g.fillStyle = '#ffcf8a'; g.fillRect(x0 + l[0], HZ - l[1], 1.8, 1.8); });
    });
    const stacks = [[-1.25, 70, 44], [0.95, 90, 52], [1.55, 54, 30], [2.95, 100, 58], [-2.6, 64, 38], [-0.05, 46, 26]];
    stacks.forEach((s, i) => each(() => {
      const x = azX(s[0]);
      stack(g, x - s[1] / 2, x + s[1] / 2, HZ - s[2], HZ + 5, 3 + i, '#1a2452');
      pine(g, x - s[1] * 0.2, HZ - s[2] * 0.86, s[2] * 0.9, s[2] * 0.42, 11 + i, '#070b1e');
      pine(g, x + s[1] * 0.18, HZ - s[2] * 0.8, s[2] * 0.66, s[2] * 0.34, 21 + i, '#070b1e');
    }));
    // the lighthouse on its rock
    each(() => {
      const bx = azX(LIGHTHOUSE.az), ly = HZ - LIGHTHOUSE.el * F0, by = HZ - 22;
      stack(g, bx - 46, bx + 50, HZ - 26, HZ + 5, 7, '#202b5e');
      g.fillStyle = '#0a0f28';
      g.beginPath(); g.moveTo(bx - 7, by); g.lineTo(bx - 4.2, ly + 9); g.lineTo(bx + 4.2, ly + 9); g.lineTo(bx + 7, by); g.closePath(); g.fill();
      g.save(); g.clip();
      g.fillStyle = 'rgba(214,222,250,.22)'; g.fillRect(bx - 8, ly + 9, 4, by - ly);
      g.fillStyle = 'rgba(190,60,70,.4)'; for (let i = 0; i < 2; i++) g.fillRect(bx - 9, ly + 15 + i * 13, 18, 6);
      g.restore();
      g.fillStyle = '#080c20'; g.fillRect(bx - 6.5, ly + 6, 13, 3); g.fillRect(bx - 4, ly - 5, 8, 12);
      g.beginPath(); g.moveTo(bx - 5.5, ly - 5); g.lineTo(bx, ly - 13); g.lineTo(bx + 5.5, ly - 5); g.closePath(); g.fill();
      g.fillStyle = '#ffe9b8'; g.fillRect(bx - 2.6, ly - 3.5, 5.2, 8);
    });
    return c;
  }
  let pano = null;

  const STARS = (function () {
    const r = rand(4711), list = [];
    for (let i = 0; i < 300; i++) {
      const az = r() * 2 * Math.PI, el = 0.03 + r() * 1.05;
      const dm = Math.hypot(wrapPi(az - MOON.az) * Math.cos(el), el - MOON.el);
      const b = (0.25 + r() * r() * 0.75) * Math.min(1, dm / 0.45) * (0.4 + 0.6 * Math.min(1, el / 0.5));
      const hue = r();
      list.push({ x: Math.cos(el) * Math.sin(az), y: Math.sin(el), z: Math.cos(el) * Math.cos(az), b, w: 0.8 + r() * 1.2, col: hue < 0.15 ? '255,214,170' : hue < 0.3 ? '170,200,255' : '235,240,255' });
    }
    return list;
  })();
  const STAR_RATE = 0.0042;      // radians per second: a minute of racing reads as two hours of sky
  const PX = Math.cos(POLE.el) * Math.sin(POLE.az), PY = Math.sin(POLE.el), PZ = Math.cos(POLE.el) * Math.cos(POLE.az);
  /** Turn a sky direction about the pole (Rodrigues). */
  function turn(s, a, o) {
    const c = Math.cos(a), sn = Math.sin(a), d = (PX * s.x + PY * s.y + PZ * s.z) * (1 - c);
    o.x = s.x * c + (PY * s.z - PZ * s.y) * sn + PX * d;
    o.y = s.y * c + (PZ * s.x - PX * s.z) * sn + PY * d;
    o.z = s.z * c + (PX * s.y - PY * s.x) * sn + PZ * d;
    return o;
  }

  const beamAt = time => { const a = time * 2 * Math.PI / BEAM_PERIOD + 1.2; return { side: Math.cos(a), toward: Math.max(0, -Math.sin(a)) }; };

  /** Sky, sea and stars as the camera sees them. `sweep` in radians draws star trails of that length (the photo). */
  function drawSky(g, cam, vw, vh, time, sweep, fan) {
    if (!pano) pano = paintPanorama();
    const sc = cam.f / F0, reach = Math.hypot(vw, vh) / sc * 0.62 + 20;
    g.save();
    g.translate(cam.cx, cam.cy); g.rotate(cam.roll); g.scale(sc, sc);
    const y0 = -(SKY_UP + cam.elev * F0);            // panorama row 0 in this frame
    g.fillStyle = '#03050f'; g.fillRect(-reach, -reach, reach * 2, reach + y0 + 2);
    g.fillStyle = '#050a1c'; g.fillRect(-reach, y0 + PH - 2, reach * 2, reach - y0 - PH + 4);
    let x0 = -(((cam.yaw * F0) % PW) + PW) % PW;
    for (let x = x0 - PW; x < reach; x += PW) if (x + PW > -reach) g.drawImage(pano, x, y0);
    // the lamp of the lighthouse and its beam
    const lx = wrapPi(LIGHTHOUSE.az - cam.yaw) * F0, ly = (cam.elev - LIGHTHOUSE.el) * F0;
    if (Math.abs(lx) < reach + 600) {
      g.globalCompositeOperation = 'lighter';
      const paintBeam = (dir, len, a, spread) => {
        const lg = g.createLinearGradient(lx, 0, lx + dir * len, 0);
        lg.addColorStop(0, 'rgba(255,236,190,' + a.toFixed(3) + ')'); lg.addColorStop(0.3, 'rgba(255,230,180,' + (a * 0.34).toFixed(3) + ')'); lg.addColorStop(1, 'rgba(255,230,180,0)');
        g.fillStyle = lg; g.beginPath(); g.moveTo(lx, ly - 1.5); g.lineTo(lx + dir * len, ly - 6 - len * spread); g.lineTo(lx + dir * len, ly - 2 + len * spread); g.lineTo(lx, ly + 2.5); g.closePath(); g.fill();
      };
      let rad = 90;
      if (fan) { paintBeam(-1, 700, 0.2 * fan, 0.075); paintBeam(1, 700, 0.2 * fan, 0.075); }
      else {
        const b = beamAt(time), len = 700 * Math.abs(b.side);
        if (len > 16) paintBeam(Math.sign(b.side) || 1, len, 0.3, 0.055 + 0.05 * b.toward);
        rad = 30 + 300 * Math.pow(b.toward, 6);
      }
      const hg = g.createRadialGradient(lx, ly, 0, lx, ly, rad);
      hg.addColorStop(0, 'rgba(255,244,214,.9)'); hg.addColorStop(0.1, 'rgba(255,225,170,.36)'); hg.addColorStop(1, 'rgba(255,220,160,0)');
      g.fillStyle = hg; g.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);
      g.globalCompositeOperation = 'source-over';
    }
    g.restore();
    // stars: points while racing, arcs around the pole on the photo
    const o = {}, a0 = time * STAR_RATE;
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    const lim = Math.max(vw, vh);
    for (const s of STARS) {
      const steps = sweep ? Math.max(2, Math.ceil(sweep / 0.02)) : 0;
      let pen = false, any = false;
      if (sweep) g.beginPath();
      for (let i = 0; i <= steps; i++) {
        turn(s, a0 - (sweep ? sweep * (1 - i / steps) : 0), o);
        const zc = o.x * cam.fx + o.y * cam.fy + o.z * cam.fz;
        if (zc < 0.15 || o.y < 0.02) { pen = false; continue; }
        const k = cam.f / zc, x = cam.cx + k * (o.x * cam.rx + o.y * cam.ry + o.z * cam.rz), y = cam.cy - k * (o.x * cam.ux + o.y * cam.uy + o.z * cam.uz);
        if (x < -lim || x > vw + lim || y < -lim || y > vh + lim) { pen = false; continue; }
        if (!sweep) { g.fillStyle = 'rgba(' + s.col + ',' + s.b.toFixed(3) + ')'; g.fillRect(x - s.w / 2, y - s.w / 2, s.w, s.w); break; }
        if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
        any = true;
      }
      if (any) { g.strokeStyle = 'rgba(' + s.col + ',' + Math.min(1, s.b * 0.8).toFixed(3) + ')'; g.lineWidth = s.w; g.stroke(); }
    }
    g.restore();
  }

  // ---- the circuit as ribs across the track -----------------------------------------------------
  const RIB = 2, XS = [-HW, -(WF + 1.7), -(WF + 0.85), -WF, 0, WF, WF + 0.85, WF + 1.7, HW], NP = 13;
  const STRIP = [[60, 74, 132], [48, 60, 114], [38, 48, 98], [27, 34, 78], [24, 31, 72], [29, 37, 84], [34, 44, 94], [40, 51, 106]];
  const FOG = [16, 21, 52], FOGS = 10;
  const SHADES = (function () {
    const t = [];
    for (let s = 0; s < 9; s++) for (let b = 0; b < 2; b++) for (let f = 0; f < FOGS; f++) {
      const base = s < 8 ? STRIP[s] : [9, 12, 32], k = (b ? 0.86 : 1), m = f / (FOGS - 1) * 0.72;
      t.push('rgb(' + Math.round(mix(base[0] * k, FOG[0], m)) + ',' + Math.round(mix(base[1] * k, FOG[1], m)) + ',' + Math.round(mix(base[2] * k, FOG[2], m)) + ')');
    }
    return t;
  })();
  const shade = (s, b, f) => SHADES[(s * 2 + b) * FOGS + f];

  function geometry(T) {
    if (T.geo) return T.geo;
    const nR = Math.round(T.L / RIB), step = T.L / nR, P = {}, pts = new Float32Array(nR * NP * 3);
    for (let i = 0; i < nR; i++) {
      const s = i * step; let o = i * NP * 3;
      const add = (x, h) => { Sim.point(T, s, x, h, P); pts[o++] = P.x; pts[o++] = P.y; pts[o++] = P.z; };
      for (let j = 0; j < 9; j++) add(XS[j], 0);
      add(-HW, 0.5); add(HW, 0.5); add(-HW - 0.1, -1.3); add(HW + 0.1, -1.3);
    }
    const objs = []; for (let i = 0; i < nR; i++) objs.push(null);
    const at = (s, o) => { const i = ((Math.floor(s / step) % nR) + nR) % nR; (objs[i] || (objs[i] = [])).push(o); };
    for (let i = 0; i < nR; i += 12) at(i * step, { type: 'pylon', s: i * step });
    for (const p of T.pads) at(p.s, { type: 'pad', p });
    for (const k of T.kickers) at(k.s, { type: 'kicker', k });
    at(0, { type: 'line' });
    // the apex of every berm: a band on the wood and three chevrons leading into it
    for (const a of T.apex) {
      at(a.s - Sim.BAND, { type: 'apex', a });
      for (let c = 0; c < 3; c++) at(a.s - 28 + c * 7, { type: 'chev', a, s: a.s - 28 + c * 7, c });
    }
    // the landmark of the circuit, then arches and lamps wherever nothing else stands or flies
    const busy = [];
    const span = (s0, s1) => busy.push([s0, s1]), clear = s => busy.every(b => { const d = Sim.ahead(T, s, b[0]); return d > Sim.ahead(T, b[1], b[0]); });
    span(T.L - 24, 24);
    for (const k of T.kickers) span(k.s - 16, k.s + 110);
    if (T.landmark === 'tunnel') {
      const s0 = 432, n = 12; span(s0 - 10, s0 + n * 8 + 10);
      for (let i = 0; i <= n; i++) at(s0 + i * 8, { type: 'truss', s: s0 + i * 8, last: i === n, i });
    } else if (T.landmark === 'gates') {
      const s0 = 690, n = 6; span(s0 - 14, s0 + n * 22 + 14);
      for (let i = 0; i <= n; i++) at(s0 + i * 22, { type: 'gate', s: s0 + i * 22, i });
    } else if (T.landmark === 'lighthouse') {
      let hp = T.apex[0]; for (const a of T.apex) if (!a.dip && a.r < hp.r) hp = a;       // it stands outside the tightest hairpin
      at(hp.s, { type: 'tower', s: hp.s, side: -hp.side });
    }
    for (let s = 56; s < T.L - 30; s += 80) if (clear(s)) { at(s, { type: 'arch', s }); span(s - 6, s + 6); }
    for (let i = 6, n = 0; i < nR - 3; i += 20, n++) if (clear(i * step)) at(i * step, { type: 'lamp', s: i * step, side: n % 2 ? 1 : -1 });
    at(T.L - PIER.s0 - 1, { type: 'pier' });
    return (T.geo = { nR, step, pts, cs: new Float32Array(nR * NP * 3), stamp: new Int32Array(nR), minZ: new Float32Array(nR), maxZ: new Float32Array(nR), frame: 1, objs });
  }
  function rib(cam, G, i) {
    if (G.stamp[i] === G.frame) return;
    G.stamp[i] = G.frame;
    const p = G.pts, c = G.cs; let o = i * NP * 3, lo = 1e9, hi = -1e9;
    for (let j = 0; j < NP; j++, o += 3) {
      const dx = p[o] - cam.px, dy = p[o + 1] - cam.py, dz = p[o + 2] - cam.pz;
      const z = dx * cam.fx + dy * cam.fy + dz * cam.fz;
      c[o] = dx * cam.rx + dy * cam.ry + dz * cam.rz; c[o + 1] = dx * cam.ux + dy * cam.uy + dz * cam.uz; c[o + 2] = z;
      if (z < lo) lo = z; if (z > hi) hi = z;
    }
    G.minZ[i] = lo; G.maxZ[i] = hi;
  }
  function pc(G, i, j) { const o = (i * NP + j) * 3, c = G.cs, b = bn * 3; BUF[b] = c[o]; BUF[b + 1] = c[o + 1]; BUF[b + 2] = c[o + 2]; bn++; }

  const P1 = {}, P2 = {}, P3 = {}, P4 = {};
  // Beyond the rail the bank does not go on rising: what stands out there is level with the foot of the rail.
  const outH = (x, h) => Math.abs(x) > HW ? h + Sim.bankY(HW) - Sim.bankY(x) : h;
  const PIER = { s0: 12, s1: 5.5, x0: HW + 0.9, x1: HW + 4.4, h: 2.0 };       // the photographer's deck: metres before the line, outside the left rail, above the rail's foot
  function wp(cam, T, s, x, h) { Sim.point(T, s, x, outH(x, h), P1); put(cam, P1.x, P1.y, P1.z); }

  function drawObject(g, cam, T, o, env) {
    if (o.type === 'pylon') {
      g.strokeStyle = '#070a1e';
      for (const x of [-4.4, 4.4]) {
        Sim.point(T, o.s, x, -1.2, P1); put(cam, P1.x, P1.y, P1.z); put(cam, P1.x, 0, P1.z);
        if (cam.project(P1.x, P1.y, P1.z, P2)) { g.lineWidth = Math.max(1, 0.5 * P2.k); if (trace(g, cam, false)) g.stroke(); } else bn = 0;
      }
    } else if (o.type === 'lamp') {
      const side = o.side;
      Sim.point(T, o.s, side * (HW + 0.2), 0.3, P1); Sim.point(T, o.s, side * (HW + 0.2), 5.2, P2); Sim.point(T, o.s, side * (HW - 1.5), 5.0, P3);
      put(cam, P1.x, P1.y, P1.z); put(cam, P2.x, P2.y, P2.z); put(cam, P3.x, P3.y, P3.z);
      if (cam.project(P2.x, P2.y, P2.z, P4)) {
        g.strokeStyle = '#080b1e'; g.lineWidth = Math.max(1, 0.14 * P4.k); g.lineJoin = 'round';
        if (trace(g, cam, false)) g.stroke();
        if (cam.project(P3.x, P3.y, P3.z, P4)) { g.globalCompositeOperation = 'lighter'; halo(g, P4.x, P4.y, 2.6 * P4.k, '#ffb46a', 0.8); g.globalCompositeOperation = 'source-over'; }
      } else bn = 0;
    } else if (o.type === 'pad') {
      const p = o.p, hw = p.w / 2, n = 4;
      for (let i = 0; i <= n; i++) wp(cam, T, p.s + p.len * i / n, p.x - hw, 0.03);
      for (let i = n; i >= 0; i--) wp(cam, T, p.s + p.len * i / n, p.x + hw, 0.03);
      if (trace(g, cam, true)) { g.fillStyle = 'rgba(255,170,60,.16)'; g.fill(); g.strokeStyle = 'rgba(255,190,90,.75)'; g.lineWidth = 1.5; g.stroke(); }
      g.globalCompositeOperation = 'lighter'; g.lineJoin = 'miter';
      const ph = (env.wall * 2.2) % 1;
      for (let i = 0; i < 4; i++) {
        const s = p.s + (i + ph) * p.len / 4, a = Math.sin(Math.PI * (i + ph) / 4);
        if (s + 1.4 > p.s + p.len) continue;
        wp(cam, T, s, p.x - hw * 0.72, 0.04); wp(cam, T, s + 1.4, p.x, 0.04); wp(cam, T, s, p.x + hw * 0.72, 0.04);
        Sim.point(T, s, p.x, 0, P2);
        if (cam.project(P2.x, P2.y, P2.z, P3) && trace(g, cam, false)) {
          g.strokeStyle = 'rgba(255,196,96,' + (0.35 + 0.6 * a).toFixed(2) + ')'; g.lineWidth = Math.max(1.2, 0.2 * P3.k); g.stroke();
          g.strokeStyle = 'rgba(255,150,60,' + (0.16 * a).toFixed(2) + ')'; g.lineWidth = Math.max(3, 0.7 * P3.k); g.stroke();
        } else bn = 0;
      }
      g.globalCompositeOperation = 'source-over';
    } else if (o.type === 'kicker') {
      const k = o.k, hw = k.w / 2, e = k.s + k.len, top = Sim.KICK_H;
      for (const side of [-1, 1]) {                                   // cheeks
        wp(cam, T, k.s, k.x + side * hw, 0); wp(cam, T, e, k.x + side * hw, top); wp(cam, T, e, k.x + side * hw, 0);
        if (trace(g, cam, true)) { g.fillStyle = '#0a0e28'; g.fill(); }
      }
      wp(cam, T, k.s, k.x - hw, 0.02); wp(cam, T, e, k.x - hw, top); wp(cam, T, e, k.x + hw, top); wp(cam, T, k.s, k.x + hw, 0.02);
      if (trace(g, cam, true)) { g.fillStyle = '#16204e'; g.fill(); }
      g.globalCompositeOperation = 'lighter';
      Sim.point(T, k.s + 3, k.x, 0.4, P2);
      const vis = cam.project(P2.x, P2.y, P2.z, P3), kk = vis ? P3.k : 0;
      wp(cam, T, k.s, k.x - hw, 0.03); wp(cam, T, e, k.x - hw, top); wp(cam, T, e, k.x + hw, top); wp(cam, T, k.s, k.x + hw, 0.03);
      if (vis && trace(g, cam, false)) {
        g.strokeStyle = '#3df0d0'; g.lineWidth = Math.max(1.4, 0.12 * kk); g.lineJoin = 'round'; g.stroke();
        g.strokeStyle = 'rgba(61,240,208,.2)'; g.lineWidth = Math.max(4, 0.6 * kk); g.stroke();
      } else bn = 0;
      const ph = (env.wall * 1.6) % 1;
      for (let i = 0; i < 3; i++) {
        const u = (i + ph) / 3, s = k.s + u * (k.len - 1.2), h0 = top * (s - k.s) / k.len, h1 = top * (s + 1.2 - k.s) / k.len;
        wp(cam, T, s, k.x - hw * 0.6, h0 + 0.04); wp(cam, T, s + 1.2, k.x, h1 + 0.04); wp(cam, T, s, k.x + hw * 0.6, h0 + 0.04);
        if (vis && trace(g, cam, false)) { g.strokeStyle = 'rgba(160,255,236,' + (0.3 + 0.6 * u).toFixed(2) + ')'; g.lineWidth = Math.max(1.2, 0.16 * kk); g.stroke(); } else bn = 0;
      }
      g.globalCompositeOperation = 'source-over';
    } else if (o.type === 'apex' || o.type === 'chev') {
      // the band glows for the berm ahead of Juno and answers with the grade she got
      const a = o.a, ap = env.ap, mine = ap && ap.id === a.id, done = ap && ap.lastId === a.id && ap.age < 0.9;
      let col = '207,217,255', al = 0.5;
      if (done) { const f = 1 - ap.age / 0.9; col = ap.grade === 'perfect' ? '255,246,214' : ap.grade === 'good' ? '61,240,208' : '255,90,80'; al = ap.grade === 'miss' || ap.grade === 'auto' ? 0.25 + 0.3 * f : 0.5 + 0.5 * f; }
      else if (mine) { col = ap.armed ? '255,196,96' : '232,236,255'; al = 0.62 + 0.38 * ap.cue; }
      const w = WF + 1.4;
      if (o.type === 'apex') {
        const s0 = a.s - Sim.BAND, s1 = a.s + Sim.BAND, xs = [-w, -WF, 0, WF, w];
        for (let i = 0; i < 5; i++) wp(cam, T, s0, xs[i], 0.03);
        for (let i = 4; i >= 0; i--) wp(cam, T, s1, xs[i], 0.03);
        Sim.point(T, a.s, 0, 0, P2);
        const vis = cam.project(P2.x, P2.y, P2.z, P3), kk = vis ? P3.k : 0;
        if (vis && trace(g, cam, true)) {
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = 'rgba(' + col + ',' + (0.13 * al + (done && ap.grade === 'perfect' ? 0.3 * (1 - ap.age / 0.9) : 0)).toFixed(3) + ')'; g.fill();
          g.strokeStyle = 'rgba(' + col + ',' + (0.8 * al).toFixed(3) + ')'; g.lineWidth = clamp(0.07 * kk, 1, 5); g.lineJoin = 'round'; g.stroke();
          for (let i = 0; i < 5; i++) wp(cam, T, a.s, xs[i], 0.035);
          if (trace(g, cam, false)) { g.strokeStyle = 'rgba(' + col + ',' + al.toFixed(3) + ')'; g.lineWidth = clamp(0.16 * kk, 1.4, 9); g.stroke(); g.strokeStyle = 'rgba(' + col + ',' + (0.2 * al).toFixed(3) + ')'; g.lineWidth = clamp(0.7 * kk, 4, 40); g.stroke(); }
          g.globalCompositeOperation = 'source-over';
        } else bn = 0;
      } else {
        wp(cam, T, o.s, -2.6, 0.03); wp(cam, T, o.s + 2.4, 0, 0.03); wp(cam, T, o.s, 2.6, 0.03);
        Sim.point(T, o.s, 0, 0, P2);
        if (cam.project(P2.x, P2.y, P2.z, P3) && P3.z < 170 && trace(g, cam, false)) {
          const lit = mine ? 0.45 + 0.55 * Math.max(0, Math.sin(env.wall * 9 - o.c * 1.4)) : 0.5;
          g.globalCompositeOperation = 'lighter'; g.lineJoin = 'miter'; g.lineCap = 'butt';
          g.strokeStyle = 'rgba(' + col + ',' + (0.75 * al * lit).toFixed(3) + ')'; g.lineWidth = clamp(0.2 * P3.k, 1.2, 12); g.stroke();
          g.globalCompositeOperation = 'source-over';
        } else bn = 0;
      }
    } else if (o.type === 'arch') {
      const out = HW + 0.55, pts = [[-out, 0.3], [-out, 6.6], [-out + 1.3, 8.3], [-out / 2, 9.1], [0, 9.3], [out / 2, 9.1], [out - 1.3, 8.3], [out, 6.6], [out, 0.3]];
      Sim.point(T, o.s, 0, 9.3, P2);
      if (!cam.project(P2.x, P2.y, P2.z, P3) || P3.z > 190) return;
      const kk = P3.k;
      for (const q of pts) wp(cam, T, o.s, q[0], q[1]);
      if (trace(g, cam, false)) { g.strokeStyle = '#080b20'; g.lineWidth = Math.max(1.6, 0.36 * kk); g.lineJoin = 'round'; g.lineCap = 'butt'; g.stroke(); }
      g.globalCompositeOperation = 'lighter';
      for (let h = 0; h < 2; h++) {
        for (let i = h ? 4 : 1; i <= (h ? 7 : 4); i++) wp(cam, T, o.s, pts[i][0], pts[i][1]);
        if (trace(g, cam, false)) { g.strokeStyle = h ? T.right : T.left; g.lineWidth = clamp(0.1 * kk, 1.2, 7); g.stroke(); g.globalAlpha = 0.16; g.lineWidth = clamp(0.7 * kk, 3, 40); g.stroke(); g.globalAlpha = 1; }
      }
      g.globalCompositeOperation = 'source-over';
    } else if (o.type === 'truss') {
      // the tunnel: portal frames tied by beams and braces, a neon tube along each top corner
      const out = HW + 0.5, top = 7.4, s0 = o.s, s1 = o.s + 8;
      Sim.point(T, s0, 0, top, P2);
      if (!cam.project(P2.x, P2.y, P2.z, P3) || P3.z > 210) return;
      const kk = P3.k;
      g.strokeStyle = '#070a1c'; g.lineJoin = 'round'; g.lineCap = 'butt';
      wp(cam, T, s0, -out, 0.3); wp(cam, T, s0, -out, top); wp(cam, T, s0, out, top); wp(cam, T, s0, out, 0.3);
      if (trace(g, cam, false)) { g.lineWidth = Math.max(1.4, 0.3 * kk); g.stroke(); }
      if (!o.last) {
        g.lineWidth = Math.max(1, 0.14 * kk);
        for (const sd of [-1, 1]) {
          wp(cam, T, s0, sd * out, 0.3); wp(cam, T, s1, sd * out, top); if (trace(g, cam, false)) g.stroke();
          wp(cam, T, s0, sd * out, top); wp(cam, T, s1, sd * out, top); if (trace(g, cam, false)) g.stroke();
        }
        wp(cam, T, s0, (o.i % 2 ? -1 : 1) * out, top); wp(cam, T, s1, (o.i % 2 ? 1 : -1) * out, top); if (trace(g, cam, false)) g.stroke();
        g.globalCompositeOperation = 'lighter';
        for (const sd of [-1, 1]) {
          wp(cam, T, s0, sd * (out - 0.25), top - 0.25); wp(cam, T, s1, sd * (out - 0.25), top - 0.25);
          if (trace(g, cam, false)) { g.strokeStyle = sd < 0 ? T.left : T.right; g.lineWidth = clamp(0.09 * kk, 1.1, 6); g.stroke(); g.globalAlpha = 0.14; g.lineWidth = clamp(0.8 * kk, 3, 44); g.stroke(); g.globalAlpha = 1; }
        }
        g.globalCompositeOperation = 'source-over';
      }
    } else if (o.type === 'gate') {
      // the gates of the drop: tall frames of light, each a little wider than the one before
      const out = HW + 1.2 + 0.25 * o.i, top = 10.5;
      Sim.point(T, o.s, 0, top, P2);
      if (!cam.project(P2.x, P2.y, P2.z, P3) || P3.z > 260) return;
      const kk = P3.k, col = o.i % 3 === 0 ? '#f4f0df' : o.i % 3 === 1 ? T.left : T.right;
      wp(cam, T, o.s, -out, -0.6); wp(cam, T, o.s, -out, top); wp(cam, T, o.s, out, top); wp(cam, T, o.s, out, -0.6);
      if (trace(g, cam, false)) {
        g.lineJoin = 'miter'; g.lineCap = 'butt';
        g.strokeStyle = '#080b20'; g.lineWidth = Math.max(2, 0.5 * kk); g.stroke();
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = col; g.lineWidth = clamp(0.16 * kk, 1.4, 10); g.stroke();
        g.globalAlpha = 0.13; g.lineWidth = clamp(1.3 * kk, 5, 70); g.stroke(); g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
    } else if (o.type === 'tower') {
      // the lighthouse, close enough to touch: a striped tower on a rock outside the hairpin
      Sim.point(T, o.s, o.side * (HW + 15), outH(HW + 15, 0), P1);
      const bx = P1.x, bz = P1.z, base = 0, top = P1.y + 19;
      if (!cam.project(bx, top, bz, P3) || P3.z > 330) return;
      const kk = P3.k, rx = cam.rx, rz = cam.rz, quad = (y0, w0, y1, w1) => { put(cam, bx - rx * w0, y0, bz - rz * w0); put(cam, bx - rx * w1, y1, bz - rz * w1); put(cam, bx + rx * w1, y1, bz + rz * w1); put(cam, bx + rx * w0, y0, bz + rz * w0); return trace(g, cam, true); };
      if (quad(base, 9, base + 3.2, 6.5)) { g.fillStyle = '#080c22'; g.fill(); }
      const H = top - base - 3.2, wAt = t => 3.3 - 1.4 * t;
      for (let i = 0; i < 6; i++) {
        const t0 = i / 6, t1 = (i + 1) / 6, y0 = base + 3.2 + H * t0, y1 = base + 3.2 + H * t1;
        if (quad(y0, wAt(t0), y1, wAt(t1))) { g.fillStyle = i % 2 ? '#8e2f45' : '#56609a'; g.fill(); }
        // the side away from the moon stays in shadow
        put(cam, bx - rx * wAt(t0) * 0.1, y0, bz - rz * wAt(t0) * 0.1); put(cam, bx - rx * wAt(t1) * 0.1, y1, bz - rz * wAt(t1) * 0.1); put(cam, bx + rx * wAt(t1), y1, bz + rz * wAt(t1)); put(cam, bx + rx * wAt(t0), y0, bz + rz * wAt(t0));
        if (trace(g, cam, true)) { g.fillStyle = 'rgba(6,9,30,.55)'; g.fill(); }
      }
      if (quad(top, 2.5, top + 0.5, 2.5)) { g.fillStyle = '#070a1c'; g.fill(); }
      if (quad(top + 0.5, 1.5, top + 3, 1.5)) { g.fillStyle = '#ffe9b8'; g.fill(); }
      if (quad(top + 3, 2, top + 4.6, 0.1)) { g.fillStyle = '#070a1c'; g.fill(); }
      g.globalCompositeOperation = 'lighter';
      if (cam.project(bx, top + 1.75, bz, P4)) {
        const b = beamAt(env.wall), len = 90 * Math.abs(b.side) * kk, dir = Math.sign(b.side) || 1;
        if (len > 6) {
          const lg = g.createLinearGradient(P4.x, 0, P4.x + dir * len, 0);
          lg.addColorStop(0, 'rgba(255,236,190,.5)'); lg.addColorStop(1, 'rgba(255,230,180,0)');
          g.fillStyle = lg; g.beginPath(); g.moveTo(P4.x, P4.y - 0.5 * kk); g.lineTo(P4.x + dir * len, P4.y - (1 + 9 * b.toward) * kk - 0.07 * len); g.lineTo(P4.x + dir * len, P4.y + (1 + 9 * b.toward) * kk + 0.07 * len); g.lineTo(P4.x, P4.y + 0.5 * kk); g.closePath(); g.fill();
        }
        halo(g, P4.x, P4.y, (5 + 30 * Math.pow(b.toward, 4)) * kk, '#ffdc9a', 0.95);
      }
      g.globalCompositeOperation = 'source-over';
    } else if (o.type === 'pier') {
      // the photographer's deck: a small platform on four posts outside the left rail
      const s0 = T.L - PIER.s0, s1 = T.L - PIER.s1, x0 = -PIER.x0, x1 = -PIER.x1, hd = PIER.h;
      Sim.point(T, (s0 + s1) / 2, x1, outH(x1, hd), P2);
      if (!cam.project(P2.x, P2.y, P2.z, P3) || P3.z > 180) return;
      const kk = P3.k;
      g.strokeStyle = '#060918'; g.lineCap = 'butt'; g.lineWidth = Math.max(1, 0.2 * kk);
      for (const sp of [s0 + 0.4, s1 - 0.4]) for (const xp of [x0 - 0.3, x1 + 0.3]) { Sim.point(T, sp, xp, outH(xp, hd), P1); put(cam, P1.x, P1.y, P1.z); put(cam, P1.x, 0, P1.z); if (trace(g, cam, false)) g.stroke(); }
      wp(cam, T, s0, x0, hd); wp(cam, T, s1, x0, hd); wp(cam, T, s1, x1, hd); wp(cam, T, s0, x1, hd);
      if (trace(g, cam, true)) { g.fillStyle = '#10163a'; g.fill(); g.strokeStyle = 'rgba(150,170,255,.35)'; g.lineWidth = Math.max(1, 0.03 * kk); g.lineJoin = 'round'; g.stroke(); }
      g.strokeStyle = '#070a1c'; g.lineWidth = Math.max(1, 0.08 * kk); g.lineJoin = 'round';
      wp(cam, T, s0, x0, hd); wp(cam, T, s0, x0, hd + 1); wp(cam, T, s0, x1, hd + 1); wp(cam, T, s1, x1, hd + 1); wp(cam, T, s1, x0, hd + 1); wp(cam, T, s1, x0, hd);
      if (trace(g, cam, false)) g.stroke();
      wp(cam, T, s0, x1, hd + 1); wp(cam, T, s0, x1, hd); if (trace(g, cam, false)) g.stroke();
      wp(cam, T, s1, x1, hd + 1); wp(cam, T, s1, x1, hd); if (trace(g, cam, false)) g.stroke();
      Sim.point(T, s1, x1, outH(x1, hd + 1.25), P1);
      if (cam.project(P1.x, P1.y, P1.z, P4)) { g.globalCompositeOperation = 'lighter'; halo(g, P4.x, P4.y, 1.1 * P4.k, '#ffb46a', 0.8); g.globalCompositeOperation = 'source-over'; }
    } else if (o.type === 'line') {
      // the finish: a chequered band on the wood and a gantry with five lamps
      for (let i = 0; i < 12; i++) for (let r = 0; r < 2; r++) {
        if ((i + r) % 2) continue;
        const x0 = -WF + i * (2 * WF / 12), x1 = x0 + 2 * WF / 12, s0 = r * 0.7, s1 = s0 + 0.7;
        wp(cam, T, s0, x0, 0.02); wp(cam, T, s1, x0, 0.02); wp(cam, T, s1, x1, 0.02); wp(cam, T, s0, x1, 0.02);
        if (trace(g, cam, true)) { g.fillStyle = 'rgba(232,236,255,.6)'; g.fill(); }
      }
      const top = 7.2, out = HW + 0.5;
      Sim.point(T, 0, 0, top, P2);
      const vis = cam.project(P2.x, P2.y, P2.z, P3), kk = vis ? P3.k : 0;
      wp(cam, T, 0, -out, 0.3); wp(cam, T, 0, -out, top); wp(cam, T, 0, out, top); wp(cam, T, 0, out, 0.3);
      if (vis && trace(g, cam, false)) {
        g.strokeStyle = '#090c22'; g.lineWidth = Math.max(2, 0.34 * kk); g.lineJoin = 'round'; g.stroke();
        g.globalCompositeOperation = 'lighter';
        wp(cam, T, 0, -out, top + 0.3); wp(cam, T, 0, 0, top + 0.3);
        if (trace(g, cam, false)) { g.strokeStyle = T.left; g.lineWidth = Math.max(1.2, 0.1 * kk); g.stroke(); }
        wp(cam, T, 0, 0, top + 0.3); wp(cam, T, 0, out, top + 0.3);
        if (trace(g, cam, false)) { g.strokeStyle = T.right; g.lineWidth = Math.max(1.2, 0.1 * kk); g.stroke(); }
        for (let i = 0; i < 5; i++) {
          Sim.point(T, 0, (i - 2) * 1.5, top - 0.55, P2);
          if (!cam.project(P2.x, P2.y, P2.z, P4)) continue;
          const lit = env.lamps > i, col = env.lamps > 5 ? '#4affa1' : '#ffb44a';
          if (lit) halo(g, P4.x, P4.y, 1.5 * P4.k, col, 0.95);
          else { g.fillStyle = 'rgba(120,130,170,.5)'; g.beginPath(); g.arc(P4.x, P4.y, Math.max(1, 0.2 * P4.k), 0, 7); g.fill(); }
        }
        g.globalCompositeOperation = 'source-over';
      } else bn = 0;
    }
  }

  /** Draw the circuit for a list of rib pairs [a0, b0, a1, b1, …], farthest first. */
  function drawTrack(g, cam, T, segs, env) {
    const G = geometry(T), near = cam.near;
    G.frame++;
    g.lineCap = 'butt'; g.lineJoin = 'round';
    for (let n = 0; n < segs.length; n += 2) {
      const a = segs[n], b = segs[n + 1];
      rib(cam, G, a); rib(cam, G, b);
      if (G.maxZ[a] < near && G.maxZ[b] < near) continue;
      const zc = Math.max(near, (G.cs[(a * NP + 4) * 3 + 2] + G.cs[(b * NP + 4) * 3 + 2]) / 2), k = cam.f / zc;
      const fog = Math.min(FOGS - 1, Math.floor(zc / (env.reach || 190) * FOGS)), band = (a >> 1) & 1;
      const objs = G.objs;
      for (let i = a; i !== b; i = (i + 1) % G.nR) { const list = objs[i]; if (list) for (const o of list) if (o.type === 'pylon') drawObject(g, cam, T, o, env); }
      // skirts and the wood
      for (let side = 0; side < 2; side++) {
        const e = side ? 8 : 0, sk = side ? 12 : 11;
        pc(G, a, e); pc(G, b, e); pc(G, b, sk); pc(G, a, sk);
        if (trace(g, cam, true)) { g.fillStyle = shade(8, 0, fog); g.fill(); }
      }
      for (let j = 0; j < 8; j++) {
        pc(G, a, j); pc(G, a, j + 1); pc(G, b, j + 1); pc(G, b, j);
        if (trace(g, cam, true)) { const col = shade(j, band, fog); g.fillStyle = col; g.fill(); if (k > 3) { g.strokeStyle = col; g.lineWidth = 0.8; g.stroke(); } }
      }
      // sheet seams, lane edges, a dashed centre
      if (k > 2.2) {
        if ((a & 3) === 0 || (k > 9 && (a & 1) === 0)) { for (let j = 0; j < 9; j++) pc(G, a, j); if (trace(g, cam, false)) { g.strokeStyle = 'rgba(5,7,20,.55)'; g.lineWidth = Math.max(1, 0.05 * k); g.stroke(); } }
        g.strokeStyle = 'rgba(176,194,255,' + (0.34 * (1 - fog / FOGS)).toFixed(3) + ')'; g.lineWidth = Math.max(1, 0.07 * k);
        pc(G, a, 3); pc(G, b, 3); if (trace(g, cam, false)) g.stroke();
        pc(G, a, 5); pc(G, b, 5); if (trace(g, cam, false)) g.stroke();
        if (band) { pc(G, a, 4); pc(G, b, 4); if (trace(g, cam, false)) { g.strokeStyle = 'rgba(255,214,150,' + (0.3 * (1 - fog / FOGS)).toFixed(3) + ')'; g.stroke(); } }
      }
      // the rails: neon tubes in the circuit's two colours
      for (let side = 0; side < 2; side++) {
        const r = side ? 10 : 9, col = side ? T.right : T.left;
        g.strokeStyle = col;
        if (k > 5) { pc(G, a, r); pc(G, b, r); if (trace(g, cam, false)) { g.globalAlpha = 0.16; g.lineWidth = Math.min(46, 1.1 * k); g.stroke(); g.globalAlpha = 1; } }
        pc(G, a, r); pc(G, b, r);
        if (trace(g, cam, false)) { g.lineWidth = clamp(0.13 * k, 1.3, 12); g.stroke(); if (k > 16) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 0.045 * k; g.stroke(); } }
        if ((a & 1) === 0 && k > 4) { pc(G, a, side ? 8 : 0); pc(G, a, r); if (trace(g, cam, false)) { g.strokeStyle = 'rgba(8,11,30,.9)'; g.lineWidth = Math.max(1, 0.07 * k); g.stroke(); } }
      }
      for (let i = a; i !== b; i = (i + 1) % G.nR) { const list = objs[i]; if (list) for (const o of list) if (o.type !== 'pylon') drawObject(g, cam, T, o, env); }
    }
  }

  /** The far side of the circuit: only its two tubes of light, seen across the water. */
  function drawFarRails(g, cam, T, from, count) {
    const G = geometry(T), nR = G.nR, st = 3;
    g.lineCap = 'butt';
    for (let side = 0; side < 2; side++) {
      const r = side ? 10 : 9;
      g.strokeStyle = side ? T.right : T.left; g.lineWidth = 1.4; g.globalAlpha = 0.85;
      g.beginPath();
      let pen = false;
      for (let n = count; n < nR + st; n += st) {
        const i = (from + Math.min(n, nR)) % nR, o = (i * NP + r) * 3, p = G.pts;
        if (cam.project(p[o], p[o + 1], p[o + 2], P1) && P1.z < 900) { if (pen) g.lineTo(P1.x, P1.y); else { g.moveTo(P1.x, P1.y); pen = true; } } else pen = false;
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  /** The tubes of light mirrored in the sea below the circuit. */
  function drawReflections(g, cam, T, time) {
    const G = geometry(T), nR = G.nR, p = G.pts;
    g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
    for (let side = 0; side < 2; side++) {
      const r = side ? 10 : 9;
      g.strokeStyle = side ? T.right : T.left; g.lineWidth = 2.6; g.globalAlpha = 0.11;
      g.beginPath();
      let pen = false;
      for (let n = 0; n <= nR; n += 2) {
        const i = n % nR, o = (i * NP + r) * 3;
        if (cam.project(p[o], -p[o + 1], p[o + 2], P1) && P1.z < 700 && P1.z > 12) {
          const x = P1.x + Math.sin(time * 1.7 + i * 0.9) * Math.min(3, 0.02 * P1.k * 10);
          if (pen) g.lineTo(x, P1.y); else { g.moveTo(x, P1.y); pen = true; }
        } else pen = false;
      }
      g.stroke();
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  /** Rib pairs ahead of rib `from`, farthest first: every rib near the lens, every second and fourth further out. */
  function chaseSegs(T, from, reach) {
    const G = geometry(T), nR = G.nR, offs = [];
    let o = -2;
    while (o * RIB < reach && offs.length < nR) { offs.push(o); o += o * RIB < 56 ? 1 : o * RIB < 150 ? 2 : 4; }
    const segs = [];
    for (let n = offs.length - 2; n >= 0; n--) segs.push(((from + offs[n]) % nR + nR) % nR, ((from + offs[n + 1]) % nR + nR) % nR);
    return { segs, count: offs[offs.length - 1] };
  }
  /** Every rib pair of the circuit, sorted by distance from the lens. */
  function allSegs(T, cam) {
    const G = geometry(T), nR = G.nR, list = [];
    for (let i = 0; i < nR; i++) {
      const o = (i * NP + 4) * 3, d = Math.hypot(G.pts[o] - cam.px, G.pts[o + 1] - cam.py, G.pts[o + 2] - cam.pz);
      list.push([d, i]);
    }
    list.sort((p, q) => q[0] - p[0]);
    const segs = [];
    for (const it of list) segs.push(it[1], (it[1] + 1) % nR);
    return segs;
  }

  // ---- light that stays in the air for a moment ---------------------------------------------------
  function Trail(n) { this.n = n; this.p = new Float32Array(n * 3); this.head = 0; this.count = 0; }
  Trail.prototype.push = function (x, y, z) {
    const o = this.head * 3; this.p[o] = x; this.p[o + 1] = y; this.p[o + 2] = z;
    this.head = (this.head + 1) % this.n; if (this.count < this.n) this.count++;
  };
  Trail.prototype.clear = function () { this.count = 0; this.head = 0; };
  /** Newest light first, fading toward the tail. Width in metres. */
  Trail.prototype.draw = function (g, cam, col, wM, alpha, wide) {
    const cnt = this.count; if (cnt < 2) return;
    const BANDS = 6, per = Math.ceil((cnt - 1) / BANDS), p = this.p, n = this.n;
    g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
    let idx = 0;
    for (let b = 0; b < BANDS && idx < cnt - 1; b++) {
      const fade = 1 - b / BANDS; let pen = false, kk = 0;
      g.beginPath();
      for (let m = 0; m <= per && idx + m < cnt; m++) {
        const o = ((this.head - 1 - idx - m) % n + n) % n * 3;
        if (cam.project(p[o], p[o + 1], p[o + 2], P1) && P1.z > 2.2) { if (pen) g.lineTo(P1.x, P1.y); else { g.moveTo(P1.x, P1.y); pen = true; } if (!kk) kk = P1.k; }
        else pen = false;
      }
      idx += per;
      if (!kk) continue;
      g.globalAlpha = alpha * fade * fade; g.lineWidth = clamp(wM * kk, 1, 9); g.stroke();
      if (wide && kk > 6) { g.globalAlpha = alpha * fade * fade * 0.16; g.lineWidth = clamp(wM * kk * wide, 3, 34); g.stroke(); }
    }
    g.globalAlpha = 1;
  };

  /** The line of an earlier lap, left on the wood as a faint trace. */
  function Trace(T) { const G = geometry(T); this.nR = G.nR; this.step = G.step; this.x = [0, 1, 2].map(() => new Float32Array(G.nR).fill(NaN)); this.gel = [0, 1, 2].map(() => new Uint8Array(G.nR)); this.gels = GELS; }
  Trace.prototype.mark = function (lap, s, x, gel) { const i = Math.floor(s / this.step) % this.nR, k = ((lap % 3) + 3) % 3; this.x[k][i] = x; this.gel[k][i] = gel; };
  Trace.prototype.wipe = function (lap) { this.x[((lap % 3) + 3) % 3].fill(NaN); };
  /** Mark the stretch around an apex with the grade it got: 250 = Perfect, 251 = missed. */
  Trace.prototype.tint = function (lap, s, half, code) { const k = ((lap % 3) + 3) % 3, n = Math.ceil(half / this.step); for (let d = -n; d <= n; d++) this.gel[k][((Math.floor(s / this.step) + d) % this.nR + this.nR) % this.nR] = code; };
  Trace.prototype.draw = function (g, cam, T, from, count, alpha) {
    g.lineCap = 'butt';
    for (let k = 0; k < 3; k++) {
      const xs = this.x[k], gl = this.gel[k];
      for (let n = 0; n < count; n++) {
        const i = (from + n) % this.nR, j = (i + 1) % this.nR;
        if (xs[i] !== xs[i] || xs[j] !== xs[j]) continue;
        Sim.point(T, i * this.step, xs[i], 0.03, P2); Sim.point(T, j * this.step, xs[j], 0.03, P3);
        put(cam, P2.x, P2.y, P2.z); put(cam, P3.x, P3.y, P3.z);
        if (!cam.project(P2.x, P2.y, P2.z, P4)) { if (!cam.project(P3.x, P3.y, P3.z, P4)) { bn = 0; continue; } }
        if (trace(g, cam, false)) { const c = gl[i]; g.strokeStyle = c === 250 ? '#fff6dc' : c === 251 ? '#ff5a50' : this.gels[c % this.gels.length].wheelA; g.globalAlpha = c === 250 ? alpha * 2.2 : c === 251 ? alpha * 0.8 : alpha; g.lineWidth = clamp((c === 250 ? 0.2 : 0.1) * P4.k, 1, c === 250 ? 9 : 5); g.stroke(); }
      }
    }
    g.globalAlpha = 1;
  };

  // ---- the tripod: what the open shutter gathers --------------------------------------------------
  function Stage() {
    this.exposure = canvas(W, H); this.glow = canvas(W / 4, H / 4);
    this.xg = this.exposure.getContext('2d'); this.gg = this.glow.getContext('2d');
    this.gg.setTransform(0.25, 0, 0, 0.25, 0, 0);
    this.cam = new Camera(); this.cam.cx = W / 2; this.cam.cy = H * 0.5; this.cam.near = 1.5;
    this.spot = { x: 0, y: 0, z: 0 };
  }
  /** Open the shutter over a circuit: the tripod stands outside the last metres before the line. */
  Stage.prototype.open = function (T) {
    this.xg.clearRect(0, 0, W, H); this.gg.clearRect(0, 0, W, H);
    const x = -(PIER.x0 + PIER.x1) / 2, cam = this.cam, at = Sim.point(T, T.L - (PIER.s0 + PIER.s1) / 2, x, outH(x, PIER.h), {}), line = Sim.point(T, 1, 0, 0, {});
    this.spot.x = at.x; this.spot.y = at.y; this.spot.z = at.z;
    const px = at.x, py = at.y + 1.9, pz = at.z;
    const tx = mix(line.x, T.box.cx, 0.5), tz = mix(line.z, T.box.cz, 0.5);
    cam.f = 1000; cam.look(px, py, pz, tx, at.y + 0.6, tz, 0);
    // widen or tighten the lens until the circuit in front of it sits in the frame
    let need = 0;
    for (let i = 0; i < T.n; i += 4) {
      const dx = T.X[i] - px, dz = T.Z[i] - pz, dy = T.Y[i] - py;
      const zc = dx * cam.fx + dy * cam.fy + dz * cam.fz, xc = dx * cam.rx + dy * cam.ry + dz * cam.rz;
      if (zc > 8) need = Math.max(need, Math.abs(xc / zc));
    }
    cam.f = clamp(W * 0.48 / (need || 1), 860, 1500);
    cam.cy = H * 0.5;
  };
  /** One stroke of light between two points of the world. */
  Stage.prototype.light = function (x0, y0, z0, x1, y1, z1, col, wM, alpha, haloM, haloAlpha) {
    const cam = this.cam;
    if (!cam.project(x0, y0, z0, P1) || !cam.project(x1, y1, z1, P2)) return;
    if ((P1.x < -200 && P2.x < -200) || (P1.x > W + 200 && P2.x > W + 200) || (P1.y > H + 200 && P2.y > H + 200)) return;
    const d = Math.hypot(P2.x - P1.x, P2.y - P1.y);
    if (d < 0.02 || d > 150) return;                 // a tick never carries a light further than this
    const k = (P1.k + P2.k) / 2, xg = this.xg, gg = this.gg;
    // short strokes at a distance would pile up: light per pixel stays what the speed makes of it
    const w = clamp(wM * k, 0.9, 16), a = alpha * Math.min(1, d / 1.2) * Math.min(1, wM * k / 0.9 + 0.1);
    xg.globalCompositeOperation = 'lighter'; xg.lineCap = 'butt'; xg.strokeStyle = col; xg.globalAlpha = a; xg.lineWidth = w;
    xg.beginPath(); xg.moveTo(P1.x, P1.y); xg.lineTo(P2.x, P2.y); xg.stroke();
    if (!haloM || haloM * k < 3) return;
    const hw = clamp(haloM * k, 4, 90);
    gg.globalCompositeOperation = 'screen'; gg.lineCap = 'round'; gg.strokeStyle = col; gg.globalAlpha = haloAlpha * Math.min(1, d / hw); gg.lineWidth = hw;
    gg.beginPath(); gg.moveTo(P1.x, P1.y); gg.lineTo(P2.x, P2.y); gg.stroke();
  };
  Stage.prototype.flare = function (x, y, z, col, rM, alpha) {
    const cam = this.cam;
    if (!cam.project(x, y, z, P1)) return;
    const gg = this.gg, r = clamp(rM * P1.k, 6, 260);
    gg.globalCompositeOperation = 'lighter'; gg.globalAlpha = alpha;
    const rg = gg.createRadialGradient(P1.x, P1.y, 0, P1.x, P1.y, r);
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
    gg.fillStyle = rg; gg.fillRect(P1.x - r, P1.y - r, r * 2, r * 2); gg.globalAlpha = 1;
  };
  /** A four-pointed star burnt into the exposure: the mark of a Perfect pump. */
  Stage.prototype.star = function (x, y, z, col, sizeM) {
    const cam = this.cam;
    if (!cam.project(x, y, z, P1) || P1.x < -60 || P1.x > W + 60 || P1.y < -60 || P1.y > H + 60) return false;
    const xg = this.xg, r = clamp(sizeM * P1.k, 16, 130);
    xg.save(); xg.globalCompositeOperation = 'lighter'; xg.translate(P1.x, P1.y);
    const rg = xg.createRadialGradient(0, 0, 0, 0, 0, r * 0.5);
    rg.addColorStop(0, 'rgba(255,250,235,.9)'); rg.addColorStop(0.3, col + '88'); rg.addColorStop(1, col + '00');
    xg.fillStyle = rg; xg.fillRect(-r, -r, 2 * r, 2 * r);
    xg.fillStyle = 'rgba(255,248,230,.85)';
    for (let i = 0; i < 4; i++) { xg.rotate(Math.PI / 2); xg.beginPath(); xg.moveTo(0, -r * 0.06); xg.lineTo(i % 2 ? r * 0.62 : r, 0); xg.lineTo(0, r * 0.06); xg.closePath(); xg.fill(); }
    xg.restore();
    this.flare(x, y, z, col, sizeM * 1.6, 0.35);
    return true;
  };
  /** Share of exposure pixels that received light, sampled on a coarse grid. */
  Stage.prototype.lit = function () {
    const d = this.xg.getImageData(0, 0, W, H).data; let n = 0, m = 0;
    for (let i = 0; i < d.length; i += 4 * 37) { m++; if (d[i] + d[i + 1] + d[i + 2] > 24) n++; }
    return n / m;
  };

  /** Trace a polygon or polyline given as [s, x, h] triples on the circuit. Returns false if it is behind the lens. */
  function path(g, cam, T, pts, closed) {
    for (let i = 0; i < pts.length; i += 3) wp(cam, T, pts[i], pts[i + 1], pts[i + 2]);
    return trace(g, cam, closed);
  }

  function acornMark(g, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = col;
    g.beginPath(); g.moveTo(-34, -6); g.bezierCurveTo(-34, 50, -8, 78, 0, 84); g.bezierCurveTo(8, 78, 34, 50, 34, -6); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-42, -12); g.bezierCurveTo(-40, -52, 40, -52, 42, -12); g.closePath(); g.fill();
    g.fillRect(-4, -66, 8, 20);
    g.restore();
  }
  /** A glowing acorn. k is pixels per metre at its place. */
  function drawAcorn(g, x, y, k, col, time) {
    const s = 0.5 * k, bob = Math.sin(time * 2.3 + x * 0.01) * 0.08 * k;
    g.globalCompositeOperation = 'lighter'; halo(g, x, y + bob, s * 3.4, col, 0.75); g.globalCompositeOperation = 'source-over';
    if (s < 2.5) return;
    acornMark(g, x, y + bob - s * 0.1, s * 1.15, '#fff6e2');
    g.save(); g.globalAlpha = 0.55; acornMark(g, x, y + bob - s * 0.1, s * 1.15, col); g.restore();
  }

  /** The rabbit from the Surf Bar behind the camera, as a silhouette standing at the tripod. */
  function photographer(g, x, y, k) {
    g.save(); g.translate(x, y); g.scale(k / 100, k / 100);
    g.strokeStyle = '#020409'; g.fillStyle = '#020409'; g.lineCap = 'round'; g.lineJoin = 'round';
    g.lineWidth = 5; g.beginPath(); g.moveTo(0, -104); g.lineTo(-38, 10); g.moveTo(0, -104); g.lineTo(30, 10); g.moveTo(0, -104); g.lineTo(-4, 6); g.stroke();
    g.save(); g.translate(0, -112); g.rotate(-0.16); g.fillRect(-28, -18, 54, 32); g.fillRect(-8, -27, 22, 10); g.fillRect(-62, -12, 36, 22); g.fillRect(-70, -15, 10, 28); g.restore();
    g.beginPath(); g.ellipse(78, -38, 36, 52, 0.12, 0, 7); g.fill();
    g.beginPath(); g.ellipse(62, -112, 27, 25, -0.2, 0, 7); g.fill();
    g.beginPath(); g.ellipse(40, -106, 13, 10, -0.3, 0, 7); g.fill();
    g.save(); g.translate(64, -132); g.rotate(-0.22); g.beginPath(); g.ellipse(0, -36, 9, 40, 0, 0, 7); g.fill(); g.restore();
    g.save(); g.translate(82, -128); g.rotate(0.62); g.beginPath(); g.ellipse(0, -32, 9, 36, 0, 0, 7); g.fill(); g.restore();
    g.lineWidth = 11; g.beginPath(); g.moveTo(62, -74); g.quadraticCurveTo(34, -78, 20, -100); g.stroke();
    g.beginPath(); g.ellipse(112, 6, 26, 12, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(60, 8, 24, 10, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(116, -20, 13, 0, 7); g.fill();
    g.strokeStyle = 'rgba(170,195,255,.6)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(62, -112, 27, 25, -0.2, 3.3, 4.9); g.stroke();
    g.beginPath(); g.ellipse(78, -38, 36, 52, 0.12, 3.5, 4.7); g.stroke();
    g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(18, -128, 4, 0, 7); g.fill();
    g.restore();
  }

  function drawVignette(g, w, h, strength) {
    const v = g.createRadialGradient(w / 2, h * 0.46, h * 0.42, w / 2, h * 0.5, Math.max(w, h) * 0.74);
    v.addColorStop(0, 'rgba(0,0,8,0)'); v.addColorStop(1, 'rgba(0,0,8,' + strength + ')');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
  }

  root.FlashScene = {
    W, H, GELS, TRAILS, RIVAL_LIGHTS, BEAM_PERIOD, STAR_RATE,
    canvas, Camera, Stage, Trail, Trace, geometry, chaseSegs, allSegs, drawSky, drawTrack, drawFarRails, drawReflections, drawAcorn, photographer, drawVignette, halo, path,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
