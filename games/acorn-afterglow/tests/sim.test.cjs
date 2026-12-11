'use strict';

const assert = require('node:assert/strict');
const THREE = require('../assets/vendor/three.min.js');
const R = require('../src/race.js')(THREE);
const dt = 1 / 120;
const neutral = { axis: 0 };
const track = R.circuit(0);

function solo() {
  const race = R.create(track);
  race.riders.length = 1;
  race.hero.speed = 57;
  return race;
}

{
  const race = solo();
  const r = race.hero;
  r.d = 200;
  for (let i = 0; i < 120; i++) R.step(race, { axis: 0, carve: true }, dt);
  assert(race.charged > 0.29);
  assert.equal(r.boost, 0);
  R.step(race, neutral, dt);
  assert(r.boost > 0 && race.charged === 0 && r.speed > 52);
  r.x = 9.29;
  r.vx = 12;
  const before = r.speed;
  R.step(race, { axis: 1 }, dt);
  assert(r.speed < before && r.vx < 0 && r.boost === 0 && race.events.includes('wall'));
}

{
  const race = R.create(track);
  const r = race.hero;
  r.x = 5.6;
  r.speed = 57;
  R.step(race, neutral, dt);
  assert(race.draft && r.speed > 57);
  r.x = 9;
  R.step(race, neutral, dt);
  assert(!race.draft);
}

{
  const race = solo(),
    r = race.hero;
  function cross(item) {
    r.x = item.x;
    r.d = item.d - 0.1;
    r.vx = 0;
    R.step(race, neutral, dt);
  }
  track.items
    .filter((v) => v.type === 'nut')
    .slice(0, 3)
    .forEach(cross);
  assert.equal(race.total, 3);
  assert.equal(race.nuts, 0);
  assert.equal(race.drive, 4);
  cross(track.items.find((v) => v.type === 'pad'));
  assert(r.boost > 1);
  cross(track.items.find((v) => v.type === 'jump'));
  assert.equal(r.air, R.jumpTime);
  assert.equal(R.altitude(r), 0);
  for (let i = 0; i < 83; i++) R.step(race, neutral, dt);
  assert(R.altitude(r) > 3.7);
  for (let i = 0; i < 84; i++) R.step(race, neutral, dt);
  assert(race.events.includes('land') && !r.air);
}

{
  const race = solo(),
    r = race.hero;
  race.previous = new Array(Math.ceil(track.length / 2) + 1).fill(2);
  r.x = 2;
  R.step(race, neutral, dt);
  assert(race.following && r.speed > 57);
  r.x = 4;
  R.step(race, neutral, dt);
  assert(!race.following);
}

function run(index, steer) {
  const track = R.circuit(index),
    race = R.create(track),
    r = race.hero;
  assert(track.sample(-0.1).p.distanceTo(track.sample(track.length - 0.1).p) < 1e-6);
  assert(track.sample(0).q.angleTo(track.sample(track.length - 0.05).q) < 0.01);
  const input = { axis: 0, carve: false };
  for (let i = 0; i < 120 * 220 && !race.finish; i++) {
    if (steer && i % 12 === 0) {
      const next = track.items.find((item) => item.d > r.d % track.length) || track.items[0];
      const offset = next.x - r.x - r.vx * 0.12;
      input.axis = Math.abs(offset) > 0.82 ? Math.sign(offset) : 0;
      input.carve = Math.abs(track.sample(r.d).turn) > 0.004 && race.charged < 0.95;
    }
    R.step(race, input, dt);
    assert(Number.isFinite(r.speed) && Math.abs(r.x) <= 9.3);
    if (race.previous) assert(Number.isFinite(R.traceX(race, r.d)));
  }
  assert(race.finish > 0);
  assert.equal(race.splits.length, 3);
  assert.equal(race.events.filter((e) => e === 'finish').length, 1);
  const time = race.time;
  R.step(race, neutral, dt);
  assert.equal(race.time, time);
  return race;
}
for (let i = 0; i < 3; i++) {
  const race = run(i, true);
  const coast = run(i, false);
  assert.equal(race.rank, 1);
  assert(race.time < coast.time);
  assert(race.total > coast.total);
  assert(race.events.includes('drive') && race.events.includes('perfect'));
  console.log('PASS', R.courses[i].name, '3 laps,', race.total, 'acorns,', race.time.toFixed(2), 'seconds');
}

// An aerial has room for two rotations and a separate tail whip.
{
  const race = solo(),
    r = race.hero;
  r.air = R.jumpTime;
  for (let i = 0; i < 166; i++) {
    R.step(race, { axis: 0, tail: i === 5, move: i === 1 ? 'flip' : i === 68 ? 'right' : null }, dt);
  }
  assert.equal(race.tricks, 3);
  assert(race.events.includes('triple') && r.boost > 2.5);
  assert(!race.move && !race.airWhip && !race.combo);
  r.air = 0.15;
  R.step(race, { axis: 0, move: 'backflip', tail: true }, dt);
  assert(!race.move && !race.airWhip, 'No partial rotation on touchdown');
}

{
  const race = R.create(track);
  const [a, b] = race.riders;
  race.riders.length = 2;
  a.speed = b.speed = 57;
  a.x = -3;
  b.x = -0.3;
  a.d = b.d = track.items[0].d - 8;
  R.step(race, { axis: 0, tail: true }, dt);
  for (let i = 0; i < 74; i++) R.step(race, neutral, dt);
  assert.equal(race.total, 1, 'A whipping tail reaches an off-line acorn');
  assert.equal(race.events.filter((e) => e === 'sweep').length, 1, 'One impulse per target');
  assert(b.x > 0 && a.x < -3);
  R.step(race, { axis: 0, tail: true }, dt);
  assert(!race.whip, 'No repeat until recharged');
}

function pair() {
  const race = R.create(track);
  race.riders.length = 2;
  const [a, b] = race.riders;
  a.d = b.d = 100;
  a.speed = b.speed = 70;
  a.x = 0;
  b.x = 1.48;
  return race;
}
function momentum(race, key) {
  return race.riders.reduce((sum, b) => sum + b.mass * b[key], 0);
}
function energy(race) {
  return race.riders.reduce((sum, b) => sum + 0.5 * b.mass * (b.speed ** 2 + b.vx ** 2), 0);
}
{
  const race = pair();
  const [a, b] = race.riders;
  a.vx = 9;
  b.vx = -3;
  const before = momentum(race, 'vx'),
    e = energy(race);
  R.contacts(race);
  assert(b.vx > a.vx && b.x - a.x > 1.52 && a.sway < 0 && b.sway > 0);
  assert(Math.abs(momentum(race, 'vx') - before) < 1e-8);
  assert(energy(race) < e);
  const speeds = [a.vx, b.vx];
  R.contacts(race);
  assert.deepEqual([a.vx, b.vx], speeds, 'Separating skaters do not bounce twice');
}

{
  const race = pair();
  const [a, b] = race.riders;
  a.d = track.length - 0.82;
  b.d = 0.95;
  b.x = 0;
  a.speed = 90;
  const before = momentum(race, 'speed');
  R.contacts(race);
  assert(a.speed < 90 && b.speed > 70 && a.pitch < 0 && b.pitch > 0);
  assert(Math.abs(momentum(race, 'speed') - before) < 1e-8);
  assert(a.d > track.length - 1.1 && b.d < 1.2, 'No metre-scale position penalty at the lap seam');
}

{
  const race = pair();
  const [a, b] = race.riders;
  a.air = R.jumpTime / 2;
  a.vx = 10;
  R.contacts(race);
  assert.equal(b.vx, 0, 'Can jump cleanly over another rider');
  a.air = 0;
  a.x = 7.9;
  b.x = 9.27;
  for (let i = 0; i < 8; i++) R.contacts(race);
  assert(b.x <= 9.3 && b.x - a.x > 1.52, 'A pinned skater cannot be pushed through the wall');
}

{
  const race = R.create(track);
  const [, a, b] = race.riders;
  a.d = b.d = 100;
  a.x = -2;
  b.x = -0.6;
  a.vx = 7;
  R.contacts(race);
  assert(b.vx > 0 && a.vx < 7, 'Rivals can make contact with each other');
  assert.equal(race.events.length, 0);
}

// A player-independent spread with genuine duels, reproducible for a given seed.
{
  const race = R.create(track, 42);
  const rivalForms = R.create(track, 43).riders.map((b) => b.form);
  assert.notDeepEqual(
    race.riders.map((b) => b.form),
    rivalForms,
  );
  let duels = 0,
    pack = 0;
  for (let i = 0; i < 120 * 50; i++) {
    const r = race.hero;
    const dx = -r.x - r.vx * 0.12;
    R.step(
      race,
      {
        axis: Math.abs(dx) > 0.82 ? Math.sign(dx) : 0,
        carve: Math.abs(track.sample(r.d).turn) > 0.004 && race.charged < 0.95,
      },
      dt,
    );
    if (i < 600) continue;
    const close = race.riders.slice(1).filter((b) => Math.abs(b.d - r.d) < 35).length;
    if (close === 1) duels++;
    if (close >= 3) pack++;
  }
  const positions = race.riders.slice(1).map((b) => b.d);
  assert(Math.max(...positions) - Math.min(...positions) > 350);
  assert(duels > 120 * 3 && duels > pack);
}
console.log('PASS tail sweep, trick chaining, contact physics and rival separation');
