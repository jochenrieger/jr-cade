// Stages the lobby cover and the share card. Evaluate in the built game opened with ?test=1, poll until
// window.__cover is set, then save the frame at 1488 × 837 (cover.jpg) or 1200 × 630 (share card).
(() => {
  const g = window.__rs2, R = g.render;
  document.querySelector('[data-character=female]').click();
  g.start('frei');
  const S = g.sim, step = S.step.bind(S);
  S.step = () => {};   // the shell keeps drawing, this script owns the clock
  // Carve the ramp, hold GRIND into the coping and press Up twice for the 5-0: back trucks on the pipe, front skate up.
  let s = S.state, tap = false;
  for (let n = 0; n < 3600; n++) {
    const I = {}, d = Math.abs(s.s), rising = s.mode === 'ground' && s.u * s.s > 0;
    if (s.phase === 'ready') I.crouch = tap = !tap;
    else if (s.mode === 'ground') { I.crouch = d < 3; I.grind = rising && d > 6.2 && s.time > 3; }
    else if (s.mode === 'grind') { I.grind = true; const beat = Math.floor((s.lip.t - .05) / .08); I.up = beat === 0 || beat === 2; }
    step(1 / 60, I); s = S.state;
    for (const e of S.drainEvents()) R.event(e, s);
    R.frame(s, 1 / 60, false);
    if (s.mode === 'grind' && s.lip.trick === 'fiveo' && s.lip.t > .55) break;
  }
  const style = document.createElement('style');
  style.textContent = '#cabinet{grid-template-rows:0 1fr 0!important}#cabinet>header,#cabinet>footer{visibility:hidden!important;height:0!important;min-height:0!important;padding:0!important;border:0!important;overflow:hidden!important}#ghud,#pads{display:none!important}'
    + '#coverTitle{position:absolute;left:4%;bottom:8%;z-index:9;transform:rotate(-4deg);font-family:Anton,sans-serif;color:#0e0a1c;'
    + 'background:#f6efdf;border:5px solid #0e0a1c;box-shadow:9px 9px 0 #0e0a1c;padding:.18em .5em .1em;font-size:5.4vw;line-height:1;letter-spacing:.01em}'
    + '#coverTitle b{color:#e8315f;font-weight:400}#coverTitle small{display:block;font-size:.3em;letter-spacing:.06em;padding:.25em 0 .35em}';
  document.head.appendChild(style);
  const title = document.createElement('div');
  title.id = 'coverTitle';
  title.innerHTML = 'HEUSI ROLLERSKATE <b>2</b><small>EARN YOUR ALTITUDE · REAL PUMP PHYSICS</small>';
  document.getElementById('stage').appendChild(title);
  window.dispatchEvent(new Event('resize'));
  setTimeout(() => {
    const stage = document.getElementById('stage');
    R.resize(stage.clientWidth, stage.clientHeight, 2);
    R.debugStage({ yaw: -.95 * s.wall, rise: .02, dist: 5.9, fov: 34, y: .82, x: .68, at: .61 });
    setTimeout(() => { window.__cover = `staged ${s.lip.name} on wall ${s.wall}`; }, 400);
  }, 600);
  return 'staging';
})()
