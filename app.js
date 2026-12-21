// ============================================================================
// TRIPPER TRAP — barcode-scanner-triggered sound/visual installation
// ============================================================================
// A USB barcode scanner behaves as a HID keyboard: it "types" the decoded
// string then sends Enter. We listen for keydown globally, buffer characters
// until Enter, and treat the buffered string as one "scan".
// ============================================================================


// ----------------------------------------------------------------------------
// 0. VERSION — bump this on every push, so testers can confirm on the start
//    screen that they're running the latest code and not a cached copy.
// ----------------------------------------------------------------------------

const APP_VERSION = 'v0.10.1-spike · 2026-12-21 · clean drums';
document.getElementById('app-version').textContent = APP_VERSION;


// ----------------------------------------------------------------------------
// 1. CLOCK + SYNTHS (placeholders — swap for sample playback later)
// ----------------------------------------------------------------------------

// Tone.js schedules every sound 100ms in the future by default ("lookAhead"),
// which suits sequenced music but adds audible lag to live triggers. Zero it
// so a scan plays the moment it arrives.
Tone.context.lookAhead = 0;

// Must be set before building effects: tempo-relative times like '8n.' convert to seconds at construction.
Tone.Transport.bpm.value = WALL.bpm;

// Scans snap to the next step of this grid so players land on the beat (null = play instantly).
const QUANTIZE = '16n';

// Two scanners firing together interleave keystrokes; one-char codes let us split them back apart.
const MAX_SIMULTANEOUS = 4;

// Everything meets here. Turned down first so stacked drums have headroom, then a limiter evens out
// the loud moments, and a soft ceiling rounds off any drum hit too quick for the limiter to catch.
// To make the whole thing louder, turn up the speakers, not HEADROOM_DB.
const HEADROOM_DB = -9;
const CEILING_FROM = 0.7; // below this level the ceiling leaves the sound untouched
const CEILING_RANGE = 8;  // loudest input level the ceiling can handle

const master = new Tone.Volume(HEADROOM_DB);
const limiter = new Tone.Limiter(-3);
const ceiling = new Tone.WaveShaper((x) => {
  const level = Math.abs(x) * CEILING_RANGE;
  if (level <= CEILING_FROM) return Math.sign(x) * level;
  const room = 0.95 - CEILING_FROM;
  return Math.sign(x) * (CEILING_FROM + room * Math.tanh((level - CEILING_FROM) / room));
}, 16385);
master.chain(limiter, new Tone.Gain(1 / CEILING_RANGE), ceiling, Tone.Destination);
const reverb = new Tone.Reverb({ decay: 2.4, wet: 0.3 }).connect(master);
const leadDelay = new Tone.PingPongDelay({ delayTime: '8n.', feedback: 0.3, wet: 0.25 }).connect(reverb);

// Single-voice synths throw if restarted at the exact same time, which happens when two players land on the same 16th.
const lastStart = new Map();
function slot(synth, t, span = 0) {
  const safe = Math.max(t, (lastStart.get(synth) ?? -Infinity) + 0.001);
  lastStart.set(synth, safe + span);
  return safe;
}

// Drum voice builders. Each call makes fresh synths, so scanned hits and every
// loop get their own and never fight over start times.
// level = dB offset for the whole voice; v = hit velocity, 0..1.
// Toms are tuned and damped like bongos: higher pitch, a quick pitch drop, and a short ring.
function tomVoice(note) {
  return (level) => {
    const tom = new Tone.MembraneSynth({
      pitchDecay: 0.012,
      octaves: 1.6,
      envelope: { attack: 0.001, decay: 0.14, sustain: 0 },
    }).connect(master);
    tom.volume.value = -6 + level;
    return (t, v = 1) => tom.triggerAttackRelease(note, '8n', slot(tom, t), v);
  };
}

const hatOptions = { harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5 };

const DRUM_VOICES = {
  kick(level) {
    const kick = new Tone.MembraneSynth({
      pitchDecay: 0.03,
      octaves: 6,
      envelope: { attack: 0.001, decay: 0.35, sustain: 0 },
    }).connect(master);
    kick.volume.value = level;
    return (t, v = 1) => kick.triggerAttackRelease('A1', '8n', slot(kick, t), v);
  },
  hardKick(level) {
    const drive = new Tone.Distortion(0.5).connect(master);
    const kick = new Tone.MembraneSynth({
      pitchDecay: 0.05,
      octaves: 8,
      envelope: { attack: 0.001, decay: 0.5, sustain: 0 },
    }).connect(drive);
    kick.volume.value = -6 + level;
    return (t, v = 1) => kick.triggerAttackRelease('A1', '8n', slot(kick, t), v);
  },
  snare(level) {
    const noise = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.18, sustain: 0 },
    }).connect(master);
    noise.volume.value = -6 + level;
    const body = new Tone.MembraneSynth({
      pitchDecay: 0.01,
      octaves: 2,
      envelope: { attack: 0.001, decay: 0.12, sustain: 0 },
    }).connect(master);
    body.volume.value = -8 + level;
    return (t, v = 1) => {
      noise.triggerAttackRelease('16n', slot(noise, t), v);
      body.triggerAttackRelease('G3', '16n', slot(body, t), v);
    };
  },
  // Three bursts a few ms apart is what makes a clap sound like hands, not hiss.
  clap(level) {
    const filter = new Tone.Filter(1200, 'bandpass').connect(reverb);
    const clap = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.2, sustain: 0 },
    }).connect(filter);
    clap.volume.value = 2 + level;
    return (t, v = 1) => {
      const start = slot(clap, t, 0.022);
      [0, 0.011, 0.022].forEach((offset) => clap.triggerAttackRelease('32n', start + offset, v));
    };
  },
  closedHat(level) {
    const hat = new Tone.MetalSynth({
      ...hatOptions,
      envelope: { attack: 0.001, decay: 0.05, release: 0.01 },
    }).connect(master);
    hat.volume.value = -16 + level;
    return (t, v = 1) => hat.triggerAttackRelease(250, '32n', slot(hat, t), v);
  },
  openHat(level) {
    const hat = new Tone.MetalSynth({
      ...hatOptions,
      envelope: { attack: 0.001, decay: 0.35, release: 0.1 },
    }).connect(master);
    hat.volume.value = -18 + level;
    return (t, v = 1) => hat.triggerAttackRelease(250, '8n', slot(hat, t), v);
  },
  lowTom: tomVoice('A3'),
  midTom: tomVoice('D4'),
  highTom: tomVoice('A4'),
  clave(level) {
    const clave = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.01 },
    }).connect(master);
    clave.volume.value = -10 + level;
    return (t, v = 1) => clave.triggerAttackRelease('E7', '32n', slot(clave, t), v);
  },
};

const bass = new Tone.MonoSynth({
  oscillator: { type: 'fatsawtooth', count: 2, spread: 20 },
  envelope: { attack: 0.005, decay: 0.3, sustain: 0.7, release: 0.25 },
  filterEnvelope: { attack: 0.005, decay: 0.3, sustain: 0.35, release: 0.25, baseFrequency: 150, octaves: 3.5 },
}).connect(master);
bass.volume.value = -10;

// Round-robin Synths instead of Tone.PolySynth: with lookAhead 0, PolySynth plays future notes late and unevenly.
function voicePool(size, options, destination, volume) {
  const voices = Array.from({ length: size }, () => {
    const voice = new Tone.Synth(options).connect(destination);
    voice.volume.value = volume;
    return voice;
  });
  let next = 0;
  // Returns the voice and its exact start time, so a queued note can still be retuned before it sounds.
  return (note, duration, t, velocity = 1) => {
    const voice = voices[next];
    next = (next + 1) % size;
    const at = slot(voice, t);
    voice.triggerAttackRelease(note, duration, at, velocity);
    return { voice, at };
  };
}

const playLead = voicePool(6, {
  oscillator: { type: 'fatsawtooth', count: 3, spread: 40 },
  envelope: { attack: 0.005, decay: 0.2, sustain: 0.35, release: 0.3 },
}, leadDelay, -3);

// Riffs are plucky and sit under the solo notes, so a player stands out over them.
const playPluck = voicePool(6, {
  oscillator: { type: 'fatsawtooth', count: 2, spread: 20 },
  envelope: { attack: 0.003, decay: 0.16, sustain: 0.1, release: 0.15 },
}, new Tone.Filter(3000, 'lowpass').connect(leadDelay), -5);

// Chord pad: two sets of voices, swapped on every change, so the old chord's
// release tail rings out instead of being cut off by the new chord.
const CHORD_NOTES = Math.max(...WALL.zones.find((z) => z.id === 'chords').triggers.map((t) => t.chord?.length ?? 0));
const padFilter = new Tone.Filter(2400, 'lowpass').connect(reverb);
const padSets = [0, 1].map(() => Array.from({ length: CHORD_NOTES }, () => {
  const voice = new Tone.Synth({
    oscillator: { type: 'fatsawtooth', count: 3, spread: 30 },
    envelope: { attack: 0.01, decay: 0.4, sustain: 0.6, release: 1.2 },
  }).connect(padFilter);
  voice.volume.value = -17;
  return voice;
}));
let nextPadSet = 0;
let heldChord = null; // { code, label, color, voices } while a chord is ringing

function releaseChord(t) {
  if (!heldChord) return;
  heldChord.voices.forEach((voice) => voice.triggerRelease(slot(voice, t)));
  bass.triggerRelease(slot(bass, t));
  heldChord = null;
}

// A chord rings until the same chord is scanned again, or another chord replaces it.
function playChord(trig, color, t) {
  if (heldChord?.code === trig.code) {
    releaseChord(t);
    return 'off';
  }
  // Changing chord: let the old pad ring out; the bass just slides to the new note below.
  heldChord?.voices.forEach((voice) => voice.triggerRelease(slot(voice, t)));

  const voices = padSets[nextPadSet];
  nextPadSet = 1 - nextPadSet;
  trig.chord.forEach((note, i) => voices[i].triggerAttack(note, slot(voices[i], t)));
  bass.triggerAttack(trig.bass, slot(bass, t));
  heldChord = { code: trig.code, label: trig.label, color, voices };
  setHarmony(trig.chord, t);
  return 'held';
}

function soundFor(zone, trig) {
  if (trig.stop) return (t) => stopZone(trig.stop, t);
  if (zone.id === 'drums') return makeLoop(zone, trig);
  if (zone.id === 'chords') return (t) => playChord(trig, zone.color, t);
  if (trig.riff) return makeRiff(zone, trig);
  return (t) => playSolo(trig.note, t);
}


// ----------------------------------------------------------------------------
// 1b. LOOPS (drums and riffs) — scan to start, scan again to drop; always locked to the bar
// ----------------------------------------------------------------------------

// Transport callbacks fire late with lookAhead 0, so loops get their own small
// scheduler: every 25ms it queues the next few 16th steps at their exact times.
const STEP = Tone.Time('16n').toSeconds();
const SCHEDULE_AHEAD = 0.1; // seconds of steps queued ahead of the audio clock

const loops = [];
let gridStart = null; // audio time of step 0 (bar 1, beat 1), set when the clock starts
let nextStep = 0;     // first step the scheduler hasn't queued yet

const stepTime = (step) => gridStart + step * STEP;

function makeLoop(zone, trig) {
  const drum = DRUM_VOICES[trig.voice](0);
  const loop = addLoop(zone, trig, {
    pattern: trig.pattern,
    play: (t, hit) => drum(t, hit === 'X' ? 1 : 0.55),
    flashY: (hit) => (hit === 'X' ? 0.5 : null),
  });
  return (t) => toggleLoop(loop, t);
}

// play(t, hit) sounds one pattern character; flashY(hit) is where it bursts on screen (null = no burst).
function addLoop(zone, trig, { pattern, play, flashY }) {
  const loop = {
    label: trig.label,
    pattern,
    color: trig.color ?? zone.color,
    zone: zone.id,
    play,
    flashY,
    on: false,
    queuedUntil: -Infinity, // time of the last step queued, so a quick off/on never doubles a hit
    lastHit: 0,             // performance.now() of the last audible hit, for the on-screen pulse
  };
  loops.push(loop);
  return loop;
}

function queueStep(loop, step) {
  const t = stepTime(step);
  if (t <= loop.queuedUntil) return;
  loop.queuedUntil = t;

  const hit = loop.pattern[step % loop.pattern.length];
  if (hit === '.') return;
  loop.play(t, hit);
  Tone.Draw.schedule(() => {
    loop.lastHit = performance.now();
    const y = loop.flashY(hit);
    if (y !== null) flash(loop.color, 0.15, ZONE_X[loop.zone], y);
  }, t);
}

function scheduleLoops() {
  const now = Tone.context.currentTime;
  // After a stall (tab hidden, laptop asleep) jump ahead rather than blasting every missed step at once.
  if (stepTime(nextStep) < now) nextStep = Math.ceil((now - gridStart) / STEP);
  while (stepTime(nextStep) < now + SCHEDULE_AHEAD) {
    for (const loop of loops) {
      if (loop.on) queueStep(loop, nextStep);
    }
    queueSoloStep(nextStep);
    nextStep++;
  }
}

function toggleLoop(loop, t) {
  loop.on = !loop.on;
  // The scheduler is already queued a little ahead: catch a new loop up from its scan time.
  if (loop.on && gridStart !== null) {
    for (let step = Math.max(0, Math.ceil((t - gridStart) / STEP - 1e-6)); step < nextStep; step++) {
      queueStep(loop, step);
    }
  }
  return loop.on ? 'on' : 'off';
}

function dropLoops(zoneId) {
  for (const loop of loops) if (loop.zone === zoneId) loop.on = false;
}

// Panic buttons, one per zone. Hits already queued (under 0.1s ahead) still play.
const STOPPERS = {
  drums: () => dropLoops('drums'),
  chords: (t) => releaseChord(t),
  melody: () => { dropLoops('melody'); solo = null; },
};

function stopZone(zoneId, t) {
  STOPPERS[zoneId](t);
  return 'all off';
}

function stopAll(t) {
  Object.values(STOPPERS).forEach((stop) => stop(t));
}

function startClock() {
  gridStart = Tone.now() + 0.05;
  nextStep = 0;
  Tone.Transport.start(gridStart);
  Tone.context.setInterval(scheduleLoops, 0.025);
}


// ----------------------------------------------------------------------------
// 1c. MELODY — riffs do the heavy lifting; solo notes reward good ears and timing
// ----------------------------------------------------------------------------

// The chord the melody follows: the last one scanned, even after it's stopped. Starts on Am.
let harmony = WALL.zones.find((z) => z.id === 'chords').triggers[0].chord;

const pitchClass = (note) => note.replace(/\d+$/, '');
const fitsHarmony = (note) => harmony.some((chordNote) => pitchClass(chordNote) === pitchClass(note));

// 0 1 2 = the chord's notes an octave above the pad, 3 4 5 = the octave above that.
function chordTone(degree) {
  const octave = 1 + Math.floor(degree / harmony.length);
  return Tone.Frequency(harmony[degree % harmony.length]).transpose(12 * octave).toNote();
}

// Notes queued but not yet sounding: { voice, at, step, degree }.
let queuedRiff = [];
let queuedSolo = [];
const stillAhead = (hits) => hits.filter((hit) => hit.at > Tone.context.currentTime);

// Riff notes are queued up to 0.1s ahead, so any that land on or after the change get retuned to the new chord.
function setHarmony(chord, t) {
  harmony = chord;
  for (const hit of queuedRiff) {
    if (hit.at >= t - 1e-6) hit.voice.setNote(chordTone(hit.degree), hit.at);
  }
}

function makeRiff(zone, trig) {
  const riff = addLoop(zone, trig, {
    pattern: trig.riff,
    play: (t, hit) => {
      const degree = Number(hit);
      queuedRiff = [...stillAhead(queuedRiff), { ...playPluck(chordTone(degree), '16n', t), degree }];
    },
    flashY: (hit) => 0.7 - 0.08 * Number(hit),
  });
  // One riff at a time: starting one takes over from whichever is running.
  return (t) => {
    if (!riff.on) dropLoops(zone.id);
    return toggleLoop(riff, t);
  };
}

// A solo note sounds the moment it's scanned (next 16th), so timing is up to the player.
// If it's in the current chord it then rides this bar-locked rhythm for two beats;
// if not, it plays once and dies away. A new note always takes over from the last one.
const SOLO_RHYTHM = 'X..X..X.X..X..X.';
const SOLO_STEPS = 8;
const OFF_CHORD = 'off the chord, plays once';
let solo = null; // { note, from } while a note is riding the rhythm

function playSolo(note, t) {
  const fits = fitsHarmony(note);
  playLead(note, fits ? '8n' : '16n', t);
  if (gridStart === null) return undefined;

  queuedSolo = stillAhead(queuedSolo);
  for (const hit of queuedSolo) {
    if (hit.at >= t - 1e-6) hit.voice.setNote(note, hit.at);
  }

  const from = Math.round((t - gridStart) / STEP);
  solo = fits ? { note, from } : null;
  for (let step = from + 1; step < nextStep; step++) queueSoloStep(step);
  return fits ? 'fits the chord' : OFF_CHORD;
}

function queueSoloStep(step) {
  if (!solo) return;
  const age = step - solo.from;
  if (age > SOLO_STEPS) {
    solo = null;
    return;
  }
  // Leave a gap after the scanned hit, so an off-beat scan doesn't stutter into the rhythm.
  if (age < 2 || SOLO_RHYTHM[step % SOLO_RHYTHM.length] === '.') return;
  if (queuedSolo.some((hit) => hit.step === step)) return;
  const hit = playLead(solo.note, '16n', stepTime(step), 0.8 * (1 - age / (SOLO_STEPS + 4)));
  queuedSolo = [...stillAhead(queuedSolo), { ...hit, step }];
}


// ----------------------------------------------------------------------------
// 2. TRIGGER MAP — built from WALL in wall.js; change the wall there.
// ----------------------------------------------------------------------------

// Where each zone's flashes burst on screen, mirroring the wall left to right.
const ZONE_X = Object.fromEntries(WALL.zones.map((zone, i) => [zone.id, (i + 0.5) / WALL.zones.length]));
const ZONE_POWER = { drums: 0.7, chords: 0.85, melody: 0.55 };

// Higher solo notes burst higher up the screen.
const soloNotes = WALL.zones.flatMap((zone) => zone.triggers).filter((trig) => trig.note).map((trig) => trig.note);
const noteY = (note) => 0.8 - 0.6 * (soloNotes.indexOf(note) / (soloNotes.length - 1));

const TRIGGER_MAP = {};
for (const zone of WALL.zones) {
  zone.triggers.forEach((trig) => {
    TRIGGER_MAP[trig.code] = {
      label: trig.stop ? trig.label : `${trig.label} (${zone.name})`,
      color: trig.color ?? zone.color,
      power: trig.power ?? ZONE_POWER[zone.id],
      x: ZONE_X[zone.id],
      y: trig.note ? noteY(trig.note) : 0.5,
      sound: soundFor(zone, trig),
    };
  });
}

// Fallback visual/behaviour for a scanned code with no mapping entry.
const UNMAPPED = {
  label: 'Unmapped scan',
  color: '#666666',
  power: 0.25,
};


// ----------------------------------------------------------------------------
// 3. AUDIO UNLOCK (browsers require a user gesture before Tone/WebAudio runs)
// ----------------------------------------------------------------------------

const audioGate = document.getElementById('audio-gate');
const audioGateBtn = document.getElementById('audio-gate-btn');

audioGateBtn.addEventListener('click', async () => {
  // The gate only fades out, so without this the Start button keeps keyboard focus:
  // scanner keys would be ignored (see isIgnorableTarget) and each scan's Enter would click Start again.
  audioGateBtn.disabled = true;
  audioGateBtn.blur();
  await Tone.start();
  startClock();
  audioGate.classList.add('hidden');
});


// ----------------------------------------------------------------------------
// 4. SCAN CAPTURE — global keydown buffering
// ----------------------------------------------------------------------------

let scanBuffer = '';
let scanStart = 0; // time the first character of the current scan arrived

const devToggle = document.getElementById('dev-toggle');
const devControls = document.getElementById('dev-controls');
const devInput = document.getElementById('dev-input');
const devSendBtn = document.getElementById('dev-send-btn');

devToggle.addEventListener('change', () => {
  devControls.hidden = !devToggle.checked;
  // Unticked: drop focus off the checkbox, or the scanner's keys would be ignored.
  if (devToggle.checked) devInput.focus();
  else devToggle.blur();
});

function isIgnorableTarget(target) {
  // Don't hijack clicks on buttons/checkboxes (e.g. spacebar toggling a checkbox).
  return target.tagName === 'BUTTON' || (target.tagName === 'INPUT' && target.type === 'checkbox');
}

function submitScan(raw) {
  const code = raw.trim();
  const typingMs = scanStart ? Math.round(performance.now() - scanStart) : 0;
  scanBuffer = '';
  scanStart = 0;
  devInput.value = '';
  if (!code) return;
  handleScan(code, typingMs);
}

// Global capture: this is what a real USB scanner drives. Also fires
// naturally when typing in the dev-mode text input, since keydown bubbles
// up to document — so dev mode and real hardware share the same code path.
document.addEventListener('keydown', (e) => {
  if (isIgnorableTarget(e.target)) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;

  if (e.key === 'Escape') {
    // Stops every zone at once, for whoever's at the laptop.
    scanBuffer = '';
    stopAll(scanTime());
    flash('#ffffff', 0.6);
    logScan('Esc', true, 'Stop everything', 0);
  } else if (e.key === 'Enter') {
    submitScan(scanBuffer);
  } else if (e.key === 'Backspace') {
    scanBuffer = scanBuffer.slice(0, -1);
    syncDevInput();
  } else if (e.key.length === 1) {
    // Any single printable character (letters, digits, symbols).
    if (!scanBuffer) scanStart = performance.now();
    scanBuffer += e.key;
    syncDevInput();
  }
});

// Keep the visible dev-mode input in sync with the buffer, so you can watch
// characters arrive in real time when testing with the actual scanner too.
function syncDevInput() {
  if (devToggle.checked) devInput.value = scanBuffer;
}

// "Send" button simulates pressing Enter using whatever is in the text box.
// Focus goes back to the text box, so the next scan (typed or real) isn't swallowed by the button.
devSendBtn.addEventListener('click', () => {
  submitScan(devInput.value);
  devInput.focus();
});


// ----------------------------------------------------------------------------
// 5. SCAN HANDLING — look up each code, schedule sound + visual on the grid
// ----------------------------------------------------------------------------

function scanTime() {
  if (!QUANTIZE || Tone.Transport.state !== 'started') return Tone.now();
  return Tone.Transport.nextSubdivision(QUANTIZE);
}

function handleScan(text, typingMs) {
  // Caps Lock flips a scanner's letters, so match case-insensitively.
  const codes = [...text.toLowerCase()];
  const allMapped = codes.length <= MAX_SIMULTANEOUS && codes.every((c) => TRIGGER_MAP[c]);

  if (!allMapped) {
    flash(UNMAPPED.color, UNMAPPED.power);
    logScan(text, false, UNMAPPED.label, typingMs);
    return;
  }

  const time = scanTime();
  for (const code of codes) {
    const mapping = TRIGGER_MAP[code];
    let state; // held chords and loops report what the scan did, e.g. 'on' / 'off'
    try {
      state = mapping.sound(time);
    } catch (err) {
      console.error('Trigger sound failed for', code, err);
    }
    // A note that misses the chord gets a weak flash, so players can see which ones land.
    const power = state === OFF_CHORD ? 0.1 : mapping.power;
    Tone.Draw.schedule(() => flash(mapping.color, power, mapping.x, mapping.y), time);
    logScan(code, true, state ? `${mapping.label} · ${state}` : mapping.label, typingMs);
  }
}


// ----------------------------------------------------------------------------
// 6. DEBUG LOG — last few raw scans, newest first
// ----------------------------------------------------------------------------

const debugLog = document.getElementById('debug-log');
const MAX_LOG_ENTRIES = 8;

// typingMs = how long the scanner took to "type" the code (first char to
// Enter). If this is large, the delay is in the scanner, not the page.
function logScan(code, matched, label, typingMs) {
  const li = document.createElement('li');
  li.className = matched ? 'matched' : 'unmapped';

  const time = document.createElement('span');
  time.className = 'scan-time';
  time.textContent = new Date().toLocaleTimeString([], { hour12: false });

  const text = document.createElement('span');
  text.className = 'scan-code';
  text.textContent = `${code}  →  ${label}  (${typingMs}ms)`;

  li.appendChild(time);
  li.appendChild(text);
  debugLog.prepend(li);

  while (debugLog.children.length > MAX_LOG_ENTRIES) {
    debugLog.removeChild(debugLog.lastChild);
  }
}


// ----------------------------------------------------------------------------
// 7. VISUAL FEEDBACK — flashes per trigger, plus a beat pulse to play along to
// ----------------------------------------------------------------------------

const canvas = document.getElementById('visual-canvas');
const ctx = canvas.getContext('2d');

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Active flashes: each is a burst that grows and fades over its lifetime.
let flashes = [];

// x, y = burst centre as a fraction of the screen.
function flash(color, power = 0.6, x = 0.5, y = 0.5) {
  flashes.push({
    color,
    power,
    x,
    y,
    start: performance.now(),
    duration: 220 + power * 380, // stronger hits linger a bit longer
  });
}

// Read straight off the clock each frame, so the pulse can't drift from the grid scans snap to.
function beatPhase() {
  const running = Tone.Transport.state === 'started';
  const beats = Tone.Transport.ticks / Tone.Transport.PPQ;
  return {
    beat: running ? Math.floor(beats) % 4 : -1,
    fade: running ? Math.max(0, 1 - (beats % 1) * 2.5) : 0, // 1 on the beat, fading out before the next
  };
}

// What's already playing, so whoever walks up next can see it: the held chord glows, running loops are listed.
function drawStatus(now, fade) {
  const labelY = canvas.height - 90;
  ctx.textAlign = 'center';

  if (heldChord) {
    const cx = ZONE_X.chords * canvas.width;
    const cy = canvas.height / 2;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, canvas.height * 0.6);
    glow.addColorStop(0, withAlpha(heldChord.color, 0.12 + 0.08 * fade));
    glow.addColorStop(1, withAlpha(heldChord.color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.font = 'bold 56px "Courier New", monospace';
    ctx.fillStyle = withAlpha(heldChord.color, 0.9);
    ctx.fillText(heldChord.label, cx, labelY);
  }

  ctx.font = 'bold 22px "Courier New", monospace';
  // Each zone stacks its own list upwards; the melody's starts higher to clear the note guide.
  const nextY = { drums: labelY, melody: labelY - 55 };
  loops.filter((loop) => loop.on).forEach((loop) => {
    const sinceHit = Math.max(0, (now - loop.lastHit) / 150);
    ctx.fillStyle = withAlpha(loop.color, 0.45 + 0.55 * Math.max(0, 1 - sinceHit));
    ctx.fillText(loop.label, ZONE_X[loop.zone] * canvas.width, nextY[loop.zone]);
    nextY[loop.zone] -= 30;
  });

  // Note guide: which solo notes will take off over the current chord.
  if (gridStart !== null) {
    const names = [...new Set(soloNotes.filter(fitsHarmony).map(pitchClass))].join(' ');
    const mx = ZONE_X.melody * canvas.width;
    ctx.fillStyle = 'rgba(63, 255, 192, 0.9)';
    ctx.font = 'bold 40px "Courier New", monospace';
    ctx.fillText(names, mx, labelY);
    ctx.font = '16px "Courier New", monospace';
    ctx.fillText('notes that fit', mx, labelY + 24);
  }
}

function drawBeat({ beat, fade }) {
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.12 * fade * (beat === 0 ? 1.6 : 1)})`;
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

  const spacing = 28;
  const x0 = canvas.width / 2 - spacing * 1.5;
  const y = canvas.height - 40;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i === beat ? `rgba(255, 255, 255, ${0.35 + 0.65 * fade})` : 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.arc(x0 + i * spacing, y, i === 0 ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFrame() {
  // Re-arm first: an exception mid-draw must not freeze the visuals for the rest of the night.
  requestAnimationFrame(drawFrame);
  // Same clock as flash(): rAF's frame timestamp can predate a flash added this frame.
  const now = performance.now();

  ctx.fillStyle = 'rgba(0, 0, 0, 1)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const maxRadius = Math.hypot(canvas.width, canvas.height) / 2;

  flashes = flashes.filter((f) => now - f.start < f.duration);

  for (const f of flashes) {
    const t = (now - f.start) / f.duration; // 0 -> 1 over lifetime
    const alpha = (1 - t) * (0.35 + f.power * 0.65);
    const radius = maxRadius * (0.15 + t * (0.5 + f.power * 0.6));
    const cx = f.x * canvas.width;
    const cy = f.y * canvas.height;

    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, withAlpha(f.color, alpha));
    gradient.addColorStop(1, withAlpha(f.color, 0));

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Full-screen tint on the initial hit, for a stronger "impact" feel.
    if (t < 0.15) {
      ctx.fillStyle = withAlpha(f.color, alpha * 0.25 * (1 - t / 0.15));
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  const phase = beatPhase();
  drawStatus(now, phase.fade);
  drawBeat(phase);
}
requestAnimationFrame(drawFrame);

function withAlpha(hexColor, alpha) {
  const clamped = Math.max(0, Math.min(1, alpha));
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}
