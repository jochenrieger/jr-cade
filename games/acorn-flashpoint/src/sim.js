/* Acorn Overdrive · Flashpoint – fixed-step race simulation.
   Pure state machine: no DOM, no audio, no rendering. Runs in the page and in Node (tests/sim.test.cjs).
   Units: metres, seconds, radians. A racer lives in track coordinates: s along the centre line, x across it
   (positive to the right), y above the surface. The legs are the engine: every berm has an apex, and the
   moment she starts to stand up out of her crouch is graded against it. */
(function (root) {
  'use strict';

  const DT = 1 / 120;
  const G = 9.81;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

  // ---- Track cross-section: a flat with a quarter-round bank on each side ----------------------
  const W = 7.5;               // half width, centre line to rail
  const WF = 5.0;              // half width of the flat
  const RB = 2.5;              // the bank rises (|x| - WF)² / (2 · RB)
  const RAIL = 0.35;           // the wheels stop this far inside the rail
  const BANK_GAIN = 16, BANK_MAX = 0.5;    // superelevation in radians per curvature, and its limit
  const bankY = x => { const a = Math.abs(x) - WF; return a > 0 ? a * a / (2 * RB) : 0; };
  const bankSlope = x => { const a = Math.abs(x) - WF; return a > 0 ? Math.sign(x) * a / RB : 0; };

  // ---- Rider --------------------------------------------------------------------------------
  const H_STAND = 0.80, H_CROUCH = 0.42;   // centre of mass above the wheels
  const T_DOWN = 0.16, T_UP = 0.16;        // seconds for a full crouch / a full extension
  const HANDS_OFF = 1.4;                   // Juno's own legs take over after this rest
  // Tunables the tests may override: air drag (1/m), rolling resistance (m/s²), the automatic share of a
  // pump (1 = the table below), rival rubber band toward a leading Juno (within 150 m, per 150 m beyond) and a trailing one.
  const TUNE = { AERO: 0.0026, ROLL: 0.2, AUTO: 1, RUBBER: 0.03, FAR: 0.05, WAIT: 0.13 };

  // Speed tiers: the stride ceiling in m/s and the share of the air drag that is left.
  const TIERS = [
    { name: 'Cruise', v: 36.1, drag: 1 },
    { name: 'Flow', v: 40.6, drag: 0.92 },
    { name: 'Surge', v: 44.4, drag: 0.86 },
    { name: 'Flashpoint', v: 48.1, drag: 0.8 },
  ];
  const STRIDE_ACC = 9, STRIDE_BAND = 5;   // she strides at this rate until this close to her ceiling
  const TUCK = 0.5;                        // share of the air drag a full crouch removes

  // The apex of a berm is where its curvature peaks; a dip has its apex in the trough.
  const K_MIN = 1 / 130, K_FULL = 1 / 50;  // curvature that counts as a berm / that pays in full
  const KV_MIN = 0.0016, DIP_TIGHT = 0.8;  // vertical curvature that counts as a dip, and what it pays
  const APEX_GAP = 44;                     // metres between two apexes at least
  const BAND = 6;                          // half length of the band painted on the wood
  const PERF_M = 6, PERF_T = 0.14;         // Perfect: within this many metres or seconds of the apex
  const GOOD_M = 14, GOOD_T = 0.32;        // Good
  const LEAD_M = 30, LEAD_T = 0.75;        // a stand-up this far before the apex is graded at all
  const ARM_C = 0.45, ARM_T = 0.08;        // crouch depth and hold that arm a pump
  // Speed a berm pays in m/s at 100, 150 and 190 km/h (4.5/3/1, 7.5/5.5/2.5 and 11.5/8.5/4.5 km/h).
  const PAY_V = [27.78, 41.67, 52.78];
  const PAY = { auto: [1.25, 0.83, 0.28], good: [2.08, 1.53, 0.69], perfect: [3.19, 2.36, 1.25] };
  const PUMP_RATE = 20;                    // a pump arrives at this rate (m/s²)
  const GLIDE_T = { good: 0.8, perfect: 1.2 }, GLIDE = 0.55;   // a timed pump carries: for this long the wind takes only this share
  const FLASH_T = 0.22;                    // seconds of boost for every Perfect at the top tier

  const A_STEER = 40, GRIP = 3.6;          // lateral acceleration of a full carve (m/s²), edge damping (1/s)
  const STEER_RATE = 12;
  const RUD_GAIN = 1.5, RUD_DRAG = 0.07;   // tail rudder: more carve, at this drag per m/s of speed
  const TAIL_BRAKE = 7;                    // the tail held out with no carve scrubs speed (m/s²)
  const BRAKE = 9, SCRAPE = 3, HIT_LOSS = 0.3, HIT_BREAK = 4.5, RAIL_BREAK = 0.45;
  const BOOST_ACC = 12, V_BOOST = 52;      // boost pads, landed tricks, slingshots
  const OD_ACC = 14, V_OD = 60, OD_NEED = 3, OD_TIME = 5, OD_BONUS = 0.75, OD_CAP = 6;
  const PAD_T = 0.55, START_T = 0.9, SLING_T = 0.3;
  const DRAFT = 0.45, DRAFT_MIN = 2.5, DRAFT_MAX = 30, DRAFT_X = 1.4;
  const KICK = 0.13, KICK_POP = 0.45, KICK_MIN = 4.5, KICK_MAX = 8.5, KICK_LEN = 10, KICK_W = 5.0, KICK_H = 0.9;
  const POP_FULL = 0.5;                    // share of a full extension on the kicker that counts as a full pop
  const PAD_LEN = 12, PAD_W = 3.6;
  const I_TUCK = 0.40;                     // moment of inertia tucked, relative to extended
  const TORQUE = 17, L_MAX = 4.5;          // roll authority (extended: rad/s², rad/s)
  const ROT_DAMP = 6.5, ROT_SPRING = 34, ROT_PULL = 26;      // let go, she pulls herself level with at most this much (rad/s²)
  const PERFECT = 0.16, CLEAN = 0.44, SKETCHY = 1.4;       // roll left at touchdown, in radians
  const PERFECT_BONUS = 1.25, SHAKY_KEEP_BEST = 0.95, SHAKY_KEEP_WORST = 0.8, WHIP_SAVE = 0.5;
  const ROLL_OK = 0.5;                     // an air from a crest must be this high before an arrow rolls her
  const AIR_DRIFT = 0.4;                   // share of the corner's pull that acts on her while she is in the air
  const BAIL_DRAG = 3, BAIL_KEEP = 0.8, BAIL_TIME = 0.75;
  const WHIP_TIME = 0.42, WHIP_BUFFER = 0.12, WHIPS_PER_AIR = 2;
  const ROLL_T = [0, 0.5, 1.0, 1.6], WHIP_T = [0.25, 0.15];  // seconds of boost a landed trick is worth
  const GELS = 5;
  const COUNT_STEP = 90, COUNTDOWN = 3 * COUNT_STEP / 120, RUNOUT = 1.4;   // three counts of 0.75 s

  const hOf = c => H_STAND - (H_STAND - H_CROUCH) * c;

  function rng(S) {                          // mulberry32, state kept in the sim for determinism
    S.seed = (S.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(S.seed ^ (S.seed >>> 15), 1 | S.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function hash(str) {                       // FNV-1a, for the daily run
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h | 0;
  }

  // ---- Circuits -------------------------------------------------------------------------------
  // Control points [east, north, height] of a closed cubic B-spline. Features sit at metres from the line.
  const CIRCUITS = [
    {
      id: 'ring', name: 'Cape Coral Ring', note: 'Pure flow: six berms, a chicane, a kicker over the line', laps: 4, left: '#ff4f8b', right: '#3df0d0', landmark: 'tunnel',
      cps: [[0, -60, 6], [0, -31, 6.6], [0, -1, 7.2], [2, 28, 7.8], [19, 53, 8.4], [47, 63, 9], [76, 68, 9.6], [104, 59, 10], [121, 36, 10.2],
        [123, 6, 10.3], [129, -24, 10.3], [148, -47, 9.6], [163, -72, 8.9], [166, -102, 8.1], [161, -131, 7.4], [140, -151, 6.7], [111, -156, 6],
        [81, -153, 5.6], [52, -150, 5.7], [23, -142, 5.8], [4, -120, 5.9], [0, -90, 5.9]],
      rollers: [],
      pads: [{ s: 170, x: 1.5 }, { s: 470, x: 0 }],
      kickers: [{ s: 606, x: 0 }],
      acorns: [{ s: 634, x: 0, h: 3 }, { s: 118, x: 4.8 }, { s: 290, x: -4.6 }, { s: 350, x: 4.6 }, { s: 520, x: 0 }, { s: 560, x: 4.8 }],
    },
    {
      id: 'hook', name: 'Lighthouse Hook', note: 'Two hairpins for the tail, esses, four rollers in a row', laps: 2, left: '#ffb44a', right: '#8f7bff', landmark: 'lighthouse',
      cps: [[0, -120, 5], [0, -97, 5.5], [0, -73, 6], [0, -49, 6.5], [0, -25, 7.1], [0, -1, 7.6], [5, 22, 8.1], [18, 42, 8.6], [38, 55, 9.1],
        [62, 60, 9.6], [85, 55, 10], [105, 42, 9.8], [119, 23, 9.6], [124, 0, 9.5], [124, -23, 9.3], [133, -45, 9.2], [155, -54, 9], [177, -47, 9.2],
        [188, -26, 9.6], [188, -2, 9.9], [194, 21, 10.2], [209, 39, 10.5], [231, 47, 10.8], [255, 48, 11.1], [279, 48, 11.4], [302, 42, 11.2],
        [319, 26, 10.9], [328, 4, 10.5], [328, -19, 10.1], [328, -43, 9.7], [334, -66, 9.3], [347, -86, 8.9], [354, -109, 8.6], [351, -133, 8.2],
        [339, -153, 7.8], [329, -175, 7.5], [328, -199, 7.2], [324, -222, 6.8], [306, -237, 6.5], [282, -237, 6.2], [263, -223, 5.9], [242, -213, 5.5],
        [218, -212, 5.2], [194, -212, 4.9], [170, -212, 4.8], [146, -212, 4.8], [122, -212, 4.9], [98, -212, 4.9], [74, -212, 4.9], [50, -212, 4.9],
        [27, -206, 4.9], [9, -190, 4.9], [1, -168, 5], [0, -144, 5]],
      rollers: [{ s: 996, n: 3, len: 50, amp: 0.45 }],
      pads: [{ s: 430, x: -1.5 }, { s: 628, x: 1.5 }, { s: 905, x: 1.5 }],
      kickers: [{ s: 1236, x: 0 }],
      acorns: [{ s: 4, x: 0, h: 3 }, { s: 216, x: 4.8 }, { s: 393, x: -5 }, { s: 486, x: 4.8 }, { s: 748, x: 4.6 }, { s: 867, x: 5 }, { s: 1069, x: 0 }, { s: 1189, x: 4.8 }],
    },
    {
      id: 'moon', name: 'Moonpath Drop', note: 'Fast sweepers, three rollers, the big drop through the gates', laps: 2, left: '#c8ff4a', right: '#2bb6ff', landmark: 'gates',
      cps: [[0, -140, 4], [0, -108, 4.2], [0, -76, 4.4], [0, -44, 4.6], [0, -12, 4.8], [0, 20, 5], [0, 52, 6.3], [-1, 84, 7.6], [-12, 113, 8.9],
        [-30, 140, 10.2], [-35, 171, 11.6], [-26, 202, 12.9], [-7, 227, 14.2], [14, 251, 15.3], [35, 276, 16.1], [61, 292, 16.9], [93, 293, 17.7],
        [121, 278, 18.5], [141, 254, 18.9], [162, 229, 18.6], [180, 203, 16.6], [188, 173, 13.9], [188, 141, 11.2], [188, 109, 8.4], [188, 77, 6.7],
        [188, 45, 6.1], [194, 13, 5.4], [214, -11, 5.5], [238, -32, 5.6], [246, -63, 5.6], [236, -93, 5.7], [211, -113, 5.8], [184, -129, 5.9],
        [165, -155, 6], [160, -186, 5.9], [147, -215, 5.7], [121, -233, 5.4], [89, -235, 5.2], [57, -235, 5], [26, -227, 4.7], [5, -203, 4.5],
        [0, -172, 4.2]],
      rollers: [{ s: 98, n: 2, len: 48, amp: 0.45 }],
      bumps: [{ s: 668, w: 15, amp: 1.7 }],
      pads: [{ s: 396, x: 0 }, { s: 762, x: 0 }, { s: 1140, x: 1.5 }],
      kickers: [{ s: 1296, x: 0 }],
      acorns: [{ s: 5, x: 0, h: 3 }, { s: 311, x: 4.6 }, { s: 475, x: 4.8 }, { s: 702, x: 0, h: 2.6 }, { s: 822, x: -4.6 }, { s: 939, x: 4.8 }, { s: 1034, x: -4.6 }, { s: 1229, x: 4.8 }],
    },
  ];

  function smooth(a, n, passes) {            // closed moving average over the first n entries
    const b = new Float64Array(n);
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < n; i++) b[i] = (a[(i + n - 1) % n] + 2 * a[i] + a[(i + 1) % n]) / 4;
      for (let i = 0; i < n; i++) a[i] = b[i];
    }
  }

  /** Build a circuit. `v` may mirror it left to right and replace what lies on it (the daily run). */
  function buildTrack(def, v) {
    v = v || {};
    const mir = v.mirror ? -1 : 1;
    const cps = def.cps.map(p => [p[0] * mir, p[1], p[2]]), m = cps.length, SUB = 48;
    // 1. the spline as a dense polyline
    const dense = [];
    for (let i = 0; i < m; i++) {
      const p0 = cps[(i + m - 1) % m], p1 = cps[i], p2 = cps[(i + 1) % m], p3 = cps[(i + 2) % m];
      for (let k = 0; k < SUB; k++) {
        const t = k / SUB, t2 = t * t, t3 = t2 * t;
        const b0 = (1 - 3 * t + 3 * t2 - t3) / 6, b1 = (3 * t3 - 6 * t2 + 4) / 6, b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, b3 = t3 / 6;
        dense.push([b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0], b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2], b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1]]);
      }
    }
    // 2. arc length over the ground, then one sample per metre; the line sits where the first span starts
    const dn = dense.length, cum = new Float64Array(dn + 1);
    for (let i = 0; i < dn; i++) { const a = dense[i], b = dense[(i + 1) % dn]; cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[2] - a[2]); }
    const L = cum[dn], n = Math.round(L), ds = L / n;
    const X = new Float64Array(n + 1), Y = new Float64Array(n + 1), Z = new Float64Array(n + 1);
    for (let i = 0, j = 0; i < n; i++) {
      const d = i * ds;
      while (cum[j + 1] < d) j++;
      const a = dense[j], b = dense[(j + 1) % dn], t = (d - cum[j]) / (cum[j + 1] - cum[j] || 1);
      X[i] = lerp(a[0], b[0], t); Y[i] = lerp(a[1], b[1], t); Z[i] = lerp(a[2], b[2], t);
    }
    // 3. rollers: a run of cosine waves laid onto a straight
    for (const r of def.rollers || []) {
      for (let i = 0; i < n; i++) {
        const u = (i * ds - r.s) / r.len;
        if (u > 0 && u < r.n) Y[i] += r.amp * (1 - Math.cos(2 * Math.PI * u)) / 2;
      }
    }
    // a single crest (or, with a negative height, a dip)
    for (const b of def.bumps || []) {
      for (let i = 0; i < n; i++) { const u = (i * ds - b.s) / b.w; if (Math.abs(u) < 3) Y[i] += b.amp * Math.exp(-u * u); }
    }
    // 4. heading (0 = north, growing clockwise), curvature (positive = right turn), pitch, vertical curvature
    const th = new Float64Array(n + 1), kap = new Float64Array(n + 1), pit = new Float64Array(n + 1), kv = new Float64Array(n + 1), bank = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      let h = Math.atan2(X[b] - X[a], Z[b] - Z[a]);
      if (i) h = th[i - 1] + wrap(h - th[i - 1]);
      th[i] = h;
      pit[i] = (Y[b] - Y[a]) / (2 * ds);
      kv[i] = (Y[b] - 2 * Y[i] + Y[a]) / (ds * ds);
    }
    const turn = Math.round((th[n - 1] + wrap(th[0] - th[n - 1]) - th[0]) / (2 * Math.PI)) * 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      kap[i] = ((b ? th[b] : th[0] + turn) - (i ? th[a] : th[n - 1] - turn)) / (2 * ds);
    }
    smooth(kap, n, 2); smooth(kv, n, 2);
    const ks = Float64Array.from(kap.subarray(0, n)); smooth(ks, n, 60);
    const line = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) bank[i] = clamp(-BANK_GAIN * ks[i], -BANK_MAX, BANK_MAX);
    const kl = Float64Array.from(kap.subarray(0, n)); smooth(kl, n, 260);
    for (let i = 0; i < n; i++) line[i] = clamp(240 * kl[(i + 8) % n], -(W - 2.4), W - 2.4);   // the inside of what is coming
    X[n] = X[0]; Y[n] = Y[0]; Z[n] = Z[0]; th[n] = th[0] + turn; kap[n] = kap[0]; pit[n] = pit[0]; kv[n] = kv[0]; bank[n] = bank[0]; line[n] = line[0];

    // 5. apexes: peaks of the curvature and troughs of the dips, the strongest first, kept apart
    const ka = Float64Array.from(kap.subarray(0, n)); smooth(ka, n, 30);
    const kd = Float64Array.from(kv.subarray(0, n)); smooth(kd, n, 12);
    const cand = [];
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n, w = Math.abs(ka[i]);
      if (w >= K_MIN && w >= Math.abs(ka[a]) && w > Math.abs(ka[b])) cand.push({ s: i * ds, w: w / K_FULL, side: Math.sign(ka[i]), dip: false });
      if (kd[i] >= KV_MIN && kd[i] >= kd[a] && kd[i] > kd[b]) cand.push({ s: i * ds, w: DIP_TIGHT - 0.001, side: 0, dip: true });
    }
    cand.sort((p, q) => q.w - p.w);
    const apex = [];
    const far = (a, b) => { let d = Math.abs(a - b) % L; if (d > L / 2) d = L - d; return d; };
    for (const c of cand) if (apex.every(o => far(o.s, c.s) >= APEX_GAP)) apex.push(c);
    apex.sort((p, q) => p.s - q.s);
    apex.forEach((a, i) => { a.id = i; a.tight = a.dip ? DIP_TIGHT : clamp(a.w, 0.45, 1); a.r = a.dip ? 0 : 1 / (a.w * K_FULL); });

    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, kMax = 0;
    for (let i = 0; i < n; i++) { minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]); minZ = Math.min(minZ, Z[i]); maxZ = Math.max(maxZ, Z[i]); kMax = Math.max(kMax, Math.abs(kap[i])); }
    const pads = v.pads || def.pads || [], acorns = v.acorns || def.acorns || [];
    const T = {
      id: def.id, key: def.id + (v.key ? ':' + v.key : ''), name: def.name, note: def.note, laps: def.laps, pace: def.pace || 1, left: mir < 0 ? def.right : def.left, right: mir < 0 ? def.left : def.right,
      landmark: def.landmark, mirror: mir < 0,
      L, n, ds, X, Y, Z, th, kap, pit, kv, bank, line, kMax, apex,
      box: { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 },
      pads: pads.map((p, i) => ({ id: i, s: p.s, x: p.x * mir, len: PAD_LEN, w: PAD_W })),
      kickers: (def.kickers || []).map((k, i) => ({ id: i, s: k.s, x: k.x * mir, len: KICK_LEN, w: KICK_W })),
      acorns: acorns.map((a, i) => ({ id: i, s: a.s, x: a.x * mir, h: a.h || 0.9 })),
      rollers: def.rollers || [],
    };
    return T;
  }

  const cache = {};
  /** The circuit with this id (or index). `variant` = { key, mirror, pads, acorns } builds a variation of it. */
  function track(id, variant) {
    const def = typeof id === 'number' ? CIRCUITS[id] : CIRCUITS.find(c => c.id === id) || CIRCUITS[0];
    const key = def.id + (variant && variant.key ? ':' + variant.key : '');
    return cache[key] || (cache[key] = buildTrack(def, variant));
  }

  /** Curvature, pitch, vertical curvature, bank and the pilots' line at arc length s. */
  function seg(T, s, o) {
    let f = s / T.ds; f -= Math.floor(f / T.n) * T.n;
    let i = Math.floor(f); if (i >= T.n) i = T.n - 1;
    const t = f - i;
    o.kap = lerp(T.kap[i], T.kap[i + 1], t); o.kv = lerp(T.kv[i], T.kv[i + 1], t);
    o.pit = lerp(T.pit[i], T.pit[i + 1], t); o.bank = lerp(T.bank[i], T.bank[i + 1], t);
    o.line = lerp(T.line[i], T.line[i + 1], t);
    return o;
  }

  /** World position of a point x across the track and h above its surface. Also returns heading and bank. */
  function point(T, s, x, h, o) {
    let f = s / T.ds; f -= Math.floor(f / T.n) * T.n;
    let i = Math.floor(f); if (i >= T.n) i = T.n - 1;
    const t = f - i;
    const th = lerp(T.th[i], T.th[i + 1], t), bk = lerp(T.bank[i], T.bank[i + 1], t);
    const cb = Math.cos(bk), sb = Math.sin(bk), hh = bankY(x) + h;
    const lat = x * cb - hh * sb, up = x * sb + hh * cb, c = Math.cos(th), sn = Math.sin(th);
    o.x = lerp(T.X[i], T.X[i + 1], t) + c * lat;
    o.z = lerp(T.Z[i], T.Z[i + 1], t) - sn * lat;
    o.y = lerp(T.Y[i], T.Y[i + 1], t) + up;
    o.th = th; o.bank = bk;
    return o;
  }

  /** Distance from b forward to a along the lap, in [0, L). */
  const ahead = (T, a, b) => { let d = (a - b) % T.L; if (d < 0) d += T.L; return d; };
  /** Signed gap a - b along the lap, in [-L/2, L/2). */
  const gap = (T, a, b) => { let d = (a - b) % T.L; if (d < -T.L / 2) d += T.L; else if (d >= T.L / 2) d -= T.L; return d; };

  // ---- The daily run --------------------------------------------------------------------------
  const MODS = [
    { id: 'tailwind', name: 'Tailwind', note: 'A sixth less wind' },
    { id: 'rush', name: 'Acorn Rush', note: 'Twice the acorns' },
    { id: 'hotpads', name: 'Hot Pads', note: 'Pads burn twice as long' },
    { id: 'mirror', name: 'Mirror Night', note: 'Nothing extra, just the wrong way round' },
  ];
  /** The run of a date ('2026-12-14'): a circuit, mirrored or not, with its pads and acorns reshuffled and one twist. */
  function daily(date) {
    const R = { seed: hash('flashpoint ' + date) };
    const def = CIRCUITS[Math.floor(rng(R) * CIRCUITS.length)], mod = MODS[Math.floor(rng(R) * MODS.length)];
    const mirror = mod.id === 'mirror' || rng(R) < 0.5, base = track(def.id);
    const lanes = [-4.6, -2.4, 0, 2.4, 4.6], free = s => s > 110 && s < base.L - 40 && base.kickers.every(k => Math.abs(gap(base, s, k.s + 20)) > 60);
    const spots = (n, minGap) => {
      const out = [];
      for (let tries = 0; out.length < n && tries < 400; tries++) {
        const s = Math.round(rng(R) * base.L);
        if (free(s) && out.every(o => Math.abs(gap(base, s, o.s)) >= minGap)) out.push({ s, x: lanes[Math.floor(rng(R) * lanes.length)] });
      }
      return out.sort((a, b) => a.s - b.s);
    };
    const pads = spots((def.pads || []).length, 120).map(p => ({ s: p.s, x: clamp(p.x, -2.4, 2.4) }));
    const air = (def.acorns || []).filter(a => a.h);                 // the acorns over the kickers stay
    const acorns = air.concat(spots(((def.acorns || []).length - air.length) * (mod.id === 'rush' ? 2 : 1), 34)).sort((a, b) => a.s - b.s);
    return { date, circuit: def.id, mod, mirror, seed: R.seed & 0x7fffffff, variant: { key: 'daily-' + date, mirror, pads, acorns } };
  }

  // ---- Field ----------------------------------------------------------------------------------
  // perfect / good: the share of berms a rival times that well. The first one is the Ace.
  const RIVALS = [
    { name: 'Pepper', kind: 'raccoon', skill: 0.97, perfect: 0.8, good: 0.2, ace: true },
    { name: 'Frost', kind: 'fox', skill: 0.9, perfect: 0.5, good: 0.4 },
    { name: 'Mako', kind: 'otter', skill: 0.82, perfect: 0.2, good: 0.5 },
    { name: 'Miso', kind: 'cat', skill: 0.72, perfect: 0.05, good: 0.3 },
    { name: 'Bramble', kind: 'hedgehog', skill: 0.6, perfect: 0, good: 0.35 },
  ];

  function racer(id, name, kind, skill) {
    return {
      id, name, kind, ai: null, ace: false, pace: 1, rb: 0,
      s: 0, x: 0, v: 0, vx: 0, y: 0, vy: 0, c: 0, steer: 0, lean: 0, wob: 0,
      lap: 0, prog: 0, place: id + 1, lapStart: 0, lapTimes: [], bestLap: 0, finished: false, finishTime: 0,
      mode: 'ride', bailT: 0, air: null, onKick: null, kickPop: 0, padId: -1,
      idle: 0, auto: false, autoCrouch: false, striding: false, rudder: false,
      tier: 0, vs: TIERS[0].v, warm: 0, streak: 0, cold: 0, combo: 0, pend: 0, glideT: 0,
      apI: 0, apD: 0, apGrade: null, apIn: false, apHeld: false,
      boostT: 0, od: 0, pips: 0, odReady: false, gel: 0,
      draft: 0, draftT: 0, railT: 0, bumpT: 0, airHold: false, tailHeld: false, tailBuf: 0, crouchHeld: false, launched: false, lazy: false, holdT: 0,
      stats: { topSpeed: 0, berms: 0, perfects: 0, goods: 0, misses: 0, comboBest: 0, tierBest: 0, airs: 0, rolls: 0, whips: 0, acorns: 0, bails: 0, scrapes: 0, drafts: 0, pads: 0, overdrives: 0 },
      skill: skill == null ? 1 : skill,
    };
  }

  /** A pilot's settings. `perfect` and `good` are the shares of berms it times that well; the rest it leaves to its legs. */
  function pilotOpts(o) {
    o = o || {};
    const skill = o.skill == null ? 1 : o.skill;
    return {
      skill, perfect: o.perfect == null ? (skill >= 1 ? 1 : 0.6 * skill) : o.perfect, good: o.good == null ? (skill >= 1 ? 0 : 0.3) : o.good,
      rolls: o.rolls == null ? (skill > 0.85 ? 2 : skill > 0.65 ? 1 : 0) : o.rolls,
      whips: o.whips == null ? skill > 0.7 : o.whips, lane: o.lane || 0, acorns: !!o.acorns, pump: o.pump !== false,
      tuck: o.tuck !== false, held: false, apId: -1, rel: null, upT: 0, airId: 0, plan: null, count: 0,
    };
  }

  /** A race (default), a solo time attack (rivals: 0) or an open session (laps: 0). */
  function create(opts) {
    opts = opts || {};
    const T = track(opts.track == null ? 0 : opts.track, opts.variant);
    const laps = opts.laps == null ? T.laps : opts.laps;                 // 0 = Bulb: open end, nobody else on the circuit
    const rivals = opts.rivals == null ? (laps ? RIVALS.length : 0) : Math.min(opts.rivals, RIVALS.length);
    const mod = opts.mod || '';
    const S = {
      track: T, laps, mod, tick: laps ? -COUNTDOWN * 120 : 0, time: laps ? -COUNTDOWN : 0,
      ended: false, finishT: -1, seed: (opts.seed == null ? 20261214 : opts.seed) | 0,
      aero: mod === 'tailwind' ? 0.85 : 1, padT: PAD_T * (mod === 'hotpads' ? 2 : 1),
      racers: [], events: [], acorns: T.acorns.map(a => ({ id: a.id, s: a.s, x: a.x, h: a.h, got: false })),
    };
    const P = racer(0, 'Juno', 'squirrel', 1);
    S.racers.push(P);
    for (let i = 0; i < rivals; i++) {
      const d = RIVALS[i], R = racer(i + 1, d.name, d.kind, d.skill);
      R.pace = lerp(0.9, 1.0, d.skill) * (opts.pace || T.pace);
      R.ace = !!d.ace;
      R.ai = pilotOpts({ skill: d.skill, perfect: d.perfect, good: d.good, lane: (i % 2 ? 1 : -1) * (0.6 + 0.4 * i) });
      S.racers.push(R);
    }
    // the grid: two by two behind the line, the fastest in front, Juno at the back
    const order = S.racers.slice(1).concat(P);
    order.forEach((R, i) => {
      const row = Math.floor(i / 2);
      R.s = T.L - 5 - 5.5 * row - (i % 2 ? 2.2 : 0); R.x = i % 2 ? 2.4 : -2.4; R.prog = R.s - T.L;
      if (!rivals) { R.s = T.L - 5; R.x = 0; R.prog = -5; }
      if (!laps) { R.s = T.L - 4; R.x = 0; R.prog = -4; R.v = 20; }
      R.vs = TIERS[0].v * R.pace;
      let best = 1e9;
      T.apex.forEach((a, k) => { const d = ahead(T, a.s, R.s); if (d < best) { best = d; R.apI = k; } });
    });
    S.racers.slice().sort((a, b) => b.prog - a.prog).forEach((R, k) => { R.place = k + 1; });
    S.player = P;
    return S;
  }

  /** What a berm pays in m/s for a grade at speed v. */
  function pay(grade, v, tight) {
    const t = PAY[grade];
    const p = v <= PAY_V[0] ? t[0] : v >= PAY_V[2] ? t[2] : v < PAY_V[1] ? lerp(t[0], t[1], (v - PAY_V[0]) / (PAY_V[1] - PAY_V[0])) : lerp(t[1], t[2], (v - PAY_V[1]) / (PAY_V[2] - PAY_V[1]));
    return p * tight * clamp(v / 15, 0, 1);
  }
  const perfWin = v => Math.max(PERF_M, PERF_T * v), goodWin = v => Math.max(GOOD_M, GOOD_T * v), leadWin = v => Math.max(LEAD_M, LEAD_T * v);

  /** How close a stand-up would be to the apex right now: 0 outside the window, 1 on the apex. Negative once past it. */
  function pumpCue(R) {
    if (R.air || R.mode !== 'ride' || R.apGrade) return 0;
    const d = R.apD, lead = leadWin(R.v);
    if (d > lead || d < -goodWin(R.v)) return 0;
    return d >= 0 ? 1 - d / lead : -(1 + d / goodWin(R.v));
  }

  function setTier(S, R, tier, why) {
    tier = clamp(tier, 0, TIERS.length - 1);
    if (tier === R.tier) return;
    const was = R.tier; R.tier = tier; R.streak = 0; R.cold = 0;
    if (tier === 0) R.warm = 0;
    if (tier > R.stats.tierBest) R.stats.tierBest = tier;
    S.events.push({ type: 'tier', r: R.id, tier, was, why });
  }
  /** Book a berm with its grade and move between the tiers. */
  function rate(S, R, grade) {
    const st = R.stats; st.berms++;
    const hit = grade === 'perfect', ok = hit || grade === 'good';
    if (hit) { st.perfects++; R.combo++; R.streak++; if (R.combo > st.comboBest) st.comboBest = R.combo; }
    else { R.combo = 0; R.streak = 0; if (grade === 'good') st.goods++; else if (grade === 'miss') st.misses++; }
    if (ok) R.warm++; else R.warm = Math.max(0, R.warm - 1);
    R.cold = (R.tier >= 2 ? hit : ok) ? 0 : R.cold + 1;
    if (R.tier === 0) { if (R.warm >= 2) setTier(S, R, 1, 'pump'); }
    else if (R.tier < 3 && R.streak >= 2) setTier(S, R, R.tier + 1, 'pump');
    else if (R.tier >= 2 && R.cold >= 2) setTier(S, R, R.tier - 1, 'cold');
    else if (R.tier === 1 && R.cold >= 3) setTier(S, R, 0, 'cold');
    else if (R.tier === 3 && hit) R.boostT += FLASH_T;
  }
  /** A clean trick counts toward Flow and holds the tier she has. */
  function trickHolds(S, R) { R.cold = 0; R.warm++; if (R.tier === 0 && R.warm >= 2) setTier(S, R, 1, 'trick'); }

  function bankAcorns(S, R, n) {
    R.stats.acorns += n; R.gel = (R.gel + n) % GELS;
    if (R.od > 0) R.od = Math.min(OD_CAP, R.od + OD_BONUS * n);
    else if (R.odReady) R.boostT += 0.5 * n;
    else { R.pips += n; if (R.pips >= OD_NEED) { R.pips = OD_NEED; R.odReady = true; S.events.push({ type: 'odReady', r: R.id }); } }
  }

  function rollName(n) { return n === 1 ? 'Barrel Roll' : n === 2 ? 'Double Barrel Roll' : n === 3 ? 'Triple Barrel Roll' : n + 'x Barrel Roll'; }

  function bail(S, R, reason, height) {
    R.mode = 'bail'; R.bailT = 0; R.v *= BAIL_KEEP; R.boostT = 0; R.pend = 0; R.glideT = 0; R.combo = 0;
    if (R.od > 0) { R.od = 0; S.events.push({ type: 'odEnd', r: R.id }); }
    if (R.id === 0) for (const a of S.acorns) if (a.air) { a.got = false; a.air = false; }
    R.stats.bails++;
    setTier(S, R, R.tier - 2, 'bail');
    S.events.push({ type: 'bail', r: R.id, reason, height });
  }

  function land(S, R) {
    const A = R.air, err = Math.abs(wrap(A.phi));
    R.air = null;
    const rolls = Math.round(A.phi / (2 * Math.PI)), n = Math.abs(rolls);
    // a whip that is at least half done is saved as a shaky landing without its boost
    const whipOpen = A.whipT >= 0, whipFall = whipOpen && A.whipT < WHIP_TIME * WHIP_SAVE;
    if (!n && !A.whips && !whipOpen && !A.acorns && err <= CLEAN) {       // a plain hop
      R.wob = wrap(A.phi);
      if (A.t > 0.3) S.events.push({ type: 'touch', r: R.id, t: A.t, height: A.peak });
      return;
    }
    const result = whipFall || err > SKETCHY ? 'bail' : err > CLEAN || whipOpen ? 'sketchy' : 'clean';
    R.wob = result === 'bail' ? 0 : wrap(A.phi);
    if (result === 'bail') { bail(S, R, whipFall ? 'whip' : 'rotation', A.peak); return; }
    const items = [];
    if (n) items.push({ k: 'roll', label: rollName(n), t: ROLL_T[Math.min(n, 3)] });
    for (let i = 0; i < A.whips; i++) items.push({ k: 'whip', label: 'Tail Whip', t: WHIP_T[Math.min(i, 1)] });
    if (A.acorns) items.push({ k: 'acorn', label: A.acorns > 1 ? A.acorns + ' Acorns' : 'Acorn', t: 0 });
    let base = 0; for (const it of items) base += it.t;
    const perfect = result === 'clean' && n > 0 && err <= PERFECT;
    const mult = result === 'sketchy' ? 0 : perfect ? PERFECT_BONUS : 1;
    const boost = base * mult;
    if (result === 'sketchy') {                      // she keeps her tier but loses speed
      const off = clamp((err - CLEAN) / (SKETCHY - CLEAN), whipOpen ? 0.4 : 0, 1);
      R.v *= SHAKY_KEEP_BEST + (SHAKY_KEEP_WORST - SHAKY_KEEP_BEST) * off;
    } else {
      R.boostT += boost;
      if (n || A.whips) trickHolds(S, R);
    }
    R.stats.airs++; R.stats.rolls += n; R.stats.whips += A.whips;
    if (A.acorns) { bankAcorns(S, R, A.acorns); for (const a of S.acorns) a.air = false; }
    S.events.push({ type: 'bank', r: R.id, result, perfect, items, boost, mult, height: A.peak, rolls, airId: A.id });
  }

  function takeoff(S, R, kick, inp) {
    R.air = { id: S.tick, t: 0, peak: 0, phi: 0, L: 0, whipT: -1, whips: 0, acorns: 0, armed: !inp.dir, kick };
    if (kick && R.tailBuf > 0) { R.air.whipT = 0; R.tailBuf = 0; S.events.push({ type: 'whipStart', r: R.id }); }
    S.events.push({ type: 'takeoff', r: R.id, kick, speed: R.v, vy: R.vy, pop: kick ? R.kickPop : 0 });
  }

  /** The apex is behind her: whoever did not time it gets what Juno's own legs make of it. */
  function settle(S, R, ap, inp) {
    const own = inp.crouch && !R.auto;                  // still crouched by hand: stood up too late
    if (R.apHeld && inp.crouch && !R.ai) R.lazy = true; // held through the whole berm: Juno takes the legs
    if (R.air || R.mode !== 'ride' || R.finished || R.v < 6) return;     // flown over or slid through: it does not count
    if (R.apGrade === 'perfect' || R.apGrade === 'good') return;
    const gain = pay('auto', R.v, ap.tight) * TUNE.AUTO, grade = R.apGrade === 'miss' || own ? 'miss' : 'auto';
    R.pend += gain;
    rate(S, R, grade);
    S.events.push({ type: 'pump', r: R.id, grade, gain, off: R.apGrade === 'miss' ? R.apOff : own ? -goodWin(R.v) : 0, tight: ap.tight, apex: ap.id, tier: R.tier, combo: 0 });
  }

  const Q = {};

  function stepRacer(S, R, inp) {
    const T = S.track, dt = DT, hold = S.time < 0, coast = R.finished;
    const bailed = R.mode === 'bail', inAir = !!R.air, v = R.v;
    seg(T, R.s, Q);

    let kicker = null;
    if (!inAir) for (const k of T.kickers) if (ahead(T, R.s, k.s) < k.len && Math.abs(R.x - k.x) < k.w / 2) kicker = k;

    // -- the apex ahead and its window
    const gw = goodWin(v), lead = leadWin(v);
    let ap = T.apex[R.apI], d = gap(T, ap.s, R.s);
    if (d < -gw) {
      if (!hold) settle(S, R, ap, inp);
      R.apI = (R.apI + 1) % T.apex.length; R.apGrade = null; R.apIn = false; R.apHeld = false;
      ap = T.apex[R.apI]; d = gap(T, ap.s, R.s);
    }
    R.apD = d;
    if (!R.apIn && d <= lead) { R.apIn = true; R.apHeld = !!inp.crouch; }
    if (!inp.crouch) R.apHeld = false;

    // -- legs
    const hPrev = hOf(R.c), held = R.holdT, wasAir = R.airHold;
    R.idle = inp.crouch ? 0 : R.idle + dt;
    if (!inp.crouch) { R.lazy = false; R.holdT = 0; R.airHold = false; } else if (!hold) { R.holdT += dt; if (inAir) R.airHold = true; }   // a tuck carried through the air is no wind-up
    if (R.holdT > 0.3 && v < 12 && !R.ai) R.lazy = true;                 // crouched and crawling: Juno takes the legs
    R.auto = TUNE.AUTO > 0 && !bailed && !inAir && !hold && !R.ai && (R.idle > HANDS_OFF || R.lazy);
    if (R.auto) {
      // she winds up for the berm, stands up through its apex, and tucks when she is at her ceiling
      const windup = d > 0 && d < Math.max(16, 0.45 * v), after = d <= 0;
      R.autoCrouch = !kicker && !after && (windup || v > R.vs - 0.6);
    } else R.autoCrouch = false;
    const want = bailed ? 1 : (R.auto ? R.autoCrouch : inp.crouch) ? 1 : 0;
    if (want > R.c) R.c = Math.min(1, R.c + dt / T_DOWN);
    else if (want < R.c) R.c = Math.max(0, R.c - dt / T_UP);
    const hd = (hOf(R.c) - hPrev) / dt;

    // -- the pump: the moment she starts to stand up, measured against the apex
    const rel = R.crouchHeld && !inp.crouch;
    if (rel && !wasAir && !hold && !bailed && !inAir && !kicker && !coast && !R.apGrade && held >= ARM_T && R.c >= ARM_C && d <= lead && d >= -gw && v > 6) {
      const a = Math.abs(d), grade = a <= perfWin(v) ? 'perfect' : a <= gw ? 'good' : 'miss';
      R.apGrade = grade; R.apOff = d;
      if (grade !== 'miss') {
        const gain = pay(grade, v, ap.tight);
        R.pend += gain; R.glideT = GLIDE_T[grade];
        rate(S, R, grade);
        S.events.push({ type: 'pump', r: R.id, grade, gain, off: d, tight: ap.tight, apex: ap.id, tier: R.tier, combo: R.combo });
      }
    }

    // -- the start: standing up out of a crouch as the lamp turns green is a launch
    if (!R.launched && R.id === 0 && S.laps) {
      if (rel && R.c > 0.5) {
        const t = S.time;
        if (t >= -0.06 && t <= 0.3) {
          const quality = t <= 0.12 ? 1 : lerp(1, 0.5, (t - 0.12) / 0.18);
          R.boostT += START_T * quality; R.launched = true;
          S.events.push({ type: 'launch', r: 0, quality });
        }
      }
      if (S.time > 0.3) R.launched = true;
    }
    R.crouchHeld = !!inp.crouch;

    // -- along the track
    let acc = 0;
    R.striding = false; R.rudder = false;
    const tier = TIERS[R.tier], pace = R.pace * (1 + R.rb);
    R.vs += (tier.v * pace - R.vs) * Math.min(1, 2.5 * dt);
    if (R.glideT > 0) R.glideT -= dt;
    const aero = TUNE.AERO * S.aero * tier.drag / (pace * pace) * (1 - TUCK * R.c) * (1 - DRAFT * R.draft) * (R.glideT > 0 ? GLIDE : 1);
    if (hold) { R.v = 0; }
    else if (!inAir) {
      acc -= G * Q.pit / Math.hypot(1, Q.pit);
      if (kicker && !R.onKick) R.kickPop = 0;
      if (kicker && !bailed && hd > 0) R.kickPop = Math.min(1, R.kickPop + hd * dt / (H_STAND - H_CROUCH) / POP_FULL * (R.auto ? 0.4 : 1));   // standing up on a kicker is a pop
      // strides: she pushes on her own while she stands, toward the ceiling of her tier
      const vs = R.vs * (coast ? 0.6 : 1);
      if (!bailed && R.c < 0.6 && v < vs && !inp.brake) { acc += STRIDE_ACC * clamp((vs - v) / STRIDE_BAND, 0, 1) * (1 - R.c / 0.6); R.striding = v < vs - 1.5; }
      R.rudder = !!inp.tail && !bailed && v > 4;
      let drag = (bailed ? BAIL_DRAG : TUNE.ROLL) + aero * v * v;
      if (R.rudder) drag += inp.dir ? RUD_DRAG * v : TAIL_BRAKE;
      if (inp.brake || coast) drag += coast ? 4 : BRAKE;
      if (R.railT > 0) drag += SCRAPE;
      acc -= Math.min(v / dt, drag);
    } else acc -= aero * v * v;
    if (R.boostT > 0 && !hold) { R.boostT = Math.max(0, R.boostT - dt); acc += BOOST_ACC * clamp((V_BOOST - v) / 8, 0, 1); }
    if (R.od > 0) {
      R.od -= dt; acc += OD_ACC * clamp((V_OD - v) / 8, 0, 1);
      if (R.od <= 0) { R.od = 0; S.events.push({ type: 'odEnd', r: R.id }); }
    }
    if (!hold) {
      R.v = Math.max(0, R.v + acc * dt);
      if (R.pend > 0) { const g = Math.min(R.pend, PUMP_RATE * dt); R.v += g; R.pend -= g; }
    }
    if (R.v > R.stats.topSpeed) R.stats.topSpeed = R.v;

    // -- across the track: carve against the load of the corner; the bank and the camber help
    if (!hold) {
      if (!inAir) {
        R.steer += (clamp(inp.dir || 0, -1, 1) - R.steer) * Math.min(1, STEER_RATE * dt);
        const A = A_STEER * (R.rudder && inp.dir ? RUD_GAIN : 1) * clamp(v / 8, 0, 1);
        const sl = bankSlope(R.x);
        let ax = -Q.kap * v * v - G * Math.sin(Q.bank) - G * sl / (1 + sl * sl) - GRIP * R.vx;
        ax += bailed || coast ? -1.5 * R.x : R.steer * A;
        R.vx += ax * dt;
      } else R.vx += -AIR_DRIFT * Q.kap * v * v * dt;
      R.x += R.vx * dt;
      const lim = W - RAIL;
      if (Math.abs(R.x) >= lim) {
        const side = Math.sign(R.x), hit = R.vx * side;
        R.x = side * lim;
        if (hit > 0) {
          if (R.railT === 0) { R.stats.scrapes++; S.events.push({ type: 'scrape', r: R.id, hit, side }); }
          R.v = Math.max(0, R.v - HIT_LOSS * hit); R.vx = -0.2 * R.vx;
          if (hit > HIT_BREAK && R.tier >= 2) setTier(S, R, R.tier - 1, 'rail');
        }
        R.railT += dt;
        if (R.railT > RAIL_BREAK && R.railT - dt <= RAIL_BREAK && R.tier >= 2) setTier(S, R, R.tier - 1, 'rail');
      } else if (Math.abs(R.x) < lim - 0.05) R.railT = 0;
      // presentation state kept here so replays match: how far she leans into the carve
      const want = clamp((R.steer * 0.5 + Q.kap * v * v / 44) * clamp(v / 12, 0, 1), -0.75, 0.75);
      R.lean += (want - R.lean) * Math.min(1, 7 * dt);
      R.wob *= Math.exp(-9 * dt);
    }

    // -- tail input (edge), buffered shortly before a kicker
    const tailEdge = inp.tail && !R.tailHeld;
    R.tailHeld = !!inp.tail;
    if (R.tailBuf > 0) R.tailBuf -= dt;
    if (tailEdge && !inAir && !bailed) R.tailBuf = WHIP_BUFFER;

    // -- forward, and the line
    const sd = R.v / Math.max(0.5, 1 - Q.kap * R.x);
    R.s += sd * dt;
    if (R.s >= T.L) {
      R.s -= T.L; R.lap++;
      const tc = S.time - (sd > 0 ? R.s / sd : 0);
      if (R.lap > 1) {
        const lt = tc - R.lapStart; R.lapTimes.push(lt);
        const best = !R.bestLap || lt < R.bestLap; if (best) R.bestLap = lt;
        if (R.id === 0) for (const a of S.acorns) { a.got = false; a.air = false; }
        if (S.laps && R.lap > S.laps && !R.finished) { R.finished = true; R.finishTime = tc; }
        S.events.push({ type: 'lap', r: R.id, lap: R.lap - 1, time: lt, best, finished: R.finished, total: tc });
      } else if (R.id === 0) S.events.push({ type: 'lap', r: 0, lap: 0, time: 0, best: false, finished: false, total: tc });
      R.lapStart = tc;
    }
    R.prog = (R.lap - 1) * T.L + R.s;

    // -- pads
    if (!inAir && !hold) {
      let on = -1;
      for (const p of T.pads) if (ahead(T, R.s, p.s) < p.len && Math.abs(R.x - p.x) < p.w / 2) on = p.id;
      if (on >= 0 && on !== R.padId && !bailed) { R.boostT = Math.max(R.boostT, S.padT); R.stats.pads++; S.events.push({ type: 'pad', r: R.id, pad: on }); }
      R.padId = on;
    }

    // -- Overdrive: three acorns charge it, the boost key fires it
    if (inp.boost && R.odReady && !bailed && !hold) {
      R.odReady = false; R.pips = 0; R.od = OD_TIME; R.stats.overdrives++;
      S.events.push({ type: 'overdrive', r: R.id });
    }

    // -- off the ground: the end of a kicker throws her, a crest lets go of her when the ground falls away faster
    if (R.onKick && !kicker && !inAir && !bailed && !hold) {
      R.vy = clamp(R.v * KICK * (1 + KICK_POP * R.kickPop), KICK_MIN, KICK_MAX); R.y = KICK_H;
      takeoff(S, R, true, inp);
    }
    R.onKick = kicker;
    const fall = -G - R.v * R.v * Q.kv;
    if (R.y > 0 || R.vy > 0 || fall > 0) {
      R.vy += fall * dt; R.y += R.vy * dt;
      if (R.y <= 0) { R.y = 0; R.vy = 0; if (R.air) land(S, R); }
      else if (!R.air && R.y > 0.05) takeoff(S, R, false, inp);
    }

    if (R.air) {
      const A = R.air;
      A.t += dt;
      if (R.y > A.peak) A.peak = R.y;
      // roll: angular momentum L, tucking lowers the moment of inertia
      const I = I_TUCK + (1 - I_TUCK) * (1 - R.c) * (1 - R.c);
      // An arrow still held from carving does not start a roll: it has to be pressed in the air.
      if (!inp.dir) A.armed = true;
      if (inp.dir && A.armed && (A.kick || A.peak > ROLL_OK) && R.mode === 'ride') A.L = clamp(A.L + Math.sign(inp.dir) * TORQUE * dt, -L_MAX, L_MAX);
      else {
        const dd = wrap(A.phi);
        A.L += (-ROT_DAMP * A.L - clamp(ROT_SPRING * dd, -ROT_PULL, ROT_PULL)) * dt;
      }
      A.phi += A.L / I * dt;
      if (tailEdge && A.whipT < 0 && A.whips < WHIPS_PER_AIR && R.mode === 'ride') { A.whipT = 0; S.events.push({ type: 'whipStart', r: R.id }); }
      if (A.whipT >= 0) {
        A.whipT += dt;
        if (A.whipT >= WHIP_TIME) { A.whipT = -1; A.whips++; S.events.push({ type: 'whip', r: R.id, n: A.whips }); }
      }
    }

    // -- acorns hang on the circuit for Juno alone
    if (R.id === 0 && !bailed && !hold) {
      for (const a of S.acorns) {
        if (a.got || Math.abs(gap(T, a.s, R.s)) > 2.2 || Math.abs(a.x - R.x) > 1.7 || Math.abs(R.y + 0.8 - a.h) > 1.6) continue;
        a.got = true;
        if (R.air) { a.air = true; R.air.acorns++; }
        else bankAcorns(S, R, 1);
        S.events.push({ type: 'acorn', r: 0, id: a.id, air: !!R.air, gel: (R.gel + (R.air ? R.air.acorns : 0)) % GELS });
      }
    }

    // -- bail recovery
    if (R.mode === 'bail') {
      R.bailT += dt;
      if (R.bailT > BAIL_TIME && !R.air) { R.mode = 'ride'; S.events.push({ type: 'recover', r: R.id }); }
    }
  }

  /** Slipstream, contact between racers, places, the rubber band and the Ace's Overdrive. */
  function field(S) {
    const T = S.track, rs = S.racers, n = rs.length, dt = DT;
    for (let i = 0; i < n; i++) {
      const R = rs[i];
      let tow = false;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const O = rs[j], d = gap(T, O.s, R.s);                 // positive: O is ahead
        if (d > DRAFT_MIN && d < DRAFT_MAX && Math.abs(O.x - R.x) < DRAFT_X && O.v > 10 && !R.air) tow = true;
        // contact: skaters push each other aside, the one behind gives way
        if (j > i && Math.abs(d) < 1.5 && Math.abs(O.x - R.x) < 0.9 && Math.abs(O.y - R.y) < 0.9 && S.time > 0) {
          const dx = O.x - R.x || (i % 2 ? 0.01 : -0.01), push = (0.9 - Math.abs(dx)) / 2 * Math.sign(dx);
          R.x -= push; O.x += push;
          const rel = O.vx - R.vx; R.vx += rel * 0.4 - Math.sign(dx) * 1.2; O.vx -= rel * 0.4 - Math.sign(dx) * 1.2;
          const back = d > 0 ? R : O, front = d > 0 ? O : R;
          if (back.v > front.v) back.v -= (back.v - front.v) * 0.35;
          if (R.bumpT <= 0 && O.bumpT <= 0) { S.events.push({ type: 'bump', r: R.id, o: O.id }); R.bumpT = O.bumpT = 0.5; }
        }
      }
      if (R.bumpT > 0) R.bumpT -= dt;
      R.draft = clamp(R.draft + (tow ? dt / 0.35 : -dt / 0.5), 0, 1);
      if (tow) {
        R.draftT += dt;
        if (R.draftT >= 0.4 && R.draftT - dt < 0.4) { R.stats.drafts++; S.events.push({ type: 'draft', r: R.id }); }
      } else {
        // leaving a tow she has held for a while gives a slingshot
        if (R.draftT >= 1.0 && !R.air) { R.boostT += SLING_T; S.events.push({ type: 'sling', r: R.id }); }
        R.draftT = 0;
      }
    }
    if (S.tick % 6 === 0) {
      const order = rs.slice().sort((a, b) => (a.finished || b.finished) ? (a.finished && b.finished ? a.finishTime - b.finishTime : a.finished ? -1 : 1) : b.prog - a.prog);
      const P = S.player, lead = P.prog, total = S.laps * T.L;
      order.forEach((R, k) => {
        if (R.place !== k + 1) { if (R.id === 0 && S.time > 1) S.events.push({ type: 'place', r: 0, place: k + 1, was: R.place }); R.place = k + 1; }
        // rivals close up a little when Juno pulls away and ease off when she falls back
        if (R.ai && R.id !== 0) { const d = clamp((lead - R.prog) / 150, -1, 2.4); R.rb = d > 1 ? TUNE.RUBBER + TUNE.FAR * (d - 1) : d > 0 ? TUNE.RUBBER * d : TUNE.WAIT * d; }
        // the Ace carries one Overdrive into the second half of the race
        if (R.ace && !R.aceGiven && total && R.prog > 0.5 * total) { R.aceGiven = true; R.odReady = true; S.events.push({ type: 'odReady', r: R.id }); }
      });
    }
  }

  const NONE = { crouch: false, dir: 0, tail: false, boost: false, brake: false };

  function step(S, inp) {
    if (S.ended) return S;
    S.tick++; S.time = S.tick / 120;          // from the tick count, so a second is exactly 120 ticks
    if (S.laps && S.time <= 0) {
      const t = -S.tick;
      if (t > 0 && t % COUNT_STEP === 0) S.events.push({ type: 'count', n: t / COUNT_STEP });
      if (t === 0) {
        S.events.push({ type: 'go' });
        for (const R of S.racers) if (R.ai && rng(S) < R.skill) R.boostT = START_T * 0.8 * R.skill;
      }
    }
    for (const R of S.racers) {
      if (R.id === 0) stepRacer(S, R, R.finished ? NONE : inp || NONE);
      else { const ri = R.inp || (R.inp = {}); pilot(S, R, ri, R.ai); stepRacer(S, R, ri); }
    }
    field(S);
    const P = S.player;
    if (P.finished && S.finishT < 0) { S.finishT = S.time; S.events.push({ type: 'finish', r: 0, place: P.place, time: P.finishTime, best: P.bestLap }); }
    if (S.finishT >= 0 && S.time - S.finishT >= RUNOUT) { S.ended = true; S.events.push({ type: 'end' }); }
    return S;
  }

  /** Close the shutter by hand (Bulb, or a race given up). */
  function finish(S) { if (!S.ended) { S.ended = true; S.events.push({ type: 'end' }); } }

  // ---- The pilot: skates by the same five inputs as the player ---------------------------------
  const QP = {};
  function pilot(S, R, inp, o) {
    const T = S.track;
    inp.dir = 0; inp.tail = false; inp.boost = false; inp.brake = false;
    if (R.mode === 'bail' || R.finished) { inp.crouch = false; return inp; }
    if (S.time < 0) { inp.crouch = S.time > -1.2 && S.time < -0.02; return inp; }   // crouch for the launch
    const v = R.v;
    if (R.air) {
      const A = R.air;
      if (o.airId !== A.id) {
        o.airId = A.id; o.count++;
        const left = (R.vy + Math.sqrt(Math.max(0, R.vy * R.vy + 2 * G * R.y))) / G;       // time until she is down again
        const n = left > 1.62 ? 2 : left > 1.0 ? 1 : 0;
        o.plan = { rolls: A.kick ? Math.min(n, o.rolls) : 0, dir: o.count % 2 ? 1 : -1, whip: A.kick && o.whips && left > 0.62 && o.count % 3 !== 0 };
      }
      const pl = o.plan, goal = pl.rolls * 2 * Math.PI;
      if (pl.whip && A.whips === 0 && A.whipT < 0 && A.t > 0.05) inp.tail = true;
      if (!A.armed) inp.crouch = true;                               // let go of the carve first, then press
      else if (pl.rolls && Math.abs(A.phi) < goal - 1.0) { inp.dir = pl.dir; inp.crouch = true; }
      else inp.crouch = !pl.rolls || Math.abs(wrap(A.phi)) < 0.2;
      o.held = false;
      return inp;
    }
    seg(T, R.s, QP);
    const kap = QP.kap, bk = QP.bank;
    // the line: the inside of what is coming, a personal lane, and whatever is worth crossing the track for
    let target = seg(T, R.s + 6 + v * 0.3, QP).line + o.lane;
    let near = 90;
    for (const k of T.kickers) { const d = ahead(T, k.s, R.s); if (d < near && (o.rolls || o.whips)) { near = d; target = k.x; } }
    for (const p of T.pads) { const d = ahead(T, p.s + p.len * 0.5, R.s); if (d < 70 && d < near && Math.abs(p.x - R.x) < 5.5) { near = d; target = p.x; } }
    if (o.acorns) for (const a of S.acorns) { const d = ahead(T, a.s, R.s); if (!a.got && d < 60 && d < near) { near = d; target = a.x; } }
    for (const O of S.racers) {                                      // go round whoever is in the way
      if (O === R) continue;
      const d = gap(T, O.s, R.s);
      if (d > 0.5 && d < 14 && Math.abs(O.x - target) < 1.3 && O.v < v + 1) target = O.x + (O.x > R.x ? -1.9 : 1.9);
    }
    target = clamp(target, -(W - 1.6), W - 1.6);
    const A = A_STEER * clamp(v / 8, 0, 1) || 1;
    const sl = bankSlope(R.x), wantV = clamp((target - R.x) * 2.2, -7, 7);
    const u = (kap * v * v + G * Math.sin(bk) + G * sl / (1 + sl * sl) + GRIP * wantV + 3 * (wantV - R.vx)) / A;
    inp.dir = clamp(u, -1, 1);
    inp.tail = Math.abs(u) > 1.04 && v > 14;                         // the rudder, when a carve alone will not hold
    // slow down only for what even the rudder cannot hold
    let kMax = 0;
    for (let d = 8; d < 8 + v * 0.9; d += 6) kMax = Math.max(kMax, Math.abs(seg(T, R.s + d, QP).kap));
    if (kMax * v * v > A_STEER * RUD_GAIN * 0.9 + 6) inp.brake = true;

    // legs: wind up for the apex ahead and stand up where this pilot's timing puts it
    const d = R.apD, pw = perfWin(v), gw = goodWin(v), lead = leadWin(v);
    if (o.apId !== R.apI) {
      o.apId = R.apI;
      const r = rng(S), e = rng(S);
      // rel: where to stand up, as a share of the Perfect window (within ±1) or beyond it toward the Good one
      o.rel = !o.pump ? null : r < o.perfect ? (e - 0.5) * 1.3 : r < o.perfect + o.good ? 1.15 + e * 0.75 : null;
    }
    if (o.upT > 0) o.upT -= DT;
    let kickSoon = false, onKick = !!R.onKick;
    for (const k of T.kickers) { const dk = ahead(T, k.s, R.s); if (dk < v * 0.35 + 2 && Math.abs(k.x - R.x) < k.w) kickSoon = true; }
    const relAt = o.rel == null ? 0 : Math.abs(o.rel) <= 1 ? o.rel * pw : pw + (o.rel - 1) * (gw - pw);
    const tucked = o.tuck && v > R.vs - 0.7;
    if (onKick) o.held = false;                                       // stand up on the kicker for the pop
    else if (kickSoon) o.held = true;
    else if (o.rel == null) o.held = tucked && (d > lead + 0.3 * v || d < 0);    // leave this berm to the legs: stand before its window
    else if (d <= relAt && d > -gw) { if (o.held) o.upT = 0.2; o.held = false; }
    else if (d > relAt && d < relAt + Math.max(14, 0.4 * v)) o.held = true;      // wind up
    else if (d > relAt && d <= lead + 2) { /* inside the window: whoever is down stays down */ }
    else o.held = tucked && o.upT <= 0 && d > 0;
    inp.crouch = o.held && v > 10;
    if (R.odReady) {
      let straight = true; for (let dd = 0; dd < 80; dd += 10) if (Math.abs(seg(T, R.s + dd, QP).kap) > 0.008) straight = false;
      const total = S.laps * T.L, late = total && R.prog > 0.72 * total, lead = S.player.prog - R.prog;   // the Ace answers Juno, or spends it late
      inp.boost = straight && (!R.ace || late || (lead > -30 && lead < 90));
    }
    return inp;
  }

  // ---- Ghost: a run stored ten times a second ---------------------------------------------------
  const Ghost = {
    EVERY: 12,                                         // ticks between two samples
    BACK: 25,                                          // metres behind the line a run may start
    start() { return { d: [] }; },
    /** Call once per tick from the green lamp on. */
    sample(g, S) { const R = S.player; if (S.tick >= 0 && S.tick % Ghost.EVERY === 0) g.d.push(Math.round(Math.max(0, R.prog + Ghost.BACK) * 10), Math.round(R.x * 100), (Math.min(255, Math.round(R.y * 20)) << 4) | Math.round(R.c * 15)); },
    /** A string of about 5 KB for a minute of skating. */
    encode(g, time) {
      const a = new Uint16Array(g.d.length);
      for (let i = 0; i < g.d.length; i++) a[i] = g.d[i] & 0xffff;
      const b = new Uint8Array(a.buffer); let s = '';
      for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
      return { v: 1, t: Math.round(time * 1000) / 1000, d: btoa(s) };
    },
    decode(o) {
      if (!o || o.v !== 1 || typeof o.d !== 'string') return null;
      try {
        const s = atob(o.d), b = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
        const a = new Uint16Array(b.buffer, 0, b.length >> 1), n = Math.floor(a.length / 3);
        const g = { n, t: o.t, prog: new Float32Array(n), x: new Float32Array(n), y: new Float32Array(n), c: new Float32Array(n) };
        for (let i = 0; i < n; i++) { g.prog[i] = a[i * 3] / 10 - Ghost.BACK; g.x[i] = (a[i * 3 + 1] << 16 >> 16) / 100; g.y[i] = (a[i * 3 + 2] >> 4) / 20; g.c[i] = (a[i * 3 + 2] & 15) / 15; }
        return n > 2 ? g : null;
      } catch (e) { return null; }
    },
    /** Where the ghost is at a race time. Returns false once it has finished. */
    at(g, time, o) {
      const f = time * 120 / Ghost.EVERY;
      if (f < 0 || f >= g.n - 1) return false;
      const i = Math.floor(f), t = f - i;
      o.prog = lerp(g.prog[i], g.prog[i + 1], t); o.x = lerp(g.x[i], g.x[i + 1], t); o.y = lerp(g.y[i], g.y[i + 1], t); o.c = lerp(g.c[i], g.c[i + 1], t);
      o.v = (g.prog[i + 1] - g.prog[i]) * 120 / Ghost.EVERY;
      return true;
    },
    /** The race time at which the ghost had come this far. */
    timeAt(g, prog) {
      let lo = 0, hi = g.n - 1;
      if (prog <= g.prog[0]) return 0;
      if (prog >= g.prog[hi]) return g.t;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.prog[m] <= prog) lo = m; else hi = m; }
      return (lo + (prog - g.prog[lo]) / Math.max(1e-6, g.prog[hi] - g.prog[lo])) * Ghost.EVERY / 120;
    },
  };

  // ---- Medals: set by pilots of fixed skill on the circuit as it is ------------------------------
  const MEDALS = ['Bronze', 'Silver', 'Gold', 'Flash'];
  const medalCache = {};
  /** A solo run by a pilot. Returns the sim after the line. */
  function soloRun(trackId, variant, mod, opts, tweak) {
    const S = create({ track: trackId, variant, mod, rivals: 0, seed: 1 });
    const o = pilotOpts(opts), inp = {}, P = S.player;
    for (let i = 0; i < 120 * 300 && !P.finished; i++) { pilot(S, P, inp, o); if (tweak) tweak(inp); step(S, inp); S.events.length = 0; }
    return S;
  }
  /** Four times in seconds: Bronze is in reach hands off, Silver takes Good timing, Gold mostly Perfect, Flash all of it. */
  function medals(trackId, variant, mod) {
    const key = track(trackId, variant).key + '|' + (mod || '');
    if (medalCache[key]) return medalCache[key];
    const run = (o, tw) => soloRun(trackId, variant, mod, Object.assign({ rolls: 0, whips: false }, o), tw).player.finishTime;
    const off = run({ pump: false, tuck: false }, i => { i.crouch = false; i.boost = false; });
    const good = run({ perfect: 0, good: 1 }, i => { i.boost = false; });
    const mixed = run({ perfect: 0.6, good: 0.4 }, i => { i.boost = false; });
    const perfect = run({ perfect: 1, good: 0 }, i => { i.boost = false; });
    const r = t => Math.round(t * 10) / 10;
    return (medalCache[key] = [r(off + 0.4), r(good + 0.2), r(Math.min(mixed, (good + perfect) / 2) + 0.1), r(perfect + 0.3)]);
  }
  /** 0 = none, 1 = Bronze … 4 = Flash. */
  function medalFor(times, t) { let m = 0; for (let i = 0; i < 4; i++) if (t > 0 && t <= times[i]) m = i + 1; return m; }

  const api = {
    DT, G, W, WF, RB, RAIL, TUNE, TIERS, CIRCUITS, RIVALS, MODS, MEDALS, GELS, OD_TIME, OD_NEED, WHIP_TIME, KICK_LEN, KICK_H, PAD_LEN, COUNTDOWN, BAND,
    H_STAND, H_CROUCH, PERFECT, CLEAN, SKETCHY, ROLL_T, PAY, LEAD_M,
    track, seg, point, bankY, bankSlope, ahead, gap, create, step, finish, pilot, pilotOpts, pumpCue, pay, perfWin, goodWin, leadWin, hOf, wrap, clamp,
    daily, hash, Ghost, soloRun, medals, medalFor,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlashSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
