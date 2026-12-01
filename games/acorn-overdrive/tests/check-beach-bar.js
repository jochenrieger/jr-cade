(async()=>{
  const g=window.__skate, p=g.player, {DT,L}=g.constants, checks={};
  const el=id=>document.getElementById(id);
  const click=id=>el(id).click();
  const key=(type,code)=>dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
  const tap=code=>{key('keydown',code);key('keyup',code)};
  const step=n=>{for(let i=0;i<n;i++)g.physics(DT)};
  function until(predicate,description,limit=1800){
    for(let i=0;i<limit&&!predicate();i++)g.physics(DT);
    if(!predicate())throw Error('BeachBar check timed out waiting for '+description);
  }
  function start(mode){
    document.querySelector('[data-mode="'+mode+'"]').click();
    click('startBtn');
  }
  function feedPose(){
    g.updateHUD();
    g.render(0);
    return el('beachBarFeed').dataset.pose;
  }
  // Recordings earned before the bar opened remain on the player's shelf.
  const storageKey=pose=>pose==='shake'?'acorn-overdrive-bakery-knead':'acorn-overdrive-bakery-shuffle';
  const earned=pose=>localStorage.getItem(storageKey(pose))==='1';
  const originalLabels=['shake','pour'].map(pose=>localStorage.getItem(storageKey(pose)));
  const audioChecks=[];
  const atRightLip=()=>p.s>L-.25&&p.s<L&&p.u>0;
  const safe=()=>!p.air&&!p.bail&&!p.hop&&!p.coping&&!p.pendingContact;
  const bartender=g.scene.getObjectByName('Brandungsbar bartender');
  function finishRecording(trick){
    const ctx=new OfflineAudioContext(2,96000,24000),stereo=ctx.createChannelMerger(2);
    stereo.connect(ctx.destination);
    const bar=Math.ceil(g.audio.step/16)*16;
    const previousTrick=trick==='Tail Whip'?'Hand Tap':'pending';
    for(let channel=0;channel<2;channel++){
      const bus=ctx.createGain(),engine=g.createRadioEngine(ctx,bus);
      bus.connect(stereo,0,channel);
      for(let i=g.audio.step;i<bar+16;i++){
        const t=(i-g.audio.step)*.125;
        if(channel===0)g.playBroadcastStep(engine,i,t);
        else g.playRadioStep(engine,i,t,2,i>=bar?trick:previousTrick);
      }
    }
    audioChecks.push(ctx.startRendering().then(buffer=>{
      const heard=buffer.getChannelData(0),expected=buffer.getChannelData(1);
      checks[trick+'BassOnAir']=heard.every((value,i)=>Math.abs(value-expected[i])<.0001);
    }));
    // Allow the next bar to begin, then sample several phases of the silent mix.
    step(2/DT);
    const images=new Set();
    for(let i=0;i<4;i++){
      feedPose();
      images.add(el('beachBarCanvas').toDataURL());
      step(15);
    }
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    checks[trick+'MotionPreference']=reduced?images.size===1:images.size>1;
    step(3.5/DT);
    checks[trick+'HasListeningTime']=g.state==='playing'&&el('results').hidden;
    step(4/DT);
    checks[trick+'KeepsRiding']=g.state==='playing'&&feedPose()==='waiting'&&
      el('results').hidden&&el('beachBarCassette').hidden&&g.broadcastLayers()===2;
  }

  for(const pose of ['shake','pour'])localStorage.removeItem(storageKey(pose));
  try{
    start('beachBar');
    checks.dropIn=g.state==='playing'&&p.s<0&&p.u>0&&safe()&&
      feedPose()==='waiting'&&!el('beachBarFeed').hidden;
    until(()=>p.air,'the first unaided air');
    tap('KeyT');
    key('keydown','KeyS');
    until(()=>p.tailDone==='whip','the Whip before a failed landing');
    until(()=>p.bail>0,'the held-grab bail');
    key('keyup','KeyS');
    checks.bailEarnsNothing=p.landed===0&&feedPose()==='waiting'&&!earned('shake')&&!earned('pour');
    click('pauseBtn');click('retryTake');
    checks.retryApproach=safe()&&p.bails===0&&p.s<0&&feedPose()==='waiting';
    until(atRightLip,'the unaided Hand Tap approach');
    tap('KeyD');
    until(()=>!!p.pendingContact,'the Hand Tap re-entry');
    checks.tapAwaitsReentry=p.pendingContact.variant==='tap'&&p.landed===0&&feedPose()==='waiting'&&!earned('shake');
    g.audio.step=61;
    until(()=>p.landed===1,'the Hand Tap bank');
    checks.shakeAtBank=p.lastBank?.variant==='tap'&&feedPose()==='shake'&&earned('shake')&&!earned('pour');
    click('pauseBtn');
    const s=p.s;
    step(10/DT);
    checks.pauseFreezesCutaway=g.state==='paused'&&p.s===s&&feedPose()==='shake';
    click('resumeBtn');
    finishRecording('Hand Tap');

    checks.nextDrinkOffered=el('beachBarReply').textContent.includes('Tail Whip');
    key('keydown','Space');
    until(safe,'a grounded approach');
    until(()=>p.air,'the next air in the same ride');
    key('keyup','Space');
    const landedBeforeWhip=p.landed;
    tap('KeyT');
    until(()=>p.tailDone==='whip','a completed airborne Whip');
    checks.whipAwaitsLanding=p.air&&p.landed===landedBeforeWhip&&feedPose()==='waiting'&&!earned('pour');
    g.audio.step=237;
    until(()=>p.landed>landedBeforeWhip,'the Whip landing');
    checks.pourAtBank=p.lastBank?.type==='air'&&feedPose()==='pour'&&earned('pour')&&earned('shake');
    finishRecording('Tail Whip');
    checks.bothServed=el('beachBarReply').textContent.includes('Beide Drinks');
    click('pauseBtn');click('quitBtn');
    const cassette=el('beachBarCassette');
    checks.bothOnCassette=g.state==='results'&&!cassette.hidden&&
      cassette.textContent.includes('Hand Tap')&&cassette.textContent.includes('Tail Whip');
    click('againBtn');
    checks.cleanReplay=g.state==='playing'&&p.landed===0&&feedPose()==='waiting'&&g.broadcastLayers()===1;
    click('pauseBtn');click('quitBtn');
    checks.freshBarHasNoDrinks=el('beachBarCassette').hidden&&el('resultTitle').textContent==='Barbesuch beendet';
    click('menuBtn');

    // The broadcast opens with Kick. Both bar reactions already work on that channel.
    for(const pose of ['shake','pour']){
      start('tape');
      feedPose();
      const idleTint=bartender.material.color.clone();
      key('keydown','Space');
      until(()=>p.s>=0,'the middle of the ramp');
      key('keyup','Space');
      if(pose==='shake'){
        until(atRightLip,'the broadcast tap approach');
        tap('KeyD');
      }else{
        until(()=>p.air,'the broadcast air');
        tap('KeyT');
      }
      until(()=>p.landed===1,'the broadcast '+pose+' bank');
      checks['broadcast'+pose]=feedPose()===pose&&el('beachBarFeed').hidden&&
        g.tapeView().layers===0&&g.tapeView().bassOpener===null;
      step(48);feedPose();
      checks['worldBartenderWarms'+pose]=bartender.visible&&bartender.material.color.r>idleTint.r;
      step(8/DT);
      checks['worldBartenderRests'+pose]=feedPose()==='waiting'&&bartender.material.color.equals(idleTint)&&el('beachBarFeed').hidden;
      g.setState('menu');
    }

    // Load the built game again so its shelf must reconstruct both recordings from storage.
    document.querySelector('[data-mode=beachBar]').click();
    const frame=document.createElement('iframe');
    frame.hidden=true;
    try{
      const loaded=new Promise(resolve=>frame.onload=resolve);
      frame.src=location.href;
      document.body.append(frame);
      await loaded;
      const fresh=frame.contentDocument;
      const deadline=performance.now()+5000;
      while(fresh.getElementById('startBtn').disabled&&performance.now()<deadline){
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      checks.restoredMode=fresh.querySelector('[aria-pressed=true][data-mode]')?.dataset.mode==='beachBar';
      const ride=frame.contentWindow.__skate;
      fresh.querySelector('[data-mode=free]').click();
      fresh.getElementById('startBtn').click();
      ride.bail('Test');
      for(let i=0;i<95*120;i++)ride.physics(DT);
      ride.updateHUD();
      checks.freePastNinety=ride.state==='playing'&&ride.player.bails===1&&
        fresh.getElementById('timer').textContent==='∞'&&fresh.getElementById('results').hidden;
      fresh.getElementById('pauseBtn').click();
      fresh.getElementById('quitBtn').click();
      checks.freeEndsByChoice=ride.state==='results'&&fresh.getElementById('resultTitle').textContent==='Deine Freifahrt';
      fresh.getElementById('menuBtn').click();
      fresh.querySelector('[data-mode=beachBar]').click();
      fresh.getElementById('showTapePlan').click();
      const shelf=fresh.getElementById('beachBarShelf');
      checks.persistedShelf=fresh.getElementById('tapePlan').open&&fresh.getElementById('shotList').hidden&&
        !fresh.getElementById('drinkList').hidden&&!shelf.hidden&&
        shelf.textContent.includes('Hand Tap')&&shelf.textContent.includes('Tail Whip');
      fresh.getElementById('tapePlan').close();
      fresh.querySelector('[data-mode=tape]').click();
      fresh.getElementById('showTapePlan').click();
      checks.radioHasChannelPlan=fresh.getElementById('drinkList').hidden&&!fresh.getElementById('shotList').hidden;
    }finally{frame.remove()}
    await Promise.all(audioChecks);
  }finally{
    g.setState('menu');
    ['shake','pour'].forEach((pose,i)=>{
      if(originalLabels[i]===null)localStorage.removeItem(storageKey(pose));
      else localStorage.setItem(storageKey(pose),originalLabels[i]);
    });
  }
  return JSON.stringify({checks,allPass:Object.values(checks).every(Boolean)});
})()
