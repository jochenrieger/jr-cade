// Runs inside the built page opened with ?test=1. Pilots one short run through the real loop and reports checks as JSON.
(async () => {
  const g = window.__rs2;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const allPass = {};
  const visible = (el) => Boolean(el && !el.hidden && el.offsetParent !== null);

  // Splash: the kept Rollschuhladen menu with character and mode choice
  allPass.splashVisible = visible($('menu')) && Boolean(document.querySelector('.shop-art'));
  allPass.splashCopy = document.querySelector('.shop-heading h1').textContent.includes('ROLLERSKATE 2')
    && document.querySelector('.shop-sign').textContent.includes('JR.DOING');
  allPass.threeModes = document.querySelectorAll('#menu .mode').length === 3;
  allPass.twoCharacters = document.querySelectorAll('#menu .character-choice').length === 2;

  // Start a score run through the hook
  allPass.starts = g.start('ruhm') === true;
  await sleep(250);
  const s = g.state();
  allPass.readyOnDeck = s.phase === 'ready' && Math.abs(s.s - RS2.Sim.RAMP.S_LIP) < 0.05;
  allPass.hudShown = visible($('ghud')) && !visible($('menu'));
  allPass.readyPrompt = visible($('readyPrompt'));

  // Pilot: crouch on the flat, extend in the transitions, tuck a thrown spin on higher airs
  const I = g.input;
  let frames = 0, sawPumpWindow = false, sawAir = false, nan = false, lastTime = 0;
  const t0 = performance.now();
  await new Promise((done) => {
    let tap = false;
    const tick = () => {
      const st = g.state();
      frames += 1;
      if (!Number.isFinite(st.pos.x + st.pos.y + st.pos.z + st.u + st.s + st.score)) nan = true;
      if (st.pumpWindow > 0) sawPumpWindow = true;
      if (st.phase === 'ready') { tap = !tap; I.crouch = tap; }
      else if (st.mode === 'ground') {
        I.crouch = Math.abs(st.s) < 3;
        I.left = Math.abs(st.s) > 8.6 && Math.sign(st.u) === Math.sign(st.s) && st.maxHeight > 1.2;
      } else if (st.mode === 'air') {
        sawAir = true;
        I.left = false;
        I.crouch = Math.abs(st.yawRate) > 0.5 && st.airTime < 0.45;
      } else { I.crouch = false; I.left = false; }
      lastTime = st.time;
      if (st.time > 20 || performance.now() - t0 > 40000) { I.crouch = false; I.left = false; done(); } else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const mid = g.state();
  allPass.loopAdvancesSim = lastTime > 15;
  allPass.noNaN = !nan;
  allPass.pumpWindowSeen = sawPumpWindow;
  allPass.gotAir = sawAir && mid.maxHeight > 0.3;
  allPass.scored = mid.score > 0;
  allPass.hudScore = Number($('gScore').textContent.replace(/\D/g, '')) > 0;
  allPass.timerCounts = Number($('gTimer').textContent) < 75;
  const p = g.render.project(mid.pos);
  allPass.projectOnScreen = Number.isFinite(p.x) && Number.isFinite(p.y);

  // Finish: fast-forward the sim outside the frame loop, then let the loop show the results
  for (let i = 0; i < 60 * 80 && g.state().phase !== 'done'; i += 1) g.sim.step(1 / 60, { crouch: false, left: false, right: false, up: false, down: false, grab: false, grind: false, brake: false });
  await sleep(2600);
  const end = g.state();
  allPass.finished = end.phase === 'done' && Boolean(end.result) && Number.isFinite(end.result.score);
  allPass.resultsShown = visible($('results'));
  $('menuBtn').click();
  await sleep(300);
  allPass.backToSplash = visible($('menu'));

  return JSON.stringify({ allPass, frames, maxHeight: end.result ? end.result.maxHeight : mid.maxHeight, score: end.result ? end.result.score : mid.score });
})()
