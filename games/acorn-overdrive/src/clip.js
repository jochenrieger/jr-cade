// The deck records the rendered camera and the game's output mix, entirely on-device.
function createClipDeck(canvas, button, getAudio, notify) {
  const supported = typeof MediaRecorder === 'function' && typeof canvas.captureStream === 'function';
  let active = null;
  let savedUrl = '';
  let playing = false;

  function syncButton() {
    button.hidden = !supported || !playing;
    button.disabled = !!active && active.recorder.state === 'inactive';
    button.setAttribute('aria-pressed', String(!!active));
    button.textContent = active ? '■ Stopp' : '● Clip';
    button.setAttribute('aria-label', active ? 'Clip beenden' : 'Spielvideo aufnehmen');
  }

  function stop() {
    if (active && active.recorder.state !== 'inactive') active.recorder.stop();
    syncButton();
  }

  button.onclick = () => {
    if (active) return stop();
    if (!playing) return;
    let stream, mix, output;
    function release() {
      if (mix && output) output.disconnect(mix);
      if (stream) stream.getTracks().forEach(track => track.stop());
    }
    try {
      stream = canvas.captureStream(30);
      const audio = getAudio();
      if (audio && audio.ctx.state === 'running') {
        mix = audio.ctx.createMediaStreamDestination();
        output = audio.limiter;
        output.connect(mix);
        stream.addTrack(mix.stream.getAudioTracks()[0]);
      }
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      let failed = false;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        failed = true;
        notify('AUFNAHME UNTERBROCHEN', 'Starte einen neuen Clip.');
      };
      recorder.onstop = () => {
        clearTimeout(active.timer);
        release();
        active = null;
        syncButton();
        if (failed || !chunks.length) return;
        if (savedUrl) URL.revokeObjectURL(savedUrl);
        const type = recorder.mimeType || chunks[0].type;
        savedUrl = URL.createObjectURL(new Blob(chunks, {type}));
        document.querySelectorAll('.clip-download').forEach(link => {
          link.href = savedUrl;
          link.download = 'acorn-overdrive.' + (type.includes('mp4') ? 'mp4' : 'webm');
          link.hidden = false;
        });
        if (playing) notify('CLIP IM KASTEN', 'In der Pause kannst du dein Video speichern.');
      };
      recorder.start();
      active = {recorder, timer:setTimeout(stop, 20000)};
      syncButton();
    } catch {
      release();
      notify('AUFNAHME NICHT VERFÜGBAR', 'Die Kameraansicht lässt sich hier nicht aufnehmen.');
    }
  };
  return nextState => {
    playing = nextState === 'playing';
    if (playing) syncButton();
    else stop();
  };
}
