/* Acorn Overdrive · Flashpoint – Juno and her rivals, seen from behind.
   The rig turns a racer's state into a pose. Legs and torso are solved in a small 3D frame (x right, y up,
   z forward, away from the camera) and flattened with a slight top-down view, so a crouch drives the knees
   forward, drops the hips and pushes the bum back instead of bowing the legs out. Everything that draw()
   needs ends up as flat 2D points in the local frame (metres, x right, y up, origin on the ground between
   the skates). The tail is a chain that follows its rest shape with lag. Nothing here feeds back into the
   simulation. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = t => t * t * (3 - 2 * t);
  const wrapA = a => a - TAU * Math.round(a / TAU);

  // ---- body proportions (metres) ----------------------------------------------------------------
  const KZ = 0.3;                                   // the chase camera looks down a little: depth lifts a point
  const THIGH = 0.37, SHIN = 0.34, BACK = 0.45, NECK = 0.18, UPPER = 0.23, FORE = 0.21, HEAD_R = 0.15;
  const ANKLE = 0.16;                               // ankle height above the ground inside the boot
  const SK = 1.15;                                  // skates are drawn a little oversized so they stay readable
  const NODES = 7;
  const REST = [6, 20, 44, 70, 94, 112], REST_TUCK = [0, 10, 26, 44, 60, 74], REST_AIR = [30, 46, 64, 80, 94, 104], REST_RUDDER = [-8, -2, 6, 14, 22, 30];
  const STIFF = [0.6, 0.46, 0.34, 0.26, 0.2, 0.17];

  // ---- colours ----------------------------------------------------------------------------------
  const SHADOW = '#170f3a', RIM = '#cfd9ff', HUB = '#141629';
  const mixCache = new Map();
  function rgbOf(h) {
    let s = String(h).trim().replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const n = parseInt(s.slice(0, 6), 16);
    return isNaN(n) ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  /** Blend two hex colours; results are cached because the same few pairs come back every frame. */
  function mix(a, b, t) {
    const key = a + b + t;
    let v = mixCache.get(key);
    if (v) return v;
    const A = rgbOf(a), B = rgbOf(b);
    if (!A || !B) return a;
    v = '#' + A.map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, '0')).join('');
    if (mixCache.size > 4000) mixCache.clear();
    mixCache.set(key, v);
    return v;
  }
  const shade = c => mix(c, SHADOW, 0.36);
  /** A brighter copy of a palette for the camera flash in the finish photo. */
  function lift(p, k) {
    const o = {};
    for (const key in p) o[key] = typeof p[key] === 'string' && p[key][0] === '#' ? mix(p[key], '#fff6ea', /shorts|pad/.test(key) ? k * 0.5 : k) : p[key];
    return o;
  }

  // ---- the six racers -----------------------------------------------------------------------------
  const BUSHY = [0.06, 0.15, 0.22, 0.25, 0.23, 0.15, 0.03];
  const LOOKS = {
    squirrel: {
      ears: 'tuft', earH: 0.14, earW: 0.06, tail: { seg: 0.2, w: BUSHY },
      pal: { fur: '#b3542d', furDark: '#823a21', cream: '#dbc8aa', jersey: '#c03030', stripe: '#eadfcd', shorts: '#1c2450', pad: '#151a36', padCap: '#46518a', helmet: '#c62e2c', helmetStripe: '#efe7d7', boot: '#ddd1ba', cuff: '#efe4cf', tab: '#c62e2c', plate: '#8a90a3', tail: '#b3542d', tailIn: '#d67a3c' },
      flash: { fur: '#cf5a2b', furDark: '#a3421f', cream: '#f7e3c2', jersey: '#d8352f', stripe: '#f7ecd9', shorts: '#1d2547', pad: '#1a2040', padCap: '#5a66a6', helmet: '#dc312c', helmetStripe: '#f8f0e0', boot: '#f2e4c8', cuff: '#fbf1de', tab: '#dc312c', plate: '#a4abbd', tail: '#cf5a2b', tailIn: '#ee8a42' },
    },
    raccoon: {
      ears: 'round', earR: 0.068, tail: { seg: 0.19, w: BUSHY.map(v => v * 0.85), rings: '#2c2f3e' },
      pal: { fur: '#858c9c', furDark: '#5b6172', cream: '#dfe2ea', jersey: '#6d41ba', stripe: '#dccdff', shorts: '#1a1a2e', pad: '#12121f', helmet: '#8c5de2', helmetStripe: '#eadfff', boot: '#c2c6d2', tail: '#858c9c', tailIn: '#a3a9b8' },
    },
    fox: {
      ears: 'point', earH: 0.23, earW: 0.072, tail: { seg: 0.2, w: BUSHY.map(v => v * 0.95), tip: '#ffffff' },
      pal: { fur: '#d5dce6', furDark: '#a7b2c4', cream: '#ffffff', jersey: '#2f80ba', stripe: '#d8f2ff', shorts: '#16223a', pad: '#101a2c', helmet: '#3aa2de', helmetStripe: '#e9f8ff', boot: '#e6eaf1', tail: '#d5dce6', tailIn: '#f1f5fa' },
    },
    otter: {
      ears: 'round', earR: 0.045, tail: { seg: 0.15, w: [0.1, 0.12, 0.115, 0.1, 0.08, 0.05, 0.02] },
      pal: { fur: '#74513a', furDark: '#4e3727', cream: '#c7a888', jersey: '#1f9370', stripe: '#cbf7e2', shorts: '#14242a', pad: '#0e191d', helmet: '#27b787', helmetStripe: '#d7ffeb', boot: '#cbbfab', tail: '#74513a', tailIn: '#8a6349' },
    },
    cat: {
      ears: 'point', earH: 0.16, earW: 0.066, tail: { seg: 0.2, w: [0.04, 0.045, 0.045, 0.045, 0.04, 0.04, 0.03] },
      pal: { fur: '#4a4a56', furDark: '#30303a', cream: '#9090a0', jersey: '#cfa91f', stripe: '#fff3b4', shorts: '#1a1a22', pad: '#101016', helmet: '#e6bf2b', helmetStripe: '#fff8cf', boot: '#cdcdd6', tail: '#4a4a56', tailIn: '#5c5c6a' },
    },
    hedgehog: {
      ears: 'round', earR: 0.05, tail: null, spikes: '#6e5238',
      pal: { fur: '#bd9e7b', furDark: '#8a6c4c', cream: '#e5d1b4', jersey: '#bc4c3b', stripe: '#ffd8ca', shorts: '#2a1d1a', pad: '#1a1210', helmet: '#d95c45', helmetStripe: '#ffe5dc', boot: '#d1c4b0', tail: '#6e5238', tailIn: '#8a6c4c', spikes: '#6e5238' },
    },
  };
  for (const k in LOOKS) if (!LOOKS[k].flash) LOOKS[k].flash = lift(LOOKS[k].pal, 0.16);

  // ---- Juno's locker: cosmetic gear, the first item of each slot is her default look ---------------
  const GEAR = {
    helmet: [
      { id: 'classic', name: 'Cherry Classic', note: 'Cherry-red shell with a cream stripe over the crown', pal: { helmet: '#c62e2c', helmetStripe: '#efe7d7' } },
      { id: 'comet', name: 'Comet', note: 'Deep blue shell with a gold star and a comet swoosh', pal: { helmet: '#1f3d9f', helmetStripe: '#ffd257', helmetTrim: '#8fe6ff' } },
      { id: 'midnight', name: 'Midnight Chrome', note: 'Near-black shell with a bright chrome band', pal: { helmet: '#1b1e2c', helmetStripe: '#e3ebf6', helmetTrim: '#5fd4ff' } },
    ],
    ribbon: [
      { id: 'none', name: 'No Ribbon', note: 'Just the tail', pal: {} },
      { id: 'streamer', name: 'Streamer', note: 'Two ribbon tails that flutter behind her tail tip', pal: { ribbon: '#ff4f9a', ribbon2: '#ffe27a' } },
      { id: 'bells', name: 'Lantern Bow', note: 'A bow near the tail tip with a small bright bead', pal: { ribbon: '#e8344e', bead: '#ffd767' } },
    ],
    skates: [
      { id: 'classic', name: 'Cream Quads', note: 'Cream boots, silver plates, a red pull tab', pal: { boot: '#ddd1ba', cuff: '#efe4cf', tab: '#c62e2c', plate: '#8a90a3' } },
      { id: 'ember', name: 'Ember High-Tops', note: 'Tall charcoal boots with flame heels and an orange collar', pal: { boot: '#2c2428', cuff: '#ff6a2b', tab: '#ffb347', plate: '#b8382a' } },
      { id: 'aurora', name: 'Aurora Plates', note: 'Lavender boots on thick violet plates with a teal collar and heel stripe', pal: { boot: '#dcd5ff', cuff: '#3fe0c8', tab: '#fff4fb', plate: '#7a5cff' } },
    ],
  };
  const BASE_GEAR = { helmet: 'classic', ribbon: 'none', skates: 'classic' };
  LOOKS.squirrel.gear = BASE_GEAR;
  const lookCache = new Map();
  function squirrelLook(gear) {
    const pick = (slot, id) => GEAR[slot].find(it => it.id === id) || GEAR[slot][0];
    const g = gear || {}, H = pick('helmet', g.helmet), B = pick('ribbon', g.ribbon), K = pick('skates', g.skates);
    const key = H.id + '/' + B.id + '/' + K.id, base = LOOKS.squirrel;
    if (key === 'classic/none/classic') return base;
    if (!lookCache.has(key)) {
      const pal = Object.assign({}, base.pal, H.pal, B.pal, K.pal);
      const flash = Object.assign({}, base.flash, lift(Object.assign({}, H.id === 'classic' ? {} : H.pal, B.pal, K.id === 'classic' ? {} : K.pal), 0.16));
      lookCache.set(key, Object.assign({}, base, { pal, flash, gear: { helmet: H.id, ribbon: B.id, skates: K.id } }));
    }
    return lookCache.get(key);
  }

  // Derived colours (shades, defaults for fields a palette leaves out), worked out once per palette.
  const fullCache = new WeakMap();
  function full(p) {
    let f = fullCache.get(p);
    if (f) return f;
    f = Object.assign({}, p);
    f.padCap = p.padCap || mix(p.pad, '#ffffff', 0.25); f.padTone = mix(p.pad, '#8a93c8', 0.16);
    f.cuff = p.cuff || p.helmet; f.tab = p.tab || p.helmetStripe; f.plate = p.plate || '#7f8799';
    f.helmetTrim = p.helmetTrim || p.helmetStripe; f.spikes = p.spikes || p.furDark;
    f.ribbon = p.ribbon || '#ff4f9a'; f.ribbon2 = p.ribbon2 || p.ribbon || '#ffe27a'; f.bead = p.bead || '#ffd767';
    fullCache.set(p, f);
    return f;
  }

  // ---- solving -------------------------------------------------------------------------------------
  /** Knee of a leg in 3D. It bends forward (+z, away from the camera), never out to the side. */
  function knee3(hx, hy, hz, ax, ay, az, out) {
    let dx = ax - hx, dy = ay - hy, dz = az - hz;
    const d0 = Math.hypot(dx, dy, dz) || 1e-6;
    dx /= d0; dy /= d0; dz /= d0;
    const d = Math.min(d0, THIGH + SHIN - 1e-3), a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d);
    const hh = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
    const nx = -dz * dx, ny = -dz * dy, nz = 1 - dz * dz, nl = Math.hypot(nx, ny, nz) || 1;
    out.x = hx + dx * a + nx / nl * hh; out.y = hy + dy * a + ny / nl * hh; out.z = hz + dz * a + nz / nl * hh;
  }
  /** Which side of the shoulder-to-hand line the pole lies on (-1..1, soft near the line). */
  function poleSide(sh, tx, ty, px, py) {
    const dx = tx - sh.x, dy = ty - sh.y, d = Math.hypot(dx, dy) || 1e-6;
    return clamp(((px - sh.x) * -dy + (py - sh.y) * dx) / d / 0.05, -1, 1);
  }
  /** Elbow in the picture plane, bent to side k (-1..1). The hand always sits at the end of the forearm. */
  function ik2(sh, tx, ty, k, el, ha) {
    let dx = tx - sh.x, dy = ty - sh.y;
    const d0 = Math.hypot(dx, dy) || 1e-6;
    dx /= d0; dy /= d0;
    const d = clamp(d0, 0.04, UPPER + FORE - 0.002), a = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d);
    const hh = Math.sqrt(Math.max(0, UPPER * UPPER - a * a)), nx = -dy, ny = dx;
    el.x = sh.x + dx * a + nx * hh * k; el.y = sh.y + dy * a + ny * hh * k;
    const fx = sh.x + dx * d - el.x, fy = sh.y + dy * d - el.y, fl = Math.hypot(fx, fy) || 1e-6;
    ha.x = el.x + fx / fl * FORE; ha.y = el.y + fy / fl * FORE;
  }

  const pt = () => ({ x: 0, y: 0 });
  function Rig(kind, gear) {
    this.kind = LOOKS[kind] ? kind : 'squirrel';
    this.look = this.kind === 'squirrel' ? squirrelLook(gear) : LOOKS[this.kind];
    this.j = { hip: pt(), neck: pt(), head: pt(), knL: pt(), knR: pt(), anL: pt(), anR: pt(), shL: pt(), shR: pt(), elL: pt(), elR: pt(), haL: pt(), haR: pt(),
      c: 0, tilt: 0, hyaw: 0, syaw: 0, scL: 1, scR: 1, bum: 1 };
    this.tail = []; for (let i = 0; i < NODES; i++) this.tail.push({ x: 0, y: 0, px: 0, py: 0 });
    this.rib = [[], []]; for (const s of this.rib) for (let i = 0; i < 5; i++) s.push({ x: 0, y: 0, px: 0, py: 0 });
    this.lights = { wheelA: { x: -0.15, y: 0.05 }, wheelB: { x: 0.15, y: 0.05 }, tail: { x: 0, y: 1 }, lamp: { x: 0, y: 1.5 } };
    this.rot = 0; this.pivot = 0; this.sx = 1; this.sy = 1; this.side = 1; this.t = Math.random() * 6;
    this.ab = 0; this.stride = 0; this.pump = 0; this.str = 0; this.spill = 0; this.kick = 0; this.kickT = 1; this.bendL = -1; this.bendR = 1; this.bl = 0; this.wdir = 1; this.fan = 0; this.hyaw = 0; this.syaw = 0;
    this.lastPhi = 0; this.wasBail = false; this.ready = false;
    this.k3 = { x: 0, y: 0, z: 0 };
    this.step({ c: 0, v: 0, vx: 0, lean: 0, steer: 0, striding: false, rudder: false, mode: 'ride', wob: 0, air: null }, 0);
  }

  Rig.prototype.step = function (R, dt) {
    const Sim = root.FlashSim || {}, hOf = Sim.hOf || (c => 0.8 - 0.38 * c), wrap = Sim.wrap || wrapA, WHIP = Sim.WHIP_TIME || 0.42;
    const j = this.j, air = R.air, inAir = !!air, bail = R.mode === 'bail';
    const c = clamp(R.c || 0, 0, 1), speed = R.v || 0, lean = R.lean || 0, steer = R.steer || 0;
    const f = r => Math.min(1, r * dt);
    this.t += dt;
    if (bail && !this.wasBail) {                              // out of a roll she keeps spinning; on the ground she tips over over a few frames
      if (this.ab > 0.3) this.spill = wrap(this.lastPhi) || 1.1; else { this.kick = lean < 0 ? -1.1 : 1.1; this.kickT = 0; }
    }
    if (this.kickT < 1) { const k0 = ease(this.kickT); this.kickT = Math.min(1, this.kickT + dt / 0.25); this.spill += this.kick * (ease(this.kickT) - k0); }
    this.wasBail = bail;
    if (inAir) this.lastPhi = air.phi;
    this.spill *= Math.exp(-3.2 * dt);
    this.pump = Math.max(0, this.pump - dt * 3.2);
    this.ab += ((inAir ? 1 : 0) - this.ab) * f(10);
    this.stride += ((R.striding && !inAir && speed > 0.5 ? 1 : 0) - this.stride) * f(8);
    this.fan += ((R.rudder ? 1 : 0) - this.fan) * f(12);
    this.bl += ((bail ? 1 : 0) - this.bl) * f(9);
    this.str += (this.pump - this.str) * f(28);           // the stretch follows a pump with a quick attack, never a snap
    const ab = ease(this.ab), gr = 1 - ab, bl = ease(this.bl), h = hOf(c);   // eased blends start and stop gently
    const whip = inAir && air.whipT >= 0 ? clamp(air.whipT / WHIP, 0, 1) : 0;
    const e = ease(clamp(this.str * 1.15, 0, 1));
    this.sy = 1 + 0.12 * e; this.sx = 1 / this.sy;          // squash and stretch keeps her area

    // the head looks into the corner, the skates point along the carve
    this.hyaw += (clamp((steer * 0.3 + lean * 0.5) * gr + steer * 0.25 * ab, -0.65, 0.65) + bl * 0.5 * Math.sin(this.t * 6) - this.hyaw) * f(7);
    this.syaw += (clamp(lean * 0.55 + steer * 0.12, -0.5, 0.5) * gr - this.syaw) * f(9);

    // the whole figure turns about her wheels on the ground and about her middle in the air
    this.rot = lean * 0.55 * gr + (inAir ? air.phi : R.wob || 0) + this.spill + bl * Math.sin(this.t * 13) * 0.12;

    // stride rhythm: the left skate pushes while sin > 0, the right one while sin < 0; each lifts briefly after
    const ph = this.t * 8.5, sn = Math.sin(ph), cs = Math.cos(ph), st = ease(this.stride);
    const push = [Math.max(0, sn) * st, Math.max(0, -sn) * st];
    const lift = [Math.max(0, -sn) * Math.max(0, -cs) * st, Math.max(0, sn) * Math.max(0, cs) * st];
    const glide = Math.sin(this.t * 5.2) * 0.02 * Math.min(1, speed / 6) * (1 - c) * (1 - st) * gr;
    const hx = 0.05 * sn * st + glide;                        // hips ride over the gliding skate
    const hipY = lerp(h - 0.07, h + 0.06 * c, ab) - 0.05 * bl, hipZ = lerp(-0.16 * c, -0.05 * c, ab);

    // legs: skates placed first, knees solved forward
    const ax = lerp(0.15 + 0.01 * c, 0.13, ab), inside = [Math.max(0, -lean) / 0.75 * gr, Math.max(0, lean) / 0.75 * gr], K = this.k3;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, an = i ? j.anR : j.anL, kn = i ? j.knR : j.knL;
      let x = s * (ax + 0.2 * push[i]) - (i ? 0 : 0.12 * bl);
      const y = ANKLE + 0.03 * inside[i] + 0.1 * lift[i] + ab * (0.03 + 0.22 * c) + (i ? 0.1 * bl : 0);
      const z = -0.2 * push[i] + 0.14 * inside[i] + 0.06 * lift[i] + ab * 0.1 * c;
      knee3(hx + s * 0.085, hipY, hipZ, x, y, z, K);
      an.x = x; an.y = y + KZ * z; kn.x = K.x; kn.y = K.y + KZ * K.z;
      j[i ? 'scR' : 'scL'] = clamp(1 - 0.45 * z, 0.75, 1.15);   // nearer skates look bigger
    }
    j.hip.x = hx; j.hip.y = hipY + KZ * hipZ;
    j.bum = 1 + 0.18 * c * gr + 0.08 * c * ab;

    // torso and head: the back leans forward as she crouches, so the camera sees less of it
    const th = lerp(lerp(0.3, 1.22, c), lerp(0.2, 0.95, c), ab) - 0.25 * e + 0.25 * bl;
    const sx3 = hx * 0.4, sy3 = hipY + BACK * Math.cos(th), sz3 = hipZ + BACK * Math.sin(th);
    j.neck.x = sx3; j.neck.y = sy3 + KZ * sz3;
    const thh = th * 0.42;
    j.head.x = sx3 + steer * 0.02 * gr; j.head.y = sy3 + NECK * Math.cos(thh) + KZ * (sz3 + NECK * Math.sin(thh));
    j.tilt = Math.sin(th); j.c = c; j.hyaw = this.hyaw; j.syaw = this.syaw;

    // arms: relaxed at the sides, hands to the knees in a crouch, folded on the lower back in a full tuck
    const shY = j.neck.y - 0.05;
    j.shL.x = j.neck.x - 0.165; j.shL.y = shY; j.shR.x = j.neck.x + 0.165; j.shR.y = shY;
    const hp = j.hip, kL = j.knL, kR = j.knR, k1 = ease(clamp(c / 0.5, 0, 1)), k2 = ease(clamp((c - 0.5) / 0.5, 0, 1)), sw = 1 - 0.6 * k2;
    let lx = lerp(lerp(-0.25, kL.x - 0.09, k1), hp.x - 0.07, k2), ly = lerp(lerp(hp.y + 0.03, kL.y + 0.02, k1), hp.y + 0.14, k2);
    let rx = lerp(lerp(0.25, kR.x + 0.09, k1), hp.x + 0.07, k2), ry = lerp(lerp(hp.y + 0.03, kR.y + 0.02, k1), hp.y + 0.14, k2);
    lx += (-0.12 * push[0] + 0.06 * push[1]) * sw; ly += (0.03 * push[0] + 0.07 * push[1]) * sw;
    rx += (0.12 * push[1] - 0.06 * push[0]) * sw; ry += (0.03 * push[1] + 0.07 * push[0]) * sw;
    if (ab > 0.001) {                                         // arms out in the air, hands on the knees in a tuck
      const t = ease(c);
      lx = lerp(lx, lerp(-0.5, kL.x - 0.07, t), ab); ly = lerp(ly, lerp(shY + 0.06, kL.y, t), ab);
      rx = lerp(rx, lerp(0.5, kR.x + 0.07, t), ab); ry = lerp(ry, lerp(shY + 0.06, kR.y, t), ab);
    }
    if (this.fan > 0.001) {                                   // the rudder: one arm out to the inside of the corner
      const fn = ease(this.fan);
      const wr = fn * clamp(0.5 + this.side * 2.5, 0, 1), wl = fn - wr;   // the arm on the tail's side, swapping smoothly
      rx = lerp(rx, 0.5, wr); ry = lerp(ry, shY - 0.06, wr); lx = lerp(lx, -0.5, wl); ly = lerp(ly, shY - 0.06, wl);
    }
    if (whip > 0) { const wv = Math.sin(whip * Math.PI); lx = lerp(lx, -0.3, wv); ly = lerp(ly, shY + 0.3, wv); rx = lerp(rx, 0.3, wv); ry = lerp(ry, shY + 0.3, wv); }
    if (e > 0) { ly += 0.18 * e; ry += 0.18 * e; lx -= 0.08 * e; rx += 0.08 * e; }
    if (bl > 0.001) {
      lx = lerp(lx, -0.42 + Math.sin(this.t * 17) * 0.06, bl); ly = lerp(ly, shY + 0.12, bl);
      rx = lerp(rx, 0.44, bl); ry = lerp(ry, shY + 0.1 + Math.cos(this.t * 15) * 0.06, bl);
    }
    // elbows point out and down; when a hand swings past that direction the elbow crosses over gently, never flicks
    this.bendL += (poleSide(j.shL, lx, ly, j.shL.x - 0.5, shY - 0.3) - this.bendL) * (this.ready ? f(7) : 1);
    this.bendR += (poleSide(j.shR, rx, ry, j.shR.x + 0.5, shY - 0.3) - this.bendR) * (this.ready ? f(7) : 1);
    ik2(j.shL, lx, ly, this.bendL, j.elL, j.haL);
    ik2(j.shR, rx, ry, this.bendR, j.elR, j.haR);

    // tail: it swings to the outside of a carve as a counterweight, and to the inside as a rudder
    const want = R.rudder ? (steer >= 0 ? 1 : -1) : Math.abs(lean) > 0.1 ? -Math.sign(lean) : (this.side >= 0 ? 1 : -1);
    this.side += (want - this.side) * f(5);
    if (whip <= 0) this.wdir = this.side >= 0 ? 1 : -1;     // a whip keeps the direction it started with
    const T = this.tail, tl = this.look.tail, seg = (tl ? tl.seg : 0.12) * (1 - 0.2 * c), turn = whip > 0 ? ease(whip) * 360 * this.wdir : 0;
    let tx = hp.x, ty = hp.y + 0.03;
    if (!this.ready) for (const n of T) { n.x = n.px = tx; n.y = n.py = ty; }
    T[0].x = tx; T[0].y = ty;
    for (let i = 1; i < NODES; i++) {
      let deg = lerp(lerp(REST[i - 1], REST_TUCK[i - 1], c), REST_AIR[i - 1], ab);
      deg = lerp(deg, REST_RUDDER[i - 1], this.fan);
      deg = 90 + (deg - 90) * this.side - turn + bl * 24 * Math.sin(this.t * 9 + i);
      const a = deg * Math.PI / 180;
      tx += Math.cos(a) * seg; ty += Math.sin(a) * seg;
      const n = T[i], k = STIFF[i - 1] * (whip > 0 ? 1.6 : 1), gx = tx - (R.vx || 0) * 0.006 * i, gy = ty;
      if (!this.ready) { n.x = n.px = gx; n.y = n.py = gy; continue; }
      const vx = (n.x - n.px) * 0.84, vy = (n.y - n.py) * 0.84;
      n.px = n.x; n.py = n.y;
      n.x += vx + (gx - n.x) * Math.min(1, k); n.y += vy + (gy - n.y) * Math.min(1, k);
      const p = T[i - 1], dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy) || 1e-6;
      n.x = p.x + dx / d * seg; n.y = p.y + dy / d * seg;
    }

    // ribbon strands tied near the tail tip: little chains with gravity (turned with her) and a flutter
    const knot = T[NODES - 2], gxl = Math.sin(this.rot), gyl = -Math.cos(this.rot), fl = Math.min(1, speed / 15) + 0.2;
    for (let s = 0; s < 2; s++) {
      const S = this.rib[s], len = s ? 0.078 : 0.088;
      S[0].x = S[0].px = knot.x + (s ? 0.02 : -0.02); S[0].y = S[0].py = knot.y;
      for (let i = 1; i < S.length; i++) {
        const n = S[i], p = S[i - 1];
        if (!this.ready) { n.x = n.px = p.x + gxl * len; n.y = n.py = p.y + gyl * len; continue; }
        const vx = (n.x - n.px) * 0.9, vy = (n.y - n.py) * 0.9, w = Math.sin(this.t * 23 + i * 1.4 + s * 2.1) * 0.00035 * fl * i;
        n.px = n.x; n.py = n.y;
        n.x += vx + gxl * 0.0008 + gyl * w - (R.vx || 0) * 0.0002; n.y += vy + gyl * 0.0008 - gxl * w - 0.0004 * fl;
        const dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy) || 1e-6;
        n.x = p.x + dx / d * len; n.y = p.y + dy / d * len;
      }
    }
    this.ready = true;

    // light points and the roll centre
    const L = this.lights;
    L.wheelA.x = j.anL.x; L.wheelA.y = j.anL.y - (ANKLE - 0.044 * SK) * j.scL; L.wheelB.x = j.anR.x; L.wheelB.y = j.anR.y - (ANKLE - 0.044 * SK) * j.scR;
    if (tl) { L.tail.x = T[NODES - 1].x; L.tail.y = T[NODES - 1].y; } else { L.tail.x = j.neck.x; L.tail.y = j.neck.y - 0.06; }
    L.lamp.x = j.head.x; L.lamp.y = j.head.y + 0.18;
    this.pivot = ab * 0.5 * (L.lamp.y + Math.min(j.anL.y, j.anR.y) - ANKLE);
  };

  /** A point of the figure after her stretch and lean or roll, still in the plane across the track. */
  Rig.prototype.frame = function (p, out) {
    const c = Math.cos(this.rot), s = Math.sin(this.rot), x = p.x * (this.sx || 1), y = p.y * (this.sy || 1) - this.pivot;
    out.x = x * c + y * s; out.y = -x * s + y * c + this.pivot;
    return out;
  };

  /** A frozen copy of the pose, kept for the flash in the photo. */
  Rig.prototype.snapshot = function () {
    const o = JSON.parse(JSON.stringify({ kind: this.kind, j: this.j, tail: this.tail, rib: this.rib, lights: this.lights, rot: this.rot, pivot: this.pivot, sx: this.sx, sy: this.sy, side: this.side, fan: this.fan }));
    o.look = this.look;
    return Object.freeze(o);
  };

  // ---- drawing helpers ---------------------------------------------------------------------------
  const RIM_W = 0.013;
  let crescentOK = true;
  function circle(p, x, y, r) { p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); }
  function oval(p, x, y, rx, ry, rot) { p.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot)); p.ellipse(x, y, rx, ry, rot, 0, TAU); }
  function rr(p, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r); p.lineTo(x + w, y + h - r); p.arcTo(x + w, y + h, x + w - r, y + h, r);
    p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r); p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r); p.closePath();
  }
  /** A limb segment: two circles joined by their outer tangents, thick at one end and thin at the other. */
  function capsule(p, ax, ay, ra, bx, by, rb) {
    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
    if (d <= Math.abs(ra - rb) + 1e-4) { if (ra >= rb) circle(p, ax, ay, ra); else circle(p, bx, by, rb); return; }
    const th = Math.atan2(dy, dx), al = Math.acos(clamp((ra - rb) / d, -1, 1));
    p.moveTo(ax + ra * Math.cos(th + al), ay + ra * Math.sin(th + al));
    p.arc(ax, ay, ra, th + al, th + TAU - al);
    p.lineTo(bx + rb * Math.cos(th - al), by + rb * Math.sin(th - al));
    p.arc(bx, by, rb, th - al, th + al);
    p.closePath();
  }
  /** Paint col inside shape p but outside p shifted by (dx, dy): a crescent along one edge. */
  function crescent(g, p, dx, dy, col, alpha) {
    if (!crescentOK) return;
    let q;
    try { q = new Path2D(); q.rect(-40, -40, 80, 80); q.addPath(p, { a: 1, b: 0, c: 0, d: 1, e: dx, f: dy }); } catch (err) { crescentOK = false; return; }
    g.save(); g.clip(p); if (alpha < 1) g.globalAlpha *= alpha; g.fillStyle = col; g.fill(q, 'evenodd'); g.restore();
  }
  /** Fill a body part; in full detail add its shadow side (lower left, away from the moon). */
  function form(D, p, col, sh) {
    D.g.fillStyle = D.flat || col; D.g.fill(p);
    if (sh && !D.lod && !D.flat) crescent(D.g, p, sh, sh * 0.75, shade(col), 1);
  }
  /** Rail light along the outer edges: side -1 = her left edge, 1 = right edge, 0 = both. */
  function rim(D, p, side) {
    if (D.lod || D.flat) return;
    if (side <= 0) crescent(D.g, p, D.rw, 0, D.rimL, D.aL);
    if (side >= 0) crescent(D.g, p, -D.rw, 0, D.rimR, D.aR);
  }
  function clipped(D, p, fn) { const g = D.g; g.save(); g.clip(p); fn(g); g.restore(); }

  // ---- body parts ----------------------------------------------------------------------------------
  function spikes(D, j, pal) {
    const cx = j.neck.x, cy = j.neck.y - 0.04, rx = 0.34, ry = 0.36, p = new Path2D(), n = 26;
    for (let i = 0; i <= n; i++) {
      const a = -0.55 + (Math.PI + 1.1) * i / n, r = i % 2 ? 1 : 0.74;
      if (i) p.lineTo(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r); else p.moveTo(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r);
    }
    p.lineTo(j.hip.x, j.hip.y + 0.05); p.closePath();
    form(D, p, pal.spikes, 0.06); rim(D, p, 0);
  }

  function ear(D, look, pal, hx, hy, s, yaw) {
    const az = s * 1.0 - yaw, sn = Math.sin(az), k = 0.92 + 0.08 * Math.cos(az), tilt = 0.4 * sn;
    const bx = hx + 0.115 * sn, by = hy + 0.1, ux = Math.sin(tilt), uy = Math.cos(tilt), qx = uy, qy = -ux, p = new Path2D();
    if (look.ears === 'round') {
      const r = (look.earR || 0.06) * k, cx = bx + ux * r * 0.9, cy = by + uy * r * 0.9;
      circle(p, cx, cy, r); form(D, p, pal.fur, r * 0.4);
      if (!D.lod && !D.flat) crescent(D.g, p, 0, -r * 0.3, pal.cream, 0.9);
      rim(D, p, 0); return;
    }
    const H = (look.earH || 0.2) * k, w = (look.earW || 0.05) * k, tipx = bx + ux * H, tipy = by + uy * H, round = look.ears === 'tuft' ? 1.6 : 1.25;
    p.moveTo(bx - qx * w, by - qy * w);
    p.quadraticCurveTo(bx - qx * w * round + ux * H * 0.65, by - qy * w * round + uy * H * 0.65, tipx, tipy);
    p.quadraticCurveTo(bx + qx * w * round + ux * H * 0.65, by + qy * w * round + uy * H * 0.65, bx + qx * w, by + qy * w);
    p.closePath();
    form(D, p, pal.fur, w * 0.5); rim(D, p, 0);
    if (look.ears === 'tuft' && !D.lod) {                   // a squirrel's ear ends in a brush of three wisps
      const t = new Path2D(), ox = tipx - ux * 0.03, oy = tipy - uy * 0.03;
      const at = (da, len, side) => { const a = tilt + da; return [ox + Math.sin(a) * len + qx * side, oy + Math.cos(a) * len + qy * side]; };
      const pts = [at(0, 0, -0.032), at(-0.45, 0.1, 0), at(-0.24, 0.09, 0), at(-0.2, 0.135, 0), at(-0.06, 0.11, 0), at(0.04, 0.16, 0), at(0.12, 0.115, 0), at(0.25, 0.13, 0), at(0.3, 0.09, 0), at(0.48, 0.1, 0), at(0, 0, 0.032)];
      t.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.22, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.22;
        t.quadraticCurveTo(mx, my, b[0], b[1]);
      }
      t.closePath();
      form(D, t, pal.furDark, 0);
    }
  }

  /** The fur ball of the head: smooth on top, tufted along the nape. */
  function furBall(p, x, y, r) {
    p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI + Math.PI * i / n, am = a0 + Math.PI / (2 * n), a1 = a0 + Math.PI / n;
      p.quadraticCurveTo(x + Math.cos(am) * r * 1.1, y + Math.sin(am) * r * 1.1, x + Math.cos(a1) * r, y + Math.sin(a1) * r);
    }
    p.closePath();
  }

  function helmet(D, j, pal, style) {
    const g = D.g, hx = j.head.x, cy = j.head.y + 0.015, rx = 0.178, ry = 0.17, yaw = j.hyaw, sy = Math.sin(yaw);
    const lipX = hx - 0.09 * sy, lipY = cy - 0.1, p = new Path2D();
    p.moveTo(hx - rx, cy - 0.02);
    p.ellipse(hx, cy, rx, ry, 0, Math.PI, 0, true);
    p.lineTo(hx + rx, cy - 0.02);
    p.bezierCurveTo(hx + rx * 0.95, cy - 0.075, lipX + 0.09, lipY, lipX, lipY);
    p.bezierCurveTo(lipX - 0.09, lipY, hx - rx * 0.95, cy - 0.075, hx - rx, cy - 0.02);
    p.closePath();
    form(D, p, pal.helmet, 0.05);
    if (D.flat) return;
    // a band that runs front to back over the crown, seen from behind; it swings off centre as she turns
    const band = (w, col) => {
      const q = new Path2D(), N = 10;
      for (let i = 0; i <= N; i++) { const b = -0.9 + (Math.PI / 2 + 0.9) * i / N, x = hx - rx * sy * Math.cos(b) - w, y = cy + ry * Math.sin(b); if (i) q.lineTo(x, y); else q.moveTo(x, y); }
      for (let i = N; i >= 0; i--) { const b = -0.9 + (Math.PI / 2 + 0.9) * i / N; q.lineTo(hx - rx * sy * Math.cos(b) + w, cy + ry * Math.sin(b)); }
      q.closePath(); g.fillStyle = col; g.fill(q);
    };
    clipped(D, p, () => {
      if (D.lod) { if (style !== 'comet') band(0.04, pal.helmetStripe); return; }
      if (style === 'comet') {
        const sxp = hx - rx * sy * Math.cos(0.55), syp = cy + ry * Math.sin(0.55);
        const sw = new Path2D();                               // the comet's tail sweeps down to the left
        sw.moveTo(sxp - 0.03, syp + 0.025);
        sw.quadraticCurveTo(sxp - 0.12, syp + 0.01, hx - rx * 0.98, cy - 0.06);
        sw.quadraticCurveTo(sxp - 0.1, syp - 0.06, sxp + 0.01, syp - 0.035);
        sw.closePath(); g.fillStyle = pal.helmetTrim; g.fill(sw);
        const sw2 = new Path2D();
        sw2.moveTo(sxp - 0.02, syp - 0.045); sw2.quadraticCurveTo(sxp - 0.08, syp - 0.09, hx - rx * 0.8, cy - 0.11);
        sw2.quadraticCurveTo(sxp - 0.06, syp - 0.07, sxp + 0.0, syp - 0.06); sw2.closePath(); g.globalAlpha *= 0.7; g.fill(sw2); g.globalAlpha /= 0.7;
        const star = new Path2D();
        for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5 - 0.15, r = i % 2 ? 0.024 : 0.058; star[i ? 'lineTo' : 'moveTo'](sxp + Math.cos(a) * r, syp + Math.sin(a) * r); }
        star.closePath(); g.fillStyle = pal.helmetStripe; g.fill(star);
      } else if (style === 'midnight') {
        band(0.062, pal.helmetStripe);
        band(0.02, '#ffffff');
        g.globalAlpha *= 0.85;
        const edge = w => { const q = new Path2D(); for (let i = 0; i <= 10; i++) { const b = -0.7 + (Math.PI / 2 + 0.7) * i / 10; q[i ? 'lineTo' : 'moveTo'](hx - rx * sy * Math.cos(b) + w, cy + ry * Math.sin(b)); } g.lineWidth = 0.012; g.strokeStyle = pal.helmetTrim; g.stroke(q); };
        if (D.fine) { const ga = g.globalAlpha; g.globalAlpha = ga * D.fa; edge(-0.08); edge(0.08); g.globalAlpha = ga; } g.globalAlpha /= 0.85;
      } else band(0.038, pal.helmetStripe);
      // gloss on the upper right of the shell
      const gl = new Path2D(); oval(gl, hx + 0.075 - 0.04 * sy, cy + 0.105, 0.05, 0.022, -0.55);
      g.globalAlpha *= style === 'midnight' ? 0.5 : 0.3; g.fillStyle = '#ffffff'; g.fill(gl);
    });
    rim(D, p, 0);
  }

  function head(D, j, look, pal, style) {
    const hx = j.head.x, hy = j.head.y, yaw = j.hyaw;
    ear(D, look, pal, hx, hy, -1, yaw); ear(D, look, pal, hx, hy, 1, yaw);
    const nk = new Path2D(); capsule(nk, j.neck.x, j.neck.y, 0.09, hx, hy - 0.03, 0.1); form(D, nk, pal.fur, 0);
    for (const s of [-1, 1]) {                                // the cheek on the side she looks to peeks out
      const t = clamp(s * yaw / 0.5, 0, 1);
      if (t < 0.02 || D.lod) continue;
      const p = new Path2D(); oval(p, hx + s * (HEAD_R - 0.03 + 0.045 * t), hy - 0.055, 0.065 * t, 0.06 * t, s * 0.3);
      form(D, p, pal.cream, 0); rim(D, p, s);
    }
    const p = new Path2D(); furBall(p, hx, hy, HEAD_R);
    form(D, p, pal.fur, 0.04); rim(D, p, 0);
    helmet(D, j, pal, style);
  }

  function leg(D, j, i, pal) {
    const s = i ? 1 : -1, kn = i ? j.knR : j.knL, an = i ? j.anR : j.anL, hx = j.hip.x + s * 0.085, hy = j.hip.y;
    const th = new Path2D(); capsule(th, hx, hy, 0.094, kn.x, kn.y, 0.068); form(D, th, pal.fur, 0.03); rim(D, th, s);
    const sh = new Path2D(); capsule(sh, kn.x, kn.y, 0.066, an.x, an.y, 0.041); form(D, sh, pal.fur, 0.025); rim(D, sh, s);
    if (D.lod) return;
    const dx = an.x - kn.x, dy = an.y - kn.y, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
    const pd = new Path2D(); oval(pd, kn.x + ux * 0.018, kn.y + uy * 0.018, 0.058, 0.075, Math.atan2(uy, ux));
    form(D, pd, pal.padTone, 0);
    if (!D.flat) crescent(D.g, pd, -s * 0.03, 0.006, pal.padCap, 1);   // the hard cap shows around the outside
  }

  function skate(D, an, sc, yaw, s, pal, wheel, style) {
    const g = D.g, sy = Math.sin(yaw), fx = sy * 0.17, fy = 0.036 * Math.cos(yaw), top = style === 'ember' ? 0.15 : 0.085;
    g.save(); g.translate(an.x, an.y - ANKLE * sc); g.scale(sc * SK, sc * SK); g.translate(0, ANKLE);
    let p;
    if (!D.lod) {
      p = new Path2D();                                         // the far side of the boot and the toe, as it turns
      rr(p, Math.min(0, fx) - 0.046, -0.1 + fy * 0.4, Math.abs(fx) + 0.092, 0.07 + fy * 0.4, 0.034); form(D, p, mix(pal.boot, SHADOW, 0.25), 0);
      const wf = D.flat || mix(wheel, '#05061a', 0.45);       // front wheels peek out behind the rear ones
      for (const wx of [-0.082, 0.082]) { p = new Path2D(); rr(p, wx * 0.96 + fx - 0.022, -0.155 + fy, 0.044, 0.078, 0.02); g.fillStyle = wf; g.fill(p); }
    }
    p = new Path2D();
    if (style === 'aurora') rr(p, -0.086, -0.128, 0.172, 0.046, 0.016); else rr(p, -0.078, -0.12, 0.156, 0.032, 0.012);
    form(D, p, pal.plate, 0.008);
    if (!D.lod && style === 'aurora' && !D.flat) { g.fillStyle = mix(pal.plate, '#ffffff', 0.5); g.fillRect(-0.07, -0.094, 0.14, 0.008); g.fillStyle = pal.cuff; g.fillRect(-0.07, -0.112, 0.14, 0.006); }
    for (const wx of [-0.088, 0.088]) {                        // the rear wheels: fat, rounded, with a dark hub
      p = new Path2D(); rr(p, wx - 0.028, -0.16, 0.056, 0.088, 0.024);
      g.fillStyle = D.flat || wheel; g.fill(p);
      if (D.lod || D.flat) continue;
      crescent(g, p, -0.014 * Math.sign(wx), 0.012, mix(wheel, SHADOW, 0.3), 1);
      const hb = new Path2D(); oval(hb, wx - 0.004 * Math.sign(wx), -0.116, 0.012, 0.024, 0); g.fillStyle = HUB; g.fill(hb);
    }
    const b = new Path2D();                                     // the heel of the boot with its padded collar
    b.moveTo(-0.042, -0.1); b.quadraticCurveTo(-0.064, -0.1, -0.064, -0.074);
    b.bezierCurveTo(-0.064, -0.03, -0.045, -0.012, -0.043, 0.02); b.lineTo(-0.047, top);
    b.lineTo(0.047, top); b.lineTo(0.043, 0.02);
    b.bezierCurveTo(0.045, -0.012, 0.064, -0.03, 0.064, -0.074);
    b.quadraticCurveTo(0.064, -0.1, 0.042, -0.1); b.closePath();
    form(D, b, pal.boot, 0.018);
    if (!D.lod && !D.flat) clipped(D, b, gg => {
      if (style === 'ember') {                                  // flames licking up the heel
        const fl = new Path2D();
        fl.moveTo(-0.06, -0.1); fl.quadraticCurveTo(-0.05, -0.02, -0.03, 0.02); fl.quadraticCurveTo(-0.025, -0.04, -0.008, -0.03);
        fl.quadraticCurveTo(0.0, 0.03, 0.01, 0.06); fl.quadraticCurveTo(0.02, -0.03, 0.03, -0.02); fl.quadraticCurveTo(0.045, 0.01, 0.06, 0.03); fl.lineTo(0.06, -0.1); fl.closePath();
        gg.fillStyle = pal.cuff; gg.fill(fl);
        gg.fillStyle = pal.tab; gg.fillRect(-0.06, -0.1, 0.12, 0.03);
      } else if (style === 'aurora') { gg.fillStyle = pal.cuff; gg.fillRect(-0.013, -0.1, 0.026, 0.2); gg.fillStyle = pal.tab; gg.fillRect(-0.004, -0.1, 0.008, 0.2); }
      else {                                                 // a stitched heel counter
        const hc = new Path2D(); hc.moveTo(-0.07, -0.1); hc.lineTo(-0.07, -0.06); hc.bezierCurveTo(-0.05, -0.02, 0.05, -0.02, 0.07, -0.06); hc.lineTo(0.07, -0.1); hc.closePath();
        gg.fillStyle = mix(pal.boot, SHADOW, 0.16); gg.fill(hc);
      }
      gg.fillStyle = mix(pal.boot, SHADOW, 0.45); gg.fillRect(-0.07, -0.1, 0.14, 0.014);   // the sole
    });
    p = new Path2D(); rr(p, -0.059, top - 0.036, 0.118, 0.05, 0.022); form(D, p, pal.cuff, 0.012);
    if (!D.lod) { const t = new Path2D(); rr(t, -0.014, top - 0.012, 0.028, 0.046, 0.011); form(D, t, pal.tab, 0); }
    rim(D, b, s); rim(D, p, s);
    g.restore();
  }

  function shorts(D, j, pal) {
    const x = j.hip.x, y = j.hip.y, b = j.bum, top = y + 0.08, bot = y - 0.12 * b - 0.03, p = new Path2D();
    p.moveTo(x - 0.15, top);
    p.bezierCurveTo(x - 0.19 * b, top - 0.03, x - 0.2 * b, bot + 0.06, x - 0.175 * b, bot);
    p.quadraticCurveTo(x - 0.09, bot - 0.035 * b, x - 0.012, bot + 0.035);
    p.lineTo(x + 0.012, bot + 0.035);
    p.quadraticCurveTo(x + 0.09, bot - 0.035 * b, x + 0.175 * b, bot);
    p.bezierCurveTo(x + 0.2 * b, bot + 0.06, x + 0.19 * b, top - 0.03, x + 0.15, top);
    p.closePath();
    form(D, p, pal.shorts, 0.04);
    if (D.fine && !D.lod && !D.flat) clipped(D, p, g => { g.globalAlpha *= D.fa; g.strokeStyle = shade(pal.shorts); g.lineWidth = 0.012; g.beginPath(); g.moveTo(x, top); g.quadraticCurveTo(x + 0.004, (top + bot) / 2, x, bot + 0.035); g.stroke(); });
    rim(D, p, 0);
  }

  function jersey(D, j, pal) {
    const W = j.hip, S = j.neck, t = j.tilt, wy = W.y + 0.035, ww = 0.158, sw = 0.19, top = S.y + 0.04 + 0.07 * t;
    const H = Math.max(0.05, S.y - wy), bul = 0.012 + 0.05 * t, p = new Path2D();
    p.moveTo(W.x - ww, wy - 0.02);
    p.bezierCurveTo(W.x - ww - bul, wy + H * 0.35, S.x - sw - bul * 0.6, S.y - 0.25 * H, S.x - sw, S.y - 0.01);
    p.bezierCurveTo(S.x - sw + 0.004, top - 0.025, S.x - 0.11, top, S.x, top);
    p.bezierCurveTo(S.x + 0.11, top, S.x + sw - 0.004, top - 0.025, S.x + sw, S.y - 0.01);
    p.bezierCurveTo(S.x + sw + bul * 0.6, S.y - 0.25 * H, W.x + ww + bul, wy + H * 0.35, W.x + ww, wy - 0.02);
    p.quadraticCurveTo(W.x, wy - 0.05, W.x - ww, wy - 0.02);
    p.closePath();
    form(D, p, pal.jersey, 0.05);
    if (!D.lod && !D.flat) clipped(D, p, g => {
      // two cream bands round the body: they sag a little when she stands and arch over her back in a tuck
      const cv = 0.012 - 0.09 * t, bt = 0.016 + 0.035 * H;
      g.fillStyle = pal.stripe;
      for (const fr of [0.36, 0.64]) {
        const yb = lerp(wy, top, fr), xb = lerp(W.x, S.x, fr), q = new Path2D();
        for (let i = 0; i <= 12; i++) { const u = -1.3 + 2.6 * i / 12, y = yb + bt - cv * (1 - u * u); q[i ? 'lineTo' : 'moveTo'](xb + u * 0.2, y); }
        for (let i = 12; i >= 0; i--) { const u = -1.3 + 2.6 * i / 12; q.lineTo(xb + u * 0.2, yb - bt - cv * (1 - u * u)); }
        q.closePath(); g.fill(q);
      }
      crescent(g, p, 0.05, 0.035, shade(pal.jersey), 0.55);
    });
    rim(D, p, 0);
  }

  function arm(D, j, i, pal) {
    const s = i ? 1 : -1, sh = i ? j.shR : j.shL, el = i ? j.elR : j.elL, ha = i ? j.haR : j.haL;
    const dx = ha.x - el.x, dy = ha.y - el.y, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
    const up = new Path2D(); capsule(up, sh.x, sh.y, 0.058, el.x, el.y, 0.045); form(D, up, pal.fur, 0.022); rim(D, up, s);
    const sl = new Path2D(); capsule(sl, sh.x, sh.y, 0.064, lerp(sh.x, el.x, 0.42), lerp(sh.y, el.y, 0.42), 0.056); form(D, sl, pal.jersey, 0); rim(D, sl, s);
    const fo = new Path2D(); capsule(fo, el.x, el.y, 0.045, ha.x, ha.y, 0.035); form(D, fo, pal.fur, 0.02); rim(D, fo, s);
    const pw = new Path2D(); oval(pw, ha.x + ux * 0.035, ha.y + uy * 0.035, 0.05, 0.042, Math.atan2(uy, ux)); form(D, pw, pal.furDark, 0.018); rim(D, pw, s);
    if (D.lod) return;
    const gd = new Path2D(); capsule(gd, lerp(el.x, ha.x, 0.62), lerp(el.y, ha.y, 0.62), 0.047, ha.x, ha.y, 0.045); form(D, gd, pal.padTone, 0);
    if (!D.flat) crescent(D.g, gd, -s * 0.026, 0, pal.padCap, 1);   // the splint of the wrist guard on the outside
  }

  function tailGeom(T, tl, fan) {
    const L = [], Rr = [], W = tl.w, n = T.length;
    for (let i = 0; i < n; i++) {
      const a = T[Math.max(0, i - 1)], b = T[Math.min(n - 1, i + 1)], w = W[i] * (1 + 0.35 * fan);
      let nx = -(b.y - a.y), ny = b.x - a.x; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
      L.push({ x: T[i].x + nx * w, y: T[i].y + ny * w, nx, ny, w }); Rr.push({ x: T[i].x - nx * w, y: T[i].y - ny * w });
    }
    const tip = T[n - 1], prev = T[n - 2];
    return { L, Rr, tx: tip.x + (tip.x - prev.x) * 0.55, ty: tip.y + (tip.y - prev.y) * 0.55 };
  }
  function tailPath(T, G, scale) {
    const { L, Rr, tx, ty } = G, n = T.length, p = new Path2D();
    p.moveTo(T[0].x, T[0].y);
    for (let i = 0; i < n - 1; i++) {
      const px = lerp(T[i].x, L[i].x, scale), py = lerp(T[i].y, L[i].y, scale), qx = lerp(T[i + 1].x, L[i + 1].x, scale), qy = lerp(T[i + 1].y, L[i + 1].y, scale);
      p.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2);
    }
    p.quadraticCurveTo(lerp(T[n - 1].x, L[n - 1].x, scale), lerp(T[n - 1].y, L[n - 1].y, scale), tx, ty);
    for (let i = n - 1; i > 0; i--) {
      const px = lerp(T[i].x, Rr[i].x, scale), py = lerp(T[i].y, Rr[i].y, scale), qx = lerp(T[i - 1].x, Rr[i - 1].x, scale), qy = lerp(T[i - 1].y, Rr[i - 1].y, scale);
      p.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2);
    }
    p.closePath();
    return p;
  }
  function tail(D, T, tl, pal, fan) {
    const G = tailGeom(T, tl, fan || 0), p = tailPath(T, G, 1);
    form(D, p, pal.tail, 0.07);
    if (D.flat) return G;
    if (!D.lod) { D.g.fillStyle = pal.tailIn; D.g.fill(tailPath(T, G, 0.5)); }
    clipped(D, p, g => {
      if (tl.rings) {
        g.strokeStyle = tl.rings; g.lineWidth = 0.075; g.lineCap = 'butt';
        for (const i of [2, 4]) { g.beginPath(); g.moveTo(G.L[i].x, G.L[i].y); g.lineTo(G.Rr[i].x, G.Rr[i].y); g.stroke(); }
        g.fillStyle = tl.rings; g.beginPath(); g.arc(G.tx, G.ty, 0.09, 0, TAU); g.fill();
      }
      if (tl.tip) { g.fillStyle = tl.tip; g.beginPath(); g.arc(G.tx, G.ty, 0.2, 0, TAU); g.fill(); }
    });
    rim(D, p, 0);
    return G;
  }

  function ribbon(D, P, G, pal, style) {
    if (style !== 'streamer' && style !== 'bells') return;
    const g = D.g, T = P.tail, k = NODES - 2, a = G.L[k], b = G.Rr[k], nx = a.nx, ny = a.ny, tx = -ny, ty = nx, kn = T[k];
    const band = new Path2D();                                 // the ribbon wrapped round the tail
    band.moveTo(a.x + tx * 0.03, a.y + ty * 0.03); band.lineTo(b.x + tx * 0.03, b.y + ty * 0.03);
    band.lineTo(b.x - tx * 0.03, b.y - ty * 0.03); band.lineTo(a.x - tx * 0.03, a.y - ty * 0.03); band.closePath();
    if (style === 'streamer') {
      P.rib.forEach((S, s) => {                                // two tails of ribbon, swallow-cut at the ends
        const col = s ? pal.ribbon2 : pal.ribbon, q = new Path2D(), w = i => lerp(0.034, 0.022, i / (S.length - 1)), side = [], other = [];
        for (let i = 0; i < S.length; i++) {
          const pa = S[Math.max(0, i - 1)], pb = S[Math.min(S.length - 1, i + 1)];
          let mx = -(pb.y - pa.y), my = pb.x - pa.x; const d = Math.hypot(mx, my) || 1; mx /= d; my /= d;
          side.push([S[i].x + mx * w(i), S[i].y + my * w(i)]); other.push([S[i].x - mx * w(i), S[i].y - my * w(i)]);
        }
        const e = S[S.length - 1], e2 = S[S.length - 2], vx = e.x - e2.x, vy = e.y - e2.y;
        q.moveTo(side[0][0], side[0][1]); for (const v of side) q.lineTo(v[0], v[1]);
        q.lineTo(e.x - vx * 0.45, e.y - vy * 0.45);           // the notch of a swallowtail
        for (let i = other.length - 1; i >= 0; i--) q.lineTo(other[i][0], other[i][1]);
        q.closePath(); form(D, q, col, 0.008); rim(D, q, 0);
      });
      form(D, band, pal.ribbon, 0);
      const kt = new Path2D(); circle(kt, kn.x, kn.y, 0.03); form(D, kt, pal.ribbon, 0.01);
      return;
    }
    form(D, band, pal.ribbon, 0);
    const bead = P.rib[0][1];                                  // a short string with a bright bead swinging under the bow
    if (D.fine && !D.flat && !D.lod) { g.save(); g.globalAlpha *= D.fa; g.strokeStyle = mix(pal.ribbon, '#000000', 0.3); g.lineWidth = 0.008; g.beginPath(); g.moveTo(kn.x, kn.y); g.lineTo(bead.x, bead.y); g.stroke(); g.restore(); }
    const ang = Math.atan2(ty, tx);
    for (const s of [-1, 1]) {
      const lp = new Path2D(); oval(lp, kn.x + Math.cos(ang + s * 1.3) * 0.07, kn.y + Math.sin(ang + s * 1.3) * 0.07, 0.078, 0.046, ang + s * 1.3);
      form(D, lp, pal.ribbon, 0.015); rim(D, lp, 0);
    }
    const kt = new Path2D(); circle(kt, kn.x, kn.y, 0.032); form(D, kt, mix(pal.ribbon, SHADOW, 0.25), 0);
    const bd = new Path2D(); circle(bd, bead.x, bead.y, 0.04); form(D, bd, pal.bead, 0);
    if (!D.flat && !D.lod) { const hi = new Path2D(); circle(hi, bead.x + 0.01, bead.y + 0.01, 0.016); g.fillStyle = '#fffbe8'; g.fill(hi); }
  }

  // ---- the figure ---------------------------------------------------------------------------------
  function place(g, P) {
    const c = Math.cos(P.rot), s = Math.sin(P.rot);
    g.translate(0, P.pivot); g.transform(c, -s, s, c, 0, 0); g.translate(0, -P.pivot); g.scale(P.sx || 1, P.sy || 1);
  }
  const NO_LIGHTS = { wheelA: '#9fe9ff', wheelB: '#9fe9ff', tail: '#ffffff', lamp: '#ffffff' };
  function paint(D, P, lights) {
    const j = P.j, look = P.look, gear = look.gear || BASE_GEAR, pal = D.pal;
    if (look.spikes) spikes(D, j, pal);
    head(D, j, look, pal, gear.helmet);
    leg(D, j, 0, pal); skate(D, j.anL, j.scL, j.syaw, -1, pal, lights.wheelA, gear.skates);
    leg(D, j, 1, pal); skate(D, j.anR, j.scR, j.syaw, 1, pal, lights.wheelB, gear.skates);
    shorts(D, j, pal);
    jersey(D, j, pal);
    arm(D, j, 0, pal); arm(D, j, 1, pal);
    if (look.tail) { const G = tail(D, P.tail, look.tail, pal, P.fan); if (P.rib && gear.ribbon !== 'none') ribbon(D, P, G, pal, gear.ribbon); }
  }

  // A ghost must be one flat translucent shape, so it is painted opaque off screen and laid down once.
  let ghostCanvas = null;
  function drawGhost(g, P, pal) {
    const col = (pal || P.look.pal).fur, D = { g, pal: full(pal || P.look.pal), lod: 1, flat: col, fine: false, fa: 0, rw: RIM_W };
    const W = g.canvas && g.canvas.width, H = g.canvas && g.canvas.height;
    if (!g.getTransform || !W || typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') { g.save(); place(g, P); paint(D, P, NO_LIGHTS); g.restore(); return; }
    const m = g.getTransform();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const u of [-2.3, 2.3]) for (const v of [P.pivot - 2.3, P.pivot + 2.5]) {
      const X = m.a * u + m.c * v + m.e, Y = m.b * u + m.d * v + m.f;
      x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    const w = x1 - x0, h = y1 - y0;
    if (w < 1 || h < 1) return;
    if (!ghostCanvas) ghostCanvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
    if (ghostCanvas.width < w || ghostCanvas.height < h) { ghostCanvas.width = Math.max(w, ghostCanvas.width); ghostCanvas.height = Math.max(h, ghostCanvas.height); }
    const o = ghostCanvas.getContext('2d');
    o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, w, h);
    o.setTransform(m.a, m.b, m.c, m.d, m.e - x0, m.f - y0);
    D.g = o; place(o, P); paint(D, P, NO_LIGHTS);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(ghostCanvas, 0, 0, w, h, x0, y0, w, h); g.restore();
  }

  /** Draw a racer from behind. The context must already map metres (y up) to the canvas, origin between the wheels. */
  function draw(g, P, pal, lights, opt) {
    opt = opt || {};
    if (opt.ghost) { drawGhost(g, P, pal); return; }
    // pixels per metre, so rims never drop below a pixel and hairline details only appear when she is big
    const m = g.getTransform ? g.getTransform() : null, ppm = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 115;
    const D = { g, pal: full(pal || P.look.pal), lod: opt.lod ? 1 : 0, flat: null, fine: ppm > 45, fa: clamp((ppm - 45) / 30, 0, 1), rw: Math.max(RIM_W, 1.2 / ppm),
      rimL: opt.rimL || RIM, rimR: opt.rimR || RIM, aL: opt.rimL ? 0.7 : 0.3, aR: opt.rimR ? 0.7 : 0.3 };
    g.save(); place(g, P); paint(D, P, lights || NO_LIGHTS); g.restore();
  }

  root.FlashJuno = { Rig, draw, LOOKS, GEAR };
})(typeof globalThis !== 'undefined' ? globalThis : this);
