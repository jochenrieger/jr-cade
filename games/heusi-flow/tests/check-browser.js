/* Evaluated in the built page opened with ?test=1 (and &touch for the thumb layout). Drives menu, keys, buttons and a
   whole piloted run frame by frame. Clears this game's saved data first. Returns JSON for
   tools/test_heusi_flow.py. */
(() => {
  const g = window.__flow, checks = {}, $ = id => document.getElementById(id), shown = id => !$(id).hidden;
  const key = (code, type = 'keydown') => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
  const tap = code => { key(code); key(code, 'keyup'); }, click = sel => document.querySelector(sel).click();
  const fits = () => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight;
  const inside = sel => [...document.querySelectorAll(sel)].filter(b => b.offsetParent).every(b => { const r = b.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; });
  const touch = document.body.classList.contains('touch'), bright = () => { const c = $('world'), d = document.createElement('canvas'); d.width = 64; d.height = 36; g.draw(0); const x = d.getContext('2d'); x.drawImage(c, 0, 0, 64, 36); const p = x.getImageData(0, 0, 64, 36).data, seen = new Set(); for (let i = 0; i < p.length; i += 4) seen.add((p[i] >> 5) * 64 + (p[i + 1] >> 5) * 8 + (p[i + 2] >> 5)); return seen.size; };
  for (const k of Object.keys(localStorage)) if (k.startsWith('heusi-flow-')) localStorage.removeItem(k);
  g.hall.length = 0; g.memory.lessons.length = 0; g.memory.kern = false; g.manual = true;

  // ---- menu ------------------------------------------------------------------------------------
  g.menu();
  checks.menuFirst = g.state === 'menu' && shown('menu') && shown('pip') && !shown('hud') && !shown('touch');
  checks.menuFits = fits() && inside('#menu button, #menu a, #menu input');
  checks.pictureDrawn = bright() > 12;
  checks.georgeo = /Georgeo/.test($('pip').textContent) && $('pip').querySelector('img').naturalWidth === 332;
  const nameInput = $('castName'), names = [nameInput.value]; for (let i = 0; i < 2; i++) { tap('ArrowRight'); names.push(nameInput.value); } tap('ArrowRight');
  checks.threeRiders = new Set(names).size === 3 && nameInput.value === names[0];
  for (const [sheet, sel] of [['help', '[data-do=help]'], ['settings', '[data-do=settings]'], ['hall', '[data-do=hall]']]) {
    click('#menu ' + sel); checks[sheet + 'Opens'] = g.sheet === sheet && shown(sheet) && !shown('menu') && $(sheet).contains(document.activeElement);
    checks[sheet + 'Fits'] = document.documentElement.scrollWidth <= innerWidth && $(sheet).scrollWidth <= $(sheet).clientWidth + 1;
    tap('Escape'); checks[sheet + 'Closes'] = g.sheet === '' && shown('menu');
  }
  checks.helpNamesKeys = touch ? /Kick/.test($('help').querySelector('.keys').textContent) : ['Leertaste', 'A', 'S', 'D', 'F'].every(k => [...$('help').querySelectorAll('kbd')].some(b => b.textContent === k));
  tap('KeyM'); const muted = g.prefs.mute; tap('KeyM'); checks.muteToggles = muted === true && g.prefs.mute === false;

  // ---- keys reach the simulation -----------------------------------------------------------------
  document.activeElement.blur(); tap('Enter');
  checks.enterStarts = g.state === 'play' && shown('hud') && !shown('menu') && g.S.mode === 'run' && $('time').textContent === '1:30';
  g.start('run'); const keys = { keys: true };
  key('Space'); g.run(1, keys); checks.spaceCrouches = g.S.p.crouch === true; key('Space', 'keyup');
  g.run(8, { keys: true, until: S => S.p.mode === 'air' }); key('KeyA'); g.run(0.1, keys); key('KeyA', 'keyup'); checks.aFlipsTheBoard = g.S.p.kick > 0;
  key('ArrowLeft'); g.run(0.55, keys);
  checks.leftGrabsOnSameWall = g.S.p.x === FlowSim.WALL && g.S.p.grabType === 'Method';
  checks.preview = shown('moves') && shown('airtime') && $('moves').textContent.includes('Kickflip');
  key('ArrowLeft', 'keyup');
  g.run(4, { keys: true, until: S => S.p.mode === 'ramp' }); g.run(8, { keys: true, until: S => S.p.mode === 'air' }); key('KeyS'); g.run(0.2, keys); checks.sGrabs = g.S.p.grabOn === true; key('KeyS', 'keyup'); g.run(0.1, keys); checks.sLetsGo = g.S.p.grabOn === false;
  g.start('free'); key('Space'); g.run(6, { keys: true, until: S => FlowSim.toLip(S.p) < 0.1 }); key('KeyF'); g.run(0.4, keys);
  checks.fGrinds = g.S.p.mode === 'grind' && g.S.p.move === '50-50' && g.view.z > g.S.p.fromZ + 0.3; key('ArrowUp'); g.run(0.25, keys);
  checks.arrowChangesGrind = g.S.p.move === '5-0' && $('moves').textContent.includes('50-50 + 5-0'); key('ArrowUp', 'keyup'); key('KeyF', 'keyup'); g.run(0.4, keys);
  checks.grindReturns = g.S.p.mode === 'ramp' && g.S.score > 0; key('Space', 'keyup');
  // Take over from the pilot at speed, carve into a long grind and change trucks before 4 m.
  function longGrind() {
    g.start('free'); g.run(40, { skill: 0.8, until: S => S.combo === 6 && FlowSim.toLip(S.p) < 0.5 });
    key('ArrowDown'); g.run(1, { keys: true, until: S => FlowSim.toLip(S.p) < 0.1 });
    key('KeyF'); g.run(2, { keys: true, until: S => S.p.grindT > 0.75 }); key('ArrowDown', 'keyup');
    key('ArrowUp'); g.run(2, { keys: true, until: S => S.p.grindK > 0.93 }); key('ArrowUp', 'keyup');
  }
  longGrind(); key('KeyF', 'keyup'); g.run(0.1, keys);
  checks.noDoubleCallout = !g.comic.words.some(w => w.text === 'SAUBER!');
  g.run(0.45, keys);
  const landingWords = () => g.comic.words.filter(w => w.screen).map(w => w.text.replace('\n', ' ')).join(' ');
  checks.longGrind = g.S.stats.bestGrind >= 4 && landingWords() === "Sauber die Haar' geschnidde!";
  g.run(4, { keys: true, until: S => FlowSim.toLip(S.p) < 0.1 });
  key('KeyF'); g.run(0.36, keys); key('KeyF', 'keyup'); g.run(0.55, keys);
  checks.shortAfterLong = landingWords() === 'SITZT!';
  longGrind(); g.run(2, { keys: true, until: S => S.p.mode === 'ramp' }); key('KeyF', 'keyup');
  checks.shakyLongGrind = g.S.stats.bestGrind >= 4 && landingWords() === 'WACKLIG';
  g.start('free'); g.run(1, keys); const z0 = g.view.z; key('ArrowUp'); g.run(0.6, keys); key('ArrowUp', 'keyup'); checks.arrowCarves = g.S.p.mode === 'ramp' && g.view.z < z0 - 0.8 && g.S.p.flipT === 0;
  key('Space'); for (let i = 0; i < 2; i++) { g.run(9, { keys: true, until: S => S.p.mode === 'air' }); key('KeyA'); g.run(0.1, keys); key('KeyA', 'keyup'); g.run(9, { keys: true, until: S => S.p.mode === 'ramp' }); }
  g.run(0.1, keys); checks.repeatIsNamed = shown('swap'); key('Space', 'keyup');
  tap('Escape'); const frozen = g.S.clock; checks.pauseShows = g.sheet === 'pause' && shown('pause'); g.run(0.5, keys); checks.pauseFreezes = g.S.clock === frozen;
  checks.pauseFits = inside('#pause button'); tap('Escape'); g.run(0.5, keys); checks.resumes = g.sheet === '' && g.S.clock > frozen;
  const before = g.S.clock; tap('KeyR'); checks.rKeepsTheRun = g.S.clock >= before; tap('Backspace'); checks.backspaceRestarts = g.state === 'play' && g.S.clock < before;
  g.run(0.5, keys); tap('Escape'); tap('Backspace'); checks.backspaceInPause = g.sheet === '' && g.S.clock < 0.5;
  if (touch) {
    checks.touchShown = shown('touch') && inside('#touch button'); const ids = ['up', 'left', 'right', 'down', 'kick', 'grab', 'spin', 'grind', 'pump'];
    checks.touchComplete = ids.every(a => document.querySelector(`#touch [data-act=${a}]`));
    checks.touchSize = [...document.querySelectorAll('#touch button')].every(b => Math.min(b.offsetWidth, b.offsetHeight) >= 44);
    const b = document.querySelector('[data-act=pump]'), ev = t => b.dispatchEvent(new PointerEvent(t, { pointerId: 1, bubbles: true, cancelable: true })); g.start('run'); ev('pointerdown'); g.run(0.4, keys); checks.touchHolds = g.S.p.crouch === true; ev('pointerup'); g.run(0.25, keys); checks.touchReleases = g.S.p.crouch === false;
  } else checks.touchHidden = !shown('touch');

  // ---- a whole run ----------------------------------------------------------------------------------
  g.start('run'); g.run(40, { skill: 0.8 });
  checks.hudFollows = $('score').textContent !== '0' && /^×\d+$/.test($('combo').textContent) && $('rank').textContent === FlowSim.RANKS[g.S.rank].name;
  checks.lineBuilt = g.S.stats.bestCombo > 5 && g.S.stats.bestMix >= 3 && g.S.stats.grinds > 1 && g.S.stats.perfekt > 5 && g.S.stats.spots > 1;
  checks.playFits = fits(); checks.sceneDrawn = bright() > 12;
  // ---- the fan block: cards for the first KRAWUMM, the big flag for Legende ---------------------------
  g.start('run'); g.run(40, { skill: 0.8, until: () => g.choreo.kind === 'cards' }); checks.cardsShown = g.choreo.kind === 'cards' && g.S.stats.bestMix >= 3;
  g.run(60, { skill: 0.8, until: () => g.choreo.kind === 'flag' }); checks.flagForLegend = g.choreo.kind === 'flag' && g.S.rank === 4 && g.face.width === 640;
  tap('Escape'); g.run(9, keys); checks.pauseHoldsFlag = g.choreo.kind === 'flag' && !g.audio.showSound; tap('Escape'); checks.resumeFlagSound = g.audio.showSound === 'flag'; g.run(9, { skill: 0.8 }); checks.flagLeaves = g.choreo.kind === '' && !!g.shots.flag;
  // ---- secret words and taps -------------------------------------------------------------------------
  const type = word => { for (const c of word) (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { code: 'Key' + c, key: c.toLowerCase(), bubbles: true, cancelable: true })); };
  const ola = Ink.look.uOla.value, calm = g.prefs.calm; g.prefs.calm = false;
  g.start('free'); g.run(8, { keys: true, until: S => S.p.mode === 'air' }); type('LAOLA'); g.run(0.1, keys);
  checks.waveNoKick = g.choreo.kind === 'wave' && g.S.p.mode === 'air' && !g.S.p.kick;
  g.run(0.9, keys); const right = ola.x; tap('Escape'); g.run(5, keys); checks.pauseHoldsWave = ola.x === right && g.choreo.kind === 'wave'; tap('Escape');
  g.run(2, keys); checks.waveCrosses = right > 0 && ola.x < 0 && g.S.score === 0 && !g.shots.flag;
  tap('Backspace'); checks.restartClearsWave = !g.choreo.kind && !ola.y;
  g.menu(); g.run(1); const [sx, sy] = g.project(0, 5, -17);
  for (let i = 0; i < 5; i++) $('world').dispatchEvent(new MouseEvent('click', { clientX: sx, clientY: sy }));
  checks.tapsWave = g.choreo.kind === 'wave'; g.run(4.1); checks.waveSettles = !g.choreo.kind && !ola.y;
  g.prefs.calm = true; type('LAOLA'); g.run(1); checks.waveSalute = ola.y > 0 && !ola.z; g.prefs.calm = calm;
  g.start('run'); g.run(8, { skill: 0.8, until: S => S.p.mode === 'air' }); type('LAOLA'); g.run(3, { skill: 0.8 }); checks.earnedCardsWin = g.choreo.kind === 'cards' && !ola.y;
  g.start('free'); const score = g.S.score; type('HEUSI'); checks.wordCards = g.choreo.kind === 'cards' && g.audio.showSound === 'cards'; g.run(0.1, keys); checks.wordDoesNotSteer = !g.S.p.grabOn && g.S.score === score;
  type('OLEOLE'); checks.wordFlag = g.choreo.kind === 'flag' && g.audio.showSound === 'flag'; g.run(4, keys); checks.wordNoPicture = !g.shots.flag; tap('Escape'); g.choreo.clear(); type('HEUSI'); checks.wordNotInPause = g.choreo.kind === ''; tap('Escape');
  const rename = value => { nameInput.value = value; nameInput.dispatchEvent(new Event('input')); };
  g.menu(); nameInput.focus();
  checks.editCastName = nameInput.value === names[0] && nameInput.selectionStart === 0 && nameInput.selectionEnd === names[0].length && !g.prefs.riderName;
  type('MOLEOLE'); tap('ArrowRight'); tap('Enter');
  checks.nameIgnoresControls = !g.choreo.kind && !g.prefs.mute && g.state === 'menu' && nameInput.value === names[0];
  checks.nameEnterBlurs = document.activeElement !== nameInput;
  nameInput.focus(); tap('Escape'); checks.nameEscapeBlurs = document.activeElement !== nameInput;
  rename('WWWWWWÜWWWWWWW'); tap('ArrowRight');
  checks.nameAcrossRiders = nameInput.maxLength === 14 && nameInput.value === 'WWWWWWÜWWWWWWW' && g.rider.cast.name === names[1] && nameInput.scrollWidth <= nameInput.clientWidth;
  nameInput.focus(); rename(''); checks.nameEmptyWhileEditing = nameInput.value === '' && !nameInput.placeholder;
  nameInput.blur(); checks.nameClears = !g.prefs.riderName && nameInput.value === names[1]; tap('ArrowLeft');
  rename('Jörg'); checks.nameRemembered = JSON.parse(localStorage.getItem('heusi-flow-prefs')).riderName === 'Jörg';
  g.menu(); type('OLEOLE'); checks.wordInMenu = g.choreo.kind === 'flag' && g.audio.showSound === 'flag'; g.menu(); checks.menuStopsSound = !g.audio.showSound;
  for (let i = 0; i < 5; i++) click('#menu .logo'); checks.tapsCards = g.choreo.kind === 'cards'; g.menu(); for (let i = 0; i < 5; i++) click('#pip'); checks.tapsFlag = g.choreo.kind === 'flag'; g.menu();
  g.start('run'); g.run(40, { skill: 0.8, until: S => S.rank === 3 && S.progress === 2 }); g.run(1, { skill: 0.8 }); g.choreo.clear(); type('OLEOLE'); g.run(9, { skill: 0.8, until: S => S.rank === 4 }); g.run(4, { skill: 0.8 }); checks.earnedFlagWins = g.S.rank === 4 && g.choreo.kind === 'flag' && !!g.shots.flag;
  g.memory.kern = false; g.start('run'); checks.freshRunClearsBlock = g.choreo.kind === '' && !g.shots.flag && !g.audio.showSound; g.run(40, { skill: 0.8 });
  const end = g.run(400, { skill: 0.8 });
  checks.resultsShown = g.sheet === 'results' && shown('results') && !shown('hud') && end.rank === 4 && g.S.ended;
  checks.comicPage = $('page').width === 1500 && $('page').height === 2000 && /Comicseite/.test($('page').getAttribute('aria-label'));
  checks.pagePictures = ['trick', 'flag', 'line', 'end'].every(k => g.shots[k] && g.shots[k].img.width > 100);
  checks.kernUnlocked = g.memory.kern === true && shown('unlock');
  checks.resultsFit = document.documentElement.scrollWidth <= innerWidth;
  checks.entryOffered = shown('entry') && $('entryRank').textContent === 'Platz 1';
  checks.nameOffered = $('entryName').value === 'Jörg' && !g.hall.length;
  $('entryName').value = '<b>Test</b>'; $('entry').requestSubmit();
  checks.entrySaved = g.hall.length === 1 && g.hall[0].score === g.S.score && JSON.parse(localStorage.getItem('heusi-flow-hall')).length === 1;
  checks.separateNickname = g.prefs.riderName === 'Jörg' && g.prefs.name === '<b>Test</b>';
  tap('Escape'); checks.backToMenu = g.state === 'menu' && shown('menu'); click('#menu [data-do=hall]');
  checks.hallListsRun = $('hallList').children.length === 1 && $('hallList').textContent.includes('<b>Test</b>'); click('#clearHall'); const asked = g.hall.length === 1; click('#clearHall'); checks.hallClears = asked && g.hall.length === 0; tap('Escape');
  g.start('free'); g.run(3); checks.freeRide = $('time').textContent === 'Frei' && g.S.time === 90;
  checks.offline = !performance.getEntriesByType('resource').some(r => r.initiatorType === 'fetch');
  g.menu(); for (const k of Object.keys(localStorage)) if (k.startsWith('heusi-flow-')) localStorage.removeItem(k);
  return JSON.stringify({ allPass: checks, rank: end.rank, score: end.score, seconds: end.clock });
})()
