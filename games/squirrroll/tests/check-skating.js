(() => {
 const g=window.__skate,p=g.player,c=g.constants,checks={};
 const advance=n=>{for(let i=0;i<n;i++)g.physics(c.DT)};
 const reset=()=>{g.start();g.setMode('free')};
 reset();p.s=-c.L+.01;p.u=.2;let energy0=.5*p.u*p.u+c.G*g.ramp(p.s).y;advance(180);let energy1=.5*p.u*p.u+c.G*g.ramp(p.s).y;checks.gravityAccelerates=p.u>5;checks.frictionDissipatesEnergy=energy1<energy0&&energy1>energy0*.8;
 reset();g.keys.add('Space');let launch=null,land=null;for(let i=0;i<2000;i++){g.physics(c.DT);if(p.air&&!launch)launch={v:p.vy,y:p.y,time:i/120};if(launch&&!p.air){land={landed:p.landed,bails:p.bails,score:p.score,apex:p.apex};break}}checks.pumpLaunches=!!launch&&launch.v>3;checks.ballisticAir=!!land&&land.apex>1;checks.cleanLanding=!!land&&land.landed===1&&land.bails===0&&land.score>0;
 reset();g.keys.add('Space');while(!p.air)advance(1);const startV=p.vy,startY=p.y;advance(12);checks.gravityInAir=Math.abs(p.vy-(startV-c.G*.1))<.00001;checks.ballisticDisplacement=Math.abs((p.y-startY)-(startV*.1-.5*c.G*.1*.1))<.01;
 reset();g.keys.add('Space');while(!p.air)advance(1);g.doTrick('flip');for(let i=0;i<500&&p.air;i++)advance(1);checks.liuKangScores=p.landed===1&&p.flipCount===1&&p.score>=800&&p.challengeIndex===1;checks.liuKangNamed=Object.keys(p.stale).some(k=>k.includes('Liu Kang'));
 reset();g.keys.add('Space');while(!p.air)advance(1);g.keys.add('KeyS');advance(36);g.keys.delete('KeyS');for(let i=0;i<500&&p.air;i++)advance(1);checks.safetyGrabNamed=p.landed===1&&p.bails===0&&p.grabDone&&Object.keys(p.stale).some(k=>k.includes('Safety Grab'));
 reset();g.keys.add('Space');while(!p.air)advance(1);g.keys.add('KeyS');for(let i=0;i<500&&p.air;i++)advance(1);checks.heldGrabBails=p.bails===1&&p.score===0;
 reset();g.keys.add('Space');while(!p.air)advance(1);while(g.remainingAir()>.2)advance(1);g.doTrick('flip');while(p.air)advance(1);checks.lateFlipBails=p.bails===1;
 reset();g.keys.add('Space');advance(120);const before={s:p.s,time:p.time};g.setState('paused');advance(300);checks.pauseFreezes=p.s===before.s&&p.time===before.time;
 reset();g.setMode('session');p.time=.01;advance(3);const outroStarted=!!p.outro&&g.state==='playing'&&p.outro.phase==='approach';const frozen={score:p.score,landed:p.landed,bails:p.bails};const phases=new Set();let controlled=true;for(let i=0;i<120*20&&g.state!=='results';i++){advance(1);if(p.outro){phases.add(p.outro.phase);if(p.air){g.keyPress('KeyA');if(p.flipTime>0&&!p.outro.flipped)controlled=false}}}checks.timerFinishes=g.state==='results';checks.outroRunsBeforeResults=outroStarted&&phases.has('air')&&phases.has('rollout')&&phases.has('pose')&&p.outro?.phase==='done';checks.outroDoesNotScore=p.score===frozen.score&&p.landed===frozen.landed&&p.bails===frozen.bails;checks.outroIgnoresInput=controlled;checks.outroEndsOnFlat=Math.abs(p.s)<=c.FLAT&&p.u===0;
 reset();p.special=100;p.s=c.L-.001;p.u=8;advance(1);g.doTrick('special');while(p.air)advance(1);checks.backflipScores=p.specialDone&&p.bails===0&&p.score>1500;
 reset();p.s=0;p.u=10;g.keys.add('ShiftRight');advance(120);checks.brakeSlows=p.u<1.2;
 reset();g.keys.add('Space');for(let i=0;i<120*90;i++){if(p.air&&p.flight<.02&&g.remainingAir()>.7)g.doTrick('flip');advance(1)}checks.longRunStable=Number.isFinite(p.s)&&Number.isFinite(p.y)&&p.landed>10&&p.bails===0;const longRun={landed:p.landed,score:p.score,bails:p.bails,bestAir:p.bestAir};
 g.setState('menu');return JSON.stringify({checks,launch,land,longRun});
})()
