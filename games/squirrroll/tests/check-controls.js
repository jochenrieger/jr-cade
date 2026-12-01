(async()=>{
  const g=window.__skate,p=g.player,{DT,L}=g.constants,out={};
  const step=count=>{for(let i=0;i<count;i++) g.physics(DT)};
  const until=(done,max=800)=>{for(let i=0;i<max&&!done();i++) step(1)};
  const press=code=>{g.keys.add(code);g.keyPress(code)};
  const release=code=>{g.keys.delete(code);g.releaseControl(code)};
  const tape=g.tapeView, click=id=>document.getElementById(id).click();
  function approach(side,speed,offset=.001) {
    g.keys.clear();
    const s=side*(L-offset),r=g.ramp(s);
    Object.assign(p,{s,x:r.x,y:r.y,u:side*speed,facing:side,z:-2,vz:0});
  }
  function air(side,action) {approach(side,9);step(1);action();until(()=>!p.air)}
  function grab() {press('KeyS');step(25);release('KeyS')}
  function spinGrab() {press('ArrowRight');grab();release('ArrowRight')}
  function tap() {approach(-1,4,.28);press('KeyD');release('KeyD');until(()=>!!p.pendingContact||!!p.bail)}
  function lamps() {
    g.updateHUD();
    return [...document.querySelectorAll('#broadcastLayers [data-layer]')].map(lamp=>lamp.dataset.layer+' '+lamp.dataset.state).join(',');
  }
  document.querySelector('[data-mode="tape"]').click();click('startBtn');
  out.freshStation=g.state==='playing'&&tape().total===3&&tape().layers===0&&tape().time===60&&tape().take===1;
  out.initialLamps=lamps()==='kick next,bass off,melody off';
  g.setState('paused');step(120);out.pauseFreezesClock=tape().time===60;g.setState('playing');

  air(1,()=>press('KeyA'));
  out.orderMatters=g.broadcastLayers()===0&&p.landed===1&&p.challengeIndex===0;
  air(-1,()=>{press('KeyA');grab()});
  out.oneChannelPerLanding=g.broadcastLayers()===1&&tape().cut===2&&tape().clips.join()==='Kick';
  out.kickLamp=lamps()==='kick live,bass next,melody off';

  air(1,()=>press('KeyS'));
  out.bailKeepsKick=tape().status==='retry'&&g.state==='playing'&&p.bail>0&&tape().layers===1;
  until(()=>g.state==='results',2400);
  out.retryWaitsForPads=g.state==='results'&&p.bail===0;
  click('againBtn');
  out.retryRestoresChannel=g.state==='playing'&&tape().cut===2&&tape().layers===1&&tape().time===75&&tape().take===2;
  tap();
  out.handTapNeedsSafeReentry=p.pendingContact?.variant==='tap'&&tape().layers===1&&tape().bassOpener===null;
  // Bank with three sixteenths left in the eight-bar loop.
  g.audio.step=125;
  until(()=>!p.pendingContact);
  out.handTapOpensBass=g.broadcastLayers()===2&&tape().bassOpener==='Hand Tap'&&tape().cut===3&&lamps()==='kick live,bass live,melody next';
  // Compare the live mix against the expected layers on both sides of a bar boundary.
  async function checkBarEntry(start,boundary,layers,bass,melody=null){
    const ctx=new OfflineAudioContext(2,2*24000,24000),stereo=ctx.createChannelMerger(2);
    stereo.connect(ctx.destination);
    for(let side=0;side<2;side++){
      const bus=ctx.createGain(),engine=g.createRadioEngine(ctx,bus);
      bus.connect(stereo,0,side);
      for(let tick=start;tick<start+16;tick++){
        const time=(tick-start)*.125;
        if(side===0)g.playBroadcastStep(engine,tick,time);
        else g.playRadioStep(engine,tick,time,tick<boundary?layers-1:layers,bass,melody);
      }
    }
    const mix=await ctx.startRendering(),expected=mix.getChannelData(1);
    return mix.getChannelData(0).every((sample,i)=>Math.abs(sample-expected[i])<.0001);
  }
  const bassEntry=checkBarEntry(125,128,2,'Hand Tap');
  air(1,grab);
  air(-1,()=>{press('ArrowRight');step(65);release('ArrowRight')});
  out.spinAndGrabMustShareAir=tape().layers===2;
  g.audio.step=141;air(1,spinGrab);
  const grabEntry=checkBarEntry(141,144,3,'Hand Tap','180° + Safety Grab');
  out.encoreIsPlayable=tape().status==='encore'&&tape().time===16&&g.state==='playing'&&g.broadcastLayers()===3&&lamps()==='kick live,bass live,melody live';
  g.setState('paused');
  const frozen=tape().time;step(200);
  out.encorePause=tape().time===frozen&&document.getElementById('retryTake').hidden;
  g.setState('playing');
  air(-1,()=>press('KeyA'));out.encoreScores=p.landed>=4&&tape().status==='encore'&&tape().time<16;
  p.s=0;p.u=0;until(()=>tape().time<.3,2000);
  approach(1,9);step(1);step(42);
  out.encoreWaitsForLanding=g.state==='playing'&&p.air&&tape().time===0;
  until(()=>g.state==='results');
  out.finalMix=g.state==='results'&&!p.air&&tape().status==='complete'&&tape().clips.join()==='Kick,Bass,Melody'
    &&document.getElementById('finalScore').textContent==='3 / 3 channels'
    &&document.getElementById('filmedCuts').textContent.includes('Melody · 180° + Safety Grab')
    &&document.getElementById('resultNote').textContent.includes('Your bass: Hand Tap');
  click('againBtn');
  out.newMissionStartsFresh=g.state==='playing'&&tape().layers===0&&tape().bassOpener===null&&tape().melodyOpener===null&&tape().take===1;
  air(1,grab);air(-1,()=>press('KeyA'));
  out.liuKangAlternative=tape().layers===2;
  g.setState('paused');click('retryTake');
  out.manualRetryKeepsBass=tape().layers===2&&tape().bassOpener==='Liu Kang'&&tape().take===2&&tape().time===90;
  p.s=0;p.u=0;step(90*120+1);
  out.channelExpiry=g.state==='results'&&tape().status==='retry'&&tape().layers===2&&tape().reason.includes('Time');
  click('againBtn');g.setState('paused');click('quitBtn');
  out.quit=g.state==='results'&&tape().status==='quit';
  g.setMode('tape');g.start();air(1,grab);
  approach(-1,9);step(1);press('KeyT');release('KeyT');step(50);g.updateHUD();
  out.whipStillNeedsLanding=tape().layers===1&&document.getElementById('cutHint').textContent.includes('Tail Whip locked in');
  until(()=>!p.air);
  out.tailWhipOpensBass=tape().layers===2&&tape().bassOpener==='Tail Whip'&&lamps()==='kick live,bass live,melody next';
  approach(1,9);step(1);press('ArrowRight');press('KeyT');release('KeyT');release('ArrowRight');step(70);g.updateHUD();
  out.rotorStillNeedsLanding=tape().layers===2&&tape().melodyOpener===null&&!p.grabDone&&document.getElementById('cutHint').textContent.includes('Tail Rotor locked in');
  g.audio.step=157;until(()=>!p.air);
  out.tailRotorOpensMelody=tape().status==='encore'&&tape().layers===3&&tape().melodyOpener==='Tail Rotor';
  const rotorEntry=checkBarEntry(157,160,3,'Tail Whip','Tail Rotor');
  air(-1,spinGrab);out.encoreKeepsRotor=tape().melodyOpener==='Tail Rotor';
  g.start();air(1,grab);air(-1,()=>press('KeyA'));
  air(1,()=>{press('ArrowRight');press('KeyT');release('KeyT');release('ArrowRight');press('KeyS')});
  out.failedRotorKeepsMelodyClosed=p.bail>0&&tape().layers===2&&tape().melodyOpener===null;
  until(()=>g.state==='results',2400);click('againBtn');
  air(1,()=>{press('ArrowRight');press('KeyT');release('KeyT');release('ArrowRight');grab()});
  out.rotorWinsCombinedGrab=p.grabDone&&tape().melodyOpener==='Tail Rotor';
  g.setMode('free');g.start();step(125);g.updateHUD();
  out.freeRide=tape()===null&&p.time===90&&g.broadcastLayers()===3&&document.getElementById('timer').textContent==='∞';
  g.setMode('session');g.start();step(120);
  out.timedRide=tape()===null&&Math.abs(p.time-89)<.0001&&g.broadcastLayers()===1;
  for(let i=0;i<10;i++)g.advanceFrame(.1);
  out.slowFramesKeepPhysicsCap=Math.abs(p.time-88.2)<DT+.00001;

  // Ride from the default drop-in through the encore using only ordinary keyboard events.
  g.setMode('tape');g.start();
  const key=(type,code)=>dispatchEvent(new KeyboardEvent(type,{code}));
  key('keydown','Space');
  for(let i=0;i<45*120 && g.state==='playing' && !tape().encore;i++) {
    const layers=g.broadcastLayers();
    if(p.air && p.flight===0) {
      if(layers===0 && g.remainingAir()>.45) key('keydown','KeyS');
      if(layers===1 && g.remainingAir()>.8) {key('keydown','KeyA');key('keyup','KeyA')}
      if(layers===2 && g.remainingAir()>.6) {key('keydown','ArrowRight');key('keydown','KeyS')}
    }
    if(p.grabDone && g.keys.has('KeyS')) key('keyup','KeyS');
    if(p.spinProgress<1 && g.keys.has('ArrowRight')) key('keyup','ArrowRight');
    step(1);
  }
  key('keyup','Space');
  // Ten rendered frames per second still span sixteen seconds on the shared music clock.
  const startedEncore=tape().status==='encore';
  for(let i=0;i<80;i++)g.advanceFrame(.1);
  const midpoint=tape().time;
  g.setState('paused');g.advanceFrame(12);
  out.slowEncoreFreezesOnPause=tape().time===midpoint;
  g.setState('playing');
  for(let i=0;i<80;i++)g.advanceFrame(.1);
  out.realTimeEncore=startedEncore&&Math.abs(midpoint-8)<DT+.00001&&tape().time<DT+.00001;
  until(()=>g.state==='results');
  out.completeRideFromDropIn=g.state==='results'&&tape().status==='complete'&&p.bails===0&&p.landed>=3;
  g.setState('menu');if(g.audio)await g.audio.ctx.suspend();
  out.handTapEntersOnNextBar=await bassEntry;
  out.grabMelodyEntersOnNextBar=await grabEntry;
  out.rotorMelodyEntersOnNextBar=await rotorEntry;
  return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
