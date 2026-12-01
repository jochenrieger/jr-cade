(()=>{
 const g=__skate,p=g.player,{DT,L}=g.constants,out={};
 const step=n=>{for(let i=0;i<n;i++)g.physics(DT)};
 const until=(done,max=400)=>{for(let i=0;i<max&&!done();i++)step(1);if(!done())throw Error('Tail trick scenario timed out')};
 const key=(type,code,repeat=false)=>dispatchEvent(new KeyboardEvent(type,{code,repeat}));
 const tap=code=>{key('keydown',code);key('keyup',code)};
 const launch=side=>{Object.assign(p,{s:side*L,u:side*8,facing:side,z:-2,vz:0});g.beginAir()};
 const reset=()=>{g.initial();g.setMode('free');g.setState('playing')};
 const finishAir=()=>until(()=>!p.air);
 const text=id=>document.getElementById(id).textContent;

 function nearLip(distance){
  reset();
  const s=L-distance,q=g.ramp(s);
  Object.assign(p,{s,x:q.x,y:q.y,u:8,facing:1});
 }
 nearLip(.64);
 key('keydown','ArrowLeft');tap('KeyT');key('keyup','ArrowLeft');
 g.updateHUD();
 out.earlyPressWaitsForTakeoff=!!p.tailRequest&&!p.air&&!p.tailTrick&&p.score===0&&text('copingHint').includes('TAIL ROTOR');
 until(()=>p.air);
 out.takeoffRemembersReleasedDirection=p.tailTrick?.kind==='rotor'&&p.tailTrick.direction===-1&&!p.tailRequest;
 nearLip(.64);tap('KeyT');until(()=>p.air);
 out.preLipWhipStartsAtTakeoff=p.tailTrick?.kind==='whip'&&p.flight===0;
 nearLip(1.4);tap('KeyT');until(()=>p.air);
 out.earlierTapNeedsFreshPress=!p.tailTrick&&!p.tailRequest;
 nearLip(.64);tap('KeyT');g.setState('paused');g.setState('playing');until(()=>p.air);
 out.pauseClearsBufferedTap=!p.tailTrick&&!p.tailRequest;
 nearLip(.64);tap('KeyT');p.u=0;step(20);launch(1);
 out.missedLaunchExpires=!p.tailTrick&&!p.tailRequest;

 reset();key('keydown','KeyT');launch(1);step(20);key('keydown','KeyT',true);
 out.groundHoldDoesNotCarryIntoAir=!p.tailTrick&&!p.tailDone;key('keyup','KeyT');
 tap('KeyT');step(24);
 g.updateHUD();
 out.whipPhase=p.tailTrick?.kind==='whip'&&Math.abs(p.tailTrick.phase-.5)<1e-8
  &&p.base===100&&p.score===0&&text('trickName').includes('Tail Whip…')&&text('landing').includes('TRICK LÄUFT');
 const active=p.tailTrick;tap('KeyT');
 out.secondTapCannotRestart=p.tailTrick===active;
 g.setState('paused');const frozen=JSON.stringify(p);tap('KeyT');step(100);g.render(0);
 out.pauseFreezesTail=JSON.stringify(p)===frozen;
 g.setState('playing');step(24);tap('KeyT');key('keydown','ArrowRight');tap('KeyT');key('keyup','ArrowRight');
 out.whipPendingOnce=p.base===380&&p.score===0&&!p.tailTrick&&p.tailDone==='whip'&&p.tricks.join()==='Tail Whip';
 finishAir();
 const firstWhip=p.score;
 out.whipBank=p.landed===1&&p.combo===1&&!p.bail&&!g.isFakie()&&p.stale['Tail Whip']===1
  &&firstWhip===380+Math.floor(p.apex*85);
 launch(-1);tap('KeyT');finishAir();
 out.secondAirUsesNormalComboAndRepeat=p.combo===2&&p.stale['Tail Whip']===2
  &&p.score-firstWhip===Math.round((380+Math.floor(p.apex*85))*2*.73);

 for(const side of [-1,1]){
  reset();launch(side);
  const arrow=side<0?'ArrowLeft':'ArrowRight';
  key('keydown',arrow);
  if(side<0)step(15); // Add the rotor to a half turn already in progress.
  tap('KeyT');key('keyup',arrow);key('keydown','KeyS');step(26);key('keyup','KeyS');
  out['rotorDirection'+side]=p.tailTrick?.kind==='rotor'&&p.tailTrick.direction===side;
  step(42);g.updateHUD();
  out['rotorCompletes'+side]=p.tailDone==='rotor'&&!p.tailTrick&&p.spinTotal===180&&p.score===0
   &&text('trickName').includes('Tail Rotor')&&text('landing').includes('BEREIT');
  finishAir();
  out['rotorGrabBank'+side]=p.landed===1&&p.combo===1&&!p.bail&&g.isFakie()
   &&p.stale['180° + Safety Grab + Tail Rotor']===1&&p.score===Math.round(p.base+Math.floor(p.apex*85));

  reset();launch(side);key('keydown',arrow);until(()=>p.spinProgress>.90&&p.spinProgress<1);
  tap('KeyT');key('keyup',arrow);step(68);
  out['lateJoinKeepsExistingTurn'+side]=p.tailDone==='rotor'&&p.spinTotal===180&&Math.abs(p.spin-side*Math.PI)<1e-7;
  reset();launch(side);until(()=>g.remainingAir()<.15);
  if(side<0)key('keydown',arrow);
  tap('KeyT');key('keyup',arrow);finishAir();g.updateHUD();
  out['unfinishedTailBails'+side]=p.bails===1&&p.combo===0&&p.score===0&&!p.tailTrick
   &&text('trickSub').includes(side<0?'Tail Rotor':'Tail Whip');
 }
 reset();launch(1);tap('KeyT');step(60);key('keydown','KeyS');finishAir();
 out.completedWhipLostOnOtherFault=p.score===0&&!p.lastBank&&p.bails===1;

 function cushionRun(side,move,seconds,holdGrab=false){
  reset();launch(side);
  if(move==='rotor')key('keydown','ArrowRight');
  if(move)tap('KeyT');
  if(move==='rotor')key('keyup','ArrowRight');
  until(()=>p.vy<0&&g.remainingAir()<=seconds);
  const cue=g.rideTiming(),time=g.remainingAir();
  tap('Space');g.updateHUD();
  const braced=text('timingAction')==='Schwanz in Position'&&!document.getElementById('timingCue').hidden;
  if(holdGrab)key('keydown','KeyS');
  finishAir();g.updateHUD();
  if(holdGrab)key('keyup','KeyS');
  return {cue,time,braced,hit:text('timingAction')==='Mit Schwanz abgefedert',flow:p.landingFlow,
   retention:Math.abs(p.u/p.vy),apex:p.apex,score:p.score,bail:p.bails};
 }
 for(const side of [-1,1]){
  const plain=cushionRun(side,null,.28),whip=cushionRun(side,'whip',.28),rotor=cushionRun(side,'rotor',.28);
  out['earlyCushionOnlyAfterWhip'+side]=plain.time===whip.time&&plain.apex===whip.apex&&
   plain.cue.phase==='approach'&&rotor.cue.phase==='approach'&&!plain.flow&&!rotor.flow&&
   whip.cue.phase==='ready'&&whip.cue.quality===0&&whip.braced&&whip.hit&&whip.flow===side&&
   Math.abs(whip.retention-g.RIDE.landSoftMin)<1e-9&&Math.abs(plain.retention-g.RIDE.landRetention)<1e-9;
  const center=cushionRun(side,null,.155),whipCenter=cushionRun(side,'whip',.155);
  const tooEarly=cushionRun(side,'whip',.31),tooLate=cushionRun(side,'whip',.045);
  out['whipPreservesTimingAndScore'+side]=center.cue.quality===whipCenter.cue.quality&&center.retention===whipCenter.retention&&
   !tooEarly.flow&&!tooLate.flow&&!tooEarly.braced&&!tooLate.braced&&whip.score===tooEarly.score&&whip.score===whipCenter.score;
  const unsafe=cushionRun(side,'whip',.28,true);
  out['whipBraceStillRequiresSafeContact'+side]=unsafe.braced&&unsafe.bail===1&&!unsafe.flow&&unsafe.score===0&&!unsafe.hit;
 }
 reset();launch(1);key('keydown','ArrowRight');until(()=>p.spinTotal===180);
 tap('KeyT');key('keyup','ArrowRight');step(68);
 out.cooldownRotorActuallyTurns=p.tailDone==='rotor'&&p.spinTotal===360;
 reset();launch(1);p.special=100;tap('KeyE');key('keydown','ArrowRight');tap('KeyT');key('keyup','ArrowRight');
 out.backflipRejectsRotor=p.specialTime>0&&!p.tailTrick&&!p.tailDone;

 // Ride the same line from the ordinary drop-in twice. Only the rescue tap differs.
 function driftingGrind(lean,fiveO,rescue){
  reset();
  const lane=lean<0?'ArrowUp':'ArrowDown',arrow=lean<0?'ArrowLeft':'ArrowRight';
  key('keydown','Space');
  until(()=>p.u*p.s>0&&(L-Math.abs(p.s))/Math.abs(p.u)<.18);
  key('keydown',lane);
  until(()=>p.coping?.type==='grind');
  key('keyup','Space');
  const c=p.coping;
  tap('KeyT');
  if(c.counterweightAt!==null)throw Error('Centered press spent the counterweight');
  if(fiveO)tap('KeyF');
  key('keydown',arrow);
  until(()=>Math.abs(c.balance)>(fiveO?.32:.46));
  key('keyup',arrow);
  const tilt=c.balance,speed=c.balanceV,score=p.score;
  if(rescue){
   tap('KeyT');
   const velocity=c.balanceV,at=c.counterweightAt;
   tap('KeyT');key('keydown','KeyT',true);
   if(c.counterweightAt!==at||c.balanceV!==velocity||c.balance!==tilt||
      c.counterweightDirection!==-lean||velocity*lean>=0||p.score!==score)
    throw Error('Counterweight must apply a single inward impulse');
  }
  step(30);
  if(!rescue)return {tilt,speed,bailed:p.bails===1};
  const recovered=p.coping===c&&Math.abs(c.balance)<Math.abs(tilt);
  key('keyup',lane);
  const pending=p.pendingContact?.type==='grind'&&p.score===score;
  until(()=>!p.pendingContact);
  return {tilt,speed,recovered,banked:pending&&p.bails===0&&p.lastBank?.type==='grind'&&p.score>score};
 }
 for(const lean of [-1,1])for(const fiveO of [false,true]){
  const plain=driftingGrind(lean,fiveO,false),saved=driftingGrind(lean,fiveO,true);
  out['counterweightSavesGrind'+lean+'FiveO'+fiveO]=plain.tilt===saved.tilt&&plain.speed===saved.speed&&plain.bailed&&saved.recovered&&saved.banked;
 }

 // Skate both goals from the timed drop-in, using the ordinary input handlers.
 g.setMode('session');g.start();key('keydown','Space');
 until(()=>p.air);tap('KeyT');until(()=>p.tailDone==='whip');
 out.sessionWhipAwaitsContact=p.challengeIndex===0;
 finishAir();g.updateHUD();
 out.sessionWhipOpensPair=p.challengeIndex===1&&text('challenge').includes('Tail Rotor + Safety Grab');
 until(()=>p.air);key('keydown','ArrowLeft');tap('KeyT');key('keyup','ArrowLeft');
 key('keydown','KeyS');until(()=>p.grabDone);key('keyup','KeyS');until(()=>p.tailDone==='rotor');
 out.sessionPairAwaitsContact=p.challengeIndex===1;
 finishAir();key('keyup','Space');g.updateHUD();
 out.twoWallTailChallenge=p.challengeIndex===2&&p.bails===0&&text('challenge').includes('Liu Kang')&&text('trickSub').includes('Aufgabe +1000');
 g.finish();
 out.sessionResultCountsTailGoals=text('resultNote').includes('2 / 10');

 g.start();launch(1);key('keydown','ArrowLeft');tap('KeyT');key('keyup','ArrowLeft');
 key('keydown','KeyS');step(25);key('keyup','KeyS');finishAir();
 out.pairCannotSkipWhip=p.challengeIndex===0;
 launch(-1);tap('KeyT');finishAir();
 launch(1);key('keydown','ArrowRight');tap('KeyT');key('keyup','ArrowRight');finishAir();
 launch(-1);key('keydown','KeyS');step(25);key('keyup','KeyS');finishAir();
 out.separateAirsCannotLink=p.challengeIndex===1;
 launch(1);key('keydown','ArrowRight');tap('KeyT');key('keyup','ArrowRight');key('keydown','KeyS');
 finishAir();key('keyup','KeyS');
 out.failedPairCanRetry=p.bails===1&&p.challengeIndex===1;

 g.setMode('tape');g.start();launch(1);tap('KeyT');finishAir();
 out.whipAloneKeepsRadioGoal=p.landed===1&&g.broadcastLayers()===0;
 launch(-1);key('keydown','ArrowLeft');tap('KeyT');key('keyup','ArrowLeft');key('keydown','KeyS');step(30);key('keyup','KeyS');finishAir();
 out.rotorWithGrabOpensKick=g.broadcastLayers()===1&&g.tapeView().cut===2;
 launch(1);tap('KeyT');step(12);g.setState('paused');g.retryTapeCut();
 out.retryClearsUnlandedTail=g.state==='playing'&&!p.tailTrick&&!p.tailDone&&p.score===0&&g.broadcastLayers()===1;

 reset();g.setMode('session');launch(1);tap('KeyT');p.time=DT;step(4);
 out.timerWaitsForAir=p.ending&&!p.outro&&p.tailTrick?.phase>0;
 finishAir();const score=p.score;tap('KeyT');
 out.lastAirBanksBeforeFinale=score>0&&p.landed===1&&!!p.outro&&!p.tailTrick;
 const button=document.querySelector('#touch [data-key="KeyT"]');
 out.touchControlNamed=button?.querySelector('span').textContent==='TAIL'&&button.getAttribute('aria-label').includes('Tail Rotor');
 g.setState('menu');return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
