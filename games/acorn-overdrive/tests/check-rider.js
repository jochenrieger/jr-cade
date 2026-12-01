(()=>{
  const g=__skate, p=g.player, checks={};
  const rigs=[g.skater,g.kneeSlider];
  const named=(root,name)=>{
    const result=[];
    root.traverse(part=>{if(part.name===name)result.push(part)});
    return result;
  };
  const head=g.skater.getObjectByName('squirrel-face');
  // Cast from outside the assembled parts, using the same front faces that the camera sees.
  function surfaceAt(part,origin,direction){
    const start=part.localToWorld(new THREE.Vector3(...origin));
    const ray=new THREE.Vector3(...direction).transformDirection(part.matrixWorld);
    const hit=new THREE.Raycaster(start,ray).intersectObject(part,true)[0];
    if(!hit || hit.object.material.side!==THREE.FrontSide)return null;
    return {mesh:hit.object,point:part.worldToLocal(hit.point)};
  }
  for(const [i,rig] of rigs.entries()){
    rig.updateWorldMatrix(true,true);
    const headGroup=rig.getObjectByName('rider-head');
    checks['rearSkullSurface'+i]=[[0,.004],[.024,.012],[-.018,-.023],[.008,.037]].every(([x,y])=>{
      const hit=surfaceAt(headGroup,[x,y,-.4],[0,0,1]);
      return hit && hit.mesh.name==='squirrel-face' && hit.point.z<-.16;
    });
    checks['helmetUnderside'+i]=[-.032,.032].every(x=>{
      const hit=surfaceAt(headGroup,[x,0,-.19],[0,1,0]);
      return hit && hit.point.y>.08 && hit.point.y<.12;
    });
    checks['solidBootSoles'+i]=named(rig,'quad-skate').every(boot=>
      [-.051,.051].every(x=>{
        const hit=surfaceAt(boot,[x,-.2,.055],[0,1,0]);
        return hit && Math.abs(hit.point.y+.08)<.001;
      }));
  }
  checks.continuousRiderLighting=rigs.every(rig=>
    ['squirrel-face','squirrel-eye','squirrel-brush','vented-helmet','skate-wheel'].every(name=>{
      const part=rig.getObjectByName(name);
      return part.material.isMeshStandardMaterial && !part.material.flatShading && !part.receiveShadow;
    }));
  checks.opaqueEyeSurface=rigs.every(rig=>named(rig,'squirrel-eye').every(eye=>
    eye.geometry.type==='SphereGeometry' && !eye.material.transparent &&
    eye.material.alphaTest===0 && eye.material.side===THREE.FrontSide));
  checks.filteredRiderArtwork=rigs.every(rig=>
    ['squirrel-eye','squirrel-brush','vented-helmet'].every(name=>{
      const map=rig.getObjectByName(name).material.map;
      return map && map.generateMipmaps && map.magFilter===THREE.LinearFilter &&
        map.minFilter===THREE.LinearMipmapLinearFilter;
    }));
  checks.sameSquirrelAndKit=['squirrel-face','squirrel-nose','squirrel-ruff','squirrel-brush','vented-helmet','station-radio'].every(name=>{
    const [riding,recovery]=rigs.map(rig=>rig.getObjectByName(name));
    return riding && recovery && riding.geometry===recovery.geometry && riding.material===recovery.material;
  });
  checks.pairedLandmarks=['squirrel-ear','squirrel-eye','squirrel-muzzle','squirrel-paw'].every(name=>{
    const [riding,recovery]=rigs.map(rig=>named(rig,name));
    return riding.length===2 && recovery.length===2 && riding.every((part,i)=>part.geometry===recovery[i].geometry);
  });
  checks.curledBrush=rigs.every(rig=>{
    const brush=rig.getObjectByName('squirrel-brush');
    brush.geometry.computeBoundingBox();
    const bounds=brush.geometry.boundingBox,curve=brush.geometry.parameters.path;
    const root=curve.getPointAt(0),broad=curve.getPointAt(.62),tip=curve.getPointAt(1);
    return bounds.max.y>.86 && bounds.min.z<-.6 && root.length()<.001 &&
      tip.y>root.y+.7 && tip.z>broad.z+.2 && brush.parent.name==='squirrel-tail';
  });
  // Axles run across the boot. The round rolling section is concentric with the axle in the vertical/fore-aft plane.
  const transverse=new THREE.Vector3(1,0,0);
  function wheelFitsAxle(wheel,axle){
    const axis=new THREE.Vector3(0,1,0).applyQuaternion(wheel.quaternion);
    const axleAxis=new THREE.Vector3(0,1,0).applyQuaternion(axle.quaternion);
    wheel.geometry.computeBoundingBox();
    const size=wheel.geometry.boundingBox.getSize(new THREE.Vector3());
    const vertex=wheel.geometry.attributes.position,outer=new Set();
    for(let i=0;i<vertex.count;i++){
      const x=vertex.getX(i),z=vertex.getZ(i);
      if(Math.hypot(x,z)>.051)outer.add(Math.round(Math.atan2(x,z)*100));
    }
    return Math.abs(axis.dot(transverse))>.999 && Math.abs(axis.dot(axleAxis))>.999 &&
      Math.abs(size.x-size.z)<1e-6 && size.y<size.x*.5 && outer.size>=30 &&
      Math.abs(wheel.position.y-axle.position.y)<1e-6 && Math.abs(wheel.position.z-axle.position.z)<1e-6 &&
      Math.abs(wheel.position.x)<axle.geometry.parameters.height/2;
  }
  for(const [i,rig] of rigs.entries()){
    const shoes=named(rig,'quad-skate');
    checks['bothSkates'+i]=shoes.length===2;
    checks['runningGear'+i]=shoes.every(shoe=>{
      const trucks=named(shoe,'skate-truck').sort((a,b)=>a.position.z-b.position.z);
      const stop=shoe.getObjectByName('toe-stop'),plate=shoe.getObjectByName('skate-plate');
      if(trucks.length!==2 || !(trucks[0].position.z<0 && trucks[1].position.z>0))return false;
      return stop.position.z>trucks[1].position.z && stop.position.y<plate.position.y &&
        trucks.every(truck=>{
          const wheels=named(truck,'skate-wheel').sort((a,b)=>a.position.x-b.position.x);
          const axle=truck.getObjectByName('truck-axle');
          return axle && truck.position.y<plate.position.y && wheels.length===2 &&
            wheels[0].position.x<0 && wheels[1].position.x>0 &&
            wheels.every(wheel=>wheelFitsAxle(wheel,axle));
        });
    });
  }
  g.initial();g.setState('playing');g.setMode('free');
  Object.assign(p,{s:0,x:0,y:0,u:7,vz:0});
  const stepStance=()=>{
    g.render(0);
    return {lead:g.shoeR.position.z-g.shoeL.position.z,lean:g.torso.rotation.x,
      left:g.shoeL.position.y,right:g.shoeR.position.y,twist:g.torso.rotation.y};
  };
  const moving=stepStance();
  p.u=0;const restStance=stepStance();
  Object.assign(p,{s:g.constants.L,u:7,x:7,y:g.constants.H});const lip=stepStance();
  checks.cruiseScissor=moving.lead>.15 && moving.lead<.20 && moving.lean>.14 &&
    moving.left===moving.right && restStance.lead===0 && Math.abs(lip.lead)<1e-8;
  Object.assign(p,{air:true,airTime:1,flight:0,launchFacing:1});
  const launch=stepStance();
  p.flight=.36;const rising=stepStance();
  p.flight=.64;const falling=stepStance();
  p.flight=1;const exit=stepStance();
  checks.neutralAirTucks=rising.left>rising.right+.05 && falling.right>falling.left+.02 &&
    rising.twist>.08 && launch.left===launch.right && Math.abs(exit.left-launch.left)<1e-8;
  const paws=named(g.body,'squirrel-paw'),shoes=[g.shoeL,g.shoeR];
  const vector=coords=>new THREE.Vector3(...coords);
  const padOnBoot=i=>shoes[i].worldToLocal(paws[i].getObjectByName('paw-pad').localToWorld(new THREE.Vector3(0,0,1)));
  function measures(){
    const pose=g.armPose;
    return ['left','right'].map((name,i)=>{
      const shoulder=vector(pose[name+'Shoulder']),elbow=vector(pose[name+'Elbow']),wrist=vector(pose[name+'Hand']);
      const socket=g.body.worldToLocal(g.torso.localToWorld(new THREE.Vector3((i?1:-1)*.206,.138,.003)));
      return {wrist,offset:wrist.clone().sub(shoulder),angle:shoulder.clone().sub(elbow).angleTo(wrist.clone().sub(elbow)),
        fits:shoulder.distanceTo(socket)<1e-6&&Math.abs(shoulder.distanceTo(elbow)-.32)<1e-6&&Math.abs(wrist.distanceTo(elbow)-.30)<1e-6};
    });
  }
  p.flight=.5;g.render(0);
  const openArms=measures();
  p.spinProgress=.5;g.render(0);const spinArms=measures();
  checks.spinDrawsHandsIn=openArms.every((arm,i)=>Math.abs(arm.offset.x)>Math.abs(spinArms[i].offset.x)+.07);
  p.spinProgress=1;g.keys.add('KeyS');g.render(.15);
  const grabbed=measures();
  const inGrip=i=>padOnBoot(i).distanceTo(new THREE.Vector3((i?1:-1)*.085,.055,-.018))<.004;
  checks.reachableSafetyGrab=g.shoeR.position.y-g.shoeL.position.y>.30&&inGrip(1)&&grabbed[1].angle>1.05&&grabbed[1].angle<2.3;
  for(const kind of ['whip','rotor']){
    p.tailTrick={kind,direction:1,phase:.66};g.render(0);
    checks[kind+'RespectsBootGrip']=inGrip(1)&&measures().every(a=>a.fits);
  }
  p.tailTrick=null;
  g.keys.delete('KeyS');g.render(.15);
  for(const count of [0,1]){
    p.flipTime=p.flipDuration/2;p.flipCount=count;g.render(0);
    checks['liuKangPawOnTuckedBoot'+count]=inGrip(1-count)&&measures().every(a=>a.fits);
  }
  p.flipTime=0;p.airPoseBlend=1;p.airPoseShown='tuck';g.render(0);const tucked=measures();
  p.airPoseShown='stag';g.render(0);const stag=measures();
  p.airPoseShown='onefoot';g.render(0);const oneFoot=measures();
  checks.airArmsFollowLegStance=tucked[1].offset.z>stag[1].offset.z+.15&&
    oneFoot[0].offset.x<tucked[0].offset.x-.11&&[...tucked,...stag,...oneFoot].every(a=>a.fits);
  g.initial();Object.assign(p,{s:0,x:0,y:0,u:7,vz:0});g.render(.1);
  const rolling=measures();g.render(.08);const repeat=measures();
  checks.quietCruiseArms=rolling.every((arm,i)=>arm.wrist.distanceTo(repeat[i].wrist)<1e-7&&arm.angle>1.45&&arm.angle<2.85);
  g.keys.add('Space');
  const rollPitch=g.torso.rotation.x,pumpDepth=[];
  for(let i=0;i<17;i++){
    g.physics(g.constants.DT);g.render(0);pumpDepth.push(g.armPose.leftShoulder[1]);
  }
  checks.pumpLoadsForward=pumpDepth.at(-1)<pumpDepth[0]-.12&&g.torso.rotation.x>rollPitch+.06&&
    Math.abs(g.torso.rotation.z)<1e-6&&pumpDepth.slice(1).every((y,i)=>y<=pumpDepth[i]&&pumpDepth[i]-y<.025);
  const pumped=measures();g.setState('paused');g.advanceFrame(.08);const pausedArms=measures();
  checks.pauseHoldsPumpingHands=pumped.every((arm,i)=>arm.wrist.distanceTo(pausedArms[i].wrist)<1e-6);
  g.setState('playing');g.initial();Object.assign(p,{s:0,x:0,y:0,u:7,vz:0});
  p.landingCompression=.24;g.render(0);const bracing=measures();
  checks.landingBringsArmsForward=bracing.every((arm,i)=>arm.offset.z>rolling[i].offset.z+.075);
  p.coping={type:'grind',side:1,vz:4,balance:0,balanceV:0};
  g.render(0);const level=measures();
  for(const sign of [-1,1]){
    p.coping.balance=.42*sign;g.render(0);const tipped=measures();
    checks['grindRebalancesArms'+sign]=tipped.every((arm,i)=>arm.fits&&(arm.offset.x-level[i].offset.x)*sign>.04)
      &&(tipped[0].offset.y-tipped[1].offset.y)*sign>.1;
    p.coping.vz=-4;g.render(0);const reversed=measures();
    checks['reversedRailBalance'+sign]=reversed.every((arm,i)=>(arm.offset.x-level[i].offset.x)*sign<-.04);
    p.coping.vz=4;
  }
  checks.rigidArmsFollowJersey=[...rolling,...bracing,...openArms,...spinArms,...grabbed,...level].every(a=>a.fits);
  g.initial();
  const brush=g.skater.getObjectByName('squirrel-brush');
  const hold=(count=6,dt=.08)=>{for(let i=0;i<count;i++)g.render(dt)};
  const joints=brush.skeleton.bones,last=joints.length-1;
  const joint=i=>brush.worldToLocal(joints[i].getWorldPosition(new THREE.Vector3()));
  const socket=()=>joint(0).length()<1e-6;
  g.initial();Object.assign(p,{s:0,x:0,y:0,u:0,vz:0});
  hold();const rest=joint(last);
  hold();checks.quietBrush=rest.distanceTo(joint(last))<1e-7;
  g.keys.add('Space');hold();
  const compressed=joint(last);
  checks.brushCoilsBehindHip=socket() && compressed.y<rest.y-.4 && compressed.z<-.1;
  g.keys.clear();Object.assign(p,{air:true,u:8,side:1,flight:.5,airTime:1,launchFacing:1});
  const physical=JSON.stringify(p);hold();
  const flying=joint(last);
  checks.brushStreamsInAir=flying.z<rest.z-.65 && JSON.stringify(p)===physical;
  const sweep=g.scene.getObjectByName('tail-sweep');
  const colors=sweep.geometry.getAttribute('color');
  const inkSamples=new Set();
  const vertices=sweep.geometry.getAttribute('position');
  const vertex=index=>new THREE.Vector3().fromBufferAttribute(vertices,index);
  const sweepColor=index=>new THREE.Vector3().fromBufferAttribute(colors,index);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  checks.noSweepOnPlainAir=!sweep.visible;
  const tips={};
  for(const [kind,seconds] of [['whip',.4],['rotor',.56]]){
    p.tailTrick={kind,direction:1,phase:0};
    const poses=[];
    let ink,highlight;
    for(let i=1;i<=12;i++){
      p.z+=i<=6?.04:-.025;
      p.tailTrick.phase=i/12;
      const before=JSON.stringify(p);g.render(seconds/12);
      poses.unshift([joints[last],joints[last-2]].map(bone=>bone.getWorldPosition(new THREE.Vector3())));
      if(i===3){
        tips[kind+'Wind']=joint(last);
        checks[kind+'TipLitDuringMove']=brush.material.emissiveIntensity>0;
        ink=sweepColor(0);
        if(!reduced)inkSamples.add(ink.toArray().join());
      }
      if(i===5)highlight=sweepColor(0);
      if(i===8){
        tips[kind]=joint(last);
        const count=sweep.geometry.drawRange.count/6+1;
        checks[kind+'RecordsBrushPath']=reduced?!sweep.visible:sweep.visible&&count>=4&&count<=poses.length&&
          poses.slice(0,count).every(([tip,inner],n)=>vertex(2*n).distanceTo(tip)<1e-5&&vertex(2*n+1).distanceTo(inner)<1e-5);
        checks[kind+'CarriesAccentOnPath']=reduced||ink.distanceTo(highlight)>.35&&
          sweepColor(0).distanceTo(ink)<.1&&sweepColor(6).distanceTo(highlight)<.01;
        g.setState('paused');
        const frozenSweep=vertices.version,frozenColor=colors.version;
        g.render(.08);
        checks[kind+'PausedSweep']=vertices.version===frozenSweep&&colors.version===frozenColor&&sweep.visible===!reduced;
        g.setState('playing');
      }
      if(before!==JSON.stringify(p))throw Error('Tail render changed '+kind+' physics');
    }
    p.tailTrick=null;p.z+=.3;g.render(.08);
    checks[kind+'ReleasedInkStaysInPlace']=reduced||sweep.visible&&vertex(0).distanceTo(poses[0][0])<1e-5&&
      colors.getW(0)>0&&colors.getW(0)<1;
    hold();
    checks[kind+'SweepClears']=!sweep.visible;
  }
  checks.whipOpensDownAndBack=tips.whip.y<tips.whipWind.y-.4 && tips.whip.z<tips.whipWind.z-.45;
  checks.rotorFansAcrossBack=tips.rotor.x>tips.rotorWind.x+.55 && tips.rotor.y>tips.whip.y+.3 &&
    tips.rotor.z>tips.whip.z+.75 && socket();
  const snapshot=()=>JSON.stringify(joints.map(b=>b.quaternion.toArray()));
  g.setState('paused');const paused=snapshot();hold();checks.pausedBrush=snapshot()===paused;
  g.setState('playing');Object.assign(p,{air:false,u:0,vz:0,landingCompression:.24});
  hold();const impact=joint(last);
  p.landingCompression=0;hold();
  checks.brushSettles=impact.y<rest.y-.48 && joint(last).distanceTo(rest)<.02;
  Object.assign(p,{u:8,vz:3});hold();
  const tangent=i=>joint(i+1).sub(joint(i)).normalize();
  const beforeTurn=[tangent(1),tangent(last-1)],oldTip=joint(last);
  p.vz=-3;g.render(1/60);const firstTurn=[tangent(1),tangent(last-1)];
  hold();const afterTurn=[tangent(1),tangent(last-1)];
  const firstMove=beforeTurn.map((v,i)=>v.angleTo(firstTurn[i])/v.angleTo(afterTurn[i]));
  checks.turnTravelsDownBrush=joint(last).x>oldTip.x+.4 && firstMove[0]>firstMove[1]+.07 && firstMove[1]>0;
  function brushAtRate(hz){
    g.initial();Object.assign(p,{s:0,x:0,y:0,u:8,vz:3});
    g.render(0);p.vz=-3;hold(hz/5,1/hz);return joint(last);
  }
  checks.brushFrameRateIndependent=brushAtRate(50).distanceTo(brushAtRate(120))<1e-6;
  g.initial();Object.assign(p,{s:g.constants.L,u:8,facing:1});
  g.beginAir();g.keyPress('KeyT');
  const ride=ticks=>{for(let i=0;i<ticks;i++)g.physics(g.constants.DT);g.render(0)};
  ride(47);
  const performing=brush.material.emissiveIntensity;
  ride(1);
  const accent=brush.material.emissiveIntensity;
  checks.whipTipOnCompletion=performing>0&&accent>0&&accent!==performing&&p.tailDone==='whip'&&!p.lastBank&&p.score===0;
  g.setState('paused');ride(24);
  checks.pausedWhipTip=brush.material.emissiveIntensity===accent;
  g.setState('playing');ride(30);
  checks.whipTipSettles=brush.material.emissiveIntensity===
    (matchMedia('(prefers-reduced-motion: reduce)').matches?accent:0);
  ride(180);
  checks.landedWhipTipOff=p.landed===1&&brush.material.emissiveIntensity===0;
  for(const direction of [-1,1]){
    for(const travel of [-1,1]){
      g.initial();
      Object.assign(p,{s:g.constants.L,x:7,y:g.constants.H,u:0,vz:travel*3});
      const c=p.coping={type:'grind',side:1,vz:p.vz,balance:0,age:.4,counterweightAt:null};
      g.render(0);
      const noSweepBeforeSave=!sweep.visible;
      const tipX=()=>joints[last].getWorldPosition(new THREE.Vector3()).x;
      const neutral=tipX();
      c.counterweightAt=c.age;c.counterweightDirection=direction;
      let previousTip;
      for(let i=0;i<8;i++){
        p.z+=c.vz/30;c.age+=1/30;g.render(1/30);
        if(i===1&&!reduced)inkSamples.add(sweepColor(0).toArray().join());
        if(i===6)previousTip=joints[last].getWorldPosition(new THREE.Vector3());
      }
      const reach=(neutral-tipX())*direction;
      const saveSweep=reduced?!sweep.visible:sweep.visible&&vertex(2).distanceTo(previousTip)<1e-5&&
        vertex(0).distanceTo(joints[last].getWorldPosition(new THREE.Vector3()))<1e-5;
      const saved=JSON.stringify(p);
      g.setState('paused');const frozen=snapshot();hold(2);
      const still=frozen===snapshot()&&JSON.stringify(p)===saved;
      g.setState('playing');
      for(let i=0;i<14;i++){c.age+=.06;g.render(.06)}
      checks['counterweight'+direction+'Travel'+travel]=reach>.65&&still&&Math.abs(neutral-tipX())<.03;
      checks['counterweightSweep'+direction+'Travel'+travel]=noSweepBeforeSave&&saveSweep&&!sweep.visible;
    }
  }
  checks.distinctTrickInks=reduced?colors.version===0:inkSamples.size===3;
  for(const hz of [30,120]){
    g.initial();Object.assign(p,{air:true,side:1,flight:.5,airTime:1,tailTrick:{kind:'rotor',direction:1,phase:.5}});
    hold(hz/2,1/hz);
    // A held pose has no swept area. Move the whole rig at 1 m/s to measure its exposure in metres.
    const oldestTip=()=>vertex(sweep.geometry.drawRange.count/3);
    checks['stillTailAt'+hz]=reduced||oldestTip().distanceTo(vertex(0))<1e-5;
    for(let i=0;i<hz/2;i++){p.z+=1/hz;g.render(1/hz)}
    const span=vertex(0).z-oldestTip().z;
    checks['movingTailAt'+hz]=reduced?!sweep.visible:span>.19&&span<=.24001;
    g.initial();g.render(0);
    checks['freshRideAt'+hz]=!sweep.visible&&sweep.geometry.drawRange.count===0;
  }
  // Measure the actual weighted skin, including the fur at the widest ring.
  g.initial();Object.assign(p,{s:0,x:0,y:0,u:8,vz:0});g.bail('Padtest');
  const slideBrush=g.kneeSlider.getObjectByName('squirrel-brush');
  let minClearance=Infinity;
  for(const [s,dir,recover] of [[0,1,0],[-6,1,0],[6,-1,0],[0,-1,.85]]){
    const q=g.ramp(s);
    Object.assign(p,{s,x:q.x,y:q.y,bailDirection:dir,bailPhase:recover?'recover':'slide',bailRecover:recover});
    hold();
    const point=new THREE.Vector3(),vertices=slideBrush.geometry.attributes.position;
    for(let i=0;i<vertices.count;i+=3){
      slideBrush.localToWorld(slideBrush.getVertexPosition(i,point));
      const x=Math.abs(point.x),r=g.constants.R;
      const distance=x<=g.constants.FLAT?point.y:r-Math.hypot(x-g.constants.FLAT,r-point.y);
      minClearance=Math.min(minClearance,distance);
    }
  }
  checks.slidingBrushClearsRamp=minClearance>.25 && slideBrush.skeleton!==brush.skeleton;
  for(const hz of [50,144]){
    g.initial();
    g.setMode('free');
    g.setState('playing');
    g.setCamera(2);
    Object.assign(p,{s:-2,x:-2,y:0,u:9,facing:1});
    let previousX, previousScreen, smooth=true;
    const position=new THREE.Vector3();
    for(let i=0;i<Math.floor(hz*.4);i++){
      g.advanceFrame(1/hz);
      const x=g.skater.position.x;
      const screen=head.getWorldPosition(position).project(g.camera).x;
      if(i>=2){
        const speed=(x-previousX)*hz;
        smooth=smooth && speed>8.8 && speed<9.1 && screen>=previousScreen;
      }
      previousX=x;
      previousScreen=screen;
    }
    checks['follow'+hz]=smooth;
  }
  g.bail('Padtest');
  g.render(0);
  checks.onlyRecoveryRigVisible=g.kneeSlider.visible && !g.skater.visible;
  g.initial();
  document.getElementById('outro').hidden=false;
  g.setState('menu');
  const lastDraw=g.renderer.info.render.frame;
  g.advanceFrame(1/30);
  checks.menuSkipsCoveredRooftop=g.renderer.info.render.frame===lastDraw;
  checks.outroClosedOnMenu=document.getElementById('outro').hidden;
  return {checks,allPass:Object.values(checks).every(Boolean)};
})()
