/* Evaluated in the built page opened with ?test=1. A pilot skates a race, two time attacks, the daily run and a
   Bulb session tick by tick; the checks read the HUD, the saved progress, the ghost and the developed print.
   Progress of a test session is kept in memory. Returns JSON for tools/test_acorn_flashpoint.py. */
(() => {
  const t = window.__flash, checks = {}, $ = id => document.getElementById(id);
  const keys = () => JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('acorn-flashpoint')).sort());
  const before = keys();
  checks.menuFirst = t.state === 'menu' && !$('menu').hidden && $('hud').hidden;
  checks.fourModes = document.querySelectorAll('#modes button').length === 4 && document.querySelectorAll('#modes button.on').length === 1;
  checks.threeCircuits = document.querySelectorAll('#circuits .circuit').length === 3 && document.querySelectorAll('#circuits .circuit.on').length === 1;
  checks.attractRuns = t.sim.racers.length === 6 && t.sim.tick > -100;
  checks.lockerEmpty = t.stamps === 0 && $('stampCount').textContent === '0/21';

  // ---- a race ------------------------------------------------------------------------------------
  t.start('race', 11, 'ring');
  checks.hudShown = t.state === 'play' && !$('hud').hidden && $('menu').hidden;
  checks.gridOfSix = t.sim.racers.length === 6 && t.sim.player.place === 6 && $('hudPlace').textContent === 'P6' && $('hudOf').textContent === '/6';
  checks.hintAtStart = /green/i.test($('hudHint').textContent);
  const early = t.run(2);
  checks.heldOnTheGrid = early.time < 0 && t.sim.player.v === 0;
  const half = t.run(24);
  checks.racing = half.state === 'play' && half.lap >= 1 && half.place >= 1 && half.place <= 6 && half.stats.topSpeed > 44;
  checks.hudLap = /^Lap [1234]\/4$/.test($('hudLap').textContent);
  checks.hudClock = /^0:2[0-9]\.\d\d$/.test($('hudTime').textContent);
  checks.hudSpeed = Number($('hudSpeed').textContent) > 100;
  checks.tierClimbed = half.tier >= 2 && ['Surge', 'Flashpoint'].includes($('hudTierName').textContent) && document.querySelectorAll('#hudTier .tier-bar i.on').length === half.tier + 1;
  checks.perfectsCounted = half.stats.perfects >= 6 && half.stats.comboBest >= 3;
  checks.gradeLabel = /Perfect|Good|Too/.test($('hudGrade').textContent);
  checks.aceOnHud = /^Pepper [+−]\d+ m$/.test($('hudAce').textContent);
  checks.starsBurnt = t.stars >= 4;
  checks.lightRecorded = t.lit() > 0.004;
  t.pause(); checks.pauseShows = t.state === 'pause' && !$('pause').hidden;
  const frozen = t.sim.tick; t.run(1); checks.pauseFreezes = t.sim.tick === frozen;
  t.resume(); checks.resumes = t.state === 'play' && $('pause').hidden;
  const end = t.run(90);
  checks.developed = end.state === 'print' && !$('print').hidden && $('hud').hidden;
  checks.finished = end.finished && t.sim.ended && end.finishTime > 48 && end.finishTime < 66 && end.lap === 5;
  const photo = t.photo;
  checks.photoSize = !!photo && photo.width === 2560 && photo.height === 1620;
  checks.photoOnPaper = $('paper').firstElementChild === photo;
  checks.printPlace = $('printPlace').textContent === 'P' + end.place;
  checks.standings = document.querySelectorAll('#printField li').length === 6 && document.querySelectorAll('#printField li.me').length === 1 && /Pepper · Ace/.test($('printField').textContent);
  checks.goalNamed = $('printGoal').textContent.length > 20 && !$('printGoal').hidden;
  checks.statsShown = /Exposure/.test($('printStats').textContent) && /stars/.test($('printStats').textContent);
  checks.nextCircuit = $('btnNext').dataset.id === 'hook';
  const b = t.save.best.ring || {};
  checks.raceBooked = b.place === end.place && Math.abs(b.time - end.finishTime) < 1e-9;
  const want = (b.place <= 3 ? 1 : 0) + (b.place === 1 ? 1 : 0) + (b.ace ? 1 : 0);
  checks.stampsCounted = t.stamps === want && want >= 1;
  checks.lockerNotice = !$('printUnlock').hidden && /locker/.test($('printUnlock').textContent);
  // the frame holds night sky and light on the circuit, and the caption strip is paper
  const g = photo.getContext('2d');
  const strip = g.getImageData(1280, 1600, 1, 1).data, sky = g.getImageData(1900, 160, 1, 1).data;
  checks.paperCaption = strip[0] > 200 && strip[1] > 200 && strip[2] > 180;
  checks.nightSky = sky[0] < 90 && sky[2] < 150;
  const band = g.getImageData(80, 700, 2400, 700).data; let bright = 0;
  for (let i = 0; i < band.length; i += 4 * 53) if (band[i] + band[i + 1] + band[i + 2] > 420) bright++;
  checks.trailsOnPhoto = bright > 200;
  $('btnPrintMenu').click();
  checks.backToMenu = t.state === 'menu' && !$('menu').hidden;
  checks.badgeOnCard = /Best P\d/.test(document.querySelector('#circuits .circuit.on em').textContent);

  // ---- time attack: medals, then the ghost of the first run ----------------------------------------
  t.setMode('attack');
  checks.modeSwitched = t.mode === 'attack' && $('startTitle').textContent === 'Time Attack';
  t.start('attack', 5, 'hook');
  checks.alone = t.sim.racers.length === 1 && t.medals.length === 4 && t.ghost === null;
  t.run(12, { perfect: 0.5, good: 0.5 });
  checks.medalOnHud = ['Bronze', 'Silver', 'Gold', 'Flash'].includes($('hudPlace').textContent) && /^\d:\d\d\.\d\d$/.test($('hudOf').textContent);
  const ta = t.run(90, { perfect: 0.5, good: 0.5 });
  const m1 = t.save.best.hook || {};
  checks.attackBooked = ta.state === 'print' && Math.abs(m1.ta - ta.finishTime) < 1e-9 && m1.medal >= 2 && m1.medal <= 4;
  checks.medalRow = document.querySelectorAll('#printMedals li').length === 4 && document.querySelectorAll('#printMedals li.on').length === m1.medal && !$('printMedals').hidden;
  checks.medalNamed = ['Bronze', 'Silver', 'Gold', 'Flash'][m1.medal - 1] === $('printPlace').textContent;
  const stored = t.store.get('acorn-flashpoint-ghost-hook', null);
  checks.ghostStored = !!stored && JSON.stringify(stored).length < 6000 && Math.abs(stored.t - ta.finishTime) < 0.001;
  t.start('attack', 6, 'hook');
  checks.ghostLoaded = !!t.ghost && t.ghost.n > 300;
  const second = t.run(20);
  checks.splitOnHud = typeof t.split === 'number' && /^[+−]\d+\.\d\d$/.test($('hudSplit').textContent);
  const ta2 = t.run(90);
  checks.fasterRunKept = ta2.finishTime < ta.finishTime && Math.abs(t.save.best.hook.ta - ta2.finishTime) < 1e-9 && /ghost/.test($('printGoal').textContent);
  checks.pbFlagged = /Personal Best/i.test($('printKicker').textContent);

  // ---- the daily run -----------------------------------------------------------------------------
  t.start('daily');
  checks.dailyVariant = /daily-\d{4}-\d\d-\d\d$/.test(t.sim.track.key) && t.sim.racers.length === 1 && t.medals.length === 4;
  const day = t.run(100);
  checks.dailyBooked = day.state === 'print' && t.save.daily.streak === 1 && Math.abs(t.save.daily.time - day.finishTime) < 1e-9 && /streak/.test($('printGoal').textContent) && $('btnNext').hidden;

  // ---- Bulb: alone on the circuit until the shutter is closed by hand ----------------------------------
  t.start('bulb', 5, 'moon');
  const bulb = t.run(12);
  checks.bulbAlone = t.sim.racers.length === 1 && bulb.state === 'play' && $('hudRank').hidden && /^Bulb/.test($('hudLap').textContent);
  t.pause(); $('btnClose').click();
  checks.bulbDevelops = t.state === 'print' || t.state === 'developing';
  // a race after a time attack shows the place again, without the colour of a medal
  t.start('race', 3, 'ring'); t.run(1);
  checks.rankReset = $('hudRank').className === 'hud-rank' && /^P\d$/.test($('hudPlace').textContent);

  // ---- locker ------------------------------------------------------------------------------------
  t.attract(); t.openLocker();
  const items = Array.from(document.querySelectorAll('#lockerSlots .item'));
  checks.lockerSlots = items.length === 12 && items.filter(i => i.classList.contains('on')).length === 4;
  checks.lockerLocks = items.some(i => i.disabled) && items.some(i => !i.disabled && !i.classList.contains('on')) === (t.stamps >= 2);
  const open = items.find(i => !i.disabled && !i.classList.contains('on'));
  if (open) open.click();
  checks.gearChosen = !open || Object.values(t.save.gear).some(v => !['classic', 'none', 'spectrum'].includes(v));
  t.closeLocker();
  checks.lockerCloses = $('locker').hidden && t.state === 'menu';
  checks.storageUntouched = keys() === before;
  checks.englishCopy = !/[—]/.test(document.body.innerText) && /shutter/i.test(document.body.textContent);
  return JSON.stringify({ allPass: checks, place: end.place, time: end.finishTime, attack: [ta.finishTime, ta2.finishTime], medal: m1.medal, stamps: t.stamps, stats: end.stats });
})()
