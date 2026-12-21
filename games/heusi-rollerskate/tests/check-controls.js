(async()=>{
const g=__skate,p=g.player,C=g.constants,dt=C.DT,out={};
const reset=()=>{g.initial();g.setState('playing');g.setMode('free')};const step=n=>{for(let i=0;i<n;i++)g.physics(dt)};
const edge=(code,held=true)=>{if(held)g.keys.add(code);g.keyPress(code)};
reset();p.s=0;p.u=0;g.keys.add('ArrowUp');step(30);out.upChangesLane=p.z<-.08;out.upDoesNotPump=Math.abs(p.u)<.001;
reset();p.s=0;p.u=0;g.keys.add('ArrowRight');step(30);out.rightDoesNotChangeLane=Math.abs(p.z)<.001;
reset();p.s=0;p.u=10;g.keys.add('ShiftRight');step(120);out.shiftBrakes=p.u<1.2;
reset();p.s=C.L-.001;p.u=8;step(1);edge('KeyA');out.aFlip=p.flipTime>0;g.keys.add('KeyS');step(25);out.sGrab=p.grabDone;g.keys.delete('KeyS');
for(let i=0;i<5;i++){g.setCamera(i);out['camera'+(i+1)]=g.cameraMode===i}
const key=code=>dispatchEvent(new KeyboardEvent('keydown',{code}));g.setCamera(0);key('KeyC');out.cNoLongerCyclesCamera=g.cameraMode===0;key('KeyK');out.kCyclesCamera=g.cameraMode===1;key('KeyK');key('KeyK');key('KeyK');key('KeyK');out.kWrapsAround=g.cameraMode===0;
g.setCamera(3);out.cameraPersists=localStorage.getItem(g.PREFS.CAMERA)==='3';g.setAtmosphere('night');out.atmospherePersists=localStorage.getItem(g.PREFS.ATMOSPHERE)==='night'&&g.atmosphere==='night';g.setAtmosphere('bogus');out.atmosphereRejectsUnknown=g.atmosphere==='sunset';g.setCamera(0);localStorage.removeItem(g.PREFS.CAMERA);localStorage.removeItem(g.PREFS.ATMOSPHERE);
function approach(type,side=1,speed=4){reset();p.s=side*(C.L-.28);p.u=side*speed;const q=g.ramp(p.s);p.x=q.x;p.y=q.y;p.vz=type==='grind'?1.5:0;edge(type==='plant'?'KeyD':'ArrowDown');for(let i=0;i<80&&!p.coping&&!p.air;i++)step(1);return !!p.coping}
out.handplantCatch=approach('plant');while(p.coping&&p.coping.age<.38)step(1);out.handplantWindow=g.plantReleaseReady(p.coping);const plantEntry=p.coping.entrySpeed;g.keys.delete('KeyD');g.releaseControl('KeyD');out.invertNamed=p.pendingContact?.name==='Invert';out.plantKeepsMomentum=Math.abs(p.u)>=g.COPING.exitRetention.plant*plantEntry-.01;const shortPlant=p.pendingContact.points;for(let i=0;i<500&&p.pendingContact;i++)step(1);out.handplantScores=p.score>900&&!p.bail&&p.combo===1;
approach('plant');step(170);g.keys.delete('KeyD');g.releaseControl('KeyD');out.plantHoldScales=p.pendingContact.points>shortPlant+300&&p.pendingContact.points===Math.round(g.COPING.plantBase+g.COPING.plantPerSecond*Math.min(p.pendingContact.hold,g.COPING.plantHold));for(let i=0;i<500&&p.pendingContact;i++)step(1);out.plantSpecial=p.special===g.COPING.special;
// Aufgaben on coping banks, the Line task, and the variety bonus.
approach('plant');p.challengeIndex=2;step(60);g.keys.delete('KeyD');g.releaseControl('KeyD');for(let i=0;i<500&&p.pendingContact;i++)step(1);out.plantTask=p.challengeIndex===3&&p.lastBank?.type==='plant';
p.challengeIndex=7;const before=p.score;p.s=C.L-.001;p.u=8;p.x=7;p.y=4.5;step(1);g.doTrick('flip');for(let i=0;i<500&&p.air;i++)step(1);out.lineTask=p.challengeIndex===8&&!p.bail&&p.score-before>=2000;
out.bonusTaskCycles=g.challengeAt(8).bonus===true&&g.challengeAt(8).reward===1500&&g.challengeAt(13).reward===2750&&g.challengeAt(12).text===g.challengeAt(8).text;
out.grindCatch=approach('grind');step(40);g.keys.delete('ArrowDown');g.releaseControl('ArrowDown');out.grindNamed=p.pendingContact?.name==='50–50 Grind';const plainGrind=p.pendingContact.points;p.pendingContact=null;const grindEntry=p.coping?.entrySpeed;out.grindCatch=approach('grind');step(40);p.lastBank={type:'air',hasTrick:true};g.keys.delete('ArrowDown');g.releaseControl('ArrowDown');const varietyBase=p.pendingContact.points,scoreBefore=p.score;for(let i=0;i<500&&p.pendingContact;i++)step(1);out.varietyBonus=p.score-scoreBefore===Math.round(varietyBase*1*g.COPING.variety)&&Math.abs(varietyBase-plainGrind)<40;
out.grindCatch=approach('grind');step(55);out.grindCrewLine=p.spotHits===1&&p.score===g.CREW.grindReward&&p.spotLane===g.CREW.lanes[0];edge('KeyF');step(35);out.fiveO=p.coping?.fiveO&&p.coping.fiveTime>.2;g.keys.delete('ArrowDown');g.releaseControl('ArrowDown');out.fiveONamed=p.pendingContact?.name==='50–50 + 5-0';for(let i=0;i<500&&p.pendingContact;i++)step(1);out.grindScores=p.score>400&&!p.bail;
approach('plant',-1);step(7);g.keys.delete('KeyD');g.releaseControl('KeyD');out.earlyPlantBecomesTap=p.coping?.variant==='tap'&&!p.bail;step(30);out.tapReturnsWithoutBail=!p.coping&&!p.bail;
approach('plant',-1);step(310);out.latePlantBails=p.bail>0;
for(const side of [-1,1]){
 approach('plant',side);step(170);out['longPlantHold'+side]=!!p.coping&&g.plantReleaseReady(p.coping);g.keys.delete('KeyD');g.releaseControl('KeyD');for(let i=0;i<500&&p.pendingContact;i++)step(1);out['longPlantScores'+side]=p.score>900&&!p.bail;
 approach('grind',side,11);out['fastGrindCatch'+side]=p.coping?.type==='grind';const c=p.coping;out['grindEnergyBound'+side]=!!c&&c.vz*c.vz<=c.entrySpeed*c.entrySpeed+1.5*1.5;
 step(50);out['fastGrindDistance'+side]=p.coping?.distance>1.8;g.keys.delete('ArrowDown');g.releaseControl('ArrowDown');for(let i=0;i<500&&p.pendingContact;i++)step(1);out['fastGrindScores'+side]=p.score>650&&!p.bail&&p.landed===1;
}
// Approach begins 0.28 m below coping: these arrive near the 2.5 / 6.2 m/s limits.
for(const speed of [3.5,6.5]){approach('plant',1,speed);step(225);out['twoSecondHold'+speed]=!!p.coping&&g.plantReleaseReady(p.coping);}
approach('grind',1,4);step(45);const slowDistance=p.coping.distance;approach('grind',1,12.5);step(45);out.fasterCarriesFurther=p.coping?.distance>slowDistance*2;
out.excessGrindRejected=!approach('grind',1,15)&&p.air;
reset();g.render(0);const local=g.shirtPrint.position.clone();p.pump=1;g.keys.add('Space');step(30);g.render(0);out.shirtFollowsTorso=g.shirtPrint.parent===g.torso&&g.shirtPrint.position.equals(local);
reset();p.s=0;p.u=4;edge('KeyD');p.s=C.L-.002;p.u=4;step(1);out.earlyHeldNoCatch=!p.coping&&p.air;
approach('grind');p.coping.balance=.8;step(1);out.balanceBail=p.bail>0;
out.challengeTexts=g.challenges[0].text==='Lande einen Liu Kang'&&g.challenges[2].text==='Steh einen Invert'&&g.challenges[6].text==='Lande einen Backflip';
// The HUD is refreshed by the frame loop while playing, so wait two frames before reading the Special label.
reset();p.s=0;p.u=0;p.special=100;step(1);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));out.specialLabel=document.getElementById('specialLabel').textContent==='E : BACKFLIP';
approach('plant');g.setState('paused');const snap=JSON.stringify(p);step(120);out.pauseFreezesContact=snap===JSON.stringify(p);

// Stage approaches close to the lip, then use the actual inputs, contacts and landings.
const tape=g.tapeView;
const release=code=>{g.keys.delete(code);g.releaseControl(code)};
const until=(done,max=1000)=>{for(let i=0;i<max&&!done();i++)step(1)};
function tapeApproach(side,speed,offset=.001){
 g.keys.clear();const s=side*(C.L-offset),q=g.ramp(s);
 Object.assign(p,{s,x:q.x,y:q.y,u:side*speed,facing:side,z:-2,vz:0});
}
function tapeAir(side,action){
 tapeApproach(side,9);step(1);action();until(()=>!p.air);
}
function tapeGrab(withKick=false){
 edge('KeyS');if(withKick)edge('KeyA');step(25);release('KeyS');release('KeyA');
}
function tapeTap(side){
 tapeApproach(side,4,.28);edge('KeyD');release('KeyD');until(()=>!!p.pendingContact||!!p.bail);
}
function tapeGrind(ticks,fiveO=false){
 tapeApproach(-1,8,.28);p.vz=1.5;edge('ArrowDown');until(()=>!!p.coping||p.air);
 if(fiveO){edge('KeyF');release('KeyF')}
 step(ticks);release('ArrowDown');until(()=>!p.pendingContact);
}
function tapeStag(){edge('KeyF');edge('KeyA');step(30);release('KeyF');release('KeyA')}

document.querySelector('[data-mode="tape"]').click();
document.getElementById('startBtn').click();
out.tapeModeStarts=g.state==='playing'&&tape().cut===1&&tape().total===4&&tape().time===60&&tape().take===1;
g.setState('paused');step(120);out.tapePauseStopsClock=tape().time===60;
g.setState('playing');
tapeAir(1,()=>edge('KeyA'));out.tapeDisallowsOutOfOrder=tape().step===1&&p.landed===1&&p.challengeIndex===0;
tapeAir(-1,()=>tapeGrab(true));out.tapeConsumesOneStepPerAir=tape().step===2&&tape().cut===1;
tapeAir(1,()=>edge('KeyA'));out.tapeFirstClip=tape().cut===2&&tape().clips.join()==='Auftakt'&&tape().step===1;
tapeTap(-1);out.tapeNeedsSafeReentry=p.pendingContact?.variant==='tap'&&tape().step===1;
until(()=>!p.pendingContact);out.tapeBanksHandTap=tape().step===2;
g.setState('paused');document.getElementById('retryTake').click();
out.tapeRestartFromPause=g.state==='playing'&&tape().cut===2&&tape().step===1&&tape().take===2&&tape().time===75&&tape().clips.join()==='Auftakt';
tapeTap(-1);until(()=>!p.pendingContact);

tapeAir(1,()=>edge('KeyS'));
out.tapeBailFailsCurrentCut=tape().status==='retry'&&tape().cut===2&&p.bail>0&&g.state==='playing';
until(()=>g.state==='results',2400);
out.tapeWaitsForKneeRecovery=g.state==='results'&&p.bail===0&&tape().reason.includes('Grab');
document.getElementById('againBtn').click();
out.tapeRetryPreservesCompletedCuts=g.state==='playing'&&tape().cut===2&&tape().step===1&&tape().take===3&&tape().clips.join()==='Auftakt';
p.s=0;p.u=0;step(120*75-55);
tapeTap(-1);until(()=>tape().status==='retry');
out.tapeExpiryWaitsForReentry=g.state==='playing'&&!!p.pendingContact&&tape().time===0;
until(()=>g.state==='results');
out.tapeExpiry=g.state==='results'&&tape().status==='retry'&&tape().step===1&&tape().reason.includes('Zeit')&&tape().clips.length===1;
document.getElementById('againBtn').click();
tapeTap(-1);until(()=>!p.pendingContact);
tapeGrind(30);out.tapeMinimumGrindDistance=tape().cut===2&&tape().step===2&&!p.bail;
tapeGrind(50);out.tapeSecondClip=tape().cut===3&&tape().clips.length===2;

tapeTap(1);until(()=>!p.pendingContact);out.tapeHandTapIsNotInvert=tape().step===1;
tapeApproach(1,4,.28);edge('KeyD');until(()=>g.plantReleaseReady(p.coping));release('KeyD');until(()=>!p.pendingContact);
out.tapeBanksInvert=tape().step===2;
tapeAir(1,tapeStag);out.tapeNeedsOppositeWall=tape().cut===3&&tape().step===2&&p.airPoseDone.includes('stag');
tapeAir(-1,tapeStag);out.tapeThirdClip=tape().cut===4&&tape().clips.length===3;

tapeAir(1,tapeGrab);out.tapeNeedsGrabAndSpin=tape().step===1;
tapeAir(-1,()=>{edge('ArrowRight');tapeGrab();release('ArrowRight')});out.tapeBanksSpinGrab=tape().step===2;
tapeGrind(40,true);out.tapeMinimumFiveO=tape().step===2&&!p.bail;
tapeGrind(82,true);out.tapeBanksFiveO=tape().step===3&&p.special===100;
tapeAir(1,()=>edge('KeyE'));step(1);
out.tapeCompletes=g.state==='results'&&tape().status==='complete'&&tape().clips.join()==='Auftakt,An der Kante,Seitenwechsel,Abspann'&&tape().takes===7;
out.tapeExcludedFromHall=g.hallOfFame.token===null&&g.hallOfFame.pending===null&&document.getElementById('hallEntry').hidden;
document.getElementById('againBtn').click();
out.tapeCompleteRestartsAll=g.state==='playing'&&tape().cut===1&&tape().clips.length===0&&tape().takes===1;
g.setState('paused');document.getElementById('quitBtn').click();
out.tapeQuit=g.state==='results'&&tape().status==='quit';
g.setMode('session');
g.setState('menu');g.setCamera(0);if(g.audio)g.audio.ctx.suspend();return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
