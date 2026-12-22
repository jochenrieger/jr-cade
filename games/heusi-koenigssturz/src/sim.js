/* Heusi Königssturz – fixed-step simulation.
   Pure state machine: no DOM, no audio, no rendering. Runs in the page and in Node (tests/sim.test.cjs).
   Units: metres, seconds, radians. The rider lives in the plane of the ramp's cross-section:
   signed arc length s and tangent speed u on the ramp, x / y / vx / vy in the air.
   See docs/PHYSICS.md for the contract. */
(function (root) {
  'use strict';

  const DT = 1 / 120, TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---- Ramp: the 4.5 m vert of the original session ---------------------------------------------
  const R = 4, FLAT = 3, VERT = 0.5, H = R + VERT, WALL = FLAT + R, L = FLAT + R * Math.PI / 2 + VERT;
  /** Point and tangent at signed arc length s (tangent points towards growing s). */
  function ramp(s) {
    const side = Math.sign(s) || 1, d = Math.abs(s);
    if (d <= FLAT) return { x: s, y: 0, tx: 1, ty: 0 };
    if (d <= L - VERT) { const a = (d - FLAT) / R; return { x: side * (FLAT + R * Math.sin(a)), y: R * (1 - Math.cos(a)), tx: Math.cos(a), ty: side * Math.sin(a) }; }
    return { x: side * WALL, y: R + d - (L - VERT), tx: 0, ty: side };
  }
  /** Height of the riding surface under a point in the air. The walls end at the coping. */
  function surfaceY(x) {
    const d = Math.abs(x);
    if (d <= FLAT) return 0;
    if (d >= WALL - 0.05) return H;
    return R - Math.sqrt(R * R - (d - FLAT) * (d - FLAT));
  }

  // ---- Tuning -----------------------------------------------------------------------------------
  const G = 14, HANG_V = 3, HANG_G = 0.6;       // gravity, and the comic hang time around the apex
  const V_MIN = 6.2, V_MAX = 15.5;              // launch speed: what the legs always manage / the ceiling
  // Each launch moves the speed a share k towards the target v of its grade.
  const POP = {
    perfekt: { v: V_MAX, k: 0.46, win: 0.115 },
    gut: { v: 12, k: 0.36, win: 0.26 },
    keiner: { v: 7, k: 0.25 },
  };
  const LATE = 0.09;                            // letting go this long after the coping still counts
  const LEAN = 4.4, STEER = 27, VX_MAX = 9;     // jump towards the middle, air steering
  const DIVE_V = 10, DIVE_A = 75, DIVE_MAX = 25; // Arschbombe
  const T_FLIP = 0.56, T_SPIN = 0.46, T_KICK = 0.34;
  const BAIL_FLIP = 0.2, BAIL_SPIN = 0.27, BAIL_KICK = 0.12, SKETCHY = 0.02; // unfinished share at touchdown
  const KNAPP = 0.24;                           // a trick finished this shortly before touchdown pays extra
  const GRACE = 0.14;                           // a trick still protects this long after it ended
  const COMBO_MAX = 10, RUN_TIME = 90, FRENZY = 8;
  const koTime = level => Math.max(6, 16 - level);   // seconds a knockout adds to the clock
  const PLANT = { buffer: 0.3, min: 0.3, green: 0.95, max: 1.5, rate: 700 };
  const SUPER = { time: 1.1, speed: 23 };
  const SLIP = { vx: 7.5, vy: 6, time: 0.55 };  // thrown off after a touch without a trick; each one in a flight lifts less, blocks longer
  const KING_R = 1.9, RIDER_R = 0.75, RIDER_C = 0.95; // collision radii, rider centre above the board
  const BAIL_TIME = 1.25;

  const PTS = { backflip: 400, frontflip: 450, spin: 300, kick: 200, grab: 150, grabRate: 320, metre: 45, ram: 500, item: 50, gold: 250, wave: 500, dose: 250, shot: 200, slam: 250 };
  const GRABS = ['Indy', 'Method', 'Tailgrab', 'Superman', 'Stalefish', 'Nosegrab'];
  const KING_HP = [3, 5, 7, 9, 12];
  const kingHp = level => level <= KING_HP.length ? KING_HP[level - 1] : KING_HP[KING_HP.length - 1] + 2 * (level - KING_HP.length);

  // ---- Session ---------------------------------------------------------------------------------
  function mulberry(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const noInput = () => ({ pump: false, left: false, right: false, up: false, down: false, kick: false, grab: false, spin: false, super: false });

  function create(opts) {
    const o = Object.assign({ mode: 'run', seed: 1, king: true }, opts);
    const S = {
      mode: o.mode, seed: o.seed, rnd: mulberry(o.seed), clock: 0, time: RUN_TIME, ending: false, endT: 0, ended: false,
      score: 0, combo: 0, frenzy: 0, level: 1, kos: 0, events: [], prev: noInput(),
      items: [], shots: [], wave: { n: 0, left: 0, size: 0, t: 0, wait: 0.6 }, last: { tricks: [] }, grabNo: 0,
      stats: { airs: 0, landed: 0, bails: 0, rams: 0, perfekt: 0, bestStreak: 0, bestAir: 0, bestPot: 0, bestCombo: 0, items: 0, slams: 0, biggest: '' },
      king: null, p: null,
    };
    const q = ramp(-L + 0.05);
    S.p = {
      mode: 'ramp', s: -L + 0.05, u: 0.5, x: q.x, y: q.y, vx: 0, vy: 0, side: -1, crouch: false, held: 0,
      pop: null, late: 0, streak: 0, meter: 0, launchV: 0, flight: 0, apex: 0, pot: 0, tricks: [], names: {},
      flipA: 0, flipT: 0, flips: 0, spinA: 0, spinT: 0, spins: 0, kick: 0, kicks: 0, grab: 0, grabType: '', grabs: 0, grabOn: false,
      dive: false, superT: 0, superQ: false, doneAt: -9, activeAt: -9, rams: 0, chain: 0, ramCd: 0, slip: 0, slips: 0, load: 0, hurt: 0,
      plantT: 0, plantReq: -9, bailT: 0, bailSpin: 0, reason: '', landT: 9, landGrade: '',
    };
    if (o.king) S.king = spawnKing(1);
    return S;
  }
  function spawnKing(level) {
    const hp = kingHp(level);
    return { level, hp, max: hp, helm: level % 3 === 0 ? 2 : 0, state: 'enter', t: 0, x: 0, y: H + 12, vx: 0, vy: 0, hurt: 9, laugh: 9, spitT: 4, charge: 0, R: KING_R };
  }
  const emit = (S, type, data) => { S.events.push(Object.assign({ type }, data)); };

  /** A trick is running (or ended a moment ago): seeds bounce off. */
  function active(S) { return S.clock - S.p.activeAt <= GRACE; }
  /** The next touch hurts the king: a trick is running or finished since the last hit. */
  function armed(S) { return S.p.mode === 'air' && (S.p.load > 0 || active(S)); }
  function busyTricks(p) {
    return (p.flipA !== p.flipT ? 1 : 0) + (p.spinA !== p.spinT ? 1 : 0) + (p.kick > 0 ? 1 : 0) + (p.grabOn ? 1 : 0) + (p.dive ? 1 : 0) + (p.superT > 0 ? 2 : 0);
  }
  /** Seconds until touchdown if the rider stops steering now. */
  function airLeft(S) {
    const p = S.p; if (p.mode !== 'air') return 0;
    let x = p.x, y = p.y, vy = p.vy, t = 0; const h = 1 / 60;
    while (t < 5) { vy -= G * (Math.abs(vy) < HANG_V ? HANG_G : 1) * h; y += vy * h; x = clamp(x + p.vx * h, -WALL + 0.02, WALL - 0.02); t += h; if (vy < 0 && y <= surfaceY(x)) break; }
    return t;
  }
  /** Seconds a running trick still needs. */
  function trickLeft(p) {
    return Math.max(Math.abs(p.flipT - p.flipA) / TAU * T_FLIP, Math.abs(p.spinT - p.spinA) / TAU * T_SPIN, p.kick);
  }
  /** Seconds until the coping on the way up, Infinity otherwise. */
  function toLip(p) { return p.mode === 'ramp' && p.u * p.s > 0 && Math.abs(p.s) > FLAT ? (L - Math.abs(p.s)) / Math.max(0.5, Math.abs(p.u)) : Infinity; }

  function gain(S, pts, meter) {
    const p = S.p;
    if (p.mode === 'air' || p.mode === 'plant') p.pot += pts; else S.score += Math.round(pts * Math.max(1, S.combo) * (S.frenzy > 0 ? 2 : 1));
    charge(S, meter || 0);
  }
  function charge(S, m) { const p = S.p, was = p.meter; p.meter = clamp(p.meter + m, 0, 100); if (was < 100 && p.meter >= 100) emit(S, 'full'); }

  // ---- Pumping and leaving the ramp ------------------------------------------------------------
  function gradeAt(t) { return t <= POP.perfekt.win ? 'perfekt' : t <= POP.gut.win ? 'gut' : 'frueh'; }
  function launchSpeed(v, grade) { const g = POP[grade] || POP.keiner; return clamp(lerp(v, Math.max(g.v, grade === 'perfekt' ? v : 0), g.k), V_MIN, V_MAX + 1.5); }

  function launch(S, inp) {
    const p = S.p, side = Math.sign(p.s), v = Math.abs(p.u);
    const grade = p.pop || 'keiner';
    p.mode = 'air'; p.side = side; p.x = side * (WALL - 0.02); p.y = H; p.launchV = v; p.vy = launchSpeed(v, grade);
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    p.vx = dir === -side ? dir * LEAN : 0;
    p.late = p.crouch ? LATE : 0; p.flight = 0; p.apex = 0; p.pot = 0; p.tricks = []; p.names = {};
    p.flipA = p.flipT = p.spinA = p.spinT = 0; p.flips = p.spins = p.kicks = p.grabs = 0; p.kick = 0; p.grab = 0; p.grabOn = false;
    p.dive = false; p.superT = 0; p.rams = 0; p.chain = 0; p.doneAt = -9; p.activeAt = -9; p.hurt = 0; p.load = 0; p.slip = p.slips = 0;
    S.stats.airs++;
    if (!p.late) settlePop(S, grade);
    emit(S, 'launch', { grade, v: p.vy, side });
  }
  function settlePop(S, grade) {
    const p = S.p; p.pop = null; p.late = 0;
    if (grade === 'perfekt') { p.streak++; S.stats.perfekt++; S.stats.bestStreak = Math.max(S.stats.bestStreak, p.streak); charge(S, 3); }
    else if (grade !== 'gut') p.streak = 0;
    emit(S, 'pop', { grade, streak: p.streak, x: p.x, y: p.y });
  }
  function stepRamp(S, inp, hit) {
    const p = S.p, q = ramp(p.s), dir = Math.sign(p.u) || -Math.sign(p.s) || 1, up = p.u * p.s > 0;
    p.crouch = inp.pump; p.held = inp.pump ? p.held + DT : p.held;
    if (hit.pumpUp) {
      if (up && p.held > 0.1 && p.pop === null) { const g = gradeAt(toLip(p)); if (g === 'frueh') emit(S, 'early'); else p.pop = g; }
      p.held = 0;
    }
    if (hit.spin) p.plantReq = S.clock;
    if (hit.super && p.meter >= 100) { p.superQ = true; emit(S, 'superReady'); }
    let a = -G * q.ty - 0.004 * p.u;
    // The legs always carry the rider over the coping. Standing still is not an option.
    if (p.u * p.u - 2 * G * (H - q.y) < V_MIN * V_MIN && (up || Math.abs(p.s) < FLAT + 1.5)) a += dir * 16;
    if (inp.pump && q.y < 1.5) a += dir * 1.5;
    p.u += a * DT; p.s += p.u * DT;
    if (Math.abs(p.s) >= L) {
      if (p.u * p.s > 0) {
        p.s = Math.sign(p.s) * L;
        if (inp.spin && S.clock - p.plantReq <= PLANT.buffer) enterPlant(S); else launch(S, inp);
        return;
      }
      p.s = clamp(p.s, -L + 0.001, L - 0.001);
    }
    const q2 = ramp(p.s); p.x = q2.x; p.y = q2.y; p.vx = p.u * q2.tx; p.vy = p.u * q2.ty;
  }

  // ---- Handplant: hold D on the coping, let go in the green for the catapult ---------------------
  function enterPlant(S) {
    const p = S.p; p.side = Math.sign(p.s); p.mode = 'plant'; p.plantT = 0; p.launchV = Math.abs(p.u); p.x = p.side * WALL; p.y = H; p.pot = 0; p.tricks = []; p.names = {}; p.u = 0; p.vx = p.vy = 0;
    emit(S, 'plant', { side: p.side });
  }
  function stepPlant(S, inp) {
    const p = S.p; p.plantT += DT; p.pot += PLANT.rate * DT;
    if (p.plantT > PLANT.max) { bail(S, 'Zu lange gestanden!'); return; }
    if (!inp.spin && p.plantT >= PLANT.min) {
      const green = p.plantT >= PLANT.green, pot = p.pot, v = p.launchV;
      p.s = p.side * L; p.u = p.side * (green ? V_MAX : Math.max(V_MIN, v * 0.9)); p.pop = green ? 'perfekt' : 'gut';
      launch(S, inp); p.pot = pot; addTrick(S, 'Handplant', green ? 900 : 300);
      emit(S, 'catapult', { green });
    }
  }

  // ---- Air -------------------------------------------------------------------------------------
  function addTrick(S, name, pts) {
    const p = S.p, n = p.names[name] = (p.names[name] || 0) + 1;
    const stale = S.last.tricks.includes(name) && name !== 'Handplant' ? 0.6 : 1;
    const worth = Math.round(pts * (1 + Math.min(n - 1, 4) * 0.5) * stale);
    p.pot += worth; p.load++; if (n === 1) p.tricks.push(name);
    emit(S, 'trick', { name, n, pts: worth, stale: stale < 1 });
  }
  function trickNames(p) {
    const list = p.tricks.map(t => p.names[t] > 1 ? (p.names[t] === 2 ? 'Doppel-' : p.names[t] === 3 ? 'Dreifach-' : p.names[t] + '×') + t : t);
    if (p.names.Backflip && p.names['360er']) { const i = list.findIndex(t => t.endsWith('Backflip')); list.splice(i, 1, 'McTwist'); const j = list.findIndex(t => t.endsWith('360er')); list.splice(j, 1); }
    return list;
  }
  function stepTricks(S, inp, hit) {
    const p = S.p, free = p.superT <= 0 && p.hurt <= 0;
    const turn = (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
    // A held key only chains another rotation while there is air for it; a fresh press always goes.
    const room = T0 => airLeft(S) > T0 * 0.95;
    if (free && turn && p.flipA === p.flipT && (hit.turn || room(T_FLIP))) { p.flipT += turn * TAU; emit(S, 'start', { what: 'flip' }); }
    if (p.flipA !== p.flipT) {
      const d = Math.sign(p.flipT - p.flipA), next = p.flipA + d * TAU / T_FLIP * DT;
      if ((p.flipT - next) * d <= 0) { p.flipA = p.flipT; p.flips++; p.doneAt = S.clock; addTrick(S, d > 0 ? 'Backflip' : 'Frontflip', d > 0 ? PTS.backflip : PTS.frontflip); }
      else p.flipA = next;
    }
    if (free && inp.spin && p.spinA === p.spinT && (hit.spin || room(T_SPIN))) { p.spinT += p.side * TAU; emit(S, 'start', { what: 'spin' }); }
    if (p.spinA !== p.spinT) {
      const d = Math.sign(p.spinT - p.spinA), next = p.spinA + d * TAU / T_SPIN * DT;
      if ((p.spinT - next) * d <= 0) { p.spinA = p.spinT; p.spins++; p.doneAt = S.clock; addTrick(S, '360er', PTS.spin); } else p.spinA = next;
    }
    if (free && hit.kick && p.kick < T_KICK) { p.kick += T_KICK; emit(S, 'start', { what: 'kick' }); }
    if (p.kick > 0) {
      const before = Math.ceil(p.kick / T_KICK - 1e-6); p.kick = Math.max(0, p.kick - DT); if (p.kick < 1e-6) p.kick = 0;
      if (Math.ceil(p.kick / T_KICK - 1e-6) < before) { p.kicks++; p.doneAt = S.clock; addTrick(S, 'Kickflip', PTS.kick); }
    }
    if (free && inp.grab) {
      if (!p.grabOn) { p.grabOn = true; p.grab = 0; p.grabType = GRABS[S.grabNo++ % GRABS.length]; p.counted = false; emit(S, 'start', { what: 'grab', name: p.grabType }); }
      p.grab += DT;
      if (p.grab >= 0.12 && !p.counted) { p.counted = true; p.grabs++; addTrick(S, p.grabType, PTS.grab); }
      if (p.counted) p.pot += PTS.grabRate * DT;
    } else if (p.grabOn) { p.grabOn = false; p.doneAt = S.clock; }
    if (busyTricks(p)) p.activeAt = S.clock;
  }
  function stepAir(S, inp, hit) {
    const p = S.p; p.flight += DT; p.ramCd = Math.max(0, p.ramCd - DT); p.hurt = Math.max(0, p.hurt - DT);
    if (p.late > 0) {
      p.late -= DT;
      if (hit.pumpUp) { p.vy = Math.max(p.vy, launchSpeed(p.launchV, 'perfekt') - G * p.flight); settlePop(S, 'perfekt'); }
      else if (p.late <= 0) settlePop(S, p.pop || 'keiner');
    }
    p.crouch = inp.pump;
    const dir = p.slip > 0 ? 0 : (inp.right ? 1 : 0) - (inp.left ? 1 : 0); p.slip = Math.max(0, p.slip - DT);
    if (p.superT > 0) stepSuper(S);
    else {
      if (hit.pump && p.flight > 0.12 && !p.dive) { p.dive = true; p.vy = Math.min(p.vy, -DIVE_V); p.vx *= 0.6; emit(S, 'dive', { x: p.x, y: p.y }); }
      if (dir) p.vx = clamp(p.vx + dir * STEER * DT, -VX_MAX, VX_MAX); else p.vx *= Math.exp(-1.1 * DT);
      p.vy -= (p.dive ? DIVE_A : G * (Math.abs(p.vy) < HANG_V ? HANG_G : 1)) * DT;
      p.vy = Math.max(p.vy, -DIVE_MAX);
      if ((hit.super || (p.superQ && p.flight > 0.22)) && p.meter >= 100) {
        p.superT = SUPER.time; p.superQ = false; p.meter = 0; p.dive = false; p.grabOn = false; p.flipA = p.flipT; p.spinA = p.spinT; p.kick = 0;
        emit(S, 'super', { x: p.x, y: p.y });
      }
    }
    p.x += p.vx * DT; p.y += p.vy * DT;
    if (Math.abs(p.x) > WALL - 0.02) { p.x = Math.sign(p.x) * (WALL - 0.02); p.vx = 0; }
    p.apex = Math.max(p.apex, p.y - H);
    stepTricks(S, inp, hit);
    if (p.vy < 0 && p.y <= surfaceY(p.x)) land(S);
  }
  /** Königssturz: the rider turns into a comet that homes in on the king. */
  function stepSuper(S) {
    const p = S.p, K = S.king; p.superT = Math.max(0, p.superT - DT); p.activeAt = S.clock;
    const live = K && K.state === 'live', tx = live ? K.x : 0, ty = live ? K.y + (p.superT > SUPER.time - 0.3 ? 3 : 0) : H + 4;
    const dx = tx - p.x, dy = ty - (p.y + RIDER_C), d = Math.hypot(dx, dy) || 1, wind = clamp((SUPER.time - p.superT) / 0.3, 0.12, 1);
    p.vx = lerp(p.vx, dx / d * SUPER.speed * wind, 0.2); p.vy = lerp(p.vy, dy / d * SUPER.speed * wind, 0.2);
    if (p.superT <= 0 || (!live && d < 0.8)) { p.superT = 0; blast(S, p.x, p.y, 6, 0); p.vy = 9; p.vx *= 0.2; addTrick(S, 'Königssturz', 1500); }
  }
  /** Spray cans, the Königssturz and slams sweep up everything within r. */
  function blast(S, x, y, r, dmg) {
    emit(S, 'blast', { x, y, r });
    for (const it of S.items) if (it.live && Math.hypot(it.x - x, it.y - y) < r) { if (it.kind === 'dose') explode(S, it); else collect(S, it); }
    for (const sh of S.shots) if (sh.live && Math.hypot(sh.x - x, sh.y - y) < r) sh.live = false;
    const K = S.king; if (dmg && K && K.state === 'live' && Math.hypot(K.x - x, K.y - y) < r + K.R) hitKing(S, dmg, 'dose', Math.sign(K.x - x) * 4, 5);
  }

  function land(S) {
    const p = S.p, side = Math.sign(p.x) || p.side, d = Math.abs(p.x);
    const a = d >= WALL - 0.05 ? Math.PI / 2 : d <= FLAT ? 0 : Math.asin((d - FLAT) / R);
    const speed = Math.hypot(p.vx, p.vy), along = p.vx * side * Math.cos(a) + p.vy * Math.sin(a), normal = Math.abs(-p.vx * side * Math.sin(a) + p.vy * Math.cos(a));
    const flipRem = Math.abs(p.flipT - p.flipA) / TAU, spinRem = Math.abs(p.spinT - p.spinA) / TAU, dived = p.dive;
    p.s = a >= Math.PI / 2 ? side * (L - 0.002) : side * (FLAT * (a === 0 ? d / FLAT : 1) + R * a); p.side = side;
    const steep = a > 0.6;
    // Lip speed the landing leaves for the next wall; the ramp itself is almost free of losses.
    let lip = Math.max(V_MIN, steep ? p.launchV * 0.35 + speed * 0.62 : speed * 0.5);
    p.u = 0;
    const why = p.superT > 0 ? '' : flipRem > BAIL_FLIP ? 'Mitten im Salto!' : spinRem > BAIL_SPIN ? 'Mitten im Dreher!' : p.kick > BAIL_KICK ? 'Board noch im Flip!' : '';
    if (why) { p.vx = p.vy = 0; p.u = -side * Math.max(3, speed * 0.4) * (steep ? 1 : -Math.sign(along || -1)); bail(S, why); return; }
    const sketchy = flipRem > SKETCHY || spinRem > SKETCHY || p.kick > 0 || p.grabOn;
    if (p.flipA !== p.flipT) { p.flipA = p.flipT; addTrick(S, p.flipT > 0 ? 'Backflip' : 'Frontflip', 200); }
    if (p.spinA !== p.spinT) { p.spinA = p.spinT; addTrick(S, '360er', 150); }
    if (p.kick > 0) { p.kick = 0; addTrick(S, 'Kickflip', 100); }
    let hard = false;
    if (dived) {
      S.stats.slams++;
      if (steep) { lip = Math.min(V_MAX, Math.max(p.launchV, lip) + 1.8); emit(S, 'turbo', { x: p.x, y: p.y }); }
      else { lip = Math.max(lip, 9.5); p.pot += PTS.slam; emit(S, 'slam', { x: p.x, y: p.y }); blast(S, p.x, p.y, 5.2, 0); }
    } else if (!steep && normal > 13) { hard = true; p.pot *= 0.5; }
    const knapp = !sketchy && p.tricks.length > 0 && S.clock - p.doneAt < KNAPP;
    const height = Math.round(p.apex * PTS.metre), did = p.tricks.length > 0 || p.rams > 0;
    p.pot += height;
    if (did) S.combo = Math.min(COMBO_MAX, S.combo + 1);
    const names = trickNames(p), mult = Math.max(1, S.combo) * (S.frenzy > 0 ? 2 : 1) * (knapp ? 1.5 : 1) * (sketchy ? 0.6 : 1), pts = Math.round(p.pot * mult);
    S.score += pts; charge(S, Math.min(4, p.tricks.length) * 3);
    const st = S.stats; if (did) st.landed++; st.bestAir = Math.max(st.bestAir, p.apex); st.bestCombo = Math.max(st.bestCombo, S.combo);
    if (pts > st.bestPot) { st.bestPot = pts; st.biggest = names.join(' + ') || 'Air'; }
    if (did) S.last = { tricks: p.tricks.slice() };
    const grade = hard ? 'hart' : sketchy ? 'wacklig' : knapp ? 'knapp' : 'sauber';
    // Speed after touchdown is whatever carries the rider back up to `lip` at the coping.
    const q = ramp(p.s), goes = steep ? -side : (Math.sign(along) || -1) * side;
    p.u = goes * Math.sqrt(lip * lip + 2 * G * (H - q.y)); if (sketchy || hard) p.u *= 0.93;
    p.mode = 'ramp'; p.x = q.x; p.y = q.y; p.pop = null; p.held = 0; p.crouch = false; p.dive = false; p.grabOn = false; p.superT = 0; p.landT = 0; p.landGrade = grade;
    p.flipA = p.flipT = p.spinA = p.spinT = 0;
    emit(S, 'land', { grade, pts, pot: Math.round(p.pot), names, combo: S.combo, did, apex: p.apex, rams: p.rams, dived, x: p.x, y: p.y });
    p.pot = 0;
  }
  function bail(S, reason) {
    const p = S.p; const lost = Math.round(p.pot);
    if (p.mode === 'plant') { p.s = p.side * (L - 0.01); p.u = -p.side * 2; }
    p.mode = 'bail'; p.bailT = 0; p.bailSpin = 0; p.reason = reason; p.pot = 0; p.tricks = []; p.grabOn = false; p.dive = false; p.superT = 0; p.superQ = false; p.kick = 0;
    p.flipA = p.flipT = p.spinA = p.spinT = 0; p.pop = null; p.held = 0; S.combo = 0; p.streak = 0; S.stats.bails++;
    const q = ramp(p.s); p.x = q.x; p.y = q.y; if (S.king) S.king.laugh = 0;
    emit(S, 'bail', { reason, lost, x: p.x, y: p.y });
  }
  function stepBail(S) {
    const p = S.p, q = ramp(p.s); p.bailT += DT;
    p.u += (-G * q.ty) * DT; p.u *= Math.exp(-(Math.abs(p.s) < FLAT ? 3 : 0.6) * DT); p.s = clamp(p.s + p.u * DT, -L + 0.01, L - 0.01);
    p.bailSpin += p.u * DT * 1.4; const q2 = ramp(p.s); p.x = q2.x; p.y = q2.y; p.vx = p.u * q2.tx; p.vy = p.u * q2.ty;
    if (p.bailT >= BAIL_TIME) { p.mode = 'ramp'; p.landT = 9; p.landGrade = ''; if (Math.abs(p.u) < 3) p.u = (Math.sign(p.u) || -Math.sign(p.s) || 1) * 5; emit(S, 'up'); }
  }

  // ---- König Granat ----------------------------------------------------------------------------
  function hitKing(S, dmg, how, ix, iy) {
    const K = S.king, p = S.p; K.vx += ix; K.vy += iy;
    if (K.helm > 0) {
      if (dmg < 2) { K.hurt = 0; emit(S, 'klonk', { x: K.x, y: K.y }); return false; }
      K.helm = dmg >= 4 ? 0 : K.helm - 1; K.hurt = 0; emit(S, 'helm', { left: K.helm, x: K.x, y: K.y }); return true;
    }
    K.hp = Math.max(0, K.hp - dmg); K.hurt = 0; K.charge = 0;
    emit(S, 'ram', { dmg, how, hp: K.hp, max: K.max, x: K.x, y: K.y, px: p.x, py: p.y, chain: p.rams });
    if (K.hp === 0) {
      K.state = 'burst'; K.t = 0; S.kos++; S.frenzy = FRENZY; if (S.mode === 'run') S.time += koTime(K.level);
      S.items = S.items.filter(i => i.kind !== 'dose'); S.shots = []; S.wave.left = 0; S.wave.wait = FRENZY + 1.4;
      for (let i = 0; i < 30; i++) { const a = S.rnd() * TAU, v = 3 + S.rnd() * 8; S.items.push({ kind: 'kern', x: K.x + Math.cos(a), y: K.y + Math.sin(a), vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v + 4, t: 0, live: true, wave: 0, i }); }
      gain(S, 2000 + 500 * K.level, 0); emit(S, 'ko', { level: K.level, x: K.x, y: K.y, time: koTime(K.level) });
    }
    return true;
  }
  function stepKing(S) {
    const K = S.king, p = S.p; if (!K) return;
    K.t += DT; K.hurt += DT; K.laugh += DT;
    if (K.state === 'burst') { if (S.frenzy <= 0) { S.level = K.level + 1; S.king = spawnKing(S.level); emit(S, 'enter', { level: S.level, helm: S.king.helm }); } return; }
    const sway = K.level % 3 === 2 || K.level > 3, rx = sway ? Math.sin(K.t * 0.95) * 2.7 : Math.sin(K.t * 0.6) * 0.5;
    const ry = H + 2.9 + Math.min(K.level - 1, 3) * 0.35 + Math.sin(K.t * 1.3) * 0.2;
    K.vx += ((rx - K.x) * 13 - K.vx * 2.6) * DT; K.vy += ((ry - K.y) * 16 - K.vy * 3.4) * DT;
    K.x = clamp(K.x + K.vx * DT, -4.2, 4.2); K.y = Math.max(H + 1.6, K.y + K.vy * DT);
    if (K.state === 'enter') { if (K.t > 1.3) K.state = 'live'; return; }
    if (K.level >= 2 && !S.ending) {
      K.spitT -= DT;
      if (K.spitT <= 0.75 && !K.charge) { K.charge = 1; emit(S, 'charge', { x: K.x, y: K.y }); }
      if (K.spitT <= 0) {
        K.spitT = Math.max(3.2, 6 - K.level * 0.4); K.charge = 0;
        const n = Math.min(3, 1 + Math.floor(K.level / 3)), aim = Math.atan2(p.y + RIDER_C - K.y, p.x - K.x);
        for (let i = 0; i < n; i++) { const a = aim + (i - (n - 1) / 2) * 0.32; S.shots.push({ x: K.x + Math.cos(a) * K.R, y: K.y + Math.sin(a) * K.R, vx: Math.cos(a) * 8, vy: Math.sin(a) * 8, t: 0, live: true, back: false }); }
        emit(S, 'spit', { x: K.x, y: K.y, n });
      }
    }
    if (p.mode !== 'air' || p.ramCd > 0) return;
    const dx = p.x - K.x, dy = p.y + RIDER_C - K.y, d = Math.hypot(dx, dy) || 1;
    if (d > K.R + RIDER_R) return;
    p.ramCd = 0.28;
    const nx = dx / d, ny = dy / d, on = armed(S), was = { dive: p.dive, sup: p.superT > 0 }, v = Math.hypot(p.vx, p.vy);
    if (was.sup) { p.superT = 0; p.rams++; p.vx = (p.x >= 0 ? 1 : -1) * 5; p.vy = 12; gain(S, 1500, 0); addTrick(S, 'Königssturz', 1000); emit(S, 'sturz', { x: K.x, y: K.y }); blast(S, K.x, K.y, 6, 0); hitKing(S, 4, 'super', -nx * 9, -6); return; }
    // Without a trick he only shrugs the rider off: thrown clear, no steering until past him.
    if (!on) {
      if (p.slip > 0) return;
      const away = Math.abs(nx) > 0.15 ? Math.sign(nx) : -p.side; p.slips++; p.vx = away * SLIP.vx; p.vy = (ny > 0.45 ? SLIP.vy : Math.max(1.5, p.vy * 0.4)) / p.slips; p.slip = SLIP.time * p.slips; p.dive = false;
      K.vx -= away * 3; if (p.rams === 0) { K.laugh = 0; emit(S, 'boing', { x: p.x, y: p.y + RIDER_C, nx, ny }); } return;
    }
    const top = ny > 0.45;
    // Off his head it goes up again, off his sides back towards the wall the rider came from.
    p.vx = nx * Math.max(6, v * 0.55); p.vy = top ? (was.dive ? 13.5 : 10) : Math.max(6, p.vy * 0.4);
    p.dive = false; p.slip = p.slips = 0; p.rams++; S.stats.rams++;
    const dmg = was.dive || p.load + busyTricks(p) >= 2 ? 2 : 1; p.load = 0;
    gain(S, PTS.ram * dmg * p.rams, 5); hitKing(S, dmg, was.dive ? 'dive' : 'ram', -nx * 6 * dmg, -ny * 5 * dmg);
  }
  function stepShots(S) {
    const p = S.p, K = S.king;
    for (const s of S.shots) {
      if (!s.live) continue; s.t += DT;
      if (s.back && K && K.state === 'live') {
        const dx = K.x - s.x, dy = K.y - s.y, d = Math.hypot(dx, dy) || 1; s.vx = dx / d * 19; s.vy = dy / d * 19;
        if (d < K.R) { s.live = false; hitKing(S, 1, 'kern', dx / d * 5, dy / d * 5); continue; }
      }
      s.x += s.vx * DT; s.y += s.vy * DT;
      if (s.t > 4 || (!s.back && s.y < surfaceY(s.x) - 0.1)) { s.live = false; emit(S, 'fizz', { x: s.x, y: s.y }); continue; }
      if (!s.back && p.mode !== 'bail' && !(p.mode === 'ramp' && p.crouch) && Math.hypot(p.x - s.x, p.y + RIDER_C - s.y) < RIDER_R + 0.35) {
        if (p.mode === 'air' && active(S)) { s.back = true; s.t = 0; gain(S, PTS.shot, 4); emit(S, 'reflect', { x: s.x, y: s.y }); }
        else if (armed(S)) { s.live = false; emit(S, 'fizz', { x: s.x, y: s.y }); }
        else { s.live = false; p.pot *= 0.5; S.combo = Math.max(0, S.combo - 2); p.hurt = 0.35; if (K) K.laugh = 0; emit(S, 'hurt', { x: s.x, y: s.y }); }
      }
    }
    if (S.shots.length && S.shots.every(s => !s.live)) S.shots.length = 0;
  }

  // ---- Granatäpfel, spray cans, falling seeds -------------------------------------------------------
  function collect(S, it) {
    const p = S.p; it.live = false; p.chain++; S.stats.items++;
    gain(S, it.kind === 'gold' ? PTS.gold : PTS.item, it.kind === 'gold' ? 20 : 0.8);
    emit(S, 'collect', { kind: it.kind, x: it.x, y: it.y, chain: p.chain });
    if (it.wave && it.wave === S.wave.n && --S.wave.left === 0) { gain(S, PTS.wave, 4); if (S.mode === 'run' && !S.ending) S.time += 2; S.wave.wait = 0.7; emit(S, 'wave', { x: it.x, y: it.y }); }
  }
  function explode(S, it) {
    const p = S.p; it.live = false; gain(S, PTS.dose, 3); emit(S, 'dose', { x: it.x, y: it.y });
    blast(S, it.x, it.y, 3.4, 2);
  }
  function stepItems(S) {
    const p = S.p, cx = p.x, cy = p.y + RIDER_C, magnet = S.frenzy > 0 ? 3.4 : 0;
    for (const it of S.items) {
      if (!it.live) continue; it.t += DT;
      const dx = cx - it.x, dy = cy - it.y, d = Math.hypot(dx, dy);
      if (it.kind === 'kern') {
        it.vy -= G * 0.55 * DT; it.x += it.vx * DT; it.y += it.vy * DT;
        if (Math.abs(it.x) > WALL - 0.3) { it.x = Math.sign(it.x) * (WALL - 0.3); it.vx *= -0.7; }
        const floor = (Math.abs(it.x) >= WALL - 0.3 ? 0 : surfaceY(it.x)) + 0.35; if (it.y < floor) { it.y = floor; it.vy = Math.abs(it.vy) * 0.72 + 1.2; it.vx = it.vx * 0.9 - Math.sign(it.x) * 0.6; }
        if (it.t > FRENZY + 1) { it.live = false; continue; }
        if (it.t < 0.45) continue;
      }
      if (magnet && d < magnet && p.mode !== 'bail') { const pull = 26 * DT / Math.max(d, 0.3); it.x += dx * pull * 0.5; it.y += dy * pull * 0.5; }
      if (d < 1.05 && p.mode !== 'bail') {
        if (it.kind === 'dose') { if (p.mode === 'air') { p.vy = Math.max(p.vy, 0) * 0.3 + 11; p.dive = false; explode(S, it); } }
        else collect(S, it);
      }
    }
    if (S.items.length > 60 || (S.items.length && S.items.every(i => !i.live))) S.items = S.items.filter(i => i.live);
    const w = S.wave; w.t += DT;
    if (w.left > 0 && w.t > 16) { for (const it of S.items) if (it.wave === w.n) it.live = false; w.left = 0; w.wait = 0.3; emit(S, 'gone'); }
    if (w.left <= 0) { w.wait -= DT; if (w.wait <= 0) spawnWave(S); }
  }
  const PATTERNS = ['turm', 'pfeil', 'kranz', 'bogen', 'rille'];
  function pattern(S, name, side, reach) {
    const pts = [], K = S.king, ky = K ? H + 2.9 + Math.min(K.level - 1, 3) * 0.35 : H + 3;
    if (name === 'turm') { const n = clamp(Math.floor(reach / 0.95), 3, 7); for (let i = 0; i < n; i++) pts.push([side * 6.35, H + 1.3 + i * 0.95]); }
    if (name === 'pfeil') for (let i = 0; i < 4; i++) { const t = i / 3; pts.push([side * lerp(6.2, 2.9, t), H + 1.2 + Math.sin(t * Math.PI * 0.6) * 1.9]); }
    if (name === 'kranz') for (let i = 0; i < 9; i++) { const a = Math.PI * (-0.12 + 1.24 * i / 8); pts.push([Math.cos(a) * 3.5, ky + Math.sin(a) * 3.1]); }
    if (name === 'bogen') { const top = clamp(reach, 2.4, 6.6); for (let i = 0; i < 9; i++) { const t = -1 + i / 4; pts.push([t * 5.9, Math.max(H + 1.1 + top * (1 - t * t), 0)]); } }
    if (name === 'rille') for (let i = 0; i < 7; i++) { const q = ramp(-6.6 + i * 2.2); pts.push([q.x - q.ty * 0.95, q.y + q.tx * 0.95]); }
    return pts;
  }
  function spawnWave(S) {
    const w = S.wave, p = S.p, reach = clamp(Math.max(p.launchV, V_MIN + 1.5) ** 2 / (2 * G) * 1.15, 2, 7.5);
    w.n++; w.t = 0;
    const side = p.mode === 'ramp' && Math.abs(p.u) > 1 ? Math.sign(p.u) : -p.side;
    const name = w.n <= 3 ? ['turm', 'pfeil', 'turm'][w.n - 1] : PATTERNS.filter(n => n !== w.name && (n !== 'bogen' || reach > 3))[Math.floor(S.rnd() * (PATTERNS.length - 1 - (reach > 3 || w.name === 'bogen' ? 0 : 1)))] || 'pfeil';
    w.name = name;
    let pts = pattern(S, name, side, reach); if (name === 'pfeil' && S.rnd() > 0.4) pts = pts.concat(pattern(S, name, -side, reach));
    const gold = w.n > 1 && S.rnd() < 0.45 ? pts.length - 1 : -1;
    pts.forEach((q, i) => S.items.push({ kind: i === gold ? 'gold' : 'granat', x: q[0], y: q[1], vx: 0, vy: 0, t: -i * 0.05, live: true, wave: w.n, i }));
    w.size = w.left = pts.length;
    if (S.level >= 2 && S.rnd() < 0.55) S.items.push({ kind: 'dose', x: (S.rnd() < 0.5 ? -1 : 1) * (4.6 + S.rnd()), y: H + 1.7 + S.rnd() * 1.5, vx: 0, vy: 0, t: 0, live: true, wave: 0, i: 0 });
    emit(S, 'spawn', { name, side });
  }

  // ---- One tick --------------------------------------------------------------------------------
  function step(S, inp) {
    if (S.ended) return;
    const was = S.prev, hit = { pump: inp.pump && !was.pump, pumpUp: !inp.pump && was.pump, kick: inp.kick && !was.kick, spin: inp.spin && !was.spin, turn: (inp.up && !was.up) || (inp.down && !was.down), super: inp.super && !was.super };
    S.prev = Object.assign({}, inp); S.clock += DT; S.p.landT += DT;
    if (S.frenzy > 0) { S.frenzy = Math.max(0, S.frenzy - DT); if (S.frenzy === 0) emit(S, 'calm'); }
    if (S.mode === 'run') {
      const before = S.time; S.time = Math.max(0, S.time - DT);
      if (before > 10 && S.time <= 10) emit(S, 'hurry');
      if (S.time === 0 && !S.ending) { S.ending = true; emit(S, 'last'); }
      // A knockout during the last air buys time again: the run simply goes on.
      if (S.ending && S.time > 0) { S.ending = false; S.endT = 0; }
      if (S.ending) { S.endT += DT; if ((S.p.mode === 'ramp' && S.p.y < 2.5) || S.endT > 7) { S.ended = true; emit(S, 'end'); return; } }
    }
    const m = S.p.mode;
    if (m === 'ramp') stepRamp(S, inp, hit); else if (m === 'air') stepAir(S, inp, hit); else if (m === 'plant') stepPlant(S, inp); else stepBail(S);
    stepKing(S); stepShots(S); stepItems(S);
  }

  // ---- Pilot: rides the title screen and the tests ---------------------------------------------
  /** Fills inp for the next tick. skill 0..1 sets timing and greed. */
  function pilot(S, inp, mem, skill) {
    const p = S.p; for (const k in inp) inp[k] = false;
    if (p.mode === 'ramp') {
      if (mem.mode !== 'ramp') { mem.mode = 'ramp'; mem.lead = skill > S.rnd() ? 0.05 : 0.2; mem.plan = S.rnd(); }
      inp.pump = p.u * p.s <= 0 || toLip(p) > mem.lead; const K = S.king;
      if (K && K.state === 'live' && toLip(p) < 0.2 && p.launchV > 7.5) inp[p.s > 0 ? 'left' : 'right'] = mem.plan < 0.85;
      return inp;
    }
    if (p.mode === 'air') {
      if (mem.mode !== 'air') { mem.mode = 'air'; mem.rams = 0; }
      const left = airLeft(S), K = S.king, spare = left - trickLeft(p), kd = K && K.state === 'live' ? Math.hypot(p.x - K.x, p.y + RIDER_C - K.y) : 99;
      if (p.meter >= 100 && p.flight > 0.3) inp.super = true;
      let home = p.x >= 0 ? 6.9 : -6.9;
      if (kd < 90 && mem.plan < 0.85 && p.rams < 1 && p.vy > -5) home = K.x;
      else if (p.vy < 2 && Math.abs(p.x) < 2 && p.vx) home = Math.sign(p.vx) * 6.9;
      const want = clamp((home - p.x) * 3, -VX_MAX, VX_MAX); if (p.vx < want - 0.8) inp.right = true; if (p.vx > want + 0.8) inp.left = true;
      const greed = lerp(0.35, 0.12, skill);
      if (spare > T_FLIP + greed) inp[mem.plan < 0.5 ? 'up' : 'down'] = true;
      else if (spare > T_SPIN + greed) inp.spin = mem.plan > 0.25;
      else if (spare > T_KICK + greed) inp.kick = !S.prev.kick;
      inp.grab = spare > greed + 0.1 && (kd < 4.5 || mem.plan > 0.55);
    } else mem.mode = p.mode;
    return inp;
  }

  const api = {
    DT, R, FLAT, VERT, H, WALL, L, V_MIN, V_MAX, POP, PTS, PLANT, SUPER, KING_R, RIDER_C, RUN_TIME, koTime, BAIL_TIME, T_KICK, GRABS,
    ramp, surfaceY, create, step, noInput, active, armed, busyTricks, airLeft, trickLeft, toLip, trickNames, pilot, spawnWave, spawnKing, kingHp, clamp, lerp,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SturzSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
