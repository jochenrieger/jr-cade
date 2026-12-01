/* Acorn Overdrive · Neon Trails – fixed-step simulation.
   Pure state machine: no DOM, no audio, no rendering. Runs in the page and in Node (tests/sim.test.cjs).
   Units: metres, seconds, radians. One coordinate s runs along the ramp profile; above the coping it
   continues as a virtual vertical wall, so an air is the same equation without ground forces. */
(function (root) {
  'use strict';

  const DT = 1 / 120;
  const G = 9.81;

  // ---- Ramp profile -------------------------------------------------------------------------
  const FLAT = 3.0;            // half length of the flat
  const K0 = 1 / 3.4;          // curvature of the transition plateau (radius 3.4 m)
  const K_RAMP = 0.6;          // length over which curvature fades in and out
  const H_COPING = 4.0;        // coping height above the flat
  const DS = 0.005;
  const CURVE_LEN = (Math.PI / 2) / K0 + K_RAMP;

  function curvature(a) {
    const u = a - FLAT;
    if (u <= 0 || u >= CURVE_LEN) return 0;
    if (u < K_RAMP) return K0 * u / K_RAMP;
    if (u > CURVE_LEN - K_RAMP) return K0 * (CURVE_LEN - u) / K_RAMP;
    return K0;
  }

  const table = (function build() {
    const n = Math.ceil((FLAT + CURVE_LEN) / DS) + 1;
    const th = new Float64Array(n), x = new Float64Array(n), y = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const a0 = (i - 1) * DS, a1 = i * DS;
      th[i] = Math.min(Math.PI / 2, th[i - 1] + 0.5 * (curvature(a0) + curvature(a1)) * DS);
      const tm = 0.5 * (th[i] + th[i - 1]);
      x[i] = x[i - 1] + Math.cos(tm) * DS;
      y[i] = y[i - 1] + Math.sin(tm) * DS;
    }
    return { n, th, x, y, aEnd: (n - 1) * DS, xEnd: x[n - 1], yEnd: y[n - 1] };
  })();

  const VERT = H_COPING - table.yEnd;          // straight wall below the coping
  const S_COPING = table.aEnd + VERT;          // arc length of the coping
  const WALL_X = table.xEnd;

  /** Ramp point for arc length s. Returns position, slope angle, curvature and side. */
  function at(s, out) {
    out = out || {};
    const side = s < 0 ? -1 : 1, a = Math.abs(s);
    let th, x, y;
    if (a >= table.aEnd) { th = Math.PI / 2; x = table.xEnd; y = table.yEnd + (a - table.aEnd); }
    else {
      const f = a / DS, i = Math.floor(f), t = f - i;
      th = table.th[i] + (table.th[i + 1] - table.th[i]) * t;
      x = table.x[i] + (table.x[i + 1] - table.x[i]) * t;
      y = table.y[i] + (table.y[i + 1] - table.y[i]) * t;
    }
    out.side = side; out.x = side * x; out.y = y; out.th = th; out.k = curvature(a);
    out.tx = Math.cos(th); out.ty = side * Math.sin(th);      // tangent toward +s
    out.nx = -side * Math.sin(th); out.ny = Math.cos(th);     // normal into the pipe
    return out;
  }

  // ---- Rider --------------------------------------------------------------------------------
  const H_STAND = 0.80, H_CROUCH = 0.42;   // centre of mass above the wheels
  const T_DOWN = 0.20, T_UP = 0.19;        // seconds for a full crouch / a full extension
  // Help for players without the rhythm: after HANDS_OFF seconds without a crouch Juno pumps on her own at a
  // share of the full effect (TUNE.AUTO), and a crouch in the curve costs only DUCK_COST of the physical loss.
  const HANDS_OFF = 1.4, DUCK_COST = 0.35;
  // Tunables the tests may override: leg limit (normal acceleration in m/s² she can stand up against),
  // the share of that limit over which extension slows, rolling resistance (m/s²) and air drag (1/m).
  const TUNE = { A_LEG: 44, A_SOFT: 0.4, ROLL: 0.08, AERO: 0.002, AUTO: 0.4 };
  const STRIDE_ACC = 6.0, STRIDE_MAX = 7.4, STRIDE_AUTO = 4.6, STRIDE_SLOPE = 0.5;   // pushing off on the flat
  const I_TUCK = 0.40;                     // moment of inertia tucked, relative to extended
  const TORQUE = 17, L_MAX = 4.5;          // rotation authority (extended: rad/s², rad/s)
  const ROT_DAMP = 6.5, ROT_SPRING = 34, ROT_SETTLE = 1.1;
  // Landing by the angle left at the lip, in radians: perfect up to 9°, clean up to 25°, shaky up to 80°.
  // A shaky landing still stands, but the further off, the more speed it costs.
  const PERFECT = 0.16, CLEAN = 0.44, SKETCHY = 1.4;
  const PERFECT_BONUS = 1.25, SHAKY_KEEP_BEST = 0.93, SHAKY_KEEP_WORST = 0.68, WHIP_SAVE = 0.5;
  const BAIL_DRAG = 2.6, BAIL_KEEP = 0.65, BAIL_TIME = 1.2;   // knee slide: deceleration, speed kept on impact, shortest slide
  const WHIP_TIME = 0.42, WHIP_BUFFER = 0.12, WHIPS_PER_AIR = 2;
  const Z_MIN = 1.0, Z_MAX = 7.6;
  const LANE_AUTO = 0.75, LANE_STEER = 2.3;
  const OD_NEED = 3, OD_TIME = 12, OD_BONUS = 4, OD_CAP = 16;
  const GELS = 5;

  const hOf = c => H_STAND - (H_STAND - H_CROUCH) * c;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

  function rng(S) {                          // mulberry32, state kept in the sim for determinism
    S.seed = (S.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(S.seed ^ (S.seed >>> 15), 1 | S.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function spawnAcorn(S, side) {
    const step = Math.min(S.acornsBanked, 8);
    S.acorn = { side, h: 1.0 + 0.4 * step, z: 2.0 + rng(S) * 4.6, got: false };
  }

  function create(opts) {
    opts = opts || {};
    const S = {
      tick: 0, time: 0, limit: opts.limit || 0,       // limit 0 = Bulb (open end)
      ended: false, mode: 'ride',                     // ride | bail
      s: -(S_COPING - 0.02), w: 2.4, c: 0, z: 3.2, vz: 0, lane: 1,
      nOff: 0, wob: 0, face: 1,
      air: null, tailHeld: false, tailBuf: 0, bailT: 0,
      pumpAcc: 0, pumping: false, striding: false, idle: 0, auto: false, autoCrouch: false, curveGain: 0, inCurve: false,
      score: 0, chain: 0, pips: 0, od: 0, gel: 0, acornsBanked: 0,
      acorn: null, seed: (opts.seed == null ? 20261130 : opts.seed) | 0,
      stats: { airs: 0, bestAir: 0, flips: 0, whips: 0, acorns: 0, bails: 0, pumps: 0, topSpeed: 0, bestBank: 0, chainBest: 0 },
      events: [],
    };
    spawnAcorn(S, 1);
    return S;
  }

  const P = {};

  /** Normal acceleration her legs carry at this point. */
  function load(S, p) {
    p = p || at(S.s, P);
    return S.w * S.w * p.k / (1 - p.k * hOf(S.c)) + G * Math.cos(p.th);
  }

  /** Share of full extension speed her legs manage under the current load. */
  function legPower(S, p) { return clamp((TUNE.A_LEG - load(S, p)) / (TUNE.A_LEG * TUNE.A_SOFT), 0, 1); }

  /** How well a stand-up would pump right now: 0 (none) to 1 (full curvature, legs not overloaded). */
  function pumpCue(S) {
    if (S.air || S.mode !== 'ride') return 0;
    const p = at(S.s, P);
    const legs = legPower(S, p);
    return (p.k / K0) * legs * clamp(Math.abs(S.w) / 3, 0, 1);
  }

  function flipName(n, back) {
    const kind = back ? 'Backflip' : 'Frontflip';
    return n === 1 ? kind : n === 2 ? 'Doppelter ' + kind : n === 3 ? 'Dreifacher ' + kind : n + '-facher ' + kind;
  }

  function land(S) {
    const A = S.air, err = Math.abs(wrap(A.phi));
    // a whip that is at least half done is saved as a shaky landing without its points
    const whipOpen = A.whipT >= 0, whipFall = whipOpen && A.whipT < WHIP_TIME * WHIP_SAVE;
    const result = whipFall || err > SKETCHY ? 'bail' : err > CLEAN || whipOpen ? 'sketchy' : 'clean';
    S.air = null;
    S.wob = wrap(A.phi) * (result === 'bail' ? 0 : 1);
    S.nOff = A.h0 - hOf(S.c);
    if (result === 'bail') {
      S.mode = 'bail'; S.bailT = 0; S.w *= BAIL_KEEP; S.chain = 0; S.pips = 0;
      if (S.od > 0) { S.od = 0; S.events.push({ type: 'odEnd' }); }
      if (S.acorn.got) S.acorn.got = false;
      S.stats.bails++;
      S.events.push({ type: 'bail', reason: whipFall ? 'whip' : 'rotation', height: A.peak });
      return;
    }
    const flips = Math.round(A.phi / (2 * Math.PI)), n = Math.abs(flips);
    const back = flips * A.side > 0;
    const items = [];
    if (n) items.push({ k: 'flip', label: flipName(n, back), pts: 500 * n * (n + 1) / 2 });
    for (let i = 0; i < A.whips; i++) items.push({ k: 'whip', label: 'Tail Whip', pts: i ? 200 : 300 });
    if (A.acorns) items.push({ k: 'acorn', label: A.acorns > 1 ? A.acorns + ' Eicheln' : 'Eichel', pts: 250 * A.acorns });
    if (A.peak >= 0.5) items.push({ k: 'air', label: A.peak.toFixed(1).replace('.', ',') + ' m Air', pts: Math.round(A.peak * 10) * 10 });
    let base = 0; for (const it of items) base += it.pts;
    const perfect = result === 'clean' && n > 0 && err <= PERFECT;
    const mult = (1 + 0.25 * Math.min(S.chain, 8)) * (S.od > 0 ? 2 : 1) * (result === 'sketchy' ? 0.5 : perfect ? PERFECT_BONUS : 1);
    const gain = Math.round(base * mult / 10) * 10;
    S.score += gain;
    if (result === 'sketchy') {                      // the chain holds but does not grow
      const off = clamp((err - CLEAN) / (SKETCHY - CLEAN), whipOpen ? 0.4 : 0, 1);
      S.w *= SHAKY_KEEP_BEST + (SHAKY_KEEP_WORST - SHAKY_KEEP_BEST) * off;
    }
    else if (A.peak >= 0.5) { S.chain++; S.stats.chainBest = Math.max(S.stats.chainBest, S.chain); }
    S.stats.airs++; S.stats.flips += n; S.stats.whips += A.whips;
    S.stats.bestAir = Math.max(S.stats.bestAir, A.peak);
    const best = gain > S.stats.bestBank;
    if (best) S.stats.bestBank = gain;
    if (A.acorns) {
      S.stats.acorns += A.acorns; S.acornsBanked += A.acorns;
      S.gel = (S.gel + A.acorns) % GELS;
      if (S.od > 0) S.od = Math.min(OD_CAP, S.od + OD_BONUS * A.acorns);
      else {
        S.pips += A.acorns;
        if (S.pips >= OD_NEED) { S.pips = 0; S.od = OD_TIME; S.events.push({ type: 'overdrive' }); }
      }
      spawnAcorn(S, -A.side);
    }
    S.events.push({ type: 'bank', result, perfect, items, base, mult, gain, best, height: A.peak, flips, side: A.side, airId: A.id });
  }

  function step(S, inp) {
    if (S.ended) return S;
    const dt = DT;
    S.tick++; S.time = S.tick / 120;          // from the tick count, so sixty seconds are exactly 7200 ticks
    const p = at(S.s, P), side = p.side;
    const bail = S.mode === 'bail';
    const inAir = !!S.air;

    // -- legs: crouch is free, standing up is limited by the load on the legs
    const hPrev = hOf(S.c);
    // whose legs: the player's, or Juno's own once the crouch key has rested for a while
    S.idle = inp.crouch ? 0 : S.idle + dt;
    S.auto = TUNE.AUTO > 0 && !bail && !inAir && S.idle > HANDS_OFF;
    if (S.auto) { if (p.k === 0) S.autoCrouch = true; else if (pumpCue(S) > 0.3) S.autoCrouch = false; }
    else S.autoCrouch = false;
    const want = bail ? 1 : (inp.crouch || S.autoCrouch) ? 1 : 0;
    if (want > S.c) S.c = Math.min(1, S.c + dt / T_DOWN);
    else if (want < S.c) {
      const legs = inAir ? 1 : legPower(S, p);
      S.c = Math.max(0, S.c - legs * dt / T_UP);
    }
    const h = hOf(S.c), hd = (h - hPrev) / dt;

    // -- motion along the profile. w is the speed of the centre of mass.
    let acc = -G * Math.sin(p.th) * side;
    S.striding = false;
    if (!inAir) {
      let pump = S.w * hd * p.k / (1 - p.k * h);        // radial work in the curve: a variable-length pendulum
      if (hd < 0) pump *= DUCK_COST; else if (S.auto) pump *= TUNE.AUTO;
      // Every curve is worth at least a share of a good pump. Leaving it, Juno gets what her own timing missed.
      if (p.k > 0) { S.curveGain += pump * dt * Math.sign(S.w || 1); S.inCurve = true; }
      else if (S.inCurve) {
        const sp = Math.abs(S.w), legs = clamp((TUNE.A_LEG - (sp * sp * K0 / (1 - K0 * 0.6) + G * 0.7)) / (TUNE.A_LEG * TUNE.A_SOFT), 0, 1);
        const floor = TUNE.AUTO * 0.136 * sp * legs;
        if (!bail && sp > 2 && S.curveGain < floor) { S.w += Math.sign(S.w) * (floor - Math.max(0, S.curveGain)); S.events.push({ type: 'assist', gain: floor - Math.max(0, S.curveGain) }); }
        S.curveGain = 0; S.inCurve = false;
      }
      acc += pump;
      if (hd > 0 && !bail) { S.pumpAcc += pump * dt; S.pumping = true; }
      const sp = Math.abs(S.w);
      if (sp > 1e-4) acc -= Math.sign(S.w) * Math.min(sp / dt, (bail ? BAIL_DRAG : TUNE.ROLL) + TUNE.AERO * sp * sp);
      // strides: an arrow pushes hard, and below walking pace she pushes off on her own
      if (!bail && p.th < STRIDE_SLOPE) {
        const way = inp.dir || (S.face >= 0 ? 1 : -1);
        if (S.w * way < (inp.dir ? STRIDE_MAX : STRIDE_AUTO)) { acc += way * STRIDE_ACC * (inp.dir ? 1 : 0.6); S.striding = true; }
      }
    }
    if (S.pumping && (hd <= 0 || inAir)) {
      if (Math.abs(S.pumpAcc) > 0.12) {
        if (!S.auto) S.stats.pumps++;
        S.events.push({ type: 'pump', gain: Math.abs(S.pumpAcc), auto: S.auto });
      }
      S.pumpAcc = 0; S.pumping = false;
    }
    const wPrev = S.w, aPrev = Math.abs(S.s);
    S.w += acc * dt;
    S.s += S.w / (1 - p.k * h) * dt;
    const aNow = Math.abs(S.s);
    S.stats.topSpeed = Math.max(S.stats.topSpeed, Math.abs(S.w));

    // -- lane: Juno carves along the pipe on her own; up/down steers
    if (!inAir) {
      const drive = clamp(Math.abs(S.w) / 5, 0, 1);
      if (inp.lane && !bail) S.lane = inp.lane;
      const target = bail ? 0 : inp.lane ? inp.lane * LANE_STEER * drive : S.lane * LANE_AUTO * drive;
      S.vz += (target - S.vz) * Math.min(1, 5 * dt);
    }
    S.z += S.vz * dt;
    if (S.z > Z_MAX) { S.z = Z_MAX; if (S.vz > 0) S.vz = 0; if (!inp.lane || inAir) S.lane = -1; }
    if (S.z < Z_MIN) { S.z = Z_MIN; if (S.vz < 0) S.vz = 0; if (!inp.lane || inAir) S.lane = 1; }

    // -- tail input (edge), buffered shortly before the lip
    const tailEdge = inp.tail && !S.tailHeld;
    S.tailHeld = !!inp.tail;
    if (S.tailBuf > 0) S.tailBuf -= dt;
    if (tailEdge && !inAir && !bail) S.tailBuf = WHIP_BUFFER;

    // -- takeoff
    if (!inAir && aPrev <= S_COPING && aNow > S_COPING && !bail) {
      S.air = { id: S.tick, side: S.s < 0 ? -1 : 1, t: 0, peak: 0, phi: 0, L: 0, h0: h, whipT: -1, whips: 0, acorns: 0, apexed: false, armed: !inp.dir };
      if (S.tailBuf > 0) { S.air.whipT = 0; S.tailBuf = 0; S.events.push({ type: 'whipStart' }); }
      S.events.push({ type: 'takeoff', speed: Math.abs(S.w), side: S.air.side });
    }

    if (S.air) {
      const A = S.air;
      A.t += dt;
      const height = aNow - S_COPING;
      if (height > A.peak) A.peak = height;
      if (!A.apexed && S.w * A.side <= 0) { A.apexed = true; S.events.push({ type: 'apex', height: A.peak, airId: A.id }); }
      // rotation: angular momentum L, tucking lowers the moment of inertia
      const I = I_TUCK + (1 - I_TUCK) * (1 - S.c) * (1 - S.c);
      // An arrow still held from pushing on the ground does not start a flip: it has to be pressed in the air.
      if (!inp.dir) A.armed = true;
      if (inp.dir && A.armed) A.L = clamp(A.L - inp.dir * TORQUE * dt, -L_MAX, L_MAX);
      else {
        const d = wrap(A.phi);
        A.L += (-ROT_DAMP * A.L - (Math.abs(d) < ROT_SETTLE ? ROT_SPRING * d : 0)) * dt;
      }
      A.phi += A.L / I * dt;
      // tail whip
      if (tailEdge && A.whipT < 0 && A.whips < WHIPS_PER_AIR) { A.whipT = 0; S.events.push({ type: 'whipStart' }); }
      if (A.whipT >= 0) {
        A.whipT += dt;
        if (A.whipT >= WHIP_TIME) { A.whipT = -1; A.whips++; S.events.push({ type: 'whip', n: A.whips }); }
      }
      // acorn
      const ac = S.acorn;
      if (ac && !ac.got && ac.side === A.side && Math.abs(height - ac.h) < 0.75 && Math.abs(S.z - ac.z) < 1.5) {
        ac.got = true; A.acorns++;
        S.events.push({ type: 'acorn', gel: (S.gel + A.acorns) % GELS, side: ac.side, h: ac.h, z: ac.z });
      }
      S.nOff = A.h0 - h;
      if (aNow <= S_COPING) land(S);
    } else {
      S.nOff *= Math.exp(-14 * dt);
      S.wob *= Math.exp(-9 * dt);
      // a wall visit that never reaches the lip breaks the chain
      if (!bail && wPrev * S.w < 0 && aNow > FLAT + 1) {
        if (S.chain > 0) { S.chain = 0; S.events.push({ type: 'chainLost' }); }
      }
    }

    // -- facing follows the direction of travel (presentation state, kept here so replays match)
    const dirNow = Math.abs(S.w) > 0.35 ? Math.sign(S.w) : (S.face >= 0 ? 1 : -1);
    S.face = clamp(S.face + (dirNow - S.face) * Math.min(1, 9 * dt) + dirNow * 1.2 * dt, -1, 1);

    // -- bail recovery
    if (S.mode === 'bail') {
      S.bailT += dt;
      if ((S.bailT > BAIL_TIME && p.th < 0.9) || S.bailT > 4) {
        S.mode = 'ride'; S.events.push({ type: 'recover' });
      }
    }

    // -- overdrive clock and session end
    if (S.od > 0) { S.od -= dt; if (S.od <= 0) { S.od = 0; S.events.push({ type: 'odEnd' }); } }
    if (S.limit && S.time >= S.limit && !S.air) { S.ended = true; S.events.push({ type: 'end' }); }
    return S;
  }

  /** Close the shutter by hand (Bulb). */
  function finish(S) { if (!S.ended) { S.ended = true; S.events.push({ type: 'end' }); } }

  /** Centre of mass in the profile plane, and the body's up axis angle. */
  function pose(S, out) {
    out = out || {};
    const p = at(S.s, P), n = hOf(S.c) + S.nOff;
    out.x = p.x + p.nx * n; out.y = p.y + p.ny * n;
    out.wx = p.x + p.nx * S.nOff; out.wy = p.y + p.ny * S.nOff;   // where the wheels are
    out.up = Math.atan2(p.ny, p.nx) + (S.air ? S.air.phi : S.wob); // angle of the feet-to-head axis
    out.th = p.th; out.side = p.side; out.h = hOf(S.c);
    out.height = Math.abs(S.s) - S_COPING;
    return out;
  }

  const api = {
    DT, G, FLAT, H_COPING, S_COPING, WALL_X, VERT, TUNE, OD_TIME, WHIP_TIME, STRIDE_AUTO,
    at, create, step, finish, pose, pumpCue, legPower, hOf, wrap,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NeonSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
