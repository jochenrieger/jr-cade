// Stages the lobby cover in the built game: open it with ?test=1 at 1488 × 837, evaluate this file, save the frame.
// The share card uses the same picture (cover.jpg) and sets its own lettering on top.
(() => {
  const s = __sturz; s.manual = true; s.prefs.cast = 'kalle'; s.start('run', { seed: 2 }); s.frame(0.001); s.comic.clear();
  for (const id of ['menu', 'pip', 'hud', 'touch']) document.getElementById(id).hidden = true;
  const S = s.S, p = S.p, K = S.king, V = s.view; S.items.length = 0;
  Object.assign(p, { mode: 'air', side: -1, x: -1.7, y: 7.5, vx: 3, vy: 3.4, flight: 0.7, grabOn: true, grabType: 'Method', grab: 0.5, activeAt: S.clock, load: 1 }); Object.assign(K, { state: 'live', x: 2.1, y: 7.1, vx: 1.4, hurt: 9, laugh: 9, hp: 2, helm: 0 });
  let t = 3; for (let i = 0; i < 80; i++) { t += 1 / 60; const u = Math.max(0, i - 52) / 27; Object.assign(V, { x: -6.9 + 5.0 * u, y: 1.2 + 6.35 * Math.sin(u * Math.PI / 2), vx: 3, vy: 3.4, left: 1, kick: 0, flipA: 0.32, spinA: -0.3, bailSpin: 0, s: 0 }); s.rider.update(S, V, 1 / 60, t); s.king.update(K, { x: V.x - 3, y: V.y + 1 }, 1 / 60, t, false); }
  s.rider.setFace('grin'); const c = s.camera; c.fov = 40; c.position.set(-0.9, 5.7, 8.9); c.updateProjectionMatrix(); c.lookAt(0.35, 7.7, 0); c.rotateZ(-0.05); c.updateMatrixWorld();
  Ink.print.uSpeed.value = 0.5; Ink.print.uFocus.value.set(0.5, 0.52); Ink.print.uMis.value = 0.8; Ink.print.uDim.value = 0; s.draw(0); return 'cover';
})();
