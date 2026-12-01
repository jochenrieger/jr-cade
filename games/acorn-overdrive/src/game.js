
'use strict';
/* Original game, geometry, music and physics. Three.js (MIT) embedded above. */
(async()=>{
const $=id=>document.getElementById(id);
try {
await document.fonts.load('48px Anton');
await document.fonts.load('16px Space Grotesk');
const T=THREE, clamp=T.MathUtils.clamp, lerp=T.MathUtils.lerp, TAU=Math.PI*2;
const G=9.81,R=4,FLAT=3,VERT=.5,H=4.5,L=FLAT+R*Math.PI/2+VERT,WIDTH=14,DT=1/120;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
let mode='free',state='menu',returnPanel='menu',cameraMode=0,cameraSnap=false,assist=true,clock=0,acc=0,last=performance.now(),toastTime=0,toastText='',toastSub='',ready=false;
let practice=null;
const keys=new Set(),touchKeys=new Map();
const autoKeys=new Set();
// While the session outro runs, the rider is on autopilot and only autoKeys count.
const down=(...codes)=>codes.some(c=>player.outro?autoKeys.has(c):keys.has(c)||[...touchKeys.values()].includes(c));
const player={};
// Render between the two most recent physics ticks. Discrete trick/contact decisions stay with the simulation.
const motionFields=['x','y','z','s','flight','spin','pumpPose','airPoseBlend','bailAge','bailRecover'];
const previousMotion={},displayMotion=Object.create(player);
let hasPreviousMotion=false,tailNeedsReset=true;
function saveMotion(){
 for(const key of motionFields)previousMotion[key]=player[key];
 previousMotion.air=player.air;
 previousMotion.bail=player.bail;
 previousMotion.hop=player.hop;
 previousMotion.hopAge=player.hop?.age;
 previousMotion.tailTrick=player.tailTrick;
 previousMotion.tailPhase=player.tailTrick?.phase;
 hasPreviousMotion=true;
}
function sampleMotion(alpha){
 if(!hasPreviousMotion)return player;
 for(const key of motionFields)displayMotion[key]=lerp(previousMotion[key],player[key],alpha);
 // A new flight starts with its own clock and yaw. A hop has its own lifetime too.
 if(previousMotion.air!==player.air){displayMotion.flight=player.flight;displayMotion.spin=player.spin}
 if(player.bail&&!previousMotion.bail){
  displayMotion.bailAge=player.bailAge;
  displayMotion.bailRecover=player.bailRecover;
 }
 displayMotion.hop=player.hop;
 if(player.hop&&previousMotion.hop===player.hop){
  displayMotion.hop={...player.hop,age:lerp(previousMotion.hopAge,player.hop.age,alpha)};
 }
 displayMotion.tailTrick=player.tailTrick;
 if(player.tailTrick && previousMotion.tailTrick===player.tailTrick){
  displayMotion.tailTrick={...player.tailTrick,phase:lerp(previousMotion.tailPhase,player.tailTrick.phase,alpha)};
 }
 return displayMotion;
}
// Arc length coordinates keep motion smooth at the floor / circular transition / vert joins.
function ramp(s){const side=Math.sign(s)||1,d=Math.abs(s);if(d<=FLAT)return{x:s,y:0,tx:1,ty:0};if(d<=L-VERT){const a=(d-FLAT)/R;return{x:side*(FLAT+R*Math.sin(a)),y:R*(1-Math.cos(a)),tx:Math.cos(a),ty:side*Math.sin(a)}}return{x:side*(FLAT+R),y:R+d-(L-VERT),tx:0,ty:side}}
function initial(){tailNeedsReset=true;hasPreviousMotion=false;acc=0;Object.assign(player,{sessionLayers:1,facing:1,launchFacing:1,launchStance:1,hop:null,hopCooldown:0,pumpPose:0,landingCompression:0,airPose:null,airPoseShown:null,airPoseTime:0,airPoseBlend:0,airPoseDone:[],tailTrick:null,tailDone:null,tailRequest:null,whipFinishedAt:0,poseGrabSuppressed:false,s:-L+.015,u:.4,z:0,vz:0,x:-7,y:H,air:false,side:-1,vy:0,takeoffV:0,flight:0,airTime:0,apex:0,spin:0,spinFrom:0,spinTo:0,spinProgress:1,spinSign:1,spinTotal:0,spinCooldown:0,flipTime:0,flipDuration:.62,flipCount:0,grabTime:0,grabDone:false,specialTime:0,specialDone:false,special:0,score:0,time:90,combo:0,bestCombo:0,landed:0,bails:0,bestAir:0,stale:{},base:0,tricks:[],bail:0,bailAge:0,bailPhase:"",bailRecover:0,bailRest:0,coping:null,copingRequest:null,pendingContact:null,poseExit:null,popWindow:0,popCharged:false,challengeIndex:0,challengeFlags:new Set(),lastBank:null,lastSide:0,ending:false,outro:null,spotLane:0,spotHits:0});resetRideTiming()}
initial();
// Stance belongs to the fixed-step simulation, even when no render frame runs.
const MOVES={hopDuration:.35,hopHeight:.15,hopMaxHeight:1.2,fakieTakeoff:.85,poseRegister:.22,poseRecover:.15};
const AIR_POSES={tuck:{name:'Tuck Air',points:120},stag:{name:'Stag Air',points:220},onefoot:{name:'One-Foot Air',points:350}};
function isFakie(p=player){return Math.abs(p.u)>.05&&p.facing*Math.sign(p.u)<0}
function requestHop(dir){const p=player;if(state!=='playing'||p.air||p.hop||p.coping||p.bail||p.outro||p.ending||p.hopCooldown>0)return false;
 const end=p.s+p.u*MOVES.hopDuration;
 if(ramp(p.s).y>MOVES.hopMaxHeight||ramp(clamp(end,-L,L)).y>MOVES.hopMaxHeight)return false;
 p.hop={age:0,turnSign:dir,fromFacing:p.facing};p.hopCooldown=.45;p.popWindow=0;notice('180 HOP','Drehen, Tempo behalten, nächste Line.',.65);sfx('pop');return true;
}
function stepHop(dt){const p=player;if(!p.hop)return;p.hop.age+=dt;if(p.hop.age>=MOVES.hopDuration){p.facing=-p.hop.fromFacing;p.hop=null;p.landingCompression=.18;sfx('land')}}
function stepAirPose(dt){const p=player;if(!down('KeyS'))p.poseGrabSuppressed=false;if(down('KeyF')&&down('KeyS'))p.poseGrabSuppressed=true;const style=down('KeyF')&&p.flipTime<=0&&p.specialTime<=0?(down('KeyS')?'onefoot':down('KeyA')?'stag':'tuck'):null;
 if(style!==p.airPose){p.airPose=style;p.airPoseTime=0}
 if(style){p.airPoseShown=style;p.airPoseTime+=dt;if(p.airPoseTime>=MOVES.poseRegister&&!p.airPoseDone.includes(style)){p.airPoseDone.push(style);p.tricks.push(AIR_POSES[style].name);p.base+=AIR_POSES[style].points;sfx('trick')}}
 p.airPoseBlend=clamp(p.airPoseBlend+(style?dt:-dt)/MOVES.poseRecover,0,1);
}
const TAIL_TRICKS={
 whip:{name:'Tail Whip',duration:.40,points:280},
 rotor:{name:'Tail Rotor',duration:.56,points:460}
};
const TAIL_TAKEOFF_GRACE=.12;
function startTailTrick(steer=Number(down('ArrowRight'))-Number(down('ArrowLeft'))){
 const p=player;
 if(p.bail||p.coping)return;
 if(!p.air){
  if(!p.hop&&!p.copingRequest&&lipWindow(TAIL_TAKEOFF_GRACE)){
   p.tailRequest={steer,expires:clock+TAIL_TAKEOFF_GRACE};
   return;
  }
  notice('ERST ÜBER DEM COPING','Nach dem Abheben T / TAIL neu antippen.',1.4);
  return;
 }
 if(p.tailTrick||p.tailDone||p.specialTime>0)return;
 const kind=steer?'rotor':'whip';
 if(steer&&p.spinProgress>=1)doTrick('spin',steer);
 p.tailTrick={kind,direction:steer?p.spinSign:p.launchFacing,start:p.flight,phase:0,
  targetSpin:steer?p.spinTotal+180:p.spinTotal};
 sfx(kind);
}
function stepTailTrick(){
 const p=player,trick=p.tailTrick;
 if(!trick)return;
 const move=TAIL_TRICKS[trick.kind];
 trick.phase=clamp((p.flight-trick.start)/move.duration,0,1);
 if(trick.phase<1-1e-9||p.spinTotal<trick.targetSpin)return;
 p.tailDone=trick.kind;
 if(trick.kind==='whip')p.whipFinishedAt=p.flight;
 p.tailTrick=null;
 p.tricks.push(move.name);
 p.base+=move.points;
}
function settleFacing(){const p=player;p.facing=-(p.launchFacing||p.facing)*(Math.round(p.spinTotal/180)%2?-1:1);p.landingCompression=.24}
function renderAirPose(p){const b=p.airPoseBlend;if(b<=0)return;const style=p.airPoseShown;
 // Normal pose has established torso/limbs; extend its lower body for distinct skate silhouettes.
 const targets=style==='stag'?[[-.34,.47,-.36],[.34,.52,.56]]:style==='onefoot'?[[-.15,.27,-.03],[.27,.78,.37]]:[[-.2,.58,.2],[.2,.58,.2]];
 const ankles=[shoeL,shoeR].map((shoe,i)=>{shoe.position.lerp(new T.Vector3(...targets[i]),b);return shoe.position.toArray()});
 const drop=.31*.7,hipsY=.87-drop*.7;
 for(const [i,upper,lower,pad] of [[0,legLU,legLL,kneePadL],[1,legRU,legRL,kneePadR]]){const a=ankles[i],side=i?1:-1,hip=[side*.14,hipsY,0],knee=[side*(style==='stag'?.32:.22),lerp(.52,a[1]+.20,b),lerp(.12,a[2]+.14,b)];bone(upper,hip,knee);bone(lower,knee,cuffPosition(i?shoeR:shoeL));pad.position.set(knee[0],knee[1]-.02,knee[2]+.02)}
}

const renderer=new T.WebGLRenderer({canvas:$('world'),antialias:true,alpha:false,powerPreference:'high-performance'});renderer.setPixelRatio(1);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.setClearColor(0x1765c9);
const scene=new T.Scene();scene.background=new T.Color(0x1765c9);scene.fog=new T.Fog(0xaacdcb,35,100);
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
const camera=new T.PerspectiveCamera(42,1,.1,190);camera.position.set(0,9,30);
const hemi=new T.HemisphereLight(0xfff2dd,0x85a9a4,1.24);scene.add(hemi);const fillLight=new T.DirectionalLight(0xc2e0ef,.72);fillLight.position.set(12,17,18);scene.add(fillLight);const sun=new T.DirectionalLight(0xffe0a7,1.9);sun.position.set(-15,25,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-28;sun.shadow.camera.right=28;sun.shadow.camera.top=24;sun.shadow.camera.bottom=-24;sun.shadow.camera.near=2;sun.shadow.camera.far=69;sun.shadow.normalBias=.018;sun.shadow.bias=-.00017;scene.add(sun);
const materials=new Map();function mat(c){if(!materials.has(c))materials.set(c,new T.MeshLambertMaterial({color:c}));return materials.get(c)}
function mesh(g,c,parent=scene){const m=new T.Mesh(g,typeof c==='number'?mat(c):c);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
function box(w,h,d,c,x=0,y=0,z=0,parent=scene){const m=mesh(new T.BoxGeometry(w,h,d),c,parent);m.position.set(x,y,z);return m}
function rod(a,b,r,c,parent=scene){const av=new T.Vector3(...a),bv=new T.Vector3(...b),v=bv.clone().sub(av);const m=mesh(new T.CylinderGeometry(r,r,v.length(),6),c,parent);m.position.copy(av.add(bv).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return m}
// Canvas art is drawn once. Mipmaps keep the small marks steady on the curving ramp.
let seed=9703;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function printedTexture(w,h,draw){
 const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
 draw(canvas.getContext('2d'));
 const texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace; texture.magFilter=T.LinearFilter;
 texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 return texture;
}
// The center crest is a sprouting acorn swept into the direction of travel.
const rampTexture=printedTexture(1536,1024,ctx=>{
 ctx.translate(0,1024);ctx.scale(2,-2);
 ctx.fillStyle='#b9835e';ctx.fillRect(0,0,768,512);
 const maple=['#d4ad80','#dfb98d','#d9b285','#d5ad83','#dcb88e'];
 for(let row=0;row<16;row++){
  const y=row*32;
  for(let x=-((row*67)%184);x<768;x+=184){
   ctx.fillStyle=maple[Math.floor(rand()*maple.length)];
   ctx.fillRect(x+.45,y+.5,183.55,31.5);
   ctx.save();ctx.beginPath();ctx.rect(x,y,184,32);ctx.clip();
   for(let i=0;i<15;i++){
    const grainY=y+rand()*32,grainX=x+rand()*155-20,drift=rand()*4-2;
    ctx.strokeStyle=i%3?'rgba(127,79,52,.15)':'rgba(255,234,192,.33)';
    ctx.lineWidth=.22+rand()*.45;ctx.beginPath();ctx.moveTo(grainX,grainY);
    ctx.bezierCurveTo(grainX+13,grainY+drift,grainX+32,grainY-drift,grainX+38+rand()*36,grainY);ctx.stroke();
   }
   ctx.restore();
  }
 }
 for(const edge of [0,512]){
  ctx.save();ctx.translate(0,edge);ctx.scale(1,edge?-1:1);
  ctx.fillStyle='#205959';ctx.fillRect(0,0,768,21);
  ctx.fillStyle='#66aba0';ctx.fillRect(0,13,768,2.2);
  ctx.fillStyle='#e9d5a6';ctx.fillRect(0,20,768,1.5);ctx.restore();
 }
 // The tall edge marks line up with the same lip-pop release window on both walls.
 for(const side of [-1,1]){
  ctx.save();ctx.translate(384,0);ctx.scale(side,1);
  const popX=(FLAT+R*Math.acos(1-3.45/R))/L*384;
  for(const y of [46,382])for(let n=0;n<3;n++){
   const x=popX-n*16;ctx.fillStyle=n===0?'#176e72':'#fff0a4';
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+7,y);
   ctx.lineTo(x-4,y+84);ctx.lineTo(x-11,y+84);ctx.fill();
  }
  ctx.restore();
 }
 ctx.translate(384,256);
 for(const [x,y,w] of [[-83,-20,44],[-101,-6,60],[-78,8,38],[-56,22,27]]){
  ctx.fillStyle='#a8653a';ctx.fillRect(x,y,w,4);
 }
 ctx.rotate(-.24);ctx.fillStyle='#a8653a';
 ctx.beginPath();ctx.moveTo(-25,-6);ctx.quadraticCurveTo(-29,17,0,35);
 ctx.quadraticCurveTo(27,19,27,-6);ctx.fill();
 ctx.fillStyle='#146d67';ctx.beginPath();ctx.roundRect(-31,-19,62,16,7);ctx.fill();
 ctx.fillRect(-2,-29,5,14);ctx.beginPath();ctx.ellipse(8,-30,11,4,-.5,0,TAU);ctx.fill();
});
const ridingMat=new T.MeshPhongMaterial({map:rampTexture,specular:0x29221c,shininess:32});
const N=128,vertices=[],uvs=[],indices=[];for(let i=0;i<=N;i++){const q=ramp(-L+2*L*i/N);for(const z of [-7,7]){vertices.push(q.x,q.y,z);uvs.push(i/N,z<0?0:1)}}for(let i=0;i<N;i++){let k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2)}const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();mesh(geo,ridingMat);
// Laminated timber fascia follows the curved riding surface at either end.
const fasciaPrint=printedTexture(256,128,ctx=>{
 ctx.fillStyle='#9d6a49';ctx.fillRect(0,0,256,128);
 for(let y=0;y<128;y+=16){
  ctx.fillStyle=y%32?'#ac7753':'#b17f58';ctx.fillRect(0,y+1,256,15);
  ctx.strokeStyle='rgba(231,191,144,.3)';ctx.lineWidth=.8;
  ctx.beginPath();ctx.moveTo(0,y+6);ctx.bezierCurveTo(74,y+3,155,y+10,256,y+6);ctx.stroke();
 }
});
fasciaPrint.wrapS=fasciaPrint.wrapT=T.RepeatWrapping;fasciaPrint.repeat.set(.22,.4);
const stoneSide=new T.MeshLambertMaterial({map:fasciaPrint,side:T.DoubleSide});
const deckPrint=fasciaPrint.clone();deckPrint.repeat.set(.9,2.8);
const deckWood=new T.MeshPhongMaterial({map:deckPrint,color:0xddd2b5,specular:0x282622,shininess:16});
for(const side of [-1,1]){
 box(1.65,.17,14.05,deckWood,side*7.83,H-.075,0);
 rod([side*7,H+.035,-7.04],[side*7,H+.035,7.04],.065,0xffe4a0);
 for(const z of [-7.035,7.035]){
  const shape=new T.Shape();shape.moveTo(side*3,-.15);shape.lineTo(side*8.7,-.15);
  shape.lineTo(side*8.7,H);shape.lineTo(side*7,H);shape.lineTo(side*7,4);
  for(let j=42;j>=0;j--){
   const a=j/42*Math.PI/2;shape.lineTo(side*(3+4*Math.sin(a)),4*(1-Math.cos(a)));
  }
  shape.closePath();const face=mesh(new T.ShapeGeometry(shape),stoneSide);face.position.z=z;
 }
 for(let z=-7;z<=7;z+=2.8){
  box(.14,1.32,.14,0x197e72,side*8.6,H+.65,z);
  box(.16,.20,.16,0xf39c46,side*8.6,H+1.19,z);
 }
 rod([side*8.6,H+1.25,-7],[side*8.6,H+1.25,7],.065,0xffe7ac);
 rod([side*8.6,H+.55,-7],[side*8.6,H+.55,7],.05,0x53c39b);
}
// The park sits on a weathered sandstone shelf. The clifftop curves into the coves.
const islandOutline=new T.Shape();
islandOutline.moveTo(-11,-6);
islandOutline.quadraticCurveTo(-12.8,-10.2,-8.7,-10.5);
islandOutline.bezierCurveTo(-3,-10.8,1,-9.7,5,-10.5);
islandOutline.quadraticCurveTo(11.5,-11.2,12,-7.4);
islandOutline.bezierCurveTo(11.3,-3.6,13,1.8,11.8,6.9);
islandOutline.quadraticCurveTo(11.8,10.6,6.5,10.4);
islandOutline.bezierCurveTo(2,10.8,-4,9.9,-8.8,10.4);
islandOutline.quadraticCurveTo(-12.9,10.5,-12.1,6);
islandOutline.bezierCurveTo(-11.1,1.5,-12.6,-2.5,-11,-6);
function islandShelf(top,depth,bevel,material){
 const geometry=new T.ExtrudeGeometry(islandOutline,{
  depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:8
 });
 const shelf=mesh(geometry,material);shelf.rotation.x=-Math.PI/2;shelf.position.y=top-depth-bevel;
 return shelf;
}
const cliffPrint=printedTexture(256,256,ctx=>{
 const rock=ctx.createLinearGradient(0,0,0,256);
 rock.addColorStop(0,'#ba8a68');rock.addColorStop(.4,'#bd946f');rock.addColorStop(.8,'#ccb08c');rock.addColorStop(1,'#ba8a68');
 ctx.fillStyle=rock;ctx.fillRect(0,0,256,256);
 for(let i=0;i<32;i++){
  const y=i*8,offset=rand()*5;
  ctx.strokeStyle=i%3?'rgba(106,75,61,.19)':'rgba(246,211,156,.48)';ctx.lineWidth=.7+rand()*1.8;
  ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(96,y+offset,154,y-offset,256,y);ctx.stroke();
 }
});
cliffPrint.wrapS=cliffPrint.wrapT=T.RepeatWrapping;cliffPrint.repeat.set(.16,.22);
islandShelf(-.39,7.9,.39,new T.MeshLambertMaterial({map:cliffPrint}));
const meadowPrint=printedTexture(256,256,ctx=>{
 ctx.fillStyle='#779b67';ctx.fillRect(0,0,256,256);
 for(let i=0;i<340;i++){
  const x=rand()*256,y=rand()*256;
  ctx.fillStyle=i%2?'rgba(186,185,112,.22)':'rgba(69,116,89,.18)';
  ctx.beginPath();ctx.ellipse(x,y,1+rand()*4,.5+rand()*1.2,-.31,0,TAU);ctx.fill();
 }
});
meadowPrint.wrapS=meadowPrint.wrapT=T.RepeatWrapping;meadowPrint.repeat.set(.23,.23);
islandShelf(-.065,.32,.11,new T.MeshLambertMaterial({map:meadowPrint}));

// Paint the complete horizon once so the sky and cloud banks stay continuous in every camera.
const panorama=printedTexture(4096,1024,ctx=>{
 ctx.scale(2,2);
 const skyWash=ctx.createLinearGradient(0,100,0,270);
 for(const [t,color] of [[0,'#3c73ab'],[.46,'#76abcc'],[.74,'#acd4dc'],[.92,'#e9dfc7'],[1,'#b9dad7']])skyWash.addColorStop(t,color);
 ctx.fillStyle=skyWash;ctx.fillRect(0,0,2048,512);
 for(let i=0;i<14;i++){
  const x=(i+.14)*2048/14+rand()*52,y=193+rand()*43;
  const width=35+rand()*76,height=6+rand()*12;
  for(const wrap of [-2048,0]){
   ctx.save();ctx.translate(x+wrap,y);ctx.scale(width/100,height/24);
   const cloud=ctx.createLinearGradient(0,-23,0,5);
   cloud.addColorStop(0,'#fff6de');cloud.addColorStop(.55,'#f3eeda');cloud.addColorStop(1,'#c1d5d8');
   ctx.fillStyle=cloud;ctx.beginPath();ctx.moveTo(-9,1);
   ctx.quadraticCurveTo(-5,-2,5,-3);ctx.quadraticCurveTo(10,-15,24,-11);
   ctx.bezierCurveTo(30,-25,46,-26,55,-16);ctx.quadraticCurveTo(67,-20,73,-9);
   ctx.quadraticCurveTo(87,-11,91,-3);ctx.quadraticCurveTo(107,-2,112,1);
   ctx.bezierCurveTo(88,4,65,1,49,4);ctx.quadraticCurveTo(21,5,-9,1);ctx.fill();ctx.restore();
  }
 }
 // The headlands disappear behind one another beneath the lighter marine haze.
 for(const [base,amp,phase,color] of [[252,19,.8,'#9ebbc0'],[255,15,2.2,'#87abae'],[259,12,4.6,'#6e9f9b']]){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,300);
  for(let x=0;x<=2048;x+=2){
   const a=x/2048*TAU;
   const coastline=.53+.28*Math.sin(5*a+phase)+.19*Math.cos(11*a-phase)+.09*Math.sin(23*a+phase);
   ctx.lineTo(x,base-amp*coastline);
  }
  ctx.lineTo(2048,300);ctx.closePath();ctx.fill();
 }
 ctx.fillStyle='#aacdcb';ctx.fillRect(0,256,2048,256);
});
panorama.wrapS=T.RepeatWrapping;
const sky=mesh(new T.SphereGeometry(128,64,32),new T.MeshBasicMaterial({map:panorama,side:T.BackSide,fog:false,toneMapped:false}));
sky.castShadow=false;sky.receiveShadow=false;

// Map a single bay with a shallow turquoise shelf, deeper blue water and quiet swell.
const waterPrint=printedTexture(1536,1536,ctx=>{
 const water=ctx.createRadialGradient(768,768,45,768,768,700);
 water.addColorStop(0,'#77c7b6');water.addColorStop(.2,'#60b5b0');
 water.addColorStop(.52,'#458f9d');water.addColorStop(1,'#739faa');
 ctx.fillStyle=water;ctx.fillRect(0,0,1536,1536);
 for(let i=0;i<1900;i++){
  const x=rand()*1536,y=rand()*1536,length=4+rand()*34,arc=1+rand()*2.5;
  ctx.strokeStyle=i%4?'rgba(206,238,226,.17)':'rgba(29,104,122,.18)';
  ctx.lineWidth=.7+rand()*1.2;ctx.beginPath();ctx.moveTo(x,y);
  ctx.quadraticCurveTo(x+length*.4,y+arc,x+length,y);ctx.stroke();
 }
});
const sea=mesh(new T.PlaneGeometry(240,240),new T.MeshBasicMaterial({map:waterPrint,toneMapped:false}));
sea.position.y=-5.8;sea.rotation.x=-Math.PI/2;sea.castShadow=false;sea.receiveShadow=false;

// A sandstone arch frames open water between the headlands.
const archPath=new T.CatmullRomCurve3([
 [-7,-2,1],[-6.6,2.1,1.3],[-5.8,5.5,.6],[-4.5,7.2,-.2],[-1.6,8.8,-.8],
 [1.4,9.1,-.3],[3.8,8,.7],[5.7,5.3,1.3],[6.1,2.4,1.7],[6.3,-2,2]
].map(p=>new T.Vector3(...p)));
const archSegments=56,archSides=32;
const archStone=new T.TubeGeometry(archPath,archSegments,1,archSides,false);
const archVertices=archStone.attributes.position,archColors=[];
const sandstone=new T.Color(0xcaa181),wetStone=new T.Color(0x82857c),lichen=new T.Color(0x899168);
for(let i=0;i<=archSegments;i++){
 const t=i/archSegments,center=archPath.getPointAt(t);
 for(let j=0;j<=archSides;j++){
  const k=i*(archSides+1)+j,angle=j/archSides*TAU;
  const offset=new T.Vector3().fromBufferAttribute(archVertices,k).sub(center);
  const ribs=.12*Math.sin(angle*3+t*15)+.075*Math.cos(angle*6-t*24)+.08*Math.sin(t*38);
  const radius=2.05+.58*Math.cos(t*TAU)+ribs;
  offset.multiplyScalar(radius);offset.z*=1.23;
  const point=center.clone().add(offset);
  archVertices.setXYZ(k,point.x,point.y,point.z);
  const patina=T.MathUtils.smoothstep(offset.y/radius,.56,.99)*T.MathUtils.smoothstep(point.y,7,10);
  const tint=sandstone.clone().lerp(wetStone,1-T.MathUtils.smoothstep(point.y,0,3.3)).lerp(lichen,.7*patina);
  tint.multiplyScalar(.96+.095*Math.sin(point.y*4+point.x*.42+Math.sin(point.z))+.06*Math.sin(angle*4+t*22));
  archColors.push(tint.r,tint.g,tint.b);
 }
}
archStone.setAttribute('color',new T.Float32BufferAttribute(archColors,3));archStone.computeVertexNormals();
const seaArch=mesh(archStone,new T.MeshLambertMaterial({vertexColors:true}));
seaArch.position.set(-30,-5.9,-43);seaArch.scale.set(1.3,1.35,1);seaArch.rotation.y=.27;

// Neighboring stacks carry wind-shaped umbrella pines, with warm rock under each grass shelf.
const stackPrint=printedTexture(224,96,ctx=>{
 ctx.fillStyle='#c59064';ctx.fillRect(0,0,224,96);
 // Bedding planes cross the facets. The lowest sandstone stays dark where the surf wets it.
 for(let x=0;x<224;x+=2){
  const a=x/224*TAU;
  for(const [y,depth,color] of [[8,6,'#b47c56'],[22,4,'#d8a173'],[36,12,'#ae7c58'],
   [50,3,'#dfad78'],[59,9,'#b98560'],[74,22,'#947960'],[84,12,'#817467']]){
   const dip=Math.round(2*Math.sin(2*a+y*.08)+2*Math.sin(5*a));
   ctx.fillStyle=color;ctx.fillRect(x,y+dip,2,depth);
  }
 }
 for(let i=0;i<42;i++){
  const x=(i*37)%209,y=6+(i*19)%65;
  ctx.fillStyle=i%3?'#c39269':'#d9a676';ctx.fillRect(x,y,4+i%9,2);
 }
});
const stackInk=new T.MeshLambertMaterial({map:stackPrint});
const stackProfile=[[1.12,-.09],[1.06,.09],[.89,.27],[.94,.32],[.90,.41],
 [.97,.63],[.91,.67],[.97,.81],[1,.94],[1,1]];
const stoneStack=new T.LatheGeometry(stackProfile.map(([radius,y])=>new T.Vector2(radius,y)),36);
const grassShelf=new T.SphereGeometry(1,32,12);
const washPrint=printedTexture(128,128,ctx=>{
 const wash=ctx.createRadialGradient(64,64,41,64,64,63);
 wash.addColorStop(0,'rgba(134,206,181,.5)');wash.addColorStop(.39,'rgba(221,234,212,.78)');
 wash.addColorStop(.51,'rgba(211,232,212,.39)');wash.addColorStop(1,'rgba(103,190,174,0)');
 ctx.fillStyle=wash;ctx.fillRect(0,0,128,128);
});
const washFoam=new T.PlaneGeometry(2,2),washInk=new T.MeshBasicMaterial({map:washPrint,transparent:true,depthWrite:false,toneMapped:false});
const needles=new T.IcosahedronGeometry(1,2);
const leafPositions=needles.attributes.position,leafColors=[];
for(let i=0;i<leafPositions.count;i++){
 const x=leafPositions.getX(i),y=leafPositions.getY(i),z=leafPositions.getZ(i);
 const lobes=1+.06*Math.sin(x*6+z*2)*Math.cos(y*5-z*7);
 leafPositions.setXYZ(i,x*lobes,y*lobes,z*lobes);
 const light=.83+.13*y+.07*Math.cos(x*8+z*3);
 leafColors.push(light*.99,light,light*.93);
}
needles.setAttribute('color',new T.Float32BufferAttribute(leafColors,3));
const foliage=[0x387661,0x468664,0x669664].map(color=>new T.MeshLambertMaterial({color,vertexColors:true}));
for(const [x,z,r,h,lean] of [[-19,-28,5,7,-1],[24,-40,6.4,9,1],[-31,8,4.4,6,-1],[28,13,5.6,8,1],[6,40,5.8,7,-1]]){
 const stack=mesh(stoneStack,stackInk);stack.scale.set(r,h,r*.79);
 stack.position.set(x,sea.position.y,z);
 const foam=mesh(washFoam,washInk);foam.rotation.x=-Math.PI/2;foam.scale.set(r*1.54,r*1.22,1);
 foam.position.set(x,sea.position.y+.04,z);foam.castShadow=false;foam.receiveShadow=false;
 const turf=mesh(grassShelf,0x729c69);turf.scale.set(r*1.03,.42,r*.82);turf.position.set(x,-5.8+h,z);
 const foot=-5.35+h;
 for(const offset of [-.29,.36]){
  const tx=x+r*offset,tz=z+r*.12,scale=offset<0?1.1:.72;
  const crownX=tx+lean*scale,crownY=foot+3.35*scale;
  rod([tx,foot,tz],[crownX,crownY,tz],.17*scale,0x8b523b);
  rod([tx+.55*lean*scale,foot+1.7*scale,tz],[crownX-1.3*scale,crownY-.28*scale,tz],.1*scale,0x8b523b);
  for(const [dx,dy,width,color] of [[-.85,-.24,1.55,foliage[0]],[.62,.1,1.9,foliage[1]],[0,.52,1.46,foliage[2]]]){
   const crown=mesh(needles,color);crown.scale.set(width*scale,.64*scale,width*.78*scale);
   crown.position.set(crownX+dx*scale,crownY+dy*scale,tz);crown.rotation.y=tx+dx;
  }
 }
}
// A pair of anchored lateen boats gives the open water a sense of distance.
const lateen=new T.Shape();lateen.moveTo(-1.45,.62);
lateen.quadraticCurveTo(-.12,1.12,.45,3.9);lateen.quadraticCurveTo(1.37,2.46,1.68,.72);
lateen.quadraticCurveTo(.25,.43,-1.45,.62);
const sailCloth=new T.ShapeGeometry(lateen),hullWood=new T.SphereGeometry(1,16,8);
for(const [x,z,heading,color] of [[6,-33,-.48,0xe9d6af],[-34,12,.72,0xb77561]]){
 const boat=new T.Group();boat.position.set(x,sea.position.y,z);boat.rotation.y=heading;scene.add(boat);
 const hull=mesh(hullWood,0x6d6660,boat);hull.scale.set(1.98,.34,.62);
 rod([.4,0,0],[.4,3.95,0],.04,0x6a6460,boat);
 mesh(sailCloth,new T.MeshLambertMaterial({color,side:T.DoubleSide}),boat);
}
// The harbor beacon doubles as the coastal transmitter.
const beacon=new T.Group();beacon.position.set(-10.5,-1,-16);scene.add(beacon);
for(const [bottom,top,base,height,color] of [[1.3,1.2,-4.8,4.8,0xc48758],[1.08,.91,0,2.1,0xf8e1a7],[.91,.76,2.1,1.8,0xe65331],[.76,.67,3.9,1.2,0xffeaba],[.92,.92,5.1,.18,0x18516c],[.56,.56,5.28,.8,0xf6af3b],[.93,.12,6.08,.64,0x198575]]){
 const band=mesh(new T.CylinderGeometry(top,bottom,height,28),color,beacon);band.position.y=base+height/2;
}
// Brass lantern mullions and a gallery distinguish the beacon from the nearby tree crowns.
const gallery=mesh(new T.TorusGeometry(.96,.038,8,36),0x45646a,beacon);
gallery.rotation.x=Math.PI/2;gallery.position.y=5.61;
for(let i=0;i<8;i++){
 const angle=i/8*TAU,x=Math.cos(angle),z=Math.sin(angle);
 rod([x*.95,5.22,z*.95],[x*.95,5.61,z*.95],.026,0x45646a,beacon);
 rod([x*.56,5.28,z*.56],[x*.56,6.08,z*.56],.035,0x806947,beacon);
}
rod([0,6.7,0],[0,8.4,0],.055,0xffe6a5,beacon);
const pennant=new T.Shape();pennant.moveTo(0,8.4);pennant.lineTo(-1.4,8.03);pennant.lineTo(0,7.77);
mesh(new T.ShapeGeometry(pennant),new T.MeshLambertMaterial({color:0xe5583b,side:T.DoubleSide}),beacon);
// A receiver on the rear grass shelf shows the three channels physically coming on air.
const consoleFace=printedTexture(512,128,ctx=>{
 ctx.fillStyle='#154765';ctx.fillRect(0,0,512,128);
 ctx.fillStyle='#31af98';ctx.fillRect(10,9,492,3);ctx.fillRect(10,116,492,3);
 ctx.fillStyle='#ffda67';ctx.font='bold 36px monospace';ctx.fillText('97.3 FM',20,60);
 ctx.fillStyle='#fbf1c6';ctx.font='bold 17px monospace';ctx.fillText('ACORN OVERDRIVE',20,92);
 ctx.font='bold 14px monospace';
 ['KICK','BASS','MELODIE'].forEach((word,i)=>ctx.fillText(word,228+i*90,98));
});
box(6.8,1.7,.8,0x15506b,-2.3,.63,-9.35);
const stationSign=mesh(new T.PlaneGeometry(6.65,1.62),new T.MeshBasicMaterial({map:consoleFace}));
stationSign.position.set(-2.3,.65,-8.935);
const channelLamps=[0xffc568,0x78dbcb,0xf4bbd7].map((color,i)=>{
 const material=new T.MeshBasicMaterial({color:0x455561,toneMapped:false});
 const lamp=box(.40,.23,.05,material,-2.35+i*1.17,.77,-8.89);
 return {lamp,color};
});
const bassIndicator=document.querySelector('#broadcastLayers [data-layer=bass]');
// The service counter and the close-up share one animated illustration.
const beachBarCanvas=$('beachBarCanvas'),bartenderCanvas=document.createElement('canvas');
const drawBeachBar=createBeachBarIllustration(beachBarCanvas,bartenderCanvas);
const beachBarTexture=new T.CanvasTexture(bartenderCanvas);
beachBarTexture.colorSpace=T.SRGBColorSpace;
const shop=new T.Group();scene.add(shop);shop.position.set(3.55,2.5,-16.5);
const timber=0xab7750,seaGreen=0x427a71;
const dockBoards=printedTexture(256,128,ctx=>{
 ctx.fillStyle='#bd925f';ctx.fillRect(0,0,256,128);
 for(let y=0;y<128;y+=16){
  ctx.fillStyle='#936f51';ctx.fillRect(0,y,256,2);
  ctx.fillStyle='#d9ad77';ctx.fillRect(17*y%77,y+6,125,1);
 }
});
const dockWood=new T.MeshLambertMaterial({map:dockBoards});
box(7.45,.28,4.4,dockWood,0,-2.37,-1.35,shop);
const canopyPitch=.107,canopyY=2.32,canopyZ=-1.38;
for(const z of [-3.17,.42]){
 const underside=canopyY-Math.tan(canopyPitch)*(z-canopyZ)-.045/Math.cos(canopyPitch);
 const beam=box(6.7,.15,.18,seaGreen,0,underside-.073,z,shop);
 beam.rotation.x=canopyPitch;
 const postBase=-2.25,postTop=underside-.14;
 for(const x of [-3.22,3.22]){
  rod([x,-8.7,z],[x,-2.3,z],.18,timber,shop);
  box(.14,postTop-postBase,.14,timber,x,(postTop+postBase)/2,z,shop);
 }
}
for(const x of [-3.22,3.22]){
 rod([x,-5.15,-3.17],[x,-2.48,.42],.11,timber,shop);
 rod([x,-5.15,.42],[0,-2.48,.42],.11,timber,shop);
}
// A pitched canvas canopy sails past the posts on all four sides.
for(let i=0;i<11;i++){
 const x=(i-5)*.66,color=i%2?0xe7cda4:0xc77c65;
 const stripe=box(.66,.09,4.68,color,x,canopyY,canopyZ,shop);
 stripe.rotation.x=canopyPitch;
 box(.66,.23,.08,color,x,1.98,.94,shop);
}
for(const x of [-1.64,1.64])rod([x,1.94,.75],[x,2.06,.75],.025,timber,shop);
const barSign=printedTexture(512,88,ctx=>{
 ctx.fillStyle='#285b59';ctx.fillRect(0,0,512,88);
 ctx.strokeStyle='#d9bb83';ctx.lineWidth=3;ctx.strokeRect(5,5,502,78);
 ctx.fillStyle='#ffebbd';ctx.textAlign='center';ctx.font='bold 50px Georgia, serif';
 ctx.fillText('Brandungsbar',256,61);
 for(const x of [44,468]){
  ctx.fillStyle='#ebb76c';ctx.beginPath();ctx.arc(x,45,15,0,TAU);ctx.fill();
  ctx.fillStyle='#f7dba4';ctx.fillRect(x-11,44,22,2);ctx.fillRect(x-1,34,2,22);
 }
});
box(4.02,.69,.13,timber,0,1.61,.75,shop);
const shopSign=mesh(new T.PlaneGeometry(3.98,.67),new T.MeshBasicMaterial({map:barSign}),shop);
shopSign.position.set(0,1.61,.825);
const beachBarNight=new T.Color(0xbabeb2),beachBarWarm=new T.Color(0xffe2b7);
const bartender=mesh(new T.PlaneGeometry(4.8,3.2),new T.MeshBasicMaterial({map:beachBarTexture,color:beachBarNight,alphaTest:.35,side:T.DoubleSide}),shop);
bartender.name='Brandungsbar bartender';
bartender.position.set(0,-.41,-.14);
bartender.castShadow=false;
box(5.7,.83,1.1,seaGreen,0,-1.79,-.28,shop);
box(5.95,.15,1.37,dockWood,0,-1.29,-.13,shop);
const boardShape=new T.Shape();
boardShape.moveTo(0,1.42);boardShape.bezierCurveTo(.6,.94,.51,-.63,.23,-1.35);
boardShape.quadraticCurveTo(0,-1.18,-.23,-1.35);
boardShape.bezierCurveTo(-.51,-.63,-.6,.94,0,1.42);
const surfboard=new T.Group();surfboard.position.set(-2.63,-.78,.54);surfboard.rotation.z=-.19;shop.add(surfboard);
mesh(new T.ExtrudeGeometry(boardShape,{depth:.07,bevelEnabled:false}),0xe6c28a,surfboard);
box(.045,2.48,.012,0x957253,0,-.03,.079,surfboard);
for(const y of [.05,.20])box(.80,.065,.012,seaGreen,0,y,.085,surfboard);
const fruitSkin=new T.SphereGeometry(.14,12,8);
for(const [x,y,z] of [[2.08,-1.09,-.04],[2.28,-1.09,.08],[2.48,-1.09,-.06],[2.27,-.91,-.03]]){
 const fruit=mesh(fruitSkin,0xd99b49,shop);fruit.position.set(x,y,z);
}
const beachBarMixes={
 shake:{trick:'Hand Tap',reply:'Hör mal, sogar das Eis hält den Takt!',recordingKey:'acorn-overdrive-bakery-knead'},
 pour:{trick:'Tail Whip',reply:'Ein Wirbel mit Limette für dich, Juno!',recordingKey:'acorn-overdrive-bakery-shuffle'}
};
const beachBar={served:new Set(),pose:'waiting',bankedAt:0,initialWarmth:0,bassStart:0,visualStart:0,previousBass:'pending'};
let beachBarDrawnPose=null,beachBarFrame=-1;
function barWarmth(age){
 if(beachBar.pose==='waiting'||age>=8)return 0;
 if(reducedMotion)return 1;
 const fadeOut=1-T.MathUtils.smoothstep(age,7.2,8);
 return lerp(beachBar.initialWarmth,1,T.MathUtils.smoothstep(age,0,.35))*fadeOut;
}
function barRequest(){
 if(beachBar.served.size===2)return 'Beide Drinks serviert. Spiel deinen Lieblingsmix!';
 if(beachBar.served.has('shake'))return 'Noch ein Tail Whip? Beim Abheben T / TAIL antippen.';
 if(beachBar.served.has('pour'))return 'Noch ein Hand Tap? Vor der Kante D / HAND antippen.';
 return 'Ein Hand Tap oder ein Tail Whip für meinen Mix?';
}
function renderBeachBar(){
 const age=clock-beachBar.bankedAt;
 const reacting=beachBar.pose!=='waiting'&&age<8;
 const pose=reacting?beachBar.pose:'waiting',feed=$('beachBarFeed');
 const hidden=mode!=='beachBar'||state!=='playing';
 if(feed.hidden!==hidden)feed.hidden=hidden;
 if(feed.dataset.pose!==pose)feed.dataset.pose=pose;
 bartender.material.color.lerpColors(beachBarNight,beachBarWarm,barWarmth(age));
 if(pose===beachBarDrawnPose&&(state!=='playing'||reducedMotion))return;
 // The audio clock gives the beat actually reaching the speakers. Muted play
 // uses the same bar offset on the ride clock.
 const beat=reacting?(audio?.ctx.state==='running'
  ? (audio.step+(audio.ctx.currentTime-audio.next)/RADIO_TICK-beachBar.bassStart)/4
  : (clock-beachBar.visualStart)/(4*RADIO_TICK)):0;
 // A single quiet blink every four seconds needs only two idle texture updates.
 const frame=reacting?Math.floor(Math.max(0,beat)*8):Number(!reducedMotion&&clock%4>3.83);
 if(frame===beachBarFrame&&pose===beachBarDrawnPose)return;
 if(pose!==beachBarDrawnPose)$('beachBarReply').textContent=reacting?beachBarMixes[pose].reply:barRequest();
 beachBarDrawnPose=pose;beachBarFrame=frame;
 drawBeachBar(pose,frame/8,reducedMotion);beachBarTexture.needsUpdate=true;
}
const tailButtonHint=document.querySelector('#touch [data-key="KeyT"] small');
const CREW={land:1.4,grind:.9,landReward:750,grindReward:1000,lanes:[3.6,-3.6,1.7,-1.7,0]};
const spotMarker=new T.Group();scene.add(spotMarker);const spotMaterial=new T.MeshBasicMaterial({color:0x88ffdf,transparent:true,opacity:.88,side:T.DoubleSide,depthWrite:false});for(const x of [-7.015,7.015]){const ring=mesh(new T.RingGeometry(.6,.66,36),spotMaterial,spotMarker);ring.rotation.y=Math.PI/2;ring.position.set(x,H+.02,0)}
// Juno faces +Z. Both rigs use the same costume, head and boot meshes.
const RIDER={ink:0x20182d,fur:0xc96433,apricot:0xe38848,cream:0xffdfab,jacket:0xffeec4,red:0xf22c28,
 denim:0x163983,shirt:0x17224b,pad:0x1a2852,leather:0xffedbd,welt:0xbf3927,metal:0x526c87,amber:0xffa21b};
const BODY_LIFT=-.09;
// Fur, textile and moulded plastic use broad highlights that remain stable in motion.
const riderColors=new Map();
function riderMat(color){
 if(typeof color!=='number')return color;
 if(!riderColors.has(color)){
  const metal=color===RIDER.metal;
  riderColors.set(color,new T.MeshStandardMaterial({color,roughness:metal?.36:.78,metalness:metal?.55:0}));
 }
 return riderColors.get(color);
}
const riderSphere=new T.SphereGeometry(1,28,20);
function oval(parent,color,x,y,z,rx,ry,rz){
 const part=mesh(riderSphere,riderMat(color),parent);part.scale.set(rx,ry,rz);part.position.set(x,y,z);return part;
}
function riderPrint(draw,roughness=.75){
 const map=printedTexture(1024,512,ctx=>{ctx.scale(2,2);draw(ctx)});
 map.magFilter=T.LinearFilter;
 return new T.MeshStandardMaterial({map,roughness});
}
// Each horizontal pattern station specifies height, half width, half depth and forward offset.
// A round lathe alone cannot narrow a jaw, project a boot toe or fit a jacket across shoulders.
function tailored(parent,material,profile,segments=28){
 // Return each exposed end to the axis. Duplicate its edge so a flat sole or
 // sleeve end has its own normals without flattening the side of the garment.
 const first=profile[0],lastRow=profile[profile.length-1];
 const rows=[
  ...(first[1]?[[first[0],0,0,first[3]],first]:[]),
  ...profile,
  ...(lastRow[1]?[lastRow,[lastRow[0],0,0,lastRow[3]]]:[])
 ];
 const shape=new T.LatheGeometry(rows.map(([y,x])=>new T.Vector2(x,y)),segments,-Math.PI);
 const pos=shape.attributes.position,uv=shape.attributes.uv;
 const bottom=rows[0][0],height=rows[rows.length-1][0]-bottom;
 for(let i=0;i<pos.count;i++){
  const [y,rx,rz,z=0]=rows[i%rows.length];
  pos.setZ(i,(rx?pos.getZ(i)/rx:0)*rz+z);
  uv.setY(i,(y-bottom)/height);
 }
 shape.computeVertexNormals();
 // The texture seam is behind the model. Join its duplicated lighting normals.
 const normals=shape.attributes.normal,normal=new T.Vector3(),other=new T.Vector3();
 for(let i=0;i<rows.length;i++){
  const last=segments*rows.length+i;
  normal.fromBufferAttribute(normals,i).add(other.fromBufferAttribute(normals,last)).normalize();
  normals.setXYZ(i,normal.x,normal.y,normal.z);normals.setXYZ(last,normal.x,normal.y,normal.z);
 }
 // All angular copies of a pole meet at one point.
 for(let i=0;i<pos.count;i+=rows.length){
  normals.setXYZ(i,0,-1,0);normals.setXYZ(i+rows.length-1,0,1,0);
 }
 return mesh(shape,riderMat(material),parent);
}
function fillEllipse(ctx,color,x,y,rx,ry,angle=0){
 ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,TAU);ctx.fill();
}
const helmetPrint=riderPrint(ctx=>{
 const lacquer=ctx.createLinearGradient(0,0,0,256);
 lacquer.addColorStop(0,'#ff5940');lacquer.addColorStop(.55,'#e4362d');lacquer.addColorStop(1,'#92232e');
 ctx.fillStyle=lacquer;ctx.fillRect(0,0,512,256);
 for(const x of [0,256,512]){
  ctx.fillStyle='#ffd58b';ctx.fillRect(x-24,0,48,256);
  ctx.fillStyle='#fff4cb';ctx.fillRect(x-18,0,30,256);
 }
 for(const side of [-1,1]){
  for(const [x,y] of [[53,122],[152,101]]){
   fillEllipse(ctx,'#ff8838',256+side*x,y+7,12,29,-side*.43);
   fillEllipse(ctx,'#291d37',256+side*x,y,10,28,-side*.43);
  }
  ctx.fillStyle='#ff7140';ctx.fillRect(256+side*89-23,58,46,8);
 }
 ctx.fillStyle='#9f202c';ctx.fillRect(0,225,512,31);
});
// Project the iris over one closed cornea. Its silhouette, lids and pupil share one depth surface.
helmetPrint.roughness=.34;
const eyePrint=riderPrint(ctx=>{
 const lid=ctx.createLinearGradient(0,0,0,256);
 lid.addColorStop(0,'#492921');lid.addColorStop(.45,'#693521');lid.addColorStop(1,'#ae673e');
 ctx.fillStyle=lid;ctx.fillRect(0,0,512,256);
 fillEllipse(ctx,'#fff0d6',254,130,229,108,-.05);
 fillEllipse(ctx,'#443027',279,127,157,110);
 const iris=ctx.createLinearGradient(0,18,0,235);
 iris.addColorStop(0,'#382528');iris.addColorStop(.48,'#77412c');iris.addColorStop(1,'#de9b53');
 fillEllipse(ctx,iris,279,127,147,101);
 fillEllipse(ctx,'#201c23',282,124,103,90);
 fillEllipse(ctx,'#fff7dc',237,81,35,23);
 fillEllipse(ctx,'#fee9c5',326,157,12,8);
},.48);
const cornea=new T.SphereGeometry(1,36,24);
for(let i=0;i<cornea.attributes.position.count;i++){
 const points=cornea.attributes.position;
 cornea.attributes.uv.setXY(i,.5+.5*points.getX(i),.5+.5*points.getY(i));
}
const headModel=new T.Group();headModel.name='rider-head';headModel.scale.set(1.32,1.27,1.30);
{
 const coat=riderPrint(ctx=>{
  const cheek=ctx.createLinearGradient(59,0,452,0);
  for(const [at,color] of [[0,'#b65a2e'],[.18,'#ce713a'],[.29,'#de8d4e'],[.38,'#efb87e'],
   [.5,'#f5cf98'],[.62,'#efb87e'],[.71,'#de8d4e'],[.82,'#ce713a'],[1,'#b65a2e']])cheek.addColorStop(at,color);
  ctx.fillStyle=cheek;ctx.fillRect(0,0,512,256);
  // The cheek lightens toward the muzzle. At the nape all sides meet in red fur.
  const nape=ctx.createLinearGradient(0,160,0,251);
  nape.addColorStop(0,'rgba(185,91,45,0)');nape.addColorStop(1,'#b95b2d');
  ctx.fillStyle=nape;ctx.fillRect(0,160,512,96);
  for(let i=0;i<96;i++){
   const x=i*83%512,y=i*47%256,flow=x<256?1:-1;
   ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+flow*3,y+8,x+flow*(6+i%7),y+18+i%9);
   ctx.quadraticCurveTo(x+flow,y+7,x,y);ctx.fillStyle='rgba(255,205,146,.15)';ctx.fill();
  }
 });
 const skull=tailored(headModel,coat,[[-.169,0,0],[-.165,.039,.056],[-.145,.12,.119],[-.10,.176,.164],[-.025,.205,.179],
  [.057,.204,.159],[.128,.169,.124,.003],[.18,.105,.077,.02],[.202,.045,.048,.026],[.219,.029,.031,.026],[.229,0,0,.027]],40);
 skull.rotation.x=Math.PI/2;skull.name='squirrel-face';
 oval(headModel,RIDER.cream,0,-.090,.136,.118,.082,.091);
 oval(headModel,0x68312b,0,-.103,.202,.061,.029,.028);
 const tooth=box(.030,.026,.017,riderMat(0xfff6da),0,-.118,.225,headModel);tooth.rotation.x=.12;
 for(const side of [-1,1]){
  const muzzle=oval(headModel,RIDER.cream,side*.063,-.065,.181,.09,.064,.071);muzzle.name='squirrel-muzzle';
  const smile=[[.018,-.111,.222],[.055,-.117,.221],[.088,-.111,.225],[.118,-.099,.225],[.137,-.083,.218]];
  mesh(new T.TubeGeometry(new T.CatmullRomCurve3(smile.map(([x,y,z])=>new T.Vector3(side*x,y,z))),10,.0038,6,false),riderMat(0x84412c),headModel);
  for(const [x,y,z] of [[.082,-.063,.249],[.101,-.072,.24],[.113,-.055,.239]])
   oval(headModel,0x97462c,side*x,y,z,.005,.005,.005);
  const eye=mesh(cornea,eyePrint,headModel);eye.name='squirrel-eye';
  eye.scale.set(-side*.078,.058,.020);eye.position.set(side*.120,.035,.160);
  eye.rotation.set(-.03,side*.70,side*.09,'YXZ');
  const brow=oval(headModel,0x97502e,side*.118,.093,.147,.063,.012,.017);
  brow.rotation.set(0,side*.70,-side*.14,'YXZ');
  const ear=new T.Group();ear.position.set(side*.125,.144,-.052);ear.rotation.set(-.16,side*.33,-side*.22);
  ear.scale.set(side,1.13,1);headModel.add(ear);
  const pinna=tailored(ear,0xd65923,[[0,.043,.037],[.035,.065,.045],[.085,.060,.041,-.004],
   [.139,.044,.031,-.011],[.190,.028,.021,-.018],[.238,.001,.001,-.025]],16);pinna.name='squirrel-ear';
  const lining=tailored(ear,0xffb477,[[.024,.004,.003],[.048,.043,.012],[.084,.038,.011,-.001],
   [.126,.030,.008,-.006],[.171,.014,.005,-.009],[.199,0,0,-.013]],16);lining.position.z=.033;
  // The short outer ear pencil splits into two tips, with volume from all camera angles.
  for(const [x,y,length,tilt] of [[.025,.128,.108,-.23],[-.021,.142,.078,.15]]){
   const pencil=tailored(ear,0xad4424,[[0,.022,.020],[.023,.024,.019],[length,0,0,-.014]],12);
   pencil.position.set(x,y,-.017);pencil.rotation.z=tilt;
  }
 }
 const nose=tailored(headModel,0x41282a,[[-.028,.004,.009],[-.018,.025,.021],[-.004,.043,.030],
  [.009,.045,.028],[.019,.037,.024],[.024,.018,.013],[.025,.001,.001]],28);
 nose.position.set(0,-.033,.247);nose.name='squirrel-nose';
 const rim=tailored(headModel,RIDER.ink,[[.077,.202,.194,-.014],[.084,.221,.214,-.013],[.099,.221,.214,-.013],[.103,.218,.211,-.013]],40);
 const helmet=tailored(headModel,helmetPrint,[[.103,.218,.211,-.013],[.119,.219,.211,-.014],
  [.168,.201,.199,-.020],[.205,.17,.168,-.024],[.230,.124,.135,-.027],[.251,.062,.073,-.028],[.256,0,0,-.028]],40);
 helmet.name='vented-helmet';rim.rotation.x=helmet.rotation.x=-.055;rim.position.y=helmet.position.y=.027;
 for(const side of [-1,1]){
  const cup=oval(headModel,RIDER.ink,side*.198,.025,-.039,.024,.067,.054);
  cup.rotation.x=-.16;
  oval(headModel,0xeb4429,side*.213,.031,-.039,.020,.054,.045);
  oval(headModel,0xffcb61,side*.229,.031,-.039,.009,.027,.026);
  rod([side*.196,-.012,-.034],[side*.115,-.136,.053],.010,riderMat(RIDER.ink),headModel);
 }
}
const jacketPrint=riderPrint(ctx=>{
 ctx.fillStyle='#ffebbd';ctx.fillRect(0,0,512,256);
 ctx.fillStyle='#e9392b';ctx.fillRect(0,0,512,69);
 ctx.fillStyle='#152d60';ctx.fillRect(0,179,512,52);
 ctx.fillStyle='#faac32';ctx.fillRect(0,187,512,12);
 ctx.fillStyle='#ffecd1';ctx.fillRect(0,212,512,6);
 ctx.fillStyle='#1b2751';ctx.beginPath();ctx.moveTo(198,0);ctx.lineTo(314,0);ctx.lineTo(256,92);ctx.closePath();ctx.fill();
 // The same lightning patch is legible from either side of the riding stance.
 for(const x of [30,153,291,414]){
  ctx.fillStyle='#df2d24';ctx.fillRect(x,89,64,64);
  ctx.fillStyle='#fff4cf';ctx.beginPath();ctx.moveTo(x+31,96);ctx.lineTo(x+52,96);ctx.lineTo(x+38,113);
  ctx.lineTo(x+51,113);ctx.lineTo(x+19,146);ctx.lineTo(x+25,125);ctx.lineTo(x+14,125);ctx.closePath();ctx.fill();
 }
});
const torsoModel=new T.Group();torsoModel.name='courier-jacket';
{
 tailored(torsoModel,RIDER.shirt,[[-.28,.135,.105],[-.25,.153,.124],[-.125,.16,.116],[.1,.20,.139],[.196,.1,.096],[.22,.069,.066]]);
 tailored(torsoModel,jacketPrint,[[-.19,.15,.118],[-.183,.177,.137],[-.144,.188,.14],[-.051,.193,.137],
  [.046,.211,.158,.012],[.129,.234,.15,.004],[.168,.22,.128],[.201,.128,.096],[.21,.076,.076]],32);
 const ruff=tailored(torsoModel,RIDER.cream,[[.159,.035,.047,.045],[.174,.095,.083,.03],[.192,.146,.125,.015],
  [.21,.153,.128,.013],[.249,.119,.104,.013],[.295,.108,.1,.01],[.326,.083,.083,.007]]);
 ruff.name='squirrel-ruff';
 const radio=box(.122,.174,.068,0x383746,.13,-.083,-.117,torsoModel);radio.name='station-radio';radio.rotation.z=.07;
 for(const y of [-.044,-.029,-.014])box(.084,.005,.003,0x888375,0,y,-.035,radio);
 const dial=riderPrint(ctx=>{ctx.fillStyle='#e6b368';ctx.fillRect(0,0,512,256);ctx.fillStyle='#382f34';ctx.font='bold 172px monospace';ctx.fillText('97.3',39,184)});
 const display=mesh(new T.PlaneGeometry(.095,.048),dial,radio);display.position.set(0,.042,-.035);display.rotation.y=Math.PI;
}
const hipModel=new T.Group();
tailored(hipModel,RIDER.denim,[[-.102,.13,.111],[-.075,.211,.165,-.015],[-.009,.219,.172,-.009],[.068,.181,.139],[.118,.154,.116],[.123,.113,.09]]);
tailored(hipModel,0x295797,[[.066,.182,.14],[.098,.164,.125],[.102,.162,.124]]);
// The plume follows one curved spine from the sacrum to its fine, hooked tip.
// A TubeGeometry provides moving cross-section frames, widened across the bushy middle.
const tailRoot=new T.Group();tailRoot.name='squirrel-tail';tailRoot.position.set(0,-.018,-.12);hipModel.add(tailRoot);
const brushSkin=(()=>{
 const centers=[[0,0,0],[-.015,-.039,-.16],[-.045,.015,-.33],[-.076,.159,-.49],[-.11,.42,-.58],
  [-.122,.70,-.61],[-.115,.89,-.518],[-.104,.968,-.352],[-.094,.94,-.238],[-.085,.806,-.175]];
 const curve=new T.CatmullRomCurve3(centers.map(v=>new T.Vector3(...v)));
 const sections=80,sides=32;
 const plume=new T.TubeGeometry(curve,sections,1,sides,false),p=plume.attributes.position;
 const radii=[.043,.08,.145,.207,.26,.275,.266,.239,.197,.14,.068,0];
 const tint=riderPrint(ctx=>{
  const fur=ctx.createLinearGradient(0,0,512,0);
  for(const [at,color] of [[0,'#894128'],[.22,'#b75831'],[.56,'#cb6c3c'],[.8,'#da864b'],[.94,'#efb47d'],[1,'#f7cb93']])
   fur.addColorStop(at,color);
  ctx.fillStyle=fur;ctx.fillRect(0,0,512,256);
  // Long guard hairs travel along the curl. The same strokes wrap across the back seam.
  for(let i=0;i<86;i++){
   const x=(i*97%603)-91,y=i*83%256,length=38+i*37%79,bend=7*Math.sin(i*1.8);
   for(const tile of [-256,0,256]){
    ctx.beginPath();ctx.moveTo(x,y+tile);
    ctx.bezierCurveTo(x+length*.3,y+tile+bend-3,x+length*.66,y+tile+bend+2,x+length,y+tile-4);
    ctx.quadraticCurveTo(x+length*.58,y+tile+bend+8,x,y+tile);
    ctx.fillStyle=i%3===0?'rgba(102,49,35,.13)':'rgba(255,207,146,.22)';ctx.fill();
   }
  }
 });
 // TubeGeometry's horizontal UV follows the brush from the hip to its tip.
 tint.emissiveMap=printedTexture(64,1,ctx=>{
  const tip=ctx.createLinearGradient(38,0,52,0);
  tip.addColorStop(0,'black');tip.addColorStop(1,'white');
  ctx.fillStyle=tip;ctx.fillRect(0,0,64,1);
 });
 tint.emissive.setHex(0xffa73b);tint.emissiveIntensity=0;
 const center=new T.Vector3(),point=new T.Vector3(),indices=[],weights=[];
 // Equal arc-length joints preserve the length of the brush as its curl opens.
 const segments=12,joints=[],headings=[];
 for(let j=0;j<=segments;j++){
  joints.push(curve.getPointAt(j/segments));
  if(j){
   const delta=point.subVectors(joints[j],joints[j-1]);
   let angle=Math.atan2(delta.y,-delta.z);
   if(j>1 && angle<headings[j-2]-Math.PI)angle+=TAU;
   headings.push(angle);
  }
 }
 for(let i=0;i<=sections;i++){
  const t=i/sections,f=t*(radii.length-1),k=Math.min(radii.length-2,Math.floor(f));
  const radius=lerp(radii[k],radii[k+1],f-k);
  const joint=Math.min(segments-1,Math.floor(t*segments)),blend=t*segments-joint;
  curve.getPointAt(t,center);
  for(let j=0;j<=sides;j++){
   const angle=j/sides*TAU,n=i*(sides+1)+j;
   // Three overlapping locks break up the outer contour without moving the skeleton.
   const lock=(t*3.6+.14*Math.cos(angle*3))%1;
   const tuft=Math.max(0,1-Math.abs(lock-.72)/.23)*Math.sin(Math.PI*t);
   const brush=1+.027*Math.cos(angle*5+t*4)+.085*tuft;
   point.fromBufferAttribute(p,n).sub(center).multiplyScalar(radius*brush);
   point.x*=.83;point.add(center);p.setXYZ(n,point.x,point.y,point.z);
   indices.push(joint,joint+1,0,0);weights.push(1-blend,blend,0,0);
  }
 }
 plume.computeVertexNormals();
 const normals=plume.attributes.normal,firstNormal=new T.Vector3(),lastNormal=new T.Vector3();
 for(let i=0;i<=sections;i++){
  const first=i*(sides+1),last=first+sides;
  firstNormal.fromBufferAttribute(normals,first).add(lastNormal.fromBufferAttribute(normals,last)).normalize();
  normals.setXYZ(first,firstNormal.x,firstNormal.y,firstNormal.z);
  normals.setXYZ(last,firstNormal.x,firstNormal.y,firstNormal.z);
 }
 plume.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
 plume.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 return {plume,tint,joints,headings};
})();
const bootModel=new T.Group();bootModel.name='quad-skate';
{
 // One continuous last carries the cuff, toe, welt and lace artwork.
 const upper=riderPrint(ctx=>{
  ctx.fillStyle='#ffebca';ctx.fillRect(0,0,512,256);
  ctx.fillStyle='#24344c';ctx.fillRect(0,0,512,20);ctx.fillRect(0,231,512,25);
  ctx.fillStyle='#cd4134';ctx.fillRect(0,20,512,42);ctx.fillRect(0,214,512,17);
  for(const side of [-1,1]){
   ctx.save();ctx.translate(256,0);ctx.scale(side,1);
   ctx.fillStyle='#ce4434';ctx.beginPath();ctx.moveTo(36,184);ctx.bezierCurveTo(105,151,116,107,177,88);
   ctx.lineTo(186,104);ctx.quadraticCurveTo(125,135,100,166);ctx.lineTo(36,195);ctx.fill();
   ctx.fillStyle='#dfa15a';ctx.fillRect(105,186,69,7);
   for(const y of [77,104,131,157]){
    fillEllipse(ctx,'#705744',34,y,8,7);
    ctx.strokeStyle='#e4b779';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(35,y);
    ctx.lineTo(-34,y+20);ctx.stroke();
   }
   ctx.restore();
  }
 },.61);
 tailored(bootModel,upper,[[-.08,.076,.163,.025],[-.071,.108,.197,.039],[-.050,.112,.202,.04],
  [-.027,.111,.200,.042],[.001,.111,.195,.040],[.026,.105,.179,.031],[.046,.099,.146,.012],
  [.066,.091,.116,-.009],[.098,.083,.095,-.032],[.123,.086,.096,-.033],[.151,.086,.09,-.035],
  [.167,.078,.084,-.035]],40);
 const plate=box(.077,.017,.238,riderMat(RIDER.metal),0,-.083,.005,bootModel);plate.name='skate-plate';
 // Each wheel is turned as one piece around its axle, including rounded shoulders, recessed core and axle nut.
 const section=[[0,-.023],[.010,-.023],[.012,-.018],[.024,-.018],[.028,-.023],[.043,-.023],[.05,-.019],
  [.052,-.013],[.052,.013],[.05,.019],[.043,.023],[.028,.023],[.024,.018],[.012,.018],[.010,.023],[0,.023]];
 const tire=new T.LatheGeometry(section.map(([r,y])=>new T.Vector2(r,y)),32);
 const colors=[],tone=new T.Color();
 for(let i=0;i<tire.attributes.position.count;i++){
  const radius=section[i%section.length][0];
  tone.setHex(radius<=.01?0xffdf8d:radius<=.024?0x272243:radius<=.028?0xffe4a2:RIDER.amber);
  colors.push(tone.r,tone.g,tone.b);
 }
 tire.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const urethane=new T.MeshStandardMaterial({vertexColors:true,roughness:.54});
 for(const z of [-.093,.107]){
  const truck=new T.Group();truck.position.set(0,-.128,z);truck.name='skate-truck';bootModel.add(truck);
  const cushion=mesh(new T.CylinderGeometry(.023,.027,.031,12),0x815f4e,truck);cushion.position.y=.025;
  const axle=mesh(new T.CylinderGeometry(.012,.012,.194,16),riderMat(RIDER.metal),truck);axle.rotation.z=Math.PI/2;axle.name='truck-axle';
  oval(truck,RIDER.metal,0,.002,0,.078,.021,.022);
  for(const side of [-1,1]){
   const wheel=mesh(tire,urethane,truck);wheel.rotation.z=Math.PI/2;wheel.position.x=side*.091;wheel.name='skate-wheel';
  }
 }
 rod([0,-.077,.125],[0,-.128,.16],.011,RIDER.metal,bootModel);
 const stopper=mesh(new T.CylinderGeometry(.022,.032,.033,16),0x463c3d,bootModel);
 stopper.name='toe-stop';stopper.rotation.x=-.53;stopper.position.set(0,-.133,.164);
}
const bootCuff=new T.Vector3(0,.106,-.038);
function cuffPosition(shoe){return bootCuff.clone().applyQuaternion(shoe.quaternion).add(shoe.position).toArray()}
function quadSkate(parent){const boot=bootModel.clone();parent.add(boot);return boot}
const skater=new T.Group();scene.add(skater);const yaw=new T.Group();skater.add(yaw);
const flipPivot=new T.Group();flipPivot.position.y=1.0;yaw.add(flipPivot);
const body=new T.Group();body.position.y=BODY_LIFT-1.0;flipPivot.add(body);
const hips=hipModel.clone(),torso=torsoModel.clone(),head=headModel.clone();body.add(hips,torso,head);
hips.position.y=.84;torso.position.y=1.17;head.position.set(0,1.56,.026);
// Bone-local Y runs from the proximal joint (-.5) to the distal joint (+.5).
const thighModel=new T.Group(),calfModel=new T.Group(),upperArmModel=new T.Group(),forearmModel=new T.Group();
tailored(thighModel,RIDER.fur,[[-.5,.084,.096],[-.27,.103,.109],[.03,.096,.1],[.31,.082,.087],[.52,.073,.08]]);
tailored(thighModel,RIDER.denim,[[-.57,.079,.088],[-.42,.124,.138,-.008],[-.16,.125,.139,-.006],[.075,.102,.11],[.11,.102,.109]]);
tailored(thighModel,0x3f7db8,[[.04,.105,.114],[.105,.103,.111],[.123,.099,.107]]);
tailored(calfModel,RIDER.fur,[[-.53,.073,.076],[-.34,.081,.079],[-.08,.078,.085,-.009],[.18,.064,.072,-.006],[.5,.05,.055]]);
tailored(upperArmModel,RIDER.fur,[[-.52,.062,.068],[-.33,.074,.078],[.03,.067,.072,.004],
 [.19,.067,.068,.006],[.36,.056,.058],[.53,.049,.052]]);
tailored(upperArmModel,RIDER.red,[[-.64,.021,.025],[-.58,.053,.057],[-.49,.072,.076],
 [-.37,.084,.089],[-.25,.086,.088],[-.18,.085,.087]]);
tailored(upperArmModel,RIDER.jacket,[[-.18,.085,.087],[-.09,.086,.084],[.095,.078,.075],
 [.121,.079,.076],[.146,.074,.073]]);
tailored(forearmModel,RIDER.fur,[[-.55,.046,.05],[-.37,.049,.056,-.005],[-.19,.06,.064,-.014],
 [-.03,.06,.061,-.01],[.16,.048,.048,-.005],[.35,.036,.034],[.51,.032,.027]]);
tailored(forearmModel,RIDER.pad,[[-.55,.052,.056],[-.46,.061,.067,-.006],[-.29,.063,.07,-.009],
 [-.18,.063,.07,-.01]]);
oval(forearmModel,0x394d75,0,-.39,-.039,.055,.147,.038);
tailored(forearmModel,RIDER.pad,[[.264,.043,.044],[.29,.044,.044],[.426,.037,.038]]);
const handModel=new T.Group();handModel.name='squirrel-paw';
{
 oval(handModel,RIDER.fur,0,.045,.002,.053,.062,.035);
 oval(handModel,0x945438,0,.040,.026,.026,.024,.009).name='paw-pad';
 for(const [x,length] of [[-.03,.033],[-.011,.045],[.012,.044],[.032,.031]]){
  const toe=oval(handModel,RIDER.apricot,x*1.13,.081,.012,.017,length,.019);
  toe.rotation.x=.32;toe.rotation.z=-x*3;
  oval(handModel,0x8e5036,x,.087,.027,.009,.011,.006);
 }
 const thumb=oval(handModel,RIDER.fur,-.039,.042,.017,.017,.028,.018);thumb.rotation.z=.46;
}
const handOnArm=new WeakMap();
function limb(model,parent,side=1){
 const part=model.clone();parent.add(part);
 if(model===forearmModel){
  const hand=handModel.clone();hand.scale.x=side;parent.add(hand);handOnArm.set(part,hand);
 }
 return part;
}
const legLU=limb(thighModel,body),legRU=limb(thighModel,body),legLL=limb(calfModel,body),legRL=limb(calfModel,body);
const armLU=limb(upperArmModel,body),armRU=limb(upperArmModel,body),armLL=limb(forearmModel,body,-1),armRL=limb(forearmModel,body,1);
const kneePadModel=new T.Group();
tailored(kneePadModel,RIDER.pad,[[-.087,.053,.062],[-.075,.074,.078],[-.039,.084,.092],
 [.025,.088,.096],[.073,.079,.083],[.081,.065,.069]]);
for(const y of [-.062,.053]){
 const rim=tailored(kneePadModel,0x2b4685,[[-.009,.077,.081],[0,.082,.088],[.011,.078,.082]]);
 rim.position.y=y;
}
const capShape=new T.Shape();capShape.moveTo(0,-.063);
capShape.quadraticCurveTo(-.065,-.062,-.073,-.018);capShape.quadraticCurveTo(-.083,.056,-.048,.064);
capShape.quadraticCurveTo(0,.078,.048,.064);capShape.quadraticCurveTo(.083,.056,.073,-.018);
capShape.quadraticCurveTo(.065,-.062,0,-.063);
const capShell=mesh(new T.ExtrudeGeometry(capShape,{depth:.013,bevelEnabled:true,bevelThickness:.012,
 bevelSize:.009,bevelSegments:3,curveSegments:6}),riderMat(0x354e7e),kneePadModel);
capShell.position.z=.075;capShell.name='knee-cap';
for(const side of [-1,1]){
 oval(kneePadModel,0x303441,side*.043,.035,.100,.018,.004,.003).rotation.z=side*.16;
 oval(kneePadModel,0x303441,side*.046,.023,.101,.014,.003,.003).rotation.z=side*.16;
}
const kneePadL=limb(kneePadModel,body),kneePadR=limb(kneePadModel,body);
const shoeL=new T.Group(),shoeR=new T.Group();body.add(shoeL,shoeR);quadSkate(shoeL);quadSkate(shoeR);shoeL.position.set(-.15,.27,0);shoeR.position.set(.15,.27,0);
// Short skate-video exposures follow the wheels through kicks, spins and grabs.
const exposureSamples=12,exposureLife=.24;
const wheelExposures=[shoeL,shoeR].map((shoe,index)=>{
 const geometry=new T.BufferGeometry(),triangles=[];
 const position=new T.BufferAttribute(new Float32Array(exposureSamples*6),3).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute('position',position);
 for(let i=0;i<exposureSamples-1;i++){
  const k=i*2;
  triangles.push(k,k+1,k+2,k+1,k+3,k+2);
 }
 geometry.setIndex(triangles);geometry.setDrawRange(0,0);
 const strip=new T.Mesh(geometry,new T.MeshBasicMaterial({
  color:index===0?0xff9660:0xe4efc2,side:T.DoubleSide,transparent:true,opacity:.7,depthWrite:false
 }));
 strip.frustumCulled=false;strip.visible=false;scene.add(strip);
 return {shoe,strip,position,history:Array.from({length:exposureSamples},()=>new T.Vector3()),times:new Float64Array(exposureSamples),count:0};
});
const exposureEdge=new T.Vector3(),previousEdge=new T.Vector3(),exposureView=new T.Vector3();
function renderWheelExposures(dt){
 if(state==='paused')return;
 const active=state==='playing'&&!reducedMotion&&!player.bail&&!player.coping&&
  (player.air||(player.combo>=2&&Math.abs(player.u)>8));
 for(const trail of wheelExposures){
  const {shoe,strip,position,history,times}=trail;
  if(!active){trail.count=0;strip.visible=false;continue}
  if(dt<=0)continue;
  // Sample older poses at 45 Hz, keeping the leading edge attached every frame.
  if(trail.count<2||sceneTime-times[1]>=1/45){
   const oldest=history.pop();history.unshift(oldest);
   times.copyWithin(1,0);trail.count=Math.min(exposureSamples,trail.count+1);
  }
  shoe.localToWorld(history[0].set(0,-.11,-.08));times[0]=sceneTime;
  while(trail.count>1&&sceneTime-times[trail.count-1]>exposureLife)trail.count--;
  for(let i=0;i<trail.count;i++){
   const point=history[i],age=(sceneTime-times[i])/exposureLife;
   exposureView.subVectors(camera.position,point);
   exposureEdge.subVectors(history[Math.max(0,i-1)],history[Math.min(i+1,trail.count-1)])
    .cross(exposureView).normalize().multiplyScalar(.07*(1-age));
   // A reversing skate can flip the ribbon normal; keep neighboring edges on the same side.
   if(i&&exposureEdge.dot(previousEdge)<0)exposureEdge.negate();
   previousEdge.copy(exposureEdge);
   position.setXYZ(i*2,point.x-exposureEdge.x,point.y-exposureEdge.y,point.z-exposureEdge.z);
   position.setXYZ(i*2+1,point.x+exposureEdge.x,point.y+exposureEdge.y,point.z+exposureEdge.z);
  }
  strip.geometry.setDrawRange(0,(trail.count-1)*6);position.needsUpdate=true;strip.visible=trail.count>1;
 }
}
function bone(m,a,b){
 const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);
 m.position.copy(av.add(bv).multiplyScalar(.5));m.scale.y=d.length();
 m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
}
// Parent-space limb coordinates. The shirt carries the shoulder, while each paw
// has a rigid transform of its own so turning a palm never rotates the elbow pad.
const upperArmLength=.32,forearmLength=.30;
const armAxis=new T.Vector3(),elbowOffset=new T.Vector3(),armElbow=new T.Vector3(),armEnd=new T.Vector3();
const armX=new T.Vector3(),armY=new T.Vector3(),armZ=new T.Vector3(),armBasis=new T.Matrix4();
const armUp=new T.Vector3(0,1,0),armForward=new T.Vector3(0,0,1);
const innerArm=new T.Vector3(),armRotation=new T.Quaternion();
const shoulderTarget=new T.Vector3(),wristTarget=new T.Vector3(),elbowPole=new T.Vector3();
const gripPoint=new T.Vector3(),gripNormal=new T.Vector3(),gripFingers=new T.Vector3();
function skateShoulder(side,out,jersey=torso){
 return out.set(side*.206,.138,.003).multiply(jersey.scale).applyQuaternion(jersey.quaternion).add(jersey.position);
}
function armFrame(y,z){
 armY.copy(y).normalize();armX.crossVectors(armY,z);
 if(armX.lengthSq()<1e-8)armX.crossVectors(armY,Math.abs(armY.y)<.9?armUp:armForward);
 armX.normalize();armZ.crossVectors(armX,armY);
 return armRotation.setFromRotationMatrix(armBasis.makeBasis(armX,armY,armZ));
}
function placeArmBone(part,from,to,length){
 part.position.addVectors(from,to).multiplyScalar(.5);part.scale.y=length;
 part.quaternion.copy(armFrame(armAxis.subVectors(to,from),innerArm));
}
function solveSkateArm(upper,forearm,shoulder,wrist,pole,side,palmNormal,fingerDirection,contactWeight=1,palmDown=0){
 const raw=armAxis.subVectors(wrist,shoulder).length(),reach=clamp(raw,.17,upperArmLength+forearmLength-.005);
 if(raw>1e-7)armAxis.multiplyScalar(1/raw);else armAxis.set(0,-1,0);
 const along=(upperArmLength**2-forearmLength**2+reach**2)/(2*reach);
 armEnd.copy(shoulder).addScaledVector(armAxis,reach);
 // The pole is a bend direction, not a third joint. Project it onto the hinge plane.
 elbowOffset.copy(pole).projectOnPlane(armAxis);
 if(elbowOffset.lengthSq()<1e-8){
  elbowOffset.copy(Math.abs(armAxis.y)<.9?armUp:armForward).projectOnPlane(armAxis);
 }
 armElbow.copy(shoulder).addScaledVector(armAxis,along)
  .addScaledVector(elbowOffset.normalize(),Math.sqrt(Math.max(0,upperArmLength**2-along**2)));
 innerArm.copy(elbowOffset).negate();
 placeArmBone(upper,shoulder,armElbow,upperArmLength);
 placeArmBone(forearm,armElbow,armEnd,forearmLength);
 const paw=handOnArm.get(forearm);paw.position.copy(armEnd);
 // A relaxed palm faces the thigh. A supported palm can turn independently toward the contact.
 const jersey=upper.parent===body?torso:slideTorso;
 innerArm.set(-side*(1-.62*palmDown),-.18-.83*palmDown,.18).applyQuaternion(jersey.quaternion);
 paw.quaternion.copy(armFrame(armAxis,innerArm));
 if(palmNormal&&fingerDirection&&contactWeight>0)paw.quaternion.slerp(armFrame(fingerDirection,palmNormal),contactWeight);
}
// crouch 0..1, grab 0..1: right hand closes on the right skate (Safety Grab, render-local blend), cheer: raised arms,
// kick 0..1: Liu Kang envelope (one straight leg forward and up, the other tucked; flipCount % 2 picks the kicking leg),
// stance 0..1: feet staggered along the coping for a grind, lift 0..1: back foot raised off the coping (F variant).
function pose(crouch,grab,cheer=0,kick=0,stance=0,lift=0,motion={}){
 const g=+grab,k=kick,cruise=motion.cruise||0,glide=motion.glide||0,lead=motion.lead||0;
 const twist=glide*(.13+.08*lead)*(player.launchFacing||1);
 const drop=crouch*.31+.05*k,hip=.87-drop*.7,knee=.52;
 torso.position.set(0,1.17-drop,.04*cruise);torso.rotation.set(.20*cruise+crouch*.16,0,-.08*g);
 hips.position.y=.84-drop*.7;hips.rotation.y=-twist*.62;
 head.position.set(.026*g,1.56-drop,.026+.087*cruise+.042*crouch);head.rotation.x=.025*cruise;
 const fx=lerp(.15,0,stance),fy=.27,fz=.17*stance+.09*cruise,liftY=.22*lift,
  mixK=(a,b)=>a.map((v,i)=>lerp(v,b[i],k)),s=player.flipCount%2?1:-1;
 const leftLift=glide*(.18+.065*lead),rightLift=glide*(.135-.065*lead);
 let pL=[-fx,fy+liftY+leftLift,-fz-.05*lift-.45*leftLift],
  pR=[fx,fy+rightLift,fz+.37*rightLift],rL=[-.6*lift+.8*leftLift,0,0],rR=[-.5*rightLift,0,0],
  kL=[-.17,knee+liftY*.5+leftLift*.83,.12+crouch*.10-fz*.45-.1*lift+leftLift*.92],
  kR=[.19,knee+rightLift*.85,.12+crouch*.10+fz*.45+rightLift*.91];
 const grabLift=g*(1-k);
 // Fold the right leg toward the paw during a Safety Grab. The toe and cuff
 // follow the same foot rotation as the ordinary riding and coping poses.
 pR[0]+=.095*grabLift;pR[1]+=.365*grabLift;pR[2]+=.08*grabLift;
 kR[0]+=.062*grabLift;kR[1]+=.266*grabLift;kR[2]+=.102*grabLift;rR[0]-=.24*grabLift;
 const trick=motion.tailTrick,beat=trick?trickBeat(trick,0):0;
 if(trick){
  if(trick.kind==='whip'){
   const tuck=Math.max(0,-beat),snap=Math.max(0,beat);
   pL[1]+=.20*tuck;pR[1]+=.16*tuck;
   pR[2]+=.29*snap;kR[2]+=.14*snap;pL[1]+=.12*snap;
   body.rotation.x=.17*beat;
  }else{
   const fan=Math.abs(beat);
   pL[0]-=.14*fan;pR[0]+=.14*fan;kL[0]-=.09*fan;kR[0]+=.09*fan;
   body.rotation.z=-.22*trick.direction*beat;
  }
 }
 const hL=[-.14,hip,-fz*.4+.14*Math.sin(hips.rotation.y)],hR=[.14,hip,fz*.4-.14*Math.sin(hips.rotation.y)];
 if(k>0){const kickP=[s*.12,.27+.36*k,.60*k],tuckP=[-s*.15,.27+.22*k,-.08*k],tuckK=[-s*.19,knee+.16*k,.14],kickH=s>0?hR:hL,kickK=[(kickH[0]+kickP[0])/2,(kickH[1]+kickP[1]+.07)/2,(kickH[2]+kickP[2])/2];
  if(s>0){pR=mixK(pR,kickP);kR=mixK(kR,kickK);rR=[-.7*k,0,0];pL=mixK(pL,tuckP);kL=mixK(kL,tuckK);rL=[.4*k,0,0]}else{pL=mixK(pL,kickP);kL=mixK(kL,kickK);rL=[-.7*k,0,0];pR=mixK(pR,tuckP);kR=mixK(kR,tuckK);rR=[.4*k,0,0]}}
 shoeL.position.set(...pL);shoeR.position.set(...pR);shoeL.rotation.set(...rL);shoeR.rotation.set(rR[0],rR[1]+.3*g,rR[2]);
 bone(legLU,hL,kL);bone(legLL,kL,cuffPosition(shoeL));bone(legRU,hR,kR);bone(legRL,kR,cuffPosition(shoeR));kneePadL.position.set(kL[0],kL[1]-.02,kL[2]+.02);kneePadR.position.set(kR[0],kR[1]-.02,kR[2]+.02);
 const back=Number(motion.fakie)||0;
 head.rotation.y=-.42*back*(1-g)*(1-cheer);torso.rotation.y=twist-.10*back*(1-g)*(1-cheer);
 const air=motion.air||0,pump=motion.pump||0,absorb=Math.max(motion.compression||0,.45*(motion.load||0));
 const fold=motion.fold||0,landing=motion.landing||0,grind=motion.grind,stall=motion.stall||0;
 const rotor=trick?.kind==='rotor'?Math.abs(beat):0,whip=trick?.kind==='whip'?beat:0;
 // The grind balance angle is in world space. Reverse the correction for travel down the opposite rail direction.
 const correction=grind?clamp((grind.balance+.08*(grind.balanceV||0))/grindLimit(grind),-1,1)*(grind.vz<0?-1:1):0;
 for(const side of [-1,1]){
  const left=side<0,upper=left?armLU:armRU,lower=left?armLL:armRL,shoe=left?shoeL:shoeR;
  skateShoulder(side,shoulderTarget);
  // Soft elbows on the flat, hands forward under compression. Fold toward the rib cage for rotation.
  const counterReach=Math.max(left?g:0,side===s?k:0);
  const spread=.12+.25*stance+.17*air+.055*stall+.045*absorb-.11*fold-.065*rotor+.05*counterReach;
  const height=-.46+.18*stance+.17*air+.075*pump+.06*absorb+.12*fold+.085*landing;
  const forward=.14+.09*pump+.10*absorb+.08*landing+.07*fold+.075*stall-.033*(motion.grade||0)-.075*counterReach-.042*whip;
  wristTarget.set(side*spread+.075*correction,height-.105*side*correction,
   forward-side*(.033+.055*cruise-.05*back-.065*lift+.045*lead*glide));
  if(motion.airPose){
   gripPoint.set(side*.14,-.33,.20);
   if(motion.airPose==='stag')gripPoint.set(side*.20,-.33,left?.22:-.07);
   if(motion.airPose==='onefoot'&&left)gripPoint.set(-.31,-.33,.08);
   wristTarget.lerp(gripPoint,motion.airPoseBlend);
  }
  wristTarget.add(shoulderTarget);
  elbowPole.set(side*(.65+.30*stance),-.16,-1);
  if(cheer)wristTarget.lerp(gripPoint.set(side*.22,.43,.12).add(shoulderTarget),cheer);
  // A held boot supplies its own contact point and palm frame, including its toe-out and pitch.
  const kickGrip=side===-s?T.MathUtils.smoothstep(k,.56,1):0;
  const grip=Math.max(left?0:g*(s===1?1-k:1),kickGrip);
  if(grip>0){
   gripNormal.set(-side,0,0).applyQuaternion(shoe.quaternion);
   gripFingers.set(0,-.96,.28).applyQuaternion(shoe.quaternion);
   gripPoint.set(side*.085,.055,-.018).applyQuaternion(shoe.quaternion).add(shoe.position)
    .addScaledVector(gripFingers,-.040).addScaledVector(gripNormal,-.035);
   wristTarget.lerp(gripPoint,grip);
   wristTarget.x+=side*.055*Math.sin(Math.PI*grip);
   elbowPole.lerp(gripPoint.set(side*.86,.24,-.46),grip);
  }
  solveSkateArm(upper,lower,shoulderTarget,wristTarget,elbowPole,side,gripNormal,gripFingers,grip,Math.max(stance,.46*air));
 }
}
const particles=[];function burst(color,count=16){for(let i=0;i<count;i++){const m=box(.09,.09,.09,color,player.x,player.y+.7,player.z);particles.push({m,life:.6+Math.random()*.4,v:new T.Vector3((Math.random()-.5)*4,Math.random()*4,(Math.random()-.5)*4)})}}
// Eight bars at 120 BPM fill the station's sixteen-second encore.
const RADIO_TICK = 60 / 120 / 4;
let audio = null, muted = false, musicVolume = .45, fxVolume = .65;

function createRadioEngine(ctx, music) {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  let seed = 973;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    samples[i] = seed / 2147483648 - 1;
  }
  return {ctx, music, noise};
}

function unlockAudio() {
  try {
    if (!audio) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const music = ctx.createGain(), fx = ctx.createGain(), master = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      music.gain.value = 0;
      fx.gain.value = 0;
      master.gain.value = .72;
      music.connect(master);
      fx.connect(master);
      master.connect(limiter);
      limiter.connect(ctx.destination);
      audio = {...createRadioEngine(ctx, music), fx, limiter, step: 0, next: ctx.currentTime + .04};
      const roll = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      roll.buffer = audio.noise;
      roll.loop = true;
      filter.type = 'bandpass';
      filter.frequency.value = 450;
      filter.Q.value = .65;
      gain.gain.value = 0;
      roll.connect(filter);
      filter.connect(gain);
      gain.connect(fx);
      roll.start();
      audio.rollGain = gain;
      audio.rollFilter = filter;
      ctx.onstatechange = updateAudio;
      setInterval(scheduleMusic, 25);
    }
    if (!document.hidden && !muted) audio.ctx.resume().then(updateAudio).catch(()=>{});
    updateAudio();
  } catch {
    $('soundState').textContent = 'Audio ist in diesem Browser nicht verfügbar.';
  }
}
const freq = note => 440 * 2 ** ((note - 69) / 12);
function tone(note, t, dur, vol, type, dest, slide = 0, engine = audio, sustain = 0) {
  const c = engine.ctx, osc = c.createOscillator(), gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq(note), t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq(note + slide), t + dur);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + .004);
  if (sustain) gain.gain.linearRampToValueAtTime(vol * .75, t + sustain);
  gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(t);
  osc.stop(t + dur + .005);
  osc.onended = ()=>{osc.disconnect(); gain.disconnect()};
}
function noiseHit(t, dur, vol, hz, dest, engine = audio) {
  const c = engine.ctx, source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
  source.buffer = engine.noise;
  filter.type = 'highpass';
  filter.frequency.value = hz;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  source.start(t);
  source.stop(t + dur + .005);
  source.onended = ()=>{source.disconnect(); filter.disconnect(); gain.disconnect()};
}

const bassRoots = [38, 38, 34, 36, 38, 41, 34, 36];
const bassSteps = [0, 3, 6, 8, 10, 14];
// Tick, pitch above the bar root, duration in seconds, and pitch bend in semitones.
const remixBass = {
 'Tail Whip': [[0,7,.48,-7],[6,0,.20,0],[8,0,.51,5],[14,7,.22,-2]],
 'Hand Tap': [[2,0,.10,0],[6,12,.085,0],[9,7,.075,0],[10,0,.12,0],[14,12,.11,0]]
};
const melodyNotes = [
  [74, 69, 77, 72], [74, 81, 79, 77], [77, 74, 70, 72], [76, 72, 67, 69],
  [74, 69, 77, 81], [81, 77, 84, 79], [82, 77, 74, 70], [79, 76, 72, 69],
];
// Two turns per bar, each with three short notes and a ringing fourth.
const rotorSteps = [0, 1, 2, 3, 8, 10, 11, 12];
function playRadioStep(engine, step, t, layers, bassOpener = null, melodyOpener = null) {
  const bar = Math.floor(step / 16) % 8, tick = step % 16;
  const play = (note, time, length, level, type, slide = 0, sustain = 0)=>
    tone(note, time, length, level, type, engine.music, slide, engine, sustain);
  const hit = (length, level, cutoff)=>noiseHit(t, length, level, cutoff, engine.music, engine);
  if (layers === 0) {
    // Two short tuning pips identify the station before the first channel opens.
    if (bar % 2 === 0 && (tick === 0 || tick === 3)) play(tick === 0 ? 74 : 81, t, .11, .055, 'sine');
    return;
  }
  if (tick % 4 === 0 || (bar % 4 === 3 && tick === 14)) {
    play(56, t, .19, .43, 'sine', -24);
    hit(.018, .065, 1400);
  }
  if (tick === 4 || tick === 12) hit(.105, .18, 1500);
  if (tick % 2 === 0) hit(tick % 4 === 2 ? .075 : .025, tick % 4 === 2 ? .076 : .035, 6000);
  const phrase = remixBass[bassOpener];
  if (layers >= 2 && phrase) {
    const note = phrase.find(([onset])=>onset===tick);
    if (note) {
      const [,interval,length,bend] = note, pitch = bassRoots[bar]+interval;
      const tap = bassOpener==='Hand Tap';
      play(pitch,t,length,tap ? .32 : .28,'triangle',bend);
      // Double the bass above the fundamental so its rhythm carries on a phone speaker.
      play(pitch+12,t,length*.88,tap ? .13 : .085,'sawtooth',bend);
      if(tap) play(pitch+24,t,.05,.08,'triangle');
    }
  } else if (layers >= 2 && bassOpener!=='pending' && bassSteps.includes(tick)) {
    const offset = tick === 6 ? 12 : tick === 14 ? (bar % 2 ? 7 : -2) : 0;
    const note = bassRoots[bar] + offset;
    const length = tick === 0 || tick === 8 ? .27 : .15;
    play(note, t, length, .25, 'triangle');
    play(note + 12, t, length * .8, .055, 'sawtooth');
  }
  if (layers < 3) return;
  if (melodyOpener==='Tail Rotor') {
    const index=rotorSteps.indexOf(tick);
    if(index<0)return;
    const root=bassRoots[bar]+24, third=bassRoots[bar]===38?3:4;
    const note=root+[0,third,7,12,third,7,12,bar%2?7:12+third][index];
    const crest=index===3||index===7;
    play(note,t,crest?.34:.11,.21,'triangle');
    play(note+12,t,crest?.16:.065,.065,'sine');
    return;
  }
  if (melodyOpener==='180° + Safety Grab') {
    if(tick===0||tick===8){
      const note=melodyNotes[bar][tick===0?0:2];
      play(note,t,.88,.13,'sine',0,.50);
      play(note+12,t,.54,.032,'triangle',0,.24);
    }
    return;
  }
  const melodyIndex = [2, 5, 9, 14].indexOf(tick);
  if (melodyIndex >= 0) {
    const note = melodyNotes[bar][melodyIndex];
    play(note, t, .26, .17, 'sine');
    play(note + 19, t, .10, .047, 'sine');
    play(note, t + .1875, .21, .05, 'triangle');
  }
}

// Play on the next unscheduled sixteenth, in the key of the current bar.
function sessionAccent(engine,step,time,linkedPump){
  const root=bassRoots[Math.floor(step/16)%8]+24;
  const play=(interval,delay,length,level)=>tone(root+interval,time+delay,length,level,'triangle',engine.music,0,engine);
  if(linkedPump){
    play(7,0,.11,.16);
    play(12,RADIO_TICK,.24,.18);
  }else{
    play(0,0,.19,.16);
    play(12,0,.08,.06);
  }
}
function cueSessionAccent(linkedPump){
  if(mode!=='session'||player.outro||!audio||muted||document.hidden||audio.ctx.state!=='running')return;
  sessionAccent(audio,audio.step,Math.max(audio.next,audio.ctx.currentTime+.004),linkedPump);
}

function scheduleMusic() {
  if (!audio || audio.ctx.state !== 'running') return;
  const now = audio.ctx.currentTime;
  if (document.hidden || (state !== 'playing' && state !== 'menu')) {
    audio.next = now + .04;
    return;
  }
  if (audio.next < now) audio.next = now + .015;
  while (audio.next < now + .12) {
    if (!muted) playBroadcastStep(audio, audio.step, audio.next);
    audio.step++;
    audio.next += RADIO_TICK;
  }
}
function sfx(kind){if(!audio||muted)return;const t=audio.ctx.currentTime+.003,f=audio.fx;if(kind==='pop'){noiseHit(t,.055,.28,1200,f);tone(63,t,.1,.12,'triangle',f,12)}if(kind==='pump'||kind==='flow'){
 tone(52,t,.10,.12,'triangle',f,7);
 if(kind==='flow')tone(71,t+.07,.16,.095,'sine',f);
}if(kind==='soft')tone(64,t,.16,.09,'sine',f);
if(kind==='whip'){
 noiseHit(t,.085,.06,1400,f);
 noiseHit(t+.14,.15,.19,2400,f);
 tone(67,t+.14,.12,.045,'triangle',f,-12);
}
if(kind==='rotor'){
 noiseHit(t+.04,.17,.14,1200,f);
 noiseHit(t+.28,.19,.16,1800,f);
 tone(48,t+.04,.34,.07,'sine',f,12);
}
if(kind==='counterweight'){
 noiseHit(t,.14,.13,900,f);
 tone(62,t,.19,.085,'triangle',f,-7);
}
if(kind==='land'){noiseHit(t,.095,.31,450,f);tone(36,t,.1,.18,'sine',f,-8)}if(kind==='trick'){tone(74,t,.07,.07,'square',f);tone(81,t+.055,.08,.06,'square',f)}if(kind==='bail'){noiseHit(t,.35,.3,550,f);tone(43,t,.28,.12,'sawtooth',f,-16)}if(kind==='bonus')for(let i=0;i<4;i++)tone([72,76,79,84][i],t+i*.075,.14,.08,'square',f)}
function updateAudio() {
  const active = !document.hidden && (state === 'playing' || state === 'menu');
  if (audio) {
    const now = audio.ctx.currentTime;
    audio.music.gain.setTargetAtTime(active && !muted ? musicVolume : 0, now, .015);
    audio.fx.gain.setTargetAtTime(state === 'playing' && active && !muted ? fxVolume : 0, now, .015);
  }
  const on = active && !muted && audio?.ctx.state === 'running';
  document.body.classList.toggle('sound-on', !!on);
  $('trackName').textContent = '97.3 FM';
  const sessionMix=['','Beat','Beat + Bass','Beat + Bass + Melodie'][player.sessionLayers];
  $('soundState').textContent = active && mode==='session' && state==='playing' && (muted || on)
    ? (muted?'Ton aus · ':'')+sessionMix
    : muted ? 'Ton aus' : !active ? 'Sendepause'
    : on ? (broadcastLayers() ? broadcastLayers()+' / 3 Kanäle live · 120 BPM' : 'Sendekennung · 120 BPM') : 'Tippen für Ton';
  $('soundButton').setAttribute('aria-label', muted || audio?.ctx.state !== 'running' ? 'Ton einschalten' : 'Ton ausschalten');
}
function clearInput(){endPumpHold(false);keys.clear();touchKeys.clear();player.tailRequest=null;player.poseGrabSuppressed=false;document.querySelectorAll('#touch button').forEach(b=>b.classList.remove('pressed'))}
const syncClipDeck=createClipDeck($('world'),$('recordBtn'),()=>audio,notice);
function setState(next){if(next==='menu'||next==='results'){acc=0;hasPreviousMotion=false;$('outro').hidden=true}syncClipDeck(next);if(next==='playing' && state!=='playing')last=performance.now();state=next;if(next==='playing' && !muted && audio?.ctx.state==='suspended')unlockAudio();clearInput();if(next!=='playing'){if($('copingHint'))$('copingHint').hidden=true;if($('balanceMeter'))$('balanceMeter').hidden=true;}for(const id of ['menu','paused','results'])$(id).hidden=id!==next;$('hud').hidden=!['playing','paused'].includes(next);$('photoBtn').hidden=next!=='playing';$('pauseBtn').hidden=next!=='playing';$('cameraBtn').hidden=next==='menu';$('headerHelp').hidden=next!=='menu';document.body.classList.toggle('playing',next==='playing');updateAudio();if(next==='paused'){$('retryTake').hidden=mode!=='beachBar'&&(mode!=='tape'||tapeRun?.status!=='filming');$('retryTake').textContent=mode==='beachBar'?'Anfahrt wiederholen':'Kanal neu starten';$('pauseObjectives').textContent=mode==='tape'
  ? $('cutObjective').textContent+' · '+$('cutHint').textContent
  : mode==='beachBar'?barRequest():mode==='free'?'Freifahrt ohne Zeitlimit. Du beendest die Fahrt hier.':practice?'Warte, bis Juno kippt. Tippe dann T oder TAIL.':$('challenge').textContent+' · '+$('crewLine').textContent;$('resumeBtn').focus()};if(next==='results')$('againBtn').focus();}
function start(){
 beachBar.served.clear();
 beachBar.previousBass='pending';
 beachBarDrawnPose=null;
 beachBar.pose='waiting';
 practice=mode==='practice'?{attempt:0,saves:0,used:false,slow:true}:null;
 tapeRun=mode==='tape'?{cut:0,time:CHANNELS[0].seconds,take:1,takes:1,status:'filming',reason:'',clips:[],bassOpener:null,bassStart:0,visualStart:0,melodyOpener:null,melodyStart:0}:null;
 startRide();
}
function startRide(){
 $('beachBarCassette').hidden=true;
 initial();cameraSnap=true;toastTime=0;grabBlend=0;unlockAudio();setState('playing');$('help').hidden=true;$('settings').hidden=true;$('startBtn').blur();
 if(practice){
  practice.attempt++;
  practice.used=false;
  // Start on the same 50–50 contact used by a successful grind approach.
  Object.assign(player,{s:L,u:4,vz:1.5,z:-3,facing:1});
  enterCoping({type:'grind',dir:1});
 }else if(mode==='beachBar'){
  const s=-L+.24;
  Object.assign(player,{s,u:6.2,x:ramp(s).x,y:ramp(s).y});
  notice('BRANDUNGSBAR',beachBar.served.size?barRequest():'An der nächsten Kante D / HAND kurz antippen.',2);
 }else if(mode==='tape')notice('97.3 FM · '+CHANNELS[tapeRun.cut].title,CHANNELS[tapeRun.cut].text,2);
 else if(mode==='free')notice('FREIFAHRT','Ohne Zeitlimit. Leertaste oder PUMP für Tempo halten.',2.8);
 else notice('90 SEKUNDEN','Jede saubere Landung zählt. Sammle Punkte bis zum Finale.',2.8);
 updateHUD();
}
function notice(text,sub='',seconds=1.8){toastText=text;toastSub=sub;toastTime=seconds}

const CHANNELS = [
  {title:'Kick', key:'kick', seconds:60, text:'Lande einen Safety Grab.',
   hint:'Im Air S / GRAB halten und vor der Landung lösen.',
   bank:(b,p)=>b.type==='air' && p.grabDone},
  {title:'Bass', key:'bass', seconds:75, text:'Wähle deinen Bass.',
   hint:'D / HAND vor der Kante kurz antippen für Offbeats. T / TAIL im Air für Slides. Liu Kang spielt den Originalbass.',
   bank:(b,p)=>(b.type==='air' && (p.tailDone==='whip' || p.flipCount>0)) || (b.type==='plant' && b.variant==='tap')},
  {title:'Melodie', key:'melody', seconds:90, text:'Wähle deine Melodie.',
   hint:'← / → halten und T / TAIL antippen für ein Arpeggio. Ein 180er mit Safety Grab spielt lange Töne.',
   bank:(b,p)=>b.type==='air' && p.spinTotal>=180 && (p.tailDone==='rotor' || p.grabDone)},
];
const ENCORE_SECONDS = 16;
let tapeRun = null;
function playBroadcastStep(engine, step, time) {
  let opener = null;
  if (mode==='tape' && tapeRun?.bassOpener) {
    opener = step<tapeRun.bassStart ? 'pending' : tapeRun.bassOpener;
  }
  if(mode==='beachBar'&&beachBar.pose!=='waiting')opener=step<beachBar.bassStart?beachBar.previousBass:beachBarMixes[beachBar.pose].trick;
  const melody=mode==='tape'?tapeRun?.melodyOpener:null;
  const layers=broadcastLayers();
  playRadioStep(engine,step,time,layers===3&&melody&&step<tapeRun.melodyStart?2:layers,opener,melody);
}
function bassLampPulse() {
  if (mode!=='tape' || !tapeRun?.bassOpener || state!=='playing') return 0;
  // The scheduler runs ahead of the speakers. Read the audible step, even if muted.
  const step = audio?.ctx.state==='running'
    ? audio.step+(audio.ctx.currentTime-audio.next)/RADIO_TICK
    : tapeRun.bassStart+(clock-tapeRun.visualStart)/RADIO_TICK;
  if (step<tapeRun.bassStart) return 0;
  const tick = step%16;
  const phrase = remixBass[tapeRun.bassOpener];
  if (!phrase) return bassSteps.includes(Math.floor(tick)) ? 1-tick%1 : 0;
  const note = phrase.findLast(([onset])=>onset<=tick);
  return note ? Math.max(0,1-(tick-note[0])*RADIO_TICK/note[2]) : 0;
}
function broadcastLayers() {
  if (state === 'menu') return 0;
  if(mode==='session')return player.sessionLayers;
  if(mode==='beachBar')return beachBar.pose==='waiting'?1:2;
  return mode === 'tape' ? tapeRun?.clips.length ?? 0 : 3;
}
function tapeView() {
  if (!tapeRun) return null;
  const {cut,time,take,takes,status,reason,clips} = tapeRun;
  const channel = CHANNELS[cut], encore = status === 'encore', fullMix = clips.length === CHANNELS.length;
  return {title:encore?'Zugabe':fullMix?'Auf Sendung':channel.title, cut:cut+1, total:CHANNELS.length,
    objective:fullMix?'Alle drei Kanäle sind auf Sendung.':channel.text,
    hint:fullMix?'Bass · '+tapeRun.bassOpener+' / Melodie · '+tapeRun.melodyOpener:channel.hint,
    step:1, steps:1, time,take,takes,status,reason,clips:[...clips],layers:clips.length,encore,fullMix,bassOpener:tapeRun.bassOpener,melodyOpener:tapeRun.melodyOpener};
}
function cueBassBar(mix){
  const nextStep=audio?.step??0;
  mix.bassStart=nextRadioBar(nextStep);
  mix.visualStart=clock+(mix.bassStart-nextStep)*RADIO_TICK;
}
function nextRadioBar(step){return Math.ceil(step/16)*16}
function recordSafeBank(bank) {
  if(mode==='session'&&!player.outro){
    cueSessionAccent(false);
    if(player.sessionLayers<3){
      player.sessionLayers++;
      toastSub+=player.sessionLayers===2?' · Bass setzt ein':' · Melodie setzt ein';
      updateAudio();
    }
  }
  const tap=bank.type==='plant'&&bank.variant==='tap',whip=bank.type==='air'&&player.tailDone==='whip';
  if((tap||whip)&&!practice&&!player.outro){
    beachBar.initialWarmth=barWarmth(clock-beachBar.bankedAt);
    if(mode==='beachBar'&&beachBar.pose!=='waiting'&&(audio?.step??0)>=beachBar.bassStart){
      beachBar.previousBass=beachBarMixes[beachBar.pose].trick;
    }
    beachBar.pose=tap?'shake':'pour';beachBar.bankedAt=clock;
    if(mode==='beachBar')beachBar.served.add(beachBar.pose);
    cueBassBar(beachBar);
    storage.set(beachBarMixes[beachBar.pose].recordingKey,'1');
    if(mode==='beachBar')updateAudio();
  }
  if (mode !== 'tape' || tapeRun?.status !== 'filming') return;
  const t = tapeRun, channel = CHANNELS[t.cut];
  if (!channel.bank(bank, player)) return;
  if (channel.key==='bass') {
    t.bassOpener = bank.type==='plant' ? 'Hand Tap' : player.tailDone==='whip' ? 'Tail Whip' : 'Liu Kang';
    // Enter on the next unscheduled bar. The visual clock also works without an audio device.
    cueBassBar(t);
  } else if(channel.key==='melody'){
    t.melodyOpener=player.tailDone==='rotor'?'Tail Rotor':'180° + Safety Grab';
    t.melodyStart=nextRadioBar(audio?.step??0);
  }
  t.clips.push(channel.title);
  if (t.clips.length === CHANNELS.length) {
    t.status = 'encore';
    t.time = ENCORE_SECONDS;
    notice('MELODIE · '+t.melodyOpener, 'Deine Zugabe beginnt.', 3);
  } else {
    const next = CHANNELS[++t.cut];
    t.time = next.seconds;
    t.take = 1;
    notice(channel.key==='bass'?'BASS · '+t.bassOpener:channel.title.toUpperCase()+' LIVE', next.text, 3);
  }
  updateAudio();
  sfx('bonus');
  return true;
}
function failTapeCut(reason) {
  if (mode === 'tape' && tapeRun?.status === 'filming') Object.assign(tapeRun,{status:'retry',reason});
}
function nextTapeTake(t) {
  Object.assign(t,{time:CHANNELS[t.cut].seconds,take:t.take+1,takes:t.takes+1,status:'filming',reason:''});
}
function stepTape(dt) {
  if (mode !== 'tape' || !tapeRun) return;
  const t = tapeRun;
  if (t.status === 'filming' || t.status === 'encore') {
    t.time = Math.max(0,t.time-dt);
    if (t.time > 1e-8) return;
    t.time = 0;
    if (t.status === 'encore') {
      t.status = 'live';
      notice('97.3 FM · LIVE','Dein Mix läuft weiter.',2);
      return;
    }
    failTapeCut('Zeit abgelaufen');
  }
  const p = player;
  if (t.status === 'retry' && !p.air && !p.bail && !p.hop && !p.coping && !p.pendingContact) {
    const reason=t.reason;
    nextTapeTake(t);
    notice(CHANNELS[t.cut].title+' · Versuch '+t.take,reason+' · '+CHANNELS[t.cut].text,2);
  }
}
function retryTapeCut() {
  if (mode !== 'tape' || !tapeRun) return;
  const t = tapeRun;
  if (state !== 'paused' || t.status !== 'filming') return;
  nextTapeTake(t);
  beachBar.pose='waiting';
  startRide();
}
function quitRide(){
 if(practice){leaveRide();return}
 if(mode==='tape'&&tapeRun)Object.assign(tapeRun,{status:tapeRun.clips.length===CHANNELS.length?'complete':'quit',reason:''});
 finish();
}

// Check one objective per safe bank. The timed run opens with two tail challenges.
const challenges=[{text:'Lande einen Liu Kang',reward:500,test:(p,b)=>b.type==='air'&&p.flipCount>0},{text:'Verbinde Spin + Grab',reward:750,test:(p,b)=>b.type==='air'&&p.spinTotal>=180&&p.grabDone},{text:'Steh einen Invert',reward:1000,test:(p,b)=>b.type==='plant'&&b.variant!=='tap'},{text:'Lande einen 3-m-Air',reward:1000,test:(p,b)=>b.type==='air'&&p.apex>=3},{text:'Grinde 3 m am Coping',reward:1000,test:(p,b)=>b.type==='grind'&&b.distance>=3},{text:'5-0 für eine Sekunde',reward:1250,test:(p,b)=>b.type==='grind'&&b.fiveTime>=1},{text:'Lande einen Backflip',reward:1500,test:(p,b)=>b.type==='air'&&p.specialDone},{text:'Line: Invert, dann Air mit Trick',reward:2000,test:(p,b)=>b.type==='air'&&b.hasTrick&&p.lastBank?.type==='plant'&&p.lastBank.variant!=='tap'}];
const sessionChallenges=[
 {text:'1/2 · Lande einen Tail Whip',reward:500,test:(p,b)=>b.type==='air'&&p.tailDone==='whip'},
 {text:'2/2 · Tail Rotor + Safety Grab',reward:1000,test:(p,b)=>b.type==='air'&&p.tailDone==='rotor'&&p.grabDone},
 ...challenges
];
const bonusChallenges=[{text:'Bonus: 4-m-Air',test:(p,b)=>b.type==='air'&&p.apex>=4},{text:'Bonus: Invert 1,5 s stehen',test:(p,b)=>b.type==='plant'&&b.variant!=='tap'&&b.hold>=1.5},{text:'Bonus: 540° landen',test:(p,b)=>b.type==='air'&&p.spinTotal>=540},{text:'Bonus: 5-m-Grind',test:(p,b)=>b.type==='grind'&&b.distance>=5}];
const BONUS_BASE=1500,BONUS_STEP=250;
function challengeAt(i){
 const list=mode==='session'?sessionChallenges:challenges;
 if(i<list.length)return list[i];
 const n=i-list.length;return{...bonusChallenges[n%bonusChallenges.length],reward:BONUS_BASE+BONUS_STEP*n,bonus:true}}
// bank: {type:'air'|'plant'|'grind', hasTrick, distance, fiveTime, hold}. Called before p.lastBank is updated.
function checkChallenge(bank){if(mode==='tape'||mode==='beachBar'||practice)return 0;const p=player,ch=challengeAt(p.challengeIndex);if(!ch.test(p,bank))return 0;p.score+=ch.reward;p.challengeIndex++;sfx('bonus');return ch.reward}
const PREFS={MODE:'acorn-overdrive-mode',CAMERA:'acorn-overdrive-camera'};
const storage={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
function finish(){if(state==='results')return;const p=player,session=mode==='session',goalCount=session?sessionChallenges.length:challenges.length;$('finalScore').textContent=p.score.toLocaleString();$('bestAir').textContent=p.bestAir.toFixed(1)+' m';$('bestCombo').textContent=p.bestCombo.toLocaleString();$('landedCount').textContent=p.landed;$('resultBadge').textContent=session?'SESSION BEENDET':'FREI GEFAHREN';$('resultTitle').textContent=p.score>15000?'Das war deine Line.':p.score>5000?'Genau dafür sind wir hier.':'Ein letzter Run?';$('resultNote').textContent=`${Math.min(p.challengeIndex,goalCount)} / ${goalCount} Aufgaben${p.challengeIndex>goalCount?` + ${p.challengeIndex-goalCount} Bonus`:''} geschafft. ${p.bails} Bail${p.bails===1?'':'s'}. ${p.bails?'Kicks früher starten, Grabs vor der Landung loslassen.':'Variiere deine Tricks für einen höheren Multiplikator.'}`;const isTape=mode==='tape';
 $('againLabel').textContent='NOCH EIN RUN';
 $('filmedCuts').hidden=true;
 if(mode==='free'){
   $('resultTitle').textContent='Deine Freifahrt';
   $('resultNote').textContent=p.bails+(p.bails===1?' Sturz':' Stürze');
   $('againLabel').textContent='WIEDER FREI FAHREN';
 }else if(session){
   $('resultBadge').textContent=p.time>0?'PUNKTEJAGD · VORZEITIG BEENDET':'PUNKTEJAGD · 90 SEKUNDEN';
 }
 if(isTape){
   const t=tapeView(), complete=t.status==='complete';
   $('resultBadge').textContent=complete?'97.3 FM · SENDEENDE':'97.3 FM · KANAL '+t.cut+' / '+t.total;
   $('resultTitle').textContent=complete?'Die Stadt hört dich.':'Sendepause.';
   $('finalScore').textContent=t.layers+' / '+t.total+' Kanäle';
   $('resultNote').textContent=complete?'Dein Set lief mit allen drei Kanälen.':'Du hast die Sendung beendet.';
   $('againLabel').textContent='NEUE SENDUNG';
   const list=$('filmedCuts');
   list.replaceChildren(...t.clips.map(name=>{const item=document.createElement('li');const opener=name==='Bass'?t.bassOpener:name==='Melodie'?t.melodyOpener:null;item.textContent=opener?name+' · '+opener:name;return item}));
   list.hidden=t.layers===0;
 }

 if(beachBar.pose!=='waiting'){
  $('cassetteTitle').textContent='Brandungsbar · '+(mode==='beachBar'?[...beachBar.served].map(pose=>beachBarMixes[pose].trick).join(' + '):beachBarMixes[beachBar.pose].trick);
  const stamp=$('cassetteDrawing'),ink=stamp.getContext('2d');
  drawBeachBar(beachBar.pose,1,true);
  ink.drawImage(beachBarCanvas,0,0,stamp.width,stamp.height);beachBarDrawnPose=null;
  $('beachBarCassette').hidden=false;
 }
 if(mode==='beachBar'){
  const earned=beachBar.served.size;
  $('resultBadge').textContent='HÖRERPOST · BRANDUNGSBAR';
  $('resultTitle').textContent=earned===2?'Beide Drinks serviert!':earned?'Eine Runde aufs Haus':'Barbesuch beendet';
  $('resultNote').textContent=earned===2?'Beide Mitschnitte liegen in der Getränkekarte.':barRequest();
  $('againLabel').textContent='NOCH EINE RUNDE';
 }
 setState('results')}
// Lip tricks have timed requests, supported contact and pending credit until safe re-entry.
const COPING={buffer:.30,plantMin:2.5,plantMax:6.2,grindMax:13.5,grindLaneMin:.45,plantHold:2.15,plantLimit:2.4,plantBase:950,plantPerSecond:300,exitRetention:{plant:.6,grind:.5,stall:.45},special:40,variety:1.25};
function lipWindow(buffer=COPING.buffer){const p=player;if(p.air||p.hop||p.bail||p.coping||p.u*p.s<=0)return false;return (L-Math.abs(p.s))/Math.max(.01,Math.abs(p.u))<=buffer}
function requestCoping(type,dir=0){const p=player;if(p.bail||p.air||p.hop||p.coping||p.ending)return;if(!lipWindow(type==='grind'?.22:COPING.buffer)){if(type==='plant')notice('NOCH NICHT','D erst kurz vor dem Coping drücken.',.8);return}p.copingRequest={type,dir,tap:false,expires:clock+(type==='grind'?.22:COPING.buffer)};}
function captureCoping(){const p=player,r=p.copingRequest;p.copingRequest=null;if(!r||clock>r.expires||p.bail)return false;
 const speed=Math.abs(p.u),plant=r.type==='plant',stall=r.type==='stall',tap=plant&&r.tap;
 if(plant&&((!tap&&!down('KeyD'))||speed<(tap?1.5:COPING.plantMin)||speed>(tap?7:COPING.plantMax))){notice('HAND VERPASST','Tempo kontrollieren und D kurz vor der Kante drücken.',1);return false}
 if(stall&&(!down('KeyF')||speed<.6||speed>3.5)){notice('STOPPER VERPASST','Für den Stall langsamer anfahren.',1);return false}
 if(!plant&&!stall&&(speed>COPING.grindMax||Math.abs(p.vz)<COPING.grindLaneMin||!down(r.dir<0?'ArrowUp':'ArrowDown'))){notice('GRIND VERPASST','Querfahrt aufbauen und kurz vor dem Coping erneut ↑ / ↓ antippen.',1);return false}
 enterCoping(r);
 return true;
}
function enterCoping(r){
 const p=player,speed=Math.abs(p.u),side=Math.sign(p.s),plant=r.type==='plant',stall=r.type==='stall',tap=plant&&r.tap;
 resetRideTiming();p.popWindow=0;p.popCharged=false;
 p.s=side*L;p.x=side*7;p.y=H;p.air=false;p.flipTime=0;p.specialTime=0;p.airPoseBlend=0;
 p.coping={type:r.type,variant:plant?(tap?'tap':'invert'):r.type,side,age:0,entrySpeed:speed,entryFacing:p.facing,vz:plant||stall?0:Math.sign(p.vz)*Math.sqrt((p.vz*.88)**2+.32*speed**2),dir:r.dir,theta:-.18,omega:speed*.2,balance:0,balanceV:0,fiveO:false,fiveTime:0,distance:0};p.u=0;p.vz=p.coping.vz;
 p.tailRequest=null;
 if(r.type==='grind')p.coping.counterweightAt=null;
 notice(plant?(tap?'HAND TAP':'INVERT'):stall?'TOE-STOP STALL':'50–50 GRIND',plant?'D kurz lösen: Tap · halten: Invert':stall?'F halten, dann lösen.':'← / → balancieren · F: 5-0 · SPACE: rein',1.2);sfx('land');
}
function plantReleaseReady(c){return !!c&&c.type==='plant'&&(c.variant==='death'?c.phase==='release'&&c.deathAge<=2.8:c.variant!=='tap'&&c.age>=.28&&c.age<=COPING.plantHold&&c.theta>=-.04&&c.theta<=.25)}
function beginHandstand(){const c=player.coping;if(!plantReleaseReady(c)||c.variant==='death')return;Object.assign(c,{variant:'death',phase:'rise',deathAge:0,phaseTime:0,stableHold:0,turn:0,turnSign:1});notice('BEIDE HÄNDE','Beine strecken, dann ← / → für 180°.',1.4)}
function turnHandstand(dir){const c=player.coping;if(c?.variant!=='death'||c.phase!=='ready')return;c.phase='turn';c.phaseTime=0;c.turnSign=dir;notice('180° DREHEN','D halten, bis die Landung grün ist.',1)}
function failCoping(reason){const p=player,c=p.coping;if(!c)return;p.s=c.side*(L-.008);p.x=c.side*7;p.y=H;p.u=-c.side*Math.sqrt(2*G*.08);p.vz=c.vz;p.coping=null;p.pendingContact=null;startKneeSlide(reason)}
function exitCoping(){const p=player,c=p.coping;if(!c)return;
 const plant=c.type==='plant',tap=c.variant==='tap',death=c.variant==='death',stall=c.type==='stall';
 if(plant&&!tap&&!plantReleaseReady(c)){failCoping(death?'Death Drop: erst fertig drehen, dann D lösen.':c.age<.28?'Invert zu früh losgelassen.':'Invert-Fenster verpasst.');return}
 if(tap&&c.age<.28)return;
 if(stall&&(c.age<.28||c.age>1.1)){failCoping('Stall: F nach dem Setzen rechtzeitig lösen.');return}
 if(c.type==='grind'&&(c.age<.22||c.distance<.16)){failCoping('Grind zu kurz. Erst beide Rollschuhe setzen.');return}
 if(plant)p.poseExit={t:0,plant:{...c}};
 const name=tap?'Hand Tap':death?'Handstand 180 · Death Drop':stall?'Toe-Stop Stall':plant?'Invert':c.fiveTime>.2?'50–50 + 5-0':'50–50 Grind';
 const points=tap?450:death?1800+Math.min(200,Math.round(c.stableHold*300)):stall?600:plant?Math.round(COPING.plantBase+COPING.plantPerSecond*Math.min(c.age,COPING.plantHold)):Math.round(350+c.distance*180+c.fiveTime*260);
 p.pendingContact={type:c.type,variant:c.variant,name,points,special:tap?15:stall?20:40,distance:c.distance,fiveTime:c.fiveTime,hold:c.age};
 // A dissipative drop preserves the approach's stance; stalls reverse travel without turning the body.
 p.facing=death?-c.side:stall?c.entryFacing:c.type==='grind'?-c.side:-c.entryFacing;
 p.coping=null;p.s=c.side*(L-.008);p.u=-c.side*Math.max(Math.sqrt(2*G*.035+(plant&&!tap?Math.pow(c.omega*.55,2):0)),COPING.exitRetention[c.type]*c.entrySpeed);p.vz=c.vz*.8;const q=ramp(p.s);p.x=q.x;p.y=q.y;p.air=false;p.spin=0;p.spinProgress=1;p.landingCompression=.18;
 notice('ZURÜCK IN DIE RAMPE','Sauber einfahren, dann zählen die Punkte.',.9);
}
function bankContact(){const p=player,c=p.pendingContact;if(!c)return;p.pendingContact=null;p.combo=Math.min(8,p.combo+1);const repeat=p.stale[c.name]||0,variety=p.lastBank?.type==='air'?COPING.variety:1,points=Math.round(c.points*p.combo*Math.max(.35,Math.pow(.73,repeat))*variety);p.stale[c.name]=repeat+1;p.score+=points;p.bestCombo=Math.max(p.bestCombo,points);p.landed++;p.special=clamp(p.special+(c.special??COPING.special),0,100);let sub='+'+points.toLocaleString('de-DE')+' sicher · ×'+p.combo+(variety>1?' · Abwechslung +25 %':'');const reward=checkChallenge(c);if(reward)sub+=` · Aufgabe +${reward}`;p.lastBank={type:c.type,variant:c.variant};notice(c.name,sub,2);if(!recordSafeBank(c))sfx('bonus');if(p.ending)beginOutro()}
function grindLimit(c){return c.fiveO ? .38 : .55}
function counterweightReady(c){
 if(c?.type!=='grind'||c.counterweightAt!=null)return false;
 const outward=Math.max(0,Math.sign(c.balance)*c.balanceV);
 // Show the cue early enough to catch a fast-moving needle.
 return Math.abs(c.balance)+.14*outward>=grindLimit(c)*.5;
}
function counterweight(c){
 if(c.counterweightAt!=null)return;
 if(!counterweightReady(c)){c.counterweightHintUntil=c.age+.8;return}
 const direction=-Math.sign(c.balance);
 c.counterweightDirection=direction;
 c.counterweightAt=c.age;
 if(practice)practice.used=true;
 // Reverse the outward roll without teleporting the rider or centering the needle.
 const correction=Math.min(1.5,.18+2.9*Math.abs(c.balance));
 c.balanceV=direction*Math.max(correction,direction*c.balanceV);
 sfx('counterweight');
}
function stepCoping(dt){const p=player,c=p.coping;if(!c)return;c.age+=dt;
 if(c.type==='stall'){if(c.age>1.4)failCoping('Stopper rutschen. F früher lösen.');return}
 if(c.variant==='tap'){if(c.age>=.28)exitCoping();return}
 if(c.variant==='death'){
  c.deathAge+=dt;c.phaseTime+=dt;
  // Bounded support gets less effective with time; the turn must finish before release.
  c.omega+=(G/.95*Math.sin(c.theta)-.8*c.omega+clamp(26*(.08-c.theta)-6*c.omega,-6,6))*dt;c.theta+=c.omega*dt;
  if(c.phase==='rise'&&c.phaseTime>=.25){c.phase='ready';c.phaseTime=0}
  else if(c.phase==='ready')c.stableHold+=dt;
  else if(c.phase==='turn'){c.turn=clamp(c.phaseTime/.60,0,1);if(c.turn>=1){c.phase='release';c.phaseTime=0}}
  if(c.deathAge>2.8||Math.abs(c.theta)>.55)failCoping('Handstand überzogen. Drehen und im grünen Fenster lösen.');
  return;
 }
 if(c.type==='plant'){
  const fatigue=clamp((c.age-1.4)/1,0,1),support=clamp(22*(.08-c.theta)-5*c.omega,-5,5)*(1-.8*fatigue);
  c.omega+=(G/.95*Math.sin(c.theta)-.8*c.omega+support)*dt;c.theta+=c.omega*dt;
  if(c.age>COPING.plantLimit||Math.abs(c.theta)>.65){failCoping('Invert überzogen. Im grünen Fenster D loslassen.');return}
 }else{
  const sign=Math.sign(c.vz),speed=Math.max(0,Math.abs(c.vz)-(c.fiveO?.10:.065)*G*dt);c.vz=sign*speed;p.vz=c.vz;p.z+=c.vz*dt;c.distance+=speed*dt;
  if(!practice&&!c.crewHit&&Math.abs(p.z-p.spotLane)<CREW.grind){c.crewHit=true;p.score+=CREW.grindReward;hitCrewLine();notice('CREW-LINE IM GRIND','+'+CREW.grindReward.toLocaleString('de-DE')+' · durch den Ring gegrindet',1.4);sfx('bonus')}
  const input=(down('ArrowRight')?1:0)-(down('ArrowLeft')?1:0);
  c.balanceV+=((c.fiveO?13:8)*Math.sin(c.balance)+input*5.8-.9*c.balanceV+Math.sin(c.age*4)*.35)*dt;c.balance+=c.balanceV*dt;
  if(c.fiveO)c.fiveTime+=dt;
  if(Math.abs(c.balance)>grindLimit(c)){failCoping('Balance verloren. Mit ← / → gegenlenken.');return}
  const practiceDrop=practice&&c.counterweightAt!=null&&c.age-c.counterweightAt>=.64;
  if(practiceDrop||Math.abs(p.z)>6.25||speed<.16||c.age>4)exitCoping();
 }
}
function copingHUD(){const p=player,c=p.coping,h=$('copingHint'),meter=$('balanceMeter');if(!h)return;h.hidden=state!=='playing'||p.bail>0||(!c&&!lipWindow());$('trickReadout').hidden=!!c||lipWindow();meter.hidden=!c||c.type!=='grind'||state!=='playing';
 const f=document.querySelector('#touch [data-key="KeyF"]'),fLabel=c?.type==='grind'?'5-0':c?.type==='plant'?'2HAND':p.air?'POSE':'STOP';if(f){f.querySelector('span').textContent=fLabel;f.setAttribute('aria-label',c?.type==='grind'?'5-0 wechseln':c?.type==='plant'?'Stabilen Invert zum Handstand erweitern':p.air?'Tuck halten; mit KICK Stag, mit GRAB One-Foot':'Am Coping für Toe-Stop Stall halten')}
 let tailHint='IM AIR';
 if(c?.type==='grind')tailHint=c.counterweightAt!=null?'BENUTZT':counterweightReady(c)?'FANGEN':'GRIND';
 else if(p.air)tailHint=(p.tailTrick?.kind||p.tailDone||(down('ArrowLeft')!==down('ArrowRight')?'rotor':'whip')).toUpperCase();
 if(tailButtonHint.textContent!==tailHint)tailButtonHint.textContent=tailHint;
 for(const code of ['ArrowLeft','ArrowRight']){const b=document.querySelector(`#touch [data-key="${code}"] small`);if(b){b.textContent=c?.variant==='death'?'TURN':c?.type==='grind'?'BAL':p.air?'SPIN':'HOP';b.parentElement.setAttribute('aria-label',(code==='ArrowLeft'?'Links: ':'Rechts: ')+(c?.variant==='death'?'Handstand um 180 Grad drehen':c?.type==='grind'?'Grind balancieren':p.air?'In der Luft drehen':'180-Hop auf dem Flat oder unten in der Transition'))}}
 if(c?.variant==='death'){h.dataset.state=plantReleaseReady(c)?'ready':c.deathAge>2.2?'late':'active';h.textContent=c.phase==='rise'?'HANDSTAND · BEINE HOCH':c.phase==='ready'?'BEIDE HÄNDE · ← / → DREHEN':c.phase==='turn'?'180° · D NOCH HALTEN':'DEATH DROP · D JETZT LÖSEN'}
 else if(c?.variant==='tap'){h.dataset.state='ready';h.textContent='HAND TAP · ZURÜCK IN DIE RAMPE'}
 else if(c?.type==='stall'){h.dataset.state=c.age>=.28&&c.age<=1.1?'ready':c.age>1.1?'late':'active';h.textContent=c.age>=.28?'TOE-STOP STALL · F LÖSEN':'STOPPER SETZEN · F HALTEN'}
 else if(c?.type==='plant'){h.dataset.state=c.age>1.7?'late':plantReleaseReady(c)?'ready':'active';h.textContent=plantReleaseReady(c)?(c.age>1.7?'ARM WIRD MÜDE · LOSLASSEN!':'STABIL · D LÖSEN ODER F: HANDSTAND'):'INVERT · HALTEN'}
 else if(c){
  const ready=counterweightReady(c), key=matchMedia('(pointer:coarse),(max-width:700px)').matches?'TAIL':'T';
  const balance=clamp(c.balance/grindLimit(c),-1,1);
  h.dataset.state=ready?'ready':'active';
  const action=c.counterweightAt!=null?'SCHWANZ EINGESETZT · ← / → WEITER BALANCIEREN'
   :ready?key+' JETZT ANTIPPEN · KIPPEN ABFANGEN'
   :c.age<c.counterweightHintUntil?'NOCH STABIL · ← / → BALANCE':'← / → BALANCE';
  let cue=(c.fiveO?'5-0':'50–50')+' · '+action;
  if(practice){
   if(c.counterweightAt!=null)cue='Abgefangen! Juno fährt gleich ein.';
   else if(ready)cue=down('KeyT')?key+' loslassen und neu antippen':key+' jetzt antippen!';
   else cue=c.age<c.counterweightHintUntil?'Noch stabil. Warte, bis Juno kippt.':'Beobachte die Balance.';
  }
  if(h.textContent!==cue)h.textContent=cue;
  meter.setAttribute('aria-valuenow',String(balance));
  $('balanceNeedle').style.left=(50+balance*46)+'%';
 }
 else if(lipWindow()){h.dataset.state='ready';h.textContent=matchMedia('(pointer:coarse),(max-width:700px)').matches?'HAND: TAP / INVERT · STOP: STALL':'COPING · D: TAP / INVERT · F: STALL · ↑ / ↓: GRIND'}
 if(lipWindow()&&!c){
  if(p.tailRequest?.expires>=clock)h.textContent=(p.tailRequest.steer?'TAIL ROTOR':'TAIL WHIP')+' · BEIM ABHEBEN';
  else if(toastTime>0&&toastText==='ERST ÜBER DEM COPING')h.textContent+=' · TAIL NACH DEM ABHEBEN';
 }
 if(!practice&&matchMedia('(pointer:coarse),(max-width:700px)').matches)h.textContent=h.textContent.replace(/\bD\b/g,'HAND').replace(/\bF\b/g,c?.type==='stall'?'STOP':'2HAND');
}
function releaseControl(code){const p=player,c=p.coping;if(p.outro||state!=='playing')return;
 if(code==='KeyS')p.poseGrabSuppressed=false;
 if(code==='KeyD'){
  if(p.copingRequest?.type==='plant')p.copingRequest.tap=true;
  if(c?.type==='plant'){if(c.variant!=='death'&&c.age<.18)c.variant='tap';else if(c.variant!=='tap')exitCoping()}
 }
 if(code==='KeyF'&&c?.type==='stall')exitCoping();
 if((code==='ArrowUp'||code==='ArrowDown')&&c?.type==='grind'&&code===(c.dir<0?'ArrowUp':'ArrowDown'))exitCoping();
}
const plantPalm=handOnArm.get(armLL).getObjectByName('paw-pad'),secondPalm=handOnArm.get(armRL).getObjectByName('paw-pad');
const plantCenter=new T.Vector3(),plantRoot=new T.Vector3(),plantRotation=new T.Quaternion();
const plantEars=head.getObjectsByProperty('name','squirrel-ear').map(pinna=>pinna.parent);
const restingEarPitch=plantEars[0].rotation.x;
const plantHands=[{side:-1,upper:armLU,lower:armLL},{side:1,upper:armRU,lower:armRL}]
 .map(arm=>({...arm,wrist:new T.Vector3(),fingers:new T.Vector3(),rootHeight:0}));
function renderPlant(p,c,release,riding){
 const smooth=T.MathUtils.smoothstep,entry=smooth(c.age,0,.14),invert=c.variant==='tap'?0:smooth(c.age,.13,.38);
 const rise=c.variant==='death'?smooth(c.deathAge,0,.25):0,turn=c.turn||0,dir=c.turnSign||1;
 const hold=entry*(1-release),grip=invert*(1-rise)*(1-release);
 const angle=c.side*lerp(lerp(Math.PI/2,.65*Math.PI,entry),Math.PI+c.theta,invert);
 const plantYaw=c.entryFacing*Math.PI/2+dir*Math.PI*turn,q=ramp(p.s);
 skater.position.set(0,0,0);skater.rotation.set(0,0,lerp(angle,Math.atan2(q.ty,q.tx),release));
 yawShown=plantYaw+wrapAngle(p.facing*Math.PI/2-plantYaw)*release;
 yaw.rotation.set(0,yawShown,0);flipPivot.rotation.set(0,0,0);body.rotation.set(0,0,0);
 const crouch=lerp(.24,.8,entry)-.2*invert-.54*rise;
 const motion={air:grip};
 if(release)for(const name of ['pump','grade','load','compression','fakie','cruise'])motion[name]=riding[name]*release;
 pose(lerp(crouch,riding.crouch,release),grip,0,0,0,0,motion);
 // Sight the hand and sweep the ears back as the helmet passes the tube.
 const tuck=invert*hold;
 head.rotation.x-=.21*tuck;head.position.y-=.015*tuck;
 for(const ear of plantEars)ear.rotation.x=restingEarPitch-.55*tuck;

 // Carry the chest over the support. At the halfway turn the supporting hand
 // stays put while the hips shift sideways to leave room for the other paw.
 const firstHand=dir*c.entryFacing,firstStep=smooth(turn,.06,.48),secondStep=smooth(turn,.52,.94);
 const firstMark=firstHand*lerp(-.20,.34,firstStep),secondMark=firstHand*lerp(.20,-.16,secondStep);
 skateShoulder(-1,plantCenter).add(skateShoulder(1,shoulderTarget)).multiplyScalar(.5);
 body.localToWorld(plantCenter);
 plantRoot.set(c.side*(7-lerp(.19,.03,invert)),0,
  p.z+c.entryFacing*(.14*(1-rise)+(firstMark+secondMark)/2)).sub(plantCenter);
 for(const hand of plantHands){
  const {side,wrist,fingers}=hand;
  // The first paw steps beyond the other hand. Both share load briefly before
  // the second lifts. Fingers turn only while their paw is clear of the tube.
  const first=side===firstHand,step=first?firstStep:secondStep;
  const lift=Math.sin(Math.PI*step);
  fingers.set(-c.side*Math.cos(Math.PI*step),0,dir*Math.sin(Math.PI*step));
  wrist.set(c.side*(7+.075*lift),H+.09+.035+.14*lift,p.z+c.entryFacing*(first?firstMark:secondMark)).addScaledVector(fingers,-.040);
  // The chest can rise until a softly bent arm reaches its mark. The horizontal
  // distance already consumed by the turn leaves less vertical reach.
  body.localToWorld(skateShoulder(side,shoulderTarget));
  const dx=wrist.x-plantRoot.x-shoulderTarget.x,dz=wrist.z-plantRoot.z-shoulderTarget.z,reach=lerp(.55,.601,invert);
  hand.rootHeight=wrist.y+Math.sqrt(Math.max(0,reach*reach-dx*dx-dz*dz))-shoulderTarget.y;
 }
 const [left,right]=plantHands;
 plantRoot.y=lerp(left.rootHeight,Math.min(left.rootHeight,right.rootHeight),rise);
 skater.position.set(p.x,p.y,p.z).lerp(plantRoot,hold);
 body.getWorldQuaternion(plantRotation).invert();
 gripNormal.set(0,-1,0).applyQuaternion(plantRotation);
 for(const {side,upper,lower,wrist,fingers} of plantHands){
  const weight=hold*(side<0?1:rise);
  if(weight<=0)continue;
  body.worldToLocal(wristTarget.copy(wrist));gripFingers.copy(fingers).applyQuaternion(plantRotation);
  wristTarget.lerp(handOnArm.get(lower).position,1-weight);
  solveSkateArm(upper,lower,skateShoulder(side,shoulderTarget),wristTarget,elbowPole.set(side*.25,0,-.96),side,gripNormal,gripFingers,weight);
 }
}
function renderCoping(p,riding){const c=p.coping;
 for(const ear of plantEars)ear.rotation.x=restingEarPitch;
 if(!riding)return;
 if(!c){if(p.poseExit&&!p.bail)renderPlant(p,p.poseExit.plant,T.MathUtils.smoothstep(p.poseExit.t,0,.24),riding);return}
 if(c.type==='plant')renderPlant(p,c,0,riding);
 else if(c.type==='stall'){
  skater.position.set(c.side*7,H+.05,p.z);skater.rotation.set(0,0,-c.side*.25);yaw.rotation.set(0,c.entryFacing*Math.PI/2,0);flipPivot.rotation.set(0,0,0);body.rotation.set(0,0,0);pose(.7,false,0,0,0,0,{stall:1});shoeL.rotation.x=.55;shoeR.rotation.x=.55;
  skater.updateMatrixWorld(true);const l=shoeL.getObjectByName('toe-stop').getWorldPosition(new T.Vector3()),r=shoeR.getObjectByName('toe-stop').getWorldPosition(new T.Vector3());
  skater.position.add(new T.Vector3(c.side*7,H+.09,p.z).sub(l.add(r).multiplyScalar(.5)));
 }else{
  skater.position.set(c.side*7,H+.02+(c.fiveO?.01:0),p.z);skater.rotation.set(0,0,c.balance*.35);const grindYaw=c.vz<0?Math.PI:0;yaw.rotation.set(0,grindYaw,0);yawShown=grindYaw;flipPivot.rotation.set(0,0,0);body.rotation.set(c.fiveO?.12:0,0,0);
  pose(c.fiveO?.62:.48,false,0,0,1,c.fiveO?1:0,{grind:c});if(c.fiveO)shoeR.rotation.x=-.12;
 }
}
const CAMERA_NAMES=['SEITE','KLIPPE','FOLLOW','VON OBEN','GEGENDECK'];
function setCamera(index){cameraSnap=true;cameraMode=((index%5)+5)%5;storage.set(PREFS.CAMERA,String(cameraMode));$('cameraBtn').textContent=(cameraMode+1)+' · '+CAMERA_NAMES[cameraMode];$('cameraBtn').title='Kamera 1–5 · K weiterschalten';}

function popRelease(){const p=player;if(p.air||p.hop||p.bail>0||p.coping||p.popCharged||p.u*p.s<=0)return;const y=ramp(p.s).y;
 if(y>3.45){p.popCharged=true;p.popWindow=.48;p.u+=Math.sign(p.u)*1.3;notice('LIP POP!','Perfektes Timing · mehr Airtime',.8);sfx('pop')}
 else if(y>2.7&&p.popWindow===0)p.popWindow=.48;
}
function beginAir(){const p=player;resetRideTiming();p.launchFacing=p.facing;p.launchStance=isFakie(p)?-1:1;p.airPose=null;p.airPoseShown=null;p.airPoseBlend=0;p.airPoseTime=0;p.airPoseDone=[];p.tailTrick=null;p.tailDone=null;p.air=true;p.side=Math.sign(p.s);p.x=p.side*7;p.y=H;p.vy=(Math.abs(p.u)+(p.popWindow>0?.65:0))*(p.launchStance<0?MOVES.fakieTakeoff:1);p.takeoffV=p.vy;p.airTime=2*p.vy/G;p.flight=0;p.apex=0;p.spin=0;p.spinFrom=0;p.spinTo=0;p.spinTotal=0;p.spinProgress=1;p.spinCooldown=.06;p.flipTime=0;p.flipCount=0;p.grabTime=0;p.grabDone=false;p.specialTime=0;p.specialDone=false;p.tricks=[];p.base=100;p.popWindow=0;p.popCharged=false;sfx('pop');
 const request=p.tailRequest;
 p.tailRequest=null;
 if(p.outro)planOutroAir();
 else if(request&&clock<=request.expires)startTailTrick(request.steer);
}
function remainingAir(){const p=player;return Math.max(0,(p.vy+Math.sqrt(Math.max(0,p.vy*p.vy+2*G*(p.y-H))))/G)}

// Heights are metres, times seconds and speed changes metres per second.
const RIDE={pumpApproach:3.4,pumpOpen:2.85,pumpClose:.10,pumpEnd:.015,pumpMin:.68,pumpMax:1.18,flowBonus:.38,
  releaseSweet:1.05,releaseMin:.95,releaseMax:1.75,
  landApproach:.48,landOpen:.255,whipEarly:.040,landClose:.055,landRetention:.975,landSoftMin:.986,landSoftMax:.999,
  groundMax:14.2,pumpHeadroom:1.35};
function resetRideTiming(){const p=player;p.ridePump=null;p.landingAttempt=null;p.landingFlow=0;p.rideFeedback=null}
function landingFault(){const p=player;
 if(p.tailTrick)return TAIL_TRICKS[p.tailTrick.kind].name+' zu spät. Starte den Schwanztrick früher.';
 if(p.flipTime>.045)return 'Der Kick war noch draußen. Starte früher.';
 if(p.specialTime>.045)return 'Backflip nicht fertig. Du brauchst mehr Airtime.';
 if(p.spinProgress<1&&(!assist||p.spinProgress<.72))return 'Beende die Drehung vor der Landung.';
 if(down('KeyF')||p.airPoseBlend>.01)return 'Löse die Pose vor der Landung. Beide Füße unter dich.';
 if(down('KeyS')&&!p.poseGrabSuppressed)return 'Lass den Grab vor der Landung los.';
 if(Math.abs(p.z)>6.52)return 'Bleib innerhalb der seitlichen Markierungen.';
 return '';
}
const pumpArc=y=>R*Math.acos(1-y/R);
const pumpProgress=y=>(pumpArc(RIDE.pumpApproach)-pumpArc(y))/(pumpArc(RIDE.pumpApproach)-pumpArc(RIDE.pumpEnd));
const landingProgress=time=>1-time/RIDE.landApproach;
function timingWindow(kind,progress,windowStart,windowEnd,linked=false){
 const ready=progress>=windowStart&&progress<=windowEnd;
 const quality=ready?1-Math.abs(2*(progress-windowStart)/(windowEnd-windowStart)-1):0;
 return {kind,phase:ready?'ready':progress>windowEnd?'miss':'approach',progress,windowStart,windowEnd,quality,linked};
}
// Measure progress from the foot of the entry wall to the opposite lip.
const releaseSweetArc=pumpArc(RIDE.releaseSweet);
function strokeWindow(){
 const p=player,pump=p.ridePump;
 if(!pump?.strokeHeld||p.u*pump.side>=0||p.hop||down('ShiftLeft','ShiftRight'))return null;
 const travel=-pump.side*p.s;
 const span=FLAT+L,progress=clamp((travel+FLAT)/span,0,1);
 const timing=timingWindow('release',progress,2*FLAT/span,1,pump.timing.linked);
 timing.quality=clamp((travel-FLAT)/releaseSweetArc,0,1);
 return timing;
}
function endPumpHold(released){
 const p=player,pump=p.ridePump;
 if(p.landingAttempt?.held)p.landingAttempt.held=false;
 if(pump?.strokeHeld){
  const stroke=released?strokeWindow():null;
  pump.strokeHeld=false;
  if(stroke?.phase==='ready'){
   pump.release=stroke;
   return;
  }
  // A rider can still lift after touchdown and make a fresh downhill press.
  if(pump.fromLanding)p.ridePump=null;
  else if(stroke&&p.s*p.u<0&&Math.abs(p.s)>FLAT&&pump.timing.phase==='ready'){
   pump.release=pump.timing;
  }
 }
 if(released&&pump?.release?.kind!=='release')popRelease();
}
function rideWindow(){const p=player;if(p.outro||p.bail||p.coping||p.hop)return null;
 if(p.air){const time=remainingAir();if(p.landingAttempt!==null||p.vy>=0||time>RIDE.landApproach||time<=0||landingFault())return null;
  const timing=timingWindow('landing',landingProgress(time),landingProgress(RIDE.landOpen),landingProgress(RIDE.landClose));
  if(p.tailDone==='whip'){
   // Extend acceptance only. The ordinary sweet spot still sets retention.
   timing.whip=true;
   timing.windowStart=landingProgress(RIDE.landOpen+RIDE.whipEarly);
   if(timing.phase==='approach'&&timing.progress>=timing.windowStart)timing.phase='ready';
  }
  return timing;
 }
 const y=ramp(p.s).y,side=Math.sign(p.s);
 if(p.u*side>=0||p.ridePump?.side===side||down('ShiftLeft','ShiftRight')||y>RIDE.pumpApproach||y<RIDE.pumpEnd)return null;
 return timingWindow('pump',pumpProgress(y),pumpProgress(RIDE.pumpOpen),pumpProgress(RIDE.pumpClose),p.landingFlow===side);
}
function rideTiming(){const p=player;if(p.outro||p.bail||p.coping||p.hop)return null;
 if(p.air&&(p.landingAttempt?.whip||p.landingAttempt?.held)&&!landingFault())return {...p.landingAttempt,phase:'braced'};
 return strokeWindow()||rideWindow()||(p.rideFeedback?.until>clock?p.rideFeedback:null)||(p.landingFlow?{kind:'pump',phase:'linked',progress:0,quality:0,linked:true}:null);
}
function rideFeedback(timing,phase,duration){player.rideFeedback={...timing,phase,until:clock+duration}}
function pressRideTiming(){const p=player,timing=rideWindow();if(!timing)return;const ready=timing.phase==='ready';
 if(timing.kind==='landing')p.landingAttempt=ready?{...timing,held:true}:-1;
 else {
  p.ridePump={side:Math.sign(p.s),timing,applied:false,strokeHeld:timing.phase!=='miss'};
  p.landingFlow=0;
 }
 if(!ready&&timing.phase!=='approach')rideFeedback(timing,'miss',.65);
}
function stepRidePump(){const p=player;
 if(Math.abs(p.s)<=FLAT)p.landingFlow=0;
 if(p.u*p.s<=0){p.popWindow=0;p.popCharged=false}
 const pump=p.ridePump;
 if(!pump)return RIDE.groundMax;
 if(p.u*pump.side>=0){p.ridePump=null;return RIDE.groundMax}
 if(p.hop||down('ShiftLeft','ShiftRight')){pump.strokeHeld=false;pump.release=null}
 const timing=pump.release;
 if(timing&&!pump.applied){
  const full=timing.kind==='release',crest=full&&ramp(p.s).y>3.45;
  const gain=full?lerp(RIDE.releaseMin,RIDE.releaseMax,timing.quality):lerp(RIDE.pumpMin,RIDE.pumpMax,timing.quality);
  // At the crest divide the same impulse between the wall push and the lip pop.
  p.u-=pump.side*((crest?1.3:gain)+(timing.linked?RIDE.flowBonus:0));
  if(full){p.popCharged=true;if(crest)p.popWindow=.48}
  pump.applied=true;
  rideFeedback(timing,'hit',.82);sfx(crest?'pop':timing.linked?'flow':'pump');
  if(timing.linked)cueSessionAccent(true);
 }
 return RIDE.groundMax+(pump.applied?RIDE.pumpHeadroom:0);
}
function landingRetention(){const p=player,timing=p.landingAttempt;p.landingAttempt=null;
 if(!timing||timing===-1)return RIDE.landRetention;
 if(timing.held&&down('Space')){
  p.ridePump={side:p.side,timing:{...timing,linked:true},strokeHeld:true,fromLanding:true,applied:false};
 }
 p.landingFlow=p.side;p.landingCompression=.34;rideFeedback(timing,'hit',.55);sfx('soft');
 return lerp(RIDE.landSoftMin,RIDE.landSoftMax,timing.quality);
}
function doTrick(type,dir=1){const p=player;if(state!=='playing'||!p.air||p.bail>0||p.coping)return;if(type==='flip'&&!down('KeyF')&&p.airPoseBlend===0&&p.flipTime<=0&&p.specialTime<=0){p.flipTime=p.flipDuration;sfx('trick')}if(type==='spin'&&p.spinProgress>=1&&p.specialTime<=0){p.spinFrom=p.spin;p.spinTo=p.spin+dir*Math.PI;p.spinProgress=0;p.spinSign=dir;p.spinCooldown=.1}if(type==='special'&&!p.tailTrick&&!down('KeyF')&&p.airPoseBlend===0&&p.special>=100&&p.specialTime<=0&&!p.specialDone&&p.flipTime<=0){if(remainingAir()<1.1){notice('MEHR AIRTIME','Erst Tempo aufbauen, dann den Backflip starten',1);return}p.specialTime=1.0;p.special=0;p.specialDone=true;p.tricks.push('Backflip');p.base+=1500;sfx('bonus')}}
function hitCrewLine(){const p=player;p.spotHits++;p.special=clamp(p.special+12,0,100);p.spotLane=CREW.lanes[(p.spotHits-1)%CREW.lanes.length]}
// Session outro: once the clock stops and the rider is settled, the autopilot takes over for one
// non-scoring finale air, a powerslide on the flat and a bow while the score flashes; then results.
// Score and statistics freeze when the outro begins.
const OUTRO={approachMax:4.5,rolloutMax:8,pose:2.6,slideIn:.25,pump:3,launchSpeed:8};
function beginOutro(){const p=player;if(p.outro||state==='results'||mode!=='session')return;resetRideTiming();p.popWindow=0;p.popCharged=false;p.outro={phase:'approach',t:0,trick:'',slide:0,pose:0,popped:false,sparked:false};p.copingRequest=null;autoKeys.clear();clearInput();notice('ZEIT IST UM','Finale: ein letzter Air für die Crew',2)}
function planOutroAir(){const p=player,o=p.outro,t=p.airTime;o.phase='air';o.spins=t>=1.9?3:t>=1.15?2:t>=.65?1:0;o.grab=t>=.8;o.flip=t>=1.05;o.flipped=false;o.twist=false}
function landOutro(){const p=player,o=p.outro;settleFacing();p.air=false;p.s=p.side*(L-.002);p.u=-p.side*Math.abs(p.vy)*.975;p.y=H;p.spin=p.spinTo;p.spinProgress=1;p.flipTime=0;p.specialTime=0;p.grabTime=0;const names=[...p.tricks];if(p.spinTotal)names.unshift(p.spinTotal+'°');if(!names.length)names.push('Frontside air');o.trick=names.join(' + ');o.phase='rollout';o.t=0;notice('FINALE · '+o.trick,'Zeit ist um · deine Punkte stehen',2.4);burst(0xa8d50d,18);sfx('land')}
function stepOutro(dt){const p=player,o=p.outro;o.t+=dt;autoKeys.clear();const q=ramp(p.s),rising=p.u*p.s>0;
 if(o.phase==='approach'){if(Math.abs(p.z)>.35)autoKeys.add(p.z>0?'ArrowUp':'ArrowDown');const lipSpeed2=p.u*p.u-2*G*(H-q.y);if(rising&&q.y>3.45){if(!o.popped){o.popped=true;popRelease()}}else{if(lipSpeed2<OUTRO.launchSpeed**2)autoKeys.add('Space');o.popped=false}if(o.t>OUTRO.approachMax){o.phase='rollout';o.t=0}return true}
 if(o.phase==='air'){const left=remainingAir();if(!o.twist&&p.special>=100&&p.flight>.05&&left>1.25){o.twist=true;doTrick('special')}if(o.flip&&!o.flipped&&p.flight>.05&&p.specialTime<=0&&left>p.flipDuration+.25){o.flipped=true;doTrick('flip')}if(p.spinTotal<o.spins*180&&p.spinProgress>=1&&p.specialTime<=0&&left>.6)autoKeys.add(p.side>0?'ArrowLeft':'ArrowRight');if(o.grab&&p.flight>.08&&left>.4)autoKeys.add('KeyS');return true}
 if(o.phase==='rollout'){if(p.air)return true;if(Math.abs(p.z)>.35)autoKeys.add(p.z>0?'ArrowUp':'ArrowDown');const low=q.y<1.2;if(low)autoKeys.add('ShiftLeft');const sliding=low&&Math.abs(p.u)>.6;o.slide=clamp(o.slide+(sliding?dt:-dt)/OUTRO.slideIn,0,1);if(sliding&&!o.sparked){o.sparked=true;burst(0xd6d9c9,10)}
  if((Math.abs(p.s)<=FLAT&&Math.abs(p.u)<.35)||o.t>OUTRO.rolloutMax){p.u=0;p.vz=0;o.slide=0;o.phase='pose';o.t=0;toastTime=0;sfx('bonus');return false}return true}
 if(o.phase==='pose'){o.pose=Math.min(1,o.pose+dt/.4);if(o.t>=OUTRO.pose){o.phase='done';finish()}return false}
 return false}
// Fixed-step, two-dimensional pad contact on the existing arc-length ramp.
// Coefficients are gameplay-calibrated, not measured material properties.
const PAD={mu:.14,brace:.28,flatMin:.24,flatMax:.85,impactRetention:.70,recoverTime:.8};
function startKneeSlide(reason){
 const p=player;if(p.bail>0)return;p.tailTrick=null;p.tailDone=null;p.hop=null;p.airPose=null;p.airPoseBlend=0;p.coping=null;p.copingRequest=null;p.pendingContact=null;p.poseExit=null;
 resetRideTiming();p.popWindow=0;p.popCharged=false;
 const side=Math.sign(p.s)||Math.sign(p.x)||1;
 const incoming=p.air?-side*Math.abs(p.vy):p.u;
 if(mode==='session'&&p.sessionLayers>1){p.sessionLayers=1;updateAudio()}
 p.bail=1;p.bailAge=0;p.bailPhase='slide';p.bailRest=0;p.bailDirection=Math.sign(incoming)||-side;
 p.bailRecover=0;p.bails++;p.air=false;p.combo=0;p.lastBank=null;p.special=Math.max(0,p.special-30);
 p.s=clamp(p.s,-L,L);p.u=incoming*PAD.impactRetention;p.vz*=.6;
 const q=ramp(p.s);p.x=q.x;p.y=q.y;p.flipTime=0;p.specialTime=0;
 notice('KNIESLIDE!',reason+' · Pads runter, ausrutschen lassen.',3);burst(0xff6f9a,12);sfx('bail');failTapeCut(reason);
}
function slideContact(o,dt){
 const q=ramp(o.s),curved=Math.abs(o.s)>FLAT&&Math.abs(o.s)<L-VERT;
 const normal=Math.max(0,G*q.tx+(curved?o.u*o.u/R:0));
 const tangentGravity=-G*q.ty,flat=Math.abs(o.s)<=FLAT;
 // Bracing rises towards the flat; on flat the rider controls stopping distance
 // through pad/foot drag, bounded by the available friction force.
 let mu=PAD.mu+PAD.brace*clamp((H-q.y)/1.5,0,1);
 if(flat)mu=clamp(o.u*o.u/(2*Math.max(.12,Math.abs(o.s)))/G,PAD.flatMin,PAD.flatMax);
 const freeU=o.u+tangentGravity*dt,freeZ=o.vz||0,speed=Math.hypot(freeU,freeZ);
 const drag=mu*normal*dt,scale=speed>drag?1-drag/speed:0;
 o.u=freeU*scale;o.vz=freeZ*scale;
 o.s+=o.u*dt;o.z+=o.vz*dt;
 if(Math.abs(o.s)>L){o.s=clamp(o.s,-L,L);o.u=-Math.sign(o.s)*Math.abs(o.u)*.2}
 if(Math.abs(o.z)>6.55){o.z=clamp(o.z,-6.55,6.55);o.vz*=-.15}
 o.normalLoad=normal;o.friction=mu;
}
function stepKneeSlide(dt){
 const p=player;p.bailAge+=dt;
 if(p.bailPhase==='slide'){
  slideContact(p,dt);const q=ramp(p.s);p.x=q.x;p.y=q.y;
  // Follow direction while moving, without jitter at rest.
  if(Math.abs(p.u)>.3)p.bailDirection=Math.sign(p.u);
  if(Math.abs(p.s)<=FLAT&&Math.hypot(p.u,p.vz)<.12)p.bailRest+=dt;else p.bailRest=0;
  if(p.bailRest>.3){p.u=0;p.vz=0;p.bailPhase='recover';p.bailRecover=0;notice('WIEDER AUFSTEHEN','Pads abklopfen. Die nächste Line wartet.',1.2)}
 }else{
  p.bailRecover=Math.min(1,p.bailRecover+dt/PAD.recoverTime);
  if(p.bailRecover>=1){p.bail=0;p.bailPhase='';p.facing=p.bailDirection||1;p.spin=0;p.spinProgress=1;p.y=ramp(p.s).y;if(p.ending)beginOutro()}
 }
}

function bail(reason){startKneeSlide(reason)}
function land(){const p=player;if(p.outro){landOutro();return}const fault=landingFault();if(fault)return bail(fault);
 settleFacing();p.air=false;p.s=p.side*(L-.002);p.u=-p.side*Math.abs(p.vy)*landingRetention();p.y=H;p.spin=p.spinTo;p.spinProgress=1;p.flipTime=0;p.specialTime=0;p.landed++;p.bestAir=Math.max(p.bestAir,p.apex);const hasTrick=p.flipCount||p.grabDone||p.spinTotal||p.specialDone||p.airPoseDone.length||p.tailDone;if(hasTrick)p.combo=Math.min(8,p.combo+1);else p.combo=Math.max(0,p.combo-1);const combo=Math.max(1,p.combo);if(p.spinTotal)p.tricks.unshift(p.spinTotal+'°');if(!p.tricks.length)p.tricks.push('Frontside air');const name=p.tricks.join(' + ');const repeat=p.stale[name]||0;const fresh=Math.max(.35,Math.pow(.73,repeat));p.stale[name]=repeat+1;let points=Math.round((p.base+Math.floor(p.apex*85))*combo*fresh);p.score+=points;p.bestCombo=Math.max(p.bestCombo,points);p.special=clamp(p.special+(hasTrick?19:7)+p.apex*2,0,100);let sub=`+${points.toLocaleString()} sicher · ×${combo}${repeat?' · Wiederholung':''}`;const reward=checkChallenge({type:'air',hasTrick:!!hasTrick});if(reward)sub+=` · Aufgabe +${reward}`;p.lastBank={type:'air',hasTrick:!!hasTrick};if(hasTrick&&Math.abs(p.z-p.spotLane)<CREW.land){p.score+=CREW.landReward;hitCrewLine();sub+=' · Crew-Line +'+CREW.landReward;sfx('bonus')}notice(name,sub,2.4);burst(0xa8d50d,12);sfx('land');recordSafeBank({type:'air'});if(p.ending)beginOutro()}
function finishPractice(){
 const p=player,saved=practice.used&&p.lastBank?.type==='grind';
 if(saved)practice.saves++;
 $('resultBadge').textContent='GRIND-TRAINING · VERSUCH '+practice.attempt;
 $('resultTitle').textContent=saved?'Grind gerettet!':p.bail?'Vom Coping gerutscht.':'Schon eingefahren.';
 $('finalScore').textContent=practice.saves+' / '+practice.attempt+' gerettet';
 $('resultNote').textContent=saved?(practice.slow?'Jetzt kannst du denselben Grind im Spieltempo versuchen.':'Du hast den Grind im Spieltempo abgefangen.')
  :practice.used?'Der Schwanz hat gegengelenkt. Lass die Pfeile los und Juno fährt von selbst ein.'
  :p.bail?'Tippe T oder TAIL, sobald die Aufforderung erscheint.':'Bleib bis zur Aufforderung auf der Kante und tippe dann T oder TAIL.';
 $('practiceSlow').checked=practice.slow;
 $('againLabel').textContent='NÄCHSTER GRIND';
 $('filmedCuts').hidden=true;
 setState('results');
}
function physics(dt){if(state!=='playing')return;const p=player;
 if(practice&&(p.lastBank?.type==='grind'||p.bailAge>=.55)){finishPractice();return}
 clock+=dt;if(toastTime>0)toastTime-=dt;stepTape(dt);if(mode==='session'){p.time=Math.max(0,p.time-dt);if(p.time===0){p.ending=true;if(!p.air&&!p.hop&&p.bail<=0&&!p.coping&&!p.pendingContact)beginOutro()}}if(p.poseExit){p.poseExit.t+=dt;if(p.poseExit.t>=.24)p.poseExit=null}if(p.bail>0){stepKneeSlide(dt);return}if(p.coping){stepCoping(dt);return}if(p.outro&&!stepOutro(dt))return;
 p.hopCooldown=Math.max(0,p.hopCooldown-dt);p.landingCompression=Math.max(0,p.landingCompression-dt);p.popWindow=Math.max(0,p.popWindow-dt);const steer=(down('ArrowRight')?1:0)-(down('ArrowLeft')?1:0),lane=(down('ArrowDown')?1:0)-(down('ArrowUp')?1:0),pump=down('Space')&&!p.hop,brake=down('ShiftLeft','ShiftRight');
 // Give the push and release a short, replayable weight shift on the simulation clock.
 p.pumpPose=clamp(p.pumpPose+(pump&&!p.air?1:-1)*dt/.14,0,1);
 if(!p.air){const speedLimit=stepRidePump(),q=ramp(p.s),sign=Math.sign(p.u)||-Math.sign(p.s)||1;let force=-G*q.ty-.022*p.u;const normal=G*Math.max(.1,q.tx)+(Math.abs(p.s)>FLAT&&Math.abs(p.s)<L-VERT?p.u*p.u/R:0);force-=sign*.003*normal;const assistPump=p.outro?OUTRO.pump:1;if(pump&&q.y<3.25)force+=sign*2.4*(1-q.y/4.5)*assistPump;if(Math.abs(p.u)<1.4&&q.y<.05&&pump)force+=sign*2.5*assistPump;if(brake)force-=p.u*2.4;p.u=clamp(p.u+force*dt,-speedLimit,speedLimit);p.s+=p.u*dt;p.vz+=(lane*6-p.vz*2.1)*dt;p.z+=p.vz*dt;if(Math.abs(p.z)>6.5){p.z=clamp(p.z,-6.5,6.5);p.vz*=-.3;p.u*=.995}const q2=ramp(p.s);p.x=q2.x;p.y=q2.y;stepHop(dt);if(p.pendingContact&&q2.y<H-.45)bankContact();if(Math.abs(p.s)>=L){if(p.u*p.s>0&&Math.abs(p.u)>.35){p.s=Math.sign(p.s)*L;if(!captureCoping())beginAir()}else p.s=clamp(p.s,-L+.001,L-.001)}}else{
 p.flight+=dt;p.vy-=G*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vz*=Math.exp(-.1*dt);p.apex=Math.max(p.apex,p.y-H);p.bestAir=Math.max(p.bestAir,p.apex);p.spinCooldown-=dt;stepAirPose(dt);
 if(steer&&p.tailTrick?.kind!=='rotor'&&p.spinProgress>=1&&p.spinCooldown<=0)doTrick('spin',steer);
 if(p.spinProgress<1){p.spinProgress=Math.min(1,p.spinProgress+dt/.40);const t=p.spinProgress;p.spin=lerp(p.spinFrom,p.spinTo,t*t*(3-2*t));if(t>=1){p.spinTotal+=180;p.base+=180;p.spinCooldown=.04}}
 if(p.flipTime>0){p.flipTime=Math.max(0,p.flipTime-dt);if(p.flipTime===0){p.flipCount++;p.base+=300;const old=p.tricks.findIndex(x=>x.includes('Liu Kang'));if(old>=0)p.tricks.splice(old,1);p.tricks.push(p.flipCount>1?`${p.flipCount}× Liu Kang`:'Liu Kang')}}
 if(down('KeyS')&&!p.poseGrabSuppressed&&!down('KeyF')&&p.airPoseBlend===0&&p.specialTime<=0){p.grabTime+=dt;if(p.grabTime>.18&&!p.grabDone){p.grabDone=true;p.tricks.push('Safety Grab');p.base+=250;sfx('trick')}p.base+=dt*80}
 if(p.specialTime>0)p.specialTime=Math.max(0,p.specialTime-dt);
 stepTailTrick();
 if(p.flight>.04&&p.y<=H&&p.vy<0)land();
 }}
function updateTapeHUD() {
  const t = mode === 'tape' ? tapeView() : null;
  $('hud').classList.toggle('filming', !!t);
  $('tapeSlate').hidden = !t;
  if (!t) return;
  const secs = Math.ceil(t.time);
  $('timer').textContent = t.status==='live'?'∞':Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
  $('timer').style.color = secs <= 10 && !t.fullMix ? 'var(--pink)' : 'var(--paper)';
  $('runType').textContent = t.status==='live'?'LIVE':t.encore?'ZUGABE':'SENDEZEIT';
  $('cutNumber').textContent = t.fullMix ? '97.3 FM' : 'KANAL '+String(t.cut).padStart(2,'0')+' / 03';
  $('takeNumber').textContent = t.fullMix ? '3 / 3 KANÄLE' : 'VERSUCH '+String(t.take).padStart(2,'0');
  $('cutTitle').textContent = t.title;
  if ($('cutObjective').textContent !== t.objective) $('cutObjective').textContent = t.objective;
  let hint = t.hint;
  if (t.status==='filming' && t.cut === 1 && !player.takeoffV) hint = 'Für den ersten Air SPACE / PUMP halten. Oben mit S / GRAB greifen.';
  if (t.status==='filming' && t.cut !== 2 && player.air && player.grabDone) {
    hint = t.cut === 3 && player.spinTotal < 180 ? 'Grab sitzt. Für denselben Air fehlt die halbe Drehung.' : 'Grab sitzt. S / GRAB lösen und sicher landen.';
  }
  if (t.status==='filming' && player.air && ((t.cut===2 && player.tailDone==='whip') || (t.cut===3 && player.tailDone==='rotor'))) {
    hint = TAIL_TRICKS[player.tailDone].name+' sitzt. Sicher landen, dann geht der Kanal auf Sendung.';
  }
  if (t.status==='retry') hint = 'Sobald du wieder rollst, startet der nächste Versuch.';
  if ($('cutHint').textContent !== hint) $('cutHint').textContent = hint;
  for (const lamp of $('broadcastLayers').children) {
    const index = CHANNELS.findIndex(channel=>channel.key===lamp.dataset.layer);
    const next = index < t.layers ? 'live' : index === t.layers ? 'next' : 'off';
    if (lamp.dataset.state !== next) {
      lamp.dataset.state = next;
      lamp.setAttribute('aria-label', lamp.textContent + (next==='live'?' auf Sendung':next==='next'?' als Nächstes':' aus'));
    }
  }
}
const pumpButtonHint=document.querySelector('#touch [data-key=Space] small');
function updateRideCue() {
  const cue=$('timingCue'), timing=rideTiming();
  const held=down('Space'),release=timing?.kind==='release',ready=timing?.phase==='ready';
  const buttonHint=player.coping?.type==='grind'?'EINFAHREN'
    :release&&ready?'LÖSEN':ready&&!held?'DRÜCKEN':'HALTEN';
  if(pumpButtonHint.textContent!==buttonHint)pumpButtonHint.textContent=buttonHint;
  pumpButtonHint.parentElement.classList.toggle('release-ready',release&&ready);
  $('pumpLabel').textContent=release&&ready?'SPACE LÖSEN':held?'SPACE HALTEN':'SPACE · PUMP';
  cue.hidden=!timing;
  if(!timing)return;
  const landing=timing.kind==='landing';
  const key=matchMedia('(pointer:coarse),(max-width:700px)').matches?'PUMP':'SPACE';
  let label;
  if(release){
    if(timing.phase==='hit')label=timing.linked?'Lande-Flow · Schwung mitgenommen!':'Schwung mitgenommen!';
    else if(ready)label='Bergauf · '+key+' lösen';
    else label='Tief bleiben · '+key+' halten';
  }else if(timing.phase==='hit')label=timing.whip?'Mit Schwanz abgefedert':landing?'Weich gelandet':timing.linked?'Lande-Flow':'Pump getroffen';
  else if(timing.phase==='braced')label=timing.whip?'Schwanz in Position':'Landung abfedern · halten';
  else if(held)label='Auto-Pump · oben lösen für Rhythmus';
  else if(timing.phase==='miss')label=landing?'Fenster verpasst':'Weiterrollen · nächste Wand';
  else if(timing.phase==='linked')label='Bereit für den Pump';
  else if(landing){
    const action=timing.whip?'Whip abfedern':'Abfedern';
    label=ready?action+' · '+key+' drücken':action+' vorbereiten';
  }else label=ready?'Bergab · '+key+' drücken':'Bergab · gleich drücken';
  $('timingAction').textContent=label;
  cue.dataset.phase=timing.phase;
  cue.style.setProperty('--progress',100*timing.progress+'%');
  cue.style.setProperty('--start',100*(timing.windowStart??0)+'%');
  cue.style.setProperty('--end',100*(timing.windowEnd??1)+'%');
}
function updateHUD(){const p=player;$('score').textContent=String(p.score).padStart(6,'0');$('multiplier').textContent='×'+Math.max(1,p.combo);$('timer').textContent=mode==='free'?'∞':p.outro?'0:00':p.ending?'LETZTER':Math.floor(Math.ceil(p.time)/60)+':'+String(Math.ceil(p.time)%60).padStart(2,'0');$('timer').style.color=p.time<15&&mode==='session'?'var(--pink)':'var(--paper)';$('runType').textContent=mode==='free'?'FREI FAHREN':p.outro?'FINALE':p.ending?'JETZT LANDEN':'90-SEKUNDEN-RUN';$('speed').textContent=(Math.abs(p.air?p.vy:p.u)*3.6).toFixed(1);$('height').textContent=Math.max(0,p.y-H).toFixed(1);$('crewLine').textContent=`◎ Crew-Line ${p.spotHits+1} · im türkisen Ring: Trick landen +${CREW.landReward} · durchgrinden +${CREW.grindReward}`;$('specialFill').style.width=p.special+'%';$('specialLabel').textContent=p.special>=100?'E : BACKFLIP':'SPECIAL';const ch=challengeAt(p.challengeIndex);$('challenge').textContent=`${ch.bonus?'★':'□'} ${ch.text} · +${ch.reward.toLocaleString('de-DE')}`;
 let hint='Halten für Tempo · bergab drücken und bergauf lösen für mehr Schwung';if(p.outro)hint=p.outro.phase==='pose'?'Gleich kommt dein Ergebnis.':'Zeit ist um · das Finale fährt von allein';else if(p.coping)hint=p.coping.variant==='tap'?'Eine Hand an die Kante. Zurück in die Rampe.':p.coping.variant==='death'?'F: beide Hände · ← / → drehen · D im grünen Fenster lösen':p.coping.type==='stall'?'Stopper setzen, dann F im grünen Fenster lösen.':p.coping.type==='plant'?'D im grünen Fenster lösen oder F zum Handstand.':'← / → Balance · F 5-0 · SPACE zum Drop-in';else if(p.bail>0)hint=p.bailPhase==='recover'?'Pads abklopfen. Gleich geht’s weiter.':'Auf den Knieschonern ausrutschen lassen.';else if(p.air)hint=remainingAir()<.42?'Tricks loslassen. Bereit zum Landen.':'A Kick · S Grab · F Pose · T Tail · ← → Spin';else if(isFakie()&&p.y<1.2)hint='FAKIE · ← / → für einen 180 Hop';else if(p.y>3.2&&p.u*p.s>0)hint='Jetzt SPACE loslassen: Lip-Pop!';else if(p.combo>1)hint=`×${p.combo} Kombo · bring Abwechslung rein`;$('coach').textContent=hint;
 $('landing').hidden=!p.air;if(p.air){const risky=!!p.tailTrick||p.flipTime>0||p.spinProgress<.8||p.specialTime>0||(down('KeyS')&&!p.poseGrabSuppressed)||down('KeyF')||p.airPoseBlend>.01;$('landing').textContent=(risky?'◇ TRICK LÄUFT':'● BEREIT ZUM LANDEN')+' / '+remainingAir().toFixed(1)+' S';$('landing').style.color=risky?'var(--yellow)':'var(--cyan)';let names=[...p.tricks];if(p.spinTotal)names.unshift(p.spinTotal+'°');if(p.flipTime>0)names.push('Liu Kang…');if(p.tailTrick)names.push(TAIL_TRICKS[p.tailTrick.kind].name+'…');$('trickName').textContent=names.join(' + ')||'AB ÜBERS COPING';$('trickPoints').textContent=p.outro?'FINALE':Math.round(p.base+Math.floor(p.apex*85)).toLocaleString()+' × '+Math.max(1,Math.min(8,p.combo+1));const tailKey=matchMedia('(pointer:coarse),(max-width:700px)').matches?'TAIL':'T';
 let sub='Sauber landen. Punkte sichern.';
 if(p.outro)sub='Zeit ist um · dieser Air zählt nicht mehr';
 else if(mode==='session'&&p.challengeIndex===1&&(p.tailTrick?.kind==='rotor'||p.tailDone==='rotor')){
  const grabKey=tailKey==='T'?'S':'GRAB';
  if(!p.grabDone)sub='Pfeil lösen · '+grabKey+' für den Grab halten.';
  else if(down('KeyS'))sub=grabKey+' vor der Landung lösen.';
  else sub=p.tailTrick?'Grab sitzt. Rotor ausdrehen lassen.':'Rotor + Grab sicher landen.';
 }
 else if(p.tailTrick)sub=p.tailTrick.kind==='rotor'?'Pfeil lösen für einen 180er.':'Schwanz schlägt aus.';
 else if(p.tailDone)sub='Ein Schwanztrick pro Air. Jetzt sicher landen.';
 else if(p.specialTime>0)sub='Backflip läuft. Schwanztrick erst danach.';
 else if(!p.flipTime&&!p.airPoseBlend&&!down('KeyF','KeyS')&&!p.tricks.length){
  const steer=Number(down('ArrowRight'))-Number(down('ArrowLeft'));
  const move=TAIL_TRICKS[steer?'rotor':'whip'];
  if(mode==='session'&&p.challengeIndex<2&&remainingAir()>=TAIL_TRICKS[p.challengeIndex?'rotor':'whip'].duration)
   sub=p.challengeIndex===0?'Ohne Pfeil '+tailKey+' antippen.':'← oder → halten und '+tailKey+' antippen.';
  else sub=remainingAir()<move.duration?'Zeit zum Landen.':down('KeyT')?tailKey+' loslassen und neu antippen.'
   :steer?tailKey+' jetzt antippen für Tail Rotor.':remainingAir()<TAIL_TRICKS.rotor.duration?tailKey+' jetzt antippen für Tail Whip.':tailKey+' antippen für Whip · mit ← / → für Rotor';
 }
 $('trickSub').textContent=sub}else{$('trickName').textContent=toastTime>0?toastText:'';$('trickPoints').textContent='';$('trickSub').textContent=toastTime>0?toastSub:''}copingHUD();$('bailFlash').style.opacity=p.bail>0?Math.max(0,.45-p.bailAge*1.8):0;
 updateTapeHUD();updateRideCue();
 if(mode==='beachBar'&&!beachBar.served.size){
  const sub=$('trickSub');
  const tapReady=lipWindow(.23)&&Math.abs(p.u)<=7&&Math.abs(p.u)>=1.5;
  $('touch').dataset.beachBarCue=tapReady?'tap':p.air&&!p.tailTrick&&!p.tailDone&&remainingAir()>=TAIL_TRICKS.whip.duration?'whip':'';
  if(p.coping?.variant==='invert')$('copingHint').textContent=plantReleaseReady(p.coping)?'D / HAND LOSLASSEN':'INVERT · KURZ HALTEN';
  if(!p.coping&&lipWindow()&&!p.tailRequest){
   $('copingHint').textContent=p.copingRequest?.tap?'HAND TAP · ZUR KANTE':tapReady?'D / HAND JETZT KURZ ANTIPPEN':'GLEICH ÜBER DER KANTE';
  }
  if(!p.bail&&!p.coping&&!p.pendingContact){
   $('trickName').textContent=p.air?'TAIL WHIP':'BRANDUNGSBAR';
   sub.textContent=p.air?(p.tailTrick||p.tailDone?'Zurück in die Rampe.':'T / TAIL kurz antippen.'):'Kurz vor der Kante D / HAND antippen.';
  }
 }else {
  if($('touch').dataset.beachBarCue)delete $('touch').dataset.beachBarCue;
  if(mode==='beachBar'&&!p.coping)$('copingHint').hidden=true;
 }
 if(practice){
  $('timer').textContent='Versuch '+practice.attempt;
  $('runType').textContent='GRIND-TRAINING';
 }
 const o=p.outro,ov=$('outro');ov.hidden=!(o&&(o.phase==='pose'||o.phase==='done'));if(!ov.hidden){const t=reducedMotion?1:clamp(o.t/.9,0,1),e=1-Math.pow(1-t,3);$('outroScore').textContent=String(Math.round(p.score*e)).padStart(6,'0');$('outroSub').textContent=t<1?'':`${p.landed} Landungen · ${p.bestAir.toFixed(1)} m Air`;ov.classList.toggle('is-final',t>=1)}}
function takePhoto(){if(state==='playing')setState('paused');render(0);const source=$('world'),photo=document.createElement('canvas');photo.width=source.width;photo.height=source.height;const ctx=photo.getContext('2d');ctx.drawImage(source,0,0);const pad=photo.width*.035,bar=Math.max(60,photo.height*.11);ctx.fillStyle='#10375df0';ctx.fillRect(0,photo.height-bar,photo.width,bar);ctx.fillStyle='#ffda67';ctx.font=`${Math.max(21,photo.width*.027)}px Anton`;ctx.fillText('ACORN OVERDRIVE  /  97.3 FM',pad,photo.height-bar*.42);ctx.textAlign='right';ctx.fillStyle='#f5f4f1';ctx.font=`${Math.max(13,photo.width*.015)}px Space Grotesk`;ctx.fillText(player.score.toLocaleString('de-DE')+' Punkte  /  '+player.bestAir.toFixed(1)+' m Air',photo.width-pad,photo.height-bar*.44);const a=document.createElement('a');a.download='acorn-overdrive-973.png';a.href=photo.toDataURL('image/png');a.click()}
// Both knee caps remain on the surface; bent shins trail uphill behind them.
const kneeSlider=new T.Group();kneeSlider.name='knee-pad-slider';scene.add(kneeSlider);
const kneeFrame=new T.Group();kneeSlider.add(kneeFrame);
const slideUpper=new T.Group();kneeFrame.add(slideUpper);
const slideHip=limb(hipModel,slideUpper),slideTorso=limb(torsoModel,slideUpper),slideHead=limb(headModel,slideUpper);
slideHip.position.set(-.30,.57,0);slideHip.rotation.y=Math.PI/2;
slideTorso.position.set(-.14,.88,0);slideTorso.rotation.set(0,0,-.22);slideTorso.rotateY(Math.PI/2);
slideHead.position.set(-.012,1.25,0);slideHead.rotation.y=Math.PI/2;
const slideLegs=[],slideArms=[];
for(const z of [-.22,.22]){
 const upper=limb(thighModel,kneeFrame),lower=limb(calfModel,kneeFrame);
 const shoe=new T.Group();kneeFrame.add(shoe);quadSkate(shoe);
 const pad=limb(kneePadModel,kneeFrame);
 slideLegs.push({upper,lower,shoe,pad,z});
 // The recovery jersey faces along +X, so its local right maps to frame -Z.
 const side=-Math.sign(z);
 slideArms.push({side,upper:limb(upperArmModel,slideUpper),lower:limb(forearmModel,slideUpper,side)});
}
// Bind each rig in its own local frame. They share the inked tube and skin weights.
function attachBrush(hip){
 const brush=new T.SkinnedMesh(brushSkin.plume,brushSkin.tint),bones=[];
 brush.name='squirrel-brush';brush.castShadow=true;brush.receiveShadow=false;
 for(const [i,point] of brushSkin.joints.entries()){
  const joint=new T.Bone();joint.position.copy(point);
  if(i)joint.position.sub(brushSkin.joints[i-1]);
  (i?bones[i-1]:brush).add(joint);bones.push(joint);
 }
 brush.updateMatrixWorld(true);brush.bind(new T.Skeleton(bones));
 // Every pose fits inside the full length of the brush, including its fur.
 brush.boundingSphere=new T.Sphere(new T.Vector3(),2);
 hip.getObjectByName('squirrel-tail').add(brush);
 return brush;
}
const ridingBrush=attachBrush(hips),slidingBrush=attachBrush(slideHip);
// The stage shadow map spans the entire park. Its texels are larger than facial features.
for(const rig of [skater,kneeSlider])rig.traverse(part=>{if(part.isMesh)part.receiveShadow=false});
// Each pair is one observed cross-section of the brush in world space.
const sweepLife=.24,sweepSamples=18;
const sweepHistory=Array.from({length:sweepSamples},()=>({
 tip:new T.Vector3(),inner:new T.Vector3(),time:0,pulse:0
}));
const sweepGeometry=new T.PlaneGeometry(1,1,1,sweepSamples-1);
const sweepVertices=sweepGeometry.getAttribute('position').setUsage(T.DynamicDrawUsage);
const sweepColors=new T.BufferAttribute(new Float32Array(sweepVertices.count*4),4).setUsage(T.DynamicDrawUsage);
sweepGeometry.setAttribute('color',sweepColors);
sweepGeometry.setDrawRange(0,0);
const sweepPalette={
 whip:{ink:new T.Color(0xff1976),accent:new T.Color(0xffb321)},
 rotor:{ink:new T.Color(0xa543ff),accent:new T.Color(0x2cfcff)},
 save:{ink:new T.Color(0x00edb7),accent:new T.Color(0xe1ff38)}
};
const sweepColor=new T.Color();
const tailSweep=new T.Mesh(sweepGeometry,new T.MeshBasicMaterial({
 vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false
}));
tailSweep.name='tail-sweep';tailSweep.visible=false;tailSweep.frustumCulled=false;scene.add(tailSweep);
let sweepTime=0,sweepCount=0,sweepAction=null,sweepKind='whip';
function renderTailSweep(brush,trick,grind,saveAge,dt,reset){
 const action=trick?player.tailTrick:saveAge<.64?grind:null;
 if(reset||(action&&action!==sweepAction))sweepCount=0;
 sweepAction=action;
 if(state!=='playing'||reducedMotion||brush!==ridingBrush)sweepCount=0;
 else{
  sweepTime+=dt;
  if(action){
   // Keep a live tip at display rate and retain earlier poses at up to 60 Hz.
   if(!sweepCount)sweepCount=1;
   else if(dt>0&&(sweepCount===1||sweepHistory[0].time-sweepHistory[1].time>=1/60-1e-7)){
    sweepHistory.unshift(sweepHistory.pop());
    sweepCount=Math.min(sweepCount+1,sweepSamples);
   }
   const sample=sweepHistory[0],bones=brush.skeleton.bones;
   bones[bones.length-1].getWorldPosition(sample.tip);
   bones[bones.length-3].getWorldPosition(sample.inner);
   sample.time=sweepTime;
   const phase=trick?trick.phase:saveAge/.64;
   sample.pulse=1-T.MathUtils.smoothstep(Math.abs(phase-.45),.04,.19);
   sweepKind=trick?.kind??'save';
  }
  while(sweepCount&&sweepTime-sweepHistory[sweepCount-1].time>=sweepLife)sweepCount--;
 }
 tailSweep.visible=sweepCount>=2;
 sweepGeometry.setDrawRange(0,Math.max(0,sweepCount-1)*6);
 if(!tailSweep.visible)return;
 const {ink,accent}=sweepPalette[sweepKind];
 for(let i=0;i<sweepCount;i++){
  const {tip,inner,time,pulse}=sweepHistory[i];
  const alpha=1-T.MathUtils.smoothstep((sweepTime-time)/sweepLife,.16,1);
  const edge=2*i;
  sweepVertices.setXYZ(edge,tip.x,tip.y,tip.z);
  sweepVertices.setXYZ(edge+1,inner.x,inner.y,inner.z);
  sweepColor.lerpColors(ink,accent,pulse);
  sweepColors.setXYZW(edge,sweepColor.r,sweepColor.g,sweepColor.b,alpha);
  sweepColor.lerp(ink,.35).multiplyScalar(.53);
  sweepColors.setXYZW(edge+1,sweepColor.r,sweepColor.g,sweepColor.b,alpha*.72);
 }
 sweepVertices.needsUpdate=true;
 sweepColors.needsUpdate=true;
}
const brushEuler=new T.Euler(0,0,0,'YZX'),brushRotation=new T.Quaternion(),parentRotation=new T.Quaternion();
let lastBrush=null;
// Whip winds up and cracks open from root to tip. Rotor sweeps a broad fan
// opposite the rider's turn, then gathers. The tip sees each beat a little later.
function trickBeat(trick,fraction){
 const phase=clamp((trick.phase-.13*fraction)/(1-.13*fraction),0,1);
 const envelope=Math.sin(Math.PI*phase)**2;
 return trick.kind==='whip'
  ? envelope*Math.tanh((phase-.38)*12)
  : envelope*Math.sin(TAU*(phase-.37));
}
function renderTail(p,dt){
 if(state==='paused')return;
 const slide=p.bail>0,brush=slide?slidingBrush:ridingBrush,bones=brush.skeleton.bones;
 const reset=tailNeedsReset||lastBrush!==brush;
 tailNeedsReset=false;lastBrush=brush;
 const trick=p.air?p.tailTrick:null;
 const finishedWhip=p.air&&p.tailDone==='whip';
 brush.material.emissive.setHex(trick?0xffdda0:0xffa73b);
 brush.material.emissiveIntensity=finishedWhip
  ? (reducedMotion?.48:1.15*clamp(1-(p.flight-p.whipFinishedAt)/.24,0,1))
  : (trick ? .75 : 0);
 const grind=p.coping?.type==='grind'?p.coping:null;
 const saveAge=grind?.counterweightAt!=null?grind.age-grind.counterweightAt:Infinity;
 const flight=p.air?Math.sin(Math.PI*clamp(p.flight/Math.max(.01,p.airTime),0,1)):0;
 const turn=p.air?Math.sin(Math.PI*p.spinProgress)*p.spinSign:0;
 const pump=!p.air&&!slide&&down('Space')?clamp(1-p.y/3.25,0,1):0;
 const load=clamp(p.landingCompression/.24,0,1);
 const uphill=ramp(p.s).ty*p.u,steer=clamp(p.vz/3,-1,1);
 const speed=clamp(Math.abs(p.u)/10,0,1),fakie=!p.air&&isFakie(p);
 const curl=clamp(.83*pump+.94*load,0,1),rolling=!p.air&&!p.coping&&!slide?speed:0;
 const bracing=finishedWhip&&p.landingAttempt?.whip&&!landingFault();
 const trail=slide?.15*(1-p.bailRecover):clamp(.22*speed*(fakie?.12:1)+.69*flight+.17*clamp(uphill/8,-1,1),0,.92);
 // Use absolute tangent rotations along the chain. Each joint has a faster
 // response than its successor, so reversals travel down the brush.
 parentRotation.identity();
 for(let i=0;i<bones.length-1;i++){
  const bone=bones[i],f=(i+.5)/(bones.length-1),rest=brushSkin.headings[i];
  const coil=-.70+2.42*f**1.55;
  let pitch=lerp(trail*(.14+.2*f+1.18*f*f-rest),coil,curl);
  pitch+=rolling*.11*Math.sin(.95*p.s-1.5*f)*Math.sin(Math.PI*f);
  let sweep=steer*.43+turn*.53+rolling*(.14*Math.sin(.7*p.s-1.6*f)+(fakie?.43:0));
  let bank=.39*steer+.28*turn;
  // Reach back for balance before contact. The landing load then curls the brush in.
  if(bracing)pitch=lerp(pitch,.15+.85*f*f-rest,.72*f);
  if(slide){
   pitch+=.46*(1-f)*(1-p.bailRecover);
   sweep=.24*steer;bank=.08*steer;
  }
  if(saveAge<.72){
   const phase=clamp((saveAge-.065*f)/.65,0,1);
   // Cast the brush from the hip, hold its weight out, then gather the tip.
   const reach=T.MathUtils.smoothstep(phase,0,.26)*(1-T.MathUtils.smoothstep(phase,.41,1));
   const direction=grind.counterweightDirection*Math.sign(grind.vz);
   pitch=lerp(pitch,.38+.48*f-rest,reach);
   sweep=lerp(sweep,direction*1.85,reach);
   bank=lerp(bank,direction*.80,reach);
  }
  if(trick){
   const beat=trickBeat(trick,f),sign=trick.direction;
   if(trick.kind==='whip'){
    // Straighten even the hooked tip on the snap before it springs back.
    pitch=lerp(pitch,-.06+.56*f*f-rest,Math.max(0,beat));
    pitch=lerp(pitch,coil,Math.max(0,-beat));
    sweep+=sign*beat*.88;
   }else{
    // Keep the outer third hooked as the fan banks into the lateral plane.
    pitch=lerp(pitch,.10+.27*f+3.1*f*f-rest,Math.abs(beat)*.94);
    sweep-=sign*beat*1.40;bank-=sign*beat*.86;
   }
  }
  const yaw=sweep*(.32+.8*f),roll=bank*(.25+.75*f);
  const follow=reset?1:1-Math.exp(-dt*(trick||saveAge<.72?44-17*f:21-13*f));
  // Filter absolute angles first. Filtering successive local joint rotations
  // compounds errors through the chain and causes the tip to flick at contact.
  const angles=bone.userData;
  angles.pitch=lerp(angles.pitch||0,pitch,follow);
  angles.sweep=lerp(angles.sweep||0,yaw,follow);
  angles.roll=lerp(angles.roll||0,roll,follow);
  brushRotation.setFromEuler(brushEuler.set(angles.pitch,angles.sweep,angles.roll,'YZX'));
  bone.quaternion.copy(parentRotation).invert().multiply(brushRotation);
  parentRotation.copy(brushRotation);
 }
 renderTailSweep(brush,trick,grind,saveAge,dt,reset);
}
function renderKneeSlide(p){
 const active=p.bail>0;
 kneeSlider.visible=active;skater.visible=!active;
 if(!active)return;
 const q=ramp(p.s),angle=Math.atan2(q.ty,q.tx),dir=p.bailDirection||1;
 kneeSlider.position.set(q.x,q.y+.009,p.z);kneeSlider.rotation.set(0,0,angle);kneeFrame.rotation.y=dir<0?Math.PI:0;
 const recover=p.bailPhase==='recover'?p.bailRecover:0;
 // Controlled impact compression and subsequent get-up; presentation never moves physics.
 const impact=Math.exp(-p.bailAge*9)*Math.sin(p.bailAge*24)*.07;
 slideUpper.position.y=impact+recover*.3;
 const speed=clamp(Math.abs(p.u)/8,0,1),brace=Math.max(speed,Math.exp(-p.bailAge*5));
 const stand=T.MathUtils.smoothstep(recover,.22,1),weightShift=Math.sin(Math.PI*recover);
 // Elbows take the impact in front of the ribs. As the pads slow, Juno
 // eases the guard, reaches over her knees to rise, then lets her arms drop.
 for(const {side,upper,lower} of slideArms){
  skateShoulder(side,shoulderTarget,slideTorso);
  wristTarget.set(lerp(.24+.12*brace,.02,stand)+.11*weightShift,
   lerp(-.34+.20*brace,-.52,stand),-side*(.065+.06*brace)).add(shoulderTarget);
  solveSkateArm(upper,lower,shoulderTarget,wristTarget,elbowPole.set(-.55,-.70,-side*.55),side);
 }
 for(const {upper,lower,shoe,pad,z} of slideLegs){
  const kx=lerp(.03,-.10,recover),ky=lerp(.17,.55,recover);
  const ankle=[lerp(-.42,-.16,recover),lerp(.34,.286,recover),z];
  bone(upper,[-.3,.58+recover*.3+impact,z*.7],[kx,ky,z]);
  bone(lower,[kx,ky,z],ankle);
  // Rotate the foot about the anatomical ankle inside the cuff. As Juno stands,
  // both wheel pairs settle on the plane and the calf stays in the boot.
  shoe.rotation.set(0,0,lerp(-1.08,0,recover));shoe.rotateY(Math.PI/2);
  shoe.position.set(...ankle).sub(bootCuff.clone().applyQuaternion(shoe.quaternion));
  pad.position.set(kx+.025,ky-.055*(1-recover),z);
  pad.rotation.set(0,0,lerp(-Math.PI/2,0,recover));pad.rotateY(Math.PI/2);
 }

 slideUpper.rotation.z=-.07*speed*(1-recover);
}

const camTarget=new T.Vector3(),lookTarget=new T.Vector3(),smoothLook=new T.Vector3(-3,2,0);let sceneTime=0,facing=1,grabBlend=0,yawShown=0;
// Pose reads simulation facing. Only camera and visual blends advance in render().
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
function render(dt,p=player){
 // Resizing a WebGL canvas clears it. Apply any size change in the frame that repaints it.
 resize();
 sceneTime+=dt;const atMenu=state==='menu';spotMarker.visible=!atMenu&&!practice;spotMarker.position.z=p.spotLane;let q,riding;
 if(atMenu){const s=reducedMotion?5:Math.sin(sceneTime*.58)*L*.92;q=ramp(s);skater.position.set(q.x,q.y,1);skater.rotation.set(0,0,Math.atan2(q.ty,q.tx));facing=reducedMotion||Math.cos(sceneTime*.58)>=0?1:-1;yawShown=facing*Math.PI/2;yaw.rotation.set(0,yawShown,0);flipPivot.rotation.set(0,0,0);body.rotation.set(0,0,0);grabBlend=0;pose(.35,false)}else{
 q=ramp(p.s);skater.position.set(p.x,p.y,p.z);
 if(p.air){
  const t=clamp(p.flight/p.airTime,0,1);skater.rotation.set(0,0,p.side*Math.PI/2*(1-Math.sin(Math.PI*t)));yawShown=p.launchFacing*Math.PI/2+p.spin+Math.PI*(t*t*(3-2*t));yaw.rotation.set(0,yawShown,0);
  const kick=p.flipTime>0?Math.sin(Math.PI*(1-p.flipTime/p.flipDuration)):0;
  grabBlend=clamp(grabBlend+(down('KeyS')&&!p.poseGrabSuppressed&&!down('KeyF')&&p.airPoseBlend===0&&p.specialTime<=0?dt:-dt)/.15,0,1);body.rotation.set(0,0,0);
  if(p.specialTime>0){const st=1-p.specialTime;flipPivot.rotation.set(-TAU*st,0,0);const tuck=clamp(Math.min(st-.1,.9-st)/.15,0,1);pose(lerp(.42,.95,tuck),false,0,0,0,0,{air:Math.sin(Math.PI*t)**2,fold:tuck,landing:T.MathUtils.smoothstep(t,.68,1)})}
  else{
   flipPivot.rotation.set(0,0,0);
   const glide=p.flipTime>0?0:Math.sin(Math.PI*t)**2*(1-p.airPoseBlend)*(1-grabBlend);
   pose(lerp(lerp(.42,.72,p.airPoseBlend),.95,grabBlend),grabBlend,0,kick,0,0,{
    air:Math.sin(Math.PI*t)**2,fold:Math.sin(Math.PI*p.spinProgress)**2,landing:T.MathUtils.smoothstep(t,.68,1),
    glide,lead:Math.sin(TAU*t),fakie:p.launchStance<0,tailTrick:p.tailTrick,
    airPose:p.airPoseShown,airPoseBlend:p.airPoseBlend});
   renderAirPose(p);
  }
 }else{
  grabBlend=0;const o=p.outro,slide=o?o.slide:0,cheer=o?o.pose:0;skater.rotation.set(0,0,Math.atan2(q.ty,q.tx));flipPivot.rotation.set(0,0,0);
  let yawTarget=p.facing*Math.PI/2+p.vz*.08+slide*(Math.PI/2-.25)*(p.u<0?-1:1);
  if(p.hop){const t=clamp(p.hop.age/MOVES.hopDuration,0,1),lift=4*MOVES.hopHeight*t*(1-t);skater.position.x-=q.ty*lift;skater.position.y+=q.tx*lift;yawTarget=p.hop.fromFacing*Math.PI/2+p.hop.turnSign*Math.PI*t;yawShown=yawTarget}
  else yawShown+=wrapAngle(yawTarget-yawShown)*(1-Math.exp(-dt*14));
  yaw.rotation.set(0,yawShown,0);body.rotation.set(0,0,-slide*.22);const pumping=T.MathUtils.smoothstep(p.pumpPose,0,1),compression=clamp(p.landingCompression/.24,0,1);
  const cruise=p.hop||p.coping||p.bail||p.poseExit||o?0:T.MathUtils.smoothstep(Math.abs(p.u),.8,7)*q.tx*q.tx;
  const pumpDepth=lerp(.18+slide*.4+.20*cruise,.9,pumping);
  const crouch=Math.max(lerp(pumpDepth,.42,q.ty**4),compression*.68,p.hop?.45:0);
  riding={crouch,cruise,pump:pumping*clamp(1-q.y/3.25,0,1),grade:q.ty*p.facing,
   load:clamp(4*q.tx*Math.abs(q.ty),0,1)*clamp(p.u*p.u/(G*R),0,1),
   fold:p.hop?.45*Math.sin(Math.PI*p.hop.age/MOVES.hopDuration)**2:0,compression,fakie:isFakie()};
  pose(cheer>0?lerp(.18,.06+Math.max(0,Math.sin(sceneTime*7))*.06,cheer):crouch,false,cheer,0,0,0,riding);
 }
 }
 renderBeachBar();renderKneeSlide(p);renderCoping(p,riding);renderTail(p,dt);
 if(state!=='paused'){
  const layers=broadcastLayers();
  channelLamps.forEach(({lamp,color},i)=>lamp.material.color.setHex(i<layers?color:0x455561));
  if(mode==='tape'&&layers>=2&&!reducedMotion){
   const brightness=.72+.56*bassLampPulse();
   channelLamps[1].lamp.material.color.multiplyScalar(brightness);
   bassIndicator.style.filter='brightness('+brightness.toFixed(2)+')';
  }else if(bassIndicator.style.filter)bassIndicator.style.removeProperty('filter');
 }
 const narrow=camera.aspect<1.2,zoom=narrow?clamp((cameraMode===0?.92:1.05)/camera.aspect,1.15,2.15):1;const targetX=atMenu?-5:p.x*.10,targetY=atMenu?2.1:2.1+Math.max(0,p.y-H)*.12;
 if(cameraMode===0)camTarget.set(0,9*zoom,30*zoom);
 else if(cameraMode===1)camTarget.set(targetX+21*zoom,15*zoom,28*zoom);
 else if(cameraMode===2){
   // Film from inside the front deck. Lead the rider across the flat, then hold the lip in frame.
   const lead=p.air?0:clamp(p.u*q.tx*.16,-1.5,1.5);
   camTarget.set(clamp(p.x+lead+2.1,-5.0,5.3),p.y+1.83,p.z+(narrow?8.9:5.9));
 }
 else if(cameraMode===3)camTarget.set(0,38*zoom,.35);
 else camTarget.set(-21*zoom,12*zoom,-24*zoom);

 scene.fog.near=24*zoom;scene.fog.far=105*zoom;const camDt=cameraSnap?10:dt;camera.position.lerp(camTarget,1-Math.exp(-camDt*(cameraMode===2?6:2.3)));
 if(cameraMode===2){
   // On the wall the rider extends into the ramp, horizontally away from the wheels.
   const centerX=narrow&&!p.bail?-Math.sin(skater.rotation.z)*.8:0;
   lookTarget.set(p.x+centerX+(p.air?0:p.u*q.tx*.08),p.y+1,p.z);
 }
 else lookTarget.set(cameraMode===0||cameraMode===3?0:targetX,cameraMode===3?0:targetY,0);
 smoothLook.lerp(lookTarget,1-Math.exp(-camDt*(cameraMode===2?10:2.8)));camera.lookAt(smoothLook);cameraSnap=false;
 renderWheelExposures(dt);
 if(state==='playing'||atMenu){for(let i=particles.length-1;i>=0;i--){const o=particles[i];o.life-=dt;o.v.y-=G*dt;o.m.position.addScaledVector(o.v,dt);o.m.rotation.x+=dt*4;if(o.life<=0){scene.remove(o.m);o.m.geometry.dispose();particles.splice(i,1)}}}
 if(audio){audio.rollGain.gain.setTargetAtTime(state==='playing'&&!p.air&&p.bail<=0?Math.min(.05,Math.abs(p.u)*.003):0,audio.ctx.currentTime,.04);audio.rollFilter.frequency.value=250+Math.abs(p.u)*45}
 renderer.render(scene,camera);
}
function resize(){
 const el=$('stage'),w=el.clientWidth,h=el.clientHeight;
 if(!w||!h)return;
 if(camera.aspect!==w/h){camera.aspect=w/h;camera.updateProjectionMatrix()}
 // Keep sample density steady during a run. Budget very large displays by total area.
 const density=$('highResolution').checked?Math.min(devicePixelRatio,2):1;
 const scale=Math.min(density,Math.sqrt(6400000/(w*h)));
 const width=Math.round(w*scale),height=Math.round(h*scale);
 if(renderer.domElement.width!==width||renderer.domElement.height!==height)renderer.setSize(width,height,false);
}
function advanceFrame(elapsed){
 if(state==='menu')return;
 const dt=Math.min(elapsed,.08);
 if(state==='playing' && !document.hidden){
  acc+=practice?.slow&&counterweightReady(player.coping)?dt/3:dt;
  // The sequencer keeps wall time. Credit the radio clock for time outside the physics catch-up cap.
  if(elapsed>dt)stepTape(elapsed-dt);
  while(acc>=DT&&state==='playing'){acc-=DT;saveMotion();physics(DT)}
  updateHUD();
 }
 render(state==='paused'?0:dt,sampleMotion(acc/DT));
}
function frame(now){requestAnimationFrame(frame);const elapsed=Math.max(0,(now-last)/1000);last=now;advanceFrame(elapsed)}
let panelOpener=null;
function openPanel(id){panelOpener=document.activeElement;returnPanel=state;if(state==='playing'){setState('paused');returnPanel='paused'}$(id).hidden=false;$(id).tabIndex=-1;$(id).focus({preventScroll:true});$(id).scrollTop=0}
function closePanel(id){$(id).hidden=true;const opener=panelOpener;panelOpener=null;if(opener instanceof HTMLElement&&opener!==document.body&&opener.isConnected&&!opener.closest('[hidden]')){opener.focus();return}if(returnPanel==='paused')$('resumeBtn').focus();else $(id==='help'?'howBtn':'settingsBtn').focus()}
function pause(){if(!$('help').hidden){closePanel('help');return}if(!$('settings').hidden){closePanel('settings');return}if(state==='playing')setState('paused');else if(state==='paused')setState('playing')}
function keyPress(code){if(state!=='playing'||player.outro)return;const p=player;
 if(code==='KeyT'){
  if(p.coping?.type==='grind')counterweight(p.coping);
  else startTailTrick();
 }
 if(code==='KeyA')doTrick('flip');
 if(code==='KeyE')doTrick('special');
 if(code==='KeyD')requestCoping('plant');
 if(code==='ArrowUp'||code==='ArrowDown')requestCoping('grind',code==='ArrowUp'?-1:1);
 if(code==='ArrowLeft'||code==='ArrowRight'){const dir=code==='ArrowLeft'?-1:1;if(p.coping?.variant==='death')turnHandstand(dir);else if(!p.air&&!p.coping)requestHop(dir)}
 if(code==='KeyF'){if(p.coping?.type==='grind'){p.coping.fiveO=!p.coping.fiveO;p.coping.balanceV+=.16*Math.sign(p.coping.vz)}else if(p.coping?.type==='plant')beginHandstand();else if(!p.air)requestCoping('stall')}
 if(code==='Space'){if(p.coping?.type==='grind')exitCoping();else pressRideTiming()}
}
const gameCodes=['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyA','KeyS','KeyD','KeyF','KeyE','KeyT'];
addEventListener('keydown',e=>{if($('tapePlan').open)return;const panel=['help','settings','paused','results'].map($).find(el=>!el.hidden);if(panel&&e.code==='Tab'){const stops=[...panel.querySelectorAll('button,input,select,a[href],summary')].filter(el=>el.getClientRects().length&&!el.disabled);const i=stops.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();stops.at(-1)?.focus()}else if(!e.shiftKey&&(i===stops.length-1||i===-1)){e.preventDefault();stops[0]?.focus()}return}if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;if(state==='playing'&&gameCodes.includes(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();pause();return}if(/^Digit[1-5]$/.test(e.code)){setCamera(Number(e.code.slice(-1))-1);return}if(e.code==='KeyK'){setCamera(cameraMode+1);return}if(e.code==='KeyB'){toggleSound();return}if(state!=='playing')return;const alreadyPumping=e.code==='Space'&&down('Space');keys.add(e.code);if(!alreadyPumping)keyPress(e.code)});
addEventListener('keyup',e=>{const was=keys.delete(e.code);if(state==='playing')releaseControl(e.code);if(was&&e.code==='Space'&&state==='playing'&&!player.outro&&!down('Space'))endPumpHold(true)});
document.querySelectorAll('#touch button').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();if(state!=='playing')return;b.setPointerCapture(e.pointerId);const code=b.dataset.key,alreadyPumping=code==='Space'&&down('Space');touchKeys.set(e.pointerId,code);b.classList.add('pressed');if(!alreadyPumping)keyPress(code)});const release=e=>{const was=touchKeys.has(e.pointerId);touchKeys.delete(e.pointerId);b.classList.remove('pressed');if(was)releaseControl(b.dataset.key);if(was&&b.dataset.key==='Space'&&state==='playing'&&!player.outro&&!down('Space'))endPumpHold(e.type==='pointerup')};b.addEventListener('pointerup',release);b.addEventListener('pointercancel',release);b.addEventListener('lostpointercapture',release)});
$('photoBtn').onclick=takePhoto;
function leaveRide(){
 practice=null;beachBar.pose='waiting';
 initial();
 setState('menu');
 document.querySelector('.mode-selector [aria-pressed=true]').focus({preventScroll:true});
}
$('startBtn').onclick=start;
$('againBtn').onclick=()=>{
 if(practice){practice.slow=$('practiceSlow').checked;startRide()}
 else start();
};
$('pauseBtn').onclick=pause;$('resumeBtn').onclick=pause;$('quitBtn').onclick=quitRide;$('menuBtn').onclick=leaveRide;$('headerHelp').onclick=()=>openPanel('help');$('howBtn').onclick=()=>openPanel('help');$('pauseHelp').onclick=()=>openPanel('help');$('settingsBtn').onclick=()=>openPanel('settings');$('pauseSettings').onclick=()=>openPanel('settings');$('closeHelp').onclick=()=>closePanel('help');$('closeHelpTop').onclick=()=>closePanel('help');$('closeSettings').onclick=()=>closePanel('settings');$('cameraBtn').onclick=()=>setCamera(cameraMode+1);
$('retryTake').onclick=()=>mode==='beachBar'?startRide():retryTapeCut();
const MODES={
 free:{label:'FREI FAHREN',note:'Fahre so lange du willst. Auch nach einem Sturz geht es weiter. Über Pause beendest du die Fahrt.',end:'Fahrt beenden'},
 session:{label:'PUNKTEJAGD STARTEN',note:'Sammle in 90 Sekunden Punkte. Nach Ablauf fährt Juno noch ein Finale.',end:'Punktejagd beenden'},
 tape:{label:'AUF SENDUNG GEHEN',note:'Öffne drei Kanäle für dein Live-Set ohne Zeitlimit. Bei Sturz oder Zeitablauf startet der aktuelle Kanal neu.',end:'Sendung beenden'},
 beachBar:{label:'ZUR BRANDUNGSBAR',note:'Hand Tap für den Shaker, Tail Whip für den Zitruswirbel. Nach jedem Drink fährst du weiter.',end:'Barbesuch beenden'},
 practice:{label:'GRIND ÜBEN',note:'Rette einen Grind mit dem Schwanz. Nach jedem Versuch kannst du direkt den nächsten starten.',end:'Training verlassen'},
};
for(const cut of CHANNELS){
 const row=document.createElement('li'),title=document.createElement('h3'),duration=document.createElement('small'),sequence=document.createElement('p');
 title.textContent=cut.title;
 duration.textContent=cut.seconds+' s';
 sequence.textContent=cut.text+' '+cut.hint;
 row.append(title,duration,sequence);
 $('shotList').append(row);
}
$('showTapePlan').onclick=()=>{
 const drinks=mode==='beachBar';
 $('planTitle').textContent=drinks?'Die Getränkekarte':'Der Sendeplan';
 $('shotList').hidden=drinks;
 $('drinkList').hidden=!drinks;
 const saved=Object.values(beachBarMixes).filter(mix=>storage.get(mix.recordingKey)==='1').map(mix=>mix.trick);
 $('beachBarShelf').hidden=!saved.length;
 $('beachBarShelf').textContent='Mitschnitte von der Brandungsbar · '+saved.join(' / ');
 $('tapePlan').showModal();
};
// Size both text slots to their longest wrapped option at the current width.
const startLabel=$('startBtn').firstElementChild;
startLabel.replaceChildren();
for(const [id,selection] of Object.entries(MODES)){
 for(const [slot,text] of [[$('modeNote'),selection.note],[startLabel,selection.label]]){
  const option=document.createElement('span');
  option.dataset.modeText=id;
  option.textContent=text;
  slot.append(option);
 }
}
function selectMode(value){
 const selection=MODES[value];
 mode=value;
 document.body.dataset.gameMode=value;
 $('practicePace').hidden=value!=='practice';
 $('quitBtn').textContent=selection.end;
 $('showTapePlan').textContent=value==='beachBar'?'Getränkekarte':'Sendeplan';
 document.querySelectorAll('.mode-selector button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===value)));
 document.querySelectorAll('[data-mode-text]').forEach(option=>option.setAttribute('aria-hidden',String(option.dataset.modeText!==value)));
}
document.querySelectorAll('.mode-selector button').forEach(b=>b.onclick=()=>{
 selectMode(b.dataset.mode);
 storage.set(PREFS.MODE,mode);
});
$('assistMode').onchange=e=>assist=e.target.checked;
function toggleSound() {
  if (!audio || (!muted && audio.ctx.state !== 'running')) {
    muted = false;
    unlockAudio();
  } else {
    muted = !muted;
    if (!muted) unlockAudio();
  }
  updateAudio();
}
$('soundButton').onclick = toggleSound;
$('musicVol').oninput = e=>{musicVolume=Number(e.target.value)/100; updateAudio()};
$('fxVol').oninput = e=>{fxVolume=Number(e.target.value)/100; updateAudio()};
function wakeRadioAudio(e) {
  if (state !== 'menu' || audio?.ctx.state === 'running' || muted) return;
  if (e.target?.closest?.('#soundButton,#startBtn') || e.code === 'KeyB') return;
  unlockAudio();
}
function syncAudioVisibility() {
  if (document.hidden) {
    if (state === 'playing') setState('paused');
    audio?.ctx.suspend().catch(()=>{});
  } else if (!muted && (state === 'menu' || state === 'playing')) unlockAudio();
  updateAudio();
}
document.addEventListener('pointerdown',wakeRadioAudio,{capture:true,passive:true});
document.addEventListener('keydown',wakeRadioAudio,{capture:true});
addEventListener('blur',()=>{if(state==='playing')setState('paused');else clearInput()});document.addEventListener('visibilitychange',syncAudioVisibility);
$('world').addEventListener('webglcontextlost',e=>{e.preventDefault();setState('paused');$('paused').querySelector('h2').textContent='Grafik unterbrochen.';$('paused').querySelectorAll('p')[1].textContent='Lade die Seite neu, um weiterzufahren.';$('resumeBtn').textContent='SPIEL NEU LADEN';$('resumeBtn').onclick=()=>location.reload()});
const savedMode=storage.get(PREFS.MODE);
selectMode(Object.hasOwn(MODES,savedMode)?savedMode:mode);
const savedCamera=storage.get(PREFS.CAMERA);
setCamera(savedCamera===null&&!reducedMotion?2:Number(savedCamera)||0);render(1);ready=true;$('startBtn').disabled=false;if(!document.hidden)unlockAudio();requestAnimationFrame(frame);
// Opt-in deterministic harness, unavailable in normal play.
if(new URLSearchParams(location.search).has('test'))window.__skate={playRadioStep,sessionAccent,playBroadcastStep,createRadioEngine,broadcastLayers,syncAudioVisibility,get musicState(){return{layers:broadcastLayers(),muted}},get armPose(){
 const joints={};
 for(const [name,upper,lower] of [['left',armLU,armLL],['right',armRU,armRL]]){
  joints[name+'Shoulder']=body.worldToLocal(upper.localToWorld(new T.Vector3(0,-.5,0))).toArray();
  joints[name+'Elbow']=body.worldToLocal(lower.localToWorld(new T.Vector3(0,-.5,0))).toArray();
  joints[name+'Hand']=handOnArm.get(lower).position.toArray();
 }
 joints.shoulderY=(joints.leftShoulder[1]+joints.rightShoulder[1])/2;
 return joints;
},get body(){return body},get palms(){return [plantPalm,secondPalm]},get shoeL(){return shoeL},beginAir,isFakie,requestHop,MOVES,AIR_POSES,beginHandstand,turnHandstand,updateHUD,takePhoto,player,keys,ramp,physics,initial,start,setState,doTrick,popRelease,land,bail,finish,remainingAir,rideTiming,RIDE,get state(){return state},get audio(){return audio},get constants(){return{G,R,FLAT,VERT,H,L,DT}},setMode:selectMode,tapeView,retryTapeCut,get renderer(){return renderer},render,advanceFrame,stepKneeSlide,slideContact,keyPress,releaseControl,requestCoping,captureCoping,stepCoping,exitCoping,plantReleaseReady,setCamera,get cameraMode(){return cameraMode},PREFS,CREW,OUTRO,COPING,challenges,challengeAt,checkChallenge,bankContact,beginOutro,stepOutro,get torso(){return torso},get shoeR(){return shoeR},get skater(){return skater},get yawGroup(){return yaw},get stance(){return{facing:player.facing,fakie:isFakie()?-1:1,yawShown}},get kneeSlider(){return kneeSlider},get scene(){return scene},get camera(){return camera}};
} catch(error){console.error(error);$('startBtn').hidden=true;$('loadError').hidden=false;$('loadError').textContent='Die Rampe konnte nicht starten. Aktiviere WebGL und lade die Seite neu. '+error.message;}

})();
