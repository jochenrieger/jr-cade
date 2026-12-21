(async()=>{
 const g=__skate,out={},songs=g.tracks.filter(t=>t.style==='synthpop');
 const events=(song,step)=>{const e=[],beat=60/song.bpm/4;g.scoreSynthpopStep(song,step,step*beat,beat,v=>e.push(v));return e;};
 out.contextTracks=g.tracks[0].name==='NEON ÜBER BETON'&&g.tracks[0].bpm===128&&g.tracks[2].name==='FEIERABEND AUF ROLLEN'&&g.tracks[2].bpm===112;
 out.cassetteLabels=g.tracks.every((song,i)=>document.querySelector(`#trackSelect option[value="${i}"]`).textContent.toLocaleUpperCase('de-DE').includes(song.name));
 out.legacyCassette=g.tracks[1].style==='grunge'&&g.tracks[1].bpm===118;
 out.twoNewSongs=songs.length===2&&songs.every(s=>s.bars===64);
 for(const song of songs){
  const prefix=song.scene,all=Array.from({length:1024},(_,s)=>events(song,s)).flat(),beat=60/song.bpm/4;
  const activity=(from,to)=>all.filter(e=>e.t>=from*16*beat&&e.t<to*16*beat).reduce((n,e)=>n+e.velocity,0)/(to-from);
  out[prefix+'FullArrangement']=all.length>1400&&1024*beat>=120&&1024*beat<140;
  out[prefix+'FiniteScore']=all.every(e=>[e.note,e.t,e.duration,e.velocity,e.pan].every(Number.isFinite)&&e.duration>0&&e.velocity>0&&Math.abs(e.pan)<=1);
  out[prefix+'ChorusLift']=activity(24,32)>activity(8,16)*1.3;
  out[prefix+'Breakdown']=activity(48,56)<activity(56,64)*.55;
  out[prefix+'Instruments']=['pad','bass','bell','arp','kick','snare','hat'].every(v=>all.some(e=>e.voice===v));
  out[prefix+'Deterministic']=JSON.stringify(events(song,407))===JSON.stringify(events(song,407));
  const normalized=s=>events(song,s).map(e=>({...e,t:+(e.t-s*beat).toFixed(8)}));
  out[prefix+'Loop']=Array.from({length:16},(_,i)=>JSON.stringify(normalized(i))===JSON.stringify(normalized(i+1024))).every(Boolean);
  // Render eight chorus bars through the same instruments/effects as live playback.
  // Offline contexts never reach speakers; check actual stereo PCM, not just event metadata.
  const seconds=128*beat+1,ctx=new OfflineAudioContext(2,Math.ceil(seconds*22050),22050),music=ctx.createGain();music.gain.value=.45*.55;music.connect(ctx.destination);
  const engine=g.createSynthEngine(ctx,music);
  for(let s=0;s<128;s++)g.scoreSynthpopStep(song,s+24*16,s*beat+.01,beat,e=>g.renderSynthEvent(e,engine));
  const buffer=await ctx.startRendering(),left=buffer.getChannelData(0),right=buffer.getChannelData(1);let sum=0,peak=0,stereo=0,finite=true;
  for(let i=0;i<left.length;i++){finite=finite&&Number.isFinite(left[i])&&Number.isFinite(right[i]);sum+=left[i]**2;peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));stereo+=Math.abs(left[i]-right[i]);}
  out[prefix+'AudiblePCM']=finite&&Math.sqrt(sum/left.length)>.005&&peak<1;
  out[prefix+'StereoPCM']=stereo/left.length>.0005;
 }
 const melody=s=>Array.from({length:128},(_,i)=>events(s,i+384)).flat().filter(e=>['lead','bell'].includes(e.voice)).map(e=>e.note);
 out.distinctHooks=JSON.stringify(melody(songs[0]))!==JSON.stringify(melody(songs[1]));
 const legacy=g.tracks[1],beat=60/legacy.bpm/4,legacyEvents=[];g.scoreGrungeStep(legacy,196,0,beat,(...e)=>legacyEvents.push(e),(...e)=>legacyEvents.push(e));
 out.legacyStillPlays=legacyEvents.length>0&&legacyEvents.flat().every(x=>typeof x!=='number'||Number.isFinite(x));
 return JSON.stringify({out,allPass:Object.values(out).every(Boolean)});
})()
