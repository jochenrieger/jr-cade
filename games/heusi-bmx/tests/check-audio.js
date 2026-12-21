// Run in test-owned Chromium with --mute-audio and the test autoplay flag.
(async () => {
  'use strict';
  const h = window.__bmx, out = {}, metrics = {}, failures = {};
  const tracks = window.BMX.Soundtrack.tracks;
  const check = (name, value) => { out[name] = value === true; if (!out[name]) failures[name] = value; };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (predicate, label, milliseconds = 4000) => {
    const deadline = performance.now() + milliseconds;
    while (!predicate()) {
      if (performance.now() > deadline) throw new Error('Timed out: ' + label);
      await wait(20);
    }
  };
  const bounded = (promise, label) => Promise.race([promise, wait(8000).then(() => { throw new Error('Timed out: ' + label); })]);
  const resumeAudio = context => bounded(context.resume(), 'audio context resume');
  const ready = (audio, id) => until(() => audio.transport?.trackId === id, id + ' transport');
  const retired = transport => {
    let ended = false;
    const onended = transport.source.onended;
    transport.source.onended = event => { ended = true; onended?.call(transport.source, event); };
    return () => transport.retired && ended;
  };
  const settingsKey = 'heusi-bmx-settings-v1', savedSettings = localStorage.getItem(settingsKey);
  let decoder, disposable;
  h.manual(true);
  try {
    const a = h.audio;
    a.setHidden(false); h.menu();
    check('muted_boot_is_lazy', a.muted && a.context === null);
    check('approved_track_metadata', Object.keys(tracks).sort().join(',') === 'ride,shop'
      && tracks.shop.id === 'shop' && tracks.shop.name === 'Goldene Speichen' && tracks.shop.bpm === 116
      && tracks.ride.id === 'ride' && tracks.ride.name === 'Beton & Rückenwind' && tracks.ride.bpm === 144
      && Object.values(tracks).every(track => track.bars === 32
        && Math.abs(track.loopSeconds - track.bars * 4 * 60 / track.bpm) < 0.00001
        && track.src.startsWith('data:audio/mpeg;base64,')));
    check('workshop_names_approved_song_and_tempo', document.getElementById('bmxShopTrack').textContent === 'Goldene Speichen'
      && h.ui.el.ShopSoundState.textContent.startsWith('116 BPM'));

    // Decode the actual embedded files in a separate, silent context. This preserves the lazy boot assertion.
    decoder = new BMX.Audio();
    decoder.context = new AudioContext({sampleRate:44100});
    for (const track of Object.values(tracks)) {
      const buffer = await bounded(decoder.loadTrack(track.id), track.id + ' MP3 decode');
      check(track.id + '_stereo_embedded_loop', buffer.numberOfChannels === 2 && buffer.sampleRate === 44100
        && buffer.duration >= track.loopSeconds && buffer.duration - track.loopSeconds < 0.15);
      check(track.id + '_decoded_buffer_cached', await decoder.loadTrack(track.id) === buffer && decoder.buffers.get(track.id) === buffer);
      const frames = Math.min(buffer.length, Math.round(track.loopSeconds * buffer.sampleRate));
      let peak = 0, sum = 0, finite = true, silentWindows = 0, seamJump = 0;
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < frames; i++) {
          finite &&= Number.isFinite(data[i]); peak = Math.max(peak, Math.abs(data[i])); sum += data[i] * data[i];
        }
        for (let start = 0; start + buffer.sampleRate <= frames; start += buffer.sampleRate) {
          let energy = 0;
          for (let i = start; i < start + buffer.sampleRate; i++) energy += data[i] * data[i];
          if (Math.sqrt(energy / buffer.sampleRate) < 0.001) silentWindows++;
        }
        seamJump = Math.max(seamJump, Math.abs(data[frames - 1] - data[0]));
      }
      const rms = Math.sqrt(sum / (frames * buffer.numberOfChannels));
      metrics[track.id] = {bpm:track.bpm,loopSeconds:track.loopSeconds,decodedSeconds:buffer.duration,peak,rms,seamJump,silentWindows};
      check(track.id + '_audible_unclipped_full_mix', finite && peak > 0.03 && peak < 0.95 && rms > 0.015 && rms < 0.2 && silentWindows === 0);
      check(track.id + '_loop_seam_has_no_large_click', seamJump < 0.06);
    }
    decoder.dispose();

    h.ui.el.ShopSound.click();
    if (!a.context) throw new Error('Shop sound button did not create an audio context');
    await resumeAudio(a.context); await ready(a, 'shop');
    check('shop_button_starts_shop_and_updates_controls', !a.muted && a.trackId === 'shop'
      && h.ui.el.ShopSound.getAttribute('aria-pressed') === 'true' && h.ui.el.Mute.getAttribute('aria-pressed') === 'false');
    const context = a.context, shopTransport = a.transport, shopRetired = retired(shopTransport);
    h.start(); h.pause();
    await bounded(a.loadTrack('ride'), 'riding MP3 decode'); await wait(60);
    check('decode_completion_during_pause_stays_silent', a.trackId === 'ride' && a.transport === null);
    await until(shopRetired, 'shop source cleanup');
    h.resume(); await ready(a, 'ride');
    check('start_switches_to_riding_loop', a.transport !== shopTransport && a.transport.source.buffer === a.buffers.get('ride')
      && a.transport.source.loop && a.transport.source.loopStart === 0
      && Math.abs(a.transport.source.loopEnd - tracks.ride.loopSeconds) < 0.00001 && a.transport.offset < 0.05);
    await wait(120);
    const rideTransport = a.transport, rideRetired = retired(rideTransport);
    h.pause(); const pausedPosition = a.position;
    await until(rideRetired, 'paused riding source cleanup');
    check('pause_retains_position_and_releases_source', a.transport === null && a.position === pausedPosition && pausedPosition > 0);
    h.ui.el.PauseMute.click(); h.ui.el.PauseMute.click();
    check('unmuting_pause_does_not_start_music', !a.muted && a.transport === null);
    h.resume(); await ready(a, 'ride');
    check('resume_keeps_riding_position', Math.abs(a.transport.offset - pausedPosition) < 0.04);
    a.setHidden(true);
    const hiddenPosition = a.position;
    await until(() => a.context.state === 'suspended', 'hidden context suspension');
    a.sync();
    check('hidden_tab_stops_transport_and_context', a.transport === null && a.position === hiddenPosition);
    h.pause(); a.setHidden(false); await resumeAudio(a.context);
    check('returning_to_paused_ride_stays_silent', a.transport === null);
    h.resume(); await ready(a, 'ride'); h.finish(); await ready(a, 'shop');
    check('results_restart_shop_introduction', a.trackId === 'shop' && a.transport.offset < 0.05);
    h.menu();
    const button = h.ui.el.ShopSound;
    button.dispatchEvent(new KeyboardEvent('keydown', {code:'KeyB',key:'b',bubbles:true,cancelable:true}));
    button.dispatchEvent(new KeyboardEvent('keydown', {code:'KeyB',key:'b',repeat:true,bubbles:true,cancelable:true}));
    const mutedPosition = a.position;
    await wait(90);
    check('b_key_mutes_once_and_stops_transport', a.muted && a.transport === null && a.position === mutedPosition
      && button.getAttribute('aria-pressed') === 'false');
    button.click(); await ready(a, 'shop');
    check('reenabling_sound_reuses_context_and_position', !a.muted && a.context === context
      && Math.abs(a.transport.offset - mutedPosition) < 0.04);
    const before = JSON.stringify(h.snapshot());
    a.sync(); a.update(h.snapshot().physics, 'menu');
    check('audio_does_not_advance_gameplay', JSON.stringify(h.snapshot()) === before);

    disposable = new BMX.Audio();
    disposable.setHidden(false); disposable.setMuted(false);
    await resumeAudio(disposable.context); await ready(disposable, 'shop');
    const finalTransport = disposable.transport;
    disposable.dispose(); disposable.dispose();
    await until(() => disposable.context.state === 'closed', 'disposed context close');
    check('dispose_closes_context_and_retires_source', disposable.transport === null && finalTransport.retired);
  } catch (error) {
    check('audio_suite_completed', String(error.stack || error));
  } finally {
    decoder?.dispose(); disposable?.dispose();
    if (!h.snapshot().app.muted) h.ui.callbacks.mute();
    h.audio.setHidden(false); h.menu(); h.manual(true);
    if (savedSettings === null) localStorage.removeItem(settingsKey); else localStorage.setItem(settingsKey, savedSettings);
  }
  out.allPass = Object.values(out).every(value => value === true);
  out.metrics = metrics;
  if (Object.keys(failures).length) out.failures = failures;
  return JSON.stringify(out);
})()
