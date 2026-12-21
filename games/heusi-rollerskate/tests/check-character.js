(async()=>{
 const g=__skate,p=g.player,out={},savedCharacter=g.selectedCharacter,savedPreference=localStorage.getItem(g.CHARACTER_KEY);
 const snapshot=()=>JSON.stringify(p,(key,value)=>value instanceof Set?[...value]:value);
 const neutral=()=>{g.initial();g.setState('playing');g.setMode('free');Object.assign(p,{s:0,x:0,y:0,u:4,facing:1});g.render(0)};
 const button=value=>document.querySelector(`[data-character="${value}"]`);
 const faces=value=>g.characterFaces.length===2&&g.characterFaces.every(f=>f[value].visible&&!f[value==='male'?'female':'male'].visible);
 const slideShirt=()=>g.kneeSlider.getObjectByName('shirt-print').parent;
 const lowArms=()=>g.armPose.leftHand[1]<g.armPose.shoulderY-.2&&g.armPose.rightHand[1]<g.armPose.shoulderY-.2;
 try{
  neutral();const geometry=g.shoeL.children[0].children.filter(m=>m.isMesh).map(m=>m.geometry.uuid),shoe=g.shoeL.position.toArray(),sim=snapshot();
  button('female').click();
  out.femaleSelection=g.selectedCharacter==='female'&&button('female').getAttribute('aria-pressed')==='true'&&button('male').getAttribute('aria-pressed')==='false';
  out.femalePersists=localStorage.getItem(g.CHARACTER_KEY)==='female';out.femaleBothFaces=faces('female');
  out.femaleOutfits=g.torso.material.color.getHex()===0x853f62&&slideShirt().material.color.getHex()===0x853f62&&!g.shirtPrint.visible;
  out.selectionKeepsPhysics=snapshot()===sim;
  out.selectionKeepsSkates=JSON.stringify(shoe)===JSON.stringify(g.shoeL.position.toArray())&&JSON.stringify(geometry)===JSON.stringify(g.shoeL.children[0].children.filter(m=>m.isMesh).map(m=>m.geometry.uuid));
  g.initial();out.choiceSurvivesNewRun=g.selectedCharacter==='female'&&faces('female');
  g.setCharacter('male',false);out.transientSelectionDoesNotStore=localStorage.getItem(g.CHARACTER_KEY)==='female';
  g.setCharacter(localStorage.getItem(g.CHARACTER_KEY),false);out.savedChoiceRestores=g.selectedCharacter==='female'&&faces('female');
  button('male').click();out.maleBothFaces=faces('male');out.malePersists=localStorage.getItem(g.CHARACTER_KEY)==='male';
  out.maleOutfits=g.torso.material.color.getHex()===0x2a3140&&slideShirt().material.color.getHex()===0x2a3140&&g.shirtPrint.visible;
  g.setCharacter('female');g.setCharacter('unknown-character');out.unknownFallsBack=g.selectedCharacter==='male'&&faces('male')&&localStorage.getItem(g.CHARACTER_KEY)==='male';
  g.setCharacter(null,false);out.missingFallsBack=g.selectedCharacter==='male';
  for(const value of ['male','female']){
   g.setCharacter(value,false);neutral();const neutralArms=JSON.stringify(g.armPose),head=g.body.getObjectByName('rider-head'),headY=head.position.y,shirtY=g.torso.position.y;
   out[value+'RelaxedArms']=lowArms();
   const before=snapshot();g.render(0);g.render(1/60);out[value+'RenderPure']=before===snapshot();
   g.keys.add('Space');g.render(0);out[value+'Compression']=head.position.y<headY-.1&&g.torso.position.y<shirtY-.1&&lowArms();
   out[value+'PumpArmVariation']=JSON.stringify(g.armPose)!==neutralArms;
   g.keys.delete('Space');g.render(0);out[value+'NeutralRestored']=Math.abs(head.position.y-headY)<1e-9&&Math.abs(g.torso.position.y-shirtY)<1e-9&&JSON.stringify(g.armPose)===neutralArms;
   p.facing=-1;const fakieState=snapshot();g.render(0);out[value+'FakieGlance']=head.rotation.y<-.2&&g.torso.rotation.y<0&&fakieState===snapshot();
   g.bail('Charaktertest');g.setState('paused');const bailState=snapshot();g.render(0);g.render(1/60);
   out[value+'BailCharacter']=g.kneeSlider.visible&&!g.skater.visible&&faces(value);
   out[value+'BailRenderPure']=bailState===snapshot();
   for(const hz of [50,144]){
    neutral();Object.assign(p,{s:-2,x:-2,u:9});g.setCamera(2);
    let lastX,lastScreen,smooth=true;
    for(let frame=0;frame<Math.floor(hz*.4);frame++){
     g.advanceFrame(1/hz);
     const x=g.skater.position.x,screen=head.getWorldPosition(new THREE.Vector3()).project(g.camera).x;
     if(frame>=2){
      const speed=(x-lastX)*hz;
      smooth&&=speed>8.8&&speed<9.1&&screen>=lastScreen;
     }
     lastX=x;lastScreen=screen;
    }
    out[value+'Follow'+hz]=smooth;
    g.setState('paused');g.advanceFrame(1/30);
    out[value+'Freeze'+hz]=g.skater.position.x===lastX;
   }
  }
 }finally{
  g.keys.clear();g.initial();g.setState('menu');g.setCharacter(savedCharacter,false);
  if(savedPreference===null)localStorage.removeItem(g.CHARACTER_KEY);else localStorage.setItem(g.CHARACTER_KEY,savedPreference);
  if(g.audio)g.audio.ctx.suspend();
 }
 return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
