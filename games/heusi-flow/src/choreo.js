/* The fan block: HEUSI cards, the big flag and La Ola.
   Decoration only. game.js says when, World hands over the shape of the stand. */
const Choreo = (() => {
  'use strict';
  const T = THREE, { P } = Ink, { INK, BONE, BLOOD, LIME } = World, clamp = FlowSim.clamp, TAU = Math.PI * 2;
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const FONT = { H: ['1001', '1001', '1111', '1001', '1001'], E: ['1111', '1000', '1110', '1000', '1111'], U: ['1001', '1001', '1001', '1001', '1111'], S: ['1111', '1000', '1111', '0001', '1111'], I: ['1', '1', '1', '1', '1'] };
  const CARDS = { cols: 35, flip: 2.7, down: 5.2, end: 6 }, FLAG = { roll: 1.3, off: 6.6, end: 7.7, width: 22 };

  function create(scene, stand) {
    const { z: CZ, rows, radius, height } = stand;
    let kind = '', t = 0, calm = false;

    // ---- Cards: one per spectator, one more held at the chest in the first row -----------------------------
    const cells = []; let step = 0.0262; {
      const word = 'HEUSI', w = [...word].reduce((n, c) => n + FONT[c][0].length + 1, -1), lit = new Set(); let at = (CARDS.cols - w) >> 1;
      for (const c of word) { FONT[c].forEach((line, r) => [...line].forEach((b, i) => { if (b === '1') lit.add((4 - r) + ':' + (at + i)); })); at += FONT[c][0].length + 1; }
      for (let r = -1; r < rows; r++) for (let c = 0; c < CARDS.cols; c++) {
        const col = c - (CARDS.cols - 1) / 2, rad = r < 0 ? radius(0) - 0.7 : radius(r) - 0.45, q = Math.sin(c * 12.9 + r * 78.2) * 43758.5;
        cells.push({ col, rad, y: r < 0 ? height(0) + 1.1 : height(r) + 2.1, on: lit.has(r + ':' + c), wait: c / CARDS.cols * 0.5 + (q - Math.floor(q)) * 0.16, ph: (q - Math.floor(q)) * TAU });
      }
    }
    const cards = new T.InstancedMesh(P.plane(1, 1.5), Ink.material({ id: 1900, double: true, shade: 0.12 }), cells.length), dummy = new T.Object3D(), tone = [[BLOOD, BONE], [INK, LIME]].map(p => p.map(c => new T.Color(c)));
    cards.frustumCulled = cards.castShadow = cards.receiveShadow = cards.visible = false; cells.forEach((_, i) => cards.setColorAt(i, tone[0][0])); scene.add(cards);
    function drawCards() {
      // The mosaic only reads without heads in between: everybody stays behind the card while all of them are up
      if (t > 0.75 && t < CARDS.down + 0.1) duck.set(CARDS.cols / 2 * step, 25, 99, CZ); else duck.x = 0;
      cells.forEach((c, i) => {
        const up = ease((t - c.wait) / 0.28) * (1 - ease((t - CARDS.down - c.wait * 0.6) / 0.3)), turn = calm ? 0 : ease((t - CARDS.flip - c.wait * 1.3) / 0.34), sway = calm ? 0 : Math.sin(t * 5 + c.ph) * 0.03;
        const a = c.col * step; dummy.position.set(Math.sin(a) * c.rad, c.y - (1 - up) * 1.1 + sway, CZ - Math.cos(a) * c.rad); dummy.rotation.set(0, -a + turn * Math.PI, sway); dummy.scale.set(c.rad * step * 0.95, Math.max(0.001, up), 1); dummy.updateMatrix(); cards.setMatrixAt(i, dummy.matrix);
        cards.setColorAt(i, tone[turn < 0.5 ? 0 : 1][c.on ? 1 : 0]);
      });
      cards.instanceMatrix.needsUpdate = cards.instanceColor.needsUpdate = true;
    }

    // ---- Flag: over the heads from the last row down to the wall ---------------------------------------------
    const NU = 64, NV = 26, span = FLAG.width / 31, top = [radius(rows - 1) + 0.55, height(rows - 1) + 2.55], edge = [radius(0) - 0.4, height(0) + 2.5], hem = [radius(0) - 0.9, height(0) + 0.7];
    const path = v => { const k = Math.min(1, v / 0.8), h = Math.max(0, (v - 0.8) / 0.2); return [top[0] + (edge[0] - top[0]) * k + (hem[0] - edge[0]) * h, top[1] + (edge[1] - top[1]) * k + (hem[1] - edge[1]) * h, 1 - h]; };
    const geo = new T.PlaneGeometry(1, 1, NU, NV), pos = geo.attributes.position, uv = geo.attributes.uv; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) uv.setXY(j * (NU + 1) + i, i / NU, (path(j / NV)[1] - hem[1]) / (top[1] - hem[1]));
    P.raw(geo); const tex = World.canvasTex(2048, 704, () => {}), flag = new T.Mesh(geo, Ink.material({ map: tex, id: 1890, double: true, shade: 0.1, matt: true }));
    const rollG = new T.TorusGeometry(31, 0.34, 10, 40, span + 0.02); rollG.rotateZ(Math.PI / 2 - (span + 0.02) / 2); rollG.rotateX(-Math.PI / 2); const roll = new T.Mesh(P.raw(rollG), Ink.material({ color: 0x2a2140, id: 1891 }));
    for (const m of [flag, roll]) { m.frustumCulled = m.castShadow = m.receiveShadow = m.visible = false; scene.add(m); }
    function drawFlag() {
      const lo = ease((t - FLAG.off) / 1), hi = ease(t / FLAG.roll), wave = calm ? 0 : 1;
      for (let j = 0; j <= NV; j++) {
        const v = clamp(j / NV, lo, hi), [r, y, lift] = path(v);
        for (let i = 0; i <= NU; i++) {
          const u = i / NU, a = (u - 0.5) * span, bump = wave * (Math.sin(u * 17 + t * 2.6) * Math.sin(v * 8 - t * 3.1) * 0.2 + Math.sin(u * 41 - t * 4) * 0.05) * (0.35 + 0.65 * lift);
          pos.setXYZ(j * (NU + 1) + i, Math.sin(a) * (r - bump * 0.5), y + bump + 0.1, CZ - Math.cos(a) * (r - bump * 0.5));
        }
      }
      pos.needsUpdate = true; geo.computeVertexNormals();
      // Whoever stands under the cloth keeps the head and fists below it
      const [r, y] = path(hi); duck.x = span / 2 + 0.024; duck.y = r - 0.5; duck.z = path(lo)[0] + (lo > 0 ? 0 : 1); roll.visible = hi < 0.995; roll.position.set(0, y + 0.1, CZ); roll.scale.set(r / 31, 1 - hi * 0.6, r / 31);
    }
    /** Keep the name with the portrait: a phone crops the sides of the flag. */
    function paint(left, right, picture) {
      const name = left === 'LEGENDE' ? right : '';
      tex.redraw((x, w, h) => {
        const cx = w / 2, cy = h / 2, R = h * 0.47; x.fillStyle = BLOOD; x.fillRect(0, 0, w, h); x.fillStyle = INK;
        for (let i = 0; i < 28; i += 2) { const a = i / 28 * TAU, b = (i + 1) / 28 * TAU; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * w, cy + Math.sin(a) * w); x.lineTo(cx + Math.cos(b) * w, cy + Math.sin(b) * w); x.fill(); }
        x.fillStyle = LIME; x.fillRect(0, 0, w, 22); x.fillRect(0, h - 22, w, 22);
        World.blockText(x, name ? 'HEUSI' : left, cx - R - 345, cy + 14, 330, BONE, INK, 46, 610); World.blockText(x, name ? 'LEGENDE' : right, cx + R + 345, cy + 14, 330, BONE, INK, 46, 610);
        for (const [r, c] of [[R + 18, INK], [R, LIME], [R - 20, INK]]) { x.fillStyle = c; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill(); }
        if (picture) { x.save(); x.beginPath(); x.arc(cx, cy, R - 20, 0, TAU); x.clip(); x.drawImage(picture, cx - R, cy - R, R * 2, R * 2); x.restore(); }
        if (name) World.blockText(x, name, cx, cy + 182, 170, LIME, INK, 32, 650);
      });
    }

    const duck = Ink.look.uDuck.value.set(0, 0, 0, CZ), ola = Ink.look.uOla.value;
    const end = () => kind === 'wave' ? (calm ? 2 : 4) : (kind === 'flag' ? FLAG : CARDS).end;
    const stop = () => { kind = ''; duck.x = ola.y = 0; cards.visible = flag.visible = roll.visible = false; };
    return {
      /** tall: narrower cards, so the word fits an upright screen. Cards wait for the flag, the flag never waits. Returns whether the block takes part. */
      cards(o = {}) { if (kind) return false; kind = 'cards'; t = 0; calm = !!o.calm; step = o.tall ? 0.019 : 0.0262; cards.visible = true; drawCards(); return true; },
      wave(o = {}) { if (kind) return false; kind = 'wave'; t = 0; calm = !!o.calm; return true; },
      flag(left, right, picture, o = {}) { if (kind === 'flag') return false; stop(); kind = 'flag'; t = 0; calm = !!o.calm; paint(left, right, picture); flag.visible = true; drawFlag(); return true; },
      repaintFlag: paint, clear: stop,
      update(dt) {
        if (!kind) return; t += dt; if (t >= end()) return stop();
        if (kind === 'wave') ola.set(calm ? 0 : 1.36 * (1 - 2 * t / end()), this.busy, calm ? 0 : 1);
        else if (kind === 'flag') drawFlag(); else drawCards();
      },
      get kind() { return kind; }, get full() { return kind === 'flag' && t > FLAG.roll + 0.5 && t < FLAG.off; },
      /** 0..1: how busy the block is. Signs go down and nobody jumps with both hands on the cloth. */
      get busy() { return !kind ? 0 : ease(t / 0.4) * ease((end() - t) / 0.5); },
    };
  }
  return { create };
})();
