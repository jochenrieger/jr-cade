(async()=>{
const g=__skate,h=g.hallOfFame,p=g.player,$=id=>document.getElementById(id),out={};
const wipe=()=>{for(const k of [h.HALL.KEY,h.HALL.NAME_KEY])localStorage.removeItem(k);h.load()};
const entry=(score,name='A',date='2026-01-01T00:00:00.000Z')=>({id:'t'+score+name,client:'c',name,score,mode:'session',date,bestAir:1,bestCombo:1,landed:1,bails:0,challenges:0});
h.setApi('');
wipe();
out.emptyQualifiesPositive=h.qualifies(1)&&h.rank(1)===1;out.zeroNeverQualifies=!h.qualifies(0);out.emptyMenuBest=$('menuBest').textContent==='000000';
for(let i=1;i<=11;i++)h.add(entry(i*100));
out.boardShowsFive=$('hallBoardList').children.length===5&&$('hallBoardList').firstElementChild.querySelector('.score').textContent==='1.100'&&$('hallBoardEmpty').hidden;
out.podiumConsistent=$('hallBoardList').querySelectorAll('.is-podium').length===3&&$('hallBoardList').querySelectorAll('.hall-trophy').length===1&&$('hallBoardList').firstElementChild.classList.contains('is-winner');
out.capTen=h.entries.length===10;out.sortedDescending=h.entries.every((e,i,a)=>i===0||a[i-1].score>=e.score);out.lowestDropped=!h.entries.some(e=>e.score===100);out.topIsMenuBest=$('menuBest').textContent==='001100';
out.beatsTenthQualifies=h.qualifies(201)&&!h.qualifies(200);
h.add(entry(500,'LATER','2026-02-01T00:00:00.000Z'));const ties=h.entries.filter(e=>e.score===500);out.tieKeepsOlderFirst=ties.length===2&&ties[0].name==='A'&&ties[1].name==='LATER';
out.persisted=JSON.parse(localStorage.getItem(h.HALL.KEY)).entries.length===10;
h.load();out.reloadKeepsList=h.entries.length===10&&h.entries[0].score===1100;
out.sanitizeTrims=h.sanitizeName('  Georgeo  ')==='Georgeo';out.sanitizeCollapses=h.sanitizeName('Heusi   Local')==='Heusi Local';out.sanitizeStrips=h.sanitizeName('<b>Max</b>😀')==='bMaxb';out.sanitizeUmlaut=h.sanitizeName('Jürgen_1.-')==='Jürgen_1.-';out.sanitizeCuts=h.sanitizeName('ABCDEFGHIJKLMNOPQRSTUVWX').length===20;out.sanitizeEmpty=h.sanitizeName('   ')==='';
wipe();
g.setMode('free');g.start();p.score=4200;g.finish();out.freeShowsNote=$('hallEntry').hidden&&!$('hallOutcome').hidden&&/Frei fahren/.test($('hallOutcome').textContent)&&h.pending===null;out.freeBadge=$('resultBadge').textContent==='FREI GEFAHREN';
g.setState('menu');g.setMode('session');g.start();p.score=0;g.finish();out.zeroScoreNoEntry=$('hallEntry').hidden&&$('hallOutcome').hidden;
g.setState('menu');g.start();p.score=4200;p.bestAir=2.5;g.finish();out.sessionShowsEntry=!$('hallEntry').hidden&&$('hallEntryRank').textContent==='HALL OF FAME · PLATZ 1'&&$('resultBadge').textContent==='★ NEUER REKORD';
$('hallName').value='   ';$('hallForm').requestSubmit();out.emptyNameBlocked=h.entries.length===0&&!$('hallEntry').hidden&&h.pending!==null;
$('hallName').value='  Georgeo Fan ';$('hallForm').requestSubmit();
out.submitStores=h.entries.length===1&&h.entries[0].name==='Georgeo Fan'&&h.entries[0].score===4200&&h.entries[0].mode==='session';
out.submitHidesForm=$('hallEntry').hidden&&/Eingetragen als Georgeo Fan · Platz 1/.test($('hallOutcome').textContent);
out.previewHighlights=!$('hallPreview').hidden&&$('hallPreview').querySelectorAll('li.is-new').length===1&&$('hallPreview').querySelector('.name').textContent.startsWith('Georgeo Fan');
out.nameRemembered=localStorage.getItem(h.HALL.NAME_KEY)==='Georgeo Fan';out.menuBestUpdated=$('menuBest').textContent==='004200';
g.setState('menu');g.start();p.score=3000;g.finish();out.prefillsName=$('hallName').value==='Georgeo Fan'&&$('hallEntryRank').textContent==='HALL OF FAME · PLATZ 2'&&$('resultBadge').textContent==='SESSION BEENDET';
h.skip();out.skipStoresNothing=h.entries.length===1&&$('hallEntry').hidden&&h.pending===null;
for(let i=0;i<9;i++)h.add(entry(5000+i*10,'F'+i));
g.setState('menu');g.start();p.score=2000;g.finish();out.fullListShowsGap=$('hallEntry').hidden&&/Platz 11: noch 2\.201 Punkte/.test($('hallOutcome').textContent);
const realSet=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new Error('blocked')};const blocked=h.add(entry(9000,'BLOCKED'));Storage.prototype.setItem=realSet;
out.storageFailureTolerated=blocked.saved===false&&h.entries[0].name==='BLOCKED';
g.setState('menu');$('hallBtn').click();out.modalOpens=!$('hallOfFame').hidden&&$('hallList').children.length===10&&$('hallEmpty').hidden;$('closeHall').click();out.modalCloses=$('hallOfFame').hidden;
$('hallReset').click();out.oneClickKeeps=h.entries.length===10&&/Nochmal klicken/.test($('hallReset').textContent);$('hallReset').click();out.twoClicksClear=h.entries.length===0&&localStorage.getItem(h.HALL.KEY)===null&&$('menuBest').textContent==='000000';
$('hallBtn').click();out.emptyStateShown=!$('hallEmpty').hidden&&$('hallList').children.length===0;$('closeHall').click();out.boardEmptyState=$('hallBoardList').children.length===0&&!$('hallBoardEmpty').hidden;
// Online mode against a mocked endpoint following the website API contract.
const calls=[];let serverList=[{id:'r1',name:'ONLINE ONE',score:9000,date:'2026-09-01T00:00:00.000Z',bestAir:2,bestCombo:1,landed:1,bails:0,challenges:0}];
const respond=(status,body)=>Promise.resolve({ok:status<300,status,json:async()=>body});
h.setApi('/mock-api');h.setFetch((url,init={})=>{const body=init.body?JSON.parse(init.body):null;calls.push({url,method:init.method||'GET',body});if(url==='/mock-api/run')return respond(200,{token:'tok.abc.def'});if(init.method==='POST'){if(body.score===77)return respond(403,{error:'score_implausible'});serverList=[{id:'srv-'+body.score,name:body.name,score:body.score,date:new Date().toISOString(),bestAir:body.bestAir,bestCombo:body.bestCombo,landed:body.landed,bails:body.bails,challenges:body.challenges},...serverList];return respond(201,{ok:true,id:'srv-'+body.score,rank:1,entries:serverList})}return respond(200,{v:1,entries:serverList})});
out.onlineSync=(await h.sync())===true&&h.remote===true&&h.entries.length===1&&h.entries[0].name==='ONLINE ONE'&&$('hallReset').hidden&&/Online/.test($('hallSource').textContent);
g.setMode('session');g.start();await h.requestRunToken();out.onlineToken=h.token==='tok.abc.def'&&calls.some(c=>c.url==='/mock-api/run'&&c.method==='POST');
p.score=12000;p.bestAir=3.1;g.finish();out.onlineEntryShown=!$('hallEntry').hidden&&$('hallEntryRank').textContent==='HALL OF FAME · PLATZ 1';
$('hallName').value='Remote Rider';out.onlineSubmit=(await h.submit())===true;const post=calls.find(c=>c.method==='POST'&&c.url==='/mock-api');
out.onlinePostBody=!!post&&post.body.token==='tok.abc.def'&&post.body.name==='Remote Rider'&&post.body.score===12000&&post.body.bestAir===3.1&&typeof post.body.client==='string';
out.onlineAdopts=h.entries.length===2&&h.entries[0].name==='Remote Rider'&&/Eingetragen als Remote Rider · Platz 1/.test($('hallOutcome').textContent)&&$('hallPreview').querySelectorAll('li.is-new').length===1&&h.token===null&&$('hallSubmit').textContent==='EINTRAGEN'&&!$('hallSubmit').disabled;
out.onlineCached=JSON.parse(localStorage.getItem(h.HALL.KEY)).remote===true;
g.setState('menu');await h.sync();g.start();await h.requestRunToken();p.score=77;g.finish();$('hallName').value='Cheater';out.onlineRejectRetainsRun=(await h.submit())===false&&$('hallOutcome').dataset.state==='error'&&/Punktzahl abgelehnt/.test($('hallOutcome').textContent)&&!h.entries.some(e=>e.name==='Cheater')&&h.pending?.score===77&&!$('hallEntry').hidden&&h.token==='tok.abc.def';
h.setFetch(()=>Promise.reject(new Error('offline')));g.setState('menu');out.offlineKeepsList=(await h.sync())===false&&h.remote===false&&h.entries.length>=2&&!$('hallReset').hidden&&/dieses Gerät/.test($('hallSource').textContent);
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
h.setApi('');h.setFetch(null);
wipe();g.setState('menu');if(g.audio)g.audio.ctx.suspend();
return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
