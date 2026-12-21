(function () {
  'use strict';
  const BMX = window.BMX = window.BMX || {};
  const scoreFormat = new Intl.NumberFormat('de-DE', {maximumFractionDigits: 0});
  const safeNumber = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const scoreText = value => scoreFormat.format(Math.max(0, Math.round(safeNumber(value))));

  BMX.UI = class UI {
    constructor(callbacks = {}) {
      this.callbacks = callbacks;
      this.screen = 'menu';
      this.assisted = true;
      this.muted = true;
      this.mode = 'session';
      this.guideOpen = true;
      this.ready = false;
      this.helpOrigin = 'menu';
      this.listeners = [];
      this.pointers = new Map();
      this.heldCounts = new Map();
      this.nameSaved = false;
      this.el = {};
      document.querySelectorAll('[id^="bmx"]').forEach(el => { this.el[el.id.slice(3)] = el; });
      const bind = (id, callback) => this.listen(this.el[id], 'click', callback);
      bind('Start', () => this.ready && this.call('start', this.mode));
      bind('ModeSession', () => this.setMode('session'));
      bind('ModeFree', () => this.setMode('free'));
      bind('GuideToggle', () => this.setGuide(!this.guideOpen));
      bind('MenuHelp', () => this.showHelp());
      bind('RideHelp', () => this.showHelp());
      bind('PauseHelp', () => this.showHelp());
      bind('CloseHelp', () => this.closeHelp());
      bind('HelpDone', () => this.closeHelp());
      bind('Assist', () => { this.assisted = !this.assisted; this.setAssist(); this.call('assist', this.assisted); });
      bind('Camera', () => this.call('camera'));
      bind('Mute', () => this.call('mute'));
      bind('ShopSound', () => this.call('mute'));
      bind('PauseMute', () => this.call('mute'));
      bind('PauseButton', () => { this.releaseInputs(); this.call('pause'); });
      bind('Resume', () => this.call('resume'));
      bind('Restart', () => this.call('restart'));
      bind('BackMenu', () => this.call('menu'));
      bind('PlayAgain', () => this.call('start', 'session'));
      bind('ResultsMenu', () => this.call('menu'));
      this.listen(this.el.NameForm, 'submit', event => {
        event.preventDefault();
        const name = this.el.PlayerName.value.trim().replace(/\s+/g, ' ').slice(0, 20);
        if (!name) { this.el.PlayerName.focus(); this.el.SaveNote.textContent = 'Trag einen Namen ein, damit dein Run einen Platz auf dem Brett bekommt.'; return; }
        if (this.nameSaved) return;
        this.nameSaved = true;
        this.el.SaveName.disabled = true;
        this.el.SaveName.textContent = 'Eingetragen';
        this.el.PlayerName.readOnly = true;
        this.el.SaveNote.textContent = 'Dein Run steht auf dem Brett dieses Geräts.';
        const saved = this.call('saveName', name);
        if (Array.isArray(saved)) this.renderRecords(saved);
        if (saved === false) {
          this.nameSaved = false;
          this.el.SaveName.disabled = false;
          this.el.SaveName.textContent = 'Erneut eintragen';
          this.el.PlayerName.readOnly = false;
          this.el.SaveNote.textContent = 'Der Eintrag konnte nicht gespeichert werden. Prüfe deinen Namen oder die Speichereinstellungen deines Browsers.';
        }
      });
      this.listen(this.el.Help, 'cancel', event => { event.preventDefault(); this.closeHelp(); });
      this.listen(this.el.Pause, 'cancel', event => { event.preventDefault(); this.call('resume'); });
      this.listen(this.el.Results, 'cancel', event => { event.preventDefault(); this.call('menu'); });
      this.listen(document, 'keydown', event => {
        // Native dialogs own Escape and focus. Do not let gameplay keys leak through them.
        if (this.isModalOpen() && !event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation();
      }, true);
      this.el.Touch.querySelectorAll('[data-action]').forEach(button => this.bindTouch(button));
      this.listen(document, 'keydown', () => this.el.Start.classList.remove('is-autofocused'));
      this.listen(window, 'blur', () => this.releaseInputs());
      this.listen(document, 'visibilitychange', () => { if (document.hidden) this.releaseInputs(); });
      this.setAssist();
      this.setMuted();
      this.setMode(this.mode, false);
      this.setGuide(this.guideOpen, false);
      this.showMenu();
    }

    call(name, ...args) { return typeof this.callbacks[name] === 'function' ? this.callbacks[name](...args) : undefined; }
    listen(target, type, handler, options) { if (!target) return; target.addEventListener(type, handler, options); this.listeners.push([target, type, handler, options]); }
    text(key, value) { const el = this.el[key]; const next = String(value == null ? '' : value); if (el && el.textContent !== next) el.textContent = next; }
    isModalOpen() { return this.el.Help.open || this.el.Pause.open || this.el.Results.open; }
    closeDialogs() { [this.el.Help, this.el.Pause, this.el.Results].forEach(dialog => { if (dialog.open) dialog.close(); }); }
    focus(element) { if (element && !element.disabled) element.focus({preventScroll: true}); }
    setScreen(screen) {
      this.releaseInputs();
      this.closeDialogs();
      this.screen = screen;
      const playing = screen === 'playing';
      this.el.Menu.hidden = screen !== 'menu';
      this.el.Hud.hidden = screen === 'menu';
      this.el.Touch.hidden = !playing;
      document.body.classList.toggle('playing', playing);
      document.body.dataset.screen = screen;
    }
    showMenu() {
      this.setScreen('menu');
      // Keyboard users keep the start button focused, but a programmatic focus shows no ring until a key is pressed.
      if (this.ready) { this.el.Start.classList.add('is-autofocused'); this.focus(this.el.Start); }
    }
    showPlaying() { this.setScreen('playing'); const canvas = document.getElementById('gameCanvas'); this.focus(canvas); }
    showPause() { this.setScreen('pause'); this.el.Pause.showModal(); this.focus(this.el.Resume); }
    showHelp() {
      if (this.screen === 'help') return;
      this.helpOrigin = this.screen;
      this.helpFocus = document.activeElement;
      if (this.screen === 'playing') this.call('pause');
      this.setScreen('help');
      // Keep the workshop visible behind its help sheet.
      this.el.Menu.hidden = this.helpOrigin !== 'menu';
      this.el.Hud.hidden = this.helpOrigin === 'menu';
      this.el.Help.showModal();
      this.el.Help.scrollTop = 0;
      this.focus(this.el.CloseHelp);
    }
    closeHelp() {
      const origin = this.helpOrigin;
      if (origin === 'playing') { this.showPlaying(); this.call('resume'); }
      else if (origin === 'pause') this.showPause();
      else this.showMenu();
      if (origin !== 'playing') this.focus(this.helpFocus);
    }
    setLoading(message, ready = false) {
      this.ready = Boolean(ready);
      this.el.Start.disabled = !this.ready;
      this.text('StartLabel', this.ready ? this.startLabel() : (message || 'Die Rampe entsteht …'));
      this.text('LoadMessage', this.ready ? '' : (message || 'Fahrrad und Rampe werden vorbereitet.'));
      if (this.ready) this.el.Error.hidden = true;
    }
    showError(message) { this.el.Error.hidden = false; this.text('Error', message || 'Die Rampe konnte nicht geladen werden. Lade die Seite neu.'); this.text('LoadMessage', ''); this.ready = false; this.el.Start.disabled = true; this.text('StartLabel', 'Rampe nicht bereit'); }
    startLabel() { return this.mode === 'session' ? 'Session starten' : 'Losfahren'; }
    setMode(mode, notify = true) {
      this.mode = mode === 'free' ? 'free' : 'session';
      this.el.ModeSession.setAttribute('aria-pressed', String(this.mode === 'session'));
      this.el.ModeFree.setAttribute('aria-pressed', String(this.mode === 'free'));
      if (this.ready) this.text('StartLabel', this.startLabel());
      this.text('ModeNote', this.mode === 'session' ? '60 Sekunden. Vier Aufgaben. Dein Name auf dem Brett.' : 'Ohne Uhr und ohne Brett. Fahr, so lange du willst.');
      if (notify) this.call('mode', this.mode);
    }
    setGuide(open, notify = true) {
      this.guideOpen = Boolean(open);
      this.el.GuideKeys.hidden = !this.guideOpen;
      this.el.GuideToggle.setAttribute('aria-expanded', String(this.guideOpen));
      this.el.GuideToggle.title = this.guideOpen ? 'Tastenhilfe einklappen' : 'Tastenhilfe ausklappen';
      if (notify) this.call('guide', this.guideOpen);
    }
    setAssist() {
      this.el.Assist.setAttribute('aria-pressed', String(this.assisted));
      this.text('AssistLabel', this.assisted ? 'Timinghilfe an' : 'Timinghilfe aus');
      this.text('AssistHud', this.assisted ? 'Timinghilfe an' : 'Timinghilfe aus');
      this.text('AssistNote', this.assisted ? 'Pumpen halten für Airs. Hilft beim Absprung und bei der Rückdrehung.' : 'Pumpen für Schwung. Den Absprung setzt du mit F selbst an der Kante.');
    }
    setMuted() {
      const label = this.muted ? 'Ton einschalten' : 'Ton ausschalten';
      this.el.Mute.setAttribute('aria-pressed', String(this.muted));
      this.el.Mute.setAttribute('aria-label', label + ' (B)');
      this.el.Mute.title = label + ' (B)';
      this.text('PauseMute', label);
      this.el.ShopSound.setAttribute('aria-pressed', String(!this.muted));
      this.el.ShopSound.setAttribute('aria-label', (this.muted ? 'Musik und BMX-Sounds einschalten' : 'Musik und BMX-Sounds ausschalten') + ' (B)');
      const track = BMX.Soundtrack.tracks.shop;
      this.text('ShopTrack', track.name);
      this.text('ShopSoundState', track.bpm + ' BPM · ' + (this.muted ? 'Musik einschalten' : 'Musik an · B: Ton aus'));
    }
    update(state = {}) {
      if (state.assisted != null && this.assisted !== Boolean(state.assisted)) { this.assisted = Boolean(state.assisted); this.setAssist(); }
      if (state.muted != null && this.muted !== Boolean(state.muted)) { this.muted = Boolean(state.muted); this.setMuted(); }
      if (state.score != null) this.text('Score', scoreText(state.score));
      if ('time' in state) {
        const time = Math.max(0, Math.ceil(safeNumber(state.time)));
        this.text('Time', state.time == null ? '∞' : Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0'));
        // Remaining share of the session for the phone clock's run-down line; free ride keeps it full.
        const total = safeNumber(state.sessionLength);
        this.el.Time.style.setProperty('--left', state.time == null || total <= 0 ? '1' : Math.max(0, Math.min(1, safeNumber(state.time) / total)).toFixed(3));
      }
      if (state.speed != null) this.text('Speed', String(Math.round(Math.abs(safeNumber(state.speed)) * 3.6)));
      if (state.height != null) { this.text('Height', Math.max(0, safeNumber(state.height)).toFixed(1).replace('.', ',')); this.el.HeightMetric.hidden = safeNumber(state.height) < 0.1; }
      if (state.schwung != null) this.setSchwung(state.schwung, state.popPending);
      if ('trick' in state) this.text('Trick', typeof state.trick === 'object' && state.trick ? state.trick.name || '' : state.trick || '');
      if ('feedback' in state) this.text('Feedback', state.feedback || '');
      if ('challenge' in state) { const challenge = String(state.challenge || ''); this.text('Challenge', challenge); this.el.Challenge.hidden = !challenge; }
      if (state.mode) { this.text('ModeLabel', state.mode === 'session' ? 'Session' : 'Frei fahren'); if (this.mode !== state.mode) this.setMode(state.mode, false); }
      if (state.guide != null && this.guideOpen !== Boolean(state.guide)) this.setGuide(state.guide, false);
      if ('time' in state) this.el.Time.classList.toggle('is-urgent', state.time != null && safeNumber(state.time) <= 10);
      if (state.record != null) { this.text('Record', 'Bestes Ergebnis: ' + scoreText(state.record)); this.text('MenuRecord', safeNumber(state.record) > 0 ? 'Dein bestes Ergebnis: ' + scoreText(state.record) : 'Dein erster Run wartet.'); }
      if (state.camera != null) { const name = typeof state.camera === 'string' ? state.camera : ['Seite', 'Verfolgen', 'Übersicht', 'Park'][state.camera] || ''; this.text('CameraName', name); this.el.Camera.title = 'Kamera wechseln (C, 1–4): ' + name; this.el.Camera.setAttribute('aria-label', this.el.Camera.title); }
    }
    setSchwung(value, popPending = false) {
      // Physics supplies readiness against one threshold, including while a lip pop waits.
      const level = Math.max(0, Math.min(1, safeNumber(value)));
      const full = level >= 0.9;
      this.el.SchwungFill.style.width = (level * 100).toFixed(1) + '%';
      this.el.SchwungBar.style.setProperty('--schwung', level.toFixed(3));
      this.el.SchwungBar.classList.toggle('is-full', full);
      this.el.SchwungBar.setAttribute('aria-valuenow', String(Math.round(level * 100)));
      const label = popPending ? 'Absprung bereit' : full ? 'Schwung reicht' : 'Schwung';
      this.text('SchwungLabel', label);
      this.el.SchwungBar.setAttribute('aria-valuetext', label);
    }
    showResults(result = {}, records = []) {
      this.setScreen('results');
      this.result = result;
      this.nameSaved = Boolean(result.saved);
      this.text('ResultScore', scoreText(result.score));
      this.text('ResultFeedback', result.feedback || (safeNumber(result.score) <= 0 ? 'Die nächste Line wartet. Saubere Tricks bringen Punkte.' : result.qualifies === false ? 'Diesmal nicht unter den zehn Besten. Die nächste Line wartet.' : 'Starke Line. Gib deinem Run einen Namen.'));
      this.text('RecordsMode', result.assisted === false ? 'Ohne Timinghilfe' : 'Mit Timinghilfe');
      this.text('SaveName', this.nameSaved ? 'Eingetragen' : 'Eintragen');
      this.el.SaveName.disabled = this.nameSaved;
      this.el.PlayerName.readOnly = this.nameSaved;
      this.el.PlayerName.value = result.name || '';
      this.el.NameForm.hidden = result.mode === 'free' || safeNumber(result.score) <= 0 || result.qualifies === false;
      this.text('SaveNote', this.nameSaved ? 'Dein Run steht auf dem Brett dieses Geräts.' : 'Wird nur auf diesem Gerät gespeichert.');
      this.renderRecords(records);
      this.el.Results.showModal();
      this.el.Results.scrollTop = 0;
      this.focus(this.el.PlayAgain);
    }
    renderRecords(records = []) {
      this.el.Records.replaceChildren();
      const rows = Array.isArray(records) ? records.slice(0, 10) : [];
      this.el.EmptyRecords.hidden = rows.length > 0;
      rows.forEach(record => {
        const row = document.createElement('li');
        const name = document.createElement('span');
        const score = document.createElement('strong');
        name.textContent = String(record.name || 'Rider').slice(0, 20);
        score.textContent = scoreText(record.score);
        row.append(name, score);
        this.el.Records.append(row);
      });
    }
    bindTouch(button) {
      const action = button.dataset.action;
      const press = event => {
        if (this.screen !== 'playing' || (event.button != null && event.button !== 0)) return;
        event.preventDefault();
        if (this.pointers.has(event.pointerId)) return;
        this.pointers.set(event.pointerId, {action, button});
        this.heldCounts.set(action, (this.heldCounts.get(action) || 0) + 1);
        button.classList.add('is-held');
        try { button.setPointerCapture(event.pointerId); } catch (_) { /* Some browsers cancel capture during app switching. */ }
        if (this.heldCounts.get(action) === 1) this.call('input', action, true);
      };
      const release = event => {
        const held = this.pointers.get(event.pointerId);
        if (!held) return;
        event.preventDefault();
        this.pointers.delete(event.pointerId);
        const count = Math.max(0, (this.heldCounts.get(held.action) || 1) - 1);
        this.heldCounts.set(held.action, count);
        if (!count) {
          held.button.classList.remove('is-held');
          this.call('input', held.action, false, event.type !== 'pointerup');
        }
      };
      this.listen(button, 'pointerdown', press);
      this.listen(button, 'pointerup', release);
      this.listen(button, 'pointercancel', release);
      this.listen(button, 'lostpointercapture', release);
      this.listen(button, 'contextmenu', event => event.preventDefault());
      this.listen(button, 'keydown', event => {
        if ((event.key === ' ' || event.key === 'Enter') && !event.repeat && this.screen === 'playing') { event.preventDefault(); if (!this.heldCounts.get(action)) this.call('input', action, true); this.heldCounts.set(action, 1); button.classList.add('is-held'); }
      });
      this.listen(button, 'keyup', event => {
        if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); this.heldCounts.set(action, 0); button.classList.remove('is-held'); this.call('input', action, false); }
      });
      this.listen(button, 'blur', () => { if (!Array.from(this.pointers.values()).some(held => held.action === action) && this.heldCounts.get(action)) { this.heldCounts.set(action, 0); button.classList.remove('is-held'); this.call('input', action, false, true); } });
    }
    releaseInputs() {
      for (const [action, count] of this.heldCounts) if (count > 0) this.call('input', action, false, true);
      this.pointers.clear();
      this.heldCounts.clear();
      if (this.el.Touch) this.el.Touch.querySelectorAll('.is-held').forEach(button => button.classList.remove('is-held'));
    }
    dispose() { this.releaseInputs(); this.closeDialogs(); this.listeners.forEach(([target, type, handler, options]) => target.removeEventListener(type, handler, options)); this.listeners = []; }
  };
})();
