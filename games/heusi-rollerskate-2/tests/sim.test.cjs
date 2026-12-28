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
    sim.step(DT, { [key]: air ? !!hold : toLip(S) < 0.25, crouch: air && tuck(S) });
    ev.push(...sim.drainEvents());
    if (S.mode === 'air') max = Math.max(max, S.airHeight);
    if (ev.some(e => e.type === 'land' || e.type === 'bail')) break;
  }
  return { S, max, end: ev.find(e => e.type === 'land' || e.type === 'bail'), tricks: ev.filter(e => e.type === 'trick').map(e => e.name) };
}
const airLeft = S => (2 * Math.sqrt(2 * S.apex / G) - S.airTime) / PACE; // real seconds to the touchdown
const tucked = S => S.airTime > 0.05 && airLeft(S) > 0.2;
// Pure physics: stop tucking when the open rotation finishes the target; opening up takes a moment and still turns fast.
const spot = (target, axis) => S => {
  const T = Sim.TUNING, [open, f] = axis === 'yaw' ? [T.YAW_OPEN, T.TUCK_YAW] : [T.FLIP_OPEN, T.TUCK_FLIP];
  const left = 2 * Math.sqrt(2 * S.apex / G) - S.airTime, coast = S.tuck * open * f / (1 - f) * T.TUCK_TIME * 0.4;
  return left > 0.15 && Math.abs(S[axis]) + left * open + coast < target;
};
{
  const t = launch(2, 'left', tucked, {}, true), o = launch(2, 'left', () => false, {}, true), tap = launch(2, 'left', () => false);
  check('spin: held arrow from 2 m gives 360 open, 540 tucked, a tap 180', t.end.rotation.yaw === 540 && o.end.rotation.yaw === 360 && tap.end.rotation.yaw === 180 && [t, o, tap].every(q => q.end.quality === 'clean'), `air ${m(t.max)}`);
  const pure = { assist: false }, f = launch(2, 'up', spot(Math.PI * 2, 'pitch'), pure);
  const g = launch(1.7, 'up', () => false, pure), c = launch(1.7, 'up', () => false, {}, true);
  const pt = launch(2, 'left', spot(Math.PI * 3, 'yaw'), pure), po = launch(2, 'left', () => false, pure);
  check('pure spin: open under 360, tucked 540 from 2 m', po.S.yaw * 57.2958 < 361 && po.S.yaw > 5 && pt.end.quality === 'clean' && pt.end.rotation.yaw === 540, `${(po.S.yaw * 57.2958).toFixed(0)}° ${(pt.S.yaw * 57.2958).toFixed(0)}°`);
  check('flip: tucked Backflip clean from 2 m', f.end.quality === 'clean' && f.tricks.includes('Backflip'), `${(f.S.pitch * 57.2958).toFixed(0)}° ${f.end.quality || f.end.reason}`);
  check('flip: open from 1.7 m bails without assist only', g.end.type === 'bail' && c.end.quality === 'clean' && g.S.pitch > 4, `${(g.S.pitch * 57.2958).toFixed(0)}° ${(c.S.pitch * 57.2958).toFixed(0)}°`);
  const r = launch(2, 'right', () => false, {}, true), d = launch(2, 'down', spot(Math.PI * 2, 'pitch'));
  check('spin/flip: mirrored inputs', r.S.yaw < 0 && d.S.pitch < 0 && r.tricks.join() === o.tricks.join(), d.tricks.join());
}

// 7 determinism and a complete run
{
  const script = (S, t) => {
    const k = Math.floor(t * 7);
    return { crouch: k % 3 === 0 || naive(S).crouch, left: k % 11 < 3, up: k % 13 < 2, down: k % 17 === 4, grab: k % 19 === 5, grind: k % 5 < 3, plant: k % 7 === 5, brake: k % 41 === 7 };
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
    return { crouch: air ? airs % 2 === 0 && S.apex > 2 && tucked(S) : pump(S).crouch, left: air || nearLip(S, 0.25) };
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
  check('medal: gold needs a rotation', [plain, grabbed].every(r => r.S.score >= 100000 && r.S.result.medal === 'silber') &&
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
    if (S.mode === 'air') return { crouch: (!!o.absorb && airLeft(S) < 0.06) || (!!o.spin && tucked(S)), left: !!o.spin };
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
  check('score: mashing and untimed rotations stay below gold', ['mashing every key', 'key held, spin / flip'].every(n => by(n).score < 100000 && by(n).medal !== 'gold'), by('mashing every key').score + ' and ' + by('key held, spin / flip').score);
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

  const script = (S, t) => { const k = Math.floor(t * 9); return { crouch: k % 3 < 2, left: k % 11 < 3, right: k % 23 === 9, up: k % 13 < 2, down: k % 17 === 4, grab: k % 19 === 5, grind: k % 5 < 2, plant: k % 7 === 5, brake: k % 41 === 7 }; };
  const a1 = run(script, 80, { mode: 'ruhm', assist: true }), a2 = run(script, 80, { mode: 'ruhm', assist: true });
  check('determinism: assisted run', JSON.stringify(a1.S) === JSON.stringify(a2.S) && JSON.stringify(a1.events) === JSON.stringify(a2.events) && ['pivot', 'lipEnd'].every(t => a1.events.some(e => e.type === t)), a1.events.length + ' events');
  check('pose: assisted run is orthonormal, no jumps', a1.orientation < 1e-6 && a1.jump < 0.4, 'max step ' + a1.jump.toFixed(3) + ' m');
}

// 10 coping tricks, grabs and the arrow arbiter
{
  const { TRICKS, TUNING: T } = Sim, V = h => Math.sqrt(2 * G * h);
  // Arrive at the lip at `v` m/s, from below or falling out of an air. input(S, t) gets the real seconds until (−) or
  // since (+) the contact. Ends `after` real seconds later or `tail` after the exit; air: false ends at the landing.
  const visit = (v, input, o) => {
    o = Object.assign({ after: 3, z: 0, vz: 0 }, o);
    const sim = Sim.create({ mode: 'frei', assist: o.assist }), S = sim.state, ev = [], log = [], p0 = Sim.rampPoint(S_VERT - 0.5);
    sim._place(S_VERT - 0.5, Math.sqrt(v * v + 2 * G * (H - p0.y - p0.ny * 0.95)) + 0.02, 1);
    S.z = o.z; S.vz = o.vz;
    let at = null, last = null;
    for (let i = 0; i < 1500; i++) {
      const eta = S.mode === 'air' ? -(2 * Math.sqrt(2 * S.apex / G) - S.airTime) / PACE : S.s * S.u > 0 ? -toLip(S) : -9;
      const t = at !== null ? S.time - at : o.air && S.mode !== 'air' ? -9 : eta;
      sim.step(DT, input(S, t));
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
    fsslide: hold('grind', 0.8, ['left']), bsslide: hold('grind', 0.8, ['right']), backslide: hold('grind', 0.8, ['right', 'right']),
    rock: tapAt('grind', -0.05, 0.05), rocknroll: (S, t) => ({ grind: t >= -0.05 && t < 0.05, left: t > 0.15 }),
    handplant: tapAt('plant', -0.05, 0.05), invert: hold('plant', 0.5), deathdrop: drop
  };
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
  const back = (v, share, assist) => { const q = visit(v, share > 1 ? (S, t) => ({ grind: t > -0.05 }) : hold('grind', share), { assist, after: 6, vz: 2 }); return { exit: q.end.exit, share: Math.abs(q.end.u) / v }; };
  const exits = [true, false].map(assist => [0.3, 0.7, 2, 0.95].map(share => back(6, share, assist)));
  const near = (a, b) => Math.abs(a - b) < 0.02;
  check('coping: exits return 94, 80 and 70 %', exits.every(e => e[0].exit === 'early' && near(e[0].share, 0.8) && e[1].exit === 'perfekt' && near(e[1].share, 0.94)) &&
    [2, 3].every(i => exits[0][i].exit === 'auto' && near(exits[0][i].share, 0.8) && exits[1][i].exit === 'sketchy' && near(exits[1][i].share, 0.7)), exits.flat().map(e => `${e.exit} ${(e.share * 100).toFixed(0)} %`).join(', '));
  const upside = [[0.15, 'early'], [0.55, 'perfekt'], [0.95, 'sketchy']].map(([share, exit]) => visit(5, hold('plant', share)).end.exit === exit);
  const slam = visit(5, (S, t) => ({ plant: t > -0.05 }));
  check('plant: Invert let go early, in green, late, never', upside.every(Boolean) && slam.get('bail')[0].reason === 'lip' && !slam.end && slam.S.score === 0 && slam.S.lip.kind === null);

  // the state the HUD and the renderer read
  const g1 = visit(4, hold('grind', 0.8, ['up', 'left', 'down']), { vz: 1 }), rising = g1.log.every((q, i) => !i || q.progress >= g1.log[i - 1].progress);
  const steps = g1.log.map((q, i) => i ? q.progress - g1.log[i - 1].progress : 0);
  check('lip: progress runs evenly from 0 into green', rising && Math.max(...steps) < 0.03 && g1.log[0].progress < 0.02 && g1.log.every(q => q.mode === 'grind' && q.inGreen === (q.progress >= q.green[0] && q.progress <= q.green[1])) &&
    g1.log[g1.log.length - 1].variants.join() === 'fifty,axle,fsslide,soul' && g1.S.grind.balance === 0, g1.end.length.toFixed(1) + ' m');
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
    for (let i = 0; i < 900 && !ev.some(e => e.type === 'lipEnd'); i++) { sim.step(DT, Object.assign({ left: i > 2 && i < 8 }, input(S, S.mode === 'ground' && S.s > FLAT ? -toLip(S) : S.lip.kind ? S.lip.t : -9))); ev.push(...sim.drainEvents()); }
    return ev;
  };
  const fk = fakieRide(tapAt('grind', -0.05, 0.03)), fkEnd = fk.find(e => e.type === 'lipEnd'), rockEnd = visit(5, recipes.rock).end;
  check('fakie: prefix and 25 % more', fkEnd && fkEnd.name === 'Fakie Rock to Fakie' && fkEnd.fakie && Math.abs(fkEnd.points / rockEnd.points - 1.5 / 1.25) < 0.01, fkEnd && `${rockEnd.points} → ${fkEnd.points}`);

  // points
  const pts = (id, f) => Math.abs(visit(5, recipes[id]).end.points - f) <= 1;
  check('points: stalls and plants', pts('rock', 312.5) && pts('rocknroll', 437.5) && pts('handplant', 562.5), ['rock', 'rocknroll', 'handplant', 'invert', 'deathdrop'].map(id => id + ' ' + visit(5, recipes[id]).end.points).join(', '));
  const f1 = visit(5, recipes.fifty).end, vs = visit(5, hold('grind', 0.85, ['up', 'up', 'down', 'left', 'left', 'up']));
  check('points: grinds by the metre, each switch bonus once', Math.abs(f1.points - f1.length * 200 * 1.25) <= 1 && vs.get('lipVariant').map(e => e.bonus).join() === '150,150,150,150,150,0' && vs.end.names.length === 6, `${f1.length.toFixed(2)} m ${f1.points}, ladder ${vs.end.points}`);
  const twice = run((S) => { const l = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9; return { crouch: S.mode === 'ground' && Math.abs(S.s) < FLAT, grind: l < 0.06 && l > 0.01 }; }, 14, { assist: true });
  const each = twice.events.filter(e => e.type === 'lipEnd').map(e => e.points / e.mult / (1 + (e.fakie ? 0.25 : 0) + (e.perfect ? 0.25 : 0)));
  check('points: a repeat of the previous visit pays half', each.length > 3 && Math.abs(each[0] - 250) < 2 && each.slice(1).every(v => Math.abs(v - 125) < 2), each.map(v => v.toFixed(0)).join(' '));

  // hop off
  const hopOff = (extra) => { let hop = null; return visit(7, (S, t) => {
    if (hop === null && S.lip.inGreen && S.lip.progress > 0.6) hop = S.time;
    const since = hop === null ? -1 : S.time - hop;
    return Object.assign({ grind: hop === null && t > -0.05, crouch: since >= 0 && since < 0.05 }, extra(since));
  }, { tail: 1.2 }); };
  const jump = hopOff(q => ({ left: q > 0.08 && q < 0.3 })), grabbed = hopOff(q => ({ grab: q > 0.05 && q < 0.4 }));
  const l1 = jump.get('land')[0], l2 = grabbed.get('land')[0];
  check('hop: a crouch press leaves the grind into a small air for a spin or a grab', jump.end.exit === 'hop' && jump.get('takeoff')[0].hop && l1 && l1.rotation.yaw === 180 && l1.quality === 'clean' && l2 && l2.tricks.join() === 'Safety Grab' && Math.abs(l1.u) > 0.9 * 7,
    l1 && `${m(l1.height)}, ${l1.tricks.join()}, back at ${Math.abs(l1.u).toFixed(1)} m/s`);

  // hop, 180 with a Method and back onto the coping, with arrows every 80 ms: one visit pays each trick once
  const regrind = () => {
    const sim = Sim.create({ mode: 'ruhm' }), S = sim.state, keys = ['up', 'up', 'down', 'left', 'left', 'right'], q = { chain: 0, best: 0, tops: [], gap: 9, twice: 0, ids: [] };
    let last = -9;
    sim.step(DT, { crouch: true });
    while (S.phase !== 'done') {
      const o = {}, t = S.lip.t - 0.02, a = S.airTime / PACE, rest = (2 * Math.sqrt(2 * S.apex / G) - S.airTime) / PACE;
      if (S.mode === 'ground') { o.crouch = Math.abs(S.s) <= FLAT; o.grind = S.s * S.u > 0 && toLip(S) < 0.08; }
      else if (S.mode === 'grind') { o.grind = true; o.crouch = S.lip.inGreen && S.lip.progress > 0.5; if (t > 0 && t % 0.08 < 0.04) o[keys[Math.floor(t / 0.08) % 6]] = true; }
      else if (S.mode === 'air') { o.left = a > 0.02 && a < 0.1; o.grab = a > 0.03 && rest > 0.1; o.down = o.grab && a > 0.06; o.grind = rest < 0.07; }
      sim.step(DT, o);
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
  check('hop: two per visit, the second smaller, nothing pays twice', farm.best === 2 && farm.tops[1] < farm.tops[0] && farm.tops[0] < 0.6 && !farm.twice && farm.gap >= 0.149, `${farm.tops.map(m).join(' ')}, ${farm.gap.toFixed(2)} s between variants`);

  // grabs
  const air = (input, h) => { const q = visit(V(h || 3), (S, t) => S.mode === 'air' ? input(S.airTime / PACE, t) : {}, { air: false }), e = q.get('land')[0] || q.get('bail')[0]; return { q, e, ids: q.get('trick').map(v => v.id).join() }; };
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
  const free = (keys, from) => visit(V(2.5), (S, t) => { const o = {}; for (const k of keys) o[k] = S.mode === 'ground' && t > -(from || 0.2); return o; }, { after: 9, tail: 9 });
  const arb = [];
  const meaning = (name, ok) => { if (!ok) arb.push(name); };
  for (const k of ['left', 'right', 'up', 'down']) {
    const side = k === 'left' || k === 'right', axis = side ? 'yaw' : 'flips', turn = q => q.get('land')[0].rotation[axis];
    meaning(k + ' alone throws', turn(free([k])) > 0);
    const g = visit(V(2.5), hold('grind', 0.7, [k])), carved = visit(V(2.5), (S, t) => ({ [k]: true, grind: t > -0.05 && !(S.lip.progress > 0.6) }), { tail: 0.4 });
    meaning(k + ' in a grind is a variant', g.variants.length === 1 && !g.get('pivot').length);
    meaning(k + ' held into the grind is none', carved.start && !carved.variants.length && !carved.get('pivot').some(e => e.at > carved.start.at));
    const reserved = visit(9.7, (S, t) => ({ plant: true, [k]: t > -0.15 }), { after: 9 }); // too fast for the plant: a plain air
    meaning(k + ' with plant held throws nothing', last(reserved) && reserved.S.yaw === 0 && reserved.S.pitch === 0 && !reserved.get('pivot').length);
    const flat = Sim.create({ mode: 'frei' }); flat._place(-2.8, 4, 1);
    for (let i = 0; i < 40; i++) flat.step(DT, { grind: true, [k]: i > 3 });
    meaning(k + ' with grind held is no 180', !flat.drainEvents().some(e => e.type === 'pivot'));
    if (side) {
      const sim = Sim.create({ mode: 'frei' }), S = sim.state, ev = []; sim._place(4, 11.5, 1);
      for (let i = 0; i < 400 && !ev.some(e => e.type === 'land'); i++) { sim.step(DT, { [k]: S.mode === 'ground' }); ev.push(...sim.drainEvents()); }
      meaning(k + ' held from the ramp hops, then spins', ev.filter(e => e.type === 'pivot').length === 1 && ev.find(e => e.type === 'land').rotation.yaw >= 180);
    }
    const grabFlip = visit(V(2.5), (S, t) => ({ grab: S.mode === 'ground', [k]: S.mode === 'ground' && t > -0.2 }), { after: 9, tail: 9 });
    meaning(k + ' with grab held is no flip', side || grabFlip.get('land')[0].rotation.flips === 0);
    const stall = visit(5, (S, t) => ({ grind: t > -0.05 && t < 0.05, [k]: t > 0.15 }));
    meaning(k + ' in a rock', stall.end.trick === (side ? 'rocknroll' : 'rock') && stall.end.names.length === 1);
    const inv = visit(5, (S, t) => ({ plant: t > -0.05 && !(S.lip.progress > 0.8), [k]: S.lip.inGreen }));
    meaning(k + ' in an Invert', inv.end.trick === (k === 'up' ? 'deathdrop' : 'invert'));
  }
  const mid = (h, f) => visit(V(h), (S, t) => S.mode === 'air' ? f(S.airTime / PACE, S) : {}, { air: false });
  const turned = q => q.get('land')[0].rotation;
  meaning('grind held in the air blocks a spin and a flip', ['left', 'up'].every(k => { const q = mid(3, a => ({ plant: true, [k]: a > 0.1 })); return !turned(q).yaw && !turned(q).flips; }));
  meaning('an arrow held through a coping key needs a new press', !turned(mid(3, a => ({ plant: a < 0.3, left: a > 0.1 }))).yaw);
  meaning('grab and left spin, grab and up do not flip', (() => { const q = mid(3, (a, S) => ({ grab: a > 0.1 && airLeft(S) > 0.1, left: a > 0.1, up: a > 0.2 })); return turned(q).yaw >= 180 && !turned(q).flips && q.get('trick').some(e => e.id === 'liukang'); })());
  const carried = hopOff(q => ({ left: true })), again = hopOff(q => ({ left: q < 0 || q > 0.05 }));
  meaning('an arrow held in the grind does not spin the hop, a new press does', turned(carried).yaw === 0 && turned(again).yaw === 180);
  const spoiled = visit(5, (S, t) => ({ plant: t > -0.05 && !(S.lip.progress > 0.8), up: (t > 0.25 && t < 0.3) || S.lip.inGreen }));
  meaning('up before the green spoils the Death Drop', spoiled.end.trick === 'invert');
  const both = visit(5, (S, t) => ({ grind: t > -0.1 && t < 0.03, plant: t > -0.05 && t < 0.03 }));
  meaning('the later of grind and plant wins', both.end.trick === 'handplant');
  const once = visit(5, (S, t) => ({ grind: t > -0.05 && t < 0.05, left: t > 0.3 }), { tail: 0.6 });
  meaning('a press used for the Rock n\' Roll is no 180 later', once.end.trick === 'rocknroll' && !once.get('pivot').length);
  check('arbiter: every arrow press has one meaning', !arb.length, arb.join('; ') || 'left, right, up, down');

  // lines over a whole run
  const line = (act, opts) => run(S => {
    if (S.lip.kind) return act.key ? { [act.key]: act.tap ? false : !(S.lip.inGreen && S.lip.progress > 0.7), up: !!act.up && S.lip.inGreen } : {};
    const l = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9, f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT);
    const o = { crouch: S.mode === 'ground' && (Math.abs(S.s) <= FLAT || (S.s * S.u > 0 && S.cue.release !== null && f < S.cue.release)) };
    if (act.key && l < 0.06) o[act.key] = true;
    return o;
  }, 100, Object.assign({ mode: 'ruhm', assist: true }, opts));
  const lines = { air: {}, grind: { key: 'grind' }, stall: { key: 'grind', tap: true }, plant: { key: 'plant' }, 'Death Drop': { key: 'plant', up: true } };
  const tops = {};
  for (const n in lines) { // lip speed of the last ten walls, as height
    let list = [];
    const act = lines[n], was = { u: 0, mode: '' };
    const r = line(act), sim = Sim.create({ mode: 'frei' }), S = sim.state;
    sim.step(DT, { crouch: true });
    for (let i = 0; i < 60 / DT; i++) {
      const l = S.mode === 'ground' && S.s * S.u > 0 ? toLip(S) : 9, f = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT);
      const o = { crouch: S.mode === 'ground' && (Math.abs(S.s) <= FLAT || (S.s * S.u > 0 && S.cue.release !== null && f < S.cue.release)) };
      if (S.lip.kind) { if (act.key) o[act.key] = !act.tap && !(S.lip.inGreen && S.lip.progress > 0.7); o.up = !!act.up && S.lip.inGreen; } else if (act.key && l < 0.06) o[act.key] = true;
      was.u = S.u; was.mode = S.mode;
      sim.step(DT, o);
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
      const left = 2 * Math.sqrt(2 * S.apex / G) - S.airTime, coast = S.tuck * T.FLIP_OPEN * T.TUCK_FLIP / (1 - T.TUCK_FLIP) * T.TUCK_TIME * 0.4;
      return { crouch: left / PACE < 0.06 || (S.pitch !== 0 && left > 0.35 && S.pitch + left * T.FLIP_OPEN + coast < Math.PI * 4) };
    }
    if (S.mode !== 'ground') return {};
    const crouch = rise ? (at !== null && f < at) || (f > 0.4 && l > 0.05 && l < 0.21) : a <= FLAT || a > S_VERT || (at !== null && 1 - f < at);
    return { crouch, up: wall % 2 === 0 && l < 0.2, plant: wall % 2 === 1 && l < 0.1 };
  }, 100, { mode: 'ruhm', assist: true });
  check('score: regrinding pays less than a mixed line or a spin expert', !mixed.S.result.bails && farm.score < mixed.S.score / 3 && farm.score < 150000, `${farm.score} vs ${mixed.S.score}`);
  check('line: tricks pay more than plain airs, a single one stays below gold', tops['Death Drop'].r.S.score > tops.air.r.S.score && Object.values(tops).every(v => v.r.S.result.medal !== 'gold'), Object.entries(tops).map(([n, v]) => `${n} ${v.r.S.score}`).join(', '));
  const hints = r => r.events.filter(e => e.type === 'coach' && ['grind', 'arrows', 'plant'].includes(e.id)).map(e => e.id).join(' ');
  check('coach: grind until the first one, then arrows and plant, three times each', hints(tops.air.r) === 'grind grind grind' && hints(tops.grind.r) === 'arrows arrows plant arrows plant plant', hints(tops.grind.r));
  check('pose: coping tricks are orthonormal, no jumps', Object.values(tops).every(v => v.r.orientation < 1e-6 && v.r.jump < 0.4), 'max step ' + Math.max(...Object.values(tops).map(v => v.r.jump)).toFixed(3) + ' m');
  const need = 'fifty axle fiveo soul fsslide bsslide backslide rock rocknroll toestall handplant invert deathdrop safety liukang method cannonball spin180 backflip2'.split(' ');
  check('contract: TRICKS with name, family and points', need.every(id => TRICKS[id] && TRICKS[id].name && TRICKS[id].points > 0 && ['grind', 'slide', 'stall', 'plant', 'grab', 'spin', 'flip'].includes(TRICKS[id].family)));
}

// 11 turning
{
  const T = Sim.TUNING;
  // An air of `h` m. keys(a, left): real seconds since the takeoff (negative on the way up) and until the touchdown.
  const air = (h, keys, o) => {
    o = Object.assign({ from: S_LIP - 0.1 }, o);
    const sim = Sim.create({ mode: 'frei', assist: o.assist }), S = sim.state, p0 = Sim.rampPoint(o.from), ev = [], log = [];
    sim._place(o.from, Math.sqrt(2 * G * (h + H - p0.y - p0.ny * 0.95)), 1);
    let end = null;
    for (let i = 0; i < 700 && (end === null || S.time - end < 0.5); i++) {
      const up = S.mode === 'air', a = up ? S.airTime / PACE : -toLip(S), left = up ? airLeft(S) : 9;
      sim.step(DT, end === null ? keys(a, left) : {});
      for (const e of sim.drainEvents()) { ev.push(e); if (e.type === 'land' || e.type === 'bail') end = S.time; }
      if (S.mode === 'air') log.push(Object.assign({ yaw: S.yaw, rate: S.yawRate, pitch: S.pitch, flips: S.flipTarget }, S.spin));
    }
    const e = ev.find(q => q.type === 'land' || q.type === 'bail');
    return { S, ev, log, e, yaw: e.rotation ? e.rotation.yaw : e.reason, flips: e.rotation && e.rotation.flips, n: t => ev.filter(q => q.type === t).length };
  };
  const tk = (a, left) => a > 0.04 && left > 0.2, no = () => false;
  const row = (h, tuck) => air(h, (a, left) => ({ left: a >= 0.05, crouch: tuck(a, left) })).yaw;
  const reach = [[0.2, no, 180], [1.7, no, 360], [3.5, no, 540], [1, tk, 360], [1.7, tk, 540], [2.5, tk, 720], [3.5, tk, 900]];
  check('spin: reachable from a hold 0.05 s after the takeoff', reach.every(([h, f, want]) => row(h, f) === want), reach.map(([h, f]) => `${h} m ${f === tk ? 'tucked' : 'open'} ${row(h, f)}`).join(', '));

  // any press, any length, any tuck: clean landing, nothing happens afterwards
  let n = 0, bad = 0, afterwards = 0;
  const shapes = [no, tk, (a, left) => a > 0.1 && a < 0.35, (a, left) => left < 0.6 && left > 0.3];
  for (let h = 0.2; h < 4.9; h += 0.51) for (const tuck of shapes) for (const len of [0.05, 0.3, 9]) for (let at = -0.3; at < 2 * Math.sqrt(2 * h / G) / PACE; at += 0.09) {
    const key = n % 2 ? 'left' : 'right', q = air(h, (a, left) => ({ [key]: a >= at && a < at + len, crouch: a > 0 && tuck(a, left) }), at < 0 ? { from: S_VERT - 1.2 } : {});
    n++; if (q.e.type === 'bail' || q.e.quality !== 'clean') bad++;
    if (q.ev.slice(q.ev.indexOf(q.e)).some(e => e.type === 'pivot')) afterwards++;
  }
  check('spin: with assist no press bails, slips or turns after the landing', !bad && !afterwards, `${n} airs, ${bad} not clean, ${afterwards} late turns`);

  const taps = k => air(4.5, a => ({ left: a > 0.1 && a < 0.1 + k * 0.1 && (a * 10) % 1 < 0.5 }));
  const early = air(3, a => ({ left: a > 0.1 && a < 0.2 })), rush = air(3, a => ({ left: a < 0 }), { from: S_VERT - 1.2 });
  check('spin: one 180 per tap', [1, 2, 3].every(k => taps(k).yaw === k * 180), [1, 2, 3].map(k => taps(k).yaw).join(' '));
  check('spin: an arrow held over the lip starts at full rate, one in the air spins up in 0.06 s', Math.abs(rush.log[1].rate - T.SPIN_OPEN) < 0.01 && early.log.find(q => q.rate > 0.95 * T.SPIN_OPEN) &&
    early.log.findIndex(q => q.rate > 0.95 * T.SPIN_OPEN) - early.log.findIndex(q => q.rate > 0) <= 0.07 / DT);
  const last = air(2, (a, left) => ({ left: left < 0.15 })), lateLog = last.log[last.log.length - 1];
  check('spin: a press without time is refused', last.yaw === 0 && last.n('spinLate') === 1 && lateLog.late && lateLog.target === 0 && last.e.quality === 'clean');
  const st = air(3, (a, left) => ({ left: a > 0.05 && a < 0.6 })), goals = st.ev.filter(e => e.type === 'spinGoal').map(e => e.target);
  check('spin: state and events', goals.join() === '180,360' && st.log.every((q, i) => !i || q.done >= st.log[i - 1].done) && st.log.some(q => q.dir === 1 && q.target === 180 && !q.aligned) && st.log[st.log.length - 1].done === 360 &&
    st.log[st.log.length - 1].dir === 0 && st.log[st.log.length - 1].aligned && st.ev.filter(e => e.type === 'trick').map(e => e.id).join() === 'spin180,spin360' && st.S.spin.target === 0, goals.join(' → '));
  const turnBack = air(4, a => ({ left: a > 0.05 && a < 0.1, right: a > 0.15 && a < 0.2 })), other = air(4, a => ({ left: a > 0.05 && a < 0.1, right: a > 0.7 && a < 0.75 }));
  check('spin: against a running spin nothing is added, afterwards it turns back', turnBack.yaw === 180 && other.yaw === 0 && other.log.some(q => q.dir === -1 && q.target === 180));

  // flips
  const flip = (h, keys, o) => air(h, keys, o);
  const one = flip(3, a => ({ up: a > 0.1 && a < 0.15 })), two = flip(3.5, (a, left) => ({ up: a > 0.02, crouch: tk(a, left) })), open = flip(3.5, a => ({ up: a > 0.02 }));
  const low = flip(1.2, a => ({ up: a > 0.1 })), tooLate = flip(3, (a, left) => ({ down: left < 0.4 }));
  check('flip: a press in the air is one flip, held and tucked two', one.flips === 1 && two.flips === 2 && open.flips === 1 && [one, two, open].every(q => q.e.quality === 'clean') && one.log.some(q => q.flips === 1) && two.log.some(q => q.flips === 2));
  check('flip: too low or too late is blocked once', [low, tooLate].every(q => q.flips === 0 && q.n('flipBlocked') === 1 && q.e.quality === 'clean') && !low.ev.find(e => e.type === 'flipBlocked').late && tooLate.ev.find(e => e.type === 'flipBlocked').late);
  const both = air(3.5, (a, left) => ({ left: a > 0.05, down: a > 0.1, crouch: tk(a, left) }));
  check('flip: spins along', both.flips >= 1 && both.yaw >= 360 && both.e.quality === 'clean', `${both.flips} flips, ${both.yaw}°`);

  // pure physics: momentum
  const short = air(3, a => ({ left: a > 0.1 && a < 0.16 }), { assist: false }), tuckT = air(3, a => ({ left: a > 0.1 && a < 0.16, crouch: a > 0.4 && a < 0.7 }), { assist: false });
  const calm = short.log.slice(-60), rates = tuckT.log.map(q => q.rate);
  check('pure: a press adds momentum, it coasts, a tuck turns faster', calm.every(q => Math.abs(q.rate - calm[0].rate) < 1e-9) && calm[0].rate > 0.5 && Math.abs(Math.max(...rates) / calm[0].rate - 1 / (1 - T.TUCK_YAW)) < 0.02 && !short.n('spinGoal'));

  // random presses in the air: the ramp stays calm
  let seed = 5, ghosts = 0, presses = 0, airs = 0, bails = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 3; i++) {
    let key = '', until = 0, next = 0, ground = -9, was = {};
    const r = run((S, t) => {
      if (t >= next) { key = rnd() < 0.5 ? 'left' : 'right'; until = t + 0.05 + rnd() * 0.5; next = until + rnd() * 0.5; }
      const o = { crouch: S.mode === 'ground' && Math.abs(S.s) < FLAT + 1.5 && S.s * S.u > 0 || Math.abs(S.s) < FLAT };
      if (S.mode === 'air' && t < until) { o[key] = true; if (!was[key]) presses++; }
      if (i === 2 && S.mode === 'ground' && t < until && t > until - 0.1) { o[key] = true; if (!was[key]) ground = S.time; } // one run with presses on the ramp, too
      if (S.pivot.active && S.pivot.t < 0.05 && S.time - ground > 0.02) ghosts++;
      was = o;
      return o;
    }, 40, { assist: true });
    airs += r.airs.length; bails += r.events.filter(e => e.type === 'bail').length;
  }
  check('hop: no turn on the ramp without a press on the ramp', !ghosts && !bails && presses > 30, `${presses} presses in ${airs} airs`);

  // farms: Space held all the time, or one timed pump per crossing, and arrows without a tuck
  const farm = (pump, f) => { let k = -1, was = ''; return run((S, t) => {
    if (S.mode === 'ground' && was !== 'ground') k++;
    was = S.mode;
    const q = (Math.abs(S.s) - FLAT) / (S_VERT - FLAT);
    const o = { crouch: !pump || (S.mode === 'ground' && (q <= 0 || (S.s * S.u > 0 && S.cue.release !== null && q < S.cue.release))) };
    return Object.assign(o, S.mode === 'air' ? f(k, t, S) : {});
  }, 100, { mode: 'ruhm', assist: true }).S; };
  const p = (t, i) => Math.floor(t * 9) % 4 === i;
  const tap = farm(false, (k, t, S) => ({ left: S.airTime < 0.2 })), alternate = farm(true, (k, t, S) => ({ left: k % 2 === 1 || S.airTime < 0.2 }));
  check('score: a lone 180 pays in full, alternating taps and holds on a timed pump earns gold', tap.score >= 30000 && tap.score < farm(false, () => ({ left: true })).score && alternate.result.medal === 'gold', `${tap.score}, ${alternate.score}`);
  const wild = [];
  for (let i = 1; i <= 8; i++) {
    let x = i * 7919, key = null, until = 0, next = 0;
    const r = () => (x = (x * 16807) % 2147483647) / 2147483647, keys = ['left', 'right'];
    wild.push(farm(true, (k, t) => { if (t >= next) { key = keys[Math.floor(r() * keys.length)]; until = t + 0.06 + r() * 0.5; next = until + 0.2 + r() * 1.2; } return t < until ? { [key]: true } : {}; }));
  }
  check('score: random Left / Right on a timed pump stays below gold', wild.every(S => S.result.medal !== 'gold' && !S.result.bails), 'best ' + Math.max(...wild.map(S => S.score)));
  const farms = {
    'hold': farm(false, () => ({ left: true })), 'timed pump, hold': farm(true, () => ({ left: true })), 'hold + grab': farm(true, (k, t, S) => ({ left: true, grab: airLeft(S) > 0.08 })),
    'spin / flip': farm(false, k => k % 2 ? { left: true } : { up: true }), 'spin / spin + flip': farm(false, k => ({ left: true, up: k % 2 === 1 })), 'mash arrows': farm(false, (k, t) => ({ left: p(t, 0), up: p(t, 1), right: p(t, 2), down: p(t, 3) }))
  };
  check('score: arrows without a tuck stay below gold', Object.values(farms).every(S => S.score < 97000 && S.result.medal !== 'gold' && !S.result.bails), Object.entries(farms).map(([k, S]) => k + ' ' + S.score).join(', '));
}

// 12 contract
{
  const S = Sim.create({}).state;
  const keys = ('time phase mode wall s u z vz pos n fwd com vel leg lean load speed fakie airTime airHeight apex yaw pitch yawRate ' +
    'pitchRate tuck grab grabTime grind bail pumpWindow pumpGain score pending mult line maxHeight bestHeight timeLeft lives hype ' +
    'tricks lastAir coach result pace pivot cue lip spin flipTarget').split(' ');
  const missing = keys.concat('grabTrick').filter(k => S[k] === undefined);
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
