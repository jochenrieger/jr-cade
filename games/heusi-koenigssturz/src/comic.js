/* Everything printed on top of the picture: cut lettering, speech boxes, captions, the pot at the rider's
   heels, the timing rings, and the comic page that is laid out from the pictures of a run. */
const Comic = (() => {
  'use strict';
  const TAU = Math.PI * 2, INK = '#0e0a1c', PAPER = '#f3ead6', BLOOD = '#c2182f', ACID = '#b9d432', RUST = '#e2662e', MUTE = '#a79cc4', clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  const hash = n => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

  /** Cut lettering: slanted, set tight, printed in one colour, then sliced once and shifted along the cut. */
  const cache = new Map();
  function lettering(text, o = {}) {
    const size = o.size || 120, key = [text, size, o.fill, o.slab, o.cut].join('|'); if (cache.has(key)) return cache.get(key);
    const m = canvas(8, 8).getContext('2d'); m.font = `${size}px Anton`; const w = m.measureText(text).width, pad = size * 0.5, skew = 0.2, W = w + size * skew + pad * 2, H = size * 1.34 + pad * 2, a = canvas(W, H), x = a.getContext('2d'), n = text.length, by = H / 2 + size * 0.08;
    if (o.slab) { // torn strip of paint
      x.fillStyle = INK; const strip = (dx, dy, g) => { x.beginPath(); const L = pad * 0.3 - g, R = W - pad * 0.3 + g, T = pad * 0.92 - g, B = H - pad * 1.16 + g; x.moveTo(L + size * 0.24 + dx, T + dy); for (let i = 1; i <= 6; i++) x.lineTo(lerp(L + size * 0.24, R, i / 6) + dx, T + (hash(i + n) - 0.5) * size * 0.1 + dy); for (let i = 0; i < 5; i++) x.lineTo(R - (i % 2 ? 0.1 : 0.02) * size - i * size * 0.06 + dx, lerp(T, B, (i + 0.5) / 5) + dy); for (let i = 1; i <= 6; i++) x.lineTo(lerp(R - size * 0.24, L, i / 6) + dx, B + (hash(i * 3 + n) - 0.5) * size * 0.1 + dy); for (let i = 0; i < 5; i++) x.lineTo(L + (i % 2 ? 0.11 : 0.02) * size + i * size * 0.06 + dx, lerp(B, T, (i + 0.5) / 5) + dy); x.closePath(); x.fill(); };
      strip(size * 0.05, size * 0.07, size * 0.035); strip(0, 0, size * 0.045); x.fillStyle = o.slab; strip(0, 0, 0);
    }
    x.save(); x.translate(W / 2 + size * skew * 0.5, by); x.transform(1, 0, -skew, 1, 0, 0); x.font = `${size}px Anton`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'miter'; x.miterLimit = 2.4;
    if (!o.slab) { x.strokeStyle = x.fillStyle = INK; x.lineWidth = size * 0.17; for (let d = size * 0.085; d > 0; d -= 1.5) x.strokeText(text, d, d); x.lineWidth = size * 0.25; x.strokeStyle = PAPER; x.strokeText(text, 0, 0); x.strokeStyle = INK; x.lineWidth = size * 0.2; x.strokeText(text, 0, 0); } else if (o.fill !== INK) { x.fillStyle = INK; x.fillText(text, size * 0.045, size * 0.05); }
    x.fillStyle = o.fill || PAPER; x.fillText(text, 0, 0); x.restore();
    const c = canvas(W, H), q = c.getContext('2d'), k = o.cut ?? 0.045; if (!k) { q.drawImage(a, 0, 0); } else { const yl = H * 0.66, yr = H * 0.36; for (const s of [-1, 1]) { q.save(); q.translate(s * size * k, s * size * k * 0.1); q.beginPath(); q.moveTo(-W, lerp(yl, yr, -1)); q.lineTo(W * 2, lerp(yl, yr, 2)); q.lineTo(W * 2, s < 0 ? -H : H * 2); q.lineTo(-W, s < 0 ? -H : H * 2); q.closePath(); q.clip(); q.drawImage(a, 0, s * size * 0.012); q.restore(); } }
    if (cache.size > 90) cache.delete(cache.keys().next().value); cache.set(key, c); return c;
  }
  const STYLE = { wucht: { fill: PAPER, slab: BLOOD, cut: 0.07 }, hit: { fill: BLOOD }, good: { fill: ACID }, perfekt: { fill: INK, slab: ACID }, cool: { fill: PAPER }, bad: { fill: MUTE, cut: 0.08 }, gold: { fill: RUST }, tot: { fill: BLOOD, slab: INK, cut: 0.08 } };
  function wrap(x, text, max) { const out = []; let line = ''; for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; } out.push(line); return out; }
  /** Speech box with cut corners, centred at bx, by; the tail points at tx, ty. The king speaks in black. */
  function bubble(x, text, bx, by, tx, ty, size, o = {}) {
    x.save(); x.font = `700 ${size}px "Space Grotesk"`; x.textAlign = 'center'; x.textBaseline = 'middle'; const lines = wrap(x, text, size * 13), w = Math.max(...lines.map(l => x.measureText(l).width)) / 2 + size * 0.95, h = lines.length * size * 0.63 + size * 0.62, c = size * 0.62, king = o.who === 'king', bg = king ? INK : PAPER, fg = king ? PAPER : INK, edge = king ? BLOOD : INK;
    const dn = ty > by, sy = by + (dn ? h : -h) * 0.98, sx = clamp(lerp(bx, tx, 0.35), bx - w * 0.6, bx + w * 0.6), dl = Math.hypot(tx - sx, ty - sy) || 1, k = Math.min(1, size * 3.2 / dl), ex = lerp(sx, tx, k), ey = lerp(sy, ty, k), t = size * 0.5;
    x.beginPath(); x.moveTo(bx - w + c, by - h); if (!dn) { x.lineTo(sx - t, by - h); x.lineTo(ex, ey); x.lineTo(sx + t, by - h); } x.lineTo(bx + w, by - h); x.lineTo(bx + w, by + h - c); x.lineTo(bx + w - c, by + h); if (dn) { x.lineTo(sx + t, by + h); x.lineTo(ex, ey); x.lineTo(sx - t, by + h); } x.lineTo(bx - w, by + h); x.lineTo(bx - w, by - h + c); x.closePath();
    x.lineJoin = 'miter'; x.miterLimit = 6; x.save(); x.translate(size * 0.24, size * 0.28); x.fillStyle = INK; x.fill(); x.restore(); x.lineWidth = size * 0.3; x.strokeStyle = edge; x.stroke(); x.fillStyle = bg; x.fill(); x.fillStyle = fg; lines.forEach((l, i) => x.fillText(l, bx, by + (i - (lines.length - 1) / 2) * size * 1.24 + size * 0.04)); x.restore();
  }
  /** Narrator: a black strip with a coloured edge. */
  function caption(x, text, cx, cy, size, o = {}) {
    x.save(); x.font = `700 ${size}px "Space Grotesk"`; const lines = wrap(x, text, o.max || size * 30), w = Math.max(...lines.map(l => x.measureText(l).width)) + size * 2.0, h = lines.length * size * 1.32 + size * 0.85; x.translate(o.left ? cx + w / 2 : cx, cy); x.rotate(o.rot || 0); x.fillStyle = INK; x.fillRect(-w / 2, -h / 2, w, h); x.fillStyle = o.color || ACID; x.fillRect(-w / 2, -h / 2, size * 0.34, h); x.fillStyle = PAPER; x.textBaseline = 'middle'; x.textAlign = 'left'; lines.forEach((l, i) => x.fillText(l, -w / 2 + size * 1.0, (i - (lines.length - 1) / 2) * size * 1.32 + size * 0.05)); x.restore(); return { w, h };
  }

  // ---- Live overlay --------------------------------------------------------------------------------
  function create(el) {
    const x = el.getContext('2d'), words = [], says = []; let W = 1, Hh = 1, S = 1, cap = null;
    const arc = (px, py, r, a0, a1, w, c) => { x.lineWidth = w; x.strokeStyle = c; x.beginPath(); x.arc(px, py, r, a0, a1); x.stroke(); };
    const api = {
      resize(w, h, dpr) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); W = w; Hh = h; S = dpr; cache.clear(); }, get unit() { return clamp(Math.min(W / 1300, Hh / 760), 0.56, 1.35); },
      /** text at a world point (projected every frame) or, with screen: true, at a page position 0..1 */
      word(text, wx, wy, o = {}) { const st = STYLE[o.style] || STYLE.hit; words.push(Object.assign({ text, wx, wy, t: 0, life: 0.85, rot: -0.05 + (Math.random() - 0.5) * 0.12, size: 90, dx: 0, dy: 0 }, o, { st })); if (words.length > 6) words.shift(); },
      say(text, who, o = {}) { says.length = 0; says.push(Object.assign({ text, who, t: 0, life: 1.5 + text.length * 0.045 }, o)); }, caption(text, life = 3, o = {}) { cap = Object.assign({ text, t: 0, life }, o); }, get captionText() { return cap ? cap.text : ''; }, clear() { words.length = says.length = 0; cap = null; }, words,
      /** project: (x, y, z) => [px, py] in CSS pixels. v: HUD values from the game */
      draw(dt, project, v) {
        x.setTransform(S, 0, 0, S, 0, 0); x.clearRect(0, 0, W, Hh); const u = api.unit;
        if (v.lip) { // timing rings on the coping: let go when they meet
          const [px, py] = project(v.lip.x, v.lip.y, 0), r0 = 17 * u, r = r0 + v.lip.t * 270 * u, c = v.lip.t <= v.lip.perfekt ? ACID : v.lip.t <= v.lip.gut ? RUST : PAPER; arc(px, py, r, 0, TAU, 9 * u, INK); arc(px, py, r, 0, TAU, 4.5 * u, c); x.fillStyle = INK; x.beginPath(); x.arc(px, py, r0 + 2 * u, 0, TAU); x.fill(); x.fillStyle = c; x.beginPath(); x.arc(px, py, r0 - 3 * u, 0, TAU); x.fill();
        }
        if (v.plant) { const [px, py] = project(v.plant.x, v.plant.y, 0), r = 58 * u; arc(px, py, r, 0, TAU, 15 * u, INK); arc(px, py, r, -Math.PI / 2 + v.plant.green * TAU, Math.PI * 1.5, 8 * u, '#6f8420'); arc(px, py, r, -Math.PI / 2, -Math.PI / 2 + v.plant.k * TAU, 8 * u, v.plant.k >= v.plant.green ? ACID : PAPER); }
        if (v.air) { // how long until touchdown, and does the running trick still fit?
          const [px, py] = project(v.air.x, v.air.y, 0), r = 74 * u, k = clamp(v.air.left / 1.3, 0, 1), c = v.air.need > v.air.left - 0.04 ? '#ff3b3b' : v.air.need > 0 ? RUST : ACID; if (k < 1) { arc(px, py, r, Math.PI / 2 - k * Math.PI, Math.PI / 2 + k * Math.PI, 9 * u, INK); arc(px, py, r, Math.PI / 2 - k * Math.PI, Math.PI / 2 + k * Math.PI, 4.5 * u, c); }
          if (v.air.pot > 0) { const s = clamp(22 + Math.log10(v.air.pot + 1) * 7, 24, 58) * u, tx = clamp(px, 110 * u, W - 110 * u), ty = Math.max(172 * u, py - r - 24 * u); x.font = `${s}px Anton`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; x.lineWidth = s * 0.22; x.strokeStyle = INK; const txt = Math.round(v.air.pot).toLocaleString('de-DE') + (v.air.mult > 1 ? ' ×' + v.air.mult : ''); x.strokeText(txt, tx, ty); x.fillStyle = PAPER; x.fillText(txt, tx, ty); if (v.air.names) { const q = Math.max(12.5, 16 * u); x.font = `700 ${q}px "Space Grotesk"`; x.lineWidth = q * 0.36; x.strokeText(v.air.names, tx, ty - s * 1.04, W * 0.8); x.fillStyle = ACID; x.fillText(v.air.names, tx, ty - s * 1.04, W * 0.8); } }
        }
        for (let i = says.length - 1; i >= 0; i--) { const s = says[i], [kx, ky] = project(...v.mouth(s.who)); s.t += dt; if (s.t >= s.life) { says.splice(i, 1); continue; } const k = Math.min(1, s.t / 0.08, (s.life - s.t) / 0.08), side = kx > W * 0.5 ? -1 : 1, size = Math.max(13.5, 18 * u), bx = clamp(kx + side * 200 * u, 130 * u, W - 130 * u), by = clamp(ky - 70 * u, 130 * u, Hh - 120 * u); x.save(); x.globalAlpha = clamp(k, 0, 1); bubble(x, s.text, bx + side * (1 - k) * 24 * u, by, kx, ky, size, s); x.restore(); }
        for (let i = words.length - 1; i >= 0; i--) {
          const w = words[i]; w.t += dt; if (w.t > w.life) { words.splice(i, 1); continue; } const img = lettering(w.text, Object.assign({ size: 110 }, w.st)); let px, py; if (w.screen) { px = w.wx * W; py = w.wy * Hh; } else [px, py] = project(w.wx, w.wy, 0);
          // One hard stamp, then it stands still. It leaves along the cut.
          const a = clamp(w.t / 0.07, 0, 1), out = clamp((w.life - w.t) / 0.1, 0, 1), k = lerp(1.55, 1, a * a) * w.size / 110 * u, hw = img.width * k / 2, hh = img.height * k / 2, fit = Math.min(1, W * 0.94 / (hw * 2)); px = clamp(px + w.dx * u, hw * fit * 0.9, W - hw * fit * 0.9); py = clamp(py + w.dy * u, hh * fit * 0.8 + 60 * u, Hh - hh * fit * 0.8);
          x.save(); x.globalAlpha = a * out; x.translate(px + (1 - out) * 90 * u, py - (1 - out) * 16 * u); x.rotate(w.rot); x.scale(k * fit, k * fit); x.drawImage(img, -img.width / 2, -img.height / 2); x.restore();
        }
        if (cap) { cap.t += dt; const k = Math.min(1, cap.t / 0.14, (cap.life - cap.t) / 0.14); if (cap.t >= cap.life) cap = null; else { const s = Math.max(14, 20 * u); x.save(); x.globalAlpha = clamp(k, 0, 1); caption(x, cap.text, W / 2 + (1 - k) * -30, v.capY || Hh - 78 * u, s, { max: Math.min(W * 0.84, 760), color: cap.color }); x.restore(); } }
      },
    };
    return api;
  }

  // ---- The comic page of a run ----------------------------------------------------------------------
  /** shots: [{img, fx, fy, word, style, text}] with the focus point in 0..1. Returns a canvas of 1500 × 2000. */
  function page(shots, d) {
    const W = 1500, H = 2000, c = canvas(W, H), x = c.getContext('2d'); x.fillStyle = INK; x.fillRect(0, 0, W, H); x.lineJoin = 'miter';
    const L = 48, Rr = W - 48, g = 22; x.fillStyle = PAPER; x.font = '168px Anton'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.save(); x.transform(1, 0, -0.14, 1, 28, 0); x.fillText('KÖNIGSSTURZ', L, 206, 960); x.restore();
    x.textAlign = 'right'; x.fillStyle = BLOOD; x.font = '92px Anton'; x.fillText(`Nº ${d.no}`, Rr, 128); x.fillStyle = PAPER; x.font = '700 28px "Space Grotesk"'; x.fillText(d.rider, Rr, 172); x.fillText(d.date, Rr, 208);
    const P = [
      [[L, 262], [Rr, 236], [Rr, 742], [L, 790]],
      [[L, 790 + g], [700, 768 + g], [628, 1246], [L, 1268]],
      [[700 + g, 767 + g], [Rr, 742 + g], [Rr, 1212], [628 + g, 1245]],
      [[L, 1268 + g], [Rr, 1212 + g], [Rr, 1676], [L, 1712]],
    ];
    P.forEach((q, i) => {
      const s = shots[i % Math.max(1, shots.length)]; const path = () => { x.beginPath(); q.forEach((p, j) => (j ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); }; const x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), y0 = Math.min(...q.map(p => p[1])), y1 = Math.max(...q.map(p => p[1])), pw = x1 - x0, ph = y1 - y0;
      x.save(); path(); x.clip(); x.fillStyle = [RUST, '#3a2f86', BLOOD, '#5a5078'][i]; x.fillRect(x0, y0, pw, ph);
      if (s && s.img) { const iw = s.img.width, ih = s.img.height, z = Math.max(pw / iw, ph / ih) * (s.zoom || 1.5), sw = pw / z, sh = ph / z, sx = clamp(s.fx * iw - sw / 2, 0, iw - sw), sy = clamp(s.fy * ih - sh / 2, 0, ih - sh); x.imageSmoothingQuality = 'high'; x.drawImage(s.img, sx, sy, sw, sh, x0, y0, pw, ph); }
      x.restore(); path(); x.lineWidth = 6; x.strokeStyle = PAPER; x.stroke();
      if (s && i < shots.length) { const im = s.word && lettering(s.word, Object.assign({ size: 150 }, STYLE[s.style] || STYLE.hit)); if (im) { const w = Math.min(pw * (i === 1 || i === 2 ? 0.7 : 0.46), im.width * 1.1), h = w * im.height / im.width; x.save(); x.translate(i % 2 ? x0 + w * 0.5 + 14 : x1 - w * 0.5 - 14, i === 0 ? y1 - h * 0.62 : y0 + h * 0.62); x.rotate(-0.05); x.drawImage(im, -w / 2, -h / 2, w, h); x.restore(); } if (s.text) caption(x, s.text, x0 + 20, i === 0 ? y0 + 74 : y1 - 62, 28, { left: true, max: pw * 0.6 }); }
    });
    // Last strip: the score
    x.fillStyle = BLOOD; x.beginPath(); x.moveTo(L, 1738); x.lineTo(Rr, 1702); x.lineTo(Rr, 1930); x.lineTo(L, 1930); x.closePath(); x.fill(); x.textAlign = 'left'; x.fillStyle = PAPER; x.font = '150px Anton'; x.fillText(d.score.toLocaleString('de-DE'), 80, 1896, 760); x.font = '700 29px "Space Grotesk"'; x.textAlign = 'right'; d.lines.slice(0, 4).forEach((l, i) => x.fillText(l, Rr - 32, 1774 + i * 42));
    x.fillStyle = MUTE; x.font = '700 22px "Space Grotesk"'; x.textAlign = 'left'; x.fillText('HEUSI KÖNIGSSTURZ · Heusenstamm Sessions', L, 1972); x.textAlign = 'right'; x.fillText('jr-cade', Rr, 1972); return c;
  }
  return { create, lettering, STYLE, bubble, caption, page, INK, PAPER, BLOOD, ACID, RUST };
})();
