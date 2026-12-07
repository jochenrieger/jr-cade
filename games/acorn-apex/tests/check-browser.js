/* Evaluated in the built page opened with ?test=1. A pilot skates one race tick by tick, then the checks
   read the HUD, the tripod's exposure and the developed print. Returns JSON for tools/test_acorn_apex.py. */
(() => {
  const t = window.__apex, checks = {}, $ = id => document.getElementById(id);
  const keys = () => JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('acorn-apex')).sort());
  const before = keys();
  checks.menuFirst = t.state === 'menu' && !$('menu').hidden && $('hud').hidden;
  checks.threeCircuits = document.querySelectorAll('#circuits .circuit').length === 3 && document.querySelectorAll('#circuits .circuit.on').length === 1;
  checks.attractRuns = t.sim.racers.length === 6 && t.sim.tick > -100;
  t.start('race', 11, 'ring');
  checks.hudShown = t.state === 'play' && !$('hud').hidden && $('menu').hidden;
  checks.gridOfSix = t.sim.racers.length === 6 && t.sim.player.place === 6 && $('hudPlace').textContent === 'P6' && $('hudOf').textContent === '/6';
  checks.hintAtStart = /green/i.test($('hudHint').textContent);
  const early = t.run(2);
  checks.heldOnTheGrid = early.time < 0 && t.sim.player.v === 0;
  const half = t.run(24);
  checks.racing = half.state === 'play' && half.lap >= 1 && half.place >= 1 && half.place <= 6 && half.stats.topSpeed > 25;
  checks.hudLap = /^Lap [123]\/3$/.test($('hudLap').textContent);
  checks.hudClock = /^0:2[0-9]\.\d\d$/.test($('hudTime').textContent);
  checks.hudSpeed = Number($('hudSpeed').textContent) > 40;
  checks.lightRecorded = t.lit() > 0.004;
  t.pause(); checks.pauseShows = t.state === 'pause' && !$('pause').hidden;
  const frozen = t.sim.tick; t.run(1); checks.pauseFreezes = t.sim.tick === frozen;
  t.resume(); checks.resumes = t.state === 'play' && $('pause').hidden;
  const end = t.run(90);
  checks.developed = end.state === 'print' && !$('print').hidden && $('hud').hidden;
  checks.finished = end.finished && t.sim.ended && end.finishTime > 50 && end.finishTime < 90 && end.lap === 4;
  const photo = t.photo;
  checks.photoSize = !!photo && photo.width === 2560 && photo.height === 1620;
  checks.photoOnPaper = $('paper').firstElementChild === photo;
  checks.printPlace = $('printPlace').textContent === 'P' + end.place;
  checks.standings = document.querySelectorAll('#printField li').length === 6 && document.querySelectorAll('#printField li.me').length === 1;
  checks.nextCircuit = $('btnNext').dataset.id === 'hook';
  // the frame holds night sky and light on the circuit, and the caption strip is paper
  const g = photo.getContext('2d');
  const strip = g.getImageData(1280, 1600, 1, 1).data, sky = g.getImageData(1900, 160, 1, 1).data;
  checks.paperCaption = strip[0] > 200 && strip[1] > 200 && strip[2] > 180;
  checks.nightSky = sky[0] < 90 && sky[2] < 150;
  const band = g.getImageData(80, 700, 2400, 700).data; let bright = 0;
  for (let i = 0; i < band.length; i += 4 * 53) if (band[i] + band[i + 1] + band[i + 2] > 420) bright++;
  checks.trailsOnPhoto = bright > 200;
  checks.storageUntouched = keys() === before;
  $('btnPrintMenu').click();
  checks.backToMenu = t.state === 'menu' && !$('menu').hidden;
  // Bulb: alone on the circuit until the shutter is closed by hand
  t.start('bulb', 5, 'moon');
  const bulb = t.run(12);
  checks.bulbAlone = t.sim.racers.length === 1 && bulb.state === 'play' && $('hudRank').hidden && /^Bulb/.test($('hudLap').textContent);
  t.pause(); $('btnClose').click();
  checks.bulbDevelops = t.state === 'print' || t.state === 'developing';
  checks.englishCopy = !/[—]/.test(document.body.innerText) && /shutter/i.test($('menu').textContent);
  return JSON.stringify({ allPass: checks, place: end.place, time: end.finishTime, stats: end.stats });
})()
