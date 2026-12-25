'use strict';
const assert = require('node:assert/strict');
const M = require('../src/sim.js');
const { DT, WALL, H, L, G } = M;
function until(s, predicate, control = () => ({}), limit = 1200) {
  for (let i = 0; i < limit; i++) {
    M.step(s, control(s.p));
    if (predicate(s.p)) return;
  }
  assert.fail('Timed out in ' + s.p.mode);
}
// Rides the rhythm: offset in seconds from the best release, one or two pumps per crossing.
const rhythm = (offset = 0, two = true) => p => {
  const c = p.cue;
  if (!c || (!two && !c.rising)) return { pump: two };
  return { pump: (p.s - offset * p.u - c.ideal) * c.dir < 0 };
};
function launch(s, control = rhythm()) {
  until(s, p => p.mode === 'air', control);
}
function jump(s, control) {
  launch(s);
  const old = s.score;
  until(s, p => p.mode !== 'air', p => {
    assert.equal(s.score, old, 'points must wait for touchdown');
    return control(p);
  });
  return s.events.at(-1);
}

// ---- Pumping --------------------------------------------------------------------------------------
function ride(control, walls = 14) {
  const s = M.create({ mode: 'free' }), grades = {};
  const speeds = [];
  for (let i = 0; i < 120 / DT && speeds.length < walls; i++) {
    M.step(s, control(s.p, s));
    for (const e of s.events) {
      if (e.type === 'launch') speeds.push(e.v);
      if (e.type === 'pump') grades[e.grade] = (grades[e.grade] || 0) + 1;
    }
  }
  return { last: speeds.at(-1), speeds, grades };
}
const idle = ride(() => ({})), easy = ride(() => ({ pump: true }));
const one = ride(rhythm(0, false)), two = ride(rhythm());
assert(Math.abs(idle.last - M.V_MIN) < 0.1, 'hands off still reaches the coping');
assert(easy.last > idle.last + 1 && easy.last < 6.6, 'holding Space is a comfortable middle: ' + easy.last);
assert.deepEqual(Object.keys(easy.grades), ['auto']);
assert(one.last > easy.last + 1, 'one timed pump beats holding: ' + one.last);
assert(two.last > one.last + 1 && two.last === M.V_MAX, 'two timed pumps reach the ceiling');
assert(!two.grades.auto && two.grades.perfekt > 20);
assert(two.speeds.findIndex(v => v === M.V_MAX) >= 2, 'the ceiling takes several walls');
assert(ride(rhythm(-0.35, false)).last < one.last && ride(rhythm(0.2, false)).last < one.last, 'timing matters both ways');
assert(ride((p, s) => ({ pump: s.clock % 0.36 < 0.18 })).last < easy.last, 'mashing loses to holding');
{ // The strip is shorter at speed, and legs work only in the curve.
  const width = v => { const u = Math.hypot(v, Math.sqrt(2 * G * H)), c = M.planPump(M.FLAT, u); return Math.abs(c.to - c.from) / u; };
  assert(width(5) > 1.6 * width(9.5));
  const s = M.create(); let early = 0, gained = 0;
  until(s, p => p.mode === 'air', p => { early += s.events.filter(e => e.type === 'early').length; gained = Math.max(gained, p.gained); return { pump: p.region === 'flat' && p.s < 0 }; });
  assert(early === 1 && gained === 0, 'standing up in the flat pays nothing');
}

// Reproduce both old transfer inputs, including steering towards the other wall at the lip.
for (const steer of ['left', 'right']) {
  const s = M.create({ mode: 'free' });
  let side = -1, crossed = false, flights = 0;
  for (let i = 0; i < 180 / DT; i++) {
    const p = s.p, air = p.mode === 'air';
    M.step(s, { [steer]: true, ...rhythm()(p), spin: air && p.flight < 0.2 });
    if (p.mode === 'ramp' && Math.abs(p.x) < 0.1) crossed = true;
    if (p.mode === 'air') {
      if (!air) {
        assert(crossed);
        crossed = false;
        side *= -1;
        flights++;
      }
      assert.equal(p.x, side * WALL);
      assert.equal(p.s, side * L);
      assert(p.vx === 0);
      assert(Math.abs(p.y - (H + p.launchV * p.flight - G * p.flight ** 2 / 2)) < 1e-8);
      assert(p.y >= H && p.y <= H + M.V_MAX ** 2 / (2 * G));
      assert(p.launchV <= M.V_MAX);
    } else if (air) {
      assert.equal(p.x, side * WALL);
      assert.equal(p.y, H);
      assert(p.u * side < 0);
    }
  }
  assert(flights > 40);
  assert.equal(s.time, 90);
}
const kick = p => ({ kick: p.flight < 0.2 });
const mix = p => ({ ...kick(p), spin: p.flight < 0.25, grab: p.flight > 0.5 && p.flight < 0.95 });
const single = jump(M.create(), kick), triple = jump(M.create(), mix);
assert.equal(single.mix, 1);
assert.deepEqual(triple.names, ['Kickflip', '360er', 'Indy']);
assert(triple.pts > 2 * (200 + 300 + 150));
assert.equal(jump(M.create(), p => ({ left: p.flight < 0.3, right: p.flight > 0.4 && p.flight < 0.9 })).mix, 1);
assert.equal(jump(M.create(), p => ({ up: true })).names[0], 'Backflip');
assert.equal(jump(M.create(), p => ({ down: true })).names[0], 'Frontflip');
assert.equal(jump(M.create(), p => ({ right: p.flight < 0.45 })).names[0], 'Tailgrab');
assert.equal(jump(M.create(), p => ({ left: p.flight < 0.45 })).names[0], 'Method');
const tall = M.create();
for (let i = 0; i < 3; i++) jump(tall, kick);
const mc = jump(tall, p => ({ up: p.flight > 0.05 && p.flight < 0.4, spin: p.flight > 0.12 && p.flight < 0.4 }));
assert.deepEqual([mc.names, mc.grade], [['McTwist'], 'sauber']);
{ // An easy air is too short for it.
  const s = M.create();
  launch(s, () => ({ pump: true }));
  until(s, p => p.mode !== 'air', p => ({ up: p.flight > 0.12, spin: p.flight > 0.12 }));
  assert.equal(s.p.mode, 'bail');
}
assert.deepEqual(jump(M.create(), p => ({ grab: p.flight < 0.5, left: p.flight > 0.1 && p.flight < 0.5 })).names, ['Airwalk']);
assert.deepEqual(jump(M.create(), p => ({ right: p.flight < 0.5, grab: p.flight > 0.1 && p.flight < 0.5 })).names, ['Rocket Air']);

// ---- On the coping ----------------------------------------------------------------------------------
/** Rides to the first wall, optionally through an air, then hands the controls over. */
function coping(control, fromAir = false) {
  const s = M.create({ mode: 'free' }), seen = [];
  let on = false;
  for (let i = 0; i < 1200; i++) {
    const p = s.p, near = fromAir ? p.mode === 'air' && M.airLeft(s) < 0.1 : M.toLip(p) < 0.1;
    on = on || near;
    M.step(s, on ? control(p, s) : { pump: true, kick: fromAir && p.mode === 'air' });
    seen.push(...s.events);
    assert(p.z >= M.LANE.from && p.z <= M.LANE.to);
    if (['grind', 'stall'].includes(p.mode)) assert(p.x === WALL && p.y === H && p.vx === 0);
    if (seen.some(e => e.type === 'land' || e.type === 'bail')) break;
  }
  return { s, land: seen.find(e => e.type === 'land'), exit: seen.find(e => e.type === 'exit'), lock: seen.find(e => e.type === 'grind') };
}
const until68 = p => p.mode !== 'grind' || p.grindK < 0.75;
const green = coping(p => ({ grind: until68(p) }));
assert.deepEqual([green.lock.grade, green.exit.grade, green.land.grade], ['perfekt', 'perfekt', 'sauber']);
assert.deepEqual(green.land.names, ['50-50']);
assert(green.s.stats.bestGrind > 1.2);
const short = coping(p => ({ grind: p.mode !== 'grind' || p.grindT < 0.3 }));
assert(short.land.grade === 'sauber' && short.land.pts < green.land.pts);
const forever = coping(() => ({ grind: true }));
assert.deepEqual([forever.exit.grade, forever.land.grade], ['leer', 'sauber'], 'holding the first grind too long is harmless');
for (const [key, name] of [['up', '5-0'], ['down', 'Smith'], ['left', 'Boardslide'], ['right', 'Nosegrind']]) {
  const g = coping(p => ({ grind: until68(p), [key]: true }));
  assert.deepEqual([g.land.names, g.land.grade], [[name], 'sauber']);
  assert(g.land.pts > green.land.pts - 60, name + ' pays');
  assert.equal(coping(() => ({ grind: true, [key]: true })).land.grade, 'wacklig');
}
const tap = p => ({ grind: p.mode === 'ramp' ? M.toLip(p) > 0.05 : p.mode === 'air' && p.vy < 0 && M.airLeft({ p }) > 0.05 });
assert.deepEqual(coping(tap).land.names, ['Rock to Fakie']);
const drop = coping(tap, true);
assert(drop.land.names.includes('Disaster') && drop.land.mix === 2);
const chain = coping((p, s) => ({ grind: p.mode === 'air' ? M.airLeft(s) < 0.1 || !p.pops && p.vy < 0 : until68(p) && !(p.pops && p.grindT > 9),
  down: p.pops > 0 && p.mode === 'grind', pump: p.mode === 'grind' && p.grindT > 0.4 && !p.pops, spin: p.mode === 'air' && p.pops === 1 && p.flight < 0.1 }), true);
assert.equal(chain.land.grade, 'sauber');
assert.equal(chain.land.grindM, Math.abs(chain.land.z - chain.s.p.fromZ), 'only the grind after the hop counts');
assert(chain.land.mix === 3 && chain.land.names.includes('360er') && chain.land.names.includes('Smith'), 'air, grind, spin out, grind again: ' + chain.land.names);
const arrowFirst = coping((p, s) => ({ down: true, grind: p.mode === 'grind' ? until68(p) : M.airLeft(s) < 0.04 }), true);
assert.deepEqual([arrowFirst.land.names, arrowFirst.land.grade], [['Kickflip', 'Smith'], 'sauber'], 'arrow just before the grind key starts no flip');
{ // Grinding alone never beats a mixed line.
  const line = M.create({ mode: 'free' });
  assert(jump(line, mix).pts > 2 * green.land.pts);
}

const line = M.create({ mode: 'free' });
for (let i = 0; i < 14; i++) jump(line, mix);
assert.equal(line.rank, 2, 'identical combos cannot unlock Pro');
assert.equal(line.progress, 1);
assert.equal(line.combo, 14);
assert.equal(line.mult, 2, 'only the first repeat still raises the multiplier');
assert.equal(jump(line, () => ({ grab: true })).grade, 'wacklig');
assert.equal(line.combo, 0);
assert.equal(line.progress, 0);
jump(line, kick);
jump(line, () => ({}));
assert.equal(line.combo, 0);
jump(line, kick);
const banked = line.score;
const bail = jump(line, p => ({ ...kick(p), up: M.airLeft(line) < 0.24 }));
assert.equal(bail.type, 'bail');
assert.equal(line.score, banked);
assert.equal(line.combo, 0);
assert.equal(line.rank, 2);
until(line, p => p.mode === 'ramp');
assert.equal(jump(line, mix).grade, 'sauber');

for (const hold of [0.45, 0.9, 2]) {
  const s = M.create();
  s.spot.side = 0;
  until(s, p => p.mode === 'plant', p => ({ spin: M.toLip(p) < 0.15 }));
  until(s, p => p.mode !== 'plant', p => ({ spin: p.plantT < hold }));
  assert.equal(s.p.mode, hold > 1.35 ? 'bail' : 'ramp');
  assert.equal(s.p.x, WALL);
  assert(s.p.u < 0);
  assert.equal(s.score, hold > 1.35 ? 0 : hold > 0.8 ? 900 : 300);
}
// ---- Along the coping ---------------------------------------------------------------------------------
{
  const span = control => {
    const s = M.create({ mode: 'free' }); let lo = 9, hi = -9;
    for (let i = 0; i < 40 / DT; i++) {
      const { x, z, mode } = s.p;
      M.step(s, { pump: true, ...control(s) });
      assert(s.p.z >= M.LANE.from && s.p.z <= M.LANE.to && Math.abs(s.p.z - z) < 6 * DT, 'no jumps along the ramp');
      if (mode === 'air' && s.p.mode === 'air') assert.equal(s.p.x, x);
      lo = Math.min(lo, s.p.z); hi = Math.max(hi, s.p.z);
    }
    return [lo, hi];
  };
  const [lo, hi] = span(() => ({}));
  assert(hi - lo > 5, 'the drift alone uses most of the ramp');
  assert(span(() => ({ up: true }))[0] < -3.4 && span(() => ({ down: true }))[1] > 2.9);
  // Carving sets the direction of a grind, and an arrow held for carving does not pick the trick.
  for (const [key, sign] of [['up', -1], ['down', 1]]) {
    const s = M.create({ mode: 'free' });
    s.p.z = sign < 0 ? -0.3 : -2;
    until(s, p => p.mode === 'grind', p => ({ pump: true, [key]: M.toLip(p) < 0.5, grind: M.toLip(p) < 0.1 }));
    const z = s.p.z;
    until(s, p => p.grindT > 0.4, () => ({ [key]: true, grind: true }));
    assert.equal(s.p.move, '50-50');
    assert((s.p.z - z) * sign > 0.8, key + ' leads the grind');
  }
}

// ---- What a landing pays --------------------------------------------------------------------------------
{
  const ride = (n, tricks) => { const s = M.create({ mode: 'free' }), out = []; for (let i = 0; i < n; i++) { s.spot.side = 0; out.push(jump(s, tricks(i, s))); } return { s, out }; };
  const spin = p => ({ spin: p.flight < 0.2 });
  const same = ride(10, () => kick), swap = ride(10, i => i % 2 ? spin : kick);
  assert(swap.s.score > 4 * same.s.score, 'changing tricks beats repeating one');
  assert.deepEqual(same.out.slice(0, 4).map(e => e.repeat), [0, 1, 2, 3]);
  assert(same.s.mult === 2 && same.s.combo === 10 && swap.s.mult === 10);
  const s = swap.s;
  assert.equal(jump(s, () => ({ grab: true })).grade, 'wacklig');
  assert.deepEqual([s.mult, s.combo], [5, 0], 'a wobble halves the multiplier');
  jump(s, () => ({}));
  assert.equal(s.mult, 0, 'an empty air ends the line');
  // The crowd's board
  const near = M.create({ mode: 'free' }), far = M.create({ mode: 'free' });
  launch(near); launch(far);
  for (const t of [near, far]) { t.spot = { side: t.p.side, z: t.p.z + (t === near ? 0.6 : 3), n: 0 }; t.p.vz = 0; }
  const land = t => { until(t, p => p.mode !== 'air', kick); return t.events.at(-1); };
  const a = land(near), b = land(far);
  assert(a.spot && !b.spot && Math.abs(a.pts - b.pts * M.SPOT.pays) <= 1);
  assert(near.spot.n === 1 && near.spot.side === -near.p.side && far.spot.n === 0);
  // Height counts: the same tricks are worth more in a taller air.
  const pay = apex => { const t = M.create(); launch(t); t.spot.side = 0; t.p.pot = 500; t.p.tricks = ['Kickflip']; t.p.names = { Kickflip: 1 }; t.p.apex = apex; return M.payout(t, true); };
  assert(pay(4) > 1.6 * pay(1.8));
}

const end = M.create();
launch(end);
end.time = 0.2; end.clock = 89.8;
until(end, () => end.ended, kick);
assert(end.score > 0 && end.clock > 90 && end.clock < 92);
function run(skill) {
  const s = M.create(), keys = {};
  until(s, () => s.ended, () => { M.pilot(s, keys, skill); return keys; }, 12000);
  return s;
}
const expert = run(1);
assert.equal(expert.rank, M.RANKS.length - 1);
assert.equal(expert.stats.bails, 0);
assert(expert.score > run(0).score);
assert.deepEqual(expert, run(1));
console.log('PASS vertical arcs, pumping, trick timing, variety, series, ranks, handplants, falls, clock and replay');
