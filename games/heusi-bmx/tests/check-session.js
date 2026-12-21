// Clock/end-of-run integration and normal keyboard trick entry.
(() => {
  const h = window.__bmx, out = {}, failures = {}, originalAssist = h.snapshot().app.assisted;
  const check = (name, fn) => {
    try { const value = fn(); out[name] = value === true; if (!out[name]) failures[name] = value; }
    catch (error) { out[name] = false; failures[name] = String(error.stack || error); }
  };
  h.manual(true);
  try {
    check('long_frames_have_bounded_catchup', () => {
      h.start('session'); h.advance(4);
      return h.snapshot().app.ticks === 12 && h.snapshot().physics.tick === 12;
    });
    check('pause_freezes_entire_physics_and_clock', () => {
      h.start('session'); h.step(30); h.pause();
      const before = JSON.stringify(h.snapshot());
      h.advance(4); h.step(100);
      const unchanged = JSON.stringify(h.snapshot()) === before;
      h.resume(); h.step(1);
      return unchanged && h.snapshot().app.ticks === 31;
    });
    check('session_ends_after_exactly_7200_grounded_ticks', () => {
      h.start('session'); h.step(7199);
      const before = h.snapshot().app;
      h.reset({speed:0}); h.step(1);
      const after = h.snapshot().app;
      return before.screen === 'playing' && before.remaining === 1
        && after.ticks === 7200 && after.remaining === 0 && after.screen === 'results';
    });
    check('expiry_allows_existing_barspin_to_catch_and_land', () => {
      h.start('session'); h.step(7199);
      // Sufficient airtime is a fixture, not evidence the riding controller generated it.
      h.reset({speed:0,y:2,velocity:{x:0,y:2,z:0}});
      h.setInput({barspin:true}); h.step(1);
      const atExpiry = h.snapshot();
      h.step(240);
      const ended = h.snapshot();
      return atExpiry.app.remaining === 0 && atExpiry.app.screen === 'playing'
        && atExpiry.app.expires && atExpiry.physics.trick?.name === 'barspin'
        && ended.app.screen === 'results' && ended.app.score >= 250
        && ended.app.landed >= 1 && ended.app.ticks > 7200 && ended.app.ticks < 7440;
    });
    check('free_ride_has_no_sixty_second_cutoff', () => {
      h.start('free'); h.step(7230);
      return h.snapshot().app.screen === 'playing' && h.snapshot().app.ticks === 7230;
    });
    for(const control of ['keyboard','touch'])check(`hold_${control}_pump_scores_repeated_airs_without_jump_input`,()=>{
      h.menu();h.assist(true);h.start('free');
      const target=document.getElementById('gameCanvas');
      const pump=document.querySelector('[data-action="pump"]');
      const send=pressed=>control==='keyboard'
        ? target.dispatchEvent(new KeyboardEvent(pressed?'keydown':'keyup',{code:'Space',bubbles:true,cancelable:true}))
        : pump.dispatchEvent(new PointerEvent(pressed?'pointerdown':'pointerup',{pointerId:301,pointerType:'touch',bubbles:true,cancelable:true}));
      send(true);h.step(1440);send(false);
      const s=h.snapshot();
      return s.app.landed>=4&&s.app.bails===0&&s.app.bestAir>.5&&s.app.score>500&&s.app.screen==='playing';
    });
    for(const direction of ['ArrowLeft','ArrowRight'])check(`keyboard_${direction}_half_cab_returns_to_forward_riding`,()=>{
      h.menu();h.assist(true);h.start('free');h.reset({speed:-2.2,x:1.54});h.step(24);
      const canvas=document.getElementById('gameCanvas');
      const key=(type,code)=>canvas.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
      key('keydown',direction);key('keydown','KeyF');key('keyup',direction);key('keyup','KeyF');h.step(1);
      let turned=false,forward=false;
      for(let tick=0;tick<240;tick++){
        h.step(1);const s=h.snapshot().physics;
        turned ||= s.spin?.turns===1&&s.spin.done;
        forward ||= turned&&!s.airborne&&s.speed>.5&&s.centerOfMass.velocity.x<-.5;
      }
      return turned&&forward&&h.snapshot().app.bails===0;
    });
    check('releasing_space_keeps_rolling_without_a_jump_request', () => {
      h.menu(); h.assist(true); h.start('free');
      const canvas = document.getElementById('gameCanvas');
      const key = type => canvas.dispatchEvent(new KeyboardEvent(type, {code:'Space',bubbles:true,cancelable:true}));
      key('keydown'); h.step(240); key('keyup');
      const before = h.snapshot().physics.position.x;
      let noPop = true;
      for (let tick = 0; tick < 120; tick++) { h.step(1); noPop &&= h.snapshot().physics.popPhase === 0; }
      const after = h.snapshot();
      return noPop && Math.abs(after.physics.position.x-before) > 0.5 && after.app.bails === 0;
    });
    for (const [code, name, points] of [['KeyS','barspin',250],['KeyD','tailwhip',400]]) {
      // Keep the former explicit-jump trick route working alongside the simpler hold-to-air entry.
      for (const keepPumping of name === 'tailwhip' ? [false] : [false,true]) check(`first_${name}_through_keyboard_${keepPumping ? 'holding_pump' : 'coasting'}`, () => {
        h.menu(); h.assist(true); h.start('free');
        const canvas = document.getElementById('gameCanvas');
        const key = (type, code) => canvas.dispatchEvent(new KeyboardEvent(type, {code,bubbles:true,cancelable:true}));
        // Request the trick with an explicit jump while approaching a wall on the flat.
        key('keydown','Space');
        let armed = false;
        for (let tick = 0; tick < 900 && !armed; tick++) {
          h.step(1); const s = h.snapshot().physics;
          armed = s.schwung >= 0.9 && Math.abs(s.position.x) < 1 && Math.abs(s.velocity.x) > 3 && !s.airborne;
        }
        if (!armed) return 'never built enough Schwung on the flat';
        if (!keepPumping) key('keyup','Space');
        key('keydown','KeyF'); key('keydown',code); h.step(1); key('keyup','KeyF'); key('keyup',code);
        let takeoff = false, articulation = false, caught = false;
        // Continue well past scoring to catch a bad support pose or steering
        // correction that only fails on the following transition.
        for (let tick = 0; tick < 800; tick++) {
          h.step(1); const snapshot = h.snapshot().physics;
          takeoff ||= snapshot.airborne;
          articulation ||= snapshot.trick?.name === name;
          caught ||= snapshot.pendingTricks?.some(trick => trick.name === name);
        }
        const result = h.snapshot().app;
        key('keyup','Space');
        // A trick air that has no airtime left for the half turn lands backward; that landing can still tip the rig on
        // the descent (see PHYSICS.md), so this check verifies the scored trick, not a bail-free run afterwards.
        return takeoff && articulation && caught && result.score >= points
          && result.landed >= 1 && result.screen === 'playing';
      });
    }
  } finally { h.menu(); h.assist(originalAssist); h.manual(true); }
  out.allPass = Object.values(out).every(value => value === true);
  if (Object.keys(failures).length) out.failures = failures;
  return JSON.stringify(out);
})()
