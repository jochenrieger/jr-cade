const Props = (() => {
  'use strict';
  const T = THREE, { P } = Ink, TAU = Math.PI * 2;

  function create(scene) {
    const dummy = new T.Object3D(), col = new T.Color(), pool = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.receiveShadow = false; m.castShadow = false; scene.add(m); return m; };
    const bits = [], MAX = 220, balls = pool(P.ball(1, 1, 1, 1, 9), Ink.material({ color: 0xffffff, id: 200 }), MAX);
    balls.setColorAt(0, col.set(0xffffff));
    // Impact slashes: a handful of long shards, ink behind bone or blood
    const slash = (n, r, j) => { const s = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.sin(i * 5.1 + j) * 0.24, l = r * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.7 + j))), w = 0.1 + 0.07 * Math.abs(Math.cos(i * 3.3 + j)); const q = new T.Shape(); q.moveTo(Math.cos(a - w) * 0.2, Math.sin(a - w) * 0.2); q.lineTo(Math.cos(a) * l, Math.sin(a) * l); q.lineTo(Math.cos(a + w) * 0.2, Math.sin(a + w) * 0.2); s.push(q); } return P.raw(new T.ShapeGeometry(s)); };
    const stars = Array.from({ length: 5 }, (_, i) => { const g = new T.Group(), a = new T.Mesh(slash(13, 1, i), Ink.material({ color: 0xc2182f, flat: true, id: 610 + i * 2 })), b = new T.Mesh(slash(9, 0.72, i + 2), Ink.material({ color: 0xf3ead6, flat: true, id: 611 + i * 2 })); b.position.z = 0.05; g.add(a, b); g.visible = false; g.t = 9; scene.add(g); return g; }); let nextStar = 0;
    const rings = Array.from({ length: 4 }, (_, i) => { const m = new T.Mesh(P.raw(new T.RingGeometry(0.945, 1, 56)), Ink.material({ color: 0xfff6e2, flat: true, id: 640 + i, double: true })); m.visible = false; m.t = 9; scene.add(m); return m; }); let nextRing = 0;

    function burst(x, y, n, o = {}) { for (let i = 0; i < n; i++) { if (bits.length >= MAX) bits.shift(); const a = (o.dir ?? 0) + (Math.random() - 0.5) * (o.spread ?? TAU), v = (o.v || 7) * (0.35 + Math.random() * 0.85); bits.push({ x: x + (Math.random() - 0.5) * 0.3, y: y + (Math.random() - 0.5) * 0.3, z: (o.z || 0) + (Math.random() - 0.5) * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v + (o.up || 0), vz: (Math.random() - 0.4) * v * 0.55, r: (o.r || 0.13) * (0.6 + Math.random() * 0.8), t: 0, life: (o.life || 0.7) * (0.7 + Math.random() * 0.6), g: o.g ?? 16, drag: o.drag || 0, c: Array.isArray(o.c) ? o.c[i % o.c.length] : o.c || 0xf03a55, grow: o.grow || 0 }); } }
    const dust = (x, y, n = 7, dir, z = 0) => burst(x, y, n, { v: 4.2, c: [0xe9dfc8, 0xb7a6b8], r: 0.3, g: -1, drag: 4, life: 0.5, dir, spread: dir === undefined ? TAU : 1.8, grow: 0.7, z });
    function pow(x, y, size, c1 = 0xc2182f, c2 = 0xf3ead6, z = -1.2) { const s = stars[nextStar++ % stars.length]; s.t = 0; s.size = size; s.position.set(x, y, z); s.rotation.z = Math.random() * TAU; s.children[0].material.uniforms.uColor.value.set(c1); s.children[1].material.uniforms.uColor.value.set(c2); s.visible = true; }
    function ring(x, y, r, flat = false, z = 0) { const m = rings[nextRing++ % rings.length]; m.t = 0; m.r = r; m.position.set(x, y + (flat ? 0.12 : 0), z + (flat ? 0 : -0.6)); m.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0); m.visible = true; }

    function update(S, dt, t) {
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; } b.vy -= b.g * dt; if (b.drag) { const f = Math.exp(-b.drag * dt); b.vx *= f; b.vy *= f; b.vz *= f; } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
      bits.forEach((b, i) => { const u = b.t / b.life, r = b.r * (1 + b.grow * u * 2) * (1 - u * u); dummy.position.set(b.x, b.y, b.z); const v = Math.hypot(b.vx, b.vy); dummy.rotation.set(0, 0, Math.atan2(b.vy, b.vx)); const st = b.grow ? 1 : 1 + Math.min(1.1, v * 0.07); dummy.scale.set(r * st, r / Math.sqrt(st), r); dummy.updateMatrix(); balls.setMatrixAt(i, dummy.matrix); balls.setColorAt(i, col.set(b.c)); }); balls.count = bits.length; balls.instanceMatrix.needsUpdate = true; if (balls.instanceColor) balls.instanceColor.needsUpdate = true;
      for (const s of stars) { if (!s.visible) continue; s.t += dt; const u = s.t / 0.42; if (u >= 1) { s.visible = false; continue; } const k = u < 0.25 ? 0.5 + u * 2.4 : 1.1 - Math.pow((u - 0.25) / 0.75, 3) * 1.1; s.scale.setScalar(Math.max(0.01, s.size * k)); }
      for (const m of rings) { if (!m.visible) continue; m.t += dt; const u = m.t / 0.5; if (u >= 1) { m.visible = false; continue; } const e = 1 - Math.pow(1 - u, 3); m.scale.setScalar(0.4 + m.r * e); }
    }
    return { update, burst, dust, pow, ring, clear() { bits.length = 0; stars.forEach(s => (s.visible = false)); rings.forEach(r => (r.visible = false)); } };
  }
  return { create };
})();
