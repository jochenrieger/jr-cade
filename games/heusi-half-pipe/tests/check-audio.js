(()=>{
 const g=__skate,song=g.tracks.find(t=>t.style==='grunge'),out={},beat=60/song.bpm/4;
 const events=step=>{const e=[];g.scoreGrungeStep(song,step,step*beat,beat,(...a)=>e.push(['tone',...a]),(...a)=>e.push(['noise',...a]));return e;};
 const all=Array.from({length:512},(_,s)=>events(s)).flat();
 out.thirdCassette=document.querySelector('#trackSelect option[value="2"]').textContent.includes('Kopfstein');
 out.tempo=song.bpm===118;out.hasMusic=all.length>1000;
 out.validEvents=all.every(e=>e.slice(1).every(x=>typeof x!=='number'||Number.isFinite(x)));
 const loudness=(from,to)=>Array.from({length:(to-from)*16},(_,i)=>events(from*16+i)).flat().reduce((a,e)=>a+(e[0]==='tone'?e[4]:e[3]),0)/(to-from);
 out.quietLoudContrast=loudness(12,20)>loudness(4,12)*1.25;
 out.breakdown=loudness(20,24)<loudness(24,32)*.6;
 out.deterministic=JSON.stringify(events(140))===JSON.stringify(events(140));
 const normalized=s=>events(s).map(e=>{e[e[0]==='tone'?2:1]-=s*beat;return e;});
 out.loop=JSON.stringify(normalized(0))===JSON.stringify(normalized(512));
 return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
