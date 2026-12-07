#!/usr/bin/env node
/* Acorn Overdrive · Neon Apex – deterministic checks of the simulation contract in docs/PHYSICS.md.
   Run: node games/acorn-apex/tests/sim.test.cjs */
'use strict';
const assert = require('node:assert/strict');
const Sim = require('../src/sim.js');

const DEFAULTS = Object.assign({}, Sim.TUNE);
const Q = {};
const input = o => Object.assign({ crouch: false, dir: 0, tail: false, boost: false, brake: false }, o);
let passed = 0, failed = 0;
function test(name, fn) {
  Object.assign(Sim.TUNE, DEFAULTS);
  try { fn(); passed++; console.log('PASS', name); }
  catch (err) { failed++; console.log('FAIL', name + '\n     ' + String(err.message).split('\n')[0]); }
}
/** Step a session, calling drive(S, inp) before each tick. Returns the events seen. */
function run(S, seconds, drive, inp) {
  inp = inp || input();
  const seen = [];
  for (let i = 0; i < Math.round(seconds * 120) && !S.ended; i++) {
    if (drive) drive(S, inp);
    Sim.step(S, inp);
    for (const e of S.events) seen.push(Object.assign({ at: S.time }, e));
    S.events.length = 0;
  }
  return seen;
}
/** Juno alone on a circuit, already rolling, with no clock to wait for. */
function solo(track, s, v, x) {
  const S = Sim.create({ track: track || 'ring', laps: 0, seed: 5 });
  const R = S.player; R.s = s == null ? 30 : s; R.v = v == null ? 28 : v; R.x = x || 0; R.idle = 0;
  S.acorns.length = 0;
  return S;
}
/** A whole race with a pilot on Juno's skates. */
function race(track, opts, seed, tweak) {
  const S = Sim.create({ track, seed: seed == null ? 5 : seed });
  const o = Sim.pilotOpts(opts), inp = input(), seen = [];
  for (let i = 0; i < 120 * 400 && !S.ended; i++) {
    Sim.pilot(S, S.player, inp, o);
    if (tweak) tweak(inp, S);
    Sim.step(S, inp);
    for (const e of S.events) if (e.r === 0 || e.r == null) seen.push(e);
    S.events.length = 0;
  }
  return { S, P: S.player, seen };
}
/** The tightest stretch of a circuit and the straightest 60 m. */
function spots(T) {
  let berm = 0, straight = 0, best = 1e9;
  for (let i = 0; i < T.n; i++) {
    if (Math.abs(T.kap[i]) > Math.abs(T.kap[berm])) berm = i;
    let m = 0; for (let j = 0; j < 60; j++) m = Math.max(m, Math.abs(T.kap[(i + j) % T.n]), Math.abs(T.kv[(i + j) % T.n]) * 3);
    const near = f => Sim.ahead(T, f.s, i) < 70 || Sim.ahead(T, i, f.s) < 20;
    const clear = !T.kickers.some(near) && !T.pads.some(near);
    if (clear && m < best) { best = m; straight = i; }
  }
  return { berm, straight };
}
/** Hold the line by steering against the corner, so a check can look at speed alone. */
const hold = (S, inp) => { const R = S.player, T = S.track; Sim.seg(T, R.s, Q); inp.dir = Sim.clamp((Q.kap * R.v * R.v + 9.81 * Math.sin(Q.bank) + 3.6 * (0 - R.x) * 2 - 3 * R.vx) / 20, -1, 1); };

test('three closed circuits with a start straight, banked berms and their features on the lap', () => {
  assert.equal(Sim.CIRCUITS.length, 3);
  for (const def of Sim.CIRCUITS) {
    const T = Sim.track(def.id);
    assert.ok(T.L > 550 && T.L < 1200, def.id + ' length ' + T.L);
    assert.ok(Math.abs(T.ds - 1) < 0.01, 'one sample per metre');
    assert.ok(Math.hypot(T.X[T.n] - T.X[0], T.Z[T.n] - T.Z[0]) < 1e-9, 'closed');
    assert.ok(Math.abs(Math.abs(T.th[T.n] - T.th[0]) - 2 * Math.PI) < 1e-6, 'one full turn');
    assert.ok(T.kMax < 1 / 16 && T.kMax > 1 / 60, def.id + ' tightest radius ' + (1 / T.kMax).toFixed(1));
    for (let i = 0; i < T.n; i++) {
      assert.ok(Math.abs(T.kap[i + 1] - T.kap[i]) < 0.004, 'curvature has no step at ' + i);
      assert.ok(Math.abs(T.bank[i]) <= 0.44 + 1e-9 && T.Y[i] > 2, 'banked and above the sea');
      assert.ok(T.bank[i] * T.kap[i] <= 1e-6 || Math.abs(T.kap[i]) < 0.012, 'the outside of a berm is the high side');
    }
    for (let s = 40; s < 66; s++) assert.ok(Math.abs(Sim.seg(T, s, Q).kap) < 0.004, def.id + ' start straight');
    for (const f of T.pads.concat(T.kickers, T.acorns)) assert.ok(f.s >= 0 && f.s < T.L && Math.abs(f.x) < Sim.W - 1);
    assert.ok(T.kickers.length >= 1 && T.pads.length >= 3 && T.acorns.length >= 5);
    assert.ok(def.laps >= 2);
  }
});

test('the cross-section: a flat with a bank that rises to the rail', () => {
  assert.equal(Sim.bankY(0), 0); assert.equal(Sim.bankY(Sim.WF), 0);
  assert.ok(Math.abs(Sim.bankY(Sim.W) - 1.25) < 1e-9 && Math.abs(Sim.bankSlope(Sim.W) - 1) < 1e-9, '45° at the rail');
  assert.equal(Sim.bankSlope(-Sim.W), -Sim.bankSlope(Sim.W));
  const T = Sim.track('ring'), a = Sim.point(T, 40, -3, 0, {}), b = Sim.point(T, 40, 3, 0, {});
  assert.ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - 6) < 1e-6, 'x is metres across the track');
});

test('standing up in a berm adds speed, on a straight it does not, crouching in a berm costs a third', () => {
  Sim.TUNE.ROLL = 0; Sim.TUNE.AERO = 0; Sim.TUNE.AUTO = 0;
  const T = Sim.track('ring'), sp = spots(T);
  const move = (s, c, crouch) => {
    const S = solo('ring', s - 4, 27); const R = S.player; R.c = c; R.idle = 0;
    const inp = input({ crouch }); let gain = 0;
    for (let i = 0; i < 40; i++) { hold(S, inp); const v0 = R.v; Sim.step(S, inp); Sim.seg(T, R.s, Q); gain += R.v - v0 + 9.81 * Q.pit / 120; S.events.length = 0; }
    return gain;
  };
  const up = move(sp.berm, 1, false), flat = move(sp.straight + 20, 1, false), down = move(sp.berm, 0, true);
  assert.ok(up > 3, 'a pump in the berm gains ' + up.toFixed(2));
  assert.ok(Math.abs(flat) < 0.45, 'on the straight only strides act: ' + flat.toFixed(2));
  assert.ok(down < -0.5 && down > -up * 0.5, 'crouching in the berm loses, but less than a pump gains: ' + down.toFixed(2));
});

test('one pump per berm: a second stand-up in the same berm adds nothing', () => {
  Sim.TUNE.ROLL = 0; Sim.TUNE.AERO = 0; Sim.TUNE.AUTO = 0;
  const T = Sim.track('hook'), sp = spots(T);
  const S = solo('hook', sp.berm - 22, 24); const R = S.player; R.c = 1;
  const pumps = run(S, 1.6, (s, inp) => { hold(s, inp); const t = s.time; inp.crouch = t < 0.25 || (t > 0.6 && t < 0.85); }).filter(e => e.type === 'pump');
  assert.equal(pumps.length, 1, 'pumps: ' + pumps.length);
  assert.ok(R.zoneUsed >= 1 || R.zone !== 1);
});

test('overloaded legs push less, and the cue says so', () => {
  const T = Sim.track('hook'), sp = spots(T);
  const at = v => { const S = solo('hook', sp.berm, v); const R = S.player; R.c = 1; Sim.step(S, input({ crouch: true })); return { legs: R.legs, cue: Sim.pumpCue(R), q: R.q }; };
  const slow = at(20), fast = at(44);
  assert.equal(slow.legs, 1); assert.ok(slow.q > 0.6 && slow.cue > 0.6);
  assert.ok(fast.legs < 0.3, 'legs at speed ' + fast.legs.toFixed(2));
  assert.ok(fast.cue < slow.cue);
});

test('hands off, Juno pumps on her own at a share: faster than no legs, slower than a pilot', () => {
  const lap = (opts, tweak) => race('ring', Object.assign({ rolls: 0, whips: false }, opts), 5, tweak).P;
  const none = (() => { Sim.TUNE.AUTO = 0; return lap({}, i => { i.crouch = false; i.boost = false; }); })();
  Object.assign(Sim.TUNE, DEFAULTS);
  const auto = lap({}, i => { i.crouch = false; i.boost = false; });
  const pilot = lap({ skill: 1 });
  assert.ok(auto.bestLap < none.bestLap - 0.4, 'auto ' + auto.bestLap.toFixed(2) + ' vs none ' + none.bestLap.toFixed(2));
  assert.ok(pilot.bestLap < auto.bestLap - 1.5, 'pilot ' + pilot.bestLap.toFixed(2) + ' vs auto ' + auto.bestLap.toFixed(2));
  assert.equal(auto.stats.pumps, 0, 'her own pumps are not counted as the player\'s');
  assert.equal(auto.chain, 0, 'and do not build the flow');
});

test('holding the crouch forever is as good as hands off: Juno takes the legs', () => {
  const lap = hold => race('hook', { skill: 1, rolls: 0, whips: false }, 3, (i, S) => { i.crouch = hold && S.time > 0; i.boost = false; }).P;
  const off = lap(false), held = lap(true);
  assert.ok(Math.abs(held.finishTime - off.finishTime) < 3, 'held ' + held.finishTime.toFixed(1) + ' hands off ' + off.finishTime.toFixed(1));
  assert.equal(held.stats.pumps, 0); assert.equal(held.chain, 0);
  // letting go hands the legs back at once
  const S = solo('ring', 30, 10); const R = S.player;
  run(S, 2, hold, input({ crouch: true })); assert.ok(R.lazy && R.auto, 'crouched and crawling');
  run(S, 0.05, hold, input({ crouch: false })); assert.ok(!R.lazy);
});

test('strides carry her to cruising speed, a tuck keeps speed that standing loses', () => {
  const T = Sim.track('moon'), sp = spots(T);
  const S = solo('moon', sp.straight, 5);
  run(S, 3.2, hold);
  assert.ok(S.player.v > 15 && S.player.v < 23, 'after three seconds of strides: ' + S.player.v.toFixed(1));
  const coast = crouch => { const C = solo('moon', sp.straight, 38); C.player.c = crouch ? 1 : 0; run(C, 1, hold, input({ crouch })); return C.player.v; };
  const tucked = coast(true), tall = coast(false);
  assert.ok(tucked > tall + 1.2, 'tucked ' + tucked.toFixed(1) + ' standing ' + tall.toFixed(1));
  assert.ok(tall < 38 && tucked < 38);
});

test('the tail rudder carves half again as hard and costs speed', () => {
  const T = Sim.track('moon'), sp = spots(T);
  const carve = tail => { const S = solo('moon', sp.straight, 30); run(S, 0.3, null, input({ dir: 1, tail })); return S.player; };
  const plain = carve(false), rudder = carve(true);
  assert.ok(rudder.x > plain.x * 1.3, 'x ' + plain.x.toFixed(2) + ' vs ' + rudder.x.toFixed(2));
  assert.ok(rudder.v < plain.v - 0.6, 'v ' + plain.v.toFixed(2) + ' vs ' + rudder.v.toFixed(2));
  assert.ok(rudder.rudder && !plain.rudder);
});

test('the rail: a scrape costs speed, a hard hit breaks the flow, the wheels stay inside', () => {
  const T = Sim.track('moon'), sp = spots(T);
  const S = solo('moon', sp.straight, 30, 4.5); S.player.chain = 5;
  const seen = run(S, 1.2, null, input({ dir: 1 }));
  const hit = seen.find(e => e.type === 'scrape');
  assert.ok(hit && hit.side === 1 && hit.hit > 3.5, JSON.stringify(hit));
  assert.ok(seen.find(e => e.type === 'chainLost' && e.why === 'rail'));
  assert.equal(S.player.chain, 0);
  assert.ok(S.player.x <= Sim.W - Sim.RAIL + 1e-9 && S.player.v < 27);
  assert.equal(S.player.stats.scrapes, 1, 'one scrape for one contact');
});

/** Juno just before the first kicker of a circuit. */
function atKicker(v, c) {
  const S = solo('ring', 0, v == null ? 30 : v); const k = S.track.kickers[0]; const R = S.player;
  R.s = k.s - 0.2; R.x = k.x; R.c = c || 0;
  return S;
}

test('a kicker throws her, and standing up on it pops her higher', () => {
  const air = pop => {
    const S = atKicker(30, pop ? 1 : 0);
    const seen = run(S, 3, (s, inp) => { inp.crouch = false; });
    const t = seen.find(e => e.type === 'takeoff' && e.kick), end = seen.find(e => e.type === 'touch');
    return { t, end, seen };
  };
  const flat = air(false), popped = air(true);
  assert.ok(flat.t && popped.t);
  assert.ok(Math.abs(flat.t.vy - 30 * 0.17) < 0.2, 'plain launch ' + flat.t.vy.toFixed(2));
  assert.ok(popped.t.pop === 1 && Math.abs(popped.t.vy - flat.t.vy * 1.45) < 0.3, 'popped ' + popped.t.vy.toFixed(2));
  assert.ok(popped.end.t > flat.end.t + 0.3 && popped.end.height > flat.end.height + 0.8);
  assert.ok(Math.abs(popped.t.speed - flat.t.speed) < 0.6, 'the pop lifts her instead of pushing her on');
});

test('a tuck rolls her faster by the ratio of the moments of inertia', () => {
  const spin = crouch => {
    const S = atKicker(34, 0);
    run(S, 0.4, (s, i) => { i.crouch = false; });
    run(S, 0.5, (s, i) => { i.dir = 1; i.crouch = crouch; });
    return Math.abs(S.player.air.phi);
  };
  const ratio = spin(true) / spin(false);
  assert.ok(ratio > 1.7 && ratio < 2.6, 'ratio ' + ratio.toFixed(2));
});

test('a landed barrel roll pays boost and extends the flow', () => {
  const S = atKicker(34, 1);
  const seen = run(S, 3, (s, inp) => {
    const A = s.player.air;
    if (!A) { inp.dir = 0; inp.crouch = false; return; }
    const turning = A.armed && Math.abs(A.phi) < 2 * Math.PI - 1.0;
    inp.dir = turning ? 1 : 0; inp.crouch = turning;
  });
  const bank = seen.find(e => e.type === 'bank');
  assert.ok(bank, 'banked: ' + seen.map(e => e.type).join(' '));
  assert.equal(bank.result, 'clean'); assert.equal(bank.rolls, 1);
  assert.deepEqual(bank.items.map(i => i.k), ['roll']);
  assert.equal(bank.items[0].label, 'Barrel Roll');
  assert.ok(Math.abs(bank.boost - Sim.ROLL_T[1] * (bank.perfect ? 1.25 : 1)) < 1e-9);
  assert.equal(S.player.chain, 1); assert.equal(S.player.stats.rolls, 1);
});

test('an arrow held from the ground starts no roll, a press in the air does', () => {
  let S = atKicker(32, 1);
  let seen = run(S, 3, (s, inp) => { inp.crouch = false; }, input({ dir: 1 }));
  assert.ok(!seen.find(e => e.type === 'bank' || e.type === 'bail'), 'the held arrow was ignored: ' + seen.map(e => e.type).join(' '));
  S = atKicker(32, 1);
  run(S, 0.7, (s, i) => { const A = s.player.air; i.crouch = false; i.dir = A && A.t > 0.1 ? 1 : A ? 0 : 1; });
  assert.ok(Math.abs(S.player.air.phi) > 0.5, 'released and pressed again, she rolls');
});

test('let go of the arrow and she levels out: half a roll comes home, three quarters finishes', () => {
  const rollTo = angle => {
    const S = atKicker(34, 1); let done = false;
    const seen = run(S, 3, (s, i) => { const A = s.player.air; i.crouch = false; if (A && Math.abs(A.phi) >= angle) done = true; i.dir = A && A.armed && !done ? 1 : 0; });
    return { bank: seen.find(e => e.type === 'bank'), bail: seen.find(e => e.type === 'bail'), touch: seen.find(e => e.type === 'touch') };
  };
  const tap = rollTo(0.6), half = rollTo(2.6), most = rollTo(4.4);
  assert.ok(tap.touch && !tap.bail && !tap.bank, 'a tap is no trick and no fall');
  assert.ok(half.touch && !half.bail, 'short of half a roll she comes back');
  assert.ok(most.bank && most.bank.rolls === 1 && most.bank.result === 'clean', 'three quarters of a roll is carried round: ' + JSON.stringify(most.bank || most.bail));
});

test('landings are graded: perfect pays more, shaky pays nothing and costs speed, far off is a bail', () => {
  const landAt = err => {
    const S = atKicker(34, 1); S.player.chain = 3; S.player.pips = 2;
    let v0 = 0;
    const seen = run(S, 3, (s, i) => {
      const R = s.player; i.crouch = false;
      if (R.air && R.vy < 0 && R.y < 0.3) { R.air.phi = 2 * Math.PI + err; R.air.L = 0; v0 = R.v; }
    });
    return { bank: seen.find(e => e.type === 'bank'), bail: seen.find(e => e.type === 'bail'), S, keep: S.player.v / v0, v0 };
  };
  const perfect = landAt(0.05), clean = landAt(0.35), shaky = landAt(0.7), rough = landAt(1.3), off = landAt(1.7);
  assert.ok(perfect.bank.perfect && perfect.bank.mult === 1.25);
  assert.ok(clean.bank.result === 'clean' && !clean.bank.perfect && clean.bank.mult === 1);
  assert.ok(shaky.bank.result === 'sketchy' && shaky.bank.boost === 0 && shaky.bank.rolls === 1);
  assert.equal(rough.bank.result, 'sketchy');
  assert.ok(perfect.bank.boost > clean.bank.boost && clean.bank.boost > 0);
  assert.equal(clean.S.player.chain, 4); assert.equal(shaky.S.player.chain, 3, 'a shaky landing keeps the flow but does not extend it');
  assert.ok(off.bail && off.bail.reason === 'rotation' && !off.bank);
  assert.equal(off.S.player.chain, 0); assert.equal(off.S.player.pips, 0); assert.equal(off.S.player.stats.bails, 1);
  assert.equal(off.S.player.mode, 'bail');
});

test('a bail slides, then she skates on', () => {
  const S = atKicker(34, 1);
  const seen = run(S, 6, (s, i) => { const R = s.player; i.crouch = false; if (R.air && R.vy < 0 && R.y < 0.3) { R.air.phi = 2.6; R.air.L = 0; } hold(s, i); });
  const bail = seen.find(e => e.type === 'bail'), rec = seen.find(e => e.type === 'recover');
  assert.ok(bail && rec && rec.at - bail.at > 1.19 && rec.at - bail.at < 1.4);
  assert.ok(S.player.mode === 'ride' && S.player.v > 12, 'back up to ' + S.player.v.toFixed(1));
});

test('tail whips: a finished one pays, half of one is a shaky landing, a started one is a bail', () => {
  let S = atKicker(34, 1);
  let seen = run(S, 3, (s, inp) => { const A = s.player.air; inp.crouch = false; inp.tail = !!A && A.t > 0.05 && A.t < 0.1; });
  let bank = seen.find(e => e.type === 'bank');
  assert.ok(bank && bank.result === 'clean' && bank.items.some(i => i.k === 'whip') && bank.boost === 0.25, JSON.stringify(bank));
  const late = left => {
    const T = atKicker(34, 1);
    return run(T, 3, (s, inp) => { const R = s.player; inp.crouch = false; inp.tail = !!R.air && R.vy < 0 && R.y < left; });
  };
  seen = late(2.3);
  bank = seen.find(e => e.type === 'bank');
  assert.ok(bank && bank.result === 'sketchy' && !bank.items.some(i => i.k === 'whip'), seen.map(e => e.type).join(' '));
  seen = late(0.4);
  assert.ok(seen.find(e => e.type === 'bail' && e.reason === 'whip'));
});

test('a tail press just before a kicker starts the whip at takeoff', () => {
  const S = atKicker(30, 0);
  const seen = run(S, 0.5, (s, inp) => { inp.tail = s.tick === 26; });
  const to = seen.findIndex(e => e.type === 'takeoff'), ws = seen.findIndex(e => e.type === 'whipStart');
  assert.ok(to >= 0 && ws >= 0 && Math.abs(seen[to].at - seen[ws].at) < 1e-9, 'whip started from the buffer');
});

test('a crest lets go of her when the ground falls away faster than she does', () => {
  const T = Sim.track('moon'); let crest = 0;
  for (let i = 0; i < T.n; i++) if (T.kv[i] < T.kv[crest]) crest = i;
  assert.ok(T.kv[crest] < -0.01, 'the drop has a crest: ' + T.kv[crest]);
  const over = v => { const S = solo('moon', crest - 25, v); return run(S, 3, hold).filter(e => e.type === 'takeoff' && !e.kick && e.at < 1.5); };
  assert.equal(over(14).length, 0, 'slow, she stays down');
  const S = solo('moon', crest - 25, 36); run(S, 1.2, hold);
  assert.ok(S.player.air && S.player.y > 0.5, 'fast, she flies: ' + S.player.y.toFixed(2));
});

test('three acorns charge the Overdrive, the boost key fires it, a bail takes it away', () => {
  const S = Sim.create({ track: 'ring', laps: 0, seed: 3 }); const R = S.player;
  const ground = S.acorns.filter(a => a.h < 1.5).slice(0, 3);
  let got = 0;
  for (const a of ground) { R.s = a.s - 2; R.x = a.x; R.v = 20; R.y = 0; R.air = null; const seen = run(S, 0.3, hold); if (seen.find(e => e.type === 'acorn' && e.id === a.id)) got++; }
  assert.equal(got, 3); assert.equal(R.pips, 3); assert.ok(R.odReady); assert.equal(R.gel, 3);
  assert.equal(R.od, 0, 'charged, not fired');
  let seen = run(S, 0.1, null, input({ boost: true }));
  assert.ok(seen.find(e => e.type === 'overdrive')); assert.ok(R.od > Sim.OD_TIME - 0.2 && !R.odReady && R.pips === 0);
  const v0 = R.v; run(S, 1.5, hold);
  assert.ok(R.v > v0 + 8, 'Overdrive pushes: ' + v0.toFixed(1) + ' → ' + R.v.toFixed(1));
  // a bail ends it
  const k = S.track.kickers[0]; R.s = k.s - 0.2; R.x = k.x; R.c = 1; R.v = 34;
  seen = run(S, 3, (s, i) => { i.crouch = false; if (R.air && R.vy < 0 && R.y < 0.3) { R.air.phi = 2.8; R.air.L = 0; } });
  assert.ok(seen.find(e => e.type === 'bail') && seen.find(e => e.type === 'odEnd'));
  assert.equal(R.od, 0);
});

test('an acorn taken in the air only counts once she lands', () => {
  const S = Sim.create({ track: 'ring', laps: 0, seed: 3 }); const R = S.player, k = S.track.kickers[0];
  R.s = k.s - 0.2; R.x = k.x; R.v = 31; R.c = 1;
  const seen = run(S, 3, (s, i) => { i.crouch = false; });
  const ac = seen.find(e => e.type === 'acorn'), bank = seen.find(e => e.type === 'bank');
  assert.ok(ac && ac.air, 'caught over the kicker: ' + seen.map(e => e.type).join(' '));
  assert.ok(bank && bank.at > ac.at && bank.items.some(i => i.k === 'acorn'));
  assert.equal(R.pips, 1); assert.equal(R.stats.acorns, 1);
});

test('boost pads push once per crossing', () => {
  const S = solo('ring', 0, 26); const p = S.track.pads[0], R = S.player; R.s = p.s - 3; R.x = p.x;
  let top = 0; const seen = run(S, 1.2, (s, i) => { hold(s, i); top = Math.max(top, R.v); });
  assert.equal(seen.filter(e => e.type === 'pad').length, 1);
  assert.ok(top > 29, 'off the pad: ' + top.toFixed(1)); assert.equal(R.stats.pads, 1);
});

test('a rival\'s trail is a tow: less wind, and a slingshot on leaving it', () => {
  const pair = dx => {
    const S = Sim.create({ track: 'moon', seed: 4, rivals: 1 }); S.tick = 0; S.time = 0;
    const T = S.track, sp = spots(T), R = S.player, O = S.racers[1];
    O.s = sp.straight + 12; O.x = 0; O.v = 34; O.lap = 1; R.s = sp.straight; R.x = dx; R.v = 34; R.lap = 1; R.c = 1; R.launched = true;
    return S;
  };
  const tow = pair(0), free = pair(4);
  const steer = (S, inp) => { const R = S.player, O = S.racers[1]; hold(S, inp); inp.crouch = true; O.v = 34; if (S === tow) R.x = O.x; };
  const seenTow = run(tow, 1.5, steer); run(free, 1.5, (S, inp) => { steer(S, inp); inp.dir = 0; });
  assert.ok(seenTow.find(e => e.type === 'draft' && e.r === 0));
  assert.ok(tow.player.draft > 0.9 && free.player.draft === 0);
  assert.ok(tow.player.v > free.player.v + 0.6, 'tow ' + tow.player.v.toFixed(2) + ' free ' + free.player.v.toFixed(2));
  const seen = run(tow, 1, (S, inp) => { inp.crouch = true; inp.dir = 1; S.racers[1].v = 34; });
  assert.ok(seen.find(e => e.type === 'sling' && e.r === 0), 'slingshot out of the tow');
});

test('the start: nobody moves before the lamp turns green, and a release on green is a launch', () => {
  const go = release => {
    const S = Sim.create({ track: 'ring', seed: 2 });
    const seen = run(S, 5, (s, inp) => { inp.crouch = s.time > -1 && s.time < release; });
    return { S, seen };
  };
  const S0 = Sim.create({ track: 'ring', seed: 2 });
  const counts = run(S0, 2.99).filter(e => e.type === 'count').map(e => e.n);
  assert.deepEqual(counts, [2, 1]); assert.ok(S0.racers.every(R => R.v === 0 && R.lap === 0));
  assert.equal(S0.player.place, 6, 'Juno starts last');
  const good = go(0.05), late = go(0.6), early = go(-0.4);
  assert.ok(good.seen.find(e => e.type === 'go'));
  const launch = good.seen.find(e => e.type === 'launch');
  assert.ok(launch && launch.quality === 1);
  assert.ok(!late.seen.find(e => e.type === 'launch') && !early.seen.find(e => e.type === 'launch'));
  assert.ok(good.S.player.prog > late.S.player.prog + 3, 'the launch is worth metres: ' + (good.S.player.prog - late.S.player.prog).toFixed(1));
});

test('a race counts laps, times them, ends after the run-out and replays the same from the same seed', () => {
  const a = race('ring', { skill: 1, acorns: true }, 11), b = race('ring', { skill: 1, acorns: true }, 11), c = race('ring', { skill: 1, acorns: true }, 12);
  const P = a.P, S = a.S;
  assert.ok(S.ended && P.finished && P.lap === S.laps + 1);
  assert.equal(P.lapTimes.length, S.laps);
  const laps = a.seen.filter(e => e.type === 'lap' && e.r === 0);
  assert.equal(laps.length, S.laps + 1, 'one event for the start and one per lap');
  assert.ok(Math.abs(P.lapTimes.reduce((x, y) => x + y, 0) + laps[0].total - P.finishTime) < 1e-6, 'lap times add up to the race time');
  assert.equal(P.bestLap, Math.min(...P.lapTimes));
  const fin = a.seen.find(e => e.type === 'finish');
  assert.ok(fin && fin.place === P.place && Math.abs(S.time - S.finishT - 1.4) < 0.02, 'run-out ' + (S.time - S.finishT));
  const tick = S.tick; Sim.step(S, input()); assert.equal(S.tick, tick, 'no ticks after the end');
  assert.equal(b.P.finishTime, P.finishTime); assert.deepEqual(b.S.racers.map(R => R.prog), S.racers.map(R => R.prog));
  assert.notEqual(c.P.finishTime, P.finishTime);
  assert.deepEqual(S.racers.map(R => R.place).sort(), [1, 2, 3, 4, 5, 6]);
});

test('a pilot gets round every circuit cleanly, and skill decides the race', () => {
  for (const def of Sim.CIRCUITS) {
    const T = Sim.track(def.id);
    const ace = race(def.id, { skill: 1, acorns: true }, 2), plain = race(def.id, { skill: 1, rolls: 0, whips: false }, 2, i => { i.crouch = false; i.boost = false; });
    assert.ok(ace.P.finished && plain.P.finished, def.id);
    assert.equal(ace.P.stats.bails, 0, def.id + ' bails'); assert.ok(ace.P.stats.scrapes <= 2, def.id + ' scrapes ' + ace.P.stats.scrapes);
    assert.ok(ace.P.place <= 2, def.id + ': the ace finishes P' + ace.P.place);
    assert.ok(plain.P.place >= 4, def.id + ': steering alone finishes P' + plain.P.place);
    const avg = T.L / ace.P.bestLap, slow = T.L / plain.P.bestLap;
    assert.ok(avg > 30 && avg < 42, def.id + ' ace lap at ' + avg.toFixed(1) + ' m/s');
    assert.ok(slow > 19 && slow < avg - 3, def.id + ' steering alone at ' + slow.toFixed(1) + ' m/s, the ace at ' + avg.toFixed(1));
    assert.ok(ace.P.finishTime > 50 && ace.P.finishTime < 95, def.id + ' race of ' + ace.P.finishTime.toFixed(1) + ' s');
    assert.ok(ace.P.stats.topSpeed < 54 && ace.P.stats.chainBest >= 8 && ace.P.stats.rolls >= 1 && ace.P.stats.overdrives >= 1);
    assert.ok(ace.S.racers.slice(1).every(R => R.lap >= ace.S.laps), def.id + ': the field stays in the race');
  }
});

test('Bulb: the circuit to herself, no countdown, open until the shutter is closed', () => {
  const S = Sim.create({ track: 'ring', laps: 0, seed: 1 });
  assert.equal(S.racers.length, 1); assert.equal(S.time, 0);
  const o = Sim.pilotOpts({ skill: 1, acorns: true }), seen = run(S, 50, (s, inp) => Sim.pilot(s, s.player, inp, o));
  assert.ok(!S.ended && S.player.lap >= 3 && !seen.find(e => e.type === 'count' || e.type === 'finish'));
  assert.ok(S.player.bestLap > 14 && S.player.bestLap < 24);
  Sim.finish(S);
  assert.ok(S.ended && S.events.some(e => e.type === 'end'));
});

console.log('\n' + passed + ' simulation checks passed' + (failed ? ', ' + failed + ' failed.' : '.'));
if (failed) process.exit(1);
