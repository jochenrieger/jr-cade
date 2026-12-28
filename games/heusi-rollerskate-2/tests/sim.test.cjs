// Bots and contract checks for the Heusi Rollerskate 2 simulation.
// node games/heusi-rollerskate-2/tests/sim.test.cjs
const path = require('path');
const Sim = require(path.join(__dirname, '..', 'src', 'sim.js'));
const { FLAT, S_LIP, S_VERT, H } = Sim.RAMP;
const TICK = 1 / 120, PACE = Sim.TUNING.PACE, DT = TICK / PACE, G = 9.81; // DT: real seconds per physics tick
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
  sim.step(DT, { crouch: true });
  let last = S.u, px = null, pmode = '';
  for (let i = 0; i < seconds / DT && S.phase !== 'done'; i++) {
    sim.step(DT, policy(S, i * DT));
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
    for (let i = 0; i < 2400; i++) { sim.step(DT, {}); worst = Math.max(worst, Math.abs(sim._energy() / e0 - 1)); }
  }
  check('energy: conserved within 1 %', worst < 0.01, (worst * 100).toFixed(3) + ' %');
}

// 6 rotation. Launch to a given height with the throw held up to the lip.
const toLip = S => (S_LIP - Math.abs(S.s)) / Math.max(1, S.speed) / PACE; // real seconds
function launch(height, key, tuck, opts, commit) {
  const sim = Sim.create(Object.assign({ mode: 'frei' }, opts)), S = sim.state;
  const p0 = Sim.rampPoint(S_VERT - 2);
  sim._place(S_VERT - 2, Math.sqrt(2 * G * (height + H - p0.y - p0.ny * 0.95)), 1);
  const ev = [];
  let max = 0;
  for (let i = 0; i < 480; i++) {
    const air = S.mode === 'air';
    sim.step(DT, { [key]: !air && toLip(S) < 0.25, crouch: air ? tuck(S) : !!commit && Math.abs(S.s) > S_LIP - 0.1 });
    ev.push(...sim.drainEvents());
    if (S.mode === 'air') max = Math.max(max, S.airHeight);
    if (ev.some(e => e.type === 'land' || e.type === 'bail')) break;
  }
  return { S, max, end: ev.find(e => e.type === 'land' || e.type === 'bail'), tricks: ev.filter(e => e.type === 'trick').map(e => e.name) };
}
// Stop tucking when the open rotation finishes the target; opening up takes a moment and still turns fast.
const spot = (target, axis) => S => {
  const T = Sim.TUNING, [open, f] = axis === 'yaw' ? [T.YAW_OPEN, T.TUCK_YAW] : [T.FLIP_OPEN, T.TUCK_FLIP];
  const left = 2 * Math.sqrt(2 * S.apex / G) - S.airTime, coast = S.tuck * open * f / (1 - f) * T.TUCK_TIME * 0.4;
  return left > 0.15 && Math.abs(S[axis]) + left * open + coast < target;
};
{
  const t = launch(2, 'left', spot(Math.PI * 3, 'yaw')), o = launch(2, 'left', () => false);
  check('spin: tucked 540 from 2 m', t.end.quality === 'clean' && t.S.yaw * 57.2958 >= 528, `${(t.S.yaw * 57.2958).toFixed(0)}° ${t.end.quality || t.end.reason}, air ${m(t.max)}`);
  check('spin: open at most 360', o.S.yaw * 57.2958 <= 361, (o.S.yaw * 57.2958).toFixed(0) + '° ' + (o.end.quality || o.end.reason));
  const pure = { assist: false }, f = launch(2, 'up', spot(Math.PI * 2, 'pitch'), pure);
  const g = launch(1.7, 'up', () => false, pure), c = launch(1.7, 'up', () => false, {}, true);
  check('flip: tucked Backflip clean from 2 m', f.end.quality === 'clean' && f.tricks.includes('Backflip'), `${(f.S.pitch * 57.2958).toFixed(0)}° ${f.end.quality || f.end.reason}`);
  check('flip: open from 1.7 m bails without assist or when committed', g.end.type === 'bail' && c.end.type === 'bail' && g.S.pitch > 4, `${(g.S.pitch * 57.2958).toFixed(0)}° ${(c.S.pitch * 57.2958).toFixed(0)}°`);
  const r = launch(2, 'right', () => false), d = launch(2, 'down', spot(Math.PI * 2, 'pitch'));
  check('spin/flip: mirrored inputs', r.S.yaw < 0 && d.S.pitch < 0 && r.tricks.join() === o.tricks.join(), d.tricks.join());
}

// 7 determinism and a complete run
{
  const script = (S, t) => {
    const k = Math.floor(t * 7);
    return { crouch: k % 3 === 0 || naive(S).crouch, left: k % 11 < 3, up: k % 13 < 2, down: k % 17 === 4, grab: k % 19 === 5, grind: k % 5 < 3, brake: k % 41 === 7 };
  };
  const one = run(script, 80, { mode: 'ruhm' }), two = run(script, 80, { mode: 'ruhm' });
  check('determinism: identical state', JSON.stringify(one.S) === JSON.stringify(two.S) && JSON.stringify(one.events) === JSON.stringify(two.events), one.events.length + ' events');
  const q = run(naive, 100, { mode: 'ruhm' }), fin = q.events.filter(e => e.type === 'finish');
  check('ruhm: naive run finishes', q.S.phase === 'done' && fin.length === 1 && Number.isFinite(q.S.score) && q.S.score > 0, `${q.S.score} points, medal ${q.S.result && q.S.result.medal}, ${q.S.time.toFixed(1)} s`);
  const e = run(expert(x.up, x.lead, x.down), 100, { mode: 'ruhm' });
  check('ruhm: expert beats naive', e.S.score > q.S.score, `${e.S.score} points, medal ${e.S.result.medal}`);

  // never letting go of the grab: every air over 1 m ends in a bail
  const h = run(S => { const lip = S.mode === 'ground' && S.s * S.u > 0 && Math.abs(S.s) > S_VERT - 1; return { crouch: naive(S).crouch, left: lip, up: lip, grab: S.mode === 'air' }; }, 300, { mode: 'hoehe' });
  check('hoehe: ends after three bails', h.S.phase === 'done' && h.S.lives === 0 && h.S.result.bails === 3, h.S.time.toFixed(0) + ' s');
  check('bail: recovers on the ramp', h.events.filter(v => v.type === 'recover').length >= 2);
  check('pose: orthonormal, no jumps', [n, x.r, one, h].every(v => v.orientation < 1e-6 && v.jump < 0.4), 'max step ' + Math.max(n.jump, x.r.jump, one.jump, h.jump).toFixed(3) + ' m');

  // Coping Grind: arrive slowly with lateral speed, balance against the drift
  const sim = Sim.create({ mode: 'frei' }), S = sim.state, ev = [];
  sim._place(S_VERT, Math.sqrt(2 * G * 0.5 + 1.6 * 1.6), 1); S.vz = 2.8; S.z = -4;
  for (let i = 0; i < 360; i++) {
    const b = S.grind.balance;
    sim.step(DT, { grind: S.grind.length < 3, left: b > 0.08, right: b < -0.08 });
    ev.push(...sim.drainEvents());
  }
  const end = ev.find(v => v.type === 'grindEnd');
  check('grind: lock, slide, drop in', ev.some(v => v.type === 'grindStart') && end && end.length >= 2.9 && end.points >= 580, end && end.length.toFixed(1) + ' m, ' + end.points + ' points');
}

{
  // a rider at rest on the flat has nothing to pump against and may drop in again
  const S = p.sim.state;
  p.sim.step(DT, { crouch: true });
  check('rest: crouch drops in again', p.sim.drainEvents().some(e => e.type === 'dropin') && Math.abs(S.s) > S_VERT, 's = ' + S.s.toFixed(2));
  p.sim.finish();
  const at = S.time;
  p.sim.step(DT, {});
  check('finish(): ends a free run', S.phase === 'done' && S.time === at && p.sim.drainEvents().some(e => e.type === 'finish'));

  const go = hz => { const s2 = Sim.create({ mode: 'frei' }); s2.step(1 / hz, { crouch: true }); for (let i = 1; i < 20 * hz; i++) s2.step(1 / hz, {}); return s2.state.s; };
  check('frame rate: 30, 60 and 120 Hz agree', Math.max(go(30), go(60), go(120)) - Math.min(go(30), go(60), go(120)) < 0.02);
}

// 8 balance and feedback rules
{
  const ex = expert(x.up, x.lead, x.down), ruhm = (f, o) => run(f, 100, Object.assign({ mode: 'ruhm', assist: true }, o));
  // spinning expert: open 360s alternate with tucked 540s
  let airs = 0, was = '';
  const count = S => { if (S.mode === 'air' && was !== 'air') airs++; was = S.mode; };
  const nearLip = (S, d) => S.mode === 'ground' && S.s * S.u > 0 && (S_LIP - Math.abs(S.s)) / Math.max(1, Math.abs(S.u)) < d;
  const spot540 = spot(Math.PI * 3, 'yaw');
  // pumps both curves at the cue
  const pump = S => {
    if (S.mode !== 'ground' || Math.abs(S.s) <= FLAT) return { crouch: S.mode === 'ground' };
    const f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT);
    return { crouch: S.cue.release !== null && (S.s * S.u > 0 ? f : 1 - f) < S.cue.release };
  };
  const spin = ruhm(S => {
    count(S);
    const air = S.mode === 'air';
    return { crouch: air ? airs % 2 === 0 && S.apex > 2 && spot540(S) : pump(S).crouch, left: nearLip(S, 0.25) };
  });
  airs = 0; was = '';
  const grabs = ruhm(S => { count(S); return Object.assign(ex(S), { grab: S.mode === 'air' && airs % 2 === 0 && S.vel.y > -1 }); });
  check('score: empty/grab airs stay below spins', grabs.S.score < spin.S.score * 0.85, `${grabs.S.score} vs ${spin.S.score} (spin bails ${spin.S.result.bails})`);
  // best case without rotation: every air grabbed until 80 ms before contact
  const held = ruhm(S => Object.assign(ex(S), { grab: S.mode === 'air' && 2 * Math.sqrt(2 * S.apex / G) - S.airTime > 0.08 }));
  check('score: no gold without rotation', held.S.result.bails === 0 && held.S.result.medal === 'silber', `${held.S.score} points`);
  // the throws on autopilot
  const hold = S => S.mode === 'air' && 2 * Math.sqrt(2 * S.apex / G) - S.airTime > 0.08;
  airs = 0; was = '';
  const farm = ruhm(S => {
    count(S);
    const lip = S.mode === 'ground' && S.s * S.u > 0 && Math.abs(S.s) > 7.8;
    return { crouch: !!pump(S).crouch, grab: hold(S), left: lip, up: lip && airs % 2 === 0, down: lip && airs % 2 === 1 };
  });
  check('score: untucked combo farming stays below spins', farm.S.result.bails === 0 && farm.S.score < spin.S.score, `${farm.S.score} vs ${spin.S.score}`);
  const plain = ruhm(pump), grabbed = ruhm(S => ({ crouch: !!pump(S).crouch, grab: hold(S) }));
  check('medal: gold needs a rotation', [plain, grabbed].every(r => r.S.score >= 100000 && r.S.result.medal === 'silber' && r.S.result.goldBlocked === true) &&
    spin.S.result.medal === 'gold' && spin.S.result.goldBlocked === false, `${plain.S.score} and ${grabbed.S.score} points`);

  // release time sweep over one transition at medium speed
  const widths = [true, false].flatMap(assist => [7, 8, 9].map(v => {
    let n = 0;
    for (let i = -30; i < 110; i++) {
      const sim = Sim.create({ mode: 'frei', assist }), arc = Math.round(FLAT / v / TICK);
      sim._place(0, v, 0);
      let e = null;
      for (let t = 0; t < 400 && !e; t++) { sim.step(DT, { crouch: t < arc + i }); e = sim.drainEvents().find(q => q.type === 'pump'); }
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
      sim.step(DT, bail === null ? { grab: S.mode === 'air' } : naive(S));
      for (const e of sim.drainEvents()) {
        if (e.type === 'bail') bail = S.time;
        else if (e.type === 'recover') rec = Math.abs(S.u);
        else if (e.type === 'takeoff' && bail !== null) gap = S.time - bail;
      }
    }
    gaps.push({ gap, rec });
  }
  check('bail: back in the air within 1.5 to 5.5 s', gaps.every(v => v.gap >= 1.5 && v.gap <= 5.5 && v.rec > 0.5), gaps.map(v => v.gap && v.gap.toFixed(2) + ' s').join(' '));

  let slams = 0, small = 0, flipsDone = 0, top = 0;
  for (const key of ['up', 'down']) for (let h = 0.3; h <= 3.8; h += 0.05) {
    const r = launch(h, key, () => false);
    top = Math.max(top, r.max);
    if (Math.abs(h - 1.5) < 0.12) continue; // losses on the way up blur the gate
    if (r.end.type !== 'land') slams++;
    if (h < 1.5 ? r.S.pitch : !r.S.pitch) small++;
    if (r.end.rotation && r.end.rotation.flips) flipsDone++;
  }
  check('flip: an open throw with assist never bails', !slams && !small && flipsDone, `${slams} bails up to ${m(top)}, ${flipsDone} flips`);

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
    sim.step(DT, { crouch: true });
    for (let i = 0; i < 75 / DT; i++) {
      const a = Math.abs(S.s);
      since = a > FLAT && S.s * S.u > 0 ? since + 1 : 0;
      sim.step(DT, i < until / DT ? bot(S, since) : ex(S));
      for (const e of sim.drainEvents()) {
        if (e.type === 'pump' && !seen) q[e.quality] = (q[e.quality] || 0) + 1;
        if (e.type === 'coach' && e.id === id && seen === null) seen = S.time;
        if (e.type === 'takeoff') {
          if (i < until / DT) airs++;
          else { cleared = !S.coach || (S.coach.id !== 'early' && S.coach.id !== 'late'); i = 1e9; }
        }
      }
      if (i === Math.ceil(until / DT) - 1 && (!S.coach || S.coach.id !== id)) seen = null;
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
    const r = ruhm(f, { assist: f !== passive }), L = r.events[r.events.length - 2];
    ends.push({ over: r.S.time - 75, ok: r.S.phase === 'done' && (r.S.time - 75 > 2.95 || L.type === 'land' || r.events.slice(-4).some(e => e.type === 'land')) });
  }
  check('ending: rides on to a landing or for 3 s', ends.every(e => e.ok && e.over < 5.2), ends.map(e => e.over.toFixed(2) + ' s').join(' '));
}

// 9 pace, ground 180, flip gate and Flow assist
{
  // place a rider and record events until `until` or the time is up
  const ride = (s, v, leg, opts, input, sec, until) => {
    const sim = Sim.create(Object.assign({ mode: 'frei' }, opts)), S = sim.state, ev = [], log = [];
    sim._place(s, v, leg);
    for (let i = 0; i < sec / DT; i++) {
      sim.step(DT, input(S, i * DT));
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
    return { t: i / 480, clock: 75 - S.timeLeft, time: S.time };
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
  while (legSim.state.leg > 0.1) { legSim.step(DT, { crouch: true }); down += DT; }
  while (legSim.state.leg < 0.9) { legSim.step(DT, {}); up += DT; }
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
  const quick = ride(-2.8, 4, 1, {}, (S, t) => ({ left: (t > 0.02 && t < 0.08) || (t > 0.12 && t < 0.15) }), 1).get('pivot');
  check('hop: a press during a hop waits for its turn', quick.length === 2 && quick[1].at - quick[0].at < 0.32);

  // no press is lost: from an air of 1.2 m, landing fakie, one press at any moment turns the rider forwards once
  const fromAir = (from, to) => {
    let t0 = null, low = null;
    const p0 = Sim.rampPoint(S_VERT - 0.5), v = Math.sqrt(2 * G * (1.2 + H - p0.y - p0.ny * 0.95));
    const r = ride(S_VERT - 0.5, v, 1, {}, (S, t) => {
      if (S.mode === 'ground' && S.u < 0 && t0 === null) t0 = t;
      if (t0 !== null && low === null && S.pos.y < Sim.TUNING.HOP_Y) low = S.time;
      const rest = S.mode === 'air' ? -(2 * Math.sqrt(2 * S.apex / G) - S.airTime) / PACE : t0 === null ? -9 : t - t0;
      return { left: rest >= from && rest < to };
    }, 2);
    const p = r.get('pivot').filter(e => e.at < r.get('land')[0].at + 1.1);
    return { n: p.length, ok: r.get('land')[0].fakie && p.length === 1 && p[0].kind === 'hop' && !p[0].fakie && r.get('land')[0].rotation.yaw === 0 && p[0].at - low <= 0.35, wait: p[0] && p[0].at - low };
  };
  const presses = { 'just landed': fromAir(0.01, 0.06), 'high on the wall': fromAir(0.12, 0.2), 'held to the flat': fromAir(0.01, 0.9), 'in the air': fromAir(-0.5, -0.4), 'before touchdown': fromAir(-0.1, -0.05), 'air into flat': fromAir(-0.1, 0.9) };
  check('hop: every press after a fakie landing turns once', Object.values(presses).every(v => v.ok), Object.entries(presses).map(([k, v]) => `${k} ${v.wait === undefined ? '–' : v.wait.toFixed(2)} s (${v.n})`).join(', '));
  const spun = ride(S_VERT - 0.5, 6.6, 1, {}, (S, t) => ({ left: t < 1.6 }), 2.2);
  check('hop: a held spin throw is no second request', spun.get('land')[0].rotation.yaw >= 180 && !spun.get('pivot').length);

  // kickturn: rising forwards, not fast enough for the lip
  for (const assist of [true, false]) {
    const kick = ride(7.5, 5, 1, { assist }, S => ({ left: S.pos.y > 2.3 }), 1.8), k = kick.get('pivot');
    const top = Math.max(...kick.log.map(q => q.s)), after = kick.log.filter(q => q.u < -1);
    check(`kickturn: rolls down forwards${assist ? '' : ' (pure)'}`, k.length === 1 && k[0].kind === 'kickturn' && !k[0].fakie && top < S_LIP && !after[after.length - 1].fakie,
      `turned at s = ${top.toFixed(2)}`);
  }
  const tapped = [true, false].map(assist => ride(7.5, 5, 1, { assist }, (S, t) => ({ right: t > 0.05 && t < 0.15 }), 1.8));
  check('kickturn: a 100 ms tap on the wall is enough', tapped.every(k => k.get('pivot').length === 1 && k.get('pivot')[0].kind === 'kickturn' && !k.get('pivot')[0].fakie));
  const none = ride(5, 6.6, 1, { assist: false }, () => ({}), 1.5);
  check('kickturn: without a key the rider rolls back fakie', !none.get('pivot').length && none.S.fakie);

  // spins on tiny airs
  const tiny = [0.2, 0.3, 0.5, 0.8, 1.3, 1.9].flatMap(h => [true, false].map(hold => {
    const from = h < 0.4 ? S_LIP - 0.1 : S_VERT - 0.5, p0 = Sim.rampPoint(from); // no room for the push on tiny airs
    return ride(from, Math.sqrt(2 * G * (h + H - p0.y - p0.ny * 0.95)), 1, {}, S => ({ left: hold || S.mode === 'ground' }), 3, 'land').get('land')[0];
  }));
  check('spin: assisted throws land clean from 0.2 m', tiny.every(e => e && e.quality === 'clean' && e.rotation.yaw >= 180) && tiny[0].tricks[0] === '180' && !tiny[0].fakie,
    tiny.map(e => e && `${e.height.toFixed(2)}:${e.rotation.yaw}`).join(' '));

  // flip gate
  const flips = [true, false].map(assist => [0.8, 1.3, 1.7, 2.5].map(h => {
    const p0 = Sim.rampPoint(S_VERT - 2);
    return ride(S_VERT - 2, Math.sqrt(2 * G * (h + H - p0.y - p0.ny * 0.95)), 1, { assist }, S => ({ up: S.mode === 'ground' && toLip(S) < 0.2 }), 1.2, 'apex');
  }));
  check('flip: blocked below the gate, once per takeoff', flips.every(f => f.slice(0, 2).every(r => r.S.pitch === 0 && r.get('flipBlocked').length === 1 && r.get('flipBlocked')[0].need === Sim.TUNING.FLIP_MIN_APEX) &&
    f.slice(2).every(r => r.S.pitch > 1 && !r.get('flipBlocked').length)));

  // Up / Down also carve: only a fresh press in the last 0.3 s throws a flip
  const intent = [true, false].flatMap(assist => ['up', 'down'].map(key => {
    const go = from => { const p0 = Sim.rampPoint(5); return ride(5, Math.sqrt(2 * G * (2.6 + H - p0.y - p0.ny * 0.95)), 1, { assist }, S => ({ [key]: S.mode === 'ground' && toLip(S) < from }), 2, 'apex'); };
    return { carve: go(9), fresh: go(0.2), low: ride(5, 9.2, 1, { assist }, S => ({ [key]: S.mode === 'ground' }), 2, 'apex') };
  }));
  check('flip: carving through the lip never flips, a fresh press does', intent.every(v => v.carve.S.apex > 2.2 && v.carve.S.pitch === 0 && Math.abs(v.carve.S.vz) > 0.5 && Math.abs(v.fresh.S.pitch) > 1 &&
    v.low.S.apex < 1.5 && !v.low.get('flipBlocked').length && !v.carve.get('flipBlocked').length), intent.map(v => m(v.carve.S.apex)).join(' '));

  const both = [S => ({ up: toLip(S) < 0.2, down: toLip(S) < 0.2 }), S => ({ up: toLip(S) < 0.25 && toLip(S) > 0.15, down: toLip(S) < 0.12 }), S => ({ down: true, up: toLip(S) < 0.2 })].map(f => {
    const p0 = Sim.rampPoint(5);
    return ride(5, Math.sqrt(2 * G * (2.6 + H - p0.y - p0.ny * 0.95)), 1, {}, S => S.mode === 'ground' ? f(S) : {}, 2, 'apex').S.pitch;
  });
  check('flip: Up and Down together throw nothing', both.every(v => v === 0));

  // fakie must not change the physics
  const facing = [false, true].map(turn => ride(-2.8, 8, 1, {}, (S, t) => ({ left: turn && t < 0.05, crouch: S.s < FLAT }), 3, 'takeoff'));
  check('fakie: same pump gain and height', facing[1].S.fakie !== facing[0].S.fakie || facing[1].get('pivot').length === 1 && Math.abs(facing[0].S.apex - facing[1].S.apex) < 1e-9, m(facing[0].S.apex));

  // Flow assist bots. The cue is the only timing source: release at the cue, pop 50 ms before the lip,
  // absorb 60 ms before touchdown.
  const inside = S => { const f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT); return S.s * S.u > 0 ? f : 1 - f; };
  const timed = o => S => {
    if (S.mode === 'air') return { crouch: !!o.absorb && (2 * Math.sqrt(2 * S.apex / G) - S.airTime) / PACE < 0.06 };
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
      since = out && a > FLAT && S.mode === 'ground' ? since + DT : 0;
      if (S.mode !== 'ground') return {};
      return { crouch: a <= FLAT ? !(out && ms < 0 && (FLAT - a) / Math.max(1, S.speed) / PACE < -ms / 1000) : out && since * 1000 < ms };
    };
  };
  const hammer = () => { let i = 0; return () => ({ crouch: i++ % 12 < 6 }); };
  // holds Space, spins every other air, and pulses both vertical keys all the time
  const masher = () => { let i = 0, n = 0, was = ''; return S => { i++; if (S.mode === 'air' && was !== 'air') n++; was = S.mode; const p = (i >> 3) % 2 === 0; return { crouch: true, left: n % 2 === 0, up: p, down: p }; }; };
  const flipper = () => { let n = 0, was = ''; return S => { if (S.mode === 'air' && was !== 'air') n++; was = S.mode; const lip = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9; return { crouch: true, left: n % 2 === 0 && lip < 0.25, up: n % 2 === 1 && lip < 0.2 }; }; };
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
    ['mashing every key', masher, true, [1.2, 1.8]],
    ['key held, spin / flip', flipper, true, [1.2, 1.8]],
    ['pure: no input', () => passive, false, [0, 0]],
    ['pure: flat crouch', () => naive, false, [1, 2.4]],
    ['pure: best expert', () => expert(x.up, x.lead, x.down), false, [2.8, 5]]
  ].map(([name, make, assist, range]) => {
    const r = run(make(), 100, { mode: 'ruhm', assist }), last = r.airs.slice(-16);
    const settled = last.reduce((a, b) => a + b, 0) / (last.length || 1), grade = {};
    for (const e of r.events) if (e.type === 'pump') grade[e.quality] = (grade[e.quality] || 0) + 1;
    return { name, r, settled, range, grade, top: Math.max(0, ...r.airs), score: r.S.score, medal: r.S.result.medal };
  });
  table.push(...bots);
  const by = name => bots.find(b => b.name === name);
  for (const b of bots) check('bot: ' + b.name, b.settled >= b.range[0] && b.settled <= b.range[1] && b.top <= 5.05 && !b.r.S.result.bails, `${m(b.settled)}, top ${m(b.top)}`);
  const order = ['no input', 'hammering', 'key held', 'released 120 ms early', 'released 60 ms early', 'one timed pump', 'timed on both curves', 'two pumps, pop, absorb'].map(by);
  check('order: height and score rise with skill', order.every((b, i) => !i || (b.settled > order[i - 1].settled && b.score > order[i - 1].score)), order.map(b => b.settled.toFixed(2)).join(' < '));
  check('order: trying never pays less than holding', ['released 120 ms early', 'released 60 ms early', 'released 150 ms late', 'careless release'].every(n => by(n).score > by('key held').score && by(n).score < by('one timed pump').score * 1.02) &&
    by('released 120 ms early').grade.mau > 20 && by('released 60 ms early').grade.gut > 20);
  check('score: mashing and untimed rotations stay below gold', ['mashing every key', 'key held, spin / flip'].every(n => by(n).score < 100000), by('mashing every key').score + ' and ' + by('key held, spin / flip').score);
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
    const p0 = Sim.rampPoint(S_VERT - 2), left = S => (2 * Math.sqrt(2 * S.apex / G) - S.airTime) / PACE;
    const r = ride(S_VERT - 2, Math.sqrt(2 * G * (2.2 + H - p0.y - p0.ny * 0.95)), 1, {}, S => ({ crouch: S.mode === 'air' && left(S) < at }), 3, 'land');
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
      if (S.mode === 'air') return { crouch: d > 0 && (2 * Math.sqrt(2 * S.apex / G) - S.airTime) / PACE < d };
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

  const script = (S, t) => { const k = Math.floor(t * 9); return { crouch: k % 3 < 2, left: k % 11 < 3, right: k % 23 === 9, up: k % 13 < 2, down: k % 17 === 4, grab: k % 19 === 5, grind: k % 5 < 2, brake: k % 41 === 7 }; };
  const a1 = run(script, 80, { mode: 'ruhm', assist: true }), a2 = run(script, 80, { mode: 'ruhm', assist: true });
  check('determinism: assisted run', JSON.stringify(a1.S) === JSON.stringify(a2.S) && JSON.stringify(a1.events) === JSON.stringify(a2.events) && a1.events.some(e => e.type === 'pivot'), a1.events.length + ' events');
  check('pose: assisted run is orthonormal, no jumps', a1.orientation < 1e-6 && a1.jump < 0.4, 'max step ' + a1.jump.toFixed(3) + ' m');
}

// 10 contract
{
  const S = Sim.create({}).state;
  const keys = ('time phase mode wall s u z vz pos n fwd com vel leg lean load speed fakie airTime airHeight apex yaw pitch yawRate ' +
    'pitchRate tuck grab grabTime grind bail pumpWindow pumpGain score pending mult line maxHeight bestHeight timeLeft lives hype ' +
    'tricks lastAir coach result pace pivot cue').split(' ');
  const missing = keys.filter(k => S[k] === undefined);
  const flip = launch(2, 'up', spot(Math.PI * 2, 'pitch')), L = flip.end, A = flip.S.lastAir;
  check('contract: land event and lastAir', L.clean === true && L.rotation.yaw === 0 && L.rotation.flips === 1 && L.grab === false &&
    A.height === L.height && A.points === L.points && A.tricks.join() === 'Backflip', JSON.stringify(A));
  check('contract: all state fields', !missing.length, missing.join() || keys.length + ' fields');
  check('no NaN anywhere', nan === null, nan || '');
}

const w = Math.max(...rows.map(r => r[1].length));
for (const r of rows) console.log(r[0].padEnd(5) + r[1].padEnd(w + 2) + r[2]);
console.log('\n' + 'Bot'.padEnd(26) + 'settled'.padStart(9) + 'top'.padStart(9) + 'score'.padStart(9) + '  medal   pumps');
for (const b of table) console.log(b.name.padEnd(26) + m(b.settled).padStart(9) + m(b.top).padStart(9) + String(b.score).padStart(9) + '  ' + String(b.medal || '–').padEnd(8) + JSON.stringify(b.grade));
console.log(failed ? `${failed} of ${rows.length} checks failed` : `${rows.length} checks passed; peak load naive ${n.maxLoad.toFixed(1)} g, expert ${x.r.maxLoad.toFixed(1)} g`);
process.exit(failed ? 1 : 0);
