#!/usr/bin/env node
/* Acorn Overdrive · Neon Trails – deterministic checks of the simulation contract in docs/PHYSICS.md.
   Run: node games/acorn-neon/tests/sim.test.cjs */
'use strict';
const assert = require('node:assert/strict');
const Sim = require('../src/sim.js');
const { Bot } = require('../src/bot.js');

const DEFAULTS = Object.assign({}, Sim.TUNE);
const P = {};
const input = () => ({ crouch: false, dir: 0, lane: 0, tail: false });
const energy = S => { const p = Sim.at(S.s, P); return 0.5 * S.w * S.w + Sim.G * (p.y + Sim.hOf(S.c) * p.ny); };
let passed = 0;
function test(name, fn) {
  Object.assign(Sim.TUNE, DEFAULTS);
  fn();
  passed++;
  console.log('PASS', name);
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
/** Put Juno into an air of the given height on the right wall, already leaving the lip. */
function launch(height) {
  const S = Sim.create({ seed: 5 });
  S.s = Sim.S_COPING - 0.02; S.w = Math.sqrt(2 * Sim.G * (height + 0.02)); S.face = 1;
  S.z = S.acorn.z > 4.3 ? 1.2 : 7.4; S.lane = 0;      // a lane where no acorn hangs
  return S;
}

test('profile: coping at 4 m, a short vertical wall, a continuous slope', () => {
  const lip = Sim.at(Sim.S_COPING);
  assert.ok(Math.abs(lip.y - Sim.H_COPING) < 1e-6);
  assert.ok(Math.abs(lip.x - Sim.WALL_X) < 1e-6);
  assert.ok(Sim.VERT > 0.1 && Sim.VERT < 0.6, 'vertical section ' + Sim.VERT);
  assert.equal(Sim.at(0).th, 0);
  assert.ok(Math.abs(Sim.at(Sim.S_COPING - 0.01).th - Math.PI / 2) < 1e-9);
  let prev = 0;
  for (let s = 0; s < Sim.S_COPING; s += 0.01) { const th = Sim.at(s).th; assert.ok(th >= prev - 1e-9 && th - prev < 0.004); prev = th; }
  const left = Sim.at(-4), right = Sim.at(4);
  assert.ok(Math.abs(left.x + right.x) < 1e-9 && Math.abs(left.y - right.y) < 1e-9, 'profile is symmetric');
});

test('energy is conserved without drag and without leg work', () => {
  Sim.TUNE.ROLL = 0; Sim.TUNE.AERO = 0; Sim.TUNE.AUTO = 0;
  const S = Sim.create({ seed: 1 }); S.w = 0; S.s = -(Sim.S_COPING - 0.5);
  const e0 = energy(S);
  let worst = 0;
  for (let i = 0; i < 120 * 12; i++) { Sim.step(S, input()); S.events.length = 0; worst = Math.max(worst, Math.abs(energy(S) - e0) / e0); }
  assert.ok(worst < 0.01, 'energy drift ' + (worst * 100).toFixed(2) + ' %');
});

test('standing up in the curve adds speed, on the flat it does not, crouching in the curve costs speed', () => {
  Sim.TUNE.ROLL = 0; Sim.TUNE.AERO = 0; Sim.TUNE.AUTO = 0;
  const at = (s, c, crouch) => {
    const S = Sim.create({ seed: 1 }); S.s = s; S.w = 7; S.c = c; S.face = 1;
    const e0 = energy(S), inp = input(); inp.crouch = crouch;
    for (let i = 0; i < 36; i++) { Sim.step(S, inp); S.events.length = 0; }
    return { gain: energy(S) - e0, lift: Sim.G * (Sim.hOf(S.c) - Sim.hOf(c)), S };
  };
  const curve = at(Sim.FLAT + 1.2, 1, false);
  assert.ok(curve.gain > 4, 'pump in the curve gains energy: ' + curve.gain.toFixed(2));
  const flat = at(-2.5, 1, false);
  assert.ok(Math.abs(flat.gain - flat.lift) < 0.05, 'on the flat only the raised centre of mass counts');
  const duck = at(Sim.FLAT + 1.2, 0, true);
  assert.ok(duck.gain < -1 && duck.gain > -curve.gain * 0.6, 'crouching in the curve loses energy, but less than a pump gains: ' + duck.gain.toFixed(2));
});

test('the legs cannot extend against too much load', () => {
  const S = Sim.create({ seed: 1 }); S.s = Sim.FLAT + 1.5; S.c = 1;
  S.w = 6; assert.equal(Sim.legPower(S), 1);
  S.w = 13; assert.equal(Sim.legPower(S), 0);
  assert.equal(Sim.pumpCue(S), 0);
  S.w = 13; S.s = Sim.S_COPING - Sim.VERT - 0.3; assert.ok(Sim.legPower(S) > 0.5, 'near the top of the curve they can push again');
});

test('a tuck turns her faster by the ratio of the moments of inertia', () => {
  const spin = crouch => {
    const S = launch(3); const inp = input(); inp.crouch = crouch;
    S.c = crouch ? 1 : 0;
    run(S, 0.6, (s, i) => { i.dir = s.air ? -1 : 0; }, inp);
    return Math.abs(S.air.phi);
  };
  const ratio = spin(true) / spin(false);
  assert.ok(ratio > 2.2 && ratio < 2.7, 'ratio ' + ratio.toFixed(2));
});

test('a finished flip banks on landing', () => {
  const S = launch(2.6);
  const seen = run(S, 2.2, (s, inp) => {
    if (!s.air) { inp.dir = 0; inp.crouch = false; return; }
    const turning = Math.abs(s.air.phi) < 2 * Math.PI - 1.0;
    inp.dir = turning ? -1 : 0; inp.crouch = turning;
  });
  const bank = seen.find(e => e.type === 'bank');
  assert.ok(bank, 'banked');
  assert.equal(bank.result, 'clean');
  assert.equal(bank.flips, 1);
  assert.deepEqual(bank.items.map(i => i.k), ['flip', 'air']);
  assert.equal(bank.items[0].label, 'Backflip');
  assert.equal(S.score, bank.gain);
  assert.equal(S.chain, 1);
});

test('an arrow held from the ground starts no flip, a press in the air does', () => {
  let S = launch(2.6);
  const held = input(); held.dir = 1;
  const seen = run(S, 2.2, null, held);
  const bank = seen.find(e => e.type === 'bank');
  assert.ok(bank && bank.flips === 0 && bank.result === 'clean', 'the held arrow was ignored');
  S = launch(2.6);
  run(S, 0.5, (s, i) => { i.dir = s.air && s.air.t > 0.1 ? 1 : s.air ? 0 : 1; });
  assert.ok(Math.abs(S.air.phi) > 0.5, 'released and pressed again, she turns');
});

test('landings are graded: perfect earns more, shaky stands but costs speed, far off falls', () => {
  // Turn a flip and stop the arrow early or late, then force the angle left at the lip.
  const landAt = err => {
    const S = launch(2.6);
    const seen = run(S, 2.4, (s, i) => {
      i.dir = s.air && Math.abs(s.air.phi) < 2 * Math.PI - 1.0 ? -1 : 0; i.crouch = i.dir !== 0;
      if (s.air && s.air.apexed && Math.abs(s.s) - Sim.S_COPING < 0.15) { s.air.phi = 2 * Math.PI + err; s.air.L = 0; }
    });
    return { bank: seen.find(e => e.type === 'bank'), bail: seen.find(e => e.type === 'bail'), S };
  };
  const perfect = landAt(0.05), clean = landAt(0.35), shaky = landAt(0.7), worse = landAt(1.3), off = landAt(1.7);
  assert.ok(perfect.bank.perfect && perfect.bank.mult === 1.25);
  assert.ok(clean.bank.result === 'clean' && !clean.bank.perfect && clean.bank.mult === 1);
  assert.ok(shaky.bank.result === 'sketchy' && shaky.bank.mult === 0.5 && shaky.bank.flips === 1);
  assert.equal(worse.bank.result, 'sketchy');
  assert.ok(off.bail && !off.bank);
  assert.equal(clean.S.chain, 1); assert.equal(shaky.S.chain, 0, 'a shaky landing does not extend the chain');
  assert.ok(perfect.bank.gain > clean.bank.gain && clean.bank.gain > shaky.bank.gain);
});

test('a shaky landing keeps less speed the further off it is, and keeps the chain', () => {
  const after = err => {
    const S = launch(2.6); S.chain = 3;
    let lip = 0;
    run(S, 2.4, (s, i) => {
      if (s.air && s.air.apexed && Math.abs(s.s) - Sim.S_COPING < 0.05) { s.air.phi = err; s.air.L = 0; lip = Math.abs(s.w); }
    });
    return { S, lip };
  };
  const speedAfter = err => { const S = launch(2.6); const seen = []; let w0 = 0, w1 = 0;
    for (let i = 0; i < 400; i++) { if (S.air && S.air.apexed && Math.abs(S.s) - Sim.S_COPING < 0.05) { S.air.phi = err; S.air.L = 0; }
      const was = !!S.air; w0 = Math.abs(S.w); Sim.step(S, input()); S.events.length = 0; if (was && !S.air) { w1 = Math.abs(S.w); break; } }
    return w1 / w0; };
  const clean = speedAfter(0.2), mild = speedAfter(0.5), rough = speedAfter(1.35);
  assert.ok(clean > 0.99 && mild < 0.94 && mild > 0.9 && rough < 0.72 && rough > 0.66, [clean, mild, rough].map(v => v.toFixed(3)).join(' '));
  assert.equal(after(0.8).S.chain, 3, 'the chain holds');
});

test('half a flip is a fall and scores nothing', () => {
  const S = launch(2.6); S.score = 500; S.chain = 3; S.pips = 2;
  const seen = run(S, 2.2, (s, inp) => { inp.dir = s.air && Math.abs(s.air.phi) < 2.6 ? 1 : 0; });
  assert.ok(seen.find(e => e.type === 'bail' && e.reason === 'rotation'));
  assert.ok(!seen.find(e => e.type === 'bank'));
  assert.equal(S.score, 500); assert.equal(S.chain, 0); assert.equal(S.pips, 0);
  assert.equal(S.stats.bails, 1);
});

test('a tail whip that is more than half done is saved as a shaky landing without its points', () => {
  const S = launch(0.12);                                 // about 0.31 s of air: 74 % of a whip
  const seen = run(S, 1, (s, inp) => { inp.tail = !!s.air; });
  const bank = seen.find(e => e.type === 'bank');
  assert.ok(bank && bank.result === 'sketchy' && !bank.items.some(i => i.k === 'whip'), JSON.stringify(seen.map(e => e.type)));
});

test('an unfinished tail whip is a fall, a finished one scores', () => {
  let S = launch(0.02);                                   // far too little air time for the whip
  let seen = run(S, 1, (s, inp) => { inp.tail = !!s.air; });
  assert.ok(seen.find(e => e.type === 'bail' && e.reason === 'whip'));
  S = launch(2);
  seen = run(S, 2, (s, inp) => { inp.tail = !!s.air && s.air.t > 0.05 && s.air.t < 0.1; });
  const bank = seen.find(e => e.type === 'bank');
  assert.ok(bank && bank.items.some(i => i.k === 'whip' && i.pts === 300));
});

test('a tail press just before the lip starts the whip at takeoff', () => {
  const S = Sim.create({ seed: 2 }); S.s = Sim.S_COPING - 0.5; S.w = 8; S.face = 1;
  const seen = run(S, 0.2, (s, inp) => { inp.tail = s.tick === 5; });
  assert.ok(seen.find(e => e.type === 'whipStart'), 'whip started from the buffer');
});

test('three banked acorns start the overdrive and double the lux', () => {
  const S = Sim.create({ seed: 9 });
  let banks = 0;
  for (let n = 0; n < 3; n++) {
    const ac = S.acorn;
    S.s = ac.side * (Sim.S_COPING - 0.02); S.w = ac.side * Math.sqrt(2 * Sim.G * (ac.h + 0.4)); S.z = ac.z; S.vz = 0; S.face = ac.side; S.c = 0; S.mode = 'ride';
    const seen = run(S, 2.4, (s) => { s.vz = 0; });
    assert.ok(seen.find(e => e.type === 'acorn'), 'acorn ' + (n + 1) + ' collected');
    const bank = seen.find(e => e.type === 'bank'); assert.ok(bank && bank.items.some(i => i.k === 'acorn'));
    banks++;
    if (n < 2) assert.equal(S.od, 0); else assert.ok(seen.find(e => e.type === 'overdrive'));
    assert.equal(S.acorn.side, -ac.side, 'the next acorn hangs over the other wall');
  }
  assert.equal(banks, 3); assert.ok(S.od > Sim.OD_TIME - 3); assert.equal(S.pips, 0);
  S.chain = 0; S.s = Sim.S_COPING - 0.02; S.w = Math.sqrt(2 * Sim.G * 1.02); S.z = 1.2;
  if (Math.abs(S.acorn.z - S.z) < 1.6) S.z = 7.4;
  const plain = run(S, 2, (s) => { s.vz = 0; }).find(e => e.type === 'bank');
  assert.equal(plain.mult, 2, 'overdrive doubles a plain air');
});

test('a lost acorn returns after a fall', () => {
  const S = Sim.create({ seed: 9 }), ac = S.acorn;
  S.s = ac.side * (Sim.S_COPING - 0.02); S.w = ac.side * Math.sqrt(2 * Sim.G * (ac.h + 0.4)); S.z = ac.z; S.face = ac.side;
  const seen = run(S, 2.4, (s, inp) => { s.vz = 0; inp.dir = s.air && Math.abs(s.air.phi) < 2.6 ? 1 : 0; });
  assert.ok(seen.find(e => e.type === 'acorn')); assert.ok(seen.find(e => e.type === 'bail'));
  assert.equal(S.acorn, ac); assert.equal(ac.got, false); assert.equal(S.stats.acorns, 0);
});

test('the same seed and inputs give the same session', () => {
  const play = () => { const S = Sim.create({ limit: 60, seed: 42 }), bot = new Bot(); run(S, 70, (s, inp) => bot.drive(s, inp)); return JSON.stringify(S); };
  assert.equal(play(), play());
});

test('a timed exposure lasts 60 s and closes on the ground', () => {
  const S = Sim.create({ limit: 60, seed: 3 }), bot = new Bot({ flips: 1 });
  const seen = run(S, 80, (s, inp) => bot.drive(s, inp));
  assert.ok(S.ended); assert.equal(S.air, null);
  assert.ok(S.time >= 60 && S.time < 63, 'closed at ' + S.time.toFixed(2));
  assert.equal(seen[seen.length - 1].type, 'end');
  const t = S.tick; Sim.step(S, input()); assert.equal(S.tick, t, 'no ticks after the shutter closed');
});

test('riders: hands off flies low, one pump a pass flies higher, two pumps highest but stay in the frame', () => {
  const idle = Sim.create({ seed: 1 }); run(idle, 60);
  assert.ok(idle.stats.bestAir > 1.1 && idle.stats.bestAir < 2.2, 'Juno alone: ' + idle.stats.bestAir.toFixed(2) + ' m');
  assert.equal(idle.stats.pumps, 0, 'her own pumps are not counted as the player\'s');
  Sim.TUNE.AUTO = 0;
  const bare = Sim.create({ seed: 1 }); run(bare, 40);
  assert.equal(bare.stats.airs, 0, 'without the assist a rider who never pumps stays below the lip');
  Sim.TUNE.AUTO = DEFAULTS.AUTO;

  let t = 0;
  const one = Sim.create({ seed: 1 });
  run(one, 60, (s, inp) => { const up = s.w * s.s > 0; if (Math.abs(s.s) < Sim.FLAT) { inp.crouch = true; t = 0; } else if (up) { t += Sim.DT; if (t > 0.3) inp.crouch = false; } });
  assert.ok(one.stats.bestAir > 2.4 && one.stats.bestAir < 4, 'one late pump per pass: ' + one.stats.bestAir.toFixed(2) + ' m');

  const two = Sim.create({ seed: 1 }), bot = new Bot({ flips: 0, whips: false });
  run(two, 60, (s, inp) => bot.drive(s, inp));
  assert.ok(two.stats.bestAir > 3.9 && two.stats.bestAir < 5, 'two pumps per pass: ' + two.stats.bestAir.toFixed(2) + ' m');
  assert.ok(two.stats.bestAir > one.stats.bestAir + 0.5 && one.stats.bestAir > idle.stats.bestAir + 1);
});

test('after a fall she is back above the lip within ten seconds', () => {
  const S = Sim.create({ seed: 3 }), bot = new Bot({ flips: 1, lanes: false });
  run(S, 18, (s, inp) => bot.drive(s, inp));
  let fell = 0;
  const seen = run(S, 30, (s, inp) => {
    bot.drive(s, inp);
    if (!fell && s.air) { inp.tail = false; inp.dir = Math.abs(s.air.phi) < 2.6 ? 1 : 0; inp.crouch = inp.dir !== 0; }
    if (s.stats.bails && !fell) fell = s.time;
  });
  assert.ok(fell, 'fell');
  const recover = seen.find(e => e.type === 'recover'), back = seen.find(e => e.type === 'bank' && e.at > fell && e.height > 1);
  assert.ok(recover && recover.at - fell < 2, 'on her skates again after ' + (recover.at - fell).toFixed(1) + ' s');
  assert.ok(back && back.at - fell < 10, 'one metre of air again after ' + (back.at - fell).toFixed(1) + ' s');
});

test('a full bot session lands every trick it starts', () => {
  const S = Sim.create({ limit: 60, seed: 11 }), bot = new Bot();
  run(S, 80, (s, inp) => bot.drive(s, inp));
  assert.equal(S.stats.bails, 0);
  assert.ok(S.stats.flips >= 10 && S.stats.whips >= 6 && S.stats.acorns >= 3, JSON.stringify(S.stats));
  assert.ok(S.score > 20000, 'score ' + S.score);
});

console.log(passed + ' checks passed.');
