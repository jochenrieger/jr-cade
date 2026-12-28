// Stages the lobby cover and the share card. Evaluate in the built game opened with ?test=1, poll until
// window.__cover is set, then save the frame at 1488 × 837 (cover.jpg) or 1200 × 630 (share card).
(() => {
  const g = window.__rs2;
  const I = g.input;
  g.start('frei');
  let tap = false;
  const t0 = performance.now();
  const pilot = setInterval(() => {
    const s = g.state();
    if (s.phase === 'ready') { tap = !tap; I.crouch = tap; return; }
    // Pump every wall, then brake on the way up the right wall so the skates reach the coping slowly, carving
    // sideways: that is the entry for a coping grind, the one pose where the skater stands upright above the ramp.
    const rising = s.mode === 'ground' && s.s > 3 && s.u > 0;
    const lip2 = s.u * s.u - 2 * 9.81 * (4.5 - s.pos.y);
    I.crouch = s.mode === 'ground' && Math.abs(s.s) < 3;
    I.brake = rising && lip2 > 24;
    I.down = rising && s.z < 4.5;
    I.grind = rising || s.mode === 'grind';
    I.grab = false;
    const hero = s.mode === 'grind' && s.wall > 0 && s.grind.length > 0.5;
    if (hero || performance.now() - t0 > 55000) {
      clearInterval(pilot);
      g.sim.step = () => {};
      const style = document.createElement('style');
      style.textContent = '#cabinet{grid-template-rows:0 1fr 0!important}#cabinet>header,#cabinet>footer{visibility:hidden!important;height:0!important;min-height:0!important;padding:0!important;border:0!important;overflow:hidden!important}#ghud,#pads{display:none!important}'
        + '#coverTitle{position:absolute;left:4%;bottom:7%;z-index:9;transform:rotate(-4deg);font-family:Anton,sans-serif;color:#161224;'
        + 'background:#FFFDF5;border:5px solid #161224;box-shadow:9px 9px 0 #161224;padding:.18em .5em .1em;font-size:5.6vw;line-height:1;letter-spacing:.01em}'
        + '#coverTitle b{color:#FF3B6B;font-weight:400}#coverTitle small{display:block;font-size:.3em;letter-spacing:.06em;padding:.25em 0 .35em;color:#161224}';
      document.head.appendChild(style);
      const title = document.createElement('div');
      title.id = 'coverTitle';
      title.innerHTML = 'HEUSI ROLLERSKATE <b>2</b><small>EARN YOUR ALTITUDE · REAL PUMP PHYSICS</small>';
      document.getElementById('stage').appendChild(title);
      window.dispatchEvent(new Event('resize'));
      // Close in on the skater: render at double density, then scale the canvas around the point that puts the
      // skates at 66 % / 62 % of the frame, so the hero fills the cover without losing sharpness.
      setTimeout(() => {
        const stage = document.getElementById('stage'), world = document.getElementById('world');
        const w = stage.clientWidth, h = stage.clientHeight, k = 1.5;
        g.render.resize(w, h, 2);
        const at = g.render.project(s.pos);
        const clamp = (v, max) => Math.max(0, Math.min(max, v)); // keep the scaled canvas covering the frame
        const ox = clamp((0.66 * w - k * at.x) / (1 - k), w), oy = clamp((0.62 * h - k * at.y) / (1 - k), h);
        stage.style.overflow = 'hidden';
        world.style.transformOrigin = `${ox}px ${oy}px`;
        world.style.transform = `scale(${k})`;
        setTimeout(() => { window.__cover = `staged ${s.mode} ${s.grind.length.toFixed(2)} m`; }, 400);
      }, 900);
    }
  }, 4);
  return 'piloting';
})()
