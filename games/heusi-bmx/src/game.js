(() => {
  'use strict';
  const BMX = window.BMX;
  const DT = 1 / 120, SESSION_TICKS = 60 * 120;
  const TEST = new URLSearchParams(location.search).get('test') === '1';
  const STORAGE = 'heusi-bmx-records-v1', SETTINGS = 'heusi-bmx-settings-v1';
  const keyActions = {Space:'pump',KeyF:'pop',ShiftLeft:'brake',ShiftRight:'brake',ArrowUp:'laneUp',ArrowDown:'laneDown',ArrowLeft:'spinLeft',ArrowRight:'spinRight',KeyA:'tabletop',KeyS:'barspin',KeyD:'tailwhip'};
  const keys = new Set(), touches = new Set(), requests = new Set();
  let popDirection = 0;
  // Physics keeps its lowercase trick identifiers; only the HUD and feedback use the German labels.
  const trickLabels = {tabletop:'Tabletop', barspin:'Barspin', tailwhip:'Tailwhip'};
  const label = name => trickLabels[name] || String(name || '');
  const metres = value => Number(value).toFixed(1).replace('.', ',');
  // One ordered session goal at a time. Each test reads a landed, non-bailed land event.
  const challenges = [
    {text:'Coping erreichen', reward:150, done:event => event.height >= 0 && event.airTime >= 0.3},
    {text:'Ein Air über 0,5 m', reward:250, done:event => event.height >= 0.5},
    {text:'Air auf der hohen Extension', reward:300, done:event => event.region === 'large-extension' && event.height >= 0.1},
    {text:'Tailwhip landen', reward:400, done:event => (Array.isArray(event.tricks) ? event.tricks : []).some(trick => trick && trick.name === 'tailwhip')},
  ];
  let physics, view, ui, audio, ready = false, frame = 0, previousTime = 0, accumulator = 0, manual = false;
  let overrideInput = null, lastSnapshot = null, previousSnapshot = null, feedbackUntil = 0, pending = [], savedResult = false;
  const state = {screen:'menu', mode:'session', guide:true, score:0, ticks:0, remaining:SESSION_TICKS, assisted:true, muted:true, camera:0, landed:0, bails:0, bestAir:0, bestTrick:'', feedback:'', trick:'', expires:false, challenge:0, challengesDone:0};
  function loadJSON(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
  function saveJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
  function readRecords() {
    const data = loadJSON(STORAGE, {v:1, entries:[]});
    return data?.v === 1 && Array.isArray(data.entries) ? data.entries.filter(e => e && typeof e.name === 'string' && Number.isFinite(e.score) && e.score > 0 && typeof e.assisted === 'boolean').sort((a,b) => b.score-a.score).slice(0,20) : [];
  }
  function records() { return readRecords().filter(e => e.assisted === state.assisted).slice(0,10); }
  function qualifiesForRecord() { return state.score > 0 && records().filter(e => e.score >= state.score).length < 10; }
  function settings() { saveJSON(SETTINGS, {v:1, assisted:state.assisted, muted:state.muted, mode:state.mode, guide:state.guide}); }
  function clearInput() { keys.clear(); touches.clear(); requests.clear(); popDirection = 0; overrideInput = null; }
  function held(action) { return touches.has(action) || [...keys].some(code => keyActions[code] === action); }
  function request(action) {
    requests.add(action);
    if(action==='pop')popDirection=Number(held('spinRight'))-Number(held('spinLeft'));
  }
  function touch(action, pressed, canceled = false) {
    if (state.screen !== 'playing') return;
    const was = held(action);
    if (pressed) touches.add(action); else touches.delete(action);
    if (canceled && !held(action)) { requests.delete(action); if(action==='pop')popDirection=0; }
    if (pressed && !was && ['pop','barspin','tailwhip'].includes(action)) request(action);
  }
  function input() {
    const values = overrideInput ? {...overrideInput, assisted:state.assisted} : {
      pump:held('pump'), brake:held('brake'), lane:Number(held('laneUp'))-Number(held('laneDown')),
      spin:requests.has('pop')?popDirection:Number(held('spinRight'))-Number(held('spinLeft')), tabletop:held('tabletop'), assisted:state.assisted,
      barspin:requests.has('barspin'), tailwhip:requests.has('tailwhip'), pop:requests.has('pop'),
    };
    requests.clear();popDirection=0;
    if (overrideInput) { overrideInput.barspin = false; overrideInput.tailwhip = false; overrideInput.pop = false; }
    if (state.expires) return {assisted:state.assisted};
    return values;
  }
  function feedback(message, seconds = 2.5) { state.feedback = message; feedbackUntil = state.ticks + seconds / DT; }
  function start(mode = 'free') {
    if (!ready) return;
    clearInput(); accumulator = 0; pending = []; savedResult = false;
    Object.assign(state, {screen:'playing', mode:mode === 'session' ? 'session' : 'free', score:0, ticks:0, remaining:SESSION_TICKS, landed:0,bails:0,bestAir:0,bestTrick:'',trick:'',expires:false,challenge:0,challengesDone:0});
    repeats.clear(); physics.reset({start:true}); lastSnapshot = physics.snapshot(); previousSnapshot = lastSnapshot;
    const touchControls = matchMedia('(pointer: coarse)').matches, pumpControl = touchControls ? 'Pumpen' : 'Leertaste', jumpControl = touchControls ? 'Springen tippen' : 'F drücken';
    feedback(state.assisted ? `${pumpControl} halten: Schwung aufbauen, Air fahren und automatisch zurückdrehen.` : `${pumpControl} halten für Schwung. An der Kante ${jumpControl}.`, 7);
    ui.showPlaying(); view.setOverview(false); audio.update(lastSnapshot, state.screen); audio.activate(); updateHUD();
  }
  function pause(show = true) {
    if (state.screen !== 'playing') return;
    state.screen = 'paused'; clearInput(); accumulator = 0; audio.update(lastSnapshot, state.screen);
    if (show) ui.showPause();
  }
  function resume() {
    if (state.screen !== 'paused') return;
    state.screen = 'playing'; clearInput(); accumulator = 0; ui.showPlaying(); audio.update(lastSnapshot, state.screen); audio.activate();
  }
  function menu() {
    state.screen = 'menu'; clearInput(); accumulator = 0; pending = [];
    ui.showMenu(); view?.setOverview(true); audio?.update(lastSnapshot, state.screen); updateHUD();
  }
  function selectCamera(index) { state.camera = index; view?.setCamera(index); updateHUD(); }
  function cycleCamera() { selectCamera((state.camera + 1) % 4); }
  function mute() { state.muted = !state.muted; audio.setMuted(state.muted); settings(); updateHUD(); }
  function assist(value) {
    if (state.screen === 'playing' || state.screen === 'paused') return;
    state.assisted = Boolean(value); settings(); updateHUD();
  }
  function selectMode(value) {
    if (state.screen !== 'menu') return;
    state.mode = value === 'free' ? 'free' : 'session'; settings(); updateHUD();
  }
  function guide(value) { state.guide = Boolean(value); settings(); updateHUD(); }
  function resultFeedback() {
    if (!state.challengesDone) return undefined;
    const counted = `${state.challengesDone} von ${challenges.length} Aufgaben geschafft.`;
    return qualifiesForRecord() ? counted + ' Gib deinem Run einen Namen.' : counted;
  }
  function result() { return {score:state.score,mode:state.mode,assisted:state.assisted,qualifies:qualifiesForRecord(),landed:state.landed,bails:state.bails,bestAir:state.bestAir,bestTrick:state.bestTrick,challenges:state.challengesDone,feedback:resultFeedback()}; }
  function finish() {
    if (state.screen !== 'playing' && state.screen !== 'paused') return;
    state.screen = 'results'; clearInput(); pending = []; accumulator = 0;
    audio.update(lastSnapshot, state.screen); ui.showResults(result(), records());
  }
  function saveName(raw) {
    if (state.screen !== 'results' || state.mode !== 'session' || !qualifiesForRecord() || savedResult) return false;
    const name = String(raw).normalize('NFC').replace(/[^\p{L}\p{N} ._\-]/gu,'').trim().replace(/\s+/g,' ').slice(0,20);
    if (!name) return false;
    const entry = {name, score:state.score, assisted:state.assisted, date:new Date().toISOString()};
    const all = [...readRecords(), entry];
    const entries = [true,false].flatMap(a => all.filter(e => e.assisted === a).sort((x,y) => y.score-x.score).slice(0,10));
    const saved = saveJSON(STORAGE,{v:1,entries});
    if (!saved) { feedback('Der Browser konnte den Rekord nicht speichern.'); return false; }
    savedResult = true; ui.renderRecords(records()); return records();
  }
  function processEvents(events) {
    const failedTicks = new Set(events.filter(event => event.type === 'bail').map(event => event.tick));
    for (const event of events) {
      if (event.type === 'feedback') feedback(event.message || event.text || 'Noch etwas Schwung.');
      if (event.type === 'takeoff') state.trick = '';
      if (event.type === 'trick-start') { state.trick = label(event.name) || 'BMX-Trick'; state.feedback = ''; }
      if (event.type === 'trick') {
        if (!event.landed && !event.confirmed) pending.push(event);
        state.trick = label(event.name) || 'BMX-Trick';
      }
      if (event.type === 'land') {
        if (failedTicks.has(event.tick)) { pending = []; continue; }
        state.landed++; audio.event('land');
        const completed = Array.isArray(event.tricks) ? event.tricks : pending;
        for (const trick of completed) bankTrick(trick);
        pending = [];
        bankAir(event);
        advanceChallenge(event);
      }
      if (event.type === 'bail') { state.bails++; pending = []; state.trick=''; audio.event('bail'); feedback(event.reason || 'Kurz durchatmen. Gleich geht’s weiter.',2); }
      if (event.type === 'recover') feedback('Weiter geht’s. Pumpen für neuen Schwung.',2);
    }
  }
  const repeats = new Map();
  function bankTrick(trick) {
    const name = trick.name || 'Air';
    const shown = label(name);
    // Airs are scored by height, so they do not lose points for repetition; named tricks do.
    const repeated = name !== 'Air';
    const count = repeated ? (repeats.get(name) || 0) : 0;
    const base = Math.max(0, Number(trick.basePoints ?? trick.points ?? 100));
    const points = Math.round(base * Math.max(0.35, 1-count*0.15));
    if (repeated) repeats.set(name,count+1);
    state.score += points;
    state.bestTrick = name; state.trick = shown; feedback(`${shown}  +${points}`,2.6); audio.event('trick');
  }
  // Height above the local coping is the air's own score; the two extensions are worth more.
  function bankAir(event) {
    const height = Number(event.height) || 0;
    if (height < 0.05) return;
    const spun = Number(event.spin) === 360;
    const name = spun ? '360 Air' : 'Air';
    const multiplier = event.region === 'large-extension' ? 1.5 : event.region === 'small-extension' ? 1.25 : 1;
    const points = Math.round((80 + 220 * height + (spun ? 250 : 0)) * multiplier);
    state.score += points; state.bestAir = Math.max(state.bestAir, height); state.bestTrick = name; state.trick = name;
    feedback(`${name} ${metres(height)} m  +${points}`,2.6); audio.event('trick');
  }
  function challengeText() {
    if (state.mode !== 'session') return '';
    const item = challenges[state.challenge];
    return item ? `□ ${item.text} · +${item.reward}` : '★ Alle Aufgaben geschafft';
  }
  function advanceChallenge(event) {
    if (state.mode !== 'session') return;
    const item = challenges[state.challenge];
    if (!item || !item.done(event)) return;
    state.challenge++; state.challengesDone++; state.score += item.reward;
    feedback(`Aufgabe geschafft · +${item.reward}`,2.6);
  }
  function step() {
    if (!ready || state.screen !== 'playing') return;
    previousSnapshot = lastSnapshot; physics.step(input(),DT); state.ticks++;
    lastSnapshot = physics.snapshot(); processEvents(physics.drainEvents());
    if (lastSnapshot.airborne) state.bestAir = Math.max(state.bestAir, Number(lastSnapshot.airHeight) || 0);
    if (state.feedback && state.ticks >= feedbackUntil) state.feedback = '';
    if (state.mode === 'session') {
      state.remaining = Math.max(0,state.remaining-1);
      if (!state.remaining) {
        state.expires = true;
        if ((!lastSnapshot.airborne && !lastSnapshot.bail && !pending.length) || state.ticks > SESSION_TICKS + 8/DT) finish();
      }
    }
  }
  function updateHUD() {
    if (!ui) return;
    ui.update({score:state.score,time:state.mode==='session'?state.remaining*DT:null,sessionLength:SESSION_TICKS*DT,speed:lastSnapshot?.speed||0,height:lastSnapshot?.airHeight||0,schwung:lastSnapshot?.schwung||0,popPending:!!lastSnapshot?.popPending,trick:state.trick,feedback:state.feedback,challenge:challengeText(),assisted:state.assisted,muted:state.muted,camera:state.camera,mode:state.mode,guide:state.guide,record:records()[0]?.score||0});
  }
  function advance(seconds) {
    if (!ready || state.screen !== 'playing') { accumulator = 0; return; }
    accumulator = Math.min(accumulator+Math.max(0,Math.min(seconds,0.1)),0.1);
    while (accumulator+1e-10>=DT) { step(); accumulator-=DT; }
  }
  function animate(now) {
    frame = requestAnimationFrame(animate);
    const seconds = previousTime ? (now-previousTime)/1000 : 0; previousTime=now;
    if (!manual) advance(seconds);
    if (ready) { view.render(renderSnapshot(),Math.min(seconds,0.05)); audio.update(lastSnapshot,state.screen); if ((state.ticks%6)===0 || state.screen!=='playing') updateHUD(); }
  }
  function renderSnapshot() {
    if (manual || state.screen !== 'playing' || !previousSnapshot || previousSnapshot.tick >= lastSnapshot.tick) return lastSnapshot;
    const alpha = Math.max(0,Math.min(1,accumulator/DT));
    const interpolate = (a,b) => {
      const position = {x:a.position.x+(b.position.x-a.position.x)*alpha,y:a.position.y+(b.position.y-a.position.y)*alpha,z:a.position.z+(b.position.z-a.position.z)*alpha};
      const quaternion = new THREE.Quaternion(a.quaternion.x,a.quaternion.y,a.quaternion.z,a.quaternion.w).slerp(new THREE.Quaternion(b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w),alpha);
      return {position,quaternion};
    };
    const bodies={};
    for(const name of Object.keys(lastSnapshot.bodies)) bodies[name]=interpolate(previousSnapshot.bodies[name],lastSnapshot.bodies[name]);
    return {...lastSnapshot,...interpolate(previousSnapshot,lastSnapshot),bodies};
  }
  const isText = target => target instanceof Element && Boolean(target.closest('input,textarea,select,[contenteditable="true"]'));
  function keydown(event) {
    if (event.defaultPrevented || isText(event.target) || ui?.isModalOpen()) return;
    if ((event.code === 'Space' || event.code === 'Enter') && event.target instanceof Element && event.target.closest('button')) return;
    if (event.code==='Escape' && state.screen==='playing') { event.preventDefault(); pause(); return; }
    if (event.code==='KeyB' && !event.repeat) { event.preventDefault(); mute(); return; }
    if (event.code==='KeyC' && !event.repeat) { event.preventDefault(); cycleCamera(); return; }
    if (/^Digit[1-4]$/.test(event.code) && !event.repeat) { event.preventDefault(); selectCamera(Number(event.code.slice(-1))-1); return; }
    if (state.screen!=='playing' || !keyActions[event.code]) return;
    event.preventDefault();
    if (!keys.has(event.code) && !event.repeat && ['pop','barspin','tailwhip'].includes(keyActions[event.code])) request(keyActions[event.code]);
    keys.add(event.code);
  }
  function keyup(event) {
    keys.delete(event.code);
  }
  async function boot() {
    const initial=loadJSON(SETTINGS,{});
    state.assisted=initial.assisted!==false; state.muted=TEST?true:initial.muted===true; state.mode=initial.mode==='free'?'free':'session'; state.guide=initial.guide!==false;
    ui = new BMX.UI({start:mode=>{repeats.clear();start(mode);},resume,restart:()=>{repeats.clear();start(state.mode);},menu,camera:cycleCamera,mute,assist,mode:selectMode,guide,input:touch,saveName,pause:()=>pause(),help:()=>pause(false)});
    audio = new BMX.Audio(); audio.setMuted(state.muted);
    ui.setLoading('Die Rampe wird vorbereitet …',false);
    try {
      await window.RAPIER.init(); physics=new BMX.Physics(); view=new BMX.View(document.getElementById('gameCanvas'));
      lastSnapshot=physics.snapshot(); previousSnapshot=lastSnapshot; ready=true; view.setOverview(true); ui.setLoading('',true); menu();
      document.addEventListener('keydown',keydown); document.addEventListener('keyup',keyup);
      // Retry blocked autoplay on the first click, tap or key; keep saved mute respected.
      document.addEventListener('pointerdown',()=>audio.activate());
      document.addEventListener('keydown',()=>audio.activate());
      window.addEventListener('blur',()=>{clearInput();pause();});
      document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();pause();}audio.setHidden(document.hidden);});
      window.addEventListener('resize',()=>view.resize());
      window.addEventListener('pagehide',event=>{if(event.persisted){clearInput();pause();audio.setHidden(true);return;}cancelAnimationFrame(frame);audio.dispose();view.dispose();physics.dispose();});
      window.addEventListener('pageshow',()=>audio.setHidden(document.hidden));
      if(TEST) window.__bmx={
        ready:true, DT, physics, ramp:BMX.Ramp, view, ui, audio,
        manual(value){manual=Boolean(value);accumulator=0;},
        start(mode='free'){repeats.clear();start(mode);},pause,resume,finish,menu,
        setInput(values={}){overrideInput={...values};},
        step(count=1){for(let i=0;i<count;i++)step();updateHUD();return this.snapshot();},
        advance(seconds){advance(seconds);updateHUD();return this.snapshot();},
        reset(options={}){physics.reset(options);lastSnapshot=physics.snapshot();previousSnapshot=lastSnapshot;pending=[];return lastSnapshot;},
        snapshot(){return {app:{...state},physics:physics.snapshot()};},
        records,saveName,assist,selectMode,setCamera(index){state.camera=index;view.setCamera(index);},
        render(){view.render(physics.snapshot(),0);},
      };
      frame=requestAnimationFrame(animate);
    } catch(error) { console.error(error); ui.showError('Die Rampe konnte nicht starten. Bitte lade die Seite neu oder nutze einen Browser mit WebGL 2.'); }
  }
  boot();
})();
