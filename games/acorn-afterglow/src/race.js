// Fixed-step racing on the banked ribbon. Distances are in metres.
function AfterglowRace(T) {
  'use strict';
  const courses = [
    {
      name: 'Sunset Bay',
      level: 'Easy',
      song: 'Pacific Drive',
      bpm: 132,
      hue: 0,
      points: [
        [0, 0, 0],
        [0, 2, -140],
        [85, 14, -255],
        [265, 6, -275],
        [395, 0, -160],
        [360, 18, 0],
        [450, 39, 165],
        [415, 21, 305],
        [245, 3, 390],
        [115, 22, 335],
        [5, 18, 310],
        [-95, 4, 210],
        [-45, 0, 100],
      ],
    },
    {
      name: 'Ion Heights',
      level: 'Sport',
      song: 'Electric Blue',
      bpm: 144,
      hue: 1,
      points: [
        [0, 0, 0],
        [0, 0, -120],
        [-95, 19, -245],
        [-30, 38, -385],
        [205, 22, -385],
        [305, 5, -262],
        [245, 0, -125],
        [335, 16, -25],
        [520, 27, -75],
        [628, 9, 47],
        [560, 0, 196],
        [365, 26, 220],
        [222, 41, 147],
        [175, 19, 267],
        [35, 0, 322],
        [-89, 10, 218],
        [-35, 3, 98],
      ],
    },
    {
      name: 'Solar Circuit',
      level: 'Pro',
      song: 'Redline 2088',
      bpm: 156,
      hue: 2,
      points: [
        [0, 0, 0],
        [0, 0, -120],
        [100, 21, -225],
        [240, 38, -155],
        [373, 16, -244],
        [303, 0, -383],
        [84, 7, -461],
        [-165, 35, -395],
        [-227, 8, -209],
        [-177, 0, -40],
        [-306, 22, 80],
        [-438, 34, 10],
        [-515, 0, 147],
        [-326, 0, 341],
        [-92, 18, 275],
        [50, 32, 325],
        [188, 4, 240],
        [89, 4, 120],
      ],
    },
  ];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const wrap = (x, n) => ((x % n) + n) % n;
  const V = T.Vector3,
    up = new V(0, 1, 0),
    laps = 3,
    edge = 9.3;

  function circuit(index) {
    const curve = new T.CatmullRomCurve3(
      courses[index].points.map((p) => new V(...p)),
      true,
    );
    curve.arcLengthDivisions = 3600;
    const length = curve.getLength(),
      count = Math.ceil(length / 1.6);
    const at = (d) => curve.getPointAt(wrap(d / length, 1));
    const forward = (d) =>
      at(d + 1)
        .sub(at(d - 1))
        .normalize();
    const frames = Array.from({ length: count }, (_, i) => {
      const d = (i * length) / count,
        dir = forward(d);
      const side = dir.clone().cross(up).normalize();
      const turn =
        forward(d + 12)
          .sub(forward(d - 12))
          .dot(side) / 24;
      const bank = clamp(turn * 35, -0.64, 0.64);
      side.applyAxisAngle(dir, bank);
      const normal = side.clone().cross(dir);
      const q = new T.Quaternion().setFromRotationMatrix(
        new T.Matrix4().makeBasis(side, normal, dir.clone().negate()),
      );
      return { p: at(d), q, turn, bank, slope: dir.y };
    });
    function sample(d, x = 0, h = 0) {
      const f = (wrap(d, length) / length) * count,
        i = Math.floor(f),
        t = f - i;
      const a = frames[i],
        b = frames[(i + 1) % count];
      const q = a.q.clone().slerp(b.q, t);
      const p = new V(x, h, 0).applyQuaternion(q).add(a.p.clone().lerp(b.p, t));
      return { p, q, turn: a.turn + (b.turn - a.turn) * t, bank: a.bank + (b.bank - a.bank) * t, slope: a.slope };
    }
    const items = [];
    // Pairs of acorns lead to alternating lines of launch and speed pads.
    const sections = 6 + index;
    for (let i = 0; i < sections; i++) {
      const d = length / sections;
      const lane = [0, -5, 5, -4, 4, 0, 5, -5][i];
      const other = [5, 0, -5, 4, 0, -5, -5, 0][i];
      for (const [k, x, type] of [
        [0.23, lane, 'nut'],
        [0.36, lane, 'nut'],
        [0.66, other, i % 2 ? 'jump' : 'pad'],
        [0.91, other, 'nut'],
      ]) {
        items.push({ d: (i + k) * d, x, type });
      }
    }
    return { sample, frames, length, items, index, info: courses[index] };
  }
  function create(track, seed = 1) {
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const riders = profiles.map((profile, i) => ({
      id: i,
      profile,
      name: profile?.name || 'Juno',
      mass: profile?.mass || 1,
      phase: random() * Math.PI * 2,
      form: (random() - 0.5) * 4.5,
      wall: 0,
      attack: 0,
      recovery: 0,
      sway: 0,
      pitch: 0,
      roll: 0,
      nod: 0,
      d: i ? [0, 30, 24, 17, 11, 5][i] : 0,
      x: [0, -2.8, 3.8, 0, -5.6, 5.6][i],
      speed: 0,
      vx: 0,
      boost: 0,
      air: 0,
      tilt: 0,
      bump: 0,
    }));
    return {
      track,
      riders,
      whip: 0,
      cooldown: 0,
      swept: new Set(),
      airWhip: false,
      move: null,
      combo: 0,
      tricks: 0,
      hero: riders[0],
      time: 0,
      splits: [],
      finish: 0,
      rank: 6,
      nuts: 0,
      total: 0,
      charged: 0,
      carving: false,
      drive: 0,
      draft: false,
      peak: 0,
      events: [],
      taken: new Set(),
      trace: [0],
      previous: null,
      following: false,
    };
  }
  const jumpTime = 1.38;
  const altitude = (r) => (15 * r.air * (jumpTime - r.air)) / (jumpTime * jumpTime);
  // One sample every two metres. Each lap paints the racing line for the next.
  const interval = 2;
  function traceX(s, d) {
    const u = wrap(d, s.track.length) / interval,
      i = Math.floor(u);
    return s.previous[i] + (s.previous[i + 1] - s.previous[i]) * (u - i);
  }
  // Race pace is independent of Juno. Each skater reads a different distance
  // ahead, has a preferred line and spends energy on different parts of a lap.
  const profiles = [
    null,
    {
      name: 'Mica',
      difficulty: 4.35,
      pace: 80,
      launch: 1.07,
      corner: 3,
      apex: 4.7,
      look: 28,
      pads: 0.32,
      agility: 5.7,
      mass: 1.02,
      kick: 2,
    },
    {
      name: 'Dash',
      difficulty: 5.45,
      pace: 84,
      launch: 1.52,
      corner: -11,
      apex: 2,
      look: 15,
      pads: 0.93,
      agility: 4.4,
      mass: 1.16,
      kick: 3,
    },
    {
      name: 'Nova',
      difficulty: 4.7,
      pace: 70,
      launch: 1.33,
      corner: 1,
      apex: 3,
      look: 47,
      pads: 0.98,
      agility: 6.7,
      mass: 0.83,
      kick: 5,
    },
    {
      name: 'Pip',
      difficulty: 4.45,
      pace: 65,
      launch: 1.04,
      corner: -2,
      apex: 1.4,
      look: 34,
      pads: 0.6,
      agility: 3.9,
      mass: 1.27,
      kick: 8,
    },
    {
      name: 'Lux',
      difficulty: 3.8,
      pace: 59,
      launch: 1.76,
      corner: -4,
      apex: 5.2,
      look: 20,
      pads: 0.74,
      agility: 5.2,
      mass: 0.9,
      kick: 10,
    },
  ];
  const gap = (a, b, length) => {
    const delta = b.d - a.d;
    return Math.abs(delta) < length / 2 ? delta : delta - Math.round(delta / length) * length;
  };
  function roadAt(track, d) {
    return track.frames[Math.floor((wrap(d, track.length) * track.frames.length) / track.length)];
  }
  function advanceRival(s, b, dt) {
    const { track, riders } = s,
      p = b.profile;
    const here = roadAt(track, b.d),
      bend = roadAt(track, b.d + p.look);
    const turn = clamp(bend.turn * 88, -1, 1);
    const lap = b.d / track.length;
    const beat = lap * 2 * Math.PI + b.phase;
    let line = p.apex * turn + 1.9 * Math.sin(beat * 2.7) + 0.9 * Math.sin(beat * 6);
    // Commit to pads early. A late move across the width of the road costs time.
    for (const item of track.items) {
      if (item.type === 'nut') continue;
      const ahead = wrap(item.d - b.d, track.length);
      if (ahead < 105) line += (item.x - line) * p.pads * clamp((105 - ahead) / 50, 0, 1);
    }
    let nearest = 30,
      leader = null;
    for (const other of riders) {
      const d = gap(b, other, track.length);
      if (d > 0 && d < nearest && Math.abs(other.x - b.x) < 2.65) {
        nearest = d;
        leader = other;
      }
    }
    let draft = 0;
    if (leader && !b.air && !leader.air) {
      if (nearest > 9 && b.speed < leader.speed + 3) {
        line += (leader.x - line) * 0.64;
        draft = 4;
      } else {
        const side = Math.abs(leader.x) > 5 ? -Math.sign(leader.x) : Math.sign(b.x - leader.x) || 1;
        line += (leader.x + side * 2.8 - line) * clamp((30 - nearest) / 17, 0, 1);
      }
    }
    // A skater can answer an overtake with a short sprint, then has to recover.
    b.attack = Math.max(0, b.attack - dt);
    b.recovery = Math.max(0, b.recovery - dt);
    if (!b.recovery && leader && nearest < 7 && leader.speed > b.speed + 1 && s.time > 2) {
      b.attack = 2.7;
      b.recovery = 8 + b.id;
    }
    const sprint = Math.max(0, Math.sin(beat * 3.2)) ** 4;
    const pace =
      p.pace +
      track.index * p.difficulty +
      b.form +
      p.corner * Math.abs(turn) +
      3.1 * Math.sin(beat * 1.58) +
      p.kick * sprint +
      draft +
      (b.boost ? 12 : 0) +
      (b.attack ? 11 : 0);
    b.speed += dt * ((pace - b.speed) * p.launch - here.slope * 22);
    const velocity = clamp((clamp(line, -7.7, 7.7) - b.x) * p.agility, -16, 16);
    b.vx += (velocity - b.vx) * (1 - Math.exp(-dt * (b.air ? 2 : p.agility)));
    b.tilt += (clamp(b.vx * 0.052 + turn * 0.42, -1, 1) - b.tilt) * dt * 6;
    b.x += b.vx * dt;
    b.d += (b.speed * dt) / (1 - clamp(b.x * here.turn, -0.12, 0.12));
  }
  function rails(s, r) {
    if (Math.abs(r.x) <= edge) return;
    const side = Math.sign(r.x),
      impact = r.vx * side;
    r.x = side * edge;
    if (impact <= 0) return;
    r.vx = -side * impact * 0.42;
    if (impact > 1.3 && !r.wall) {
      r.speed *= 1 - clamp(0.036 + impact * 0.019, 0, 0.4);
      r.sway -= side * Math.min(6, impact * 0.46);
      r.wall = 0.38;
      if (impact > 6) r.boost = 0;
      if (r === s.hero) {
        s.charged = 0;
        s.events.push('wall');
      }
    }
  }
  // Solve the oval footprints of all fifteen pairs in road coordinates.
  // Project overlaps separately from velocity so resting contact adds no energy.
  function contacts(s) {
    const { riders, track } = s;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < riders.length; i++) {
        const a = riders[i];
        for (let j = i + 1; j < riders.length; j++) {
          const b = riders[j],
            dz = gap(a, b, track.length),
            dx = b.x - a.x;
          if (Math.abs(dz) > 2.3 || Math.abs(dx) > 1.65) continue;
          const dh = Math.abs(altitude(a) - altitude(b));
          if (dh >= 1.95) continue;
          const along = 1 - clamp((a.x + b.x) * 0.5 * roadAt(track, a.d).turn, -0.12, 0.12);
          const z = dz * along;
          const distance = Math.hypot(dx / 1.53, z / 1.93);
          const radius = Math.sqrt(1 - (dh / 1.95) ** 2);
          if (distance >= radius) continue;
          const gx = dx / 1.53 ** 2,
            gz = z / 1.93 ** 2,
            len = Math.hypot(gx, gz);
          const nx = len ? gx / len : 1,
            nz = len ? gz / len : 0;
          const ia = 1 / a.mass,
            ib = 1 / b.mass,
            invSum = ia + ib;
          const depth = (radius - distance) * (len ? distance / len : 1.53);
          const correction = Math.min(0.32, Math.max(0, depth - 0.001) * 0.92) / invSum;
          a.x -= nx * correction * ia;
          b.x += nx * correction * ib;
          a.d -= (nz * correction * ia) / along;
          b.d += (nz * correction * ib) / along;
          const vx = b.vx - a.vx,
            vz = b.speed - a.speed;
          const approach = -(vx * nx + vz * nz);
          if (approach <= 0) continue;
          // Low restitution on glancing contacts, a stronger kick on a fast check.
          const bounce = 0.04 + 0.24 * clamp((approach - 1) / 11, 0, 1);
          const normal = ((1 + bounce) * approach) / invSum;
          const friction = clamp((vx * nz - vz * nx) / invSum, -0.15 * normal, 0.15 * normal);
          const jx = normal * nx - friction * nz,
            jz = normal * nz + friction * nx;
          a.vx -= jx * ia;
          b.vx += jx * ib;
          a.speed -= jz * ia;
          b.speed += jz * ib;
          a.sway -= jx * ia * 0.61;
          b.sway += jx * ib * 0.61;
          a.pitch -= jz * ia * 0.36;
          b.pitch += jz * ib * 0.36;
          if (i === 0 && approach > 1.1 && !a.bump) {
            s.events.push(approach > 8 ? 'hit' : 'tap');
            a.bump = 0.19;
          }
        }
      }
      for (const r of riders) rails(s, r);
    }
  }

  const whipTime = 0.52,
    moveTime = 0.49;
  function tricks(s, input, dt) {
    const r = s.hero;
    s.cooldown = Math.max(0, s.cooldown - dt);
    s.whip = Math.max(0, s.whip - dt);
    if (input.tail && (r.air ? !s.airWhip && r.air > 0.33 : !s.cooldown)) {
      s.whip = whipTime;
      s.swept.clear();
      if (r.air) s.airWhip = true;
      else s.cooldown = 2.2;
      s.events.push('whip');
    }
    if (s.whip > 0.08 && s.whip < 0.44) {
      for (const b of s.riders.slice(1)) {
        const d = gap(r, b, s.track.length),
          dx = b.x - r.x;
        if (s.swept.has(b) || Math.hypot(d, dx) > 3.55 || Math.abs(altitude(r) - altitude(b)) > 1.5) continue;
        // Juno braces on her wheels and takes part of the recoil.
        const impulse = (Math.sign(dx) || 1) * 10;
        b.vx += impulse / b.mass;
        r.vx -= impulse * 0.29;
        b.sway += impulse * 0.48;
        r.sway -= impulse * 0.18;
        s.swept.add(b);
        s.events.push('sweep');
      }
    }
    if (!r.air) return;
    if (s.move) {
      s.move.left -= dt;
      if (s.move.left <= 0) {
        s.combo++;
        s.move = null;
      }
    }
    if (input.move && !s.move && r.air > moveTime + 0.025 && s.combo < 2) {
      s.move = { kind: input.move, left: moveTime };
      s.events.push(input.move);
    }
  }
  function step(s, input, dt) {
    if (s.finish) return;
    const { track, hero: r, riders } = s;
    const { length } = track;
    const a = track.sample(r.d),
      prev = r.d;
    s.time += dt;
    const event = (name) => s.events.push(name);
    for (const b of riders) {
      b.before = b.d;
      b.wall = Math.max(0, b.wall - dt);
      b.bump = Math.max(0, b.bump - dt);
      b.boost = Math.max(0, b.boost - dt);
    }
    tricks(s, input, dt);
    const steer = input.axis,
      curve = clamp(a.turn * 95, -1, 1);
    const carve = !!input.carve && !r.air && r.speed > 22;
    const grip = steer * curve;
    s.draft = riders
      .slice(1)
      .some(
        (b) => gap(r, b, length) > 0 && gap(r, b, length) < 22 && Math.abs(b.x - r.x) < 2.4 && !r.air && !b.air,
      );
    s.drive = Math.max(0, s.drive - dt);

    if (carve) {
      s.charged = Math.min(1, s.charged + dt * (0.08 + Math.abs(curve) * 0.68 + Math.max(0, grip) * 0.55));
    } else if (s.carving) {
      if (s.charged >= 0.29) {
        r.boost = Math.max(r.boost, 0.45 + 1.6 * s.charged);
        r.speed = Math.max(r.speed, Math.min(102, r.speed + 9 * s.charged));
        event(s.charged >= 0.92 ? 'perfect' : 'release');
      }
      s.charged = 0;
    }
    s.carving = carve;
    s.following = !!s.previous && !r.air && Math.abs(r.x - traceX(s, r.d)) < 1.25;
    const target =
      (s.drive ? 100 : r.boost ? 84 : 57) +
      (s.draft ? 6 : 0) +
      (s.following ? 5 : 0) -
      (carve ? 5 : 0) -
      (input.brake ? 34 : 0);
    r.speed += dt * ((target - r.speed) * (target > r.speed ? 1.45 : input.brake ? 3 : 0.82) - a.slope * 22);
    // The track guides heading. Lateral momentum, slope and outward drift remain live.
    const drift = curve * (r.speed / 57) ** 2 * (carve ? 3.5 : 7.8);
    const lateral = steer * (carve ? 21 : 17) - drift;
    r.vx += (lateral - r.vx) * (1 - Math.exp(-dt * (r.air ? 2.3 : carve ? 4.6 : 7)));
    r.x += r.vx * dt;
    r.tilt += (clamp(steer * 0.74 + curve * 0.34, -1, 1) - r.tilt) * dt * 7;
    r.d += (r.speed * dt) / (1 - clamp(r.x * a.turn, -0.12, 0.12));
    for (let i = 1; i < riders.length; i++) advanceRival(s, riders[i], dt);
    contacts(s);
    for (const b of riders) {
      b.speed = clamp(b.speed, 0, 120);
      b.sway += (-105 * b.roll - 15 * b.sway) * dt;
      b.pitch += (-120 * b.nod - 16 * b.pitch) * dt;
      b.roll = clamp(b.roll + b.sway * dt, -0.34, 0.34);
      b.nod = clamp(b.nod + b.pitch * dt, -0.26, 0.26);
      if (!b.air) continue;
      b.air = Math.max(0, b.air - dt);
      if (b.air) continue;
      if (b !== r) {
        b.boost = Math.max(b.boost, 0.9);
        continue;
      }
      const moves = s.combo + Number(s.airWhip);
      s.tricks += moves;
      r.boost = Math.max(r.boost, 0.9 + moves * 0.55);
      r.speed = Math.min(120, r.speed + 5 * moves);
      event(['land', 'trick', 'double', 'triple'][moves]);
      s.combo = 0;
      s.move = null;
      s.airWhip = false;
    }
    for (const bot of riders.slice(1)) {
      for (const item of track.items) {
        if (item.type === 'nut') continue;
        const d = Math.floor(bot.before / length) * length + item.d;
        if (bot.before >= d || bot.d < d || Math.abs(bot.x - item.x) > 2.8) continue;
        if (item.type === 'jump') bot.air = jumpTime;
        if (item.type === 'pad') bot.boost = 1.5;
      }
    }
    for (const item of track.items) {
      const d = Math.floor(prev / length) * length + item.d;
      if (
        prev >= d ||
        r.d < d ||
        Math.abs(item.x - r.x) > (item.type === 'nut' ? (s.whip ? 4.7 : 2.15) : 2.9) ||
        altitude(r) > 2
      )
        continue;
      if (item.type === 'nut') {
        if (s.taken.has(item)) continue;
        s.taken.add(item);
        s.total++;
        if (++s.nuts === 3) {
          s.nuts = 0;
          s.drive = 4;
          event('drive');
        } else event('nut');
      }
      if (item.type === 'pad') {
        r.boost = 1.85;
        event('pad');
      }
      if (item.type === 'jump') {
        r.air = jumpTime;
        event('jump');
      }
    }
    s.rank = 1 + riders.slice(1).filter((b) => b.d > r.d).length;
    s.peak = Math.max(s.peak, r.speed);
    const local = r.d - s.splits.length * length;
    while (s.trace.length * interval <= Math.min(local, length)) s.trace.push(r.x);
    if (local >= length) {
      s.trace.push(r.x);
      s.previous = s.trace;
      s.trace = [r.x];
      s.splits.push(s.time);
      s.taken.clear();
      if (s.splits.length === laps) {
        s.finish = s.time;
        event('finish');
      } else event('lap');
    }
  }
  return {
    courses,
    circuit,
    create,
    step,
    contacts,
    gap,
    whipTime,
    moveTime,
    traceX,
    altitude,
    jumpTime,
    laps,
    clamp,
    wrap,
  };
}
if (typeof module !== 'undefined') module.exports = AfterglowRace;
