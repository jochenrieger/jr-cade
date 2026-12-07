#!/usr/bin/env node
/* Acorn Overdrive · Neon Apex – measurements of how a race plays, taken with the pilot. Not a test: it
   prints the numbers that docs/NEXT-LEVEL.md uses as its baseline and as acceptance targets.
   Run: node games/acorn-apex/tests/measure.cjs (about 20 s) */
'use strict';
const Sim = require('../src/sim.js');
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
function race(track, opts, seed, tweak, rivals) {
  const S = Sim.create({ track, seed, rivals });
  const o = Sim.pilotOpts(opts), inp = {}, P = S.player, T = S.track;
  const m = { up: 0, down: 0, lastChange: 0, near: 0, live: 0, t100: -1, over120: 0, over150: 0, ev: {}, rud: 0, brk: 0, tuck: 0, air: 0, lead: 0 };
  for (let i = 0; i < 120 * 400 && !S.ended; i++) {
    Sim.pilot(S, P, inp, o); if (tweak) tweak(inp, S);
    Sim.step(S, inp);
    for (const e of S.events) { if (e.r === 0) { m.ev[e.type] = (m.ev[e.type] || 0) + 1; if (e.type === 'place') { if (e.place < e.was) m.up++; else m.down++; m.lastChange = S.time; } } }
    S.events.length = 0;
    if (S.time > 0 && !P.finished) {
      m.live++;
      if (S.racers.some(R => R !== P && Math.abs(Sim.gap(T, R.s, P.s)) < 15 && Math.abs(R.prog - P.prog) < 20)) m.near++;
      if (m.t100 < 0 && P.v * 3.6 >= 100) m.t100 = S.time;
      if (P.v * 3.6 > 120) m.over120++; if (P.v * 3.6 > 150) m.over150++;
      if (P.rudder) m.rud++; if (inp.brake) m.brk++; if (P.c > 0.5) m.tuck++; if (P.air) m.air++; if (P.place === 1) m.lead++;
    }
  }
  m.time = P.finishTime; m.place = P.place; m.best = P.bestLap; m.stats = P.stats;
  return m;
}
const PROFILES = [['ace', { skill: 1, acorns: true }, null], ['pump only', { skill: 1, rolls: 0, whips: false }, i => { i.boost = false; }], ['hands off', { skill: 1, rolls: 0, whips: false }, i => { i.crouch = false; i.boost = false; }]];
console.log('== race drama, seeds 1-8, all circuits ==');
for (const [label, opts, tw] of PROFILES) {
  const rs = []; for (const c of Sim.CIRCUITS) for (let s = 1; s <= 8; s++) rs.push(race(c.id, opts, s, tw));
  const pct = k => (100 * mean(rs.map(r => r[k] / r.live))).toFixed(0) + '%';
  console.log(label.padEnd(10), 'overtakes made', mean(rs.map(r => r.up)).toFixed(1), 'lost', mean(rs.map(r => r.down)).toFixed(1), '| last place change at', (100 * mean(rs.map(r => r.lastChange / r.time))).toFixed(0) + '% of race', '| rival within 15 m', pct('near'), '| leading', pct('lead'), '| >120 km/h', pct('over120'), '>150', pct('over150'), '| t to 100 km/h', mean(rs.map(r => r.t100)).toFixed(1) + ' s', '| tucked', pct('tuck'), 'air', pct('air'), 'rudder', pct('rud'), 'brake', pct('brk'));
  const e = k => mean(rs.map(r => (r.ev[k] || 0) / (r.time / 60))).toFixed(1);
  console.log('           per minute: pumps', e('pump'), 'pads', e('pad'), 'tricks landed', e('bank'), 'acorns', e('acorn'), 'tows', e('draft'), 'slingshots', e('sling'), 'overdrives', e('overdrive'), 'scrapes', e('scrape'), 'bails', e('bail'));
}
console.log('== pump timing sensitivity, solo, best lap (s) ==');
for (const c of Sim.CIRCUITS) {
  const row = [];
  for (const [name, at] of [['early 0.05', 0.05], ['0.2', 0.2], ['default 0.42', 0.42], ['0.6', 0.6], ['late 0.8', 0.8]]) row.push(name + ': ' + race(c.id, { skill: 1, rolls: 0, whips: false, pumpAt: at }, 3, i => { i.boost = false; }, 0).best.toFixed(2));
  const none = race(c.id, { skill: 1, rolls: 0, whips: false }, 3, i => { i.crouch = false; i.boost = false; }, 0).best.toFixed(2);
  console.log(c.id.padEnd(5), row.join(' | '), '| hands off:', none);
}
console.log('== cost of mistakes on ring, solo pump-only race time ==');
const base = race('ring', { skill: 1, rolls: 0, whips: false }, 3, i => { i.boost = false; }, 0).time;
let done = false; const bail = race('ring', { skill: 1, rolls: 0, whips: false }, 3, (i, S) => { i.boost = false; const R = S.player; if (!done && R.lap === 2 && R.air && R.air.kick && R.vy < 0 && R.y < 0.3) { R.air.phi = 2.6; R.air.L = 0; done = true; } }, 0).time;
let hit = false; const rail = race('ring', { skill: 1, rolls: 0, whips: false }, 3, (i, S) => { i.boost = false; const R = S.player; if (!hit && R.lap === 2 && R.s > 250 && R.s < 300) { i.dir = -1; if (R.railT > 0.4) hit = true; } }, 0).time;
console.log('clean', base.toFixed(2), '| one bail +' + (bail - base).toFixed(2) + ' s | one rail ride +' + (rail - base).toFixed(2) + ' s');
