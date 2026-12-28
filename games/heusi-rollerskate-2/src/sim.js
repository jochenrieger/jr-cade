// Heusi Rollerskate 2: deterministic halfpipe simulation. No DOM, no clock, no unseeded randomness.
// Speed comes from gravity and from leg work against the centripetal load. Flow assist adds help on top.
(function (root) {
  const RS2 = root.RS2 = root.RS2 || {};

  const DT = 1 / 120, G = 9.81, PI = Math.PI, TAU = PI * 2, DEG = 180 / PI;
  const FLAT = 3, R = 4, VERT = 0.5, H = R + VERT;
  const S_VERT = FLAT + R * PI / 2, S_LIP = S_VERT + VERT;
  const HALF_W = 7, RIDE_W = 6.4, DECK = 2.5;
  const RAMP = Object.freeze({ FLAT, R, VERT, H, S_VERT, S_LIP, HALF_W, RIDE_W, DECK, COPING_X: FLAT + R });

  // ---- tuning -------------------------------------------------------------
  const T = {
    PACE: 1.3,           // physics seconds per real second; clock, penalties and input windows stay in real seconds
    H_MIN: 0.45, H_RANGE: 0.5,
    LEG_G: 4.05,         // max leg force in body weights; this caps the reachable height
    LEG_W: 34, LEG_V: 5, // leg command bandwidth (rad/s) and top speed (m/s)
    DROP_V: 2,           // drop-in speed
    ROLL: 0.0053,        // rolling resistance, proportional to load
    BEARING: 0.08,       // bearing friction at walking pace (m/s²), brings a slow rider to rest
    DRAG: 0.0039,        // air drag per metre
    BRAKE: 5.5,
    POP: 0.3,            // share of the leg extension rate that becomes vertical speed at the lip
    RET_BASE: 0.97, RET_BEST: 0.995, RET_TUCK: 0.94,
    MIN_AIR_V: 1.1,      // slower than this at the lip is a stall, not an air
    YAW_OPEN: 0.75 * TAU, FLIP_OPEN: 0.7 * TAU,
    TUCK_YAW: 0.55, TUCK_FLIP: 0.65, TUCK_TIME: 0.15,
    AIR_TORQUE: 1.2,
    THROW_FULL: 0.18, THROW_BUF: 30,
    CLEAN: 18, SKETCHY: 40, ASSIST: 12,
    CARVE: 8, VZ_MAX: 5, LEAN_W: 14,
    PERFEKT: 0.9, GUT: 0.45, // share of the best gain
    HOP_Y: 2.2, HOP_T: 0.3, AIR_QUEUE: 0.15, // ground 180: highest skate position (m), duration, last moment of an air that always queues one (real s)
    FLIP_MIN_APEX: 1.5,  // flips need at least this predicted air (m)
    FLIP_WINDOW: 0.3,    // a flip needs a fresh Up / Down press this close to the lip (real s)
    // Flow assist only
    FLOOR_AIR: 0.7, PUSH: 3,  // air (m) the push keeps up, and its strength (m/s²)
    AUTO: 0.88,          // share of the best gain the automatic stroke is timed for
    LEG_G_FALL: 5,       // leg force in falling curves
    GUT_SHARE: 0.4, MAU_SHARE: 0.1, // share of the gain earned just below perfekt, and at the lower end of gut
    FALL_SHARE: 0.5,     // share of the gain in falling curves
    SNAP: 20 / DEG,      // an untucked rotation trimmed by more than this banks 60 %
    GOOD_AIR: 1.9, AUTO_RELEASE_AIR: 1.75, HAMMER_AIR: 0.8, // least air (m) after a gut, after any released stroke, after hammering
    EARLY: 0.02,         // a release on the flat earlier than this before the curve (real s) is at best gut
    PUMP_BOOST: 0.35,    // extra m/s for a perfekt pump
    TIMED: 0.12, TIMED_PERFEKT: 0.07, PREP: 0.25, // pop and absorb windows (real s)
    POP_GUT: 0.4, POP_PERFEKT: 0.6, // m/s at the lip
    STROKE_MIN: 0.18,     // a release must last this long (real s) to count as a pump when the player crouches again
    LAUNCH_MAX: 9.9,     // fastest launch, 5 m of air
    RET_HARD: 0.04,      // extra landing loss, times (air − 1.5 m)², and the share a timed absorb leaves of it
    HARD_GUT: 0.8, HARD_PERFEKT: 0.6, RET_ABSORB: 1, ABSORB_POINTS: 1.1,
    GRIND_V_ASSIST: 4, GRIND_V: 2.2, // fastest upward speed that still locks a grind
    BAIL_T: 1.1, BAIL_MU: 0.06, BAIL_KEEP: 0.6,
    GRIND_MU: 0.05,
    RECORD_STEP: 0.05,
    RUN_TIME: 75, LIVES: 3, END_T: 3
  };

  const TRICKS = Object.freeze({
    spin180: { name: '180', points: 100 },
    spin360: { name: '360', points: 300 },
    spin540: { name: '540', points: 600 },
    spin720: { name: '720', points: 1000 },
    spin900: { name: '900', points: 1500 },
    spin1080: { name: '1080', points: 2200 },
    backflip: { name: 'Backflip', points: 800 },
    frontflip: { name: 'Frontflip', points: 800 },
    backflip2: { name: 'Double Backflip', points: 2000 },
    frontflip2: { name: 'Double Frontflip', points: 2000 },
    grab: { name: 'Safety Grab', points: 150 },
    grind: { name: 'Coping Grind', points: 200 }
  });
  const MEDALS = Object.freeze({ bronze: 8000, silber: 30000, gold: 100000 });
  const COACH = {
    crouch: 'Get low',
    extend: 'Extend now!',
    tuck: 'Tuck to spin. Open to land.',
    early: 'Release earlier, just as the curve starts',
    late: 'Hold the crouch into the curve, then extend'
  };

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sgn = v => v < 0 ? -1 : 1;
  const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };

  function rampPoint(s) {
    const w = sgn(s), a = Math.min(Math.abs(s), S_LIP);
    if (a <= FLAT) return { x: w * a, y: 0, tx: 1, ty: 0, nx: 0, ny: 1, k: 0 };
    if (a < S_VERT) {
      const th = (a - FLAT) / R, sn = Math.sin(th), cs = Math.cos(th);
      return { x: w * (FLAT + R * sn), y: R - R * cs, tx: cs, ty: w * sn, nx: -w * sn, ny: cs, k: 1 / R };
    }
    return { x: w * (FLAT + R), y: R + a - S_VERT, tx: 0, ty: w, nx: -w, ny: 0, k: 0 };
  }

  function create(opts) {
    opts = opts || {};
    const modeId = opts.mode === 'hoehe' || opts.mode === 'frei' ? opts.mode : 'ruhm';
    const best = Object.assign({ height: 0, score: 0 }, opts.best);
    const assist = opts.assist !== false, lossless = !!opts.lossless, lockLegs = !!opts.lockLegs;
    const flow = assist && !lossless;
    const pace = T.PACE, RT = DT / pace; // real seconds per tick
    let seed = (opts.seed === undefined ? 20260 : opts.seed) >>> 0;
    const rnd = () => { // mulberry32
      seed = (seed + 0x6D2B79F5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const v3 = () => ({ x: 0, y: 0, z: 0 });
    const S = {
      time: 0, pace, phase: 'ready', mode: 'ground', wall: 1,
      s: S_LIP, u: 0, z: 0, vz: 0,
      pos: v3(), n: v3(), fwd: v3(), com: v3(), vel: v3(),
      leg: 1, lean: 0, load: 1, speed: 0, fakie: false,
      airTime: 0, airHeight: 0, apex: 0,
      yaw: 0, pitch: 0, yawRate: 0, pitchRate: 0, tuck: 0,
      grab: false, grabTime: 0,
      grind: { active: false, balance: 0, length: 0 },
      bail: { t: 0, kind: '' },
      pivot: { active: false, t: 0, dir: 1, kind: 'hop' },
      cue: { release: null, zone: null },
      pumpWindow: 0, pumpGain: 0,
      score: 0, pending: 0, mult: 1, line: 0,
      maxHeight: 0, bestHeight: best.height || 0,
      timeLeft: modeId === 'ruhm' ? T.RUN_TIME : null,
      lives: modeId === 'hoehe' ? T.LIVES : null,
      hype: 0, tricks: [], lastAir: null, coach: null, result: null
    };

    let events = [];
    const emit = (type, data) => { events.push(Object.assign({ type }, data)); };

    let acc = 0;
    let vc = 0;                 // tangential CoM speed; continuous across curvature changes
    let hv = 0;                 // leg extension rate (m/s)
    let face = -1;              // chest direction along +s (+1) or -s (-1)
    let heading = 0;            // visual carve angle around the body axis
    let prev = {};              // previous input, for edges
    const throwYaw = new Array(T.THROW_BUF).fill(0);
    let bufAt = 0;
    let flipAt = -9, flipDir = 0, flipHeld = 0; // last fresh Up / Down press (real s) and how long it was held (s)
    let clashAt = -9;           // last time Up and Down contradicted each other
    let vy = 0, cy = H, v0 = 0, Lyaw = 0, Lflip = 0, apexDone = false, airPeak = 0;
    let spinN = 0, flipN = 0, usedTuck = false, wasTucked = false, snapped = false, rotated = false;
    let lastKey = null, lastGrabOnly = false; // repeat detection: rotation (or grind) and grab-only airs
    let pass = null;            // running transition pass {gain, act, ext, n, dir, s0, v0, best, autoAt, auto}
    let spent = false;          // the automatic stroke used up the held key; it counts again after a release or on the flat
    let pressAt = -9, releaseAt = -9, releaseLeg = 1, prep = false; // pump key timing (real s)
    let turnDir = 1, turnWant = false; // a Left / Right press waiting for its 180; each press gives one at most
    let taps = 0;               // crouch presses since the flat; hammering the key earns no pop
    let popFloor = 0;           // lip speed the stroke would have given, kept when the player crouches again
    let knees = false;          // legs still settling after a touchdown
    let stale = 0;              // direction key held since the takeoff; the assist ignores it in the air
    let balV = 0, noise = 0, tickAt = 0, grindPts = 0, noGrind = 0;
    let restT = 0, endT = 0, landed = false, scoreRec = false;
    let recH = best.height || 0;
    let mix = 0, mixT = 0.18, mixNew = false; const from = { pos: v3(), n: v3(), fwd: v3() };
    let climb = null, misses = 0, tooSoon = 0, rescue = null; // timing help after climbs that miss the coping
    const taught = { crouch: 0, extend: 0, tuck: 0 };
    const stat = { longestLine: 0, airs: 0, cleanLandings: 0, bails: 0, grinds: 0,
      bestAir: { height: 0, tricks: [], points: 0 } };

    const legH = () => T.H_MIN + T.H_RANGE * S.leg;
    const inArc = a => a > FLAT && a < S_VERT;

    function setMult(v) {
      v = clamp(Math.round(v * 2) / 2, 1, 5);
      if (v !== S.mult) { S.mult = v; emit('mult', { value: v }); }
    }
    // Blend the pose over a mode change; the simulated position itself is already continuous.
    function startMix(sec) {
      for (const k of ['pos', 'n', 'fwd']) Object.assign(from[k], S[k]);
      mix = 1; mixT = sec || 0.18; mixNew = true;
    }

    // ---- legs ---------------------------------------------------------------
    // base: load (m/s²) the legs must carry without moving. Extension force is capped, so a high
    // centripetal load first blocks the extension and then squashes the rider.
    let legMax = T.LEG_G;
    function stepLeg(target, base, dt) {
      if (lockLegs) { hv = 0; return base; }
      const h = S.leg * T.H_RANGE, want = target * T.H_RANGE;
      let a = T.LEG_W * T.LEG_W * (want - h) - 2 * T.LEG_W * hv;
      const hi = legMax * G - base, lo = -Math.max((hv > 0 ? 6 : 3) * G, base);
      a = clamp(a, Math.min(lo, hi), hi);
      if (flow && target === 1 && S.leg > 0.95 && a < 0 && hv >= 0) a = 0; // Flow assist: straight legs lock and hold any load
      let nv = clamp(hv + a * dt, -T.LEG_V, T.LEG_V), nh = h + (hv + nv) * 0.5 * dt;
      if (nh <= 0) { nh = 0; nv = Math.max(0, nv); if (a < 0) a = 0; }
      if (nh >= T.H_RANGE) { nh = T.H_RANGE; nv = Math.min(0, nv); if (a > 0) a = 0; }
      hv = nv; S.leg = nh / T.H_RANGE;
      return Math.max(0, base + a);
    }

    function baseLoad(s, v) {
      const a = Math.abs(s);
      if (a <= FLAT) return G;
      if (a >= S_VERT) return 0;
      return G * Math.cos((a - FLAT) / R) + v * v / (R - legH());
    }

    // Flow assist lends stronger legs in falling curves, so the second pump of a crossing has a usable window.
    const legFor = (s, v) => flow && s * v < 0 && inArc(Math.abs(s)) ? T.LEG_G_FALL : T.LEG_G;
    function windowAt(s, v) {
      if (!inArc(Math.abs(s))) return 0;
      const base = baseLoad(s, v), cent = v * v / (R - legH());
      return smooth(Math.abs(v) / 2.5) * smooth((0.97 - S.leg) / 0.3) *
        smooth((legFor(s, v) * G - base) / (0.6 * G)) * smooth((cent / G - 0.3) / 0.5);
    }

    // ---- transition pass bookkeeping ----------------------------------------
    // One tick of a rider q on the same equations as stepGround; false once the transition is over.
    function ride(q, target) {
      const s = q.s, v = q.v, a = Math.abs(s), out = s * q.dir > 0;
      const arc = inArc(a) || (a === FLAT && out) || (a === S_VERT && !out);
      legMax = legFor(s, v);
      const r0 = R - legH(), N = stepLeg(target, baseLoad(s, v), DT), r = R - legH();
      const k = !arc || (flow && r > r0) ? 0 : v * (r0 / r - 1);
      const g = arc ? G * sgn(s) * Math.sin((a - FLAT) / R) : a >= S_VERT ? G * sgn(s) : 0;
      q.gain += k * q.dir;
      q.v += k - g * DT - q.dir * (T.ROLL * N + T.DRAG * v * v) * DT;
      q.s += q.v * (arc ? R / r : 1) * DT;
      const b = Math.abs(q.s);
      return q.v * q.dir > 0 && !(q.s * q.dir > 0 ? b >= S_VERT : b <= FLAT && arc);
    }
    // Ride ahead through the next transition, crouched, and try every release. Returns the best gain, the arc
    // positions of the best release and of the strip that grades perfekt, and where the automatic stroke starts.
    function plan(s0, vIn) {
      const leg = S.leg, rate = hv, rides = [];
      S.leg = 0; hv = 0;
      const q = { s: s0, v: vIn, dir: sgn(vIn), gain: 0 };
      for (let i = 0; i < 400; i++) {
        const s = q.s, v = q.v, l = S.leg, e = hv;
        q.gain = 0;
        for (let j = 0; j < 400 && ride(q, 1); j++);
        rides.push({ a: Math.abs(s), gain: q.gain });
        q.s = s; q.v = v; S.leg = l; hv = e;
        if (!ride(q, 0)) break;
      }
      S.leg = leg; hv = rate;
      let top = 0;
      rides.forEach((q, i) => { if (q.gain > rides[top].gain) top = i; });
      const most = rides[top].gain;
      let i0 = top, i1 = top, i2 = top;
      while (i0 > 0 && rides[i0 - 1].gain >= T.PERFEKT * most) i0--;
      while (i1 < rides.length - 1 && rides[i1 + 1].gain >= T.PERFEKT * most) i1++;
      while (i2 < rides.length - 1 && rides[i2 + 1].gain >= T.AUTO * most) i2++;
      return { best: most, at: rides[top].a, from: rides[i0].a, to: rides[i1].a, auto: rides[i2].a };
    }
    function setCue(p, outward) {
      if (!p || p.best < 0.15) { S.cue.release = S.cue.zone = null; return; }
      const f = a => { const q = clamp((a - FLAT) / (S_VERT - FLAT), 0, 1); return outward ? q : 1 - q; };
      S.cue.release = f(p.at); S.cue.zone = [f(p.from), f(p.to)];
    }
    function endPass() {
      const p = pass; pass = null;
      if (!p || p.n < 4) return;
      S.pumpGain = p.paid;
      if (S.mode === 'bail') return;
      const rel = Math.min(p.gain / Math.max(0.05, p.best), p.early ? T.PERFEKT - 0.01 : 9);
      if (p.v0 * p.s0 > 0) climb = p.leg0 > 0.5 && p.gain < 0.15 ? 'soon' : p.leg0 <= 0.5 && rel < T.PERFEKT ? 'behind' : 'fine';
      else if (climb) { // back down without having touched the coping
        misses++; tooSoon = climb === 'soon' ? tooSoon + 1 : 0;
        if (tooSoon >= 3) rescue = 'late';
        else if (misses >= 3 && climb === 'behind') rescue = 'early';
        climb = null;
      }
      if (p.act < 0.1) return;
      const quality = p.auto ? 'auto' : rel >= T.PERFEKT ? 'perfekt' : rel >= T.GUT ? 'gut' : rel >= -0.2 ? 'mau' : 'falsch';
      if (flow && quality === 'perfekt' && vc * p.dir > 0) { vc += p.dir * T.PUMP_BOOST; S.pumpGain += T.PUMP_BOOST; }
      emit('pump', { quality, gain: S.pumpGain });
      if (p.auto) S.hype = Math.min(1, S.hype + 0.01);
      else if (rel >= T.GUT) {
        S.score += quality === 'perfekt' ? 75 : 50; taught.extend++;
        S.hype = Math.min(1, S.hype + (quality === 'perfekt' ? 0.03 : 0.015));
      }
    }

    // ---- ground -------------------------------------------------------------
    function stepGround(inp, dt, sliding) {
      if (flow && !sliding) flowStroke(inp);
      const target = sliding ? 0.15 : inp.crouch && !spent ? 0 : 1;
      const base = baseLoad(S.s, vc);
      const r0 = R - legH();
      legMax = sliding ? T.LEG_G : legFor(S.s, vc);
      const N = stepLeg(target, base, dt);
      const r = R - legH();
      let squeeze = (r0 / r - 1) / dt; // angular momentum about the curve centre is conserved
      if (flow && pass) { // Flow assist: bending costs nothing, and each curve pays for one full stroke
        if (knees && (S.leg > 0.95 || !target)) knees = false; // the knees giving at touchdown are no pump
        if (r > r0 || knees) squeeze = 0;
        else {
          const dh = r0 - r, pays = clamp(T.H_RANGE - pass.ext, 0, dh);
          pass.ext += dh;
          if (dh > 0) squeeze *= pays / dh * strokeShare(inp);
        }
      }
      S.load += (N / G - S.load) * 0.35;

      // lateral carve, limited by grip
      const dir = sliding ? 0 : (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
      S.lean += (dir - S.lean) * Math.min(1, dt * T.LEAN_W);
      const grip = Math.min(T.CARVE, 0.8 * N + 1.2) * Math.min(1, Math.abs(vc) / 3);
      S.vz += S.lean * grip * dt;
      if (!dir) S.vz *= Math.exp(-(sliding ? 1.5 : 0.9) * dt);
      stepLateral(dt);

      // losses act against the direction of travel
      let loss = 0;
      if (!lossless) {
        loss = T.BEARING * Math.max(0, 1 - Math.abs(vc) / 3) + T.ROLL * N + T.DRAG * vc * vc + 0.35 * Math.abs(S.lean) * Math.min(1, Math.abs(vc) / 3);
        if (sliding) loss += T.BAIL_MU * N;
        else if (inp.brake) loss += T.BRAKE * Math.min(1, N / G);
      }
      if (flow && !sliding && !inp.brake) { if (pass && inp.grind) pass.slow = true; strokeFloor(dt); floorPush(dt); }
      else if (pass) pass.slow = true;

      let left = dt;
      for (let i = 0; i < 4 && left > 1e-9; i++) {
        const w = sgn(S.s), a = Math.abs(S.s);
        // At a boundary the direction of travel decides which section comes next.
        const outward = vc * w > 0;
        const arc = (a > FLAT || (a === FLAT && outward)) && (a < S_VERT || (a === S_VERT && !outward));
        const vert = !arc && a >= S_VERT;
        const ratio = arc ? R / r : 1;
        let acc1 = 0;
        if (arc) {
          const mid = Math.abs(S.s + vc * ratio * left * 0.5); // midpoint keeps the energy honest
          const th = clamp((mid - FLAT) / R, 0, PI / 2), k = vc * squeeze;
          acc1 = -G * w * Math.sin(th) + k;
          if (pass && pass.free) acc1 += sgn(vc) * G * Math.cos(th) * (r - r0) / dt / Math.max(1, Math.abs(vc)); // sinking for the pop is free, too
          if (pass && pass.dir !== sgn(vc)) endPass();
          if (!pass) {
            const p = sliding || !vc ? null : plan(S.s, vc);
            pass = { gain: 0, paid: 0, share: 0, goal: 0, slow: false, act: 0, ext: 0, n: 0, dir: sgn(vc), s0: S.s, v0: vc, leg0: S.leg, best: p ? p.best : 0,
              free: false, out: false, autoAt: p && p.best > 0.15 && outward ? p.auto : null, auto: false };
            pass.early = flow && outward && !inp.crouch && S.time - releaseAt > T.EARLY;
            setCue(p, outward); popFloor = 0;
          }
          pass.paid += k * sgn(vc) * left;
          pass.gain += k * sgn(vc) * left / (pass.share || 1); pass.act += knees ? 0 : Math.abs(hv) * left;
          pass.n++;
        } else {
          if (vert) acc1 = -G * w;
          if (pass) { endPass(); setCue(!vert && !sliding && vc ? plan(S.s, vc) : null, true); }
        }
        let v1 = vc + acc1 * left;
        const dv = loss * left;
        if (Math.abs(v1) <= dv) v1 = 0; else v1 -= sgn(v1) * dv;
        const mean = (vc + v1) * 0.5 * ratio;
        const s1 = S.s + mean * left;
        let bound = null;
        for (const b of [-S_LIP, -S_VERT, -FLAT, FLAT, S_VERT, S_LIP]) {
          if ((S.s < b && s1 >= b && mean > 0) || (S.s > b && s1 <= b && mean < 0)) {
            if (bound === null || Math.abs(b - S.s) < Math.abs(bound - S.s)) bound = b;
          }
        }
        if (bound === null) { S.s = s1; vc = v1; left = 0; } else {
          const f = clamp((bound - S.s) / (s1 - S.s), 0, 1);
          S.s = bound; vc += (v1 - vc) * f; left *= 1 - f;
          if (Math.abs(bound) === S_LIP && vc * bound > 0) {
            if (pass) endPass();
            S.wall = sgn(bound);
            reachLip(inp, sliding);
            return;
          }
        }
      }
      if (Math.abs(S.s) > FLAT) S.wall = sgn(S.s);
      if (Math.abs(S.s) < FLAT && Math.abs(vc) < 0.03 && !lossless) vc = 0;
      const a = Math.abs(S.s);
      S.u = inArc(a) ? vc * R / (R - legH()) : vc;
      S.pumpWindow = sliding ? 0 : windowAt(S.s, vc);
      if (Math.abs(vc) > 0.15) S.fakie = vc * face < 0;
    }

    // Flow assist: a stroke below perfekt earns a part of its gain. Judged once, when the legs start to push.
    function strokeShare(inp) {
      if (pass.share) return pass.share;
      if (pass.auto) return pass.share = 1;
      if (inp.crouch) return 1; // not released yet
      const q = { s: S.s, v: vc, dir: pass.dir, gain: 0 }, leg = S.leg, rate = hv;
      for (let i = 0; i < 400 && ride(q, 1); i++);
      S.leg = leg; hv = rate;
      const rel = (pass.gain + q.gain) / Math.max(0.05, pass.best);
      pass.goal = rel >= T.GUT ? T.GOOD_AIR : T.AUTO_RELEASE_AIR;
      return pass.share = (rel >= T.PERFEKT && !pass.early ? 1 : T.MAU_SHARE + (T.GUT_SHARE - T.MAU_SHARE) * clamp((rel - T.GUT) / (T.PERFEKT - T.GUT), 0, 1)) * (pass.dir * S.s > 0 ? 1 : T.FALL_SHARE);
    }
    // Flow assist: the key held past the good moment of a rising curve stands the rider up alone.
    function flowStroke(inp) {
      const a = Math.abs(S.s);
      const again = inp.crouch && !prev.crouch && a > FLAT;
      if (a <= FLAT) { spent = false; taps = 0; } else if (again) taps++;
      if (!pass) return;
      if (again && pass.dir * S.s > 0 && pass.out && S.time - releaseAt >= T.STROKE_MIN) { // crouching again for the pop: the stroke still counts in full
        const q = { s: S.s, v: vc, dir: pass.dir, gain: 0 }, leg = S.leg, rate = hv;
        for (let i = 0; i < 400 && q.v * q.dir > 0 && Math.abs(q.s) < S_LIP; i++) ride(q, 1);
        popFloor = Math.max(popFloor, T.POP * Math.max(0, hv));
        S.leg = leg; hv = rate;
        if (pass.ext < T.H_RANGE - 0.01) { const share = strokeShare(inp); vc += q.gain * share * pass.dir; pass.gain += q.gain; pass.paid += q.gain * share; pass.ext = T.H_RANGE; } // once per curve
        pass.free = true; pass.out = false;
      }
      if (!inp.crouch) pass.out = true;
      if (pass.autoAt === null) return;
      if (!inp.crouch) pass.autoAt = null; // the player pumps
      else if (a >= pass.autoAt) { pass.autoAt = null; spent = pass.auto = true; }
    }
    // Flow assist: a released stroke never pays less than holding the key. The missing energy comes in evenly
    // over the upper half of the rising curve. Hammering gets next to nothing, braking and a held grind key get none.
    const floorAir = () => pass && pass.dir * S.s > 0 && !pass.auto && !pass.slow && pass.goal ? (taps < 2 ? pass.goal : T.HAMMER_AIR) : 0;
    function strokeFloor(dt) {
      const goal = floorAir(), a = Math.abs(S.s), left = S_VERT - a;
      if (!goal || !inArc(a) || left > (S_VERT - FLAT) / 2 || vc * S.s <= 0) return;
      const p = rampPoint(S.s), v = Math.abs(vc);
      const need = G * (H + goal) - G * (p.y + p.ny * (T.H_MIN + T.H_RANGE)) - 0.5 * v * v;
      if (need > 0) vc += sgn(vc) * Math.min(12 * dt, need / Math.max(left, v * dt) * dt);
    }
    // Flow assist: push a slow rider along until the energy is enough for a small air.
    function floorPush(dt) {
      const p = rampPoint(S.s), v = Math.abs(vc);
      if (Math.abs(S.s) > FLAT && v < 1.5) return; // let a stalled rider turn around
      const need = G * (H + T.FLOOR_AIR) - G * (p.y + p.ny * (T.H_MIN + T.H_RANGE)) - 0.5 * v * v;
      if (need > 0) vc += (v > 0.05 ? sgn(vc) : face) * Math.min(T.PUSH * dt, need / Math.max(v, 1));
    }

    // ---- ground 180 ---------------------------------------------------------
    function startPivot(kind) {
      const p = S.pivot;
      p.active = true; p.t = 0; p.dir = turnDir; p.kind = kind; turnWant = false;
    }
    function endPivot() {
      const p = S.pivot;
      if (!p.active) return;
      heading += p.dir * PI * (1 - smooth(p.t)); // cut short: the pose turns the rest of the way
      p.active = false; p.t = 1; face = -face; S.fakie = S.mode === 'ground' && vc * face < 0;
      emit('pivot', { dir: p.dir, kind: p.kind, fakie: S.fakie });
    }
    function stepPivot(inp) {
      const p = S.pivot;
      if (p.active) { p.t = Math.min(1, p.t + RT / T.HOP_T); if (p.t >= 1) endPivot(); return; }
      if (!turnWant) return;
      const q = rampPoint(S.s), v = Math.abs(vc), rising = vc * S.s > 0 && Math.abs(S.s) > FLAT;
      // About to turn around below the lip: a kickturn, centred on the turning point. A rider rising
      // backwards rolls down forwards anyway, which answers the press.
      if (rising && v < G * Math.abs(q.ty) * T.HOP_T * pace * 0.5 && v * v / 2 < G * (H - q.y - q.ny * legH())) {
        if (vc * face > 0) startPivot('kickturn'); else turnWant = false;
      } else if (q.y < T.HOP_Y) startPivot('hop'); // a press made higher up waits for this
    }
    // A press in the air is a turn for after the landing, unless it can still correct a running spin.
    function airPress() {
      const spinning = Math.abs(Lyaw) > 0.1 * T.YAW_OPEN;
      turnWant = !spinning || (2 * v0 / G - S.airTime) / pace <= T.AIR_QUEUE;
    }

    function stepLateral(dt) {
      S.vz = clamp(S.vz, -T.VZ_MAX, T.VZ_MAX);
      const over = Math.abs(S.z) - (RIDE_W - 0.8);
      if (over > 0) S.vz -= sgn(S.z) * over * 22 * dt;
      S.z += S.vz * dt;
      if (Math.abs(S.z) > RIDE_W) { S.z = sgn(S.z) * RIDE_W; if (S.vz * S.z > 0) S.vz *= -0.2; }
    }

    // ---- lip ----------------------------------------------------------------
    function reachLip(inp, sliding) {
      const w = S.wall, out = Math.abs(vc);
      climb = null; misses = tooSoon = 0;
      S.s = w * S_LIP;
      if (sliding) { vc = -w * out * 0.5; S.u = vc; return; }
      if (inp.grind && !noGrind && out < (flow ? T.GRIND_V_ASSIST : T.GRIND_V) && Math.abs(S.vz) >= 1 && S.phase === 'run') { startGrind(); return; }
      let extra = lossless ? 0 : T.POP * Math.max(0, hv), pop = null;
      const ago = S.time - releaseAt;
      if (flow && !inp.crouch && ago <= T.TIMED && releaseLeg < 0.85 && taps < 2) {
        pop = ago <= T.TIMED_PERFEKT ? 'perfekt' : 'gut';
        extra = Math.max(extra, pop === 'perfekt' ? T.POP_PERFEKT : T.POP_GUT);
      }
      if (flow) extra = Math.min(Math.max(extra, popFloor), Math.max(0, T.LAUNCH_MAX - out));
      popFloor = 0;
      const v = flow ? Math.min(out + extra, T.LAUNCH_MAX) : out + extra;
      if (v < T.MIN_AIR_V) {
        if (!S.pivot.active && turnWant && vc * face > 0) startPivot('kickturn');
        turnWant = false;
        vc = -w * out * (lossless ? 1 : 0.97); S.u = vc; return;
      }
      endPivot();
      S.mode = 'air'; prep = false; stale = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
      vy = v0 = v; cy = H; airPeak = 0; apexDone = false;
      S.airTime = 0; S.airHeight = 0; S.apex = v * v / (2 * G);
      S.yaw = S.pitch = 0; S.tuck = 0; S.grab = false; S.grabTime = 0;
      S.tricks = []; S.pending = 0; spinN = flipN = 0; usedTuck = wasTucked = snapped = false;
      S.load = 0; S.pumpWindow = 0; S.lean = 0;
      let ty = 0;
      for (let i = 0; i < T.THROW_BUF; i++) ty += throwYaw[i];
      const full = T.THROW_FULL / DT;
      Lyaw = clamp(ty / full, -1, 1) * T.YAW_OPEN;     // angular momentum in units of the open inertia
      const flick = S.time - flipAt <= T.FLIP_WINDOW && S.time - clashAt > T.FLIP_WINDOW; // a key held for carving since before the window is no throw
      Lflip = flick ? flipDir * Math.min(1, flipHeld / T.THROW_FULL) * T.FLIP_OPEN : 0;
      const blocked = S.apex < T.FLIP_MIN_APEX;
      if (blocked) Lflip = 0;
      if (assist) trimThrow(2 * v / G, inp.crouch && !spent);
      if (Math.abs(Lyaw) > 0.1 * T.YAW_OPEN) turnWant = false; // the press was a spin throw
      stat.airs++; rescue = null;
      emit('takeoff', { wall: w, speed: v, predictedApex: S.apex, pop, bonus: pop ? extra : 0 });
      if (blocked && flick) emit('flipBlocked', { need: T.FLIP_MIN_APEX });
      setCue(plan(w * S_LIP, -w * v * T.RET_BEST), false);
    }

    // Assist: an open throw is trimmed to meet the nearest half turn (spin) or full turn (flip).
    // Crouch held at the lip commits to a tucked flip and keeps the full throw.
    function trimThrow(T_air, committed) {
      const spin = Math.abs(Lyaw), flip = Math.abs(Lflip), was = [Lyaw, Lflip];
      if (spin < 0.2 * T.YAW_OPEN || S.apex < 0.15) Lyaw = 0;
      else Lyaw *= (Math.max(1, Math.round(spin * T_air / PI)) * PI - 0.03) / (spin * T_air);
      if (flip < 0.2 * T.FLIP_OPEN) Lflip = 0;
      else if (!committed) Lflip *= (TAU - 0.03) / (flip * T_air);
      snapped = Math.max(Math.abs(Lyaw - was[0]), Math.abs(Lflip - was[1])) * T_air > T.SNAP;
    }

    // Opening from a tuck gets the same help for the time that is left, within a quarter of the speed.
    function trimOpening() {
      let yaw = 0, pitch = 0, tuck = S.tuck;
      for (let left = 2 * v0 / G - S.airTime; left > 0; left -= DT) {
        const e = smooth(tuck); tuck = Math.max(0, tuck - DT / T.TUCK_TIME);
        yaw += Lyaw / (1 - T.TUCK_YAW * e) * DT; pitch += Lflip / (1 - T.TUCK_FLIP * e) * DT;
      }
      if (yaw) Lyaw *= clamp((Math.round((S.yaw + yaw) / PI) * PI - S.yaw) / yaw, 0.75, 1.25);
      if (pitch) Lflip *= clamp((Math.round((S.pitch + pitch) / TAU) * TAU - S.pitch) / pitch, 0.75, 1.25);
    }

    // ---- air ----------------------------------------------------------------
    function register(id, points) {
      const t = TRICKS[id], group = id.replace(/\d+$/, '');
      const cur = S.tricks.find(x => x.id.replace(/\d+$/, '') === group);
      if (cur) { cur.id = id; cur.name = t.name; cur.points = points; }
      else S.tricks.push({ id, name: t.name, points });
      emit('trick', { id, name: t.name, points });
    }
    function spinTrick(n) {
      const id = 'spin' + Math.min(n, 6) * 180;
      register(id, TRICKS[id].points);
    }
    function flipTrick(n, back) {
      const id = (back ? 'backflip' : 'frontflip') + (n > 1 ? '2' : '');
      register(id, TRICKS[id].points);
    }
    const airPoints = () => 100 * airPeak * airPeak + S.tricks.reduce((a, t) => a + t.points, 0);

    function stepAir(inp, dt) {
      S.airTime += dt;
      vy -= G * dt; cy = H + v0 * S.airTime - 0.5 * G * S.airTime * S.airTime;
      S.airHeight = Math.max(0, cy - H); airPeak = Math.max(airPeak, S.airHeight);
      if (inp.crouch && !prev.crouch) prep = flow && (2 * v0 / G - S.airTime) / pace <= T.PREP; // legs ready, no tuck
      const tucked = inp.crouch && !spent && !prep;
      S.tuck = clamp(S.tuck + (tucked ? dt : -dt) / T.TUCK_TIME, 0, 1);
      if (S.tuck > 0.5) usedTuck = true;
      if (tucked) wasTucked = true;
      else if (wasTucked) { wasTucked = false; if (flow) trimOpening(); }
      stepLeg(inp.crouch && !spent ? 0 : 1, 0, dt);
      const turn = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
      if (turn !== stale) stale = 0;
      if ((!flow || !stale) && !(turnWant && Math.abs(Lyaw) <= 0.1 * T.YAW_OPEN)) Lyaw += turn * T.AIR_TORQUE * dt;
      const ease = smooth(S.tuck);
      S.yawRate = Lyaw / (1 - T.TUCK_YAW * ease);
      S.pitchRate = Lflip / (1 - T.TUCK_FLIP * ease);
      S.yaw += S.yawRate * dt; S.pitch += S.pitchRate * dt;
      S.u = S.wall * vy;
      stepLateral(dt);

      const sp = Math.floor(Math.abs(S.yaw) / PI + 1e-9), fl = Math.floor(Math.abs(S.pitch) / TAU + 1e-9);
      if (sp > spinN) { spinN = sp; spinTrick(sp); }
      if (fl > flipN) { flipN = fl; flipTrick(fl, S.pitch > 0); }

      if (inp.grab) {
        S.grabTime += dt; S.grab = true;
        const g = S.tricks.find(t => t.id === 'grab');
        if (g) g.points += 150 * dt;
        else if (S.grabTime >= 0.2) register('grab', 150 * S.grabTime);
      } else { S.grab = false; if (!S.tricks.some(t => t.id === 'grab')) S.grabTime = 0; }

      S.pending = Math.round(airPoints());
      if (!apexDone && vy <= 0) { apexDone = true; emit('apex', { height: airPeak }); }
      if (vy < 0 && cy <= H) land(inp);
    }

    function land(inp) {
      const w = S.wall, height = v0 * v0 / (2 * G);
      const halfTurns = Math.round(Math.abs(S.yaw) / PI), flips = Math.round(Math.abs(S.pitch) / TAU);
      const slack = assist ? T.ASSIST : 0;
      const eYaw = Math.max(0, Math.abs(Math.abs(S.yaw) - halfTurns * PI) * DEG - slack);
      const ePitch = Math.max(0, Math.abs(Math.abs(S.pitch) - flips * TAU) * DEG - slack);
      const angleErr = Math.max(eYaw, ePitch);
      const impact = clamp((v0 - 1.5) / 7, 0, 1);
      S.airHeight = 0; S.apex = height;

      const still = flow && !halfTurns && !flips; // without rotation a tucked landing costs nothing
      let absorb = null;
      if (flow && prep && inp.crouch && S.time - pressAt <= T.TIMED && angleErr <= T.CLEAN && !S.grab) {
        absorb = S.time - pressAt <= T.TIMED_PERFEKT ? 'perfekt' : 'gut';
      }
      let reason = null, sketchy = angleErr > T.CLEAN;
      if (angleErr > T.SKETCHY) reason = 'rotation';
      else if (S.grab && S.grabTime >= 0.1) { if (height > 1 || S.tuck > 0.6) reason = 'grab'; else sketchy = true; }
      else if (S.tuck > 0.6 && !still) { if (height > 3.2) reason = 'tuck'; else sketchy = true; }
      if (reason) { bail(reason, clamp(impact + 0.25, 0.4, 1), v0 * T.BAIL_KEEP); return; }

      // the assist may complete a rotation that was a few degrees short
      if (halfTurns > spinN) { spinN = halfTurns; spinTrick(halfTurns); }
      if (flips > flipN) { flipN = flips; flipTrick(flips, S.pitch > 0); }

      startMix();
      if (halfTurns % 2) face = -face;
      let ret = 1;
      if (!lossless) {
        ret = absorb ? T.RET_ABSORB : prep || still ? T.RET_BEST : S.tuck > 0.5 ? T.RET_TUCK : T.RET_BASE + (T.RET_BEST - T.RET_BASE) * smooth((S.leg - 0.4) / 0.5);
        if (sketchy) ret -= 0.05;
        if (flow) ret -= T.RET_HARD * Math.max(0, height - 1.5) ** 2 * (absorb === 'perfekt' ? T.HARD_PERFEKT : absorb ? T.HARD_GUT : 1);
        if (S.leg > 0.5 && !lockLegs) { hv = -Math.min(2.4, 0.35 * v0); knees = flow && !inp.crouch; } // knees absorb the touchdown
      }
      landed = true;
      S.mode = 'ground'; S.s = w * S_LIP; vc = -w * v0 * ret; S.u = vc;
      S.fakie = vc * face < 0;
      S.yawRate = S.pitchRate = 0; S.tuck = 0; S.grab = false;

      airPeak = height;
      const names = S.tricks.map(t => t.name).sort((a, b) => rank(a) - rank(b));
      let pts = airPoints();
      // Repeats are judged by rotation alone. Airs without rotation never clear the last rotation.
      // A front flip repeats a back flip.
      const key = S.tricks.filter(t => t.id !== 'grab').map(t => t.id.replace(/^(back|front)/, '')).sort().join(' ');
      if (key) {
        rotated = true;
        if (assist && !usedTuck) { // rotation the assist brought home: a combo as a whole, a single one by its own points
          if (key.includes(' ')) pts *= 0.6;
          else if (snapped) pts -= 0.4 * S.tricks.reduce((sum, q) => sum + (q.id === 'grab' ? 0 : q.points), 0);
        }
        if (key === lastKey) pts *= 0.5;
        lastKey = key; lastGrabOnly = false;
      } else {
        // height alone banks half; only the first grab since the last rotation earns the full air
        const grabPts = S.tricks.length ? S.tricks[0].points : 0;
        if (!grabPts || lastGrabOnly) pts = 0.5 * (pts - grabPts) + 0.25 * grabPts;
        if (grabPts) lastGrabOnly = true;
      }
      pts = Math.round(pts * (sketchy ? 0.6 : 1.25) * (absorb ? T.ABSORB_POINTS : 1) * S.mult);
      S.score += pts; S.pending = 0;
      emit('land', { quality: sketchy ? 'sketchy' : 'clean', points: pts, mult: S.mult, height, tricks: names, angleErr, impact, absorb, fakie: S.fakie,
        clean: !sketchy, rotation: { yaw: halfTurns * 180, flips }, grab: S.tricks.some(t => t.id === 'grab') });
      S.lastAir = { height, points: pts, tricks: names };
      if (sketchy) {
        S.line = 0; setMult(Math.max(1, Math.floor(S.mult) / 2)); S.hype = Math.max(0, S.hype - 0.08);
      } else {
        stat.cleanLandings++;
        if (height >= 0.25) {
          S.line++; setMult(S.mult + 0.5);
          S.hype = Math.min(1, S.hype + 0.05 + 0.035 * height + 0.01 * S.mult);
          if (usedTuck) taught.tuck++;
        }
      }
      stat.longestLine = Math.max(stat.longestLine, S.line);
      if (height > S.maxHeight) S.maxHeight = height;
      if (pts > stat.bestAir.points) stat.bestAir = { height, tricks: names, points: pts };
      if (best.height > 0 && height >= recH + T.RECORD_STEP) { recH = height; emit('record', { kind: 'height', value: height }); }
    }
    const rank = n => /flip/i.test(n) ? 0 : /^\d/.test(n) ? 1 : 2;

    // ---- coping grind -------------------------------------------------------
    function startGrind() {
      startMix(); endPivot(); setCue(null); turnWant = false;
      S.mode = 'grind'; vc = 0; S.u = 0; hv = 0; S.load = 1; S.pumpWindow = 0;
      S.grind.active = true; S.grind.length = 0;
      S.grind.balance = (rnd() - 0.5) * 0.2; balV = 0; noise = 0; tickAt = 0.5; grindPts = 0;
      S.tricks = [{ id: 'grind', name: TRICKS.grind.name, points: 0 }]; S.pending = 0;
      stat.grinds++;
      emit('grindStart', {});
    }
    function stepGrind(inp, dt) {
      const g = S.grind, sp = Math.abs(S.vz);
      S.load += (1 - S.load) * 0.2;
      stepLeg(0.55, G, dt);
      S.vz -= sgn(S.vz) * Math.min(sp, T.GRIND_MU * G * dt);
      S.z += S.vz * dt; g.length += sp * dt;
      noise += (rnd() - 0.5) * 22 * dt - noise * 1.5 * dt;
      const corr = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      balV += (4.2 * g.balance + 3 * noise + corr * 7 - 2.2 * balV) * dt;
      g.balance += balV * dt;
      grindPts = g.length * TRICKS.grind.points;
      S.tricks[0].points = grindPts; S.pending = Math.round(grindPts);
      if (g.length >= tickAt) { emit('grindTick', { length: g.length }); tickAt += 0.5; }
      if (Math.abs(g.balance) >= 1) {
        g.balance = sgn(g.balance); g.active = false;
        bail('grind', 0.45, 1.2); return;
      }
      if (!inp.grind || sp < 0.4 || Math.abs(S.z) >= RIDE_W) {
        startMix();
        S.z = clamp(S.z, -RIDE_W, RIDE_W);
        const pts = Math.round(grindPts * S.mult * (lastKey === 'grind' ? 0.5 : 1));
        g.active = false; S.mode = 'ground'; noGrind = 0.4;
        S.score += pts; S.pending = 0;
        S.s = S.wall * S_LIP; vc = -S.wall * 1.2; S.u = vc; hv = 0; face = -S.wall; S.fakie = false;
        if (g.length >= 1) {
          S.line++; stat.longestLine = Math.max(stat.longestLine, S.line);
          setMult(S.mult + 0.5); S.hype = Math.min(1, S.hype + 0.1);
        }
        lastKey = 'grind'; lastGrabOnly = false;
        emit('grindEnd', { length: g.length, points: pts });
      }
    }

    // ---- bail ---------------------------------------------------------------
    function bail(reason, impact, speed) {
      startMix(0.35); setCue(null); spent = turnWant = false;
      S.mode = 'bail'; S.bail.t = 0; S.bail.kind = reason;
      S.s = S.wall * S_LIP; vc = -S.wall * speed; S.u = vc; face = -S.wall; S.fakie = false;
      S.yawRate = S.pitchRate = 0; S.tuck = 0; S.grab = false; S.pending = 0; S.pumpWindow = 0;
      hv = -1.5; pass = null; lastKey = null; lastGrabOnly = false;
      S.line = 0; S.hype *= 0.35; stat.bails++;
      emit('bail', { reason, impact });
      setMult(1);
      if (S.phase === 'run') {
        if (S.timeLeft !== null) tickClock(2);
        if (S.lives !== null) { S.lives = Math.max(0, S.lives - 1); if (!S.lives) S.phase = 'ending'; }
      }
    }
    function stepBail(inp, dt) {
      S.bail.t += RT;
      stepGround(inp, dt, true);
      if (S.bail.t >= T.BAIL_T) {
        startMix();
        S.mode = 'ground'; pass = null;
        if (Math.abs(vc) > 0.1) face = sgn(vc);
        S.fakie = false;
        emit('recover', {});
      }
    }

    // ---- clock, coach, end --------------------------------------------------
    function tickClock(d) {
      const before = S.timeLeft; S.timeLeft = Math.max(0, before - d);
      let hit = 0;
      for (const m of [10, 5, 4, 3, 2, 1]) if (before > m && S.timeLeft <= m && S.timeLeft > 0) hit = m;
      if (hit) emit('time', { left: hit });
      if (S.timeLeft <= 0) S.phase = 'ending';
    }
    function setCoach(id) {
      if (id && taught[id] >= 3) id = null;
      if ((S.coach && S.coach.id) === id || (!id && !S.coach)) return;
      S.coach = id ? { id, text: COACH[id] } : null;
      if (id) emit('coach', { id, text: COACH[id] });
    }
    let crouchSeen = false;
    function stepCoach() {
      if (S.mode === 'air') { setCoach(S.apex > 0.5 ? 'tuck' : null); return; }
      if (S.mode === 'ground' && rescue) { setCoach(rescue); return; }
      if (S.mode !== 'ground' || Math.abs(vc) < 0.5) { setCoach(null); return; }
      const a = Math.abs(S.s), outward = vc * S.s > 0;
      if (a <= FLAT) {
        if (!crouchSeen && outward && S.leg < 0.35) { crouchSeen = true; taught.crouch++; }
        setCoach('crouch');
        return;
      }
      if (!outward) crouchSeen = false;
      if (a >= S_VERT) { setCoach(outward ? null : 'crouch'); return; }
      // look a reaction time ahead so the hint is not late
      const s2 = S.s + S.u * 0.18 * pace, y = rampPoint(s2).y - rampPoint(S.s).y;
      const v2 = Math.sqrt(Math.max(0, vc * vc - 2 * G * y));
      if (Math.max(windowAt(s2, v2), S.pumpWindow) > 0.3) setCoach('extend');
      else if (!outward || S.leg > 0.7 || (S.coach && S.coach.id !== 'extend')) setCoach(null);
    }
    function finish() {
      if (S.phase === 'done') return;
      S.phase = 'done'; S.coach = null; S.pending = 0;
      S.score = Math.round(S.score);
      const goldBlocked = modeId === 'ruhm' && S.score >= MEDALS.gold && !rotated; // gold needs a landed spin or flip
      const medal = modeId !== 'ruhm' ? null : S.score >= MEDALS.gold && rotated ? 'gold'
        : S.score >= MEDALS.silber ? 'silber' : S.score >= MEDALS.bronze ? 'bronze' : null;
      const newBestScore = S.score > (best.score || 0);
      S.result = {
        score: S.score, maxHeight: S.maxHeight, longestLine: stat.longestLine, airs: stat.airs,
        cleanLandings: stat.cleanLandings, bails: stat.bails, bestAir: stat.bestAir, medal, goldBlocked,
        newBestHeight: S.maxHeight > (best.height || 0), newBestScore
      };
      emit('finish', { result: S.result });
    }

    // ---- pose ---------------------------------------------------------------
    function writePose(dt) {
      const p = rampPoint(S.s), h = legH();
      let nx = p.nx, ny = p.ny, nz = 0, fx = p.tx * face, fy = p.ty * face, fz = 0;
      let px = p.x, py = p.y;
      const pz = S.z;
      // a0 = n × f has only a z component on the profile
      const az = nx * fy - ny * fx;
      if (S.mode === 'grind') {
        const tilt = -S.wall * 0.18 + S.grind.balance * 0.55 * sgn(S.vz);
        nx = Math.sin(tilt); ny = Math.cos(tilt); fx = fy = 0; fz = sgn(S.vz); heading = 0;
      } else {
        const want = S.mode === 'ground' && Math.abs(vc) > 0.2
          ? clamp(Math.atan(S.vz * az / (vc * face)), -0.6, 0.6) * Math.min(1, Math.abs(vc) / 2) : 0;
        heading += (want - heading) * Math.min(1, dt * 10);
        let psi = heading, phi = 0;
        if (S.pivot.active) psi -= S.pivot.dir * PI * smooth(S.pivot.t);
        if (S.mode === 'air') { psi += S.yaw; phi = S.pitch; }
        const cp = Math.cos(phi), sp = Math.sin(phi), cy1 = Math.cos(psi), sy1 = Math.sin(psi);
        const n2x = nx * cp - fx * sp, n2y = ny * cp - fy * sp;
        const f2x = fx * cp + nx * sp, f2y = fy * cp + ny * sp;
        nx = n2x; ny = n2y; fx = f2x * cy1; fy = f2y * cy1; fz = az * sy1;
        if (S.mode !== 'air') { // lean into the carve
          const l = S.lean * 0.38, cl = Math.cos(l), sl = Math.sin(l);
          nx *= cl; ny *= cl; nz = sl;
          const d = fx * nx + fy * ny + fz * nz; fx -= d * nx; fy -= d * ny; fz -= d * nz;
        } else {
          const u = clamp(S.airTime * G / (2 * v0), 0, 1);
          const cx = S.wall * (FLAT + R - h + 0.24 * Math.sin(PI * u) * Math.min(1, S.apex));
          px = cx - nx * h; py = cy - ny * h;
        }
      }
      if (mix > 0) {
        if (mixNew) { mixNew = false; from.pos.x -= px; from.pos.y -= py; } // keep only the offset
        mix = Math.max(0, mix - dt / mixT);
        const m = smooth(mix), k = 1 - m;
        px += from.pos.x * m; py += from.pos.y * m;
        nx = nx * k + from.n.x * m; ny = ny * k + from.n.y * m; nz = nz * k + from.n.z * m;
        fx = fx * k + from.fwd.x * m; fy = fy * k + from.fwd.y * m; fz = fz * k + from.fwd.z * m;
      }
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-3) { nx = p.nx; ny = p.ny; nz = 0; l = 1; }
      nx /= l; ny /= l; nz /= l;
      const d = fx * nx + fy * ny + fz * nz; fx -= d * nx; fy -= d * ny; fz -= d * nz;
      l = Math.hypot(fx, fy, fz);
      if (l < 1e-3) { fx = -ny; fy = nx; fz = 0; l = Math.hypot(fx, fy); if (l < 1e-3) { fx = 1; l = 1; } }
      S.n.x = nx; S.n.y = ny; S.n.z = nz;
      S.fwd.x = fx / l; S.fwd.y = fy / l; S.fwd.z = fz / l;
      S.pos.x = px; S.pos.y = py; S.pos.z = pz;
      S.com.x = px + nx * h; S.com.y = py + ny * h; S.com.z = pz + nz * h;
      if (S.mode === 'air') { S.vel.x = 0; S.vel.y = vy; } else { S.vel.x = p.tx * S.u; S.vel.y = p.ty * S.u; }
      S.vel.z = S.vz;
      S.speed = Math.hypot(S.vel.x, S.vel.y, S.vel.z);
    }

    // ---- fixed tick ---------------------------------------------------------
    function dropIn() {
      S.mode = 'ground'; S.wall = S.s < 0 ? -1 : 1; S.s = S.wall * S_LIP;
      vc = -S.wall * T.DROP_V; S.u = vc; hv = 0; face = -S.wall; S.fakie = false; pass = null; restT = 0;
      emit('dropin', {});
    }
    function tick(inp) {
      const pressed = inp.crouch && !prev.crouch;
      if (S.phase === 'ready') {
        if (pressed) { S.phase = 'run'; dropIn(); }
        prev = inp; writePose(DT); return;
      }
      S.time += RT;
      if (S.phase === 'run' && S.timeLeft !== null) tickClock(RT);
      if (pressed) pressAt = S.time;
      if (!inp.crouch) {
        if (prev.crouch) { releaseAt = S.time; releaseLeg = spent ? 1 : S.leg; }
        spent = false;
      }
      const side = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (side && side !== (prev.right ? 1 : 0) - (prev.left ? 1 : 0)) {
        turnDir = side; turnWant = S.mode === 'ground';
        if (S.mode === 'air') airPress();
      }
      if (S.mode === 'ground') stepPivot(inp);
      throwYaw[bufAt] = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
      const vert = (inp.up && !prev.up ? 1 : 0) - (inp.down && !prev.down ? 1 : 0);
      if ((inp.up && inp.down) || (vert && vert === -flipDir && S.time - flipAt <= T.FLIP_WINDOW)) clashAt = S.time;
      if (inp.up && !prev.up) { flipAt = S.time; flipDir = 1; flipHeld = 0; }
      if (inp.down && !prev.down) { flipAt = S.time; flipDir = -1; flipHeld = 0; }
      if (flipDir > 0 ? inp.up : inp.down) flipHeld += DT;
      bufAt = (bufAt + 1) % T.THROW_BUF;
      noGrind = Math.max(0, noGrind - RT);
      S.hype = Math.max(0, S.hype - 0.012 * RT);

      if (S.mode === 'ground') stepGround(inp, DT, false);
      else if (S.mode === 'air') stepAir(inp, DT);
      else if (S.mode === 'grind') stepGrind(inp, DT);
      else stepBail(inp, DT);

      // Standing still on the flat there is nothing to pump against: climb back up and drop in again.
      if (S.mode === 'ground' && Math.abs(S.s) < FLAT && Math.abs(vc) < 0.4) {
        restT += RT;
        if (restT > 0.8 && pressed && S.phase === 'run') { S.z = S.vz = 0; S.s = S_LIP; S.leg = 1; mix = 0; dropIn(); }
      } else restT = 0;

      stepCoach();
      writePose(DT);
      prev = inp;
      if (!scoreRec && best.score > 0 && S.score > best.score) { scoreRec = true; emit('record', { kind: 'score', value: S.score }); }
      if (S.phase === 'ending') {
        // Out of lives: over once the slide ends. Out of time: ride on to the next landing or for END_T,
        // but never cut off an air or a grind.
        endT += RT;
        const rolling = S.mode === 'ground' || S.mode === 'bail';
        if (S.lives === 0 ? S.mode === 'ground' : landed || (endT >= T.END_T - 1e-9 && rolling)) finish();
      }
      landed = false;
    }

    writePose(DT);
    return {
      state: S,
      step(dt, input) {
        if (S.phase === 'done' || !(dt > 0)) return;
        const i = input || {};
        const inp = { crouch: !!i.crouch, left: !!i.left, right: !!i.right, up: !!i.up, down: !!i.down,
          grab: !!i.grab, grind: !!i.grind, brake: !!i.brake };
        acc += Math.min(dt, 0.1) * pace;
        while (acc >= DT - 1e-9 && S.phase !== 'done') { acc -= DT; tick(inp); }
      },
      drainEvents() { const e = events; events = []; return e; },
      finish,
      // Test-only access: place the rider on the ramp, read the CoM energy per unit mass.
      _place(s, v, leg) {
        S.phase = 'run'; S.mode = 'ground'; S.s = s; vc = v; hv = 0; pass = null;
        if (leg !== undefined) S.leg = leg;
        face = sgn(v); S.fakie = false; S.wall = sgn(s); writePose(DT);
      },
      _energy() {
        if (S.mode === 'air') return 0.5 * vy * vy + G * cy;
        const p = rampPoint(S.s);
        return 0.5 * vc * vc + G * (p.y + p.ny * legH());
      }
    };
  }

  RS2.Sim = { VERSION: 2, RAMP, TRICKS, MEDALS, TUNING: T, rampPoint, create };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = (typeof window !== 'undefined' ? window : globalThis).RS2.Sim;
