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
