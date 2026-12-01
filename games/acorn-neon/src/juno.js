/* Acorn Overdrive · Neon Trails – Juno's rig and her drawing.
   The rig turns the simulation state into joints in the profile plane (metres, y up). The tail is a chain
   that follows its rest shape with lag, so it paints smooth arcs. Nothing here feeds back into the sim. */
(function (root) {
  'use strict';
  const Sim = root.NeonSim;

  const NIGHT = {
    fur: '#4a2b2a', furDark: '#331d20', cream: '#6a5a60', jersey: '#5a2630', stripe: '#77697a', shorts: '#1b2242',
    pad: '#141a34', helmet: '#6a2430', helmetStripe: '#8d889c', boot: '#6f6a74', toe: '#6a2430', wheel: '#ffb44a',
    eye: '#0c0808', tail: '#4a2b2a', tailIn: '#5e3530', nose: '#1a0f10',
  };
  const FLASH = {
    fur: '#cf5a2b', furDark: '#a3421f', cream: '#f7e3c2', jersey: '#d8352f', stripe: '#f7ecd9', shorts: '#1d2547',
    pad: '#1a2040', helmet: '#dc312c', helmetStripe: '#f8f0e0', boot: '#f2e4c8', toe: '#d8352f', wheel: '#ffb347',
    eye: '#20120d', tail: '#cf5a2b', tailIn: '#ee8a42', nose: '#3a1c12',
  };

  const SEG = 0.21, NODES = 7;
  const REST_GROUND = [152, 128, 104, 84, 72, 96], REST_AIR = [168, 152, 138, 124, 112, 106];
  const STIFF = [0.6, 0.46, 0.34, 0.26, 0.2, 0.17];
  const TAIL_W = [0.07, 0.17, 0.25, 0.29, 0.26, 0.17, 0.03];
  const ease = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;

  function ik(ax, ay, bx, by, l1, l2, bend, out) {
    let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
    d = Math.max(0.02, Math.min(l1 + l2 - 0.002, d));
    const base = Math.atan2(dy, dx), a = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    out.x = ax + Math.cos(base + bend * a) * l1; out.y = ay + Math.sin(base + bend * a) * l1;
    return out;
  }

  function Rig() {
    this.po = {};
    this.o = { x: 0, y: 0 }; this.U = { x: 0, y: 1 }; this.F = { x: 1, y: 0 }; this.Fl = { x: 1, y: 0 };
    this.j = { hip: {}, neck: {}, head: {}, knF: {}, knB: {}, anF: {}, anB: {}, sh: {}, elF: {}, elB: {}, haF: {}, haB: {}, lean: 0, headLean: 0 };
    this.tail = []; for (let i = 0; i < NODES; i++) this.tail.push({ x: 0, y: 0, px: 0, py: 0 });
    this.lights = { wheelA: { x: 0, y: 0 }, wheelB: { x: 0, y: 0 }, tail: { x: 0, y: 0 }, lamp: { x: 0, y: 0 } };
    this.z = 0; this.ready = false; this.pump = 0; this.spill = 0; this.lastPhi = 0; this.wasBail = false; this.t = 0; this.airBlend = 0; this.stride = 0;
  }

  /** Local point to the profile plane. Lights and tail use the unclamped facing so their paths stay smooth. */
  Rig.prototype.world = function (f, u, out) {
    out.x = this.o.x + this.Fl.x * f + this.U.x * u; out.y = this.o.y + this.Fl.y * f + this.U.y * u;
    return out;
  };

  Rig.prototype.step = function (S, dt) {
    const po = Sim.pose(S, this.po), j = this.j, c = S.c, inAir = !!S.air, bail = S.mode === 'bail';
    this.t += dt; this.z = S.z;
    if (bail && !this.wasBail) this.spill = Sim.wrap(this.lastPhi);
    this.wasBail = bail;
    if (inAir) this.lastPhi = S.air.phi;
    this.spill *= Math.exp(-4.5 * dt);
    this.pump = Math.max(0, this.pump - dt * 3.2);
    this.airBlend += ((inAir ? 1 : 0) - this.airBlend) * Math.min(1, 10 * dt);
    const ab = this.airBlend, speed = Math.abs(S.w);

    // body frame: U from the wheels to the head, F forward (squashed while she turns round)
    const up = po.up + this.spill, fs = (S.face >= 0 ? 1 : -1) * Math.max(0.3, Math.abs(S.face));
    this.U.x = Math.cos(up); this.U.y = Math.sin(up);
    this.F.x = this.U.y * fs; this.F.y = -this.U.x * fs;
    this.Fl.x = this.U.y * S.face; this.Fl.y = -this.U.x * S.face;
    const h = po.h;
    this.o.x = po.x - this.U.x * h; this.o.y = po.y - this.U.y * h;

    // skeleton in local coordinates (f forward, u up from the wheels)
    const whip = inAir && S.air.whipT >= 0 ? S.air.whipT / Sim.WHIP_TIME : 0;
    let lean = lerp(0.16 + 0.10 * Math.min(1, speed / 12), 0.86, c);
    lean = lerp(lean, lerp(0.02, 1.02, c), ab);
    if (bail) lean = -0.42;
    j.lean = lean; j.headLean = lean * (bail ? 0.2 : 0.42);
    j.hip.x = -0.05 - 0.10 * c; j.hip.y = h - 0.09;
    j.neck.x = j.hip.x + Math.sin(lean) * 0.40; j.neck.y = j.hip.y + Math.cos(lean) * 0.40;
    j.head.x = j.neck.x + Math.sin(j.headLean) * 0.235; j.head.y = j.neck.y + Math.cos(j.headLean) * 0.235;
    const spread = lerp(0.15 + 0.05 * c, 0.09, ab);
    j.anF.x = spread + (bail ? 0.16 : 0); j.anF.y = 0.13; j.anB.x = -spread - 0.02 * c; j.anB.y = 0.13 + (bail ? 0.02 : 0.05 * ab * (1 - c));
    // strides: the skates push back in turn while she builds speed on the flat
    this.stride += ((S.striding && !inAir ? 1 : 0) - this.stride) * Math.min(1, 8 * dt);
    if (this.stride > 0.02) {
      const ph = Math.sin(this.t * 8.5) * this.stride;
      j.anF.x += 0.16 * ph; j.anB.x -= 0.16 * ph;
      j.anF.y += 0.07 * Math.max(0, -ph); j.anB.y += 0.07 * Math.max(0, ph);
    }
    ik(j.hip.x, j.hip.y, j.anF.x, j.anF.y, 0.34, 0.34, 1, j.knF);
    ik(j.hip.x, j.hip.y, j.anB.x, j.anB.y, 0.34, 0.34, 1, j.knB);
    j.sh.x = j.neck.x - Math.sin(lean) * 0.06; j.sh.y = j.neck.y - Math.cos(lean) * 0.06;
    const sway = Math.sin(this.t * 5.2) * 0.03 * Math.min(1, speed / 4);
    let fx = lerp(j.sh.x + 0.20 + sway, j.hip.x + 0.42, c), fy = lerp(j.sh.y - 0.30, j.hip.y + 0.10, c) + 0.32 * this.pump;
    let bx = lerp(j.sh.x - 0.22 - sway, j.hip.x + 0.16, c), by = lerp(j.sh.y - 0.26, j.hip.y - 0.02, c) + 0.26 * this.pump;
    if (ab > 0.01) {
      const ax = lerp(j.sh.x + 0.32, j.anF.x + 0.02, c), ay = lerp(j.sh.y + 0.17, j.anF.y + 0.14, c);
      const cx = lerp(j.sh.x - 0.36, j.anB.x + 0.04, c), cy = lerp(j.sh.y + 0.10, j.anB.y + 0.16, c);
      fx = lerp(fx, ax, ab); fy = lerp(fy, ay, ab); bx = lerp(bx, cx, ab); by = lerp(by, cy, ab);
    }
    if (whip > 0) { const wv = Math.sin(whip * Math.PI); fx = lerp(fx, j.sh.x + 0.30, wv); fy = lerp(fy, j.sh.y + 0.32, wv); bx = lerp(bx, j.sh.x - 0.30, wv); by = lerp(by, j.sh.y + 0.30, wv); }
    if (bail) { fx = j.sh.x - 0.26 + Math.sin(this.t * 17) * 0.05; fy = j.sh.y - 0.20; bx = j.sh.x - 0.38; by = j.sh.y - 0.06 + Math.cos(this.t * 15) * 0.05; }
    j.haF.x = fx; j.haF.y = fy; j.haB.x = bx; j.haB.y = by;
    ik(j.sh.x, j.sh.y, fx, fy, 0.25, 0.23, -1, j.elF);
    ik(j.sh.x, j.sh.y, bx, by, 0.25, 0.23, -1, j.elB);

    // tail: rest shape in the body frame, followed with lag in the profile plane
    const tw = { x: 0, y: 0 }, turn = whip > 0 ? ease(whip) * 360 * (S.air.side) : 0;
    let lx = j.hip.x - 0.12, ly = j.hip.y + 0.03;
    this.world(lx, ly, tw);
    const T = this.tail;
    if (!this.ready) { for (const n of T) { n.x = n.px = tw.x; n.y = n.py = tw.y; } }
    T[0].px = T[0].x; T[0].py = T[0].y; T[0].x = tw.x; T[0].y = tw.y;
    for (let i = 1; i < NODES; i++) {
      const deg = lerp(REST_GROUND[i - 1] + 20 * c + 9 * Math.min(1, speed / 12), REST_AIR[i - 1] - 26 * c, ab) + turn + (bail ? 28 : 0);
      const a = deg * Math.PI / 180;
      lx += Math.cos(a) * SEG; ly += Math.sin(a) * SEG;
      this.world(lx, ly, tw);
      const n = T[i], k = STIFF[i - 1] * (whip > 0 ? 1.5 : 1);
      if (!this.ready) { n.x = n.px = tw.x; n.y = n.py = tw.y; continue; }
      const vx = (n.x - n.px) * 0.86, vy = (n.y - n.py) * 0.86;
      n.px = n.x; n.py = n.y;
      n.x += vx + (tw.x - n.x) * Math.min(1, k); n.y += vy + (tw.y - n.y) * Math.min(1, k);
      const p = T[i - 1], dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy) || 1e-6;
      n.x = p.x + dx / d * SEG; n.y = p.y + dy / d * SEG;
    }
    this.ready = true;

    // the four lights
    const L = this.lights;
    this.world(j.anF.x + 0.01, 0.05, L.wheelA);
    this.world(j.anB.x - 0.01, j.anB.y - 0.08, L.wheelB);
    L.tail.x = T[NODES - 1].x; L.tail.y = T[NODES - 1].y;
    this.world(j.head.x + 0.12, j.head.y + 0.21, L.lamp);
  };

  /** A frozen copy of the pose, kept for the flash in the photo. */
  Rig.prototype.snapshot = function () {
    return JSON.parse(JSON.stringify({ o: this.o, U: this.U, F: this.F, j: this.j, tail: this.tail, lights: this.lights, z: this.z }));
  };

  // ---- drawing ---------------------------------------------------------------------------------
  function line(g, pts, w, col) {
    g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.stroke();
  }
  function dot(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }

  function tailShape(g, T, pal) {
    const L = [], R = [];
    for (let i = 0; i < T.length; i++) {
      const a = T[Math.max(0, i - 1)], b = T[Math.min(T.length - 1, i + 1)];
      let nx = -(b.y - a.y), ny = b.x - a.x; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
      L.push({ x: T[i].x + nx * TAIL_W[i], y: T[i].y + ny * TAIL_W[i] }); R.push({ x: T[i].x - nx * TAIL_W[i], y: T[i].y - ny * TAIL_W[i] });
    }
    const tip = T[T.length - 1], prev = T[T.length - 2];
    const tx = tip.x + (tip.x - prev.x) * 0.55, ty = tip.y + (tip.y - prev.y) * 0.55;
    function outline(scale) {
      g.beginPath(); g.moveTo(T[0].x, T[0].y);
      for (let i = 0; i < L.length - 1; i++) {
        const p = L[i], q = L[i + 1];
        g.quadraticCurveTo(lerp(T[i].x, p.x, scale), lerp(T[i].y, p.y, scale), lerp(T[i].x, p.x, scale) * 0.5 + lerp(T[i + 1].x, q.x, scale) * 0.5, lerp(T[i].y, p.y, scale) * 0.5 + lerp(T[i + 1].y, q.y, scale) * 0.5);
      }
      g.quadraticCurveTo(lerp(tip.x, L[L.length - 1].x, scale), lerp(tip.y, L[L.length - 1].y, scale), tx, ty);
      for (let i = R.length - 1; i > 0; i--) {
        const p = R[i], q = R[i - 1];
        g.quadraticCurveTo(lerp(T[i].x, p.x, scale), lerp(T[i].y, p.y, scale), lerp(T[i].x, p.x, scale) * 0.5 + lerp(T[i - 1].x, q.x, scale) * 0.5, lerp(T[i].y, p.y, scale) * 0.5 + lerp(T[i - 1].y, q.y, scale) * 0.5);
      }
      g.closePath();
    }
    outline(1); g.fillStyle = pal.tail; g.fill();
    outline(0.52); g.fillStyle = pal.tailIn; g.fill();
  }

  function skate(g, an, pal, back) {
    g.save(); g.translate(an.x, an.y - 0.13);
    g.fillStyle = back ? pal.furDark : pal.fur; g.fillRect(-0.05, 0.16, 0.10, 0.10);
    g.fillStyle = pal.boot;
    g.beginPath(); g.moveTo(-0.115, 0.085); g.lineTo(-0.10, 0.26); g.lineTo(0.03, 0.26); g.quadraticCurveTo(0.05, 0.17, 0.15, 0.15); g.quadraticCurveTo(0.175, 0.12, 0.165, 0.085); g.closePath(); g.fill();
    g.fillStyle = pal.toe; g.beginPath(); g.moveTo(0.09, 0.085); g.lineTo(0.165, 0.085); g.quadraticCurveTo(0.175, 0.12, 0.15, 0.15); g.quadraticCurveTo(0.10, 0.15, 0.09, 0.085); g.fill();
    g.fillStyle = pal.pad; g.fillRect(-0.12, 0.062, 0.29, 0.03);
    dot(g, 0.165, 0.045, 0.028, pal.toe);
    dot(g, -0.07, 0.05, 0.052, pal.wheel); dot(g, 0.085, 0.05, 0.052, pal.wheel);
    dot(g, -0.07, 0.05, 0.02, pal.pad); dot(g, 0.085, 0.05, 0.02, pal.pad);
    g.restore();
  }

  /** Draw Juno. The context must already map metres (y up) to the canvas. */
  function draw(g, rig, pal) {
    const j = rig.j;
    tailShape(g, rig.tail, pal);
    g.save();
    g.transform(rig.F.x, rig.F.y, rig.U.x, rig.U.y, rig.o.x, rig.o.y);
    // back arm and back leg
    line(g, [j.sh, j.elB, j.haB], 0.085, pal.furDark); dot(g, j.haB.x, j.haB.y, 0.055, pal.furDark);
    line(g, [j.hip, j.knB, { x: j.anB.x, y: j.anB.y + 0.08 }], 0.125, pal.furDark);
    dot(g, j.knB.x, j.knB.y, 0.078, pal.pad);
    skate(g, j.anB, pal, true);
    // torso: shorts, jersey, two stripes
    const tx = Math.sin(j.lean), ty = Math.cos(j.lean);
    line(g, [j.hip, { x: j.hip.x + tx * 0.10, y: j.hip.y + ty * 0.10 }], 0.31, pal.shorts);
    line(g, [{ x: j.hip.x + tx * 0.13, y: j.hip.y + ty * 0.13 }, { x: j.hip.x + tx * 0.36, y: j.hip.y + ty * 0.36 }], 0.30, pal.jersey);
    g.lineCap = 'butt'; g.strokeStyle = pal.stripe; g.lineWidth = 0.30;
    for (const t of [0.17, 0.29]) { g.beginPath(); g.moveTo(j.hip.x + tx * t, j.hip.y + ty * t); g.lineTo(j.hip.x + tx * (t + 0.05), j.hip.y + ty * (t + 0.05)); g.stroke(); }
    // front leg
    line(g, [j.hip, j.knF, { x: j.anF.x, y: j.anF.y + 0.08 }], 0.135, pal.fur);
    dot(g, j.knF.x, j.knF.y, 0.082, pal.pad);
    skate(g, j.anF, pal, false);
    // head
    g.save(); g.translate(j.head.x, j.head.y); g.rotate(-j.headLean); g.scale(1.14, 1.14);
    g.fillStyle = pal.furDark; g.beginPath(); g.moveTo(-0.15, 0.10); g.lineTo(-0.21, 0.37); g.lineTo(-0.03, 0.19); g.closePath(); g.fill();      // far ear
    dot(g, 0, 0, 0.20, pal.fur);
    g.fillStyle = pal.cream; g.beginPath(); g.ellipse(0.105, -0.075, 0.12, 0.092, 0.25, 0, 7); g.fill();                                   // muzzle and cheek
    dot(g, 0.218, -0.05, 0.03, pal.nose);
    dot(g, 0.088, 0.012, 0.04, pal.eye); dot(g, 0.1, 0.026, 0.014, '#ffffff');
    // helmet: sits above a brim line that drops toward the back of the head
    g.fillStyle = pal.helmet; g.beginPath(); g.arc(0, 0.015, 0.218, 0.36, Math.PI + 0.34); g.closePath(); g.fill();
    g.strokeStyle = pal.helmetStripe; g.lineWidth = 0.05; g.lineCap = 'butt'; g.beginPath(); g.arc(0, 0.015, 0.188, 0.62, 2.35); g.stroke();
    g.fillStyle = pal.fur; g.beginPath(); g.moveTo(-0.075, 0.17); g.lineTo(-0.115, 0.43); g.lineTo(0.06, 0.205); g.closePath(); g.fill();       // near ear
    g.fillStyle = pal.cream; g.beginPath(); g.moveTo(-0.06, 0.215); g.lineTo(-0.093, 0.355); g.lineTo(0.022, 0.225); g.closePath(); g.fill();
    g.restore();
    // front arm
    line(g, [j.sh, j.elF, j.haF], 0.09, pal.fur);
    dot(g, j.elF.x, j.elF.y, 0.062, pal.pad);
    dot(g, j.haF.x, j.haF.y, 0.06, pal.fur);
    g.restore();
  }

  root.NeonJuno = { Rig, draw, NIGHT, FLASH };
})(typeof globalThis !== 'undefined' ? globalThis : this);
