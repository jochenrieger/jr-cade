/* The place: the Heusenstamm ramp as an illegal title fight. Static geometry is one batch, the crowd is
   instanced. Nothing in here knows the rules; update() only consumes time, hype and scoreboard values. */
const World = (() => {
  'use strict';
  const T = THREE, { P, Batch } = Ink, Sim = FlowSim, { H, L, FLAT, R, WALL, ramp } = Sim;
  const Z0 = -5, Z1 = 4.2, TAU = Math.PI * 2; // the ramp's far and near edge
  let seed = 63150; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const BONE = '#e9dfc8', INK = '#0e0a1c', BLOOD = '#c2182f', ACID = '#b9d432', LIME = '#c6e62e';

  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
    const t = new T.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = T.NoColorSpace; t.redraw = d => { x.clearRect(0, 0, w, h); d(x, w, h); t.needsUpdate = true; }; return t;
  }
  function blockText(x, text, cx, cy, size, fill, stroke, lw, maxW) {
    x.save(); x.font = `${size}px Anton`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'miter'; x.miterLimit = 3;
    if (stroke) { x.lineWidth = lw; x.strokeStyle = stroke; x.strokeText(text, cx, cy, maxW); } x.fillStyle = fill; x.fillText(text, cx, cy, maxW); x.restore();
  }
  /** Sprayed lettering: slanted, soft halo, drips. */
  function spray(x, text, cx, cy, size, color, halo, tilt = -0.06) {
    x.save(); x.translate(cx, cy); x.rotate(tilt); x.transform(1, 0, -0.18, 1, 0, 0); x.font = `${size}px Anton`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    if (halo) { x.lineWidth = size * 0.17; x.strokeStyle = halo; x.strokeText(text, 0, 0); } x.fillStyle = color; x.fillText(text, 0, 0); const w = x.measureText(text).width;
    for (let i = 0; i < w / size * 3.2; i++) { const px = (rnd() - 0.5) * w * 0.94, l = size * (0.15 + rnd() * 0.55), q = size * (0.012 + rnd() * 0.016); x.fillRect(px, size * 0.32, q * 2, l); x.beginPath(); x.arc(px + q, size * 0.32 + l, q * 1.7, 0, TAU); x.fill(); } x.restore();
  }
  function mark(x, cx, cy, r, color) {
    x.save(); x.translate(cx, cy); x.rotate(-0.15); x.scale(r, r);
    x.fillStyle = x.strokeStyle = color; x.lineWidth = 0.18; x.lineCap = 'round';
    for (const a of [-0.39, 0.39]) x.fillRect(a - 0.11, -0.55, 0.22, 0.5);
    x.beginPath(); x.arc(0, -0.05, 0.8, 0.35, Math.PI - 0.35); x.stroke(); x.restore();
  }

  function build(scene) {
    const front = new Batch(), back = new Batch(), out = { busy: 0 };
    const mesh = (geo, mat, o = {}) => { const m = new T.Mesh(geo, mat); m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false; if (o.at) m.position.set(...o.at); if (o.rot) m.rotation.set(...o.rot); scene.add(m); return m; };
    const beam = (b, a, c, w, d, color, o = {}) => { const va = new T.Vector3(...a), vc = new T.Vector3(...c), v = vc.clone().sub(va), len = v.length(); const m = new T.Matrix4().compose(va.add(vc).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()), new T.Vector3(1, 1, 1)); return b.add(o.round ? P.tube(w, d, len, o.seg || 10) : P.box(w, len, d), color, Object.assign({ matrix: m }, o)); };
    /** Steel lattice girder between two points. */
    const girder = (b, a, c, size, n, color, o = {}) => { const A = new T.Vector3(...a), C = new T.Vector3(...c), dir = C.clone().sub(A).normalize(), side = new T.Vector3(-dir.y, dir.x, 0).normalize().multiplyScalar(size / 2), dep = new T.Vector3(0, 0, size * 0.36), id = o.id ?? b.nextId++; const at = (t, s, z) => A.clone().lerp(C, t).addScaledVector(side, s).addScaledVector(dep, z).toArray(); for (const s of [-1, 1]) for (const z of [-1, 1]) beam(b, at(0, s, z), at(1, s, z), size * 0.15, size * 0.15, color, Object.assign({}, o, { id: id + (z > 0 ? 0 : 1) })); for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; beam(b, at(i / n, s, 1), at((i + 1) / n, -s, 1), size * 0.1, size * 0.1, color, Object.assign({}, o, { id: id + 2 })); beam(b, at(i / n, -1, 1), at(i / n, 1, 1), size * 0.09, size * 0.09, color, Object.assign({}, o, { id: id + 2 })); } };

    // ---- Ramp surface: weathered steel, painted over for years --------------------------------------
    const N = 96, pos = [], nor = [], uv = [], hh = [], idx = [];
    for (let i = 0; i <= N; i++) { const s = -L + 2 * L * i / N, q = ramp(s); for (const z of [Z0, Z1]) { pos.push(q.x, q.y, z); nor.push(-q.ty, q.tx, 0); uv.push(i / N, z === Z0 ? 1 : 0); hh.push(s); } }
    for (let i = 0; i < N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const sheet = new T.BufferGeometry(); sheet.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); sheet.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); sheet.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); sheet.setAttribute('aH', new T.Float32BufferAttribute(hh, 1)); sheet.setIndex(idx);
    const paint = canvasTex(2048, 1024, (x, w, h) => {
      const at = s => (s + L) / (2 * L) * w; x.fillStyle = '#b9b6bd'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) { x.fillStyle = i % 2 ? 'rgba(233,223,200,.35)' : 'rgba(96,84,120,.16)'; x.fillRect(Math.floor(rnd() * 12) * w / 12, Math.floor(rnd() * 4) * h / 4, w / 12, h / 4); }
      for (const side of [-1, 1]) { x.fillStyle = INK; const a = at(side * (L - 0.34)), b = at(side * L); x.fillRect(Math.min(a, b), 0, Math.abs(b - a), h); x.fillStyle = BLOOD; const c = at(side * (L - 0.5)), d = at(side * (L - 0.34)); x.fillRect(Math.min(c, d), 0, Math.abs(d - c), h); }
      // rust under the coping and wheel marks through the transitions
      for (let i = 0; i < 130; i++) { const side = rnd() < 0.5 ? -1 : 1, s0 = side * (L - 0.5), y = rnd() * h, l = 40 + rnd() * 170; const g = x.createLinearGradient(at(s0), 0, at(s0) - side * l, 0); g.addColorStop(0, 'rgba(150,66,28,.55)'); g.addColorStop(1, 'rgba(150,66,28,0)'); x.fillStyle = g; x.fillRect(Math.min(at(s0), at(s0) - side * l), y, l, 2 + rnd() * 7); }
      for (let i = 0; i < 240; i++) { x.strokeStyle = `rgba(20,14,40,${0.05 + rnd() * 0.24})`; x.lineWidth = 1 + rnd() * 3; const px = at((rnd() - 0.5) * 2 * L * 0.94), py = rnd() * h, l = 60 + rnd() * 330; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + l / 2, py + (rnd() - 0.5) * 22, px + l, py + (rnd() - 0.5) * 26); x.stroke(); }
      x.save(); x.translate(w / 2, h * 0.5); x.scale(0.86, 1); x.fillStyle = INK; x.beginPath(); x.arc(0, 0, 268, 0, TAU); x.fill(); x.lineWidth = 14; x.strokeStyle = BLOOD; x.beginPath(); x.arc(0, 0, 240, 0, TAU); x.stroke(); mark(x, 0, -16, 140, BONE); x.restore();
      x.save(); x.translate(at(-6.6), h * 0.5); x.rotate(Math.PI / 2); x.scale(-1, -1); spray(x, 'FLOW', 0, 0, 190, BLOOD, null, 0.02); x.restore(); x.save(); x.translate(at(6.7), h * 0.46); x.rotate(-Math.PI / 2); x.scale(-1, -1); spray(x, '63150', 0, 0, 170, INK, null, 0.03); x.restore(); x.save(); x.translate(at(4.6), h * 0.7); x.rotate(-Math.PI / 2); x.scale(-1, -1); spray(x, 'LOCALS', 0, 0, 84, ACID, INK, 0.05); x.restore();
      x.strokeStyle = 'rgba(14,10,28,.72)'; x.lineWidth = 3; for (let i = -6; i <= 6; i++) { x.beginPath(); x.moveTo(at(i * 1.6), 0); x.lineTo(at(i * 1.6), h); x.stroke(); } for (let z = 0; z <= 4; z++) { x.beginPath(); x.moveTo(0, z * h / 4); x.lineTo(w, z * h / 4); x.stroke(); }
      x.fillStyle = 'rgba(14,10,28,.8)'; for (let i = -12; i <= 12; i++) for (let z = 0; z <= 4; z++) { x.beginPath(); x.arc(at(i * 0.8), z * h / 4 + (z === 4 ? -9 : 9), 3.2, 0, TAU); x.fill(); }
    });
    mesh(sheet, Ink.material({ map: paint, id: 900, double: true }), { cast: false });

    // Front edge: bare plywood along the curve; below it the black flank with the paint on it
    const band = new T.BufferGeometry(), bp = [], bn = [], bh = [], bi = []; for (let i = 0; i <= N; i++) { const s = -L + 2 * L * i / N, q = ramp(s); bp.push(q.x, q.y, Z1 + 0.02, q.x + q.ty * 0.24, q.y - q.tx * 0.24, Z1 + 0.02); bn.push(0, 0, 1, 0, 0, 1); bh.push(s, s); if (i < N) { const k = i * 2; bi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    band.setAttribute('position', new T.Float32BufferAttribute(bp, 3)); band.setAttribute('normal', new T.Float32BufferAttribute(bn, 3)); band.setAttribute('aH', new T.Float32BufferAttribute(bh, 1)); band.setIndex(bi); front.add(band, 0xe0a35c);
    for (const side of [-1, 1]) {
      const s = new T.Shape(); s.moveTo(FLAT, -0.3); s.lineTo(9.1, -0.3); s.lineTo(9.1, H - 0.2); s.lineTo(WALL + 0.2, H - 0.2); s.lineTo(WALL + 0.2, R - 0.02); for (let j = 24; j >= 0; j--) { const a = j / 24 * Math.PI / 2; s.lineTo(FLAT + (R + 0.22) * Math.sin(a), R - (R + 0.22) * Math.cos(a)); } s.closePath();
      const g = P.extrude(s, 0.22); front.add(g, 0x3a3354, { at: [0, 0, Z1 - 0.24], scale: [side, 1, 1] }); front.add(g, 0x2c2744, { at: [0, 0, Z0 - 0.1], scale: [side, 1, 1] });
      front.add(P.box(0.25, H + 0.1, Z1 - Z0), 0x2c2744, { at: [side * 9.0, H / 2 - 0.2, (Z0 + Z1) / 2] });
      for (let i = 0; i < 9; i++) front.add(P.box(2.1, 0.18, 1.0), [0xb98a58, 0xa87a4c, 0xc49868][(i * 2 + side + 1) % 3], { at: [side * 8.16, H - 0.1, Z0 + 0.52 + i * 1.02] });
      beam(front, [side * WALL, H + 0.02, Z0 - 0.1], [side * WALL, H + 0.02, Z1 + 0.12], 0.085, 0.085, 0xd9d4dc, { round: true, seg: 14 });
      for (let i = 0; i < 5; i++) beam(front, [side * 9.05, H, Z0 + 0.15 + i * 2.25], [side * 9.05, H + 1.2, Z0 + 0.15 + i * 2.25], 0.07, 0.07, 0x6a5f86, { round: true }); for (const y of [1.2, 0.68]) beam(front, [side * 9.05, H + y, Z0], [side * 9.05, H + y, Z1], 0.05, 0.05, 0x6a5f86, { round: true });
      // Lettering inside the flank, clear of the curve (inner edge) and the back post: [text, distance from the middle, height, width, color, tilt], all in metres
      const px = 300, label = canvasTex(1020, 840, (x, w, h) => { for (const [t, cx, cy, tw, c, tilt] of side < 0 ? [['HEUSI', 7.42, 0.78, 1.65, BONE, 0.02]] : [['LET’S', 7.56, 1.55, 1.05, BLOOD, -0.03], ['ROLL', 7.48, 0.86, 1.3, BONE, -0.03]]) { x.font = '100px Anton'; spray(x, t, w / 2 + side * (cx - 7.4) * px, h / 2 - (cy - 1.15) * px, tw * px * 100 / x.measureText(t).width, c, null, tilt); } });
      mesh(P.plane(1020 / px, 840 / px), Ink.material({ map: label, id: 0 }), { at: [side * 7.4, 1.15, Z1 + 0.05], cast: false });
      // sound system: everybody brought something
      const stack = (x, y, z, w, h, d) => { const id = front.nextId++; front.add(P.box(w, h, d), 0x2a2540, { at: [x, y + h / 2, z], id }); const r = Math.min(w, h) * 0.36; front.add(P.tube(r, r, 0.08, 22), 0x15112a, { at: [x, y + h / 2, z + d / 2], rot: [Math.PI / 2, 0, 0] }); front.add(P.dome(r * 0.42, 1, 1, 1, 14), 0x8a80a8, { at: [x, y + h / 2, z + d / 2 + 0.02], rot: [Math.PI / 2, 0, 0] }); };
      stack(side * 12.2, -0.3, -1.4, 2.2, 2.2, 1.6); stack(side * 12.2, 1.9, -1.4, 2.2, 2.2, 1.6); stack(side * 14.4, -0.3, -1.8, 1.9, 1.9, 1.5); stack(side * 12.3, 4.1, -1.5, 1.7, 1.2, 1.3);
      // leaning board, cans
      front.add(P.box(0.34, 1.5, 0.05), side < 0 ? 0xc2182f : 0xb9d432, { at: [side * 10.0, 0.42, 3.4], rot: [-0.3, side * 0.25, side * 0.1] }); for (let i = 0; i < 4; i++) front.add(P.tube(0.09, 0.09, 0.32, 10), [0xc2182f, 0xd9d4dc, 0xb9d432, 0x6a5f86][i], { at: [side * (10.7 + i * 0.36), -0.22 + (i === 2 ? -0.05 : 0), 4.4 + (i % 2) * 0.4], rot: i === 2 ? [Math.PI / 2, 0, 0.7] : [0, 0, 0] });
    }

    // ---- Ground ---------------------------------------------------------------------------------------
    front.add(P.box(19.6, 0.36, 10.8), 0x9a7f78, { at: [0, -0.2, -0.4] }); front.add(P.raw(new T.CircleGeometry(150, 40)), 0xc99e78, { at: [0, -0.42, 0], rot: [-Math.PI / 2, 0, 0] });
    const plaza = canvasTex(2048, 1024, (x, w, h) => {
      x.save(); x.globalAlpha = 0.86; const word = 'HEUSENSTAMM'; for (let i = 0; i < word.length; i++) { const a = Math.PI * (0.86 - 0.72 * i / (word.length - 1)); x.save(); x.translate(w / 2 + Math.cos(a) * 780, 90 + Math.sin(a) * 440); x.rotate((Math.PI / 2 - a) * 0.72); blockText(x, word[i], 0, 0, 200, '#4a2f4e', null, 0); x.restore(); } x.restore();
      x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 1500; i++) { x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 12, 1 + rnd() * 4); } x.globalCompositeOperation = 'source-over';
      x.strokeStyle = '#5a3a44'; x.lineJoin = 'round'; const crack = (px, py, a, l, lw) => { for (let j = 0; j < l; j++) { const q = a + (rnd() - 0.5) * 1.1, d = 24 + rnd() * 60, nx = px + Math.cos(q) * d, ny = py + Math.sin(q) * d * 0.5; x.lineWidth = lw * (1 - j / l * 0.75); x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); if (lw > 3 && rnd() < 0.4) crack(nx, ny, a + (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.5), 4, lw * 0.5); px = nx; py = ny; } }; for (let i = 0; i < 11; i++) crack(rnd() * w, rnd() * h, rnd() * TAU, 6 + Math.floor(rnd() * 8), 3 + rnd() * 3);
      for (let i = 0; i < 60; i++) { x.fillStyle = i % 3 ? '#e9dfc8' : '#c2182f'; x.save(); x.translate(rnd() * w, rnd() * h); x.rotate(rnd() * 3); x.fillRect(0, 0, 5 + rnd() * 16, 4 + rnd() * 5); x.restore(); }
    });
    mesh(P.plane(36, 18), Ink.material({ map: plaza, id: 0 }), { at: [0, -0.4, 13.4], rot: [-Math.PI / 2, 0, 0], cast: false });
    for (let i = 0; i < 40; i++) { const x = (rnd() < 0.5 ? -1 : 1) * (10 + rnd() * 10), z = -6 + rnd() * 15, n = 4 + Math.floor(rnd() * 4), id = front.nextId++; for (let j = 0; j < n; j++) front.add(P.tube(0.004, 0.04, 0.5 + rnd() * 0.6, 4), [0x5f6b2c, 0x7a7a34, 0x48562c][j % 3], { id, at: [x + (rnd() - 0.5) * 0.5, -0.14, z + (rnd() - 0.5) * 0.4], rot: [(rnd() - 0.5) * 0.7, 0, (rnd() - 0.5) * 0.9] }); }

    // ---- Stand ----------------------------------------------------------------------------------------
    const CZ = 14, seats = [], rows = 6, arc = 1.02; out.stand = { z: CZ, rows, radius: r => 27 + r * 1.75, height: r => 1.4 + r * 1.15 };
    for (let r = 0; r < rows; r++) {
      const rad = 27 + r * 1.75, y = 1.4 + r * 1.15, n = 26 + r * 2;
      for (let i = 0; i < n; i++) { const a = -arc + 2 * arc * (i + 0.5) / n, w = 2 * arc * rad / n; back.add(P.box(w + 0.06, 1.15 + (r === 0 ? 1.8 : 0), 1.85), 0x5a5078, { id: 40 + r, shade: 0.86, at: [Math.sin(a) * rad, y - 0.55 - (r === 0 ? 0.9 : 0), CZ - Math.cos(a) * rad], rot: [0, -a, 0] }); }
      const m = Math.floor(2 * arc * rad / 1.02); for (let i = 0; i < m; i++) { const a = -arc + 0.03 + (2 * arc - 0.06) * (i + 0.5) / m; if (rnd() < 0.07) continue; seats.push([Math.sin(a) * rad + (rnd() - 0.5) * 0.3, y, CZ - Math.cos(a) * rad + 0.1 + rnd() * 0.4, a + (rnd() - 0.5) * 0.5]); }
    }
    { const rad = 27 + rows * 1.75 + 0.6, n = 22; const conc = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#7a6f9a'; x.fillRect(0, 0, w, h); x.fillStyle = '#9d92b8'; x.fillRect(0, 0, w, 40); x.fillStyle = '#100b22'; x.fillRect(70, 120, 372, 300); x.fillStyle = '#e2662e'; x.fillRect(92, 146, 328, 274); x.fillStyle = '#100b22'; for (let i = 0; i < 6; i++) x.fillRect(92 + i * 62, 120, 12, 300); for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(16,11,34,.5)'; x.fillRect(rnd() * w, 40, 3 + rnd() * 8, 40 + rnd() * 90); } });
      const am = Ink.material({ map: conc, shade: 0.5, id: 950, double: true }); for (let i = 0; i < n; i++) { const a = -arc + 2 * arc * (i + 0.5) / n, w = 2 * arc * rad / n; mesh(P.plane(w + 0.05, 3.2), am, { at: [Math.sin(a) * rad, 1.4 + rows * 1.15 + 0.7, CZ - Math.cos(a) * rad], rot: [0, -a, 0], cast: false }); } }
    // The green wall of the park. The name runs around the ramp, so the camera only ever sees a part of it. The crowd's banner has all of it.
    const wall = canvasTex(2048, 256, (x, w, h) => { x.fillStyle = '#7f9440'; x.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { x.fillStyle = i % 2 ? 'rgba(160,180,84,.5)' : 'rgba(60,76,34,.4)'; x.fillRect(rnd() * w, rnd() * h * 0.7, 60 + rnd() * 220, 40 + rnd() * 120); } for (let i = 0; i < 110; i++) { x.fillStyle = 'rgba(30,24,40,.35)'; x.fillRect(rnd() * w, 0, 1 + rnd() * 5, 30 + rnd() * 226); } x.strokeStyle = 'rgba(20,16,34,.8)'; x.lineWidth = 4; for (let i = 1; i < 12; i++) { x.beginPath(); x.moveTo(i * w / 12, 0); x.lineTo(i * w / 12, h); x.stroke(); } for (const [t, k, c] of [['HEUSENSTAMM', 0.262, BONE], ['ENTHUSIASTEN', 0.738, LIME]]) blockText(x, t, w * k, h / 2 + 8, 190, c, INK, 24, w * 0.45); });
    { const g = new T.CylinderGeometry(25.9, 25.9, 2.5, 48, 1, true, Math.PI - 0.62, 1.24), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); mesh(P.raw(g), Ink.material({ map: wall, id: 960, double: true, shade: 0.2 }), { at: [0, 1.0, CZ], cast: false, receive: false }); }

    // ---- Banner of the Enthusiasten: two poles on the terrace behind the last row, so the big flag passes in front
    { const cloth = canvasTex(2048, 224, (x, w, h) => { x.fillStyle = INK; x.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(120,104,170,${0.05 + (i * 7 % 5) * 0.025})`; x.fillRect(i * 53 % 41 * w / 41, 0, 5 + i * 11 % 17, h); } blockText(x, 'HEUSENSTAMM', w * 0.265, h / 2 + 6, 176, BONE, null, 0, w * 0.44); blockText(x, 'ENTHUSIASTEN', w * 0.735, h / 2 + 6, 176, LIME, null, 0, w * 0.44); });
      const r = 27 + (rows - 1) * 1.75 + 0.9, span = 15.6 / r, g = new T.CylinderGeometry(r, r, 1.6, 48, 3, true, Math.PI - span / 2, span), u = g.attributes.uv, q = g.attributes.position; for (let i = 0; i < u.count; i++) { const k = u.getX(i); u.setX(i, 1 - k); q.setY(i, q.getY(i) - 0.26 * Math.sin(k * Math.PI) + 0.06 * Math.sin(k * 31)); }
      const b = out.banner = new T.Group(); b.position.set(0, 1.4 + (rows - 1) * 1.15 + 3.9, CZ); scene.add(b);
      const add = (geo, m, at) => { const o = new T.Mesh(geo, m); if (at) o.position.set(...at); b.add(o); }; add(P.raw(g), Ink.material({ map: cloth, id: 961, double: true, shade: 0.25 }));
      for (const e of [-1, 1]) add(P.tube(0.07, 0.07, 5.4, 8), Ink.material({ color: 0xb98a58, id: 962 }), [Math.sin(e * span / 2) * r, -1.7, -Math.cos(span / 2) * r - 0.06]); b.userData = { y: b.position.y }; }

    // ---- Scoreboard: a hijacked sports-ground display. It stands behind the stand like the floodlights: nothing grows out of the crowd
    const bx = -18, bz = -23.6, by = 13.4; back.add(P.box(12.6, 5.95, 0.9), 0x2c2744, { at: [bx, by, bz], shade: 0.1 }); for (const dx of [-4.4, 4.4]) girder(back, [bx + dx, 0, bz - 0.5], [bx + dx, by, bz - 0.5], 0.9, 10, 0x5a5078, { shade: 0.6 });
    const board = canvasTex(1024, 470, () => {}); mesh(P.plane(11.77, 5.4), Ink.material({ map: board, flat: true, id: 970 }), { at: [bx, by, bz + 0.5], cast: false });
    out.board = (time, name, progress, max) => board.redraw((x, w, h) => { x.fillStyle = '#0c0818'; x.fillRect(0, 0, w, h); x.textAlign = 'left'; blockText(x, name, w / 2, 66, 78, BONE, null, 0, w - 80); blockText(x, time, w / 2, 238, 236, '#ff9952', null, 0, w - 60); const s = Math.min(74, 920 / max); for (let i = 0; i < max; i++) { x.fillStyle = i < progress ? ACID : '#2a2140'; x.save(); x.translate(w / 2 + (i - (max - 1) / 2) * s, 410); x.transform(1, 0, -0.25, 1, 0, 0); x.fillRect(-s * 0.38, -26, s * 0.76, 52); x.restore(); } x.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < h; y += 6) x.fillRect(0, y, w, 2); });

    // ---- Schloss, pine wood, floodlights -------------------------------
    const tower = (x, z, r, h, id) => { back.add(P.tube(r, r * 1.05, h, 18), 0xb9a7c8, { at: [x, h / 2, z], shade: 0.72, id }); back.add(P.lathe([[r * 1.25, 0], [r * 1.12, 0.6], [r * 0.95, 2.0], [r * 0.4, 3.0], [r * 0.32, 3.8], [r * 0.42, 4.2], [0.02, 6.6]], 18), 0x3a3066, { at: [x, h, z], shade: 0.7 }); for (let j = 0; j < 3; j++) back.add(P.box(0.7, 1.4, 0.3), 0xff8a3c, { at: [x - 0.4, h * 0.42 + j * 3, z + r], shade: 0 }); };
    tower(24, -40, 3.4, 18, 300); tower(41, -46, 3.4, 17, 301); back.add(P.box(15, 13, 8), 0xb9a7c8, { at: [32.5, 6.5, -44], shade: 0.75 }); { const s = new T.Shape(); s.moveTo(-8, 0); s.lineTo(8, 0); s.lineTo(5.6, 5); s.lineTo(-5.6, 5); back.add(P.extrude(s, 8), 0x3a3066, { at: [32.5, 13, -48], shade: 0.7 }); } for (let i = 0; i < 5; i++) if (i !== 3) back.add(P.box(1.2, 2, 0.3), 0xff8a3c, { at: [27.5 + i * 2.5, 9.5, -39.9] });
    const crag = (() => { const g = new T.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.24 * Math.sin(x * 9 + z * 5) * Math.cos(y * 8 + x * 4) + 0.1 * Math.sin(z * 17 + y * 11); p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return P.raw(g); })();
    for (let i = 0; i < 40; i++) { const left = i % 2, x = left ? -19 - rnd() * 38 : 15 + rnd() * 48, z = -32 - rnd() * 18, h = 12 + rnd() * 8, id = 310 + i, lean = (rnd() - 0.5) * 1.6; beam(back, [x, 0, z], [x + lean, h, z], 0.16, 0.34, 0x7a4636, { round: true, shade: 0.72 }); for (let j = 0; j < 5; j++) back.add(crag, 0x35523f, { id, shade: 0.74, at: [x + lean + (rnd() - 0.5) * 3.6, h - 2.4 + j * 0.85 + rnd(), z + (rnd() - 0.5) * 2], scale: [(2.3 - j * 0.24) * (0.8 + rnd() * 0.5), 0.7 + rnd() * 0.4, 1.6], rot: [0, rnd() * 6, (rnd() - 0.5) * 0.3] }); }
    out.lamps = Ink.material({ color: 0xfff3c4, id: 980, glow: 1 });
    for (const x of [-26.4, 26.8]) { girder(back, [x, 0, -16], [x, 18, -16], 0.9, 15, 0x5a5078, { shade: 0.65 }); back.add(P.box(5, 2.6, 0.4), 0x2c2744, { at: [x, 19, -16], rot: [0.25, 0, 0], shade: 0.5 }); for (let i = 0; i < 6; i++) mesh(P.tube(0.52, 0.44, 0.35, 16), out.lamps, { at: [x - 1.6 + (i % 3) * 1.6, 19.6 - Math.floor(i / 3) * 1.2, -15.6], rot: [Math.PI / 2 + 0.25, 0, 0], cast: false }); }
    // Cables, and the shoes that always end up on them
    const wire = (a, b, sag, shoes) => { const pt = t => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * sag, lerp(a[2], b[2], t)]; for (let i = 0; i < 18; i++) beam(back, pt(i / 18), pt((i + 1) / 18), 0.025, 0.025, 0x15112a, { round: true, seg: 5, id: 395 }); for (const t of shoes) { const [x, y, z] = pt(t); for (const d of [-0.16, 0.16]) { const l = 0.8 + d * 1.6; beam(back, [x, y, z], [x + d, y - l, z], 0.02, 0.02, 0xe9dfc8, { round: true, seg: 4, id: 396 }); back.add(P.ball(0.24, 1.5, 0.75, 0.8, 10), 0xc2182f, { at: [x + d + 0.1, y - l - 0.12, z], rot: [0, 0, 0.5], shade: 0.15 }); back.add(P.box(0.7, 0.09, 0.32), 0xe9dfc8, { at: [x + d + 0.16, y - l - 0.28, z], rot: [0, 0, 0.5] }); } } };
    wire([-26.4, 18, -15.6], [26.8, 18, -15.6], 1.8, [0.22, 0.89]);

    out.front = mesh(front.geometry(), Ink.material({ batch: true })); out.back = mesh(back.geometry(), Ink.material({ batch: true, double: true }), { cast: false, receive: false }); out.front.frustumCulled = out.back.frustumCulled = false;

    // ---- Crowd: grown people in jackets, hoods up, fists up ---------------------------------------------
    const person = (kind, standing = false, salute = false) => { const b = new Batch(), skin = 0xd09a78, torso = P.lathe([[0.02, 0], [0.3, 0.02], [0.33, 0.35], [0.37, 0.62], [0.33, 0.78], [0.15, 0.9], [0.02, 0.92]], 14); torso.scale(1, 1, 0.62); b.add(torso, 0xffffff, { id: 0, tint: 1 }); b.add(P.tube(0.09, 0.1, 0.16, 8), skin, { id: 1, at: [0, 0.94, 0.02] }); b.add(P.ball(0.185, 0.86, 1.16, 1, 12), skin, { id: 1, at: [0, 1.14, 0.04] }); b.add(P.ball(0.1, 1, 0.8, 1, 8), skin, { id: 1, at: [0, 1.0, 0.1] });
      const armUp = (s, x2, y2, z2) => { beam(b, [s * 0.35, 0.72, 0], [s * 0.52, 0.98, 0.12], 0.1, 0.11, 0xffffff, { round: true, seg: 8, id: 2, tint: 1 }); beam(b, [s * 0.52, 0.98, 0.12], [s * x2, y2, z2], 0.075, 0.095, 0xffffff, { round: true, seg: 8, id: 2, tint: 1 }); b.add(P.ball(0.085, 1, 1.1, 0.9, 8), skin, { id: 3, at: [s * x2, y2 + 0.06, z2] }); }, armDown = s => {
        if (salute) return armUp(s, 0.48, 1.52, 0.12);
        beam(b, [s * 0.35, 0.74, 0], [s * 0.46, 0.4, 0.1], 0.1, 0.095, 0xffffff, { round: true, seg: 8, id: 2, tint: 1 }); beam(b, [s * 0.46, 0.4, 0.1], [s * 0.14, 0.36, 0.3], 0.09, 0.08, 0xffffff, { round: true, seg: 8, id: 2, tint: 1 });
        b.add(P.ball(0.085, 1, 1.1, 0.9, 8), skin, { id: 3, at: [s * 0.1, 0.36, 0.3] });
      };
      if (standing) for (const side of [-1, 1]) {
        beam(b, [side * 0.145, 0.06, 0], [side * 0.21, -0.75, 0], 0.123, 0.15, 0x39314d, { round: true, id: 6 });
        b.add(P.box(0.245, 0.14, 0.41), 0xede0c0, { at: [side * 0.21, -0.78, 0.07], id: 7 });
      }
      if (kind === 0) { armUp(-1, 0.46, 1.5, 0.1); armUp(1, 0.5, 1.42, 0.1); b.add(P.dome(0.2, 0.92, 1.02, 1.05, 12, 0.46), 0x2a2140, { id: 4, at: [0, 1.18, 0.01] }); } // beanie, both fists
      if (kind === 1) { armDown(-1); armDown(1); b.add(P.dome(0.25, 0.92, 1.12, 1.0, 14, 0.62), 0xffffff, { id: 0, tint: 1, at: [0, 1.12, -0.03], rot: [-0.42, 0, 0] }); } // hood up, arms crossed
      if (kind === 2) { armDown(-1); armUp(1, 0.42, 1.52, 0.12); b.add(P.dome(0.2, 0.93, 0.98, 1.04, 12, 0.42), 0xffffff, { id: 4, tint: 0.6, at: [0, 1.18, 0.0] }); b.add(P.box(0.3, 0.03, 0.2), 0x2a2140, { id: 4, at: [0, 1.24, 0.24], rot: [0.16, 0, 0] }); } // cap, one fist
      b.add(P.box(0.27, 0.065, 0.06), 0x0e0a1c, { id: 5, at: [0, 1.165, 0.2] }); return b.geometry(); };
    const cols = [0xc2182f, 0x3f4a86, 0x319c93, 0xff9432, 0x515bb7, 0xd8cbb0, 0x2f2a4a, 0x7a3a56].map(c => new T.Color(c)), dummy = new T.Object3D(), geos = [0, 1, 2].map(k => {
      // Both arm poses have the same vertices so the stand can lift its fists in one pass.
      const geo = person(k); geo.setAttribute('aSalute', person(k, false, true).attributes.position); return geo;
    });
    const place = (k, list, mat, scale) => { const m = new T.InstancedMesh(geos[k], mat, list.length); list.forEach((s, i) => { dummy.position.set(s[0], s[1], s[2]); dummy.rotation.set(0, -(s[3] || 0), 0); const q = scale * (0.9 + rnd() * 0.22); dummy.scale.set(q, q * (0.95 + rnd() * 0.14), q); if (k >= 3) dummy.position.y += dummy.scale.y * 0.85; dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, cols[Math.floor(rnd() * cols.length)]); }); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; scene.add(m); return m; };
    const crowdM = Ink.material({ batch: true, crowd: true, shade: 0.74, id: 1100 }); crowdM.defines.STAND = ''; for (const k of [0, 1, 2]) place(k, seats.filter((_, i) => (i * 7 + (i >> 3)) % 3 === k), crowdM, 1.42);
    const deckM = Ink.material({ batch: true, crowd: true, shade: 0.16, id: 1500 });
    geos.push(person(0, true), person(2, true));
    place(3, [[-8.3, H, -3.8, -0.6], [8.4, H, -3.6, 0.6]], deckM, 1.02);
    place(4, [[-8.3, H, -1.7, -0.9], [8.32, H, -1.5, 0.85]], deckM, 0.91);
    const words = ['AUF GEHT’S', 'HÖHER', 'HEUSI!', 'LÄUFT!', 'GUDE']; out.signs = words.map((t, i) => { const s = seats[Math.floor((i + 0.4) / words.length * 50) + (i % 3) * 55]; const tex = canvasTex(1024, 256, (x, w, h) => { x.fillStyle = [BONE, '#c9a06a', BLOOD, '#c9a06a', BONE][i]; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(14,10,28,.16)'; for (let j = 0; j < 30; j++) x.fillRect(rnd() * w, rnd() * h, 30 + rnd() * 120, 3); blockText(x, t, w / 2, h / 2 + 24, 176, i === 2 ? BONE : INK, null, 0, w - 80); }); const m = mesh(P.plane(4.4, 1.1), Ink.material({ map: tex, id: 1700 + i, shade: 0.16, double: true }), { at: [s[0], s[1] + 2.75, s[2] + 0.5], rot: [0, -s[3] * 0.6, 0], cast: false, receive: false }); m.userData = { y: s[1] + 2.75, ph: i * 1.7 }; return m; });

    // ---- Sky ------------------------------------------------------------------------------------
    const sky = { uTop: { value: new T.Color() }, uMid: { value: new T.Color() }, uLow: { value: new T.Color() }, uLn: { value: new T.Color() }, uSunC: { value: new T.Color() }, uSunP: { value: new T.Vector3(0, 0.3, -1) }, uNight: { value: 0 } };
    const dome = new T.Mesh(new T.SphereGeometry(190, 32, 20), new T.ShaderMaterial({ glslVersion: T.GLSL3, side: T.BackSide, depthWrite: false, uniforms: sky, vertexShader: 'out vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `layout(location=0) out vec4 gColor;layout(location=1) out vec4 gData;in vec3 d;uniform vec3 uTop,uMid,uLow,uLn,uSunC,uSunP;uniform float uNight;
      float h21(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){vec3 v=normalize(d);float h=v.y,az=atan(v.x,-v.z);vec3 c=mix(uLow,uMid,smoothstep(.0,.2,h));c=mix(c,uTop,smoothstep(.09,.40,h));
      float s=dot(v,uSunP),r=acos(clamp(s,-1.,1.));
      float y=h*96.+.6*sin(az*5.+h*22.)+.35*sin(az*13.-h*40.),ln=abs(fract(y)-.5),w=mix(.06,.40,smoothstep(.08,.62,h))*smoothstep(.10,.34,r);c=mix(c,uLn,step(ln,w)*.86);
      c=mix(c,uSunC,1.-smoothstep(.117,.12,r));
      if(uNight>.5){vec2 q=vec2(az*38.,h*60.),g=floor(q);float k=h21(g);c=mix(c,vec3(1.,.95,.8),step(.92,k)*step(length(fract(q)-.5),.09+.1*h21(g+3.))*smoothstep(.1,.25,h));}
      gColor=vec4(c,0.);gData=vec4(0.,0.,400.,0.);}` }));
    dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);
    const cloud = k => canvasTex(1024, 512, (x, w, h) => { const puffs = [], n = 8 + k; for (let i = 0; i < n; i++) { const t = i / (n - 1); puffs.push([90 + t * (w - 180), h - 110 - Math.sin(t * Math.PI) * 130 * rnd(), 54 + 92 * Math.sin(t * Math.PI) * (0.6 + rnd() * 0.6)]); } puffs.sort((a, b) => a[1] - b[1]); x.beginPath(); x.rect(0, 0, w, h - 80); x.clip();
      for (const [px, py, r] of puffs) { x.fillStyle = '#ffffff'; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill(); x.save(); x.beginPath(); x.arc(px, py, r, 0, TAU); x.clip(); x.fillStyle = '#5c4a78'; x.beginPath(); x.arc(px + r * 0.34, py + r * 0.36, r * 0.98, 0, TAU); x.fill(); x.strokeStyle = '#ffffff'; for (let q = r * 1.25, i = 0; q > 4; q -= 8.5, i++) { x.lineWidth = Math.max(0.4, 5.4 - i * 0.42); x.beginPath(); x.arc(px + r * 0.5, py + r * 0.52, r * 1.52 - (r * 1.25 - q) , 0, TAU); x.stroke(); } x.restore(); x.lineWidth = 5; x.strokeStyle = '#1b1438'; x.beginPath(); x.arc(px, py, r, 0, TAU); x.stroke(); } });
    const cloudT = [0, 1, 2].map(cloud); out.cloudMat = cloudT.map((t, k) => Ink.material({ map: t, flat: true, id: 1800 + k, double: true }));
    out.clouds = [[-66, 25, -120, 62, 0], [50, 36, -130, 70, 1], [4, 50, -140, 78, 2], [-124, 44, -120, 72, 1], [122, 22, -118, 58, 2]].map(([x, y, z, s, k]) => { const m = mesh(P.plane(s, s / 2), out.cloudMat[k], { at: [x, y, z], cast: false, receive: false }); m.userData.x = x; return m; });
    // ---- Light -----------------------------------------------------------------------------------------
    const sun = new T.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -15; sc.right = 15; sc.top = 15; sc.bottom = -13; sc.near = 5; sc.far = 70; sun.shadow.normalBias = 0.04; sun.shadow.bias = -0.0006; scene.add(sun, sun.target); sun.target.position.set(0, 4, 0); out.sun = sun;
    const LOOKS = {
      feierabend: { label: 'Feierabend', top: 0x499be2, mid: 0xffb67d, low: 0xffdc95, ln: 0xc36668, sunC: 0xfff0c4, sunP: [-0.25, 0.24, -1], dir: [-0.52, 0.7, 0.5], tint: 0x6a4a9c, deep: 0x2a1a5e, rim: 0xff8a3c, a: 0x150e30, b: 0x6e5a9e, haze: 0xac777d, key: 0xfff4e2, cloud: 0xffedc4, night: 0, vig: 0.47 },
      regen: { label: 'Schlechtwetter', top: 0x2f4a5c, mid: 0x6d8c90, low: 0xc9cfb4, ln: 0x1c2f42, sunC: 0xe8ecd2, sunP: [0.45, 0.42, -1], dir: [0.42, 0.78, 0.46], tint: 0x4a5c94, deep: 0x16244c, rim: 0xb9d432, a: 0x0e1830, b: 0x55748a, haze: 0x5f7c84, key: 0xf2f4ea, cloud: 0xb9c6c0, night: 0, vig: 0.47 },
      flutlicht: { label: 'Flutlicht', top: 0x0b0820, mid: 0x1a1140, low: 0x4a1f58, ln: 0x2c1c5e, sunC: 0xf3e6c0, sunP: [0.42, 0.42, -1], dir: [-0.4, 0.78, 0.52], tint: 0x44349c, deep: 0x150c48, rim: 0xff3f6a, a: 0x0a0720, b: 0x4c3f8a, haze: 0x24164e, key: 0xfff6e4, cloud: 0x4a3a84, night: 1, vig: 0.9 },
    };
    // ---- The board of the crowd: where the next trick counts extra ---------------------------------------
    { const g = new T.Group(), half = Sim.SPOT.half, glow = Ink.material({ color: 0x61efbe, flat: true, id: 1700 }), add = (geo, m, at, rot) => { const x = new T.Mesh(geo, m); x.position.set(...at); if (rot) x.rotation.set(...rot); x.castShadow = false; g.add(x); return x; };
      add(P.tube(0.115, 0.115, half * 2, 14), glow, [0, 0.02, 0], [Math.PI / 2, 0, 0]);
      const face = canvasTex(768, 384, (x, w, h) => { x.fillStyle = '#61efbe'; x.fillRect(0, 0, w, h); x.fillStyle = INK; x.fillRect(0, h * 0.64, w, h * 0.36); blockText(x, 'ZUGABE', w / 2, h * 0.36, 210, INK, null, 0); blockText(x, 'PUNKTE +50 %', w / 2, h * 0.835, 104, '#61efbe', null, 0); });
      const sign = new T.Group(); g.add(sign); const put = (geo, m, at) => { const x = new T.Mesh(geo, m); x.position.set(...at); sign.add(x); };
      put(P.tube(0.035, 0.035, 1.5, 8), Ink.material({ color: 0xb98a58, id: 1702 }), [0, 0.72, -0.05]); put(P.box(1.72, 0.9, 0.05), Ink.material({ color: 0x0e0a1c, id: 1703 }), [0, 1.62, -0.02]); put(P.plane(1.62, 0.81), Ink.material({ map: face, flat: true, id: 1704 }), [0, 1.62, 0.03]);
      g.visible = false; scene.add(g); out.spot = { g, sign, glow, n: -1, t: 0 }; }
    out.LOOKS = LOOKS;
    out.setLook = name => { const l = LOOKS[name] || LOOKS.feierabend; sky.uTop.value.set(l.top); sky.uMid.value.set(l.mid); sky.uLow.value.set(l.low); sky.uLn.value.set(l.ln); sky.uSunC.value.set(l.sunC); sky.uSunP.value.set(...l.sunP).normalize(); sky.uNight.value = l.night; const k = Ink.look; k.uSun.value.set(...l.dir).normalize(); sun.position.copy(k.uSun.value).multiplyScalar(34).add(sun.target.position); k.uTint.value.set(l.tint); k.uDeep.value.set(l.deep); k.uRim.value.set(l.rim); k.uShadeA.value.set(l.a); k.uShadeB.value.set(l.b); k.uHaze.value.set(l.haze); k.uKey.value.set(l.key); Ink.print.uVig.value = l.vig; out.cloudMat.forEach(m => m.uniforms.uColor.value.set(l.cloud)); out.lamps.uniforms.uColor.value.set(l.night ? 0xffffff : 0xffc98a); return l; };
    out.update = (t, hype, spot, dt = 0) => {
      hype *= 1 - out.busy * 0.8;   // the block needs both hands for its choreography
      const o = out.spot; o.g.visible = !!spot;
      if (spot) {
        if (o.n !== spot.n) { o.n = spot.n; o.t = 0; o.g.position.set(spot.side * WALL, H, spot.z); }
        o.t += dt; const up = Math.min(1, o.t / 0.3), pop = up * (1 + 0.25 * Math.sin(up * Math.PI));
        o.sign.position.set(spot.side * 1.55, (pop - 1) * 1.6, 0); o.sign.rotation.set(0, -spot.side * 0.28, Math.sin(t * 3.1) * 0.05); o.sign.scale.setScalar(Math.max(0.01, pop));
        o.glow.uniforms.uColor.value.setHex(Math.sin(t * 7) > 0 ? 0x61efbe : 0xb9ffe6);
      }
      Ink.look.uTime.value = t; Ink.look.uHype.value = hype;
      for (const s of out.signs) { s.position.y = s.userData.y + Math.abs(Math.sin(t * 4 + s.userData.ph)) * (0.06 + hype * 0.6) - out.busy * 3; s.visible = out.busy < 0.95; s.rotation.z = Math.sin(t * 2.4 + s.userData.ph) * (0.03 + hype * 0.08); }
      out.banner.position.y = out.banner.userData.y + Math.sin(t * 2.2) * 0.05 + Math.abs(Math.sin(t * 4)) * hype * 0.22; out.banner.rotation.z = Math.sin(t * 1.7) * (0.004 + hype * 0.008);
      out.clouds.forEach((c, i) => { c.position.x = c.userData.x + Math.sin(t * 0.02 + i) * 6; });
    };
    return out;
  }
  return { build, canvasTex, blockText, spray, mark, Z0, Z1, BONE, INK, BLOOD, ACID, LIME };
})();
