function createBakeryIllustration(canvas) {
  const width = canvas.width = 384, height = canvas.height = 256;
  const room = document.createElement('canvas');
  room.width = width;
  room.height = height;
  const ink = '#402d3c', cream = '#ffedbc', fur = '#d79868', teal = '#387378';
  const paths = new Map();
  let ctx = room.getContext('2d');

  function shape(d, fill, stroke, weight = 3) {
    if (!paths.has(d)) paths.set(d, new Path2D(d));
    const path = paths.get(d);
    if (fill) { ctx.fillStyle = fill; ctx.fill(path); }
    if (stroke) {
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke(path);
    }
  }
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function oval(x, y, rx, ry, color, angle = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // The warm room sits inside a stepped brass shopfront.
  rect(0, 0, width, height, '#233c4a');
  rect(6, 6, 372, 244, '#c68b60');
  rect(9, 9, 366, 238, ink);
  const opening = new Path2D('M17 231V43L43 17H341L367 43V231Z');
  ctx.save();
  ctx.clip(opening);
  const wall = ctx.createLinearGradient(0, 0, 0, 218);
  wall.addColorStop(0, '#564052');
  wall.addColorStop(.67, '#ac735e');
  wall.addColorStop(1, '#cf9b73');
  rect(0, 0, width, height, wall);
  // Far window, dawn sun and the roofs outside.
  shape('M30 133V53Q63 19 97 53V133Z', '#748491', ink, 5);
  oval(73, 71, 14, 14, '#ffcb91');
  shape('M31 97L49 79L59 91L72 84L96 103V132H31Z', '#626879');
  shape('M31 116L53 95L75 111V103L90 92L97 99V132H31Z', '#3d5160');
  rect(60, 41, 4, 92, ink);
  rect(30, 80, 67, 4, ink);
  rect(24, 132, 79, 6, '#f0bc89');
  // Enamel bread cabinet and upright scored baguettes.
  rect(15, 151, 84, 59, '#36565d');
  rect(21, 157, 71, 44, '#29444d');
  for (const [x, y, tilt] of [[37, 149, -.35], [53, 150, -.12], [70, 151, .22]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    shape('M-7 1Q-10 -15 -8 -30Q-7 -42 0 -42Q8 -42 8 -30L8 1Z', '#e8aa68', ink);
    shape('M-4 -28L3 -32M-4 -17L3 -21M-4 -7L3 -11', null, '#fff0bc', 3);
    ctx.restore();
  }
  shape('M17 145L98 145L94 154H17Z', '#ba765e', ink);
  // Pendant and tiled wall behind the pastry board.
  rect(279, 17, 3, 26, ink);
  shape('M254 62Q262 48 274 46L277 40H286L289 46Q304 50 312 62Z', teal, ink);
  oval(283, 63, 28, 4, '#ffe6a9');
  for (const y of [99, 116, 133]) {
    rect(269, y, 100, 1, '#b47869');
    for (let x = y === 116 ? 276 : 290; x < 369; x += 30) rect(x, y, 1, 16, '#b47869');
  }
  rect(0, 202, width, 33, '#6e565b');
  shape('M0 216H384M30 231L88 202M111 231L143 202M206 231L202 202M300 231L259 202', null, '#9e7769', 2);
  // A bakelite wireless on the far end of the workbench.
  shape('M310 165V138Q310 131 317 131H345Q352 131 352 139V165Z', '#2c5159', ink);
  shape('M317 131L335 102', null, ink, 2);
  rect(316, 139, 30, 5, '#f3d39a');
  for (const y of [149, 153, 157]) rect(317, y, 17, 1.5, '#c89a74');
  oval(342, 153, 4, 4, '#e6ab73');
  shape('M231 178H240L237 226H231ZM344 178H352V226H347Z', '#63484a', ink);
  shape('M222 164H366V178H222Z', '#efb479', ink, 4);
  rect(223, 168, 143, 3, '#ffe5a6');
  for (const [x, size] of [[271, 4], [279, 2], [286, 3]]) oval(x, 164, size, 1, cream);
  ctx.restore();
  rect(12, 232, 360, 4, '#cf9067');
  rect(19, 240, 346, 2, '#45646b');
  shape('M13 39V22H22V13H39M345 13H362V22H371V39', null, '#d79f73', 2);
  shape('M182 240L192 236L202 240L192 244Z', '#c8926e');

  const output = canvas.getContext('2d');
  ctx = output;

  function ear(x, y, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    shape('M-7 3C-16 -12 -20 -42 -15 -55Q-12 -63 -6 -59C3 -53 12 -23 7 2Z', fur, ink, 4);
    shape('M-5 -5Q-14 -29 -12 -50Q-2 -39 1 -12Z', '#b96562');
    ctx.restore();
  }

  function arm(sx, sy, bendX, bendY, pawX, pawY, far) {
    ctx.lineCap = 'round';
    for (const [weight, color] of [[17, ink], [11, far ? '#b77855' : fur]]) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(bendX, bendY, pawX, pawY);
      ctx.lineWidth = weight;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    oval(pawX, pawY, 8, 5, cream, .2);
  }

  function draw(pose, beats, reduced) {
    const knead = pose === 'knead', shuffle = pose === 'shuffle';
    const phase = (reduced ? .5 : beats) * Math.PI;
    const step = shuffle ? Math.sin(phase) : 0;
    const press = knead ? (1 - Math.cos(2 * phase)) / 2 : 0;
    ctx.drawImage(room, 0, 0);
    ctx.save();
    ctx.clip(opening);
    const light = ctx.createRadialGradient(266, 93, 4, 244, 131, 119);
    light.addColorStop(0, 'rgba(255,225,145,' + (pose === 'waiting' ? .12 : .30 + .05 * press) + ')');
    light.addColorStop(1, 'rgba(255,211,142,0)');
    rect(0, 0, width, height, light);
    const hipX = (knead ? 190 : 173) + 19 * step;
    const bob = shuffle ? -5 * Math.abs(step) : 0;
    oval(hipX, 218, 41, 5, '#574751');

    ctx.save();
    ctx.translate(hipX, 184 + bob);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * (16 + 6 * Math.abs(step)), 1 - Math.max(0, side * step) * 12 - bob);
      ctx.rotate(side * step * .20);
      shape('M-8 -7Q-13 7 -6 23Q-15 26 -15 31Q-5 35 10 31L15 28Q16 22 5 21L8 1Z', fur, ink, 4);
      shape('M-9 30Q-4 26 0 27M0 31Q5 27 9 28', null, '#9c674e', 2);
      ctx.restore();
    }
    // The whole upper body tips towards the board on the offbeat.
    ctx.rotate(knead ? .08 + .09 * press : step * .09);
    oval(-32, -10, 14, 13, ink);
    oval(-33, -12, 12, 11, cream);
    shape('M-14 -60Q-39 -46 -35 -8Q-34 8 -15 13Q8 20 26 4Q35 -9 20 -41L12 -61Z', fur, ink, 4);
    shape('M-9 -63L14 -61Q12 -50 23 -43L23 -27L34 1Q3 15 -29 5L-16 -30Q-6 -42 -9 -63Z', '#f3d59c', ink, 3);
    shape('M-18 -19L25 -25M-15 -14L25 -20', null, teal, 3);
    shape('M-5 -9L12 -11L12 -4Q4 3 -3 -2Z', '#dba47b');
    shape('M-21 -3Q-17 -8 -13 -6L-10 -9L-8 -6L-13 -2Z', '#fff2d0');
    oval(-17, -11, 2, 1.5, cream);
    shape('M-23 -54L-37 -41L-35 -53L-42 -55L-22 -63Z', teal, ink, 2);
    shape('M-22 -64Q-6 -55 14 -65L18 -58Q0 -47 -20 -57Z', teal, ink, 3);

    ctx.save();
    ctx.translate(0, -82);
    ctx.rotate(knead ? .11 * press : shuffle ? -.14 * step : -.08);
    ear(-10, -17, -.44 + .12 * step);
    ear(5, -21, .12 + .11 * press);
    shape('M-24 -17Q-16 -34 5 -31Q23 -30 27 -13L33 -6Q44 -3 38 6Q34 16 19 17Q2 31 -17 18Q-32 12 -31 -4L-35 -8L-27 -9Z', fur, ink, 4);
    shape('M5 -2Q15 -9 24 -3Q34 -7 39 -1Q44 10 26 15Q16 24 1 20Q-7 14 -5 9Z', cream);
    shape('M28 -5Q34 -10 40 -5L36 2Q32 4 28 -5Z', ink);
    if ((knead && press > .7) || (pose === 'waiting' && beats > 0 && !reduced)) shape('M9 -12Q15 -18 20 -12', null, ink, 3);
    else {
      oval(15, -13, 4, 6, ink, -.12);
      oval(16, -15, 1.4, 1.8, '#fff3c9');
    }
    shape('M8 -22Q13 -25 18 -23M35 4Q31 12 23 10', null, ink, 2);
    shape('M6 8L-15 5M5 12L-14 14', null, '#81594d', 1.5);
    oval(-1, 3, 6, 3, '#e5aa81');
    ctx.restore();
    if (knead) {
      arm(15, -45, 31, -23, 48, -46 + press * 9, true);
      arm(-5, -42, 9, -16, 39, -44 + press * 8, false);
    } else if (shuffle) {
      arm(15, -44, 34, -37, 44, -54 - 8 * step, true);
      arm(-15, -44, -28, -19, -43, -28 + 10 * step, false);
    } else {
      arm(14, -44, 28, -23, 25, -19, true);
      arm(-9, -43, -21, -20, -6, -17, false);
    }
    ctx.restore();

    // Anchor the dough to the board as its top collapses beneath the paws.
    const doughHeight = 20 - 10 * press;
    ctx.save();
    ctx.translate(243, 164);
    ctx.scale(1 + .32 * press, doughHeight / 20);
    shape('M-20 -2Q-20 -13 -11 -18Q-1 -23 9 -17Q21 -14 22 -5Q23 1 15 1H-15Z', '#ffdc92', '#704f46', 2.5);
    shape('M-13 -8Q-10 -14 -4 -15M2 -14Q7 -14 10 -10', null, cream, 2.5);
    ctx.restore();
    if (knead && press > .35) {
      for (const [x, y, size] of [[221,151,2], [216,146,1.5], [267,144,2], [272,150,1.5], [261,137,1.3]]) {
        oval(x, y - 4 * press, size, size, cream);
      }
    }
    ctx.restore();
  }
  return draw;
}
