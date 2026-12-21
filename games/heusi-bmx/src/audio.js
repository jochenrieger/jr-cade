(() => {
  'use strict';
  const BMX = window.BMX;
  BMX.Audio = class {
    constructor() {
      this.context = null; this.muted = true; this.lastClick = 0;
      this.screen = 'menu'; this.hidden = document.hidden; this.snapshot = null;
      this.trackId = null; this.position = 0; this.transport = null;
      this.buffers = new Map(); this.loading = new Map(); this.failed = new Set();
      this.transports = new Set(); this.disposed = false;
    }
    activate() {
      if (this.muted || this.hidden || this.disposed) return;
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      try {
        if (!this.context) {
          this.context = new AudioContext(); this.createGraph();
          this.context.onstatechange = () => this.sync();
        }
        if (this.context.state === 'suspended') this.context.resume().then(() => this.sync()).catch(() => {});
        this.sync();
      } catch { /* Audio is optional; a browser without it must still ride. */ }
    }
    createGraph() {
      const c = this.context;
      this.master = c.createGain(); this.master.gain.value = 0;
      const limiter = c.createDynamicsCompressor();
      limiter.threshold.value = -8; limiter.knee.value = 6; limiter.ratio.value = 4;
      limiter.attack.value = 0.003; limiter.release.value = 0.12;
      this.master.connect(limiter); limiter.connect(c.destination);
      this.fx = c.createGain(); this.fx.gain.value = 0; this.fx.connect(this.master);
      const noise = c.createBuffer(1, c.sampleRate, c.sampleRate), samples = noise.getChannelData(0);
      let seed = 973;
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[i] = seed / 2147483648 - 1;
      }
      this.rollingNoise = c.createBufferSource(); this.rollingNoise.buffer = noise; this.rollingNoise.loop = true;
      this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 400;
      this.roll = c.createGain(); this.roll.gain.value = 0;
      this.rollingNoise.connect(this.filter); this.filter.connect(this.roll); this.roll.connect(this.fx);
      this.rollingNoise.start();
    }
    loadTrack(id) {
      if (this.buffers.has(id)) return Promise.resolve(this.buffers.get(id));
      if (this.loading.has(id)) return this.loading.get(id);
      const context = this.context, track = BMX.Soundtrack.tracks[id];
      if (!context || this.disposed || !track) return Promise.reject(new Error('Soundtrack unavailable'));
      // Decode embedded bytes directly. No fetch, object URL or network dependency.
      const encoded = atob(track.src.slice(track.src.indexOf(',') + 1));
      const bytes = Uint8Array.from(encoded, value => value.charCodeAt(0));
      const pending = context.decodeAudioData(bytes.buffer).then(buffer => {
        if (!this.disposed) this.buffers.set(id, buffer);
        return buffer;
      }).catch(error => { this.failed.add(id); throw error; }).finally(() => this.loading.delete(id));
      this.loading.set(id, pending);
      return pending;
    }
    setMuted(muted) {
      this.muted = Boolean(muted);
      if (!this.muted) this.activate();
      this.sync();
    }
    setHidden(hidden) {
      this.hidden = Boolean(hidden); this.sync();
      if (this.hidden) this.context?.suspend().catch(() => {});
      else this.activate();
    }
    update(snapshot, screen) { this.snapshot = snapshot; this.screen = screen; this.sync(); }
    sync() {
      if (!this.context || this.disposed) return;
      const c = this.context, now = c.currentTime;
      const audible = !this.muted && !this.hidden;
      const playing = this.screen === 'playing';
      const desired = playing ? 'ride' : ['menu', 'results'].includes(this.screen) ? 'shop' : null;
      if (desired && desired !== this.trackId) {
        this.stopMusic(); this.trackId = desired; this.position = 0;
      }
      this.master.gain.setTargetAtTime(audible ? 0.9 : 0, now, 0.015);
      this.fx.gain.setTargetAtTime(audible && playing ? 0.38 : 0, now, 0.015);
      const speed = Math.min(12, Math.abs(this.snapshot?.speed || 0));
      this.roll.gain.setTargetAtTime(playing && !this.snapshot?.airborne ? speed * 0.004 : 0, now, 0.08);
      this.filter.frequency.setTargetAtTime(220 + speed * 95, now, 0.05);
      if (!audible || !desired || c.state !== 'running') this.stopMusic();
      else if (!this.transport) {
        if (this.buffers.has(desired)) this.startMusic(desired);
        else if (!this.loading.has(desired) && !this.failed.has(desired)) {
          // Re-evaluate the current screen when decoding finishes; never start a stale request.
          this.loadTrack(desired).then(() => this.sync()).catch(() => {});
        }
      }
      if (audible && playing && speed > 1 && now - this.lastClick > 0.19 / Math.max(1, speed * 0.3)) {
        this.lastClick = now; this.tone(1400, 700, 0.008, 0.018, 'triangle');
      }
    }
    startMusic(id) {
      const c = this.context, source = c.createBufferSource(), gain = c.createGain();
      source.buffer = this.buffers.get(id); source.loop = true;
      source.loopStart = 0; source.loopEnd = BMX.Soundtrack.tracks[id].loopSeconds;
      const now = c.currentTime, offset = this.position % source.loopEnd;
      gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.95, now + 0.08);
      source.connect(gain); gain.connect(this.master);
      const transport = {source, gain, trackId:id, startedAt:now, offset, retired:false};
      source.onended = () => { source.disconnect(); gain.disconnect(); this.transports.delete(transport); };
      this.transport = transport; this.transports.add(transport);
      source.start(now, offset);
    }
    stopMusic() {
      const transport = this.transport;
      if (!transport) return;
      this.transport = null; transport.retired = true;
      const now = this.context.currentTime;
      this.position = (transport.offset + Math.max(0, now - transport.startedAt)) % transport.source.loopEnd;
      const level = transport.gain.gain.value;
      transport.gain.gain.cancelScheduledValues(now);
      transport.gain.gain.setValueAtTime(level, now);
      transport.gain.gain.setTargetAtTime(0, now, 0.01);
      transport.source.stop(now + 0.05);
    }
    tone(start, end, seconds, volume, type = 'sine') {
      if (!this.context || this.muted || this.hidden || this.screen !== 'playing') return;
      const c = this.context, now = c.currentTime, oscillator = c.createOscillator(), gain = c.createGain();
      oscillator.type = type; oscillator.frequency.setValueAtTime(start, now);
      oscillator.frequency.exponentialRampToValueAtTime(end, now + seconds);
      gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(volume, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      oscillator.connect(gain); gain.connect(this.fx);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(now); oscillator.stop(now + seconds + 0.01);
    }
    event(type) {
      if (type === 'land') this.tone(115, 42, 0.12, 0.22);
      if (type === 'bail') this.tone(70, 25, 0.22, 0.24, 'triangle');
      if (type === 'trick') this.tone(660, 990, 0.10, 0.035, 'triangle');
    }
    dispose() {
      if (this.disposed) return;
      this.disposed = true; this.stopMusic(); this.rollingNoise?.stop();
      for (const transport of this.transports) {
        transport.source.stop(); transport.source.disconnect(); transport.gain.disconnect();
      }
      this.transports.clear(); this.buffers.clear();
      if (this.context) { this.context.onstatechange = null; this.context.close().catch(() => {}); }
    }
  };
})();
