// Run through agent-browser eval --stdin on the local ?test=1 game.
(()=>{
 const g=__skate,p=g.player,dt=g.constants.DT,runs=[];
 const begin=(side,v,lateral=0)=>{g.initial();g.setState('playing');g.setMode('free');p.s=side*g.constants.L;p.x=side*7;p.y=4.5;p.air=true;p.vy=-v;p.vz=lateral;g.bail('Test')};
 let minimumPadClearance=Infinity;
 for(const side of [-1,1])for(const speed of [0,3,8,14,16]){
  begin(side,speed,speed===8?2:0);let steps=0,maxSurfaceError=0;
  while(p.bail&&steps<2400){g.physics(dt);maxSurfaceError=Math.max(maxSurfaceError,Math.abs(p.y-g.ramp(p.s).y));if(steps%12===0&&p.bailPhase==='slide'){g.render(0);g.kneeSlider.updateMatrixWorld(true);g.kneeSlider.traverse(m=>{if(m.name!=='knee-cap')return;const a=m.geometry.attributes.position;for(let i=0;i<a.count;i++){const v=new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);const dx=Math.max(0,Math.abs(v.x)-3);const surface=dx>0?4-Math.sqrt(Math.max(0,16-dx*dx)):0;minimumPadClearance=Math.min(minimumPadClearance,v.y-surface)}})}steps++}
  runs.push({side,speed,recovered:p.bail===0,seconds:steps*dt,stopX:p.x,surfaceError:maxSurfaceError});
 }
 begin(-1,8);for(let i=0;i<40;i++)g.physics(dt);g.setState('paused');const snap=JSON.stringify(p);for(let i=0;i<30;i++){g.physics(dt);g.render(0)}const pauseFreezes=JSON.stringify(p)===snap;
 begin(1,8);g.setMode('session');p.time=.01;let outroDuringBail=false;for(let i=0;i<3600&&g.state!=='results';i++){g.physics(dt);if(p.outro&&p.bail>0)outroDuringBail=true}const timeoutWaitsForRecovery=g.state==='results'&&p.bail===0&&!outroDuringBail&&p.outro?.phase==='done'&&Math.abs(p.s)<=g.constants.FLAT;
 const ok=runs.every(r=>r.recovered&&Math.abs(r.stopX)<1&&r.surfaceError<1e-8)&&minimumPadClearance>=-.001&&pauseFreezes&&timeoutWaitsForRecovery;
 g.setState('menu');if(g.audio)g.audio.ctx.suspend();return JSON.stringify({ok,runs,minimumPadClearance,pauseFreezes,timeoutWaitsForRecovery});
})()
