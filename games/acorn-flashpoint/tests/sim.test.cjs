#!/usr/bin/env node
/* Acorn Overdrive · Flashpoint – deterministic checks of the simulation contract in docs/PHYSICS.md.
   Run: node games/acorn-flashpoint/tests/sim.test.cjs */
'use strict';
const assert = require('node:assert/strict');
const Sim = require('../src/sim.js');

const DEFAULTS = Object.assign({}, Sim.TUNE);
const Q = {};
const KMH = 3.6;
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
/** Point a racer's bookkeeping at the next apex ahead of where the test has put her. */
function aim(S) { const R = S.player, T = S.track; let best = 1e9; T.apex.forEach((a, k) => { const d = Sim.ahead(T, a.s, R.s); if (d < best) { best = d; R.apI = k; } }); R.apGrade = null; R.apIn = false; }
/** Juno alone on a circuit, already rolling, with no clock to wait for. */
function solo(track, s, v, x) {
  const S = Sim.create({ track: track || 'ring', laps: 0, seed: 5 });
  const R = S.player; R.s = s == null ? 30 : s; R.v = v == null ? 28 : v; R.x = x || 0; R.idle = 0;
  S.acorns.length = 0; aim(S);
  return S;
}
/** A whole session with a pilot on Juno's skates. rivals: 0 makes it a time attack. */
function race(track, opts, seed, tweak, rivals) {
  const S = Sim.create({ track, seed: seed == null ? 5 : seed, rivals });
  const o = Sim.pilotOpts(opts), inp = input(), seen = [];
  for (let i = 0; i < 120 * 400 && !S.ended; i++) {
    Sim.pilot(S, S.player, inp, o);
    if (tweak) tweak(inp, S);
    Sim.step(S, inp);
    for (const e of S.events) seen.push(Object.assign({ at: S.time }, e));
    S.events.length = 0;
  }
  return { S, P: S.player, seen };
}
const BOT = {
  off: [{ pump: false, tuck: false, rolls: 0, whips: false }, i => { i.crouch = false; i.boost = false; }],
  held: [{ pump: false, tuck: false, rolls: 0, whips: false }, i => { i.crouch = true; i.boost = false; }],
  good: [{ perfect: 0, good: 1, rolls: 0, whips: false }, i => { i.boost = false; }],
  perfect: [{ perfect: 1, good: 0, rolls: 0, whips: false }, i => { i.boost = false; }],
  ace: [{ skill: 1, acorns: true }, null],
};
const bot = (name, track, seed, rivals) => race(track, BOT[name][0], seed, BOT[name][1], rivals);
/** The straightest 80 m of a circuit away from its kickers and pads. */
function straightOf(T) {
  let at = 0, best = 1e9;
  for (let i = 0; i < T.n; i++) {
    let m = 0; for (let j = 0; j < 80; j++) m = Math.max(m, Math.abs(T.kap[(i + j) % T.n]), Math.abs(T.kv[(i + j) % T.n]) * 3);
    const near = f => Sim.ahead(T, f.s, i) < 90 || Sim.ahead(T, i, f.s) < 20;
    if (!T.kickers.some(near) && !T.pads.some(near) && m < best) { best = m; at = i; }
  }
  return at;
}
/** Hold the line by steering against the corner, so a check can look at speed alone. */
const hold = (S, inp) => { const R = S.player, T = S.track; Sim.seg(T, R.s, Q); inp.dir = Sim.clamp((Q.kap * R.v * R.v + 9.81 * Math.sin(Q.bank) + 3.6 * (0 - R.x) * 2 - 3 * R.vx) / 30, -1, 1); };
/** Crouch into a full-strength berm and stand up `off` metres before its apex (negative: after it). */
function pumpAt(off, v, crouch) {
  const T = Sim.track('ring'), a = T.apex.find(x => !x.dip && x.tight === 1);
  const S = solo('ring', a.s - 75, v || 38);
  const seen = run(S, 3.2, (s, inp) => { hold(s, inp); const d = Sim.gap(T, a.s, s.player.s); inp.crouch = crouch == null ? d > off && d < 62 : crouch; });
  return { S, a, e: seen.filter(e => e.type === 'pump' && e.apex === a.id), seen };
}

// ---- circuits ------------------------------------------------------------------------------------
test('three closed circuits: wide radii, a start straight, banked berms and their features on the lap', () => {
  const want = { ring: [600, 690, 40, 4], hook: [1180, 1340, 24, 2], moon: [1240, 1380, 46, 2] };
  for (const def of Sim.CIRCUITS) {
    const T = Sim.track(def.id), w = want[def.id];
    assert.ok(T.L > w[0] && T.L < w[1], def.id + ' is ' + T.L.toFixed(0) + ' m');
    assert.equal(T.laps, w[3]);
    assert.ok(1 / T.kMax >= w[2], def.id + ': tightest radius ' + (1 / T.kMax).toFixed(1) + ' m');
    assert.ok(Math.hypot(T.X[T.n] - T.X[0], T.Z[T.n] - T.Z[0]) < 1e-9, 'closed');
    assert.ok(Math.abs(Math.abs(T.th[T.n] - T.th[0]) - 2 * Math.PI) < 1e-9, 'one full turn');
    for (let i = -18; i < 30; i++) assert.ok(Math.abs(T.kap[(i + T.n) % T.n]) < 0.004, def.id + ': straight through the line at ' + i);
    let bank = 0; for (let i = 0; i < T.n; i++) bank = Math.max(bank, Math.abs(T.bank[i]));
    assert.ok(bank > 0.25 && bank <= 0.5 + 1e-9, def.id + ' bank ' + bank.toFixed(2));
    for (const f of T.pads.concat(T.kickers, T.acorns)) assert.ok(f.s >= 0 && f.s < T.L && Math.abs(f.x) < Sim.W, def.id + ' feature on the lap');
    assert.ok(T.kickers.length >= 1 && T.pads.length >= 2 && T.acorns.length >= 5);
  }
  assert.ok(1 / Sim.track('hook').kMax < 30, 'the Hook keeps its hairpins');
});

test('the cross-section: a flat with a bank that rises to the rail', () => {
  assert.equal(Sim.bankY(0), 0); assert.equal(Sim.bankY(Sim.WF), 0); assert.equal(Sim.bankSlope(Sim.WF - 0.1), 0);
  assert.ok(Math.abs(Sim.bankY(Sim.W) - (Sim.W - Sim.WF) ** 2 / (2 * Sim.RB)) < 1e-12);
  assert.ok(Math.abs(Sim.bankSlope(Sim.W) - 1) < 1e-9, 'the bank reaches 45° at the rail');
  assert.equal(Sim.bankY(-Sim.W), Sim.bankY(Sim.W)); assert.equal(Sim.bankSlope(-Sim.W), -Sim.bankSlope(Sim.W));
  assert.ok(Sim.W >= 7.5, 'wider than the circuit of Neon Apex');
});

test('every berm has one apex where its curvature peaks, dips have theirs in the trough, and none sit close together', () => {
  const count = { ring: 6, hook: 14, moon: 10 };
  for (const def of Sim.CIRCUITS) {
    const T = Sim.track(def.id), A = T.apex;
    assert.ok(A.length >= count[def.id], def.id + ' has ' + A.length + ' apexes');
    A.forEach((a, i) => {
      const next = A[(i + 1) % A.length], d = Sim.ahead(T, next.s, a.s);
      assert.ok(d >= 44, def.id + ': apexes ' + a.s.toFixed(0) + ' and ' + next.s.toFixed(0) + ' are ' + d.toFixed(0) + ' m apart');
      assert.ok(a.tight >= 0.45 && a.tight <= 1);
      const k = s => Math.abs(Sim.seg(T, s, Q).kap);
      if (a.dip) assert.ok(Sim.seg(T, a.s, Q).kv > 0.0012, def.id + ': a dip curves upward at ' + a.s.toFixed(0));
      else { assert.ok(k(a.s) > 1 / 130 * 0.8, def.id + ': a berm at ' + a.s.toFixed(0)); assert.ok(k(a.s) >= 0.85 * k(a.s - 22) && k(a.s) >= 0.85 * k(a.s + 22), def.id + ': peak at ' + a.s.toFixed(0)); }
    });
    const mid = A.filter(a => Sim.ahead(T, a.s, 0) < 40 || Sim.ahead(T, 0, a.s) < 20);
    assert.equal(mid.length, 0, def.id + ': no apex on the grid');
  }
  assert.ok(Sim.track('hook').apex.filter(a => a.dip).length >= 4, 'the Hook has four rollers in a row');
});

// ---- the pump ------------------------------------------------------------------------------------
test('the pay table: what a berm is worth at 100, 150 and 190 km/h, Perfect about 2.5 times hands off', () => {
  const at = (g, k) => Sim.pay(g, k / KMH, 1) * KMH;
  for (const [g, row] of [['auto', [4.5, 3, 1]], ['good', [7.5, 5.5, 2.5]], ['perfect', [11.5, 8.5, 4.5]]]) {
    [100, 150, 190].forEach((k, i) => assert.ok(Math.abs(at(g, k) - row[i]) < 0.06, g + ' at ' + k + ': ' + at(g, k).toFixed(2)));
  }
  assert.ok(at('perfect', 100) / at('auto', 100) > 2.4 && at('perfect', 150) / at('auto', 150) > 2.4);
  assert.ok(Math.abs(Sim.pay('perfect', 40, 0.5) - Sim.pay('perfect', 40, 1) / 2) < 1e-12, 'a wide berm pays less');
  assert.ok(at('perfect', 125) < at('perfect', 100) && at('perfect', 125) > at('perfect', 150), 'in between it is interpolated');
  assert.ok(Sim.pay('perfect', 5, 1) < Sim.pay('perfect', 15, 1), 'nearly standing still it pays little');
});

test('the windows: Perfect within 6 m or 0.14 s, Good within 14 m or 0.32 s, whichever is wider', () => {
  assert.equal(Sim.perfWin(30), 6); assert.ok(Math.abs(Sim.perfWin(50) - 7) < 1e-9);
  assert.equal(Sim.goodWin(30), 14); assert.ok(Math.abs(Sim.goodWin(50) - 16) < 1e-9);
  assert.ok(Sim.leadWin(50) > Sim.goodWin(50) + 10);
});

test('standing up on the apex is Perfect, a little early is Good, far too early a miss that pays only the automatic share', () => {
  const perfect = pumpAt(0), early = pumpAt(4), good = pumpAt(11), late = pumpAt(-10), miss = pumpAt(24), off = pumpAt(0, 38, false);
  assert.equal(perfect.e.length, 1); assert.equal(perfect.e[0].grade, 'perfect'); assert.equal(early.e[0].grade, 'perfect');
  assert.equal(good.e[0].grade, 'good'); assert.equal(late.e[0].grade, 'good'); assert.ok(late.e[0].off < 0 && good.e[0].off > 0);
  assert.equal(miss.e.length, 1); assert.equal(miss.e[0].grade, 'miss'); assert.ok(miss.e[0].off > 14);
  assert.equal(off.e[0].grade, 'auto');
  assert.ok(perfect.e[0].gain > good.e[0].gain && good.e[0].gain > off.e[0].gain);
  assert.ok(Math.abs(miss.e[0].gain - off.e[0].gain) < 0.05, 'a miss pays what hands off pays');
  assert.ok(perfect.e[0].gain >= Sim.pay('perfect', 38, 1) - 1e-9 && perfect.e[0].gain <= Sim.pay('perfect', 30, 1), 'gain ' + perfect.e[0].gain.toFixed(2));
  assert.equal(perfect.S.player.stats.perfects, 1); assert.equal(good.S.player.stats.goods, 1); assert.equal(miss.S.player.stats.misses, 1);
  // the gain arrives as speed within a quarter of a second
  const T = Sim.track('ring'), a = perfect.a, speedAfter = off0 => { const S = solo('ring', a.s - 75, 38); run(S, 10, (s, inp) => { hold(s, inp); const d = Sim.gap(T, a.s, s.player.s); inp.crouch = off0 == null ? false : d > off0 && d < 62; if (d < -20) s.ended = true; }); return S.player.v; };
  assert.ok(speedAfter(0) > speedAfter(null) + 0.5, 'Perfect leaves the berm faster: ' + speedAfter(0).toFixed(2) + ' against ' + speedAfter(null).toFixed(2));
});

test('one grade per berm, a stand-up outside every window costs nothing, and a tuck carried through the air is no wind-up', () => {
  const T = Sim.track('ring'), a = T.apex.find(x => !x.dip && x.tight === 1);
  let S = solo('ring', a.s - 75, 38);
  let seen = run(S, 3, (s, inp) => { hold(s, inp); const d = Sim.gap(T, a.s, s.player.s); inp.crouch = (d > 3 && d < 62) || (d < -1 && d > -9); });
  assert.equal(seen.filter(e => e.type === 'pump' && e.apex === a.id).length, 1, 'the second stand-up is not graded');
  const st = straightOf(T);
  S = solo('ring', st, 38);
  seen = run(S, 0.8, (s, inp) => { hold(s, inp); inp.crouch = s.time < 0.4; });
  assert.equal(seen.filter(e => e.type === 'pump').length, 0, 'standing up on a straight is free');
  // off the kicker with the crouch held, let go after landing inside the window of the next berm
  S = solo('ring', 0, 44); const k = T.kickers[0], R = S.player; R.s = k.s - 0.2; R.x = k.x; R.c = 1; aim(S);
  let landed = -1;
  seen = run(S, 6, (s, inp) => { hold(s, inp); if (landed < 0 && s.time > 0.5 && !R.air) landed = s.time; inp.crouch = landed < 0 || s.time < landed + 0.25; });
  const first = seen.find(e => e.type === 'pump');
  assert.ok(landed > 1 && first && first.grade === 'auto', 'no "too early" for a landing: ' + (first && first.grade));
});

test('hands off, Juno pumps on her own and stays in Cruise near 130 km/h', () => {
  const r = bot('off', 'ring', 1, 0), P = r.P, pumps = r.seen.filter(e => e.type === 'pump');
  assert.ok(P.finished && pumps.length >= 20 && pumps.every(e => e.grade === 'auto'));
  assert.equal(P.stats.tierBest, 0); assert.equal(P.stats.perfects + P.stats.goods + P.stats.misses, 0);
  const avg = P.prog / P.finishTime * KMH;
  assert.ok(avg > 124 && avg < 138, 'average ' + avg.toFixed(1) + ' km/h');
  assert.ok(P.stats.topSpeed * KMH < 165 && P.stats.scrapes === 0);
  Sim.TUNE.AUTO = 0;
  assert.ok(bot('off', 'ring', 1, 0).P.finishTime > P.finishTime + 0.8, 'without her own legs she is slower');
});

test('holding the crouch forever is within a second of hands off: Juno takes the legs', () => {
  for (const id of ['ring', 'hook']) {
    const off = bot('off', id, 1, 0).P, held = bot('held', id, 1, 0).P;
    assert.ok(held.finished && Math.abs(held.finishTime - off.finishTime) < 1, id + ': held ' + held.finishTime.toFixed(2) + ' against ' + off.finishTime.toFixed(2));
    assert.ok(held.stats.misses <= 1, 'only the first berm counts as stood up too late');
  }
});

test('the bots keep their distance: Good at least 2.5 s ahead of hands off, Perfect at least 4 s ahead of Good', () => {
  for (const def of Sim.CIRCUITS) {
    const off = bot('off', def.id, 1, 0).P.finishTime, good = bot('good', def.id, 1, 0).P.finishTime, perfect = bot('perfect', def.id, 1, 0).P.finishTime;
    assert.ok(off - good >= 2.5, def.id + ': hands off ' + off.toFixed(2) + ', Good ' + good.toFixed(2));
    assert.ok(good - perfect >= 4, def.id + ': Good ' + good.toFixed(2) + ', Perfect ' + perfect.toFixed(2));
    assert.ok(off - perfect < 17, def.id + ': lazy play is ' + (off - perfect).toFixed(1) + ' s behind');
    assert.ok(perfect > 54 && perfect < 63, def.id + ': a Perfect run takes ' + perfect.toFixed(1) + ' s');
  }
});

// ---- tiers ---------------------------------------------------------------------------------------
test('tiers: two Good reach Flow, two Perfect in a row Surge, two more Flashpoint; two berms without a Perfect drop one', () => {
  const S = Sim.create({ track: 'hook', rivals: 0, seed: 3 }), P = S.player, inp = input(), seen = [];
  let o, force = null;
  const go = (until, max) => { for (let i = 0; i < 120 * (max || 40) && !until() && !S.ended; i++) { Sim.pilot(S, P, inp, o); inp.boost = false; if (force != null) inp.crouch = force; Sim.step(S, inp); for (const e of S.events) seen.push(e); S.events.length = 0; } };
  o = Sim.pilotOpts(BOT.good[0]);
  go(() => P.tier === 1);
  assert.equal(P.stats.goods, 2, 'Flow after two Good pumps'); assert.equal(P.tier, 1);
  go(() => P.stats.berms >= 6);
  assert.equal(P.tier, 1, 'Good alone never leaves Flow');
  o = Sim.pilotOpts(BOT.perfect[0]);
  let b0 = P.stats.perfects;
  go(() => P.tier === 2); assert.equal(P.stats.perfects - b0, 2, 'Surge after two Perfects in a row');
  go(() => P.tier === 3); assert.equal(P.stats.perfects - b0, 4, 'Flashpoint after two more');
  assert.equal(P.stats.tierBest, 3);
  assert.deepEqual(seen.filter(e => e.type === 'tier').map(e => e.tier), [1, 2, 3]);
  const boost0 = P.boostT; go(() => P.stats.perfects - b0 >= 5);
  assert.ok(P.boostT > boost0 || P.v > 44, 'a Perfect at the top tier pays a burst');
  o = Sim.pilotOpts(BOT.good[0]); b0 = P.stats.berms;
  go(() => P.tier === 2); assert.equal(P.stats.berms - b0, 2, 'two berms without a Perfect: down to Surge');
  go(() => P.tier === 1); assert.equal(P.stats.berms - b0, 4, 'and two more: down to Flow');
  go(() => P.stats.berms - b0 >= 7); assert.equal(P.tier, 1, 'Good holds Flow');
  o = Sim.pilotOpts(BOT.off[0]); force = false; b0 = P.stats.berms;
  go(() => P.tier === 0); assert.equal(P.stats.berms - b0, 3, 'three berms left to her legs: back to Cruise');
});

test('each tier lifts the stride ceiling and cuts the wind', () => {
  const v = Sim.TIERS.map(t => t.v * KMH);
  assert.ok(Math.abs(v[0] - 130) < 1 && v[1] > v[0] + 10 && v[2] > v[1] + 10 && v[3] > v[2] + 10 && v[3] < 185);
  assert.deepEqual(Sim.TIERS.map(t => t.drag), [1, 0.92, 0.86, 0.8]);
  const cruise = tier => {
    const S = solo('moon', straightOf(Sim.track('moon')), 30); S.player.tier = tier;
    let v1 = 0; run(S, 1.4, (s, inp) => { hold(s, inp); s.player.idle = 0; v1 = s.player.v; });
    return v1;
  };
  assert.ok(cruise(3) > cruise(0) + 3, 'she strides on to a higher speed: ' + cruise(0).toFixed(1) + ' → ' + cruise(3).toFixed(1));
});

test('a landed trick counts toward Flow and holds the tier, a bail drops two tiers, a hard rail hit one', () => {
  let S = atKicker(40, 1); const R = S.player; R.warm = 1;
  let seen = run(S, 3, (s, inp) => { const A = s.player.air; if (!A) { inp.dir = 0; inp.crouch = false; return; } const turning = A.armed && Math.abs(A.phi) < 2 * Math.PI - 1.0; inp.dir = turning ? 1 : 0; inp.crouch = turning; });
  assert.ok(seen.find(e => e.type === 'bank' && e.result === 'clean'), seen.map(e => e.type).join(' '));
  assert.equal(R.tier, 1, 'the roll was the second step to Flow');
  S = atKicker(40, 1); S.player.tier = 3; S.player.cold = 1;
  run(S, 3, (s, inp) => { const A = s.player.air; if (!A) { inp.dir = 0; inp.crouch = false; return; } const turning = A.armed && Math.abs(A.phi) < 2 * Math.PI - 1.0; inp.dir = turning ? 1 : 0; inp.crouch = turning; });
  assert.equal(S.player.tier, 3); assert.equal(S.player.cold, 0, 'the count toward a drop starts over');
  S = atKicker(40, 1); S.player.tier = 3;
  seen = run(S, 3, (s, i) => { const P = s.player; i.crouch = false; if (P.air && P.vy < 0 && P.y < 0.3) { P.air.phi = 2.6; P.air.L = 0; } });
  assert.ok(seen.find(e => e.type === 'bail')); assert.equal(S.player.tier, 1);
  assert.ok(seen.find(e => e.type === 'tier' && e.why === 'bail' && e.tier === 1));
  const T = Sim.track('moon'); S = solo('moon', straightOf(T), 40, 5.5); S.player.tier = 3; S.player.vx = 6;
  seen = run(S, 0.5, null, input({ dir: 1 }));
  assert.ok(seen.find(e => e.type === 'scrape' && e.hit > 4.5)); assert.equal(S.player.tier, 2, 'a hard hit costs one tier');
});

// ---- speed and handling ---------------------------------------------------------------------------
test('fast from the second second: 100 km/h within 4.5 s hands off, a launch gets there sooner', () => {
  const t100 = crouchUntil => {
    const S = Sim.create({ track: 'ring', rivals: 0, seed: 2 }); let t = -1;
    run(S, 9, (s, inp) => { inp.crouch = crouchUntil != null && s.time > -1 && s.time < crouchUntil; if (t < 0 && s.player.v * KMH >= 100) t = s.time; });
    return t;
  };
  const plain = t100(null), launched = t100(0.05);
  assert.ok(plain > 2 && plain <= 4.5, 'hands off: ' + plain.toFixed(2) + ' s');
  assert.ok(launched < plain - 0.5, 'launched: ' + launched.toFixed(2) + ' s');
});

test('standing she strides, tucked she cuts the wind: above her ceiling the tuck keeps what standing loses', () => {
  const T = Sim.track('moon'), st = straightOf(T);
  const after = (v, crouch) => { const S = solo('moon', st, v); run(S, 1.2, (s, i) => { hold(s, i); s.player.idle = 0; }, input({ crouch })); return S.player.v; };
  assert.ok(after(46, true) > after(46, false) + 1.5, 'above the ceiling: tucked ' + after(46, true).toFixed(2) + ', standing ' + after(46, false).toFixed(2));
  assert.ok(after(26, false) > after(26, true) + 4, 'below it: standing ' + after(26, false).toFixed(2) + ', tucked ' + after(26, true).toFixed(2));
});

test('a carve is as strong tucked as standing; the tail with an arrow is a rudder, alone it is a brake', () => {
  const T = Sim.track('moon'), st = straightOf(T);
  const side = o => { const S = solo('moon', st, 40); S.player.c = o.crouch ? 1 : 0; run(S, 0.5, s => { s.player.idle = 0; }, input(o)); return { x: S.player.x, v: S.player.v }; };
  const stand = side({ dir: 1 }), tuck = side({ dir: 1, crouch: true }), rudder = side({ dir: 1, tail: true }), brake = side({ tail: true }), coast = side({});
  assert.ok(Math.abs(stand.x - tuck.x) < 0.05, 'standing ' + stand.x.toFixed(2) + ' m, tucked ' + tuck.x.toFixed(2) + ' m');
  assert.ok(rudder.x > stand.x * 1.3, 'rudder ' + rudder.x.toFixed(2) + ' m against ' + stand.x.toFixed(2) + ' m');
  assert.ok(rudder.v < stand.v - 0.8, 'the rudder costs speed');
  assert.ok(coast.v - brake.v > 2.8 && Math.abs(brake.x) < 0.3, 'tail alone scrubs ' + ((coast.v - brake.v) / 0.5).toFixed(1) + ' m/s²');
});

test('the rail keeps the wheels inside and a scrape costs speed', () => {
  const T = Sim.track('moon'), S = solo('moon', straightOf(T), 36, 5);
  const seen = run(S, 1.2, null, input({ dir: 1 }));
  assert.equal(seen.filter(e => e.type === 'scrape').length, 1, 'one scrape for one contact');
  assert.ok(S.player.x <= Sim.W - Sim.RAIL + 1e-9 && S.player.v < 36);
  assert.equal(S.player.stats.scrapes, 1);
});

test('mistakes are affordable: a bail costs at most 2.5 s, a ride along the rail at most 1.6 s', () => {
  const o = BOT.perfect, base = race('ring', o[0], 3, o[1], 0).P.finishTime;
  let done = false;
  const bail = race('ring', o[0], 3, (i, S) => { i.boost = false; const R = S.player; if (!done && R.lap === 3 && R.air && R.air.kick && R.vy < 0 && R.y < 0.3) { R.air.phi = 2.6; R.air.L = 0; done = true; } }, 0).P;
  let hit = false;
  const rail = race('ring', o[0], 3, (i, S) => { i.boost = false; const R = S.player; if (!hit && R.lap === 2 && R.s > 240 && R.s < 330) { i.dir = -1; if (R.railT > 0.4) hit = true; } }, 0).P;
  assert.equal(bail.stats.bails, 1); assert.ok(rail.stats.scrapes >= 1);
  assert.ok(bail.finishTime - base > 0.3 && bail.finishTime - base <= 2.5, 'a bail costs ' + (bail.finishTime - base).toFixed(2) + ' s');
  assert.ok(rail.finishTime - base > 0.2 && rail.finishTime - base <= 1.6, 'the rail costs ' + (rail.finishTime - base).toFixed(2) + ' s');
});

// ---- air -----------------------------------------------------------------------------------------
/** Juno just before the first kicker of a circuit. */
function atKicker(v, c) {
  const S = solo('ring', 0, v == null ? 36 : v); const k = S.track.kickers[0]; const R = S.player;
  R.s = k.s - 0.2; R.x = k.x; R.c = c || 0; aim(S);
  return S;
}
test('a kicker throws her, and standing up on it pops her higher', () => {
  const air = pop => {
    const S = atKicker(40, pop ? 1 : 0);
    const seen = run(S, 3, (s, inp) => { inp.crouch = false; });
    return { t: seen.find(e => e.type === 'takeoff' && e.kick), end: seen.find(e => e.type === 'touch') };
  };
  const flat = air(false), popped = air(true);
  assert.ok(flat.t && popped.t && flat.end && popped.end);
  assert.ok(Math.abs(flat.t.vy - flat.t.speed * 0.13) < 0.1, 'plain launch ' + flat.t.vy.toFixed(2));
  assert.ok(popped.t.pop === 1 && Math.abs(popped.t.vy - popped.t.speed * 0.13 * 1.45) < 0.15, 'popped ' + popped.t.vy.toFixed(2));
  assert.ok(popped.end.t > flat.end.t + 0.3 && popped.end.height > flat.end.height + 0.8);
});

test('a tuck rolls her faster by the ratio of the moments of inertia', () => {
  const spin = crouch => {
    const S = atKicker(44, 0);
    run(S, 0.4, (s, i) => { i.crouch = false; });
    run(S, 0.5, (s, i) => { i.dir = 1; i.crouch = crouch; });
    return Math.abs(S.player.air.phi);
  };
  const ratio = spin(true) / spin(false);
  assert.ok(ratio > 1.7 && ratio < 2.6, 'ratio ' + ratio.toFixed(2));
});

test('an arrow held from the ground starts no roll, a press in the air does, and letting go levels her out', () => {
  let S = atKicker(40, 1);
  let seen = run(S, 3, (s, inp) => { inp.crouch = false; }, input({ dir: 1 }));
  assert.ok(!seen.find(e => e.type === 'bank' || e.type === 'bail'), 'the held arrow was ignored: ' + seen.map(e => e.type).join(' '));
  S = atKicker(40, 1);
  run(S, 0.7, (s, i) => { const A = s.player.air; i.crouch = false; i.dir = A && A.t > 0.1 ? 1 : A ? 0 : 1; });
  assert.ok(Math.abs(S.player.air.phi) > 0.5, 'released and pressed again, she rolls');
  const rollTo = angle => {
    const S2 = atKicker(44, 1); let done = false;
    const ev = run(S2, 3, (s, i) => { const A = s.player.air; i.crouch = false; if (A && Math.abs(A.phi) >= angle) done = true; i.dir = A && A.armed && !done ? 1 : 0; });
    return { bank: ev.find(e => e.type === 'bank'), bail: ev.find(e => e.type === 'bail'), touch: ev.find(e => e.type === 'touch') };
  };
  const tap = rollTo(0.6), half = rollTo(2.6), most = rollTo(4.4);
  assert.ok(tap.touch && !tap.bail && !tap.bank, 'a tap is no trick and no fall');
  assert.ok(half.touch && !half.bail, 'short of half a roll she comes back');
  assert.ok(most.bank && most.bank.rolls === 1 && most.bank.result === 'clean', 'three quarters of a roll is carried round');
});

test('landings are graded: perfect pays more, shaky pays nothing and costs speed, far off is a bail she skates away from', () => {
  const landAt = err => {
    const S = atKicker(44, 1); S.player.pips = 2;
    let v0 = 0;
    const seen = run(S, 5, (s, i) => { const R = s.player; i.crouch = false; hold(s, i); if (R.air && R.vy < 0 && R.y < 0.3) { R.air.phi = 2 * Math.PI + err; R.air.L = 0; v0 = R.v; } });
    return { bank: seen.find(e => e.type === 'bank'), bail: seen.find(e => e.type === 'bail'), rec: seen.find(e => e.type === 'recover'), S, v0 };
  };
  const perfect = landAt(0.05), clean = landAt(0.35), shaky = landAt(0.7), off = landAt(1.7);
  assert.ok(perfect.bank.perfect && perfect.bank.mult === 1.25);
  assert.ok(clean.bank.result === 'clean' && !clean.bank.perfect && clean.bank.mult === 1);
  assert.ok(shaky.bank.result === 'sketchy' && shaky.bank.boost === 0 && shaky.bank.rolls === 1);
  assert.ok(perfect.bank.boost > clean.bank.boost && clean.bank.boost > 0);
  assert.ok(off.bail && off.bail.reason === 'rotation' && !off.bank);
  assert.equal(off.S.player.stats.bails, 1);
  assert.equal(off.S.player.pips, 2, 'she keeps the acorns she had');
  assert.ok(off.rec && off.rec.at - off.bail.at > 0.74 && off.rec.at - off.bail.at < 0.9, 'back on her skates after ' + (off.rec.at - off.bail.at).toFixed(2) + ' s');
  assert.ok(off.S.player.mode === 'ride' && off.S.player.v > 25);
});

test('tail whips: a finished one pays, half of one is a shaky landing, a started one is a bail; a press before the kicker is buffered', () => {
  let S = atKicker(44, 1);
  let seen = run(S, 3, (s, inp) => { const A = s.player.air; inp.crouch = false; inp.tail = !!A && A.t > 0.05 && A.t < 0.1; });
  let bank = seen.find(e => e.type === 'bank');
  assert.ok(bank && bank.result === 'clean' && bank.items.some(i => i.k === 'whip') && bank.boost === 0.25, JSON.stringify(bank));
  const late = left => { const X = atKicker(44, 1); return run(X, 3, (s, inp) => { const R = s.player; inp.crouch = false; inp.tail = !!R.air && R.vy < 0 && R.y < left; }); };
  seen = late(2.3); bank = seen.find(e => e.type === 'bank');
  assert.ok(bank && bank.result === 'sketchy' && !bank.items.some(i => i.k === 'whip'), seen.map(e => e.type).join(' '));
  assert.ok(late(0.4).find(e => e.type === 'bail' && e.reason === 'whip'));
  S = atKicker(40, 0);
  const k = S.track.kickers[0]; let pressed = false;
  seen = run(S, 0.6, (s, inp) => { const d = Sim.ahead(S.track, k.s + k.len, s.player.s); inp.tail = !pressed && d < 3 && d > 0; if (inp.tail) pressed = true; });
  const to = seen.findIndex(e => e.type === 'takeoff'), ws = seen.findIndex(e => e.type === 'whipStart');
  assert.ok(to >= 0 && ws >= 0 && Math.abs(seen[to].at - seen[ws].at) < 1e-9, 'whip started from the buffer');
});

test('the big drop lets go of her when the ground falls away faster than she does', () => {
  const T = Sim.track('moon'); let crest = 0;
  for (let i = 0; i < T.n; i++) if (T.kv[i] < T.kv[crest]) crest = i;
  assert.ok(T.kv[crest] < -0.008, 'the drop has a crest: ' + T.kv[crest]);
  const over = v => { const S = solo('moon', crest - 30, v); return run(S, 3, hold).filter(e => e.type === 'takeoff' && !e.kick && e.at < 1.8); };
  assert.equal(over(14).length, 0, 'slow, she stays down');
  const S = solo('moon', crest - 30, 44); run(S, 1.1, hold);
  assert.ok(S.player.air && S.player.y > 0.6, 'fast, she flies: ' + S.player.y.toFixed(2));
});

// ---- acorns, pads, tows --------------------------------------------------------------------------
test('three acorns charge the Overdrive, the boost key fires it to more than 200 km/h, a bail ends it', () => {
  const S = Sim.create({ track: 'moon', laps: 0, seed: 3 }); const R = S.player;
  const ground = S.acorns.filter(a => a.h < 1.5).slice(0, 3);
  let got = 0;
  for (const a of ground) { R.s = a.s - 3; R.x = a.x; R.v = 30; R.y = 0; R.air = null; aim(S); const seen = run(S, 0.3, hold); if (seen.find(e => e.type === 'acorn' && e.id === a.id)) got++; }
  assert.equal(got, 3); assert.equal(R.pips, 3); assert.ok(R.odReady); assert.equal(R.gel, 3);
  assert.equal(R.od, 0, 'charged, not fired');
  R.s = straightOf(S.track); R.x = 0; R.v = 44; aim(S);
  const seen = run(S, 0.1, null, input({ boost: true }));
  assert.ok(seen.find(e => e.type === 'overdrive')); assert.ok(R.od > Sim.OD_TIME - 0.2 && !R.odReady && R.pips === 0);
  let top = 0; run(S, 1.4, (s, i) => { hold(s, i); i.crouch = true; top = Math.max(top, R.v); });
  assert.ok(top * KMH > 200, 'Overdrive reaches ' + (top * KMH).toFixed(0) + ' km/h');
  const k = S.track.kickers[0]; R.s = k.s - 0.2; R.x = k.x; R.c = 1; R.v = 44; R.y = 0; R.air = null; aim(S);
  const end = run(S, 3, (s, i) => { i.crouch = false; if (R.air && R.vy < 0 && R.y < 0.3) { R.air.phi = 2.8; R.air.L = 0; } });
  assert.ok(end.find(e => e.type === 'bail') && end.find(e => e.type === 'odEnd')); assert.equal(R.od, 0);
});

test('an acorn taken in the air only counts once she lands', () => {
  const S = Sim.create({ track: 'ring', laps: 0, seed: 3 }); const R = S.player, k = S.track.kickers[0];
  R.s = k.s - 0.2; R.x = k.x; R.v = 42; R.c = 1; aim(S);
  const seen = run(S, 3, (s, i) => { i.crouch = false; });
  const ac = seen.find(e => e.type === 'acorn'), bank = seen.find(e => e.type === 'bank');
  assert.ok(ac && ac.air, 'caught over the kicker: ' + seen.map(e => e.type).join(' '));
  assert.ok(bank && bank.at > ac.at && bank.items.some(i => i.k === 'acorn'));
  assert.equal(R.pips, 1); assert.equal(R.stats.acorns, 1);
});

test('boost pads push once per crossing', () => {
  const S = solo('moon', 0, 36); const p = S.track.pads[0], R = S.player; R.s = p.s - 3; R.x = p.x; aim(S);
  let top = 0; const seen = run(S, 1.2, (s, i) => { hold(s, i); top = Math.max(top, R.v); });
  assert.equal(seen.filter(e => e.type === 'pad').length, 1);
  assert.ok(top > 39.5, 'off the pad: ' + top.toFixed(1)); assert.equal(R.stats.pads, 1);
});

test('a rival\'s trail is a tow: less wind, and a slingshot on leaving it', () => {
  const pair = dx => {
    const S = Sim.create({ track: 'moon', seed: 4, rivals: 1 }); S.tick = 0; S.time = 0;
    const T = S.track, st = straightOf(T), R = S.player, O = S.racers[1];
    O.s = st + 12; O.x = 0; O.v = 44; O.lap = 1; R.s = st; R.x = dx; R.v = 44; R.lap = 1; R.c = 1; R.launched = true; aim(S);
    return S;
  };
  const tow = pair(0), free = pair(4);
  const steer = (S, inp) => { const R = S.player, O = S.racers[1]; hold(S, inp); inp.crouch = true; O.v = 44; if (S === tow) R.x = O.x; };
  const seenTow = run(tow, 1.2, steer); run(free, 1.2, (S, inp) => { steer(S, inp); inp.dir = 0; });
  assert.ok(seenTow.find(e => e.type === 'draft' && e.r === 0));
  assert.ok(tow.player.draft > 0.9 && free.player.draft === 0);
  assert.ok(tow.player.v > free.player.v + 0.6, 'tow ' + tow.player.v.toFixed(2) + ' free ' + free.player.v.toFixed(2));
  const seen = run(tow, 1, (S, inp) => { inp.crouch = true; inp.dir = 1; S.racers[1].v = 44; });
  assert.ok(seen.find(e => e.type === 'sling' && e.r === 0), 'slingshot out of the tow');
});

// ---- sessions ------------------------------------------------------------------------------------
test('the start: three counts of 0.75 s, nobody moves before green, and a release on green is a launch', () => {
  const go = release => {
    const S = Sim.create({ track: 'ring', seed: 2 });
    const seen = run(S, 4.5, (s, inp) => { inp.crouch = s.time > -1 && s.time < release; });
    return { S, seen };
  };
  assert.equal(Sim.COUNTDOWN, 2.25);
  const S0 = Sim.create({ track: 'ring', seed: 2 });
  const counts = run(S0, 2.24).filter(e => e.type === 'count').map(e => e.n);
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
  const a = bot('ace', 'ring', 11), b = bot('ace', 'ring', 11), c = bot('ace', 'ring', 12);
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

test('skill decides the race: the best pilot is on the podium in about a minute, lazy play is mid-field and never last', () => {
  for (const def of Sim.CIRCUITS) {
    const places = { ace: [], off: [], good: [] };
    for (const seed of [1, 2, 3]) {
      const ace = bot('ace', def.id, seed), off = bot('off', def.id, seed), good = bot('good', def.id, seed);
      places.ace.push(ace.P.place); places.off.push(off.P.place); places.good.push(good.P.place);
      assert.ok(ace.P.finished && off.P.finished, def.id);
      assert.equal(ace.P.stats.bails, 0, def.id + ' bails'); assert.ok(ace.P.stats.scrapes <= 2, def.id + ' scrapes ' + ace.P.stats.scrapes);
      assert.ok(ace.P.finishTime > 50 && ace.P.finishTime < 64, def.id + ' race of ' + ace.P.finishTime.toFixed(1) + ' s');
      assert.ok(ace.P.stats.topSpeed * KMH > 185 && ace.P.stats.topSpeed * KMH < 218, def.id + ' top ' + (ace.P.stats.topSpeed * KMH).toFixed(0));
      assert.ok(ace.P.stats.tierBest === 3 && ace.P.stats.rolls >= 1 && ace.P.stats.overdrives >= 1);
      assert.ok(off.P.place < 6, def.id + ': hands off finishes P' + off.P.place);
      assert.ok(ace.S.racers.slice(1).every(R => R.lap >= ace.S.laps), def.id + ': the field stays in the race');
    }
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    assert.ok(mean(places.ace) <= 1.7, def.id + ': the best pilot finishes ' + places.ace);
    assert.ok(mean(places.off) >= 3 && mean(places.off) <= 5.4, def.id + ': hands off finishes ' + places.off);
    assert.ok(mean(places.good) > mean(places.ace) - 0.01 && mean(places.good) < mean(places.off), def.id + ': Good timing finishes ' + places.good);
  }
});

test('the Ace carries one Overdrive into the second half and stays within reach of a Perfect run', () => {
  for (const def of Sim.CIRCUITS) {
    const r = bot('perfect', def.id, 2), S = r.S, ace = S.racers.find(R => R.ace);
    for (let i = 0; i < 120 * 30 && !ace.finished; i++) { S.ended = false; Sim.step(S, input()); S.events.length = 0; }
    assert.equal(ace.name, 'Pepper');
    assert.equal(ace.stats.overdrives, 1, def.id + ': the Ace fired ' + ace.stats.overdrives);
    const od = r.seen.find(e => e.type === 'overdrive' && e.r === ace.id);
    assert.ok(od && od.at > r.P.finishTime * 0.4, def.id + ': not before the second half');
    assert.ok(Math.abs(ace.finishTime - r.P.finishTime) < 2.5, def.id + ': Pepper ' + ace.finishTime.toFixed(2) + ', Perfect ' + r.P.finishTime.toFixed(2));
    assert.ok(S.racers.filter(R => R.id && !R.ace).every(R => R.stats.overdrives === 0), 'nobody else has one');
  }
});

test('Bulb: the circuit to herself, no countdown, open until the shutter is closed', () => {
  const S = Sim.create({ track: 'ring', laps: 0, seed: 5 }), o = Sim.pilotOpts({ skill: 1 }), inp = input();
  assert.equal(S.racers.length, 1); assert.equal(S.time, 0);
  const seen = run(S, 50, s => Sim.pilot(s, s.player, inp, o), inp);
  assert.ok(!S.ended && S.player.lap >= 3 && !seen.find(e => e.type === 'count' || e.type === 'finish'));
  assert.ok(S.player.bestLap > 11 && S.player.bestLap < 18, 'best lap ' + S.player.bestLap.toFixed(2));
  Sim.finish(S);
  assert.ok(S.ended && S.events.some(e => e.type === 'end'));
});

// ---- time attack: ghost and medals ------------------------------------------------------------------
test('the ghost: a minute fits in 6 KB and replays within 0.1 m of the line she skated', () => {
  const S = Sim.create({ track: 'hook', rivals: 0, seed: 4 }), o = Sim.pilotOpts({ skill: 1, acorns: true }), inp = input(), P = S.player;
  const g = Sim.Ghost.start(), truth = [];
  while (!P.finished) { Sim.pilot(S, P, inp, o); Sim.step(S, inp); S.events.length = 0; if (!P.finished) { Sim.Ghost.sample(g, S); if (S.tick >= 0) truth.push([S.time, P.prog, P.x, P.y]); } }
  const packed = Sim.Ghost.encode(g, P.finishTime), text = JSON.stringify(packed);
  assert.ok(text.length < 6000, text.length + ' characters');
  const d = Sim.Ghost.decode(JSON.parse(text)), at = {};
  assert.ok(d && d.n > 400 && Math.abs(d.t - P.finishTime) < 0.001);
  let worstX = 0, worstS = 0, worstY = 0, n = 0;
  for (const [t, prog, x, y] of truth) {
    if (!Sim.Ghost.at(d, t, at)) continue; n++;
    worstX = Math.max(worstX, Math.abs(at.x - x)); worstS = Math.max(worstS, Math.abs(at.prog - prog)); worstY = Math.max(worstY, Math.abs(at.y - y));
  }
  assert.ok(n > truth.length - 30, 'covered ' + n + ' of ' + truth.length + ' ticks');
  assert.ok(worstX < 0.1, 'across the track: ' + worstX.toFixed(3) + ' m'); assert.ok(worstS < 0.3, 'along it: ' + worstS.toFixed(3) + ' m'); assert.ok(worstY < 0.95, 'height, the lip of a kicker included: ' + worstY.toFixed(3) + ' m');
  const half = truth[Math.floor(truth.length / 2)];
  assert.ok(Math.abs(Sim.Ghost.timeAt(d, half[1]) - half[0]) < 0.02, 'the split clock agrees');
  assert.equal(Sim.Ghost.timeAt(d, 1e9), d.t); assert.equal(Sim.Ghost.at(d, d.t + 1, at), false);
  assert.equal(Sim.Ghost.decode({ v: 2, d: 'x' }), null); assert.equal(Sim.Ghost.decode(null), null);
});

test('medals come from pilots on the circuit: Bronze hands off, Silver for Good timing, Flash for all Perfect', () => {
  for (const def of Sim.CIRCUITS) {
    const m = Sim.medals(def.id);
    assert.equal(m.length, 4); assert.ok(m[0] > m[1] + 2 && m[1] > m[2] + 1.5 && m[2] > m[3] + 0.5, def.id + ': ' + m.join(' '));
    const t = name => bot(name, def.id, 1, 0).P.finishTime;
    assert.equal(Sim.medalFor(m, t('off')), 1, def.id + ': hands off earns Bronze');
    assert.ok(t('held') < m[0] + 1, def.id + ': Space held is at the edge of Bronze');
    assert.equal(Sim.medalFor(m, t('good')), 2, def.id + ': Good earns Silver');
    assert.equal(Sim.medalFor(m, t('perfect')), 4, def.id + ': Perfect earns Flash');
    assert.ok(t('ace') < m[3] - 1, def.id + ': tricks and acorns beat the Flash time by ' + (m[3] - t('ace')).toFixed(1) + ' s');
    assert.equal(Sim.medals(def.id), m, 'cached');
  }
  assert.equal(Sim.medalFor([70, 60, 55, 50], 0), 0); assert.equal(Sim.medalFor([70, 60, 55, 50], 71), 0);
  assert.equal(Sim.medalFor([70, 60, 55, 50], 55), 3); assert.deepEqual(Sim.MEDALS, ['Bronze', 'Silver', 'Gold', 'Flash']);
});

test('the daily run: the same for a date, different across dates, reshuffled and still fair', () => {
  const a = Sim.daily('2026-12-14'), b = Sim.daily('2026-12-14');
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  const days = []; for (let d = 1; d <= 28; d++) days.push(Sim.daily('2027-02-' + String(d).padStart(2, '0')));
  assert.ok(new Set(days.map(d => d.circuit)).size === 3 && new Set(days.map(d => d.mod.id)).size === Sim.MODS.length);
  assert.ok(days.some(d => d.mirror) && days.some(d => !d.mirror));
  for (const d of days.slice(0, 8)) {
    const base = Sim.track(d.circuit), T = Sim.track(d.circuit, d.variant);
    assert.equal(T.pads.length, base.pads.length); assert.ok(T.acorns.length >= base.acorns.length);
    assert.equal(T.mirror, d.mirror); assert.ok(Math.abs(T.L - base.L) < 1e-6);
    assert.equal(Math.sign(T.apex.find(x => !x.dip).side), (d.mirror ? -1 : 1) * Math.sign(base.apex.find(x => !x.dip).side), 'a mirrored circuit turns the other way');
    for (const p of T.pads) assert.ok(p.s > 100 && p.s < T.L - 30);
    const S = Sim.soloRun(d.circuit, d.variant, d.mod.id, { skill: 1, acorns: true });
    assert.ok(S.player.finished && S.player.stats.bails === 0 && S.player.stats.scrapes <= 2, d.date + ': a pilot gets round ' + d.circuit + ' ' + d.mod.id);
    const m = Sim.medals(d.circuit, d.variant, d.mod.id);
    assert.ok(m[0] > m[1] && m[1] > m[2] && m[2] > m[3] && S.player.finishTime < m[3], d.date + ': medals ' + m.join(' ') + ', the pilot ' + S.player.finishTime.toFixed(1));
  }
  const wind = Sim.soloRun('ring', null, 'tailwind', BOT.perfect[0]).player.finishTime, calm = Sim.soloRun('ring', null, '', BOT.perfect[0]).player.finishTime;
  assert.ok(wind < calm - 0.3, 'a tailwind is faster: ' + wind.toFixed(2) + ' against ' + calm.toFixed(2));
});

console.log('\n' + passed + ' simulation checks passed' + (failed ? ', ' + failed + ' failed.' : '.'));
if (failed) process.exit(1);
