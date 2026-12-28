// Bots and contract checks for the Heusi Rollerskate 2 simulation.
// node games/heusi-rollerskate-2/tests/sim.test.cjs
const path = require('path');
const Sim = require(path.join(__dirname, '..', 'src', 'sim.js'));
const { FLAT, S_LIP, S_VERT, H } = Sim.RAMP;
const TICK = 1 / 120, PACE = Sim.TUNING.PACE, DT = TICK / PACE, G = 9.81; // DT: real seconds per physics tick on the ramp and the coping
// The pace varies in the air, so a frame of exactly one tick depends on the state. Returns its real seconds.
const step1 = (sim, input) => { const dt = TICK / sim.state.pace; sim.step(dt, input || {}); return dt; };
// Real seconds of the air `t` physics seconds after the takeoff, for a flight of `all`: worked out here, not read from the simulation.
const { AIR_PACE, AIR_EDGE } = Sim.TUNING, EDGE = [0];
for (let i = 0; i < 3000; i++) { const u = (i + 0.5) / 3000; EDGE.push(EDGE[i] + AIR_EDGE / 3000 / (PACE + (AIR_PACE - PACE) * u * u * (3 - 2 * u))); }
const blend = t => { const q = Math.min(1, t / AIR_EDGE) * 3000, i = Math.min(2999, Math.floor(q)); return EDGE[i] + (EDGE[i + 1] - EDGE[i]) * (q - i) + Math.max(0, t - AIR_EDGE) / AIR_PACE; };
const airClock = (t, all) => t <= all / 2 ? blend(Math.max(0, t)) : 2 * blend(all / 2) - blend(Math.max(0, all - t));
const flightOf = S => 2 * Math.sqrt(2 * S.apex / G), airNow = S => airClock(S.airTime, flightOf(S)); // physics s, real s since the takeoff
const airTime = S => airClock(flightOf(S), flightOf(S)), airLeft = S => airTime(S) - airNow(S); // real seconds
const rows = [], table = [];
let failed = 0;
function check(name, ok, info) {
  if (!ok) failed++;
  rows.push([ok ? 'ok' : 'FAIL', name, info === undefined ? '' : String(info)]);
}
const m = v => v.toFixed(2) + ' m';

function badNumber(o, at) {
  for (const k in o) {
    const v = o[k];
    if (typeof v === 'number' && !Number.isFinite(v)) return at + k;
    if (v && typeof v === 'object') { const r = badNumber(v, at + k + '.'); if (r) return r; }
  }
  return null;
}
let nan = null;

// policy(state, t) → input. Pure physics unless opts say otherwise; seconds are real seconds.
function run(policy, seconds, opts) {
  const sim = Sim.create(Object.assign({ mode: 'frei', assist: false }, opts));
  const S = sim.state, r = { sim, S, airs: [], peaks: [], walls: 0, events: [], maxLoad: 0, orientation: 0, jump: 0 };
  step1(sim, { crouch: true });
  let last = S.u, px = null, pmode = '';
  for (let t = 0; t < seconds && S.phase !== 'done';) {
    t += step1(sim, policy(S, t));
    if (!nan) nan = badNumber(S, 'state.');
    for (const e of sim.drainEvents()) {
      r.events.push(e);
      if (e.type === 'takeoff') { r.airs.push(e.predictedApex); r.walls++; r.peaks.push(H + e.predictedApex); if (r.airs.length === 1) r.firstWall = r.walls; }
    }
    if (S.mode === 'ground') {
      if (S.u && last * S.u < 0 && pmode === 'ground' && Math.abs(S.u) > 0.01) {
        if (Math.abs(S.s) < S_LIP) { r.peaks.push(S.pos.y); r.walls++; }
      }
      if (S.u) last = S.u;
    }
    r.maxLoad = Math.max(r.maxLoad, S.load);
    if (S.airHeight >= 0.3 && !r.wall30) r.wall30 = r.walls;
    r.orientation = Math.max(r.orientation, Math.abs(Math.hypot(S.n.x, S.n.y, S.n.z) - 1),
      Math.abs(Math.hypot(S.fwd.x, S.fwd.y, S.fwd.z) - 1),
      Math.abs(S.n.x * S.fwd.x + S.n.y * S.fwd.y + S.n.z * S.fwd.z));
    if (px) r.jump = Math.max(r.jump, Math.hypot(S.pos.x - px.x, S.pos.y - px.y, S.pos.z - px.z));
    px = { x: S.pos.x, y: S.pos.y, z: S.pos.z }; pmode = S.mode;
  }
  return r;
}

const passive = () => ({});
const naive = S => ({ crouch: S.mode === 'ground' && Math.abs(S.s) < FLAT });
const anti = S => ({ crouch: Math.abs(S.s) > FLAT });
// Release at arc `up` (plus a speed-dependent lead) on the way out, extend again below `down` on the way in.
const expert = (up, lead, down) => S => {
  if (S.mode !== 'ground') return {};
  const a = Math.abs(S.s);
  if (S.s * S.u > 0) return { crouch: a < up - lead * Math.abs(S.u) };
  return { crouch: a < FLAT || a > down };
};
function searchExpert(seconds) {
  let top = { h: -1 };
  for (const up of [3, 4, 5]) for (const lead of [0, 0.05, 0.1]) for (const down of [0, 5, 6, 7]) {
    const r = run(expert(up, lead, down), seconds), h = r.airs.length ? Math.max(...r.airs.slice(-4)) : 0;
    if (h > top.h) top = { h, up, lead, down, r, max: Math.max(0, ...r.airs) };
  }
  return top;
}

// 1 passive
const p = run(passive, 90);
check('passive: no air', p.airs.length === 0, p.airs.length + ' airs');
check('passive: peaks decay', p.peaks.length > 3 && p.peaks.every((v, i) => !i || v <= p.peaks[i - 1] + 1e-6), p.peaks.slice(0, 5).map(m).join(' '));
check('passive: comes to rest', Math.abs(p.S.u) < 0.05, 'u = ' + p.S.u.toFixed(3));

// 2 naive
const n = run(naive, 75), nEnd = n.airs.slice(-4).reduce((a, b) => a + b, 0) / 4;
check('naive: 0.3 m within 4 walls', n.wall30 && n.wall30 <= 4, 'wall ' + n.wall30);
check('naive: settles at 1 to 2.4 m', nEnd >= 1 && nEnd <= 2.4, m(nEnd));

// 3 expert
const x = searchExpert(75);
check('expert: at least 3 m', x.h >= 3, `${m(x.h)} (up ${x.up}, lead ${x.lead}, down ${x.down})`);
check('expert: at most 5 m', x.max <= 5, m(x.max));
const limit = Sim.TUNING.LEG_G;
Sim.TUNING.LEG_G = 9;
const strong = run(expert(x.up, x.lead, x.down), 75);
Sim.TUNING.LEG_G = limit;
check('expert: the leg limit is the cap', Math.max(...strong.airs) > x.max + 1, 'with 9 g legs ' + m(Math.max(...strong.airs)));

// 4 anti-pump
const a = run(anti, 60);
check('anti-pump: slower than passive', a.peaks.slice(0, 4).every((v, i) => v < p.peaks[i]), a.peaks.slice(0, 4).map(m).join(' '));

// 5 energy
{
  let worst = 0;
  for (const leg of [0, 0.5, 1]) for (const v of [6, 11]) {
    const sim = Sim.create({ mode: 'frei', lossless: true, lockLegs: true });
    sim._place(0, v, leg);
    const e0 = sim._energy();
    for (let i = 0; i < 2400; i++) { step1(sim, {}); worst = Math.max(worst, Math.abs(sim._energy() / e0 - 1)); }
  }
  check('energy: conserved within 1 %', worst < 0.01, (worst * 100).toFixed(3) + ' %');
}

// 6 rotation. Launch to a given height with the arrow pressed just before the lip; hold: through the air, too.
const toLip = S => (S_LIP - Math.abs(S.s)) / Math.max(1, S.speed) / PACE; // real seconds
function launch(height, key, tuck, opts, hold) {
  const sim = Sim.create(Object.assign({ mode: 'frei' }, opts)), S = sim.state;
  const p0 = Sim.rampPoint(S_VERT - 2);
  sim._place(S_VERT - 2, Math.sqrt(2 * G * (height + H - p0.y - p0.ny * 0.95)), 1);
  const ev = [];
  let max = 0;
  for (let i = 0; i < 480; i++) {
    const air = S.mode === 'air';
    step1(sim, { [key]: air ? !!hold && hold(S) : toLip(S) < 0.25, crouch: air && tuck(S) });
    ev.push(...sim.drainEvents());
    if (S.mode === 'air') max = Math.max(max, S.airHeight);
    if (ev.some(e => e.type === 'land' || e.type === 'bail')) break;
  }
  return { S, max, end: ev.find(e => e.type === 'land' || e.type === 'bail'), tricks: ev.filter(e => e.type === 'trick').map(e => e.name) };
}
const tucked = S => S.airTime > 0.05 && airLeft(S) > 0.2;
// Reads the needle: hold until a release would stop at `target` degrees (axis: spin or flip).
const aim = (S, target, axis) => S.mode !== 'air' || S[axis || 'spin'].stop < target - 2;
const fitting = (S, tuck, max) => Math.max(180, Math.min(max || 900, 180 * Math.floor((airTime(S) - 0.12) * (tuck ? 820 : 484) / 180 - (tuck ? 0.25 : 0))));
// Launch to `height` and turn to `target`, tucked or open; opts.tap: let go again at the lip.
function turnTo(height, key, target, tuck, opts) {
  const axis = key === 'left' || key === 'right' ? 'spin' : 'flip', on = S => aim(S, target, axis);
  return launch(height, key, S => !!tuck && on(S), opts, on);
}
{
  const o = turnTo(2, 'left', 360), t = turnTo(2, 'left', 540, true), tap = launch(2, 'left', () => false), f = turnTo(2, 'up', 360), f2 = turnTo(3, 'up', 720, true);
  check('spin and flip: 360 open, 540 tucked, a tapped 180, a flip from 2 m, two from 3 m', [o, t, tap, f, f2].every(q => q.end.quality === 'clean') && [o, t, tap].map(q => q.end.rotation.yaw).join() === '360,540,180' &&
    f.end.rotation.flips === 1 && f2.end.rotation.flips === 2 && f2.tricks.join() === 'Backflip,Double Backflip', `air ${m(t.max)}`);
  const r = turnTo(2, 'right', 360), d = turnTo(2, 'down', 360);
  check('spin/flip: mirrored inputs', r.S.yaw < 0 && d.S.pitch < 0 && r.tricks.join() === o.tricks.join() && d.tricks.join() === 'Frontflip', d.tricks.join());
}

// 7 determinism and a complete run
{
  const script = (S, t) => {
    const k = Math.floor(t * 7);
    return { crouch: k % 3 === 0 || naive(S).crouch, left: k % 11 < 3, up: k % 13 < 2, down: k % 17 === 4, grab: k % 19 === 5, legs: k % 23 > 19, grind: k % 5 < 3, plant: k % 7 === 5, brake: k % 41 === 7 };
  };
  const one = run(script, 100, { mode: 'ruhm' }), two = run(script, 100, { mode: 'ruhm' });
  check('determinism: identical state', JSON.stringify(one.S) === JSON.stringify(two.S) && JSON.stringify(one.events) === JSON.stringify(two.events), one.events.length + ' events');
  const q = run(naive, 120, { mode: 'ruhm' }), fin = q.events.filter(e => e.type === 'finish');
  check('ruhm: naive run finishes', q.S.phase === 'done' && fin.length === 1 && Number.isFinite(q.S.score) && q.S.score > 0, `${q.S.score} points, medal ${q.S.result && q.S.result.medal}, ${q.S.time.toFixed(1)} s`);
  const e = run(expert(x.up, x.lead, x.down), 120, { mode: 'ruhm' });
  check('ruhm: expert beats naive', e.S.score > q.S.score, `${e.S.score} points, medal ${e.S.result.medal}`);

  // never letting go of the grab: every air over 1 m ends in a bail
  const h = run(S => { const lip = S.mode === 'ground' && S.s * S.u > 0 && Math.abs(S.s) > S_VERT - 1; return { crouch: naive(S).crouch, left: lip, up: lip, grab: S.mode === 'air' }; }, 300, { mode: 'hoehe' });
  check('hoehe: ends after three bails', h.S.phase === 'done' && h.S.lives === 0 && h.S.result.bails === 3, h.S.time.toFixed(0) + ' s');
  check('bail: recovers on the ramp', h.events.filter(v => v.type === 'recover').length >= 2);
  check('pose: orthonormal, no jumps', [n, x.r, one, h].every(v => v.orientation < 1e-6 && v.jump < 0.4), 'max step ' + Math.max(n.jump, x.r.jump, one.jump, h.jump).toFixed(3) + ' m');
}

{
  // a rider at rest on the flat has nothing to pump against and may drop in again
  const S = p.sim.state;
  step1(p.sim, { crouch: true });
  check('rest: crouch drops in again', p.sim.drainEvents().some(e => e.type === 'dropin') && Math.abs(S.s) > S_VERT, 's = ' + S.s.toFixed(2));
  p.sim.finish();
  const at = S.time;
  step1(p.sim, {});
  check('finish(): ends a free run', S.phase === 'done' && S.time === at && p.sim.drainEvents().some(e => e.type === 'finish'));

  const go = hz => { const s2 = Sim.create({ mode: 'frei' }); s2.step(1 / hz, { crouch: true }); for (let i = 1; i < 20 * hz; i++) s2.step(1 / hz, {}); return s2.state.s; };
  check('frame rate: 30, 60 and 120 Hz agree', Math.max(go(30), go(60), go(120)) - Math.min(go(30), go(60), go(120)) < 0.02);
}

// 8 balance and feedback rules
{
  const ex = expert(x.up, x.lead, x.down), ruhm = (f, o) => run(f, 120, Object.assign({ mode: 'ruhm', assist: true }, o));
  // spinning expert: open spins alternate with tucked ones
  let airs = 0, was = '';
  const count = S => { if (S.mode === 'air' && was !== 'air') airs++; was = S.mode; };
  const nearLip = (S, d) => S.mode === 'ground' && S.s * S.u > 0 && (S_LIP - Math.abs(S.s)) / Math.max(1, Math.abs(S.u)) < d;
  // pumps both curves at the cue
  const pump = S => {
    if (S.mode !== 'ground' || Math.abs(S.s) <= FLAT) return { crouch: S.mode === 'ground' };
    const f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT);
    return { crouch: S.cue.release !== null && (S.s * S.u > 0 ? f : 1 - f) < S.cue.release };
  };
  const spin = ruhm(S => {
    count(S);
    const air = S.mode === 'air';
    const tuck = airs % 2 === 0 && S.apex > 2, on = air ? aim(S, fitting(S, tuck, 720)) : nearLip(S, 0.25);
    return { crouch: air ? tuck && on : pump(S).crouch, left: on };
  });
  airs = 0; was = '';
  const grabs = ruhm(S => { count(S); return Object.assign(ex(S), { grab: S.mode === 'air' && airs % 2 === 0 && S.vel.y > -1 }); });
  check('score: empty/grab airs stay below spins', grabs.S.score < spin.S.score * 0.85, `${grabs.S.score} vs ${spin.S.score} (spin bails ${spin.S.result.bails})`);
  // best case without rotation: every air grabbed until 80 ms before contact
  const held = ruhm(S => Object.assign(ex(S), { grab: S.mode === 'air' && airLeft(S) > 0.06 }));
  check('score: no gold without rotation', held.S.result.bails === 0 && held.S.score > Sim.MEDALS.bronze && held.S.score < Sim.MEDALS.gold / 2, `${held.S.score} points`);
  const hold = S => S.mode === 'air' && airLeft(S) > 0.06;
  const plain = ruhm(pump), grabbed = ruhm(S => ({ crouch: !!pump(S).crouch, grab: hold(S) }));
  check('medal: gold needs a rotation', [plain, grabbed].every(r => r.S.result.medal === 'silber') && plain.S.result.goldBlocked === plain.S.score >= Sim.MEDALS.gold &&
    spin.S.result.medal === 'gold' && spin.S.result.goldBlocked === false, `${plain.S.score} and ${grabbed.S.score} points`);

  // release time sweep over one transition at medium speed
  const widths = [true, false].flatMap(assist => [7, 8, 9].map(v => {
    let n = 0;
    for (let i = -30; i < 110; i++) {
      const sim = Sim.create({ mode: 'frei', assist }), arc = Math.round(FLAT / v / TICK);
      sim._place(0, v, 0);
      let e = null;
      for (let t = 0; t < 400 && !e; t++) { step1(sim, { crouch: t < arc + i }); e = sim.drainEvents().find(q => q.type === 'pump'); }
      if (e && e.quality === 'perfekt') n++;
    }
    return n * DT * 1000;
  }));
  check('pump: perfekt window is 120 to 250 ms', widths.every(ms => ms >= 120 && ms <= 250), widths.map(ms => ms.toFixed(0) + ' ms').join(' '));
  const pts = (r, i) => r.events.filter(e => e.type === 'land' && e.tricks.includes('Safety Grab'))[i];
  const g1 = pts(grabs, 0), g2 = pts(grabs, 1);
  check('score: a second grab-only air is a repeat', g2.points < 0.75 * g1.points / g1.mult * g2.mult * (g2.height / g1.height) ** 2, `${g1.points} then ${g2.points}`);

  // bail once, then ride with flat-only crouching
  const gaps = [];
  for (const assist of [true, false]) for (const height of [1.5, 2.5, 3]) {
    const sim = Sim.create({ mode: 'frei', assist }), S = sim.state, q = Sim.rampPoint(S_VERT - 2);
    sim._place(S_VERT - 2, Math.sqrt(2 * G * (height + H - q.y - q.ny * 0.95)), 1);
    let bail = null, gap = null, rec = 0;
    for (let i = 0; i < 2400 && gap === null; i++) {
      step1(sim, bail === null ? { grab: S.mode === 'air' } : naive(S));
      for (const e of sim.drainEvents()) {
        if (e.type === 'bail') bail = S.time;
        else if (e.type === 'recover') rec = Math.abs(S.u);
        else if (e.type === 'takeoff' && bail !== null) gap = S.time - bail;
      }
    }
    gaps.push({ gap, rec });
  }
  check('bail: back in the air within 1.5 to 5.5 s', gaps.every(v => v.gap >= 1.5 && v.gap <= 5.5 && v.rec > 0.5), gaps.map(v => v.gap && v.gap.toFixed(2) + ' s').join(' '));

  // coach and pump window
  let wrong = 0, idle = 0;
  const watch = f => S => {
    const arc = Math.abs(S.s) > FLAT && Math.abs(S.s) < S_VERT;
    if (S.coach && S.coach.id === 'crouch' && (S.pumpWindow > 0 || (arc && S.mode === 'ground'))) wrong++;
    if (S.pumpWindow > 0 && (S.leg >= 0.97 || S.u * S.u / 4 < 0.2 * G)) idle++;
    return f(S);
  };
  run(watch(naive), 30); run(watch(ex), 30); run(watch(passive), 30);
  check('coach: crouch hint stays out of the transitions', !wrong, wrong + ' ticks');
  check('pumpWindow: zero without load or leg travel', !idle, idle + ' ticks');

  // timing help: a release 300 ms into the curve never gets air; good timing clears the hint
  const helped = (bot, id, until) => {
    let since = 0, seen = null, airs = 0, cleared = false;
    const sim = Sim.create({ mode: 'frei', assist: false }), S = sim.state, q = {};
    step1(sim, { crouch: true });
    for (let going = true; going && S.time < 75;) {
      const a = Math.abs(S.s), early = S.time < until;
      since = a > FLAT && S.s * S.u > 0 ? since + 1 : 0;
      step1(sim, early ? bot(S, since) : ex(S));
      for (const e of sim.drainEvents()) {
        if (e.type === 'pump' && !seen) q[e.quality] = (q[e.quality] || 0) + 1;
        if (e.type === 'coach' && e.id === id && seen === null) seen = S.time;
        if (e.type === 'takeoff') {
          if (early) airs++;
          else { cleared = !S.coach || (S.coach.id !== 'early' && S.coach.id !== 'late'); going = false; }
        }
      }
      if (early && S.time >= until && (!S.coach || S.coach.id !== id)) seen = null;
    }
    return { ok: seen !== null && !airs && cleared, info: `${seen && seen.toFixed(1)} s, ${airs} airs, cleared ${cleared}, ${JSON.stringify(q)}` };
  };
  const tardy = helped((S, since) => ({ crouch: Math.abs(S.s) < FLAT || (since > 0 && since < 46) }), 'early', 40);
  check('coach: late releases get the early hint until a takeoff', tardy.ok, tardy.info);
  const hasty = helped(S => ({ crouch: Math.abs(S.s) < FLAT && S.s * S.u < 0 }), 'late', 12);
  check('coach: early releases get the late hint until a takeoff', hasty.ok, hasty.info);

  const recs = (r, kind) => r.events.filter(e => e.type === 'record' && e.kind === kind);
  const rec = ruhm(ex, { best: { height: 2, score: 5000 }, assist: false }), hs = recs(rec, 'height').map(e => e.value);
  check('record: height needs 5 cm over the best', hs.length > 0 && hs.every((v, i) => v >= (i ? hs[i - 1] : 2) + 0.05), hs.map(m).join(' '));
  check('record: score once, none on a first run', recs(rec, 'score').length === 1 && !grabs.events.some(e => e.type === 'record'));

  const ends = [];
  for (const f of [naive, ex, passive]) {
    let zero = null, locked = null;
    const r = ruhm(S => { if (zero === null && S.phase === 'ending') zero = S.time; if (locked === null && S.phase === 'outro') locked = S.time; return f(S); }, { assist: f !== passive });
    const over = locked - zero, i = r.events.findIndex(e => e.type === 'finish'), last = r.events.slice(0, i).reverse().find(e => ['land', 'lastTrick'].includes(e.type));
    ends.push({ over, ok: r.S.phase === 'done' && Math.abs(zero - 90) < 0.02 && (over > 2.95 || last.type === 'land') });
  }
  check('ending: rides on to a landing or for 3 s', ends.every(e => e.ok && e.over < 5.2), ends.map(e => e.over.toFixed(2) + ' s').join(' '));
}

// 9 pace, ground 180, flip gate and Flow assist
{
  // place a rider and record events until `until` or the time is up
  const ride = (s, v, leg, opts, input, sec, until) => {
    const sim = Sim.create(Object.assign({ mode: 'frei' }, opts)), S = sim.state, ev = [], log = [];
    sim._place(s, v, leg);
    for (let t = 0; t < sec;) {
      t += step1(sim, input(S, t));
      for (const e of sim.drainEvents()) ev.push(Object.assign({ at: S.time }, e));
      log.push({ u: S.u, s: S.s, fakie: S.fakie, t: S.pivot.active ? S.pivot.t : null, fwd: Object.assign({}, S.fwd) });
      if (until && ev.some(e => e.type === until)) break;
    }
    return { S, ev, log, get: type => ev.filter(e => e.type === type) };
  };

  // pace: the same wall to wall ride, once at pace 1
  const cross = () => {
    const sim = Sim.create({ mode: 'ruhm', assist: false }), S = sim.state;
    sim._place(-S_LIP, 6, 1);
    let i = 0;
    for (; i < 2000 && !(S.mode === 'ground' && S.s >= S_VERT); i++) sim.step(1 / 480, {});
    return { t: i / 480, clock: Sim.TUNING.RUN_TIME - S.timeLeft, time: S.time };
  };
  const fast = cross();
  Sim.TUNING.PACE = 1;
  const slow = cross();
  Sim.TUNING.PACE = PACE;
  check('pace: the ride shrinks by PACE, the clock does not', Math.abs(slow.t / fast.t - PACE) < 0.03 && [fast, slow].every(v => Math.abs(v.clock - v.t) < 0.02 && Math.abs(v.time - v.t) < 0.02),
    `${slow.t.toFixed(2)} s → ${fast.t.toFixed(2)} s, ×${(slow.t / fast.t).toFixed(3)}`);
  const legs = ride(-2.9, 2, 1, { assist: false }, (S, t) => ({ crouch: t < 0.4 }), 1);
  const legSim = Sim.create({ mode: 'frei', assist: false });
  legSim._place(-2.9, 2, 1);
  let down = 0, up = 0;
  while (legSim.state.leg > 0.1) { step1(legSim, { crouch: true }); down += DT; }
  while (legSim.state.leg < 0.9) { step1(legSim, {}); up += DT; }
  check('legs: 90 % of a stroke within 0.18 s', down <= 0.18 && up <= 0.18 && legs.S.leg > 0.99, `${(down * 1000).toFixed(0)} ms down, ${(up * 1000).toFixed(0)} ms up`);

  // 180 hop on the flat: key held for 0.6 s, still one hop
  for (const assist of [true, false]) {
    const key = t => t > 0.02 && t < 0.62, hop = ride(-2.8, 5, 1, { assist }, (S, t) => ({ left: key(t) }), 0.62);
    const plain = ride(-2.8, 5, 1, { assist }, () => ({}), 0.62), p = hop.get('pivot'), e = hop.log[hop.log.length - 1];
    let turn = 0;
    hop.log.forEach((q, i) => { if (i) turn = Math.max(turn, Math.hypot(q.fwd.x - hop.log[i - 1].fwd.x, q.fwd.z - hop.log[i - 1].fwd.z)); });
    check(`hop: one 180 per press, speed kept${assist ? '' : ' (pure)'}`, p.length === 1 && p[0].kind === 'hop' && p[0].dir === -1 && p[0].fakie && e.fakie && !hop.log[0].fakie &&
      Math.abs(e.u / plain.log[plain.log.length - 1].u - 1) < 0.01 && turn < 0.12, `${(p[0] || {}).at && (p[0].at - 0.02).toFixed(2)} s, u ${e.u.toFixed(2)} m/s, largest step ${(turn * 57.3).toFixed(1)}°`);
  }
  const two = ride(-2.8, 4, 1, {}, (S, t) => ({ right: (t > 0.02 && t < 0.08) || (t > 0.5 && t < 0.56) }), 1).get('pivot');
  check('hop: a second press turns back forwards', two.length === 2 && two[0].fakie && !two[1].fakie && two[0].dir === 1);
  const quick = ride(-2.8, 4, 1, {}, (S, t) => ({ left: (t > 0.02 && t < 0.08) || (t > 0.22 && t < 0.25) }), 1).get('pivot');
  const hasty = ride(-2.8, 4, 1, {}, (S, t) => ({ left: (t > 0.02 && t < 0.08) || (t > 0.1 && t < 0.9) }), 1).get('pivot');
  check('hop: a press during a running hop is dropped, tapped or held', quick.length === 1 && hasty.length === 1);

  // after a fakie landing a press on the ramp turns the rider at once, wherever they are; a press in the air never does
  const afterAir = from => {
    let t0 = null;
    const p0 = Sim.rampPoint(S_VERT - 0.5), v = Math.sqrt(2 * G * (1.2 + H - p0.y - p0.ny * 0.95));
    const r = ride(S_VERT - 0.5, v, 1, {}, (S, t) => { if (S.mode === 'ground' && S.u < 0 && t0 === null) t0 = t; return { left: t0 !== null && t - t0 >= from && t - t0 < from + 0.05 }; }, 2);
    const p = r.get('pivot'), l = r.get('land')[0];
    return { ok: l.fakie && p.length === 1 && !p[0].fakie && Math.abs(p[0].at - l.at - from - Sim.TUNING.HOP_T) < 0.03, at: p[0] && p[0].at - l.at };
  };
  const after = [0.01, 0.08, 0.2, 0.4].map(afterAir);
  check('hop: a press after a fakie landing turns at once, from the lip down', after.every(v => v.ok), after.map(v => v.at.toFixed(2)).join(' ') + ' s');

  // kickturn close to the turning point, a hop further away; either way the rider rolls down forwards
  for (const assist of [true, false]) {
    const kicks = [2.3, 3.2, 3.85].map(y => { const q = ride(7.5, assist ? 3.5 : 5, 1, { assist }, S => ({ left: S.pos.y > y - (assist ? 0.5 : 0) && S.u > 0 }), 1.8), k = q.get('pivot'); return { q, k, end: q.log.filter(e => e.u < -1).pop() }; });
    check(`kickturn: turns at the press and rolls down forwards${assist ? '' : ' (pure)'}`, kicks.every(v => v.k.length === 1 && !v.end.fakie) && kicks.some(v => v.k[0].kind === 'kickturn'), kicks.map(v => v.k.map(e => e.kind).join()).join(' '));
  }
  const none = ride(5, 6.6, 1, { assist: false }, () => ({}), 1.5);
  check('kickturn: without a key the rider rolls back fakie', !none.get('pivot').length && none.S.fakie);

  // a tap finishes its 180 even on a small air
  const tiny = [0.3, 0.5, 0.8, 1.3, 1.9].map(h => {
    const from = h < 0.4 ? S_LIP - 0.1 : S_VERT - 0.5, p0 = Sim.rampPoint(from); // no room for the push on tiny airs
    return ride(from, Math.sqrt(2 * G * (h + H - p0.y - p0.ny * 0.95)), 1, {}, S => ({ left: S.mode === 'ground' }), 3, 'land').get('land')[0];
  });
  check('spin: a tap before the lip lands a clean 180 from 0.3 m', tiny.every(e => e && e.quality === 'clean' && e.rotation.yaw === 180 && !e.fakie), tiny.map(e => e && m(e.height)).join(' '));

  // flip gate
  const flips = [true, false].map(assist => [0.8, 1.3, 1.7, 2.5].map(h => {
    const p0 = Sim.rampPoint(S_VERT - 2);
    return ride(S_VERT - 2, Math.sqrt(2 * G * (h + H - p0.y - p0.ny * 0.95)), 1, { assist }, S => ({ up: S.mode === 'air' || toLip(S) < 0.2 }), 1.2, 'apex');
  }));
  check('flip: blocked below the gate, once per takeoff', flips.every(f => f.slice(0, 2).every(r => r.S.pitch === 0 && r.get('flipBlocked').length === 1 && r.get('flipBlocked')[0].need === Sim.TUNING.FLIP_MIN_APEX) &&
    f.slice(2).every(r => r.S.pitch > 1 && !r.get('flipBlocked').length)));

  // Up / Down also carve: only a fresh press in the last 0.3 s throws a flip
  const intent = [true, false].flatMap(assist => ['up', 'down'].map(key => {
    const go = from => { const p0 = Sim.rampPoint(5); return ride(5, Math.sqrt(2 * G * (2.6 + H - p0.y - p0.ny * 0.95)), 1, { assist }, S => ({ [key]: S.mode === 'air' || toLip(S) < from }), 2, 'apex'); };
    return { carve: go(9), fresh: go(0.2), low: ride(5, 9.2, 1, { assist }, S => ({ [key]: S.mode === 'ground' }), 2, 'apex') };
  }));
  check('flip: carving through the lip never flips, a fresh press does', intent.every(v => v.carve.S.apex > 2.2 && v.carve.S.pitch === 0 && Math.abs(v.carve.S.vz) > 0.5 && Math.abs(v.fresh.S.pitch) > 1 &&
    v.low.S.apex < 1.5 && !v.low.get('flipBlocked').length && !v.carve.get('flipBlocked').length), intent.map(v => m(v.carve.S.apex)).join(' '));

  const close = (S, t) => S.mode === 'air' || toLip(S) < t;
  const both = [S => ({ up: close(S, 0.2), down: close(S, 0.2) }), S => ({ up: S.mode === 'ground' && toLip(S) < 0.25 && toLip(S) > 0.15, down: close(S, 0.12) }), S => ({ down: true, up: close(S, 0.2) })].map(f => {
    const p0 = Sim.rampPoint(5);
    return ride(5, Math.sqrt(2 * G * (2.6 + H - p0.y - p0.ny * 0.95)), 1, {}, f, 2, 'apex').S.pitch;
  });
  check('flip: Up and Down together throw nothing', both.every(v => v === 0));

  // fakie must not change the physics
  const facing = [false, true].map(turn => ride(-2.8, 8, 1, {}, (S, t) => ({ left: turn && t < 0.05, crouch: S.s < FLAT }), 3, 'takeoff'));
  check('fakie: same pump gain and height', facing[1].S.fakie !== facing[0].S.fakie || facing[1].get('pivot').length === 1 && Math.abs(facing[0].S.apex - facing[1].S.apex) < 1e-9, m(facing[0].S.apex));

  // Flow assist bots. The cue is the only timing source: release at the cue, pop 50 ms before the lip,
  // absorb 60 ms before touchdown.
  const inside = S => { const f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT); return S.s * S.u > 0 ? f : 1 - f; };
  const timed = o => S => {
    if (S.mode === 'air') { const on = !!o.spin && aim(S, fitting(S, true)); return { crouch: (!!o.absorb && airLeft(S) < 0.06) || on, left: on }; }
    const at = S.cue.release, out = S.s * S.u > 0, a = Math.abs(S.s);
    if (S.mode !== 'ground') return {};
    if (!out) return { crouch: a <= FLAT || (!!o.fall && at !== null && inside(S) < at) || (o.absorb && a > S_VERT) };
    const lip = (S_LIP - a) / Math.max(1, S.speed) / PACE;
    return { crouch: (at !== null && inside(S) < at) || (!!o.pop && inside(S) > 0.4 && lip > 0.05 && lip < 0.21), left: !!o.spin && lip < 0.2 };
  };
  // release off the beat: ms before (−) or after (+) the start of the rising curve
  const shifted = ms => () => {
    let since = 0;
    return S => {
      const a = Math.abs(S.s), out = S.s * S.u > 0;
      since = out && a > FLAT && S.mode === 'ground' ? since + TICK / S.pace : 0;
      if (S.mode !== 'ground') return {};
      return { crouch: a <= FLAT ? !(out && ms < 0 && (FLAT - a) / Math.max(1, S.speed) / PACE < -ms / 1000) : out && since * 1000 < ms };
    };
  };
  const hammer = () => { let i = 0; return () => ({ crouch: i++ % 12 < 6 }); };
  // holds Space, spins every other air, and pulses both vertical keys all the time
  const masher = () => { let i = 0, n = 0, was = ''; return S => { i++; if (S.mode === 'air' && was !== 'air') n++; was = S.mode; const p = (i >> 3) % 2 === 0; return { crouch: true, left: n % 2 === 0, up: p, down: p }; }; };
  const flipper = () => { let n = 0, was = ''; return S => { if (S.mode === 'air' && was !== 'air') n++; was = S.mode; const lip = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9; return { crouch: true, left: n % 2 === 0 && (S.mode === 'air' || lip < 0.25), up: n % 2 === 1 && (S.mode === 'air' || lip < 0.2) }; }; };
  const careless = () => { // releases anywhere from 100 ms before the curve to deep inside it
    let k = 0, side = 0;
    return S => {
      const now = S.s * S.u > 0 ? Math.sign(S.s) : 0;
      if (now !== side) { side = now; k = (k * 5 + 3) % 16; }
      const a = Math.abs(S.s);
      return { crouch: S.mode === 'ground' && (a < FLAT ? !(now && a > 2 + k / 8) : !!now && inside(S) < (k - 8) / 10) };
    };
  };
  const bots = [
    ['no input', () => passive, true, [0.5, 0.9]],
    ['hammering', hammer, true, [0.75, 1.4]],
    ['key held', () => () => ({ crouch: true }), true, [1.5, 1.75]],
    ['released 120 ms early', shifted(-120), true, [1.7, 2]],
    ['released 60 ms early', shifted(-60), true, [1.85, 2.2]],
    ['released 150 ms late', shifted(150), true, [1.85, 2.8]],
    ['careless release', careless, true, [1.9, 2.45]],
    ['one timed pump', () => timed({}), true, [2.6, 3.2]],
    ['timed on both curves', () => timed({ fall: true, ready: true }), true, [3.5, 4.2]],
    ['one timed pump, spins', () => timed({ spin: true }), true, [2.6, 3.2]],
    ['two pumps, pop, absorb', () => timed({ fall: true, pop: true, absorb: true }), true, [3.8, 4.5]],
    ['expert with spins', () => timed({ fall: true, pop: true, absorb: true, spin: true }), true, [3.8, 4.5]],
    ['mashing every key', masher, true, [0.9, 1.8]],
    ['held into the ground', flipper, true, [0.9, 1.8]],
    ['pure: no input', () => passive, false, [0, 0]],
    ['pure: flat crouch', () => naive, false, [1, 2.4]],
    ['pure: best expert', () => expert(x.up, x.lead, x.down), false, [2.8, 5]]
  ].map(([name, make, assist, range]) => {
    const r = run(make(), 120, { mode: 'ruhm', assist }), last = r.airs.slice(-16);
    const settled = last.reduce((a, b) => a + b, 0) / (last.length || 1), grade = {};
    for (const e of r.events) if (e.type === 'pump') grade[e.quality] = (grade[e.quality] || 0) + 1;
    return { name, r, settled, range, grade, top: Math.max(0, ...r.airs), score: r.S.score, medal: r.S.result.medal };
  });
  table.push(...bots);
  const by = name => bots.find(b => b.name === name);
  for (const b of bots) check('bot: ' + b.name, b.settled >= b.range[0] && b.settled <= b.range[1] && b.top <= 5.05 && (!b.r.S.result.bails || /mashing|into the ground/.test(b.name)), `${m(b.settled)}, top ${m(b.top)}`);
  const order = ['no input', 'hammering', 'key held', 'released 120 ms early', 'released 60 ms early', 'one timed pump', 'timed on both curves', 'two pumps, pop, absorb'].map(by);
  check('order: height and score rise with skill', order.every((b, i) => !i || (b.settled > order[i - 1].settled && b.score > order[i - 1].score)), order.map(b => b.settled.toFixed(2)).join(' < '));
  check('order: trying never pays less than holding', ['released 120 ms early', 'released 60 ms early', 'released 150 ms late', 'careless release'].every(n => by(n).score > by('key held').score && by(n).score < by('one timed pump').score * 1.02) &&
    by('released 120 ms early').grade.mau > 20 && by('released 60 ms early').grade.gut > 20);
  check('score: mashing and untimed rotations stay below gold', ['mashing every key', 'held into the ground'].every(n => by(n).score < by('key held').score && by(n).medal !== 'gold'), by('mashing every key').score + ' and ' + by('held into the ground').score);
  check('medals: none, bronze, silver, gold', by('no input').score > 1000 && by('no input').medal === null && ['key held', 'careless release'].every(n => by(n).score >= 12000 && by(n).medal !== null) &&
    by('one timed pump').medal === 'silber' && by('two pumps, pop, absorb').medal === 'silber' && by('two pumps, pop, absorb').r.S.result.goldBlocked && by('expert with spins').medal === 'gold');
  check('grades: auto for the held key, perfekt at the cue', by('key held').grade.auto > 25 && !by('key held').grade.perfekt && by('one timed pump').grade.perfekt > 25 && !by('one timed pump').grade.auto);
  const ev = by('two pumps, pop, absorb').r.events;
  check('events: pop, bonus and absorb', ev.filter(e => e.type === 'takeoff' && e.pop === 'perfekt' && e.bonus >= 0.49).length > 20 && ev.filter(e => e.type === 'land' && e.absorb === 'perfekt').length > 20 &&
    by('pure: best expert').r.events.every(e => (e.type !== 'takeoff' || (e.pop === null && e.bonus === 0)) && (e.type !== 'land' || e.absorb === null)));

  // each timing skill pays, a mistimed attempt costs nothing
  const once = (v, input, sec) => ride(0, v, 0, {}, input, sec || 4, 'takeoff').S.apex;
  const base = once(9, S => ({ crouch: S.s < FLAT })), lipIn = S => (S_LIP - S.s) / Math.max(1, S.speed) / PACE;
  const pops = [0.02, 0.05, 0.1, 0.16, -1].map(end => once(9, S => ({ crouch: S.s < FLAT || (S.s > 6 && lipIn(S) > end && lipIn(S) < 0.25) })));
  check('pop: pays when timed, free when missed', pops[1] > base + 0.2 && pops[1] > pops[4] + 0.2 && pops.every(v => v >= base - 0.1), `${m(base)} → ${pops.map(m).join(' ')}`);
  const graded = ride(0, 9, 0, {}, S => ({ crouch: S.s < FLAT || (S.s > 6 && lipIn(S) > 0.05 && lipIn(S) < 0.25) }), 4, 'takeoff');
  check('pop: keeps the pump grade of the pass', graded.get('pump')[0].quality === 'perfekt' && graded.get('takeoff')[0].pop === 'perfekt');
  const drop = at => {
    const p0 = Sim.rampPoint(S_VERT - 2);
    const r = ride(S_VERT - 2, Math.sqrt(2 * G * (2.2 + H - p0.y - p0.ny * 0.95)), 1, {}, S => ({ crouch: S.mode === 'air' && airLeft(S) < at }), 3, 'land');
    return { e: r.get('land')[0], u: Math.abs(r.S.u) };
  };
  const plain = drop(0), soft = [0.03, 0.1, 0.18, 0.3, 0.5].map(drop);
  check('absorb: pays when timed, free when missed', soft[0].e.absorb === 'perfekt' && soft[1].e.absorb === 'gut' && soft.slice(2).every(v => v.e.absorb === null) &&
    soft.every(v => v.e.quality === 'clean' && v.u >= plain.u - 1e-6 && v.e.points >= plain.e.points) && soft[0].u > plain.u && Math.abs(soft[0].e.points / plain.e.points - 1.1) < 0.01,
    [plain, ...soft].map(v => v.u.toFixed(2)).join(' ') + ' m/s');

  // the cue: releasing at it beats releasing elsewhere, and the strip grades perfekt
  let cueOk = 0, cues = 0;
  for (const v of [7.5, 8.5, 9.5, 10.5]) {
    const go = at => {
      let zone = null;
      const r = ride(0, v, 0, {}, S => { if (S.s > FLAT && S.u > 0 && !zone) zone = S.cue.zone; return { crouch: S.s < FLAT + at * (S_VERT - FLAT) }; }, 4, 'pump');
      return { zone, e: r.get('pump')[0] };
    };
    const z = go(0).zone, mid = go((z[0] + z[1]) / 2), end = go(z[1] - 0.02), past = go(z[1] + 0.12);
    cues++;
    if (z[1] - z[0] > 0.1 && mid.e.quality === 'perfekt' && end.e.quality === 'perfekt' && past.e.quality !== 'perfekt') cueOk++;
  }
  check('cue: the strip is where perfekt is earned', cueOk === cues, `${cueOk} of ${cues} speeds`);

  // many timings of pump, second crouch, pop and absorb: nobody gets past 5 m
  let peak = 0;
  for (let i = 0; i < 160; i++) {
    const a = (i % 4) * 0.12 - 0.12, b = (i >> 2) % 4 * 0.12 - 0.06, c = [0, 0.02, 0.06, 0.1][(i >> 4) % 4], d = [0, 0.04, 0.1][(i >> 6) % 3], w = 0.15 + (i % 5) * 0.06;
    const r = run(S => {
      if (S.mode === 'air') return { crouch: d > 0 && airLeft(S) < d };
      const q = S.cue.release || 0, out = S.s * S.u > 0, lip = (S_LIP - Math.abs(S.s)) / Math.max(1, S.speed) / PACE;
      return { crouch: out ? inside(S) < q + a || (c > 0 && inside(S) > 0.3 && lip < w && lip > c) : Math.abs(S.s) < FLAT || inside(S) < q + b };
    }, 25, { assist: true });
    peak = Math.max(peak, ...r.airs);
  }
  let taps = 0; // hammering the key is no skill
  for (const on of [3, 6, 10, 18]) for (const off of [2, 6, 12]) {
    let i = 0;
    taps = Math.max(taps, ...run(() => ({ crouch: i++ % (on + off) < on }), 40, { assist: true }).airs);
  }
  check('assist: hammering the key stays below the held key', taps < 1.7, m(taps));
  check('assist: no timing gets past 5 m', peak > 4.3 && peak <= 5.01, m(peak));

  const script = (S, t) => { const k = Math.floor(t * 9); return { crouch: k % 3 < 2, left: k % 11 < 3, right: k % 23 === 9, up: k % 13 < 2, down: k % 17 === 4, grab: k % 19 === 5, legs: k % 23 > 19, grind: k % 5 < 2, plant: k % 7 === 5, brake: k % 41 === 7 }; };
  const a1 = run(script, 100, { mode: 'ruhm', assist: true }), a2 = run(script, 100, { mode: 'ruhm', assist: true });
  check('determinism: assisted run', JSON.stringify(a1.S) === JSON.stringify(a2.S) && JSON.stringify(a1.events) === JSON.stringify(a2.events) && ['pivot', 'lipEnd'].every(t => a1.events.some(e => e.type === t)), a1.events.length + ' events');
  check('pose: assisted run is orthonormal, no jumps', a1.orientation < 1e-6 && a1.jump < 0.4, 'max step ' + a1.jump.toFixed(3) + ' m');
}

// 10 coping tricks, grabs and the arrow arbiter
{
  const { TRICKS, TUNING: T } = Sim, V = h => Math.sqrt(2 * G * h);
  // Arrive at the lip at `v` m/s, from below or falling out of an air. input(S, t) gets the real seconds until (−) or
  // since (+) the contact. Ends `after` real seconds later or `tail` after the exit; air: false ends at the landing.
  const visit = (v, input, o) => {
    o = Object.assign({ after: 3, z: 0, vz: 0, from: S_VERT - 0.5 }, o);
    const sim = Sim.create({ mode: 'frei', assist: o.assist }), S = sim.state, ev = [], log = [], p0 = Sim.rampPoint(o.from);
    sim._place(o.from, Math.sqrt(v * v + 2 * G * (H - p0.y - p0.ny * 0.95)) + 0.02, 1);
    S.z = o.z; S.vz = o.vz;
    let at = null, last = null;
    for (let i = 0; i < 1500; i++) {
      const eta = S.mode === 'air' ? -airLeft(S) : S.s * S.u > 0 ? -toLip(S) : -9;
      const t = at !== null ? S.time - at : o.air && S.mode !== 'air' ? -9 : eta;
      step1(sim, input(S, t));
      for (const e of sim.drainEvents()) {
        ev.push(Object.assign({ at: S.time, u: S.u, fakieNow: S.fakie, pending: S.pending }, e));
        if (e.type === 'lipStart' && at === null) at = S.time;
        if (e.type === 'lipEnd' || (e.type === 'bail' && at !== null)) last = S.time;
      }
      if (S.lip.kind) log.push(Object.assign({ time: S.time, mode: S.mode, z: S.z }, JSON.parse(JSON.stringify(S.lip))));
      if (!nan) nan = badNumber(S, 'state.');
      if (o.air === false && ev.some(e => e.type === 'land' || e.type === 'bail')) break;
      if ((last !== null && S.time - last > (o.tail || 0)) || (at !== null && S.time - at > o.after)) break;
    }
    const get = type => ev.filter(e => e.type === type);
    return { S, sim, ev, log, get, start: get('lipStart')[0], end: get('lipEnd')[0], variants: get('lipVariant').map(e => e.trick) };
  };
  const tapAt = (key, from, to) => (S, t) => ({ [key]: t >= from && t < to });
  // hold `key` until `share` of the timeline, press the arrows one after the other on the way
  const hold = (key, share, arrows, from) => (S, t) => {
    const o = { [key]: t >= (from === undefined ? -0.05 : from) && (S.lip.kind === null ? t < 0 : S.lip.progress < share) };
    const i = Math.floor((t - 0.2) / 0.05);
    if (t > 0.2 && i % 2 === 0 && arrows && arrows[i / 2]) o[arrows[i / 2]] = true;
    return o;
  };

  // every trick from below, slow and fast, with and without Flow assist
  const drop = (S, t) => ({ plant: t >= -0.05, up: S.lip.trick === 'invert' && S.lip.inGreen });
  const recipes = {
    fifty: hold('grind', 0.6), axle: hold('grind', 0.7, ['up']), fiveo: hold('grind', 0.7, ['up', 'up']), soul: hold('grind', 0.7, ['down']),
    fsslide: hold('legs', 0.6), bsslide: hold('legs', 0.7, ['right']), backslide: hold('legs', 0.7, ['up']), fastslide: hold('legs', 0.7, ['down']), fsstall: tapAt('legs', -0.05, 0.05),
    rock: tapAt('grind', -0.05, 0.05), rocknroll: (S, t) => ({ grind: t >= -0.05 && t < 0.05, left: t > 0.15 }),
    handplant: tapAt('plant', -0.05, 0.05), invert: hold('plant', 0.5), deathdrop: drop
  };
  const drops = [];
  const missed = [];
  for (const id in recipes) for (const assist of [true, false]) for (const v of TRICKS[id].family === 'plant' ? [3, 7.5] : [0.6, 3, 9.5]) {
    const q = visit(v, recipes[id], { assist, vz: TRICKS[id].family === 'plant' ? 0 : 2 }), e = q.end;
    if (!e || e.trick !== id || e.kind !== { slide: 'grind' }[TRICKS[id].family] && e.kind !== TRICKS[id].family || !e.names.includes(TRICKS[id].name) || !(e.points > 0) || q.S.lip.kind !== null) missed.push(id + (assist ? '' : ' pure') + ' ' + v);
  }
  check('coping: every trick from below at any lip speed', !missed.length, missed.join(', ') || Object.keys(recipes).length + ' tricks');
  const plants = [[2.2, true], [1.4, false], [2.2, false], [9.8, true]].map(([v, assist]) => !!visit(v, tapAt('plant', -0.05, 0.05), { assist, after: 1, air: false }).start);
  const drift = visit(4, tapAt('plant', -0.05, 0.05), { vz: 2, air: false });
  check('plant: only within its speed range and without drift', plants.join() === 'true,false,false,false' && !drift.start, plants.join());

  // out of an air
  const fall = [true, false].flatMap(assist => [3, 6.5].map(v => ({
    grind: visit(v, hold('grind', 0.65), { assist, air: true }), stall: visit(v, tapAt('grind', -0.05, 0.05), { assist, air: true }), plant: visit(v, tapAt('plant', -0.05, 0.05), { assist, air: true })
  })));
  check('coping: grind and Toe Stop Stall out of an air, no plant', fall.every(f => f.grind.start.fromAir && f.grind.get('land').length === 1 && f.grind.end.trick === 'fifty' && f.grind.end.exit === 'perfekt' &&
    f.stall.end.trick === 'toestall' && !f.plant.start), fall.map(f => f.grind.end && f.grind.end.exit).join(' '));
  const heldAir = [true, false].map(assist => visit(5, (S, t) => ({ grind: S.mode !== 'ground' && S.lip.progress < 0.6 }), { assist, air: true }));
  check('coping: a grind key held through the air catches with assist only', heldAir[0].start && !heldAir[0].start.perfect && !heldAir[1].start);

  // buffer, perfect lock, one lock per press
  const early = ms => [true, false].map(assist => { const q = visit(8, tapAt('grind', -ms / 1000, -ms / 1000 + 0.03), { assist }); return q.start ? (q.start.perfect ? 2 : 1) : 0; }).join('');
  check('coping: buffer 0.28 s and 0.12 s, perfect tap within 0.07 s', [50, 100, 150, 250, 330].map(early).join(' ') === '22 11 10 10 00', [50, 100, 150, 250, 330].map(early).join(' '));
  const locks = [0.08, 0.15].map(s => visit(2.5, hold('grind', 0.6, null, -s)).start.perfect);
  check('coping: PERFECT LOCK within 0.12 s', locks[0] && !locks[1]);
  const kept = visit(6, S => ({ grind: true }), { after: 4, tail: 2.6 });
  check('coping: a held key locks once per press', kept.get('lipStart').length === 1 && kept.end.exit === 'auto' && kept.get('takeoff').length >= 1);

  // exits and the speed they return
  // The drop-in after a released exit, no keys pressed: speed of the body at every tick, and the energy it was given on top of gravity.
  const speedOf = sim => { const p = Sim.rampPoint(sim.state.s); return Math.sqrt(Math.max(0, 2 * (sim._energy() - G * (p.y + p.ny * (Sim.TUNING.H_MIN + Sim.TUNING.H_RANGE * sim.state.leg))))); };
  const down = q => {
    const { S, sim } = q, T = Sim.TUNING, wall = S.wall, d = { q, u: S.u, vz: S.vz, start: S.lip.exit, pace: true, even: true, peak: 0, step: 0, given: 0, flat: null };
    let v = d.from = speedOf(sim), t = 0, x = 0, e = sim._energy();
    for (let i = 0; i < 400 && S.mode === 'ground' && S.s * wall > 0; i++) {
      const was = Math.abs(S.s), leg = S.leg;
      t += step1(sim, {});
      const now = speedOf(sim), exit = S.lip.exit;
      if (d.flat === null) {
        d.peak = Math.max(d.peak, (now - v) / TICK * PACE * PACE / G); d.step = Math.max(d.step, Math.abs(now - v));
        d.given += (T.ROLL * S.load * G + T.DRAG * now * now + T.BEARING * Math.max(0, 1 - now / 3)) * now * TICK;
        d.pace = d.pace && S.pace === PACE;
        if (exit) { d.even = d.even && exit.x >= x && exit.x <= 1 && Math.abs(exit.t - t) < 1e-6; x = exit.x; }
      }
      if (d.flat === null && Math.abs(S.s) <= FLAT) { d.flat = t; d.given += sim._energy() - e; }
      v = now;
    }
    d.share = Math.sqrt(Math.max(0, 2 * d.given)); d.over = S.lip.exit;
    return d;
  };
  const back = (v, share, assist) => { const q = visit(v, share > 1 ? (S, t) => ({ grind: t > -0.05 }) : hold('grind', share), { assist, after: 6, vz: 0 }); return { exit: q.end.exit, share: down(q).share / v / Math.sqrt(Sim.TUNING.REPAY) }; };
  const exits = [true, false].map(assist => [0.3, 0.7, 2, 0.95].map(share => back(6, share, assist)));
  const near = (a, b) => Math.abs(a - b) < 0.02;
  check('coping: exits return 94, 80 and 70 % on the way down', exits.every(e => e[0].exit === 'early' && near(e[0].share, 0.8) && e[1].exit === 'perfekt' && near(e[1].share, 0.94)) &&
    [2, 3].every(i => exits[0][i].exit === 'auto' && near(exits[0][i].share, 0.8) && exits[1][i].exit === 'sketchy' && near(exits[1][i].share, 0.7)), exits.flat().map(e => `${e.exit} ${(e.share * 100).toFixed(0)} %`).join(', '));
  const upside = [[0.15, 'early'], [0.55, 'perfekt'], [0.95, 'sketchy']].map(([share, exit]) => visit(5, hold('plant', share)).end.exit === exit);
  const slam = visit(5, (S, t) => ({ plant: t > -0.05 }));
  check('plant: Invert let go early, in green, late, never', upside.every(Boolean) && slam.get('bail')[0].reason === 'lip' && !slam.end && slam.S.score === 0 && slam.S.lip.kind === null);

  // every released exit is a drop-in under gravity: each trick, both walls, both stances, slow to fast
  const mirrored = (v, input, o) => { // the same visit from the other side: the first wall, then across
    const q = { sim: Sim.create({ mode: 'frei', assist: o.assist }) }, S = q.S = q.sim.state, w = o.wall, p0 = Sim.rampPoint(S_VERT - 0.5);
    q.sim._place(w * (S_VERT - 0.5), w * Math.sqrt(v * v + 2 * G * (H - p0.y - p0.ny * 0.95)) + w * 0.02, 1); S.vz = o.vz;
    if (o.fakie) { q.sim._place(w * 0.2, w * Math.sqrt(v * v + 2 * G * H) + w * 0.4, 1); S.vz = 0; step1(q.sim, { left: true }); }
    let at = null;
    for (let i = 0; i < 900 && !q.end && S.mode !== 'bail'; i++) {
      step1(q.sim, input(S, at !== null ? S.time - at : S.s * S.u > 0 && S.mode === 'ground' ? -toLip(S) : -9));
      for (const e of q.sim.drainEvents()) { if (e.type === 'lipStart') { at = S.time; q.vz = S.vz; q.fakieIn = e.fakie === undefined ? S.lip.fakie : e.fakie; } if (e.type === 'lipEnd') q.end = e; }
    }
    return q;
  };
  for (const id in recipes) for (const assist of [true, false]) for (const wall of [1, -1]) for (const fakie of [false, true]) for (const v of [4, 6, 8]) {
    const q = mirrored(v, recipes[id], { assist, wall, fakie, vz: TRICKS[id].family === 'plant' || fakie ? 0 : 2 });
    if (!q.end) { drops.push({ id, v, none: true }); continue; }
    const rolls = q.S.fakie; drops.push(Object.assign(down(q), { id, v, fakie: q.fakieIn, rolls, wall }));
  }
  const flown = drops.filter(d => !d.none), span2 = f => [Math.min(...flown.map(f)), Math.max(...flown.map(f))];
  check('drop-in: every trick, both walls and stances', drops.length === flown.length && [1, -1].every(w => [true, false].every(f => flown.some(d => d.wall === w && d.fakie === f))), `${flown.length} exits, ${drops.length - flown.length} missing`);
  check('drop-in: from rest, at the pace of the ramp', flown.every(d => d.u === 0 && d.from < 1e-3 && d.pace && d.start && d.start.t === 0 && d.start.x === 0 && d.even && d.over === null && d.rolls === (d.id === 'rock')));
  check('drop-in: at most 2.25 g, no step in speed', flown.every(d => d.peak <= 2.25 && d.step <= 0.3), `${span2(d => d.peak).map(v => v.toFixed(2)).join(' to ')} g, step ${span2(d => d.step)[1].toFixed(2)} m/s`);
  check('drop-in: 0.75 to 0.85 s to the flat', flown.every(d => d.flat >= 0.75 && d.flat <= 0.85), span2(d => d.flat).map(v => v.toFixed(2)).join(' to ') + ' s');
  const side = visit(6, hold('grind', 0.6), { vz: 2 }), sideways = side.S.vz, held = visit(6, hold('grind', 0.6), { vz: 0 });
  for (let i = 0; i < 12; i++) step1(held.sim, { brake: true });
  const braked = down(held);
  check('drop-in: a grind keeps its drift, a brake gives the banked speed away', Math.abs(sideways) > 0.3 && braked.share < 0.35 * 6, `${sideways.toFixed(2)} m/s, ${braked.share.toFixed(2)} m/s back`);

  // the state the HUD and the renderer read
  const g1 = visit(4, hold('grind', 0.8, ['up', 'up', 'down']), { vz: 1 }), rising = g1.log.every((q, i) => !i || q.progress >= g1.log[i - 1].progress);
  const steps = g1.log.map((q, i) => i ? q.progress - g1.log[i - 1].progress : 0);
  check('lip: progress runs evenly from 0 into green', rising && Math.max(...steps) < 0.03 && g1.log[0].progress < 0.02 && g1.log.every(q => q.mode === 'grind' && q.inGreen === (q.progress >= q.green[0] && q.progress <= q.green[1])) &&
    g1.log[g1.log.length - 1].variants.join() === 'fifty,axle,fiveo,soul' && g1.S.grind.balance === 0, g1.end.length.toFixed(1) + ' m');
  const slow = visit(4, hold('grind', 0.8), { z: 3 }), carve = visit(4, hold('grind', 0.8), { z: 1, vz: 1.5 }), edge = visit(4, hold('grind', 0.8), { z: 5.5, vz: 1.5 });
  check('grind: drift decides the direction, else the middle; speed is guaranteed', slow.log[0].dir === -1 && carve.log[0].dir === 1 && edge.log[0].dir === -1 && slow.end.length > 1.5);
  const hp = visit(5, recipes.handplant).log;
  check('plant: hand on the coping, body upside down', hp.every(q => q.mode === 'lip' && q.hand && Math.abs(q.hand.x - Sim.RAMP.COPING_X) < 1e-9 && q.hand.y === H));

  // stance
  const stance = id => visit(5, recipes[id]).end.fakieNow;
  check('stance: Rock to Fakie rolls away backwards, the others forwards', stance('rock') && ['rocknroll', 'handplant', 'invert', 'deathdrop', 'fifty'].every(id => !stance(id)));
  const fakieRide = input => { // cross the flat backwards after a 180
    const sim = Sim.create({ mode: 'frei' }), S = sim.state, ev = [];
    sim._place(-2.8, 10, 1);
    for (let i = 0; i < 900 && !ev.some(e => e.type === 'lipEnd'); i++) { step1(sim, Object.assign({ left: i > 2 && i < 8 }, input(S, S.mode === 'ground' && S.s > FLAT ? -toLip(S) : S.lip.kind ? S.lip.t : -9))); ev.push(...sim.drainEvents()); }
    return ev;
  };
  const fk = fakieRide(tapAt('grind', -0.05, 0.03)), fkEnd = fk.find(e => e.type === 'lipEnd'), rockEnd = visit(5, recipes.rock).end;
  check('fakie: prefix and 25 % more', fkEnd && fkEnd.name === 'Fakie Rock to Fakie' && fkEnd.fakie && Math.abs(fkEnd.points / rockEnd.points - 1.5 / 1.25) < 0.01, fkEnd && `${rockEnd.points} → ${fkEnd.points}`);

  // points
  const pts = (id, f) => Math.abs(visit(5, recipes[id]).end.points - f) <= 1;
  check('points: stalls and plants', pts('rock', 312.5) && pts('rocknroll', 437.5) && pts('handplant', 562.5), ['rock', 'rocknroll', 'handplant', 'invert', 'deathdrop'].map(id => id + ' ' + visit(5, recipes[id]).end.points).join(', '));
  const f1 = visit(5, recipes.fifty).end, vs = visit(5, hold('grind', 0.85, ['up', 'up', 'down', 'up']));
  check('points: grinds by the metre, each switch bonus once', Math.abs(f1.points - f1.length * 200 * 1.25) <= 1 && vs.get('lipVariant').map(e => e.bonus).join() === '150,150,150,0' && vs.end.names.length === 4, `${f1.length.toFixed(2)} m ${f1.points}, ladder ${vs.end.points}`);
  const twice = run((S) => { const l = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9; return { crouch: S.mode === 'ground' && Math.abs(S.s) < FLAT, grind: l < 0.06 && l > 0.01 }; }, 14, { assist: true });
  const each = twice.events.filter(e => e.type === 'lipEnd').map(e => e.points / e.mult / (1 + (e.fakie ? 0.25 : 0) + (e.perfect ? 0.25 : 0)));
  check('points: a repeat of the previous visit pays half', each.length > 3 && Math.abs(each[0] - 250) < 2 && each.slice(1).every(v => Math.abs(v - 125) < 2), each.map(v => v.toFixed(0)).join(' '));

  // hop off
  const hopOff = (extra) => { let hop = null; return visit(7, (S, t) => {
    if (hop === null && S.lip.inGreen && S.lip.progress > 0.6) hop = S.time;
    const since = hop === null ? -1 : S.time - hop;
    return Object.assign({ grind: hop === null && t > -0.05, crouch: since >= 0 && since < 0.05 }, extra(since));
  }, { tail: 1.2 }); };
  const jump = hopOff(q => ({ left: q > 0.08 && q < 0.2 })), grabbed = hopOff(q => ({ grab: q > 0.05 && q < 0.4 }));
  const l1 = jump.get('land')[0], l2 = grabbed.get('land')[0];
  check('hop: a crouch press leaves the grind into a small air for a spin or a grab', jump.end.exit === 'hop' && jump.get('takeoff')[0].hop && l1 && l1.rotation.yaw === 180 && l1.quality === 'clean' && l2 && l2.tricks.join() === 'Safety Grab' && Math.abs(l1.u) > 0.9 * 7,
    l1 && `${m(l1.height)}, ${l1.tricks.join()}, back at ${Math.abs(l1.u).toFixed(1)} m/s`);

  // hop, 180 with a Method and back onto the coping, with arrows every 80 ms: one visit pays each trick once
  const regrind = () => {
    const sim = Sim.create({ mode: 'ruhm' }), S = sim.state, keys = ['up', 'up', 'down', 'right', 'up', 'down'], q = { chain: 0, best: 0, tops: [], gap: 9, twice: 0, ids: [] };
    let last = -9;
    step1(sim, { crouch: true });
    while (S.phase !== 'done') {
      const o = {}, t = S.lip.t - 0.02, a = airNow(S), rest = airLeft(S);
      if (S.mode === 'ground') { o.crouch = Math.abs(S.s) <= FLAT; o.grind = S.s * S.u > 0 && toLip(S) < 0.08; }
      else if (S.mode === 'grind') { o.grind = true; o.legs = t > 0.55; o.crouch = S.lip.inGreen && S.lip.progress > 0.5; if (t > 0 && t % 0.08 < 0.04) o[keys[Math.floor(t / 0.08) % 6]] = true; }
      else if (S.mode === 'air') { o.left = a > 0.02 && a < 0.1; o.grab = a > 0.03 && rest > 0.1; o.down = o.grab && a > 0.06; o.grind = rest < 0.07; }
      step1(sim, o);
      if (S.mode === 'ground' && Math.abs(S.s) < S_VERT) { q.chain = 0; q.ids = []; }
      for (const e of sim.drainEvents()) {
        if (e.type === 'takeoff' && e.hop) { q.best = Math.max(q.best, ++q.chain); q.tops[q.chain - 1] = e.predictedApex; }
        if (e.type === 'lipStart') last = -9;
        if (e.type === 'lipVariant') { q.gap = Math.min(q.gap, S.time - last); last = S.time; if (e.bonus && q.ids.includes(e.trick)) q.twice++; q.ids.push(e.trick); }
      }
    }
    return Object.assign(q, { score: S.score });
  };
  const farm = regrind();
  check('hop: two per visit, the second smaller, nothing pays twice', farm.best === 2 && farm.tops[1] < farm.tops[0] && farm.tops[0] < 0.6 && !farm.twice && farm.gap >= 0.199, `${farm.tops.map(m).join(' ')}, ${farm.gap.toFixed(2)} s between variants`);

  // grabs
  const air = (input, h) => { const q = visit(V(h || 3), (S, t) => S.mode === 'air' ? input(airNow(S), t) : {}, { air: false }), e = q.get('land')[0] || q.get('bail')[0]; return { q, e, ids: q.get('trick').map(v => v.id).join() }; };
  const grabs = {
    safety: air(t => ({ grab: t > 0.1 && t < 0.7 })), liukang: air(t => ({ grab: t > 0.1 && t < 0.7, up: t > 0.15 && t < 0.3 })),
    method: air(t => ({ grab: t > 0.1 && t < 0.7, down: t > 0.15 && t < 0.3 })), cannonball: air(t => ({ crouch: t < 0.7, grab: t > 0.25 && t < 0.7 }))
  };
  check('grabs: four ids by the second, no flip from their arrows', Object.entries(grabs).every(([id, a]) => a.ids === id && a.e.type === 'land' && a.e.grab && a.e.tricks.join() === TRICKS[id].name && a.q.S.pitch === 0), Object.values(grabs).map(a => `${a.ids} ${a.e.points}`).join(', '));
  const two = air(t => ({ grab: t > 0.1 && t < 0.8, up: t > 0.45 && t < 0.5 })), late = air((t, left) => ({ grab: t > 0.1 }));
  check('grabs: two in one air both count, held into the landing bails', two.ids === 'safety,liukang' && two.e.tricks.length === 2 && late.e.type === 'bail' && late.e.reason === 'grab' && late.q.S.grabTrick === null);

  const chord = [['up', 'liukang'], ['down', 'method']].every(([k, id]) => air(t => ({ grab: t > 0.1 && t < 0.7, [k]: t > 0.1 && t < 0.3 })).ids === id);
  const swap = air((t, left) => ({ grab: t > 0.1, up: left > -0.06 }));
  check('grabs: grab and arrow in the same tick, a late pose change still counts as held', chord && swap.e.type === 'bail' && swap.e.reason === 'grab');

  // the arrow arbiter: one press, one meaning
  const last = q => q.get('takeoff')[0];
  const free = k => visit(V(2.5), (S, t) => ({ [k]: S.mode === 'air' ? aim(S, 360, k === 'left' || k === 'right' ? 'spin' : 'flip') : t > -0.2 }), { after: 9, tail: 9, air: false });
  const arb = [];
  const meaning = (name, ok) => { if (!ok) arb.push(name); };
  for (const k of ['left', 'right', 'up', 'down']) {
    const side = k === 'left' || k === 'right', axis = side ? 'yaw' : 'flips', turn = q => q.get('land')[0].rotation[axis];
    meaning(k + ' alone throws', turn(free(k)) > 0);
    const g = visit(V(2.5), hold('grind', 0.7, [k])), carved = visit(V(2.5), (S, t) => ({ [k]: true, grind: t > -0.05 && !(S.lip.progress > 0.6) }), { tail: 0.4 });
    const sl = visit(V(2.5), hold('legs', 0.7, [k]));
    meaning(k + ' in a grind or slide is a version', g.variants.join() === { up: 'axle', down: 'soul' }[k] + '' || (side && !g.variants.length));
    meaning(k + ' on the plates', sl.variants.join() === { left: '', right: 'bsslide', up: 'backslide', down: 'fastslide' }[k] && !sl.get('pivot').length && !g.get('pivot').length);
    meaning(k + ' held into the grind is none', carved.start && !carved.variants.length && !carved.get('pivot').some(e => e.at > carved.start.at));
    const reserved = visit(9.7, (S, t) => ({ plant: true, [k]: t > -0.15 }), { after: 9, air: false }); // too fast for the plant: a plain air
    meaning(k + ' with plant held throws nothing', last(reserved) && reserved.S.yaw === 0 && reserved.S.pitch === 0 && !reserved.get('pivot').length);
    const flat = Sim.create({ mode: 'frei' }); flat._place(-2.8, 4, 1);
    for (let i = 0; i < 40; i++) step1(flat, { grind: true, [k]: i > 3 });
    meaning(k + ' with grind held is no 180', !flat.drainEvents().some(e => e.type === 'pivot'));
    if (side) {
      const sim = Sim.create({ mode: 'frei' }), S = sim.state, ev = []; sim._place(4, 11.5, 1);
      for (let i = 0; i < 400 && !ev.some(e => e.type === 'land'); i++) { step1(sim, { [k]: S.mode === 'ground' }); ev.push(...sim.drainEvents()); }
      meaning(k + ' held from the ramp hops, then spins', ev.filter(e => e.type === 'pivot').length === 1 && ev.find(e => e.type === 'land').rotation.yaw >= 180);
    }
    const grabFlip = visit(V(2.5), (S, t) => ({ grab: S.mode === 'ground', [k]: S.mode === 'air' || t > -0.2 }), { after: 9, air: false });
    meaning(k + ' with grab held is no flip', side || grabFlip.S.pitch === 0 && grabFlip.get('land').length === 1);
    const stall = visit(5, (S, t) => ({ grind: t > -0.05 && t < 0.05, [k]: t > 0.15 }));
    meaning(k + ' in a rock', stall.end.trick === (side ? 'rocknroll' : 'rock') && stall.end.names.length === 1);
    const inv = visit(5, (S, t) => ({ plant: t > -0.05 && !(S.lip.progress > 0.8), [k]: S.lip.inGreen }));
    meaning(k + ' in an Invert', inv.end.trick === (k === 'up' ? 'deathdrop' : 'invert'));
  }
  const mid = (h, f) => visit(V(h), (S, t) => S.mode === 'air' ? f(airNow(S), S) : {}, { air: false });
  const turned = q => q.get('land')[0].rotation;
  meaning('grind held in the air blocks a spin and a flip', ['left', 'up'].every(k => { const q = mid(3, a => ({ plant: true, [k]: a > 0.1 })); return !turned(q).yaw && !turned(q).flips; }));
  meaning('an arrow held through a coping key needs a new press', !turned(mid(3, a => ({ plant: a < 0.3, left: a > 0.1 }))).yaw);
  meaning('grab and left spin, grab and up do not flip', (() => { const q = mid(3, (a, S) => ({ grab: a > 0.1 && airLeft(S) > 0.1, left: a > 0.1 && a < 0.45, up: a > 0.2 })); return q.S.yaw > 1 && !q.S.pitch && q.get('trick').some(e => e.id === 'liukang'); })());
  const carried = hopOff(q => ({ left: true })), again = hopOff(q => ({ left: q < 0 || (q > 0.05 && q < 0.15) }));
  meaning('an arrow held in the grind does not spin the hop, a new press does', turned(carried).yaw === 0 && turned(again).yaw === 180);
  const spoiled = visit(5, (S, t) => ({ plant: t > -0.05 && !(S.lip.progress > 0.8), up: (t > 0.25 && t < 0.3) || S.lip.inGreen }));
  meaning('up before the green spoils the Death Drop', spoiled.end.trick === 'invert');
  const both = visit(5, (S, t) => ({ grind: t > -0.1 && t < 0.03, plant: t > -0.05 && t < 0.03 }));
  meaning('the later of grind and plant wins', both.end.trick === 'handplant');
  const once = visit(5, (S, t) => ({ grind: t > -0.05 && t < 0.05, left: t > 0.3 }), { tail: 0.6 });
  meaning('a press used for the Rock n\' Roll is no 180 later', once.end.trick === 'rocknroll' && !once.get('pivot').length);
  check('arbiter: every arrow press has one meaning', !arb.length, arb.join('; ') || 'left, right, up, down');

  // trucks (F) and plates (A)
  const plates = [];
  const say = (name, ok) => { if (!ok) plates.push(name); };
  const at = (t, a, b) => t >= a && t < b;
  const older = visit(5, (S, t) => ({ legs: S.mode === 'air' ? t < -0.1 : t > -0.31 }), { air: false, from: 5 }), [lock, pureLock] = [true, false].map(assist => visit(5, hold('legs', 0.6, null, -0.24), { assist, from: 5, air: false }));
  say('a press up to 0.28 s before the contact locks a slide', [lock, pureLock].every(q => q.start && q.start.trick === 'fsslide' && q.start.kind === 'grind'));
  say('an older hold is a leg trick', !older.start && older.get('trick').some(e => e.id === 'straddle') && older.get('land').length === 1);
  const outOf = [hold('legs', 0.6, null, -0.2), tapAt('legs', -0.05, 0.05)].map(f => visit(6, f, { air: true }));
  say('out of an air: slide and Frontside Stall, neither counts as a leg trick', outOf[0].end.trick === 'fsslide' && outOf[1].end.trick === 'fsstall' && outOf.every(q => q.start.fromAir && q.get('land')[0].quality === 'clean' && !q.get('land')[0].grab));
  say('a short hold becomes the stall', visit(5, tapAt('legs', -0.05, 0.12)).variants.join() === 'fsstall');
  const back2 = visit(5, hold('legs', 0.8, ['right', 'left']));
  say('left goes back to the Frontside Slide', back2.variants.join() === 'bsslide,fsslide' && back2.get('lipVariant').map(e => e.bonus).join() === '150,0');
  const swapTo = (first, second, arrows, o) => visit(5, (S, t) => Object.assign({ [first]: t > -0.05 && !(S.lip.progress > (o && o.drop || 0.7)), [second]: at(t, 0.25, o && o.until || 9) && !(S.lip.progress > 0.7) }, ...(arrows || []).map(([k, a]) => ({ [k]: at(t, a, a + 0.05) }))), { vz: 2 });
  const fa = swapTo('grind', 'legs', [['down', 0.5]]), af = swapTo('legs', 'grind', [['up', 0.5]]);
  say('F, then A: from the trucks to the plates, with the switch bonus', fa.variants.join() === 'fsslide,fastslide' && fa.get('lipVariant').every(e => e.bonus === 150) && fa.end.exit === 'perfekt' && fa.end.names.join() === '50-50,Frontside Slide,Fastslide');
  say('A, then F: from the plates to the trucks', af.variants.join() === 'fifty,axle' && af.end.names.join() === 'Frontside Slide,50-50,Axle Grind');
  const over = swapTo('grind', 'legs', null, { until: 0.45 }), stays = swapTo('grind', 'legs', null, { drop: 0.35 });
  say('letting go of the second letter returns to the first', over.variants.join() === 'fsslide,fifty' && over.get('lipVariant')[1].bonus === 0 && over.end.exit === 'perfekt');
  say('letting go of the first letter keeps the second', stays.variants.join() === 'fsslide' && stays.end.exit === 'perfekt');
  const chord2 = visit(5, (S, t) => ({ grind: t > -0.05 && !(S.lip.progress > 0.7), legs: at(t, 0.3, 9) && !(S.lip.progress > 0.7), right: at(t, 0.3, 0.35) }), { vz: 2 });
  say('A and an arrow in the same tick: switch, then the version', chord2.variants.join() === 'fsslide,bsslide' && chord2.log[chord2.log.length - 1].variants.length === 3);
  const lasts = [['grind', 'legs', 'fsstall'], ['legs', 'grind', 'rock'], ['legs', 'plant', 'handplant'], ['plant', 'legs', 'fsstall']].map(([a, b, id]) => visit(5, (S, t) => ({ [a]: at(t, -0.1, 0.02), [b]: at(t, -0.05, 0.02) })).end.trick === id);
  say('of two letters at the contact the later one wins', lasts.every(Boolean));
  const slideHop = visit(7, (S, t) => ({ legs: t > -0.05, crouch: S.lip.inGreen && S.lip.progress > 0.6 }), { tail: 1.2 });
  say('A held through a hop is no leg trick', slideHop.end.exit === 'hop' && slideHop.get('land')[0].quality === 'clean' && !slideHop.get('land')[0].tricks.length);
  const quiet = visit(5, (S, t) => ({ legs: t > -0.15 && t < 0.02, left: at(t, -0.1, 0) }));
  // a late A decides before the arrows do: they pick the slide, whatever was coming
  const lateA = (from, key, o, letter) => visit(6, (S, t) => ({ [letter || 'legs']: t > from && !(S.lip.progress > 0.6), [key]: at(t, -0.16, -0.06) }), o);
  const picks = { left: 'fsslide', right: 'bsslide', up: 'backslide', down: 'fastslide' };
  for (const key in picks) for (const assist of [true, false]) {
    const fall = lateA(-0.23, key, { air: true, assist }), l = fall.get('land')[0], climb = lateA(-0.23, key, { from: 5, assist });
    say(`A 230 ms and ${key} 160 ms before the contact`, [fall, climb].every(q => q.start && q.start.trick === picks[key] && q.end.names.length === 1 && !q.get('bail').length && !q.get('pivot').length && !q.get('flipBlocked').length) &&
      l.quality === 'clean' && l.rotation.yaw === 0 && l.rotation.flips === 0 && !l.tricks.length);
  }
  const chordA = visit(6, (S, t) => ({ legs: t > -0.2 && !(S.lip.progress > 0.6), right: at(t, -0.2, -0.1) }), { air: true }), pair = visit(6, (S, t) => ({ legs: t > -0.23 && !(S.lip.progress > 0.7), right: at(t, -0.16, -0.1), up: at(t, -0.08, -0.02) }), { air: true });
  say('A and an arrow in the same tick, two arrows in a row', chordA.start.trick === 'bsslide' && !chordA.S.yaw && pair.start.trick === 'bsslide' && pair.variants.join() === 'backslide');
  const early2 = visit(6, (S, t) => ({ legs: S.mode === 'air' && t > -0.6 && t < -0.1, down: S.mode === 'air' && at(t, -0.25, -0.15) }), { air: true, tail: 0 });
  const spun = visit(6, (S, t) => ({ legs: S.mode === 'air' && t > -0.95 && t < -0.1, right: S.mode === 'air' && at(t, -0.85, -0.75) }), { air: true });
  say('an older A stays a leg trick, its arrows versions and spins', !early2.start && early2.get('trick').some(e => e.id === 'straddle') && early2.get('land')[0].quality === 'clean' && spun.get('land')[0].rotation.yaw === 180);
  const axle = lateA(-0.2, 'up', { air: true }, 'grind'), rnr = visit(6, (S, t) => ({ grind: at(t, -0.065, -0.04), left: at(t, -0.035, 0) }));
  say('F takes its version along, too', axle.start.trick === 'axle' && rnr.end.trick === 'rocknroll');
  const armedAs = (key, from, o) => { const seen = new Set(); const q = visit(6, (S, t) => { if (!S.lip.kind && t < -0.01) seen.add(S.lip.pending); return { [key]: t > from && !(S.lip.progress > 0.6) }; }, o); return [...seen].join() + ' ' + q.start?.kind + ' ' + q.S.lip.pending; };
  const pend = [armedAs('legs', -0.2, { air: true }), armedAs('grind', -0.2, { air: true }), armedAs('plant', -0.1, { from: 5 }), armedAs('plant', -0.1, { air: true })];
  say('lip.pending names the armed lock ' + pend.join(' / '), pend.join(' / ') === ',slide grind null / ,grind grind null / ,plant plant null /  undefined null');
  say('an arrow with a fresh A on the ramp is no 180', !quiet.get('pivot').length && quiet.end.trick === 'fsstall');
  check('trucks and plates: locks, versions, family switch, conflicts', !plates.length, plates.join('; '));
  check('stance: Frontside Stall rolls away forwards', !visit(5, recipes.fsstall).end.fakieNow && pts('fsstall', 375));

  // lines over a whole run
  const line = (act, opts) => run(S => {
    if (S.lip.kind) return act.key ? { [act.key]: act.tap ? false : !(S.lip.inGreen && S.lip.progress > 0.7), up: !!act.up && S.lip.inGreen } : {};
    const l = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9, f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT);
    const o = { crouch: S.mode === 'ground' && (Math.abs(S.s) <= FLAT || (S.s * S.u > 0 && S.cue.release !== null && f < S.cue.release)) };
    if (act.key && l < 0.06) o[act.key] = true;
    return o;
  }, 120, Object.assign({ mode: 'ruhm', assist: true }, opts));
  const lines = { air: {}, grind: { key: 'grind' }, stall: { key: 'grind', tap: true }, plant: { key: 'plant' }, 'Death Drop': { key: 'plant', up: true } };
  const tops = {};
  for (const n in lines) { // lip speed of the last ten walls, as height
    let list = [];
    const act = lines[n], was = { u: 0, mode: '' };
    const r = line(act), sim = Sim.create({ mode: 'frei' }), S = sim.state;
    step1(sim, { crouch: true });
    while (S.time < 60) {
      const l = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9, f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT);
      const o = { crouch: S.mode === 'ground' && (Math.abs(S.s) <= FLAT || (S.s * S.u > 0 && S.cue.release !== null && f < S.cue.release)) };
      if (S.lip.kind) { if (act.key) o[act.key] = !act.tap && !(S.lip.inGreen && S.lip.progress > 0.7); o.up = !!act.up && S.lip.inGreen; } else if (act.key && l < 0.06) o[act.key] = true;
      was.u = S.u; was.mode = S.mode;
      step1(sim, o);
      if (was.mode === 'ground' && S.mode !== 'ground') list.push(was.u * was.u / 2 / G);
    }
    list = list.slice(-10);
    tops[n] = { h: list.reduce((a, b) => a + b, 0) / list.length, r };
  }
  check('line: coping tricks neither gain nor lose height', Object.values(tops).every(v => Math.abs(v.h - tops.air.h) < 0.25 && !v.r.S.result.bails), Object.entries(tops).map(([n, v]) => `${n} ${m(v.h)}`).join(', '));
  let wall = -1, up = false; // both pumps, pop and absorb; Double Backflip and Death Drop in turn
  const mixed = run(S => {
    const rise = S.mode === 'ground' && S.s * S.u > 0, a = Math.abs(S.s), f = (a - FLAT) / (S_VERT - FLAT), l = rise ? toLip(S) : 9, at = S.cue.release;
    if (rise && a > FLAT && !up) wall++;
    up = rise && a > FLAT;
    if (S.lip.kind) return { plant: true, up: S.lip.inGreen };
    if (S.mode === 'air') {
      const on = S.apex > 1.6 && aim(S, S.apex > 2.6 ? 720 : 360, 'flip');
      return { crouch: airLeft(S) < 0.06 || (on && S.apex > 2.6), up: on };
    }
    if (S.mode !== 'ground') return {};
    const crouch = rise ? (at !== null && f < at) || (f > 0.4 && l > 0.05 && l < 0.21) : a <= FLAT || a > S_VERT || (at !== null && 1 - f < at);
    return { crouch, up: wall % 2 === 0 && l < 0.2, plant: wall % 2 === 1 && l < 0.1 };
  }, 120, { mode: 'ruhm', assist: true });
  check('score: regrinding pays less than a mixed line or a spin expert', !mixed.S.result.bails && farm.score < mixed.S.score / 3 && farm.score < 150000, `${farm.score} vs ${mixed.S.score}`);
  check('line: tricks pay more than plain airs, a single one stays below gold', tops['Death Drop'].r.S.score > tops.air.r.S.score && Object.values(tops).every(v => v.r.S.result.medal !== 'gold'), Object.entries(tops).map(([n, v]) => `${n} ${v.r.S.score}`).join(', '));
  const hints = r => r.events.filter(e => e.type === 'coach' && ['grind', 'arrows', 'plant'].includes(e.id)).map(e => e.id).join(' ');
  check('coach: grind until the first one, then arrows and plant, three times each', hints(tops.air.r) === 'grind grind grind' && hints(tops.grind.r) === 'arrows arrows plant arrows plant plant', hints(tops.grind.r));
  check('pose: coping tricks are orthonormal, no jumps', Object.values(tops).every(v => v.r.orientation < 1e-6 && v.r.jump < 0.4), 'max step ' + Math.max(...Object.values(tops).map(v => v.r.jump)).toFixed(3) + ' m');
  const need = 'fifty axle fiveo soul fsslide bsslide backslide fastslide rock rocknroll toestall fsstall handplant invert deathdrop safety liukang method cannonball straddle straightleg zen spin180 backflip2'.split(' ');
  check('contract: TRICKS with name, family and points', need.every(id => TRICKS[id] && TRICKS[id].name && TRICKS[id].points > 0 && ['grind', 'slide', 'stall', 'plant', 'grab', 'air', 'spin', 'flip'].includes(TRICKS[id].family)));
}

// 11 honest landings: hold to turn, let go to stop, land straight
const HELPS = ['easy', 'real', 'pure'];
{
  const T = Sim.TUNING;
  // An air of `h` m from just below the lip. keys(t, S): real seconds since the takeoff. log: the state after every tick.
  const air = (h, keys, help) => {
    const sim = Sim.create({ mode: 'frei', help }), S = sim.state, log = [], ev = [];
    sim._place(S_LIP - 0.04, Math.sqrt(2 * G * (h + 0.04)), 1);
    while (S.mode !== 'air') step1(sim, {});
    for (let t = 0; S.mode === 'air';) {
      t += step1(sim, keys(t, S));
      if (S.mode === 'air') log.push({ t, spin: Object.assign({}, S.spin), flip: Object.assign({}, S.flip), leg: S.legTrick, grab: S.grabTrick, yaw: S.yawRate, pitch: S.pitchRate });
    }
    ev.push(...sim.drainEvents());
    const e = ev.find(q => q.type === 'land' || q.type === 'bail');
    return { S, sim, log, ev, e, q: e.quality || 'bail' };
  };
  const press = (key, from, to, tuck) => t => ({ [key]: t >= from && t < to, crouch: !!tuck && t >= from && t < to });

  // hold and release
  const long = air(4, press('left', 0.1, 9)), rate = f => Math.max(...air(4, press(f[0], 0.1, 9, f[1])).log.filter(q => q.t > 0.35 && q.t < 1).map(q => q[f[2]].rate)) / AIR_PACE;
  const rates = [['left', 0, 'spin'], ['left', 1, 'spin'], ['up', 0, 'flip'], ['up', 1, 'flip']].map(rate);
  check('turn: 7.5 and 11.9 rad/s in a spin, 1.2 and 2 turns/s in a flip', [430, 682, 432, 720].every((v, i) => Math.abs(rates[i] / v - 1) < 0.01), rates.map(v => v.toFixed(0) + '°/s').join(' '));
  check('turn: a held key never stops turning', long.log.every((q, i) => !i || q.t < 0.12 || q.spin.done > long.log[i - 1].spin.done) && long.log[long.log.length - 1].spin.done > 550 && !long.ev.some(e => /spinGoal|spinLate/.test(e.type)));
  const coast = [0, 1].map(tk => { const q = air(4, press('left', 0.1, 0.62, tk), 'pure'), at = q.log.find(v => v.t >= 0.62), end = q.log[q.log.length - 1]; return end.spin.done - at.spin.done; });
  check('turn: settles over 34° open and 55° tucked', Math.abs(coast[0] - 34) < 3 && Math.abs(coast[1] - 55) < 3, coast.map(v => v.toFixed(1) + '°').join(' '));
  const both = air(4, (t, S) => ({ left: t > 0.05 && aim(S, 360), up: t > 0.05 && aim(S, 360, 'flip') }));
  check('turn: spin and flip run side by side', both.e.quality === 'clean' && both.e.rotation.yaw === 360 && both.e.rotation.flips === 1, (both.e.tricks || []).join());
  // a tap
  const taps = [0.03, 0.08, 0.15, 0.2, 0.24].flatMap(len => HELPS.flatMap(help => [0, 1].map(tk => air(2, press('right', 0.1, 0.1 + len, tk), help))));
  const mashed = air(2, t => ({ left: t > 0.05 && t < 0.5 && t % 0.1 < 0.05 })), again = air(3.5, t => ({ left: (t > 0.05 && t < 0.12) || (t > 0.75 && t < 0.82) }));
  check('tap: under 0.25 s, open or tucked, finishes one 180, more taps add nothing until it stands', taps.every(q => q.q === 'clean' && q.e.rotation.yaw === 180) && mashed.e.rotation.yaw === 180 && again.e.rotation.yaw === 360 && again.q === 'clean');
  const press2 = air(2, (t, S) => ({ left: t > 0.1 && aim(S, 270) })), short = [0.1, 0.18].map(len => air(2, press('up', 0.1, 0.1 + len)));
  check('release: a hold let go halfway to the 360 bails, a flip let go before 90° swings back up', press2.q === 'bail' && short.every(q => q.q === 'clean' && q.S.pitch === 0 && Math.max(...q.log.map(v => v.flip.done)) > 30 && !q.e.tricks.length));

  // judging
  const judge = [];
  for (let to = 0.55; to < 1; to += 0.004) { const q = air(3, press('left', 0.05, to), 'pure'), err = q.log[q.log.length - 1].spin.err; judge.push({ err, q: q.q, e: q.e, S: q.S }); }
  check('landing: clean to 16°, sketchy to 36°, then a bail', judge.every(v => v.q === (v.err <= 16 ? 'clean' : v.err <= 36 ? 'sketchy' : 'bail')) && ['clean', 'sketchy', 'bail'].every(k => judge.some(v => v.q === k)) &&
    judge.every(v => !v.e.quality || (Math.abs(v.e.spinErr - v.err) < 0.1 && v.e.flipErr === 0 && v.e.turning === false)));
  const c = judge.find(v => v.q === 'clean'), k = judge.find(v => v.q === 'sketchy');
  check('landing: sketchy costs 5 % speed and pays 0.6 instead of 1.25', Math.abs(Math.abs(c.S.u) - Math.abs(k.S.u) - 0.05 * Math.sqrt(2 * G * 3)) < 0.1 && Math.abs(k.e.points / c.e.points - 0.6 / 1.25) < 0.01);
  const into = [0, 1].map(tk => { const n = { clean: 0, sketchy: 0, bail: 0 }; for (let h = 1.6; h < 4.9; h += 0.05) for (const key of ['left', 'up']) { const q = air(h, press(key, 0.05, 9, tk)); n[q.q]++; if (q.e.quality && !q.e.turning) n.clean++; } return n; });
  check('landing: held into the ground bails most of the time and is never clean', into.every(n => !n.clean && n.bail > 1.3 * n.sketchy), JSON.stringify(into));
  // multiplier and clock over a run: three clean 180s, a sketchy landing, a bail
  {
    const sim = Sim.create({ mode: 'ruhm' }), S = sim.state, seen = [];
    let n = -1, was = '';
    step1(sim, { crouch: true });
    while (seen.length < 5 && S.phase === 'run') {
      if (S.mode === 'air' && was !== 'air') n++;
      was = S.mode;
      const t = airNow(S), before = { mult: S.mult, left: S.timeLeft };
      step1(sim, S.mode === 'air' ? { left: t > 0.05 && (n < 3 ? t < 0.13 : S.spin.stop < (n === 3 ? 206 : 268)) } : { crouch: true });
      const e = sim.drainEvents().find(q => q.type === 'land' || q.type === 'bail');
      if (e) seen.push({ q: e.quality || 'bail', from: before.mult, to: S.mult, line: S.line, clock: before.left - S.timeLeft });
    }
    check('landing: sketchy takes one multiplier step, a bail all of them and 1 s', seen.map(v => v.q).join() === 'clean,clean,clean,sketchy,bail' && seen[3].from === 2.5 && seen[3].to === 2 && seen[3].line === 0 && seen[4].to === 1 && Math.abs(seen[4].clock - 1 - TICK / AIR_PACE) < DT, seen.map(v => `${v.q} ×${v.to}`).join(', '));
  }

  // the needle: what the state promises for a release now is what the landing gives
  // on the way the turn only ever gets slower: no pull of the magnet shows as a jerk (a tapped 180 and a flip under 90° have their own rules)
  let worst = 0, wrong = 0, count = 0, rises = 0, eased = 0;
  for (const help of HELPS) for (const h of [0.6, 1.1, 1.9, 2.7, 3.6, 4.8]) for (const key of ['left', 'up']) for (const tk of [0, 1]) for (const from of [0, 0.2]) for (let to = from + 0.01; to < 1.4; to += 0.037) {
    const q = air(h, press(key, from, to, tk), help), p = q.log.find(v => v.t >= to); // the last tick with the key held
    if (!p) continue;
    const o = key === 'up' ? p.flip : p.spin;
    count++;
    if (to - from > 0.27 && o.done > 90) {
      const rates = q.log.filter(v => v.t >= p.t).map(v => key === 'up' ? v.pitch : v.yaw);
      eased++;
      if (rates.some((v, i) => i && (v > 0 ? v > rates[i - 1] + 1e-9 : -v > rates[0]))) rises++;
    }
    if (o.grade !== q.q || (q.e.quality && o.err !== undefined && Math.abs(o.err - (key === 'up' ? q.e.flipErr : q.e.spinErr)) > 2)) wrong++;
    if (q.e.quality) worst = Math.max(worst, Math.abs(o.err - (key === 'up' ? q.e.flipErr : q.e.spinErr)));
  }
  check('needle: stop, err and grade are the landing after a release', !wrong && worst < 2, `${count} releases, ${wrong} wrong, worst ${worst.toFixed(2)}°`);
  check('release: the rate never rises on the way to the stop, at any help level', !rises && eased > 1500, `${eased} releases, ${rises} with a rise`);
  // flow of a 2 m air, the arrow pressed before the lip: the turn is over well before the touchdown (real seconds)
  const flow = [['left', 360, 0], ['left', 540, 1]].map(([key, target, tk]) => {
    const sim = Sim.create({ mode: 'frei' }), S = sim.state;
    sim._place(S_LIP - 0.3, Math.sqrt(2 * G * 2.3), 1);
    let at = null, stop = 0, peak = 0, q = 0, end = null;
    while (!end) {
      const air = S.mode === 'air', on = !air || S.spin.stop < target - 1;
      step1(sim, { [key]: on, crouch: air && on && !!tk });
      if (S.mode === 'air') { if (at === null) at = S.time; if (S.yaw !== q) stop = S.time - at; q = S.yaw; peak = Math.max(peak, S.spin.rate); }
      end = sim.drainEvents().find(e => e.type === 'land' || e.type === 'bail');
    }
    return { q: end.quality, stop, rest: S.time - at - stop, peak };
  });
  check('flow: open 360 and tucked 540 settle 0.25 s before the touchdown at 2 m', flow.every(f => f.q === 'clean' && f.stop < 0.95 && f.rest >= 0.25) && flow[0].peak <= 560, flow.map(f => `${f.stop.toFixed(2)} s, settled ${f.rest.toFixed(2)} s, ${f.peak.toFixed(0)}°/s`).join('; '));
  const run1 = air(3, press('left', 0.05, 0.6)), mid = run1.log[40], done = run1.log[run1.log.length - 1];
  check('needle: fields and the old names', mid.spin.dir === 1 && mid.spin.rate > 400 && mid.spin.stop > mid.spin.done && done.spin.rate === 0 && run1.log.every(q => q.spin.target === Math.round(q.spin.stop / 180) * 180 && q.spin.aligned === (q.spin.grade === 'clean') && !('late' in q.spin)) &&
    run1.S.spin.stop === 0 && run1.S.flip.grade === 'clean');
  const maps = [[{}, 'real'], [{ assist: true }, 'real'], [{ assist: false }, 'pure'], [{ help: 'easy' }, 'easy'], [{ help: 'pure', assist: true }, 'pure'], [{ help: 'x' }, 'real']];
  check('help: easy, real and pure, the old switch still counts', maps.every(([o, v]) => Sim.create(o).state.help === v));

  // Players who want the needle in the middle and let go with a normal error of σ ms, at 1 to 4 m. Every release tick within
  // ±0.42 s is flown once and weighted with the error distribution: the expected value of a Monte-Carlo, without its noise.
  // Each turn is ridden open if that leaves 0.1 s of air, else tucked. A tap is a press of 0.1 s with the same error.
  const when = {}, moment = (key, target, tk) => when[key + target + tk] || (when[key + target + tk] = (air(4.8, press(key, 0.05, 9, tk), 'pure').log.find(q => q[key === 'up' ? 'flip' : 'spin'].stop >= target) || { t: 9 }).t);
  const span = h => airTime({ apex: h }), isTap = name => name === '180 tap';
  const goals = [['180 tap', 'left', 180], ['360', 'left', 360], ['540', 'left', 540], ['720', 'left', 720], ['flip', 'up', 360], ['double flip', 'up', 720]];
  const sweep = (name, key, target, help, style) => { // style: only this one, tucked 1 or open 0
    const list = [];
    for (let h = 1; h <= 4; h += 0.5) {
      if (key === 'up' && h < 1.6) continue;
      const tk = isTap(name) || moment(key, target, 0) + 0.1 <= span(h) ? 0 : 1;
      if (!isTap(name) && (moment(key, target, tk) + 0.1 > span(h) || (style !== undefined && style !== tk))) continue;
      const mid = isTap(name) ? 0.15 : moment(key, target, tk), step = TICK / AIR_PACE * (help === 'real' ? 1 : 2);
      for (let e = -51 * TICK / AIR_PACE; e < 0.43; e += step) list.push({ e, q: air(h, press(key, 0.05, Math.max(0.06, mid + e), tk), help).q });
    }
    return sigma => {
      const n = { clean: 0, sketchy: 0, bail: 0 }, w = sigma / 1000;
      for (const v of list) n[v.q] += Math.exp(-0.5 * (v.e / w) ** 2);
      const all = n.clean + n.sketchy + n.bail;
      return { landed: 100 * (all - n.bail) / all, text: ['clean', 'sketchy', 'bail'].map(q => String(Math.round(100 * n[q] / all)).padStart(3)).join('/') };
    };
  };
  const mc = {}, lines = table.mc = [];
  for (const [name, key, target] of goals) {
    const real = sweep(name, key, target, 'real'), row = mc[name] = { 40: real(40), 80: real(80), 130: real(130), easy: sweep(name, key, target, 'easy')(80), pure: sweep(name, key, target, 'pure')(80) };
    lines.push(name.padEnd(13) + [40, 80, 130, 'easy', 'pure'].map(q => row[q].text.padStart(14)).join(''));
  }
  const range = { '180 tap': [95, 100], 360: [78, 86], 540: [55, 70], 720: [40, 60], flip: [72, 88], 'double flip': [32, 55] };
  for (const name in range) check(`players: σ 80 ms lands a ${name} in ${range[name].join(' to ')} %`, mc[name][80].landed >= range[name][0] && mc[name][80].landed <= range[name][1], mc[name][80].landed.toFixed(1) + ' %');
  const styles = [0, 1].map(tk => sweep('540', 'left', 540, 'real', tk)(80).landed);
  const pro = sweep('720', 'left', 720, 'real', 1)(40);
  check('players: σ 40 ms lands a tucked 720 in 70 % or more', pro.landed >= 70, `${pro.landed.toFixed(1)} %; σ 80 ms, 540: open ${styles[0].toFixed(0)} %, tucked ${styles[1].toFixed(0)} %`);
  const sum = k => goals.slice(1).reduce((a, g) => a + mc[g[0]][k].landed, 0) / 5;
  check('players: easy forgives more, pure less', sum('easy') > sum(80) + 7 && sum('pure') < sum(80) - 4, ['easy', 80, 'pure'].map(k => sum(k).toFixed(0) + ' %').join(' '));

  // leg tricks: A in the air, one letter at a time
  const held = (h, f) => { const q = air(h, f); q.ids = q.ev.filter(e => e.type === 'trick').map(e => e.id).join(); return q; };
  const w = (t, a, b) => t >= a && t < b;
  const legs = { straddle: held(3, t => ({ legs: w(t, 0.1, 0.8) })), straightleg: held(3, t => ({ legs: w(t, 0.1, 0.8), up: w(t, 0.12, 0.2) })), zen: held(3, t => ({ legs: w(t, 0.1, 0.8), down: w(t, 0.1, 0.2) })) };
  check('legs: Straddle, Straight Leg and Zen Air by the second, no flip', Object.entries(legs).every(([id, q]) => q.ids === id && q.q === 'clean' && q.S.pitch === 0 && q.log.some(v => v.leg === id && v.grab === null) && q.S.legTrick === null), Object.values(legs).map(q => q.e.points).join(' '));
  const stuck = held(3, t => ({ legs: t > 0.1 })), small = held(0.9, t => ({ legs: t > 0.1 }));
  check('legs: held into the landing bails, on a small air it is sketchy', stuck.q === 'bail' && stuck.e.reason === 'grab' && small.q === 'sketchy');
  const swap = held(4, t => ({ legs: w(t, 0.1, 1.1), grab: w(t, 0.4, 0.8), down: w(t, 0.5, 0.55) }));
  check('letters: the later of A and S counts, the other one comes back', swap.log.every(v => !v.leg || !v.grab) && swap.ids === 'straddle,method' && swap.log.some(v => v.t > 0.82 && v.leg === 'straddle'), swap.ids);
  const pairs = [];
  for (const letter of ['legs', 'grab']) for (const key of ['left', 'right', 'up', 'down']) {
    const late = held(3, t => ({ [letter]: w(t, 0.1, 0.8), [key]: w(t, 0.2, 0.3) })), first = held(3, (t, S) => ({ [key]: t > 0.05 && aim(S, 360, key === 'left' || key === 'right' ? 'spin' : 'flip'), [letter]: w(t, 0.3, 0.7) }));
    const side = key === 'left' || key === 'right';
    if (side ? late.e.rotation.yaw !== 180 || first.e.rotation.yaw !== 360 : late.S.pitch !== 0 || !late.ids.includes({ legsup: 'straightleg', legsdown: 'zen', grabup: 'liukang', grabdown: 'method' }[letter + key]) || first.e.rotation.flips !== 1) pairs.push(letter + ' + ' + key);
    if (![late, first].every(q => q.q === 'clean' && q.e.grab)) pairs.push(letter + ' + ' + key + ' not clean');
  }
  check('letters: held first, up / down are versions and left / right spin; a turn begun before goes on', !pairs.length, pairs.join(', '));
}

// Players with a timing error of σ seconds on every release, pop, lock and exit.
function noisyPlayers() {
  const random = seed => {
    let x = seed * 7919 % 2147483647;
    const r = () => (x = x * 16807 % 2147483647) / 2147483647;
    r();
    return { r, g: () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()) };
  };
  const memo = {};
  // real seconds after the takeoff at which letting go stops at `target`, for a turn begun at 0.05 s
  const moment = (axis, target, tuck) => {
    const id = axis + target + !!tuck;
    if (memo[id]) return memo[id];
    const sim = Sim.create({ mode: 'frei', help: 'pure' }), S = sim.state;
    sim._place(S_LIP - 0.04, Math.sqrt(2 * G * 4.84), 1);
    while (S.mode !== 'air') step1(sim, {});
    let t = 0;
    while (S[axis].stop < target) t += step1(sim, { [axis === 'spin' ? 'left' : 'up']: t >= 0.05, crouch: !!tuck });
    return memo[id] = t;
  };
  const fits = (S, axis, target, tuck) => moment(axis, target, tuck) + 0.1 < airTime(S);
  const tap = { axis: 'spin', key: 'left', tap: true };
  const spin = (S, tuck, max) => { for (let target = max; target > 180; target -= 180) if (fits(S, 'spin', target, tuck)) return { axis: 'spin', key: 'left', target, tuck }; return tap; };
  const share = s => (Math.abs(s) - FLAT) / (S_VERT - FLAT);
  // o.wall(r): plan for the next lip {lip, arrows, swap}; o.air(r, S): plan for the air {key, target, tuck, pose, version}
  const play = (sigma, o) => seed => {
    const { r, g } = random(seed), sim = Sim.create({ mode: 'ruhm' }), S = sim.state;
    let was = '', side = 0, wall = {}, air = null, green = null, e = {};
    step1(sim, { crouch: true });
    while (S.phase !== 'done') {
      const i = {}, out = S.s * S.u > 0, now = out ? Math.sign(S.s) : 0, f = share(S.s), cue = S.cue.release, shifted = err => share(Math.abs(S.s) - Math.abs(S.u) * (out ? 1 : -1) * err * PACE);
      if (now && now !== side) { wall = o.wall ? o.wall(r) : {}; e = { rise: g() * sigma, fall: g() * sigma, pop: 0.05 + g() * sigma, exit: g() * sigma }; }
      if (now) side = now;
      if (S.mode === 'ground') {
        if (o.pump === 'held') i.crouch = true;
        else if (out || f <= 0) i.crouch = f <= 0 || (cue !== null && shifted(e.rise) < cue) || (!!o.pop && f > 0.4 && toLip(S) > e.pop && toLip(S) < e.pop + 0.16);
        else i.crouch = Math.abs(S.s) > S_VERT || (o.pump === 'both' && cue !== null && 1 - shifted(e.fall) < cue);
        if (wall.lip && out && toLip(S) < Math.max(0.02, 0.07 + e.exit / 2)) i[wall.lip] = true;
      } else if (S.mode === 'air') {
        if (was !== 'air') {
          air = wall.lip ? null : o.air(r, S);
          if (air) { const from = 0.05 + (air.tap ? 0.2 * r() : 0); air = Object.assign({ from, to: air.tap ? from + Math.max(0.03, 0.1 + g() * sigma) : moment(air.axis, air.target, air.tuck) + g() * sigma, soft: 0.06 + g() * sigma }, air); }
        }
        const t = airNow(S), left = airLeft(S);
        if (air) {
          if (t >= air.from && t < air.to) { i[air.key] = true; i.crouch = !!air.tuck; }
          if (air.pose && t > 0.12 && left > Math.max(0.05, 0.2 + e.exit)) i[air.pose] = true;
          if (air.version && t > 0.2 && t < 0.28) i[air.version] = true;
        }
        if (o.tucked) i.crouch = true;
        if (o.soft && left < (air ? air.soft : 0.06)) i.crouch = true;
      } else if (S.mode === 'grind' || S.mode === 'lip') {
        const t = S.lip.t, ready = S.mode === 'lip' ? S.lip.inGreen : S.lip.progress > 0.6;
        green = ready ? green === null ? S.time : green : null;
        const over = green !== null && S.time - green > Math.max(0, 0.1 + e.exit);
        if (S.mode === 'lip') { i.plant = true; i.up = over; } else if (!over) {
          i[wall.lip] = true;
          (wall.arrows || []).forEach((k, n) => { if (t > 0.2 + n * 0.22 && t < 0.28 + n * 0.22) i[k] = true; });
          if (wall.swap && t > 0.65) i[wall.swap] = true;
        }
      }
      was = S.mode;
      step1(sim, i); sim.drainEvents();
    }
    return { score: S.score, medal: S.result.medal, bails: S.result.bails };
  };
  const mash = (keys, pump) => seed => {
    const { r } = random(seed), sim = Sim.create({ mode: 'ruhm' }), S = sim.state, on = {}, next = {};
    step1(sim, { crouch: true });
    for (let t = 0; S.phase !== 'done';) {
      const i = {};
      for (const k of keys) { if (t >= (next[k] || 0)) { on[k] = !on[k]; next[k] = t + 0.04 + r() * (on[k] ? 0.35 : 0.6); } i[k] = on[k]; }
      if (pump) i.crouch = S.mode === 'ground' && (share(S.s) <= 0 || (S.s * S.u > 0 && S.cue.release !== null && share(S.s) < S.cue.release));
      t += step1(sim, i); sim.drainEvents();
    }
    return { score: S.score, medal: S.result.medal, bails: S.result.bails };
  };
  const arrows = ['left', 'right', 'up', 'down'], letters = ['grab', 'legs', 'grind', 'plant'];
  return {
    // taps 180s; keeps Space down all the time, so every air is tucked
    'Space held, taps': play(0.08, { pump: 'held', tucked: true, air: () => tap }),
    // the same, but lets go of Space in the air and presses it again on landing
    'Space on the ramp, taps': play(0.08, { pump: 'held', air: () => tap }),
    // times one pump, spins 360s, and grinds at every fourth lip
    intermediate: play(0.08, { pump: 'one', wall: r => r() < 0.25 ? { lip: 'grind', arrows: ['up'] } : {}, air: (r, S) => spin(S, false, 360) }),
    // both pumps, pop and soft landing; tucked spins, flips, grabs, leg tricks, grinds, slides and Death Drops
    expert: play(0.04, {
      pump: 'both', pop: true, soft: true,
      wall: r => { const q = r(); return q < 0.15 ? { lip: 'plant' } : q < 0.35 ? { lip: 'grind', arrows: ['up', 'up'], swap: 'legs' } : q < 0.45 ? { lip: 'legs', arrows: ['up', 'down', 'right'] } : {}; },
      air: (r, S) => {
        const q = r();
        if (q < 0.45) return spin(S, true, 720);
        if (q < 0.6) return Object.assign({ pose: 'legs', version: 'down' }, spin(S, false, 360));
        if (q < 0.8 && fits(S, 'flip', 720, true)) return { axis: 'flip', key: 'up', target: 720, tuck: true };
        return fits(S, 'flip', 360, false) ? { axis: 'flip', key: r() < 0.5 ? 'up' : 'down', target: 360, pose: 'grab' } : spin(S, true, 540);
      }
    }),
    'random keys': mash(['crouch', ...arrows, ...letters]),
    'random keys, timed pump': mash([...arrows, ...letters], true),
    'random arrows, timed pump': mash(arrows, true)
  };
}

// Whole runs of players with timing errors, and of keys pressed at random. Seeds 1 to RUNS, more with: node sim.test.cjs 200
{
  const RUNS = +process.argv[2] || 40, bot = noisyPlayers();
  const tally = {}, out = table.players = [];
  for (const name in bot) {
    const list = Array.from({ length: RUNS }, (_, i) => bot[name](i + 1)), score = list.map(r => r.score).sort((a, b) => a - b), q = p => score[Math.min(RUNS - 1, Math.floor(p * RUNS))];
    const share = medal => list.filter(r => ['bronze', 'silber', 'gold'].indexOf(r.medal) >= ['bronze', 'silber', 'gold'].indexOf(medal)).length / RUNS;
    tally[name] = { bronze: share('bronze'), silber: share('silber'), gold: share('gold') };
    out.push(name.padEnd(26) + [q(0.1), q(0.5), q(0.9)].map(v => String(v).padStart(9)).join('') + '   ' + ['bronze', 'silber', 'gold'].map(k => `${k} ${Math.round(share(k) * 100)} %`).join(', ') + `, bails ${(list.reduce((a, r) => a + r.bails, 0) / RUNS).toFixed(1)}`);
  }
  check('medals: held Space with taps earns bronze and no silver', tally['Space held, taps'].bronze === 1 && !tally['Space held, taps'].silber);
  check('medals: silver for the intermediate, gold for the expert', tally['Space on the ramp, taps'].bronze === 1 && !tally['Space on the ramp, taps'].gold && tally.intermediate.silber > 0.7 && tally.intermediate.gold < 0.05 && tally.expert.gold > 0.6,
    `${tally.intermediate.silber * 100} %, ${tally.expert.gold * 100} %`);
  check('medals: random keys never reach gold', ['random keys', 'random keys, timed pump', 'random arrows, timed pump'].every(k => !tally[k].gold));
}

// 12 the pace of the air, the breath on the coping, and what the renderer blends
{
  // today's ramp: from lip to lip on the ramp, real seconds. The air may be tuned, this may not.
  const crossing = (assist, v) => { const sim = Sim.create({ mode: 'frei', assist }), S = sim.state; sim._place(-S_LIP, v, 1); while (S.s < S_VERT && S.time < 9) step1(sim); return S.time; };
  const ramp = [[false, 6, 1.4038], [false, 7.5, 1.3077], [true, 7.5, 1.25], [true, 9, 1.1218]].map(([assist, v, was]) => crossing(assist, v) / was);
  check('ramp: wall to wall as before within 1 %', ramp.every(v => Math.abs(v - 1) < 0.01), ramp.map(v => (v * 100).toFixed(1) + ' %').join(' '));

  // the air on the run clock, and the sum of the ticks against the integral worked out at the top
  const airs = [0.15, 0.4, 1.8, 2.5, 3.3].map(h => {
    const sim = Sim.create({ mode: 'ruhm', help: 'pure' }), S = sim.state;
    sim._place(S_LIP - 0.04, Math.sqrt(2 * G * (h + 0.04)), 1);
    while (S.mode !== 'air') step1(sim);
    const t0 = S.time, clock = S.timeLeft, want = airTime(S), paces = [S.pace];
    while (S.mode === 'air') { step1(sim); if (S.mode === 'air') paces.push(S.pace); }
    return { h: S.apex, t: S.time - t0, clock: clock - S.timeLeft, want, slow: Math.min(...paces), ends: Math.min(paces[0], paces[paces.length - 1]), after: S.pace, step: Math.max(...paces.map((v, i) => i ? Math.abs(v - paces[i - 1]) : 0)) };
  });
  check('air: 1.10 to 1.20 s at 1.8 m, on the clock, too', airs[2].t >= 1.1 && airs[2].t <= 1.2 && airs.every(v => Math.abs(v.t - v.clock) < 1e-9 && Math.abs(v.t - v.want) < 0.01), airs.map(v => `${m(v.h)} ${v.t.toFixed(2)} s`).join(', '));
  check('air: the pace blends at both ends', airs.slice(2).every(v => v.slow === AIR_PACE) && airs.every(v => v.ends > PACE - 0.02 && v.after === PACE && v.step < 0.03));

  // leaving the coping
  const leave = hop => {
    const sim = Sim.create({ mode: 'frei' }), S = sim.state, log = [], z = [];
    sim._place(S_LIP - 0.3, 7, 1); S.vz = 2.5;
    let end = null, at = 0, lock = 0;
    for (let i = 0; i < 400; i++) {
      const done = S.lip.kind && S.lip.progress > 0.6;
      step1(sim, { grind: !end && (hop || !done), crouch: hop && !!done });
      if (S.mode === 'grind') { if (!z.length) lock = S.time; z.push({ t: S.time - lock, len: S.grind.length }); }
      for (const e of sim.drainEvents()) if (e.type === 'lipEnd') { end = e; at = S.time; }
      if (end) log.push({ t: S.time - at, v: Math.abs(S.u) * S.pace, u: Math.abs(S.u), pace: S.pace, mode: S.mode });
      if (end && S.time - at > 0.25) break;
    }
    return { end, log, z };
  };
  const out = leave(false), hopped = leave(true), sits = Math.max(...out.z.filter(q => !q.len).map(q => q.t));
  check('drop-in: starts at once, a hop has none', out.end.exit === 'perfekt' && out.log[0].u < 0.2 && out.log[out.log.length - 1].u > 2 && out.log.every((q, i) => q.pace === PACE && (!i || q.u > out.log[i - 1].u)) &&
    hopped.end.exit === 'hop' && hopped.log.every(q => q.mode === 'air' && q.pace >= AIR_PACE), `${out.log[out.log.length - 1].u.toFixed(1)} m/s after 0.25 s`);
  check('grind: sits 20 to 50 ms before it moves', sits >= 0.02 && sits <= 0.05, (sits * 1000).toFixed(0) + ' ms');

  // frame rates: the same keys on the same 1/30 s give the same ticks
  const keysAt = k => ({ crouch: k % 60 < 34, left: k % 47 < 9, up: k % 71 < 7, grab: k % 53 > 45, grind: k % 90 > 60, legs: k % 131 > 118, plant: k % 97 > 90 });
  const ridden = hz => { const sim = Sim.create({ mode: 'ruhm' }), ev = []; for (let k = 0; k < 3000; k++) for (let i = 0; i < hz / 30; i++) { sim.step(1 / hz, keysAt(k)); ev.push(...sim.drainEvents()); } return JSON.stringify([ev, Object.assign({}, sim.state, { alpha: 0 })]); };
  const rides = [30, 60, 120].map(ridden);
  check('determinism: 30, 60 and 120 Hz play the same run', rides[0] === rides[1] && rides[1] === rides[2] && JSON.parse(rides[0])[0].filter(e => e.type === 'takeoff').length > 5 && JSON.parse(rides[0])[1].phase === 'done');

  // state.prev and state.alpha
  const fresh = Sim.create({}).state, sim = Sim.create({ mode: 'frei' }), S = sim.state, pose = () => JSON.stringify({ pos: S.pos, n: S.n, fwd: S.fwd, yaw: S.yaw, pitch: S.pitch, com: S.com });
  sim._place(S_LIP - 0.3, 7, 1);
  let same = true, range = true, big = 0, seen = null;
  for (let i = 0; i < 400; i++) { const was = pose(), air = S.mode === 'air'; step1(sim, { left: i < 60 }); if (S.mode === 'air' && !air) continue; same = same && JSON.stringify(S.prev) === was; }
  const tick = TICK / S.pace; sim.step(tick * 0.5, {}); const half = S.alpha;
  for (let i = 0; i < 1200; i++) {
    sim.step(1 / 60, { crouch: S.mode === 'ground' && Math.abs(S.s) < FLAT, left: i % 200 < 40 });
    range = range && S.alpha >= 0 && S.alpha <= 1;
    const at = ['x', 'y', 'z'].map(k => S.prev.com[k] + (S.com[k] - S.prev.com[k]) * S.alpha);
    if (seen) big = Math.max(big, Math.hypot(...at.map((v, k) => v - seen[k])));
    seen = at;
  }
  check('renderer: state.prev is the tick before, state.alpha the way into the next', ['pos', 'n', 'fwd', 'com'].every(k => ['x', 'y', 'z'].every(a => fresh.prev[k][a] === fresh[k][a])) && fresh.prev.yaw === 0 && fresh.prev.pitch === 0 && fresh.alpha === 0 && same && Math.abs(half - 0.5) < 1e-6 && range && big < 0.35,
    `alpha ${half.toFixed(2)}, largest step at 60 Hz ${big.toFixed(2)} m`);
}

// 13 a bail costs momentum: the way back into the air after one bail, by riding style
{
  const inside = S => { const f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT); return S.s * S.u > 0 ? f : 1 - f; };
  const pump = both => S => S.mode === 'ground' ? { crouch: Math.abs(S.s) <= FLAT || (S.cue.release !== null && (S.s * S.u > 0 || both) && inside(S) < S.cue.release) } : {};
  const styles = { idle: passive, hold: () => ({ crouch: true }), one: pump(false), both: pump(true) };
  const after = (h, help, style) => { // h: height of the air that bails, 0 for an Invert held too long
    const sim = Sim.create({ mode: 'frei', help }), S = sim.state, airs = [];
    sim._place(S_LIP - 1e-6, h ? Math.sqrt(2 * G * h) : 6, 1);
    let at = null, roll = 0;
    while (airs.length < 3 && S.time < 14) {
      step1(sim, at !== null ? styles[style](S) : h ? { grab: S.mode === 'air' } : { plant: true });
      for (const e of sim.drainEvents()) {
        if (e.type === 'bail') at = S.time;
        if (e.type === 'recover') roll = Math.abs(S.u);
        if (e.type === 'takeoff' && at !== null) airs.push({ t: S.time - at, h: e.predictedApex });
      }
    }
    return { airs, roll };
  };
  const heights = [0, 1.05, 1.5, 2, 2.5, 3, 3.5, 4, 4.9], lines = [];
  const all = ['easy', 'real'].flatMap(help => heights.map(h => Object.fromEntries(Object.keys(styles).map(k => [k, after(h, help, k)]))));
  const span = f => { const v = all.flatMap(f); return [Math.min(...v), Math.max(...v)]; }, text = q => q.map(v => v.toFixed(2)).join(' to '), within = (q, a, b) => q[0] >= a && q[1] <= b;
  const roll = span(q => q.hold.roll), next = span(q => [q.hold, q.one, q.both].map(v => v.airs[0].t)), first = span(q => [q.one, q.both].map(v => v.airs[0].h)), second = span(q => q.both.airs[1].h), idle = span(q => q.idle.airs[0].t);
  check('bail: next air 1.9 to 2.4 s after it for holders and pumpers', within(next, 1.9, 2.4) && within(roll, 5, 6.8), `${text(next)} s, rolling at ${text(roll)} m/s`);
  check('bail: the first pumped air is 1 to 1.5 m, the second one of both pumps over 2.7 m', within(first, 1, 1.5) && second[0] >= 2.7, `${text(first)} m, ${text(second)} m`);
  check('bail: idle riders are in the air within 6 s and never above anyone who tries', idle[1] < 6 && all.every(q => ['hold', 'one', 'both'].every(k => q[k].airs.every((v, i) => v.h >= q.idle.airs[i].h - 0.01))), text(idle) + ' s');
  // the crouch key at the bail and during the slide: nothing beats a timed pump after getting up, and letting go early never beats holding on
  const slides = { hold: () => true, release: (t, down) => down && t < 0.4, tap: t => t > 0.3 && t < 0.4, hammer: t => t % 0.1 < 0.05 };
  const nextAir = (h, help, spin, down, slide, then) => { // spin: bail by turning too far, tucked with the key down; else by a held grab
    const sim = Sim.create({ mode: 'frei', help }), S = sim.state;
    sim._place(S_LIP - 1e-6, Math.sqrt(2 * G * h), 1);
    let at = null, up = false;
    while (S.time < 14) {
      const t = S.time - at, keep = slides[slide](t, down);
      step1(sim, at === null ? { left: spin && S.mode === 'air' && S.spin.stop < 270, grab: !spin && S.mode === 'air', crouch: down && (S.mode === 'air' || !spin) } : { crouch: up && then ? !!styles[then](S).crouch : keep });
      for (const e of sim.drainEvents()) { if (e.type === 'bail') at = S.time; if (e.type === 'recover') up = true; if (e.type === 'takeoff' && at !== null) return e.predictedApex; }
    }
    return 0;
  };
  const cases = [];
  for (const help of ['easy', 'real']) for (const h of [1.05, 1.5, 2, 2.5, 3, 3.5, 4, 4.9]) for (const spin of [false, true]) for (const down of [true, false]) {
    const q = { help, h, spin, down, timed: nextAir(h, help, spin, down, 'hold', 'one') };
    for (const k in slides) { q[k] = nextAir(h, help, spin, down, k); q[k + ' then nothing'] = nextAir(h, help, spin, down, k, 'idle'); }
    cases.push(q);
  }
  const names = Object.keys(slides).flatMap(k => [k, k + ' then nothing']), top = k => Math.max(...cases.map(q => q[k]));
  check('bail: no key play in the slide beats a timed pump after it', cases.every(q => q.timed > 1 && names.every(k => q[k] <= q.timed + 0.01)), names.map(k => `${k} ${top(k).toFixed(2)}`).join(', ') + ' m');
  check('bail: letting go during the slide never beats holding on', cases.every(q => q.hold > 0.6 && q.release <= q.hold + 0.01 && q.tap <= q.hold + 0.01), `${cases.length} bails`);
  // height, style: rolling speed, time and height of the first air, height of the second
  const pure = [[0, 'both', 7.8277, 1.9615, 0.2447, 2.1789], [1.5, 'one', 7.7657, 2.0064, 0.1807, 0.6003], [3, 'both', 8.0532, 1.8526, 0.4429, 2.3071], [4.5, 'one', 8.3554, 1.7756, 0.5127, 0.9314]].map(([h, style, ...was]) => { const q = after(h, 'pure', style), now = [q.roll, q.airs[0].t, q.airs[0].h, q.airs[1].h]; return Math.max(...now.map((v, i) => Math.abs(v - was[i]))); });
  check('bail: pure keeps its own values', pure.every(v => v < 0.002), pure.map(v => v.toFixed(4)).join(' '));
}

// 14 the end of a run: last trick, lock, outro
{
  const T = Sim.TUNING, was = { RUN_TIME: T.RUN_TIME, END_T: T.END_T }, NAMES = ['crouch', 'left', 'right', 'up', 'down', 'grab', 'legs', 'grind', 'plant', 'brake'];
  const dice = seed => { let v = seed * 7919 + 1; return () => (v = v * 16807 % 2147483647) / 2147483647; };
  const keys = roll => { const on = {}, next = {}; return t => { for (const k of NAMES) if (t >= (next[k] || 0)) { on[k] = !on[k]; next[k] = t + 0.05 + roll() * (on[k] ? 0.35 : 0.7); } return Object.assign({}, on); }; };
  const pump = S => S.mode === 'ground' && (Math.abs(S.s) <= FLAT || (S.s * S.u > 0 && S.cue.release !== null && (Math.abs(S.s) - FLAT) / (S_VERT - FLAT) < S.cue.release));
  // A short run up to the lock, then the outro. o.play(S, t) rides, o.after(S, t) presses keys in the outro, o.skip: tick of the outro that skips it.
  const end = o => {
    T.RUN_TIME = o.time; T.END_T = o.grace === undefined ? was.END_T : o.grace;
    const sim = Sim.create({ mode: o.mode || 'ruhm', help: o.help, best: o.best }), S = sim.state, q = { S, sim, ev: [], from: null, stop: null, ticks: 0, top: 0, step: 0, modes: new Set(), stages: [], paces: [] };
    Object.assign(T, was);
    step1(sim, { crouch: true });
    if (o.setup) o.setup(S, sim);
    while (S.phase !== 'done' && S.time < 40) {
      const outro = S.phase === 'outro', at = Object.assign({}, S.pos);
      if (outro && q.ticks++ === o.skip) { sim.skipOutro(); sim.skipOutro(); } else step1(sim, (outro ? o.after || o.play : o.play)(S, S.time));
      for (const e of sim.drainEvents()) q.ev.push(Object.assign({ at: S.time }, e));
      if (!nan) nan = badNumber(S, 'state.');
      if (S.phase === 'outro' && !q.from) q.from = { t: S.time, s: S.s, u: S.u, mode: S.mode, fakie: S.fakie, result: JSON.stringify(S.result), pending: S.pending };
      if (outro) {
        q.top = Math.max(q.top, Math.abs(S.s)); q.step = Math.max(q.step, Math.hypot(S.pos.x - at.x, S.pos.y - at.y, S.pos.z - at.z));
        q.modes.add(S.mode); q.paces.push([S.outro.t, S.pace]);
        if (S.outro.stage !== q.stages[q.stages.length - 1]) q.stages.push(S.outro.stage);
        if (q.stop === null && S.s === 0 && S.u === 0 && S.mode === 'ground') q.stop = S.time - q.from.t;
      }
    }
    q.at = type => { const e = q.ev.find(v => v.type === type); return e ? e.at - q.from.t : null; };
    q.order = q.ev.filter(e => ['lastTrick', 'finish', 'pose', 'outroEnd'].includes(e.type)).map(e => e.type).join();
    return q;
  };

  // 200 states: idle, pumping, random keys, random keys on a pump; from the first second to the twelfth, at once or with time for a last trick
  const wild = Array.from({ length: 200 }, (_, i) => {
    const d = dice(i + 1), k = keys(d), kind = i % 4, time = 0.6 + 11 * d(), grace = d() < 0.7 ? 0 : 3 * d();
    return end({ time, grace, help: HELPS[i % 3], play: (S, t) => kind < 2 ? { crouch: kind === 1 && pump(S) } : Object.assign(k(t), kind === 3 ? { crouch: pump(S), brake: false } : {}) });
  });
  const stops = wild.map(q => q.stop === null ? 99 : q.stop).sort((p, q) => p - q);
  const kinds = [q => q.from.mode === 'bail', q => q.from.fakie, q => Math.abs(q.from.u) < 0.05, q => Math.abs(q.from.s) < FLAT, q => q.from.s < -S_VERT, q => q.from.s > S_VERT, q => q.from.s * q.from.u > 1];
  check('outro: at rest at the centre of the flat within 3 s from 200 states', stops[199] <= 3 && wild.every(q => q.S.s === 0 && q.S.u === 0 && q.S.vz === 0 && q.S.leg > 0.99) && kinds.every(f => wild.some(f)), `median ${stops[100].toFixed(2)} s, 90 % ${stops[180].toFixed(2)} s, longest ${stops[199].toFixed(2)} s`);
  check('outro: no launch, no jump, on the ramp pace', wild.every(q => [...q.modes].every(v => v === 'ground' || v === 'bail') && q.top <= S_LIP && q.step < 0.2 && q.paces.every(([, v]) => v === PACE)));
  check('outro: lastTrick, finish, pose, outroEnd, each once; pose from 2.0 s, end 2.4 s later', wild.every(q => q.order === 'lastTrick,finish,pose,outroEnd' && q.at('finish') === 0 && Math.abs(q.at('pose') - Math.max(2, q.stop)) < 0.02 && Math.abs(q.at('outroEnd') - q.at('pose') - 2.4) < 0.02 && /^(roll,)?stop,pose$/.test(q.stages.join())));
  check('outro: the result is final at the lock', wild.every(q => JSON.stringify(q.S.result) === q.from.result && q.S.score === q.S.result.score && !q.from.pending && !q.S.pending && !q.ev.some(e => e.at > q.from.t && ['land', 'pump', 'bail', 'takeoff', 'lipStart', 'coach', 'record', 'mult', 'trick'].includes(e.type))));

  const rider = S => ({ crouch: pump(S) }), typical = o => end(Object.assign({ time: 5, play: rider }, o)), calm = typical({ after: passive });
  const full = q => JSON.stringify([q.ev, q.S]);
  check('outro: random keys change nothing at all', [1, 2, 3, 4, 5].every(i => { const k = keys(dice(i)); return full(typical({ after: (S, t) => k(t) })) === full(calm); }));
  const skipped = Array.from({ length: calm.ticks }, (_, i) => typical({ after: passive, skip: i }));
  check('skipOutro: straight to the end at every tick, with the same result', skipped.every(q => q.S.phase === 'done' && JSON.stringify(q.S.result) === calm.from.result && q.ev.filter(e => e.type === 'outroEnd').length === 1 && q.ev.filter(e => e.type === 'finish').length === 1), skipped.length + ' ticks');

  // the last trick: one in progress is never cut, the ground has time for one more, air or coping
  const zero = q => q.ev.find(e => e.type === 'lastTrick').at, index = (q, type) => q.ev.findIndex(e => e.type === type);
  const nextLip = act => typical({ time: 3.2, play: S => Object.assign(rider(S), act(S)), after: passive });
  const lastGrind = S => S.phase !== 'ending' ? {} : S.lip.kind ? { grind: S.lip.progress < 0.6 } : { grind: S.s * S.u > 0 && S.mode === 'ground' && toLip(S) < 0.08 };
  const grindLast = S => Object.assign(rider(S), lastGrind(S)), grind = nextLip(lastGrind);
  const fall = nextLip(S => ({ grind: S.phase === 'ending' && S.mode === 'air' && airLeft(S) < 0.08 }));
  const hop = nextLip(S => S.phase !== 'ending' ? {} : S.lip.kind ? { grind: true, crouch: S.lip.inGreen && S.lip.progress > 0.6 } : { grind: S.s * S.u > 0 && S.mode === 'ground' && toLip(S) < 0.08 });
  const done = q => q.ev.slice(0, index(q, 'finish')).filter(e => ['land', 'lipEnd', 'bail'].includes(e.type) && e.at >= zero(q)).map(e => e.type + (e.exit ? ' ' + e.exit : ''));
  check('last trick: the next air, a grind with its exit, a hop with its landing', done(calm).join() === 'land' && done(grind).join() === 'lipEnd perfekt' && done(hop).join() === 'lipEnd hop,land' && done(fall).join() === 'land' && !fall.ev.some(e => e.type === 'lipStart') &&
    [calm, grind, hop, fall].every(q => q.S.result.score === Math.round(q.S.score) && q.from.t - zero(q) < 5.2), [calm, grind, hop, fall].map(q => done(q).join(' + ')).join(', '));
  // locked at rest on the coping, on either wall: the ride home is the same drop-in without the banked speed
  const homes = [3.2, 6].map(time => typical({ time, play: grindLast, after: passive }));
  check('last trick: home from rest on the coping of both walls', homes.every(q => Math.abs(q.from.s) === S_LIP && q.from.u === 0 && q.stop < 3) && homes[0].from.s === -homes[1].from.s, homes.map(q => `${q.from.s > 0 ? 'right' : 'left'} ${(q.stop || 99).toFixed(2)} s`).join(', '));
  const slam = typical({ play: S => Object.assign(rider(S), { grab: S.phase === 'ending' && S.mode === 'air' }) });
  check('last trick: a bail locks at once and slides home', slam.from.mode === 'bail' && slam.ev.find(e => e.type === 'pose').bailed && !calm.ev.find(e => e.type === 'pose').bailed && slam.stop < 2 && slam.ev.filter(e => e.type === 'recover').length === 1, `at rest after ${slam.stop.toFixed(2)} s`);

  // Height Hunt: the third bail is the end; Free Skate has none
  const hunt = end({ time: 5, mode: 'hoehe', best: { height: 0.5 }, play: S => Object.assign(rider(S), { grab: S.mode === 'air' && S.time > 6 }) }), third = hunt.ev.filter(e => e.type === 'bail');
  check('hoehe: the third bail locks, then the same outro', third.length === 3 && hunt.order === 'finish,pose,outroEnd' && third[2].at === hunt.from.t && hunt.S.result.bails === 3 && hunt.stop < 2 && (e => e.bailed && e.best && e.medal === null)(hunt.ev.find(e => e.type === 'pose')));
  const free = Sim.create({ mode: 'frei' });
  step1(free, { crouch: true }); for (let i = 0; i < 200; i++) step1(free, {});
  free.skipOutro(); const running = free.state.phase; free.drainEvents(); free.finish(); free.skipOutro();
  check('frei: finish() has no outro, skipOutro() does nothing outside of it', running === 'run' && free.state.phase === 'done' && free.state.outro === null && free.drainEvents().map(e => e.type).join() === 'finish');
  const p1 = typical({ after: passive, best: { score: 9e9 } }).ev.find(e => e.type === 'pose'), p2 = calm.ev.find(e => e.type === 'pose');
  check('pose: medal and best come from the result', p1.best === false && p2.best === true && p2.medal === calm.S.result.medal);
  table.ends = [['landing', calm], ['grind exit', grind], ['bail', slam], ['third bail', hunt], ['at rest', wild.find(kinds[2])], ['climbing', wild.find(kinds[6])]].map(([name, q]) => `${name.padEnd(12)} from ${q.from.s.toFixed(1)} m at ${q.from.u.toFixed(1)} m/s: rest ${q.stop.toFixed(2)} s, pose ${q.at('pose').toFixed(2)} s, end ${q.at('outroEnd').toFixed(2)} s`);
}

// 15 contract
{
  const S = Sim.create({}).state;
  const keys = ('time phase mode wall s u z vz pos n fwd com vel leg lean load speed fakie airTime airHeight apex yaw pitch yawRate ' +
    'pitchRate tuck grab grabTime grind bail pumpWindow pumpGain score pending mult line maxHeight bestHeight timeLeft lives hype ' +
    'tricks lastAir coach result pace pivot cue lip spin flip flipTarget help prev alpha outro').split(' ');
  const missing = keys.concat('grabTrick', 'legTrick').filter(k => S[k] === undefined);
  const flip = turnTo(2, 'up', 360), L = flip.end, A = flip.S.lastAir;
  check('contract: land event and lastAir', L.clean === true && L.rotation.yaw === 0 && L.rotation.flips === 1 && L.grab === false &&
    A.height === L.height && A.points === L.points && A.tricks.join() === 'Backflip', JSON.stringify(A));
  check('contract: all state fields', !missing.length, missing.join() || keys.length + ' fields');
  check('no NaN anywhere', nan === null, nan || '');
}

const w = Math.max(...rows.map(r => r[1].length));
for (const r of rows) console.log(r[0].padEnd(5) + r[1].padEnd(w + 2) + r[2]);
console.log('\n' + 'Bot'.padEnd(26) + 'settled'.padStart(9) + 'top'.padStart(9) + 'score'.padStart(9) + '  medal   pumps');
for (const b of table) console.log(b.name.padEnd(26) + m(b.settled).padStart(9) + m(b.top).padStart(9) + String(b.score).padStart(9) + '  ' + String(b.medal || '–').padEnd(8) + JSON.stringify(b.grade));
console.log('\nLanding help real, clean/sketchy/bail in %\n' + ' '.repeat(13) + ['σ 40', 'σ 80', 'σ 130', 'easy σ 80', 'pure σ 80'].map(q => q.padStart(14)).join('') + '\n' + table.mc.join('\n'));
console.log('\nOutro, real seconds after the lock\n' + table.ends.join('\n'));
console.log('\nPlayers over 90 s: 10th percentile, median, 90th percentile, medals\n' + table.players.join('\n') + '\n');
console.log(failed ? `${failed} of ${rows.length} checks failed` : `${rows.length} checks passed; peak load naive ${n.maxLoad.toFixed(1)} g, expert ${x.r.maxLoad.toFixed(1)} g`);
process.exit(failed ? 1 : 0);
