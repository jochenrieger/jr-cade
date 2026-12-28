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
  ruhm:{name:'90 Seconds of Fame',note:'90 seconds. Every metre counts.'},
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
function cleanName(value){
  if(typeof value!=='string')return '';
  return value.normalize().replace(/[\p{Cc}\p{Cf}<>]/gu,'').replace(/\s+/gu,' ').trim().slice(0,14).replace(/[\uD800-\uDBFF]$/,'');
}
const HELPS=['easy','real','pure'];
const save={playerName:'',score:{ruhm:0,hoehe:0,frei:0},height:0,line:0,tier:0,runs:0,medals:{bronze:0,silber:0,gold:0},music:.45,fx:.7,muted:false,help:'real',character:'male',mode:'ruhm',taught:{},shown:{},tricks:[]};
try{
  const raw=JSON.parse(localStorage.getItem(KEY)||'{}');
  for(const m in save.score)save.score[m]=Math.max(0,num(raw.score&&raw.score[m]));
  for(const m of MEDALS)save.medals[m]=Math.max(0,num(raw.medals&&raw.medals[m]));
  save.height=Math.max(0,num(raw.height));save.line=Math.max(0,num(raw.line));
  for(const k of ['music','fx'])if(Number.isFinite(raw[k]))save[k]=clamp(raw[k],0,1);
  if(typeof raw.muted==='boolean')save.muted=raw.muted;
  save.help=HELPS.includes(raw.help)?raw.help:raw.assist===false?'pure':'real'; // older saves hold a switch
  save.runs=Math.max(0,Math.floor(num(raw.runs)));
  if(Array.isArray(raw.tricks))save.tricks=[...new Set(raw.tricks.filter(id=>typeof id==='string'))];
  save.tier=clamp(Math.floor(num(raw.tier)),0,3);
  for(const k of ['taught','shown'])for(const id in raw[k]||{})save[k][id]=Math.max(0,num(raw[k][id]));
  save.playerName=cleanName(raw.playerName);
  if(raw.character==='female')save.character='female';
  if(MODES[raw.mode])save.mode=raw.mode;
}catch(error){/* blocked or broken storage: play without it */}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(save));}catch(error){/* private mode */}}

/* ---------- State ---------- */
let sim=null,render=null,audio=null;
let ui='boot',mode=save.mode,returnPanel=null,opener=null;
let pumpHelp=true,hitstop=0,last=0,shownScore=0,scoreGoal=0,scoreRate=0,resultTimer=0,photoWanted=false,soundUnlocked=false,resultCount=null,resultsAt=0;
const coarse=matchMedia('(pointer:coarse)').matches;
let touchUser=coarse||new URLSearchParams(location.search).has('touch');
document.body.classList.toggle('touch',touchUser);

/* ---------- Input ---------- */
const NAMES=['crouch','left','right','up','down','legs','grab','plant','grind','brake'];
const KEYS={Space:'crouch',ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',KeyA:'legs',KeyS:'grab',KeyD:'plant',KeyF:'grind',KeyX:'grind',ShiftLeft:'brake',ShiftRight:'brake'};
const heldKeys=new Set(),tapped=new Map(),touches=new Map(),forced={},input={};
for(const n of NAMES){forced[n]=false;input[n]=false;}
function readInput(){
  for(const n of NAMES)input[n]=!!forced[n];
  for(const code of heldKeys)input[KEYS[code]]=true;
  for(const t of touches.values())input[t.name]=true;
  for(const n of tapped.keys())input[n]=true; // a tap shorter than one frame still counts
  return input;
}
// A tap stays down until the sim has surely run a tick: at 120 Hz, in the slow beat and during the coping
// roll-in (ticks of up to 18 ms) a frame can hold none.
const TICK=1/50;
function tap(name){tapped.set(name,TICK);}
function stepSim(time){
  while(time>1e-6&&sim.state.phase!=='done'){
    const part=Math.min(time,.05);time-=part; // the sim caps a single step
    call(sim,'Sim','step',part,readInput());
    for(const [n,left] of tapped)if(left-part<=1e-9)tapped.delete(n);else tapped.set(n,left-part);
  }
  if(!quiet&&turning(sim.state))setQuiet(true); // before the takeoff speaks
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
  $('muteBtn').setAttribute('aria-pressed',String(save.muted));
  $('soundEnabled').checked=!save.muted;
}
function unlock(){
  call(audio,'Audio','unlock');
  if(!soundUnlocked&&ui==='menu')menuMusic();
  soundUnlocked=true;
}
function menuMusic(){call(audio,'Audio','music','menu');}
function toggleMute(){save.muted=!save.muted;applySound();unlock();persist();}
function click(kind){if(!soundUnlocked&&ui==='menu')unlock();if(soundUnlocked)call(audio,'Audio','ui',kind||'click');}

/* ---------- Screens ---------- */
function setUi(next){
  ui=next;clearInput();
  $('menu').hidden=next!=='menu';$('paused').hidden=next!=='paused';$('results').hidden=next!=='results';
  $('ghud').hidden=next!=='playing'&&next!=='paused';$('pauseBtn').hidden=next!=='playing';
  document.body.classList.toggle('playing',next!=='menu');document.body.classList.toggle('running',next==='playing');
  if(next==='paused')$('resumeBtn').focus();
  if(next==='results'){resultsAt=performance.now();$('results').scrollTop=0;$('results').focus({preventScroll:true});}
  resize();
}
function openPanel(id){
  opener=document.activeElement;
  if(ui==='playing')setUi('paused');
  if(ui==='paused'||ui==='results')$(ui).hidden=true;
  returnPanel=id;
  const el=$(id);el.hidden=false;el.tabIndex=-1;el.scrollTop=0;el.focus({preventScroll:true});click();
}
function closePanel(){
  if(!returnPanel)return false;
  $(returnPanel).hidden=true;returnPanel=null;
  if(ui==='paused'||ui==='results')$(ui).hidden=false;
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
  try{return RS2.Sim.create({mode,best:{height:save.height,score:save.score[mode]},help:save.help});}catch(error){warnOnce('Sim.create threw',error);return null;}
}
function start(value){
  const fromMenu=ui==='menu';
  if(value)selectMode(value);
  returnPanel=null;for(const id of ['help','settings','bests','book'])$(id).hidden=true;
  unlock();
  const next=makeSim();
  if(!next){$('loadError').hidden=false;$('loadError').textContent='The ramp is not ready yet. Reload the page.';return false;}
  sim=next;shownScore=scoreGoal=0;resultTimer=0;resultCount=null;
  pumpHelp=save.help!=='pure';resetHud();
  if(document.activeElement&&document.activeElement!==document.body)document.activeElement.blur();
  setUi('playing');last=performance.now();
  call(render,'Render','reset',sim.state,fromMenu);
  call(audio,'Audio','ui','start');call(audio,'Audio','music','run');
  persist();return true;
}
function toMenu(){
  beatT=hitstop=0;resultCount=null;clearOutro();
  sim=makeSim();call(render,'Render','reset',sim.state);
  setUi('menu');call(audio,'Audio','update',null,0);if(soundUnlocked)menuMusic();
  $('startBtn').focus({preventScroll:true});
}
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
let card=null,popTimer=0,cardToast='';
function resetCard(){
  card={tier:Math.min(save.tier,TIERS.length-1),done:[false,false,false],cleared:false,streak:0,facts:{air:0,spin:0,clean:0,combo:false,grind:0}};
  clearTimeout(popTimer);cardToast='';$('lcPop').hidden=true;$('lineCard').className='badge';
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
  cardToast=text;
}
function showToast(){
  $('lcPop').textContent=cardToast;cardToast='';$('lcPop').hidden=false;clearTimeout(popTimer);popTimer=setTimeout(()=>{$('lcPop').hidden=true;},1500);
}

/* ---------- A short slow beat on the ramp after every fifth clean landing in a row ---------- */
const BEAT={SCALE:.6,TIME:.22,EASE:.05,EVERY:5};
const calm=matchMedia('(prefers-reduced-motion:reduce)');
let beatT=0,timeRate=1,lastLanded=null;
function startBeat(ev){
  if(ev.quality==='clean'&&ev.height>=.25&&card.streak>0&&card.streak%BEAT.EVERY===0&&sim.state.mode==='ground'&&!calm.matches)beatT=BEAT.TIME;
}
function timeScale(dt){
  if(sim.state.mode!=='ground')beatT=0; // never in the air or on the coping
  if(beatT<=0)return 1;
  const ease=clamp(Math.min(BEAT.TIME-beatT+dt/2,beatT)/BEAT.EASE,0,1);
  beatT=Math.max(0,beatT-dt);
  return 1-(1-BEAT.SCALE)*ease;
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
  $('bestsTitle').textContent=save.playerName?save.playerName+'’s bests':'YOUR BESTS';
  $('bestsNote').textContent=rows.length?'Saved in this browser.':'Finish a run to set your first record.';
  $('bestsList').replaceChildren(...rows.map(([name,value])=>{
    const li=document.createElement('li');
    for(const [cls,text] of [['rank','★'],['name',name],['score',value]]){
      const span=document.createElement('span');span.className=cls;span.textContent=text;li.append(span);
    }
    return li;
  }));
}

/* ---------- HUD ---------- */
const textCache=new Map();
function setText(id,value){if(textCache.get(id)!==value){textCache.set(id,value);$(id).textContent=value;}}
function toggle(id,cls,on){const k=id+'.'+cls;if(textCache.get(k)!==on){textCache.set(k,on);$(id).classList.toggle(cls,on);}}
function show(id,on){if($(id).hidden===on)$(id).hidden=!on;}
let coachId='',lastRecord=-99,recordAir=false,coachBox=null,tags=[],crossPump=false,send=false,tucked=false,flipHint=-99,turn={},safe={top:0,right:0,bottom:0,left:0},lifeCount=-1,maxLives=3,quiet=false,heldLine=null;
const SKATE='<svg class="life" viewBox="0 0 32 32"><path d="M8 3h10v11l9 4v6H6V10z"/><circle cx="10" cy="27" r="4"/><circle cx="23" cy="27" r="4"/></svg>';

function resetHud(){
  textCache.clear();coachId='';lifeCount=-1;lastRecord=-99;recordAir=false;coachBox=null;tags=[];crossPump=false;send=false;tucked=false;flipHint=-99;turn={};$('needles').hidden=true;showing={};runShown={};lips=0;runTricks=new Set();copingBest=null;clearTimeout(lineTimer);$('lipLine').hidden=$('lipMeter').hidden=true;$('chase').hidden=true;
  for(const id of ['trickStrip','pumpChips','words','countdown','tags'])$(id).replaceChildren();
  $('timerBox').className='badge';$('coachBubble').hidden=true;
  clearOutro();resetCard();beatT=hitstop=0;timeRate=1;lastLanded=null;heldLine=null;setQuiet(false);$('loadHint').hidden=save.runs>=3;
  const lives=sim.state.lives;if(lives!=null)maxLives=lives;
}
// A quiet air: from the first turn to the landing only the needle speaks. The rest waits for one composed line.
function turning(s){return s.mode==='air'&&!!(s.spin&&s.spin.dir||s.flip&&s.flip.dir||(input.left||input.right)&&!input.grind&&!input.plant&&!(s.lip&&s.lip.pending));}
function clearPops(){clearTags();for(const id of ['trickStrip','pumpChips','words'])$(id).replaceChildren();}
function setQuiet(on){quiet=on;toggle('ghud','quiet',on);if(on){clearPops();$('lipLine').hidden=true;}}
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
  if(quiet)return 'AIRBORNE';
  if(s.mode==='air')return s.spin&&s.spin.rate||s.flip&&s.flip.rate?'LET GO TO STOP':'HOLD ← → TO SPIN';
  if(s.mode!=='ground')return onCoping(s)?'COPING':'OUCH';
  const hint=s.coach&&s.coach.id,rising=Math.abs(s.s)>RS2.Sim.RAMP.FLAT&&s.u*s.s>0;
  if(hint==='crouch')return 'GET LOW';
  if(num(s.pumpWindow)>.3)return 'EXTEND NOW';
  if(rising||hint==='extend')return s.leg>.7?'STAY TALL':'GET READY';
  return 'GET LOW';
}
const COUNT_UP=.14;
function updateHud(dt){
  const s=sim.state,air=s.mode==='air',busy=quiet||onCoping(s);
  if(quiet&&!air)setQuiet(false);
  const target=num(s.score);
  if(target!==scoreGoal){scoreGoal=target;scoreRate=Math.abs(target-shownScore)/COUNT_UP;}
  if(!outro)shownScore=shownScore<target?Math.min(target,shownScore+scoreRate*dt):Math.max(target,shownScore-scoreRate*dt);
  setText('gScore',points(shownScore));
  if(!busy)setText('gPending',s.pending>=1?'+'+points(s.pending):'');
  setText('gMult',multText(s.mult));toggle('gMult','hot',s.mult>=3);show('gFakie',!!s.fakie&&s.phase!=='ready'&&!air&&!onCoping(s));
  $('hypeFill').style.transform=`scaleX(${clamp(num(s.hype),0,1).toFixed(3)})`;
  const hype=String(Math.round(num(s.hype)*100));if(textCache.get('hype')!==hype){textCache.set('hype',hype);$('hypeBar').setAttribute('aria-valuenow',hype);}

  if(s.lives!=null){
    if(lifeCount!==s.lives){lifeCount=s.lives;$('gTimer').innerHTML=SKATE.repeat(maxLives);[...$('gTimer').children].forEach((el,i)=>el.classList.toggle('gone',i>=s.lives));}
    setText('gTimerLabel','LIVES');
  }else if(s.timeLeft!=null){
    const ending=s.phase==='ending'||s.timeLeft<=0;
    setText('gTimer',ending?'LAST TRICK':String(Math.ceil(s.timeLeft)));setText('gTimerLabel',ending?'BRING IT HOME':'SECONDS');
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

  const chasing=mode==='ruhm'&&save.score.ruhm>0&&s.timeLeft!=null&&s.timeLeft<=10&&s.phase!=='ready';
  if(cardToast&&!busy)showToast();
  updateCoach(s,chasing,dt);lipMeter(s);
  show('readyPrompt',s.phase==='ready');
  if(s.phase==='ready'){setText('readyName',save.playerName);setText('readyText',touchUser?'PUMP: DROP IN':'SPACE: DROP IN');show('readyKey',!touchUser);}

  show('chase',chasing);
  if(chasing){const gap=Math.round(num(s.score))-save.score.ruhm;setText('chase',gap>0?'NEW BEST +'+points(gap):points(1-gap)+' TO BEAT BEST');toggle('chase','won',gap>0);}

  if(air&&s.tuck>.5&&(num(s.spin?.rate)||num(s.flip?.rate)))tucked=true; // tucked while it turns
  needles(s,air);
  moveTags(dt);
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
const onCoping=s=>!!(s.lip&&s.lip.kind),onPlates=s=>onCoping(s)&&!!TRICKS[s.lip.trick]&&TRICKS[s.lip.trick].family==='slide';
let runTricks=new Set(),copingBest=null,lineTimer=0,lips=0;
function padLabels(s,air){
  let up=air?canFlip(s)?'FLIP':'':'CARVE',down=up,left=air?'SPIN':'180',right=left;
  if(onCoping(s)){
    const {kind,trick}=s.lip;up=down=left=right='';
    if(onPlates(s)){up=trick==='backslide'?'':'BACKSLIDE';down=trick==='fastslide'?'':'FASTSLIDE';left=trick==='fsslide'?'':'FS SLIDE';right=trick==='bsslide'?'':'BS SLIDE';}
    else if(kind==='grind'){up=trick==='axle'||trick==='fiveo'?'5-0':'AXLE';down=trick==='soul'?'':'SOUL';
    }else if(trick==='invert')up='DEATH DROP';
    else if(trick==='rock')left=right='ROCK N’ ROLL';
  }else if(s.lip&&s.lip.pending){ // a coping key is armed: the arrows already belong to it
    up=down=left=right='';
    if(s.lip.pending==='slide'){up='BACKSLIDE';down='FASTSLIDE';right='BS SLIDE';}else if(s.lip.pending==='grind'){up='AXLE';down='SOUL';}
  }else if(air&&(s.legTrick||input.legs&&!input.grab)){up='STRAIGHT LEG';down='ZEN';}
  else if(air&&input.grab){up='LIU KANG';down='METHOD';}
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
  toggle('lipMeter','green',!!l.inGreen);
  const key=l.kind!=='grind'?'plant':onPlates(s)?'legs':'grind',hint=timed&&l.trick!=='deathdrop'&&l.trick!=='handplant'&&!(save.taught.exit>=3)&&$('coachBubble').hidden; // one hint at a time
  show('lipHint',hint);if(hint)setText('lipHint',l.inGreen?'LET GO!':'release '+keyName(key)+' in green');
}
function keyName(action){return touchUser?{crouch:'PUMP',tuck:'TUCK'}[action]||action.toUpperCase():{crouch:'SPACE',tuck:'SPACE',legs:'A',grab:'S',plant:'D',grind:'F'}[action];}
const EXITS={perfekt:['PERFECT EXIT','perfect'],early:['EARLY',''],sketchy:['SKETCHY','bad'],hop:['HOP','perfect'],auto:['AUTO','']};
function lipLine(ev){
  const names=(ev.names&&ev.names.length?ev.names:[ev.name]).filter(Boolean),far=ev.kind==='grind'&&ev.length>=.1?' · '+metres(ev.length):'',text=names.map((n,i)=>i?n.replace(/^Fakie /,''):n).join(' + ')+far;
  if(!copingBest||num(ev.points)>copingBest.points)copingBest={text,points:num(ev.points)};
  holdLine(text,ev.points);
  if(!quiet)showLine(...(ev.exit==='auto'&&ev.kind!=='grind'?[]:EXITS[ev.exit]||[]));
  if(ev.exit!=='hop')heldLine=null; // a hop goes on: its landing tells the whole line
}
// One line for a coping visit, a turned air or both: names, points, grade.
function holdLine(text,value){heldLine={names:[...(heldLine?heldLine.names:[]),text],points:(heldLine?heldLine.points:0)+num(value)};}
function showLine(grade='',cls=''){
  if(recordAir){recordAir=false;[grade,cls]=recordGrade(grade,cls);}
  $('lipNames').textContent=heldLine.names.join(' + ');$('lipPoints').textContent=heldLine.points>0?'+'+points(heldLine.points):'';
  $('lipExit').textContent=grade;$('lipExit').className=cls;$('lipExit').hidden=!grade;
  $('lipLine').hidden=false;clearTimeout(lineTimer);lineTimer=setTimeout(()=>{$('lipLine').hidden=true;},1700);
}
const recordGrade=(grade,cls)=>cls==='bad'?['RECORD! '+grade,cls]:['RECORD!','perfect'];
function markRecord(small){
  if($('lipLine').hidden){recordWord(small);return;}
  const el=$('lipExit');[el.textContent,el.className]=recordGrade(el.textContent,el.className);el.hidden=false;
}

/* ---------- Trick book: every trick the sim knows, ticked once landed ---------- */
const FAMILIES=[['grind','Grinds'],['slide','Slides'],['stall','Stalls'],['plant','Plants'],['air','Leg tricks'],['grab','Grabs'],['spin','Spins'],['flip','Flips']];
// {action} becomes the key or the touch button.
const HOW={
  fifty:'Hold {grind} at the coping',axle:'↑ in a grind',fiveo:'↑, then ↑ again in a grind',soul:'↓ in a grind',
  fsslide:'Hold {legs} at the coping',bsslide:'→ in a slide',backslide:'↑ in a slide',fastslide:'↓ in a slide',fsstall:'Tap {legs} at the coping',
  rock:'Tap {grind} at the coping, from below',rocknroll:'← or → during a Rock to Fakie',toestall:'Tap {grind} at the coping, out of an air',
  handplant:'Tap {plant} at the coping, from below',invert:'Hold {plant} at the coping, let go in green',deathdrop:'↑ during an Invert, in green',
  safety:'Hold {grab} in the air',liukang:'Hold {grab}, then ↑ in the air',method:'Hold {grab}, then ↓ in the air',cannonball:'Tuck with {tuck}, then hold {grab}',
  straddle:'Hold {legs} in the air',straightleg:'Hold {legs}, then ↑ in the air',zen:'Hold {legs}, then ↓ in the air',
  spin180:'Tap ← or → in the air',spin360:'Hold ← or →, let go in green',spin540:'Hold ← or → longer, or tuck with {tuck}',spin720:'Hold ← or → and tuck, higher',spin900:'Hold ← or → and tuck, near the top height',spin1080:'Hold ← or → from the lip and tuck, top height',
  backflip:'Hold ↑ in a high air, let go in green',frontflip:'Hold ↓ in a high air, let go in green',backflip2:'Hold ↑ and tuck with {tuck}, higher',frontflip2:'Hold ↓ and tuck with {tuck}, higher',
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
  {id:'arrows',need:'lip',coping:true,when:()=>save.taught.grind>0,text:s=>onPlates(s)?'Change the slide':'Change the grind',key:s=>onPlates(s)?'→ ↑ ↓':'↑ ↓',doing:()=>input.up||input.down||input.left||input.right},
  {id:'plant',need:'lip',when:()=>save.taught.grind>0,text:()=>'At the top, let go in green',key:()=>'PLANT HOLD',doing:()=>input.plant},
  {id:'turn',need:'pivot',text:()=>'Tap for a quick 180',key:()=>'← →',doing:s=>s.pivot.active||RS2.Sim.rampPoint(s.s).y>1.8},
  {id:'spinhold',need:'spin',air:true,text:()=>'Spin. Let go to stop',key:()=>'← → HOLD',doing:s=>input.left||input.right||s.spin.dir!==0},
  {id:'needle',need:'spin',air:true,when:()=>save.taught.spinhold>=LESSON_DONE,text:()=>'Let go with the needle in green',key:()=>'← → HOLD'},
  {id:'spintuck',need:'spin',air:true,when:()=>save.taught.spinhold>=LESSON_DONE,text:()=>'Tuck a spin: faster, harder to stop',key:()=>'← → + TUCK'},
  {id:'fliphold',need:'flip',air:true,when:s=>canFlip(s)&&!s.spin.dir&&save.taught.spinhold>=LESSON_DONE,text:()=>'Flip. Let go to stop',key:()=>'↑ HOLD',doing:s=>input.up||input.down||s.flip.dir!==0||s.spin.dir!==0||s.vel.y<0},
  {id:'letters',need:'legTrick',air:true,when:s=>s.apex>=1&&save.taught.spinhold>=LESSON_DONE,text:()=>'Hold a trick, let go to land',key:()=>'LEGS · GRAB',doing:s=>input.legs||input.grab||s.spin.dir!==0||s.flip.dir!==0||s.vel.y<0},
  {id:'pop',need:'cue',assist:true,text:()=>'Right at the lip to pop',key:()=>'PUMP RELEASE'},
  {id:'soft',need:'cue',air:true,assist:true,text:()=>'Just before touchdown',key:()=>'TUCK PRESS',doing:s=>input.crouch||s.spin?.dir||s.flip?.dir},
];
const LESSON_DONE=2,LESSON_SHOWN=10,LESSON_RUN=3,LESSON_TIME=4;
let showing={},runShown={};
function climbing(s){return Math.abs(s.s)>RS2.Sim.RAMP.FLAT&&s.u*s.s>0;}
function learned(id){save.taught[id]=(save.taught[id]||0)+1;if(save.taught[id]<=LESSON_DONE)persist();}
function lesson(){return LESSONS.find(l=>!!l.air===(sim.state.mode==='air')&&!!l.coping===(sim.state.mode==='grind')&&(l.id===showing.id&&!(save.taught[l.id]>=LESSON_DONE)||!(runShown[l.id]>=LESSON_RUN)&&(!l.when||l.when(sim.state))&&(!l.need||l.need in sim.state)&&(!l.assist||pumpHelp)&&!(save.taught[l.id]>=LESSON_DONE)&&!(save.shown[l.id]>=LESSON_SHOWN)));}
function updateCoach(s,chasing,dt){
  const bubble=$('coachBubble'),air=s.mode==='air',small=stageW<=700||innerHeight<=500;
  let hint=null;
  if(showing.mode!==s.mode)showing={mode:s.mode};
  if(s.phase==='run'&&!quiet&&!(onCoping(s)&&s.lip.inGreen)&&(!s.fakie||air||onCoping(s))&&(air||s.mode==='ground'||s.mode==='grind')&&!chasing&&!(s.timeLeft!=null&&s.timeLeft<=5)&&!(small&&!$('lcPop').hidden)){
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
  $('coachKey').textContent=touchUser?hint.key:hint.key.replace(/PUMP|TUCK/,'SPACE').replace('GRIND','F').replace('PLANT','D').replace('LEGS','A').replace('GRAB','S');
  const r=bubble.getBoundingClientRect(),stage=$('stage').getBoundingClientRect();
  coachBox={l:r.left-stage.left,r:r.right-stage.left,t:r.top-stage.top,b:r.bottom-stage.top};
}
function teach(ev){
  if(ev.type==='pump'){if(ev.gain>0&&ev.quality!=='auto'&&ev.quality!=='falsch')learned('pump');if(ev.quality==='perfekt')learned('zone');}
  else if(ev.type==='pivot')learned('turn');
  else if(ev.type==='takeoff'){tucked=false;if(ev.pop)learned('pop');}
  else if(ev.type==='lipVariant'){if(sim.state.mode==='grind')learned('arrows');}
  else if(ev.type==='lipEnd'){if(ev.kind!=='stall'){learned(ev.kind);if(ev.exit==='perfekt')learned('exit');}}
  else if(ev.type==='land'){const r=ev.rotation||{};if(r.yaw>=180){if(ev.clean&&save.taught.spinhold>=LESSON_DONE)learned('needle');learned('spinhold');}if(r.yaw>=360&&tucked)learned('spintuck');if(r.flips>=1)learned('fliphold');if(ev.grab)learned('letters');if(ev.absorb)learned('soft');}
}

/* ---------- Landing needle: where the turn would stop if the key were let go now, on a ring of landing positions ---------- */
const FLIP_APEX=num(RS2.Sim&&RS2.Sim.TUNING&&RS2.Sim.TUNING.FLIP_MIN_APEX)||1.5;
const canFlip=s=>s.apex>=FLIP_APEX;
const RINGS={spin:[180,'spinRing','spinNeedle','spinAt','spinCount'],flip:[360,'flipRing','flipNeedle','flipAt','flipCount']};
const tuning=(k,v)=>num(RS2.Sim&&RS2.Sim.TUNING&&RS2.Sim.TUNING[k])||v,CLEAN=tuning('CLEAN',16),SKETCHY=tuning('SKETCHY',36);
for(const k in RINGS)for(const [cls,arc] of [['ok',SKETCHY],['good',CLEAN]]){const el=$(RINGS[k][1]).querySelector('.ring-'+cls);el.style.strokeDasharray=2*arc+' '+(RINGS[k][0]-2*arc);el.style.strokeDashoffset=arc;}
// One ring per axis: landing positions as arcs, a dot for the rider now, the needle where the turn stops if the key is let go now.
function ring(k,q,clockwise){
  const [unit,box,needle,dot,count]=RINGS[k],on=q.dir!==0;show(box,on);if(!on){delete turn[k];return false;}
  const way=clockwise?1:-1;
  $(needle).style.transform=`rotate(${(way*q.stop).toFixed(1)}deg)`;$(dot).style.transform=`rotate(${(way*q.done).toFixed(1)}deg)`;
  if($(box).dataset.grade!==q.grade)$(box).dataset.grade=q.grade;
  const n=Math.max(0,Math.round(q.stop/unit)); // the landing the needle points at, so number and colour judge the same turn
  setText(count,n?k==='flip'?'×'+n:String(n*180):k==='flip'?'FLIP':clockwise?'↻':'↺');
  toggle(count,'way',!n&&k==='spin');if(turn[k]!==undefined&&n>turn[k])$(count).animate([{scale:1.5},{scale:1}],{duration:150,easing:'ease-out'});turn[k]=n;
  return true;
}
function needles(s,air){
  const on=air&&s.spin&&s.flip&&(s.spin.dir||s.flip.dir);show('needles',!!on);if(!on){turn={};return;}
  ring('spin',s.spin,s.spin.dir<0);ring('flip',s.flip,s.flip.dir*s.wall*(s.fakie?-1:1)<0); // the flip ring turns the way the rider does on screen
  // Below the rider, or above when the pads are in the way. The apex tag sits beside.
  const box=$('needles'),c=riderPoint(0),up=riderPoint(1.15),reach=Math.max(30,Math.abs(c.y-up.y)),w=box.offsetWidth,h=box.offsetHeight,low=stageH-safe.bottom-h-6;
  if(turn.above===undefined)turn.above=c.y+reach>low;else if(!turn.above&&c.y+reach>low+20)turn.above=true;
  const edge=stageW<=700?$('hmNow').getBoundingClientRect().left-$('stage').getBoundingClientRect().left:0,wide=edge>stageW/2?edge:stageW; // clear of the height value on phones
  const x=clamp(c.x-w/2,6,Math.max(6,wide-w-6)),y=clamp(turn.above?c.y-reach-h:c.y+reach,safe.top+6,Math.max(safe.top+6,low));
  box.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}
// Why a landing was not clean, in the words of the landing model.
function landingFault(ev){
  const off=Math.max(num(ev.spinErr),num(ev.flipErr));
  return ev.turning?'STILL TURNING':off>CLEAN?Math.round(off)+'° OFF':input.grab||input.legs?'STILL HOLDING '+keyName(input.grab?'grab':'legs'):'STILL TUCKED';
}
function bailFault(ev){
  if(ev.reason==='rotation'){const s=sim.state,off=(a,unit)=>{const d=Math.abs(num(a))*180/Math.PI%unit;return Math.min(d,unit-d);};return Math.round(Math.max(off(s.yaw,180),off(s.pitch,360)))+'° OFF';}
  return {grab:'LET GO BEFORE YOU LAND',tuck:'STILL TUCKED',lip:'HELD TOO LONG'}[ev.reason]||'';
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
  const p=riderPoint(0),body=riderBox(),side=p.x>stageW/2?-1:1; // always toward the middle, clear of the wall and the body
  tags.forEach((t,i)=>{
    const x=clamp(side<0?body.l-t.w:body.r,6,Math.max(6,stageW-t.w-6)),y=clamp(p.y-t.h/2+i*(t.h+5),safe.top+6,Math.max(safe.top+6,stageH-safe.bottom-t.h-6));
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

const WORD_COLORS={good:'#c3ea2c',big:'#e8315f',warn:'#f6b64a',air:'#3fc4cc'};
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
  for(const id of ['heightMeter','lineCard','gMult','lcPop','lipMeter','lipLine','needles']){const r=$(id).getBoundingClientRect();if(r.width)taken.push({l:r.left-stage.left,r:r.right-stage.left,t:r.top-stage.top,b:r.bottom-stage.top});}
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
function nameFlash(){$('lipName').parentElement.animate([{background:'#f6b64a'},{background:'#f6b64a',offset:.6},{}],{duration:450});}
const pick=list=>list[Math.floor(Math.random()*list.length)];
function hud(ev){
  const impact=clamp(num(ev.impact),0,1),small=stageW<=700?.85:1;
  if(ev.type==='land'||ev.type==='bail')document.querySelectorAll('#words .height-tag').forEach(el=>el.remove());
  switch(ev.type){
    case 'dropin':countRun();persist();word('DROP IN!','good',.95*small,{slant:-12,time:.65});break;
    case 'pump':chip(ev);if(ev.quality==='perfekt')crossPump=true;break;
    case 'takeoff':
      lips++;crashed=false;
      $('trickStrip').replaceChildren();send=crossPump&&ev.pop==='perfekt';if(quiet)break;
      if(ev.pop)riderTag(ev.pop==='perfekt'?'PERFECT POP'+(ev.bonus>=.05?' '+speedText(ev.bonus):''):'POP!',ev.pop==='perfekt'?'perfect':'');
      else if(ev.predictedApex>1)word('WHOOSH!','air',.7*small,{plain:true,time:.7});break;
    case 'lastTrick':if(!crashed&&sim.state.mode!=='air'){cover=null;coverWanted=false;}break; // only an air still running at zero may keep its picture
    case 'apex':if(sim.state.phase==='ending'||sim.state.timeLeft!=null&&sim.state.timeLeft<=4)coverWanted=true;if(!quiet)heightTag(ev);break;
    case 'trick':{if(quiet||onCoping(sim.state))break;const el=document.createElement('div'),n=document.createElement('small');el.className='trick';el.textContent=ev.name||'';n.textContent='+'+points(ev.points);el.append(n);const strip=$('trickStrip');while(strip.children.length>5)strip.firstElementChild.remove();strip.append(el);break;}
    case 'pivot':riderTag('180','',.55);break;
    case 'flipBlocked':
      if(quiet||sim.state.time-flipHint<6)break;
      flipHint=sim.state.time;riderTag('FLIPS NEED '+metres(ev.need),'info',1.1);break;
    case 'land':{
      const turned=quiet||!!(ev.rotation&&(ev.rotation.yaw||ev.rotation.flips)),full=send&&ev.absorb==='perfekt',names=(ev.tricks||[]).map(t=>typeof t==='string'?t:t&&t.name).filter(Boolean).join(' ');
      crossPump=send=false;lastLanded=num(ev.height);landingWord=null;clearTags();setQuiet(false);
      if(onCoping(sim.state)){$('trickStrip').replaceChildren();if(names)holdLine(names,ev.points);break;} // the coping has the stage, its line tells the air too
      if(turned){
        clearPops();holdLine((names?names+' · ':'')+metres(ev.height),ev.points);
        showLine(...(ev.quality!=='clean'?['SKETCHY '+landingFault(ev),'bad']:[full?'FULL SEND!':ev.absorb==='perfekt'?'PERFECT +10%':'CLEAN!','perfect']));heldLine=null;break;
      }
      heldLine=null;
      if(ev.absorb&&!full)riderTag(ev.absorb==='perfekt'?'PERFECT LANDING +10%':'SOFT LANDING',ev.absorb==='perfekt'?'perfect':'');
      if(full){word('FULL SEND!','big',1.15*small,{time:1.2});if(recordAir){recordAir=false;recordWord(small);}}
      else if(ev.quality!=='clean'){riderTag('SKETCHY '+landingFault(ev),'sketchy',1.5);if(recordAir){recordAir=false;recordWord(small);}}
      else landWord(impact>.6?'WHAM!':impact>.35?'BAM!':'NAILED IT!',impact>.6?'big':'good',(.75+impact*.6)*small);
      flyTotal(ev);break;
    }
    case 'bail':if(sim.state.phase!=='run')crashed=coverWanted=true;setQuiet(false); // the crash replaces the picture from the apex
      heldLine=null;clearTags();recordAir=send=crossPump=false;lastLanded=null;$('trickStrip').replaceChildren();if(bailFault(ev))riderTag(bailFault(ev),'bail',1.5);word(pick(['OUCH!','SPLAT!']),'big',(1+impact*.4)*small,{time:1.1});break;
    case 'lipStart':
      lips++;crashed=false;clearPops();show('lipLine',false);if(ev.perfect)nameFlash();break;
    case 'lipVariant':$('lipName').animate([{scale:1.18},{scale:1}],{duration:180,easing:'ease-out'});if(ev.bonus>0||ev.perfect&&sim.state.lip.kind==='stall'&&ev.trick!=='rocknroll')nameFlash();break;
    case 'lipEnd':lipLine(ev);break;
    case 'record':
      if(sim.state.time-lastRecord<=12)break;
      lastRecord=sim.state.time;
      if(sim.state.mode==='air'||onCoping(sim.state))recordAir=true;else markRecord(small); // records wait for the landing or the exit
      break;
    case 'mult':$('gMult').animate([{scale:1},{scale:1.6},{scale:.9},{scale:1}],{duration:150,easing:'ease-out'});break;
    case 'time':if(ev.left<=5&&ev.left>0){const b=document.createElement('b');b.textContent=ev.left;$('countdown').replaceChildren(b);setTimeout(()=>b.remove(),950);call(audio,'Audio','ui','tick');}break;
    case 'finish':commitResult(ev.result);if(sim.state.phase==='outro')beginOutro(ev.result);else resultTimer=.7;break;
    case 'pose':if(outro){outro.poseAt=outro.t;if(!cover)outro.shotAt=outro.t+OUTRO.SHOT;tellOutro('pose');}break;
  }
}
function dispatch(ev){
  call(render,'Render','event',ev,sim.state);call(audio,'Audio','event',ev,sim.state);
  if(ev.type==='land')landed((ev.tricks||[]).map(trickId));else if(ev.type==='lipEnd')landed((ev.names||[]).map(trickId));
  try{cardEvent(ev);}catch(error){warnOnce('Line card',error);}
  try{teach(ev);}catch(error){warnOnce('Coach '+ev.type,error);}
  try{hud(ev);}catch(error){warnOnce('HUD '+ev.type,error);}
  if((ev.type==='land'||ev.type==='bail')&&ev.impact>.5)hitstop=Math.max(hitstop,.03+.03*clamp((ev.impact-.5)/.5,0,1));
  if(ev.type==='land')startBeat(ev);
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
// Bests are written once per run, at the moment the score locks.
let committed=null,counted=false;
function countRun(){if(!counted){counted=true;save.runs++;}} // the run's number is the issue number everywhere
function commitResult(result){
  if(committed)return committed;
  countRun();
  const previous={score:save.score[mode],height:save.height},stamps=[];
  const newScore=result.score>save.score[mode],newHeight=result.maxHeight>save.height;
  if(newScore){save.score[mode]=Math.round(result.score);stamps.push('NEW SCORE RECORD');}
  if(newHeight){save.height=result.maxHeight;stamps.push('NEW HEIGHT RECORD');}
  if(result.longestLine>save.line)save.line=result.longestLine;
  if(MEDALS.includes(result.medal))save.medals[result.medal]++;
  persist();
  return committed={newScore,newHeight,stamps,notes:retryNotes(result,previous)};
}
const mainValue=result=>num(mode==='hoehe'?result.maxHeight:result.score),mainText=v=>mode==='hoehe'?metres(v):points(v);
function showResults(result){
  if(ui==='results')return;
  const {newScore,newHeight,stamps,notes}=commitResult(result),told=!!(outro&&outro.count);
  if(told)endCount();
  $('resIssue').textContent=save.runs;
  $('resMode').textContent=MODES[mode].name.toUpperCase();
  const headline=newHeight?'HIGHER THAN EVER':newScore?'NEW PERSONAL BEST':result.cleanLandings>=5?'STRONG RUN':'ONE MORE';
  $('resTitle').textContent=headline+(save.playerName?', '+save.playerName:'')+(headline==='ONE MORE'?'?':'!');
  $('resScore').textContent=mainText(told?mainValue(result):0);resultCount=told?null:{t:0,to:mainValue(result)};
  $('resScoreLabel').textContent=mode==='hoehe'?'HIGHEST AIR · '+points(result.score)+' PTS':'SCORE';
  $('resMedal').hidden=!result.medal;$('resMedal').className=result.medal||'';$('resMedal').textContent=(MEDAL_NAMES[result.medal]||'').toUpperCase();
  $('resStamps').replaceChildren(...stamps.map(t=>{const s=document.createElement('span');s.textContent=t;return s;}));
  const air=result.bestAir,tricks=air&&(Array.isArray(air.tricks)?air.tricks.map(t=>typeof t==='string'?t:t&&t.name).filter(Boolean).join(' '):air.tricks);
  $('resAir').textContent=air&&air.height>0?metres(air.height)+(tricks?' · '+tricks:''):metres(result.maxHeight);
  $('resLine').textContent=points(result.longestLine);$('resClean').textContent=points(result.cleanLandings)+(result.airs!=null?' / '+points(result.airs):'');$('resBails').textContent=points(result.bails);
  $('resTricks').textContent=runTricks.size;$('resCoping').textContent=copingBest?copingBest.text:'–';$('resBook').textContent=bookCount();
  $('resNote').replaceChildren(...notes.map(t=>{const s=document.createElement('span');s.textContent=t;return s;}));
  if(card.cleared)$('resStamps').prepend(Object.assign(document.createElement('span'),{className:'big',textContent:TIERS[card.tier].name.toUpperCase()+' CARD CLEARED!'}));
  const missing=card.done.filter(v=>!v).length,tierName=TIERS[card.tier].name.toUpperCase();
  $('rcTier').textContent='LINE CARD · '+tierName;fillGoals('rcGoals');
  $('rcNote').textContent=missing?`${missing} goal${missing>1?'s':''} short of ${tierName}`:card.tier<TIERS.length-1&&card.cleared?'Next up: '+TIERS[card.tier+1].name.toUpperCase():'All goals done';
  if(result.medal&&!told)setTimeout(()=>{if(ui==='results')call(audio,'Audio','ui','medal');},950);
  $('resCover').hidden=$('saveCover').hidden=!cover;
  setUi('results');
  if(outro)riseResults(told);
}

/* ---------- Outro: the crowd prints the cover, the score counts up, the results grow out of both ---------- */
const OUTRO={SHOT:.45,DEAF:.6,COUNT_AT:.4,COUNT:1.2,CALM:2},COVER_W=720,COVER_H=900,COVER_TOP=214; // the title band sits above the picture
let outro=null,cover=null,coverWanted=false,crashed=false; // cover: one 2D canvas, drawn right after a render. Each late apex or the crash overwrites it, the lock letters it once
const FLIGHTS=[['tallyScore','resScore'],['tallyMedal','resMedal'],['coverPanel','coverSlot']];
function clearOutro(){
  if(render&&typeof render.outro==='function')call(render,'Render','outro',null);
  outro=cover=committed=null;coverWanted=crashed=counted=false;document.body.classList.remove('outro');
  $('outro').hidden=$('tally').hidden=$('coverPanel').hidden=$('resCover').hidden=true;$('outro').className='';
  for(const [from,to] of FLIGHTS){for(const a of $(from).getAnimations())a.cancel();$(to).style.visibility='';}
  for(const id of ['coverPanel','coverSlot','tallyMedal','tallyStamps'])$(id).replaceChildren();
}
function tellOutro(stage){
  if(render&&typeof render.outro==='function')call(render,'Render','outro',{stage,medal:outro.result.medal||null,best:outro.best,bailed:crashed,mode,issue:save.runs});
}
function beginOutro(result){
  const {newScore,newHeight}=committed;
  outro={t:0,result,best:mode==='hoehe'?newHeight:newScore,poseAt:null,count:null,slapped:false};
  clearInput();document.body.classList.add('outro');$('outro').hidden=false;$('outro').classList.toggle('calm',calm.matches);
  tellOutro('lock');
  if(calm.matches){if(!cover)coverWanted=true;startCount();endCount();}
}
// Players press the pump right after a landing: the first moment after the lock skips nothing.
function skipOutro(){if(outro&&outro.t>=OUTRO.DEAF&&ui==='playing'&&sim.state.phase==='outro')call(sim,'Sim','skipOutro');}
function updateOutro(dt){
  outro.t+=dt;
  if(outro.shotAt&&!cover&&outro.t>=outro.shotAt){outro.shotAt=0;coverWanted=true;} // fists are up: the next rendered frame is the cover
  if(cover&&!outro.slapped){outro.slapped=true;letterCover();$('coverPanel').replaceChildren(cover);$('coverPanel').hidden=false;if(!calm.matches)call(audio,'Audio','ui','stamp');}
  if(outro.poseAt!=null&&!outro.count&&outro.t>=outro.poseAt+OUTRO.COUNT_AT)startCount();
  if(outro.count&&!outro.count.done)stepCount(dt);
  if(calm.matches&&outro.t>=OUTRO.CALM)skipOutro();
}
function startCount(){
  const to=mainValue(outro.result);outro.count={t:0,to,medal:-1,done:false};
  $('tally').hidden=false;$('tallyNote').textContent='';
  $('tallyLabel').textContent=mode==='hoehe'?'HIGHEST AIR':'SCORE';$('tallyScore').textContent=mainText(0);
  if(!to)endCount();
}
function stepCount(dt){
  const c=outro.count,table=RS2.Sim.MEDALS||{},won=MEDALS.indexOf(outro.result.medal);c.t+=dt;
  const k=clamp(c.t/OUTRO.COUNT,0,1),value=c.to*(1-(1-k)**2);$('tallyScore').textContent=mainText(value);
  while(c.medal<won&&(k===1||value>=num(table[MEDALS[c.medal+1]])))stampMedal(++c.medal,won);
  if(k===1)endCount();
}
function stampMedal(i,won){
  const el=document.createElement('b');el.className=MEDALS[i];el.textContent=MEDAL_NAMES[MEDALS[i]].toUpperCase();el.style.rotate=[-14,-3,0][i-won+2]+'deg';
  $('tallyMedal').append(el);call(audio,'Audio','ui',i===won?'medal':'stamp');
}
function endCount(){
  const c=outro.count,result=outro.result,bronze=num((RS2.Sim.MEDALS||{}).bronze);if(c.done)return;c.done=true;
  $('tallyScore').textContent=c.to?mainText(c.to):'ONE MORE?';if(!c.to)$('tallyLabel').textContent='';
  if(result.medal&&c.medal<MEDALS.indexOf(result.medal)){$('tallyMedal').replaceChildren();const i=MEDALS.indexOf(result.medal);stampMedal(i,i);}
  $('tallyNote').textContent=result.goldBlocked?'Gold needs a landed spin or flip':mode==='ruhm'&&!result.medal&&c.to?points(bronze-result.score)+' short of Bronze':'';
  if(c.to)$('tallyStamps').replaceChildren(...committed.stamps.map(t=>Object.assign(document.createElement('span'),{textContent:t})));
}
// The page comes up from below while score, medal and cover fly to their places on it.
function riseResults(told){
  document.body.classList.remove('outro');
  const panel=$('results').querySelector('.comic-panel'),settle=()=>{$('outro').hidden=true;if(cover)$('coverSlot').replaceChildren(cover);for(const [,to] of FLIGHTS)$(to).style.visibility='';};
  panel.classList.toggle('risen',told||!!cover);
  const flights=calm.matches?[]:FLIGHTS.map(([from,to])=>[$(from),$(to)]).filter(([a,b])=>a.offsetWidth&&b.offsetWidth&&(a.id==='coverPanel'||told&&(a.id!=='tallyScore'||outro.count.to)));
  if(!flights.length){settle();return;}
  $('outro').classList.add('fly');if(!outro?.count?.to)$('tally').hidden=true;
  const mid=el=>{const q=el.getBoundingClientRect();return [q.left+q.width/2,q.top+q.height/2];};
  const moves=flights.map(([a,b])=>{const [ax,ay]=mid(a),[bx,by]=mid(b);return [a,b,`translate(${bx-ax}px,${by-ay}px) scale(${b.offsetHeight/a.offsetHeight})`];});
  $('results').animate([{background:'#0e0a1c00'},{}],{duration:300});
  panel.animate([{transform:'translateY(100vh)'},{transform:'none'}],{duration:480,easing:'cubic-bezier(.2,.9,.3,1)'});
  let last;for(const [a,b,to] of moves){b.style.visibility='hidden';last=a.animate([{transform:'none'},{transform:to}],{duration:520,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});}
  last.onfinish=settle;
}
const BOARD={X0:0,X1:6.8,Y:3.15,Z:-11.98}; // the scoreboard over the shop, as the renderer builds it
function takeCover(){
  coverWanted=false;
  if(outro)outro.tried=true;
  try{
    const world=$('world'),k=world.width/stageW,box=riderBox(),posed=outro&&!crashed,shape=COVER_W/(COVER_H-COVER_TOP);
    const h=posed?Math.min(stageH*.6,stageW*.9):Math.min(stageH*.36,stageW*.45),w=h*shape,gap=w*(crashed?.16:.07); // room for the title above, the name below
    const board=[BOARD.X0,BOARD.X1].map(bx=>num(call(render,'Render','project',{x:bx,y:BOARD.Y,z:BOARD.Z},true)?.x));let left=(box.l+box.r)/2-w/2;
    if(!posed&&left<board[1]&&left+w>board[0])left=sim.state.pos.x>0?Math.max(left,Math.min(box.l-gap,board[1])):Math.min(left,Math.max(box.r+gap,board[0])-w); // the scoreboard over the shop stays out as far as the body allows
    const x=clamp(left,0,Math.max(0,stageW-w)),y=clamp((box.t+box.b)/2-h*.44,0,Math.max(0,stageH-h));
    if(!cover){cover=document.createElement('canvas');cover.setAttribute('role','img');}
    cover.scale=Math.min(1,w*k/COVER_W);cover.width=Math.round(COVER_W*cover.scale);cover.height=Math.round(COVER_H*cover.scale); // never more pixels than the picture has
    cover.air=num(sim.state.airHeight);
    const g=cover.getContext('2d');g.imageSmoothingQuality='high';g.scale(cover.scale,cover.scale);g.drawImage(world,x*k,y*k,w*k,h*k,0,COVER_TOP,COVER_W,COVER_H-COVER_TOP);
  }catch(error){warnOnce('Cover',error);}
}
function letterCover(){
  const g=cover.getContext('2d'),W=COVER_W,H=COVER_H,INK='#0e0a1c',PAPER='#f6efdf',name=(save.playerName||'YOUR RUN').toUpperCase();
  cover.issue=save.runs;cover.setAttribute('aria-label',`Cover of issue ${cover.issue}: ${name}${crashed?', OUCH!':''}`);
  const burst=(x,y,R,n,fill)=>{g.beginPath();for(let i=0;i<n*2;i++){const a=i*Math.PI/n,q=i%2?R*.72:R;g.lineTo(x+Math.cos(a)*q*1.25,y+Math.sin(a)*q);}g.closePath();g.fillStyle=fill;g.fill();g.lineWidth=9;g.strokeStyle=INK;g.stroke();};
  const text=(t,x,y,size,max,fill,turn=0,align='left')=>{
    g.save();g.translate(x,y);g.rotate(turn);g.textAlign=align;g.lineJoin='round';g.font=size+'px Anton,Impact,sans-serif';
    const fit=Math.min(1,max/g.measureText(t).width);g.scale(fit,fit);g.lineWidth=size*.2;g.strokeStyle=INK;g.strokeText(t,0,0);g.fillStyle=fill;g.fillText(t,0,0);g.restore();
  };
  g.fillStyle='#e8315f';for(let row=0,y=H-250;y<H+10;y+=13,row++)for(let x=row%2*6.5;x<W+10;x+=13){g.beginPath();g.arc(x,y,(y-H+250)/250*9.5,0,7);g.fill();}
  g.fillStyle='#f6b64a';g.fillRect(0,0,W,COVER_TOP);g.fillStyle=INK;g.fillRect(0,COVER_TOP-8,W,8);
  text('HEUSI',42,120,98,300,'#e8315f');text('ROLLERSKATE 2',42,192,62,430,PAPER);
  burst(598,122,76,11,'#c3ea2c');text('ISSUE',598,96,24,90,PAPER,.08,'center');text('#'+cover.issue,598,154,56,110,PAPER,.08,'center');
  if(crashed){burst(526,340,116,10,'#f6b64a');text('OUCH!',526,378,102,226,'#e8315f',-.14,'center');}
  text(name,42,H-54,150,W-84,PAPER,-.02);
  g.strokeStyle=PAPER;g.lineWidth=36;g.strokeRect(0,0,W,H);g.strokeStyle=INK;g.lineWidth=8;g.strokeRect(20,20,W-40,H-40);g.lineWidth=12;g.strokeRect(0,0,W,H);
}

/* ---------- Loop ---------- */
let renderSize='';
function resize(){
  [stageW,stageH]=stageSize();if(!stageW||!stageH)return;
  const size=[stageW,stageH,Math.min(devicePixelRatio||1,coarse?1.75:2)];
  if(render&&size.join()!==renderSize){renderSize=size.join();call(render,'Render','resize',...size);} // reallocating the canvas on every screen change costs a hitch
  updateSafeArea();
  if(render&&ui==='menu'){
    const box=$('showcase').getBoundingClientRect();
    call(render,'Render','setTitle',{x:box.left+box.width/2,y:box.top+box.height/2,height:Math.min(box.height,box.width*1.35)});
  }
}
function savePicture(canvas,name){
  try{canvas.toBlob(blob=>{if(!blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);},'image/png');}catch(error){warnOnce('Photo',error);}
}
function frame(now){
  requestAnimationFrame(frame);
  const dt=clamp((now-last)/1000,0,.25);last=Math.max(last,now); // real time, also on a janky display; only a stall is cut
  if(!sim){call(audio,'Audio','update',null,dt);return;}
  let frozen=false;
  if(ui==='playing'){
    const held=Math.min(hitstop,dt),free=dt-held;hitstop-=held;frozen=free<=0&&held>0; // the rest of the frame still moves
    if(free>0)stepSim(free*(timeRate=timeScale(free)));
    if(sim.state.phase==='done'&&outro){if(cover||outro.tried)showResults(outro.result);else coverWanted=true;} // skipped before any picture: this frame is the cover
    else if(sim.state.phase==='done'&&sim.state.result){if(resultTimer<=0)resultTimer=.7;resultTimer-=dt;if(resultTimer<=0)showResults(sim.state.result);}
  }
  const paused=ui==='paused'||(ui==='menu'&&calm.matches);
  call(render,'Render','frame',sim.state,paused?0:dt,frozen);
  if(photoWanted){photoWanted=false;savePicture($('world'),'heusi-rollerskate-2');}
  // The cover is copied from a frame drawn without the countdown signs, so no board is cropped into it.
  if(coverWanted&&ui==='playing'){if(render&&typeof render.coverFrame==='function'){try{render.coverFrame(takeCover);}catch(error){warnOnce('Cover',error);}}else takeCover();}
  if(outro&&ui==='playing'){try{updateOutro(dt);}catch(error){warnOnce('Outro',error);}}
  if(ui==='playing'){try{updateHud(dt);}catch(error){warnOnce('HUD',error);}}
  if(resultCount&&ui==='results'){resultCount.t+=dt;const k=clamp(resultCount.t/.9,0,1);$('resScore').textContent=mainText(resultCount.to*(1-Math.pow(1-k,3)));if(k===1)resultCount=null;}
  call(audio,'Audio','update',ui==='playing'?sim.state:null,dt);
}

/* ---------- Wiring ---------- */
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.target===$('playerName')){
    if((e.key==='Enter'||e.code==='Enter'||e.code==='NumpadEnter')&&!e.isComposing&&!e.repeat&&!$('startBtn').disabled){e.preventDefault();start();}
    return;
  }
  const panel=returnPanel||(ui==='paused'?'paused':ui==='results'?'results':null);
  if(panel&&e.code==='Tab'){
    const stops=[...$(panel).querySelectorAll('button,a[href],input')].filter(el=>el.offsetParent),first=stops[0],end=stops[stops.length-1],at=document.activeElement;
    if(first&&(e.shiftKey?at===first||at===$(panel):at===end)){e.preventDefault();(e.shiftKey?end:first).focus();}
    return;
  }
  if(ui==='playing'&&outro&&['Enter','NumpadEnter','Space'].includes(e.code)){e.preventDefault();if(!e.repeat)skipOutro();return;} // a held key only repeats
  if(ui==='playing'&&KEYS[e.code]){e.preventDefault();if(!e.repeat){heldKeys.add(e.code);tap(KEYS[e.code]);}return;}
  if(e.repeat)return;
  if(e.code==='Escape'){if(ui==='playing'||ui==='paused'||returnPanel){e.preventDefault();togglePause();}return;}
  if(e.code==='KeyB'){toggleMute();return;}
  if(returnPanel)return;
  if(e.code==='Backspace'&&(ui==='playing'||ui==='paused'||ui==='results')){e.preventDefault();start();return;} // restart sits away from the trick keys
  if((e.code==='Enter'||e.code==='NumpadEnter')&&(ui==='menu'||ui==='results')){
    const at=document.activeElement;
    if(at&&at.closest('button,a,input')&&!at.matches('[data-mode][aria-pressed=true],[data-character][aria-pressed=true]'))return; // native activation
    e.preventDefault();if(!$('startBtn').disabled)start();
  }
});
addEventListener('keyup',e=>{heldKeys.delete(e.code);});
addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&ui==='playing')setUi('paused');last=performance.now();applySound();});
addEventListener('resize',resize);
if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe($('stage'));

$('playerName').value=save.playerName;
$('playerName').oninput=e=>{
  save.playerName=cleanName(e.target.value);
  if(render)call(render,'Render','setPlayerName',save.playerName);
  persist();
};
$('playerName').onblur=e=>{e.target.value=save.playerName;};

document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{selectMode(b.dataset.mode);persist();click();});
document.querySelectorAll('[data-character]').forEach(b=>b.onclick=()=>{selectCharacter(b.dataset.character);persist();click();});
$('startBtn').onclick=()=>start();
$('againBtn').onclick=()=>{if(performance.now()-resultsAt>350)start();};
$('menuBtn').onclick=()=>{if(performance.now()-resultsAt>350)toMenu();};
$('restartBtn').onclick=()=>start();$('resumeBtn').onclick=togglePause;$('pauseBtn').onclick=togglePause;$('quitBtn').onclick=quitRun;
for(const id of ['howBtn','pauseHelp'])$(id).onclick=()=>openPanel('help');
for(const id of ['settingsBtn','pauseSettings'])$(id).onclick=()=>openPanel('settings');
for(const b of document.querySelectorAll('.book-open'))b.onclick=openBook;
$('hallBtn').onclick=()=>{renderBests();openPanel('bests');};
for(const id of ['closeHelp','closeHelpTop','closeSettings','closeBests','closeBook'])$(id).onclick=closePanel;
$('soundEnabled').onchange=toggleMute;$('muteBtn').onclick=toggleMute;
$('stage').addEventListener('pointerdown',e=>{if(outro&&!e.target.closest('button,a'))skipOutro();});
$('saveCover').onclick=()=>{if(cover)savePicture(cover,'heusi-rollerskate-2-issue-'+cover.issue);};
$('photoBtn').onclick=()=>{photoWanted=true;};
$('musicVol').value=Math.round(save.music*100);$('fxVol').value=Math.round(save.fx*100);for(const el of document.querySelectorAll('[name=landingHelp]')){el.checked=el.value===save.help;el.onchange=()=>{save.help=el.value;persist();};}
$('musicVol').oninput=e=>{save.music=e.target.value/100;applySound();persist();};
$('fxVol').oninput=e=>{save.fx=e.target.value/100;applySound();persist();};
$('fxVol').onchange=()=>click();

/* ---------- Boot ---------- */
if(TEST)window.__rs2={get sim(){return sim;},get render(){return render;},get audio(){return audio;},get ui(){return ui;},input:forced,start,dispatch,get coverAir(){return cover?cover.air:null;},get slow(){return {left:beatT,rate:timeRate};},state:()=>sim&&sim.state};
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
    render=RS2.Render.create($('world'),{character:save.character,playerName:save.playerName,quality:(navigator.hardwareConcurrency||8)<=4?'low':'high'});
  }catch(error){
    console.error(error);$('startBtn').hidden=true;$('loadError').hidden=false;
    $('loadError').textContent='The ramp could not start. Enable WebGL 2 and reload the page.';
    if(!TEST)return;
  }
  sim=makeSim();resize();
  if(sim&&render)call(render,'Render','frame',sim.state,0,false);
  $('startBtn').disabled=false;
  last=performance.now();requestAnimationFrame(frame);
}
// The world is painted with the title lettering, so the font has to be there first.
Promise.race([document.fonts?document.fonts.load('40px Anton').catch(()=>{}):null,new Promise(r=>setTimeout(r,1500))]).then(boot);
})(typeof window!=='undefined'?window:globalThis);
