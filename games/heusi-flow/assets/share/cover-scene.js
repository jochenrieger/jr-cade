// Stages the lobby cover in the built game: open it with ?test=1 at 1488 × 837, evaluate this file, save the frame as cover.jpg.
// The share card uses the same picture and sets its own lettering on top.
(() => {
  const g = __flow, keys = { keys: true }, lip = d => s => s.p.mode === 'ramp' && s.p.s > 0 && s.p.u > 0 && FlowSim.toLip(s.p) < d;
  g.manual = true; g.prefs.cast = 'heinz'; g.memory.lessons = [0, 1, 2, 3, 4, 5, 6]; g.start('free');
  g.press('pump', true); g.S.spot.side = 0; g.run(40, { ...keys, until: s => s.clock > 3 && lip(0.5)(s) });
  Object.assign(g.S.p, { z: 1.5, w: -2, lane: -1 });
  g.run(9, { ...keys, until: lip(0.06) }); g.press('grind', true); g.run(9, { ...keys, until: s => s.p.mode === 'grind' });
  // The big flag hangs over the fan block, fully rolled down. The strip of the crowd's board lights up in the last frame, before the board itself pops up.
  g.press('left', true); g.run(0.4, keys); g.choreo.clear(); g.choreo.flag('LEGENDE', 'HEINZ', g.face, {}); for (let i = 0; i < 150; i++) g.choreo.update(1 / 60);
  Object.assign(g.S.spot, { side: 1, z: 0.72, n: 1 }); g.run(1 / 60, keys);
  for (const id of ['menu', 'pip', 'hud', 'touch', 'comic']) document.getElementById(id).style.display = 'none';
  const c = g.camera, z = g.S.p.z;
  c.fov = 43.5; c.position.set(5.5, 4.9, z + 4.3); c.updateProjectionMatrix(); c.lookAt(5, 5.95, z); c.rotateZ(-0.11); c.updateMatrixWorld();
  Ink.print.uSpeed.value = 0.2; Ink.print.uFocus.value.set(0.78, 0.55); Ink.print.uDim.value = 0; g.draw(0);
  return g.S.p.move;
})();
