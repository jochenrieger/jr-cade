(function (root) {
  const RS2 = root.RS2 = root.RS2 || {};
  const FLAT = 3, R = 4, VERT = 0.5, H = 4.5, HALF_W = 7, COPE = 7, DECK = 2.5;
  const S_VERT = FLAT + Math.PI * R / 2, S_LIP = S_VERT + VERT;
  const GROUND = -0.45;
  const C = {
    skyTop: 0xffd166, skyLow: 0xff9f68, ramp: 0xf4e4c1, shade: 0xd9a066, ink: 0x161224,
    pink: 0xff3b6b, cyan: 0x2ce8f5, lime: 0xc8ff2e, ui: 0xfffdf5, orange: 0xff8a3d,
    helmet: 0xff6f9a, skin: 0xf6b98f, pants: 0x4b3a8c, hair: 0x7a2f3a,
  };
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
    THREE.ColorManagement.enabled = false;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const col = c => new THREE.Color(c);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(C.skyLow, 1);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1.6, 0.5, 400);
    let W = 1, HH = 1, portrait = false, frameDt = 0;

    // ───────── shared uniforms + materials
    const U = {
      uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uTime: { value: 0 },
      uHype: { value: 0 }, uJump: { value: 0 }, uLight: { value: V(-0.18, 0.88, 0.45).normalize() }, uPx: { value: 2.5 },
      uAnchor: { value: new THREE.Vector2() }, uBeat: { value: 0 },   // screen position of the flat centre: print dots are pinned to it
    };
    const HALFTONE = `
      uniform vec2 uAnchor;
      float dots(float cell, float amount){
        vec2 p = mat2(.7071,-.7071,.7071,.7071) * (gl_FragCoord.xy - uAnchor) / (cell * uDpr);
        return smoothstep(.06, -.06, length(fract(p) - .5) - amount);
      }`;
    // Engraved strokes with a constant distance on the page; h is the form-following hatch coordinate.
    const ENGRAVE = `
      float engrave(float h, float gap, float w){
        float d = max(fwidth(h), 1e-6), lg = log2(d * gap), k = floor(lg), f = lg - k, s = exp2(k + 1.);
        float a = abs(fract(h / s) - .5) * s / d, b = abs(fract(h / s + .5) - .5) * s / d, wb = w * (1. - f) - .6 * f;
        return max(1. - smoothstep(w - .55, w + .55, a), 1. - smoothstep(wb - .55, wb + .55, b));
      }`;
    function toon(o) {
      o = o || {};
      const m = new THREE.ShaderMaterial({
        vertexColors: !!o.vc, side: o.side || THREE.FrontSide,
        uniforms: Object.assign({
          uColor: { value: col(o.color === undefined ? 0xffffff : o.color) }, uMap: { value: o.map || null },
          uMul: { value: col(o.mul || 0x9c78b8) }, uRim: { value: o.rim === undefined ? 1 : o.rim }, uFlash: { value: 0 },
        }, U, o.light ? { uLight: { value: o.light } } : {}),
        defines: Object.assign({ HT: (o.ht || .25).toFixed(2) }, o.map ? { MAP: 1 } : {}, o.hatch ? { HATCH: o.hatch.toFixed(2) } : {}),
        vertexShader: `
          varying vec3 vN, vV, vC; varying vec2 vUv; varying float vH;
          #ifdef HATCH
            attribute float aH;
          #endif
          void main(){
            vUv = uv; vC = vec3(1.); vH = 0.;
            #ifdef HATCH
              vH = aH;
            #endif
            #ifdef USE_COLOR
              vC = color;
            #endif
            vec4 w = modelMatrix * vec4(position, 1.);
            vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: `
          uniform vec3 uColor, uMul, uLight; uniform float uRim, uDpr, uFlash; uniform sampler2D uMap;
          varying vec3 vN, vV, vC; varying vec2 vUv; varying float vH;
          ${HALFTONE} ${ENGRAVE}
          void main(){
            bool print = dot(vN, vN) < .01; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
            vec3 base = uColor * vC;
            #ifdef MAP
              base *= texture2D(uMap, vUv).rgb;
            #endif
            float d = print ? 1. : dot(n, uLight);
            vec3 sh = base * uMul, c;
            #ifdef HATCH
              c = d > .16 ? base : sh;
              float w = d > .16 ? mix(-.9, .8, smoothstep(.52, .16, d)) * uDpr * .7 : mix(.55, 1.5, smoothstep(.16, -.6, d)) * uDpr * .8;
              c = mix(c, min(c * .86, vec3(.353,.22,.408)), engrave(vH, 5.9 * uDpr, w) * HATCH * mix(1., .4, smoothstep(.003, .010, fwidth(vH) * uDpr)));
            #else
              c = d > .52 ? base : mix(base, sh, .38);
              if (d < HT) c = mix(sh, sh * vec3(.72,.62,.80), dots(5., clamp(.16 + (HT - d) * .34, 0., .44)));
            #endif
            float rim = 1. - max(dot(n, normalize(vV)), 0.);
            c = mix(c, min(base * 1.12 + vec3(.34,.27,.16), 1.), uRim * step(.63, rim) * step(.18, dot(n, normalize(vec3(-.8, .6, .1)))));
            gl_FragColor = vec4(mix(c, vec3(1.), uFlash), 1.);
          }`,
      });
      return m;
    }
    // Inverted hull with constant pixel width. `push` moves only its depth back, which leaves the outer silhouette: the sticker contour.
    const hullInk = (color, k, push) => new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: Object.assign({ uInk: { value: col(color) }, uK: { value: k }, uPush: { value: push } }, U),
      vertexShader: `
        attribute vec3 sn; uniform vec2 uRes; uniform float uPx, uDpr, uK, uPush;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.), p = projectionMatrix * mv;
          vec3 vn = normalize(mat3(modelViewMatrix) * sn);
          vec2 dir = vn.xy / max(length(vn.xy), .0001) * min(1., length(vn.xy) * 2.5);
          p.xy += dir * uPx * uK * uDpr * 2. / uRes * p.w;
          vec4 q = projectionMatrix * vec4(mv.xyz + normalize(mv.xyz) * uPush, 1.);
          p.z = (q.z / q.w + .00008) * p.w;   // slight recess keeps overlapping bones free of stray ink
          gl_Position = p;
        }`,
      fragmentShader: 'uniform vec3 uInk; void main(){ gl_FragColor = vec4(uInk, 1.); }',
    });
    const inkMat = hullInk(C.ink, 1, 0);
    // The rider's inner line, outer contour and cream sticker edge are three instances of one hull: aPass = width, push, cream.
    const PASSES = new THREE.InstancedBufferAttribute(new Float32Array([.62, 0, 0, 1.6, .2, 0, 2.35, .3, 1]), 3), inkRider = hullInk(C.ink, 1, 0);
    inkRider.vertexShader = inkRider.vertexShader.replace('uniform float uPx, uDpr, uK, uPush;', 'uniform float uPx, uDpr; attribute vec3 aPass; varying float vCream;').replace('void main(){', 'void main(){ float uK = aPass.x, uPush = aPass.y; vCream = aPass.z;');
    inkRider.fragmentShader = `uniform vec3 uInk; varying float vCream; void main(){ gl_FragColor = vec4(mix(uInk, vec3(${col(C.ui).toArray().map(v => v.toFixed(3)).join(',')}), vCream), 1.); }`;

    // ───────── geometry helpers
    function part(geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const q = g.attributes.position, hh = new Float32Array(q.count);
      for (let i = 0; i < q.count; i++) hh[i] = q.getY(i) * .9 + q.getX(i) * .34 + q.getZ(i) * .2;
      const m = new THREE.Matrix4().compose(V(x || 0, y || 0, z || 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), V(sx || 1, sy || sx || 1, sz || sx || 1));
      g.applyMatrix4(m);
      return { g, c: col(color), h: hh };
    }
    // Merges coloured parts and adds position-averaged normals (`sn`) for gap-free ink hulls.
    function merge(parts, hull, hatch) {
      let n = 0;
      for (const p of parts) n += p.g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      const sn = hull ? new Float32Array(n * 3) : null, ah = hull || hatch ? new Float32Array(n) : null;
      let o = 0;
      for (const p of parts) {
        const a = p.g.attributes, k = a.position.count;
        pos.set(a.position.array, o * 3); nor.set(a.normal.array, o * 3);
        if (a.uv) uv.set(a.uv.array, o * 2);
        for (let i = 0; i < k; i++) { cl[(o + i) * 3] = p.c.r; cl[(o + i) * 3 + 1] = p.c.g; cl[(o + i) * 3 + 2] = p.c.b; }
        if (ah) ah.set(p.h, o);
        if (hull) {
          const map = new Map(), keys = [];
          for (let i = 0; i < k; i++) {
            const q = i * 3, P = a.position.array, N = a.normal.array;
            const key = Math.round(P[q] * 2e3) + ',' + Math.round(P[q + 1] * 2e3) + ',' + Math.round(P[q + 2] * 2e3);
            let e = map.get(key); if (!e) map.set(key, e = [0, 0, 0]);
            e[0] += N[q]; e[1] += N[q + 1]; e[2] += N[q + 2]; keys.push(e);
          }
          keys.forEach((e, i) => {
            const l = Math.hypot(e[0], e[1], e[2]) || 1, q = (o + i) * 3;
            sn[q] = e[0] / l; sn[q + 1] = e[1] / l; sn[q + 2] = e[2] / l;
          });
        }
        o += k;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (sn) g.setAttribute('sn', new THREE.BufferAttribute(sn, 3));
      if (ah) g.setAttribute('aH', new THREE.BufferAttribute(ah, 1));
      return g;
    }
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n || 12);
    const sph = (r, a, b) => new THREE.SphereGeometry(r, a || 14, b || 10);
    const ball = (r, sx, sy, sz, seg) => { const g = new THREE.SphereGeometry(r, seg || 12, Math.round((seg || 12) * .65)); g.scale(sx || 1, sy || 1, sz || 1); g.computeVertexNormals(); return g; };
    const dome = (r, sx, sy, sz, k, seg) => { const g = new THREE.SphereGeometry(r, seg || 18, seg ? 5 : 7, 0, Math.PI * 2, 0, Math.PI * k); g.scale(sx, sy, sz); g.computeVertexNormals(); return g; };
    const torus = (r, t, seg, tube) => new THREE.TorusGeometry(r, t, tube || 5, seg);
    // Body profile as [y, radius] from bottom to top, flattened front to back by `flat`.
    const lathe = (pts, seg, flat, a, len) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[1], p[0])), seg, a || 0, len || Math.PI * 2); if (flat) g.scale(1, 1, flat); g.computeVertexNormals(); return g; };
    // Round-ended bar from a to b, radius r0 at a and r1 at b.
    const beam = (a, b, r0, r1, c, seg) => {
      const A = V(...a), Q = V(...b), L = A.distanceTo(Q);
      const g = lathe([[-.5 * L - r0 * .95, .001], [-.5 * L - r0 * .65, r0 * .7], [-.5 * L, r0], [.5 * L, r1], [.5 * L + r1 * .65, r1 * .7], [.5 * L + r1 * .95, .001]], seg || 7);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_, Q.clone().sub(A).normalize())); return part(g, c, (A.x + Q.x) / 2, (A.y + Q.y) / 2, (A.z + Q.z) / 2);
    };
    // Unit sphere to skull: narrow jaw, forward chin, flat temples.
    function skull(g, s) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (y < 0) { const t = -y; x *= 1 - .3 * t * t * t - .04 * t; z = z * (1 - .14 * t * t) + (z > -.35 ? .17 : .02) * t * t; } else { x *= 1 - .05 * y; z -= .06 * y; }
        p.setXYZ(i, x * .188 * s, y * .232 * s, z * .216 * s);
      }
      g.computeVertexNormals(); return g;
    }
    const X_ = V(1, 0, 0), Y_ = V(0, 1, 0), Z_ = V(0, 0, 1);
    const flatVC = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const add = (g, m, order) => { const o = new THREE.Mesh(g, m); if (order) o.renderOrder = order; scene.add(o); return o; };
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

    // ───────── sky, clouds, skyline
    const sky = add(new THREE.SphereGeometry(300, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: Object.assign({ uSun: { value: V(-0.17, 0.115, -1).normalize() } }, U),
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); }',
      fragmentShader: `
        uniform vec3 uSun; uniform float uDpr; varying vec3 vD; ${HALFTONE}
        void main(){
          vec3 d = normalize(vD);
          float h = clamp(d.y * 1.9, 0., 1.);
          vec3 c = mix(vec3(1.,.545,.42), vec3(1.,.70,.42), smoothstep(0., .22, h));
          c = mix(c, vec3(1.,.82,.40), smoothstep(.18, .62, h));
          c = mix(c, vec3(.98,.87,.60), smoothstep(.6, 1., h));
          float a = acos(clamp(dot(d, uSun), -1., 1.));
          c = mix(c, vec3(1.,.88,.55), .75 * dots(9., .40 * smoothstep(.34, .15, a)));
          if (a < .155) {
            float v = (d.y - uSun.y) / .155;
            c = mix(vec3(1.,.96,.80), vec3(1.,.36,.36), dots(8., clamp(.30 - v * .42, 0., .62)));
          }
          gl_FragColor = vec4(c, 1.);
        }`,
    }), -10);
    sky.frustumCulled = false;

    const clouds = new THREE.Group(); scene.add(clouds);
    (function () {
      const parts = [];
      [[-78, 44, 1.5], [-22, 66, 1.05], [40, 50, 1.7], [92, 70, 1.2], [8, 30, .8], [-120, 72, 1.6]].forEach(([x, y, k]) => {
        [[0xffb27a, -1.4, -1.1], [0xfff1cf, 0, 0]].forEach(([c, dx, dy], layer) => {
          const z = -170 + layer * .6;
          [[-8, 3], [-3, 5.4], [3.5, 6.6], [9, 3.8]].forEach(([cx, r]) =>
            parts.push(part(new THREE.CircleGeometry(r * k, 22, 0, Math.PI), c, x + (cx + dx) * k, y + dy * k, z)));
          parts.push(part(new THREE.PlaneGeometry(30 * k, 1.5 * k), c, x + (1 + dx) * k, y + (dy - .7) * k, z));
        });
      });
      clouds.add(new THREE.Mesh(merge(parts), flatVC));
      const s = [];
      // Frankfurt skyline far behind the park.
      [[-62, 9, 5], [-54, 15, 4], [-47, 22, 5], [-41, 13, 6], [-33, 27, 4.5], [-27, 18, 5], [-20, 12, 6], [30, 10, 6], [38, 17, 4], [44, 24, 5], [51, 14, 6], [60, 19, 4]]
        .forEach(([x, h, w]) => s.push(part(box(w, h * 1.7 + 10, 1), 0xf0806a, x, h * .85 - 3, -150)));
      s.push(part(box(.6, 9, 1), 0xf0806a, -33, 51, -150), part(new THREE.ConeGeometry(3.6, 6, 4), 0xf0806a, 44, 45.5, -150));
      add(merge(s), flatVC);
    })();

    // ───────── ground, pines, fence, booth
    (function () {
      const g = [part(new THREE.PlaneGeometry(420, 260), 0x9a4f7c, 0, GROUND, -80, -Math.PI / 2),
        part(new THREE.PlaneGeometry(64, 34), 0xd9826f, 0, GROUND + .01, 2, -Math.PI / 2),
        part(new THREE.PlaneGeometry(64, .5), 0xf4b183, 0, GROUND + .02, -14.6, -Math.PI / 2)];
      for (let i = -4; i <= 4; i++) g.push(part(new THREE.PlaneGeometry(.18, 9), 0xf4b183, i * 5, GROUND + .02, 14, -Math.PI / 2));
      add(merge(g), flatVC);

      const cone = [];
      [[1.7, 2.2, 1.7], [1.35, 2, 3], [.95, 1.9, 4.2]].forEach(([r, h, y]) => cone.push(part(new THREE.ConeGeometry(r, h, 5), 0xffffff, 0, y, 0)));
      cone.push(part(cyl(.22, .28, 1, 5), 0x8a6a7a, 0, .3, 0));
      const pg = merge(cone);
      // Bake a two-tone facet split so pines read as cut paper.
      const N = pg.attributes.normal.array, K = pg.attributes.color.array, P = pg.attributes.position;
      for (let i = 0; i < P.count; i += 3) {
        const a = V().fromBufferAttribute(P, i), b = V().fromBufferAttribute(P, i + 1), c = V().fromBufferAttribute(P, i + 2);
        const nx = b.sub(a).cross(c.sub(a)).normalize().x; void N;
        for (let j = 0; j < 9; j++) K[i * 3 + j] *= nx > .05 ? .78 : 1;
      }
      const rows = [[-62, 0xd9626f, 34, 100, 2.1], [-40, 0xa8486f, 28, 70, 1.6], [-24, 0x5f3370, 20, 46, 1.25]];
      const total = rows.reduce((a, r) => a + r[2], 0);
      const pines = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ vertexColors: true }), total);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(); let i = 0;
      rows.forEach(([z, c, n, w, k]) => {
        for (let j = 0; j < n; j++, i++) {
          const x = (j / (n - 1) - .5) * 2 * w + (rnd() - .5) * 4, s = k * (.75 + rnd() * .6);
          q.setFromAxisAngle(V(0, 1, 0), rnd() * 6);
          M.compose(V(x, GROUND, z + (rnd() - .5) * 5), q, V(s, s * (1 + rnd() * .35), s));
          pines.setMatrixAt(i, M); pines.setColorAt(i, col(c));
        }
      });
      pines.frustumCulled = false; scene.add(pines);

      const link = tex(64, 64, (x, w) => {
        x.strokeStyle = 'rgba(70,34,86,.95)'; x.lineWidth = 5;
        x.beginPath(); x.moveTo(0, 0); x.lineTo(w, w); x.moveTo(w, 0); x.lineTo(0, w); x.stroke();
      });
      link.wrapS = link.wrapT = THREE.RepeatWrapping; link.repeat.set(140, 6);
      const fence = add(new THREE.PlaneGeometry(70, 3), new THREE.MeshBasicMaterial({ map: link, transparent: true, opacity: .75, depthWrite: false }));
      fence.position.set(0, GROUND + 1.5, -17);
      const posts = [part(cyl(.05, .05, 70, 6), 0x46305e, 0, GROUND + 3, -17, 0, 0, Math.PI / 2)];
      for (let x = -35; x <= 35; x += 3.5) posts.push(part(cyl(.06, .06, 3.1, 6), 0x46305e, x, GROUND + 1.5, -17));
      add(merge(posts), flatVC);

      const front = tex(1024, 640, (x, w, h) => {
        x.fillStyle = '#ff6f4f'; x.fillRect(0, 0, w, h);
        x.fillStyle = hex(C.ink); x.fillRect(0, 0, w, 214);
        x.fillStyle = hex(C.ui); x.font = '900 158px Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText('JR.DOING', w / 2, 86, w - 70);
        x.fillStyle = hex(C.skyTop); x.font = '800 44px "Arial Black", sans-serif'; x.fillText('ROLLER SKATE SHOP', w / 2, 184, w - 90);
        for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? hex(C.ui) : hex(C.pink); x.beginPath(); x.rect(i * 64, 214, 64, 60); x.arc(i * 64 + 32, 274, 32, 0, Math.PI); x.fill(); }
        x.fillStyle = '#3a2454'; x.fillRect(60, 330, 560, 210); x.fillRect(700, 330, 250, 310);
        x.fillStyle = '#ffd98a'; x.fillRect(76, 346, 528, 178); x.fillRect(720, 350, 210, 130);
        for (let i = 0; i < 4; i++) {   // skates in the window
          const X = 104 + i * 126, Y = 400; x.fillStyle = [hex(C.pink), hex(C.ui), '#4b3a8c', '#ff8a3d'][i];
          x.fillRect(X, Y, 40, 70); x.fillRect(X, Y + 38, 84, 32); x.fillStyle = hex(C.ink);
          [14, 68].forEach(c => { x.beginPath(); x.arc(X + c, Y + 84, 15, 0, 7); x.fill(); });
        }
      });
      const b = add(new THREE.PlaneGeometry(7.4, 4.6), new THREE.MeshBasicMaterial({ map: front }));
      b.position.set(3.4, GROUND + 2.3, -11.99);
      add(merge([part(box(7.4, 4.6, 3), 0xb23f5e, 3.4, GROUND + 2.3, -13.5), part(box(7.9, .22, 3.5), 0x3a2454, 3.4, GROUND + 4.7, -13.4),
        part(box(.5, 1.1, .5), 0x3a2454, 6, GROUND + 5.2, -13.5)]), flatVC);
    })();

    // ───────── ramp
    const DECALS = { bolt: [-5.2, 3.2, -.31, 1.1], vert: [4.9, -2.8, .1, 1.15], stamp: [0, 3.6, -.05, 1.1], skate: [4.9, 3.2, .2, 1] };   // s, z, rotation, scale
    const rampTex = tex(low ? 1024 : 2048, low ? 512 : 1024, (x, w, h) => {
      const px = w / (2 * S_LIP), pz = h / (2 * HALF_W), X = s => (s + S_LIP) * px;
      x.fillStyle = hex(C.ramp); x.fillRect(0, 0, w, h);
      for (let i = 0; i < 17; i++) for (let j = 0; j < 6; j++) {   // ply sheets with slight tone shifts
        x.fillStyle = `rgba(${rnd() > .5 ? '217,160,102' : '255,248,226'},${rnd() * .2})`;
        x.fillRect(i * 1.22 * px, j * 2.44 * pz, 1.22 * px, 2.44 * pz);
      }
      x.lineCap = 'round';
      [[-7.6, .5], [-6.9, .16], [6.4, .16], [7.1, .5]].forEach(([s, l]) => { x.fillStyle = '#ff9f68'; x.fillRect(X(s), 0, l * px, h); });
      x.fillStyle = 'rgba(255,111,79,.85)'; x.fillRect(X(-S_LIP), 0, .42 * px, h); x.fillRect(X(S_LIP - .42), 0, .42 * px, h);
      x.save(); x.translate(X(0), h * .52); x.fillStyle = '#f0a878'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `900 ${3.4 * pz}px Impact, "Arial Black", sans-serif`; x.fillText('HEUSI', 0, 0, 6.4 * px); x.restore();
      // Riso decals. (s, z) in metres; +z is towards the camera, so canvas-down reads upright.
      const decal = (s, z, rot, k, draw) => { x.save(); x.translate(X(s), (z + HALF_W) * pz); x.scale(px * k, pz * k); x.rotate(rot); x.globalAlpha = .78; x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle'; draw(); x.restore(); };
      const word = (t, y, size, max) => { x.font = `900 100px Impact, "Arial Black", sans-serif`; x.save(); x.translate(0, y); x.scale(size / 100, size / 100); x.fillText(t, 0, 0, max * 100 / size); x.restore(); };
      const poly = pts => { x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); };
      const DK = '#8a5478', CO = '#d9665a', PA = '#fff3d6';
      decal(...DECALS.bolt, () => { const b = [[.15, -1.6], [-.55, .2], [-.08, .2], [-.3, 1.6], [.55, -.35], [.08, -.35], [.42, -1.6]]; x.save(); x.translate(.09, .09); poly(b); x.fillStyle = DK; x.fill(); x.restore(); poly(b); x.fillStyle = '#e8794f'; x.fill(); });
      decal(...DECALS.vert, () => {
        const st = (r0, r1) => { const q = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832, r = i % 2 ? r0 : r1; q.push([Math.cos(a) * r, Math.sin(a) * r]); } return q; };
        poly(st(.84, 1.12)); x.fillStyle = DK; x.fill(); poly(st(.74, 1)); x.fillStyle = CO; x.fill(); x.fillStyle = PA; word('VERT', -.2, .56, 1.3); word("'89", .3, .5, 1);
      });
      decal(...DECALS.stamp, () => { x.strokeStyle = x.fillStyle = DK; x.lineWidth = .07; x.strokeRect(-1.5, -.42, 3, .84); x.lineWidth = .025; x.strokeRect(-1.4, -.32, 2.8, .64); word('RHEIN-MAIN', .01, .5, 2.6); });
      decal(...DECALS.skate, () => {
        x.fillStyle = DK; x.beginPath(); x.moveTo(-.55, -.8); x.lineTo(.05, -.8); x.lineTo(.1, -.25); x.quadraticCurveTo(.75, -.2, .8, .25); x.lineTo(-.62, .25); x.closePath(); x.fill(); x.fillRect(-.7, .32, 1.55, .12);
        for (const c of [-.42, .52]) { x.beginPath(); x.arc(c, .66, .25, 0, 7); x.fill(); } x.fillStyle = PA; for (const c of [-.42, .52]) { x.beginPath(); x.arc(c, .66, .09, 0, 7); x.fill(); } x.fillRect(-.4, -.6, .36, .09); x.fillRect(-.38, -.4, .4, .09);
      });
      for (let i = 0; i < 70; i++) {   // coping wear: short diagonal grinds on the vert
        x.strokeStyle = 'rgba(60,30,60,.18)'; x.lineWidth = (2 + rnd() * 3) * w / 2048;
        const sg = i % 2 ? 1 : -1, a = X(sg * (S_LIP - rnd() * .3)), b = rnd() * h; x.beginPath(); x.moveTo(a, b); x.lineTo(a - sg * (.15 + rnd() * .75) * px, b + (rnd() - .5) * 1.4 * pz); x.stroke();
      }
      x.strokeStyle = 'rgba(140,84,62,.55)'; x.lineWidth = w / 1000;
      for (let i = 0; i <= 17; i++) { x.beginPath(); x.moveTo(i * 1.22 * px, 0); x.lineTo(i * 1.22 * px, h); x.stroke(); }
      for (let j = 0; j <= 6; j++) { x.beginPath(); x.moveTo(0, j * 2.44 * pz); x.lineTo(w, j * 2.44 * pz); x.stroke(); }
      x.fillStyle = 'rgba(90,50,60,.6)';
      for (let i = 0; i < 17; i++) for (let j = 0; j < 23; j++) x.fillRect((i * 1.22 + .08) * px, (j * .61 + .1) * pz, w / 900, w / 900);
      for (let i = 0; i < 90; i++) {   // wheel scuffs follow the riding line
        x.strokeStyle = `rgba(70,40,70,${.08 + rnd() * .16})`; x.lineWidth = (1 + rnd() * 2) * w / 2048;
        const a = X((rnd() - .5) * 18), b = rnd() * h; x.beginPath(); x.moveTo(a, b);
        x.quadraticCurveTo(a + 60 * rnd(), b + (rnd() - .5) * 30, a + (40 + rnd() * 170) * w / 2048, b + (rnd() - .5) * 40); x.stroke();
      }
    });
    const prof = []; const SEG = low ? 20 : 32;
    prof.push(-S_LIP); for (let i = 0; i <= SEG; i++) prof.push(-S_VERT + i / SEG * (S_VERT - FLAT));
    for (let i = 0; i <= SEG; i++) prof.push(FLAT + i / SEG * (S_VERT - FLAT)); prof.push(S_LIP);
    const PP = prof.map(rampPoint);
    (function () {
      const p = [], n = [], uv = [], ix = [];
      PP.forEach((q, i) => [HALF_W, -HALF_W].forEach(z => { p.push(q.x, q.y, z); n.push(q.nx, q.ny, 0); uv.push((prof[i] + S_LIP) / (2 * S_LIP), (HALF_W - z) / (2 * HALF_W)); }));
      for (let i = 0; i < PP.length - 1; i++) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
      add(g, toon({ map: rampTex, mul: 0xe0a988, rim: 0, ht: .14, side: THREE.DoubleSide }));

      const parts = [], shape = new THREE.Shape();
      const X = COPE + DECK;
      shape.moveTo(-X, GROUND); shape.lineTo(X, GROUND); shape.lineTo(X, H - .2); shape.lineTo(COPE, H - .2);
      for (let i = PP.length - 2; i > 0; i--) shape.lineTo(PP[i].x, PP[i].y - .02);
      shape.lineTo(-COPE, H - .2); shape.lineTo(-X, H - .2);
      [HALF_W - .02, -HALF_W + .02].forEach(z => parts.push(part(new THREE.ShapeGeometry(shape), 0xc97a5c, 0, 0, z, 0, z > 0 ? 0 : Math.PI)));
      const fz = HALF_W + .03;
      for (const sg of [-1, 1]) {
        for (let k = 0; k < 6; k++) {   // studs on the front truss
          const x = 4.1 + k * 1.05, top = x < COPE ? R - Math.sqrt(Math.max(0, R * R - (x - FLAT) * (x - FLAT))) - .1 : H - .25;
          parts.push(part(box(.13, top - GROUND, .06), 0x8c4a5c, sg * x, (top + GROUND) / 2, fz));
        }
        parts.push(part(box(3.4, .13, .07), 0x8c4a5c, sg * 7.8, 1.1, fz), part(box(2.5, .13, .07), 0x8c4a5c, sg * 8.25, 2.7, fz));
        parts.push(part(box(DECK - .04, .2, 2 * HALF_W), 0xf0c890, sg * (COPE + DECK / 2 + .02), H - .1, 0));
        parts.push(part(box(.06, H - GROUND, 2 * HALF_W), 0xb0626a, sg * X, (H + GROUND) / 2, 0));
        for (const y of [.55, 1.1]) parts.push(part(cyl(.035, .035, 2 * HALF_W, 6), 0x5b3a78, sg * (X - .08), H + y, 0, Math.PI / 2),
          part(cyl(.035, .035, DECK - .3, 6), 0x5b3a78, sg * (COPE + DECK / 2 + .12), H + y, -HALF_W + .08, 0, 0, Math.PI / 2));
        for (let z = -HALF_W + .08; z <= HALF_W; z += 2.3) parts.push(part(cyl(.045, .045, 1.15, 6), 0x5b3a78, sg * (X - .08), H + .57, z));
      }
      add(merge(parts), toon({ vc: 1, rim: 0, mul: 0xb088b8 }));

      // Ply edge that draws the halfpipe profile in one clean graphic line.
      const strip = (z, a, b, c) => {
        const sp = [], sn = [], si = [];
        PP.forEach(q => { sp.push(q.x - q.nx * a, q.y - q.ny * a, z, q.x - q.nx * b, q.y - q.ny * b, z); sn.push(0, 0, 1, 0, 0, 1); });
        for (let i = 0; i < PP.length - 1; i++) { const k = i * 2; si.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
        e.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3)); e.setIndex(si); return part(e, c);
      };
      add(merge([strip(HALF_W + .07, 0, .13, C.ui), strip(HALF_W + .06, .13, .19, C.ink), strip(-HALF_W + .01, -.05, 0, C.ink)]), flatVC);
    })();
    const copeMat = toon({ color: C.lime, mul: 0x9ab070 });
    (function () {
      const g = merge([-1, 1].map(s => part(cyl(.075, .075, 2 * HALF_W + .1, 12), 0xffffff, s * COPE, H - .01, 0, Math.PI / 2)), true);
      add(g, copeMat); add(g, inkMat);
    })();

    // ───────── personal best marker
    const best = new THREE.Group(); scene.add(best); best.visible = false;
    (function () {
      const p = [];
      for (const s of [-1, 1]) {
        const z = -HALF_W + .2, cx = COPE - 1.5;   // far edge, on the ramp side of the coping: never in front of the decks
        for (const x of [-1.15, -.72, .72, 1.15]) p.push(part(box(.32, .05, .03), 0xe4526a, s * (cx + x), 0, z));
        const cr = new THREE.Shape(); cr.moveTo(-.3, 0); cr.lineTo(-.36, .36); cr.lineTo(-.15, .18); cr.lineTo(0, .44); cr.lineTo(.15, .18); cr.lineTo(.36, .36); cr.lineTo(.3, 0); cr.closePath();
        p.push(part(new THREE.ShapeGeometry(cr), C.ink, s * cx, -.21, z, 0, 0, 0, 1.28), part(new THREE.ShapeGeometry(cr), C.ui, s * cx, -.16, z + .02, 0, 0, 0, 1));
      }
      best.add(new THREE.Mesh(merge(p), flatVC));
    })();

    // ───────── birds: flapping ink chevrons drifting past the sun
    (function () {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1, .1, 0, 0, .24, 0, 0, 0, 0, 0, .24, 0, 1, .1, 0], 3));
      const n = 7, im = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
        side: THREE.DoubleSide, uniforms: U,
        vertexShader: `uniform float uTime; void main(){
          vec4 o = instanceMatrix[3]; float ph = o.x * 1.7, s = length(instanceMatrix[0].xyz); vec3 p = position * s;
          p.y += abs(position.x) * s * (.25 + .55 * sin(uTime * 4. + ph));
          o.x = mod(o.x + uTime * 1.6 + 45., 90.) - 45.; o.y += sin(uTime * .7 + ph) * .5;
          gl_Position = projectionMatrix * viewMatrix * vec4(o.xyz + p, 1.); }`,
        fragmentShader: 'void main(){ gl_FragColor = vec4(.30,.16,.38, 1.); }',
      }), n), M = new THREE.Matrix4();
      [[-9, 17, 1], [-6.6, 18.2, .8], [-4.6, 17.2, .72], [14, 21, .9], [16.4, 20.2, .75], [-32, 20, .9], [-29, 19, .7]].forEach(([x, y, k], i) => { M.makeScale(k, k, k); M.setPosition(x, y, -46); im.setMatrixAt(i, M); });
      im.frustumCulled = false; scene.add(im);
    })();

    // ───────── crowd: grown people in hoodies and jackets, every one posed on their own, all baked into a single draw.
    // They have no ink contour and a hazier, darker palette, so the skater keeps the loudest shape on screen.
    let signTex, signText;
    function setPlayerName(name) {
      signText = name || 'GO!';
      const x = signTex.image.getContext('2d');
      x.fillStyle = hex(C.skyTop); x.fillRect(256, 0, 256, 160);
      x.fillStyle = hex(C.ink); x.textAlign = 'center'; x.textBaseline = 'middle';
      const font = px => { x.font = px + 'px Anton, Impact, sans-serif'; }, fit = (lines, max) => { font(100); return Math.min(max, 23200 / Math.max(...lines.map(t => x.measureText(t).width))); };
      let lines = [signText], px = fit(lines, 126);
      if (px < 62) {   // too long for one line: break at the space nearest the middle, else in the middle
        const mid = signText.length / 2; let cut = Math.ceil(mid), gap = -1;
        for (let i = 1; i < signText.length - 1; i++) if (signText[i] === ' ' && (gap < 0 || Math.abs(i - mid) < Math.abs(gap - mid))) gap = i;
        if (gap > 0) cut = gap;
        const two = [signText.slice(0, cut).trim(), signText.slice(cut).trim()], size = fit(two, 72); if (size > px) { lines = two; px = size; }
      }
      font(px); lines.forEach((t, i) => x.fillText(t, 384, 84 + (i - (lines.length - 1) / 2) * 74, 232));
      signTex.needsUpdate = true;
    }
    (function () {
      const HAIR = 0x4a2440;
      const smile = (y, z) => { const g = new THREE.CircleGeometry(.062, 7, Math.PI, Math.PI); g.scale(1, .95, 1); return [part(g, 0x3a1530, 0, y, z), part(box(.092, .016, .01), 0xeadfc8, 0, y - .009, z)]; };
      const person = (kind, J, S, cheer, tilt, turn, lean, id) => {
        const DARK = [0x33264e, 0x4a4468, 0x2c3a5c, 0x5b4a58][(id * 5 >> 1) % 4], SHOE = [0xcbb9a6, 0x5a4a6a, 0xb08a70][id % 3];
        const fist = (a, b, s) => {   // continues the forearm a→b
          const A = V(...a), Q = V(...b), q = new THREE.Quaternion().setFromUnitVectors(Y_, Q.clone().sub(A).normalize()), out = [];
          const put = (g, c, x, y, z) => { g.translate(x, y, z); g.applyQuaternion(q); out.push(part(g, c, Q.x, Q.y, Q.z)); };
          put(ball(.074, .98, 1.12, .82, 6), S, 0, .085, 0); put(box(.09, .028, .035), S, s * -.012, .058, .062); return out;
        };
        const arm = (a, m, b) => [beam(a, m, .095, .08, J, 5), beam(m, b, .08, .062, J, 5)];
        const up = (s, x, y, z) => [...arm([s * .27, .74, 0], [s * .46, .95, .1], [s * x, y, z]), ...fist([s * .46, .95, .1], [s * x, y, z], s)];
        const slim = kind === 3 ? .84 : 1;
        const body = [part(lathe([[-.04, .02], [-.03, .25], [.05, .275], [.3, .262], [.6, .312], [.74, .28], [.86, .12]], 9, .62), J, 0, 0, 0, 0, 0, 0, slim, 1, 1), part(box(.022, .72, .02), DARK, 0, .4, .176, -.06), part(cyl(.08, .10, .18, 6), S, 0, .92, .02)];
        const head = [part(skull(new THREE.SphereGeometry(1, 9, 6), .86), S, 0, 1.13, .02), part(cyl(.014, .04, .09, 4), S, 0, 1.115, .21, -.3, Math.PI / 4)];
        for (const s of [-1, 1]) {
          body.push(beam([s * .12, -.02, 0], [s * .17, -.76, .01], .135 * slim, .1, DARK, 6), part(box(.16, .12, .32), SHOE, s * .17, -.83, .06));
          head.push(part(box(.056, cheer ? .022 : .034, .02), C.ink, s * .068, 1.155, .19, 0, s * .35), part(box(.085, .018, .02), C.ink, s * .07, cheer ? 1.215 : 1.2, .185, 0, s * .35, s * (cheer ? -.18 : .1)));
        }
        head.push(...(cheer ? smile(1.062, .222) : [part(new THREE.RingGeometry(.040, .056, 6, 1, Math.PI + .45, Math.PI - .9), C.ink, 0, 1.088, .222)]));
        if (kind === 0) { body.push(...up(-1, .43, 1.42, .08), ...up(1, .47, 1.36, .1)); head.push(part(dome(.2, .92, 1.08, 1.03, .5, 8), DARK, 0, 1.18, .0, -.1), part(torus(.178, .03, 8, 3), 0x5a4684, 0, 1.2, .008, Math.PI / 2 - .1, 0, 0, .95, 1.03, 1.4)); }   // beanie, both fists
        if (kind === 1) { for (const s of [-1, 1]) body.push(...arm([s * .27, .74, 0], [s * .39, .42, .1], [s * -.12, .47, .27]), part(ball(.065, 1.25, .9, .7, 6), S, -s * .19, .49, .28), part(box(.02, .15, .02), 0xcbb9a6, s * .05, .77, .185, -.1)); head.push(part(dome(.245, .92, 1.1, 1.0, .62, 9), J, 0, 1.10, -.035, -.45), part(torus(.19, .034, 9, 4), J, 0, 1.12, .07, -.2, 0, 0, .98, 1.24, 1)); }   // hood up, arms crossed
        if (kind === 2) { body.push(...up(1, .40, 1.46, .1), ...arm([-.27, .74, 0], [-.42, .40, .06], [-.25, .12, .16]), part(ball(.065, .9, 1.1, .9, 6), S, -.22, .075, .17)); head.push(part(dome(.2, .94, .98, 1.04, .46, 8), J, 0, 1.18, .0), part(cyl(.145, .15, .024, 9), DARK, 0, 1.22, .18, .1)); if (!cheer) head.push(part(ball(.12, .95, .5, .7, 7), DARK, 0, .97, .07)); }   // cap, one fist
        if (kind === 3) { for (const s of [-1, 1]) body.push(...arm([s * .27, .74, 0], [s * .40, .44, .12], [s * .07, .62, .36]), part(ball(.075, .55, 1.3, .9, 6), S, s * .042, .70, .40, .4, 0, s * -.18)); body.push(part(torus(.13, .045, 8, 4), 0xc9b070, 0, .875, .02, Math.PI / 2 - .15, 0, 0, 1.1, .85, 1.1)); head.push(part(dome(.205, .98, 1.08, 1.06, .5, 8), HAIR, 0, 1.18, -.02, -.3), part(ball(.16, 1.15, 1.75, .6, 7), HAIR, 0, 1.0, -.13)); }   // long hair, scarf, clapping
        if (kind === 4) { body.push(...up(-1, .36, 1.46, .06), ...up(1, .36, 1.46, .06), part(box(1.0, .62, .03), C.ink, 0, 1.82, .05)); head.push(part(dome(.2, .94, .98, 1.04, .46, 8), DARK, 0, 1.18, .0), part(cyl(.145, .15, .024, 9), DARK, 0, 1.22, .18, .1)); }   // sign overhead
        const nod = new THREE.Matrix4().makeTranslation(0, .92, 0).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-.06, turn, tilt))).multiply(new THREE.Matrix4().makeTranslation(0, -.92, 0));
        for (const h of head) h.g.applyMatrix4(nod);
        const g = merge(body.concat(head), false, true), a = g.attributes.position; g.attributes.uv.array.fill(-1);
        for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) + Math.max(0, a.getY(i)) * lean);
        return g;
      };
      signTex = tex(768, 160, (x, w, h) => {
        x.fillStyle = hex(C.ui); x.fillRect(0, 0, w, h);
        x.fillStyle = '#5b3a78'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 140px Impact, "Arial Black", sans-serif';
        x.fillText('10', 128, h / 2 + 6);
        x.fillStyle = '#2f7f7c'; x.save(); x.translate(640, 22); x.beginPath(); x.moveTo(0, 122); x.bezierCurveTo(-128, 40, -66, -46, 0, 20); x.bezierCurveTo(66, -46, 128, 40, 0, 122); x.fill(); x.restore();
      });
      setPlayerName(opts.playerName);
      const jackets = [0x7a63bd, 0x3b8f8a, 0xd8c49a, 0x54469a, 0x5f8fa8, 0xb99a6a, 0x9c82ba], skins = [0xe0a582, 0x8f5a44, 0xcb8e68, 0xe3b899, 0x74473a], spots = [];
      // two loose rows at the far end of each deck, behind the riding line; [x, y, z, turn]
      const row = low ? 5 : 7, yard = low ? 4 : 8;
      for (const s of [-1, 1]) for (let i = 0; i < row; i++) spots.push([s * (i % 2 ? 8.95 : 8.3 + rnd() * .15), H, -6.45 + i * (low ? .8 : .66) + rnd() * .1, -s * (.45 + rnd() * .35)]);
      for (let i = 0; i < yard; i++) spots.push([-12.5 + i * (low ? 2.6 : 1.35) + rnd() * .5, GROUND, -9.2 - rnd() * 1.4, (rnd() - .5) * .8]);
      const bearer = { 2: 0, [row + 2]: 1, [row * 2 + 2]: 2 }, all = { position: [], normal: [], color: [], uv: [], aH: [], life: [] }, M = new THREE.Matrix4(), q = new THREE.Quaternion(), N3 = new THREE.Matrix3(), v = V();
      spots.forEach((p, i) => {
        const sign = bearer[i], kind = sign !== undefined ? 4 : [0, 1, 3, 2, 0, 3, 1, 2][i % 8], cheer = i % 2 === 0 || kind === 4, r = k => (rnd() - .5) * 2 * k;
        const g = person(kind, jackets[(i * 3 + (i >> 2)) % jackets.length], skins[(i * 2 + (i >> 1)) % skins.length], cheer, r(.15), r(.35), r(.08), i), A = g.attributes;
        const s = .76 + rnd() * .10, wide = s * (.92 + rnd() * .2), ph = rnd();
        M.compose(V(p[0], p[1] + .89 * s, p[2]), q.setFromAxisAngle(Y_, p[3]), V(wide, s, wide)); N3.getNormalMatrix(M);
        const put = (x, y, z, nx, ny, nz, c, u, w, h) => {
          v.set(x, y, z).applyMatrix4(M); all.position.push(v.x, v.y, v.z); v.set(nx, ny, nz).applyMatrix3(N3).normalize(); all.normal.push(v.x, v.y, v.z); all.color.push(...c); all.uv.push(u, w); all.aH.push(h);
          all.life.push(ph, clamp((y + .8) / 1.2, 0, 1), clamp((y - .75) / .75, 0, 1), kind === 4 ? 0 : 1);   // phase, distance from the planted feet, raised hands, may jump
        };
        for (let k = 0; k < A.position.count; k++) put(A.position.getX(k), A.position.getY(k), A.position.getZ(k), A.normal.getX(k), A.normal.getY(k), A.normal.getZ(k), [A.color.getX(k), A.color.getY(k), A.color.getZ(k)], -1, 0, A.aH.getX(k));
        if (kind === 4) for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) put(-.47 + x * .94, 1.54 + y * .56, .069, 0, 0, 1, [1, 1, 1], (x + sign) / 3, y, 0);
        g.dispose();
      });
      const g = new THREE.BufferGeometry(); for (const k in all) g.setAttribute(k, new THREE.Float32BufferAttribute(all[k], { uv: 2, aH: 1, life: 4 }[k] || 3));
      const crowd = new THREE.Mesh(g, new THREE.ShaderMaterial({
        vertexColors: true, uniforms: Object.assign({ uMap: { value: signTex } }, U), side: THREE.FrontSide,
        // feet stay planted: knees, shoulders and fists bounce with hype, a wave runs along the deck
        vertexShader: `attribute vec4 life; attribute float aH; uniform float uTime, uHype, uJump, uBeat; varying vec3 vC, vN; varying float vH; varying vec2 vUv;
          void main(){ vC = color; vH = aH; vUv = uv; vN = normal; vec3 p = position;
            float t = uBeat + life.x * 6.28, w = max(0., sin(uTime * 1.6 + p.z * .8 + p.x * .15));
            p.x += sin(t) * (.010 + .02 * uHype) * life.y; p.z += life.z * cos(t) * .025 * uHype;
            p.y += life.y * ((.5 + .5 * sin(t)) * (.012 + .035 * uHype) + w * w * w * uHype * .05) + life.z * sin(t) * (.015 + .03 * uHype) + life.w * uJump * (.10 + .16 * life.x) * (.5 - .5 * cos(uTime * 6. + life.x * 2.));
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
        fragmentShader: `uniform float uDpr; uniform sampler2D uMap; varying vec3 vC, vN; varying float vH; varying vec2 vUv; ${ENGRAVE}
          void main(){ vec3 b = vC, c; float d = dot(normalize(vN), normalize(vec3(-.5, .62, .55)));
            if (vUv.x >= 0.) c = texture2D(uMap, vUv).rgb;
            else { c = d > .3 ? b : b * vec3(.62,.50,.70); c = mix(c, c * vec3(.66,.58,.78), engrave(vH, 4.2 * uDpr, d > .3 ? -.9 : 1. * uDpr) * step(d, .3)); }
            c = mix(vec3(dot(c, vec3(.3,.59,.11))), c, .82) * .86;
            gl_FragColor = vec4(mix(c, vec3(.62,.36,.50), .27), 1.); }`,
      }));
      crowd.frustumCulled = false; scene.add(crowd);
    })();

    // ───────── rider (all bones live in body space: +Y feet→head, +Z facing, +X rider's left)
    const L1 = .47, L2 = .46, A1 = .30, A2 = .29, ANK = .36, SH = .47, SCALE = 1.24, RIDER_LIGHT = V(-.52, .66, .54).normalize();
    let faceMat = null;
    const rider = new THREE.Group(); scene.add(rider);
    rider.scale.setScalar(SCALE);
    const riderMat = toon({ vc: 1, mul: 0x9c74b4, light: RIDER_LIGHT, hatch: .9 });
    const headMat = toon({ vc: 1, mul: 0xc8a4b8, light: RIDER_LIGHT, hatch: .001 });   // two flat tones, no engraving: heads read as print
    const handMat = toon({ vc: 1, mul: 0xb8849c, light: RIDER_LIGHT, hatch: .32, rim: 0 });
    const wheelMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    let B = {};
    function contour(m) {
      const g = m.geometry, hg = new THREE.InstancedBufferGeometry(); hg.setAttribute('position', g.attributes.position); hg.setAttribute('sn', g.attributes.sn); hg.setAttribute('aPass', PASSES); hg.instanceCount = 3;
      const o = new THREE.Mesh(hg, inkRider); o.frustumCulled = false; m.add(o);
    }
    function bone(parts, mat) {
      const g = merge(parts, true), m = new THREE.Mesh(g, mat || riderMat); m.frustumCulled = false;
      contour(m);
      rider.add(m); return m;
    }
    // ───────── heads: one lofted surface carries skin, hair and expression; hat, ears and nose are solid parts.
    // Head units: 1 = half head height, a = angle from the front, u = a * UA is the arc coordinate shared by relief and drawing.
    const UA = .86, sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    // rows: [y, half width, front depth, back depth, squareness]
    const HEADS = {
      male: [[-1, 0, .20, 0, 2.5], [-.97, .34, .62, .12, 2.8], [-.86, .56, .82, .36, 3], [-.6, .77, .88, .64, 3], [-.25, .85, .88, .84, 2.7], [.15, .87, .86, .95, 2.4], [.5, .82, .82, .93, 2.3], [.8, .60, .60, .70, 2.1], [.95, .31, .30, .36, 2], [1, 0, 0, 0, 2]],
      female: [[-1, 0, .22, 0, 2.1], [-.97, .20, .46, .10, 2.1], [-.86, .40, .68, .32, 2.2], [-.6, .64, .82, .60, 2.3], [-.25, .80, .86, .84, 2.3], [.15, .85, .85, .95, 2.3], [.5, .81, .81, .93, 2.3], [.8, .60, .60, .70, 2.1], [.95, .31, .30, .36, 2], [1, 0, 0, 0, 2]],
    };
    function headKit(rows, K, hy) {
      const at = y => {   // Hermite rows
        let i = 1; while (i < rows.length - 1 && rows[i][0] < y) i++;
        const a = rows[i - 1], b = rows[i], p = rows[Math.max(0, i - 2)], q = rows[Math.min(rows.length - 1, i + 1)], h = b[0] - a[0], t = clamp((y - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
        return [1, 2, 3, 4].map(k => { const m0 = (b[k] - p[k]) / (b[0] - p[0] || 1) * h, m1 = (q[k] - a[k]) / (q[0] - a[0] || 1) * h; return Math.max(0, (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1); });
      };
      const surf = (a, y, d) => { const [w, zf, zb, n] = at(y), sx = Math.sin(a), cz = Math.cos(a), z = cz > 0 ? zf : zb; if (w < .001 || z < .001) return [0, y, w < .001 && cz ? zf * .5 : 0]; const r = Math.pow(Math.pow(Math.abs(sx) / w, n) + Math.pow(Math.abs(cz) / z, n), -1 / n) + (d || 0); return [r * sx, y, r * cz]; };
      const grid = (nu, nv, fn, uvf) => {
        const P = [], T = [], I = [];
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = fn(i / nu, j / nv); P.push(q[0], q[1], q[2]); const t = uvf ? uvf(i / nu, j / nv) : [0, 0]; T.push(t[0], t[1]); if (i < nu && j < nv) { const k = j * (nu + 1) + i, l = k + nu + 1; I.push(k, l, k + 1, k + 1, l, l + 1); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
      };
      const P = (g, c, x, y, z, rx, ry, rz, sx, sy, sz) => part(g, c, (x || 0) * K, hy + (y || 0) * K, (z || 0) * K, rx, ry, rz, (sx || 1) * K, (sy || sx || 1) * K, (sz || sx || 1) * K);
      const ang = t => { t = t * 2 - 1; return Math.PI * (t - .15 * Math.sin(Math.PI * t)); };   // denser towards the face
      return { surf, P,
        head: relief => P(grid(low ? 40 : 56, low ? 30 : 44, (i, j) => { const a = ang(i), y = Math.cos(j * Math.PI); return surf(a, y, relief(a * UA, y)); }, (i, j) => [clamp(.5 + ang(i) / 4.18879, .004, .996), .5 + Math.cos(j * Math.PI) / 2.04]), 0xffffff),
        // hat shell: grows off the skull by d, ends at yb(angle), folds its rim back in
        shell: (c, d, yb, up, sx) => P(grid(32, 11, (i, v) => { const j = Math.round(v * 11), a = ang(i), e = yb(Math.abs(a)), t = Math.min(1, j / 10), y = e + (.999 - e) * Math.cos(t * Math.PI / 2), q = surf(a, y, j > 10 ? 0 : d); return [q[0] * (sx || 1), e + (y - e) * up + (j > 10 ? .01 : 0) + d * .6 * (1 - t), q[2]]; }), c),
        rim: (c, d, y0, y1) => P(grid(28, 5, (i, v) => { const j = Math.round(v * 5), a = lerp(-Math.PI, Math.PI, i), e = Math.abs(a), t = [0, 0, .33, .66, 1, 1][j]; return surf(a, lerp(y0(e), y1(e), t), j === 0 || j === 5 ? 0 : d); }), c),
        brim: (c, y0, span, L, bend, drop, d) => P(grid(20, 9, (i, v) => { const j = Math.round(v * 9), t = i * 2 - 1, r = (j < 5 ? j : 9 - j) / 4, q = surf(t * span, y0, d - .03), k = Math.pow(1 - Math.pow(Math.abs(t), 2.6), .6); return [q[0] * (1 + .10 * r * (1 - t * t)), y0 - bend * t * t - drop * r * k + (j < 5 ? .028 : -.028), q[2] + L * r * k + .02 * r]; }), c),
      };
    }
    // Lower hair edge by arc: her hairline behind the temples; his short sideburns, then the nape.
    const hairLow = (f, u) => { u = Math.abs(u); return f ? lerp(.55, -.52, sstep(.98, 1.28, u)) : lerp(lerp(.7, -.10, sstep(1.04, 1.16, u)), -.44, sstep(1.45, 1.65, u)); };
    function buildHead(f, skin) {
      const K = f ? .1748 : .184, hy = .012 + K, kit = headKit(HEADS[f ? 'female' : 'male'], K, hy), P = kit.P, hd = [];
      const relief = (u, y) => (f ? .055 : .03) * sstep(0, .14, y - hairLow(f, u)) + (f ? 0 : .05 * Math.exp(-((u / .26) ** 2) - ((y + .80) / .13) ** 2));   // hair, his chin
      hd.push(P(ball(f ? .105 : .142, 1.0, f ? .8 : .86, 1.0, 14), f ? 0xf0a884 : 0xe99a74, 0, f ? -.17 : -.15, .90));
      // ears: one clear D with a darker bowl
      for (const s of [-1, 1]) { const e = kit.surf(s * 1.68, -.02, .07); hd.push(P(ball(.20, .42, 1.18, .82, 12), skin, e[0], -.04, e[2], .12, s * -.35), P(ball(.115, .3, 1.2, .8, 10), 0xc77a5e, e[0] + s * .068, -.03, e[2] + .035, .12, s * -.35)); if (f) hd.push(P(torus(.075, .025, 12), C.skyTop, e[0] + s * .05, -.35, e[2] + .02, 0, Math.PI / 2)); }
      if (f) {   // classic vert helmet: deep shell, cut high over the brow and low behind the ears
        const cut = a => lerp(.46, -.12, sstep(1.95, 2.6, a)) - .16 * sstep(.7, 1.3, a) * (1 - sstep(1.9, 2.4, a));
        hd.push(kit.shell(C.helmet, .15, cut, 1.10), kit.shell(C.ui, .175, a => cut(a) + .05, 1.10, .15), kit.rim(C.ink, .165, a => cut(a) + .07, a => cut(a) - .03));
        for (const s of [-1, 1]) { for (const z of [.34, -.22]) hd.push(P(ball(.13, .55, .35, 1.3, 10), C.ink, s * .40, z > 0 ? 1.03 : 1.06, z, z > 0 ? .35 : -.25, 0, s * -.42)); const q = [[1.38, .36], [1.30, -.2], [1.12, -.62], [.62, -.93], [0, -1.0]].map(([a, y]) => kit.surf(s * a, Math.max(y, -.965), .05)); for (let i = 1; i < q.length; i++) { const m = beam(q[i - 1].map(n => n * K), q[i].map(n => n * K), .030 * K, .030 * K, C.ink, 6); m.g.translate(0, hy, 0); hd.push(m); } }
      } else {   // black baseball cap with the white skate, curved peak
        const CAP = 0x231c38, m = new THREE.Matrix4().makeRotationX(-.50), ly = .72, lz = kit.surf(0, ly - .03, .05)[2], S = .34;
        hd.push(kit.shell(CAP, .10, a => lerp(.50, .10, sstep(.8, 2.6, a)), 1.16), kit.brim(CAP, .54, 1.12, .62, .19, .05, .10), P(ball(.065, 1.2, .6, 1.2, 8), C.ui, 0, 1.23, 0));
        const lg = new THREE.Shape(); lg.moveTo(-.5, 0); lg.lineTo(.42, 0); lg.quadraticCurveTo(.64, .04, .60, .28); lg.quadraticCurveTo(.5, .42, .16, .44); lg.lineTo(.10, .95); lg.lineTo(-.46, .95); lg.closePath();
        const eg = new THREE.ExtrudeGeometry(lg, { depth: .12, bevelEnabled: false, curveSegments: 5 }); eg.translate(-.04, -.3, 0); eg.applyMatrix4(m); hd.push(P(eg, C.ui, 0, ly + .06, lz, 0, 0, 0, S));
        for (const px of [-.36, .32]) { const w = cyl(.17, .17, .12, 12); w.rotateX(Math.PI / 2); w.translate(px, -.50, .06); w.applyMatrix4(m); hd.push(P(w, C.ui, 0, ly + .06, lz, 0, 0, 0, S)); }
      }
      return { hd, skin: kit.head(relief) };
    }
    // The sheet spans ±120° by the full head height; everything is drawn in head units (y up). One mouth and eye shape per mood.
    function drawHead(x, f, mood, skin, hair) {
      const ink = hex(C.ink), white = '#fffdf5', happy = mood === 'grin', pain = mood === 'pain', focus = mood === 'focus';
      x.fillStyle = skin; x.fillRect(0, 0, 1024, 768); x.translate(512, 384); x.scale(1024 / (4.18879 * UA), -768 / 2.04); x.lineCap = x.lineJoin = 'round';
      const line = (w, c, ...q) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 4) x.quadraticCurveTo(q[i], q[i + 1], q[i + 2], q[i + 3]); x.stroke(); };
      const oval = (c, a, b, rx, ry) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, b, rx, ry, 0, 0, 7); x.fill(); };
      const poly = (c, q) => { x.fillStyle = c; x.beginPath(); q.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.fill(); };
      const hairline = []; for (let i = -90; i <= 90; i++) hairline.push([i * .0205, hairLow(f, i * .0205)]);
      poly(hair, hairline.concat([[1.9, 1.1], [-1.9, 1.1]]));
      for (const s of [-1, 1]) {
        oval(f ? 'rgba(236,84,100,.42)' : 'rgba(226,96,72,.24)', s * .56, -.20, .13, .085);
        x.save(); x.translate(s * .33, .06); x.scale(s, 1);
        if (pain) { line(.055, ink, -.10, .09, 0, .05, .10, .0); line(.055, ink, -.10, -.09, 0, -.05, .10, .0); }
        else {
          if (happy) line(.062, ink, -.12, -.04, 0, .16, .13, -.04);
          else { const h = focus ? .085 : .125; oval(ink, 0, 0, .078, h); oval(white, -.024 * s, h * .42, .024, .030); if (!focus) { poly(skin, [[-.13, .20], [.13, .20], [.13, .075], [-.13, .10]]); line(.045, ink, -.105, .092, 0, .115, .12, .07); } }
          if (f) { line(.045, ink, .06, .07, .13, .08, .18, .15); line(.036, ink, .08, .01, .15, .02, .20, .07); }
        }
        const by = .24 + (happy ? .035 : focus || pain ? -.035 : 0), tilt = focus || pain ? -.075 : happy ? .01 : 0;
        line(f ? .055 : .088, f ? '#5c1f2e' : '#4a4048', -.14, by + tilt, 0, by + .075, .17, by - .01 + (f ? .04 : 0) - tilt * .4); x.restore();
      }
      const my = f ? -.50 : -.52, red = f ? '#b8264e' : ink;
      if (happy || pain) {
        const w = .297, h = happy ? (f ? .209 : .187) : .11; x.beginPath(); x.moveTo(-w, my + .06); x.quadraticCurveTo(0, my + (happy ? 0 : .05), w, my + .06 + (happy ? .03 : -.02)); x.quadraticCurveTo(w * .75, my - h, 0, my - h); x.quadraticCurveTo(-w * .75, my - h, -w, my + .06);
        x.strokeStyle = red; x.lineWidth = .096; x.stroke(); x.fillStyle = happy ? '#6b1a33' : white; x.fill(); x.save(); x.clip();
        if (happy) { x.fillStyle = white; x.fillRect(-1, my - h * .35, 2, 1); oval('#ff6f7d', .02, my - h * 1.05, w * .5, h * .42); }
        else { line(.022, ink, -w, my - .01, 0, my - .02, w, my - .01); for (let i = -2; i <= 2; i++) line(.02, ink, i * .1, my + .1, i * .1, my, i * .1, my - .2); }
        x.restore();
      } else if (focus) line(f ? .075 : .058, red, -.13, my, 0, my + .025, .15, my);
      else if (f) { line(.085, red, -.15, my, .02, my - .07, .21, my + .055); line(.022, ink, -.15, my, .02, my - .06, .22, my + .06); line(.03, ink, .235, my + .10, .27, my + .06, .245, my + .02); }
      else { line(.060, ink, -.23, my + .03, 0, my - .10, .254, my + .055); line(.040, ink, .234, my + .10, .289, my + .06, .274, my + .01); }
      if (!f) line(.026, '#b06a4e', -.09, -.80, 0, -.765, .09, -.80);   // chin
    }
    function buildRider(ch) {
      rider.children.slice().forEach(m => { rider.remove(m); m.traverse(o => o.geometry && o.geometry.dispose()); });
      const f = ch === 'female', K = f ? .9 : 1;
      const skin = f ? 0xe9a57c : 0xe8a578, jacket = f ? C.pink : 0x3559a8, trim = f ? C.ui : C.orange, pants = f ? 0x2f3f86 : 0xd8cbb8, hair = f ? 0x7a2f3a : 0x9d969b, sock = C.ui, pad = f ? C.pink : C.orange, seam = f ? 0xb8264e : 0x223c78;
      B = { female: f, thigh: [], shin: [], skate: [], ax: [], up: [], fore: [], fist: [], curl: [], open: [], grab: [] };
      B.hips = bone([part(ball(.168, 1.08, .86, .8), pants), part(lathe([[-.05, .150], [.0, .166], [.09, .172]], 18, .74), pants, 0, .02, 0), part(torus(.168, .024, 20, 8), C.ink, 0, .085, 0, Math.PI / 2, 0, 0, 1, .74, 1.1), part(box(.055, .045, .03), C.skyTop, 0, .085, .128)]);
      // jacket: broad shoulders, waist, elastic hem; shirt panel or zip, collar and a back patch
      const W = f ? [.150, .164, .134, .176, .194, .176, .128, .094] : [.160, .176, .162, .216, .246, .218, .162, .112];
      const T = [[.004, W[0] * .8], [.012, W[0]], [.045, W[1]], [.12, W[2]], [.28, W[3]], [.40, W[4]], [.46, W[5]], [.53, W[6]], [.575, W[7]], [.585, .02]];
      const wrap = (y0, y1, a, len, k) => { const q = []; for (let i = 0; i <= 8; i++) { const y = Math.max(.012, lerp(y0, y1, i / 8)) + i * 1e-4; let j = 1; while (j < T.length - 1 && T[j][0] < y) j++; const u = (y - T[j - 1][0]) / (T[j][0] - T[j - 1][0]); q.push([y, lerp(T[j - 1][1], T[j][1], u) * k + .004]); } return lathe(q, Math.max(3, Math.round(len * 5)), .62, a - len / 2, len); };
      const tp = [part(lathe(T, 24, .62), jacket), f ? part(torus(.099, .032, 18), jacket, 0, .565, .0, Math.PI / 2 - .3, 0, 0, 1.05, .9, 1.1) : part(torus(.098, .014, 18), C.orange, 0, .572, .004, Math.PI / 2 - .22, 0, 0, 1.05, .84, 1), part(cyl(.065, .078, .15, 12), skin, 0, .625, .004, 0, 0, 0, 1, 1, .84)];
      if (f) tp.push(part(wrap(.27, .35, 0, 6.2832, 1.012), trim), part(wrap(.0, .55, 0, .07, 1.03), C.ink), part(ball(.115, 1.15, .95, .62), jacket, 0, .47, -.115), part(torus(.075, .026, 14), 0xc92a55, 0, .515, -.125, .5, 0, 0, 1.2, .8, 1));
      else {   // the shop host's navy T-shirt: white roller skate on the chest, a big one on the back
        const pr = new THREE.Shape(); pr.moveTo(-.5, 0); pr.lineTo(.42, 0); pr.quadraticCurveTo(.64, .04, .60, .28); pr.quadraticCurveTo(.5, .42, .16, .44); pr.lineTo(.10, .95); pr.lineTo(-.46, .95); pr.closePath();
        const print = (x, y, z, k, ry, rx) => { for (const [g, c, px, py] of [[new THREE.ShapeGeometry(pr, 4), C.ui, 0, 0], [new THREE.CircleGeometry(.17, 10), C.ui, -.32, -.20], [new THREE.CircleGeometry(.17, 10), C.ui, .36, -.20], [new THREE.PlaneGeometry(.62, .09), C.orange, -.05, .20]]) { g.scale(k, k, 1); g.translate(px * k, py * k, c === C.orange ? .004 : 0); g.rotateX(rx); g.rotateY(ry); const q = part(g, c, x, y, z), N = q.g.attributes.normal; for (let i = 0; i < N.array.length; i++) N.array[i] *= .01; tp.push(q); } };   // tiny normals = printed flat, never shaded
        print(0, .285, .158, .13, 0, -.10); print(0, .27, -.158, .17, Math.PI, .10);
      }
      if (f) for (const s of [-1, 1]) tp.push(part(box(.075, .013, .01), C.ink, s * W[2] * .72, .1, W[2] * .47, 0, s * .55, s * .55));
      B.torso = bone(tp);
      B.tail = bone([part(lathe([[-.15, .222 * K], [-.14, .226 * K], [-.02, .200 * K], [0, .192 * K]], 10, .66, Math.PI - 1.1, 2.2), jacket, 0, 0, .07), part(lathe([[-.155, .229 * K], [-.12, .227 * K]], 10, .665, Math.PI - 1.1, 2.2), trim, 0, 0, .07)]);

      const H = buildHead(f, skin);
      B.head = bone(H.hd, headMat); B.head.name = 'head'; B.torso.name = 'torso';
      B.faces = {}; for (const m of ['cool', 'focus', 'grin', 'pain']) B.faces[m] = tex(low ? 512 : 1024, low ? 384 : 768, (x, w, h) => { x.scale(w / 1024, h / 768); drawHead(x, f, m, hex(skin), hex(hair)); });
      if (faceMat) {
        for (const k in faceMat.userData.tex) faceMat.userData.tex[k].dispose();
        faceMat.dispose();
      }
      faceMat = toon({ map: B.faces.cool, mul: 0xdcb0a8, light: RIDER_LIGHT, hatch: .001, rim: 0 }); faceMat.userData.tex = B.faces;
      const face = new THREE.Mesh(merge([H.skin], true), faceMat); face.frustumCulled = false; B.head.add(face); contour(face);
      B.pony = f ? bone([part(ball(.06, 1, 1, 1), hair, 0, -.03, 0), part(torus(.04, .016, 10), C.skyTop, 0, -.02, 0, Math.PI / 2), part(lathe([[-.46, .008], [-.38, .045], [-.24, .076], [-.1, .066], [0, .036]], 10, .8), hair)]) : null;

      const boot = new THREE.Shape();
      boot.moveTo(-.17, .165); boot.lineTo(.2, .165); boot.quadraticCurveTo(.285, .175, .275, .25); boot.quadraticCurveTo(.25, .30, .13, .315);
      boot.lineTo(.075, .43); boot.lineTo(-.135, .45); boot.quadraticCurveTo(-.155, .32, -.185, .26); boot.closePath();
      for (const s of [1, -1]) {
        // legs: thigh mass, knee, calf. He wears wide shorts over bare calves, she wears slim trousers with a stripe.
        B.thigh.push(bone(f
          ? [part(lathe([[-L1 - .06, .02], [-L1 - .03, .062], [-L1, .076], [-.3, .088], [-.12, .108], [0, .104], [.07, .07], [.09, .01]], 14), pants), part(box(.012, .36, .035), C.ui, s * .092, -.24, 0, 0, 0, s * -.07), part(torus(.082, .012, 14), 0x22306c, 0, -L1 + .09, 0, Math.PI / 2 + .3)]
          : [part(lathe([[-L1 - .05, .02], [-L1 - .02, .066], [-L1 + .04, .078], [-.3, .088]], 14), skin), part(lathe([[-L1 + .035, .10], [-L1 + .04, .124], [-.28, .118], [-.1, .124], [0, .114], [.07, .075], [.09, .01]], 14), pants), part(torus(.121, .011, 16), 0x8c7c6e, 0, -L1 + .055, 0, Math.PI / 2), part(box(.03, .13, .12), 0xc2b39c, s * .112, -.25, 0, 0, 0, s * .03), part(box(.012, .3, .012), 0x8c7c6e, 0, -.2, .118, .03)]));
        B.shin.push(bone([
          part(lathe([[-L2 - .02, .05], [-L2 + .06, .052], [-.26, .066], [-.15, .086], [-.05, .076], [.02, .07], [.06, .02]], 14, 1.12), f ? pants : skin, 0, 0, -.012),
          part(lathe([[-L2 - .03, .062], [-L2 + .02, .066], [-L2 + .13, .072], [-L2 + .17, .078], [-L2 + .175, .06]], 14, 1.08), sock, 0, 0, -.006), part(torus(.074, .011, 14), C.pink, 0, -L2 + .11, -.006, Math.PI / 2), part(torus(.076, .011, 14), f ? C.pink : C.orange, 0, -L2 + .14, -.006, Math.PI / 2),
          // knee pad: strap, soft base, hard cap
          part(torus(.088, .017, 16), C.ink, 0, -.075, 0, Math.PI / 2), part(ball(.088, 1.0, 1.35, .62), C.ink, 0, -.01, .055), part(ball(.072, .98, 1.2, .62), pad, 0, -.005, .092), part(box(.075, .016, .014), C.ui, 0, -.012, .136)]));
        const eg = new THREE.ExtrudeGeometry(boot, { depth: .12, bevelEnabled: true, bevelThickness: .018, bevelSize: .014, bevelSegments: 2, curveSegments: 5 });
        eg.translate(0, 0, -.06); eg.rotateY(-Math.PI / 2);
        const sk = [part(eg, C.ui), part(box(.166, .05, .14), C.pink, 0, .36, -.04), part(box(.13, .045, .5), C.ink, 0, .14, .035),
          part(box(.165, .028, .27), C.pink, 0, .205, .01), part(cyl(.06, .07, .085, 10), C.lime, 0, .09, .335, -.45),
          part(box(.07, .08, .07), C.ink, 0, .105, .165), part(box(.07, .08, .07), C.ink, 0, .105, -.135)];
        for (let i = 0; i < 3; i++) sk.push(part(box(.085, .012, .016), C.ink, 0, .335 + i * .034, .125 - i * .017, -.9));
        B.skate.push(bone(sk));
        for (const z of [.175, -.15]) {
          const wp = [part(cyl(.02, .02, .2, 6), C.ink, 0, 0, 0, 0, 0, Math.PI / 2)];
          for (const x of [-.095, .095]) wp.push(part(cyl(.1, .1, .072, 14), C.cyan, x, 0, 0, 0, 0, Math.PI / 2),
            part(cyl(.036, .036, .08, 8), C.ink, x, 0, 0, 0, 0, Math.PI / 2), part(box(.078, .034, .034), C.ui, x, .062, 0));
          const a = bone(wp, wheelMat); a.userData = { z, i: s > 0 ? 0 : 1 }; B.ax.push(a);
        }
        // arms: deltoid, biceps, elbow, forearm belly, wrist guard
        B.up.push(bone([part(lathe([[-A1 - .05, .01], [-A1 - .03, .05], [-A1, .066], [-.2, .068], [-.08, .084], [0, .088], [.05, .066], [.078, .01]], 14), jacket, 0, 0, 0, 0, 0, 0, K, 1, K), part(torus(.068, .011, 12), seam, 0, -A1 + .045, 0, Math.PI / 2 + .35)].concat(f ? [part(torus(.073, .014, 14), trim, 0, -.17, 0, Math.PI / 2, 0, 0, K, K, 1.6)] : [part(torus(.070, .02, 14), trim, 0, -A1 + .01, 0, Math.PI / 2)])));
        const fo = bone([part(lathe([[-A2, .036], [-.22, .044], [-.1, .064], [-.03, .062], [.03, .05], [.05, .01]], 12), f ? jacket : skin), part(cyl(.056, .05, .105, 12), C.ink, 0, -A2 + .06, 0), part(torus(.055, .009, 12), f ? C.ui : C.orange, 0, -A2 + .085, 0, Math.PI / 2), part(box(.05, .095, .016), C.ui, 0, -A2 + .062, -.052)]);
        // Hands continue the forearm along -Y; the palm looks to +Z and the thumb sits on the side s (mirrored per hand).
        const hand = (c1, c2, spread, len, thumb, dc = 0) => {
          const ps = [part(lathe([[-.108, .012], [-.102, .040], [-.08, .049], [-.035, .046], [0, .037], [.02, .033], [.035, .012]], 12, .56), skin)];
          [.94, 1.06, 1, .82].forEach((k, i) => {
            const a1 = c1 + dc * i, a2 = c2 + dc * i * 1.5;
            const x = s * (.0365 - i * .0243), x1 = x * (1 + spread * .45), x2 = x * (1 + spread * .9), p = len * k, d = len * .82 * k;
            const y1 = -.1 - Math.cos(a1) * p, z1 = Math.sin(a1) * p;
            ps.push(beam([x, -.1, 0], [x1, y1, z1], .0135, .0132, skin, 6), beam([x1, y1, z1], [x2, y1 - Math.cos(a2) * d, z1 + Math.sin(a2) * d], .0132, .0112, skin, 6));
          });
          ps.push(beam([s * .034, -.03, .010], [s * thumb[0], thumb[1], thumb[2]], .0185, .0155, skin, 7), beam([s * thumb[0], thumb[1], thumb[2]], [s * thumb[3], thumb[4], thumb[5]], .0155, .0125, skin, 7));
          const h = bone(ps, handMat); h.position.y = -A2 - .006; h.scale.setScalar(f ? 1.14 : 1.28); h.name = 'hand' + (s > 0 ? 'L' : 'R'); fo.add(h); return h;
        };
        B.fist.push(hand(1.6, 3.0, 0, .040, [.048, -.078, .040, .004, -.090, .062]));
        B.curl.push(hand(.46, 1.35, .06, .046, [.060, -.068, .034, .054, -.106, .052], .12));
        B.grab.push(hand(.25, 1.40, .05, .046, [.052, -.055, .012, .061, -.078, .014]));   // fingers hook beneath the plate
        B.open.push(hand(.14, .40, .42, .051, [.080, -.056, .010, .112, -.086, .012], .05));
        B.fore.push(fo);
      }
      nameProbes();
    }
    // Clearance probes: the outermost vertices of every bone in 64 directions, so they follow the art without hand tuning.
    const DIRS = Array.from({ length: 64 }, (_, i) => { const y = 1 - (i + .5) / 32, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
    function probe(mesh, name) {
      const list = []; mesh.children.forEach(c => { if (c.isMesh && !c.geometry.isInstancedBufferGeometry && !c.name.startsWith('hand')) list.push(c.geometry); }); list.push(mesh.geometry);
      const set = new Map();
      for (const [x, y, z] of DIRS) {
        let top = -1e9, at = null;
        for (const g of list) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const d = p[i] * x + p[i + 1] * y + p[i + 2] * z; if (d > top + 1e-6) { top = d; at = [p[i], p[i + 1], p[i + 2]]; } } }
        set.set(at.join(), at);
      }
      const hull = [...set.values()], cells = new Map();   // near the coping the tube can sit between two extremes: `q` also covers the surface in 2.5 cm steps
      for (const g of list) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const c = [p[i], p[i + 1], p[i + 2]], k = c.map(v => Math.round(v * 40)).join(); if (!cells.has(k)) cells.set(k, c); } }
      if (name.startsWith('skate')) for (let z = -.2; z <= .29; z += .035) for (const x of [-.065, 0, .065]) hull.push([x, .115, z]);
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
    const PK = ['hip', 'hipZ', 'pitch', 'roll', 'twist', 'stag', 'wide', 'foot', 'ay', 'az', 'headP', 'headY', 'lx', 'ly', 'lz', 'rx', 'ry', 'rz', 'pole', 'ay0', 'az0', 'ay1', 'az1', 'gx', 'gy', 'gz', 'flex', 'hold', 'hold0', 'kn', 'kn1', 'splay', 'turn'];
    const cloth = { tail: 0, vtail: 0, pony: 0, vpony: 0 };
    const pose = {}, want = {}; let fresh = true, wheel = 0, flut = 0, squash = 0, squashV = 0;
    const qBody = new THREE.Quaternion(), qWant = new THREE.Quaternion(), lv = V(), qT = new THREE.Quaternion(), eul = new THREE.Euler();
    const shoulders = [V(), V()], hands = [V(), V()], ankles = [V(), V()], hipJ = V(), joint = V(), neck = V(), pole = V(), grip = V(), tG = V(), tH = V();

    // ───────── contact and clearance. All of it is presentation: the sim position stays the truth, `drawn` is the offset on screen.
    const deck = { off: V() }, rootPos = V(), push = V(), drawn = V(), hop = V();
    const WHEEL = .1 * SCALE, WHEEL_W = .036 * SCALE, AXLES = [.175, -.15], AXLE_MID = .0125, TOE = V(0, .0517, .3535), SKIN = .002, MARGIN = .006;
    const steps = dt => clamp(Math.ceil(dt * 240), 1, 16);   // springs run on fixed-size slices: same motion at 30, 60 and 144 Hz
    const feet = [0, 1].map(() => ({ at: V(), q: new THREE.Quaternion(), raise: V(), x: V(), y: V(), z: V() }));
    const hit = { d: 0, x: 0, y: 1, name: '' }, bA = V(), bB = V(), bC = V(), bD = V(), bE = V(), qInv = new THREE.Quaternion(), qF = new THREE.Quaternion(), mB = new THREE.Matrix4();
    let kind = null, grip01 = 0, look = 1;
    const note = (d, name) => { if (d < hit.d) { hit.d = d; hit.x = SD.x; hit.y = SD.y; hit.name = name; } };
    // A disc or wheel (radius r, half width w, axle a) touches along the surface normal at this distance from its centre.
    const reachOf = (a, r, w) => { const k = Math.abs(a.x * SD.x + a.y * SD.y); return r * Math.sqrt(Math.max(0, 1 - k * k)) + w * k; };
    const nearTube = (x, y) => Math.hypot(Math.abs(x) - COPE, y - TUBE_Y) < .85;
    const axes = f => { f.x.set(1, 0, 0).applyQuaternion(f.q); f.y.set(0, 1, 0).applyQuaternion(f.q); f.z.set(0, 0, 1).applyQuaternion(f.q); };
    const local = (f, x, y, z, out) => out.copy(f.at).addScaledVector(f.x, x * SCALE).addScaledVector(f.y, y * SCALE).addScaledVector(f.z, z * SCALE);
    function footHit(f, i, ox, oy) {
      const side = i ? 'R' : 'L';
      for (const z of AXLES) for (const x of [-.095, .095]) { local(f, x, .1, z, bA); solid(bA.x + ox, bA.y + oy); note(SD.d - reachOf(f.x, WHEEL, WHEEL_W) - SKIN, 'wheel' + side); }
      local(f, TOE.x, TOE.y, TOE.z, bA); solid(bA.x + ox, bA.y + oy); bB.copy(f.y).multiplyScalar(.9).addScaledVector(f.z, -.435); note(SD.d - reachOf(bB, .07 * SCALE, 0) - SKIN, 'toestop' + side);
      const p = nearTube(f.at.x + ox, f.at.y + oy) ? B.boots[i].q : B.boots[i].p; for (let k = 0; k < p.length; k += 3) { local(f, p[k], p[k + 1], p[k + 2], bA); note(solid(bA.x + ox, bA.y + oy) - SKIN, 'skate' + side); }
    }
    function boneHit(b, ox, oy) {
      const e = b.mesh.matrixWorld.elements; if (solid(e[12] + ox, e[13] + oy) > 1) return;
      const p = nearTube(e[12] + ox, e[13] + oy) ? b.q : b.p;
      for (let k = 0; k < p.length; k += 3) note(solid(e[0] * p[k] + e[4] * p[k + 1] + e[8] * p[k + 2] + e[12] + ox, e[1] * p[k] + e[5] * p[k + 1] + e[9] * p[k + 2] + e[13] + oy) - (fall.kind === 'tumble' ? .025 : MARGIN), b.name);   // a tumbling head is round, its probes are not
    }
    // Rolls one skate on the surface: every axle end is dropped onto the ground below it, the plate follows the four of them.
    function fitFoot(f, i) {
      const s = i ? -1 : 1, up = kind !== 'ramp', b = bC.copy(rootPos).add(deck.off);
      const under = p => up ? sdSet(p.y - H, 0, 1) : ride(p.x, p.y);
      const frame = () => {   // body heading laid onto the surface at SD
        f.y.set(SD.x, SD.y, 0);
        f.z.copy(Z_).applyQuaternion(qBody); f.z.addScaledVector(f.y, -f.z.dot(f.y)).normalize(); f.x.crossVectors(f.y, f.z);
      };
      under(b); frame(); f.at.copy(b).addScaledVector(f.x, s * pose.wide * SCALE).addScaledVector(f.z, s * pose.stag * SCALE);
      under(f.at); f.at.x -= SD.x * SD.d; f.at.y -= SD.y * SD.d; frame();
      f.z.addScaledVector(f.x, s * .03).normalize(); f.x.crossVectors(f.y, f.z);
      bA.set(0, 0, 0); bB.set(0, 0, 0); bD.set(0, 0, 0);   // sum, front minus rear, left minus right
      for (const z of AXLES) for (const x of [-.095, .095]) {
        local(f, x, .1, z, bE);
        under(bE); const lift = reachOf(f.x, WHEEL, WHEEL_W) + SKIN - SD.d; bE.x += SD.x * lift; bE.y += SD.y * lift;
        bA.addScaledVector(bE, .25); bB.addScaledVector(bE, z > 0 ? 1 : -1); bD.addScaledVector(bE, x > 0 ? 1 : -1);
      }
      f.z.copy(bB).normalize(); f.y.crossVectors(f.z, bD).normalize(); f.x.crossVectors(f.y, f.z);
      f.at.copy(bA).addScaledVector(f.z, -AXLE_MID * SCALE).addScaledVector(f.y, -.1 * SCALE).add(hop);
      f.q.setFromRotationMatrix(mB.makeBasis(f.x, f.y, f.z));
    }
    const toBody = v => v.sub(rider.position).applyQuaternion(qInv).multiplyScalar(1 / SCALE);
    const place = (m, parent) => { m.updateMatrix(); m.matrixWorld.multiplyMatrices(parent.matrixWorld, m.matrix); };

    // ───────── coping tricks. The renderer stages them around the tube: `cop` says how the body stands, `on` where each skate or hand touches.
    // Directions are mixes of in (toward the ramp), T (travel along the coping), up and cam (toward the viewer). Poses are written for a free
    // left leg and mirrored when the other side has to lead.
    const cop = { on: false, trick: '', g: 1, d: 1, up: V(), face: V(), feet: [null, null], plant: [false, false], len: .9, mir: false, wall: V(), T: V(), hand: V() };
    const mixer = { key: '', k: 0, fresh: false, root: V(), q: new THREE.Quaternion(), foot: [V(), V()], fq: [new THREE.Quaternion(), new THREE.Quaternion()] };
    const CAMZ = V(0, 0, 1), qBase = new THREE.Quaternion(), qI1 = new THREE.Quaternion(), rootWas = V(), qWas = new THREE.Quaternion(), footWas = [V(), V()], footQ = [new THREE.Quaternion(), new THREE.Quaternion()];
    const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
    let turnFrom = 0, trickWas = '';
    // A landing that went wrong. 'stumble': wheels down but crooked, the body turns the missing degrees back within 0.4 s.
    // 'tumble': the rotation the rider still had goes on, over the back or around the knees, and dies out into the knee slide.
    const fall = { kind: '', t: 0, T: .4, fresh: false, side: 1, flip: false, yaw: 0, pitch: 0, over: 0, k: 0, n: V(), root: V(), off: V(), rel: new THREE.Quaternion() }, spun = { yaw: 0, pitch: 0 };
    const qStand = new THREE.Quaternion(), qTurn = new THREE.Quaternion(), fA = V(), fB = V(), away = (v, m) => v - Math.round(v / m) * m;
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
      const mid = .85 * SCALE; fall.off.copy(n).multiplyScalar((fall.flip ? lerp(1.0, .72, smooth(u * 1.6)) * SCALE : mid) - gap).addScaledVector(fA.copy(Y_).applyQuaternion(qWant), -mid);
      if (first) fall.root.copy(rootWas).sub(push).sub(rootPos).sub(fall.off);
      fall.off.multiplyScalar(fall.k).addScaledVector(fall.root, 1 - smooth(fall.t / .2));
    }
    function stageCoping(st, w) {
      const L = st.lip || {}, on = st.mode === 'grind' || st.mode === 'lip'; cop.on = on; if (!on) { trickWas = ''; return; }
      const g = num(st.pos.x, 1) < 0 ? -1 : 1, d = num(L.dir, 0) || (num(st.vz, num(st.vel.z, 1)) < 0 ? -1 : 1), t = num(L.t, 1), p = clamp(num(L.progress, 1), 0, 1), back = !!L.fakie, trick = L.trick || 'fifty';
      if (trick !== trickWas) { turnFrom = p; trickWas = trick; }
      const I = cop.wall.set(-g, 0, 0), T = cop.T.set(0, 0, d), up = cop.up.set(0, 1, 0), face = cop.face, sway = Math.sin(U.uTime.value * 3.1);
      cop.trick = trick; cop.g = g; cop.d = d; cop.plant[0] = cop.plant[1] = false; cop.len = .9; let lead = T;
      const h = L.hand && Number.isFinite(L.hand.z) ? L.hand : null; cop.hand.set(h && Number.isFinite(h.x) ? h.x : g * COPE, TUBE_Y + TUBE_R, h ? h.z : num(st.pos.z, 0));
      const F = V().copy(T).multiplyScalar(back ? -1 : 1), out = V().copy(I).negate();
      const arms = (lx, ly, lz, rx, ry, rz) => { w.lx = lx; w.ly = ly + sway * .02; w.lz = lz; w.rx = rx; w.ry = ry - sway * .02; w.rz = rz; };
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
          face.copy(out).addScaledVector(CAMZ, .8); up.addScaledVector(I, .10); body(1.16, -.06, .20, sway * .07, 0, -.12, .3); arms(.76, 1.52 + sway * .16, .06, -.76, 1.52 - sway * .16, .06);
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
        case 'handplant': case 'invert': case 'deathdrop': {
          const inv = trick === 'invert', drop = trick === 'deathdrop', swing = Math.sin(Math.PI * p);
          const tilt = drop ? lerp(1.42, .9, smooth((p - .75) / .25)) : inv ? .5 + .86 * smooth(t / .22) : .18 + .55 * swing;   // 0 = lying out over the ramp, pi/2 = upside down
          up.copy(I).multiplyScalar(Math.cos(tilt)).y = -Math.sin(tilt);
          face.set(0, 1, 0).multiplyScalar(Math.cos(tilt)).addScaledVector(I, Math.sin(tilt));   // belly side while going up the wall
          const roll = V().crossVectors(up, face), sg = roll.z < 0 ? -1 : 1, a = drop ? Math.PI : inv ? Math.PI / 2 * smooth(t / .16) : Math.PI * smooth(p);
          face.multiplyScalar(Math.cos(a)).addScaledVector(roll, Math.sin(a) * sg); lead = null;
          if (drop) {   // turned to the viewer, so both arms and the tuck read
            face.addScaledVector(CAMZ, 1.6);
            const kn = smooth(p / .35) * smooth((1 - p) / .3); cop.plant[0] = cop.plant[1] = true; cop.len = .74;
            body(lerp(1.16, .82, kn), 0, lerp(-.05, .28, kn), 0, 0, -.75, 0); cop.feet = [free(.12, lerp(.36, .66, kn), lerp(-.04, .22, kn), .5), free(-.12, lerp(.36, .58, kn), lerp(-.04, .14, kn), .5)];
            break;
          }
          // the hand on the deck side carries the body, the other one is free over the ramp
          const left = V().crossVectors(up, V().copy(roll).multiplyScalar(sg)).dot(I) > 0; cop.plant[left ? 1 : 0] = true; cop.mir = !left;
          if (inv) { body(1.0, 0, .06, .10, 0, -.45, 0); cop.feet = [free(.36, 1.00, .14, .35, -.20), free(-.20, .30, 0, .55)]; w.hold0 = 1; w.kn = 1.3; arms(.5, 1.0, .1, -.3, 1.9, 0); }
          else { body(.78, -.05, .42, .12, 0, -.45, 0); cop.feet = [free(.14, .80, 0, .3), free(-.14, .80, 0, .3)]; w.kn = w.kn1 = .5; arms(.80, 1.72, .12, -.3, 1.9, 0); }
          break; }
        default:           // 50-50: low, both skates in line, arms level
          face.copy(F).addScaledVector(I, .55); lead = I; up.addScaledVector(I, .06); body(.80, -.12, .50, 0, 0, -.35, -.15); arms(.68, 1.44, .16, -.68, 1.44, .10);
          cop.feet = [truck(.31, F), truck(-.31, F)];
      }
      up.normalize(); face.addScaledVector(up, -face.dot(up)).normalize();
      const lx = V().crossVectors(up, face); if (lead) cop.mir = lx.dot(lead) < 0; else if (!cop.plant[0] || cop.plant[1]) if (!cop.plant[1] || cop.plant[0]) cop.mir = false;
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
    const REST = { truck: [0, .078, AXLE_MID], plate: [0, .1175, AXLE_MID], back: [0, .078, -.15], edge: [-.065, .118, .02], toe: [0, .0517, .3535], deck: [0, 0, AXLE_MID] };
    function fitCoping(f, i) {
      const c = cop.feet[i];
      if (c.at === 'free') {
        f.q.setFromEuler(eul.set(c.pitch, 0, c.roll)); f.at.set(0, -ANK, 0).applyQuaternion(f.q); f.at.x += c.x; f.at.y += c.y; f.at.z += c.z;
        f.at.multiplyScalar(SCALE).applyQuaternion(qBody).add(rider.position); f.q.premultiply(qBody); return;
      }
      const r = REST[c.at], along = c.at === 'plate' || c.at === 'toe' ? CAMZ : c.dir;
      f.z.copy(c.dir).normalize(); f.y.copy(Y_); f.x.crossVectors(f.y, f.z); f.q.setFromRotationMatrix(mB.makeBasis(f.x, f.y, f.z)).multiply(qF.setFromEuler(eul.set(c.pitch, 0, c.roll)));
      bA.set((c.at === 'edge' ? (i ? -1 : 1) : 1) * r[0], r[1], r[2]).multiplyScalar(SCALE).applyQuaternion(f.q);
      if (c.at === 'toe') { sdSet(0, 0, 1); bB.set(0, .9, -.435).applyQuaternion(f.q); bA.y -= reachOf(bB, .07 * SCALE, 0); }
      f.at.set(cop.g * COPE, c.at === 'deck' ? H : TUBE_Y + TUBE_R, rootPos.z).addScaledVector(along, (c.z || 0) * SCALE).sub(bA);
      if (c.at === 'deck') { f.at.addScaledVector(c.dir, c.x * SCALE); f.at.y += c.lift; }
    }

    // Head and arms of a turning body sweep over the coping. The flight and the turn are known, so the body makes room beforehand:
    // the rest of the air is played ahead, and the shift toward the middle of the pipe starts early enough to stay slow.
    const lead = { x: 0, v: 0, yr: 0, pr: 0 }, sweep = [], qAhead = new THREE.Quaternion(), qRoot = new THREE.Quaternion(), LEAD_V = 1.9, GRAV = 9.81;
    function makeRoom(st, dt) {
      let want = 0;
      if (st.mode === 'air' && num(st.apex, 0) > .15) {
        const g = num(st.pos.x, 1) < 0 ? -1 : 1, pace = num(st.pace, 1), vy = num(st.vel.y, 0), up = Math.max(0, num(st.airHeight, 0)), h = .45 + .5 * num(st.leg, 1);
        const v0 = Math.sqrt(vy * vy + 2 * GRAV * up), end = (vy + v0) / GRAV, yaw = num(st.yaw, 0), pitch = num(st.pitch, 0), yr = num(st.yawRate, 0), pr = num(st.pitchRate, 0), gain = (now, was) => now * was >= 0 && Math.abs(now) > Math.abs(was) + .05 ? clamp((now - was) / Math.max(dt, .004) / pace, -60, 60) : 0;   // still winding up
        const ya = gain(yr, lead.yr), pa = gain(pr, lead.pr), turned = (rate, a, T) => { const w = Math.min(T, .07); return rate * T + a * w * (T - w / 2); }, coast = (rate, T) => { const w = Math.min(T, Math.abs(rate) / 120); return rate * w - Math.sign(rate) * 60 * w * w; }; lead.yr = yr; lead.pr = pr;
        qRoot.copy(qWant).multiply(qI1.setFromAxisAngle(Y_, -yaw)).multiply(qI1.setFromAxisAngle(X_, pitch));
        sweep.length = 0; mB.copy(rider.matrixWorld).invert();
        const take = b => { mT.multiplyMatrices(mB, b.mesh.matrixWorld); const e = mT.elements, q = b.p; for (let k = 0; k < q.length; k += 3) sweep.push((e[0] * q[k] + e[4] * q[k + 1] + e[8] * q[k + 2] + e[12]) * SCALE, (e[1] * q[k] + e[5] * q[k + 1] + e[9] * q[k + 2] + e[13]) * SCALE, (e[2] * q[k] + e[6] * q[k + 1] + e[10] * q[k + 2] + e[14]) * SCALE); };
        B.core.forEach(take); B.knees.forEach(take); for (const a of B.arms) for (const b of a) if (b.mesh.visible) take(b);
        const ends = pitch + pr * end, crash = Math.abs(away(ends, Math.PI * 2)) > .7 ? .2 : 0, stop = end / pace + crash;   // upside down at the touchdown: the tumble needs room as well
        for (const held of yr || pr ? [1, 0] : [1]) for (let i = 0; i <= 14; i++) {   // the turn goes on, or the key is let go now
          const t = Math.min(i * .035, stop), T = t * pace, late = Math.max(0, T - end) * (Math.sign(pr || pitch) * Math.max(0, 7 - (held ? Math.abs(pr) : 0)));   // real and physical seconds ahead
          qAhead.copy(qRoot).multiply(qI1.setFromAxisAngle(X_, -(pitch + (held ? turned(pr, pa, T) : coast(pr, T)) + late))).multiply(qI1.setFromAxisAngle(Y_, yaw + (held ? turned(yr, ya, T) : coast(yr, T)))); mT.makeRotationFromQuaternion(qAhead);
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

    function poseRider(st, dt, snap) {
      const side = num(st.pos.x, 7) < 0 ? -1 : 1, onDeck = st.phase === 'ready' && Math.abs(num(st.pos.x, 7)) < COPE + .4;
      rootPos.set(num(st.pos.x, 0), num(st.pos.y, 0), num(st.pos.z, 0));
      if (onDeck) { deck.off.set(side * (COPE + .74) - rootPos.x, H - rootPos.y, 0); }
      else if (snap) deck.off.set(0, 0, 0); else deck.off.multiplyScalar(1 - ease(24, dt));
      const n = tA.set(num(st.n.x, 0), num(st.n.y, 1), num(st.n.z, 0)).normalize();
      if (onDeck) n.set(0, 1, 0);
      const f = onDeck ? tB.set(-side, 0, .25 + titleMix * 2.4) : tB.set(num(st.fwd.x, -1), num(st.fwd.y, 0), num(st.fwd.z, 0)); f.addScaledVector(n, -f.dot(n));
      if (f.lengthSq() < 1e-6) f.set(0, 0, 1).addScaledVector(n, -n.z); f.normalize();
      basis.makeBasis(tC.crossVectors(n, f), n, f); qWant.setFromRotationMatrix(basis);
      const air = st.mode === 'air', bail = st.mode === 'bail', grind = st.mode === 'grind' || st.mode === 'lip', ready = st.phase === 'ready';
      if (air) { fall.kind = ''; spun.yaw = num(st.yawRate, 0); spun.pitch = num(st.pitchRate, 0); }
      if (snap || grind || ready || (fall.kind === 'tumble') !== bail) fall.kind = '';
      if (fall.kind) stageFall(st, dt); else { fall.k = 0; fall.off.set(0, 0, 0); }
      if (snap || fall.kind || air && deck.off.lengthSq() < .004) qBase.copy(qWant); else qBase.slerp(qWant, ease(bail ? 30 : deck.off.lengthSq() > .004 ? 24 : 90, dt));

      const t = U.uTime.value, leg = clamp(num(st.leg, .7), 0, 1), tuck = clamp(num(st.tuck, 0), 0, 1), lean = num(st.lean, 0), w = want;
      lv.set(num(st.vel.x, 0), num(st.vel.y, 0), num(st.vel.z, 0)); const pace = clamp(num(st.pace, 1), .5, 3), speed = lv.length() * pace;
      w.hip = lerp(.62, 1.23, leg); w.hipZ = -.24 * (1 - leg); w.pitch = lerp(1.0, .16, leg); w.roll = -lean * .25; w.twist = 0;
      w.stag = .17; w.wide = .145; w.foot = 0; w.ay = 0; w.az = 0; w.headP = -w.pitch * .72; w.headY = 0; w.pole = w.ay0 = w.az0 = w.ay1 = w.az1 = w.hold = w.hold0 = w.kn = w.kn1 = w.splay = w.turn = 0;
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
        const b = Math.sin(t * 5.2); w.stag = .15; w.wide = .19;
        if (B.female) {   // weight on one leg, hand on the hip, chin up
          w.hip = 1.13 + b * .012; w.hipZ = -.03; w.pitch = .10; w.roll = -.10; w.twist = .16; w.headP = -.08; w.headY = -.2 + Math.sin(t * .8) * .35;
          w.lx = .33; w.ly = 1.20 + b * .012; w.lz = -.02; w.gx = -.6; w.gz = -.8; w.rx = -.40; w.ry = 1.02 - b * .02; w.rz = .10;
        } else {          // loose knees, nodding to the beat, now and then a fist for the crowd
          const cheer = clamp(Math.sin(t * .9) * 3 - 1.6, 0, 1), nod = Math.abs(b);
          w.hip = 1.08 - nod * .03; w.hipZ = -.08; w.pitch = .30; w.headP = -.26 + nod * .12; w.headY = Math.sin(t * .7) * .4; w.twist = -.12;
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
        const k = Math.min(1, num(st.bail && st.bail.t, 1) * 3), wob = Math.sin(t * 22) * .08 * Math.min(1, speed / 3);
        w.hip = .53; w.hipZ = -.06; w.pitch = lerp(.7, -.85, k); w.headP = .45; w.headY = .55; w.twist = -.2; w.stag = .12; w.wide = .17; w.ay = -.12; w.az = -.47; w.foot = 1.25; w.pole = 1; w.roll = .5 * k + wob;
        // right hand braces low behind the hip, left one flails overhead
        w.lx = .46; w.ly = 1.34 + wob * 2; w.lz = .02; w.rx = -.45; w.ry = .17; w.rz = -.50; w.gx = 0; w.gy = -.6; w.gz = 1; w.flex = .4;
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
      stageCoping(st, w);
      // Every change of stance (on, off, or variant) carries the drawn pose over and lets it die out within 0.11 s.
      const key = cop.on ? cop.trick : 'free';
      if (cop.on) { basis.makeBasis(tC.crossVectors(cop.up, cop.face), cop.up, cop.face); qBase.setFromRotationMatrix(basis); }
      const was = mixer.key, swap = !snap && key !== was && (cop.on || mixer.cop); mixer.key = key; mixer.cop = cop.on;
      if (snap) mixer.k = 0; else if (swap) { mixer.k = 1; mixer.fresh = true; mixer.q.copy(qWas).multiply(qI1.copy(qBase).invert()); } else mixer.k = Math.max(0, mixer.k - dt / .11);
      const carry = smooth(mixer.k); qBody.identity().slerp(mixer.q, carry).multiply(qBase); if (!carry) qBody.copy(qBase); if (Math.abs(num(pose.turn, 0)) > .002) qBody.multiply(qI1.setFromAxisAngle(Y_, pose.turn));
      rider.quaternion.copy(qBody); qInv.copy(qBody).invert();
      for (const k of PK) pose[k] = snap || pose[k] === undefined ? w[k] : pose[k] + (w[k] - pose[k]) * ease(k === 'hip' ? 60 : k[0] === 'l' || k[0] === 'r' ? 28 : 32, dt);
      const sub = steps(dt), h = dt / sub;
      for (let i = 0; i < sub; i++) { squashV += (-squash * 720 - squashV * 42) * h; squash += squashV * h; }
      const P = pose, hipY = Math.max(.52, P.hip - squash);
      // cloth lags the body: follow local airflow
      lv.applyQuaternion(qInv); flut += dt * (6 + speed * 3.4);
      const flow = clamp(lv.z * pace * .12, -.5, 1.25), lift = clamp(-lv.y * pace * .16, -.3, 1.5);
      const spring = (k, target, stiff, dampK) => { for (let i = 0; i < sub; i++) { cloth['v' + k] += ((target - cloth[k]) * stiff - cloth['v' + k] * dampK) * h; cloth[k] += cloth['v' + k] * h; } if (snap) { cloth[k] = target; cloth['v' + k] = 0; } return cloth[k]; };
      const tailA = spring('tail', P.pitch * .35 + .22 + Math.max(0, flow) + Math.max(0, lift), 200, 16) + Math.sin(flut) * .18 * Math.min(1, speed / 4);
      const ponyA = B.pony ? spring('pony', .45 + flow + lift, 140, 12) + Math.sin(flut * .8) * .2 : 0;
      const spread = (air && tuck < .5) || bail || grind;
      const state = [w.hold0 ? 'grab' : spread || st.grab ? 'open' : 'curl', w.hold ? 'grab' : spread ? 'open' : 'curl'];
      for (let i = 0; i < 2; i++) if (cop.on && cop.plant[i]) state[i] = 'curl';
      if (!ready && !air && !bail && !grind && leg < .3) state[0] = state[1] = 'fist';
      const HANDS = ['fist', 'curl', 'open', 'grab'];
      for (let i = 0; i < 2; i++) for (const k of HANDS) B[k][i].visible = state[i] === k;
      faceMat.uniforms.uMap.value = B.faces[bail ? 'pain' : st.mode === 'lip' ? (cop.trick === 'toestall' ? 'cool' : 'focus') : fall.k ? 'pain' : air ? (st.legTrick === 'zen' ? 'cool' : st.grab || tuck < .5 ? 'grin' : 'focus') : grind ? 'grin' : !ready && leg < .45 ? 'focus' : 'cool'];
      const r = lv.z * pace * dt / WHEEL; wheel = (wheel + (cop.on ? 0 : air ? speed * dt * 5 : r)) % 6.2832;

      const now = onDeck ? 'deck' : cop.on ? 'coping' : st.mode === 'ground' && deck.off.lengthSq() < .01 ? 'ramp' : null;
      if (snap) grip01 = now ? 1 : 0; else if (swap && !now) grip01 = 0; else if (now && now !== kind) grip01 = cop.on || swap ? 1 : 0; else grip01 = clamp(grip01 + (now ? dt / .05 : -dt / .05), 0, 1);
      if (now) kind = now;
      hop.multiplyScalar(snap ? 0 : Math.exp(-dt / .035)); if (arc) { ride(rootPos.x, rootPos.y); hop.set(SD.x, SD.y, 0).multiplyScalar(arc * (pv180.kind === 'kickturn' ? .07 : .12)); }

      function solve() {
        rider.position.copy(rootPos).add(deck.off).add(hop).add(fall.off); rider.position.x -= side * lead.x;
        if (cop.on) {
          rider.position.set(cop.g * COPE, H, rootPos.z); const n = (cop.plant[0] ? 1 : 0) + (cop.plant[1] ? 1 : 0);
          if (n) {   // hang the body on the planted arm: the shoulder stands over the hand, everything else follows
            eul.set(P.pitch, P.twist, P.roll); qT.setFromEuler(eul); tB.set(0, 0, 0);
            for (let i = 0; i < 2; i++) if (cop.plant[i]) tB.add(tA.set((i ? -1 : 1) * (B.female ? .163 : .197), SH - .04, 0).applyQuaternion(qT).multiplyScalar(1 / n));
            tB.x += -lean * .05; tB.y += hipY + .04; tB.z += P.hipZ; tB.multiplyScalar(SCALE).applyQuaternion(qBase);
            rider.position.copy(cop.hand).addScaledVector(cop.wall, .10 + .16).sub(tB); rider.position.y += .06 + cop.len * (A1 + A2) * SCALE;
          }
        }
        if (mixer.fresh) mixer.root.subVectors(rootWas, rider.position); rider.position.addScaledVector(mixer.root, carry).add(push); rider.updateMatrix(); rider.matrixWorld.copy(rider.matrix);
        hipJ.set(-lean * .05, hipY, P.hipZ);
        for (let i = 0; i < 2; i++) {   // skates first: free pose, blended onto the ground, then lifted clear of coping and walls
          const s = i ? -1 : 1, f = feet[i];
          qF.setFromEuler(eul.set(P.foot + (air ? .05 + s * .12 : 0) - (i ? P.az1 : P.az0) * 1.6, s * (air ? .12 : .03), s * P.splay));
          if (grip01 > 0) cop.on ? fitCoping(f, i) : fitFoot(f, i);
          if (grip01 < 1) {
            tA.set(0, -ANK, 0).applyQuaternion(qF); tA.x += s * P.wide; tA.y += ANK + P.ay + (i ? P.ay1 : P.ay0); tA.z += s * P.stag + P.az + (i ? P.az1 : P.az0);
            tA.multiplyScalar(SCALE).applyQuaternion(qBody).add(rider.position); qF.premultiply(qBody);
            if (grip01 > 0) { f.at.lerp(tA, 1 - grip01); f.q.slerp(qF, 1 - grip01); } else { f.at.copy(tA); f.q.copy(qF); }
          }
          if (mixer.fresh) { mixer.foot[i].subVectors(footWas[i], f.at); mixer.fq[i].copy(footQ[i]).multiply(qI1.copy(f.q).invert()); }
          if (carry) { f.at.addScaledVector(mixer.foot[i], carry); f.q.premultiply(qI1.identity().slerp(mixer.fq[i], carry)); }
          axes(f); f.raise.set(0, 0, 0);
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
        B.tail.position.set(0, .03, -.075).applyQuaternion(tq).add(B.torso.position); B.tail.quaternion.setFromAxisAngle(X_, tailA);
        if (B.pony) { B.pony.position.set(0, .2, -.17).applyQuaternion(B.head.quaternion).add(neck); B.pony.quaternion.setFromAxisAngle(X_, ponyA); }
        for (let i = 0; i < 2; i++) {
          const s = i ? -1 : 1, an = ankles[i], f = feet[i];
          joint.set(hipJ.x + s * .088, hipJ.y - .02, hipJ.z);
          pole.set(s * (.12 + (i ? P.kn1 : P.kn)), -.75 * P.pole, 1); ik(joint, an, L1, L2, pole, tC);
          setBone(B.thigh[i], joint, tC, Z_); setBone(B.shin[i], tC, an, P.pole > .5 ? tB.set(0, -1, .3) : Z_);
          const sk = B.skate[i]; sk.quaternion.copy(qInv).multiply(f.q);
          sk.position.set(0, -ANK, 0).applyQuaternion(sk.quaternion).add(an); f.at.copy(sk.position).multiplyScalar(SCALE).applyQuaternion(qBody).add(rider.position);
          for (const a of B.ax) if (a.userData.i === i) {
            a.position.set(0, .1, a.userData.z).applyQuaternion(sk.quaternion).add(sk.position);
            a.quaternion.copy(sk.quaternion).multiply(qT.setFromAxisAngle(X_, wheel));
          }
          const sh = shoulders[i].set(s * (B.female ? .163 : .197), SH - .04, 0).applyQuaternion(tq).add(B.torso.position);
          const pin = cop.on && cop.plant[i], goal = hands[i]; i ? goal.set(P.rx, P.ry, P.rz) : goal.set(P.lx, P.ly, P.lz);
          if (pin) {   // palm on top of the tube, fingers over the far side
            const both = cop.plant[0] && cop.plant[1] ? (shoulders[i].dot(tB.copy(CAMZ).applyQuaternion(qInv)) > 0 ? .34 : -.34) : 0;
            toBody(goal.copy(cop.hand).addScaledVector(cop.wall, .125).addScaledVector(CAMZ, both * SCALE)); goal.addScaledVector(tB.copy(Y_).applyQuaternion(qInv), .04);
          } else if (!ready && !bail && !cop.on) goal.y += (hipY - P.hip) * .6;
          const hold = pin ? 0 : i ? P.hold : P.hold0, arm = B.arms[i], brace = bail && i ? Math.min(1, num(st.bail && st.bail.t, 1) * 6) * (1 - fall.k) : 0;
          for (let n = 0; n < 5; n++) {   // a hand that would reach into the ramp slides along it instead; the bracing hand is laid onto it
            const ha = tA.copy(goal); pole.set(s * .7, -.5, -.8); grip.set(s * P.gx, P.gy, P.gz); if (pin) { grip.copy(cop.wall).applyQuaternion(qInv); pole.copy(cop.wall).multiplyScalar(-.6).addScaledVector(CAMZ, .5).applyQuaternion(qInv); }
            ik(sh, ha, A1, A2, pole, tC);
            if (hold > .02) {   // wrap the hand around the outside of the boot: fingertips meet the grip point, wrist stays straight
              const free = tG.copy(ha), at = tH.set(s * .114, .151, .018).applyQuaternion(sk.quaternion).add(sk.position), reach = .134 * B.grab[i].scale.x / 1.28;
              for (let k = 0; k < 4; k++) { ha.sub(tC).normalize().multiplyScalar(-reach).add(at); ha.lerp(free, 1 - hold); ik(sh, ha, A1, A2, pole, tC); }
              grip.lerp(tH.set(-s, -.12, 0).applyQuaternion(sk.quaternion), hold);
            }
            setBone(B.up[i], sh, tC, Z_); setBone(B.fore[i], tC, ha, grip);
            const flex = clamp(P.flex * (1 - hold), -.5, .6), palm = B[state[i]][i]; for (const k of HANDS) B[k][i].rotation.set(flex, 0, 0);
            if (pin) {   // palm down, fingers over the far side of the tube, whatever the forearm does
              bE.copy(cop.wall).applyQuaternion(qInv); bD.copy(Y_).applyQuaternion(qInv); mB.makeBasis(bC.crossVectors(bE, bD.negate()), bE, bD); palm.quaternion.copy(B.fore[i].quaternion).invert().multiply(qF.setFromRotationMatrix(mB));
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
      const keep = snap ? 0 : Math.exp(-dt / (bail ? .15 : .06)); tA.copy(feet[0].raise).add(feet[1].raise).multiplyScalar(snap ? 0 : .5 * (1 - keep)); push.multiplyScalar(bail ? keep : Math.max(keep, 1 - 2.4 * dt / Math.max(1e-6, push.length()))).add(tA);
      const slide = bail ? Math.min(1, num(st.bail && st.bail.t, 1) * 4) * (1 - fall.k) : 0;
      for (let pass = 0, last = bail ? 11 : 4; pass <= last; pass++) {
        solve(); let ox = 0, oy = 0;
        if (slide && !pass) { hit.d = 1; for (const b of B.knees) boneHit(b, 0, 0); if (hit.d < 1) { ox = -hit.x * hit.d * slide; oy = -hit.y * hit.d * slide; } }   // knee pads glide on the surface
        for (let k = 0; k < 8; k++) {
          hit.d = 0; for (const b of B.core) boneHit(b, ox, oy); for (const b of B.knees) boneHit(b, ox, oy);
          for (let i = 0; i < 2; i++) { boneHit(B.arms[i][0], ox, oy); boneHit(B.arms[i][1 + HANDS.indexOf(state[i])], ox, oy); footHit(feet[i], i, ox, oy); }
          if (hit.d > -1e-4) break; ox -= hit.x * hit.d; oy -= hit.y * hit.d;
        }
        const far = Math.hypot(ox, oy); if (far < 5e-4) break;
        push.x += ox; push.y += oy; if (pass === last) { rider.position.x += ox; rider.position.y += oy; }
      }
      drawn.subVectors(rider.position, rootPos); rootWas.copy(rider.position); qWas.copy(qBody); for (let i = 0; i < 2; i++) { footWas[i].copy(feet[i].at); footQ[i].copy(feet[i].q); }
    }

    // ───────── shadow decal, bent to the transition
    const BEND = `
      vec4 bent(mat4 m, vec3 p){ // column 1 length = curvature factor, column 0 = ramp tangent
        float lx = p.x * length(m[0].xyz), k = length(m[1].xyz);
        return vec4(m[3].xyz + m[0].xyz * p.x + m[2].xyz * p.z + m[1].xyz / k * (lx * lx / 8. * k + .025), 1.);
      }`;
    const shadow = add((() => { const g = new THREE.CircleGeometry(1, 40); g.rotateX(-Math.PI / 2); return g; })(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide, uniforms: Object.assign({ uA: { value: .8 } }, U),
      vertexShader: BEND + 'varying vec2 vP; varying float vCut; void main(){ vP = position.xz; vec4 w = bent(modelMatrix, position); vCut = abs(normalize(modelMatrix[1].xyz).y) < .9 ? w.y - 4.46 : -1.; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uDpr, uA; varying vec2 vP; varying float vCut; ${HALFTONE}
        void main(){ if (vCut > 0.) discard; float r = length(vP), a = r < .74 ? 1. : smoothstep(.10, -.10, length(fract(mat2(.7071,-.7071,.7071,.7071) * vP * 15.) - .5) - .5 * (1. - (r - .74) / .26)); if (a < .4) discard; gl_FragColor = vec4(.086,.07,.14, uA); }`,
    }), 1);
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
    const cueBand = add((() => { const g = new THREE.PlaneGeometry(1, 1, 16, 1); g.translate(.5, 0, 0); return g; })(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, side: THREE.DoubleSide,
      uniforms: Object.assign({ uBand: { value: V(0, 0, 1) }, uZ: { value: 0 }, uOn: { value: 0 }, uLime: { value: col(C.lime) } }, U),   // uBand = arc angles from / to, wall
      vertexShader: 'uniform vec3 uBand; uniform float uZ; varying vec2 vP; void main(){ vP = vec2(position.x, position.y * 2.); float a = mix(uBand.x, uBand.y, position.x), r = 3.985; gl_Position = projectionMatrix * viewMatrix * vec4(uBand.z * (3. + r * sin(a)), 4. - r * cos(a), uZ + position.y * 4.4, 1.); }',
      fragmentShader: `uniform float uOn; uniform vec3 uLime; varying vec2 vP;
        void main(){ float e = min(vP.x, 1. - vP.x) * 2.; gl_FragColor = vec4(uLime, .5 * uOn * smoothstep(1., .45, abs(vP.y)) * smoothstep(0., .5, e)); }`,
    }), 1);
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
      const m = add(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
        vertexShader: 'attribute vec4 tint; attribute float edge; varying vec4 vT; varying float vSide; void main(){ vT = tint; vSide = edge; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec4 vT; varying float vSide; void main(){ if (vT.a < .02) discard; float e = abs(vSide); gl_FragColor = vec4(vT.rgb * mix(1., .62, smoothstep(.45, .8, e)), min(.9, vT.a * 1.4) * smoothstep(1., .75, e)); }',
      }), 2);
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
    const pMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), PN);
    pMesh.frustumCulled = false; for (let i = 0; i < PN; i++) pMesh.setColorAt(i, cCy); scene.add(pMesh);
    const RN = 10, rings = Array.from({ length: RN }, () => ({ t: 1, dur: 1 })); let ri = 0;
    const ringGeo = new THREE.RingGeometry(.78, 1, 56, 1); ringGeo.rotateX(-Math.PI / 2);
    const rMesh = new THREE.InstancedMesh(ringGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      vertexShader: BEND + 'varying vec3 vC; varying float vR; attribute float fade; varying float vF, vCut; void main(){ vC = instanceColor; vF = fade; vR = length(position.xz); vec4 w = bent(instanceMatrix, position); vCut = abs(normalize(instanceMatrix[1].xyz).y) < .9 ? w.y - 4.46 : -1.; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec3 vC; varying float vR, vF, vCut; void main(){ if (vCut > 0.) discard; float e = smoothstep(.78, .84, vR) * smoothstep(1., .94, vR); gl_FragColor = vec4(vC, .7 * e * smoothstep(0., .3, vF) * smoothstep(1., .5, vF)); }',
    }), RN);
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(RN), 1); ringGeo.setAttribute('fade', fade);
    for (let i = 0; i < RN; i++) rMesh.setColorAt(i, cCy); rMesh.frustumCulled = false; rMesh.renderOrder = 3; scene.add(rMesh);
    const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0), mT = new THREE.Matrix4(), qI = new THREE.Quaternion();
    function emit(x, y, z, vx, vy, vz, size, life, c, grav, long) {
      const i = pi = (pi + 1) % PN; Object.assign(parts[i], { x, y, z, vx, vy, vz, size, life, max: life, grav, long }); pMesh.setColorAt(i, cT.set(c)); pMesh.instanceColor.needsUpdate = true;
    }
    function ring(p, z, size, dur, c) { const i = ri = (ri + 1) % RN; rings[i] = { p, z, size, dur, t: 0 }; rMesh.setColorAt(i, cT.set(c)); rMesh.instanceColor.needsUpdate = true; }
    const rr = a => (Math.random() - .5) * 2 * a;
    function burst(st, n, power, colors, grav, life, size, long) {
      const p = surfaceAt(st), z = st.pos.z; if (low) n = Math.ceil(n / 2);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, o = power * (.4 + Math.random() * .7), up = power * (.25 + Math.random() * .55);
        emit(p.x + p.nx * .06, p.y + p.ny * .06, z, p.ny * Math.cos(a) * o + p.nx * up, -p.nx * Math.cos(a) * o + p.ny * up, Math.sin(a) * o,
          size * (.6 + Math.random() * .8), life * (.6 + Math.random() * .6), colors[i % colors.length], grav, long);
      }
    }
    let sparkAcc = 0, dustAcc = 0, jumpT = 0;
    function updateFx(st, dt) {
      if (fall.kind === 'stumble' && fall.t < .3) for (dustAcc += dt * (low ? 30 : 60); dustAcc > 1; dustAcc--) {   // skates scrubbing sideways
        const f = feet[Math.random() < .5 ? 0 : 1], n = fall.n; emit(f.at.x + n.x * .05, f.at.y + n.y * .05, f.at.z + rr(.12), n.x * .9 + rr(.7), n.y * .9 + rr(.5), rr(1.6), .06 + Math.random() * .05, .38, Math.random() < .6 ? 0xe9b98a : C.ui, 1);
      }
      if (st.mode === 'grind' && cop.on) {   // only where metal or plate really touches the tube
        const vz = num(st.vel.z, 0) * num(st.pace, 1); sparkAcc += dt * Math.min(1, Math.abs(vz) / 2.5) * (low ? .5 : 1) * 60;
        while (sparkAcc > 1) {
          sparkAcc--; const i = Math.random() < .5 ? 0 : 1, c = cop.feet[i]; if (c.at === 'free' || c.at === 'deck') continue;
          const metal = c.at === 'truck' || c.at === 'back'; if (!metal && Math.random() > .3) continue;
          const f = feet[i]; axes(f); local(f, 0, REST[c.at][1], c.at === 'truck' ? (Math.random() < .5 ? .175 : -.15) : c.at === 'back' ? -.15 : 0, tA);
          emit(cop.g * COPE + rr(.03), TUBE_Y + TUBE_R + .01, tA.z + rr(.05), rr(1.1) - cop.g * .5, .6 + Math.random() * (metal ? 2 : .8), -Math.sign(vz) * (.8 + Math.random() * 2), metal ? .032 : .026, metal ? .34 : .26, metal ? (Math.random() > .4 ? 0xfff3b0 : 0xff8a3d) : 0xd9a066, 9, 1);
        }
      }
      for (let i = 0; i < PN; i++) {
        const p = parts[i]; if (p.life <= 0) { pMesh.setMatrixAt(i, NOWHERE); continue; }
        p.life -= dt; p.vy -= p.grav * dt; const d = Math.exp(-(p.long ? .6 : 3.2) * dt); p.vx *= d; p.vy *= d; p.vz *= d;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = Math.max(0, p.life / p.max), s = p.size * (p.long ? k : Math.sin(Math.PI * Math.min(1, k * .85 + .1)));
        tA.set(p.vx, p.vy, p.vz); const sp = tA.length();
        if (p.long && sp > .01) { qI.setFromUnitVectors(Y_, tA.divideScalar(sp)); tB.set(s * .6, s * (1 + sp * .9), s * .6); } else { qI.setFromAxisAngle(Z_, p.life * 5); tB.set(s, s, s); }
        pMesh.setMatrixAt(i, mT.compose(tC.set(p.x, p.y, p.z), qI, tB));
      }
      pMesh.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < RN; i++) {
        const r = rings[i]; r.t += dt; const k = r.t / r.dur;
        if (k >= 1 || !r.p) { rMesh.setMatrixAt(i, NOWHERE); fade.setX(i, 1); continue; }
        const e = 1 - Math.pow(1 - k, 3), s = Math.max(.05, r.size * e); rMesh.setMatrixAt(i, decalMatrix(mT, r.p, r.z, s, s)); fade.setX(i, k);
      }
      rMesh.instanceMatrix.needsUpdate = fade.needsUpdate = true;
    }

    // ───────── apex starburst: comic flash card right behind the rider
    const star = add(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: Object.assign({ uK: { value: 0 } }, U),
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `
        uniform float uK, uTime; varying vec2 vP;
        float spike(float a, float n){ float f = abs(fract(a * n) - .5) * 2.; return f * f; }
        void main(){
          float r = length(vP), a = atan(vP.y, vP.x) / 6.28318 + .5, k = uK;
          float o = k * mix(.60, .97, spike(fract(a + uTime * .015), 13.)), i = k * mix(.44, .70, spike(fract(a - uTime * .02 + .03), 13.));
          if (r > o) discard;
          vec3 c = r > o - .028 ? vec3(.086,.07,.14) : r > i ? vec3(.173,.91,.96) : r > i - .02 ? vec3(.086,.07,.14) : vec3(1.,.99,.93);
          gl_FragColor = vec4(c, 1.);
        }`,
    }), 1);
    star.frustumCulled = false; star.visible = false;
    let starT = 0, starK = 0;

    // ───────── screen-space overlays
    const quad = new THREE.PlaneGeometry(2, 2);
    const lines = add(quad, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: Object.assign({}, U, { uAmt: { value: 0 }, uCtr: { value: new THREE.Vector2(.5, .5) }, uAnchor: { value: new THREE.Vector2() } }),
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform vec2 uRes, uCtr; uniform float uAmt, uDpr; varying vec2 vUv;
        ${HALFTONE}
        float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
        void main(){
          vec2 d = (vUv - uCtr) * vec2(uRes.x / uRes.y, 1.) / max(1., uRes.x / uRes.y) * 2.;
          float a = (atan(d.y, d.x) / 6.28318 + .5) * 130., id = floor(a);
          float k = h(id), start = 1. + h(id * 3.) * .35, r = length(d);   // every streak keeps its place, only its strength changes
          float w = .27 * smoothstep(start, start + .8, r) * step(.72, k);
          float e = abs(fract(a) - .5), aa = fwidth(a) + .002;
          if (uAmt > .01 && w > .035 && r > start && e < w + aa && aa < .5) {
            gl_FragColor = vec4(k > .93 ? vec3(1.,.99,.96) : vec3(.086,.07,.14), .42 * uAmt * smoothstep(w + aa, w - aa, e)); return;
          }
          // paper tooth + halftone corner print, always on
          vec2 q = floor(gl_FragCoord.xy / uDpr), c = abs(vUv * 2. - 1.);
          float g = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453) - .5;
          float v = smoothstep(1.08, 1.5, length(c)), m = v > .01 ? dots(7., v * .46) * .2 : 0.;
          vec3 ink = vUv.y > .5 ? vec3(.80,.20,.24) : vec3(.24,.12,.50);
          gl_FragColor = m > .02 ? vec4(ink, m) : vec4(g > 0. ? vec3(1.,.98,.9) : vec3(.3,.12,.22), abs(g) * .07);
        }`,
    }), 50); lines.frustumCulled = false;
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
    let safe = null, title = null, titleMix = 0, pullback = 0;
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
      camera.up.set(0, 1, 0); camera.lookAt(aim); camera.updateMatrixWorld(true);
      camera.setViewOffset(W, HH, W / 2 - cx, HH / 2 - cy, W, HH);   // the aim sits in the centre of the area free of controls
      pv.set(0, 0, 0).project(camera); U.uAnchor.value.set((pv.x * .5 + .5) * W * U.uDpr.value, (pv.y * .5 + .5) * HH * U.uDpr.value);
      lines.material.uniforms.uCtr.value.set((a.left + fw / 2) / W, 1 - (a.top + fh / 2) / HH);
    }

    // Follows the drawn rider: `drawn` is its offset from the simulated position (deck pose, hop lift, clearance). `raw` is for fixed points of the ramp.
    function project(v, raw) {
      pv.set(v.x, v.y, v.z); if (!raw) pv.add(drawn); pv.project(camera);
      const x = (pv.x * .5 + .5) * W, y = (.5 - pv.y * .5) * HH;
      return { x, y, visible: pv.z > -1 && pv.z < 1 && x >= 0 && x <= W && y >= 0 && y <= HH };
    }

    const api = {
      resize(w, h, dpr) {
        W = Math.max(1, w); HH = Math.max(1, h); portrait = W / HH < .9;
        const d = Math.min(num(dpr, 1), low ? 1.5 : 2);
        renderer.setPixelRatio(d); renderer.setSize(W, HH, false);
        U.uDpr.value = d; U.uRes.value.set(W * d, HH * d); U.uPx.value = Math.min(W, HH) < 560 ? 1 : 1.9;
        camera.aspect = W / HH; camera.updateProjectionMatrix();
      },
      setSlowmo() {},   // slow motion is the shell's clock; the picture stays still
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
        fresh = true; cam.init = false; squash = squashV = 0; cam.top = 0; jumpT = starT = starK = 0; lines.material.uniforms.uAmt.value = 0;
        trails.forEach(t => { t.pts.length = 0; }); parts.forEach(p => { p.life = 0; }); rings.forEach(r => { r.t = r.dur; });
      },
      event(ev, st) {
        if (!ev || !st || !st.pos) return;
        const imp = clamp(num(ev.impact, 0), 0, 1), z = num(st.pos.z, 0);
        if (ev.type === 'land') { if (ev.quality === 'sketchy') startFall('stumble'); else fall.kind = ''; }
        if (ev.type === 'bail') { if (ev.reason === 'rotation') startFall('tumble'); else fall.kind = ''; }
        switch (ev.type) {
          case 'land':
            ring(surfaceAt(st), z, 1 + imp * 1.4, .5, ev.quality === 'clean' ? C.lime : C.orange);
            burst(st, 6 + imp * 10, 1.4 + imp * 2, [C.ui, 0xe9b98a, 0xffe2b0], 1.5, .5, .06 + imp * .04);
            if (imp > .6 && ev.quality === 'clean') jumpT = Math.max(jumpT, .6);
            squashV += 1.6 + imp * 5.8;
            break;
          case 'bail':
            ring(surfaceAt(st), z, 1.5 + imp, .55, C.pink); burst(st, 12 + imp * 12, 2 + imp * 2, [C.ui, 0xe9b98a, C.pink], 2.5, .65, .09);
            if (!calm && imp > .6) cam.bump = .3; break;
          case 'pump':
            if (ev.quality === 'perfekt') { ring(surfaceAt(st), z, 1.6, .6, C.lime); burst(st, 6, 2.4, [C.lime, C.ui], 3, .4, .04, 1); }
            else if (ev.quality === 'gut') ring(surfaceAt(st), z, 1.1, .55, C.lime); break;
          case 'takeoff':
            burst(st, 6, 1.6, [C.ui, 0xffe2b0], 1, .4, .05);
            break;
          case 'grindStart': burst(st, 16, 3.4, [0xfff3b0, C.orange], 9, .45, .045, 1); break;
          case 'record':
            jumpT = 1.4; starT = .8;
            for (let i = 0; i < (low ? 28 : 72); i++) emit((i % 2 ? 1 : -1) * (7.9 + Math.random()), H + 1.2, z + rr(4), (i % 2 ? -1 : 1) * (1 + Math.random() * 4), 4 + Math.random() * 4.5, rr(2), .14, 1.7, [C.pink, C.skyTop, C.ui, C.orange][(i >> 1) % 4], 6);
            break;
          case 'dropin': burst(st, 8, 1.4, [C.ui, 0xffe2b0], 1, .4, .06); break;
        }
      },
      frame(st, dt, hitstop) {
        if (!st || !st.pos) return;
        if (pullback > 0) {
          pullback = Math.max(0, pullback - dt);
          titleMix = sstep(0, .5, pullback);
          if (!pullback) title = null;
        }
        dt = clamp(num(dt, 1 / 60), 0, .05); frameDt = dt; U.uTime.value += dt; U.uHype.value += (clamp(num(st.hype, 0), 0, 1) - U.uHype.value) * ease(1.2, dt); U.uBeat.value += dt * (2.2 + 2 * U.uHype.value);
        const snap = fresh; fresh = false;
        starT = Math.max(0, starT - dt); starK += ((starT > 0 ? 1 : 0) - starK) * ease(7, dt);
        poseRider(st, hitstop ? dt * .25 : dt, snap); updateCamera(st, dt, snap); if (!hitstop) updateTrails(st, dt); updateFx(st, dt);
        const air = st.mode === 'air' ? Math.max(0, num(st.airHeight, 0)) : 0, p = surfaceAt(st), k = 1 / (1 + air * .22), along = Math.abs(num(st.fwd.z, 0)) > .7;
        decalMatrix(shadow.matrix, p, st.pos.z, (along ? .75 : 1.15) * k, (along ? 1.15 : .75) * k); shadow.matrixWorldNeedsUpdate = true;
        shadow.material.uniforms.uA.value = lerp(.82, .6, clamp(air / 3, 0, 1));
        const bh = num(st.bestHeight, 0); best.visible = !titleMix && bh > .02; best.position.y = H + bh;
        clouds.position.x = Math.sin(U.uTime.value * .02) * 14;
        const amt = st.phase === 'ready' || calm ? 0 : clamp((num(st.speed, 0) * num(st.pace, 1) - 11) / 4, 0, 1), lu = lines.material.uniforms;
        jumpT = Math.max(0, jumpT - dt); U.uJump.value += ((jumpT > 0 ? 1 : 0) - U.uJump.value) * ease(5, dt);
        lu.uAmt.value += (amt - lu.uAmt.value) * ease(2.5, dt);
        star.visible = starK > .03;
        if (star.visible) {
          tA.copy(Y_).applyQuaternion(rider.quaternion).multiplyScalar(1.0).add(rider.position);
          star.position.copy(tA).add(tB.subVectors(tA, camera.position).normalize().multiplyScalar(1.5)); star.quaternion.copy(camera.quaternion);
          star.scale.setScalar(1.95); star.material.uniforms.uK.value = starK;
        }
        paintCue(st);
        renderer.render(scene, camera);
      },
      project,
      // Test only: deepest drawn rider vertex inside ramp, vert, coping or deck, in metres (0 = clean), and the body part it belongs to.
      debugPenetration() {
        let depth = 0, name = ''; rider.updateMatrixWorld(true);
        const all = B.core.concat(B.knees, B.boots, B.ax.map(m => ({ mesh: m, name: 'wheel' + (m.userData.i ? 'R' : 'L') })), ...B.arms.map(a => a.filter(b => b.mesh.visible)));
        for (const b of all) b.mesh.children.concat(b.mesh).forEach(m => {
          if (m.geometry.isInstancedBufferGeometry || m.name.startsWith('hand') && m !== b.mesh) return;
          const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { tA.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const d = -solid(tA.x, tA.y); if (d > depth) { depth = d; name = b.name; } }
        });
        return { depth, probe: name };
      },
      debugTitle: () => ({ mix: titleMix, sign: signText, character: B.female ? 'female' : 'male' }),
      // Test only: where the camera stands, what it looks at, its field of view and roll in degrees.
      debugCamera: () => ({ position: camera.position.toArray(), target: aim.toArray(), fov: camera.fov, roll: Math.asin(clamp(tA.set(1, 0, 0).applyQuaternion(camera.quaternion).y, -1, 1)) * 180 / Math.PI }),
      info: () => renderer.info.render,
      dispose() { renderer.dispose(); },
    };
    buildRider(opts.character === 'female' ? 'female' : 'male');
    api.resize(canvas.clientWidth || 960, canvas.clientHeight || 540, root.devicePixelRatio || 1);
    return api;
  }

  RS2.Render = { create };
})(typeof window !== 'undefined' ? window : globalThis);
