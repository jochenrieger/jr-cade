(()=>{
 const g=__skate,p=g.player,C=g.constants,dt=C.DT,out={};
 const step=n=>{for(let i=0;i<n;i++)g.physics(dt)};
 const reset=()=>{g.initial();g.setState('playing');g.setMode('free')};
 const place=(s,u,facing=Math.sign(u)||1)=>{Object.assign(p,{s,u,facing});const q=g.ramp(s);p.x=q.x;p.y=q.y};
 const press=code=>{g.keys.add(code);g.keyPress(code)};
 const release=code=>{g.keys.delete(code);g.releaseControl(code)};
 const until=(test,max=600)=>{for(let i=0;i<max&&!test();i++)step(1);if(!test())throw Error('State transition timed out')};
 const approach=(type,side=1,speed=4,tap=false)=>{reset();place(side*(C.L-(type==='stall'?.08:.28)),side*speed,side);const code=type==='stall'?'KeyF':'KeyD';press(code);if(tap)release(code);until(()=>!!p.coping||p.air);return p.coping};
 const launch=(side,back=false)=>{reset();place(side*C.L,side*8,back?-side:side);g.beginAir()};
 const atHeight=y=>C.FLAT+C.R*Math.acos(1-y/C.R);
 const freshSpace=()=>dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}));
 const releaseSpace=()=>dispatchEvent(new KeyboardEvent('keyup',{code:'Space'}));
 const timingCenter=kind=>{const t=g.rideTiming();return t?.kind===kind&&t.phase==='ready'&&t.progress>=(t.windowStart+t.windowEnd)/2};
 for(const side of [-1,1]){
  const descent=(speed=6)=>{reset();place(side*atHeight(3.55),-side*speed);p.z=2;p.vz=.3};
  const crossFlat=()=>until(()=>Math.abs(p.s)<C.FLAT);
  descent();crossFlat();const coast=Math.abs(p.u);
  descent();freshSpace();crossFlat();const held=Math.abs(p.u);
  out['heldSpaceBuildsSpeedWithoutTimedHit'+side]=held>coast&&!p.ridePump;

  descent();until(()=>timingCenter('pump'));const approach=JSON.stringify(p),timing=g.rideTiming();
  g.updateHUD();g.render(0);
  out['timingReadoutPure'+side]=JSON.stringify(p)===approach&&timing.phase==='ready'&&timing.quality>0;
  freshSpace();releaseSpace();g.setState('paused');const queued=JSON.stringify(p);step(120);
  out['pausedPumpFrozen'+side]=queued===JSON.stringify(p);g.setState('playing');step(1);
  const beforeRepeat=Math.abs(p.u);const latched=p.ridePump;
  for(let i=0;i<12;i++){freshSpace();dispatchEvent(new KeyboardEvent('keydown',{code:'Space',repeat:true}));releaseSpace()}
  out['pumpConsumedOnce'+side]=p.ridePump===latched&&latched.applied&&Math.abs(p.u)===beforeRepeat&&g.rideTiming()?.phase==='hit';
  crossFlat();out['timedPumpCarriesSpeed'+side]=Math.abs(p.u)>coast+.5&&p.vz>0&&p.score===0&&p.special===0;

  descent();until(()=>g.rideTiming()?.phase==='approach');freshSpace();releaseSpace();const miss=p.ridePump;
  until(()=>g.ramp(p.s).y<1);freshSpace();releaseSpace();crossFlat();
  out['earlyTapCannotMashIntoWindow'+side]=p.ridePump===miss&&!miss.applied&&Math.abs(Math.abs(p.u)-coast)<1e-9;
  descent();until(()=>g.ramp(p.s).y<g.RIDE.pumpClose);freshSpace();releaseSpace();crossFlat();
  out['latePumpKeepsOrdinarySpeed'+side]=!p.ridePump.applied&&Math.abs(Math.abs(p.u)-coast)<1e-9;
  // Same drop-in, no trick or landing-cushion input. Change only the pump gesture.
  const crossing=(style,pressHeight,releaseHeight)=>{
   reset();place(side*(C.L-.015),-side*.4,-side);
   if(style==='hold')freshSpace();
   else{
    until(()=>g.ramp(p.s).y<=pressHeight);freshSpace();
    until(()=>Math.abs(p.s)<C.FLAT);
    const cue=g.rideTiming();g.updateHUD();
    if(cue?.kind!=='release'||!document.getElementById('timingAction').textContent.includes('hold'))throw Error('Flat hold cue missing');
    if(style==='interrupted'){releaseSpace();freshSpace()}
    until(()=>p.s*side<0&&g.ramp(p.s).y>=releaseHeight);
    if(style==='stroke'&&g.rideTiming()?.phase!=='ready')throw Error('Release window missing');
    const speed=p.u;
    releaseSpace();
    if(style!=='interrupted'&&p.u!==speed)throw Error('Input applied speed outside simulation');
    if(style==='mash'){
     freshSpace();releaseSpace();step(1);freshSpace();releaseSpace();
    }
   }
   until(()=>p.air);
   const v=p.takeoffV;releaseSpace();return v;
  };
  const auto=crossing('hold');
  const stroke=crossing('stroke',1.35,1.35),interrupted=crossing('interrupted',1.35,1.35);
  out['fullStrokeBeatsHoldAndRetap'+side]=stroke>auto+.6&&stroke>interrupted+.5;
  out['strokeForgivesBothEdges'+side]=crossing('stroke',2.5,.3)>auto&&crossing('stroke',.18,2.85)>auto;
  const crest=crossing('stroke',3.2,3.6);
  out['earlyHoldAndSingleCrestPop'+side]=crest>auto&&crest===crossing('mash',3.2,3.6);
  descent();until(()=>timingCenter('pump'));freshSpace();crossFlat();
  g.setState('paused');g.setState('playing');freshSpace();
  until(()=>p.s*side<0&&g.ramp(p.s).y>=.5);releaseSpace();step(1);
  out['pauseBreaksUnfinishedStroke'+side]=!p.ridePump?.applied;
  descent(14);until(()=>timingCenter('pump'));freshSpace();releaseSpace();step(1);
  out['timedPumpHasBoundedHeadroom'+side]=Math.abs(p.u)>g.RIDE.groundMax&&Math.abs(p.u)<=g.RIDE.groundMax+g.RIDE.pumpHeadroom;
  reset();place(side*atHeight(3.7),side*5);
  for(let i=0;i<12;i++){freshSpace();releaseSpace()}
  out['lipPopConsumedOncePerAscent'+side]=Math.abs(Math.abs(p.u)-6.3)<1e-9&&p.popCharged;

  const finishLine=soft=>{launch(side);until(()=>timingCenter('landing'));
   if(soft){freshSpace();releaseSpace()}
   until(()=>!p.air);const landedSpeed=Math.abs(p.u),score=p.score,retention=landedSpeed/Math.abs(p.vy),safely=p.landed===1&&!p.bail;
   until(()=>timingCenter('pump'));const linked=g.rideTiming().linked,before=Math.abs(p.u);
   freshSpace();releaseSpace();step(1);const impulse=Math.abs(p.u)-before;
   until(()=>p.air);return {landedSpeed,score,retention,safely,linked,impulse,nextWall:p.side,takeoff:p.takeoffV};
  };
  const plain=finishLine(false),soft=finishLine(true);
  out['softLandingKeepsMomentum'+side]=plain.safely&&soft.safely&&Math.abs(plain.retention-g.RIDE.landRetention)<1e-9&&soft.retention>=g.RIDE.landSoftMin&&soft.landedSpeed>plain.landedSpeed&&soft.score===plain.score;
  out['landingLinksNextWall'+side]=!plain.linked&&soft.linked&&soft.impulse>plain.impulse+.24&&soft.nextWall===-side&&soft.takeoff>plain.takeoff+.3;

  launch(side);until(()=>timingCenter('landing'));freshSpace();
  until(()=>!p.air);const carried=p.ridePump?.fromLanding&&p.ridePump.strokeHeld;
  until(()=>p.s*side<0&&g.ramp(p.s).y>=1.35);
  const rising=g.rideTiming();releaseSpace();step(1);
  out['oneHoldLinksCushionToOppositeRise'+side]=carried&&rising.kind==='release'&&rising.phase==='ready'&&
   rising.linked&&p.ridePump.applied&&g.rideTiming()?.phase==='hit'&&g.rideTiming().linked;

  launch(side);freshSpace();until(()=>timingCenter('landing'));
  dispatchEvent(new KeyboardEvent('keydown',{code:'Space',repeat:true}));freshSpace();until(()=>!p.air);
  out['heldSpaceDoesNotAbsorb'+side]=p.landed===1&&!p.landingFlow&&Math.abs(Math.abs(p.u/p.vy)-g.RIDE.landRetention)<1e-9;
  launch(side);until(()=>timingCenter('landing'));freshSpace();releaseSpace();press('KeyF');until(()=>!p.air);
  out['absorptionCannotRescueUnsafeTrick'+side]=p.bail>0&&p.score===0&&!p.landingFlow&&!g.rideTiming();
 }
 launch(1);until(()=>timingCenter('landing'));freshSpace();releaseSpace();g.setMode('session');p.time=.001;until(()=>!!p.outro);
 out.outroDiscardsRideTiming=p.landed===1&&!p.landingFlow&&!p.ridePump&&!g.rideTiming();
 for(const side of [-1,1]){
  reset();place(0,side*4,-side);p.combo=4;p.special=30;const score=p.score;press(side<0?'ArrowLeft':'ArrowRight');out['hopStarts'+side]=!!p.hop;
  step(20);out['hopNotPremature'+side]=p.facing===-side;step(23);out['hopTurnsAndKeepsLine'+side]=!p.hop&&p.facing===side&&p.u*side>3.9&&Math.abs(p.z)<.001;
  out['hopNoRewards'+side]=p.score===score&&p.combo===4&&p.special===30&&p.landed===0;
  for(let i=0;i<10;i++)dispatchEvent(new KeyboardEvent('keydown',{code:side<0?'ArrowLeft':'ArrowRight',repeat:true}));step(15);out['heldArrowDoesNotHopAgain'+side]=!p.hop&&p.facing===side;
  reset();place(side*(C.FLAT+2),-side*2,side);until(()=>Math.abs(p.s)<C.FLAT);out['rollbackIsFakie'+side]=g.isFakie()&&p.facing===side;
  launch(side);const forwardV=p.vy;until(()=>!p.air);const forwardHeight=p.apex;out['plainAirPreservesForward'+side]=!g.isFakie()&&p.facing===-side;
  launch(side,true);out['fakieTakeoff'+side]=Math.abs(p.vy/forwardV-.85)<1e-9;until(()=>!p.air);out['fakieHeight'+side]=Math.abs(p.apex/forwardHeight-.7225)<.005&&g.isFakie();
  launch(side);g.doTrick('spin',side);until(()=>!p.air);out['odd180LandsFakieWithoutRender'+side]=g.isFakie()&&p.facing===side&&!p.bail;
  launch(side,true);g.doTrick('spin',side);until(()=>!p.air);out['fakie180LandsForward'+side]=!g.isFakie()&&!p.bail;
  const c=approach('plant',side,4,true);out['tapSurvivesRelease'+side]=c?.variant==='tap';p.challengeIndex=2;step(36);until(()=>!p.pendingContact&&!p.coping);out['tapBank'+side]=p.score===450&&p.special===15&&p.challengeIndex===2&&!p.bail&&!g.isFakie();
  approach('plant',side);step(46);press('KeyF');out['handstandRequiresStablePlant'+side]=p.coping?.variant==='death';until(()=>p.coping?.phase==='ready');step(40);press(side<0?'ArrowLeft':'ArrowRight');step(35);out['turnNotInstant'+side]=p.coping?.phase==='turn'&&p.coping.turn<1;until(()=>g.plantReleaseReady(p.coping));
  const pendingScore=1800+Math.min(200,Math.round(p.coping.stableHold*300));release('KeyD');out['deathPendingOnly'+side]=p.score===0&&p.pendingContact?.points===pendingScore;until(()=>!p.pendingContact);out['deathBank'+side]=p.score===pendingScore&&p.special===40&&!p.bail&&!g.isFakie();
  approach('stall',side,2.5);step(42);release('KeyF');out['stallPending'+side]=p.pendingContact?.name==='Toe-Stop Stall';until(()=>!p.pendingContact);out['stallReturnsFakie'+side]=p.score===600&&p.special===20&&g.isFakie()&&p.facing===side;
 }
 // Measure the outer face of each pad on the rendered paw against the rail crest.
 const palmPads=g.body.getObjectsByProperty('name','squirrel-paw').map(paw=>paw.getObjectByName('paw-pad'));
 const padSurface=pad=>pad.localToWorld(new THREE.Vector3(0,0,1));
 const onRail=(point,side)=>Math.hypot(point.x-side*7,point.y-(C.H+.09))<.003;
 const armAngle=name=>{
  const m=g.armPose,elbow=new THREE.Vector3(...m[name+'Elbow']);
  return new THREE.Vector3(...m[name+'Shoulder']).sub(elbow).angleTo(new THREE.Vector3(...m[name+'Hand']).sub(elbow));
 };
 const ears=g.body.getObjectsByProperty('name','squirrel-ear').flatMap(pinna=>pinna.parent.children);
 const earPoint=new THREE.Vector3();
 const earsClear=side=>ears.every(part=>{
  const vertices=part.geometry.attributes.position;
  for(let i=0;i<vertices.count;i++){
   earPoint.fromBufferAttribute(vertices,i).applyMatrix4(part.matrixWorld);
   if(Math.hypot(earPoint.x-side*7,earPoint.y-C.H-.035)<.055)return false;
  }
  return true;
 });
 for(const side of [-1,1]){
  approach('plant',side,4,true);step(24);g.render(0);
  out['tapPadOnCoping'+side]=onRail(padSurface(palmPads[0]),side);
  approach('plant',side);step(48);g.render(0);
  const grip=g.shoeR.worldToLocal(padSurface(palmPads[1]));
  out['invertPlantAndSkateGrip'+side]=onRail(padSurface(palmPads[0]),side)&&
   grip.x>.055&&grip.x<.105&&grip.y>-.065&&grip.y<.135&&Math.abs(grip.z)<.12;
  press('KeyF');until(()=>p.coping?.phase==='ready');g.render(0);
  const planted=palmPads.map(padSurface);
  out['bothPalmsOnCoping'+side]=planted.every(v=>onRail(v,side))&&Math.abs(planted[0].z-planted[1].z)>.28;
  out['handstandUsesSoftExtension'+side]=['left','right'].map(armAngle).every(angle=>angle>2.44&&angle<2.85);
  g.setState('paused');const snap=JSON.stringify(p);step(100);out['pausedHandstandFrozen'+side]=snap===JSON.stringify(p);g.setState('playing');press('ArrowRight');until(()=>g.plantReleaseReady(p.coping));release('KeyD');g.bail('Contact credit test');out['failedReentryCancelsCredit'+side]=p.score===0&&!p.pendingContact;
  approach('stall',side,2.5);step(40);const stallState=JSON.stringify(p);g.render(0);out['stopsOnCoping'+side]=[g.shoeL,g.shoeR].every(shoe=>{const v=shoe.getObjectByName('toe-stop').getWorldPosition(new THREE.Vector3());return Math.abs(v.x-side*7)<1e-7&&Math.abs(v.y-(C.H+.09))<1e-7})&&stallState===JSON.stringify(p);
 }
 for(const side of [-1,1])for(const dir of [-1,1]){
  approach('plant',side);step(48);press('KeyF');until(()=>p.coping?.phase==='ready');g.render(0);
  const starts=palmPads.map(padSurface),samples=[starts];let clear=earsClear(side);
  press(dir<0?'ArrowLeft':'ArrowRight');
  while(p.coping?.phase==='turn'){
   step(3);g.render(0);samples.push(palmPads.map(padSurface));clear=clear&&earsClear(side);
  }
  const ends=samples.at(-1),crossed=(starts[0].z-starts[1].z)*(ends[0].z-ends[1].z)<0;
  out['handWalkHasLoadedPalm'+side+','+dir]=crossed&&ends.every(v=>onRail(v,side))&&
   samples.slice(1).every((pair,k)=>pair.some((v,i)=>onRail(v,side)&&v.distanceTo(samples[k][i])<.003));
  out['bothHandsStepClear'+side+','+dir]=starts.every((v,i)=>samples.some(pair=>pair[i].y>v.y+.055))&&
   samples.every(pair=>pair[0].distanceTo(pair[1])>.09);
  out['earsClearRailDuringTurn'+side+','+dir]=clear;
  release('KeyD');g.render(0);
  out['plantExitStartsAtLastContact'+side+','+dir]=palmPads.every((pad,i)=>padSurface(pad).distanceTo(ends[i])<.004);
  while(p.poseExit&&p.poseExit.t+dt<.24)step(1);
  g.render(0);const beforeRide=palmPads.map(pad=>padSurface(pad).sub(g.skater.position));
  step(1);g.render(0);
  out['plantExitMeetsRidingArms'+side+','+dir]=!p.poseExit&&
   palmPads.every((pad,i)=>padSurface(pad).sub(g.skater.position).distanceTo(beforeRide[i])<.035);
 }
 reset();place(0,6);g.bail('Arme im Knieslide');
 const slideJersey=g.kneeSlider.getObjectByName('courier-jacket');
 const slidePaws=g.kneeSlider.getObjectsByProperty('name','squirrel-paw');
 const recoveryHands=()=>{g.render(0);return slidePaws.map(paw=>slideJersey.worldToLocal(paw.getWorldPosition(new THREE.Vector3())))};
 const braced=recoveryHands();
 until(()=>p.bailPhase==='recover'&&p.bailRecover>.92);
 const lowered=recoveryHands();
 out.slideBracesThenLowersBothArms=braced.every((hand,i)=>hand.z>lowered[i].z+.15&&hand.y>lowered[i].y+.12);
 launch(1);press('KeyF');press('KeyS');step(30);release('KeyF');step(20);out.poseModifierDoesNotBecomeGrab=!p.grabDone&&p.poseGrabSuppressed;release('KeyS');press('KeyS');step(30);out.freshGrabWorksAfterPose=p.grabDone;
 reset();place(C.FLAT+4,3);out.highHopRejected=!g.requestHop(1);reset();place(0,4);g.requestHop(1);g.setState('paused');const hopSnap=JSON.stringify(p);step(100);out.pausedHopFrozen=hopSnap===JSON.stringify(p);
 reset();place(0,4);g.requestHop(1);g.setMode('session');p.time=.01;step(20);out.timerWaitsForHop=!p.outro&&!!p.hop&&p.ending;step(25);out.timerContinuesAfterHop=!!p.outro&&!p.hop;
 approach('plant',1,4,true);p.challengeIndex=7;until(()=>!p.coping&&!p.pendingContact);place(C.L,8,1);g.beginAir();g.doTrick('flip');until(()=>!p.air);out.tapCannotCompleteInvertLine=p.challengeIndex===7&&!p.bail;
 approach('plant');press('KeyF');out.earlyHandstandRejected=p.coping?.variant==='invert';step(40);press('KeyF');until(()=>p.coping?.phase==='ready');release('KeyD');out.unturnedDeathBails=p.bail>0&&!p.pendingContact&&p.score===0;
 approach('plant');step(40);press('KeyF');step(370);out.overheldDeathBails=p.bail>0&&p.score===0;
 approach('stall',1,2.5);release('KeyF');out.earlyStallBails=p.bail>0;approach('stall',1,2.5);step(180);out.overheldStallBails=p.bail>0;
 approach('plant',1,9,true);out.fastTapRejected=p.air&&!p.coping&&p.score===0;
 for(const [style,modifier] of [['tuck',null],['stag','KeyA'],['onefoot','KeyS']]){
  launch(1);press('KeyF');if(modifier)press(modifier);step(30);out[style+'Registers']=p.airPoseDone.includes(style)&&p.base===100+g.AIR_POSES[style].points&&!p.grabDone&&!p.flipTime;
  const base=p.base;step(15);out[style+'NoHoldFarming']=p.base===base;g.updateHUD();out[style+'UnsafeHUD']=document.getElementById('landing').textContent.includes('TRICK IN PROGRESS');
  release('KeyF');step(20);out[style+'Recovers']=p.airPoseBlend===0;until(()=>!p.air);out[style+'Lands']=p.landed===1&&!p.bail&&Object.keys(p.stale).some(n=>n.includes(g.AIR_POSES[style].name));
  if(modifier)release(modifier);
  launch(1);press('KeyF');if(modifier)press(modifier);until(()=>!p.air);out[style+'HeldBails']=p.bail>0&&p.score===0;
 }
 approach('plant');const samples=[];for(let i=0;i<50;i++){g.render(0);samples.push(g.skater.position.clone());step(1)}out.plantEntryContinuous=samples.every((v,i)=>i===0||v.distanceTo(samples[i-1])<.3);
 const sim=JSON.stringify(p);for(let i=0;i<20;i++)g.render(.016);out.renderDoesNotChangeContact=sim===JSON.stringify(p);
 g.setState('menu');return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
