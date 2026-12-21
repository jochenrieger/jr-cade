(() => {
  'use strict';
  // Original approved BMX score. The arrangement leaves the upper
  // octaves open: a singing middle-register lead sits above low power chords.
  const BMX = window.BMX;
  const pitch = name => {
    const [, letter, accidental, octave] = /^([A-G])([#b]?)(\d)$/.exec(name);
    return (Number(octave) + 1) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter]
      + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  };
  const phrase = bars => bars.map(bar => bar.map(([at, note, length]) => ({ at, note: pitch(note), length })));
  const chord = (root, third) => ({ root: pitch(root), third, notes: [pitch(root), pitch(root) + 7, pitch(root) + 12] });
  const chords = {
    gm: chord('G2', 3), bb: chord('Bb2', 4), eb: chord('Eb2', 4), f: chord('F2', 4),
    cm: chord('C3', 3), d: chord('D2', 4), am: chord('A2', 3),
    c: chord('C3', 4), g: chord('G2', 4), e: chord('E2', 4), dm: chord('D2', 3),
  };
  // Warm late-afternoon garage soul. The little repeated D / Bb / G answer
  // turns into a longer, singable Eb-major chorus, then comes home to G minor.
  const shopVerse = phrase([
    [[0,'D4',2],[3,'D4',1],[6,'Bb3',2],[10,'G3',3],[14,'Bb3',1]],
    [[1,'D4',3],[6,'F4',2],[10,'D4',2],[13,'C4',2]],
    [[0,'Bb3',3],[5,'G4',3],[10,'F4',2],[13,'Eb4',2]],
    [[0,'C4',4],[6,'A3',2],[10,'C4',2],[14,'D4',1]],
    [[0,'D4',2],[3,'D4',1],[6,'Bb3',2],[10,'G3',3],[14,'D4',1]],
    [[1,'F4',3],[6,'D4',2],[10,'Bb3',3],[14,'C4',1]],
    [[0,'Eb4',4],[6,'D4',2],[10,'C4',3]],
    [[0,'A3',3],[5,'D4',2],[9,'F#4',2],[13,'D4',2]],
  ]);
  const shopChorus = phrase([
    [[0,'G4',5],[6,'F4',2],[10,'Eb4',3],[14,'G4',1]],
    [[0,'F4',3],[4,'D4',2],[8,'Bb3',3],[13,'D4',2]],
    [[0,'D4',2],[3,'G4',4],[9,'F4',2],[12,'D4',3]],
    [[0,'C4',5],[7,'D4',2],[11,'F4',3]],
    [[0,'G4',5],[6,'F4',2],[10,'Eb4',3],[14,'D4',1]],
    [[0,'F4',3],[4,'D4',2],[8,'Bb3',3],[13,'C4',2]],
    [[0,'Eb4',3],[4,'G4',2],[8,'Eb4',3],[13,'C4',2]],
    [[0,'D4',4],[6,'A3',2],[10,'F#4',2],[14,'D4',1]],
  ]);
  const shopBridge = phrase([
    [[0,'C4',6],[9,'Eb4',4]],
    [[0,'D4',5],[8,'Bb3',5]],
    [[0,'G4',6],[9,'F4',2],[12,'Eb4',3]],
    [[0,'D4',6],[10,'A3',2],[14,'D4',1]],
  ]);
  // A wheel-height guitar-riff shape with an answering held melody. The hook
  // opens upward by thirds rather than using high, sound-effect octave jumps.
  const rideVerse = phrase([
    [[0,'A3',2],[3,'C4',1],[6,'E4',3],[10,'D4',2],[13,'C4',2]],
    [[0,'A3',3],[4,'C4',2],[8,'F4',3],[12,'E4',1],[14,'C4',1]],
    [[0,'G3',2],[3,'C4',1],[6,'E4',3],[10,'G4',2],[13,'E4',2]],
    [[0,'D4',3],[4,'B3',2],[8,'G3',3],[12,'B3',1],[14,'D4',1]],
    [[0,'A3',2],[3,'C4',1],[6,'E4',3],[10,'G4',2],[13,'E4',2]],
    [[0,'F4',3],[4,'E4',2],[8,'C4',3],[12,'A3',1],[14,'C4',1]],
    [[0,'D4',3],[4,'F4',2],[8,'A4',3],[12,'G4',1],[14,'F4',1]],
    [[0,'E4',3],[4,'B3',2],[8,'G#3',3],[12,'B3',1],[14,'E4',1]],
  ]);
  const rideChorus = phrase([
    [[0,'E4',2],[3,'A4',4],[8,'G4',2],[11,'E4',2],[14,'C4',1]],
    [[0,'F4',5],[6,'E4',2],[10,'C4',3],[14,'F4',1]],
    [[0,'G4',3],[4,'E4',2],[8,'C4',3],[12,'D4',1],[14,'E4',1]],
    [[0,'D4',5],[6,'G4',2],[10,'F4',2],[13,'D4',2]],
    [[0,'E4',2],[3,'A4',4],[8,'G4',2],[11,'E4',2],[14,'G4',1]],
    [[0,'A4',4],[5,'G4',2],[9,'F4',3],[13,'E4',2]],
    [[0,'F4',3],[4,'A4',2],[8,'G4',2],[11,'F4',2],[14,'D4',1]],
    [[0,'E4',4],[6,'B3',2],[10,'G#4',2],[13,'E4',2]],
  ]);
  const rideBridge = phrase([
    [[0,'F4',6],[10,'E4',3]],
    [[0,'D4',5],[8,'C4',5]],
    [[0,'D4',3],[6,'F4',3],[11,'A4',3]],
    [[0,'G#4',5],[8,'E4',3],[12,'B3',1],[14,'E4',1]],
  ]);
  const sections = [
    { bar: 0, name: 'Intro' }, { bar: 4, name: 'Verse' },
    { bar: 12, name: 'Chorus' }, { bar: 20, name: 'Bridge' },
    { bar: 24, name: 'Final chorus' },
  ];
  const tracks = {
    shop: { id: 'shop', name: 'Goldene Speichen', bpm: 116, bars: 32, sections },
    ride: { id: 'ride', name: 'Beton & Rückenwind', bpm: 144, bars: 32, sections },
  };
  const progressions = {
    shop: {
      intro: ['gm','bb','eb','d'],
      verse: ['gm','bb','eb','f','gm','bb','cm','d'],
      chorus: ['eb','bb','gm','f','eb','bb','cm','d'],
      bridge: ['cm','gm','eb','d'],
    },
    ride: {
      intro: ['am','f','c','e'],
      verse: ['am','f','c','g','am','f','dm','e'],
      chorus: ['am','f','c','g','am','f','dm','e'],
      bridge: ['f','c','dm','e'],
    },
  };
  function scoreStep(trackId, step, time, emit) {
    const track = tracks[trackId];
    if (!track) return;
    const total = track.bars * 16;
    const wrapped = ((Math.floor(step) % total) + total) % total;
    const bar = Math.floor(wrapped / 16), tick = wrapped % 16;
    const shop = trackId === 'shop';
    const part = bar < 4 ? 'intro' : bar < 12 ? 'verse' : bar < 20 ? 'chorus' : bar < 24 ? 'bridge' : 'chorus';
    const partBar = bar < 4 ? bar : bar < 12 ? bar - 4 : bar < 20 ? bar - 12 : bar < 24 ? bar - 20 : bar - 24;
    const intro = part === 'intro', chorus = part === 'chorus', bridge = part === 'bridge';
    const harmony = chords[progressions[trackId][part][partBar]];
    const unit = 60 / track.bpm / 4;
    const delay = shop && tick % 2 ? unit * 0.11 : 0;
    const send = (voice, note, length, volume, options = {}) => emit({
      voice, ...(note == null ? {} : { note }), time: time + delay,
      duration: Math.min(length * unit, (total - wrapped) * unit - delay), volume, ...options,
    });
    // Root/fifth bass hooks leave space at the backbeat but sustain enough
    // low end to make the workshop feel occupied rather than empty.
    const bassPattern = bridge
      ? [[0,0,5.8],[7,7,0.8],[8,0,5.5],[14,7,1.5]]
      : shop
        ? [[0,0,3.4],[5,0,1.7],[8,7,2.5],[11,12,1.7],[14,7,1.6]]
        : [[0,0,1.8],[2,0,1.8],[5,7,0.8],[6,0,1.8],[8,0,1.8],[10,12,1.8],[13,7,0.8],[14,0,1.7]];
    for (const [at, interval, length] of bassPattern) {
      if (at === tick) send('bass', harmony.root - 12 + interval, length, shop ? 0.145 : 0.165);
    }
    // Three broad voices, with no incessant high arpeggio. Major/minor colour
    // appears as one quiet upper note only on the first chorus chord attack.
    const chordPattern = bridge ? [[0,7],[8,6.5]]
      : shop ? [[0,3.6],[6,1.6],[8,3.6],[14,1.6]]
      : chorus ? [[0,2.8],[4,1.5],[6,1.5],[8,2.8],[12,1.5],[14,1.5]]
      : [[0,2.8],[6,1.5],[8,2.8],[14,1.5]];
    for (const [at, length] of chordPattern) {
      if (tick !== at) continue;
      const level = shop ? 0.052 : 0.061;
      harmony.notes.forEach((note, index) => send('chord', note, length,
        level * (index === 0 ? 1.1 : index === 1 ? 0.95 : 0.88), { duty: 0.5 }));
      if (chorus && tick === 0) send('chord', harmony.root + 12 + harmony.third, length, 0.045, { duty: 0.5 });
    }
    let melody = [];
    if (part === 'verse') melody = (shop ? shopVerse : rideVerse)[partBar];
    if (chorus) melody = (shop ? shopChorus : rideChorus)[partBar];
    if (bridge) melody = (shop ? shopBridge : rideBridge)[partBar];
    if (intro && partBar === 0) melody = (shop ? shopVerse : rideVerse)[0].filter(note => note.at < 8);
    if (intro && partBar === 2) melody = shop
      ? phrase([[[0,'Bb3',3],[6,'G4',4],[12,'Eb4',2]]])[0]
      : phrase([[[0,'G3',2],[3,'C4',1],[6,'E4',4],[12,'G4',2]]])[0];
    if (intro && partBar === 3) melody = (shop ? shopVerse : rideVerse)[7];
    for (const note of melody) {
      if (tick === note.at) send('lead', note.note, note.length * 0.96,
        shop ? chorus ? 0.084 : 0.076 : chorus ? 0.096 : 0.087, { duty: 0.5 });
    }
    // A short low-register reply occupies a melody rest, never a glittery
    // octave spray. The final chorus adds one reply per four-bar phrase.
    if ((intro && partBar === 1 || bar >= 24 && partBar % 4 === 1) && [10,12,14].includes(tick)) {
      const notes = [harmony.root + 12, harmony.root + 19, harmony.root + 12 + harmony.third];
      send('arp', notes[(tick - 10) / 2], 1.35, shop ? 0.045 : 0.05, { duty: 0.5 });
    }
    const kickTicks = bridge ? [0,10] : shop ? (bar % 2 ? [0,6,10] : [0,7,10])
      : bar % 2 ? [0,3,8,10] : [0,6,8,14];
    const snareTicks = bridge ? [8] : [4,12];
    if (kickTicks.includes(tick)) send('kick', null, 1.8, shop ? 0.20 : 0.23);
    if (snareTicks.includes(tick)) send('snare', null, 1.2, shop ? 0.165 : 0.20);
    if (tick % (bridge ? 4 : 2) === 0) send('hat', null,
      chorus && tick === 14 ? 1.2 : 0.4, tick % 4 === 0 ? 0.021 : 0.033);
    if (!intro && !bridge && partBar % 4 === 1 && tick === 15) send('snare', null, 0.55, 0.055);
    const fill = [3,11,19,23,31].includes(bar);
    if (fill && [13,14,15].includes(tick)) send('snare', null, 0.62,
      (shop ? 0.075 : 0.085) + (tick - 13) * 0.02);
  }
  BMX.Soundtrack = { tracks, scoreStep };
})();
