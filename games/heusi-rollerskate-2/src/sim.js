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
    PACE: 1.3,           // physics seconds per real second on the ramp and the coping; clock, penalties and input windows stay in real seconds
    AIR_PACE: 1, AIR_EDGE: 0.15, // the same in the air, and the physics seconds it takes to blend in after the takeoff and out before the touchdown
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
    // Rotation in the air (rad per physics second): turns while the key is held, settles when it is released
    SPIN_OPEN: 7.5, SPIN_TUCK: 0.37, FLIP_OPEN: 1.2 * TAU, FLIP_TUCK: 0.4, // rate, and the share of the inertia a tuck removes
    TUCK_TIME: 0.15,
    TURN_UP: 60, TURN_PRE: 0.5, // acceleration while held (rad/s²), and the share of the rate a turn from the lip starts with
    SETTLE: 0.16, SETTLE_MIN: 0.1, SETTLE_MAX: 0.19, SETTLE_FAR: 0.26, // easing out after the release (physics s): without help, and its limits with help; the last one for a long way
    SWING_BACK: 0.4,     // a flip barely begun swings back upright (physics s)
    SPIN_TAP: 0.25,      // a spin press shorter than this (real s) finishes its 180
    MAGNET: { easy: [40, 25], real: [18, 0], pure: [0, 0] }, MAGNET_BIG: 540, // landing help: reach (deg) below and from 540 on
    CLEAN: 16, SKETCHY: 36, // degrees off at the touchdown
    CARVE: 8, VZ_MAX: 5, LEAN_W: 14,
    PERFEKT: 0.9, GUT: 0.45, // share of the best gain
    HOP_T: 0.3,          // duration of a ground 180 (real s)
    FLIP_MIN_APEX: 1.5,  // flips need at least this predicted air (m)
    LIP_WINDOW: 0.3,     // a press this close to the lip (real s) belongs to the air; Up / Down held longer are carving
    // Flow assist only
    FLOOR_AIR: 0.7, PUSH: 3,  // air (m) the push keeps up, and its strength (m/s²)
    AUTO: 0.88,          // share of the best gain the automatic stroke is timed for
    LEG_G_FALL: 5,       // leg force in falling curves
    GUT_SHARE: 0.4, MAU_SHARE: 0.1, // share of the gain earned just below perfekt, and at the lower end of gut
    FALL_SHARE: 0.5,     // share of the gain in falling curves
    GOOD_AIR: 1.9, AUTO_RELEASE_AIR: 1.75, HAMMER_AIR: 0.8, // least air (m) after a gut, after any released stroke, after hammering
    EARLY: 0.02,         // a release on the flat earlier than this before the curve (real s) is at best gut
    PUMP_BOOST: 0.35,    // extra m/s for a perfekt pump
    TIMED: 0.12, TIMED_PERFEKT: 0.07, PREP: 0.25, // pop and absorb windows (real s)
    POP_GUT: 0.4, POP_PERFEKT: 0.6, // m/s at the lip
    STROKE_MIN: 0.18,     // a release must last this long (real s) to count as a pump when the player crouches again
    LAUNCH_MAX: 9.9,     // fastest launch, 5 m of air
    RET_HARD: 0.04,      // extra landing loss, times (air − 1.5 m)², and the share a timed absorb leaves of it
    HARD_GUT: 0.8, HARD_PERFEKT: 0.6, RET_ABSORB: 1, ABSORB_POINTS: 1.1,
    // Coping. Times in real seconds
    LIP_BUFFER: 0.28, LIP_BUFFER_PURE: 0.12, // a grind or plant press this long before the contact still counts
    TAP: 0.18,           // a key released this soon after the contact was a tap
    LOCK_PERFEKT: 0.12, STALL_PERFEKT: 0.07, // press this close to the contact: +25 %
    KEEP_GREEN: 0.94, KEEP_EARLY: 0.8, KEEP_SKETCHY: 0.7, // share of the banked lip speed an exit returns
    GRIND_MU: 0.07, GRIND_STOP: 0.4, // friction, and the speed (m/s) at which a grind is over
    GRIND_PUSH: 2.2, GRIND_PUSH_PURE: 1, // least speed along the coping at the lock
    GRIND_GREEN: [0.45, 0.9], GRIND_GREEN_PURE: [0.55, 0.85],
    SWITCH: 150,         // bonus for each new variant in a grind
    LOCK_HOLD: 0.04,     // a grind or slide sits this long before it moves
    // Drop-in off the coping: the share of the banked energy that comes back, over this much way of the body (m, lip to flat with
    // straight legs), the most acceleration on the way (m/s²), and the speed a Death Drop pushes off with
    REPAY: 0.95, REPAY_WAY: 5.29, DROP_MAX: 13, DROP_PUSH: 0.25,
    SWITCH_GAP: 0.2,     // least time between two variants; a faster press waits
    HOP_V: [3.4, 2.6], // lip speed of the hops off a grind, one per entry and visit
    STALL_T: 0.55, HANDPLANT_T: 0.65, DROP_T: 0.55,
    PLANT_V: [1.8, 9], PLANT_V_PURE: [2.5, 8], PLANT_VZ: 1.5,
    INVERT_GREEN: [0.5, 1.4], INVERT_GREEN_PURE: [0.6, 1.2], INVERT_MAX: 1.6, INVERT_RATE: 300,
    BAIL_T: 1.3, BAIL_MU: 0.15, BAIL_KEEP: 0.5, // slide after a bail (real s), its friction, and the share of the speed it starts with
    BAIL_T_PURE: 1.1, BAIL_MU_PURE: 0.06, BAIL_KEEP_PURE: 0.6,
    BAIL_AIR: 1.1, BAIL_AUTO: 0.7, // until the next lip contact: the most air (m) a released stroke is lifted to, and the gain of the automatic one
    RECORD_STEP: 0.05,
    RUN_TIME: 90, LIVES: 3, END_T: 3, // END_T: time to leave the ground once the clock is at zero (real s)
    // Outro: the way home after the last trick
    HOME_BRAKE: 7, HOME_HARD: 14, // the toe stop drags from where it takes this much (m/s²) to stop at the centre; if it takes more than the second, roll on and up the other wall
    HOME_TOP: 1.2,       // a rider still climbing turns around at least this far below vert (m of arc)
    HOME_LOW: 5.5, HOME_TURN: 5, // glide home instead of rolling: below this energy (m²/s²), and up to this speed away from the centre on the flat
    POSE_T: 2, POSE_HOLD: 2.4 // earliest pose after the lock, and from the pose to the end (real s)
  };

  // points: per metre for grinds and slides, per second for grabs and leg tricks, otherwise fixed. mu: friction factor
  const TRICKS = {
    fifty: { name: '50-50', family: 'grind', points: 200, mu: 1 },
    axle: { name: 'Axle Grind', family: 'grind', points: 300, mu: 1 },
    fiveo: { name: '5-0', family: 'grind', points: 380, mu: 1.1 },
    soul: { name: 'Soul', family: 'grind', points: 340, mu: 1.2 },
    fsslide: { name: 'Frontside Slide', family: 'slide', points: 260, mu: 1.5 },
    bsslide: { name: 'Backside Slide', family: 'slide', points: 280, mu: 1.5 },
    backslide: { name: 'Backslide', family: 'slide', points: 400, mu: 1.6 },
    fastslide: { name: 'Fastslide', family: 'slide', points: 380, mu: 1.6 },
    rock: { name: 'Rock to Fakie', family: 'stall', points: 250 },
    rocknroll: { name: 'Rock n\' Roll', family: 'stall', points: 350 },
    toestall: { name: 'Toe Stop Stall', family: 'stall', points: 350 },
    fsstall: { name: 'Frontside Stall', family: 'stall', points: 300 },
    handplant: { name: 'Handplant 180', family: 'plant', points: 450 },
    invert: { name: 'Invert', family: 'plant', points: 850 },
    deathdrop: { name: 'Death Drop', family: 'plant', points: 1800 },
    safety: { name: 'Safety Grab', family: 'grab', points: 150 },
    liukang: { name: 'Liu Kang', family: 'grab', points: 250 },
    method: { name: 'Method', family: 'grab', points: 280 },
    cannonball: { name: 'Cannonball', family: 'grab', points: 220 },
    straddle: { name: 'Straddle Air', family: 'air', points: 200 },
    straightleg: { name: 'Straight Leg Air', family: 'air', points: 240 },
    zen: { name: 'Zen Air', family: 'air', points: 260 }
  };
  [100, 300, 600, 1000, 1500, 2200].forEach((points, i) => { TRICKS['spin' + (i + 1) * 180] = { name: String((i + 1) * 180), family: 'spin', points }; });
  for (const [id, name] of [['backflip', 'Backflip'], ['frontflip', 'Frontflip']]) {
    TRICKS[id] = { name, family: 'flip', points: 800 };
    TRICKS[id + '2'] = { name: 'Double ' + name, family: 'flip', points: 2000 };
  }
  for (const id in TRICKS) Object.freeze(TRICKS[id]);
  Object.freeze(TRICKS);
  const MEDALS = Object.freeze({ bronze: 10000, silber: 50000, gold: 160000 });
  const COACH = {
    crouch: 'Get low',
    extend: 'Extend now!',
    spin: 'Hold left or right to spin, let go to stop',
    tuck: 'Tuck to turn faster, let go in time',
    early: 'Release earlier, just as the curve starts',
    late: 'Hold the crouch into the curve, then extend',
    grind: 'Hold GRIND at the top',
    arrows: 'Arrows change the grind',
    plant: 'Hold PLANT at the top, let go in green'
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
    const help = T.MAGNET[opts.help] ? opts.help : opts.assist === false ? 'pure' : 'real'; // landing help
    const lossless = !!opts.lossless, lockLegs = !!opts.lockLegs;
    const flow = help !== 'pure' && !lossless; // pump help, called Flow assist below
    let pace = T.PACE, RT = DT / pace; // physics seconds per real second in this tick, and its real seconds
    const v3 = () => ({ x: 0, y: 0, z: 0 });
    const S = {
      time: 0, pace, alpha: 0, prev: { pos: v3(), n: v3(), fwd: v3(), yaw: 0, pitch: 0, com: v3() }, help, phase: 'ready', mode: 'ground', wall: 1,
      s: S_LIP, u: 0, z: 0, vz: 0,
      pos: v3(), n: v3(), fwd: v3(), com: v3(), vel: v3(),
      leg: 1, lean: 0, load: 1, speed: 0, fakie: false,
      airTime: 0, airHeight: 0, apex: 0,
      yaw: 0, pitch: 0, yawRate: 0, pitchRate: 0, tuck: 0,
      spin: { dir: 0, done: 0, rate: 0, stop: 0, err: 0, grade: 'clean', target: 0, aligned: true },
      flip: { dir: 0, done: 0, rate: 0, stop: 0, err: 0, grade: 'clean' }, flipTarget: 0,
      grab: false, grabTime: 0, grabTrick: null, legTrick: null,
      lip: { pending: null, kind: null, trick: null, name: '', t: 0, progress: 0, green: null, inGreen: false, dir: 1, fakie: false, fromAir: false, variants: [], hop: false, hand: null, exit: null },
      grind: { active: false, balance: 0, length: 0 },
      bail: { t: 0, kind: '' },
      pivot: { active: false, t: 0, dir: 1, kind: 'hop' },
      cue: { release: null, zone: null },
      pumpWindow: 0, pumpGain: 0,
      score: 0, pending: 0, mult: 1, line: 0,
      maxHeight: 0, bestHeight: best.height || 0,
      timeLeft: modeId === 'ruhm' ? T.RUN_TIME : null,
      lives: modeId === 'hoehe' ? T.LIVES : null,
      hype: 0, tricks: [], lastAir: null, coach: null, result: null, outro: null
    };

    let events = [];
    const emit = (type, data) => { events.push(Object.assign({ type }, data)); };

    let acc = 0;
    let vc = 0;                 // tangential CoM speed; continuous across curvature changes
    let hv = 0;                 // leg extension rate (m/s)
    let face = -1;              // chest direction along +s (+1) or -s (-1)
    let heading = 0;            // visual carve angle around the body axis
    let prev = {};              // previous input, for edges
    let flipAt = -9, flipDir = 0; // last fresh Up / Down press (real s)
    let clashAt = -9;           // last time Up and Down contradicted each other
    let vy = 0, cy = H, v0 = 0, apexDone = false, airPeak = 0;
    let flight = [0];           // real seconds from the takeoff to each tick of this air, the last one is the touchdown
    let roll = null;            // the drop-in after a released coping trick { t: real s, x: share of REPAY_WAY behind, energy: m²/s² to repay, push: m/s left of a push-off }
    let spinN = 0, flipN = 0, usedTuck = false, rotated = false;
    // One axis of rotation. held: direction of the key, since / tap: when it was pressed, and the 180 a tap would finish (only from a straight stand),
    // rel: what happens after the release: { goal, dir } turns on to an angle, with a T it settles there; null at rest.
    const axis = yaw => ({ yaw, at: 0, rate: 0, held: 0, since: 0, tap: null, rel: null });
    const yawTurn = axis(true), pitchTurn = axis(false);
    const live = { yaw: 0, pitch: 0 }; // direction of the arrow that is held for a rotation; a press spent elsewhere never counts
    let lastKey = null, lastGrabOnly = false; // repeat detection: rotation (or grind) and grab-only airs
    let pass = null;            // running transition pass {gain, act, ext, n, dir, s0, v0, best, autoAt, auto}
    let spent = false;          // the automatic stroke used up the held key; it counts again after a release or on the flat
    let pressAt = -9, releaseAt = -9, releaseLeg = 1, prep = false; // pump key timing (real s)
    let sideAt = -9, sideDir = 0; // last Left / Right press on the way to the lip (real s)
    const keyAt = { grab: -9, legs: -9, grind: -9, plant: -9 }, armed = {}; // letters: last press, and whether the coping may still use it
    let ahead = [];             // arrow presses made while a lock is pending: versions for its start
    let legsUsed = false;       // the held legs key belongs to the coping, not to a leg trick
    let bank = 0;               // lip speed held by the coping trick; the exit returns a share of it
    let carry = 0;              // speed the landing after a hop returns at least
    let lipTime = 0, lipPerfekt = false, faceIn = 1, missed = false; // length of a timed coping trick, its lock, the facing it began with
    // A visit lasts until the skates are back on the transition, over all hops and new locks.
    let onVisit = false, hops = 0, paid = []; // visit open, hops off it, trick ids it has already paid
    let lastVisit = [], before = []; // ids of the last visit, and those of the one before the current: repeats pay half
    let changeAt = -9, queue = []; // last grind variant (real s) and arrow presses waiting for the next
    let grip = null, gripTime = 0; // letter of the running grab or leg trick, and how long one has been held, over all poses
    let taps = 0;               // crouch presses since the flat; hammering the key earns no pop
    let shaken = false, upAt = -9; // since a bail without a lip contact, when Flow assist lifts less; when the rider was up again (real s)
    let popFloor = 0;           // lip speed the stroke would have given, kept when the player crouches again
    let knees = false;          // legs still settling after a touchdown
    let tickAt = 0;
    let home = null, posed = 0;  // the way home in the outro
    let resolved = false;       // a landing, an exit from the coping or a last bail in this tick
    let restT = 0, endT = 0, scoreRec = false;
    let recH = best.height || 0;
    let mix = 0, mixT = 0.18, mixNew = false; const from = { pos: v3(), n: v3(), fwd: v3() };
    let climb = null, misses = 0, tooSoon = 0, rescue = null; // timing help after climbs that miss the coping
    const taught = { crouch: 0, extend: 0, spin: 0, tuck: 0, grind: 0, arrows: 0, plant: 0 };
    const shown = { grind: 0, arrows: 0, plant: 0 }; // the coping hints come up three times at most
    let lips = 0;               // times at the lip, for the coach
    const stat = { longestLine: 0, airs: 0, cleanLandings: 0, bails: 0, grinds: 0,
      bestAir: { height: 0, tricks: [], points: 0 } };

    const slide = flow ? { t: T.BAIL_T, mu: T.BAIL_MU, keep: T.BAIL_KEEP } : { t: T.BAIL_T_PURE, mu: T.BAIL_MU_PURE, keep: T.BAIL_KEEP_PURE };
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

    // ---- pace ---------------------------------------------------------------
    // The air runs slower than the ramp; both ends blend, so neither the takeoff nor the touchdown jerks.
    const airPace = t => T.PACE + (T.AIR_PACE - T.PACE) * smooth(Math.min(t, 2 * v0 / G - t) / T.AIR_EDGE);
    const airTick = () => Math.min(flight.length - 1, Math.round(S.airTime / DT));
    const airLeft = tick => flight[flight.length - 1] - flight[tick]; // real seconds from a tick to the touchdown
    // Pace of the next tick.
    function setPace() {
      pace = S.pace = S.mode === 'air' ? airPace(S.airTime + DT / 2) : T.PACE;
      RT = DT / pace;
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

    // ---- drop-in off the coping ----------------------------------------------
    // A rider lets go at rest and gravity pulls. The banked energy comes back along the way through the curve, eased in and out.
    // Returns what that adds to gravity (m/s², along the way down) in one tick; d is the running drop-in.
    function dropAcc(d, s, v, dt) {
      const pull = G * Math.sin(clamp((Math.abs(s) - FLAT) / R, 0, PI / 2)), room = Math.max(0, T.DROP_MAX - pull);
      const back = Math.min(room, d.energy / T.REPAY_WAY * smooth(d.x / 0.75) * (1 - smooth((d.x - 0.9) / 0.1)) / 0.575); // the weight's integral
      const push = Math.min(room - back, d.push / dt), way = (v + 0.5 * (pull + back + push) * dt) * dt;
      d.push -= push * dt; d.energy = Math.max(0, d.energy - push * way); // the push is part of the budget
      d.t += dt / T.PACE; d.x = Math.min(1, d.x + way / T.REPAY_WAY);
      return back + push;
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
      if (q.roll) q.v += q.dir * dropAcc(q.roll, s, Math.abs(v), DT) * DT;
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
      const q = { s: s0, v: vIn, dir: sgn(vIn), gain: 0, roll: roll && Object.assign({}, roll) };
      if (roll) while (Math.abs(q.s) > S_VERT && ride(q, 0)); // nothing to pump against before the curve
      for (let i = 0; i < 400; i++) {
        const s = q.s, v = q.v, l = S.leg, e = hv, d = q.roll && Object.assign({}, q.roll);
        q.gain = 0;
        for (let j = 0; j < 400 && ride(q, 1); j++);
        rides.push({ a: Math.abs(s), gain: q.gain });
        q.s = s; q.v = v; S.leg = l; hv = e; q.roll = d;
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
        if (sliding) loss += slide.mu * N;
        else if (inp.brake) loss += T.BRAKE * Math.min(1, N / G);
      }
      if (roll && (roll.x >= 1 || vc * S.s > 0)) roll = null;
      if (roll) {
        if (inp.brake) roll.energy = roll.push = 0; // a braking rider gives it away
        vc -= sgn(S.s) * dropAcc(roll, S.s, Math.abs(vc), dt) * dt;
      }
      if (flow && !sliding && !inp.brake) { strokeFloor(dt); if (!roll) floorPush(dt); }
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
      if (Math.abs(S.s) < S_VERT) onVisit = false;
      if (Math.abs(S.s) < FLAT && Math.abs(vc) < 0.03 && !lossless) vc = 0;
      const a = Math.abs(S.s);
      S.u = inArc(a) ? vc * R / (R - legH()) : vc;
      S.pumpWindow = sliding ? 0 : windowAt(S.s, vc);
      if (Math.abs(vc) > 0.15) S.fakie = vc * face < 0;
    }

    // Flow assist: a stroke below perfekt earns a part of its gain. Judged once, when the legs start to push.
    function strokeShare(inp) {
      if (pass.share) return pass.share;
      if (pass.auto) return pass.share = shaken ? T.BAIL_AUTO : 1;
      if (inp.crouch) return 1; // not released yet
      const q = { s: S.s, v: vc, dir: pass.dir, gain: 0, roll: roll && Object.assign({}, roll) }, leg = S.leg, rate = hv;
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
    // over the upper half of the rising curve. Hammering gets next to nothing, braking gets none.
    // After a bail it lifts less, without a release after the slide not at all, and the held key as far as the push would.
    function floorAir() {
      if (!pass || pass.dir * S.s <= 0 || pass.slow || (shaken && releaseAt <= upAt && !pass.auto)) return 0;
      if (pass.auto) return shaken ? T.FLOOR_AIR : 0;
      const goal = taps < 2 ? pass.goal : T.HAMMER_AIR;
      return pass.goal && (shaken ? Math.min(goal, T.BAIL_AIR) : goal);
    }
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
    function startPivot(kind, dir) {
      const p = S.pivot;
      p.active = true; p.t = 0; p.dir = dir; p.kind = kind;
    }
    function endPivot() {
      const p = S.pivot;
      if (!p.active) return;
      heading += p.dir * PI * (1 - smooth(p.t)); // cut short: the pose turns the rest of the way
      p.active = false; p.t = 1; face = -face; S.fakie = S.mode === 'ground' && vc * face < 0;
      emit('pivot', { dir: p.dir, kind: p.kind, fakie: S.fakie });
    }
    function stepPivot() {
      const p = S.pivot;
      if (!p.active) return;
      p.t = Math.min(1, p.t + RT / T.HOP_T);
      if (p.t >= 1) endPivot();
    }
    // A fresh Left / Right press on the ramp turns the rider right now or never.
    function turnNow(dir) {
      const q = rampPoint(S.s), v = Math.abs(vc), rising = vc * S.s > 0 && Math.abs(S.s) > FLAT;
      const short = v * v - 2 * G * (H - q.y - q.ny * legH()) < T.MIN_AIR_V ** 2; // turns around below the lip
      if (rising && !short && S_LIP - Math.abs(S.s) < v * pace * T.LIP_WINDOW) { sideAt = S.time; sideDir = -dir; return; } // belongs to the air
      if (S.pivot.active) return;
      // Close to the turning point it is a kickturn. A rider rising backwards rolls down forwards there anyway.
      const turning = short && Math.abs(S.s) > FLAT && v < G * Math.abs(q.ty) * T.HOP_T * pace * 0.5;
      if (turning && rising && vc * face < 0) return;
      startPivot(turning ? 'kickturn' : 'hop', dir);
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
      lips++; shaken = false;
      let extra = lossless ? 0 : T.POP * Math.max(0, hv), pop = null;
      const ago = S.time - releaseAt;
      if (flow && !inp.crouch && ago <= T.TIMED && releaseLeg < 0.85 && taps < 2) {
        pop = ago <= T.TIMED_PERFEKT ? 'perfekt' : 'gut';
        extra = Math.max(extra, pop === 'perfekt' ? T.POP_PERFEKT : T.POP_GUT);
      }
      if (flow) extra = Math.min(Math.max(extra, popFloor), Math.max(0, T.LAUNCH_MAX - out));
      popFloor = 0;
      const v = flow ? Math.min(out + extra, T.LAUNCH_MAX) : out + extra;
      if (catchLip(inp, v, out)) return;
      if (v < T.MIN_AIR_V) {
        vc = -w * out * (lossless ? 1 : 0.97); S.u = vc; return;
      }
      endPivot();
      launch(v, 0);
      // Up / Down held for carving since before the window turn nothing
      const flick = live.pitch && S.time - flipAt <= T.LIP_WINDOW && S.time - clashAt > T.LIP_WINDOW, blocked = flick && S.apex < T.FLIP_MIN_APEX;
      if (!flick || blocked) live.pitch = 0;
      // an arrow held at the lip starts at half the rate; one tapped on the way there has its 180 coming
      if (live.yaw || S.time - sideAt <= T.LIP_WINDOW) { hold(yawTurn, live.yaw || sideDir); yawTurn.rate = yawTurn.held * T.TURN_PRE * topRate(yawTurn); }
      if (live.pitch) { hold(pitchTurn, live.pitch); pitchTurn.rate = pitchTurn.held * T.TURN_PRE * topRate(pitchTurn); }
      flipAt = sideAt = -9;
      emit('takeoff', { wall: w, speed: v, predictedApex: S.apex, pop, bonus: pop ? extra : 0 });
      if (blocked) emit('flipBlocked', { need: T.FLIP_MIN_APEX });
      setCue(plan(w * S_LIP, -w * v * T.RET_BEST), false);
    }
    // Into the air from the lip. back: speed the landing returns at least, for a hop off a grind.
    function launch(v, back) {
      S.mode = 'air'; prep = false; carry = back; roll = null;
      vy = v0 = v; cy = H; airPeak = 0; apexDone = false;
      S.airTime = 0; S.airHeight = 0; S.apex = v * v / (2 * G);
      flight = [0];
      for (let i = 0, n = Math.ceil(2 * v / G / DT - 1e-6); i < n; i++) flight.push(flight[i] + DT / airPace((i + 0.5) * DT));
      S.yaw = S.pitch = S.prev.yaw = S.prev.pitch = 0; S.tuck = 0; S.yawRate = S.pitchRate = 0; dropGrip();
      Object.assign(yawTurn, axis(true)); Object.assign(pitchTurn, axis(false));
      S.tricks = []; S.pending = 0; spinN = flipN = 0; usedTuck = false;
      S.load = 0; S.pumpWindow = 0; S.lean = 0;
      stat.airs++; rescue = null;
    }

    // ---- rotation -----------------------------------------------------------
    // Hold to turn, let go to stop.
    const topRate = o => o.yaw ? T.SPIN_OPEN / (1 - T.SPIN_TUCK * smooth(S.tuck)) : T.FLIP_OPEN / (1 - T.FLIP_TUCK * smooth(S.tuck));
    const nearest = (o, a) => { const unit = o.yaw ? PI : TAU; return Math.round(a / unit) * unit; };
    function hold(o, dir) {
      const running = o.rel && o.rel.goal && (o.rel.goal - o.at) * dir > 0; // further taps leave a tapped 180 as it is
      o.tap = running ? o.rel.goal : !o.rate && offBy(o) <= T.CLEAN ? nearest(o, o.at) + dir * PI : null;
      o.held = dir; o.since = S.time; o.rel = null;
    }
    // One eased way from the current rate to rest at angle `to`: a cubic, so the rate never rises on the way
    // as long as it covers at most 2/3 of rate × time.
    function settle(o, to, time) { o.rel = { goal: to, from: o.at, v: o.rate, d: to - o.at, t: 0, T: time }; }
    function release(o, now) {
      const dir = o.held, v = Math.abs(o.rate), stop = o.at + o.rate * T.SETTLE / 2, n = nearest(o, stop);
      o.held = 0;
      if (o.yaw && o.tap !== null && now - o.since < T.SPIN_TAP - 1e-9 && (stop - o.tap) * dir < PI / 2) o.rel = { goal: o.tap, dir };
      else if (!o.yaw && Math.abs(o.at) < PI / 2) settle(o, 0, T.SWING_BACK); // barely begun: back upright
      else { // the magnet moves the end of the settle, as far as the rate carries
        const reach = Math.min(T.MAGNET[help][Math.abs(n) * DEG < T.MAGNET_BIG - 1 ? 0 : 1] / DEG, v * (T.SETTLE_FAR * 2 / 3 - T.SETTLE / 2));
        const to = stop + clamp(n - stop, -reach, reach), way = v ? (to - o.at) / o.rate : 0;
        settle(o, to, Math.max(clamp(2 * way, T.SETTLE_MIN, T.SETTLE_MAX), 1.5 * way));
      }
    }
    // left: physics seconds from the end of this tick to the touchdown
    function turn(o, dt, left) {
      const to = (v, up) => { const d = v - o.rate; return Math.abs(d) <= up * dt ? v : o.rate + sgn(d) * up * dt; };
      let r = o.rel;
      if (r && !r.T) { // a tapped 180 turns on until it can settle on its goal, on a small air just before the touchdown
        const rest = Math.abs(r.goal - o.at), v = Math.abs(o.rate);
        if (v && rest <= v * Math.min(T.SETTLE, Math.max(dt, left)) / 2) { settle(o, r.goal, 2 * rest / v); r = o.rel; }
      }
      if (o.held || (r && !r.T)) {
        const was = o.rate;
        o.rate = to(o.held ? o.held * topRate(o) : r.dir * T.SPIN_OPEN, T.TURN_UP);
        o.at += (was + o.rate) / 2 * dt;
      } else if (r) {
        const u = (r.t += dt) / r.T;
        if (u >= 1 - 1e-6) { o.at = r.goal; o.rate = 0; o.rel = null; return; }
        o.at = r.from + r.d * u * u * (3 - 2 * u) + r.v * r.T * u * (1 - u) * (1 - u);
        o.rate = (1 - u) * (r.v * (1 - 3 * u) + 6 * r.d / r.T * u);
      }
    }
    const offBy = o => Math.abs(o.at - nearest(o, o.at)) * DEG;
    // Still tucked at the touchdown: 0 fine, 1 sketchy, 2 bail. A straight air may land low.
    const tuckGrade = (tuck, still) => tuck <= 0.6 || (flow && still) ? 0 : v0 * v0 / (2 * G) > 3.2 ? 2 : 1;
    const gradeOf = (err, turning) => err > T.SKETCHY ? 'bail' : err > T.CLEAN || turning ? 'sketchy' : 'clean';
    // The landing if every key were released now: the same motion, run ahead to the touchdown.
    function foresee(o) {
      const q = Object.assign({}, o, { rel: o.rel && Object.assign({}, o.rel) });
      if (q.held) release(q, S.time + RT);
      for (let i = 1, n = Math.ceil((2 * v0 / G - S.airTime) / DT - 1e-6); i <= n && q.rel; i++) turn(q, DT, 2 * v0 / G - S.airTime - i * DT);
      return q;
    }
    function writeTurn(out, o, q, low) {
      if (S.mode !== 'air') { out.dir = out.done = out.rate = out.stop = out.err = 0; out.grade = 'clean'; return; }
      const dir = o.at || o.rate ? sgn(o.at || o.rate) : 0, deg = v => Math.round(v * dir * DEG * 10) / 10 || 0;
      out.dir = dir; out.done = deg(o.at); out.rate = deg(o.rate * pace); out.stop = deg(q.at);
      out.err = Math.round(offBy(q) * 10) / 10; out.grade = low > 1 ? 'bail' : gradeOf(offBy(q), q.rate !== 0 || low > 0);
    }
    function writeSpin() {
      const q = S.spin, air = S.mode === 'air', yaw = air && foresee(yawTurn), pitch = air && foresee(pitchTurn);
      const low = air ? tuckGrade(S.tuck - Math.ceil((2 * v0 / G - S.airTime) / DT - 1e-6) * DT / T.TUCK_TIME, !nearest(yaw, yaw.at) && !nearest(pitch, pitch.at)) : 0;
      writeTurn(q, yawTurn, yaw, low); writeTurn(S.flip, pitchTurn, pitch, low);
      q.target = Math.abs(Math.round(q.stop / 180)) * 180; q.aligned = q.grade === 'clean';
      S.flipTarget = Math.abs(Math.round(S.flip.stop / 360));
    }

    // ---- air ----------------------------------------------------------------
    const isGrab = t => TRICKS[t.id].family === 'grab' || TRICKS[t.id].family === 'air'; // held tricks
    // The largest spin and the largest flip replace the smaller one; every grab counts for itself.
    function register(id, points) {
      const t = TRICKS[id], group = id.replace(/\d+$/, '');
      const cur = !isGrab({ id }) && S.tricks.find(x => x.id.replace(/\d+$/, '') === group);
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
      if (inp.crouch && !prev.crouch) prep = flow && airLeft(airTick()) <= T.PREP; // legs ready, no tuck
      const tucked = inp.crouch && !spent && !prep;
      S.tuck = clamp(S.tuck + (tucked ? dt : -dt) / T.TUCK_TIME, 0, 1);
      if (S.tuck > 0.5) usedTuck = true;
      stepLeg(inp.crouch && !spent ? 0 : 1, 0, dt);
      for (const [o, k] of [[yawTurn, 'yaw'], [pitchTurn, 'pitch']]) {
        const dir = k === 'pitch' && inp.up && inp.down ? 0 : live[k];
        if (o.held && !dir) release(o, S.time);
        turn(o, dt, 2 * v0 / G - S.airTime);
        S[k] = o.at; S[k + 'Rate'] = o.rate;
      }
      S.u = S.wall * vy;
      stepLateral(dt);

      const sp = Math.floor(Math.abs(S.yaw) / PI + 1e-9), fl = Math.floor(Math.abs(S.pitch) / TAU + 1e-9);
      if (sp > spinN) { spinN = sp; spinTrick(sp); }
      if (fl > flipN) { flipN = fl; flipTrick(fl, S.pitch > 0); }

      stepGrip(inp);
      if (grip) {
        gripTime += dt;
        if (S.grabTrick === 'safety' && tucked && S.tuck > 0.5) setGrip('cannonball');
        S.grabTime += dt;
        const id = S.grabTrick || S.legTrick, g = S.tricks.find(t => t.id === id), rate = TRICKS[id].points;
        if (g) g.points += rate * dt;
        else if (S.grabTime >= 0.2) register(id, rate * S.grabTime);
      }

      S.pending = Math.round(airPoints());
      if (!apexDone && vy <= 0) { apexDone = true; emit('apex', { height: airPeak }); }
      if (vy < 0 && cy <= H) land(inp);
    }

    // One grab or leg trick at a time: of two held letters the later press counts.
    function stepGrip(inp) {
      const legs = inp.legs && !legsUsed, k = legs && (!inp.grab || keyAt.legs > keyAt.grab) ? 'legs' : inp.grab ? 'grab' : null;
      if (k === grip) return;
      if (!k) { dropGrip(); return; }
      if (!grip) gripTime = 0;
      grip = k; S.grab = k === 'grab';
      setGrip(k === 'grab' ? 'safety' : 'straddle');
    }
    function setGrip(id) {
      const leg = TRICKS[id].family === 'air';
      if ((leg ? S.legTrick : S.grabTrick) === id) return;
      S.legTrick = leg ? id : null; S.grabTrick = leg ? null : id; S.grabTime = 0;
    }
    function dropGrip() { grip = S.grabTrick = S.legTrick = null; S.grab = false; S.grabTime = gripTime = 0; }

    function land(inp) {
      const w = S.wall, height = v0 * v0 / (2 * G);
      const halfTurns = Math.round(Math.abs(S.yaw) / PI), flips = Math.round(Math.abs(S.pitch) / TAU);
      const spinErr = offBy(yawTurn), flipErr = offBy(pitchTurn), angleErr = Math.max(spinErr, flipErr), turning = !!(S.yawRate || S.pitchRate);
      const grade = gradeOf(angleErr, turning);
      const impact = clamp((v0 - 1.5) / 7, 0, 1);
      S.airHeight = 0; S.apex = height;

      const still = !halfTurns && !flips; // without rotation a tucked landing costs nothing
      let absorb = null;
      if (flow && prep && inp.crouch && S.time - pressAt <= T.TIMED && grade === 'clean' && !grip) {
        absorb = S.time - pressAt <= T.TIMED_PERFEKT ? 'perfekt' : 'gut';
      }
      let reason = null, sketchy = grade !== 'clean';
      if (grade === 'bail') reason = 'rotation';
      else if (grip && gripTime >= 0.1) { if (height > 1 || S.tuck > 0.6) reason = 'grab'; else sketchy = true; }
      else if (tuckGrade(S.tuck, still)) { if (tuckGrade(S.tuck, still) > 1) reason = 'tuck'; else sketchy = true; }
      if (reason) { bail(reason, clamp(impact + 0.25, 0.4, 1), Math.max(v0, carry) * slide.keep); return; }

      // the landing decides: a turn a few degrees short counts, one turned back does not
      const drop = family => { S.tricks = S.tricks.filter(t => TRICKS[t.id].family !== family); };
      if (halfTurns !== spinN) { drop('spin'); if (halfTurns) spinTrick(halfTurns); }
      if (flips !== flipN) { drop('flip'); if (flips) flipTrick(flips, S.pitch > 0); }

      startMix();
      if (halfTurns % 2) face = -face;
      let ret = 1;
      if (!lossless) {
        ret = absorb ? T.RET_ABSORB : prep || (flow && still) ? T.RET_BEST : S.tuck > 0.5 ? T.RET_TUCK : T.RET_BASE + (T.RET_BEST - T.RET_BASE) * smooth((S.leg - 0.4) / 0.5);
        if (sketchy) ret -= 0.05;
        if (flow) ret -= hardLoss(height) * (absorb === 'perfekt' ? T.HARD_PERFEKT : absorb ? T.HARD_GUT : 1);
        if (S.leg > 0.5 && !lockLegs) { hv = -Math.min(2.4, 0.35 * v0); knees = flow && !inp.crouch; } // knees absorb the touchdown
      }
      resolved = true;
      S.mode = 'ground'; S.s = w * S_LIP; vc = -w * Math.max(v0, carry) * ret; S.u = vc;
      S.fakie = vc * face < 0;
      S.yawRate = S.pitchRate = 0; S.tuck = 0; dropGrip();

      airPeak = height;
      const names = S.tricks.map(t => t.name).sort((a, b) => rank(a) - rank(b));
      let pts = airPoints();
      // Repeats are judged by rotation alone. Airs without rotation never clear the last rotation.
      // A front flip repeats a back flip.
      const key = S.tricks.filter(t => !isGrab(t)).map(t => t.id.replace(/^(back|front)/, '')).sort().join(' ');
      if (key) {
        rotated = true;
        if (key === lastKey) pts *= 0.5;
        lastKey = key; lastGrabOnly = false; lastVisit = [];
      } else {
        // height alone banks half; only the first grab since the last rotation earns the full air
        const grabPts = S.tricks.reduce((sum, q) => sum + q.points, 0);
        if (!grabPts || lastGrabOnly) pts = 0.5 * (pts - grabPts) + 0.25 * grabPts;
        if (grabPts) lastGrabOnly = true;
      }
      pts = Math.round(pts * (sketchy ? 0.6 : 1.25) * (absorb ? T.ABSORB_POINTS : 1) * S.mult);
      S.score += pts; S.pending = 0;
      emit('land', { quality: sketchy ? 'sketchy' : 'clean', points: pts, mult: S.mult, height, tricks: names, angleErr, spinErr, flipErr, turning, impact, absorb, fakie: S.fakie,
        clean: !sketchy, rotation: { yaw: halfTurns * 180, flips }, grab: S.tricks.some(isGrab) });
      S.lastAir = { height, points: pts, tricks: names };
      if (sketchy) {
        S.line = 0; setMult(S.mult - 0.5); S.hype = Math.max(0, S.hype - 0.08);
      } else {
        stat.cleanLandings++;
        if (height >= 0.25) {
          S.line++; setMult(S.mult + 0.5);
          S.hype = Math.min(1, S.hype + 0.05 + 0.035 * height + 0.01 * S.mult);
          if (halfTurns) taught.spin++;
          if (usedTuck) taught.tuck++;
        }
      }
      stat.longestLine = Math.max(stat.longestLine, S.line);
      if (height > S.maxHeight) S.maxHeight = height;
      if (pts > stat.bestAir.points) stat.bestAir = { height, tricks: names, points: pts };
      if (best.height > 0 && height >= recH + T.RECORD_STEP) { recH = height; emit('record', { kind: 'height', value: height }); }
      catchLip(inp, Math.max(v0, carry), 0);
    }
    const hardLoss = height => T.RET_HARD * Math.max(0, height - 1.5) ** 2;
    const rank = n => /flip/i.test(n) ? 0 : /^\d/.test(n) ? 1 : 2;

    // ---- coping: grinds, slides, stalls, plants -----------------------------
    // A coping key counts at the contact when it is held or was tapped shortly before, once per press.
    // An older hold of the legs key is a leg trick.
    function wants(k, inp, at) {
      const ago = at - keyAt[k];
      return armed[k] && ((flow && inp[k] && k !== 'legs') || ago <= (flow || k === 'legs' ? T.LIP_BUFFER : T.LIP_BUFFER_PURE) + 1e-9);
    }
    // v: speed to bank. rise: speed of the climb without the pop, 0 out of an air.
    function catchLip(inp, v, rise) {
      const k = lockKey(inp, S.time, rise);
      if (k) startLip(k, inp, v, !rise);
      return !!k;
    }
    // The letter that locks on at a contact at time `at`.
    function lockKey(inp, at, rise) {
      if (lossless || !(S.phase === 'run' || (S.phase === 'ending' && rise > 0))) return null; // after zero only as the last trick, from below
      const legs = wants('legs', inp, at), grind = wants('grind', inp, at), range = flow ? T.PLANT_V : T.PLANT_V_PURE;
      const plant = rise > 0 && wants('plant', inp, at) && rise >= range[0] && rise <= range[1] && Math.abs(S.vz) < T.PLANT_VZ;
      return [grind && 'grind', legs && 'legs', plant && 'plant'].filter(Boolean).sort((a, b) => keyAt[b] - keyAt[a])[0]; // the last press wins
    }
    // Real seconds until the skates meet the coping, exact in the air and estimated on the way up, and the lip speed of a climb.
    function contact() {
      if (S.mode === 'air') return { in: airLeft(Math.min(flight.length - 1, airTick() + 1)), rise: 0 };
      const a = Math.abs(S.s), q = rampPoint(S.s), v = Math.abs(vc), left = v * v - 2 * G * (H - q.y - q.ny * legH());
      if (S.mode !== 'ground' || a <= FLAT || vc * S.s <= 0 || left <= 0) return { in: 9, rise: 0 };
      const rise = Math.sqrt(left), arc = Math.max(0, S_VERT - a);
      return { in: (arc * (R - legH()) / R + S_LIP - a - arc) / ((v + rise) / 2) / pace, rise };
    }
    // A lock is pending from the press on, once the contact is at most LIP_BUFFER away. From then on arrows belong to it.
    function stepPending(inp) {
      const c = contact(), k = c.in <= T.LIP_BUFFER + 1e-9 ? lockKey(inp, S.time + c.in, c.rise) : null;
      if (S.mode === 'air' && inp.legs && !prev.legs && c.in <= T.LIP_BUFFER + 1e-9) legsUsed = true; // too late for a leg trick
      S.lip.pending = k === 'legs' ? 'slide' : k || null;
      if (!k) ahead = [];
    }
    function startLip(k, inp, v, fromAir) {
      const L = S.lip, w = S.wall, tap = !inp[k], ago = S.time - keyAt[k];
      startMix(); endPivot(); setCue(null); flipAt = sideAt = -9; live.yaw = live.pitch = 0;
      armed.legs = armed.grind = armed.plant = missed = false; legsUsed = inp.legs; holder = tap ? null : k; carry = 0; bank = v;
      if (!onVisit) { onVisit = true; hops = 0; paid = []; before = lastVisit; }
      const early = k === 'plant' ? [] : ahead;
      changeAt = -9; queue = []; ahead = []; L.pending = null;
      L.fakie = face === -w; L.fromAir = fromAir; L.t = L.progress = 0; L.variants = []; L.hand = null;
      faceIn = face; S.fakie = L.fakie;
      S.s = w * S_LIP; vc = 0; S.u = 0; hv = 0; S.load = 1; S.lean = S.pumpWindow = 0; pass = null; knees = false; popFloor = 0;
      S.tricks = []; S.pending = 0;
      // along the coping: with the drift or the carve, else (or without room) toward the middle
      const lean = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
      const dir = Math.abs(S.vz) > 0.3 ? sgn(S.vz) : lean || -sgn(S.z);
      L.dir = RIDE_W - dir * S.z < 1.5 ? -dir : dir;
      lipPerfekt = ago <= T.LOCK_PERFEKT + 1e-9;
      if (k === 'plant') {
        S.vz = 0; L.kind = 'plant'; L.hand = { x: w * RAMP.COPING_X, y: H, z: S.z };
        lipTime = tap ? T.HANDPLANT_T : T.INVERT_MAX;
        setTrick(tap ? 'handplant' : 'invert');
      } else if (tap) toStall(k);
      else {
        L.kind = 'grind'; S.grind.active = true; S.grind.length = 0; tickAt = 0.5; stat.grinds++;
        S.vz = L.dir * Math.max(Math.abs(S.vz), flow ? T.GRIND_PUSH : T.GRIND_PUSH_PURE);
        const pick = ARROWS[k][early.shift()];
        setTrick(pick ? pick(BASE[k]) : BASE[k]);
        if (early.length) { queue = early; changeAt = S.time; }
      }
      S.mode = L.kind === 'grind' ? 'grind' : 'lip';
      emit('lipStart', { kind: L.kind, trick: L.trick, name: L.name, fakie: L.fakie, fromAir, perfect: lipPerfekt });
      if (L.kind === 'grind') emit('grindStart', {});
      else early.forEach(lipArrow); // the turn out of a rock
    }
    const BASE = { grind: 'fifty', legs: 'fsslide' }; // the trucks and the plates
    let holder = null;          // letter that rules the running grind or slide
    function toStall(k) {
      const L = S.lip;
      L.kind = 'stall'; S.mode = 'lip'; S.vz = 0; S.grind.active = false; S.grind.length = 0;
      lipTime = T.STALL_T; lipPerfekt = S.time - L.t - keyAt[k] <= T.STALL_PERFEKT + 1e-9;
      setTrick(k === 'legs' ? 'fsstall' : L.fromAir ? 'toestall' : 'rock');
    }
    // instead: the new trick takes the place of the current one (a tap turned out not to be a hold, a rock became a Rock n' Roll)
    function setTrick(id, instead) {
      const L = S.lip, t = TRICKS[id], fresh = !L.variants.includes(id);
      if (instead) { L.variants.pop(); S.tricks.pop(); }
      if (fresh) { L.variants.push(id); S.tricks.push({ id, name: (L.fakie ? 'Fakie ' : '') + t.name, points: L.kind === 'grind' || paid.includes(id) ? 0 : t.points }); }
      const grindGreen = flow ? T.GRIND_GREEN : T.GRIND_GREEN_PURE, invertGreen = flow ? T.INVERT_GREEN : T.INVERT_GREEN_PURE;
      L.hop = L.kind === 'grind' && hops < T.HOP_V.length;
      L.trick = id; L.name = (L.fakie ? 'Fakie ' : '') + t.name; L.inGreen = false;
      L.green = L.kind === 'grind' ? grindGreen.slice() : id === 'invert' ? invertGreen.map(v => v / T.INVERT_MAX) : null;
      return fresh;
    }
    function variant(id, instead) {
      const L = S.lip, bonus = setTrick(id, instead) && L.kind === 'grind' && !paid.includes(id) ? T.SWITCH : 0;
      S.tricks.find(t => t.id === id).points += bonus;
      emit('lipVariant', { trick: id, name: L.name, bonus, perfect: lipPerfekt });
    }
    const ARROWS = { // versions on the coping
      grind: { up: on => on === 'axle' || on === 'fiveo' ? 'fiveo' : 'axle', down: () => 'soul' },
      legs: { left: () => 'fsslide', right: () => 'bsslide', up: () => 'backslide', down: () => 'fastslide' }
    };
    const plates = () => TRICKS[S.lip.trick].family === 'slide';
    // Trucks or plates: the letter pressed last among those held. Releasing it goes back to the other one.
    function stepHolder(inp) {
      if (S.lip.kind !== 'grind') return;
      const next = inp.grind && inp.legs ? keyAt.legs > keyAt.grind ? 'legs' : 'grind' : inp.legs ? 'legs' : inp.grind ? 'grind' : null;
      if (next) holder = next;
      if ((holder === 'legs') !== plates() && S.time - changeAt >= T.SWITCH_GAP - 1e-9) { variant(BASE[holder]); changeAt = S.time; }
    }
    // Arrows on the coping: versions of the grind or slide, the turn out of a rock, the Death Drop.
    function lipArrow(key) {
      const L = S.lip, on = L.trick;
      if (L.kind === 'grind') {
        if (S.time - changeAt < T.SWITCH_GAP - 1e-9 && queue.length < 2) queue.push(key);
        else if (S.time - changeAt >= T.SWITCH_GAP - 1e-9) {
          const pick = ARROWS[holder][key], id = pick ? pick(on) : on;
          if (id !== on) { variant(id); changeAt = S.time; taught.arrows = 3; }
        }
      } else if (on === 'rock' && (key === 'left' || key === 'right')) {
        variant('rocknroll', true); lipTime = Math.max(lipTime, L.t + 0.25);
      } else if (on === 'invert' && key === 'up' && !L.inGreen) missed = true; // one try per Invert, so hammering the key earns nothing
      else if (on === 'invert' && key === 'up' && !missed) {
        S.tricks[0].points += T.INVERT_RATE * L.t; variant('deathdrop'); L.t = L.progress = 0; lipTime = T.DROP_T;
      }
    }
    function stepLip(inp, dt) {
      const L = S.lip, g = S.grind;
      const released = L.kind === 'plant' ? !inp.plant && prev.plant : L.kind === 'grind' && !inp.grind && !inp.legs && (prev.grind || prev.legs);
      L.t += RT; S.load += (1 - S.load) * 0.2;
      stepLeg(1, G, dt); // straight legs at the exit, as after an open air
      if (released && L.t <= T.TAP && L.variants.length === 1) { // a tap after all
        if (L.kind === 'grind') {
          emit('grindEnd', { length: 0, points: 0 });
          L.variants = []; S.tricks = []; L.progress = L.t / T.STALL_T;
          toStall(holder);
          emit('lipVariant', { trick: L.trick, name: L.name, bonus: 0, perfect: lipPerfekt });
        } else if (L.trick === 'invert') { lipTime = T.HANDPLANT_T; variant('handplant', true); }
      }
      if (L.kind === 'grind') {
        const go = L.t > T.LOCK_HOLD ? dt : 0;
        if (queue.length && S.time - changeAt >= T.SWITCH_GAP - 1e-9) lipArrow(queue.shift());
        const mu = T.GRIND_MU * G * TRICKS[L.trick].mu, sp = Math.abs(S.vz), stop = T.GRIND_STOP;
        const room = Math.max(0, RIDE_W - L.dir * S.z), rest = Math.min(room, Math.max(0, sp * sp - stop * stop) / (2 * mu));
        const ds = Math.min(rest, sp * go);
        L.progress = rest - ds < 0.004 ? 1 : L.progress + (1 - L.progress) * ds / rest; // share of the predicted travel, steady over variant changes
        S.z += L.dir * ds; S.vz = L.dir * Math.max(stop, sp - mu * go); g.length += ds;
        if (!paid.includes(L.trick)) S.tricks.find(t => t.id === L.trick).points += TRICKS[L.trick].points * ds;
        if (g.length >= tickAt) { emit('grindTick', { length: g.length }); tickAt += 0.5; }
      } else L.progress = Math.min(1, L.progress + (1 - L.progress) * RT / Math.max(RT, lipTime - L.t + RT));
      L.inGreen = !!L.green && L.progress >= L.green[0] && L.progress <= L.green[1];
      const invert = L.trick === 'invert', extra = invert ? T.INVERT_RATE * L.t : 0;
      S.pending = Math.round(S.tricks.reduce((a, t) => a + t.points, extra));

      if (L.kind === 'grind') {
        if (L.hop && inp.crouch && !prev.crouch) endLip('hop');
        else if (released) endLip(L.inGreen ? 'perfekt' : L.progress < L.green[0] ? 'early' : flow ? 'auto' : 'sketchy');
        else if (L.progress >= 1) endLip(flow ? 'auto' : 'sketchy');
      } else if (invert) {
        if (released) endLip(L.inGreen ? 'perfekt' : L.progress < L.green[0] ? 'early' : 'sketchy');
        else if (L.t >= T.INVERT_MAX) bail('lip', 0.55, bank * slide.keep);
      } else if (L.progress >= 1 - 1e-9) endLip('auto');
    }
    function clearLip() {
      const L = S.lip;
      L.kind = L.trick = L.green = L.hand = null; L.name = ''; L.t = L.progress = 0; L.inGreen = L.hop = false; L.variants = [];
      S.grind.active = false;
    }
    function endLip(exit) {
      const L = S.lip, w = S.wall, kind = L.kind, green = L.inGreen, length = kind === 'grind' ? S.grind.length : 0, sketchy = exit === 'sketchy';
      if (L.trick === 'invert') {
        const t = S.tricks[0];
        t.points = exit === 'early' ? t.points * L.progress / L.green[0] : t.points + T.INVERT_RATE * L.t; // an Invert let go too soon pays its share
      }
      const sum = S.tricks.reduce((a, t) => a + t.points * (before.includes(t.id) ? 0.5 : 1), 0);
      const mult = S.mult, points = Math.round(sum * (1 + (L.fakie ? 0.25 : 0) + (lipPerfekt ? 0.25 : 0)) * (sketchy ? 0.6 : 1) * mult);
      S.score += points; S.pending = 0;
      const end = { kind, trick: L.trick, name: L.name, names: S.tricks.map(t => t.name), points, mult, length, exit, fakie: L.fakie, perfect: lipPerfekt };
      const first = !paid.length; // a new lock after a hop raises nothing and clears no repeats
      lastVisit = paid = paid.concat(L.variants.filter(id => !paid.includes(id)));
      if (first) { lastKey = null; lastGrabOnly = false; }
      // a fast exit returns no more than a clean landing from the same speed would, so grinding is no way to gain height
      const whole = kind !== 'grind' || exit === 'perfekt' || (exit === 'hop' && green);
      const share = sketchy ? T.KEEP_SKETCHY : whole && exit !== 'early' ? T.KEEP_GREEN : T.KEEP_EARLY;
      const keep = share / T.KEEP_GREEN * Math.min(T.KEEP_GREEN, T.RET_BEST - (flow ? hardLoss(bank * bank / (2 * G)) : 0));
      const back = Math.max(1.2, bank * keep);
      if (kind === 'grind') { S.vz *= 0.4; taught.grind = 3; } else if (kind === 'plant') taught.plant = 3;
      startMix(0.22); clearLip();
      S.s = w * S_LIP; hv = 0; pass = null; knees = flow;
      face = end.trick === 'rock' ? w : -w; // a Rock to Fakie rolls away backwards, everything else forwards
      if (sketchy) { S.line = 0; setMult(S.mult - 0.5); S.hype = Math.max(0, S.hype - 0.08); }
      else if (first && exit !== 'early' && (kind !== 'grind' || length >= 1)) {
        S.line++; stat.longestLine = Math.max(stat.longestLine, S.line);
        setMult(S.mult + 0.5); S.hype = Math.min(1, S.hype + 0.1);
      }
      emit('lipEnd', end);
      if (kind === 'grind') emit('grindEnd', { length, points });
      if (exit === 'hop') {
        const v = T.HOP_V[hops++];
        face = w; launch(v, back); // chest to the deck like any other takeoff
        emit('takeoff', { wall: w, speed: v, predictedApex: S.apex, pop: null, bonus: 0, hop: true });
      } else { S.mode = 'ground'; vc = S.u = 0; S.fakie = face === w; resolved = true;
        roll = { t: 0, x: 0, energy: T.REPAY * 0.5 * back * back, push: end.trick === 'deathdrop' ? T.DROP_PUSH : 0 };
      }
      setCue(plan(w * S_LIP, -w * (roll ? 1e-9 : back)), false);
    }

    // ---- bail ---------------------------------------------------------------
    function bail(reason, impact, speed) {
      startMix(0.35); setCue(null); spent = false; clearLip(); S.lip.pending = null; lastVisit = []; onVisit = false; carry = 0;
      S.mode = 'bail'; S.bail.t = 0; S.bail.kind = reason;
      S.s = S.wall * S_LIP; vc = -S.wall * speed; S.u = vc; face = -S.wall; S.fakie = false;
      S.yawRate = S.pitchRate = 0; S.tuck = 0; dropGrip(); S.pending = 0; S.pumpWindow = 0;
      hv = -1.5; pass = roll = null; lastKey = null; lastGrabOnly = false;
      S.line = 0; S.hype *= 0.35; stat.bails++; shaken = true; upAt = Infinity;
      emit('bail', { reason, impact });
      setMult(1);
      if (S.phase === 'run') {
        if (S.timeLeft !== null) tickClock(1);
        if (S.lives !== null) { S.lives = Math.max(0, S.lives - 1); if (!S.lives) S.phase = 'ending'; }
      }
      if (S.phase === 'ending') resolved = true; // a bail with the clock at zero, or the last one of three, is the last trick
    }
    function stepBail(inp, dt) {
      S.bail.t += RT;
      stepGround(inp, dt, true);
      if (S.bail.t >= slide.t) {
        startMix();
        S.mode = 'ground'; pass = null;
        if (Math.abs(vc) > 0.1) face = sgn(vc);
        S.fakie = false; upAt = S.time;
        emit('recover', {});
      }
    }

    // ---- clock, coach, end --------------------------------------------------
    function tickClock(d) {
      const before = S.timeLeft; S.timeLeft = Math.max(0, before - d);
      let hit = 0;
      for (const m of [10, 5, 4, 3, 2, 1]) if (before > m && S.timeLeft <= m && S.timeLeft > 0) hit = m;
      if (hit) emit('time', { left: hit });
      if (S.timeLeft <= 0) { S.phase = 'ending'; emit('lastTrick', {}); }
    }
    function setCoach(id) {
      if (id && (taught[id] >= 3 || (shown[id] >= 3 && !(S.coach && S.coach.id === id)))) id = null;
      if ((S.coach && S.coach.id) === id || (!id && !S.coach)) return;
      if (id in shown) shown[id]++;
      S.coach = id ? { id, text: COACH[id] } : null;
      if (id) emit('coach', { id, text: COACH[id] });
    }
    let crouchSeen = false;
    function stepCoach() {
      if (S.mode === 'air') { setCoach(S.apex > 0.5 ? taught.spin < 3 ? 'spin' : 'tuck' : null); return; }
      if (S.mode === 'ground' && rescue) { setCoach(rescue); return; }
      if (S.mode === 'grind') { setCoach('arrows'); return; }
      if (S.mode !== 'ground' || Math.abs(vc) < 0.5) { setCoach(null); return; }
      const a = Math.abs(S.s), outward = vc * S.s > 0;
      if (a <= FLAT) {
        if (!crouchSeen && outward && S.leg < 0.35) { crouchSeen = true; taught.crouch++; }
        setCoach('crouch');
        return;
      }
      if (!outward) crouchSeen = false;
      const tip = outward && lips >= 2 ? taught.grind < 3 ? 'grind' : 'plant' : null; // on the way to the coping
      if (a >= S_VERT) { setCoach(outward ? tip : 'crouch'); return; }
      // look a reaction time ahead so the hint is not late
      const s2 = S.s + S.u * 0.18 * pace, y = rampPoint(s2).y - rampPoint(S.s).y;
      const v2 = Math.sqrt(Math.max(0, vc * vc - 2 * G * y));
      if (Math.max(windowAt(s2, v2), S.pumpWindow) > 0.3) setCoach('extend');
      else if (!outward || S.leg > 0.7 || (S.coach && S.coach.id !== 'extend')) setCoach(S.leg > 0.7 && rampPoint(S.s).y > 1 ? tip : null);
    }
    function finish() {
      if (S.phase === 'outro') { skipOutro(); return; }
      if (S.phase === 'done') return;
      freeze(); S.phase = 'done';
    }
    // The result is final here, also for the outro.
    function freeze() {
      S.coach = null; S.pending = 0;
      S.score = Math.round(S.score);
      const goldBlocked = modeId === 'ruhm' && S.score >= MEDALS.gold && !rotated; // gold needs a landed spin or flip
      const medal = modeId !== 'ruhm' ? null : S.score >= MEDALS.gold && rotated ? 'gold'
        : S.score >= MEDALS.silber ? 'silber' : S.score >= MEDALS.bronze ? 'bronze' : null;
      const newBestScore = S.score > (best.score || 0);
      S.result = {
        score: S.score, maxHeight: S.maxHeight, longestLine: stat.longestLine, airs: stat.airs,
        cleanLandings: stat.cleanLandings, bails: stat.bails, bestAir: Object.assign({}, stat.bestAir), medal, goldBlocked,
        newBestHeight: S.maxHeight > (best.height || 0), newBestScore
      };
      emit('finish', { result: S.result });
    }

    // ---- outro --------------------------------------------------------------
    // The run is over and the result frozen: an autopilot brings the skater to a stop at the centre of the flat, whatever the keys do.
    function lock() {
      freeze();
      S.phase = 'outro'; S.outro = { t: 0, stage: 'roll' };
      home = { bailed: S.mode === 'bail', ease: null, still: false };
      setCue(null); S.pumpWindow = 0; S.lip.pending = null; pass = null; knees = false;
      if (roll) roll.energy = roll.push = 0; // no speed to bring home
    }
    function skipOutro() {
      if (S.phase !== 'outro') return;
      S.phase = 'done'; S.alpha = 1; emit('outroEnd', {});
    }
    // From here to the centre in `time`: the cubic of a settling turn.
    function ease(time) { home.ease = { from: S.s, v: S.u, t: 0, T: time }; S.outro.stage = 'stop'; }
    function stepHome(dt) {
      const a = Math.abs(S.s), w = sgn(S.s), h = legH(), r = R - h, p = rampPoint(S.s), v = Math.abs(vc), inward = vc * w <= 0; // at rest on the coping counts as on the way down
      if (roll) { dropAcc(roll, S.s, v, dt); if (roll.x >= 1 || a <= FLAT) roll = null; } // only the clock of the drop-in
      const arc = a > FLAT && a < S_VERT, along = b => Math.min(b, FLAT) + clamp(b - FLAT, 0, S_VERT - FLAT) * r / R + Math.max(0, b - S_VERT); // way of the centre of mass
      const E = 0.5 * v * v + G * (p.y + p.ny * h - h), need = E / Math.max(0.01, along(a)); // the brake that stops at the centre
      const drag = inward && (S.outro.stage === 'stop' || (need >= T.HOME_BRAKE && need <= T.HOME_HARD));
      if (!home.ease) {
        const glide = Math.max(1.4, Math.sqrt(1.2 * a));
        if (a <= FLAT && drag) ease(2.4 * a / v); // linear would stop with a jerk
        else if (S.outro.stage === 'roll' && (E < T.HOME_LOW || (a <= FLAT && !inward && v <= T.HOME_TURN && a + 0.15 * v * glide < FLAT + 0.5))) ease(glide);
      }
      if (home.ease) {
        const e = home.ease, u = Math.min(1, (e.t += dt) / e.T);
        S.s = e.from * (1 - u * u * (3 - 2 * u)) + e.v * e.T * u * (1 - u) * (1 - u);
        S.u = (1 - u) * (e.v * (1 - 3 * u) - 6 * e.from / e.T * u);
        if (u >= 1 - 1e-9) { S.s = S.u = S.vz = 0; home.still = true; }
        vc = S.u * (inArc(Math.abs(S.s)) ? r / R : 1);
      } else {
        const top = S_VERT - T.HOME_TOP, th = (top - FLAT) / R;
        let f = 0;
        if (drag) { f = need; S.outro.stage = 'stop'; }
        else if (!inward) f = clamp((E - G * (R - r * Math.cos(th) - h)) / Math.max(0.05, along(top) - along(a)), 0, T.HOME_HARD);
        const was = vc;
        vc -= (G * p.ty + sgn(vc) * f) * dt;
        S.s = clamp(S.s + (was + vc) / 2 * (arc ? R / r : 1) * dt, -S_LIP, S_LIP);
        if (Math.abs(S.s) >= S_LIP && vc * w > 0) vc = 0; // never over the lip
        S.u = vc * (arc ? R / r : 1);
      }
      if (Math.abs(S.s) > FLAT) S.wall = sgn(S.s);
      if (Math.abs(vc) > 0.15) S.fakie = vc * face < 0;
    }
    function stepOutro() {
      const o = S.outro, bail = S.mode === 'bail', rt = RT;
      S.time += rt; o.t += rt;
      if (bail) S.bail.t += rt; else stepPivot();
      if (!home.still) stepHome(DT);
      if (home.still && bail) { startMix(); S.mode = 'ground'; S.fakie = false; emit('recover', {}); }
      legMax = T.LEG_G;
      const N = stepLeg(home.still ? 1 : bail ? 0.15 : o.stage === 'stop' ? 0.2 : 0.6, baseLoad(S.s, vc), DT);
      S.load += (N / G - S.load) * 0.35;
      S.lean -= S.lean * Math.min(1, DT * T.LEAN_W);
      S.vz *= Math.exp(-3 * DT); stepLateral(DT);
      S.hype = Math.max(0, S.hype - 0.012 * rt);
      setPace(); writePose(DT);
      if (o.stage !== 'pose' && home.still && o.t >= T.POSE_T - 1e-9) {
        o.stage = 'pose'; posed = o.t;
        emit('pose', { medal: S.result.medal, best: modeId === 'hoehe' ? S.result.newBestHeight : S.result.newBestScore, bailed: home.bailed });
      } else if (o.stage === 'pose' && o.t - posed >= T.POSE_HOLD - 1e-9) skipOutro();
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
        const tilt = -S.wall * 0.18;
        nx = Math.sin(tilt); ny = Math.cos(tilt); fx = fy = 0; fz = S.lip.dir * (S.lip.fakie ? -1 : 1); heading = 0;
      } else if (S.mode === 'lip') {
        // Stalls stand on the coping, plants swing upside down over the hand. The half turn to the exit facing runs along.
        const L = S.lip, plant = L.kind === 'plant', side = S.wall * faceIn, out = L.trick === 'rock' ? S.wall : -S.wall;
        const phi = side * (plant ? 1.4 * smooth(L.t / 0.25) * (L.trick === 'invert' ? 1 : smooth((1 - L.progress) / 0.3)) : 0.18 - PI / 2);
        const f0x = p.tx * faceIn, f0y = p.ty * faceIn, a0 = p.nx * f0y - p.ny * f0x;
        const cp = Math.cos(phi), sp = Math.sin(phi), psi = faceIn === out ? 0 : PI * smooth(L.trick === 'invert' ? L.t / 0.4 : L.trick === 'deathdrop' ? 1 : L.progress);
        nx = p.nx * cp - f0x * sp; ny = p.ny * cp - f0y * sp;
        fx = (f0x * cp + p.nx * sp) * Math.cos(psi); fy = (f0y * cp + p.ny * sp) * Math.cos(psi); fz = a0 * Math.sin(psi); heading = 0;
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
      S.lip.exit = roll && { t: roll.t, x: roll.x };
    }

    // ---- fixed tick ---------------------------------------------------------
    function dropIn() {
      S.mode = 'ground'; S.wall = S.s < 0 ? -1 : 1; S.s = S.wall * S_LIP;
      vc = -S.wall * T.DROP_V; S.u = vc; hv = 0; face = -S.wall; S.fakie = false; pass = roll = null; restT = 0;
      emit('dropin', {});
    }
    // The one place that decides what a fresh arrow press means. Each press is used once and keeps its meaning while it is held.
    function arrow(key, inp) {
      const side = key === 'left' ? 1 : key === 'right' ? -1 : 0, air = S.mode === 'air';
      if (S.mode === 'grind' || S.mode === 'lip') lipArrow(key);
      else if (S.lip.pending) { if (ahead.length < 2) ahead.push(key); }
      else if (inp.grind || inp.plant || S.mode === 'bail') return; // reserved for the coping
      else if (side) {
        if (inp.left && inp.right && !prev.left && !prev.right) return;
        live.yaw = side;
        if (air) hold(yawTurn, side); else turnNow(-side);
      } else if (air && (inp.grab || (inp.legs && !legsUsed))) { // a version of the held letter
        stepGrip(inp);
        setGrip(grip === 'legs' ? key === 'up' ? 'straightleg' : 'zen' : key === 'up' ? 'liukang' : 'method');
      } else if (!inp.grab && !inp.legs) {
        const dir = key === 'up' ? 1 : -1;
        if (S.time - flipAt <= T.LIP_WINDOW && dir !== flipDir) clashAt = S.time;
        flipAt = S.time; flipDir = live.pitch = dir;
        if (!air || (inp.up && inp.down)) return;
        if (S.apex >= T.FLIP_MIN_APEX) hold(pitchTurn, dir);
        else { live.pitch = 0; emit('flipBlocked', { need: T.FLIP_MIN_APEX }); }
      }
    }
    // Remember the pose: the renderer blends from it to the current one by state.alpha.
    function keepPose() {
      const q = S.prev;
      for (const k of ['pos', 'n', 'fwd', 'com']) Object.assign(q[k], S[k]);
      q.yaw = S.yaw; q.pitch = S.pitch;
    }
    function tick(inp) {
      const pressed = inp.crouch && !prev.crouch, rt = RT;
      let moved = false; // set down elsewhere, nothing to blend
      keepPose();
      if (S.phase === 'outro') { stepOutro(); return; }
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
      for (const k in keyAt) if (inp[k] && !prev[k]) { keyAt[k] = S.time; armed[k] = true; }
      if (!inp.legs) legsUsed = false; else if (S.mode === 'grind' || S.mode === 'lip') legsUsed = true;
      stepHolder(inp); stepPending(inp);
      if (S.mode === 'ground') stepPivot();
      for (const k of ['left', 'right', 'up', 'down']) if (inp[k] && !prev[k]) arrow(k, inp);
      const taken = S.mode !== 'air' && (inp.grind || inp.plant); // an arrow held through a coping key has to be pressed again
      if (taken || !(live.yaw > 0 ? inp.left : inp.right)) live.yaw = 0;
      if (taken || !(live.pitch > 0 ? inp.up : inp.down)) live.pitch = 0;
      if (inp.up && inp.down) clashAt = S.time;
      S.hype = Math.max(0, S.hype - 0.012 * RT);

      if (S.mode === 'ground') stepGround(inp, DT, false);
      else if (S.mode === 'air') stepAir(inp, DT);
      else if (S.mode === 'grind' || S.mode === 'lip') stepLip(inp, DT);
      else stepBail(inp, DT);

      // Standing still on the flat there is nothing to pump against: climb back up and drop in again.
      if (S.mode === 'ground' && Math.abs(S.s) < FLAT && Math.abs(vc) < 0.4) {
        restT += RT;
        if (restT > 0.8 && pressed && S.phase === 'run') { S.z = S.vz = 0; S.s = S_LIP; S.leg = 1; mix = 0; dropIn(); moved = true; }
      } else restT = 0;

      stepCoach();
      setPace();
      writePose(DT); writeSpin();
      if (moved) keepPose();
      prev = inp;
      if (!scoreRec && best.score > 0 && S.score > best.score) { scoreRec = true; emit('record', { kind: 'score', value: S.score }); }
      if (S.phase === 'ending') {
        // The last trick is the one in progress or the next one. A rider who does not leave the ground within END_T is brought
        // home, but not on the way up to an air.
        endT += rt;
        const rolling = S.mode === 'bail' || (S.mode === 'ground' && contact().rise < T.MIN_AIR_V);
        if (resolved || (endT >= T.END_T - 1e-9 && rolling)) lock();
      }
      resolved = false;
    }

    writePose(DT); keepPose();
    return {
      state: S,
      step(dt, input) {
        if (S.phase === 'done' || !(dt > 0)) return;
        const i = input || {};
        const inp = { crouch: !!i.crouch, left: !!i.left, right: !!i.right, up: !!i.up, down: !!i.down,
          grab: !!i.grab, legs: !!i.legs, grind: !!i.grind, plant: !!i.plant, brake: !!i.brake };
        acc += Math.min(dt, 0.1);
        while (acc >= RT - 1e-9 && S.phase !== 'done') { acc -= RT; tick(inp); }
        S.alpha = S.phase === 'done' ? 1 : clamp(acc / RT, 0, 1);
      },
      drainEvents() { const e = events; events = []; return e; },
      finish,
      skipOutro,
      // Test-only access: place the rider on the ramp, read the CoM energy per unit mass.
      _place(s, v, leg) {
        S.phase = 'run'; S.mode = 'ground'; S.s = s; vc = v; hv = 0; pass = roll = null;
        if (leg !== undefined) S.leg = leg;
        face = sgn(v); S.fakie = false; S.wall = sgn(s); writePose(DT); keepPose();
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
