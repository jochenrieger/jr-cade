/* Everything printed on top of the picture: cut lettering, speech boxes, captions, the pot at the rider's
   heels, the timing rings, and the comic page that is laid out from the pictures of a run. */
const Comic = (() => {
  'use strict';
  const TAU = Math.PI * 2, INK = '#0e0a1c', PAPER = '#f3ead6', BLOOD = '#c2182f', ACID = '#61efbe', RUST = '#e2662e', MUTE = '#a79cc4', clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  const hash = n => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

  /** Cut lettering: slanted, set tight, printed in one colour, then sliced once and shifted along the cut. */
  const cache = new Map();
  function lettering(text, o = {}) {
    const size = o.size || 120, key = [text, size, o.fill, o.slab, o.cut].join('|'); if (cache.has(key)) return cache.get(key);
    if (text.includes('\n')) {
      const rows = text.split('\n').map(line => lettering(line, o)), step = size * 1.22;
      const c = canvas(Math.max(...rows.map(row => row.width)), rows[0].height + step * (rows.length - 1));
      rows.forEach((row, i) => c.getContext('2d').drawImage(row, (c.width - row.width) / 2, i * step));
      cache.set(key, c); return c;
    }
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
  function caption(x, text, cx, cy, size, o = {}) {
    x.save(); x.font = `700 ${size}px "Space Grotesk"`; const lines = wrap(x, text, o.max || size * 30), w = Math.max(...lines.map(l => x.measureText(l).width)) + size * 2.0, h = lines.length * size * 1.32 + size * 0.85; x.translate(o.left ? cx + w / 2 : cx, cy); x.rotate(o.rot || 0); x.fillStyle = INK; x.fillRect(-w / 2, -h / 2, w, h); x.fillStyle = o.color || ACID; x.fillRect(-w / 2, -h / 2, size * 0.34, h); x.fillStyle = PAPER; x.textBaseline = 'middle'; x.textAlign = 'left'; lines.forEach((l, i) => x.fillText(l, -w / 2 + size * 1.0, (i - (lines.length - 1) / 2) * size * 1.32 + size * 0.05)); x.restore(); return { w, h };
  }

  /** The narrator's box of a comic page: paper, crooked ink frame, key caps inside the sentence. */
  function note(x, text, s, max) {
    const word = `700 ${s}px "Space Grotesk"`, cap = `${s * 0.98}px Anton`, bits = text.split(/(\[[^\]]+\])|\s+/).filter(Boolean); let rows, w, wide;
    const set = max => { rows = [[]]; w = wide = 0; for (const b of bits) {
      const k = b[0] === '[', t = k ? b.slice(1, -1) : b; x.font = k ? cap : word;
      const bw = x.measureText(t).width + (k ? s * 0.9 : 0), glue = !k && /^[.,:]/.test(t) ? 0 : s * 0.3;
      if (w + glue + bw > max && w) { rows.push([]); w = 0; }
      const at = w ? w + glue : 0; rows.at(-1).push({ t, k, at, bw }); w = at + bw; rows.at(-1).w = w; wide = Math.max(wide, w);
    } };
    // Two lines of about the same length instead of one word left over.
    set(max); if (rows.length === 2) { const n = (rows[0].w + rows[1].w) / 2; for (let m = n; m < max; m += s) { set(m); if (rows.length === 2) break; } if (rows.length > 2) set(max); }
    const lh = s * 1.62, hw = wide / 2 + s * 0.95, hh = rows.length * lh / 2 + s * 0.42, j = n => (hash(n + text.length) - 0.5) * s * 0.36;
    const frame = (dx, dy) => { x.beginPath(); x.moveTo(-hw + s * 0.35 + j(1) + dx, -hh + j(2) + dy); x.lineTo(hw + s * 0.2 + j(3) + dx, -hh + j(4) + dy); x.lineTo(hw - s * 0.3 + j(5) + dx, hh + j(6) + dy); x.lineTo(-hw - s * 0.2 + j(7) + dx, hh + j(8) + dy); x.closePath(); };
    x.rotate(-0.012); x.lineJoin = 'miter'; x.fillStyle = INK; frame(s * 0.34, s * 0.38); x.fill(); frame(0, 0); x.fillStyle = PAPER; x.fill(); x.lineWidth = s * 0.2; x.strokeStyle = INK; x.stroke();
    x.textAlign = 'left'; x.textBaseline = 'middle';
    rows.forEach((r, i) => { const y = (i - (rows.length - 1) / 2) * lh; for (const b of r) { const px = b.at - r.w / 2; if (b.k) { x.fillStyle = INK; x.beginPath(); x.moveTo(px + s * 0.12, y - s * 0.68); x.lineTo(px + b.bw, y - s * 0.68); x.lineTo(px + b.bw - s * 0.12, y + s * 0.68); x.lineTo(px, y + s * 0.68); x.fill(); x.fillStyle = ACID; x.font = cap; x.fillText(b.t, px + s * 0.45, y + s * 0.06); } else { x.fillStyle = INK; x.font = word; x.fillText(b.t, px, y + s * 0.05); } } });
  }

  // ---- Live overlay --------------------------------------------------------------------------------
  function create(el) {
    const x = el.getContext('2d'), words = []; let W = 1, Hh = 1, S = 1, cap = null;
    const arc = (px, py, r, a0, a1, w, c) => { x.lineWidth = w; x.strokeStyle = c; x.beginPath(); x.arc(px, py, r, a0, a1); x.stroke(); };
    const api = {
      resize(w, h, dpr) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); W = w; Hh = h; S = dpr; cache.clear(); }, get unit() { return clamp(Math.min(W / 1300, Hh / 760), 0.56, 1.35); },
      /** text at a world point (projected every frame) or, with screen: true, at a page position 0..1 */
      word(text, wx, wy, o = {}) { const st = STYLE[o.style] || STYLE.hit; words.push(Object.assign({ text, wx, wy, t: 0, life: 0.85, rot: -0.05 + (Math.random() - 0.5) * 0.12, size: 90, dx: 0, dy: 0 }, o, { st })); if (words.length > 6) words.shift(); },
      caption(text, life = 3) { cap = { text, t: 0, life }; },
      /** Announcements use the same cut lettering as the hits, with a small line above it. */
      shout(text, life = 1.4, over = '') { cap = { text, over, t: 0, life, shout: true }; }, get captionText() { return cap ? cap.text : ''; }, clear() { words.length = 0; cap = null; }, words,
      /** project: (x, y, z) => [px, py] in CSS pixels. v: HUD values from the game */
      draw(dt, project, v) {
        x.setTransform(S, 0, 0, S, 0, 0); x.clearRect(0, 0, W, Hh); const u = api.unit;
        if (v.pump) { // painted under the curve: stand up on the strip, best when the ring meets the dot
          const c = v.pump.hot ? ACID : v.pump.past ? RUST : PAPER, path = v.pump.path.map(q => project(...q)); x.lineCap = 'round'; x.lineJoin = 'round';
          for (const [w, k] of [[20, INK], [12, c]]) { x.lineWidth = w * u; x.strokeStyle = k; x.beginPath(); path.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.stroke(); }
          x.lineCap = 'butt'; const [px, py] = project(...v.pump.at), r0 = 15 * u, r = r0 + v.pump.t * 230 * u; arc(px, py, r, 0, TAU, 9 * u, INK); arc(px, py, r, 0, TAU, 4.5 * u, c); x.fillStyle = INK; x.beginPath(); x.arc(px, py, r0 + 2 * u, 0, TAU); x.fill(); x.fillStyle = c; x.beginPath(); x.arc(px, py, r0 - 3 * u, 0, TAU); x.fill();
        }
        if (v.plant) { const [px, py] = project(v.plant.x, v.plant.y, v.plant.z || 0), r = 58 * u; arc(px, py, r, 0, TAU, 15 * u, INK); arc(px, py, r, -Math.PI / 2 + v.plant.green * TAU, Math.PI * 1.5, 8 * u, '#6f8420'); arc(px, py, r, -Math.PI / 2, -Math.PI / 2 + v.plant.k * TAU, 8 * u, v.plant.k >= v.plant.green ? ACID : PAPER); }
        for (let i = words.length - 1; i >= 0; i--) {
          const w = words[i]; w.t += dt; if (w.t > w.life) { words.splice(i, 1); continue; } const img = lettering(w.text, Object.assign({ size: 110 }, w.st)); let px, py; if (w.screen) { px = w.wx * W; py = w.wy * Hh; } else [px, py] = project(w.wx, w.wy, w.wz || 0);
          // One hard stamp, then it stands still. It leaves along the cut.
          const a = clamp(w.t / 0.07, 0, 1), out = clamp((w.life - w.t) / 0.1, 0, 1), k = lerp(1.28, 1, a * a) * w.size / 110 * u, hw = img.width * k / 2, hh = img.height * k / 2, fit = Math.min(1, W * 0.94 / (hw * 2)); px = clamp(px + w.dx * u, hw * fit * 0.9, W - hw * fit * 0.9); py = clamp(py + w.dy * u, hh * fit * 0.8 + 60 * u, Hh - hh * fit * 0.8);
          // On a flat phone screen the rank and trick names fill the top centre: step aside.
          if (Hh < 500 && py - hh * fit < 96 && Math.abs(px - W / 2) < hw * fit + 80) px = W / 2 + (px < W / 2 ? -1 : 1) * (hw * fit + 80);
          x.save(); x.globalAlpha = a * out; x.translate(px + (1 - out) * 90 * u, py - (1 - out) * 16 * u); x.rotate(w.rot); x.scale(k * fit, k * fit); x.drawImage(img, -img.width / 2, -img.height / 2); x.restore();
        }
        if (cap) {
          cap.t += dt;
          if (cap.t >= cap.life) cap = null;
          else {
            // Slapped on a little too big, then it stands still. It leaves sideways like the lettering.
            const a = clamp(cap.t / 0.1, 0, 1), out = clamp((cap.life - cap.t) / 0.1, 0, 1), s = clamp(15 * u, 12.5, 17), cy = v.capY || Hh - 58 * u;
            x.save(); x.globalAlpha = a * out; x.translate(W / 2 + (1 - out) * 50, cy); x.scale(lerp(1.22, 1, a * a), lerp(1.22, 1, a * a));
            if (cap.shout) {
              const img = lettering(cap.text, { size: 84, fill: PAPER, slab: BLOOD, cut: 0.05 }), k = Math.min(s * 3.3 / 84, W * 0.8 / img.width);
              x.rotate(-0.025); x.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
              if (cap.over) { x.font = `700 ${s * 0.9}px "Space Grotesk"`; const w = x.measureText(cap.over).width + s * 1.2, y = -s * 2.9; x.fillStyle = INK; x.fillRect(-w / 2, y - s * 0.75, w, s * 1.5); x.fillStyle = ACID; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(cap.over, 0, y); }
            } else note(x, cap.text, s, Math.min(W * 0.8, s * 34));
            x.restore();
          }
        }
      },
    };
    return api;
  }

  // ---- The comic page of a run ----------------------------------------------------------------------
  /** shots: [{img, fx, fy, word, style, text}] with the focus point in 0..1. Returns a canvas of 1500 × 2000. */
  function page(shots, d) {
    const W = 1500, H = 2000, c = canvas(W, H), x = c.getContext('2d'); x.fillStyle = INK; x.fillRect(0, 0, W, H); x.lineJoin = 'miter';
    const L = 48, Rr = W - 48, g = 22; x.fillStyle = PAPER; x.font = '168px Anton'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.save(); x.transform(1, 0, -0.14, 1, 28, 0); x.fillText('HEUSI FLOW', L, 206, 960); x.restore();
    x.textAlign = 'right'; x.fillStyle = BLOOD; x.font = '92px Anton'; x.fillText(`Nº ${d.no}`, Rr, 128); x.fillStyle = PAPER; x.font = '700 28px "Space Grotesk"'; x.fillText(d.rider, Rr, 172, 420); x.fillText(d.date, Rr, 208);
    const P = [
      [[L, 262], [Rr, 236], [Rr, 742], [L, 790]],
      [[L, 790 + g], [700, 768 + g], [628, 1246], [L, 1268]],
      [[700 + g, 767 + g], [Rr, 742 + g], [Rr, 1212], [628 + g, 1245]],
      [[L, 1268 + g], [Rr, 1212 + g], [Rr, 1676], [L, 1712]],
    ];
    P.forEach((q, i) => {
      const s = shots[i % Math.max(1, shots.length)]; const path = () => { x.beginPath(); q.forEach((p, j) => (j ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); }; const x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), y0 = Math.min(...q.map(p => p[1])), y1 = Math.max(...q.map(p => p[1])), pw = x1 - x0, ph = y1 - y0;
      x.save(); path(); x.clip(); x.fillStyle = [RUST, '#3a2f86', BLOOD, '#5a5078'][i]; x.fillRect(x0, y0, pw, ph);
      if (s && s.img) { const iw = s.img.width, ih = s.img.height, z = Math.max(pw / iw, ph / ih) * (iw < ih ? 1 : s.zoom || 1.5), sw = pw / z, sh = ph / z, sx = clamp(s.fx * iw - sw * (!s.word ? 0.5 : i % 2 ? 0.68 : 0.32), 0, iw - sw), sy = clamp(s.fy * ih - sh * (i && s.word ? 0.62 : 0.45), 0, ih - sh);   // the lettering takes the other side
      x.imageSmoothingQuality = 'high'; x.drawImage(s.img, sx, sy, sw, sh, x0, y0, pw, ph); }
      x.restore(); path(); x.lineWidth = 6; x.strokeStyle = PAPER; x.stroke();
      if (s && i < shots.length) { const im = s.word && lettering(s.word, Object.assign({ size: 150 }, STYLE[s.style] || STYLE.hit)); if (im) { const w = Math.min(pw * (i === 1 || i === 2 ? 0.56 : 0.42), im.width * 1.1), h = w * im.height / im.width; x.save(); x.translate(i % 2 ? x0 + w * 0.5 + 14 : x1 - w * 0.5 - 14, i === 0 ? y1 - h * 0.62 : y0 + h * 0.62); x.rotate(-0.05); x.drawImage(im, -w / 2, -h / 2, w, h); x.restore(); } if (s.text) caption(x, s.text, x0 + 20, i === 0 ? y0 + 74 : y1 - 62, 28, { left: true, max: pw * 0.6 }); }
    });
    // Last strip: the score
    x.fillStyle = BLOOD; x.beginPath(); x.moveTo(L, 1738); x.lineTo(Rr, 1702); x.lineTo(Rr, 1930); x.lineTo(L, 1930); x.closePath(); x.fill(); x.textAlign = 'left'; x.fillStyle = PAPER; x.font = '150px Anton'; x.fillText(d.score.toLocaleString('de-DE'), 80, 1896, 760); x.font = '700 29px "Space Grotesk"'; x.textAlign = 'right'; d.lines.slice(0, 4).forEach((l, i) => x.fillText(l, Rr - 32, 1774 + i * 42));
    x.textAlign = 'left'; x.fillStyle = '#c6e62e'; x.font = '700 30px "Space Grotesk"'; x.fillText('heusenstamm-enthusiasten.de', L, 1974); x.fillStyle = MUTE; x.font = '700 22px "Space Grotesk"'; x.textAlign = 'right'; x.fillText('jr-cade', Rr, 1972); return c;
  }
  return { create, lettering, STYLE, caption, page, INK, PAPER, BLOOD, ACID, RUST };
})();
