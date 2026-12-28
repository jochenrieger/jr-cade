// Heusi Rollerskate 2: deterministic halfpipe simulation. No DOM, no clock, no unseeded randomness.
// Speed only ever comes from gravity and from leg work against the centripetal load.
(function (root) {
  const RS2 = root.RS2 = root.RS2 || {};

  const DT = 1 / 120, G = 9.81, PI = Math.PI, TAU = PI * 2, DEG = 180 / PI;
  const FLAT = 3, R = 4, VERT = 0.5, H = R + VERT;
  const S_VERT = FLAT + R * PI / 2, S_LIP = S_VERT + VERT;
  const HALF_W = 7, RIDE_W = 6.4, DECK = 2.5;
  const RAMP = Object.freeze({ FLAT, R, VERT, H, S_VERT, S_LIP, HALF_W, RIDE_W, DECK, COPING_X: FLAT + R });

  // ---- tuning -------------------------------------------------------------
  const T = {
    H_MIN: 0.45, H_RANGE: 0.5,
    LEG_G: 4.05,         // max leg force in body weights; this caps the reachable height
    LEG_W: 15,           // leg command bandwidth (rad/s)
    ROLL: 0.0053,        // rolling resistance, proportional to load
    BEARING: 0.08,       // bearing friction at walking pace (m/s²), brings a slow rider to rest
    DRAG: 0.0037,        // air drag per metre
    BRAKE: 5.5,
    POP: 0.3,            // share of the leg extension rate that becomes vertical speed at the lip
    RET_BASE: 0.97, RET_BEST: 0.995, RET_TUCK: 0.94,
    MIN_AIR_V: 1.1,      // slower than this at the lip is a stall, not an air
    YAW_OPEN: 0.75 * TAU, FLIP_OPEN: 0.7 * TAU,
    TUCK_YAW: 0.55, TUCK_FLIP: 0.65, TUCK_TIME: 0.15,
    AIR_TORQUE: 1.2,
    THROW_FULL: 0.18, THROW_BUF: 26,
    CLEAN: 18, SKETCHY: 40, ASSIST: 12,
    CARVE: 5.5, VZ_MAX: 4.5,
    BAIL_T: 1.5, BAIL_MU: 0.06, BAIL_KEEP: 0.6,
    GRIND_MU: 0.05,
    FLIP_MIN: 308 / DEG, FLIP_MAX: 385 / DEG, // open rotation the assist allows an uncommitted flip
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
  const MEDALS = Object.freeze({ bronze: 8000, silber: 30000, gold: 80000 });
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
      time: 0, phase: 'ready', mode: 'ground', wall: 1,
      s: S_LIP, u: 0, z: 0, vz: 0,
      pos: v3(), n: v3(), fwd: v3(), com: v3(), vel: v3(),
      leg: 1, lean: 0, load: 1, speed: 0, fakie: false,
      airTime: 0, airHeight: 0, apex: 0,
      yaw: 0, pitch: 0, yawRate: 0, pitchRate: 0, tuck: 0,
      grab: false, grabTime: 0,
      grind: { active: false, balance: 0, length: 0 },
      bail: { t: 0, kind: '' },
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
    const throwYaw = new Array(T.THROW_BUF).fill(0), throwFlip = new Array(T.THROW_BUF).fill(0);
    let bufAt = 0;
    let vy = 0, cy = H, v0 = 0, Lyaw = 0, Lflip = 0, apexDone = false, airPeak = 0;
    let spinN = 0, flipN = 0, usedTuck = false, rotated = false;
    let lastKey = null, lastGrabOnly = false; // repeat detection: rotation (or grind) and grab-only airs
    let pass = null;            // running transition pass {gain, act, n, dir, s0, v0}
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
    function stepLeg(target, base, dt) {
      if (lockLegs) { hv = 0; return base; }
      const h = S.leg * T.H_RANGE, want = target * T.H_RANGE;
      let a = T.LEG_W * T.LEG_W * (want - h) - 2 * T.LEG_W * hv;
      const hi = T.LEG_G * G - base, lo = -Math.max(1.4 * G, Math.min(base, 2.5 * G));
      a = clamp(a, Math.min(lo, hi), hi);
      let nv = clamp(hv + a * dt, -3.2, 3.2), nh = h + (hv + nv) * 0.5 * dt;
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

    function windowAt(s, v) {
      if (!inArc(Math.abs(s))) return 0;
      const base = baseLoad(s, v), cent = v * v / (R - legH());
      return smooth(Math.abs(v) / 2.5) * smooth((0.97 - S.leg) / 0.3) *
        smooth((T.LEG_G * G - base) / (0.6 * G)) * smooth((cent / G - 0.3) / 0.5);
    }

    // ---- transition pass bookkeeping ----------------------------------------
    // Best gain this pass allows: replay it from its entry state, crouched, over a range of release times.
    function bestGain(s0, vIn) {
      const leg = S.leg, rate = hv, dt = DT, dir = sgn(vIn);
      let top = 0;
      for (let release = 0; release < 120; release += 4) {
        let s = s0, v = vIn, gain = 0, i = 0;
        S.leg = 0; hv = 0;
        for (; i < 240; i++) {
          const r0 = R - legH(), N = stepLeg(i < release ? 0 : 1, baseLoad(s, v), dt), r = R - legH();
          const k = v * (r0 / r - 1);
          gain += k * dir;
          v += k - G * sgn(s) * Math.sin(clamp((Math.abs(s) - FLAT) / R, 0, PI / 2)) * dt - dir * (T.ROLL * N + T.DRAG * v * v) * dt;
          s += v * R / r * dt;
          if (v * dir <= 0 || !inArc(Math.abs(s))) break;
        }
        top = Math.max(top, gain);
        if (i < release) break; // the pass is over before a later release
      }
      S.leg = leg; hv = rate;
      return top;
    }
    function endPass() {
      const p = pass; pass = null;
      if (!p || p.n < 4) return;
      S.pumpGain = p.gain;
      if (S.mode === 'bail') return;
      const rel = p.gain / Math.max(0.05, bestGain(p.s0, p.v0));
      if (p.v0 * p.s0 > 0) climb = p.leg0 > 0.5 && p.gain < 0.15 ? 'soon' : p.leg0 <= 0.5 && rel < 0.9 ? 'behind' : 'fine';
      else if (climb) { // back down without having touched the coping
        misses++; tooSoon = climb === 'soon' ? tooSoon + 1 : 0;
        if (tooSoon >= 3) rescue = 'late';
        else if (misses >= 3 && climb === 'behind') rescue = 'early';
        climb = null;
      }
      if (p.act < 0.1) return;
      const quality = rel >= 0.9 ? 'perfekt' : rel >= 0.45 ? 'gut' : rel >= -0.2 ? 'mau' : 'falsch';
      emit('pump', { quality, gain: p.gain });
      if (rel >= 0.45) {
        S.score += quality === 'perfekt' ? 75 : 50; taught.extend++;
        S.hype = Math.min(1, S.hype + (quality === 'perfekt' ? 0.03 : 0.015));
      }
    }

    // ---- ground -------------------------------------------------------------
    function stepGround(inp, dt, sliding) {
      const target = sliding ? 0.15 : inp.crouch ? 0 : 1;
      const base = baseLoad(S.s, vc);
      const r0 = R - legH();
      const N = stepLeg(target, base, dt);
      const r = R - legH(), squeeze = (r0 / r - 1) / dt; // angular momentum about the curve centre is conserved
      S.load += (N / G - S.load) * 0.35;

      // lateral carve, limited by grip
      const dir = sliding ? 0 : (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
      S.lean += (dir - S.lean) * Math.min(1, dt * 9);
      const grip = Math.min(T.CARVE, 0.55 * N + 0.8) * Math.min(1, Math.abs(vc) / 3);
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
          if (pass && pass.dir !== sgn(vc)) endPass();
          if (!pass) pass = { gain: 0, act: 0, n: 0, dir: sgn(vc), s0: S.s, v0: vc, leg0: S.leg };
          pass.gain += k * sgn(vc) * left; pass.act += Math.abs(hv) * left;
          pass.n++;
        } else {
          if (vert) acc1 = -G * w;
          if (pass) endPass();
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
      if (inp.grind && !noGrind && out < 2.2 && Math.abs(S.vz) >= 1 && S.phase === 'run') { startGrind(); return; }
      const pop = lossless ? 0 : T.POP * Math.max(0, hv);
      const v = out + pop;
      if (v < T.MIN_AIR_V) { vc = -w * out * (lossless ? 1 : 0.97); S.u = vc; return; }
      S.mode = 'air';
      vy = v0 = v; cy = H; airPeak = 0; apexDone = false;
      S.airTime = 0; S.airHeight = 0; S.apex = v * v / (2 * G);
      S.yaw = S.pitch = 0; S.tuck = 0; S.grab = false; S.grabTime = 0;
      S.tricks = []; S.pending = 0; spinN = flipN = 0; usedTuck = false;
      S.load = 0; S.pumpWindow = 0; S.lean = 0;
      let ty = 0, tf = 0;
      for (let i = 0; i < T.THROW_BUF; i++) { ty += throwYaw[i]; tf += throwFlip[i]; }
      const full = T.THROW_FULL / DT;
      Lyaw = clamp(ty / full, -1, 1) * T.YAW_OPEN;     // angular momentum in units of the open inertia
      Lflip = clamp(tf / full, -1, 1) * T.FLIP_OPEN;
      if (assist) trimThrow(2 * v / G, inp.crouch);
      stat.airs++; rescue = null;
      emit('takeoff', { wall: w, speed: v, predictedApex: S.apex });
    }

    // Assist: the rider does not commit to a rotation the air is too short for, and trims the throw a
    // little so that an open spin meets the next half turn. Tucking still decides everything beyond that.
    function trimThrow(T_air, committed) {
      const open = Math.abs(Lyaw) * T_air, n = Math.round(open / PI);
      if (n) Lyaw *= clamp((n * PI - 0.03) / open, 0.8, 1.15);
      else if (open > 0.4) Lyaw *= 0.4 / open;
      const flip = Math.abs(Lflip) * T_air;
      if (!committed) { // carving into the lip must not slam: open, the flip comes round or does not start
        if (flip < T.FLIP_MIN) Lflip = 0;
        else if (flip > T.FLIP_MAX) Lflip *= T.FLIP_MAX / flip;
      } else if (S.apex < 0.45) Lflip *= Math.min(1, 0.3 / (flip + 1e-9));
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
      S.tuck = clamp(S.tuck + (inp.crouch ? dt : -dt) / T.TUCK_TIME, 0, 1);
      if (S.tuck > 0.5) usedTuck = true;
      stepLeg(inp.crouch ? 0 : 1, 0, dt);
      Lyaw += ((inp.left ? 1 : 0) - (inp.right ? 1 : 0)) * T.AIR_TORQUE * dt;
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

      let reason = null, sketchy = angleErr > T.CLEAN;
      if (angleErr > T.SKETCHY) reason = 'rotation';
      else if (S.grab && S.grabTime >= 0.1) { if (height > 1 || S.tuck > 0.6) reason = 'grab'; else sketchy = true; }
      else if (S.tuck > 0.6) { if (height > 3.2) reason = 'tuck'; else sketchy = true; }
      if (reason) { bail(reason, clamp(impact + 0.25, 0.4, 1), v0 * T.BAIL_KEEP); return; }

      // the assist may complete a rotation that was a few degrees short
      if (halfTurns > spinN) { spinN = halfTurns; spinTrick(halfTurns); }
      if (flips > flipN) { flipN = flips; flipTrick(flips, S.pitch > 0); }

      startMix();
      if (halfTurns % 2) face = -face;
      let ret = 1;
      if (!lossless) {
        ret = S.tuck > 0.5 ? T.RET_TUCK : T.RET_BASE + (T.RET_BEST - T.RET_BASE) * smooth((S.leg - 0.4) / 0.5);
        if (sketchy) ret -= 0.05;
        if (S.leg > 0.5 && !lockLegs) hv = -Math.min(2.4, 0.35 * v0); // knees absorb the touchdown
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
        if (assist && !usedTuck && key.includes(' ')) pts *= 0.6; // a combo the assist brought home
        if (key === lastKey) pts *= 0.5;
        lastKey = key; lastGrabOnly = false;
      } else {
        // height alone banks half; only the first grab since the last rotation earns the full air
        const grabPts = S.tricks.length ? S.tricks[0].points : 0;
        if (!grabPts || lastGrabOnly) pts = 0.5 * (pts - grabPts) + 0.25 * grabPts;
        if (grabPts) lastGrabOnly = true;
      }
      pts = Math.round(pts * (sketchy ? 0.6 : 1.25) * S.mult);
      S.score += pts; S.pending = 0;
      emit('land', { quality: sketchy ? 'sketchy' : 'clean', points: pts, mult: S.mult, height, tricks: names, angleErr, impact,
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
      startMix();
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
      startMix(0.35);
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
      S.bail.t += dt;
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
      const s2 = S.s + S.u * 0.18, y = rampPoint(s2).y - rampPoint(S.s).y;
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
      vc = -S.wall; S.u = vc; hv = 0; face = -S.wall; S.fakie = false; pass = null; restT = 0;
      emit('dropin', {});
    }
    function tick(inp) {
      const pressed = inp.crouch && !prev.crouch;
      if (S.phase === 'ready') {
        if (pressed) { S.phase = 'run'; dropIn(); }
        prev = inp; writePose(DT); return;
      }
      S.time += DT;
      if (S.phase === 'run' && S.timeLeft !== null) tickClock(DT);
      throwYaw[bufAt] = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
      throwFlip[bufAt] = (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
      bufAt = (bufAt + 1) % T.THROW_BUF;
      noGrind = Math.max(0, noGrind - DT);
      S.hype = Math.max(0, S.hype - 0.012 * DT);

      if (S.mode === 'ground') stepGround(inp, DT, false);
      else if (S.mode === 'air') stepAir(inp, DT);
      else if (S.mode === 'grind') stepGrind(inp, DT);
      else stepBail(inp, DT);

      // Standing still on the flat there is nothing to pump against: climb back up and drop in again.
      if (S.mode === 'ground' && Math.abs(S.s) < FLAT && Math.abs(vc) < 0.4) {
        restT += DT;
        if (restT > 0.8 && pressed && S.phase === 'run') { S.z = S.vz = 0; S.s = S_LIP; S.leg = 1; mix = 0; dropIn(); }
      } else restT = 0;

      stepCoach();
      writePose(DT);
      prev = inp;
      if (!scoreRec && best.score > 0 && S.score > best.score) { scoreRec = true; emit('record', { kind: 'score', value: S.score }); }
      if (S.phase === 'ending') {
        // Out of lives: over once the slide ends. Out of time: ride on to the next landing or for END_T,
        // but never cut off an air or a grind.
        endT += DT;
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
        acc += Math.min(dt, 0.1);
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

  RS2.Sim = { VERSION: 1, RAMP, TRICKS, MEDALS, TUNING: T, rampPoint, create };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = (typeof window !== 'undefined' ? window : globalThis).RS2.Sim;
