(function(root){
'use strict';
const RS2=root.RS2=root.RS2||{};
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const TEST=new URLSearchParams(location.search).get('test')==='1';
const KEY='heusi-rollerskate-2:v1';
const num=v=>Number.isFinite(+v)?+v:0;
const metres=v=>num(v).toFixed(1)+' m';
const points=v=>Math.round(num(v)).toLocaleString('en-US');
const multText=v=>'x'+(num(v)||1);

const MODES={
  ruhm:{name:'75 Seconds of Fame',note:'75 seconds. Every metre counts.'},
  hoehe:{name:'Height Hunt',note:'Three bails. One goal: higher.'},
  frei:{name:'Free Skate',note:'No clock. Just your line.'},
};
const MEDALS=['bronze','silber','gold'],MEDAL_NAMES={bronze:'Bronze',silber:'Silver',gold:'Gold'};

/* ---------- Module guards: a missing module or method is logged once, the page keeps working ---------- */
const warned=new Set();
function warnOnce(key,error){if(warned.has(key))return;warned.add(key);console.warn('[rs2] '+key,error||'');}
function call(target,label,method,...args){
  if(!target||typeof target[method]!=='function'){warnOnce(label+'.'+method+' is missing');return undefined;}
  try{return target[method](...args);}catch(error){warnOnce(label+'.'+method+' threw',error);return undefined;}
}

/* ---------- Persistence ---------- */
const save={score:{ruhm:0,hoehe:0,frei:0},height:0,line:0,tier:0,runs:0,medals:{bronze:0,silber:0,gold:0},music:.45,fx:.7,muted:false,assist:true,character:'male',mode:'ruhm',taught:{},shown:{},tricks:[]};
try{
  const raw=JSON.parse(localStorage.getItem(KEY)||'{}');
  for(const m in save.score)save.score[m]=Math.max(0,num(raw.score&&raw.score[m]));
  for(const m of MEDALS)save.medals[m]=Math.max(0,num(raw.medals&&raw.medals[m]));
  save.height=Math.max(0,num(raw.height));save.line=Math.max(0,num(raw.line));
  for(const k of ['music','fx'])if(Number.isFinite(raw[k]))save[k]=clamp(raw[k],0,1);
  for(const k of ['muted','assist'])if(typeof raw[k]==='boolean')save[k]=raw[k];
  save.runs=Math.max(0,Math.floor(num(raw.runs)));
  if(Array.isArray(raw.tricks))save.tricks=[...new Set(raw.tricks.filter(id=>typeof id==='string'))];
  save.tier=clamp(Math.floor(num(raw.tier)),0,3);
  for(const k of ['taught','shown'])for(const id in raw[k]||{})save[k][id]=Math.max(0,num(raw[k][id]));
  if(raw.character==='female')save.character='female';
  if(MODES[raw.mode])save.mode=raw.mode;
}catch(error){/* blocked or broken storage: play without it */}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(save));}catch(error){/* private mode */}}

/* ---------- State ---------- */
let sim=null,render=null,audio=null;
let ui='boot',mode=save.mode,returnPanel=null,opener=null;
let runAssist=true,hitstop=0,last=0,shownScore=0,scoreGoal=0,scoreRate=0,resultTimer=0,photoWanted=false,soundUnlocked=false,resultCount=null,resultsAt=0;
const coarse=matchMedia('(pointer:coarse)').matches;
let touchUser=coarse||new URLSearchParams(location.search).has('touch');
document.body.classList.toggle('touch',touchUser);

/* ---------- Input ---------- */
const NAMES=['crouch','left','right','up','down','grab','grind','plant','brake'];
const KEYS={Space:'crouch',ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',KeyG:'grab',KeyS:'grab',KeyF:'grind',KeyX:'grind',KeyD:'plant',ShiftLeft:'brake',ShiftRight:'brake'};
const heldKeys=new Set(),tapped=new Map(),touches=new Map(),forced={},input={};
for(const n of NAMES){forced[n]=false;input[n]=false;}
function readInput(){
  for(const n of NAMES)input[n]=!!forced[n];
  for(const code of heldKeys)input[KEYS[code]]=true;
  for(const t of touches.values())input[t.name]=true;
  for(const n of tapped.keys())input[n]=true; // a tap shorter than one frame still counts
  return input;
}
// A tap stays down until the sim has been fed one whole tick: at 120 Hz and in slow motion a frame can hold none.
const TICK=1/120;
function tap(name){tapped.set(name,TICK);}
function stepSim(time){
  while(time>1e-6&&sim.state.phase!=='done'){
    const part=Math.min(time,.05);time-=part; // the sim caps a single step
    call(sim,'Sim','step',part,readInput());
    for(const [n,left] of tapped)if(left-part<=1e-9)tapped.delete(n);else tapped.set(n,left-part);
  }
  for(const ev of call(sim,'Sim','drainEvents')||[])dispatch(ev);
}
function clearInput(){heldKeys.clear();touches.clear();tapped.clear();paintPads();}
const padButtons=[...document.querySelectorAll('#pads [data-in]')];
function paintPads(){const on=new Set([...touches.values()].map(t=>t.name));for(const b of padButtons)b.classList.toggle('on',on.has(b.dataset.in));}
for(const b of padButtons){
  b.addEventListener('pointerdown',e=>{
    e.preventDefault();unlock();
    try{b.setPointerCapture(e.pointerId);}catch(error){/* synthetic pointer */}
    touches.set(e.pointerId,{name:b.dataset.in,dirs:!!b.closest('.pad-dirs')});tap(b.dataset.in);paintPads();
  });
  b.addEventListener('pointermove',e=>{ // the thumb may slide between the direction keys
    const t=touches.get(e.pointerId);if(!t||!t.dirs)return;
    const hit=document.elementFromPoint(e.clientX,e.clientY),over=hit&&hit.closest('.pad-dirs [data-in]');
    if(over&&over.dataset.in!==t.name){t.name=over.dataset.in;paintPads();}
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,e=>{if(touches.delete(e.pointerId))paintPads();});
}
$('pads').addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!touchUser){touchUser=true;document.body.classList.add('touch');resize();}},{passive:true});

/* ---------- Sound ---------- */
function applySound(){
  call(audio,'Audio','setVolumes',{music:save.music,fx:save.fx});
  call(audio,'Audio','setMuted',TEST||save.muted||document.hidden);
  const on=soundUnlocked&&!save.muted;
  document.body.classList.toggle('sound-on',on);
  $('muteBtn').setAttribute('aria-pressed',String(save.muted));$('muteLabel').textContent=save.muted?'Sound off':'Sound on';
  $('soundButton').setAttribute('aria-label',on?'Turn sound off':'Turn sound on');
  $('soundState').textContent=on?'Playing · tap to mute':save.muted?'Sound is off · tap to turn on':'Tap once for music in the skate shop';
}
function unlock(){call(audio,'Audio','unlock');if(!soundUnlocked){soundUnlocked=true;applySound();}}
function menuMusic(){call(audio,'Audio','music','menu');}
function toggleMute(){
  if(!soundUnlocked){save.muted=false;unlock();if(ui==='menu')menuMusic();}
  else save.muted=!save.muted;
  applySound();persist();
}
function click(kind){if(soundUnlocked)call(audio,'Audio','ui',kind||'click');}

/* ---------- Screens ---------- */
function setUi(next){
  ui=next;clearInput();
  $('menu').hidden=next!=='menu';$('paused').hidden=next!=='paused';$('results').hidden=next!=='results';
  $('ghud').hidden=next!=='playing'&&next!=='paused';$('pauseBtn').hidden=next!=='playing';$('headerHelp').hidden=next!=='menu';
  document.body.classList.toggle('playing',next!=='menu');document.body.classList.toggle('running',next==='playing');
  if(next==='menu'){renderBests();layoutBoard();}
  if(next==='paused')$('resumeBtn').focus();
  if(next==='results'){resultsAt=performance.now();$('results').scrollTop=0;$('results').focus({preventScroll:true});}
  resize();
}
function openPanel(id){opener=document.activeElement;if(ui==='playing')setUi('paused');returnPanel=id;const el=$(id);el.hidden=false;el.tabIndex=-1;el.scrollTop=0;el.focus({preventScroll:true});click();}
function closePanel(){
  if(!returnPanel)return false;$(returnPanel).hidden=true;returnPanel=null;
  if(opener&&opener.isConnected&&opener!==document.body&&!opener.closest('[hidden]'))opener.focus();else if(ui==='paused')$('resumeBtn').focus();
  opener=null;return true;
}
function togglePause(){if(closePanel())return;if(ui==='playing'){setUi('paused');}else if(ui==='paused'){setUi('playing');last=performance.now();}}

function selectMode(value){
  mode=MODES[value]?value:'ruhm';save.mode=mode;
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  $('modeNote').textContent=MODES[mode].note;
}
function selectCharacter(value){
  save.character=value;
  document.querySelectorAll('[data-character]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.character===value)));
  if(render)call(render,'Render','setCharacter',value);
}
function makeSim(){
  if(!RS2.Sim||typeof RS2.Sim.create!=='function'){warnOnce('Sim.create is missing');return null;}
  try{return RS2.Sim.create({mode,best:{height:save.height,score:save.score[mode]},assist:save.assist});}catch(error){warnOnce('Sim.create threw',error);return null;}
}
function start(value){
  if(value)selectMode(value);
  returnPanel=null;for(const id of ['help','settings','reference','bests','book'])$(id).hidden=true;
  unlock();
  const next=makeSim();
  if(!next){$('loadError').hidden=false;$('loadError').textContent='The ramp is not ready yet. Reload the page.';return false;}
  sim=next;hitstop=0;shownScore=scoreGoal=0;resultTimer=0;resultCount=null;
  runAssist=save.assist;resetHud();
  if(document.activeElement&&document.activeElement!==document.body)document.activeElement.blur();
  setUi('playing');last=performance.now();
  call(render,'Render','reset',sim.state);
  call(audio,'Audio','ui','start');call(audio,'Audio','music','run');
  persist();return true;
}
function toMenu(){endSlowmo();hitstop=0;resultCount=null;setUi('menu');call(audio,'Audio','update',null,0);if(soundUnlocked)menuMusic();$('startBtn').focus({preventScroll:true});}
function quitRun(){
  if(sim&&mode==='frei'&&sim.state.phase!=='ready'&&typeof sim.finish==='function'){
    call(sim,'Sim','finish');call(sim,'Sim','step',1/60,readInput());
    for(const ev of call(sim,'Sim','drainEvents')||[])dispatch(ev);
    if(sim.state.result){showResults(sim.state.result);return;}
  }
  toMenu();
}

/* ---------- Line card: three goals per tier, all within one run ---------- */
const TIERS=[
  {name:'Rookie',goals:[['Air 1 m',f=>f.air>=1],['Land a 180',f=>f.spin>=180],['4 clean landings in a row',f=>f.clean>=4]]},
  {name:'Pro',goals:[['Air 2 m',f=>f.air>=2],['Land a 540',f=>f.spin>=540],['8 clean landings in a row',f=>f.clean>=8]]},
  {name:'Legend',goals:[['Air 3 m',f=>f.air>=3],['Flip + spin in one air',f=>f.combo],['Grind 2 m',f=>f.grind>=2]]},
];
let card=null,popTimer=0;
function resetCard(){
  card={tier:Math.min(save.tier,TIERS.length-1),done:[false,false,false],cleared:false,streak:0,facts:{air:0,spin:0,clean:0,combo:false,grind:0}};
  clearTimeout(popTimer);$('lcPop').hidden=true;$('lineCard').className='badge';
  $('lcTier').textContent='LINE CARD · '+TIERS[card.tier].name.toUpperCase();fillGoals('lcGoals');
}
function fillGoals(id){$(id).replaceChildren(...TIERS[card.tier].goals.map(([text],i)=>{const li=document.createElement('li');li.textContent=text;li.classList.toggle('done',card.done[i]);return li;}));}
function cardEvent(ev){
  const f=card.facts;
  if(ev.type==='bail'){card.streak=0;return;}
  if(ev.type==='grindEnd')f.grind=Math.max(f.grind,num(ev.length));
  else if(ev.type==='land'){
    const names=(ev.tricks||[]).map(t=>String(typeof t==='string'?t:t&&t.name)),spin=Math.max(0,...names.map(n=>/^\d+$/.test(n)?+n:0));
    f.air=Math.max(f.air,num(ev.height));f.spin=Math.max(f.spin,spin);
    const turn=ev.rotation||{};if(ev.clean&&turn.flips>=1&&turn.yaw>=360)f.combo=true;
    if(ev.quality!=='clean')card.streak=0;else if(ev.height>=.25)f.clean=Math.max(f.clean,++card.streak); // same floor as the sim's line
  }else return;
  const fresh=TIERS[card.tier].goals.map(([,test],i)=>!card.done[i]&&test(f)?i:-1).filter(i=>i>=0);
  if(!fresh.length)return;
  for(const i of fresh){card.done[i]=true;$('lcGoals').children[i].classList.add('done','fresh');}
  let text='✓ '+fresh.map(i=>TIERS[card.tier].goals[i][0]).join(' + ');
  if(card.done.every(Boolean)&&save.tier===card.tier){
    card.cleared=true;save.tier++;persist();$('lineCard').classList.add('cleared');text=TIERS[card.tier].name.toUpperCase()+' CARD CLEARED!';
    call(audio,'Audio','ui','stamp');
  }else call(audio,'Audio','ui','tick');
  $('lcPop').textContent=text;$('lcPop').hidden=false;clearTimeout(popTimer);popTimer=setTimeout(()=>{$('lcPop').hidden=true;},1500);
}

/* ---------- Signature apex pause ---------- */
const SLOW={SCALE:.55,TIME:.35,EASE:.06,LEAD:.095,MIN_AIR:2,GAIN:.2,MAX:3};
const calm=matchMedia('(prefers-reduced-motion:reduce)');
let slowT=0,slowCount=0,slowAir=false,bestLanded=0,lastLanded=null;
function setSlowmo(on){for(const target of [render,audio])if(target&&typeof target.setSlowmo==='function')call(target,target===render?'Render':'Audio','setSlowmo',on);}
function endSlowmo(){if(slowT>0){slowT=0;setSlowmo(false);}}
function resetAirMemory(){endSlowmo();slowCount=0;slowAir=false;bestLanded=0;lastLanded=null;}
function timeScale(dt){
  const s=sim.state,vy=s.vel?num(s.vel.y):0;
  if(s.mode!=='air'){slowAir=false;endSlowmo();return 1;}
  if(!slowAir&&vy>0&&vy/9.81/(num(s.pace)||1)<=SLOW.LEAD){
    slowAir=true; // decided once per air
    if(!calm.matches&&slowCount<SLOW.MAX&&s.apex>=SLOW.MIN_AIR&&(!slowCount||s.apex>=bestLanded+SLOW.GAIN)){slowCount++;slowT=SLOW.TIME;setSlowmo(true);}
  }
  if(slowT<=0)return 1;
  const ease=clamp(Math.min(SLOW.TIME-slowT+dt/2,slowT)/SLOW.EASE,0,1);
  slowT-=dt;if(slowT<=0){slowT=0;setSlowmo(false);}
  return 1-(1-SLOW.SCALE)*ease;
}

/* ---------- Personal bests ---------- */
function bestRows(){
  const rows=[];
  for(const m in MODES)if(save.score[m]>0)rows.push([MODES[m].name,points(save.score[m])]);
  if(save.height>0)rows.push(['Highest air',metres(save.height)]);
  if(save.line>0)rows.push(['Longest line',points(save.line)]);
  if(rows.length||save.tier)rows.push(['Line card',save.tier<TIERS.length?TIERS[save.tier].name+' · '+save.tier+'/3':'All cleared']);
  const won=MEDALS.filter(m=>save.medals[m]).reverse();
  if(won.length)rows.push(['Medals',won.map(m=>save.medals[m]+'× '+MEDAL_NAMES[m]).join(' · ')]);
  return rows;
}
function renderBests(){
  const rows=bestRows();
  for(const id of ['hallBoardList','bestsList']){
    $(id).replaceChildren(...rows.map(([name,value],i)=>{
      const li=document.createElement('li');
      for(const [cls,text] of [['rank',i+1],['name',name],['score',value]]){const s=document.createElement('span');s.className=cls;s.textContent=cls==='rank'?'★':text;li.append(s);}
      return li;
    }));
  }
  $('hallBtn').hidden=!rows.length;
  for(const el of document.querySelectorAll('.book-count'))el.textContent=bookCount();
  $('menuBest').textContent=String(Math.round(Math.max(...Object.values(save.score)))).padStart(6,'0');
}
// The board must not cover the speech bubble or the shop controls; both move with the art, so measure.
function layoutBoard(){
  const board=$('hallBoard');board.classList.remove('is-visible','is-compact');board.style.top='';
  if(ui!=='menu'||!$('hallBoardList').children.length||!matchMedia('(min-width:701px) and (min-height:600px)').matches)return;
  const menu=$('menu').getBoundingClientRect(),bubble=document.querySelector('.shop-bubble').getBoundingClientRect(),limit=document.querySelector('.shop-controls').getBoundingClientRect().top-10;
  const free=bubble.left-(menu.left+menu.width*.045)-28;
  if(free>=280)board.style.width=Math.min(free,380)+'px';
  else{board.style.width=Math.min(menu.width*.3,380)+'px';board.style.top=(bubble.bottom-menu.top+16)+'px';}
  board.classList.add('is-visible');
  if(board.getBoundingClientRect().bottom>limit){board.classList.add('is-compact');if(board.getBoundingClientRect().bottom>limit)board.classList.remove('is-visible');}
}

/* ---------- HUD ---------- */
const textCache=new Map();
function setText(id,value){if(textCache.get(id)!==value){textCache.set(id,value);$(id).textContent=value;}}
function toggle(id,cls,on){const k=id+'.'+cls;if(textCache.get(k)!==on){textCache.set(k,on);$(id).classList.toggle(cls,on);}}
function show(id,on){if($(id).hidden===on)$(id).hidden=!on;}
let coachId='',lastRecord=-99,recordAir=false,coachBox=null,tags=[],crossPump=false,send=false,tucked=false,flipHint=-99,turn={},safe={top:0,right:0,bottom:0,left:0},lifeCount=-1,maxLives=3;
const SKATE='<svg class="life" viewBox="0 0 32 32"><path d="M8 3h10v11l9 4v6H6V10z"/><circle cx="10" cy="27" r="4"/><circle cx="23" cy="27" r="4"/></svg>';

function resetHud(){
  textCache.clear();coachId='';lifeCount=-1;lastRecord=-99;recordAir=false;coachBox=null;tags=[];crossPump=false;send=false;tucked=false;flipHint=-99;turn={};$('spinOut').hidden=true;showing={};runShown={};lips=0;runTricks=new Set();copingBest=null;clearTimeout(lineTimer);$('lipLine').hidden=$('lipMeter').hidden=true;$('chase').hidden=true;
  for(const id of ['trickStrip','pumpChips','words','countdown','tags'])$(id).replaceChildren();
  $('timerBox').className='badge';$('coachBubble').hidden=true;
  resetCard();resetAirMemory();$('loadHint').hidden=save.runs>=3;
  const lives=sim.state.lives;if(lives!=null)maxLives=lives;
}
function stageSize(){return [$('stage').clientWidth,$('stage').clientHeight];}
let stageW=0,stageH=0;
function riderPoint(lift){
  const s=sim.state,at=s.com||s.pos||{x:0,y:1,z:0};
  const p=call(render,'Render','project',{x:at.x,y:at.y+(lift||0),z:at.z});
  return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?p:{x:stageW/2,y:stageH*.45,visible:true};
}
function drawLeg(leg,load){
  // Two-bone leg: the hip sinks with compression and the knee moves forward.
  const hy=8+(1-clamp(leg,0,1))*20,ax=17,ay=45,hx=15,dx=ax-hx,dy=ay-hy,d=Math.hypot(dx,dy),bone=19;
  const bend=Math.sqrt(Math.max(0,bone*bone-d*d/4));
  const kx=(hx+ax)/2+dy/d*bend,ky=(hy+ay)/2-dx/d*bend;
  $('legPath').setAttribute('d',`M${hx} ${hy.toFixed(1)}L${kx.toFixed(1)} ${ky.toFixed(1)}L${ax} ${ay}`);
  $('hipDot').setAttribute('cx',hx);$('hipDot').setAttribute('cy',hy.toFixed(1));
}
const LOAD_LIMIT=num(RS2.Sim&&RS2.Sim.TUNING&&RS2.Sim.TUNING.LEG_G)||4,LOAD_MAX=LOAD_LIMIT*1.25; // the marker sits at 80 %, see .load in game.css
// The band follows the sim's coach, so the widget and the bubble never contradict each other.
function legBand(s){
  if(s.mode==='air')return '← → SPIN · TUCK = FASTER';
  if(s.mode!=='ground')return onCoping(s)?s.lip.green&&s.lip.kind!=='stall'?'LET GO IN GREEN':'HOLD IT':'OUCH';
  const hint=s.coach&&s.coach.id,rising=Math.abs(s.s)>RS2.Sim.RAMP.FLAT&&s.u*s.s>0;
  if(hint==='crouch')return 'GET LOW';
  if(num(s.pumpWindow)>.3)return 'EXTEND NOW';
  if(rising||hint==='extend')return s.leg>.7?'STAY TALL':'GET READY';
  return 'GET LOW';
}
const COUNT_UP=.14;
function updateHud(dt){
  const s=sim.state,air=s.mode==='air',width=stageW;
  const target=num(s.score);
  if(target!==scoreGoal){scoreGoal=target;scoreRate=Math.abs(target-shownScore)/COUNT_UP;}
  shownScore=shownScore<target?Math.min(target,shownScore+scoreRate*dt):Math.max(target,shownScore-scoreRate*dt);
  setText('gScore',points(shownScore));
  setText('gPending',s.pending>=1?'+'+points(s.pending):'');
  setText('gMult',multText(s.mult));toggle('gMult','hot',s.mult>=3);show('gFakie',!!s.fakie&&s.phase!=='ready'&&!air&&!onCoping(s));
  $('hypeFill').style.transform=`scaleX(${clamp(num(s.hype),0,1).toFixed(3)})`;
  const hype=String(Math.round(num(s.hype)*100));if(textCache.get('hype')!==hype){textCache.set('hype',hype);$('hypeBar').setAttribute('aria-valuenow',hype);}

  if(s.lives!=null){
    if(lifeCount!==s.lives){lifeCount=s.lives;$('gTimer').innerHTML=SKATE.repeat(maxLives);[...$('gTimer').children].forEach((el,i)=>el.classList.toggle('gone',i>=s.lives));}
    setText('gTimerLabel','LIVES');
  }else if(s.timeLeft!=null){
    const ending=s.phase==='ending'||s.timeLeft<=0;
    setText('gTimer',ending?'LAST AIR':String(Math.ceil(s.timeLeft)));setText('gTimerLabel',ending?'BRING IT HOME':'SECONDS');
    toggle('timerBox','text',ending);toggle('timerBox','last',s.timeLeft<=10);
  }else{setText('gTimer',metres(s.maxHeight));setText('gTimerLabel','HIGHEST AIR');toggle('timerBox','text',true);}

  const best=Math.max(num(s.bestHeight),save.height),height=air?Math.max(0,num(s.airHeight)):0,scale=Math.max(3.5,best*1.2,num(s.maxHeight)*1.15,height*1.1);
  $('hmFill').style.transform=`scaleY(${clamp(height/scale,0,1).toFixed(3)})`;setText('hmNow',metres(height));
  show('hmMax',s.maxHeight>.05&&!(best>.05&&Math.abs(s.maxHeight-best)/scale<.12));$('hmMax').style.bottom=clamp(s.maxHeight/scale,0,1)*100+'%';
  show('hmBest',best>.05);$('hmBest').style.bottom=clamp(best/scale,0,1)*100+'%';

  const load=num(s.load),grounded=s.mode==='ground';
  drawLeg(num(s.leg),load);
  $('loadFill').style.transform=`scaleX(${clamp(load/LOAD_MAX,0,1).toFixed(3)})`;toggle('loadFill','over',load>=LOAD_LIMIT*.97);
  setText('loadNum',load.toFixed(1)+' g');
  const band=legBand(s);toggle('legsBand','on',band==='EXTEND NOW');setText('legsBand',band);cueStrip(s);
  setText('padCrouch',air?'TUCK':s.lip&&s.lip.kind==='grind'&&s.lip.hop!==false?'HOP':'PUMP');padLabels(s,air);

  lipMeter(s);
  show('readyPrompt',s.phase==='ready');
  if(s.phase==='ready'){setText('readyText',touchUser?'PUMP: DROP IN':'SPACE: DROP IN');show('readyKey',!touchUser);}

  const chasing=mode==='ruhm'&&save.score.ruhm>0&&s.timeLeft!=null&&s.timeLeft<=10&&s.phase!=='ready';
  show('chase',chasing);
  if(chasing){const gap=Math.round(num(s.score))-save.score.ruhm;setText('chase',gap>0?'NEW BEST +'+points(gap):points(1-gap)+' TO BEAT BEST');toggle('chase','won',gap>0);}

  if(air&&s.tuck>.5&&(!s.spin||s.spin.target>s.spin.done))tucked=true; // tucked while it turns
  spinReadout(s,air,dt);
  moveTags(dt);
  updateCoach(s,chasing,dt);
}
// The climb through the transition as a strip: rider marker, lime zone that grades PERFECT, tick on the best release.
function cueStrip(s){
  const cue=s.cue,ramp=RS2.Sim.RAMP,on=!!(cue&&cue.zone&&s.mode==='ground'&&Math.abs(s.s)>ramp.FLAT&&Math.abs(s.s)<=ramp.S_VERT);
  show('cueStrip',on);show('legsBand',!on);if(!on)return;
  const climbed=(Math.abs(s.s)-ramp.FLAT)/(ramp.S_VERT-ramp.FLAT),at=clamp(s.u*s.s>0?climbed:1-climbed,0,1);
  const from=clamp(cue.zone[0],0,1),to=clamp(cue.zone[1],0,1);
  $('cueZone').style.left=from*100+'%';$('cueZone').style.width=(to-from)*100+'%';
  show('cueBest',cue.release!=null);if(cue.release!=null)$('cueBest').style.left=clamp(cue.release,0,1)*100+'%';
  $('cueRider').style.left=at*100+'%';toggle('cueStrip','on',at>=from&&at<=to);
}

/* ---------- Coping: release ring, grind line and what the arrows do right now ---------- */
const onCoping=s=>!!(s.lip&&s.lip.kind);
let runTricks=new Set(),copingBest=null,lineTimer=0,lips=0;
function padLabels(s,air){
  let up=air?canFlip(s)?'FLIP':'':'CARVE',down=up,left=air?'SPIN':'180',right=left;
  if(onCoping(s)){
    const {kind,trick}=s.lip;up=down=left=right='';
    if(kind==='grind'){
      up=trick==='axle'||trick==='fiveo'?'5-0':'AXLE';down='SOUL';
      left=trick==='fsslide'||trick==='backslide'?'BACKSLIDE':'FS SLIDE';right=trick==='bsslide'||trick==='backslide'?'BACKSLIDE':'BS SLIDE';
    }else if(trick==='invert')up='DEATH DROP';
    else if(trick==='rock')left=right='ROCK N’ ROLL';
  }else if(air&&input.grab){up='LIU KANG';down='METHOD';}
  setText('padUp',up);setText('padDown',down);setText('padLeft',left);setText('padRight',right);
}
function lipMeter(s){
  const on=onCoping(s);show('lipMeter',on);toggle('ghud','coping',on);if(!on)return;
  const l=s.lip,ramp=RS2.Sim.RAMP,box=$('lipMeter'),timed=!!l.green&&l.kind!=='stall';
  // On the ramp below the coping and below the body: in a plant the head hangs down to the coping.
  const p=call(render,'Render','project',{x:s.wall*ramp.COPING_X,y:ramp.H,z:s.pos.z},true)||{x:stageW/2,y:stageH/2},side=p.x>stageW/2?-1:1;
  const half=box.offsetWidth/2,tall=box.offsetHeight,x=clamp(p.x+side*(half+(stageW<=700?14:34)),safe.left+half+6,Math.max(safe.left+half+6,stageW-safe.right-half-6)),y=clamp(Math.max(p.y+(stageW<=700||innerHeight<=500?26:44),riderBox().b),safe.top+6,Math.max(safe.top+6,stageH-safe.bottom-tall-6));
  box.style.transform=`translate(${(x-half).toFixed(1)}px,${y.toFixed(1)}px)`;box.box={l:x-half,r:x+half,t:y,b:y+tall};
  setText('lipName',((l.fakie&&!/^Fakie/i.test(l.name)?'Fakie ':'')+(l.name||'')).toUpperCase());
  const at=clamp(num(l.progress),0,1)*100;
  $('lipFill').style.strokeDasharray=at.toFixed(1)+' 100';$('lipHead').style.transform=`rotate(${(at*3.6-90).toFixed(1)}deg)`;
  $('lipGreen').style.display=timed?'':'none'; // SVG has no hidden property
  if(timed){const from=clamp(l.green[0],0,1)*100,to=clamp(l.green[1],0,1)*100;$('lipGreen').style.strokeDasharray=`0 ${from.toFixed(1)} ${(to-from).toFixed(1)} 100`;}
  toggle('lipMeter','green',!!l.inGreen);setText('lipSum',s.pending>=1?'+'+points(s.pending):'');
  const key=l.kind==='grind'?'grind':'plant',hint=timed&&l.trick!=='deathdrop'&&l.trick!=='handplant'&&!(save.taught.exit>=3);
  show('lipHint',hint);if(hint)setText('lipHint',l.inGreen?'LET GO!':'release '+keyName(key)+' in green');
}
function keyName(action){return touchUser?{crouch:'PUMP',tuck:'TUCK'}[action]||action.toUpperCase():{crouch:'SPACE',tuck:'SPACE',grind:'F',plant:'D',grab:'G'}[action];}
function lipBonus(text){$('lipBonus').replaceChildren(...(text?[Object.assign(document.createElement('span'),{textContent:text})]:[]));}
const EXITS={perfekt:['PERFECT EXIT','perfect'],early:['EARLY',''],sketchy:['SKETCHY','bad'],hop:['HOP','perfect'],auto:['AUTO','']};
function lipLine(ev){
  const names=(ev.names&&ev.names.length?ev.names:[ev.name]).filter(Boolean),far=ev.kind==='grind'&&ev.length>=.1?' · '+metres(ev.length):'',text=names.map((n,i)=>i?n.replace(/^Fakie /,''):n).join(' + ')+far;
  if(!copingBest||num(ev.points)>copingBest.points)copingBest={text,points:num(ev.points)};
  const [grade,cls]=ev.exit==='auto'&&ev.kind!=='grind'?['','']:EXITS[ev.exit]||['',''],box=$('lipLine');
  $('lipNames').textContent=text;$('lipPoints').textContent='+'+points(ev.points);$('lipExit').textContent=grade;$('lipExit').className=cls;$('lipExit').hidden=!grade;
  box.hidden=false;clearTimeout(lineTimer);lineTimer=setTimeout(()=>{box.hidden=true;},1700);
}

/* ---------- Trick book: every trick the sim knows, ticked once landed ---------- */
const FAMILIES=[['grind','Grinds'],['slide','Slides'],['stall','Stalls'],['plant','Plants'],['grab','Grabs'],['spin','Spins'],['flip','Flips']];
// {action} becomes the key or the touch button.
const HOW={
  fifty:'Hold {grind} at the coping',axle:'↑ in a grind',fiveo:'↑, then ↑ again in a grind',soul:'↓ in a grind',fsslide:'← in a grind',bsslide:'→ in a grind',backslide:'In a slide, its arrow again: ← ← or → →',
  rock:'Tap {grind} at the coping, from below',rocknroll:'← or → during a Rock to Fakie',toestall:'Tap {grind} at the coping, out of an air',
  handplant:'Tap {plant} at the coping, from below',invert:'Hold {plant} at the coping, let go in green',deathdrop:'↑ during an Invert, in green',
  safety:'Hold {grab} in the air',liukang:'Hold {grab}, then ↑ in the air',method:'Hold {grab}, then ↓ in the air',cannonball:'Tuck with {tuck}, then hold {grab}',
  spin180:'Tap ← or → in the air',spin360:'Hold ← or → in the air',spin540:'Hold ← or → and tuck with {tuck}',spin720:'Hold ← or → and tuck, higher',spin900:'Hold ← or → and tuck, near the top height',spin1080:'Hold ← or → from the lip and tuck, top height',
  backflip:'Press ↑ in a high air',frontflip:'Press ↓ in a high air',backflip2:'Hold ↑ and tuck with {tuck}, higher',frontflip2:'Hold ↓ and tuck with {tuck}, higher',
};
const TRICKS=RS2.Sim&&RS2.Sim.TRICKS||{},TRICK_IDS=Object.keys(TRICKS);
const trickId=name=>TRICK_IDS.find(id=>TRICKS[id].name===String(name).replace(/^Fakie /,''));
function landed(ids){
  let fresh=false;
  for(const id of ids)if(TRICKS[id]){runTricks.add(id);if(!save.tricks.includes(id)){save.tricks.push(id);fresh=true;}}
  if(fresh)persist();
}
function bookCount(){return TRICK_IDS.filter(id=>save.tricks.includes(id)).length+' / '+TRICK_IDS.length;}
function renderBook(){
  $('bookCount').textContent=bookCount();
  const family=id=>TRICKS[id].family||id.replace(/\d+$/,'').replace(/^(back|front)flip$/,'flip');
  $('bookList').replaceChildren(...FAMILIES.map(([key,title])=>{
    const ids=TRICK_IDS.filter(id=>family(id)===key);if(!ids.length)return '';
    const box=document.createElement('section'),head=document.createElement('h3'),list=document.createElement('ul');head.textContent=title;
    for(const id of ids){
      const li=document.createElement('li'),name=document.createElement('strong'),how=document.createElement('span');
      li.classList.toggle('done',save.tricks.includes(id));name.textContent=TRICKS[id].name;if(li.classList.contains('done'))name.setAttribute('aria-label',TRICKS[id].name+', landed');
      how.textContent=(HOW[id]||'').replace(/\{(\w+)\}/g,(m,k)=>keyName(k));li.append(name,how);list.append(li);
    }
    box.append(head,list);return box;
  }).filter(Boolean));
}
function openBook(){renderBook();openPanel('book');}

/* ---------- Coach: one lesson at a time, each retired after two successes or ten showings. A showing is one stint on the ground
   or in the air, at most four seconds of it, and never while the player already does what it asks ---------- */
const LESSONS=[
  {id:'pump',text:s=>climbing(s)?'Extend in the curve':'Stay low on the flat',key:s=>climbing(s)?'PUMP RELEASE':'PUMP HOLD',doing:s=>input.crouch!==climbing(s)},
  {id:'zone',need:'cue',text:()=>'Hit the lime zone',key:()=>'PUMP RELEASE',doing:s=>climbing(s)&&!input.crouch},
  {id:'grind',need:'lip',when:()=>lips>=2,text:()=>'At the top to grind',key:()=>'GRIND HOLD',doing:()=>input.grind},
  {id:'arrows',need:'lip',coping:true,when:()=>save.taught.grind>0,text:()=>'Change the grind',key:()=>'↑ ↓ ← →',doing:()=>input.up||input.down||input.left||input.right},
  {id:'plant',need:'lip',when:()=>save.taught.grind>0,text:()=>'At the top, let go in green',key:()=>'PLANT HOLD',doing:()=>input.plant},
  {id:'turn',need:'pivot',text:()=>'Tap for a quick 180',key:()=>'← →',doing:s=>s.pivot.active||RS2.Sim.rampPoint(s.s).y>1.8},
  {id:'airspin',need:'spin',air:true,text:()=>'Spin. Let go to land',key:()=>'← → HOLD',doing:s=>input.left||input.right||s.spin.target>0},
  {id:'spintuck',need:'spin',air:true,when:s=>s.spin.target>0&&save.taught.airspin>=LESSON_DONE,text:()=>'Spin faster',key:()=>'TUCK HOLD',doing:()=>input.crouch},
  {id:'flip',need:'spin',air:true,when:s=>canFlip(s)&&!s.spin.target&&save.taught.airspin>=LESSON_DONE,text:()=>'Flip',key:()=>'↑',doing:s=>input.up||input.down||s.flipTarget>0||s.spin.target>0||s.vel.y<0},
  {id:'pop',need:'cue',assist:true,text:()=>'Right at the lip to pop',key:()=>'PUMP RELEASE'},
  {id:'soft',need:'cue',air:true,assist:true,text:()=>'Just before touchdown',key:()=>'TUCK PRESS',doing:s=>input.crouch||s.spin?.target>0||s.flipTarget>0},
];
const LESSON_DONE=2,LESSON_SHOWN=10,LESSON_RUN=3,LESSON_TIME=4;
let showing={},runShown={};
function climbing(s){return Math.abs(s.s)>RS2.Sim.RAMP.FLAT&&s.u*s.s>0;}
function learned(id){save.taught[id]=(save.taught[id]||0)+1;if(save.taught[id]<=LESSON_DONE)persist();}
function lesson(){return LESSONS.find(l=>!!l.air===(sim.state.mode==='air')&&!!l.coping===(sim.state.mode==='grind')&&(l.id===showing.id&&!(save.taught[l.id]>=LESSON_DONE)||!(runShown[l.id]>=LESSON_RUN)&&(!l.when||l.when(sim.state))&&(!l.need||l.need in sim.state)&&(!l.assist||runAssist)&&!(save.taught[l.id]>=LESSON_DONE)&&!(save.shown[l.id]>=LESSON_SHOWN)));}
function updateCoach(s,chasing,dt){
  const bubble=$('coachBubble'),air=s.mode==='air',small=stageW<=700||innerHeight<=500;
  let hint=null;
  if(showing.mode!==s.mode)showing={mode:s.mode};
  if(s.phase==='run'&&(!s.fakie||air||onCoping(s))&&(air||s.mode==='ground'||s.mode==='grind')&&!chasing&&!(s.timeLeft!=null&&s.timeLeft<=5)&&!(small&&!$('lcPop').hidden)){
    const l=lesson(),rescue=s.mode==='ground'&&s.coach&&(s.coach.id==='early'||s.coach.id==='late');
    if(rescue&&(!l||l.id==='pump'||l.id==='zone'))hint={id:s.coach.id,text:s.coach.text,key:'PUMP'};
    else if(l&&!!l.air===air&&(!air||s.apex>.4)&&!(l.id===showing.id&&showing.time>=LESSON_TIME)&&!(l.doing&&l.doing(s)))hint={id:l.id,text:l.text(s),key:l.key(s),lesson:true};
  }
  if(!hint){if(!bubble.hidden)bubble.hidden=true;coachId='';return;}
  if(hint.lesson){
    if(showing.id!==hint.id){showing={mode:s.mode,id:hint.id,time:0};save.shown[hint.id]=(save.shown[hint.id]||0)+1;runShown[hint.id]=(runShown[hint.id]||0)+1;}
    showing.time+=dt;
  }
  const id=hint.id+hint.text+touchUser;if(coachId===id)return;
  coachId=id;bubble.hidden=false;$('coachText').textContent=hint.text;
  $('coachKey').textContent=touchUser?hint.key:hint.key.replace(/PUMP|TUCK/,'SPACE').replace('GRIND','F').replace('PLANT','D');
  const r=bubble.getBoundingClientRect(),stage=$('stage').getBoundingClientRect();
  coachBox={l:r.left-stage.left,r:r.right-stage.left,t:r.top-stage.top,b:r.bottom-stage.top};
}
function teach(ev){
  if(ev.type==='pump'){if(ev.gain>0&&ev.quality!=='auto'&&ev.quality!=='falsch')learned('pump');if(ev.quality==='perfekt')learned('zone');}
  else if(ev.type==='pivot')learned('turn');
  else if(ev.type==='takeoff'){tucked=false;if(ev.pop)learned('pop');}
  else if(ev.type==='lipVariant'){if(sim.state.mode==='grind')learned('arrows');}
  else if(ev.type==='lipEnd'){if(ev.kind!=='stall'){learned(ev.kind);if(ev.exit==='perfekt')learned('exit');}}
  else if(ev.type==='land'){const r=ev.rotation||{};if(r.yaw>=180)learned('airspin');if(r.yaw>=360&&tucked)learned('spintuck');if(r.flips>=1)learned('flip');if(ev.absorb)learned('soft');}
}

/* ---------- Live rotation: turned so far and where it will stop, lime once a landing would be clean ---------- */
const FLIP_APEX=num(RS2.Sim&&RS2.Sim.TUNING&&RS2.Sim.TUNING.FLIP_MIN_APEX)||1.5;
const canFlip=s=>s.apex>=FLIP_APEX;
function tooLate(){if(turn.late===undefined)turn.late=.7;} // once per air
function spinReadout(s,air,dt){
  if(!s.spin||onCoping(s)||!air&&!(turn.late>0)){if(turn.on||turn.late!==undefined)$('spinOut').hidden=true;turn={};return;} // TOO LATE outlasts the touchdown
  const box=$('spinOut'),half=Math[s.spin.aligned?'round':'floor']((s.spin.done+1)/180),goal=Math.max(s.spin.target,half*180),flips=num(s.flipTarget),flipped=Math.floor(Math.abs(num(s.pitch))/(Math.PI*2)+.01);
  if(turn.late>0)turn.late-=dt;
  const parts=[];if(s.spin.dir)turn.dir=s.spin.dir; // the sim clears dir once the turn is complete
  if(goal)parts.push((turn.dir<0?'↻ ':'↺ ')+(half*180<goal?half*180+'° → ':'')+goal+'°');
  if(flips)parts.push('FLIP '+(flipped<flips?flipped+' → ':'')+flips);
  const late=turn.late>0,on=late||parts.length>0;show('spinOut',on);if(!on)return;
  setText('spinTurn',parts.join(' · '));show('spinTurn',parts.length>0);show('spinLate',late);
  toggle('spinOut','aligned',!!s.spin.aligned&&half*180>=goal&&flipped>=flips); // lime only once the whole turn is done
  if(parts.length&&!turn.on){turn.on=true;document.querySelectorAll('#words .word').forEach(el=>el.remove());} // one voice at a time
  const step=half+flipped*10;if(turn.step!==undefined&&step>turn.step)$('spinTurn').animate([{scale:1.4},{scale:1}],{duration:150,easing:'ease-out'});turn.step=step;
  // Below the rider, or above when the pads are in the way. The apex tag sits beside.
  const c=riderPoint(0),up=riderPoint(1.15),reach=Math.max(30,Math.abs(c.y-up.y)),w=box.offsetWidth,h=box.offsetHeight,low=stageH-safe.bottom-h-6;
  if(turn.above===undefined)turn.above=c.y+reach>low;else if(!turn.above&&c.y+reach>low+20)turn.above=true;
  const edge=stageW<=700?$('hmNow').getBoundingClientRect().left-$('stage').getBoundingClientRect().left:0,wide=edge>stageW/2?edge:stageW; // clear of the height value on phones
  const x=clamp(c.x-w/2,6,Math.max(6,wide-w-6)),y=clamp(turn.above?c.y-reach-h:c.y+reach,safe.top+6,Math.max(safe.top+6,low));
  box.box={l:x,r:x+w,t:y,b:y+h};box.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}

/* ---------- Small tags that travel with the rider ---------- */
function riderTag(text,cls,time=.8){
  const el=document.createElement('b');el.className='rider-tag '+(cls||'');el.textContent=text;$('tags').append(el);
  while(tags.length>1)tags.shift().el.remove();
  tags.push({el,left:time,w:el.offsetWidth,h:el.offsetHeight});moveTags(0);
}
function clearTags(){for(const t of tags)t.el.remove();tags=[];}
function moveTags(dt){
  if(!tags.length)return;
  for(const t of tags)if((t.left-=dt)<=0)t.el.remove();
  tags=tags.filter(t=>t.left>0);if(!tags.length)return;
  const p=riderPoint(0),side=p.x>stageW/2?-1:1,gap=stageW<=700?34:52; // always toward the middle, clear of the wall
  tags.forEach((t,i)=>{
    const x=clamp(p.x+side*gap-(side<0?t.w:0),6,Math.max(6,stageW-t.w-6)),y=clamp(p.y-t.h/2+i*(t.h+5),safe.top+6,Math.max(safe.top+6,stageH-safe.bottom-t.h-6));
    t.box={l:x,r:x+t.w,t:y,b:y+t.h};t.el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  });
}
// Tells the renderer which edges of the canvas the HUD and touch pads cover, in CSS pixels.
function updateSafeArea(){
  if(ui!=='playing')return;
  const stage=$('stage').getBoundingClientRect(),box=el=>{const r=el.getBoundingClientRect();return r.width?{l:r.left-stage.left,t:r.top-stage.top,r:r.right-stage.left,b:r.bottom-stage.top}:null;};
  const legs=box($('legs')),meter=box($('heightMeter')),dirs=box(document.querySelector('.pad-dirs')),acts=box(document.querySelector('.pad-acts'));
  const narrow=stageW<=700&&stageH>stageW;
  safe={top:0,right:0,bottom:legs?stageH-legs.t:0,left:0};
  if(narrow){for(const id of ['scoreBox','hypeBar','timerBox']){const r=box($(id));if(r)safe.top=Math.max(safe.top,r.b);}}
  else{if(dirs)safe.left=dirs.r;safe.right=stageW-Math.min(meter?meter.l:stageW,acts?acts.l:stageW);}
  for(const side in safe){safe[side]=Math.max(0,Math.round(safe[side]));$('stage').style.setProperty('--safe-'+side,safe[side]+'px');}
  if(render&&typeof render.setSafeArea==='function')call(render,'Render','setSafeArea',{...safe});
}

const WORD_COLORS={good:'#c8ff2e',big:'#ff3b6b',warn:'#ffd166',air:'#2ce8f5'};
// Screen box of the whole rider: in the air the body lies far from the skates.
function riderBox(){
  const s=sim.state,a=riderPoint(0),n=s.n||{x:0,y:1,z:0},ends=[-.2,1.85].map(k=>call(render,'Render','project',{x:s.pos.x+n.x*k,y:s.pos.y+n.y*k,z:s.pos.z+n.z*k})).filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y));
  const xs=[a.x,...ends.map(p=>p.x)],ys=[a.y,...ends.map(p=>p.y)],pad=stageW<=700?16:26;
  return {l:Math.min(...xs)-pad,r:Math.max(...xs)+pad,t:Math.min(...ys)-pad,b:Math.max(...ys)+pad};
}
// The body box now and at three points of the coming half second, along the ramp or through the air.
function riderPath(body){
  const s=sim.state,at=(x,y)=>call(render,'Render','project',{x,y,z:s.pos.z}),from=at(s.pos.x,s.pos.y),boxes=[body];
  if(!from||!Number.isFinite(from.x))return boxes;
  for(const ahead of [.15,.3,.45]){
    const t=ahead*(num(s.pace)||1);let x=s.pos.x+s.vel.x*t,y=s.pos.y+s.vel.y*t-4.9*t*t;
    if(s.mode==='ground'){const p=RS2.Sim.rampPoint(s.s+s.u*t);x=p.x;y=p.y;}
    const to=at(x,y);if(!to||!Number.isFinite(to.x))continue;
    const dx=to.x-from.x,dy=to.y-from.y;boxes.push({l:body.l+dx,r:body.r+dx,t:body.t+dy,b:body.b+dy});
  }
  return boxes;
}
function rampSide(p){const c=call(render,'Render','project',{x:0,y:2,z:num(sim.state.z)});return (c&&Number.isFinite(c.x)?c.x:stageW/2)<p.x?-1:1;}
const overlap=(a,b)=>Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t));
function word(text,color,size,opts={}){
  const layer=$('words'),alive=layer.getElementsByClassName('word');while(alive.length>=2)alive[0].remove();
  const el=document.createElement('div'),inner=document.createElement('div'),label=document.createElement('span');
  el.className='word'+(opts.plain?' plain':'');
  inner.style.cssText=`--s:${size.toFixed(2)};--r:${(opts.slant||Math.random()*16-8).toFixed(1)}deg;--c:${WORD_COLORS[color]};--d:${opts.time||.9}s`;
  label.textContent=text;inner.append(document.createElement('i'),document.createElement('i'),label);el.append(inner);layer.append(el);
  // Stay on the side the rider is leaving: score each spot against the body now and along its next half second.
  const body=riderBox(),cx=(body.l+body.r)/2,cy=(body.t+body.b)/2,path=riderPath(body),next=path[path.length-1],ax=next.l<body.l?1:-1,ay=next.t>=body.t?-1:1;
  const wide=label.offsetWidth*(opts.plain?1.1:1.68),fit=clamp(stageW*.58/(wide*size),.62,1);size*=fit;inner.style.setProperty('--s',size.toFixed(2));
  const hw=wide*size/2,hh=label.offsetHeight*size*(opts.plain?.6:1.08),beside=ax<0?body.l-hw:body.r+hw,edge=ay<0?body.t-hh:body.b+hh;
  const top=safe.top+hh+8,bottom=Math.max(top,stageH-safe.bottom-hh-8),taken=[...layer.children].filter(other=>other!==el&&other.box).map(other=>other.box),stage=$('stage').getBoundingClientRect();
  for(const id of ['heightMeter','lineCard','gMult','lcPop','lipMeter','lipLine','spinOut']){const r=$(id).getBoundingClientRect();if(r.width)taken.push({l:r.left-stage.left,r:r.right-stage.left,t:r.top-stage.top,b:r.bottom-stage.top});}
  if(coachBox&&(!$('coachBubble').hidden||lesson()))taken.push(coachBox); // a lesson may return any moment
  for(const t of tags)taken.push(t.box);
  const slot=$('trickStrip');taken.push({l:slot.offsetLeft,r:slot.offsetLeft+Math.min(slot.offsetWidth,260),t:slot.offsetTop,b:slot.offsetTop+44});
  let best=null;
  for(const [bx,by] of [[cx+ax*hw*.5,edge],[cx,edge],[beside,cy+ay*hh],[beside,cy],[cx,edge+ay*hh],[cx-ax*hw,edge],[ax<0?body.r+hw:body.l-hw,edge],[ax<0?body.r+hw:body.l-hw,cy],[cx-ax*hw,edge+ay*hh],[cx,ay<0?body.b+hh:body.t-hh]]){
    const x=clamp(bx,hw+4,Math.max(hw+4,stageW-hw-4)),y=clamp(by,top,bottom),box={l:x-hw,r:x+hw,t:y-hh,b:y+hh};
    const cost=taken.reduce((sum,other)=>sum+overlap(box,other),0)+path.reduce((sum,at)=>sum+overlap(box,at)*3,0);
    if(!best||cost<best.cost)best={x,y,box,cost};
    if(!cost)break;
  }
  el.box=best.box;el.style.transform=`translate(${best.x.toFixed(1)}px,${best.y.toFixed(1)}px)`;
  setTimeout(()=>el.remove(),(opts.time||.9)*1000);
  return el;
}
let landingWord=null;
function recordWord(small){if(landingWord)landingWord.remove();landingWord=word('RECORD!','warn',1.05*small,{time:1.3});}
function landWord(text,color,size){
  if(recordAir){recordAir=false;landingWord=null;recordWord(stageW<=700?.85:1);}
  else landingWord=word(text,color,size);
}
const speedText=v=>(v<0?'−':'+')+Math.abs(num(v)).toFixed(1)+' m/s';
function chip(ev){
  const gain=num(ev.gain),auto=ev.quality==='auto',flat=Math.abs(gain)<.05;if(auto&&flat)return;
  const label={perfekt:'PERFECT',gut:'GOOD',mau:'WEAK',falsch:'WRONG',auto:'AUTO'}[ev.quality]||'';
  const el=document.createElement('div');el.className='chip'+(ev.quality==='perfekt'?' perfect':gain<0||ev.quality==='falsch'?' bad':ev.quality==='mau'||auto?' meh':'');
  el.textContent=flat?label:`${label} ${speedText(gain)}`.trim();
  if(auto&&save.runs<=3)el.append(Object.assign(document.createElement('small'),{textContent:'release on the lime zone for more'}));
  $('pumpChips').replaceChildren(el);setTimeout(()=>el.remove(),1150);
}
function flyTotal(ev){
  const strip=$('trickStrip'),names=[...(ev.tricks||[])].map(t=>typeof t==='string'?t:t&&t.name).filter(Boolean);
  strip.replaceChildren();if(!(ev.points>0))return;
  const el=document.createElement('div');el.className='trick total';el.textContent=(names.length?names.join(' ')+' ':'')+'+'+points(ev.points);
  $('ghud').append(el);
  const to=$('scoreBox').getBoundingClientRect(),stage=$('stage').getBoundingClientRect(),w=el.offsetWidth,from=strip.getBoundingClientRect();
  const x0=from.left-stage.left,y0=from.top-stage.top+12,x1=to.left-stage.left+to.width/2-w/2,y1=to.top-stage.top+20;
  el.style.left=el.style.top='0';
  const at=(x,y,s,r)=>`translate(${x}px,${y}px) scale(${s}) rotate(${r}deg)`;
  const done=()=>{el.remove();$('scoreBox').animate([{scale:1},{scale:1.13},{scale:1}],{duration:150});};
  const fly=el.animate([{transform:at(x0,y0,.6,0)},{transform:at(x0,y0-14,1.12,-3),offset:.2},{transform:at(x0,y0-10,1,-3),offset:.6},{transform:at(x1,y1,.35,6)}],{duration:750,easing:'ease-in-out',fill:'both'});
  fly.onfinish=done;
}
function heightTag(ev){
  if(!(ev.height>.3))return;
  document.querySelectorAll('#words .word').forEach(el=>el.remove());
  const body=riderBox(),p={x:(body.l+body.r)/2,y:(body.t+body.b)/2},side=rampSide(p),el=document.createElement('div'),b=document.createElement('b');
  el.className='height-tag'+(side<0?' left':'');b.textContent=metres(ev.height);el.append(b);$('words').append(el);
  const delta=lastLanded==null?0:ev.height-lastLanded;
  if(Math.abs(delta)>.05){const d=document.createElement('b');d.className='delta'+(delta<0?' down':'');d.textContent=(delta<0?'−':'+')+metres(Math.max(.1,Math.abs(delta)));el.append(d);}
  const w=b.offsetWidth+50,edge=side<0?body.l+20:body.r-20,x=side<0?Math.max(edge,w+6):Math.min(edge,stageW-w-6),y=clamp(p.y,Math.max(safe.top+30,stageW<=700?200:0),stageH-safe.bottom-30);
  el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  el.box=side<0?{l:x-w,r:x,t:y-26,b:y+62}:{l:x,r:x+w,t:y-26,b:y+62};
  setTimeout(()=>el.remove(),900);
}
const pick=list=>list[Math.floor(Math.random()*list.length)];
function hud(ev){
  const impact=clamp(num(ev.impact),0,1),small=stageW<=700?.85:1;
  if(ev.type==='land'||ev.type==='bail')document.querySelectorAll('#words .height-tag').forEach(el=>el.remove());
  switch(ev.type){
    case 'dropin':save.runs++;persist();word('DROP IN!','good',.95*small,{slant:-12,time:.65});break;
    case 'pump':chip(ev);if(ev.quality==='perfekt')crossPump=true;break;
    case 'takeoff':
      lips++;
      $('trickStrip').replaceChildren();send=crossPump&&ev.pop==='perfekt';
      if(ev.pop)riderTag(ev.pop==='perfekt'?'PERFECT POP'+(ev.bonus>=.05?' '+speedText(ev.bonus):''):'POP!',ev.pop==='perfekt'?'perfect':'');
      else if(ev.predictedApex>1&&!(sim.state.spin&&sim.state.spin.target))word('WHOOSH!','air',.7*small,{plain:true,time:.7});break;
    case 'apex':heightTag(ev);break;
    case 'trick':{const el=document.createElement('div'),n=document.createElement('small');el.className='trick';el.textContent=ev.name||'';n.textContent='+'+points(ev.points);el.append(n);const strip=$('trickStrip');while(strip.children.length>5)strip.firstElementChild.remove();strip.append(el);break;}
    case 'pivot':riderTag('180','',.55);break;
    case 'spinLate':tooLate();break;
    case 'flipBlocked':
      if(ev.late){tooLate();break;}
      if(sim.state.time-flipHint<6)break;
      flipHint=sim.state.time;riderTag('FLIPS NEED '+metres(ev.need),'info',1.1);break;
    case 'land':
      crossPump=false;clearTags();
      if(ev.absorb&&!(send&&ev.absorb==='perfekt'))riderTag(ev.absorb==='perfekt'?'PERFECT LANDING +10%':'SOFT LANDING',ev.absorb==='perfekt'?'perfect':'');
      if(onCoping(sim.state)){if(recordAir){recordAir=false;landingWord=null;}} // the coping trick has the stage
      else if(send&&ev.absorb==='perfekt'){word('FULL SEND!','big',1.15*small,{time:1.2});if(recordAir){recordAir=false;landingWord=null;recordWord(small);}}
      else if(ev.quality==='clean'){landWord(impact>.6?'WHAM!':impact>.35?'BAM!':'NAILED IT!',impact>.6?'big':'good',(.75+impact*.6)*small);}
      else landWord('OOF!','warn',(.75+impact*.3)*small);
      send=false;lastLanded=num(ev.height);bestLanded=Math.max(bestLanded,lastLanded);
      flyTotal(ev);break;
    case 'bail':clearTags();recordAir=send=crossPump=false;lastLanded=null;$('trickStrip').replaceChildren();word(pick(['OUCH!','SPLAT!']),'big',(1+impact*.4)*small,{time:1.1});break;
    case 'lipStart':
      lips++;clearTags();show('lipLine',false);$('trickStrip').replaceChildren();
      lipBonus(ev.perfect?'PERFECT LOCK':'');break;
    case 'lipVariant':lipBonus(ev.bonus>0?'+'+points(ev.bonus):ev.perfect&&sim.state.lip.kind==='stall'&&ev.trick!=='rocknroll'?'PERFECT LOCK':'');$('lipName').animate([{scale:1.45},{scale:1}],{duration:150,easing:'ease-out'});break;
    case 'lipEnd':lipLine(ev);break;
    case 'record':
      if(sim.state.time-lastRecord<=12)break;
      lastRecord=sim.state.time;
      if(sim.state.mode==='air')recordAir=true;else recordWord(small); // mid-air records wait for the landing
      break;
    case 'mult':$('gMult').animate([{scale:1},{scale:1.6},{scale:.9},{scale:1}],{duration:150,easing:'ease-out'});break;
    case 'time':if(ev.left<=5&&ev.left>0){const b=document.createElement('b');b.textContent=ev.left;$('countdown').replaceChildren(b);setTimeout(()=>b.remove(),950);call(audio,'Audio','ui','tick');}break;
    case 'finish':resultTimer=.7;break;
  }
}
function dispatch(ev){
  call(render,'Render','event',ev,sim.state);call(audio,'Audio','event',ev,sim.state);
  if(ev.type==='land')landed((ev.tricks||[]).map(trickId));else if(ev.type==='lipEnd')landed((ev.names||[]).map(trickId));
  try{cardEvent(ev);}catch(error){warnOnce('Line card',error);}
  try{teach(ev);}catch(error){warnOnce('Coach '+ev.type,error);}
  try{hud(ev);}catch(error){warnOnce('HUD '+ev.type,error);}
  if((ev.type==='land'||ev.type==='bail')&&ev.impact>.5)hitstop=Math.max(hitstop,.035+.035*clamp((ev.impact-.5)/.5,0,1));
}

/* ---------- Results ---------- */
function retryNotes(result,previous){
  const notes=[],score=Math.round(num(result.score)),table=RS2.Sim&&RS2.Sim.MEDALS,next=MEDALS[MEDALS.indexOf(result.medal)+1];
  if(mode==='ruhm'&&table&&next&&num(table[next])>score)notes.push(`${points(table[next]-score)} short of ${MEDAL_NAMES[next]}`);
  if(result.goldBlocked)notes.push('Gold needs a landed spin or flip');
  if(previous.score>score)notes.push(`${points(previous.score-score)} short of your best`);
  if(mode==='hoehe'&&previous.height-num(result.maxHeight)>=.05)notes.push(`${metres(previous.height-result.maxHeight)} below your best air`);
  return notes;
}
function showResults(result){
  if(ui==='results')return;
  const previous={score:save.score[mode],height:save.height};
  const newScore=result.score>save.score[mode],newHeight=result.maxHeight>save.height,newLine=result.longestLine>save.line,stamps=[];
  if(newScore){save.score[mode]=Math.round(result.score);stamps.push('NEW SCORE RECORD');}
  if(newHeight){save.height=result.maxHeight;stamps.push('NEW HEIGHT RECORD');}
  if(newLine)save.line=result.longestLine;
  if(MEDALS.includes(result.medal))save.medals[result.medal]++;
  persist();
  $('resIssue').textContent=save.runs;
  $('resMode').textContent=MODES[mode].name.toUpperCase();
  $('resTitle').textContent=newHeight?'HIGHER THAN EVER!':newScore?'NEW PERSONAL BEST!':result.cleanLandings>=5?'STRONG RUN!':'ONE MORE?';
  $('resScore').textContent='0';resultCount={t:0,to:num(result.score)};
  $('resMedal').hidden=!result.medal;$('resMedal').className=result.medal||'';$('resMedal').textContent=(MEDAL_NAMES[result.medal]||'').toUpperCase();
  $('resStamps').replaceChildren(...stamps.map(t=>{const s=document.createElement('span');s.textContent=t;return s;}));
  const air=result.bestAir,tricks=air&&(Array.isArray(air.tricks)?air.tricks.map(t=>typeof t==='string'?t:t&&t.name).filter(Boolean).join(' '):air.tricks);
  $('resAir').textContent=air&&air.height>0?metres(air.height)+(tricks?' · '+tricks:''):metres(result.maxHeight);
  $('resLine').textContent=points(result.longestLine);$('resClean').textContent=points(result.cleanLandings)+(result.airs!=null?' / '+points(result.airs):'');$('resBails').textContent=points(result.bails);
  $('resTricks').textContent=runTricks.size;$('resCoping').textContent=copingBest?copingBest.text:'–';$('resBook').textContent=bookCount();
  $('resNote').replaceChildren(...retryNotes(result,previous).map(t=>{const s=document.createElement('span');s.textContent=t;return s;}));
  if(card.cleared)$('resStamps').prepend(Object.assign(document.createElement('span'),{className:'big',textContent:TIERS[card.tier].name.toUpperCase()+' CARD CLEARED!'}));
  const missing=card.done.filter(v=>!v).length,tierName=TIERS[card.tier].name.toUpperCase();
  $('rcTier').textContent='LINE CARD · '+tierName;fillGoals('rcGoals');
  $('rcNote').textContent=missing?`${missing} goal${missing>1?'s':''} short of ${tierName}`:card.tier<TIERS.length-1&&card.cleared?'Next up: '+TIERS[card.tier+1].name.toUpperCase():'All goals done';
  if(result.medal)setTimeout(()=>{if(ui==='results')call(audio,'Audio','ui','medal');},950);
  setUi('results');
}

/* ---------- Loop ---------- */
let renderSize='';
function resize(){
  [stageW,stageH]=stageSize();if(!stageW||!stageH)return;
  const size=[stageW,stageH,Math.min(devicePixelRatio||1,coarse?1.75:2)];
  if(render&&size.join()!==renderSize){renderSize=size.join();call(render,'Render','resize',...size);} // reallocating the canvas on every screen change costs a hitch
  updateSafeArea();layoutBoard();
}
function savePhoto(){
  photoWanted=false;
  try{$('world').toBlob(blob=>{if(!blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='heusi-rollerskate-2.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);},'image/png');}catch(error){warnOnce('Photo',error);}
}
function frame(now){
  requestAnimationFrame(frame);
  const dt=clamp((now-last)/1000,0,.25);last=Math.max(last,now); // real time, also on a janky display; only a stall is cut
  if(!sim||(ui==='menu'&&!photoWanted)){call(audio,'Audio','update',null,dt);return;}
  let frozen=false;
  if(ui==='playing'){
    const held=Math.min(hitstop,dt),free=dt-held;hitstop-=held;frozen=free<=0&&held>0; // the rest of the frame still moves
    if(free>0)stepSim(free*timeScale(free));
    if(sim.state.phase==='done'&&sim.state.result){if(resultTimer<=0)resultTimer=.7;resultTimer-=dt;if(resultTimer<=0)showResults(sim.state.result);}
  }
  const paused=ui==='paused'||ui==='menu';
  call(render,'Render','frame',sim.state,paused?0:dt,frozen);
  if(photoWanted)savePhoto();
  if(ui==='playing'){try{updateHud(dt);}catch(error){warnOnce('HUD',error);}}
  if(resultCount&&ui==='results'){resultCount.t+=dt;const k=clamp(resultCount.t/.9,0,1);$('resScore').textContent=points(resultCount.to*(1-Math.pow(1-k,3)));if(k===1)resultCount=null;}
  call(audio,'Audio','update',ui==='playing'?sim.state:null,dt);
}

/* ---------- Wiring ---------- */
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const panel=returnPanel||(ui==='paused'?'paused':ui==='results'?'results':null);
  if(panel&&e.code==='Tab'){
    const stops=[...$(panel).querySelectorAll('button,a[href],input')].filter(el=>el.offsetParent),first=stops[0],end=stops[stops.length-1],at=document.activeElement;
    if(first&&(e.shiftKey?at===first||at===$(panel):at===end)){e.preventDefault();(e.shiftKey?end:first).focus();}
    return;
  }
  if(ui==='playing'&&KEYS[e.code]){e.preventDefault();if(!e.repeat){heldKeys.add(e.code);tap(KEYS[e.code]);}return;}
  if(e.repeat)return;
  if(e.code==='Escape'){if(ui==='playing'||ui==='paused'||returnPanel){e.preventDefault();togglePause();}return;}
  if(e.code==='KeyB'){toggleMute();return;}
  if(returnPanel)return;
  if(e.code==='KeyR'&&(ui==='playing'||ui==='paused'||ui==='results')){start();return;}
  if((e.code==='Enter'||e.code==='NumpadEnter')&&(ui==='menu'||ui==='results')){
    const at=document.activeElement;if(at&&at.closest('button,a,input'))return; // native activation
    e.preventDefault();if(!$('startBtn').disabled)start();
  }
});
addEventListener('keyup',e=>{heldKeys.delete(e.code);});
addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&ui==='playing')setUi('paused');last=performance.now();applySound();});
addEventListener('resize',resize);
if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe($('stage'));

document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{selectMode(b.dataset.mode);persist();click();});
document.querySelectorAll('[data-character]').forEach(b=>b.onclick=()=>{selectCharacter(b.dataset.character);persist();click();});
$('startBtn').onclick=()=>start();
$('againBtn').onclick=()=>{if(performance.now()-resultsAt>350)start();};
$('menuBtn').onclick=()=>{if(performance.now()-resultsAt>350)toMenu();};
$('restartBtn').onclick=()=>start();$('resumeBtn').onclick=togglePause;$('pauseBtn').onclick=togglePause;$('quitBtn').onclick=quitRun;
for(const id of ['headerHelp','howBtn','pauseHelp'])$(id).onclick=()=>openPanel('help');
for(const id of ['settingsBtn','pauseSettings'])$(id).onclick=()=>openPanel('settings');
for(const b of document.querySelectorAll('.book-open'))b.onclick=openBook;
$('referenceBtn').onclick=()=>openPanel('reference');$('hallBtn').onclick=()=>openPanel('bests');
for(const id of ['closeHelp','closeHelpTop','closeSettings','closeReference','closeBests','closeBook'])$(id).onclick=closePanel;
$('soundButton').onclick=toggleMute;$('muteBtn').onclick=toggleMute;
$('photoBtn').onclick=()=>{photoWanted=true;};
$('musicVol').value=Math.round(save.music*100);$('fxVol').value=Math.round(save.fx*100);$('assistMode').checked=save.assist;
$('musicVol').oninput=e=>{save.music=e.target.value/100;applySound();persist();};
$('fxVol').oninput=e=>{save.fx=e.target.value/100;applySound();persist();};
$('fxVol').onchange=()=>click();
$('assistMode').onchange=e=>{save.assist=e.target.checked;persist();};

/* ---------- Boot ---------- */
if(TEST)window.__rs2={get sim(){return sim;},get render(){return render;},get audio(){return audio;},get ui(){return ui;},input:forced,start,dispatch,get slow(){return {left:slowT,count:slowCount};},state:()=>sim&&sim.state};
$('helpFlip').textContent=metres(FLIP_APEX);
if(RS2.Sim&&RS2.Sim.MEDALS)$('helpMedals').textContent=MEDALS.map(m=>MEDAL_NAMES[m]+' '+points(RS2.Sim.MEDALS[m])).join(', ');
selectMode(mode);selectCharacter(save.character);setUi('menu');
function boot(){
  try{
    if(RS2.Audio&&RS2.Audio.create)audio=RS2.Audio.create();else warnOnce('Audio.create is missing');
  }catch(error){warnOnce('Audio.create threw',error);}
  applySound();
  try{
    if(!RS2.Render||!RS2.Render.create)throw new Error('Render is missing');
    render=RS2.Render.create($('world'),{character:save.character,quality:(navigator.hardwareConcurrency||8)<=4?'low':'high'});
  }catch(error){
    console.error(error);$('startBtn').hidden=true;$('loadError').hidden=false;
    $('loadError').textContent='The ramp could not start. Enable WebGL and reload the page.';
    if(!TEST)return;
  }
  sim=makeSim();resize();
  if(sim&&render){call(render,'Render','reset',sim.state);call(render,'Render','frame',sim.state,0,false);} // compile shaders behind the shop
  $('startBtn').disabled=false;$('startBtn').firstElementChild.textContent='SKATES ON';
  last=performance.now();requestAnimationFrame(frame);
}
requestAnimationFrame(()=>setTimeout(boot,0));
})(typeof window!=='undefined'?window:globalThis);
