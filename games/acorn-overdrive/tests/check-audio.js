(async()=>{
  const g=window.__skate, out={}, rate=24000, tick=.125;
  // Render the same eight bars sent to the live music bus, without opening any speaker.
  async function mix(layers,opener,melody) {
    const ctx=new OfflineAudioContext(1,16*rate,rate), engine=g.createRadioEngine(ctx,ctx.destination);
    for (let step=0;step<128;step++) g.playRadioStep(engine,step,step*tick,layers,opener,melody);
    return (await ctx.startRendering()).getChannelData(0);
  }
  const mixes=[];
  for (let count=0;count<=3;count++) mixes.push(await mix(count));
  function rms(a,b,start=0,end=a.length) {
    let energy=0;
    for(let i=start;i<end;i++) energy+=(a[i]-(b?b[i]:0))**2;
    return Math.sqrt(energy/(end-start));
  }
  out.stationIdent=rms(mixes[0])>.001 && rms(mixes[0],null,rate,2*rate)===0;
  out.drums=rms(mixes[1])>.03;
  out.bassAddsAudio=rms(mixes[2],mixes[1])>.025;
  out.melodyAddsAudio=rms(mixes[3],mixes[2])>.015;
  out.bothNewLayersSoundInEveryBar=Array.from({length:8},(_,bar)=>{
    const start=bar*2*rate,end=start+2*rate;
    return rms(mixes[2],mixes[1],start,end)>.025 && rms(mixes[3],mixes[2],start,end)>.015;
  }).every(Boolean);
  out.fullMixHasHeadroom=mixes[3].every(sample=>Number.isFinite(sample) && Math.abs(sample)<1);
  const tap=await mix(2,'Hand Tap'), whip=await mix(2,'Tail Whip');
  // Compare against the identical drum stem. The Tap leaves the downbeat open
  // and answers the kick on the offbeat. The Whip lands on the downbeat.
  out.tapOffbeat=rms(tap,mixes[1],0,rate/4)<.00001 && rms(tap,mixes[1],rate/4,rate/3)>.025;
  out.whipDownbeat=rms(whip,mixes[1],0,rate/8)>.025;
  out.remixesDifferInEveryBar=Array.from({length:8},(_,i)=>rms(whip,tap,i*rate*2,(i+1)*rate*2)>.025).every(Boolean);
  for (const opener of ['Hand Tap','Tail Whip']) {
    const full=await mix(3,opener);
    out[opener+'Headroom']=full.every(sample=>Number.isFinite(sample)&&Math.abs(sample)<1);
  }
  for(const bass of ['Liu Kang','Hand Tap','Tail Whip']){
    const backing=await mix(2,bass);
    const rotor=await mix(3,bass,'Tail Rotor'),grab=await mix(3,bass,'180° + Safety Grab');
    out[bass+'MelodyHeadroom']=[rotor,grab].every(m=>m.every(s=>Number.isFinite(s)&&Math.abs(s)<1));
    out[bass+'DistinctLeads']=Array.from({length:8},(_,bar)=>{
      const start=bar*2*rate;
      // After the first short note decays, the Grab is still holding its pitch.
      return rms(grab,backing,start+.11*rate,start+.125*rate)>.04&&
        rms(rotor,backing,start+.115*rate,start+.125*rate)<.001&&
        rms(rotor,grab,start,start+2*rate)>.035;
    }).every(Boolean);
  }
  const ctx=new OfflineAudioContext(1,2*rate,rate), engine=g.createRadioEngine(ctx,ctx.destination);
  for(let i=0;i<16;i++) g.playRadioStep(engine,i+128,i*tick,3);
  const loopStart=(await ctx.startRendering()).getChannelData(0);
  out.scoreLoopsAtEightBars=loopStart.every((sample,i)=>Math.abs(sample-mixes[3][i])<.0001);

  // Compare the same bar from the live score at each stage of a real timed run.
  g.setMode('session');g.start();
  const sessionCtx=new OfflineAudioContext(1,10*rate,rate);
  const sessionEngine=g.createRadioEngine(sessionCtx,sessionCtx.destination);
  const barAt=start=>{for(let i=0;i<16;i++)g.playBroadcastStep(sessionEngine,i,start+i*tick)};
  const p=g.player;
  const until=done=>{
    for(let i=0;i<2000&&!done();i++)g.physics(g.constants.DT);
    if(!done())throw Error('Timed run did not reach the expected contact');
  };
  g.keys.add('Space');barAt(0);
  until(()=>p.air);out.airborneKeepsBeat=g.broadcastLayers()===1;
  until(()=>p.landed===1);g.keys.delete('Space');barAt(2);
  g.setState('paused');const pausedLayers=g.broadcastLayers();g.physics(g.constants.DT);
  out.pausePreservesSessionMix=pausedLayers===2&&g.broadcastLayers()===pausedLayers;
  g.setState('playing');g.keys.add('Space');until(()=>p.landed===2);barAt(4);
  until(()=>p.air);g.keys.add('KeyS');until(()=>p.bail>0);barAt(6);
  out.heldGrabDropsMix=g.broadcastLayers()===1&&p.landed===2;
  const sessionSamples=(await sessionCtx.startRendering()).getChannelData(0);
  for(const [index,layer] of [1,2,3,1].entries()){
    const segment=sessionSamples.subarray(index*2*rate,(index+1)*2*rate);
    // Let the previous bar's last note ring naturally over the cut.
    out['sessionBar'+index]=rms(segment,mixes[layer],rate/4,2*rate)<.00001;
  }
  const accents=new OfflineAudioContext(1,rate,rate),voice=g.createRadioEngine(accents,accents.destination);
  g.sessionAccent(voice,0,0,false);g.sessionAccent(voice,4,.5,true);
  const reply=(await accents.startRendering()).getChannelData(0);
  out.landingAndPumpAnswer=rms(reply,null,0,.10*rate)>.015&&rms(reply,null,.3*rate,.49*rate)===0&&
    rms(reply,null,.5*rate,.6*rate)>.015&&rms(reply,null,.625*rate,.735*rate)>.015;
  g.start();out.newRunStartsWithDrums=g.broadcastLayers()===1;
  g.setMode('free');g.start();
  out.fullMixOnFreeRide=g.broadcastLayers()===3 && g.audio.limiter instanceof DynamicsCompressorNode;
  g.setState('paused');
  out.pauseDisplaysSilence=document.getElementById('soundState').textContent==='Sendepause';
  g.setState('menu');
  out.menuReturnsToIdent=g.broadcastLayers()===0;
  if(g.audio)await g.audio.ctx.suspend();
  return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
