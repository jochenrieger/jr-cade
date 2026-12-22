/* The riders: lanky streetwear figures posed by two-bone IK. Pose targets come from the simulation state,
   springs only smooth the drawing. The flannel, the braid and the swoosh are decoration without any rules. */
const Rider = (() => {
  'use strict';
  const T = THREE, { P } = Ink, Sim = FlowSim, { WALL } = Sim, TAU = Math.PI * 2;
  const V = (x, y, z) => new T.Vector3(x, y, z), clamp = Sim.clamp, lerp = Sim.lerp;
  const SCALE = 1.14, COM = 1.15, LEG = 0.5, ARM = 0.345;
  const CAST = {
    kalle: { name: 'Kalle', line: 'Redet nicht viel. Fährt höher.', skin: 0xd9966a, top: 0xe9dfc8, sleeve: 0xe9dfc8, fore: 0xe9dfc8, pants: 0x3b335c, shoe: 0xc2182f, sole: 0xf3ead6, deck: 0xb9d432, print: '#c2182f', cloth: ['#c2182f', '#2a1220', '#e2662e'], hair: 0x3a2018, brow: '#241410', look: 'beanie', hat: 0xb9d432, shades: true },
    mira: { name: 'Mira', line: 'Zeigt dir ihren liebsten Grab.', skin: 0x8f5638, top: 0xc2182f, sleeve: 0xc2182f, fore: 0xc2182f, pants: 0x231c3c, shoe: 0xf3ead6, sole: 0xb9d432, deck: 0xf3ead6, print: '#f3ead6', cloth: ['#3f4a86', '#120e22', '#8fa0d8'], hair: 0x1a1226, brow: '#120c1c', look: 'braid' },
    heinz: { name: 'Heinz, 61', line: 'Stand hier schon, als das noch Acker war.', skin: 0xcf8c66, top: 0x3f5c8c, sleeve: 0xcf8c66, fore: 0xcf8c66, pants: 0x2a2436, shoe: 0x231c3c, sole: 0xf3ead6, deck: 0xc2182f, print: '#e9dfc8', cloth: ['#6f7a34', '#1a1c12', '#c9b86a'], hair: 0xcfc8c4, brow: '#a8a09c', look: 'bandana', hat: 0xc2182f, shades: true },
    kern: { name: 'Der Kern', line: 'Niemand weiß, wer unter der Maske steckt.', skin: 0xe9dfc8, top: 0x2a2342, sleeve: 0x2a2342, fore: 0x2a2342, pants: 0x1c1730, shoe: 0xb9d432, sole: 0x0e0a1c, deck: 0xe2662e, print: '#b9d432', cloth: ['#c2182f', '#4a0a1c', '#ff5a4a'], hair: 0x2a2342, brow: '#0e0a1c', look: 'mask' },
  };

  // ---- Head and face -------------------------------------------------------------------------------
  function skull(geo, s = 1) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < 0) { const t = -y; x *= 1 - 0.3 * t * t * t - 0.04 * t; z = z * (1 - 0.14 * t * t) + (z > -0.35 ? 0.17 : 0.02) * t * t; } else { x *= 1 - 0.05 * y; z -= 0.06 * y; } p.setXYZ(i, x * 0.188 * s, y * 0.232 * s, z * 0.216 * s); } geo.computeVertexNormals(); return Ink.hatch(geo, (x, y, z) => y * 0.8 + x * 0.55 + z * 0.1); }
  const FACES = { cool: { e: 0.5, b: 0.1, m: 'smirk' }, focus: { e: 0.42, b: 0.45, m: 'line' }, yell: { e: 0.7, b: 0.35, m: 'open' }, pain: { e: 0, b: 0.6, m: 'teeth' }, daze: { e: 0.22, b: -0.4, m: 'slack' }, grin: { e: 0.4, b: 0.12, m: 'grin' }, fury: { e: 0.62, b: 0.7, m: 'open' } };
  function drawFace(x, w, h, c, f) {
    const ink = '#0e0a1c', cx = w / 2, ey = h * 0.4, my = h * 0.755; x.lineCap = 'round'; x.lineJoin = 'round';
    if (c.look === 'mask') { // half skull, half fruit
      x.fillStyle = '#c2182f'; x.fillRect(cx, 0, w / 2, h); x.fillStyle = ink; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(cx + s * 26, ey + 16); x.lineTo(cx + s * 60, ey - 46); x.lineTo(cx + s * 156, ey - 58 + f.b * 20); x.lineTo(cx + s * 150, ey + 26); x.lineTo(cx + s * 88, ey + 52); x.closePath(); x.fill(); } x.fillStyle = '#ff5a4a'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * 98, ey, 30, 5 + f.e * 16, s * -0.22, 0, TAU); x.fill(); }
      x.fillStyle = ink; x.beginPath(); x.moveTo(cx - 6, h * 0.55); x.lineTo(cx - 30, h * 0.63); x.lineTo(cx - 4, h * 0.62); x.moveTo(cx + 6, h * 0.55); x.lineTo(cx + 30, h * 0.63); x.lineTo(cx + 4, h * 0.62); x.fill(); x.fillRect(cx - 116, my - 26, 232, f.m === 'open' ? 84 : 58); x.fillStyle = '#f3ead6'; for (let i = -4; i <= 4; i++) { x.fillRect(cx + i * 25 - 10, my - 24, 20, 24); x.fillRect(cx + i * 25 - 10, my + (f.m === 'open' ? 34 : 8), 20, 22); } return;
    }
    for (const s of [-1, 1]) {
      const X = cx + s * w * 0.185; x.save(); x.translate(X, ey); x.scale(s, 1);
      if (!c.shades) { const o = f.e * 34; x.fillStyle = 'rgba(14,10,28,.55)'; x.beginPath(); x.moveTo(-58, -6); x.quadraticCurveTo(0, -50, 62, -16); x.lineTo(46, 6); x.lineTo(-50, 8); x.fill(); if (o > 2) { x.fillStyle = '#f6efe0'; x.beginPath(); x.moveTo(-50, 8); x.quadraticCurveTo(-4, -o * 1.2, 52, -4); x.quadraticCurveTo(14, o * 0.8, -50, 8); x.fill(); x.save(); x.clip(); x.fillStyle = ink; x.beginPath(); x.arc(-2, -3, 17, 0, TAU); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(-8, -10, 5, 0, TAU); x.fill(); x.restore(); } x.strokeStyle = ink; x.lineWidth = 13; x.beginPath(); x.moveTo(-54, 10); x.quadraticCurveTo(-4, -o * 1.25 - 2, 58, -8); x.lineTo(74, -20); x.stroke(); x.lineWidth = 5; x.beginPath(); x.moveTo(-30, 22); x.quadraticCurveTo(10, 28, 42, 12); x.stroke(); }
      x.fillStyle = c.brow; x.strokeStyle = ink; x.lineWidth = 5; const d = f.b * 26; x.beginPath(); x.moveTo(-62, -36 + d); x.lineTo(-50, -62 + d); x.lineTo(34, -78 - d * 0.3); x.lineTo(80, -46 - d * 0.3); x.lineTo(28, -58 - d * 0.2); x.closePath(); x.fill(); x.stroke();
      x.lineWidth = 5; x.beginPath(); for (let i = 0; i < 4; i++) { x.moveTo(74 + i * 13, 64 + i * 15); x.lineTo(28 + i * 15, 92 + i * 20); } x.stroke(); x.restore(); // cheekbone
    }
    x.strokeStyle = x.fillStyle = ink; x.lineWidth = 7; x.beginPath(); x.moveTo(cx - 24, h * 0.605); x.lineTo(cx - 10, h * 0.622); x.moveTo(cx + 24, h * 0.605); x.lineTo(cx + 10, h * 0.622); x.stroke(); x.lineWidth = 5; x.beginPath(); x.moveTo(cx - 46, h * 0.6); x.quadraticCurveTo(cx - 84, h * 0.67, cx - 88, h * 0.73); x.moveTo(cx + 46, h * 0.6); x.quadraticCurveTo(cx + 84, h * 0.67, cx + 88, h * 0.73); x.stroke();
    if (c.look === 'beanie') { x.fillStyle = 'rgba(14,10,28,.75)'; for (let i = 0; i < 170; i++) { const a = (i * 0.618) % 1, b = (i * 0.381) % 1; const px = cx + (a - 0.5) * w * 0.86, py = h * (0.69 + b * 0.3); if (Math.hypot((px - cx) / 90, (py - my) / 26) > 1) x.fillRect(px, py, 5, 8); } }
    if (c.look === 'braid') { x.lineWidth = 7; x.beginPath(); x.moveTo(cx + 130, ey - 96); x.lineTo(cx + 112, ey - 20); x.moveTo(cx + 128, ey - 66); x.lineTo(cx + 140, ey - 58); x.stroke(); x.fillStyle = '#7a1a2c'; }
    const M = f.m; x.lineWidth = 11;
    if (M === 'open') { x.beginPath(); x.moveTo(cx - 70, my - 22); x.lineTo(cx + 74, my - 28); x.lineTo(cx + 50, my + 50); x.lineTo(cx - 40, my + 54); x.closePath(); x.fillStyle = '#3a0818'; x.fill(); x.save(); x.clip(); x.fillStyle = '#f6efe0'; x.fillRect(cx - 80, my - 34, 170, 26); x.fillRect(cx - 80, my + 40, 170, 20); x.restore(); x.stroke(); }
    else if (M === 'teeth' || M === 'grin') { x.beginPath(); x.moveTo(cx - 72, my - (M === 'grin' ? 24 : 12)); x.quadraticCurveTo(cx, my - 4, cx + 78, my - (M === 'grin' ? 34 : 14)); x.lineTo(cx + 58, my + 20); x.quadraticCurveTo(cx, my + 34, cx - 52, my + 22); x.closePath(); x.fillStyle = '#f6efe0'; x.fill(); x.stroke(); x.lineWidth = 5; x.beginPath(); x.moveTo(cx - 64, my + 3); x.lineTo(cx + 68, my + 0); for (let i = -2; i <= 2; i++) { x.moveTo(cx + i * 25, my - 12); x.lineTo(cx + i * 25, my + 24); } x.stroke(); }
    else { x.beginPath(); if (M === 'smirk') { x.moveTo(cx - 56, my + 4); x.quadraticCurveTo(cx + 10, my + 14, cx + 66, my - 22); x.moveTo(cx + 74, my - 34); x.lineTo(cx + 66, my - 8); } else if (M === 'slack') { x.moveTo(cx - 50, my + 12); x.quadraticCurveTo(cx, my - 14, cx + 50, my + 14); } else { x.moveTo(cx - 54, my); x.lineTo(cx + 56, my - 4); } x.stroke(); x.lineWidth = 6; x.beginPath(); x.moveTo(cx - 20, my + 34); x.lineTo(cx + 24, my + 32); x.stroke(); }
  }

  function create(scene) {
    const root = new T.Group(), flip = new T.Group(), spin = new T.Group(), body = new T.Group(), board = new T.Group(); scene.add(root); root.add(flip); flip.add(spin); spin.add(body, board); flip.position.y = COM; body.position.y = board.position.y = -COM;
    const add = (geo, m, parent = body, at, rot, scale) => { const x = new T.Mesh(geo, m); x.castShadow = true; x.receiveShadow = false; if (at) x.position.set(...at); if (rot) x.rotation.set(...rot); if (scale) x.scale.set(...scale); parent.add(x); return x; };
    let id = 600; const mk = (color, extra) => Ink.material(Object.assign({ color, weight: 1, id: id++ }, extra));
    const torsoT = World.canvasTex(1024, 512, () => {}), plaidT = World.canvasTex(256, 512, () => {}), faceT = World.canvasTex(512, 512, () => {});
    const M = { skin: mk(0), top: mk(0), torso: mk(0xffffff, { map: torsoT }), sleeve: mk(0), fore: mk(0), pants: mk(0), shoe: mk(0), sole: mk(0), cloth: mk(0xffffff, { map: plaidT, double: true }), deck: mk(0), hair: mk(0), braid: mk(0, { double: true }), wheel: mk(0xf3ead6), truck: mk(0x9a90b4), grip: mk(0x15102a), lens: mk(0x15102a), shine: mk(0xf3ead6, { flat: true }), graphic: mk(0x0e0a1c) };
    for (const k of ['torso', 'sleeve']) M[k].uniforms.uId.value = M.top.uniforms.uId.value;
    let cast = null, headTop = null; const parts = {};

    { // Board: 8.5 inch popsicle, inked underside
      const s = new T.Shape(), w = 0.135, l = 0.4; s.moveTo(-l, -w); s.lineTo(l, -w); s.absarc(l, 0, w, -Math.PI / 2, Math.PI / 2); s.lineTo(-l, w); s.absarc(-l, 0, w, Math.PI / 2, Math.PI * 1.5);
      const layer = (d, y) => { const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.max(0, Math.abs(p.getX(i)) - 0.34); p.setY(i, p.getY(i) + k * k * 1.6 + k * 0.14); } g.computeVertexNormals(); return Ink.hatch(g, (x, y, z) => x * 0.8 + z * 0.5); };
      add(layer(0.018, 0.186), M.grip, board); add(layer(0.032, 0.154), M.deck, board); for (const x of [-0.225, 0.225]) add(P.box(0.028, 0.008, 0.25), M.graphic, board, [x, 0.151, 0], [0, 0.3, 0]);
      // Sticker of the Enthusiasten between the trucks: seen in the menu, in flips and in grabs
      add(P.plane(0.36, 0.18), mk(0xffffff, { map: World.canvasTex(512, 256, (x, w, h) => { x.fillStyle = World.BONE; x.fillRect(0, 0, w, h); x.fillStyle = World.INK; x.fillRect(12, 12, w - 24, h - 24); World.blockText(x, 'HEUSENSTAMM', w / 2, h * 0.31, 104, World.BONE, null, 0, w - 56); World.blockText(x, 'ENTHUSIASTEN', w / 2, h * 0.73, 104, World.LIME, null, 0, w - 56); }), double: true }), board, [0, 0.1505, 0], [Math.PI / 2, 0, 0.06]);
      for (const x of [-0.31, 0.31]) { add(P.box(0.09, 0.06, 0.13), M.truck, board, [x, 0.125, 0]); add(P.tube(0.018, 0.018, 0.3, 8), M.truck, board, [x, 0.085, 0], [Math.PI / 2, 0, 0]); for (const z of [-0.125, 0.125]) add(P.tube(0.06, 0.06, 0.068, 14), M.wheel, board, [x, 0.06, z], [Math.PI / 2, 0, 0]); }
    }
    // Torso with hood; the prints live in the texture
    const tg = new T.LatheGeometry([[0.02, -0.1], [0.205, -0.09], [0.215, -0.02], [0.2, 0.12], [0.232, 0.28], [0.268, 0.4], [0.262, 0.46], [0.2, 0.53], [0.1, 0.575], [0.02, 0.58]].map(p => new T.Vector2(...p)), 30); tg.rotateY(Math.PI); tg.scale(1, 1, 0.6); tg.computeVertexNormals(); parts.torso = add(Ink.hatch(tg, (x, y) => y + x * 0.35), M.torso);
    parts.hood = new T.Group(); parts.torso.add(parts.hood); add(P.torus(0.115, 0.05, TAU, 20), M.top, parts.hood, [0, 0.54, 0.0], [Math.PI / 2 - 0.25, 0, 0], [1.1, 0.95, 1]); add(P.ball(0.15, 1.05, 0.95, 0.6, 14), M.top, parts.hood, [0, 0.46, -0.15]); for (const s of [-1, 1]) add(P.tube(0.007, 0.007, 0.11, 5), M.sole, parts.hood, [s * 0.052, 0.475, 0.15], [-0.35, 0, s * 0.12]);
    parts.hips = add(P.ball(0.185, 1.08, 0.8, 0.78, 16), M.pants); add(P.torus(0.2, 0.035, TAU, 24), M.cloth, parts.torso, [0, -0.07, 0], [Math.PI / 2, 0, 0], [1.02, 0.68, 1.3]); parts.neck = add(P.tube(0.062, 0.075, 0.2, 10), M.skin, parts.torso, [0, 0.6, 0.01]);
    const limb = (r1, r2, m) => add(P.limb(r1, r2), m), joint = (r, m, ...s) => add(P.ball(r, ...(s.length ? s : [1, 1, 1]), 14), m);
    const shoeG = (() => { const s = new T.Shape(); s.moveTo(-0.115, 0.03); s.lineTo(0.2, 0.03); s.quadraticCurveTo(0.225, 0.075, 0.17, 0.095); s.lineTo(0.09, 0.12); s.quadraticCurveTo(0.05, 0.15, 0.045, 0.215); s.lineTo(-0.085, 0.215); s.quadraticCurveTo(-0.13, 0.12, -0.115, 0.03); const g = P.extrude(s, 0.088, 0.014); g.translate(0, 0, -0.044); return g; })(), soleG = (() => { const s = new T.Shape(); s.moveTo(-0.13, -0.012); s.lineTo(0.19, -0.012); s.quadraticCurveTo(0.235, 0.0, 0.222, 0.036); s.lineTo(-0.135, 0.036); s.closePath(); const g = P.extrude(s, 0.112, 0.008); g.translate(0, 0, -0.056); return g; })();
    const foot = () => { const g = new T.Group(); body.add(g); const k = new T.Group(); g.add(k); k.position.y = -0.1; add(shoeG, M.shoe, k); add(soleG, M.sole, k); for (let i = 0; i < 3; i++) add(P.box(0.022, 0.012, 0.075), M.sole, k, [0.072 + i * 0.026, 0.142 - i * 0.02, 0], [0, 0, -0.5]); return g; };
    const hand = () => { const g = new T.Group(); body.add(g); add(P.ball(0.062, 0.85, 1.15, 0.62, 12), M.skin, g, [0, 0.045, 0]); for (let i = 0; i < 3; i++) add(P.ball(0.026, 1, 1.9, 1, 8), M.skin, g, [(i - 1) * 0.036, 0.12, 0.012], [0.35, 0, -(i - 1) * 0.12]); add(P.ball(0.026, 1, 1.7, 1, 8), M.skin, g, [0.062, 0.06, 0.03], [0, 0, -0.8]); return g; };
    const legs = [0, 1].map(() => ({ a: limb(0.096, 0.122, M.pants), b: limb(0.128, 0.098, M.pants), k: joint(0.101, M.pants), f: foot(), l: LEG })), arms = [0, 1].map(() => ({ a: limb(0.066, 0.084, M.sleeve), b: limb(0.062, 0.072, M.fore), k: joint(0.073, M.sleeve), s: joint(0.094, M.sleeve), f: hand(), l: ARM })), pocket = [0, 1].map(() => add(P.box(0.13, 0.15, 0.04), M.pants));
    const head = new T.Group(); body.add(head); const HS = 0.93; add(skull(new T.SphereGeometry(1, 30, 24), HS), M.skin, head); add(P.tube(0.012, 0.04, 0.115, 4), M.skin, head, [0, -0.025, 0.232], [-0.3, Math.PI / 4, 0]); for (const s of [-1, 1]) add(P.ball(0.042, 0.45, 1.25, 0.8, 10), M.skin, head, [s * 0.205, 0.0, -0.01]);
    { const patch = skull(new T.SphereGeometry(1, 34, 28, Math.PI / 2 - 1.0, 2.0, 0.75, 1.7), HS * 1.012), m = mk(0xffffff, { map: faceT }); m.uniforms.uId.value = M.skin.uniforms.uId.value; add(patch, m, head).castShadow = false; }

    let expr = ''; function setFace(name) { if (name === expr) return; expr = name; faceT.redraw((x, w, h) => drawFace(x, w, h, cast, FACES[name] || FACES.cool)); }
    function setCast(name) {
      cast = CAST[name] || CAST.kalle; const set = (m, c) => m.uniforms.uColor.value.set(c); for (const k of ['skin', 'top', 'sleeve', 'fore', 'pants', 'shoe', 'sole', 'deck', 'hair']) set(M[k], cast[k]); set(M.braid, cast.hair); const hex = c => '#' + c.toString(16).padStart(6, '0');
      torsoT.redraw((x, w, h) => { x.fillStyle = hex(cast.top); x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(14,10,28,.9)'; if (cast.look !== 'beanie') { x.fillRect(w / 2 - 4, 0, 8, h); for (const s of [-1, 1]) { x.save(); x.translate(w / 2 + s * 92, h * 0.63); x.rotate(s * 0.25); x.fillRect(-34, 0, 68, 8); x.restore(); } } else { World.mark(x, w / 2, h * 0.47, 66, cast.print); x.lineWidth = 7; x.strokeStyle = 'rgba(14,10,28,.85)'; x.beginPath(); x.moveTo(w / 2 - 110, h * 0.92); x.lineTo(w / 2 - 76, h * 0.68); x.lineTo(w / 2 + 76, h * 0.68); x.lineTo(w / 2 + 110, h * 0.92); x.stroke(); } if (cast.look === 'bandana') { x.fillStyle = hex(0xe9dfc8); x.beginPath(); x.moveTo(w / 2 - 46, 0); x.lineTo(w / 2 + 46, 0); x.lineTo(w / 2 + 30, h); x.lineTo(w / 2 - 30, h); x.fill(); } for (const cx of [0, w]) { World.mark(x, cx, h * 0.42, 118, cast.print); } x.fillStyle = 'rgba(14,10,28,.8)'; x.fillRect(0, h - 40, w, 7); });
      plaidT.redraw((x, w, h) => { const [a, b, c] = cast.cloth; x.fillStyle = a; x.fillRect(0, 0, w, h); x.globalAlpha = 0.72; x.fillStyle = b; for (let i = 0; i < 3; i++) x.fillRect(i * 96 + 8, 0, 40, h); for (let i = 0; i < 6; i++) x.fillRect(0, i * 92 + 10, w, 42); x.globalAlpha = 1; x.fillStyle = c; for (let i = 0; i < 3; i++) x.fillRect(i * 96 + 66, 0, 7, h); for (let i = 0; i < 6; i++) x.fillRect(0, i * 92 + 70, w, 7); });
      if (headTop) head.remove(headTop); headTop = new T.Group(); head.add(headTop); const put = (g, m, at, rot, sc) => add(g, m, headTop, at, rot, sc), hat = cast.hat ? mk(cast.hat) : null; id = 640; parts.hood.visible = cast.look !== 'bandana';
      if (cast.shades) { const s = new T.Shape(); s.moveTo(-0.055, 0.03); s.lineTo(0.06, 0.036); s.lineTo(0.05, -0.024); s.quadraticCurveTo(0, -0.045, -0.044, -0.022); s.closePath(); for (const k of [-1, 1]) { const g = P.extrude(s, 0.014, 0.004); put(g, M.lens, [k * 0.079, 0.045, 0.212], [0, k * 0.42, 0], [k, 1, 1]); put(P.box(0.013, 0.05, 0.004), M.shine, [k * 0.079 - 0.014, 0.047, 0.236], [0, k * 0.42, 0.5]); put(P.box(0.014, 0.022, 0.2), M.lens, [k * 0.186, 0.06, 0.09], [0, k * -0.12, 0]); } put(P.box(0.06, 0.014, 0.014), M.lens, [0, 0.06, 0.238]); }
      if (cast.look === 'beanie') { put(P.dome(0.222, 0.96, 1.08, 1.04, 26, 0.5), hat, [0, 0.078, -0.016], [-0.14, 0, 0]); put(P.torus(0.206, 0.03, TAU, 28), hat, [0, 0.095, -0.008], [Math.PI / 2 - 0.14, 0, 0], [0.96, 1.02, 1.5]); for (const s of [-1, 1]) put(P.ball(0.07, 0.4, 1.1, 0.9, 8), M.hair, [s * 0.195, -0.0, -0.06]); }
      if (cast.look === 'braid') { put(P.dome(0.236, 0.94, 1.08, 1.06, 26, 0.5), M.hair, [0, 0.05, -0.03], [-0.5, 0, 0]); for (let i = 0; i < 6; i++) put(P.ball(0.085, 0.62, 0.62, 1.5, 9), M.hair, [-0.1 + i * 0.042, 0.215 - Math.abs(i - 2) * 0.012, 0.03 - i * 0.012], [0.45, 0.35, 0]); put(P.ball(0.078, 1, 1, 1, 12), M.hair, [0, 0.14, -0.25]); for (const s of [-1, 1]) put(P.torus(0.03, 0.007, TAU, 12), M.wheel, [s * 0.215, -0.07, 0]); }
      if (cast.look === 'bandana') { put(P.dome(0.236, 0.96, 0.98, 1.04, 26, 0.46), hat, [0, 0.07, -0.014], [-0.16, 0, 0]); for (const s of [-1, 1]) put(P.ball(0.045, 1.6, 0.7, 0.6, 8), hat, [s * 0.05, 0.05, -0.26], [0, 0, s * 0.5]); for (const s of [-1, 1]) for (let j = 0; j < 3; j++) put(P.ball(0.075, 0.5, 1.1, 0.9, 8), M.hair, [s * 0.19, -0.02 - j * 0.05, -0.05 - j * 0.05]); const b = put(P.ball(0.15, 1.02, 1.35, 0.7, 18), M.hair, [0, -0.225, 0.118], [0.22, 0, 0]); put(P.tube(0.09, 0.008, 0.2, 7), M.hair, [0, -0.4, 0.12]); for (const s of [-1, 1]) put(P.ball(0.05, 1.6, 0.62, 0.6, 9), M.hair, [s * 0.05, -0.108, 0.236], [0, s * 0.3, s * -0.32]); }
      if (cast.look === 'mask') { put(P.dome(0.268, 0.98, 1.1, 1.06, 28, 0.6), M.top, [0, 0.045, -0.055], [-0.5, 0, 0]); put(P.torus(0.232, 0.038, TAU, 28), M.top, [0, 0.0, 0.045], [-0.2, 0, 0], [0.98, 1.22, 1]); }
      cloth[3].on = cast.look === 'braid'; expr = ''; setFace('cool');
    }

    // ---- Posing -------------------------------------------------------------------------------------
    const cur = { px: 0, py: 1.1, pz: 0, lean: 0.1, twist: 0, head: 0, nod: 0, turn: 0, lx: -0.6, ly: 1.3, lz: 0.1, rx: 0.6, ry: 1.3, rz: 0.1, fx: 0.3, fy: 0.3, fz: 0, gx: -0.3, gy: 0.3, gz: 0, bx: 0, by: 0, bz: 0, br: 0, bp: 0, bw: 0 }, tgt = Object.assign({}, cur);
    const D = V(0, 0, 0), UP = V(0, 1, 0);
    const stretchTo = (m, a, b) => { D.subVectors(b, a); const l = D.length() || 1e-4; m.position.addVectors(a, b).multiplyScalar(0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(UP, D.divideScalar(l)); };
    function ik(l, from, to, pole) {
      D.subVectors(to, from); const len = clamp(D.length(), 0.06, l.l * 2 * 0.999), dir = D.clone().normalize(), end = from.clone().addScaledVector(dir, len), k = len / 2, h = Math.sqrt(Math.max(0, l.l * l.l - k * k));
      const side = pole.clone().addScaledVector(dir, -pole.dot(dir)); if (side.lengthSq() < 1e-6) side.set(0, 0, 1); side.normalize(); const mid = from.clone().addScaledVector(dir, k).addScaledVector(side, h);
      stretchTo(l.a, from, mid); stretchTo(l.b, mid, end); l.k.position.copy(mid); l.f.position.copy(end); if (l.s) l.s.position.copy(from); return mid;
    }
    function solve() {
      const c = cur, pel = V(c.px, c.py, c.pz), sl = Math.sin(c.lean), cl = Math.cos(c.lean), up = V(sl, cl, 0), ax = V(cl, -sl, 0), chest = pel.clone().addScaledVector(up, 0.52);
      parts.hips.position.copy(pel).addScaledVector(up, -0.02); parts.torso.position.copy(pel).addScaledVector(up, 0.06); parts.torso.rotation.set(0, c.twist, -c.lean, 'ZYX');
      head.position.copy(chest).addScaledVector(up, 0.285).add(V(0, 0, 0.035)); head.rotation.set(c.nod, c.twist * 0.5 + c.turn, c.head);
      const tw = V(ax.x * Math.cos(c.twist), ax.y * Math.cos(c.twist), -Math.sin(c.twist)), sr = chest.clone().addScaledVector(tw, 0.235).addScaledVector(up, -0.05), slh = chest.clone().addScaledVector(tw, -0.235).addScaledVector(up, -0.05);
      ik(arms[0], sr, V(c.rx, c.ry, c.rz), V(0.6, -0.8, -0.35)); ik(arms[1], slh, V(c.lx, c.ly, c.lz), V(-0.6, -0.8, -0.35)); for (const a of arms) { D.subVectors(a.f.position, a.k.position).normalize(); a.f.quaternion.setFromUnitVectors(UP, D); } arms[1].f.scale.x = -1;
      const k1 = ik(legs[0], pel.clone().add(V(0.105, -0.05, 0)), V(c.fx, c.fy, c.fz), V(0.8, 0.1, 0.95)), k2 = ik(legs[1], pel.clone().add(V(-0.105, -0.05, 0)), V(c.gx, c.gy, c.gz), V(-0.8, 0.1, 0.95)); [k1, k2].forEach((k, i) => { pocket[i].position.copy(k).lerp(legs[i].a.position, 0.55).add(V((i ? -1 : 1) * 0.09, 0, 0.03)); pocket[i].quaternion.copy(legs[i].a.quaternion); });
      // Flip around the deck itself instead of the point below its wheels.
      board.position.set(c.bx, c.by - COM + (1 - Math.cos(c.br)) * 0.17, c.bz - Math.sin(c.br) * 0.17); board.rotation.set(c.br, c.bw, c.bp, 'YZX');
      legs[0].f.rotation.set(0, -0.55, c.bp * 0.8); legs[1].f.rotation.set(0, -0.95 + (c.bw ? -1.3 : 0), c.bp * 0.8 * (c.bw ? 0 : 1)); if (c.bw) { legs[0].f.rotation.set(0, -1.0, 0); }
    }
    const set = o => Object.assign(tgt, { px: 0, py: 1.1, pz: 0, lean: 0.08, twist: 0, head: 0, nod: 0, turn: 0, lx: -0.6, ly: 1.3, lz: 0.12, rx: 0.6, ry: 1.25, rz: 0.12, fx: 0.3, fy: 0.3, fz: 0, gx: -0.3, gy: 0.3, gz: 0, bx: 0, by: 0, bz: 0, bp: 0, bw: 0 }, o);
    const GRAB = {
      Indy: () => set({ py: 0.68, lean: 0.78, twist: -0.3, rx: 0.04, ry: 0.2, rz: 0.17, lx: -0.5, ly: 1.72, lz: 0, by: 0.04, fy: 0.34, gy: 0.34, head: -0.35 }),
      Method: () => set({ py: 0.98, pz: 0.16, lean: -0.42, twist: 0.3, lx: -0.12, ly: 0.7, lz: -0.32, rx: 0.62, ry: 1.98, rz: 0.1, by: 0.42, bz: -0.3, fy: 0.72, gy: 0.72, fz: -0.28, gz: -0.28, fx: 0.24, gx: -0.36, bp: 0.35, head: 0.35 }),
      Airwalk: () => set({ py: 1.02, lean: -0.22, lx: -0.66, ly: 1.8, lz: 0, rx: 0.56, ry: 1.0, rz: 0.2, bx: 0.5, by: 0.5, bp: 0.95, bz: 0.24, fx: 0.42, fy: 0.24, fz: -0.25, gx: -0.72, gy: 0.44, gz: 0.1, head: 0.2 }),
      'Rocket Air': () => set({ py: 0.98, px: -0.3, lean: 0.5, lx: 0.2, ly: 0.94, lz: 0.2, rx: 0.36, ry: 1.04, rz: 0.04, bp: 0.95, by: 0.28, bx: 0.14, bz: 0.06, fx: 0.02, fy: 0.42, gx: -0.12, gy: 0.18, head: -0.3 }),
      Tailgrab: () => set({ py: 0.76, lean: -0.62, lx: -0.56, ly: 0.28, lz: 0.03, rx: 0.56, ry: 1.72, rz: 0.1, bp: 0.46, by: 0.1, fx: 0.34, fy: 0.6, gx: -0.24, gy: 0.3, head: 0.3 }),
    };

    // ---- Flannel, braid, swoosh ----------------------------------------------------------------------
    const SEG = 9, TR = 26, strip = (n, mat) => { const g = new T.BufferGeometry(), h = new Float32Array(n * 2), u = new Float32Array(n * 4), ix = []; for (let i = 0; i < n; i++) { h[i * 2] = h[i * 2 + 1] = i * 0.12; u.set([0, 1 - i / (n - 1), 1, 1 - i / (n - 1)], i * 4); if (i < n - 1) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('uv', new T.BufferAttribute(u, 2)); g.setAttribute('aH', new T.BufferAttribute(h, 1)); g.setIndex(ix); const m = new T.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = false; m.castShadow = true; scene.add(m); return m; };
    const pts = n => Array.from({ length: n }, () => V(0, 0, 0)), cloth = [[-0.13, 0.1, 0.085], [0.13, 0.1, 0.085], [0.0, 0.12, 0.095]].map(([dx, l, w]) => ({ p: pts(SEG), o: pts(SEG), m: strip(SEG, M.cloth), at: V(dx, 0.0, -0.13), from: parts.torso, l, w, on: true })); cloth.push({ p: pts(SEG), o: pts(SEG), m: strip(SEG, M.braid), at: V(0, 0.12, -0.27), from: head, l: 0.1, w: 0.036, on: false });
    const trailMat = Ink.material({ color: 0xf3ead6, flat: true, id: 690, double: true }), trail = { p: pts(TR), w: new Float32Array(TR), m: strip(TR, trailMat) }; trail.m.castShadow = false;
    const W1 = V(0, 0, 0), TA = V(0, 0, 0), SD = V(0, 0, 0);
    function ribbon(m, ps, width, twist, z = 0) { const pos = m.geometry.attributes.position, nor = m.geometry.attributes.normal, n = ps.length; for (let i = 0; i < n; i++) { TA.subVectors(ps[Math.min(n - 1, i + 1)], ps[Math.max(0, i - 1)]); SD.set(-TA.y, TA.x, twist * 0.6 * TA.length()); if (SD.lengthSq() < 1e-8) SD.set(1, 0, 0); SD.normalize().multiplyScalar(width(i / (n - 1), i)); pos.setXYZ(i * 2, ps[i].x + SD.x, ps[i].y + SD.y, ps[i].z + SD.z + z); pos.setXYZ(i * 2 + 1, ps[i].x - SD.x, ps[i].y - SD.y, ps[i].z - SD.z + z); nor.setXYZ(i * 2, 0.3, 0.2, 0.93); nor.setXYZ(i * 2 + 1, -0.35, -0.1, 0.93); } pos.needsUpdate = nor.needsUpdate = true; }
    let clothInit = false;
    function stepCloth(dt, t, energy) {
      cloth.forEach((c, k) => { c.m.visible = c.on; if (!c.on) return; const r0 = c.from.localToWorld(c.at.clone()); if (!clothInit || c.p[0].distanceTo(r0) > 5) { c.p.forEach((p, i) => p.copy(r0).add(V(0, -i * c.l, 0))); c.o.forEach((o, i) => o.copy(c.p[i])); }
        const h = Math.min(dt, 1 / 40); if (h > 0) for (let i = 1; i < SEG; i++) { const p = c.p[i], o = c.o[i], vx = (p.x - o.x) * 0.95, vy = (p.y - o.y) * 0.95; o.copy(p); p.x += vx + Math.sin(t * 8 + i * 0.9 + k * 2) * 0.007; p.y += vy - 9 * h * h + Math.cos(t * 7 + i + k) * 0.004; p.z += (r0.z - 0.1 - p.z) * 0.1; }
        for (let it = 0; it < 6; it++) { c.p[0].copy(r0); for (let i = 1; i < SEG; i++) { const a = c.p[i - 1], b = c.p[i]; D.subVectors(b, a); const l = D.length() || 1e-4, e = (l - c.l) / l; if (i === 1) b.addScaledVector(D, -e); else { a.addScaledVector(D, e * 0.4); b.addScaledVector(D, -e * 0.6); } } } c.p[0].copy(r0); ribbon(c.m, c.p, k === 3 ? u => c.w * (1 - u * 0.6) : u => c.w + u * 0.03, Math.sin(t * 5 + k * 2)); }); clothInit = true;
      spin.localToWorld(W1.set(0, -COM + 0.2, 0)); if (dt > 0) { for (let i = TR - 1; i > 0; i--) { trail.p[i].copy(trail.p[i - 1]); trail.w[i] = trail.w[i - 1]; } trail.p[0].copy(W1); trail.w[0] = energy; } if (trail.p[1].distanceTo(trail.p[0]) > 5) trail.p.forEach(p => p.copy(W1)); ribbon(trail.m, trail.p, (u, i) => (1 - u) * 0.15 * trail.w[i] * Math.min(1, energy * 3), 0, -0.35); trail.m.visible = energy > 0.02;
    }

    // ---- One frame ------------------------------------------------------------------------------------
    let heroOn = false, first = true; const st = { yaw: 0, ang: 0, squash: 0, sv: 0, mode: '' };
    /** view: interpolated simulation values; S: the session (read only). */
    function update(S, view, dt, t) {
      const p = S.p, k = first ? 1 : 1 - Math.exp(-dt * 20); let rate = k, face = 'cool', up = 0, energy = 0, ang = 0, ox = 0, oy = 0, yaw = 0; heroOn = false; const speed = Math.hypot(view.vx, view.vy);
      if (p.mode === 'ramp') {
        const rq = Sim.ramp(view.s); ang = Math.atan2(rq.ty, rq.tx); const c = Math.max(view.c, p.landT < 0.22 ? 1 - p.landT / 0.22 : 0.1), dir = Math.sign(p.u) || 1;
        if (p.landT < 0.5 && p.landGrade === 'wacklig') set({ py: 0.95, lean: Math.sin(t * 30) * 0.35, ly: 1.5 + Math.sin(t * 34) * 0.4, ry: 1.5 - Math.sin(t * 34) * 0.4, bp: Math.sin(t * 28) * 0.12 });
        else set({ py: lerp(1.18, 0.72, c), lean: dir * lerp(0.12, 0.62, c), lx: -0.6 + c * 0.14, ly: lerp(1.38, 0.98, c), lz: 0.05 - c * 0.2, rx: 0.6 - c * 0.14, ry: lerp(1.32, 0.98, c), rz: 0.05 - c * 0.2, head: -dir * c * 0.45, twist: -dir * 0.3, turn: dir * 0.45 });
        if (p.stroke > 0.05 && view.c < 0.6 && Sim.curved(p.s)) { tgt.py += 0.05; tgt.ly += 0.42; tgt.ry += 0.42; }
        // The board points where the carve goes, the body leans into it.
        const veer = Math.atan2(p.w, Math.max(4, speed)); yaw = -dir * veer * 1.7; tgt.pz += clamp(p.w * 0.07, -0.18, 0.18);
        face = p.landT < 0.6 && p.landGrade === 'wacklig' ? 'pain' : p.landT < 0.9 && S.combo > 2 ? 'grin' : p.crouch ? 'focus' : 'cool'; energy = p.streak > 1 ? 0.85 : clamp((speed - 9) / 8, 0, 0.45);
      } else if (p.mode === 'air') {
        const lift = clamp(Math.min(p.pops ? 1 : p.flight, view.left) / 0.41, 0, 1);
        const level = lift * lift * (3 - 2 * lift);
        ang = p.side * lerp(Math.PI / 2, 0.12, level);
        // Keep the torso inside the coping as the board levels out.
        ox = COM * SCALE * (Math.sin(ang) - p.side);
        oy = -Math.min(0.68, (view.y - Sim.H) * 0.4) * Math.cos(ang);
        if (p.pops) ox *= Math.min(1, p.flight / 0.3);
        set({ py: 0.82, lean: 0.3 * p.side, lx: -0.66, ly: 1.6 + Math.sin(t * 9) * 0.05, rx: 0.66, ry: 1.52 + Math.cos(t * 9) * 0.05, by: 0.04, fy: 0.34, gy: 0.34, head: -0.15 * p.side, turn: -0.3 * p.side });
        if (p.flight < 0.2 && !p.grabOn) set({ py: 1.12, ly: 2.05, ry: 2.05, lx: -0.44, rx: 0.44, lean: 0 });
        if (p.flipA !== p.flipT) set({ py: 0.62, lean: p.flipT > p.flipA ? -0.35 : 0.75, lx: -0.28, ly: 0.7, lz: 0.26, rx: 0.28, ry: 0.7, rz: 0.26, by: 0.06, fy: 0.36, gy: 0.36, nod: 0.3 });
        if (p.spinA !== p.spinT) set({ py: 0.86, lx: -0.14, ly: 1.2, lz: 0.28, rx: 0.16, ry: 1.1, rz: 0.3, by: 0.04, fy: 0.34, gy: 0.34, twist: 0.5, turn: 0.5 });
        if (p.kick > 0) { tgt.py += 0.12; tgt.fy += 0.24; tgt.gy += 0.24; tgt.fx = 0.36; tgt.gx = -0.36; tgt.by = -0.05; }
        if (p.grabOn) (GRAB[p.grabType] || GRAB.Indy)();
        face = p.grabOn ? 'grin' : p.flipA !== p.flipT ? 'focus' : p.vy > 5 ? 'yell' : 'cool';
        energy = Sim.busyTricks(p) ? 0.93 : 0.4;
        up = Math.abs(view.vy) / 110;
      } else if (p.mode === 'grind') {
        // The rider faces into the ramp and travels along the coping. f: which end of the board leads.
        const inn = Math.min(1, p.grindT / 0.13), out = clamp(p.dropT / Sim.COPING.drop, 0, 1), on = inn * (1 - out * out * (3 - 2 * out));
        const f = p.dirZ * p.side, wob = Math.sin(t * (p.over ? 34 : 13)) * (p.over ? 0.16 : 0.035), across = p.move === 'Boardslide';
        ang = p.side * lerp(Math.PI / 2, 0.1, on) + wob * 0.5 * on;
        yaw = across ? 0 : (-p.side * Math.PI / 2 - (p.move === 'Smith' ? 0.5 * f : 0)) * on;
        oy = (across ? -0.07 : 0.04) * on;
        set({ py: 0.9, lean: wob, lx: -0.68, ly: 1.42 + wob, rx: 0.68, ry: 1.5 - wob, lz: 0.1, rz: 0.1, turn: 0.5 * f });
        const pitch = (up, lift, shift) => { tgt.bp = f * up; tgt.by = lift; tgt.px = f * shift; tgt.lean = wob - f * up * 0.55;
          const a = lift + 0.3 + Math.sin(up) * 0.3, b = lift + 0.3 - Math.sin(up) * 0.3; tgt.fy = f > 0 ? a : b; tgt.gy = f > 0 ? b : a; };
        if (p.move === '5-0') { pitch(0.46, 0.14, -0.16); tgt.ly = f > 0 ? 1.05 : 1.75; tgt.ry = f > 0 ? 1.75 : 1.05; }
        if (p.move === 'Nosegrind') { pitch(-0.46, 0.14, 0.16); tgt.py = 0.86; tgt.ly = f > 0 ? 1.85 : 1.1; tgt.ry = f > 0 ? 1.1 : 1.85; }
        if (p.move === 'Smith') { pitch(-0.4, -0.12, -0.12); tgt.py = 0.8; tgt.lean = wob - f * 0.22; tgt.ly = 1.6; tgt.ry = 1.6; }
        if (across) { tgt.py = 0.82; tgt.lx = -0.74; tgt.rx = 0.74; tgt.ly = 1.55 + wob * 2; tgt.ry = 1.55 - wob * 2; tgt.twist = 0.25 * p.side; }
        face = p.over ? 'pain' : p.grindK > 0.6 ? 'yell' : 'grin'; energy = 0.85;
      } else if (p.mode === 'stall') {
        // The middle of the deck rests on the coping, one truck over the platform.
        const u = p.stallT / Sim.COPING.stall, e = Math.sin(Math.PI * Math.min(1, u)) ** 0.6, deep = p.move === 'Disaster';
        ang = p.side * lerp(Math.PI / 2, deep ? 0.2 : 0.42, e);
        ox = 0.175 * Math.sin(ang) * e; oy = (0.105 - 0.175 * Math.cos(ang)) * e;
        set({ py: deep ? 0.76 : 0.98, lean: p.side * (deep ? -0.35 : -0.12), lx: -0.7, ly: deep ? 1.75 : 1.45, rx: 0.7, ry: deep ? 1.75 : 1.45 });
        face = 'grin'; energy = 0.5;
      } else if (p.mode === 'plant') {
        const e = Math.min(1, p.plantT / 0.26, 1 - p.dropT / Sim.PLANT.drop);
        const wob = Math.sin(t * (p.plantT > Sim.PLANT.green ? 30 : 11)) * 0.035;
        ang = p.side * lerp(Math.PI / 2, Math.PI - 0.19 + wob, e);
        const support = p.side > 0 ? { lx: -0.5, ly: 2.21, lz: 0, rx: 0.35, ry: 0.74, rz: 0.12 }
          : { rx: 0.5, ry: 2.21, rz: 0, lx: -0.35, ly: 0.74, lz: 0.12 };
        set({ py: 1.12, lean: 0, ...support, fy: 0.3 + e * 0.32, gy: 0.3 + e * 0.32, by: e * 0.32, nod: 0.32 });
        // The outside hand carries the body at the coping. Keep the wheels clear during the pivot.
        const palm = V(-0.56 * p.side, 2.33, 0).multiplyScalar(SCALE);
        ox = -(palm.x * Math.cos(ang) - palm.y * Math.sin(ang)) * e * e;
        oy = -(palm.x * Math.sin(ang) + palm.y * Math.cos(ang)) * e;
        face = p.plantT > Sim.PLANT.green ? 'grin' : 'focus';
      } else {
        const u = p.bailT / Sim.BAIL_TIME, rq = Sim.ramp(view.s);
        // Slide down the transition on the pads. Keep the deck and knees above the surface.
        ang = Math.atan2(rq.ty, rq.tx);
        if (u < 0.7) {
          set({ py: 0.49, lean: 0.62 * Math.sign(p.u), lx: -0.65, ly: 0.21, rx: 0.65, ry: 0.21,
            fx: 0.22, gx: -0.22, fy: 0.15, gy: 0.15, bx: Math.sign(p.u) * (0.75 + u), bz: 0.32,
            by: 0.08 + 0.2 * Math.abs(Math.sin(u * 15)), bw: u * 4.5 });
          face = 'pain';
        } else { set({ py: 0.86, lean: 0.3, lx: -0.18, ly: 1.62, lz: 0.2, rx: 0.34, ry: 0.86, rz: 0.2, head: 0.2, nod: 0.3 }); face = 'daze'; }
      }
      if (st.mode !== p.mode) { if (p.mode === 'ramp' && st.mode === 'air') st.sv = -5; if (p.mode === 'air') st.sv = 4; st.mode = p.mode; }
      st.ang = ang;
      st.yaw = lerp(st.yaw, yaw, first ? 1 : 1 - Math.exp(-dt * 24)); for (const n in cur) cur[n] = lerp(cur[n], tgt[n], rate); cur.br = view.kick > 0 ? (1 - view.kick / Sim.T_KICK) * TAU : 0;

      st.sv += (-190 * st.squash - 15 * st.sv) * Math.min(dt, 0.03); st.squash += st.sv * Math.min(dt, 0.03); const sq = clamp(st.squash + up, -0.22, 0.24);
      root.position.set(view.x + ox, view.y + oy, view.z); root.rotation.set(0, 0, st.ang); root.scale.set(SCALE * (1 - sq * 0.5), SCALE * (1 + sq), SCALE * (1 - sq * 0.5)); flip.rotation.z = p.side * view.flipA; spin.rotation.y = view.spinA + st.yaw; setFace(face); solve(); first = false; root.updateMatrixWorld(true); stepCloth(dt, t, p.mode === 'air' ? energy * clamp((Math.abs(p.vy) - 1.2) / 4, 0, 1) : energy);
      trailMat.uniforms.uColor.value.set(Sim.variety(p) >= 3 ? 0xffce47 : Sim.variety(p) >= 2 ? 0x54f3c4 : p.streak > 1 ? 0xb9d432 : 0xf3ead6);
    }
    /** Title screen: weight on one leg, board in the hand, no hurry. */
    function hero(at, yaw, dt, t, mood = 'cool') {
      const b = Math.sin(t * 1.7) * 0.01; set({ px: -0.05, py: 1.05 + b, lean: -0.05, twist: 0.14, head: 0.07 + Math.sin(t * 0.7) * 0.02, nod: 0.06, turn: -0.3 + Math.sin(t * 0.5) * 0.06, fx: 0.27, fy: 0.1, fz: 0.16, gx: -0.13, gy: 0.1, gz: 0, lx: -0.22, ly: 1.13 + b, lz: 0.17, rx: 0.47, ry: 1.03 + b, rz: 0.13, bx: 0.66, by: 0.72, bz: 0.06, bp: Math.PI / 2 + 0.12, bw: -Math.PI / 2 + 0.25 });
      for (const n in cur) cur[n] = lerp(cur[n], tgt[n], heroOn ? 0.2 : 1); heroOn = true; cur.br = 0; root.position.copy(at); root.rotation.set(0, yaw, 0); root.scale.setScalar(SCALE); flip.rotation.z = 0; spin.rotation.y = 0; setFace(mood); solve(); root.updateMatrixWorld(true); stepCloth(dt, t, 0); first = true; st.ang = 0;
    }
    setCast('kalle');
    return { root, head, update, hero, setCast, setFace, reset() { first = true; clothInit = false; st.mode = ''; st.sv = st.squash = 0; trail.w.fill(0); }, get cast() { return cast; } };
  }
  return { create, CAST, FACES, drawFace, SCALE };
})();
