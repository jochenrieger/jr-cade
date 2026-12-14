#!/usr/bin/env node
/* Acorn Overdrive · Flashpoint – measurements of how a session plays, taken with pilots of fixed skill. Not a
   test: it prints the numbers docs/PHYSICS.md quotes, so they can be checked after every tuning pass.
   Run: node games/acorn-flashpoint/tests/measure.cjs (about 15 s) */
'use strict';
const Sim = require('../src/sim.js');
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const pc = x => (100 * x).toFixed(0) + '%';
const BOTS = {
  'hands off': [{ pump: false, tuck: false, rolls: 0, whips: false }, i => { i.crouch = false; i.boost = false; }],
  'Space held': [{ pump: false, tuck: false, rolls: 0, whips: false }, i => { i.crouch = true; i.boost = false; }],
  'Good only': [{ perfect: 0, good: 1, rolls: 0, whips: false }, i => { i.boost = false; }],
  'Perfect': [{ perfect: 1, good: 0, rolls: 0, whips: false }, i => { i.boost = false; }],
  'Perfect, tricks, acorns': [{ skill: 1, acorns: true }, null],
};
function run(track, bot, seed, rivals, tweak) {
  const S = Sim.create({ track, seed, rivals });
  const o = Sim.pilotOpts(BOTS[bot][0]), inp = {}, P = S.player, tw = tweak || BOTS[bot][1];
  const m = { live: 0, t100: -1, o150: 0, brake: 0, rudder: 0, air: 0, lead: 0, near: 0, tier: [0, 0, 0, 0], lastChange: 0, v: 0 };
  for (let i = 0; i < 120 * 400 && !S.ended; i++) {
    Sim.pilot(S, P, inp, o); if (tw) tw(inp, S);
    Sim.step(S, inp);
    for (const e of S.events) if (e.r === 0 && e.type === 'place') m.lastChange = S.time;
    S.events.length = 0;
    if (S.time > 0 && !P.finished) {
      m.live++; m.v += P.v; m.tier[P.tier]++;
      if (m.t100 < 0 && P.v * 3.6 >= 100) m.t100 = S.time;
      if (P.v * 3.6 > 150) m.o150++; if (inp.brake) m.brake++; if (P.rudder) m.rudder++; if (P.air) m.air++; if (P.place === 1) m.lead++;
      if (S.racers.some(R => R !== P && Math.abs(R.prog - P.prog) < 15)) m.near++;
    }
  }
  for (let i = 0; i < 120 * 40 && S.racers.some(R => !R.finished); i++) { S.ended = false; Sim.step(S, {}); S.events.length = 0; }
  m.time = P.finishTime; m.place = P.place; m.st = P.stats; m.S = S;
  return m;
}
console.log('== circuits ==');
for (const c of Sim.CIRCUITS) {
  const T = Sim.track(c.id);
  console.log(c.id.padEnd(5), T.L.toFixed(0) + ' m x' + T.laps, '| tightest radius', (1 / T.kMax).toFixed(0) + ' m', '| apexes', T.apex.length, '(' + T.apex.filter(a => a.dip).length + ' dips)', '| medals', Sim.medals(c.id).join(' / '));
}
console.log('\n== time attack, one run each ==');
for (const c of Sim.CIRCUITS) for (const b of Object.keys(BOTS)) {
  const m = run(c.id, b, 1, 0);
  console.log(c.id.padEnd(5), b.padEnd(24), m.time.toFixed(2) + ' s', '| average', (3.6 * m.v / m.live).toFixed(0), 'top', (3.6 * m.st.topSpeed).toFixed(0), 'km/h | 100 km/h after', m.t100.toFixed(1) + ' s', '| above 150 km/h', pc(m.o150 / m.live),
    '| tiers', m.tier.map(t => pc(t / m.live)).join(' '), '| brake', pc(m.brake / m.live), 'rudder', pc(m.rudder / m.live), 'air', pc(m.air / m.live), '| scrapes', m.st.scrapes, 'bails', m.st.bails);
}
console.log('\n== races, seeds 1 to 8 ==');
for (const c of Sim.CIRCUITS) for (const b of Object.keys(BOTS)) {
  const rs = []; for (let s = 1; s <= 8; s++) rs.push(run(c.id, b, s));
  const ace = rs.map(r => r.S.racers.find(R => R.ace).finishTime - r.time), last = rs.map(r => Math.max(...r.S.racers.map(R => R.finishTime)) - Math.min(...r.S.racers.map(R => R.finishTime)));
  console.log(c.id.padEnd(5), b.padEnd(24), 'time', mean(rs.map(r => r.time)).toFixed(1) + ' s', '| places', rs.map(r => r.place).join(''), '| Ace finishes', (mean(ace) >= 0 ? '+' : '') + mean(ace).toFixed(1) + ' s', '| field spread', mean(last).toFixed(1) + ' s',
    '| leading', pc(mean(rs.map(r => r.lead / r.live))), '| last place change at', pc(mean(rs.map(r => r.lastChange / r.time))), '| rival within 15 m', pc(mean(rs.map(r => r.near / r.live))));
}
console.log('\n== cost of mistakes on Cape Coral Ring, Perfect pilot, time attack ==');
const base = run('ring', 'Perfect', 3, 0).time;
let done = false; const bail = run('ring', 'Perfect', 3, 0, (i, S) => { i.boost = false; const R = S.player; if (!done && R.lap === 3 && R.air && R.air.kick && R.vy < 0 && R.y < 0.3) { R.air.phi = 2.6; R.air.L = 0; done = true; } }).time;
let hit = false; const rail = run('ring', 'Perfect', 3, 0, (i, S) => { i.boost = false; const R = S.player; if (!hit && R.lap === 2 && R.s > 240 && R.s < 330) { i.dir = -1; if (R.railT > 0.4) hit = true; } }).time;
console.log('clean', base.toFixed(2) + ' s', '| one bail +' + (bail - base).toFixed(2) + ' s', '| one ride along the rail +' + (rail - base).toFixed(2) + ' s');
