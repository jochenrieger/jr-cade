function createBeachBarIllustration(canvas, performer = document.createElement('canvas')) {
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

  function citrus(x, y, radius, flesh = '#ed9050') {
    oval(x, y, radius, radius, '#f6df93');
    oval(x, y, radius * .81, radius * .81, flesh);
    ctx.save();
    ctx.translate(x, y);
    for (let wedge = 0; wedge < 7; wedge++) {
      ctx.rotate(2 * Math.PI / 7);
      shape('M0 0L0 -7', null, '#ffeabc', 1.3);
    }
    ctx.restore();
  }

  // An open counter facing the cove, with a woven shade over the service end.
  const opening = new Path2D('M4 4H380V252H4Z');
  const sunset = ctx.createLinearGradient(0, 0, 0, 155);
  sunset.addColorStop(0, '#dd9b86');
  sunset.addColorStop(.7, '#ffd9a3');
  sunset.addColorStop(1, '#fff1bd');
  rect(0, 0, width, height, sunset);
  oval(67, 89, 20, 20, '#ffedb1');
  shape('M0 103Q27 95 48 104T99 105Q111 104 126 100Q142 97 164 109V127H0Z', '#ba948d');
  rect(0, 114, width, 99, '#77ada7');
  shape('M0 130Q48 125 90 129T170 128M12 148Q57 143 86 146M56 117H79', null, '#dce4bc', 2);
  shape('M0 188Q35 155 90 158Q72 168 61 172Q72 175 93 173Q79 182 36 190Z', '#50776d');
  shape('M85 113L96 90L96 113ZM99 96L106 112H99Z', cream);
  shape('M82 115H108L104 118H87Z', '#93766a');
  rect(0, 0, 11, height, '#634c41');
  rect(113, 13, 6, 188, '#a37755');
  rect(300, 12, 80, 181, '#32645e');
  for (let x = 304; x < 380; x += 8) rect(x, 12, 2, 181, '#41756b');

  // Sea glass bottles of fruit syrup on the rear shelf.
  for (const [x, h, syrup] of [[313, 25, '#cf8156'], [329, 33, '#ddaf61'], [348, 29, '#88a273']]) {
    ctx.save();
    ctx.translate(x, 137);
    ctx.scale(1, h / 30);
    shape('M-5 0V-15Q-5 -19 -2 -21V-29H2V-21Q5 -19 5 -15V0Z', '#a9c8ad', ink, 1.5);
    rect(-3.5, -13, 7, 12, syrup);
    rect(-2.5, -30, 5, 3, '#785844');
    ctx.restore();
  }
  rect(298, 137, 84, 5, '#d19a64');
  rect(298, 142, 84, 3, '#294f4e');
  shape('M339 17V44', null, ink, 2);
  shape('M319 59Q320 46 334 42Q340 39 346 43Q358 47 361 59Z', '#d5a066', '#815b46', 2);
  shape('M323 55L355 55M326 51L352 51M331 47L347 47', null, '#a5724d', 1);
  oval(340, 60, 20, 3, '#ffdf93');
  // Sun-faded canvas stripes and their scalloped hems.
  for (let i = 0; i < 12; i++) {
    ctx.save();
    ctx.translate(i * 32, 0);
    shape('M0 0H32V17Q16 30 0 17Z', i % 2 ? '#f0dbaa' : '#df8068');
    ctx.restore();
  }
  rect(0, 0, width, 4, '#60483f');

  const counter = document.createElement('canvas');
  counter.width = width;
  counter.height = height;
  ctx = counter.getContext('2d');
  shape('M0 196L19 184H362L384 196V207H0Z', '#bc7e53', ink, 3);
  rect(0, 198, width, 4, '#efbf83');
  rect(0, 205, width, 51, '#386c66');
  for (let x = 6; x < width; x += 13) rect(x, 207, 2, 49, '#305e5c');
  shape('M81 194Q114 190 151 193M212 190Q247 187 274 190M294 195H344', null, '#e8b17b', 1.4);
  shape('M94 223L103 213H281L291 223V237L281 246H104L94 237Z', '#214b4e', '#dcb578', 2);
  ctx.fillStyle = cream;
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Brandungsbar', 192, 236);
  for (const x of [107, 278]) citrus(x, 230, 8);
  // A shallow glazed bowl leaves the fruit visible from across the ramp.
  for (const [x, y] of [[38,175], [54,168], [67,177], [50,181]]) {
    oval(x, y, 10, 10, '#dd904b');
    oval(x - 3, y - 4, 2.8, 1.5, '#f9c17b', -.5);
  }
  shape('M50 160Q40 153 34 156Q38 164 50 163Z', '#47785d');
  shape('M20 181Q46 185 81 180Q74 196 50 196Q29 195 20 181Z', '#528b87', ink, 2.5);
  shape('M24 184Q52 189 76 183', null, '#e5dcb3', 2);
  rect(0, 251, width, 5, '#274e4e');

  const output = canvas.getContext('2d');
  performer.width = width;
  performer.height = height;
  ctx = performer.getContext('2d');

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
    const shake = pose === 'shake', pour = pose === 'pour';
    const phase = (reduced ? .5 : beats) * Math.PI;
    const step = pour ? Math.sin(phase) : 0;
    const press = shake ? (1 - Math.cos(2 * phase)) / 2 : 0;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.clip(opening);
    // The shake crosses the chest; the pour opens a tall triangle above the glass.
    const sway = shake ? 3 * press : pour ? 2 * step : 0;
    ctx.save();
    ctx.translate(172 + sway, 186);
    ctx.rotate(shake ? -.04 + .04 * press : -.025);
    oval(-30, -5, 13, 12, cream);
    shape('M-15 -64Q-35 -56 -39 -30L-32 -22L-34 16H30L26 -30L32 -37Q28 -58 12 -63Z', '#e7cc9a', ink, 4);
    shape('M-18 -58L-12 -62L-4 -44L12 -44L16 -60L21 -55L19 -37L27 11H-24L-17 -37Z', teal, ink, 2.5);
    shape('M-12 -17H11V-8Q2 0 -10 -8Z', '#71a49a');
    shape('M-20 -63L19 -63L9 -52L0 -54L-9 -44L-10 -55Z', '#d56950', ink, 2);
    ctx.save();
    ctx.translate(0, -82);
    ctx.rotate(shake ? .11 * press : pour ? -.14 * step : -.08);
    ear(-10, -17, -.44 + .12 * step);
    ear(5, -21, .12 + .11 * press);
    shape('M-24 -17Q-16 -34 5 -31Q23 -30 27 -13L33 -6Q44 -3 38 6Q34 16 19 17Q2 31 -17 18Q-32 12 -31 -4L-35 -8L-27 -9Z', fur, ink, 4);
    shape('M5 -2Q15 -9 24 -3Q34 -7 39 -1Q44 10 26 15Q16 24 1 20Q-7 14 -5 9Z', cream);
    shape('M28 -5Q34 -10 40 -5L36 2Q32 4 28 -5Z', ink);
    if ((shake && press > .7) || (pose === 'waiting' && beats > 0 && !reduced)) shape('M9 -12Q15 -18 20 -12', null, ink, 3);
    else {
      oval(15, -13, 4, 6, ink, -.12);
      oval(16, -15, 1.4, 1.8, '#fff3c9');
    }
    shape('M8 -22Q13 -25 18 -23M35 4Q31 12 23 10', null, ink, 2);
    shape('M6 8L-15 5M5 12L-14 14', null, '#81594d', 1.5);
    oval(-1, 3, 6, 3, '#e5aa81');
    ctx.restore();
    if (shake) {
      const shakeX = 52 + 9 * press, shakeY = -50 - 20 * press;
      arm(16, -47, 29, -16, shakeX + 6, shakeY + 9, true);
      ctx.save();
      ctx.translate(shakeX, shakeY);
      ctx.rotate(-.65 + .35 * press);
      shape('M-8 14L-12 -11L-9 -16H9L12 -11L8 14Q0 18 -8 14Z', '#c9dbce', ink, 2.8);
      shape('M-10 -13L-7 -21H7L10 -13Z', '#789a95', ink, 2);
      rect(-5, -25, 10, 5, '#e0b475');
      shape('M-8 -7H9', null, '#ed975f', 4);
      shape('M-5 -2L-3 10', null, '#ffefc0', 2.5);
      ctx.restore();
      arm(-14, -45, -6, -20, shakeX - 8, shakeY + 1, false);
    } else if (pour) {
      const pourY = -94 + 6 * step;
      arm(16, -47, 45, -49, 63, pourY + 1, true);
      ctx.save();
      ctx.translate(70, pourY);
      ctx.rotate(.82);
      shape('M-13 -12L11 -12L18 -16L15 -6L9 12Q-3 18 -13 10Z', '#e89a5d', ink, 2.5);
      shape('M-10 -10H9M-9 4Q-3 9 4 7', null, cream, 2);
      ctx.restore();
      // A ribbon of pink-grapefruit spritz twists all the way to the tumbler.
      ctx.save();
      ctx.translate(92, pourY + 4);
      ctx.scale(1, (-21 - pourY) / 72);
      shape('M0 0C21 11 22 15 9 22C-9 31 -5 35 11 43C22 49 19 55 11 58Q4 64 9 72', null, '#b56344', 5);
      shape('M0 0C21 11 22 15 9 22C-9 31 -5 35 11 43C22 49 19 55 11 58Q4 64 9 72', null, '#ffd16f', 2.6);
      ctx.restore();
      arm(-13, -43, -6, -11, 49, -15, false);
    } else {
      arm(17, -45, 36, -33, 36, -9, true);
      arm(-16, -45, -28, -24, -7, -10, false);
    }
    ctx.restore();

    ctx.save();
    ctx.translate(273 + (pour ? sway : 0), 190);
    shape('M-15 -30L-11 0Q0 5 11 0L15 -30Z', '#9abcb0', ink, 2.7);
    shape('M-11 -21Q0 -17 11 -21L8 -2Q0 1 -8 -2Z', pour ? '#f8b65e' : '#ebbc75');
    shape('M-10 -24L-7 -6M-13 -29Q0 -25 13 -29', null, '#fff3ca', 2);
    citrus(12, -32, 8, '#dc8851');
    if (pour) {
      shape('M12 -36Q25 -39 21 -31Q16 -25 23 -23', null, '#58703f', 4.7);
      shape('M12 -36Q25 -39 21 -31Q16 -25 23 -23', null, '#c3d96b', 2.8);
    }
    ctx.restore();
    ctx.restore();

    // The 3D counter occludes the apron. The cut-in has its own painted counter.
    output.drawImage(room, 0, 0);
    output.drawImage(performer, 0, 0);
    output.drawImage(counter, 0, 0);
    output.drawImage(performer, 250, 179, 64, 21, 250, 179, 64, 21);
  }
  return draw;
}
