/* Heusi Flow – fixed-step simulation.
   Pure state machine: no DOM, no audio, no rendering. Runs in the page and in Node (tests/sim.test.cjs).
   Units: metres, seconds, radians. The rider lives in the plane of the ramp's cross-section:
   signed arc length s and tangent speed u on the ramp, x / y / vx / vy in the air, z along the coping.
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

  const G = 9.81, V_MIN = 4.6, V_MAX = 10, RUN_TIME = 90, BAIL_TIME = 1.25;
  // Legs: height of the centre of mass standing and crouched, seconds for a full stroke, the load in m/s² they
  // can still push against (fading over the last `soft`), the share of an automatic stroke and of a mistimed crouch.
  const LEGS = { up: 0.95, down: 0.45, tDown: 0.18, tUp: 0.2, limit: 74, soft: 50, auto: 0.9, duck: 0.35, drag: 0.0014, land: 0.93 };
  const PUMP = { perfekt: 0.93, gut: 0.6, late: 0.86, slack: 0.055 };
  const COPING = { buffer: 0.28, perfekt: 0.12, end: 0.5, green: 0.68, grace: 0.16, count: 0.16, swap: 0.2, drop: 0.3, stall: 0.46, pops: 3 };
  // Along the coping: the rideable strip, what ↑ and ↓ steer, the slow drift without them, and how much of it an air keeps.
  const LANE = { from: -4.1, to: 3.5, steer: 2.7, grip: 10, drift: 0.75, turn: 0.7, air: 1.3, room: 1.7, held: 0.3 };
  // The board the crowd holds up: a clean trick or a grind through its strip pays more, then it moves on.
  const SPOT = { half: 1.05, pays: 1.5, z: [1.2, -2.7, 2.5, -0.7, -3.2, 0.6, 2.8, -1.8] };
  const HEIGHT = { from: 1.8, pays: 0.35 };   // every metre above an easy air adds to the whole combination
  const REPEAT = [1, 1, 0.85, 0.7, 0.55];   // share of the points for the same tricks again, first time free

  const GRINDS = {
    '50-50': { pts: 200, drag: 3.2 }, Boardslide: { pts: 260, drag: 4.1 }, '5-0': { pts: 300, drag: 3.5 },
    Nosegrind: { pts: 340, drag: 3.7 }, Smith: { pts: 380, drag: 3.9 },
  };
  const GRABS = { Indy: 150, Method: 150, Tailgrab: 150, Airwalk: 240, 'Rocket Air': 260 };
  const PLANT = { drop: 0.26, buffer: 0.24, min: 0.3, green: 0.8, max: 1.35 };
  const T_FLIP = 0.76, T_SPIN = 0.58, T_KICK = 0.4, T_MC = 1.3, PAIR = 0.15;
  const RANKS = [
    { name: 'Rookie', moves: 1, count: 1 },
    { name: 'Local', moves: 2, count: 1 },
    { name: 'Amateur', moves: 2, count: 3 },
    { name: 'Pro', moves: 3, count: 3 },
    { name: 'Legende' },
  ];
  const noInput = () => ({ pump: false, left: false, right: false, up: false, down: false, kick: false, grab: false, spin: false, grind: false });
  const emit = (S, type, data) => S.events.push({ type, ...data });

  function resetTricks(p) {
    Object.assign(p, { pot: 0, tricks: [], names: {}, flipA: 0, flipT: 0, spinA: 0, spinT: 0,
      kick: 0, grab: 0, grabType: '', grabOn: false, doneAt: -9, mcT: 0,
      vz: 0, vz0: 0, dirZ: 1, room: 0, move: '', moveT: 0, grindT: 0, grindK: 0, over: 0, pops: 0, slip: false, dry: false, spot: false });
  }
  function create({ mode = 'run' } = {}) {
    const p = {
      mode: 'ramp', s: -L, u: 2, x: -WALL, y: H, z: -1.4, w: 0, lane: 1, mute: {}, vx: 0, vy: -2, side: -1,
      c: 0, crouch: false, auto: false, stroke: 0, work: 0, gained: 0, graded: false, clean: false, region: '', cue: null, streak: 0,
      launchV: 0, carry: 0, grindReq: -9, stallT: 0, flight: 0, apex: 0, plantT: 0, dropT: 0, plantReq: -9,
      bailT: 0, landT: 9, landGrade: '',
    };
    resetTricks(p);
    return {
      mode, clock: 0, time: RUN_TIME, ending: false, ended: false, p, events: [], prev: noInput(),
      score: 0, combo: 0, mult: 0, repeat: 0, spot: { side: 1, z: SPOT.z[0], n: 0 }, at: {}, rank: 0, progress: 0, last: [],
      stats: { airs: 0, landed: 0, bails: 0, perfekt: 0, bestAir: 0, bestPot: 0, bestCombo: 0, biggest: '', bestMix: 0, bestGrind: 0, grinds: 0, spots: 0 },
    };
  }
  function airLeft(S) {
    return S.p.mode === 'air' ? Math.max(0, 2 * S.p.launchV / G - S.p.flight) : 0;
  }
  function toLip(p) {
    if (p.mode !== 'ramp' || p.u * p.s <= 0 || Math.abs(p.s) <= FLAT) return Infinity;
    const exit = Math.sqrt(Math.max(0, p.u * p.u - 2 * G * (H - p.y)));
    return 2 * (L - Math.abs(p.s)) / (Math.abs(p.u) + exit);
  }
  function onSurface(p) {
    const q = ramp(p.s);
    p.x = q.x; p.y = q.y; p.vx = p.u * q.tx; p.vy = p.u * q.ty;
  }

  // ---- Pumping: the rider is a pendulum of variable length ---------------------------------------
  const legH = c => LEGS.up - c * (LEGS.up - LEGS.down);
  const curved = s => Math.abs(s) > FLAT && Math.abs(s) < L - VERT;
  /** One tick on the surface for r = { s, u, c, stroke }. Returns the speed won or lost by the legs. */
  function roll(r, crouch, share) {
    const c0 = r.c, sp = Math.abs(r.u), dir = Math.sign(r.u) || 1, q = ramp(r.s);
    r.c = crouch ? Math.min(1, c0 + DT / LEGS.tDown) : Math.max(0, c0 - DT / LEGS.tUp);
    let gain = 0;
    if (r.c !== c0 && curved(r.s)) {
      const arm = R - legH(r.c), part = Math.abs(legH(r.c) - legH(c0)) / arm;
      if (r.c > c0) gain = -sp * part * LEGS.duck;
      else {
        // One curve pays for one full stroke. The faster the ride, the harder the curve presses the rider down.
        const paid = Math.min(c0 - r.c, Math.max(0, 1 - r.stroke));
        const push = clamp((LEGS.limit - sp * sp / arm - G * q.tx) / LEGS.soft, 0, 1);
        r.stroke += paid;
        gain = sp * part * paid / (c0 - r.c) * push * share;
      }
    }
    // Gravity along the tangent, rolling drag and small steps through the bottom when the coping is out of reach.
    const short = r.u * r.u < V_MIN * V_MIN + 2 * G * (H - q.y);
    const a = -G * q.ty - 0.022 * r.u - LEGS.drag * r.u * sp + (q.y < 2 && short ? 6 * dir : 0);
    r.u += dir * gain;
    r.s = clamp(r.s + r.u * DT + a * DT * DT / 2, -L, L);
    r.u += a * DT;
    return gain;
  }
  /** Rides ahead through the next curve and tries every release: where to stand up, and what the best one is worth. */
  function planPump(s, u) {
    const r = { s, u, c: 1, stroke: 0 }, dir = Math.sign(u), tries = [];
    for (let i = 0; i < 480 && !curved(r.s); i++) roll(r, true, 1);
    const rising = r.s * dir > 0;
    for (let i = 0; i < 480 && curved(r.s) && r.u * dir > 0; i++) {
      if (i % 2 === 0) {
        const t = { ...r }; let work = 0;
        for (let j = 0; j < 30 && t.c > 0 && curved(t.s); j++) { const v = Math.abs(t.u); work += v * roll(t, false, 1); }
        tries.push({ s: r.s, v: Math.abs(r.u), work });
      }
      roll(r, true, 1);
    }
    if (!tries.length) return null;
    const best = tries.reduce((a, b) => b.work > a.work ? b : a), good = tries.filter(t => t.work >= best.work * PUMP.perfekt);
    const late = tries.find(t => (t.s - best.s) * dir > 0 && t.work < best.work * PUMP.late) || tries.at(-1);
    const pad = PUMP.slack * best.v, first = Math.min(good[0].s * dir, best.s * dir - pad), last = Math.max(good.at(-1).s * dir, best.s * dir + pad);
    return { dir, rising, from: first * dir, to: last * dir, ideal: best.s, late: Math.max(late.s * dir, last) * dir, best: best.work };
  }
  function regionOf(p) {
    const up = p.u * p.s > 0;
    return Math.abs(p.s) <= FLAT ? 'flat' : curved(p.s) ? (up ? 'up' : 'down') : up ? 'lip' : 'top';
  }
  const inZone = p => !!p.cue && (p.s - p.cue.from) * p.cue.dir >= 0 && (p.cue.to - p.s) * p.cue.dir >= 0;
  function gradePump(S) {
    const p = S.p;
    if (p.graded || !p.cue || p.stroke < 0.25 || p.work <= 0) return;
    p.graded = true;
    const k = p.work / p.cue.best, grade = p.auto ? 'auto' : p.clean || k >= PUMP.perfekt ? 'perfekt' : k >= PUMP.gut ? 'gut' : 'schwach';
    p.streak = grade === 'perfekt' ? p.streak + 1 : 0;
    if (p.streak) S.stats.perfekt++;
    p.clean = false;
    emit(S, 'pump', { grade, gain: p.gained, rising: p.cue.rising, streak: p.streak, x: p.x, y: p.y, z: p.z });
  }

  /** Carving: ↑ away from the viewer, ↓ towards the viewer. Without a key the rider drifts and turns at the ends. */
  function carve(p, inp) {
    const want = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
    if (want) p.lane = want;
    if (p.z > LANE.to - LANE.turn) p.lane = -1; else if (p.z < LANE.from + LANE.turn) p.lane = 1;
    const aim = want && want === p.lane ? want * LANE.steer : want ? 0 : p.lane * LANE.drift;
    p.w += clamp(aim - p.w, -LANE.grip * DT, LANE.grip * DT);
    p.z = clamp(p.z + p.w * DT, LANE.from, LANE.to);
  }
  const roomTo = (p, dir) => dir > 0 ? LANE.to - p.z : p.z - LANE.from;
  /** Speed along the coping for an air of T seconds: part of the carve, never past the end of the ramp. */
  function drift(p, w, T) {
    p.dirZ = Math.sign(w) || p.lane;
    p.vz = Math.min(Math.abs(w), LANE.air, Math.max(0, roomTo(p, p.dirZ)) / T);
  }

  function stepRamp(S, inp, hit) {
    const p = S.p;
    const region = regionOf(p);
    if (region !== p.region) {
      gradePump(S);
      p.region = region;
      if (region === 'lip') p.cue = null;
      else p.cue = planPump(p.s, p.u);
      if (region !== 'lip') { p.stroke = p.work = p.gained = 0; p.graded = false; }
      if (region !== 'lip') p.auto = false;
    }
    // Space held all the way: past the good moment the rider stands up alone, with half the effect.
    if (!inp.pump) { if (p.auto && p.c > 0) p.auto = false; }
    else if (region === 'up' && p.cue && Math.abs(p.s) >= Math.abs(p.cue.late)) p.auto = true;
    if (S.wasDown && !inp.pump && p.c > 0.7) {
      p.clean = p.c > 0.9 && inZone(p);
      if (region === 'flat' && !p.clean) emit(S, 'early');
    }
    S.wasDown = inp.pump;
    const v = Math.abs(p.u), gain = roll(p, inp.pump && !p.auto, p.auto ? LEGS.auto : 1);
    p.crouch = p.c > 0.5;
    if (gain > 0) { p.work += v * gain; p.gained += gain; }
    if (p.c === 0 && p.stroke > 0.6) gradePump(S);
    carve(p, inp);
    if (hit.spin) p.plantReq = S.clock;
    onSurface(p);
    if (Math.abs(p.s) < L) return;

    gradePump(S);
    resetTricks(p);
    p.side = Math.sign(p.s); p.region = ''; p.cue = null; p.auto = false;
    p.carry = clamp(Math.abs(p.u), V_MIN, V_MAX) * LEGS.land;
    if (wantsCoping(S, inp)) return lockCoping(S, inp, true);
    if (inp.spin && S.clock - p.plantReq <= PLANT.buffer) {
      p.mode = 'plant'; p.plantT = p.dropT = 0; p.u = p.vy = 0;
      emit(S, 'plant');
      return;
    }
    p.mode = 'air'; p.flight = p.apex = 0;
    p.vy = p.launchV = clamp(Math.abs(p.u), V_MIN, V_MAX);
    drift(p, p.w, 2 * p.launchV / G);
    S.stats.airs++;
    emit(S, 'launch', { side: p.side, v: p.launchV });
  }

  // ---- On the coping --------------------------------------------------------------------------------
  const wantsCoping = (S, inp) => inp.grind || S.clock - S.p.grindReq <= COPING.buffer;
  /** Hold: grind. A tap that is over before the wheels arrive: a quick stall on the deck of the board. */
  function lockCoping(S, inp, below) {
    const p = S.p, v = below ? Math.abs(p.u) : p.launchV;
    p.s = p.side * L; p.u = 0; onSurface(p); p.y = H; p.vy = 0;
    p.grabOn = false; p.dropT = 0;
    if (below) p.apex = 0;
    if (!inp.grind) {
      p.mode = 'stall'; p.stallT = 0; p.vz = 0; p.move = below ? 'Rock to Fakie' : 'Disaster';
      emit(S, 'stall', { below, x: p.x, y: p.y, z: p.z });
      return;
    }
    const perfekt = S.clock - p.grindReq <= COPING.perfekt;
    p.mode = 'grind'; p.grindT = p.grindK = p.over = 0; p.move = ''; p.moveT = 0; p.fromZ = p.z;
    // The carve sets the direction and adds speed, unless the ramp ends there.
    const w = below ? p.w : p.dirZ * p.vz;
    p.dirZ = Math.sign(w) || p.lane;
    let push = 0.45 * Math.abs(w);
    if (roomTo(p, p.dirZ) < LANE.room) { p.dirZ *= -1; push = 0; }
    p.room = roomTo(p, p.dirZ);
    p.vz0 = p.vz = (2.4 + 0.22 * v + push) * (perfekt ? 1 : 0.86);
    // An arrow still held from carving picks no grind. It has to be pressed for the coping.
    for (const k of ['up', 'down']) p.mute[k] = below && inp[k] && S.clock - S.at[k] > LANE.held;
    if (perfekt) p.pot += 100;
    S.stats.grinds++;
    emit(S, 'grind', { below, grade: perfekt ? 'perfekt' : 'gut', x: p.x, y: p.y, z: p.z });
  }
  function stepGrind(S, inp, hit) {
    const p = S.p;
    if (p.dropT > 0) {
      p.dropT += DT;
      if (p.dropT >= COPING.drop) land(S, p.carry);
      return;
    }
    p.grindT += DT;
    for (const k in p.mute) if (!inp[k]) p.mute[k] = false;
    const want = inp.up && !p.mute.up ? '5-0' : inp.down && !p.mute.down ? 'Smith' : inp.left ? 'Boardslide' : inp.right ? 'Nosegrind' : p.move || '50-50';
    if (want !== p.move && (!p.move || p.moveT >= COPING.swap)) {
      if (p.move) p.vz = Math.max(COPING.end, p.vz - 0.25);
      p.move = want; p.moveT = 0;
      emit(S, 'start', { what: 'grind' });
    }
    const g = GRINDS[p.move], before = p.moveT;
    p.moveT += DT;
    if (p.moveT >= COPING.count) {
      if (before < COPING.count) addTrick(S, p.move, g.pts);
      if (!p.over) p.pot += 260 * DT;
    }
    p.vz = Math.max(0, p.vz - g.drag * DT);
    p.z = clamp(p.z + p.dirZ * p.vz * DT, LANE.from, LANE.to);
    if (atSpot(S)) p.spot = true;
    // It ends when the speed is gone or the coping is, whichever comes first.
    const way = Math.abs(p.z - p.fromZ);
    p.grindK = clamp(Math.max((p.vz0 - p.vz) / (p.vz0 - COPING.end), way / p.room), 0, 1);
    if (p.grindK >= 1) p.vz = Math.min(p.vz, COPING.end);
    S.stats.bestGrind = Math.max(S.stats.bestGrind, way);
    if (hit.pump && p.pops < COPING.pops && p.grindT >= COPING.count) return popOut(S);
    if (p.grindK >= 1) p.over += DT;
    if (!inp.grind && p.moveT >= COPING.count) {
      // An early exit keeps speed for the next wall, a green one pays the bonus and keeps the line rolling.
      const green = p.grindK >= COPING.green;
      if (green) p.pot += 250;
      p.carry *= green ? 0.94 : 0.92 - 0.2 * p.grindK;
      p.dropT = DT;
      emit(S, 'exit', { grade: green ? 'perfekt' : 'gut', grindM: way, x: p.x, y: p.y, z: p.z });
    } else if (p.over > COPING.grace) {
      // Both trucks on the coping simply run dry. On one truck or on the deck the balance goes with the speed.
      p.slip = p.move !== '50-50'; p.dry = true; p.carry *= 0.7; p.dropT = DT;
      emit(S, 'exit', { grade: p.slip ? 'wacklig' : 'leer', x: p.x, y: p.y, z: p.z });
    }
  }
  /** Ollie off the coping: another short air over the same wall, with the pot still open. */
  function popOut(S) {
    const p = S.p;
    p.mode = 'air'; p.flight = 0; p.dropT = 0;
    p.vy = p.launchV = 4.5 - 0.6 * p.pops++;
    p.carry *= 0.94; drift(p, p.dirZ * p.vz * 0.4, 2 * p.launchV / G);
    emit(S, 'popout', { x: p.x, y: p.y, z: p.z });
  }
  function stepStall(S) {
    const p = S.p, before = p.stallT;
    p.stallT += DT;
    if (before < 0.24 && p.stallT >= 0.24) addTrick(S, p.move, p.move === 'Disaster' ? 350 : 180);
    if (p.stallT >= COPING.stall) land(S, p.carry * 0.95);
  }

  function busyTricks(p) { return trickLeft(p) > 0 || p.grabOn; }
  function trickLeft(p) {
    if (p.mcT > 0) return Math.max(p.mcT, p.kick);
    return Math.max(Math.abs(p.flipT - p.flipA) / TAU * T_FLIP, Math.abs(p.spinT - p.spinA) / TAU * T_SPIN, p.kick);
  }
  function addTrick(S, name, pts) {
    const p = S.p, n = p.names[name] = (p.names[name] || 0) + 1;
    if (n === 1) p.tricks.push(name);
    p.pot += pts * (S.last.includes(name) ? 0.65 : 1) / n;
    p.doneAt = S.clock;
    emit(S, 'trick', { name, n: p.tricks.length });
  }
  function trickNames(p) {
    return p.tricks.map(t => p.names[t] > 1 ? p.names[t] + '× ' + t : t);
  }
  function stepTricks(S, inp, hit) {
    const p = S.p;
    // One body rotation at a time. The board may flip under a spin, but never through a hand.
    // While the coping key is down the arrows choose the grind.
    if (hit.grind && !p.mcT && p.flipA !== p.flipT && TAU - Math.abs(p.flipT - p.flipA) < TAU * PAIR / T_FLIP) {
      p.flipT -= Math.sign(p.flipT - p.flipA) * TAU; p.flipA = p.flipT;   // the arrow was meant for the grind
    }
    const arrows = !inp.grind, idle = p.flipA === p.flipT && p.spinA === p.spinT;
    const flipping = p.flipA !== p.flipT, spinning = p.spinA !== p.spinT;
    const early = p.mcT === 0 && ((flipping && p.flipT > p.flipA && TAU - (p.flipT - p.flipA) < TAU * PAIR / T_FLIP) ||
      (spinning && TAU - Math.abs(p.spinT - p.spinA) < TAU * PAIR / T_SPIN));
    if ((idle && hit.up && hit.spin && arrows) || (early && ((flipping && !spinning && hit.spin) || (spinning && !flipping && hit.up && arrows)))) {
      // Backflip and 360 pressed together: one inverted spin.
      if (!flipping) p.flipT += TAU;
      if (!spinning) p.spinT += p.side * TAU;
      p.mcT = T_MC;
      emit(S, 'start', { what: 'flip' });
    } else if (idle) {
      if (arrows && (hit.up || hit.down)) {
        p.flipT += (hit.up ? 1 : -1) * TAU;
        emit(S, 'start', { what: 'flip' });
      } else if (hit.spin) {
        p.spinT += p.side * TAU;
        emit(S, 'start', { what: 'spin' });
      }
    }
    if (p.mcT > 0) {
      const k = Math.min(1, DT / p.mcT);
      p.flipA += (p.flipT - p.flipA) * k; p.spinA += (p.spinT - p.spinA) * k;
      p.mcT -= DT;
      if (p.mcT < 1e-8) { p.mcT = 0; p.flipA = p.flipT; p.spinA = p.spinT; addTrick(S, 'McTwist', 900); }
    } else if (p.flipA !== p.flipT) {
      const d = Math.sign(p.flipT - p.flipA);
      p.flipA += d * TAU * DT / T_FLIP;
      if ((p.flipT - p.flipA) * d <= 1e-8) {
        p.flipA = p.flipT;
        addTrick(S, d > 0 ? 'Backflip' : 'Frontflip', d > 0 ? 400 : 450);
      }
    } else if (p.spinA !== p.spinT) {
      p.spinA += p.side * TAU * DT / T_SPIN;
      if ((p.spinT - p.spinA) * p.side <= 1e-8) {
        p.spinA = p.spinT;
        addTrick(S, '360er', 300);
      }
    }
    const grab = inp.grind ? '' : inp.grab && inp.left ? 'Airwalk' : inp.grab && inp.right ? 'Rocket Air' :
      inp.left ? 'Method' : inp.right ? 'Tailgrab' : inp.grab ? 'Indy' : '';
    if (p.grabOn && !grab) { p.grabOn = false; p.doneAt = S.clock; }
    if (hit.kick && !p.kick && !p.grabOn) {
      p.kick = T_KICK;
      emit(S, 'start', { what: 'kick' });
    }
    if (p.kick > 0) {
      p.kick -= DT;
      if (p.kick < 1e-8) { p.kick = 0; addTrick(S, 'Kickflip', 200); }
    } else if (grab) {
      if (!p.grabOn) {
        p.grabOn = true; p.grabType = grab; p.grab = 0;
        emit(S, 'start', { what: 'grab' });
      }
      const before = p.grab;
      if (before < 0.16) p.grabType = grab;   // time to bring the second key of a pair
      p.grab += DT;
      if (p.grab >= 0.16 && before < 0.16) addTrick(S, p.grabType, GRABS[p.grabType]);
      if (p.grab >= 0.16) p.pot += 240 * DT;
    }
  }

  // Grabs are one family and so is the coping: tapping through the holds cannot replace board or body control.
  const family = name => name in GRABS ? 'Grab' : name in GRINDS || name === 'Rock to Fakie' || name === 'Disaster' ? 'Coping' : name;
  function variety(p) {
    return new Set(p.tricks.map(family)).size;
  }
  const atSpot = S => S.p.side === S.spot.side && Math.abs(S.p.z - S.spot.z) <= SPOT.half;
  /** Something the last landing did not have raises the multiplier. One repeat is free, then it stands still and the
      same tricks pay less and less. */
  const isNew = S => S.p.tricks.some(t => !S.last.includes(t));
  const raises = S => !S.p.dry && (isNew(S) || !S.repeat);
  function payout(S, preview = false) {
    const p = S.p, mix = variety(p);
    const clean = mix && (preview || (!p.slip && !p.grabOn && trickLeft(p) < 1e-6));
    const fresh = isNew(S), share = fresh ? 1 : REPEAT[Math.min(REPEAT.length - 1, S.repeat + 1)];
    const factor = Math.max(1, clean ? Math.min(10, S.mult + (raises(S) ? 1 : 0)) : Math.floor(S.mult / 2));
    const spot = clean && (p.spot || atSpot(S)) ? SPOT.pays : 1;
    const high = 1 + HEIGHT.pays * Math.max(0, p.apex - HEIGHT.from);
    const base = p.pot + 40 * p.apex;
    return mix ? Math.round(base * high * (1 + (mix - 1) * 0.75) * factor * share * spot * (clean ? 1 : 0.5)) : 0;
  }
  function land(S, speed) {
    const p = S.p, st = S.stats, names = trickNames(p), mix = variety(p);
    const grindM = p.mode === 'grind' ? Math.abs(p.z - p.fromZ) : 0;
    p.s = p.side * L; p.u = -p.side * speed;
    onSurface(p);
    if (trickLeft(p) > 0.08) return bail(S);
    const grade = p.slip || p.grabOn || trickLeft(p) > 1e-6 ? 'wacklig' : 'sauber';
    const pts = payout(S), fresh = isNew(S);
    const clean = grade === 'sauber' && mix > 0, spot = clean && (p.spot || atSpot(S));
    S.combo = clean ? S.combo + 1 : 0;
    // A wobble costs half the multiplier, an empty air or a fall all of it.
    S.mult = clean ? Math.max(1, Math.min(10, S.mult + (raises(S) ? 1 : 0))) : mix ? Math.floor(S.mult / 2) : 0;
    S.repeat = mix && !fresh ? S.repeat + 1 : 0;
    S.score += pts;
    st.bestCombo = Math.max(st.bestCombo, S.combo);
    st.landed += Object.values(p.names).reduce((a, b) => a + b, 0);
    if (clean) st.bestMix = Math.max(st.bestMix, mix);
    if (pts > st.bestPot) { st.bestPot = pts; st.biggest = names.join(' + '); }
    const goal = RANKS[S.rank];
    if (goal.count) {
      if (!clean || mix < goal.moves) S.progress = 0;
      else if (!S.progress || fresh) S.progress++;   // the same tricks again neither count nor cost
      if (S.progress >= goal.count) {
        S.rank++; S.progress = 0;
        emit(S, 'promote', { rank: S.rank });
      }
    }
    S.last = p.tricks;
    if (spot) {
      const n = ++S.spot.n;
      S.stats.spots++;
      S.spot = { side: -S.spot.side, z: SPOT.z[n % SPOT.z.length], n };
    }
    p.w = p.dirZ * Math.min(p.vz, LANE.steer);
    if (p.vz > 0) p.lane = p.dirZ;
    p.mode = 'ramp'; p.landGrade = grade; p.landT = 0; p.region = ''; p.cue = null; p.auto = false; p.c = S.prev.pump ? 1 : 0; p.stroke = 0;
    if (grade === 'wacklig') { p.u *= 0.72; onSurface(p); }
    emit(S, 'land', { x: p.x, y: p.y, z: p.z, pts, mix, names, grade, grindM, combo: S.combo, mult: S.mult, repeat: S.repeat, spot, did: mix > 0 });
    resetTricks(p);
  }
  function stepAir(S, inp, hit) {
    const p = S.p;
    // The coping fixes x and s for the entire parabola. Input only changes the pose.
    p.flight += DT;
    p.vy = p.launchV - G * p.flight;
    p.y = H + (p.launchV + p.vy) * p.flight / 2;
    p.apex = Math.max(p.apex, p.y - H);
    S.stats.bestAir = Math.max(S.stats.bestAir, p.apex);
    stepTricks(S, inp, hit);
    p.z = clamp(p.z + p.dirZ * p.vz * DT, LANE.from, LANE.to);
    if (p.y > H) return;
    if (wantsCoping(S, inp) && trickLeft(p) < 1e-6) lockCoping(S, inp, false);
    else land(S, p.carry);
  }
  function stepPlant(S, inp) {
    const p = S.p;
    if (p.dropT > 0) {
      p.dropT += DT;
      if (p.dropT >= PLANT.drop) land(S, 2);
      return;
    }
    p.plantT += DT;
    if (p.plantT > PLANT.max) return bail(S);
    if (!inp.spin && p.plantT >= PLANT.min) {
      p.apex = 0;
      addTrick(S, 'Handplant', p.plantT >= PLANT.green ? 900 : 300);
      p.dropT = DT;
    }
  }
  function bail(S) {
    const p = S.p;
    if (p.mode === 'plant') { p.u = -p.side * 2; onSurface(p); }
    p.mode = 'bail'; p.bailT = p.streak = 0; p.region = ''; p.cue = null; p.auto = false; p.c = 0;
    S.combo = S.mult = S.repeat = S.progress = 0; S.last = []; S.stats.bails++;
    emit(S, 'bail', { x: p.x, y: p.y, z: p.z });
    resetTricks(p);
  }
  function stepBail(S) {
    const p = S.p, q = ramp(p.s); p.bailT += DT; p.w *= Math.exp(-3 * DT); p.z = clamp(p.z + p.w * DT, LANE.from, LANE.to);
    p.u += (-G * q.ty) * DT; p.u *= Math.exp(-(Math.abs(p.s) < FLAT ? 3 : 0.6) * DT); p.s = clamp(p.s + p.u * DT, -L + 0.01, L - 0.01);

    if (p.bailT >= BAIL_TIME) { p.mode = 'ramp'; p.landT = 9; p.landGrade = ''; if (Math.abs(p.u) < 3) p.u = (Math.sign(p.u) || -Math.sign(p.s) || 1) * 5; emit(S, 'up'); }
    onSurface(p);
  }
  function step(S, inp) {
    S.events.length = 0;
    if (S.ended) return;
    const hit = {};
    for (const k in S.prev) { hit[k] = inp[k] && !S.prev[k]; S.prev[k] = !!inp[k]; }
    S.clock += DT; S.p.landT += DT;
    if (hit.grind) S.p.grindReq = S.clock;
    for (const k of ['up', 'down']) if (hit[k]) S.at[k] = S.clock;
    if (S.mode === 'run') {
      const before = S.time;
      S.time = Math.max(0, RUN_TIME - S.clock);
      if (before > 10 && S.time <= 10) emit(S, 'hurry');
      if (!S.time && !S.ending) { S.ending = true; emit(S, 'last'); }
      if (S.ending && S.p.mode === 'ramp') { S.ended = true; emit(S, 'end'); return; }
    }
    const m = S.p.mode;
    if (m === 'ramp') stepRamp(S, inp, hit);
    else if (m === 'air') stepAir(S, inp, hit);
    else if (m === 'plant') stepPlant(S, inp);
    else if (m === 'grind') stepGrind(S, inp, hit);
    else if (m === 'stall') stepStall(S);
    else stepBail(S);
  }
  /** Drives the player's keys. Below 0.5 it only holds Space and keeps to one trick, above it rides the rhythm. */
  function pilot(S, inp, skill) {
    Object.assign(inp, noInput());
    const p = S.p, pro = skill > 0.5, turn = S.stats.airs % 3;
    if (p.mode === 'ramp') {
      if (pro && S.spot.side * p.u > 0 && Math.abs(S.spot.z - p.z) > 0.5) inp[S.spot.z > p.z ? 'down' : 'up'] = true;
      const c = p.cue;
      inp.pump = !pro || !(c && curved(p.s) && (p.s - c.ideal) * c.dir >= 0);
      if (!pro) inp.grind = turn === 2 && toLip(p) < 0.2 && S.stats.grinds < S.stats.airs / 2;
      return;
    }
    if (p.mode === 'grind') {
      inp.grind = p.grindK < 0.8;
      inp.down = pro && p.grindT > 0.4 && p.grindT < 0.6;
      return;
    }
    if (p.mode !== 'air') return;
    const t = p.flight, left = airLeft(S), grind = pro && turn === 2;
    inp.kick = t > 0.12 && t < 0.2;
    if (pro) {
      inp.spin = t > 0.22 && t < 0.32;
      inp[p.side < 0 ? 'left' : 'grab'] = !grind && t > 0.6 && left > 0.24;
      inp.grind = grind && left < 0.09;
    }
  }
  const api = { DT, G, R, FLAT, VERT, H, WALL, L, V_MIN, V_MAX, LEGS, PUMP, COPING, LANE, SPOT, HEIGHT, GRINDS, GRABS, PLANT, RUN_TIME, BAIL_TIME, T_KICK, RANKS,
    ramp, create, step, noInput, busyTricks, airLeft, trickLeft, toLip, planPump, inZone, curved, trickNames, pilot, clamp, lerp, payout, isNew, atSpot, variety };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlowSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
