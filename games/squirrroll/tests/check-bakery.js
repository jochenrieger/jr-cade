(async()=>{
  const g=window.__skate, p=g.player, {DT,L}=g.constants, checks={};
  const el=id=>document.getElementById(id);
  const click=id=>el(id).click();
  const key=(type,code)=>dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
  const tap=code=>{key('keydown',code);key('keyup',code)};
  const step=n=>{for(let i=0;i<n;i++)g.physics(DT)};
  function until(predicate,description,limit=1800){
    for(let i=0;i<limit&&!predicate();i++)g.physics(DT);
    if(!predicate())throw Error('Bakery check timed out waiting for '+description);
  }
  function start(mode){
    document.querySelector('[data-mode="'+mode+'"]').click();
    click('startBtn');
  }
  function feedPose(){
    g.updateHUD();
    g.render(0);
    return el('bakeryFeed').dataset.pose;
  }
  const storageKey=pose=>'squirrroll-bakery-'+pose;
  const earned=pose=>localStorage.getItem(storageKey(pose))==='1';
  const originalLabels=['knead','shuffle'].map(pose=>localStorage.getItem(storageKey(pose)));
  const audioChecks=[];
  const atRightLip=()=>p.s>L-.25&&p.s<L&&p.u>0;
  const safe=()=>!p.air&&!p.bail&&!p.hop&&!p.coping&&!p.pendingContact;
  const glass=g.scene.getObjectsByProperty('isMesh',true).find(mesh=>mesh.material.map?.image===el('bakeryCanvas'));
  function finishRecording(trick){
    const ctx=new OfflineAudioContext(2,48000,24000),stereo=ctx.createChannelMerger(2);
    stereo.connect(ctx.destination);
    const bar=Math.ceil(g.audio.step/16)*16;
    for(let channel=0;channel<2;channel++){
      const bus=ctx.createGain(),engine=g.createRadioEngine(ctx,bus);
      bus.connect(stereo,0,channel);
      for(let i=0;i<16;i++){
        if(channel===0)g.playBroadcastStep(engine,bar+i,i*.125);
        else g.playRadioStep(engine,bar+i,i*.125,2,trick);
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
      images.add(el('bakeryCanvas').toDataURL());
      step(15);
    }
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    checks[trick+'MotionPreference']=reduced?images.size===1:images.size>1;
    step(3.5/DT);
    checks[trick+'HasListeningTime']=g.state==='playing'&&el('results').hidden;
    until(()=>g.state==='results','the cassette result');
    const cassette=el('bakeryCassette');
    checks[trick+'Cassette']=safe()&&!el('results').hidden&&!cassette.hidden&&
      cassette.textContent.includes('Frühschicht')&&cassette.textContent.includes(trick);
  }

  for(const pose of ['knead','shuffle'])localStorage.removeItem(storageKey(pose));
  try{
    start('bakery');
    checks.dropIn=g.state==='playing'&&p.s<0&&p.u>0&&safe()&&
      feedPose()==='waiting'&&!el('bakeryFeed').hidden;
    until(()=>p.air,'the first unaided air');
    tap('KeyT');
    key('keydown','KeyS');
    until(()=>p.tailDone==='whip','the Whip before a failed landing');
    until(()=>p.bail>0,'the held-grab bail');
    key('keyup','KeyS');
    checks.bailEarnsNothing=p.landed===0&&feedPose()==='waiting'&&!earned('knead')&&!earned('shuffle');
    click('pauseBtn');click('retryTake');
    checks.retryApproach=safe()&&p.bails===0&&p.s<0&&feedPose()==='waiting';
    until(atRightLip,'the unaided Hand Tap approach');
    tap('KeyD');
    until(()=>!!p.pendingContact,'the Hand Tap re-entry');
    checks.tapAwaitsReentry=p.pendingContact.variant==='tap'&&p.landed===0&&feedPose()==='waiting'&&!earned('knead');
    until(()=>p.landed===1,'the Hand Tap bank');
    checks.kneadAtBank=p.lastBank?.variant==='tap'&&feedPose()==='knead'&&earned('knead')&&!earned('shuffle');
    click('pauseBtn');
    const s=p.s;
    step(10/DT);
    checks.pauseFreezesCutaway=g.state==='paused'&&p.s===s&&feedPose()==='knead';
    click('resumeBtn');
    finishRecording('Hand Tap');

    click('againBtn');
    checks.cleanReplay=g.state==='playing'&&p.landed===0&&p.bails===0&&p.lastBank===null&&feedPose()==='waiting';
    until(()=>p.air,'the replay air');
    tap('KeyT');
    until(()=>p.tailDone==='whip','a completed airborne Whip');
    checks.whipAwaitsLanding=p.air&&p.landed===0&&feedPose()==='waiting'&&!earned('shuffle');
    until(()=>p.landed===1,'the Whip landing');
    checks.shuffleAtBank=p.lastBank?.type==='air'&&feedPose()==='shuffle'&&earned('shuffle')&&earned('knead');
    finishRecording('Tail Whip');
    click('menuBtn');

    // The broadcast opens with Kick. Both bakery reactions already work on that channel.
    for(const pose of ['knead','shuffle']){
      start('tape');
      feedPose();
      const idleTint=glass.material.color.clone();
      key('keydown','Space');
      until(()=>p.s>=0,'the middle of the ramp');
      key('keyup','Space');
      if(pose==='knead'){
        until(atRightLip,'the broadcast tap approach');
        tap('KeyD');
      }else{
        until(()=>p.air,'the broadcast air');
        tap('KeyT');
      }
      until(()=>p.landed===1,'the broadcast '+pose+' bank');
      checks['broadcast'+pose]=feedPose()===pose&&el('bakeryFeed').hidden&&
        g.tapeView().layers===0&&g.tapeView().bassOpener===null;
      step(48);feedPose();
      checks['worldWindowWarms'+pose]=glass.visible&&glass.material.color.r>idleTint.r;
      step(8/DT);
      checks['worldWindowRests'+pose]=feedPose()==='waiting'&&glass.material.color.equals(idleTint)&&el('bakeryFeed').hidden;
      g.setState('menu');
    }

    // Load the built game again so its shelf must reconstruct both recordings from storage.
    document.querySelector('[data-mode=bakery]').click();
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
      checks.restoredMode=fresh.querySelector('[aria-pressed=true][data-mode]')?.dataset.mode==='bakery';
      fresh.getElementById('showTapePlan').click();
      const shelf=fresh.getElementById('bakeryShelf');
      checks.persistedShelf=fresh.getElementById('tapePlan').open&&!shelf.hidden&&
        shelf.textContent.includes('Hand Tap')&&shelf.textContent.includes('Tail Whip');
    }finally{frame.remove()}
    await Promise.all(audioChecks);
  }finally{
    g.setState('menu');
    ['knead','shuffle'].forEach((pose,i)=>{
      if(originalLabels[i]===null)localStorage.removeItem(storageKey(pose));
      else localStorage.setItem(storageKey(pose),originalLabels[i]);
    });
  }
  return JSON.stringify({checks,allPass:Object.values(checks).every(Boolean)});
})()
