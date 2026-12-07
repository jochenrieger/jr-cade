/* Acorn Overdrive · Neon Apex – Juno and her rivals, seen from behind.
   The rig turns a racer's state into joints in the plane across the track (metres, x to the right, y up,
   origin between the wheels). The tail is a chain that follows its rest shape with lag. Nothing here feeds
   back into the simulation. */
(function (root) {
  'use strict';
  const Sim = root.ApexSim;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);

  const BUSHY = [0.06, 0.15, 0.22, 0.25, 0.23, 0.15, 0.03];
  const LOOKS = {
    squirrel: {
      ears: 'tuft', tail: { seg: 0.2, w: BUSHY },
      pal: { fur: '#b3542d', furDark: '#823a21', cream: '#dbc8aa', jersey: '#c03030', stripe: '#eadfcd', shorts: '#1c2450', pad: '#11162e', helmet: '#c62e2c', helmetStripe: '#efe7d7', boot: '#d6cab4', tail: '#b3542d', tailIn: '#d67a3c' },
      flash: { fur: '#cf5a2b', furDark: '#a3421f', cream: '#f7e3c2', jersey: '#d8352f', stripe: '#f7ecd9', shorts: '#1d2547', pad: '#1a2040', helmet: '#dc312c', helmetStripe: '#f8f0e0', boot: '#f2e4c8', tail: '#cf5a2b', tailIn: '#ee8a42' },
    },
    raccoon: {
      ears: 'round', tail: { seg: 0.19, w: BUSHY.map(v => v * 0.85), rings: '#2c2f3e' },
      pal: { fur: '#858c9c', furDark: '#5b6172', cream: '#cdd0da', jersey: '#6d41ba', stripe: '#dccdff', shorts: '#1a1a2e', pad: '#12121f', helmet: '#8c5de2', helmetStripe: '#eadfff', boot: '#c2c6d2', tail: '#858c9c', tailIn: '#a3a9b8' },
    },
    fox: {
      ears: 'point', tail: { seg: 0.2, w: BUSHY.map(v => v * 0.95), tip: '#ffffff' },
      pal: { fur: '#d5dce6', furDark: '#a7b2c4', cream: '#ffffff', jersey: '#2f80ba', stripe: '#d8f2ff', shorts: '#16223a', pad: '#101a2c', helmet: '#3aa2de', helmetStripe: '#e9f8ff', boot: '#e6eaf1', tail: '#d5dce6', tailIn: '#f1f5fa' },
    },
    otter: {
      ears: 'round', tail: { seg: 0.15, w: [0.1, 0.12, 0.115, 0.1, 0.08, 0.05, 0.02] },
      pal: { fur: '#74513a', furDark: '#4e3727', cream: '#bb9d7f', jersey: '#1f9370', stripe: '#cbf7e2', shorts: '#14242a', pad: '#0e191d', helmet: '#27b787', helmetStripe: '#d7ffeb', boot: '#cbbfab', tail: '#74513a', tailIn: '#8a6349' },
    },
    cat: {
      ears: 'point', tail: { seg: 0.2, w: [0.04, 0.045, 0.045, 0.045, 0.04, 0.04, 0.03] },
      pal: { fur: '#4a4a56', furDark: '#30303a', cream: '#9090a0', jersey: '#cfa91f', stripe: '#fff3b4', shorts: '#1a1a22', pad: '#101016', helmet: '#e6bf2b', helmetStripe: '#fff8cf', boot: '#cdcdd6', tail: '#4a4a56', tailIn: '#5c5c6a' },
    },
    hedgehog: {
      ears: 'round', tail: null, spikes: '#6e5238',
      pal: { fur: '#bd9e7b', furDark: '#8a6c4c', cream: '#e5d1b4', jersey: '#bc4c3b', stripe: '#ffd8ca', shorts: '#2a1d1a', pad: '#1a1210', helmet: '#d95c45', helmetStripe: '#ffe5dc', boot: '#d1c4b0', tail: '#6e5238', tailIn: '#8a6c4c' },
    },
  };

  const NODES = 7;
  const REST = [6, 20, 44, 70, 94, 112], REST_TUCK = [0, 10, 26, 44, 60, 74], REST_AIR = [30, 46, 64, 80, 94, 104], REST_RUDDER = [-8, -2, 6, 14, 22, 30];
  const STIFF = [0.6, 0.46, 0.34, 0.26, 0.2, 0.17];

  function ik(ax, ay, bx, by, l1, l2, bend, out) {
    let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
    d = Math.max(0.02, Math.min(l1 + l2 - 0.002, d));
    const base = Math.atan2(dy, dx), a = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    out.x = ax + Math.cos(base + bend * a) * l1; out.y = ay + Math.sin(base + bend * a) * l1;
    return out;
  }

  function Rig(kind) {
    this.kind = LOOKS[kind] ? kind : 'squirrel'; this.look = LOOKS[this.kind];
    this.j = { hip: { x: 0, y: 0.7 }, neck: { x: 0, y: 1.1 }, head: { x: 0, y: 1.3 }, anL: {}, anR: {}, knL: {}, knR: {}, shL: {}, shR: {}, elL: {}, elR: {}, haL: {}, haR: {}, c: 0 };
    this.tail = []; for (let i = 0; i < NODES; i++) this.tail.push({ x: 0, y: 0, px: 0, py: 0 });
    this.lights = { wheelA: { x: -0.15, y: 0.05 }, wheelB: { x: 0.15, y: 0.05 }, tail: { x: 0, y: 1 }, lamp: { x: 0, y: 1.5 } };
    this.rot = 0; this.pivot = 0; this.side = 1; this.t = Math.random() * 6; this.ab = 0; this.stride = 0; this.pump = 0; this.spill = 0; this.lastPhi = 0; this.wasBail = false; this.ready = false; this.fan = 0;
  }

  Rig.prototype.step = function (R, dt) {
    const c = R.c, inAir = !!R.air, bail = R.mode === 'bail', j = this.j, speed = R.v;
    this.t += dt;
    if (bail && !this.wasBail) this.spill = Sim.wrap(this.lastPhi) || 1.1;
    this.wasBail = bail;
    if (inAir) this.lastPhi = R.air.phi;
    this.spill *= Math.exp(-3.2 * dt);
    this.pump = Math.max(0, this.pump - dt * 3.2);
    this.ab += ((inAir ? 1 : 0) - this.ab) * Math.min(1, 10 * dt);
    this.stride += ((R.striding && !inAir && speed > 0.5 ? 1 : 0) - this.stride) * Math.min(1, 8 * dt);
    this.fan += ((R.rudder ? 1 : 0) - this.fan) * Math.min(1, 12 * dt);
    const ab = this.ab, h = Sim.hOf(c), whip = inAir && R.air.whipT >= 0 ? R.air.whipT / Sim.WHIP_TIME : 0;

    // the whole figure turns about her wheels on the ground and about her middle in the air
    this.rot = R.lean * 0.55 * (1 - ab) + (inAir ? R.air.phi : R.wob) + this.spill + (bail ? Math.sin(this.t * 13) * 0.12 : 0);
    this.pivot = ab * h;

    const hipY = h - 0.09, sway = Math.sin(this.t * 5.2) * 0.02 * Math.min(1, speed / 6) * (1 - c);
    j.c = c;
    j.hip.x = 0; j.hip.y = hipY;
    j.neck.x = sway; j.neck.y = hipY + lerp(0.40, 0.25, c);          // leaning forward shortens what the camera sees
    j.head.x = sway * 1.5 + R.steer * 0.03; j.head.y = j.neck.y + lerp(0.21, 0.15, c);
    const spread = lerp(lerp(0.15, 0.25, c), lerp(0.12, 0.2, c), ab);
    j.anL.x = -spread; j.anL.y = 0.13 + 0.1 * ab * c; j.anR.x = spread; j.anR.y = 0.13 + 0.1 * ab * c;
    if (this.stride > 0.02) {                                         // strides: the skates push out to the side in turn
      const ph = Math.sin(this.t * 8.5) * this.stride;
      if (ph > 0) { j.anL.x -= 0.2 * ph; j.anL.y += 0.07 * ph; } else { j.anR.x -= 0.2 * ph; j.anR.y -= 0.07 * ph; }
    }
    if (bail) { j.anL.x -= 0.12; j.anR.y += 0.1; }
    ik(-0.09, hipY, j.anL.x, j.anL.y + 0.08, 0.33, 0.33, -1, j.knL);
    ik(0.09, hipY, j.anR.x, j.anR.y + 0.08, 0.33, 0.33, 1, j.knR);
    const shY = j.neck.y - 0.05;
    j.shL.x = j.neck.x - 0.16; j.shL.y = shY; j.shR.x = j.neck.x + 0.16; j.shR.y = shY;
    const swing = Math.sin(this.t * 8.5) * 0.05 * this.stride;
    let lx = lerp(-0.28, -0.05, c), ly = lerp(hipY + 0.05 + swing, hipY + 0.17, c), rx = lerp(0.28, 0.05, c), ry = lerp(hipY + 0.05 - swing, hipY + 0.17, c);
    if (ab > 0.01) {                                                  // arms out in the air, hands to the knees in a tuck
      lx = lerp(lx, lerp(-0.47, -0.2, c), ab); ly = lerp(ly, lerp(shY + 0.07, hipY - 0.02, c), ab);
      rx = lerp(rx, lerp(0.47, 0.2, c), ab); ry = lerp(ry, lerp(shY + 0.07, hipY - 0.02, c), ab);
    }
    if (this.fan > 0.01) { const s = R.steer >= 0 ? 1 : -1, f = this.fan; if (s > 0) { rx = lerp(rx, 0.5, f); ry = lerp(ry, shY - 0.06, f); } else { lx = lerp(lx, -0.5, f); ly = lerp(ly, shY - 0.06, f); } }
    if (whip > 0) { const wv = Math.sin(whip * Math.PI); lx = lerp(lx, -0.3, wv); ly = lerp(ly, shY + 0.3, wv); rx = lerp(rx, 0.3, wv); ry = lerp(ry, shY + 0.3, wv); }
    if (this.pump > 0) { ly += 0.2 * this.pump; ry += 0.2 * this.pump; lx -= 0.1 * this.pump; rx += 0.1 * this.pump; }
    if (bail) { lx = -0.4 + Math.sin(this.t * 17) * 0.06; ly = shY + 0.12; rx = 0.42; ry = shY + 0.1 + Math.cos(this.t * 15) * 0.06; }
    j.haL.x = lx; j.haL.y = ly; j.haR.x = rx; j.haR.y = ry;
    ik(j.shL.x, shY, lx, ly, 0.24, 0.22, -1, j.elL);
    ik(j.shR.x, shY, rx, ry, 0.24, 0.22, 1, j.elR);

    // tail: it swings to the outside of a carve as a counterweight, and to the inside as a rudder
    const want = R.rudder ? (R.steer >= 0 ? 1 : -1) : Math.abs(R.lean) > 0.1 ? -Math.sign(R.lean) : (this.side >= 0 ? 1 : -1);
    this.side += (want - this.side) * Math.min(1, 5 * dt);
    const T = this.tail, tl = this.look.tail, seg = (tl ? tl.seg : 0.12) * (1 - 0.2 * c), turn = whip > 0 ? ease(whip) * 360 * (this.side >= 0 ? 1 : -1) : 0;
    let tx = 0, ty = hipY + 0.02;
    if (!this.ready) for (const n of T) { n.x = n.px = tx; n.y = n.py = ty; }
    T[0].x = tx; T[0].y = ty;
    for (let i = 1; i < NODES; i++) {
      let deg = lerp(lerp(REST[i - 1], REST_TUCK[i - 1], c), REST_AIR[i - 1], ab);
      deg = lerp(deg, REST_RUDDER[i - 1], this.fan);
      deg = 90 + (deg - 90) * this.side - turn + (bail ? 24 * Math.sin(this.t * 9 + i) : 0);
      const a = deg * Math.PI / 180;
      tx += Math.cos(a) * seg; ty += Math.sin(a) * seg;
      const n = T[i], k = STIFF[i - 1] * (whip > 0 ? 1.6 : 1), gx = tx - R.vx * 0.006 * i, gy = ty;
      if (!this.ready) { n.x = n.px = gx; n.y = n.py = gy; continue; }
      const vx = (n.x - n.px) * 0.84, vy = (n.y - n.py) * 0.84;
      n.px = n.x; n.py = n.y;
      n.x += vx + (gx - n.x) * Math.min(1, k); n.y += vy + (gy - n.y) * Math.min(1, k);
      const p = T[i - 1], dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy) || 1e-6;
      n.x = p.x + dx / d * seg; n.y = p.y + dy / d * seg;
    }
    this.ready = true;

    const L = this.lights;
    L.wheelA.x = j.anL.x; L.wheelA.y = j.anL.y - 0.085; L.wheelB.x = j.anR.x; L.wheelB.y = j.anR.y - 0.085;
    if (tl) { L.tail.x = T[NODES - 1].x; L.tail.y = T[NODES - 1].y; } else { L.tail.x = j.neck.x; L.tail.y = j.neck.y - 0.1; }
    L.lamp.x = j.head.x; L.lamp.y = j.head.y + 0.2;
  };

  /** A point of the figure after her lean or roll, still in the plane across the track. */
  Rig.prototype.frame = function (p, out) {
    const c = Math.cos(this.rot), s = Math.sin(this.rot), y = p.y - this.pivot;
    out.x = p.x * c + y * s; out.y = -p.x * s + y * c + this.pivot;
    return out;
  };

  /** A frozen copy of the pose, kept for the flash in the photo. */
  Rig.prototype.snapshot = function () {
    const o = JSON.parse(JSON.stringify({ kind: this.kind, j: this.j, tail: this.tail, lights: this.lights, rot: this.rot, pivot: this.pivot, side: this.side, fan: this.fan }));
    o.look = this.look;
    return o;
  };

  // ---- drawing ---------------------------------------------------------------------------------
  function line(g, pts, w, col) {
    g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.stroke();
  }
  function dot(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  function tri(g, ax, ay, bx, by, cx, cy, col) { g.fillStyle = col; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.closePath(); g.fill(); }

  function tailShape(g, T, tl, pal, fan) {
    const L = [], Rr = [], Wd = tl.w, n = T.length;
    for (let i = 0; i < n; i++) {
      const a = T[Math.max(0, i - 1)], b = T[Math.min(n - 1, i + 1)], w = Wd[i] * (1 + 0.35 * fan);
      let nx = -(b.y - a.y), ny = b.x - a.x; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
      L.push({ x: T[i].x + nx * w, y: T[i].y + ny * w }); Rr.push({ x: T[i].x - nx * w, y: T[i].y - ny * w });
    }
    const tip = T[n - 1], prev = T[n - 2], tx = tip.x + (tip.x - prev.x) * 0.55, ty = tip.y + (tip.y - prev.y) * 0.55;
    function outline(scale) {
      g.beginPath(); g.moveTo(T[0].x, T[0].y);
      for (let i = 0; i < n - 1; i++) {
        const px = lerp(T[i].x, L[i].x, scale), py = lerp(T[i].y, L[i].y, scale), qx = lerp(T[i + 1].x, L[i + 1].x, scale), qy = lerp(T[i + 1].y, L[i + 1].y, scale);
        g.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2);
      }
      g.quadraticCurveTo(lerp(tip.x, L[n - 1].x, scale), lerp(tip.y, L[n - 1].y, scale), tx, ty);
      for (let i = n - 1; i > 0; i--) {
        const px = lerp(T[i].x, Rr[i].x, scale), py = lerp(T[i].y, Rr[i].y, scale), qx = lerp(T[i - 1].x, Rr[i - 1].x, scale), qy = lerp(T[i - 1].y, Rr[i - 1].y, scale);
        g.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2);
      }
      g.closePath();
    }
    outline(1); g.fillStyle = pal.tail; g.fill();
    outline(0.5); g.fillStyle = pal.tailIn; g.fill();
    if (tl.rings) { g.save(); outline(1); g.clip(); for (const i of [2, 4]) line(g, [L[i], Rr[i]], 0.075, tl.rings); dot(g, tx, ty, 0.09, tl.rings); g.restore(); }
    if (tl.tip) { g.save(); outline(1); g.clip(); dot(g, tx, ty, 0.2, tl.tip); g.restore(); }
  }

  function skate(g, an, pal, wheel) {
    g.fillStyle = pal.boot; g.beginPath();
    g.moveTo(an.x - 0.06, an.y - 0.03); g.lineTo(an.x - 0.055, an.y + 0.13); g.quadraticCurveTo(an.x, an.y + 0.16, an.x + 0.055, an.y + 0.13); g.lineTo(an.x + 0.06, an.y - 0.03); g.closePath(); g.fill();
    g.fillStyle = pal.helmet; g.fillRect(an.x - 0.058, an.y + 0.05, 0.116, 0.03);
    g.fillStyle = pal.pad; g.fillRect(an.x - 0.085, an.y - 0.062, 0.17, 0.034);
    dot(g, an.x - 0.062, an.y - 0.085, 0.046, wheel); dot(g, an.x + 0.062, an.y - 0.085, 0.046, wheel);
    dot(g, an.x - 0.062, an.y - 0.085, 0.017, pal.pad); dot(g, an.x + 0.062, an.y - 0.085, 0.017, pal.pad);
  }

  /** Draw a racer from behind. The context must already map metres (y up) to the canvas, origin between the wheels. */
  function draw(g, P, pal, lights) {
    const j = P.j, look = P.look, c = Math.cos(P.rot), s = Math.sin(P.rot);
    g.save();
    g.translate(0, P.pivot); g.transform(c, -s, s, c, 0, 0); g.translate(0, -P.pivot);
    const hx = j.head.x, hy = j.head.y, hipY = j.hip.y, nk = j.neck;
    if (look.spikes) {                                                 // a hedgehog's back
      const cy = (hipY + hy) / 2 + 0.02, ry = (hy - hipY) / 2 + 0.3;
      g.fillStyle = look.spikes; g.beginPath();
      for (let i = 0; i <= 26; i++) { const a = -0.5 + (Math.PI + 1.0) * i / 26, r = i % 2 ? 1 : 0.8; g.lineTo(nk.x + Math.cos(a) * 0.36 * r, cy + Math.sin(a) * ry * r); }
      g.closePath(); g.fill();
    }
    line(g, [j.shL, j.elL, j.haL], 0.085, pal.furDark); dot(g, j.haL.x, j.haL.y, 0.055, pal.furDark);
    line(g, [j.shR, j.elR, j.haR], 0.085, pal.furDark); dot(g, j.haR.x, j.haR.y, 0.055, pal.furDark);
    line(g, [{ x: -0.09, y: hipY }, j.knL, { x: j.anL.x, y: j.anL.y + 0.1 }], 0.13, pal.fur);
    line(g, [{ x: 0.09, y: hipY }, j.knR, { x: j.anR.x, y: j.anR.y + 0.1 }], 0.13, pal.fur);
    dot(g, j.knL.x, j.knL.y, 0.078, pal.pad); dot(g, j.knR.x, j.knR.y, 0.078, pal.pad);
    skate(g, j.anL, pal, lights.wheelA); skate(g, j.anR, pal, lights.wheelB);
    // shorts and jersey with its two stripes
    line(g, [{ x: -0.075, y: hipY + 0.01 }, { x: 0.075, y: hipY + 0.01 }], 0.25, pal.shorts);
    const y0 = hipY + 0.1, y1 = nk.y - 0.02, at = (t, half) => ({ x: lerp(0, nk.x, t) + half * lerp(0.155, 0.2, t), y: lerp(y0, y1, t) });
    g.fillStyle = pal.jersey; g.strokeStyle = pal.jersey; g.lineWidth = 0.07; g.lineJoin = 'round';
    g.beginPath(); let p = at(0, -1); g.moveTo(p.x, p.y); p = at(1, -1); g.lineTo(p.x, p.y); p = at(1, 1); g.lineTo(p.x, p.y); p = at(0, 1); g.lineTo(p.x, p.y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = pal.stripe;
    for (const t of [0.26, 0.58]) {
      const a = at(t, -1), b = at(t + 0.14, -1), d = at(t + 0.14, 1), e = at(t, 1);
      g.beginPath(); g.moveTo(a.x - 0.035, a.y); g.lineTo(b.x - 0.035, b.y); g.lineTo(d.x + 0.035, d.y); g.lineTo(e.x + 0.035, e.y); g.closePath(); g.fill();
    }
    // head: ears, the back of the head, cheeks, helmet
    if (look.ears === 'tuft') {
      tri(g, hx - 0.17, hy + 0.08, hx - 0.2, hy + 0.42, hx - 0.03, hy + 0.2, pal.fur); tri(g, hx + 0.17, hy + 0.08, hx + 0.2, hy + 0.42, hx + 0.03, hy + 0.2, pal.fur);
      tri(g, hx - 0.15, hy + 0.14, hx - 0.185, hy + 0.34, hx - 0.07, hy + 0.2, pal.furDark); tri(g, hx + 0.15, hy + 0.14, hx + 0.185, hy + 0.34, hx + 0.07, hy + 0.2, pal.furDark);
    } else if (look.ears === 'point') {
      tri(g, hx - 0.2, hy + 0.06, hx - 0.19, hy + 0.36, hx - 0.02, hy + 0.2, pal.fur); tri(g, hx + 0.2, hy + 0.06, hx + 0.19, hy + 0.36, hx + 0.02, hy + 0.2, pal.fur);
    } else { dot(g, hx - 0.16, hy + 0.17, 0.075, pal.furDark); dot(g, hx + 0.16, hy + 0.17, 0.075, pal.furDark); }
    dot(g, hx, hy, 0.2, pal.fur);
    dot(g, hx - 0.17, hy - 0.07, 0.075, pal.cream); dot(g, hx + 0.17, hy - 0.07, 0.075, pal.cream);
    g.save(); g.beginPath(); g.rect(hx - 0.3, hy - 0.035, 0.6, 0.32); g.clip();
    dot(g, hx, hy + 0.015, 0.218, pal.helmet);
    g.fillStyle = pal.helmetStripe; g.fillRect(hx - 0.032, hy - 0.04, 0.064, 0.3);
    g.restore();
    g.fillStyle = pal.pad; g.fillRect(hx - 0.2, hy - 0.05, 0.4, 0.03);
    if (look.tail) tailShape(g, P.tail, look.tail, pal, P.fan || 0);
    g.restore();
  }

  root.ApexJuno = { Rig, draw, LOOKS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
