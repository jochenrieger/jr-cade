(async()=>{
const g=__skate,h=g.hallOfFame,p=g.player,$=id=>document.getElementById(id),out={};
const originalApi=h.HALL.api,savedName=localStorage.getItem(h.HALL.NAME_KEY),savedCamera=localStorage.getItem(g.PREFS.CAMERA),savedAtmosphere=localStorage.getItem(g.PREFS.ATMOSPHERE);
const entry=(score,name='A',date='2026-01-01T00:00:00.000Z')=>({id:'t'+score+name,name,score,date,bestAir:1,bestCombo:1,landed:1,bails:0,challenges:0});
const calls=[];let serverList=[],reject=null;
const respond=(status,body)=>Promise.resolve({ok:status<300,status,json:async()=>body});
const fetchMock=(url,init={})=>{const body=init.body?JSON.parse(init.body):null;calls.push({url,method:init.method||'GET',body});if(url==='/mock-api/run')return respond(200,{token:'tok.abc.def'});if(init.method==='POST'){if(reject)return respond(403,{error:reject});const item={...body,id:'srv-'+calls.length,date:new Date().toISOString()};serverList=[...serverList,item].sort((a,b)=>b.score-a.score);return respond(201,{id:item.id,rank:serverList.indexOf(item)+1,entries:serverList.slice(0,10)})}return respond(200,{entries:serverList})};
const fixture=async list=>{serverList=list;h.setFetch(fetchMock);await h.sync()};
const run=async score=>{g.setMode('session');g.start();await h.requestRunToken();p.score=score;p.bestAir=11.24;p.bestCombo=100;p.landed=12;p.challengeIndex=9;g.finish()};
try{
out.offlineByDefault=originalApi==='';
h.setApi('/mock-api');h.setFetch(fetchMock);
localStorage.setItem(h.HALL.KEY,JSON.stringify({v:1,entries:[entry(999999,'OLD LOCAL')]}));localStorage.setItem(h.HALL.CLIENT_KEY,'old-id');localStorage.setItem(h.HALL.NAME_KEY,'jr.doing');localStorage.setItem(g.PREFS.CAMERA,'3');localStorage.setItem(g.PREFS.ATMOSPHERE,'night');
h.load();out.legacyScoresRemoved=h.entries.length===0&&localStorage.getItem(h.HALL.KEY)===null&&localStorage.getItem(h.HALL.CLIENT_KEY)===null;
out.preferencesSurvive=localStorage.getItem(h.HALL.NAME_KEY)==='jr.doing'&&localStorage.getItem(g.PREFS.CAMERA)==='3'&&localStorage.getItem(g.PREFS.ATMOSPHERE)==='night';
await fixture([]);out.emptyQualifiesPositive=h.qualifies(1)&&h.rank(1)===1&&!h.qualifies(0)&&$('menuBest').textContent==='000000';
await fixture(Array.from({length:11},(_,i)=>entry((i+1)*100)));
out.capAndSort=h.entries.length===10&&h.top()===1100&&h.entries[9].score===200;
out.beatsTenthQualifies=h.qualifies(201)&&!h.qualifies(200);
out.boardShowsFive=$('hallBoardList').children.length===5;
out.podiumConsistent=$('hallBoardList').querySelectorAll('.is-podium').length===3&&$('hallBoardList').querySelectorAll('.hall-trophy').length===1;
await fixture([entry(500,'LATER','2026-02-01T00:00:00.000Z'),entry(500,'OLDER')]);out.tieKeepsOlderFirst=h.entries[0].name==='OLDER';
out.sanitizeName=h.sanitizeName('  jr.doing  ')==='jr.doing'&&h.sanitizeName('Jürgen_1.-')==='Jürgen_1.-'&&h.sanitizeName('<b>Max</b>😀')==='bMaxb'&&h.sanitizeName('ABCDEFGHIJKLMNOPQRSTUVWX').length===20;
await fixture([]);g.setMode('free');g.start();p.score=4200;g.finish();out.freeNeverEnters=h.pending===null&&/Frei fahren/.test($('hallOutcome').textContent);
await run(0);out.zeroScoreNoEntry=h.pending===null&&$('hallEntry').hidden;
await run(4200);out.sessionShowsEntry=!$('hallEntry').hidden&&$('hallName').value==='jr.doing'&&$('hallEntryRank').textContent==='HALL OF FAME · PLATZ 1';
$('hallName').value=' ';out.emptyNameBlocked=(await h.submit())===false&&h.pending!==null;
$('hallName').value='  jr.doing ';out.submitSuccess=await h.submit();
const post=calls.find(c=>c.method==='POST'&&c.url==='/mock-api');out.postBody=post.body.name==='jr.doing'&&post.body.score===4200&&post.body.bestAir===11.24&&post.body.challenges===9&&post.body.landed===12&&typeof post.body.client==='string';
out.serverListAdopted=h.entries[0].name==='jr.doing'&&$('hallEntry').hidden&&$('hallPreview').querySelectorAll('.is-new').length===1;
out.nicknameOnly=localStorage.getItem(h.HALL.NAME_KEY)==='jr.doing'&&localStorage.getItem(h.HALL.KEY)===null&&localStorage.getItem(h.HALL.CLIENT_KEY)===null;
out.onlineCopy=$('hallSource').textContent==='Online · alle Spieler.';
await run(4300);$('hallName').value='jr.doing';await h.submit();out.duplicateNicknameAllowed=h.entries.filter(e=>e.name==='jr.doing').length===2;
await run(4400);h.skip();out.skipStoresNothing=h.pending===null&&h.entries.length===2;
await fixture(Array.from({length:10},(_,i)=>entry(5000+i*100)));await run(2000);out.fullListShowsGap=h.pending===null&&/noch 3.001 Punkte/.test($('hallOutcome').textContent);
await fixture([]);await run(4500);$('hallName').value='Storage blocked';const realSet=Storage.prototype.setItem;try{Storage.prototype.setItem=()=>{throw new Error('blocked')};out.blockedStorageStillSaves=await h.submit()}finally{Storage.prototype.setItem=realSet}
out.blockedStorageServerEntry=h.entries[0].name==='Storage blocked';
await run(4600);$('hallName').value='Retry';reject='token_too_young';out.rejectionRetainsRun=(await h.submit())===false&&h.pending!==null&&!$('hallEntry').hidden&&/noch zu kurz/.test($('hallOutcome').textContent)&&localStorage.getItem(h.HALL.KEY)===null;reject=null;out.retryWorks=await h.submit();
g.setState('menu');await h.sync();$('hallBtn').click();out.modalOpens=!$('hallOfFame').hidden&&$('hallList').children.length===2;$('closeHall').click();out.modalCloses=$('hallOfFame').hidden&&$('hallReset')===null;
h.setFetch(()=>Promise.reject(new Error('offline')));out.offlineKeepsMemory=(await h.sync())===false&&h.entries.length===2&&/zurzeit nicht erreichbar/.test($('hallSource').textContent);
await run(4700);$('hallName').value='Offline';out.noLocalFallback=(await h.submit())===false&&h.pending!==null&&localStorage.getItem(h.HALL.KEY)===null&&/Nicht online gespeichert/.test($('hallOutcome').textContent);
// Starting before the first successful GET must still acquire a token.
let releaseToken,delayedBody=null,tokenRequests=0;const tokenResponse=new Promise(resolve=>{releaseToken=resolve});
h.setFetch((url,init)=>{if(url.endsWith('/run')){tokenRequests++;return tokenResponse}delayedBody=JSON.parse(init.body);return respond(201,{id:'delayed-entry',rank:1,entries:serverList})});
g.start();out.tokenRequestedBeforeSync=tokenRequests===1&&h.remote===false;
p.score=12345;g.finish();$('hallName').value='Delayed';let finished=false;const submitting=h.submit().then(v=>{finished=true;return v});
await Promise.resolve();out.submitWaitsForToken=!finished&&$('hallSubmit').disabled;
releaseToken({ok:true,status:200,json:async()=>({token:'delayed-token'})});
out.delayedTokenSubmits=(await submitting)&&delayedBody?.token==='delayed-token';out.delayedTokenEnablesOnline=h.remote===true;
// Token failure in online mode never reports a local entry as online success.
h.setFetch(url=>url.endsWith('/run')?respond(500,{error:'server'}):respond(200,{entries:serverList}));
g.start();await h.requestRunToken();p.score=12346;g.finish();$('hallName').value='No Token';
out.missingTokenNoFalseSuccess=(await h.submit())===false&&/Nicht online gespeichert/.test($('hallOutcome').textContent)&&h.pending!==null&&!$('hallEntry').hidden&&!h.entries.some(e=>e.name==='No Token');
// A rejected run can retry with its original token after a transient failure.
let tries=0;h.setFetch((url,init)=>url.endsWith('/run')?respond(200,{token:'retry-token'}):++tries===1?respond(403,{error:'token_too_young'}):respond(201,{id:'retry-entry',rank:1,entries:[entry(12347,'Retry')]}));
g.start();await h.requestRunToken();p.score=12347;g.finish();$('hallName').value='Retry';
out.youngTokenExplained=(await h.submit())===false&&/noch zu kurz/.test($('hallOutcome').textContent)&&h.token==='retry-token';
out.retrySucceeds=(await h.submit())===true&&h.pending===null;
// An old run's delayed token cannot overwrite a newer session's token.
let releaseOld;h.setFetch(()=>new Promise(resolve=>{releaseOld=resolve}));g.start();
h.setFetch(()=>respond(200,{token:'new-token'}));g.start();await h.requestRunToken();
releaseOld({ok:true,status:200,json:async()=>({token:'old-token'})});await new Promise(resolve=>setTimeout(resolve,0));
out.oldTokenIgnored=h.token==='new-token';
let freeRequests=0;h.setFetch(()=>{freeRequests++;return respond(200,{token:'free-token'})});g.setMode('free');g.start();out.freeClearsToken=h.token===null&&freeRequests===0;

return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
}finally{
 h.setApi('');h.setFetch(null);h.load();g.setState('menu');h.setApi(originalApi);
 for(const [key,value] of [[h.HALL.NAME_KEY,savedName],[g.PREFS.CAMERA,savedCamera],[g.PREFS.ATMOSPHERE,savedAtmosphere]]){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value)}
 if(g.audio)g.audio.ctx.suspend();
}
})()
