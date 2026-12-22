/* Everything that flies around: fruit, spray cans, seeds, juice, dust, shock rings and impact slashes. */
const Props = (() => {
  'use strict';
  const T = THREE, { P, Batch } = Ink, Sim = SturzSim, TAU = Math.PI * 2, { clamp } = Sim;

  /** A cut pomegranate: peel, crown, and an open side full of seeds. */
  function fruit(skin, crownC, seedC) {
    const b = new Batch(); b.add(P.ball(0.34, 1.04, 0.96, 1, 18), skin, { id: 0 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; b.add(P.tube(0.004, 0.075, 0.24, 4), crownC, { id: 1, at: [Math.sin(a) * 0.1, 0.4, Math.cos(a) * 0.1], rot: [Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45] }); }
    b.add(P.ball(0.23, 1, 0.92, 0.32, 14), 0x1a0614, { id: 2, at: [0.06, -0.01, 0.27], rot: [0, 0.2, 0.3] }); for (let i = 0; i < 7; i++) { const q = i ? 0.115 : 0, a = i * 1.047; b.add(P.ball(0.058, 0.9, 1.2, 0.8, 7), seedC, { id: 3, at: [0.07 + Math.cos(a) * q, -0.01 + Math.sin(a) * q, 0.345], rot: [0, 0, a] }); }
    return b.geometry();
  }
  function create(scene) {
    const dummy = new T.Object3D(), col = new T.Color(), pool = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.receiveShadow = false; m.castShadow = false; scene.add(m); return m; };
    const kinds = {
      granat: pool(fruit(0xc2182f, 0xc98a2b, 0xff5a4a), Ink.material({ batch: true, id: 400 }), 60), gold: pool(fruit(0xe8b13a, 0xf3ead6, 0xc2182f), Ink.material({ batch: true, id: 400, glow: 0.25 }), 12),
      dose: (() => { const b = new Batch(); b.add(P.tube(0.27, 0.27, 0.86, 20), 0xd9d4dc, { id: 0 }); b.add(P.tube(0.275, 0.275, 0.46, 20, true), 0xb9d432, { id: 1, at: [0, -0.04, 0] }); b.add(P.tube(0.14, 0.27, 0.12, 18), 0x8d86a8, { id: 0, at: [0, 0.49, 0] }); b.add(P.tube(0.1, 0.1, 0.16, 12), 0xc2182f, { id: 2, at: [0, 0.62, 0] }); b.add(P.torus(0.27, 0.025, TAU, 20), 0x8d86a8, { id: 2, at: [0, -0.43, 0], rot: [Math.PI / 2, 0, 0] }); for (const s of [-1, 1]) b.add(P.box(0.3, 0.075, 0.02), 0x0e0a1c, { id: 3, at: [0, -0.04, 0.275], rot: [0, 0, s * 0.78] }); return pool(b.geometry(), Ink.material({ batch: true, id: 480, weight: 0.6 }), 6); })(),
      kern: pool((() => { const b = new Batch(); b.add(P.ball(0.22, 0.85, 1.25, 0.85, 12), 0xff2f57, { id: 0 }); b.add(P.ball(0.06, 1, 1.4, 0.6, 6), 0xffffff, { id: 0, at: [-0.07, 0.09, 0.15] }); return b.geometry(); })(), Ink.material({ batch: true, id: 520 }), 40),
    };
    const shots = pool(P.ball(0.34, 1.35, 0.85, 0.85, 14), Ink.material({ color: 0xffffff, id: 560, weight: 0.6, glow: 0.3 }), 12), sparks = pool(P.ball(0.13, 1, 1, 1, 6), Ink.material({ color: 0xffe08a, flat: true, id: 590 }), 6);
    const bits = [], MAX = 220, balls = pool(P.ball(1, 1, 1, 1, 9), Ink.material({ color: 0xffffff, id: 200 }), MAX);
    for (const m of [balls, shots]) { m.setColorAt(0, col.set(0xffffff)); }
    // Impact slashes: a handful of long shards, ink behind bone or blood
    const slash = (n, r, j) => { const s = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.sin(i * 5.1 + j) * 0.24, l = r * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.7 + j))), w = 0.1 + 0.07 * Math.abs(Math.cos(i * 3.3 + j)); const q = new T.Shape(); q.moveTo(Math.cos(a - w) * 0.2, Math.sin(a - w) * 0.2); q.lineTo(Math.cos(a) * l, Math.sin(a) * l); q.lineTo(Math.cos(a + w) * 0.2, Math.sin(a + w) * 0.2); s.push(q); } return P.raw(new T.ShapeGeometry(s)); };
    const stars = Array.from({ length: 5 }, (_, i) => { const g = new T.Group(), a = new T.Mesh(slash(13, 1, i), Ink.material({ color: 0xc2182f, flat: true, id: 610 + i * 2 })), b = new T.Mesh(slash(9, 0.72, i + 2), Ink.material({ color: 0xf3ead6, flat: true, id: 611 + i * 2 })); b.position.z = 0.05; g.add(a, b); g.visible = false; g.t = 9; scene.add(g); return g; }); let nextStar = 0;
    const rings = Array.from({ length: 4 }, (_, i) => { const m = new T.Mesh(P.raw(new T.RingGeometry(0.945, 1, 56)), Ink.material({ color: 0xfff6e2, flat: true, id: 640 + i, double: true })); m.visible = false; m.t = 9; scene.add(m); return m; }); let nextRing = 0;

    function burst(x, y, n, o = {}) { for (let i = 0; i < n; i++) { if (bits.length >= MAX) bits.shift(); const a = (o.dir ?? 0) + (Math.random() - 0.5) * (o.spread ?? TAU), v = (o.v || 7) * (0.35 + Math.random() * 0.85); bits.push({ x: x + (Math.random() - 0.5) * 0.3, y: y + (Math.random() - 0.5) * 0.3, z: (o.z || 0) + (Math.random() - 0.5) * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v + (o.up || 0), vz: (Math.random() - 0.4) * v * 0.55, r: (o.r || 0.13) * (0.6 + Math.random() * 0.8), t: 0, life: (o.life || 0.7) * (0.7 + Math.random() * 0.6), g: o.g ?? 16, drag: o.drag || 0, c: Array.isArray(o.c) ? o.c[i % o.c.length] : o.c || 0xf03a55, grow: o.grow || 0 }); } }
    const juice = (x, y, n = 10, v = 7) => burst(x, y, n, { v, c: [0xc2182f, 0x8a0c2c, 0xff5a4a], r: 0.13, up: 2 });
    const dust = (x, y, n = 7, dir, z = 0) => burst(x, y, n, { v: 4.2, c: [0xe9dfc8, 0xb7a6b8], r: 0.3, g: -1, drag: 4, life: 0.5, dir, spread: dir === undefined ? TAU : 1.8, grow: 0.7, z });
    function pow(x, y, size, c1 = 0xc2182f, c2 = 0xf3ead6, z = -1.2) { const s = stars[nextStar++ % stars.length]; s.t = 0; s.size = size; s.position.set(x, y, z); s.rotation.z = Math.random() * TAU; s.children[0].material.uniforms.uColor.value.set(c1); s.children[1].material.uniforms.uColor.value.set(c2); s.visible = true; }
    function ring(x, y, r, flat = false) { const m = rings[nextRing++ % rings.length]; m.t = 0; m.r = r; m.position.set(x, y + (flat ? 0.12 : 0), flat ? 0 : -0.6); m.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0); m.visible = true; }

    function update(S, dt, t) {
      const n = { granat: 0, gold: 0, dose: 0, kern: 0 }; let spark = 0;
      if (S) for (const it of S.items) { if (!it.live || it.t < 0 || n[it.kind] >= kinds[it.kind].instanceMatrix.count) continue; const pop = it.kind === 'kern' ? 1 : Math.min(1, it.t * 5), sc = pop * (1 + 0.35 * Math.sin(pop * Math.PI)); const bob = it.kind === 'kern' ? 0 : Math.sin(t * 3.2 + it.i * 0.7) * 0.09; dummy.position.set(it.x, it.y + bob, 0); if (it.kind === 'kern') dummy.rotation.set(0, 0, it.t * 7 + it.i); else dummy.rotation.set(0, Math.sin(t * 2.2 + it.i * 0.6) * 0.5, Math.sin(t * 2.7 + it.i * 0.8) * 0.16 + (it.kind === 'dose' ? 0.35 : 0)); dummy.scale.setScalar(sc * (it.kind === 'gold' ? 1.35 + Math.sin(t * 7) * 0.07 : it.kind === 'dose' ? 1 + Math.sin(t * 9) * 0.05 : it.kind === 'granat' ? 1.12 : 1.15)); dummy.updateMatrix(); kinds[it.kind].setMatrixAt(n[it.kind]++, dummy.matrix); if (it.kind === 'dose') { dummy.position.y += 0.86; dummy.scale.setScalar(1 + Math.sin(t * 40) * 0.5); dummy.updateMatrix(); sparks.setMatrixAt(spark++, dummy.matrix); } }
      for (const k in kinds) { kinds[k].count = n[k]; kinds[k].instanceMatrix.needsUpdate = true; } sparks.count = spark; sparks.instanceMatrix.needsUpdate = true;
      let c = 0; if (S) for (const s of S.shots) { if (!s.live || c >= 12) continue; dummy.position.set(s.x, s.y, 0.1); dummy.rotation.set(0, 0, Math.atan2(s.vy, s.vx)); dummy.scale.setScalar(1 + Math.sin(t * 22) * 0.1); dummy.updateMatrix(); shots.setMatrixAt(c, dummy.matrix); shots.setColorAt(c, col.set(s.back ? 0xb9d432 : 0xff4a2a)); c++; if (dt > 0 && Math.random() < 0.5) burst(s.x, s.y, 1, { v: 0.6, r: 0.12, g: 0, life: 0.3, c: s.back ? 0xb9d432 : 0xe2662e }); } shots.count = c; shots.instanceMatrix.needsUpdate = true; if (shots.instanceColor) shots.instanceColor.needsUpdate = true;
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; } b.vy -= b.g * dt; if (b.drag) { const f = Math.exp(-b.drag * dt); b.vx *= f; b.vy *= f; b.vz *= f; } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
      bits.forEach((b, i) => { const u = b.t / b.life, r = b.r * (1 + b.grow * u * 2) * (1 - u * u); dummy.position.set(b.x, b.y, b.z); const v = Math.hypot(b.vx, b.vy); dummy.rotation.set(0, 0, Math.atan2(b.vy, b.vx)); const st = b.grow ? 1 : 1 + Math.min(1.1, v * 0.07); dummy.scale.set(r * st, r / Math.sqrt(st), r); dummy.updateMatrix(); balls.setMatrixAt(i, dummy.matrix); balls.setColorAt(i, col.set(b.c)); }); balls.count = bits.length; balls.instanceMatrix.needsUpdate = true; if (balls.instanceColor) balls.instanceColor.needsUpdate = true;
      for (const s of stars) { if (!s.visible) continue; s.t += dt; const u = s.t / 0.42; if (u >= 1) { s.visible = false; continue; } const k = u < 0.25 ? 0.5 + u * 2.4 : 1.1 - Math.pow((u - 0.25) / 0.75, 3) * 1.1; s.scale.setScalar(Math.max(0.01, s.size * k)); }
      for (const m of rings) { if (!m.visible) continue; m.t += dt; const u = m.t / 0.5; if (u >= 1) { m.visible = false; continue; } const e = 1 - Math.pow(1 - u, 3); m.scale.setScalar(0.4 + m.r * e); }
    }
    return { update, burst, juice, dust, pow, ring, clear() { bits.length = 0; stars.forEach(s => (s.visible = false)); rings.forEach(r => (r.visible = false)); } };
  }
  return { create };
})();
