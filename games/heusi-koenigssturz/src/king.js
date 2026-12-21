/* König Granat: an overripe skull of a fruit on a chain. All moods are read from the simulation
   (hurt, laugh, charge, hp); update() only animates. */
const King = (() => {
  'use strict';
  const T = THREE, { P } = Ink, Sim = SturzSim, TAU = Math.PI * 2, { clamp, lerp } = Sim, R = Sim.KING_R;
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const TINT = [0xffffff, 0xb08ae0, 0xc9d0e6, 0xd6ff7a];

  function create(scene, world) {
    const root = new T.Group(), body = new T.Group(); scene.add(root); root.add(body);
    let id = 720; const mk = (color, o) => Ink.material(Object.assign({ color, weight: 0.6, id: id++ }, o));
    const add = (geo, m, parent = body, at, rot, scale) => { const x = new T.Mesh(geo, m); x.castShadow = true; x.receiveShadow = false; if (at) x.position.set(...at); if (rot) x.rotation.set(...rot); if (scale) x.scale.set(...scale); parent.add(x); return x; };
    const V = (x, y, z) => new T.Vector3(x, y, z), g2 = (dx, dy, rx, ry) => Math.exp(-(dx * dx / (rx * rx) + dy * dy / (ry * ry)));
    /** The sculpture: relative radius for a longitude a (0 = towards the camera) and a latitude f. Fruit from behind, skull from the front. */
    function relief(a, f) {
      const s = Math.abs(a), c = Math.cos(f); let r = 1 + 0.035 * Math.cos(a * 6 + 0.6) * c * c + 0.022 * Math.sin(a * 5.1 + f * 6.3) * Math.cos(f * 4.7 - a * 2.9);
      r -= 0.27 * Math.min(1, 1.35 * g2(s - 0.43, f - 0.16, 0.27, 0.2));                         // eye sockets
      r += 0.19 * g2(0, f - 0.33 - 0.42 * Math.max(0, s - 0.1), 1, 0.105) * Math.min(1, 1.2 * g2(s - 0.42, 0, 0.42, 1)); // brow ridge, angry on its own
      r += 0.14 * g2(s - 0.7, f + 0.16, 0.24, 0.13); r -= 0.13 * g2(s - 0.86, f + 0.55, 0.2, 0.3);  // cheekbones and the hollow below
      r += 0.09 * g2(0, 1, 1, 1) * 0 + 0.1 * g2(a, f + 0.06, 0.1, 0.2) - 0.13 * g2(s - 0.075, f + 0.2, 0.07, 0.1); // nose bone and nostrils
      r += 0.1 * g2(a, f + 0.56, 0.62, 0.26) + 0.12 * g2(a, f + 1.12, 0.42, 0.2) - 0.09 * g2(s - 1.25, f - 0.22, 0.25, 0.3); // muzzle, chin, temples
      return r;
    }
    /** Point on the peel at longitude a and height y (in world units above the centre). */
    const on = (a, y, k = 1) => { const f = Math.asin(clamp(y / R, -0.999, 0.999)), c = Math.cos(f), r = R * relief(a, f) * k; return V(Math.sin(a) * c * r, Math.sin(f) * r * 0.96, Math.cos(a) * c * r); };

    const peel = World.canvasTex(1024, 512, () => {}), geo = new T.SphereGeometry(R, 150, 110), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), q = on(Math.atan2(x, z), y); pos.setXYZ(i, q.x, q.y, q.z); }
    geo.computeVertexNormals(); const skinM = mk(0xffffff, { map: peel }); add(Ink.hatch(geo, (x, y, z) => y * 0.8 + x * 0.52 - z * 0.25), skinM);
    peel.redraw((x, w, h) => {
      seed = 99; x.fillStyle = '#b3142d'; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const px = rnd() * w, py = rnd() * h, r = 20 + rnd() * 90, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, i % 3 ? 'rgba(74,8,38,.5)' : 'rgba(226,102,46,.36)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); }
      for (let i = 0; i < 420; i++) { x.fillStyle = i % 4 ? 'rgba(30,6,24,.7)' : 'rgba(240,170,110,.7)'; x.beginPath(); x.ellipse(rnd() * w, rnd() * h, 0.8 + rnd() * 3, 0.8 + rnd() * 2, rnd() * 3, 0, TAU); x.fill(); }
      x.lineCap = 'round'; x.strokeStyle = '#1a0614'; for (const [px, py, l, a] of [[330, 330, 120, 1.1], [196, 395, 90, -0.5], [312, 180, 70, 0.5]]) { x.save(); x.translate(px, py); x.rotate(a); x.lineWidth = 8; x.beginPath(); x.moveTo(-l / 2, 0); x.quadraticCurveTo(0, 12, l / 2, 0); x.stroke(); x.lineWidth = 5; for (let i = 0; i < 6; i++) { const q = -l / 2 + (i + 0.5) * l / 6; x.beginPath(); x.moveTo(q - 3, -14); x.lineTo(q + 3, 16); x.stroke(); } x.restore(); } // stitched up more than once
      x.fillStyle = '#5c0520'; for (let i = 0; i < 9; i++) { const px = 150 + i * 14 + rnd() * 8, l = 60 + rnd() * 150; x.fillRect(px, 110, 4 + rnd() * 4, l); x.beginPath(); x.arc(px + 3, 110 + l, 6, 0, TAU); x.fill(); }
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(30,6,24,.75)'); g.addColorStop(0.18, 'rgba(30,6,24,0)'); g.addColorStop(0.75, 'rgba(30,6,24,0)'); g.addColorStop(1, 'rgba(30,6,24,.85)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    });
    const black = mk(0x12071a, { flat: true }), bone = mk(0xeadfc4), pith = mk(0xe8c79a), seedM = mk(0xe01f3e), seedD = mk(0x8a0c2c), browM = mk(0x8f1028), eyeM = mk(0xffc23a, { flat: true }), slit = mk(0x12071a, { flat: true }), gold = mk(0xc98a2b), iron = mk(0x5a5074), steel = mk(0x8d86a8);

    // Broken peel: the first wound is always open, the others burst with damage
    const seedG = P.ball(0.135, 0.9, 1.25, 0.9, 10), shardG = P.tube(0.01, 0.12, 0.34, 4);
    const wounds = [[-0.62, 1.42, 0.6, 13], [1.12, 0.9, 0.42, 7], [-1.12, -0.42, 0.44, 8], [0.5, 1.56, 0.46, 8], [1.08, -0.86, 0.42, 7]].map(([a, y, r, n], w) => {
      const g = new T.Group(); body.add(g); const c = on(a, y, 0.985), nrm = c.clone().normalize(); g.position.copy(c); g.quaternion.setFromUnitVectors(V(0, 0, 1), nrm); add(P.ball(r, 1.08, 0.92, 0.28, 18), black, g); for (let i = 0; i < n; i++) { const q = Math.sqrt((i + 0.4) / n) * r * 0.8, b = i * 2.4; add(seedG, i % 4 ? seedM : seedD, g, [Math.cos(b) * q, Math.sin(b) * q * 0.86, 0.12 + (1 - q / r) * 0.12], [rnd(), rnd(), rnd() * 3]); }
      const m = Math.round(r * 17); for (let i = 0; i < m; i++) { const b = i / m * TAU + rnd() * 0.3, l = 0.7 + rnd() * 0.8; add(shardG, i % 3 ? browM : pith, g, [Math.cos(b) * r * 1.0, Math.sin(b) * r * 0.86, 0.05], [0, 0, b - Math.PI / 2 + (rnd() - 0.5) * 0.5], [1.1, l, 0.6]).rotation.x = 0.5 * Math.sin(b); } g.visible = w === 0; return g;
    });

    // Crown: iron band, bent gold, driven into the fruit
    const crown = new T.Group(); body.add(crown); crown.position.set(0.1, R * 0.86, 0); crown.rotation.z = -0.12; add(P.lathe([[0.9, -0.12], [0.94, 0.0], [0.94, 0.3], [0.9, 0.36], [0.82, 0.3], [0.8, -0.1]], 30), iron, crown);
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2, h = [1.2, 0.75, 1.35, 0.5, 1.05, 0.9, 1.3, 0.7, 1.0][i], m = add(P.tube(0.012, 0.3, h, 4), gold, crown); m.position.set(Math.sin(a) * (0.86 + h * 0.1), 0.24 + h * 0.46, Math.cos(a) * (0.86 + h * 0.1)); m.rotation.set(0.2 + (i % 2) * 0.12, a, (i % 3 - 1) * 0.13, 'YXZ'); m.scale.z = 0.5; add(P.ball(0.065, 1, 1, 0.7, 8), steel, crown, [Math.sin(a + 0.35) * 0.95, 0.14, Math.cos(a + 0.35) * 0.95]); }
    add(P.torus(0.3, 0.09, TAU, 18), steel, crown, [-0.1, 0.62, 0], [0, 0.5, 0]);
    const LINKS = 46, chain = new T.InstancedMesh(P.torus(0.2, 0.062, TAU, 10), Ink.material({ color: 0x8d86a8, id: 420 }), LINKS); chain.frustumCulled = false; chain.castShadow = false; chain.receiveShadow = false; scene.add(chain); const dummy = new T.Object3D();

    // Eyes: black balls deep in the sockets with a burning slit, lids of peel that close over them
    const lidG = (() => { const g = new T.SphereGeometry(0.47, 26, 12, 0, TAU, 0, Math.PI / 2); return Ink.hatch(g, (x, y, z) => y * 0.9 + x * 0.3); })();
    const eyes = [-1, 1].map(s => { const g = new T.Group(); body.add(g); const c = on(s * 0.43, 0.3, 1); c.multiplyScalar((c.length() - 0.12) / c.length()); g.position.copy(c); g.rotation.set(0.02, s * 0.3, 0); add(P.ball(0.42, 1.02, 0.96, 0.9, 24), black, g); const pu = new T.Group(); g.add(pu); add(P.ball(0.23, 1.1, 1, 0.42, 20), eyeM, pu, [0, 0, 0.345]); const sl = add(P.ball(0.2, 0.24, 1.0, 0.42, 12), slit, pu, [0, 0, 0.4]);
      const lid = new T.Group(); g.add(lid); add(lidG, browM, lid); const low = new T.Group(); g.add(low); add(lidG, browM, low, null, [Math.PI, 0, 0]); return { g, pu, sl, lid, low, s }; });
    for (const s of [-1, 1]) add(P.ball(0.12, 0.62, 1.5, 0.6, 10), black, body, on(s * 0.085, -0.4, 0.99).toArray(), [0.2, 0, s * 0.42]);

    // Mouth: two rows of bad teeth on a wide arc; the jaw row travels with `open`
    const N = 16, SPAN = 0.92, curve = u => -0.98 + 0.42 * u * u + 0.12 * Math.abs(u), LIP = 0.2, teeth = (row, n) => Array.from({ length: n }, (_, i) => { const u = (i + 0.5) / n * 2 - 1, fang = row ? i === 2 || i === n - 3 : i === 3 || i === n - 4, w = 0.135 * (0.85 + rnd() * 0.4) * (fang ? 1.15 : 1), h = (0.3 + rnd() * 0.14 + (fang ? 0.2 : 0)) * (1 - Math.abs(u) * 0.3), g = row ? new T.CylinderGeometry(w * 0.3, w, h, 6) : new T.CylinderGeometry(w, w * 0.3, h, 6); g.scale(1, 1, 0.7); const m = add(Ink.hatch(g, (x, y) => y + x * 0.4), (row === 0 && i === 4) || (row === 1 && i === 7) ? gold : bone, body); m.userData = { u, h, r: (rnd() - 0.5) * 0.22, row }; return m; });
    const upper = teeth(0, 14), lower = teeth(1, 13), mg = new T.BufferGeometry(); mg.setAttribute('position', new T.BufferAttribute(new Float32Array((N * 2 + 1) * 7 * 3), 3)); mg.setAttribute('normal', new T.BufferAttribute(new Float32Array((N * 2 + 1) * 7 * 3).fill(0.577), 3)); mg.setAttribute('aH', new T.BufferAttribute(new Float32Array((N * 2 + 1) * 7), 1)); { const ix = []; for (let i = 0; i < N * 2; i++) for (let j = 0; j < 6; j++) { const k = i * 7 + j; ix.push(k, k + 7, k + 1, k + 1, k + 7, k + 8); } mg.setIndex(ix); } const maw = add(mg, mk(0x12071a, { flat: true, double: true })); maw.frustumCulled = false;
    const throat = Array.from({ length: 5 }, (_, i) => add(P.ball(0.17, 1, 1.2, 0.6, 8), i % 2 ? seedD : seedM));
    const lips = [0, 1].map(() => { const g = new T.TorusGeometry(1, 1, 7, N * 2, 1); return { m: add(Ink.hatch(g, (x, y) => y), browM), g }; });
    function setMouth(open, wide) {
      const p = mg.attributes.position, edge = [[], []]; for (let i = 0; i <= N * 2; i++) { const u = i / (N * 2) * 2 - 1, a = u * SPAN * wide, y = curve(u), q = 1 - u * u * u * u, e = (1 - u * u) * open * 0.9, t = on(a, y + LIP * q, 1.0), b = on(a, Math.max(-R * 0.95, y - LIP * q - e), 1.0); edge[0].push(t); edge[1].push(b); const y0 = y + LIP * q, y1 = Math.max(-R * 0.95, y - LIP * q - e); for (let j = 0; j < 7; j++) { const v = on(a, lerp(y0, y1, j / 6), 1.015); p.setXYZ(i * 7 + j, v.x, v.y, v.z); } } p.needsUpdate = true;
      lips.forEach((l, k) => { const q = l.g.attributes.position, nr = l.g.attributes.normal, h = l.g.attributes.aH, W = N * 2 + 1; for (let i = 0; i < W; i++) { const c = edge[k][i], o = c.clone().normalize(), u = i / (N * 2) * 2 - 1, r = 0.085 * (1 - 0.6 * u * u) + 0.02; for (let j = 0; j <= 7; j++) { const w = j / 7 * TAU, up = Math.cos(w), ou = -Math.sin(w), n = j * W + i; q.setXYZ(n, c.x + o.x * ou * r, c.y + up * r + o.y * ou * r, c.z + o.z * ou * r); nr.setXYZ(n, o.x * ou, up + o.y * ou, o.z * ou); h.setX(n, w * 0.16 + u * 0.1); } } q.needsUpdate = nr.needsUpdate = true; });
      for (const m of [...upper, ...lower]) { const { u, h, r, row } = m.userData, a = u * SPAN * wide * 0.96, q = 1 - u * u * u * u, e = (1 - u * u) * open * 0.9, y = curve(u) + (row ? -LIP * q - e + h * 0.4 : LIP * q - h * 0.4), c = on(a, Math.max(-R * 0.94, y), 1.02); m.position.copy(c); m.rotation.set(-Math.asin(clamp(c.y / R, -1, 1)) * 0.55, a, r + (row ? 1 : -1) * u * 0.25, 'YXZ'); }
      throat.forEach((m, i) => { const u = (i - 2) * 0.3; m.visible = open > 0.35; m.position.copy(on(u * 0.7, curve(u) - open * 0.42, 0.97)); });
    }
    // Iron mask for every third king
    const mask = new T.Group(); body.add(mask); add(P.dome(R * 1.12, 1, 0.96, 1, 36, 0.40), steel, mask, [0, 0.16, 0]); add(P.torus(R * 1.07, 0.12, TAU, 44), iron, mask, [0, 0.78, 0], [Math.PI / 2, 0, 0]); add(P.box(0.34, 1.5, 0.2), iron, mask, [0, 0.42, 1.98], [-0.05, 0, 0]); for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; add(P.tube(0.01, 0.13, 0.5, 6), gold, mask, [Math.sin(a) * R * 1.12, 0.92, Math.cos(a) * R * 1.12], [Math.cos(a) * 1.1, 0, -Math.sin(a) * 1.1]); }

    const cur = { lid: 0.8, brow: 0.4, low: 0, mo: 0.1, mw: 1, px: 0, py: 0, sq: 0, sv: 0, roll: 0, pup: 1 }, state = { mood: 'ruhig', fl: 0 }, a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0), up = V(0, 1, 0); let shown = -1;
    function update(K, look, dt, t, laughing) {
      const alive = K && K.state !== 'burst'; root.visible = chain.visible = !!alive; if (!alive) return;
      const dmg = 1 - K.hp / K.max, key = K.level * 100 + Math.round(dmg * 20); if (key !== shown) { shown = key; wounds.forEach((w, i) => (w.visible = i === 0 || dmg > (i - 0.6) / 4.4)); skinM.uniforms.uColor.value.set(TINT[(K.level - 1) % TINT.length]); browM.uniforms.uColor.value.set([0x8f1028, 0x5c2a78, 0x7a2038, 0x7a7a1c][(K.level - 1) % 4]); }
      const mood = state.mood = K.hurt < 0.75 ? 'treffer' : K.charge ? 'holt aus' : K.laugh < 1.7 || laughing ? 'lacht' : K.hp <= 1 && K.max > 1 ? 'angst' : dmg > 0.45 ? 'wut' : 'ruhig';
      const m = { treffer: { lid: 1.15, brow: -0.35, low: 0.3, mo: 0.95, mw: 0.9, pup: 0.45 }, 'holt aus': { lid: 0.7, brow: 0.45, low: 0.55, mo: 0.7, mw: 0.72, pup: 0.7 }, lacht: { lid: 0.66, brow: 0.34, low: 0.62, mo: 0.6 + Math.sin(t * 16) * 0.26, mw: 1.1, pup: 0.9 }, angst: { lid: 1.2, brow: -0.42, low: 0.1, mo: 0.34 + Math.sin(t * 46) * 0.05, mw: 1, pup: 0.35 }, wut: { lid: 0.8, brow: 0.5, low: 0.5, mo: 0.42, mw: 1.08, pup: 0.7 }, ruhig: { lid: 0.78, brow: 0.36, low: 0.35, mo: 0.16, mw: 1, pup: 1 } }[mood];
      const k = 1 - Math.exp(-dt * 14); for (const n in m) cur[n] = lerp(cur[n], m[n], k); const dx = look.x - K.x, dy = look.y - K.y, dl = Math.hypot(dx, dy, 5) || 1; cur.px = lerp(cur.px, dx / dl, k); cur.py = lerp(cur.py, dy / dl, k);
      cur.sv += (-210 * cur.sq - 9 * cur.sv) * Math.min(dt, 0.03); cur.sq += cur.sv * Math.min(dt, 0.03); const s = clamp(cur.sq, -0.3, 0.3); cur.roll = lerp(cur.roll, clamp(-K.vx * 0.045 + (mood === 'lacht' ? Math.sin(t * 16) * 0.05 : 0), -0.6, 0.6), k);
      root.position.set(K.x, K.y, -0.15); body.rotation.set(-cur.py * 0.26 + (mood === 'treffer' ? Math.sin(t * 44) * 0.07 : 0), cur.px * 0.46, cur.roll + (mood === 'angst' ? Math.sin(t * 38) * 0.025 : 0)); const puff = K.charge ? 1.09 : 1; body.scale.set((1 + s) * puff, (1 - s) * puff, (1 + s) * puff);
      for (const e of eyes) { e.pu.rotation.set(-clamp(cur.py, -0.8, 0.8) * 0.5, clamp(cur.px, -0.8, 0.8) * 0.62, 0); e.sl.scale.set(0.24 * cur.pup + 0.05, 1, 1); e.lid.rotation.set((cur.lid - 1.12) * 1.45, 0, e.s * cur.brow, 'ZYX'); e.low.rotation.set((0.95 - cur.low) * 0.8, 0, e.s * -0.12, 'ZYX'); } eyeM.uniforms.uColor.value.set(K.charge ? 0xff5a2a : K.hp <= 1 ? 0xfff2c4 : 0xffc23a);
      setMouth(Math.max(0, cur.mo), cur.mw); mask.visible = K.helm > 0; mask.rotation.z = K.helm === 1 ? 0.2 : 0; crown.visible = !mask.visible;
      a.set(world.APEX[0], world.APEX[1], world.APEX[2]); crown.localToWorld(b.set(-0.1, 0.8, 0)); d.subVectors(b, a); const l = d.length(), n = Math.min(LINKS, Math.ceil(l / 0.36)); d.divideScalar(l); for (let i = 0; i < n; i++) { dummy.position.copy(b).addScaledVector(d, -i * 0.36); dummy.quaternion.setFromUnitVectors(up, d); dummy.rotateY(i % 2 ? Math.PI / 2 : 0.25); dummy.scale.set(0.9, 1.3, 1); dummy.updateMatrix(); chain.setMatrixAt(i, dummy.matrix); } chain.count = n; chain.instanceMatrix.needsUpdate = true;
      const fl = K.hurt < 0.07 ? 0.85 : 0; if (fl !== state.fl) { state.fl = fl; body.traverse(o => { if (o.material) o.material.uniforms.uFlash.value = fl; }); }
    }
    return { root, body, update, state, impact: v => { cur.sv += v; } };
  }
  return { create };
})();
