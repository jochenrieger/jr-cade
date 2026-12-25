/* The show around the simulation: input, camera, impact, HUD, menus, run memories. Reads the simulation
   state and its events, never writes to them. */
(() => {
  'use strict';
  const Sim = FlowSim, T = THREE, $ = id => document.getElementById(id), { clamp, lerp } = Sim, TEST = new URLSearchParams(location.search).has('test');
  const nf = n => Math.round(n).toLocaleString('de-DE'), metres = v => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m', clock = s => { const c = Math.max(0, Math.ceil(s)); return Math.floor(c / 60) + ':' + String(c % 60).padStart(2, '0'); };

  // ---- Preferences and local memory ---------------------------------------------------------------
  const PRE = 'heusi-flow-', load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(PRE + k)); return v === null ? d : v; } catch { return d; } }, save = (k, v) => { try { localStorage.setItem(PRE + k, JSON.stringify(v)); } catch { /* private mode: play on without memory */ } };
  const LOOKS = ['feierabend', 'regen', 'flutlicht'];
  const prefs = Object.assign({ music: 0.6, sfx: 0.8, mute: false, look: 'feierabend', calm: matchMedia('(prefers-reduced-motion: reduce)').matches, cam: 0, cast: 'kalle', riderName: '', name: '' }, load('prefs', {})); if (!Rider.CAST[prefs.cast]) prefs.cast = 'kalle'; if (!LOOKS.includes(prefs.look)) prefs.look = 'feierabend';
  const memory = Object.assign({ runs: 0, hints: 0, lessons: [], kern: false }, load('memory', {})); if (memory.hints !== 2) { memory.hints = 2; memory.lessons = []; }
  const api = document.querySelector('meta[name="hall-of-fame-api"]').content;
  let runToken, hall = api ? [] : load('hall', []); if (!Array.isArray(hall)) hall = [];
  const keep = () => save('prefs', prefs);

  // ---- Stage ----------------------------------------------------------------------------------------
  let ink, world, rider, props, comic, choreo, face = null, carded = false; const scene = new T.Scene(), camera = new T.PerspectiveCamera(38, 1, 0.5, 500), audio = FlowAudio.create();
  let W = 1, H = 1, quality = 1, S = null, state = 'boot', sheet = '', time = 0, acc = 0, freeze = 0, slow = 0, slowK = 1, hype = 0, shake = 0, punch = 0, impactCd = 0, speed = 0, shownScore = 0, boardKey = '', hudKey = '', endT = 0, manual = false;
  let rhythm = false, grindShot = false, sparkT = 0; const inp = Sim.noInput(), held = Sim.noInput(), tap = Sim.noInput(), prev = {}, view = { x: 0, y: 0, z: 0, c: 0, vx: 0, vy: 0, s: 0, left: 0, kick: 0, flipA: 0, spinA: 0 };

  function resize() {
    W = innerWidth; H = innerHeight; const dpr = Math.min(devicePixelRatio || 1, 2, 2560 / Math.max(W, 1)) * quality;
    ink.setSize(Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)), dpr); comic.resize(W, H, Math.min(devicePixelRatio || 1, 2)); camera.aspect = W / H; camera.updateProjectionMatrix(); document.body.classList.toggle('portrait', H > W);
  }
  const v3 = new T.Vector3(), project = (x, y, z = 0) => { v3.set(x, y, z).project(camera); return [(v3.x * 0.5 + 0.5) * W, (0.5 - v3.y * 0.5) * H]; };

  // ---- Camera ----------------------------------------------------------------------------------------
  const cam = { x: 1.6, y: 1.1, z: 15.4, tx: 2, ty: 1.75, tz: 0, fov: 38, roll: 0 }, want = Object.assign({}, cam); let ease = 6;
  function aim(dt, cut) {
    const tall = H > W, a = W / H;
    if (state === 'menu') { const s = Math.sin(time * 0.24) * (tall ? 0.04 : 0.18); if (tall) Object.assign(want, { x: 2.3 + s, y: 1.2, z: 19.6, tx: 2.3, ty: -0.74, tz: 0, fov: 44, roll: 0 }); else Object.assign(want, { x: 1.4 + s, y: 1.05, z: 15.6, tx: lerp(2.6, 1.5, clamp((a - 1.2) / 0.6, 0, 1)), ty: 1.9, tz: 0, fov: 38, roll: 0 }); ease = 3; }
    else if (S) {
      const near = prefs.cam === 1;
      const fov = tall ? 50 : 38, half = Math.tan(fov * Math.PI / 360);
      const width = tall ? (near ? 6.4 : 8.6) : near ? 13 : 20.5;
      const focus = tall || near ? 0 : clamp((view.y - 3) / 4, 0, 1);
      const d = Math.max(width / (2 * half * a), (near ? 4.5 : 5.85) / half) * (1 - 0.21 * focus);
      const follow = tall || near ? 0.87 : 0.18 + focus * 0.22;
      const x = (view.x + view.vx * 0.105) * follow;
      const ty = Math.max(tall ? 2 : 3.8, view.y + (tall ? -0.75 : 0.35));
      // The camera slides along with the line, a little less than the rider, so depth stays readable.
      const along = view.z * (tall || near ? 0.8 : 0.55);
      Object.assign(want, { x, y: ty + 0.55, z: d + along, tx: x, ty, tz: along, fov, roll: 0 });
      ease = tall || near ? 10 : 7;
      // A grind runs along the coping, so the camera steps into the ramp and looks along it.
      if (S.p.mode === 'grind' && !S.p.dropT && !prefs.calm) {
        Object.assign(want, { x: S.p.side * (tall ? 3 : 1.6), y: Sim.H + 1.75, z: view.z + (tall ? 8.6 : 7.6), tx: S.p.side * (Sim.WALL - (tall ? 0.5 : 1.3)), ty: Sim.H + (tall ? 0.2 : 0.85), tz: view.z });
        ease = 6;
      }
    }
    const k = cut ? 1 : 1 - Math.exp(-dt * ease); for (const n in cam) cam[n] = lerp(cam[n], want[n], k);
    shake = Math.max(0, shake - dt * 2.4); punch = Math.max(0, punch - dt * 3.2); const q = prefs.calm ? 0 : shake * shake * 0.6, n = f => (Math.sin(time * 61 * f) + Math.sin(time * 37 * f + 2)) * 0.5;
    camera.position.set(cam.x + n(1) * q, cam.y + n(1.3) * q, cam.z); camera.fov = cam.fov * (1 - (prefs.calm ? 0 : punch * 0.1)); camera.updateProjectionMatrix(); camera.lookAt(cam.tx + n(1) * q * 0.6, cam.ty + n(1.3) * q * 0.6, cam.tz); camera.rotateZ(cam.roll + n(0.8) * q * 0.03); camera.updateMatrixWorld();
  }

  // ---- Impact -----------------------------------------------------------------------------------------
  const COL = { white: 0xf3ead6, ink: 0x0b0816 }; let impactT = 0;
  const hit = (stop, sh = 0, pu = 0) => { freeze = Math.max(freeze, prefs.calm ? stop * 0.6 : stop); shake = Math.min(1.1, shake + sh); punch = Math.max(punch, pu); }, slowmo = (k, t) => { slowK = k; slow = Math.max(slow, t); };
  /** Two-colour print frame. At most one every 0.9 s, never with reduced effects. */
  function impact(a, b, t = 0.09) { if (prefs.calm || impactCd > 0) return; impactT = t; impactCd = 0.9; Ink.print.uImpactA.value.set(a); Ink.print.uImpactB.value.set(b); }
  const buzz = ms => { if (!prefs.calm && navigator.vibrate) try { navigator.vibrate(ms); } catch { /* not allowed here */ } };

  // ---- Pictures of the run, for the comic page ----------------------------------------------------------
  let shots = {}, pending = null, pageCanvas = null;
  const snap = (kind, o) => { if (!pending || (o.rank || 0) >= (pending.rank || 0)) pending = Object.assign({ kind, wait: 0.03 }, o); };
  function takeShot(dt) { if (!pending || (pending.wait -= dt) > 0) return; const src = ink.renderer.domElement, k = Math.min(1, 1100 / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); const [px, py] = project(pending.x ?? view.x - (S.p.mode === 'air' ? S.p.side * 1.25 : 0), pending.y ?? view.y + (S.p.mode === 'air' ? 0.42 : 0.85), pending.z ?? view.z); shots[pending.kind] = Object.assign(pending, { img: c, fx: clamp(px / W, 0, 1), fy: clamp(py / H, 0, 1), at: S ? S.clock : 0 }); pending = null; }

  // ---- Coaching: one sentence at a time, until the thing has been done once -----------------------------
  const touch = matchMedia('(pointer: coarse)').matches || (TEST && location.search.includes('touch')); document.body.classList.toggle('touch', touch); if (touch) for (const k of document.querySelectorAll('[data-touch]')) k.textContent = k.dataset.touch; let pad = false;
  // [Key] draws a key cap. The first two come in order, the rest take turns until each has worked once.
  const key = (t, p, k) => '[' + (touch ? t : pad ? p : k) + ']', pumpKey = () => key('Halten', 'A', 'Leertaste'), did = i => memory.lessons.includes(i); let autos = 0, lastHint = -1;
  const LESSON = [
    { t: () => pumpKey() + ' gedrückt halten: pumpt von allein.', done: e => e.type === 'pump' },
    { t: () => 'In der Luft ' + key('Kick', 'X', 'A') + ' oder ' + key('360', 'Y', 'D') + ' tippen.', done: e => e.type === 'land' && e.did },
    { t: () => key('Grind', 'RB', 'F') + ' an der Kante halten, im Grünen loslassen.', done: e => e.type === 'exit' && e.grade === 'perfekt' },
    { t: () => 'Mehr Tempo: ' + pumpKey() + ' erst unten drücken, am Ring loslassen.', when: () => autos >= 4, done: e => e.type === 'pump' && e.grade === 'perfekt' },
    { t: () => '[↑] [↓] beim Rollen: rüber zum ZUGABE-Schild.', done: e => e.type === 'land' && e.spot },
    { t: () => 'Erst ' + key('360', 'Y', 'D') + ', dann mit ' + key('Grind', 'RB', 'F') + ' auf der Kante landen.', when: () => did(2), done: e => e.type === 'land' && e.mix >= 2 && e.combo },
    { t: () => 'Zweiter Schub: ' + pumpKey() + ' vor der Landung drücken, am Ring loslassen.', when: () => did(3), done: e => e.type === 'pump' && e.grade === 'perfekt' && !e.rising },
  ]; let nag = 0; if (!Array.isArray(memory.lessons)) memory.lessons = [];
  function lesson() {
    for (const i of [0, 1]) if (!did(i)) return i;
    const open = LESSON.map((l, i) => i).filter(i => !did(i) && (!LESSON[i].when || LESSON[i].when()));
    return open.find(i => i > lastHint) ?? open[0] ?? -1;
  }
  function coach(dt) { nag -= dt; if (nag > 0 || S.ending) return; const i = lesson(); if (i < 0) return; lastHint = i; comic.caption(LESSON[i].t(), 3.4); nag = 6; }

  // ---- The fan block ------------------------------------------------------------------------------------
  let staged = false;
  const riderName = () => prefs.riderName || Rider.CAST[prefs.cast].name;
  const flagName = () => (prefs.riderName || riderName().split(',')[0]).toUpperCase();
  const cardShow = () => { if (staged) choreo.clear(); staged = false; if (choreo.cards({ calm: prefs.calm, tall: H > W })) { carded = true; audio.fx('choreo'); } };
  function flagShow(left, right, legend) { if (staged) choreo.clear(); staged = false; if (choreo.flag(left, right, face, { calm: prefs.calm })) { flagShot = !!shots.flag && !legend; audio.fx('choreo', { big: true, rankKey: S.rank }); } }
  let flagShot = true;
  /** The rider alone on ink, for the big flag. Uses the stage before the first frame of a run. */
  function portrait() {
    const was = scene.children.map(o => o.visible), k = Ink.print, keepK = ['uSpeed', 'uVig', 'uDim', 'uMis', 'uImpact'].map(n => [n, k[n].value]), eye = new T.PerspectiveCamera(2 * Math.atan(0.62 * Math.max(1, H / W) / 6) * 180 / Math.PI, W / H, 0.5, 50);
    rider.hero(v3.set(0, 0, 0).clone(), 0.3, 1 / 60, 0, 'grin'); const wall = new T.Mesh(Ink.P.plane(60, 60), Ink.material({ color: 0x2a2140, flat: true, id: 1892 })); wall.position.z = -6; scene.add(wall);
    scene.children.forEach(o => { o.visible = o === wall || o === rider.root || !!o.isLight || o === world.sun.target; }); for (const [n] of keepK) k[n].value = 0;
    eye.position.set(0, 1.95, 6); eye.lookAt(0, 1.95, 0); eye.updateMatrixWorld(); ink.render(scene, eye);
    const src = ink.renderer.domElement, d = Math.min(src.width, src.height); face = document.createElement('canvas'); face.width = face.height = 640; face.getContext('2d').drawImage(src, (src.width - d) / 2, (src.height - d) / 2, d, d, 0, 0, 640, 640);
    scene.remove(wall); wall.geometry.dispose(); wall.material.dispose(); Ink.materials.splice(Ink.materials.indexOf(wall.material), 1); scene.children.forEach((o, i) => { o.visible = was[i]; }); for (const [n, v] of keepK) k[n].value = v;
  }

  // Secret: typed words or five quick taps call a show. It counts for nothing, and a show the run has earned replaces it.
  const SECRET = {
    LAOLA: () => choreo.wave({ calm: prefs.calm }),
    HEUSI: () => { if (!choreo.cards({ calm: prefs.calm, tall: H > W })) return false; audio.fx('choreo'); return true; },
    OLEOLE: () => { if (choreo.kind && !staged) return false; choreo.clear(); if (state === 'menu') { portrait(); rider.reset(); } choreo.flag('LEGENDE', flagName(), face, { calm: prefs.calm }); audio.fx('choreo', { big: true }); return true; },
  };
  const stage = word => { if (sheet || state !== 'menu' && state !== 'play') return; if (SECRET[word]()) staged = true; };
  let typed = '', typedAt = 0;
  /** Returns true for a letter that belongs to a word and must not steer the rider. */
  function secret(e) {
    if (e.repeat || !/^[a-z]$/i.test(e.key || '')) return false;
    typed = ((e.timeStamp - typedAt > 1500 ? '' : typed) + e.key.toUpperCase()).slice(-6); typedAt = e.timeStamp;
    const word = Object.keys(SECRET).find(w => typed.endsWith(w)); if (word) { typed = ''; stage(word); }
    return !!word || typed.endsWith('HEUS') || typed.endsWith('LA');
  }
  for (const [sel, word] of [['#menu .logo', 'HEUSI'], ['#pip', 'OLEOLE'], ['#world', 'LAOLA']]) {
    let n = 0, at = 0;
    document.querySelector(sel).addEventListener('click', e => {
      if (state !== 'menu' || sheet) return;
      if (word === 'LAOLA') {
        const { rows, height, radius, z } = world.stand, back = rows - 1;
        if (e.clientX < project(-Sim.WALL, Sim.H, World.Z0)[0] || e.clientX > project(Sim.WALL, Sim.H, World.Z0)[0]) return;
        if (e.clientY < project(0, height(back) + 2.5, z - radius(back))[1] || e.clientY > project(0, height(0) + 0.8, z - radius(0))[1]) return;
      }
      n = e.timeStamp - at > 700 ? 1 : n + 1; at = e.timeStamp;
      if (n === 5) { n = 0; stage(word); }
    });
  }

  // ---- Simulation events ------------------------------------------------------------------------------------
  let unlocked = false, airShot = false;
  const LONG_GRIND = 4;
  function stamp(word, style, size, life = 0.72) {
    comic.word(word, H > W ? 0.5 : 0.5 - S.p.side * (prefs.cam ? 0.24 : 0.08), H > W ? 0.27 : 0.35,
      { screen: true, style, size, life });
  }
  const ON = {
    pump(e) {
      rhythm = e.grade !== 'auto';
      if (!rhythm) { autos++; return; }
      const word = e.grade === 'perfekt' ? (e.streak >= 3 ? 'IM FLOW ×' + e.streak : 'PERFEKT!') : e.grade === 'gut' ? 'GUT' : 'ZU WENIG';
      comic.word(word, e.x - Math.sign(e.x) * 2.3, e.y + 1.5, { wz: e.z, style: e.grade === 'perfekt' ? 'perfekt' : e.grade === 'gut' ? 'good' : 'bad', size: e.grade === 'perfekt' ? 46 : 38, life: 0.5 });
      if (e.grade === 'perfekt') { props.dust(e.x, e.y + 0.1, 8, undefined, e.z); buzz(12); hype = Math.min(1, hype + 0.04); }
    },
    grind(e) {
      if (e.below) delete shots.cand;
      grindShot = false;
      comic.word(e.grade === 'perfekt' ? 'KRRRSCH!' : 'KRRZ!', S.p.side * (Sim.WALL - 2.2), Sim.H + 2.5, { wz: e.z, style: e.grade === 'perfekt' ? 'perfekt' : 'cool', size: e.grade === 'perfekt' ? 62 : 48, life: 0.6 });
      hit(e.grade === 'perfekt' ? 0.05 : 0.02, 0.16, 0.2); buzz(20);
    },
    stall(e) {
      if (e.below) delete shots.cand;
      grindShot = false;
      comic.word(e.below ? 'KLACK!' : 'KLONK!', S.p.side * (Sim.WALL - 2.2), Sim.H + 2, { wz: e.z, style: 'cool', size: 52, life: 0.45 });
      hit(0.03, 0.14); buzz(14);
    },
    exit(e) {
      if (e.grade === 'perfekt') {
        if (e.grindM < LONG_GRIND) comic.word('SAUBER!', S.p.side * (Sim.WALL - 2.2), Sim.H + 2.2, { wz: e.z, style: 'good', size: 50, life: 0.45 });
        props.ring(e.x, e.y + 0.2, 1.4, false, e.z);
      }
    },
    popout(e) { comic.word('POP!', S.p.side * (Sim.WALL - 2), Sim.H + 2, { wz: e.z, style: 'good', size: 56, life: 0.4 }); props.dust(e.x, e.y, 5, Math.PI / 2, e.z); },
    plant() { delete shots.cand; hit(0.03, 0.1); },
    launch() { delete shots.cand; if (!shots.start) snap('start', { word: 'LOS!', style: 'good', zoom: 1.1 }); },
    last() { if (S.p.mode === 'air') comic.shout('LETZTER FLUG!', 1); },
    early() { stamp('ZU FRÜH', 'cool', 40, 0.42); },
    trick() { hype = Math.min(1, hype + 0.065); },
    promote(e) {
      if (e.rank === 3 && !memory.kern) {
        memory.kern = unlocked = true;
        save('memory', memory);
      }
      comic.shout(Sim.RANKS[e.rank].name.toUpperCase() + '!', 1.5, 'Neuer Rang');
      nag = 2.2;
      hype = 1;
      if (!Sim.RANKS[e.rank].count) flagShow('LEGENDE', flagName(), true);
    },
    land(e) {
      audio.mood({ level: S.rank + 1, frenzy: S.mult >= 5 });
      props.dust(e.x, e.y, 6, undefined, e.z);
      if (!e.did) return;
      const big = e.mix >= 3, line = e.combo > 0 && e.combo % 5 === 0 && !e.repeat, stale = e.combo && e.repeat >= 2;
      const word = !e.combo ? 'WACKLIG' : stale ? 'KENNEN WIR!' : e.spot ? 'ZUGABE!' : line ? e.combo + ' IN FOLGE!' : big ? 'KRAWUMM!' :
        e.mix === 2 ? (e.names.includes('360er') ? 'BOOM!' : e.names.some(n => n in Sim.GRINDS) ? 'RATSCH!' : 'BANG!') : 'SITZT!';
      const style = !e.combo || stale ? 'bad' : e.spot ? 'gold' : big || line ? 'wucht' : 'good';
      if (e.grindM >= LONG_GRIND && e.combo && !stale && !e.spot && !line) {
        stamp(`Sauber die Haar'${W < 600 ? '\n' : ' '}geschnidde!`, 'good', 52, 1.35);
      } else stamp(word, style, stale ? 48 : big || line || e.spot ? 86 : 64);
      if (e.spot) { props.ring(e.x, e.y, 3, false, e.z); hype = 1; }
      if (e.combo && !stale && (e.mix >= 2 || line)) {
        props.pow(e.x - S.p.side * 0.65, e.y, big ? 2.6 : 1.8, big ? 0xff693b : 0x34e6bd, COL.white, e.z - 1.2);
        props.ring(e.x, e.y, 2.4, false, e.z);
        hit(big ? 0.065 : 0.04, big ? 0.34 : 0.18, 0.3);
        if (line) { impact(COL.white, COL.ink, 0.065); slowmo(0.6, 0.22); }
        buzz(big ? 40 : 18);
      }
      hype = stale ? hype * 0.6 : Math.min(1, hype + e.mix * 0.12);
      flyScore(e.pts);
      if (shots.cand && e.pts > (shots.trick?.pts || 0)) {
        shots.trick = { ...shots.cand, pts: e.pts, word, style, text: e.names.join(' + ') };
      }
      if (line && e.combo % 20 === 0) flagShow(e.combo + ' IN', 'FOLGE');
      else if (line && e.combo % 10 === 0 || big && e.combo && !stale && !carded) cardShow();
      if (line) snap('line', { word: 'FLOW!', style: 'good', text: e.combo + ' in Folge', zoom: 1.7, wait: 0.35 });
    },
    bail(e) {
      stamp('CRASH!', 'tot', 82);
      props.dust(e.x, e.y, 14, undefined, e.z); hit(0.085, 0.5, 0.25); buzz(55);
      hype *= 0.4;
      audio.mood({ level: S.rank + 1 });
      snap('bail', { word: 'CRASH!', style: 'tot', text: 'Gleich noch mal!', zoom: 1.6, wait: 0.26 });
    },
    hurry() { comic.shout('NOCH 10 SEKUNDEN!', 1.3); },
    end() {
      state = 'over'; endT = 1.5;
      comic.shout('ZEIT IST UM!', 1.5);
      snap('end', { rank: 6, word: '', text: 'Feierabend.', zoom: 1.4 });
    },
  };
  function watchAir() {
    const p = S.p;
    if (!flagShot && choreo.full && p.mode !== 'grind' && !pending) { flagShot = true; snap('flag', { wait: 0, x: 0, y: 6, z: -17, zoom: 1.15, word: '', text: 'Die Kurve zeigt Flagge.' }); }
    if (p.mode === 'grind' || p.mode === 'stall') {
      if (!grindShot && Math.max(p.grindT, p.stallT) > (p.mode === 'grind' ? 0.42 : 0.2)) {
        grindShot = airShot = true;
        snap('cand', { wait: 0, zoom: 1.4 });
      }
    } else if (p.mode === 'plant' && !airShot && p.plantT > 0.29) {
      airShot = true;
      snap('cand', { wait: 0, zoom: 1.5 });
    } else if (p.mode !== 'air' && p.mode !== 'plant') airShot = false;
    else if (p.mode === 'air' && !airShot && p.vy < 0.3 && !pending) {
      airShot = true;
      snap('cand', { wait: 0, zoom: 1.4 });
    }
  }
  function drain() {
    for (const e of S.events) { const o = e.type === 'land' ? { grade: e.grade, n: e.names.length } : e; if (ON[e.type]) ON[e.type](e); audio.fx(e.type, o); LESSON.forEach((l, i) => { if (!memory.lessons.includes(i) && l.done(e)) { memory.lessons.push(i); save('memory', memory); nag = 1.2; } }); } 
  }
  const el = {};
  for (const id of ['score', 'combo', 'time', 'rank', 'goal', 'moves', 'fly', 'airtime', 'remaining', 'swap']) el[id] = $(id);
  function flyScore(n) { el.fly.textContent = '+' + nf(n); el.fly.classList.remove('go'); void el.fly.offsetWidth; el.fly.classList.add('go'); }
  function hud(dt) {
    shownScore = Math.abs(S.score - shownScore) < 2 ? S.score : lerp(shownScore, S.score, 1 - Math.exp(-dt * 11));
    const r = Sim.RANKS[S.rank], p = S.p, time = S.mode === 'run' ? clock(S.time) : 'Frei';
    el.airtime.hidden = p.mode !== 'air';
    if (!el.airtime.hidden) {
      const left = Sim.airLeft(S);
      el.remaining.style.transform = 'scaleX(' + left / (p.flight + left) + ')';
      el.remaining.style.background = Sim.trickLeft(p) > left || (p.grabOn && left < 0.3) ? '#ff6049' : 'var(--acid)';
    }
    const key = [Math.round(shownScore), S.combo, S.mult, S.repeat, S.rank, S.progress, time, Sim.payout(S, true), p.grabOn].join();
    if (key !== hudKey) {
      hudKey = key;
      el.score.textContent = nf(shownScore);
      el.combo.textContent = '×' + clamp(S.mult, 1, 10);
      el.combo.classList.toggle('one', S.mult < 2);
      el.combo.classList.toggle('hot', S.mult >= 5);
      el.time.textContent = time;
      el.time.classList.toggle('low', S.mode === 'run' && S.time <= 10);
      el.rank.textContent = r.name;
      el.goal.textContent = r.count ? (r.moves === 1 ? '1 Trick landen' : r.moves + 'er-Kombi') +
        (r.count > 1 ? ' · ' + S.progress + '/' + r.count + ' in Folge' : '') : S.combo + ' in Folge';
      el.swap.hidden = !S.repeat || p.mode === 'air' && Sim.isNew(S);
      el.moves.hidden = !p.tricks.length;
      el.moves.textContent = Sim.trickNames(p).join(' + ') + '   +' + nf(Sim.payout(S, true));
    }
    const bk = time + S.rank + S.progress;
    if (bk !== boardKey) {
      if (boardKey && S.mode === 'run' && S.time < 10 && S.time > 0) audio.fx('tickdown');
      boardKey = bk;
      world.board(time.toUpperCase(), r.name.toUpperCase(), S.progress, r.count || 1);
    }
  }

  // ---- Input ----------------------------------------------------------------------------------------------------
  const KEYS = { Space: 'pump', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'kick', KeyS: 'grab', KeyD: 'spin', KeyF: 'grind' };
  const press = (k, on) => { if (on && !held[k]) tap[k] = true; held[k] = on; }, release = () => { for (const k in held) held[k] = tap[k] = false; };
  const typing = () => document.activeElement && document.activeElement.tagName === 'INPUT';
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || state === 'boot') return; if (typing() && e.code !== 'Escape') return; const a = KEYS[e.code]; if (e.code !== 'Tab') audio.unlock(); if (secret(e)) return;
    if (state === 'play' && !sheet) { if (a) { e.preventDefault(); if (!e.repeat) press(a, true); return; } if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') return open('pause'); if (e.code === 'Backspace') { e.preventDefault(); return start(S.mode); } if (e.code === 'KeyK') { prefs.cam = prefs.cam ? 0 : 1; keep(); comic.caption(prefs.cam ? 'Kamera: nah dran' : 'Kamera: ganze Rampe', 1.4); return; } }
    if (e.repeat && !/^Arrow/.test(e.code)) return; if (e.code === 'KeyM' || e.code === 'KeyB') return mute(!prefs.mute);
    if (sheet) { if (e.code === 'Escape' || (sheet === 'pause' && e.code === 'KeyP')) { e.preventDefault(); return back(); } if (e.code === 'Backspace' && sheet === 'pause') { e.preventDefault(); return start(S.mode); } if (e.code === 'Enter' && sheet === 'results' && !/BUTTON|A/.test(document.activeElement.tagName)) { e.preventDefault(); return start('run'); } return nav(e); }
    if (state === 'menu') { if (e.code === 'Enter' && !/BUTTON|A/.test(document.activeElement.tagName)) { e.preventDefault(); return start('run'); } if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); return cast(e.code === 'ArrowRight' ? 1 : -1); } nav(e); }
  });
  addEventListener('keyup', e => { const a = KEYS[e.code]; if (a) press(a, false); }); addEventListener('blur', () => { release(); if (state === 'play' && !sheet && !manual) open('pause'); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { release(); if (state === 'play' && !sheet) open('pause'); if (audio.context && audio.context.suspend) audio.context.suspend(); } else if (audio.context) audio.unlock(); }); addEventListener('pointerdown', () => audio.unlock());
  function nav(e) { if (e.code !== 'ArrowUp' && e.code !== 'ArrowDown') return; const box = sheet ? $(sheet) : $('menu'), list = [...box.querySelectorAll('button,a,input')].filter(b => b.offsetParent && !b.disabled); if (!list.length || (document.activeElement.type === 'range')) return; e.preventDefault(); const i = list.indexOf(document.activeElement); list[(i + (e.code === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus(); audio.fx('ui'); }
  for (const b of document.querySelectorAll('[data-act]')) { const k = b.dataset.act, off = e => { e.preventDefault(); press(k, false); b.classList.remove('on'); }; b.addEventListener('pointerdown', e => { e.preventDefault(); audio.unlock(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } press(k, true); b.classList.add('on'); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, off); b.addEventListener('contextmenu', e => e.preventDefault()); }
  const PAD = { 0: 'pump', 2: 'kick', 1: 'grab', 3: 'spin', 4: 'grind', 5: 'grind', 7: 'grind', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }, padWas = {}; let padStart = false;
  function pollPad() { const g = navigator.getGamepads && [...navigator.getGamepads()].find(Boolean); if (!g) return; const now = {}; for (const i in PAD) if (g.buttons[i] && g.buttons[i].pressed) now[PAD[i]] = true; const [ax = 0, ay = 0] = g.axes; if (ax < -0.45) now.left = true; if (ax > 0.45) now.right = true; if (ay < -0.55) now.up = true; if (ay > 0.55) now.down = true; for (const k in held) if (!!now[k] !== !!padWas[k]) { pad = true; press(k, !!now[k]); padWas[k] = !!now[k]; } const st = !!(g.buttons[9] && g.buttons[9].pressed); if (st && !padStart) { if (sheet === 'pause') back(); else if (state === 'play' && !sheet) open('pause'); else if (state === 'menu' || sheet === 'results') start('run'); } padStart = st; }

  // ---- Screens ------------------------------------------------------------------------------------------------------
  const SHEETS = ['pause', 'help', 'settings', 'hall', 'results']; let from = '';
  function show(name) { audio.pauseShow(!!name && name !== 'results'); sheet = name; for (const s of SHEETS) $(s).hidden = s !== name; document.body.classList.toggle('sheet', !!name); $('menu').hidden = state !== 'menu' || !!name; $('pip').hidden = state !== 'menu' || !!name; $('hud').hidden = !(state === 'play' || state === 'over') || name === 'results'; $('touch').hidden = !(state === 'play' && !name && touch); if (name) { const f = $(name).querySelector('[data-first]') || $(name).querySelector('button'); if (f && !(name === 'results' && !$('entry').hidden)) f.focus({ preventScroll: true }); } else if (document.activeElement) document.activeElement.blur(); }
  function open(name) { if (name === 'pause') { release(); audio.muffle(true); $('pauseNote').textContent = nf(S.score) + ' Punkte · ' + Sim.RANKS[S.rank].name + ' · ' + S.combo + ' in Folge'; } else from = sheet; if (name === 'hall') refreshHall(); if (name === 'settings') syncSettings(); audio.fx('ui'); show(name); }
  function back() { audio.fx('ui'); if (sheet === 'pause') { audio.muffle(false); show(''); return; } if (sheet === 'results') return menu(); const f = from; from = ''; show(f); }
  function menuBoard() { world.board(hall.length ? nf(hall[0].score) : '1:30', hall.length ? 'REKORD: ' + hall[0].name.toUpperCase() : 'HEUSI FLOW', 5, 5); }
  function menu() { audio.stopShow(); state = 'menu'; S = null; choreo.clear(); comic.clear(); props.clear(); rider.reset(); acc = freeze = slow = 0; world.setLook(prefs.look); menuBoard(); audio.muffle(false); audio.play('strut'); boardKey = ''; syncCast(); show(''); }
  function start(mode) {
    runToken = api && mode === 'run' ? request('/run', {}).then(data => data.token).catch(() => null) : null;
    audio.stopShow(); audio.unlock(); S = Sim.create({ mode }); state = 'play'; acc = freeze = slow = impactT = shake = punch = 0; shownScore = 0; el.fly.classList.remove('go'); boardKey = hudKey = ''; hype = 0.3; shots = {}; pending = null; airShot = grindShot = rhythm = unlocked = false; autos = 0; lastHint = -1; nag = 0.7; release(); comic.clear(); props.clear(); rider.setCast(prefs.cast); world.setLook(prefs.look); choreo.clear(); carded = false; flagShot = true; portrait(); rider.reset(); copy(prev); audio.muffle(false); audio.play('punk'); audio.mood({ level: 1 }); audio.fx('go'); comic.word('LOS', 0.5, 0.36, { screen: true, style: 'wucht', size: 150, life: 0.7 }); from = ''; show(''); interpolate(); aim(0, true); hud(0);
  }
  const castList = () => Object.keys(Rider.CAST).filter(k => k !== 'kern' || memory.kern);
  function cast(d) { const l = castList(), i = (l.indexOf(prefs.cast) + d + l.length) % l.length; prefs.cast = l[i]; keep(); audio.fx('ui'); syncCast(); }
  const castName = $('castName');
  function syncCast() {
    if (prefs.cast === 'kern' && !memory.kern) prefs.cast = 'kalle';
    rider.setCast(prefs.cast); castName.value = riderName(); $('castLine').textContent = rider.cast.line;
    if (choreo.kind === 'flag') { portrait(); rider.reset(); choreo.repaintFlag('LEGENDE', flagName(), face); }
  }
  castName.addEventListener('focus', () => { if (!prefs.riderName) castName.select(); });
  castName.addEventListener('input', () => {
    prefs.riderName = castName.value.trim().slice(0, 14); keep();
    if (choreo.kind === 'flag') choreo.repaintFlag('LEGENDE', flagName(), face);
  });
  castName.addEventListener('blur', () => { castName.value = riderName(); });
  castName.addEventListener('keydown', e => {
    if (!e.isComposing && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.stopPropagation(); castName.blur(); }
  });
  function mute(m) { prefs.mute = m; keep(); audio.mute(m); for (const b of document.querySelectorAll('[data-do=mute]')) { b.setAttribute('aria-pressed', m); b.textContent = m ? 'Ton an' : 'Ton aus'; } }
  function syncSettings() { $('setMusic').value = prefs.music * 100; $('setSfx').value = prefs.sfx * 100; $('setCalm').checked = prefs.calm; $('setCam').checked = prefs.cam === 1; for (const b of document.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', b.dataset.look === prefs.look); }
  $('setMusic').addEventListener('input', e => { prefs.music = e.target.value / 100; audio.volume({ music: prefs.music }); keep(); }); $('setSfx').addEventListener('input', e => { prefs.sfx = e.target.value / 100; audio.volume({ sfx: prefs.sfx }); keep(); }); $('setSfx').addEventListener('change', () => audio.fx('land', { n: 2 })); $('setCalm').addEventListener('change', e => { prefs.calm = e.target.checked; keep(); }); $('setCam').addEventListener('change', e => { prefs.cam = e.target.checked ? 1 : 0; keep(); });
  for (const b of document.querySelectorAll('[data-look]')) b.addEventListener('click', () => { prefs.look = b.dataset.look; keep(); if (state === 'menu') { world.setLook(prefs.look); } syncSettings(); });
  const DO = { play: () => start('run'), free: () => start('free'), again: () => start(S ? S.mode : 'run'), menu, back, help: () => open('help'), settings: () => open('settings'), hall: () => open('hall'), pause: () => open('pause'), prev: () => cast(-1), next: () => cast(1), mute: () => mute(!prefs.mute), quit: () => { audio.muffle(false); if (S.stats.airs > 1 || S.score > 0) { state = 'over'; results(); } else menu(); }, save: savePage, clear: () => { if (api) return; if (hall.length && $('clearHall').dataset.sure) { hall = []; save('hall', hall); renderHall(); $('clearHall').textContent = 'Liste leeren'; delete $('clearHall').dataset.sure; } else { $('clearHall').dataset.sure = 1; $('clearHall').textContent = 'Wirklich leeren?'; } } };
  document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && DO[b.dataset.do]) { audio.unlock(); DO[b.dataset.do](); } });

  // ---- Results --------------------------------------------------------------------------------------------------------
  const rankOf = score => { const i = hall.findIndex(h => score > h.score); return i >= 0 ? i : hall.length; };
  function results() {
    const st = S.stats, run = S.mode === 'run'; memory.runs++; save('memory', memory); comic.clear(); const order = ['trick', 'flag', 'line', 'bail', 'end', 'start', 'cand'];
    const list = order.filter(k => k !== 'cand' || !shots.trick).map(k => shots[k]).filter(Boolean).slice(0, 4).sort((a, b) => a.at - b.at);
    const rank = Sim.RANKS[S.rank].name;
    pageCanvas = Comic.page(list, { no: memory.runs, date: new Date().toLocaleDateString('de-DE'), rider: riderName(), score: S.score, lines: [rank, `Längste Serie: ${st.bestCombo}`, `Höchster Flug ${metres(Math.max(0, st.bestAir))}`, `${st.landed} Tricks, ${st.bails} Stürze`] }); const old = $('page'); pageCanvas.id = 'page'; pageCanvas.setAttribute('role', 'img'); pageCanvas.setAttribute('aria-label', `Comicseite dieses Laufs: ${nf(S.score)} Punkte, ${rank}.`); old.replaceWith(pageCanvas);
    $('resTitle').textContent = run ? 'Dein Run' : 'Frei gefahren'; $('resScore').textContent = nf(S.score); $('resStats').replaceChildren(...[['Rang', rank], ['Längste Serie', st.bestCombo], ['Größte Kombi', st.bestMix], ['Höchster Flug', metres(Math.max(0, st.bestAir))], ['Perfekte Pumps', st.perfekt], ['Längster Grind', metres(st.bestGrind)], ['Zugaben', st.spots], ['Beste Landung', st.biggest ? `${st.biggest.split(' + ').slice(0, 4).join(' + ')} · ${nf(st.bestPot)}` : '–']].flatMap(([a, b]) => { const d = document.createElement('dt'), v = document.createElement('dd'); d.textContent = a; v.textContent = b; return [d, v]; }));
    const r = rankOf(S.score), ok = run && S.ended && S.score > 0 && r < 10;
    $('entry').hidden = !ok; $('entryDone').hidden = true;
    if (ok) {
      $('entryRank').textContent = api ? 'Top Ten' : `Platz ${r + 1}`;
      $('entryName').value = prefs.riderName || prefs.name;
      $('entryName').disabled = $('entry').querySelector('button').disabled = false;
      if (api) runToken.then(token => {
        if (!token && S?.stats === st) {
          $('entry').hidden = true; $('againBtn').focus({ preventScroll: true });
          entryNote('Nicht gespeichert. Beim Start war die Online-Liste nicht erreichbar.');
        }
      });
    }
    $('unlock').hidden = !unlocked; audio.play('strut'); show('results'); if (ok && !touch) $('entryName').focus({ preventScroll: true });
  }

  // The shared list never reads or writes scores in browser storage.
  async function request(path, data) {
    const response = await fetch(api + path, {
      method: data ? 'POST' : 'GET', signal: AbortSignal.timeout(10000),
      headers: data ? { 'Content-Type': 'application/json' } : {}, body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  let hallRequest = 0;
  async function refreshHall() {
    if (!api) return renderHall();
    $('hallList').replaceChildren();
    $('clearHall').hidden = true;
    const id = ++hallRequest;
    $('hallNote').textContent = 'Online-Liste wird geladen …';
    try {
      const { entries } = await request('');
      if (id !== hallRequest) return;
      if (!Array.isArray(entries)) throw new Error();
      hall = entries;
      $('hallNote').textContent = 'Online · Top Ten aller Spieler';
      renderHall(); if (state === 'menu') menuBoard();
    } catch {
      if (id === hallRequest) $('hallNote').textContent = 'Online-Liste gerade nicht erreichbar.';
    }
  }
  function entryNote(message) { $('entryDone').hidden = false; $('entryDone').textContent = message; }
  $('entry').addEventListener('submit', async e => {
    e.preventDefault();
    const input = $('entryName'), button = $('entry').querySelector('button');
    if (sheet !== 'results' || $('entry').hidden || button.disabled) return;
    const run = S, nickname = input.value.trim().slice(0, 14), name = nickname || riderName();
    let place = rankOf(run.score) + 1;
    if (api) {
      input.disabled = button.disabled = true; entryNote('Wird eingetragen …');
      try {
        const token = await runToken;
        if (!token || S !== run) return;
        const { bestAir, bestCombo, landed, bails } = run.stats;
        const data = await request('', { token, name, score: run.score, riderRank: run.rank,
          bestAir, bestCombo, landed, bails, client: crypto.randomUUID() });
        if (S !== run) return;
        if (!Array.isArray(data.entries) || !Number.isInteger(data.rank)) throw new Error();
        hallRequest++; hall = data.entries; place = data.rank;
      } catch (error) {
        if (S !== run) return;
        input.disabled = button.disabled = false;
        const reason = {
          name: 'Nicht gespeichert. Bitte prüfe die Zeichen im Namen.',
          invalid: 'Nicht gespeichert. Bitte prüfe deinen Namen.',
          token_expired: 'Nicht gespeichert. Die Zeit zum Eintragen ist abgelaufen.',
          token_too_young: 'Nicht gespeichert. Bitte versuche es gleich noch einmal.',
          rate_limited: 'Nicht gespeichert. Bitte warte etwas und versuche es erneut.'
        }[error.message];
        entryNote(reason || 'Eintrag nicht bestätigt. Bitte prüfe die Bestenliste oder versuche es erneut.');
        return;
      }
    } else {
      hall.splice(place - 1, 0, { name, score: run.score, rank: run.rank, cast: prefs.cast, date: new Date().toISOString().slice(0, 10) });
      hall = hall.slice(0, 10); save('hall', hall);
    }
    prefs.name = nickname; keep(); $('entry').hidden = true;
    entryNote(place <= 10 ? `${name} steht auf Platz ${place}.` : `Platz ${place}. Für die Top Ten hat es nicht gereicht.`);
    $('againBtn').focus({ preventScroll: true });
  });
  function renderHall() {
    const rows = hall.map((h, i) => {
      const row = document.createElement('li'), pos = document.createElement('b');
      const name = document.createElement('span'), score = document.createElement('strong');
      pos.textContent = i + 1;
      const rank = Sim.RANKS[h.riderRank ?? h.rank];
      name.textContent = rank ? h.name + ' · ' + rank.name : h.name;
      score.textContent = nf(h.score);
      row.append(pos, name, score);
      return row;
    });
    if (!rows.length) rows.push(Object.assign(document.createElement('li'), { className: 'none', textContent: 'Noch steht hier niemand. Ein Run reicht.' }));
    $('hallList').replaceChildren(...rows);
    $('clearHall').hidden = !!api || !hall.length;
  }
  function savePage() { if (!pageCanvas) return; pageCanvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `heusi-flow-${memory.runs}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png'); }

  // ---- Frame ------------------------------------------------------------------------------------------------------------
  const FIELDS = ['x', 'y', 'z', 'c', 'vx', 'vy', 's', 'kick', 'flipA', 'spinA'], copy = to => { for (const f of FIELDS) to[f] = S.p[f]; to.mode = S.p.mode; };
  function advance(dt, control) {
    let k = 1; if (slow > 0) { slow -= dt; k = prefs.calm ? 1 : slowK; } if (freeze > 0) { freeze -= dt; return 0; } acc += dt * k; let n = 0;
    while (acc >= Sim.DT && n < 14 && !S.ended) { copy(prev); if (control) control(); else for (const a in inp) inp[a] = held[a] || tap[a]; Sim.step(S, inp); for (const a in tap) tap[a] = false; acc -= Sim.DT; n++; if (S.events.length) { drain(); if (freeze > 0) break; } } if (n >= 14) acc = 0;
    return dt * k;
  }
  function interpolate() { const a = clamp(acc / Sim.DT, 0, 1), p = S.p; for (const f of FIELDS) view[f] = p.mode !== prev.mode || Math.abs(p[f] - prev[f]) > ('sxyz'.includes(f) ? 0.6 : 1.2) ? p[f] : lerp(prev[f], p[f], a); view.left = p.mode === 'air' ? Sim.airLeft(S) : 0; }
  const overlay = {}, holdBtn = document.querySelector('#touch .hold'), edgeBtn = document.querySelector('#touch .edge');
  /** What the overlay shows of the next decision: the strip for the pump, the ring for a grind or handplant. */
  function cues(p, dt) {
    const c = p.cue, first = !memory.lessons.includes(3);
    if (p.mode === 'ramp' && c && !p.graded && (c.rising || rhythm)) {
      const u = Math.max(4, Math.abs(p.u)), t = (c.ideal - p.s) * c.dir / u, over = (p.s - c.to) * c.dir / u;
      if (t < 0.55 && over < 0.12 && (view.c > 0.4 || first)) {
        const path = [];
        for (let i = 0; i <= 10; i++) { const q = Sim.ramp(lerp(c.from, c.to, i / 10)); path.push([q.x + q.ty * 0.2, q.y - q.tx * 0.2, view.z]); }
        const q = Sim.ramp(c.ideal);
        overlay.pump = { path, at: [q.x + q.ty * 0.2, q.y - q.tx * 0.2, view.z], t: Math.max(0, t), hot: Sim.inZone(p), past: over > 0 };
      }
    }
    if (p.mode === 'grind' && !p.dropT) {
      overlay.plant = { x: p.side * (Sim.WALL - 1.95), y: Sim.H + 1.1, z: view.z, k: p.grindK, green: Sim.COPING.green };
      if ((sparkT -= dt) <= 0) { sparkT = 0.016; props.burst(p.x, Sim.H + 0.1, 2, { z: view.z - p.dirZ * 0.3, v: 1.2 + p.vz * 0.9, up: 1.6, c: [0xffcf56, 0xff7a3c, 0xfff6e2], r: 0.045, life: 0.36, g: 13 }); }
    }
    if (p.mode === 'plant' && !p.dropT) overlay.plant = { x: p.side * (Sim.WALL - 2), y: Sim.H + 1.2, z: view.z, k: p.plantT / Sim.PLANT.max, green: Sim.PLANT.green / Sim.PLANT.max };
  }
  function frame(dt, control) {
    time += dt; impactCd -= dt; impactT -= dt; Ink.print.uImpact.value = impactT > 0 ? 1 : 0; Ink.print.uTick.value = Math.floor(time * 15); let vdt = dt; overlay.pump = overlay.plant = null; overlay.capY = touch && state === 'play' ? H * (H > W ? 0.70 : 0.93) : 0;
    if (state === 'menu') {
      HERO.set(H > W ? 3.02 : 3.2, -0.4, 9);
      rider.hero(HERO, -0.12, dt, time, 'grin'); props.update(null, dt, time);
      hype = lerp(hype, 0.32, dt);
    } else if (S) {
      if (sheet && sheet !== 'results') vdt = 0; else if (state === 'play') { vdt = advance(dt, control); watchAir(); coach(dt); } else if (state === 'over') { if (endT > 0 && (endT -= dt) <= 0) results(); vdt = sheet ? 0 : dt * 0.4; }
      interpolate(); const p = S.p; speed = p.mode === 'ramp' ? Math.abs(p.u) : Math.hypot(p.vx, p.vy); hype = Math.max(Math.min(0.78, 0.2 + S.combo * 0.065), hype - vdt * 0.16); rider.update(S, view, vdt, time); props.update(S, vdt, time); if (!sheet) hud(dt);
      if (state === 'play' && !sheet) cues(p, vdt);
      if (touch) { holdBtn.classList.toggle('now', !!overlay.pump && overlay.pump.hot); edgeBtn.classList.toggle('now', p.mode === 'grind' && !!overlay.plant && p.grindK >= Sim.COPING.green); }
      const sp = prefs.calm ? 0 : clamp((speed - 10) / 8, 0, 0.42); Ink.print.uSpeed.value = lerp(Ink.print.uSpeed.value, state === 'play' ? sp : 0, 1 - Math.exp(-dt * 12)); const [fx, fy] = project(view.x, view.y + 1, view.z); Ink.print.uFocus.value.set(clamp(fx / W, 0, 1), clamp(1 - fy / H, 0, 1));
    }
    Ink.print.uMis.value = prefs.calm ? 0 : shake * 3; Ink.print.uDim.value = lerp(Ink.print.uDim.value, sheet ? 0.55 : 0, 1 - Math.exp(-dt * 10)); choreo.update(sheet && sheet !== 'results' ? 0 : dt); world.busy = choreo.busy; world.update(time, hype, S && state !== 'menu' ? S.spot : null, dt); aim(dt, false); audio.frame({ on: state === 'play' && !sheet, hype, speed, grind: S && S.p.mode === 'grind' && !S.p.dropT && state === 'play' && !sheet ? S.p.vz : 0, ramp: S && S.p.mode === 'ramp' && state === 'play' && !sheet, air: S && S.p.mode === 'air' && state === 'play' && !sheet });
  }
  const HERO = new T.Vector3(3.2, -0.4, 9);
  function draw(dt) { ink.render(scene, camera); if (S && state !== 'menu') takeShot(dt || 1 / 60); comic.draw(dt, project, overlay); }
  let before = 0, slowFrames = 0, frames = 0;
  function loop(now) { requestAnimationFrame(loop); const raw = (now - before) / 1000; before = now; if (manual) return; const dt = clamp(raw, 0, 0.05); pollPad(); frame(dt); draw(dt); if (raw < 0.2 && !TEST) { frames++; if (raw > 0.021) slowFrames++; if (frames >= 100) { if (slowFrames > 55 && quality > 0.5) { quality = Math.max(0.5, quality - 0.17); resize(); } frames = slowFrames = 0; } } }

  async function boot() {
    try { await Promise.all([document.fonts.load('40px Anton', 'FLOW'), document.fonts.load('700 20px "Space Grotesk"', 'FLOW')]); } catch { /* fallback font */ }
    try { ink = Ink.create($('world')); } catch (err) { $('fatal').hidden = false; $('boot').hidden = true; console.warn('WebGL 2:', err.message); return; }
    world = World.build(scene); choreo = Choreo.create(scene, world.stand); rider = Rider.create(scene, world); props = Props.create(scene); comic = Comic.create($('comic')); addEventListener('resize', resize); resize(); audio.volume(prefs); mute(prefs.mute); syncSettings(); menu();
    if (api) {
      $('entryScope').textContent = '· Name und Punkte öffentlich';
      $('entry').querySelector('button').textContent = 'Veröffentlichen';
      $('entryName').required = true;
      $('entryName').pattern = '.*\\S.*';
      refreshHall();
    }
    aim(0, true); frame(1 / 60); draw(1 / 60); $('boot').hidden = true; document.body.classList.add('ready'); requestAnimationFrame(t => { before = t; loop(t); });
  }
  if (TEST) window.__flow = { get S() { return S; }, get state() { return state; }, get sheet() { return sheet; }, prefs, memory, audio, get hall() { return hall; }, get shots() { return shots; }, get comic() { return comic; }, get rider() { return rider; }, get choreo() { return choreo; }, get face() { return face; }, view, cam, camera, start, menu, open, back, press, results, frame, draw, project, get page() { return pageCanvas; }, set manual(v) { manual = v; }, get manual() { return manual; },
    /** Plays on by itself: seconds of real frames with the pilot (skill 0..1) or a script on the controls. */
    run(sec, o = {}) { manual = true; for (let i = 0; i < sec * 60 && (state === 'play' || state === 'over' || state === 'menu'); i++) { if (sheet === 'results') break; frame(1 / 60, o.keys ? () => { for (const k in inp) inp[k] = held[k] || tap[k]; } : () => Sim.pilot(S, inp, o.skill ?? 0.8)); if (o.draw || pending) draw(1 / 60); else comic.draw(1 / 60, project, overlay); if (o.until && o.until(S)) break; } draw(1 / 60); return S ? { clock: S.clock, score: S.score, rank: S.rank, mode: S.p.mode } : null; } };
  boot();
})();
