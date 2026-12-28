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

  // Help and settings describe the current controls
  $('howBtn').click();
  allPass.helpMentions180 = visible($('help')) && $('helpTurn').textContent.includes('180') && /180/.test($('footerHint').textContent);
  allPass.helpMedals = Object.values(RS2.Sim.MEDALS).every((v) => $('helpMedals').textContent.includes(v.toLocaleString('en-US')));
  allPass.helpSpin = /in the air for a 180/.test($('helpAir').parentElement.textContent);
  $('closeHelp').click();
  allPass.helpCoping = /grind/i.test($('helpCoping').parentElement.textContent) && /plant/i.test($('helpCoping').parentElement.textContent);
  allPass.plantButton = visible($('pads')) || Boolean(document.querySelector('#pads [data-in=plant]'));
  $('bookBtn').click();
  allPass.trickBook = visible($('book')) && document.querySelectorAll('#bookList li').length === Object.keys(RS2.Sim.TRICKS).length
    && $('bookCount').textContent === document.querySelectorAll('#bookList li.done').length + ' / ' + Object.keys(RS2.Sim.TRICKS).length;
  $('closeBook').click();
  allPass.flowAssistLabel = document.querySelector('label[for=assistMode]').textContent.includes('Flow assist');
  allPass.touch180Label = [...document.querySelectorAll('#pads [data-in=left], #pads [data-in=right]')].every((b) => b.textContent.includes('180'));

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
      if (st.time > 10 || performance.now() - t0 > 40000) { I.crouch = false; I.left = false; done(); } else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const mid = g.state();
  allPass.loopAdvancesSim = lastTime > 8;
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

  // Flow assist: a rider who only drops in still gets an air. Then a real tap on the arrow key turns the rider around.
  const until = async (test, ms) => { const end = performance.now() + ms; while (performance.now() < end) { if (test()) return true; await new Promise(requestAnimationFrame); } return false; };
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  g.start('frei');
  await sleep(100);
  key('keydown', 'Space'); key('keyup', 'Space'); // shorter than a frame
  allPass.shortTapDropsIn = await until(() => g.state().phase === 'run', 1000);
  if ('cue' in g.state()) {
    allPass.noInputAir = await until(() => g.state().mode === 'air' && g.state().apex > 0.2, 15000);
    if ('spin' in g.state()) { // the key goes down in the air and stays down past the landing
      const drain = g.sim.drainEvents, seen = [];
      g.sim.drainEvents = () => { const list = drain(); seen.push(...list); return list; };
      allPass.airPadLabel = await until(() => $('padLeft').textContent === 'SPIN', 500);
      key('keydown', 'ArrowLeft');
      allPass.spinReadout = await until(() => visible($('spinOut')) && /°/.test($('spinTurn').textContent), 500);
      await until(() => g.state().mode !== 'air', 5000);
      const land = seen.find((e) => e.type === 'land' || e.type === 'bail');
      allPass.airSpinLands = Boolean(land && land.type === 'land' && land.rotation.yaw >= 180);
      await sleep(700);
      allPass.noStoredTurn = !seen.some((e) => e.type === 'pivot') && !g.state().pivot.active;
      key('keyup', 'ArrowLeft');
      g.dispatch({ type: 'flipBlocked', need: 1.5, late: true }); // a refusal right at the touchdown stays readable
      await sleep(400);
      allPass.lateOnGround = g.state().mode === 'ground' && visible($('spinLate')) && !/FLIPS NEED/.test($('tags').textContent);
      g.sim.drainEvents = drain;
    }
    allPass.cueStripShown = await until(() => visible($('cueStrip')), 8000);
  }
  if ('pivot' in g.state()) {
    await until(() => g.state().mode === 'ground' && Math.abs(g.state().s) < 2, 8000);
    const before = g.state().fakie;
    key('keydown', 'ArrowLeft'); key('keyup', 'ArrowLeft');
    allPass.tapTurns = await until(() => g.state().fakie !== before, 500);
    allPass.fakieBadge = await until(() => g.state().fakie && visible($('gFakie')), 8000);
  }
  // Every key reaches the sim as its own flag
  const flags = { KeyF: 'grind', KeyX: 'grind', KeyD: 'plant', KeyS: 'grab', KeyG: 'grab' };
  const step = g.sim.step;
  let got = {};
  g.sim.step = (dt, input) => { got = { ...input }; };
  allPass.keyMap = true;
  for (const [code, flag] of Object.entries(flags)) {
    key('keydown', code);
    if (!await until(() => got[flag] && ['grind', 'plant', 'grab'].filter((n) => got[n]).length === 1, 500)) allPass.keyMap = false;
    key('keyup', code);
    await until(() => !got[flag], 500);
  }
  g.sim.step = step;

  // A held grind shows the release ring, let go in green it ends with a line and lands in the trick book
  if ('lip' in g.state()) {
    g.start('frei');
    await sleep(50);
    key('keydown', 'Space'); key('keyup', 'Space');
    await until(() => g.state().phase === 'run', 1000);
    key('keydown', 'KeyF');
    allPass.releaseRing = await until(() => g.state().lip.kind === 'grind' && visible($('lipMeter')) && $('lipName').textContent.includes('50-50'), 15000);
    await until(() => g.state().lip.inGreen, 4000);
    key('keyup', 'KeyF');
    allPass.copingLine = await until(() => visible($('lipLine')) && $('lipNames').textContent.includes('50-50'), 2000);
    allPass.perfectExit = $('lipExit').textContent === 'PERFECT EXIT';
    allPass.trickSaved = JSON.parse(localStorage.getItem('heusi-rollerskate-2:v1')).tricks.includes('fifty');
  }
  g.start('ruhm');
  allPass.restartIsInstant = g.state().phase === 'ready' && visible($('ghud'));

  return JSON.stringify({ allPass, frames, maxHeight: end.result ? end.result.maxHeight : mid.maxHeight, score: end.result ? end.result.score : mid.score });
})()
