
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
let mode='session',state='menu',returnPanel='menu',cameraMode=0,cameraSnap=false,pixel=false,assist=true,clock=0,acc=0,last=performance.now(),toastTime=0,toastText='',toastSub='',ready=false;
const keys=new Set(),touchKeys=new Map();
const autoKeys=new Set();
// While the session outro runs, the rider is on autopilot and only autoKeys count.
const down=(...codes)=>codes.some(c=>player.outro?autoKeys.has(c):keys.has(c)||[...touchKeys.values()].includes(c));
const player={};
// Arc length coordinates keep motion smooth at the floor / circular transition / vert joins.
function ramp(s){const side=Math.sign(s)||1,d=Math.abs(s);if(d<=FLAT)return{x:s,y:0,tx:1,ty:0};if(d<=L-VERT){const a=(d-FLAT)/R;return{x:side*(FLAT+R*Math.sin(a)),y:R*(1-Math.cos(a)),tx:Math.cos(a),ty:side*Math.sin(a)}}return{x:side*(FLAT+R),y:R+d-(L-VERT),tx:0,ty:side}}
function initial(){Object.assign(player,{s:-L+.015,u:.4,z:0,vz:0,x:-7,y:H,air:false,side:-1,vy:0,takeoffV:0,flight:0,airTime:0,apex:0,spin:0,spinFrom:0,spinTo:0,spinProgress:1,spinSign:1,spinTotal:0,spinCooldown:0,flipTime:0,flipDuration:.62,flipCount:0,grabTime:0,grabDone:false,specialTime:0,specialDone:false,special:0,score:0,time:90,combo:0,bestCombo:0,landed:0,bails:0,bestAir:0,stale:{},base:0,tricks:[],bail:0,bailAge:0,bailPhase:"",bailRecover:0,bailRest:0,looseBoard:null,coping:null,copingRequest:null,pendingContact:null,poseExit:null,popWindow:0,lastPump:false,pumpCycle:0,perfect:false,challengeIndex:0,challengeFlags:new Set(),lastBank:null,lastSide:0,ending:false,outro:null,spotLane:0,spotHits:0});}
initial();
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
const rampTexture=new T.CanvasTexture(surfaceCanvas);rampTexture.colorSpace=T.SRGBColorSpace;rampTexture.wrapS=rampTexture.wrapT=T.RepeatWrapping;rampTexture.repeat.set(2.5,1.5);rampTexture.anisotropy=renderer.capabilities.getMaxAnisotropy();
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
 for(const z of [-6.87,6.87])for(let i=0;i<64;i++){const a=ramp(side*(FLAT+(L-FLAT)*i/64)),b=ramp(side*(FLAT+(L-FLAT)*(i+1)/64));quad([[a.x,a.y+.015,z-.10],[b.x,b.y+.015,z-.10],[b.x,b.y+.015,z+.10],[a.x,a.y+.015,z+.10]],0xa1bf45)}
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
function setAtmosphere(value){if(!PREFS.ATMOSPHERES.includes(value))value='sunset';atmosphere=value;storage.set(PREFS.ATMOSPHERE,value);const night=value==='night',day=value==='day';skyUniforms.top.value.set(night?0x111e36:day?0x78accb:0x926b82);skyUniforms.bottom.value.set(night?0x616c7a:day?0xd9e3cd:0xff9b50);scene.fog.color.set(night?0x34444b:day?0xb8cbbb:0xd09a70);hemi.color.set(night?0xb4cbe4:day?0xdfe9e7:0xffd9b2);hemi.groundColor.set(night?0x354c37:0x7c7250);hemi.intensity=night?1.6:day?2.6:2.2;fillLight.intensity=night?.55:.85;sun.color.set(day?0xfff1d6:night?0xffce91:0xff973f);sun.intensity=night?.25:day?2.6:2.3;sun.position.set(day?-14:-24,day?28:9,day?-8:-20);sunDisk.visible=!night;sunDisk.material.color.set(day?0xffedc9:0xffb05b);sunDisk.position.set(-24,day?24:10,-65);floodLights.forEach(l=>l.intensity=night?550:day?0:45);lampHeads.forEach(m=>m.material.emissiveIntensity=night?4:day?0:.6);lampGlows.forEach(m=>m.material.opacity=night?.9:day?0:.25);$('atmosphereLabel').textContent=night?'Flutlicht':day?'Nachmittag':'Feierabend';$('atmospherePath').setAttribute('d',night?'M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5':day?'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5':'M4 14a8 8 0 0 1 16 0M2 14h20M5 18h14');document.querySelectorAll('[data-atmosphere]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.atmosphere===value)))}
// Lime rings mark a changing landing lane. They reward carving without changing vert physics.
// The credited window (CREW.land) is wider than the drawn ring so the lane is forgiving to hit.
const CREW={land:1.4,grind:.9,landReward:750,grindReward:1000,lanes:[3.6,-3.6,1.7,-1.7,0]};
const spotMarker=new T.Group();scene.add(spotMarker);const spotMaterial=new T.MeshBasicMaterial({color:0xa8d50d,transparent:true,opacity:.8,side:T.DoubleSide,depthWrite:false});for(const x of [-7.015,7.015]){const ring=mesh(new T.RingGeometry(.6,.66,36),spotMaterial,spotMarker);ring.rotation.y=Math.PI/2;ring.position.set(x,H+.02,0)}
// Segmented skater; board and body have independent trick transforms.
const skater=new T.Group();scene.add(skater);const yaw=new T.Group();skater.add(yaw);const board=new T.Group();yaw.add(board);box(.91,.075,.29,0x16181a,0,.14,0,board);box(.86,.025,.3,0xc6b68f,0,.092,0,board);for(let sx of [-1,1]){const tip=box(.18,.055,.29,0xff6a2b,sx*.48,.17,0,board);tip.rotation.z=sx*.2;rod([sx*.29,.07,-.18],[sx*.29,.07,.18],.025,0xc1c6d4,board);for(let sz of [-1,1]){const wheel=mesh(new T.CylinderGeometry(.065,.065,.068,8),0xf7ddb0,board);wheel.rotation.x=Math.PI/2;wheel.position.set(sx*.29,.065,sz*.18)}}
const body=new T.Group();yaw.add(body);const hips=box(.42,.25,.29,0x303738,0,.84,0,body);const torso=box(.46,.50,.28,0xa8d50d,0,1.17,0,body);const shirtPrint=box(.12,.22,.015,0x16181a,0,.05,.15,torso);shirtPrint.name='shirt-print';torso.name='rider-shirt';box(.21,.13,.21,0xc38c77,0,1.48,0,body);const head=box(.29,.31,.29,0xc38c77,0,1.66,0,body);box(.33,.18,.34,0xff6a2b,0,1.84,-.01,body);box(.36,.045,.39,0xb54920,0,1.76,.02,body);box(.13,.06,.025,0x302c58,.055,1.68,.154,body);
const limbs=[];function limb(color){const m=mesh(new T.CylinderGeometry(.074,.081,1,6),color,body);limbs.push(m);return m}const legLU=limb(0x303738),legLL=limb(0xc38c77),legRU=limb(0x303738),legRL=limb(0xc38c77),armLU=limb(0xa8d50d),armLL=limb(0xc38c77),armRU=limb(0xa8d50d),armRL=limb(0xc38c77);const shoeL=box(.28,.12,.2,0xf3e4c4,-.3,.27,0,body),shoeR=box(.28,.12,.2,0xf3e4c4,.3,.27,0,body);
function bone(m,a,b){const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);m.position.copy(av.add(bv).multiplyScalar(.5));m.scale.y=d.length();m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())}
function pose(crouch,grab,cheer=0){const drop=crouch*.31;torso.position.y=1.17-drop;torso.rotation.z=crouch*.18;hips.position.y=.84-drop*.7;for(const c of body.children){if(c===head||c.geometry?.type==='BoxGeometry'&&c.position.y>1.4)c.userData.baseY??=c.position.y;if(c.userData.baseY)c.position.y=c.userData.baseY-drop}const hip=.87-drop*.7,knee=.52;bone(legLU,[-.14,hip,0],[-.31,knee,.12]);bone(legLL,[-.31,knee,.12],[-.3,.3,0]);bone(legRU,[.14,hip,0],[.38,knee,.12]);bone(legRL,[.38,knee,.12],[.3,.3,0]);const sh=1.32-drop;const mix=(a,b)=>cheer>0?a.map((v,i)=>lerp(v,b[i],cheer)):a;const lE=mix([-.48,sh-.14,.02],[-.44,sh+.32,.02]),lH=mix([-.67,sh+.02,.1],[-.36,sh+.74,.08]);bone(armLU,[-.23,sh,0],lE);bone(armLL,lE,lH);const rE=grab?[.42,.68,.2]:mix([.45,sh-.1,-.06],[.44,sh+.32,-.02]),rH=grab?[.17,.28,.18]:mix([.7,sh+.06,-.12],[.36,sh+.74,-.06]);bone(armRU,[.23,sh,0],rE);bone(armRL,rE,rH)}
const landingShadow=mesh(new T.CircleGeometry(.62,16),new T.MeshBasicMaterial({color:0x46345e,transparent:true,opacity:.25,depthWrite:false}));landingShadow.rotation.x=-Math.PI/2;
const particles=[];function burst(color,count=16){for(let i=0;i<count;i++){const m=box(.09,.09,.09,color,player.x,player.y+.7,player.z);particles.push({m,life:.6+Math.random()*.4,v:new T.Vector3((Math.random()-.5)*4,Math.random()*4,(Math.random()-.5)*4)})}}
// Web Audio score: original chip arrangements, no recordings or external media.
const SHOP_TRACK=2,RUN_TRACK=0;
let audio=null,muted=false,musicVolume=.45,fxVolume=.65,track=SHOP_TRACK,preview=true;
const tracks=[{name:'BETON & LIMETTE',bpm:176,chords:[40,43,36,38,40,36,43,38],lead:[0,7,10,12,7,3,5,7,12,10,7,5,3,5,7,0]},{name:'LETZTER RUN',bpm:184,chords:[45,41,48,43,45,48,43,40],lead:[12,12,7,10,12,15,14,12,7,7,10,12,10,7,5,3]},{name:'KOPFSTEIN & KRAWALL',bpm:118,chords:[38,41,36,43,38,45,43,36],style:'grunge'}];
function unlockAudio(){try{if(!audio){const ctx=new (window.AudioContext||window.webkitAudioContext)(),master=ctx.createGain(),music=ctx.createGain(),fx=ctx.createGain(),limiter=ctx.createDynamicsCompressor();master.gain.value=.55;music.connect(master);fx.connect(master);master.connect(limiter);limiter.connect(ctx.destination);const noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),data=noise.getChannelData(0);let seed=1987;for(let i=0;i<data.length;i++){seed=(seed*1664525+1013904223)>>>0;data[i]=(seed/4294967296)*2-1}audio={ctx,master,music,fx,noise,next:ctx.currentTime+.05,step:0};const roll=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();roll.buffer=noise;roll.loop=true;filter.type='bandpass';filter.frequency.value=450;filter.Q.value=.65;gain.gain.value=0;roll.connect(filter);filter.connect(gain);gain.connect(fx);roll.start();audio.rollGain=gain;audio.rollFilter=filter;setInterval(scheduleMusic,25)}audio.ctx.onstatechange=updateAudio;audio.ctx.resume().then(updateAudio).catch(()=>{});updateAudio()}catch{ $('soundState').textContent='Audio ist in diesem Browser nicht verfügbar';}}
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
function scheduleMusic(){if(!audio)return;const a=audio,c=a.ctx;if(c.state!=='running'||document.hidden)return;if(!(state==='playing'||preview)){a.next=c.currentTime+.05;return}if(a.next<c.currentTime-.1)a.next=c.currentTime+.025;while(a.next<c.currentTime+.12){const t=a.next,s=a.step,p=s%16,bar=Math.floor(s/16)%8,song=tracks[track],root=song.chords[bar],beat=60/song.bpm/4;
 if(song.style==='grunge'){scoreGrungeStep(song,s,t,beat);a.step++;a.next+=beat;continue;}
 // Eighth-note palm-muted fifths alternate with open chords on bar accents.
 if(p%2===0){const open=p===0||p===8;for(const interval of [0,7,12])tone(root+interval,t,beat*(open?2.7:1.1),open?.075:.052,'sawtooth');tone(root-12,t,beat*1.8,.17,'triangle')}
 if(p===0||p===6||p===8||p===14)tone(44,t,.14,.3,'sine',null,-26);
 if(p===4||p===12){noiseHit(t,.16,.24,1400);tone(46,t,.09,.1,'triangle')}
 noiseHit(t,p===14?.12:.035,p%2?.03:.055,6500);
 if(bar>=4||p%4===0){let note=song.lead[(p+bar*2)%16]+root+24;tone(note,t,beat*(p%4===0?1.65:.7),.04,'square')}
 if(bar===7&&p>=12)noiseHit(t,.09,.12,1900);
 a.step++;a.next+=beat;}}
function sfx(kind){if(!audio||muted)return;const t=audio.ctx.currentTime+.003,f=audio.fx;if(kind==='pop'){noiseHit(t,.055,.28,1200,f);tone(63,t,.1,.12,'triangle',f,12)}if(kind==='land'){noiseHit(t,.095,.31,450,f);tone(36,t,.1,.18,'sine',f,-8)}if(kind==='trick'){tone(74,t,.07,.07,'square',f);tone(81,t+.055,.08,.06,'square',f)}if(kind==='bail'){noiseHit(t,.35,.3,550,f);tone(43,t,.28,.12,'sawtooth',f,-16)}if(kind==='bonus')for(let i=0;i<4;i++)tone([72,76,79,84][i],t+i*.075,.14,.08,'square',f)}
function updateAudio(){$('previewBtn').innerHTML=preview&&audio?.ctx.state==='running'?'VORSCHAU STOPPEN <span>■</span>':'TRACK ANHÖREN <span>♪</span>';if(audio){const c=audio.ctx;audio.music.gain.setTargetAtTime(muted||document.hidden||!(state==='playing'||preview)?0:musicVolume,c.currentTime,.025);audio.fx.gain.setTargetAtTime(muted||document.hidden?0:fxVolume,c.currentTime,.025)}const on=audio?.ctx.state==='running'&&!document.hidden&&!muted&&(state==='playing'||preview);document.body.classList.toggle('sound-on',on);$('trackName').textContent=tracks[track].name;$('soundState').textContent=muted?'Ton aus / zum Einschalten klicken':on?`${tracks[track].bpm} BPM / ${tracks[track].style==='grunge'?'8-Bit Grunge':'Originaler Skate-Punk-Chip'}`:'Einmal tippen: Musik im Skateshop';$('soundButton').setAttribute('aria-label',muted||audio?.ctx.state!=='running'?'Ton einschalten':'Ton ausschalten')}
function clearInput(){keys.clear();touchKeys.clear();document.querySelectorAll('#touch button').forEach(b=>b.classList.remove('pressed'))}
function selectTrack(index){if(track!==index&&audio){audio.step=0;audio.next=audio.ctx.currentTime+.04}track=index;$('trackSelect').value=String(index);updateAudio()}
function setState(next){if(next==='menu'&&state!=='menu')selectTrack(SHOP_TRACK);state=next;if(next==='menu'&&!muted)preview=true;clearInput();if(next!=='playing'){if($('copingHint'))$('copingHint').hidden=true;if($('balanceMeter'))$('balanceMeter').hidden=true;}for(const id of ['menu','paused','results'])$(id).hidden=id!==next;$('hud').hidden=!['playing','paused'].includes(next);$('pauseBtn').hidden=next!=='playing';$('cameraBtn').hidden=next==='menu';$('headerHelp').hidden=next!=='menu';document.body.classList.toggle('playing',next==='playing');acc=0;updateAudio();if(next==='paused'){$('pauseObjectives').textContent=$('challenge').textContent+' · '+$('crewLine').textContent;$('resumeBtn').focus()};if(next==='results')$('againBtn').focus();if(next==='menu'){layoutHallBoard();hallSync()}}
function start(){hallPending=null;initial();toastTime=0;preview=false;selectTrack(RUN_TRACK);unlockAudio();setState('playing');requestRunToken();$('help').hidden=true;$('settings').hidden=true;$('startBtn').blur();notice('DEINE SESSION','SPACE halten und durch die Transition pumpen',1.8);updateHUD()}
function notice(text,sub='',seconds=1.8){toastText=text;toastSub=sub;toastTime=seconds}
// Aufgaben: eight tasks in order, checked whenever an air lands or a coping trick is banked (see docs/SCORING.md).
// After the eighth, bonus tasks cycle with a reward that rises by 250 each time.
const challenges=[{text:'Lande einen Kickflip',reward:500,test:(p,b)=>b.type==='air'&&p.flipCount>0},{text:'Verbinde Spin + Grab',reward:750,test:(p,b)=>b.type==='air'&&p.spinTotal>=180&&p.grabDone},{text:'Steh einen Handplant',reward:1000,test:(p,b)=>b.type==='plant'},{text:'Lande einen 3-m-Air',reward:1000,test:(p,b)=>b.type==='air'&&p.apex>=3},{text:'Grinde 3 m am Coping',reward:1000,test:(p,b)=>b.type==='grind'&&b.distance>=3},{text:'5-0 für eine Sekunde',reward:1250,test:(p,b)=>b.type==='grind'&&b.fiveTime>=1},{text:'Lande einen McTwist',reward:1500,test:(p,b)=>b.type==='air'&&p.specialDone},{text:'Line: Handplant, dann Air mit Trick',reward:2000,test:(p,b)=>b.type==='air'&&b.hasTrick&&p.lastBank?.type==='plant'}];
const bonusChallenges=[{text:'Bonus: 4-m-Air',test:(p,b)=>b.type==='air'&&p.apex>=4},{text:'Bonus: Handplant 1,5 s stehen',test:(p,b)=>b.type==='plant'&&b.hold>=1.5},{text:'Bonus: 540° landen',test:(p,b)=>b.type==='air'&&p.spinTotal>=540},{text:'Bonus: 5-m-Grind',test:(p,b)=>b.type==='grind'&&b.distance>=5}];
const BONUS_BASE=1500,BONUS_STEP=250;
function challengeAt(i){if(i<challenges.length)return challenges[i];const n=i-challenges.length;return{...bonusChallenges[n%bonusChallenges.length],reward:BONUS_BASE+BONUS_STEP*n,bonus:true}}
// bank: {type:'air'|'plant'|'grind', hasTrick, distance, fiveTime, hold}. Called before p.lastBank is updated.
function checkChallenge(bank){const p=player,ch=challengeAt(p.challengeIndex);if(!ch.test(p,bank))return 0;p.score+=ch.reward;p.challengeIndex++;sfx('bonus');return ch.reward}
// Hall of fame: one device-wide list of the best 90-second runs, stored in localStorage.
// See docs/HALL_OF_FAME.md. Free ride never enters; skipping the name stores nothing.
const PREFS={CAMERA:'heusi-half-pipe-camera',ATMOSPHERE:'heusi-half-pipe-atmosphere',ATMOSPHERES:['sunset','night','day']};
const HALL={KEY:'heusi-half-pipe-hall-of-fame-v1',NAME_KEY:'heusi-half-pipe-player-name',CLIENT_KEY:'heusi-half-pipe-client-id',SIZE:10,MAX_NAME:20,api:(document.querySelector('meta[name="hall-of-fame-api"]')?.content||'').trim()};
let hallEntries=[],hallPending=null,hallResetArmed=0,hallRemote=false,hallRunToken=null,hallSubmitting=false,hallFetchImpl=null,hallTokenRequest=null,hallRunGeneration=0;
const storage={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v);return true}catch{return false}},remove(k){try{localStorage.removeItem(k)}catch{}}};
const uuid=()=>globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16)});
function clientId(){let id=storage.get(HALL.CLIENT_KEY);if(!id){id=uuid();storage.set(HALL.CLIENT_KEY,id)}return id}
function sanitizeName(raw){return String(raw??'').replace(/[^\p{L}\p{N} ._-]/gu,'').replace(/\s+/g,' ').trim().slice(0,HALL.MAX_NAME).trim()}
function hallSort(list){return list.sort((a,b)=>b.score-a.score||String(a.date).localeCompare(String(b.date)))}
function normalizeEntries(list){return hallSort(list.filter(e=>e&&typeof e.name==='string'&&Number.isFinite(e.score)&&e.score>0).map(e=>({...e,name:sanitizeName(e.name)||'LOCAL'}))).slice(0,HALL.SIZE)}
function hallLoad(){let data=null;try{data=JSON.parse(storage.get(HALL.KEY)||'null')}catch{}hallEntries=normalizeEntries(Array.isArray(data?.entries)?data.entries:[]);updateMenuBest();return hallEntries}
function hallSave(){return storage.set(HALL.KEY,JSON.stringify({v:1,entries:hallEntries}))}
function hallTop(){return hallEntries[0]?.score||0}
function hallRank(score){return 1+hallEntries.filter(e=>e.score>=score).length}
function hallQualifies(score){return score>0&&(hallEntries.length<HALL.SIZE||score>hallEntries[HALL.SIZE-1].score)}
function hallAdd(entry){hallEntries=hallSort([...hallEntries,entry]).slice(0,HALL.SIZE);const saved=hallSave();updateMenuBest();return{entries:hallEntries,saved,kept:hallEntries.includes(entry)}}
function hallClear(){hallEntries=[];storage.remove(HALL.KEY);updateMenuBest()}
// Online list: the same-origin API declared by <meta name="hall-of-fame-api"> (contract in
// docs/specs/2026-09-05-hall-of-fame-online.md). Any failure keeps the local list above.
async function hallRequest(path,init={}){if(!HALL.api)return{ok:false,status:0,data:null};const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),6000);try{const res=await (hallFetchImpl||fetch)(HALL.api+path,{...init,signal:ctrl.signal,headers:{'Content-Type':'application/json',...(init.headers||{})}});let data=null;try{data=await res.json()}catch{}return{ok:res.ok,status:res.status,data}}catch{return{ok:false,status:0,data:null}}finally{clearTimeout(timer)}}
function setHallRemote(on){hallRemote=on;$('hallSource').textContent=on?'Online · alle Spieler.':'Nur dieses Gerät.';$('hallReset').hidden=on;layoutHallBoard()}
function adoptHallEntries(list){hallEntries=normalizeEntries(list);storage.set(HALL.KEY,JSON.stringify({v:1,entries:hallEntries,remote:hallRemote}));updateMenuBest()}
async function hallSync(){if(!HALL.api)return false;const r=await hallRequest('',{method:'GET'});if(!r.ok||!Array.isArray(r.data?.entries)){setHallRemote(false);return false}setHallRemote(true);adoptHallEntries(r.data.entries);return true}
function requestRunToken(){const generation=++hallRunGeneration;hallRunToken=null;hallTokenRequest=null;if(!HALL.api||mode!=='session')return Promise.resolve(null);hallTokenRequest=hallRequest('/run',{method:'POST'}).then(r=>{if(generation!==hallRunGeneration)return null;hallRunToken=r.ok&&typeof r.data?.token==='string'?r.data.token:null;return hallRunToken});return hallTokenRequest}
function updateMenuBest(){$('menuBest').textContent=String(hallTop()).padStart(6,'0');renderHallList($('hallBoardList'),hallEntries,null,5);$('hallBoardEmpty').hidden=hallEntries.length>0;layoutHallBoard()}
function formatHallDate(iso){if(!iso)return'';const d=new Date(iso);if(Number.isNaN(d.getTime()))return'';return d.toDateString()===new Date().toDateString()?'Heute':d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'2-digit'})}
function renderHallList(ol,entries,highlightId=null,limit=HALL.SIZE){ol.textContent='';const rows=entries.slice(0,limit);const extra=highlightId&&!rows.some(e=>e.id===highlightId)?entries.find(e=>e.id===highlightId):null;if(extra)rows.push(extra);
 for(const e of rows){const li=document.createElement('li');const place=entries.indexOf(e)+1;li.classList.toggle('is-podium',place<=3);li.classList.toggle('is-winner',place===1);if(e.id===highlightId)li.classList.add('is-new');const rank=document.createElement('span');rank.className='rank';rank.textContent=String(entries.indexOf(e)+1);const name=document.createElement('span');name.className='name';name.textContent=e.name;if(place===1){const trophy=document.createElement('span');trophy.className='hall-trophy';trophy.setAttribute('role','img');trophy.setAttribute('aria-label','Erster Platz');trophy.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v6a5 5 0 0 1-10 0V3Zm0 2H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4M12 14v5m-4 2h8m-7-2h6"/></svg>';name.appendChild(trophy)}const meta=document.createElement('span');meta.className='meta';meta.textContent=[Number.isFinite(e.bestAir)?e.bestAir.toFixed(1)+' m Air':null,formatHallDate(e.date)].filter(Boolean).join(' · ');name.appendChild(meta);const score=document.createElement('span');score.className='score';score.textContent=e.score.toLocaleString('de-DE');li.append(rank,name,score);ol.appendChild(li)}}
function renderHallModal(){renderHallList($('hallList'),hallEntries);$('hallEmpty').hidden=hallEntries.length>0}
function prepareHallEntry(p,session){hallPending=null;const entry=$('hallEntry'),outcome=$('hallOutcome'),preview=$('hallPreview');entry.hidden=true;outcome.hidden=true;preview.hidden=true;outcome.dataset.state='';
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
  if(hallRemote||hallRunToken){if(!hallRunToken){showHallOutcome(hallSubmitError('token_invalid'),true);return false}
   const r=await hallRequest('',{method:'POST',body:JSON.stringify({token:hallRunToken,name,score:entry.score,bestAir:entry.bestAir,bestCombo:entry.bestCombo,landed:entry.landed,bails:entry.bails,challenges:entry.challenges,client:entry.client})});if(hallPending!==pending)return false;
   if(r.ok&&Array.isArray(r.data?.entries)){setHallRemote(true);adoptHallEntries(r.data.entries);completeHallEntry({...entry,id:r.data.id||entry.id},`Eingetragen als ${name} · Platz ${r.data.rank||hallRank(entry.score)}`,false);return true}
   showHallOutcome(hallSubmitError(r.data?.error),true);return false}
  const{saved}=hallAdd(entry);completeHallEntry(entry,saved?(HALL.api?'Nur lokal auf diesem Gerät gespeichert. Kein Online-Eintrag.':`Eingetragen als ${name} · Platz ${hallEntries.indexOf(entry)+1}`):'Konnte nicht speichern. Der Browser blockiert den Speicher.',!saved||!!HALL.api);return saved
 }finally{hallSubmitting=false;btn.disabled=false;btn.textContent='EINTRAGEN'}}
function skipHallEntry(){hallPending=null;hallRunGeneration++;hallRunToken=null;hallTokenRequest=null;$('hallEntry').hidden=true;$('againBtn').focus()}
function resetHallButton(){hallResetArmed=0;$('hallReset').textContent='Hall of Fame zurücksetzen'}
function finish(){if(state==='results')return;const p=player,session=mode==='session',isRecord=session&&p.score>hallTop();$('finalScore').textContent=p.score.toLocaleString();$('bestAir').textContent=p.bestAir.toFixed(1)+' m';$('bestCombo').textContent=p.bestCombo.toLocaleString();$('landedCount').textContent=p.landed;$('resultBadge').textContent=isRecord?'★ NEUER REKORD':session?'SESSION BEENDET':'FREI GEFAHREN';$('resultTitle').textContent=p.score>15000?'Das war deine Line.':p.score>5000?'Genau dafür sind wir hier.':'Ein letzter Run?';$('resultNote').textContent=`${Math.min(p.challengeIndex,challenges.length)} / ${challenges.length} Aufgaben${p.challengeIndex>challenges.length?` + ${p.challengeIndex-challenges.length} Bonus`:''} geschafft. ${p.bails} Bail${p.bails===1?'':'s'}. ${p.bails?'Flips früher starten, Grabs vor der Landung loslassen.':'Variiere deine Tricks für einen höheren Multiplikator.'}`;prepareHallEntry(p,session);setState('results');if(hallPending&&!matchMedia('(pointer:coarse)').matches)$('hallName').focus()}
// Lip tricks use fresh input edges and a finite contact state, separate from riding/flight.
const COPING={buffer:.22,plantMin:2.5,plantMax:6.2,grindMax:13.5,grindLaneMin:.45,plantHold:2.15,plantLimit:2.4,plantBase:950,plantPerSecond:300,exitRetention:{plant:.6,grind:.5},special:40,variety:1.25};
function lipWindow(){const p=player;if(p.air||p.bail||p.coping||p.u*p.s<=0)return false;return (L-Math.abs(p.s))/Math.max(.01,Math.abs(p.u))<=COPING.buffer}
function requestCoping(type,dir=0){const p=player;if(p.bail||p.air||p.coping)return;if(!lipWindow()){if(type==='plant')notice('NOCH NICHT','D erst kurz vor dem Coping drücken.',.8);return}p.copingRequest={type,dir,expires:clock+COPING.buffer};}
function captureCoping(){const p=player,r=p.copingRequest;p.copingRequest=null;if(!r||clock>r.expires||p.bail)return false;
 const speed=Math.abs(p.u),side=Math.sign(p.s),plant=r.type==='plant';
 if(plant&&(!down('KeyD')||speed<COPING.plantMin||speed>COPING.plantMax)){notice('HANDPLANT VERPASST','Mit mittlerem Tempo und späterem D-Timing versuchen.',1);return false}
 if(!plant&&(speed>COPING.grindMax||Math.abs(p.vz)<COPING.grindLaneMin||!down(r.dir<0?'ArrowUp':'ArrowDown'))){notice('GRIND VERPASST','Querfahrt aufbauen und kurz vor dem Coping erneut ↑ / ↓ antippen.',1);return false}
 p.s=side*L;p.x=side*7;p.y=H;p.air=false;p.flipTime=0;p.specialTime=0;
 p.coping={type:plant?'plant':'grind',side,age:0,entrySpeed:speed,vz:plant?0:Math.sign(p.vz)*Math.sqrt((p.vz*.88)**2+.32*speed**2),dir:r.dir,theta:-.18,omega:speed*.2,balance:0,balanceV:0,fiveO:false,fiveTime:0,distance:0};p.u=0;p.vz=p.coping.vz;
 notice(plant?'HANDPLANT':'50–50 GRIND',plant?'D halten. Im grünen Fenster loslassen.':'← / → balancieren · F: 5-0 · SPACE: rein',1.2);sfx('land');return true;
}
function plantReleaseReady(c){return c&&c.type==='plant'&&c.age>=.28&&c.age<=COPING.plantHold&&c.theta>=-.04&&c.theta<=.25}
function failCoping(reason){const p=player,c=p.coping;if(!c)return;p.s=c.side*(L-.008);p.x=c.side*7;p.y=H;p.u=-c.side*Math.sqrt(2*G*.08);p.vz=c.vz;p.coping=null;p.pendingContact=null;startKneeSlide(reason)}
function exitCoping(){const p=player,c=p.coping;if(!c)return;
 const plant=c.type==='plant';if(plant&&!plantReleaseReady(c)){failCoping(c.age<.28?'Handplant zu früh losgelassen.':'Handplant-Fenster verpasst.');return}
 if(!plant&&(c.age<.22||c.distance<.16)){failCoping('Grind zu kurz. Erst beide Achsen setzen.');return}
 if(plant){const angle=c.side*Math.PI+c.side*c.theta;p.poseExit={t:0,x:c.side*7+2*Math.sin(angle),y:H-2*Math.cos(angle),angle};}
 p.pendingContact={type:c.type,name:plant?'Handplant':c.fiveTime>.2?'50–50 + 5-0':'50–50 Grind',points:plant?Math.round(COPING.plantBase+COPING.plantPerSecond*Math.min(c.age,COPING.plantHold)):Math.round(350+c.distance*180+c.fiveTime*260),distance:c.distance,fiveTime:c.fiveTime,hold:c.age};
 // Drop back in with part of the entry speed so a coping trick continues the line instead of ending it.
 p.coping=null;p.s=c.side*(L-.008);p.u=-c.side*Math.max(Math.sqrt(2*G*.035+(plant?Math.pow(c.omega*.55,2):0)),COPING.exitRetention[c.type]*c.entrySpeed);p.vz=c.vz*.8;const q=ramp(p.s);p.x=q.x;p.y=q.y;p.air=false;p.spin=0;p.spinProgress=1;
 notice('ZURÜCK IN DIE RAMPE','Sauber einfahren, dann zählen die Punkte.',.9);
}
function bankContact(){const p=player,c=p.pendingContact;if(!c)return;p.pendingContact=null;p.combo=Math.min(8,p.combo+1);const repeat=p.stale[c.name]||0,variety=p.lastBank?.type==='air'?COPING.variety:1,points=Math.round(c.points*p.combo*Math.max(.35,Math.pow(.73,repeat))*variety);p.stale[c.name]=repeat+1;p.score+=points;p.bestCombo=Math.max(p.bestCombo,points);p.landed++;p.special=clamp(p.special+COPING.special,0,100);let sub='+'+points.toLocaleString('de-DE')+' sicher · ×'+p.combo+(variety>1?' · Abwechslung +25 %':'');const reward=checkChallenge(c);if(reward)sub+=` · Aufgabe +${reward}`;p.lastBank={type:c.type};notice(c.name,sub,2);sfx('bonus');if(p.ending)beginOutro()}
function stepCoping(dt){const p=player,c=p.coping;if(!c)return;c.age+=dt;
 if(c.type==='plant'){
  // Inverted pendulum with bounded rider shoulder torque; fatigue reduces support.
  const fatigue=clamp((c.age-1.4)/1,0,1);
  const support=clamp(22*(.08-c.theta)-5*c.omega,-5,5)*(1-.8*fatigue);
  c.omega+=(G/.95*Math.sin(c.theta)-.8*c.omega+support)*dt;c.theta+=c.omega*dt;
  if(c.age>COPING.plantLimit||Math.abs(c.theta)>.65){failCoping('Handplant überzogen. Im grünen Fenster D loslassen.');return}
 }else{
  const sign=Math.sign(c.vz),speed=Math.max(0,Math.abs(c.vz)-(c.fiveO?.10:.065)*G*dt);c.vz=sign*speed;p.vz=c.vz;p.z+=c.vz*dt;c.distance+=speed*dt;
  if(!c.crewHit&&Math.abs(p.z-p.spotLane)<CREW.grind){c.crewHit=true;p.score+=CREW.grindReward;hitCrewLine();notice('CREW-LINE IM GRIND','+'+CREW.grindReward.toLocaleString('de-DE')+' · durch den Ring gegrindet',1.4);sfx('bonus')}
  const input=(down('ArrowRight')?1:0)-(down('ArrowLeft')?1:0);
  c.balanceV+=((c.fiveO?13:8)*Math.sin(c.balance)+input*5.8-.9*c.balanceV+Math.sin(c.age*4)*.35)*dt;c.balance+=c.balanceV*dt;
  if(c.fiveO)c.fiveTime+=dt;
  if(Math.abs(c.balance)>(c.fiveO?.38:.55)){failCoping('Balance verloren. Mit ← / → gegenlenken.');return}
  if(Math.abs(p.z)>6.25||speed<.16||c.age>4){exitCoping();return}
 }
}
function copingHUD(){const p=player,c=p.coping,h=$('copingHint'),meter=$('balanceMeter');if(!h)return;h.hidden=state!=='playing'||p.bail>0||(!c&&!lipWindow());$('trickReadout').hidden=!!c||lipWindow();meter.hidden=!c||c.type!=='grind'||state!=='playing';
 if(c?.type==='plant'){h.dataset.state=c.age>1.7?'late':plantReleaseReady(c)?'ready':'active';h.textContent=plantReleaseReady(c)?(c.age>1.7?'ARM WIRD MÜDE · LOSLASSEN!':'STABIL · HALTEN ODER LOSLASSEN'):'HANDPLANT · HALTEN'}
 else if(c){h.dataset.state='active';h.textContent=(c.fiveO?'5-0 · EIN TRUCK':'50–50 · BEIDE ACHSEN')+' · ← / → BALANCE';meter.setAttribute('aria-valuenow',String(clamp(c.balance/(c.fiveO?.38:.55),-1,1)));$('balanceNeedle').style.left=(50+clamp(c.balance/(c.fiveO?.38:.55),-1,1)*46)+'%'}
 else if(lipWindow()){h.dataset.state='ready';h.textContent=matchMedia('(pointer:coarse),(max-width:700px)').matches?'JETZT PLANT · ODER ↑ / ↓ GRIND':'COPING-FENSTER · D Handplant · ↑ / ↓ Grind'}
 else{h.dataset.state='early';h.textContent='↑ ↓ SPUR · A FLIP · S GRAB · D HANDPLANT';}
}
function releaseControl(code){const p=player,c=p.coping;if(code==='KeyD'){p.copingRequest=null;if(c?.type==='plant')exitCoping()}if((code==='ArrowUp'||code==='ArrowDown')&&c?.type==='grind'&&code===(c.dir<0?'ArrowUp':'ArrowDown'))exitCoping()}
const plantPalm=box(.16,.09,.17,0x292e2d,0,2,0,body);plantPalm.visible=false;
function renderCoping(){const p=player,c=p.coping;plantPalm.visible=c?.type==='plant';board.position.y=0;if(!c){if(p.poseExit&&!p.bail){const e=p.poseExit,t=clamp(e.t/.24,0,1),a=t*t*(3-2*t),q=ramp(p.s);skater.position.set(lerp(e.x,p.x,a),lerp(e.y,p.y,a),p.z);skater.rotation.set(0,0,lerp(e.angle,Math.atan2(q.ty,q.tx),a));yaw.rotation.set(0,0,0);body.rotation.set(0,0,0);pose(.5,false);}return;}
 if(c.type==='plant'){
  const angle=c.side*Math.PI+c.side*c.theta,t=clamp(c.age/.18,0,1),a=t*t*(3-2*t);skater.position.set(lerp(c.side*7,c.side*7+2*Math.sin(angle),a),lerp(H,H-2*Math.cos(angle),a),p.z);skater.rotation.set(0,0,lerp(c.side*Math.PI/2,angle,a));yaw.rotation.set(0,0,0);body.rotation.set(0,0,0);board.rotation.set(0,0,0);pose(.6,true);plantPalm.position.set(0,2,0);
  bone(armLU,[-.23,1.15,0],[-.16,1.58,0]);bone(armLL,[-.16,1.58,0],[0,2,0]);
 }else{
  skater.position.set(c.side*7,H+.03,p.z);skater.rotation.set(0,0,c.balance*.35);yaw.rotation.set(0,-Math.sign(c.vz)*Math.PI/2,0);body.rotation.set(0,0,c.fiveO?.12:0);pose(.48,false);board.rotation.set(0,0,c.fiveO?.22:0);board.position.y=c.fiveO?.065:0;
 }
}
const CAMERA_NAMES=['SEITE','PARK','FOLLOW','VON OBEN','GEGENDECK'];
function setCamera(index){cameraSnap=true;cameraMode=((index%5)+5)%5;storage.set(PREFS.CAMERA,String(cameraMode));$('cameraBtn').textContent=(cameraMode+1)+' · '+CAMERA_NAMES[cameraMode];$('cameraBtn').title='Kamera 1–5 · K weiterschalten';}

function popRelease(){const p=player;if(!p.air&&p.bail<=0&&!p.coping){const q=ramp(p.s),out=p.u*p.s>0;if(out&&q.y>2.7){p.popWindow=.48;p.perfect=q.y>3.45;if(p.perfect){p.u+=Math.sign(p.u)*1.3;notice('LIP POP!','Perfektes Timing · mehr Airtime',.8);sfx('pop')}}}}
function beginAir(){const p=player;p.air=true;p.side=Math.sign(p.s);p.x=p.side*7;p.y=H;p.vy=Math.abs(p.u)+(p.popWindow>0?.65:0);p.takeoffV=p.vy;p.airTime=2*p.vy/G;p.flight=0;p.apex=0;p.spin=0;p.spinFrom=0;p.spinTo=0;p.spinTotal=0;p.spinProgress=1;p.spinCooldown=.06;p.flipTime=0;p.flipCount=0;p.grabTime=0;p.grabDone=false;p.specialTime=0;p.specialDone=false;p.tricks=[];p.base=100;p.popWindow=0;sfx('pop');if(p.outro)planOutroAir()}
function remainingAir(){const p=player;return Math.max(0,(p.vy+Math.sqrt(Math.max(0,p.vy*p.vy+2*G*(p.y-H))))/G)}
function doTrick(type,dir=1){const p=player;if(state!=='playing'||!p.air||p.bail>0||p.coping)return;if(type==='flip'&&p.flipTime<=0&&p.specialTime<=0){p.flipTime=p.flipDuration;sfx('trick')}if(type==='spin'&&p.spinProgress>=1&&p.specialTime<=0){p.spinFrom=p.spin;p.spinTo=p.spin+dir*Math.PI;p.spinProgress=0;p.spinSign=dir;p.spinCooldown=.1}if(type==='special'&&p.special>=100&&p.specialTime<=0&&!p.specialDone&&p.flipTime<=0){if(remainingAir()<1.1){notice('MEHR AIRTIME','Erst Tempo aufbauen, dann den McTwist starten',1);return}p.specialTime=1.0;p.special=0;p.specialDone=true;p.tricks.push('McTwist');p.base+=1500;sfx('bonus')}}
function hitCrewLine(){const p=player;p.spotHits++;p.special=clamp(p.special+12,0,100);p.spotLane=CREW.lanes[(p.spotHits-1)%CREW.lanes.length]}
// Session outro: once the clock stops and the rider is settled, the autopilot takes over for one
// non-scoring finale air, a powerslide on the flat and a bow while the score flashes; then results.
// Score, stats and hall of fame data are frozen when the outro begins.
const OUTRO={approachMax:4.5,rolloutMax:8,pose:2.6,slideIn:.25,pump:3,launchSpeed:8};
function beginOutro(){const p=player;if(p.outro||state==='results'||mode!=='session')return;p.outro={phase:'approach',t:0,trick:'',slide:0,pose:0,popped:false,sparked:false};p.copingRequest=null;autoKeys.clear();clearInput();notice('ZEIT IST UM','Finale: ein letzter Air für die Crew',2)}
function planOutroAir(){const p=player,o=p.outro,t=p.airTime;o.phase='air';o.spins=t>=1.9?3:t>=1.15?2:t>=.65?1:0;o.grab=t>=.8;o.flip=t>=1.05;o.flipped=false;o.twist=false}
function landOutro(){const p=player,o=p.outro;p.air=false;p.s=p.side*(L-.002);p.u=-p.side*Math.abs(p.vy)*.975;p.y=H;p.spin=p.spinTo;p.spinProgress=1;p.flipTime=0;p.specialTime=0;p.grabTime=0;const names=[...p.tricks];if(p.spinTotal)names.unshift(p.spinTotal+'°');if(!names.length)names.push('Frontside air');o.trick=names.join(' + ');o.phase='rollout';o.t=0;notice('FINALE · '+o.trick,'Zeit ist um · deine Punkte stehen',2.4);burst(0xa8d50d,18);sfx('land')}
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
 const p=player;if(p.bail>0)return;p.coping=null;p.copingRequest=null;p.pendingContact=null;p.poseExit=null;
 const side=Math.sign(p.s)||Math.sign(p.x)||1;
 const incoming=p.air?-side*Math.abs(p.vy):p.u;
 p.bail=1;p.bailAge=0;p.bailPhase='slide';p.bailRest=0;p.bailDirection=Math.sign(incoming)||-side;
 p.bailRecover=0;p.bails++;p.air=false;p.combo=0;p.lastBank=null;p.special=Math.max(0,p.special-30);
 p.s=clamp(p.s,-L,L);p.u=incoming*PAD.impactRetention;p.vz*=.6;
 const q=ramp(p.s);p.x=q.x;p.y=q.y;p.flipTime=0;p.specialTime=0;
 p.looseBoard={s:p.s,u:incoming*.93,z:clamp(p.z+.55,-6.6,6.6),vz:p.vz*.7,roll:0};
 notice('KNIESLIDE!',reason+' · Pads runter, ausrutschen lassen.',3);burst(0xff6a2b,12);sfx('bail');
}
function slideContact(o,dt,isBoard=false){
 const q=ramp(o.s),curved=Math.abs(o.s)>FLAT&&Math.abs(o.s)<L-VERT;
 const normal=Math.max(0,G*q.tx+(curved?o.u*o.u/R:0));
 const tangentGravity=-G*q.ty,flat=Math.abs(o.s)<=FLAT;
 // Bracing rises towards the flat; on flat the rider controls stopping distance
 // through pad/foot drag, bounded by the available friction force.
 let mu=isBoard?.075:PAD.mu+PAD.brace*clamp((H-q.y)/1.5,0,1);
 if(flat)mu=isBoard?.18:clamp(o.u*o.u/(2*Math.max(.12,Math.abs(o.s)))/G,PAD.flatMin,PAD.flatMax);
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
 if(p.looseBoard)slideContact(p.looseBoard,dt,true);
 if(p.bailPhase==='slide'){
  slideContact(p,dt);const q=ramp(p.s);p.x=q.x;p.y=q.y;
  // Follow direction while moving, without jitter at rest.
  if(Math.abs(p.u)>.3)p.bailDirection=Math.sign(p.u);
  if(Math.abs(p.s)<=FLAT&&Math.hypot(p.u,p.vz)<.12)p.bailRest+=dt;else p.bailRest=0;
  if(p.bailRest>.3){p.u=0;p.vz=0;p.bailPhase='recover';p.bailRecover=0;notice('WIEDER AUFSTEHEN','Board ran. Die nächste Line wartet.',1.2)}
 }else{
  p.bailRecover=Math.min(1,p.bailRecover+dt/PAD.recoverTime);
  if(p.bailRecover>=1){p.bail=0;p.bailPhase='';p.looseBoard=null;p.spin=0;p.spinProgress=1;p.y=ramp(p.s).y;if(p.ending)beginOutro()}
 }
}

function bail(reason){startKneeSlide(reason)}
function land(){const p=player;if(p.outro){landOutro();return}const spinning=p.spinProgress<1&&(!assist||p.spinProgress<.72);if(p.flipTime>.045)return bail('Das Board war noch im Flip. Starte früher.');if(p.specialTime>.045)return bail('McTwist nicht fertig. Du brauchst mehr Airtime.');if(spinning)return bail('Beende die Drehung vor der Landung.');if(down('KeyS'))return bail('Lass den Grab vor der Landung los.');if(Math.abs(p.z)>6.52)return bail('Bleib innerhalb der grünen Randstreifen.');
 p.air=false;p.s=p.side*(L-.002);p.u=-p.side*Math.abs(p.vy)*.975;p.y=H;p.spin=p.spinTo;p.spinProgress=1;p.flipTime=0;p.specialTime=0;p.landed++;p.bestAir=Math.max(p.bestAir,p.apex);const hasTrick=p.flipCount||p.grabDone||p.spinTotal||p.specialDone;if(hasTrick)p.combo=Math.min(8,p.combo+1);else p.combo=Math.max(0,p.combo-1);const combo=Math.max(1,p.combo);if(p.spinTotal)p.tricks.unshift(p.spinTotal+'°');if(!p.tricks.length)p.tricks.push('Frontside air');const name=p.tricks.join(' + ');const repeat=p.stale[name]||0;const fresh=Math.max(.35,Math.pow(.73,repeat));p.stale[name]=repeat+1;let points=Math.round((p.base+Math.floor(p.apex*85))*combo*fresh);p.score+=points;p.bestCombo=Math.max(p.bestCombo,points);p.special=clamp(p.special+(hasTrick?19:7)+p.apex*2,0,100);let sub=`+${points.toLocaleString()} sicher · ×${combo}${repeat?' · Wiederholung':''}`;const reward=checkChallenge({type:'air',hasTrick:!!hasTrick});if(reward)sub+=` · Aufgabe +${reward}`;p.lastBank={type:'air',hasTrick:!!hasTrick};if(hasTrick&&Math.abs(p.z-p.spotLane)<CREW.land){p.score+=CREW.landReward;hitCrewLine();sub+=' · Crew-Line +'+CREW.landReward;sfx('bonus')}notice(name,sub,2.4);burst(0xa8d50d,12);sfx('land');if(p.ending)beginOutro()}
function physics(dt){if(state!=='playing')return;const p=player;clock+=dt;if(toastTime>0)toastTime-=dt;if(mode==='session'){p.time=Math.max(0,p.time-dt);if(p.time===0){p.ending=true;if(!p.air&&p.bail<=0&&!p.coping&&!p.pendingContact)beginOutro()}}if(p.poseExit){p.poseExit.t+=dt;if(p.poseExit.t>=.24)p.poseExit=null}if(p.bail>0){stepKneeSlide(dt);return}if(p.coping){stepCoping(dt);return}if(p.outro&&!stepOutro(dt))return;
 p.popWindow=Math.max(0,p.popWindow-dt);const steer=(down('ArrowRight')?1:0)-(down('ArrowLeft')?1:0),lane=(down('ArrowDown')?1:0)-(down('ArrowUp')?1:0),pump=down('Space'),brake=down('ShiftLeft','ShiftRight');
 if(!p.air){const q=ramp(p.s),sign=Math.sign(p.u)||-Math.sign(p.s)||1;let force=-G*q.ty-.022*p.u;const normal=G*Math.max(.1,q.tx)+(Math.abs(p.s)>FLAT&&Math.abs(p.s)<L-VERT?p.u*p.u/R:0);force-=sign*.003*normal;const assistPump=p.outro?OUTRO.pump:1;if(pump&&q.y<3.25)force+=sign*2.4*(1-q.y/4.5)*assistPump;if(Math.abs(p.u)<1.4&&q.y<.05&&pump)force+=sign*2.5*assistPump;if(brake)force-=p.u*2.4;p.u=clamp(p.u+force*dt,-14.2,14.2);p.s+=p.u*dt;p.vz+=(lane*6-p.vz*2.1)*dt;p.z+=p.vz*dt;if(Math.abs(p.z)>6.5){p.z=clamp(p.z,-6.5,6.5);p.vz*=-.3;p.u*=.995}const q2=ramp(p.s);p.x=q2.x;p.y=q2.y;if(p.pendingContact&&q2.y<H-.45)bankContact();if(Math.abs(p.s)>=L){if(p.u*p.s>0&&Math.abs(p.u)>.35){p.s=Math.sign(p.s)*L;if(!captureCoping())beginAir()}else p.s=clamp(p.s,-L+.001,L-.001)}}else{
 p.flight+=dt;p.vy-=G*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vz*=Math.exp(-.1*dt);p.apex=Math.max(p.apex,p.y-H);p.bestAir=Math.max(p.bestAir,p.apex);p.spinCooldown-=dt;
 if(steer&&p.spinProgress>=1&&p.spinCooldown<=0)doTrick('spin',steer);
 if(p.spinProgress<1){p.spinProgress=Math.min(1,p.spinProgress+dt/.40);const t=p.spinProgress;p.spin=lerp(p.spinFrom,p.spinTo,t*t*(3-2*t));if(t>=1){p.spinTotal+=180;p.base+=180;p.spinCooldown=.04}}
 if(p.flipTime>0){p.flipTime=Math.max(0,p.flipTime-dt);if(p.flipTime===0){p.flipCount++;p.base+=300;const old=p.tricks.findIndex(x=>x.includes('Kickflip'));if(old>=0)p.tricks.splice(old,1);p.tricks.push(p.flipCount>1?`${p.flipCount}× Kickflip`:'Kickflip')}}
 if(down('KeyS')&&p.specialTime<=0){p.grabTime+=dt;if(p.grabTime>.18&&!p.grabDone){p.grabDone=true;p.tricks.push('Indy');p.base+=250;sfx('trick')}p.base+=dt*80}
 if(p.specialTime>0)p.specialTime=Math.max(0,p.specialTime-dt);
 if(p.flight>.04&&p.y<=H&&p.vy<0)land();
 }}
function updateHUD(){const p=player;$('score').textContent=String(p.score).padStart(6,'0');$('multiplier').textContent='×'+Math.max(1,p.combo);$('timer').textContent=mode==='free'?'∞':p.outro?'0:00':p.ending?'LETZTER':Math.floor(Math.ceil(p.time)/60)+':'+String(Math.ceil(p.time)%60).padStart(2,'0');$('timer').style.color=p.time<15&&mode==='session'?'var(--pink)':'var(--paper)';$('runType').textContent=mode==='free'?'FREI FAHREN':p.outro?'FINALE':p.ending?'JETZT LANDEN':'90-SEKUNDEN-RUN';$('speed').textContent=(Math.abs(p.air?p.vy:p.u)*3.6).toFixed(1);$('height').textContent=Math.max(0,p.y-H).toFixed(1);$('crewLine').textContent=`◎ Crew-Line ${p.spotHits+1} · im grünen Ring: Trick landen +${CREW.landReward} · durchgrinden +${CREW.grindReward}`;$('specialFill').style.width=p.special+'%';$('specialLabel').textContent=p.special>=100?'E : MCTWIST':'SPECIAL';$('pumpLabel').textContent=down('Space')?'PUMPEN…':'SPACE HALTEN';const ch=challengeAt(p.challengeIndex);$('challenge').textContent=`${ch.bonus?'★':'□'} ${ch.text} · +${ch.reward.toLocaleString('de-DE')}`;
 let hint='SPACE halten und durch die Transition pumpen';if(p.outro)hint=p.outro.phase==='pose'?'Gleich geht’s zur Hall of Fame.':'Zeit ist um · das Finale fährt von allein';else if(p.coping)hint=p.coping.type==='plant'?'D im grünen Fenster loslassen.':'← / → Balance · F 5-0 · SPACE zum Drop-in';else if(p.bail>0)hint=p.bailPhase==='recover'?'Board ran. Gleich geht’s weiter.':'Auf den Knieschonern ausrutschen lassen.';else if(p.air)hint=remainingAir()<.42?'Tricks loslassen. Bereit zum Landen.':'A Flip · S Grab halten · ← → Spin';else if(p.y>3.2&&p.u*p.s>0)hint='Jetzt SPACE loslassen: Lip-Pop!';else if(p.combo>1)hint=`×${p.combo} Kombo · bring Abwechslung rein`;$('coach').textContent=hint;
 $('landing').hidden=!p.air;if(p.air){const risky=p.flipTime>0||p.spinProgress<.8||p.specialTime>0||down('KeyS');$('landing').textContent=(risky?'◇ TRICK LÄUFT':'● BEREIT ZUM LANDEN')+' / '+remainingAir().toFixed(1)+' S';$('landing').style.color=risky?'var(--yellow)':'var(--cyan)';let names=[...p.tricks];if(p.spinTotal)names.unshift(p.spinTotal+'°');if(p.flipTime>0)names.push('Kickflip…');$('trickName').textContent=names.join(' + ')||'AB ÜBERS COPING';$('trickPoints').textContent=p.outro?'FINALE':Math.round(p.base+Math.floor(p.apex*85)).toLocaleString()+' × '+Math.max(1,Math.min(8,p.combo+1));$('trickSub').textContent=p.outro?'Zeit ist um · dieser Air zählt nicht mehr':'Sauber landen. Punkte sichern.'}else{$('trickName').textContent=toastTime>0?toastText:'';$('trickPoints').textContent='';$('trickSub').textContent=toastTime>0?toastSub:''}copingHUD();$('bailFlash').style.opacity=p.bail>0?Math.max(0,.45-p.bailAge*1.8):0;
 const o=p.outro,ov=$('outro');ov.hidden=!(o&&(o.phase==='pose'||o.phase==='done'));if(!ov.hidden){const t=reducedMotion?1:clamp(o.t/.9,0,1),e=1-Math.pow(1-t,3);$('outroScore').textContent=String(Math.round(p.score*e)).padStart(6,'0');$('outroSub').textContent=t<1?'':p.score>hallTop()?'★ NEUER REKORD':`${p.landed} Landungen · ${p.bestAir.toFixed(1)} m Air`;ov.classList.toggle('is-final',t>=1)}}
function takePhoto(){if(state==='playing')setState('paused');render(0);const source=$('world'),photo=document.createElement('canvas');photo.width=source.width;photo.height=source.height;const ctx=photo.getContext('2d');ctx.drawImage(source,0,0);const pad=photo.width*.035,bar=Math.max(60,photo.height*.11);ctx.fillStyle='#16181ae8';ctx.fillRect(0,photo.height-bar,photo.width,bar);ctx.fillStyle='#a8d50d';ctx.font=`${Math.max(21,photo.width*.027)}px Anton`;ctx.fillText('HEUSENSTAMM SESSION',pad,photo.height-bar*.42);ctx.textAlign='right';ctx.fillStyle='#f5f4f1';ctx.font=`${Math.max(13,photo.width*.015)}px Space Grotesk`;ctx.fillText(player.score.toLocaleString('de-DE')+' Punkte  /  '+player.bestAir.toFixed(1)+' m Air',photo.width-pad,photo.height-bar*.44);const a=document.createElement('a');a.download='heusenstamm-session.png';a.href=photo.toDataURL('image/png');a.click()}
// Both knee caps remain on the surface; bent shins trail uphill behind them.
const kneeSlider=new T.Group();kneeSlider.name='knee-pad-slider';scene.add(kneeSlider);
const kneeFrame=new T.Group();kneeSlider.add(kneeFrame);
const slideUpper=new T.Group();kneeFrame.add(slideUpper);
const slideHip=box(.38,.24,.45,0x303738,-.30,.57,0,slideUpper);
const slideTorso=box(.39,.48,.40,0xa8d50d,-.14,.88,0,slideUpper);slideTorso.rotation.z=-.22;
box(.13,.19,.014,0x16181a,.03,.04,.207,slideTorso);
box(.19,.12,.2,0xc38c77,-.025,1.17,0,slideUpper);
box(.29,.3,.29,0xc38c77,.015,1.34,0,slideUpper);
box(.32,.19,.34,0xff6a2b,.015,1.5,0,slideUpper);
box(.035,.06,.08,0x302c58,.172,1.37,.08,slideUpper);
box(.04,.07,.10,0xc38c77,.175,1.30,0,slideUpper);
const kneeCaps=[],slideLegs=[];
for(const z of [-.22,.22]){
 const upper=rod([-.3,.58,z*.7],[.03,.17,z],.09,0x303738,kneeFrame);
 const lower=rod([.03,.17,z],[-.43,.20,z],.08,0xc38c77,kneeFrame);
 const shoe=box(.3,.13,.22,0xf3e4c4,-.57,.24,z,kneeFrame);
 const strap=box(.23,.21,.24,0x252a2a,.055,.16,z,kneeFrame);
 const cap=box(.25,.10,.25,0xe5e4d5,.08,.065,z,kneeFrame);cap.name='knee-cap';kneeCaps.push(cap);slideLegs.push({upper,lower,shoe,strap,cap,z,upperLength:upper.geometry.parameters.height,lowerLength:lower.geometry.parameters.height});
 rod([-.08,1.04,z*1.1],[.26,.66,z*1.65],.07,0xa8d50d,slideUpper);
 rod([.26,.66,z*1.65],[.45,.36,z*1.85],.065,0xc38c77,slideUpper);
 box(.15,.11,.14,0x292e2d,.47,.32,z*1.85,slideUpper);
}
const escapedBoard=board.clone(true);escapedBoard.name='loose-skateboard';scene.add(escapedBoard);
function renderKneeSlide(){
 const p=player,active=p.bail>0;
 kneeSlider.visible=active;escapedBoard.visible=active;skater.visible=!active;
 if(!active)return;
 const q=ramp(p.s),angle=Math.atan2(q.ty,q.tx),dir=p.bailDirection||1;
 kneeSlider.position.set(q.x,q.y+.009,p.z);kneeSlider.rotation.set(0,0,angle);kneeFrame.rotation.y=dir<0?Math.PI:0;
 const recover=p.bailPhase==='recover'?p.bailRecover:0;
 // Controlled impact compression and subsequent get-up; presentation never moves physics.
 const impact=Math.exp(-p.bailAge*9)*Math.sin(p.bailAge*24)*.07;
 slideUpper.position.y=impact+recover*.3;
 const stretch=(m,a,b,original)=>{const av=new T.Vector3(...a),bv=new T.Vector3(...b),v=bv.clone().sub(av);m.position.copy(av.add(bv).multiplyScalar(.5));m.scale.y=v.length()/original;m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize())};
 for(const leg of slideLegs){const z=leg.z,kx=lerp(.03,-.10,recover),ky=lerp(.17,.55,recover),ax=lerp(-.43,-.12,recover),ay=lerp(.20,.15,recover);stretch(leg.upper,[-.3,.58+recover*.3+impact,z*.7],[kx,ky,z],leg.upperLength);stretch(leg.lower,[kx,ky,z],[ax,ay,z],leg.lowerLength);leg.shoe.position.set(lerp(-.57,-.12,recover),lerp(.24,.12,recover),z);leg.strap.position.set(kx+.025,ky-.01,z);leg.cap.position.set(kx+.05,ky-.115*(1-recover),z);leg.cap.rotation.z=recover*Math.PI/2;}

 slideUpper.rotation.z=-.07*Math.min(1,Math.abs(p.u)/8)*(1-recover);
 const b=p.looseBoard;if(b){const qb=ramp(b.s),t=clamp((recover-.25)/.75,0,1),smooth=t*t*(3-2*t);escapedBoard.position.set(lerp(qb.x,q.x,smooth),lerp(qb.y,q.y,smooth)+.04,lerp(b.z,p.z,smooth));escapedBoard.rotation.set(0,0,Math.atan2(qb.ty,qb.tx)*(1-smooth));}
}

const camTarget=new T.Vector3(),lookTarget=new T.Vector3(),smoothLook=new T.Vector3(-3,2,0);let sceneTime=0;
function render(dt){sceneTime+=dt;const p=player,atMenu=state==='menu';spotMarker.visible=!atMenu;spotMarker.position.z=p.spotLane;spotMaterial.opacity=.48+Math.sin(sceneTime*4)*.18;let q;
 if(atMenu){const s=reducedMotion?5:Math.sin(sceneTime*.58)*L*.92;q=ramp(s);skater.position.set(q.x,q.y,1);skater.rotation.set(0,0,Math.atan2(q.ty,q.tx));yaw.rotation.set(0,0,0);board.rotation.set(0,0,0);body.rotation.set(0,0,0);pose(.35,false)}else{
 q=ramp(p.s);skater.position.set(p.x,p.y,p.z);if(p.air){const t=clamp(p.flight/p.airTime,0,1);skater.rotation.set(0,0,p.side*Math.PI/2*(1-Math.sin(Math.PI*t)));yaw.rotation.set(0,p.spin+Math.PI*(t*t*(3-2*t)),0);const flip=p.flipTime>0?1-p.flipTime/p.flipDuration:0;board.rotation.set(flip*TAU,0,0);if(p.specialTime>0){const st=1-p.specialTime;body.rotation.z=-TAU*st;body.rotation.y=Math.PI*3*st;board.rotation.z=-TAU*st;board.rotation.y=Math.PI*3*st}else{body.rotation.set(0,0,0);board.rotation.z=0;board.rotation.y=0}pose(down('KeyS')?.95:.42,down('KeyS'))}else{const o=p.outro,slide=o?o.slide:0,cheer=o?o.pose:0;skater.rotation.set(0,0,Math.atan2(q.ty,q.tx));yaw.rotation.set(0,p.vz*.08+slide*(Math.PI/2-.25)*(p.u<0?-1:1),0);body.rotation.set(0,0,-slide*.22);board.rotation.set(0,0,0);pose(cheer>0?lerp(.18,.06+Math.max(0,Math.sin(sceneTime*7))*.06,cheer):down('Space')?.9:.18+slide*.4,false,cheer)}}
 renderKneeSlide();renderCoping();
 const sp=skater.position;landingShadow.position.set(sp.x,Math.min(sp.y,.02)+.005,sp.z);landingShadow.visible=Math.abs(sp.x)<3.1;landingShadow.scale.setScalar(1+Math.max(0,sp.y)*.08);
 const narrow=$('stage').clientWidth/$('stage').clientHeight<1.2,zoom=narrow?clamp((cameraMode===0?.92:1.05)/($('stage').clientWidth/$('stage').clientHeight),1.15,2.15):1;const targetX=atMenu?-5:p.x*.10,targetY=atMenu?2.1:2.1+Math.max(0,p.y-H)*.12;
 if(cameraMode===0)camTarget.set(0,9*zoom,30*zoom);
 else if(cameraMode===1)camTarget.set(targetX+21*zoom,15*zoom,28*zoom);
 else if(cameraMode===2)camTarget.set(p.x*.48+12,9.5+Math.max(0,p.y-H)*.35,17*zoom);
 else if(cameraMode===3)camTarget.set(0,38*zoom,.35);
 else camTarget.set(-21*zoom,12*zoom,-24*zoom);

 scene.fog.near=60*zoom;scene.fog.far=115*zoom;const camDt=cameraSnap?10:dt;camera.position.lerp(camTarget,1-Math.exp(-camDt*2.3));lookTarget.set(cameraMode===0||cameraMode===3?0:targetX,cameraMode===3?0:targetY,0);smoothLook.lerp(lookTarget,1-Math.exp(-camDt*2.8));camera.lookAt(smoothLook);cameraSnap=false;
 if(!reducedMotion)locals.forEach((m,i)=>{m.rotation.z=Math.sin(sceneTime*3+i)*.02;m.position.y=-.15+(p.air?Math.max(0,Math.sin(sceneTime*6+i))*.12:0)});
 if(state==='playing'||atMenu){for(let i=particles.length-1;i>=0;i--){const o=particles[i];o.life-=dt;o.v.y-=G*dt;o.m.position.addScaledVector(o.v,dt);o.m.rotation.x+=dt*4;if(o.life<=0){scene.remove(o.m);o.m.geometry.dispose();particles.splice(i,1)}}}
 if(audio){audio.rollGain.gain.setTargetAtTime(state==='playing'&&!p.air&&p.bail<=0?Math.min(.05,Math.abs(p.u)*.003):0,audio.ctx.currentTime,.04);audio.rollFilter.frequency.value=250+Math.abs(p.u)*45}
 renderer.render(scene,camera);
}
function resize(){const el=$('stage'),w=el.clientWidth,h=el.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();const scale=pixel?Math.min(.75,1100/w):Math.min(devicePixelRatio,1.5);renderer.setSize(Math.round(w*scale),Math.round(h*scale),false);$('scanlines').hidden=!pixel;renderer.domElement.style.imageRendering=pixel?'pixelated':'auto';layoutHallBoard()}
// The menu board must not cover Georgeo's speech bubble or the shop controls; both move with the art, so measure.
function layoutHallBoard(){const board=$('hallBoard'),bubble=document.querySelector('.giorgio-bubble'),controls=document.querySelector('.shop-controls');if(state!=='menu'||$('menu').hidden||!matchMedia('(min-width:701px) and (min-height:600px)').matches){board.classList.remove('is-visible');return}
 const menu=$('menu').getBoundingClientRect(),b=bubble.getBoundingClientRect(),avail=b.left-(menu.left+menu.width*.045)-28;board.classList.remove('is-compact');board.style.top='';
 // Beside the bubble when the left column is wide enough, otherwise below it; never over the controls.
 if(avail>=280)board.style.width=Math.min(avail,380)+"px";else{board.style.width=Math.min(menu.width*.3,380)+"px";board.style.top=(b.bottom-menu.top+16)+'px'}
 board.classList.add('is-visible');
 const limit=controls.getBoundingClientRect().top-10;if(board.getBoundingClientRect().bottom>limit){board.classList.add('is-compact');if(board.getBoundingClientRect().bottom>limit)board.classList.remove('is-visible')}
 $('hallBoardEyebrow').textContent=(board.classList.contains('is-compact')?'TOP 3':'TOP 5')+(hallRemote?' · ONLINE':'')}
function frame(now){requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.08);last=now;if(state==='playing'){acc+=dt;while(acc>=DT&&state==='playing'){physics(DT);acc-=DT}updateHUD()}render(state==='paused'?0:dt)}
let panelOpener=null;
function openPanel(id){panelOpener=document.activeElement;returnPanel=state;if(state==='playing'){setState('paused');returnPanel='paused'}if(id==='settings')resetHallButton();$(id).hidden=false;$(id).tabIndex=-1;$(id).focus({preventScroll:true});$(id).scrollTop=0}
function closePanel(id){$(id).hidden=true;const opener=panelOpener;panelOpener=null;if(opener instanceof HTMLElement&&opener!==document.body&&opener.isConnected&&!opener.closest('[hidden]')){opener.focus();return}if(returnPanel==='paused')$('resumeBtn').focus();else $(id==='help'?'howBtn':id==='reference'?'referenceBtn':id==='hallOfFame'?(state==='results'?'resultsHallBtn':$('hallBoardBtn').offsetParent?'hallBoardBtn':'hallBtn'):'settingsBtn').focus()}
function pause(){if(!$('hallOfFame').hidden){closePanel('hallOfFame');return}if(!$('reference').hidden){closePanel('reference');return}if(!$('help').hidden){closePanel('help');return}if(!$('settings').hidden){closePanel('settings');return}if(state==='playing')setState('paused');else if(state==='paused')setState('playing')}
function keyPress(code){if(state!=='playing'||player.outro)return;const p=player;
 if(code==='KeyA')doTrick('flip');
 if(code==='KeyE')doTrick('special');
 if(code==='KeyD')requestCoping('plant');
 if(code==='ArrowUp'||code==='ArrowDown')requestCoping('grind',code==='ArrowUp'?-1:1);
 if(code==='KeyF'&&p.coping?.type==='grind'){p.coping.fiveO=!p.coping.fiveO;p.coping.balanceV+=.16*Math.sign(p.coping.vz);}
 if(code==='Space'&&p.coping?.type==='grind')exitCoping();
}
const gameCodes=['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyA','KeyS','KeyD','KeyF','KeyE'];
addEventListener('keydown',e=>{const panel=['hallOfFame','reference','help','settings','paused','results'].map($).find(el=>!el.hidden);if(panel&&e.code==='Tab'){const stops=[...panel.querySelectorAll('button,input,select')].filter(el=>!el.hidden&&!el.disabled);const i=stops.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();stops.at(-1)?.focus()}else if(!e.shiftKey&&(i===stops.length-1||i===-1)){e.preventDefault();stops[0]?.focus()}return}if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;if(state==='playing'&&gameCodes.includes(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();pause();return}if(/^Digit[1-5]$/.test(e.code)){setCamera(Number(e.code.slice(-1))-1);return}if(e.code==='KeyK'){setCamera(cameraMode+1);return}if(e.code==='KeyB'){toggleSound();return}if(state!=='playing')return;keys.add(e.code);keyPress(e.code)});
addEventListener('keyup',e=>{const held=down('Space');keys.delete(e.code);if(state==='playing')releaseControl(e.code);if(state==='playing'&&['Space'].includes(e.code)&&held&&!down('Space'))popRelease()});
document.querySelectorAll('#touch button').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();if(state!=='playing')return;b.setPointerCapture(e.pointerId);touchKeys.set(e.pointerId,b.dataset.key);b.classList.add('pressed');keyPress(b.dataset.key)});const release=e=>{const was=touchKeys.has(e.pointerId);touchKeys.delete(e.pointerId);b.classList.remove('pressed');if(was)releaseControl(b.dataset.key);if(was&&e.type==='pointerup'&&b.dataset.key==='Space'&&state==='playing'&&!player.outro)popRelease()};b.addEventListener('pointerup',release);b.addEventListener('pointercancel',release);b.addEventListener('lostpointercapture',release)});
$('referenceBtn').onclick=()=>openPanel('reference');$('closeReference').onclick=()=>closePanel('reference');$('photoBtn').onclick=takePhoto;$('atmosphereBtn').onclick=()=>setAtmosphere({sunset:'night',night:'day',day:'sunset'}[atmosphere]);document.querySelectorAll('[data-atmosphere]').forEach(b=>b.onclick=()=>setAtmosphere(b.dataset.atmosphere));
$('startBtn').onclick=start;$('againBtn').onclick=start;$('pauseBtn').onclick=pause;$('resumeBtn').onclick=pause;$('quitBtn').onclick=finish;$('menuBtn').onclick=()=>{initial();setState('menu')};$('headerHelp').onclick=()=>openPanel('help');$('howBtn').onclick=()=>openPanel('help');$('pauseHelp').onclick=()=>openPanel('help');$('settingsBtn').onclick=()=>openPanel('settings');$('pauseSettings').onclick=()=>openPanel('settings');$('closeHelp').onclick=()=>closePanel('help');$('closeSettings').onclick=()=>closePanel('settings');$('cameraBtn').onclick=()=>setCamera(cameraMode+1);
const openHall=()=>{renderHallModal();openPanel('hallOfFame')};$('hallBtn').onclick=openHall;$('hallBoardBtn').onclick=openHall;$('resultsHallBtn').onclick=openHall;$('closeHall').onclick=()=>closePanel('hallOfFame');
$('hallForm').onsubmit=e=>{e.preventDefault();submitHallEntry()};$('hallSkip').onclick=skipHallEntry;
$('hallReset').onclick=()=>{const now=performance.now();if(hallResetArmed&&now-hallResetArmed<4000){hallClear();hallResetArmed=0;$('hallReset').textContent='Hall of Fame gelöscht'}else{hallResetArmed=now;$('hallReset').textContent='Wirklich löschen? Nochmal klicken';setTimeout(()=>{if(hallResetArmed&&performance.now()-hallResetArmed>=4000)resetHallButton()},4100)}};
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(o=>o.setAttribute('aria-pressed',String(o===b)));$('modeNote').textContent=mode==='free'?'Ohne Uhr. Einfach deine Line.':'90 Sekunden. Mach sie zu deinen.'});
function toggleSound(){if(!audio||(!muted&&audio.ctx.state!=='running')){preview=state!=='playing';muted=false;unlockAudio()}else{muted=!muted;if(!muted){if(state==='menu')preview=true;unlockAudio()}}updateAudio()}$('soundButton').onclick=toggleSound;$('previewBtn').onclick=()=>{const wasPreview=preview&&audio?.ctx.state==='running';unlockAudio();muted=false;preview=!wasPreview;$('previewBtn').textContent=preview?'VORSCHAU STOPPEN ■':'TRACK ANHÖREN ♪';updateAudio()};$('musicVol').oninput=e=>{musicVolume=Number(e.target.value)/100;updateAudio()};$('fxVol').oninput=e=>{fxVolume=Number(e.target.value)/100;updateAudio()};$('trackSelect').onchange=e=>selectTrack(Number(e.target.value));$('pixelMode').onchange=e=>{pixel=e.target.checked;resize()};$('assistMode').onchange=e=>assist=e.target.checked;
// Attempt shop autoplay on load; retry with a gesture if browser policy suspended it.
function wakeShopAudio(e){if(state!=='menu'||audio?.ctx.state==='running'||muted||!preview)return;if(e?.target?.closest?.('#soundButton,#previewBtn,#startBtn')||e?.code==='KeyB')return;unlockAudio();}
function syncAudioVisibility(){if(!document.hidden&&state==='menu'&&preview&&!muted&&!audio)unlockAudio();if(document.hidden&&state==='playing')setState('paused');if(audio){if(document.hidden)audio.ctx.suspend().catch(()=>{});else if(!muted&&(state==='playing'||preview))audio.ctx.resume().then(updateAudio).catch(()=>{});}updateAudio();}
document.addEventListener('pointerdown',wakeShopAudio,{capture:true,passive:true});
document.addEventListener('keydown',wakeShopAudio,{capture:true});
addEventListener('blur',()=>{if(state==='playing')setState('paused');else clearInput()});document.addEventListener('visibilitychange',syncAudioVisibility);addEventListener('resize',resize);
$('world').addEventListener('webglcontextlost',e=>{e.preventDefault();setState('paused');$('paused').querySelector('h2').textContent='Grafik unterbrochen.';$('paused').querySelectorAll('p')[1].textContent='Lade die Seite neu, um weiterzufahren.';$('resumeBtn').textContent='SPIEL NEU LADEN';$('resumeBtn').onclick=()=>location.reload()});
setCamera(Number(storage.get(PREFS.CAMERA))||0);setAtmosphere(storage.get(PREFS.ATMOSPHERE));hallLoad();resize();render(1);ready=true;$('startBtn').disabled=false;$('startBtn').firstElementChild.textContent='SESSION STARTEN';if(!document.hidden)unlockAudio();requestAnimationFrame(frame);hallSync();
// Opt-in deterministic harness, unavailable in normal play.
if(new URLSearchParams(location.search).has('test'))window.__skate={tracks,scoreGrungeStep,hallOfFame:{HALL,load:hallLoad,save:hallSave,top:hallTop,rank:hallRank,qualifies:hallQualifies,add:hallAdd,clear:hallClear,sanitizeName,submit:submitHallEntry,skip:skipHallEntry,sync:hallSync,requestRunToken,setFetch(fn){hallFetchImpl=fn},setApi(url){HALL.api=url},get entries(){return hallEntries},get pending(){return hallPending},get remote(){return hallRemote},get token(){return hallRunToken}},syncAudioVisibility,get musicState(){return{track,preview,muted}},setAtmosphere,takePhoto,player,keys,ramp,physics,initial,start,setState,doTrick,popRelease,land,bail,finish,remainingAir,get state(){return state},get audio(){return audio},get constants(){return{G,R,FLAT,VERT,H,L,DT}},setMode(v){mode=v},get renderer(){return renderer},render,stepKneeSlide,slideContact,keyPress,releaseControl,requestCoping,captureCoping,stepCoping,exitCoping,plantReleaseReady,setCamera,get cameraMode(){return cameraMode},get atmosphere(){return atmosphere},PREFS,CREW,OUTRO,COPING,challenges,challengeAt,checkChallenge,bankContact,beginOutro,stepOutro,get shirtPrint(){return shirtPrint},get torso(){return torso},get kneeSlider(){return kneeSlider},get fieldGoals(){return fieldGoals},get sportsField(){return sportsField},get scene(){return scene},get camera(){return camera}};
} catch(error){console.error(error);$('startBtn').hidden=true;$('loadError').hidden=false;$('loadError').textContent='Die Rampe konnte nicht starten. Aktiviere WebGL und lade die Seite neu. '+error.message;}

})();
