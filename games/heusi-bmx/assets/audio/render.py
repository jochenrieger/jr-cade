"""Manually regenerate embedded, seamless BMX music. Requires Node, NumPy and FFmpeg."""
from pathlib import Path
import json, math, subprocess, wave
import numpy as np
HERE=Path(__file__).resolve().parent
SR=44100
code="""global.window={BMX:{}};require('./score.js');const s=window.BMX.Soundtrack;const out={};for(const id of ['shop','ride']){const t=s.tracks[id],events=[],repeated=[];for(let i=0;i<t.bars*16;i++){s.scoreStep(id,i,i*15/t.bpm,e=>events.push(e));s.scoreStep(id,i+t.bars*16,i*15/t.bpm,e=>repeated.push(e));}if(JSON.stringify(events)!==JSON.stringify(repeated))throw Error('Loop mismatch');out[id]={...t,events};}console.log(JSON.stringify(out));"""
tracks=json.loads(subprocess.check_output(['node','-e',code],cwd=HERE,text=True))
metrics={}
for ident,track in tracks.items():
    shop=ident=='shop';duration=track['bars']*240/track['bpm'];size=math.ceil((duration+1)*SR)
    mix=np.zeros((size,2),dtype=np.float64);echo=np.zeros(size);rng=np.random.default_rng(449)
    def add(note=45,time=0,duration=.2,volume=.1,waveform='triangle',pan=0,detune=0,cutoff=0,slide=0,sustain=.6,attack=.005,send=False,noise_filter=None):
        count=max(8,round(duration*SR));t=np.arange(count)/SR
        if noise_filter:
            sound=rng.uniform(-1,1,count)
            bins=np.fft.rfftfreq(count,1/SR);safe=np.maximum(bins,1)
            kind,hz=noise_filter
            high=1/np.sqrt(1+(hz/safe)**4)
            response=high if kind=='highpass' else high/np.sqrt(1+(bins/5000)**4)
            sound=np.fft.irfft(np.fft.rfft(sound)*response,n=count)
        else:
            freq=440*2**((note-69+detune/100)/12)
            instantaneous=freq*2**(slide*np.minimum(t/.13,1)/12)
            phase=2*np.pi*np.cumsum(instantaneous)/SR
            sound=np.zeros(count)
            harmonics=min(48,int((SR*.45)/max(freq,freq*2**(slide/12))))
            if waveform=='sine':sound=np.sin(phase)
            else:
                for h in range(1,harmonics+1):
                    if waveform in ('square','triangle') and h%2==0:continue
                    coefficient=(-2/np.pi/h if waveform=='sawtooth' else 4/np.pi/h if waveform=='square' else 8/np.pi**2*(-1)**((h-1)//2)/h**2)
                    if cutoff:coefficient/=math.sqrt(1+(freq*h/cutoff)**4)
                    sound+=coefficient*np.sin(phase*h)
        onset=min(attack,duration*.1);release=min(.065,duration*.28)
        if sustain:
            envelope=np.interp(t,[0,onset,duration*.28,duration-release,duration],[0,1,sustain,sustain,0])
        else:
            envelope=np.exp(-9*t/duration)*np.minimum(1,t/max(onset,1/SR))
        sound*=envelope*volume
        start=round(time*SR);count=min(count,size-start);sound=sound[:count]
        angle=(pan+1)*np.pi/4
        mix[start:start+count,0]+=sound*np.cos(angle);mix[start:start+count,1]+=sound*np.sin(angle)
        if send:echo[start:start+count]+=sound
    for e in track['events']:
        assert math.isfinite(e['time']) and e['duration']>0 and e['volume']>0
        v=e['voice'];base=dict(note=e.get('note',45),time=e['time']+.05,duration=e['duration'],volume=e['volume'])
        if v=='bass':
            add(**(base|dict(waveform='triangle',volume=e['volume']*1.15,sustain=.85)))
            add(**(base|dict(waveform='sawtooth',volume=e['volume']*.28,cutoff=600,sustain=.7)))
        elif v=='chord':
            for side in [-1,1]:add(**(base|dict(waveform='sawtooth',volume=e['volume']*.62,pan=side*.55,detune=side*4.5,cutoff=1650 if shop else 2400,sustain=.64,attack=.009)))
        elif v=='lead':
            add(**(base|dict(waveform='square',volume=e['volume']*.68,cutoff=2600 if shop else 3400,sustain=.67,send=True)))
            add(**(base|dict(waveform='triangle',volume=e['volume']*.45,sustain=.8)))
        elif v=='arp':add(**(base|dict(waveform='triangle',volume=e['volume']*.9,pan=-.25,sustain=.35,send=True)))
        elif v=='kick':
            add(**(base|dict(note=47,waveform='sine',slide=-22,duration=.19,volume=e['volume']*1.2,sustain=0,attack=.002)))
            add(**(base|dict(note=35,waveform='triangle',duration=.09,volume=e['volume']*.2,sustain=0)))
        elif v=='snare':
            add(**(base|dict(duration=.15,noise_filter=('bandpass',1000),sustain=0,volume=e['volume']*.85,pan=.06)))
            add(**(base|dict(note=51,waveform='triangle',slide=-5,duration=.115,volume=e['volume']*.8,sustain=0)))
            add(**(base|dict(note=43,waveform='sine',duration=.095,volume=e['volume']*.4,sustain=0)))
        elif v=='hat':add(**(base|dict(noise_filter=('highpass',6000),sustain=0,volume=e['volume']*.7,pan=-.18)))
    # Dark, short stereo echoes provide depth without making the rhythm blurry.
    spectrum=np.fft.rfft(echo);bins=np.fft.rfftfreq(size,1/SR)
    echo=np.fft.irfft(spectrum/np.sqrt(1+(bins/1800)**4),n=size)
    for beats,pan,level in [(.75,-.6,.11),(1.25,.6,.075)]:
        delay=round(60/track['bpm']*beats*SR);angle=(pan+1)*np.pi/4
        mix[delay:,0]+=echo[:-delay]*level*np.cos(angle);mix[delay:,1]+=echo[:-delay]*level*np.sin(angle)
    # Remove the audition preroll and wrap releases/echo tails into the loop.
    frames=round(duration*SR); start=round(.05*SR)
    loop=mix[start:start+frames].copy()
    tail=mix[start+frames:]
    loop[:len(tail)]+=tail
    # Three repetitions let the mastering filters settle before extracting the middle loop.
    mix=np.tile(loop,(3,1))
    mix=np.tanh(mix*.72*1.25)/np.tanh(1.25)*.9
    peak=float(np.max(np.abs(mix)));rms=float(np.sqrt(np.mean(mix**2)))
    assert np.isfinite(mix).all() and .02<rms<.3 and peak<.99
    metrics[ident]={'name':track['name'],'bpm':track['bpm'],'loopSeconds':frames/SR,'peak':peak,'rms':rms,'stereoDifference':float(np.sqrt(np.mean((mix[:,0]-mix[:,1])**2))),'events':len(track['events'])}
    wav=HERE/(ident+'-warm.wav')
    with wave.open(str(wav),'wb') as f:
        f.setnchannels(2);f.setsampwidth(2);f.setframerate(SR);f.writeframes(np.rint(mix*32767).astype('<i2').tobytes())
    # Match audition loudness; compression adds drum/chord cohesion rather than distortion.
    body='highpass=f=30,bass=g=1.5:f=190,acompressor=threshold=0.1:ratio=2.5:attack=12:release=180:makeup=1.3'
    measure=subprocess.run(['ffmpeg','-v','info','-i',str(wav),'-af',body+',loudnorm=I=-20:TP=-1.5:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
    stats=json.JSONDecoder().raw_decode(measure.stderr[measure.stderr.rfind('{'):])[0]
    normalize='loudnorm=I=-20:TP=-1.5:LRA=11:measured_I='+stats['input_i']+':measured_TP='+stats['input_tp']+':measured_LRA='+stats['input_lra']+':measured_thresh='+stats['input_thresh']+':offset='+stats['target_offset']+':linear=true'
    filename='goldene-speichen.mp3' if shop else 'beton-und-rueckenwind.mp3'
    subprocess.run(['ffmpeg','-y','-v','error','-i',str(wav),'-af',body+','+normalize+f',aresample={SR},atrim=start_sample={frames}:end_sample={frames*2},asetpts=PTS-STARTPTS','-ar','44100','-codec:a','libmp3lame','-b:a','192k','-metadata','title='+track['name'],'-metadata','artist=Heusenstamm BMX',str(HERE/filename)],check=True)
    wav.unlink();metrics[ident]['file']=filename;print(json.dumps(metrics[ident]),flush=True)
print(json.dumps(metrics,indent=2))
print('Both embedded loops rendered and verified.',flush=True)
