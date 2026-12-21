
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
let mode='tape',state='menu',returnPanel='menu',cameraMode=0,cameraSnap=false,pixel=false,assist=true,clock=0,acc=0,last=performance.now(),toastTime=0,toastText='',toastSub='',ready=false;
const keys=new Set(),touchKeys=new Map();
const autoKeys=new Set();
// While the session outro runs, the rider is on autopilot and only autoKeys count.
const down=(...codes)=>codes.some(c=>player.outro?autoKeys.has(c):keys.has(c)||[...touchKeys.values()].includes(c));
const player={};
// Render between the two most recent physics ticks. Discrete trick/contact decisions stay with the simulation.
const motionFields=['x','y','z','s','flight','spin'];
const previousMotion={},displayMotion=Object.create(player);
let hasPreviousMotion=false;
function saveMotion(){
 for(const key of motionFields)previousMotion[key]=player[key];
 previousMotion.air=player.air;
 previousMotion.hop=player.hop;
 previousMotion.hopAge=player.hop?.age;
 hasPreviousMotion=true;
}
function sampleMotion(alpha){
 if(!hasPreviousMotion)return player;
 for(const key of motionFields)displayMotion[key]=lerp(previousMotion[key],player[key],alpha);
 // A new flight starts with its own clock and yaw. A hop has its own lifetime too.
 if(previousMotion.air!==player.air){displayMotion.flight=player.flight;displayMotion.spin=player.spin}
 displayMotion.hop=player.hop;
 if(player.hop&&previousMotion.hop===player.hop){
  displayMotion.hop={...player.hop,age:lerp(previousMotion.hopAge,player.hop.age,alpha)};
 }
 return displayMotion;
}
// Arc length coordinates keep motion smooth at the floor / circular transition / vert joins.
function ramp(s){const side=Math.sign(s)||1,d=Math.abs(s);if(d<=FLAT)return{x:s,y:0,tx:1,ty:0};if(d<=L-VERT){const a=(d-FLAT)/R;return{x:side*(FLAT+R*Math.sin(a)),y:R*(1-Math.cos(a)),tx:Math.cos(a),ty:side*Math.sin(a)}}return{x:side*(FLAT+R),y:R+d-(L-VERT),tx:0,ty:side}}
function initial(){hasPreviousMotion=false;acc=0;Object.assign(player,{facing:1,launchFacing:1,launchStance:1,hop:null,hopCooldown:0,landingCompression:0,airPose:null,airPoseShown:null,airPoseTime:0,airPoseBlend:0,airPoseDone:[],poseGrabSuppressed:false,s:-L+.015,u:.4,z:0,vz:0,x:-7,y:H,air:false,side:-1,vy:0,takeoffV:0,flight:0,airTime:0,apex:0,spin:0,spinFrom:0,spinTo:0,spinProgress:1,spinSign:1,spinTotal:0,spinCooldown:0,flipTime:0,flipDuration:.62,flipCount:0,grabTime:0,grabDone:false,specialTime:0,specialDone:false,special:0,score:0,time:90,combo:0,bestCombo:0,landed:0,bails:0,bestAir:0,stale:{},base:0,tricks:[],bail:0,bailAge:0,bailPhase:"",bailRecover:0,bailRest:0,coping:null,copingRequest:null,pendingContact:null,poseExit:null,popWindow:0,popCharged:false,challengeIndex:0,challengeFlags:new Set(),lastBank:null,lastSide:0,ending:false,outro:null,spotLane:0,spotHits:0});resetRideTiming()}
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
function settleFacing(){const p=player;p.facing=-(p.launchFacing||p.facing)*(Math.round(p.spinTotal/180)%2?-1:1);p.landingCompression=.24}
function renderAirPose(){const p=player,b=p.airPoseBlend;if(b<=0)return;const style=p.airPoseShown;
 // Normal pose has established torso/limbs; extend its lower body for distinct skate silhouettes.
 const targets=style==='stag'?[[-.34,.47,-.36],[.34,.52,.56]]:style==='onefoot'?[[-.15,.27,-.03],[.27,.78,.37]]:[[-.2,.58,.2],[.2,.58,.2]];
 const ankles=[shoeL,shoeR].map((shoe,i)=>{shoe.position.lerp(new T.Vector3(...targets[i]),b);return shoe.position.toArray()});
 const drop=.31*.7,hipsY=.87-drop*.7;
 for(const [i,upper,lower,pad] of [[0,legLU,legLL,kneePadL],[1,legRU,legRL,kneePadR]]){const a=ankles[i],side=i?1:-1,hip=[side*.14,hipsY,0],knee=[side*(style==='stag'?.32:.22),lerp(.52,a[1]+.20,b),lerp(.12,a[2]+.14,b)];bone(upper,hip,knee);bone(lower,knee,[a[0],a[1]+.07,a[2]]);pad.position.set(knee[0],knee[1]-.02,knee[2]+.02)}
}

const renderer=new T.WebGLRenderer({canvas:$('world'),antialias:true,alpha:false,powerPreference:'high-performance'});renderer.setPixelRatio(1);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.setClearColor(0x9bbdc9);
const scene=new T.Scene();scene.background=new T.Color(0x9bbdc9);scene.fog=new T.Fog(0x9bbdc9,48,95);
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
const camera=new T.PerspectiveCamera(42,1,.1,190);camera.position.set(0,9,30);
const hemi=new T.HemisphereLight(0xdfe9e7,0x7c7250,2);scene.add(hemi);const fillLight=new T.DirectionalLight(0xd9e7f0,.85);fillLight.position.set(12,17,18);scene.add(fillLight);const sun=new T.DirectionalLight(0xffe7b4,2.5);sun.position.set(-15,25,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-28;sun.shadow.camera.right=28;sun.shadow.camera.top=24;sun.shadow.camera.bottom=-24;sun.shadow.normalBias=.025;scene.add(sun);
const materials=new Map();function mat(c){if(!materials.has(c))materials.set(c,new T.MeshLambertMaterial({color:c}));return materials.get(c)}
function mesh(g,c,parent=scene){const m=new T.Mesh(g,typeof c==='number'?mat(c):c);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
function box(w,h,d,c,x=0,y=0,z=0,parent=scene){const m=mesh(new T.BoxGeometry(w,h,d),c,parent);m.position.set(x,y,z);return m}
function rod(a,b,r,c,parent=scene){const av=new T.Vector3(...a),bv=new T.Vector3(...b),v=bv.clone().sub(av);const m=mesh(new T.CylinderGeometry(r,r,v.length(),6),c,parent);m.position.copy(av.add(bv).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return m}
function quad(points,c,parent=scene){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([...points[0],...points[1],...points[2],...points[0],...points[2],...points[3]],3));g.computeVertexNormals();const m=mesh(g,new T.MeshLambertMaterial({color:c,side:T.DoubleSide}),parent);return m}
function signTexture(lines,bg,fg,w=512,h=256){const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);ctx.strokeStyle=fg;ctx.lineWidth=8;ctx.strokeRect(12,12,w-24,h-24);ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';lines.forEach((line,i)=>{ctx.font=`bold ${line.size||48}px ${line.pixel?'Pixel':'Courier New'},monospace`;ctx.fillText(line.text,w/2,(i+.5)*h/lines.length,w-50)});const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;tx.magFilter=T.NearestFilter;return tx}
function sign(lines,bg,fg,w,h,x,y,z){const m=mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:signTexture(lines,bg,fg),side:T.DoubleSide}));m.position.set(x,y,z);return m}
// The grey riding surface, green wall, sports fence and woodland come from the park photos.
// Dimensions retain the original 4.5 m vert gameplay: this is a Heusenstamm-inspired remix.
let seed=6407;function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
const park=new T.Group();scene.add(park);
box(180,.3,170,0x566348,0,-.52,0);box(25,.22,24,0x565957,0,-.22,0);
const surfaceCanvas=document.createElement('canvas');surfaceCanvas.width=1024;surfaceCanvas.height=1024;const sc=surfaceCanvas.getContext('2d');sc.fillStyle='#9aa5ad';sc.fillRect(0,0,1024,1024);
for(let i=0;i<21000;i++){const v=100+Math.floor(rand()*80);sc.fillStyle=`rgba(${v},${v+5},${v+8},${.025+rand()*.06})`;sc.fillRect(rand()*1024,rand()*1024,1+rand()*5,1+rand()*4)}
for(let i=0;i<700;i++){sc.fillStyle=`rgba(220,216,199,${rand()*.12})`;sc.beginPath();sc.ellipse(rand()*1024,rand()*1024,3+rand()*22,2+rand()*8,rand()*3,0,TAU);sc.fill()}
for(let i=0;i<95;i++){sc.strokeStyle=`rgba(43,48,52,${.05+rand()*.12})`;sc.lineWidth=.5+rand()*1.5;const x=rand()*1024,y=rand()*1024;sc.beginPath();sc.moveTo(x,y);sc.bezierCurveTo(x-9,y+25,x+14,y+40,x+rand()*12,y+70+rand()*80);sc.stroke()}
// Paint in metres of ramp arc and lane width so marks follow the sheet curvature.
sc.save();
sc.scale(1024/(2*L),1024/14);
sc.translate(L,7);
for(const side of [-1,1]){
 sc.save();
 sc.scale(side,1);
 for(const edge of [-1,1]){
  sc.save();
  sc.scale(1,edge);
  sc.fillStyle='#a3c642';
  sc.fillRect(FLAT,6.77,L-FLAT,.20);
  // Ascent marks grow towards the orange lip-pop window at 3.45 m.
  const popArc=FLAT+R*Math.acos(1-3.45/R);
  for(let i=0;i<4;i++){
   sc.fillStyle=i===3?'#f08046':'#506069';
   const x=popArc-(3-i)*.69;
   sc.beginPath();
   sc.moveTo(x,6.7);sc.lineTo(x+.22,6.7);
   sc.lineTo(x+.47,5.98-i*.19);sc.lineTo(x+.25,5.98-i*.19);sc.fill();
  }
  sc.restore();
 }
 sc.restore();
}
// Oversized wheel stamp on the flat. The transparent ink shows the panel wear.
sc.translate(0,1.9);
sc.rotate(-.14);
sc.globalAlpha=.78;
sc.strokeStyle='#374954';sc.lineWidth=.25;
sc.beginPath();sc.arc(.52,0,1.18,.32,TAU-.32);sc.stroke();
sc.strokeStyle='#dce3ce';sc.lineWidth=.14;
sc.beginPath();sc.arc(.52,0,.84,.32,TAU-.32);sc.stroke();
sc.fillStyle='#dc7142';
sc.beginPath();sc.arc(.52,0,.44,0,TAU);sc.fill();
for(let i=0;i<3;i++){
 const y=-.61+i*.42,x=-2.55+i*.34;
 sc.fillStyle=i===1?'#dce3ce':'#374954';
 sc.beginPath();sc.moveTo(x,y);sc.lineTo(-.67,y);
 sc.lineTo(-.79,y+.2);sc.lineTo(x+.34,y+.2);sc.fill();
}
sc.restore();
const rampTexture=new T.CanvasTexture(surfaceCanvas);rampTexture.colorSpace=T.SRGBColorSpace;rampTexture.anisotropy=renderer.capabilities.getMaxAnisotropy();
const ridingMat=new T.MeshStandardMaterial({map:rampTexture,color:0xe0e5e7,roughness:.80,metalness:.04,side:T.DoubleSide});
const N=128,vertices=[],uvs=[],indices=[];for(let i=0;i<=N;i++){const q=ramp(-L+2*L*i/N);for(const z of [-7,7]){vertices.push(q.x,q.y,z);uvs.push(i/N,z<0?0:1)}}for(let i=0;i<N;i++){let k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2)}const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();mesh(geo,ridingMat);
// Sheet seams and screw heads make the manufactured surface recognizable.
const linePoints=[],boltGeo=new T.SphereGeometry(.018,4,3),boltMaterial=mat(0x535a5d),boltPositions=[];
for(let z=-7;z<=7;z+=1.4){for(let i=0;i<N;i++){const a=ramp(-L+2*L*i/N),b=ramp(-L+2*L*(i+1)/N);linePoints.push(a.x,a.y+.012,z,b.x,b.y+.012,z)}for(let j=0;j<=28;j++){const q=ramp(-L+j*(2*L/28));boltPositions.push([q.x,q.y+.02,z+.045])}}
for(let k=-2;k<=2;k++){const q=ramp(k*3.1);linePoints.push(q.x,q.y+.012,-7,q.x,q.y+.012,7)}
scene.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(linePoints,3)),new T.LineBasicMaterial({color:0x4f5a61,transparent:true,opacity:.35})));
const bolts=new T.InstancedMesh(boltGeo,boltMaterial,boltPositions.length),dummy=new T.Object3D();boltPositions.forEach((p,i)=>{dummy.position.set(...p);dummy.updateMatrix();bolts.setMatrixAt(i,dummy.matrix)});scene.add(bolts);
for(const side of [-1,1]){
 box(1.65,.17,14.05,0x727777,side*7.83,H-.075,0);rod([side*7,H+.035,-7.04],[side*7,H+.035,7.04],.055,0xc4c8c3);
 for(const z of [-7.035,7.035]){const shape=new T.Shape();shape.moveTo(side*3,-.15);shape.lineTo(side*8.7,-.15);shape.lineTo(side*8.7,H);shape.lineTo(side*7,H);shape.lineTo(side*7,4);for(let j=42;j>=0;j--){let a=j/42*Math.PI/2;shape.lineTo(side*(3+4*Math.sin(a)),4*(1-Math.cos(a)))}shape.closePath();const m=mesh(new T.ShapeGeometry(shape),new T.MeshLambertMaterial({color:0x303732,side:T.DoubleSide}));m.position.z=z;}
 for(let z=-7;z<=7;z+=2.8){box(.10,H,.12,0x3d443d,side*8.6,H/2,z);box(.11,1.3,.11,0x666b5c,side*8.6,H+.65,z)}
 rod([side*8.6,H+1.25,-7],[side*8.6,H+1.25,7],.044,0x7c826f);rod([side*8.6,H+.55,-7],[side*8.6,H+.55,7],.035,0x6c7365);
}
// Faded, hand-painted green wall centered behind the far deck, facing into the pipe.
const wallCanvas=document.createElement('canvas');wallCanvas.width=1536;wallCanvas.height=512;const wc=wallCanvas.getContext('2d');wc.fillStyle='#a1b568';wc.fillRect(0,0,1536,512);
wc.strokeStyle='#65753c';wc.lineWidth=2;for(let x=0;x<1536;x+=192){wc.beginPath();wc.moveTo(x,0);wc.lineTo(x,512);wc.stroke()}wc.beginPath();wc.moveTo(0,256);wc.lineTo(1536,256);wc.stroke();
wc.textAlign='center';wc.textBaseline='middle';wc.font='220px Anton';wc.strokeStyle='#283c27';wc.lineWidth=8;wc.strokeText('HEUSENSTAMM',768,134,1460);wc.strokeText('ENTHUSIASTEN',768,384,1460);wc.fillStyle='#8d9e57';wc.fillText('HEUSENSTAMM',768,134,1460);wc.fillText('ENTHUSIASTEN',768,384,1460);
for(let i=0;i<600;i++){wc.fillStyle=`rgba(35,55,31,${rand()*.13})`;wc.fillRect(rand()*1536,rand()*512,1+rand()*4,8+rand()*95)}
const wallTex=new T.CanvasTexture(wallCanvas);wallTex.colorSpace=T.SRGBColorSpace;const wall=mesh(new T.PlaneGeometry(7.3,2.4),new T.MeshLambertMaterial({map:wallTex,side:T.DoubleSide,emissive:0x5a6833,emissiveIntensity:.18}));wall.rotation.y=Math.PI/2;wall.position.set(-8.05,H+1.21,-.7);box(.10,2.4,7.3,0x546039,-8.12,H+1.2,-.7);
// Tall welded safety gates at the deck ends.
function gate(x,z){for(let dz of [-.62,.62])box(.10,2.2,.09,0x8a917e,x,H+1.1,z+dz);box(.10,.10,1.34,0x8a917e,x,H+2.2,z);for(let dz=-.53;dz<=.55;dz+=.13)rod([x,H+.05,z+dz],[x,H+2.16,z+dz],.008,0x929a83);for(let y=H+.4;y<H+2.1;y+=.4)rod([x,y,z-.6],[x,y,z+.6],.012,0x798574)}
for(const side of [-1,1])for(let z of [-6.2,6.2])gate(side*8.58,z);
// Shared rugby ground: play runs along X, with both goal mouths facing midfield.
const sportsField={centerX:1,centerZ:-25,tryLines:[-17.8,19.8],halfWidth:11.2};
box(44,.035,24,0x677348,1,-.31,-25);
for(const z of [-36.2,-13.8])box(43.6,.025,.075,0xd2d4b7,1,-.28,z);
for(const x of [-20.8,-17.8,1,19.8,22.8])box(.075,.025,22.4,0xd2d4b7,x,-.28,-25);
// Solid 22-style lines and dashed 10-style lines identify the rugby layout.
for(const x of [-10,12])box(.065,.022,22.4,0xc9ceb6,x,-.277,-25);
for(const x of [-3,5])for(let z=-35.5;z<-14;z+=2)box(.065,.022,1,0xc9ceb6,x,-.276,z);
for(const z of [-34.2,-15.8])for(let x=-16.8;x<19;x+=2.8)box(1,.022,.06,0xc9ceb6,x,-.276,z);
function fence(ax,az,bx,bz,h){let dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len;for(let t=0;t<=len+.01;t+=3){rod([ax+ux*t,-.35,az+uz*t],[ax+ux*t,h,az+uz*t],.046,0x8e9682)}rod([ax,h,az],[bx,h,bz],.035,0x9fa28c);rod([ax,1.2,az],[bx,1.2,bz],.025,0x7b826c);const pos=[];for(let t=-h;t<len+h;t+=.28){for(let dir of [-1,1]){const lo=Math.max(0,dir>0?-t:t-len),hi=Math.min(h,dir>0?len-t:t);if(hi<=lo)continue;pos.push(ax+ux*(t+dir*lo),lo,az+uz*(t+dir*lo),ax+ux*(t+dir*hi),hi,az+uz*(t+dir*hi))}}scene.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pos,3)),new T.LineBasicMaterial({color:0x8c9683,transparent:true,opacity:.25})))}
fence(-23,-11.2,27,-11.2,5.7);fence(27,-11.2,27,-40,5.7);fence(-23,-11.2,-23,-40,5.7);fence(-23,-40,27,-40,5.7);fence(-17,10,-17,-11.2,1.4);
const fieldGoals=[];
function sharedGoal(x,outward){
 const group=new T.Group();group.name=outward<0?'west-goal':'east-goal';scene.add(group);
 const z=-25,base=-.25,top=base+2.44,half=3.66,depth=1.65;
 // Local depth always points OUT of play; the open front points at the opposite goal.
 const p=(d,y,w)=>[x+outward*d,base+y,z+w];
 const beam=(a,b,r=.055,c=0xe7e9db)=>rod(p(...a),p(...b),r,c,group);
 for(const w of [-half,half]){beam([0,0,w],[0,2.44,w],.075);beam([0,2.44,w],[depth,1.9,w],.04);beam([depth,0,w],[depth,1.9,w],.04);beam([0,0,w],[depth,0,w],.04)}
 beam([0,2.44,-half],[0,2.44,half],.075);beam([depth,1.9,-half],[depth,1.9,half],.035);beam([depth,0,-half],[depth,0,half],.035);
 const pts=[],line=(a,b)=>pts.push(...p(...a),...p(...b));
 for(let w=-half;w<=half+.001;w+=.24){line([depth,0,w],[depth,1.9,w]);line([0,2.44,w],[depth,1.9,w])}
 for(let y=0;y<=1.9;y+=.22)line([depth,y,-half],[depth,y,half]);
 for(const w of [-half,half]){for(let d=0;d<=depth;d+=.22)line([d,0,w],[d,2.44-.54*d/depth,w]);for(let y=.22;y<1.9;y+=.22)line([0,y,w],[depth,y,w])}
 group.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pts,3)),new T.LineBasicMaterial({color:0xd6dac4,transparent:true,opacity:.48})));
 // Rugby H posts share the goal line and extend above the football crossbar.
 for(const w of [-2.8,2.8]){beam([0,0,w],[0,7.2,w],.06,0xf1f0dd);box(.24,1.1,.24,0x536444,x,base+.55,z+w,group)}
 beam([0,3,-2.8],[0,3,2.8],.06,0xf1f0dd);
 fieldGoals.push({x,z,mouthDirectionX:-outward,netBackX:x+outward*depth,halfWidth:half});
}
sharedGoal(sportsField.tryLines[0],-1);sharedGoal(sportsField.tryLines[1],1);
// Woodland surrounds the sports ground: clustered oaks and tall, sparse pines.
const treeData=[];for(let i=0;i<150;i++){let side=i%3,x,z;if(side===0){x=-64+rand()*126;z=-46-rand()*22}else if(side===1){x=-31-rand()*23;z=-45+rand()*73}else{x=35+rand()*25;z=-45+rand()*65}treeData.push({x,z,h:5.5+rand()*11,pine:i%4===0})}
const trunks=new T.InstancedMesh(new T.CylinderGeometry(.16,.26,1,6),mat(0x655841),treeData.length),leaves=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),mat(0x476044),treeData.length*4);let leafIndex=0;treeData.forEach((p,i)=>{dummy.position.set(p.x,p.h*.43,p.z);dummy.scale.set(.8,p.h*.9,.8);dummy.rotation.set(0,rand()*5,0);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);for(let j=0;j<4;j++){dummy.position.set(p.x+(rand()-.5)*3,p.h*.62+j*1.1,p.z+(rand()-.5)*3);const sz=p.pine?2.0:2.3+rand()*1.8;dummy.scale.set(sz,p.pine?1.0:2.5,sz);dummy.updateMatrix();leaves.setMatrixAt(leafIndex,dummy.matrix);leaves.setColorAt(leafIndex,new T.Color().setHSL(.22+rand()*.08,.20+rand()*.18,.19+rand()*.12));leafIndex++}});trunks.castShadow=true;leaves.castShadow=true;leaves.receiveShadow=true;scene.add(trunks,leaves);dummy.scale.set(1,1,1);
// A smaller timber ramp and low street obstacles sit beside the main pipe.
function miniRamp(x,z){const group=new T.Group();scene.add(group);group.position.set(x,0,z);const points=[];for(let i=0;i<=40;i++){const s=-4+8*i/40,side=Math.sign(s),d=Math.abs(s),a=clamp((d-1.8)/1.4,0,Math.PI/2);points.push({x:s,y:d<1.8?0:1.4*(1-Math.cos(a))})}for(let i=0;i<40;i++)quad([[points[i].x,points[i].y,-2.3],[points[i+1].x,points[i+1].y,-2.3],[points[i+1].x,points[i+1].y,2.3],[points[i].x,points[i].y,2.3]],0xb69b72,group);for(let sx of [-1,1]){box(1,.13,4.7,0xb89c72,sx*4.4,1.35,0,group);for(let zz of [-2.3,0,2.3])box(.11,2.6,.11,0xa58b63,sx*4.8,1.3,zz,group);rod([sx*4.8,2.6,-2.3],[sx*4.8,2.6,2.3],.04,0xb09c75,group)}group.rotation.y=.18}
miniRamp(-17,-1);box(3.3,.32,1.3,0x777d79,-17,.0,8);rod([-19,.7,6],[-15,.7,6],.055,0x858c83);for(let x of [-18.5,-15.5])rod([x,-.1,6],[x,.7,6],.045,0x798276);
const lampHeads=[],floodLights=[];function floodlight(x,z,h){rod([x,-.3,z],[x,h,z],.075,0x7f877c);rod([x-.55,h,z],[x+.55,h,z],.055,0x7f877c);for(let dx of [-.4,.4]){const bulb=mesh(new T.BoxGeometry(.48,.12,.32),new T.MeshStandardMaterial({color:0xddd6b1,emissive:0xffd398,emissiveIntensity:.35}));bulb.position.set(x+dx,h-.05,z);bulb.rotation.x=.15;lampHeads.push(bulb)}const light=new T.PointLight(0xffdfac,15,35,2);light.position.set(x,h-.4,z);scene.add(light);floodLights.push(light)}
floodlight(-17,-12,14);floodlight(24,-12,15);floodlight(22,-38,14);floodlight(-21,-37,13);
const glowCanvas=document.createElement('canvas');glowCanvas.width=128;glowCanvas.height=128;const gc=glowCanvas.getContext('2d'),gr=gc.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,249,217,1)');gr.addColorStop(.12,'rgba(255,225,157,.65)');gr.addColorStop(.35,'rgba(255,196,100,.15)');gr.addColorStop(1,'rgba(255,184,84,0)');gc.fillStyle=gr;gc.fillRect(0,0,128,128);const glowTex=new T.CanvasTexture(glowCanvas),lampGlows=[];for(const lamp of lampHeads){const sp=new T.Sprite(new T.SpriteMaterial({map:glowTex,transparent:true,opacity:.35,depthWrite:false,blending:T.AdditiveBlending}));sp.position.copy(lamp.position);sp.scale.set(2.7,2.7,1);scene.add(sp);lampGlows.push(sp)}
function spectator(x,y,z,c,skin=0xc99078){const group=new T.Group();scene.add(group);group.position.set(x,y,z);box(.35,.57,.25,c,0,.91,0,group);box(.27,.3,.27,skin,0,1.35,0,group);box(.29,.11,.29,0x272c27,0,1.52,0,group);for(const dx of [-.12,.12]){box(.13,.47,.14,0x353c3b,dx,.4,0,group);box(.18,.11,.29,0xd6d9c9,dx,.13,.04,group)}rod([-.22,1.15,0],[-.37,.75,.08],.065,skin,group);rod([.22,1.15,0],[.37,.85,.11],.065,skin,group);return group}
const locals=[];for(let i=0;i<5;i++)locals.push(spectator(-5+i*2.1,-.15,-9,[0xa8d50d,0x545c59,0xc57243,0xb7c4bd,0x414a65][i%5],[0xc99078,0x855e48,0xe4b99b][i%3]));spectator(-7.8,H,5.4,0xe2e5d3);spectator(7.8,H,-5.5,0xa8d50d,0x855e48);
for(let x of [-10.8,10.8]){box(2.3,.1,.48,0x92917a,x,.36,-8.7);for(let dx of [-.85,.85])box(.10,.6,.4,0x787e72,x+dx,.05,-8.7)}
// Bicycles leaned against the outer deck, a familiar detail from the source photos.
function bike(x,y,z){for(let dz of [-.55,.55]){const wheel=mesh(new T.TorusGeometry(.34,.027,6,20),0x252b28);wheel.rotation.y=Math.PI/2;wheel.position.set(x,y+.34,z+dz)}for(const a of [[[x,y+.34,z-.55],[x,y+.63,z]],[[x,y+.63,z],[x,y+.34,z+.55]],[[x,y+.34,z-.55],[x,y+.34,z+.12]],[[x,y+.34,z+.12],[x,y+.63,z]],[[x,y+.34,z+.55],[x,y+.9,z+.35]]])rod(...a,.023,0x829371);box(.12,.07,.24,0x252b28,x,y+.76,z-.1)}bike(9.05,-.1,5.4);
// Original music remains synthesized; atmosphere changes only the visuals.
let atmosphere='sunset';
const skyUniforms={top:{value:new T.Color(0x6e9aaf)},bottom:{value:new T.Color(0xf3c598)}};
const sky=mesh(new T.SphereGeometry(100,24,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:skyUniforms,vertexShader:'varying vec3 vPos;void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'uniform vec3 top;uniform vec3 bottom;varying vec3 vPos;void main(){float h=clamp(normalize(vPos).y*1.8,0.0,1.0);gl_FragColor=vec4(mix(bottom,top,h),1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));sky.castShadow=false;sky.receiveShadow=false;
const sunDisk=mesh(new T.SphereGeometry(2.4,20,12),new T.MeshBasicMaterial({color:0xffedc9}));sunDisk.position.set(-24,13,-65);sunDisk.castShadow=false;
function setAtmosphere(value){if(!PREFS.ATMOSPHERES.includes(value))value='sunset';atmosphere=value;storage.set(PREFS.ATMOSPHERE,value);const night=value==='night',day=value==='day';skyUniforms.top.value.set(night?0x111e36:day?0x78accb:0x926b82);skyUniforms.bottom.value.set(night?0x616c7a:day?0xd9e3cd:0xff9b50);scene.fog.color.set(night?0x34444b:day?0xb8cbbb:0xd09a70);hemi.color.set(night?0xb4cbe4:day?0xdfe9e7:0xffd9b2);hemi.groundColor.set(night?0x354c37:0x7c7250);hemi.intensity=night?1.6:day?2.6:2.2;fillLight.intensity=night?.55:.85;sun.color.set(day?0xfff1d6:night?0xffce91:0xff973f);sun.intensity=night?.25:day?2.6:2.3;sun.position.set(day?-14:-24,day?28:9,day?-8:-20);sunDisk.visible=!night;sunDisk.material.color.set(day?0xffedc9:0xffb05b);sunDisk.position.set(-24,day?24:10,-65);floodLights.forEach(l=>l.intensity=night?550:day?0:45);lampHeads.forEach(m=>m.material.emissiveIntensity=night?4:day?0:.6);lampGlows.forEach(m=>m.material.opacity=night?.9:day?0:.25);$('atmosphereBtn').dataset.light=value;$('atmosphereLabel').textContent=night?'Flutlicht':day?'Nachmittag':'Feierabend';document.querySelectorAll('[data-atmosphere]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.atmosphere===value)))}
// Lime rings mark a changing landing lane. They reward carving without changing vert physics.
// The credited window (CREW.land) is wider than the drawn ring so the lane is forgiving to hit.
const CREW={land:1.4,grind:.9,landReward:750,grindReward:1000,lanes:[3.6,-3.6,1.7,-1.7,0]};
const spotMarker=new T.Group();scene.add(spotMarker);const spotMaterial=new T.MeshBasicMaterial({color:0xa8d50d,transparent:true,opacity:.8,side:T.DoubleSide,depthWrite:false});for(const x of [-7.015,7.015]){const ring=mesh(new T.RingGeometry(.6,.66,36),spotMaterial,spotMarker);ring.rotation.y=Math.PI/2;ring.position.set(x,H+.02,0)}
// Segmented quad skater. The body faces its travel direction; each boot carries its own four-wheel skate.
// Shared geometry and contact dimensions; character differences stay in appearance only.
const RIDER={shirt:0x2a3140,print:0xf5f4f1,pants:0x303738,skin:0xc38c77,hair:0xb9b09a,beard:0x8f8272,cap:0x16181a,badge:0xf5f4f1,boot:0xf3e4c4,lace:0x16181a,plate:0xc1c6d4,wheel:0xa8d50d,toeStop:0xff6f9a,pad:0xe5e4d5};
// Wheels rather than a deck carry the boots, so the whole body sits BODY_LIFT lower than the skateboard rig.
const BODY_LIFT=-.09,PALM_Y=2-BODY_LIFT;
const CHARACTER_KEY='heusi-rollerskate-character';
const CHARACTERS={male:{shirt:0x2a3140,pants:0x303738,accent:0xff8a3d},female:{shirt:0x853f62,pants:0x243e43,accent:0xff6f9a}};
let selectedCharacter='male';
const characterFaces=[];
// Local face coordinates point forward along +Z. The slide rig rotates the same face toward +X.
function characterFace(parent){const male=new T.Group(),female=new T.Group();parent.add(male,female);male.name='male-face';female.name='female-face';
 box(.31,.08,.31,RIDER.hair,0,.12,-.03,male);box(.33,.16,.34,RIDER.cap,0,.19,0,male);box(.34,.04,.16,RIDER.cap,0,.12,.24,male);box(.09,.06,.02,RIDER.badge,0,.19,.18,male);box(.27,.11,.06,RIDER.beard,0,-.105,.17,male);box(.2,.025,.02,RIDER.cap,0,-.04,.15,male);
 box(.32,.16,.32,0x43302c,0,.10,-.035,female);box(.34,.17,.34,0xff6f9a,0,.18,0,female);box(.08,.035,.35,0xf5f4f1,0,.255,0,female);box(.09,.23,.09,0x43302c,-.13,-.035,-.17,female);box(.11,.24,.12,0x43302c,.10,-.13,-.21,female);box(.12,.05,.12,0xff8a3d,.10,-.05,-.21,female);box(.09,.025,.02,0x9c515c,0,-.095,.15,female);
 for(const x of [-.075,.075]){box(.037,.028,.015,0x25272b,x,.014,.154,parent);box(.05,.018,.016,0x43302c,x,.060,.154,parent)}box(.05,.07,.05,RIDER.skin,0,-.018,.16,parent);
 characterFaces.push({male,female});return {male,female};}
function setCharacter(value,persist=true){if(!Object.hasOwn(CHARACTERS,value))value='male';selectedCharacter=value;const c=CHARACTERS[value];
 for(const face of characterFaces){face.male.visible=value==='male';face.female.visible=value==='female'}
 for(const m of [torso,armLU,armRU,slideTorso,...slideShirtParts])m.material=mat(c.shirt);
 for(const m of [hips,legLU,legRU,slideHip,...slideLegs.map(l=>l.upper)])m.material=mat(c.pants);
 for(const m of [shirtStripe,slideShirtStripe])m.material=mat(c.accent);
 shirtPrint.visible=value==='male';slideShirtPrint.visible=value==='male';shirtStripe.scale.x=value==='female'?1.3:1;slideShirtStripe.scale.x=value==='female'?1.3:1;
 document.querySelectorAll('[data-character]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.character===value)));
 if(persist)storage.set(CHARACTER_KEY,value);
}

function quadSkate(parent){const s=new T.Group();parent.add(s);box(.19,.17,.30,RIDER.boot,0,0,0,s);box(.2,.05,.12,RIDER.lace,0,.065,.06,s);box(.21,.06,.16,RIDER.boot,0,.085,-.05,s);box(.14,.022,.22,RIDER.plate,0,-.095,0,s);for(const sz of [-1,1]){rod([-.09,-.135,sz*.085],[.09,-.135,sz*.085],.013,RIDER.plate,s);for(const sx of [-1,1]){const w=mesh(new T.CylinderGeometry(.045,.045,.04,10),RIDER.wheel,s);w.rotation.z=Math.PI/2;w.position.set(sx*.085,-.135,sz*.085)}}const stop=mesh(new T.CylinderGeometry(.03,.026,.05,8),RIDER.toeStop,s);stop.name='toe-stop';stop.rotation.x=Math.PI/2;stop.position.set(0,-.115,.165);return s}
const skater=new T.Group();scene.add(skater);const yaw=new T.Group();skater.add(yaw);
const flipPivot=new T.Group();flipPivot.position.y=1.0;yaw.add(flipPivot);const body=new T.Group();body.position.y=BODY_LIFT-1.0;flipPivot.add(body);const hips=box(.42,.25,.29,RIDER.pants,0,.84,0,body);const torso=box(.46,.50,.28,RIDER.shirt,0,1.17,0,body);const shirtPrint=box(.12,.22,.015,RIDER.print,0,.05,.15,torso);shirtPrint.name='shirt-print';const shirtStripe=box(.32,.055,.016,0xff8a3d,0,-.12,.15,torso);shirtStripe.name='shirt-stripe';torso.name='rider-shirt';box(.21,.13,.21,RIDER.skin,0,1.48,0,body);const head=box(.29,.31,.29,RIDER.skin,0,1.66,0,body);head.name='rider-head';characterFace(head);
const limbs=[];function limb(color){const m=mesh(new T.CylinderGeometry(.074,.081,1,6),color,body);limbs.push(m);return m}const legLU=limb(RIDER.pants),legLL=limb(RIDER.skin),legRU=limb(RIDER.pants),legRL=limb(RIDER.skin),armLU=limb(RIDER.shirt),armLL=limb(RIDER.skin),armRU=limb(RIDER.shirt),armRL=limb(RIDER.skin);
// Knee and elbow pads: the park skater's kit, also the reason the bails are slides.
const kneePadL=box(.17,.13,.17,RIDER.pad,0,0,0,body),kneePadR=box(.17,.13,.17,RIDER.pad,0,0,0,body);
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
const exposureEdge=new T.Vector3(),exposureView=new T.Vector3();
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
   position.setXYZ(i*2,point.x-exposureEdge.x,point.y-exposureEdge.y,point.z-exposureEdge.z);
   position.setXYZ(i*2+1,point.x+exposureEdge.x,point.y+exposureEdge.y,point.z+exposureEdge.z);
  }
  strip.geometry.setDrawRange(0,(trail.count-1)*6);position.needsUpdate=true;strip.visible=trail.count>1;
 }
}
function bone(m,a,b){const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);m.position.copy(av.add(bv).multiplyScalar(.5));m.scale.y=d.length();m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())}
// crouch 0..1, grab 0..1: right hand closes on the right skate (Safety Grab, render-local blend), cheer: raised arms,
// kick 0..1: Liu Kang envelope (one straight leg forward and up, the other tucked; flipCount % 2 picks the kicking leg),
// stance 0..1: feet staggered along the coping for a grind, lift 0..1: back foot raised off the coping (F variant).
function pose(crouch,grab,cheer=0,kick=0,stance=0,lift=0,motion={}){const g=+grab,k=kick,drop=crouch*.31+.05*k;torso.position.y=1.17-drop;torso.rotation.z=crouch*.18;hips.position.y=.84-drop*.7;for(const c of body.children){if(c===head||c.geometry?.type==='BoxGeometry'&&c.position.y>1.4)c.userData.baseY??=c.position.y;if(c.userData.baseY)c.position.y=c.userData.baseY-drop}const hip=.87-drop*.7,knee=.52;
 const fx=lerp(.15,0,stance),fy=.27,fz=.17*stance,liftY=.22*lift,mixK=(a,b)=>a.map((v,i)=>lerp(v,b[i],k)),s=player.flipCount%2?1:-1;
 let pL=[-fx,fy+liftY,-fz-.05*lift],pR=[fx,fy,fz],rL=[-.6*lift,0,0],rR=[0,0,0],kL=[-.17,knee+liftY*.5,.12-fz*.4-.1*lift],kR=[.19,knee,.12+fz*.4];
 const hL=[-.14,hip,-fz*.4],hR=[.14,hip,fz*.4];
 if(k>0){const kickP=[s*.12,.27+.36*k,.60*k],tuckP=[-s*.15,.27+.22*k,-.08*k],tuckK=[-s*.19,knee+.16*k,.14],kickH=s>0?hR:hL,kickK=[(kickH[0]+kickP[0])/2,(kickH[1]+kickP[1]+.07)/2,(kickH[2]+kickP[2])/2];
  if(s>0){pR=mixK(pR,kickP);kR=mixK(kR,kickK);rR=[-.7*k,0,0];pL=mixK(pL,tuckP);kL=mixK(kL,tuckK);rL=[.4*k,0,0]}else{pL=mixK(pL,kickP);kL=mixK(kL,kickK);rL=[-.7*k,0,0];pR=mixK(pR,tuckP);kR=mixK(kR,tuckK);rR=[.4*k,0,0]}}
 shoeL.position.set(...pL);shoeR.position.set(...pR);shoeL.rotation.set(...rL);shoeR.rotation.set(rR[0],rR[1]+.3*g,rR[2]);
 bone(legLU,hL,kL);bone(legLL,kL,[pL[0],pL[1]+.07,pL[2]]);bone(legRU,hR,kR);bone(legRL,kR,[pR[0],pR[1]+.07,pR[2]]);kneePadL.position.set(kL[0],kL[1]-.02,kL[2]+.02);kneePadR.position.set(kR[0],kR[1]-.02,kR[2]+.02);
 const sh=1.32-drop;const mix=(a,b)=>cheer>0?a.map((v,i)=>lerp(v,b[i],cheer)):a,mixG=(a,b)=>g>0?a.map((v,i)=>lerp(v,b[i],g)):a;
 // Low, asymmetric cruising arms open during takeoff; compression moves them forward for pumping.
 const air=clamp(motion.air||0,0,1),pump=clamp(motion.pump||0,0,1),back=motion.fakie?1:0,balance=clamp(stance+air*.7,0,1);
 head.rotation.y=-.42*back*(1-g)*(1-cheer);torso.rotation.y=-.10*back*(1-g)*(1-cheer);
 let lE=mix([-.31-.16*balance,sh-.24+.12*air,.055+.07*pump],[-.44,sh+.32,.02]),lH=mix([-.40-.20*balance,sh-.40+.31*air,.14+.13*pump-.14*back],[-.36,sh+.74,.08]),rE=mixG(mix([.33+.14*balance,sh-.25+.14*air,-.025+.07*pump],[.44,sh+.32,-.02]),[.42,.68,.2]),rH=mixG(mix([.42+.20*balance,sh-.36+.34*air,.025+.15*pump+.12*back],[.36,sh+.74,-.06]),[pR[0]+.11,pR[1]-.06,pR[2]+.02]);
 // Near the kick's peak the hand on the tucked side touches that skate; the other elbow swings back.
 if(k>0){const hb=Math.max(0,(k-.6)/.4),mixH=(a,b)=>a.map((v,i)=>lerp(v,b[i],hb));if(s>0){lE=mixH(lE,[-.38,sh-.42,.02]);lH=mixH(lH,[-.13,.35+.22*k,-.02]);rE[2]-=.12*k}else{if(g<=0){rE=mixH(rE,[.38,sh-.42,.02]);rH=mixH(rH,[.13,.35+.22*k,-.02])}lE[2]-=.12*k}}
 bone(armLU,[-.23,sh,0],lE);bone(armLL,lE,lH);bone(armRU,[.23,sh,0],rE);bone(armRL,rE,rH);body.userData.armPose={leftHand:lH.slice(),rightHand:rH.slice(),shoulderY:sh}}
const landingShadow=mesh(new T.CircleGeometry(.62,16),new T.MeshBasicMaterial({color:0x46345e,transparent:true,opacity:.25,depthWrite:false}));landingShadow.rotation.x=-Math.PI/2;
const particles=[];function burst(color,count=16){for(let i=0;i<count;i++){const m=box(.09,.09,.09,color,player.x,player.y+.7,player.z);particles.push({m,life:.6+Math.random()*.4,v:new T.Vector3((Math.random()-.5)*4,Math.random()*4,(Math.random()-.5)*4)})}}
// Web Audio score: original synthpop and one legacy cassette; no external media.
const SHOP_TRACK=2,RUN_TRACK=0;
let audio=null,muted=false,musicVolume=.45,fxVolume=.65,track=SHOP_TRACK,preview=true;
const tracks=[{name:'NEON ÜBER BETON',bpm:128,style:'synthpop',scene:'ramp',bars:64,chords:[50,46,41,48,50,46,43,45],minor:[true,false,false,false,true,false,true,true]},{name:'KOPFSTEIN & KRAWALL',bpm:118,chords:[38,41,36,43,38,45,43,36],style:'grunge'},{name:'FEIERABEND AUF ROLLEN',bpm:112,style:'synthpop',scene:'shop',bars:64,chords:[48,45,41,43,48,45,41,43],minor:[false,true,false,false,false,true,false,false]}];
function unlockAudio(){try{if(!audio){const ctx=new (window.AudioContext||window.webkitAudioContext)(),master=ctx.createGain(),music=ctx.createGain(),fx=ctx.createGain(),limiter=ctx.createDynamicsCompressor();master.gain.value=.55;music.connect(master);fx.connect(master);master.connect(limiter);limiter.connect(ctx.destination);audio={...createSynthEngine(ctx,music),master,limiter,fx,next:ctx.currentTime+.05,step:0};const noise=audio.noise;const roll=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();roll.buffer=noise;roll.loop=true;filter.type='bandpass';filter.frequency.value=450;filter.Q.value=.65;gain.gain.value=0;roll.connect(filter);filter.connect(gain);gain.connect(fx);roll.start();audio.rollGain=gain;audio.rollFilter=filter;setInterval(scheduleMusic,25)}audio.ctx.onstatechange=updateAudio;audio.ctx.resume().then(updateAudio).catch(()=>{});updateAudio()}catch{ $('soundState').textContent='Audio ist in diesem Browser nicht verfügbar';}}
const freq=n=>440*Math.pow(2,(n-69)/12);
function tone(note,t,dur,vol=.08,type='square',dest=null,slide=0){if(!audio)return;const c=audio.ctx,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(freq(note),t);if(slide)o.frequency.exponentialRampToValueAtTime(freq(note+slide),t+dur);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(dest||audio.music);o.start(t);o.stop(t+dur+.01);o.onended=()=>{o.disconnect();g.disconnect()}}
function noiseHit(t,dur,vol,hz=2000,dest=null){if(!audio)return;const c=audio.ctx,n=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();n.buffer=audio.noise;f.type='highpass';f.frequency.value=hz;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);n.connect(f);f.connect(g);g.connect(dest||audio.music);n.start(t);n.stop(t+dur+.01);n.onended=()=>{n.disconnect();f.disconnect();g.disconnect()}}
// Original 32-bar chip-grunge score: 4 intro / 8 verse / 8 chorus / 4 break / 8 chorus.
// Pure event composition keeps offline previews and runtime playback in agreement.
function scoreGrungeStep(song,step,t,beat,playTone=tone,playNoise=noiseHit){
 const bar=Math.floor(step/16)%32,p=step%16,chorus=(bar>=12&&bar<20)||bar>=24,breakdown=bar>=20&&bar<24,intro=bar<4;
 const root=song.chords[bar%8],gain=chorus?1:breakdown?.42:intro?.58:.64;
 const hits=chorus?[0,3,6,8,10,14]:breakdown?[0,10]:[0,6,10,14];
 if(hits.includes(p)){
  const open=p===0||(chorus&&p===8),duration=beat*(open?2.8:.72);
  for(const [interval,level] of [[0,.075],[7,.05],[12,.027]])playTone(root+interval,t,duration,level*gain,'square');
 }
 if(p%2===0&&(!breakdown||p%4===0)){
  const walk=(p===14&&bar%2===1)?-2:0;
  playTone(root-12+walk,t,beat*1.65,.15*(chorus?1:.82),'triangle');
 }
 if(!intro||bar>=2){
  if([0,7,8,...(chorus?[11]:[])].includes(p))playTone(45,t,.16,.28,'sine',null,-27);
  if(p===4||p===12){playNoise(t,.135,.20*gain,1400);playTone(48,t,.075,.07*gain,'triangle');}
  if(p%2===0||chorus)playNoise(t,p===14&&chorus?.095:.028,(p%4===0?.043:.025)*gain,7000);
  if(p===0&&bar%4===0&&!breakdown)playNoise(t,.42,.055,4500);
 }
 if(chorus){
  const melody=[0,null,3,null,7,5,null,3,null,10,null,7,5,null,3,null];
  const note=melody[(p+(bar%2)*4)%16];
  if(note!==null)playTone(62+note,t,beat*1.25,.038,'square');
 }else if(!intro&&p===10&&bar%2===1){playTone(root+24,t,beat*2.6,.035,'triangle');}
 if([3,11,19,23,31].includes(bar)&&p>=12&&p%2===0){playNoise(t,.085,.12,1800);playTone(43-(p-12),t,.09,.08,'triangle');}
}
// Original 64-bar synthpop: 8 intro / 8 verse / 8 lift / 8 chorus /
// 8 second verse / 8 chorus / 8 breakdown / 8 final chorus.
// The event score and synthesis engine also accept an OfflineAudioContext.
function scoreSynthpopStep(song,step,t,beat,emit=renderSynthEvent){
 const bar=Math.floor(step/16)%64,p=step%16,phrase=bar%8,section=Math.floor(bar/8),shop=song.scene==='shop';
 const chorus=[3,5,7].includes(section),intro=section===0,breakdown=section===6,lift=section===2;
 const energy=chorus?1:breakdown?.38:intro?.48:lift?.76:.66;
 const root=song.chords[phrase],minor=song.minor[phrase],chord=[0,minor?3:4,7,minor?10:11];
 const send=(voice,note,duration,velocity,pan=0,offset=0)=>emit({voice,note,t:t+offset,duration,velocity,pan});
 // Seventh-chord pads spread across the stereo field; held chords leave room for the hook.
 if(p===0)chord.forEach((interval,i)=>send('pad',root+12+interval,beat*14.8,(shop?.026:.022)*energy,(i-1.5)*.30));
 // Syncopated bass in the shop, more driving octave bass on the ramp.
 const bassSteps=breakdown?[0,8]:intro&&phrase<4?[0,8]:shop?[0,3,6,8,11,14]:[0,2,4,6,8,10,12,14];
 if(bassSteps.includes(p))send('bass',root-12+(!shop&&p%4===2?12:0)+(p===14&&phrase%2===1?7:0),beat*(p===0?1.9:1.35),.13*(.75+energy*.25));
 if(!intro||phrase>=2){
  if((breakdown?[0]:shop?[0,6,8]:[0,4,8,12]).includes(p))send('kick',43,.19,.29*(.7+energy*.3));
  if(!breakdown&&(p===4||p===12))send('snare',48,.18,(shop?.13:.18)*energy);
  if((p%2===0||chorus&&!shop)&&(!breakdown||p%4===2))send('hat',0,p===14&&!intro?.10:.035,(p%4===2?.034:.020)*energy,p%4===0?-.3:.3);
  if(p===0&&phrase===0&&chorus)send('crash',0,.55,.055,.2);
 }
 // A quiet bell motif opens the shop; the verse uses space, the chorus answers with a lead.
 const shopMelody=[
  [76,null,79,null,81,null,79,76,74,null,76,null,79,null,76,null],
  [76,null,72,null,74,76,null,79,76,null,74,null,72,null,null,null],
  [77,null,81,null,79,null,77,76,74,null,77,null,76,null,72,null],
  [74,null,79,null,81,79,null,77,76,null,74,null,71,null,74,null]
 ];
 const runMelody=[
  [81,null,77,79,81,null,84,null,81,79,null,77,76,null,77,null],
  [77,null,74,null,77,81,null,79,77,null,76,74,72,null,74,null],
  [81,null,84,null,86,null,84,81,79,null,81,null,77,null,76,null],
  [79,null,76,77,79,null,84,null,82,81,null,79,76,null,72,null]
 ];
 const melody=(shop?shopMelody:runMelody)[phrase%4],note=melody[p];
 const melodic=chorus||intro&&phrase>=4||(!intro&&!breakdown&&phrase%2===1);
 if(note!==null&&melodic&&(chorus||p%4===0||p===10))send(chorus&&!shop?'lead':'bell',note,beat*(p%4===0?2.8:1.35),(chorus?.066:.042)*energy,shop?.16:-.12);
 if((chorus||lift||breakdown)&&p%2===0){
  const arp=chord[(p/2+phrase)%4]+root+24;
  send('arp',arp,beat*1.25,(breakdown?.027:.030)*energy,p%4===0?-.48:.48);
 }
 // A short rising fill announces each new section without changing the tempo.
 if(phrase===7&&p>=12&&!breakdown&&!intro){
  if(p%2===0||p===15)send('snare',48,.105,.070+(p-12)*.013,(p-13.5)*.12);
 }
}
function createSynthEngine(ctx,music){
 const noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),data=noise.getChannelData(0);let seed=1987;
 for(let i=0;i<data.length;i++){seed=(seed*1664525+1013904223)>>>0;data[i]=seed/2147483648-1;}
 const synth=ctx.createGain();synth.connect(music);
 const echo=ctx.createDelay(.5),feedback=ctx.createGain(),wet=ctx.createGain();echo.delayTime.value=.24;feedback.gain.value=.23;wet.gain.value=.16;echo.connect(feedback);feedback.connect(echo);echo.connect(wet);wet.connect(music);
 // Two gently moving delays add stereo chorus to pads, rather than detuning every instrument.
 const chorus=ctx.createGain();
 for(const side of [-1,1]){
  const delay=ctx.createDelay(.05),lfo=ctx.createOscillator(),depth=ctx.createGain(),pan=ctx.createStereoPanner(),level=ctx.createGain();
  delay.delayTime.value=side<0?.017:.023;lfo.frequency.value=side<0?.27:.34;depth.gain.value=.003;pan.pan.value=side;level.gain.value=.28;
  chorus.connect(delay);lfo.connect(depth);depth.connect(delay.delayTime);delay.connect(pan);pan.connect(level);level.connect(music);lfo.start();
 }
 // A short deterministic stereo tail is cut off like an 80s gated drum reverb.
 const gate=ctx.createConvolver(),impulse=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*.19),ctx.sampleRate),reverbLevel=ctx.createGain();
 for(let ch=0;ch<2;ch++){const samples=impulse.getChannelData(ch);for(let i=0;i<samples.length;i++){seed=(seed*1664525+1013904223)>>>0;const x=i/samples.length;samples[i]=(seed/2147483648-1)*Math.exp(-x*3)*(x>.92?(1-x)/.08:1);}}
 gate.buffer=impulse;reverbLevel.gain.value=.22;gate.connect(reverbLevel);reverbLevel.connect(music);
 return{ctx,music,noise,synth,echo,chorus,gate};
}
function renderSynthEvent(e,engine=audio){
 if(!engine)return;const c=engine.ctx,t=e.t,d=e.duration,volume=e.velocity,voice=e.voice,owned=[];
 const gain=c.createGain(),pan=c.createStereoPanner();owned.push(gain,pan);pan.pan.value=e.pan;gain.connect(pan);pan.connect(engine.synth);
 if(['lead','bell','arp'].includes(voice))pan.connect(engine.echo);
 if(voice==='pad')pan.connect(engine.chorus);
 if(voice==='snare')pan.connect(engine.gate);
 const stopAt=t+d+.04,sources=[];
 const osc=(type,note,amount=1,detune=0)=>{const o=c.createOscillator(),level=c.createGain();o.type=type;o.frequency.setValueAtTime(freq(note),t);o.detune.value=detune;level.gain.value=amount;o.connect(level);sources.push(o);owned.push(o,level);return{o,output:level};};
 const connectOsc=(type,note,amount=1,detune=0,dest=gain)=>{const s=osc(type,note,amount,detune);s.output.connect(dest);return s.o;};
 const attack=voice==='pad'?.045:voice==='lead'?.012:.003;
 gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(volume,t+Math.min(attack,d*.25));
 if(voice==='pad'){gain.gain.linearRampToValueAtTime(volume*.72,t+d*.70);gain.gain.linearRampToValueAtTime(0,t+d);}
 else if(voice==='snare'){gain.gain.exponentialRampToValueAtTime(volume*.18,t+d*.84);gain.gain.linearRampToValueAtTime(0,t+d);}
 else gain.gain.exponentialRampToValueAtTime(.0001,t+d);
 if(voice==='pad'||voice==='bass'||voice==='lead'){
  const filter=c.createBiquadFilter();owned.push(filter);filter.type='lowpass';filter.Q.value=voice==='bass'?1.2:.55;filter.frequency.setValueAtTime(voice==='bass'?1400:voice==='lead'?3300:1500,t);filter.frequency.exponentialRampToValueAtTime(voice==='bass'?240:voice==='lead'?1800:950,t+d);filter.connect(gain);
  if(voice==='pad'){connectOsc('sawtooth',e.note,.45,-6,filter);connectOsc('triangle',e.note,.55,6,filter);}
  else if(voice==='bass'){connectOsc('sawtooth',e.note,.45,0,filter);connectOsc('sine',e.note,.7,0,filter);}
  else{connectOsc('sawtooth',e.note,.48,-4,filter);connectOsc('square',e.note,.24,4,filter);}
 }else if(voice==='bell'||voice==='arp'){
  connectOsc('sine',e.note,.85);connectOsc('sine',e.note+19,voice==='bell'?.23:.10);connectOsc('triangle',e.note+12,.10);
 }else if(voice==='kick'){
  const o=connectOsc('sine',e.note,1);o.frequency.setValueAtTime(145,t);o.frequency.exponentialRampToValueAtTime(43,t+.12);
 }else{
  const source=c.createBufferSource(),filter=c.createBiquadFilter();source.buffer=engine.noise;filter.type='highpass';filter.frequency.value=voice==='snare'?1500:voice==='crash'?4400:7200;source.connect(filter);filter.connect(gain);sources.push(source);owned.push(source,filter);
  if(voice==='snare')connectOsc('triangle',e.note,.30);
 }
 let remaining=sources.length;for(const source of sources){source.start(t);source.stop(stopAt);source.onended=()=>{if(--remaining===0)owned.forEach(n=>n.disconnect());};}
}
function scheduleMusic(){if(!audio)return;const a=audio,c=a.ctx;if(c.state!=='running'||document.hidden)return;if(!(state==='playing'||preview)){a.next=c.currentTime+.05;return}if(a.next<c.currentTime-.1)a.next=c.currentTime+.025;while(a.next<c.currentTime+.12){const song=tracks[track],beat=60/song.bpm/4;
 if(song.style==='synthpop')scoreSynthpopStep(song,a.step,a.next,beat);else scoreGrungeStep(song,a.step,a.next,beat);
 a.step++;a.next+=beat;}}
function sfx(kind){if(!audio||muted)return;const t=audio.ctx.currentTime+.003,f=audio.fx;if(kind==='pop'){noiseHit(t,.055,.28,1200,f);tone(63,t,.1,.12,'triangle',f,12)}if(kind==='pump'||kind==='flow'){
 tone(52,t,.10,.12,'triangle',f,7);
 if(kind==='flow')tone(71,t+.07,.16,.095,'sine',f);
}if(kind==='soft')tone(64,t,.16,.09,'sine',f);
if(kind==='land'){noiseHit(t,.095,.31,450,f);tone(36,t,.1,.18,'sine',f,-8)}if(kind==='trick'){tone(74,t,.07,.07,'square',f);tone(81,t+.055,.08,.06,'square',f)}if(kind==='bail'){noiseHit(t,.35,.3,550,f);tone(43,t,.28,.12,'sawtooth',f,-16)}if(kind==='bonus')for(let i=0;i<4;i++)tone([72,76,79,84][i],t+i*.075,.14,.08,'square',f)}
function updateAudio(){$('previewBtn').innerHTML=preview&&audio?.ctx.state==='running'?'VORSCHAU STOPPEN <span>■</span>':'TRACK ANHÖREN <span>♪</span>';if(audio){const c=audio.ctx;audio.music.gain.setTargetAtTime(muted||document.hidden||!(state==='playing'||preview)?0:musicVolume,c.currentTime,.025);audio.fx.gain.setTargetAtTime(muted||document.hidden?0:fxVolume,c.currentTime,.025)}const on=audio?.ctx.state==='running'&&!document.hidden&&!muted&&(state==='playing'||preview);document.body.classList.toggle('sound-on',on);$('trackName').textContent=tracks[track].name;$('soundState').textContent=muted?'Ton aus / zum Einschalten klicken':on?`${tracks[track].bpm} BPM / ${tracks[track].style==='grunge'?'8-Bit Grunge':'Originaler 80er-Synthpop'}`:'Einmal tippen: Musik im Rollschuhladen';$('soundButton').setAttribute('aria-label',muted||audio?.ctx.state!=='running'?'Ton einschalten':'Ton ausschalten')}
function clearInput(){keys.clear();touchKeys.clear();player.poseGrabSuppressed=false;document.querySelectorAll('#touch button').forEach(b=>b.classList.remove('pressed'))}
function selectTrack(index){if(track!==index&&audio){audio.step=0;audio.next=audio.ctx.currentTime+.04}track=index;$('trackSelect').value=String(index);updateAudio()}
const syncClipDeck=createClipDeck($('world'),$('recordBtn'),()=>audio,notice);
function setState(next){if(next==='menu'||next==='results'){acc=0;hasPreviousMotion=false}syncClipDeck(next);if(next==='menu'&&state!=='menu')selectTrack(SHOP_TRACK);state=next;if(next==='menu'&&!muted)preview=true;clearInput();if(next!=='playing'){if($('copingHint'))$('copingHint').hidden=true;if($('balanceMeter'))$('balanceMeter').hidden=true;}for(const id of ['menu','paused','results'])$(id).hidden=id!==next;$('hud').hidden=!['playing','paused'].includes(next);$('pauseBtn').hidden=next!=='playing';$('cameraBtn').hidden=next==='menu';$('headerHelp').hidden=next!=='menu';document.body.classList.toggle('playing',next==='playing');updateAudio();if(next==='paused'){$('retryTake').hidden=mode!=='tape';$('pauseObjectives').textContent=mode==='tape'
  ? $('cutObjective').textContent+' · '+$('cutHint').textContent
  : $('challenge').textContent+' · '+$('crewLine').textContent;$('resumeBtn').focus()};if(next==='results')$('againBtn').focus();if(next==='menu'){layoutHallBoard();hallSync()}}
function start(){
 tapeRun=mode==='tape'?{cut:0,step:0,time:TAPE_CUTS[0].seconds,side:0,take:1,takes:1,status:'filming',reason:'',clips:[]}:null;
 startRide();
}
function startRide(){
 hallPending=null;initial();cameraSnap=true;toastTime=0;grabBlend=0;preview=false;selectTrack(RUN_TRACK);unlockAudio();setState('playing');requestRunToken();$('help').hidden=true;$('settings').hidden=true;$('startBtn').blur();
 if(mode==='tape')notice(TAPE_CUTS[tapeRun.cut].title,TAPE_CUTS[tapeRun.cut].steps[0].text,2);
 else notice('DEINE SESSION','SPACE halten und durch die Transition pumpen',1.8);
 updateHUD();
}
function notice(text,sub='',seconds=1.8){toastText=text;toastSub=sub;toastTime=seconds}

// Tape cuts listen to the same safe landings and coping re-entries as scoring.
const TAPE_CUTS=[
 {title:'Auftakt',seconds:60,steps:[
  {text:'Lande einen Safety Grab',hint:'Im Air S / GRAB halten und vor der Landung lösen.',test:(b,p)=>b.type==='air'&&p.grabDone},
  {text:'Lande einen Liu Kang',hint:'Am Anfang des Airs A / KICK drücken. Warte auf beide Füße.',test:(b,p)=>b.type==='air'&&p.flipCount>0},
 ]},
 {title:'An der Kante',seconds:75,steps:[
  {text:'Fahr nach einem Hand Tap sauber ein',hint:'Mit wenig Tempo anfahren und kurz vor der Kante D / HAND antippen.',test:b=>b.type==='plant'&&b.variant==='tap'},
  {text:'Grinde mindestens 1,5 m am Coping',hint:'Mit ↑ / ↓ quer anfahren, an der Kante erneut drücken und zum Einfahren lösen.',test:b=>b.type==='grind'&&b.distance>=1.5},
 ]},
 {title:'Seitenwechsel',seconds:90,steps:[
  {text:'Halt und lande einen Invert',hint:'Kurz vor der Kante D / HAND halten und im grünen Fenster lösen.',test:b=>b.type==='plant'&&b.variant==='invert'},
  {text:'Lande einen Stag Air an der anderen Wand',hint:'Gegenüber im Air F + A / POSE + KICK halten und früh lösen.',test:(b,p,side)=>b.type==='air'&&p.side===-side&&p.airPoseDone.includes('stag')},
 ]},
 {title:'Abspann',seconds:105,steps:[
  {text:'Lande mindestens 180° mit Safety Grab',hint:'Im Air ← / → antippen, S / GRAB halten und vor dem Aufsetzen lösen.',test:(b,p)=>b.type==='air'&&p.spinTotal>=180&&p.grabDone},
  {text:'Halt einen 5-0 mindestens 0,6 s und fahr ein',hint:'Im Grind F / 5-0 antippen, mit ← / → balancieren und sauber einfahren.',test:b=>b.type==='grind'&&b.fiveTime>=.6},
  {text:'Lade Special auf und lande einen Backflip',hint:'Tricks für Special landen. Im hohen Air bei vollem Balken früh E / FLIP drücken.',test:(b,p)=>b.type==='air'&&p.specialDone},
 ]},
];
let tapeRun=null;
function tapeView(){
 if(!tapeRun)return null;
 const {cut,step,time,take,takes,status,reason,clips}=tapeRun,line=TAPE_CUTS[cut],objective=line.steps[step];
 return {title:line.title,cut:cut+1,total:TAPE_CUTS.length,objective:objective?.text??'',hint:objective?.hint??'',step:Math.min(step+1,line.steps.length),steps:line.steps.length,time,take,takes,status,reason,clips:[...clips]};
}
function recordTapeBank(bank){
 if(mode!=='tape'||tapeRun?.status!=='filming')return;
 const t=tapeRun,cut=TAPE_CUTS[t.cut];
 if(!cut.steps[t.step].test(bank,player,t.side))return;
 t.side=Math.sign(player.s);t.step++;
 if(t.step<cut.steps.length){notice('IM KASTEN',cut.steps[t.step].text,2.4);sfx('bonus');return}
 t.clips.push(cut.title);
 if(t.clips.length===TAPE_CUTS.length){t.status='complete';sfx('bonus');return}
 const next=TAPE_CUTS[++t.cut];
 Object.assign(t,{step:0,time:next.seconds,side:0,take:1,takes:t.takes+1});
 notice(`${cut.title} · IM KASTEN`,next.title+' · '+next.steps[0].text,3);sfx('bonus');
}
function failTapeCut(reason){
 if(mode==='tape'&&tapeRun?.status==='filming')Object.assign(tapeRun,{status:'retry',reason});
}
function stepTape(dt){
 const t=tapeRun;
 if(mode!=='tape'||!t)return true;
 if(t.status==='filming'){
  t.time=Math.max(0,t.time-dt);
  if(t.time===0)failTapeCut('Die Zeit für diesen Clip ist abgelaufen.');
 }
 const p=player;
 if(t.status==='filming'||p.air||p.bail||p.hop||p.coping||p.pendingContact)return true;
 finish();return false;
}
function retryTapeCut(){
 if(mode!=='tape'||!tapeRun)return;
 const canRetry=state==='results'&&tapeRun.status==='retry';
 const canRestart=state==='paused'&&tapeRun.status!=='complete';
 if(!canRetry&&!canRestart)return;
 const t=tapeRun;
 Object.assign(t,{step:0,time:TAPE_CUTS[t.cut].seconds,side:0,take:t.take+1,takes:t.takes+1,status:'filming',reason:''});
 startRide();
}
function quitRide(){
 if(mode==='tape'&&tapeRun&&tapeRun.status!=='complete')Object.assign(tapeRun,{status:'quit',reason:''});
 finish();
}

// Aufgaben: eight tasks in order, checked whenever an air lands or a coping trick is banked (see docs/SCORING.md).
// After the eighth, bonus tasks cycle with a reward that rises by 250 each time.
const challenges=[{text:'Lande einen Liu Kang',reward:500,test:(p,b)=>b.type==='air'&&p.flipCount>0},{text:'Verbinde Spin + Grab',reward:750,test:(p,b)=>b.type==='air'&&p.spinTotal>=180&&p.grabDone},{text:'Steh einen Invert',reward:1000,test:(p,b)=>b.type==='plant'&&b.variant!=='tap'},{text:'Lande einen 3-m-Air',reward:1000,test:(p,b)=>b.type==='air'&&p.apex>=3},{text:'Grinde 3 m am Coping',reward:1000,test:(p,b)=>b.type==='grind'&&b.distance>=3},{text:'5-0 für eine Sekunde',reward:1250,test:(p,b)=>b.type==='grind'&&b.fiveTime>=1},{text:'Lande einen Backflip',reward:1500,test:(p,b)=>b.type==='air'&&p.specialDone},{text:'Line: Invert, dann Air mit Trick',reward:2000,test:(p,b)=>b.type==='air'&&b.hasTrick&&p.lastBank?.type==='plant'&&p.lastBank.variant!=='tap'}];
const bonusChallenges=[{text:'Bonus: 4-m-Air',test:(p,b)=>b.type==='air'&&p.apex>=4},{text:'Bonus: Invert 1,5 s stehen',test:(p,b)=>b.type==='plant'&&b.variant!=='tap'&&b.hold>=1.5},{text:'Bonus: 540° landen',test:(p,b)=>b.type==='air'&&p.spinTotal>=540},{text:'Bonus: 5-m-Grind',test:(p,b)=>b.type==='grind'&&b.distance>=5}];
const BONUS_BASE=1500,BONUS_STEP=250;
function challengeAt(i){if(i<challenges.length)return challenges[i];const n=i-challenges.length;return{...bonusChallenges[n%bonusChallenges.length],reward:BONUS_BASE+BONUS_STEP*n,bonus:true}}
// bank: {type:'air'|'plant'|'grind', hasTrick, distance, fiveTime, hold}. Called before p.lastBank is updated.
function checkChallenge(bank){if(mode==='tape')return 0;const p=player,ch=challengeAt(p.challengeIndex);if(!ch.test(p,bank))return 0;p.score+=ch.reward;p.challengeIndex++;sfx('bonus');return ch.reward}
// Hall of fame: server-owned top ten. Only the nickname persists in the browser.
// See docs/HALL_OF_FAME.md. Free ride never enters; skipping the name stores nothing.
const PREFS={CAMERA:'heusi-rollerskate-camera',ATMOSPHERE:'heusi-rollerskate-atmosphere',ATMOSPHERES:['sunset','night','day']};
const HALL={KEY:'heusi-rollerskate-hall-of-fame-v1',NAME_KEY:'heusi-rollerskate-player-name',CLIENT_KEY:'heusi-rollerskate-client-id',SIZE:10,MAX_NAME:20,api:(document.querySelector('meta[name="hall-of-fame-api"]')?.content||'').trim()};
let hallEntries=[],hallPending=null,hallRemote=false,hallRunToken=null,hallSubmitting=false,hallFetchImpl=null,hallTokenRequest=null,hallRunGeneration=0,hallClientId=null;
const storage={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v);return true}catch{return false}},remove(k){try{localStorage.removeItem(k)}catch{}}};
const uuid=()=>globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16)});
function clientId(){return hallClientId??=uuid()}
function sanitizeName(raw){return String(raw??'').replace(/[^\p{L}\p{N} ._-]/gu,'').replace(/\s+/g,' ').trim().slice(0,HALL.MAX_NAME).trim()}
function hallSort(list){return list.sort((a,b)=>b.score-a.score||String(a.date).localeCompare(String(b.date)))}
function normalizeEntries(list){return hallSort(list.filter(e=>e&&typeof e.name==='string'&&Number.isFinite(e.score)&&e.score>0).map(e=>({...e,name:sanitizeName(e.name)||'LOCAL'}))).slice(0,HALL.SIZE)}
function hallLoad(){storage.remove(HALL.KEY);storage.remove(HALL.CLIENT_KEY);hallEntries=[];updateMenuBest();return hallEntries}
function hallTop(){return hallEntries[0]?.score||0}
function hallRank(score){return 1+hallEntries.filter(e=>e.score>=score).length}
function hallQualifies(score){return score>0&&(hallEntries.length<HALL.SIZE||score>hallEntries[HALL.SIZE-1].score)}
// The same-origin API owns persistence. A connection failure keeps only the
// last fetched list in this page's memory; no local scores are created or cached.
async function hallRequest(path,init={}){if(!HALL.api)return{ok:false,status:0,data:null};const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),6000);try{const res=await (hallFetchImpl||fetch)(HALL.api+path,{...init,signal:ctrl.signal,headers:{'Content-Type':'application/json',...(init.headers||{})}});let data=null;try{data=await res.json()}catch{}return{ok:res.ok,status:res.status,data}}catch{return{ok:false,status:0,data:null}}finally{clearTimeout(timer)}}
function setHallRemote(on){hallRemote=on;$('hallSource').textContent=on?'Online · alle Spieler.':'Online · zurzeit nicht erreichbar.';layoutHallBoard()}
function adoptHallEntries(list){hallEntries=normalizeEntries(list);updateMenuBest();if(!$('hallOfFame').hidden)renderHallModal()}
async function hallSync(){if(!HALL.api){setHallRemote(false);return false}const r=await hallRequest('',{method:'GET'});if(!r.ok||!Array.isArray(r.data?.entries)){setHallRemote(false);return false}setHallRemote(true);adoptHallEntries(r.data.entries);return true}
function requestRunToken(){const generation=++hallRunGeneration;hallRunToken=null;hallTokenRequest=null;if(!HALL.api||mode!=='session')return Promise.resolve(null);hallTokenRequest=hallRequest('/run',{method:'POST'}).then(r=>{if(generation!==hallRunGeneration)return null;hallRunToken=r.ok&&typeof r.data?.token==='string'?r.data.token:null;return hallRunToken});return hallTokenRequest}
function updateMenuBest(){$('menuBest').textContent=String(hallTop()).padStart(6,'0');renderHallList($('hallBoardList'),hallEntries,null,5);$('hallBoardEmpty').hidden=hallEntries.length>0;layoutHallBoard()}
function formatHallDate(iso){if(!iso)return'';const d=new Date(iso);if(Number.isNaN(d.getTime()))return'';return d.toDateString()===new Date().toDateString()?'Heute':d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'2-digit'})}
function renderHallList(ol,entries,highlightId=null,limit=HALL.SIZE){ol.textContent='';const rows=entries.slice(0,limit);const extra=highlightId&&!rows.some(e=>e.id===highlightId)?entries.find(e=>e.id===highlightId):null;if(extra)rows.push(extra);
 for(const e of rows){const li=document.createElement('li');const place=entries.indexOf(e)+1;li.classList.toggle('is-podium',place<=3);li.classList.toggle('is-winner',place===1);if(e.id===highlightId)li.classList.add('is-new');const rank=document.createElement('span');rank.className='rank';rank.textContent=String(entries.indexOf(e)+1);const name=document.createElement('span');name.className='name';name.textContent=e.name;if(place===1){const trophy=document.createElement('span');trophy.className='hall-trophy';trophy.setAttribute('role','img');trophy.setAttribute('aria-label','Erster Platz');trophy.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v6a5 5 0 0 1-10 0V3Zm0 2H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4M12 14v5m-4 2h8m-7-2h6"/></svg>';name.appendChild(trophy)}const meta=document.createElement('span');meta.className='meta';meta.textContent=[Number.isFinite(e.bestAir)?e.bestAir.toFixed(1)+' m Air':null,formatHallDate(e.date)].filter(Boolean).join(' · ');name.appendChild(meta);const score=document.createElement('span');score.className='score';score.textContent=e.score.toLocaleString('de-DE');li.append(rank,name,score);ol.appendChild(li)}}
function renderHallModal(){renderHallList($('hallList'),hallEntries);$('hallEmpty').hidden=hallEntries.length>0}
function prepareHallEntry(p,session){hallPending=null;const entry=$('hallEntry'),outcome=$('hallOutcome'),preview=$('hallPreview');entry.hidden=true;outcome.hidden=true;preview.hidden=true;outcome.dataset.state='';
 if(mode==='tape')return;
 if(!session){outcome.textContent='Frei fahren zählt nicht für die Hall of Fame.';outcome.hidden=false;return}
 if(p.score<=0)return;
 if(!hallQualifies(p.score)){outcome.textContent=`Platz ${hallRank(p.score)}: noch ${(hallEntries[HALL.SIZE-1].score-p.score+1).toLocaleString('de-DE')} Punkte bis in die Hall of Fame.`;outcome.hidden=false;return}
 hallPending={id:uuid(),client:clientId(),name:'',score:p.score,mode:'session',date:new Date().toISOString(),bestAir:Number(p.bestAir.toFixed(2)),bestCombo:p.bestCombo,landed:p.landed,bails:p.bails,challenges:p.challengeIndex};
 $('hallEntryRank').textContent='HALL OF FAME · PLATZ '+hallRank(p.score);$('hallName').value=storage.get(HALL.NAME_KEY)||'';entry.hidden=false}
function showHallOutcome(text,error){const o=$('hallOutcome');o.dataset.state=error?'error':'';o.textContent=text;o.hidden=false}
function completeHallEntry(entry,text,error){hallPending=null;hallRunGeneration++;hallRunToken=null;hallTokenRequest=null;$('hallEntry').hidden=true;showHallOutcome(text,error);renderHallList($('hallPreview'),hallEntries,entry.id,5);$('hallPreview').hidden=false;$('againBtn').focus()}
function hallSubmitError(reason){const messages={token_too_young:'Der Run ist noch zu kurz. Bitte kurz warten und erneut eintragen.',rate_limited:'Zu viele Einträge. Bitte später erneut versuchen.',invalid:'Der Server hat die Run-Daten abgelehnt.',score_implausible:'Der Server hat die Punktzahl abgelehnt.',token_expired:'Der Run ist abgelaufen. Bitte eine neue Session starten.',token_invalid:'Der Run konnte nicht bestätigt werden. Bitte eine neue Session starten.',token_used:'Der Run wurde bereits gesendet. Bitte die Hall of Fame prüfen.'};return 'Nicht online gespeichert. '+(messages[reason]||'Bitte Verbindung prüfen und erneut versuchen.')}
async function submitHallEntry(){if(!hallPending||hallSubmitting)return false;const name=sanitizeName($('hallName').value);if(!name){$('hallName').value='';$('hallName').focus();return false}const pending=hallPending,entry={...pending,name};storage.set(HALL.NAME_KEY,name);
 hallSubmitting=true;const btn=$('hallSubmit');btn.disabled=true;btn.textContent='SENDET…';
 try{if(hallTokenRequest)await hallTokenRequest;if(hallPending!==pending)return false;
  if(!hallRunToken){showHallOutcome(hallSubmitError('token_invalid'),true);return false}
   const r=await hallRequest('',{method:'POST',body:JSON.stringify({token:hallRunToken,name,score:entry.score,bestAir:entry.bestAir,bestCombo:entry.bestCombo,landed:entry.landed,bails:entry.bails,challenges:entry.challenges,client:entry.client})});if(hallPending!==pending)return false;
   if(r.ok&&Array.isArray(r.data?.entries)){setHallRemote(true);adoptHallEntries(r.data.entries);completeHallEntry({...entry,id:r.data.id||entry.id},`Eingetragen als ${name} · Platz ${r.data.rank||hallRank(entry.score)}`,false);return true}
   showHallOutcome(hallSubmitError(r.data?.error),true);return false
 }finally{hallSubmitting=false;btn.disabled=false;btn.textContent='EINTRAGEN'}}
function skipHallEntry(){hallPending=null;hallRunGeneration++;hallRunToken=null;hallTokenRequest=null;$('hallEntry').hidden=true;$('againBtn').focus()}
function finish(){if(state==='results')return;const p=player,session=mode==='session',isRecord=session&&p.score>hallTop();$('finalScore').textContent=p.score.toLocaleString();$('bestAir').textContent=p.bestAir.toFixed(1)+' m';$('bestCombo').textContent=p.bestCombo.toLocaleString();$('landedCount').textContent=p.landed;$('resultBadge').textContent=isRecord?'★ NEUER REKORD':session?'SESSION BEENDET':'FREI GEFAHREN';$('resultTitle').textContent=p.score>15000?'Das war deine Line.':p.score>5000?'Genau dafür sind wir hier.':'Ein letzter Run?';$('resultNote').textContent=`${Math.min(p.challengeIndex,challenges.length)} / ${challenges.length} Aufgaben${p.challengeIndex>challenges.length?` + ${p.challengeIndex-challenges.length} Bonus`:''} geschafft. ${p.bails} Bail${p.bails===1?'':'s'}. ${p.bails?'Kicks früher starten, Grabs vor der Landung loslassen.':'Variiere deine Tricks für einen höheren Multiplikator.'}`;const isTape=mode==='tape';
 $('resultsHallBtn').hidden=isTape;
 $('againLabel').textContent='NOCH EIN RUN';
 $('filmedCuts').hidden=true;
 if(isTape){
   const t=tapeView(),complete=t.status==='complete',retry=t.status==='retry';
   $('resultBadge').textContent=complete?'DAS VERT-TAPE':('CLIP '+t.cut+' / '+t.total+' · '+t.title);
   $('resultTitle').textContent=complete?'Das Tape ist im Kasten.':retry?'Noch ein Take?':'Drehpause.';
   $('finalScore').textContent=t.clips.length+' / '+t.total+' Clips';
   $('resultNote').textContent=complete?t.takes+' Takes für dein fertiges Tape.':(t.reason||'Du hast den Dreh beendet.')+(retry?' Beim nächsten Take beginnt dieser Clip von vorn.':'');
   $('againLabel').textContent=retry?'CLIP WIEDERHOLEN':'NEUES TAPE';
   const list=$('filmedCuts');
   list.replaceChildren(...t.clips.map(name=>{const item=document.createElement('li');item.textContent=name;return item}));
   list.hidden=t.clips.length===0;
 }
 prepareHallEntry(p,session);setState('results');if(hallPending&&!matchMedia('(pointer:coarse)').matches)$('hallName').focus()}
// Lip tricks have timed requests, supported contact and pending credit until safe re-entry.
const COPING={buffer:.30,plantMin:2.5,plantMax:6.2,grindMax:13.5,grindLaneMin:.45,plantHold:2.15,plantLimit:2.4,plantBase:950,plantPerSecond:300,exitRetention:{plant:.6,grind:.5,stall:.45},special:40,variety:1.25};
function lipWindow(buffer=COPING.buffer){const p=player;if(p.air||p.hop||p.bail||p.coping||p.u*p.s<=0)return false;return (L-Math.abs(p.s))/Math.max(.01,Math.abs(p.u))<=buffer}
function requestCoping(type,dir=0){const p=player;if(p.bail||p.air||p.hop||p.coping||p.ending)return;if(!lipWindow(type==='grind'?.22:COPING.buffer)){if(type==='plant')notice('NOCH NICHT','D erst kurz vor dem Coping drücken.',.8);return}p.copingRequest={type,dir,tap:false,expires:clock+(type==='grind'?.22:COPING.buffer)};}
function captureCoping(){const p=player,r=p.copingRequest;p.copingRequest=null;if(!r||clock>r.expires||p.bail)return false;
 const speed=Math.abs(p.u),side=Math.sign(p.s),plant=r.type==='plant',stall=r.type==='stall',tap=plant&&r.tap;
 if(plant&&((!tap&&!down('KeyD'))||speed<(tap?1.5:COPING.plantMin)||speed>(tap?7:COPING.plantMax))){notice('HAND VERPASST','Tempo kontrollieren und D kurz vor der Kante drücken.',1);return false}
 if(stall&&(!down('KeyF')||speed<.6||speed>3.5)){notice('STOPPER VERPASST','Für den Stall langsamer anfahren.',1);return false}
 if(!plant&&!stall&&(speed>COPING.grindMax||Math.abs(p.vz)<COPING.grindLaneMin||!down(r.dir<0?'ArrowUp':'ArrowDown'))){notice('GRIND VERPASST','Querfahrt aufbauen und kurz vor dem Coping erneut ↑ / ↓ antippen.',1);return false}
 resetRideTiming();p.popWindow=0;p.popCharged=false;
 p.s=side*L;p.x=side*7;p.y=H;p.air=false;p.flipTime=0;p.specialTime=0;p.airPoseBlend=0;
 p.coping={type:r.type,variant:plant?(tap?'tap':'invert'):r.type,side,age:0,entrySpeed:speed,entryFacing:p.facing,vz:plant||stall?0:Math.sign(p.vz)*Math.sqrt((p.vz*.88)**2+.32*speed**2),dir:r.dir,theta:-.18,omega:speed*.2,balance:0,balanceV:0,fiveO:false,fiveTime:0,distance:0};p.u=0;p.vz=p.coping.vz;
 notice(plant?(tap?'HAND TAP':'INVERT'):stall?'TOE-STOP STALL':'50–50 GRIND',plant?'D kurz lösen: Tap · halten: Invert':stall?'F halten, dann lösen.':'← / → balancieren · F: 5-0 · SPACE: rein',1.2);sfx('land');return true;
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
 if(plant){const angle=tap?c.side*Math.PI*.65:c.side*Math.PI+c.side*(death?.08:c.theta);p.poseExit={t:0,x:tap?c.side*7:c.side*7+2*Math.sin(angle),y:tap?H:H-2*Math.cos(angle),angle,yaw:death?c.turnSign*Math.PI:0};}
 const name=tap?'Hand Tap':death?'Handstand 180 · Death Drop':stall?'Toe-Stop Stall':plant?'Invert':c.fiveTime>.2?'50–50 + 5-0':'50–50 Grind';
 const points=tap?450:death?1800+Math.min(200,Math.round(c.stableHold*300)):stall?600:plant?Math.round(COPING.plantBase+COPING.plantPerSecond*Math.min(c.age,COPING.plantHold)):Math.round(350+c.distance*180+c.fiveTime*260);
 p.pendingContact={type:c.type,variant:c.variant,name,points,special:tap?15:stall?20:40,distance:c.distance,fiveTime:c.fiveTime,hold:c.age};
 // A dissipative drop preserves the approach's stance; stalls reverse travel without turning the body.
 p.facing=death?-c.side:stall?c.entryFacing:c.type==='grind'?-c.side:-c.entryFacing;
 p.coping=null;p.s=c.side*(L-.008);p.u=-c.side*Math.max(Math.sqrt(2*G*.035+(plant&&!tap?Math.pow(c.omega*.55,2):0)),COPING.exitRetention[c.type]*c.entrySpeed);p.vz=c.vz*.8;const q=ramp(p.s);p.x=q.x;p.y=q.y;p.air=false;p.spin=0;p.spinProgress=1;p.landingCompression=.18;
 notice('ZURÜCK IN DIE RAMPE','Sauber einfahren, dann zählen die Punkte.',.9);
}
function bankContact(){const p=player,c=p.pendingContact;if(!c)return;p.pendingContact=null;p.combo=Math.min(8,p.combo+1);const repeat=p.stale[c.name]||0,variety=p.lastBank?.type==='air'?COPING.variety:1,points=Math.round(c.points*p.combo*Math.max(.35,Math.pow(.73,repeat))*variety);p.stale[c.name]=repeat+1;p.score+=points;p.bestCombo=Math.max(p.bestCombo,points);p.landed++;p.special=clamp(p.special+(c.special??COPING.special),0,100);let sub='+'+points.toLocaleString('de-DE')+' sicher · ×'+p.combo+(variety>1?' · Abwechslung +25 %':'');const reward=checkChallenge(c);if(reward)sub+=` · Aufgabe +${reward}`;p.lastBank={type:c.type,variant:c.variant};notice(c.name,sub,2);sfx('bonus');recordTapeBank(c);if(p.ending)beginOutro()}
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
  if(!c.crewHit&&Math.abs(p.z-p.spotLane)<CREW.grind){c.crewHit=true;p.score+=CREW.grindReward;hitCrewLine();notice('CREW-LINE IM GRIND','+'+CREW.grindReward.toLocaleString('de-DE')+' · durch den Ring gegrindet',1.4);sfx('bonus')}
  const input=(down('ArrowRight')?1:0)-(down('ArrowLeft')?1:0);
  c.balanceV+=((c.fiveO?13:8)*Math.sin(c.balance)+input*5.8-.9*c.balanceV+Math.sin(c.age*4)*.35)*dt;c.balance+=c.balanceV*dt;
  if(c.fiveO)c.fiveTime+=dt;
  if(Math.abs(c.balance)>(c.fiveO?.38:.55)){failCoping('Balance verloren. Mit ← / → gegenlenken.');return}
  if(Math.abs(p.z)>6.25||speed<.16||c.age>4)exitCoping();
 }
}
function copingHUD(){const p=player,c=p.coping,h=$('copingHint'),meter=$('balanceMeter');if(!h)return;h.hidden=state!=='playing'||p.bail>0||(!c&&!lipWindow());$('trickReadout').hidden=!!c||lipWindow();meter.hidden=!c||c.type!=='grind'||state!=='playing';
 const f=document.querySelector('#touch [data-key="KeyF"]'),fLabel=c?.type==='grind'?'5-0':c?.type==='plant'?'2HAND':p.air?'POSE':'STOP';if(f){f.querySelector('span').textContent=fLabel;f.setAttribute('aria-label',c?.type==='grind'?'5-0 wechseln':c?.type==='plant'?'Stabilen Invert zum Handstand erweitern':p.air?'Tuck halten; mit KICK Stag, mit GRAB One-Foot':'Am Coping für Toe-Stop Stall halten')}
 for(const code of ['ArrowLeft','ArrowRight']){const b=document.querySelector(`#touch [data-key="${code}"] small`);if(b){b.textContent=c?.variant==='death'?'TURN':c?.type==='grind'?'BAL':p.air?'SPIN':'HOP';b.parentElement.setAttribute('aria-label',(code==='ArrowLeft'?'Links: ':'Rechts: ')+(c?.variant==='death'?'Handstand um 180 Grad drehen':c?.type==='grind'?'Grind balancieren':p.air?'In der Luft drehen':'180-Hop auf dem Flat oder unten in der Transition'))}}
 if(c?.variant==='death'){h.dataset.state=plantReleaseReady(c)?'ready':c.deathAge>2.2?'late':'active';h.textContent=c.phase==='rise'?'HANDSTAND · BEINE HOCH':c.phase==='ready'?'BEIDE HÄNDE · ← / → DREHEN':c.phase==='turn'?'180° · D NOCH HALTEN':'DEATH DROP · D JETZT LÖSEN'}
 else if(c?.variant==='tap'){h.dataset.state='ready';h.textContent='HAND TAP · ZURÜCK IN DIE RAMPE'}
 else if(c?.type==='stall'){h.dataset.state=c.age>=.28&&c.age<=1.1?'ready':c.age>1.1?'late':'active';h.textContent=c.age>=.28?'TOE-STOP STALL · F LÖSEN':'STOPPER SETZEN · F HALTEN'}
 else if(c?.type==='plant'){h.dataset.state=c.age>1.7?'late':plantReleaseReady(c)?'ready':'active';h.textContent=plantReleaseReady(c)?(c.age>1.7?'ARM WIRD MÜDE · LOSLASSEN!':'STABIL · D LÖSEN ODER F: HANDSTAND'):'INVERT · HALTEN'}
 else if(c){h.dataset.state='active';h.textContent=(c.fiveO?'5-0 · EIN FUSS':'50–50 · BEIDE FÜSSE')+' · ← / → BALANCE';meter.setAttribute('aria-valuenow',String(clamp(c.balance/(c.fiveO?.38:.55),-1,1)));$('balanceNeedle').style.left=(50+clamp(c.balance/(c.fiveO?.38:.55),-1,1)*46)+'%'}
 else if(lipWindow()){h.dataset.state='ready';h.textContent=matchMedia('(pointer:coarse),(max-width:700px)').matches?'HAND: TAP / INVERT · STOP: STALL':'COPING · D: TAP / INVERT · F: STALL · ↑ / ↓: GRIND'}
 if(matchMedia('(pointer:coarse),(max-width:700px)').matches)h.textContent=h.textContent.replace(/\bD\b/g,'HAND').replace(/\bF\b/g,c?.type==='stall'?'STOP':'2HAND');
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
const plantPalm=box(.16,.09,.17,0x292e2d,0,PALM_Y,0,body);plantPalm.visible=false;
const secondPalm=box(.16,.09,.17,0x292e2d,0,PALM_Y,0,body);secondPalm.visible=false;
function renderCoping(p){const c=p.coping;plantPalm.visible=c?.type==='plant';secondPalm.visible=c?.variant==='death';
 if(!c){if(p.poseExit&&!p.bail){const e=p.poseExit,t=clamp(e.t/.24,0,1),a=t*t*(3-2*t),q=ramp(p.s);skater.position.set(lerp(e.x,p.x,a),lerp(e.y,p.y,a),p.z);skater.rotation.set(0,0,lerp(e.angle,Math.atan2(q.ty,q.tx),a));yawShown=(e.yaw||0)+wrapAngle(p.facing*Math.PI/2-(e.yaw||0))*a;yaw.rotation.set(0,yawShown,0);flipPivot.rotation.set(0,0,0);body.rotation.set(0,0,0);pose(.5,false)}return}
 if(c.type==='plant'){
  const tap=c.variant==='tap'||c.age<.18,death=c.variant==='death';
  const angle=c.side*Math.PI+c.side*c.theta,t=tap?0:clamp((c.age-.18)/.18,0,1),a=t*t*(3-2*t),reachAngle=c.side*lerp(Math.PI/2,Math.PI*.65,clamp(c.age/.18,0,1));
  skater.position.set(lerp(c.side*7,c.side*7+2*Math.sin(angle),a),lerp(H,H-2*Math.cos(angle),a),p.z);skater.rotation.set(0,0,lerp(reachAngle,angle,a));yaw.rotation.set(0,death?c.turnSign*Math.PI*c.turn:0,0);flipPivot.rotation.set(0,0,0);body.rotation.set(0,0,0);
  pose(death?lerp(.6,.06,clamp(c.deathAge/.25,0,1)):tap?.8:.6,!tap&&!death);
  // Convert fixed coping contacts into body coordinates. During the turn the free hand passes over and replants.
  skater.updateMatrixWorld(true);
  const palmLocal=(z)=>body.worldToLocal(new T.Vector3(c.side*7,H+.045,p.z+z)).toArray();
  const smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v)},leftTransfer=death?smooth((c.turn-.5)/.35):0,rightTransfer=death?smooth((c.turn-.15)/.35):0;
  const l=palmLocal(death?-.23+.46*leftTransfer:0),r=palmLocal(.23-.46*rightTransfer);
  if(death&&c.phase==='turn'&&c.turn>.15&&c.turn<.85){const free=c.turn<.5?r:l;free[1]-=.25*Math.sin(Math.PI*(c.turn-.15)/.7)}
  const sh=body.userData.armPose.shoulderY,elbow=(hand,side)=>[(hand[0]+side*.23)/2+side*.15,(hand[1]+sh)/2,hand[2]/2+.12];
  const le=elbow(l,-1);plantPalm.position.set(...l);bone(armLU,[-.23,sh,0],le);bone(armLL,le,l);
  if(death){const re=elbow(r,1);secondPalm.position.set(...r);bone(armRU,[.23,sh,0],re);bone(armRL,re,r)}
 }else if(c.type==='stall'){
  skater.position.set(c.side*7,H+.05,p.z);skater.rotation.set(0,0,-c.side*.25);yaw.rotation.set(0,c.entryFacing*Math.PI/2,0);flipPivot.rotation.set(0,0,0);body.rotation.set(0,0,0);pose(.7,false);shoeL.rotation.x=.55;shoeR.rotation.x=.55;
  skater.updateMatrixWorld(true);const l=shoeL.getObjectByName('toe-stop').getWorldPosition(new T.Vector3()),r=shoeR.getObjectByName('toe-stop').getWorldPosition(new T.Vector3());
  skater.position.add(new T.Vector3(c.side*7,H+.09,p.z).sub(l.add(r).multiplyScalar(.5)));
 }else{
  skater.position.set(c.side*7,H+.02+(c.fiveO?.01:0),p.z);skater.rotation.set(0,0,c.balance*.35);const grindYaw=c.vz<0?Math.PI:0;yaw.rotation.set(0,grindYaw,0);yawShown=grindYaw;flipPivot.rotation.set(0,0,0);body.rotation.set(c.fiveO?.12:0,0,0);if(c.fiveO){pose(.62,false,.35,0,1,1);shoeR.rotation.x=-.12}else pose(.48,false,0,0,1,0);
 }
}
const CAMERA_NAMES=['SEITE','PARK','FOLLOW','VON OBEN','GEGENDECK'];
function setCamera(index){cameraSnap=true;cameraMode=((index%5)+5)%5;storage.set(PREFS.CAMERA,String(cameraMode));$('cameraBtn').textContent=(cameraMode+1)+' · '+CAMERA_NAMES[cameraMode];$('cameraBtn').title='Kamera 1–5 · K weiterschalten';}

function popRelease(){const p=player;if(p.air||p.hop||p.bail>0||p.coping||p.popCharged||p.u*p.s<=0)return;const y=ramp(p.s).y;
 if(y>3.45){p.popCharged=true;p.popWindow=.48;p.u+=Math.sign(p.u)*1.3;notice('LIP POP!','Perfektes Timing · mehr Airtime',.8);sfx('pop')}
 else if(y>2.7&&p.popWindow===0)p.popWindow=.48;
}
function beginAir(){const p=player;resetRideTiming();p.launchFacing=p.facing;p.launchStance=isFakie(p)?-1:1;p.airPose=null;p.airPoseShown=null;p.airPoseBlend=0;p.airPoseTime=0;p.airPoseDone=[];p.air=true;p.side=Math.sign(p.s);p.x=p.side*7;p.y=H;p.vy=(Math.abs(p.u)+(p.popWindow>0?.65:0))*(p.launchStance<0?MOVES.fakieTakeoff:1);p.takeoffV=p.vy;p.airTime=2*p.vy/G;p.flight=0;p.apex=0;p.spin=0;p.spinFrom=0;p.spinTo=0;p.spinTotal=0;p.spinProgress=1;p.spinCooldown=.06;p.flipTime=0;p.flipCount=0;p.grabTime=0;p.grabDone=false;p.specialTime=0;p.specialDone=false;p.tricks=[];p.base=100;p.popWindow=0;p.popCharged=false;sfx('pop');if(p.outro)planOutroAir()}
function remainingAir(){const p=player;return Math.max(0,(p.vy+Math.sqrt(Math.max(0,p.vy*p.vy+2*G*(p.y-H))))/G)}

// Heights are metres, times seconds and speed changes metres per second.
const RIDE={pumpApproach:3.1,pumpOpen:1.74,pumpClose:.42,pumpEnd:.15,pumpMin:.68,pumpMax:1.18,flowBonus:.38,
  landApproach:.48,landOpen:.255,landClose:.055,landRetention:.975,landSoftMin:.986,landSoftMax:.999,
  groundMax:14.2,pumpHeadroom:1.35};
function resetRideTiming(){const p=player;p.ridePump=null;p.landingAttempt=null;p.landingFlow=0;p.rideFeedback=null}
function landingFault(){const p=player;
 if(p.flipTime>.045)return 'Der Kick war noch draußen. Starte früher.';
 if(p.specialTime>.045)return 'Backflip nicht fertig. Du brauchst mehr Airtime.';
 if(p.spinProgress<1&&(!assist||p.spinProgress<.72))return 'Beende die Drehung vor der Landung.';
 if(down('KeyF')||p.airPoseBlend>.01)return 'Löse die Pose vor der Landung. Beide Füße unter dich.';
 if(down('KeyS')&&!p.poseGrabSuppressed)return 'Lass den Grab vor der Landung los.';
 if(Math.abs(p.z)>6.52)return 'Bleib innerhalb der grünen Randstreifen.';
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
function rideWindow(){const p=player;if(p.outro||p.bail||p.coping||p.hop)return null;
 if(p.air){const time=remainingAir();if(p.landingAttempt!==null||p.vy>=0||time>RIDE.landApproach||time<=0||landingFault())return null;
  return timingWindow('landing',landingProgress(time),landingProgress(RIDE.landOpen),landingProgress(RIDE.landClose));
 }
 const y=ramp(p.s).y,side=Math.sign(p.s);
 if(p.u*side>=0||p.ridePump?.side===side||down('ShiftLeft','ShiftRight')||y>RIDE.pumpApproach||y<RIDE.pumpEnd)return null;
 return timingWindow('pump',pumpProgress(y),pumpProgress(RIDE.pumpOpen),pumpProgress(RIDE.pumpClose),p.landingFlow===side);
}
function rideTiming(){const p=player;if(p.outro||p.bail||p.coping||p.hop)return null;
 return rideWindow()||(p.rideFeedback?.until>clock?p.rideFeedback:null)||(p.landingFlow?{kind:'pump',phase:'linked',progress:0,quality:0,linked:true}:null);
}
function rideFeedback(timing,phase,duration){player.rideFeedback={...timing,phase,until:clock+duration}}
function pressRideTiming(){const p=player,timing=rideWindow();if(!timing)return;const ready=timing.phase==='ready';
 if(timing.kind==='landing')p.landingAttempt=ready?timing:-1;
 else {p.ridePump={side:Math.sign(p.s),timing:ready?timing:null,applied:false};p.landingFlow=0}
 if(!ready)rideFeedback(timing,'miss',.65);
}
function stepRidePump(){const p=player;
 if(Math.abs(p.s)<=FLAT)p.landingFlow=0;
 if(p.u*p.s<=0){p.popWindow=0;p.popCharged=false}
 const pump=p.ridePump;
 if(!pump)return RIDE.groundMax;
 if(p.u*pump.side>=0){p.ridePump=null;return RIDE.groundMax}
 if(pump.timing&&!pump.applied){
  if(p.hop||down('ShiftLeft','ShiftRight')){pump.timing=null;return RIDE.groundMax}
  const {quality,linked}=pump.timing;
  const impulse=lerp(RIDE.pumpMin,RIDE.pumpMax,quality)+(linked?RIDE.flowBonus:0);
  p.u-=pump.side*impulse;pump.applied=true;
  rideFeedback(pump.timing,'hit',.82);sfx(linked?'flow':'pump');
 }
 return RIDE.groundMax+(pump.applied?RIDE.pumpHeadroom:0);
}
function landingRetention(){const p=player,timing=p.landingAttempt;p.landingAttempt=null;
 if(!timing||timing===-1)return RIDE.landRetention;
 p.landingFlow=p.side;p.landingCompression=.34;rideFeedback(timing,'hit',.55);sfx('soft');
 return lerp(RIDE.landSoftMin,RIDE.landSoftMax,timing.quality);
}
function doTrick(type,dir=1){const p=player;if(state!=='playing'||!p.air||p.bail>0||p.coping)return;if(type==='flip'&&!down('KeyF')&&p.airPoseBlend===0&&p.flipTime<=0&&p.specialTime<=0){p.flipTime=p.flipDuration;sfx('trick')}if(type==='spin'&&p.spinProgress>=1&&p.specialTime<=0){p.spinFrom=p.spin;p.spinTo=p.spin+dir*Math.PI;p.spinProgress=0;p.spinSign=dir;p.spinCooldown=.1}if(type==='special'&&!down('KeyF')&&p.airPoseBlend===0&&p.special>=100&&p.specialTime<=0&&!p.specialDone&&p.flipTime<=0){if(remainingAir()<1.1){notice('MEHR AIRTIME','Erst Tempo aufbauen, dann den Backflip starten',1);return}p.specialTime=1.0;p.special=0;p.specialDone=true;p.tricks.push('Backflip');p.base+=1500;sfx('bonus')}}
function hitCrewLine(){const p=player;p.spotHits++;p.special=clamp(p.special+12,0,100);p.spotLane=CREW.lanes[(p.spotHits-1)%CREW.lanes.length]}
// Session outro: once the clock stops and the rider is settled, the autopilot takes over for one
// non-scoring finale air, a powerslide on the flat and a bow while the score flashes; then results.
// Score, stats and hall of fame data are frozen when the outro begins.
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
 const p=player;if(p.bail>0)return;p.hop=null;p.airPose=null;p.airPoseBlend=0;p.coping=null;p.copingRequest=null;p.pendingContact=null;p.poseExit=null;
 resetRideTiming();p.popWindow=0;p.popCharged=false;
 const side=Math.sign(p.s)||Math.sign(p.x)||1;
 const incoming=p.air?-side*Math.abs(p.vy):p.u;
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
 settleFacing();p.air=false;p.s=p.side*(L-.002);p.u=-p.side*Math.abs(p.vy)*landingRetention();p.y=H;p.spin=p.spinTo;p.spinProgress=1;p.flipTime=0;p.specialTime=0;p.landed++;p.bestAir=Math.max(p.bestAir,p.apex);const hasTrick=p.flipCount||p.grabDone||p.spinTotal||p.specialDone||p.airPoseDone.length;if(hasTrick)p.combo=Math.min(8,p.combo+1);else p.combo=Math.max(0,p.combo-1);const combo=Math.max(1,p.combo);if(p.spinTotal)p.tricks.unshift(p.spinTotal+'°');if(!p.tricks.length)p.tricks.push('Frontside air');const name=p.tricks.join(' + ');const repeat=p.stale[name]||0;const fresh=Math.max(.35,Math.pow(.73,repeat));p.stale[name]=repeat+1;let points=Math.round((p.base+Math.floor(p.apex*85))*combo*fresh);p.score+=points;p.bestCombo=Math.max(p.bestCombo,points);p.special=clamp(p.special+(hasTrick?19:7)+p.apex*2,0,100);let sub=`+${points.toLocaleString()} sicher · ×${combo}${repeat?' · Wiederholung':''}`;const reward=checkChallenge({type:'air',hasTrick:!!hasTrick});if(reward)sub+=` · Aufgabe +${reward}`;p.lastBank={type:'air',hasTrick:!!hasTrick};if(hasTrick&&Math.abs(p.z-p.spotLane)<CREW.land){p.score+=CREW.landReward;hitCrewLine();sub+=' · Crew-Line +'+CREW.landReward;sfx('bonus')}notice(name,sub,2.4);burst(0xa8d50d,12);sfx('land');recordTapeBank({type:'air'});if(p.ending)beginOutro()}
function physics(dt){if(state!=='playing')return;const p=player;clock+=dt;if(toastTime>0)toastTime-=dt;if(!stepTape(dt))return;if(mode==='session'){p.time=Math.max(0,p.time-dt);if(p.time===0){p.ending=true;if(!p.air&&!p.hop&&p.bail<=0&&!p.coping&&!p.pendingContact)beginOutro()}}if(p.poseExit){p.poseExit.t+=dt;if(p.poseExit.t>=.24)p.poseExit=null}if(p.bail>0){stepKneeSlide(dt);return}if(p.coping){stepCoping(dt);return}if(p.outro&&!stepOutro(dt))return;
 p.hopCooldown=Math.max(0,p.hopCooldown-dt);p.landingCompression=Math.max(0,p.landingCompression-dt);p.popWindow=Math.max(0,p.popWindow-dt);const steer=(down('ArrowRight')?1:0)-(down('ArrowLeft')?1:0),lane=(down('ArrowDown')?1:0)-(down('ArrowUp')?1:0),pump=down('Space')&&!p.hop,brake=down('ShiftLeft','ShiftRight');
 if(!p.air){const speedLimit=stepRidePump(),q=ramp(p.s),sign=Math.sign(p.u)||-Math.sign(p.s)||1;let force=-G*q.ty-.022*p.u;const normal=G*Math.max(.1,q.tx)+(Math.abs(p.s)>FLAT&&Math.abs(p.s)<L-VERT?p.u*p.u/R:0);force-=sign*.003*normal;const assistPump=p.outro?OUTRO.pump:1;if(pump&&q.y<3.25)force+=sign*2.4*(1-q.y/4.5)*assistPump;if(Math.abs(p.u)<1.4&&q.y<.05&&pump)force+=sign*2.5*assistPump;if(brake)force-=p.u*2.4;p.u=clamp(p.u+force*dt,-speedLimit,speedLimit);p.s+=p.u*dt;p.vz+=(lane*6-p.vz*2.1)*dt;p.z+=p.vz*dt;if(Math.abs(p.z)>6.5){p.z=clamp(p.z,-6.5,6.5);p.vz*=-.3;p.u*=.995}const q2=ramp(p.s);p.x=q2.x;p.y=q2.y;stepHop(dt);if(p.pendingContact&&q2.y<H-.45)bankContact();if(Math.abs(p.s)>=L){if(p.u*p.s>0&&Math.abs(p.u)>.35){p.s=Math.sign(p.s)*L;if(!captureCoping())beginAir()}else p.s=clamp(p.s,-L+.001,L-.001)}}else{
 p.flight+=dt;p.vy-=G*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vz*=Math.exp(-.1*dt);p.apex=Math.max(p.apex,p.y-H);p.bestAir=Math.max(p.bestAir,p.apex);p.spinCooldown-=dt;stepAirPose(dt);
 if(steer&&p.spinProgress>=1&&p.spinCooldown<=0)doTrick('spin',steer);
 if(p.spinProgress<1){p.spinProgress=Math.min(1,p.spinProgress+dt/.40);const t=p.spinProgress;p.spin=lerp(p.spinFrom,p.spinTo,t*t*(3-2*t));if(t>=1){p.spinTotal+=180;p.base+=180;p.spinCooldown=.04}}
 if(p.flipTime>0){p.flipTime=Math.max(0,p.flipTime-dt);if(p.flipTime===0){p.flipCount++;p.base+=300;const old=p.tricks.findIndex(x=>x.includes('Liu Kang'));if(old>=0)p.tricks.splice(old,1);p.tricks.push(p.flipCount>1?`${p.flipCount}× Liu Kang`:'Liu Kang')}}
 if(down('KeyS')&&!p.poseGrabSuppressed&&!down('KeyF')&&p.airPoseBlend===0&&p.specialTime<=0){p.grabTime+=dt;if(p.grabTime>.18&&!p.grabDone){p.grabDone=true;p.tricks.push('Safety Grab');p.base+=250;sfx('trick')}p.base+=dt*80}
 if(p.specialTime>0)p.specialTime=Math.max(0,p.specialTime-dt);
 if(p.flight>.04&&p.y<=H&&p.vy<0)land();
 }}
function updateTapeHUD() {
  const isTape=mode==='tape';
  $('hud').classList.toggle('filming',isTape);
  $('tapeSlate').hidden=!isTape;
  if(!isTape)return;
  const t=tapeView();
  const secs=Math.ceil(Math.max(0,t.time));
  $('timer').textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
  $('timer').style.color=secs<=10?'var(--pink)':'var(--paper)';
  $('runType').textContent='CLIPZEIT';
  $('cutNumber').textContent='CLIP '+String(t.cut).padStart(2,'0')+' / '+String(t.total).padStart(2,'0');
  $('takeNumber').textContent='TAKE '+String(t.take).padStart(2,'0');
  $('cutTitle').textContent=t.title;
  const objective=t.step+' / '+t.steps+' · '+t.objective;
  if($('cutObjective').textContent!==objective)$('cutObjective').textContent=objective;
  let hint=t.cut===1&&t.step===1&&player.takeoffV===0
    ? 'Für den ersten Air SPACE / PUMP halten. Oben den Grab setzen.'
    : t.hint;
  // Estimate coasting speed at the lip so the rider can adjust before a plant request.
  const plantGoal=t.step===1&&(t.cut===2||t.cut===3);
  if(plantGoal&&!player.air&&!player.bail&&!player.coping&&player.s*player.u>0&&player.y>1.1){
    const speed=Math.sqrt(Math.max(0,player.u*player.u-2*G*(H-player.y)));
    const tap=t.cut===2;
    if(speed>(tap?7:COPING.plantMax))hint='Zu schnell für die Hand. Mit SHIFT / STOP kurz bremsen.';
    else if(speed<(tap?1.5:COPING.plantMin))hint='Mehr Anlauf. In der Abfahrt pumpen.';
    else hint=lipWindow()?(tap?'Jetzt D / HAND antippen.':'Jetzt D / HAND halten.'):'Tempo passt. Hand an der Kante vorbereiten.';
  }
  const contact=player.coping;
  if(contact?.type==='grind'&&t.step===2){
    if(t.cut===2)hint=contact.distance.toFixed(1)+' / 1,5 m · '+(contact.distance>=1.5?'Jetzt sauber einfahren.':'Weitergrinden.');
    if(t.cut===4)hint=contact.fiveTime.toFixed(1)+' / 0,6 s · '+(contact.fiveTime>=.6?'Jetzt sauber einfahren.':'F / 5-0 und balancieren.');
  }
  if(t.cut===1&&t.step===1&&player.air&&player.grabDone)hint='Grab sitzt. S / GRAB lösen und landen.';
  $('cutHint').textContent=hint;
  const marks=$('cutMarks');
  if(marks.childElementCount!==t.steps){
    marks.replaceChildren(...Array.from({length:t.steps},()=>document.createElement('i')));
  }
  Array.from(marks.children).forEach((mark,index)=>mark.classList.toggle('done',index<t.step-1));
}
function updateRideCue() {
  const cue=$('timingCue'), timing=rideTiming();
  cue.hidden=!timing;
  if(!timing)return;
  const landing=timing.kind==='landing';
  const action=landing?'Abfedern':'Pumpen';
  const key=matchMedia('(pointer:coarse)').matches?'PUMP':'SPACE';
  const label=timing.phase==='hit'?(landing?'Weich gelandet':timing.linked?'Lande-Flow':'Pump getroffen')
    :timing.phase==='miss'?'Fenster verpasst'
    :timing.phase==='linked'?'Bereit für den Pump'
    :timing.phase==='ready'?action+' · '+key+' drücken':action+' vorbereiten';
  $('timingAction').textContent=label;
  cue.dataset.phase=timing.phase;
  cue.style.setProperty('--progress',100*timing.progress+'%');
  cue.style.setProperty('--start',100*(timing.windowStart??0)+'%');
  cue.style.setProperty('--end',100*(timing.windowEnd??1)+'%');
}
function updateHUD(){const p=player;$('score').textContent=String(p.score).padStart(6,'0');$('multiplier').textContent='×'+Math.max(1,p.combo);$('timer').textContent=mode==='free'?'∞':p.outro?'0:00':p.ending?'LETZTER':Math.floor(Math.ceil(p.time)/60)+':'+String(Math.ceil(p.time)%60).padStart(2,'0');$('timer').style.color=p.time<15&&mode==='session'?'var(--pink)':'var(--paper)';$('runType').textContent=mode==='free'?'FREI FAHREN':p.outro?'FINALE':p.ending?'JETZT LANDEN':'90-SEKUNDEN-RUN';$('speed').textContent=(Math.abs(p.air?p.vy:p.u)*3.6).toFixed(1);$('height').textContent=Math.max(0,p.y-H).toFixed(1);$('crewLine').textContent=`◎ Crew-Line ${p.spotHits+1} · im grünen Ring: Trick landen +${CREW.landReward} · durchgrinden +${CREW.grindReward}`;$('specialFill').style.width=p.special+'%';$('specialLabel').textContent=p.special>=100?'E : BACKFLIP':'SPECIAL';$('pumpLabel').textContent=down('Space')?'PUMPEN…':'SPACE HALTEN';const ch=challengeAt(p.challengeIndex);$('challenge').textContent=`${ch.bonus?'★':'□'} ${ch.text} · +${ch.reward.toLocaleString('de-DE')}`;
 let hint='SPACE halten und durch die Transition pumpen';if(p.outro)hint=p.outro.phase==='pose'?'Gleich geht’s zur Hall of Fame.':'Zeit ist um · das Finale fährt von allein';else if(p.coping)hint=p.coping.variant==='tap'?'Eine Hand an die Kante. Zurück in die Rampe.':p.coping.variant==='death'?'F: beide Hände · ← / → drehen · D im grünen Fenster lösen':p.coping.type==='stall'?'Stopper setzen, dann F im grünen Fenster lösen.':p.coping.type==='plant'?'D im grünen Fenster lösen oder F zum Handstand.':'← / → Balance · F 5-0 · SPACE zum Drop-in';else if(p.bail>0)hint=p.bailPhase==='recover'?'Pads abklopfen. Gleich geht’s weiter.':'Auf den Knieschonern ausrutschen lassen.';else if(p.air)hint=remainingAir()<.42?'Tricks loslassen. Bereit zum Landen.':'A Kick · S Grab · F Pose · ← → Spin';else if(isFakie()&&p.y<1.2)hint='FAKIE · ← / → für einen 180 Hop';else if(p.y>3.2&&p.u*p.s>0)hint='Jetzt SPACE loslassen: Lip-Pop!';else if(p.combo>1)hint=`×${p.combo} Kombo · bring Abwechslung rein`;$('coach').textContent=hint;
 $('landing').hidden=!p.air;if(p.air){const risky=p.flipTime>0||p.spinProgress<.8||p.specialTime>0||(down('KeyS')&&!p.poseGrabSuppressed)||down('KeyF')||p.airPoseBlend>.01;$('landing').textContent=(risky?'◇ TRICK LÄUFT':'● BEREIT ZUM LANDEN')+' / '+remainingAir().toFixed(1)+' S';$('landing').style.color=risky?'var(--yellow)':'var(--cyan)';let names=[...p.tricks];if(p.spinTotal)names.unshift(p.spinTotal+'°');if(p.flipTime>0)names.push('Liu Kang…');$('trickName').textContent=names.join(' + ')||'AB ÜBERS COPING';$('trickPoints').textContent=p.outro?'FINALE':Math.round(p.base+Math.floor(p.apex*85)).toLocaleString()+' × '+Math.max(1,Math.min(8,p.combo+1));$('trickSub').textContent=p.outro?'Zeit ist um · dieser Air zählt nicht mehr':'Sauber landen. Punkte sichern.'}else{$('trickName').textContent=toastTime>0?toastText:'';$('trickPoints').textContent='';$('trickSub').textContent=toastTime>0?toastSub:''}copingHUD();$('bailFlash').style.opacity=p.bail>0?Math.max(0,.45-p.bailAge*1.8):0;
 updateTapeHUD();updateRideCue();
 const o=p.outro,ov=$('outro');ov.hidden=!(o&&(o.phase==='pose'||o.phase==='done'));if(!ov.hidden){const t=reducedMotion?1:clamp(o.t/.9,0,1),e=1-Math.pow(1-t,3);$('outroScore').textContent=String(Math.round(p.score*e)).padStart(6,'0');$('outroSub').textContent=t<1?'':p.score>hallTop()?'★ NEUER REKORD':`${p.landed} Landungen · ${p.bestAir.toFixed(1)} m Air`;ov.classList.toggle('is-final',t>=1)}}
function takePhoto(){if(state==='playing')setState('paused');render(0);const source=$('world'),photo=document.createElement('canvas');photo.width=source.width;photo.height=source.height;const ctx=photo.getContext('2d');ctx.drawImage(source,0,0);const pad=photo.width*.035,bar=Math.max(60,photo.height*.11);ctx.fillStyle='#16181ae8';ctx.fillRect(0,photo.height-bar,photo.width,bar);ctx.fillStyle='#a8d50d';ctx.font=`${Math.max(21,photo.width*.027)}px Anton`;ctx.fillText('HEUSENSTAMM ROLLT',pad,photo.height-bar*.42);ctx.textAlign='right';ctx.fillStyle='#f5f4f1';ctx.font=`${Math.max(13,photo.width*.015)}px Space Grotesk`;ctx.fillText(player.score.toLocaleString('de-DE')+' Punkte  /  '+player.bestAir.toFixed(1)+' m Air',photo.width-pad,photo.height-bar*.44);const a=document.createElement('a');a.download='heusenstamm-rollt.png';a.href=photo.toDataURL('image/png');a.click()}
// Both knee caps remain on the surface; bent shins trail uphill behind them.
const kneeSlider=new T.Group();kneeSlider.name='knee-pad-slider';scene.add(kneeSlider);
const kneeFrame=new T.Group();kneeSlider.add(kneeFrame);
const slideUpper=new T.Group();kneeFrame.add(slideUpper);
const slideHip=box(.38,.24,.45,RIDER.pants,-.30,.57,0,slideUpper);
const slideTorso=box(.39,.48,.40,RIDER.shirt,-.14,.88,0,slideUpper);slideTorso.rotation.z=-.22;
const slideShirtPrint=box(.13,.19,.014,RIDER.print,.03,.04,.207,slideTorso);slideShirtPrint.name='shirt-print';
const slideShirtStripe=box(.29,.05,.014,0xff8a3d,.03,-.12,.207,slideTorso);slideShirtStripe.name='shirt-stripe';
box(.19,.12,.2,RIDER.skin,-.025,1.17,0,slideUpper);
const slideHead=box(.29,.3,.29,RIDER.skin,.015,1.34,0,slideUpper);slideHead.name='rider-head';slideHead.rotation.y=Math.PI/2;characterFace(slideHead);
const slideShirtParts=[];
const kneeCaps=[],slideLegs=[];
for(const z of [-.22,.22]){
 const upper=rod([-.3,.58,z*.7],[.03,.17,z],.09,RIDER.pants,kneeFrame);
 const lower=rod([.03,.17,z],[-.43,.20,z],.08,RIDER.skin,kneeFrame);
 const shoe=new T.Group();shoe.position.set(-.57,.24,z);kneeFrame.add(shoe);const skate=quadSkate(shoe);skate.rotation.y=-Math.PI/2;skate.rotation.z=.35;
 const strap=box(.23,.21,.24,0x252a2a,.055,.16,z,kneeFrame);
 const cap=box(.25,.10,.25,RIDER.pad,.08,.065,z,kneeFrame);cap.name='knee-cap';kneeCaps.push(cap);slideLegs.push({upper,lower,shoe,strap,cap,z,upperLength:upper.geometry.parameters.height,lowerLength:lower.geometry.parameters.height});
 slideShirtParts.push(rod([-.08,1.04,z*1.1],[.26,.66,z*1.65],.07,RIDER.shirt,slideUpper));
 rod([.26,.66,z*1.65],[.45,.36,z*1.85],.065,RIDER.skin,slideUpper);
 box(.15,.11,.14,0x292e2d,.47,.32,z*1.85,slideUpper);
}
setCharacter(storage.get(CHARACTER_KEY),false);
document.querySelectorAll('[data-character]').forEach(b=>b.addEventListener('click',()=>setCharacter(b.dataset.character)));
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
 const stretch=(m,a,b,original)=>{const av=new T.Vector3(...a),bv=new T.Vector3(...b),v=bv.clone().sub(av);m.position.copy(av.add(bv).multiplyScalar(.5));m.scale.y=v.length()/original;m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize())};
 for(const leg of slideLegs){const z=leg.z,kx=lerp(.03,-.10,recover),ky=lerp(.17,.55,recover),ax=lerp(-.43,-.12,recover),ay=lerp(.20,.15,recover);stretch(leg.upper,[-.3,.58+recover*.3+impact,z*.7],[kx,ky,z],leg.upperLength);stretch(leg.lower,[kx,ky,z],[ax,ay,z],leg.lowerLength);leg.shoe.position.set(lerp(-.57,-.12,recover),lerp(.24,.2,recover),z);leg.shoe.rotation.z=recover*.9;leg.strap.position.set(kx+.025,ky-.01,z);leg.cap.position.set(kx+.05,ky-.115*(1-recover),z);leg.cap.rotation.z=recover*Math.PI/2;}

 slideUpper.rotation.z=-.07*Math.min(1,Math.abs(p.u)/8)*(1-recover);
}

const camTarget=new T.Vector3(),lookTarget=new T.Vector3(),smoothLook=new T.Vector3(-3,2,0);let sceneTime=0,facing=1,grabBlend=0,yawShown=0;
// Pose reads simulation facing. Only camera and visual blends advance in render().
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
function render(dt,p=player){sceneTime+=dt;const atMenu=state==='menu';spotMarker.visible=!atMenu;spotMarker.position.z=p.spotLane;spotMaterial.opacity=.48+Math.sin(sceneTime*4)*.18;let q;
 if(atMenu){const s=reducedMotion?5:Math.sin(sceneTime*.58)*L*.92;q=ramp(s);skater.position.set(q.x,q.y,1);skater.rotation.set(0,0,Math.atan2(q.ty,q.tx));facing=reducedMotion||Math.cos(sceneTime*.58)>=0?1:-1;yawShown=facing*Math.PI/2;yaw.rotation.set(0,yawShown,0);flipPivot.rotation.set(0,0,0);body.rotation.set(0,0,0);grabBlend=0;pose(.35,false)}else{
 q=ramp(p.s);skater.position.set(p.x,p.y,p.z);
 if(p.air){
  const t=clamp(p.flight/p.airTime,0,1);skater.rotation.set(0,0,p.side*Math.PI/2*(1-Math.sin(Math.PI*t)));yawShown=p.launchFacing*Math.PI/2+p.spin+Math.PI*(t*t*(3-2*t));yaw.rotation.set(0,yawShown,0);
  const kick=p.flipTime>0?Math.sin(Math.PI*(1-p.flipTime/p.flipDuration)):0;
  grabBlend=clamp(grabBlend+(down('KeyS')&&!p.poseGrabSuppressed&&!down('KeyF')&&p.airPoseBlend===0&&p.specialTime<=0?dt:-dt)/.15,0,1);body.rotation.set(0,0,0);
  if(p.specialTime>0){const st=1-p.specialTime;flipPivot.rotation.set(-TAU*st,0,0);const tuck=clamp(Math.min(st-.1,.9-st)/.15,0,1);pose(lerp(.42,.95,tuck),false,Math.max(0,1-3*st))}
  else{flipPivot.rotation.set(0,0,0);pose(lerp(lerp(.42,.72,p.airPoseBlend),.95,grabBlend),grabBlend,0,kick,0,0,{air:.35+.65*Math.max(Math.exp(-p.flight*8),Math.exp(-remainingAir()*8)),fakie:p.launchStance<0});renderAirPose()}
 }else{
  grabBlend=0;const o=p.outro,slide=o?o.slide:0,cheer=o?o.pose:0;skater.rotation.set(0,0,Math.atan2(q.ty,q.tx));flipPivot.rotation.set(0,0,0);
  let yawTarget=p.facing*Math.PI/2+p.vz*.08+slide*(Math.PI/2-.25)*(p.u<0?-1:1);
  if(p.hop){const t=clamp(p.hop.age/MOVES.hopDuration,0,1),lift=4*MOVES.hopHeight*t*(1-t);skater.position.x-=q.ty*lift;skater.position.y+=q.tx*lift;yawTarget=p.hop.fromFacing*Math.PI/2+p.hop.turnSign*Math.PI*t;yawShown=yawTarget}
  else yawShown+=wrapAngle(yawTarget-yawShown)*(1-Math.exp(-dt*14));
  yaw.rotation.set(0,yawShown,0);body.rotation.set(0,0,-slide*.22);const pumping=down('Space')&&!p.hop,compression=clamp(p.landingCompression/.24,0,1);
  pose(cheer>0?lerp(.18,.06+Math.max(0,Math.sin(sceneTime*7))*.06,cheer):pumping?.9:Math.max(.18+slide*.4,compression*.68,p.hop?.45:0),false,cheer,0,0,0,{pump:pumping?clamp(1-q.y/3.25,0,1):0,fakie:isFakie()});
 }
 }
 renderKneeSlide(p);renderCoping(p);renderWheelExposures(dt);
 const sp=skater.position;landingShadow.position.set(sp.x,Math.min(sp.y,.02)+.005,sp.z);landingShadow.visible=Math.abs(sp.x)<3.1;landingShadow.scale.setScalar(1+Math.max(0,sp.y)*.08);
 const narrow=$('stage').clientWidth/$('stage').clientHeight<1.2,zoom=narrow?clamp((cameraMode===0?.92:1.05)/($('stage').clientWidth/$('stage').clientHeight),1.15,2.15):1;const targetX=atMenu?-5:p.x*.10,targetY=atMenu?2.1:2.1+Math.max(0,p.y-H)*.12;
 if(cameraMode===0)camTarget.set(0,9*zoom,30*zoom);
 else if(cameraMode===1)camTarget.set(targetX+21*zoom,15*zoom,28*zoom);
 else if(cameraMode===2){
   // Film from inside the front deck. Lead the rider across the flat, then hold the lip in frame.
   const lead=p.air?0:clamp(p.u*q.tx*.16,-1.5,1.5);
   camTarget.set(clamp(p.x+lead+1.5,-5.3,5.3),p.y+3.2,p.z+(narrow?10.8:8.5));
 }
 else if(cameraMode===3)camTarget.set(0,38*zoom,.35);
 else camTarget.set(-21*zoom,12*zoom,-24*zoom);

 scene.fog.near=60*zoom;scene.fog.far=115*zoom;const camDt=cameraSnap?10:dt;camera.position.lerp(camTarget,1-Math.exp(-camDt*(cameraMode===2?6:2.3)));
 if(cameraMode===2)lookTarget.set(p.x+(p.air?0:p.u*q.tx*.10),p.y+.65,p.z);
 else lookTarget.set(cameraMode===0||cameraMode===3?0:targetX,cameraMode===3?0:targetY,0);
 smoothLook.lerp(lookTarget,1-Math.exp(-camDt*(cameraMode===2?10:2.8)));camera.lookAt(smoothLook);cameraSnap=false;
 if(!reducedMotion)locals.forEach((m,i)=>{m.rotation.z=Math.sin(sceneTime*3+i)*.02;m.position.y=-.15+(p.air?Math.max(0,Math.sin(sceneTime*6+i))*.12:0)});
 if(state==='playing'||atMenu){for(let i=particles.length-1;i>=0;i--){const o=particles[i];o.life-=dt;o.v.y-=G*dt;o.m.position.addScaledVector(o.v,dt);o.m.rotation.x+=dt*4;if(o.life<=0){scene.remove(o.m);o.m.geometry.dispose();particles.splice(i,1)}}}
 if(audio){audio.rollGain.gain.setTargetAtTime(state==='playing'&&!p.air&&p.bail<=0?Math.min(.05,Math.abs(p.u)*.003):0,audio.ctx.currentTime,.04);audio.rollFilter.frequency.value=250+Math.abs(p.u)*45}
 renderer.render(scene,camera);
}
function resize(){const el=$('stage'),w=el.clientWidth,h=el.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();const scale=pixel?Math.min(.75,1100/w):Math.min(devicePixelRatio,1.5);renderer.setSize(Math.round(w*scale),Math.round(h*scale),false);$('scanlines').hidden=!pixel;renderer.domElement.style.imageRendering=pixel?'pixelated':'auto';layoutHallBoard()}
// The menu board must not cover jr.doing's speech bubble or the shop controls; both move with the art, so measure.
function layoutHallBoard(){const board=$('hallBoard'),bubble=document.querySelector('.shop-bubble'),controls=document.querySelector('.shop-controls');if(state!=='menu'||$('menu').hidden||!matchMedia('(min-width:701px) and (min-height:600px)').matches){board.classList.remove('is-visible');return}
 const menu=$('menu').getBoundingClientRect(),b=bubble.getBoundingClientRect(),avail=b.left-(menu.left+menu.width*.045)-28;board.classList.remove('is-compact');board.style.top='';
 // Beside the bubble when the left column is wide enough, otherwise below it; never over the controls.
 if(avail>=280)board.style.width=Math.min(avail,380)+"px";else{board.style.width=Math.min(menu.width*.3,380)+"px";board.style.top=(b.bottom-menu.top+16)+'px'}
 board.classList.add('is-visible');
 const limit=controls.getBoundingClientRect().top-10;if(board.getBoundingClientRect().bottom>limit){board.classList.add('is-compact');if(board.getBoundingClientRect().bottom>limit)board.classList.remove('is-visible')}
 $('hallBoardEyebrow').textContent=(board.classList.contains('is-compact')?'TOP 3':'TOP 5')+(hallRemote?' · ONLINE':'')}
function advanceFrame(dt){
 if(state==='playing'){
  acc+=dt;
  while(acc>=DT&&state==='playing'){acc-=DT;saveMotion();physics(DT)}
  updateHUD();
 }
 render(state==='paused'?0:dt,sampleMotion(acc/DT));
}
function frame(now){requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.08);last=now;advanceFrame(dt)}
let panelOpener=null;
function openPanel(id){panelOpener=document.activeElement;returnPanel=state;if(state==='playing'){setState('paused');returnPanel='paused'}$(id).hidden=false;$(id).tabIndex=-1;$(id).focus({preventScroll:true});$(id).scrollTop=0}
function closePanel(id){$(id).hidden=true;const opener=panelOpener;panelOpener=null;if(opener instanceof HTMLElement&&opener!==document.body&&opener.isConnected&&!opener.closest('[hidden]')){opener.focus();return}if(returnPanel==='paused')$('resumeBtn').focus();else $(id==='help'?'howBtn':id==='reference'?'referenceBtn':id==='hallOfFame'?(state==='results'?'resultsHallBtn':$('hallBoardBtn').offsetParent?'hallBoardBtn':'hallBtn'):'settingsBtn').focus()}
function pause(){if(!$('hallOfFame').hidden){closePanel('hallOfFame');return}if(!$('reference').hidden){closePanel('reference');return}if(!$('help').hidden){closePanel('help');return}if(!$('settings').hidden){closePanel('settings');return}if(state==='playing')setState('paused');else if(state==='paused')setState('playing')}
function keyPress(code){if(state!=='playing'||player.outro)return;const p=player;
 if(code==='KeyA')doTrick('flip');
 if(code==='KeyE')doTrick('special');
 if(code==='KeyD')requestCoping('plant');
 if(code==='ArrowUp'||code==='ArrowDown')requestCoping('grind',code==='ArrowUp'?-1:1);
 if(code==='ArrowLeft'||code==='ArrowRight'){const dir=code==='ArrowLeft'?-1:1;if(p.coping?.variant==='death')turnHandstand(dir);else if(!p.air&&!p.coping)requestHop(dir)}
 if(code==='KeyF'){if(p.coping?.type==='grind'){p.coping.fiveO=!p.coping.fiveO;p.coping.balanceV+=.16*Math.sign(p.coping.vz)}else if(p.coping?.type==='plant')beginHandstand();else if(!p.air)requestCoping('stall')}
 if(code==='Space'){if(p.coping?.type==='grind')exitCoping();else pressRideTiming()}
}
const gameCodes=['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyA','KeyS','KeyD','KeyF','KeyE'];
addEventListener('keydown',e=>{if($('tapePlan').open)return;const panel=['hallOfFame','reference','help','settings','paused','results'].map($).find(el=>!el.hidden);if(panel&&e.code==='Tab'){const stops=[...panel.querySelectorAll('button,input,select,a[href]')].filter(el=>el.getClientRects().length&&!el.disabled);const i=stops.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();stops.at(-1)?.focus()}else if(!e.shiftKey&&(i===stops.length-1||i===-1)){e.preventDefault();stops[0]?.focus()}return}if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;if(state==='playing'&&gameCodes.includes(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();pause();return}if(/^Digit[1-5]$/.test(e.code)){setCamera(Number(e.code.slice(-1))-1);return}if(e.code==='KeyK'){setCamera(cameraMode+1);return}if(e.code==='KeyB'){toggleSound();return}if(state!=='playing')return;const alreadyPumping=e.code==='Space'&&down('Space');keys.add(e.code);if(!alreadyPumping)keyPress(e.code)});
addEventListener('keyup',e=>{const was=keys.delete(e.code);if(state==='playing')releaseControl(e.code);if(was&&e.code==='Space'&&state==='playing'&&!player.outro&&!down('Space'))popRelease()});
document.querySelectorAll('#touch button').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();if(state!=='playing')return;b.setPointerCapture(e.pointerId);const code=b.dataset.key,alreadyPumping=code==='Space'&&down('Space');touchKeys.set(e.pointerId,code);b.classList.add('pressed');if(!alreadyPumping)keyPress(code)});const release=e=>{const was=touchKeys.has(e.pointerId);touchKeys.delete(e.pointerId);b.classList.remove('pressed');if(was)releaseControl(b.dataset.key);if(was&&e.type==='pointerup'&&b.dataset.key==='Space'&&state==='playing'&&!player.outro&&!down('Space'))popRelease()};b.addEventListener('pointerup',release);b.addEventListener('pointercancel',release);b.addEventListener('lostpointercapture',release)});
$('referenceBtn').onclick=()=>openPanel('reference');$('closeReference').onclick=()=>closePanel('reference');$('photoBtn').onclick=takePhoto;$('atmosphereBtn').onclick=()=>setAtmosphere({sunset:'night',night:'day',day:'sunset'}[atmosphere]);document.querySelectorAll('[data-atmosphere]').forEach(b=>b.onclick=()=>setAtmosphere(b.dataset.atmosphere));
$('startBtn').onclick=start;$('againBtn').onclick=()=>{if(mode==='tape'&&tapeRun?.status==='retry')retryTapeCut();else start()};$('pauseBtn').onclick=pause;$('resumeBtn').onclick=pause;$('quitBtn').onclick=quitRide;$('menuBtn').onclick=()=>{initial();setState('menu')};$('headerHelp').onclick=()=>openPanel('help');$('howBtn').onclick=()=>openPanel('help');$('pauseHelp').onclick=()=>openPanel('help');$('settingsBtn').onclick=()=>openPanel('settings');$('pauseSettings').onclick=()=>openPanel('settings');$('closeHelp').onclick=()=>closePanel('help');$('closeHelpTop').onclick=()=>closePanel('help');$('closeSettings').onclick=()=>closePanel('settings');$('cameraBtn').onclick=()=>setCamera(cameraMode+1);
const openHall=()=>{renderHallModal();openPanel('hallOfFame')};$('hallBtn').onclick=openHall;$('hallBoardBtn').onclick=openHall;$('resultsHallBtn').onclick=openHall;$('closeHall').onclick=()=>closePanel('hallOfFame');
$('retryTake').onclick=retryTapeCut;
$('hallForm').onsubmit=e=>{e.preventDefault();submitHallEntry()};$('hallSkip').onclick=skipHallEntry;
const MODES={
 tape:{label:'TAPE DREHEN',note:'Dreh vier Clips. Lande die Tricks in der richtigen Reihenfolge.'},
 session:{label:'SESSION STARTEN',note:'90 Sekunden. Mach sie zu deinen.'},
 free:{label:'FREI FAHREN',note:'Ohne Uhr. Einfach deine Line.'},
};
for(const cut of TAPE_CUTS){
 const row=document.createElement('li'),title=document.createElement('h3'),duration=document.createElement('small'),sequence=document.createElement('p');
 title.textContent=cut.title;
 duration.textContent=cut.seconds+' s';
 sequence.textContent=cut.steps.map(step=>step.text).join(' → ');
 row.append(title,duration,sequence);
 $('shotList').append(row);
}
$('showTapePlan').onclick=()=>$('tapePlan').showModal();
function selectMode(value){
 const selection=MODES[value];
 mode=value;
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===value)));
 $('modeNote').textContent=selection.note;
 $('startBtn').firstElementChild.textContent=selection.label;
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>selectMode(b.dataset.mode));
function toggleSound(){if(!audio||(!muted&&audio.ctx.state!=='running')){preview=state!=='playing';muted=false;unlockAudio()}else{muted=!muted;if(!muted){if(state==='menu')preview=true;unlockAudio()}}updateAudio()}$('soundButton').onclick=toggleSound;$('previewBtn').onclick=()=>{const wasPreview=preview&&audio?.ctx.state==='running';unlockAudio();muted=false;preview=!wasPreview;$('previewBtn').textContent=preview?'VORSCHAU STOPPEN ■':'TRACK ANHÖREN ♪';updateAudio()};$('musicVol').oninput=e=>{musicVolume=Number(e.target.value)/100;updateAudio()};$('fxVol').oninput=e=>{fxVolume=Number(e.target.value)/100;updateAudio()};$('trackSelect').onchange=e=>selectTrack(Number(e.target.value));$('pixelMode').onchange=e=>{pixel=e.target.checked;resize()};$('assistMode').onchange=e=>assist=e.target.checked;
// Attempt shop autoplay on load; retry with a gesture if browser policy suspended it.
function wakeShopAudio(e){if(state!=='menu'||audio?.ctx.state==='running'||muted||!preview)return;if(e?.target?.closest?.('#soundButton,#previewBtn,#startBtn')||e?.code==='KeyB')return;unlockAudio();}
function syncAudioVisibility(){if(!document.hidden&&state==='menu'&&preview&&!muted&&!audio)unlockAudio();if(document.hidden&&state==='playing')setState('paused');if(audio){if(document.hidden)audio.ctx.suspend().catch(()=>{});else if(!muted&&(state==='playing'||preview))audio.ctx.resume().then(updateAudio).catch(()=>{});}updateAudio();}
document.addEventListener('pointerdown',wakeShopAudio,{capture:true,passive:true});
document.addEventListener('keydown',wakeShopAudio,{capture:true});
addEventListener('blur',()=>{if(state==='playing')setState('paused');else clearInput()});document.addEventListener('visibilitychange',syncAudioVisibility);new ResizeObserver(resize).observe($('stage'));
$('world').addEventListener('webglcontextlost',e=>{e.preventDefault();setState('paused');$('paused').querySelector('h2').textContent='Grafik unterbrochen.';$('paused').querySelectorAll('p')[1].textContent='Lade die Seite neu, um weiterzufahren.';$('resumeBtn').textContent='SPIEL NEU LADEN';$('resumeBtn').onclick=()=>location.reload()});
const savedCamera=storage.get(PREFS.CAMERA);
setCamera(savedCamera===null&&!reducedMotion?2:Number(savedCamera)||0);setAtmosphere(storage.get(PREFS.ATMOSPHERE));hallLoad();resize();render(1);ready=true;$('startBtn').disabled=false;selectMode(mode);if(!document.hidden)unlockAudio();requestAnimationFrame(frame);hallSync();
// Opt-in deterministic harness, unavailable in normal play.
if(new URLSearchParams(location.search).has('test'))window.__skate={tracks,scoreGrungeStep,scoreSynthpopStep,createSynthEngine,renderSynthEvent,hallOfFame:{HALL,load:hallLoad,top:hallTop,rank:hallRank,qualifies:hallQualifies,sanitizeName,submit:submitHallEntry,skip:skipHallEntry,sync:hallSync,requestRunToken,setFetch(fn){hallFetchImpl=fn},setApi(url){HALL.api=url},get entries(){return hallEntries},get pending(){return hallPending},get remote(){return hallRemote},get token(){return hallRunToken}},syncAudioVisibility,get musicState(){return{track,preview,muted}},setCharacter,CHARACTER_KEY,get selectedCharacter(){return selectedCharacter},get characterFaces(){return characterFaces},get armPose(){return body.userData.armPose},get body(){return body},get palms(){return [plantPalm,secondPalm]},get shoeL(){return shoeL},beginAir,isFakie,requestHop,MOVES,AIR_POSES,beginHandstand,turnHandstand,updateHUD,setAtmosphere,takePhoto,player,keys,ramp,physics,initial,start,setState,doTrick,popRelease,land,bail,finish,remainingAir,rideTiming,RIDE,get state(){return state},get audio(){return audio},get constants(){return{G,R,FLAT,VERT,H,L,DT}},setMode:selectMode,tapeView,retryTapeCut,get renderer(){return renderer},render,advanceFrame,stepKneeSlide,slideContact,keyPress,releaseControl,requestCoping,captureCoping,stepCoping,exitCoping,plantReleaseReady,setCamera,get cameraMode(){return cameraMode},get atmosphere(){return atmosphere},PREFS,CREW,OUTRO,COPING,challenges,challengeAt,checkChallenge,bankContact,beginOutro,stepOutro,get shirtPrint(){return shirtPrint},get torso(){return torso},get shoeR(){return shoeR},get skater(){return skater},get yawGroup(){return yaw},get stance(){return{facing:player.facing,fakie:isFakie()?-1:1,yawShown}},get kneeSlider(){return kneeSlider},get fieldGoals(){return fieldGoals},get sportsField(){return sportsField},get scene(){return scene},get camera(){return camera}};
} catch(error){console.error(error);$('startBtn').hidden=true;$('loadError').hidden=false;$('loadError').textContent='Die Rampe konnte nicht starten. Aktiviere WebGL und lade die Seite neu. '+error.message;}

})();
