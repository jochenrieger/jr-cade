(() => {
  'use strict';
  // Approved stereo mixes. The editable notes and renderer live in assets/audio/.
  window.BMX.Soundtrack = {tracks:{
    shop:{id:'shop',name:'Goldene Speichen',bpm:116,bars:32,
      loopSeconds:Math.round(32 * 240 / 116 * 44100) / 44100,
      src:'@@DATA(audio/mpeg|assets/audio/goldene-speichen.mp3)@@'},
    ride:{id:'ride',name:'Beton & Rückenwind',bpm:144,bars:32,
      loopSeconds:Math.round(32 * 240 / 144 * 44100) / 44100,
      src:'@@DATA(audio/mpeg|assets/audio/beton-und-rueckenwind.mp3)@@'},
  }};
})();
