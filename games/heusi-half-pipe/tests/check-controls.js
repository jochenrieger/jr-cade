(()=>{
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
out.handplantCatch=approach('plant');while(p.coping&&p.coping.age<.38)step(1);out.handplantWindow=g.plantReleaseReady(p.coping);const plantEntry=p.coping.entrySpeed;g.keys.delete('KeyD');g.releaseControl('KeyD');out.plantKeepsMomentum=Math.abs(p.u)>=g.COPING.exitRetention.plant*plantEntry-.01;const shortPlant=p.pendingContact.points;for(let i=0;i<500&&p.pendingContact;i++)step(1);out.handplantScores=p.score>900&&!p.bail&&p.combo===1;
approach('plant');step(170);g.keys.delete('KeyD');g.releaseControl('KeyD');out.plantHoldScales=p.pendingContact.points>shortPlant+300&&p.pendingContact.points===Math.round(g.COPING.plantBase+g.COPING.plantPerSecond*Math.min(p.pendingContact.hold,g.COPING.plantHold));for(let i=0;i<500&&p.pendingContact;i++)step(1);out.plantSpecial=p.special===g.COPING.special;
// Aufgaben on coping banks, the Line task, and the variety bonus.
approach('plant');p.challengeIndex=2;step(60);g.keys.delete('KeyD');g.releaseControl('KeyD');for(let i=0;i<500&&p.pendingContact;i++)step(1);out.plantTask=p.challengeIndex===3&&p.lastBank?.type==='plant';
p.challengeIndex=7;const before=p.score;p.s=C.L-.001;p.u=8;p.x=7;p.y=4.5;step(1);g.doTrick('flip');for(let i=0;i<500&&p.air;i++)step(1);out.lineTask=p.challengeIndex===8&&!p.bail&&p.score-before>=2000;
out.bonusTaskCycles=g.challengeAt(8).bonus===true&&g.challengeAt(8).reward===1500&&g.challengeAt(13).reward===2750&&g.challengeAt(12).text===g.challengeAt(8).text;
out.grindCatch=approach('grind');step(40);g.keys.delete('ArrowDown');g.releaseControl('ArrowDown');const plainGrind=p.pendingContact.points;p.pendingContact=null;const grindEntry=p.coping?.entrySpeed;out.grindCatch=approach('grind');step(40);p.lastBank={type:'air',hasTrick:true};g.keys.delete('ArrowDown');g.releaseControl('ArrowDown');const varietyBase=p.pendingContact.points,scoreBefore=p.score;for(let i=0;i<500&&p.pendingContact;i++)step(1);out.varietyBonus=p.score-scoreBefore===Math.round(varietyBase*1*g.COPING.variety)&&Math.abs(varietyBase-plainGrind)<40;
out.grindCatch=approach('grind');step(55);out.grindCrewLine=p.spotHits===1&&p.score===g.CREW.grindReward&&p.spotLane===g.CREW.lanes[0];edge('KeyF');step(35);out.fiveO=p.coping?.fiveO&&p.coping.fiveTime>.2;g.keys.delete('ArrowDown');g.releaseControl('ArrowDown');for(let i=0;i<500&&p.pendingContact;i++)step(1);out.grindScores=p.score>400&&!p.bail;
approach('plant',-1);step(7);g.keys.delete('KeyD');g.releaseControl('KeyD');out.earlyPlantBails=p.bail>0;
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
approach('plant');g.setState('paused');const snap=JSON.stringify(p);step(120);out.pauseFreezesContact=snap===JSON.stringify(p);
g.setState('menu');g.setCamera(0);if(g.audio)g.audio.ctx.suspend();return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
