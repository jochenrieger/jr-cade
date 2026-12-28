(function (root) {
  const RS2 = root.RS2 = root.RS2 || {};
  const FLAT = 3, R = 4, VERT = 0.5, H = 4.5, HALF_W = 7, COPE = 7, DECK = 2.5;
  const S_VERT = FLAT + Math.PI * R / 2, S_LIP = S_VERT + VERT;
  const GROUND = -0.45;
  const C = {   // print palette: evening colours, one loud accent per skater
    skyTop: 0x33497c, skyMid: 0xe7765c, skyLow: 0xffc67e, skyLine: 0x5a2350, ramp: 0xd9c19a, ink: 0x0e0a1c,
    pink: 0xe8315f, cyan: 0x3fc4cc, lime: 0xc3ea2c, ui: 0xf6efdf, orange: 0xf07a30, helmet: 0xe8407a,
  };
  const glsl = c => { const n = v => (v / 255).toFixed(4); return `vec3(${n(c >> 16)}, ${n(c >> 8 & 255)}, ${n(c & 255)})`; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const num = (v, d) => Number.isFinite(v) ? v : d;
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

  // Local copy of the contract geometry so the renderer has no load-order dependency on the sim.
  function rampPoint(s) {
    const sg = s < 0 ? -1 : 1, a = Math.min(Math.abs(s), S_LIP);
    if (a <= FLAT) return { x: s, y: 0, nx: 0, ny: 1, k: 0 };
    if (a <= S_VERT) {
      const t = (a - FLAT) / R;
      return { x: sg * (FLAT + R * Math.sin(t)), y: R - R * Math.cos(t), nx: -sg * Math.sin(t), ny: Math.cos(t), k: 1 / R };
    }
    return { x: sg * COPE, y: R + a - S_VERT, nx: -sg, ny: 0, k: 0 };
  }
  // Surface straight below a point.
  function surfaceBelow(x) {
    const a = Math.abs(x), sg = x < 0 ? -1 : 1;
    if (a > COPE + 0.02) return { x, y: H, nx: 0, ny: 1, k: 0 };
    if (a <= FLAT) return { x, y: 0, nx: 0, ny: 1, k: 0 };
    return rampPoint(sg * (FLAT + R * Math.asin(Math.min(0.97, (a - FLAT) / R))));
  }

  // Signed distance (positive = free) to everything solid: ramp, vert, decks and coping tubes. Writes the push-out normal.
  const TUBE_Y = H - .01, TUBE_R = .075, SD = { d: 0, x: 0, y: 1 };
  const sdSet = (d, x, y) => { SD.d = d; SD.x = x; SD.y = y; return d; };
  function ride(x, y) {   // the surface wheels roll on, with the vert carried on above the lip
    const X = Math.abs(x), g = x < 0 ? -1 : 1;
    if (y >= R) return sdSet(COPE - X, -g, 0);
    if (X <= FLAT) return sdSet(y, 0, 1);
    const dx = X - FLAT, dy = y - R, h = Math.hypot(dx, dy) || 1e-6;
    return sdSet(R - h, -g * dx / h, -dy / h);
  }
  function solid(x, y) {
    const X = Math.abs(x), g = x < 0 ? -1 : 1, tx = X - COPE, ty = y - TUBE_Y;
    if (y < H) { ride(x, y); if (tx > 0 && H - y < -SD.d) sdSet(y - H, 0, 1); }
    else if (tx >= 0) sdSet(y - H, 0, 1);
    else { const h = Math.hypot(tx, y - H) || 1e-6; sdSet(h, g * tx / h, (y - H) / h); }
    const t = Math.hypot(tx, ty) || 1e-6;
    if (t - TUBE_R < SD.d) { if (tx > 0 && ty < 0) sdSet(-tx - TUBE_R, -g, 0); else sdSet(t - TUBE_R, g * tx / t, ty / t); }
    return SD.d;
  }

  function create(canvas, opts) {
    opts = opts || {};
    const THREE = root.THREE;
    const low = opts.quality === 'low';
    const calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const col = c => new THREE.Color(c);
    const press = RS2.Ink(THREE, canvas, low), renderer = press.renderer, U = press.look;   // U: uniforms shared by every shader
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1.6, 0.5, 400);
    let W = 1, HH = 1, portrait = false, frameDt = 0;

    // ───────── geometry helpers
    // A part is a piece of geometry with its colour, hatch coordinate, outline id and distance shade. Neighbours with the same id share one surface: no ink line between them.
    function part(geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const q = g.attributes.position, hh = new Float32Array(q.count);
      for (let i = 0; i < q.count; i++) hh[i] = q.getY(i) * .9 + q.getX(i) * .34 + q.getZ(i) * .2;
      const m = new THREE.Matrix4().compose(V(x || 0, y || 0, z || 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), V(sx || 1, sy || sx || 1, sz || sx || 1));
      g.applyMatrix4(m);
      return { g, c: col(color), h: hh, id: 0, shade: 0, print: null };
    }
    const as = (id, ...parts) => { for (const p of parts.flat()) p.id = id; return parts.flat(); };
    const dim = (k, ...parts) => { for (const p of parts.flat()) p.shade = k; return parts.flat(); };
    const gloss = (...parts) => dim(-1, ...parts);
    const printed = (p, u0, v0, u1, v1) => { p.print = [u0, v0, u1, v1]; p.c.set(0xffffff); return p; };   // shows this window of the material's texture
    let autoId = 1;
    function merge(parts) {
      let n = 0;
      for (const p of parts) n += p.g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3), uv = new Float32Array(n * 2).fill(-1), ah = new Float32Array(n), fx = new Float32Array(n * 2);
      let o = 0;
      for (const p of parts) {
        const a = p.g.attributes, k = a.position.count, id = p.id || (autoId = autoId % 380 + 1), w = p.print;
        pos.set(a.position.array, o * 3); nor.set(a.normal.array, o * 3); ah.set(p.h, o);
        for (let i = 0; i < k; i++) {
          const j = o + i; cl[j * 3] = p.c.r; cl[j * 3 + 1] = p.c.g; cl[j * 3 + 2] = p.c.b; fx[j * 2] = id; fx[j * 2 + 1] = p.shade;
          if (w) { uv[j * 2] = lerp(w[0], w[2], a.uv.getX(i)); uv[j * 2 + 1] = lerp(w[1], w[3], a.uv.getY(i)); }
        }
        o += k;
      }
      const g = new THREE.BufferGeometry();
      for (const [name, arr, size] of [['position', pos, 3], ['normal', nor, 3], ['color', cl, 3], ['uv', uv, 2], ['aH', ah, 1], ['aFx', fx, 2]]) g.setAttribute(name, new THREE.BufferAttribute(arr, size));
      return g;
    }
    function weld(g) {   // one normal per position: no seam, no facets
      g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, seen = new Map();
      for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e4)).join(); let s = seen.get(k); if (!s) seen.set(k, s = [0, 0, 0, []]); s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); s[3].push(i); }
      for (const s of seen.values()) { const l = Math.hypot(s[0], s[1], s[2]) || 1; for (const i of s[3]) n.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); }
      return g;
    }
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n || 12);
    const ball = (r, sx, sy, sz, seg) => { const g = new THREE.SphereGeometry(r, seg || 12, Math.round((seg || 12) * .7)); g.scale(sx || 1, sy || 1, sz || 1); return weld(g); };
    const dome = (r, sx, sy, sz, k, seg) => { const g = new THREE.SphereGeometry(r, seg || 18, Math.round((seg || 18) * .4), 0, Math.PI * 2, 0, Math.PI * k); g.scale(sx, sy, sz); return weld(g); };
    const torus = (r, t, seg, tube) => new THREE.TorusGeometry(r, t, tube || 6, seg);
    const extrude = (shape, depth, bevel, seg) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: !!bevel, bevelSize: bevel || 0, bevelThickness: bevel || 0, bevelSegments: 2, curveSegments: seg || 6 });
    // Surface over (u, v) with smooth normals. u runs around the body from the front to its left, v from top to bottom.
    function loft(nu, nv, fn) {
      const P = [], N = [], T = [], I = [], e = 1e-3, a = V(), b = V();
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, q = fn(u, v), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e), A = fn(u + e, v), B = fn(u - e, v), C = fn(u, v1), D = fn(u, v0);
        a.set(C[0] - D[0], C[1] - D[1], C[2] - D[2]).cross(b.set(A[0] - B[0], A[1] - B[1], A[2] - B[2])); if (a.lengthSq() < 1e-16) a.set(0, j ? -1 : 1, 0); a.normalize();
        P.push(...q); N.push(a.x, a.y, a.z); T.push(u, 1 - v); if (i < nu && j < nv) { const k = j * (nu + 1) + i, l = k + nu + 1; I.push(k, l, k + 1, k + 1, l, l + 1); }
      }
      const g = new THREE.BufferGeometry(); for (const [name, arr, s] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, s)); g.setIndex(I); return g;
    }
    // Smooth interpolation through rows [key, a, b, …] sorted by falling key.
    function along(rows, y) {
      let i = 1; while (i < rows.length - 1 && rows[i][0] > y) i++;
      const a = rows[i - 1], b = rows[i], p = rows[Math.max(0, i - 2)], q = rows[Math.min(rows.length - 1, i + 1)], h = b[0] - a[0] || -1e-6, t = clamp((y - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
      return a.slice(1).map((_, k) => { k++; const m0 = (b[k] - p[k]) / (b[0] - p[0] || 1) * h, m1 = (q[k] - a[k]) / (q[0] - a[0] || 1) * h; return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1; });
    }
    // Sleeve, trouser leg, shirt or limb: rows [y, half width, half depth, z offset] from top to bottom. `rum(a, y)` pushes folds into the cloth, from/len cut an opening.
    const FOLD = t => 1 - Math.pow(Math.abs(Math.sin(t)), .75);
    const full = rows => rows.map(r => [r[0], r[1], r[2] === undefined ? r[1] : r[2], r[3] || 0]);
    function tube(rows, o) {
      o = o || {}; rows = full(rows); const from = o.from || 0, len = o.len || Math.PI * 2, y0 = rows[0][0], y1 = rows[rows.length - 1][0];
      return loft(o.seg || 16, o.nv || 10, (u, v) => {
        const a = from + u * len, y = lerp(y0, y1, v), [w, d, z] = along(rows, y), k = o.rum ? o.rum(a, y) : 0;
        return [(Math.max(.001, w) + k) * Math.sin(a), y, (Math.max(.001, d) + k) * Math.cos(a) + z];
      });
    }
    // Round-ended bar from a to b, radius r0 at a and r1 at b.
    const beam = (a, b, r0, r1, c, seg) => {
      const A = V(...a), Q = V(...b), L = A.distanceTo(Q);
      const g = weld(new THREE.LatheGeometry([[-.5 * L - r0 * .95, .001], [-.5 * L - r0 * .65, r0 * .7], [-.5 * L, r0], [.5 * L, r1], [.5 * L + r1 * .65, r1 * .7], [.5 * L + r1 * .95, .001]].map(p => new THREE.Vector2(p[1], p[0])), seg || 7));
      const q = new THREE.Quaternion().setFromUnitVectors(Y_, Q.clone().sub(A).normalize()), p = part(g, c); p.g.applyQuaternion(q); p.g.translate((A.x + Q.x) / 2, (A.y + Q.y) / 2, (A.z + Q.z) / 2); return p;
    };
    const X_ = V(1, 0, 0), Y_ = V(0, 1, 0), Z_ = V(0, 0, 1);
    const add = (g, m, order) => { const o = new THREE.Mesh(g, m); if (order) o.renderOrder = order; scene.add(o); return o; };
    const shades = (m, cast, receive) => { m.castShadow = cast; m.receiveShadow = receive; return m; };
    function tex(w, h, draw) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return t;
    }
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const hex = c => '#' + c.toString(16).padStart(6, '0');
    // Sprayed lettering: slanted, with drips.
    function spray(x, text, cx, cy, size, color, tilt, max) {
      x.save(); x.translate(cx, cy); x.rotate(tilt || 0); x.transform(1, 0, -.18, 1, 0, 0); x.font = size + 'px Anton, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color;
      const w = Math.min(max || 1e9, x.measureText(text).width); x.fillText(text, 0, 0, w);
      for (let i = 0; i < w / size * 2.6; i++) { const px = (rnd() - .5) * w * .92, l = size * (.12 + rnd() * .45), q = size * (.010 + rnd() * .014); x.fillRect(px, size * .3, q * 2, l); x.beginPath(); x.arc(px + q, size * .3 + l, q * 1.7, 0, 7); x.fill(); }
      x.restore();
    }
    // The park's mark: a quad skate with a speed wing.
    function skateMark(x, cx, cy, k, color, tilt) {
      x.save(); x.translate(cx, cy); x.rotate(tilt || 0); x.scale(k, k); x.fillStyle = color;
      x.beginPath(); x.moveTo(-.42, -.62); x.lineTo(.08, -.66); x.lineTo(.12, -.18); x.quadraticCurveTo(.62, -.12, .66, .22); x.lineTo(-.5, .22); x.quadraticCurveTo(-.36, -.2, -.42, -.62); x.fill();
      x.fillRect(-.56, .28, 1.28, .09); for (const p of [-.34, .44]) { x.beginPath(); x.arc(p, .52, .17, 0, 7); x.fill(); }
      x.beginPath(); for (let i = 0; i < 3; i++) { x.moveTo(-.5, -.56 + i * .22); x.lineTo(-1.16 + i * .2, -.62 + i * .24); x.lineTo(-.48, -.42 + i * .22); } x.fill(); x.restore();
    }

    let flankMap = null, glow = null;   // `glow`: what the lamps add when they come on
    // ───────── light: one low evening sun with real shadows
    const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { near: 4, far: 60 }); sun.shadow.normalBias = .03; sun.shadow.bias = -.0006;
    scene.add(sun, sun.target);
    function aimSun(x, y, z, k) { sun.target.position.set(x, y, z); sun.position.copy(U.uSun.value).multiplyScalar(32).add(sun.target.position); const c = sun.shadow.camera; if (c.right !== k) { c.left = c.bottom = -k; c.right = c.top = k; c.updateProjectionMatrix(); } }

    // ───────── sky: engraved like a banknote, a pale sun behind the skyline
    const sky = add(new THREE.SphereGeometry(300, 24, 16), press.plain(
      'out vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); }', `
        uniform vec3 uSunAt; in vec3 vD;
        vec3 ink(){
          vec3 d = normalize(vD); float h = d.y, az = atan(d.x, -d.z), r = acos(clamp(dot(d, uSunAt), -1., 1.));
          vec3 c = mix(${glsl(C.skyLow)}, ${glsl(C.skyMid)}, smoothstep(.02, .24, h)); c = mix(c, ${glsl(C.skyTop)}, smoothstep(.16, .56, h));
          float y = h * 84. + .6 * sin(az * 5. + h * 22.) + .35 * sin(az * 13. - h * 40.), l = abs(fract(y) - .5), w = mix(.04, .36, smoothstep(.06, .6, h)) * smoothstep(.15, .36, r), aa = fwidth(y);
          c = mix(c, ${glsl(C.skyLine)}, smoothstep(w + aa, w - aa, l) * step(.001, w) * .8);
          return mix(c, vec3(1., .945, .80), 1. - smoothstep(.150, .1515, r));
        }`, { uSunAt: { value: V(-.17, .125, -1).normalize() }, uId: { value: 0 }, uDepth: { value: 390 } }, { side: THREE.BackSide, depthWrite: false, depthTest: false }), -10);
    sky.frustumCulled = false;

    const clouds = new THREE.Group(); scene.add(clouds);
    (function () {
      const puffs = tex(1024, 512, (x, w, h) => {
        const q = [], n = 9; for (let i = 0; i < n; i++) { const t = i / (n - 1); q.push([90 + t * (w - 180), h - 104 - Math.sin(t * Math.PI) * 130 * rnd(), 54 + 92 * Math.sin(t * Math.PI) * (.6 + rnd() * .6)]); }
        q.sort((a, b) => a[1] - b[1]); x.beginPath(); x.rect(0, 0, w, h - 80); x.clip();
        for (const [px, py, r] of q) {
          x.fillStyle = '#ffe9c2'; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); x.save(); x.beginPath(); x.arc(px, py, r, 0, 7); x.clip(); x.fillStyle = '#b85a70'; x.beginPath(); x.arc(px + r * .34, py + r * .36, r * .98, 0, 7); x.fill();
          x.strokeStyle = '#ffe9c2'; for (let k = r * 1.25, i = 0; k > 4; k -= 9, i++) { x.lineWidth = Math.max(.4, 5.4 - i * .42); x.beginPath(); x.arc(px + r * .5, py + r * .52, r * .27 + k, 0, 7); x.stroke(); } x.restore();
          x.lineWidth = 4; x.strokeStyle = '#4a1f50'; x.beginPath(); x.arc(px, py, r, 0, 7); x.stroke();
        }
      });
      const g = [[-74, 40, 58, 1], [46, 47, 64, 1], [-8, 68, 50, -1], [104, 72, 56, -1], [-128, 74, 60, 1]].map(([x, y, s, f]) => printed(part(new THREE.PlaneGeometry(s, s / 2), 0, x, y, -170), f > 0 ? 0 : 1, 0, f > 0 ? 1 : 0, 1));
      clouds.add(new THREE.Mesh(merge(g), press.plain('out vec2 vP; void main(){ vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        'uniform sampler2D uMap; in vec2 vP; vec3 ink(){ vec4 t = texture(uMap, vP); if (t.a < .5) discard; return t.rgb; }', { uMap: { value: puffs }, uId: { value: 0 }, uDepth: { value: 390 } })));
      const s = [];   // Frankfurt far behind the park
      [[-62, 9, 5], [-54, 15, 4], [-47, 22, 5], [-41, 13, 6], [-33, 27, 4.5], [-27, 18, 5], [-20, 12, 6], [30, 10, 6], [38, 17, 4], [44, 24, 5], [51, 14, 6], [60, 19, 4]].forEach(([x, h, w], i) => s.push(part(box(w, h * 1.7 + 10, 5), i % 2 ? 0x8a3f62 : 0x74355e, x, h * .85 - 3, -150)));
      s.push(part(box(.6, 9, 1), 0x74355e, -33, 51, -150), part(new THREE.ConeGeometry(3.6, 6, 4), 0x74355e, 44, 45.5, -150));
      add(merge(s), press.material({ vc: 1, stroke: .4, matt: 1 }));
    })();

    // ───────── ground, pine wood, fence, shop
    (function () {
      // spruces: ragged tiers around a bare trunk, engraved, deep in the evening
      const tiers = 6;
      const pg = merge(dim(.58, as(2, part(loft(low ? 8 : 11, tiers * 3, (u, v) => { const a = u * Math.PI * 2, k = v * tiers, t = Math.floor(k - 1e-6), q = clamp(k - t, 0, 1), r = 1.62 * Math.pow((t + .35 + q * .9) / (tiers + .4), .92) * (.42 + .58 * Math.pow(q, 1.4)) * (1 + .20 * Math.sin(a * 5 + t * 2.3) * q); return [r * Math.sin(a), 8.2 - v * 7 - .22 * q * q - .10 * Math.sin(a * 5 + t * 2.3) * q, r * Math.cos(a)]; }), 0xffffff)), as(1, part(cyl(.14, .19, 1.8, 6), 0xb0684e, 0, .6, 0))));
      const rows = [[-58, 0xb0586a, 32, 92, 2.0], [-40, 0x7c4468, 26, 66, 1.6], [-26, 0x443659, 20, 46, 1.2]], total = rows.reduce((a, r) => a + r[2], 0);
      const pines = new THREE.InstancedMesh(pg, press.material({ vc: 1, id: 850, matt: 1, stroke: .75 }), total), M = new THREE.Matrix4(), q = new THREE.Quaternion(); let i = 0;
      rows.forEach(([z, c, n, w, k]) => {
        for (let j = 0; j < n; j++, i++) {
          const x = (j / (n - 1) - .5) * 2 * w + (rnd() - .5) * 4, s = k * (.78 + rnd() * .5);
          q.setFromAxisAngle(Y_, rnd() * 6); M.compose(V(x, GROUND, z + (rnd() - .5) * 5), q, V(s, s * (.9 + rnd() * .4), s)); pines.setMatrixAt(i, M); pines.setColorAt(i, col(c));
        }
      });
      pines.frustumCulled = false; scene.add(pines);
      const link = tex(64, 64, (x, w) => { x.strokeStyle = '#1c1234'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, w); x.moveTo(w, 0); x.lineTo(0, w); x.stroke(); });
      link.wrapS = link.wrapT = THREE.RepeatWrapping;
      const fence = add(new THREE.PlaneGeometry(70, 2.2), press.decal('out vec2 vP; void main(){ vP = uv * vec2(140., 4.4); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', 'uniform sampler2D uMap; in vec2 vP; vec4 ink(){ vec4 t = texture(uMap, vP); return vec4(.11, .07, .20, t.a * .85); }', { uMap: { value: link } }));
      fence.position.set(0, GROUND + 2.3, -17);

      // Lettered surfaces share one sheet: the wall, the shop sign, the shop window and the ramp flanks.
      const sheet = tex(2048, 1024, (x, w, h) => {
        x.fillStyle = '#8d7f94'; x.fillRect(0, 0, w, 256);   // 0..256: concrete wall
        for (let i = 0; i < 40; i++) { x.fillStyle = i % 2 ? 'rgba(200,180,176,.35)' : 'rgba(52,36,74,.22)'; x.fillRect(rnd() * w, rnd() * 180, 60 + rnd() * 220, 30 + rnd() * 90); }
        for (let i = 0; i < 90; i++) { x.fillStyle = 'rgba(30,20,48,.30)'; x.fillRect(rnd() * w, 0, 1 + rnd() * 5, 30 + rnd() * 200); }
        x.fillStyle = 'rgba(20,14,36,.8)'; for (let i = 0; i <= 14; i++) x.fillRect(i * w / 14 - 2, 0, 4, 256);
        spray(x, 'HEUSENSTAMM', w * .30, 128, 176, '#f6efdf', -.01); spray(x, 'ROLLS', w * .565, 124, 190, hex(C.pink), -.02); spray(x, 'VERT IS NOT DEAD', w * .82, 130, 112, hex(C.lime), .01);
        x.fillStyle = '#0e0a1c'; x.fillRect(0, 256, 1024, 256);   // sign
        x.fillStyle = hex(C.ui); x.font = '196px Anton, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('JR.DOING', 512, 364, 700);
        x.fillStyle = hex(C.pink); x.font = '52px Anton, Impact, sans-serif'; x.fillText('ROLLER SKATE SHOP', 512, 474, 700);
        skateMark(x, 118, 372, 70, hex(C.pink), -.1); skateMark(x, 924, 372, 70, hex(C.pink), -.1);
        x.fillStyle = '#ffc56e'; x.fillRect(1024, 256, 1024, 256); x.fillStyle = '#e8893c'; x.fillRect(1024, 256, 1024, 34);   // window: shelves of quads
        for (let r = 0; r < 2; r++) { x.fillStyle = '#3a1c3c'; x.fillRect(1024, 372 + r * 118, 1024, 12); for (let i = 0; i < 10; i++) skateMark(x, 1088 + i * 100, 332 + r * 118, 46, ['#0e0a1c', '#c22d52', '#f6efdf', '#2b4f8c', '#0e0a1c'][(i * 2 + r) % 5]); }
        x.fillStyle = '#2b2142'; x.fillRect(0, 512, w, 512);   // flanks: painted plywood
        for (let i = 0; i < 60; i++) { x.fillStyle = i % 2 ? 'rgba(110,90,150,.20)' : 'rgba(8,4,20,.25)'; x.fillRect(rnd() * w, 512 + rnd() * 460, 40 + rnd() * 260, 10 + rnd() * 80); }
        spray(x, 'HEUSI', 512, 740, 330, '#f6efdf', -.02); spray(x, 'GO HIGHER', 1536, 740, 240, hex(C.pink), -.03);
      });
      const P2 = (px, py, pw, ph) => [px / 2048, 1 - (py + ph) / 1024, (px + pw) / 2048, 1 - py / 1024], plane = (w, h) => new THREE.PlaneGeometry(w, h);

      const g = [part(plane(420, 260), 0xb87a68, 0, GROUND, -80, -Math.PI / 2), part(box(70, .02, 16), 0x9a6a68, 0, GROUND, -8.6), part(box(70, .02, 30), 0xa87468, 0, GROUND, 14)];
      for (let i = 0; i < 14; i++) g.push(...as(40, part(box(.12, .01, 3.2), 0xe9cfa8, -18 + i * 2.8, GROUND + .02, -9.6, 0, .5)));
      g.push(...dim(.18, printed(part(plane(70, 1.75), 0, 0, GROUND + .85, -16.9), ...P2(0, 0, 2048, 256)), part(box(70.2, .14, .5), 0xb09aa6, 0, GROUND + 1.78, -17.1)));
      for (let x = -35; x <= 35; x += 3.5) g.push(part(cyl(.05, .05, 2.4, 6), 0x2c2048, x, GROUND + 2.6, -17)); g.push(part(cyl(.045, .045, 70, 6), 0x2c2048, 0, GROUND + 3.45, -17, 0, 0, Math.PI / 2));
      // the shop: a black container with an open hatch, warm light inside and an awning
      const bx = 3.4, fz = -12; g.push(part(box(7.6, 3.5, 3), 0x3b2a58, bx, GROUND + 1.75, fz - 1.52)); for (let i = 0; i < 24; i++) if (i < 2 || i > 21) g.push(...as(41 + i, part(box(.12, 3.3, .08), 0x4a3768, bx - 3.72 + i * .3235, GROUND + 1.75, fz + .02)));
      g.push(printed(part(plane(4.6, 1.5), 0, bx - .9, GROUND + 1.95, fz + .02), ...P2(1024, 256, 1024, 256)), part(box(4.8, .12, .5), 0xf0d2a0, bx - .9, GROUND + 1.16, fz + .2), part(box(4.8, .09, .12), 0x15102a, bx - .9, GROUND + 2.74, fz + .06));
      for (const s of [-1, 1]) g.push(part(box(.1, 1.6, .12), 0x15102a, bx - .9 + s * 2.36, GROUND + 1.95, fz + .06));
      g.push(part(box(1.25, 2.4, .06), 0xc22d52, bx + 2.65, GROUND + 1.25, fz + .03), printed(part(plane(.7, .7), 0, bx + 2.65, GROUND + 1.8, fz + .08), ...P2(1330, 262, 96, 100)), part(ball(.05), 0xf6efdf, bx + 2.2, GROUND + 1.15, fz + .1));
      for (let i = 0; i < 10; i++) g.push(...as(70 + i, part(box(.49, .05, 1.15), i % 2 ? 0xf0e2c4 : C.pink, bx - 3.1 + i * .49, GROUND + 2.62, fz + .55, .42), part(cyl(.245, .245, .05, 14), i % 2 ? 0xf0e2c4 : C.pink, bx - 3.1 + i * .49, GROUND + 2.39, fz + 1.07, Math.PI / 2 + .1)));
      g.push(part(box(7.9, .2, 3.6), 0x15102a, bx, GROUND + 3.6, fz - 1.4), part(box(6.6, 1.65, .16), 0x0e0a1c, bx, GROUND + 4.5, fz - .12), printed(part(plane(6.4, 1.6), 0, bx, GROUND + 4.5, fz - .03), ...P2(0, 256, 1024, 256)));
      for (const s of [-1, 1]) g.push(part(cyl(.05, .05, 1, 6), 0x15102a, bx + s * 2.6, GROUND + 4, fz - .3));
      // sound system and a crate
      const stack = (x, y, z, w, h) => { const r = Math.min(w, h) * .34; g.push(...as(90 + Math.round(x * 3 + y * 7) % 60, part(box(w, h, 1), 0x2a2142, x, y + h / 2, z)), part(cyl(r, r, .08, 18), 0x120c22, x, y + h / 2, z + .5, Math.PI / 2), part(cyl(r * .4, r * .4, .1, 12), 0x8a7aa8, x, y + h / 2, z + .52, Math.PI / 2)); };
      stack(-3.6, GROUND, -12.4, 1.3, 1.3); stack(-3.6, GROUND + 1.3, -12.4, 1.3, 1.3); stack(-5.1, GROUND, -12.6, 1.5, 1.5); stack(-3.7, GROUND + 2.6, -12.4, 1.0, .8);
      // floodlight masts, cable with bulbs, and the pair of skates that always ends up on it
      for (const x of [-12.4, 13.2]) { g.push(part(cyl(.09, .13, 11.4, 8), 0x3a2a5c, x, GROUND + 5.7, -13.6), part(box(2.6, 1.1, .3), 0x241a40, x, GROUND + 11.5, -13.5, .3)); for (let i = 0; i < 6; i++) g.push(part(cyl(.2, .2, .12, 12), 0xfff3c4, x - .8 + (i % 3) * .8, GROUND + 11.75 - Math.floor(i / 3) * .5, -13.32 + Math.floor(i / 3) * .14, Math.PI / 2 + .3)); }
      const wire = (a, b, sag, n, bulbs) => { const at = t => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * sag, lerp(a[2], b[2], t)]; for (let i = 0; i < n; i++) g.push(...as(160, beam(at(i / n), at((i + 1) / n), .022, .022, 0x15102a, 4))); if (bulbs) for (let i = 1; i < n; i++) { const [x, y, z] = at(i / n); g.push(part(ball(.10, 1, 1.25, 1, 8), 0xffdf94, x, y - .14, z)); } return at; };
      const at = wire([-12.4, 9.6, -13.6], [13.2, 9.6, -13.6], 1.5, 22, false), low2 = wire([-12.4, 5.2, -13.4], [bx - 3.4, 4.9, -12.2], 1.0, 14, true);
      { const [x, y, z] = at(.33); for (const d of [-.2, .22]) { const l = .75 + d, X = x + d, Y = y - l; g.push(...as(161, beam([x, y, z], [X, Y + .25, z], .015, .015, 0xf6efdf, 4)), ...as(162 + (d > 0 ? 6 : 0), part(box(.2, .42, .2), 0xf6efdf, X - .08, Y, z, 0, 0, .3), part(box(.5, .2, .22), 0xf6efdf, X + .1, Y - .22, z, 0, 0, .3)), part(box(.56, .05, .16), 0xc22d52, X + .13, Y - .36, z, 0, 0, .3)); for (const w of [-.12, .3]) g.push(part(cyl(.09, .09, .2, 10), C.pink, X + .16 + w, Y - .45 + w * .3, z, Math.PI / 2)); } }
      shades(add(merge(g), press.material({ vc: 1, map: sheet, matt: 1 })), true, true).frustumCulled = false;
      flankMap = { sheet, P2 };
      // Light that is only drawn at the end of a run: halos on the bulbs from the shop outwards, the shop window, floodlight flares, their beams and the pool on the flat. One mesh.
      const pos = [], data = [], put = (pts, kind, order) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...pts[i]); data.push(i === 1 || i === 2 ? 1 : -1, i > 1 ? 1 : -1, kind, order); } };
      const card = (x, y, z, w, h, kind, order) => put([[x - w, y - h, z], [x + w, y - h, z], [x + w, y + h, z], [x - w, y + h, z]], kind, order);
      card(bx - .9, GROUND + 1.95, fz + .05, 2.3, .75, 3, 0); put([[bx - 4.4, GROUND + .03, fz + 3.6], [bx + 2.6, GROUND + .03, fz + 3.6], [bx + 1.4, GROUND + .03, fz + .3], [bx - 3.2, GROUND + .03, fz + .3]], 3, 0);
      for (let i = 1; i < 14; i++) { const [x, y, z] = low2(i / 14); card(x, y - .14, z + .12, .6, .6, 0, 14 - i); }
      for (const x of [-12.4, 13.2]) { card(x, GROUND + 11.5, -13, 3.2, 3.2, 1, 0); const g = -Math.sign(x), y = GROUND + 11.3; put([[-2.4, .06, -1.2], [2.4, .06, -1.2], [x + .9, y - g * .3, -13.1], [x - .9, y + g * .3, -13.1]], 2, 0); }
      put([[-2.7, .012, 2.7], [2.7, .012, 2.7], [2.7, .012, -2.7], [-2.7, .012, -2.7]], 4, 0);
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('aGlow', new THREE.Float32BufferAttribute(data, 4));
      glow = add(gg, press.decal('in vec4 aGlow; out vec4 vG; void main(){ vG = aGlow; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', `
        uniform float uOn, uFlood; in vec4 vG;
        vec4 ink(){
          float r = length(vG.xy), a = atan(vG.y, vG.x) / 6.28318 + .5, k = clamp((uOn - vG.w) * 3., 0., 1.), f = min(1., uFlood), ray = abs(fract(a * 12.) - .5) * 2.;
          vec3 warm = vec3(1., .87, .52), pale = vec3(1., .97, .82);
          if (vG.z < .5) return vec4(r < .30 ? pale : warm, k * max(step(r, .30), max(.34 * step(r, .62), .95 * step(.40, r) * step(r, .92) * step(.72 + .3 * r, ray))));
          if (vG.z < 1.5) { float q = r / (.45 + .55 * uFlood); return vec4(q < .2 ? pale : warm, f * max(.9 * step(q, .2), max(.30 * step(q, .40), .7 * step(.24, q) * step(q, 1.) * step(.60 + .4 * q, ray)))); }
          if (vG.z < 2.5) { float v = vG.y * .5 + .5, l = abs(fract(vG.x * 3.5) - .5) * 2.; return vec4(pale, f * (.07 + .20 * step(.80 - .35 * v, l) * v)); }
          if (vG.z < 3.5) return vec4(1., .80, .40, clamp(uOn * 1.5, 0., 1.) * .42);
          float w = fwidth(r) * 1.2; return vec4(pale, f * (.26 * step(r, .80) + .22 * step(.80, r) * step(r, .98) * smoothstep(.5 - w, .5 + w, abs(fract(r * 22.) - .5) * 2.)));
        }`, { uOn: { value: 0 }, uFlood: { value: 0 } }, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 2);
      glow.frustumCulled = false; glow.visible = false;
    })();

    // ───────── ramp
    const DECALS = { bolt: [-5.2, 3.2, -.31, 1.1], vert: [4.9, -2.8, .1, 1.15], stamp: [0, 3.6, -.05, 1.1], skate: [4.9, 3.2, .2, 1] };   // s, z, rotation, scale
    const rampTex = tex(low ? 1024 : 2048, low ? 512 : 1024, (x, w, h) => {
      const px = w / (2 * S_LIP), pz = h / (2 * HALF_W), X = s => (s + S_LIP) * px;
      x.fillStyle = hex(C.ramp); x.fillRect(0, 0, w, h);
      for (let i = 0; i < 17; i++) for (let j = 0; j < 6; j++) {   // weathered ply sheets
        x.fillStyle = `rgba(${rnd() > .5 ? '150,96,84' : '252,238,206'},${rnd() * .26})`;
        x.fillRect(i * 1.22 * px, j * 2.44 * pz, 1.22 * px, 2.44 * pz);
      }
      x.lineCap = 'round';
      for (const sg of [-1, 1]) for (const [a, b, c] of [[S_LIP - .34, S_LIP, hex(C.ink)], [S_LIP - .52, S_LIP - .34, hex(C.pink)], [6.35, 6.95, '#c9503f'], [7.12, 7.28, '#c9503f']]) { x.fillStyle = c; const p = X(sg * a), q = X(sg * b); x.fillRect(Math.min(p, q), 0, Math.abs(q - p), h); }
      x.save(); x.translate(X(0), h * .52); x.fillStyle = '#b8493f'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `${3.3 * pz}px Anton, Impact, sans-serif`; x.fillText('HEUSI', 0, 0, 6.2 * px); x.restore();
      // Stencils. (s, z) in metres; +z is towards the camera, so canvas-down reads upright.
      const decal = (s, z, rot, k, draw) => { x.save(); x.translate(X(s), (z + HALF_W) * pz); x.scale(px * k, pz * k); x.rotate(rot); x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle'; draw(); x.restore(); };
      const word = (t, y, size, max) => { x.font = '100px Anton, Impact, sans-serif'; x.save(); x.translate(0, y); x.scale(size / 100, size / 100); x.fillText(t, 0, 0, max * 100 / size); x.restore(); };
      const poly = pts => { x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); };
      const DK = '#2a1a40', CO = '#c9503f', PA = '#f3e6c8';
      decal(...DECALS.bolt, () => { const b = [[.15, -1.6], [-.55, .2], [-.08, .2], [-.3, 1.6], [.55, -.35], [.08, -.35], [.42, -1.6]]; x.save(); x.translate(.09, .09); poly(b); x.fillStyle = DK; x.fill(); x.restore(); poly(b); x.fillStyle = CO; x.fill(); });
      decal(...DECALS.vert, () => {
        const st = (r0, r1) => { const q = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832, r = i % 2 ? r0 : r1; q.push([Math.cos(a) * r, Math.sin(a) * r]); } return q; };
        poly(st(.84, 1.12)); x.fillStyle = DK; x.fill(); poly(st(.74, 1)); x.fillStyle = CO; x.fill(); x.fillStyle = PA; word('VERT', -.2, .56, 1.3); word("'89", .3, .5, 1);
      });
      decal(...DECALS.stamp, () => { x.strokeStyle = x.fillStyle = DK; x.lineWidth = .07; x.strokeRect(-1.5, -.42, 3, .84); x.lineWidth = .025; x.strokeRect(-1.4, -.32, 2.8, .64); word('RHEIN-MAIN', .01, .5, 2.6); });
      decal(...DECALS.skate, () => skateMark(x, 0, 0, 1.1, DK));
      x.fillStyle = hex(C.ramp); for (let i = 0; i < 1600; i++) { x.globalAlpha = .5 + rnd() * .5; const s = (rnd() - .5) * 2 * 8.6; x.fillRect(X(s), rnd() * h, (1 + rnd() * 9) * w / 2048, (1 + rnd() * 2.4) * w / 2048); } x.globalAlpha = 1;   // paint worn off along the riding direction
      for (let i = 0; i < 90; i++) {   // coping wear: short diagonal grinds on the vert
        x.strokeStyle = `rgba(${i % 3 ? '30,16,44' : '233,214,180'},.45)`; x.lineWidth = (1.5 + rnd() * 3) * w / 2048;
        const sg = i % 2 ? 1 : -1, a = X(sg * (S_LIP - rnd() * .3)), b = rnd() * h; x.beginPath(); x.moveTo(a, b); x.lineTo(a - sg * (.15 + rnd() * .75) * px, b + (rnd() - .5) * 1.4 * pz); x.stroke();
      }
      x.strokeStyle = 'rgba(40,22,52,.62)'; x.lineWidth = w / 1100;
      for (let i = 0; i <= 17; i++) { x.beginPath(); x.moveTo(i * 1.22 * px, 0); x.lineTo(i * 1.22 * px, h); x.stroke(); }
      for (let j = 0; j <= 6; j++) { x.beginPath(); x.moveTo(0, j * 2.44 * pz); x.lineTo(w, j * 2.44 * pz); x.stroke(); }
      x.fillStyle = 'rgba(40,22,52,.7)';
      for (let i = 0; i < 17; i++) for (let j = 0; j < 23; j++) x.fillRect((i * 1.22 + .08) * px, (j * .61 + .1) * pz, w / 800, w / 800);
      for (let i = 0; i < 170; i++) {   // wheel marks follow the riding line
        x.strokeStyle = `rgba(36,20,52,${.06 + rnd() * .22})`; x.lineWidth = (1 + rnd() * 2.4) * w / 2048;
        const a = X((rnd() - .5) * 18), b = rnd() * h, l = (60 + rnd() * 260) * w / 2048; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l / 2, b + (rnd() - .5) * 26, a + l, b + (rnd() - .5) * 34); x.stroke();
      }
    });
    const prof = []; const SEG = low ? 20 : 32;
    prof.push(-S_LIP); for (let i = 0; i <= SEG; i++) prof.push(-S_VERT + i / SEG * (S_VERT - FLAT));
    for (let i = 0; i <= SEG; i++) prof.push(FLAT + i / SEG * (S_VERT - FLAT)); prof.push(S_LIP);
    const PP = prof.map(rampPoint);
    (function () {
      const p = [], n = [], uv = [], ix = [], hh = [], fx = [];
      PP.forEach((q, i) => [HALF_W, -HALF_W].forEach(z => { p.push(q.x, q.y, z); n.push(q.nx, q.ny, 0); uv.push((prof[i] + S_LIP) / (2 * S_LIP), (HALF_W - z) / (2 * HALF_W)); hh.push(prof[i] + z * .05); fx.push(1, 0); }));
      for (let i = 0; i < PP.length - 1; i++) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      for (const [name, arr, s] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2], ['aH', hh, 1], ['aFx', fx, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, s)); g.setIndex(ix);
      shades(add(g, press.material({ map: rampTex, id: 900, stroke: .5, lift: .42, matt: 1, double: true })), false, true);

      const parts = [], shape = new THREE.Shape();
      const X = COPE + DECK;
      shape.moveTo(-X, GROUND); shape.lineTo(X, GROUND); shape.lineTo(X, H - .2); shape.lineTo(COPE, H - .2);
      for (let i = PP.length - 2; i > 0; i--) shape.lineTo(PP[i].x, PP[i].y - .02);
      shape.lineTo(-COPE, H - .2); shape.lineTo(-X, H - .2);
      [HALF_W - .02, -HALF_W + .02].forEach(z => parts.push(part(new THREE.ShapeGeometry(shape), 0x2b2142, 0, 0, z, 0, z > 0 ? 0 : Math.PI)));
      const fz = HALF_W + .03;
      for (const sg of [-1, 1]) {
        for (let k = 0; k < 4; k++) {   // studs on the front truss
          const x = 5.6 + k * 1.24, top = x < COPE ? R - Math.sqrt(Math.max(0, R * R - (x - FLAT) * (x - FLAT))) - .12 : H - .25; if (x > COPE - .1 && x < COPE + .1) continue;
          parts.push(part(box(.12, top - GROUND, .06), 0x4a3768, sg * x, (top + GROUND) / 2, fz));
        }
        parts.push(part(box(2.5, .13, .07), 0x4a3768, sg * 8.25, 2.75, fz));
        for (let i = 0; i < 9; i++) parts.push(part(box(DECK - .04, .2, 2 * HALF_W / 9 - .02), [0xc39260, 0xb07f54, 0xd0a06c][(i * 2 + sg + 1) % 3], sg * (COPE + DECK / 2 + .02), H - .1, -HALF_W + (i + .5) * 2 * HALF_W / 9));
        parts.push(part(box(.06, H - GROUND, 2 * HALF_W), 0x2b2142, sg * X, (H + GROUND) / 2, 0));
        for (const y of [.55, 1.1]) parts.push(...as(1, part(cyl(.035, .035, 2 * HALF_W, 8), 0x5c4a86, sg * (X - .08), H + y, 0, Math.PI / 2),
          part(cyl(.035, .035, DECK - .3, 8), 0x5c4a86, sg * (COPE + DECK / 2 + .12), H + y, -HALF_W + .08, 0, 0, Math.PI / 2)));
        for (let z = -HALF_W + .08; z <= HALF_W; z += 2.3) parts.push(...as(1, part(cyl(.045, .045, 1.15, 8), 0x5c4a86, sg * (X - .08), H + .57, z)));
        parts.push(printed(part(new THREE.PlaneGeometry(3.3, 1.65), 0, sg * 7.7, 1.0, fz + .045), ...flankMap.P2(sg < 0 ? 0 : 1024, 512, 1024, 512)));
      }
      // Ply edge that draws the halfpipe profile in one clean graphic line.
      const strip = (z, a, b, c) => {
        const sp = [], sn = [], si = [];
        PP.forEach(q => { sp.push(q.x - q.nx * a, q.y - q.ny * a, z, q.x - q.nx * b, q.y - q.ny * b, z); sn.push(0, 0, 1, 0, 0, 1); });
        for (let i = 0; i < PP.length - 1; i++) { const k = i * 2; si.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
        e.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3)); e.setIndex(si); return part(e, c);
      };
      parts.push(strip(HALF_W + .07, 0, .15, 0xe6b878), strip(HALF_W + .06, .15, .24, C.ink));
      for (const s of [-1, 1]) parts.push(part(cyl(.075, .075, 2 * HALF_W + .1, 16), C.lime, s * COPE, H - .01, 0, Math.PI / 2));
      shades(add(merge(parts), press.material({ vc: 1, map: flankMap.sheet, id: 400, double: true })), true, true);
    })();

    // ───────── personal best marker
    const flatInk = press.material({ vc: 1, flat: true, double: true, id: 1980 });
    const best = new THREE.Group(); scene.add(best); best.visible = false;
    (function () {
      const p = [];
      for (const s of [-1, 1]) {
        const z = -HALF_W + .2, cx = COPE - 1.5;   // far edge, on the ramp side of the coping: never in front of the decks
        for (const x of [-1.15, -.72, .72, 1.15]) p.push(part(box(.32, .05, .03), C.pink, s * (cx + x), 0, z));
        const cr = new THREE.Shape(); cr.moveTo(-.3, 0); cr.lineTo(-.36, .36); cr.lineTo(-.15, .18); cr.lineTo(0, .44); cr.lineTo(.15, .18); cr.lineTo(.36, .36); cr.lineTo(.3, 0); cr.closePath();
        p.push(part(new THREE.ShapeGeometry(cr), C.ui, s * cx, -.16, z + .02));
      }
      best.add(new THREE.Mesh(merge(p), flatInk));
    })();

    // ───────── birds: flapping ink chevrons drifting past the sun
    (function () {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1, .1, 0, 0, .24, 0, 0, 0, 0, 0, .24, 0, 1, .1, 0], 3));
      const n = 7, im = new THREE.InstancedMesh(g, press.decal(`uniform float uTime; void main(){
          vec4 o = instanceMatrix[3]; float ph = o.x * 1.7, s = length(instanceMatrix[0].xyz); vec3 p = position * s;
          p.y += abs(position.x) * s * (.25 + .55 * sin(uTime * 4. + ph));
          o.x = mod(o.x + uTime * 1.6 + 45., 90.) - 45.; o.y += sin(uTime * .7 + ph) * .5;
          gl_Position = projectionMatrix * viewMatrix * vec4(o.xyz + p, 1.); }`, 'vec4 ink(){ return vec4(.11, .06, .20, 1.); }'), n), M = new THREE.Matrix4();
      [[-9, 17, 1], [-6.6, 18.2, .8], [-4.6, 17.2, .72], [14, 21, .9], [16.4, 20.2, .75], [-32, 20, .9], [-29, 19, .7]].forEach(([x, y, k], i) => { M.makeScale(k, k, k); M.setPosition(x, y, -46); im.setMatrixAt(i, M); });
      im.frustumCulled = false; scene.add(im);
    })();

    // ───────── rider (all bones live in body space: +Y feet→head, +Z facing, +X rider's left)
    // Skate measures in body units: plate and boot are drawn around them and the contact solver below uses the same numbers.
    const WR = .066, WX = .093, WW = .060, PLATE = .098, TOE_R = .045, STOP = [.0532, .274];   // wheel radius, half track, wheel width, underside of the plate, toe stop radius and the centre of its face
    const AXLES = [.145, -.12], AXLE_MID = .0125;
    const L1 = .47, L2 = .46, A1 = .30, A2 = .29, ANK = .31, SH = .47, SCALE = 1.24;
    let bodyTex = null, faceMat = null;
    const rider = new THREE.Group(); scene.add(rider);
    rider.scale.setScalar(SCALE);
    const riderMat = press.material({ vc: 1, map: tex(4, 4, () => {}), weight: 1, id: 1300, double: true });
    let B = {};
    function bone(parts, cast) {
      const m = shades(new THREE.Mesh(merge(parts), riderMat), cast !== false, true); m.frustumCulled = false; rider.add(m); return m;
    }
    // ───────── heads, in head units: 1 = half the head height, a = angle from the front. Skull, brow, cheekbones and jaw are one sculpted surface;
    // light and strokes do the modelling, the drawing on top only adds brows, eyes and mouth.
    const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, bump = (v, c, w) => Math.exp(-((v - c) / w) * ((v - c) / w));
    function skullRows(f) {   // [height, half width, front depth, back depth, squareness]
      const low = f ? [[-.2, .735, .81, .88, 2.2], [-.45, .625, .785, .66, 2.2], [-.66, .490, .750, .38, 2.2], [-.84, .315, .690, .12, 2.2], [-.95, .16, .52, .02, 2.1]] : [[-.2, .765, .82, .90, 2.3], [-.45, .720, .81, .76, 2.5], [-.66, .655, .80, .54, 2.8], [-.84, .510, .80, .32, 2.9], [-.95, .31, .67, .12, 2.5]];
      return [[1, 0, 0, 0, 2], [.93, .36, .38, .42, 2], [.78, .60, .62, .72, 2.1], [.5, .74, .80, .92, 2.2], [.2, .77, .86, .97, 2.3], [0, .75, .81, .96, 2.3], ...low, [-1, 0, .36, 0, 2]];
    }
    const NOSE = [[.17, 0, .055], [.05, .016, .052], [-.07, .052, .056], [-.17, .104, .066], [-.225, .128, .076], [-.262, .112, .086], [-.300, .036, .092], [-.335, 0, .092]];   // hers grows out of the skull: a short bridge, a tip that turns up. [height, how far it stands out, width]
    function skullAt(rows, f, a, y, push) {
      const [w, zf, zb, n] = along(rows, y), sx = Math.sin(a), cz = Math.cos(a), z = Math.max(.001, cz > 0 ? zf : zb), W = Math.max(.001, w), b = Math.abs(Math.atan2(sx, cz));
      let r = Math.pow(Math.pow(Math.abs(sx) / W, n) + Math.pow(Math.abs(cz) / z, n), -1 / n);
      r += .036 * (f ? .5 : 1) * bump(y, .20, .07) * (1 - sstep(.5, .85, b)) - .060 * bump(b, .42, .20) * bump(y, .04, .10) + .034 * bump(b, .78, .22) * bump(y, -.20, .12)
        - (f ? .030 : .042) * bump(b, .82, .25) * bump(y, -.50, .15) + (f ? bump(b, 0, .20) * (.058 * bump(y, -.518, .036) + .060 * bump(y, -.604, .042) - .018 * bump(y, -.70, .040)) : .030 * bump(b, 0, .28) * bump(y, -.50, .14)) + .046 * (f ? .6 : 1) * bump(b, 0, f ? .16 : .24) * bump(y, -.84, .10) + (f ? 0 : .030 * bump(b, 1.25, .3) * bump(y, -.62, .12));
      if (f && b < .4) { const [h, k] = along(NOSE, y); r += h * bump(b, 0, k); }
      r = Math.max(0, r + (push || 0) * Math.min(1, r * 3)); return [r * sx, y, r * cz];
    }
    const wrapA = u => Math.PI * 2 * u - .5 * Math.sin(Math.PI * 2 * u);   // twice as many columns across the face
    function headShape(f) { const rows = skullRows(f); return (u, v) => {   // sunk below the drawn window, or the two surfaces cut through each other across the eyes
      const a = wrapA(u), y = Math.cos(Math.PI * v), b = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      return skullAt(rows, f, a, y, -.07 * (1 - sstep(FACE_A - .32, FACE_A - .14, b)) * sstep(FACE_T - FACE_H + .02, FACE_T - FACE_H + .10, y) * (1 - sstep(FACE_T - .16, FACE_T - .04, y)));
    }; }
    function noseShape(k) {   // his: a wedge
      const S = [], q = (...p) => S.push(...p), T = [.052, .17, .84], M = [.058 * k, -.05, .985], I = [.064 * k, -.255, 1.135], U = [.048 * k, -.335, 1.06], A = [.150 * k, -.325, .85], N = [.125, .06, .78], m = p => [-p[0], p[1], p[2]];
      q(T, m(T), m(M), T, m(M), M, M, m(M), m(I), M, m(I), I, I, m(I), m(U), I, m(U), U, U, m(U), m(A), U, m(A), A);
      for (const [a, b, c] of [[T, M, N], [M, A, N], [M, I, A], [I, U, A]]) q(a, b, c, m(a), m(c), m(b));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(S.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(S.length * 2), 2)); g.computeVertexNormals();
      const n = g.attributes.normal, soft = .35, N1 = new THREE.Vector3(); for (let i = 0; i < n.count; i++) { N1.set(n.getX(i), n.getY(i) * (1 - soft), n.getZ(i) + soft).normalize(); n.setXYZ(i, N1.x, N1.y, N1.z); }   // turned toward the face, so the shadow side stays a plane and not a hole
      return g;
    }
    const FACE_A = 1.16, FACE_T = .62, FACE_H = 1.6, ARC = .82;   // the drawn window: ± angle, top, height; arc length per radian
    // Sheet for prints: the garment around the torso on top, below it marks with a clear ground (cap, chest, two arms) and the lens.
    const SHEET = [1024, 1536], win = (x, y, w, h) => [x / SHEET[0], 1 - (y + h) / SHEET[1], (x + w) / SHEET[0], 1 - y / SHEET[1]];
    const PRINTS = { coat: win(0, 0, 1024, 512), cap: win(0, 512, 256, 256), chest: win(256, 512, 256, 256), armL: win(512, 512, 512, 256), armR: win(0, 768, 512, 256), lens: win(512, 768, 256, 256), crop: win(768, 768, 256, 256), stickL: win(0, 1024, 256, 256), stickR: win(256, 1024, 256, 256), graze: win(512, 1024, 256, 256), patch: win(768, 1024, 256, 256), boot: win(0, 1280, 512, 256), kneeL: win(512, 1280, 256, 256), kneeR: win(768, 1280, 256, 256) };
    function drawPrints(x, f, coat, skin, boot, knee) {
      const INK = hex(C.ink), PAPER = '#f2e8d2', at = (px, py, w, h, fn) => { x.save(); x.beginPath(); x.rect(px, py, w, h); x.clip(); x.translate(px, py); fn(w, h); x.restore(); };
      at(0, 0, 1024, 512, (w, h) => {
        x.fillStyle = hex(coat); x.fillRect(0, 0, w, h);
        if (f) {   // cut-off vest with a back patch
          x.fillStyle = hex(C.pink); x.beginPath(); x.arc(w / 2, h * .46, 148, 0, 7); x.fill(); x.lineWidth = 9; x.strokeStyle = PAPER; x.beginPath(); x.arc(w / 2, h * .46, 126, 0, 7); x.stroke(); skateMark(x, w / 2 + 14, h * .46, 92, PAPER, -.12);
          x.strokeStyle = 'rgba(242,232,210,.55)'; x.lineWidth = 3; x.setLineDash([12, 9]); for (const k of [.06, .94]) { x.beginPath(); x.moveTo(w * k, 0); x.lineTo(w * k, h); x.stroke(); } x.beginPath(); x.moveTo(0, h * .93); x.lineTo(w, h * .93); x.stroke(); x.setLineDash([]);
          for (const k of [.13, .87]) { x.save(); x.translate(w * k, h * .42); x.fillStyle = k < .5 ? '#e0a23a' : PAPER; x.beginPath(); x.arc(0, 0, 24, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 5; x.stroke(); x.restore(); }
        } else {   // rink shirt: two paper stripes down the front, the park's mark on the back
          x.fillStyle = PAPER; for (const k of [.105, .895]) { x.fillRect(w * k - 30, 0, 60, h); } x.fillStyle = hex(C.orange); for (const k of [.105, .895]) x.fillRect(w * k - 9, 0, 18, h);
          skateMark(x, w / 2 + 20, h * .34, 116, PAPER, -.1); x.fillStyle = PAPER; x.font = '92px Anton, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ROLL HIGH', w / 2, h * .76, 300);
        }
      });
      at(0, 512, 256, 256, () => skateMark(x, 142, 134, f ? 96 : 96, PAPER, -.08));
      at(256, 512, 256, 256, () => { if (f) { x.fillStyle = hex(C.pink); x.font = '104px Anton, Impact, sans-serif'; x.textAlign = 'center'; x.fillText('LOUD', 128, 150, 230); } else skateMark(x, 146, 128, 86, INK, -.08); });
      const line = (w, ...p) => { x.lineWidth = w; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) x.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); x.stroke(); };
      x.lineCap = 'round'; x.strokeStyle = x.fillStyle = '#241638';
      at(512, 512, 512, 256, () => { if (!f) return;   // upper arm: a swallow and bands
        x.save(); x.translate(180, 112); x.beginPath(); x.moveTo(-86, -30); x.quadraticCurveTo(-30, -58, 6, -10); x.quadraticCurveTo(60, -78, 116, -58); x.quadraticCurveTo(70, -20, 34, 22); x.lineTo(74, 72); x.lineTo(20, 46); x.lineTo(6, 84); x.quadraticCurveTo(-22, 30, -18, 8); x.quadraticCurveTo(-50, -18, -86, -30); x.fill(); x.restore();
        x.fillRect(0, 212, 512, 9); x.fillRect(0, 230, 512, 18); });
      at(0, 768, 512, 256, () => {   // forearm: rose and thorns, or an old anchor
        if (f) { for (let i = 0; i < 4; i++) { x.lineWidth = 9; x.beginPath(); x.arc(190, 90, 14 + i * 15, i * 1.7, i * 1.7 + 4.6); x.stroke(); } line(9, 190, 150, 170, 200, 204, 250); for (const s of [-1, 1]) { x.beginPath(); x.ellipse(190 + s * 44, 184, 34, 14, s * .5, 0, 7); x.fill(); } }
        else { line(16, 200, 50, 200, 120, 200, 190); line(14, 150, 96, 200, 96, 250, 96); line(16, 134, 150, 150, 206, 200, 208, 250, 206, 266, 150); x.lineWidth = 12; x.beginPath(); x.arc(200, 40, 18, 0, 7); x.stroke(); } });
      // wear and tear: every mark is a story from a slam
      const cut = (c, w, ...p) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); for (let i = 0; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); }, blot = (c, ...p) => { x.fillStyle = c; x.beginPath(); for (let i = 0; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fill(); };
      const scrape = (c, px, py, n, len, tilt) => { for (let i = 0; i < n; i++) { const q = (i * .618) % 1, l = len * (.4 + q * .6), ox = px + (q - .5) * len * .5, oy = py + i * 9; cut(c, 2.5 + (i % 3) * 1.8, ox, oy, ox + l, oy - l * tilt); } };
      if (!f) at(768, 768, 256, 256, () => {   // cropped hair: closed under the cap, single bristles where it fades into the skin
        x.lineCap = 'butt'; for (let i = 0; i < 900; i++) { const q = (i * .618034) % 1, k = Math.pow((i * .7548777) % 1, 1.35), y = k * 236 - 12; cut(['#d8d0c6', '#b9b0ab', '#8f8791', '#e6dfd2', '#6c6474'][i % 5], 5.5 - k * 3, q * 256, y, q * 256 + 5, y + 26 - k * 8); } x.lineCap = 'round'; });
      if (f) {
        at(0, 1024, 256, 256, () => {   // helmet, her left: a bolt sticker, half torn, and road rash
          x.save(); x.translate(104, 104); x.rotate(-.16); x.fillStyle = INK; x.beginPath(); x.arc(0, 0, 74, 0, 7); x.fill(); x.fillStyle = hex(C.lime); x.beginPath(); x.arc(0, 0, 65, 0, 7); x.fill(); blot(INK, 14, -54, -34, 8, -4, 8, -16, 54, 36, -10, 6, -10); x.restore();
          blot('#f2e8d2', 142, 168, 186, 120, 178, 146, 196, 150, 168, 178); scrape('#f7b3c8', 120, 196, 6, 110, .30); });
        at(256, 1024, 256, 256, () => {   // her right: a strip of a gig sticker, a crack that was taped and ridden on
          x.save(); x.translate(92, 176); x.rotate(.12); x.fillStyle = INK; x.fillRect(-84, -40, 168, 80); x.fillStyle = PAPER; x.fillRect(-77, -33, 154, 66); x.fillStyle = hex(C.pink); x.font = '56px Anton, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('SLAM', 0, 4, 140); x.restore();
          cut(INK, 9, 250, 20, 214, 50, 222, 74, 178, 92, 184, 116, 140, 118); cut(INK, 5, 214, 50, 190, 40, 176, 48); cut(INK, 5, 184, 92, 206, 112); cut('#ffb7cc', 3, 250, 28, 220, 54, 228, 78, 186, 97);
          x.save(); x.translate(212, 66); x.rotate(-.75); x.fillStyle = '#cfc6b4'; x.fillRect(-15, -44, 30, 88); x.strokeStyle = INK; x.lineWidth = 4; x.strokeRect(-15, -44, 30, 88); x.restore(); scrape('#f7b3c8', 20, 40, 5, 90, .2); });
      }
      at(512, 1024, 256, 256, () => { for (let i = 0; i < 9; i++) { const q = (i * .618) % 1; cut(i % 3 ? '#8e2a2c' : '#5e1624', 8 + (i % 3) * 5, 60 + q * 40, 52 + i * 18, 120 + q * 90, 34 + i * 18); } blot('#5e1624', 96, 96, 150, 78, 176, 104, 150, 150, 108, 146); blot('#a83c34', 112, 104, 146, 92, 158, 110, 142, 136, 116, 132); });
      at(768, 1024, 256, 256, () => {
        if (f) {   // ripped thigh: skin behind a few stubborn threads
          blot(INK, 20, 128, 44, 88, 74, 98, 100, 62, 136, 84, 170, 60, 196, 92, 238, 104, 222, 140, 236, 168, 190, 172, 158, 200, 124, 178, 90, 196, 64, 164, 34, 162);
          blot(hex(skin), 34, 128, 56, 104, 80, 112, 106, 82, 136, 102, 168, 80, 188, 106, 222, 116, 208, 142, 218, 158, 184, 160, 154, 184, 124, 164, 92, 180, 72, 152, 46, 152);
          for (const [a, b, c, d] of [[70, 98, 84, 176], [112, 74, 116, 180], [150, 84, 146, 188], [190, 94, 188, 172]]) cut('#b9d4c8', 6, a, b, (a + c) / 2 + 7, (b + d) / 2, c, d);
        } else {   // a patch, sewn on by hand
          blot(INK, 34, 40, 216, 30, 226, 214, 44, 224); blot(hex(C.orange), 44, 50, 206, 40, 216, 204, 54, 214); skateMark(x, 136, 130, 58, INK, -.1);
          for (let i = 0; i < 6; i++) { const k = 58 + i * 29; cut(PAPER, 6, k, 32, k + 3, 56); cut(PAPER, 6, k, 202, k + 3, 226); cut(PAPER, 6, 30, k, 56, k + 3); cut(PAPER, 6, 204, k, 230, k + 3); }
        } });
      at(0, 1280, 512, 256, (w, h) => {   // boot from the side, toe on the right: stripes, a bumper that has kissed the ramp, wheel marks, dust
        x.fillStyle = hex(boot); x.fillRect(0, 0, w, h); const S1 = f ? hex(C.pink) : hex(C.orange), S2 = f ? hex(C.cyan) : PAPER;
        blot(INK, 150, 256, 206, 256, 268, 96, 214, 96); blot(S1, 158, 256, 198, 256, 258, 96, 222, 96); blot(INK, 222, 256, 268, 256, 318, 128, 276, 128); blot(S2, 230, 256, 260, 256, 308, 128, 284, 128);
        blot(INK, 408, 256, 420, 176, 512, 140, 512, 256); blot(f ? '#d9a878' : '#cfc3ac', 418, 256, 430, 186, 512, 152, 512, 256);
        const D = f ? 'rgba(74,52,70,.75)' : 'rgba(214,196,170,.62)'; scrape(D, 380, 168, 8, 90, .34); scrape(D, 26, 176, 7, 84, -.1);
        x.strokeStyle = f ? 'rgba(40,26,52,.8)' : 'rgba(240,122,48,.75)'; x.lineWidth = 9; x.setLineDash([16, 9]); x.beginPath(); x.arc(70, 262, 86, 3.6, 6.0); x.stroke(); x.setLineDash([]);
        x.fillStyle = f ? 'rgba(120,86,74,.5)' : 'rgba(176,148,120,.42)'; for (let i = 0; i < 90; i++) { const q = (i * .618) % 1, y = 1 - Math.pow((i * .7549) % 1, 2) * .5; x.fillRect(q * w, y * h - 8, 5 + i % 6, 4); } });
      for (const k of [0, 1]) at(512 + k * 256, 1280, 256, 256, () => {   // knee caps: both ground down, one held together with tape
        x.fillStyle = hex(knee); x.fillRect(0, 0, 256, 256); const L = f ? '#9a8cc0' : '#8a7d92', G = f ? '#2a2044' : '#5b4a60'; x.lineCap = 'butt';
        scrape(L, 70, 60, 14, 150, .22); scrape(G, 110, 96, 8, 110, .30); blot(G, 92, 178, 150, 160, 176, 182, 128, 204);
        if (!k) for (const a of [.55, -.62]) { x.save(); x.translate(128, 120); x.rotate(a); x.fillStyle = INK; x.fillRect(-170, -31, 340, 62); x.fillStyle = f ? '#d8d0c0' : hex(C.orange); x.fillRect(-170, -24, 340, 48); for (let i = 0; i < 7; i++) cut('rgba(40,24,50,.45)', 4, -150 + i * 46, -24, -158 + i * 46, 24); x.restore(); } x.lineCap = 'round'; });
      at(512, 768, 256, 256, () => { ['#2a1022', '#5e1f24', '#a8421f', '#e8892c'].forEach((c, i) => { x.fillStyle = c; x.fillRect(0, [0, 104, 158, 206][i], 256, 120); }); x.fillStyle = '#fff3d8'; x.beginPath(); x.moveTo(70, 30); x.lineTo(112, 30); x.lineTo(58, 178); x.lineTo(30, 178); x.fill(); x.beginPath(); x.moveTo(132, 30); x.lineTo(146, 30); x.lineTo(98, 160); x.lineTo(88, 160); x.fill(); });
    }
    function drawFace(x, w, h, f, mood, skin, far) {   // far: the poster version for a small figure, bigger and bolder with nothing fine
      const INK = '#0e0a1c', WHITE = '#f6efe0', M = { cool: 'smirk', focus: 'line', grin: 'open', pain: 'teeth' }[mood], tense = mood === 'focus' || mood === 'pain';
      x.fillStyle = skin; x.fillRect(0, 0, w, h); x.translate(w / 2, h * FACE_T / FACE_H); x.scale(w / (2 * FACE_A * ARC), -h / FACE_H); x.lineCap = x.lineJoin = 'round';
      const path = q => { x.beginPath(); x.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 4) x.quadraticCurveTo(q[i], q[i + 1], q[i + 2], q[i + 3]); };
      const line = (lw, c, ...q) => { path(q); x.strokeStyle = c; x.lineWidth = lw * (far ? 1.9 : 1); x.stroke(); }, shape = (c, ...q) => { path(q); x.closePath(); x.fillStyle = c; x.fill(); }, poly = (c, ...q) => { x.beginPath(); for (let i = 0; i < q.length; i += 2) x.lineTo(q[i], q[i + 1]); x.closePath(); x.fillStyle = c; x.fill(); };
      for (const s of [-1, 1]) {
        x.save(); x.scale(s, 1);
        const d = tense ? -.05 : mood === 'grin' ? .03 : s > 0 && !f ? .03 : 0;
        const o = mood === 'pain' ? 0 : f ? (mood === 'focus' ? .062 : mood === 'grin' ? .080 : .088) : mood === 'focus' ? .030 : .045;
        const E = f ? [.155, .004, .31, .045 + o * 1.55, .505, .068, .40, -.082, .155, .004] : [.17, .01, .32, .03 + o * 1.5, .48, .035, .36, -.05, .17, .01];
        x.save(); if (far) { x.translate(.33, .03); x.scale(1.28, 1.5); x.translate(-.33, -.03); }
        if (f) shape('rgba(52,16,44,.72)', .15, .035, .32, .20, .56, .125, .60, .14, .60, .14, .50, .0, .36, -.01, .24, -.01, .15, .035);   // smoky lids
        if (o) {
          shape(WHITE, ...E); x.save(); path(E); x.clip(); const cx = .328, cy = f ? .036 : .02, R = f ? .078 : .062, disc = (c, px, py, q) => { x.fillStyle = c; x.beginPath(); x.arc(px, py, q, 0, 7); x.fill(); };
          disc(far ? INK : '#2a1010', cx, cy, far ? R * 1.35 : R); if (!far) { disc(f ? '#8a4a1e' : '#4c5a6a', cx, cy - .006, R * .80); disc(f ? '#d08a36' : '#8296a4', cx, cy - .030, R * .46); disc(INK, cx, cy, R * .48); }
          x.fillStyle = 'rgba(14,10,28,.55)'; x.fillRect(.1, cy + R * .62, .5, .2); disc('#fff', cx - .030, cy + .030, f ? .021 : .015); if (!far && f) disc('#fff', cx + .030, cy - .032, .009); x.restore();
        }
        if (f) {   // lash line with a wing
          line(far ? .034 : .044, INK, .140, .0, .31, .062 + o * 1.55, .525, .076, .58, .108, .635, .170); if (!far) line(.016, INK, .23, -.040, .37, -.078, .50, .012);
        } else line(.030, INK, .155, .012, .32, .045 + o * 1.5, .50, .035);
        x.restore();
        if (o) { x.save(); if (far) { x.translate(.33, .03); x.scale(1.28, 1.5); x.translate(-.33, -.03); } x.globalCompositeOperation = 'destination-out'; path(E); x.closePath(); x.fillStyle = 'rgba(0,0,0,.28)'; x.fill(); x.restore(); }   // thin alpha marks the eye: ink.js keeps shadow strokes off it
        if (f) { const up = d + (mood === 'cool' && s > 0 ? .046 : mood === 'cool' ? -.026 : 0) + (far ? .06 : 0), th = far ? .05 : 0; poly('#2a1020', .10, .176 + up - th, .125, .236 + up, .40, .322 + up * .7, .62, .228 + up * .6, .40, .264 + up * .7 - th); }   // one brow asks: is that all?
        else {   // brows and a few years around the lenses
          poly('#3a3440', .08, .205 + d, .10, .295 + d, .42, .335 + d * .3, .62, .235, .42, .262 + d * .3);
          line(.014, INK, .62, -.02, .66, -.05, .70, -.09); line(.014, INK, .64, .04, .69, .03, .74, .0);
        }
        // cheekbone strokes and the fold beside the mouth
        if (!far) for (let i = 0; i < (f ? 3 : 5); i++) line(.013, INK, .60 + i * .035, -.24 - i * .045, .54, -.32 - i * .05, .45 + i * .035, -.36 - i * .06);
        if (!f || mood === 'grin') line(.016, INK, .185, -.355, .29, -.44, mood === 'grin' ? .325 : .285, -.56);
        if (f) line(.013, '#8a4630', .024, -.300, .044, -.314, .064, -.294); else line(.018, INK, .07, -.365, .10, -.385, .13, -.375);
        x.restore();
      }
      if (f) { if (!far) { line(.012, 'rgba(138,70,48,.85)', .072, -.205, .092, -.240, .082, -.272); x.fillStyle = 'rgba(255,232,204,.75)'; x.beginPath(); x.arc(-.014, -.205, .015, 0, 7); x.fill(); } }   // the nose: a wing, a light and two nostrils
      if (!f && !far) { x.fillStyle = 'rgba(46,34,58,.50)'; for (let i = 0; i < 150; i++) { const a = (i * .618) % 1, b = (i * .7549) % 1, u = (a - .5) * 1.5, y = -.47 - b * .5 + Math.abs(u) * .22; if (Math.hypot(u / .25, (y + .60) / .10) > 1) x.fillRect(u, y, .010, .020); } line(.014, INK, 0, -.80, .012, -.84, 0, -.875); }
      if (f) {   // a plaster from the last slam, a few freckles
        x.save(); x.translate(-.46, -.17); x.rotate(.35); x.fillStyle = '#f0dcb4'; x.fillRect(-.115, -.042, .23, .084); x.fillStyle = '#d9a878'; x.fillRect(-.04, -.042, .08, .084); x.lineWidth = .012; x.strokeStyle = INK; x.strokeRect(-.115, -.042, .23, .084); x.restore();
        x.fillStyle = 'rgba(96,38,40,.7)'; if (!far) for (const [a, b] of [[.24, -.16], [.31, -.20], [.38, -.15], [-.22, -.17], [.29, -.11], [-.28, -.21]]) { x.beginPath(); x.arc(a, b, .010, 0, 7); x.fill(); }
      }
      const y = f ? -.555 : -.565, lip = '#8e1f3e';
      if (M === 'open') { const o = [-.215, y + .075, 0, y + .045, .235, y + .100, .17, y - .125, .0, y - .130, -.15, y - .125, -.215, y + .075]; path(o); x.lineWidth = f ? .062 : .040; x.strokeStyle = f ? lip : INK; x.stroke(); x.fillStyle = '#3a0818'; x.fill(); x.save(); x.clip(); x.fillStyle = WHITE; x.fillRect(-.3, y + .008, .6, .2); if (!f) { x.fillStyle = '#3a0818'; x.beginPath(); x.moveTo(.040, y); x.lineTo(.105, y); x.lineTo(.105, y + .040); x.lineTo(.066, y + .024); x.fill(); line(.007, 'rgba(14,10,28,.5)', .04, y, .04, y + .03, .04, y + .06); line(.007, 'rgba(14,10,28,.5)', .105, y, .105, y + .03, .105, y + .07); line(.007, 'rgba(14,10,28,.5)', -.03, y, -.03, y + .03, -.03, y + .06); } x.fillStyle = '#c23a4e'; x.beginPath(); x.ellipse(.01, y - .135, .11, .05, 0, 0, 7); x.fill(); x.restore(); line(.016, INK, -.215, y + .075, 0, y + .045, .235, y + .100); line(.018, INK, -.06, y - .185, 0, y - .20, .07, y - .185); }
      else if (M === 'teeth') { const o = [-.20, y + .055, 0, y + .075, .21, y + .060, .23, y - .04, .16, y - .075, 0, y - .085, -.16, y - .070, -.23, y - .02, -.20, y + .055]; path(o); x.lineWidth = f ? .055 : .036; x.strokeStyle = f ? lip : INK; x.stroke(); x.fillStyle = WHITE; x.fill(); line(.014, INK, -.20, y - .005, 0, y - .012, .21, y - .005); for (let i = -2; i <= 2; i++) line(.012, INK, i * .075, y + .06, i * .075, y, i * .075, y - .075); }
      else if (f) { const t = M === 'smirk' ? .052 : -.004; shape(lip, -.150, y, -.08, y + .055, -.015, y + .032, .06, y + .062, .165, y + t, .09, y - .095, .0, y - .088, -.09, y - .080, -.150, y); line(.018, INK, -.165, y, 0, y - .024 + t * .4, .185, y + t + .012); if (M === 'smirk') line(.016, INK, .205, y + .095, .226, y + .060, .206, y + .028); }
      else { if (M === 'smirk') {   // half a grin, one tooth chipped
          const q = [-.10, y - .030, .06, y - .020, .235, y + .085, .20, y - .075, .06, y - .080, -.04, y - .078, -.10, y - .030]; shape(WHITE, ...q); x.save(); path(q); x.clip(); poly(INK, .078, y - .10, .142, y - .10, .142, y - .040, .104, y - .018, .078, y - .050); if (!far) for (const k of [.010, .078, .142, .196]) line(.007, 'rgba(14,10,28,.6)', k, y - .1, k, y, k + .004, y + .08); x.restore();
          line(.026, INK, ...q); line(.034, INK, -.175, y - .012, .04, y - .040, .240, y + .088); line(.024, INK, .262, y + .128, .288, y + .08, .258, y + .040); } else line(.034, INK, -.16, y, 0, y + .012, .17, y - .004); line(.017, INK, -.065, y - .110, .0, y - .128, .075, y - .108); }
      if (f) {   // the same thin alpha, feathered: about 70 % calm under the nose, 60 % around the mouth, gone at the outer cheeks
        x.globalCompositeOperation = 'destination-out';
        for (const [cy, rx, ry, k, core] of [[-.29, .15, .12, .125, .55], [-.55, 1.12, .44, .134, .50]]) { x.save(); x.translate(0, cy); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(0,0,0,${k})`); g.addColorStop(core, `rgba(0,0,0,${k})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); }
        x.globalCompositeOperation = 'source-over';
      }
    }
    function buildHead(f, skin, hair) {
      const K = f ? .196 : .205, hy = .012 + K, zo = .028, rows = skullRows(f), at = (a, y, d) => skullAt(rows, f, a, y, d), P = (g, c, x, y, z, rx, ry, rz) => part(g, c, (x || 0) * K, hy + (y || 0) * K, zo + (z || 0) * K, rx, ry, rz, K), hd = [];
      const bar = (a, b, r, c) => { const m = beam(a.map(n => n * K), b.map(n => n * K), r * K, r * K, c, 6); m.g.translate(0, hy, zo); return m; };
      const put = (id, ...p) => hd.push(...as(id, ...p));
      put(30, P(loft(low ? 36 : 52, low ? 26 : 38, headShape(f)), skin), ...(f ? [] : [P(noseShape(1.04), skin)]));
      for (const s of [-1, 1]) { const e = at(s * 1.66, -.06, .03); put(s > 0 ? 36 : 37, P(ball(.19, .40, 1.2, .78, 12), skin, e[0], -.06, e[2], .15, s * -.4)); put(s > 0 ? 28 : 29, P(ball(.10, .3, 1.25, .8, 8), 0x7a3a34, e[0] + s * .066, -.05, e[2] + .035, .15, s * -.4)); if (f) put(41, P(torus(.115, .020, 18), 0xe9c25a, e[0] + s * .055, -.38, e[2] + .02, 0, s * 1.1)); }
      // hair below the hat: a shell with its own lower edge
      // His is cropped: a short sideburn, bare around the ear, a shadow of hair down the nape.
      const edge = f ? a => lerp(.34, -.62, sstep(.96, 1.9, a)) : a => a < 1.52 ? lerp(.10, -.22, sstep(1.06, 1.22, a)) + .46 * sstep(1.36, 1.48, a) : lerp(.24, -.50, sstep(1.88, 2.15, a)), a0 = f ? .98 : 1.06;
      if (f) put(31, P(loft(34, 8, (u, v) => { const a = lerp(a0, Math.PI * 2 - a0, u), b = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return at(a, lerp(.55, edge(b), v), .035 * Math.sin(Math.min(1, v * 1.02) * Math.PI * .55) + .012 + .014 * FOLD(a * 9)); }), hair));
      else for (let k = 0; k < 12; k++) put(30, printed(P(loft(9, 8, (u, v) => { const a = lerp(a0, Math.PI * 2 - a0, (k + u) / 12), b = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return at(a, lerp(.42, edge(b), v), .012); }), 0), ...PRINTS.crop));
      const shell = (rows, rim, d, seam) => (u, v) => { const a = Math.PI * 2 * u, b = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), e = rim(b), t = rows[0][0], y = e + (t - e) * Math.cos(v * Math.PI / 2), [w, zf, zb] = along(rows, y), k = 1 + d - (seam ? seam(a, y) : 0); return [w * k * Math.sin(a), y, (Math.cos(a) > 0 ? zf : zb) * k * Math.cos(a)]; };
      if (f) {   // skate helmet: deep matte shell, vents, worn stickers, dark straps
        const H = [[1.34, 0, 0, 0], [1.30, .36, .40, .42], [1.13, .73, .82, .87], [.86, .925, 1.03, 1.10], [.55, .965, 1.075, 1.16], [.25, .95, 1.05, 1.17], [-.3, .90, 1.0, 1.12]], rim = b => lerp(.40, -.20, sstep(1.75, 2.5, b)) - .10 * sstep(.6, 1.2, b) * (1 - sstep(1.7, 2.2, b)), S = shell(H, rim, 0);
        put(32, ...gloss(P(loft(40, 16, S), C.helmet)));
        put(33, P(loft(40, 6, (u, v) => { const p = S(u, 1), q = v * Math.PI * 2, l = Math.hypot(p[0], p[2]) || 1; return [p[0] + p[0] / l * .034 * Math.cos(q), p[1] - .045 * Math.sin(q), p[2] + p[2] / l * .034 * Math.cos(q)]; }), C.ink));
        for (const s of [-1, 1]) for (const [x, y, z, rx] of [[.34, 1.13, .52, .55], [.36, 1.21, .05, .02], [.34, 1.12, -.48, -.5]]) put(42, P(ball(.13, .50, .34, 1.35, 10), C.ink, s * x, y, z, rx, 0, s * -.36));
        const mark = printed(P(loft(8, 8, (u, v) => { const a = lerp(-.36, .36, u), y = lerp(1.0, .52, v), [w, zf] = along(H, y); return [w * 1.012 * Math.sin(a), y, zf * 1.012 * Math.cos(a)]; }), 0), ...PRINTS.cap); put(32, mark);
        for (const [a0, a1, y0, y1, p] of [[.72, 1.62, .98, .30, PRINTS.stickL], [-1.62, -.72, .98, .30, PRINTS.stickR]]) put(32, printed(P(loft(12, 10, (u, v) => { const a = lerp(a0, a1, u), y = lerp(y0, y1, v), [w, zf, zb] = along(H, y); return [w * 1.012 * Math.sin(a), y, (Math.cos(a) > 0 ? zf : zb) * 1.012 * Math.cos(a)]; }), 0), ...p));
        for (const s of [-1, 1]) { const q = [[1.42, .22], [1.36, -.25], [1.18, -.62], [.70, -.92], [0, -1.0]].map(([a, y]) => at(s * a, Math.max(y, -.965), .035)), r = [[1.95, .1], [1.55, -.42], [1.18, -.62]].map(([a, y]) => at(s * a, y, .055)); for (const l of [q, r]) for (let i = 1; i < l.length; i++) put(38, bar(l[i - 1], l[i], .026, C.ink)); }
        for (const [a, b, r] of [[-.72, -1.10, .05], [-.54, -.98, .042], [.76, 1.06, .05]]) put(31, P(loft(6, 8, (u, v) => { const p = at(lerp(a, b, v * v), lerp(.46, -.02 - Math.abs(b) * .22, v), .055 + .03 * Math.sin(v * 3)), q = u * Math.PI * 2, k = r * (1 - v * .85); return [p[0] + k * Math.cos(q), p[1], p[2] - k * .6 * Math.sin(q)]; }), hair));
      } else {   // black cap with the white skate, a curved peak and amber aviators below it
        const CAP = 0x1b152e, H = [[1.17, 0, 0, 0], [1.145, .32, .36, .40], [1.04, .60, .68, .72], [.84, .765, .875, .92], [.62, .815, .925, 1.0], [.30, .825, .92, 1.03], [0, .82, .91, 1.01]], rim = b => lerp(.36, .08, sstep(.7, 2.7, b)), S = shell(H, rim, 0, (a, y) => .020 * bump(Math.abs(Math.sin(a * 3)), 0, .10) * sstep(1.16, 1.0, y));
        put(32, P(loft(low ? 48 : 72, 14, S), CAP), P(ball(.06, 1.2, .6, 1.2, 8), CAP, 0, 1.18, 0)); put(43, P(loft(36, 4, (u, v) => { const p = S(u, 1), q = v * Math.PI; return [p[0] * (1.01 + .02 * Math.sin(q)), p[1] + .05 - .10 * v, p[2] * (1.01 + .02 * Math.sin(q))]; }), 0x120c22));
        const peak = t => (u, v) => { const a = lerp(-1.12, 1.12, u), k = a / 1.12, q = along(H, .44), r = v * .84 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(k), 2.6)), .62); return [q[0] * Math.sin(a) * (1 + .05 * v), .415 - .17 * k * k - .10 * v - .07 * v * v + t, (q[1] - .02) * Math.cos(a) + r]; };
        put(33, P(loft(22, 6, peak(.020)), CAP)); put(44, P(loft(22, 6, peak(-.022)), 0x2f6f74));
        put(32, printed(P(loft(8, 8, (u, v) => { const a = lerp(-.44, .44, u), y = lerp(1.02, .50, v), [w, zf] = along(H, y); return [w * 1.015 * Math.sin(a), y, zf * 1.015 * Math.cos(a)]; }), 0), ...PRINTS.cap));
        const drop = k => { const s = new THREE.Shape(); s.moveTo(-.22 * k, .15 * k); s.quadraticCurveTo(0, .21 * k, .24 * k, .15 * k); s.quadraticCurveTo(.32 * k, -.02 * k, .18 * k, -.17 * k); s.quadraticCurveTo(.02 * k, -.26 * k, -.13 * k, -.13 * k); s.quadraticCurveTo(-.24 * k, -.02 * k, -.22 * k, .15 * k); return s; };
        for (const s of [-1, 1]) {
          const fr = extrude(drop(1.13), .03), ln = extrude(drop(1), .012), uv = ln.attributes.uv, p = ln.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, clamp(.5 + p.getX(i) * s / .62, .01, .99), clamp(.55 + p.getY(i) / .46, .01, .99));
          for (const g of [fr, ln]) if (s < 0) { g.scale(-1, 1, 1); g.index || (() => { for (const k in g.attributes) { const A = g.attributes[k], z = A.itemSize, r = A.array; for (let i = 0; i < A.count; i += 3) for (let j = 0; j < z; j++) { const t = r[(i + 1) * z + j]; r[(i + 1) * z + j] = r[(i + 2) * z + j]; r[(i + 2) * z + j] = t; } } })(); g.computeVertexNormals(); }
          put(34, P(fr, 0xd9a441, s * .315, .035, .865, -.06, s * .36)); put(s > 0 ? 35 : 45, printed(P(ln, 0, s * .322, .035, .892, -.06, s * .36), ...PRINTS.lens));
          put(34, bar([s * .58, .11, .74], [s * .80, .06, .02], .022, 0xd9a441));
        }
        put(34, bar([-.10, .135, .955], [.10, .135, .955], .022, 0xd9a441), bar([-.09, .06, .965], [.09, .06, .965], .018, 0xd9a441));
      }
      const face = as(30, P(loft(low ? 44 : f ? 72 : 48, low ? 44 : f ? 88 : 44, (u, v) => at(lerp(-FACE_A, FACE_A, u), FACE_T - FACE_H * v, .006)), 0xffffff))[0]; face.print = [0, 0, 1, 1];
      return { hd, face };
    }
    function buildRider(ch) {
      rider.children.slice().forEach(m => { rider.remove(m); m.traverse(o => o.geometry && o.geometry.dispose()); });
      const f = ch === 'female', skin = f ? 0xd08a5e : 0xdc9a6e, coat = f ? 0x1e1832 : 0x2f62a8, tee = 0xe9dfc8, pants = f ? 0x2b6a72 : 0xb0946c, hair = f ? 0x6e2036 : 0xb8b0ac, knee = f ? 0x4a3d70 : 0xe9dfc8, sock = 0xe9dfc8, INK = C.ink, CAPS = f ? C.pink : 0xe9dfc8, wheelC = f ? 0x43bfb2 : 0xf07a30, boot = f ? 0xf0e6d0 : 0x322a50;
      const map = tex(...SHEET, x => drawPrints(x, f, coat, skin, boot, knee)); if (bodyTex) bodyTex.dispose(); bodyTex = riderMat.uniforms.uMap.value = map;
      B = { female: f, thigh: [], shin: [], skate: [], ax: [], up: [], fore: [], fist: [], curl: [], open: [], grab: [] };
      const crease = (amp, k, ph) => (a, y) => amp * (FOLD(y * k + Math.sin(a + ph) * 1.7 + ph) - .4 + .5 * FOLD(a * 2.5 - y * k * .6 + ph));
      const sew = (y, w, d, h, c, z) => part(tube([[y + h, w, d, z || 0], [y + h * .7, w + .004, d + .004, z || 0], [y - h * .7, w + .004, d + .004, z || 0], [y - h, w, d, z || 0]], { seg: 20, nv: 4 }), c);   // belt, strap or hem band

      B.hips = bone([...as(1, part(tube(f ? [[.145, .140, .110], [.06, .160, .128], [-.04, .186, .148], [-.12, .155, .130], [-.17, .05, .05]] : [[.10, .178, .134], [.02, .194, .150], [-.07, .200, .156], [-.14, .150, .125], [-.18, .05, .05]], { seg: 24, nv: 10, rum: crease(.006, 14, 1) }), pants)),
        ...as(46, sew(f ? .125 : .085, f ? .146 : .184, f ? .116 : .140, .018, INK)), ...as(47, part(box(.05, .036, .02), 0xd9a441, 0, f ? .125 : .085, f ? .126 : .150))]);

      const T = full(f ? [[.548, .104, .084, .002], [.532, .130, .098], [.50, .152, .102], [.44, .186, .114], [.36, .192, .130, .010], [.30, .184, .134, .014], [.20, .152, .112], [.10, .140, .106], [.0, .152, .116], [-.03, .150, .114]]
        : [[.60, .080, .072, .005], [.55, .122, .090], [.50, .188, .112], [.44, .232, .135], [.36, .244, .150, .008], [.24, .226, .144], [.10, .200, .134], [0, .196, .134], [-.03, .190, .130]]);
      const S = full(f ? [[.545, .110, .088, -.004], [.50, .172, .112], [.44, .212, .132], [.34, .218, .150, .006], [.22, .196, .140], [.08, .186, .138], [.02, .190, .142]]
        : [[.565, .128, .102, -.008], [.50, .208, .130], [.44, .256, .156], [.34, .270, .176], [.18, .260, .176], [.02, .268, .186], [-.09, .282, .198]]);
      const gap = f ? .50 : .36, coatAt = (a, y, d) => { const [w, k, z] = along(S, y); return [(w + d) * Math.sin(a), y, (k + d) * Math.cos(a) + (z || 0)]; }, folds = f ? crease(.005, 13, .6) : (a, y) => crease(.009, 11, .4)(a, y) * (1.1 - Math.max(0, y));
      const tp = [...as(2, part(tube(T, { seg: 26, nv: 18, rum: crease(.004, 12, 2) }), tee)), ...as(30, part(tube([[.74, .058, .060, .022], [.66, .058, .060, .014], [.585, .072, .068, .004], [.53, .118, .084, -.004]], { seg: 14, nv: 8 }), skin))];
      if (f) tp.push(...as(30, part(tube([[.17, .1525, .1125], [.11, .1445, .1105], [.05, .148, .1135]], { seg: 20, nv: 5 }), skin)), ...as(48, part(torus(.086, .009, 24), 0xe9c25a, 0, .545, .022, Math.PI / 2 - .45, 0, 0, 1.12, 1.06, 1)));   // cropped tank, chain
      const coatG = part(tube(S, { from: gap, len: Math.PI * 2 - gap * 2, seg: 30, nv: 16, rum: folds }), 0); tp.push(...as(3, printed(coatG, ...PRINTS.coat)));
      tp.push(...as(2, printed(part(loft(8, 8, (u, v) => { const a = lerp(-.42, .42, u), y = lerp(f ? .44 : .47, f ? .26 : .20, v), [w, d, z] = along(T, y); return [(w + .007) * Math.sin(a), y, (d + .007) * Math.cos(a) + (z || 0)]; }), 0), ...PRINTS.chest)));
      for (const s of [-1, 1]) {   // lapels and the standing collar
        const q = f ? [[.60, .535], [1.05, .505], [.98, .40], [.56, .33]] : [[.50, .555], [1.02, .515], [.90, .425], [.40, .335]];
        tp.push(...as(4, part(loft(6, 6, (u, v) => { if (s < 0) u = 1 - u; const n = k => lerp(lerp(q[0][k], q[1][k], u), lerp(q[3][k], q[2][k], u), v); return coatAt(s * n(0), n(1), .017); }), f ? 0x2c2448 : 0x3c74bc)));
      }
      tp.push(...as(4, part(tube(f ? [[.575, .090, .078, -.012], [.53, .116, .094, -.006]] : [[.60, .104, .090, -.014], [.545, .138, .110, -.008]], { from: .85, len: Math.PI * 2 - 1.7, seg: 18, nv: 4 }), f ? 0x2c2448 : 0x3c74bc)));
      B.torso = bone(tp);
      const TW = f ? .176 : .262, TD = f ? .100 : .150;   // the hem swings on its own
      B.tail = bone(as(3, part(tube([[.03, TW * .97, TD * .97], [-.06, TW, TD], [f ? -.10 : -.17, TW * 1.06, TD * 1.12]], { from: Math.PI - 1.15, len: 2.3, seg: 16, nv: 7, rum: crease(.008, 9, 1.2) }), coat, 0, 0, .070)));

      const H = buildHead(f, skin, hair);
      B.head = bone(H.hd); B.head.name = 'head'; B.head.receiveShadow = false;   // the peak must not cut the face in half
      B.torso.name = 'torso';
      B.faces = {}; for (const m of ['cool', 'focus', 'grin', 'pain']) for (const far of ['', 'far ']) { const k = far ? 256 : low ? 384 : 768; B.faces[far + m] = tex(k, k, (x, w, h) => drawFace(x, w, h, f, m, hex(skin), !!far)); }
      if (faceMat) { for (const k in faceMat.userData.tex) faceMat.userData.tex[k].dispose(); faceMat.dispose(); }
      faceMat = press.material({ vc: 1, map: B.faces.cool, weight: 1, id: 1300, eyes: true }); faceMat.userData.tex = B.faces;
      const face = shades(new THREE.Mesh(merge([H.face]), faceMat), false, false); face.frustumCulled = false; B.head.add(face);
      B.pony = f ? bone([...as(40, part(tube([[.02, .040], [-.05, .044]], { seg: 12, nv: 3 }), C.ink)), ...as(39, part(tube([[.03, .01], [0, .036], [-.06, .046], [-.16, .078, .066], [-.30, .070, .058], [-.43, .042, .036], [-.53, .004]], { seg: 20, nv: 16, rum: (a, y) => .010 * FOLD(a * 3 + y * 7) }), hair))]) : null;

      const planar = (g, side) => {   // texture straight from the front, or from the side for the boots
        g.computeBoundingBox(); const p = g.attributes.position, b = g.boundingBox, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = side ? (p.getZ(i) - b.min.z) / (b.max.z - b.min.z) : (p.getX(i) - b.min.x) / (b.max.x - b.min.x); uv[i * 2 + 1] = (p.getY(i) - b.min.y) / (b.max.y - b.min.y); }
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
      };
      const fray = (g, y0, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < y0) p.setY(i, p.getY(i) + k * (FOLD(Math.atan2(p.getX(i), p.getZ(i)) * 6.5) + .6 * Math.sin(Math.atan2(p.getX(i), p.getZ(i)) * 17))); return g; };   // a hem that has seen the ground
      const wrap = (rows, a, d, print) => printed(part(loft(8, 6, (u, v) => { const q = a + lerp(-d, d, u), [w, k, z] = along(rows, lerp(rows[0][0], rows[rows.length - 1][0], v)); return [w * Math.sin(q), lerp(rows[0][0], rows[rows.length - 1][0], v), k * Math.cos(q) + (z || 0)]; }), 0), ...print);   // a mark on a limb
      const PADS = f ? .128 : .086;
      for (const s of [1, -1]) {
        const R = s > 0 ? 0 : 1, SK = 6 + R;
        // legs: he wears wide shorts over bare calves and striped tube socks, she wears wide cropped trousers
        B.thigh.push(bone(f
          ? as(1, part(tube([[.09, .05, .05], [.05, .096, .100], [-.06, .124, .128], [-.25, .122, .124], [-L1, .116, .118], [-L1 - .06, .094, .10], [-L1 - .09, .02, .02]], { seg: 18, nv: 16, rum: crease(.007, 12, R * 2) }), pants), ...(R ? [] : [wrap([[-.13, .134, .138], [-.33, .131, .134]], .12, .72, PRINTS.patch)]), part(box(.10, .13, .03), pants, s * .112, -.27, 0, 0, Math.PI / 2, 0))
          : [...as(SK, part(tube([[-.30, .080, .084], [-L1 + .03, .070, .072], [-L1 - .04, .056, .056], [-L1 - .06, .02, .02]], { seg: 14, nv: 6 }), skin)), ...as(1, part(fray(tube([[.09, .05, .05], [.05, .104, .108], [-.05, .134, .138], [-.20, .142, .144], [-.33, .150, .150], [-.415, .156, .154]], { seg: 40, nv: 16, rum: crease(.009, 11, R * 2 + .5) }), -.40, .020), pants), ...(R ? [wrap([[-.17, .152, .156], [-.33, .160, .162]], -.10, .52, PRINTS.patch)] : [])), ...as(49 + R, part(box(.13, .14, .022), 0xa3875f, s * .146, -.25, 0, 0, Math.PI / 2, 0))]));
        B.shin.push(bone([...(f
          ? as(1, part(fray(tube([[.05, .06, .06], [.02, .108, .110], [-.10, .114, .118], [-.24, .126, .130], [-L2 + .075, .144, .150]], { seg: 40, nv: 14, rum: crease(.008, 13, R * 2 + 1) }), -L2 + .085, .022), pants))
          : [...as(SK, part(tube([[.05, .03, .03], [.02, .062, .062], [-.06, .064, .068], [-.15, .076, .084, -.012], [-.25, .062, .068, -.008], [-.36, .046, .050]], { seg: 16, nv: 12 }), skin), ...(R ? [wrap([[-.095, .071, .0745, -.004], [-.182, .0785, .0860, -.012]], .1, .8, PRINTS.graze)] : [])), ...as(18 + R, part(tube([[-.185, .076, .082, -.012], [-.20, .080, .086, -.012], [-.28, .064, .070, -.006], [-L2 + .07, .050, .053, -.012], [-L2, .036, .040, -.018]], { seg: 16, nv: 10 }), sock)),
            ...[[-.205, .0805, .0865], [-.232, .0755, .0815]].flatMap(([y, w, d], i) => as(51 + i, part(tube([[y, w + .003, d + .003, -.011], [y - .017, w * .97 + .003, d * .97 + .003, -.010]], { seg: 16, nv: 2 }), i ? C.ink : C.orange)))]),
          // knee pad: a sleeve with two straps, a dark shell and a scuffed cap
          ...as(16, part(tube([[.085, PADS * .96, PADS], [.0, PADS * 1.04, PADS * 1.06], [-.105, PADS * .92, PADS * .98]], { seg: 16, nv: 6 }), 0x15102a), part(ball(.092, .98, 1.22, .52, 14), 0x15102a, 0, -.012, PADS + .004)),
          ...gloss(as(17, printed(part(planar(ball(.074, .96, 1.22, f ? .38 : .46, 14)), 0, 0, -.010, PADS + .032), ...(R ? PRINTS.kneeR : PRINTS.kneeL)))), ...as(54, sew(.052, PADS * 1.02, PADS * 1.05, .017, f ? C.pink : C.orange), sew(-.078, PADS * .99, PADS * 1.05, .017, f ? C.pink : C.orange))]));

        // quad skate: a leather high-top on a stacked heel, plate, two trucks, a toe stop
        const last = new THREE.Shape(); last.moveTo(-.142, .134); last.lineTo(.165, .134); last.quadraticCurveTo(.240, .138, .236, .186); last.quadraticCurveTo(.222, .222, .130, .240); last.quadraticCurveTo(.066, .258, .050, .325); last.lineTo(.046, .392); last.lineTo(-.084, .410); last.quadraticCurveTo(-.086, .322, -.132, .250); last.quadraticCurveTo(-.158, .190, -.142, .134); last.closePath();
        const eg = extrude(last, .070, .017, 7); eg.translate(0, 0, -.035); eg.rotateY(-Math.PI / 2); { const p = eg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); p.setX(i, p.getX(i) * (y > .25 ? lerp(1, 1.24, sstep(.25, .34, y)) : lerp(1, 1.12, sstep(-.02, .12, z)) * (1 - .30 * sstep(.17, .25, z)))); } weld(eg); }
        const sole = new THREE.Shape(); sole.moveTo(-.158, .112); sole.lineTo(-.060, .112); sole.lineTo(-.050, .121); sole.lineTo(.215, .121); sole.quadraticCurveTo(.260, .124, .256, .153); sole.lineTo(-.164, .153); sole.closePath(); const sg = extrude(sole, .098, .006, 4); sg.translate(0, 0, -.049); sg.rotateY(-Math.PI / 2); { const p = sg.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - .32 * sstep(.15, .25, p.getZ(i)))); }
        const sk = [...gloss(as(20 + R, printed(part(planar(eg, true), 0), ...PRINTS.boot))), ...as(22 + R, part(sg, f ? 0x15102a : 0xf2e8d2)), ...as(24 + R, part(box(.066, .014, .36), 0xb9b2cc, 0, PLATE + .007, .035)),
          ...as(55 + R, part(tube([[.420, .058, .070, -.018], [.398, .070, .086, -.018], [.368, .066, .080, -.018]], { seg: 14, nv: 4 }), f ? C.pink : 0x3c3260), part(box(.050, .080, .014), f ? C.pink : 0x3c3260, 0, .408, .053, -.12)),
          ...as(57 + R, part(cyl(.036, TOE_R, .055, 14), f ? C.pink : 0xe9dfc8, 0, .078, .262, -.45)), ...as(24 + R, part(cyl(.012, .012, .06, 6), 0xb9b2cc, 0, .098, .250, -.45))];
        for (const z of AXLES) sk.push(...as(24 + R, part(box(.052, .042, .046), 0x8d84a6, 0, PLATE - .012, z + (z > 0 ? -.022 : .022)), part(cyl(.017, .017, .034, 8), wheelC, 0, PLATE - .022, z + (z > 0 ? .010 : -.010), z > 0 ? -.5 : .5)));
        for (let i = 0; i < 6; i++) { const t = i / 5; sk.push(...as(59, part(box(lerp(.066, .054, t), .013, .015), f ? (R ? C.lime : C.pink) : R ? C.orange : 0xf2e8d2, 0, lerp(.248, .378, t), lerp(.128, .064, Math.sqrt(t)), -.9 + t * .7, 0, i % 2 ? .22 : -.22))); }
        B.skate.push(bone(sk));
        for (const z of AXLES) {
          const tyre = tube([[WW / 2, WR * .62], [WW / 2, WR * .90], [WW * .34, WR], [-WW * .34, WR], [-WW / 2, WR * .90], [-WW / 2, WR * .62]].map(([y, r], i) => [y - i * 1e-4, r]), { seg: 18, nv: 10 }); tyre.rotateZ(Math.PI / 2);
          const wp = as(62, part(cyl(.015, .015, WX * 2 + .05, 6), 0xb9b2cc, 0, 0, 0, 0, 0, Math.PI / 2)), b = z > 0 ? 0 : 2;
          for (const x of [-WX, WX]) wp.push(...as(63 + b + (x > 0 ? 1 : 0), ...gloss(part(tyre.clone(), wheelC, x))), ...as(67, part(cyl(WR * .64, WR * .64, WW * .86, 14), 0xf0e6d0, x, 0, 0, 0, 0, Math.PI / 2)), ...as(68, part(cyl(WR * .30, WR * .30, WW * 1.04, 8), 0x15102a, x, 0, 0, 0, 0, Math.PI / 2)), ...as(67, ...[0, 1, 2].map(k => part(box(WW * .92, .010, WR * 1.1), 0x8d84a6, x, 0, 0, k * 1.047))));
          const a = bone(wp, false); a.userData = { z, i: R }; B.ax.push(a);
        }

        // arms: his open rink-shirt sleeves end above the elbow; hers are bare, inked, with elbow pads
        const upper = part(tube(f ? [[.075, .02, .02], [.055, .050, .052], [0, .070, .074], [-.09, .058, .062], [-.18, .054, .058], [-A1, .046, .048], [-A1 - .04, .03, .03]] : [[.02, .07, .07], [-.09, .068, .072], [-.18, .064, .070], [-A1, .052, .054], [-A1 - .04, .03, .03]], { seg: 14, nv: 12 }), skin);
        const up = as(SK, upper);
        if (f) { if (s > 0) up.push(...as(SK, printed(part(tube([[-.03, .069, .073], [-.09, .061, .065], [-.21, .055, .059]], { seg: 14, nv: 6 }), 0), ...PRINTS.armL))); up.push(...as(3, part(tube([[.090, .02, .02], [.075, .055, .058], [.02, .082, .088], [-.015, .088, .094]], { seg: 14, nv: 6, rum: crease(.004, 30, 1) }), coat))); }
        else up.push(...as(3, part(tube([[.090, .02, .02], [.070, .066, .068], [.0, .100, .104], [-.09, .110, .116], [-.205, .124, .132]], { seg: 18, nv: 12, rum: crease(.007, 16, R + .3) }), coat)), ...as(5, sew(-.197, .125, .133, .009, tee)));
        if (f && s < 0) up.push(...as(SK, wrap([[-.10, .0605, .0645], [-.20, .0565, .0605]], -1.5, .8, PRINTS.graze)));
        B.up.push(bone(up));
        const arm = as(SK, part(tube([[.045, .02, .02], [.02, .046, .048], [-.05, f ? .052 : .062, f ? .054 : .064], [-.14, f ? .045 : .053, f ? .046 : .054], [-A2 + .02, .036, .032]], { seg: 14, nv: 10 }), skin));
        if (s < 0) arm.push(...as(SK, printed(part(tube([[-.03, f ? .0525 : .0625, f ? .0545 : .0645], [-.09, f ? .0525 : .061, f ? .053 : .062], [-.155, f ? .046 : .053, f ? .047 : .054]], { seg: 14, nv: 5 }), 0), ...PRINTS.armR)));
        if (!f && s > 0) arm.push(...as(SK, wrap([[-.02, .0635, .0655], [-.13, .0575, .0585]], Math.PI - .5, .9, PRINTS.graze)));
        if (f && s > 0) arm.push(...as(71, part(tube([[-.080, .0545, .0560], [-.095, .0555, .0570], [-.150, .0500, .0510], [-.160, .0480, .0490]], { seg: 14, nv: 6, rum: (a, y) => .003 * Math.sin(y * 190 + a) }), 0xefe5d0)));   // a bandage that should have been changed yesterday
        if (f) arm.push(...as(16, part(tube([[.05, .055, .057], [0, .064, .066], [-.055, .058, .060]], { seg: 14, nv: 5 }), 0x15102a)), ...as(17, part(ball(.046, .95, 1.2, .55, 10), CAPS, 0, 0, -.060)));
        // wrist guard: a laced cuff with a splint that runs into the palm
        arm.push(...as(14 + R, part(tube([[-A2 + .105, .044, .042], [-A2 + .05, .046, .043], [-A2 - .012, .043, .036]], { seg: 14, nv: 5 }), 0x15102a)), ...as(69 + R, part(tube([[-A2 + .092, .0475, .0455], [-A2 + .070, .0485, .046]], { seg: 14, nv: 2 }), f ? C.pink : C.orange), part(box(.032, .120, .012), 0xe9dfc8, 0, -A2 + .030, .046, .06)));
        const fo = bone(arm);
        // Hands continue the forearm along -Y; the palm looks to +Z and the thumb sits on the side s (mirrored per hand). Fingerless gloves, bare fingers.
        const hand = (c1, c2, spread, len, thumb, dc = 0) => {
          const ps = as(10 + R, part(tube([[.03, .012, .008], [.018, .032, .020], [-.035, .046, .026], [-.080, .050, .026], [-.104, .043, .022], [-.112, .012, .008]], { seg: 12, nv: 9 }), 0x15102a));
          [.94, 1.06, 1, .82].forEach((k, i) => {
            const a1 = c1 + dc * i, a2 = c2 + dc * i * 1.5;
            const x = s * (.0365 - i * .0243), x1 = x * (1 + spread * .45), x2 = x * (1 + spread * .9), p = len * k, d = len * .82 * k;
            const y1 = -.1 - Math.cos(a1) * p, z1 = Math.sin(a1) * p, id = 12 + R + i % 2 * 60;   // neighbours differ, so the ink separates the fingers
            const taped = i === (f ? 2 : 1);   // one finger always lost the last argument
            ps.push(...as(taped ? 73 : id, beam([x, -.096, 0], [x1, y1, z1], taped ? .0162 : .0142, taped ? .0158 : .0136, taped ? 0xefe5d0 : skin, 7)), ...as(id, beam([x1, y1, z1], [x2, y1 - Math.cos(a2) * d, z1 + Math.sin(a2) * d], .0136, .0112, skin, 7)));
          });
          ps.push(...as(12 + R, beam([s * .034, -.03, .010], [s * thumb[0], thumb[1], thumb[2]], .0185, .0155, skin, 7), beam([s * thumb[0], thumb[1], thumb[2]], [s * thumb[3], thumb[4], thumb[5]], .0155, .0125, skin, 7)));
          if (!f && s < 0) ps.push(...as(75, part(tube([[-.050, .0495, .0285], [-.056, .0515, .0300], [-.084, .0520, .0300], [-.090, .0500, .0285]], { seg: 14, nv: 4 }), 0xefe5d0)));   // bandaged knuckles
          const h = bone(ps); h.position.y = -A2 - .006; h.scale.setScalar(f ? 1.02 : 1.16); h.name = 'hand' + (s > 0 ? 'L' : 'R'); fo.add(h); return h;
        };
        B.fist.push(hand(1.6, 3.0, 0, .040, [.048, -.078, .040, .004, -.090, .062]));
        B.curl.push(hand(.46, 1.35, .06, .046, [.060, -.068, .034, .054, -.106, .052], .12));
        B.grab.push(hand(.25, 1.40, .05, .046, [.052, -.055, .012, .061, -.078, .014]));   // fingers hook beneath the plate
        B.open.push(hand(.14, .40, .42, .051, [.080, -.056, .010, .112, -.086, .012], .05));
        B.fore.push(fo);
      }
      nameProbes();
    }

    // ───────── crowd: grown people in hoodies, vests and jackets, every one posed on their own, all baked into a single draw.
    // Duskier than the skater and without the paper contour, so the skater keeps the loudest shape on screen.
    let signTex, signText;
    const placard = [];
    function letter(cell, text, hot, max) {   // one placard, on one line or two
      if (placard[cell] === text + !!hot) return; placard[cell] = text + !!hot;
      const x = signTex.image.getContext('2d');
      x.fillStyle = hex(hot ? C.pink : C.ui); x.fillRect(cell * 256, 0, 256, 160);
      x.fillStyle = hex(hot ? C.ui : C.ink); x.textAlign = 'center'; x.textBaseline = 'middle';
      const font = px => { x.font = px + 'px Anton, Impact, sans-serif'; }, fit = (lines, max) => { font(100); return Math.min(max, 23200 / Math.max(...lines.map(t => x.measureText(t).width))); };
      let lines = text.split('\n'), px = fit(lines, lines[1] ? 78 : max || 126);
      if (px < 62 && !lines[1]) {   // too long for one line: break at the space nearest the middle, else in the middle
        const mid = text.length / 2; let cut = Math.ceil(mid), gap = -1;
        for (let i = 1; i < text.length - 1; i++) if (text[i] === ' ' && (gap < 0 || Math.abs(i - mid) < Math.abs(gap - mid))) gap = i;
        if (gap > 0) cut = gap;
        const two = [text.slice(0, cut).trim(), text.slice(cut).trim()], size = fit(two, 72); if (size > px) { lines = two; px = size; }
      }
      font(px); lines.forEach((t, i) => x.fillText(t, cell * 256 + 128, (max ? 88 : 84) + (i - (lines.length - 1) / 2) * 74, 232));
      signTex.needsUpdate = true;
    }
    function heart() {
      if (placard[2] === '') return; placard[2] = '';
      const x = signTex.image.getContext('2d'); x.fillStyle = hex(C.ui); x.fillRect(512, 0, 256, 160);
      x.fillStyle = hex(C.pink); x.save(); x.translate(640, 22); x.beginPath(); x.moveTo(0, 122); x.bezierCurveTo(-128, 40, -66, -46, 0, 20); x.bezierCurveTo(66, -46, 128, 40, 0, 122); x.fill(); x.restore(); signTex.needsUpdate = true;
    }
    function count(n) {   // the scoreboard over the shop: seconds left, one lamp for each of them; 0 is the last trick
      const x = signTex.image.getContext('2d'), w = 768, h = 300, hot = n < 4;
      x.save(); x.translate(0, 160); x.fillStyle = hex(C.ink); x.fillRect(0, 0, w, h); x.fillStyle = hex(hot ? C.pink : C.ui); x.fillRect(10, 10, w - 20, h - 20); x.fillStyle = hex(hot ? C.ui : C.ink); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = (n ? 290 : 176) + 'px Anton, Impact, sans-serif'; x.fillText(n ? String(n) : 'LAST TRICK', w / 2, h / 2 + (n ? 14 : 8), w - 50);
      if (n) for (let i = 0; i < 10; i++) { x.beginPath(); x.arc(i < 5 ? 72 + (i % 2) * 68 : w - 72 - (i % 2) * 68, 56 + (i % 5) * 47, 20, 0, 7); x.lineWidth = 6; x.strokeStyle = x.fillStyle; x.stroke(); if (i < n) x.fill(); }
      x.restore(); signTex.needsUpdate = true;
    }
    function setPlayerName(name) { signText = name || 'GO!'; letter(1, signText); }
    (function () {
      const HAIR = 0x2a1428, INKY = 0x120c22;
      const person = (kind, J, S, tilt, turn, lean, id, big) => {
        const PANTS = [0x2b2142, 0x3b4a7a, 0x4a4058, 0x2b2142][(id * 5 >> 1) % 4], SHOE = [0xe9dfc8, 0xb0304c, 0x15102a][id % 3], HAT = [0x15102a, 0xb0304c, 0xc3a03c, 0x2f6f74][(id * 3) % 4], bare = kind === 2 && id % 3 === 0;
        const O = id * 10, sleeve = bare ? S : J;
        const fist = (a, b, s) => {   // continues the forearm a→b
          const A = V(...a), Q = V(...b), q = new THREE.Quaternion().setFromUnitVectors(Y_, Q.clone().sub(A).normalize()), out = [];
          const put = (g, x, y, z) => { g.translate(x, y, z); g.applyQuaternion(q); out.push(part(g, S, Q.x, Q.y, Q.z)); };
          put(ball(.078, .96, 1.1, .8, 9), 0, .075, 0); put(ball(.03, 1.9, .8, .9, 7), s * -.01, .06, .06); return as(O + 2, out);
        };
        const arm = (a, m, b) => as(O + 7, beam(a, m, .105, .088, sleeve, 8), beam(m, b, .086, .066, sleeve, 8));
        const up = (s, x, y, z) => [...arm([s * .29, .72, 0], [s * .47, .93, .1], [s * x, y, z]), ...fist([s * .47, .93, .1], [s * x, y, z], s)];
        const slim = kind === 3 ? .86 : 1, fold = (a, y) => .012 * FOLD(y * 9 + Math.sin(a) * 1.6 + id);
        const body = [...as(O + 1, part(tube([[.90, .10, .09], [.80, .23, .15], [.68, .335, .195], [.45, .315, .20], [.15, .30, .195], [-.06, .315, .20], [-.10, .285, .18]], { seg: 14, nv: 9, rum: fold }), J, 0, 0, 0, 0, 0, 0, slim, 1, 1)), ...as(O + 2, part(cyl(.075, .095, .2, 8), S, 0, .92, .02))];
        if (id % 2) body.push(...as(O + 8, part(box(.02, .78, .02), INKY, 0, .38, .205)));
        const head = [...as(O + 2, part(loft(12, 10, headShape(false)), S, 0, 1.135, .015, 0, 0, 0, .205), part(noseShape(.8), S, 0, 1.135, .015, 0, 0, 0, .205)), ...as(O + 6, part(box(.29, .068, .05), INKY, 0, 1.165, .175), part(box(.33, .03, .16), INKY, 0, 1.172, .10))];
        for (const s of [-1, 1]) body.push(...as(O + 3, part(tube([[0, .155, .165], [-.35, .125, .135], [-.78, .118, .135]], { seg: 10, nv: 6 }), PANTS, s * .135, -.02, 0, 0, 0, s * .045)), ...as(O + 4, part(ball(.12, .8, .62, 1.5, 9), SHOE, s * .175, -.82, .07)));
        const cap = c => as(O + 5, part(dome(.208, .94, 1.0, 1.04, .48, 12), c, 0, 1.185, .0, -.06), part(cyl(.15, .155, .022, 12), c, 0, 1.225, .17, .12, 0, 0, 1, 1, 1.15));
        const beanie = c => as(O + 5, part(dome(.212, .93, 1.12, 1.03, .5, 12), c, 0, 1.185, 0, -.1), part(torus(.19, .034, 14, 5), c, 0, 1.205, .005, Math.PI / 2 - .1, 0, 0, .95, 1.03, 1.4));
        if (kind === 0) { body.push(...up(-1, .43, 1.42, .08), ...up(1, .47, 1.36, .1)); head.push(...beanie(HAT)); }   // beanie, both fists
        if (kind === 1) { for (const s of [-1, 1]) body.push(...arm([s * .29, .72, 0], [s * .41, .40, .1], [s * -.12, .45, .28]), ...as(O + 2, part(ball(.068, 1.25, .9, .7, 8), S, -s * .20, .47, .29)), ...as(O + 8, part(box(.018, .16, .018), 0xe9dfc8, s * .055, .74, .215, -.1))); head.push(...as(O + 1, part(dome(.262, .94, 1.12, 1.0, .62, 14), J, 0, 1.10, -.04, -.45), part(torus(.205, .036, 14, 5), J, 0, 1.11, .06, -.2, 0, 0, .98, 1.24, 1))); }   // hood up, arms crossed
        if (kind === 2) { body.push(...up(1, .40, 1.46, .1), ...arm([-.29, .72, 0], [-.44, .38, .06], [-.27, .10, .17]), ...as(O + 2, part(ball(.068, .9, 1.1, .9, 8), S, -.235, .055, .18))); head.push(...cap(HAT)); if (id % 4 !== 1) head.push(...as(O + 5, part(ball(.13, .98, .95, .62, 9), id % 2 ? 0xb9a9a4 : HAIR, 0, .985, .085, .2))); }   // cap, beard, one fist
        if (kind === 3) { for (const s of [-1, 1]) body.push(...arm([s * .27, .72, 0], [s * .42, .42, .12], [s * .07, .60, .37]), ...as(O + 2, part(ball(.075, .55, 1.3, .9, 8), S, s * .042, .68, .41, .4, 0, s * -.18))); head.push(...as(O + 5, part(dome(.216, .97, 1.08, 1.06, .52, 12), HAIR, 0, 1.18, -.02, -.32), part(tube([[.12, .17, .10], [-.1, .20, .11], [-.34, .13, .06]], { seg: 10, nv: 5 }), HAIR, 0, 1.05, -.12))); }   // long hair, clapping
        if (kind === 4) { body.push(...up(-1, .36, 1.46, .06), ...up(1, .36, 1.46, .06), ...as(O + 9, part(box(1.02 * big, .64 * big, .03), INKY, 0, 1.50 + .32 * big, .05))); head.push(...cap(HAT)); }   // sign overhead
        const nod = new THREE.Matrix4().makeTranslation(0, .92, 0).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-.06, turn, tilt))).multiply(new THREE.Matrix4().makeTranslation(0, -.92, 0));
        for (const h of head) h.g.applyMatrix4(nod);
        const g = merge(dim(.30, body.concat(head))), a = g.attributes.position;
        for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) + Math.max(0, a.getY(i)) * lean);
        return g;
      };
      signTex = tex(768, 460, (x, w, h) => {   // three placards, below them the scoreboard
        x.fillStyle = hex(C.ui); x.fillRect(0, 0, w, h);
      });
      letter(0, '10', false, 146); heart(); setPlayerName(opts.playerName);
      const jackets = [0x2b2142, 0xb0304c, 0x3a5a94, 0xd9c8a4, 0x2f6f74, 0x6a3a6e, 0x51607a, 0xc9743a], skins = [0xe0a07c, 0x8a5240, 0xcb8a62, 0xe3b08f, 0x6f4236], spots = [];
      // two loose rows at the far end of each deck, behind the riding line; [x, y, z, turn]
      const row = low ? 5 : 7, yard = low ? 5 : 11;
      for (const s of [-1, 1]) for (let i = 0; i < row; i++) spots.push([s * (i % 2 ? 8.95 : 8.3 + rnd() * .15), H, -6.45 + i * (low ? .8 : .66) + rnd() * .1, -s * (.45 + rnd() * .35)]);
      for (let i = 0; i < yard; i++) spots.push([-12.2 + i * (low ? 2.2 : 1.05) + rnd() * .5, GROUND, -9.0 - (i % 2) * 1.0 - rnd() * .5, (rnd() - .5) * .8]);
      const bearer = { 2: 0, [row + 2]: 1, [row * 2 + (low ? 4 : 8)]: 2 }, all = { position: [], normal: [], color: [], uv: [], aH: [], aFx: [], life: [] }, M = new THREE.Matrix4(), q = new THREE.Quaternion(), N3 = new THREE.Matrix3(), v = V();
      spots.forEach((p, i) => {
        const sign = bearer[i], big = sign === 0 ? 1.45 : 1, kind = sign !== undefined ? 4 : [0, 1, 3, 2, 0, 3, 1, 2][i % 8], r = k => (rnd() - .5) * 2 * k;
        const g = person(kind, jackets[(i * 3 + (i >> 2)) % jackets.length], skins[(i * 2 + (i >> 1)) % skins.length], r(.15), r(.35), r(.08), i, big), A = g.attributes;
        const s = .78 + rnd() * .10, wide = s * (.92 + rnd() * .2), ph = rnd();
        M.compose(V(p[0], p[1] + .89 * s, p[2]), q.setFromAxisAngle(Y_, p[3]), V(wide, s, wide)); N3.getNormalMatrix(M);
        const put = (x, y, z, nx, ny, nz, c, u, w, h, id, sh) => {
          v.set(x, y, z).applyMatrix4(M); all.position.push(v.x, v.y, v.z); v.set(nx, ny, nz).applyMatrix3(N3).normalize(); all.normal.push(v.x, v.y, v.z); all.color.push(...c); all.uv.push(u, w); all.aH.push(h); all.aFx.push(id, sh);
          all.life.push(ph, clamp((y + .8) / 1.2, 0, 1), clamp((y - .75) / .75, 0, 1), kind === 4 ? 0 : 1);   // phase, distance from the planted feet, raised hands, may jump
        };
        for (let k = 0; k < A.position.count; k++) put(A.position.getX(k), A.position.getY(k), A.position.getZ(k), A.normal.getX(k), A.normal.getY(k), A.normal.getZ(k), [A.color.getX(k), A.color.getY(k), A.color.getZ(k)], -1, 0, A.aH.getX(k), A.aFx.getX(k), A.aFx.getY(k));
        if (kind === 4) for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) put((-.47 + x * .94) * big, 1.50 + (.04 + y * .56) * big, .069, 0, 0, 1, [1, 1, 1], (x + sign) / 3, 1 - (1 - y) * 160 / 460, y * .1, i * 10 + 9, .1), all.normal.splice(-3, 3, -.25, .43, .87);   // lettering always catches the light
        g.dispose();
      });
      // During the last ten seconds a scoreboard folds up in front of the shop sign. Folded away it has no height; `life.w` -1 marks it.
      for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { all.position.push(x * 6.8, GROUND + 3.6, -11.98); all.normal.push(-.25, .43, .87); all.color.push(1, 1, 1); all.uv.push(x, y * 300 / 460); all.aH.push(0); all.aFx.push(-20, 0); all.life.push(y, 0, 0, -1); }
      const g = new THREE.BufferGeometry(); for (const k in all) g.setAttribute(k, new THREE.Float32BufferAttribute(all[k], { uv: 2, aFx: 2, aH: 1, life: 4 }[k] || 3));
      const crowd = shades(new THREE.Mesh(g, press.material({ vc: 1, map: signTex, crowd: true, id: 1000, matt: 1, double: true })), true, true);
      crowd.frustumCulled = false; scene.add(crowd);
    })();
    // Clearance probes: the outermost vertices of every bone in 64 directions, so they follow the art without hand tuning.
    const DIRS = Array.from({ length: 64 }, (_, i) => { const y = 1 - (i + .5) / 32, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
    function probe(mesh, name) {
      const list = []; mesh.children.forEach(c => { if (c.isMesh && !c.name.startsWith('hand')) list.push(c.geometry); }); list.push(mesh.geometry);
      const set = new Map();
      for (const [x, y, z] of DIRS) {
        let top = -1e9, at = null;
        for (const g of list) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const d = p[i] * x + p[i + 1] * y + p[i + 2] * z; if (d > top + 1e-6) { top = d; at = [p[i], p[i + 1], p[i + 2]]; } } }
        set.set(at.join(), at);
      }
      const hull = [...set.values()], cells = new Map();   // near the coping the tube can sit between two extremes: `q` also covers the surface in 2.5 cm steps
      for (const g of list) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const c = [p[i], p[i + 1], p[i + 2]], k = c.map(v => Math.round(v * 40)).join(); if (!cells.has(k)) cells.set(k, c); } }
      if (name.startsWith('skate')) for (let z = -.14; z <= .21; z += .035) for (const x of [-.033, 0, .033]) hull.push([x, PLATE, z]);
      return { mesh, name, p: Float32Array.from(hull.flat()), q: Float32Array.from(hull.concat([...cells.values()]).flat()) };
    }
    function nameProbes() {
      const side = (k, l) => B[l || k].map((m, i) => probe(m, k + (i ? 'R' : 'L')));
      B.core = [probe(B.hips, 'hips'), probe(B.torso, 'torso'), probe(B.tail, 'tail'), probe(B.head, 'head')].concat(B.pony ? [probe(B.pony, 'ponytail')] : [], side('thigh'), side('shoulder', 'up'));
      B.knees = side('knee', 'shin'); B.boots = side('skate');
      B.arms = side('elbow', 'fore').map((f, i) => [f].concat(['fist', 'curl', 'open', 'grab'].map(k => probe(B[k][i], 'hand' + (i ? 'R' : 'L')))));
    }
    const tA = V(), tB = V(), tC = V(), tD = V(), tE = V(), tF = V(), basis = new THREE.Matrix4();
    function setBone(m, a, b, front) {
      tD.subVectors(a, b).normalize(); tE.copy(front).addScaledVector(tD, -front.dot(tD));
      if (tE.lengthSq() < 1e-5) tE.set(0, 1, 0).addScaledVector(tD, -tD.y);
      tE.normalize(); tF.crossVectors(tD, tE); basis.makeBasis(tF, tD, tE);
      m.position.copy(a); m.quaternion.setFromRotationMatrix(basis);
    }
    function ik(a, b, l1, l2, pole, mid) {   // clamps b into reach, writes the joint into mid
      tD.subVectors(b, a); let d = tD.length() || 1e-4; tD.divideScalar(d);
      const c = clamp(d, Math.abs(l1 - l2) + .06, (l1 + l2) * .998); if (c !== d) { d = c; b.copy(a).addScaledVector(tD, d); }
      const h = (l1 * l1 - l2 * l2 + d * d) / (2 * d), r = Math.sqrt(Math.max(0, l1 * l1 - h * h));
      tE.copy(pole).addScaledVector(tD, -pole.dot(tD)).normalize();
      mid.copy(a).addScaledVector(tD, h).addScaledVector(tE, r);
    }
    const PK = ['hip', 'hipZ', 'pitch', 'roll', 'twist', 'stag', 'wide', 'foot', 'ay', 'az', 'headP', 'headY', 'lx', 'ly', 'lz', 'rx', 'ry', 'rz', 'pole', 'ay0', 'az0', 'ay1', 'az1', 'gx', 'gy', 'gz', 'flex', 'hold', 'hold0', 'kn', 'kn1', 'splay', 'turn', 'hipX', 'vee'];
    const cloth = { tail: 0, vtail: 0, pony: 0, vpony: 0, sway: 0, vsway: 0 };
    const pose = {}, poseV = {}, want = {}; let fresh = true, wheel = 0, flut = 0, squash = 0, squashV = 0;
    const qBody = new THREE.Quaternion(), qWant = new THREE.Quaternion(), lv = V(), qT = new THREE.Quaternion(), eul = new THREE.Euler();
    const shoulders = [V(), V()], hands = [V(), V()], ankles = [V(), V()], hipJ = V(), joint = V(), neck = V(), pole = V(), grip = V(), tG = V(), tH = V();

    // ───────── contact and clearance. All of it is presentation: the sim position stays the truth, `drawn` is the offset on screen.
    const deck = { off: V() }, rootPos = V(), push = V(), drawn = V(), hop = V();
    const WHEEL = WR * SCALE, WHEEL_W = WW / 2 * SCALE, TOE = V(0, ...STOP), SKIN = .002, MARGIN = .006;
    const steps = dt => clamp(Math.ceil(dt * 240), 1, 16);   // springs run on fixed-size slices: same motion at 30, 60 and 144 Hz
    const feet = [0, 1].map(() => ({ at: V(), q: new THREE.Quaternion(), raise: V(), kept: V(), x: V(), y: V(), z: V() }));
    const hit = { d: 0, x: 0, y: 1, name: '' }, bA = V(), bB = V(), bC = V(), bD = V(), bE = V(), qInv = new THREE.Quaternion(), qF = new THREE.Quaternion(), mB = new THREE.Matrix4();
    let kind = null, grip01 = 0, look = 1, toe = 0;   // `toe`: how far the rear skate stands on its toe stop
    const down = [0, 0];   // how much each leg still rests on its knee instead of its skate
    const note = (d, name) => { if (d < hit.d) { hit.d = d; hit.x = SD.x; hit.y = SD.y; hit.name = name; } };
    // A disc or wheel (radius r, half width w, axle a) touches along the surface normal at this distance from its centre.
    const reachOf = (a, r, w) => { const k = Math.abs(a.x * SD.x + a.y * SD.y); return r * Math.sqrt(Math.max(0, 1 - k * k)) + w * k; };
    const nearTube = (x, y) => Math.hypot(Math.abs(x) - COPE, y - TUBE_Y) < .85;
    const axes = f => { f.x.set(1, 0, 0).applyQuaternion(f.q); f.y.set(0, 1, 0).applyQuaternion(f.q); f.z.set(0, 0, 1).applyQuaternion(f.q); };
    const local = (f, x, y, z, out) => out.copy(f.at).addScaledVector(f.x, x * SCALE).addScaledVector(f.y, y * SCALE).addScaledVector(f.z, z * SCALE);
    function footHit(f, i, ox, oy) {
      const side = i ? 'R' : 'L';
      for (const z of AXLES) for (const x of [-WX, WX]) { local(f, x, WR, z, bA); solid(bA.x + ox, bA.y + oy); note(SD.d - reachOf(f.x, WHEEL, WHEEL_W) - SKIN, 'wheel' + side); }
      local(f, TOE.x, TOE.y, TOE.z, bA); solid(bA.x + ox, bA.y + oy); bB.copy(f.y).multiplyScalar(.9).addScaledVector(f.z, -.435); note(SD.d - reachOf(bB, TOE_R * SCALE, 0) - SKIN, 'toestop' + side);
      const near = nearTube(f.at.x + ox, f.at.y + oy), p = near ? B.boots[i].q : B.boots[i].p, room = near && swing.phase && swing.phase !== 'reach' ? .012 : SKIN;   // on the way over the hand the tube could slip in between two probes
      for (let k = 0; k < p.length; k += 3) { local(f, p[k], p[k + 1], p[k + 2], bA); note(solid(bA.x + ox, bA.y + oy) - room, 'skate' + side); }
    }
    function boneHit(b, ox, oy) {
      const e = b.mesh.matrixWorld.elements; if (solid(e[12] + ox, e[13] + oy) > 1) return;
      const p = nearTube(e[12] + ox, e[13] + oy) ? b.q : b.p;
      for (let k = 0; k < p.length; k += 3) note(solid(e[0] * p[k] + e[4] * p[k + 1] + e[8] * p[k + 2] + e[12] + ox, e[1] * p[k] + e[5] * p[k + 1] + e[9] * p[k + 2] + e[13] + oy) - (fall.kind === 'tumble' ? .025 : MARGIN), b.name);   // a tumbling head is round, its probes are not
    }
    // Rolls one skate on the surface: every axle end is dropped onto the ground below it, the plate follows the four of them.
    function fitFoot(f, i) {
      const s = i ? -1 : 1, up = kind !== 'ramp', b = bC.copy(swing.phase === 'out' ? swing.at : rootPos).add(deck.off);
      const under = p => up ? sdSet(p.y - H, 0, 1) : ride(p.x, p.y);
      const frame = () => {   // body heading laid onto the surface at SD
        f.y.set(SD.x, SD.y, 0);
        f.z.copy(Z_).applyQuaternion(qBody); f.z.addScaledVector(f.y, -f.z.dot(f.y)).normalize(); f.x.crossVectors(f.y, f.z);
      };
      under(b); frame(); f.at.copy(b).addScaledVector(f.x, s * pose.wide * SCALE).addScaledVector(f.z, s * pose.stag * SCALE);
      under(f.at); f.at.x -= SD.x * SD.d; f.at.y -= SD.y * SD.d; frame();
      f.z.addScaledVector(f.x, s * (.03 + pose.vee)).normalize(); f.x.crossVectors(f.y, f.z);
      bA.set(0, 0, 0); bB.set(0, 0, 0); bD.set(0, 0, 0);   // sum, front minus rear, left minus right
      for (const z of AXLES) for (const x of [-WX, WX]) {
        local(f, x, WR, z, bE);
        under(bE); const lift = reachOf(f.x, WHEEL, WHEEL_W) + SKIN - SD.d; bE.x += SD.x * lift; bE.y += SD.y * lift;
        bA.addScaledVector(bE, .25); bB.addScaledVector(bE, z > 0 ? 1 : -1); bD.addScaledVector(bE, x > 0 ? 1 : -1);
      }
      f.z.copy(bB).normalize(); f.y.crossVectors(f.z, bD).normalize(); f.x.crossVectors(f.y, f.z);
      f.at.copy(bA).addScaledVector(f.z, -AXLE_MID * SCALE).addScaledVector(f.y, -WR * SCALE).add(hop);
      f.q.setFromRotationMatrix(mB.makeBasis(f.x, f.y, f.z));
      if (i && toe > .001) {   // heel up: the skate tips over its front wheels onto the toe stop
        f.q.multiply(qI1.setFromAxisAngle(X_, .62 * toe)); axes(f); let lift = 0;
        local(f, TOE.x, TOE.y, TOE.z, bE); under(bE); bB.copy(f.y).multiplyScalar(.9).addScaledVector(f.z, -.435); lift = Math.max(lift, reachOf(bB, TOE_R * SCALE, 0) + SKIN - SD.d);
        local(f, 0, WR, AXLES[0], bE); under(bE); lift = Math.max(lift, reachOf(f.x, WHEEL, WHEEL_W) + SKIN - SD.d);
        f.at.x += SD.x * lift; f.at.y += SD.y * lift;
      }
    }
    const toBody = v => v.sub(rider.position).applyQuaternion(qInv).multiplyScalar(1 / SCALE);
    const place = (m, parent) => { m.updateMatrix(); m.matrixWorld.multiplyMatrices(parent.matrixWorld, m.matrix); };

    // ───────── coping tricks. The renderer stages them around the tube: `cop` says how the body stands, `on` where each skate or hand touches.
    // Directions are mixes of in (toward the ramp), T (travel along the coping), up and cam (toward the viewer). Poses are written for a free
    // left leg and mirrored when the other side has to lead.
    const cop = { on: false, trick: '', g: 1, d: 1, up: V(), face: V(), feet: [null, null], plant: [false, false], len: .9, mir: false, wall: V(), T: V(), hand: V() };
    const mixer = { key: '', k: 0, T: .18, fresh: false, root: V(), v: V(), glide: 0, q: new THREE.Quaternion(), foot: [V(), V()], fq: [new THREE.Quaternion(), new THREE.Quaternion()] };
    const CAMZ = V(0, 0, 1), qBase = new THREE.Quaternion(), qI1 = new THREE.Quaternion(), rootWas = V(), qWas = new THREE.Quaternion(), footWas = [V(), V()], footQ = [new THREE.Quaternion(), new THREE.Quaternion()];
    const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
    const qSim = new THREE.Quaternion(); let floating = 0, soft = 0, sway = 0, clock = -1, planted = false, late = false; const midVel = V(), midWas = V(), rootVel = V(), baseWas = V(), pushWas = V(), MIDDLE = .85 * SCALE;
    // On the coping, coming off it and in a fall the drawn skater never leaves the sim's place faster than PULL (m/s): over the skates, or around the
    // middle of the body (`pivot`) in a fall over head and heels. `at` is the offset drawn last.
    const PULL = 3.1, chase = { on: false, pivot: 0, at: V(), n: V(0, 1, 0) };
    let turnFrom = 0, trickWas = '';
    // A landing that went wrong. 'stumble': wheels down but crooked, the body turns the missing degrees back within 0.4 s.
    // 'tumble': the rotation the rider still had goes on, over the back or around the knees, and dies out into the knee slide.
    let joy = 0;   // seconds left of the fist pump
    const fall = { kind: '', t: 0, T: .4, fresh: false, side: 1, flip: false, yaw: 0, pitch: 0, over: 0, k: 0, n: V(), root: V(), off: V(), v: V(), rel: new THREE.Quaternion() }, spun = { yaw: 0, pitch: 0 };
    const qStand = new THREE.Quaternion(), qTurn = new THREE.Quaternion(), fA = V(), fB = V(), away = (v, m) => v - Math.round(v / m) * m;
    // Getting up after a bail. `v`: 0 both knees down, 1 front skate planted, 2 up over the toe stop, 3 rolling again.
    const rise = { on: false, v: 0 };
    const KNEE = { hip: .62, hipZ: -.04, pitch: .40, roll: 0, twist: 0, headP: -.10, headY: 0, stag: .30, wide: .14, foot: .83, pole: 1, ay: 0, az: 0, ay1: -.12, az1: -.26, kn: .1, lx: .22, ly: .66, lz: .36, rx: -.34, ry: .56, rz: .16, gx: 0, gy: -1, gz: .3, flex: .2 };
    const PUSH = { hip: .84, hipZ: -.14, pitch: .84, roll: 0, twist: 0, headP: -.45, headY: 0, stag: .30, wide: .15, foot: 0, pole: 0, ay: 0, az: 0, ay1: 0, az1: 0, kn: .1, lx: .22, ly: .78, lz: .42, rx: -.46, ry: .92, rz: -.28, gx: -.6, gy: -.6, gz: .2, flex: .15 };
    let gap = 0, kneel = 1, lowest = 1;   // clearance left after the last frame of a fall; of the knees and the lowest part in any bail
    const centre = V(), drift = V(), poseWas = {}, poseTo = {}, qTo = new THREE.Quaternion(), pushTo = V(), SWING = 11.5 * 60 * Math.PI / 180, STEP = 3.2, DOWN = .4;   // DOWN: a crash is on the ramp after this long (s); most a falling body turns (rad/s) and its pivot travels (m/s), clearance included
    function startFall(kind) { fall.kind = kind; fall.fresh = true; fall.t = fall.k = 0; }
    function stageFall(st, dt) {   // leaves the orientation in qWant and the root shift in fall.off
      ride(rootPos.x, rootPos.y); const n = fall.n.set(SD.x, SD.y, 0), gap = SD.d, bail = st.mode === 'bail';
      fA.set(num(st.vel.x, 0), num(st.vel.y, 0), 0); if (fA.lengthSq() < .04) fA.set(num(st.fwd.x, 1), num(st.fwd.y, 0), 0); else if (st.fakie && !bail) fA.negate();
      fA.addScaledVector(n, -fA.dot(n)).normalize(); qStand.setFromRotationMatrix(basis.makeBasis(fB.crossVectors(n, fA), n, fA));
      const first = fall.fresh; fall.fresh = false; fall.off.set(0, 0, 0);
      if (first) {
        fall.rel.copy(qStand).invert().multiply(qWas);
        const yr = spun.yaw || num(st.yaw, 0), pr = spun.pitch || num(st.pitch, 0), ye = Math.abs(away(num(st.yaw, 0), Math.PI)), pe = Math.abs(away(num(st.pitch, 0), Math.PI * 2));
        fall.side = Math.sign(yr) || 1;
        if (fall.kind === 'stumble') { fall.T = .4; fall.over = clamp(spun.yaw * .03, -.22, .22); }
        else {
          const on = (a, dir) => { if (a * dir > 0) a -= dir * Math.PI * 2; return Math.abs(a) < .6 ? a - dir * Math.PI * 2 : a; };   // the way that is left when the turn just goes on
          fall.flip = pe > ye; fA.set(1, 0, 0).applyQuaternion(fall.rel); fall.yaw = Math.atan2(-fA.z, fA.x); fall.pitch = 0;
          if (fall.flip) { fA.copy(Y_).applyQuaternion(qI1.setFromAxisAngle(Y_, -fall.yaw).multiply(fall.rel)); fall.pitch = on(Math.atan2(fA.z, fA.y), -Math.sign(pr) || 1); fall.side = Math.sign(pr) || 1; }
          else fall.yaw = on(fall.yaw, fall.side);
          fall.T = clamp(1.6 * Math.abs(fall.flip ? fall.pitch : fall.yaw) / Math.max(7, Math.abs(fall.flip ? spun.pitch : spun.yaw)), .35, .75);
          qTurn.setFromAxisAngle(Y_, fall.yaw).multiply(qI1.setFromAxisAngle(X_, fall.pitch)); fall.rel.premultiply(qTurn.invert());
        }
      }
      fall.t += dt; const u = fall.t / fall.T; if (u >= 1) { fall.kind = ''; fall.k = 0; return; }
      if (fall.kind === 'stumble') {
        fall.k = 1 - smooth((u - .55) / .45);
        qTurn.setFromAxisAngle(Y_, fall.over * Math.sin(Math.PI * u)).premultiply(qStand).multiply(qI1.identity().slerp(fall.rel, 1 - smooth((u - .12) / .8))).multiply(qI1.setFromAxisAngle(Z_, Math.sin(fall.t * 30) * .15 * (1 - u)));
        qWant.slerp(qTurn, 1 - smooth((u - .65) / .35)); return;
      }
      fall.k = 1 - smooth((u - .7) / .3); const left = Math.pow(1 - u, 1.6);
      qTurn.setFromAxisAngle(Y_, fall.flip ? fall.yaw * (1 - smooth((u - .35) / .65)) : fall.yaw * left).premultiply(qStand).multiply(qI1.setFromAxisAngle(X_, fall.pitch * left)).multiply(qI1.identity().slerp(fall.rel, 1 - smooth(fall.t / .16)));
      qWant.copy(qTurn);
      // the body rolls around its middle, not around the skates
      const mid = .85 * SCALE; fall.off.copy(n).multiplyScalar((fall.flip ? lerp(1.0, .5, smooth(fall.t / DOWN)) * SCALE : mid) - gap).addScaledVector(fA.copy(Y_).applyQuaternion(qWant), -mid);
      if (first) { fall.root.copy(rootWas).sub(push).sub(rootPos).sub(fall.off); fall.v.copy(midVel).sub(tA.copy(st.vel).multiplyScalar(num(st.pace, 1))).clampLength(0, 2.4); }
      const c = Math.min(1, fall.t / .3); fall.off.multiplyScalar(fall.k).addScaledVector(fall.root, 1 - smooth(c)).addScaledVector(fall.v, .3 * c * (1 - c) * (1 - c)).addScaledVector(n, .3 * smooth(fall.t / (.4 * DOWN)) * (1 - smooth(fall.t / DOWN * 1.7 - .7)));   // thrown clear of the ramp, down again after DOWN; the turn goes on along the ramp
    }
    // The way over the hand is one swing, all of it in the plane across the coping. `el`: how far the body has gone from standing on the wall (0) to upside
    // down (90°), `al`: its turn around itself (0 chest to the deck, 180° chest to the ramp), `ph` and `len`: angle and length of the arm from the
    // planted wrist to its shoulder, `dz`: that shoulder along the coping. Each one runs from the place and speed it has to the next goal, so nothing stops in between.
    const DEG = Math.PI / 180, WRIST = [.125, .04 * SCALE], REACH_T = .13, LET_T = .09, TIP_T = .38, UPSIDE = 78 * DEG, ACC = 4000 * DEG;
    const swing = { phase: '', lip: false, trick: '', g: 1, arm: 1, sg: 1, t: 0, T: .31, o: 0, sink: .95, up: false, cop: false, end: 0, from: new THREE.Quaternion(), reach: 0, pin: 0, pin2: 0, drop: 0, v: 5, W: V(), W2: V(), off: V(), offV: V(), now: V(), at: V(), n: V(), res: new THREE.Quaternion(), feet: [V(), V()], fq: [new THREE.Quaternion(), new THREE.Quaternion()], sh: [V(), V()], shV: [V(), V()],
      el: {}, al: {}, ph: {}, len: {}, dz: {} };
    const RUN = ['el', 'al', 'ph', 'len', 'dz'];
    const set = (k, v, rate) => { const a = swing[k]; a.v = v; a.w = rate || 0; a.T = 0; a.q = []; };
    const go = (k, ...legs) => { const a = swing[k]; a.q = legs; a.T = 0; next(a); };
    const next = a => { const leg = a.q.shift(); if (!leg) { a.T = 0; return; } a.a = a.v; a.b = a.w; a.to = leg[0]; a.T = leg[1]; a.e = leg[2] || 0; a.t = 0; };
    function run(a, dt) {
      while (a.T > 0 && dt > 0) {
        const d = Math.min(dt, a.T - a.t); a.t += d; dt -= d; const T = a.T, u = Math.min(1, a.t / T), n = 1 - u;
        a.v = a.a * n * n * (1 + 2 * u) + a.b * T * u * n * n + a.to * u * u * (3 - 2 * u) - a.e * T * u * u * n;
        a.w = 6 * u * n * (a.to - a.a) / T + a.b * n * (1 - 3 * u) + a.e * u * (3 * u - 2);
        if (a.t >= T - 1e-9) next(a);
      }
    }
    // Seconds a turn to `to` takes at least when it may not speed up faster than ACC.
    const least = (k, to) => { const a = swing[k], D = Math.abs(to - a.v), w = a.w * Math.sign(to - a.v); return Math.max(w > 0 ? 2 * (-w + Math.sqrt(w * w + 1.5 * ACC * D)) / ACC : (-4 * w + Math.sqrt(16 * w * w + 24 * ACC * D)) / (2 * ACC), 0); };
    // Hand off: the body tips over the edge while it drops. Upside down it hangs a good metre and a half above the place it rides at, so it stays behind the
    // sim along the wall (`off.y`) and closes up over the whole way down: caught up any faster, gravity could not have done it. `off.x`: too close to the deck.
    function letGo(st, standing) {
      const w = swing, g = w.g; Object.assign(w, { phase: 'out', o: 0, up: standing }); w.from.copy(qWas); w.end = 0;
      w.off.set(COPE - g * (centre.x - push.x) - MIDDLE, centre.y - push.y - H, centre.z - num(st.pos.z, 0)); w.offV.set(-g * drift.x, drift.y, drift.z - num(st.vz, 0) * num(st.pace, 1));
      w.sink = clamp(.75 * Math.sqrt(Math.max(0, w.off.y)), .6, 1); if (standing) return;
      const t = Math.max(TIP_T, least('el', 0), least('al', Math.PI)); go('el', [0, t]); go('al', [Math.PI, t]);
    }
    const track = (g, a, p, n) => { const q = rampPoint(g * a); p.set(q.x, q.y + Math.max(0, a - S_LIP), 0); n.set(q.nx, q.ny, 0); };   // the ramp, the wall carried on above the lip
    const CURVE = S_VERT - FLAT, INNER = (R - MIDDLE) / R;   // the middle of the body takes the inner lane: its way for a way of the wheels, and back
    const wayOf = a => Math.min(a, FLAT) + clamp(a - FLAT, 0, CURVE) * INNER + Math.max(0, a - S_VERT), wayAt = m => Math.min(m, FLAT) + clamp((m - FLAT) / INNER, 0, CURVE) + Math.max(0, m - FLAT - CURVE * INNER);
    const fadeOut = (x, v, T, t) => { const u = Math.min(1, t / T), n = 1 - u; return x * n * n * n * (1 + 3 * u + 6 * u * u) + v * T * u * n * n * n * (1 + 3 * u); };   // from place x and speed v to rest at 0, without a jerk
    function stepSwing(st, dt, snap) {
      const w = swing, L = st.lip || {}, plant = st.mode === 'lip' && L.kind === 'plant', side = num(st.pos.x, 7) < 0 ? -1 : 1, held = w.lip, on = w.cop; w.lip = plant; w.cop = st.mode === 'lip' || st.mode === 'grind';
      if (snap || w.phase && st.mode !== 'ground' && !plant) { w.phase = ''; w.pin = w.pin2 = w.reach = 0; if (snap) for (const k of RUN) set(k, 0); return; }
      if (on && !held && st.mode === 'ground') { w.g = side; w.pin = w.pin2 = 0; letGo(st, true); }   // off a grind, slide or stall
      const settleIn = (u, T) => clamp(u / T, 0, 1);
      if (!plant && !w.phase || w.phase === 'reach' && !plant) {   // on the way up: the shoulder drops, the arm goes out to the tube, the body starts to lean back
        const s = num(st.s, 0), u = num(st.u, 0), v = Math.abs(u), left = S_LIP - Math.abs(s), top = v * v - 2 * GRAV * left, rising = st.mode === 'ground' && s * u > 0 && top > 0;
        const tc = rising ? Math.max(0, left / ((v + Math.sqrt(top)) / 2) / num(st.pace, 1)) : 9;
        if (rising) w.v = Math.sqrt(top);
        if (rising && L.pending === 'plant' && tc < REACH_T) {
          if (!w.phase) { w.phase = 'reach'; w.reach = 0; w.g = side; w.arm = side > 0 ? 1 : 0; w.t = 0; set('el', 0); set('al', st.fakie ? Math.PI : 0); w.al0 = w.al.v; w.sg = -side; }
          w.T = swingTime(w.v); w.reach = Math.max(w.reach, settleIn(REACH_T - tc, REACH_T)); w.W.set(side * COPE - side * WRIST[0], TUBE_Y + TUBE_R + WRIST[1], num(st.pos.z, 0));
          const fast = .8 * UPSIDE / w.T, turn = (w.al0 ? -1 : 1) * .5 * fast, T = Math.max(tc + dt, dt, .001);
          for (const [k, want] of [['el', fast], ['al', turn]]) { const a = w[k], acc = clamp((want - a.w) / T, -ACC, ACC); a.v += a.w * dt + acc * dt * dt / 2; a.w += acc * dt; }
        } else if (w.phase) {
          if (w.reach > 0 && !w.back) { w.back = true; go('el', [0, .16]); go('al', [w.al0, .16]); }
          w.reach = Math.max(0, w.reach - dt / .16); run(w.el, dt); run(w.al, dt); if (!w.reach) w.phase = '';
        }
        if (w.phase) { if (L.pending === 'plant') w.back = false; w.pin = smooth(w.reach) * .92; return; }
      }
      if (plant && !held) {   // wheels at the lip: from here the shoulder swings around the wrist
        const t = Math.min(num(L.t, 0), dt || 1), h = L.hand || {}; if (w.phase !== 'reach') { set('el', 0); set('al', L.fakie ? Math.PI : 0); w.al0 = w.al.v; w.pin = 0; }
        Object.assign(w, { phase: 'in', g: side, arm: side > 0 ? 1 : 0, sg: -side, t: 0, trick: '', drop: 0, pin2: 0, reach: 0, back: false }); w.T = swingTime(w.v);
        w.W.set(side * (COPE - WRIST[0]), TUBE_Y + TUBE_R + WRIST[1], num(h.z, num(st.pos.z, 0)));
        w.res.copy(qWas).multiply(paramQ(w.el.v, w.al.v, qTurn).invert());
        const p = tA.copy(w.sh[w.arm]).addScaledVector(w.shV[w.arm], Math.max(0, dt - t)).sub(w.W), q = w.shV[w.arm], x = -side * p.x, d = Math.hypot(x, p.y), qx = -side * q.x;
        w.el.v += w.el.w * Math.max(0, dt - t); w.al.v += w.al.w * Math.max(0, dt - t);
        set('ph', Math.atan2(p.y, x), clamp((x * q.y - p.y * qx) / d / d, -9, 9)); set('len', d, clamp((x * qx + p.y * q.y) / d, -9, 4)); set('dz', p.z, q.z);
        dt = t;
      } else if (!plant && held && w.phase === 'in') letGo(st);
      if (w.phase === 'in') {
        if (L.trick !== w.trick) {
          const was = w.trick, rest = Math.max(.08, w.T - w.t); w.trick = L.trick;
          if (w.trick === 'invert') {
            const a = UPSIDE + 4 * DEG, T = w.T = Math.max(rest, least('el', a)); go('el', [a, T], [UPSIDE, .1]); go('ph', [82 * DEG, T], [78.6 * DEG, .1]); go('al', [Math.PI / 2, Math.max(T, least('al', Math.PI / 2))]); go('len', [.66, .06], [.683, Math.max(.05, T - .06)]); go('dz', [0, T]);
          } else if (w.trick === 'handplant') {
            const T = Math.max(.30 - w.t, least('el', 65 * DEG)), end = Math.max(.1, .66 - w.t); const rest = Math.max(.2, .66 - w.t - T); go('el', [65 * DEG, T], [46 * DEG, rest, -110 * DEG]); go('ph', [66 * DEG, T], [58 * DEG, rest, -50 * DEG]); if (!was) go('len', [.66, .06], [.683, .2]); go('dz', [0, T]);
            if (w.al0) go('al', [Math.PI * .68, end * .55], [Math.PI * .86, end * .45, 90 * DEG]); else go('al', [Math.PI * .8, end, 120 * DEG]);
          } else { w.drop = 1e-6; go('el', [84 * DEG, .25], [74 * DEG, .3, -60 * DEG]); go('ph', [84 * DEG, .25], [78 * DEG, .3, -30 * DEG]); go('al', [165 * DEG, Math.max(.24, least('al', 165 * DEG))]); go('len', [.68, .13], [.54, .2], [.67, .22, .25]); w.W2.copy(w.W); w.W2.z += .44; }
        }
        w.t += dt; if (w.drop) { w.drop += dt; w.pin2 = smooth(w.drop / .12); }
        for (const k of RUN) run(w[k], dt); w.pin = Math.max(w.pin, clamp(w.t / .045, 0, 1));
      }
      if (w.phase === 'out') {
        w.o += dt; if (!w.up) { run(w.el, dt); run(w.al, dt); } const k = 1 - smooth(w.o / LET_T); w.pin = Math.min(w.pin, k); w.pin2 = Math.min(w.pin2, k);
        w.s = wayAt(wayOf(Math.abs(num(st.s, S_LIP))) + fadeOut(w.off.y, w.offV.y, w.sink, w.o)); track(w.g, w.s, w.at, w.n); w.at.z = num(st.pos.z, 0) + fadeOut(w.off.z, w.offV.z, TIP_T, w.o);
        w.now.copy(w.at).addScaledVector(w.n, MIDDLE + fadeOut(w.off.x, w.offV.x, .44, w.o)); if (w.o >= w.sink) w.phase = '';
      }
    }
    const swingTime = v => v < 5 ? lerp(.36, .31, clamp((v - 3) / 2, 0, 1)) : lerp(.31, .27, clamp((v - 5) / 2, 0, 1));
    // The body that has swung by `el` and turned by `al`, on the surface below the sim.
    function paramQ(el, al, out) {
      const g = swing.g, up = tA.set(-g * Math.cos(el), -Math.sin(el), 0), belly = tB.set(-g * Math.sin(el), Math.cos(el), 0), roll = tC.crossVectors(up, belly).multiplyScalar(swing.sg * Math.cos(al - Math.PI / 2)).addScaledVector(belly, Math.cos(al)).normalize();
      return out.setFromRotationMatrix(basis.makeBasis(belly.crossVectors(up, roll), up, roll));
    }
    function stageCoping(st, w) {
      const L = st.lip || {}, on = st.mode === 'grind' || st.mode === 'lip'; cop.on = on; if (!on) { trickWas = ''; return; }
      const g = num(st.pos.x, 1) < 0 ? -1 : 1, d = num(L.dir, 0) || (num(st.vz, num(st.vel.z, 1)) < 0 ? -1 : 1), t = num(L.t, 1), p = clamp(num(L.progress, 1), 0, 1), back = !!L.fakie, trick = L.trick || 'fifty';
      if (trick !== trickWas) { turnFrom = p; trickWas = trick; }
      const I = cop.wall.set(-g, 0, 0), T = cop.T.set(0, 0, d), up = cop.up.set(0, 1, 0), face = cop.face, bob = Math.sin(U.uTime.value * 3.1);
      cop.trick = trick; cop.g = g; cop.d = d; cop.plant[0] = cop.plant[1] = false; cop.len = .9; let lead = T;
      const h = L.hand && Number.isFinite(L.hand.z) ? L.hand : null; cop.hand.set(h && Number.isFinite(h.x) ? h.x : g * COPE, TUBE_Y + TUBE_R, h ? h.z : num(st.pos.z, 0));
      const F = V().copy(T).multiplyScalar(back ? -1 : 1), out = V().copy(I).negate();
      const arms = (lx, ly, lz, rx, ry, rz) => { w.lx = lx; w.ly = ly + bob * .02; w.lz = lz; w.rx = rx; w.ry = ry - bob * .02; w.rz = rz; };
      const body = (hip, hipZ, pitch, roll, twist, headP, headY) => { w.hip = hip; w.hipZ = hipZ; w.pitch = pitch; w.roll = roll; w.twist = twist; w.headP = headP; w.headY = headY; };
      w.stag = w.foot = w.ay = w.az = w.pole = 0; w.wide = .15; w.gx = 0; w.gy = -1; w.gz = .4; w.flex = .22;
      const truck = (z, dir, pitch) => ({ at: 'truck', z, dir, pitch: pitch || 0, roll: 0 }), plate = (z, dir, pitch) => ({ at: 'plate', z, dir, pitch, roll: 0 }), free = (x, y, z, pitch, roll) => ({ at: 'free', x, y, z, pitch: pitch || 0, roll: roll || 0 });
      switch (trick) {
        case 'axle':       // stork: one tall leg, free knee high, one arm up
          face.copy(F).addScaledVector(I, .55); lead = I; up.addScaledVector(I, .10); body(1.13, 0, .10, -.10, 0, -.05, -.2); arms(.62, 1.50, .10, -.34, 2.10, .06);
          cop.feet = [free(.20, .86, .20, .35), truck(0, F)]; w.kn = .55; break;
        case 'fiveo':      // back truck only: toes up, weight far back, free leg swung out
          face.copy(F).addScaledVector(I, .55); lead = I; up.addScaledVector(F, -.28); body(.90, -.10, .30, .16, 0, -.1, -.15); arms(.60, 1.42, .34, -.62, 1.86, -.10);
          cop.feet = [free(.66, .62, .34, -.55, .35), { at: 'back', z: -.02, dir: F, pitch: -.62, roll: 0 }]; break;
        case 'soul':       // deep lunge along the coping, front leg long, rear arm high
          face.copy(F).addScaledVector(I, .75); lead = I; up.addScaledVector(F, -.12).addScaledVector(I, .12); body(.50, -.56, .30, -.30, .1, -.3, -.1); arms(.66, .98, .34, -.58, 1.66, -.42);
          cop.feet = [{ at: 'edge', z: .95, dir: V().copy(F).addScaledVector(I, .35), pitch: -.10, roll: .85 }, truck(-.62, F)]; break;
        case 'fsslide': {  // back to the ramp, toes over the deck, sitting back over the drop
          face.copy(out).addScaledVector(CAMZ, .45); up.addScaledVector(I, .42); body(.84, -.16, .58, 0, .1, -.45, .4); arms(.34, 1.56, .70, -.62, 1.62, -.52);
          cop.feet = [plate(.25, out, -.42), plate(-.25, out, -.42)]; break; }
        case 'fsstall':    // the slide's feet, standing still: tall over both plates, arms out like a scale
          face.copy(out).addScaledVector(CAMZ, .8); up.addScaledVector(I, .10); body(1.16, -.06, .20, bob * .07, 0, -.12, .3); arms(.76, 1.52 + bob * .16, .06, -.76, 1.52 - bob * .16, .06);
          cop.feet = [plate(.25, out, -.42), plate(-.25, out, -.42)]; break;
        case 'bsslide':    // chest to the ramp, toes over the drop, arms thrown up
          face.copy(I).addScaledVector(CAMZ, .45); up.addScaledVector(I, -.10); body(.70, -.24, .55, 0, -.15, -.35, .4); arms(.56, 1.94, .16, -.56, 1.94, .16);
          cop.feet = [plate(.25, I, .42), plate(-.25, I, .42)]; break;
        case 'backslide': {
          const v = L.variants || [], bs = v.lastIndexOf('bsslide') > v.lastIndexOf('fsslide'), way = bs ? I : out;
          face.copy(way).addScaledVector(CAMZ, .45); up.addScaledVector(way, -.24); body(.96, -.06, .20, 0, 0, -.2, .3); arms(.70, 1.62, -.10, -.56, 1.30, .50);
          cop.feet = [free(.16, .98, .78, -.50), plate(0, way, bs ? .42 : -.42)]; break; }
        case 'fastslide': {   // the other half of the Backslide: chest forward over the front plate, back leg long behind
          const v = L.variants || [], bs = v.lastIndexOf('bsslide') > v.lastIndexOf('fsslide'), way = bs ? I : out;
          face.copy(way).addScaledVector(CAMZ, .45); up.addScaledVector(way, .10); body(.98, .02, 1.02, 0, 0, -.75, .3); arms(.52, 1.30, .84, -.66, 1.62, -.10);
          cop.feet = [free(.16, 1.00, -.80, 1.15), plate(0, way, bs ? .42 : -.42)]; break; }
        case 'rock': case 'rocknroll': {   // one skate each side of the coping; Rock n' Roll pivots 180 on the back skate
          const from = Math.max(turnFrom, .15), turn = trick === 'rocknroll' ? smooth((p - from) / clamp(.95 - from, .05, .55)) : 0, a = Math.PI * turn, dir = V().copy(out).multiplyScalar(Math.cos(a)).addScaledVector(CAMZ, Math.sin(a));
          face.copy(dir).addScaledVector(CAMZ, .25); lead = null; up.addScaledVector(I, .30 * (1 - turn)); body(.74, -.30, .55, 0, 0, -.42, .3); arms(.44, 1.52, .52, -.72, 1.42, -.16);
          const tap = smooth(p / .3) * smooth((1 - p) / .25), air = Math.sin(a);
          cop.feet = [{ at: 'deck', x: .60, z: 0, dir, lift: (1 - tap) * .14 + air * .30, pitch: -.12 * (1 - tap), roll: 0 }, plate(0, dir, -.42 * Math.cos(a))]; break; }
        case 'toestall':   // tiptoe on both stops: tall, narrow, arms like a tightrope walker
          face.copy(back ? out : I).addScaledVector(CAMZ, .7); lead = null; body(1.40, -.02, .12, 0, 0, .10, .1); arms(.74, 1.98, .02, -.74, 1.98, .02);
          cop.feet = [{ at: 'toe', z: .17, dir: back ? out : I, pitch: 1.0, roll: 0 }, { at: 'toe', z: -.17, dir: back ? out : I, pitch: 1.0, roll: 0 }]; break;
        case 'handplant': case 'invert': case 'deathdrop': {   // knees in on the way up, long again as the body arrives; the free hand finds the skate last
          const inv = trick === 'invert', drop = swing.drop, u = swing.t / swing.T, tucked = smooth(u / .5), tall = smooth((u - .4) / .55), mir = swing.arm === 0, z = mir ? -.17 : .17;
          const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), foot = (a, b, c) => free(...mix(mix(a, b, tucked), c, tall));
          cop.plant[swing.arm] = swing.phase === 'in'; cop.mir = mir; lead = null;
          if (drop) {   // both hands down, down into the arms and off
            const kn = smooth(drop / .22) * (1 - smooth((drop - .26) / .14)); cop.plant[1 - swing.arm] = swing.phase === 'in';
            body(lerp(1.10, .80, kn), 0, lerp(-.02, .26, kn), 0, 0, -.6, 0); cop.feet = [free(.12, lerp(.30, .66, kn), lerp(-.04, .22, kn), .5), free(-.12, lerp(.24, .58, kn), lerp(-.04, .14, kn), .5)]; arms(.6, 1.6, .2, -.3, 1.9, 0);
          } else if (inv) {
            body(lerp(.62, 1.0, tall), lerp(-.10, 0, tall), lerp(.72, .06, smooth(u / .85)), .10 * tall, 0, lerp(-.75, -.45, tall), 0);
            cop.feet = [foot([.145, 0, z, 0, 0], [.22, .56, .16, .30, -.05], [.36, 1.00, .14, .35, -.20]), foot([-.145, 0, -z, 0, 0], [-.17, .44, .02, .45, 0], [-.20, .30, 0, .55, 0])];
            const reach = smooth((u - .72) / .4); w.hold0 = reach; w.kn = 1.3 * tucked; arms(lerp(.72, .5, reach), lerp(1.25, 1.0, reach), lerp(.34, .1, reach), -.3, 1.9, 0);
          } else {
            const top = smooth(u / .8), legs = [.78, .42]; body(lerp(.62, legs[0], top), -.05, lerp(.72, legs[1], top), .12 * top, 0, -.45, 0);
            cop.feet = [free(...mix([.145, 0, z, 0, 0], [.14, .62, .10, .3, 0], top)), free(...mix([-.145, 0, -z, 0, 0], [-.14, .62, .04, .3, 0], top))]; w.kn = w.kn1 = .5 * top; arms(.80, 1.60, .12, -.3, 1.9, 0);
          }
          paramQ(swing.el.v, swing.al.v, qI1); up.copy(Y_).applyQuaternion(qI1); face.copy(Z_).applyQuaternion(qI1);
          break; }
        default:           // 50-50: low, both skates in line, arms level
          face.copy(F).addScaledVector(I, .55); lead = I; up.addScaledVector(I, .06); body(.80, -.12, .50, 0, 0, -.35, -.15); arms(.68, 1.44, .16, -.68, 1.44, .10);
          cop.feet = [truck(.31, F), truck(-.31, F)];
      }
      up.normalize(); face.addScaledVector(up, -face.dot(up)).normalize();
      const lx = V().crossVectors(up, face); if (lead) cop.mir = lx.dot(lead) < 0; else if (st.lip && st.lip.kind === 'plant'); else if (!cop.plant[0] || cop.plant[1]) if (!cop.plant[1] || cop.plant[0]) cop.mir = false;
      if (back && !cop.plant[0] && !cop.plant[1]) { w.headY = (lx.dot(T) * (cop.mir ? -1 : 1) > 0 ? 1 : -1) * 1.15; w.twist = w.headY * .3; }   // rolling backwards: eyes over the shoulder toward travel
      if (cop.mir) {
        const sw = (a, b, k) => { const v = w[a]; w[a] = k * w[b]; w[b] = k * v; };
        sw('lx', 'rx', -1); sw('ly', 'ry', 1); sw('lz', 'rz', 1); sw('hold', 'hold0', 1); sw('kn', 'kn1', 1); w.roll *= -1; w.twist *= -1; w.headY *= -1;
        cop.feet = [cop.feet[1], cop.feet[0]].map(f => Object.assign({}, f, f.at === 'free' ? { x: -f.x } : {}, { roll: -(f.roll || 0) }));
      }
      if (trick === 'fsslide' || trick === 'bsslide' || trick === 'fsstall') { const k = lx.dot(CAMZ) > 0 ? 1 : -1; cop.feet[0].z = .25 * k; cop.feet[1].z = -.25 * k; }   // legs never cross
      if (trick === 'toestall') { const k = lx.dot(CAMZ) > 0 ? 1 : -1; cop.feet[0].z = .17 * k; cop.feet[1].z = -.17 * k; }
    }
    // Local point of a skate that rests on the tube: truck axle, plate between the wheels, rear truck, inside edge, toe stop.
    const REST = { truck: [0, WR - .018, AXLE_MID], plate: [0, PLATE, AXLE_MID], back: [0, WR - .018, AXLES[1]], edge: [-.050, PLATE + .014, .02], toe: [0, ...STOP], deck: [0, 0, AXLE_MID] };
    function fitCoping(f, i) {
      const c = cop.feet[i];
      if (c.at === 'free') {
        f.q.setFromEuler(eul.set(c.pitch, 0, c.roll)); f.at.set(0, -ANK, 0).applyQuaternion(f.q); f.at.x += c.x; f.at.y += c.y; f.at.z += c.z;
        f.at.multiplyScalar(SCALE).applyQuaternion(qBody).add(rider.position); f.q.premultiply(qBody); return;
      }
      const r = REST[c.at], along = c.at === 'plate' || c.at === 'toe' ? CAMZ : c.dir;
      f.z.copy(c.dir).normalize(); f.y.copy(Y_); f.x.crossVectors(f.y, f.z); f.q.setFromRotationMatrix(mB.makeBasis(f.x, f.y, f.z)).multiply(qF.setFromEuler(eul.set(c.pitch, 0, c.roll)));
      bA.set((c.at === 'edge' ? (i ? -1 : 1) : 1) * r[0], r[1], r[2]).multiplyScalar(SCALE).applyQuaternion(f.q);
      if (c.at === 'toe') { sdSet(0, 0, 1); bB.set(0, .9, -.435).applyQuaternion(f.q); bA.y -= reachOf(bB, TOE_R * SCALE, 0); }
      f.at.set(cop.g * COPE, c.at === 'deck' ? H : TUBE_Y + TUBE_R, rootPos.z).addScaledVector(along, (c.z || 0) * SCALE).sub(bA);
      if (c.at === 'deck') { f.at.addScaledVector(c.dir, c.x * SCALE); f.at.y += c.lift; }
    }

    // Head and arms of a turning body sweep over the coping. The flight and the turn are known, so the body makes room beforehand:
    // the rest of the air is played ahead, and the shift toward the middle of the pipe starts early enough to stay slow.
    const lead = { x: 0, v: 0, yr: 0, pr: 0 }, sweep = [], qAhead = new THREE.Quaternion(), qRoot = new THREE.Quaternion(), LEAD_V = 1.9, GRAV = 9.81;
    // Between ticks: the picture shows the skater `alpha` of the way from the previous tick to the current one.
    const TICK = 1 / 120, seen = {}, sPos = V(), sN = V(), sFwd = V(), sCom = V(), sVel = V(), sLip = {}, simPos = V();
    const tune = (k, d) => num(root.RS2.Sim && root.RS2.Sim.TUNING && root.RS2.Sim.TUNING[k], d);
    function between(st) {
      const q = st.prev, a = q && q.pos && q.com && q.n && q.fwd ? clamp(num(st.alpha, 1), 0, 1) : 1, near = a < 1 && Math.hypot(st.pos.x - q.pos.x, st.pos.y - q.pos.y, st.pos.z - q.pos.z) < .6, k = near ? a : 1;
      const mid = (out, now, was) => { out.set(num(now.x, 0), num(now.y, 0), num(now.z, 0)); return k < 1 ? out.lerp(was, 1 - k) : out; }, back = (1 - k) * TICK;
      const angle = (now, was) => k < 1 && Math.abs(now - was) < .5 ? lerp(was, now, k) : now;   // the count starts over at the touchdown
      Object.assign(seen, st); seen.pos = mid(sPos, st.pos, q && q.pos); seen.com = mid(sCom, st.com || st.pos, q && q.com); seen.vel = sVel.copy(st.vel);
      seen.n = mid(sN, st.n, q && q.n).normalize(); seen.fwd = mid(sFwd, st.fwd, q && q.fwd).normalize();
      seen.yaw = angle(num(st.yaw, 0), q && num(q.yaw, 0)); seen.pitch = angle(num(st.pitch, 0), q && num(q.pitch, 0));
      if (st.mode === 'air') { seen.airTime = Math.max(0, num(st.airTime, 0) - back); seen.airHeight = Math.max(0, num(st.airHeight, 0) - sVel.y * back); sVel.y += GRAV * back; }
      else if (st.mode === 'ground' || st.mode === 'bail') { const p = rampPoint(num(st.s, 0)); seen.s = clamp(num(st.s, 0) + (sPos.x - st.pos.x) * p.ny - (sPos.y - st.pos.y) * p.nx, -S_LIP, S_LIP); }
      else if (st.lip && st.lip.t > 0) { seen.lip = Object.assign(sLip, st.lip); sLip.t = Math.max(0, st.lip.t - back / num(st.pace, 1)); sLip.progress = num(st.lip.progress, 1) * sLip.t / st.lip.t; }
      return seen;
    }
    // The float: off the wall the drawn body comes part of the way upright around its middle and is back at the wall angle when the wheels touch.
    // Purely an offset on top of the sim's turns. Times in physics seconds.
    const TILT = .42 * Math.PI / 2;
    function floatAt(apex, T) {
      const all = 2 * Math.sqrt(2 * Math.max(0, apex) / GRAV), soft = .35 * tune('AIR_PACE', 1.3) + .03, half = all / 2; if (half < .02) return 0;
      return TILT * Math.pow(Math.min(1, half / soft), 2) * smooth(Math.min(T, all - T) / Math.min(half, soft));
    }
    // What is left of a turn when the key is let go now: a soft run-out to the angle the sim predicts. T in physics seconds.
    function runOut(turn, now, rate, T) {
      const goal = turn && Number.isFinite(turn.stop) ? turn.dir * turn.stop * Math.PI / 180 - now : rate * .08; if (!rate && Math.abs(goal) < .01) return 0;
      const D = clamp(rate ? 2 * goal / rate : .1, .05, .2), u = Math.min(1, T / D); return goal * u * u * (3 - 2 * u) + rate * D * u * (1 - u) * (1 - u);
    }
    function makeRoom(st, dt) {
      let want = 0;
      if (st.mode === 'air' && num(st.apex, 0) > .15) {
        const g = num(st.pos.x, 1) < 0 ? -1 : 1, pace = num(st.pace, 1), vy = num(st.vel.y, 0), up = Math.max(0, num(st.airHeight, 0)), h = .45 + .5 * num(st.leg, 1);
        const v0 = Math.sqrt(vy * vy + 2 * GRAV * up), end = (vy + v0) / GRAV, yaw = num(st.yaw, 0), pitch = num(st.pitch, 0), yr = num(st.yawRate, 0), pr = num(st.pitchRate, 0), gain = (now, was) => now * was >= 0 && Math.abs(now) > Math.abs(was) + .05 ? clamp((now - was) / Math.max(dt, .004) / pace, -60, 60) : 0;   // still winding up
        const ya = gain(yr, lead.yr), pa = gain(pr, lead.pr), turned = (rate, a, T) => { const w = Math.min(T, .07); return rate * T + a * w * (T - w / 2); }, side = g, flown = num(st.airTime, 0); lead.yr = yr; lead.pr = pr;
        qRoot.copy(qSim).multiply(qI1.setFromAxisAngle(Y_, -yaw)).multiply(qI1.setFromAxisAngle(X_, pitch));
        sweep.length = 0; mB.copy(rider.matrixWorld).invert();
        const take = b => { mT.multiplyMatrices(mB, b.mesh.matrixWorld); const e = mT.elements, q = b.p; for (let k = 0; k < q.length; k += 3) sweep.push((e[0] * q[k] + e[4] * q[k + 1] + e[8] * q[k + 2] + e[12]) * SCALE, (e[1] * q[k] + e[5] * q[k + 1] + e[9] * q[k + 2] + e[13]) * SCALE, (e[2] * q[k] + e[6] * q[k + 1] + e[10] * q[k + 2] + e[14]) * SCALE); };
        B.core.forEach(take); B.knees.forEach(take); for (const a of B.arms) for (const b of a) if (b.mesh.visible) take(b);
        const ends = pitch + pr * end, crash = Math.abs(away(ends, Math.PI * 2)) > .7 ? .2 : 0, stop = end / pace + crash;   // upside down at the touchdown: the tumble needs room as well
        for (const held of yr || pr ? [1, 0] : [1]) for (let i = 0; i <= 14; i++) {   // the turn goes on, or the key is let go now
          const t = Math.min(i * .035, stop), T = t * pace, late = Math.max(0, T - end) * (Math.sign(pr || pitch) * Math.max(0, 7 - (held ? Math.abs(pr) : 0)));   // real and physical seconds ahead
          qAhead.setFromAxisAngle(Z_, -side * floatAt(num(st.apex, 0), flown + T)).multiply(qRoot).multiply(qI1.setFromAxisAngle(X_, -(pitch + (held ? turned(pr, pa, T) : runOut(st.flip, pitch, pr, T)) + late))).multiply(qI1.setFromAxisAngle(Y_, yaw + (held ? turned(yr, ya, T) : runOut(st.spin, yaw, yr, T)))); mT.makeRotationFromQuaternion(qAhead);
          const e = mT.elements, u = clamp(1 - (end - T) * GRAV / (2 * v0), 0, 1), cx = COPE - h + .24 * Math.sin(Math.PI * u) * Math.min(1, num(st.apex, 0)) - e[4] * g * h, cy = H + up + vy * T - GRAV * T * T / 2 - e[5] * h;
          let need = 0;
          for (let k = 0; k < sweep.length; k += 3) {
            const y = cy + e[1] * sweep[k] + e[5] * sweep[k + 1] + e[9] * sweep[k + 2]; if (y > H + .2) continue;
            const x = cx + g * (e[0] * sweep[k] + e[4] * sweep[k + 1] + e[8] * sweep[k + 2]) - COPE + (y > H - .12 ? .16 : .08); if (x > need) need = x;
          }
          want = Math.max(want, need - LEAD_V * t); if (t >= stop) break;
        }
        if (Math.abs(away(pitch + pr * end, Math.PI * 2)) < .75) want = Math.min(want, LEAD_V * end / pace);   // wheels first: back in place at the touchdown
      }
      lead.v += clamp(clamp((want - lead.x) / .045, -2.4, 2.4) - lead.v, -30 * dt, 30 * dt); lead.x += lead.v * dt;
      if (lead.x < 0) lead.x = lead.v = 0;
      if (st.mode !== 'air') lead.yr = lead.pr = 0;
    }

    // ───────── the end of a run: ten seconds of rising noise, then the way home, a toe stop and the pose for the cover
    const show = { stage: '', t: 0, posed: -1, medal: null, best: false, bailed: false, mode: '', issue: 0, mix: 0, vmix: 0, home: 0, vhome: 0, roll: 0, stop: 0, up: 0, arms: 0, flare: 0, sent: 0, heat: 0, count: 0, hands: ['curl', 'curl'], face: '' };
    const kneels = () => show.bailed && show.mode !== 'hoehe', RANK = { bronze: 1, silber: 2, silver: 2, gold: 3 }, rank = () => RANK[show.medal] || 0;
    function clearShow() {
      Object.assign(show, { stage: '', t: 0, posed: -1, medal: null, best: false, bailed: false, mode: '', issue: 0, mix: 0, vmix: 0, home: 0, vhome: 0, roll: 0, stop: 0, up: 0, arms: 0, flare: 0, sent: 0, heat: 0, jump: 0, count: 0, wave: 0, face: '' });
      U.uCrowd.value.set(0, 0, 0, 0); U.uWave.value.set(0, 0, 1, 0); const g0 = glow.material.uniforms; g0.uOn.value = g0.uFlood.value = 0; glow.visible = false;
      U.uShut.value = 0; letter(0, '10', false, 146); letter(1, signText); heart();
    }
    // Upright and relaxed down the wall, low over a dragged toe stop, then the shoulder to the viewer and the fist up. `see` is the viewer's side.
    function finale(st, w, see) {
      const to = (k, o) => { for (const key in o) w[key] = lerp(w[key], o[key], k); }, b = Math.sin(U.uTime.value * 5), n = rank(), roll = smooth(show.roll), stop = smooth(show.stop), up = smooth(show.up), arms = smooth(show.arms), f = B.female, t = Math.max(0, show.t - show.posed);
      show.hands[0] = show.hands[1] = 'curl'; show.face = 'cool';
      if (kneels()) { show.face = show.posed >= 0 && t > .15 ? 'grin' : 'pain'; if (show.posed >= 0) show.hands[0] = show.hands[1] = t > 1.05 ? 'open' : 'fist'; show.hands[0] = t > 1.05 && show.posed >= 0 ? 'open' : 'curl'; return; }
      if (st.mode !== 'ground') return;
      const sway = Math.sin(show.t * 3.2) * .05;
      to(roll, { hip: 1.10, hipZ: -.05, pitch: .15, roll: sway, twist: -see * .12, headP: -.24, headY: -see * .42, stag: .13, wide: .16, lx: .43, ly: 1.02 + sway, lz: .10, rx: -.43, ry: 1.02 - sway, rz: .10 });
      to(stop, { hip: .76, hipZ: -.18, pitch: .82, roll: 0, twist: see * .14, headP: -.55, headY: see * .30, stag: .40, wide: .13, lx: .44, ly: .86, lz: .52, rx: -.66, ry: 1.30, rz: -.36, flex: .2 });
      if (stop > .5) show.face = 'focus';
      toe = stop * (f ? 1 : 1 - up);
      const both = n > 1, fists = (y, x) => ({ lx: x, ly: y + .05 * b, lz: .10, rx: -x - .04, ry: y - .02 - .05 * b, rz: .06, gx: 0, gy: 0, gz: 1, flex: .05 });
      if (f) {   // weight on one hip, the rear toe stop stays planted
        to(up, { hip: 1.11, hipZ: -.02, hipX: -.075, pitch: .02, roll: -.12, twist: see * .10, headP: -.16, headY: see * .30, turn: facing(see, .72), stag: .17, wide: .15, vee: .22, lx: .24, ly: 1.19, lz: -.02, rx: -.42, ry: 1.02, rz: .12, gx: -.6, gy: 0, gz: -.8 });
        if (both) to(arms, Object.assign(fists(2.14, .44), n > 2 ? { hip: 1.14, headP: -.26 } : {}));
        else if (n) to(arms, { rx: -.50, ry: 2.04 - .05 * b, rz: .08 });
        else to(arms, { rx: -.58, ry: 1.12, rz: .40 });
      } else {   // planted wide, chest out
        to(up, { hip: 1.13, hipZ: -.03, hipX: .03, pitch: -.02, roll: .05, twist: see * .06, headP: -.14, headY: see * .34, turn: facing(see, .62), stag: .10, wide: .23, vee: .24, lx: .44, ly: 1.00, lz: .14, rx: -.44, ry: 1.00, rz: .14 });
        if (both) to(arms, Object.assign(fists(2.16, .52), n > 2 ? { pitch: -.08, headP: -.26, wide: .27 } : {}));
        else if (n) to(arms, { rx: -.54, ry: 2.06 - .05 * b, rz: .08 });
        else to(arms, { rx: -.60, ry: 1.10, rz: .42 });
      }
      if (show.posed >= 0) {
        if (n) { show.hands[1] = 'fist'; if (both) show.hands[0] = 'fist'; show.face = 'grin'; }
        else { show.hands[1] = 'open'; to(arms, { gx: 0, gy: 1, gz: .3, flex: 0 }); w.headP += .30 * Math.max(0, Math.sin(clamp((t - .15) / 1.0, 0, 1) * Math.PI * 4 - .6)); }
      }
    }
    const facing = (see, left) => see * (Math.acos(-see * (portrait ? -.316 : .1)) - left);   // turn from the riding direction until `left` radians are missing to the camera of the finale
    function fromTheKnee(K, see) {   // up from the crash: eyes to the viewer, one taped fist, then a shrug
      const arms = smooth(show.arms), t = Math.max(0, show.t - show.posed), shrug = show.posed < 0 ? 0 : smooth((t - 1.05) / .35), to = (k, o) => { for (const key in o) K[key] = lerp(num(K[key], 0), o[key], k); };
      to(smooth(show.up), { hip: .66, pitch: .12, headP: -.30, headY: see * .45, twist: see * .15, turn: facing(see, .9) });
      to(arms * (1 - shrug), { rx: -.46, ry: 1.92 + .03 * Math.sin(U.uTime.value * 5), rz: .16, gz: 1, gy: 0 });
      to(shrug, { lx: .60, ly: 1.02, lz: .30, rx: -.60, ry: 1.02, rz: .30, gx: 0, gy: 1, gz: .3, flex: 0, headP: -.12, roll: see * .10 });
    }
    function strike() {   // the pose: the crowd jumps, the placards turn, paper flies
      if (show.posed >= 0) return; show.posed = show.t; U.uCrowd.value.z = 0; U.uCrowd.value.x = 0; U.uCrowd.value.y = 1; show.flare = rank() > 2 ? 1.1 : rank() * .15; show.sent = 0;
      letter(0, show.issue ? 'ISSUE\n#' + show.issue : 'COVER!'); if (portrait && show.issue) letter(2, 'ISSUE\n#' + show.issue);   // upright, the left deck is out of the picture
      if (show.best) letter(1, 'NEW\nBEST', true);
    }
    function runShow(st, dt) {
      const left = st.timeLeft, run = st.phase === 'run' && Number.isFinite(left) && left <= 10 && left > 0, late = st.phase === 'ending' && Number.isFinite(left), crowd = U.uCrowd.value, wave = U.uWave.value, g = glow.material.uniforms, n = rank();
      if (run) { const c = Math.ceil(left); if (c !== show.count) { show.count = c; letter(0, String(c), c < 4, 146); count(c); wave.w = 2.4; } }
      else if (late && show.count >= 0) { show.count = -1; letter(0, 'LAST!', true); count(0); wave.w = 2.4; }
      if ((st.phase === 'outro') && !show.stage) api.outro({ stage: 'lock' });
      const on = !!show.stage;
      if (on) {
        show.t += dt; if (!show.wave) { show.wave = 1; wave.set(-2, 0, num(st.wall, 1) < 0 ? 1 : -1, wave.w); show.home = cam.pan; show.vhome = 0; }
        const o = st.outro || {}, speed = Math.abs(num(st.u, 0));
        if (o.stage === 'pose' && show.posed < 0) strike();
        const step = (k, go, T) => { if (go) show[k] = Math.min(1, show[k] + dt / T); };
        step('roll', true, .45); step('stop', o.stage === 'stop' || o.stage === 'pose', .35); step('up', show.posed >= 0 || o.stage === 'stop' && speed < .35 && show.t > 1.2, .5); step('arms', show.posed >= 0, .3);
        if (!calm) damp(show, 'mix', smooth((show.t - .4) / 1.0), .34, dt); damp(show, 'home', num(st.pos.x, 0), .5, dt);
        wave.x = -2 + 8.2 * Math.max(0, show.t - .1); wave.y = wave.x < 17 ? show.bailed ? .6 : [.55, .75, 1, 1.15][n] : 0;
        if (show.posed >= 0 && (n > 2 || show.best)) {   // confetti in three handfuls, for gold and a new best only
          const all = n > 2 ? 1 : .7; for (const [i, at] of [0, .3, .75].entries()) if (show.sent === i && show.t - show.posed >= at) { show.sent++; confetti(Math.round((low ? 28 : 60) * all)); }
        }
      }
      const power = show.posed >= 0 ? (show.bailed ? .45 : [.4, .65, .9, 1.25][n]) * lerp(1, .55, smooth((show.t - show.posed - 1.6) / 1.2)) : 0;
      show.heat = run ? .25 + .75 * (1 - left / 10) : late ? 1 : on ? show.posed >= 0 ? .5 + .5 * Math.min(1, power) : .7 : 0;
      show.jump = run || late ? .35 + .65 * show.heat : power;
      crowd.x += ((run || late ? 1 : 0) - crowd.x) * ease(4, dt); if (show.posed < 0) crowd.y = 0; crowd.w = show.posed >= 0 ? n > 2 ? .9 : .3 : .35 * crowd.x; crowd.z += dt * (show.posed >= 0 ? 7.2 : 6.2); wave.w += ((show.heat ? 1.2 : 0) - wave.w) * ease(6, dt);
      g.uOn.value = run ? Math.max(g.uOn.value, (10 - left) * 1.6) : late || on ? Math.min(16, g.uOn.value + dt * 14) : 0;
      U.uShut.value = clamp(U.uShut.value + (run || late ? dt / .22 : -dt / .22), 0, 1); show.flare *= Math.exp(-dt / .5); const flood = late ? .45 : on ? (show.posed >= 0 ? [.8, .85, .95, 1][n] : lerp(.45, .85, smooth(show.t / 1.5))) : 0;
      g.uFlood.value = flood ? g.uFlood.value + (flood + show.flare - g.uFlood.value) * ease(show.flare > .1 ? 14 : 5, dt) : 0; glow.visible = g.uOn.value > 0 || g.uFlood.value > 0 || U.uShut.value > 0;
    }
    function confetti(n) {
      for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; emit(s * (7.7 + Math.random()), H + 1.4, -1.5 + rr(4.5), -s * (1.5 + Math.random() * 6), 4 + Math.random() * 5, rr(2), (portrait ? 1.35 : 1) * (.10 + Math.random() * .05), 2.6, [C.pink, C.skyTop, C.ui, C.orange, C.lime][(i >> 1) % 5], 5.5, 0, 1.0); }
    }

    function poseRider(st, dt, snap) {
      const side = num(st.pos.x, 7) < 0 ? -1 : 1, onDeck = st.phase === 'ready' && Math.abs(num(st.pos.x, 7)) < COPE + .4;
      rootPos.set(num(st.pos.x, 0), num(st.pos.y, 0), num(st.pos.z, 0));
      if (onDeck) { deck.off.set(side * (COPE + .74) - rootPos.x, H - rootPos.y, 0); }
      else if (snap) deck.off.set(0, 0, 0); else deck.off.multiplyScalar(1 - ease(24, dt));
      const n = tA.set(num(st.n.x, 0), num(st.n.y, 1), num(st.n.z, 0)).normalize();
      if (onDeck) n.set(0, 1, 0);
      const f = onDeck ? tB.set(-side, 0, .25 + titleMix * 2.4) : tB.set(num(st.fwd.x, -1), num(st.fwd.y, 0), num(st.fwd.z, 0)); f.addScaledVector(n, -f.dot(n));
      if (f.lengthSq() < 1e-6) f.set(0, 0, 1).addScaledVector(n, -n.z); f.normalize();
      basis.makeBasis(tC.crossVectors(n, f), n, f); qWant.setFromRotationMatrix(basis); qSim.copy(qWant); simPos.copy(rootPos);
      floating = st.mode === 'air' && !onDeck ? floatAt(num(st.apex, 0), num(st.airTime, 0)) : 0;
      if (floating) {   // turn around the middle of the body, the flight path stays the sim's
        qWant.premultiply(qI1.setFromAxisAngle(Z_, -side * floating)); const h = seen.com.distanceTo(seen.pos); rootPos.copy(seen.com).addScaledVector(tA.copy(Y_).applyQuaternion(qWant), -h);
      }
      const air = st.mode === 'air', bail = st.mode === 'bail', grind = st.mode === 'grind' || st.mode === 'lip', ready = st.phase === 'ready';
      const slideT = Math.max(.6, tune('BAIL_T', 1.3)), bailT = num(st.bail && st.bail.t, 1), settled = bail ? smooth((bailT / slideT - .34) / .26) : 0;
      if (snap || !bail && st.mode !== 'ground') rise.on = false;
      else if (bail) { rise.on = true; rise.v = smooth((bailT / slideT - .62) / .36); }
      else if (rise.on && !(show.stage && kneels())) { rise.v += dt / .3; if (rise.v >= 3) rise.on = false; }
      down[0] = rise.on ? 1 - clamp(rise.v, 0, 1) : bail ? 1 : 0; down[1] = rise.on ? 1 - smooth(rise.v - 1) : bail ? 1 : 0; toe = 0;
      if (air) { fall.kind = ''; spun.yaw = num(st.yawRate, 0); spun.pitch = num(st.pitchRate, 0); }
      if (snap || grind || ready || (fall.kind === 'tumble') !== bail) fall.kind = '';
      if (fall.kind) stageFall(st, dt); else { fall.k = 0; fall.off.set(0, 0, 0); }
      if (snap || fall.kind || air && deck.off.lengthSq() < .004) qBase.copy(qWant); else qBase.slerp(qWant, ease(bail ? 30 : deck.off.lengthSq() > .004 ? 24 : 90, dt));

      const t = U.uTime.value, leg = clamp(num(st.leg, .7), 0, 1), tuck = clamp(num(st.tuck, 0), 0, 1), lean = num(st.lean, 0), w = want, blend = (k, o) => { for (const key in o) w[key] = lerp(w[key], o[key], k); };
      { const z = tC.set(1, 0, 0).applyQuaternion(qBase).z; if (!air && !grind && Math.abs(z) > .3) look = z > 0 ? 1 : -1; }   // the side the viewer is on
      lv.set(num(st.vel.x, 0), num(st.vel.y, 0), num(st.vel.z, 0)); const pace = clamp(num(st.pace, 1), .5, 3), speed = lv.length() * pace;
      w.hip = lerp(.62, 1.23, leg); w.hipZ = -.24 * (1 - leg); w.pitch = lerp(1.0, .16, leg); w.roll = -lean * .25; w.twist = 0;
      w.stag = .17; w.wide = .145; w.foot = 0; w.ay = 0; w.az = 0; w.headP = -w.pitch * .72; w.headY = 0; w.pole = w.ay0 = w.az0 = w.ay1 = w.az1 = w.hold = w.hold0 = w.kn = w.kn1 = w.splay = w.turn = w.hipX = w.vee = 0;
      w.gx = -1; w.gy = 0; w.gz = 0; w.flex = .1;   // palm direction for the left hand (mirrored for the right) and wrist flexion; default: palms to the body
      // arms: relaxed half-fists beside the hips, drawn back in the crouch and swinging forward on extension
      w.lx = lerp(.40, .44, leg); w.ly = lerp(.78, 1.10, leg); w.lz = lerp(-.34, .16, leg); w.rx = lerp(-.42, -.44, leg); w.ry = lerp(.68, 1.13, leg); w.rz = lerp(.34, .0, leg);
      if (st.fakie && !air) {   // rolling backwards: chest opens, one arm trails, eyes over the shoulder that faces the camera
        const side = tC.set(1, 0, 0).applyQuaternion(qBody).z; if (Math.abs(side) > .15) look = side > 0 ? 1 : -1;
        w.twist = look * .5; w.headY = look * 1.25; w.headP = -w.pitch * .5; w.hipZ += .05;
        if (look > 0) { w.lx = .50; w.ly = lerp(.95, 1.16, leg); w.lz = -.36; } else { w.rx = -.50; w.ry = lerp(.95, 1.16, leg); w.rz = -.36; }
      }
      const pv180 = st.pivot && st.pivot.active && !air && !bail ? st.pivot : null, arc = pv180 ? Math.sin(Math.PI * clamp(num(pv180.t, 0), 0, 1)) : 0;
      if (arc) { const d = num(pv180.dir, 1) < 0 ? 1 : -1; w.twist -= d * .4 * arc; w.headY += d * .6 * arc; w.lx += .16 * arc; w.rx -= .16 * arc; w.ly += .3 * arc; w.ry += .3 * arc; w.lz -= d * .22 * arc; w.rz += d * .22 * arc; }
      if (ready) {
        const b = Math.sin(t * 5.2), itch = Math.sin(t * 1.3) * Math.max(0, Math.sin(t * .45)); w.stag = .15; w.wide = .19;   // itch: weight that will not stay put
        if (B.female) {   // weight on one leg, hand on the hip, chin up
          w.hip = 1.14 + b * .010; w.hipZ = -.02; w.hipX = -.085; w.vee = .30; w.stag = .10; w.wide = .17; w.pitch = .05; w.roll = -.15; w.twist = .20; w.headP = -.17; w.hipX += itch * .035; w.roll -= itch * .07; w.stag += itch * .05; w.headY = -.2 + Math.sin(t * .8) * .35;
          w.lx = .24; w.ly = 1.19 + b * .012; w.lz = -.02; w.gx = -.6; w.gz = -.8; w.rx = -.40; w.ry = 1.02 - b * .02; w.rz = .10;
        } else {          // loose knees, nodding to the beat, now and then a fist for the crowd
          const cheer = clamp(Math.sin(t * .9) * 3 - 1.6, 0, 1), nod = Math.abs(b);
          w.hip = 1.12 - nod * .02; w.hipZ = -.05; w.hipX = .07; w.vee = .26; w.roll = .09; w.pitch = .10; w.headP = -.20 + nod * .09; w.hipX += itch * .03; w.stag += itch * .06; w.headY = Math.sin(t * .7) * .4; w.twist = -.12;
          w.lx = .42; w.ly = 1.02 + b * .03; w.lz = .26; w.rx = lerp(-.44, -.46, cheer); w.ry = lerp(1.00, 1.92, cheer) - b * .04; w.rz = lerp(.22, .16, cheer);
        }
      } else if (air) {
        // open = arms wide, eyes on the landing; tuck = ball
        w.hip = lerp(1.14, .62, tuck); w.hipZ = lerp(-.06, -.16, tuck); w.pitch = lerp(.22, 1.15, tuck); w.headP = lerp(.35, .1, tuck); w.stag = lerp(.21, .10, tuck); w.wide = lerp(.20, .14, tuck);
        w.twist = lerp(.22, 0, tuck); w.roll = lerp(-.08, 0, tuck);
        // he spreads wide like a surfer, she draws one long diagonal line; tucked, both hold their shins
        const O = B.female ? [.50, 2.02, .30, -.44, 1.12, -.46] : [.60, 1.86, .30, -.66, 1.34, -.24];
        w.lx = lerp(O[0], .27, tuck); w.ly = lerp(O[1], .58, tuck); w.lz = lerp(O[2], .27, tuck); w.rx = lerp(O[3], -.27, tuck); w.ry = lerp(O[4], .50, tuck); w.rz = lerp(O[5], .22, tuck); w.headY = lerp(-.15, 0, tuck);
        w.gx = lerp(0, -1, tuck); w.gy = lerp(-1, 0, tuck); w.gz = lerp(.45, -.35, tuck); w.flex = lerp(.22, .1, tuck);
        // the shoulders lead a turn, the eyes lead the shoulders, and both come back when it runs out
        const wind = clamp(num(st.yawRate, 0) / 8, -1, 1) * (1 - tuck * .6); w.twist += wind * .20; w.headY += wind * .32;
        // off the lip everything reaches up first, then the arms open
        const reach = (1 - smooth((num(st.airTime, 0) / pace - .10) / .16)) * (1 - tuck) * Math.min(1, num(st.apex, 0));
        if (reach > 0) for (const [k, v] of [['lx', .40], ['ly', 2.08], ['lz', .18], ['rx', -.42], ['ry', 2.02], ['rz', .10], ['hip', 1.20], ['pitch', .06]]) w[k] = lerp(w[k], v, reach);
        const T = st.legTrick;
        if (T) {
          w.stag = 0; w.roll = w.twist = w.headY = 0; w.gx = 0; w.gy = -1; w.gz = .2; w.flex = 0;
          // a body that is not spinning opens a little toward the viewer, otherwise the legs hide each other; never while it turns
          if (T !== 'straightleg') w.turn = (T === 'zen' ? .95 : .5) * tC.copy(CAMZ).applyQuaternion(qI1.copy(qWant).invert()).x * clamp(1 - Math.abs(num(st.yawRate, 0)) / 1.5, 0, 1);
          if (T === 'straightleg') {     // pike: both legs straight out in front, chest over the knees, hands toward the skates
            w.hip = .92; w.hipZ = -.30; w.pitch = .42; w.headP = -.2; w.wide = .12; w.ay = .60; w.az = .60; w.foot = -1.35; w.lx = .27; w.ly = 1.20; w.lz = .56; w.rx = -.27; w.ry = 1.20; w.rz = .56;
          } else if (T === 'zen') {      // lotus: knees far out, skates crossed, back straight, hands on the knees
            w.hip = .70; w.hipZ = -.10; w.pitch = -.06; w.headP = .05; w.wide = .04; w.stag = .08; w.ay = .16; w.az = .20; w.kn = w.kn1 = 7; w.foot = .1; w.splay = -1.1; w.lx = .55; w.ly = .79; w.lz = .03; w.rx = -.55; w.ry = .79; w.rz = .03;
          } else {                       // straddle: a wide V to the sides, a hand toward each toe
            w.hip = .86; w.hipZ = -.14; w.pitch = .34; w.headP = -.2; w.wide = .92; w.ay = .60; w.az = -.02; w.foot = -.5; w.splay = 1.3; w.lx = .76; w.ly = 1.20; w.lz = .16; w.rx = -.76; w.ry = 1.20; w.rz = .16;
          }
        } else if (st.grab) {
          w.gx = 0; w.gy = -1; w.gz = .45; w.flex = .22; w.stag = 0;   // grabbing hands are solved onto the boots below
          const G = st.grabTrick;
          if (G === 'liukang') {          // flying kick: front leg straight out, back leg folded and held, chest back
            w.hip = .84; w.hipZ = -.06; w.pitch = .30; w.roll = -.12; w.twist = -.10; w.headP = -.05; w.headY = .2; w.wide = .13;
            w.ay0 = .46; w.az0 = .84; w.ay1 = .30; w.az1 = -.02; w.kn1 = 1.0; w.hold = 1; w.lx = .62; w.ly = 1.72; w.lz = -.30;
          } else if (G === 'method') {    // bow: hips pushed out, both heels folded up behind the back
            w.hip = 1.00; w.hipZ = .16; w.pitch = -.42; w.roll = .10; w.twist = -.25; w.headP = .15; w.headY = .35; w.wide = .13; w.pole = 1;
            w.ay0 = w.ay1 = .50; w.az0 = w.az1 = -.40; w.foot = .75; w.hold = 1; w.lx = .52; w.ly = 2.02; w.lz = .30;
          } else if (G === 'cannonball') { // ball: knees to the chest, a hand on each boot
            w.hip = .66; w.hipZ = -.22; w.pitch = .98; w.roll = 0; w.twist = 0; w.headP = -.25; w.headY = .25; w.wide = .12; w.ay0 = w.ay1 = .12; w.az0 = w.az1 = .16; w.kn = w.kn1 = .25; w.hold = w.hold0 = 1;
          } else {
            w.hip = .80; w.hipZ = -.10; w.pitch = .72; w.roll = .20; w.headP = -.05; w.headY = .3; w.wide = .19;
            w.ay1 = .32; w.az1 = .28; w.az0 = -.40; w.hold = 1; w.kn = .75; w.twist = -.18; w.lx = .66; w.ly = 1.50; w.lz = -.34;
          }
        }
      } else if (bail) {
        const k = Math.min(1, bailT * 3), wob = Math.sin(t * 22) * .08 * Math.min(1, speed / 3) * (1 - settled * .7);
        w.hip = .53; w.hipZ = -.06; w.pitch = lerp(.7, -.85, k); w.headP = .45; w.headY = .55; w.twist = -.2; w.stag = .12; w.wide = .17; w.ay = -.12; w.az = -.47; w.foot = 1.25; w.pole = 1; w.roll = .5 * k + wob;
        // right hand braces low behind the hip, left one flails overhead
        w.lx = .46; w.ly = 1.34 + wob * 2; w.lz = .02; w.rx = -.45; w.ry = .17; w.rz = -.50; w.gx = 0; w.gy = -.6; w.gz = 1; w.flex = .4;
        // the scrape runs out: chest and head sink forward, hands on the thighs, one breath
        blend(settled, { hip: .55, pitch: .42 + .22 * Math.sin(Math.PI * clamp((bailT / slideT - .34) / .4, 0, 1)), roll: wob, twist: 0, headP: .40, headY: look * .12, lx: .24, ly: .52, lz: .30, rx: -.26, ry: .50, rz: .28, gy: -1, gz: .3, flex: .2 });
      }
      if (show.stage && !air && !grind) finale(st, w, look);
      if (rise.on) {
        const a = clamp(rise.v, 0, 1), b = smooth(rise.v - 1), c = smooth(rise.v - 2), K = {}; for (const key in KNEE) K[key] = lerp(KNEE[key], PUSH[key], b);
        if (show.stage && kneels()) fromTheKnee(K, look);
        const swing = Math.sin(Math.PI * a); blend(bail ? a : 1 - c, K); w.ay0 += .15 * swing * (bail ? 1 : 0); toe = Math.max(toe, b * (1 - c));
      }
      if (joy > 0) {   // a clean one with a trick in it: one fist for it, on the way down
        joy = air || bail || grind || ready || fall.k ? 0 : Math.max(0, joy - dt); const k = Math.sin(Math.PI * clamp(1 - joy / .75, 0, 1)), jab = Math.sin(joy * 26) * .09;
        w.rx = lerp(w.rx, -.60, k); w.ry = lerp(w.ry, 2.16 + jab, k); w.rz = lerp(w.rz, .02, k); w.headP -= .16 * k;
      }
      if (fall.k) {
        const k = fall.k, to = (key, v) => { w[key] = lerp(w[key], v, k); };
        if (fall.kind === 'stumble') {   // arms windmill, stance wide and wobbling, the chest arrives late
          const a = fall.t * 20, wob = Math.sin(fall.t * 34);
          to('hip', .84 + wob * .03); to('hipZ', -.14); to('pitch', .72 - .5 * Math.min(1, fall.t / .3)); to('roll', -fall.side * .34 + wob * .10); to('twist', fall.side * .55); to('headP', -.15); to('headY', -fall.side * .5);
          to('wide', .31 + wob * .05); to('stag', .24 * Math.cos(fall.t * 17));
          to('lx', .62); to('ly', 1.42 + Math.sin(a) * .56); to('lz', Math.cos(a) * .50); to('rx', -.62); to('ry', 1.42 - Math.sin(a) * .56); to('rz', -Math.cos(a) * .50); to('flex', .3);
        } else if (fall.flip) {          // over head and heels: half a ball, limbs loose
          to('hip', .66); to('hipZ', -.16); to('pitch', .95); to('headP', .3); to('headY', .1); to('twist', .15); to('roll', .12); to('wide', .26); to('stag', .16); to('foot', .2); to('ay', .10); to('az', .10); to('pole', 0); to('kn', .5); to('kn1', .2);
          to('lx', .62); to('ly', 1.10); to('lz', .34); to('rx', -.56); to('ry', .78); to('rz', .46);
        } else {                         // around the seat: legs and arms flung out by the spin
          to('hip', .50); to('hipZ', -.20); to('pitch', -.30); to('roll', -fall.side * .55); to('twist', -fall.side * .35); to('headP', .3); to('headY', fall.side * .5); to('wide', .44); to('stag', .10); to('foot', -.5); to('ay', .04); to('az', .50); to('pole', 0); to('kn', .3); to('kn1', .3);
          to('lx', .72); to('ly', 1.26); to('lz', -.10); to('rx', -.72); to('ry', 1.20); to('rz', -.10);
        }
      }
      if (snap || cop.on || ready || fall.kind === 'tumble') lead.x = lead.v = 0; else if (air || lead.x) makeRoom(st, dt);   // a tumble and the coping take over from the drawn place
      stepSwing(st, dt, snap); stageCoping(st, w);
      const swinging = swing.phase === 'in' || swing.phase === 'out', falling = swing.phase === 'out', leaning = swing.phase === 'reach';
      if (leaning) {   // low and folded over the coping, one arm ahead, the other one out for balance
        const back = swing.al0 > 1, a = swing.arm ? 'r' : 'l', b = swing.arm ? 'l' : 'r', sb = swing.arm ? 1 : -1; blend(smooth(swing.reach / .8), { hip: .62, hipZ: -.10, pitch: back ? .35 : .95, headP: back ? .2 : -.75, twist: -sb * (back ? .5 : .15), [b + 'x']: sb * .72, [b + 'y']: 1.25, [b + 'z']: back ? .3 : -.1 });
      } else if (falling) {   // hips lead, the legs come down onto the wall after them, the knees take it up
        blend(1 - smooth((swing.o - .30) / .45), { hip: .80, hipZ: -.12, pitch: .62 }); blend((swing.up ? smooth(swing.o / .2) : 1) * (1 - smooth((swing.o - .22) / .2)), { ay: .30, az: .06 });
      }
      // Every change of stance (on, off, or variant) carries the drawn pose over and lets it die out: 0.18 s onto the coping, 0.24 s off it, longer for the way over the hand. The speed carries over as well, so nothing stops dead or whips around.
      const key = cop.on ? cop.trick : 'free';
      if (cop.on) { basis.makeBasis(tC.crossVectors(cop.up, cop.face), cop.up, cop.face); qBase.setFromRotationMatrix(basis); }
      const planted0 = planted, was = mixer.key, swap = !snap && key !== was && (cop.on || mixer.cop); mixer.key = key; mixer.cop = cop.on; if (swap && swinging) mixer.fresh = true;
      if (snap) mixer.k = 0; else if (swap) { mixer.T = falling ? .30 : swinging ? .14 : cop.on ? .18 : planted ? .38 : .24; mixer.k = Math.max(0, 1 - dt / mixer.T); mixer.fresh = true; mixer.q.copy(qWas).multiply(qI1.copy(qBase).invert()); } else mixer.k = Math.max(0, mixer.k - dt / mixer.T); planted = cop.on && (cop.plant[0] || cop.plant[1]);
      const over = fall.kind === 'tumble' && fall.flip, rush = bail && !over ? 14 * bailT * (1 - smooth((bailT - .45) / .2)) : 0;   // off the coping gravity has the body: it may close in faster and faster (m/s)
      if (snap) chase.on = false; else if (cop.on || bail || mixer.k || fall.kind === 'tumble') chase.on = true;
      if (swinging) chase.on = false;
      if (over) chase.pivot = MIDDLE; else if (swap && bail && planted0) chase.pivot = MIDDLE; else if (!chase.on || swap) chase.pivot = 0;
      chase.at.copy(rootWas).sub(pushWas).sub(baseWas).addScaledVector(tA.copy(Y_).applyQuaternion(qWas), chase.pivot);
      ride(rootPos.x, rootPos.y); tB.set(SD.x, SD.y, 0); if (chase.on && chase.pivot && !cop.on) chase.at.applyQuaternion(qI1.setFromUnitVectors(chase.n, tB)); chase.n.copy(tB);   // a body high above the curve swings along with it
      if (swap) mixer.v.copy(chase.pivot ? midVel : rootVel).sub(tA.set(cop.on ? 0 : num(st.vel.x, 0), cop.on ? 0 : num(st.vel.y, 0), num(st.vel.z, 0)).multiplyScalar(pace)).clampLength(0, PULL);
      const carry = smooth(mixer.k); mixer.glide = mixer.k ? mixer.T * (1 - mixer.k) * mixer.k * mixer.k : 0;
      // Around the tube in a small bow: onto the coping the feet come up first, then across; off it first in over the pipe, then down.
      const early = smooth((mixer.k - .45) / .55) - carry, bow = side * (bail ? 1.3 : .4) * mixer.k * (1 - mixer.k);
      const bring = (p, from, foot) => { p.addScaledVector(from, carry).addScaledVector(mixer.v, mixer.glide); p.x -= bow; if (cop.on) { if (foot && from.y < 0) p.y += from.y * early; } else if (from.x * side > 0) p.x += from.x * early; return p; }; qBody.identity().slerp(mixer.q, carry).multiply(qBase); if (!carry) qBody.copy(qBase); if (Math.abs(num(pose.turn, 0)) > .002) qBody.multiply(qI1.setFromAxisAngle(Y_, pose.turn));
      if (leaning) { qBody.premultiply(qI1.setFromAxisAngle(Z_, swing.g * swing.el.v)).multiply(qI1.setFromAxisAngle(Y_, swing.sg * (swing.al0 ? -1 : 1) * Math.abs(swing.al.v - swing.al0))); }
      else if (swinging) {
        const k = 1 - smooth(swing.t / .16), end = falling ? smooth((swing.o - .45) / .4) : 0; if (!falling || !swing.up) paramQ(swing.el.v, swing.al.v, qBody);
        if (swing.phase === 'in' && k > 0) qBody.premultiply(qI1.identity().slerp(swing.res, k));
        if (falling) {   // laid onto the wall where the body is, not where the sim is
          if (swing.up) {   // from standing up on the coping into the fall line, with what is left of the way along it
            const v = -swing.g * Math.max(3, Math.abs(num(st.u, 0))); tB.set(swing.n.y * v, -swing.n.x * v, num(st.vz, 0)).multiplyScalar(st.fakie ? -1 : 1).normalize();
            qTurn.setFromRotationMatrix(basis.makeBasis(tC.crossVectors(swing.n, tB), swing.n, tB)); const far = 2 * Math.acos(Math.min(1, Math.abs(swing.from.dot(qTurn)))); if (swing.o <= dt * 1.01) swing.T = clamp(far / (290 * DEG), TIP_T + .04, .5); qBody.copy(swing.from).slerp(qTurn, 1 - fadeOut(1, 0, swing.T, swing.o));
            const lie = MIDDLE * (tA.copy(Y_).applyQuaternion(qBody).dot(swing.n) - 1), was = MIDDLE * (tA.copy(Y_).applyQuaternion(swing.from).x * -swing.g - 1);   // around the skates, which stay on the coping until the body is past it
            swing.now.copy(swing.at).addScaledVector(swing.n, MIDDLE + lie + fadeOut(swing.off.x - was, swing.offV.x, .3, swing.o));
          } else qBody.premultiply(qI1.setFromUnitVectors(tA.set(-swing.g, 0, 0), swing.n));
          swing.end = end; ride(rootPos.x, rootPos.y); if (end) qBody.slerp(qTurn.setFromUnitVectors(tA.set(SD.x, SD.y, 0), swing.n).multiply(qBase), end);
        }
      }
      rider.quaternion.copy(qBody); qInv.copy(qBody).invert();
      // Limbs follow on critically damped springs: they start soft, arrive soft and never overshoot. In the air and on the coping they take their time, the legs on the ramp answer at once.
      soft = air || cop.on ? 1 : Math.max(0, soft - dt / .25);
      for (const k of PK) {
        poseWas[k] = num(pose[k], w[k]); const rate = swinging && !cop.on ? 26 : swinging || leaning ? (k[0] === 'l' || k[0] === 'r' ? 30 : 42) : show.stage && !air && !cop.on ? 13 : rise.on && !bail ? 17 : k === 'hip' ? (air ? 26 : cop.on ? 24 : 60) : lerp(k[0] === 'l' || k[0] === 'r' ? 28 : 32, 18, soft), q = 2 * rate;
        if (snap || pose[k] === undefined) { pose[k] = w[k]; poseV[k] = 0; continue; }
        const off = pose[k] - w[k], j = poseV[k] + q * off, e = Math.exp(-q * dt); pose[k] = w[k] + (off + j * dt) * e; poseV[k] = (poseV[k] - q * j * dt) * e;
      }
      // the knees give a little right before the lip lets go of the body
      let load = 0;
      if (st.mode === 'ground' && st.phase !== 'ready' && num(st.s, 0) * num(st.u, 0) > 0) { const v = Math.abs(num(st.u, 0)), left = S_LIP - Math.abs(num(st.s, 0)); if (v * v - 2 * GRAV * left > 1.5) load = .09 * smooth(1 - left / v / pace / .14); }
      else if (st.mode === 'lip') load = .08 * smooth((num(st.lip && st.lip.progress, 0) - .74) / .2);
      const sub = steps(dt), h = dt / sub;
      for (let i = 0; i < sub; i++) { squashV += ((load - squash) * 300 - squashV * 24) * h; squash += squashV * h; }
      const P = pose; let hipY = Math.max(.52, P.hip - squash);
      // cloth lags the body: follow local airflow
      lv.applyQuaternion(qInv); flut += dt * (6 + speed * 3.4);
      const flow = clamp(lv.z * pace * .12, -.5, 1.25), whirl = air ? num(st.yawRate, 0) * pace : 0, lift = clamp(-lv.y * pace * .16 + Math.abs(whirl) * .05, -.3, 1.5);
      const spring = (k, target, stiff, dampK) => { for (let i = 0; i < sub; i++) { cloth['v' + k] += ((target - cloth[k]) * stiff - cloth['v' + k] * dampK) * h; cloth[k] += cloth['v' + k] * h; } if (snap) { cloth[k] = target; cloth['v' + k] = 0; } return cloth[k]; };
      const tailA = spring('tail', P.pitch * .35 + .22 + Math.max(0, flow) + Math.max(0, lift), 150, 12) + Math.sin(flut) * .18 * Math.min(1, speed / 4);
      const ponyA = B.pony ? spring('pony', .45 + flow + lift, 100, 9) + Math.sin(flut * .8) * .2 : 0;
      sway = spring('sway', clamp(-whirl * .045, -.4, .4), 90, 9);   // hair and hem trail a turn and swing on when it stops
      const spread = (air && tuck < .5) || bail || grind;
      const state = [w.hold0 ? 'grab' : spread || st.grab ? 'open' : 'curl', w.hold ? 'grab' : spread ? 'open' : 'curl'];
      for (let i = 0; i < 2; i++) if (cop.on && cop.plant[i]) state[i] = 'curl'; if (leaning) state[swing.arm] = 'open';
      if (!ready && !air && !bail && !grind && leg < .3) state[0] = state[1] = 'fist';
      if (joy > 0 || ready && !B.female) state[1] = 'fist';
      if (show.stage && !air && !grind) for (let i = 0; i < 2; i++) state[i] = show.hands[i]; else if (settled > .5) state[0] = state[1] = 'curl';
      const HANDS = ['fist', 'curl', 'open', 'grab'];
      for (let i = 0; i < 2; i++) for (const k of HANDS) B[k][i].visible = state[i] === k;
      faceMat.uniforms.uMap.value = B.faces[(press.print.uEdge.value < .74 ? 'far ' : '') + (show.stage && show.face && !fall.k ? show.face : bail || rise.on && rise.v < 1.5 ? 'pain' : rise.on ? 'focus' : st.mode === 'lip' ? (cop.trick === 'toestall' ? 'cool' : 'focus') : fall.k ? 'pain' : air ? (st.legTrick === 'zen' ? 'cool' : st.grab || tuck < .5 ? 'grin' : 'focus') : grind ? 'grin' : !ready && leg < .45 ? 'focus' : 'cool')];
      const r = lv.z * pace * dt / WHEEL; wheel = (wheel + (cop.on ? 0 : air ? speed * dt * 5 : r)) % 6.2832;

      const now = onDeck ? 'deck' : cop.on ? 'coping' : (st.mode === 'ground' && !(falling && swing.o < TIP_T - .06) || bail && rise.v > 0) && deck.off.lengthSq() < .01 ? 'ramp' : null;
      if (snap) grip01 = now ? 1 : 0; else if (swap && !now) grip01 = 0; else if (now && now !== kind) grip01 = cop.on || swap ? 1 : 0; else grip01 = clamp(grip01 + (now ? dt / (falling ? .10 : .05) : -dt / .05), 0, 1);
      if (now) kind = now;
      hop.multiplyScalar(snap ? 0 : Math.exp(-dt / .035)); if (arc) { ride(rootPos.x, rootPos.y); hop.set(SD.x, SD.y, 0).multiplyScalar(arc * (pv180.kind === 'kickturn' ? .07 : .12)); }

      function solve() {
        rider.position.copy(rootPos).add(deck.off).add(hop).add(fall.off); rider.position.x -= side * lead.x;
        if (cop.on) rider.position.set(cop.g * COPE, H, rootPos.z);
        if (swing.phase === 'in') {   // the shoulder stands on its circle around the wrist, everything else follows
          eul.set(P.pitch, P.twist, P.roll); qT.setFromEuler(eul); tB.set((swing.arm ? -1 : 1) * (B.female ? .163 : .197), SH - .04, 0).applyQuaternion(qT); tB.x += -lean * .05; tB.y += hipY + .04; tB.z += P.hipZ; tB.multiplyScalar(SCALE).applyQuaternion(qBody);
          const a = swing.ph.v, d = swing.len.v; rider.position.copy(swing.W).sub(tB); rider.position.x -= swing.g * Math.cos(a) * d; rider.position.y += Math.sin(a) * d; rider.position.z += swing.dz.v;
        } else if (falling) rider.position.copy(swing.now).addScaledVector(tA.copy(Y_).applyQuaternion(qBody), -MIDDLE).lerp(swing.at, swing.end);
        if (carry && !swinging) {
          rider.position.addScaledVector(tA.copy(Y_).applyQuaternion(qBase), chase.pivot);
          if (mixer.fresh) { mixer.root.copy(chase.at).add(rootPos).sub(rider.position); mixer.T = bail ? DOWN : clamp(1.7 * mixer.root.length() / PULL, mixer.T, .6); }
          bring(rider.position, mixer.root).addScaledVector(tA.copy(Y_).applyQuaternion(qBody), -chase.pivot);
        }
        if (chase.on) {
          tB.copy(Y_).applyQuaternion(qBody).multiplyScalar(chase.pivot); tA.copy(rider.position).add(tB).sub(rootPos).sub(chase.at); const far = tA.length(), most = Math.max(0, (PULL + rush) * dt - tC.subVectors(push, pushWas).length());   // what the clearance takes counts as well
          if (far > most) { rider.position.copy(rootPos).add(chase.at).addScaledVector(tA, most / far).sub(tB); late = true; } else late = false;
        }
        rider.position.add(push); rider.updateMatrix(); rider.matrixWorld.copy(rider.matrix);
        hipJ.set(P.hipX - lean * .05, hipY, P.hipZ);
        const held = grip01; for (let i = 0; i < 2; i++) {   // skates first: free pose, blended onto the ground, then lifted clear of coping and walls
          const s = i ? -1 : 1, f = feet[i], grip01 = held * (1 - down[i]);
          qF.setFromEuler(eul.set(P.foot + (air ? .05 + s * .12 : 0) - (i ? P.az1 : P.az0) * 1.6, s * (air ? .12 : .03), s * P.splay));
          if (grip01 > 0) cop.on ? fitCoping(f, i) : fitFoot(f, i);
          if (grip01 < 1) {
            tA.set(0, -ANK, 0).applyQuaternion(qF); tA.x += s * P.wide; tA.y += ANK + P.ay + (i ? P.ay1 : P.ay0); tA.z += s * P.stag + P.az + (i ? P.az1 : P.az0);
            tA.multiplyScalar(SCALE).applyQuaternion(qBody).add(rider.position); qF.premultiply(qBody);
            if (grip01 > 0) { f.at.lerp(tA, 1 - grip01); f.q.slerp(qF, 1 - grip01); } else { f.at.copy(tA); f.q.copy(qF); }
          }
          if (swinging) {   // the skates keep their place on the body and go on from there
            if (mixer.fresh) { mixer.foot[i].copy(f.at).sub(rider.position).applyQuaternion(qInv).multiplyScalar(-1).add(swing.feet[i]); mixer.fq[i].copy(qInv).multiply(f.q).invert().premultiply(swing.fq[i]); }
            if (carry) { f.at.add(tA.copy(mixer.foot[i]).applyQuaternion(qBody).multiplyScalar(carry)); qI1.copy(qInv).multiply(f.q); f.q.identity().slerp(mixer.fq[i], carry).multiply(qI1).premultiply(qBody); }
          } else if (mixer.fresh) { mixer.foot[i].subVectors(footWas[i], f.at); mixer.fq[i].copy(footQ[i]).multiply(qI1.copy(f.q).invert()); }
          if (carry && !swinging) { bring(f.at, mixer.foot[i], true); f.q.premultiply(qI1.identity().slerp(mixer.fq[i], carry)); }
          axes(f); f.raise.set(0, 0, 0); if (falling && grip01 < 1) f.at.addScaledVector(f.kept, 1 - grip01);   // stay on the side of the tube the skate was on
          for (let k = 0; k < 12; k++) { hit.d = 0; footHit(f, i, 0, 0); if (hit.d > -1e-4) break; tA.set(-hit.x * hit.d, -hit.y * hit.d, 0); f.at.add(tA); f.raise.add(tA); }
          toBody(local(f, 0, ANK, 0, ankles[i]));
        }
        mixer.fresh = false;
        for (let k = 0; k < 4; k++) {   // the pelvis gives way before a leg is overstretched
          const i = k & 1, s = i ? -1 : 1; tA.set(hipJ.x + s * .088, hipJ.y - .02, hipJ.z).sub(ankles[i]); const d = tA.length(), over = d - (L1 + L2) * .996; if (over > 0) hipJ.addScaledVector(tA, -over / d);
        }
        B.hips.position.copy(hipJ); B.hips.rotation.set(P.pitch * .4, P.twist * .3, P.roll * .5);
        eul.set(P.pitch, P.twist, P.roll); B.torso.position.set(hipJ.x, hipJ.y + .04, hipJ.z); B.torso.quaternion.setFromEuler(eul);
        const tq = B.torso.quaternion;
        neck.set(0, .6, .02).applyQuaternion(tq).add(B.torso.position);
        B.head.position.copy(neck); B.head.quaternion.copy(tq).multiply(qT.setFromEuler(eul.set(P.headP, P.headY, 0, 'YXZ')));
        eul.order = 'XYZ';
        B.tail.position.set(0, .03, -.075).applyQuaternion(tq).add(B.torso.position); B.tail.quaternion.setFromAxisAngle(X_, tailA).multiply(qT.setFromAxisAngle(Z_, sway * .35));
        if (B.pony) { B.pony.position.set(0, .175, -.195).applyQuaternion(B.head.quaternion).add(neck); B.pony.quaternion.setFromAxisAngle(Z_, sway).multiply(qT.setFromAxisAngle(X_, ponyA)); }
        for (let i = 0; i < 2; i++) {
          const s = i ? -1 : 1, an = ankles[i], f = feet[i];
          joint.set(hipJ.x + s * .088, hipJ.y - .02, hipJ.z);
          const bent = P.pole * (rise.on ? down[i] : 1); pole.set(s * (.12 + (i ? P.kn1 : P.kn)), -.75 * bent, 1); ik(joint, an, L1, L2, pole, tC);
          setBone(B.thigh[i], joint, tC, Z_); setBone(B.shin[i], tC, an, tB.set(0, -bent, 1 - .7 * bent));
          const sk = B.skate[i]; sk.quaternion.copy(qInv).multiply(f.q);
          sk.position.set(0, -ANK, 0).applyQuaternion(sk.quaternion).add(an); f.at.copy(sk.position).multiplyScalar(SCALE).applyQuaternion(qBody).add(rider.position);
          for (const a of B.ax) if (a.userData.i === i) {
            a.position.set(0, WR, a.userData.z).applyQuaternion(sk.quaternion).add(sk.position);
            a.quaternion.copy(sk.quaternion).multiply(qT.setFromAxisAngle(X_, wheel));
          }
          const sh = shoulders[i].set(s * (B.female ? .163 : .197), SH - .04, 0).applyQuaternion(tq).add(B.torso.position);
          const pinned = i === swing.arm ? swing.pin : swing.pin2, pin = pinned > 0, goal = hands[i]; i ? goal.set(P.rx, P.ry, P.rz) : goal.set(P.lx, P.ly, P.lz);
          if (!pin && !ready && !bail && !cop.on) goal.y += (hipY - P.hip) * .6;
          if (pin) goal.lerp(toBody(tG.copy(i === swing.arm ? swing.W : swing.W2)), pinned);   // the wrist over the palm on top of the tube
          const hold = pin ? 0 : i ? P.hold : P.hold0, arm = B.arms[i], brace = bail && i ? Math.min(1, bailT * 6) * (1 - fall.k) * (1 - settled) : 0;
          for (let n = 0; n < 5; n++) {   // a hand that would reach into the ramp slides along it instead; the bracing hand is laid onto it
            const ha = tA.copy(goal); pole.set(s * .7, -.5, -.8); grip.set(s * P.gx, P.gy, P.gz); if (pin) { grip.lerp(tG.set(-swing.g, 0, 0).applyQuaternion(qInv), pinned); pole.set(swing.g, 0, 0).multiplyScalar(.6).addScaledVector(CAMZ, .5).applyQuaternion(qInv); }
            ik(sh, ha, A1, A2 + .006 * pinned, pole, tC);   // the hand sits a touch past the wrist
            if (hold > .02) {   // wrap the hand around the outside of the boot: fingertips meet the grip point, wrist stays straight
              const free = tG.copy(ha), at = tH.set(s * .088, .134, .015).applyQuaternion(sk.quaternion).add(sk.position), reach = .134 * B.grab[i].scale.x / 1.28;
              for (let k = 0; k < 4; k++) { ha.sub(tC).normalize().multiplyScalar(-reach).add(at); ha.lerp(free, 1 - hold); ik(sh, ha, A1, A2, pole, tC); }
              grip.lerp(tH.set(-s, -.12, 0).applyQuaternion(sk.quaternion), hold);
            }
            setBone(B.up[i], sh, tC, Z_); setBone(B.fore[i], tC, ha, grip);
            const flex = clamp(P.flex * (1 - hold), -.5, .6), palm = B[state[i]][i]; for (const k of HANDS) B[k][i].rotation.set(flex, 0, 0);
            if (pin) {   // palm down, fingers over the far side of the tube, whatever the forearm does
              bE.set(-swing.g, 0, 0).applyQuaternion(qInv); bD.copy(Y_).applyQuaternion(qInv); mB.makeBasis(bC.crossVectors(bE, bD.negate()), bE, bD); palm.quaternion.slerp(qI1.copy(B.fore[i].quaternion).invert().multiply(qF.setFromRotationMatrix(mB)), pinned);
            }
            place(B.fore[i], rider); place(palm, B.fore[i]);
            hit.d = brace ? 1 : 0; boneHit(arm[0], 0, 0); boneHit(arm[1 + HANDS.indexOf(state[i])], 0, 0);
            const k = hit.d < 0 ? 1 : brace; if (Math.abs(hit.d) < 1e-3 || hold > .02 || hit.d === 1) break;
            goal.copy(ha).add(tB.set(-hit.x, -hit.y, 0).applyQuaternion(qInv).multiplyScalar(hit.d * k / SCALE));
          }
        }
        for (const b of B.core) place(b.mesh, rider);
        for (const b of B.knees) place(b.mesh, rider);
      }
      // Root clearance: relax the old offset, then project the whole body out of whatever it still touches. Never lags a contact.
      const keep = snap ? 0 : Math.exp(-dt / (bail || rise.on ? .15 : .06)); tA.copy(feet[0].raise).add(feet[1].raise).multiplyScalar(snap ? 0 : .5 * (1 - keep)); push.multiplyScalar(bail && !over ? keep : Math.max(keep, 1 - 2.4 * dt / Math.max(1e-6, push.length()))).add(tA);
      const landed = fall.kind === 'tumble' ? smooth((fall.t / DOWN - .5) / .5) : 1, slide = bail ? Math.min(1, bailT * 4) * (over ? 1 - fall.k : landed) : rise.on ? down[1] : 0;
      const reach = () => { hit.d = .55; for (const b of B.core) boneHit(b, 0, 0); for (const b of B.knees) boneHit(b, 0, 0); for (let i = 0; i < 2; i++) footHit(feet[i], i, 0, 0); };
      if (!fall.kind) gap = 0;
      const settle = () => { for (let pass = 0, last = swinging ? 15 : bail || carry ? 11 : 4; pass <= last; pass++) {
        solve(); let ox = 0, oy = 0;
        if (!pass && fall.kind === 'tumble' && (over || landed < 1)) { reach(); if (hit.d < .55) { const d = Math.max(0, hit.d), away = Math.max((1 - d / .55) * (1 - landed) * PULL * dt, gap - hit.d - Math.sqrt(2 * 140 * d) * dt); ox = hit.x * away; oy = hit.y * away; } }   // a falling body keeps off the ramp before it touches it, and brakes in time when the two close in on each other
        if (slide && !pass) { hit.d = 1; for (const b of B.knees) boneHit(b, 0, 0); if (hit.d < 1) { const pull = Math.min(hit.d * slide, late ? 0 : (2.2 + rush) * dt); ox = -hit.x * pull; oy = -hit.y * pull; } }   // knee pads glide on the surface
        for (let k = 0; k < 8; k++) {
          hit.d = 0; for (const b of B.core) boneHit(b, ox, oy); for (const b of B.knees) boneHit(b, ox, oy);
          for (let i = 0; i < 2; i++) { boneHit(B.arms[i][0], ox, oy); boneHit(B.arms[i][1 + HANDS.indexOf(state[i])], ox, oy); footHit(feet[i], i, ox, oy); }
          if (hit.d > -1e-4) break; ox -= hit.x * hit.d; oy -= hit.y * hit.d;
        }
        const far = Math.hypot(ox, oy); if (far < 5e-4) break;
        if (swinging && pass > 7 && pass < last) { ox *= .5; oy *= .5; }   // at the corner of the tube two answers can take turns: meet in the middle
        push.x += ox; push.y += oy; if (pass === last) { rider.position.x += ox; rider.position.y += oy; }
      } };
      if (!bail || !chase.on || snap || !(dt > 0)) settle();
      else {   // a fall never needs more room than it can get in this frame: otherwise turn and limbs go only part of the way and catch up later
        qTo.copy(qBody); pushTo.copy(push); for (const k of PK) poseTo[k] = pose[k];
        const most = Math.min(1, SWING * dt / Math.max(1e-4, 2 * Math.acos(Math.min(1, Math.abs(qWas.dot(qTo))))));
        let best = 1, least = 1e9;
        for (const part of [1, .5, .25, .12, 0, -1]) {   // -1: nothing was calm enough, take the calmest
          const k = part < 0 ? best : part;
          if (k * most < 1) { qBody.copy(qWas).slerp(qTo, k * most); rider.quaternion.copy(qBody); qInv.copy(qBody).invert(); }
          if (part < 1) { push.copy(pushTo); for (const n of PK) pose[n] = lerp(poseWas[n], poseTo[n], k); hipY = Math.max(.52, P.hip - squash); }
          settle();
          const at = tC.copy(Y_).applyQuaternion(qBody).multiplyScalar(chase.pivot).add(rider.position);   // calm against the sim's path, or in space while that path swings onto the ramp
          const step = Math.min(tB.copy(at).sub(centre).addScaledVector(drift, -dt).length(), at.sub(rootPos).sub(chase.at).sub(pushWas).length());
          if (step < least) { least = step; best = k; }
          if (part < 0 || step <= (STEP + rush) * dt) { if (k < 1) for (const n of PK) poseV[n] *= k; break; }
        }
        if (fall.kind) { reach(); gap = hit.d; }
        hit.d = 1; for (const b of B.knees) boneHit(b, 0, 0); kneel = hit.d; reach(); lowest = hit.d;
      }
      if (num(st.time, 0) !== clock && dt > 0) { midVel.copy(midWas); midWas.copy(rider.position).sub(push).addScaledVector(tA.copy(Y_).applyQuaternion(qBody), MIDDLE); if (snap) { midVel.set(0, 0, 0); rootVel.copy(midVel); } else { midVel.subVectors(midWas, midVel).divideScalar(dt); rootVel.copy(rider.position).sub(rootWas).divideScalar(dt); } clock = num(st.time, 0); } if (dt > 0) { tC.copy(Y_).applyQuaternion(qBody).multiplyScalar(MIDDLE).add(rider.position); if (snap) drift.set(0, 0, 0); else drift.subVectors(tC, centre).divideScalar(dt); centre.copy(tC); } ride(rootPos.x, rootPos.y);
      for (let i = 0; i < 2; i++) { tC.copy(shoulders[i]).multiplyScalar(SCALE).applyQuaternion(qBody).add(rider.position); if (dt > 0) { if (snap) swing.shV[i].set(0, 0, 0); else swing.shV[i].subVectors(tC, swing.sh[i]).divideScalar(dt); } swing.sh[i].copy(tC); swing.feet[i].copy(feet[i].at).sub(rider.position).applyQuaternion(qInv); swing.fq[i].copy(qInv).multiply(feet[i].q); }
      if (falling) for (const f of feet) f.kept.multiplyScalar(1 - grip01).add(f.raise).multiplyScalar(Math.exp(-dt / .05)); else for (const f of feet) f.kept.set(0, 0, 0);
      rootWas.copy(rider.position); baseWas.copy(rootPos); pushWas.copy(push); qWas.copy(qBody); if (!cop.on && !bail && !mixer.k && !fall.kind && !late) chase.on = false; for (let i = 0; i < 2; i++) { footWas[i].copy(feet[i].at); footQ[i].copy(feet[i].q); }
    }

    // ───────── shadow decal, bent to the transition
    const BEND = `
      vec4 bent(mat4 m, vec3 p){ // column 1 length = curvature factor, column 0 = ramp tangent
        float lx = p.x * length(m[0].xyz), k = length(m[1].xyz);
        return vec4(m[3].xyz + m[0].xyz * p.x + m[2].xyz * p.z + m[1].xyz / k * (lx * lx / 8. * k + .025), 1.);
      }`;
    const shadow = add((() => { const g = new THREE.CircleGeometry(1, 40); g.rotateX(-Math.PI / 2); return g; })(), press.decal(
      BEND + 'out vec2 vP; out float vCut; void main(){ vP = position.xz; vec4 w = bent(modelMatrix, position); vCut = abs(normalize(modelMatrix[1].xyz).y) < .9 ? w.y - 4.46 : -1.; gl_Position = projectionMatrix * viewMatrix * w; }', `
      uniform float uA, uDpr; in vec2 vP; in float vCut;   // the spot below the skater: a solid core that dissolves into strokes
      vec4 ink(){ if (vCut > 0.) discard; float r = length(vP), y = vP.y * 9., l = abs(fract(y) - .5), a = smoothstep(.50 * (1. - (r - .55) / .45) + .02, .50 * (1. - (r - .55) / .45) - .06, l); if (r < .55) a = 1.; return vec4(.10, .05, .22, uA * a); }`,
      { uA: { value: .8 } }, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 1);
    shadow.frustumCulled = false; shadow.matrixAutoUpdate = false;
    function decalMatrix(out, p, z, sx, sz) {
      // tangent = normal rotated by -90° in the x/y plane
      out.set(p.ny * sx, p.nx * Math.max(.01, p.k * R), 0, p.x, -p.nx * sx, p.ny * Math.max(.01, p.k * R), 0, p.y, 0, 0, sz, z, 0, 0, 0, 1); return out;
    }
    function surfaceAt(st) {
      if (st.phase === 'ready') return { x: rider.position.x, y: H, nx: 0, ny: 1, k: 0 };
      if (st.mode === 'air') return surfaceBelow(clamp(st.pos.x, -6.85, 6.85));   // stays on the landing wall
      if (Math.abs(st.pos.x) > COPE + .02 || st.mode === 'grind' || st.mode === 'lip') return { x: st.pos.x, y: st.pos.y, nx: 0, ny: 1, k: 0 };
      return rampPoint(num(st.s, 0));
    }

    // ───────── painted pump zone: a soft lime band on the current transition, bent in the vertex shader
    const cueBand = add((() => { const g = new THREE.PlaneGeometry(1, 1, 16, 1); g.translate(.5, 0, 0); return g; })(), press.decal(
      'uniform vec3 uBand; uniform float uZ; out vec2 vP; void main(){ vP = vec2(position.x, position.y * 2.); float a = mix(uBand.x, uBand.y, position.x), r = 3.985; gl_Position = projectionMatrix * viewMatrix * vec4(uBand.z * (3. + r * sin(a)), 4. - r * cos(a), uZ + position.y * 4.4, 1.); }', `
      uniform float uOn; uniform vec3 uLime; in vec2 vP;
      vec4 ink(){ float e = min(vP.x, 1. - vP.x) * 2.; return vec4(uLime, .72 * uOn * smoothstep(1., .45, abs(vP.y)) * smoothstep(0., .5, e)); }`,
      { uBand: { value: V(0, 0, 1) }, uZ: { value: 0 }, uOn: { value: 0 }, uLime: { value: col(C.lime) } }, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 1);   // uBand = arc angles from / to, wall
    cueBand.frustumCulled = false; cueBand.visible = false;
    let cueSide = '';
    function paintCue(st) {
      const z = st.cue && st.cue.zone, going = num(st.u, 0) < 0 ? -1 : 1, s = num(st.s, 0), u = cueBand.material.uniforms, b = u.uBand.value;
      const wall = Math.abs(s) > .3 ? Math.sign(s) : going, up = wall === going, arc = f => (up ? f : 1 - f) * Math.PI / 2, side = wall + '|' + up;
      const want = !!z && st.mode === 'ground' && st.phase !== 'ready', on = want && (side === cueSide || u.uOn.value === 0);   // the old band leaves before the next one appears
      if (on) {
        const k = u.uOn.value === 0 ? 1 : ease(6, frameDt), z0 = num(st.pos.z, 0); cueSide = side;
        b.set(lerp(b.x, arc(num(z[0], 0)), k), lerp(b.y, arc(num(z[1], 0)), k), wall); u.uZ.value = lerp(u.uZ.value, z0, k);
      }
      u.uOn.value = clamp(u.uOn.value + (on ? frameDt : -frameDt) / .22, 0, 1); cueBand.visible = u.uOn.value > 0;
    }

    // ───────── wheel ribbons
    const TRAIL_T = .55, TN = low ? 36 : 72, trails = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), p = new Float32Array(TN * 6), c = new Float32Array(TN * 8), e = new Float32Array(TN * 2), ix = [];
      for (let i = 0; i < TN; i++) { e[i * 2] = -1; e[i * 2 + 1] = 1; }
      g.setAttribute('edge', new THREE.BufferAttribute(e, 1));
      for (let i = 0; i < TN - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('tint', new THREE.BufferAttribute(c, 4).setUsage(THREE.DynamicDrawUsage)); g.setIndex(ix);
      const m = add(g, press.decal('in vec4 tint; in float edge; out vec4 vT; out float vSide; void main(){ vT = tint; vSide = edge; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
        'in vec4 vT; in float vSide; vec4 ink(){ if (vT.a < .02) discard; float e = abs(vSide); return vec4(mix(vT.rgb, vec3(.055, .04, .11), smoothstep(.62, .74, e)), min(1., vT.a * 1.8) * smoothstep(1., .9, e)); }', {}, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 2);
      m.frustumCulled = false; return { g, p, c, pts: [] };
    });
    const cCy = col(C.cyan), cLi = col(C.lime), cT = col(0);
    function updateTrails(st, dt) {
      const live = st.phase !== 'ready' && st.mode === 'ground' && !(st.pivot && st.pivot.active), hype = clamp(num(st.hype, 0), 0, 1);
      trails.forEach((tr, i) => {
        if (tr.mode !== st.mode) { tr.cut = true; tr.mode = st.mode; tr.wait = .2; }   // ramp and coping are separate strokes; none while the feet swing back onto the ramp
        tr.wait = Math.max(0, num(tr.wait, 0) - dt); const on = live && !tr.wait;
        if (!on) tr.cut = true;
        for (const q of tr.pts) q.t += dt;
        while (tr.pts.length && tr.pts[tr.pts.length - 1].t > TRAIL_T) tr.pts.pop();
        if (on && num(st.speed, 0) > .8) {
          const f = feet[i]; axes(f); tA.copy(f.at).addScaledVector(f.y, .012); tB.copy(f.x); if (tr.pts[0] && tr.pts[0].side.dot(tB) < 0) tB.negate();
          if (tr.pts[0] && tr.pts[0].pos.distanceToSquared(tA) > .36) tr.cut = true;
          if (tr.cut) { if (tr.pts[0]) tr.pts.unshift({ pos: tr.pts[0].pos.clone(), side: tr.pts[0].side.clone(), t: 0, off: true }); tr.pts.unshift({ pos: tA.clone(), side: tB.clone(), t: 0, off: true }); tr.cut = false; }   // new contact: never bridge the gap
          const h = tr.pts[0];
          if (!h || h.pos.distanceToSquared(tA) > .03) { tr.pts.unshift({ pos: tA.clone(), side: tB.clone(), t: 0 }); while (tr.pts.length > TN) tr.pts.pop(); }
          else { h.pos.copy(tA); h.t = 0; }
        }
        cT.copy(cCy).lerp(cLi, hype);
        const wd = .11 + .07 * hype, n = tr.pts.length;
        for (let k = 0; k < TN; k++) {
          const q = tr.pts[Math.min(k, n - 1)], a = q && !q.off ? 1 - q.t / TRAIL_T : 0, o = k * 6, c = k * 8;
          if (q) for (let j = 0; j < 2; j++) { const s = (j ? 1 : -1) * wd * a; tr.p[o + j * 3] = q.pos.x + q.side.x * s; tr.p[o + j * 3 + 1] = q.pos.y + q.side.y * s; tr.p[o + j * 3 + 2] = q.pos.z + q.side.z * s; }
          for (let j = 0; j < 2; j++) { tr.c[c + j * 4] = cT.r; tr.c[c + j * 4 + 1] = cT.g; tr.c[c + j * 4 + 2] = cT.b; tr.c[c + j * 4 + 3] = k < n ? a : 0; }
        }
        tr.g.attributes.position.needsUpdate = tr.g.attributes.tint.needsUpdate = true;
      });
    }

    // ───────── particles + rings
    const PN = low ? 90 : 190, parts = Array.from({ length: PN }, () => ({ life: 0 })); let pi = 0;
    const pMesh = new THREE.InstancedMesh(merge([part(new THREE.OctahedronGeometry(1, 0), 0xffffff)]), press.material({ vc: 1, flat: true, id: 1700 }), PN);
    pMesh.frustumCulled = false; for (let i = 0; i < PN; i++) pMesh.setColorAt(i, cCy); scene.add(pMesh);
    // Dust shares the pool: round puffs that face the camera, grow, and are eaten away to a crescent.
    const dMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), press.decal(
      'out vec2 vP; out vec3 vC; out float vAge, vSeed; void main(){ vP = position.xy; vC = instanceColor; vAge = length(instanceMatrix[1].xyz); vSeed = float(gl_InstanceID % 13); vec4 c = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); c.xy += position.xy * length(instanceMatrix[0].xyz); gl_Position = projectionMatrix * c; }',
      `in vec2 vP; in vec3 vC; in float vAge, vSeed;
      float puff(vec2 p){ return max(.60 - length(p - vec2(0., .12)), max(.44 - length(p - vec2(-.50, -.16)), .46 - length(p - vec2(.48, -.12)))); }   // three round lobes
      vec4 ink(){
        vec2 p = vP; p.x *= mod(vSeed, 2.) < 1. ? 1. : -1.; float aa = fwidth(vP.x), e = puff(p), lit = puff(p - vec2(-.10, .13));
        vec3 c = mix(vC * vec3(.84, .72, .74), vC, smoothstep(0., aa, lit));
        return vec4(mix(mix(${glsl(C.ink)}, vC, .38), c, smoothstep(aa * .5, aa * 1.5, e)), smoothstep(0., aa, e) * .9 * (1. - vAge * vAge)); }`, {}), PN);
    dMesh.frustumCulled = false; dMesh.visible = false; dMesh.renderOrder = 4; for (let i = 0; i < PN; i++) dMesh.setColorAt(i, cCy); scene.add(dMesh);
    const RN = 10, rings = Array.from({ length: RN }, () => ({ t: 1, dur: 1 })); let ri = 0;
    const ringGeo = new THREE.RingGeometry(.78, 1, 56, 1); ringGeo.rotateX(-Math.PI / 2);
    const rMesh = new THREE.InstancedMesh(ringGeo, press.decal(
      BEND + 'out vec3 vC; out float vR; in float fade; out float vF, vCut; void main(){ vC = instanceColor; vF = fade; vR = length(position.xz); vec4 w = bent(instanceMatrix, position); vCut = abs(normalize(instanceMatrix[1].xyz).y) < .9 ? w.y - 4.46 : -1.; gl_Position = projectionMatrix * viewMatrix * w; }',
      'in vec3 vC; in float vR, vF, vCut; vec4 ink(){ if (vCut > 0.) discard; float e = smoothstep(.78, .80, vR) * smoothstep(1., .98, vR), k = smoothstep(.84, .85, vR) * smoothstep(.95, .94, vR); return vec4(mix(vec3(.055, .04, .11), vC, k), e * smoothstep(0., .2, vF) * smoothstep(1., .5, vF)); }',
      {}, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), RN);
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(RN), 1); ringGeo.setAttribute('fade', fade);
    for (let i = 0; i < RN; i++) rMesh.setColorAt(i, cCy); rMesh.frustumCulled = false; rMesh.renderOrder = 3; scene.add(rMesh);
    const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0), mT = new THREE.Matrix4(), qI = new THREE.Quaternion();
    function emit(x, y, z, vx, vy, vz, size, life, c, grav, long, drag, puff) {
      const i = pi = (pi + 1) % PN; Object.assign(parts[i], { x, y, z, vx, vy, vz, size, life, max: life, grav, long, drag: drag || (long ? .6 : 3.2), puff: !!puff }); pMesh.setColorAt(i, cT.set(c)); dMesh.setColorAt(i, cT); dMesh.instanceColor.needsUpdate = true; pMesh.instanceColor.needsUpdate = true;
    }
    function ring(p, z, size, dur, c) { const i = ri = (ri + 1) % RN; rings[i] = { p, z, size, dur, t: 0 }; rMesh.setColorAt(i, cT.set(c)); rMesh.instanceColor.needsUpdate = true; }
    const rr = a => (Math.random() - .5) * 2 * a;
    function burst(st, n, power, colors, grav, life, size, long, puff) {
      const p = surfaceAt(st), z = st.pos.z; if (low) n = Math.ceil(n / 2);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, o = power * (.4 + Math.random() * .7), up = power * (.25 + Math.random() * .55);
        emit(p.x + p.nx * .06, p.y + p.ny * .06, z, p.ny * Math.cos(a) * o + p.nx * up, -p.nx * Math.cos(a) * o + p.ny * up, Math.sin(a) * o,
          size * (.6 + Math.random() * .8), life * (.6 + Math.random() * .6), colors[i % colors.length], grav, long, 0, puff);
      }
    }
    let sparkAcc = 0, dustAcc = 0, jumpT = 0, thud = 0;   // thud: impact of a bail whose body is still falling
    function crash(st, imp) {
      thud = 0; ring(surfaceAt(st), num(st.pos.z, 0), 1.5 + imp, .55, C.pink); burst(st, 12 + imp * 8, 2 + imp * 2, [C.ui, 0xe9b98a], .6, .75, .13, 0, true);
      if (!calm && imp > .6) cam.bump = .3;
    }
    function updateFx(st, dt) {
      if (fall.kind === 'stumble' && fall.t < .3) for (dustAcc += dt * (low ? 30 : 60); dustAcc > 1; dustAcc--) {   // skates scrubbing sideways
        const f = feet[Math.random() < .5 ? 0 : 1], n = fall.n; emit(f.at.x + n.x * .05, f.at.y + n.y * .05, f.at.z + rr(.12), n.x * .9 + rr(.7), n.y * .9 + rr(.5), rr(1.6), .07 + Math.random() * .06, .45, Math.random() < .6 ? 0xe9b98a : C.ui, .4, 0, 0, true);
      }
      const pace = num(st.pace, 1), v = Math.hypot(num(st.vel.x, 0), num(st.vel.y, 0)) * pace;
      if (thud) { if (st.mode !== 'bail') thud = 0; else if (num(st.bail.t, 0) > .05 && kneel < .03) crash(st, thud); }
      if (st.mode === 'bail' && kneel < .03 && v > .5) for (dustAcc += dt * (low ? 16 : 32) * Math.min(1, v / 4); dustAcc > 1; dustAcc--) {   // knee pads scraping over the ply: puffs that stay behind
        const e = B.knees[Math.random() < .5 ? 0 : 1].mesh.matrixWorld.elements, x = (ride(e[12], e[13]), e[12]) - SD.x * SD.d, y = e[13] - SD.y * SD.d;
        emit(x + SD.x * .05, y + SD.y * .05, e[14] + rr(.14), st.vel.x * pace * .22 + SD.x * .8 + rr(.4), st.vel.y * pace * .22 + SD.y * .8 + rr(.3), rr(.9), .08 + Math.random() * .08, .7, Math.random() < .6 ? 0xe9b98a : C.ui, .3, 0, 0, true);
      }
      if (toe > .5 && show.stage && v > .3) for (dustAcc += dt * (low ? 20 : 40) * Math.min(1, v / 2.5); dustAcc > 1; dustAcc--) {   // rubber on plywood: a low fan ahead of the toe stop
        const f = feet[1], k = Math.sign(st.vel.x) || 1; axes(f); local(f, TOE.x, TOE.y, TOE.z, tA); emit(tA.x, tA.y + .02, tA.z + rr(.05), k * (.3 + Math.random() * v * .45), .5 + Math.random() * 1.3, rr(1.4), .06 + Math.random() * .07, .6, Math.random() < .6 ? 0xe9b98a : C.ui, .8, 0, 0, true);
      }
      if (st.mode === 'grind' && cop.on) {   // only where metal or plate really touches the tube
        const vz = num(st.vel.z, 0) * num(st.pace, 1); sparkAcc += dt * Math.min(1, Math.abs(vz) / 2.5) * (low ? .5 : 1) * 60;
        while (sparkAcc > 1) {
          sparkAcc--; const i = Math.random() < .5 ? 0 : 1, c = cop.feet[i]; if (c.at === 'free' || c.at === 'deck') continue;
          const metal = c.at === 'truck' || c.at === 'back'; if (!metal && Math.random() > .3) continue;
          const f = feet[i]; axes(f); local(f, 0, REST[c.at][1], c.at === 'truck' ? AXLES[Math.random() < .5 ? 0 : 1] : c.at === 'back' ? AXLES[1] : 0, tA);
          emit(cop.g * COPE + rr(.03), TUBE_Y + TUBE_R + .01, tA.z + rr(.05), rr(1.1) - cop.g * .5, .6 + Math.random() * (metal ? 2 : .8), -Math.sign(vz) * (.8 + Math.random() * 2), metal ? .032 : .026, metal ? .34 : .26, metal ? (Math.random() > .4 ? 0xfff3b0 : 0xff8a3d) : 0xd9a066, 9, 1);
        }
      }
      let dusty = false;
      for (let i = 0; i < PN; i++) {
        const p = parts[i]; dMesh.setMatrixAt(i, NOWHERE); if (p.life <= 0) { pMesh.setMatrixAt(i, NOWHERE); continue; }
        p.life -= dt; p.vy -= p.grav * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.puff) { const g = 1 - Math.max(0, p.life / p.max), w = p.size * (.7 + 1.5 * Math.sqrt(g)); pMesh.setMatrixAt(i, NOWHERE); dMesh.setMatrixAt(i, mT.makeScale(w, Math.max(.001, g), 1).setPosition(p.x, p.y + w * .5, p.z)); dusty = true; continue; }
        const k = Math.max(0, p.life / p.max), s = p.size * (p.long ? k : Math.sin(Math.PI * Math.min(1, k * .85 + .1)));
        tA.set(p.vx, p.vy, p.vz); const sp = tA.length();
        if (p.long && sp > .01) { qI.setFromUnitVectors(Y_, tA.divideScalar(sp)); tB.set(s * .6, s * (1 + sp * .9), s * .6); } else { qI.setFromAxisAngle(Z_, p.life * 5); tB.set(s, s, s); }
        pMesh.setMatrixAt(i, mT.compose(tC.set(p.x, p.y, p.z), qI, tB));
      }
      pMesh.instanceMatrix.needsUpdate = dMesh.instanceMatrix.needsUpdate = true; dMesh.visible = dusty;
      for (let i = 0; i < RN; i++) {
        const r = rings[i]; r.t += dt; const k = r.t / r.dur;
        if (k >= 1 || !r.p) { rMesh.setMatrixAt(i, NOWHERE); fade.setX(i, 1); continue; }
        const e = 1 - Math.pow(1 - k, 3), s = Math.max(.05, r.size * e); rMesh.setMatrixAt(i, decalMatrix(mT, r.p, r.z, s, s)); fade.setX(i, k);
      }
      rMesh.instanceMatrix.needsUpdate = fade.needsUpdate = true;
    }

    // ───────── apex starburst: comic flash card right behind the rider
    const star = add(new THREE.PlaneGeometry(2, 2), press.plain('out vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', `
        uniform float uK, uTime; in vec2 vP;
        float spike(float a, float n){ float f = abs(fract(a * n) - .5) * 2.; return f * f; }
        vec3 ink(){
          float r = length(vP), a = atan(vP.y, vP.x) / 6.28318 + .5, k = uK;
          float o = k * mix(.60, .97, spike(fract(a + uTime * .015), 13.)), i = k * mix(.44, .70, spike(fract(a - uTime * .02 + .03), 13.));
          if (r > o) discard;
          return r > o - .028 ? ${glsl(C.ink)} : r > i ? ${glsl(C.pink)} : r > i - .02 ? ${glsl(C.ink)} : ${glsl(C.ui)};
        }`, { uK: { value: 0 }, uId: { value: 1990 }, uDepth: { value: 20 } }), 1);
    star.frustumCulled = false; star.visible = false;
    let starT = 0, starK = 0;

    // ───────── camera
    // Broadcast tripod: one wide shot that holds the flat and both copings. The skater moves, the stage stands still.
    // It never follows the skater from wall to wall. Only slow corrections: a dolly along the coping, a rise with a slight widening for very high airs, and in portrait, where the pipe does not fit, a slow truck toward the wall the skater is heading for.
    const cam = { pan: 0, vpan: 0, z: 0, vz: 0, over: 0, vover: 0, top: 0, bump: 0, init: false }, aim = V();
    const SKATER = 2.75, FRAME = .195, SEEN = 13;   // metres standing; share of the view height
    function damp(o, k, target, time, dt) {   // critically damped spring
      const v = 'v' + k, w = 2 / time, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), c = o[k] - target, t = (o[v] + w * c) * dt;
      o[v] = (o[v] - w * t) * e; o[k] = target + (c + t) * e;
    }
    const pv = V(), PORTRAIT_SAFE = { top: 130, right: 0, bottom: 300, left: 0 }, NO_SAFE = { top: 0, right: 0, bottom: 0, left: 0 };
    let staged = null, safe = null, title = null, titleMix = 0, pullback = 0;
    const titleAim = V(COPE + .74, H + 1.32, 0), titleEye = V(8.43, 6.65, 5.75);
    // Portrait look-ahead by place, not by speed: the shot starts back while the skater still falls and is at the far wall when they get there.
    const TRAVEL = 2.15;
    function follow(st) {
      const s = num(st.s, 0), wall = num(st.wall, 1) < 0 ? -1 : 1;
      if (st.phase === 'ready') return wall * TRAVEL;
      if (st.mode === 'air') return wall * TRAVEL * (num(st.vel.y, 0) > 0 ? 1 : lerp(.2, 1, clamp(num(st.airHeight, 0) / Math.max(.3, num(st.apex, 0)), 0, 1)));
      if (st.mode === 'grind' || st.mode === 'lip') return wall * TRAVEL;
      const go = num(st.u, 0) < 0 ? -1 : 1; return go * TRAVEL * clamp(lerp(-.2, 1, (s * go / S_LIP + 1) / 1.5), -1, 1);
    }
    function updateCamera(st, dt, snap) {
      const a = safe || (portrait ? PORTRAIT_SAFE : NO_SAFE), fw = Math.max(80, W - a.left - a.right), fh = Math.max(80, HH - a.top - a.bottom);
      const ppm = Math.min(HH * FRAME / SKATER, fw / (portrait ? SEEN : 15.6)), half = fh / ppm / 2, midY = portrait ? 4.4 : 3.7;   // pixels per metre in the skater's plane
      cam.top = st.mode === 'air' ? Math.max(cam.top, num(st.apex, 0)) : cam.top * Math.exp(-dt / (portrait ? 45 : 8));   // remembers the last big air: no pumping between walls
      const over = Math.max(0, H + cam.top + 2.4 - midY - half), pan = portrait ? follow(st) : 0;
      const pz = num(st.pos.z, 0), z = Math.sign(pz) * Math.max(0, Math.min(5, Math.abs(pz)) - 1) * (portrait ? .8 : .4);   // small wanders along the coping leave the camera alone
      if (snap || !cam.init) Object.assign(cam, { pan, z, over, vpan: 0, vz: 0, vover: 0, bump: 0, init: true });
      else { damp(cam, 'pan', pan, .58, dt); damp(cam, 'z', z, 1.6, dt); damp(cam, 'over', over, .9, dt); }
      cam.bump = Math.max(0, cam.bump - dt);
      const dist = portrait ? 36 : 18, y = midY + cam.over * (portrait ? .85 : .55), jolt = cam.bump > 0 ? .025 * Math.sin(cam.bump * 40) * cam.bump / .3 : 0;
      camera.fov = 2 * Math.atan(HH / ppm * (1 + (portrait ? 0 : cam.over * .45 / half)) / 2 / dist) * 180 / Math.PI;
      camera.position.set((portrait ? cam.pan : 0) + .8, midY + dist * .17, cam.z + dist); aim.set(cam.pan, y + jolt, cam.z);
      // Frame the idle skater in the space left by the menu, then pull back to the broadcast shot.
      let cx = a.left + fw / 2, cy = a.top + fh / 2;
      if (titleMix) {
        const fov = 2 * Math.atan(HH * 1.55 / title.height / titleEye.distanceTo(titleAim)) * 180 / Math.PI;
        camera.fov = lerp(camera.fov, fov, titleMix);
        camera.position.lerp(titleEye, titleMix); aim.lerp(titleAim, titleMix);
        cx = lerp(cx, title.x, titleMix); cy = lerp(cy, title.y, titleMix);
      }
      if (show.mix > 1e-4) {   // the one move, when play is over: down and in toward the skater, with a deck, the shop and the placards behind
        const k = show.mix, z = pz * (pz < 0 ? .35 : 1), x = show.home;
        camera.fov = lerp(camera.fov, 2 * Math.atan(portrait ? .37 * HH / fw : Math.max(.34 * HH / fh, .73 * HH / fw)) * 180 / Math.PI, k);
        camera.position.lerp(portrait ? tA.set(x - 4, 2.6, z + 12) : tA.set(x * .35 + 1.63, 1.6, z + 9.6), k); aim.lerp(portrait ? tA.set(x, 2.2, pz) : tA.set(x * .6 + .62, 2.4, pz), k);   // the low sun stands right behind the skater
      }
      camera.up.set(0, 1, 0);
      if (staged) { aim.set(0, num(staged.y, 1.1) * SCALE, 0).applyQuaternion(staged.upright ? qI1.identity() : rider.quaternion).add(rider.position); const yaw = num(staged.yaw, 0); camera.position.set(Math.sin(yaw), num(staged.rise, .1), Math.cos(yaw)).multiplyScalar(num(staged.dist, 7)).add(aim); camera.fov = num(staged.fov, 24); cx = W * num(staged.x, .5); cy = HH * num(staged.at, .5); }
      camera.lookAt(aim); camera.updateMatrixWorld(true);
      camera.setViewOffset(W, HH, W / 2 - cx, HH / 2 - cy, W, HH);   // the aim sits in the centre of the area free of controls
      press.print.uFocus.value.set((a.left + fw / 2) / W, 1 - (a.top + fh / 2) / HH);
      // The contour is only searched around the skater, and its brush grows with the figure.
      tA.set(0, 1.12 * SCALE, 0).applyQuaternion(rider.quaternion).add(rider.position); const away = tA.distanceTo(camera.position), size = HH / (2 * Math.tan(camera.fov * Math.PI / 360) * away); pv.copy(tA).project(camera);
      const bx = (size * 2.1 + 14) / W, by = (size * 2.1 + 14) / HH, ux = pv.x * .5 + .5, uy = pv.y * .5 + .5;
      press.print.uBox.value.set(ux - bx, uy - by, ux + bx, uy + by); press.print.uEdge.value = clamp(Math.pow(size * 2.9 / 560, .42), .38, 1.15);
      riderMat.uniforms.uStroke.value = faceMat.uniforms.uStroke.value = clamp((press.print.uEdge.value - .42) / .5, .12, 1); riderMat.uniforms.uLift.value = faceMat.uniforms.uLift.value = clamp((.95 - press.print.uEdge.value) * .9, 0, .5);   // a small figure gets fewer, lighter strokes
    }

    // Follows the drawn rider: `drawn` is its offset from the simulated position (deck pose, hop lift, clearance). `raw` is for fixed points of the ramp.
    function project(v, raw) {
      pv.set(v.x, v.y, v.z); if (!raw) pv.add(drawn); pv.project(camera);
      const x = (pv.x * .5 + .5) * W, y = (.5 - pv.y * .5) * HH;
      return { x, y, visible: pv.z > -1 && pv.z < 1 && x >= 0 && x <= W && y >= 0 && y <= HH };
    }

    let density = 1, thrift = 1, lastT = 0, frames = 0, slowFrames = 0;
    function pace60() {   // a phone that cannot hold 60 fps gets fewer pixels, never fewer frames
      const now = performance.now(), gap = now - lastT; lastT = now; if (gap > 200) return;
      frames++; if (gap > 21) slowFrames++; if (frames < 100) return;
      if (slowFrames > 55 && thrift > .6) { thrift = Math.max(.6, thrift - .14); api.resize(W, HH, density); } frames = slowFrames = 0;
    }
    const api = {
      resize(w, h, dpr) {
        W = Math.max(1, w); HH = Math.max(1, h); portrait = W / HH < .9;
        density = num(dpr, 1); const d = Math.min(clamp(density, 1.5, 2), low ? 1.5 : 2, Math.max(1, 2720 / W)) * thrift;   // ink lines need more than one pixel per CSS pixel
        press.setSize(Math.round(W * d), Math.round(HH * d), d);
        camera.aspect = W / HH; camera.updateProjectionMatrix();
      },
      setSafeArea(a) { safe = a ? { top: num(a.top, 0), right: num(a.right, 0), bottom: num(a.bottom, 0), left: num(a.left, 0) } : null; },
      setCharacter(c) {
        if (B.female === (c === 'female')) return;
        buildRider(c === 'female' ? 'female' : 'male'); fresh = true;
      },
      setPlayerName,
      setTitle(frame) { title = frame; titleMix = 1; pullback = 0; },
      reset(st, fromMenu) {
        if (fromMenu && title && !calm) pullback = .5;
        else { title = null; titleMix = pullback = 0; }
        fresh = true; cam.init = false; squash = squashV = 0; cam.top = 0; jumpT = starT = starK = 0; press.print.uSpeed.value = 0;
        clearShow(); trails.forEach(t => { t.pts.length = 0; }); parts.forEach(p => { p.life = 0; }); rings.forEach(r => { r.t = r.dur; });
      },
      // The end of a run: { stage: 'lock' | 'pose', medal, best, bailed, mode, issue }, null for the plain gameplay shot.
      outro(o) {
        if (!o) { if (show.stage || show.count) clearShow(); return; }
        for (const k of ['medal', 'best', 'bailed', 'mode', 'issue']) if (o[k] !== undefined) show[k] = o[k];
        show.stage = o.stage || show.stage || 'lock'; if (o.stage === 'pose') strike();
      },
      event(ev, st) {
        if (!ev || !st || !st.pos) return;
        const imp = clamp(num(ev.impact, 0), 0, 1), z = num(st.pos.z, 0);
        if (ev.type === 'land') { if (ev.quality === 'sketchy') startFall('stumble'); else { fall.kind = ''; if (ev.rotation && (Math.abs(ev.rotation.yaw) >= 360 || ev.rotation.flips) || ev.tricks && ev.tricks.length > 1) joy = .75; } }
        if (ev.type === 'bail') { if (ev.reason === 'rotation') startFall('tumble'); else fall.kind = ''; }
        switch (ev.type) {
          case 'land':
            ring(surfaceAt(st), z, 1 + imp * 1.4, .5, ev.quality === 'clean' ? C.lime : C.orange);
            burst(st, 6 + imp * 10, 1.4 + imp * 2, [C.ui, 0xd9b48a, 0xf3d9a8], 1.5, .5, .06 + imp * .04);
            if (imp > .6 && ev.quality === 'clean') jumpT = Math.max(jumpT, .6);
            squashV += 1.2 + imp * 3.9;
            break;
          case 'bail':
            if (ev.reason === 'lip') thud = imp; else crash(st, imp); break;   // off the coping there is a fall before the hit
          case 'pump':
            if (ev.quality === 'perfekt') { ring(surfaceAt(st), z, 1.6, .6, C.lime); burst(st, 6, 2.4, [C.lime, C.ui], 3, .4, .04, 1); }
            else if (ev.quality === 'gut') ring(surfaceAt(st), z, 1.1, .55, C.lime); break;
          case 'takeoff':
            burst(st, 6, 1.6, [C.ui, 0xffe2b0], 1, .4, .05); squashV -= 1.3;
            break;
          case 'lipStart': squashV += 1.2; break;   // the knees take the lock
          case 'lipEnd': squashV -= .7; break;
          case 'grindStart': burst(st, 16, 3.4, [0xfff3b0, C.orange], 9, .45, .045, 1); break;
          case 'record':
            jumpT = 1.4; starT = .8;
            for (let i = 0; i < (low ? 28 : 72); i++) emit((i % 2 ? 1 : -1) * (7.9 + Math.random()), H + 1.2, z + rr(4), (i % 2 ? -1 : 1) * (1 + Math.random() * 4), 4 + Math.random() * 4.5, rr(2), .14, 1.7, [C.pink, C.skyTop, C.ui, C.orange][(i >> 1) % 4], 6);
            break;
          case 'dropin': burst(st, 8, 1.4, [C.ui, 0xffe2b0], 1, .4, .06); break;
        }
      },
      // Right after frame(): draws the same moment without the countdown signs, lets `grab` copy the canvas and draws the game's own picture again.
      coverFrame(grab) {
        const up = U.uShut.value, n = show.posed < 0 ? show.count : 0, sign = clean => { if (n) letter(0, clean ? '10' : n < 0 ? 'LAST!' : String(n), !clean && n < 4, clean || n > 0 ? 146 : undefined); };
        if (!up && !n) return grab();
        try { U.uShut.value = 0; sign(true); press.render(scene, camera); return grab(); } finally { U.uShut.value = up; sign(false); press.render(scene, camera); }
      },
      frame(st, dt, hitstop) {
        if (!st || !st.pos) return;
        if (pullback > 0) {
          pullback = Math.max(0, pullback - dt);
          titleMix = sstep(0, .5, pullback);
          if (!pullback) title = null;
        }
        dt = clamp(num(dt, 1 / 60), 0, .05); frameDt = dt; U.uTime.value += dt; runShow(st, dt); U.uHype.value += (Math.max(clamp(num(st.hype, 0), 0, 1), show.heat) - U.uHype.value) * ease(1.2, dt); U.uBeat.value += dt * (2.2 + 2 * U.uHype.value);
        const snap = fresh; fresh = false;
        starT = Math.max(0, starT - dt); starK += ((starT > 0 ? 1 : 0) - starK) * ease(7, dt);
        const now = between(st); poseRider(now, hitstop ? dt * .25 : dt, snap); drawn.subVectors(rider.position, rootPos).add(simPos).sub(st.pos); updateCamera(st, dt, snap); st = now; if (!hitstop) updateTrails(st, dt); updateFx(st, dt);
        const air = st.mode === 'air' ? Math.max(0, num(st.airHeight, 0)) : 0, p = swing.phase === 'out' ? rampPoint(swing.g * swing.s) : surfaceAt(st), k = 1 / (1 + air * .22), along = Math.abs(num(st.fwd.z, 0)) > .7;
        decalMatrix(shadow.matrix, p, st.pos.z, (along ? .75 : 1.15) * k, (along ? 1.15 : .75) * k); shadow.matrixWorldNeedsUpdate = true;
        shadow.material.uniforms.uA.value = lerp(.82, .6, clamp(air / 3, 0, 1));
        const bh = num(st.bestHeight, 0); best.visible = !titleMix && bh > .02; best.position.y = H + bh;
        clouds.position.x = Math.sin(U.uTime.value * .02) * 14;
        const amt = st.phase === 'ready' || show.stage || calm ? 0 : clamp((num(st.speed, 0) * num(st.pace, 1) - 11) / 4, 0, 1), rush = press.print.uSpeed;
        jumpT = Math.max(0, jumpT - dt); U.uJump.value += (Math.max(jumpT > 0 ? 1 : 0, show.jump) - U.uJump.value) * ease(5, dt);
        rush.value += (amt - rush.value) * ease(2.5, dt);
        star.visible = starK > .03;
        if (star.visible) {
          tA.copy(Y_).applyQuaternion(rider.quaternion).multiplyScalar(1.0).add(rider.position);
          star.position.copy(tA).add(tB.subVectors(tA, camera.position).normalize().multiplyScalar(1.5)); star.quaternion.copy(camera.quaternion);
          star.scale.setScalar(1.95); star.material.uniforms.uK.value = starK;
        }
        paintCue(st);
        if (titleMix === 1 || staged) aimSun(rider.position.x, rider.position.y + 1, rider.position.z, 4.2); else aimSun(0, 4, 0, 12.5);
        press.render(scene, camera); pace60();
      },
      project,
      // Test only: deepest drawn rider vertex inside ramp, vert, coping or deck, in metres (0 = clean), and the body part it belongs to.
      debugPenetration() {
        let depth = 0, name = ''; rider.updateMatrixWorld(true);
        const all = B.core.concat(B.knees, B.boots, B.ax.map(m => ({ mesh: m, name: 'wheel' + (m.userData.i ? 'R' : 'L') })), ...B.arms.map(a => a.filter(b => b.mesh.visible)));
        for (const b of all) b.mesh.children.concat(b.mesh).forEach(m => {
          if (m.name.startsWith('hand') && m !== b.mesh) return;
          const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { tA.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const d = -solid(tA.x, tA.y); if (d > depth) { depth = d; name = b.name; } }
        });
        return { depth, probe: name };
      },
      debugTitle: () => ({ mix: titleMix, sign: signText, character: B.female ? 'female' : 'male' }),
      // Test only: how the skater is drawn against the sim.
      debugMotion: () => ({ root: rider.position.toArray(), sim: simPos.toArray(), shift: tA.subVectors(rider.position, rootPos).toArray(), q: rider.quaternion.toArray(), qSim: qSim.toArray(), float: floating * 180 / Math.PI, squash, carry: mixer.k, push: push.toArray(), pivot: chase.pivot, kneel, low: lowest, fall: fall.kind, pose: Object.assign({}, pose), feet: footWas.map(v => v.toArray()) }),
      // Test only: where the camera stands, what it looks at, its field of view and roll in degrees.
      debugCamera: () => ({ position: camera.position.toArray(), target: aim.toArray(), fov: camera.fov, roll: Math.asin(clamp(tA.set(1, 0, 0).applyQuaternion(camera.quaternion).y, -1, 1)) * 180 / Math.PI }),
      // Test and cover only: a free camera around the skater { yaw, rise, dist, fov, y, x, at }, or null for the game's own shot.
      debugStage(v) { staged = v; },
      info: () => renderer.info.render,
      dispose() { renderer.dispose(); },
    };
    buildRider(opts.character === 'female' ? 'female' : 'male');
    api.resize(canvas.clientWidth || 960, canvas.clientHeight || 540, root.devicePixelRatio || 1);
    return api;
  }

  RS2.Render = { create };
})(typeof window !== 'undefined' ? window : globalThis);
