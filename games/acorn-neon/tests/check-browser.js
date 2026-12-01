/* Evaluated in the built page opened with ?test=1. A bot skates one timed exposure tick by tick,
   then the checks read the stage, the HUD and the developed print. Returns JSON for tools/test_acorn_neon.py. */
(() => {
  const t = window.__neon, checks = {}, $ = id => document.getElementById(id);
  const before = JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('acorn-neon')).sort());
  checks.menuFirst = t.state === 'menu' && !$('menu').hidden && $('hud').hidden;
  t.start('timed', 11);
  checks.hudShown = t.state === 'play' && !$('hud').hidden && $('menu').hidden;
  checks.hintAtStart = /loslassen/.test($('hudHint').textContent);
  const half = t.run(30);
  checks.playing = half.state === 'play' && half.score > 0 && half.stats.airs > 3;
  checks.hudScore = $('hudScore').textContent.replace(/\D/g, '') === String(half.score);
  checks.clockCountsDown = $('hudTime').textContent === '0:30';
  checks.turnsShown = document.querySelectorAll('#hudTurns i.on').length === 3;
  checks.lightRecorded = t.lit() > 0.004;
  t.pause(); checks.pauseShows = t.state === 'pause' && !$('pause').hidden;
  const frozen = t.sim.tick; t.run(1); checks.pauseFreezes = t.sim.tick === frozen;
  t.resume(); checks.resumes = t.state === 'play' && $('pause').hidden;
  const end = t.run(40);
  checks.developed = end.state === 'print' && !$('print').hidden && $('hud').hidden;
  checks.closedOnTime = end.time >= 60 && end.time < 63 && t.sim.ended && !t.sim.air;
  const photo = t.photo;
  checks.photoSize = !!photo && photo.width === 2560 && photo.height === 1620;
  checks.photoOnPaper = $('paper').firstElementChild === photo;
  checks.printLux = $('printLux').textContent.replace(/\D/g, '') === String(end.score);
  // the frame holds light where the pipe is and the caption strip is paper
  const g = photo.getContext('2d');
  const strip = g.getImageData(1280, 1600, 1, 1).data, sky = g.getImageData(300, 200, 1, 1).data;
  checks.paperCaption = strip[0] > 200 && strip[1] > 200 && strip[2] > 180;
  checks.nightSky = sky[0] < 90 && sky[2] < 140;
  checks.storageUntouched = JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('acorn-neon')).sort()) === before;
  $('btnPrintMenu').click();
  checks.backToMenu = t.state === 'menu' && !$('menu').hidden;
  checks.germanCopy = !/[—]/.test(document.body.innerText) && /Verschluss/.test($('menu').innerText);
  return JSON.stringify({ allPass: checks, score: end.score, stats: end.stats });
})()
