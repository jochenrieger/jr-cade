/* Acorn Overdrive · Neon Apex – fixed-step race simulation.
   Pure state machine: no DOM, no audio, no rendering. Runs in the page and in Node (tests/sim.test.cjs).
   Units: metres, seconds, radians. A racer lives in track coordinates: s along the centre line, x across it
   (positive to the right), y above the surface. The legs are the engine: the pump equation of the halfpipe
   is applied to berms, dips and kickers. */
(function (root) {
  'use strict';

  const DT = 1 / 120;
  const G = 9.81;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

  // ---- Track cross-section: a flat with a quarter-round bank on each side ----------------------
  const W = 6.5;               // half width, centre line to rail
  const WF = 4.0;              // half width of the flat
  const RB = 2.5;              // the bank rises (|x| - WF)² / (2 · RB)
  const RAIL = 0.35;           // the wheels stop this far inside the rail
  const BANK_GAIN = 13, BANK_MAX = 0.44;   // superelevation in radians per curvature, and its limit
  const bankY = x => { const a = Math.abs(x) - WF; return a > 0 ? a * a / (2 * RB) : 0; };
  const bankSlope = x => { const a = Math.abs(x) - WF; return a > 0 ? Math.sign(x) * a / RB : 0; };

  // ---- Rider --------------------------------------------------------------------------------
  const H_STAND = 0.80, H_CROUCH = 0.42;   // centre of mass above the wheels
  const T_DOWN = 0.20, T_UP = 0.19;        // seconds for a full crouch / a full extension
  const HANDS_OFF = 1.4, DUCK_COST = 0.35; // Juno's own legs take over after this rest; share charged for a wrong move
  const LAZY_T = 1.5, LAZY_V = 16;         // a crouch held this long below this speed hands the legs to Juno as well
  // Tunables the tests may override: leg limit (m/s²) and the share of it over which extension slows,
  // rolling resistance (m/s²), air drag (1/m), share of a pump Juno manages on her own, rival rubber band.
  const TUNE = { A_LEG: 52, A_SOFT: 0.4, ROLL: 0.2, AERO: 0.0035, AUTO: 0.4, RUBBER: 0.04, WAIT: 0.1 };
  const PUMP_K = 1.0;                      // a full pump in the tightest berm adds 38 % of her speed, up to cruising speed
  const K_REF = 1 / 30, KV_REF = 0.04;    // curvature of a berm / of a dip that counts as the full transition
  const ZONE = 0.12;                       // pump value from which a stretch counts as a berm, a dip or a crest
  const GOOD_PUMP = 0.03;                  // share of her speed a pump must add to extend the flow
  const V_STRIDE = 26, STRIDE_ACC = 10, V_PUSH = 14;     // strides push toward this speed and fade out as she reaches it
  const TUCK = 0.55;                       // share of the air drag a full crouch removes
  const A_STEER = 26, GRIP = 3.6;          // lateral acceleration of a full carve (m/s²), edge damping (1/s)
  const TUCK_STEER = 0.25, STEER_RATE = 12;
  const RUD_GAIN = 1.55, RUD_DRAG = 0.085; // tail rudder: more carve, at this drag per m/s of speed
  const BRAKE = 9, SCRAPE = 6, HIT_LOSS = 0.5, HIT_BREAK = 3.5, RAIL_BREAK = 0.3;
  const BOOST_ACC = 12, V_BOOST = 44;      // boost pads, landed tricks, slingshots
  const OD_ACC = 14, V_OD = 48, OD_NEED = 3, OD_TIME = 5, OD_BONUS = 0.75, OD_CAP = 6;
  const PAD_T = 0.5, START_T = 0.7, SLING_T = 0.25;
  const FLOW_MAX = 8, FLOW_V = 0.015, FLOW_D = 0.03;       // per link: stride speed up, air drag down
  const DRAFT = 0.45, DRAFT_MIN = 2.5, DRAFT_MAX = 24, DRAFT_X = 1.3;
  const KICK = 0.17, KICK_POP = 0.45, KICK_MIN = 4.5, KICK_MAX = 9.5, KICK_LEN = 8, KICK_W = 4.4, KICK_H = 0.8;
  const POP_FULL = 0.5;                    // share of a full extension on the kicker that counts as a full pop
  const PAD_LEN = 9, PAD_W = 3.2;
  const I_TUCK = 0.40;                     // moment of inertia tucked, relative to extended
  const TORQUE = 17, L_MAX = 4.5;          // roll authority (extended: rad/s², rad/s)
  const ROT_DAMP = 6.5, ROT_SPRING = 34, ROT_PULL = 26;      // let go, she pulls herself level with at most this much (rad/s²)
  const PERFECT = 0.16, CLEAN = 0.44, SKETCHY = 1.4;       // roll left at touchdown, in radians
  const PERFECT_BONUS = 1.25, SHAKY_KEEP_BEST = 0.93, SHAKY_KEEP_WORST = 0.68, WHIP_SAVE = 0.5;
  const ROLL_OK = 0.5;                     // an air from a crest must be this high before an arrow rolls her
  const AIR_DRIFT = 0.4;                   // share of the corner's pull that acts on her while she is in the air
  const BAIL_DRAG = 5, BAIL_KEEP = 0.65, BAIL_TIME = 1.2;
  const WHIP_TIME = 0.42, WHIP_BUFFER = 0.12, WHIPS_PER_AIR = 2;
  const ROLL_T = [0, 0.5, 1.0, 1.6], WHIP_T = [0.25, 0.15];  // seconds of boost a landed trick is worth
  const GELS = 5;
  const COUNTDOWN = 3, RUNOUT = 1.4;

  const hOf = c => H_STAND - (H_STAND - H_CROUCH) * c;

  function rng(S) {                          // mulberry32, state kept in the sim for determinism
    S.seed = (S.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(S.seed ^ (S.seed >>> 15), 1 | S.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ---- Circuits -------------------------------------------------------------------------------
  // Control points [east, north, height] of a closed cubic B-spline. Features sit at metres from the line.
  const CIRCUITS = [
    {
      id: 'ring', name: 'Cape Coral Ring', note: 'Flowing berms, a kicker on the line', laps: 3, left: '#ff4f8b', right: '#3df0d0',
      cps: [[0, -64, 6], [0, -22, 6], [0, 20, 6.5], [0, 62, 8], [6, 104, 10], [44, 124, 11.5], [90, 114, 11], [126, 92, 10],
        [136, 58, 8.5], [128, 28, 7.5], [114, 2, 6.5], [128, -24, 5.5], [136, -56, 4.8], [124, -92, 4.2], [86, -110, 4],
        [42, -112, 4.2], [4, -100, 5]],
      rollers: [{ s: 506, n: 2, len: 22, amp: 0.25 }],
      pads: [{ s: 232, x: 1.5 }, { s: 404, x: 0 }, { s: 618, x: 1.5 }],
      kickers: [{ s: 52, x: 0 }],
      acorns: [{ s: 80, x: 0, h: 3 }, { s: 165, x: 4.2 }, { s: 372, x: -3.5 }, { s: 528, x: 0 }, { s: 596, x: 4.3 }],
    },
    {
      id: 'hook', name: 'Lighthouse Hook', note: 'Two hairpins, esses, two kickers', laps: 2, pace: 1.015, left: '#ffb44a', right: '#8f7bff',
      cps: [[0, -100, 5], [0, -56, 5], [0, -12, 5.5], [0, 32, 7], [0, 76, 9], [14, 116, 10.5], [52, 128, 11], [84, 104, 10.5],
        [84, 60, 9], [84, 20, 8], [84, -20, 7.5], [104, -52, 7.5], [140, -52, 8], [156, -20, 9], [140, 14, 10], [150, 50, 11],
        [184, 62, 12], [214, 40, 12], [220, 0, 10.5], [220, -40, 8.5], [214, -84, 6.5], [184, -118, 5], [140, -124, 4.5],
        [96, -112, 4], [52, -124, 4], [12, -132, 4.5]],
      rollers: [{ s: 862, n: 3, len: 23, amp: 0.25 }],
      pads: [{ s: 312, x: 0 }, { s: 636, x: 1.5 }, { s: 826, x: 1.5 }, { s: 992, x: 1 }],
      kickers: [{ s: 60, x: 0 }, { s: 668, x: 0 }],
      acorns: [{ s: 88, x: 0, h: 3 }, { s: 240, x: 4.2 }, { s: 460, x: -4.2 }, { s: 590, x: 4.2 }, { s: 698, x: 0, h: 3 }, { s: 898, x: -1.5 }, { s: 962, x: 4.3 }],
    },
    {
      id: 'moon', name: 'Moonpath Drop', note: 'Fast sweepers, the big drop', laps: 2, left: '#c8ff4a', right: '#2bb6ff',
      cps: [[0, -120, 4], [0, -70, 4], [0, -20, 4.5], [0, 30, 6], [-20, 80, 9], [-52, 124, 12.5], [-40, 176, 16], [8, 204, 18.5],
        [62, 196, 19.5], [100, 160, 19.5], [112, 110, 18], [112, 62, 12], [112, 16, 6.5], [128, -26, 5], [170, -44, 5.5],
        [214, -30, 6.5], [250, -56, 7], [252, -106, 6.5], [218, -142, 5.5], [170, -136, 5], [124, -150, 4.5], [78, -168, 4], [30, -164, 4]],
      rollers: [{ s: 926, n: 3, len: 24, amp: 0.27 }],
      bumps: [{ s: 494, w: 13, amp: 1.3 }],
      pads: [{ s: 215, x: 0 }, { s: 655, x: -2 }, { s: 870, x: 1.5 }, { s: 1076, x: 1.5 }],
      kickers: [{ s: 58, x: 0 }],
      acorns: [{ s: 86, x: 0, h: 3 }, { s: 280, x: 3.6 }, { s: 536, x: 0, h: 2.6 }, { s: 650, x: -3.6 }, { s: 760, x: 4.2 }, { s: 962, x: 0 }, { s: 1040, x: 3.6 }],
    },
  ];

  function smooth(a, n, passes) {            // closed moving average over the first n entries
    const b = new Float64Array(n);
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < n; i++) b[i] = (a[(i + n - 1) % n] + 2 * a[i] + a[(i + 1) % n]) / 4;
      for (let i = 0; i < n; i++) a[i] = b[i];
    }
  }

  function buildTrack(def) {
    const cps = def.cps, m = cps.length, SUB = 48;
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
    const kl = Float64Array.from(kap.subarray(0, n)); smooth(kl, n, 220);
    for (let i = 0; i < n; i++) line[i] = clamp(190 * kl[(i + 6) % n], -(W - 2.1), W - 2.1);   // the inside of what is coming
    X[n] = X[0]; Y[n] = Y[0]; Z[n] = Z[0]; th[n] = th[0] + turn; kap[n] = kap[0]; pit[n] = pit[0]; kv[n] = kv[0]; bank[n] = bank[0]; line[n] = line[0];

    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, kMax = 0;
    for (let i = 0; i < n; i++) { minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]); minZ = Math.min(minZ, Z[i]); maxZ = Math.max(maxZ, Z[i]); kMax = Math.max(kMax, Math.abs(kap[i])); }
    const T = {
      id: def.id, name: def.name, note: def.note, laps: def.laps, pace: def.pace || 1, left: def.left, right: def.right,
      L, n, ds, X, Y, Z, th, kap, pit, kv, bank, line, kMax,
      box: { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 },
      pads: (def.pads || []).map((p, i) => ({ id: i, s: p.s, x: p.x, len: PAD_LEN, w: PAD_W })),
      kickers: (def.kickers || []).map((k, i) => ({ id: i, s: k.s, x: k.x, len: KICK_LEN, w: KICK_W })),
      acorns: (def.acorns || []).map((a, i) => ({ id: i, s: a.s, x: a.x, h: a.h || 0.9 })),
      rollers: def.rollers || [],
    };
    return T;
  }

  const cache = {};
  function track(id) {
    const def = typeof id === 'number' ? CIRCUITS[id] : CIRCUITS.find(c => c.id === id) || CIRCUITS[0];
    return cache[def.id] || (cache[def.id] = buildTrack(def));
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

  // ---- Field ----------------------------------------------------------------------------------
  const RIVALS = [
    { name: 'Pepper', kind: 'raccoon', skill: 0.97 },
    { name: 'Frost', kind: 'fox', skill: 0.9 },
    { name: 'Mako', kind: 'otter', skill: 0.82 },
    { name: 'Miso', kind: 'cat', skill: 0.72 },
    { name: 'Bramble', kind: 'hedgehog', skill: 0.6 },
  ];

  function racer(id, name, kind, skill) {
    return {
      id, name, kind, ai: null, pace: 1, rb: 0,
      s: 0, x: 0, v: 0, vx: 0, y: 0, vy: 0, c: 0, steer: 0, lean: 0, wob: 0,
      lap: 0, prog: 0, place: id + 1, lapStart: 0, lapTimes: [], bestLap: 0, finished: false, finishTime: 0,
      mode: 'ride', bailT: 0, air: null, onKick: null, kickPop: 0, padId: -1,
      idle: 0, auto: false, autoCrouch: false, pumping: false, pumpAcc: 0, striding: false, rudder: false,
      q: 0, legs: 1, zone: 0, zoneUsed: 0, zonePeak: 0, curveGain: 0,
      boostT: 0, od: 0, pips: 0, odReady: false, gel: 0, chain: 0,
      draft: 0, draftT: 0, railT: 0, bumpT: 0, tailHeld: false, tailBuf: 0, crouchHeld: false, launched: false, lazy: false, heldZone: false, holdT: 0,
      stats: { topSpeed: 0, pumps: 0, airs: 0, rolls: 0, whips: 0, acorns: 0, bails: 0, scrapes: 0, chainBest: 0, drafts: 0, pads: 0, overdrives: 0 },
      skill: skill == null ? 1 : skill,
    };
  }

  /** A pilot's settings. skill 0..1 decides how many berms it pumps and how it paces itself. */
  function pilotOpts(o) {
    o = o || {};
    const skill = o.skill == null ? 1 : o.skill;
    return {
      skill, pumpAt: o.pumpAt == null ? 0.42 : o.pumpAt, rolls: o.rolls == null ? (skill > 0.85 ? 2 : skill > 0.65 ? 1 : 0) : o.rolls,
      whips: o.whips == null ? skill > 0.7 : o.whips, lane: o.lane || 0, acorns: !!o.acorns, pump: o.pump !== false,
      tuck: o.tuck !== false, held: false, skip: false, zone: 0, airId: 0, plan: null, count: 0,
    };
  }

  function create(opts) {
    opts = opts || {};
    const T = track(opts.track == null ? 0 : opts.track);
    const laps = opts.laps == null ? T.laps : opts.laps;                 // 0 = Bulb: open end, nobody else on the circuit
    const rivals = opts.rivals == null ? (laps ? RIVALS.length : 0) : Math.min(opts.rivals, RIVALS.length);
    const S = {
      track: T, laps, tick: laps ? -COUNTDOWN * 120 : 0, time: laps ? -COUNTDOWN : 0,
      ended: false, finishT: -1, seed: (opts.seed == null ? 20261207 : opts.seed) | 0,
      racers: [], events: [], acorns: T.acorns.map(a => ({ id: a.id, s: a.s, x: a.x, h: a.h, got: false })),
    };
    const P = racer(0, 'Juno', 'squirrel', 1);
    S.racers.push(P);
    for (let i = 0; i < rivals; i++) {
      const d = RIVALS[i], R = racer(i + 1, d.name, d.kind, d.skill);
      R.pace = lerp(0.9, 1.0, d.skill) * (opts.pace || T.pace);
      R.ai = pilotOpts({ skill: d.skill, lane: (i % 2 ? 1 : -1) * (0.5 + 0.35 * i) });
      S.racers.push(R);
    }
    // the grid: two by two behind the line, the fastest in front, Juno at the back
    const order = S.racers.slice(1).concat(P);
    order.forEach((R, i) => {
      const row = Math.floor(i / 2);
      R.s = T.L - 5 - 5.5 * row - (i % 2 ? 2.2 : 0); R.x = i % 2 ? 2.0 : -2.0; R.prog = R.s - T.L;
      if (!laps) { R.s = T.L - 4; R.x = 0; R.prog = -4; R.v = 12; }
    });
    S.racers.slice().sort((a, b) => b.prog - a.prog).forEach((R, k) => { R.place = k + 1; });
    S.player = P;
    return S;
  }

  /** How well a stand-up would pump right now: 0 (none) to 1 (full transition, legs not overloaded). */
  function pumpCue(R) {
    if (R.air || R.mode !== 'ride' || R.q <= 0 || R.zoneUsed >= 1) return 0;
    return R.q * R.legs * clamp(R.v / 8, 0, 1);
  }

  function breakChain(S, R, why) {
    if (R.chain > 0) { R.chain = 0; S.events.push({ type: 'chainLost', r: R.id, why }); }
  }
  function link(S, R) { R.chain++; if (R.chain > R.stats.chainBest) R.stats.chainBest = R.chain; }

  function bankAcorns(S, R, n) {
    R.stats.acorns += n; R.gel = (R.gel + n) % GELS;
    if (R.od > 0) R.od = Math.min(OD_CAP, R.od + OD_BONUS * n);
    else if (R.odReady) R.boostT += 0.5 * n;
    else { R.pips += n; if (R.pips >= OD_NEED) { R.pips = OD_NEED; R.odReady = true; S.events.push({ type: 'odReady', r: R.id }); } }
  }

  function rollName(n) { return n === 1 ? 'Barrel Roll' : n === 2 ? 'Double Barrel Roll' : n === 3 ? 'Triple Barrel Roll' : n + 'x Barrel Roll'; }

  function bail(S, R, reason, height) {
    R.mode = 'bail'; R.bailT = 0; R.v *= BAIL_KEEP; R.pips = 0; R.odReady = false; R.boostT = 0;
    if (R.od > 0) { R.od = 0; S.events.push({ type: 'odEnd', r: R.id }); }
    if (R.id === 0) for (const a of S.acorns) if (a.air) { a.got = false; a.air = false; }
    R.stats.bails++;
    breakChain(S, R, 'bail');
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
    if (result === 'sketchy') {                      // the flow holds but does not grow
      const off = clamp((err - CLEAN) / (SKETCHY - CLEAN), whipOpen ? 0.4 : 0, 1);
      R.v *= SHAKY_KEEP_BEST + (SHAKY_KEEP_WORST - SHAKY_KEEP_BEST) * off;
    } else {
      R.boostT += boost;
      if (n || A.whips) link(S, R);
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

  const Q = {};

  function stepRacer(S, R, inp) {
    const T = S.track, dt = DT, hold = S.time < 0, coast = R.finished;
    const bailed = R.mode === 'bail', inAir = !!R.air, v = R.v;
    seg(T, R.s, Q);

    // -- what is under the wheels: a kicker counts as the full transition
    let kicker = null;
    if (!inAir) for (const k of T.kickers) if (ahead(T, R.s, k.s) < k.len && Math.abs(R.x - k.x) < k.w / 2) kicker = k;
    const aLat = v * v * Math.abs(Q.kap), lean = aLat / Math.hypot(aLat, G);
    const q = kicker ? 1 : clamp(Math.abs(Q.kap) * lean / K_REF + Q.kv / KV_REF, -1, 1);
    const legs = clamp((TUNE.A_LEG - Math.hypot(aLat, Math.max(0, G + v * v * Q.kv))) / (TUNE.A_LEG * TUNE.A_SOFT), 0, 1);
    R.q = q; R.legs = legs;
    const zone = kicker ? 2 : q > ZONE ? 1 : q < -ZONE ? -1 : 0;
    if (zone !== R.zone) {
      // Every berm is worth at least a share of a good pump. Leaving it, Juno gets what her own timing missed.
      if (R.zone === 1 && !inAir && !bailed && v > 6) {
        const floor = TUNE.AUTO * PUMP_K * (H_STAND - H_CROUCH) * Math.min(v, V_STRIDE) * R.zonePeak * legs;
        if (R.curveGain < floor) { R.v += floor - Math.max(0, R.curveGain); S.events.push({ type: 'assist', r: R.id, gain: floor - Math.max(0, R.curveGain) }); }
      }
      if (R.zone === 1 && R.heldZone && inp.crouch) R.lazy = true;   // held through a whole berm: Juno takes the legs
      R.zone = zone; R.zoneUsed = 0; R.zonePeak = 0; R.curveGain = 0; R.heldZone = !!inp.crouch;
      if (zone === 2) R.kickPop = 0;
    }
    if (q > R.zonePeak) R.zonePeak = q;

    // -- legs: crouching is free, standing up is limited by the load on the legs
    const hPrev = hOf(R.c);
    R.idle = inp.crouch ? 0 : R.idle + dt;
    if (!inp.crouch) { R.lazy = false; R.heldZone = false; R.holdT = 0; }
    else if (!hold) { R.holdT += dt; if (R.holdT > LAZY_T && v < LAZY_V) R.lazy = true; }   // crouched and crawling: Juno takes the legs
    R.auto = TUNE.AUTO > 0 && !bailed && !inAir && !hold && !R.ai && (R.idle > HANDS_OFF || R.lazy);
    if (R.auto) {
      if (zone === 0) R.autoCrouch = v > 18;
      else if (zone < 0) R.autoCrouch = true;
      else if (pumpCue(R) > 0.3) R.autoCrouch = false;
    } else R.autoCrouch = false;
    const want = bailed ? 1 : (R.lazy && R.auto ? R.autoCrouch : inp.crouch || R.autoCrouch) ? 1 : 0;
    if (want > R.c) R.c = Math.min(1, R.c + dt / T_DOWN);
    else if (want < R.c) R.c = Math.max(0, R.c - (inAir ? 1 : legs) * dt / T_UP);
    const h = hOf(R.c), hd = (h - hPrev) / dt;

    // -- the start: standing up out of a crouch as the lamp turns green is a launch
    if (!R.launched && R.id === 0 && S.laps) {
      if (R.crouchHeld && !inp.crouch && R.c > 0.5) {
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
    let acc = 0, pumpNow = 0;
    R.striding = false; R.rudder = false;
    const flow = Math.min(R.chain, FLOW_MAX), pace = R.pace * (1 + R.rb);
    const aero = TUNE.AERO / (pace * pace) * (1 - TUCK * R.c) * (1 - DRAFT * R.draft) * (1 - FLOW_D * flow);
    if (hold) { R.v = 0; }
    else if (!inAir) {
      acc -= G * Q.pit / Math.hypot(1, Q.pit);
      // the pump: radial work against the load, as on the transition of the pipe
      // overloaded legs push less far; on a kicker they lift her instead of pushing her on
      let pump = bailed ? 0 : PUMP_K * Math.min(v, V_STRIDE) * hd * q * (hd > 0 ? legs : 1);
      if (pump > 0) {
        if (R.zoneUsed >= 1) pump = 0;               // one full move per berm, dip or crest
        else {
          R.zoneUsed += Math.abs(hd) * dt / (H_STAND - H_CROUCH);
          if (zone === 2 && hd > 0) R.kickPop = Math.min(1, R.kickPop + hd * dt / (H_STAND - H_CROUCH) / POP_FULL);
          if (R.auto) pump *= TUNE.AUTO;
          if (zone === 2) pump = 0;
        }
      } else pump *= zone === 2 ? 0 : DUCK_COST;
      if (zone === 1) R.curveGain += pump * dt;
      acc += pump; pumpNow = pump;
      if (pump > 0) { R.pumpAcc += pump * dt; R.pumping = true; }
      // strides: she pushes on her own while she stands, toward her cruising speed
      const vs = V_STRIDE * pace * (1 + FLOW_V * flow) * (coast ? 0.6 : 1);
      if (!bailed && R.c < 0.6 && v < vs && !inp.brake) { acc += STRIDE_ACC * (1 - v / vs) * (1 - R.c / 0.6); R.striding = v < vs * 0.96; }
      else if (!bailed && v < V_PUSH && !inp.brake) { acc += STRIDE_ACC * (1 - v / V_PUSH); R.striding = true; }   // crouched and slow, she still pushes off
      R.rudder = !!inp.tail && !bailed && v > 4;
      let drag = (bailed ? BAIL_DRAG : TUNE.ROLL) + aero * v * v;
      if (R.rudder) drag += RUD_DRAG * v;
      if (inp.brake || coast) drag += coast ? 4 : BRAKE;
      if (R.railT > 0) drag += SCRAPE;
      acc -= Math.min(v / dt, drag);
    } else acc -= aero * v * v;
    if (R.boostT > 0 && !hold) { R.boostT = Math.max(0, R.boostT - dt); acc += BOOST_ACC * clamp((V_BOOST - v) / 8, 0, 1); }
    if (R.od > 0) {
      R.od -= dt; acc += OD_ACC * clamp((V_OD - v) / 8, 0, 1);
      if (R.od <= 0) { R.od = 0; S.events.push({ type: 'odEnd', r: R.id }); }
    }
    if (R.pumping && (pumpNow <= 0 || inAir)) {
      if (R.pumpAcc > 0.25) {
        const good = !R.auto && R.pumpAcc >= GOOD_PUMP * Math.min(v, V_STRIDE);
        if (!R.auto) R.stats.pumps++;
        if (good && zone !== 2) link(S, R);
        S.events.push({ type: 'pump', r: R.id, gain: R.pumpAcc, auto: R.auto, good });
      }
      R.pumpAcc = 0; R.pumping = false;
    }
    if (!hold) R.v = Math.max(0, R.v + acc * dt);
    if (R.v > R.stats.topSpeed) R.stats.topSpeed = R.v;

    // -- across the track: carve against the load of the corner; the bank and the camber help
    if (!hold) {
      if (!inAir) {
        R.steer += (clamp(inp.dir || 0, -1, 1) - R.steer) * Math.min(1, STEER_RATE * dt);
        const A = A_STEER * (R.rudder ? RUD_GAIN : 1) * (1 - TUCK_STEER * R.c) * clamp(v / 8, 0, 1);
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
          if (hit > HIT_BREAK) breakChain(S, R, 'rail');
        }
        R.railT += dt;
        if (R.railT > RAIL_BREAK) breakChain(S, R, 'rail');
      } else if (Math.abs(R.x) < lim - 0.05) R.railT = 0;
      // presentation state kept here so replays match: how far she leans into the carve
      const want = clamp((R.steer * 0.5 + Q.kap * v * v / 30) * clamp(v / 12, 0, 1), -0.75, 0.75);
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
      if (on >= 0 && on !== R.padId && !bailed) { R.boostT = Math.max(R.boostT, PAD_T); R.stats.pads++; S.events.push({ type: 'pad', r: R.id, pad: on }); }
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
        const d = wrap(A.phi);
        A.L += (-ROT_DAMP * A.L - clamp(ROT_SPRING * d, -ROT_PULL, ROT_PULL)) * dt;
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
        if (a.got || Math.abs(gap(T, a.s, R.s)) > 1.8 || Math.abs(a.x - R.x) > 1.5 || Math.abs(R.y + 0.8 - a.h) > 1.5) continue;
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

  /** Slipstream, contact between racers, places. */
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
        if (R.draftT >= 1.2 && !R.air) { R.boostT += SLING_T; S.events.push({ type: 'sling', r: R.id }); }
        R.draftT = 0;
      }
    }
    if (S.tick % 6 === 0) {
      const order = rs.slice().sort((a, b) => (a.finished || b.finished) ? (a.finished && b.finished ? a.finishTime - b.finishTime : a.finished ? -1 : 1) : b.prog - a.prog);
      const P = S.player, lead = P.prog;
      order.forEach((R, k) => {
        if (R.place !== k + 1) { if (R.id === 0 && S.time > 1) S.events.push({ type: 'place', r: 0, place: k + 1, was: R.place }); R.place = k + 1; }
        // rivals close up a little when Juno pulls away and ease off when she falls back
        if (R.ai && R.id !== 0) { const d = clamp((lead - R.prog) / 150, -1, 1); R.rb = d > 0 ? TUNE.RUBBER * d : TUNE.WAIT * d; }
      });
    }
  }

  const NONE = { crouch: false, dir: 0, tail: false, boost: false, brake: false };

  function step(S, inp) {
    if (S.ended) return S;
    S.tick++; S.time = S.tick / 120;          // from the tick count, so a second is exactly 120 ticks
    if (S.laps && S.time <= 0) {
      const t = -S.tick;
      if (t > 0 && t % 120 === 0) S.events.push({ type: 'count', n: t / 120 });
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
      return inp;
    }
    seg(T, R.s, QP);
    const kap = QP.kap, bk = QP.bank;
    // the line: the inside of what is coming, a personal lane, and whatever is worth crossing the track for
    let target = seg(T, R.s + 6 + v * 0.3, QP).line + o.lane;
    let near = 60;
    for (const k of T.kickers) { const d = ahead(T, k.s, R.s); if (d < near && (o.rolls || o.whips)) { near = d; target = k.x; } }
    for (const p of T.pads) { const d = ahead(T, p.s + p.len * 0.5, R.s); if (d < 45 && d < near && Math.abs(p.x - R.x) < 4.5) { near = d; target = p.x; } }
    if (o.acorns) for (const a of S.acorns) { const d = ahead(T, a.s, R.s); if (!a.got && d < 38 && d < near) { near = d; target = a.x; } }
    for (const O of S.racers) {                                      // go round whoever is in the way
      if (O === R) continue;
      const d = gap(T, O.s, R.s);
      if (d > 0.5 && d < 12 && Math.abs(O.x - target) < 1.3 && O.v < v + 1) target = O.x + (O.x > R.x ? -1.9 : 1.9);
    }
    target = clamp(target, -(W - 1.5), W - 1.5);
    const A = A_STEER * (1 - TUCK_STEER * R.c) * clamp(v / 8, 0, 1) || 1;
    const sl = bankSlope(R.x), wantV = clamp((target - R.x) * 2.2, -7, 7);
    const u = (kap * v * v + G * Math.sin(bk) + G * sl / (1 + sl * sl) + GRIP * wantV + 3 * (wantV - R.vx)) / A;
    inp.dir = clamp(u, -1, 1);
    inp.tail = Math.abs(u) > 1.04 && v > 14;                         // the rudder, when a carve alone will not hold
    // slow down only for what even the rudder cannot hold
    let kMax = 0;
    for (let d = 8; d < 8 + v * 0.9; d += 6) kMax = Math.max(kMax, Math.abs(seg(T, R.s + d, QP).kap));
    if (kMax * v * v > A_STEER * RUD_GAIN * 0.86 + 6) inp.brake = true;
    // legs: tuck when fast, stand up where it pumps, absorb the crests
    const zone = R.zone;
    if (zone !== o.zone) {
      o.zone = zone;
      if (zone > 0) o.skip = !o.pump || rng(S) > o.skill;
    }
    const soon = seg(T, R.s + v * 0.3, QP), aSoon = v * v * Math.abs(soon.kap);
    const qSoon = Math.abs(soon.kap) * aSoon / Math.hypot(aSoon, G) / K_REF + soon.kv / KV_REF;
    let kickSoon = false;
    for (const k of T.kickers) { const d = ahead(T, k.s, R.s); if (d < v * 0.35 + 2 && Math.abs(k.x - R.x) < k.w) kickSoon = true; }
    if (zone > 0) {
      if (o.skip) o.held = false;
      else if (pumpCue(R) > (zone === 2 ? 0.05 : o.pumpAt) || R.zoneUsed >= 1) o.held = false;
    } else if (zone < 0) o.held = true;
    else o.held = o.tuck && (v > V_STRIDE * R.pace * 0.93 || qSoon > ZONE || kickSoon);
    inp.crouch = o.held && v > 10;
    if (R.odReady) { let straight = true; for (let d = 0; d < 70; d += 10) if (Math.abs(seg(T, R.s + d, QP).kap) > 0.008) straight = false; inp.boost = straight; }
    return inp;
  }

  const api = {
    DT, G, W, WF, RB, RAIL, TUNE, CIRCUITS, RIVALS, GELS, OD_TIME, OD_NEED, WHIP_TIME, V_STRIDE, K_REF, KV_REF, KICK_LEN, KICK_H, PAD_LEN, COUNTDOWN, FLOW_MAX,
    H_STAND, H_CROUCH, PERFECT, CLEAN, SKETCHY, ROLL_T,
    track, seg, point, bankY, bankSlope, ahead, gap, create, step, finish, pilot, pilotOpts, pumpCue, hOf, wrap, clamp,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ApexSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
