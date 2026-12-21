#!/usr/bin/env node
/* Heusi Königssturz – deterministic checks of the simulation contract in docs/PHYSICS.md.
   Run: node games/heusi-koenigssturz/tests/sim.test.cjs */
'use strict';
const assert = require('node:assert/strict');
const Sim = require('../src/sim.js');
const { DT, H, WALL, L, FLAT, POP, V_MIN, V_MAX, PTS, RIDER_C } = Sim;
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS', name); }
  catch (err) { failed++; console.log('FAIL', name + '\n     ' + String(err.message).split('\n').slice(0, 3).join(' ')); }
}
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what || 'value'}: ${a} is not within ${eps} of ${b}`);
/** Steps a session. drive(S, inp) fills cleared controls before each tick. Returns the events with their time. */
function run(S, seconds, drive, stop) {
  const inp = Sim.noInput(), seen = [];
  for (let i = 0; i < Math.round(seconds / DT) && !S.ended; i++) {
    for (const k in inp) inp[k] = false;
    if (drive) drive(S, inp);
    Sim.step(S, inp);
    for (const e of S.events) seen.push(Object.assign({ at: S.clock }, e));
    S.events.length = 0;
    if (stop && stop(S, seen)) break;
  }
  return seen;
}
const of = (seen, type) => seen.filter(e => e.type === type);
/** A quiet session: no waves, no clock, and a king only on request. */
function lab(o = {}) {
  const S = Sim.create({ mode: o.mode || 'free', seed: o.seed || 1, king: false }); S.wave.wait = 1e9;
  if (o.level) { S.king = Sim.spawnKing(o.level); Object.assign(S.king, { state: 'live', x: 0, y: H + 3, spitT: 1e9 }); S.level = o.level; }
  return S;
}
/** Puts the rider into the air as if just launched. */
function fly(S, o) {
  Object.assign(S.p, { mode: 'air', side: -1, x: -3, y: H + 3, vx: 0, vy: 0, launchV: 10, flight: 0.5, load: 0, pot: 0, tricks: [], names: {}, activeAt: -9, doneAt: -9, late: 0, rams: 0, ramCd: 0, slip: 0, slips: 0, dive: false }, o);
  return S.p;
}
/** Rider just above the king's head, falling. */
const above = (S, o) => fly(S, Object.assign({ x: S.king.x + 0.2, y: S.king.y + S.king.R + 0.75 - RIDER_C + 0.1, vy: -5 }, o));
const release = lead => (S, i) => { const p = S.p; i.pump = p.mode === 'ramp' && (p.u * p.s <= 0 || Sim.toLip(p) > lead); };

// ---- Ramp and launch ---------------------------------------------------------------------------------
test('the ramp is a continuous 4.5 m vert', () => {
  let q = Sim.ramp(-L);
  for (let s = -L; s <= L; s += 0.01) { const r = Sim.ramp(s); assert.ok(Math.hypot(r.x - q.x, r.y - q.y) < 0.0101); near(Math.hypot(r.tx, r.ty), 1, 1e-9); q = r; }
  near(Sim.ramp(L).y, H, 1e-9); near(Sim.ramp(L).x, WALL, 1e-9); assert.equal(Sim.surfaceY(0), 0); assert.equal(Sim.surfaceY(WALL), H);
});
test('the legs carry an idle rider over the coping every time', () => {
  const seen = run(lab(), 60);
  assert.ok(of(seen, 'launch').length >= 18); assert.ok(of(seen, 'launch').every(e => e.v >= V_MIN - 1e-9 && e.v < 8)); assert.equal(of(seen, 'bail').length, 0);
});
test('letting go near the coping grades the pop', () => {
  const grade = lead => { const seen = run(lab(), 20, release(lead)); return { pop: of(seen, 'pop').slice(1).map(e => e.grade), early: of(seen, 'early').length }; };
  assert.ok(grade(0.05).pop.every(g => g === 'perfekt')); assert.ok(grade(0.2).pop.every(g => g === 'gut'));
  const soon = grade(0.4); assert.ok(soon.pop.every(g => g === 'keiner') && soon.early > 0);
});
test('up to 0.09 s after the coping still counts as perfekt', () => {
  const late = by => { const S = lab(); return of(run(S, 20, (S, i) => { i.pump = S.p.mode === 'ramp' || (S.p.mode === 'air' && S.p.flight < by); }), 'pop').slice(1).map(e => e.grade); };
  assert.ok(late(0.05).every(g => g === 'perfekt')); assert.ok(late(0.2).every(g => g === 'keiner'));
});
test('perfect pops build speed and height, missed ones lose both', () => {
  const height = lead => { const S = lab(); run(S, 40, release(lead)); return S.stats.bestAir; };
  const idle = lab(); run(idle, 40);
  assert.ok(height(0.05) > 7.5, 'perfekt ' + height(0.05)); assert.ok(height(0.2) > 3.5 && height(0.2) < height(0.05)); assert.ok(idle.stats.bestAir < 2.2);
  const S = lab(); const v = of(run(S, 40, release(0.05)), 'launch').map(e => e.v); assert.ok(v.every(x => x <= V_MAX + 1.5 + 1e-9) && v[v.length - 1] > 14.5);
});
test('holding towards the middle at the coping jumps across the ramp', () => {
  const S = lab(); run(S, 30, (S, i) => { release(0.05)(S, i); if (S.stats.airs >= 4) i[S.p.side > 0 || S.p.s > 0 ? 'left' : 'right'] = S.p.mode === 'ramp' ? Sim.toLip(S.p) < 0.3 : S.p.flight < 0.8; }, S => S.stats.airs >= 5 && Math.abs(S.p.x) < 1);
  assert.ok(S.p.mode === 'air' && Math.abs(S.p.x) < 1);
});

// ---- Tricks and landings --------------------------------------------------------------------------------
test('every key makes its trick', () => {
  const does = (key, time) => { const S = lab(); fly(S, { y: H + 5, vy: 6 }); return of(run(S, time, (S, i) => { i[key] = true; }, (S, seen) => of(seen, 'trick').length), 'trick').map(e => e.name)[0]; };
  assert.equal(does('up', 1), 'Backflip'); assert.equal(does('down', 1), 'Frontflip'); assert.equal(does('kick', 1), 'Kickflip'); assert.equal(does('spin', 1), '360er'); assert.ok(Sim.GRABS.includes(does('grab', 1)));
});
test('a held key never flips into the ground on its own', () => {
  for (const key of ['up', 'down', 'spin']) { const S = lab(); run(S, 60, (S, i) => { release(0.05)(S, i); i[key] = S.p.mode === 'air' && S.p.flight > 0.1; }); assert.equal(S.stats.bails, 0, key); assert.ok(S.stats.landed > 5, key); }
});
test('landing in the middle of a flip loses the pot and the combo', () => {
  const S = lab(); S.combo = 5; S.score = 1000; const p = fly(S, { x: 0, y: 1.2, vy: -8, pot: 5000 }); p.flipT = Math.PI * 2; p.flipA = 1;
  const seen = run(S, 0.5); assert.equal(of(seen, 'bail')[0].reason, 'Mitten im Salto!'); assert.ok(of(seen, 'bail')[0].lost >= 5000);
  assert.equal(S.combo, 0); assert.equal(S.score, 1000); assert.equal(S.stats.bails, 1);
  const back = run(S, 3); near(of(back, 'up')[0].at, 1.35, 0.2, 'back on the board');
});
test('landing grades: sauber ×1, knapp ×1.5, wacklig ×0.6, hart half', () => {
  const touch = o => { const S = lab(); fly(S, Object.assign({ x: 0, y: 0.5, vy: -6, pot: 1000, tricks: ['Kickflip'], names: { Kickflip: 1 } }, o)); S.p.apex = 0; if (o.fresh) S.p.doneAt = 0; if (o.old) S.clock = 5; const e = of(run(S, 1), 'land')[0]; return [e.grade, e.pts]; };
  assert.deepEqual(touch({ old: true }), ['sauber', 1000]); assert.deepEqual(touch({ fresh: true }), ['knapp', 1500]);
  const S = lab(); S.clock = 5; fly(S, { x: 0, y: 0.05, vy: -6, pot: 1000, tricks: ['Backflip'], names: { Backflip: 1 }, flipT: Math.PI * 2, flipA: Math.PI * 2 * 0.86, apex: 0 }); assert.equal(of(run(S, 0.2), 'land')[0].grade, 'wacklig');
  const T = lab(); T.clock = 5; fly(T, { x: 0, y: 0.5, vy: -15, pot: 1000, apex: 0 }); const hard = of(run(T, 0.3), 'land')[0]; assert.equal(hard.grade, 'hart'); assert.equal(hard.pts, 500);
});
test('each landed trick flight raises the factor by one, up to ×10', () => {
  const S = lab(); const seen = of(run(S, 90, (S, i) => { release(0.05)(S, i); i.kick = S.p.mode === 'air' && S.p.flight > 0.3 && S.p.flight < 0.4; }), 'land').filter(e => e.did);
  assert.deepEqual(seen.slice(0, 12).map(e => e.combo), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10]);
});
test('repeats inside a flight pay more, the same trick next flight pays less', () => {
  const S = lab(); fly(S, { y: H + 6, vy: 8 }); let n = 0;
  const first = of(run(S, 6, (S, i) => { if (S.p.mode === 'air') i.kick = n++ % 4 === 0 && S.p.flight < 1.2; }, S => S.p.mode === 'ramp'), 'trick').map(e => e.pts);
  assert.deepEqual(first.slice(0, 2), [PTS.kick, PTS.kick * 1.5]);
  fly(S, { y: H + 4, vy: 4 }); assert.equal(of(run(S, 1, (S, i) => { i.kick = true; }), 'trick')[0].pts, PTS.kick * 0.6);
});
test('a dive into the transition gives speed, on the flat it slams', () => {
  const S = lab(); fly(S, { x: -6.6, y: H + 4, launchV: 9 }); const wall = run(S, 2, (S, i) => { i.pump = S.clock > 0.1 && S.clock < 0.2; }, S => S.p.mode === 'ramp'); assert.equal(of(wall, 'dive').length, 1); assert.equal(of(wall, 'turbo').length, 1);
  const T = lab(); fly(T, { x: 0, y: H + 4 }); assert.equal(of(run(T, 2, (S, i) => { i.pump = S.clock > 0.1 && S.clock < 0.2; }, S => S.p.mode === 'ramp'), 'slam').length, 1);
});
test('handplant: green throws high, too long throws off', () => {
  const plant = until => { const S = lab(); return run(S, 12, (S, i) => { const p = S.p; i.spin = p.mode === 'plant' ? p.plantT < until : S.stats.airs === 1 && p.mode === 'ramp' && Sim.toLip(p) < 0.2; }, (S, seen) => of(seen, 'catapult').length || of(seen, 'bail').length); };
  assert.equal(of(plant(1.1), 'catapult')[0].green, true); assert.equal(of(plant(0.5), 'catapult')[0].green, false); assert.equal(of(plant(9), 'bail')[0].reason, 'Zu lange gestanden!');
});

// ---- König Granat ----------------------------------------------------------------------------------------
test('without a trick the king shrugs the rider off', () => {
  const S = lab({ level: 1 }); above(S); const seen = run(S, 0.4); assert.equal(of(seen, 'boing').length, 1); assert.equal(of(seen, 'ram').length, 0); assert.equal(S.king.hp, 3); assert.ok(Math.abs(S.p.vx) > 3 && S.p.slip > 0);
});
test('steering at him without tricks never turns into endless bouncing', () => {
  const S = lab({ level: 1 }); let longest = 0;
  const seen = run(S, 90, (S, i) => { release(0.05)(S, i); if (S.p.mode === 'air') { i.left = S.p.x > S.king.x + 0.3; i.right = S.p.x < S.king.x - 0.3; longest = Math.max(longest, S.p.flight); } else if (Sim.toLip(S.p) < 0.2) i[S.p.s > 0 ? 'left' : 'right'] = true; });
  assert.ok(of(seen, 'boing').length > 3); assert.equal(S.king.hp, 3); assert.ok(longest < 5, 'longest flight ' + longest.toFixed(1)); assert.ok(S.stats.airs > 14);
});
test('a finished trick loads one hit, two tricks or a dive count double', () => {
  const ram = o => { const S = lab({ level: 1 }); above(S, o); assert.equal(Sim.armed(S), (o.load || 0) > 0); const e = of(run(S, 0.2), 'ram'); assert.equal(e.length, 1); assert.equal(S.p.load, 0); return e[0].dmg; };
  assert.equal(ram({ load: 1 }), 1); assert.equal(ram({ load: 2 }), 2); assert.equal(ram({ load: 1, dive: true }), 2);
});
test('a running trick hits as well', () => {
  const S = lab({ level: 1 }); above(S, { grabOn: true, grabType: 'Indy', grab: 0.05, counted: false, activeAt: 0 }); assert.equal(of(run(S, 0.2, (S, i) => { i.grab = true; }), 'ram')[0].dmg, 1);
});
test('the hit is spent: the next touch needs a new trick', () => {
  const S = lab({ level: 2 }); above(S, { load: 1 }); run(S, 0.2); above(S, {}); S.p.ramCd = 0; assert.equal(of(run(S, 0.2), 'ram').length, 0);
});
test('every third king wears iron that only double hits break', () => {
  const S = lab({ level: 3 }); assert.equal(S.king.helm, 2);
  above(S, { load: 1 }); assert.equal(of(run(S, 0.2), 'klonk').length, 1); assert.equal(S.king.helm, 2); assert.equal(S.king.hp, S.king.max);
  for (const o of [{ load: 1, dive: true }, { load: 2 }]) { const T = lab({ level: 3 }); above(T, o); assert.equal(of(run(T, 0.2), 'helm')[0].left, 1); assert.equal(T.king.hp, T.king.max); }
});
test('a full meter turns E into the Königssturz with four damage', () => {
  const S = lab({ level: 2 }); fly(S, { x: -5, y: H + 3, vy: 4 }); run(S, 0.2, (S, i) => { i.super = true; }); assert.equal(S.p.superT, 0);
  S.p.meter = 100; fly(S, { x: -5, y: H + 3, vy: 4 }); run(S, 0.02); const seen = run(S, 2, (S, i) => { i.super = true; }, (S, seen) => of(seen, 'sturz').length);
  assert.equal(of(seen, 'super').length, 1); assert.equal(of(seen, 'ram')[0].dmg, 4); assert.equal(S.king.hp, 1); assert.ok(S.p.meter < 30);
});
test('a knockout buys time, eight double seconds and the next king', () => {
  const S = lab({ level: 1, mode: 'run' }); S.king.hp = 1; S.time = 30; above(S, { load: 1 }); const e = of(run(S, 0.2), 'ko')[0];
  assert.equal(e.time, 15); near(S.time, 45, 0.25); near(S.frenzy, 8, 0.25); assert.equal(S.kos, 1); assert.equal(S.items.filter(i => i.kind === 'kern').length, 30);
  const next = run(S, 8.2); assert.equal(of(next, 'enter')[0].level, 2); assert.equal(S.king.max, 5); assert.equal(S.frenzy, 0);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(Sim.kingHp), [3, 5, 7, 9, 12, 14, 16]); assert.deepEqual([1, 5, 10, 30].map(Sim.koTime), [15, 11, 6, 6]);
});
test('seeds: a running trick returns them, ducking avoids them, otherwise they hurt', () => {
  const shoot = (setup, drive) => { const S = lab({ level: 2 }); S.combo = 4; Object.assign(S.king, { x: 4 }); setup(S); const p = S.p; S.shots.push({ x: p.x + 1.6, y: p.y + RIDER_C, vx: -8, vy: 0, t: 0, live: true, back: false }); return { S, seen: run(S, 1.2, drive) }; };
  const air = o => S => fly(S, Object.assign({ x: -5, y: H + 3, vy: 4, pot: 1000 }, o));
  const back = shoot(air(), (S, i) => { i.grab = true; }); assert.equal(of(back.seen, 'reflect').length, 1); assert.equal(of(back.seen, 'ram')[0].how, 'kern'); assert.equal(back.S.combo, 4);
  const plain = shoot(air()); assert.equal(of(plain.seen, 'hurt').length, 1); assert.equal(plain.S.combo, 2);
  const loaded = shoot(air({ load: 1 })); assert.equal(of(loaded.seen, 'hurt').length, 0); assert.equal(of(loaded.seen, 'fizz').length, 1);
  const flat = S => Object.assign(S.p, { mode: 'ramp', s: -1, x: -1, y: 0, u: 1 });
  assert.equal(of(shoot(flat, (S, i) => { i.pump = true; }).seen, 'hurt').length, 0); assert.equal(of(shoot(flat).seen, 'hurt').length, 1);
});
test('the first king keeps his seeds, the second aims them', () => {
  const spits = level => { const S = lab({ level }); S.king.spitT = 4; return of(run(S, 15), 'spit').length; };
  assert.equal(spits(1), 0); assert.ok(spits(2) >= 2);
});
test('a spray can lifts the rider and costs a king in reach two', () => {
  const S = lab({ level: 2 }); fly(S, { x: -2.6, y: H + 2, vy: -4 }); S.items.push({ kind: 'dose', x: -2.6, y: H + 2.6, vx: 0, vy: 0, t: 0, live: true, wave: 0, i: 0 });
  const seen = run(S, 0.05); assert.equal(of(seen, 'dose').length, 1); assert.equal(S.king.hp, 3); assert.ok(S.p.vy > 8);
});

// ---- Clock ---------------------------------------------------------------------------------------------------
test('a full wave adds two seconds', () => {
  const S = lab({ mode: 'run' }); S.wave.n = 0; Sim.spawnWave(S); S.time = 50; for (const it of S.items) { it.x = S.p.x; it.y = S.p.y + RIDER_C; it.t = 1; }
  assert.equal(of(run(S, 0.05), 'wave').length, 1); near(S.time, 52, 0.1);
});
test('the run ends on the ramp after the last flight, a late knockout continues it', () => {
  const S = lab({ mode: 'run' }); S.time = 0.05; fly(S, { x: -6.5, y: H + 3, vy: 5 }); const seen = run(S, 9); assert.equal(of(seen, 'last').length, 1); assert.equal(of(seen, 'end').length, 1); assert.ok(S.ended && S.p.mode === 'ramp');
  const T = lab({ mode: 'run', level: 1 }); T.king.hp = 1; T.time = 0.02; above(T, { load: 1 }); const go = run(T, 1); assert.equal(of(go, 'last').length, 1); assert.equal(of(go, 'ko').length, 1); assert.ok(!T.ending && T.time > 13);
});
test('free riding has no clock', () => { const S = Sim.create({ mode: 'free', seed: 3 }); run(S, 200); assert.ok(!S.ended && S.time === Sim.RUN_TIME); });

// ---- Whole runs ------------------------------------------------------------------------------------------------
const whole = (seed, drive) => { const S = Sim.create({ seed }); const seen = run(S, 600, drive); return { S, seen }; };
const pilot = skill => { const mem = {}; return (S, i) => Sim.pilot(S, i, mem, skill); };
test('the same seed and the same input give the same run', () => {
  const sum = () => { const { S, seen } = whole(5, pilot(0.8)); return JSON.stringify([S.score, S.clock, S.kos, S.stats, seen.length]); };
  assert.equal(sum(), sum());
});
test('standing still neither falls nor beats a king', () => { const { S } = whole(1); assert.equal(S.kos, 0); assert.equal(S.stats.bails, 0); assert.ok(S.score < 20000 && S.clock < 125, `${S.score} in ${S.clock}`); });
test('the pilot topples several kings and still meets the end', () => {
  for (const seed of [1, 2, 3]) { const { S } = whole(seed, pilot(0.8)); assert.ok(S.ended); assert.ok(S.kos >= 4 && S.kos <= 14, 'kings ' + S.kos); assert.ok(S.clock > 120 && S.clock < 320, 'seconds ' + S.clock); assert.ok(S.score > 5e5, 'score ' + S.score); }
});
test('a first-evening player topples the first king within half a minute', () => {
  for (const seed of [1, 2, 3, 4]) {
    let r = seed * 7.13, plan = null, lead = 0.1, was = ''; const rnd = () => { r = Math.sin(r * 127.1 + 3.3) * 43758.5; r -= Math.floor(r); return r; };
    const { S, seen } = whole(seed, (S, i) => {
      const p = S.p, K = S.king;
      if (p.mode === 'ramp') { if (was !== 'ramp') { lead = (rnd() - 0.35) * 0.5; plan = null; } i.pump = p.u * p.s <= 0 || Sim.toLip(p) > lead; if (Sim.toLip(p) < 0.2) i[p.s > 0 ? 'left' : 'right'] = rnd() < 0.7; }
      else if (p.mode === 'air') { plan = plan || { t: p.flight + 0.12 + rnd() * 0.15, k: ['up', 'down', 'kick', 'grab', 'spin'][Math.floor(rnd() * 5)] }; const f = p.flight - plan.t; if (f > 0 && f < 0.3) i[plan.k] = true; if (K && K.state === 'live' && rnd() < 0.6) { i.left = K.x < p.x - 0.4; i.right = K.x > p.x + 0.4; } }
      was = p.mode;
    });
    assert.ok(of(seen, 'ko')[0].at < 35, `seed ${seed}: first knockout at ${of(seen, 'ko')[0].at.toFixed(1)} s`); assert.ok(S.kos >= 2);
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
