// Runs inside the built page opened with ?test=1. agent-browser allows one call 30 s: keep the whole script below 26 s.
// Pilots one short run through the real loop and reports checks as JSON.
(async () => {
  const g = window.__rs2;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const allPass = {};
  const visible = (el) => Boolean(el && !el.hidden && el.offsetParent !== null);

  while ($('startBtn').disabled) await new Promise(requestAnimationFrame);
  const title = () => g.render.debugTitle();
  const field = $('playerName');
  const enterName = (value) => {
    field.focus();
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  allPass.splashVisible = visible($('menu')) && visible($('world')) && title().mix === 1 && g.state().phase === 'ready';
  allPass.splashCopy = document.querySelector('#menu h1').textContent.trim().replace(/\s+/g, ' ') === 'HEUSI ROLLERSKATE 2'
    && document.querySelector('a.brand').href === 'https://www.heusenstamm-enthusiasten.de/';
  allPass.splashFits = $('menu').scrollHeight <= innerHeight && [...document.querySelectorAll('header button, header a, #menu button, #menu input')].filter(visible).every((el) => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.width >= 44 && r.height >= 44;
  });

  // The runner opens the same origin again for the phone pass.
  const nickname = 'Billie';
  if (innerWidth === 390) allPass.nameRestored = field.value === nickname && title().sign === nickname;
  enterName('');
  allPass.neutralSign = title().sign === 'GO!';
  enterName('  <Billie> ');
  const muted = $('muteBtn').getAttribute('aria-pressed');
  const typed = ['KeyB', 'KeyR', 'Space', 'ArrowLeft', 'KeyA', 'KeyS', 'KeyD', 'KeyF'].map((code) => field.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code })));
  allPass.typingIsIsolated = typed.every(Boolean) && g.ui === 'menu' && $('muteBtn').getAttribute('aria-pressed') === muted;
  field.blur();
  allPass.nameAndSign = field.maxLength === 14 && field.value === nickname && title().sign === nickname
    && JSON.parse(localStorage.getItem('heusi-rollerskate-2:v1')).playerName === nickname;
  const modes = [...document.querySelectorAll('#menu [data-mode]')];
  const notes = new Set();
  for (const button of modes) {
    button.click();
    if (button.getAttribute('aria-pressed') === 'true') notes.add($('modeNote').textContent);
  }
  allPass.threeModes = modes.map(b => b.dataset.mode).join() === 'ruhm,hoehe,frei' && notes.size === 3 && !notes.has('');
  const skaters = [...document.querySelectorAll('#menu [data-character]')];
  allPass.twoCharacters = skaters.length === 2 && skaters.every((button) => {
    button.click();
    return button.getAttribute('aria-pressed') === 'true' && title().character === button.dataset.character;
  });
  modes[0].click();
  $('startBtn').click();
  allPass.startButton = g.ui === 'playing' && g.state().phase === 'ready';
  $('pauseBtn').click();
  $('pauseHelp').click();
  allPass.pauseHelp = visible($('help')) && !visible($('paused'));
  $('closeHelpTop').click();
  $('quitBtn').click();

  // Help and settings describe the current controls
  $('howBtn').click();
  allPass.helpMentions180 = visible($('help')) && $('helpKeys').parentElement.textContent.includes('180');
  allPass.helpMedals = Object.values(RS2.Sim.MEDALS).every((v) => $('helpMedals').textContent.includes(v.toLocaleString('en-US')));
  allPass.helpNeedle = /let go to stop.*needle in green/i.test($('helpNeedle').textContent);
  allPass.noOldRules = !/too late|flow assist|current half turn/i.test($('cabinet').textContent);
  $('closeHelp').click();
  allPass.helpCoping = /grind/i.test($('helpCoping').parentElement.textContent) && /plant/i.test($('helpCoping').parentElement.textContent);
  allPass.actionButtons = [...document.querySelectorAll('.pad-acts [data-in]')].map((b) => b.dataset.in).join() === 'legs,grab,plant,grind,crouch';
  $('bookBtn').click();
  allPass.trickBook = visible($('book')) && document.querySelectorAll('#bookList li').length === Object.keys(RS2.Sim.TRICKS).length
    && $('bookCount').textContent === document.querySelectorAll('#bookList li.done').length + ' / ' + Object.keys(RS2.Sim.TRICKS).length;
  $('closeBook').click();
  const levels = [...document.querySelectorAll('#settings [name=landingHelp]')];
  const storedHelp = () => JSON.parse(localStorage.getItem('heusi-rollerskate-2:v1')).help;
  allPass.landingHelp = levels.map((el) => el.value).join() === 'easy,real,pure' && levels[1].checked;
  for (const level of [levels[2], levels[0], levels[1]]) {
    level.click();
    g.start('frei');
    if (storedHelp() !== level.value || g.state().help !== level.value) allPass.landingHelp = false;
    $('pauseBtn').click();
    $('quitBtn').click();
  }
  modes[0].click();
  allPass.touch180Label = [...document.querySelectorAll('#pads [data-in=left], #pads [data-in=right]')].every((b) => b.textContent.includes('180'));

  // A soft keyboard can send Enter without a physical key code.
  field.focus();
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  allPass.starts = g.ui === 'playing';
  await sleep(700);
  allPass.gameplayCamera = title().mix === 0;
  allPass.readyName = $('readyName').textContent === nickname;
  const rider = g.render.project(g.state().pos);
  const meter = $('heightMeter').getBoundingClientRect();
  allPass.readyRiderClear = rider.visible && (rider.x < meter.left || getComputedStyle($('heightMeter')).visibility === 'hidden');
  const s = g.state();
  allPass.readyOnDeck = s.phase === 'ready' && Math.abs(s.s - RS2.Sim.RAMP.S_LIP) < 0.05;
  allPass.hudShown = visible($('ghud')) && !visible($('menu'));
  allPass.readyPrompt = visible($('readyPrompt'));

  if (visible($('pads'))) {
    const pads = [...document.querySelectorAll('#pads [data-in]')].map((b) => b.getBoundingClientRect());
    allPass.padsFit = pads.every((r, i) => r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
      && pads.every((o, j) => i === j || r.right <= o.left || o.right <= r.left || r.bottom <= o.top || o.bottom <= r.top));
  }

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
      if (st.time > 5 || performance.now() - t0 > 40000) { I.crouch = false; I.left = false; done(); } else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const mid = g.state();
  allPass.loopAdvancesSim = lastTime > 4;
  allPass.noNaN = !nan;
  allPass.pumpWindowSeen = sawPumpWindow;
  allPass.gotAir = sawAir && mid.maxHeight > 0.3;
  allPass.scored = mid.score > 0;
  allPass.hudScore = Number($('gScore').textContent.replace(/\D/g, '')) > 0;
  allPass.timerCounts = Number($('gTimer').textContent) < 90;
  const p = g.render.project(mid.pos);
  allPass.projectOnScreen = Number.isFinite(p.x) && Number.isFinite(p.y);

  // Last trick, outro, results: the clock runs down outside the frame loop, the rest plays at normal speed
  const until = async (test, ms) => { const end = performance.now() + ms; while (performance.now() < end) { if (test()) return true; await new Promise(requestAnimationFrame); } return false; };
  const key = (type, code, repeat = false) => window.dispatchEvent(new KeyboardEvent(type, { code, repeat, bubbles: true, cancelable: true }));
  const stored = () => JSON.parse(localStorage.getItem('heusi-rollerskate-2:v1'));
  allPass.ninetySeconds = RS2.Sim.TUNING.RUN_TIME === 90 && !/\b75\b/.test($('cabinet').textContent.replace($('results').textContent, ''))
    && document.querySelector('#menu [data-mode=ruhm]').textContent.trim() === '90 Seconds of Fame';
  for (let i = 0; i < 60 * 100 && g.state().timeLeft > 0.4; i += 1) { g.sim.step(1 / 60, {}); g.sim.drainEvents(); }
  g.state().score = Math.round(stored().score.ruhm) + 1000; // a new best, also on the second page load
  const story = [], drainRun = g.sim.drainEvents;
  g.sim.drainEvents = () => { const list = drainRun(); for (const e of list) story.push(e.type); return list; };
  const tellRender = g.render.outro, issues = [];
  g.render.outro = (o) => { if (o) issues.push(o.issue); return tellRender(o); };
  allPass.lastTrick = await until(() => $('gTimer').textContent === 'LAST TRICK', 3000);
  key('keydown', 'Space'); // held into the outro
  allPass.outroStarts = await until(() => g.state().phase === 'outro', 12000);
  await sleep(50);
  allPass.savedAtLock = stored().score.ruhm === g.state().result.score && !visible($('results'));
  const locked = JSON.stringify(g.state().result);
  for (let i = 0; i < 5; i += 1) { key('keydown', 'Space', true); await sleep(60); }
  allPass.heldKeyKeepsOutro = g.state().phase === 'outro';
  key('keyup', 'Space');
  let tooSoon = false;
  await until(() => { if (visible($('results')) && !story.includes('pose')) tooSoon = true; return visible($('results')); }, 8000);
  allPass.resultsAfterPose = !tooSoon && story.indexOf('lastTrick') < story.indexOf('finish') && story.indexOf('finish') < story.indexOf('pose') && story.includes('outroEnd');
  const coverOnPage = () => visible($('resCover')) && document.querySelectorAll('#coverSlot canvas').length === 1 && visible($('saveCover')) && $('outro').hidden;
  allPass.coverOnPage = await until(coverOnPage, 900);
  const end = g.state();
  allPass.finished = end.phase === 'done' && Boolean(end.result) && Number.isFinite(end.result.score) && JSON.stringify(end.result) === locked;
  allPass.resultsShown = visible($('results')) && $('resTitle').textContent.includes(nickname) && $('resScore').textContent === end.result.score.toLocaleString('en-US');
  g.render.outro = tellRender;
  const run = stored().runs;
  allPass.issueNumber = run >= 1 && issues.length >= 2 && issues.every((n) => n === run) && $('resIssue').textContent === String(run)
    && document.querySelector('#coverSlot canvas').getAttribute('aria-label').startsWith(`Cover of issue ${run}:`);

  // Bests survive a restart in the outro, a fresh key skips it, Free Skate has none
  const toLock = async (score) => {
    g.start('ruhm');
    for (let i = 0; i < 300 && g.state().phase === 'ready'; i += 1) g.sim.step(1 / 60, { crouch: i % 2 === 0 });
    g.state().score = score;
    g.state().timeLeft = 0.05;
    for (let i = 0; i < 900 && g.state().phase !== 'outro'; i += 1) g.sim.step(1 / 60, {});
    return until(() => document.body.classList.contains('outro'), 500); // the page has heard of the lock
  };
  const high = end.result.score + 5000;
  allPass.restartInOutro = await toLock(high);
  key('keydown', 'Backspace');
  allPass.restartInOutro &&= g.state().phase === 'ready' && $('outro').hidden && !document.body.classList.contains('outro') && stored().score.ruhm >= high;
  allPass.freshKeySkips = await toLock(0);
  await sleep(200);
  key('keydown', 'Space'); key('keyup', 'Space');
  await sleep(600);
  allPass.earlyKeyKeepsOutro = g.state().phase === 'outro' && !visible($('results'));
  key('keydown', 'Space'); key('keyup', 'Space');
  allPass.freshKeySkips &&= await until(() => visible($('results')), 400) && g.state().outro.stage !== 'pose';
  allPass.skippedCover = await until(coverOnPage, 700);
  // Zero falls into the descent: the cover still shows the apex of that air
  g.start('ruhm');
  g.sim._place(RS2.Sim.RAMP.S_LIP - 0.05, 7.6, 1);
  for (let i = 0; i < 90 && !(g.state().mode === 'air' && g.state().vel.y < 1.2); i += 1) g.sim.step(1 / 60, {});
  g.state().timeLeft = 0.35;
  allPass.coverIsTheApex = await until(() => g.state().phase === 'outro', 3000) && g.coverAir > 0.93 * g.state().result.maxHeight;
  g.start('frei');
  for (let i = 0; i < 300 && g.state().phase === 'ready'; i += 1) g.sim.step(1 / 60, { crouch: i % 2 === 0 });
  $('pauseBtn').click();
  $('quitBtn').click();
  allPass.freeSkateHasNoOutro = visible($('results')) && $('outro').hidden && !visible($('resCover')) && !visible($('saveCover'));
  await sleep(400);
  $('menuBtn').click();
  await sleep(300);
  allPass.backToSplash = visible($('menu')) && title().mix === 1 && g.state().phase === 'ready';
  $('hallBtn').click();
  allPass.personalBests = visible($('bests')) && $('bestsTitle').textContent.includes(nickname) && $('bestsList').children.length > 0;
  $('closeBests').click();

  // Pump help: a rider who only drops in still gets an air. Then a real tap on the arrow key turns the rider around.
  g.start('frei');
  await sleep(100);
  key('keydown', 'Space'); key('keyup', 'Space'); // shorter than a frame
  allPass.shortTapDropsIn = await until(() => g.state().phase === 'run', 1000);
  if ('cue' in g.state()) {
    for (let i = 0; i < 180 && g.state().mode !== 'air'; i += 1) g.sim.step(1 / 60, {}); // three seconds of the wait, at once
    allPass.noInputAir = await until(() => g.state().mode === 'air' && g.state().apex > 0.2, 15000);
    if ('spin' in g.state()) { // the key goes down in the air and stays down past the landing
      const drain = g.sim.drainEvents, seen = [];
      g.sim.drainEvents = () => { const list = drain(); seen.push(...list); return list; };
      allPass.airPadLabel = await until(() => $('padLeft').textContent === 'SPIN', 500);
      key('keydown', 'ArrowLeft');
      allPass.needleShown = await until(() => visible($('spinRing')) && /rotate/.test($('spinNeedle').style.transform) && $('spinRing').dataset.grade === g.state().spin.grade, 500);
      await until(() => g.state().mode !== 'air', 5000);
      const land = seen.find((e) => e.type === 'land' || e.type === 'bail');
      allPass.heldTurnIsNotClean = Boolean(land && (land.type === 'bail' || (land.turning && land.quality === 'sketchy')));
      allPass.landingResult = (land.type === 'bail' ? /OFF/.test($('tags').textContent) : visible($('lipLine')) && /SKETCHY/.test($('lipExit').textContent)) && !visible($('needles'));
      await sleep(700);
      allPass.noStoredTurn = !seen.some((e) => e.type === 'pivot') && !g.state().pivot.active;
      key('keyup', 'ArrowLeft');
      g.dispatch({ type: 'land', quality: 'sketchy', clean: false, points: 0, height: 1, tricks: [], impact: 0.3, spinErr: 27.4, flipErr: 0, turning: false, rotation: { yaw: 180, flips: 0 } });
      allPass.sketchyLabel = $('lipExit').textContent === 'SKETCHY 27° OFF' && $('tags').childElementCount === 0 && $('words').childElementCount === 0;
      g.sim.drainEvents = drain;
    }
    allPass.cueStripShown = await until(() => visible($('cueStrip')), 8000);
  }
  // A high air at normal speed, first straight, then with a held spin. The way up to speed runs outside the frame loop.
  const highAir = async (apex) => {
    g.start('frei');
    for (let i = 0; i < 60 * 90; i += 1) {
      const st = g.state(), run = st.phase === 'run';
      if (run && st.mode === 'air' && st.apex >= apex && st.airTime < 0.06) break;
      g.sim.step(1 / 60, { crouch: run ? st.mode === 'ground' && Math.abs(st.s) < 4.5 : i % 2 === 0 });
      g.sim.drainEvents();
    }
    return g.state().mode === 'air' && g.state().apex >= apex;
  };
  const quietParts = ['trickStrip', 'pumpChips', 'words', 'tags', 'countdown'];
  const speaks = () => quietParts.some((id) => $(id).childElementCount && getComputedStyle($(id)).visibility !== 'hidden')
    || ['coachBubble', 'lipLine', 'lipMeter'].some((id) => visible($(id)));
  allPass.straightHighAir = await highAir(2.5);
  let slowed = false, tagged = false;
  await until(() => { if (g.state().mode !== 'air') return true; slowed ||= g.slow.rate !== 1; tagged ||= Boolean(document.querySelector('#words .height-tag')); return false; }, 5000);
  allPass.noAirSlowmo = !slowed;
  allPass.straightAirTag = tagged;
  allPass.spinHighAir = await highAir(2);
  key('keydown', 'ArrowLeft');
  let held = true, noisy = false, needle = 0;
  await until(() => {
    const st = g.state();
    if (st.mode !== 'air') return true;
    if (held && st.spin.stop >= 355) { key('keyup', 'ArrowLeft'); held = false; }
    if (st.spin.dir && visible($('spinRing'))) needle += 1;
    if ($('ghud').classList.contains('quiet') ? speaks() : needle) noisy = true;
    return false;
  }, 5000);
  if (held) key('keyup', 'ArrowLeft');
  allPass.onlyNeedleInSpin = needle > 5 && !noisy;
  await until(() => visible($('lipLine')), 300);
  allPass.composedLanding = visible($('lipLine')) && /360.* m/.test($('lipNames').textContent) && /^\+/.test($('lipPoints').textContent) && visible($('lipExit'))
    && ['words', 'tags', 'trickStrip'].every((id) => !$(id).childElementCount);

  // A restart in the middle of a held spin brings the HUD back at once
  await highAir(2);
  key('keydown', 'ArrowLeft');
  await until(() => $('ghud').classList.contains('quiet'), 500);
  key('keydown', 'Backspace');
  await sleep(50);
  allPass.restartEndsQuiet = g.state().phase === 'ready' && !$('ghud').classList.contains('quiet') && getComputedStyle($('gPending')).visibility === 'visible' && getComputedStyle($('scoreBox')).visibility === 'visible';
  key('keyup', 'ArrowLeft');

  // Every fifth clean landing in a row: one short slow beat on the ramp
  g.start('frei');
  key('keydown', 'Space'); key('keyup', 'Space');
  await until(() => g.state().phase === 'run' && g.state().mode === 'ground', 2000);
  const clean = () => g.dispatch({ type: 'land', quality: 'clean', clean: true, points: 10, height: 1, tricks: [], impact: 0.2, spinErr: 0, flipErr: 0, turning: false, rotation: { yaw: 0, flips: 0 } });
  for (let i = 0; i < 4; i += 1) clean();
  const early = g.slow.left;
  clean();
  allPass.fifthLandingBeat = early === 0 && (matchMedia('(prefers-reduced-motion:reduce)').matches || g.slow.left > 0.2)
    && await until(() => g.slow.left === 0 && g.slow.rate === 1, 600);
  if ('pivot' in g.state()) {
    await until(() => g.state().mode === 'ground' && Math.abs(g.state().s) < 2, 8000);
    const before = g.state().fakie;
    key('keydown', 'ArrowLeft'); key('keyup', 'ArrowLeft');
    allPass.tapTurns = await until(() => g.state().fakie !== before, 500);
    allPass.fakieBadge = await until(() => g.state().fakie && visible($('gFakie')), 8000);
  }
  // Every key reaches the sim as its own flag
  const flags = { KeyF: 'grind', KeyX: 'grind', KeyD: 'plant', KeyS: 'grab', KeyA: 'legs' };
  const letters = ['grind', 'plant', 'grab', 'legs'];
  const step = g.sim.step;
  let got = {};
  g.sim.step = (dt, input) => { got = { ...input }; };
  allPass.keyMap = true;
  for (const [code, flag] of Object.entries(flags)) {
    key('keydown', code);
    if (!await until(() => got[flag] && letters.filter((n) => got[n]).length === 1, 500)) allPass.keyMap = false;
    key('keyup', code);
    await until(() => !got[flag], 500);
  }
  key('keydown', 'KeyG');
  await sleep(60);
  allPass.noGrabOnG = letters.every((n) => !got[n]);
  key('keyup', 'KeyG');
  if (g.state().lip) { // an armed coping key owns the arrows before the contact
    const lip = g.state().lip, before = lip.pending;
    lip.pending = 'slide';
    allPass.pendingSlideLabels = await until(() => ['padUp', 'padDown', 'padRight'].map((id) => $(id).textContent).join() === 'BACKSLIDE,FASTSLIDE,BS SLIDE', 500);
    lip.pending = 'grind';
    allPass.pendingGrindLabels = await until(() => ['padUp', 'padDown', 'padRight'].map((id) => $(id).textContent).join() === 'AXLE,SOUL,', 500);
    if (before === undefined) delete lip.pending; else lip.pending = before;
  }
  g.sim.step = step;

  // An arrow held through every touchdown bails sooner or later. Runs outside the frame loop.
  const free = RS2.Sim.create({ mode: 'frei', help: 'real' });
  let bails = 0;
  for (let i = 0; i < 60 * 60; i += 1) {
    const st = free.state, run = st.phase === 'run';
    free.step(1 / 60, { crouch: run ? st.mode === 'ground' && Math.abs(st.s) < 4.5 : i % 2 === 0, left: st.mode === 'air' });
    bails += free.drainEvents().filter((ev) => ev.type === 'bail' && ev.reason === 'rotation').length;
  }
  allPass.heldArrowCanBail = bails > 0;

  // A held grind shows the release ring, let go in green it ends with a line and lands in the trick book
  if ('lip' in g.state()) {
    g.start('frei');
    await sleep(50);
    key('keydown', 'Space'); key('keyup', 'Space');
    await until(() => g.state().phase === 'run', 1000);
    key('keydown', 'KeyF');
    allPass.releaseRing = await until(() => g.state().lip.kind === 'grind' && visible($('lipMeter')) && $('lipName').textContent.includes('50-50'), 15000);
    allPass.quietCoping = !['trickStrip', 'pumpChips', 'words', 'tags', 'lipLine'].some((id) => visible($(id)) && $(id).childElementCount && getComputedStyle($(id)).visibility !== 'hidden');
    let hints = 0;
    await until(() => { hints = Math.max(hints, visible($('lipHint')) + visible($('coachBubble'))); return g.state().lip.inGreen; }, 4000);
    allPass.oneCopingHint = hints <= 1;
    key('keyup', 'KeyF');
    allPass.copingLine = await until(() => visible($('lipLine')) && $('lipNames').textContent.includes('50-50'), 2000);
    allPass.perfectExit = $('lipExit').textContent === 'PERFECT EXIT';
    allPass.trickSaved = JSON.parse(localStorage.getItem('heusi-rollerskate-2:v1')).tricks.includes('fifty');
  }
  g.start('ruhm');
  allPass.restartIsInstant = g.state().phase === 'ready' && visible($('ghud')) && title().mix === 0;

  // Restart lives on Backspace, away from the trick keys: R does nothing
  const before = g.sim;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', bubbles: true, cancelable: true }));
  allPass.rDoesNotRestart = g.sim === before;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backspace', bubbles: true, cancelable: true }));
  allPass.backspaceRestarts = g.sim !== before && g.state().phase === 'ready';

  return JSON.stringify({ allPass, frames, maxHeight: end.result ? end.result.maxHeight : mid.maxHeight, score: end.result ? end.result.score : mid.score });
})()
