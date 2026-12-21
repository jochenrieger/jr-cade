// Evaluate after ?test=1 has booted. No long riding or network access is needed.
// The single injected land event tests the game/UI/storage event contract, not trick physics.
(async () => {
  'use strict';
  const h = window.__bmx;
  const out = {}, failures = {};
  const check = (name, fn) => {
    try {
      const result = fn();
      out[name] = result === true;
      if (!out[name]) failures[name] = result;
    } catch (error) {
      out[name] = false;
      failures[name] = String(error && error.stack || error);
    }
  };
  if (!h || !h.ready) return JSON.stringify({runtime_ready:false, allPass:false});
  const ui = h.ui, el = ui.el;
  const storageKey = 'heusi-bmx-records-v1', settingsKey = 'heusi-bmx-settings-v1';
  const savedStorage = localStorage.getItem(storageKey), savedSettings = localStorage.getItem(settingsKey);
  const initialAssisted = h.snapshot().app.assisted;
  const originalStep = h.physics.step, originalSetItem = Storage.prototype.setItem;
  const originalInputCallback = ui.callbacks.input;
  const canvas = document.getElementById('gameCanvas');
  const keyboard = (type, code, target = canvas, repeat = false) => {
    const key = code === 'Space' ? ' ' : code.startsWith('Key') ? code.slice(3).toLowerCase() : code;
    target.dispatchEvent(new KeyboardEvent(type, {code, key, repeat, bubbles:true, cancelable:true}));
  };
  const touchButton = action => el.Touch.querySelector(`[data-action="${action}"]`);
  const pointer = (type, id, action) => touchButton(action).dispatchEvent(new PointerEvent(type, {
    pointerId:id, pointerType:'touch', button:0, bubbles:true, cancelable:true,
  }));
  // Read the actual root input handed to physics, leaving physical integration intact.
  const nextInput = () => {
    let received;
    h.physics.step = function (input, dt) { received = {...input}; return originalStep.call(this, input, dt); };
    try { h.step(1); } finally { h.physics.step = originalStep; }
    if (!received) throw new Error('Root did not advance a playing simulation tick.');
    return received;
  };
  const scoreSession = (mode = 'session', points = 321) => {
    h.start(mode);
    h.physics.emit('land', {tricks:[{name:'Interface fixture', basePoints:points}]});
    h.step(1);
    h.finish();
  };
  const seedRecords = entries => localStorage.setItem(storageKey, JSON.stringify({v:1, entries}));

  h.manual(true);
  try {
    check('runtime_ready_and_audio_muted', () => h.ready && h.snapshot().app.muted === true);
    check('mode_switch_relabels_start_button_and_is_remembered', () => {
      h.menu(); el.ModeFree.click();
      const free = el.StartLabel.textContent === 'Losfahren' && el.ModeFree.getAttribute('aria-pressed') === 'true'
        && el.ModeSession.getAttribute('aria-pressed') === 'false' && JSON.parse(localStorage.getItem(settingsKey)).mode === 'free';
      el.ModeSession.click();
      return free && el.StartLabel.textContent === 'Session starten' && el.ModeSession.getAttribute('aria-pressed') === 'true'
        && JSON.parse(localStorage.getItem(settingsKey)).mode === 'session';
    });
    check('workshop_start_is_focused_without_a_ring_until_a_key_is_pressed', () => {
      h.menu();
      const quiet = document.activeElement === el.Start && el.Start.classList.contains('is-autofocused');
      keyboard('keydown', 'Tab', el.Start);
      return quiet && !el.Start.classList.contains('is-autofocused');
    });
    check('workshop_start_focuses_game_canvas', () => {
      h.menu(); el.ModeFree.click(); el.Start.click();
      return h.snapshot().app.mode === 'free' && h.snapshot().app.screen === 'playing'
        && document.activeElement === canvas && canvas.tabIndex === 0 && el.Menu.hidden;
    });
    check('session_start_and_display_units', () => {
      h.menu(); el.ModeSession.click(); el.Start.click();
      const correctMode = h.snapshot().app.mode === 'session' && el.Time.textContent === '1:00' && !el.Time.classList.contains('is-urgent');
      ui.update({score:14720, speed:5, height:1.2, time:60});
      return correctMode && el.Score.textContent === '14.720' && el.Speed.textContent === '18'
        && el.Height.textContent === '1,2' && !el.HeightMetric.hidden;
    });
    check('key_guide_collapses_expands_and_is_remembered', () => {
      h.start('free');
      const open = !el.GuideKeys.hidden && el.GuideToggle.getAttribute('aria-expanded') === 'true';
      el.GuideToggle.click();
      const closed = el.GuideKeys.hidden && el.GuideToggle.getAttribute('aria-expanded') === 'false'
        && JSON.parse(localStorage.getItem(settingsKey)).guide === false && h.snapshot().app.screen === 'playing';
      el.GuideToggle.click();
      return open && closed && !el.GuideKeys.hidden && JSON.parse(localStorage.getItem(settingsKey)).guide === true;
    });
    check('last_ten_session_seconds_highlight_the_clock', () => {
      ui.update({time:10});
      const urgent = el.Time.classList.contains('is-urgent') && el.Time.textContent === '0:10';
      ui.update({time:null});
      return urgent && !el.Time.classList.contains('is-urgent') && el.Time.textContent === '∞';
    });
    check('help_pauses_session_and_resumes_previous_ride', () => {
      h.start('session'); h.advance(0.1);
      const before = h.snapshot().app;
      ui.showHelp(); h.advance(0.1); h.step(4);
      const during = h.snapshot().app;
      const stopped = during.screen === 'paused' && during.ticks === before.ticks && during.remaining === before.remaining;
      el.Help.dispatchEvent(new Event('cancel', {cancelable:true}));
      return stopped && h.snapshot().app.screen === 'playing' && !ui.isModalOpen();
    });
    check('hud_pause_help_return_and_cancel_resume', () => {
      el.PauseButton.click();
      const pause = h.snapshot().app.screen === 'paused' && el.Pause.open && document.activeElement === el.Resume;
      el.PauseHelp.click(); el.HelpDone.click();
      const backToPause = h.snapshot().app.screen === 'paused' && el.Pause.open;
      el.Pause.dispatchEvent(new Event('cancel', {cancelable:true}));
      return pause && backToPause && h.snapshot().app.screen === 'playing';
    });
    check('workshop_help_is_modal_and_restores_focus', () => {
      h.menu(); el.MenuHelp.focus(); el.MenuHelp.click();
      canvas.focus();
      const trapped = document.activeElement.closest('dialog') === el.Help && !el.Menu.hidden;
      keyboard('keydown', 'Space', el.CloseHelp);
      const stillMenu = h.snapshot().app.screen === 'menu';
      el.HelpDone.click();
      return trapped && stillMenu && !ui.isModalOpen() && document.activeElement === el.MenuHelp;
    });
    check('keyboard_pump_release_coasts_without_requesting_a_jump', () => {
      h.start(); keyboard('keydown', 'Space');
      const first = nextInput();
      keyboard('keydown', 'Space', canvas, true);
      const held = nextInput(); keyboard('keyup', 'Space');
      const release = nextInput(), after = nextInput();
      return first.pump && held.pump && !first.pop && !held.pop && !release.pump && !release.pop && !after.pop;
    });
    check('keyboard_trick_repeat_does_not_queue_extra_attempts', () => {
      h.start();
      return [['KeyF','pop'], ['KeyS','barspin'], ['KeyD','tailwhip']].every(([code, action]) => {
        keyboard('keydown', code); const first = nextInput();
        keyboard('keydown', code, canvas, true); const repeated = nextInput();
        keyboard('keyup', code); keyboard('keydown', code); const pressedAgain = nextInput();
        keyboard('keyup', code);
        return first[action] && !repeated[action] && pressedAgain[action];
      });
    });
    check('hop_direction_survives_keyboard_and_touch_release_before_the_next_tick',()=>{
      h.start();keyboard('keydown','ArrowRight');keyboard('keydown','KeyF');
      keyboard('keyup','ArrowRight');keyboard('keyup','KeyF');
      const keyHop=nextInput(),afterKey=nextInput();
      pointer('pointerdown',401,'spinLeft');pointer('pointerdown',402,'pop');
      pointer('pointerup',401,'spinLeft');pointer('pointerup',402,'pop');
      const touchHop=nextInput(),afterTouch=nextInput();
      return keyHop.pop&&keyHop.spin===1&&!afterKey.pop&&afterKey.spin===0
        &&touchHop.pop&&touchHop.spin===-1&&!afterTouch.pop&&afterTouch.spin===0;
    });
    check('focused_touch_button_space_does_not_also_pump', () => {
      h.start();
      const button = touchButton('tabletop'); button.focus();
      keyboard('keydown', 'Space', button); const down = nextInput();
      keyboard('keyup', 'Space', button); const up = nextInput();
      return down.tabletop && !down.pump && !up.tabletop && !up.pop;
    });
    check('touch_multiple_pointers_cancel_and_lost_capture', () => {
      h.start();
      pointer('pointerdown', 81, 'pump'); pointer('pointerdown', 82, 'pump');
      pointer('pointercancel', 81, 'pump');
      const held = nextInput();
      const retained = ui.heldCounts.get('pump') === 1;
      pointer('lostpointercapture', 82, 'pump'); const released = nextInput();
      return retained && held.pump && !released.pump && !released.pop && ui.pointers.size === 0;
    });
    check('intentional_touch_pump_release_coasts_without_a_jump', () => {
      h.start(); pointer('pointerdown', 91, 'pump'); const down = nextInput();
      pointer('pointerup', 91, 'pump'); pointer('lostpointercapture', 91, 'pump');
      const release = nextInput(), after = nextInput();
      return down.pump && !release.pump && !release.pop && !after.pop;
    });
    check('separate_touch_jump_can_be_pressed_while_pumping', () => {
      h.start(); pointer('pointerdown', 111, 'pump'); nextInput();
      pointer('pointerdown', 112, 'pop'); const pressed = nextInput(), held = nextInput();
      pointer('pointerup', 112, 'pop'); const released = nextInput();
      pointer('pointerup', 111, 'pump');
      return pressed.pump && pressed.pop && held.pump && !held.pop && released.pump && !released.pop;
    });
    check('release_all_inputs_cancels_pump_without_hopping', () => {
      h.start(); pointer('pointerdown', 92, 'pump'); nextInput();
      ui.releaseInputs(); const canceled = nextInput();
      return !canceled.pump && !canceled.pop && ui.pointers.size === 0;
    });
    check('touch_line_and_trick_work_simultaneously', () => {
      h.start(); pointer('pointerdown', 83, 'laneUp'); pointer('pointerdown', 84, 'tabletop');
      const held = nextInput();
      pointer('pointercancel', 83, 'laneUp'); pointer('pointercancel', 84, 'tabletop');
      const released = nextInput();
      return held.lane === 1 && held.tabletop && released.lane === 0 && !released.tabletop;
    });
    check('pause_cancels_touches_and_pending_requests', () => {
      h.start(); pointer('pointerdown', 85, 'pump'); pointer('pointerdown', 86, 'barspin');
      el.PauseButton.click();
      const clear = ui.pointers.size === 0 && ui.heldCounts.size === 0 && !el.Touch.querySelector('.is-held');
      el.Resume.click(); const resumed = nextInput();
      return clear && !resumed.pump && !resumed.pop && !resumed.barspin;
    });
    check('pointer_cancel_discards_unconsumed_trick_requests', () => {
      h.start();
      pointer('pointerdown', 103, 'barspin'); pointer('pointerdown', 104, 'tailwhip'); pointer('pointerdown', 105, 'pop');
      pointer('pointercancel', 103, 'barspin'); pointer('lostpointercapture', 104, 'tailwhip'); pointer('pointercancel', 105, 'pop');
      const canceled = nextInput();
      return !canceled.barspin && !canceled.tailwhip && !canceled.pop && ui.pointers.size === 0;
    });
    check('window_blur_pauses_and_releases_keyboard_input', () => {
      h.start(); keyboard('keydown', 'Space'); nextInput();
      window.dispatchEvent(new Event('blur'));
      const paused = h.snapshot().app.screen === 'paused';
      h.resume(); const resumed = nextInput();
      return paused && !resumed.pump && !resumed.pop;
    });
    check('camera_cycles_four_views_and_number_four_selects_park', () => {
      h.menu(); h.setCamera(0);
      const seen = [];
      for (let i = 0; i < 4; i++) { ui.callbacks.camera(); seen.push([h.snapshot().app.camera, h.view.cameraIndex]); }
      const backToSide = el.CameraName.textContent === 'Seite';
      keyboard('keydown', 'Digit4'); keyboard('keyup', 'Digit4');
      return JSON.stringify(seen) === JSON.stringify([[1,1],[2,2],[3,3],[0,0]]) && backToSide
        && h.view.cameraIndex === 3 && el.CameraName.textContent === 'Park';
    });
    check('persistent_pagehide_pauses_on_each_cache_visit', () => {
      h.start();
      window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}));
      const first = h.snapshot().app.screen === 'paused';
      h.resume();
      window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}));
      const second = h.snapshot().app.screen === 'paused';
      h.resume();
      return first && second && nextInput() !== undefined;
    });
    check('land_and_landed_trick_notifications_bank_only_once', () => {
      h.start('session');
      const trick = {name:'Barspin fixture',basePoints:250};
      h.physics.emit('land', {tricks:[trick]});
      h.physics.emit('trick', {...trick,landed:true});
      h.step(1); const afterPacket = h.snapshot().app;
      h.step(1); const afterNextTick = h.snapshot().app;
      return afterPacket.score === 250 && afterPacket.landed === 1
        && afterNextTick.score === 250 && afterNextTick.landed === 1;
    });
    check('same_tick_bail_rejects_landing_but_preserves_prior_score', () => {
      h.start('session');
      h.physics.emit('land', {tricks:[{name:'Earlier clean trick',basePoints:100}]}); h.step(1);
      const failedTrick = {name:'Failed landing fixture',basePoints:400};
      h.physics.emit('land', {tricks:[failedTrick]});
      h.physics.emit('trick', {...failedTrick,landed:true});
      h.physics.emit('bail', {reason:'Landing invalidated in the same tick'});
      h.step(1);
      const app = h.snapshot().app;
      return app.score === 100 && app.landed === 1 && app.bails === 1 && app.trick === '';
    });
    check('air_height_and_extension_multiplier_bank_points', () => {
      // Free ride so the session goals cannot add a reward to the air's own score.
      h.start('free');
      h.physics.emit('land', {tricks:[], airTime:0.7, impact:2, position:{x:2,y:1,z:0}, clean:true,
        height:0.6, region:'large-extension', spin:180});
      h.step(1);
      const app = h.snapshot().app;
      return app.score === Math.round((80 + 220 * 0.6) * 1.5) && app.score === 318
        && app.landed === 1 && el.Challenge.hidden && el.Feedback.textContent === 'Air 0,6 m  +318';
    });
    check('session_shows_and_awards_the_first_challenge', () => {
      h.start('session');
      const offered = el.Challenge.textContent === '□ Coping erreichen · +150' && !el.Challenge.hidden;
      h.physics.emit('land', {tricks:[], airTime:0.7, impact:2, position:{x:0,y:1,z:0}, clean:true,
        height:0.2, region:'central-wall', spin:0});
      h.step(1);
      const app = h.snapshot().app;
      return offered && app.challengesDone === 1 && app.score === Math.round(80 + 220 * 0.2) + 150
        && el.Challenge.textContent === '□ Ein Air über 0,5 m · +250'
        && el.Feedback.textContent === 'Aufgabe geschafft · +150';
    });
    check('schwung_bar_fills_and_marks_the_pumping_ceiling', () => {
      // Browsers normalise the inline percentage, so compare the parsed value.
      const fill = () => parseFloat(el.SchwungFill.style.width);
      ui.update({schwung:0.4});
      const partial = fill() === 40 && el.SchwungLabel.textContent === 'Schwung'
        && !el.SchwungBar.classList.contains('is-full');
      ui.update({schwung:0.95});
      return partial && fill() === 95
        && el.SchwungLabel.textContent === 'Schwung reicht' && el.SchwungBar.classList.contains('is-full');
    });
    check('schwung_bar_explains_a_pending_lip_takeoff_without_dropping_its_level',()=>{
      ui.update({schwung:.95,popPending:true});
      return parseFloat(el.SchwungFill.style.width)===95&&el.SchwungLabel.textContent==='Absprung bereit'
        &&el.SchwungBar.getAttribute('aria-valuetext')==='Absprung bereit';
    });
    check('active_trick_start_updates_hud_before_any_score', () => {
      h.start('session'); h.physics.emit('feedback', {message:'Noch etwas Schwung.'}); h.step(1);
      h.physics.emit('trick-start', {name:'barspin'}); h.step(1);
      const active = h.snapshot().app;
      const shown = active.trick === 'Barspin' && el.Trick.textContent === 'Barspin' && active.feedback === '';
      h.physics.emit('bail', {reason:'Uncaught fixture'}); h.step(1);
      return shown && active.score === 0 && active.landed === 0 && el.Trick.textContent === '';
    });
    check('fakie_audio_uses_positive_speed_without_creating_audio', () => {
      const audio = new window.BMX.Audio(), values = {};
      const parameter = name => ({setTargetAtTime(value) { values[name] = value; }});
      // No AudioContext is constructed. Muting prevents oscillator creation.
      audio.context = {currentTime:1}; audio.muted = true;
      audio.master = {gain:parameter('master')}; audio.roll = {gain:parameter('roll')};
      audio.fx = {gain:parameter('fx')};
      audio.filter = {frequency:parameter('frequency')};
      audio.update({speed:-4,airborne:false}, 'playing');
      const backward = {...values};
      audio.update({speed:4,airborne:false}, 'playing');
      const matches = backward.frequency === values.frequency && backward.roll === values.roll;
      audio.update({speed:-4,airborne:false}, 'paused');
      return matches && backward.frequency > 0 && backward.roll > 0
        && backward.master === 0 && values.roll === 0 && values.master === 0;
    });
    check('records_are_filtered_sorted_and_separate_by_assistance', () => {
      seedRecords([
        {name:'Assisted low',score:10,assisted:true}, {name:'Direct',score:900,assisted:false},
        {name:'Assisted high',score:30,assisted:true}, {name:'Invalid negative',score:-4,assisted:true},
        {name:'Invalid score',score:'9999',assisted:true}, {name:'Missing mode',score:999},
      ]);
      h.menu(); h.assist(true); const assisted = h.records();
      h.assist(false); const direct = h.records();
      h.assist(true);
      return assisted.length === 2 && assisted[0].score === 30 && assisted[1].score === 10
        && direct.length === 1 && direct[0].name === 'Direct';
    });
    check('corrupt_record_storage_recovers_as_empty', () => {
      localStorage.setItem(storageKey, '{broken JSON');
      return h.records().length === 0;
    });
    check('record_names_never_create_html', () => {
      const unsafe = '<img src=x onerror=alert(1)>';
      ui.renderRecords([{name:unsafe,score:42}]);
      return !el.Records.querySelector('img,script') && el.Records.textContent.includes('<img');
    });
    check('landed_session_saves_a_local_name_once', () => {
      seedRecords([]); h.menu(); h.assist(true); scoreSession();
      el.PlayerName.value = 'Mark Test'; el.NameForm.requestSubmit();
      const saved = h.records(); el.NameForm.requestSubmit();
      return h.snapshot().app.score === 321 && saved.length === 1 && saved[0].name === 'Mark Test'
        && saved[0].score === 321 && h.records().length === 1 && ui.nameSaved
        && el.SaveName.disabled && el.PlayerName.readOnly && el.Records.textContent.includes('Mark Test');
    });
    check('full_board_does_not_offer_or_confirm_a_discarded_score', () => {
      seedRecords(Array.from({length:10}, (_, i) => ({name:`Rider ${i}`,score:1000-i*10,assisted:true})));
      h.menu(); h.assist(true); scoreSession('session',910);
      const before = localStorage.getItem(storageKey);
      return el.NameForm.hidden && el.ResultFeedback.textContent.includes('nicht unter den zehn Besten')
        && h.saveName('Unranked') === false && localStorage.getItem(storageKey) === before
        && el.Records.children.length === 10;
    });
    check('new_tenth_place_is_saved_and_visible_on_the_board', () => {
      seedRecords(Array.from({length:10}, (_, i) => ({name:`Rider ${i}`,score:1000-i*10,assisted:true})));
      h.menu(); h.assist(true); scoreSession('session',915);
      const offered = !el.NameForm.hidden;
      el.PlayerName.value = 'New tenth'; el.NameForm.requestSubmit();
      return offered && ui.nameSaved && h.records().length === 10
        && h.records()[9].name === 'New tenth' && el.Records.textContent.includes('New tenth');
    });
    check('storage_failure_keeps_name_form_editable', () => {
      seedRecords([]); scoreSession();
      Storage.prototype.setItem = function (key, value) {
        if (key === storageKey) throw new DOMException('Test quota exhaustion', 'QuotaExceededError');
        return originalSetItem.call(this, key, value);
      };
      try {
        el.PlayerName.value = 'Retry Rider'; el.NameForm.requestSubmit();
        return !ui.nameSaved && !el.SaveName.disabled && !el.PlayerName.readOnly
          && el.SaveNote.textContent.includes('nicht gespeichert') && h.records().length === 0;
      } finally { Storage.prototype.setItem = originalSetItem; }
    });
    check('free_ride_and_zero_score_cannot_save_records', () => {
      scoreSession('free');
      const free = el.NameForm.hidden && h.saveName('Free rider') === false;
      h.start('session'); h.finish();
      return free && el.NameForm.hidden && h.saveName('Zero rider') === false;
    });
    check('rendering_does_not_mutate_simulation_or_score', () => {
      h.start(); h.step(2);
      const before = JSON.stringify(h.snapshot());
      for (let i = 0; i < 4; i++) h.render();
      return JSON.stringify(h.snapshot()) === before;
    });
    check('fixed_step_input_matches_30_60_120_144_hz_frames', () => {
      const runs = [30,60,120,144].map(rate => {
        h.start('session'); h.setInput({pump:true});
        for (let frame = 0; frame < rate / 2; frame++) h.advance(1 / rate);
        const snap = h.snapshot();
        return {rate, ticks:snap.app.ticks, remaining:snap.app.remaining, position:snap.physics.position,
          quaternion:snap.physics.quaternion, physicsTick:snap.physics.tick, score:snap.app.score};
      });
      const first = runs[0];
      return runs.every(run => run.ticks === 60 && run.physicsTick === 60 && run.remaining === 7140
        && run.score === first.score
        && ['x','y','z'].every(axis => Math.abs(run.position[axis] - first.position[axis]) < 1e-6)
        && ['x','y','z','w'].every(axis => Math.abs(run.quaternion[axis] - first.quaternion[axis]) < 1e-6)) || runs;
    });
    check('interface_fits_current_viewport_width', () => {
      h.menu();
      return document.documentElement.scrollWidth === innerWidth;
    });
  } finally {
    h.physics.step = originalStep;
    Storage.prototype.setItem = originalSetItem;
    ui.callbacks.input = originalInputCallback;
    ui.releaseInputs(); h.menu(); h.assist(initialAssisted); h.selectMode('session');
    for (const [key, value] of [[storageKey,savedStorage],[settingsKey,savedSettings]]) {
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key,value);
    }
    // Keep the harness manual and muted for the next test file in this browser.
    h.manual(true);
  }
  out.allPass = Object.values(out).every(value => value === true);
  if (Object.keys(failures).length) out.failures = failures;
  return JSON.stringify(out);
})()
