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
  const names = ['Juno', 'Mica', 'Dash', 'Nova', 'Pip', 'Lux'];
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
  function create(track) {
    const riders = names.map((name, i) => ({
      name,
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
  function step(s, input, dt) {
    if (s.finish) return;
    const { track, hero: r, riders } = s;
    const { length, index } = track;
    const a = track.sample(r.d),
      prev = r.d;
    s.time += dt;
    const event = (name) => s.events.push(name);
    const steer = input.axis,
      curve = clamp(a.turn * 95, -1, 1);
    const carve = !!input.carve && !r.air && r.speed > 22;
    const grip = steer * curve;
    s.draft = riders.slice(1).some((b) => b.d > r.d && b.d - r.d < 22 && Math.abs(b.x - r.x) < 2.4 && !r.air);
    s.drive = Math.max(0, s.drive - dt);
    r.boost = Math.max(0, r.boost - dt);
    if (carve) {
      s.charged = Math.min(1, s.charged + dt * (0.08 + Math.abs(curve) * 0.68 + Math.max(0, grip) * 0.55));
    } else if (s.carving) {
      if (s.charged >= 0.29) {
        r.boost = Math.max(r.boost, 0.45 + 1.6 * s.charged);
        r.speed = Math.min(102, r.speed + 9 * s.charged);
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
    r.bump = Math.max(0, r.bump - dt);
    if (Math.abs(r.x) > edge) {
      r.x = Math.sign(r.x) * edge;
      if (!r.bump && Math.abs(r.vx) > 1.3) {
        r.speed *= 0.73;
        r.vx = -Math.sign(r.x) * 10;
        r.boost = s.charged = 0;
        r.bump = 0.46;
        event('wall');
      } else r.vx *= -0.28;
    }
    r.d += (r.speed * dt) / (1 - clamp(r.x * a.turn, -0.12, 0.12));
    if (r.air) {
      r.air = Math.max(0, r.air - dt);
      if (!r.air) {
        r.boost = Math.max(r.boost, 0.9);
        event('land');
      }
    }
    for (const item of track.items) {
      const d = Math.floor(prev / length) * length + item.d;
      if (prev >= d || r.d < d || Math.abs(item.x - r.x) > (item.type === 'nut' ? 2.15 : 2.9) || altitude(r) > 2)
        continue;
      if (item.type === 'nut') {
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
    for (let i = 1; i < riders.length; i++) {
      const bot = riders[i],
        t = s.time * 0.84 + i * 3.71;
      // Riders push to stay in the draft. The last sector is a straight pace contest.
      const chase = clamp((length * laps - r.d) / (length * 0.2), 0, 1);
      const delta = r.d - bot.d;
      const pace = 66 - i * 2.15 + index * 5.25 + 4 * Math.sin(t * 0.62) + clamp(delta / 2.5, -8, 32) * chase;
      const before = bot.d;
      bot.air = Math.max(0, bot.air - dt);
      bot.boost = Math.max(0, bot.boost - dt);
      bot.speed += (pace + (bot.boost ? 12 : 0) - bot.speed) * dt * 1.3;
      bot.d += bot.speed * dt;
      const line = 5.3 * Math.sin(t * 0.58) + 1.4 * Math.cos(t * 1.5);
      bot.x += (line - bot.x) * dt * 3;
      for (const item of track.items) {
        const d = Math.floor(before / length) * length + item.d;
        if (before >= d || bot.d < d || Math.abs(bot.x - item.x) > 2.8) continue;
        if (item.type === 'jump') bot.air = jumpTime;
        if (item.type === 'pad') bot.boost = 1.5;
      }
      bot.tilt = Math.cos(t * 0.58) * 0.44;
      const gap = r.d - bot.d;
      if (
        Math.abs(gap) < 1.9 &&
        Math.abs(r.x - bot.x) < 1.4 &&
        Math.abs(altitude(r) - altitude(bot)) < 1.5 &&
        !r.bump
      ) {
        const push = r.x > bot.x ? 1 : -1;
        r.vx += push * 9;
        r.bump = 0.32;
        bot.d -= s.drive || r.boost ? 4 : 1;
        event('tap');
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
  return { courses, circuit, create, step, traceX, altitude, jumpTime, laps, clamp, wrap };
}
if (typeof module !== 'undefined') module.exports = AfterglowRace;
