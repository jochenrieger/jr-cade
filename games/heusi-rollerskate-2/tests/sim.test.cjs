// Bots and contract checks for the Heusi Rollerskate 2 simulation.
// node games/heusi-rollerskate-2/tests/sim.test.cjs
const path = require('path');
const Sim = require(path.join(__dirname, '..', 'src', 'sim.js'));
const { FLAT, S_LIP, S_VERT, H } = Sim.RAMP;
const DT = 1 / 120, G = 9.81;
const rows = [];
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

// policy(state, t) → input
function run(policy, seconds, opts) {
  const sim = Sim.create(Object.assign({ mode: 'frei' }, opts));
  const S = sim.state, r = { sim, S, airs: [], peaks: [], walls: 0, events: [], maxLoad: 0, orientation: 0, jump: 0 };
  sim.step(DT, { crouch: true });
  let last = S.u, px = null, pmode = '';
  for (let i = 0; i < seconds * 120 && S.phase !== 'done'; i++) {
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
check('naive: settles at 1 to 2.3 m', nEnd >= 1 && nEnd <= 2.3, m(nEnd));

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
function launch(height, key, tuck, opts, commit) {
  const sim = Sim.create(Object.assign({ mode: 'frei' }, opts)), S = sim.state;
  const p0 = Sim.rampPoint(S_VERT - 2);
  sim._place(S_VERT - 2, Math.sqrt(2 * G * (height + H - p0.y - p0.ny * 0.95)), 1);
  const ev = [];
  let max = 0;
  for (let i = 0; i < 480; i++) {
    const air = S.mode === 'air';
    sim.step(DT, { [key]: !air, crouch: air ? tuck(S) : !!commit && Math.abs(S.s) > S_LIP - 0.1 });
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
  const f = launch(2, 'up', spot(Math.PI * 2, 'pitch')), g = launch(0.8, 'up', () => false, { assist: false });
  const c = launch(0.8, 'up', () => false, {}, true);
  check('flip: tucked Backflip clean from 2 m', f.end.quality === 'clean' && f.tricks.includes('Backflip'), `${(f.S.pitch * 57.2958).toFixed(0)}° ${f.end.quality || f.end.reason}`);
  check('flip: open from 0.8 m bails without assist or when committed', g.end.type === 'bail' && c.end.type === 'bail', `${(g.S.pitch * 57.2958).toFixed(0)}° ${(c.S.pitch * 57.2958).toFixed(0)}°`);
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
  const ex = expert(x.up, x.lead, x.down), ruhm = (f, o) => run(f, 100, Object.assign({ mode: 'ruhm' }, o));
  // spinning expert: open 360s alternate with tucked 540s
  let airs = 0, was = '';
  const count = S => { if (S.mode === 'air' && was !== 'air') airs++; was = S.mode; };
  const nearLip = (S, d) => S.mode === 'ground' && S.s * S.u > 0 && (S_LIP - Math.abs(S.s)) / Math.max(1, Math.abs(S.u)) < d;
  const spot540 = spot(Math.PI * 3, 'yaw');
  const spin = ruhm(S => {
    count(S);
    const air = S.mode === 'air';
    return { crouch: air ? airs % 2 === 0 && S.apex > 2 && spot540(S) : ex(S).crouch, left: nearLip(S, 0.25) };
  });
  airs = 0; was = '';
  const grabs = ruhm(S => { count(S); return Object.assign(ex(S), { grab: S.mode === 'air' && airs % 2 === 0 && S.vel.y > -1 }); });
  check('score: empty/grab airs stay below spins', grabs.S.score < spin.S.score * 0.85, `${grabs.S.score} vs ${spin.S.score} (spin bails ${spin.S.result.bails})`);
  // best case without rotation: every air grabbed until 80 ms before contact
  const held = ruhm(S => Object.assign(ex(S), { grab: S.mode === 'air' && 2 * Math.sqrt(2 * S.apex / G) - S.airTime > 0.08 }));
  check('score: no gold without rotation', held.S.result.bails === 0 && held.S.score <= 75000 && held.S.result.medal !== 'gold', `${held.S.score} points`);
  // a stronger pump policy with the throws on autopilot
  const pump = expert(3, 0.08, 8.5), hold = S => S.mode === 'air' && 2 * Math.sqrt(2 * S.apex / G) - S.airTime > 0.08;
  airs = 0; was = '';
  const farm = ruhm(S => {
    count(S);
    const lip = S.mode === 'ground' && S.s * S.u > 0 && Math.abs(S.s) > 7.8;
    return { crouch: !!pump(S).crouch, grab: hold(S), left: lip, up: lip && airs % 2 === 0, down: lip && airs % 2 === 1 };
  });
  check('score: untucked combo farming stays below spins', farm.S.result.bails === 0 && farm.S.score < spin.S.score, `${farm.S.score} vs ${spin.S.score}`);
  const plain = ruhm(pump), grabbed = ruhm(S => ({ crouch: !!pump(S).crouch, grab: hold(S) }));
  check('medal: gold needs a rotation', [plain, grabbed].every(r => r.S.score >= 80000 && r.S.result.medal === 'silber' && r.S.result.goldBlocked === true) &&
    spin.S.result.medal === 'gold' && spin.S.result.goldBlocked === false, `${plain.S.score} and ${grabbed.S.score} points`);

  // release time sweep over one transition at medium speed
  const widths = [7, 8, 9].map(v => {
    let n = 0;
    for (let i = -30; i < 110; i++) {
      const sim = Sim.create({ mode: 'frei' }), arc = Math.round(FLAT / v * 120);
      sim._place(0, v, 0);
      let e = null;
      for (let t = 0; t < 400 && !e; t++) { sim.step(DT, { crouch: t < arc + i }); e = sim.drainEvents().find(q => q.type === 'pump'); }
      if (e && e.quality === 'perfekt') n++;
    }
    return n * DT * 1000;
  });
  check('pump: perfekt window is 150 to 250 ms', widths.every(ms => ms >= 150 && ms <= 250), widths.map(ms => ms.toFixed(0) + ' ms').join(' '));
  const pts = (r, i) => r.events.filter(e => e.type === 'land' && e.tricks.includes('Safety Grab'))[i];
  const g1 = pts(grabs, 0), g2 = pts(grabs, 1);
  check('score: a second grab-only air is a repeat', g2.points < 0.75 * g1.points / g1.mult * g2.mult * (g2.height / g1.height) ** 2, `${g1.points} then ${g2.points}`);

  // bail once, then ride with flat-only crouching
  const gaps = [];
  for (const height of [1.5, 2, 2.5, 3]) {
    const sim = Sim.create({ mode: 'frei' }), S = sim.state, q = Sim.rampPoint(S_VERT - 2);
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
  check('bail: back in the air within 2.5 to 5.5 s', gaps.every(v => v.gap >= 2.5 && v.gap <= 5.5 && v.rec > 0.5), gaps.map(v => v.gap && v.gap.toFixed(2) + ' s').join(' '));

  let slams = 0, small = 0, flipsDone = 0, top = 0;
  for (const key of ['up', 'down']) for (let h = 0.3; h <= 3.8; h += 0.05) {
    const r = launch(h, key, () => false);
    top = Math.max(top, r.max);
    if (r.end.type !== 'land') slams++;
    if (h <= 1.5 && r.S.pitch) small++;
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
    const sim = Sim.create({ mode: 'frei' }), S = sim.state, q = {};
    sim.step(DT, { crouch: true });
    for (let i = 0; i < 75 * 120; i++) {
      const a = Math.abs(S.s);
      since = a > FLAT && S.s * S.u > 0 ? since + 1 : 0;
      sim.step(DT, i < until * 120 ? bot(S, since) : ex(S));
      for (const e of sim.drainEvents()) {
        if (e.type === 'pump' && !seen) q[e.quality] = (q[e.quality] || 0) + 1;
        if (e.type === 'coach' && e.id === id && seen === null) seen = S.time;
        if (e.type === 'takeoff') {
          if (i < until * 120) airs++;
          else { cleared = !S.coach || (S.coach.id !== 'early' && S.coach.id !== 'late'); i = 1e9; }
        }
      }
      if (i === until * 120 - 1 && (!S.coach || S.coach.id !== id)) seen = null;
    }
    return { ok: seen !== null && !airs && cleared, info: `${seen && seen.toFixed(1)} s, ${airs} airs, cleared ${cleared}, ${JSON.stringify(q)}` };
  };
  const tardy = helped((S, since) => ({ crouch: Math.abs(S.s) < FLAT || (since > 0 && since < 36) }), 'early', 40);
  check('coach: late releases get the early hint until a takeoff', tardy.ok, tardy.info);
  const hasty = helped(S => ({ crouch: Math.abs(S.s) < FLAT && S.s * S.u < 0 }), 'late', 12);
  check('coach: early releases get the late hint until a takeoff', hasty.ok, hasty.info);

  const recs = (r, kind) => r.events.filter(e => e.type === 'record' && e.kind === kind);
  const rec = ruhm(ex, { best: { height: 2, score: 5000 } }), hs = recs(rec, 'height').map(e => e.value);
  check('record: height needs 5 cm over the best', hs.length > 0 && hs.every((v, i) => v >= (i ? hs[i - 1] : 2) + 0.05), hs.map(m).join(' '));
  check('record: score once, none on a first run', recs(rec, 'score').length === 1 && !grabs.events.some(e => e.type === 'record'));

  const ends = [];
  for (const f of [naive, ex, passive]) {
    const r = ruhm(f), L = r.events[r.events.length - 2];
    ends.push({ over: r.S.time - 75, ok: r.S.phase === 'done' && (r.S.time - 75 > 2.95 || L.type === 'land' || r.events.slice(-4).some(e => e.type === 'land')) });
  }
  check('ending: rides on to a landing or for 3 s', ends.every(e => e.ok && e.over < 5.2), ends.map(e => e.over.toFixed(2) + ' s').join(' '));
}

// 9 contract
{
  const S = Sim.create({}).state;
  const keys = ('time phase mode wall s u z vz pos n fwd com vel leg lean load speed fakie airTime airHeight apex yaw pitch yawRate ' +
    'pitchRate tuck grab grabTime grind bail pumpWindow pumpGain score pending mult line maxHeight bestHeight timeLeft lives hype ' +
    'tricks lastAir coach result').split(' ');
  const missing = keys.filter(k => S[k] === undefined);
  const flip = launch(2, 'up', spot(Math.PI * 2, 'pitch')), L = flip.end, A = flip.S.lastAir;
  check('contract: land event and lastAir', L.clean === true && L.rotation.yaw === 0 && L.rotation.flips === 1 && L.grab === false &&
    A.height === L.height && A.points === L.points && A.tricks.join() === 'Backflip', JSON.stringify(A));
  check('contract: all state fields', !missing.length, missing.join() || keys.length + ' fields');
  check('no NaN anywhere', nan === null, nan || '');
}

const w = Math.max(...rows.map(r => r[1].length));
for (const r of rows) console.log(r[0].padEnd(5) + r[1].padEnd(w + 2) + r[2]);
console.log(failed ? `${failed} of ${rows.length} checks failed` : `${rows.length} checks passed; peak load naive ${n.maxLoad.toFixed(1)} g, expert ${x.r.maxLoad.toFixed(1)} g`);
process.exit(failed ? 1 : 0);
